# Official transit expansion

## Matched 20-city timetable supplement · 24 November 2026

The matched increment covers **all 20 Livability cities**, including the 16 previously missing a scheduled transit source. It uses **Tuesday 24 November 2026 in Europe/Helsinki** for every city. Helsinki, Espoo and Vantaa share HSL's local network. Turku uses Föli. The previous source-specific HSL Saturday 21 November and Föli Friday 20 November observations remain separate snapshots. Comparisons use the new matched fields and refer to that day's local published schedules.

### Verified source and local networks

The credential-free [Fintraffic national static GTFS](https://mobility.mobility-database.fintraffic.fi/static/finland_gtfs.zip) returned HTTP 200 at **2026-11-24 18:07:12 UTC**, last modified **2026-11-24 05:14:48 UTC**, ETag `"d9c8ccf2ba91dfd7e229c6e3ff5c3d91"`, feed version **20261124045521**, **237,539,441 bytes**, SHA-256 **`4fff3da319ab88d283132a0f12fa1caf0ae9aacacb10db60d3f42f7652c55f43`**. The exact local archive and official-page receipts are recorded in [the acquisition file](../../data/platform-cache/transit-expansion/fintraffic-acquisition-e25f47876274bcc5a564.json). Attribution is © Fintraffic / Koontipalvelu with the edition, acquisition timestamp, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and a description of the transformations. [Fintraffic catalogue](https://www.fintraffic.fi/fi/digitaalisetpalvelut/fintrafficin-datapalvelut/liikkumisen-tietopalvelut/joukkoliikenteen-tietopalvelut/koontipalvelu) · [Fintraffic licensing and attribution](https://www.fintraffic.fi/en/fintraffic/terms-use).

The [Digitransit city catalogue](https://digitransit.fi/en/) and [Waltti authority catalogue](https://opendata.waltti.fi/docs) corroborate network discovery. The standard credentialed [Digitransit API](https://digitransit.fi/en/developers/apis/) was unnecessary. The build includes one explicit edition-bound trip-ID prefix per local network, with a reviewed active route and GTFS agency marker, agency roster and actual route IDs. Every prefix also has a checked and hash-pinned official operator or authority page. These are joins specific to the retained aggregation, and a new release requires rechecking the mapping. The city links for less centralised providers were independently checked, including [Komia](https://www.seinajoki.fi/asuminen-ja-ymparisto/kadut-ja-liikenne/joukkoliikenne/paikallisliikenne/), [Porvoon bussi](https://www.porvoo.fi/asuminen-ymparisto/kadut-ja-liikenne/porvoon-bussi/), [Paikku](https://salonpaikku.fi/aikataulut-ja-reitit/), [Lappeenranta](https://www.lappeenranta.fi/fi/palvelut/lappeenrannan-seudun-joukkoliikenne) and [Mikkeli](https://mikkeli.fi/asuminen-ja-ymparisto/liikenne-ja-kadut/joukkoliikenne-2-2/joukkoliikenteen-aikataulut/paikallisliikenne/).

| City or shared local network | 20261124045521 trip prefix | Active route marker |
| --- | --- | --- |
| Helsinki, Espoo, Vantaa · HSL | 10000 | 10, Ullanlinna–Pikku Huopalahti |
| Tampere · Nysse | 11389 | 1, Kaupin kampus–Lentävänniemi |
| Oulu · OSL | 10015 | 1, Jylkynkangas–Metelinkangas |
| Turku · Föli | 10003 | 1, Lentoasema–Satama |
| Jyväskylä · Linkki | 10009 | 113, Korpilahti–Jyväskylä |
| Kuopio · Vilkku | 10012 | 16, Keskusta–Pyörönkaari |
| Lahti · LSL | 10214 | 1, Liipola–Soltti |
| Pori · Porin Linjat | 10016 | 1, Paratiisinmäki–Puuvilla |
| Joensuu · JOJO | 10008 | 101, Niittylahti–Ylämylly |
| Kouvola · Koutsi | 10408 | 1, Lapinmäki–Rekola |
| Lappeenranta | 10013 | 1, Yliopisto–Kiiskinmäki |
| Vaasa · Lifti | 10019 | 1, Västervik–Liisanlehto |
| Hämeenlinna | 10007 | 400, Hämeenlinna–Renko |
| Seinäjoki · Komia | 11258 | 1, Törnävä–Kärki |
| Rovaniemi · Linkkari | 10018 | 1, Vennivaara–Keskusta |
| Porvoo · Porvoon bussi | 11409 | 5, Sairaala–Tuomiokirkko |
| Mikkeli | 11486 | 3, Launiala–Visulahti |
| Salo · Paikku | 10602 | 1, Sirkkula–Halikko |

Each estimate uses conventional fixed-stop boarding in the selected local network, including HSL's ordinary express buses (extended route type 702). Separate national coaches and rail feeds, school-only routes and demand-responsive services are outside scope. Public routes operating only on school days remain eligible when local service calendars schedule ordinary pickup. Terminal, prohibited and booking-dependent pickup records are excluded. Calendar exceptions and prior-service-day hours are applied to the local civil day. The pinned stable UTC-offset interval bounds that convention. The source contains zero frequency records, so the matched feed gives exact timetable phase for the eligible windows. A future frequency-based edition must pass a separate parser gate. [GTFS Schedule Reference](https://gtfs.org/documentation/schedule/reference/) · [Extended GTFS route types](https://developers.google.com/transit/gtfs/reference/extended-route-types).

### Integration and known limits

The supplement uses the version 2 `scheduled-transit-supplement-v2` contract. Each city shard contains exact frozen municipality/resolution/H3 identities, with `scheduled_transit_walk_min`, `scheduled_morning_departures_h`, and `scheduled_evening_departures_h` in `raw`. Row evidence stores the operator, frozen representative walking origin, and one status per metric. City metadata carries service date, source version, authority page receipt, feed agency and route provenance, graph and connector counts, and the metric-specific observed/zero totals. No geometry is duplicated. The immutable manifest pins the original core and environment bundle, all runtime city/shard files, source provenance, method file hashes and zero default weights.

The network reuses the frozen ODbL OSM context, the 2.5 km halo and 80 m/min walking speed. Stop connectors are land-checked and bounded at 80 m. Trip counts use directed paths of at most 400 m including the connector and deduplicate a trip across reachable stops. The morning window is 07:00–09:00 and the evening window is 19:00–23:00, each with an exclusive end. Rates are trips per hour. A valid zero means no qualifying trip in the selected window for that local network. Distance describes a route to a stop with some eligible civil-day service. It becomes null with a censoring status if no qualifying connected stop is reached within 15 minutes. Null without a frozen origin covers all three metrics. Independent stop-entrance and walking-route checks, representative additional weekdays and seasons, observed reliability and score calibration remain open.

The individual network boundaries are those of the publishing authority. Local-service scope therefore differs across cities even when using the same date. The outputs support same-day comparisons of the defined measures and do not establish saturation of all operators, regularity, independent destinations, accessibility acceptance or complete Livability scores. Raw GTFS and authority pages remain local sources.

### Commands

The selected supplement is [scheduled-transit-0dcb1eff47d09d5ed2b8](../../public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json). The verifier checked **383,020 exact identities** against the frozen core and original backbone. It preserved **145,685** fragments without an origin. **70,279** fragments have a finite stop distance and **167,056** have an origin with censored distance. Each schedule window has **237,335** observed rates. Morning has **26,771 positive** and **210,564 zero** rates. Evening has **17,426 positive** and **219,909 zero** rates. Counts include both H3 resolutions. The [coverage receipt](../../artifacts/transit-expansion/scheduled-transit-0dcb1eff47d09d5ed2b8.json) contains all city and resolution breakdowns.

The 72 shards, 20 city files and manifest occupy **144,239,990 decoded bytes** and **3,287,961 stored bytes** under the production quality-5 Brotli policy. The [storage receipt](../../artifacts/transit-expansion/scheduled-transit-0dcb1eff47d09d5ed2b8-storage.json) verifies both byte representations and round trips. Those figures measure only the new transit objects. The integrated package separately counts changed H3 indexes, tile archives and its rollback graph. Raw sources, offline caches and interim development editions are outside the package.

An independent comparison also parsed the retained direct HSL and Föli archives for the same Tuesday. The two Föli editions agreed on 801 morning and 714 evening distinct trips before local walking reach and shared 3,432 stop coordinate pairs at five decimals. The direct HSL edition had 4,030 morning and 4,239 evening distinct trips, versus 3,894 and 4,047 from the selected Fintraffic edition. They shared 7,629 stop coordinate pairs at five decimals. These are network-wide extraction checks across publisher editions and scopes. They corroborate the provider linkage and quantify a real source discrepancy. [Direct archive comparison](../../artifacts/transit-expansion/matched-direct-source-comparison-2026-11-24.json).

All 21 focused transit checks pass, including directed reach and stop connectors, unique trip counts, window boundaries, previous-day service, eligibility, source-cache integrity and null/zero/censor consistency.

```powershell
.venv/Scripts/python.exe -m pipeline.transit_expansion.scheduled fetch
.venv/Scripts/python.exe -m pipeline.transit_expansion.scheduled build --offline --workers 4 --acquisition data/platform-cache/transit-expansion/fintraffic-acquisition-e25f47876274bcc5a564.json
.venv/Scripts/python.exe -m pipeline.transit_expansion.scheduled validate --offline --manifest public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json
node pipeline/transit_expansion/measure.mjs public/data/transit-expansion/releases/scheduled-transit-0dcb1eff47d09d5ed2b8/manifest.json
.venv/Scripts/python.exe -m unittest discover -s tests -p 'test_transit_expansion*.py' -v
```

## Retained HSL-only supplement · 21 November 2026

21 November 2026. This work adds a genuine HSL timetable supplement for Helsinki, Espoo and Vantaa. It does not modify the frozen core/environment outputs, existing Foeli fields, shared current pointers, runtime or deployment. The new source-specific fields are uncalibrated, carry zero default weights, and do not provide a livability score, reliability, headway regularity or safety measurement.

## Verified source and acquisition

The current [official HSL open-data page](https://www.hsl.fi/en/hsl/open-data) links the unauthenticated [HSL GTFS ZIP](https://infopalvelut.storage.hsldev.com/gtfs/hsl.zip). Its terms license timetable packages under CC BY 4.0 and request HSL attribution with delivery date. Both the official page and package were acquired on 2026-11-21 into `data/platform-cache/transit-expansion/`, with request/resolved URLs, timestamps, byte counts and SHA-256 receipts. No API key or paid service was used.

The package returned HTTP 200, 86,916,887 bytes, last modified 2026-11-20 03:49:23 UTC, ETag `0x8DF46B94430A837`, SHA-256 `7c193f564f6991477221a377cbf5077d93005bc771ec0100628d397ef6d486d4`. Its `feed_info.txt` declares 2026-11-19 through 2027-01-17 and version `2026-11-20 05:39:29`. The retained official-page hash is `96434de67207b7014834586a577fcf622b738ec52fccf653d47c2c9da7af2f26` (454,202 bytes). Source acquisition is bounded to 250 MB compressed and 4 GB uncompressed, streams bytes to a partial file, resumes only with an ETag and validated byte range, restarts safely when a server returns a changed whole body, and refuses corrupt completed caches. Existing successful acquisitions stay pinned; this command is not an automatic refresh policy.

The source package contains 42,504 active current/prior-day trip templates and 5,867 boardable stops for the selected civil day. It has no frequency records. All raw GTFS and terms bodies remain local source caches and are excluded from public artifacts.

## Date and network semantics

The new fields explicitly describe **Saturday 2026-11-21**, Europe/Helsinki. The older Foeli baseline describes **Friday 2026-11-20**. There is no weekday-equivalence or cross-operator quality calibration.

Parsing follows the [GTFS Schedule Reference](https://gtfs.org/documentation/schedule/reference/): inclusive service calendar dates and exception additions/removals, nonterminal ordinary-pickup stops, and unique scheduled trip instances. Prior service-day extended hours are shifted into the selected civil date; the actual source reaches 29:47:00, so the prior service day is examined. Extended service remains valid even if the selected date has no current-day calendar service. Missing active departure times, duplicate active sequences, unsupported timezones, invalid or overlapping frequency intervals and out-of-validity dates fail closed. Exact frequency schedules expand distinct instances; non-exact frequency phases leave affected window counts null instead of inventing precise trips. The implemented civil-clock conversion is tested for this November date; transition-day DST interpretation is not independently accepted.

The graph reuses the conservative retained OSM public/year-round walking rules, directed pedestrian restrictions and land-checked inferred connectors of at most 80 m. Network speed is 80 m/min. Origins are the exact frozen core network nodes inside each H3 fragment, checked against reconstructed graphs. They are representative network locations, not addresses or surveyed entrances. The graph has a 2.5 km halo; the distance cutoff is 1,200 m (15 minutes), and the schedule shed is 400 m including the stop connector. Stop distance uses a stop with at least one boardable service in the selected civil day. Distance remains null outside the cutoff or without a connected stop/origin, with an explicit reason. A null distance does not prove absent transit.

Morning is 07:00 inclusive to 09:00 exclusive, divided by two hours; evening is 19:00 inclusive to 23:00 exclusive, divided by four hours. A trip instance is counted once even when several reachable stops serve it. An existing origin with no reachable boardable runs has an observed zero. No origin is null. Approximate frequency uncertainty is separately flagged. Route overlap and a high count do not establish headway regularity, reliability or independent destinations.

## Immutable integration contract

Final immutable release: `public/data/transit-expansion/releases/transit-25bf6d72b523e95bde68/manifest.json`.

The manifest contract is `transit-supplement-v1`. It contains `core_manifest: {url,sha256,bytes}` and identical `base.core`, plus a pinned `base.environment_bundle`. Paths are relative to the immutable supplement directory. `artifacts` pins each shard's URL, hash, bytes, city, municipality codes, resolution and row count. `cities` pins source/date/coverage/network metadata. `sources.hsl`, `feed`, `attribution`, `service_date`, `service_weekday`, `method_hash` and `metric_definitions` retain provenance and semantics. `calibration` is explicitly `uncalibrated`, with `normalized_scores:false` and all three default weights zero. `integration.json` pins the supplement manifest and base components without changing a shared pointer.

Shards contain `{schema_version:1,contract:'transit-supplement-v1',features:[...]}`. Rows have `id`, `municipality_code`, `spatial_resolution`, `raw` and `evidence`. There is no duplicate geometry. Raw fields:

| Field | Unit | Type | Meaning |
| --- | --- | --- | --- |
| `hsl_transit_walk_min` | min | estimated | Directed walking plus connector, censored at 15 minutes |
| `hsl_morning_departures_h` | trips/h | derived | Unique morning scheduled boardable instances within 400 m |
| `hsl_evening_departures_h` | trips/h | derived | Unique evening scheduled boardable instances within 400 m |

Evidence includes `operator:'hsl'`, the original `network_origin_node`, `distance_status` (`within_15_min`, `no_origin` or `no_connected_boardable_stop_within_15_min`), and morning/evening statuses (`observed_schedule`, `no_origin` or `frequency_phase_unknown`). Join by exact municipality/resolution/H3 ID. Append these fields; do not replace old Foeli fields or map them silently to compact scores. Cities outside this supplement are absent and remain unavailable here.

## Actual coverage and storage

| City | r8 rows | r9 rows | Total | Finite stop distance | Non-null morning/evening |
| --- | ---: | ---: | ---: | ---: | ---: |
| Helsinki | 568 | 3,609 | 4,177 | 2,771 | 3,466 |
| Espoo | 709 | 4,606 | 5,315 | 3,297 | 4,534 |
| Vantaa | 501 | 3,105 | 3,606 | 2,517 | 3,299 |
| Total | 1,778 | 11,320 | 13,098 | 8,585 | 11,299 |

All 13,098 identities equal the frozen original backbone for those cities, including fragments with missing network origins. There are six derived shards, 4,678,662 bytes combined; largest 1,644,513 bytes. This is approximately 4.7 MB of derived rows, with only small source/metadata descriptors added. Source ZIP, local graph/index caches and previous development editions must not be added to deployment. The shared 4 GB active/5 GB retained/8 GB whole-account audit remains the integration owner's gate; these local figures do not establish live-account usage.

## Reproducible commands and checks

```powershell
.venv/Scripts/python.exe -m pipeline.transit_expansion fetch
.venv/Scripts/python.exe -m pipeline.transit_expansion build --offline
.venv/Scripts/python.exe -m pipeline.transit_expansion validate --manifest public/data/transit-expansion/releases/transit-25bf6d72b523e95bde68/manifest.json --offline
.venv/Scripts/python.exe -m unittest discover -s tests -p 'test_transit_expansion*.py' -v
.venv/Scripts/python.exe -m compileall -q pipeline/transit_expansion
```

The acquisition used the `fetch` function directly under the same configuration before the CLI wrapper was added. `build --offline` forbids socket connections and performs actual GTFS parsing and all three directed network computations from the retained source. Its validator checks component/shard hashes and byte counts, exact original backbone equality, duplicate IDs, frozen origin equality, numeric/censor bounds and rate/null statuses. A cached repeat is also required to preserve the immutable manifest modification time.

Fourteen focused tests pass: calendar exceptions, window endpoints, deduplicated loop stops, prior-day extended times (including an empty current-day calendar), ordinary pickup/terminal restrictions, exact-frequency run expansion, non-exact-frequency null states, missing-time/duplicate/date fail-closed behavior, directed reach, connector-inclusive 400 m bounds, cache integrity, range resume, changed-feed restart and acquisition limits. `compileall` passes. Final validation and offline repeat receipts are under `artifacts/transit-expansion/`.

Remaining source coverage: the other core cities still have no new operator feed here. This release is HSL-only; no authenticated Waltti/Digitransit service was needed. Independent stop/entrance/route source audits, DST transition-day acceptance, operational reliability and accepted composite semantics remain open. No remote deployment, push, credentials, dependency locks or unrelated runtime files were changed.
