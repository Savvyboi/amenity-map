"""Acquisition preserves bytes across interruption and refuses corrupted caches."""
import hashlib
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pipeline.livability_core.sources import write
from pipeline.transit_expansion import sources


class Response:
    def __init__(self, status, data, headers=None):
        self.status_code, self.data = status, data
        self.url = 'https://example.invalid/feed.zip'
        self.headers = {'Content-Length': str(len(data)), **(headers or {})}
    def __enter__(self): return self
    def __exit__(self, *args): pass
    def raise_for_status(self): pass
    def iter_content(self, size): yield self.data


class AcquisitionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.url = 'https://example.invalid/feed.zip'
        self.key = hashlib.sha256(self.url.encode()).hexdigest()

    def test_cache_integrity_and_no_repeat_network(self):
        with patch.object(sources, 'ROOT', self.root), patch.object(sources.requests, 'get', return_value=Response(200,b'abcdef')) as get:
            body, receipt = sources.acquire(self.url,10,self.root)
            self.assertEqual(receipt['sha256'],hashlib.sha256(b'abcdef').hexdigest())
            self.assertEqual(sources.acquire(self.url,10,self.root)[1],receipt)
            self.assertEqual(get.call_count,1)
            body.write_bytes(b'bad')
            with self.assertRaisesRegex(ValueError,'integrity'):
                sources.acquire(self.url,10,self.root)

    def partial(self):
        raw = self.root / 'raw'
        raw.mkdir(exist_ok=True)
        (raw / (self.key + '.part')).write_bytes(b'abc')
        write(raw / (self.key + '.partial.json'), {'etag':'v1'})

    def test_resume_and_server_ignored_range(self):
        self.partial()
        with patch.object(sources,'ROOT',self.root), patch.object(sources.requests,'get',return_value=Response(206,b'def',{'Content-Range':'bytes 3-5/6','ETag':'v1'})) as get:
            body,_ = sources.acquire(self.url,10,self.root)
            self.assertEqual(body.read_bytes(),b'abcdef')
            self.assertEqual(get.call_args.kwargs['headers']['Range'],'bytes=3-')
            self.assertEqual(get.call_args.kwargs['headers']['If-Range'],'v1')

    def test_download_bound_and_bad_resume_fail(self):
        with patch.object(sources,'ROOT',self.root), patch.object(sources.requests,'get',return_value=Response(200,b'abcdefghijk')):
            with self.assertRaisesRegex(ValueError,'byte bound'):
                sources.acquire(self.url,10,self.root)
        self.partial()
        with patch.object(sources,'ROOT',self.root), patch.object(sources.requests,'get',return_value=Response(206,b'def',{'Content-Range':'bytes 2-4/6'})):
            with self.assertRaisesRegex(ValueError,'resume'):
                sources.acquire(self.url,10,self.root)

    def test_changed_feed_restarts_partial_instead_of_appending(self):
        self.partial()
        with patch.object(sources,'ROOT',self.root), patch.object(sources.requests,'get',return_value=Response(200,b'new',{'ETag':'v2'})):
            body,_ = sources.acquire(self.url,10,self.root)
            self.assertEqual(body.read_bytes(),b'new')


if __name__ == '__main__': unittest.main()
