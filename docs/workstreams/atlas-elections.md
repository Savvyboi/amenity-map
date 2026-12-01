# Atlas election data

Election snapshots display valid votes by party or group and published turnout by municipality. Vote share uses valid ballots as its denominator. Each election uses the municipal boundaries from its year.

| Election | Municipality rows | Valid votes | Results and turnout |
| --- | ---: | ---: | --- |
| Parliamentary, 2 April 2023 | 309 | 3,095,604 | [StatFin 13sw](https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__evaa/13sw.px/), [StatFin 13sv](https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__evaa/13sv.px/), [StatFin 13ti](https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__evaa/13ti.px/), [ÅSUB list results](https://www.asub.ax/sites/default/files/media/document/RD-val%202023.pdf) |
| Municipal, 13 April 2025, mainland Finland | 292 | 2,419,350 | [StatFin 14z7](https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__kvaa/14z7.px/), [StatFin 14z6](https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__kvaa/14z6.px/) |
| County, 13 April 2025, mainland Finland excluding Helsinki | 291 | 1,971,869 | [StatFin 14y4](https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__alvaa/14y4.px/), [StatFin 14y3](https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__alvaa/14y3.px/) |
| Municipal, 15 October 2023, Åland | 16 | 14,747 | [ÅSUB VA011](https://pxweb.asub.ax/PXWeb/pxweb/en/Statistik/Statistik__VA/VA011.px/), [ÅSUB VA013](https://pxweb.asub.ax/PXWeb/pxweb/en/Statistik/Statistik__VA/VA013.px/) |

The parliamentary snapshot splits Åland's “Others” votes into the four parliamentary lists using official candidate counts and the ÅSUB list roster. Pertunmaa is a separate municipality in the parliamentary edition. It merged into Mäntyharju on 1 January 2025. Source credits go to [Statistics Finland, CC BY 4.0](https://stat.fi/en/services/statistical-data-services/open-data-and-interfaces) and [Statistics and Research Åland (ÅSUB)](https://www.asub.ax/sv/statistik/lagtings-och-kommunalvalet-2023). [Statistics Finland municipality classification and merger](https://stat.fi/en/luokitukset/kunta/kunta_1_20250101).

Regenerate the checked-in snapshots from the official APIs with Python and the locked geospatial requirements.

```sh
python -m pipeline.elections
python -m pipeline.election_boundaries
```

The results builder reconciles the sum of party counts with every municipality's valid-ballot total, then verifies the aggregate ballots and party counts against the published totals. The boundary builder reads the 2023 and 2025 [Statistics Finland WFS display layers](https://stat.fi/en/services/statistical-data-services/geographic-data/statistical-areas/municipality-based-statistical-units), simplifies their shared borders and validates both complete polygon coverages. The snapshot stores the 2025 base and seven 2023 additions or replacements, including differences in names. Use the simplified outlines for display.

## Atlas view

- Naapurustot makes the map the main surface, groups measures by topic, and gives the active measure a legend with units. Kotihiiri's three views open at national scope, with a municipality profile and a postal-area drill-down. Election results appear in the profile at municipality scope. The optional election map uses election-year municipality polygons and a turnout or party-share legend. [Naapurustot](https://naapurustot.fi/)
- Kulmilla puts search up front and leads with the selected area's name, postal code, municipality and a short set of key figures. The sidebar puts those figures beside the map, with grouped statistics, observed trends where available, and postal-area rankings. Election profiles lead with turnout and valid votes, followed by ranked party or list results. [Kulmilla map](https://kulmilla.fi/kartta)

The results and boundaries are two application chunks outside the production map-data inventory. The national overview reuses the municipality boundary chunk, which is about 259 KB gzip in the Pages build. The results chunk adds about 39 KB gzip when visitors open the election sidebar or map.
