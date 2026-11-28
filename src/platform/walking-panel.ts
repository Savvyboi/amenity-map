import type { Dataset, Detail, Locale } from '../contracts.ts';
import { CATEGORIES } from '../contracts.ts';
import { categoryNames, displayName } from '../locales.ts';
import { ADDRESS_QUERY_MAX, WALKING_SPEEDS, auditWalkingCoverage, sanitiseAddressMatches, scaleWalkingSeconds, walkingPlaces } from './walking.ts';
import type { AddressCoverage, AddressMatch, AddressSearch, WalkingProfile } from './walking.ts';
import './walking.css';

const copy = {
  en: {
    address: 'Street address', example: 'Linnankatu 2, Turku', submit: 'Search addresses', sent: 'Submitting a search sends the address to', searching: 'Searching for addresses…',
    noMatch: 'No matching street address. Try including a house number and city.', failed: 'Address search is unavailable. Try again in a moment.', locating: 'Checking walking coverage…',
    outside: 'This address is outside the published walking coverage.', unsampled: 'This address is inside a published municipality boundary. No walking estimate covers this point.',
    unavailable: 'Walking coverage could not be loaded for this address. Try the match again.', withheld: 'Walking estimates are withheld where the model lacks sufficient coverage.',
    label: 'Walking pace', standard: 'Standard', slower: 'Slower', winter: 'Winter scenario', paceNote: 'Times use the same modelled routes at the chosen pace. The winter scenario uses a slower pace without modelling snow, ice, maintenance or closures.',
    origin: 'Times start at a representative point on the walking network within the analysis grid. The grid represents an area, so a walk from the searched address may take a different time.',
    nearest: 'Nearest mapped place', alternative: 'Alternative', noRoute: 'No mapped place was reachable within the model’s 30-minute cutoff at standard pace.', noData: 'No walking evidence is available for this category.',
    cross: 'Across the municipality boundary', retained: 'Some mapped places may be missing. Check local entrances and opening hours before visiting.',
    audit: 'Municipality coverage audit', auditSummary: 'Published grid fragments', estimates: 'with provisional walking estimates', withheldCount: 'with estimates withheld', publishedBoundary: 'Published analysis boundary available.', missingBoundary: 'Published analysis boundary unavailable.',
    auditScope: 'Counts cover published fragments. Uncoloured areas can have no sampled origin. International routes and ferry-dependent access lack sufficient evidence in this model.',
  },
  fi: {
    address: 'Katuosoite', example: 'Linnankatu 2, Turku', submit: 'Hae osoitteita', sent: 'Haku lähettää osoitteen palveluun', searching: 'Haetaan osoitteita…',
    noMatch: 'Osoitetta ei löytynyt. Kokeile lisätä talonumero ja kunta.', failed: 'Osoitehaku ei ole käytettävissä. Yritä hetken kuluttua uudelleen.', locating: 'Tarkistetaan kävelyaineiston kattavuutta…',
    outside: 'Osoite on julkaistun kävelyaineiston ulkopuolella.', unsampled: 'Osoite on julkaistun kuntarajan sisällä. Tähän pisteeseen ei ole kävelyarviota.',
    unavailable: 'Osoitteen kävelyaineistoa ei voitu ladata. Valitse osoite uudelleen.', withheld: 'Kävelyarvioita ei julkaista, kun mallin aineisto ei kata aluetta riittävästi.',
    label: 'Kävelyvauhti', standard: 'Tavallinen', slower: 'Hitaampi', winter: 'Talviskenaario', paceNote: 'Ajat perustuvat samoihin mallinnettuihin reitteihin valitulla vauhdilla. Talviskenaario käyttää hitaampaa vauhtia, ja lumi, jää, kunnossapito sekä sulut jäävät mallin ulkopuolelle.',
    origin: 'Kävelyajat alkavat ruudun kävelyverkon edustavasta pisteestä. Kävely haetusta osoitteesta voi kestää eri ajan.',
    nearest: 'Lähin kartoitettu kohde', alternative: 'Vaihtoehto', noRoute: 'Tavallisella vauhdilla ei löytynyt kartoitettua kohdetta mallin 30 minuutin rajan sisällä.', noData: 'Palveluluokalle ei ole kävelyaineistoa.',
    cross: 'Kuntarajan toisella puolella', retained: 'Kartoituksesta voi puuttua kohteita. Tarkista sisäänkäynnit ja aukioloajat ennen käyntiä.',
    audit: 'Kunnan aineiston kattavuus', auditSummary: 'Julkaistut ruudunosat', estimates: 'alustavalla kävelyarviolla', withheldCount: 'ilman julkaistua arviota', publishedBoundary: 'Analyysissa käytetty kuntaraja on saatavilla.', missingBoundary: 'Analyysissa käytettyä kuntarajaa ei ole saatavilla.',
    auditScope: 'Luvut kuvaavat julkaistuja ruudunosia. Värittömiltä alueilta voi puuttua kävelyn lähtöpiste. Mallin aineisto ei riitä valtioiden rajat ylittäviin reitteihin eikä lauttayhteyksistä riippuvaan saavutettavuuteen.',
  },
  sv: {
    address: 'Gatuadress', example: 'Slottsgatan 2, Åbo', submit: 'Sök adresser', sent: 'Vid sökning skickas adressen till', searching: 'Söker efter adresser…',
    noMatch: 'Ingen matchande adress. Försök med husnummer och kommun.', failed: 'Adressökningen är inte tillgänglig. Försök igen om en stund.', locating: 'Kontrollerar gångdatats täckning…',
    outside: 'Adressen ligger utanför det publicerade underlaget för gångtider.', unsampled: 'Adressen ligger inom en publicerad kommungräns. En uppskattad gångtid saknas för den här punkten.',
    unavailable: 'Det gick inte att läsa in gångdata för adressen. Välj adressen igen.', withheld: 'Gångtider publiceras endast där modellens täckning är tillräcklig.',
    label: 'Gångtakt', standard: 'Vanlig', slower: 'Långsammare', winter: 'Vinterscenario', paceNote: 'Tiderna gäller samma modellerade rutter vid vald gångtakt. Vinterscenariot använder en långsammare takt. Snö, is, underhåll och avstängningar ingår inte i modellen.',
    origin: 'Tiderna räknas från en representativ punkt på gångnätet inom rutan. En promenad från adressen kan ta en annan tid.',
    nearest: 'Närmaste kartlagda plats', alternative: 'Alternativ', noRoute: 'Ingen kartlagd plats var nåbar inom modellens gräns på 30 minuter i vanlig gångtakt.', noData: 'Gångdata saknas för den här kategorin.',
    cross: 'På andra sidan kommungränsen', retained: 'Vissa platser kan saknas i underlaget. Kontrollera ingångar och öppettider före besöket.',
    audit: 'Kommunens datatäckning', auditSummary: 'Publicerade delar av rutor', estimates: 'med preliminära gångtider', withheldCount: 'utan publicerad uppskattning', publishedBoundary: 'Den kommungräns som används i analysen är tillgänglig.', missingBoundary: 'Den kommungräns som används i analysen saknas.',
    auditScope: 'Antalen gäller publicerade delar av rutor. Områden utan färg kan sakna en startpunkt för gång. Underlaget räcker inte för rutter över nationsgränsen eller tillgänglighet som förutsätter en färja.',
  },
} as const;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

export function mountAddressSearch(provider: AddressSearch, resolve: (address: AddressMatch, signal: AbortSignal) => Promise<AddressCoverage>,
  choose: (address: AddressMatch, coverage: AddressCoverage) => void) {
  const form = element('form', 'mp-address-search');
  const label = element('label', 'mp-label'), title = element('span'), input = element('input', 'mp-input');
  const search = element('button', 'mp-button'), attribution = element('p', 'mp-muted');
  const status = element('p', 'mp-muted'), results = element('div', 'mp-search-results');
  form.setAttribute('role', 'search');
  input.type = 'search'; input.required = true; input.maxLength = ADDRESS_QUERY_MAX;
  input.autocomplete = 'off'; input.dataset.focusKey = 'address-search';
  search.type = 'submit'; search.dataset.focusKey = 'address-submit';
  status.setAttribute('role', 'status'); status.hidden = true;
  label.append(title, input); form.append(label, search, attribution, status, results);
  let locale: Locale = 'en', controller: AbortController | undefined, locating = false;
  let statusKey: keyof typeof copy.en | undefined, selected: AddressMatch | undefined;
  const setStatus = (key?: keyof typeof copy.en) => {
    statusKey = key;
    status.textContent = key ? copy[locale][key] : '';
    status.hidden = !key;
  };
  const cancelPending = () => { controller?.abort(); controller = undefined; locating = false; };
  const startRequest = () => {
    cancelPending();
    controller = new AbortController();
    return controller.signal;
  };
  input.addEventListener('input', () => { cancelPending(); setStatus(); results.replaceChildren(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    const signal = startRequest();
    setStatus('searching'); results.replaceChildren();
    try {
      const matches = sanitiseAddressMatches(await provider.lookup(query, locale, signal));
      if (signal.aborted) return;
      setStatus(matches.length ? undefined : 'noMatch');
      for (const [index, address] of matches.entries()) {
        const button = element('button', 'mp-result', address.label); button.type = 'button';
        button.dataset.focusKey = `address-match-${index}`;
        button.addEventListener('click', async () => {
          const signal = startRequest();
          locating = true;
          setStatus('locating');
          try {
            const coverage = await resolve(address, signal);
            if (signal.aborted) return;
            locating = false;
            selected = address;
            for (const item of results.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button));
            setStatus(coverage.state === 'sampled' || coverage.state === 'withheld' ? undefined : coverage.state);
            choose(address, coverage);
          } catch {
            if (!signal.aborted) { locating = false; setStatus('unavailable'); }
          }
        });
        results.append(button);
      }
    } catch {
      if (!signal.aborted) setStatus('failed');
    }
  });
  return {
    form,
    update(nextLocale: Locale) {
      locale = nextLocale;
      const t = copy[locale];
      form.setAttribute('aria-label', t.submit);
      title.textContent = t.address; input.placeholder = t.example; search.textContent = t.submit;
      attribution.textContent = `${t.sent} `;
      const providerName = element('span', '', provider.provider);
      if (provider.attributionUrl && /^https?:\/\//.test(provider.attributionUrl)) {
        const link = element('a', '', provider.provider); link.href = provider.attributionUrl;
        link.target = '_blank'; link.rel = 'noopener noreferrer'; attribution.append(link);
      } else attribution.append(providerName);
      attribution.append('.');
      setStatus(statusKey);
    },
    clearSelection() {
      if (locating) { cancelPending(); setStatus(); }
      if (!selected) return;
      selected = undefined;
      for (const item of results.querySelectorAll('button')) item.setAttribute('aria-pressed', 'false');
    },
    destroy: cancelPending,
  };
}

export function walkingCoveragePanel(dataset: Dataset | null, municipality: string | null, locale: Locale,
  open: boolean, changeOpen: (open: boolean) => void) {
  const coverage = dataset && municipality ? auditWalkingCoverage(dataset, municipality) : undefined;
  if (!coverage) return;
  const t = copy[locale], format = new Intl.NumberFormat(locale);
  const panel = element('details', 'mp-walk-audit');
  const summary = element('summary', '', t.audit); summary.dataset.focusKey = 'walking-coverage';
  panel.open = open;
  panel.addEventListener('toggle', () => { if (panel.isConnected) changeOpen(panel.open); });
  panel.append(summary,
    element('p', 'mp-evidence', `${t.auditSummary} · ${format.format(coverage.published)}`),
    element('p', 'mp-muted', `${format.format(coverage.provisional)} ${t.estimates} · ${format.format(coverage.withheld)} ${t.withheldCount}`),
    element('p', 'mp-muted', coverage.hasBoundary ? t.publishedBoundary : t.missingBoundary),
    element('p', 'mp-muted', t.auditScope));
  return panel;
}

export function walkingEvidence(detail: Detail, dataset: Dataset, locale: Locale, profile: WalkingProfile,
  changeProfile: (profile: WalkingProfile) => void) {
  const t = copy[locale], format = new Intl.NumberFormat(locale);
  const panel = element('div', 'mp-walk-evidence');
  if (detail.quality === 'limited') {
    panel.append(element('p', 'mp-muted', t.withheld));
    return panel;
  }
  const label = element('label', 'mp-label', t.label), pace = element('select', 'mp-input');
  const categories = element('div');
  pace.dataset.focusKey = 'walking-pace';
  for (const name of Object.keys(WALKING_SPEEDS) as WalkingProfile[]) {
    const option = element('option', '', `${t[name]} · ${format.format(WALKING_SPEEDS[name])} m/min`);
    option.value = name; pace.append(option);
  }
  const showPace = ['fi-walk-year-round-v0.1', 'fi-walk-year-round-v0.2'].some(id => id === dataset.manifest.routing_profile_id);
  pace.value = showPace ? profile : 'standard'; label.append(pace);
  if (showPace) panel.append(label, element('p', 'mp-muted', t.paceNote));
  panel.append(element('p', 'mp-muted', t.origin), categories, element('p', 'mp-muted', t.retained));
  const places = new Map(dataset.places.map(place => [place.id, place]));
  const render = (profile: WalkingProfile) => {
    categories.replaceChildren();
    for (const category of CATEGORIES) {
      const result = detail.categories[category], rows = walkingPlaces(result);
      const section = element('section', 'mp-walk-category');
      section.append(element('h4', '', categoryNames[locale][category]));
      if (rows.length) {
        const list = element('ol', 'mp-walk-places');
        for (const [index, row] of rows.entries()) {
          const item = element('li'), place = places.get(row.place_id);
          const name = place ? displayName(place.names, locale) || row.name : row.name;
          const minutes = format.format(Math.ceil(scaleWalkingSeconds(row.time_s, profile) / 60));
          item.append(element('span', 'mp-muted', `${index === 0 ? t.nearest : t.alternative} · `), element(index === 0 ? 'strong' : 'span', '', `${name} · ${minutes} min`));
          if (place?.municipality_code && place.municipality_code !== detail.municipality_code) item.append(element('span', 'mp-walk-cross mp-muted', t.cross));
          list.append(item);
        }
        section.append(list);
      } else if (result?.nearest_time_s != null) {
        section.append(element('p', 'mp-evidence', `${t.nearest} · ${format.format(Math.ceil(scaleWalkingSeconds(result.nearest_time_s, profile) / 60))} min`));
      } else section.append(element('p', 'mp-muted', result?.status === 'no_place_within_cutoff' ? t.noRoute : t.noData));
      categories.append(section);
    }
  };
  render(showPace ? profile : 'standard');
  pace.addEventListener('change', () => { const next = pace.value as WalkingProfile; changeProfile(next); render(next); });
  return panel;
}
