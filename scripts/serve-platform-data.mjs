/** Local static origin used for real range/CORS/cache verification. No deployment. */
import { createServer } from 'node:http';
import { open, stat, readFile } from 'node:fs/promises';
import { resolve, relative, isAbsolute, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function createDataServer(root = resolve('public')) {
  const requests = [], etags = new Map();
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges, ETag, Cache-Control');
    res.setHeader('Accept-Ranges', 'bytes');
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/__stats') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(requests)); return; }
      const path = resolve(root, '.' + decodeURIComponent(url.pathname)), offset = relative(root, path);
      if (isAbsolute(offset) || offset.startsWith('..') || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(403).end(); return; }
      const info = await stat(path), archive = extname(path) === '.pmtiles';
      if (!info.isFile()) { res.writeHead(404).end(); return; }
      res.setHeader('Content-Type', archive ? 'application/vnd.pmtiles' : extname(path) === '.json' ? 'application/json; charset=utf-8' : 'application/octet-stream');
      res.setHeader('Cache-Control', /\/releases\//.test(url.pathname) ? 'public, max-age=31536000, immutable, no-transform' : 'no-cache');
      let etag = etags.get(path);
      if (!etag) { etag = '"' + createHash('sha256').update(await readFile(path)).digest('hex') + '"'; etags.set(path, etag); }
      res.setHeader('ETag', etag);
      const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
      if (archive && !range) { res.setHeader('Content-Range', `bytes */${info.size}`); res.writeHead(416).end(); return; }
      let start = 0, end = info.size - 1, status = 200;
      if (range) {
        start = Number(range[1]); end = Math.min(Number(range[2]), end); status = 206;
        if (start > end || start >= info.size) { res.setHeader('Content-Range', `bytes */${info.size}`); res.writeHead(416).end(); return; }
        res.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
      }
      const file = await open(path, 'r'); let body;
      try { body = Buffer.alloc(end - start + 1); await file.read(body, 0, body.length, start); } finally { await file.close(); }
      if (!range && /gzip/.test(req.headers['accept-encoding'] ?? '') && extname(path) === '.json') { body = gzipSync(body); res.setHeader('Content-Encoding', 'gzip'); res.setHeader('Vary', 'Accept-Encoding'); }
      res.setHeader('Content-Length', body.length);
      requests.push({ path: url.pathname, range: req.headers.range ?? null, status, bytes: body.length, at: Date.now() });
      res.writeHead(status); res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) { res.writeHead(error.code === 'ENOENT' ? 404 : 500).end(); }
  });
  return { server, requests };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { server } = createDataServer(resolve(process.argv[3] ?? 'public'));
  server.listen(Number(process.argv[2] ?? 8766), '127.0.0.1', () => console.log(`Data origin http://127.0.0.1:${server.address().port}`));
}
