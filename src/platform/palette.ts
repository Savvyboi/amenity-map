// Sequential data ramp with increasing lightness from navy to warm orange.
export const scoreColors = ['#1d3f73', '#436698', '#7096ce', '#9fbbe8', '#ffc192'] as const;
export const scoreStops = scoreColors.map((color, index) => [index * 25, color] as const);
export const heatStops = [[0, 'rgba(29, 63, 115, 0)'], [.12, scoreColors[0]], [.34, scoreColors[1]], [.56, scoreColors[2]], [.78, scoreColors[3]], [1, scoreColors[4]]] as const;
export const amenityHeatStops = [[0, 'rgba(91, 61, 162, 0)'], [.07, '#5b3da2'], [.19, '#396dd2'], [.35, '#21bac1'], [.55, '#f4cd52'], [.76, '#ff974d'], [1, '#e95c58']] as const;
export const playfulHeatStops = [[0, 'rgba(118, 59, 37, 0)'], [.12, '#763b25'], [.34, '#df9749'], [.56, '#d9ca91'], [.78, '#71924f'], [1, '#91e5b5']] as const;
export const livabilityHeatStops = [[0, '#5143a5'], [18, '#396dd2'], [34, '#21bac1'], [51, '#f4cd52'], [73, '#ff974d'], [100, '#e95c58']] as const;
export const playfulLivabilityHeatStops = [[0, '#763b25'], [25, '#df9749'], [50, '#d9ca91'], [75, '#71924f'], [100, '#91e5b5']] as const;

export const lightBasemap = { water: '#d9e8f8', land: '#edf2f8', road: '#7187a6', outline: '#1d3f73', selection: '#ad4d10', missing: '#a7afbe', unmeasured: '#cad2df' };
export const darkBasemap = { water: '#081425', land: '#102239', road: '#597ca6', outline: '#9fbbe8', selection: '#ffc192', missing: '#566477', unmeasured: '#31445d' };

export function mapPixelRatio(view: Window | null) {
  return Math.min(view?.devicePixelRatio ?? 1, 2);
}
