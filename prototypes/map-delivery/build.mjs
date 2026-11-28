import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { posix, join } from 'node:path';
import { brotli, encode, inventory, original, output, sha, writeJson } from './inventory.mjs';
import { categories, detailBlock, packDetails, packGeometry, packLookup, unpackDetails, unpackGeometry, unpackLookup } from './codec.mjs';

const samples = new Map([['091', 'helsinki'], ['853', 'turku-raisio'], ['599', 'pedersore']]);
const byKey = new Map(inventory.objects.map(item => [item.key, item]));
const catalogKey = inventory.selections.find(item => item.group === 'amenity').manifest_key;
const resolveKey = (base, relative) => new URL(relative, 'https://local/' + base).pathname.slice(1);
const read = async key => original(byKey.get(key));
const tally = { regions: 0, cells: 0, details: 0, finiteZero: 0, nullScores: 0, categoryZero: 0,
  categoryMissing: 0, evidenceEntries: 0, removedEvidenceEntries: 0, removedSourceRows: 0 };
const outputRoot = join(output, 'samples');
const catalog = JSON.parse(await read(catalogKey));
const results = [];

for (const region of catalog.regions) {
  const manifestKey = resolveKey(catalogKey, region.manifest.url);
  const manifest = JSON.parse(await read(manifestKey));
  const regionSample = region.municipality_codes.map(code => samples.get(code)).find(Boolean);
  const sampleRoot = regionSample ? join(outputRoot, regionSample) : null;
  const pin = name => resolveKey(manifestKey, manifest.artifacts[name].url);
  const get = async name => JSON.parse(await read(pin(name)));
  const sources = {};
  const files = {};
  const compact = async (name, json, target = files) => {
    const raw = encode(json);
    const bytes = brotli(raw);
    target[name] = { bytes: bytes.length, decoded: raw.length, sha256: sha(raw), stored_sha256: sha(bytes) };
    if (sampleRoot) await writeFile(join(sampleRoot, name + '.json.br'), bytes);
  };
  if (sampleRoot) await mkdir(sampleRoot, { recursive: true });
  const groups = [];
  const removed = [];
  for (const key of ['cells', ...(manifest.collection_shards?.cells ?? [])]) {
    const raw = await get(key);
    groups.push(raw.features);
    removed.push(pin(key));
  }
  const features = groups.flat();
  const lookup = packLookup(features);
  const rows = unpackLookup(lookup);
  for (let index = 0; index < rows.length; index++) assert.deepEqual(rows[index].properties, features[index].properties);
  const ids = rows.map(row => row.id);
  const ordinals = new Map(ids.map((id, index) => [id, index]));
  assert.equal(ordinals.size, features.length);
  const index = await get('detail_index');
  const placeCatalog = (await Promise.all(['places', ...(manifest.collection_shards?.places ?? [])].map(get))).flat();
  const placesById = new Map(placeCatalog.map(value => [value.id, value]));
  await compact('lookup', lookup);
  const geometryNames = [];
  for (const [i, group] of groups.entries()) {
    const packed = group.map(feature => packGeometry(feature.geometry));
    for (let j = 0; j < packed.length; j++) assert.deepEqual(unpackGeometry(packed[j]), group[j].geometry);
    const name = 'geometry-' + i;
    geometryNames.push(name);
    await compact(name, packed);
  }
  const dictionary = [];
  const dictionaryIndex = new Map();
  function placeOrdinal({ place_id, name }) {
    const key = JSON.stringify([place_id, name]);
    if (!dictionaryIndex.has(key)) {
      dictionaryIndex.set(key, dictionary.length);
      dictionary.push([place_id, name]);
    }
    return dictionaryIndex.get(key);
  }
  const reduced = {};
  const sampleIds = new Set();
  const evidenceSeen = new Set();
  for (const block of Object.keys(manifest.artifacts).filter(key => key.startsWith('detail_block_'))) {
    const originals = await get(block);
    const packed = packDetails(originals, ordinals, placeOrdinal);
    assert.deepEqual(unpackDetails(packed, ids, dictionary), originals);
    const compactReduced = packDetails(originals, ordinals, placeOrdinal, 1);
    const expectedReduced = structuredClone(originals);
    for (const [id, detail] of Object.entries(originals)) {
      assert.equal(block, detailBlock(id));
      assert.equal(index[id], block);
      assert(!evidenceSeen.has(id));
      evidenceSeen.add(id);
      const cell = rows[ordinals.get(id)].properties;
      for (const key of Object.keys(cell)) {
        if (key === 'category_scores') continue;
        assert.deepEqual(detail[key], cell[key]);
      }
      for (const category of categories) {
        const result = detail.categories[category];
        assert.equal(result?.score, cell.category_scores?.[category]);
        if (!result) tally.categoryMissing++;
        if (result?.score === 0) tally.categoryZero++;
        if (!result) continue;
        const places = result.places;
        tally.evidenceEntries += places.length;
        tally.removedEvidenceEntries += Math.max(0, places.length - 1);
        expectedReduced[id].categories[category].places = places.slice(0, 1);
        for (const evidence of places) {
          const place = placesById.get(evidence.place_id);
          assert(place && (place.categories ?? [place.category]).includes(category) && evidence.time_s <= 1800);
        }
      }
      if (detail.score === null) tally.nullScores++;
      if (detail.score === 0) tally.finiteZero++;
      if (regionSample && (sampleIds.size < 6 || detail.score === 0 && !sampleIds.has('zero') ||
          detail.score === null && !sampleIds.has('null'))) {
        if (detail.score === 0) sampleIds.add('zero');
        if (detail.score === null) sampleIds.add('null');
        sampleIds.add(id);
      }
    }
    assert.deepEqual(unpackDetails(compactReduced, ids, dictionary), expectedReduced);
    removed.push(pin(block));
    await compact(block, packed);
    await compact('nearest-' + block, compactReduced, reduced);
  }
  assert.equal(evidenceSeen.size, Object.keys(index).length);
  assert.equal(evidenceSeen.size, features.length);
  removed.push(pin('detail_index'));
  await compact('dictionary', dictionary);
  const context = ['context', ...(manifest.collection_shards?.context ?? [])];
  const sourceParts = ['cells', ...(manifest.collection_shards?.cells ?? []), ...context, 'places',
    ...(manifest.collection_shards?.places ?? []), 'municipalities', 'oases', 'details', 'detail_index'];
  if (sampleRoot) {
    for (const name of [...sourceParts, ...new Set([...sampleIds].filter(id => id.includes(':')).map(detailBlock))]) {
      const raw = await read(pin(name));
      const compressed = brotli(raw);
      if (compressed.length < raw.length) {
        await writeFile(join(sampleRoot, 'original-' + name + '.json.br'), compressed);
        sources[name] = { bytes: compressed.length, decoded: raw.length, sha256: sha(raw), encoding: 'br' };
      } else {
        await writeFile(join(sampleRoot, 'original-' + name + '.json'), raw);
        sources[name] = { bytes: raw.length, decoded: raw.length, sha256: sha(raw), encoding: 'identity' };
      }
    }
    await writeJson(join(sampleRoot, 'review.json'), {
      region: regionSample, manifestKey, codes: region.municipality_codes, files, sources, reduced, geometryNames,
      surfaceCoordinates: manifest.surface_coordinates, attribution: manifest.attribution,
      sourceDate: manifest.source_date, limitations: manifest.limitations,
      sampleIds: [...sampleIds].filter(id => id.includes(':')),
    });
  }
  // Size real, hash-pinned runtime manifests for each option. Source raster/attribution metadata stays reachable.
  function deliveryManifest(outputs, variant) {
    return {
      version: 1, variant, source: { key: manifestKey, sha256: region.manifest.sha256 },
      files: outputs, geometry: geometryNames.filter(name => name in outputs),
    };
  }
  const base = {};
  const baked = Object.fromEntries(Object.entries(files).filter(([name]) => !geometryNames.includes(name)));
  const nearest = Object.fromEntries(Object.entries(files).filter(([name]) => !name.startsWith('detail_block_')));
  Object.assign(nearest, reduced);
  for (const [variant, objects] of Object.entries({ hybrid: files, baked, nearest })) {
    const manifestName = 'index-' + variant;
    await compact(manifestName, deliveryManifest(objects, variant), base);
  }
  results.push({
    codes: region.municipality_codes, sample: regionSample ?? null, removed, rows: rows.length, dictionary: dictionary.length,
    stored: Object.fromEntries(Object.entries({ hybrid: files, baked, nearest }).map(([variant, objects]) =>
      [variant, { bytes: Object.values(objects).reduce((sum, file) => sum + file.bytes, 0) + base['index-' + variant].bytes,
        objects: Object.keys(objects).length + 1 }])),
    ...(sampleRoot ? { files, sources, reduced, geometryNames } : {}),
  });
  tally.regions++;
  tally.cells += features.length;
  tally.details += evidenceSeen.size;
  tally.removedSourceRows += removed.length;
  if (tally.regions % 20 === 0) console.log('Verified regions', tally.regions);
}

await writeJson(join(output, 'compact-benchmark.json'), { tally, regions: results });
console.log(tally);
