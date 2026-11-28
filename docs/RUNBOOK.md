# Development runbook

## 0.7.0 review commands

```powershell
# Verified named candidate: preserve existing current/candidate pointers
npm.cmd run platform:validate -- --pointer data/platform-live/candidate-next.json --report artifacts/platform-delivery/hsl-platform-verification.json
npm.cmd run production:package -- --candidate data/platform-live/candidate-next.json
# Substitute the returned immutable inventory directory
npm.cmd run production:check -- --package artifacts/production-data/production-171c43dfe44d4f06908f134f --http

# Source tools: no photo acquisition/model calls occur by default
npm.cmd run street-vision -- baseline
npm.cmd run street-vision -- analyze --help
npm.cmd run transit -- --help
```

Street-image batches cap **new** analyses, validate and skip cached results, and preserve model/prompt/view identity. Plans remain zero-image/null observations until verified metadata and an explicit analysis adapter are supplied. Do not upload the road/station/source caches. HSL data is an explicit 2026-11-21 snapshot, not live service. No command above deploys, changes an account or activates the current release. The historical amenity procedures below remain available.

Work only in C:\Users\savva\Documents\amenity-map. Kotihiiri's site/repository, deployment, CSP and hosting remain the other agent's responsibility.

## Run and rebuild

Node 24+ and npm 11+ run the supplied artifacts with npm.cmd ci followed by npm.cmd run dev. The default page is the real Turku–Raisio heatmap. Its raster, roads, labels and data are local; visitors never call source APIs. A source-inventory view and a fictional fixture remain available.

For real geospatial builds, create .venv with Python 3.12+ and install requirements-geospatial.txt using that environment's Python. npm.cmd run heatmap:build uses the project environment automatically. Initial acquisition needs network access; reruns reuse immutable/cached raw snapshots. The standard-library fixture and inventory commands still work as described in README.md.

npm.cmd run heatmap:build is a legacy bounded-pilot recipe, not the cohort build. Keep the original `walking-pilot/current.json` pinned to `turku-raisio-terrain-cb5c7f4e769b`; do not rebuild or restyle that historical snapshot. Configure a separate output root for bounded experiments. Use the regional builder for corrected Turku–Raisio and national-cohort results. Large raw data remains in ignored data/raw/. Do not run repeated municipal Overpass jobs across the country; nationwide work streams the retained PBF and uses regional workers.

The default script uses config/pilot.json for geography, connector bounds and taxonomy/routing/render IDs, and config/model.v0.1.json for scoring. It excludes private/conditional/seasonal/ferry links. Physical access does not model service capacity or personal eligibility. Libraries are selected by geography after complete acquisition, including nearby destinations outside selected municipalities.

## Regional expansion

Module 0.3.1 uses `public/data/regions/current.json`; the original walking-pilot pointer is preserved. The default preview uses the catalogue, with the historical original pilot still in the dataset selector. See [CHANGELOG.md](CHANGELOG.md) for the corrected routing profile and loader behavior.

```powershell
npm.cmd run regions:build -- --publish-at-end
# The default includes all 100 municipalities, with Turku–Raisio combined.
# Rebuild only that regional pair if needed; preserve walking-pilot separately.
.\.venv\Scripts\python.exe scripts/build-southwest-region.py
# Or selected coastal/inland/border cases
npm.cmd run regions:build -- --codes 091 698 851
npm.cmd run regions:catalog
node scripts/region-status.mjs
node scripts/audit-regions.mjs
# Numerical route cross-check on the same retained graph (not a field audit)
.\.venv\Scripts\python.exe scripts/verify-regional-routes.py
node scripts/verify-boundary-seams.mjs
.\.venv\Scripts\python.exe scripts/audit-libraries.py
# With the standalone dev server on its chosen port:
npm.cmd run check:regions -- --http --origin=http://127.0.0.1:5177
```

The cohort remains population 2025-12-31 / statistical boundaries 2026-01-01. Requests outside it fail. Raw bulk sources under `data/raw/bulk/` retain URLs, validators, hashes, dates and complete/incomplete acquisition states. No municipal Overpass loop is used. Keep the raw snapshots, versioned national indexes and 147 MB land index for reuse. Index v3 is under the source-hash directory ending in `-v3`; earlier indexes remain separate. Increment `INDEX_VERSION` when extraction/relevance criteria change. Allow working disk/memory; reports record actual free disk and cumulative process working-set peaks.

Municipal checkpoints under `data/intermediate/regions/` are keyed by national inputs and pipeline/configuration/theme hash. Each regional record and quality report also pins validated population inputs. Resume the same command after a failure; completed regions are reused only after checking those inputs again. Pipeline/model/theme changes create another recipe checkpoint. Failed municipalities record errors; independent work continues. With `--publish-at-end`, the prior catalogue stays pinned unless every requested region succeeds; completed local exports remain resumable. The command exits nonzero if requested municipalities remain failed. Partial index scans replay the PBF with WAL transactions and skip committed feature identities. Corrupt or incomplete data cannot become a complete source. The failed first no-journal development index is retained for diagnosis.

Each successful municipal export is immutable. Catalogue files are staged and atomically created; matching existing immutable files are left untouched. The development catalogue pointer changes atomically at the selected publication boundary. Inspect release quality reports, `artifacts/regions/*.json`, `artifacts/regional-build-summary.json` and `docs/COVERAGE.md`. Acquisition/internal completion does not establish independent source/route audits or national/public readiness. Source/geographic limits and pending PMTiles gates are in [NATIONAL-EXPANSION.md](NATIONAL-EXPANSION.md).

## Validate and deliver

Run npm.cmd test, npm.cmd run test:pipeline, npm.cmd run build and npm.cmd run check:package. Keep the package and data release compatible. Module 0.2 supports walking_pilot, verified raster Blob URLs, compact cell category values and lazy 5 km evidence blocks. Older module versions reject this dataset kind.

Deliver the source/package, complete current data release directory, its quality report and docs/INTEGRATION.md. The widget leaves MapLibre/Zod external; the integrator configures the worker and CSP, including the approved data origin and raster Blob images. No PTV credentials are needed for the current provisional pilot. PTV/LIPAS and independent source audits remain pending.

After building/checking, run `npm.cmd run package:integration`. It prepares `artifacts/integration/amenity-map-0.3.1-<catalogue-release>/` with module, declarations/CSS, pinned data, handoff, release notes and SHA-256 transfer inventory. Preserve the data tree because catalogue references cross `regions/` and `walking-pilot/`. Historical transfers remain separate. This creates a local deliverable; it does not upload or deploy it.

## Release integrity and recovery

The exporter writes new content-addressed paths, checks immutable-file protection, rejects artifacts over 5 MB, and writes the manifest last. It atomically changes the local current.json only after export completes. A failure leaves the prior pointer intact. Do not overwrite existing published artifacts or mix release files.

Clients pin one manifest per session, validate sizes/hashes/schemas, fetch detail blocks lazily and reject evidence that does not match the cell layer. Images are verified before display. A source or WebGL/worker failure is contained by the widget and a text alternative is available. Automatic fallback to a prior accepted release is still pending.

Local rollback changes the development pointer to a retained compatible manifest. Production promotion/rollback, scheduled refresh, national PMTiles, key ownership and CDN tests are not implemented here and require the full plan's gates. There is no Kotihiiri deployment or scheduled source job in this workspace.

## Evidence limitations

Every scored cell has provisional quality. Source acquisition completeness is distinct from real-world amenity completeness. Closed/omitted places, inferred destination connectors and eligibility still need local review. Unqualified common rooms and academic libraries do not count as general community space.

Neighbourhood names are nearby OSM place labels, not formal boundaries. Official 1 km population totals remain parent context and are never copied into 250 m resident estimates. Category within_15_min values are flagged lower bounds on retained top-K evidence, not a full place census. Oasis qualification uses a separate five-place search. Markers are connected candidates; hub reach and launch-ready oases remain pending.

The quality-report.json linked by public/data/walking-pilot/current.json records source IDs, dates, counts, exclusions, model/taxonomy/profile versions and unapproved launch state. docs/STATUS.md lists the remaining work.
