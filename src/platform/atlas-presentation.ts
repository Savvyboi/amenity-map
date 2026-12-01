import type { Locale } from '../contracts.ts';
import type { PlatformMetric } from './contracts.ts';

const fieldGroups = {
  people: ['atlas_population', 'atlas_mean_age', 'atlas_education', 'atlas_higher_education', 'atlas_households', 'atlas_household_size'],
  economy: ['atlas_income', 'atlas_household_income', 'atlas_employed', 'atlas_unemployed'],
  housing: ['atlas_floor_area_person', 'atlas_dwellings', 'atlas_dwelling_area'],
  environment: [],
  other: [],
} as const;

export const atlasCopy = {
  en: { people: 'People and households', economy: 'Income and work', housing: 'Housing', environment: 'Environment', other: 'Other measures', postal: 'Postal area', all: 'All statistics', rank: 'Rank by selected measure', browse: 'Postal areas', layers: 'Layer and display settings' },
  fi: { people: 'Väestö ja kotitaloudet', economy: 'Tulot ja työ', housing: 'Asuminen', environment: 'Ympäristö', other: 'Muut mittarit', postal: 'Postinumeroalue', all: 'Kaikki tilastot', rank: 'Järjestä valitun mittarin mukaan', browse: 'Postinumeroalueet', layers: 'Taso- ja näyttöasetukset' },
  sv: { people: 'Befolkning och hushåll', economy: 'Inkomster och arbete', housing: 'Boende', environment: 'Miljö', other: 'Övriga mått', postal: 'Postnummerområde', all: 'Alla statistikuppgifter', rank: 'Sortera efter valt mått', browse: 'Postnummerområden', layers: 'Lager- och visningsinställningar' },
} as const;

export function atlasMetricGroups(metrics: PlatformMetric[], locale: Locale) {
  const groups = Object.entries(fieldGroups) as [keyof typeof fieldGroups, readonly string[]][];
  const classified = new Set(groups.flatMap(([, ids]) => ids));
  const environment = (metric: PlatformMetric) => /noise|green|nature|vegetation|canopy/.test(metric.id);
  return groups.map(([group, ids]) => ({
    label: atlasCopy[locale][group],
    metrics: metrics.filter(metric => group === 'environment' ? !classified.has(metric.id) && environment(metric)
      : group === 'other' ? !classified.has(metric.id) && !environment(metric) : ids.includes(metric.id)),
  })).filter(group => group.metrics.length);
}

export const atlasHighlights = ['atlas_population', 'atlas_income', 'atlas_mean_age', 'atlas_dwellings'];

export const exploreAllPostals = { en: 'Explore all postal codes', fi: 'Tutki kaikkia postinumeroalueita', sv: 'Utforska alla postnummerområden' };

export const explorerCopy = {
  en: { country: 'Finland', national: 'National overview', area: 'Area statistics', explore: 'Explore postal codes', back: 'Back to municipality', postalFilter: 'Filter postal areas', noPostals: 'There are no mapped postal areas for this municipality.', choose: 'Choose a municipality on the map or use the search.', available: 'Areas in this release', outside: 'Outside release coverage', municipalities: 'Municipalities', postals: 'Postal areas', points: 'Mapped amenities', cells: 'Analysed walking cells', grid: 'Neighbourhood grid cells', population: 'Municipal population', postalPopulation: 'Residents in mapped postal areas', postalContext: 'Postal-area context', localDetail: 'Selected map feature', politics: 'Elections and voting', electionMap: 'Show election map', trends: 'Historical trends', municipalityScope: 'Municipality-level results', nativeAreas: 'Browse map features' },
  fi: { country: 'Suomi', national: 'Koko maan näkymä', area: 'Aluetilastot', explore: 'Tutki postinumeroalueita', back: 'Takaisin kuntaan', postalFilter: 'Suodata postinumeroalueita', noPostals: 'Kunnassa ei ole kartoitettuja postinumeroalueita.', choose: 'Valitse kunta kartalta tai hae nimellä.', available: 'Aineiston kattamat alueet', outside: 'Aineiston kattavuuden ulkopuolella', municipalities: 'Kunnat', postals: 'Postinumeroalueet', points: 'Kartoitetut palvelupisteet', cells: 'Analysoidut kävelyruudut', grid: 'Naapurustoruudut', population: 'Kunnan väkiluku', postalPopulation: 'Asukkaat kartoitetuilla postinumeroalueilla', postalContext: 'Postinumeroalueen taustatiedot', localDetail: 'Valittu karttakohde', politics: 'Vaalit ja äänestäminen', electionMap: 'Näytä vaalikartta', trends: 'Kehitys ajan mittaan', municipalityScope: 'Kuntakohtaiset tulokset', nativeAreas: 'Selaa karttakohteita' },
  sv: { country: 'Finland', national: 'Hela landet', area: 'Områdesstatistik', explore: 'Utforska postnummerområden', back: 'Tillbaka till kommunen', postalFilter: 'Filtrera postnummerområden', noPostals: 'Kommunen har inga kartlagda postnummerområden.', choose: 'Välj en kommun på kartan eller sök på namnet.', available: 'Områden i datamaterialet', outside: 'Utanför datamaterialets täckning', municipalities: 'Kommuner', postals: 'Postnummerområden', points: 'Kartlagda serviceställen', cells: 'Analyserade gångrutor', grid: 'Grannskapsrutor', population: 'Kommunens folkmängd', postalPopulation: 'Invånare i kartlagda postnummerområden', postalContext: 'Postnummerområdets bakgrund', localDetail: 'Valt kartobjekt', politics: 'Val och röstning', electionMap: 'Visa valkartan', trends: 'Historisk utveckling', municipalityScope: 'Resultat per kommun', nativeAreas: 'Bläddra bland kartobjekt' },
} as const;
