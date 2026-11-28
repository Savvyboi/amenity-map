# Release notes

## 0.7.0 — HSL transit, analysis-only road imagery and production preflight

- Added genuine HSL scheduled-transit observations for Helsinki, Espoo and Vantaa through an exact-ID/origin join on 13,098 H3 fragments. HSL service date is Saturday 2026-11-21; existing Föli Friday observations remain separate. Source-specific fields retain zero scoring weight, estimated/derived metadata, observed zeros and missing/censored values. Context display extents are not a calibrated quality score.
- Added strict supplement-to-tile binding: staging checks definitions, service dates and every compact-index observation before attaching new provenance. New city archives are merged with the unchanged other 17 archives. The candidate is staged at `candidate-next.json`; existing current/candidate pointers remain unchanged.
- Added production upload inventories and local HTTP preflight with checksum validation, exact range/header metadata, excluded-data checks, bounded rollback/activation storage and explicit account-inventory inputs. This is a dry run, not deployment.
- Added road-based sampling, supplied-image metadata selection, transient analysis/result caching and explicit null-coverage reports. The user target is four photos per 100 m, with no hosted or archived photo binaries. Live image acquisition/model analyses remain unavailable pending an actual authorized provider/backend setup.
- Tile fetching retries a pre-response network failure at most once after an abortable 150 ms delay. Invalid HTTP/range/encoding/integrity responses and body failures still fail closed.

The current map release and complete livability scores remain unchanged. Workstream receipts separate real data, sampling plans, tests, local browser checks and unresolved production/account/model acceptance.

## 0.6.2 — browser range fetching

- PMTiles range requests invoke the injected fetch function as a plain function. Calling it with the range-source object as its receiver works in Node but raises `Illegal invocation` with browser-native fetch; the browser now receives real vector tile bytes.
- A receiver-sensitive regression test covers this browser constraint. Map rendering failures retain the text fallback and expose their message in the developer console for diagnosis.
- The standalone preview accepts `?map.data=candidate` for reviewing the immutable candidate without activating the shared current pointer.

## 0.6.1 — vector colour validation and storage audit

- Complete fill-colour expressions now use the numeric unavailable sentinel consistently. Removing a redundant numeric-to-null comparison fixes MapLibre's rejection of both observed metric colours and unavailable vector composites. JSON missing values and real zeros keep their existing handling.
- A regression test validates the full MapLibre fill expression for every current livability metric in both presentations, in addition to the existing score-engine parity checks.
- `npm.cmd run audit:storage -- --verify` counts manifest-referenced serving files, verifies byte/hash pins and separates workspace copies from runtime data. [STORAGE.md](STORAGE.md) records measured totals and explicit future-feature/imagery allowances.

The data candidate and current pointer are unchanged. No measurements, model weights or immutable data releases were rewritten.

## 0.3.1 — routing and loading corrections

- Walking profile `fi-walk-year-round-v0.2` excludes compulsory-sidepath carriageways, side-specific separately mapped sidewalks and positive seasonal values. It resolves pedestrian access in each direction and blocks conditional-only nodes and gates with closing hours, while retaining explicitly permitted 24/7 access.
- Versioned PBF index v3 retains conditional-only restrictions. Earlier indexes and immutable releases are preserved.
- Population cache reuse verifies raw-page/capability hashes, source identity, pagination and normalized records. Regional resume checkpoints include the validated population inputs and re-check them before reuse.
- Catalogue publication never rewrites matching immutable artifacts. New catalogue files are staged and atomically created.
- Initial loading fulfils the latest municipality request, cancels obsolete follow-ups, and handles repeated requests, switching away and back, failures and teardown. Keyboard switches restore focus without stealing it from host controls; loading messages have a status role.
- Lazy evidence rejects missing requested cells, category-score drift, withheld samples/candidates, and references outside the release, category or route cutoff.

The six scoring weights and terrain theme are unchanged. The original `turku-raisio-terrain-cb5c7f4e769b` pilot remains a historical snapshot with its original routing profile and artifacts; use the regional catalogue for corrected results. Current numerical coverage is recorded in [COVERAGE.md](COVERAGE.md). Results remain provisional and do not establish independent field audits or host/public readiness.
