import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from pipeline.osm_geo import PROJECT
from pipeline.service_enrichment.amenity_sources import lipas_candidates
from pipeline.service_enrichment.walking_audit import entrance_offsets


class SourceAuditTests(unittest.TestCase):
    def test_real_entrance_y_n_schema_and_unknowns_remain_unknown(self):
        x,y=PROJECT.transform(24.9384,60.1699)
        records=[{'id':1,'unit_id':10,'is_main_entrance':'Y','longitude':'24.9384','latitude':'60.1699'},
                 {'id':2,'unit_id':11,'is_main_entrance':'N','longitude':'24.9384','latitude':'60.1699'},
                 {'id':3,'unit_id':12,'longitude':'24.9384','latitude':'60.1699'}]
        units=[{'id':str(i),'source_id':'metro_services','source_item_id':str(i),'xy':[x+20,y],
                'municipality_code':'091','categories':['daycare']} for i in (10,11,12)]
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'entrances.json';path.write_text(json.dumps(records))
            counts,found=entrance_offsets(units,path)
        self.assertEqual(counts['daycare'],{'over_10_to_30m':1,'no_reported_main_entrance':2})
        self.assertEqual(found['10']['offset_m'],20)
        self.assertNotIn('11',found)
        self.assertNotIn('12',found)

    def test_lipas_missing_free_use_is_withheld_without_crashing(self):
        row={'type':{'type-code':1130},'owner':'city'}
        with patch('pipeline.service_enrichment.amenity_sources.lipas_load',return_value=([row],{})):
            candidates,evidence=lipas_candidates([{'slug':'helsinki','kunta':'091'}])
        self.assertEqual(candidates,[])
        self.assertEqual(evidence['eligibility_exclusions'],{'free_use_not_explicit':1})


if __name__ == '__main__':
    unittest.main()
