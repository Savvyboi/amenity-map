import json
import struct
import tempfile
import unittest
from pathlib import Path
from pmtiles.reader import Reader, MemorySource, all_tiles
from pipeline.platform_tiles.__main__ import pack


class PlatformTilesTests(unittest.TestCase):
    def test_official_writer_round_trip_and_zoom_order(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            spool, output = root / "tiles.bin", root / "test.pmtiles"
            spool.write_bytes(struct.pack("<IIII", 12, 2300, 1200, 3) + b"abc" + struct.pack("<IIII", 8, 140, 80, 3) + b"def")
            self.assertEqual(pack(spool, {"bounds": [22, 60, 23, 61]}, output), 2)
            source = MemorySource(output.read_bytes())
            reader = Reader(source)
            self.assertTrue(reader.header()["clustered"])
            self.assertEqual(reader.header()["min_zoom"], 8)
            self.assertEqual(reader.header()["max_zoom"], 12)
            self.assertEqual(len(list(all_tiles(source))), 2)

    def test_empty_duplicate_and_truncated_inputs_are_rejected(self):
        for data in [b"", b"bad", struct.pack("<IIII", 8, 1, 2, 3) + b"a", (struct.pack("<IIII", 8, 1, 2, 1) + b"a") * 2]:
            with self.subTest(data=data), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                source = root / "source"
                source.write_bytes(data)
                with self.assertRaises(ValueError):
                    pack(source, {"bounds": [22, 60, 23, 61]}, root / "archive")
