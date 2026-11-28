# National daycare catalogue discovery

24 November 2026. A national daycare coordinate catalogue remains unavailable for this build. The Finnish National Agency for Education (OPH) publishes an Organization API schema with establishment visiting addresses, operating status and detailed care form. The checked schema omits coordinate fields and a data reuse licence. Varda publishes codebooks and aggregate statistics, and OPH identifies its establishment-record interfaces as rights-managed. [Organization API schema](https://virkailija.opintopolku.fi/organisaatio-service/api-docs), [Varda access guidance](https://www.oph.fi/en/node/15099), [OPH data disclosure guidance](https://www.oph.fi/en/node/72).

## Metadata checks

| Source | Verified result |
| --- | --- |
| Opintopolku Organization API | The documented hierarchy search accepts active, planned and closed filters, municipality and organizational type. The detail response separately identifies `status`, `lakkautusPvm`, `kayntiosoite` and `varhaiskasvatuksenToimipaikkaTiedot.toimintamuoto`. The visiting address is a street, postal code and locality. Neither the hierarchy response nor the detail response declares a geometry or latitude/longitude field. The OpenAPI data license field is absent. |
| Varda | The live anonymous [codebook](https://virkailija.opintopolku.fi/varda/api/julkinen/v1/koodistot/) returns metadata for 22 lists. The establishment form list distinguishes active codes `tm01` (daycare centre), `tm02` (family day care) and `tm03` (group family day care). The provider source shows public codebook, localization and aggregate Pulssi views. The code repository licence covers the software. [Official data dictionary](https://eperusteet.opintopolku.fi/eperusteet-service/api/maaraykset/liite/812d2c0c-1224-4f28-b926-c7879956adee), [public endpoint source](https://github.com/Opetushallitus/varda/blob/2290aa1e02c0263296484f2a0c93c944a4f1106c/applications/backend/webapps/varda/viewsets_julkinen.py), [software licence](https://github.com/Opetushallitus/varda/blob/2290aa1e02c0263296484f2a0c93c944a4f1106c/LICENSE.txt). |
| Vipunen | The anonymous REST index contains 47 resources, with no identified Varda or early-childhood site layer. The generic `toimipisteet` metadata names universities and universities of applied sciences and has no coordinate columns. OPH describes the Varda annual reports as public statistics. [Resource catalogue](https://api.vipunen.fi/api/resources), [site schema](https://api.vipunen.fi/api/resources/toimipisteet), [Varda annual-report guidance](https://wiki.eduuni.fi/pages/viewpage.action?pageId=669735319). |

Organization type `08` includes all three care forms. For a centre-only study, use explicit `tm01`, operating establishment status and visiting location. Organization type `07` represents the provider. OID, visit location and operating status must refer to the same site. [Organization types](https://wiki.eduuni.fi/pages/viewpage.action?pageId=281783386), [Varda establishment maintenance](https://wiki.eduuni.fi/spaces/ophPPK/pages/561852946/Toimipaikkatiedot).

## Coverage and delivery

Zero establishment requests, zero downloaded establishment records, zero retained person records and zero hosted bytes. National active-site counts, municipality coordinate coverage and metadata missingness remain **null** for both cohorts.

The existing metro and Tampere study source covers four of the 20 H3 cities: Espoo, Helsinki, Tampere and Vantaa. These and Kauniainen are five municipalities within the frozen 100-municipality cohort. These are provider scopes from the pinned H3 service supplement and identify where any verified local source could be considered for future daycare work. The six-category Amenity Access edition does not include daycare as a category. [Official services supplement](service-enrichment.md).

To extend coverage, obtain an authoritative reusable extract of active physical `tm01` establishment IDs with municipality, visit coordinates and source date. An explicitly reusable address extract would also need validated geocoding. Regional source acceptance, entrance auditing and routing checks still apply before using the results in the map.

The [offline study receipt](../../artifacts/service-catalog-discovery/daycare-catalog-discovery-a3eda8c4cce74eb8cf27.json) uses **9,660 bytes**, SHA-256 `ff2594f9da9af1e3a7bd39fc63963a1ed308b82552f1f3ef32210bc6050320a0`. The selected nine upstream documents use **1,433,816 bytes**. The metadata cache including both snapshots uses **1,441,193 bytes**. The organization detail schema pin is `c55a0352e981db99fd335270d34ce83bb3715bbd8ff65516134a707cfed2c07e` (39,152 bytes). The Varda public codebook pin is `59df5d747a732bac50ca8df25b28af730462f731e1623411242a9d7156e9aed1` (932,225 bytes).

The offline replay reproduced the same receipt with socket connections disabled. Four focused tests cover nested OpenAPI field discovery, provider scope and the centre/family-care classification gate.

```powershell
.venv/Scripts/python.exe -m pipeline.service_catalog_discovery --fetch
.venv/Scripts/python.exe -m pipeline.service_catalog_discovery --snapshot data/platform-cache/service-catalog-discovery/metadata-d651440d42a12812e879.json
.venv/Scripts/python.exe -m unittest discover -s tests -p 'test_service_catalog_discovery.py' -v
```
