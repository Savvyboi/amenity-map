"""A bounded visual raster of analytical access values; water remains transparent."""
import io
import json
from pathlib import Path
import numpy as np
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import find_objects, gaussian_filter, label
from shapely import contains_xy

MERCATOR = Transformer.from_crs(3067, 3857, always_xy=True)
FROM_MERCATOR = Transformer.from_crs(3857, 3067, always_xy=True)
TO_WGS = Transformer.from_crs(3857, 4326, always_xy=True)
THEME = json.loads((Path(__file__).resolve().parents[1] / 'src/map-theme.json').read_text())
STOPS = np.array([stop[0] for stop in THEME['stops']])
COLORS = np.array([[int(color[i:i+2], 16) for i in (1,3,5)] for _, color in THEME['stops']])


def make_surfaces(cell_values, land, grid_m=250):
    bounds = land.bounds
    corners = [MERCATOR.transform(x, y) for x, y in ((bounds[0], bounds[1]), (bounds[0], bounds[3]), (bounds[2], bounds[1]), (bounds[2], bounds[3]))]
    west, south = np.min(corners, axis=0)
    east, north = np.max(corners, axis=0)
    width = min(1200, max(128, int((east - west) / 100)))
    height = min(1500, max(128, int((north - south) / 100)))
    xx, yy = np.meshgrid(np.linspace(west, east, width), np.linspace(north, south, height))
    x, y = FROM_MERCATOR.transform(xx, yy)
    xi, yi = np.floor(x / grid_m).astype(int), np.floor(y / grid_m).astype(int)
    land_pixels = contains_xy(land, x, y)
    components, count = label(land_pixels)
    regions = find_objects(components)
    coordinates = [list(TO_WGS.transform(a, b)) for a, b in ((west, north), (east, north), (east, south), (west, south))]
    images = {}
    for group in ("access", "groceries", "errands", "health", "community", "food_drink", "recreation"):
        left, bottom, right, top = xi.min(), yi.min(), xi.max(), yi.max()
        lookup = np.full((top - bottom + 1, right - left + 1), np.nan)
        # Only existing analytical cells have a visual value; missing cells stay unknown.
        for (column, row), metrics in cell_values.items():
            metric = metrics.get(group)
            if metric is not None and left <= column <= right and bottom <= row <= top:
                lookup[row - bottom, column - left] = metric
        values = lookup[yi - bottom, xi - left]
        valid = np.isfinite(values) & land_pixels
        smooth = values.copy()
        # Smooth within separate land components only. Do not diffuse across water.
        for component, region in enumerate(regions, start=1):
            if region is None: continue
            mask = valid[region] & (components[region] == component)
            if not mask.any(): continue
            weights = gaussian_filter(mask.astype(float), THEME['smoothing_sigma'])
            numerator = gaussian_filter(np.where(mask, values[region], 0), THEME['smoothing_sigma'])
            smooth[region][mask] = numerator[mask] / np.maximum(weights[mask], 1e-12)
        rgba = np.zeros((height, width, 4), dtype=np.uint8)
        # A deterministic paper/terrain grain is visual only; no score or mask changes.
        grain = (np.sin(xx * .073 + yy * .041) + np.sin(xx * .019 - yy * .087)) * THEME['texture_strength'] / 2
        for channel in range(3): rgba[:, :, channel] = np.clip(np.interp(np.nan_to_num(smooth), STOPS, COLORS[:, channel]) + grain, 0, 255).astype(np.uint8)
        rgba[:, :, 3] = np.where(valid, THEME['surface_alpha'], 0).astype(np.uint8)
        buffer = io.BytesIO()
        Image.fromarray(rgba).save(buffer, format="PNG", optimize=True)
        images[group] = buffer.getvalue()
    return coordinates, images
