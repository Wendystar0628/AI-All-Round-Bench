// 水槽几何：网格尺寸、地形（JS 与 WGSL 两份同式实现）
export const DX = 0.016;
export const NX = 264, NY = 84, NZ = 64;
export const LX = NX * DX, LY = NY * DX, LZ = NZ * DX;
export const WATER0 = 0.55;          // 静水深度 m
export const PADDLE0 = 0.36;         // 推板静止位置
export const RB = 0.08;              // 小球半径
export const MAXB = 64;
export const PPC = 8;

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export function terrainH(x, z) {
  const up = ss(1.62, 2.92, x + 0.10 * Math.sin(z * 3.1));
  const down = 1 - ss(3.22, 3.80, x + 0.06 * Math.cos(z * 5.0));
  const ch = ss(0.10, 0.40, z + 0.05 * Math.sin(x * 5.0));
  const H = mix(0.10, 0.315, ch);
  return 0.045 + H * up * down + 0.0045 * Math.sin(x * 21.0 + 1.6 * Math.sin(z * 7.0)) * (1 - 0.6 * up);
}
export function sdTerrain(x, y, z) {
  const d1 = (y - terrainH(x, z)) * 0.93;
  const rock = (cx, cy, cz, rx, ry, rz) => {
    const qx = (x - cx) / rx, qy = (y - cy) / ry, qz = (z - cz) / rz;
    const l = Math.hypot(qx, qy, qz);
    const l2 = Math.hypot(qx / rx, qy / ry, qz / rz);
    const b = 0.012 * Math.sin(x * 23 + y * 9) * Math.sin(z * 26 + y * 13) + 0.008 * Math.sin(y * 31 + x * 17);
    return l * (l - 1) / Math.max(l2, 1e-4) + b;
  };
  const d2 = rock(3.20, 0.26, 0.235, 0.215, 0.36, 0.165);
  const d3 = rock(2.86, 0.16, 0.13, 0.15, 0.20, 0.11);
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  return smin(smin(d1, d2, 0.05), d3, 0.05);
}

export const geomWGSL = /* wgsl */`
const DX: f32 = ${DX};
const NX: i32 = ${NX}; const NY: i32 = ${NY}; const NZ: i32 = ${NZ};
const LX: f32 = ${LX}; const LY: f32 = ${LY}; const LZ: f32 = ${LZ};
const SX: i32 = ${NX + 1}; const SY: i32 = ${NY + 1}; const SZ: i32 = ${NZ + 1};
const RB: f32 = ${RB};
fn nid(i: i32, j: i32, k: i32) -> i32 { return i + SX * (j + SY * k); }
fn terrainH(x: f32, z: f32) -> f32 {
  let up = smoothstep(1.62, 2.92, x + 0.10 * sin(z * 3.1));
  let down = 1.0 - smoothstep(3.22, 3.80, x + 0.06 * cos(z * 5.0));
  let ch = smoothstep(0.10, 0.40, z + 0.05 * sin(x * 5.0));
  let H = mix(0.10, 0.315, ch);
  return 0.045 + H * up * down + 0.0045 * sin(x * 21.0 + 1.6 * sin(z * 7.0)) * (1.0 - 0.6 * up);
}
fn sdRock(p: vec3f, c: vec3f, r: vec3f) -> f32 {
  let q = (p - c) / r; let l = length(q); let l2 = length(q / r);
  let b = 0.012 * sin(p.x * 23.0 + p.y * 9.0) * sin(p.z * 26.0 + p.y * 13.0) + 0.008 * sin(p.y * 31.0 + p.x * 17.0);
  return l * (l - 1.0) / max(l2, 1e-4) + b;
}
fn sminT(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
fn sdRocks(p: vec3f) -> f32 {
  return min(sdRock(p, vec3f(3.20, 0.26, 0.235), vec3f(0.215, 0.36, 0.165)), sdRock(p, vec3f(2.86, 0.16, 0.13), vec3f(0.15, 0.20, 0.11)));
}
fn sdTerrain(p: vec3f) -> f32 {
  let d1 = (p.y - terrainH(p.x, p.z)) * 0.93;
  let d2 = sdRock(p, vec3f(3.20, 0.26, 0.235), vec3f(0.215, 0.36, 0.165));
  let d3 = sdRock(p, vec3f(2.86, 0.16, 0.13), vec3f(0.15, 0.20, 0.11));
  return sminT(sminT(d1, d2, 0.05), d3, 0.05);
}
fn nTerrain(p: vec3f) -> vec3f {
  let e = 0.004;
  let d = sdTerrain(p);
  return normalize(vec3f(sdTerrain(p + vec3f(e, 0, 0)) - d, sdTerrain(p + vec3f(0, e, 0)) - d, sdTerrain(p + vec3f(0, 0, e)) - d));
}
struct Ball { p: vec3f, r: f32, v: vec3f, rho: f32, w: vec3f, on: f32, q: vec4f, m: vec4f }; // m: 浸没比, 组号, 入水速度事件, 碰撞事件
`;
