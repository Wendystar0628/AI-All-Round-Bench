import * as THREE from '../vendor/three/three.module.min.js';
import {
  TAU, clamp, lerp, mulberry32, canvasTexture, toon, basic, addBox, addCyl, addSphere, addGroup,
  addEdges, addOutline, mergeGeos, xform, PALETTE, roundRect, grunge,
} from './utils.js';
import { W } from './terrain.js';

/* ---------------------------------------------------------------- water shaders */
const WATER_VERT = /* glsl */`
  uniform mat4 uTexMatrix;
  varying vec3 vWorld;
  varying vec4 vRefl;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vRefl = uTexMatrix * vec4(wp.x, -wp.y, wp.z, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = /* glsl */`
  uniform sampler2D tReflect;
  uniform float uTime, uSun, uRain, uGust, uGustFront, uWind, uCloud, uReflStrength;
  varying vec3 vWorld;
  varying vec4 vRefl;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.1 + 5.3; a *= 0.5; }
    return v;
  }
  float rippleLayer(vec2 p, float t, float density, float scale){
    vec2 pp = p * scale;
    vec2 cell0 = floor(pp);
    float acc = 0.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 c = cell0 + vec2(float(i), float(j));
        float h = hash(c);
        if (h > density) continue;
        float rate = 0.50 + 0.25 * hash(c + 4.7);
        float ph = fract(t * rate + hash(c + 9.1) * 7.0);
        vec2 center = c + vec2(0.2 + 0.6 * hash(c + 2.3), 0.2 + 0.6 * hash(c + 6.1));
        float d = length(pp - center);
        float rad = ph * 0.52;
        float ring = smoothstep(0.07, 0.0, abs(d - rad)) * (1.0 - ph) * smoothstep(0.0, 0.08, ph);
        float ring2 = smoothstep(0.045, 0.0, abs(d - rad * 0.58)) * (1.0 - ph) * 0.55 * smoothstep(0.08, 0.2, ph);
        acc += ring + ring2;
      }
    }
    return acc;
  }

  void main() {
    float t = uTime;
    vec2 p = vWorld.xz;
    vec2 flow = normalize(vec2(-0.78, 0.62));
    vec2 side = vec2(-flow.y, flow.x);
    float gd = dot(p, flow);
    float gs = dot(p, side);

    // distance to the quay walls (water domain x in [-4,10], z in [-10,4])
    float edgeD = min(p.x + 4.0, 4.0 - p.y);
    edgeD = min(edgeD, 10.0 - p.x);
    edgeD = min(edgeD, p.y + 10.0);
    float quayEdge = min(p.x + 4.0, 4.0 - p.y);

    // slow rolling waves
    float amp = 1.0 + 0.75 * uGust;
    float w1 = sin(p.x * 1.55 + p.y * 0.55 + t * 0.85 + sin(p.y * 0.9 - t * 0.35) * 1.3);
    float w2 = sin(p.y * 2.05 - p.x * 0.45 - t * 0.62 + sin(p.x * 1.1 + t * 0.25) * 1.1);
    float w3 = sin((p.x - p.y) * 3.1 + t * 1.15);
    float w4 = sin((p.x + p.y * 1.6) * 4.8 - t * 1.7);
    vec2 distort = vec2(w1 * 0.55 + w2 * 0.3 + w3 * 0.12, w2 * 0.5 - w3 * 0.32 + w4 * 0.1) * amp;

    // gust band moving from sea toward the harbour
    float band = exp(-pow((gd - uGustFront) / 1.7, 2.0)) * uGust;
    float trail = smoothstep(-6.0, 0.0, gd - uGustFront) * smoothstep(6.0, 0.0, gd - uGustFront) * uGust;
    float gustNoise = noise(vec2(gd * 3.1 - t * 1.4, gs * 4.6 + t * 0.3));
    float gustNoise2 = noise(vec2(gd * 6.0 - t * 2.2, gs * 7.5 - t * 0.4));
    distort += flow * (band * (gustNoise - 0.5) * 2.6 + trail * (gustNoise2 - 0.5) * 1.2);

    // rain ripples on the harbour surface
    float rp = rippleLayer(p + distort * 0.02, t, 0.25 + 0.7 * uRain, 1.15) * (0.35 + 0.65 * uRain);
    rp += rippleLayer(p + 13.7, t * 1.13, 0.2 + 0.65 * uRain, 1.9) * 0.55 * (0.3 + 0.7 * uRain);

    // reflection texture lookup
    vec2 ruv = vRefl.xy / max(vRefl.w, 0.0001);
    vec2 distUv = distort * vec2(0.008, 0.011);
    vec2 ripUv = vec2(w3, w1) * 0.0045;
    vec2 suv = ruv + distUv + ripUv + (vec2(gustNoise, gustNoise2) - 0.5) * 0.03 * band;
    vec4 refl = texture2D(tReflect, clamp(suv, vec2(0.001), vec2(0.999)));
    float lum = dot(refl.rgb, vec3(0.2126, 0.7152, 0.0722));
    float warm = refl.r - max(refl.g, refl.b);
    float green = refl.g - max(refl.r, refl.b * 0.92);
    vec3 cDeep = vec3(0.018, 0.075, 0.125);
    vec3 cMid  = vec3(0.04, 0.20, 0.27);
    vec3 cGreen = vec3(0.08, 0.36, 0.23);
    vec3 cWarm = vec3(0.72, 0.55, 0.37);
    vec3 cWhite = vec3(0.68, 0.85, 0.81);
    vec3 rc = cDeep;
    rc = mix(rc, cMid, step(0.035, lum));
    rc = mix(rc, cGreen, step(0.055, green) * step(0.05, lum));
    rc = mix(rc, cWarm, step(0.065, warm) * step(0.028, lum));
    rc = mix(rc, cWhite, step(0.44, lum));

    // break the reflection into moving colour blocks
    vec2 bp = p * 0.98 + distort * 0.3 + vec2(t * 0.05, -t * 0.04);
    float bn = noise(bp) * 0.66 + noise(bp * 2.1 + vec2(4.1, 1.7) - vec2(t * 0.09, 0.0)) * 0.34;
    float blockMask = step(0.21, bn + (refl.a - 0.5) * 0.38);
    float reflAlpha = smoothstep(0.18, 0.34, refl.a) * mix(0.42, 1.0, blockMask);
    reflAlpha *= smoothstep(-0.02, 0.08, edgeD < 0.0 ? -1.0 : edgeD);
    float inView = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
    reflAlpha *= inView;
    float rStrength = clamp(uReflStrength * (0.55 + 0.45 * uSun), 0.0, 1.0);
    // cloud shading dims reflection a bit
    rStrength *= (1.0 - 0.25 * uCloud);
    float reflMix = clamp(reflAlpha * rStrength, 0.0, 0.78);

    // base water body colour (linear-ish)
    float big = fbm(p * 0.42 + vec2(t * 0.035, -t * 0.02));
    vec3 shallow = vec3(0.22, 0.62, 0.55);
    vec3 midw = vec3(0.07, 0.39, 0.42);
    vec3 deepw = vec3(0.025, 0.17, 0.24);
    vec3 base = mix(shallow, midw, smoothstep(0.25, 0.78, big));
    base = mix(base, deepw, 0.22 + 0.22 * smoothstep(0.55, 0.9, big));
    // underwater sun dapples seen through the surface
    float dapple = smoothstep(0.55, 0.80, noise(p * 1.25 + vec2(t * 0.06, -t * 0.04)) * 0.65 + noise(p * 2.8 - vec2(t * 0.09, 0.0)) * 0.35);
    base = mix(base, vec3(0.42, 0.82, 0.76), dapple * 0.16);
    // shadow tint near quay walls and under the breakwater
    float qShade = 1.0 - smoothstep(0.0, 1.35, quayEdge);
    base = mix(base, vec3(0.025, 0.20, 0.25), qShade * 0.55);
    // breakwater side shade
    float bwShade = smoothstep(0.0, 1.1, abs(p.y + 6.4) - 0.58) ;
    base += vec3(0.02, 0.05, 0.05) * (1.0 - smoothstep(0.9, 2.0, length(vec2(max(0.0, abs(p.x + 2.6) - 1.3), max(0.0, abs(p.y + 6.4) - 0.58)))));

    // wave crest lines (flat cel shapes)
    float crest = smoothstep(0.86, 0.99, w1 * 0.5 + 0.5) * smoothstep(0.55, 0.9, w2 * 0.5 + 0.5);
    float crest2 = smoothstep(0.90, 1.0, w3 * 0.5 + 0.5) * 0.5;
    vec3 col = base;
    col = mix(col, vec3(0.62, 0.90, 0.86), (crest * 0.40 + crest2 * 0.22) * (0.6 + 0.4 * uSun));

    // reflection blocks
    col = mix(col, rc, reflMix);
    // add a crisp lighter rim to some reflection blocks (anime water cut)
    float rim = smoothstep(0.42, 0.5, refl.a) * (1.0 - smoothstep(0.5, 0.60, refl.a));
    col = mix(col, vec3(0.86, 0.96, 0.93), rim * 0.28 * rStrength);

    // rain ripples
    col += vec3(0.55, 0.80, 0.78) * min(rp, 1.6) * 0.42;
    // gust foam flecks
    float gustFoam = band * smoothstep(0.60, 0.86, gustNoise * 0.7 + gustNoise2 * 0.3) * (0.5 + 0.5 * side.y);
    gustFoam += trail * smoothstep(0.72, 0.9, gustNoise2) * 0.35;
    col = mix(col, vec3(0.88, 0.97, 0.94), clamp(gustFoam, 0.0, 1.0) * 0.7);
    // wall lapping foam
    float foamWave = 0.055 + 0.03 * sin(t * 1.15 + p.x * 3.4 + p.y * 2.7) + 0.02 * sin(t * 2.05 - p.x * 5.2 + p.y * 1.7);
    float wallFoam = smoothstep(foamWave, 0.0, quayEdge) * smoothstep(-0.35, 0.0, quayEdge);
    wallFoam *= 0.5 + 0.5 * noise(p * 8.0 + vec2(t * 0.4, 0.0));
    col = mix(col, vec3(0.91, 0.98, 0.95), wallFoam * 0.72);

    // anime glints: short bright dashes that twinkle
    vec2 gp = p / vec2(0.62, 0.24) + vec2(t * 0.06, -t * 0.035);
    vec2 gc = floor(gp);
    vec2 gf = fract(gp) - 0.5;
    float gh = hash(gc);
    float blink = pow(max(0.0, sin(t * (1.6 + 2.2 * hash(gc + 3.3)) + gh * 31.0)), 8.0);
    float dash = smoothstep(0.42, 0.05, abs(gf.x)) * smoothstep(0.30, 0.05, abs(gf.y));
    float glint = step(0.80, gh) * dash * blink * (0.35 + 0.65 * uSun) * (1.0 - 0.35 * uCloud);
    float glintGold = smoothstep(0.55, 0.95, gh);
    col = mix(col, mix(vec3(0.92, 0.98, 0.95), vec3(1.0, 0.86, 0.55), glintGold * 0.6), glint * 0.92);
    // tiny sparkle specks
    float sp = smoothstep(0.88, 0.97, noise(p * 16.0 + vec2(t * 0.5, -t * 0.35))) * smoothstep(0.5, 0.9, noise(p * 23.0 - t * 0.6));
    col += vec3(1.0, 0.92, 0.72) * sp * 0.7 * (0.4 + 0.6 * uSun) * (1.0 - 0.3 * uCloud);

    // transparency: clear enough to see the sea bed, more opaque where reflections live
    float camDist = length(cameraPosition - vWorld);
    float alpha = 0.44 + 0.10 * smoothstep(10.0, 34.0, camDist);
    alpha += 0.32 * reflMix + 0.20 * wallFoam + 0.28 * clamp(gustFoam, 0.0, 1.0);
    alpha += glint * 0.42 + min(rp, 1.5) * 0.06;
    alpha = clamp(alpha, 0.34, 0.95);

    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

/* ---------------------------------------------------------------- water panel glass */
const PANEL_VERT = /* glsl */`
  varying vec2 vUv;
  varying vec3 vWorld;
  void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }
`;
const PANEL_FRAG = /* glsl */`
  uniform float uTime, uSun;
  varying vec2 vUv;
  varying vec3 vWorld;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  void main(){
    float t = uTime;
    // uv.y: 0 bottom .. 1 top
    vec3 deep = vec3(0.018, 0.13, 0.21);
    vec3 midc = vec3(0.045, 0.32, 0.38);
    vec3 topc = vec3(0.17, 0.60, 0.57);
    vec3 col = mix(deep, midc, smoothstep(0.0, 0.55, vUv.y));
    col = mix(col, topc, smoothstep(0.55, 1.0, vUv.y));
    // gentle vertical light shafts
    float shaft = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float cx = 0.12 + 0.19 * fi + 0.05 * sin(t * 0.2 + fi * 1.7);
      float w = 0.03 + 0.02 * fi * 0.3;
      shaft += exp(-pow((vUv.x - cx) / w, 2.0)) * (0.5 + 0.5 * sin(t * 0.3 + fi * 2.1));
    }
    shaft *= smoothstep(0.05, 0.95, vUv.y) * 0.5 + 0.25 * noise(vec2(vUv.x * 9.0 + t * 0.1, vUv.y * 3.0));
    col += vec3(0.45, 0.65, 0.50) * shaft * 0.35 * (0.5 + 0.5 * uSun);
    // caustic streaks near the top
    float caus = noise(vec2(vUv.x * 16.0 + sin(vUv.y * 9.0 + t * 0.4), vUv.y * 7.0 - t * 0.25));
    col += vec3(0.40, 0.72, 0.64) * smoothstep(0.62, 0.80, caus) * smoothstep(0.35, 1.0, vUv.y) * 0.42;
    // bright water line and bottom refraction
    col = mix(col, vec3(0.86, 0.98, 0.95), smoothstep(0.955, 1.0, vUv.y + 0.012 * sin(vUv.x * 28.0 + t * 1.4)) * 0.85);
    col = mix(col, vec3(0.44, 0.62, 0.56), smoothstep(0.07, 0.0, vUv.y) * 0.45);
    float alpha = mix(0.42, 0.19, smoothstep(0.0, 1.2, vUv.y));
    alpha += shaft * 0.07 + smoothstep(0.955, 1.0, vUv.y) * 0.42;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

/* ---------------------------------------------------------------- caustics */
export function makeCausticMaterial(S, opts = {}) {
  const { strength = 0.5, color = '#ffe0a0', scale = 3.0, speed = 0.45, mode = 0 } = opts;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: {
      uTime: S.U.time, uSun: S.U.sun, uCloud: S.U.cloud,
      uStrength: { value: strength },
      uColor: { value: new THREE.Color(color) },
      uScale: { value: scale }, uSpeed: { value: speed }, uMode: { value: mode },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      uniform float uScale;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uSun, uCloud, uStrength, uSpeed, uMode, uScale;
      uniform vec3 uColor;
      varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      float caust(vec2 p, float t){
        float v = 0.0;
        vec2 q = p;
        for (int i = 0; i < 3; i++) {
          q += vec2(sin(q.y * 1.7 + t * 0.6 + float(i)), cos(q.x * 1.45 - t * 0.5 + float(i) * 1.4)) * 0.55;
          v += sin(q.x * 2.2 + q.y * 1.2 + t * 0.7) * 0.5 + 0.5;
        }
        return pow(v / 3.0, 3.0) * 2.2;
      }
      void main(){
        float t = uTime * uSpeed;
        vec2 p = vUv * uScale;
        float c;
        if (uMode < 0.5) {
          c = caust(p, t) * 0.55 + smoothstep(0.66, 0.9, noise(p * 1.4 + t * 0.4)) * 0.55;
          c *= smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x) * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        } else {
          // stretched water-light ribbons for walls / ceilings
          float r1 = noise(vec2(p.x * 0.8 + sin(p.y * 1.4 + t) * 0.5, p.y * 2.2 - t * 0.5));
          float r2 = noise(vec2(p.x * 1.9 - t * 0.3, p.y * 3.3 + sin(p.x * 1.7 - t) * 0.6));
          c = smoothstep(0.56, 0.86, r1 * 0.65 + r2 * 0.35);
          c *= smoothstep(0.0, 0.10, vUv.x) * smoothstep(1.0, 0.9, vUv.x) * smoothstep(0.0, 0.10, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        }
        vec3 col = uColor * (0.35 + 1.6 * c);
        float a = c * uStrength * (0.45 + 0.55 * uSun) * (1.0 - 0.45 * uCloud);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
}

/* ---------------------------------------------------------------- seaweed geometry */
function makeSeaweedGeo(clumps) {
  const segs = 7;
  const pos = [], uv = [], phaseArr = [], idx = [];
  let vb = 0;
  const rng = mulberry32(812);
  for (const c of clumps) {
    const nBlades = c.blades || 6;
    for (let b = 0; b < nBlades; b++) {
      const ang = rng() * TAU;
      const spread = (rng() - 0.5) * 0.34 * (c.spread || 1);
      const h = c.h * (0.55 + rng() * 0.55);
      const w = (c.w || 0.075) * (0.7 + rng() * 0.5);
      const ph = rng() * TAU + b * 0.7;
      const lean = 0.12 + rng() * 0.25;
      const dx = Math.cos(ang) * spread, dz = Math.sin(ang) * spread;
      const sx = Math.cos(ang + 0.5) * w, sz = Math.sin(ang + 0.5) * w;
      for (let s = 0; s <= segs; s++) {
        const k = s / segs;
        const ww = 0.5 * (1.0 - k * 0.82);
        const bx = c.x + dx * k + Math.sin(k * 2.2 + ph) * lean * k * 0.3;
        const bz = c.z + dz * k + Math.cos(k * 1.8 + ph) * lean * k * 0.3;
        const by = c.y + h * k;
        pos.push(bx - sx * ww, by, bz - sz * ww, bx + sx * ww, by, bz + sz * ww);
        uv.push(0, k, 1, k);
        phaseArr.push(ph, ph);
        if (s < segs) {
          const a = vb + s * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      vb += (segs + 1) * 2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phaseArr, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ---------------------------------------------------------------- entry */
export function buildWater(S) {
  const scene = S.scene;
  const water = addGroup(scene, 'water');
  S.waterGroup = water;

  // ---------- water surface
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: {
      tReflect: S.reflUniforms.tReflect,
      uTexMatrix: S.reflUniforms.uTexMatrix,
      uTime: S.U.time, uSun: S.U.sun, uRain: S.U.rain, uGust: S.U.gust, uGustFront: S.U.gustFront,
      uWind: S.U.wind, uCloud: S.U.cloud,
      uReflStrength: S.reflUniforms.uStrength,
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
  });
  const surfGeo = new THREE.PlaneGeometry(14, 14, 1, 1);
  surfGeo.rotateX(-Math.PI / 2);
  const surf = new THREE.Mesh(surfGeo, waterMat);
  surf.position.set(3, W.waterY, -3);
  surf.renderOrder = 4;
  surf.frustumCulled = false;
  water.add(surf);
  S.waterSurface = surf;

  // ---------- seabed
  const seabedTex = canvasTexture(512, 512, (ctx, w, h) => {
    const rng = mulberry32(740);
    ctx.fillStyle = '#9fb9ac'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rng() * w, y = rng() * h, r = 20 + rng() * 70;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rng() < 0.55 ? 'rgba(214,211,180,0.34)' : 'rgba(96,134,132,0.30)');
      g.addColorStop(1, 'rgba(120,150,140,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // ripples
    ctx.strokeStyle = 'rgba(226,224,196,0.22)';
    for (let i = 0; i < 26; i++) {
      const y = (i / 26) * h;
      ctx.lineWidth = 2 + rng() * 4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.03 + i * 0.8) * 8);
      ctx.stroke();
    }
    // pebbles & shells
    for (let i = 0; i < 420; i++) {
      const x = rng() * w, y = rng() * h, r = 1.2 + rng() * 5.5;
      const c = rng();
      ctx.fillStyle = c < 0.4 ? 'rgba(224,213,184,0.65)' : (c < 0.7 ? 'rgba(90,116,112,0.55)' : (c < 0.88 ? 'rgba(242,242,226,0.6)' : 'rgba(206,154,122,0.45)'));
      ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.45 + rng() * 0.45), rng() * 3.14, 0, TAU); ctx.fill();
    }
    for (let i = 0; i < 30; i++) {
      // sea glass bits
      const x = rng() * w, y = rng() * h;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(140,222,210,0.6)' : 'rgba(126,196,176,0.55)';
      roundRect(ctx, x, y, 4 + rng() * 5, 3 + rng() * 4, 2); ctx.fill();
    }
    grunge(ctx, w, h, rng, 100, ['rgba(64,100,98,0.10)', 'rgba(255,252,222,0.08)'], 22);
  }, { repeat: [1.6, 1.6], aniso: 8 });
  const seabedMat = toon('#c0d3cb', { map: seabedTex, unique: true });
  const seabed = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), seabedMat);
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.set(3, W.seabed, -3);
  seabed.receiveShadow = true;
  water.add(seabed);

  // seabed caustics
  const seabedCaust = new THREE.Mesh(
    new THREE.PlaneGeometry(13.8, 13.8),
    makeCausticMaterial(S, { strength: 0.52, color: '#d7f5d9', scale: 8.6, speed: 0.32, mode: 0 })
  );
  seabedCaust.rotation.x = -Math.PI / 2;
  seabedCaust.position.set(3, W.seabed + 0.015, -3);
  seabedCaust.renderOrder = 1;
  water.add(seabedCaust);

  // back wall bottom (dark) and side interior backdrop inside water? (quay walls already define left/front)
  // seabed fill under quay shadow edges
  addBox(water, 13.98, 0.06, 0.06, toon('#3f666c'), 3, W.seabed + 0.03, 3.93, { cast: false });

  // ---------- rocks on the seabed (instanced)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = toon('#dfe8e2');
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 46);
  const rngR = mulberry32(222);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const rockSpots = [];
  for (let i = 0; i < 46; i++) {
    let x, z;
    if (i < 22) { x = 7.0 + rngR() * 2.75; z = -4.4 + rngR() * 7.4; }
    else if (i < 34) { x = -3.65 + rngR() * 1.9; z = -5.2 + rngR() * 8.4; }
    else { x = 0.2 + rngR() * 5.2; z = 2.2 + rngR() * 1.5; }
    const s = 0.07 + rngR() * 0.24;
    dummy.position.set(x, W.seabed + s * 0.35, z);
    dummy.rotation.set(rngR() * 3, rngR() * 3, rngR() * 3);
    dummy.scale.set(s * (0.8 + rngR() * 0.5), s * (0.45 + rngR() * 0.35), s * (0.8 + rngR() * 0.5));
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    const v = 0.52 + rngR() * 0.28;
    col.setRGB(v * (0.86 + rngR() * 0.1), v * (0.98 + rngR() * 0.06), v * (0.92 + rngR() * 0.1));
    rocks.setColorAt(i, col);
    rockSpots.push([x, z, s]);
  }
  rocks.receiveShadow = true;
  rocks.castShadow = false;
  water.add(rocks);

  // ---------- old tyres on the seabed
  const tyreMat = toon('#2a3539');
  const tyreMat2 = toon('#3a474b');
  const tyreGeo = new THREE.TorusGeometry(0.34, 0.14, 9, 22);
  const t1 = new THREE.Mesh(tyreGeo, tyreMat);
  t1.rotation.x = Math.PI / 2 + 0.12; t1.rotation.z = 0.3;
  t1.position.set(8.05, W.seabed + 0.16, 0.35); t1.scale.set(1.25, 1.05, 1.1); t1.castShadow = true;
  addOutline(t1, 0.022); water.add(t1);
  const t2 = new THREE.Mesh(tyreGeo, tyreMat2);
  t2.rotation.set(Math.PI / 2 - 0.55, 0.3, 0.25);
  t2.position.set(6.65, W.seabed + 0.27, 2.05); t2.scale.setScalar(0.92); t2.castShadow = true;
  addOutline(t2, 0.022); water.add(t2);
  // rope across first tyre
  const ropeMat = toon('#b98b5b');
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.022, 5, 14, Math.PI * 1.3), ropeMat);
    r.position.set(8.05, W.seabed + 0.28 - i * 0.02, 0.35 + (i - 1) * 0.12);
    r.rotation.x = Math.PI / 2; r.rotation.z = 0.4 + i * 0.25;
    water.add(r);
  }

  // ---------- anchor chain on the seabed
  {
    const pts = [
      new THREE.Vector3(9.35, W.seabed + 0.09, 2.9),
      new THREE.Vector3(8.6, W.seabed + 0.09, 2.1),
      new THREE.Vector3(8.35, W.seabed + 0.09, 1.1),
      new THREE.Vector3(7.35, W.seabed + 0.09, 0.15),
      new THREE.Vector3(7.8, W.seabed + 0.09, -1.15),
      new THREE.Vector3(8.95, W.seabed + 0.09, -1.8),
      new THREE.Vector3(9.0, W.seabed + 0.09, -2.85),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.35);
    const N = 34;
    const linkGeos = [];
    const link = new THREE.TorusGeometry(0.095, 0.03, 5, 10);
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      const p = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      const g = link.clone();
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-tan.z, tan.x));
      const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (i % 2) * Math.PI * 0.5);
      const m = new THREE.Matrix4().compose(p, qYaw.multiply(qRoll), new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m);
      linkGeos.push(g);
    }
    const chainGeo = mergeGeos(linkGeos);
    const chain = new THREE.Mesh(chainGeo, toon('#6f5b49'));
    chain.castShadow = false; chain.receiveShadow = true;
    water.add(chain);
    // small old anchor block at the end
    const anchorBlock = addBox(water, 0.42, 0.3, 0.34, toon('#8b9892'), 9.15, W.seabed + 0.14, -3.05, { edges: 28, rotY: 0.3 });
    // ring hook
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 6, 12), toon('#5d5044'));
    ring.position.set(9.05, W.seabed + 0.34, -3.0); ring.rotation.y = 0.4; water.add(ring);
  }

  // ---------- seaweed (animated ribbons)
  const weedClumps = [
    { x: 7.35, y: W.seabed + 0.04, z: 2.35, h: 1.5, blades: 8, spread: 1.2, w: 0.105 },
    { x: 8.75, y: W.seabed + 0.04, z: -1.05, h: 1.35, blades: 7, spread: 1.1, w: 0.095 },
    { x: 6.45, y: W.seabed + 0.04, z: 0.45, h: 1.15, blades: 7, spread: 1.0, w: 0.09 },
    { x: 8.95, y: W.seabed + 0.04, z: -3.55, h: 1.55, blades: 7, spread: 1.1, w: 0.1 },
    { x: 5.85, y: W.seabed + 0.04, z: -4.35, h: 1.1, blades: 6, spread: 0.9, w: 0.085 },
    { x: 9.25, y: W.seabed + 0.04, z: 1.55, h: 1.3, blades: 7, spread: 1.0, w: 0.095 },
    { x: 9.3, y: W.seabed + 0.04, z: 2.65, h: 1.25, blades: 6, spread: 0.9, w: 0.09 },
    { x: 8.95, y: W.seabed + 0.04, z: 0.75, h: 1.1, blades: 6, spread: 0.9, w: 0.085 },
    { x: -3.55, y: W.seabed + 0.04, z: 1.0, h: 1.45, blades: 6, spread: 0.9, w: 0.08 },
    { x: -3.5, y: W.seabed + 0.04, z: 2.85, h: 1.35, blades: 6, spread: 0.9, w: 0.08 },
    { x: 2.4, y: W.seabed + 0.04, z: 3.55, h: 1.4, blades: 6, spread: 0.9, w: 0.08 },
    { x: 4.9, y: W.seabed + 0.04, z: 3.45, h: 1.15, blades: 5, spread: 0.8, w: 0.07 },
    { x: 0.9, y: W.seabed + 0.04, z: -5.2, h: 1.2, blades: 5, spread: 0.8, w: 0.07 },
  ];
  const weedGeo = makeSeaweedGeo(weedClumps);
  const weedMat = new THREE.ShaderMaterial({
    transparent: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: S.U.time, uSun: S.U.sun, uGust: S.U.gust, uCurrent: { value: 1.0 } },
    vertexShader: /* glsl */`
      attribute float aPhase;
      uniform float uTime, uGust;
      varying vec2 vUv; varying float vPhase;
      void main(){
        vUv = uv; vPhase = aPhase;
        vec3 p = position;
        float k = uv.y;
        float bend = k * k;
        float amp = (0.26 + 0.12 * uGust) * bend;
        p.x += (sin(uTime * 1.05 + aPhase + k * 3.1) * 0.26 + sin(uTime * 0.55 + aPhase * 1.7) * 0.12) * amp * 1.8;
        p.z += cos(uTime * 0.85 + aPhase * 1.3 + k * 2.4) * 0.13 * bend * 1.4;
        // wave surge pulls the whole clump slightly
        p.x += sin(uTime * 0.5 + p.z * 0.8) * 0.03 * k;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uSun;
      varying vec2 vUv; varying float vPhase;
      void main(){
        vec3 base = vec3(0.045, 0.20, 0.16);
        vec3 mid = vec3(0.13, 0.42, 0.26);
        vec3 tip = vec3(0.42, 0.65, 0.33);
        vec3 col = mix(base, mid, smoothstep(0.0, 0.55, vUv.y));
        col = mix(col, tip, smoothstep(0.55, 1.0, vUv.y));
        float vein = 1.0 - 0.35 * smoothstep(0.22, 0.0, abs(vUv.x - 0.5));
        col *= vein;
        // soft caustic bands drifting across the blades
        float ca = smoothstep(0.55, 0.9, sin(vUv.y * 8.0 - uTime * 1.2 + vPhase) * 0.5 + 0.5);
        col += vec3(0.20, 0.30, 0.16) * ca * 0.35 * uSun;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const seaweed = new THREE.Mesh(weedGeo, weedMat);
  seaweed.frustumCulled = false;
  water.add(seaweed);

  // ---------- rising bubbles near the cut-away wall
  const bubbleGeo = new THREE.SphereGeometry(0.035, 6, 5);
  const bubbleMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#dff8f4'), transparent: true, opacity: 0.55, depthWrite: false });
  const bubbles = new THREE.InstancedMesh(bubbleGeo, bubbleMat, 18);
  bubbles.frustumCulled = false;
  water.add(bubbles);
  S.bubbleData = [];
  const rngB = mulberry32(919);
  for (let i = 0; i < 18; i++) {
    S.bubbleData.push({
      x: 7.6 + rngB() * 1.9, z: -3.8 + rngB() * 7.2, phase: rngB(), speed: 0.10 + rngB() * 0.10,
      wob: rngB() * TAU, sc: 0.5 + rngB() * 0.9,
    });
  }
  S.updaters.push((t) => {
    const d = new THREE.Object3D();
    S.bubbleData.forEach((b, i) => {
      const k = (b.phase + t * b.speed * 0.25) % 1;
      d.position.set(b.x + Math.sin(t * 1.3 + b.wob) * 0.07, W.seabed + 0.15 + k * (0.0 - W.seabed - 0.15), b.z + Math.cos(t * 1.1 + b.wob) * 0.05);
      const s = b.sc * (0.55 + 0.6 * Math.sin(k * Math.PI)) * (1.0 - k * 0.25);
      d.scale.setScalar(s);
      d.updateMatrix();
      bubbles.setMatrixAt(i, d.matrix);
    });
    bubbles.instanceMatrix.needsUpdate = true;
  });

  // ---------- cut-away water section panels (right side x=10, back z=-10)
  const panelMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: S.U.time, uSun: S.U.sun },
    vertexShader: PANEL_VERT, fragmentShader: PANEL_FRAG,
  });
  // right side: z in [-5.7, 4], y in [-2.3, 0]
  {
    const geo = new THREE.PlaneGeometry(9.7, 2.3);
    const m = new THREE.Mesh(geo, panelMat);
    m.position.set(10.0, -1.15, -0.85);
    m.rotation.y = Math.PI / 2;
    m.renderOrder = 6;
    water.add(m);
    // frame
    const frameMat = toon('#dde4dd');
    const dk = toon('#56777b');
    addBox(water, 0.18, 0.16, 9.98, frameMat, 10.03, 0.075, -0.85, { edges: 30, inkOpacity: 0.5 });
    addBox(water, 0.18, 0.16, 9.98, frameMat, 10.03, -2.37, -0.85, { edges: 30, inkOpacity: 0.5 });
    addBox(water, 0.16, 2.46, 0.16, frameMat, 10.03, -1.15, 4.03, { edges: 30, inkOpacity: 0.5 });
    addBox(water, 0.16, 2.46, 0.16, frameMat, 10.03, -1.15, -5.73, { edges: 30, inkOpacity: 0.5 });
    // thin brass/teal inner trim
    addBox(water, 0.05, 0.045, 9.7, dk, 10.06, 0.165, -0.85, { cast: false });
    addBox(water, 0.05, 0.045, 9.7, dk, 10.06, -2.26, -0.85, { cast: false });
    // tiny bolts
    for (let i = 0; i < 6; i++) addCyl(water, 0.03, 0.03, 0.04, 8, toon('#9fb1ac'), 10.125, 0.08, -5.3 + i * 1.78, { rotZ: Math.PI / 2 });
  }
  // back side: x in [-4, 5.4], z = -10
  {
    const geo = new THREE.PlaneGeometry(9.4, 2.3);
    const m = new THREE.Mesh(geo, panelMat);
    m.position.set(0.7, -1.15, -10.0);
    m.rotation.y = Math.PI;
    m.renderOrder = 6;
    water.add(m);
    const frameMat = toon('#dde4dd');
    addBox(water, 9.62, 0.16, 0.18, frameMat, 0.7, 0.075, -10.02, { edges: 30, inkOpacity: 0.5 });
    addBox(water, 9.62, 0.16, 0.18, frameMat, 0.7, -2.37, -10.02, { edges: 30, inkOpacity: 0.5 });
    addBox(water, 0.16, 2.46, 0.16, frameMat, -3.98, -1.15, -10.02, { edges: 30, inkOpacity: 0.5 });
    addBox(water, 0.16, 2.46, 0.16, frameMat, 5.38, -1.15, -10.02, { edges: 30, inkOpacity: 0.5 });
  }

  // ---------- inner underwater light shafts near the cutaway window
  const shaftTexMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: S.U.time, uSun: S.U.sun },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uSun; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      void main(){
        float w = 0.16 + 0.10 * sin(vUv.y * 4.0 - uTime * 0.5);
        float edge = smoothstep(0.0, w, vUv.x) * smoothstep(1.0, 1.0 - w, vUv.x);
        float fade = smoothstep(0.0, 0.75, vUv.y) * (0.55 + 0.45 * noise(vec2(vUv.x * 6.0 + uTime * 0.2, vUv.y * 2.0)));
        vec3 col = vec3(0.65, 0.82, 0.66) * (0.45 + 0.55 * uSun);
        gl_FragColor = vec4(col, edge * fade * 0.30);
        #include <colorspace_fragment>
      }`,
  });
  for (const [x, z, w, h, ry, rz] of [[8.6, -2.6, 1.3, 2.0, 0.9, 0.35], [9.0, 0.8, 1.5, 2.0, 0.7, 0.3], [7.9, 2.0, 1.1, 1.8, 0.8, 0.4]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), shaftTexMat);
    m.position.set(x, -1.05, z);
    m.rotation.y = ry; m.rotation.z = rz;
    m.renderOrder = 5;
    water.add(m);
  }

  // ---------- extra underwater deco: a sunken wooden crate + rope coil + bottles? keep small
  const sunkenCrate = addBox(water, 0.52, 0.42, 0.48, toon('#8a795d'), 6.2, W.seabed + 0.2, 0.9, { edges: 28, rotY: 0.5, rotZ: 0.12 });
  addEdges(sunkenCrate, 30, '#263c3d', 0.6);
  for (const dx of [-0.16, 0.16]) addBox(water, 0.06, 0.44, 0.5, toon('#5f5140'), 6.2 + dx * Math.cos(0.5), W.seabed + 0.2, 0.9 - dx * Math.sin(0.5), { rotY: 0.5, cast: false });

  // starfish & shells on the sea bed
  {
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const r = i % 2 === 0 ? 0.14 : 0.058;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
    }
    sh.closePath();
    const sg = new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 3 });
    sg.rotateX(-Math.PI / 2);
    for (const [sx, sz, sc, col, ry] of [[7.05, 1.65, 1.0, '#e2875a', 0.4], [9.15, -0.55, 0.85, '#e6a35b', 1.5], [6.25, 2.8, 0.8, '#c96a7a', 2.4], [8.3, 2.85, 0.75, '#e2875a', 0.9]]) {
      const m = new THREE.Mesh(sg, toon(col));
      m.position.set(sx, W.seabed + 0.03, sz); m.scale.setScalar(sc); m.rotation.y = ry;
      m.receiveShadow = true; water.add(m);
    }
    // scallop shells
    for (const [sx, sz, sc, col] of [[8.55, 1.9, 1.0, '#f0e3cf'], [7.9, -2.0, 0.9, '#e7c8b0'], [6.75, -1.9, 0.8, '#efe9da'], [9.1, 2.9, 0.75, '#e9d4b8']]) {
      const g2 = new THREE.SphereGeometry(0.1, 10, 6, 0, TAU, 0, Math.PI * 0.5);
      g2.scale(1.15, 0.5, 1.0);
      const m = new THREE.Mesh(g2, toon(col));
      m.position.set(sx, W.seabed + 0.03, sz); m.scale.setScalar(sc); m.rotation.y = sx * 1.7;
      water.add(m);
    }
  }

  // S.water exposes water material for shared uniforms
  S.waterMat = waterMat;
  S.panelMat = panelMat;
}
