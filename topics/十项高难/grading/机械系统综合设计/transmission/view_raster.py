"""Orthographic, CPU-only solid view. Meshes are for display, never measurement."""

from __future__ import annotations

import math

import numpy as np
from numba import njit


@njit
def _triangles(points, triangles, idx, depth, ids, normals, cut):
    """Z-buffer using integer pixel centers in screen coordinates, +Z toward eye."""
    height, width = depth.shape
    for t in range(len(triangles)):
        a, b, c = triangles[t]
        x, y, z, s = points[a]
        x1, y1, z1, s1 = points[b]
        x2, y2, z2, s2 = points[c]
        if cut and max(s, s1, s2) < 0:
            continue
        x0, xn = max(0, math.ceil(min(x, x1, x2))), min(width - 1, math.floor(max(x, x1, x2)))
        y0, yn = max(0, math.ceil(min(y, y1, y2))), min(height - 1, math.floor(max(y, y1, y2)))
        if xn < x0 or yn < y0:
            continue
        bx, by, bz = x1 - x, y1 - y, z1 - z
        cx, cy, cz = x2 - x, y2 - y, z2 - z
        area = bx * cy - by * cx
        # Screen Y is reversed. A positive area therefore faces away.
        if abs(area) < 1e-12 or (area > 0 and not cut):
            continue
        nx, ny, nz = bz * cy - by * cz, bz * cx - bx * cz, -area
        length = math.sqrt(nx * nx + ny * ny + nz * nz)
        nx /= length
        ny /= length
        nz /= length
        # After clipping, a first *exit* hit means the ray starts inside
        # the solid at the cut plane. Shade that part of the plane as a cap.
        code = -idx if area > 0 else idx
        u, v, p, q = cy / area, -cx / area, -by / area, bx / area
        for j in range(y0, yn + 1):
            row_b = (j - y) * v
            row_c = (j - y) * q
            for i in range(x0, xn + 1):
                wb = (i - x) * u + row_b
                wc = (i - x) * p + row_c
                if wb < -1e-9 or wc < -1e-9 or wb + wc > 1 + 1e-9:
                    continue
                if cut and s + wb * (s1 - s) + wc * (s2 - s) < 0:
                    continue
                hit = z + wb * bz + wc * cz
                if hit <= depth[j, i]:
                    continue
                depth[j, i] = hit
                ids[j, i] = code
                normals[j, i, 0] = nx
                normals[j, i, 1] = ny
                normals[j, i, 2] = nz


@njit
def _merge_cut(
    local_depth, local_ids, local_normals, depth, ids, normals, cap, left, top, right, bottom
):
    # Classify a clipping-plane hit separately for each solid. In an assembled
    # bore and shaft the two coincident sides can have opposite orientations.
    for j in range(top, bottom):
        for i in range(left, right):
            code = local_ids[j, i]
            if not code:
                continue
            z = cap[0] * i + cap[1] * j + cap[2] if code < 0 else local_depth[j, i]
            if z > depth[j, i]:
                depth[j, i] = z
                ids[j, i] = code
                for k in range(3):
                    normals[j, i, k] = local_normals[j, i, k]
            local_ids[j, i] = 0
            local_depth[j, i] = -np.inf


@njit
def _shade(depth, ids, normals, palette, scale, background):
    height, width = depth.shape
    result = background.copy()
    for j in range(height):
        for i in range(width):
            code = ids[j, i]
            if code == 0:
                continue
            nx, ny, nz = normals[j, i]
            edge, occlusion = 0.0, 0.0
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1)):
                u, v = i + dx, j + dy
                if 0 <= u < width and 0 <= v < height and (dx == 0 or dy == 0):
                    other = ids[v, u]
                    if other != code:
                        edge = max(edge, 0.48 if other == 0 else 0.36)
                    elif code > 0:
                        dot = nx * normals[v, u, 0] + ny * normals[v, u, 1] + nz * normals[v, u, 2]
                        if dot < 0.84 or abs(depth[v, u] - depth[j, i]) * nz > 3:
                            edge = max(edge, 0.31)
                if code < 0:
                    continue
                # Small contact shadows approximated from nearby depth. A
                # flat sloping face should not shade itself.
                for r in (3, 10, 26):
                    d = r * scale
                    u, v = i + dx * d, j + dy * d
                    if 0 <= u < width and 0 <= v < height and ids[v, u] != 0:
                        dz = depth[v, u] - depth[j, i]
                        rise = (dx * nx - dy * ny) * d + dz * nz
                        if rise > 0.15 * d:
                            occlusion += min(1.0, rise / d) / (1 + abs(dz) / (5 * d))
            if code < 0:
                # Cap stripes are in screen space, independent of zoom.
                light, high = (0.68, 38) if (i + j) % (13 * scale) < 2 * scale else (0.62, 91)
            else:
                key = max(0.0, -0.38 * nx + 0.61 * ny + 0.69 * nz)
                spec = max(0.0, -0.212 * nx + 0.336 * ny + 0.917 * nz) ** 32
                rim = (1.0 - max(0.0, nz)) ** 2
                light = 0.49 + 0.62 * key + 0.09 * ny
                high = 21 * key * key + 38 * spec + 27 * rim
            factor = (1 - edge) * max(0.58, 1.0 - occlusion * 0.031)
            for k in range(3):
                result[j, i, k] = min(
                    255, max(0, round((palette[abs(code), k] * light + high) * factor))
                )
    return result


def render_solids(projected, background, cap, scale):
    """Yield a rendered RGB array and counts of visible pixels per solid."""
    height, width = background.shape[:2]
    depth = np.full((height, width), -np.inf, dtype=np.float32)
    ids = np.zeros((height, width), dtype=np.int32)
    normals = np.empty((height, width, 3), dtype=np.float32)
    if cap is not None:
        transient = depth.copy(), ids.copy(), np.empty_like(normals)
    palette = [(0, 0, 0)]
    for idx, (points, triangles, color) in enumerate(projected, 1):
        palette.append(color)
        if cap is None:
            _triangles(points, triangles, idx, depth, ids, normals, False)
        elif points[:, 3].max() >= 0:
            lo = np.maximum(np.floor(points[:, :2].min(0)), 0).astype(int)
            hi = np.minimum(np.ceil(points[:, :2].max(0)) + 1, [width, height]).astype(int)
            if np.all(hi > lo):
                _triangles(points, triangles, idx, *transient, True)
                _merge_cut(*transient, depth, ids, normals, np.asarray(cap), *lo, *hi)
    rgb = _shade(depth, ids, normals, np.asarray(palette, dtype=np.float64), scale, background)
    return rgb, np.bincount(np.abs(ids).ravel(), minlength=len(palette))[1:]
