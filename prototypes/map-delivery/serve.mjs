import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { inventory, output } from './inventory.mjs';

const rasters = JSON.parse(await readFile(join(output, 'raster-benchmark.json'))).objects;
const samples = { helsinki: '091', 'turku-raisio': '853-680', pedersore: '599' };
const publicTypes = { '.html': 'text/html', '.mjs': 'text/javascript', '.json': 'application/json', '.geojson': 'application/geo+json', '.png': 'image/png', '.webp': 'image/webp' };
const reviewRoutes = new Map([['/', 'review.html'], ['/review.mjs', 'review.mjs'], ['/codec.mjs', 'codec.mjs']]);
const serverRoutes = new Map([...reviewRoutes].map(([route, file]) => [route, join(import.meta.dirname, file)]));
serverRoutes.set('/theme.json', resolve('src/map-theme.json'));
for (const [sample, code] of Object.entries(samples)) {
  const dir = join(output, 'samples', sample);
  const review = JSON.parse(await readFile(join(dir, 'review.json')));
  const manifest = JSON.parse(await readFile(join('public', review.manifestKey)));
  const partitionKeys = new Set([...Object.keys(review.files), ...Object.keys(review.reduced), 'index-hybrid', 'index-baked', 'index-nearest']);
  for (const name of partitionKeys) serverRoutes.set(`/sample/${sample}/${name}.json`, join(dir, name + '.json.br'));
  for (const [name, ref] of Object.entries(review.sources)) {
    const file = 'original-' + name + '.json';
    serverRoutes.set(`/sample/${sample}/${file}`, join(dir, file + (ref.encoding === 'br' ? '.br' : '')));
    const key = new URL(manifest.artifacts[name].url, 'https://local/' + review.manifestKey).pathname.slice(1);
    serverRoutes.set(`/sample/${sample}/raw-${name}.json`, join('public', key));
  }
  serverRoutes.set(`/sample/${sample}/review.json`, join(dir, 'review.json'));
  const regionRows = Object.entries(rasters).filter(([key]) => key.split('/')[3] === code);
  for (const [key, ref] of regionRows) {
    const filename = key.split('/').at(-1);
    const raster = filename.replace(/\.png$/, '.' + ref.extension);
    serverRoutes.set(`/sample/${sample}/${raster}`, join(dir, raster));
    serverRoutes.set(`/sample/${sample}/raw-${filename}`, join('public', key));
  }
  if (!inventory.objects.some(item => item.key === review.manifestKey)) throw new Error('Unknown reviewed region');
}

export function openReview() {
  return createServer(async (request, response) => {
    const route = new URL(request.url, 'http://127.0.0.1').pathname;
    const path = serverRoutes.get(route);
    if (request.method !== 'GET' || !path) {
      response.writeHead(404).end();
      return;
    }
    try {
      const data = await readFile(path);
      const match = path.match(/(\.[^.]+?)(\.br)?$/);
      const encoding = match?.[2] ? { 'Content-Encoding': 'br' } : {};
      response.writeHead(200, { ...encoding, 'Content-Type': publicTypes[match?.[1]], 'Content-Length': data.length,
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(data);
    } catch {
      response.writeHead(500).end();
    }
  }).listen(Number(process.env.AMENITY_REVIEW_PORT ?? 0), '127.0.0.1');
}

if (resolve(process.argv[1] ?? '.') === import.meta.filename) {
  const server = openReview();
  server.on('listening', () => console.log(`http://127.0.0.1:${server.address().port}`));
}

