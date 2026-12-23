/**
 * 挥空的「NO」（终段共用：L9 左上→右上下摆弧；L18 左下→右上上扬弧、带猩红边刃；也可用于任何「大字当刀挥」）。
 *   import { swing, swingAt } from '../kit/swing.js';
 *   const o = { times:[tN,tO], t0:重拍, touch:[心尖x,心尖y], c:[弧心x,弧心y], a0, a1, … };
 *   const s = swingAt(t, o);          // 只算不画：先拿它去带动场景里的灯、压暗、门缝、镜头
 *   swing(g, o);                      // 画：残影 → 弧刃光 → 立体字 → 擦过点微光 → 出字方框；返回同一份 s
 *
 * 角度：画面角，弧度，0=正右、+π/2=正下、π=正左（y 向下，顺时针为正）。
 *   L9 实用  { c:[960,-470], touch:[960,246], a0:2.155, a1:.975, size:390, gap:15 }  弧心在上，像钟摆，从左上荡过最低点到右上，起止都整字在画内
 *   L18 参考 { c:[650,-160], touch:[960,725], a0:1.86, a1:.34, size:400, edge:'#ff2a3c', rim:'#e3122a' }   左下起刀，擦过心尖后一路上扬到右上
 * 半径不用给：刃线永远落在 touch 外侧 gap 像素处（弧心→touch 的距离 + gap），字挂在刃线外侧，所以一定「差一线」没碰到。side:-1 则字与刃在弧线内侧（弧心在下方的拱形弧）。
 * 时间轴：times 逐字方框出字 → [t0-wind,t0] 反向一蓄 → t0 起刀，d1 秒冲到擦过点 → 微顿 hold 秒 → d2 秒甩到 a1 收势 → 之后极慢余漂，刀光在 fade 秒内淡尽。
 *   { back:.07 反蓄角, wind:.07, d1:.10, hold:.055, d2:.24, fade:.45 }
 * 字：{ text:'NO', size:430, sx:.92, track:-.03, depth:.24 厚(em), lean:1 字随弧切线倾斜的比例, exp:1 明度, a:1, dimTo:1 收势后字压到的明度 }
 * 刃光：{ w:250 最宽处(px), core:'#ffffff' 刃芯, body:'#a9c4cf' 刃面, edge:'#cfeaf2' 刃线外的边光, rim:null 给颜色=带色刃（刃面外缘压一道细线，字的侧壁也被照成红）, gain:1 }
 * 残影：{ ghosts:7, ghostA:.55, ghostC:'#8fa5b0' }    微光：{ glint:1, mark:true 擦过后留一枚极细的间隙标注（差一线） }
 * 每帧一次调用约 1 ms；同一时刻只放一个 swing（立体字场景是共用的）。t < times[0]-.07 时什么都不画，可放心整镜常驻。
 * 返回 s = { th 当前角, x,y 字心, rot, k 0..1 挥动进度, v 角速度比 0..1, touch 擦过冲量 1→0, hold 是否在微顿, done 是否已收势, glow 刃光强度, edgeR, tT 擦过时刻, tEnd 收势时刻, head:[x,y] 刃尖 }
 */
import { THREE, hex } from '../core/gfx.js';
import { clamp, lerp, inv, E, kick, h2, TAU } from '../core/time.js';
import { frame, glyph, mono } from '../core/type.js';
import { glyphGeo, glyphW } from './glyph3d.js';
import { env } from './mat.js';

const DEF = { text: 'NO', size: 430, sx: .92, track: -.03, depth: .24, lean: 1, exp: 1, a: 1, dimTo: 1, back: .07, wind: .07, d1: .10, hold: .055, d2: .24, fade: .45, gap: 18, side: 1, w: 250, core: '#ffffff', body: '#a9c4cf', edge: '#cfeaf2', rim: null, gain: 1, ghosts: 7, ghostA: .55, ghostC: '#8fa5b0', glint: 1, mark: true, box: true, boxColor: '#f4f8fa' };
const CAP = .352, PZ = 2600, col = c => typeof c === 'string' ? hex(c) : c;
const near = (a, b) => { while (a - b > Math.PI) a -= TAU; while (a - b < -Math.PI) a += TAU; return a; };
const widths = o => { const ch = [...o.text], w = ch.map(c => glyphW(c) * o.sx), tot = w.reduce((x, y) => x + y, 0) + o.track * (ch.length - 1); let p = -tot / 2; return { tot, x: w.map(v => { const q = p + v / 2; p += v + o.track; return q; }), w }; };

/** 只算姿态 */
export function swingAt(t, q) {
  const o = { ...DEF, ...q }, [cx, cy] = o.c, tt = o.touch, dT = Math.hypot(tt[0] - cx, tt[1] - cy), aT = near(Math.atan2(tt[1] - cy, tt[0] - cx), (o.a0 + o.a1) / 2), sg = Math.sign(o.a1 - o.a0) || 1, er = dT + o.gap * o.side, rw = er + o.side * (CAP * o.size + 5);
  const t1 = o.t0 + o.d1, t2 = t1 + o.hold, t3 = t2 + o.d2, as = o.a0 - sg * o.back, cr = sg * .03;
  const ang = t => t < o.t0 - o.wind ? o.a0 : t < o.t0 ? lerp(o.a0, as, E.sine(inv(o.t0 - o.wind, o.t0, t))) : t < t1 ? lerp(as, aT - cr / 2, E.inQuad(inv(o.t0, t1, t))) : t < t2 ? aT - cr / 2 + cr * inv(t1, t2, t) : lerp(aT + cr / 2, o.a1, E.outExpo(inv(t2, t3, t))) + (t > t3 ? sg * .012 * (1 - Math.exp(-(t - t3) * 1.6)) : 0);
  const th = ang(t), dv = Math.abs(th - ang(t - 1 / 120)) * 120, vmax = 2 * Math.abs(aT - as) / o.d1, half = widths(o).tot * o.size / 2 / rw;
  const live = t >= o.t0 && t < t3 + o.fade, glow = !live ? 0 : (t < t3 ? E.outQuad(inv(o.t0, o.t0 + .05, t)) : Math.pow(1 - inv(t3, t3 + o.fade, t), 1.7));
  return { o, th, ang, as, aT, sg, er, rw, half, x: cx + Math.cos(th) * rw, y: cy + Math.sin(th) * rw, rot: (th - Math.PI / 2 * o.side) * o.lean, k: inv(as, o.a1, th), v: clamp(dv / vmax), touch: kick(t, t1, .3, 2), hold: t >= t1 && t < t2, done: t >= t3, glow, edgeR: er, tT: t1, tEnd: t3, head: [cx + Math.cos(th + sg * half) * er, cy + Math.sin(th + sg * half) * er] };
}

// ---- 立体字：冷白实心正面 + 刷亮的钢侧壁 ----
let K = null;
function stage(g) {
  if (K) return K; const S = new THREE.Scene(); S.environment = env(g, 'studio'); const G = new THREE.Group(); S.add(G);
  const face = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .46, metalness: 0, envMapIntensity: .55, emissive: 0xdfeaf0, emissiveIntensity: .20 }), side = new THREE.MeshStandardMaterial({ color: 0x8c9ba4, roughness: .38, metalness: .55, envMapIntensity: 1.15 });
  face.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vOb=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOb; float hh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float vv(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}').replace('#include <color_fragment>', '#include <color_fragment>\n float br=vv(vec2(vOb.x*3.,vOb.y*260.))*.6+vv(vec2(vOb.x*9.,vOb.y*620.))*.4; diffuseColor.rgb*=.90+.10*br; diffuseColor.rgb*=mix(.80,1.06,smoothstep(-.42,.40,vOb.y+vOb.x*.25));'); };
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.color.setRGB(.93, .98, 1); key.position.set(-.5, .75, 1); const lo = new THREE.DirectionalLight(0xffffff, 1.2); lo.position.set(.3, -1, .25); S.add(key, lo, key.target, lo.target);
  const cam = new THREE.PerspectiveCamera(2 * Math.atan(540 / PZ) * 180 / Math.PI, 16 / 9, 60, 6000); cam.position.set(0, 0, PZ); cam.updateMatrixWorld(true); return K = { S, G, face, side, key, lo, cam, pool: new Map() };
}
const mesh = (k, c, i, o) => { const id = c + i + '|' + o.depth; let m = k.pool.get(id); if (!m) { m = new THREE.Mesh(glyphGeo(c, { depth: o.depth, bevel: .010, seg: 26 }), [k.face, k.side]); m.frustumCulled = false; k.pool.set(id, m); k.G.add(m); } return m; };

const ARC = `uniform vec4 uA,uB,uC; uniform vec3 uCo,uBo,uEd,uRi; void main(){
 vec2 q=P-uA.xy; float R=length(q),mid=(uB.x+uB.y)*.5,th=atan(q.y,q.x); th=mid+mod(th-mid+PI,TAU)-PI; float span=uB.y-uB.x; float u=(th-uB.x)/span; float L=abs(span)*uA.z; float s=(R-uA.z)*uA.w;
 float c=sat(u); float over=max(u-1.,0.)*L, under=max(-u,0.)*L; float pr=pow(c,1.25)*(1.-.35*S(.90,1.,c)); float w=max(uB.z*pr,.01);
 float st=vn(vec2(R*.085+uC.x,c*3.+uC.x))*.6+vn(vec2(R*.34+uC.x*3.,c*7.))*.4; float st2=pow(vn(vec2(R*.62+uC.x,c*2.2+7.)),3.);
 float x=max(s,0.)/w; float in_=S(-1.1,.7,s); float body=in_*exp(-x*2.1)*S(1.05,.55,x)*mix(.40,1.25,st)*pow(c,.8); float veil=in_*S(1.,.0,x)*.16*pow(c,1.5)*(.6+.8*st);
 float lineW=1.3+2.6*pr; float ln=exp(-pow(s/lineW,2.)*1.4)*pow(c,.45); float hot=in_*exp(-max(s,0.)/(5.+14.*pr))*pow(c,1.2);
 float hal=exp(-max(-s,0.)/(9.+30.*pr))*step(s,0.)*.55*pow(c,1.1)+exp(-abs(s)/(60.+90.*pr))*.13*c; float rim=exp(-pow((s-w*.96)/1.5,2.))*pow(c,1.6)*.8*step(.02,pr); float sp=in_*st2*exp(-x*1.4)*S(1.,.7,x)*1.3*c;
 float tip=exp(-over/16.)*exp(-under/30.), tipH=exp(-over/130.)*exp(-under/160.); vec3 col=(uBo*(body*.95+veil+sp*.8)+uCo*(ln*1.9+hot*.95)+uRi*rim)*tip+(uEd*1.2+uRi*.5*uC.z)*hal*tipH;
 col*=uC.y; o=vec4(col,sat((body*.7+hot*.8+ln)*tip*uC.y*.75)); }`;
const SMEAR = `uniform sampler2D tW; uniform vec4 uA,uH0,uH1,uS; uniform vec3 uC;
float an(float f){f=clamp(f,0.,1.)*7.; int i=int(min(floor(f),6.)); float k=f-float(i); float a=i<4?uH0[i]:uH1[i-4],b=i<3?uH0[i+1]:uH1[i-3]; return mix(a,b,k);}
float hit(float a,float lod){vec2 d=P-uA.xy-vec2(cos(a),sin(a))*uA.z; float r=(a-PI*.5*uA.w)*uS.z,c=cos(r),s=sin(r); vec2 u=vec2(d.x*c+d.y*s,d.y*c-d.x*s)/uS.xy+.5; return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:textureLod(tW,u,lod).a*S(4.,26.,abs(a-uH0.x)*uA.z);}
void main(){vec2 q=P-uA.xy; if(abs(length(q)-uA.z)>uS.y*.9+uS.x*.3)discard; float j=h21(P+uT),s=0.,w=0.; for(int i=0;i<24;i++){float f=(float(i)+j)/24.,g=pow(1.-f,1.4); s+=hit(an(f),1.)*g; w+=g;} s=s/w*1.75; s=max(s,hit(an(.24),1.4)*.60); s=max(s,hit(an(.52),2.2)*.36); s=max(s,hit(an(.9),3.)*.18); s=sat(s)*uS.w; o=vec4(uC*s*1.15,s);}`;
const GLINT = `uniform vec4 uP; uniform vec3 uC; void main(){vec2 d=P-uP.xy; float r=length(d); float k=uP.z; float c=exp(-r*r/(5.+26.*k))*1.8; float h=exp(-abs(d.y)/1.15)*exp(-abs(d.x)/(34.+150.*k))+exp(-abs(d.x)/1.05)*exp(-abs(d.y)/(12.+44.*k))*.8; float a=exp(-r/22.)*.30+exp(-r/90.)*.10; o=vec4(uC*(c+h*1.1+a)*k*uP.w,1.);}`;

export function swing(g, q) {
  const t = g.t, s = swingAt(t, q), o = s.o, k = stage(g), W0 = widths(o), ch = [...o.text], T = Array.isArray(o.times) ? o.times : ch.map(() => o.times ?? o.t0 - .2), on = ch.map((_, i) => t >= T[i]); if (o.a <= 0) return s;
  // 残影：同一枚字沿弧往回拖——连续拖影 + 三枚叠印，越旧越淡
  if (o.ghosts > 0 && t > o.t0 && t < s.tEnd + .1) {
    const em = 512, tw = Math.ceil(em * (W0.tot + .3)), th = em, tex = g.still(`swing:${o.text}:${o.sx}:${o.track}`, tw, th, c => { c.fillStyle = '#fff'; ch.forEach((l, i) => { c.save(); c.translate(tw / 2 + W0.x[i] * em, th / 2); glyph(c, l, em, { weight: 900, sx: o.sx }); c.restore(); }); }), sc = o.size / em, H = Array.from({ length: 8 }, (_, i) => s.ang(t - i / 7 * .017 * o.ghosts));
    if (Math.abs(H[7] - s.th) * s.rw > 5) g.gen(SMEAR, { tW: tex, uA: [o.c[0], o.c[1], s.rw, o.side], uH0: H.slice(0, 4), uH1: H.slice(4), uS: [tw * sc, th * sc, o.lean, o.a * o.ghostA], uC: col(o.ghostC) }, 'over', 'kit.swing.smear');
  }
  // 弧刃光：刃线（贴着擦过点那一侧）锐利，刃面往外一丝丝散开；收势后尾巴追上来
  if (s.glow > 0) {
    const head = s.th + s.sg * s.half * 1.02, tail = lerp(s.as - s.sg * s.half * .4, head - s.sg * s.half * .7, E.ioCubic(inv(s.tT + o.hold, s.tEnd + o.fade * .85, t)));
    g.gen(ARC, { uA: [o.c[0], o.c[1], s.er, o.side], uB: [tail, head, o.w, 0], uC: [h2(o.t0, 3) * 40, s.glow * o.gain * o.a, o.rim ? 1 : 0, 0], uCo: col(o.core), uBo: col(o.body), uEd: col(o.edge), uRi: o.rim ? col(o.rim) : [0, 0, 0] }, 'over', 'kit.swing.arc');
  }
  // 立体字
  for (const m of k.pool.values()) m.visible = false; let any = false; ch.forEach((c, i) => { const m = mesh(k, c, i, o), dt = t - T[i]; m.visible = dt >= (o.box ? .05 : 0); any ||= m.visible; const p = 1 + .10 * (1 - E.outExpo(clamp(dt / .16))); m.position.set(W0.x[i], 0, 0); m.scale.set(o.sx * p, p, p); });
  if (any) {
    const dimk = lerp(1, o.dimTo, inv(s.tEnd, s.tEnd + .5, t)), pit = .10 + .34 * s.v, yaw = lerp(-.20, .24, clamp(s.k)); k.G.scale.setScalar(o.size); k.G.position.set(s.x - 960, 540 - s.y, 0); k.G.rotation.set(0, 0, 0); k.G.rotateZ(-s.rot); k.G.rotateX(pit * o.side); k.G.rotateY(yaw);
    const rc = o.rim ? [.95, .035, .07] : [.80, .91, .97]; k.lo.color.setRGB(rc[0], rc[1], rc[2], THREE.LinearSRGBColorSpace); if (o.rim) k.side.color.setRGB(.25, .055, .065, THREE.LinearSRGBColorSpace); else k.side.color.setRGB(.27, .33, .37, THREE.LinearSRGBColorSpace); k.side.envMapIntensity = o.rim ? .7 : 1.15; k.lo.intensity = .4 + (o.rim ? 3.4 : 2.6) * s.glow; k.lo.position.set(Math.sin(s.rot) * o.side, Math.cos(s.rot) * o.side, -.12); k.face.emissiveIntensity = .20 + .5 * s.touch;
    g.scene3d(k.S, k.cam, { bloom: false, exp: 1.12 * o.exp * dimk, con: 1.04, a: o.a });
  }
  // 出字细方框
  if (o.box) g.ink(c => { c.translate(s.x, s.y); c.rotate(s.rot); c.strokeStyle = c.fillStyle = o.boxColor; ch.forEach((l, i) => { const dt = t - T[i]; if (dt < -.07 || dt > .34) return; const w = W0.w[i] * o.size * 1.04, h = o.size * .92, z = dt < 0 ? 1.42 - .42 * E.outCubic(1 + dt / .07) : 1, q2 = clamp(dt / .34); c.save(); c.translate(W0.x[i] * o.size, -o.size * .0); if (dt >= 0 && dt < .05) { c.fillRect(-w / 2, -h / 2, w, h); c.globalCompositeOperation = 'destination-out'; glyph(c, l, o.size, { weight: 900, sx: o.sx }); c.globalCompositeOperation = 'source-over'; } c.globalAlpha = o.a * (dt < 0 ? 1 + dt / .07 : 1 - q2 * q2); frame(c, 0, 0, w * z, h * z, dt < .05 ? 0 : E.outCubic(q2), 2.5); c.restore(); }); }, { gain: 1.1 });
  // 擦过点：一点没碰到的微光 + 差一线的间隙标注
  const gd = t - s.tT; if (o.glint > 0 && gd >= 0 && gd < .5) g.gen(GLINT, { uP: [o.touch[0], o.touch[1], Math.pow(1 - gd / .5, 1.8), 1.5 * o.glint * o.a], uC: col('#e8f6fa') }, 'add', 'kit.swing.glint');
  if (o.mark && gd > .10) gapMark(g, s, clamp((gd - .10) / .16), o.a * (1 - inv(1.5, 2.1, gd)));
  return s;
}
/** 间隙标注：心尖切线与刃线两道发丝线，中间一枚极小箭头与读数 */
function gapMark(g, s, k, a) {
  if (a <= 0) return; const o = s.o, [x, y] = o.touch, u = [Math.cos(s.aT) * o.side, Math.sin(s.aT) * o.side], v = [-u[1], u[0]], L = 92 * E.outExpo(k), c1 = '#a9b5bc';
  g.ink(c => { c.globalAlpha = a * .9; c.strokeStyle = c1; c.lineWidth = 1; const P = (n, w) => [x + u[0] * n + v[0] * w, y + u[1] * n + v[1] * w]; const ln = (p, r) => { c.beginPath(); c.moveTo(...p); c.lineTo(...r); c.stroke(); }; const sd = v[0] < 0 ? 1 : -1; for (const n of [0, o.gap]) ln(P(n, sd * -14), P(n, sd * -(14 + L))); const w0 = -sd * (14 + L * .72); ln(P(-26 * k, w0), P(0, w0)); ln(P(o.gap, w0), P(o.gap + 26 * k, w0)); for (const [n, d] of [[0, -1], [o.gap, 1]]) { c.beginPath(); c.moveTo(...P(n, w0)); c.lineTo(...P(n + d * 7, w0 - 2.6)); c.lineTo(...P(n + d * 7, w0 + 2.6)); c.closePath(); c.fillStyle = c1; c.fill(); } if (k > .5) { const p = P(o.gap / 2, -sd * (14 + L + 10)); mono(c, '0.3 mm', p[0], p[1] + 6, { size: 17, color: '#d5dde1', align: v[0] * -sd > 0 ? 'l' : 'r' }); } });
}
