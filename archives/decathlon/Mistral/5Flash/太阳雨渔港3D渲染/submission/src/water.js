import * as THREE from 'three';
import { L } from './layout.js';
import { canvasTex, foamTexture, causticsTexture, softCircleTexture } from './textures.js';
import { rainIntensity, gustState, sunFactor, wakeRock } from './env.js';
import { clamp, lerp, TAU } from './util.js';

// ---------------------------------------------------------------------------
// Planar reflection (port of the classic Reflector math, horizontal plane),
// posterized anime water surface, puddles, foam decals, caustic projectors.
// ---------------------------------------------------------------------------

export class PlanarReflector {
  constructor(renderer, planeY = 0, scale = 0.5) {
    this.renderer = renderer;
    this.planeY = planeY;
    this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: true });
    this.rt.texture.colorSpace = THREE.NoColorSpace;
    this.mirrorCamera = new THREE.PerspectiveCamera();
    this.mirrorCamera.layers.set(0); // layer-1 objects (water, rain...) excluded
    this.textureMatrix = new THREE.Matrix4();
    this._normal = new THREE.Vector3(0, 1, 0);
    this._planePos = new THREE.Vector3(0, planeY, 0);
  }
  setSize(w, h) {
    this.rt.setSize(Math.max(4, Math.floor(w * this.scale)), Math.max(4, Math.floor(h * this.scale)));
  }
  update(scene, camera) {
    const normal = this._normal;
    const planePos = this._planePos;
    const camPos = camera.position;
    if (camPos.y < this.planeY + 0.08) return false;
    const view = planePos.clone().sub(camPos);
    if (view.dot(normal) > 0) return false;
    view.reflect(normal).negate().add(planePos);
    const rot = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const lookAt = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(camPos);
    const target = planePos.clone().sub(lookAt);
    target.reflect(normal).negate().add(planePos);
    const mc = this.mirrorCamera;
    mc.position.copy(view);
    mc.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal);
    mc.lookAt(target);
    mc.near = camera.near;
    mc.far = camera.far;
    mc.updateMatrixWorld();
    mc.projectionMatrix.copy(camera.projectionMatrix);

    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.textureMatrix.multiply(mc.projectionMatrix);
    this.textureMatrix.multiply(mc.matrixWorldInverse);

    // oblique near-plane clipping at the water plane
    const reflectorPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, planePos);
    reflectorPlane.applyMatrix4(mc.matrixWorldInverse);
    const clipPlane = new THREE.Vector4(reflectorPlane.normal.x, reflectorPlane.normal.y, reflectorPlane.normal.z, reflectorPlane.constant);
    const pm = mc.projectionMatrix;
    const q = new THREE.Vector4();
    q.x = (Math.sign(clipPlane.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(clipPlane.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1.0;
    q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
    pm.elements[2] = clipPlane.x;
    pm.elements[6] = clipPlane.y;
    pm.elements[10] = clipPlane.z + 1.0 - 0.003;
    pm.elements[14] = clipPlane.w;
    mc.projectionMatrixInverse.copy(pm).invert();

    const renderer = this.renderer;
    const currentRT = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.state.buffers.depth.setMask(true);
    if (renderer.autoClear === false) renderer.clear();
    renderer.render(scene, mc);
    renderer.setRenderTarget(currentRT);
    return true;
  }
}

// ---------------------------------------------------------------------------
const waterVert = `
uniform mat4 uTextureMatrix;
varying vec4 vReflCoord;
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorld = wp.xyz;
  vReflCoord = uTextureMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const waterFrag = `
uniform sampler2D tReflect;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uLight;
uniform vec3 uWhite;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uGlint;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uRain;
uniform float uGustEnv;
uniform float uGustFront;
uniform float uSunFactor;
varying vec4 vReflCoord;
varying vec3 vWorld;

float hash21( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}

// wave height field + analytic normal
vec3 waveNormal( vec2 p, float t, float gust ) {
  float dhx = 0.0, dhz = 0.0;
  // wave 1
  {
    vec2 d = normalize( vec2( 1.0, 0.35 ) );
    float f = 0.55, a = 0.05, s = 1.05;
    float ph = dot( p, d ) * f + t * s;
    float c = cos( ph ) * a * f;
    dhx += c * d.x; dhz += c * d.y;
  }
  // wave 2
  {
    vec2 d = normalize( vec2( -0.4, 1.0 ) );
    float f = 0.83, a = 0.032, s = 1.35;
    float ph = dot( p, d ) * f + t * s;
    float c = cos( ph ) * a * f;
    dhx += c * d.x; dhz += c * d.y;
  }
  // wave 3
  {
    vec2 d = normalize( vec2( 0.7, -0.7 ) );
    float f = 1.31, a = 0.018, s = 1.9;
    float ph = dot( p, d ) * f + t * s;
    float c = cos( ph ) * a * f;
    dhx += c * d.x; dhz += c * d.y;
  }
  // gust chop
  if ( gust > 0.01 ) {
    vec2 d = normalize( vec2( 0.86, 0.5 ) );
    float f = 2.6, a = 0.05 * gust, s = 5.0;
    float ph = dot( p, d ) * f + t * s;
    float c = cos( ph ) * a * f;
    dhx += c * d.x; dhz += c * d.y;
  }
  return normalize( vec3( -dhx, 1.0, -dhz ) );
}

  // rain ripple rings; returns ring intensity, adds to normal via grad
float rainRings( vec2 p, float t, float rain, inout vec2 grad ) {
  float acc = 0.0;
  vec2 gp = p * 1.9;
  vec2 cell = floor( gp );
  vec2 f = fract( gp ) - 0.5;
  for ( int y = -1; y <= 1; y++ ) {
    for ( int x = -1; x <= 1; x++ ) {
      vec2 c = cell + vec2( float( x ), float( y ) );
      float h = hash21( c );
      if ( h > rain * 0.18 + 0.02 ) continue;
      float phase = fract( t * 0.75 + h * 7.13 );
      vec2 off = vec2( hash21( c + 3.1 ), hash21( c + 7.7 ) ) - 0.5;
      vec2 d = f - vec2( float( x ), float( y ) ) - off * 0.6;
      float r = length( d );
      float radius = phase * 0.22;
      float ring = smoothstep( 0.04, 0.0, abs( r - radius ) ) * ( 1.0 - phase );
      acc += ring;
      grad += normalize( d + 1e-5 ) * ring * 0.3;
    }
  }
  return acc;
}

void main() {
  vec3 viewDir = normalize( cameraPosition - vWorld );
  float dist0 = length( cameraPosition - vWorld );
  float gustBand = 0.0;
  {
    float bandPos = mix( -34.0, 26.0, uGustFront );
    float bandCoord = dot( vWorld.xz, vec2( 0.86, 0.5 ) );
    float bandD = ( bandCoord - bandPos ) * 0.30;
    gustBand = exp( -bandD * bandD ) * uGustEnv; // NOTE: pow(neg,2.0) is undefined in GLSL
  }
  vec3 n = waveNormal( vWorld.xz, uTime, gustBand );

  // rain rings perturb the normal and add foam rings (fade with distance)
  vec2 ringGrad = vec2( 0.0 );
  float rings = rainRings( vWorld.xz, uTime, uRain, ringGrad );
  rings *= 1.0 - smoothstep( 15.0, 40.0, dist0 );
  n = normalize( n + vec3( ringGrad.x, 0.0, ringGrad.y ) * 0.5 );

  // ---- posterized planar reflection ----
  float fres0 = pow( 1.0 - max( dot( n, viewDir ), 0.0 ), 3.0 );
  vec2 distort = n.xz * 0.02 * ( 1.0 - 0.6 * fres0 ) + ringGrad * 0.01;
  vec4 rc = vReflCoord;
  rc.xy += distort * rc.w;
  vec3 refl = texture2DProj( tReflect, rc ).rgb * 0.92;
  float lum0 = dot( refl, vec3( 0.299, 0.587, 0.114 ) );
  // quantize dark content (boats, walls) into crisp blocks, keep bright sky smooth
  vec3 q = mix( refl, floor( refl * 5.0 + 0.5 ) / 5.0, smoothstep( 0.85, 0.45, lum0 ) );
  float lum = dot( q, vec3( 0.299, 0.587, 0.114 ) );
  // palette pull toward teal / deep blue / white
  vec3 pal = uDeep;
  pal = mix( pal, uMid, step( 0.14, lum ) );
  pal = mix( pal, uLight, step( 0.38, lum ) );
  pal = mix( pal, uWhite, step( 0.92, lum ) );
  vec3 poster = mix( q, pal, 0.6 );

  float fres = fres0;
  vec3 waterCol = mix( uDeep, uShallow, 0.22 + 0.25 * n.y );
  vec3 col = mix( waterCol, poster, 0.30 + 0.55 * fres );
  // calm the reflection detail with distance
  col = mix( col, waterCol * 1.05 + uLight * 0.10, smoothstep( 45.0, 95.0, dist0 ) * 0.45 );

  // ---- sun glints (posterized sparkles) ----
  vec3 h = normalize( uSunDir + viewDir );
  float spec = pow( max( dot( n, h ), 0.0 ), 160.0 );
  float twinkle = 0.55 + 0.45 * sin( uTime * 6.0 + vWorld.x * 2.7 + vWorld.z * 3.1 );
  float glint = step( 0.55, spec * twinkle * 2.2 ) * uSunFactor;
  col += uGlint * glint * 0.9;

  // ---- rain rings foam ----
  col = mix( col, uFoam, clamp( rings * uRain * 0.22, 0.0, 0.3 ) );

  // ---- gust whitecaps: irregular soft foam patches along the gust front ----
  vec2 wp = vWorld.xz + vec2( sin( vWorld.z * 0.7 + uTime * 0.3 ), cos( vWorld.x * 0.6 - uTime * 0.25 ) ) * 0.9;
  float c1 = sin( wp.x * 2.3 + uTime * 1.7 ) * sin( wp.y * 2.9 - uTime * 1.3 + 1.7 );
  float c2 = sin( wp.x * 4.7 - uTime * 2.1 + 0.6 ) * sin( wp.y * 3.7 + uTime * 1.9 );
  float caps = pow( max( 0.0, c1 * 0.7 + c2 * 0.3 ), 10.0 ) * gustBand;
  caps *= smoothstep( 0.35, 0.9, uGustEnv );
  col = mix( col, uFoam, clamp( caps, 0.0, 1.0 ) * 0.30 );

  // ---- fog ----
  float dist = dist0;
  float fogF = smoothstep( uFogNear, uFogFar, dist );
  col = mix( col, uFogColor, fogF );

  float alpha = mix( 0.60, 0.9, fres );
  alpha = max( alpha, clamp( rings * uRain * 0.3, 0.0, 0.35 ) );
  alpha = max( alpha, clamp( caps, 0.0, 1.0 ) * 0.25 );
  gl_FragColor = vec4( col, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createWater(scene, renderer, camera) {
  const reflector = new PlanarReflector(renderer, 0, 0.5);
  // dedicated low-res reflector at quay level for puddle reflections
  const puddleReflector = new PlanarReflector(renderer, L.quayY + 0.015, 0.25);

  const uniforms = {
    tReflect: { value: reflector.rt.texture },
    uTextureMatrix: { value: reflector.textureMatrix },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.52, 0.40).normalize() },
    uDeep: { value: new THREE.Color(0x1f4e5e) },
    uMid: { value: new THREE.Color(0x3f7f88) },
    uLight: { value: new THREE.Color(0x8fc0c0) },
    uWhite: { value: new THREE.Color(0xcfe8e6) },
    uShallow: { value: new THREE.Color(0x4fa89e) },
    uFoam: { value: new THREE.Color(0xf4f8f6) },
    uGlint: { value: new THREE.Color(0xfff0d0) },
    uFogColor: { value: new THREE.Color(0xe2eef0) },
    uFogNear: { value: 62 },
    uFogFar: { value: 165 },
    uRain: { value: 0.5 },
    uGustEnv: { value: 0 },
    uGustFront: { value: 0 },
    uSunFactor: { value: 1 }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: waterVert,
    fragmentShader: waterFrag,
    transparent: true,
    depthWrite: false
  });
  const geo = new THREE.PlaneGeometry(37, 30);
  const surface = new THREE.Mesh(geo, mat);
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(-5.5, 0, -9);
  surface.renderOrder = 10;
  surface.layers.set(1); // excluded from reflection pass
  scene.add(surface);

  // ---- foam decals along walls ----
  const foamTex = foamTexture(43);
  const foams = [];
  function addFoam(x, z, w, d, phase, amp = 1) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        map: foamTex, transparent: true, opacity: 0.5,
        depthWrite: false, color: 0xffffff
      })
    );
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.random() * TAU;
    m.position.set(x, 0.04, z);
    m.renderOrder = 11;
    m.layers.set(1);
    m.userData = { phase, amp, baseX: x, baseZ: z };
    scene.add(m);
    foams.push(m);
    return m;
  }
  // along south quay wall (z = 6)
  for (let x = -22; x <= 11; x += 3.4) addFoam(x, 5.55, 2.6, 0.9, x * 0.7, 0.8);
  // along east quay wall (x = 13)
  for (let z = -15; z <= 4.5; z += 3.2) addFoam(12.55, z, 0.9, 2.4, z * 0.9 + 2, 0.8);
  // along breakwater south face (z = -16)
  for (let x = -3; x <= 12; x += 3.0) addFoam(x, -15.55, 2.4, 0.9, x * 1.1 + 4, 1.0);
  // around slipway
  addFoam(-8, 4.2, 3.5, 1.4, 1.3, 1.2);
  addFoam(-6, 3.6, 2.5, 1.1, 3.1, 1.0);

  // ---- puddles on the quay ----
  const puddleMask = canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // irregular blob clipped to a soft radial gradient
    const cx = w / 2, cy = h / 2;
    g.save();
    g.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * TAU;
      const r = w * (0.34 + 0.08 * Math.sin(a * 3 + 1.2) + 0.05 * Math.sin(a * 7 + 0.4));
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r * 0.75;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    g.clip();
    const grd = g.createRadialGradient(cx, cy, w * 0.05, cx, cy, w * 0.42);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.7, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.restore();
  });
  const puddleUniforms = {
    tReflect: { value: puddleReflector.rt.texture },
    uTextureMatrix: { value: puddleReflector.textureMatrix },
    uMask: { value: puddleMask },
    uTime: { value: 0 },
    uRain: { value: 0.5 },
    uSky: { value: new THREE.Color(0xdfeef0) },
    uDeep: { value: new THREE.Color(0x2e4a52) },
    uWhite: { value: new THREE.Color(0xf2f8f6) }
  };
  const puddleMat = new THREE.ShaderMaterial({
    uniforms: puddleUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform mat4 uTextureMatrix;
      varying vec4 vReflCoord;
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4( position, 1.0 );
        vWorld = wp.xyz;
        vReflCoord = uTextureMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform sampler2D tReflect;
      uniform sampler2D uMask;
      uniform float uTime;
      uniform float uRain;
      uniform vec3 uSky;
      uniform vec3 uDeep;
      uniform vec3 uWhite;
      varying vec4 vReflCoord;
      varying vec3 vWorld;
      varying vec2 vUv;
      float hash21( vec2 p ) {
        p = fract( p * vec2( 123.34, 456.21 ) );
        p += dot( p, p + 45.32 );
        return fract( p.x * p.y );
      }
      void main() {
        float mask = texture2D( uMask, vUv ).a;
        if ( mask < 0.02 ) discard;
        // ripples
        vec2 gp = vWorld.xz * 2.2;
        vec2 cell = floor( gp );
        vec2 f = fract( gp ) - 0.5;
        float rings = 0.0;
        vec2 grad = vec2( 0.0 );
        for ( int y = -1; y <= 1; y++ ) {
          for ( int x = -1; x <= 1; x++ ) {
            vec2 c = cell + vec2( float( x ), float( y ) );
            float h = hash21( c );
            if ( h > uRain * 0.8 + 0.15 ) continue;
            float phase = fract( uTime * 0.9 + h * 5.7 );
            vec2 d = f - vec2( float( x ), float( y ) );
            float r = length( d );
            float ring = smoothstep( 0.06, 0.0, abs( r - phase * 0.4 ) ) * ( 1.0 - phase );
            rings += ring;
            grad += normalize( d + 1e-5 ) * ring * 0.4;
          }
        }
        // reflection from the dedicated quay-level reflector
        vec4 rc = vReflCoord;
        rc.xy += grad * 0.025 * rc.w;
        vec3 refl = texture2DProj( tReflect, rc ).rgb;
        vec3 q = mix( refl, floor( refl * 4.0 + 0.5 ) / 4.0, 0.45 );
        float lum = dot( q, vec3( 0.299, 0.587, 0.114 ) );
        vec3 pal = uDeep;
        pal = mix( pal, uWhite, step( 0.55, lum ) );
        vec3 col = mix( q, pal, 0.3 );
        col = mix( uDeep * 1.1, col, 0.55 );
        col *= 0.88;
        col = mix( col, uWhite, clamp( rings * uRain * 0.45, 0.0, 0.45 ) );
        // wet dark rim
        float rim = smoothstep( 0.30, 0.65, mask ) * ( 1.0 - smoothstep( 0.65, 0.95, mask ) );
        col = mix( col, vec3( 0.13, 0.18, 0.19 ), rim * 0.35 );
        gl_FragColor = vec4( col, mask * 0.85 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const puddles = [];
  for (const p of L.puddles) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.r * 2.6, p.r * 2.0), puddleMat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = p.x * 1.7;
    m.position.set(p.x, L.quayY + 0.015, p.z);
    m.renderOrder = 6;
    m.layers.set(1); // samples the reflection RT; keep out of the reflection pass
    scene.add(m);
    puddles.push(m);
  }

  // ---- caustic projectors (water shimmer on ceilings) ----
  const causticTex = causticsTexture(47);
  const caustics = [];
  function makeCausticProjector(w, d, opacity = 0.5) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        map: causticTex, transparent: true, opacity,
        depthWrite: false, blending: THREE.AdditiveBlending, color: 0xbfe8e0
      })
    );
    m.rotation.x = Math.PI / 2; // face down
    m.renderOrder = 7;
    m.userData.tex = causticTex;
    scene.add(m);
    caustics.push(m);
    return m;
  }

  const fogColor = new THREE.Color(0xe2eef0);
  function update(T, sunDir) {
    uniforms.uTime.value = T;
    puddleUniforms.uTime.value = T;
    const rain = rainIntensity(T);
    uniforms.uRain.value = rain;
    puddleUniforms.uRain.value = rain;
    const g = gustState(T);
    uniforms.uGustEnv.value = g.env;
    uniforms.uGustFront.value = g.front;
    uniforms.uSunFactor.value = sunFactor(T);
    if (sunDir) uniforms.uSunDir.value.copy(sunDir);
    // foam pulse
    for (const f of foams) {
      const u = f.userData;
      const wk = Math.max(0, wakeRock(T, u.baseX, u.baseZ));
      const s = 1 + Math.sin(T * 0.9 + u.phase) * 0.12 * u.amp + Math.sin(T * 2.3 + u.phase * 2) * 0.05 + wk * 0.3;
      f.scale.set(s, s, 1);
      f.material.opacity = 0.20 + 0.16 * (0.5 + 0.5 * Math.sin(T * 0.7 + u.phase * 1.3)) + g.env * 0.2 * u.amp + wk * 0.3;
      f.position.x = u.baseX + Math.sin(T * 0.5 + u.phase) * 0.15;
      f.position.z = u.baseZ + Math.cos(T * 0.4 + u.phase) * 0.12;
    }
    // caustics drift
    for (const c of caustics) {
      const t = causticTex;
      t.offset.x = (T * 0.013) % 1;
      t.offset.y = (T * 0.009) % 1;
      c.material.opacity = 0.30 + 0.14 * Math.sin(T * 0.5 + c.id);
    }
    // fog color sync (dim events)
    fogColor.copy(scene.fog.color);
    uniforms.uFogColor.value.copy(fogColor);
  }

  function setSize(w, h) {
    reflector.setSize(w, h);
    puddleReflector.setSize(w, h);
  }

  function renderReflection() {
    reflector.update(scene, camera);
    puddleReflector.update(scene, camera);
  }

  return { surface, mat, uniforms, reflector, puddleReflector, update, setSize, renderReflection, makeCausticProjector, foams, puddles, addFoam };
}
