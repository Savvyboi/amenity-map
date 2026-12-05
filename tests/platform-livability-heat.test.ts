import assert from 'node:assert/strict';
import { test } from 'node:test';
import { livabilityHeatSurface } from '../src/platform/livability-heat.ts';

const ramp = [[0, '#000000'], [100, '#ffffff']] as const;
const center = (lon: number): [number, number] => [lon, 60.45];
type Surface = NonNullable<ReturnType<typeof livabilityHeatSurface>>;

function pixel(surface: Surface, [longitude, latitude]: [number, number]) {
  const [northwest, , southeast] = surface.coordinates;
  const mercator = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180));
  const column = Math.floor((longitude - northwest[0]) / (southeast[0] - northwest[0]) * surface.width);
  const row = Math.floor((mercator(northwest[1]) - mercator(latitude)) / (mercator(northwest[1]) - mercator(southeast[1])) * surface.height);
  return surface.pixels.slice((row * surface.width + column) * 4, (row * surface.width + column) * 4 + 4);
}

test('heat uses local means and retains genuinely observed score zero', () => {
  const cool = { center: center(22.28), score: 0 }, warm = { center: center(22.286), score: 100 };
  const smooth = livabilityHeatSurface([cool, warm], 'h3_r9', ramp)!;
  const middle = pixel(smooth, center(22.283));
  assert.ok(middle[0] > 80 && middle[0] < 175);
  assert.ok(middle[3] > 200);
  const doubled = livabilityHeatSurface([cool, warm, cool, warm], 'h3_r9', ramp)!;
  assert.deepEqual(pixel(doubled, center(22.283)), middle);
  const zero = livabilityHeatSurface([cool], 'h3_r9', ramp)!;
  assert.deepEqual([...pixel(zero, cool.center)], [0, 0, 0, 224]);
});

test('unscored cells stay transparent and the raster stays bounded', () => {
  const observed = { center: center(22.28), score: 100 };
  const missing = { center: center(22.286), score: null };
  assert.equal(livabilityHeatSurface([missing], 'h3_r9', ramp), undefined);
  const surface = livabilityHeatSurface([observed, missing, { center: center(25.28), score: 60 }], 'h3_r9', ramp)!;
  assert.ok(surface.width <= 960 && surface.height <= 960);
  assert.ok(pixel(surface, observed.center)[3] > 0);
  assert.equal(pixel(surface, missing.center)[3], 0);
  assert.equal(pixel(surface, center(24.28))[3], 0);
});
