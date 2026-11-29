// Cividis-inspired sequential colours. Lightness increases with the value in both themes.
export const scoreColors = ['#354565', '#636b76', '#929078', '#c4b36c', '#f5da55'] as const;
export const scoreStops = scoreColors.map((color, index) => [index * 25, color] as const);
export const heatStops = [[0, 'rgba(53, 69, 101, 0)'], [.12, scoreColors[0]], [.34, scoreColors[1]], [.56, scoreColors[2]], [.78, scoreColors[3]], [1, scoreColors[4]]] as const;

export const lightBasemap = { water: '#dce7ed', land: '#f0f2ef', road: '#8a9a9f', outline: '#34475d', missing: '#aca5b8', unmeasured: '#c5cfbf' };
export const darkBasemap = { water: '#101c29', land: '#273540', road: '#81929d', outline: '#e0eaf0', missing: '#8d829e', unmeasured: '#adb7a9' };

export function mapPixelRatio(view: Window | null) {
  return Math.min(view?.devicePixelRatio ?? 1, 2);
}
