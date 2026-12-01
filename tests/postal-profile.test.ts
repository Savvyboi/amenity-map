import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import profileSources from '../config/area-profiles.v1.json' with { type: 'json' };
import { createPostalProfileLoader } from '../src/platform/postal-profile.ts';

const root = new URL('../public/data/', import.meta.url);
const base = new URL('https://profiles.example/data/');
const sources = {
  geometryRelease: profileSources.geometry_release_id,
  geometrySha256: profileSources.geometry_sha256,
  workspace: { ...profileSources.workspace, url: new URL(profileSources.workspace.url, base).href },
  spatial: { ...profileSources.spatial, url: new URL(profileSources.spatial.url, base).href },
};
const fetchData: typeof fetch = async input => {
  const url = new URL(String(input));
  assert.equal(url.origin, base.origin);
  assert.ok(url.pathname.startsWith(base.pathname));
  return new Response(await readFile(new URL(url.pathname.slice(base.pathname.length), root)));
};

test('the verified Turku profile joins 104 Paavo fields, price levels, and geographic noise overlap', async () => {
  const controller = new AbortController();
  try {
    const loader = createPostalProfileLoader(sources, controller.signal, fetchData);
    const [stats, geography, prices] = await Promise.all([loader.statistics('20100', '853'), loader.spatial('20100'), loader.prices('20100')]);
    assert.equal(stats.fields.length, 104);
    assert.equal(stats.current.he_vakiy, 31_156);
    assert.equal(stats.current.hr_mtu, 24_798);
    assert.deepEqual(stats.history.hr_mtu.at(-1), [2024, 24_798]);
    assert.equal(geography?.eu_lnight_contour_overlap_pct, 13.1449);
    assert.equal(geography?.lipas_point_sites_reported, 66);
    assert.deepEqual(prices['2']?.at(-1), [2025, 3_376]);
    await assert.rejects(loader.statistics('20100', '091'), /different municipality/);
  } finally { controller.abort(); }
});

test('missing compatible price geography does not become a zero or an inferred match', async () => {
  const controller = new AbortController();
  try {
    const loader = createPostalProfileLoader(sources, controller.signal, fetchData);
    assert.deepEqual(await loader.prices('99999'), {});
    const mismatched = createPostalProfileLoader({ ...sources, geometrySha256: '0'.repeat(64) }, controller.signal, fetchData);
    await assert.rejects(mismatched.statistics('20100', '853'), /differs from the map geometry/);
  } finally { controller.abort(); }
});
