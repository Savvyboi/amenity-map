import hashlib
import io
import unittest
from PIL import Image

from pipeline.street_vision_discovery import metadata, processed_url, technical_qa, terms_from_bundle


class StreetDiscoveryTests(unittest.TestCase):
    def row(self):
        return {'id':'123','lng':'24.9','lat':'60.1','heading':'90','shotDate':'2024-06-01 12:00:00',
                'sequenceId':'12','sequenceIndex':'3','status':'active','visibility':'public','orgCode':'CMNT',
                'autoImgProcessingStatus':'FINISHED','autoImgProcessingResult':'BLURRED',
                'fileurlProc':'https://storage1.openstreetcam.org/files/photo/2024/6/1/proc/test.jpg'}

    def test_metadata_unknown_time_quality_and_no_download_links(self):
        value = metadata({'status':{'apiCode':600},'result':{'data':[self.row()]}})[0]
        self.assertIsNone(value['captured_at'])
        self.assertIsNone(value['sharpness_score'])
        self.assertIsNone(value['unobstructed_score'])
        self.assertNotIn('fileurlProc', value)
        self.assertNotIn('imageProcUrl', value)
        self.assertEqual(value['privacy_processing_result'], 'BLURRED')
        with self.assertRaises(ValueError):
            metadata({'status':{'apiCode':600},'result':{'data':[self.row(),self.row()]}})

    def test_transient_qa_has_no_semantic_claim(self):
        buffer = io.BytesIO()
        Image.new('RGB', (8,8), 'white').save(buffer,format='PNG')
        result = technical_qa(buffer.getvalue())
        self.assertEqual(result['input_image_sha256'], hashlib.sha256(buffer.getvalue()).hexdigest())
        self.assertFalse(result['binary_retained'])
        self.assertIsNone(result['semantic_observations'])
        self.assertIsNone(result['quality_eligibility_score'])
        self.assertEqual(result['laplacian_variance_raw'], 0)
        with self.assertRaises(ValueError):
            technical_qa(b'not an image')

    def test_processed_public_source_and_tls_origin_required(self):
        self.assertEqual(processed_url(self.row()), self.row()['fileurlProc'])
        for change in [{'visibility':'private'},{'orgCode':'OTHER'}, {'autoImgProcessingStatus':'NEW'},
                       {'fileurlProc':'https://attacker.invalid/files/photo/a/proc/a.jpg'},
                       {'fileurlProc':self.row()['fileurlProc']+'?token=secret'},
                       {'fileurlProc':'http://storage1.openstreetcam.org/files/photo/a/proc/a.jpg'}]:
            with self.assertRaises(ValueError):
                processed_url({**self.row(),**change})

    def test_changed_terms_fail_closed(self):
        with self.assertRaises(ValueError):
            terms_from_bundle('title:"Terms of Use for KartaView",content:"changed";n.d(e,')


if __name__ == '__main__':
    unittest.main()
