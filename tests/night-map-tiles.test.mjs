import assert from 'node:assert/strict';
import test from 'node:test';

import { readStyleNeeds, slimTile, subsetGlyphs } from '../website/scripts/night-map/slim-tile.mjs';

const varint = (value) => {
  const out = [];
  let rest = value;
  while (rest >= 128) {
    out.push((rest % 128) | 128);
    rest = Math.floor(rest / 128);
  }
  out.push(rest);
  return Buffer.from(out);
};
const field = (number, payload) => Buffer.concat([varint(number * 8 + 2), varint(payload.length), payload]);
const number = (tag, value) => Buffer.concat([varint(tag * 8), varint(value)]);
const text = (value) => field(1, Buffer.from(value));
const EXTENT = 100;
const LINE = 2;
const POINT = 1;
const POLYGON = 3;
const A_LINE = [9, 2, 4, 10, 8, 8];
const feature = (id, tags, type = LINE, geometry = A_LINE) =>
  field(2, Buffer.concat([number(1, id), field(2, Buffer.concat(tags.map(varint))), number(3, type), field(4, Buffer.from(geometry))]));
const layer = (name, features, keys, values) =>
  field(3, Buffer.concat([
    field(1, Buffer.from(name)),
    ...features,
    ...keys.map((key) => field(3, Buffer.from(key))),
    ...values.map((value) => field(4, text(value))),
    number(5, EXTENT),
    number(15, 2),
  ]));

const readTile = (tile) => {
  const read = (bytes) => {
    const fields = [];
    let at = 0;
    while (at < bytes.length) {
      const tag = bytes[at];
      at += 1;
      if (tag % 8 === 0) {
        fields.push([tag >> 3, bytes[at]]);
        at += 1;
      } else {
        const length = bytes[at];
        at += 1;
        fields.push([tag >> 3, bytes.subarray(at, at + length)]);
        at += length;
      }
    }
    return fields;
  };
  return read(tile).map(([, body]) => {
    const parts = read(body);
    const keys = parts.filter(([n]) => n === 3).map(([, v]) => v.toString());
    const values = parts.filter(([n]) => n === 4).map(([, v]) => read(v)[0][1].toString());
    return {
      name: parts.find(([n]) => n === 1)[1].toString(),
      features: parts.filter(([n]) => n === 2).map(([, v]) => {
        const inner = read(v);
        const tags = [...(inner.find(([n]) => n === 2)?.[1] ?? [])];
        const properties = {};
        for (let i = 0; i < tags.length; i += 2) properties[keys[tags[i]]] = values[tags[i + 1]];
        return { hasId: inner.some(([n]) => n === 1), geometry: [...inner.find(([n]) => n === 4)[1]], properties };
      }),
    };
  });
};

const tile = Buffer.concat([
  layer('poi', [feature(7, [0, 0, 1, 1]), feature(8, [0, 2, 1, 3])], ['class', 'name:de'], ['cafe', 'Kaffee', 'bank', 'Bank']),
  layer('housenumber', [feature(9, [0, 0])], ['housenumber'], ['12']),
]);

test('slimming drops layers, attributes, ids and unwanted features but keeps real geometry', () => {
  const slim = slimTile(tile, new Map([
    ['poi', { keys: new Set(['class']), keepFeature: (properties) => properties.class === 'cafe' }],
  ]), EXTENT);
  assert.deepEqual(readTile(slim), [{
    name: 'poi',
    features: [{ hasId: false, geometry: A_LINE, properties: { class: 'cafe' } }],
  }]);
  assert.ok(slim.length < tile.length);
});

const geometryAfter = (type, geometry, extent = EXTENT) => {
  const source = layer('roads', [feature(1, [], type, geometry)], [], []);
  const [slim] = readTile(slimTile(source, new Map([['roads', { keys: new Set() }]]), extent));
  return slim?.features[0].geometry;
};

test('a smaller extent scales coordinates', () => {
  assert.deepEqual(geometryAfter(LINE, [9, 8, 16, 10, 8, 16], EXTENT / 2), [9, 4, 8, 10, 4, 8]);
});

test('a layer can use its own smaller extent', () => {
  const source = layer('fills', [feature(1, [], LINE, [9, 8, 16, 10, 8, 16])], [], []);
  const [slim] = readTile(slimTile(source, new Map([['fills', { keys: new Set(), extent: EXTENT / 2 }]]), EXTENT));
  assert.deepEqual(slim.features[0].geometry, [9, 4, 8, 10, 4, 8]);
});

test('points on a straight line are dropped, ends and corners stay', () => {
  assert.deepEqual(geometryAfter(LINE, [9, 0, 0, 26, 40, 0, 40, 0, 0, 40]), [9, 0, 0, 18, 80, 0, 0, 40]);
});

test('a line that collapses to one point disappears', () => {
  assert.equal(geometryAfter(LINE, [9, 8, 8, 10, 2, 2], EXTENT / 100), undefined);
});

test('a tiny ring is dropped without shifting the ring after it', () => {
  const tiny = [9, 0, 0, 18, 2, 0, 0, 2, 15];
  const big = [9, 40, 40, 18, 40, 0, 0, 40, 15];
  assert.deepEqual(geometryAfter(POLYGON, [...tiny, ...big]), [9, 42, 42, 18, 40, 0, 0, 40, 15]);
});

test('several points in one feature keep one move command', () => {
  assert.deepEqual(geometryAfter(POINT, [17, 2, 4, 8, 8]), [17, 2, 4, 8, 8]);
});

test('the glyph subset keeps the font data and only the wanted characters', () => {
  const glyph = (id) => field(3, number(1, id));
  const font = field(1, Buffer.concat([field(1, Buffer.from('Noto')), field(2, Buffer.from('0-255')), glyph(65), glyph(66)]));
  const kept = subsetGlyphs(font, new Set([66]));
  assert.deepEqual(kept, field(1, Buffer.concat([field(1, Buffer.from('Noto')), field(2, Buffer.from('0-255')), glyph(66)])));
});

test('a layer left with no features disappears', () => {
  const slim = slimTile(tile, new Map([['poi', { keys: new Set(), keepFeature: () => false }]]), EXTENT);
  assert.equal(slim.length, 0);
});

test('style needs include expression and legacy attributes and the lowest zoom', () => {
  const needs = readStyleNeeds({
    layers: [
      { id: 'a', 'source-layer': 'poi', minzoom: 14.5, filter: ['==', ['get', 'class'], 'cafe'], layout: { 'text-field': '{name:latin}' } },
      { id: 'b', 'source-layer': 'poi', minzoom: 15, filter: ['==', 'subclass', 'x'] },
      { id: 'c', type: 'background' },
    ],
  });
  assert.deepEqual([...needs.get('poi').keys].sort(), ['class', 'name:latin', 'subclass']);
  assert.equal(needs.get('poi').minzoom, 14.5);
});
