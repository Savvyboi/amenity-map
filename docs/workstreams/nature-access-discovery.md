# Public nature and shoreline source study

24 November 2026. The [validated study catalogue](../../artifacts/nature-access-discovery/catalogue-348e05d7b1c48bf04ac3.json) has **31 official source points in five of 20 Livability cities**, including three of the six enriched cities. Its incremental hosted allocation is zero. The study separates documented visitor-route starts, water-facing structures and specialist locations that still need public-access and pedestrian checks. Routing acceptance is zero and every route distance is null.

## Espoo visitor-route start areas

The City of Espoo publishes named trails, start addresses and links to individual map units. The Helsinki city registry publishes the linked coordinates, addresses, identifiers, source and last-modified metadata under CC BY 4.0. The study checks the official city trail page for each ID and start address, and retains a unit only when its structured street address matches and the point is inside Espoo's official boundary. Six of ten checked units match. The API delivered no separately mapped entrances for any of the ten. The matched point therefore describes the start **area** at the published address. [City of Espoo trail descriptions](https://www.espoo.fi/en/sports-and-nature/outdoor-recreation-routes/nature-trails) · [Service Map catalogue and licence](https://hri.fi/data/en_GB/dataset/paakaupunkiseudun-palvelukartan-rest-rajapinta).

| Match | Source ID | Published start address | Approach evidence |
| --- | ---: | --- | --- |
| Fiskarsinmäki | 53633 | Lasilaakso 20 | Land route unverified |
| Villa Elfvik Nature Sanctuary | 53822 | Elfvikintie 4 | Land route unverified |
| Träskända | 53823 | Kuninkaantie 43 | Land route unverified |
| Oittaa | 53826 | Kunnarlantie 33–39 | Land route unverified |
| Finnoo | 53831 | Hyljeluodontie 3 | Land route unverified |
| Pentala | 57427 | Pentala 44 | Island with seasonal boat service |

Tikankierros, Sorlampi, Hanikka and Tremanskärr have different city-page and Service Map addresses. Their mismatches are retained as metadata and their points are withheld. Public visitor-route evidence describes the designated trail, with local restrictions, exact gate, route topology and seasonal approach still to check. It does not confer access to the surrounding forest or private parcels.

## LIPAS Locations of Interest

The University of Jyväskylä licenses LIPAS v2 tabular and geographic records under CC BY 4.0. Its separate image exception applies to third-party images. The anonymous endpoint returned **333 active source records on eight complete pages** for the six screened types. No images were fetched or included in the catalogue. The validator verifies acquisition pins, pagination totals, unique provider UUIDs and source status. It uses only single WGS84 point geometries and assigns them using the retained 1:10,000 National Land Survey municipal boundaries, including their water areas. [University of Jyväskylä terms](https://www.jyu.fi/fi/liikunta/yhteistyo/lipas-liikunnan-paikkatietojarjestelma/avoimet-rajapinnat-ja-ladattavat-lipas-aineistot) · [LIPAS v2 schema](https://api.lipas.fi/v2/openapi.json) · [Image rights exception](https://www.lipas.fi/rekisteroidy).

| Source type | Active nationwide | Retained study points |
| --- | ---: | ---: |
| Information board | 212 | 0 |
| Swimming pier | 6 | 0 |
| Fishing pier | 5 | 1 |
| Watercraft landing | 93 | 18 |
| Boat ramp | 11 | 4 |
| Boat dock | 6 | 2 |
| **Total** | **333** | **25** |

Of the 212 boards, 16 were located in the cohort and none explicitly identified the start of a walking or nature trail in the usable names and descriptions. The 25 retained points are typed by the publisher. They have no explicit public-access statement. One record reports a fee and two report no winter maintenance. Watercraft sites describe launch, landing or dock locations. Whether a pedestrian can reach the point over public land remains unknown, including at the named swimming locations coded as landings. No public beach, continuous forest block or entry inferred from a parcel was included.

| City | Visitor-route start areas | Fishing piers | Watercraft points |
| --- | ---: | ---: | ---: |
| Espoo | 6 | 0 | 0 |
| Hämeenlinna | 0 | 1 | 11 |
| Helsinki | 0 | 0 | 1 |
| Oulu | 0 | 0 | 3 |
| Porvoo | 0 | 0 | 9 |

All 20 city counts are explicit in the catalogue. A zero here means the reviewed sources and rules yielded no retained point. It provides no estimate of how many real entrances or publicly reachable shorelines exist in that city. The 3/6 enriched-city coverage includes all study roles. Visitor-route start areas appear in one enriched city.

## Other provider evidence

- **Metsähallitus.** Retkikartta is a public map viewer and reuses municipal LIPAS records. The current provider instructions route requests for native structured Luontopalvelut data through a specified purpose, extent and term, then a signed transfer agreement. No reusable licensed anonymous endpoint for the native datasets was confirmed. The separately published Retkikohdenäkymä report permits public noncommercial research under its own terms and describes recreation destinations, with no systematic entrance coordinates established here. No data request was sent and no native features were acquired. [Metsähallitus map catalogue](https://www.metsa.fi/maat-ja-vedet/pinta-alat/muut-kartat/) · [Data-request instructions](https://www.metsa.fi/maat-ja-vedet/paikkatieto/aineistopyynnot/) · [Luontoon terms](https://www.luontoon.fi/fi/kayttoehdot) · [Retkikohdenäkymä terms](https://www.metsa.fi/vapaa-aika-luonnossa/retkeily/retkikohdenakyma/).
- **Espoo Kotikalliot WFS 1.0.0.** The allowed CC BY endpoint returned 186 features below the 400-feature study cap. It includes geological points, monuments, other natural features and a Retkikartta publication flag. 53 records have an affirmative publication flag, 91 have a negative flag and 42 omit it. The bounded names and descriptions yielded zero reported starts. These are feature locations, with no formal entrance or active public-access fields. [Espoo nature-data catalogue and licence](https://hri.fi/data/en_GB/dataset/espoon-luontoaineistot) · [Municipal WFS catalogue](https://www.espoo.fi/en/open-data-of-the-geographic-information-unit).

## Source pins and verification

The [acquisition receipt](../../data/platform-cache/nature-access-discovery/acquisition-2c4d222ee8edb1578f06.json) pins 29 HTTP 200 responses with **2,738,921 raw bytes**, including metadata, exact URLs, acquisition timestamps, per-response sizes and hashes. The [catalogue](../../artifacts/nature-access-discovery/catalogue-348e05d7b1c48bf04ac3.json) uses **34,471 bytes** and SHA-256 `348e05d7b1c48bf04ac30b93ee4555b41f735b8d58d9a76b08b6654af488238d`. The [offline verification receipt](../../artifacts/nature-access-discovery/validation-348e05d7b1c48bf04ac3.json) records the exact reproduction. Six focused tests pass.

```powershell
.venv/Scripts/python.exe -m pipeline.nature_access_discovery fetch
.venv/Scripts/python.exe -m pipeline.nature_access_discovery build --offline --acquisition data/platform-cache/nature-access-discovery/acquisition-2c4d222ee8edb1578f06.json
.venv/Scripts/python.exe -m pipeline.nature_access_discovery validate --offline --catalogue artifacts/nature-access-discovery/catalogue-348e05d7b1c48bf04ac3.json
.venv/Scripts/python.exe -m unittest discover -s tests -p 'test_nature_access_discovery.py'
```

The acceptance gate for future use in Livability is evidence of the actual gate or trail connection, public approach and seasonal restrictions, followed by matched directed walking topology and independent route checks. Shoreline facilities also need verified land-side access. Forest and shoreline distance scores stay unavailable.
