/** Prepare explicit reviewed sidecars and a bounded, opaque 0.7.0 rollback graph. */
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';
import { immutable, hash, encode } from '../pipeline/platform_tiles/build.mjs';

const publicRoot = resolve('public'), artifactRoot = resolve('artifacts/data-work');
const validationPath = resolve('artifacts/data-work/validation-7387c5986c36e55c5450.json');
const validation = JSON.parse(await readFile(validationPath));
if (validation.status !== 'passed' || validation.network !== 'disabled' || !validation.baseline_pins_unchanged) throw new Error('Data validation gates have not passed');
for (const item of Object.values(validation.increments)) {
  const bytes = await readFile(resolve(item.manifest));
  if (item.status !== 'passed' || bytes.length !== item.bytes || hash(bytes) !== item.sha256) throw new Error('Validated increment changed');
}
const baseline = JSON.parse(await readFile('artifacts/data-work/baseline-d03ee179519619be521a.json'));
for (const pin of baseline.pins) {
  const bytes = await readFile(pin.path);
  if (bytes.length !== pin.bytes || hash(bytes) !== pin.sha256) throw new Error('Original baseline pointer/package changed');
}
await mkdir(artifactRoot,{recursive:true});
const atlasPath = resolve(validation.increments.atlas.manifest), atlasBytes = await readFile(atlasPath), atlas = JSON.parse(atlasBytes);
if (atlas.contract !== 'atlas-spatial-enrichment-v1' || atlas.publication_state !== 'development' || atlas.coverage.postal_areas !== 3018 || atlas.coverage.municipalities !== 308) throw new Error('Unaccepted Atlas review sidecar');
const evidenceFile = resolve(artifactRoot,'review-evidence.json');
const evidence = [{url:relative(artifactRoot,atlasPath).replaceAll('\\','/'),bytes:atlasBytes.length,sha256:hash(atlasBytes)}];
for (const ref of atlas.artifacts) {
  const path = resolve(dirname(atlasPath),ref.url), bytes = await readFile(path);
  if (bytes.length !== ref.bytes || hash(bytes) !== ref.sha256) throw new Error('Atlas review sidecar pin mismatch');
  evidence.push({url:relative(artifactRoot,path).replaceAll('\\','/'),bytes:ref.bytes,sha256:ref.sha256});
}
await immutable(evidenceFile,encode(evidence));

const inventory = JSON.parse(await readFile('artifacts/production-data/production-1140121b723cc702f6b11293/inventory.json'));
const pointer = await readFile('public/data/platform-live/candidate-next.json');
const placeholder = resolve(publicRoot,'data/review-retention/releases/_/manifest.json');
const manifest = {schema_version:1,contract:'review-rollback-graph-v1',publication_state:'development',
  baseline_package_id:inventory.package_id,
  pointer_snapshot:{url:'rollback-pointer.json',bytes:pointer.length,sha256:hash(pointer),kind:'artifact'},
  restore_target_key:'data/platform-live/current.json',
  note:'Dry-run retention only. The snapshot is the original platform-directory pointer body; restoring it requires separately authorized activation. Raw sources and identity release remain local.',
  objects:inventory.objects.filter(item=>!item.mutable).map(item=>({url:relative(dirname(placeholder),resolve(publicRoot,item.key)).replaceAll('\\','/'),...item.decoded,kind:'artifact'}))};
const id='rollback-'+hash(encode(manifest)).slice(0,20), folder=resolve(publicRoot,'data/review-retention/releases',id), manifestPath=resolve(folder,'manifest.json');
await immutable(resolve(folder,'rollback-pointer.json'),pointer);
const manifestBytes=encode(manifest); await immutable(manifestPath,manifestBytes);
const retentionFile=resolve(artifactRoot,'retained-baseline.json');
await immutable(retentionFile,encode([{key:relative(publicRoot,manifestPath).replaceAll('\\','/'),bytes:manifestBytes.length,sha256:hash(manifestBytes),kind:'manifest',scope:'rollback'}]));
console.log(JSON.stringify({evidence:evidenceFile,retention:retentionFile,rollback_manifest:manifestPath,rollback_manifest_bytes:manifestBytes.length,baseline_immutable_objects:manifest.objects.length}));
