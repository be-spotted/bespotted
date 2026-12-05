// Removes what the map cannot show from a Mapbox Vector Tile: whole layers, attributes,
// feature ids, optionally individual features, and geometry detail below a pixel.
const LAYER = 3;
const NAME = 1;
const FEATURE = 2;
const KEY = 3;
const VALUE = 4;
const FEATURE_ID = 1;
const FEATURE_TAGS = 2;
const FEATURE_TYPE = 3;
const FEATURE_GEOMETRY = 4;
const LAYER_EXTENT = 5;
const POINT = 1;
const POLYGON = 3;
const MOVE_TO = 1;
const LINE_TO = 2;
const CLOSE_PATH = 7;
// In units of the output extent, where one unit is under one screen pixel on the homepage map.
const CORNER_TOLERANCE = 0.75;
const SMALLEST_AREA = 12;
const VARINT = 0;
const FIXED64 = 1;
const BYTES = 2;
const FIXED32 = 5;

const readVarint = (bytes, start) => {
  let value = 0;
  let scale = 1;
  let at = start;
  for (;;) {
    const byte = bytes[at];
    at += 1;
    value += (byte & 0x7f) * scale;
    scale *= 128;
    if (byte < 0x80) return [value, at];
  }
};

const readFields = (bytes) => {
  const fields = [];
  let at = 0;
  while (at < bytes.length) {
    const start = at;
    const [tag, afterTag] = readVarint(bytes, at);
    at = afterTag;
    const number = Math.floor(tag / 8);
    const wire = tag % 8;
    let payload = null;
    if (wire === VARINT) {
      [, at] = readVarint(bytes, at);
    } else if (wire === BYTES) {
      const [length, afterLength] = readVarint(bytes, at);
      payload = bytes.subarray(afterLength, afterLength + length);
      at = afterLength + length;
    } else if (wire === FIXED64) {
      at += 8;
    } else if (wire === FIXED32) {
      at += 4;
    } else {
      throw new Error(`Unsupported wire type ${wire}`);
    }
    fields.push({ number, payload, raw: bytes.subarray(start, at) });
  }
  return fields;
};

const varintBytes = (input) => {
  const out = [];
  let value = input;
  while (value >= 0x80) {
    out.push((value % 128) | 0x80);
    value = Math.floor(value / 128);
  }
  out.push(value);
  return Buffer.from(out);
};
const bytesField = (number, payload) =>
  Buffer.concat([varintBytes(number * 8 + BYTES), varintBytes(payload.length), payload]);

const readPacked = (bytes) => {
  const values = [];
  let at = 0;
  while (at < bytes.length) {
    const [value, next] = readVarint(bytes, at);
    values.push(value);
    at = next;
  }
  return values;
};

const zigzag = (value) => (value >> 1) ^ -(value & 1);
const unzigzag = (value) => (value << 1) ^ (value >> 31);

const readPaths = (commands) => {
  const paths = [];
  let x = 0;
  let y = 0;
  let at = 0;
  while (at < commands.length) {
    const command = commands[at] & 7;
    const count = commands[at] >> 3;
    at += 1;
    if (command === CLOSE_PATH) continue;
    if (command === MOVE_TO) paths.push([]);
    for (let i = 0; i < count; i += 1) {
      x += zigzag(commands[at]);
      y += zigzag(commands[at + 1]);
      at += 2;
      paths.at(-1).push([x, y]);
    }
  }
  return paths;
};

const dropFlatCorners = (points, closed) => {
  const kept = [];
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    const previous = kept.at(-1) ?? points.at(-1);
    const isEnd = !closed && (i === 0 || i === points.length - 1);
    const length = Math.hypot(next[0] - previous[0], next[1] - previous[1]) || 1;
    const offset = Math.abs((next[0] - previous[0]) * (previous[1] - points[i][1]) - (previous[0] - points[i][0]) * (next[1] - previous[1])) / length;
    if (isEnd || offset >= CORNER_TOLERANCE) kept.push(points[i]);
  }
  return kept;
};
const ringArea = (points) =>
  Math.abs(points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return sum + x * nextY - nextX * y;
  }, 0)) / 2;

const simplifyGeometry = (bytes, type, scale) => {
  const closed = type === POLYGON;
  const commands = [];
  let cursorX = 0;
  let cursorY = 0;
  for (const path of readPaths(readPacked(bytes))) {
    const snapped = path
      .map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)])
      .filter(([x, y], i, all) => i === 0 || x !== all[i - 1][0] || y !== all[i - 1][1]);
    const points = snapped.length > 2 && type !== POINT ? dropFlatCorners(snapped, closed) : snapped;
    if (closed && (points.length < 3 || ringArea(points) < SMALLEST_AREA)) continue;
    if (!closed && type !== POINT && points.length < 2) continue;
    points.forEach(([x, y], i) => {
      if (i === 0) commands.push(MOVE_TO + ((type === POINT ? points.length : 1) << 3));
      if (i === 1 && type !== POINT) commands.push(LINE_TO + ((points.length - 1) << 3));
      commands.push(unzigzag(x - cursorX), unzigzag(y - cursorY));
      cursorX = x;
      cursorY = y;
    });
    if (closed) commands.push(CLOSE_PATH + (1 << 3));
  }
  return commands.length ? Buffer.concat(commands.map(varintBytes)) : null;
};

const readValue = (bytes) => {
  const field = readFields(bytes)[0];
  return field?.payload ? field.payload.toString() : null;
};

const slimLayer = (fields, keepKeys, keepFeature, noteFeature, extent) => {
  const oldExtent = readVarint(fields.find((f) => f.number === LAYER_EXTENT)?.raw ?? Buffer.from([0x28, 0x80, 0x20]), 1)[0];
  const scale = extent / oldExtent;
  const keys = fields.filter((f) => f.number === KEY).map((f) => f.payload.toString());
  const values = fields.filter((f) => f.number === VALUE);
  const keyMap = new Map();
  const valueMap = new Map();
  const features = [];
  for (const field of fields.filter((f) => f.number === FEATURE)) {
    const parts = readFields(field.payload);
    const tags = readPacked(parts.find((part) => part.number === FEATURE_TAGS)?.payload ?? Buffer.alloc(0));
    const properties = {};
    for (let i = 0; i < tags.length; i += 2) properties[keys[tags[i]]] = readValue(values[tags[i + 1]].payload);
    if (keepFeature && !keepFeature(properties)) continue;
    const typeField = parts.find((part) => part.number === FEATURE_TYPE);
    const type = typeField ? readVarint(typeField.raw, 1)[0] : 0;
    const geometry = simplifyGeometry(parts.find((part) => part.number === FEATURE_GEOMETRY).payload, type, scale);
    if (!geometry) continue;
    noteFeature?.(properties);
    const kept = [];
    for (let i = 0; i < tags.length; i += 2) {
      if (!keepKeys.has(keys[tags[i]])) continue;
      if (!keyMap.has(tags[i])) keyMap.set(tags[i], keyMap.size);
      if (!valueMap.has(tags[i + 1])) valueMap.set(tags[i + 1], valueMap.size);
      kept.push(keyMap.get(tags[i]), valueMap.get(tags[i + 1]));
    }
    features.push(
      bytesField(
        FEATURE,
        Buffer.concat(
          parts
            .filter((part) => ![FEATURE_ID, FEATURE_TAGS, FEATURE_GEOMETRY].includes(part.number))
            .map((part) => part.raw)
            .concat(bytesField(FEATURE_GEOMETRY, geometry))
            .concat(kept.length ? [bytesField(FEATURE_TAGS, Buffer.concat(kept.map(varintBytes)))] : []),
        ),
      ),
    );
  }
  if (!features.length) return null;
  return Buffer.concat([
    ...fields.filter((f) => ![FEATURE, KEY, VALUE, LAYER_EXTENT].includes(f.number)).map((f) => f.raw),
    varintBytes(LAYER_EXTENT * 8 + VARINT),
    varintBytes(extent),
    ...features,
    ...[...keyMap.keys()].map((index) => bytesField(KEY, Buffer.from(keys[index]))),
    ...[...valueMap.keys()].map((index) => values[index].raw),
  ]);
};

// plan: Map of layer name to { keys: Set, keepFeature?: (properties) => boolean, noteFeature?: (properties) => void, extent?: number }.
export const slimTile = (tile, plan, extent) =>
  Buffer.concat(
    readFields(tile).flatMap((field) => {
      if (field.number !== LAYER) return [field.raw];
      const parts = readFields(field.payload);
      const name = parts.find((part) => part.number === NAME).payload.toString();
      const rule = plan.get(name);
      if (!rule) return [];
      const layer = slimLayer(parts, rule.keys, rule.keepFeature, rule.noteFeature, rule.extent ?? extent);
      return layer ? [bytesField(LAYER, layer)] : [];
    }),
  );

// Keeps only the characters a map draws from a glyph range file: stacks > font > glyphs > id.
const FONTSTACK = 1;
const GLYPH = 3;
const GLYPH_ID = 1;
const readVarintField = (bytes, number) => {
  const field = readFields(bytes).find((candidate) => candidate.number === number);
  return readVarint(field.raw, 1)[0];
};
export const subsetGlyphs = (file, characters) =>
  Buffer.concat(
    readFields(file).map((stack) =>
      stack.number === FONTSTACK
        ? bytesField(
            FONTSTACK,
            Buffer.concat(
              readFields(stack.payload)
                .filter((part) => part.number !== GLYPH || characters.has(readVarintField(part.payload, GLYPH_ID)))
                .map((part) => part.raw),
            ),
          )
        : stack.raw,
    ),
  );

// The attributes a style reads, per source layer, and the lowest zoom each is drawn at.
export const readStyleNeeds = (style) => {
  const needs = new Map();
  const collect = (node, keys) => {
    if (typeof node === "string") {
      for (const [, token] of node.matchAll(/\{([^}]+)\}/g)) keys.add(token);
      return;
    }
    if (Array.isArray(node)) {
      if (["get", "has", "!has", "==", "!=", "in", "!in", ">", ">=", "<", "<="].includes(node[0]) && typeof node[1] === "string") {
        keys.add(node[1]);
      }
      node.forEach((child) => collect(child, keys));
      return;
    }
    if (node && typeof node === "object") Object.values(node).forEach((child) => collect(child, keys));
  };
  for (const layer of style.layers) {
    const sourceLayer = layer["source-layer"];
    if (!sourceLayer) continue;
    const need = needs.get(sourceLayer) ?? { keys: new Set(), minzoom: Infinity };
    collect([layer.filter, layer.layout, layer.paint], need.keys);
    need.minzoom = Math.min(need.minzoom, layer.minzoom ?? 0);
    needs.set(sourceLayer, need);
  }
  return needs;
};
