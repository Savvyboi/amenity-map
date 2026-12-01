import snapshotJson from './municipal-profile-data.json' with { type: 'json' };
import type { Metric } from '../atlas-workspace/contracts.ts';

type Statistics = Partial<Record<string, number>>;
type RawProfile = {
  statistics: (number | null)[];
  history: (number | null)[][];
  vital: (number | null)[];
  landAreaKm2: number | null;
  crime?: (number | null)[];
  housingPrices?: (number | null)[][];
  rent?: (number | null)[];
};

export type MunicipalProfile = {
  year: number;
  statistics: Statistics;
  history: { year: number; statistics: Statistics }[];
  crime?: { year: number; count: number }[];
  housingPrices?: { year: number; eurPerM2: number; transactions?: number }[];
  rent?: { period: string; eurPerM2: number; observations: number };
  vital: { year: number; population?: number; netMigration?: number };
  land?: { year: number; areaKm2: number; residentsPerKm2?: number };
};

export const municipalProfileSources = {
  paavo: 'https://pxdata.stat.fi/PxWeb/pxweb/en/Postinumeroalueittainen_avoin_tieto/Postinumeroalueittainen_avoin_tieto__2026/12f8_ja2026.px/',
  crime: 'https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__rpk/statfin_rpk_pxt_13ex.px/',
  housingPrices: 'https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__ashi/statfin_ashi_pxt_13mx.px/',
  rent: 'https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__asvu/statfin_asvu_pxt_15fa.px/',
  vital: 'https://pxdata.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__muutl/statfin_muutl_pxt_11ae.px/',
  land: 'https://pxdata.stat.fi/PxWeb/pxweb/en/Kuntien_avainluvut/Kuntien_avainluvut__2026/142h_al2026.px/',
} as const;

const profiles: Record<string, RawProfile> = snapshotJson.profiles;
export type MunicipalProfileField = Pick<Metric, 'source_field' | 'category' | 'labels' | 'unit' | 'statistical_year'>;
// The generator takes these fields directly from the pinned Atlas codebook.
export const municipalProfileFields = snapshotJson.fields as MunicipalProfileField[];
const municipalStatisticCodes = municipalProfileFields.map(field => field.source_field);

function statistics(fields: string[], values: (number | null)[]): Statistics {
  const result: Statistics = {};
  fields.forEach((field, index) => {
    const value = values[index];
    if (value != null) result[field] = value;
  });
  return result;
}

export function getMunicipalProfile(code: string): MunicipalProfile | undefined {
  if (!Object.hasOwn(profiles, code)) return undefined;
  const raw = profiles[code];
  const [population, netMigration] = raw.vital;
  const [eurPerM2, observations] = raw.rent ?? [];
  const areaKm2 = raw.landAreaKm2;
  return {
    year: snapshotJson.year,
    statistics: statistics(municipalStatisticCodes, raw.statistics),
    history: raw.history.map((values, index) => ({
      year: snapshotJson.historyYears[index],
      statistics: statistics(snapshotJson.historyFields, values),
    })),
    crime: raw.crime?.flatMap((count, index) => count == null ? [] : [{
      year: snapshotJson.crimeYears[index], count,
    }]),
    housingPrices: raw.housingPrices?.flatMap(([price, transactions], index) => price == null ? [] : [{
      year: snapshotJson.housingPriceYears[index], eurPerM2: price, transactions: transactions ?? undefined,
    }]),
    rent: eurPerM2 == null || observations == null ? undefined : {
      period: snapshotJson.rentPeriod, eurPerM2, observations,
    },
    vital: {
      year: snapshotJson.vitalYear,
      population: population ?? undefined,
      netMigration: netMigration ?? undefined,
    },
    land: areaKm2 != null && areaKm2 > 0 ? {
      year: snapshotJson.landAreaYear,
      areaKm2,
      residentsPerKm2: population == null ? undefined : population / areaKm2,
    } : undefined,
  };
}
