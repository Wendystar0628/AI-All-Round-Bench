import * as THREE from 'three';
import { cloudTexture, softCircleTexture } from './textures.js';
import { cloudCover, dimEvent, sunFactor, rainbowAlpha } from './env.js';
import { clamp, lerp, smoothstep, TAU } from './util.js';

// ---------------------------------------------------------------------------
// Sky dome, sun, clouds, fog and the light rig. High-key pale-cyan look.
// ---------------------------------------------------------------------------

export const SUN_DIR = new THREE.Vector3(-0.55, 0.52, 0.40).normalize(); // toward the sun (low enough for a rainbow)

const skyVert = `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorldDir = normalize( wp.xyz - cameraPosition );
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const skyFrag = `
varying vec3 vWorldDir;
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uVoid;
uniform vec3 uSunColor;
uniform float uDim;
uniform float uTime;
uniform float uRainbow;

vec3 rainbowPalette( float t ) {
  vec3 c = vec3( 1.0, 0.18, 0.12 );
  c = mix( c, vec3( 1.0, 0.55, 0.10 ), smoothstep( 0.10, 0.18, t ) );
  c = mix( c, vec3( 1.0, 0.90, 0.15 ), smoothstep( 0.24, 0.32, t ) );
  c = mix( c, vec3( 0.25, 0.85, 0.30 ), smoothstep( 0.38, 0.46, t ) );
  c = mix( c, vec3( 0.20, 0.60, 1.0 ), smoothstep( 0.52, 0.60, t ) );
  c = mix( c, vec3( 0.30, 0.30, 0.95 ), smoothstep( 0.66, 0.74, t ) );
  c = mix( c, vec3( 0.65, 0.30, 0.90 ), smoothstep( 0.80, 0.88, t ) );
  return c;
}

void main() {
  vec3 d = normalize( vWorldDir );
  float h = d.y;
  vec3 col;
  if ( h >= 0.0 ) {
    float t = pow( clamp( h, 0.0, 1.0 ), 0.55 );
    col = mix( uHorizon, uZenith, t );
  } else {
    float t = clamp( -h * 3.0, 0.0, 1.0 );
    col = mix( uHorizon, uVoid, t );
  }
  // sun disc + glow
  float sd = max( dot( d, uSunDir ), 0.0 );
  float disc = smoothstep( 0.9965, 0.9985, sd );
  float glow = pow( sd, 90.0 ) * 0.5 + pow( sd, 12.0 ) * 0.16;
  float sunVis = 1.0 - uDim * 0.85;
  col += uSunColor * ( disc * 1.2 + glow ) * sunVis;
  // subtle high clouds band near horizon
  float band = smoothstep( 0.0, 0.22, h ) * ( 1.0 - smoothstep( 0.22, 0.45, h ) );
  col = mix( col, col * 1.02 + vec3( 0.015, 0.02, 0.02 ), band * 0.35 );
  // faint rainbow around the antisolar point (only when rain turns light)
  if ( uRainbow > 0.001 ) {
    vec3 antiDir = -uSunDir;
    float ang = acos( clamp( dot( d, antiDir ), -1.0, 1.0 ) );
    float bandR = smoothstep( 0.695, 0.715, ang ) * ( 1.0 - smoothstep( 0.760, 0.780, ang ) );
    float t = clamp( ( ang - 0.695 ) / 0.085, 0.0, 1.0 );
    vec3 rb = rainbowPalette( t );
    // fade near the horizon so the arc ends softly
    float horizonFade = smoothstep( -0.02, 0.06, h );
    col = mix( col, rb, bandR * uRainbow * 0.85 * horizonFade );
  }
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(scene, renderer) {
  scene.fog = new THREE.Fog(0xe2eef0, 62, 165);

  const skyUniforms = {
    uSunDir: { value: SUN_DIR.clone() },
    uZenith: { value: new THREE.Color(0xa8ccda) },
    uHorizon: { value: new THREE.Color(0xdcecee) },
    uVoid: { value: new THREE.Color(0xc4d8da) },
    uSunColor: { value: new THREE.Color(0xfff3d8) },
    uDim: { value: 0 },
    uTime: { value: 0 },
    uRainbow: { value: 0 }
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });
  const skyGeo = new THREE.SphereGeometry(400, 32, 20);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  scene.add(sky);

  // ---- lights ----
  const hemi = new THREE.HemisphereLight(0xeaf6f8, 0x9fc0c4, 0.65);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1da, 1.6);
  sun.position.copy(SUN_DIR).multiplyScalar(90);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -36;
  sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 36;
  sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 200;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun);
  scene.add(sun.target);

  // cool fill from the opposite side keeps shadows luminous (high-key)
  const fill = new THREE.DirectionalLight(0xcfe8ec, 0.25);
  fill.position.set(30, 25, -40);
  scene.add(fill);

  // gentle north fill so north-facing walls don't go gloomy
  const fillN = new THREE.DirectionalLight(0xdfeef0, 0.35);
  fillN.position.set(8, 18, -60);
  scene.add(fillN);

  // ---- drifting thin clouds ----
  const cloudTex = cloudTexture(81);
  const clouds = [];
  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  const cloudDefs = [
    { x: -60, y: 42, z: -30, s: 60, spd: 0.55, hero: true },
    { x: 30, y: 20, z: -95, s: 90, spd: 0.32 },
    { x: -90, y: 38, z: 40, s: 70, spd: 0.44 },
    { x: 85, y: 24, z: -60, s: 100, spd: 0.26 },
    { x: 0, y: 60, z: 80, s: 75, spd: 0.38 }
  ];
  for (const d of cloudDefs) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(d.s, d.s * 0.5),
      new THREE.MeshBasicMaterial({
        map: cloudTex, transparent: true, opacity: d.hero ? 0.85 : 0.5,
        depthWrite: false, fog: false, color: 0xffffff
      })
    );
    m.position.set(d.x, d.y, d.z);
    m.userData = d;
    m.layers.set(1); // billboards read badly in the reflection pass
    cloudGroup.add(m);
    clouds.push(m);
  }

  // ---- cloud shadow blob sweeping the base ----
  const shadowTex = softCircleTexture('24,44,48', 0.1);
  const cloudShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({
      map: shadowTex, transparent: true, opacity: 0,
      depthWrite: false, color: 0x2c4a50
    })
  );
  cloudShadow.rotation.x = -Math.PI / 2;
  cloudShadow.position.y = 1.56;
  cloudShadow.renderOrder = 5;
  cloudShadow.layers.set(1);
  scene.add(cloudShadow);

  const state = { dim: 0 };

  function update(T, camera) {
    const cover = cloudCover(T);
    const dim = dimEvent(T);
    state.dim = dim;
    const sf = sunFactor(T);
    sun.intensity = 1.6 * sf;
    hemi.intensity = 0.65 * (1 - 0.22 * cover) * (1 - 0.3 * dim);
    fill.intensity = 0.25 * (1 - 0.3 * dim);
    fillN.intensity = 0.35 * (1 - 0.3 * dim);
    skyUniforms.uDim.value = clamp(cover * 0.55 + dim * 0.8, 0, 1);
    skyUniforms.uTime.value = T;
    skyUniforms.uRainbow.value = rainbowAlpha(T);
    scene.fog.color.setRGB(
      lerp(0.886, 0.62, dim * 0.8),
      lerp(0.933, 0.72, dim * 0.8),
      lerp(0.941, 0.75, dim * 0.8)
    );

    // hero cloud crosses in front of the sun during the cover window
    const local = ((T % 30) + 30) % 30;
    const heroU = clamp((local - 4) / 16, 0, 1);
    for (const c of clouds) {
      const d = c.userData;
      if (d.hero) {
        // pass across the sun disc (sun azimuth toward -x,+z)
        c.position.x = lerp(-95, 55, heroU);
        c.position.z = lerp(30, -18, heroU);
        c.position.y = 40;
        c.lookAt(camera.position);
        c.material.opacity = 0.9;
      } else {
        c.position.x += 0; // position set below from T (deterministic)
        const span = 260;
        const x0 = d.x + ((T * d.spd * 2.2) % span);
        c.position.x = ((x0 + 130) % span) - 130;
        c.lookAt(camera.position);
      }
    }

    // cloud shadow sweeps across the base along the cloud motion
    const su = clamp((local - 5) / 14, 0, 1);
    cloudShadow.position.x = lerp(-30, 30, su);
    cloudShadow.position.z = lerp(14, -16, su);
    cloudShadow.material.opacity = 0.12 * cover;

    sky.position.copy(camera.position);
  }

  return { update, sun, hemi, fill, sky, clouds, cloudShadow, state, uniforms: skyUniforms };
}
