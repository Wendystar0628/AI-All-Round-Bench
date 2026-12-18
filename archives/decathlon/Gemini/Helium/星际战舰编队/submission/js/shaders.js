(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});

  const SHADERS = {};

  // =========================================================================
  // 1. VOXEL PBR + BAKED AO + ANALYTICAL BEVEL + PCF SHADOW + 20 DYNAMIC LIGHTS
  // =========================================================================
  SHADERS.voxelVert = `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec4 aNormAo; // xyz: normal, w: baked AO [0..1]
  layout(location = 2) in uint aMat;

  uniform mat4 uModel;
  uniform mat4 uViewProj;
  uniform mat4 uLightVP;
  uniform vec3 uCamPos;

  out vec3 vWorldPos;
  out vec3 vLocalPos;
  out vec3 vNormal;
  out float vAO;
  flat out uint vMat;
  out vec4 vShadowCoord;
  out float vCamDist;

  void main() {
    vec4 wp = uModel * vec4(aPos, 1.0);
    vWorldPos = wp.xyz;
    vLocalPos = aPos;
    vNormal = normalize(mat3(uModel) * aNormAo.xyz);
    vAO = aNormAo.w;
    vMat = aMat;
    vShadowCoord = uLightVP * wp;
    vCamDist = length(uCamPos - wp.xyz);
    gl_Position = uViewProj * wp;
  }`;

  SHADERS.voxelFrag = `#version 300 es
  precision highp float;
  precision highp sampler2D;

  in vec3 vWorldPos;
  in vec3 vLocalPos;
  in vec3 vNormal;
  in float vAO;
  flat in uint vMat;
  in vec4 vShadowCoord;
  in float vCamDist;

  uniform sampler2D uPalette;
  uniform sampler2D uShadowMap;
  uniform float uShadowEnabled;
  uniform vec3 uCamPos;
  uniform vec3 uKeyDir;      // toward main celestial light
  uniform vec3 uKeyColor;
  uniform vec3 uFillDir;
  uniform vec3 uFillColor;
  uniform vec3 uAmbTop;
  uniform vec3 uAmbBot;
  uniform vec3 uRimColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uTime;
  uniform float uChanBoost[6];   // emissive channel dynamic multipliers
  uniform float uRockGlow;       // per-asteroid fracture scar ignition (0..6)
  uniform float uShieldWash;     // per-ship cyan shield bounce sheen (0..1)
  uniform float uIsTransparentPass;
  uniform float uAmbientBoost;
  uniform float uExposureScale;
  uniform float uScanOriginZ;    // for energy corridor/conduit traveling waves

  // Dynamic real-time point lights (thrusters, beam, pulses, impacts, core!)
  uniform int uNumLights;
  uniform vec4 uLightPosRad[20]; // xyz = pos, w = radius
  uniform vec4 uLightCol[20];    // rgb = color * intensity, w = unused

  out vec4 outColor;

  const float PI = 3.14159265359;

  float shadowPCF(vec4 sc, vec3 N, vec3 L) {
    if (uShadowEnabled < 0.5) return 1.0;
    vec3 proj = sc.xyz / max(sc.w, 1e-5);
    proj = proj * 0.5 + 0.5;
    if (proj.x < 0.002 || proj.x > 0.998 || proj.y < 0.002 || proj.y > 0.998 || proj.z > 0.999 || proj.z < 0.0) {
      return 1.0;
    }
    float ndl = max(dot(N, L), 0.0);
    float bias = max(0.0014 * (1.0 - ndl), 0.00055);
    vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
    float sum = 0.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel * 1.35).r;
        sum += (proj.z - bias > d) ? 0.0 : 1.0;
      }
    }
    return mix(0.28, 1.0, sum / 9.0);
  }

  vec3 evalGGX(vec3 N, vec3 V, vec3 L, vec3 radiance, vec3 albedo, float rough, float metal) {
    float ndl = max(dot(N, L), 0.0);
    if (ndl <= 0.0) return vec3(0.0);
    float ndv = max(dot(N, V), 0.001);
    vec3 H = normalize(V + L);
    float ndh = max(dot(N, H), 0.0);
    float hdv = max(dot(H, V), 0.0);

    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - hdv, 5.0);

    float a = max(rough * rough, 0.045);
    float a2 = a * a;
    float denom = ndh * ndh * (a2 - 1.0) + 1.0;
    float D = a2 / (PI * denom * denom + 1e-6);

    float k = (rough + 1.0);
    k = (k * k) / 8.0;
    float g1 = ndl / (ndl * (1.0 - k) + k);
    float g2 = ndv / (ndv * (1.0 - k) + k);
    float G = g1 * g2;

    vec3 spec = (D * F * G) / max(4.0 * ndv * ndl, 0.001);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
    return (kD * albedo / PI + spec) * radiance * ndl;
  }

  void main() {
    int mi = int(vMat);
    vec4 row0 = texelFetch(uPalette, ivec2(mi, 0), 0);
    vec4 row1 = texelFetch(uPalette, ivec2(mi, 1), 0);
    vec4 row2 = texelFetch(uPalette, ivec2(mi, 2), 0);

    vec3 albedo = pow(row0.rgb, vec3(2.2)); // convert palette sRGB -> linear!
    float rough = row0.a;
    vec3 emis = row1.rgb;
    float metal = row1.a;
    float alpha = row2.r;
    int chan = int(row2.g + 0.5);

    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorldPos);

    // ---------------------------------------------------------------
    // Analytical Distance-Faded Voxel Edge Bevel & Micro-Seam!
    // Keeps every single 1.0-unit cube razor crisp up close even on
    // greedy-meshed slabs, while fading out cleanly at distance (zero moire!)
    // ---------------------------------------------------------------
    vec3 absN = abs(N);
    vec2 faceUV;
    if (absN.x > 0.5) faceUV = vLocalPos.zy;
    else if (absN.y > 0.5) faceUV = vLocalPos.xz;
    else faceUV = vLocalPos.xy;

    vec2 cellFrac = fract(faceUV);
    vec2 edgeDist = min(cellFrac, 1.0 - cellFrac);
    float edgeMin = min(edgeDist.x, edgeDist.y);
    float fw = max(fwidth(faceUV.x), fwidth(faceUV.y));
    // Fade smoothly as voxel approaches < ~4 pixels on screen
    float detailFade = 1.0 - smoothstep(0.08, 0.32, fw);

    // Micro-seam mortar line + crisp bevel darkening & subtle tonal block variance
    float seam = 1.0 - (1.0 - smoothstep(0.02, 0.085, edgeMin)) * 0.24 * detailFade;
    vec2 cellId = floor(faceUV + 0.001);
    float blockHash = fract(sin(dot(cellId + floor(vLocalPos.yz * 0.1), vec2(12.9898, 78.233))) * 43758.5453);
    float macroNoise = fract(sin(dot(floor(faceUV * 0.125), vec2(41.1, 289.7))) * 15731.3);
    float tonalVar = 1.0 + ((blockHash - 0.5) * 0.055 * detailFade) + ((macroNoise - 0.5) * 0.045);

    // Slight chamfer normal tilt along bevel edge catches glinting metallic highlights!
    if (detailFade > 0.05 && chan == 0) {
      float bevelMask = 1.0 - smoothstep(0.04, 0.14, edgeMin);
      vec2 bevelDir = (cellFrac - 0.5) * 2.0;
      float tilt = bevelMask * 0.18 * detailFade;
      if (absN.x > 0.5) N = normalize(N + vec3(0.0, bevelDir.y * tilt, bevelDir.x * tilt));
      else if (absN.y > 0.5) N = normalize(N + vec3(bevelDir.x * tilt, 0.0, bevelDir.y * tilt));
      else N = normalize(N + vec3(bevelDir.x * tilt, bevelDir.y * tilt, 0.0));
    }

    albedo *= tonalVar * seam;
    float ao = mix(0.26, 1.0, vAO);

    // Key celestial directional sunlight + PCF shadows
    vec3 Lkey = normalize(uKeyDir);
    float shad = shadowPCF(vShadowCoord, N, Lkey);
    vec3 lo = evalGGX(N, V, Lkey, uKeyColor * shad, albedo, rough, metal);

    // Opposite cool nebula bounce fill
    vec3 Lfill = normalize(uFillDir);
    lo += evalGGX(N, V, Lfill, uFillColor * ao, albedo, rough, metal);

    // Subtle cosmic hemisphere ambient + metallic broad wrap reflection
    float hemi = N.y * 0.5 + 0.5;
    vec3 ambCol = mix(uAmbBot, uAmbTop, hemi) * uAmbientBoost;
    lo += albedo * ambCol * (1.0 - metal * 0.55) * ao;
    // Pseudo-IBL specular reflection cue for bronze/titanium bevels!
    vec3 R = reflect(-V, N);
    float rHemi = R.y * 0.5 + 0.5;
    float specEnv = pow(max(dot(R, Lkey), 0.0), mix(38.0, 4.0, rough)) * 0.45 * shad;
    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 envCol = mix(uAmbBot * 0.9, uAmbTop * 1.4, rHemi) + uKeyColor * specEnv;
    lo += envCol * F0 * (1.0 - rough * 0.65) * ao;

    // Grazing Fresnel rim light for dramatic silhouette separation against deep space!
    float ndv = max(dot(N, V), 0.0);
    float rim = pow(1.0 - ndv, 3.6);
    float rimMask = 0.25 + 0.75 * max(dot(N, -Lkey) * 0.5 + 0.5, 0.0);
    lo += uRimColor * rim * rimMask * (0.28 + 0.42 * (1.0 - rough)) * ao;

    // Real-time Dynamic Point Lights (weapons, thrusters, impacts, reactor, corridor slugs!)
    for (int i = 0; i < 20; i++) {
      if (i >= uNumLights) break;
      vec4 lp = uLightPosRad[i];
      vec3 toL = lp.xyz - vWorldPos;
      float dist2 = dot(toL, toL);
      float rad = lp.w;
      if (dist2 > rad * rad) continue;
      float dist = sqrt(max(dist2, 1e-4));
      float att = clamp(1.0 - dist / rad, 0.0, 1.0);
      att = att * att / (1.0 + 0.00018 * dist2);
      vec3 L = toL / dist;
      lo += evalGGX(N, V, L, uLightCol[i].rgb * att, albedo, rough, metal);
    }

    // Animated Emissive Voxel Channels (retaining exact voxel cube borders!)
    vec3 finalEmis = vec3(0.0);
    if (chan == 1) {
      float wave = 0.86 + 0.14 * sin(uTime * 3.1 + vLocalPos.z * 0.08 + vLocalPos.y * 0.06);
      finalEmis = emis * uChanBoost[1] * wave;
    } else if (chan == 2) {
      float flicker = 0.90 + 0.10 * sin(uTime * 11.0 + vLocalPos.x * 0.35 + vLocalPos.z * 0.2);
      finalEmis = emis * uChanBoost[2] * flicker;
    } else if (chan == 3) {
      float scan = 0.84 + 0.16 * sin(uTime * 2.2 + vLocalPos.z * 0.14 - vLocalPos.y * 0.25);
      finalEmis = emis * uChanBoost[3] * scan;
    } else if (chan == 4) {
      float chase = 0.65 + 0.35 * sin(uTime * 4.5 - vLocalPos.z * 0.12 + uScanOriginZ);
      finalEmis = emis * uChanBoost[4] * chase;
    } else if (chan == 5) {
      // Asteroid fracture scar glowing rock (dark before hit, blazing molten amber during split!)
      float pulse = 0.85 + 0.15 * sin(uTime * 5.0 + vLocalPos.x * 0.25 + vLocalPos.y * 0.25);
      finalEmis = vec3(1.00, 0.44, 0.10) * uRockGlow * pulse * (0.4 + 0.6 * blockHash);
    } else {
      finalEmis = emis * uChanBoost[0];
    }

    // Subtle crisp bevel dark line on emissives too so they stay unmistakably voxel!
    if (dot(finalEmis, vec3(1.0)) > 0.05) {
      finalEmis *= mix(1.0, seam * 0.92 + 0.08, 0.65);
    }

    // Shield Activation Hull Bounce Sheen!
    if (uShieldWash > 0.005) {
      float sweep = 0.6 + 0.4 * sin(vLocalPos.z * 0.03 - uTime * 4.0);
      lo += vec3(0.20, 0.78, 1.0) * (rim * 0.95 + 0.20) * uShieldWash * sweep * ao;
    }

    vec3 color = (lo + finalEmis) * uExposureScale;
    if (any(isnan(color)) || any(isinf(color))) color = vec3(0.0);
    color = clamp(color, vec3(0.0), vec3(24.0));

    // Gentle aerial cosmic depth haze (separates far rear columns cleanly!)
    if (uFogDensity > 0.0) {
      float fogAmt = 1.0 - exp(-vCamDist * uFogDensity);
      color = mix(color, uFogColor, clamp(fogAmt, 0.0, 0.72));
    }

    if (uIsTransparentPass > 0.5) {
      float tAlpha = clamp(alpha + rim * 0.36, 0.0, 0.95);
      outColor = vec4(color, tAlpha);
    } else {
      outColor = vec4(color, 1.0);
    }
  }`;

  // Shadow depth pass
  SHADERS.shadowVert = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  uniform mat4 uModel;
  uniform mat4 uLightVP;
  void main() {
    gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
  }`;

  SHADERS.shadowFrag = `#version 300 es
  precision mediump float;
  void main() {}`;

  // =========================================================================
  // 2. COSMIC SKY, LAYERED NEBULA, CRESCENT RINGED GAS GIANT & STARFIELD
  // =========================================================================
  SHADERS.skyVert = `#version 300 es
  precision highp float;
  out vec2 vNDC;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vNDC = p * 2.0 - 1.0;
    gl_Position = vec4(vNDC, 0.9999, 1.0);
  }`;

  SHADERS.skyFrag = `#version 300 es
  precision highp float;
  in vec2 vNDC;

  uniform mat4 uInvViewProj;
  uniform vec3 uKeyDir;
  uniform float uTime;
  uniform float uStarDrift; // subtle galactic parallax

  out vec4 outColor;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float vnoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.07 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  float starLayer(vec3 dir, float scale, float thresh) {
    vec3 p = dir * scale;
    vec3 id = floor(p);
    vec3 f = fract(p) - 0.5;
    float h = hash(id);
    if (h < thresh) return 0.0;
    vec3 off = vec3(hash(id + 1.1), hash(id + 2.3), hash(id + 3.7)) - 0.5;
    float d = length(f - off * 0.65);
    float b = smoothstep(0.085, 0.008, d);
    return b * pow((h - thresh) / (1.0 - thresh), 1.6);
  }

  void main() {
    vec4 wp = uInvViewProj * vec4(vNDC, 1.0, 1.0);
    vec3 dir = normalize(wp.xyz / wp.w);

    // Rich deep cosmic base gradient (deeper obsidian void so ivory ceramic fleets pop cinematically!)
    vec3 col = mix(vec3(0.008, 0.012, 0.025), vec3(0.015, 0.024, 0.048), dir.y * 0.5 + 0.5);

    // Diagonal galactic dust & luminous nebula band
    vec3 galDir = normalize(vec3(dir.x * 0.85 - dir.y * 0.52, dir.x * 0.52 + dir.y * 0.85, dir.z));
    float band = exp(-abs(galDir.y + 0.08) * 3.8);
    float n1 = fbm(dir * 2.4 + vec3(1.2, 0.4, uStarDrift * 0.002));
    float n2 = fbm(dir * 5.2 - vec3(2.1, n1 * 0.6, 0.8));
    float cloud = smoothstep(0.32, 0.80, n1) * band;
    float rift = smoothstep(0.45, 0.76, n2);

    // Tasteful cinematic teal-cobalt + warm muted bronze-amber nebula contrast!
    vec3 nebCool = vec3(0.032, 0.115, 0.195) * cloud * (0.45 + 0.55 * n2);
    vec3 nebWarm = vec3(0.18, 0.088, 0.048) * smoothstep(0.46, 0.84, n2) * band * 0.62;
    vec3 nebDeep = vec3(0.006, 0.009, 0.018) * rift * band * 0.8;
    col += nebCool + nebWarm - nebDeep;
    col = max(col, vec3(0.004, 0.007, 0.015));

    // Distant warm sun bloom halo aligned with main directional celestial light!
    vec3 Lsun = normalize(uKeyDir);
    float sDot = max(dot(dir, Lsun), 0.0);
    col += vec3(1.0, 0.84, 0.62) * pow(sDot, 9.0) * 0.16;
    col += vec3(1.0, 0.90, 0.72) * pow(sDot, 96.0) * 0.58;
    col += vec3(1.4, 1.25, 1.05) * pow(sDot, 720.0) * 1.4;

    // Clustered multi-temperature starfield + subtle crisp glint on brightest hero stars!
    float st1 = starLayer(dir, 78.0, 0.958);
    float st2 = starLayer(dir, 148.0, 0.966) * (0.55 + 0.9 * band);
    float st3 = starLayer(dir, 260.0, 0.974) * (0.3 + 0.8 * band);
    float temp = hash(floor(dir * 78.0) + 9.4);
    vec3 starTint = mix(vec3(0.68, 0.84, 1.0), vec3(1.0, 0.88, 0.68), temp);
    col += starTint * (st1 * 2.25 + st2 * 1.25 + st3 * 0.78);
    // Faint warm-cool nebula ridge depth accent
    col += vec3(0.012, 0.036, 0.068) * pow(max(1e-4, cloud), 1.6);

    // ---------------------------------------------------------------
    // Colossal Crescent Ringed Gas Giant off port-forward-low!
    // Grounding directional celestial lighting mood & monumental scale
    // ---------------------------------------------------------------
    vec3 pCenter = normalize(vec3(-0.56, -0.14, 0.81));
    float pDist = 1.0;
    float pAngRad = 0.22;
    float pSin = sin(pAngRad);
    // Analytic ray-sphere intersection from origin along dir
    float b = dot(dir, pCenter);
    float c = 1.0 - pSin * pSin;
    float disc = b * b - c;
    // Ring evaluation helper — tilted nicely so sweeping wide Saturnian rings arc dramatically!
    vec3 rNorm = normalize(vec3(0.46, 0.78, -0.42));
    float rDenom = dot(dir, rNorm);
    float rT = (abs(rDenom) > 1e-4) ? dot(pCenter, rNorm) / rDenom : -1.0;
    bool hitPlanet = (b > 0.0 && disc > 0.0);
    float planetT = hitPlanet ? (b - sqrt(disc)) : 1e9;
    vec3 rColCached = vec3(0.0);
    float rAlphaCached = 0.0;
    if (rT > 0.0) {
      vec3 rHit = dir * rT - pCenter;
      float rR = length(rHit);
      if (rR > pSin * 1.24 && rR < pSin * 2.15) {
        float rf = (rR - pSin * 1.24) / (pSin * 0.91);
        float rings = 0.55 + 0.45 * sin(rf * 48.0) * sin(rf * 13.0);
        float gap = smoothstep(0.03, 0.07, abs(rf - 0.58));
        float shadowTest = dot(rHit, Lsun);
        float perp = length(rHit - Lsun * shadowTest);
        float inShadow = (shadowTest < 0.0 && perp < pSin) ? smoothstep(pSin, pSin * 0.92, perp) : 0.0;
        float lit = mix(1.0, 0.16, inShadow);
        rColCached = mix(vec3(0.56, 0.46, 0.34), vec3(0.76, 0.72, 0.66), rf) * rings * gap * lit;
        // Fade shadow ring alpha too so shadow doesn't darken distant stars like a hard flat sticker!
        rAlphaCached = smoothstep(0.0, 0.08, rf) * smoothstep(1.0, 0.90, rf) * 0.50 * mix(1.0, 0.22, inShadow);
      }
    }

    // Back ring half (behind planet)
    if (rAlphaCached > 0.0 && rT >= planetT) {
      col = mix(col, rColCached, rAlphaCached);
    }

    if (hitPlanet) {
      vec3 pHit = dir * planetT;
      vec3 pN = normalize(pHit - pCenter);
      float ndl = clamp(dot(pN, Lsun), 0.0, 1.0);
      float bandNoise = fbm(pN * 6.5 + vec3(0.0, pN.y * 8.0, 0.2));
      float lat = pN.y * 12.0 + bandNoise * 2.4;
      vec3 gasBase = mix(vec3(0.18, 0.28, 0.38), vec3(0.46, 0.40, 0.34), 0.5 + 0.5 * sin(lat));
      gasBase = mix(gasBase, vec3(0.68, 0.60, 0.48), smoothstep(0.35, 0.85, sin(lat * 0.5 + 1.1)));
      // Subtle atmospheric golden-blue terminator scattering along crescent dusk line!
      float term = exp(-pow(abs(dot(pN, Lsun) - 0.06) * 8.5, 2.0));
      vec3 scatter = mix(vec3(0.24, 0.56, 0.90), vec3(0.95, 0.56, 0.28), 0.45) * term * 0.24;
      float fres = pow(max(1e-4, 1.0 - max(dot(pN, -dir), 0.0)), 3.2);
      vec3 atmo = vec3(0.28, 0.62, 0.92) * fres * (0.18 + 0.82 * pow(max(1e-4, ndl), 0.7));
      vec3 pCol = gasBase * (0.015 + 1.15 * pow(max(1e-4, ndl), 0.85)) + atmo + scatter * fres * 1.4;
      float limb = smoothstep(0.0, 0.04, max(dot(pN, -dir), 0.0));
      col = mix(col, pCol, limb);
    }

    // Front ring half (in front of planet!)
    if (rAlphaCached > 0.0 && rT < planetT) {
      col = mix(col, rColCached, rAlphaCached);
    }

    outColor = vec4(col, 1.0);
  }`;

  // =========================================================================
  // 3. VOLUMETRIC THRUSTER PLUMES (animated inner-to-outer flow + Mach nodes)
  // =========================================================================
  SHADERS.plumeVert = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos; // cylinder along -Z (0 -> -1), radius 1
  layout(location = 1) in vec2 aUV;  // x: around, y: 0 at nozzle -> 1 at tail

  uniform mat4 uModel;
  uniform mat4 uViewProj;
  uniform vec3 uCamPos;
  uniform float uLength;
  uniform float uRadius;
  uniform float uBoost;

  out vec2 vUV;
  out vec3 vNormalW;
  out vec3 vViewDir;

  void main() {
    float zNorm = aUV.y;
    // Taper gently at cruise, widen & stretch vibrantly on boost!
    float rScale = uRadius * mix(1.0, 0.34 - 0.14 * uBoost, pow(zNorm, 0.78));
    float flare = 1.0 + sin(zNorm * 3.14159) * 0.18 * (0.5 + uBoost);
    vec3 local = vec3(aPos.x * rScale * flare, aPos.y * rScale * flare, -zNorm * uLength);
    vec4 wp = uModel * vec4(local, 1.0);
    vUV = aUV;
    vNormalW = normalize(mat3(uModel) * vec3(aPos.x, aPos.y, 0.05));
    vViewDir = normalize(uCamPos - wp.xyz);
    gl_Position = uViewProj * wp;
  }`;

  SHADERS.plumeFrag = `#version 300 es
  precision highp float;
  in vec2 vUV;
  in vec3 vNormalW;
  in vec3 vViewDir;

  uniform float uTime;
  uniform float uBoost;
  uniform float uPower;
  uniform float uLayer; // 0 = inner bright core, 1 = outer translucent violet sheath

  out vec4 outColor;

  void main() {
    float z = vUV.y;
    // Safety guard on normal/viewDir inside plumeFrag + spriteVert!
    float pNLen = length(vNormalW);
    float pVLen = length(vViewDir);
    float edge = pow(max(1e-4, abs(dot((pNLen > 1e-4 ? vNormalW / pNLen : vec3(0.0, 1.0, 0.0)), (pVLen > 1e-4 ? vViewDir / pVLen : vec3(0.0, 0.0, 1.0))))), uLayer < 0.5 ? 0.65 : 1.35);

    // Animated traveling plasma ripples & standing Mach-diamond shock nodes!
    float flow = sin(z * 18.0 - uTime * (14.0 + uBoost * 16.0) + vUV.x * 6.28318 * 2.0) * 0.5 + 0.5;
    float fine = sin(z * 38.0 - uTime * (26.0 + uBoost * 24.0) - vUV.x * 6.28318 * 3.0) * 0.5 + 0.5;
    float mach = pow(max(1e-4, cos(z * 22.0 - 0.6)), 6.0) * (1.0 - z) * 0.65;

    float fadeTail = pow(max(1e-4, 1.0 - z), uLayer < 0.5 ? 1.55 : 2.15);
    float fadeNoz = smoothstep(0.0, 0.06, z);
    float turb = mix(0.75, 1.15, flow * 0.65 + fine * 0.35);

    vec3 coreCol = mix(vec3(1.1, 1.65, 2.2), vec3(0.24, 0.86, 1.35), smoothstep(0.0, 0.62, z));
    vec3 sheathCol = mix(vec3(0.22, 0.72, 1.35), vec3(0.18, 0.30, 0.95), smoothstep(0.1, 0.85, z));

    vec3 col = (uLayer < 0.5 ? coreCol : sheathCol) * (1.0 + mach * 0.9) * turb;
    // Crisper plume stratification at full boost (prevents all 10 stern jets merging into one white blob!)
    float boostMul = (0.72 + uBoost * 0.88) * uPower;
    float alpha = fadeNoz * fadeTail * edge * (uLayer < 0.5 ? 0.88 : 0.34);
    outColor = vec4(col * boostMul * alpha, alpha);
  }`;

  // =========================================================================
  // 4. SIEGE BEAM CANNON (continuous incandescent amber lance + helical bands)
  // =========================================================================
  SHADERS.beamVert = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec2 aUV;

  uniform mat4 uModel; // transforms unit cylinder (0..+Z) from muzzle to target!
  uniform mat4 uViewProj;
  uniform vec3 uCamPos;
  uniform float uRadius;
  uniform float uLength;
  uniform float uTime;

  out vec2 vUV;
  out vec3 vNormalW;
  out vec3 vWorldPos;
  out vec3 vCamDir;

  void main() {
    float z = aUV.y;
    float pulse = 1.0 + 0.14 * sin(z * 16.0 - uTime * 28.0) + 0.08 * sin(z * 32.0 - uTime * 42.0);
    float flareEnd = 1.0 + smoothstep(0.0, 0.08, 1.0 - z) * 0.35;
    vec3 local = vec3(aPos.x * uRadius * pulse * flareEnd, aPos.y * uRadius * pulse * flareEnd, z * uLength);
    vec4 wp = uModel * vec4(local, 1.0);
    vUV = aUV;
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(uModel) * vec3(aPos.x, aPos.y, 0.0));
    vCamDir = normalize(uCamPos - wp.xyz);
    gl_Position = uViewProj * wp;
  }`;

  SHADERS.beamFrag = `#version 300 es
  precision highp float;
  in vec2 vUV;
  in vec3 vNormalW;
  in vec3 vWorldPos;
  in vec3 vCamDir;

  uniform float uTime;
  uniform float uIntensity;
  uniform float uLayer; // 0 = white-gold solid core, 1 = helical amber outer sheath

  out vec4 outColor;

  void main() {
    // Safety normalize guard (never divide by 0 -> NaN!)
    float nLen = length(vNormalW);
    float cLen = length(vCamDir);
    float ndv = max(1e-4, abs(dot((nLen > 1e-4 ? vNormalW / nLen : vec3(0.0, 1.0, 0.0)), (cLen > 1e-4 ? vCamDir / cLen : vec3(0.0, 0.0, 1.0)))));
    float z = vUV.y;
    float ang = vUV.x * 6.283185;
    float helix = sin(ang * 3.0 + z * 28.0 - uTime * 34.0) * 0.5 + 0.5;
    float streak = sin(z * 48.0 - uTime * 52.0) * 0.5 + 0.5;
    float endSoft = smoothstep(0.0, 0.02, z) * smoothstep(1.0, 0.96, z);

    vec3 col;
    float alpha;
    if (uLayer < 0.5) {
      col = mix(vec3(2.8, 2.2, 1.45), vec3(2.0, 1.15, 0.35), (1.0 - ndv) * 0.65);
      alpha = pow(ndv, 0.48) * endSoft * uIntensity;
    } else {
      float band = 0.35 + 0.65 * pow(max(1e-4, helix), 2.2);
      col = mix(vec3(1.65, 0.72, 0.14), vec3(2.4, 1.4, 0.48), streak * 0.5 + helix * 0.5) * band;
      alpha = pow(ndv, 1.45) * endSoft * uIntensity * 0.62;
    }
    outColor = vec4(col * alpha * 1.45, alpha);
  }`;

  // =========================================================================
  // 5. ENERGY SHIELD SHELL (hex honeycomb, sweep expansion, crisp Fresnel rim!)
  // =========================================================================
  SHADERS.shieldVert = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos; // unit sphere
  layout(location = 1) in vec3 aNormal;

  uniform mat4 uModel;
  uniform mat4 uViewProj;
  uniform vec3 uRadii;
  uniform float uExpand; // 0 -> 1 expansion wave from tight hull hugging to outer barrier

  out vec3 vLocal;
  out vec3 vNormalW;
  out vec3 vWorldPos;

  void main() {
    float scale = mix(0.86, 1.08, smoothstep(0.0, 1.0, uExpand));
    vec3 lp = aPos * uRadii * scale;
    vec4 wp = uModel * vec4(lp, 1.0);
    vLocal = aPos; // unit coords for clean hex pattern + Z sweep!
    vNormalW = normalize(mat3(uModel) * (aNormal / max(uRadii, vec3(1.0))));
    vWorldPos = wp.xyz;
    gl_Position = uViewProj * wp;
  }`;

  SHADERS.shieldFrag = `#version 300 es
  precision highp float;
  in vec3 vLocal;
  in vec3 vNormalW;
  in vec3 vWorldPos;

  uniform vec3 uCamPos;
  uniform float uTime;
  uniform float uExpand;     // 0 = off, 0..1 = expanding across ship along Z
  uniform float uIntensity;  // overall opacity/brightness (fades cleanly at start of loop!)
  uniform float uSeed;

  out vec4 outColor;

  float hexDist(vec2 p) {
    p = abs(p);
    return max(dot(p, normalize(vec2(1.0, 1.73205))), p.x);
  }

  float hexGrid(vec2 uv, float scale) {
    uv *= scale;
    vec2 r = vec2(1.0, 1.73205);
    vec2 h = r * 0.5;
    vec2 a = mod(uv, r) - h;
    vec2 b = mod(uv - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float d = 0.5 - hexDist(gv);
    return 1.0 - smoothstep(0.015, 0.085, d);
  }

  void main() {
    if (uIntensity <= 0.002) discard;

    vec3 N = normalize(vNormalW);
    vec3 V = normalize(uCamPos - vWorldPos);
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fres = pow(max(1e-4, 1.0 - ndv), 2.85);
    float rim = pow(max(1e-4, 1.0 - ndv), 4.8);

    // Sweeping activation wavefront travelling from bow (+1) -> stern (-1)
    float zNorm = vLocal.z * 0.5 + 0.5; // 0 stern .. 1 bow
    float waveFront = 1.0 - uExpand;
    float revealed = smoothstep(waveFront - 0.14, waveFront + 0.04, zNorm);
    float leadingEdge = exp(-abs(zNorm - waveFront) * 18.0) * smoothstep(0.02, 0.15, uExpand) * smoothstep(1.0, 0.85, uExpand);

    // Crisp hex lattice wrapped cleanly around sphere UV
    vec2 uv = vec2(atan(vLocal.x, vLocal.z) * 0.32, vLocal.y * 0.95);
    float hex = hexGrid(uv, 16.0);
    float shimmer = 0.5 + 0.5 * sin(vLocal.z * 8.0 - uTime * 3.8 + uSeed * 6.0);
    float ripple = smoothstep(0.84, 1.0, sin(vLocal.z * 4.5 + uTime * 2.4 + uSeed * 3.1));

    // Keep front face crisp & super translucent so ivory voxel hulls stay sharp inside!
    vec3 cyanCol = vec3(0.22, 0.84, 1.25);
    vec3 goldTint = vec3(1.0, 0.76, 0.32);
    vec3 col = mix(cyanCol, goldTint, leadingEdge * 0.55 + ripple * 0.16);

    float pat = hex * (0.06 + 0.42 * fres + 0.34 * leadingEdge) + fres * 0.24 + rim * 1.12 + ripple * 0.18 * (0.20 + 0.80 * fres);
    float alpha = (pat * revealed + leadingEdge * 0.82) * uIntensity * (0.08 + 0.92 * clamp(fres * 1.65 + leadingEdge * 0.85, 0.0, 1.0));
    outColor = vec4(col * alpha * 1.44, clamp(alpha, 0.0, 0.90));
  }`;

  // =========================================================================
  // 6. TRANSPARENT ADDITIVE / GLOW RIBBONS, BOLTS, RINGS & PARTICLES
  // =========================================================================
  SHADERS.trailVert = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec2 aUV; // x: across (-1..1), y: 0 tail -> 1 head
  layout(location = 2) in vec4 aColor;

  uniform mat4 uViewProj;
  out vec2 vUV;
  out vec4 vColor;

  void main() {
    vUV = aUV;
    vColor = aColor;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }`;

  SHADERS.trailFrag = `#version 300 es
  precision highp float;
  in vec2 vUV;
  in vec4 vColor;
  out vec4 outColor;
  void main() {
    float across = clamp(1.0 - abs(vUV.x), 0.0, 1.0);
    float core = pow(max(1e-4, across), 2.1);
    float headFade = smoothstep(0.0, 0.14, vUV.y) * smoothstep(1.0, 0.92, vUV.y);
    float alpha = clamp(core * headFade * max(0.0, vColor.a), 0.0, 1.0);
    outColor = vec4(max(vec3(0.0), vColor.rgb) * alpha, alpha);
  }`;

  // Billboarded quad particles (cosmic dust streaks, flares, sparks, smoke, holo nodes!)
  SHADERS.spriteVert = `#version 300 es
  precision highp float;
  layout(location = 0) in vec2 aQuad;      // -0.5..0.5
  layout(location = 1) in vec4 aPosSize;   // xyz = world pos, w = size
  layout(location = 2) in vec4 aVelStretch;// xyz = world streak dir, w = stretch factor
  layout(location = 3) in vec4 aColor;     // rgba

  uniform mat4 uViewProj;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform vec3 uCamPos;

  out vec2 vUV;
  out vec4 vColor;
  out float vIsStreak;

  void main() {
    vec3 center = aPosSize.xyz;
    float size = aPosSize.w;
    vec3 sDir = aVelStretch.xyz;
    float sLen = aVelStretch.w;

    vec3 offset;
    if (sLen > 0.01) {
      vec3 dirN = normalize(sDir);
      vec3 viewD = normalize(uCamPos - center);
      vec3 side = cross(dirN, viewD);
      float sideLen = length(side);
      side = sideLen > 0.001 ? side / sideLen : uCamRight;
      offset = side * (aQuad.x * size) + dirN * (aQuad.y * (size + sLen));
      vIsStreak = 1.0;
    } else {
      offset = (uCamRight * aQuad.x + uCamUp * aQuad.y) * size;
      vIsStreak = 0.0;
    }

    vUV = aQuad * 2.0; // -1..1
    vColor = aColor;
    gl_Position = uViewProj * vec4(center + offset, 1.0);
  }`;

  SHADERS.spriteFrag = `#version 300 es
  precision highp float;
  in vec2 vUV;
  in vec4 vColor;
  in float vIsStreak;

  uniform float uMode; // 0 = crisp soft glow/spark, 1 = soft volumetric smoke puff

  out vec4 outColor;

  void main() {
    float r = length(vUV);
    if (r > 1.0) discard;
    if (uMode > 0.5) {
      float cloud = pow(max(1e-4, 1.0 - r * r), 2.1);
      float alpha = clamp(cloud * vColor.a, 0.0, 1.0);
      outColor = vec4(vColor.rgb * alpha, alpha);
    } else {
      float core = (vIsStreak > 0.5)
        ? pow(max(1e-4, 1.0 - abs(vUV.x)), 1.8) * pow(max(1e-4, 1.0 - abs(vUV.y)), 0.85)
        : exp(-r * r * 5.2) + 0.35 * max(0.0, 1.0 - r);
      float alpha = clamp(core * vColor.a, 0.0, 1.0);
      outColor = vec4(max(vec3(0.0), vColor.rgb) * alpha, alpha);
    }
  }`;

  // Simple colored unlit line/wireframe shader (Bridge 3D Fleet Hologram!)
  SHADERS.lineVert = `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec4 aColor;
  uniform mat4 uModel;
  uniform mat4 uViewProj;
  out vec4 vColor;
  void main() {
    vColor = aColor;
    gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
  }`;

  SHADERS.lineFrag = `#version 300 es
  precision highp float;
  in vec4 vColor;
  out vec4 outColor;
  void main() {
    outColor = vec4(vColor.rgb * vColor.a, vColor.a);
  }`;

  // =========================================================================
  // 7. POST-PROCESSING: MULTI-MIP HDR BLOOM + ACES FILMIC + VIGNETTE
  // =========================================================================
  SHADERS.quadVert = `#version 300 es
  precision highp float;
  out vec2 vUV;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUV = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  SHADERS.bloomExtractFrag = `#version 300 es
  precision highp float;
  in vec2 vUV;
  uniform sampler2D uTex;
  uniform float uThreshold;
  out vec4 outColor;
  void main() {
    vec3 c = texture(uTex, vUV).rgb;
    if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
    c = clamp(c, vec3(0.0), vec3(18.0));
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float soft = smoothstep(uThreshold * 0.72, uThreshold * 1.35, lum);
    outColor = vec4(c * soft * 0.92, 1.0);
  }`;

  SHADERS.blurFrag = `#version 300 es
  precision highp float;
  in vec2 vUV;
  uniform sampler2D uTex;
  uniform vec2 uDir; // (1/w, 0) or (0, 1/h)
  out vec4 outColor;
  void main() {
    // Smooth 9-tap separable Gaussian blur
    vec3 s = texture(uTex, vUV).rgb * 0.227027;
    s += texture(uTex, vUV + uDir * 1.3846).rgb * 0.316216;
    s += texture(uTex, vUV - uDir * 1.3846).rgb * 0.316216;
    s += texture(uTex, vUV + uDir * 3.2308).rgb * 0.070270;
    s += texture(uTex, vUV - uDir * 3.2308).rgb * 0.070270;
    outColor = vec4(s, 1.0);
  }`;

  SHADERS.compositeFrag = `#version 300 es
  precision highp float;
  in vec2 vUV;
  uniform sampler2D uScene;
  uniform sampler2D uBloom1;
  uniform sampler2D uBloom2;
  uniform sampler2D uBloom3;
  uniform sampler2D uBloom4;
  uniform float uExposure;
  uniform float uBloomStrength;
  uniform float uGrainSeed;

  out vec4 outColor;

  vec3 aces(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec3 hdr = texture(uScene, vUV).rgb;
    if (any(isnan(hdr)) || any(isinf(hdr))) hdr = vec3(0.0);
    vec3 bloom =
      texture(uBloom1, vUV).rgb * 0.42 +
      texture(uBloom2, vUV).rgb * 0.32 +
      texture(uBloom3, vUV).rgb * 0.20 +
      texture(uBloom4, vUV).rgb * 0.14;
    if (any(isnan(bloom)) || any(isinf(bloom))) bloom = vec3(0.0);

    vec3 col = (clamp(hdr, vec3(0.0), vec3(24.0)) + clamp(bloom, vec3(0.0), vec3(12.0)) * uBloomStrength) * uExposure;
    col = aces(col);

    // Subtle cinema color grade (crisp cool deep blacks + creamy sunlit highs)
    col = pow(col, vec3(1.0 / 2.2));
    // Gentle vignette focusing viewer eye toward ship/action center
    vec2 vigUV = vUV * 2.0 - 1.0;
    float vig = 1.0 - dot(vigUV * vec2(0.45, 0.52), vigUV * vec2(0.45, 0.52)) * 0.44;
    col *= clamp(vig, 0.55, 1.0);

    // Ultra-subtle deterministic film grain eliminating sky banding
    float g = (hash12(gl_FragCoord.xy + uGrainSeed) - 0.5) * 0.010;
    col = clamp(col + g, 0.0, 1.0);
    outColor = vec4(col, 1.0);
  }`;

  App.Shaders = SHADERS;
})(window);
