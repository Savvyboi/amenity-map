# Official services and independent source checks

24 November 2026. This increment supplements the frozen 20-city H3 core. The original six-category Amenity Access edition remains provisional and unchanged: 100 municipalities, 852,350 fragments, including 6,938 withheld scores.

## Source-pinned H3 supplement

Immutable manifest: `public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json`, **88,453 bytes**, SHA-256 `8c1cb8916d42dec8ed9e4f07e5429d789317f45da717d67097861751e9179948`. Contract `service-enrichment-v1` pins core `core-55c06ba75ee58025e355`, every shard and the facility catalogue. All **383,020 exact municipality/resolution/H3 identities** and original representative walking nodes are checked. There are 81 shards and 1,668 referenced facility identities. The 83 serving objects measure **291,739,345 decoded / 3,055,427 quality-5 Brotli bytes**; final platform accounting also includes integrated indexes, native vector archives and lazy evidence.

| Measurement | Defined source domain among core cities | Observed routes ≤900 seconds | Censored | No origin | Outside source domain |
| --- | --- | ---: | ---: | ---: | ---: |
| Registered comprehensive school | All 20 | 14,830 | 222,505 | 145,685 | 0 |
| Official daycare point | Helsinki, Espoo, Vantaa, Tampere | 7,362 | 10,519 | 4,546 | 360,593 |
| Official primary health station | Helsinki, Espoo, Vantaa | 1,300 | 9,999 | 1,799 | 369,922 |
| Official civic counter | Helsinki, Espoo, Vantaa | 294 | 11,005 | 1,799 | 369,922 |
| Official public library | Helsinki, Espoo, Vantaa | 1,902 | 9,397 | 1,799 | 369,922 |

The metropolitan source also includes Kauniainen destinations for cross-boundary walking, without adding Kauniainen to the 20-city cohort. Each row preserves the distinction between an observed number, a censored null, absent origin and unsupported source geography. Per-field evidence identifies the nearest source facility when observed. Seconds remain native; source inputs and estimates are neutral with zero scoring weight.

The [Statistics Finland school WFS](https://stat.fi/fi/palvelut/tilastodatapalvelut/paikkatietoaineistot/oppilaitokset) returned 2,501 records; 1,965 operating comprehensive or combined institutions (types 11/19) have eligible locations. These are administrative institution points, not certified grade coverage, every school building or entrances. [Tampere daycare](https://data.tampere.fi/data/en_GB/dataset/tampereen-paivakodit) supplies 123 classified physical locations out of 127 returned records. The [metropolitan Service Map](https://hri.fi/data/en_GB/dataset/paakaupunkiseudun-palvelukartan-rest-rajapinta) supplies 1,011 queried units, of which 989 survive the reviewed physical-service taxonomy. All acquisitions retain request/resolved URL, timestamp, source response bytes and SHA-256 receipts; these three sources are CC BY 4.0. The current PTV v12 OpenAPI was also retained and confirms `x-api-key` on its service-channel search; no PTV credentials or records were assumed.

Routing reuses the conservative retained OSM walking policy, exact core origin, directed graph, 2.5 km halo, 80 m/min speed and land-checked inferred connectors up to 80 m. A result is a route to a listed location, not accepted pedestrian entrance or eligibility evidence. Unreported providers outside the source domain are unknown. Opening hours, admissions and field access require separate acceptance.

## Independent population check

Receipt: `artifacts/service-enrichment/population-allocation-audit-5dc9b6f76cabbf310783.json`. Compare the same **5,813 support-eligible reported 250 m cells** against [HSY's 2025 population grid](https://www.hsy.fi/ymparistotieto/avoindata/avoin-data---sivut/paakaupunkiseudun-vaestotietoruudukko/). Of 5,826 reported cells, one provider offshore placeholder (33,575 ungeocoded/institutional residents) is excluded, and 12 cells touch parents without building support. Unreported cells are excluded, never treated as zero.

| Fixed allocation weights | Mean absolute error, residents per reported cell | RMSE |
| --- | ---: | ---: |
| Uniform parent area | 120.498 | 210.479 |
| Residential building footprint area | 73.095 | 120.750 |
| Residential footprint × explicit or type-default storeys | 51.465 | 93.859 |

The receipt also reports 5 km spatial blocks and population strata, unsupported parents, lifecycle/date exclusions and building-tag completeness. It is **study only**: source register ancestry can overlap, privacy censoring excludes omitted cells, 32,307 of 89,177 residential polygon candidates use type-default storeys, and OSM is newer than the population vintage. No H3/building/household population estimates were published. The result does not establish Finland-wide allocation acceptance or enable a complete Livability score.

## Independent walking and entrance check

Receipt: `artifacts/service-enrichment/walking-source-audit-35ab348865fbf617a7b3.json`. A bounded official Digiroad WFS slice contains 5,345 records. Independently reconstructed forward and reverse paths corroborate Isoisänsilta (bridge), Kaisantunneli (rail underpass) and Baana (dedicated path); their lengths agree within the recorded bounds and all their selected path length lies within 15 m of the reference. The Suomenlinna ferry corridor has no foot route within the bounded one-hour graph search. These are targeted source checks, not timed field walks or complete municipal network acceptance.

The official entrance API uses `Y`/`N` flags. Of 989 metropolitan units, **716** have reported main-entrance coordinates; **171** have an offset above 30 m from the listed service point, and **273** lack a reported main entrance. Offsets identify source-review needs and do not establish route or step-free access. Tests retain unknown main-entrance flags as unknown.

## Amenity Access candidate export

`artifacts/service-enrichment/amenity-official-source-candidates-f7cb11cd863cbac06996.json` prepares **2,487 study-only facility candidates**: 2,363 municipal LIPAS recreation points with explicit free use in reviewed categories, 68 public library units, 42 primary-care units and 14 civic counters. Sources span 21 municipalities because Kauniainen is a metro source neighbor. Every candidate has `eligible:false`; source links, category mapping and potential co-locations with retained OSM/Kirjastot.fi references are explicit. Missing LIPAS free-use properties remain unknown and excluded.

School/daycare points are separate Livability dimensions and do not automatically qualify for the six Amenity categories. Name/address/entrance consolidation, seasonal/public access, source omissions and route checks must precede a new Amenity routing/scoring edition. No provisional category score was changed.

## Completed remaining-source discovery

The subsequent [national daycare catalogue check](service-catalog-discovery.md) verified current OPH/Varda/Vipunen metadata without fetching establishment or person records. Varda distinguishes `tm01` centres from family-care forms; the Organization API has no documented coordinate field or data reuse licence, and Vipunen has no identified daycare site layer. National coordinate coverage remains null. Extending the four-city source scope needs an authoritative reusable geocoded active-centre extract, or an explicitly reusable address extract with accepted geocoding.

The [nature/shoreline source study](nature-access-discovery.md) prepares 31 additional source-linked points in five cities, including six Espoo visitor-route start areas and 25 shoreline structures. No point is yet an accepted walking destination; all route distances remain null. These studies add zero hosted bytes and do not modify the verified service supplement or Amenity scores.

## Reproduction

```powershell
.venv/Scripts/python.exe -m pipeline.service_enrichment fetch
.venv/Scripts/python.exe -m pipeline.service_enrichment build --cities all
.venv/Scripts/python.exe -m pipeline.service_enrichment validate --manifest public/data/service-enrichment/releases/services-30d2e5b848bf487ded86/manifest.json
.venv/Scripts/python.exe -m pipeline.service_enrichment audit-population
.venv/Scripts/python.exe -m pipeline.service_enrichment audit-walking
.venv/Scripts/python.exe -m pipeline.service_enrichment audit-amenity-sources
.venv/Scripts/python.exe -m unittest discover -s tests -p 'test_service*.py' -v
```

Only explicit acquisition modes access public endpoints. Builds and the completed audits use pinned local sources. The combined source validator ran with socket connections forbidden; release, scope, raw bounds, statuses, facility identities and exact frozen origins passed. Sources, source archives and all audit development outputs stay local. There was no upload, deployment, push, deletion of existing data, account change or public activation.
