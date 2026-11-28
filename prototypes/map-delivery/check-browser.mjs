import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { output, writeJson } from './inventory.mjs';
import { openReview } from './serve.mjs';
import { detailBlock } from './codec.mjs';

function interiorPoint(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let best;
  let clearance = 0;
  for (const rings of polygons) {
    const [shell] = rings;
    const west = Math.min(...shell.map(([lon]) => lon)), east = Math.max(...shell.map(([lon]) => lon));
    const south = Math.min(...shell.map(([, lat]) => lat)), north = Math.max(...shell.map(([, lat]) => lat));
    for (let col = 1; col < 12; col++) for (let row = 1; row < 12; row++) {
      const x = west + (east - west) * col / 12;
      const y = south + (north - south) * row / 12;
      let crossings = 0;
      let distance = Infinity;
      for (const ring of rings) for (let i = 1; i < ring.length; i++) {
        const [[x1, y1], [x2, y2]] = ring.slice(i - 1, i + 1);
        if ((y1 > y) !== (y2 > y) && x < x1 + (x2 - x1) * (y - y1) / (y2 - y1)) crossings++;
        const dx = x2 - x1, dy = y2 - y1;
        const length = dx * dx + dy * dy;
        const projection = length ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length)) : 0;
        distance = Math.min(distance, Math.hypot(x - x1 - projection * dx, y - y1 - projection * dy));
      }
      if (crossings % 2 && distance > clearance) {
        best = [x, y];
        clearance = distance;
      }
    }
  }
  if (!best) throw new Error('Unable to find an interior sample point');
  return best;
}

const executable = process.env.AMENITY_CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = await mkdtemp(join(output, 'browser-profile-'));
const server = openReview();
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const chromeArgs = ['--headless=new', '--disable-gpu', '--disable-software-rasterizer', '--disable-extensions', '--disable-background-networking',
  '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile];
if (process.env.AMENITY_ISOLATED_BROWSER === '1') chromeArgs.push('--no-sandbox');
const chrome = spawn(executable, [...chromeArgs, 'about:blank'], { windowsHide: true, stdio: 'ignore' });

async function until(read, timeout = 20000) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) {
    const value = await read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Timed out waiting for Chrome or the preview');
}

let socket;
try {
  const port = await until(async () => {
    if (chrome.exitCode !== null) throw new Error('Chrome exited: ' + chrome.exitCode);
    return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
  });
  const endpoint = 'http://127.0.0.1:' + port;
  const version = await fetch(endpoint + '/json/version').then(response => response.json());
  const page = await until(async () => (await fetch(endpoint + '/json/list').then(response => response.json())).find(target => target.type === 'page'));
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await once(socket, 'open', { signal: AbortSignal.timeout(10000) });
  let serial = 0;
  const replies = new Map();
  socket.addEventListener('message', ({ data }) => {
    const value = JSON.parse(data);
    const task = replies.get(value.id);
    if (!task) return;
    replies.delete(value.id);
    if (value.error) task.reject(new Error(value.error.message));
    else task.resolve(value.result);
  });
  function cdp(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++serial;
      const timer = setTimeout(() => { replies.delete(id); reject(new Error('CDP timeout: ' + method)); }, 10000);
      replies.set(id, { resolve(value) { clearTimeout(timer); resolve(value); }, reject(error) { clearTimeout(timer); reject(error); } });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  function measure(metrics, phases) {
    const requests = metrics.requests.filter(request => phases.includes(request.phase));
    return { requests: requests.length, bytes: requests.reduce((sum, row) => sum + row.bytes, 0),
      decoded: requests.reduce((sum, row) => sum + row.decoded, 0) };
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  const trials = [];
  for (const region of ['helsinki', 'turku-raisio', 'pedersore']) {
    const review = JSON.parse(await readFile(join(output, 'samples', region, 'review.json')));
    const id = review.sampleIds[1];
    const sourceManifest = JSON.parse(await readFile(join('public', review.manifestKey)));
    const sourceKey = new URL(sourceManifest.artifacts[detailBlock(id)].url, 'https://local/' + review.manifestKey).pathname.slice(1);
    const canonical = JSON.parse(await readFile(join('public', sourceKey)))[id];
    const cellsKey = new URL(sourceManifest.artifacts.cells.url, 'https://local/' + review.manifestKey).pathname.slice(1);
    const sourceCell = JSON.parse(await readFile(join('public', cellsKey))).features.find(feature => feature.id === id);
    const point = interiorPoint(sourceCell.geometry);
    for (const variant of ['identity', 'compressed', 'baked', 'hybrid', 'nearest']) {
      const url = origin + '/?region=' + region + '&variant=' + variant;
      await cdp('Page.navigate', { url });
      const ready = await until(async () => evaluate(`(() => {
        if (location.href !== ${JSON.stringify(url)}) return null;
        const status = document.getElementById('status')?.textContent;
        return status?.startsWith('Ready') || status?.startsWith('Error') ? status : null;
      })()`).catch(() => null));
      assert(ready.startsWith('Ready'), ready);
      assert(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
      const startup = await evaluate('reviewMetrics');
      await evaluate(`(() => {
        const query = document.getElementById('query');
        query.focus();
        query.value = ${JSON.stringify(id)};
        query.dispatchEvent(new Event('input', {bubbles: true}));
        document.querySelector('#results button').focus();
      })()`);
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      const selected = await until(() => evaluate('reviewMetrics.errors.length || reviewMetrics.selected ? reviewMetrics : null')).catch(async error => {
        const snapshot = await evaluate('({ focused: document.activeElement?.outerHTML, status: document.getElementById("status")?.textContent, metrics: reviewMetrics })');
        throw new Error(JSON.stringify({ region, variant, snapshot }), { cause: error });
      });
      assert.deepEqual(selected.errors, []);
      const expected = structuredClone(canonical);
      if (variant === 'nearest') for (const row of Object.values(expected.categories)) row.places = row.places.slice(0, 1);
      assert.deepEqual(selected.selected, expected);
      if (variant !== 'baked') {
        if (variant === 'hybrid' || variant === 'nearest') {
          await evaluate("document.getElementById('zoom-in').click()");
          await until(() => evaluate('reviewMetrics.geometry'));
        } else await evaluate("document.getElementById('exact').click()");
        assert.equal(await evaluate("document.getElementById('exact').getAttribute('aria-pressed')"), 'true');
      }
      if (variant === 'hybrid') {
        await evaluate("document.getElementById('zoom-in').click(); document.getElementById('zoom-in').click()");
        const target = await evaluate(`(() => {
          const [lon, lat] = ${JSON.stringify(point)};
          const [w, s, e, n] = reviewMetrics.viewBounds;
          const map = document.getElementById('map');
          map.scrollIntoView({block:'center'});
          const rect = map.getBoundingClientRect();
          const mercatorY = Math.asinh(Math.tan(lat * Math.PI / 180)) * 180 / Math.PI;
          return [rect.x + rect.width * (lon - w) / (e - w), rect.y + rect.height * (n - mercatorY) / (n - s)];
        })()`);
        assert(target.every(Number.isFinite));
        for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', {
          type, x: target[0], y: target[1], button: 'left', clickCount: 1,
        });
        const clicked = await until(() => evaluate('reviewMetrics.mapSelection'), 2000).catch(async error => {
          const actual = await evaluate(`({point: reviewMetrics.mapPoint, errors: reviewMetrics.errors,
            hit: document.elementFromPoint(${target[0]}, ${target[1]})?.id,
            rect: document.getElementById('map').getBoundingClientRect().toJSON()})`);
          throw new Error(JSON.stringify({ region, id, target, actual }), { cause: error });
        });
        assert.equal(clicked, id);
      }
      const final = await evaluate('reviewMetrics');
      if (region === 'helsinki' && variant === 'hybrid') {
        const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(output, 'helsinki-hybrid-mobile.png'), Buffer.from(data, 'base64'));
      }
      trials.push({
        region, variant, cell_id: id, startup: { ...measure(startup, ['startup', 'raster']), ms: startup.startup,
          json_ms: startup.decode, raster_ms: startup.raster },
        detail: { ...measure(selected, ['detail']), ms: selected.detail, json_ms: selected.decode - startup.decode },
        exact: { ...measure(final, ['geometry']), ms: final.geometry },
        harness: measure(startup, ['harness']), keyboard_selection: true, mobile_no_overflow: true,
        ...(variant === 'hybrid' ? { exact_map_click_matches_original: true } : {}),
      });
      console.log(region, variant);
    }
  }
  await writeJson(join(output, 'browser-benchmark.json'), {
    browser: version.Browser, viewport: [390, 844], local_origin: true, software_canvas: true, trials,
    timing: 'One cold HTTP trial per region and variant. JSON time covers hash and parse after native network decode. Raster timing includes fetch and bitmap decode. Startup excludes harness payload bytes but includes harness elapsed time.',
  });
} finally {
  socket?.close();
  chrome.kill();
  server.close();
}



