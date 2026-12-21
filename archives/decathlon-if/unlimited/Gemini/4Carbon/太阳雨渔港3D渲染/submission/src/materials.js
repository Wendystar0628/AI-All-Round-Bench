import * as THREE from 'three';
import { PALETTE } from './palette.js';

// Shared global uniforms updated once per frame for all anime materials
export const SHARED_ANIME_UNIFORMS = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.56, 0.68, 0.47).normalize() },
  uShadowTeal: { value: new THREE.Color(PALETTE.shadowTeal) },
  uSkyReflect: { value: new THREE.Color(0xd5f2f7) },
  uSunGold: { value: new THREE.Color(0xffe99e) },
  uCloudCenter: { value: -40.0 },
  uCloudStrength: { value: 0.0 },
  uSkyDimming: { value: 0.0 },
  uGustFront: { value: -40.0 },
  uGustActive: { value: 0.0 },
};

// 4-step soft-crisp anime toon gradient map
let cachedGradientMap = null;
function getToonGradientMap() {
  if (cachedGradientMap) return cachedGradientMap;
  const data = new Uint8Array([
    72,  // deep sea-teal shadow band
    144, // soft transition mid-shadow
    212, // clean sunlit band
    255, // bright rim/highlight band
  ]);
  const tex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  cachedGradientMap = tex;
  return tex;
}

let matCounter = 0;

/**
 * Creates a Three.js MeshToonMaterial enhanced with authentic Japanese anime
 * background-art shading: sea-teal shadows, high-key low-contrast watercolor palette,
 * wet sky-cyan reflections, warm-gold speculars, and passing cloud shadows.
 */
export function createAnimeMaterial(options = {}) {
  const {
    color = 0xffffff,
    map = null,
    emissive = 0x000000,
    emissiveMap = null,
    emissiveIntensity = 1.0,
    wetness = 0.0,
    roughPatch = 0.0,
    shadowTintStrength = 0.36,
    transparent = false,
    opacity = 1.0,
    alphaTest = 0.0,
    side = THREE.FrontSide,
    vertexColors = false,
    depthWrite = !transparent,
    polygonOffset = false,
    polygonOffsetFactor = 0,
    polygonOffsetUnits = 0,
  } = options;

  const mat = new THREE.MeshToonMaterial({
    color,
    map,
    gradientMap: getToonGradientMap(),
    emissive,
    emissiveMap,
    emissiveIntensity,
    transparent,
    opacity,
    alphaTest,
    side,
    vertexColors,
    depthWrite,
    polygonOffset,
    polygonOffsetFactor,
    polygonOffsetUnits,
  });

  const matKey = `anime_${wetness.toFixed(2)}_${roughPatch.toFixed(2)}_${shadowTintStrength.toFixed(2)}_${++matCounter}`;
  mat.customProgramCacheKey = () => matKey;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = SHARED_ANIME_UNIFORMS.uTime;
    shader.uniforms.uSunDir = SHARED_ANIME_UNIFORMS.uSunDir;
    shader.uniforms.uShadowTeal = SHARED_ANIME_UNIFORMS.uShadowTeal;
    shader.uniforms.uSkyReflect = SHARED_ANIME_UNIFORMS.uSkyReflect;
    shader.uniforms.uSunGold = SHARED_ANIME_UNIFORMS.uSunGold;
    shader.uniforms.uCloudCenter = SHARED_ANIME_UNIFORMS.uCloudCenter;
    shader.uniforms.uCloudStrength = SHARED_ANIME_UNIFORMS.uCloudStrength;
    shader.uniforms.uSkyDimming = SHARED_ANIME_UNIFORMS.uSkyDimming;
    shader.uniforms.uWetness = { value: wetness };
    shader.uniforms.uRoughPatch = { value: roughPatch };
    shader.uniforms.uShadowTintStrength = { value: shadowTintStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAnimeWorldPos;
        varying vec3 vAnimeWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 animeWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          animeWP = instanceMatrix * animeWP;
        #endif
        animeWP = modelMatrix * animeWP;
        vAnimeWorldPos = animeWP.xyz;
        vec3 animeWN = objectNormal;
        #ifdef USE_INSTANCING
          animeWN = mat3(instanceMatrix) * animeWN;
        #endif
        vAnimeWorldNormal = normalize(mat3(modelMatrix) * animeWN);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAnimeWorldPos;
        varying vec3 vAnimeWorldNormal;
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShadowTeal;
        uniform vec3 uSkyReflect;
        uniform vec3 uSunGold;
        uniform float uCloudCenter;
        uniform float uCloudStrength;
        uniform float uSkyDimming;
        uniform float uWetness;
        uniform float uRoughPatch;
        uniform float uShadowTintStrength;

        float animeHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float animeNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(animeHash(i), animeHash(i + vec2(1.0, 0.0)), f.x),
            mix(animeHash(i + vec2(0.0, 1.0)), animeHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `// World-space passing cloud shadow modulation (10.3 云影掠过底座，地面高光一起变淡，顺着云影退去重新亮起)
        float cloudAxis = -0.75 * vAnimeWorldPos.x + 0.66 * vAnimeWorldPos.z;
        float cloudBand = (1.0 - smoothstep(4.5, 15.5, abs(cloudAxis - uCloudCenter))) * uCloudStrength * 0.64;
        float sunCloudFactor = clamp(1.0 - cloudBand - uSkyDimming * 0.45, 0.34, 1.0);

        // Extract direct light + shadow reaching this pixel
        float baseLum = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.02);
        float directLum = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114));
        float rawLit = clamp(directLum / (baseLum * 1.15), 0.0, 1.0) * sunCloudFactor;

        // Crisp-yet-gentle 3-step anime cel ramp (high-key low-contrast watercolor illustration feel)
        float celBand = smoothstep(0.07, 0.16, rawLit) * 0.58 + smoothstep(0.45, 0.56, rawLit) * 0.42;

        // Luminous deep sea-teal shadow color (8.2 & 9.2 船底和岸壁阴影中的深青色，同时保持整体低对比)
        vec3 coolShadowBase = mix(
          diffuseColor.rgb * vec3(0.58, 0.76, 0.83),
          uShadowTeal * (0.48 + 0.64 * diffuseColor.rgb),
          uShadowTintStrength
        );
        // Warm high-key sunlit color
        vec3 warmLitBase = diffuseColor.rgb * vec3(1.05, 1.03, 0.97) + vec3(0.026, 0.023, 0.012) * celBand;

        vec3 animeSurface = mix(coolShadowBase, warmLitBase, celBand);

        // Subtle underwater blue-green depth tint for submerged geometry (y < -0.04)
        vec3 wN = normalize(vAnimeWorldNormal);
        if (vAnimeWorldPos.y < -0.04) {
          float subDepth = clamp(-vAnimeWorldPos.y / 4.5, 0.0, 1.0);
          vec3 waterTint = mix(vec3(0.42, 0.82, 0.80), vec3(0.20, 0.54, 0.62), subDepth);
          animeSurface = mix(animeSurface, animeSurface * waterTint * 1.22, clamp(subDepth * 0.55 + 0.18, 0.0, 0.68));

          // Dappled underwater sunlight caustics dancing gently on submerged seabed, rocks, tires & anchor!
          if (wN.y > 0.25) {
            vec2 cp = vAnimeWorldPos.xz * 0.85;
            float cw1 = sin(cp.x * 3.4 + uTime * 1.1 + sin(cp.y * 2.6 - uTime * 0.8));
            float cw2 = cos(cp.y * 3.2 - uTime * 0.95 + cos(cp.x * 2.5 + uTime * 0.75));
            float uCaustic = smoothstep(0.52, 0.78, abs(cw1 + cw2) * 0.5) * (1.0 - subDepth * 0.45) * sunCloudFactor;
            animeSurface += vec3(0.16, 0.30, 0.28) * uCaustic * clamp(wN.y, 0.0, 1.0);
          }
        }

        // Upward sky-light bounce (high-key outdoor atmosphere)
        float skyUp = clamp(wN.y * 0.5 + 0.5, 0.0, 1.0);
        animeSurface += uSkyReflect * (0.048 * skyUp * (1.0 - 0.3 * uSkyDimming));

        // Wet surface stains, sky reflection, tiny raindrop splashes, and stepped warm-gold sun specular
        if (uWetness > 0.01 && vAnimeWorldPos.y >= -0.04) {
          float patchN = animeNoise(vAnimeWorldPos.xz * 0.52) * 0.62 + animeNoise(vAnimeWorldPos.xz * 1.85) * 0.38;
          float dampMask = smoothstep(0.34, 0.70, patchN) * uWetness;
          // Slightly darker wet patches &潮痕 on concrete/wood
          animeSurface *= mix(1.0, 0.89 - 0.05 * uRoughPatch, dampMask * clamp(wN.y, 0.0, 1.0));

          vec3 viewDirW = normalize(cameraPosition - vAnimeWorldPos);
          float fresnel = pow(1.0 - clamp(dot(viewDirW, wN), 0.0, 1.0), 2.8);
          float wetReflect = uWetness * (0.28 + 0.72 * dampMask) * clamp(wN.y, 0.0, 1.0);
          animeSurface = mix(
            animeSurface,
            uSkyReflect * (0.93 - 0.18 * uSkyDimming),
            clamp(wetReflect * (0.17 + 0.38 * fresnel), 0.0, 0.45)
          );

          // Crisp anime stepped warm brass-gold specular + wet concrete sky/sun glints (8.2 & 9.2)
          vec3 halfW = normalize(uSunDir + viewDirW);
          float specRaw = max(dot(wN, halfW), 0.0);
          float specStep = smoothstep(0.920, 0.964, specRaw) * celBand * sunCloudFactor * uWetness;
          float rimBrass = pow(1.0 - clamp(dot(viewDirW, wN), 0.0, 1.0), 3.2)
                         * smoothstep(0.15, 0.65, dot(wN, uSunDir))
                         * (1.0 - clamp(abs(wN.y), 0.0, 0.85))
                         * celBand * sunCloudFactor * uWetness;
          float wetAggGlint = 0.0;
          if (uRoughPatch > 0.25 && wN.y > 0.85) {
            float gNoise = animeNoise(vAnimeWorldPos.xz * 11.5 + viewDirW.xz * 1.5);
            wetAggGlint = smoothstep(0.83, 0.885, gNoise) * dampMask * celBand * sunCloudFactor * uRoughPatch;

            // Subtle micro raindrop splash rings on wet concrete deck!
            vec2 rCell = floor(vAnimeWorldPos.xz * 2.2);
            float rSeed = animeHash(rCell);
            if (rSeed > 0.62) {
              vec2 rLoc = fract(vAnimeWorldPos.xz * 2.2) - 0.5;
              float rPh = fract(uTime * 0.9 + rSeed * 11.7);
              float rRing = (1.0 - smoothstep(0.0, 0.04, abs(length(rLoc) - rPh * 0.36))) * (1.0 - rPh);
              animeSurface += uSkyReflect * (rRing * 0.14 * dampMask);
            }
          }
          animeSurface += uSunGold * (specStep * 0.50 + rimBrass * 0.36 + wetAggGlint * 0.30);
        }

        vec3 outgoingLight = animeSurface + totalEmissiveRadiance;`
      );
  };

  return mat;
}

// Shared ink edge material for crisp architectural / boat crease lines
const sharedInkLineMat = new THREE.LineBasicMaterial({
  color: PALETTE.inkOutline,
  transparent: true,
  opacity: 0.33,
  depthWrite: false,
});

/**
 * Attaches delicate anime ink crease lines (EdgesGeometry) to a mesh.
 */
export function addInkEdges(mesh, thresholdAngle = 28, opacity = 0.33) {
  if (!mesh || !mesh.geometry) return mesh;
  const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const mat = opacity === 0.33
    ? sharedInkLineMat
    : new THREE.LineBasicMaterial({
        color: PALETTE.inkOutline,
        transparent: true,
        opacity,
        depthWrite: false,
      });
  const lines = new THREE.LineSegments(edgesGeo, mat);
  lines.raycast = () => {};
  mesh.add(lines);
  return lines;
}

/**
 * Clear anime glass material (windows, transparent umbrella) that keeps interior props
 * 100% readable behind it while rendering crisp diagonal sky/glare highlights.
 */
export function createGlassMaterial(options = {}) {
  const {
    tint = 0xdaf4f7,
    opacity = 0.19,
    glareStrength = 0.35,
    doubleSide = true,
  } = options;

  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: {
      uTint: { value: new THREE.Color(tint) },
      uOpacity: { value: opacity },
      uGlare: { value: glareStrength },
      uSunGold: SHARED_ANIME_UNIFORMS.uSunGold,
      uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTint;
      uniform float uOpacity;
      uniform float uGlare;
      uniform vec3 uSunGold;
      uniform float uSkyDimming;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vUv;
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vWorldNormal);
        float fresnel = pow(1.0 - abs(dot(V, N)), 2.6);

        // Classic anime diagonal window reflection bands
        float diag = fract((vWorldPos.x + vWorldPos.y * 1.35 + vWorldPos.z) * 0.28);
        float streak1 = smoothstep(0.42, 0.45, diag) * (1.0 - smoothstep(0.51, 0.54, diag));
        float streak2 = smoothstep(0.58, 0.60, diag) * (1.0 - smoothstep(0.62, 0.64, diag));
        float streaks = (streak1 + streak2 * 0.7) * uGlare * (1.0 - 0.4 * uSkyDimming);

        vec3 col = mix(uTint, vec3(0.98, 1.0, 0.99), clamp(fresnel * 0.65 + streaks, 0.0, 1.0));
        col += uSunGold * streaks * 0.26;
        float alpha = clamp(uOpacity + fresnel * 0.25 + streaks * 0.26, 0.07, 0.58);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Translucent warm-sparkling anime raindrop bead shader (9.3 雨珠：在阳光下呈现细小、温暖的闪光).
 * Uses depthWrite: false so post-processing depth outlines NEVER draw dark rings around tiny droplets!
 */
export function createRainBeadMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: SHARED_ANIME_UNIFORMS.uTime,
      uSunDir: SHARED_ANIME_UNIFORMS.uSunDir,
      uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uSkyDimming;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float rim = pow(1.0 - ndv, 2.0);
        vec3 H = normalize(uSunDir + V);
        float glint = smoothstep(0.70, 0.93, max(dot(N, H), 0.0));
        float twinkle = 0.82 + 0.18 * sin(uTime * 3.8 + vWorldPos.x * 19.0 + vWorldPos.z * 23.0);

        vec3 glassTint = vec3(0.84, 0.96, 0.98);
        vec3 warmSpark = vec3(1.18, 0.97, 0.62) * twinkle * (1.0 - 0.45 * uSkyDimming);
        vec3 col = mix(glassTint, warmSpark, clamp(glint * 0.92 + rim * 0.35, 0.0, 1.0));
        float alpha = clamp(0.28 + rim * 0.42 + glint * 0.55, 0.25, 0.95);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Soft pale-golden volumetric sunbeam shader with glinting diagonal sunshower streaks inside!
 * Smooth cosine falloff eliminates all hard plane borders.
 */
export function createSunbeamMaterial(baseOpacity = 0.16) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: SHARED_ANIME_UNIFORMS.uTime,
      uCloudCenter: SHARED_ANIME_UNIFORMS.uCloudCenter,
      uCloudStrength: SHARED_ANIME_UNIFORMS.uCloudStrength,
      uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
      uBaseOpacity: { value: baseOpacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCloudCenter;
      uniform float uCloudStrength;
      uniform float uSkyDimming;
      uniform float uBaseOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        // Ultra-smooth bell falloff horizontally and vertically so ZERO plane edge is ever visible!
        float sx = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float edgeX = pow(max(sx, 0.0), 1.85);
        float edgeY = smoothstep(0.0, 0.26, vUv.y) * (1.0 - smoothstep(0.58, 1.0, vUv.y));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float viewFade = pow(abs(dot(V, normalize(vWorldNormal))), 0.85);

        // Cloud shadow attenuation at sunbeam position
        float cloudAxis = -0.75 * vWorldPos.x + 0.66 * vWorldPos.z;
        float cloudDim = (1.0 - smoothstep(4.5, 15.5, abs(cloudAxis - uCloudCenter))) * uCloudStrength * 0.80;
        float sunVis = clamp(1.0 - cloudDim - uSkyDimming * 0.72, 0.06, 1.0);

        // Sparkling diagonal rain streaks catching sunlight inside the shaft (8.2 光柱中有斜斜划过、闪闪发亮的雨丝)
        vec2 rainCoord = vec2(vUv.x * 24.0 - vUv.y * 4.2, vUv.y * 6.5 + uTime * 4.6);
        vec2 cell = floor(rainCoord);
        vec2 f = fract(rainCoord);
        float rnd = hash(cell);
        float spark = 0.0;
        if (rnd > 0.74) {
          float lineX = 1.0 - smoothstep(0.0, 0.13, abs(f.x - 0.5));
          float lineY = smoothstep(0.10, 0.40, f.y) * (1.0 - smoothstep(0.60, 0.92, f.y));
          float glintPulse = 0.65 + 0.35 * sin(uTime * 7.0 + rnd * 31.4);
          spark = lineX * lineY * glintPulse * 0.95;
        }

        vec3 col = mix(vec3(1.0, 0.92, 0.64), vec3(1.0, 0.97, 0.80), spark);
        float alpha = (uBaseOpacity + spark * 0.26) * edgeX * edgeY * viewFade * sunVis;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Authentic Anime Cellular Voronoi Water Caustics projected onto warehouse ceiling & boat cabin roofs!
 * (7.1 & 8.2 水面粼粼反光投射到船舱顶棚与仓库天花板上，缓缓摇曳)
 */
export function createCausticsMaterial(opacity = 0.28) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: SHARED_ANIME_UNIFORMS.uTime,
      uCloudCenter: SHARED_ANIME_UNIFORMS.uCloudCenter,
      uCloudStrength: SHARED_ANIME_UNIFORMS.uCloudStrength,
      uSkyDimming: SHARED_ANIME_UNIFORMS.uSkyDimming,
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCloudCenter;
      uniform float uCloudStrength;
      uniform float uSkyDimming;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      vec2 hash22(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }

      // Smooth Voronoi edge distance creates interconnected shimmering water-caustic web filaments!
      float causticWeb(vec2 p, float t) {
        vec2 n = floor(p);
        vec2 f = fract(p);
        float md1 = 8.0;
        float md2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash22(n + g);
            o = 0.5 + 0.42 * sin(t * 0.85 + 6.2831 * o);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < md1) {
              md2 = md1;
              md1 = d;
            } else if (d < md2) {
              md2 = d;
            }
          }
        }
        float edge = sqrt(md2) - sqrt(md1);
        return 1.0 - smoothstep(0.03, 0.17, edge);
      }

      void main() {
        vec2 baseP = vWorldPos.xz * 0.82 + vec2(sin(uTime * 0.35) * 0.25, cos(uTime * 0.28) * 0.25);
        float c1 = causticWeb(baseP, uTime);
        float c2 = causticWeb(baseP * 1.35 + vec2(2.7, -1.9), -uTime * 0.78 + 3.1);
        float c = clamp(c1 * 0.75 + c2 * 0.55, 0.0, 1.0);
        // Cel-stepped anime caustic ribbons
        c = smoothstep(0.28, 0.62, c);

        float fade = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x))
                   * smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.78, 1.0, vUv.y));
        float cloudAxis = -0.75 * vWorldPos.x + 0.66 * vWorldPos.z;
        float cloudDim = (1.0 - smoothstep(4.5, 15.5, abs(cloudAxis - uCloudCenter))) * uCloudStrength * 0.72;
        float sunVis = clamp(1.0 - cloudDim - uSkyDimming * 0.62, 0.14, 1.0);

        vec3 col = mix(vec3(0.52, 0.93, 0.91), vec3(1.0, 0.95, 0.74), 0.54);
        gl_FragColor = vec4(col, c * fade * uOpacity * sunVis);
      }
    `,
  });
}
