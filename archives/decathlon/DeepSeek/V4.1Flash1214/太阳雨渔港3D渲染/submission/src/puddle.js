import * as THREE from '../vendor/three/three.module.min.js';

/** A shallow puddle: organic edge, posterised reflection blocks and rain rings. */
export function makePuddleMaterial(S, opts = {}) {
  const { strength = 0.9, seed = 0.0, ripples = 1.0, tint = '#123c46', baseAlpha = 0.78, blockScale = 1.0 } = opts;
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: {
      tReflect: S.reflUniforms.tReflect,
      uTexMatrix: S.reflUniforms.uTexMatrix,
      uTime: S.U.time, uSun: S.U.sun, uRain: S.U.rain, uCloud: S.U.cloud,
      uStrength: { value: strength }, uSeed: { value: seed }, uRipples: { value: ripples },
      uTint: { value: new THREE.Color(tint) }, uBaseAlpha: { value: baseAlpha }, uBlockScale: { value: blockScale },
    },
    vertexShader: /* glsl */`
      uniform mat4 uTexMatrix;
      varying vec2 vUv; varying vec3 vWorld; varying vec4 vRefl;
      void main(){
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vRefl = uTexMatrix * vec4(wp.x, -wp.y, wp.z, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tReflect;
      uniform float uTime, uSun, uRain, uCloud, uStrength, uSeed, uRipples, uBaseAlpha, uBlockScale;
      uniform vec3 uTint;
      varying vec2 vUv; varying vec3 vWorld; varying vec4 vRefl;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      float ripples(vec2 p, float t, float density, float scale){
        vec2 pp = p * scale;
        vec2 c0 = floor(pp);
        float acc = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = c0 + vec2(float(i), float(j));
          float h = hash(c + uSeed);
          if (h > density) continue;
          float ph = fract(t * (0.48 + 0.28 * hash(c + 3.1 + uSeed)) + hash(c + 6.7) * 5.0);
          vec2 center = c + vec2(0.2 + 0.6 * hash(c + 1.3), 0.2 + 0.6 * hash(c + 5.9));
          float d = length(pp - center);
          float rad = ph * 0.5;
          float ring = smoothstep(0.07, 0.0, abs(d - rad)) * (1.0 - ph) * smoothstep(0.0, 0.08, ph);
          acc += ring;
        }
        return acc;
      }
      void main(){
        float t = uTime;
        vec2 c = vUv - 0.5;
        // organic outline
        float ang = atan(c.y, c.x);
        float wob = 0.055 * sin(ang * 3.0 + uSeed * 9.0) + 0.035 * sin(ang * 5.0 - uSeed * 4.0 + 1.3) + 0.02 * sin(ang * 8.0 + 2.0);
        float d = length(c * vec2(1.0, 1.04)) * 2.0 + wob;
        float mask = smoothstep(1.0, 0.86, d);
        if (mask < 0.01) discard;

        vec2 p = vWorld.xz;
        float w1 = sin(p.x * 5.5 + p.y * 3.1 + t * 2.0);
        float w2 = sin(p.y * 6.3 - p.x * 2.4 - t * 1.6);
        vec2 distort = vec2(w1, w2) * 0.009;

        vec2 ruv = vRefl.xy / max(vRefl.w, 0.0001);
        vec2 suv = ruv + distort + (vec2(noise(p * 2.0 + t * 0.2 + uSeed), noise(p * 2.2 - t * 0.17)) - 0.5) * 0.025;
        vec4 refl = texture2D(tReflect, clamp(suv, vec2(0.001), vec2(0.999)));
        float lum = dot(refl.rgb, vec3(0.2126, 0.7152, 0.0722));
        float warm = refl.r - max(refl.g, refl.b);
        float green = refl.g - max(refl.r, refl.b * 0.92);
        vec3 rc = vec3(0.025, 0.095, 0.145);
        rc = mix(rc, vec3(0.07, 0.25, 0.30), step(0.045, lum));
        rc = mix(rc, vec3(0.10, 0.36, 0.29), step(0.05, green) * step(0.05, lum));
        rc = mix(rc, vec3(0.72, 0.56, 0.38), step(0.075, warm) * step(0.03, lum));
        rc = mix(rc, vec3(0.62, 0.80, 0.78), step(0.58, lum));
        float bn = noise(p * 2.2 * uBlockScale + distort * 16.0 + vec2(t * 0.11, -t * 0.075));
        float blockMask = step(0.21, bn + (refl.a - 0.5) * 0.38);
        float reflAmt = smoothstep(0.2, 0.36, refl.a) * mix(0.4, 1.0, blockMask) * uStrength * (0.5 + 0.5 * uSun);
        reflAmt *= step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);

        vec3 col = uTint * (0.8 + 0.25 * noise(p * 1.8 + t * 0.05));
        // sky sheen
        col += vec3(0.10, 0.24, 0.24) * (0.45 + 0.55 * uSun) * (1.0 - 0.4 * uCloud);
        col = mix(col, rc, reflAmt * 0.88);
        // rain rings
        float rp = ripples(p, t, 0.25 + 0.65 * uRain, 2.4) + ripples(p + 5.3, t * 1.07, 0.2 + 0.6 * uRain, 3.3) * 0.6;
        rp *= uRipples * (0.4 + 0.6 * uRain);
        col += vec3(0.65, 0.9, 0.86) * min(rp, 1.5) * 0.55;
        // elongated bright sky reflection streak
        float streak = smoothstep(0.75, 1.0, noise(p * vec2(1.0, 3.2) + vec2(t * 0.18, 0.0))) * (0.25 + 0.35 * uSun) * (1.0 - 0.5 * uCloud);
        col += vec3(0.85, 0.95, 0.90) * streak * 0.35;
        // soft rim light
        float rim = smoothstep(0.88, 0.97, d) * smoothstep(1.0, 0.95, d);
        col = mix(col, vec3(0.72, 0.90, 0.88), rim * 0.45);

        float alpha = mask * clamp(uBaseAlpha + reflAmt * 0.2 + rp * 0.08, 0.0, 0.97);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
}

/** Add a puddle plane on the horizontal plane y. */
export function addPuddle(S, parent, x, y, z, w, d, opts = {}) {
  const mat = makePuddleMaterial(S, opts);
  const geo = new THREE.PlaneGeometry(w, d);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = opts.rotY || 0;
  m.renderOrder = opts.renderOrder ?? 7;
  parent.add(m);
  return m;
}

/**
 * Tiny expanding rain rings flashing all over the wet quay concrete (single additive decal plane).
 * The plane covers the whole model and discards everything outside the L-shaped quay top.
 */
export function buildQuaySplash(S, parent, y = 1.2) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: S.U.time, uRain: S.U.rain, uSun: S.U.sun, uCloud: S.U.cloud },
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uRain, uSun, uCloud;
      varying vec3 vWorld;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 p = vWorld.xz;
        // keep only the L-shaped quay surface; let the water and hillside handle their own rain
        if (p.y < 3.95 && p.x > -3.95) discard;
        vec2 g = p * 1.7;
        vec2 id = floor(g), f = fract(g) - 0.5;
        float r1 = hash(id), r2 = hash(id + 13.7);
        float tt = fract(uTime * (0.72 + r2 * 0.5) + r1 * 5.3);
        float alive = step(0.42, r1);
        float radius = tt * (0.20 + r2 * 0.12);
        float d = length(f);
        float ring = smoothstep(radius - 0.11, radius - 0.03, d) * (1.0 - smoothstep(radius - 0.025, radius, d));
        ring *= alive * (1.0 - tt) * (1.0 - tt);
        float a = ring * (0.16 + 0.46 * uRain) * (0.5 + 0.5 * uSun) * (1.0 - 0.25 * uCloud);
        if (a < 0.008) discard;
        gl_FragColor = vec4(0.92, 0.98, 0.97, a);
        #include <colorspace_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(20.4, 20.4);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, y + 0.0035, 0);
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

/** Soft additive volumetric light shaft between two world points. */
export function makeLightShaft(S, from, to, w0 = 0.35, w1 = 0.95, opts = {}) {
  const { color = '#ffe2a8', strength = 0.5, seed = 0.0, sparkle = true } = opts;
  const a = from.clone(), b = to.clone();
  const axis = b.clone().sub(a);
  const len = axis.length();
  const dir = axis.clone().normalize();
  let right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1));
  if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
  right.normalize();
  const up2 = new THREE.Vector3().crossVectors(right, dir).normalize();
  const pos = [], uv = [], idx = [];
  let vb = 0;
  for (const ortho of [right, up2]) {
    const p0 = a.clone().addScaledVector(ortho, -w0 / 2);
    const p1 = a.clone().addScaledVector(ortho, w0 / 2);
    const p2 = b.clone().addScaledVector(ortho, w1 / 2);
    const p3 = b.clone().addScaledVector(ortho, -w1 / 2);
    pos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(vb, vb + 1, vb + 2, vb, vb + 2, vb + 3);
    vb += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: {
      uTime: S.U.time, uSun: S.U.sun, uCloud: S.U.cloud,
      uColor: { value: new THREE.Color(color) }, uStrength: { value: strength }, uSeed: { value: seed },
      uSparkle: { value: sparkle ? 1.0 : 0.0 },
    },
    vertexShader: `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uSun, uCloud, uStrength, uSeed, uSparkle;
      uniform vec3 uColor;
      varying vec2 vUv; varying vec3 vWorld;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
      }
      void main(){
        float across = abs(vUv.x - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.15, across);
        float along = smoothstep(0.0, 0.10, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        float streak = 0.7 + 0.3 * noise(vec2(vUv.x * 4.0 + uSeed * 3.0, vUv.y * 2.5 - uTime * 0.15));
        vec3 col = uColor * (0.85 + 0.25 * noise(vec2(vUv.x * 7.0 + uTime * 0.2, vUv.y * 5.0)));
        // small bright motes drifting down the shaft
        vec2 gp = vec2(vUv.x * 7.0 + uSeed * 5.0, vUv.y * 10.0 - uTime * 0.35);
        vec2 gc = floor(gp); vec2 gf = fract(gp) - 0.5;
        float gh = hash(gc + uSeed);
        float mote = step(0.80, gh) * smoothstep(0.22, 0.02, length(gf)) * (0.5 + 0.5 * sin(uTime * 2.4 + gh * 30.0));
        col += vec3(1.0, 0.92, 0.72) * mote * uSparkle * 0.8;
        float a = edge * along * streak * uStrength * (0.35 + 0.65 * uSun) * (1.0 - 0.55 * uCloud) * 0.62;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 15;
  return mesh;
}
