import * as THREE from 'three';
import { PALETTE, WORLD } from './config.js';
import { GLOBAL_UNIFORMS } from './toon.js';

// Sky dome shader: bright high-key pale cyan-white sunshower sky with soft thin anime clouds,
// subtle warm sun halo, and soft horizon haze.
export function createSkyAndAtmosphere() {
  const group = new THREE.Group();
  group.name = 'skyGroup';

  const skyGeo = new THREE.SphereGeometry(220, 48, 28);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: GLOBAL_UNIFORMS.uTime,
      uSunDir: GLOBAL_UNIFORMS.uSunDirWorld,
      uCloudOffset: GLOBAL_UNIFORMS.uCloudOffset,
      uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
      uRainIntensity: GLOBAL_UNIFORMS.uRainIntensity,
      uZenith: { value: new THREE.Color(PALETTE.skyZenith) },
      uMid: { value: new THREE.Color(PALETTE.skyMid) },
      uHorizon: { value: new THREE.Color(PALETTE.skyHorizon) },
      uSunGlow: { value: new THREE.Color(PALETTE.sunGlow) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec2 uCloudOffset;
      uniform float uCloudDim;
      uniform float uRainIntensity;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uSunGlow;
      varying vec3 vDir;

      float h21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
          mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = p * 2.07 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.3, 1.0);
        // High-key cyan-white sky gradient (lower hemisphere gently pale mist so cutaway feels airy)
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.34, h));
        col = mix(col, uZenith, smoothstep(0.28, 0.92, h));
        col = mix(col, vec3(0.84, 0.92, 0.93), smoothstep(0.0, -0.26, h));

        // Soft warm anime sun disc & halo
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 10.0) * 0.28 * mix(1.0, 0.45, uCloudDim);
        float innerGlow = pow(sunDot, 90.0) * 0.45 * mix(1.0, 0.3, uCloudDim);
        float disc = smoothstep(0.9985, 0.9994, sunDot) * mix(1.0, 0.25, uCloudDim);
        col += uSunGlow * (halo + innerGlow) + vec3(1.0, 0.98, 0.90) * disc;

        // Thin cel-soft drifting clouds overhead
        if (d.y > 0.03) {
          vec2 cuv = (d.xz / (d.y + 0.16)) * 1.45 + uCloudOffset * 0.9 + vec2(uTime * 0.008, 0.0);
          float n = fbm(cuv);
          float n2 = fbm(cuv * 2.1 - vec2(1.3, 2.7));
          float cloudMask = smoothstep(0.46 - uCloudDim * 0.08, 0.66, n * 0.72 + n2 * 0.28);
          float edgeFade = smoothstep(0.03, 0.22, d.y);
          // Warm sunlit underside / pale cyan-white cloud puff
          float cloudLit = smoothstep(0.35, 0.85, sunDot * 0.6 + n2 * 0.5);
          vec3 cShadow = mix(vec3(0.76, 0.86, 0.89), vec3(0.66, 0.78, 0.83), uCloudDim);
          vec3 cBright = vec3(0.98, 0.99, 0.97);
          vec3 cloudCol = mix(cShadow, cBright, cloudLit);
          // Subtle anime stepping in cloud shading
          float stepped = floor(cloudMask * 3.0 + 0.4) / 3.0;
          float cAlpha = mix(cloudMask, stepped, 0.45) * edgeFade * (0.48 + uRainIntensity * 0.14);
          col = mix(col, cloudCol, cAlpha);
        }

        // Subtle darkening when cloud dims deepest
        col *= mix(1.0, 0.89, uCloudDim);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'skyDome';
  group.add(skyMesh);

  // Subtle floating studio shadow halo far below the diorama base so it reads as a collectible model
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const ctx = shadowCanvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  g.addColorStop(0, 'rgba(38, 76, 92, 0.20)');
  g.addColorStop(0.6, 'rgba(54, 102, 114, 0.08)');
  g.addColorStop(1, 'rgba(54, 102, 114, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const baseShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(76, 76),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  baseShadow.rotation.x = -Math.PI / 2;
  baseShadow.position.y = WORLD.PLINTH_BOTTOM_Y - 1.1;
  group.add(baseShadow);

  // Distant misty sea horizon ring + longer outer breakwater silhouette (behind -z / far harbor mouth)
  // Soft alpha fade keeps the 44x44 square cutaway walls 100% crisp and unobstructed!
  const mistGroup = new THREE.Group();
  mistGroup.name = 'distantHorizonGroup';

  const distWaterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: GLOBAL_UNIFORMS.uTime,
      uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCloudDim;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        float dist = length(vWorldPos.xz);
        // Only appear softly beyond the cutaway diorama so sides stay crisp
        float innerFade = smoothstep(32.0, 44.0, dist);
        float outerFade = 1.0 - smoothstep(72.0, 125.0, dist);
        // Softly drift mist bands
        float band = sin(vWorldPos.x * 0.08 + uTime * 0.2) * cos(vWorldPos.z * 0.09 - uTime * 0.14);
        vec3 col = mix(vec3(0.68, 0.86, 0.88), vec3(0.89, 0.96, 0.96), smoothstep(42.0, 92.0, dist));
        col += vec3(0.98, 0.99, 0.98) * smoothstep(0.35, 0.85, band) * 0.08;
        col *= mix(1.0, 0.9, uCloudDim);
        float alpha = innerFade * outerFade * 0.56;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Ring plane surrounding far horizon (mainly readable behind the harbor mouth -z / +x)
  const distSea = new THREE.Mesh(new THREE.PlaneGeometry(250, 250), distWaterMat);
  distSea.rotation.x = -Math.PI / 2;
  distSea.position.y = -0.35;
  mistGroup.add(distSea);

  // Soft cel-shaded rolling distant sea mist ribbons behind breakwater
  const mistRibbonMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: GLOBAL_UNIFORMS.uTime,
      uColor: { value: new THREE.Color(0xeef7f6) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float h = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float w = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x));
        float wave = 0.65 + 0.35 * sin(vUv.x * 18.0 - uTime * 0.35 + sin(vUv.y * 6.0));
        gl_FragColor = vec4(uColor, h * w * wave * 0.32);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  [
    { pos: [6, 1.2, -31], w: 68, h: 4.5, ry: 0.08 },
    { pos: [26, 1.6, -46], w: 80, h: 5.5, ry: -0.22 },
    { pos: [38, 1.1, -18], w: 56, h: 4.2, ry: Math.PI * 0.45 },
  ].forEach((m) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.h), mistRibbonMat);
    p.position.set(...m.pos);
    p.rotation.y = m.ry;
    mistGroup.add(p);
  });

  // Distant longer outer breakwater silhouette + tiny distant marker lighthouse
  const distBwMat = new THREE.MeshBasicMaterial({
    color: 0x9ab8c0,
    transparent: true,
    opacity: 0.56,
  });
  const distBw = new THREE.Group();
  distBw.name = 'distantBreakwater';
  const bwWall = new THREE.Mesh(new THREE.BoxGeometry(52, 2.2, 3.0), distBwMat);
  bwWall.position.set(16, 0.8, -50);
  distBw.add(bwWall);
  const bwBase = new THREE.Mesh(
    new THREE.BoxGeometry(54, 0.9, 4.2),
    new THREE.MeshBasicMaterial({ color: 0x89aab3, transparent: true, opacity: 0.45 })
  );
  bwBase.position.set(16, -0.1, -50);
  distBw.add(bwBase);
  // Subtle foam strip along distant breakwater
  const bwFoam = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 1.1),
    new THREE.MeshBasicMaterial({ color: 0xf4fbfb, transparent: true, opacity: 0.42 })
  );
  bwFoam.rotation.x = -Math.PI / 2;
  bwFoam.position.set(16, -0.28, -48.0);
  distBw.add(bwFoam);
  // Distant miniature striped beacon tower on outer breakwater left tip
  const distLight = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.65, 4.2, 10),
    new THREE.MeshBasicMaterial({ color: 0xe6eff0, transparent: true, opacity: 0.80 })
  );
  distLight.position.set(-9.2, 3.2, -50);
  distBw.add(distLight);
  const distLightBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.52, 0.57, 1.15, 10),
    new THREE.MeshBasicMaterial({ color: 0xd68c82, transparent: true, opacity: 0.66 })
  );
  distLightBand.position.set(-9.2, 3.35, -50);
  distBw.add(distLightBand);
  const distLightCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 0.7, 10),
    new THREE.MeshBasicMaterial({ color: 0xd68c82, transparent: true, opacity: 0.70 })
  );
  distLightCap.position.set(-9.2, 5.4, -50);
  distBw.add(distLightCap);
  mistGroup.add(distBw);

  // Subtle distant fishing boat silhouette steaming past outer breakwater
  const distBoat = new THREE.Group();
  distBoat.name = 'distantBoat';
  const dbMat = new THREE.MeshBasicMaterial({ color: 0xe6f0ef, transparent: true, opacity: 0.64 });
  const dbDark = new THREE.MeshBasicMaterial({ color: 0x7b9ca6, transparent: true, opacity: 0.56 });
  const dbHull = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 1.0, 4.8, 6).rotateZ(Math.PI / 2).scale(1.0, 0.55, 0.75),
    dbMat
  );
  dbHull.position.y = 0.28;
  distBoat.add(dbHull);
  const dbCabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.32, 1.28), dbMat);
  dbCabin.position.set(-0.4, 1.18, 0);
  distBoat.add(dbCabin);
  const dbStripe = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.22, 1.62), dbDark);
  dbStripe.position.y = 0.45;
  distBoat.add(dbStripe);
  const dbMast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.3, 6), dbDark);
  dbMast.position.set(-0.3, 2.75, 0);
  distBoat.add(dbMast);
  const dbCross = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.95), dbDark);
  dbCross.position.set(-0.3, 3.25, 0);
  distBoat.add(dbCross);
  // Delicate trailing white wake strip behind distant boat
  const dbWake = new THREE.Mesh(
    new THREE.PlaneGeometry(10.0, 1.5),
    new THREE.MeshBasicMaterial({ color: 0xf4fbfc, transparent: true, opacity: 0.34, depthWrite: false })
  );
  dbWake.rotation.x = -Math.PI / 2;
  dbWake.position.set(-7.2, -0.25, 0);
  distBoat.add(dbWake);
  distBoat.position.set(0, -0.1, -43.5);
  mistGroup.add(distBoat);

  // Far misty headland hills faintly behind the harbor for painterly depth
  const farHillMat = new THREE.MeshBasicMaterial({ color: 0x9ec1c5, transparent: true, opacity: 0.26 });
  const farHill1 = new THREE.Mesh(new THREE.ConeGeometry(28, 12, 16), farHillMat);
  farHill1.position.set(-48, 2.5, -56);
  farHill1.scale.set(1.5, 0.65, 0.7);
  mistGroup.add(farHill1);
  const farHill2 = new THREE.Mesh(new THREE.ConeGeometry(22, 9, 14), farHillMat);
  farHill2.position.set(-22, 1.5, -62);
  farHill2.scale.set(1.4, 0.58, 0.7);
  mistGroup.add(farHill2);

  group.add(mistGroup);

  // Subtle pale-gold volumetric god-ray shafts descending from sun-cloud breaks across harbor!
  const godRayGroup = new THREE.Group();
  godRayGroup.name = 'skyGodRays';
  const rayMat = createSunbeamMaterial(0.185);
  [
    { pos: [-5.5, 11.5, -2.0], topR: 2.2, botR: 5.8, len: 32, rz: -0.70, rx: 0.48 },
    { pos: [4.5, 12.0, -7.5],  topR: 1.8, botR: 4.8, len: 30, rz: -0.70, rx: 0.48 },
  ].forEach((r) => {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r.topR, r.botR, r.len, 16, 1, true), rayMat);
    shaft.position.set(...r.pos);
    shaft.rotation.z = r.rz;
    shaft.rotation.x = r.rx;
    shaft.renderOrder = 5;
    godRayGroup.add(shaft);
  });
  group.add(godRayGroup);

  return { group, skyMat, distBoat, mistGroup, godRayGroup };
}

// Create the main harbor water surface with REAL planar reflection (posterized into crisp anime color blocks),
// wave motion, gust ripple patch, rain concentric ripples, shoreline cel foam, and Boat 4 V-wake.
export function createHarborWater(renderer, size = 44) {
  const refRT = new THREE.WebGLRenderTarget(1536, 1536, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
  });
  const puddleRT = new THREE.WebGLRenderTarget(768, 768, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
  });
  const refCam = new THREE.PerspectiveCamera();
  const puddleCam = new THREE.PerspectiveCamera();
  const refMatrix = new THREE.Matrix4();
  const puddleMatrix = new THREE.Matrix4();

  // Track up to 10 wake trail nodes for the animated undocking boat
  const wakePoints = Array.from({ length: 10 }, () => new THREE.Vector4(999, 999, 0, 0));

  const waterGeo = new THREE.PlaneGeometry(size, size, 120, 120);
  waterGeo.rotateX(-Math.PI / 2);

  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: GLOBAL_UNIFORMS.uTime,
      uCloudOffset: GLOBAL_UNIFORMS.uCloudOffset,
      uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
      uRainIntensity: GLOBAL_UNIFORMS.uRainIntensity,
      uGustStrength: GLOBAL_UNIFORMS.uGustStrength,
      uGustPos: GLOBAL_UNIFORMS.uGustPos,
      uSunDir: GLOBAL_UNIFORMS.uSunDirWorld,
      uReflectionMap: { value: refRT.texture },
      uRefMatrix: { value: refMatrix },
      uShallowCol: { value: new THREE.Color(PALETTE.waterShallow) },
      uMidCol: { value: new THREE.Color(PALETTE.waterMid) },
      uDeepCol: { value: new THREE.Color(PALETTE.waterDeep) },
      uFoamCol: { value: new THREE.Color(PALETTE.foamWhite) },
      uWakePoints: { value: wakePoints },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uGustStrength;
      uniform float uGustPos;
      uniform mat4 uRefMatrix;
      varying vec3 vWorldPos;
      varying vec4 vRefCoord;
      varying float vWaveH;

      void main() {
        vec3 p = position;
        // Subtle rolling harbor swell
        float w1 = sin(p.x * 0.42 + uTime * 1.15) * cos(p.z * 0.36 + uTime * 0.92) * 0.042;
        float w2 = sin(p.x * 0.85 - p.z * 0.62 + uTime * 1.72) * 0.018;
        // Gust traveling ripple amplification (from sea +x/-z toward shore -x/+z)
        float diag = (p.x - p.z) * 0.707;
        float gustBand = exp(-pow((diag - uGustPos) * 0.14, 2.0)) * uGustStrength;
        float wGust = sin(diag * 3.8 - uTime * 7.5) * 0.022 * gustBand;
        p.y += w1 + w2 + wGust;
        vWaveH = w1 + w2 + wGust;

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vRefCoord = uRefMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uCloudOffset;
      uniform float uCloudDim;
      uniform float uRainIntensity;
      uniform float uGustStrength;
      uniform float uGustPos;
      uniform vec3 uSunDir;
      uniform sampler2D uReflectionMap;
      uniform vec3 uShallowCol;
      uniform vec3 uMidCol;
      uniform vec3 uDeepCol;
      uniform vec3 uFoamCol;
      uniform vec4 uWakePoints[10];
      varying vec3 vWorldPos;
      varying vec4 vRefCoord;
      varying float vWaveH;

      float h21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 43.21);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
          mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float cloudShade(vec2 xz) {
        vec2 p = xz * 0.042 + uCloudOffset;
        float n = noise(p) * 0.6 + noise(p * 2.1 + 3.7) * 0.4;
        float band = smoothstep(0.42, 0.72, n);
        return mix(1.0, 0.64, band * (0.35 + uCloudDim * 0.65));
      }

      // Signed distance to the L-shaped harbor concrete shoreline (negative = inside land)
      float shoreDist(vec2 xz) {
        // Fore quay: x in [-22, 4.0], z in [7.0, 22]
        vec2 df = max(vec2(xz.x - 4.0, 7.0 - xz.y), 0.0);
        float dFore = length(df);
        // West quay: x in [-22, -4.5], z in [-22, 7.0]
        vec2 dw = max(vec2(xz.x - (-4.5), 0.0), 0.0);
        if (xz.y > 7.0) dw.y = xz.y - 7.0;
        float dWest = length(dw);
        // Breakwater: x in [-4.5, 5.8], z in [-15.4, -12.2]
        vec2 db = max(max(vec2(-4.5 - xz.x, xz.x - 5.8), 0.0), max(vec2(-15.4 - xz.y, xz.y - (-12.2)), 0.0));
        float dBw = length(db);
        // Lighthouse bastion at (5.8, -13.8) radius 1.9
        float dLh = max(length(xz - vec2(5.8, -13.8)) - 1.9, 0.0);
        // Slipway footprint x in [4.0, 8.6], z in [12.2, 17.6]
        vec2 ds = max(max(vec2(4.0 - xz.x, xz.x - 8.6), 0.0), max(vec2(12.2 - xz.y, xz.y - 17.6), 0.0));
        float dSlip = length(ds);
        return min(min(dFore, dWest), min(min(dBw, dLh), dSlip));
      }

      // Animated concentric raindrop ripples across the harbor surface
      float rainRipple(vec2 xz, float t, float scale) {
        vec2 cell = floor(xz * scale);
        vec2 f = fract(xz * scale) - 0.5;
        float rnd = h21(cell + scale);
        float phase = fract(t * (0.42 + rnd * 0.25) + rnd);
        float d = length(f - (vec2(h21(cell + 3.1), h21(cell + 7.7)) - 0.5) * 0.45);
        float r = phase * 0.44;
        float ring = smoothstep(0.055, 0.012, abs(d - r)) * (1.0 - phase);
        float isActive = step(1.0 - uRainIntensity * 0.65, h21(cell + floor(t * 0.45) * 1.37));
        return ring * isActive;
      }

      void main() {
        vec2 xz = vWorldPos.xz;
        float distShore = shoreDist(xz);
        float cloudF = cloudShade(xz);

        // Gust fine-ripple patch sweeping across water
        float diag = (xz.x - xz.y) * 0.707;
        float gustBand = exp(-pow((diag - uGustPos) * 0.14, 2.0)) * uGustStrength;
        float gustRipple = sin(diag * 7.2 - uTime * 11.0 + noise(xz * 1.5) * 3.0) * gustBand;

        // Animated ripples
        float rip1 = rainRipple(xz, uTime, 0.72);
        float rip2 = rainRipple(xz + vec2(3.7, -2.1), uTime * 1.15, 1.05);
        float rip = (rip1 + rip2 * 0.75);

        // Depth-layered base sea-glass teal color (shallow cyan-mint near walls, richer blue-teal open harbor)
        float openT = clamp((distShore * 0.12) + (xz.x + 6.0) * 0.025 + (-xz.y + 4.0) * 0.018, 0.0, 1.0);
        vec3 baseWater = mix(uShallowCol, uMidCol, smoothstep(0.0, 0.55, openT));
        baseWater = mix(baseWater, uDeepCol, smoothstep(0.45, 1.0, openT));

        // Planar reflection UV with crisp wave-sliced horizontal distortion (anime water slices!)
        vec2 refUv = (vRefCoord.xy / max(vRefCoord.w, 0.001)) * 0.5 + 0.5;
        float sliceY = sin(xz.y * 2.2 + uTime * 1.45 + sin(xz.x * 1.2) * 1.1);
        float sliceX = cos(xz.x * 1.8 - uTime * 1.2 + xz.y * 0.7);
        float distortAmp = 0.0055 + gustBand * 0.015 + abs(vWaveH) * 0.11;
        vec2 shardOffset = vec2(
          sliceY * distortAmp + gustRipple * 0.011,
          sliceX * distortAmp * 0.42 + rip * 0.004
        );
        // Clean flat horizontal anime ribbon slicing so reflections read clearly as boats & lighthouse!
        vec2 blockUv = refUv + shardOffset;
        blockUv = clamp(blockUv, 0.004, 0.996);
        vec3 refCol = texture2D(uReflectionMap, blockUv).rgb;

        // Posterize (色块化) reflections into crisp flat anime color blocks (teal, deep blue, crisp white)
        float refLum = dot(refCol, vec3(0.299, 0.587, 0.114));
        float sat = length(refCol - vec3(refLum));
        float qLum = floor(refLum * 3.0 + 0.22) / 3.0;
        vec3 blockTint;
        if (qLum > 0.66) {
          blockTint = mix(vec3(0.84, 0.96, 0.96), vec3(0.99, 1.0, 0.99), smoothstep(0.72, 0.88, refLum));
        } else if (qLum > 0.36) {
          blockTint = mix(vec3(0.22, 0.62, 0.67), vec3(0.42, 0.79, 0.80), smoothstep(0.36, 0.64, refLum));
        } else {
          blockTint = vec3(0.09, 0.31, 0.44);
        }
        vec3 refAcc = floor(refCol * 3.5 + 0.25) / 3.5;
        vec3 posterRef = mix(blockTint, refAcc * vec3(0.94, 0.97, 0.99), clamp(sat * 1.9, 0.0, 0.72));

        // Shard shatter mask (crisp horizontal flat ribbons like anime harbor water)
        float shardN = noise(vec2(xz.x * 0.75 + uTime * 0.18, xz.y * 2.8 - uTime * 0.42));
        float shardMask = smoothstep(0.32, 0.37, shardN);

        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 2.1);
        vec3 col = mix(baseWater, posterRef, clamp(0.40 + fres * 0.36 + shardMask * 0.10, 0.30, 0.78));

        // Subtle cloud shadow darkening on water
        col *= mix(0.74, 1.05, cloudF);

        // Cel-shaded organic shoreline foam collar & irregular surging wisps around tetrapods
        float fn = noise(xz * 1.45 + vec2(uTime * 0.35, -uTime * 0.25));
        float fn2 = noise(xz * 2.8 - vec2(uTime * 0.45, uTime * 0.32));
        float dTetra1 = length(xz - vec2(8.8, -14.2)) - 2.05 - (fn - 0.5) * 0.95;
        float dTetra2 = length(xz - vec2(5.4, 19.6)) - 1.95 - (fn2 - 0.5) * 0.85;
        float dFoamBase = min(distShore, min(max(dTetra1, 0.0), max(dTetra2, 0.0)));
        float foamPulse = 0.20 + 0.14 * sin(uTime * 2.1 + xz.x * 0.7 + xz.y * 0.5);
        float shoreFoam = smoothstep(foamPulse + 0.36, foamPulse, dFoamBase - fn * 0.24);
        // Organic broken anime foam wisps swirling between tetrapods (no hard geometric circle!)
        float wispMask = smoothstep(0.35, 0.68, fn * 0.65 + fn2 * 0.35);
        float tetraRing = smoothstep(0.24, 0.02, abs(dTetra1 - 0.42 - 0.28 * sin(uTime * 1.8 + fn * 3.0))) * wispMask;
        float tetraRing2 = smoothstep(0.24, 0.02, abs(dTetra2 - 0.38 - 0.25 * sin(uTime * 2.0 + 1.2 + fn2 * 3.0))) * wispMask;
        float foam = clamp(shoreFoam * 0.85 + (tetraRing + tetraRing2) * 0.78, 0.0, 1.0);

        // Boat 4 V-wake white cel foam trail (tapered ribbon chevrons instead of wide soap rings)
        float wake = 0.0;
        for (int i = 0; i < 10; i++) {
          vec4 wp = uWakePoints[i];
          if (wp.w > 0.01) {
            float d = length(xz - wp.xy);
            float r = wp.z * 0.65;
            float ring = smoothstep(0.22, 0.03, abs(d - r)) * wp.w * 0.55;
            float core = smoothstep(r * 0.95, 0.0, d) * wp.w * 0.62;
            wake = max(wake, ring + core);
          }
        }
        foam = max(foam, smoothstep(0.26, 0.52, wake) * 0.85);

        col = mix(col, uFoamCol, foam * 0.90);

        // Restrained concentric rain ripple pale rings (kept subtle so reflections shine clearly!)
        col = mix(col, vec3(0.94, 0.99, 0.99), clamp(rip * 0.28, 0.0, 0.32));
        // Gust fine-ripple crisp band gliding visibly across harbor surface from sea to shore!
        col += vec3(0.86, 0.99, 0.99) * smoothstep(0.28, 0.85, gustRipple) * 0.42;
        col += vec3(0.76, 0.94, 0.95) * gustBand * 0.12;

        // Painterly horizontal anime water sparkles (粼光) clustered along gentle shimmer bands
        float bandEnv = smoothstep(0.28, 0.78, noise(vec2(xz.x * 0.24, xz.y * 0.38 + uTime * 0.05)));
        float spN = noise(vec2(xz.x * 1.9 + uTime * 0.45, xz.y * 6.2 - uTime * 0.35));
        float spN2 = noise(vec2(xz.x * 3.4 - uTime * 0.62, xz.y * 8.4 + uTime * 0.42));
        float sparkle = smoothstep(0.76, 0.81, spN * spN2 * 1.72) * bandEnv * cloudF;
        col += vec3(1.0, 0.95, 0.76) * sparkle * 0.82;

        // Clear transparency so seabed, gravel, tires, anchor chain, seagrass, and fish show right through!
        float alpha = clamp(mix(0.44, 0.66, openT) + foam * 0.32 + rip * 0.08, 0.38, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'harborWaterSurface';
  waterMesh.position.y = WORLD.WATER_Y;
  waterMesh.renderOrder = 2;

  // Translucent cutaway water side walls (on +x = 22, +z = 22 for x>=4, -z = -22 for x>=-4.5)
  // Plus subtle dark-teal bottom meniscus line and shimmering surface rim!
  const cutawayGroup = new THREE.Group();
  cutawayGroup.name = 'waterCutawayWalls';

  const makeCutawayWall = (width, depthBottom, x, z, rotY) => {
    const h = -depthBottom;
    const geo = new THREE.PlaneGeometry(width, h, 32, 8);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: GLOBAL_UNIFORMS.uTime,
        uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
        uTopCol: { value: new THREE.Color(0x7ed4d0) },
        uMidCol: { value: new THREE.Color(0x3a9ea4) },
        uDeepCol: { value: new THREE.Color(0x1f6275) },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          // Top edge gently undulates with harbor water waves
          if (uv.y > 0.92) {
            vec4 wp0 = modelMatrix * vec4(p, 1.0);
            p.y += sin(wp0.x * 0.42 + uTime * 1.15) * cos(wp0.z * 0.36 + uTime * 0.92) * 0.042;
          }
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uCloudDim;
        uniform vec3 uTopCol;
        uniform vec3 uMidCol;
        uniform vec3 uDeepCol;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          // Layered translucent acrylic-glass anime diorama cross-section
          vec3 col = mix(uDeepCol, uMidCol, smoothstep(0.0, 0.55, vUv.y));
          col = mix(col, uTopCol, smoothstep(0.55, 0.96, vUv.y));
          // Subtle diagonal caustic light shafts inside cutaway water volume
          float shaft = sin((vUv.x * 9.0 + vUv.y * 3.0) + uTime * 0.7) * 0.5 + 0.5;
          float shaft2 = sin((vUv.x * 15.0 - vUv.y * 4.0) - uTime * 0.55) * 0.5 + 0.5;
          col += vec3(0.75, 0.96, 0.94) * pow(shaft * shaft2, 2.2) * 0.25 * (0.4 + 0.6 * vUv.y) * mix(1.0, 0.45, uCloudDim);
          // Crisp bright meniscus rim right along the waterline top edge
          float meniscus = smoothstep(0.955, 0.99, vUv.y);
          col = mix(col, vec3(0.95, 1.0, 1.0), meniscus * 0.85);
          // Subtle glass cutaway side highlight frame
          float edgeLine = max(smoothstep(0.015, 0.0, vUv.x), smoothstep(0.985, 1.0, vUv.x));
          col = mix(col, vec3(0.86, 0.98, 0.97), edgeLine * 0.45);
          float alpha = mix(0.32, 0.16, vUv.y) + meniscus * 0.42 + edgeLine * 0.14;
          gl_FragColor = vec4(col, clamp(alpha, 0.18, 0.86));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, depthBottom * 0.5, z);
    m.rotation.y = rotY;
    m.renderOrder = 3;
    return m;
  };

  // +X outer wall (full length 44m, z in [-22, +22], seated down to subRock top -3.70)
  cutawayGroup.add(makeCutawayWall(44, -3.70, 22, 0, Math.PI / 2));
  // +Z outer wall (water portion x in [4.0, 22.0] = 18m)
  cutawayGroup.add(makeCutawayWall(18, -3.70, 13.0, 22, 0));
  // -Z outer wall (water portion x in [-4.5, 22.0] = 26.5m)
  cutawayGroup.add(makeCutawayWall(26.5, -3.70, 8.75, -22, Math.PI));

  // Planar reflection helper called before main render
  const waterClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.04);
  const puddleClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WORLD.QUAY_Y + 0.02);
  const _dir = new THREE.Vector3();
  const _target = new THREE.Vector3();
  const _up = new THREE.Vector3();

  function renderReflections(scene, camera, hideObjects = [], puddleObjects = []) {
    const prevTarget = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevShadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;

    const visStates = [];
    const hideAll = [...hideObjects, waterMesh, cutawayGroup, ...puddleObjects];
    for (const o of hideAll) {
      if (!o) continue;
      visStates.push([o, o.visible]);
      o.visible = false;
    }

    // 1. Harbor Water Reflection Pass (mirror across y = 0)
    refCam.fov = camera.fov;
    refCam.aspect = camera.aspect;
    refCam.near = camera.near;
    refCam.far = camera.far;
    camera.getWorldDirection(_dir);
    _target.copy(camera.position).addScaledVector(_dir, 20.0);
    _up.copy(camera.up);

    refCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
    refCam.up.set(_up.x, -_up.y, _up.z);
    refCam.lookAt(_target.x, -_target.y, _target.z);
    refCam.updateProjectionMatrix();
    refCam.updateMatrixWorld();
    refMatrix.multiplyMatrices(refCam.projectionMatrix, refCam.matrixWorldInverse);

    renderer.clippingPlanes = [waterClipPlane];
    renderer.setRenderTarget(refRT);
    renderer.clear();
    renderer.render(scene, refCam);

    // 2. Quay Puddle Reflection Pass (mirror across y = QUAY_Y)
    if (puddleObjects.length > 0) {
      const py = WORLD.QUAY_Y;
      puddleCam.fov = camera.fov;
      puddleCam.aspect = camera.aspect;
      puddleCam.near = camera.near;
      puddleCam.far = camera.far;
      puddleCam.position.set(camera.position.x, 2 * py - camera.position.y, camera.position.z);
      puddleCam.up.set(_up.x, -_up.y, _up.z);
      puddleCam.lookAt(_target.x, 2 * py - _target.y, _target.z);
      puddleCam.updateProjectionMatrix();
      puddleCam.updateMatrixWorld();
      puddleMatrix.multiplyMatrices(puddleCam.projectionMatrix, puddleCam.matrixWorldInverse);

      renderer.clippingPlanes = [puddleClipPlane];
      renderer.setRenderTarget(puddleRT);
      renderer.clear();
      renderer.render(scene, puddleCam);
    }

    renderer.clippingPlanes = prevClip;
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevShadows;

    for (const [o, v] of visStates) o.visible = v;
  }

  return {
    waterMesh,
    cutawayGroup,
    waterMat,
    refRT,
    puddleRT,
    puddleMatrix,
    wakePoints,
    renderReflections,
  };
}

// Create reflective quay puddles that mirror actual boats, lamp post, and flying seagulls!
export function createQuayPuddles(puddleRT, puddleMatrix) {
  const group = new THREE.Group();
  group.name = 'quayPuddles';

  const makePuddleMat = (seed) => new THREE.ShaderMaterial({
    uniforms: {
      uTime: GLOBAL_UNIFORMS.uTime,
      uRainIntensity: GLOBAL_UNIFORMS.uRainIntensity,
      uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
      uRefMap: { value: puddleRT.texture },
      uRefMatrix: { value: puddleMatrix },
      uSeed: { value: seed },
    },
    vertexShader: /* glsl */ `
      uniform mat4 uRefMatrix;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec4 vRefCoord;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vRefCoord = uRefMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uRainIntensity;
      uniform float uCloudDim;
      uniform sampler2D uRefMap;
      uniform float uSeed;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec4 vRefCoord;

      float h21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 39.2);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float ang = atan(c.y, c.x);
        float wobble = 0.14 * sin(ang * 3.0 + uSeed) + 0.08 * cos(ang * 5.0 - uSeed * 1.4);
        float r = length(c) + wobble;
        float mask = smoothstep(0.92, 0.72, r);
        if (mask < 0.01) discard;

        // Subtle concentric rain ripples inside puddle
        float ripTotal = 0.0;
        for (int i = 0; i < 3; i++) {
          float fi = float(i);
          float ph = fract(uTime * (0.48 + fi * 0.13) + uSeed * 0.31 + fi * 0.37);
          vec2 center = vec2(
            sin(fi * 4.1 + uSeed + floor(uTime * 0.45 + fi)) * 0.32,
            cos(fi * 2.9 - uSeed + floor(uTime * 0.45 + fi)) * 0.32
          );
          float d = length(c - center);
          ripTotal += smoothstep(0.032, 0.008, abs(d - ph * 0.56)) * (1.0 - ph);
        }
        ripTotal *= mix(0.32, 0.82, uRainIntensity);

        vec2 ruv = (vRefCoord.xy / max(vRefCoord.w, 0.001)) * 0.5 + 0.5;
        ruv += vec2(sin(vUv.y * 28.0 + uTime * 2.4), cos(vUv.x * 24.0 - uTime * 2.1)) * (0.0025 + ripTotal * 0.011);
        ruv = clamp(ruv, 0.005, 0.995);
        vec3 refCol = texture2D(uRefMap, ruv).rgb;

        // Crisp sky-tinted puddle reflecting boats, lamp posts, wires & gulls cleanly!
        vec3 base = mix(vec3(0.66, 0.80, 0.84), refCol, 0.68);
        base = max(base, vec3(0.30, 0.46, 0.53));
        base += vec3(0.96, 1.0, 0.99) * ripTotal * 0.34;
        // Thin damp edge rim
        float wetRim = smoothstep(0.72, 0.88, r) * (1.0 - smoothstep(0.88, 0.95, r));
        base = mix(base, vec3(0.46, 0.56, 0.60), wetRim * 0.42);
        base *= mix(1.0, 0.85, uCloudDim);

        gl_FragColor = vec4(base, mask * 0.86);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  // Hero puddle near instrument cases & umbrella (reflects boats, lamp post, seagulls!)
  const puddleDefs = [
    { x: -1.6, z: 11.4, sx: 4.8, sz: 3.1, ry: 0.25, seed: 1.3 },
    { x: -7.8, z: 2.2, sx: 3.4, sz: 2.2, ry: -0.4, seed: 3.7 },
    { x: -11.2, z: 13.8, sx: 3.1, sz: 2.1, ry: 0.55, seed: 5.1 },
    { x: -0.8, z: 16.5, sx: 2.6, sz: 1.7, ry: -0.2, seed: 7.4 },
  ];
  for (const pd of puddleDefs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(pd.sx, pd.sz), makePuddleMat(pd.seed));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = pd.ry;
    m.position.set(pd.x, WORLD.QUAY_Y + 0.012, pd.z);
    m.renderOrder = 1;
    group.add(m);
  }

  return group;
}

// Create faint cel-shaded rainbow arching softly over the sea when rain eases
export function createSunshowerRainbow() {
  const geo = new THREE.RingGeometry(18, 22.8, 64, 1, 0, Math.PI);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        if (uOpacity < 0.005) discard;
        float r = (length(vPos.xy) - 18.0) / 4.8;
        float band = floor(r * 6.0) / 6.0;
        vec3 col;
        if (band < 0.17) col = vec3(0.68, 0.72, 0.96);
        else if (band < 0.34) col = vec3(0.60, 0.88, 0.96);
        else if (band < 0.50) col = vec3(0.66, 0.94, 0.78);
        else if (band < 0.67) col = vec3(0.98, 0.93, 0.66);
        else if (band < 0.84) col = vec3(0.99, 0.78, 0.62);
        else col = vec3(0.96, 0.66, 0.68);
        float edge = smoothstep(0.0, 0.16, r) * (1.0 - smoothstep(0.84, 1.0, r));
        float arcFade = smoothstep(0.0, 2.8, vPos.y);
        gl_FragColor = vec4(col, edge * arcFade * uOpacity * 0.42);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'rainbowArc';
  mesh.position.set(16, -0.5, -36);
  mesh.rotation.y = -0.35;
  mesh.renderOrder = 4;
  return { mesh, mat };
}

// Create diagonal sunshower rain streaks (warm golden glint in sunlight, slanting steeper in gusts)
export function createSunshowerRain(count = 720) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 6);
  const seeds = new Float32Array(count * 2);
  const rngSeed = (i) => {
    const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let i = 0; i < count; i++) {
    const bx = (rngSeed(i * 3.1 + 1) - 0.5) * 46;
    const by = rngSeed(i * 3.1 + 2) * 24 + 0.5;
    const bz = (rngSeed(i * 3.1 + 3) - 0.5) * 46;
    const len = 0.75 + rngSeed(i * 5.7) * 0.65;
    // Start & end vertices of streak (animated in shader)
    positions[i * 6 + 0] = bx;
    positions[i * 6 + 1] = by;
    positions[i * 6 + 2] = bz;
    positions[i * 6 + 3] = bx;
    positions[i * 6 + 4] = by - len;
    positions[i * 6 + 5] = bz;
    seeds[i * 2 + 0] = rngSeed(i * 7.3 + 11);
    seeds[i * 2 + 1] = 0.0; // bottom vertex=1 below
  }
  const isEnd = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    isEnd[i * 2 + 0] = 0.0;
    isEnd[i * 2 + 1] = 1.0;
    seeds[i * 2 + 1] = seeds[i * 2 + 0];
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(isEnd, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: GLOBAL_UNIFORMS.uTime,
      uRainIntensity: GLOBAL_UNIFORMS.uRainIntensity,
      uGustStrength: GLOBAL_UNIFORMS.uGustStrength,
      uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aEnd;
      uniform float uTime;
      uniform float uRainIntensity;
      uniform float uGustStrength;
      varying float vAlpha;
      varying float vGold;
      void main() {
        float speed = 13.0 + aSeed * 5.0;
        float slant = 0.40 + uGustStrength * 0.28;
        vec3 p = position;
        float cycle = mod(p.y - uTime * speed, 24.0);
        if (cycle < 0.0) cycle += 24.0;
        float baseY = cycle + 0.2;
        float len = (0.36 + aSeed * 0.32) * (1.0 + uGustStrength * 0.28);
        p.y = baseY - aEnd * len;
        p.x = mod(p.x - uTime * speed * slant + 23.0, 46.0) - 23.0 - aEnd * len * slant * 0.95;
        p.z = mod(p.z + uTime * speed * slant * 0.55 + 23.0, 46.0) - 23.0 + aEnd * len * slant * 0.45;
        // Fade out sparse drops when rain intensity drops & keep foreground lens clean
        float keep = step(aSeed, 0.26 + uRainIntensity * 0.60);
        vec3 rel = p - cameraPosition;
        float camFade = smoothstep(4.0, 11.5, length(rel));
        // Stronger warm golden sparkle catching sunlight & inside diagonal sky god-ray shafts!
        float inRay = smoothstep(7.5, 1.5, abs(p.x + p.y * 0.65 - 2.0)) + smoothstep(6.5, 1.2, abs(p.x + p.y * 0.65 - 11.5));
        vGold = clamp(smoothstep(0.22, 0.85, sin(p.x * 0.26 + p.z * 0.16 + aSeed * 12.0)) + inRay * 0.65, 0.0, 1.0);
        vAlpha = keep * camFade * mix(0.11, 0.26, aSeed) * (1.0 + inRay * 0.48) * (1.0 - aEnd * 0.78) * smoothstep(0.2, 2.4, baseY);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uCloudDim;
      varying float vAlpha;
      varying float vGold;
      void main() {
        if (vAlpha < 0.01) discard;
        vec3 col = mix(vec3(0.95, 0.99, 0.99), vec3(1.0, 0.90, 0.62), vGold * mix(0.92, 0.30, uCloudDim));
        gl_FragColor = vec4(col, vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const lines = new THREE.LineSegments(geo, mat);
  lines.name = 'sunshowerRain';
  lines.frustumCulled = false;
  lines.renderOrder = 6;
  return lines;
}

// Create soft pale-gold volumetric sunbeam cone/shaft (for sky shafts, warehouse high windows, boat cabins)
export function createSunbeamMaterial(strength = 0.22) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: GLOBAL_UNIFORMS.uTime,
      uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
      uStrength: { value: strength },
      uColor: { value: new THREE.Color(0xffeaa2) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalV = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCloudDim;
      uniform float uStrength;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        float edge = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.45);
        float lenFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float shimmer = 0.85 + 0.15 * sin(uTime * 1.4 + vUv.x * 12.0);
        float a = edge * lenFade * uStrength * shimmer * mix(1.0, 0.24, uCloudDim);
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
