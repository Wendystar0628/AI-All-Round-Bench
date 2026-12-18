import * as THREE from 'three';
import { L } from './layout.js';
import { softCircleTexture } from './textures.js';
import { rainIntensity, gustState } from './env.js';
import { rng, TAU, clamp, lerp, smoothstep } from './util.js';

// ---------------------------------------------------------------------------
// Weather: sunshower rain streaks, drips with impact ripples, faint rainbow,
// drifting mist over the far water.
// ---------------------------------------------------------------------------

export function createWeather(scene, emitters) {
  const group = new THREE.Group();
  scene.add(group);
  const rand = rng(5150);

  // =====================================================================
  // Rain: one LineSegments draw call, drops fall in a fixed volume over
  // the base; slant increases during gusts.
  // =====================================================================
  const N_DROPS = 550;
  const H = 26;
  const BASE_Y = -2;
  const positions = new Float32Array(N_DROPS * 2 * 3);
  const aEnd = new Float32Array(N_DROPS * 2);
  const aSpeed = new Float32Array(N_DROPS * 2);
  const aLen = new Float32Array(N_DROPS * 2);
  for (let i = 0; i < N_DROPS; i++) {
    const x = -27 + rand() * 54;
    const y = rand() * H;
    const z = -30 + rand() * 57;
    const spd = 14 + rand() * 8;
    const len = 0.35 + rand() * 0.4;
    for (let e = 0; e < 2; e++) {
      const idx = i * 2 + e;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      aEnd[idx] = e;
      aSpeed[idx] = spd;
      aLen[idx] = len;
    }
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(aEnd, 1));
  rainGeo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
  rainGeo.setAttribute('aLen', new THREE.BufferAttribute(aLen, 1));
  const rainUniforms = {
    uTime: { value: 0 },
    uSlant: { value: new THREE.Vector2(0.22, 0.08) },
    uHeight: { value: H },
    uBaseY: { value: BASE_Y },
    uRain: { value: 0.5 },
    uColor: { value: new THREE.Color(0xffeec8) },
    uOpacity: { value: 0.045 }
  };
  const rainMat = new THREE.ShaderMaterial({
    uniforms: rainUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      uniform float uTime;
      uniform vec2 uSlant;
      uniform float uHeight;
      uniform float uBaseY;
      attribute float aEnd;
      attribute float aSpeed;
      attribute float aLen;
      varying float vFade;
      void main() {
        vec3 p = position;
        float fall = mod( p.y - uTime * aSpeed, uHeight );
        p.y = max( fall + uBaseY, 0.12 ); // drops vanish at the water surface
        p.xz += uSlant * ( uHeight - fall ) * 0.55;
        vec3 vel = vec3( uSlant.x * aSpeed * 0.55, -aSpeed, uSlant.y * aSpeed * 0.55 );
        p += normalize( vel ) * aLen * aEnd;
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        float dist = -mv.z;
        vFade = smoothstep( 1.2, 4.0, dist ) * ( 1.0 - smoothstep( 22.0, 42.0, dist ) );
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uRain;
      varying float vFade;
      void main() {
        gl_FragColor = vec4( uColor, uOpacity * vFade * ( 0.35 + 0.65 * uRain ) );
      }`
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.layers.set(1);
  rain.renderOrder = 30;
  group.add(rain);

  // =====================================================================
  // Drips: deterministic per-emitter drops + impact rings
  // =====================================================================
  const dripMat = new THREE.MeshBasicMaterial({ color: 0xe8f6f6, transparent: true, opacity: 0.85 });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const drips = [];
  const rings = [];
  const DRIP_POOL = 40;
  for (let i = 0; i < DRIP_POOL; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 4), dripMat);
    d.scale.y = 2.4;
    d.visible = false;
    d.layers.set(1);
    group.add(d);
    drips.push(d);
    const r = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.0, 16), ringMat.clone());
    r.rotation.x = -Math.PI / 2;
    r.visible = false;
    r.layers.set(1);
    r.renderOrder = 13;
    group.add(r);
    rings.push(r);
  }
  // precompute impact height for static emitters
  function impactYFor(x, z, y0) {
    // over the basin water?
    const inBasin = (x > L.basinX0 && x < L.basinX1 && z > L.basinZ0 && z < L.basinZ1);
    if (inBasin) {
      // breakwater top?
      if (x > L.bwX0 && x < L.bwX1 && z > L.bwZ0 && z < L.bwZ1) return L.bwTop + 0.02;
      return 0.03;
    }
    return L.quayY + 0.02;
  }
  const emitterStates = emitters.map((e, i) => ({
    e,
    period: 1 / Math.max(0.05, e.rate || 0.3),
    phase: (e.phase || 0) * 3.7 + i * 0.61,
    fallTime: 0.42,
    ringTime: 0.9
  }));

  // =====================================================================
  // Rainbow is drawn in the sky shader (see sky.js) so it is correct from
  // every viewpoint. Nothing to build here.
  // =====================================================================

  // =====================================================================
  // Mist sprites over the far water
  // =====================================================================
  const mistTex = softCircleTexture('232,244,244');
  const mists = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({
      map: mistTex, color: 0xe8f4f4, transparent: true,
      opacity: 0.05 + rand() * 0.05, depthWrite: false
    }));
    const s = 14 + rand() * 12;
    m.scale.set(s, s * 0.35, 1);
    m.position.set(-20 + rand() * 30, 0.8 + rand() * 0.8, -20 - rand() * 3);
    m.layers.set(1);
    m.userData = { phase: rand() * TAU, speed: 0.1 + rand() * 0.15, x0: m.position.x };
    group.add(m);
    mists.push(m);
  }

  // =====================================================================
  const tmpV = new THREE.Vector3();
  function update(T, camera) {
    // rain
    rainUniforms.uTime.value = T;
    const rain = rainIntensity(T);
    rainUniforms.uRain.value = rain;
    const g = gustState(T);
    rainUniforms.uSlant.value.set(0.22 + g.env * 0.55, 0.08 + g.env * 0.2);

    // drips
    let di = 0, ri = 0;
    for (const st of emitterStates) {
      if (di >= DRIP_POOL) break;
      const tt = T + st.phase;
      const k = Math.floor(tt / st.period);
      const tau = tt - k * st.period;
      // emitter world position
      let ex, ey, ez;
      if (st.e.getPos) {
        const p = st.e.getPos();
        ex = p.x; ey = p.y; ez = p.z;
      } else {
        ex = st.e.pos.x; ey = st.e.pos.y; ez = st.e.pos.z;
      }
      const impactY = st.e.impactY !== undefined ? st.e.impactY : impactYFor(ex, ez, ey);
      const fallDist = Math.max(0.05, ey - impactY);
      const tFall = Math.sqrt(2 * fallDist / 9.8);
      if (tau < tFall) {
        const d = drips[di++];
        d.visible = true;
        const y = ey - 0.5 * 9.8 * tau * tau;
        d.position.set(ex, y, ez);
        const stretch = 1 + tau * 6;
        d.scale.set(1, 2.2 * stretch, 1);
        d.material.opacity = 0.85;
      } else if (tau < tFall + st.ringTime) {
        const u = (tau - tFall) / st.ringTime;
        const r = rings[ri++];
        if (r) {
          r.visible = true;
          r.position.set(ex, impactY + 0.01, ez);
          const s = 0.06 + u * 0.3;
          r.scale.set(s, s, s);
          r.material.opacity = 0.5 * (1 - u);
        }
      }
    }
    for (; di < DRIP_POOL; di++) drips[di].visible = false;
    for (; ri < DRIP_POOL; ri++) rings[ri].visible = false;

    // rainbow is handled by the sky shader
    // mist drift
    for (const m of mists) {
      const u = m.userData;
      m.position.x = u.x0 + Math.sin(T * u.speed + u.phase) * 6;
      m.material.opacity = 0.05 + 0.04 * (0.5 + 0.5 * Math.sin(T * 0.2 + u.phase));
    }
  }

  return { group, update, rain };
}
