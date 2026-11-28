export const categories = ['groceries', 'errands', 'health', 'community', 'food_drink', 'recreation'];
export const detailBlock = id => {
  const [, grid, x, y] = id.split(':');
  if (grid !== '250') throw new Error('Unrecognised grid identity');
  return `detail_block_${Math.floor(Number(x) / 5000)}_${Math.floor(Number(y) / 5000)}`;
};

// Positional fields and a shared regional (place ID, display name) table. Masks preserve
// absent properties separately from null and zero. Keys use dense ordinals into the cell index.
const detailKeys = ['cell_id', 'municipality_code', 'score', 'band', 'land_context', 'quality',
  'oasis_eligible', 'oasis_candidate', 'nearby_name', 'category_scores', 'population', 'sampling', 'categories'];
const resultKeys = ['score', 'nearest_time_s', 'status', 'within_15_min', 'count_is_lower_bound', 'places'];
const populationKeys = ['source_resolution_m', 'residents', 'status', 'source_grid_id', 'source_population', 'reference_date'];
const samplingKeys = ['count', 'score_min', 'score_max', 'representative_coordinates', 'residential_building_evidence', 'method'];
const cellKeys = detailKeys.slice(2, 10);

function tuple(record, keys, convert = (_, value) => value) {
  let mask = 0;
  const fields = [];
  for (const [index, key] of keys.entries()) {
    if (!Object.hasOwn(record, key)) continue;
    mask |= 1 << index;
    fields.push(convert(key, record[key]));
  }
  if (fields.length !== Object.keys(record).length) throw new Error('Unrecognised record field');
  return [mask, ...fields];
}

function record([mask, ...fields], keys, convert = (_, value) => value) {
  if (mask >>> keys.length) throw new Error('Invalid field mask');
  let offset = 0;
  const entries = [];
  for (const [index, key] of keys.entries()) {
    if (mask & (1 << index)) entries.push([key, convert(key, fields[offset++])]);
  }
  if (offset !== fields.length) throw new Error('Invalid field count');
  return Object.fromEntries(entries);
}

export function packDetails(details, ordinals, placeOrdinal, cap = Infinity) {
  return Object.entries(details).map(([id, detail]) => [
    ordinals.get(id),
    tuple(detail, detailKeys, (key, value) => {
      if (key === 'cell_id') {
        if (value !== id) throw new Error('Inconsistent detail identity');
        return 0;
      }
      if (key === 'population') return tuple(value, populationKeys);
      if (key === 'sampling') return tuple(value, samplingKeys);
      if (key === 'category_scores') return tuple(value, categories);
      if (key === 'categories') return tuple(value, categories, (_, result) =>
        tuple(result, resultKeys, (field, data) => field === 'places' ?
          data.slice(0, cap).map(place => [placeOrdinal(place), place.time_s]) : data));
      return value;
    }),
  ]);
}

export function unpackDetails(rows, ids, places) {
  return Object.fromEntries(rows.map(([ordinal, fields]) => {
    const id = ids[ordinal];
    if (!id) throw new Error('Unknown cell ordinal');
    return [id, record(fields, detailKeys, (key, value) => {
      if (key === 'cell_id') return id;
      if (key === 'population') return record(value, populationKeys);
      if (key === 'sampling') return record(value, samplingKeys);
      if (key === 'category_scores') return record(value, categories);
      if (key === 'categories') return record(value, categories, (_, result) =>
        record(result, resultKeys, (field, data) => field === 'places' ?
          data.map(([index, time_s]) => {
            const [place_id, name] = places[index];
            return { place_id, name, time_s };
          }) : data));
      return value;
    })];
  }));
}

function coordinates(shape) {
  return shape.type === 'Polygon' ? shape.coordinates.flat() : shape.coordinates.flat(2);
}

export function packLookup(features) {
  const codes = [...new Set(features.map(feature => feature.properties.municipality_code))];
  const rows = features.map(({ id, properties, geometry }) => {
    const parts = id.split(':');
    const code = properties.municipality_code;
    if (parts.length !== 5 || parts[0] !== '3067' || parts[1] !== '250' || parts[4] !== code ||
        id !== properties.cell_id || parts.slice(2, 4).some(value => !/^\d+$/.test(value) || Number(value) % 250)) {
      throw new Error('Unrecognised cell identity');
    }
    const positions = coordinates(geometry);
    const [x, y] = positions.reduce(([sumX, sumY], [lon, lat]) => [sumX + lon, sumY + lat], [0, 0]);
    const { cell_id, municipality_code, ...data } = properties;
    return [Number(parts[2]) / 250, Number(parts[3]) / 250, codes.indexOf(code),
      [Math.round(x / positions.length * 1e6), Math.round(y / positions.length * 1e6)],
      tuple(data, cellKeys, (key, value) => key === 'category_scores' ? tuple(value, categories) : value)];
  });
  return { codes, rows };
}

export function unpackLookup({ codes, rows }) {
  return rows.map(([x, y, codeIndex, center, fields]) => {
    const code = codes[codeIndex];
    const id = `3067:250:${x * 250}:${y * 250}:${code}`;
    return {
      id,
      center: center.map(value => value / 1e6),
      properties: {
        cell_id: id, municipality_code: code,
        ...record(fields, cellKeys, (key, value) => key === 'category_scores' ? record(value, categories) : value),
      },
    };
  });
}

// Integer deltas are used only when they reproduce the published vertex exactly.
// Clipped coast/boundary fragments and holes are preserved.
function packRing(ring) {
  let x = 0;
  let y = 0;
  return ring.flatMap(([lon, lat]) => {
    const nextX = Math.round(lon * 1e6);
    const nextY = Math.round(lat * 1e6);
    if (nextX / 1e6 !== lon || nextY / 1e6 !== lat) throw new Error('Non-microdegree geometry');
    const delta = [nextX - x, nextY - y];
    x = nextX;
    y = nextY;
    return delta;
  });
}

function unpackRing(values) {
  let x = 0;
  let y = 0;
  const ring = [];
  for (let index = 0; index < values.length; index += 2) {
    x += values[index];
    y += values[index + 1];
    ring.push([x / 1e6, y / 1e6]);
  }
  return ring;
}

export function packGeometry({ type, coordinates }) {
  if (type === 'Polygon') return [0, coordinates.map(packRing)];
  if (type === 'MultiPolygon') return [1, coordinates.map(polygon => polygon.map(packRing))];
  throw new Error('Unrecognised cell geometry');
}

export function unpackGeometry([multi, coordinates]) {
  return multi ? { type: 'MultiPolygon', coordinates: coordinates.map(polygon => polygon.map(unpackRing)) } :
    { type: 'Polygon', coordinates: coordinates.map(unpackRing) };
}
