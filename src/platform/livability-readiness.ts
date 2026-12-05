import type { Locale } from '../contracts.ts';
import type { LoadedPlatformDataset } from './data.ts';
import { qualityIndex, qualityIndexMetrics } from './engine.ts';

type Resolution = 'h3_r8' | 'h3_r9';

const copy = {
  en: {
    title: 'Livability data and scoring', release: 'Release', fixture: 'Synthetic demonstration',
    development: 'Development release', published: 'Published release', unavailable: 'Unavailable',
    municipalities: 'Municipalities in this release', resolution: 'Grid resolution', cells: 'Grid cells in this view',
    available: 'Measures with values', missing: 'Measures without values', ineligible: 'Outside this data tier',
    select: 'Choose a municipality to inspect its data coverage.', preview: 'Explore measured Livability layers',
    outside: 'This municipality is outside the release footprint.',
    pending: 'Coverage counts will appear when data for this view are available.',
    empty: 'This view has no grid data.', gridOnly: 'This view contains grid boundaries with no measure values.', methods: 'How scoring works',
    noWeights: 'A combined score needs calibrated, weighted inputs. This view has no active scoring inputs.',
    noScores: 'No grid cell in this view meets the default score requirements.',
    scored: 'Grid cells meeting the default score requirements',
    rule: 'A grid cell qualifies when measures with valid 0–100 scores account for at least 50% of its configured positive weight. Its score is the weighted mean of those available scores. Context measures and measures outside the data tier carry no weight.',
    denominator: 'Coverage counts refer to grid cells in this view. A recorded zero counts as a value.',
    beta: 'The beta index describes mapped walking networks and scheduled transit access.',
    betaRule: 'The default score gives 50% to walking-network density and 25% to each scheduled transit window (07:00–09:00 and 19:00–23:00 on November 24, 2026). All three values are required, even when adjusting priorities. Compare scores at the same grid resolution.',
  },
  fi: {
    title: 'Asuttavuuden aineisto ja pisteytys', release: 'Julkaisu', fixture: 'Synteettinen esimerkki',
    development: 'Kehitysversio', published: 'Julkaistu aineisto', unavailable: 'Ei saatavilla',
    municipalities: 'Julkaisun kattamat kunnat', resolution: 'Ruudukon tarkkuus', cells: 'Näkymän ruudut',
    available: 'Mittarit, joilla on arvoja', missing: 'Mittarit, joilla ei ole arvoja', ineligible: 'Aineistotason ulkopuoliset mittarit',
    select: 'Valitse kunta, niin näet sen aineiston kattavuuden.', preview: 'Tutki asuttavuuden mittausaineistoja',
    outside: 'Kunta ei kuulu julkaisun kattamaan alueeseen.',
    pending: 'Kattavuusluvut näkyvät, kun näkymän tiedot ovat saatavilla.',
    empty: 'Näkymässä ei ole ruutuaineistoa.', gridOnly: 'Näkymässä on ruutujen rajat ilman mittariarvoja.', methods: 'Pisteytyksen laskenta',
    noWeights: 'Yhteispistemäärä edellyttää kalibroituja, painotettuja mittareita. Tässä näkymässä ei ole pisteytykseen hyväksyttyjä mittareita.',
    noScores: 'Yksikään näkymän ruutu ei täytä oletuspisteytyksen ehtoja.',
    scored: 'Oletuspisteytyksen ehdot täyttävät ruudut',
    rule: 'Ruutu saa pisteet, kun kelvollisten 0–100-pisteiden saaneiden mittarien painot kattavat vähintään 50 % ruudulle asetetuista positiivisista painoista. Tulos on saatavilla olevien pisteiden painotettu keskiarvo. Taustamittarit ja aineistotason ulkopuoliset mittarit eivät vaikuta pisteisiin.',
    denominator: 'Kattavuusluvut koskevat näkymän ruutuja. Tallennettu nolla lasketaan mukaan.',
    beta: 'Beetaindeksi kuvaa kartoitettua kävelyverkkoa ja aikataulun mukaista joukkoliikenteen saavutettavuutta.',
    betaRule: 'Oletuspisteistä 50 % tulee kävelyverkon tiheydestä ja 25 % kummastakin joukkoliikenteen aikaikkunasta (24.11.2026 klo 7–9 ja 19–23). Kaikki kolme arvoa tarvitaan myös painotuksia muutettaessa. Vertaile pisteitä samalla ruudukon tarkkuudella.',
  },
  sv: {
    title: 'Data och poäng för livskvalitet', release: 'Utgåva', fixture: 'Syntetiskt exempel',
    development: 'Utvecklingsversion', published: 'Publicerad utgåva', unavailable: 'Otillgänglig',
    municipalities: 'Kommuner i utgåvan', resolution: 'Rutnätets upplösning', cells: 'Rutor i vyn',
    available: 'Mått med värden', missing: 'Mått utan värden', ineligible: 'Utanför datanivån',
    select: 'Välj en kommun för att se hur väl underlaget täcker den.', preview: 'Utforska kartlager med underlag för livskvalitet',
    outside: 'Kommunen ligger utanför utgåvans täckningsområde.',
    pending: 'Täckningssiffrorna visas när uppgifterna för vyn är tillgängliga.',
    empty: 'Det finns inga rutdata i vyn.', gridOnly: 'Vyn visar rutornas gränser utan mätvärden.', methods: 'Så beräknas poängen',
    noWeights: 'Sammanvägda poäng kräver kalibrerade, viktade mått. Vyn har inga aktiva mått för poängsättning.',
    noScores: 'Ingen ruta i vyn uppfyller kraven för standardpoäng.',
    scored: 'Rutor som uppfyller kraven för standardpoäng',
    rule: 'En ruta får poäng när mått med giltiga poäng på skalan 0–100 täcker minst 50 % av rutans angivna positiva vikt. Poängen är det viktade medelvärdet av de tillgängliga poängen. Bakgrundsmått och mått utanför datanivån saknar vikt.',
    denominator: 'Täckningen gäller rutorna i vyn. Ett registrerat nollvärde räknas som ett värde.',
    beta: 'Betaindexet beskriver det kartlagda gångnätet och tillgången till tidtabellsenlig kollektivtrafik.',
    betaRule: 'I standardpoängen väger gångnätets täthet 50 % och varje tidsfönster för kollektivtrafik 25 % (den 24 november 2026 kl. 07–09 och 19–23). Alla tre värden krävs även om vikterna ändras. Jämför poäng på samma rutnätsupplösning.',
  },
} satisfies Record<Locale, Record<string, string>>;

export function summarizeLivability(platform: LoadedPlatformDataset, municipalityCode: string | null, resolution: Resolution) {
  const coverage = platform.domainCoverage?.livability;
  const release = platform.catalog?.manifest.release_id;
  const releaseRows = platform.features.filter(row => row.domain === 'livability');
  const municipalityCodes = coverage?.municipality_codes ?? [...new Set(releaseRows.map(row => row.municipality_code))];
  const publication = coverage?.publication_state ?? (releaseRows.length ? platform.publication_state : 'unavailable');
  const scope: 'select' | 'outside' | 'pending' | 'local' = !municipalityCode && platform.catalog ? 'select'
    : municipalityCode && !municipalityCodes.includes(municipalityCode) ? 'outside'
    : platform.catalog && (platform.loadedMunicipalityCode !== municipalityCode || platform.loadedResolution !== resolution) ? 'pending'
    : 'local';
  const rows = scope === 'local' ? releaseRows.filter(row =>
    (!municipalityCode || row.municipality_code === municipalityCode)
    && (!row.spatial_resolution?.startsWith('h3_') || row.spatial_resolution === resolution)) : [];
  const metricCounts = new Map<string, number>();
  for (const row of rows) {
    for (const [id, value] of Object.entries(row.metrics)) {
      if (value != null && Number.isFinite(value)) metricCounts.set(id, (metricCounts.get(id) ?? 0) + 1);
    }
  }
  const hasEnrichedRows = rows.some(row => row.tier === 'enriched');
  const measures = rows.length ? platform.metrics.filter(metric => metric.domain === 'livability').map(metric => ({
    metric, count: metricCounts.get(metric.id) ?? 0, eligible: !metric.enriched_only || hasEnrichedRows,
  })) : [];
  const weighted = qualityIndexMetrics(measures.filter(item => item.eligible).map(item => item.metric));
  const coreWeights = weighted.filter(metric => !metric.enriched_only);
  const scored = weighted.length ? rows.filter(row => qualityIndex(row.metrics, row.tier === 'core' ? coreWeights : weighted) !== null).length : 0;
  return {
    release, publication, scope, municipalityCount: municipalityCodes.length, cells: rows.length, scored,
    h3: rows.some(row => row.spatial_resolution === resolution),
    hasDefaultWeights: weighted.length > 0,
    available: measures.filter(item => item.eligible && item.count > 0),
    missing: measures.filter(item => item.eligible && item.count === 0),
    ineligible: measures.filter(item => !item.eligible),
  };
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, value = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
}

export function renderLivabilityReadiness(platform: LoadedPlatformDataset, municipalityCode: string | null, resolution: Resolution, locale: Locale, previewHref?: string): HTMLElement {
  const summary = summarizeLivability(platform, municipalityCode, resolution);
  const beta = platform.catalog?.manifest.livability_index?.version === 'beta-1';
  const text = copy[locale];
  const count = new Intl.NumberFormat(locale);
  const coveragePercent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const panel = node('section', '', 'mp-livability-readiness');
  const releaseRows = node('dl', '', 'mp-profile-rows');
  function row(list: HTMLDListElement, name: string, value: string, detail?: string) {
    const item = node('div');
    const label = node('dt', name);
    if (detail) label.append(node('small', detail));
    item.append(label, node('dd', value));
    list.append(item);
  }
  panel.append(node('h4', text.title, 'mp-profile-subtitle'));
  if (beta) panel.append(node('p', text.beta, 'mp-muted'));
  row(releaseRows, text.release, text[summary.publication], summary.release);
  row(releaseRows, text.municipalities, count.format(summary.municipalityCount));
  if (summary.h3) row(releaseRows, text.resolution, resolution === 'h3_r8' ? 'H3 r8' : 'H3 r9');
  if (summary.cells) row(releaseRows, text.cells, count.format(summary.cells));
  panel.append(releaseRows);
  const preview = previewHref && summary.publication === 'development' && (summary.scope === 'select' || (summary.scope === 'local' && !summary.available.length))
    ? node('a', text.preview, 'mp-button') : undefined;
  if (preview && previewHref) preview.href = previewHref;

  if (summary.scope !== 'local' || !summary.cells) {
    panel.append(node('p', summary.scope === 'local' ? text.empty : text[summary.scope], 'mp-muted'));
    if (preview) panel.append(preview);
    return panel;
  }

  if (!summary.available.length) panel.append(node('p', text.gridOnly, 'mp-muted'));
  if (summary.scored) {
    const scoreRows = node('dl', '', 'mp-profile-rows');
    row(scoreRows, text.scored, `${count.format(summary.scored)} · ${coveragePercent.format(summary.scored / summary.cells)}`);
    panel.append(scoreRows);
  } else panel.append(node('p', summary.hasDefaultWeights ? text.noScores : text.noWeights, 'mp-muted'));
  if (preview) panel.append(preview);

  for (const group of ['available', 'missing', 'ineligible'] as const) {
    const items = summary[group];
    if (!items.length) continue;
    const section = node('details', '', 'mp-profile-section');
    section.append(node('summary', `${text[group]} · ${count.format(items.length)}`));
    const list = node('dl', '', 'mp-profile-rows');
    for (const { metric, count: cells } of items) {
      const detail = [metric.source.name, metric.vintage].filter(Boolean).join(' · ');
      const ratio = cells / summary.cells;
      const coverage = ratio < 0.001 ? `<${coveragePercent.format(0.001)}` : coveragePercent.format(ratio);
      row(list, metric.labels[locale], group === 'available' ? `${count.format(cells)} · ${coverage}` : '—', detail);
    }
    if (group === 'available') section.append(node('p', text.denominator, 'mp-muted'));
    section.append(list);
    panel.append(section);
  }
  const methods = node('details', '', 'mp-profile-section');
  methods.append(node('summary', text.methods), node('p', beta ? text.betaRule : text.rule, 'mp-muted'));
  panel.append(methods);
  return panel;
}
