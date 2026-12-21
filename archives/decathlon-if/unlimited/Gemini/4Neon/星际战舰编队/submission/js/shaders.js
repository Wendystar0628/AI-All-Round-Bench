// js/shaders.js - GLSL ES 3.00 Shaders:
// Cosmic Skybox (Nebula + Ringed Planet + Crescent Moon + Diffraction Stars),
// Directional Shadow Depth Pass, Master Voxel PBR+PCF Shadows+AO+MicroBevelNormal+DynamicLights,
// Volumetric Beams/Plumes/Bolts/Explosions/GodRays, Missile Trails, Contoured Lamellar Fleet Shields,
// HDR Dual-Kawase Bloom + Micro-Dithered ACES Filmic Composite.
window.App = window.App || {};

(function (App) {
  const S = {};

  // =========================================================================
  // 1. COSMIC SKYBOX, MULTI-LAYER DIFFRACTION STARFIELD, NEBULA, RINGED PLANET & MOON
  // =========================================================================
  S.SKY_VS = `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
    vUv = pos * 0.5 + 0.5;
    gl_Position = vec4(pos, 0.9999, 1.0);
  }`;

  S.SKY_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;

  uniform mat4 uInvViewProj;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uTime;

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(i + vec3(0,0,0));
    float n100 = hash13(i + vec3(1,0,0));
    float n010 = hash13(i + vec3(0,1,0));
    float n110 = hash13(i + vec3(1,1,0));
    float n001 = hash13(i + vec3(0,0,1));
    float n101 = hash13(i + vec3(1,0,1));
    float n011 = hash13(i + vec3(0,1,1));
    float n111 = hash13(i + vec3(1,1,1));
    float x00 = mix(n000, n100, f.x);
    float x10 = mix(n010, n110, f.x);
    float x01 = mix(n001, n101, f.x);
    float x11 = mix(n011, n111, f.x);
    return mix(mix(x00, x10, f.y), mix(x01, x11, f.y), f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    mat3 rot = mat3(0.80, 0.60, 0.0, -0.60, 0.80, 0.0, 0.0, 0.0, 1.0);
    for (int i = 0; i < 5; i++) {
      v += a * noise3(p);
      p = rot * p * 2.04 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  // Smooth, shimmer-free star layer on spherical cells with subtle diffraction halo on brightest stars
  vec3 starLayer(vec3 dir, float scale, float density, float brightness, bool withHalo) {
    vec3 p = dir * scale;
    vec3 id = floor(p);
    vec3 f = fract(p) - 0.5;
    float h = hash13(id);
    if (h < density) return vec3(0.0);
    vec3 jitter = vec3(hash13(id + 11.3), hash13(id + 27.9), hash13(id + 51.7)) - 0.5;
    vec3 df = f - jitter * 0.60;
    float d = length(df);
    float size = mix(0.032, 0.100, fract(h * 19.7));
    float core = smoothstep(size, 0.0, d);
    core = core * core;
    float halo = 0.0;
    if (withHalo && h > 0.992) {
      halo = exp(-d * 10.5) * 0.32;
    }
    float temp = fract(h * 73.1);
    vec3 tint = mix(vec3(0.64, 0.84, 1.0), vec3(1.0, 0.82, 0.60), temp);
    return tint * (core + halo) * brightness * (0.45 + 0.55 * fract(h * 131.3));
  }

  void main() {
    vec4 ndc = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
    vec4 wp = uInvViewProj * ndc;
    vec3 dir = normalize(wp.xyz / wp.w - uCamPos);
    vec3 sunDir = normalize(uSunDir);

    // Deep abyssal cosmic indigo gradient
    vec3 col = vec3(0.005, 0.010, 0.022);

    // Galactic plane tilted diagonally across the sky with dramatic dark dust rift!
    float galPlane = dot(dir, normalize(vec3(-0.32, 0.84, 0.43)));
    float galBand = exp(-pow(galPlane * 3.0, 2.0));
    vec3 q = dir * 2.5;
    float n1 = fbm(q + vec3(0.0, 1.2, 2.1));
    float n2 = fbm(q * 2.15 + vec3(n1 * 1.45, -n1 * 0.95, 3.3));
    float darkLane = smoothstep(0.40, 0.66, fbm(dir * 4.8 + vec3(4.1, 2.2, 8.7)));
    float centralRift = exp(-pow((galPlane + (n1 - 0.5) * 0.22) * 11.0, 2.0)) * smoothstep(0.32, 0.65, n2);

    // Cool oceanic teal & midnight sapphire nebula clouds
    vec3 nebCool = mix(vec3(0.015, 0.055, 0.135), vec3(0.055, 0.21, 0.36), smoothstep(0.34, 0.78, n2));
    col += nebCool * galBand * (0.65 + 0.70 * n1) * (1.0 - darkLane * 0.72) * (1.0 - centralRift * 0.62);

    // Warm golden-amber sunlit nebula rim on key-light hemisphere
    float sunAlign = max(0.0, dot(dir, sunDir));
    float warmMask = smoothstep(0.44, 0.78, n2) * galBand * pow(sunAlign, 1.25);
    col += vec3(0.46, 0.21, 0.085) * warmMask * (1.0 - darkLane * 0.55);

    // Subtle deep cobalt-cyan cosmic dust veil opposite the sun
    float antiAlign = max(0.0, dot(dir, -sunDir));
    col += vec3(0.018, 0.072, 0.148) * smoothstep(0.42, 0.80, n1) * (0.22 + 0.34 * antiAlign);

    // Multi-scale crisp starfields (varying density along galactic band!)
    col += starLayer(dir, 90.0,  0.964, 1.55, true);
    col += starLayer(dir, 170.0, 0.942, 0.88, false);
    col += starLayer(dir, 305.0, 0.910, 0.44, false) * (0.40 + 0.85 * galBand) * (1.0 - centralRift * 0.5);

    // --- COLOSSAL DISTANT RINGED GAS-GIANT CELESTIAL BODY ---
    vec3 planetDir = normalize(vec3(0.54, 0.20, 0.81));
    float planetAngR = 0.245;
    float cosP = dot(dir, planetDir);
    float sinP = sqrt(max(0.0, 1.0 - cosP * cosP));
    float planetMask = 0.0;

    // Planetary rings plane intersection
    vec3 ringNormal = normalize(vec3(-0.34, 0.88, 0.33));
    float denom = dot(dir, ringNormal);
    float ringAlpha = 0.0;
    vec3 ringColor = vec3(0.0);
    if (abs(denom) > 0.005) {
      float tRing = dot(planetDir, ringNormal) / denom;
      if (tRing > 0.0) {
        vec3 hit = dir * tRing - planetDir;
        float rDist = length(hit);
        if (rDist > planetAngR * 1.24 && rDist < planetAngR * 2.34) {
          float rf = (rDist - planetAngR * 1.24) / (planetAngR * 1.10);
          float bands = 0.55 + 0.45 * sin(rf * 54.0) * sin(rf * 19.0 + 1.1);
          float fine = 0.85 + 0.15 * sin(rf * 130.0);
          float cassini = 1.0 - smoothstep(0.018, 0.052, abs(rf - 0.62));
          float encke = 1.0 - smoothstep(0.008, 0.022, abs(rf - 0.86));
          float edgeFade = smoothstep(0.0, 0.07, rf) * smoothstep(1.0, 0.89, rf);
          float shadow = smoothstep(-0.08, 0.14, dot(normalize(hit), sunDir));
          ringAlpha = edgeFade * (0.28 + 0.44 * bands) * fine * (1.0 - cassini * 0.88) * (1.0 - encke * 0.65) * (0.14 + 0.86 * shadow);
          ringColor = mix(vec3(0.30, 0.46, 0.62), vec3(0.96, 0.78, 0.54), 0.5 + 0.5 * bands) * (0.52 + 0.68 * shadow);
        }
      }
    }

    bool ringInFront = false;
    if (abs(denom) > 0.005) {
      float tRing = dot(planetDir, ringNormal) / denom;
      ringInFront = (tRing > 0.0 && tRing < 1.0);
    }

    if (ringAlpha > 0.001 && !ringInFront) {
      col = mix(col, ringColor, ringAlpha * 0.78);
    }

    if (cosP > 0.0 && sinP < planetAngR * 1.14) {
      float rNorm = sinP / planetAngR;
      if (rNorm < 1.0) {
        planetMask = smoothstep(1.0, 0.992, rNorm);
        vec3 pRight = normalize(cross(vec3(0.0, 1.0, 0.0), planetDir));
        vec3 pUp = cross(planetDir, pRight);
        vec2 pXY = vec2(dot(dir, pRight), dot(dir, pUp)) / planetAngR;
        float pz = sqrt(max(0.0, 1.0 - dot(pXY, pXY)));
        vec3 pNorm = normalize(pRight * pXY.x + pUp * pXY.y - planetDir * pz);

        float ndl = dot(pNorm, sunDir);
        float lat = pXY.y * 5.4 + fbm(pNorm * 4.4) * 0.72;
        float bandPattern = 0.5 + 0.5 * sin(lat * 3.8);
        vec3 surfCol = mix(vec3(0.08, 0.15, 0.24), vec3(0.46, 0.36, 0.29), bandPattern);
        surfCol = mix(surfCol, vec3(0.76, 0.62, 0.47), smoothstep(0.64, 0.95, bandPattern));

        float lit = smoothstep(-0.18, 0.55, ndl);
        float limb = pow(1.0 - pz, 3.1);
        vec3 atmoRim = mix(vec3(0.16, 0.58, 0.96), vec3(1.0, 0.76, 0.40), smoothstep(-0.1, 0.6, ndl));
        vec3 pCol = surfCol * (0.022 + 0.94 * lit) + atmoRim * limb * (0.14 + 1.18 * max(0.0, ndl + 0.22));
        col = mix(col, pCol, planetMask);
      }
      float halo = exp(-max(0.0, rNorm - 0.98) * 18.0) * smoothstep(0.92, 1.0, rNorm);
      float haloLit = smoothstep(-0.2, 0.65, dot(normalize(dir - planetDir * cosP), sunDir));
      col += mix(vec3(0.15, 0.58, 0.98), vec3(1.0, 0.72, 0.36), haloLit) * halo * (0.15 + 0.78 * haloLit);
    }

    if (ringAlpha > 0.001 && ringInFront) {
      col = mix(col, ringColor, ringAlpha * 0.86);
    }

    // --- DISTANT SUNLIT CRESCENT SHEPHERD MOON (adds secondary celestial depth!) ---
    vec3 moonDir = normalize(vec3(0.24, 0.38, 0.89));
    float moonAngR = 0.042;
    float cosM = dot(dir, moonDir);
    float sinM = sqrt(max(0.0, 1.0 - cosM * cosM));
    if (cosM > 0.0 && sinM < moonAngR) {
      float mr = sinM / moonAngR;
      float mMask = smoothstep(1.0, 0.95, mr);
      vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir));
      vec3 mUp = cross(moonDir, mRight);
      vec2 mXY = vec2(dot(dir, mRight), dot(dir, mUp)) / moonAngR;
      float mz = sqrt(max(0.0, 1.0 - dot(mXY, mXY)));
      vec3 mNorm = normalize(mRight * mXY.x + mUp * mXY.y - moonDir * mz);
      float mLit = smoothstep(-0.08, 0.52, dot(mNorm, sunDir));
      float mCrat = 0.78 + 0.22 * fbm(mNorm * 9.0);
      vec3 mCol = vec3(0.56, 0.60, 0.66) * mCrat * (0.03 + 0.95 * mLit)
                + vec3(0.45, 0.72, 1.0) * pow(1.0 - mz, 3.0) * max(0.0, dot(mNorm, sunDir) + 0.2) * 0.35;
      col = mix(col, mCol, mMask);
    }

    // --- RADIANT KEY-LIGHT STAR / CORONA ---
    float sunCore = smoothstep(0.9992, 0.99992, sunAlign);
    float sunGlow = pow(sunAlign, 18.0) * 0.36 + pow(sunAlign, 140.0) * 1.15;
    col += vec3(1.0, 0.84, 0.60) * sunGlow + vec3(2.8, 2.5, 2.1) * sunCore;

    fragColor = vec4(col, 1.0);
  }`;

  // =========================================================================
  // 1B. DIRECTIONAL SUN SHADOW DEPTH SHADER (Supports Instanced + Static Voxels)
  // =========================================================================
  S.SHADOW_VS = `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPos;
  layout(location = 4) in vec4 aInstCol0;
  layout(location = 5) in vec4 aInstCol1;
  layout(location = 6) in vec4 aInstCol2;
  layout(location = 7) in vec4 aInstCol3;

  uniform mat4 uShadowVP;
  uniform mat4 uModel;
  uniform float uInstanced;
  uniform float uClipZMin;

  out float vLocalZ;

  void main() {
    mat4 M = (uInstanced > 0.5)
      ? mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3)
      : uModel;
    vLocalZ = aPos.z;
    gl_Position = uShadowVP * (M * vec4(aPos, 1.0));
  }`;

  S.SHADOW_FS = `#version 300 es
  precision highp float;
  in float vLocalZ;
  uniform float uClipZMin;
  void main() {
    if (vLocalZ < uClipZMin) discard;
  }`;

  // =========================================================================
  // 2. MASTER VOXEL PBR + PCF SHADOWS + BAKED AO + MICRO-BEVEL NORMAL + DYNAMIC LIGHTS
  // =========================================================================
  S.VOXEL_VS = `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPos;
  layout(location = 1) in float aNormalIdx;
  layout(location = 2) in float aMatId;
  layout(location = 3) in float aAO;

  // Optional instancing transform (when uInstanced > 0.5, attributes 4..7 hold instance mat4!)
  layout(location = 4) in vec4 aInstCol0;
  layout(location = 5) in vec4 aInstCol1;
  layout(location = 6) in vec4 aInstCol2;
  layout(location = 7) in vec4 aInstCol3;

  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform float uInstanced;

  out vec3 vWorldPos;
  out vec3 vWorldNormal;
  out vec3 vVoxelPos;
  out mat3 vModelRot;
  out float vAO;
  flat out int vMatId;
  flat out int vNormalIdx;

  const vec3 NORMALS[6] = vec3[6](
    vec3( 1.0,  0.0,  0.0),
    vec3(-1.0,  0.0,  0.0),
    vec3( 0.0,  1.0,  0.0),
    vec3( 0.0, -1.0,  0.0),
    vec3( 0.0,  0.0,  1.0),
    vec3( 0.0,  0.0, -1.0)
  );

  void main() {
    mat4 M = (uInstanced > 0.5)
      ? mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3)
      : uModel;

    int ni = int(aNormalIdx + 0.5);
    vec3 localN = NORMALS[clamp(ni, 0, 5)];
    vec4 wp = M * vec4(aPos, 1.0);

    mat3 rotM = mat3(M);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(rotM * localN);
    vModelRot = rotM;
    vVoxelPos = aPos;
    vAO = aAO;
    vMatId = int(aMatId + 0.5);
    vNormalIdx = ni;

    gl_Position = uViewProj * wp;
  }`;

  S.VOXEL_FS = `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vWorldNormal;
  in vec3 vVoxelPos;
  in mat3 vModelRot;
  in float vAO;
  flat in int vMatId;
  flat in int vNormalIdx;

  out vec4 fragColor;

  uniform vec4 uMatColorAlpha[32];
  uniform vec4 uMatPBR[32]; // x=rough, y=metal, z=emit, w=flags

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientSky;
  uniform vec3 uAmbientGround;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  // Real-time directional shadow mapping (exterior architectural self-shadowing!)
  uniform sampler2D uShadowMap;
  uniform mat4 uShadowVP;
  uniform float uUseShadow;
  uniform vec2 uShadowTexelSize;

  // Dynamic event / interior lighting (up to 16 lights!)
  uniform int uNumLights;
  uniform vec4 uLightPosRad[16];  // xyz = pos, w = radius
  uniform vec4 uLightColor[16];   // rgb = HDR color, w = unused

  // Special per-object animation uniforms
  uniform float uChargeProgress;  // 0..1 progressive main cannon slot ignition
  uniform float uHeat;            // 0..1 asteroid fracture molten glow
  uniform float uPulse;           // Power core breathing & thruster core modulation
  uniform float uShieldRim;       // 0..1 cyan hull rim reflection during shield activation
  uniform float uInteriorMode;    // 0 = exterior space lighting, 1 = interior atmospheric lighting
  uniform float uClipZMin;        // Optional object-space Z clip (e.g. hide aft citadel during live Bridge view)
  uniform float uTime;            // Global deterministic time for interior energy waves & holo shimmer
  uniform int uFlowMode;          // 0=none, 1=Power Core radial/axial wave, 2=Conduit Corridor axial wave, 3=Bridge holo scanlines

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float D_GGX(float ndh, float rough) {
    float a = rough * rough;
    float a2 = a * a;
    float d = ndh * ndh * (a2 - 1.0) + 1.0;
    return a2 / max(3.14159265 * d * d, 0.0001);
  }

  // Smooth 9-tap PCF directional shadow factor with normal-offset bias (zero acne on 1-unit voxels!)
  float sampleShadow(vec3 worldPos, vec3 geomN, vec3 sunL) {
    if (uUseShadow < 0.5) return 1.0;
    float ndlRaw = dot(geomN, sunL);
    if (ndlRaw <= 0.01) return 0.15;
    vec3 offsetPos = worldPos + geomN * (1.25 - 0.65 * clamp(ndlRaw, 0.0, 1.0)) + sunL * 0.55;
    vec4 sc = uShadowVP * vec4(offsetPos, 1.0);
    vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
    if (proj.x <= 0.005 || proj.x >= 0.995 || proj.y <= 0.005 || proj.y >= 0.995 || proj.z <= 0.0 || proj.z >= 0.998) {
      return 1.0;
    }
    // Smooth border fade near shadow frustum edge so distant escorts never pop
    float edgeDist = min(min(proj.x, 1.0 - proj.x), min(proj.y, 1.0 - proj.y));
    float borderFade = smoothstep(0.01, 0.08, edgeDist);

    float bias = 0.00075 + (1.0 - clamp(ndlRaw, 0.0, 1.0)) * 0.0008;
    float occ = 0.0;
    vec2 ts = uShadowTexelSize * 1.15;
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        float d = texture(uShadowMap, proj.xy + vec2(float(dx), float(dy)) * ts).r;
        occ += (proj.z - bias > d) ? 0.0 : 1.0;
      }
    }
    float lit = occ / 9.0;
    return mix(1.0, lit, borderFade * 0.86);
  }

  void main() {
    if (vVoxelPos.z < uClipZMin) discard;
    int mid = clamp(vMatId, 0, 31);
    vec4 ca = uMatColorAlpha[mid];
    vec4 pbr = uMatPBR[mid];

    vec3 albedo = ca.rgb;
    float alpha = ca.a;
    float rough = clamp(pbr.x, 0.08, 0.98);
    float metal = clamp(pbr.y, 0.0, 1.0);
    float emitStr = pbr.z;
    int flags = int(pbr.w + 0.5);

    vec3 geomN = normalize(vWorldNormal);
    if (!gl_FrontFacing && (flags & 1) != 0) geomN = -geomN;
    vec3 N = geomN;
    vec3 V = normalize(uCamPos - vWorldPos);

    // --- ANTI-ALIASED 1-VOXEL MICRO-BEVEL NORMAL GLINT & BLOCK IDENTITY ---
    // Computes exact integer voxel cell & edge bevel, smoothly faded via fwidth so far hulls never shimmer!
    vec3 faceN = abs(vec3(
      vNormalIdx <= 1 ? 1.0 : 0.0,
      (vNormalIdx == 2 || vNormalIdx == 3) ? 1.0 : 0.0,
      vNormalIdx >= 4 ? 1.0 : 0.0
    ));
    vec3 cellCoord = floor(vVoxelPos - faceN * 0.002);
    vec3 fw = fwidth(vVoxelPos);
    float maxFw = max(max(fw.x * (1.0 - faceN.x), fw.y * (1.0 - faceN.y)), fw.z * (1.0 - faceN.z));
    float voxelDetailFade = 1.0 - smoothstep(0.16, 0.58, maxFw);

    if (voxelDetailFade > 0.005) {
      // Subtle per-voxel ceramic/rock tonal micro-variation (±4%)
      float h = hash31(cellCoord) - 0.5;
      albedo *= (1.0 + h * 0.08 * voxelDetailFade);

      // Crisp micro-chamfer edge shade + subtle specular-catching bevel normal right on 1-unit boundaries!
      vec3 fracP = fract(vVoxelPos);
      vec3 edgeD = min(fracP, 1.0 - fracP) + faceN;
      float minEdge = min(edgeD.x, min(edgeD.y, edgeD.z));
      float seam = smoothstep(0.0, 0.072, minEdge);
      albedo *= mix(0.89, 1.0, mix(1.0, seam, voxelDetailFade * 0.74));

      // Gentle tangent micro-bevel tilt near block edges so specular sun/point highlights kiss every 1-voxel rim!
      if ((flags & 1) == 0 && emitStr < 0.01) {
        vec3 signedEdge = (smoothstep(0.90, 0.995, fracP) - smoothstep(0.10, 0.005, fracP)) * (1.0 - faceN);
        vec3 worldBev = normalize(vModelRot * signedEdge + vec3(0.00001));
        float bevAmt = length(signedEdge) * voxelDetailFade * 0.22;
        if (bevAmt > 0.001) {
          N = normalize(geomN + worldBev * bevAmt);
        }
      }
    }

    float ndv = max(dot(N, V), 0.001);

    // Baked Voxel Ambient Occlusion (sculptural contact shadows in every trench, step & crevice!)
    float ao = mix(0.26, 1.0, pow(clamp(vAO, 0.0, 1.0), 0.88));

    // --- BASE KEY LIGHT, REAL-TIME CAST SHADOW & HEMISPHERE ENVIRONMENT LIGHTING ---
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float ndl = max(dot(N, L), 0.0);
    float wrapNdl = clamp((dot(N, L) + 0.14) / 1.14, 0.0, 1.0);
    float ndh = max(dot(N, H), 0.0);
    float vdh = max(dot(V, H), 0.0);

    vec3 F0 = mix(vec3(0.045), albedo, metal);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
    float D = D_GGX(ndh, rough);
    vec3 kD = (1.0 - F) * (1.0 - metal);

    float shadow = (uInteriorMode > 0.5) ? 1.0 : sampleShadow(vWorldPos, geomN, L);

    // Key sun direct illumination (modulated cleanly by real-time cast shadow!)
    float keyScale = (uInteriorMode > 0.5) ? 0.22 : 1.0;
    vec3 spec = (D * F) * 0.36 * ndl;
    vec3 direct = (kD * albedo * wrapNdl * 0.94 + spec) * uSunColor * keyScale * shadow;

    // Hemisphere ambient fill (cool nebula cerulean on shadow face + deep indigo ventral bounce)
    float hemi = N.y * 0.5 + 0.5;
    vec3 ambCol = mix(uAmbientGround, uAmbientSky, hemi);
    vec3 rimDir = normalize(-uSunDir + vec3(0.0, 0.35, 0.15));
    float rimDiff = max(dot(N, rimDir), 0.0) * (1.0 - uInteriorMode * 0.6);
    float fresnelRim = pow(1.0 - ndv, 3.2);
    vec3 ambient = albedo * (1.0 - metal * 0.82) * (ambCol * 1.10 + vec3(0.10, 0.25, 0.44) * rimDiff * 0.44) * ao;

    // Dual-tone space/interior environment reflection along R = reflect(-V, N)
    vec3 R = reflect(-V, N);
    float envHemi = R.y * 0.5 + 0.5;
    vec3 envSky = mix(vec3(0.12, 0.16, 0.25), vec3(0.42, 0.54, 0.68), envHemi);
    float horizBand = exp(-abs(R.y) * 2.5);
    float sunLobe = pow(max(dot(R, L), 0.0), mix(16.0, 2.5, rough)) * (0.25 + 0.75 * shadow);
    vec3 envCol = envSky * (uInteriorMode > 0.5 ? 0.58 : 0.72)
      + vec3(0.64, 0.52, 0.36) * horizBand * (uInteriorMode > 0.5 ? 0.32 : 0.52)
      + vec3(1.18, 0.98, 0.70) * sunLobe * (uInteriorMode > 0.5 ? 0.22 : 0.88);
    vec3 F_env = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - ndv, 4.0);
    ambient += F_env * envCol * mix(0.28, 1.08, metal) * (1.0 - rough * 0.65) * ao;

    // --- DYNAMIC EVENT & INTERIOR POINT LIGHTS ---
    vec3 dynLight = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      if (i >= uNumLights) break;
      vec3 lp = uLightPosRad[i].xyz;
      float rad = uLightPosRad[i].w;
      vec3 toL = lp - vWorldPos;
      float d2 = dot(toL, toL);
      float r2 = rad * rad;
      if (d2 >= r2) continue;
      float dist = sqrt(d2);
      vec3 ld = toL / max(dist, 0.001);
      float att = pow(clamp(1.0 - dist / rad, 0.0, 1.0), 1.85);
      float lndl = max(dot(N, ld), 0.0);
      float lWrap = clamp((dot(N, ld) + 0.22) / 1.22, 0.0, 1.0);
      vec3 lh = normalize(ld + V);
      float lSpec = D_GGX(max(dot(N, lh), 0.0), max(rough, 0.16)) * 0.30 * lndl;
      vec3 lc = uLightColor[i].rgb;
      dynLight += (kD * albedo * lWrap + F0 * lSpec) * lc * att * (0.42 + 0.58 * ao);
    }

    // --- SHIELD ACTIVATION SOFT RIM REFLECTION ON HULL ARMOR ---
    if (uShieldRim > 0.005) {
      dynLight += vec3(0.08, 0.56, 0.90) * (0.10 + 0.50 * fresnelRim) * uShieldRim * (0.4 + 0.6 * ao);
    }

    // --- EMISSIVE & SPECIAL DYNAMIC MATERIALS ---
    vec3 emissive = vec3(0.0);
    if ((flags & 2) != 0) {
      // Flagship Main Cannon Sequential Charge Slots (z = +235 .. +485)
      float slotNorm = clamp((vVoxelPos.z - 228.0) / 255.0, 0.0, 1.0);
      float lit = smoothstep(slotNorm - 0.10, slotNorm + 0.04, uChargeProgress);
      float wave = smoothstep(0.15, 0.0, abs(uChargeProgress - slotNorm));
      float boost = 0.25 + lit * 2.15 + wave * 2.05;
      vec3 colC = mix(vec3(0.08, 0.62, 1.0), vec3(0.55, 0.95, 1.0), clamp(lit * 0.55 + wave * 0.6, 0.0, 1.0));
      emissive = colC * boost;
    } else if ((flags & 4) != 0) {
      // Asteroid Inner Cleavage / Fracture Plane -> Structured Volcanic Magma Cracks & Glowing Voxel Seams!
      if (uHeat > 0.005) {
        float c1 = hash31(floor(vVoxelPos * 0.45));
        float c2 = hash31(floor(vVoxelPos * 0.16));
        float vein = smoothstep(0.22, 0.80, c1 * 0.55 + c2 * 0.45);
        float hGlow = uHeat * (0.28 + 0.98 * vein);
        vec3 molten = mix(vec3(0.88, 0.14, 0.02), vec3(2.40, 0.88, 0.14), clamp(hGlow, 0.0, 1.0));
        molten = mix(molten, vec3(2.85, 1.80, 0.65), smoothstep(0.85, 1.25, hGlow));
        emissive = molten * clamp(hGlow, 0.0, 1.25);
      }
    } else if (emitStr > 0.001) {
      float modP = ((flags & 8) != 0) ? uPulse : 1.0;
      if (uFlowMode == 1) {
        // Power Core Atrium: energy spirals & breathes along vertical core veins & surges radially outward along pylons!
        float rad = length(vVoxelPos.xz);
        if (rad < 28.0) {
          float ang = atan(vVoxelPos.z, vVoxelPos.x);
          float helix = 0.55 + 0.55 * sin(ang * 4.0 + vVoxelPos.y * 0.12 - uTime * 3.8);
          float axialWave = 0.65 + 0.48 * sin(abs(vVoxelPos.y) * 0.14 - uTime * 4.4);
          modP *= axialWave * helix;
        } else {
          float outWave = 0.50 + 0.95 * pow(0.5 + 0.5 * sin(rad * 0.11 - uTime * 4.6), 3.0);
          modP *= outWave;
        }
      } else if (uFlowMode == 2) {
        // Energy Conduit Corridor: rapid longitudinal energy currents racing forward toward discharge chamber!
        float zWave = 0.52 + 0.98 * pow(0.5 + 0.5 * sin(vVoxelPos.z * 0.085 - uTime * 8.5), 3.0);
        modP *= zWave;
      } else if (uFlowMode == 3 && (flags & 1) != 0) {
        // Command Bridge: crisp holographic scanlines drifting across tactical displays & 3D fleet projection!
        float scan = 0.84 + 0.24 * sin(vVoxelPos.y * 4.2 - uTime * 5.8) * cos(vVoxelPos.x * 1.6 + uTime * 2.1);
        modP *= scan;
      }
      emissive = albedo * emitStr * modP;
    }

    vec3 color = direct + ambient + dynLight + emissive;

    // --- TRANSLUCENT 1-VOXEL GLASS / HOLOGRAM FRESNEL ENHANCEMENT ---
    if ((flags & 1) != 0) {
      float glassFres = pow(1.0 - ndv, 2.4);
      vec3 fresTint = (albedo.r > albedo.b) ? vec3(1.0, 0.68, 0.24) : vec3(0.28, 0.78, 1.0);
      color += fresTint * glassFres * 0.45;
      alpha = clamp(alpha + glassFres * 0.28, 0.10, 0.86);
    }

    // --- SUBTLE AERIAL PERSPECTIVE / ATMOSPHERIC DEPTH HAZE ---
    if (uFogDensity > 0.000001) {
      float camDist = length(vWorldPos - uCamPos);
      float fogF = 1.0 - exp(-camDist * uFogDensity);
      color = mix(color, uFogColor, clamp(fogF, 0.0, 0.82));
    }

    fragColor = vec4(color, alpha);
  }`;

  // =========================================================================
  // 3. VOLUMETRIC FX SHADER (Plumes, Beams, Bolts, Shock-Ripples, Bursts, Dust, God-Rays)
  // =========================================================================
  S.FX_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in vec2 aUv;

  uniform mat4 uViewProj;
  uniform mat4 uModel;

  out vec2 vUv;
  out vec3 vWorldPos;
  out vec3 vWorldNormal;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(uModel) * aNormal);
    vUv = aUv;
    gl_Position = uViewProj * wp;
  }`;

  S.FX_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  in vec3 vWorldPos;
  in vec3 vWorldNormal;
  out vec4 fragColor;

  uniform vec3 uCamPos;
  uniform vec3 uColorA;   // Core color
  uniform vec3 uColorB;   // Outer glow color
  uniform float uIntensity;
  uniform float uTime;
  uniform int uMode;      // 0=plume, 1=beam, 2=bolt/tracer, 3=shockring, 4=explosion, 5=spark, 6=dustPuff, 7=volumetricLightCone

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 N = normalize(vWorldNormal);
    float facing = abs(dot(N, V));

    if (uMode == 0) {
      // --- THRUSTER PLUME CONE (vUv.y: 0=nozzle root -> 1=exhaust tip) ---
      float axial = vUv.y;
      float streaks = noise2(vec2(vUv.x * 16.0, axial * 5.5 - uTime * 10.5)) * 0.55
                    + noise2(vec2(vUv.x * 32.0 + 3.1, axial * 12.0 - uTime * 17.5)) * 0.45;
      float machDiamonds = 0.86 + 0.24 * pow(0.5 + 0.5 * sin(axial * 24.0 - uTime * 14.0), 2.0) * exp(-axial * 2.5);
      float taper = pow(clamp(1.0 - axial, 0.0, 1.0), 1.42);
      float edgeSoft = pow(facing, 1.35);
      float hotRoot = exp(-axial * 5.2);
      vec3 col = mix(uColorB, uColorA, clamp(hotRoot * 1.18 + edgeSoft * 0.45, 0.0, 1.0));
      float alpha = taper * edgeSoft * (0.56 + 0.56 * streaks) * machDiamonds * smoothstep(0.0, 0.035, axial);
      fragColor = vec4(col * uIntensity * (0.85 + hotRoot * 1.45), clamp(alpha, 0.0, 1.0));
      return;
    }

    if (uMode == 1) {
      // --- SPINAL MAIN BEAM (layered flowing filaments + swirling helical energy mantle!) ---
      float edge = pow(facing, 1.55);
      float helix1 = sin(vUv.x * 25.1327 + vUv.y * 32.0 - uTime * 34.0) * 0.5 + 0.5;
      float helix2 = noise2(vec2(vUv.x * 18.0, vUv.y * 28.0 - uTime * 29.0));
      float filament = pow(sin(vUv.x * 37.699 - vUv.y * 16.0 + uTime * 24.0) * 0.5 + 0.5, 3.0);
      float endFade = smoothstep(0.0, 0.022, vUv.y) * smoothstep(1.0, 0.96, vUv.y);
      float coreHot = pow(facing, 4.2);
      vec3 col = mix(uColorB, uColorA, clamp(coreHot * 1.15 + helix1 * 0.24 + filament * 0.30, 0.0, 1.0));
      float alpha = edge * (0.58 + 0.42 * helix2 + 0.28 * helix1 + 0.25 * filament) * endFade;
      fragColor = vec4(col * uIntensity * (0.9 + coreHot * 1.55), clamp(alpha, 0.0, 1.0));
      return;
    }

    if (uMode == 2) {
      // --- PULSE BOLT / CIWS TRACER ---
      float endFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.68, vUv.y);
      float core = pow(facing, 2.1);
      vec3 col = mix(uColorB, uColorA, pow(facing, 3.0));
      fragColor = vec4(col * uIntensity, clamp(core * endFade, 0.0, 1.0));
      return;
    }

    if (uMode == 3) {
      // --- EXPANDING VOLUMETRIC ENERGY SHOCK-RIPPLE (organic textured plasma wave, never flat donut!) ---
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      float ang = atan(p.y, p.x);
      float warp = noise2(vec2(cos(ang) * 2.5 + uTime * 1.6, sin(ang) * 2.5)) * 0.11;
      float rw = r + warp - 0.05;
      float ring = exp(-pow((rw - 0.78) * 22.0, 2.0));
      float secondary = exp(-pow((rw - 0.64) * 14.0, 2.0)) * 0.24;
      float rays = 0.55 + 0.45 * sin(ang * 14.0 + uTime * 8.0) * cos(ang * 6.0 - uTime * 4.0);
      float a = (ring * (0.65 + 0.55 * rays) + secondary) * smoothstep(1.0, 0.86, r);
      vec3 col = mix(uColorB, uColorA, ring);
      fragColor = vec4(col * uIntensity * 0.76, clamp(a, 0.0, 0.82));
      return;
    }

    if (uMode == 7) {
      // --- SOFT VOLUMETRIC INTERIOR LIGHT SHAFT / HOLO PROJECTION CONE ---
      float axial = smoothstep(0.0, 0.12, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.35);
      float edge = pow(facing, 1.85);
      float dust = 0.78 + 0.22 * noise2(vec2(vUv.x * 8.0, vUv.y * 4.0 - uTime * 0.45));
      vec3 col = mix(uColorB, uColorA, clamp(1.0 - vUv.y * 0.7, 0.0, 1.0));
      fragColor = vec4(col * uIntensity, clamp(axial * edge * dust * 0.42, 0.0, 0.45));
      return;
    }

    // --- MODE 4, 5 & 6: BILLBOARD VOLUMETRIC EXPLOSION / SPARK / ROCK DUST PUFF ---
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    if (uMode == 4) {
      float ang = atan(p.y, p.x);
      float n = noise2(vec2(cos(ang) * 2.6 + uTime * 1.4, sin(ang) * 2.6 - r * 3.2));
      float core = exp(-r * r * 12.0);
      float halo = pow(clamp(1.0 - r, 0.0, 1.0), 2.15) * (0.55 + 0.65 * n);
      float spike = exp(-abs(p.x) * 20.0) * exp(-r * 3.4) * 0.32 + exp(-abs(p.y) * 20.0) * exp(-r * 3.4) * 0.32;
      vec3 col = mix(uColorB, uColorA, clamp(core * 1.25 + spike, 0.0, 1.0));
      float alpha = clamp(core + halo * 0.82 + spike, 0.0, 1.0);
      fragColor = vec4(col * uIntensity, alpha);
    } else if (uMode == 6) {
      float n = noise2(p * 2.8 + vec2(uTime * 0.35, -uTime * 0.25)) * 0.6 + noise2(p * 5.6 + 3.1) * 0.4;
      float soft = pow(clamp(1.0 - r, 0.0, 1.0), 1.65) * (0.45 + 0.75 * n);
      vec3 col = mix(uColorB, uColorA, clamp(soft * 1.2, 0.0, 1.0));
      fragColor = vec4(col, clamp(soft * uIntensity, 0.0, 0.60));
    } else {
      float glow = pow(clamp(1.0 - r, 0.0, 1.0), 2.4);
      vec3 col = mix(uColorB, uColorA, glow);
      fragColor = vec4(col * uIntensity, glow);
    }
  }`;

  // =========================================================================
  // 4. MISSILE CURVED SMOKE & EMBER TRAIL RIBBON SHADER
  // =========================================================================
  S.TRAIL_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec2 aUv;
  layout(location = 2) in float aAlpha;

  uniform mat4 uViewProj;
  out vec2 vUv;
  out float vAlpha;

  void main() {
    vUv = aUv;
    vAlpha = aAlpha;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }`;

  S.TRAIL_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  in float vAlpha;
  out vec4 fragColor;

  uniform float uTime;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x),
               mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y);
  }

  void main() {
    float across = abs(vUv.x * 2.0 - 1.0);
    float puff = noise2(vec2(vUv.y * 18.0 - uTime * 2.5, vUv.x * 4.0)) * 0.6
               + noise2(vec2(vUv.y * 36.0, vUv.x * 8.0 + 5.1)) * 0.4;
    float edge = smoothstep(1.0, 0.14 + puff * 0.36, across);
    float liveFlame = smoothstep(0.60, 0.86, vAlpha);
    float hotHead = exp(-vUv.y * 10.5) * liveFlame;
    float midAmber = exp(-vUv.y * 3.8) * (0.28 + 0.72 * liveFlame);
    vec3 smokeCol = mix(vec3(0.24, 0.34, 0.46), vec3(0.88, 0.54, 0.28), midAmber);
    vec3 col = mix(smokeCol, vec3(2.85, 1.95, 0.88), hotHead);
    float headFeather = mix(smoothstep(0.0, 0.14, vUv.y), smoothstep(0.0, 0.02, vUv.y), liveFlame);
    float a = edge * vAlpha * (0.48 + 0.52 * puff) * headFeather * smoothstep(1.0, 0.70, vUv.y);
    fragColor = vec4(col, clamp(a, 0.0, 0.90));
  }`;

  // =========================================================================
  // 5. CONTOURED LAMELLAR FLEET ENERGY SHIELD SHADER (Faceted Hull-Hugging Field!)
  // =========================================================================
  S.SHIELD_VS = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;    // Contoured ship-hugging local shell pos [-1..1]
  layout(location = 1) in vec3 aNormal;

  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform float uExpand; // Smooth outward expansion from tight hull contour (0.86 -> 1.0)

  out vec3 vLocalPos;
  out vec3 vWorldPos;
  out vec3 vWorldNormal;

  void main() {
    vec3 lp = aPos * uExpand;
    vec4 wp = uModel * vec4(lp, 1.0);
    vLocalPos = aPos;
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(uModel) * aNormal);
    gl_Position = uViewProj * wp;
  }`;

  S.SHIELD_FS = `#version 300 es
  precision highp float;
  in vec3 vLocalPos;
  in vec3 vWorldPos;
  in vec3 vWorldNormal;
  out vec4 fragColor;

  uniform vec3 uCamPos;
  uniform float uTime;
  uniform float uDeploy;    // 0 -> 1 bow-to-stern deployment progress
  uniform float uAlpha;     // Overall shield opacity
  uniform float uGridScale; // Finer lamellar grid on colossal Flagship, bolder on Escorts

  float hexEdge(vec2 p) {
    p.x *= 1.1547;
    vec2 r = vec2(1.0, 1.73205);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    vec2 gv = (dot(a, a) < dot(b, b)) ? a : b;
    float d = max(abs(gv.x), dot(abs(gv), normalize(r)));
    return smoothstep(0.435, 0.495, d);
  }

  void main() {
    if (uAlpha <= 0.002 || uDeploy <= 0.002) discard;

    float zNorm = clamp((1.0 - vLocalPos.z) * 0.5, 0.0, 1.0);
    float phi = atan(vLocalPos.y, vLocalPos.x);

    // Triplanar-blended lamellar hex pattern (zero polar pinch!)
    vec2 cylUv = vec2(phi * 1.65, vLocalPos.z * 2.75) * uGridScale;
    vec2 capUv = vLocalPos.xy * 3.4 * uGridScale;
    float poleBlend = smoothstep(0.64, 0.90, abs(vLocalPos.z));
    float hexCyl = hexEdge(cylUv + vec2(0.0, -uTime * 0.38));
    float hexCap = hexEdge(capUv + vec2(uTime * 0.14, -uTime * 0.14));
    float hex = mix(hexCyl, hexCap, poleBlend);

    // Early deployment: sleek electric-cyan & gold hull-hugging contour arcs snap into place first (zero whiteout!)
    float earlyArcPhase = smoothstep(0.0, 0.28, uDeploy) * (1.0 - smoothstep(0.26, 0.64, uDeploy));
    float meridians = smoothstep(0.94, 0.994, abs(sin(phi * 6.0 + uTime * 0.4))) * (1.0 - poleBlend * 0.90)
                    + smoothstep(0.95, 0.994, abs(sin(vLocalPos.z * 12.0 - uTime * 2.8)));
    float earlyRibbon = (meridians * 0.62 + hex * 0.48) * earlyArcPhase;

    // Bow-to-stern luminous deployment wavefront!
    float frontPos = uDeploy * 1.24;
    float behindFront = smoothstep(frontPos + 0.035, frontPos - 0.12, zNorm);
    if (behindFront <= 0.001 && earlyRibbon <= 0.01) discard;

    float waveBand = exp(-pow((zNorm - frontPos + 0.035) * 18.0, 2.0)) * smoothstep(1.16, 0.90, frontPos);

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(uCamPos - vWorldPos);
    float ndv = abs(dot(N, V));
    float fresnel = pow(1.0 - ndv, 2.85); // Razor-clear center, vivid crisp rim glow!

    // Traveling harmonic ripples & subtle flowing contour bands
    float flowRibs = smoothstep(0.87, 0.985, abs(sin(vLocalPos.z * 20.0 - uTime * 4.0 + sin(phi * 4.0) * 0.3)));
    float ripple = 0.5 + 0.5 * sin(vLocalPos.z * 10.0 - uTime * 5.6);

    // Ultra-transparent center (0.006 base) so warships never look encased in milky eggs!
    float baseFill = 0.006 + 0.026 * ripple * (1.0 - ndv);
    float pattern = hex * (0.10 + 0.56 * fresnel + 0.95 * waveBand) + flowRibs * (0.07 + 0.38 * fresnel);

    vec3 cyanDeep = vec3(0.04, 0.50, 0.96);
    vec3 cyanCore = vec3(0.22, 0.86, 1.00);
    vec3 goldEdge = vec3(1.00, 0.75, 0.30);
    vec3 col = mix(cyanDeep, cyanCore, clamp(fresnel * 0.82 + pattern * 0.5 + earlyRibbon * 0.6, 0.0, 1.0));
    col = mix(col, goldEdge, clamp(waveBand * 0.78 + earlyRibbon * 0.42, 0.0, 0.82));

    float shellEnergy = (baseFill + pow(fresnel, 1.20) * 0.82 + pattern * 0.42 + waveBand * 1.45) * behindFront;
    float energy = (shellEnergy + earlyRibbon * (0.36 + 0.55 * fresnel)) * uAlpha;
    fragColor = vec4(col * (0.92 + waveBand * 1.18 + earlyRibbon * 0.32), clamp(energy, 0.0, 0.72));
  }`;

  // =========================================================================
  // 6. FULLSCREEN HDR POST-PROCESSING (5-Level Dual-Kawase Bloom + Micro-Dithered ACES Filmic)
  // =========================================================================
  S.QUAD_VS = `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
    vUv = pos * 0.5 + 0.5;
    gl_Position = vec4(pos, 0.0, 1.0);
  }`;

  // Bright extraction + soft knee downsample (threshold 1.36 so sunlit ceramic hulls stay razor-crisp!)
  S.BLOOM_PRE_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform sampler2D uTex;
  uniform vec2 uTexelSize;

  vec3 prefilter(vec3 c) {
    float br = max(c.r, max(c.g, c.b));
    float threshold = 1.36;
    float knee = 0.52;
    float soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / (4.0 * knee + 0.0001);
    float contrib = max(soft, br - threshold) / max(br, 0.0001);
    return min(c * contrib, vec3(7.0));
  }

  void main() {
    vec2 o = uTexelSize;
    vec3 c0 = prefilter(texture(uTex, vUv + vec2(-o.x, -o.y)).rgb);
    vec3 c1 = prefilter(texture(uTex, vUv + vec2( o.x, -o.y)).rgb);
    vec3 c2 = prefilter(texture(uTex, vUv + vec2(-o.x,  o.y)).rgb);
    vec3 c3 = prefilter(texture(uTex, vUv + vec2( o.x,  o.y)).rgb);
    vec3 c4 = prefilter(texture(uTex, vUv).rgb);
    fragColor = vec4((c0 + c1 + c2 + c3) * 0.125 + c4 * 0.5, 1.0);
  }`;

  S.BLOOM_DOWN_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform sampler2D uTex;
  uniform vec2 uTexelSize;

  void main() {
    vec2 o = uTexelSize;
    vec3 sum = texture(uTex, vUv).rgb * 4.0;
    sum += texture(uTex, vUv + vec2(-o.x, -o.y)).rgb;
    sum += texture(uTex, vUv + vec2( o.x, -o.y)).rgb;
    sum += texture(uTex, vUv + vec2(-o.x,  o.y)).rgb;
    sum += texture(uTex, vUv + vec2( o.x,  o.y)).rgb;
    fragColor = vec4(sum * 0.125, 1.0);
  }`;

  S.BLOOM_UP_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  uniform sampler2D uTex;
  uniform vec2 uTexelSize;

  void main() {
    vec2 o = uTexelSize * 1.15;
    vec3 sum = vec3(0.0);
    sum += texture(uTex, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
    sum += texture(uTex, vUv + vec2( o.x * 2.0, 0.0)).rgb;
    sum += texture(uTex, vUv + vec2(0.0, -o.y * 2.0)).rgb;
    sum += texture(uTex, vUv + vec2(0.0,  o.y * 2.0)).rgb;
    sum += texture(uTex, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
    sum += texture(uTex, vUv + vec2( o.x, -o.y)).rgb * 2.0;
    sum += texture(uTex, vUv + vec2(-o.x,  o.y)).rgb * 2.0;
    sum += texture(uTex, vUv + vec2( o.x,  o.y)).rgb * 2.0;
    fragColor = vec4(sum / 12.0, 1.0);
  }`;

  S.COMPOSITE_FS = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;

  uniform sampler2D uSceneTex;
  uniform sampler2D uBloomTex;
  uniform float uExposure;
  uniform float uBloomStrength;

  vec3 aces(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec3 hdr = texture(uSceneTex, vUv).rgb;
    vec3 bloom = texture(uBloomTex, vUv).rgb;
    vec3 col = (hdr + bloom * uBloomStrength) * uExposure;

    // Gentle theatrical edge framing (subtle vignette)
    vec2 d = vUv - 0.5;
    float vig = 1.0 - dot(d, d) * 0.26;
    col *= clamp(vig, 0.74, 1.0);

    // ACES Filmic curve + sRGB gamma + 1-LSB triangular micro-dither (zero sky banding!)
    col = aces(col);
    col = pow(col, vec3(1.0 / 2.2));
    float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    fragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
  }`;

  App.Shaders = S;
})(window.App);
