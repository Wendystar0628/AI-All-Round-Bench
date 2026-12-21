// Raw WebGL2 renderer: voxel cuboids, HDR scene target, bloom, additive FX and shields.
import { m4Identity, m4Mul, m4Perspective, m4LookAt, TAU, clamp, lerp } from './math.js';

export const MAX_LIGHTS = 12;

// ---------------------------------------------------------------------------
// Geometry / data builders
// ---------------------------------------------------------------------------
export class MeshBuilder {
  constructor() {
    this.data = [];
    this.count = 0;
  }
  box(x, y, z, sx, sy, sz, color, emissive = 0, metal = 0.28, rough = 0.58, grid = 1) {
    if (sx <= 0 || sy <= 0 || sz <= 0) return;
    this.data.push(x, y, z, sx, sy, sz, color[0], color[1], color[2], emissive, metal, rough, grid);
    this.count++;
  }
  symBox(x, y, z, sx, sy, sz, color, emissive = 0, metal = 0.28, rough = 0.58, grid = 1) {
    this.box(x, y, z, sx, sy, sz, color, emissive, metal, rough, grid);
    if (x !== 0) this.box(-x, y, z, sx, sy, sz, color, emissive, metal, rough, grid);
  }
  build(engine) {
    const arr = new Float32Array(this.data);
    return engine.createMesh(arr, this.count);
  }
}

export class DynBatch {
  constructor(capacity = 14000) {
    this.capacity = capacity;
    this.floats = new Float32Array(capacity * 13);
    this.count = 0;
  }
  reset() {
    this.count = 0;
  }
  add(x, y, z, sx, sy, sz, color, emissive = 0, metal = 0.25, rough = 0.6, grid = 1) {
    if (this.count >= this.capacity) return;
    const i = this.count * 13;
    const f = this.floats;
    f[i] = x; f[i + 1] = y; f[i + 2] = z;
    f[i + 3] = sx; f[i + 4] = sy; f[i + 5] = sz;
    f[i + 6] = color[0]; f[i + 7] = color[1]; f[i + 8] = color[2];
    f[i + 9] = emissive; f[i + 10] = metal; f[i + 11] = rough; f[i + 12] = grid;
    this.count++;
  }
  // Add a real cuboid rotated by a rigid matrix (composed from 8 corner AABB would be
  // too coarse, so this is reserved for nearly axis-aligned boxes).
  addAt(m, x, y, z, sx, sy, sz, color, emissive = 0, metal = 0.25, rough = 0.6, grid = 1) {
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
    this.add(wx, wy, wz, sx, sy, sz, color, emissive, metal, rough, grid);
  }
}

// Camera-facing additive ribbons / sprites. Triangles with (pos3, color4, uv4).
export class FXBatch {
  constructor(capacityVerts = 180000) {
    this.capacity = capacityVerts;
    this.data = new Float32Array(capacityVerts * 11);
    this.vcount = 0;
  }
  reset() {
    this.vcount = 0;
  }
  _push(x, y, z, c, u, v, mode, param) {
    if (this.vcount >= this.capacity) return;
    const i = this.vcount * 11;
    const d = this.data;
    d[i] = x; d[i + 1] = y; d[i + 2] = z;
    d[i + 3] = c[0]; d[i + 4] = c[1]; d[i + 5] = c[2]; d[i + 6] = c[3];
    d[i + 7] = u; d[i + 8] = v; d[i + 9] = mode; d[i + 10] = param;
    this.vcount++;
  }
  _quad(ax, ay, az, ac, au, av, bx, by, bz, bc, bu, bv, cx, cy, cz, cc, cu, cv, dx, dy, dz, dc, du, dv, mode, param) {
    this._push(ax, ay, az, ac, au, av, mode, param);
    this._push(bx, by, bz, bc, bu, bv, mode, param);
    this._push(cx, cy, cz, cc, cu, cv, mode, param);
    this._push(ax, ay, az, ac, au, av, mode, param);
    this._push(cx, cy, cz, cc, cu, cv, mode, param);
    this._push(dx, dy, dz, dc, du, dv, mode, param);
  }
  ribbon(cam, a, b, wa, wb, ca, cb, mode = 0, param = 1.5) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const mx = (a[0] + b[0]) * 0.5, my = (a[1] + b[1]) * 0.5, mz = (a[2] + b[2]) * 0.5;
    let vx = cam[0] - mx, vy = cam[1] - my, vz = cam[2] - mz;
    // side = normalize(cross(dir, toCam))
    let sx = dy * vz - dz * vy;
    let sy = dz * vx - dx * vz;
    let sz = dx * vy - dy * vx;
    let sl = Math.hypot(sx, sy, sz);
    if (sl < 1e-5) {
      // Looking exactly down the ribbon: pick any consistent perpendicular.
      sx = 1; sy = 0; sz = 0; sl = 1;
    }
    sx /= sl; sy /= sl; sz /= sl;
    const a0 = [a[0] - sx * wa * 0.5, a[1] - sy * wa * 0.5, a[2] - sz * wa * 0.5];
    const a1 = [a[0] + sx * wa * 0.5, a[1] + sy * wa * 0.5, a[2] + sz * wa * 0.5];
    const b0 = [b[0] - sx * wb * 0.5, b[1] - sy * wb * 0.5, b[2] - sz * wb * 0.5];
    const b1 = [b[0] + sx * wb * 0.5, b[1] + sy * wb * 0.5, b[2] + sz * wb * 0.5];
    this._quad(
      a0[0], a0[1], a0[2], ca, 0, 0,
      b0[0], b0[1], b0[2], cb, 0, 1,
      b1[0], b1[1], b1[2], cb, 1, 1,
      a1[0], a1[1], a1[2], ca, 1, 0,
      mode, param
    );
  }
  // Camera-aligned axis sprite.
  sprite(cam, pos, sx, sy, color, mode = 1, param = 1.5, angle = 0) {
    const rx = cam.right, uy = cam.up;
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const ax = (rx[0] * ca + uy[0] * sa) * sx * 0.5;
    const ay = (rx[1] * ca + uy[1] * sa) * sx * 0.5;
    const az = (rx[2] * ca + uy[2] * sa) * sx * 0.5;
    const bx = (-rx[0] * sa + uy[0] * ca) * sy * 0.5;
    const by = (-rx[1] * sa + uy[1] * ca) * sy * 0.5;
    const bz = (-rx[2] * sa + uy[2] * ca) * sy * 0.5;
    const p = pos;
    const p0 = [p[0] - ax - bx, p[1] - ay - by, p[2] - az - bz];
    const p1 = [p[0] + ax - bx, p[1] + ay - by, p[2] + az - bz];
    const p2 = [p[0] + ax + bx, p[1] + ay + by, p[2] + az + bz];
    const p3 = [p[0] - ax + bx, p[1] - ay + by, p[2] - az + bz];
    this._quad(
      p0[0], p0[1], p0[2], color, 0, 0,
      p1[0], p1[1], p1[2], color, 1, 0,
      p2[0], p2[1], p2[2], color, 1, 1,
      p3[0], p3[1], p3[2], color, 0, 1,
      mode, param, angle
    );
  }
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------
const VOXEL_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 i_pos;
layout(location=2) in vec3 i_size;
layout(location=3) in vec3 i_color;
layout(location=4) in vec4 i_params;
layout(location=5) in vec3 a_norm;
uniform mat4 u_viewProj;
uniform mat4 u_model;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_onormal;
out vec3 v_voxel;
out vec3 v_color;
out vec4 v_params;
void main() {
  vec3 lp = i_pos + a_pos * i_size;
  vec4 wp = u_model * vec4(lp, 1.0);
  v_world = wp.xyz;
  v_onormal = a_norm;
  v_normal = mat3(u_model) * a_norm;
  v_voxel = lp;
  v_color = i_color;
  v_params = i_params;
  gl_Position = u_viewProj * wp;
}`;

const VOXEL_FS = `#version 300 es
precision highp float;
in vec3 v_world;
in vec3 v_normal;
in vec3 v_onormal;
in vec3 v_voxel;
in vec3 v_color;
in vec4 v_params;
uniform vec3 u_camPos;
uniform vec3 u_sunDir;
uniform vec3 u_sunColor;
uniform vec3 u_fillDir;
uniform vec3 u_fillColor;
uniform vec3 u_skyColor;
uniform vec3 u_groundColor;
uniform vec3 u_fogColor;
uniform float u_fogDensity;
uniform vec3 u_lightPos[12];
uniform vec3 u_lightColor[12];
uniform float u_lightRadius[12];
uniform int u_lightCount;
uniform float u_ambientScale;
uniform float u_emitScale;
uniform float u_rimScale;
out vec4 fragColor;

void main() {
  vec2 guv;
  vec3 an = abs(v_onormal);
  if (an.x > 0.5) guv = v_voxel.yz;
  else if (an.y > 0.5) guv = v_voxel.xz;
  else guv = v_voxel.xy;
  vec2 fw = fwidth(guv);
  vec2 gd = abs(fract(guv + 0.5) - 0.5);
  float line = 1.0 - smoothstep(0.0, max(fw.x, fw.y) * 1.15 + 0.014, min(gd.x, gd.y));
  float gfade = clamp(1.0 - max(fw.x, fw.y) * 2.2, 0.0, 1.0);
  float gridMask = 1.0 - line * gfade * 0.27 * v_params.w;

  vec3 base = v_color * gridMask;
  vec3 N = normalize(v_normal);
  vec3 V = normalize(u_camPos - v_world);
  float rough = clamp(v_params.z, 0.08, 1.0);
  float metal = clamp(v_params.y, 0.0, 1.0);
  float emit = v_params.x;

  float ndl = max(dot(N, u_sunDir), 0.0);
  vec3 H = normalize(u_sunDir + V);
  float ndh = max(dot(N, H), 0.0);
  float specPow = mix(150.0, 10.0, rough);
  float spec = pow(ndh, specPow) * (0.22 + 0.78 * metal) * (0.35 + 0.65 * ndl);

  vec3 amb = mix(u_groundColor, u_skyColor, N.y * 0.5 + 0.5);
  vec3 col = base * amb * u_ambientScale;
  col += base * u_sunColor * ndl * mix(1.0, 0.58, metal);
  float ndf = max(dot(N, u_fillDir), 0.0);
  col += base * u_fillColor * ndf * mix(1.0, 0.72, metal);
  col += mix(vec3(1.0), base, metal * 0.8) * u_sunColor * spec * 1.35;

  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.6);
  col += u_skyColor * rim * u_rimScale * (0.22 + 0.78 * base);

  for (int i = 0; i < u_lightCount; i++) {
    vec3 Lv = u_lightPos[i] - v_world;
    float d = length(Lv);
    vec3 L = Lv / max(d, 1e-4);
    float att = clamp(1.0 - d / u_lightRadius[i], 0.0, 1.0);
    att *= att;
    float nl = max(dot(N, L), 0.0);
    col += base * u_lightColor[i] * (nl * att * 1.65) * mix(1.0, 0.62, metal);
    vec3 H2 = normalize(L + V);
    float sp = pow(max(dot(N, H2), 0.0), specPow);
    col += mix(vec3(1.0), base, metal * 0.8) * u_lightColor[i] * (sp * att * (0.18 + 0.82 * metal) * 1.15);
  }

  col += base * emit * u_emitScale;
  float fog = 1.0 - exp(-length(v_world - u_camPos) * u_fogDensity);
  col = mix(col, u_fogColor, clamp(fog, 0.0, 0.93));
  fragColor = vec4(col, 1.0);
}`;

const BG_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_ndc;
out vec2 v_ndc;
out vec2 v_uv;
void main() {
  v_ndc = a_ndc;
  v_uv = a_ndc * 0.5 + 0.5;
  gl_Position = vec4(a_ndc, 0.9999, 1.0);
}`;

const BG_FS = `#version 300 es
precision highp float;
in vec2 v_ndc;
in vec2 v_uv;
uniform vec3 u_camRight;
uniform vec3 u_camUp;
uniform vec3 u_camFwd;
uniform float u_tanHalf;
uniform float u_aspect;
uniform float u_phase;
uniform float u_starGain;
out vec4 fragColor;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1,0,0));
  float n010 = hash13(i + vec3(0,1,0));
  float n110 = hash13(i + vec3(1,1,0));
  float n001 = hash13(i + vec3(0,0,1));
  float n101 = hash13(i + vec3(1,0,1));
  float n011 = hash13(i + vec3(0,1,1));
  float n111 = hash13(i + vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y),
             mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * noise3(p);
    p = p * 2.03 + vec3(11.7, 3.1, 7.9);
    a *= 0.5;
  }
  return s;
}
vec3 starLayer(vec3 dir, float scale, float density, float gain, float phase, float tw) {
  vec3 p = dir * scale;
  vec3 ip = floor(p);
  vec3 fp = fract(p) - 0.5;
  vec3 rnd = vec3(hash13(ip + 1.3), hash13(ip + 27.1), hash13(ip + 53.7));
  float present = step(1.0 - density, rnd.x);
  vec3 off = (vec3(hash13(ip + 91.7), hash13(ip + 13.3), hash13(ip + 41.1)) - 0.5) * 0.62;
  float d = length(fp - off);
  float core = pow(max(0.0, 1.0 - d * 6.0), 3.0);
  float halo = pow(max(0.0, 1.0 - d * 2.8), 5.0) * 0.09;
  float twk = 0.72 + 0.28 * sin(phase * (17.0 + step(0.5, rnd.y) * 12.0) + rnd.z * 80.0) * tw;
  vec3 tint = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.78, 0.54), rnd.z);
  tint = mix(tint, vec3(0.8, 0.95, 1.0), step(0.8, rnd.y));
  return present * (core + halo) * gain * twk * tint;
}
vec3 galaxyDust(vec3 dir) {
  vec3 col = vec3(0.0);
  float n1 = fbm(dir * 2.25 + vec3(1.2, 0.6, 3.8));
  float n2 = fbm(dir * 4.6 + vec3(4.1, 1.7, 0.4));
  float n3 = fbm(dir * 8.5 + vec3(0.3, 6.2, 2.8));
  float band = exp(-pow((dir.y * 1.25 - dir.x * 0.18 + 0.13 * sin(dir.z * 3.2 + 0.7)) * 2.35, 2.0));
  col += vec3(0.022, 0.09, 0.16) * pow(n1, 1.9) * (0.9 + band * 2.1);
  col += vec3(0.26, 0.075, 0.17) * pow(n2, 3.2) * (0.55 + band * 1.2);
  col += vec3(0.015, 0.16, 0.15) * pow(n3, 3.4) * 0.8;
  col += vec3(0.30, 0.17, 0.07) * pow(max(n2 * n1 * 1.7, 0.0), 2.0) * band * 0.6;
  // dark dust lanes cut across the bright nebula
  float lane = smoothstep(0.42, 0.62, fbm(dir * 3.7 + vec3(8.0, 1.0, 3.0)));
  col *= mix(1.0, 0.25, lane * (0.35 + band * 0.65));
  return col;
}
void main() {
  vec3 dir = normalize(u_camFwd + u_camRight * (v_ndc.x * u_tanHalf * u_aspect) + u_camUp * (v_ndc.y * u_tanHalf));

  vec3 col = mix(vec3(0.003, 0.006, 0.014), vec3(0.006, 0.014, 0.030), smoothstep(-0.9, 0.9, dir.y));
  col += galaxyDust(dir) * 0.46;

  // Stars, from fine dust to a few bright navigation stars.
  col += starLayer(dir, 235.0, 0.040, 0.46, u_phase, 0.35) * u_starGain;
  col += starLayer(dir, 138.0, 0.032, 0.85, u_phase, 0.65) * u_starGain;
  col += starLayer(dir, 72.0, 0.022, 1.65, u_phase, 1.0) * u_starGain;
  col += starLayer(dir, 33.0, 0.014, 3.0, u_phase, 1.0) * u_starGain;

  // A warm binary sun in the general direction of the key light.
  vec3 sunDir = normalize(vec3(-0.45, 0.62, 0.64));
  float sd = max(dot(dir, sunDir), 0.0);
  col += vec3(1.0, 0.52, 0.22) * pow(sd, 7.0) * 0.11;
  col += vec3(1.0, 0.72, 0.42) * pow(sd, 45.0) * 0.38;
  col += vec3(1.0, 0.88, 0.68) * pow(sd, 280.0) * 1.8;
  float sunDisc = smoothstep(0.99962, 0.99983, sd);
  col += vec3(1.0, 0.93, 0.8) * sunDisc * 9.0;

  // Huge banded planet with a rim-lit atmosphere, a fixed landmark on one side of the sky.
  vec3 pd = normalize(vec3(0.80, -0.48, -0.36));
  float ca = dot(dir, pd);
  if (ca > 0.955) {
    vec3 pu = normalize(cross(pd, vec3(0.0, 1.0, 0.0)));
    vec3 pv = cross(pd, pu);
    const float sinR = 0.204;
    vec2 quv = vec2(dot(dir, pu), dot(dir, pv)) / sinR;
    float rr = dot(quv, quv);
    if (rr < 1.07) {
      float zz = sqrt(max(1.0 - rr, 0.0));
      vec3 n = normalize(pu * quv.x + pv * quv.y + pd * zz);
      // The gas giant is lit by the system's key star from the camera side so its
      // banded atmosphere and terminator read clearly against the dark nebula.
      vec3 psun = normalize(vec3(0.80, 0.42, -0.42));
      float nl = dot(n, psun);
      float bands = 0.5 + 0.5 * sin(quv.y * 21.0 + fbm(n * 4.0 + 2.0) * 5.0);
      float clouds = fbm(n * 5.0 + vec3(3.0, 1.0, 7.0));
      vec3 pcol = mix(vec3(0.025, 0.068, 0.11), vec3(0.19, 0.32, 0.36), bands * 0.45 + clouds * 0.4);
      pcol += vec3(0.30, 0.19, 0.105) * bands * 0.24;
      float light = smoothstep(-0.15, 0.62, nl);
      pcol *= 0.035 + light * 0.86;
      float rimLight = pow(1.0 - zz, 3.0);
      pcol += vec3(0.12, 0.36, 0.48) * rimLight * (0.14 + 0.86 * max(nl, 0.0)) * 0.72;
      float mask = 1.0 - smoothstep(0.955, 1.0, rr);
      col = mix(col, pcol, mask);
      if (rr >= 0.955) {
        float halo = exp(-abs(rr - 0.99) * 40.0) * (1.0 - smoothstep(1.0, 1.08, rr));
        col += vec3(0.09, 0.27, 0.37) * halo * 0.28;
      }
    }
  }

  // Subtle drifting dust veil in the camera foreground.
  float veil = fbm(dir * 11.0 + vec3(0.0, 0.0, sin(u_phase) * 0.2));
  col += vec3(0.008, 0.013, 0.02) * pow(veil, 3.0);

  fragColor = vec4(max(col, 0.0), 1.0);
}`;

const FX_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec4 a_color;
layout(location=2) in vec4 a_uv;
uniform mat4 u_viewProj;
out vec4 v_color;
out vec4 v_uv;
void main() {
  v_color = a_color;
  v_uv = a_uv;
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
}`;

const FX_FS = `#version 300 es
precision highp float;
in vec4 v_color;
in vec4 v_uv;
out vec4 fragColor;
void main() {
  float u = v_uv.x;
  float v = v_uv.y;
  int mode = int(v_uv.z + 0.5);
  float p = v_uv.w;
  vec2 c = vec2(u - 0.5, v - 0.5) * 2.0;
  float a = 0.0;
  if (mode == 0) {
    float x = abs(c.x);
    a = pow(max(0.0, 1.0 - x), p);
  } else if (mode == 1) {
    float r = length(c);
    a = pow(max(0.0, 1.0 - r), p);
  } else if (mode == 2) {
    float r = length(c);
    a = exp(-pow((r - 0.80) / 0.085, 2.0)) + 0.10 * max(0.0, 1.0 - r);
  } else if (mode == 3) {
    float r = length(c);
    float ray = exp(-abs(c.x) * 26.0) * max(0.0, 1.0 - abs(c.y)) + exp(-abs(c.y) * 26.0) * max(0.0, 1.0 - abs(c.x));
    a = pow(max(0.0, 1.0 - r), p) * 0.85 + ray * 0.85;
  } else if (mode == 4) {
    vec2 q = abs(c);
    float r = max(q.x, q.y);
    a = pow(max(0.0, 1.0 - r), p);
  } else if (mode == 5) {
    // Soft diamond, useful for sparks and small hot debris glints.
    vec2 q = abs(c);
    float r = q.x + q.y;
    a = pow(max(0.0, 1.0 - r), p);
  } else {
    a = 0.0;
  }
  a *= v_color.a;
  if (a < 0.002) discard;
  fragColor = vec4(v_color.rgb * a, a);
}`;

const SHIELD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_norm;
uniform mat4 u_viewProj;
uniform mat4 u_model;
uniform vec3 u_radii;
out vec3 v_world;
out vec3 v_normal;
out vec3 v_unit;
void main() {
  v_unit = a_pos;
  vec4 wp = u_model * vec4(a_pos * u_radii, 1.0);
  v_world = wp.xyz;
  vec3 nl = normalize(a_pos / u_radii);
  v_normal = normalize(mat3(u_model) * nl);
  gl_Position = u_viewProj * wp;
}`;

const SHIELD_FS = `#version 300 es
precision highp float;
in vec3 v_world;
in vec3 v_normal;
in vec3 v_unit;
uniform vec3 u_camPos;
uniform vec3 u_color;
uniform vec3 u_color2;
uniform float u_phase;
uniform float u_act;
uniform float u_opacity;
uniform float u_seed;
out vec4 fragColor;
void main() {
  vec3 N = normalize(v_normal);
  vec3 V = normalize(u_camPos - v_world);
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - ndv, 2.35);
  float threshold = 1.32 - 2.64 * u_act;
  float reveal = smoothstep(threshold - 0.08, threshold + 0.08, v_unit.z);
  float wave = exp(-pow((v_unit.z - threshold) / 0.055, 2.0));
  float waveBroad = exp(-pow((v_unit.z - threshold) / 0.18, 2.0));
  // Flowing longitude/latitude lattice patterned from the fleet's shell strata.
  float lon = atan(v_unit.x, v_unit.z);
  float lat = asin(clamp(v_unit.y, -1.0, 1.0));
  float flow = sin(lon * 5.0 + lat * 2.5 + u_phase * 2.0 + u_seed);
  float latticeA = abs(sin(lat * 6.6 + flow * 0.55 + u_phase * 1.0 + u_seed * 1.7));
  float latticeB = abs(sin(lon * 6.0 - lat * 1.4 - u_phase * 1.0 + u_seed * 2.1));
  float lines = smoothstep(0.962, 1.0, latticeA) + smoothstep(0.972, 1.0, latticeB) * 0.8;
  float scan = smoothstep(0.985, 1.0, abs(sin(v_unit.y * 18.0 + v_unit.z * 7.0 + u_phase * 2.0 + u_seed * 2.0)));
  float ripple = 0.5 + 0.5 * sin(length(v_unit.xz) * 10.0 - u_phase * 3.0 + lat * 3.0 + u_seed);
  vec3 col = u_color * (0.030 + fres * 0.44 + pow(ripple, 7.0) * 0.06);
  col += u_color2 * (lines * 0.27 + scan * 0.10 + fres * lines * 0.18);
  col += u_color * (1.0 - fres) * 0.045;
  col += u_color2 * wave * 1.95 + vec3(1.0, 0.92, 0.78) * waveBroad * wave * 0.26;
  float alpha = reveal * u_opacity;
  // A thin reveal wave glows across the swept boundary, like an opening iris of light.
  col += u_color2 * wave * 0.85 * (1.0 - reveal) * u_opacity;
  float a = alpha * clamp(0.10 + fres * 0.68 + lines * 0.35 + scan * 0.18 + wave * 0.86, 0.0, 1.32) * 0.62;
  if (a < 0.002) discard;
  fragColor = vec4(col * a, a);
}`;

const FS_TRI_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_ndc;
out vec2 v_uv;
void main() {
  v_uv = a_ndc * 0.5 + 0.5;
  gl_Position = vec4(a_ndc, 0.0, 1.0);
}`;

const EXTRACT_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform float u_threshold;
uniform float u_gain;
uniform float u_avg;
out vec4 fragColor;
void main() {
  vec3 c;
  if (u_avg > 0.5) {
    c = texture(u_tex, v_uv + u_texel * vec2(-1.0, -1.0)).rgb;
    c += texture(u_tex, v_uv + u_texel * vec2(1.0, -1.0)).rgb;
    c += texture(u_tex, v_uv + u_texel * vec2(-1.0, 1.0)).rgb;
    c += texture(u_tex, v_uv + u_texel * vec2(1.0, 1.0)).rgb;
    c *= 0.25;
  } else {
    c = texture(u_tex, v_uv).rgb;
  }
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - u_threshold + 0.25, 0.0, 0.5);
  soft = soft * soft / 0.5;
  float k = max(soft, br - u_threshold) / max(br, 1e-4);
  fragColor = vec4(max(c * k, 0.0) * u_gain, 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_step;
out vec4 fragColor;
void main() {
  vec3 c = texture(u_tex, v_uv).rgb * 0.227027;
  c += texture(u_tex, v_uv + u_step * 1.384615).rgb * 0.316216;
  c += texture(u_tex, v_uv - u_step * 1.384615).rgb * 0.316216;
  c += texture(u_tex, v_uv + u_step * 3.230769).rgb * 0.070270;
  c += texture(u_tex, v_uv - u_step * 3.230769).rgb * 0.070270;
  fragColor = vec4(c, 1.0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_bloom0;
uniform sampler2D u_bloom1;
uniform sampler2D u_bloom2;
uniform float u_bloomStrength;
uniform float u_exposure;
uniform float u_vignette;
uniform float u_grain;
uniform float u_phase;
out vec4 fragColor;
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec3 scene = texture(u_scene, v_uv).rgb;
  vec3 bloom = texture(u_bloom0, v_uv).rgb * 0.56 + texture(u_bloom1, v_uv).rgb * 0.68 + texture(u_bloom2, v_uv).rgb * 0.76;
  vec3 col = scene + bloom * u_bloomStrength;
  col *= u_exposure;
  // Gentle filmic grade: lift cool shadows, keep warm highlights luminous.
  col = aces(col);
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, col * vec3(0.93, 1.01, 1.08), (1.0 - smoothstep(0.0, 0.45, lum)) * 0.35);
  col = mix(col, col * vec3(1.05, 1.0, 0.94), smoothstep(0.45, 1.0, lum) * 0.22);
  col = pow(col, vec3(1.0 / 2.2));
  vec2 q = v_uv - 0.5;
  float vig = 1.0 - u_vignette * pow(clamp(length(q) * 1.28, 0.0, 1.0), 2.2);
  col *= vig;
  float g = (hash12(gl_FragCoord.xy + fract(u_phase) * 71.0) - 0.5) * u_grain;
  col += g;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is required');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.programs = {};
    this.fbos = null;
    this.W = 1; this.H = 1;
    this._initGeometry();
    this._initPrograms();
    this._initDynamic();
    this._initPostState();
  }

  compile(vs, fs, name) {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        throw new Error(`Shader compile error (${name}): ${log}`);
      }
      return s;
    };
    const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs);
    const p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`Program link error (${name}): ${gl.getProgramInfoLog(p)}`);
    }
    gl.deleteShader(v); gl.deleteShader(f);
    return p;
  }

  _initPrograms() {
    const gl = this.gl;
    this.programs.voxel = this.compile(VOXEL_VS, VOXEL_FS, 'voxel');
    this.programs.bg = this.compile(BG_VS, BG_FS, 'background');
    this.programs.fx = this.compile(FX_VS, FX_FS, 'fx');
    this.programs.shield = this.compile(SHIELD_VS, SHIELD_FS, 'shield');
    this.programs.extract = this.compile(FS_TRI_VS, EXTRACT_FS, 'extract');
    this.programs.blur = this.compile(FS_TRI_VS, BLUR_FS, 'blur');
    this.programs.composite = this.compile(FS_TRI_VS, COMPOSITE_FS, 'composite');
    this.u = {};
    for (const key of Object.keys(this.programs)) this.u[key] = this._getUniforms(this.programs[key]);
  }

  _getUniforms(p) {
    const gl = this.gl;
    const out = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      out[name] = gl.getUniformLocation(p, info.name);
    }
    return out;
  }

  _initGeometry() {
    const gl = this.gl;
    // Unit cube: 36 vertices, position + normal.
    const faces = [
      { n: [1, 0, 0], a: [0, 1, 0], b: [0, 0, 1] },
      { n: [-1, 0, 0], a: [0, 1, 0], b: [0, 0, -1] },
      { n: [0, 1, 0], a: [0, 0, 1], b: [1, 0, 0] },
      { n: [0, -1, 0], a: [0, 0, -1], b: [1, 0, 0] },
      { n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0] },
      { n: [0, 0, -1], a: [-1, 0, 0], b: [0, 1, 0] },
    ];
    const verts = [];
    const push = (n, a, b, sa, sb) => {
      const p = [n[0] * 0.5 + a[0] * 0.5 * sa + b[0] * 0.5 * sb, n[1] * 0.5 + a[1] * 0.5 * sa + b[1] * 0.5 * sb, n[2] * 0.5 + a[2] * 0.5 * sa + b[2] * 0.5 * sb];
      verts.push(p[0], p[1], p[2], n[0], n[1], n[2]);
    };
    for (const f of faces) {
      push(f.n, f.a, f.b, -1, -1);
      push(f.n, f.a, f.b, 1, -1);
      push(f.n, f.a, f.b, 1, 1);
      push(f.n, f.a, f.b, -1, -1);
      push(f.n, f.a, f.b, 1, 1);
      push(f.n, f.a, f.b, -1, 1);
    }
    this.cubeVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    // Fullscreen triangle.
    this.fsVAO = gl.createVertexArray();
    gl.bindVertexArray(this.fsVAO);
    this.fsVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fsVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // UV sphere for energy shields.
    const lat = 18, lon = 28;
    const sv = [], si = [];
    for (let y = 0; y <= lat; y++) {
      const v = y / lat;
      const phi = v * Math.PI;
      const sy = Math.cos(phi);
      const sr = Math.sin(phi);
      for (let x = 0; x <= lon; x++) {
        const u = x / lon;
        const th = u * TAU;
        const px = Math.cos(th) * sr;
        const pz = Math.sin(th) * sr;
        sv.push(px, sy, pz, px, sy, pz);
      }
    }
    for (let y = 0; y < lat; y++) {
      for (let x = 0; x < lon; x++) {
        const a = y * (lon + 1) + x;
        const b = a + 1;
        const c = a + (lon + 1);
        const d = c + 1;
        si.push(a, b, c, b, d, c);
      }
    }
    this.shieldVAO = gl.createVertexArray();
    gl.bindVertexArray(this.shieldVAO);
    this.shieldVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shieldVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sv), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.shieldIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.shieldIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(si), gl.STATIC_DRAW);
    this.shieldCount = si.length;
    gl.bindVertexArray(null);

    // FX stream buffer.
    this.fxVAO = gl.createVertexArray();
    gl.bindVertexArray(this.fxVAO);
    this.fxVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVBO);
    gl.bufferData(gl.ARRAY_BUFFER, 11 * 4 * 180000, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 44, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 44, 28);
    gl.bindVertexArray(null);
  }

  _initDynamic() {
    const gl = this.gl;
    // Dynamic voxel batch.
    const cap = 16000;
    this.dynCap = cap;
    this.dynData = new Float32Array(cap * 13);
    this.dynVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVBO);
    gl.bufferData(gl.ARRAY_BUFFER, cap * 13 * 4, gl.DYNAMIC_DRAW);
    this.dynVAO = this._makeInstancedVAO(this.dynVBO);
  }

  _makeInstancedVAO(instVBO) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVBO);
    const stride = 52;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 12);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 3, gl.FLOAT, false, stride, 24);
    gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, stride, 36);
    gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);
    return vao;
  }

  createMesh(floats, count) {
    const gl = this.gl;
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, floats, gl.STATIC_DRAW);
    const vao = this._makeInstancedVAO(vbo);
    return { vao, vbo, count };
  }

  _initPostState() {
    this.scene = null;
    this.levels = [];
  }

  _makeTarget(w, h, withDepth = false) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.hdr) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let depthRB = null;
    if (withDepth) {
      depthRB = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
    }
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      console.warn('FBO incomplete', w, h, status.toString(16), 'hdr', this.hdr);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, depthRB, w, h };
  }

  _destroyTarget(t) {
    if (!t) return;
    const gl = this.gl;
    if (t.fbo) gl.deleteFramebuffer(t.fbo);
    if (t.tex) gl.deleteTexture(t.tex);
    if (t.depthRB) gl.deleteRenderbuffer(t.depthRB);
  }

  resize(cssW, cssH) {
    const gl = this.gl;
    cssW = Math.max(1, Math.floor(cssW || 1280));
    cssH = Math.max(1, Math.floor(cssH || 720));
    // Supersample modestly for crisp voxel edges; cap backing size near 4K.
    const targetPixels = 3.3e6;
    let scale = Math.min(1.5, Math.max(1.0, Math.sqrt(targetPixels / (cssW * cssH))));
    const cap = Math.min(3840 / cssW, 2160 / cssH);
    scale = Math.min(scale, Math.max(0.5, cap));
    scale = Math.min(scale, this.maxTex / cssW, this.maxTex / cssH);
    const W = Math.max(2, Math.round(cssW * scale));
    const H = Math.max(2, Math.round(cssH * scale));
    if (this.fbos && W === this.W && H === this.H) return { W, H, scale };
    this.W = W; this.H = H; this.scale = scale;
    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';

    if (this.fbos) {
      this._destroyTarget(this.fbos.scene);
      for (const l of this.levels) {
        this._destroyTarget(l.a); this._destroyTarget(l.b);
      }
    }
    this.fbos = { scene: this._makeTarget(W, H, true) };
    this.levels = [];
    let w = W, h = H;
    const dims = [];
    for (let i = 0; i < 3; i++) {
      w = Math.max(2, Math.floor(w / 2));
      h = Math.max(2, Math.floor(h / 2));
      const lv = { w, h, a: this._makeTarget(w, h), b: this._makeTarget(w, h) };
      this.levels.push(lv);
      dims.push([w, h]);
    }
    this.bloomDims = dims;
    return { W, H, scale };
  }

  // ---- per-frame scene setup -------------------------------------------------
  beginScene(camera, env = {}) {
    const gl = this.gl;
    this.camera = camera;
    this.env = env;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbos.scene.fbo);
    gl.viewport(0, 0, this.W, this.H);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Background sky pass.
    gl.useProgram(this.programs.bg);
    const ub = this.u.bg;
    gl.uniform3fv(ub.u_camRight, camera.right);
    gl.uniform3fv(ub.u_camUp, camera.up);
    gl.uniform3fv(ub.u_camFwd, camera.fwd);
    gl.uniform1f(ub.u_tanHalf, Math.tan(camera.fov * 0.5));
    gl.uniform1f(ub.u_aspect, camera.aspect);
    gl.uniform1f(ub.u_phase, env.phase || 0);
    gl.uniform1f(ub.u_starGain, env.starGain === undefined ? 1 : env.starGain);
    gl.bindVertexArray(this.fsVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    // Voxels are opaque, so the blend state is disabled until the transparent pass.
    gl.disable(gl.BLEND);

    gl.useProgram(this.programs.voxel);
    const uv = this.u.voxel;
    gl.uniformMatrix4fv(uv.u_viewProj, false, camera.viewProj);
    gl.uniform3fv(uv.u_camPos, camera.eye);
    this.setVoxelEnvironment(env, []);
    this._voxelProgramActive = true;
  }

  // Update only the lighting/fog uniforms of the voxel program (keeps viewProj/camPos).
  setVoxelEnvironment(env, lights = []) {
    const gl = this.gl;
    gl.useProgram(this.programs.voxel);
    const uv = this.u.voxel;
    gl.uniform3fv(uv.u_sunDir, env.sunDir);
    gl.uniform3fv(uv.u_sunColor, env.sunColor);
    gl.uniform3fv(uv.u_fillDir, env.fillDir || [0, 1, 0]);
    gl.uniform3fv(uv.u_fillColor, env.fillColor || [0, 0, 0]);
    gl.uniform3fv(uv.u_skyColor, env.skyColor);
    gl.uniform3fv(uv.u_groundColor, env.groundColor);
    gl.uniform3fv(uv.u_fogColor, env.fogColor);
    gl.uniform1f(uv.u_fogDensity, env.fogDensity);
    gl.uniform1f(uv.u_ambientScale, env.ambientScale === undefined ? 1 : env.ambientScale);
    gl.uniform1f(uv.u_emitScale, env.emitScale === undefined ? 2.1 : env.emitScale);
    gl.uniform1f(uv.u_rimScale, env.rimScale === undefined ? 1 : env.rimScale);
    this.setLights(lights);
  }

  setLights(lights) {
    const gl = this.gl;
    const uv = this.u.voxel;
    const n = Math.min(MAX_LIGHTS, lights.length);
    const lp = new Float32Array(MAX_LIGHTS * 3);
    const lc = new Float32Array(MAX_LIGHTS * 3);
    const lr = new Float32Array(MAX_LIGHTS);
    for (let i = 0; i < n; i++) {
      const l = lights[i];
      lp[i * 3] = l.pos[0]; lp[i * 3 + 1] = l.pos[1]; lp[i * 3 + 2] = l.pos[2];
      lc[i * 3] = l.color[0]; lc[i * 3 + 1] = l.color[1]; lc[i * 3 + 2] = l.color[2];
      lr[i] = l.radius;
    }
    gl.uniform3fv(uv.u_lightPos, lp);
    gl.uniform3fv(uv.u_lightColor, lc);
    gl.uniform1fv(uv.u_lightRadius, lr);
    gl.uniform1i(uv.u_lightCount, n);
  }

  drawMesh(mesh, model, dynamic = false) {
    const gl = this.gl;
    if (!mesh || !mesh.count) return;
    gl.useProgram(this.programs.voxel);
    gl.uniformMatrix4fv(this.u.voxel.u_model, false, model);
    gl.bindVertexArray(mesh.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, mesh.count);
  }

  drawDynamic(batch) {
    if (!batch || !batch.count) return;
    const gl = this.gl;
    const floats = batch.floats.subarray(0, batch.count * 13);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVBO);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, floats);
    gl.useProgram(this.programs.voxel);
    gl.uniformMatrix4fv(this.u.voxel.u_model, false, IDENTITY);
    gl.bindVertexArray(this.dynVAO);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, batch.count);
  }

  // Draw shields. Each item: { model, radii, color, color2, phase, act, opacity, seed }.
  drawShields(items) {
    if (!items.length) return;
    const gl = this.gl;
    gl.useProgram(this.programs.shield);
    const us = this.u.shield;
    const cam = this.camera;
    gl.uniformMatrix4fv(us.u_viewProj, false, cam.viewProj);
    gl.uniform3fv(us.u_camPos, cam.eye);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.bindVertexArray(this.shieldVAO);
    for (const s of items) {
      gl.uniformMatrix4fv(us.u_model, false, s.model);
      gl.uniform3fv(us.u_radii, s.radii);
      gl.uniform3fv(us.u_color, s.color);
      gl.uniform3fv(us.u_color2, s.color2);
      gl.uniform1f(us.u_phase, s.phase);
      gl.uniform1f(us.u_act, s.act);
      gl.uniform1f(us.u_opacity, s.opacity);
      gl.uniform1f(us.u_seed, s.seed);
      gl.drawElements(gl.TRIANGLES, this.shieldCount, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  drawFX(fx) {
    const gl = this.gl;
    if (!fx || !fx.vcount) return;
    const floats = fx.data.subarray(0, fx.vcount * 11);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxVBO);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, floats);
    gl.useProgram(this.programs.fx);
    gl.uniformMatrix4fv(this.u.fx.u_viewProj, false, this.camera.viewProj);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.fxVAO);
    gl.drawArrays(gl.TRIANGLES, 0, fx.vcount);
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  finishScene(post = {}) {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);

    // 1. Bright extraction + blur chain for three nested bloom scales.
    let srcTex = this.fbos.scene.tex;
    let srcW = this.W, srcH = this.H;
    gl.useProgram(this.programs.extract);
    const ue = this.u.extract;
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(ue.u_tex, 0);
    for (let i = 0; i < this.levels.length; i++) {
      const lv = this.levels[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, lv.a.fbo);
      gl.viewport(0, 0, lv.w, lv.h);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform2f(ue.u_texel, 1 / srcW, 1 / srcH);
      gl.uniform1f(ue.u_threshold, i === 0 ? 1.08 : 0.0);
      gl.uniform1f(ue.u_gain, i === 0 ? 1.0 : 1.05);
      gl.uniform1f(ue.u_avg, i === 0 ? 0.0 : 1.0);
      gl.bindVertexArray(this.fsVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Separable blur, two iterations for a soft, wide halo.
      gl.useProgram(this.programs.blur);
      const ubl = this.u.blur;
      gl.uniform1i(ubl.u_tex, 0);
      for (let it = 0; it < 2; it++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, lv.b.fbo);
        gl.viewport(0, 0, lv.w, lv.h);
        gl.bindTexture(gl.TEXTURE_2D, lv.a.tex);
        gl.uniform2f(ubl.u_step, (1.0 + it * 0.55) / lv.w, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, lv.a.fbo);
        gl.viewport(0, 0, lv.w, lv.h);
        gl.bindTexture(gl.TEXTURE_2D, lv.b.tex);
        gl.uniform2f(ubl.u_step, 0, (1.0 + it * 0.55) / lv.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.useProgram(this.programs.extract);
      srcTex = lv.a.tex;
      srcW = lv.w; srcH = lv.h;
    }

    // 2. Composite to the canvas.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.W, this.H);
    gl.useProgram(this.programs.composite);
    const uc = this.u.composite;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fbos.scene.tex);
    gl.uniform1i(uc.u_scene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.levels[0].a.tex);
    gl.uniform1i(uc.u_bloom0, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.levels[1].a.tex);
    gl.uniform1i(uc.u_bloom1, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.levels[2].a.tex);
    gl.uniform1i(uc.u_bloom2, 3);
    gl.uniform1f(uc.u_bloomStrength, post.bloom === undefined ? 0.58 : post.bloom);
    gl.uniform1f(uc.u_exposure, post.exposure === undefined ? 0.96 : post.exposure);
    gl.uniform1f(uc.u_vignette, post.vignette === undefined ? 0.30 : post.vignette);
    gl.uniform1f(uc.u_grain, post.grain === undefined ? 0.018 : post.grain);
    gl.uniform1f(uc.u_phase, post.phase || 0);
    gl.bindVertexArray(this.fsVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }
}

const IDENTITY = m4Identity();

// Build a camera descriptor from eye/target/fov and viewport aspect.
export function makeCamera(eye, target, fovDeg, aspect, near = 1.5, far = 30000, roll = 0) {
  let up = [0, 1, 0];
  if (roll) {
    // Roll around the view axis: rotate up vector.
    const f = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
    const fl = Math.hypot(f[0], f[1], f[2]) || 1;
    const fn = [f[0] / fl, f[1] / fl, f[2] / fl];
    const r = [fn[2], 0, -fn[0]];
    const rl = Math.hypot(r[0], r[1], r[2]) || 1;
    const rn = [r[0] / rl, r[1] / rl, r[2] / rl];
    const un = [-fn[0] * fn[1], 1 - fn[1] * fn[1], -fn[2] * fn[1]];
    const ul = Math.hypot(un[0], un[1], un[2]) || 1;
    const upn = [un[0] / ul, un[1] / ul, un[2] / ul];
    up = [
      upn[0] * Math.cos(roll) + rn[0] * Math.sin(roll),
      upn[1] * Math.cos(roll) + rn[1] * Math.sin(roll),
      upn[2] * Math.cos(roll) + rn[2] * Math.sin(roll),
    ];
  }
  const view = m4LookAt(eye, target, up);
  const proj = m4Perspective((fovDeg * Math.PI) / 180, aspect, near, far);
  const viewProj = m4Mul(proj, view);
  // Extract camera basis (right, up, forward) from the view matrix rows.
  const right = [view[0], view[4], view[8]];
  const upv = [view[1], view[5], view[9]];
  const fwd = [-view[2], -view[6], -view[10]];
  return { eye, target, fov: (fovDeg * Math.PI) / 180, aspect, near, far, view, proj, viewProj, right, up: upv, fwd };
}
