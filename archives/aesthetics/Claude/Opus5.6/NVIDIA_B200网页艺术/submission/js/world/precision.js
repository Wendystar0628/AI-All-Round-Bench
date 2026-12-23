// 严：同一幅实时画面，位数一级级变少，再由每一小块自己的端点把细处找回来。
// 从左到右依次是：连续色调 → 色阶断层 → 网点 → 四色抖动 → 色块 → 分块缩放。各级之间就是「缝」，可以拖。
import * as THREE from '../../vendor/three.module.js';
import { pass } from '../core/stage.js';
import { TONEMAP } from '../core/glsl.js';
import { drawGlyph } from '../core/glyphs.js';

export class Precision {
  constructor(stage) {
    this.stage = stage; this.rt = null; this.key = '';
    // 循环次数走 uniform：Direct3D 不会把循环整个摊开，第一次打开时编译才快
    this.pBlock = pass(/* glsl */`uniform sampler2D tPic; uniform vec2 uRes, uGrid; uniform float uB; uniform int uN;
      void main(){ bool hi = gl_FragCoord.x > uGrid.x; vec2 c = floor(vec2(hi ? gl_FragCoord.x-uGrid.x : gl_FragCoord.x, gl_FragCoord.y)); vec3 best = vec3(0.); float bl = -9., sg = hi ? 1. : -1.;
        for (int k=0;k<uN;k++){ vec2 q = (c + vec2(float(k%9)+.5, float(k/9)+.5)/9.)*uB/uRes; vec3 s = textureLod(tPic, min(q, vec2(.9995)), 1.).rgb; float l = sg*dot(s, vec3(.35,.45,.20)); float g = step(bl, l); best = mix(best, s, g); bl = max(bl, l); }
        o = vec4(best, 1.); }`, { tPic: { value: null }, uRes: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector2() }, uB: { value: 32 }, uN: { value: 81 } });
    const HEAD = /* glsl */`uniform sampler2D tPic, tBlk, tMask; uniform vec2 uRes, uGrid; uniform float uB, uSc, uL1, uL2, uL3, uLine, uGridA; uniform float uX[6]; uniform int uNp;
      float sat(float x){ return clamp(x,0.,1.); }
      vec3 pic(vec2 q, float l){ return textureLod(tPic, clamp(q, .0005, .9995), l).rgb; }
      `;
    const uni = this.u = { tPic: { value: null }, tBlk: { value: null }, tMask: { value: null }, uRes: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector2() }, uB: { value: 32 }, uSc: { value: 1 }, uL1: { value: 0 }, uL2: { value: 0 }, uL3: { value: 0 }, uLine: { value: 1 }, uGridA: { value: 1 }, uX: { value: new Float32Array(6).fill(2) }, uNp: { value: 6 } };
    // 丝线版画：128 行，粗细由画面的明暗决定
    this.pEng = pass(TONEMAP + HEAD + /* glsl */`
      void main(){ vec3 src = pic(vUv, 0.); float n = 128., v = vUv.y*n, f = fract(v)-.5, px1 = uRes.y/n; vec2 q = vec2(vUv.x, (floor(v)+.5)/n); vec3 c = pic(q, log2(px1)-1.6); float m0 = textureLod(tMask, vUv, 0.).r; float m1 = pow(sat(c.r*1.08), .72); float m = mix(m0, max(m1, .12), uL1); float w = mix(.20, .94, m)*.5; w = mix(w, .56, uL3);
        vec3 gold = toSRGB(neutralTM(mix(vec3(.105,.170,.420), mix(vec3(.42,.262,.103), vec3(1.55,1.12,.60), uL1), m))); vec3 ink = mix(gold, c*1.06, uL2); vec3 bg = mix(vec3(.030,.085,.215), src*.42, uL2*.8); float a = sat((w-abs(f))*px1/1.1+.5); vec3 r = mix(bg, ink, a); o = vec4(mix(r, src, smoothstep(.55,1.,uL3)), 1.); }`, uni);
    // 一级级变粗，再一块块找回
    this.pStr = pass(HEAD + /* glsl */`
      float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      float b2(vec2 a){ a = floor(a); return fract(a.x*.5 + a.y*a.y*.75); }
      float bayer8(vec2 a){ return (b2(a*.25)*.25 + b2(a*.5))*.25 + b2(a); }
      uniform vec3 uPal[6]; uniform vec3 uPw;
      vec3 lift(vec3 c){ return c + vec3(1.,.70,.10)*max(0., c.r-c.b)*1.15; } // 暗处的金也认作金
      vec3 near(vec3 c, int n){ vec3 b = uPal[0]; float d = 9.; for (int i=0;i<n;i++){ float e = length((c-uPal[i])*uPw); b = mix(b, uPal[i], step(e,d)); d = min(d,e); } return b; }
      vec3 poster(vec2 px){ vec3 c = vec3(0.); for (int i=0;i<uNp;i++){ float a = float(i)*1.0472; c += pic((px+vec2(cos(a),sin(a))*2.2*uSc)/uRes, 1.5+log2(uSc)); } c /= float(uNp); float l = dot(c, vec3(.30,.55,.15)); float q = (floor(l*5.)+.55)/5.; vec3 r = c/max(l,.02)*q; return mix(r, floor(r*5.+.5)/5., .55); }
      vec3 dots(vec2 px){ float P = 11.*uSc; const mat2 R = mat2(.8660,-.5,.5,.8660); vec2 g = R*px/P; vec2 c = floor(g)+.5; vec2 ctr = transpose(R)*c*P; vec3 col = lift(pic(ctr/uRes, log2(P)-1.)); vec3 bgc = pic(ctr/uRes, log2(P)+2.5); float day = smoothstep(.02,.16, bgc.g-bgc.b*.86); vec3 paper = mix(uPal[0], uPal[5], day);
        float l = sat(pow(max(col.r*.95, dot(col,vec3(.3,.5,.2))*.9), .85)); float r = sqrt(l)*.70; float d = length(g-c); float aa = 1.1/P; vec3 ink = mix(mix(uPal[3]*1.5, uPal[2]*1.35, day), mix(uPal[1], uPal[4], smoothstep(.72,.95,l)), smoothstep(.34,.52,col.r)); return mix(paper, ink, sat((r-d)/aa+.5)); }
      vec3 dith(vec2 px){ float P = 6.*uSc; vec2 c = floor(px/P); return near(lift(pic((c+.5)*P/uRes, log2(P))) + (bayer8(c)-.5)*.42, uNp); }
      vec3 blocky(vec2 px){ float P = 15.*uSc; vec2 c = floor(px/P); return near(lift(pic((c+.5)*P/uRes, log2(P)-.4)) + (bayer8(c)-.5)*.14, uNp-2); }
      vec3 scaled(vec2 px, out float eg){ vec2 c = floor(px/uB); vec2 tc = (c+.5)/vec2(uGrid.x*2., uGrid.y); vec3 lo = textureLod(tBlk, tc, 0.).rgb, hi = textureLod(tBlk, tc+vec2(.5,0.), 0.).rgb; float P = max(1.,floor(2.*uSc)); vec2 q = (floor(px/P)+.5)*P; vec3 s = pic(q/uRes, log2(P)); vec3 d = hi-lo; float t = sat(dot(s-lo,d)/max(dot(d,d),1e-5)); t = floor(t*3.+.5)/3.; vec2 f = fract(px/uB)*uB; eg = max(step(f.x, uSc), step(f.y, uSc)); return lo+d*t; }
      void main(){ vec2 px = gl_FragCoord.xy; float x = px.x/uRes.x; vec3 src = pic(vUv, 0.); vec3 c = src; vec2 bc = floor(px/uB); float br = hash12(bc+7.); float xb = (bc.x+.5)*uB/uRes.x + (br-.5)*.16;
        if (xb > uX[4]) { float eg; vec3 s = scaled(px, eg); float g = uGridA*smoothstep(.34,.0, xb-uX[4]); c = mix(s, vec3(.98,.80,.45), eg*g*.75); }
        else if (x > uX[3]) c = blocky(px); else if (x > uX[2]) c = dith(px); else if (x > uX[1]) c = dots(px); else if (x > uX[0]) c = poster(px);
        c = mix(c, src, smoothstep(0.,.05,x-uX[5]));
        vec4 d = abs(vec4(uX[0],uX[1],uX[2],uX[3])*uRes.x - px.x); float dm = min(min(d.x,d.y),min(d.z,d.w)); c += vec3(1.,.72,.34)*.10*exp(-dm/(9.*uSc)); c = mix(c, vec3(1.,.93,.74), sat(1.5*uSc-dm+.5)*uLine);
        o = vec4(c, 1.); }`, uni);
    const V = (r, g, b) => new THREE.Vector3(r, g, b); uni.uPal = { value: [V(.035, .075, .190), V(.930, .690, .290), V(.125, .470, .360), V(.075, .215, .520), V(.980, .925, .775), V(.030, .200, .155)] }; uni.uPw = { value: V(1.1, 1.2, .8) };
  }
  size() {
    const { w, h } = this.stage, key = w + 'x' + h; if (key === this.key) return; this.key = key; this.rt?.dispose(); this.blk?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    const sc = h / 1080, b = Math.max(8, Math.round(32 * sc)); this.b = b; this.gx = Math.ceil(w / b); this.gy = Math.ceil(h / b); this.blk = new THREE.WebGLRenderTarget(this.gx * 2, this.gy, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    for (const u of [this.u, this.pBlock.uniforms]) { u.uRes.value.set(w, h); u.uGrid.value.set(this.gx, this.gy); u.uB.value = b; } this.u.uSc.value = sc;
  }
  /** 输出的底稿：开场构图的四个字与芯片轮廓，按开场镜头投影到屏幕上 */
  mask(proj, title, W, H) {
    const w = 2048, h = Math.round(2048 * H / W); const c = this.cv ||= document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: false }); g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const P = (x, y, z) => { const p = proj(x, y, z); return [p.x / W * w, p.y / H * h]; }; const { gw, gd, y, list, quads } = title;
    for (const [ch, x0, z0] of list) { const a = P(x0, y, z0), b = P(x0 + gw, y, z0), d = P(x0, y, z0 + gd); g.setTransform((b[0] - a[0]) / 100, (b[1] - a[1]) / 100, (d[0] - a[0]) / 100, (d[1] - a[1]) / 100, a[0], a[1]); drawGlyph(g, ch, 0, 0, 100, { solid: true }); }
    g.setTransform(1, 0, 0, 1, 0, 0); for (const [x0, z0, x1, z1, yy, v] of quads) { g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].forEach(([x, z], i) => { const p = P(x, yy, z); i ? g.lineTo(...p) : g.moveTo(...p); }); g.fill(); }
    if (!this.mt) { this.mt = new THREE.CanvasTexture(c); this.mt.generateMipmaps = true; this.mt.minFilter = THREE.LinearMipmapLinearFilter; this.mt.colorSpace = THREE.NoColorSpace; } else { this.mt.dispose(); this.mt.needsUpdate = true; } return this.mt;
  }
  render(target = null) {
    const s = this.stage; if (this.u.uX.value[4] < 1.1) { this.pBlock.uniforms.tPic.value = this.rt.texture; s.blit(this.pBlock, this.blk); } const u = this.u; u.tPic.value = this.rt.texture; u.tBlk.value = this.blk.texture; u.tMask.value = this.mt || s.black; s.blit(u.uL3.value < 1 ? this.pEng : this.pStr, target);
  }
}
