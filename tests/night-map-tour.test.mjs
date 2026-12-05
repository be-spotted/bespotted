import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const publicRoot = resolve('website/public');
const read = (file) => readFileSync(resolve(publicRoot, file), 'utf8');
const { ME, STOPS } = await import(`data:text/javascript,${encodeURIComponent(read('assets/night-map-tour.js'))}`);
const version = /const BASE = "\/map\/(v\d+)"/.exec(read('assets/night-map-film.js'))[1];
const style = JSON.parse(read(`map/${version}/style.json`));

const metres = ([lngA, latA], [lngB, latB]) => {
  const radians = Math.PI / 180;
  const x = (lngB - lngA) * radians * Math.cos(((latA + latB) / 2) * radians);
  return Math.hypot(x, (latB - latA) * radians) * 6371000;
};

test('the tour has seven different places with clearly different framing', () => {
  assert.equal(STOPS.length, 7);
  STOPS.forEach((stop, i) => {
    const next = STOPS[(i + 1) % STOPS.length];
    assert.ok(metres(stop.center, next.center) > 400, `${stop.id} is too close to ${next.id}`);
    for (const view of ['desktop', 'phone']) {
      const turn = Math.abs(((next.camera[view].bearing - stop.camera[view].bearing + 540) % 360) - 180);
      assert.ok(turn >= 30, `${stop.id} and ${next.id} look the same way on ${view}`);
      assert.ok(stop.camera[view].pitch <= 60, 'MapLibre caps the pitch at 60 by default');
    }
  });
});

test('every stop is inside the bundled tiles', () => {
  const [west, south, east, north] = style.sources.openmaptiles.bounds;
  for (const { id, center: [lng, lat] } of STOPS) {
    assert.ok(lng > west && lng < east && lat > south && lat < north, `${id} is outside the tiles`);
  }
});

test('both languages have one card per stop, in order, with the measured distance', () => {
  for (const [file, decimal] of [['index.html', ','], ['en/index.html', '.']]) {
    const cards = [...read(file).matchAll(/data-card="([^"]+)"[^>]*><p class="card-place">[^<]*<span>([^<]+)<\/span>/g)];
    assert.deepEqual(cards.map(([, id]) => id), STOPS.map(({ id }) => id));
    cards.forEach(([, id, shown], i) => {
      const distance = metres(ME, STOPS[i].center);
      let expected = `${(distance / 1000).toFixed(1).replace('.', decimal)} km`;
      if (distance < 1000) expected = `${Math.round(distance / 10) * 10} m`;
      if (distance < 100) expected = `${Math.round(distance)} m`;
      assert.equal(shown, expected, `${file}: ${id}`);
    });
  }
});

test('the map draws no roads or text and needs no glyphs', () => {
  assert.equal(style.glyphs, undefined);
  for (const layer of style.layers) {
    assert.notEqual(layer.type, 'symbol', layer.id);
    assert.notEqual(layer['source-layer'], 'transportation', layer.id);
  }
  const tiles = resolve(publicRoot, `map/${version}/tiles/14`);
  const column = readdirSync(tiles)[0];
  const tile = readFileSync(resolve(tiles, column, readdirSync(resolve(tiles, column))[0]));
  assert.equal(tile.includes('transportation'), false);
});

test('homepage text has no long dashes', () => {
  for (const file of ['index.html', 'en/index.html']) assert.doesNotMatch(read(file), /[\u2013\u2014]/, file);
});
