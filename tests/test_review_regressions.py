"""Regressions for the November routing, publication and source-cache review."""
import copy
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from pipeline import build_regions
from pipeline.acquire_pbf import immutable_json
from pipeline.common import snapshot, write_json
from pipeline.model import shortest_paths
from pipeline.osm_geo import Geometry, public_walk, blocked_node, walking_graph
from pipeline.pbf_index import relevant
from pipeline.population import retained_population, input_identity, normalise_pages


class WalkingRestrictionRegressions(unittest.TestCase):
    def test_sidepaths_and_directional_sidewalk_keys_do_not_supply_carriageway_samples(self):
        for highway in ('primary', 'secondary', 'tertiary', 'residential', 'service'):
            for restriction in ({'foot':'use_sidepath'}, {'sidewalk':'separate'}, {'sidewalk:left':'separate'}, {'sidewalk:right':'separate'}, {'sidewalk:both':'separate'}):
                with self.subTest(highway=highway, restriction=restriction):
                    self.assertFalse(public_walk({'highway':highway, **restriction}))
        self.assertTrue(public_walk({'highway':'footway','foot':'designated'}))
        self.assertTrue(public_walk({'highway':'residential','foot':'yes','sidewalk:left':'separate'}))

    def test_every_positive_season_value_is_excluded(self):
        for value in ('yes','winter','summer','summer;autumn','spring;summer;autumn','dry_season','no_snow'):
            with self.subTest(value=value):
                self.assertFalse(public_walk({'highway':'footway','foot':'designated','seasonal':value}))
        self.assertTrue(public_walk({'highway':'footway','seasonal':'no'}))

    def network(self, tags, middle_tags=None, sampled=True):
        raw={'elements':[
            {'type':'node','id':1,'lon':25,'lat':66},
            {'type':'node','id':2,'lon':25.001,'lat':66,'tags':middle_tags or {}},
            {'type':'node','id':3,'lon':25.002,'lat':66},
            {'type':'way','id':10,'nodes':[1,2,3],'tags':{'highway':'path',**tags}}]}
        return walking_graph(Geometry(raw), sample_spacing_m=20 if sampled else None)

    def test_directional_access_survives_subdivision_and_reverse_edges(self):
        for sampled in (False,True):
            for forbidden, origin, destination in (('forward',1,3),('backward',3,1)):
                with self.subTest(sampled=sampled, forbidden=forbidden):
                    graph,reverse,*_=self.network({f'foot:{forbidden}':'no'},sampled=sampled)
                    self.assertNotIn(destination,shortest_paths(graph,origin,1800))
                    self.assertIn(origin,shortest_paths(graph,destination,1800))
                    self.assertNotIn(origin,shortest_paths(reverse,destination,1800))
                    self.assertIn(destination,shortest_paths(reverse,origin,1800))
        graph,_,*_=self.network({'foot':'no','foot:forward':'yes'})
        self.assertIn(3,shortest_paths(graph,1,1800))
        self.assertNotIn(1,shortest_paths(graph,3,1800))
        graph,_,*_=self.network({'oneway:foot':'yes','foot:forward':'no'})
        self.assertEqual(graph,{})

    def test_closed_gate_breaks_connectivity_but_24_hour_gate_does_not(self):
        restrictions=({'barrier':'gate','opening_hours':'07:00-22:00'},
                      {'foot:conditional':'no @ (22:00-06:00)'},
                      {'access:conditional':'yes @ (summer)'})
        for tags in restrictions:
            with self.subTest(tags=tags):
                graph,_,*_=self.network({},tags)
                self.assertTrue(blocked_node(tags))
                self.assertNotIn(3,shortest_paths(graph,1,1800))
                self.assertTrue(relevant(tags))
        graph,_,*_=self.network({},{'barrier':'gate','opening_hours':'24/7'})
        self.assertIn(3,shortest_paths(graph,1,1800))
        self.assertFalse(blocked_node({'amenity':'cafe','opening_hours':'09:00-17:00'}))


class PublicationRegressions(unittest.TestCase):
    def test_matching_immutable_file_is_never_rewritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'municipalities.json'
            immutable_json(path,{'municipality':'853'})
            before=path.read_bytes(),path.stat().st_mtime_ns
            with patch('pipeline.acquire_pbf.os.link',side_effect=AssertionError('Published file was rewritten')):
                immutable_json(path,{'municipality':'853'})
            self.assertEqual((path.read_bytes(),path.stat().st_mtime_ns),before)
            with self.assertRaisesRegex(ValueError,'Immutable'): immutable_json(path,{'municipality':'091'})

    def test_failed_new_immutable_file_is_not_published_and_can_be_retried(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'manifest.json'
            with patch('pipeline.acquire_pbf.os.link',side_effect=OSError('Injected failure before commit')):
                with self.assertRaises(OSError): immutable_json(path,{'complete':True})
            self.assertFalse(path.exists())
            self.assertEqual(list(Path(tmp).iterdir()),[])
            immutable_json(path,{'complete':True})
            self.assertEqual(json.loads(path.read_text()),{'complete':True})

    def test_republishing_catalogue_leaves_every_live_immutable_file_untouched(self):
        previous=Path.cwd()
        with tempfile.TemporaryDirectory() as tmp:
            try:
                os.chdir(tmp)
                root=Path('public/data/walking-pilot');root.mkdir(parents=True)
                cohort={'municipalities':[{'code':f'{i:03}','names':{'en':str(i)},'population':i,'rank':i+1,
                    'population_reference_date':'2025-12-31','boundary_reference_date':'2026-01-01'} for i in range(100)]}
                write_json(root/'current.json',{'manifest_url':'manifest.json'})
                write_json(root/'municipalities.json',cohort['municipalities'])
                from pipeline.acquire_pbf import file_hash
                write_json(root/'manifest.json',{'pilot_codes':['001'],'artifacts':{'municipalities':{
                    'url':'municipalities.json','bytes':(root/'municipalities.json').stat().st_size,'sha256':file_hash(root/'municipalities.json')}}})
                with patch.object(build_regions,'cohort_snapshot',return_value=(cohort,'a'*64)):
                    catalog=build_regions.publish_catalog()
                    release=build_regions.ROOT/'releases'/catalog['release_id']
                    before={p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in release.iterdir()}
                    with patch('pipeline.acquire_pbf.os.link',side_effect=AssertionError('Rewriting an existing catalogue artifact')):
                        build_regions.publish_catalog()
                    self.assertEqual({p.name:(p.read_bytes(),p.stat().st_mtime_ns) for p in release.iterdir()},before)
            finally: os.chdir(previous)


class PopulationIntegrityRegressions(unittest.TestCase):
    def test_regional_resume_revalidates_population_before_reusing_a_completed_release(self):
        previous=Path.cwd()
        with tempfile.TemporaryDirectory() as tmp:
            try:
                os.chdir(tmp)
                from shapely import box
                index=Path('index/features.sqlite');index.parent.mkdir()
                (index.parent/'country.wkb').write_bytes(box(-1000,-1000,2000,2000).wkb)
                cohort={'municipalities':[{'code':'091','population_reference_date':'2025-12-31'}]}
                source={'sha256':'a'*64,'url':'retained-pbf','source_updated_at':'2026-11-18','fetched_at':'retained'}
                land_source={**source,'sha256':'b'*64,'last_modified':'retained'}
                libraries={'source':{'id':'libraries','eligible_records_sha256':'c'*64,'eligibility_policy_sha256':'d'*64}}
                records=[{'source_grid_id':'grid','source_population':7}]
                population_source={'id':'population','files':{'page-0.json':'e'*64}}
                config=Path('config/pilot.json');config.parent.mkdir()
                write_json(config,{})
                db=unittest.mock.Mock()
                output=build_regions.ROOT/'municipalities/091'
                def build(**kwargs):
                    release=output/'releases'/('result-'+str(kwargs['prepared']['population_data'][0][0]['source_population']))
                    write_json(output/'current.json',{'manifest_url':str(release.relative_to(output)/'manifest.json')})
                    return release
                with patch.object(build_regions,'cohort_snapshot',return_value=(cohort,'f'*64)), \
                     patch.object(build_regions,'acquire',side_effect=lambda name:(Path(name),source if name=='finland' else land_source)), \
                     patch.object(build_regions,'build_index',return_value=(index,{'sha256':'1'*64,'index_version':3})), \
                     patch.object(build_regions,'build_land_index',return_value=(Path('land'),{'sha256':'2'*64,'features':1})), \
                     patch.object(build_regions,'retained_sources',return_value=(cohort,libraries)), \
                     patch.object(build_regions,'file_hash',return_value='3'*64), \
                     patch.object(build_regions,'open_index',return_value=db), \
                     patch.object(build_regions,'boundary',return_value=box(25,66,25.001,66.001)), \
                     patch.object(build_regions,'read_region',return_value={'elements':[]}), \
                     patch.object(build_regions,'population_grids',side_effect=lambda *args,**kwargs:(copy.deepcopy(records),population_source)) as population_fetch, \
                     patch.object(build_regions,'build',side_effect=build) as build_mock, \
                     patch.object(build_regions,'publish_catalog',return_value={'release_id':'test','regions':[{'municipality_codes':['091']}]}), \
                     patch.object(build_regions,'metrics',return_value={}):
                    build_regions.run(['091'])
                    build_regions.run(['091'])
                    self.assertEqual(build_mock.call_count,1)
                    records[0]['source_population']=8
                    build_regions.run(['091'])
                    self.assertEqual(build_mock.call_count,2)
                    self.assertEqual(population_fetch.call_count,3)
                    quality=build_mock.call_args.kwargs['prepared']['quality']
                    self.assertIn('population',quality['source_inputs'])
                    self.assertEqual(len(quality['source_epoch_sha256']),64)
            finally: os.chdir(previous)

    def cache(self, root):
        capabilities=b'<WFS_Capabilities xmlns="http://www.opengis.net/wfs/2.0"><FeatureTypeList><FeatureType><Name>vaesto_2025_1km</Name></FeatureType></FeatureTypeList></WFS_Capabilities>'
        (root/'capabilities.xml').write_bytes(capabilities)
        page={'numberMatched':1,'numberReturned':1,'features':[{'properties':{'grd_id':'grid','xkoord':0,'ykoord':0,'vaesto':7}}]}
        write_json(root/'page-0.json',page)
        source=snapshot('Statistics Finland population grid','https://example.invalid',[root/'capabilities.xml',root/'page-0.json'],1,'test')
        return {'bounds':[0,0,1000,1000],'records':normalise_pages([(0,page)],'2025'),'source':source}

    def test_valid_legacy_cache_is_verified_without_mutation(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);data=self.cache(root);original=copy.deepcopy(data)
            records,source=retained_population(root,data,data['bounds'],'2025')
            self.assertEqual(records[0]['source_population'],7)
            self.assertEqual(data,original)
            self.assertEqual(len(source['records_sha256']),64)

    def test_changed_normalized_record_or_page_is_rejected(self):
        for change in ('record','page','state','source_id','year'):
            with self.subTest(change=change),tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);data=self.cache(root);year='2025'
                if change=='record':data['records'][0]['source_population']=999999
                elif change=='page':(root/'page-0.json').write_text('{}')
                elif change=='state':data['source']['state']='partial'
                elif change=='source_id':data['source']['id']='unrelated-source'
                elif change=='year':year='2024'
                with self.assertRaises(ValueError):retained_population(root,data,data['bounds'],year)

    def test_population_checkpoint_identity_tracks_source_and_normalized_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);data=self.cache(root)
            before=input_identity(data['bounds'],data['records'],data['source'])
            changed=copy.deepcopy(data);changed['records'][0]['source_population']=8
            self.assertNotEqual(before,input_identity(changed['bounds'],changed['records'],changed['source']))
            changed=copy.deepcopy(data);changed['source']['files']['page-0.json']='f'*64
            self.assertNotEqual(before,input_identity(changed['bounds'],changed['records'],changed['source']))


if __name__ == '__main__':unittest.main()
