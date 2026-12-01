import type { Locale } from '../contracts.ts';
import type { ElectionId } from './state.ts';

export type ElectionResult = { validVotes: number; turnout?: number; votes: number[][] };
type Source = { name: string; license?: string; licenseUrl?: string };
export type Election = {
  id: ElectionId; year: number; date: string; sourceUrl: string; turnoutSourceUrl?: string; supplementalSourceUrl?: string; source?: Source;
  parties: { id: string; name: string; names?: Record<Locale, string> }[];
  municipalities: Record<string, ElectionResult | undefined>;
};
export type ElectionData = {
  source: Source; elections: Election[];
  historicalMunicipalities?: Record<string, { names: Record<Locale, string>; successorCode: string }>;
};

export const electionCopy = {
  en: { statistics: 'Area statistics', elections: 'Election results', parliamentary: 'Parliamentary election', municipal: 'Municipal elections', regional: 'County elections', aland_municipal: 'Åland municipal elections', election: 'Election', geography: 'Municipality results', turnout: 'Turnout', valid: 'Valid votes', party: 'Party or list', votes: 'Votes', share: 'Share', map: 'Colour municipalities by', noResult: 'No results for this municipality in this election.', helsinki: 'Helsinki does not hold county elections.', aland: 'Åland holds separate municipal elections.', regionalAland: 'Åland does not hold mainland county elections.', choose: 'Choose a municipality to see results.', unavailable: 'Election data could not be loaded.', help: 'Vote shares are calculated from valid votes. Results use the municipality boundaries in effect in the election year.', historical: 'Mäntyharju and Pertunmaa were separate municipalities in this election.', sources: 'Results', turnoutSource: 'Turnout data', mapUnavailable: 'Election map unavailable. Choose a municipality to see the results.', boundarySource: 'Municipality boundaries', legend: 'Municipalities · election-year boundaries', overview: 'Finland overview' },
  fi: { statistics: 'Aluetilastot', elections: 'Vaalitulokset', parliamentary: 'Eduskuntavaalit', municipal: 'Kuntavaalit', regional: 'Aluevaalit', aland_municipal: 'Ahvenanmaan kuntavaalit', election: 'Vaalit', geography: 'Kuntakohtaiset tulokset', turnout: 'Äänestysprosentti', valid: 'Hyväksytyt äänet', party: 'Puolue tai lista', votes: 'Äänet', share: 'Osuus', map: 'Kuntakartan mittari', noResult: 'Kunnasta ei ole tuloksia näissä vaaleissa.', helsinki: 'Helsingissä ei järjestetä aluevaaleja.', aland: 'Ahvenanmaalla järjestetään omat kuntavaalit.', regionalAland: 'Ahvenanmaalla ei järjestetä Manner-Suomen aluevaaleja.', choose: 'Valitse kunta nähdäksesi tulokset.', unavailable: 'Vaalituloksia ei voitu ladata.', help: 'Ääniosuudet on laskettu hyväksytyistä äänistä. Tulokset noudattavat vaalivuoden kuntajakoa.', historical: 'Mäntyharju ja Pertunmaa olivat näissä vaaleissa eri kuntia.', sources: 'Tulokset', turnoutSource: 'Äänestystiedot', mapUnavailable: 'Vaalikartta ei ole saatavilla. Valitse kunta nähdäksesi tulokset.', boundarySource: 'Kuntarajat', legend: 'Kunnat · vaalivuoden kuntajako', overview: 'Koko Suomi' },
  sv: { statistics: 'Områdesstatistik', elections: 'Valresultat', parliamentary: 'Riksdagsval', municipal: 'Kommunalval', regional: 'Välfärdsområdesval', aland_municipal: 'Kommunalval på Åland', election: 'Val', geography: 'Resultat per kommun', turnout: 'Valdeltagande', valid: 'Godkända röster', party: 'Parti eller lista', votes: 'Röster', share: 'Andel', map: 'Mått på kommunkartan', noResult: 'Inga resultat för kommunen i detta val.', helsinki: 'Helsingfors ordnar inga välfärdsområdesval.', aland: 'Åland ordnar egna kommunalval.', regionalAland: 'På Åland ordnas inga välfärdsområdesval.', choose: 'Välj en kommun för att se resultatet.', unavailable: 'Valresultaten kunde inte laddas.', help: 'Röstandelarna baseras på godkända röster. Resultaten följer kommunindelningen under valåret.', historical: 'Mäntyharju och Pertunmaa var separata kommuner i detta val.', sources: 'Resultat', turnoutSource: 'Valdeltagande', mapUnavailable: 'Valkartan kunde inte visas. Välj en kommun för att se resultatet.', boundarySource: 'Kommungränser', legend: 'Kommuner · valårets kommunindelning', overview: 'Hela Finland' },
} as const;

const aland = new Set(['035', '043', '060', '062', '065', '076', '170', '295', '318', '417', '438', '478', '736', '766', '771', '941']);
const alandLists = { en: 'Åland lists', fi: 'Ahvenanmaan listat', sv: 'Ålands listor' };
export const alandOverview = { en: 'Åland overview', fi: 'Koko Ahvenanmaa', sv: 'Hela Åland' };
export const partyName = (party: Election['parties'][number], locale: Locale) => party.names?.[locale] ?? party.name;
export const electionPercent = (locale: Locale, value: number) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(value / 100);

export function electionValue(election: Election, code: string, measure: string): number | null {
  const result = election.municipalities[code];
  if (measure === 'turnout') return result?.turnout ?? null;
  if (!result?.validVotes) return null;
  const partyIndex = election.parties.findIndex(party => party.id === measure);
  if (partyIndex < 0) return null;
  return (result.votes.find(([index]) => index === partyIndex)?.[1] ?? 0) / result.validVotes * 100;
}

export function electionProfile(election: Election, source: Source, code: string | null, municipalityName: string, locale: Locale, measure: string) {
  const t = electionCopy[locale], result = code ? election.municipalities[code] : undefined;
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', content = '') => {
    const element = document.createElement(tag); element.className = cls; element.textContent = content; return element;
  };
  const profile = node('div', 'mp-election-profile');
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(election.date));
  profile.append(node('p', 'mp-atlas-kicker', t.geography), node('h3', '', municipalityName || t[election.id]), node('p', 'mp-muted', `${t[election.id]} · ${date}`));
  if (!result) {
    const message = !code ? t.choose : election.id === 'regional' && code === '091' ? t.helsinki
      : aland.has(code) && election.id === 'regional' ? t.regionalAland
      : aland.has(code) && election.id === 'municipal' ? t.aland : t.noResult;
    profile.append(node('p', 'mp-election-empty', message));
  } else {
    const number = new Intl.NumberFormat(locale);
    const figures = node('dl', 'mp-atlas-figures');
    for (const [label, value] of [[t.turnout, result.turnout == null ? '—' : electionPercent(locale, result.turnout)], [t.valid, number.format(result.validVotes)]]) {
      const figure = node('div'); figure.append(node('dt', '', label), node('dd', '', value)); figures.append(figure);
    }
    const table = node('table', 'mp-election-table');
    table.append(node('caption', 'mp-sr', `${t[election.id]} · ${municipalityName}`));
    const header = table.createTHead().insertRow();
    for (const label of [t.party, t.votes, t.share]) { const heading = node('th', '', label); heading.scope = 'col'; header.append(heading); }
    const body = table.createTBody();
    for (const [index, count] of [...result.votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
      const party = election.parties[index], share = result.validVotes ? count / result.validVotes * 100 : 0;
      const row = body.insertRow();
      if (party.id === measure) row.classList.add('mp-election-highlight');
      const label = node('th', '', partyName(party, locale)); label.scope = 'row';
      const bar = node('span', 'mp-election-bar'); bar.style.setProperty('--share', `${share}%`); bar.setAttribute('aria-hidden', 'true');
      label.append(bar);
      row.append(label, node('td', '', number.format(count)), node('td', '', electionPercent(locale, share)));
    }
    profile.append(figures, table);
    if (election.id === 'parliamentary' && (code === '507' || code === '588')) profile.append(node('p', 'mp-muted', t.historical));
  }
  profile.append(node('p', 'mp-muted', t.help));
  const credits = node('p', 'mp-election-sources');
  const link = (title: string, url: string) => { const anchor = node('a', '', title); anchor.href = url; return anchor; };
  credits.append(link(`${source.name} · ${t.sources}`, election.sourceUrl));
  if (election.turnoutSourceUrl) credits.append(link(t.turnoutSource, election.turnoutSourceUrl));
  if (election.supplementalSourceUrl) credits.append(link(`ÅSUB · ${alandLists[locale]}`, election.supplementalSourceUrl));
  if (source.license && source.licenseUrl) credits.append(link(source.license, source.licenseUrl));
  profile.append(credits);
  return profile;
}
