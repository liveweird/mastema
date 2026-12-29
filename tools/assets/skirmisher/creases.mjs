// Bind-pose ambient occlusion for the small folds of the sculpt.
import { cross, dot, normalise, sub } from '../pieces/mesh.mjs';

const REACH = 0.12;
const BIAS = 0.0015;
const SAMPLES = 16;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

// Evenly distributed in the projected disk, so rays near the normal count more.
const hemisphere = Array.from({ length: SAMPLES }, (_, i) => {
  const radius = Math.sqrt((i + 0.5) / SAMPLES);
  const angle = i * GOLDEN_ANGLE;
  return [radius * Math.cos(angle), radius * Math.sin(angle), Math.sqrt(1 - radius * radius)];
});

const cell = (coordinate) => Math.floor(coordinate / REACH);
const key = (x, y, z) => `${x},${y},${z}`;

// Index every triangle in reach of a cell so each point needs just one lookup.
function nearbyTriangles(positions, indices) {
  const grid = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const a = positions[indices[i]];
    const b = positions[indices[i + 1]];
    const c = positions[indices[i + 2]];
    const min = a.map((p, k) => Math.min(p, b[k], c[k]));
    const max = a.map((p, k) => Math.max(p, b[k], c[k]));
    const triangle = { a, b, c, e: sub(b, a), f: sub(c, a), min, max };
    const [left, bottom, back] = min.map((v) => cell(v - REACH));
    const [right, top, front] = max.map((v) => cell(v + REACH));
    for (let x = left; x <= right; x++) {
      for (let y = bottom; y <= top; y++) {
        for (let z = back; z <= front; z++) {
          const bucket = key(x, y, z);
          if (!grid.has(bucket)) grid.set(bucket, []);
          grid.get(bucket).push(triangle);
        }
      }
    }
  }
  return grid;
}

// Two-sided Möller–Trumbore test. The mesh contains deliberate thin shells.
function hit([dx, dy, dz], { e: [ex, ey, ez], f: [fx, fy, fz] }, tx, ty, tz, nearest) {
  const hx = dy * fz - dz * fy;
  const hy = dz * fx - dx * fz;
  const hz = dx * fy - dy * fx;
  const determinant = ex * hx + ey * hy + ez * hz;
  if (Math.abs(determinant) < 1e-10) return nearest;
  const inv = 1 / determinant;
  const u = (tx * hx + ty * hy + tz * hz) * inv;
  if (u < 0 || u > 1) return nearest;
  const qx = ty * ez - tz * ey;
  const qy = tz * ex - tx * ez;
  const qz = tx * ey - ty * ex;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < 0 || u + v > 1) return nearest;
  const distance = (fx * qx + fy * qy + fz * qz) * inv;
  return distance > BIAS && distance < nearest ? distance : nearest;
}

// Points are duplicated at UV seams and between the facets of a patch.
const sameCorner = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

function openness(point, normal, local) {
  const tangent = normalise(cross(Math.abs(normal[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0], normal));
  const across = cross(normal, tangent);
  const directions = hemisphere.map(([x, y, z]) =>
    normal.map((n, k) => tangent[k] * x + across[k] * y + n * z),
  );
  const origin = point.map((p, i) => p + BIAS * normal[i]);
  const nearest = new Float32Array(SAMPLES).fill(REACH);
  for (const triangle of local) {
    const { a, b, c, min, max } = triangle;
    if (sameCorner(a, point) || sameCorner(b, point) || sameCorner(c, point)) continue;
    const dx = Math.max(0, min[0] - origin[0], origin[0] - max[0]);
    const dy = Math.max(0, min[1] - origin[1], origin[1] - max[1]);
    const dz = Math.max(0, min[2] - origin[2], origin[2] - max[2]);
    if (dx * dx + dy * dy + dz * dz >= REACH * REACH) continue;

    const tx = origin[0] - a[0],
      ty = origin[1] - a[1],
      tz = origin[2] - a[2];
    for (let i = 0; i < SAMPLES; i++)
      nearest[i] = hit(directions[i], triangle, tx, ty, tz, nearest[i]);
  }
  // Fade each contribution continuously to zero at the end of its ray.
  return Math.min(1, nearest.reduce((sum, distance) => sum + distance, 0) / (REACH * SAMPLES));
}

/** The fraction of the local hemisphere seen from each corner, with nearby surfaces given most weight. */
export function exposureAt(positions, normals, indices) {
  const grid = nearbyTriangles(positions, indices);
  const corners = new Map();
  return Float32Array.from(positions, (point, i) => {
    const normal = normals[i];
    // UV seams and adjacent facets often have nearly identical normals. Keep
    // separate samples at hard edges, but give copies across seams the same value.
    const place = point.map((p) => Math.round(p * 1e5)).join(',');
    let samples = corners.get(place);
    const prior = samples?.find((other) => dot(normal, other.normal) >= 0.98);
    if (prior) return prior.value;
    if (!samples) corners.set(place, (samples = []));
    const local = grid.get(key(...point.map(cell))) ?? [];
    const value = openness(point, normal, local);
    samples.push({ normal, value });
    return value;
  });
}
