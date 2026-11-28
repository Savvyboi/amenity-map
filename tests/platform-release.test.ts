import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadPlatformDataset, loadPlatformMunicipality } from '../src/platform/data.ts';
import { platformDatasetSchema, platformReleaseSchema } from '../src/platform/contracts.ts';

const payload = (code: string, domain: 'atlas' | 'livability' = 'atlas') => {
  const data = JSON.parse(readFileSync('public/data/platform/platform.json', 'utf8'));
  data.publication_state = 'development'; data.features = data.features.filter((f: { domain: string; municipality_code: string }) => f.domain === domain && f.municipality_code === code);
  data.metrics = data.metrics.filter((m: { domain: string }) => m.domain === domain).map((m: object) => ({ ...m, vintage: '2024', resolution: 'postal_code', measurement_type: 'measured', coverage_pct: 100, years_available: [2024] }));
  return data;
};
const ref = (url: string, body: string, codes?: string[]) => ({ url, sha256: createHash('sha256').update(body).digest('hex'), bytes: Buffer.byteLength(body), ...(codes ? { municipality_codes: codes } : {}) });
function release() {
  const files = new Map<string, string>(), requests: string[] = [];
  const atlas = JSON.stringify(payload('853')), turku = JSON.stringify(payload('853', 'livability')), helsinki = JSON.stringify(payload('091', 'livability'));
  files.set('/releases/v1/atlas.json', atlas); files.set('/releases/v1/turku.json', turku); files.set('/releases/v1/helsinki.json', helsinki);
  const manifest = { schema_version: 1, kind: 'platform_release', release_id: 'test-v1', generated_at: '2026-11-20T00:00:00Z', domains: [
    { domain: 'atlas', publication_state: 'development', feature_count: 3, municipality_codes: ['853'], limitations: [], artifacts: [ref('atlas.json', atlas)] },
    { domain: 'livability', publication_state: 'development', feature_count: 6, municipality_codes: ['091', '853'], limitations: ['Backbone only'], artifacts: [ref('turku.json', turku, ['853']), ref('helsinki.json', helsinki, ['091'])] },
  ] };
  function pin() { const body = JSON.stringify(manifest); files.set('/releases/v1/manifest.json', body); files.set('/current.json', JSON.stringify({ schema_version: 1, manifest_url: 'releases/v1/manifest.json', ...ref('ignored', body) }, (key, value) => key === 'url' ? undefined : value)); }
  pin();
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => { const path = new URL(String(input)).pathname; requests.push(path); assert.equal(init?.credentials, 'omit'); return new Response(files.get(path), { status: files.has(path) ? 200 : 404 }); }) as typeof fetch;
  return { files, requests, manifest, pin, fetcher };
}

test('pinned platform releases select municipal artifacts and reuse verified national data', async () => {
  const { fetcher, requests } = release();
  const turku = await loadPlatformDataset('https://example.test/current.json', undefined, fetcher, '853');
  assert.equal(turku.features.length, 6); assert.equal(turku.domainCoverage?.livability?.feature_count, 6);
  assert.equal(requests.includes('/releases/v1/helsinki.json'), false);
  const next = await loadPlatformMunicipality(turku, '091', undefined, fetcher);
  assert.equal(next.features.filter(f => f.domain === 'livability')[0].municipality_code, '091');
  assert.equal(requests.filter(path => path.endsWith('/atlas.json')).length, 1);
  await loadPlatformMunicipality(next, '853', undefined, fetcher);
  assert.equal(requests.filter(path => path.endsWith('/turku.json')).length, 1);
});
test('a map comparison fetches only the requested domain for the other municipality', async () => {
  const { fetcher, requests } = release();
  const data = await loadPlatformDataset('https://example.test/current.json', undefined, fetcher, '853');
  const atlas = await loadPlatformMunicipality(data, '091', undefined, fetcher, 'h3_r8', 'atlas');
  assert.ok(atlas.features.length > 0);
  assert.ok(atlas.features.every(feature => feature.domain === 'atlas'));
  assert.equal(atlas.domainCoverage?.livability?.feature_count, 6);
  assert.equal(requests.filter(path => path.endsWith('/atlas.json')).length, 1);
  assert.equal(requests.some(path => path.endsWith('/helsinki.json')), false);
});
test('manifest and artifact corruption are rejected before observations can render', async () => {
  for (const target of ['/releases/v1/manifest.json', '/releases/v1/atlas.json']) {
    const { files, fetcher } = release(); files.set(target, files.get(target)!.replace('2026', '2025'));
    await assert.rejects(loadPlatformDataset('https://example.test/current.json', undefined, fetcher, '853'), /checksum/);
  }
});
test('checksum-valid cross-domain and escaped municipal artifacts are refused', async () => {
  for (const crossDomain of [true, false]) {
    const { files, manifest, pin, fetcher } = release();
    const wrong = JSON.stringify(payload(crossDomain ? '853' : '091', crossDomain ? 'livability' : 'atlas'));
    files.set('/releases/v1/atlas.json', wrong); manifest.domains[0].artifacts = [ref('atlas.json', wrong)]; pin();
    await assert.rejects(loadPlatformDataset('https://example.test/current.json', undefined, fetcher, '853'), /domain|coverage/);
  }
});
test('unavailable domains stay empty and real payloads require source metadata', async () => {
  const { manifest, pin, fetcher } = release();
  manifest.domains[1] = { ...manifest.domains[1], publication_state: 'unavailable', artifacts: [], feature_count: 0, municipality_codes: [] }; pin();
  const data = await loadPlatformDataset('https://example.test/current.json', undefined, fetcher, '853');
  assert.equal(data.domainCoverage?.livability?.publication_state, 'unavailable'); assert.equal(data.features.some(f => f.domain === 'livability'), false);
  const invalid = payload('853'); delete invalid.metrics[0].vintage; assert.equal(platformDatasetSchema.safeParse(invalid).success, false);
  manifest.domains.push(manifest.domains[0]); assert.equal(platformReleaseSchema.safeParse(manifest).success, false);
});
