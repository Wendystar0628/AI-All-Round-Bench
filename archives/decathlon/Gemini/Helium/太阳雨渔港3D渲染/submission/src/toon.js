import * as THREE from 'three';
import { PALETTE, WORLD } from './config.js';

// Shared animated uniforms driving sunshower lighting, cloud shadow sweep, wetness, and caustics globally.
export const GLOBAL_UNIFORMS = {
  uTime: { value: 0 },
  uCloudOffset: { value: new THREE.Vector2(0, 0) },
  uCloudDim: { value: 0.0 },        // 0 = bright sun, 1 = deepest cloud pass
  uRainIntensity: { value: 0.55 },  // 0.2 drizzle .. 1.0 denser shower
  uWetness: { value: 0.85 },
  uSunDirWorld: { value: new THREE.Vector3(...WORLD.SUN_DIR).normalize() },
  uSunColor: { value: new THREE.Color(PALETTE.sunColor) },
  uShadowTint: { value: new THREE.Color(PALETTE.shadowTeal) },
  uGustStrength: { value: 0.0 },
  uGustPos: { value: -28.0 },       // Leading edge position along gust travel direction
};

// Cached 4-band crisp-yet-soft anime toon gradient ramp texture
let _toonGradientMap = null;
export function getToonGradientMap() {
  if (_toonGradientMap) return _toonGradientMap;
  // Softly stepped 4-value ramp for high-key anime illustration look (no muddy pure black band)
  const data = new Uint8Array([
    102, 118, 128, 255,   // Deep cool shadow band (never pitch black!)
    146, 162, 170, 255,   // Mid-shadow soft terminator
    218, 224, 222, 255,   // Bright midtone
    255, 255, 248, 255,   // Sunlit warm highlight
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  _toonGradientMap = tex;
  return tex;
}

// Compute smooth averaged-normal attribute so inverted-hull outlines don't split on hard box corners
function buildSmoothNormalGeometry(geometry) {
  const g = geometry.clone();
  const pos = g.attributes.position;
  if (!pos) return g;
  if (!g.attributes.normal) g.computeVertexNormals();
  const norm = g.attributes.normal;
  const map = new Map();
  const key = (i) =>
    `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;

  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    let acc = map.get(k);
    if (!acc) {
      acc = [0, 0, 0];
      map.set(k, acc);
    }
    acc[0] += norm.getX(i);
    acc[1] += norm.getY(i);
    acc[2] += norm.getZ(i);
  }
  const smooth = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const acc = map.get(key(i));
    const len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
    smooth[i * 3] = acc[0] / len;
    smooth[i * 3 + 1] = acc[1] / len;
    smooth[i * 3 + 2] = acc[2] / len;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(smooth, 3));
  return g;
}

// Reusable GLSL cloud-shadow & caustic helpers injected into toon materials
const TOON_PARS_EXTRA = /* glsl */ `
uniform float uTime;
uniform vec2 uCloudOffset;
uniform float uCloudDim;
uniform float uWetness;
uniform vec3 uSunDirWorld;
uniform vec3 uShadowTint;
uniform float uMatWet;
uniform float uMatRim;
uniform float uMatCaustics;
uniform float uMatCausticsY;
uniform float uMatShadowStrength;
uniform float uMatCloudDisable;
uniform float uMatSpecSize;
uniform float uMatSpecStrength;
uniform float uMatAlphaClip;
varying vec3 vWorldPosToon;
varying vec3 vWorldNormalToon;

float hash21Toon(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2Toon(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21Toon(i);
  float b = hash21Toon(i + vec2(1.0, 0.0));
  float c = hash21Toon(i + vec2(0.0, 1.0));
  float d = hash21Toon(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float cloudShadeToon(vec2 xz) {
  vec2 p = xz * 0.042 + uCloudOffset;
  float n = noise2Toon(p) * 0.6 + noise2Toon(p * 2.1 + 3.7) * 0.4;
  float band = smoothstep(0.42, 0.72, n);
  return mix(1.0, 0.66, band * (0.35 + uCloudDim * 0.65));
}

float causticWebToon(vec2 uv, float t) {
  float c1 = sin(uv.x * 4.5 + t * 1.15 + sin(uv.y * 3.8 - t * 0.85) * 1.1);
  float c2 = sin(uv.y * 5.2 - t * 0.92 + sin(uv.x * 4.1 + t * 0.73) * 1.0);
  float c3 = sin((uv.x + uv.y) * 3.7 + t * 0.65);
  float web = pow(clamp(1.0 - abs(c1 + c2 * 0.7) * 0.65, 0.0, 1.0), 3.0);
  float web2 = pow(clamp(1.0 - abs(c3) * 0.85, 0.0, 1.0), 4.0);
  return clamp(web * 0.85 + web2 * 0.35, 0.0, 1.0);
}
`;

// Create a richly styled Japanese anime cel-shaded MeshToonMaterial with teal shadows, wet sheen,
// warm golden glints, moving cloud shadows, and optional swaying water caustics.
export function createToonMaterial(opts = {}) {
  const {
    color = 0xffffff,
    map = null,
    emissive = 0x000000,
    emissiveIntensity = 1.0,
    emissiveMap = null,
    transparent = false,
    opacity = 1.0,
    side = THREE.FrontSide,
    alphaTest = 0,
    depthWrite = true,
    vertexColors = false,
    wet = 0.25,               // Wet sky sheen & specular response (0 = dry, 1 = wet concrete/paint)
    rim = 0.16,               // Warm sunlit rim highlight
    specSize = 0.91,          // Higher = tighter crisp anime highlight
    specStrength = 0.22,
    caustics = 0.0,           // Water caustic reflection projection (ceilings, hulls, seabed)
    causticsY = 0.0,          // Direction/reference Y height
    shadowStrength = 0.38,    // How strongly shadow faces tint toward deep teal
    cloudDisable = 0.0,       // 1 for indoor elements that ignore outdoor cloud shadow
    polygonOffset = false,
    polygonOffsetFactor = 0,
    polygonOffsetUnits = 0,
  } = opts;

  const mat = new THREE.MeshToonMaterial({
    color,
    map,
    emissive,
    emissiveIntensity,
    emissiveMap,
    gradientMap: getToonGradientMap(),
    transparent,
    opacity,
    side,
    alphaTest,
    depthWrite,
    vertexColors,
    polygonOffset,
    polygonOffsetFactor,
    polygonOffsetUnits,
  });

  mat.userData.toonKey = `${wet}|${rim}|${caustics}|${shadowStrength}|${cloudDisable}|${specSize}|${specStrength}`;
  mat.customProgramCacheKey = () => 'harbor-anime-toon-v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = GLOBAL_UNIFORMS.uTime;
    shader.uniforms.uCloudOffset = GLOBAL_UNIFORMS.uCloudOffset;
    shader.uniforms.uCloudDim = GLOBAL_UNIFORMS.uCloudDim;
    shader.uniforms.uWetness = GLOBAL_UNIFORMS.uWetness;
    shader.uniforms.uSunDirWorld = GLOBAL_UNIFORMS.uSunDirWorld;
    shader.uniforms.uShadowTint = GLOBAL_UNIFORMS.uShadowTint;
    shader.uniforms.uMatWet = { value: wet };
    shader.uniforms.uMatRim = { value: rim };
    shader.uniforms.uMatCaustics = { value: caustics };
    shader.uniforms.uMatCausticsY = { value: causticsY };
    shader.uniforms.uMatShadowStrength = { value: shadowStrength };
    shader.uniforms.uMatCloudDisable = { value: cloudDisable };
    shader.uniforms.uMatSpecSize = { value: specSize };
    shader.uniforms.uMatSpecStrength = { value: specStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWorldPosToon;
varying vec3 vWorldNormalToon;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 wpToon = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  wpToon = instanceMatrix * wpToon;
#endif
wpToon = modelMatrix * wpToon;
vWorldPosToon = wpToon.xyz;
vec3 wnToon = objectNormal;
#ifdef USE_INSTANCING
  wnToon = mat3( instanceMatrix ) * wnToon;
#endif
vWorldNormalToon = normalize( mat3( modelMatrix ) * wnToon );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${TOON_PARS_EXTRA}`)
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 N = normalize(vWorldNormalToon);
          vec3 V = normalize(cameraPosition - vWorldPosToon);
          vec3 L = normalize(uSunDirWorld);
          float cloudF = mix(cloudShadeToon(vWorldPosToon.xz), 1.0, uMatCloudDisable);

          // Stepped lit amount drives deep-teal shadow tint (cool shadows vs warm sunlit faces)
          float directLum = dot(reflectedLight.directDiffuse, vec3(0.3333));
          float litMask = smoothstep(0.08, 0.42, directLum);
          vec3 tealShadow = mix(outgoingLight, outgoingLight * uShadowTint * 2.15 + uShadowTint * 0.085, uMatShadowStrength * (1.0 - litMask));
          outgoingLight = mix(tealShadow, outgoingLight * mix(0.76, 1.04, cloudF), litMask);

          // Wet sky sheen & crisp anime highlight on rain-damp surfaces
          float wetAmt = uMatWet * uWetness;
          if (wetAmt > 0.01) {
            float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.8);
            float upFacing = smoothstep(-0.1, 0.85, N.y);
            vec3 skySheenCol = vec3(0.82, 0.94, 0.97);
            outgoingLight += skySheenCol * fres * wetAmt * (0.11 + 0.16 * upFacing) * mix(0.55, 1.0, cloudF);

            vec3 H = normalize(L + V);
            float spec = dot(N, H);
            float stepSpec = smoothstep(uMatSpecSize - 0.03, uMatSpecSize + 0.03, spec);
            outgoingLight += vec3(1.0, 0.95, 0.80) * stepSpec * uMatSpecStrength * wetAmt * litMask * cloudF;
          }

          // Subtle warm golden rim edge on sunlit silhouettes
          if (uMatRim > 0.005) {
            float rimF = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.2);
            float sunSide = smoothstep(-0.15, 0.65, dot(N, L) * 0.6 + 0.4);
            float rimBand = smoothstep(0.45, 0.68, rimF) * sunSide * cloudF;
            outgoingLight += vec3(1.0, 0.93, 0.72) * rimBand * uMatRim;
          }

          // Swaying cel-stylized water caustics for ceilings, hull undersides, quay bottom & seabed
          if (uMatCaustics > 0.005) {
            float yMask = 1.0;
            vec2 cUv = vWorldPosToon.xz * 0.58;
            vec3 cTint = vec3(0.76, 0.98, 0.95);
            if (uMatCausticsY > 0.5) {
              // Delicate dappled sea-glass & warm-gold caustics on ceilings!
              yMask = smoothstep(0.0, -0.35, N.y) * 0.55;
              cUv = vWorldPosToon.xz * 0.72;
              cTint = vec3(0.84, 0.98, 0.92);
            } else {
              // Underwater / near-water projection: exclude dry outer cutaway side walls!
              float isDryOuter = max(
                step(21.85, vWorldPosToon.z) * step(vWorldPosToon.x, 4.02),
                max(step(vWorldPosToon.x, -21.85), step(vWorldPosToon.z, -21.85) * step(vWorldPosToon.x, -4.48))
              );
              float sideMix = smoothstep(0.65, 0.25, abs(N.y));
              cUv = mix(vWorldPosToon.xz * 0.58, vec2(vWorldPosToon.x + vWorldPosToon.z, vWorldPosToon.y * 1.35) * 0.65, sideMix);
              float sideSoft = mix(1.0, 0.50, sideMix);
              yMask = (1.0 - isDryOuter) * sideSoft * smoothstep(0.28, -0.55, vWorldPosToon.y) * smoothstep(-0.5, 0.5, N.y + 0.35);
            }
            float cw = causticWebToon(cUv, uTime * 1.05);
            float stepC = smoothstep(0.40, 0.68, cw);
            outgoingLight += cTint * stepC * uMatCaustics * yMask * mix(0.35, 0.90, cloudF);
          }
        }
        #include <opaque_fragment>`
      );
  };

  return mat;
}

// Shared outline materials
const _outlineMatCache = new Map();
export function getOutlineMaterial(thickness = 0.028, color = PALETTE.outlineInk, opacity = 0.92) {
  const key = `${thickness.toFixed(4)}_${color}_${opacity}`;
  if (_outlineMatCache.has(key)) return _outlineMatCache.get(key);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        // Subtle distance-compensated outline thickness so lines stay crisp at zoom & wide hero angle
        float distScale = clamp(-mvPos.z * 0.042, 0.55, 2.2);
        vec3 extruded = position + normalize(normal) * uThickness * distScale;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
    side: THREE.BackSide,
    transparent: opacity < 0.99,
    depthWrite: opacity >= 0.99,
  });
  _outlineMatCache.set(key, mat);
  return mat;
}

// Shared crease line material for architectural edges
const _edgeMatCache = new Map();
export function getEdgeLineMaterial(color = PALETTE.outlineInk, opacity = 0.48) {
  const key = `${color}_${opacity}`;
  if (_edgeMatCache.has(key)) return _edgeMatCache.get(key);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: opacity < 0.99,
    opacity,
    depthWrite: false,
  });
  _edgeMatCache.set(key, mat);
  return mat;
}

// Add crisp inverted-hull outline child to a mesh (uses smoothed normals so boxes don't split)
export function addHullOutline(mesh, thickness = 0.025, color = PALETTE.outlineInk, opacity = 0.88) {
  const geo = buildSmoothNormalGeometry(mesh.geometry);
  const outline = new THREE.Mesh(geo, getOutlineMaterial(thickness, color, opacity));
  outline.name = 'outline';
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.userData.isOutline = true;
  mesh.add(outline);
  return outline;
}

// Add crisp anime crease lines (for concrete architecture, buildings, steps, frames)
export function addEdgeLines(mesh, thresholdAngle = 28, color = PALETTE.outlineInk, opacity = 0.44) {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const lines = new THREE.LineSegments(edges, getEdgeLineMaterial(color, opacity));
  lines.name = 'edgeLines';
  lines.userData.isOutline = true;
  mesh.add(lines);
  return lines;
}

// Convenience helper creating a shadowed cel-shaded mesh with optional hull outline or edge lines
export function makeToonMesh(geometry, material, opts = {}) {
  const {
    castShadow = true,
    receiveShadow = true,
    outline = 0,
    edges = 0,
    outlineColor = PALETTE.outlineInk,
    edgeOpacity = 0.46,
    name = '',
  } = opts;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  if (name) mesh.name = name;
  if (outline > 0) addHullOutline(mesh, outline, outlineColor, 0.88);
  if (edges > 0) addEdgeLines(mesh, edges, outlineColor, edgeOpacity);
  return mesh;
}

// Semi-transparent anime glass material (clear, crisp cyan-white rim reflection, see-through interiors!)
export function createAnimeGlassMaterial(opts = {}) {
  const {
    tint = 0xdff4f8,
    opacity = 0.24,
    doubleSide = false,
  } = opts;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTint: { value: new THREE.Color(tint) },
      uOpacity: { value: opacity },
      uSunDir: GLOBAL_UNIFORMS.uSunDirWorld,
      uTime: GLOBAL_UNIFORMS.uTime,
      uCloudDim: GLOBAL_UNIFORMS.uCloudDim,
      uRainIntensity: GLOBAL_UNIFORMS.uRainIntensity,
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNorm;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNorm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uOpacity;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCloudDim;
      uniform float uRainIntensity;
      varying vec3 vWorldPos;
      varying vec3 vWorldNorm;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(gl_FrontFacing ? vWorldNorm : -vWorldNorm);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);

        // Delicate anime diagonal window sheen bands (subtle so interiors stay razor sharp!)
        float diag = fract((vUv.x * 0.72 + vUv.y * 0.95) * 1.15);
        float streak1 = smoothstep(0.16, 0.18, diag) * (1.0 - smoothstep(0.22, 0.24, diag));
        float streak2 = smoothstep(0.29, 0.305, diag) * (1.0 - smoothstep(0.32, 0.335, diag));
        float streak = (streak1 * 0.42 + streak2 * 0.24) * mix(1.0, 0.45, uCloudDim);

        // Tiny delicate raindrop beads & fine vertical trails (no oversized white dots!)
        vec2 dp = vUv * vec2(18.0, 14.0) + vec2(0.0, uTime * 0.055);
        vec2 id = floor(dp);
        vec2 f = fract(dp) - 0.5;
        float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);
        float drop = smoothstep(0.068, 0.022, length(f * vec2(1.15, 0.65))) * step(1.0 - 0.19 * uRainIntensity, h);

        vec3 col = mix(uTint, vec3(0.97, 1.0, 1.0), fres * 0.45 + streak * 0.62);
        col += vec3(1.0, 0.96, 0.80) * drop * 0.72;
        float alpha = clamp(uOpacity * 0.78 + fres * 0.20 + streak * 0.14 + drop * 0.28, 0.06, 0.56);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}
