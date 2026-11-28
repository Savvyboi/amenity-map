import gzip
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

from pipeline.platform_tiles.__main__ import pack
from pipeline.platform_tiles import compression


class NativeCompressionTests(unittest.TestCase):
    def test_fallback_keeps_exact_decoded_payload_and_shared_content(self):
        raw=b'fixture-native-vector-bytes-'*400
        previous=gzip.compress(raw,compresslevel=0,mtime=0)
        calls=[]
        def init(_receipt):
            def encode(data,**_options):
                calls.append(data)
                return gzip.compress(data,compresslevel=9,mtime=0)
            compression._compress=encode
        with patch.object(compression,'initialize',init):
            result=compression.fallback([(1,previous),(2,previous)],'synthetic-receipt',workers=1)
        self.assertEqual(calls,[raw])
        self.assertEqual(result[0][1],result[1][1])
        self.assertLess(len(result[0][1]),len(previous))
        self.assertEqual(gzip.decompress(result[0][1]),raw)

    def test_bad_compressor_cannot_publish_changed_mvt_or_unbounded_workers(self):
        with patch.object(compression,'_compress',lambda *_args,**_kwargs:gzip.compress(b'changed',mtime=0)):
            with self.assertRaisesRegex(ValueError,'roundtrip'):
                compression.compress_checked(gzip.compress(b'original',mtime=0))
        with self.assertRaises(ValueError):
            compression.fallback([],'unused',workers=5)

    def test_tool_receipt_cannot_escape_private_installation_or_change_version(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'receipt.json'
            for values in [{'tool_directory':'../outside','name':'zopfli','version':'0.4.3','license':'Apache-2.0'},
                           {'tool_directory':'data/platform-cache/tools/x','name':'zopfli','version':'other','license':'Apache-2.0'}]:
                path.write_text(json.dumps(values))
                with self.assertRaisesRegex(ValueError,'Unaccepted'):
                    compression.initialize(path)

    def test_native_default_is_deterministic_and_rejects_duplicate_frames(self):
        body=b'explicit synthetic native-format test payload'
        frame=struct.pack('<IIII',8,1,1,len(body))+body
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);spool=root/'tiles.bin';spool.write_bytes(frame)
            metadata={'bounds':[20,60,21,61]}
            self.assertEqual(pack(spool,metadata,root/'a.pmtiles'),1)
            self.assertEqual(pack(spool,metadata,root/'b.pmtiles'),1)
            self.assertEqual((root/'a.pmtiles').read_bytes(),(root/'b.pmtiles').read_bytes())
            spool.write_bytes(frame+frame)
            with self.assertRaisesRegex(ValueError,'duplicate'):
                pack(spool,metadata,root/'c.pmtiles')


if __name__=='__main__':
    unittest.main()
