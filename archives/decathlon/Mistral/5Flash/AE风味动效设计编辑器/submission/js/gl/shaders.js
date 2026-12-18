// 全部 GLSL 着色器源码（WebGL2 / GLSL ES 3.00）

export const VS_QUAD = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
uniform float u_flipY;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_uv.x, u_flipY > 0.5 ? 1.0 - a_uv.y : a_uv.y);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const FS_QUAD = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec4 u_tint;
uniform float u_opacity;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  outColor = vec4(c.rgb * u_tint.rgb, c.a * u_tint.a) * u_opacity;
}`;

// 平面彩色三角形（comp 空间 → 裁剪空间）
export const VS_FLAT = `#version 300 es
in vec2 a_pos;
uniform mat3 u_transform;
void main() {
  vec3 p = u_transform * vec3(a_pos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
}`;

export const FS_FLAT = `#version 300 es
precision highp float;
uniform vec4 u_color;
out vec4 outColor;
void main() { outColor = vec4(u_color.rgb * u_color.a, u_color.a); }`; // 预乘 alpha

// 合成分量：目标 + 源（预乘 Alpha 语义；含蒙版/轨道遮罩/混合模式）
export const FS_COMPOSITE = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_dst;
uniform sampler2D u_src;
uniform sampler2D u_mask;
uniform sampler2D u_matte;
uniform int u_mode;        // 0 normal 1 add 2 screen 3 multiply 4 overlay
uniform float u_opacity;
uniform int u_hasMask;
uniform int u_matteMode;   // 0 none 1 alpha 2 alphaInv 3 luma 4 lumaInv
uniform mat3 u_srcMat;     // 屏幕UV → 源UV
out vec4 outColor;

void main() {
  vec2 srcUV = (u_srcMat * vec3(v_uv, 1.0)).xy;
  vec4 src = texture(u_src, srcUV);
  if (srcUV.x < 0.0 || srcUV.x > 1.0 || srcUV.y < 0.0 || srcUV.y > 1.0) src = vec4(0.0);
  float mask = 1.0;
  if (u_hasMask == 1) mask = texture(u_mask, v_uv).r;
  float matte = 1.0;
  if (u_matteMode > 0) {
    vec4 m = texture(u_matte, v_uv);
    // 轨道遮罩纹理为预乘：亮度用 rgb/a 还原
    vec3 mrgb = m.a > 0.001 ? m.rgb / m.a : vec3(0.0);
    if (u_matteMode == 1) matte = m.a;
    else if (u_matteMode == 2) matte = 1.0 - m.a;
    else if (u_matteMode == 3) matte = dot(mrgb, vec3(0.2126, 0.7152, 0.0722)) * m.a;
    else matte = (1.0 - dot(mrgb, vec3(0.2126, 0.7152, 0.0722))) * m.a;
  }
  float f = u_opacity * mask * matte;
  src *= f; // 预乘缩放
  vec4 dst = texture(u_dst, v_uv);
  vec3 rgb;
  if (u_mode == 1) {
    rgb = src.rgb + dst.rgb;
  } else if (u_mode == 2) {
    // 滤色（近似，基于预乘色）
    rgb = src.rgb + dst.rgb - src.rgb * dst.rgb;
  } else if (u_mode == 3) {
    // 正片叠底（近似）
    rgb = src.rgb * dst.rgb + src.rgb * (1.0 - dst.a) + dst.rgb * (1.0 - src.a);
  } else if (u_mode == 4) {
    // 叠加（近似）
    vec3 s = src.a > 0.001 ? src.rgb / src.a : vec3(0.0);
    vec3 d = dst.a > 0.001 ? dst.rgb / dst.a : vec3(0.0);
    vec3 r = mix(2.0 * s * d, 1.0 - 2.0 * (1.0 - s) * (1.0 - d), step(0.5, d));
    rgb = (r * src.a + dst.rgb * (1.0 - src.a));
  } else {
    rgb = src.rgb + dst.rgb * (1.0 - src.a);
  }
  float a = src.a + dst.a * (1.0 - src.a);
  outColor = vec4(rgb, a);
}`;

// 高斯模糊（可分离）
export const FS_BLUR = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_dir;      // 纹素步长 * 方向
uniform float u_radius;
out vec4 outColor;
void main() {
  vec4 sum = texture(u_tex, v_uv) * 0.227027;
  float total = 0.227027;
  for (int i = 1; i < 16; i++) {
    float fi = float(i);
    float w = exp(-fi * fi / (2.0 * u_radius * u_radius * 0.25 + 1e-4)) * 0.227027;
    vec2 off = u_dir * fi * max(u_radius / 8.0, 0.5);
    sum += texture(u_tex, v_uv + off) * w;
    sum += texture(u_tex, v_uv - off) * w;
    total += w * 2.0;
  }
  outColor = sum / total;
}`;

// 亮部提取（发光）
export const FS_BRIGHT = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_threshold;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float f = smoothstep(u_threshold, u_threshold + 0.25, l);
  outColor = vec4(c.rgb * f, c.a * f);
}`;

// 色相/饱和度/亮度/对比度
export const FS_HSB = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_hue;
uniform float u_sat;
uniform float u_bright;
uniform float u_contrast;
out vec4 outColor;
vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
void main() {
  vec4 c = texture(u_tex, v_uv);
  float a = c.a;
  vec3 rgb = a > 0.001 ? c.rgb / a : vec3(0.0); // 反预乘
  vec3 hsv = rgb2hsv(rgb);
  hsv.x = fract(hsv.x + u_hue / 360.0);
  hsv.y = clamp(hsv.y * (1.0 + u_sat / 100.0), 0.0, 1.0);
  vec3 outRgb = hsv2rgb(hsv);
  outRgb *= (1.0 + u_bright / 100.0);
  outRgb = (outRgb - 0.5) * (1.0 + u_contrast / 100.0) + 0.5;
  outRgb = clamp(outRgb, 0.0, 1.0);
  outColor = vec4(outRgb * a, a); // 重新预乘
}`;

// 投影：由 alpha 生成偏移模糊阴影，合成在原图之下
export const FS_SHADOW_MAKE = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_offset;
uniform vec3 u_color;
uniform float u_opacity;
out vec4 outColor;
void main() {
  float a = texture(u_tex, v_uv - u_offset).a;
  float oa = a * u_opacity;
  outColor = vec4(u_color * oa, oa); // 预乘
}`;

// ---- 3D ----
export const VS_PBR = `#version 300 es
in vec3 a_pos;
in vec3 a_normal;
uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform mat3 u_normalMat;
out vec3 v_worldPos;
out vec3 v_normal;
void main() {
  vec4 wp = u_model * vec4(a_pos, 1.0);
  v_worldPos = wp.xyz;
  v_normal = u_normalMat * a_normal;
  gl_Position = u_viewProj * wp;
}`;

export const FS_PBR = `#version 300 es
precision highp float;
in vec3 v_worldPos;
in vec3 v_normal;
uniform vec3 u_camPos;
uniform vec4 u_baseColor;
uniform float u_metalness;
uniform float u_roughness;
uniform vec3 u_emissionColor;
uniform float u_emissionIntensity;
uniform float u_opacity;
uniform float u_exposure;
uniform sampler2D u_envMap;
uniform int u_lightCount;
uniform int u_lightType[4];
uniform vec3 u_lightDir[4];
uniform vec3 u_lightPos[4];
uniform vec3 u_lightColor[4];
uniform float u_lightRange[4];
uniform sampler2D u_shadowMap;
uniform mat4 u_lightVP;
uniform int u_hasShadow;
uniform int u_shadowLightIndex;
uniform vec2 u_shadowTexel;
out vec4 outColor;

float calcShadow(vec3 worldPos, vec3 N, vec3 L) {
  if (u_hasShadow == 0) return 1.0;
  vec4 sc = u_lightVP * vec4(worldPos + N * 2.5, 1.0);
  vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
  if (proj.x <= 0.0 || proj.x >= 1.0 || proj.y <= 0.0 || proj.y >= 1.0 || proj.z >= 1.0) return 1.0;
  float bias = max(0.004 * (1.0 - dot(N, L)), 0.0015);
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float d = texture(u_shadowMap, proj.xy + vec2(float(x), float(y)) * u_shadowTexel).r;
      sum += (proj.z - bias > d) ? 0.0 : 1.0;
    }
  }
  return sum / 9.0;
}

void main() {
  vec3 N = normalize(v_normal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(u_camPos - v_worldPos);
  vec3 baseCol = u_baseColor.rgb;
  float metal = clamp(u_metalness, 0.0, 1.0);
  float rough = clamp(u_roughness, 0.045, 1.0);
  vec3 F0 = mix(vec3(0.04), baseCol, metal);
  vec3 diffCol = baseCol * (1.0 - metal);
  float NdotV = max(dot(N, V), 1e-3);
  vec3 color = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    if (i >= u_lightCount) break;
    vec3 L; float atten = 1.0;
    if (u_lightType[i] == 0) {
      L = normalize(u_lightDir[i]);
    } else {
      vec3 d = u_lightPos[i] - v_worldPos;
      float dist = length(d);
      L = d / max(dist, 0.001);
      atten = clamp(1.0 - dist / max(u_lightRange[i], 1.0), 0.0, 1.0);
      atten *= atten;
    }
    vec3 radiance = u_lightColor[i] * atten;
    float NdotL = max(dot(N, L), 0.0);
    if (NdotL <= 0.0) continue;
    vec3 H = normalize(V + L);
    float NdotH = max(dot(N, H), 0.0);
    float VdotH = max(dot(V, H), 0.0);
    float a = rough * rough;
    float a2 = a * a;
    float dd = (NdotH * NdotH * (a2 - 1.0) + 1.0);
    float D = a2 / (3.14159265 * dd * dd + 1e-7);
    float k = a / 2.0;
    float G = (NdotL / (NdotL * (1.0 - k) + k)) * (NdotV / (NdotV * (1.0 - k) + k));
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
    vec3 spec = D * G * F / (4.0 * NdotV * NdotL + 1e-4);
    vec3 diff = diffCol / 3.14159265;
    float sh = (i == u_shadowLightIndex) ? calcShadow(v_worldPos, N, L) : 1.0;
    color += (diff + spec) * radiance * NdotL * sh;
  }
  // 环境照明与反射
  vec3 R = reflect(-V, N);
  vec2 envUV = vec2(atan(R.z, R.x) / 6.2831853 + 0.5, asin(clamp(R.y, -1.0, 1.0)) / 3.14159265 + 0.5);
  vec3 envSpec = texture(u_envMap, envUV).rgb;
  vec2 envUVn = vec2(atan(N.z, N.x) / 6.2831853 + 0.5, asin(clamp(N.y, -1.0, 1.0)) / 3.14159265 + 0.5);
  vec3 envDiff = texture(u_envMap, envUVn).rgb;
  float fres = pow(1.0 - NdotV, 5.0);
  vec3 envF = F0 + (max(vec3(1.0 - rough), F0) - F0) * fres;
  color += envDiff * diffCol * 0.55;
  color += envSpec * envF * (1.0 - rough * 0.75) * 1.1;
  color += u_emissionColor * u_emissionIntensity;
  color = vec3(1.0) - exp(-color * u_exposure);
  color = pow(color, vec3(1.0 / 2.2));
  float outA = u_opacity * u_baseColor.a;
  outColor = vec4(color * outA, outA); // 预乘输出
}`;

export const VS_DEPTH = `#version 300 es
in vec3 a_pos;
uniform mat4 u_model;
uniform mat4 u_lightVP;
void main() {
  gl_Position = u_lightVP * u_model * vec4(a_pos, 1.0);
}`;

export const FS_DEPTH = `#version 300 es
precision highp float;
void main() {}`;

// 粒子精灵（3D 告示牌）
export const VS_SPRITE = `#version 300 es
in vec3 a_center;
in vec2 a_corner;
in float a_size;
in vec4 a_color;
uniform mat4 u_viewProj;
uniform vec3 u_camRight;
uniform vec3 u_camUp;
out vec2 v_uv;
out vec4 v_color;
void main() {
  vec3 offset = (u_camRight * a_corner.x + u_camUp * a_corner.y) * a_size * 0.5;
  vec3 wp = a_center + offset;
  v_uv = a_corner * 0.5 + 0.5;
  v_color = a_color;
  gl_Position = u_viewProj * vec4(wp, 1.0);
}`;

export const FS_SPRITE = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec4 v_color;
uniform sampler2D u_sprite;
out vec4 outColor;
void main() {
  vec4 s = texture(u_sprite, v_uv); // 预乘（上传时预乘）
  outColor = vec4(v_color.rgb * s.a * v_color.a, v_color.a * s.a);
}`;

// 拖尾（CPU 展开的四边形）
export const VS_TRAIL = `#version 300 es
in vec3 a_pos;
in vec4 a_color;
uniform mat4 u_viewProj;
out vec4 v_color;
void main() {
  v_color = a_color;
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
}`;

export const FS_TRAIL = `#version 300 es
precision highp float;
in vec4 v_color;
out vec4 outColor;
void main() { outColor = vec4(v_color.rgb * v_color.a, v_color.a); }`; // 预乘

// 2D 图层作为平面置于 3D 空间
export const VS_QUAD3D = `#version 300 es
in vec2 a_pos;
uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform vec2 u_compSize;
uniform float u_z;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x / u_compSize.x, 1.0 - a_pos.y / u_compSize.y);
  vec4 wp = u_model * vec4(a_pos, u_z, 1.0);
  gl_Position = u_viewProj * wp;
}`;

export const FS_QUAD3D = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_opacity;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv); // 预乘纹理
  outColor = vec4(c.rgb * u_opacity, c.a * u_opacity);
}`;

// 景深
export const FS_DOF = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_color;
uniform sampler2D u_depth;
uniform float u_near;
uniform float u_far;
uniform float u_focus;
uniform float u_aperture;
uniform float u_maxCoC;
uniform vec2 u_texel;
out vec4 outColor;

float linearize(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * u_near * u_far) / (u_far + u_near - z * (u_far - u_near));
}

const vec2 POISSON[16] = vec2[16](
  vec2(-0.613, 0.617), vec2(0.170, -0.040), vec2(-0.299, -0.791), vec2(0.645, 0.492),
  vec2(-0.651, -0.300), vec2(0.421, -0.004), vec2(-0.190, 0.266), vec2(0.799, -0.419),
  vec2(-0.009, -0.887), vec2(0.278, 0.226), vec2(-0.397, 0.096), vec2(0.057, 0.619),
  vec2(-0.443, -0.521), vec2(0.889, 0.093), vec2(-0.826, 0.289), vec2(0.503, -0.708)
);

void main() {
  float depth = texture(u_depth, v_uv).r;
  float z = linearize(depth);
  float coc = clamp(u_aperture * abs(z - u_focus) / max(z, 0.001), 0.0, u_maxCoC);
  vec4 base = texture(u_color, v_uv);
  if (coc < 0.75) { outColor = base; return; }
  vec4 sum = base;
  float wsum = 1.0;
  for (int i = 0; i < 16; i++) {
    vec2 off = POISSON[i] * coc * u_texel;
    vec4 c = texture(u_color, v_uv + off);
    float dz = linearize(texture(u_depth, v_uv + off).r);
    float coc2 = clamp(u_aperture * abs(dz - u_focus) / max(dz, 0.001), 0.0, u_maxCoC);
    float w = (coc2 + 1.0 >= length(POISSON[i] * coc)) ? 1.0 : 0.2;
    sum += c * w;
    wsum += w;
  }
  outColor = sum / wsum;
}`;

// 2D 网格显示（节点网格）
export const VS_MESH2D = `#version 300 es
in vec2 a_pos;
in vec3 a_normal;
uniform mat3 u_transform;
out vec3 v_normal;
void main() {
  v_normal = a_normal;
  vec3 p = u_transform * vec3(a_pos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
}`;

export const FS_MESH2D = `#version 300 es
precision highp float;
in vec3 v_normal;
uniform vec4 u_color;
out vec4 outColor;
void main() {
  float shade = 0.45 + 0.55 * abs(normalize(v_normal).z);
  outColor = vec4(u_color.rgb * shade * u_color.a, u_color.a);
}`;

// 反转
export const FS_INVERT = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
out vec4 outColor;
void main() {
  vec4 c = texture(u_tex, v_uv);
  outColor = vec4(1.0) - c; // 四通道全部反转（蒙版值存于所有通道）
}`;

// 2D 点精灵（节点点集 / 2D 粒子）
export const VS_POINT2D = `#version 300 es
in vec2 a_center;
in vec2 a_corner;
in float a_size;
in vec4 a_color;
uniform mat3 u_transform;
out vec2 v_uv;
out vec4 v_color;
void main() {
  vec2 wp = a_center + a_corner * a_size * 0.5;
  vec3 p = u_transform * vec3(wp, 1.0);
  v_uv = a_corner * 0.5 + 0.5;
  v_color = a_color;
  gl_Position = vec4(p.xy, 0.0, 1.0);
}`;

export const FS_POINT2D = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec4 v_color;
uniform sampler2D u_sprite;
out vec4 outColor;
void main() {
  vec4 s = texture(u_sprite, v_uv);
  outColor = vec4(v_color.rgb * s.a * v_color.a, v_color.a * s.a);
}`;
