/* GLSL 着色器源码 */
(function () {
  'use strict';
  const AE = window.AE;
  const S = (AE.Shaders = {});
  const H = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n';

  /* ---------- 2D 纯色（填充/描边） ---------- */
  S.flatVS = H + 'layout(location=0) in vec3 a_pos;\nuniform mat4 u_mvp;\nvoid main(){ gl_Position = u_mvp * vec4(a_pos, 1.0); }\n';
  S.flatFS = H + 'uniform vec4 u_color;\nout vec4 o;\nvoid main(){ o = u_color; }\n';

  /* ---------- 通用全屏 ---------- */
  S.blitFS = H + 'uniform sampler2D u_tex;\nuniform float u_scale;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){ o = texture(u_tex, v_uv) * u_scale; }\n';
  S.compFS = H + 'uniform sampler2D u_dst, u_src;\nuniform int u_mode;\nuniform float u_opacity;\nin vec2 v_uv;\nout vec4 o;\nvec3 blend(vec3 s, vec3 d){\n  if (u_mode == 1) return s + d;\n  if (u_mode == 2) return s + d - s*d;\n  if (u_mode == 3) return s*d;\n  if (u_mode == 4) return mix(2.0*s*d, 1.0 - 2.0*(1.0-s)*(1.0-d), step(0.5, d));\n  return s;\n}\nvoid main(){\n  vec4 d = texture(u_dst, v_uv), s = texture(u_src, v_uv);\n  float sa = clamp(s.a * u_opacity, 0.0, 1.0), da = d.a;\n  if (sa <= 0.0) { o = d; return; }\n  vec3 sc = s.a > 1e-5 ? s.rgb / s.a : vec3(0.0), dc = da > 1e-5 ? d.rgb / da : vec3(0.0);\n  vec3 bc = clamp(blend(clamp(sc, 0.0, 1.0), clamp(dc, 0.0, 1.0)), 0.0, 1.0);\n  float oa = sa + da - sa*da;\n  vec3 rgb = bc*sa*da + sc*sa*(1.0-da) + dc*da*(1.0-sa);\n  if (u_mode == 1) rgb = sc*sa + d.rgb;\n  if (u_mode == 2) rgb = s.rgb*u_opacity + d.rgb - (s.rgb*u_opacity)*d.rgb;\n  o = vec4(rgb, oa);\n}\n';
  S.mulFS = H + 'uniform sampler2D u_tex;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){ o = vec4(0.0, 0.0, 0.0, texture(u_tex, v_uv).a); }\n';
  S.lumaFS = H + 'uniform sampler2D u_tex;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){ o = vec4(0.0, 0.0, 0.0, dot(texture(u_tex, v_uv).rgb, vec3(0.2126, 0.7152, 0.0722))); }\n';
  S.addFS = H + 'uniform sampler2D u_a, u_b;\nuniform float u_scale;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){ o = texture(u_a, v_uv) + texture(u_b, v_uv) * u_scale; }\n';
  S.threshFS = H + 'uniform sampler2D u_tex;\nuniform float u_threshold;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){ vec4 c = texture(u_tex, v_uv); vec3 b = max(c.rgb - u_threshold, 0.0); float a = max(c.a - u_threshold, 0.0); o = vec4(b, a); }\n';
  S.shadowFS = H + 'uniform sampler2D u_tex, u_blur;\nuniform vec4 u_color;\nuniform float u_opacity;\nuniform vec2 u_off;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){ vec4 s = texture(u_tex, v_uv); float a = texture(u_blur, v_uv - u_off).a * u_opacity; vec4 sh = vec4(u_color.rgb * u_color.a * a, u_color.a * a); o = s + sh * (1.0 - s.a); }\n';
  S.blurFS = H + 'uniform sampler2D u_tex;\nuniform vec2 u_dir;\nuniform float u_spacing, u_sigma;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){\n  vec4 acc = vec4(0.0); float ws = 0.0;\n  for (int i = -12; i <= 12; i++) {\n    float d = float(i) * u_spacing; float w = exp(-d*d / (2.0*u_sigma*u_sigma));\n    acc += texture(u_tex, v_uv + u_dir * d) * w; ws += w;\n  }\n  o = acc / ws;\n}\n';
  S.mixFS = H + 'uniform sampler2D u_a, u_b, u_mask;\nuniform float u_k;\nin vec2 v_uv;\nout vec4 o;\nvoid main(){ float m = texture(u_mask, v_uv).a * u_k; o = mix(texture(u_a, v_uv), texture(u_b, v_uv), clamp(m, 0.0, 1.0)); }\n';

  /* ---------- 调色效果（对非预乘颜色处理） ---------- */
  const COL = 'uniform sampler2D u_tex;\nin vec2 v_uv;\nout vec4 o;\n';
  const UNP = 'vec4 c = texture(u_tex, v_uv); vec3 rgb = c.a > 1e-5 ? c.rgb / c.a : vec3(0.0);\n';
  const REP = 'o = vec4(max(rgb, 0.0) * c.a, c.a);\n';
  S.hslFS = H + COL + 'uniform float u_hue, u_sat, u_light;\nvec3 hsl2rgb(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0/3.0, 1.0/3.0))*6.0 - 3.0); return c.z + c.y * (p - 1.0) * min(c.z, 1.0 - c.z); }\nvec3 rgb2hsl(vec3 c){ float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); float l = (mx+mn)*0.5, s = 0.0, h = 0.0; if (mx != mn) { float d = mx - mn; s = l > 0.5 ? d/(2.0-mx-mn) : d/(mx+mn); h = mx == c.r ? (c.g-c.b)/d + (c.g < c.b ? 6.0 : 0.0) : mx == c.g ? (c.b-c.r)/d + 2.0 : (c.r-c.g)/d + 4.0; h /= 6.0; } return vec3(h, s, l); }\nvoid main(){ ' + UNP + 'vec3 h = rgb2hsl(rgb); h.x = fract(h.x + u_hue/360.0); h.y = clamp(h.y * (1.0 + u_sat/100.0), 0.0, 1.0); h.z = clamp(h.z + u_light/100.0, 0.0, 1.0); rgb = hsl2rgb(h); ' + REP + '}';
  S.tintFS = H + COL + 'uniform vec3 u_black, u_white;\nuniform float u_amount;\nvoid main(){ ' + UNP + 'float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722)); vec3 t = mix(u_black, u_white, clamp(l, 0.0, 1.0)); rgb = mix(rgb, t, u_amount); ' + REP + '}';
  S.exposureFS = H + COL + 'uniform float u_exposure, u_offset, u_gamma;\nvoid main(){ ' + UNP + 'rgb = max(rgb * exp2(u_exposure) + u_offset, 0.0); rgb = pow(rgb, vec3(1.0 / max(u_gamma, 0.01))); ' + REP + '}';
  S.vignetteFS = H + COL + 'uniform float u_amount, u_radius, u_soft;\nuniform vec2 u_aspect;\nvoid main(){ ' + UNP + 'vec2 p = (v_uv - 0.5) * u_aspect; float d = length(p); float k = smoothstep(u_radius*0.5, u_radius*0.5 + u_soft*0.5, d); rgb *= 1.0 - clamp(u_amount, 0.0, 1.0) * k; ' + REP + '}';
  S.grainFS = H + COL + 'uniform float u_amount, u_size, u_seed;\nuniform vec2 u_res;\nfloat h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\nvoid main(){ ' + UNP + 'vec2 p = floor(v_uv * u_res / max(u_size, 0.5)); float n = h(p + u_seed*17.0) - 0.5; float l = dot(rgb, vec3(0.3, 0.6, 0.1)); rgb += n * u_amount * 0.01 * (0.35 + l); ' + REP + '}';
  S.balanceFS = H + COL + 'uniform vec3 u_shadows, u_mid, u_high;\nvoid main(){ ' + UNP + 'float l = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0); rgb += u_shadows*(1.0-l)*(1.0-l) + u_mid*4.0*l*(1.0-l) + u_high*l*l; ' + REP + '}';

  /* ---------- 三维：PBR ---------- */
  S.pbrVS = H + 'layout(location=0) in vec3 a_pos;\nlayout(location=1) in vec3 a_nrm;\nlayout(location=2) in vec4 a_col;\nuniform mat4 u_model, u_viewProj;\nuniform mat3 u_normalMat;\nout vec3 v_wpos, v_nrm, v_lpos;\nout vec4 v_col;\nvoid main(){ vec4 w = u_model * vec4(a_pos, 1.0); v_wpos = w.xyz; v_nrm = u_normalMat * a_nrm; v_col = a_col; v_lpos = a_pos; gl_Position = u_viewProj * w; }\n';
  S.pbrFS = H + `in vec3 v_wpos, v_nrm, v_lpos;
in vec4 v_col;
uniform vec3 u_camPos, u_viewDir, u_base, u_emissive;
uniform float u_ortho, u_metallic, u_roughness, u_opacity, u_detail, u_envInt, u_envRot;
uniform int u_numDir, u_numPt, u_shadowDir;
uniform vec3 u_dirDir[4], u_dirCol[4], u_ptPos[4], u_ptCol[4];
uniform float u_ptFall[4];
uniform mat4 u_shadowMat;
uniform sampler2DShadow u_shadowMap;
uniform float u_shadowOn, u_shadowSoft, u_shadowTexel;
uniform samplerCube u_env;
out vec4 o;
const float PI = 3.14159265;
float D_GGX(float a2, float NoH){ float d = NoH*NoH*(a2-1.0)+1.0; return a2/(PI*d*d+1e-7); }
float V_Smith(float a2, float NoV, float NoL){ float gv = NoL*sqrt(NoV*NoV*(1.0-a2)+a2); float gl = NoV*sqrt(NoL*NoL*(1.0-a2)+a2); return 0.5/(gv+gl+1e-5); }
vec3 F_Schlick(vec3 f0, float VoH){ float f = pow(1.0-VoH, 5.0); return f0 + (1.0-f0)*f; }
float hash3(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i), hash3(i+vec3(1,0,0)), f.x), mix(hash3(i+vec3(0,1,0)), hash3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i+vec3(0,0,1)), hash3(i+vec3(1,0,1)), f.x), mix(hash3(i+vec3(0,1,1)), hash3(i+vec3(1,1,1)), f.x), f.y), f.z); }
vec3 rotY(vec3 d, float a){ float c = cos(a), s = sin(a); return vec3(c*d.x + s*d.z, d.y, -s*d.x + c*d.z); }
vec3 envBRDF(vec3 f0, float rough, float NoV){ vec4 c0 = vec4(-1.0,-0.0275,-0.572,0.022); vec4 c1 = vec4(1.0,0.0425,1.04,-0.04); vec4 r = rough*c0 + c1; float a004 = min(r.x*r.x, exp2(-9.28*NoV))*r.x + r.y; vec2 AB = vec2(-1.04,1.04)*a004 + r.zw; return f0*AB.x + AB.y; }
float shadow(vec3 wp, vec3 N){
  vec4 sc = u_shadowMat * vec4(wp + N*u_shadowSoft, 1.0); vec3 p = sc.xyz/sc.w*0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float s = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(u_shadowMap, vec3(p.xy + vec2(float(x), float(y))*u_shadowTexel*1.6, p.z - 0.0012));
  return s/9.0;
}
vec3 shade(vec3 N, vec3 V, vec3 L, float NoV, vec3 diff, vec3 f0, float a2){
  float NoL = dot(N, L); if (NoL <= 0.0) return vec3(0.0);
  vec3 H = normalize(V + L); float NoH = clamp(dot(N, H), 0.0, 1.0), VoH = clamp(dot(V, H), 0.0, 1.0);
  vec3 spec = D_GGX(a2, NoH) * V_Smith(a2, NoV, NoL) * F_Schlick(f0, VoH);
  return (diff/PI + spec) * NoL;
}
void main(){
  vec3 N = normalize(v_nrm); if (!gl_FrontFacing) N = -N;
  vec3 V = u_ortho > 0.5 ? -u_viewDir : normalize(u_camPos - v_wpos);
  float NoV = clamp(dot(N, V), 1e-3, 1.0);
  vec3 base = u_base * v_col.rgb;
  float rough = u_roughness;
  if (u_detail > 0.0) { float n = vnoise(v_lpos*0.045)*0.6 + vnoise(v_lpos*0.19)*0.4; rough += (n - 0.5)*u_detail; base *= 1.0 + (n - 0.5)*u_detail*0.4; }
  rough = clamp(rough, 0.045, 1.0);
  float a = rough*rough, a2 = a*a;
  vec3 f0 = mix(vec3(0.04), base, u_metallic), diff = base*(1.0 - u_metallic);
  vec3 col = vec3(0.0);
  for (int i = 0; i < 4; i++) { if (i >= u_numDir) break;
    vec3 L = normalize(-u_dirDir[i]);
    float sh = (u_shadowOn > 0.5 && i == u_shadowDir) ? shadow(v_wpos, N) : 1.0;
    col += shade(N, V, L, NoV, diff, f0, a2) * u_dirCol[i] * sh;
  }
  for (int i = 0; i < 4; i++) { if (i >= u_numPt) break;
    vec3 d = u_ptPos[i] - v_wpos; float dist = length(d); vec3 L = d/max(dist, 1e-4);
    float r = u_ptFall[i]; float att = 1.0/(1.0 + dist*dist/(r*r*0.09 + 1.0)) * clamp(1.0 - dist/(r*3.0), 0.0, 1.0);
    col += shade(N, V, L, NoV, diff, f0, a2) * u_ptCol[i] * att;
  }
  vec3 R = reflect(-V, N);
  vec3 envS = textureLod(u_env, rotY(R, u_envRot), rough*6.0).rgb;
  vec3 envD = textureLod(u_env, rotY(N, u_envRot), 6.5).rgb;
  col += (envS*envBRDF(f0, rough, NoV) + envD*diff) * u_envInt;
  col += u_emissive;
  float alpha = clamp(u_opacity * v_col.a, 0.0, 1.0);
  o = vec4(col*alpha, alpha);
}
`;
  S.depthVS = H + 'layout(location=0) in vec3 a_pos;\nuniform mat4 u_model, u_viewProj;\nvoid main(){ gl_Position = u_viewProj * (u_model * vec4(a_pos, 1.0)); }\n';
  S.depthFS = H + 'void main(){}\n';

  /* ---------- 三维平面（2D 图层开启三维） ---------- */
  S.quadVS = H + 'layout(location=0) in vec3 a_pos;\nlayout(location=3) in vec2 a_uv;\nuniform mat4 u_model, u_viewProj;\nuniform mat3 u_normalMat;\nout vec2 v_uv;\nout vec3 v_wpos, v_nrm;\nvoid main(){ vec4 w = u_model * vec4(a_pos, 1.0); v_wpos = w.xyz; v_nrm = u_normalMat * vec3(0.0, 0.0, 1.0); v_uv = a_uv; gl_Position = u_viewProj * w; }\n';
  S.quadFS = H + `in vec2 v_uv; in vec3 v_wpos, v_nrm;
uniform sampler2D u_tex;
uniform vec3 u_camPos, u_viewDir;
uniform float u_ortho, u_opacity, u_emissive;
uniform int u_numDir, u_numPt;
uniform vec3 u_dirDir[4], u_dirCol[4], u_ptPos[4], u_ptCol[4];
uniform float u_ptFall[4];
out vec4 o;
void main(){
  vec4 c = texture(u_tex, v_uv);
  float a = c.a * u_opacity;
  if (a < 0.004) discard;
  vec3 N = normalize(v_nrm); vec3 V = u_ortho > 0.5 ? -u_viewDir : normalize(u_camPos - v_wpos);
  if (dot(N, V) < 0.0) N = -N;
  vec3 lit = vec3(0.06);
  for (int i = 0; i < 4; i++) { if (i >= u_numDir) break; lit += u_dirCol[i] * max(dot(N, normalize(-u_dirDir[i])), 0.0) * 0.32; }
  for (int i = 0; i < 4; i++) { if (i >= u_numPt) break; vec3 d = u_ptPos[i] - v_wpos; float dist = length(d); float r = u_ptFall[i]; lit += u_ptCol[i] * max(dot(N, d/max(dist,1e-4)), 0.0) * 0.32 / (1.0 + dist*dist/(r*r*0.09 + 1.0)); }
  vec3 col = c.rgb * (lit + u_emissive);
  o = vec4(col, a);
}
`;

  /* ---------- 粒子与拖尾 ---------- */
  S.partVS = H + `layout(location=0) in vec2 a_corner;
layout(location=5) in vec3 i_pos;
layout(location=6) in vec3 i_vel;
layout(location=7) in float i_size;
layout(location=8) in vec4 i_color;
uniform mat4 u_viewProj;
uniform vec3 u_camPos, u_viewDir, u_camRight;
uniform float u_ortho, u_stretch, u_focus, u_aperture, u_maxCoc, u_pxScale;
out vec2 v_uv; out vec4 v_color;
void main(){
  vec3 center = i_pos;
  vec3 streak = i_vel * u_stretch;
  vec3 toCam = u_ortho > 0.5 ? -u_viewDir : normalize(u_camPos - center);
  float sl = length(streak);
  vec3 axis = sl > 1e-3 ? streak / sl : u_camRight;
  vec3 side = normalize(cross(axis, toCam));
  float z = u_ortho > 0.5 ? u_focus : length(u_camPos - center);
  float coc = clamp(u_aperture * abs(z - u_focus) / max(u_focus, 1.0), 0.0, u_maxCoc);
  float grow = 1.0 + coc / max(i_size * u_pxScale, 1.0) * 0.9;
  float size = i_size * grow;
  vec3 p = center + axis * a_corner.x * (sl*0.5 + size) + side * a_corner.y * size;
  v_uv = a_corner * vec2(1.0 + sl*0.5/max(size, 1e-3), 1.0);
  v_color = vec4(i_color.rgb, i_color.a / (grow*grow));
  gl_Position = u_viewProj * vec4(p, 1.0);
}
`;
  S.partFS = H + `in vec2 v_uv; in vec4 v_color;
uniform sampler2D u_depth;
uniform vec2 u_res;
uniform float u_soft, u_depthOn, u_gain;
out vec4 o;
void main(){
  if (u_depthOn > 0.5) { float d = texture(u_depth, gl_FragCoord.xy / u_res).r; if (gl_FragCoord.z > d + 2e-5) discard; }
  float d = length(v_uv);
  float a = smoothstep(1.0, u_soft, d);
  a *= a;
  float alpha = v_color.a * a;
  o = vec4(v_color.rgb * u_gain * alpha, alpha);
}
`;
  S.trailVS = H + `layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_other;
layout(location=2) in float a_side;
layout(location=3) in float a_w;
layout(location=4) in vec4 a_color;
uniform mat4 u_viewProj;
uniform vec3 u_camPos, u_viewDir;
uniform float u_ortho, u_width;
out vec4 v_color;
void main(){
  vec3 dir = a_other - a_pos; float dl = length(dir); dir = dl > 1e-5 ? dir/dl : vec3(1.0, 0.0, 0.0);
  vec3 toCam = u_ortho > 0.5 ? -u_viewDir : normalize(u_camPos - a_pos);
  vec3 side = normalize(cross(dir, toCam));
  vec3 p = a_pos + side * a_side * u_width * a_w;
  v_color = a_color;
  gl_Position = u_viewProj * vec4(p, 1.0);
}
`;
  S.trailFS = H + `in vec4 v_color;
uniform sampler2D u_depth;
uniform vec2 u_res;
uniform float u_depthOn, u_gain;
out vec4 o;
void main(){
  if (u_depthOn > 0.5) { float d = texture(u_depth, gl_FragCoord.xy / u_res).r; if (gl_FragCoord.z > d + 2e-5) discard; }
  o = vec4(v_color.rgb * u_gain * v_color.a, v_color.a);
}
`;

  /* ---------- 景深 ---------- */
  S.dofFS = H + `uniform sampler2D u_tex, u_depth;
uniform vec2 u_texel;
uniform float u_near, u_far, u_focus, u_aperture, u_maxCoc, u_ortho, u_radScale;
in vec2 v_uv;
out vec4 o;
float lin(float d){ float z = d*2.0 - 1.0; return u_ortho > 0.5 ? u_near + d*(u_far - u_near) : 2.0*u_near*u_far/(u_far + u_near - z*(u_far - u_near)); }
float coc(float z){ return clamp(u_aperture * abs(z - u_focus) / max(u_focus, 1.0), 0.0, u_maxCoc); }
void main(){
  float zc = lin(texture(u_depth, v_uv).r); float cc = coc(zc);
  vec4 acc = texture(u_tex, v_uv); float tot = 1.0;
  float radius = u_radScale;
  for (float ang = 0.0; radius < u_maxCoc; ang += 2.39996323) {
    vec2 tc = v_uv + vec2(cos(ang), sin(ang)) * u_texel * radius;
    vec4 sc = texture(u_tex, tc);
    float zs = lin(texture(u_depth, tc).r); float cs = coc(zs);
    if (zs > zc) cs = clamp(cs, 0.0, cc*2.0);
    float m = smoothstep(radius - 0.5, radius + 0.5, cs);
    acc += mix(acc/tot, sc, m); tot += 1.0;
    radius += u_radScale / radius;
  }
  o = acc / tot;
}
`;

  /* ---------- 环境贴图（程序生成） ---------- */
  S.envFS = H + `uniform int u_face;
in vec2 v_uv;
out vec4 o;
vec3 dirOf(int f, vec2 uv){
  vec2 p = uv*2.0 - 1.0;
  if (f == 0) return vec3(1.0, -p.y, -p.x);
  if (f == 1) return vec3(-1.0, -p.y, p.x);
  if (f == 2) return vec3(p.x, 1.0, p.y);
  if (f == 3) return vec3(p.x, -1.0, -p.y);
  if (f == 4) return vec3(p.x, -p.y, 1.0);
  return vec3(-p.x, -p.y, -1.0);
}
void main(){
  vec3 d = normalize(dirOf(u_face, v_uv));
  float up = -d.y;
  // 冷色天光 + 暗地面
  vec3 col = mix(vec3(0.05, 0.045, 0.045), vec3(0.03, 0.04, 0.06), smoothstep(-0.2, 1.0, up));
  // 炉火：侧后方的暖色光源
  vec3 fire = normalize(vec3(0.78, 0.1, -0.5));
  float f = max(dot(d, fire), 0.0);
  col += vec3(7.0, 1.9, 0.36) * pow(f, 14.0) + vec3(0.42, 0.12, 0.03) * pow(f, 2.6);
  // 主光：左上方冷白
  vec3 key = normalize(vec3(-0.45, -0.8, -0.35));
  col += vec3(5.5, 6.6, 8.2) * pow(max(dot(d, key), 0.0), 42.0);
  // 轮廓光：右后方蓝
  vec3 rim = normalize(vec3(0.55, -0.22, -0.8));
  col += vec3(1.7, 2.4, 3.5) * pow(max(dot(d, rim), 0.0), 16.0);
  // 正面大柔光箱：朝观众一侧的顶面会映出它
  vec3 soft = normalize(vec3(-0.25, -0.5, 0.82));
  col += vec3(1.25, 1.5, 1.9) * pow(max(dot(d, soft), 0.0), 5.0);
  col += vec3(0.06, 0.035, 0.02) * smoothstep(0.0, -0.7, up);
  o = vec4(col, 1.0);
}
`;
  /* ---------- 输出到画布 ---------- */
  S.presentFS = H + `uniform sampler2D u_tex;
uniform vec4 u_rect;
uniform float u_check, u_px;
in vec2 v_uv;
out vec4 o;
vec3 tone(vec3 x){ vec3 k = vec3(0.82); vec3 h = k + (1.0 - k) * tanh((x - k) / (1.0 - k)); return mix(x, h, step(k, x)); }
vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, 0.0), vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 ndc = v_uv*2.0 - 1.0;
  vec2 c = (ndc - u_rect.xy) / (u_rect.zw - u_rect.xy);
  vec2 g = floor(gl_FragCoord.xy / u_check);
  float ck = mod(g.x + g.y, 2.0);
  vec3 bg = mix(vec3(0.105, 0.108, 0.118), vec3(0.145, 0.148, 0.16), ck);
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) { o = vec4(bg, 1.0); return; }
  vec4 s = texture(u_tex, c);
  vec3 col = s.a > 1e-5 ? s.rgb / s.a : vec3(0.0);
  col = srgb(clamp(tone(max(col, 0.0)), 0.0, 1.0));
  o = vec4(col * s.a + bg * (1.0 - s.a), 1.0);
}
`;
})();
