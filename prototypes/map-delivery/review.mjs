import { categories, detailBlock, unpackDetails, unpackGeometry, unpackLookup } from './codec.mjs';

const select = id => document.getElementById(id);
const canvas = select('map');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const categoryNames = { access: 'All amenities', groceries: 'Groceries', errands: 'Errands', health: 'Health',
  community: 'Community', food_drink: 'Food and drink', recreation: 'Recreation' };
const theme = await fetch('/theme.json').then(response => response.json());
for (const [value, label] of Object.entries(categoryNames)) select('category').add(new Option(label, value));
const metrics = window.reviewMetrics = { requests: [], startup: 0, geometry: 0, detail: 0, raster: 0, decode: 0, errors: [], selected: null };
const state = { rows: [], ids: [], selected: null, image: null, geometry: null, bank: new Map(), limit: 18, view: null, epoch: 0, selectionEpoch: 0 };
let controller;
const mercatorY = latitude => Math.asinh(Math.tan(latitude * Math.PI / 180)) * 180 / Math.PI;
const score = (row, category) => category === 'access' ? row.properties.score : (row.properties.category_scores?.[category] ?? null) === null ?
  null : row.properties.category_scores[category] * 100;
const category = () => select('category').value;
const variant = () => select('variant').value;
const legacy = () => ['compressed', 'identity'].includes(variant());
const isExact = () => select('exact').getAttribute('aria-pressed') === 'true';
const round = value => Math.round(value * 100) / 100;
const valueText = value => value === null ? 'Unknown' : String(round(value));
const path = name => '/sample/' + select('region').value + '/' + name;
const append = (node, tag, content) => {
  const child = document.createElement(tag);
  child.textContent = content;
  node.append(child);
  return child;
};
function expectCurrent(epoch) {
  if (epoch !== state.epoch) throw new DOMException('Region changed', 'AbortError');
}
async function json(name, pin, phase) {
  const url = path(name + '.json');
  const response = await fetch(url, { signal: controller.signal });
  if (!response.ok) throw new Error('Failed to load ' + name);
  const body = await response.arrayBuffer();
  const start = performance.now();
  if (pin) {
    const digest = await crypto.subtle.digest('SHA-256', body);
    const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (body.byteLength !== pin.decoded || actual !== pin.sha256) throw new Error('Content pin mismatch ' + name);
  }
  const value = JSON.parse(new TextDecoder().decode(body));
  metrics.decode += performance.now() - start;
  metrics.requests.push({ name, phase, bytes: Number(response.headers.get('content-length')), decoded: body.byteLength });
  return value;
}
function original(name, phase) {
  return json((variant() === 'identity' ? 'raw-' : 'original-') + name, state.review.sources[name], phase);
}
async function loadImage() {
  const epoch = state.epoch;
  const chosenCategory = category();
  const start = performance.now();
  const url = path((legacy() ? 'raw-' : '') + 'surface-' + chosenCategory + (legacy() ? '.png' : '.webp'));
  const response = await fetch(url, { signal: controller.signal });
  if (!response.ok) throw new Error('Could not load baked layer');
  const image = await createImageBitmap(await response.blob());
  expectCurrent(epoch);
  if (chosenCategory !== category()) { image.close(); return; }
  state.image?.close();
  state.image = image;
  metrics.requests.push({ name: 'surface-' + chosenCategory, phase: 'raster', bytes: Number(response.headers.get('content-length')),
    decoded: image.width * image.height * 4 });
  metrics.raster = performance.now() - start;
}
function bounds(coordinates) {
  const [[west, north], , [east, south]] = coordinates;
  return [west, mercatorY(south), east, mercatorY(north)];
}
function toCanvas([longitude, latitude]) {
  const [west, south, east, north] = state.view;
  return [canvas.width * (longitude - west) / (east - west), canvas.height * (north - mercatorY(latitude)) / (north - south)];
}
function color(value) {
  if (value === null) return theme.unknown;
  const stops = theme.stops;
  const upper = stops.findIndex(([stop]) => stop >= value);
  if (upper <= 0) return upper === 0 ? stops[0][1] : stops.at(-1)[1];
  const [min, from] = stops[upper - 1];
  const [max, to] = stops[upper];
  const weight = (value - min) / (max - min);
  const rgb = [1, 3, 5].map(i => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - weight) + parseInt(to.slice(i, i + 2), 16) * weight));
  return 'rgb(' + rgb.join(',') + ')';
}
function polygonPath(geometry) {
  const path = new Path2D();
  const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
  for (const ring of rings) {
    path.moveTo(...toCanvas(ring[0]));
    for (const point of ring.slice(1)) path.lineTo(...toCanvas(point));
    path.closePath();
  }
  return path;
}
function draw() {
  if (!state.view) return;
  metrics.viewBounds = state.view;
  ctx.fillStyle = theme.water;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (state.image && !isExact()) {
    const [[west, north], , [east, south]] = state.review.surfaceCoordinates;
    const [x, y] = toCanvas([west, north]);
    const [right, bottom] = toCanvas([east, south]);
    ctx.drawImage(state.image, x, y, right - x, bottom - y);
  }
  let selectedPath;
  if (isExact() && state.geometry) {
    for (const [index, geometry] of state.geometry.entries()) {
      const row = state.rows[index];
      const path = polygonPath(geometry);
      ctx.fillStyle = color(score(row, category()));
      ctx.fill(path, 'evenodd');
      if (row.id === state.selected) selectedPath = path;
    }
  }
  ctx.strokeStyle = '#fff2b3';
  ctx.lineWidth = 3;
  if (selectedPath) ctx.stroke(selectedPath);
  else if (state.selected) {
    const center = state.rows.find(row => row.id === state.selected)?.center;
    if (center) {
      ctx.beginPath();
      ctx.arc(...toCanvas(center), 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
function label(row) {
  return (row.properties.nearby_name ?? row.id) + ' · ' + valueText(score(row, category()));
}
function renderLookup() {
  const results = select('results');
  const query = select('query').value.trim().toLocaleLowerCase();
  const matches = state.rows.filter(row => (row.id + ' ' + (row.properties.nearby_name ?? '')).toLocaleLowerCase().includes(query));
  results.replaceChildren();
  for (const row of matches.slice(0, state.limit)) {
    const button = append(results, 'button', label(row));
    button.type = 'button';
    button.dataset.id = row.id;
    button.setAttribute('aria-pressed', String(state.selected === row.id));
    button.addEventListener('click', () => run(selectRow(row.id)));
  }
  select('result-count').textContent = matches.length.toLocaleString() + ' cells';
  select('more').hidden = matches.length <= state.limit;
}
function renderDetail(detail) {
  const panel = select('detail');
  panel.replaceChildren();
  const selected = state.rows.find(row => row.id === detail.cell_id);
  append(panel, 'h3', label(selected));
  append(panel, 'p', detail.cell_id);
  append(panel, 'p', detail.quality === 'limited' ? 'Limited input. Score unavailable.' : 'Provisional walking model.');
  for (const group of categories) {
    if (category() !== 'access' && group !== category()) continue;
    const result = detail.categories[group];
    const status = !result ? 'Unknown' : result.nearest_time_s === null ? 'No place within 30 minutes' : result.nearest_time_s + ' seconds';
    append(panel, 'h4', categoryNames[group] + ' · ' + status);
    if (!result) continue;
    append(panel, 'p', (result.count_is_lower_bound ? 'At least ' : '') + result.within_15_min + ' within 15 minutes');
    for (const place of result.places) {
      const paragraph = append(panel, 'p', ' ');
      const title = place.name + ' · ' + place.time_s + ' seconds';
      if (/^osm:(node|way|relation)\/\d+$/.test(place.place_id)) {
        const link = append(paragraph, 'a', title);
        link.href = 'https://www.openstreetmap.org/' + place.place_id.slice(4);
      } else paragraph.textContent = title + ' · ' + place.place_id;
    }
  }
  if (detail.sampling) append(panel, 'p', 'Walking samples ' + detail.sampling.count + ' · score range ' +
    detail.sampling.score_min + '–' + detail.sampling.score_max);
  const population = detail.population;
  if (population.source_population !== undefined) append(panel, 'p', 'Population in the source 1 km grid ' + population.source_population +
    ' · ' + population.reference_date);
  else append(panel, 'p', 'Population context unavailable');
}
async function selectRow(id) {
  const epoch = state.epoch;
  const choice = ++state.selectionEpoch;
  const start = performance.now();
  const block = detailBlock(id);
  const loaded = state.bank.get(block);
  let detail = loaded;
  if (!detail) {
    if (legacy()) detail = await original(block, 'detail');
    else {
      const name = variant() === 'nearest' ? 'nearest-' + block : block;
      const [rows, dictionary] = await Promise.all([
        json(name, state.index.files[name], 'detail'),
        state.dictionary ??= json('dictionary', state.index.files.dictionary, 'detail'),
      ]);
      expectCurrent(epoch);
      detail = unpackDetails(rows, state.ids, dictionary);
    }
  }
  expectCurrent(epoch);
  if (choice !== state.selectionEpoch) return;
  if (!detail[id]) throw new Error('Missing selected cell evidence');
  state.bank.set(block, detail);
  if (state.bank.size > 8) state.bank.delete(state.bank.keys().next().value);
  state.selected = id;
  metrics.selected = detail[id];
  metrics.detail = performance.now() - start;
  document.querySelectorAll('#results button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.id === id)));
  draw();
  renderDetail(detail[id]);
}
async function ensureGeometry() {
  if (state.geometry) return;
  const epoch = state.epoch;
  const start = performance.now();
  const pending = state.geometryTask ??= Promise.all(state.index.geometry.map(name => json(name, state.index.files[name], 'geometry')));
  const groups = await pending;
  expectCurrent(epoch);
  state.geometry = groups.flat().map(unpackGeometry);
  if (state.geometry.length !== state.rows.length) throw new Error('Geometry and lookup indexes differ');
  metrics.geometry = performance.now() - start;
}
function sourceLinks() {
  const section = select('sources');
  section.replaceChildren();
  append(section, 'h2', 'Sources and limitations');
  append(section, 'p', 'Source snapshot ' + state.review.sourceDate);
  for (const source of state.review.attribution) {
    const item = append(section, 'p', source.label + ' · ' + source.licence + ' ');
    if (source.url) append(item, 'a', 'Source').href = source.url;
  }
  for (const text of state.review.limitations) append(section, 'p', text);
}
async function start() {
  controller?.abort();
  controller = new AbortController();
  const epoch = ++state.epoch;
  const start = performance.now();
  Object.assign(metrics, { requests: [], startup: 0, geometry: 0, detail: 0, raster: 0, decode: 0, selected: null, mapSelection: null, errors: [] });
  Object.assign(state, { rows: [], ids: [], geometry: null, geometryTask: null, dictionary: null, bank: new Map(),
    selected: null, limit: 18, review: null, index: null, view: null, zoom: 1 });
  select('exact').setAttribute('aria-pressed', 'false');
  select('exact').disabled = true;
  select('zoom-in').disabled = true;
  select('zoom-out').disabled = true;
  select('status').textContent = 'Loading region…';
  select('detail').replaceChildren();
  select('results').replaceChildren();
  const review = await json('review', null, 'harness');
  expectCurrent(epoch);
  state.review = review;
  state.view = bounds(review.surfaceCoordinates);
  const image = loadImage();
  if (legacy()) {
    const parts = Object.keys(review.sources).filter(name => !name.startsWith('detail_block_'));
    const docs = Object.fromEntries(await Promise.all(parts.map(async name => [name, await original(name, 'startup')])));
    expectCurrent(epoch);
    const features = parts.filter(name => name === 'cells' || name.startsWith('cells_shard_')).flatMap(name => docs[name].features);
    state.geometry = features.map(row => row.geometry);
    state.rows = features.map(row => ({ id: row.id, properties: row.properties, center: row.geometry.coordinates.flat(Infinity)
      .reduce((values, number, i, array) => { values[i % 2] += number / (array.length / 2); return values; }, [0, 0]) }));
  } else {
    const index = await json('index-' + variant(), null, 'startup');
    const packed = await json('lookup', index.files.lookup, 'startup');
    expectCurrent(epoch);
    state.index = index;
    state.rows = unpackLookup(packed);
  }
  state.ids = state.rows.map(row => row.id);
  await image;
  expectCurrent(epoch);
  metrics.startup = performance.now() - start;
  renderLookup();
  draw();
  sourceLinks();
  select('exact').disabled = variant() === 'baked';
  select('zoom-in').disabled = false;
  select('status').textContent = variant() === 'baked' ? 'Ready · map clicks use the nearest cell center' :
    variant() === 'nearest' ? 'Ready · evidence lists the first facility per category' : 'Ready';
  append(select('detail'), 'p', 'Select a cell to inspect its evidence.');
}
async function mapClick(event) {
  if (!state.rows.length) return;
  const rect = canvas.getBoundingClientRect();
  const point = [canvas.width * (event.clientX - rect.x) / rect.width,
    canvas.height * (event.clientY - rect.y) / rect.height];
  metrics.mapPoint = point;
  if (variant() === 'baked') {
    const visible = ctx.getImageData(Math.floor(point[0]), Math.floor(point[1]), 1, 1).data;
    if (visible[0] === 24 && visible[1] === 56 && visible[2] === 68) return;
    let distance = Infinity;
    let candidate;
    for (const row of state.rows) {
      const [x, y] = toCanvas(row.center);
      const d = (x - point[0]) ** 2 + (y - point[1]) ** 2;
      if (d < distance) { distance = d; candidate = row; }
    }
    if (candidate) {
      await selectRow(candidate.id);
      metrics.mapSelection = candidate.id;
    }
  } else {
    await ensureGeometry();
    const index = state.geometry.findIndex(geometry => ctx.isPointInPath(polygonPath(geometry), ...point, 'evenodd'));
    if (index >= 0) {
      await selectRow(state.ids[index]);
      metrics.mapSelection = state.ids[index];
    }
  }
}
function run(work) {
  work.catch(error => {
    if (error.name === 'AbortError') return;
    metrics.errors.push(error.message);
    select('status').textContent = 'Error · ' + error.message;
  });
}
async function zoom(direction) {
  const next = Math.max(1, Math.min(8, state.zoom * direction));
  if (next === state.zoom) return;
  const [west, south, east, north] = bounds(state.review.surfaceCoordinates);
  const focus = state.rows.find(row => row.id === state.selected)?.center;
  const x = focus?.[0] ?? (state.view[0] + state.view[2]) / 2;
  const y = focus ? mercatorY(focus[1]) : (state.view[1] + state.view[3]) / 2;
  const width = (east - west) / next;
  const height = (north - south) / next;
  const left = Math.max(west, Math.min(east - width, x - width / 2));
  const bottom = Math.max(south, Math.min(north - height, y - height / 2));
  state.zoom = next;
  state.view = [left, bottom, left + width, bottom + height];
  select('zoom-in').disabled = next >= 8;
  select('zoom-out').disabled = next <= 1;
  if (!legacy() && variant() !== 'baked') {
    if (next >= 2) await ensureGeometry();
    select('exact').setAttribute('aria-pressed', String(next >= 2));
  }
  draw();
}
select('zoom-in').addEventListener('click', () => run(zoom(2)));
select('zoom-out').addEventListener('click', () => run(zoom(0.5)));
select('exact').addEventListener('click', () => run((async () => {
  select('exact').setAttribute('aria-pressed', String(!isExact()));
  if (isExact()) await ensureGeometry();
  draw();
})()));
canvas.addEventListener('click', event => run(mapClick(event)));
select('query').addEventListener('input', () => { state.limit = 18; renderLookup(); });
select('more').addEventListener('click', () => { state.limit += 50; renderLookup(); });
select('region').addEventListener('change', () => run(start()));
select('variant').addEventListener('change', () => run(start()));
select('category').addEventListener('change', () => run((async () => {
  if (!state.rows.length) return;
  await loadImage();
  renderLookup();
  draw();
  if (metrics.selected) renderDetail(metrics.selected);
})()));
const params = new URLSearchParams(location.search);
if ([...select('region').options].some(option => option.value === params.get('region'))) select('region').value = params.get('region');
if ([...select('variant').options].some(option => option.value === params.get('variant'))) select('variant').value = params.get('variant');
run(start());
