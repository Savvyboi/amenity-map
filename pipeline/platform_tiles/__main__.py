"""Pack the MapLibre encoder's framed MVT stream with the official PMTiles writer."""
import argparse
import gzip
import json
import struct
from pathlib import Path
from pmtiles.writer import Writer
from pmtiles.tile import Compression, TileType, zxy_to_tileid


def pack(spool, metadata, destination, *, zopfli_receipt=None, workers=4):
    entries = []
    with open(spool, "rb") as stream:
        while header := stream.read(16):
            if len(header) != 16:
                raise ValueError("Truncated tile frame")
            z, x, y, length = struct.unpack("<IIII", header)
            if length > 2_000_000 or length == 0:
                raise ValueError("Invalid tile length")
            data = stream.read(length)
            if len(data) != length:
                raise ValueError("Truncated MVT")
            entries.append((zxy_to_tileid(z, x, y), gzip.compress(data, mtime=0)))
    if not entries or len({key for key, _ in entries}) != len(entries):
        raise ValueError("Empty archive or duplicate tile")
    write_archive(entries, metadata, destination)
    if Path(destination).stat().st_size >= 15_000_000 and zopfli_receipt is not None:
        from .compression import fallback
        entries = fallback(entries, zopfli_receipt, workers)
        metadata = {**metadata, 'archive_compression': {
            'format': 'native PMTiles gzip MVT', 'encoder': 'zopfli-0.4.3-one-iteration; minimum with gzip-9',
            'receipt_sha256': __import__('hashlib').sha256(Path(zopfli_receipt).read_bytes()).hexdigest(),
            'decoded_mvt': 'byte-identical to retained encoder spool',
        }}
        write_archive(entries, metadata, destination)
    if Path(destination).stat().st_size >= 15_000_000:
        raise ValueError("City exceeds 15 MB archive budget")
    return len(entries)


def write_archive(entries, metadata, destination):
    bounds = metadata["bounds"]
    header = {"tile_compression": Compression.GZIP, "tile_type": TileType.MVT,
              **{key: round(value * 1e7) for key, value in zip(
                  ("min_lon_e7", "min_lat_e7", "max_lon_e7", "max_lat_e7"), bounds)}}
    with open(destination, "wb") as output:
        writer = Writer(output)
        for identity, data in sorted(entries):
            writer.write_tile(identity, data)
        writer.finalize(header, metadata)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("spool", type=Path)
    parser.add_argument("metadata", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument('--zopfli-receipt', type=Path)
    parser.add_argument('--workers', type=int, default=4, choices=range(1,5))
    args = parser.parse_args()
    print(json.dumps({"tiles": pack(args.spool, json.loads(args.metadata.read_text(encoding="utf-8")), args.destination, zopfli_receipt=args.zopfli_receipt, workers=args.workers)}))
