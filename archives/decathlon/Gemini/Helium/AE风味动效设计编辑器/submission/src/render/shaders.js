// GLSL ES 3.00 Shader Library for YaoFrame WebGL2 Engine

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

export const SHADOW_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightMVP;
void main() {
  gl_Position = uLightMVP * vec4(aPos, 1.0);
}`;

export const SHADOW_FRAG = `#version 300 es
precision highp float;
void main() {}`;

export const PBR_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormalMat;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec3 vLocalPos;
out vec4 vShadowCoord;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(uNormalMat * aNormal);
  vUv = aUv;
  vLocalPos = aPos;
  vShadowCoord = uLightVP * wp;
  gl_Position = uViewProj * wp;
}`;

export const PBR_FRAG = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec3 vLocalPos;
in vec4 vShadowCoord;

uniform vec3 uCamPos;
uniform vec3 uBaseColor;
uniform float uMetallic;
uniform float uRoughness;
uniform vec3 uEmissiveColor;
uniform float uEmissiveIntensity;
uniform float uHeatAmount;
uniform vec3 uHeatCenter;
uniform float uHeatRadius;
uniform float uOpacity;
uniform float uReceiveShadow;
uniform float uWireframeOverlay;
uniform int uSurfacePattern; // 0=none, 1=brushed, 2=hammered, 3=grid
uniform float uTime;

// Lights (max 6)
uniform int uLightCount;
uniform int uLightTypes[6]; // 0=directional, 1=point
uniform vec3 uLightPosDir[6];
uniform vec3 uLightColor[6];
uniform float uLightIntensity[6];
uniform float uLightDecay[6];
uniform int uShadowLightIdx;
uniform float uShadowBias;

uniform sampler2D uEnvMap;
uniform float uEnvIntensity;
uniform sampler2D uShadowMap;
uniform float uShadowTexelSize;

out vec4 fragColor;

const float PI = 3.14159265359;

// Compact deterministic hash noise for procedural forged steel micro-bump
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += vnoise(p) * a;
    p *= 2.07;
    a *= 0.5;
  }
  return s;
}

vec2 dirToEquirectUV(vec3 d) {
  float u = atan(d.z, d.x) / (2.0 * PI) + 0.5;
  float v = asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5;
  return vec2(u, v);
}

// Smooth blackbody ramp for forging incandescent metal (keeps dark crust contrast around glowing core!)
vec3 heatRamp(float h) {
  h = clamp(h, 0.0, 1.0);
  vec3 c0 = vec3(0.03, 0.005, 0.00);
  vec3 c1 = vec3(0.48, 0.035, 0.005);
  vec3 c2 = vec3(1.00, 0.20, 0.015);
  vec3 c3 = vec3(1.00, 0.58, 0.09);
  vec3 c4 = vec3(1.00, 0.92, 0.68);
  if (h < 0.28) return mix(c0, c1, h / 0.28);
  if (h < 0.58) return mix(c1, c2, (h - 0.28) / 0.30);
  if (h < 0.84) return mix(c2, c3, (h - 0.58) / 0.26);
  return mix(c3, c4, (h - 0.84) / 0.16);
}

float DistributionGGX(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float GeometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
}

float GeometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
  return GeometrySchlickGGX(max(dot(N, V), 0.0), roughness) *
         GeometrySchlickGGX(max(dot(N, L), 0.0), roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 fresnelSchlickRoughness(float cosTheta, vec3 F0, float roughness) {
  return F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

// 3x3 PCF soft shadow map lookup
float sampleShadow(vec4 sc, float NdotL) {
  if (uReceiveShadow < 0.5 || uShadowLightIdx < 0) return 1.0;
  vec3 proj = sc.xyz / sc.w;
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = max(uShadowBias * (1.0 - NdotL), uShadowBias * 0.35);
  float shadow = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float pcfDepth = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * uShadowTexelSize).r;
      shadow += (proj.z - bias > pcfDepth) ? 0.0 : 1.0;
    }
  }
  return shadow / 9.0;
}

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCamPos - vWorldPos);

  vec3 baseCol = uBaseColor;
  float rough = clamp(uRoughness, 0.04, 1.0);
  float metal = clamp(uMetallic, 0.0, 1.0);

  // Subtle procedural micro-detail for hammered / brushed forged metal & forge deck grid!
  float microMask = 0.5;
  if (uSurfacePattern == 1) {
    // Brushed metal streaks
    float b = fbm2(vec2(vWorldPos.x * 0.06, vWorldPos.y * 0.008 + vWorldPos.z * 0.02));
    rough = clamp(rough + (b - 0.5) * 0.14, 0.05, 0.95);
    baseCol *= 0.9 + b * 0.2;
    microMask = b;
  } else if (uSurfacePattern == 2) {
    // Forged hammered patina (subtle organic dents + dark mill scale edges!)
    float n1 = fbm2(vWorldPos.xy * 0.022 + vWorldPos.yz * 0.015);
    float n2 = fbm2(vWorldPos.xy * 0.065 + vec2(17.3, 9.1));
    vec3 dpdx = dFdx(vWorldPos);
    vec3 dpdy = dFdy(vWorldPos);
    float perturb = (n1 - 0.5) * 0.24 + (n2 - 0.5) * 0.08;
    vec3 r1 = cross(dpdy, N);
    vec3 r2 = cross(N, dpdx);
    float det = dot(dpdx, r1);
    if (abs(det) > 1e-4) {
      vec3 surfGrad = (sign(det) * (r1 * dFdx(perturb) + r2 * dFdy(perturb))) / max(abs(det), 1e-3);
      surfGrad = clamp(surfGrad * 14.0, vec3(-0.30), vec3(0.30));
      float edgeDamp = smoothstep(0.08, 0.42, abs(dot(N, V)));
      N = normalize(N - surfGrad * edgeDamp);
    }
    rough = clamp(rough + (0.5 - n1) * 0.22 + (0.5 - n2) * 0.08, 0.08, 0.96);
    baseCol *= 0.78 + n1 * 0.34;
    microMask = n1;
  } else if (uSurfacePattern == 3) {
    // Forge anvil deck: subtle dark cast-iron slate with precision grid etching
    vec2 g = abs(fract(vWorldPos.xz / 120.0 - 0.5) - 0.5) / max(fwidth(vWorldPos.xz / 120.0), vec2(0.0001));
    float line = 1.0 - min(min(g.x, g.y), 1.0);
    float fineG = fbm2(vWorldPos.xz * 0.016);
    baseCol = mix(baseCol * (0.72 + fineG * 0.4), baseCol * 1.7 + vec3(0.14, 0.08, 0.03), line * 0.28);
    rough = clamp(rough + (fineG - 0.5) * 0.25 - line * 0.1, 0.08, 0.95);
    // Gentle distance radial vignette on anvil slab so edges melt softly into dark studio
    float edgeFade = smoothstep(820.0, 260.0, length(vWorldPos.xz));
    baseCol *= mix(0.42, 1.0, edgeFade);
  }

  vec3 F0 = mix(vec3(0.04), baseCol, metal);
  vec3 Lo = vec3(0.0);

  for (int i = 0; i < 6; i++) {
    if (i >= uLightCount) break;
    vec3 L;
    float atten = 1.0;
    if (uLightTypes[i] == 0) {
      L = normalize(uLightPosDir[i]);
    } else {
      vec3 toLight = uLightPosDir[i] - vWorldPos;
      float d = length(toLight);
      L = toLight / max(d, 0.0001);
      float dec = max(uLightDecay[i], 10.0);
      atten = 1.0 / (1.0 + (d * d) / (dec * dec));
    }
    vec3 H = normalize(V + L);
    float NdotL = max(dot(N, L), 0.0);
    if (NdotL <= 0.0) continue;

    float sh = (i == uShadowLightIdx) ? sampleShadow(vShadowCoord, NdotL) : 1.0;
    vec3 radiance = uLightColor[i] * uLightIntensity[i] * atten * sh;

    float NDF = DistributionGGX(N, H, rough);
    float G = GeometrySmith(N, V, L, rough);
    vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);

    vec3 spec = (NDF * G * F) / max(4.0 * max(dot(N, V), 0.0) * NdotL, 0.0001);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
    Lo += (kD * baseCol / PI + spec) * radiance * NdotL;
  }

  // Procedural IBL reflections & irradiance (sampled cleanly across roughness bands!)
  vec3 R = reflect(-V, N);
  vec3 envDiff = texture(uEnvMap, dirToEquirectUV(N)).rgb;
  // Multi-tap blur approximation on equirect env for rough surfaces!
  vec2 rUv = dirToEquirectUV(R);
  float rSpread = rough * rough * 0.095;
  vec3 envSpec = vec3(0.0);
  if (rough < 0.08) {
    envSpec = texture(uEnvMap, rUv).rgb;
  } else {
    envSpec += texture(uEnvMap, rUv).rgb * 0.30;
    envSpec += texture(uEnvMap, rUv + vec2(rSpread, 0.0)).rgb * 0.14;
    envSpec += texture(uEnvMap, rUv - vec2(rSpread, 0.0)).rgb * 0.14;
    envSpec += texture(uEnvMap, rUv + vec2(0.0, rSpread * 0.85)).rgb * 0.14;
    envSpec += texture(uEnvMap, rUv - vec2(0.0, rSpread * 0.85)).rgb * 0.14;
    envSpec += texture(uEnvMap, rUv + vec2(rSpread * 0.7, rSpread * 0.6)).rgb * 0.07;
    envSpec += texture(uEnvMap, rUv - vec2(rSpread * 0.7, rSpread * 0.6)).rgb * 0.07;
  }
  vec3 Fenv = fresnelSchlickRoughness(max(dot(N, V), 0.0), F0, rough);
  vec3 kDenv = (vec3(1.0) - Fenv) * (1.0 - metal);
  vec3 ambient = (kDenv * envDiff * baseCol * 0.48 + envSpec * Fenv * (1.0 - rough * 0.55)) * uEnvIntensity;

  // Emissive + physically evocative molten forge heat gradient (hottest at core/impact zone, dark forged crust on outer edges!)
  vec3 emissive = uEmissiveColor * uEmissiveIntensity;
  if (uHeatAmount > 0.002) {
    float distHeat = length(vLocalPos - uHeatCenter) / max(uHeatRadius, 1.0);
    float coreHot = exp(-distHeat * distHeat * 1.9);
    float edgeDist = clamp(length(vLocalPos.xy) / 310.0, 0.0, 1.0);
    float crustMask = clamp(1.0 - edgeDist * 0.42 - microMask * 0.38, 0.22, 1.0);
    float localHeat = clamp(uHeatAmount * (0.28 + 0.82 * coreHot) * crustMask, 0.0, 1.0);
    vec3 heatCol = heatRamp(localHeat);
    emissive += heatCol * (localHeat * localHeat * 2.55 + localHeat * 0.22);
    // Dark mill-scale oxide patina forms on heated metal surface while glowing core radiates!
    baseCol = mix(baseCol, vec3(0.11, 0.08, 0.07), clamp(uHeatAmount * 0.52, 0.0, 0.62));
  }

  vec3 color = ambient + Lo + emissive;

  // Optional drafting wireframe overlay (for "写成" blueprint transition or inspection)
  if (uWireframeOverlay > 0.005) {
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    color += vec3(0.45, 0.82, 1.0) * rim * uWireframeOverlay * 1.35;
  }

  fragColor = vec4(color, uOpacity);
}`;

export const PLANE3D_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
uniform mat4 uMVP;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uMVP * vec4(aPos, 0.0, 1.0);
}`;

export const PLANE3D_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uOpacity;
uniform float uAlphaTest;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTex, vUv);
  float a = c.a * uOpacity;
  if (a <= uAlphaTest) discard;
  fragColor = vec4(c.rgb, a);
}`;

export const PARTICLE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner; // [-1..1]
layout(location = 1) in vec3 aCenter;
layout(location = 2) in float aSize;
layout(location = 3) in vec4 aColor;

uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

out vec2 vLocal;
out vec4 vColor;

void main() {
  vLocal = aCorner;
  vColor = aColor;
  vec3 wp = aCenter + (uCamRight * aCorner.x + uCamUp * aCorner.y) * aSize;
  gl_Position = uViewProj * vec4(wp, 1.0);
}`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;
in vec2 vLocal;
in vec4 vColor;
uniform float uGlow;
out vec4 fragColor;
void main() {
  float d = length(vLocal);
  if (d > 1.0) discard;
  float core = smoothstep(1.0, 0.08, d);
  float hot = pow(core, 2.2);
  vec3 rgb = vColor.rgb * (0.85 + hot * uGlow * 1.45);
  float a = vColor.a * core;
  fragColor = vec4(rgb * a, a);
}`;

export const TRAIL_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
uniform mat4 uViewProj;
out vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

export const TRAIL_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  fragColor = vec4(vColor.rgb * vColor.a, vColor.a);
}`;

export const COPY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uOpacity;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTex, vUv);
  fragColor = vec4(c.rgb, c.a * uOpacity);
}`;

// Exact 2-pass separable Gaussian blur (smooth high-quality bloom & soft shadows!)
export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir; // (1/w, 0) or (0, 1/h)
uniform float uRadius;
out vec4 fragColor;
void main() {
  if (uRadius < 0.2) {
    fragColor = texture(uTex, vUv);
    return;
  }
  float sigma = max(uRadius * 0.38, 0.75);
  float twoS2 = 2.0 * sigma * sigma;
  vec4 sum = vec4(0.0);
  float wSum = 0.0;
  float stepScale = max(1.0, uRadius / 16.0);
  for (int i = -20; i <= 20; i++) {
    float off = float(i) * stepScale;
    float w = exp(-(off * off) / twoS2);
    vec2 uv = clamp(vUv + uDir * off, vec2(0.0), vec2(1.0));
    vec4 s = texture(uTex, uv);
    sum += vec4(s.rgb * s.a, s.a) * w;
    wSum += w;
  }
  // Premultiplied blur avoids dark halos on transparent edges!
  vec4 res = sum / max(wSum, 0.0001);
  vec3 unprem = res.a > 0.001 ? (res.rgb / res.a) : vec3(0.0);
  fragColor = vec4(unprem, res.a);
}`;

export const GLOW_EXTRACT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uThreshold;
uniform vec3 uTint;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTex, vUv);
  // True HDR soft-knee excess bloom (zero halo around normal/dark pixels!)
  float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float excess = max(0.0, luma - uThreshold);
  if (excess <= 0.0001 || c.a <= 0.001) {
    fragColor = vec4(0.0);
    return;
  }
  vec3 normRgb = c.rgb / max(luma, 0.001);
  vec3 tintCol = normRgb * uTint;
  float alpha = clamp(excess * 0.55, 0.0, 1.0) * c.a;
  fragColor = vec4(tintCol * min(1.8, 0.8 + excess * 0.4), alpha);
}`;

export const GLOW_COMBINE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBase;
uniform sampler2D uGlow;
uniform float uIntensity;
out vec4 fragColor;
void main() {
  vec4 b = texture(uBase, vUv);
  vec4 g = texture(uGlow, vUv);
  // CRITICAL: multiply g.rgb by g.a so Gaussian-blurred bloom fades smoothly to EXACT zero (never a hard balloon!)
  vec3 bloom = g.rgb * g.a * uIntensity;
  vec3 pm = b.rgb * b.a + bloom;
  float outA = clamp(b.a + g.a * min(1.0, uIntensity) * 0.45, 0.0, 1.0);
  vec3 outRGB = outA > 0.0001 ? pm / outA : vec3(0.0);
  fragColor = vec4(outRGB, outA);
}`;

export const SHADOW_FX_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uBase;
uniform sampler2D uBlurred;
uniform vec2 uOffsetUV;
uniform vec3 uShadowColor;
uniform float uShadowOpacity;
out vec4 fragColor;
void main() {
  vec4 b = texture(uBase, vUv);
  vec2 sUv = vUv - uOffsetUV;
  float sAlpha = (sUv.x >= 0.0 && sUv.x <= 1.0 && sUv.y >= 0.0 && sUv.y <= 1.0)
    ? texture(uBlurred, sUv).a * uShadowOpacity
    : 0.0;
  // Standard src-over: layer over shadow
  float outA = b.a + sAlpha * (1.0 - b.a);
  vec3 pm = b.rgb * b.a + uShadowColor * sAlpha * (1.0 - b.a);
  vec3 rgb = outA > 0.0001 ? pm / outA : vec3(0.0);
  fragColor = vec4(rgb, outA);
}`;

export const HSL_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uHueShift; // degrees [-180..180]
uniform float uSatShift; // [-100..100]
uniform float uLightShift; // [-100..100]
out vec4 fragColor;

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = 0.5 * (mx + mn);
  float s = 0.0, h = 0.0;
  if (mx != mn) {
    float d = mx - mn;
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / max(mx + mn, 0.0001);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = fract(hsl.x);
  float s = clamp(hsl.y, 0.0, 1.0);
  float l = clamp(hsl.z, 0.0, 1.0);
  if (s < 0.0001) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(hue2rgb(p, q, h + 1.0 / 3.0), hue2rgb(p, q, h), hue2rgb(p, q, h - 1.0 / 3.0));
}

void main() {
  vec4 c = texture(uTex, vUv);
  vec3 hsl = rgb2hsl(clamp(c.rgb, 0.0, 1.0));
  hsl.x = fract(hsl.x + uHueShift / 360.0);
  hsl.y = clamp(hsl.y + uSatShift / 100.0, 0.0, 1.0);
  hsl.z = clamp(hsl.z + uLightShift / 100.0, 0.0, 1.0);
  fragColor = vec4(hsl2rgb(hsl), c.a);
}`;

// Mask & Track Matte applicator (modes: 0=none, 1=alpha, 2=alphaInv, 3=luma, 4=lumaInv)
export const MASK_MATTE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uMatte;
uniform int uMode;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTex, vUv);
  vec4 m = texture(uMatte, vUv);
  float k = 1.0;
  if (uMode == 1) k = m.a;
  else if (uMode == 2) k = 1.0 - m.a;
  else if (uMode == 3) k = dot(m.rgb, vec3(0.2126, 0.7152, 0.0722)) * m.a;
  else if (uMode == 4) k = 1.0 - dot(m.rgb, vec3(0.2126, 0.7152, 0.0722)) * m.a;
  fragColor = vec4(c.rgb, c.a * clamp(k, 0.0, 1.0));
}`;

// Exact AE Blend Modes (0=normal, 1=add, 2=screen, 3=multiply, 4=overlay) with correct alpha compositing!
export const BLEND_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uDst;
uniform sampler2D uSrc;
uniform int uBlendMode;
uniform float uOpacity;
uniform int uUseMask;
uniform sampler2D uMaskTex;
out vec4 fragColor;

vec3 blendOp(vec3 cb, vec3 cs, int mode) {
  if (mode == 1) return cb + cs; // Add
  if (mode == 2) return vec3(1.0) - (vec3(1.0) - clamp(cb, 0.0, 1.0)) * (vec3(1.0) - clamp(cs, 0.0, 1.0)); // Screen
  if (mode == 3) return cb * cs; // Multiply
  if (mode == 4) {
    // Overlay
    vec3 lo = 2.0 * cb * cs;
    vec3 hi = vec3(1.0) - 2.0 * (vec3(1.0) - cb) * (vec3(1.0) - cs);
    return mix(lo, hi, step(vec3(0.5), cb));
  }
  return cs; // Normal
}

void main() {
  vec4 dst = texture(uDst, vUv);
  vec4 src = texture(uSrc, vUv);
  float maskFactor = uUseMask == 1 ? texture(uMaskTex, vUv).a : 1.0;
  float as = clamp(src.a * uOpacity * maskFactor, 0.0, 1.0);
  float ab = clamp(dst.a, 0.0, 1.0);

  if (uBlendMode == 1) {
    // Linear dodge / Add preserving alpha correctly over transparent backgrounds!
    float outA = clamp(ab + as, 0.0, 1.0);
    vec3 pm = dst.rgb * ab + src.rgb * as;
    vec3 rgb = outA > 0.0001 ? pm / outA : vec3(0.0);
    fragColor = vec4(rgb, outA);
    return;
  }

  // Porter-Duff W3C compositing formula for Normal/Screen/Multiply/Overlay
  float outA = as + ab * (1.0 - as);
  vec3 B = blendOp(dst.rgb, src.rgb, uBlendMode);
  vec3 pm = (1.0 - ab) * as * src.rgb + (1.0 - as) * ab * dst.rgb + as * ab * B;
  vec3 outRGB = outA > 0.0001 ? pm / outA : vec3(0.0);
  fragColor = vec4(outRGB, outA);
}`;

// Real Depth-of-Field Bokeh gather using linear depth reconstructed from DEPTH_COMPONENT24 texture!
export const DOF_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform vec2 uTexelSize;
uniform float uNear;
uniform float uFar;
uniform float uFocusDist;
uniform float uAperture; // world-pixel CoC scale (0 = disabled)
out vec4 fragColor;

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(uFar + uNear - z * (uFar - uNear), 0.0001);
}

float calcCoC(float linZ) {
  float diff = abs(linZ - uFocusDist);
  return clamp((diff / max(uFocusDist, 80.0)) * uAperture, 0.0, 16.0);
}

void main() {
  vec4 center = texture(uColor, vUv);
  if (uAperture < 0.05) {
    fragColor = center;
    return;
  }
  float cDepth = linearizeDepth(texture(uDepth, vUv).r);
  float cCoC = calcCoC(cDepth);
  if (cCoC < 0.35) {
    fragColor = center;
    return;
  }
  // Golden-angle 16-tap bokeh disc gather with premultiplied alpha (zero dark fringe halos!)
  vec4 sum = vec4(center.rgb * center.a, center.a);
  float wSum = 1.0;
  float golden = 2.3999632;
  for (int i = 1; i <= 16; i++) {
    float r = sqrt(float(i) / 16.0) * cCoC;
    float a = float(i) * golden;
    vec2 off = vec2(cos(a), sin(a)) * r * uTexelSize;
    vec2 suv = clamp(vUv + off, vec2(0.0), vec2(1.0));
    float sDepth = linearizeDepth(texture(uDepth, suv).r);
    float sCoC = calcCoC(sDepth);
    float w = smoothstep(-2.0, 2.0, sCoC + 1.5 - r * 0.35);
    vec4 sc = texture(uColor, suv);
    sum += vec4(sc.rgb * sc.a, sc.a) * w;
    wSum += w;
  }
  vec4 res = sum / max(wSum, 0.0001);
  vec3 unprem = res.a > 0.0005 ? res.rgb / res.a : vec3(0.0);
  fragColor = vec4(unprem, res.a);
}`;

// Accumulate motion blur sample frame
export const ACCUM_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uWeight;
out vec4 fragColor;
void main() {
  vec4 c = texture(uTex, vUv);
  fragColor = vec4(c.rgb * c.a * uWeight, c.a * uWeight);
}`;

// Final ACES filmic tone mapping + subtle gamma + crisp optional transparency!
export const TONEMAP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uExposure;
uniform float uVignette;
uniform float uIsAccum; // 1 if input is premultiplied accumulation buffer
out vec4 fragColor;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec4 raw = texture(uTex, vUv);
  vec3 hdr = uIsAccum > 0.5 ? (raw.a > 0.0001 ? raw.rgb / raw.a : vec3(0.0)) : raw.rgb;
  hdr = max(hdr * uExposure, vec3(0.0));
  vec3 mapped = acesFilm(hdr);
  // Subtle cinematic edge vignette (keeps center completely bright & clean)
  if (uVignette > 0.001) {
    vec2 d = vUv - 0.5;
    float vig = 1.0 - smoothstep(0.32, 0.88, length(d) * 1.15) * uVignette;
    mapped *= vig;
  }
  fragColor = vec4(mapped, clamp(raw.a, 0.0, 1.0));
}`;
