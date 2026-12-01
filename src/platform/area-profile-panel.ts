import type { Category, Dataset, Locale } from '../contracts.ts';
import { categoryNames } from '../locales.ts';
import type { PlatformRow } from './data.ts';
import { getMunicipalProfile, municipalProfileFields, municipalProfileSources } from './municipal-profile.ts';
import { airQualityCopy, fmiAirQualityPage, municipalAirQuality } from './air-quality.ts';
import { municipalLipasSiteCount, municipalNightNoisePct, postalAreaKm2, registrySchoolCount } from './profile-geography.ts';
import type { PostalPriceHistory, PostalSpatial, PostalStatistics } from './postal-profile.ts';
import { polygonContains } from './walking.ts';

type Localized = readonly [en: string, fi: string, sv: string];
type Group = 'people' | 'work' | 'housing' | 'education' | 'jobs';
type Row = { label: string; value: number | null; unit?: string; period?: string | number; source?: string };
type Point = readonly [year: number, value: number];
type Current = Record<string, number | null | undefined>;
export type SelectedPostalProfile = { statistics?: PostalStatistics; spatial?: PostalSpatial; prices?: PostalPriceHistory; loading?: boolean; incomplete?: boolean };

const languageIndex = { en: 0, fi: 1, sv: 2 } as const;
const groupNames: Record<Group, Localized> = {
  people: ['People and households', 'Väestö ja kotitaloudet', 'Befolkning och hushåll'],
  work: ['Income and work', 'Tulot ja työ', 'Inkomster och arbete'],
  housing: ['Housing', 'Asuminen', 'Boende'],
  education: ['Education', 'Koulutus', 'Utbildning'],
  jobs: ['Workplaces by industry', 'Työpaikat toimialoittain', 'Arbetsplatser efter näringsgren'],
};
const fields: Record<Group, readonly (readonly [string, Localized, string?])[]> = {
  people: [
    ['he_vakiy', ['Population', 'Väkiluku', 'Folkmängd']],
    ['te_taly', ['Households', 'Kotitaloudet', 'Hushåll']],
    ['he_kika', ['Mean age', 'Keski-ikä', 'Medelålder']],
    ['te_takk', ['Mean household size', 'Kotitalouden keskikoko', 'Genomsnittlig hushållsstorlek']],
    ['children', ['Children aged 0–6', 'Lapset 0–6 v.', 'Barn 0–6 år'], '%'],
    ['older', ['Residents aged 65+', 'Asukkaat 65+ v.', 'Invånare 65+ år'], '%'],
    ['students', ['Students', 'Opiskelijat', 'Studerande'], '%'],
    ['te_yks', ['One-person households', 'Yhden henkilön kotitaloudet', 'Enpersonshushåll']],
    ['te_laps', ['Households with children', 'Lapsitaloudet', 'Hushåll med barn']],
  ],
  work: [
    ['hr_mtu', ['Median disposable income', 'Käytettävissä olevien tulojen mediaani', 'Disponibel medianinkomst'], '€'],
    ['tr_mtu', ['Median household income', 'Kotitalouksien mediaanitulot', 'Hushållens medianinkomst'], '€'],
    ['pt_tyoll', ['Employed residents', 'Työlliset asukkaat', 'Sysselsatta invånare']],
    ['unemployment', ['Unemployment rate', 'Työttömyysaste', 'Arbetslöshetsgrad'], '%'],
    ['pt_tyott', ['Unemployed residents', 'Työttömät asukkaat', 'Arbetslösa invånare']],
    ['pt_elakel', ['Pensioners', 'Eläkeläiset', 'Pensionärer']],
    ['hr_ktu', ['Mean disposable income', 'Käytettävissä olevat keskitulot', 'Genomsnittlig disponibel inkomst'], '€'],
  ],
  housing: [
    ['ra_asunn', ['Dwellings', 'Asunnot', 'Bostäder']],
    ['ra_as_kpa', ['Mean dwelling floor area', 'Asunnon keskipinta-ala', 'Genomsnittlig bostadsyta'], 'm²'],
    ['ownerShare', ['Owner-occupied households', 'Omistusasunnossa asuvat taloudet', 'Hushåll i ägarbostad'], '%'],
    ['rentalShare', ['Renting households', 'Vuokra-asunnossa asuvat taloudet', 'Hushåll i hyresbostad'], '%'],
    ['te_as_valj', ['Floor area per person', 'Asuinpinta-ala henkilöä kohti', 'Bostadsyta per person'], 'm²'],
    ['smallHomes', ['Dwellings in small houses', 'Asunnot pientaloissa', 'Bostäder i småhus'], '%'],
    ['ra_kt_as', ['Dwellings in blocks of flats', 'Kerrostaloasunnot', 'Bostäder i flervåningshus']],
  ],
  education: [
    ['ko_yl_kork', ['Higher university degrees', 'Ylemmät korkeakoulututkinnot', 'Högre högskoleexamina']],
    ['ko_al_kork', ['Lower tertiary degrees', 'Alemmat korkea-asteen tutkinnot', 'Lägre examina på högre nivå']],
    ['ko_ammat', ['Vocational diplomas', 'Ammatilliset tutkinnot', 'Yrkesexamina']],
    ['ko_yliop', ['Matriculation examinations', 'Ylioppilastutkinnot', 'Studentexamina']],
  ],
  jobs: [['tp_tyopy', ['Workplaces', 'Työpaikat', 'Arbetsplatser']]],
};

const names = {
  heading: ['Key indicators', 'Keskeiset indikaattorit', 'Nyckeltal'],
  trends: ['Recent trends', 'Viimeaikainen kehitys', 'Senaste trender'],
  more: ['More indicators', 'Lisää indikaattoreita', 'Fler indikatorer'],
  annualValues: ['View annual values', 'Näytä vuosiarvot', 'Visa årsvärden'],
  annualEuro: ['€/year', '€/vuosi', '€/år'],
  noData: ['No data', 'Ei tietoa', 'Uppgift saknas'],
  loading: ['Loading more indicators…', 'Ladataan lisää indikaattoreita…', 'Läser in fler indikatorer…'],
  incomplete: ['Some additional indicators could not be loaded.', 'Kaikkia lisäindikaattoreita ei voitu ladata.', 'Vissa ytterligare indikatorer kunde inte läsas in.'],
  paavo: ['Statistics Finland · Paavo', 'Tilastokeskus · Paavo', 'Statistikcentralen · Paavo'],
  newPopulation: ['Population at year end', 'Väkiluku vuoden lopussa', 'Folkmängd vid årets slut'],
  density: ['Population density', 'Väestötiheys', 'Befolkningstäthet'],
  inhabitants: ['people/km²', 'as./km²', 'inv./km²'],
  densityScope: ['Paavo 2026 coastal-clipped boundary area', 'Paavo 2026 rannikkorajattu pinta-ala', 'Paavo 2026 kustavgränsad area'],
  migration: ['Net migration', 'Nettomuutto', 'Nettoflyttning'],
  price: ['Old housing-company dwellings', 'Vanhat osakeasunnot', 'Gamla aktiebostäder'],
  rent: ['Average rent in the municipal rental market', 'Kunnan vuokramarkkinan keskivuokra', 'Medelhyra på kommunens hyresmarknad'],
  oneRoom: ['One-room flats', 'Kerrostaloyksiöt', 'Ettor i flervåningshus'],
  twoRoom: ['Two-room flats', 'Kerrostalokaksiot', 'Tvåor i flervåningshus'],
  larger: ['Flats with three or more rooms', 'Kerrostalokolmiot ja suuremmat', 'Treor och större i flervåningshus'],
  terraced: ['Terraced houses', 'Rivitaloasunnot', 'Radhusbostäder'],
  postalPrices: ['Postal prices are joined where the 2022 and 2026 postal boundaries match. The source suppresses some observations.', 'Hinnat liitetään alueille, joiden postinumerorajat vastaavat vuosina 2022 ja 2026. Osa havainnoista on salattu.', 'Priser kopplas där postnummergränserna 2022 och 2026 överensstämmer. Källan sekretessbelägger vissa observationer.'],
  municipalPrices: ['Reported housing market, municipal classification 2015.', 'Raportoitu asuntomarkkina, kuntaluokitus 2015.', 'Rapporterad bostadsmarknad, kommunindelning 2015.'],
  priceUnavailable: ['No comparable postal-area price observation is published for this selection.', 'Valitulle postinumeroalueelle ei ole julkaistu vertailukelpoista hintahavaintoa.', 'Ingen jämförbar prisobservation har publicerats för postnummerområdet.'],
  safety: ['Recorded offences', 'Tietoon tulleet rikokset', 'Registrerade brott'],
  offences: ['Reported Criminal Code offences', 'Tietoon tulleet rikoslakirikokset', 'Registrerade strafflagsbrott'],
  municipalCrime: ['Municipality where the offence occurred · 2023 classification.', 'Rikoksen tekokunta · kuntaluokitus 2023.', 'Kommun där brottet begicks · kommunindelning 2023.'],
  postalCrime: ['Municipality-level figures for the selected postal area’s municipality.', 'Postinumeroalueen kunnan kuntatason luvut.', 'Uppgifter på kommunnivå för postnummerområdets kommun.'],
  services: ['Services and recreation', 'Palvelut ja liikunta', 'Service och motion'],
  sports: ['Reported sports and recreation sites', 'Ilmoitetut liikunta- ja ulkoilupaikat', 'Rapporterade idrotts- och motionsplatser'],
  schools: ['Registered comprehensive school locations', 'Rekisteröidyt peruskoulujen sijainnit', 'Registrerade grundskoleplatser'],
  serviceScope: ['Mapped amenity counts refer to the displayed area and source inventory.', 'Palvelukohteet ovat kartalla näkyvän alueen aineistossa.', 'Antalet kartlagda serviceställen avser det visade området och källunderlaget.'],
  schoolsScope: ['School counts use the 2025 institution registry. A location can represent multiple grades.', 'Koulumäärät perustuvat vuoden 2025 oppilaitosrekisteriin. Sijainti voi kattaa useita vuosiluokkia.', 'Skolantalet bygger på läroanstaltsregistret 2025. En plats kan omfatta flera årskurser.'],
  environment: ['Environment', 'Ympäristö', 'Miljö'],
  noise: ['Area in modelled nighttime noise ≥50 dB', 'Mallinnetun yömelun ≥50 dB alueosuus', 'Områdesandel med modellerat nattbuller ≥50 dB'],
  noiseScope: ['2022 EU Lnight contour overlap by area. This measure describes the mapped footprint. Resident exposure and levels outside the contours are unavailable.', 'EU-yömeluvyöhykkeiden (Lnight 2022) pinta-alaosuus. Asukkaiden altistumista ja melutasoja vyöhykkeiden ulkopuolella ei ole arvioitu.', 'Areal som överlappar EU:s nattbullerkonturer (Lnight 2022). Uppgifter om invånarnas exponering och ljudnivåer utanför konturerna saknas.'],
  plans: ['Intersecting planning inventory records', 'Alueen kanssa leikkaavat kaava-aineiston kohteet', 'Planregisterposter som överlappar området'],
} as const satisfies Record<string, Localized>;

const sources = {
  postal: 'https://pxdata.stat.fi/PxWeb/pxweb/en/Postinumeroalueittainen_avoin_tieto/Postinumeroalueittainen_avoin_tieto__2026/',
  postalPrice: 'https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__ashi/statfin_ashi_pxt_13mu.px/',
  noise: 'https://www.syke.fi/en/environmental-data/downloadable-spatial-datasets#environmental-noise-maps',
  sports: 'https://www.jyu.fi/fi/liikunta/yhteistyo/lipas-liikunnan-paikkatietojarjestelma/avoimet-rajapinnat-ja-ladattavat-lipas-aineistot',
  schools: 'https://stat.fi/en/services/statistical-data-services/geographic-data/educational-institutions',
  plans: 'https://ryhti.syke.fi/en/front-page/services/',
};
const baselineFields: Record<string, string> = {
  atlas_population: 'he_vakiy', atlas_mean_age: 'he_kika', atlas_households: 'te_taly', atlas_household_size: 'te_takk',
  atlas_income: 'hr_mtu', atlas_household_income: 'tr_mtu', atlas_dwellings: 'ra_asunn', atlas_dwelling_area: 'ra_as_kpa',
  atlas_floor_area_person: 'te_as_valj', atlas_employed: 'pt_tyoll', atlas_unemployed: 'pt_tyott',
};
const categoryGroup: Record<string, Group> = { demographics: 'people', households: 'people', income: 'work', employment: 'work', housing: 'housing', education: 'education' };
const priceTypes = [['1', names.oneRoom], ['2', names.twoRoom], ['3', names.larger], ['5', names.terraced]] as const;

function sum(values: (number | null | undefined)[]): number | null {
  return values.some(value => value == null) ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0);
}
function share(value: number | null | undefined, total: number | null | undefined) {
  return value == null || total == null || total <= 0 ? null : 100 * value / total;
}

export function withProfileShares(current: Current): Current {
  return {
    ...current,
    children: share(sum([current.he_0_2, current.he_3_6]), current.he_vakiy),
    older: share(sum(['65_69', '70_74', '75_79', '80_84', '85_'].map(age => current[`he_${age}`])), current.he_vakiy),
    students: share(current.pt_opisk, current.pt_vakiy),
    unemployment: share(current.pt_tyott, sum([current.pt_tyoll, current.pt_tyott])),
    ownerShare: share(current.te_omis_as, current.te_taly),
    rentalShare: share(current.te_vuok_as, current.te_taly),
    smallHomes: share(current.ra_pt_as, current.ra_asunn),
  };
}

const placeCounts = new WeakMap<Dataset, Map<string, Partial<Record<Category, number>>>>();
function mappedPlaces(amenity: Dataset, municipality: string, postal?: PlatformRow) {
  const key = `${municipality}:${postal?.pno ?? ''}`;
  let cache = placeCounts.get(amenity);
  if (!cache) { cache = new Map(); placeCounts.set(amenity, cache); }
  const cached = cache.get(key);
  if (cached) return cached;
  const counts: Partial<Record<Category, number>> = {};
  for (const place of amenity.places) {
    if (postal?.geometry ? !polygonContains(place.coordinates, postal.geometry) : place.municipality_code !== municipality) continue;
    for (const category of new Set(place.categories ?? [place.category])) counts[category] = (counts[category] ?? 0) + 1;
  }
  cache.set(key, counts);
  return counts;
}

export function drawAreaProfile(container: HTMLElement, input: { locale: Locale; municipality: string; postal?: PlatformRow; extra?: SelectedPostalProfile; amenity?: Dataset }) {
  const { locale, municipality, postal, extra, amenity } = input;
  const doc = container.ownerDocument;
  const text = (value: Localized) => value[languageIndex[locale]];
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', label = '') {
    const node = doc.createElement(tag); node.className = className; node.textContent = label; return node;
  }
  const valueText = (value: number | null, unit?: string) => value == null ? text(names.noData) : `${number.format(value)}${unit ? ` ${unit}` : ''}`;
  const city = getMunicipalProfile(municipality);
  const source = postal ? sources.postal : municipalProfileSources.paavo;
  const identity = `${municipality}:${postal?.pno ?? ''}`;
  const open = new Set(container.dataset.profileArea === identity
    ? [...container.querySelectorAll<HTMLDetailsElement>('details[open]')].map(node => node.dataset.profileDisclosure)
    : []);
  container.dataset.profileArea = identity;
  const baseline = Object.fromEntries(Object.entries(baselineFields).map(([id, field]) => [field, postal?.metrics[id]]));
  const current = withProfileShares(postal ? { ...baseline, ...extra?.statistics?.current } : city?.statistics ?? {});
  const year = postal ? extra?.statistics?.fields.find(field => field.source_field === 'he_vakiy')?.statistical_year ?? 2024 : city?.year;
  const output = doc.createDocumentFragment();
  output.append(element('h4', 'mp-indicator-heading', text(names.heading)));

  function note(label: string, url?: string) {
    const item = element('p', 'mp-profile-note');
    if (url) { const link = element('a', '', label); link.href = url; item.append(link); }
    else item.textContent = label;
    return item;
  }
  function section(title: Localized) {
    const node = element('section', 'mp-indicator-section');
    node.dataset.profileSection = title[0];
    node.append(element('h5', '', text(title))); output.append(node); return node;
  }
  function addCards(parent: HTMLElement, cards: Row[]) {
    if (!cards.length) return;
    const list = element('dl', 'mp-atlas-figures mp-indicator-cards');
    for (const row of cards) {
      const card = element('div'), label = element('dt', '', row.label);
      if (row.source) { const link = element('a', '', row.label); link.href = row.source; label.replaceChildren(link); }
      card.append(label, element('dd', '', valueText(row.value, row.unit)));
      if (row.period) card.append(element('dd', 'mp-atlas-vintage', String(row.period)));
      list.append(card);
    }
    parent.append(list);
  }
  function addGroup(parent: HTMLElement, rows: Row[], featured = 4) {
    addCards(parent, rows.slice(0, featured));
    if (rows.length <= featured) return;
    const disclosure = element('details', 'mp-indicator-more');
    disclosure.dataset.profileDisclosure = parent.dataset.profileSection;
    disclosure.open = open.has(disclosure.dataset.profileDisclosure);
    disclosure.append(element('summary', '', `${text(names.more)} (${rows.length - featured})`));
    addCards(disclosure, rows.slice(featured)); parent.append(disclosure);
  }
  function trend(label: Localized, points: readonly Point[], unit?: string, link?: string) {
    const series = [...points].sort((a, b) => a[0] - b[0]);
    const last = series.at(-1);
    if (!last) return;
    const recent = series.filter(point => point[0] >= last[0] - 5);
    if (recent.length < 2) return;
    const first = recent[0], chart = element('figure', 'mp-trend-figure');
    const title = element('figcaption', '', text(label));
    if (link) { const anchor = element('a', '', text(label)); anchor.href = link; title.replaceChildren(anchor); }
    const canvas = element('canvas', 'mp-trend-graph');
    canvas.width = 480; canvas.height = 85; canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const min = Math.min(...recent.map(point => point[1])), span = Math.max(...recent.map(point => point[1])) - min;
      const pointAt = ([yr, value]: Point) => [7 + (yr - first[0]) * 466 / (last[0] - first[0]), span ? 78 - (value - min) * 70 / span : 43] as const;
      ctx.strokeStyle = ctx.fillStyle = '#719be0'; ctx.lineWidth = 3;
      ctx.beginPath();
      recent.forEach((point, index) => {
        const [x, y] = pointAt(point);
        if (index && recent[index - 1][0] === point[0] - 1) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      });
      ctx.stroke();
      for (const point of recent) { ctx.beginPath(); ctx.arc(...pointAt(point), 3.6, 0, 2 * Math.PI); ctx.fill(); }
    }
    const labels = element('div', 'mp-trend-endpoints');
    labels.append(element('span', '', `${first[0]} · ${valueText(first[1], unit)}`), element('span', '', `${last[0]} · ${valueText(last[1], unit)}`));
    chart.append(title, canvas, labels);
    const data = element('details', 'mp-indicator-more mp-trend-data');
    data.dataset.profileDisclosure = `trend:${label[0]}`;
    data.open = open.has(data.dataset.profileDisclosure);
    data.append(element('summary', '', text(names.annualValues)));
    addCards(data, recent.map(([yr, value]) => ({ label: String(yr), value, unit }))); chart.append(data);
    return chart;
  }

  const claimed = new Set(Object.values(fields).flatMap(rows => rows.map(([field]) => field)));
  const additionalFields = postal ? extra?.statistics?.fields ?? [] : city ? municipalProfileFields : [];
  const cityTrend = (field: string) => (city?.history ?? []).flatMap(row => row.statistics[field] == null ? [] : [[row.year, row.statistics[field]!] as const]);
  const series = (field: string) => postal ? extra?.statistics?.history[field] ?? Object.entries(postal.years ?? {}).flatMap(([yr, row]) => {
    const id = Object.keys(baselineFields).find(key => baselineFields[key] === field);
    const value = id ? row[id] : null;
    return value == null ? [] : [[Number(yr), value] as const];
  }) : cityTrend(field);
  const jobless = new Map(series('pt_tyoll'));
  const unemployment = series('pt_tyott').flatMap(([yr, value]) => {
    const employed = jobless.get(yr);
    const rate = employed == null ? null : share(value, employed + value);
    return rate == null ? [] : [[yr, rate] as const];
  });

  for (const [group, stats] of Object.entries(fields) as [Group, typeof fields[Group]][]) {
    const rows: Row[] = stats.filter(([key]) => Object.hasOwn(current, key) && (['people', 'work', 'housing'].includes(group) || current[key] != null))
      .filter(([key]) => current[key] !== undefined || Object.values(baselineFields).includes(key))
      .map(([key, label, unit]) => key === 'he_vakiy' && !postal && city?.vital.population != null
        ? { label: text(names.newPopulation), value: city.vital.population, period: city.vital.year, source: municipalProfileSources.vital }
        : { label: text(label), value: current[key] ?? null, unit: unit === '€' ? text(names.annualEuro) : unit, period: year });
    for (const field of additionalFields) {
      const groupKey = field.source_field.startsWith('tp_') ? 'jobs' : categoryGroup[field.category];
      if (groupKey !== group || claimed.has(field.source_field)) continue;
      const unit = field.unit === 'number' ? undefined : field.unit === 'euros' ? text(names.annualEuro) : field.unit;
      rows.push({ label: field.labels[locale].replace(/ \([A-Z]+\)$/, ''), value: current[field.source_field] ?? null, unit, period: field.statistical_year });
    }
    if (group === 'people') {
      const area = postal?.pno ? postalAreaKm2(postal.pno) : undefined;
      if (area && current.he_vakiy != null) rows.splice(4, 0, { label: text(names.density), value: current.he_vakiy / area, unit: text(names.inhabitants), period: year });
      if (!postal && city?.land) rows.splice(4, 0, { label: text(names.density), value: city.land.residentsPerKm2 ?? null, unit: text(names.inhabitants), period: city.land.year, source: municipalProfileSources.land });
      if (!postal && city?.vital.netMigration != null) rows.splice(5, 0, { label: text(names.migration), value: city.vital.netMigration, period: city.vital.year, source: municipalProfileSources.vital });
    }
    if (!rows.length) continue;
    const panel = section(groupNames[group]);
    addGroup(panel, rows);
    panel.append(note(`${text(names.paavo)}${year ? ` · ${year}` : ''} · CC BY 4.0`, source));
    if (group === 'people' && postal?.pno && postalAreaKm2(postal.pno)) panel.append(note(text(names.densityScope), sources.postal));
  }
  if (extra?.loading || extra?.incomplete) {
    const status = note(text(extra.loading ? names.loading : names.incomplete)); status.setAttribute('role', 'status'); output.append(status);
  }

  const market = section(names.price), prices = city?.housingPrices ?? [], latestPrice = prices.at(-1);
  if (postal) {
    addCards(market, priceTypes.map(([kind, label]) => ({ label: text(label), value: extra?.spatial?.price_2025?.[kind].eur_per_m2.value ?? null, unit: '€/m²', period: 2025, source: sources.postalPrice })));
    market.append(note(text(extra?.spatial?.price_2025 ? names.postalPrices : names.priceUnavailable), sources.postalPrice));
  } else {
    addCards(market, [{ label: text(names.price), value: latestPrice?.eurPerM2 ?? null, unit: '€/m²', period: latestPrice?.year, source: municipalProfileSources.housingPrices }]);
    market.append(note(text(names.municipalPrices), municipalProfileSources.housingPrices));
  }
  if (city?.rent) addCards(market, [{ label: text(names.rent), value: city.rent.eurPerM2, unit: '€/m²/mo', period: city.rent.period, source: municipalProfileSources.rent }]);

  const crime = city?.crime ?? [], latestCrime = crime.at(-1);
  if (latestCrime) {
    const panel = section(names.safety);
    addCards(panel, [{ label: text(names.offences), value: latestCrime.count, period: latestCrime.year, source: municipalProfileSources.crime }]);
    panel.append(note(text(postal ? names.postalCrime : names.municipalCrime), municipalProfileSources.crime));
  }

  const trends = [
    trend(fields.people[0][1], series('he_vakiy'), undefined, source),
    trend(fields.work[0][1], series('hr_mtu'), text(names.annualEuro), source),
    trend(fields.work[3][1], unemployment, '%', source),
    postal ? trend(names.twoRoom, extra?.prices?.['2'] ?? [], '€/m²', sources.postalPrice) : trend(names.price, prices.map(row => [row.year, row.eurPerM2]), '€/m²', municipalProfileSources.housingPrices),
    !postal ? trend(names.offences, crime.map(row => [row.year, row.count]), undefined, municipalProfileSources.crime) : undefined,
  ].filter(node => node !== undefined);
  if (trends.length) section(names.trends).append(...trends);

  const schoolCount = registrySchoolCount(postal ? 'postal' : 'municipality', postal?.pno ?? municipality);
  const services = section(names.services);
  const sports = postal ? extra?.spatial?.lipas_point_sites_reported : municipalLipasSiteCount(municipality);
  const mapped = amenity && (!postal || postal.geometry) ? mappedPlaces(amenity, municipality, postal) : undefined;
  addGroup(services, [
    ...(schoolCount == null ? [] : [{ label: text(names.schools), value: schoolCount, period: 2025, source: sources.schools }]),
    ...(sports == null ? [] : [{ label: text(names.sports), value: sports, source: sources.sports }]),
    ...Object.entries(mapped ?? {}).map(([category, value]) => ({ label: categoryNames[locale][category as Category], value })),
  ]);
  if (schoolCount != null) services.append(note(text(names.schoolsScope), sources.schools));
  if (mapped) services.append(note(text(names.serviceScope)));

  const environment = section(names.environment);
  const noise = postal ? extra?.spatial?.eu_lnight_contour_overlap_pct : municipalNightNoisePct(municipality);
  addCards(environment, [
    { label: text(names.noise), value: noise ?? null, unit: '%', period: 2022, source: sources.noise },
    ...(extra?.spatial?.ryhti_plans ? [{ label: text(names.plans), value: extra.spatial.ryhti_plans.length, source: sources.plans }] : []),
  ]);
  environment.append(note(text(names.noiseScope), sources.noise));

  const airMessages = airQualityCopy[locale];
  const air = element('section', 'mp-indicator-section'); air.append(element('h5', '', airMessages.heading)); output.append(air);
  const observations = municipalAirQuality(municipality);
  if (!observations) air.append(note(airMessages.unavailable));
  else {
    air.append(note(postal ? airMessages.postalScope : airMessages.municipalScope));
    for (const station of observations.stations) {
      air.append(element('h6', '', station.name[locale]));
      addCards(air, station.readings.map(reading => ({ label: reading.pollutant, value: reading.value, unit: reading.unit, period: observations.year })));
    }
    const annualSource = observations.provider === 'fmi' ? airMessages.fmiAnnualSource : airMessages.source;
    air.append(note(`${annualSource} · ${airMessages.annual} ${observations.year}`, observations.sourceUrl));
  }
  air.append(note(airMessages.reference, fmiAirQualityPage(locale)));
  container.replaceChildren(output);
}
