export type HeatSample = { center: [number, number]; score: number | null };
type HeatStops = readonly (readonly [number, string])[];
type Coordinates = [[number, number], [number, number], [number, number], [number, number]];

const radians = Math.PI / 180;
const earthRadius = 6_378_137;

/** Local, normalized kernel average on a bounded Mercator raster. Missing samples
 * mask the estimate where they are closer than an observed sample. */
export function livabilityHeatSurface(samples: HeatSample[], resolution: 'h3_r8' | 'h3_r9', stops: HeatStops) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity, latitudeSum = 0, observed = 0;
  const points = samples.map(({ center: [longitude, latitude], score }) => {
    const x = earthRadius * longitude * radians;
    const y = earthRadius * Math.asinh(Math.tan(latitude * radians));
    if (score !== null) {
      west = Math.min(west, x); east = Math.max(east, x);
      south = Math.min(south, y); north = Math.max(north, y);
      latitudeSum += latitude; observed++;
    }
    return { x, y, score };
  });
  if (!observed) return;
  // The radius overlaps adjacent native cells. It remains constant during zooming within that resolution.
  const radius = (resolution === 'h3_r8' ? 1100 : 420) / Math.cos(latitudeSum / observed * radians);
  west -= radius; east += radius; south -= radius; north += radius;
  const maxSide = 960;
  const step = Math.max(radius / 10, Math.max(east - west, north - south) / maxSide);
  const width = Math.min(maxSide, Math.ceil((east - west) / step)), height = Math.min(maxSide, Math.ceil((north - south) / step));
  const weights = new Float32Array(width * height), weightedScores = new Float32Array(weights.length);
  const nearest = new Float32Array(weights.length).fill(Infinity), nearestMissing = new Float32Array(weights.length).fill(Infinity);
  const range = radius / step, rangeSquared = range * range;
  for (const point of points) {
    const x = (point.x - west) / step - .5, y = (north - point.y) / step - .5;
    const left = Math.max(0, Math.ceil(x - range)), right = Math.min(width - 1, Math.floor(x + range));
    const top = Math.max(0, Math.ceil(y - range)), bottom = Math.min(height - 1, Math.floor(y + range));
    const distances = point.score === null ? nearestMissing : nearest;
    for (let row = top; row <= bottom; row++) {
      const vertical = (row - y) ** 2;
      for (let column = left; column <= right; column++) {
        const distance = vertical + (column - x) ** 2;
        if (distance >= rangeSquared) continue;
        const pixel = row * width + column;
        distances[pixel] = Math.min(distances[pixel], distance);
        if (point.score === null) continue;
        const weight = (1 - distance / rangeSquared) ** 3;
        weights[pixel] += weight;
        weightedScores[pixel] += weight * point.score;
      }
    }
  }

  const colors = stops.map(([score, hex]) => ({ score, rgb: [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16)) }));
  const ramp = Array.from({ length: 256 }, (_, index) => {
    const score = index / 255 * 100;
    const upper = colors.findIndex(stop => stop.score >= score);
    const low = colors[Math.max(0, upper - 1)], high = colors[upper];
    const ratio = high !== low ? (score - low.score) / (high.score - low.score) : 0;
    return low.rgb.map((value, channel) => value + (high.rgb[channel] - value) * ratio);
  });
  const pixels = new Uint8ClampedArray(weights.length * 4);
  for (let pixel = 0; pixel < weights.length; pixel++) {
    if (!weights[pixel] || nearest[pixel] >= nearestMissing[pixel]) continue;
    const distance = Math.sqrt(nearest[pixel]);
    const edgeFade = Math.min(1, (range - distance) / (.47 * range));
    const gapFade = Math.min(1, (Math.sqrt(nearestMissing[pixel]) - distance) / (.33 * range));
    const colorIndex = Math.max(0, Math.min(255, Math.round(weightedScores[pixel] / weights[pixel] * 2.55)));
    pixels.set(ramp[colorIndex], pixel * 4);
    pixels[pixel * 4 + 3] = 224 * Math.min(edgeFade, gapFade);
  }
  const longitude = (x: number) => x / earthRadius / radians;
  const latitude = (y: number) => Math.atan(Math.sinh(y / earthRadius)) / radians;
  const right = longitude(west + width * step), bottom = latitude(north - height * step);
  const coordinates: Coordinates = [[longitude(west), latitude(north)], [right, latitude(north)], [right, bottom], [longitude(west), bottom]];
  return { width, height, coordinates, pixels };
}
