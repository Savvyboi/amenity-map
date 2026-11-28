import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import os
import io
from types import SimpleNamespace
from shapely import Point, Polygon, box
from shapely.ops import transform
from pipeline.osm_geo import Geometry, PROJECT, walking_graph
from pipeline.model import shortest_paths
from pipeline.land import regional_land
from pipeline.build_regions import cohort_snapshot
from pipeline.build_pilot import group_public_origins, add_library_supplement
from pipeline.export import export_release
from pipeline.osm_geo import places_from_osm
from pipeline.cohort import load_frozen_cohort
from pipeline.acquire_pbf import acquire as acquire_bulk, file_hash
from pipeline.libraries import public_branch_record


class RegionalGeographyTests(unittest.TestCase):
    def test_misclassified_academic_main_libraries_never_fill_the_public_baseline(self):
        policy=json.loads(Path('config/library-eligibility.v1.json').read_text())
        item={'id':86363,'type':'library','branch_type':'main_library','name':{'fi':'Yliopistokirjasto'},'address':{'coordinates':{'lon':25.7,'lat':66.5},'city':{'fi':'Rovaniemi'}}}
        self.assertEqual(public_branch_record(item,{'Rovaniemi':'698'},policy),(None,'academic_library'))
        item={**item,'id':1,'name':{'fi':'Public branch'}}
        self.assertEqual(public_branch_record(item,{'Rovaniemi':'698'},policy)[0]['municipality_code'],'698')
        item={**item,'branch_type':'university'}
        self.assertEqual(public_branch_record(item,{},policy),(None,'non_baseline_branch_type'))

    def test_full_cell_library_halo_includes_a_destination_beyond_the_old_pilot_buffer(self):
        x,y=PROJECT.transform(25,66)
        from pipeline.osm_geo import GEOGRAPHIC
        target=box(x-100,y-100,x+100,y+100)
        libraries={'records':[{'id':'kirjastot:halo','names':{'fi':'Library'},'coordinates':list(GEOGRAPHIC.transform(x+2850,y))}]}
        self.assertEqual(add_library_supplement([],libraries,target),0)
        self.assertEqual(add_library_supplement([],libraries,target,halo_m=3600),1)

    def test_edition_lock_rejects_a_modified_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'cohort.json'; path.write_text('{}')
            lock=Path(tmp)/'lock.json'; lock.write_text(json.dumps({'snapshot':str(path),'sha256':file_hash(path)}))
            path.write_text('{"unexpected":"change"}')
            with self.assertRaisesRegex(ValueError,'checksum'): load_frozen_cohort(lock)

    def test_complete_partial_download_resumes_validation_without_a_range_at_eof(self):
        with tempfile.TemporaryDirectory() as tmp:
            previous=os.getcwd()
            try:
                os.chdir(tmp)
                root=Path('data/raw/bulk/land'); root.mkdir(parents=True)
                payload=b'retained complete download'
                (root/'download.part').write_bytes(payload)
                url='https://test.invalid/land.zip'
                (root/'acquisition.json').write_text(json.dumps({'state':'incomplete','url':url,'validator':'"same"'}))
                class Response(io.BytesIO):
                    headers={'Content-Length':str(len(payload)),'ETag':'"same"'}
                def fetch(request,**kwargs):
                    self.assertEqual(request.get_method(),'HEAD')
                    return Response(b'')
                with patch('pipeline.acquire_pbf.urllib.request.urlopen',side_effect=fetch), patch('pipeline.acquire_pbf.shutil.disk_usage',return_value=SimpleNamespace(free=10_000_000_000)):
                    path,source=acquire_bulk('land',url)
                self.assertEqual(source['state'],'complete')
                self.assertEqual(path.read_bytes(),payload)
            finally: os.chdir(previous)

    def test_shared_grid_cell_uses_the_same_origins_on_both_sides_of_a_municipal_border(self):
        xy = {1:(50,50),2:(200,50),3:(50,200),4:(200,200)}
        graph = {n:[] for n in xy}
        land = box(-500,-500,500,500)
        left = group_public_origins(graph,xy,box(0,0,125,250),land,250,True)
        right = group_public_origins(graph,xy,box(125,0,250,250),land,250,True)
        self.assertEqual(left[(0,0)],[1,2,3,4])
        self.assertEqual(left[(0,0)],right[(0,0)])

    def test_name_index_retains_distinct_places_and_merges_outline_duplicates(self):
        coordinates = [(25,66),(25.001,66),(25.001,66.001),(25,66.001),(25.0005,66.0005),(25.01,66.01)]
        raw = {'elements':[{'type':'node','id':i+1,'lon':x,'lat':y,**({'tags':{'shop':'supermarket','name':'Shop'}} if i>=4 else {})} for i,(x,y) in enumerate(coordinates)] +
               [{'type':'way','id':1,'nodes':[1,2,3,4,1],'tags':{'shop':'supermarket','name':'Shop'}}]}
        places = places_from_osm(Geometry(raw))
        self.assertEqual(len(places),2)
        self.assertEqual(sorted(len(p['source_refs']) for p in places),[1,2])

    def test_long_directed_rural_segments_receive_samples_without_new_crossing_junctions(self):
        raw = {'elements':[
            {'type':'node','id':1,'lon':25,'lat':66}, {'type':'node','id':2,'lon':25.03,'lat':66},
            {'type':'node','id':3,'lon':25.015,'lat':65.99}, {'type':'node','id':4,'lon':25.015,'lat':66.01},
            {'type':'way','id':1,'nodes':[1,2],'tags':{'highway':'path','oneway:foot':'yes'}},
            {'type':'way','id':2,'nodes':[3,4],'tags':{'highway':'path','bridge':'yes'}}]}
        plain = Geometry(raw)
        plain_graph = walking_graph(plain)[0]
        sampled = Geometry(raw)
        graph = walking_graph(sampled, sample_spacing_m=100)[0]
        self.assertGreater(len(graph), len(plain_graph))
        self.assertAlmostEqual(shortest_paths(graph, 1, 1800)[2], shortest_paths(plain_graph, 1, 1800)[2])
        self.assertNotIn(1, shortest_paths(graph, 2, 1800))
        self.assertNotIn(3, shortest_paths(graph, 1, 1800))
        self.assertTrue(all(__import__('math').dist(sampled.xy[a],sampled.xy[b]) <= 100.001 for a,links in graph.items() for b,_ in links))

    def test_inland_lake_island_survives_tagged_outer_member(self):
        outer = [(25,66),(25.1,66),(25.1,66.1),(25,66.1),(25,66)]
        hole = [(25.04,66.04),(25.06,66.04),(25.06,66.06),(25.04,66.06),(25.04,66.04)]
        water = Polygon(outer,[hole])
        raw = {'elements':[{'type':'node','id':i+1,'lon':p[0],'lat':p[1]} for i,p in enumerate(outer[:-1])] + [
            {'type':'way','id':10,'nodes':[1,2,3,4,1],'tags':{'natural':'water'}},
            {'type':'relation','id':20,'tags':{'natural':'water'},'geometry':__import__('shapely').geometry.mapping(water),'members':[{'type':'way','ref':10,'role':'outer'}]}]}
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'land.sqlite'
            db = sqlite3.connect(path)
            db.executescript('CREATE TABLE land(id INTEGER PRIMARY KEY, geometry BLOB); CREATE VIRTUAL TABLE spatial USING rtree(id,minx,maxx,miny,maxy);')
            db.execute('INSERT INTO land VALUES(1,?)',(box(24,65,26,67).wkb,))
            db.execute('INSERT INTO spatial VALUES(1,24,26,65,67)'); db.commit(); db.close()
            domain = transform(PROJECT.transform, box(24.9,65.9,25.2,66.2))
            land, quality = regional_land(path, domain, Geometry(raw))
            self.assertTrue(land.covers(Point(PROJECT.transform(25.05,66.05))))
            self.assertFalse(land.covers(Point(PROJECT.transform(25.02,66.02))))
            self.assertTrue(land.covers(Point(PROJECT.transform(24.95,66.05))))
            self.assertEqual(quality['inland_water_features'],1)

    def test_frozen_cohort_retains_exactly_100_and_reference_dates(self):
        cohort, digest = cohort_snapshot()
        self.assertEqual(len(cohort['municipalities']),100)
        self.assertEqual(len(digest),64)
        self.assertTrue({'091','698','851','853','680'} <= {m['code'] for m in cohort['municipalities']})

    def test_collection_shards_preserve_every_row_and_byte_budget(self):
        # This genuinely exceeds the original single-artifact budget.
        places = [{'id':str(i),'text':'x' * 1000} for i in range(5500)]
        with tempfile.TemporaryDirectory() as tmp:
            release = export_release(tmp,'shards','walking_pilot',[],places,{'type':'FeatureCollection','features':[]},{},{'type':'FeatureCollection','features':[]},[],[])
            manifest = json.loads((release/'manifest.json').read_text())
            self.assertTrue(all(a['bytes'] <= 5_000_000 for a in manifest['artifacts'].values()))
            names = manifest['collection_shards']['places']
            merged = [row for name in names for row in json.loads((release/manifest['artifacts'][name]['url']).read_text())]
            self.assertEqual(merged,places)


if __name__ == '__main__': unittest.main()
