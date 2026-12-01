"""Build the atlas election snapshot from the official StatFin PxWeb API."""

import argparse
from itertools import product
import json
from pathlib import Path
import re

from .common import request_json


API_ROOT = 'https://statfin.stat.fi/PxWeb/api/v1/en/StatFin/'
TABLE_ROOT = 'https://statfin.stat.fi/PxWeb/pxweb/en/StatFin/StatFin__'
LICENCE = 'https://stat.fi/en/about-us/get-to-know-statistics-finland/legislation/terms-of-use'
ALAND_API_ROOT = 'https://pxweb.asub.ax/PXWeb/api/v1/{lang}/Statistik/VA/'
ALAND_TABLE_ROOT = 'https://pxweb.asub.ax/PXWeb/pxweb/en/Statistik/Statistik__VA/'
ALAND_PARLIAMENTARY_REPORT = 'https://www.asub.ax/sites/default/files/media/document/RD-val%202023.pdf'
ALAND_PARLIAMENTARY_LISTS = (
    ('ALAND_HI', 'Hållbart Initiativ', range(2, 6), 494),
    ('ALAND_FOR', 'För Åland', range(6, 9), 11452),
    ('ALAND_OB', 'Obunden Samling', range(9, 13), 514),
    ('ALAND_VJ', 'Välfärd och jämlikhet', range(13, 17), 923),
)
HISTORICAL_MUNICIPALITIES = {
    '588': {
        'names': {'fi': 'Pertunmaa', 'sv': 'Pertunmaa', 'en': 'Pertunmaa'},
        'successorCode': '507',
        'sourceUrl': 'https://stat.fi/en/luokitukset/kunta/kunta_1_20250101',
    },
}
EDITIONS = (
    ('parliamentary', '2023-04-02', 'evaa', '13sw', 'evaa_aanet', '13sv', 'evaa_aanpros', 309),
    ('municipal', '2025-04-13', 'kvaa', '14z7', 'kvaa-aanet_yht', '14z6', 'kvaa-aan_pros', 292),
    ('regional', '2025-04-13', 'alvaa', '14y4', 'alvaa-aanet_yht', '14y3', 'alvaa-aan_pros', 291),
)
PARTIES = {
    'KOK': ('Kansallinen Kokoomus', 'Samlingspartiet', 'National Coalition Party'),
    'PS': ('Perussuomalaiset', 'Sannfinländarna', 'Finns Party'),
    'SDP': ('Suomen Sosialidemokraattinen Puolue', 'Finlands Socialdemokratiska Parti', 'Social Democratic Party of Finland'),
    'KESK': ('Suomen Keskusta', 'Centern i Finland', 'Centre Party of Finland'),
    'VIHR': ('Vihreä liitto', 'Gröna förbundet', 'Green League'),
    'VAS': ('Vasemmistoliitto', 'Vänsterförbundet', 'Left Alliance'),
    'RKP': ('Suomen ruotsalainen kansanpuolue', 'Svenska folkpartiet i Finland', 'Swedish People’s Party of Finland'),
    'KD': ('Suomen Kristillisdemokraatit', 'Kristdemokraterna i Finland', 'Christian Democrats in Finland'),
    'LIIKE': ('Liike Nyt', 'Rörelse Nu', 'Movement Now'),
    'SKP': ('Suomen Kommunistinen Puolue', 'Finlands Kommunistiska Parti', 'Communist Party of Finland'),
    'LIBE': ('Liberaalipuolue', 'Liberalpartiet', 'Liberal Party'),
    'PIR': ('Piraattipuolue', 'Piratpartiet', 'Pirate Party of Finland'),
    'EOP': ('Eläinoikeuspuolue', 'Djurrättspartiet', 'Animal Justice Party of Finland'),
    'FP': ('Feministinen puolue', 'Feministiska partiet', 'Feminist Party'),
    'KaL': ('Kansalaisliitto', 'Medborgarförbundet', 'Civic Alliance'),
    'KL': ('Korjausliike', 'Korrigeringsrörelsen', 'Finnish Reform Movement'),
    'SKE': ('Suomen Kansa Ensin', 'Finska Folket Först', 'Finnish Nation First'),
    'AP': ('Avoin Puolue', 'Öppna partiet', 'Open Party'),
    'KRIP': ('Kristallipuolue', 'Kristallpartiet', 'Crystal Party'),
    'VKK': ('Valta kuuluu kansalle', 'Makten tillhör folket', 'Power Belongs to the People'),
    'VL': ('Vapauden liitto', 'Frihetsförbundet', 'Freedom Alliance'),
    'SML': ('Sinimusta Liike', 'Blåsvarta rörelsen', 'Blue-and-Black Movement'),
    'OTHER_PARTY': ('Muu puolue', 'Annat parti', 'Other party'),
    'OTHERS': ('Muut', 'Övriga', 'Others'),
    'ASSOCIATIONS': ('Valitsijayhdistykset', 'Valmansföreningar', 'Constituency associations'),
}


def query_data(url, selections, region, party=None):
    result = request_json(url, {
        'query': [{'code': code, 'selection': {'filter': 'item', 'values': values}}
                  for code, values in selections.items()],
        'response': {'format': 'json-stat2'},
    })
    axes = {code: result['dimension'][code]['category'] for code in result['id']}
    axis_keys = [sorted(axes[code]['index'], key=axes[code]['index'].get) for code in result['id']]
    region_index = result['id'].index(region)
    party_index = result['id'].index(party) if party else None
    rows = {}
    for keys, value in zip(product(*axis_keys), result['value'], strict=True):
        source_region = keys[region_index]
        if party is None:
            rows[source_region] = value
        else:
            rows.setdefault(source_region, {})[keys[party_index]] = value
    return rows, axes[party]['label'] if party else None


def statfin_data(group, table, year, measure):
    url = f'{API_ROOT}{group}/{table}.px'
    variables = request_json(url)['variables']
    selections = {}
    region = party = None
    for variable in variables:
        code, values = variable['code'], variable['values']
        if code == 'timeperiod_y':
            chosen = [str(year)]
        elif code == 'contentscode':
            chosen = [measure]
        elif code.startswith('sukupuoli_'):
            chosen = ['SSS']
        elif code.startswith('puolue_'):
            party, chosen = code, values
        elif code.startswith('kunta_'):
            region = code
            chosen = [key for key, label in zip(values, variable['valueTexts'], strict=True)
                      if key == 'SSS' or re.fullmatch(r'[0-9]{6}', key)
                      and re.match(rf'(?:KU)?{key[-3:]}\s', label)]
        else:
            raise ValueError(f'Unexpected StatFin dimension in {table}: {code}')
        if not set(chosen) <= set(values):
            raise ValueError(f'StatFin table {table} is missing requested values for {code}')
        selections[code] = chosen

    return query_data(url, selections, region, party)


def party_definition(label):
    aliases = {'Pirate Pty': 'PIR', 'Pirate Pty.': 'PIR', 'Other party': 'OTHER_PARTY',
               'Others': 'OTHERS', 'Constituency associations': 'ASSOCIATIONS'}
    party_id = aliases.get(label, re.split(r'[, ]', label, maxsplit=1)[0])
    names = dict(zip(('fi', 'sv', 'en'), PARTIES.get(party_id, (label,) * 3), strict=True))
    return {'id': party_id, 'name': names['en'], 'names': names}


def compare_rows(vote_rows, turnout_rows, expected, region_total, party_total):
    totals = vote_rows.pop(region_total)
    party_keys = [key for key, total in totals.items() if key != party_total and total]
    municipalities = {}
    for region, counts in vote_rows.items():
        valid_votes = counts[party_total]
        if valid_votes is None:
            continue
        code = region[-3:]
        if code in municipalities:
            raise ValueError(f'Duplicate municipality {code}')
        votes = [[index, counts[key]] for index, key in enumerate(party_keys) if counts[key]]
        if sum(count for _, count in votes) != valid_votes:
            raise ValueError(f'Party votes disagree with valid vote total in municipality {region}')
        votes.sort(key=lambda vote: (-vote[1], vote[0]))
        rows = {'validVotes': valid_votes, 'votes': votes}
        turnout = turnout_rows[region]
        if turnout is not None:
            if not 0 <= turnout <= 100:
                raise ValueError(f'Invalid turnout in municipality {region}')
            rows['turnout'] = turnout
        municipalities[code] = rows

    if not (len(municipalities) == expected
            and sum(row['validVotes'] for row in municipalities.values()) == totals[party_total]):
        raise ValueError(f'Incomplete election coverage: {len(municipalities)} municipalities, '
                         f'{sum(row["validVotes"] for row in municipalities.values())} of {totals[party_total]} votes')
    if any(sum(count for row in municipalities.values() for index, count in row['votes'] if index == position)
           != totals[key] for position, key in enumerate(party_keys)):
        raise ValueError('Municipality party totals disagree with election totals')
    return dict(sorted(municipalities.items())), party_keys


def build_edition(edition):
    election_id, date, group, vote_table, vote_measure, turnout_table, turnout_measure, expected = edition
    year = int(date[:4])
    vote_rows, labels = statfin_data(group, vote_table, year, vote_measure)
    turnout_rows, _ = statfin_data(group, turnout_table, year, turnout_measure)
    municipalities, party_keys = compare_rows(vote_rows, turnout_rows, expected, 'SSS', 'SSS')
    parties = [party_definition(labels[key]) for key in party_keys]
    if len({party['id'] for party in parties}) != len(parties):
        raise ValueError(f'Ambiguous party labels in {vote_table}')

    result = {'id': election_id, 'year': year, 'date': date,
              'sourceUrl': f'{TABLE_ROOT}{group}/{vote_table}.px/',
              'turnoutSourceUrl': f'{TABLE_ROOT}{group}/{turnout_table}.px/',
              'parties': parties, 'municipalities': municipalities}
    if election_id == 'parliamentary':
        add_aland_parliamentary_lists(result)
    return result


def add_aland_parliamentary_lists(edition):
    # List membership and confirmed district totals are published in ÅSUB tables 5 and 6.
    url = f'{API_ROOT}evaa/13ti.px'
    axes = {axis['code']: axis['values'] for axis in request_json(url)['variables']}
    region_axis = 'Alue/Äänestysalue'
    candidate_axis = 'vaaliehdokas_18_20230303'
    candidates = [f'059900{number:02d}' for _, _, numbers, _ in ALAND_PARLIAMENTARY_LISTS for number in numbers]
    if set(candidates) != set(axes[candidate_axis]):
        raise ValueError('Åland parliamentary candidate codes do not match the published lists')
    regions = [region for region in axes[region_axis] if region.startswith('KU')]
    if len(regions) != 16:
        raise ValueError('Incomplete Åland parliamentary coverage')
    counts, _ = query_data(url, {
        'timeperiod_y': ['2023'], region_axis: regions + ['VP05'], candidate_axis: candidates,
        'vaalitiedot_21_20170101': ['SSS'], 'contentscode': ['evaa_aanet'],
    }, region_axis, candidate_axis)
    district = counts.pop('VP05')
    parties = edition['parties']
    others = next(index for index, party in enumerate(parties) if party['id'] == 'OTHERS')
    new_votes = {region: [] for region in regions}
    for list_id, name, numbers, total in ALAND_PARLIAMENTARY_LISTS:
        candidate_ids = [f'059900{number:02d}' for number in numbers]
        party_index = len(parties)
        parties.append({'id': list_id, 'name': name, 'names': dict.fromkeys(('fi', 'sv', 'en'), name)})
        for region, candidate_counts in counts.items():
            votes = sum(candidate_counts[key] or 0 for key in candidate_ids)
            if votes:
                new_votes[region].append([party_index, votes])
        if sum(district[key] or 0 for key in candidate_ids) != total or sum(
            votes for rows in new_votes.values() for index, votes in rows if index == party_index
        ) != total:
            raise ValueError(f'Åland parliamentary candidate sums disagree with published {name} list total')

    for region, replacing in new_votes.items():
        row = edition['municipalities'][region[-3:]]
        if row['votes'] != [[others, row['validVotes']]] or sum(votes for _, votes in replacing) != row['validVotes']:
            raise ValueError(f'Åland parliamentary lists disagree with municipality vote totals in {region}')
        row['votes'] = sorted(replacing, key=lambda vote: (-vote[1], vote[0]))
    edition['supplementalSourceUrl'] = ALAND_PARLIAMENTARY_REPORT


def build_aland_municipal():
    vote_table, turnout_table = 'VA011.px', 'VA013.px'
    vote_api = ALAND_API_ROOT.format(lang='en') + vote_table
    turnout_api = ALAND_API_ROOT.format(lang='en') + turnout_table
    party_axis = 'politisk gruppering'
    metadata = {variable['code']: variable for variable in request_json(vote_api)['variables']}
    codes = metadata['kommun']['values']
    vote_rows, english_labels = query_data(vote_api, {
        'år': ['2023'], 'kommun': codes, 'kandidatens kön': ['0'],
        party_axis: metadata[party_axis]['values'],
    }, 'kommun', party_axis)
    turnout_rows, _ = query_data(turnout_api, {
        'år': ['2023'], 'kommun': codes, 'val': ['Kommunalval, valdeltagande'], 'kön': ['0'],
    }, 'kommun')
    municipality_rows, party_keys = compare_rows(vote_rows, turnout_rows, 16, 'MK21', 'Totalt')
    swedish_metadata = request_json(ALAND_API_ROOT.format(lang='sv') + vote_table)['variables']
    party_meta = next(variable for variable in swedish_metadata if variable['code'] == party_axis)
    swedish_labels = dict(zip(party_meta['values'], party_meta['valueTexts'], strict=True))
    english_labels.update({'Ob': 'Non-aligned Coalition', 'Soc': 'Åland Social Democratic Party'})
    party_ids = {'Övriga': 'ALAND_OTHER', 'Utan politisk gruppering': 'ALAND_UNGROUPED'}
    parties = [{
        'id': party_ids.get(key, key), 'name': english_labels[key],
        'names': {'fi': swedish_labels[key], 'sv': swedish_labels[key], 'en': english_labels[key]},
    } for key in party_keys]
    return {
        'id': 'aland_municipal', 'year': 2023, 'date': '2023-10-15',
        'source': {'name': 'Statistics and Research Åland (ÅSUB)'},
        'sourceUrl': ALAND_TABLE_ROOT + vote_table + '/', 'turnoutSourceUrl': ALAND_TABLE_ROOT + turnout_table + '/',
        'parties': parties, 'municipalities': municipality_rows,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path('src/platform/election-results.json'))
    args = parser.parse_args()
    snapshot = {
        'source': {'name': 'Statistics Finland', 'license': 'CC BY 4.0', 'licenseUrl': LICENCE},
        'historicalMunicipalities': HISTORICAL_MUNICIPALITIES,
        'elections': [*(build_edition(edition) for edition in EDITIONS), build_aland_municipal()],
    }
    snapshot_text = json.dumps(snapshot, ensure_ascii=False, separators=(',', ':'))
    args.output.write_text(snapshot_text + '\n', encoding='utf-8', newline='\n')
    print(f'Wrote {args.output} ({args.output.stat().st_size:,} bytes)')


if __name__ == '__main__':
    main()
