"""Rebuild the combined regional edition while retaining the original pilot."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.build_regions import run

if __name__ == '__main__':
    summary = run(['853', '680'])
    raise SystemExit(1 if summary['failed_municipalities'] else 0)
