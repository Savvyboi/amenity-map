import type { Locale } from './contracts.ts';

const fi = {
  title: 'Alueiden työtila', search: 'Hae postinumeroa tai aluetta', favorites: 'Suosikit', shortlist: 'Vertailulista',
  favorite: 'Suosikiksi', unfavorite: 'Poista suosikeista', compare: 'Lisää vertailuun', removeCompare: 'Poista vertailusta',
  note: 'Oma muistiinpano', save: 'Tallenna', saved: 'Tallennettu', empty: 'Ei alueita', noData: 'Ei tietoa',
  export: 'Vie työtila JSON-tiedostona', import: 'Tuo työtilan JSON', clear: 'Tyhjennä paikallinen työtila',
  metric: 'Mittari', year: 'Tilastovuosi', boundary: 'Aluerajaus', sources: 'Lähteet', history: 'Aikasarja', similar: 'Samankaltaiset alueet',
  rank: 'Sija arvojärjestyksessä', neutral: 'Taustatieto; arvojärjestys ei ole laatuluokitus', qualityUnavailable: 'Taustatiedoista ei lasketa laatuindeksiä',
  filterMin: 'Vähimmäisarvo', filterMax: 'Enimmäisarvo', applyFilter: 'Käytä suodatinta', resetFilters: 'Poista suodattimet',
  presetName: 'Suodattimen nimi', savePreset: 'Tallenna suodatin', presets: 'Tallennetut suodattimet',
  error: 'Työtilan käsittely epäonnistui', privacy: 'Suosikit ja muistiinpanot säilytetään tämän selaimen tallennustilassa, ellei sivusto tarjoa muuta tallennussovitinta.',
  native: 'Asuntohinnat ja vuokrat säilyvät lähteen omilla aluejaoilla. Niitä ei ole muunnettu postinumeroalueiden arvioiksi.',
  tie: 'Ei paremmuusvalintaa', lower: 'Pienempi arvo', higher: 'Suurempi arvo', all: 'Kaikki alueet', onlyFavorites: 'Vain suosikit',
  download: 'Lataa', unavailable: 'Ei saatavilla', shortlistFull: 'Vertailussa voi olla enintään neljä aluetta',
  historyNote: 'Kaikki vuodet käyttävät vuoden 2026 postinumeroaluejakoa. Tulot ovat kunkin tilastovuoden nimellisiä euroja, ilman inflaatiokorjausta.',
  similarityNote: 'Samankaltaisuus perustuu 11 taustamittariin. Puuttuva arvo korvataan mediaanilla vain etäisyyslaskennassa; vähintään puolet mittareista on oltava molemmilta alueilta saatavilla.',
};
type Messages = { [Key in keyof typeof fi]: string };
const en: Messages = {
  title: 'Area workspace', search: 'Search postal code or area', favorites: 'Favorites', shortlist: 'Comparison shortlist',
  favorite: 'Favorite', unfavorite: 'Remove favorite', compare: 'Add to comparison', removeCompare: 'Remove from comparison',
  note: 'Private note', save: 'Save', saved: 'Saved', empty: 'No areas', noData: 'No data',
  export: 'Export workspace JSON', import: 'Import workspace JSON', clear: 'Clear local workspace',
  metric: 'Metric', year: 'Statistical year', boundary: 'Boundary vintage', sources: 'Sources', history: 'Time series', similar: 'Similar areas',
  rank: 'Raw-value rank', neutral: 'Context; value order is not a quality ranking', qualityUnavailable: 'No quality index is calculated from contextual data',
  filterMin: 'Minimum value', filterMax: 'Maximum value', applyFilter: 'Apply filter', resetFilters: 'Reset filters',
  presetName: 'Filter name', savePreset: 'Save filter', presets: 'Saved filters',
  error: 'Workspace operation failed', privacy: 'Favorites and notes stay in this browser storage unless the host supplies another storage adapter.',
  native: 'Housing prices and rents retain their source geographic classifications. They are not estimated postal-area measurements.',
  tie: 'No better choice', lower: 'Lower value', higher: 'Higher value', all: 'All areas', onlyFavorites: 'Favorites only',
  download: 'Download', unavailable: 'Unavailable', shortlistFull: 'Comparison supports up to four areas',
  historyNote: 'All years use the 2026 postal classification. Incomes are nominal euros of each statistical year, without inflation adjustment.',
  similarityNote: 'Similarity uses 11 contextual indicators. Missing values are median-imputed only for distance; at least half the indicators must be observed in both areas.',
};
const sv: Messages = {
  title: 'Arbetsyta för områden', search: 'Sök postnummer eller område', favorites: 'Favoriter', shortlist: 'Jämförelselista',
  favorite: 'Lägg till favorit', unfavorite: 'Ta bort favorit', compare: 'Lägg till i jämförelse', removeCompare: 'Ta bort från jämförelse',
  note: 'Egen anteckning', save: 'Spara', saved: 'Sparat', empty: 'Inga områden', noData: 'Uppgifter saknas',
  export: 'Exportera arbetsytan som JSON', import: 'Importera arbetsytans JSON', clear: 'Töm den lokala arbetsytan',
  metric: 'Indikator', year: 'Statistikår', boundary: 'Områdesindelning', sources: 'Källor', history: 'Tidsserie', similar: 'Liknande områden',
  rank: 'Rang efter värde', neutral: 'Bakgrundsuppgift; värdeordningen är ingen kvalitetsbedömning', qualityUnavailable: 'Inget kvalitetsindex beräknas från bakgrundsuppgifter',
  filterMin: 'Minimivärde', filterMax: 'Maximivärde', applyFilter: 'Använd filter', resetFilters: 'Återställ filter',
  presetName: 'Filternamn', savePreset: 'Spara filter', presets: 'Sparade filter',
  error: 'Åtgärden i arbetsytan misslyckades', privacy: 'Favoriter och anteckningar lagras i den här webbläsaren om webbplatsen inte tillhandahåller en annan lagringsadapter.',
  native: 'Bostadspriser och hyror behåller källans områdesindelningar. De har inte omvandlats till uppskattningar för postnummerområden.',
  tie: 'Ingen rangordning', lower: 'Lägre värde', higher: 'Högre värde', all: 'Alla områden', onlyFavorites: 'Endast favoriter',
  download: 'Ladda ner', unavailable: 'Inte tillgängligt', shortlistFull: 'Högst fyra områden kan jämföras',
  historyNote: 'Alla år använder 2026 års postnummerindelning. Inkomsterna anges i nominella euro för respektive statistikår, utan inflationsjustering.',
  similarityNote: 'Likhet bygger på 11 bakgrundsindikatorer. Saknade värden ersätts med medianen endast i avståndsberäkningen; minst hälften av indikatorerna måste finnas för båda områdena.',
};
export const messages = { fi, en, sv };
export function text(locale: Locale): Messages { return messages[locale]; }
