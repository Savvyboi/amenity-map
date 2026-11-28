import unittest

from pipeline.service_catalog_discovery import establishment_forms, organization_metadata, schema_fields, vipunen_metadata


class ServiceCatalogDiscoveryTests(unittest.TestCase):
    def test_nested_subtype_and_address_do_not_imply_coordinates(self):
        def reference(name):
            return {'$ref': '#/components/schemas/' + name}

        operation = {
            'operationId': 'getSite',
            'responses': {'200': {'content': {'application/json': {'schema': reference('Site')}}}},
        }
        spec = {
            'info': {},
            'paths': {p: {'get': operation} for p in ('/api/{oid}', '/api/hierarkia/hae')},
            'components': {'schemas': {
                'Site': {'properties': {
                    'status': {}, 'lakkautusPvm': {}, 'kayntiosoite': reference('Address'),
                    'establishment': reference('Establishment'),
                }},
                'Address': {'properties': {'postitoimipaikka': {}, 'katuosoite': {}}},
                'Establishment': {'properties': {'toimintamuoto': {}, 'parent': reference('Site')}},
            }},
        }
        audit = organization_metadata(spec)
        result = audit['paths']['/api/{oid}']
        self.assertIsNone(audit['documented_data_license'])
        self.assertTrue(result['response_operating_status'])
        self.assertTrue(result['response_visiting_address'])
        self.assertTrue(result['response_establishment_subtype'])
        self.assertEqual(result['response_location_fields'], [])
        spec['components']['schemas']['Address']['properties']['coordinates'] = {}
        self.assertEqual(organization_metadata(spec)['paths']['/api/{oid}']['response_location_fields'],
                         ['coordinates'])

    def test_fields_discover_compositions_and_arrays(self):
        definition = {'allOf': [{'items': {'oneOf': [
            {'properties': {'longitude': {}}}, {'properties': {'latitude': {}}},
        ]}}]}
        self.assertEqual(schema_fields({'components': {'schemas': {}}}, definition), ['latitude', 'longitude'])

    def test_vipunen_generic_resource_keeps_provider_specific_scope(self):
        result = vipunen_metadata(
            {'info': {}}, ['toimipisteet', 'fake_varhaiskasvatus_resource'],
            [{'name': 'yliopisto'}, {'name': 'ammattikorkeakoulu'}, {'name': 'postitoimipaikka'}],
        )
        self.assertEqual(result['generic_sites_scope'], 'higher education establishment statistics')
        self.assertEqual(result['generic_sites_coordinate_fields'], [])
        self.assertEqual(result['resources_matching_daycare_terms'], ['fake_varhaiskasvatus_resource'])
        with self.assertRaises(ValueError):
            vipunen_metadata({'info': {}}, ['toimipisteet', 'toimipisteet'], [])

    def test_public_classification_distinguishes_daycare_from_family_care(self):
        codebook = [{'name': 'vardatoimintamuoto', 'codes': [
            {'code_value': 'TM01', 'name': 'Päiväkoti', 'active': True},
            {'code_value': 'TM02', 'name': 'Perhepäivähoito', 'active': True},
            {'code_value': 'TM03', 'name': 'Ryhmäperhepäivähoito', 'active': True},
        ]}]
        self.assertEqual(establishment_forms(codebook)['tm01']['name'], 'Päiväkoti')
        self.assertIn('tm02', establishment_forms(codebook))
        codebook[0]['codes'][0]['active'] = False
        with self.assertRaises(ValueError):
            establishment_forms(codebook)


if __name__ == '__main__':
    unittest.main()
