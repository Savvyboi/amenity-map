import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
const host = resolve('integrations/kotihiiri/site'), installed = join(host, 'node_modules/@kotihiiri/amenity-map');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function files(path) { const result = []; for (const entry of await readdir(path, { withFileTypes: true })) { const child = join(path, entry.name); if (entry.isDirectory()) result.push(...await files(child)); else result.push(child); } return result; }
const source = await readFile('artifacts/kotihiiri-amenity-map-0.6.0.tgz'), vendor = await readFile(join(host, 'vendor/kotihiiri-amenity-map-0.6.0.tgz'));
if (!source.equals(vendor)) throw new Error('Host vendor differs from final module');
const lock = JSON.parse(await readFile(join(host, 'package-lock.json'))), pin = lock.packages['node_modules/@kotihiiri/amenity-map'];
if (pin.version !== '0.6.0' || pin.integrity !== 'sha512-' + createHash('sha512').update(source).digest('base64')) throw new Error('Host lockfile integrity differs');
const runtime = await files(resolve('dist/widget')), installedRuntime = await files(join(installed, 'dist/widget'));
if (runtime.length !== installedRuntime.length) throw new Error('Host runtime contains missing/stale files');
for (const path of runtime) { const target = join(installed, 'dist/widget', relative(resolve('dist/widget'), path)); if (!(await readFile(path)).equals(await readFile(target))) throw new Error('Installed runtime differs from final build'); }
const routes = [];
for (const locale of ['fi', 'en', 'sv']) {
  const path = join(host, 'dist', locale === 'fi' ? '' : locale, 'kartta/index.html'), html = await readFile(path, 'utf8');
  if ((html.match(/<kotihiiri-map-platform\b/g) ?? []).length !== 1 || !html.includes('data/platform-live/candidate.json') || !html.includes('data/regions/current.json') || !html.includes(`data-locale="${locale}"`)) throw new Error(`Host route contract failed: ${locale}`);
  routes.push({ locale, bytes: Buffer.byteLength(html), one_mount_element: true });
}
const home = await readFile(join(host, 'dist/index.html'), 'utf8');
if (/MapPlatform\.astro_astro_type_script|maplibre-gl\.C|view-BlMriuNI/.test(home)) throw new Error('Homepage eagerly loads interactive map');
const artifacts = await files(join(host, 'dist')), chunks = [];
for (const path of artifacts.filter(p => /(?:maplibre|view-|atlas-|map-platform)/.test(p) && p.endsWith('.js'))) { const bytes = await readFile(path); chunks.push({ path: relative(join(host, 'dist'), path).replaceAll('\\', '/'), bytes: bytes.length, gzip_bytes: gzipSync(bytes).length }); }
const report = { module_version: '0.6.0', tarball_sha256: hash(source), tarball_bytes: source.length, installed_runtime_files_match: runtime.length, lockfile_integrity_matches: true, locales: routes, homepage_has_interactive_runtime: false, host_output_files: artifacts.length, host_output_bytes: (await Promise.all(artifacts.map(p => stat(p)))).reduce((n, s) => n + s.size, 0), emitted_chunks: chunks, browser_rendering_verified: false, browser_limit: 'Windows Computer Use URL-policy enforcement stopped UI inspection.' };
await writeFile('artifacts/platform-delivery/host-verification.json', JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report));
