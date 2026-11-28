import unittest

from pipeline.nature_access_discovery import (
    access_text,
    address_key,
    identify_role,
    inspect_page,
    point_coordinates,
)


class NatureAccessDiscoveryTests(unittest.TestCase):
    def test_named_board_is_not_implicitly_a_trail_start(self):
        self.assertIsNone(identify_role('information-board', {'fi': 'Luontopolku Kontionjäljen infotaulu'}, {}))
        self.assertIsNone(identify_role('information-board', {'fi': 'Luontopolku'}, {'en': 'The trail starts 500 m away.'}))
        self.assertEqual(
            identify_role('information-board', {'fi': 'Saaren luontopolun lähtöpiste'}, {}),
            'described_trail_start',
        )
        self.assertEqual(
            identify_role('information-board', {'fi': 'Saaren luontopolun infotaulu'},
                          {'fi': 'Opastaulu on luontopolun alussa.'}),
            'described_trail_start',
        )

    def test_watercraft_points_never_describe_land_access(self):
        self.assertEqual(identify_role('landing-spot', {'fi': 'Ranta'}, {}), 'watercraft_landing')
        self.assertEqual(access_text('Pysäköintitilaa ja laituri.'), 'unreported')

    def test_explicit_source_access_and_restriction_remain_distinct(self):
        self.assertEqual(access_text('Kaikille avoin kalastuspaikka'), 'public_text')
        self.assertEqual(access_text('Private pier. Other areas open to the public.'), 'restricted_text')
        self.assertEqual(access_text('No winter maintenance.'), 'unreported')

    def test_only_valid_point_geometry_is_eligible(self):
        self.assertEqual(point_coordinates({'type': 'Point', 'coordinates': [25, 60]}), [25, 60])
        self.assertIsNone(point_coordinates({'type': 'LineString', 'coordinates': [[25, 60], [25.1, 60]]}))
        self.assertIsNone(point_coordinates({'type': 'Point', 'coordinates': [float('nan'), 60]}))
        self.assertIsNone(point_coordinates({'type': 'Point', 'coordinates': [60, 25]}))

    def test_addresses_normalize_dash_but_preserve_number(self):
        self.assertEqual(address_key(' Kunnarlantie  33–39 '), address_key('Kunnarlantie 33-39'))
        self.assertNotEqual(address_key('Vihdintie 63'), address_key('Vihdintie 65'))

    def test_incomplete_or_drifting_pagination_fails_closed(self):
        response = {
            'items': [{'loi-type': 'information-board', 'status': 'active'}],
            'pagination': {'current-page': 1, 'page-size': 100, 'total-pages': 1, 'total-items': 1},
        }
        self.assertEqual(inspect_page(response, 'information-board', 1)[1:], (1, 1))
        with self.assertRaisesRegex(ValueError, 'changed LIPAS pagination'):
            inspect_page(response, 'information-board', 1, 2)
        with self.assertRaisesRegex(ValueError, 'status/type filter'):
            inspect_page(response, 'swimming-pier', 1)
        response['items'].clear()
        with self.assertRaisesRegex(ValueError, 'incomplete'):
            inspect_page(response, 'information-board', 1)
