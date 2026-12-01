import type { Locale } from '../contracts.ts';

type Pollutant = 'PM₂.₅' | 'PM₁₀' | 'NO₂';
type LocalizedName = Readonly<Record<Locale, string>>;
type Station = {
  readonly name: LocalizedName;
  readonly readings: readonly {
    readonly pollutant: Pollutant;
    readonly value: number;
    readonly unit: 'µg/m³';
  }[];
};

export type AirQualityProfile = {
  readonly year: number;
  readonly provider: 'turku' | 'fmi';
  readonly sourceUrl: string;
  readonly stations: readonly Station[];
};

const kauppatori = { en: 'Kauppatori Market Square', fi: 'Kauppatori', sv: 'Salutorget' };
const ruissalo = { en: 'Ruissalo', fi: 'Ruissalo', sv: 'Runsala' };
const centre = { en: 'Town centre', fi: 'Keskusta', sv: 'Centrum' };

function station(name: LocalizedName, values: readonly (readonly [Pollutant, number])[]): Station {
  return {
    name,
    readings: values.map(([pollutant, value]) => ({ pollutant, value, unit: 'µg/m³' })),
  };
}

function namedStation(name: string, values: readonly (readonly [Pollutant, number])[]): Station {
  return station({ en: name, fi: name, sv: name }, values);
}

// City of Turku annual report, Appendix 4. The Kauppatori PM2.5 value
// uses the greater precision reported in section 4.4.1.
const annualReport = 'https://www.turku.fi/sites/default/files/document/ilmanlaadun-vuosiraportti-2025.pdf';
const annualStations = new Map<string, readonly Station[]>([
  ['202', [station(centre, [['PM₁₀', 8], ['NO₂', 6]])]],
  ['445', [station({ en: 'Guest harbour', fi: 'Vierasvenesatama', sv: 'Gästhamnen' }, [['PM₁₀', 13]])]],
  ['529', [station(centre, [['PM₁₀', 9], ['NO₂', 7]])]],
  ['680', [station({ en: 'Ihala', fi: 'Ihala', sv: 'Ihala' }, [['PM₂.₅', 4], ['PM₁₀', 9], ['NO₂', 6]])]],
  ['853', [
    station(kauppatori, [['PM₂.₅', 5.9], ['PM₁₀', 11], ['NO₂', 9]]),
    station(ruissalo, [['NO₂', 4]]),
  ]],
]);

// FMI annual monitoring reports, 2024 NO2, PM10 and PM2.5
// annual mean columns. Municipality codes use Statistics Finland's classification.
const fmiAnnualReports = 'https://www.ilmatieteenlaitos.fi/ilmansaasteet';
const fmiAnnualStations = new Map<string, readonly Station[]>([
  ['049', [
    namedStation('Leppävaara Läkkisepänkuja', [['PM₂.₅', 5.9], ['PM₁₀', 14], ['NO₂', 13.2]]),
    namedStation('Luukki', [['PM₂.₅', 4.1], ['PM₁₀', 7.2], ['NO₂', 3.5]]),
  ]],
  ['091', [
    namedStation('Mannerheimintie', [['PM₂.₅', 6.5], ['PM₁₀', 16.7], ['NO₂', 16.4]]),
    namedStation('Kallio 2', [['PM₂.₅', 5.2], ['PM₁₀', 8.9], ['NO₂', 10]]),
  ]],
  ['092', [
    namedStation('Tikkurila Neilikkatie', [['PM₂.₅', 5.5], ['PM₁₀', 12], ['NO₂', 13.3]]),
    namedStation('Hämeenlinnanväylä', [['PM₂.₅', 6.2], ['PM₁₀', 18.8], ['NO₂', 18.9]]),
  ]],
  ['109', [namedStation('Niittykatu', [['PM₂.₅', 4.7], ['PM₁₀', 9.1], ['NO₂', 9.8]])]],
  ['179', [
    namedStation('Hannikaisenkatu', [['PM₂.₅', 5.2], ['PM₁₀', 11.4], ['NO₂', 12.3]]),
    namedStation('Jyskä', [['PM₂.₅', 5.2], ['PM₁₀', 11.2], ['NO₂', 11.4]]),
  ]],
  ['285', [namedStation('Kirjastotalo', [['PM₂.₅', 5.1], ['PM₁₀', 9]])]],
  ['286', [namedStation('Kankaan Koulu', [['PM₂.₅', 4.7], ['PM₁₀', 10.7]])]],
  ['297', [
    namedStation('Maaherrankatu', [['PM₂.₅', 4.7], ['PM₁₀', 11.8], ['NO₂', 8.8]]),
    namedStation('Tasavallankatu', [['PM₂.₅', 5.5], ['PM₁₀', 16.9], ['NO₂', 12.4]]),
  ]],
  ['398', [
    namedStation('Saimaankatu', [['PM₂.₅', 4.7], ['PM₁₀', 10.9], ['NO₂', 8.7]]),
    namedStation('Satulakatu', [['PM₂.₅', 4], ['PM₁₀', 7], ['NO₂', 5]]),
  ]],
  ['405', [namedStation('Ojala-Tuomela', [['PM₂.₅', 4.7], ['PM₁₀', 9]])]],
  ['564', [
    station({ en: 'City centre 2', fi: 'Keskusta 2', sv: 'Centrum 2' }, [['PM₁₀', 12.1], ['NO₂', 14.2]]),
    namedStation('Nokela', [['PM₂.₅', 4.4]]),
    namedStation('Pyykösjärvi', [['PM₁₀', 9.2], ['NO₂', 7.8]]),
  ]],
  ['609', [namedStation('Paanakedonkatu', [['PM₂.₅', 6.3], ['PM₁₀', 13.9], ['NO₂', 8.6]])]],
  ['837', [
    namedStation('Pirkankatu', [['PM₂.₅', 4.3], ['PM₁₀', 9.7], ['NO₂', 12.5]]),
    namedStation('Kaleva', [['PM₂.₅', 4.2], ['PM₁₀', 8.1], ['NO₂', 6.7]]),
  ]],
  ['905', [namedStation('Vaasanpuistikko', [['PM₁₀', 10.3], ['NO₂', 10.8]])]],
]);

export function municipalAirQuality(municipalityCode: string): AirQualityProfile | undefined {
  const localStations = annualStations.get(municipalityCode);
  if (localStations) return { year: 2025, provider: 'turku', sourceUrl: annualReport, stations: localStations };
  const fmiStations = fmiAnnualStations.get(municipalityCode);
  return fmiStations && { year: 2024, provider: 'fmi', sourceUrl: fmiAnnualReports, stations: fmiStations };
}

export function fmiAirQualityPage(locale: Locale): string {
  return {
    en: 'https://en.ilmatieteenlaitos.fi/air-quality',
    fi: 'https://www.ilmatieteenlaitos.fi/ilmanlaatu',
    sv: 'https://sv.ilmatieteenlaitos.fi/luftkvalitet',
  }[locale];
}

export const airQualityCopy = {
  en: {
    heading: 'Air quality',
    municipalScope: 'Selected measurements at monitoring stations in this municipality. Concentrations describe the station locations.',
    postalScope: 'Selected measurements at monitoring stations in the municipality. Concentrations describe the station locations. Postal-area averages are unavailable.',
    unavailable: 'No station measurements are included for this municipality.',
    source: 'City of Turku annual air quality report',
    fmiAnnualSource: 'Finnish Meteorological Institute annual air quality statistics',
    annual: 'Annual mean',
    reference: 'Current air quality from FMI',
  },
  fi: {
    heading: 'Ilmanlaatu',
    municipalScope: 'Valikoituja mittaustuloksia kunnan ilmanlaatuasemilta. Pitoisuudet kuvaavat mittauspaikkoja.',
    postalScope: 'Valikoituja mittaustuloksia kunnan ilmanlaatuasemilta. Pitoisuudet kuvaavat mittauspaikkoja. Postinumeroalueen keskiarvoja ei ole saatavilla.',
    unavailable: 'Tämän kunnan asemamittauksia ei ole mukana aineistossa.',
    source: 'Turun kaupungin ilmanlaadun vuosiraportti',
    fmiAnnualSource: 'Ilmatieteen laitoksen ilmanlaadun vuositilastot',
    annual: 'Vuosikeskiarvo',
    reference: 'Ajankohtainen ilmanlaatu Ilmatieteen laitokselta',
  },
  sv: {
    heading: 'Luftkvalitet',
    municipalScope: 'Ett urval av mätresultat från kommunens mätstationer. Halterna gäller själva mätplatserna.',
    postalScope: 'Ett urval av mätresultat från kommunens mätstationer. Halterna gäller själva mätplatserna. Genomsnitt för postnummerområdet saknas.',
    unavailable: 'Inga mätresultat från stationer i kommunen ingår i materialet.',
    source: 'Åbo stads årsrapport om luftkvalitet',
    fmiAnnualSource: 'Meteorologiska institutets årsstatistik över luftkvaliteten',
    annual: 'Årsmedelvärde',
    reference: 'Aktuell luftkvalitet från Meteorologiska institutet',
  },
} as const;
