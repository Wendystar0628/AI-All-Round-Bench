// 段 D 第一副歌（45.86–65.06）：破框 → 捧心 → 敲裂 → 横眼光缝 → 意象剧场 → 俯拍伸手 → nanana 深渊 → 未完成宣言 → 二轮深渊 → 挥空 → 绽开。
import { C, THREE } from '../core/gfx.js';
import { getArt } from '../core/assets.js';
import { tw, go, kf, kick, kicks, stairs, step, idx, ring, smooth, inv, clamp, lerp, h2, n1, rng, TAU, E } from '../core/time.js';
import { lyric, mono, layout, glyph, frame, font, SERIF } from '../core/type.js';
import { line } from '../core/lyrics.js';
import { slash, ripple } from '../kit/fx.js';
import { sparks } from '../kit/sparks.js';
import { crackNet } from '../kit/shards.js';
import * as ui from '../kit/ui.js';
import { blackShards, breakLight } from '../kit/breakout.js';
import { topdown, heightRuler, asks } from '../kit/topdown.js';
import { theater, dolly, strings, cone, LINES, FOOT } from '../kit/theater.js';
import { heart, crystals, petalK, pose, heartAt, HEART, HEART11 } from '../kit/crystal.js';

const T1 = line('d1').times, T2 = line('d2').times, T3 = line('d3').times, T4 = line('d4').times, T8 = line('d8').times;
const PZ = 1800; // 像素对位的透视镜头：z=0 平面 1 单位 = 1 像素
const SPR = new Map();
/** 字形贴图：每帧都在换透视的字先烘成位图再贴，免去逐帧重新栅格化。col 为颜色或上→下的渐变 [[位置,颜色]…]；base=烘焙字号 */
function gspr(c, ch, size, { col = '#f6fafc', weight = 900, sx = 1, base = 160 } = {}) {
  const k = ch + weight + '|' + sx + '|' + base + '|' + col; let s = SPR.get(k);
  if (!s) { const n = Math.ceil(base * 1.24), x = (s = document.createElement('canvas')).getContext('2d'); s.width = s.height = n; x.translate(n / 2, n / 2); if (Array.isArray(col)) { const G = x.createLinearGradient(0, -base / 2, 0, base / 2); for (const [p, q] of col) G.addColorStop(p, q); x.fillStyle = G; } else x.fillStyle = col; glyph(x, ch, base, { weight, sx }); SPR.set(k, s); }
  const w = size / base * s.width; c.drawImage(s, -w / 2, -w / 2, w, w);
}
/** lyric 的省力版：框动画走完、已落定的字改用位图贴（镜头一直变焦、字号每帧都变时用） */
function lyricS(c, t, o, base) {
  const ST = (o.life ?? .34) + .06, P = q => o.per?.(q, q.dt, t) || {};
  for (const q of lyric(c, t, { ...o, per: (q, dt) => dt > ST ? { skip: 1 } : P(q) })) if (q.dt > ST) { const p = P(q); c.save(); c.translate(q.x + (p.dx || 0), q.y + (p.dy || 0)); c.rotate(p.rot || 0); c.globalAlpha *= o.a ?? 1; gspr(c, q.c, o.size * q.k, { col: p.color || o.color, weight: o.weight, sx: o.sx, base }); c.restore(); }
}
/** 镜震：同时微微推近再松开，震动时不露画幅边 */
const jolt = (g, hits, seed = 1) => { g.shake(hits, seed); let e = 0; for (const [a, p, d = .28] of hits) { const q = g.t - a; if (q >= 0 && q < d) e = Math.max(e, p * Math.pow(1 - q / d, 2)); } g.post.zoom *= 1 + e / 560; };
/** 灭点钉在 (hx,hy)、向画里推 dz 的像素对位镜头 */
function pixelCam(hx, hy, dz = 0) { const c = new THREE.PerspectiveCamera(2 * Math.atan(540 / PZ) * 180 / Math.PI, 16 / 9, 30, 90000); c.position.set(hx - 960, 540 - hy, PZ - dz); c.updateMatrixWorld(true); const m = c.projectionMatrix; m.elements[8] = -(hx - 960) / 960; m.elements[9] = (hy - 540) / 540; c.projectionMatrixInverse.copy(m).invert(); return c; }
/** 心里炸开的一下粉白：近核一团、向外一圈细光芒（D10 心裂、D11 绽开共用）。wide 光团与光芒的外扩倍率 */
const heartBurst = (g, x, y, k, wide = 1) => { if (k > .01) g.gen('uniform vec4 uH; void main(){ vec2 d=P-uH.xy; float r=length(d); vec2 e=d/max(r,1.); r/=uH.w; float ry=pow(vn(e*15.+3.)*vn(e*43.),2.)*4.4; o=vec4(vec3(1.,.72,.78)*(exp(-r*r/17000.)*.38+exp(-r/190.)*.25+ry*exp(-r/330.)*S(60.,210.,r)*.72)*uH.z,0.); }', { uH: [x, y, k, wide] }, 'add', 'd.heartburst'); };
/** 重拍强光：从光源处炸开、随距离衰减，同时顶高整幅曝光——亮处烧白，暗处仍是黑的（暗底上平涂白闪会泛灰）。
 *  at 光源 [x,y]；line=[nx,ny,d] 改为沿直线发光；r 照到多远；ex 曝光抬升；white 首帧先给一记近白。放在 post 赋值之后调用 */
function flare(g, t0, k, dur, { at = [960, 540], line, c = [.78, .92, 1], r = 760, ex = .8, white = 0 } = {}) {
  const q = g.t - t0; if (q < 0 || q >= dur) return; const e = Math.pow(1 - q / dur, 2); g.post.exp *= 1 + ex * e; if (white && q < 1 / 60) g.post.flash = [.965, .985, 1, white];
  g.gen('uniform vec4 uH,uL; uniform vec3 uC; void main(){ float r=uL.w>.5?abs(dot(P,uL.xy)-uL.z):length((P-uH.xy)*vec2(1.,1.1)); float w=uH.w; float v=uH.z*(exp(-r/w)*.62+exp(-r*r/(w*w*.14))*.95); o=vec4(mix(uC,vec3(1.),S(.5,1.25,v))*v,0.); }', { uH: [...at, k * e, r * (.35 + .65 * e)], uL: line ? [...line, 1] : [0, 0, 0, 0], uC: c }, 'add', 'd.flare');
}

// ============ D1 破框：掌中粉心 ============
const HX = 960, HY = 640, S22 = .705;
/** 三维碎镜：镜面里映着她的一角，朝心一面反粉光。一次建好，位移/翻滚全在顶点着色器里算 */
function mirrorSet(g) {
  if (g._dMir) return g._dMir; const R = rng(4586), mk = defs => {
    const P = [], Nn = [], Cc = [], Rr = [], Ed = [], Lc = [];
    for (const d of defs) {
      const n = 4 + Math.floor(R() * 3), pts = [], asp = .42 + R() * .5, a0 = R() * TAU, th = 3 + d.s * .022; for (let i = 0; i < n; i++) { const a = a0 + (i + (R() - .5) * .62) / n * TAU, r = d.s * (.62 + R() * .5); pts.push([Math.cos(a) * r * (R() < .3 ? .72 : 1), Math.sin(a) * r * asp * 1.35]); }
      const rn = [R(), R(), R(), R()], put = (x, y, z, nx, ny, nz, e, k) => { P.push(x, y, z); Nn.push(nx, ny, nz); Cc.push(d.x, d.y, d.z); Rr.push(...rn); Ed.push(e, k); Lc.push(x, y); };
      for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, ap = Math.abs(a[0] * nx + a[1] * ny);
        put(0, 0, th, 0, 0, 1, ap, 0); put(a[0], a[1], th, 0, 0, 1, 0, 0); put(b[0], b[1], th, 0, 0, 1, 0, 0); put(0, 0, -th, 0, 0, -1, ap, 0); put(b[0], b[1], -th, 0, 0, -1, 0, 0); put(a[0], a[1], -th, 0, 0, -1, 0, 0);
        for (const [q, z] of [[a, th], [a, -th], [b, -th], [a, th], [b, -th], [b, th]]) put(q[0], q[1], z, nx, ny, 0, 0, 1); }
    }
    const G = new THREE.BufferGeometry(), F = (n, a, k) => G.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), k)); F('position', P, 3); F('normal', Nn, 3); F('aC', Cc, 3); F('aR', Rr, 4); F('aE', Ed, 2); F('aL', Lc, 2); return G;
  };
  const back = [], front = [], far = [];
  for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) back.push({ x: s * (430 + 520 * Math.pow((i + .5) / 9, .8) + R() * 60), y: (R() - .5) * 900 - 60, z: -760 + R() * 640, s: 54 + R() * R() * 190 }); for (let i = 0; i < 4; i++) front.push({ x: s * (520 + R() * 300), y: (R() - .5) * 760 - 40, z: 60 + R() * 260, s: 30 + R() * 58 }); }
  for (let i = 0; i < 90; i++) { const a = R() * TAU, r = 760 + R() * 2300; far.push({ x: Math.cos(a) * r * 1.35, y: Math.sin(a) * r * .8, z: -1500 - R() * 3600, s: 14 + R() * R() * 70 }); }
  const big = [{ x: -446, y: 196, z: 780, s: 176 }, { x: 440, y: -252, z: 760, s: 184 }], sw = [], Q = rng(777); for (let i = 0; i < 56; i++) { const z = 60 + Q() * 820, s = 28 + Q() * Q() * 165, r = s * 1800 / (1650 - z); sw.push({ x: (i % 2 ? -1 : 1) * ((i % 2 ? 372 : 330) + r * .95 + Q() * 400), y: .10 + .96 * (i + Q() * .9) / 56, z, s }); }
  const U = { tA: { value: null }, uH: { value: new THREE.Vector3(0, 540 - HY, 60) }, uDt: { value: 0 }, uTm: { value: 0 }, uHb: { value: 1 }, uFly: { value: 0 }, uS: { value: 0 }, uCam: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U, vertexShader: `attribute vec3 aC; attribute vec4 aR; attribute vec2 aE,aL; uniform vec3 uH; uniform float uDt,uTm,uFly; varying vec3 vN,vW,vS; varying vec2 vE,vL; varying float vZ;
    mat3 rA(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k);}
    void main(){ vec3 c=aC; vec2 d=c.xy-uH.xy; float r=length(d); float q=max(0.,uDt-r/5200.); float p=1.-exp(-q*7.5); float st=.52+.48*p; if(c.z<-1200.)st=mix(st,1.,.7); bool bg=c.z>400.; if(bg)st=1.+.10*exp(-uDt*5.); c.xy=uH.xy+d*(st+.035*uDt); c.z+=(1.-p)*420.*step(-1200.,c.z)*(bg?0.:1.)+uDt*26.;
     vec3 ax=normalize(vec3(aR.x-.5,aR.y-.5,(aR.z-.5)*.7)+.001); float an=(aR.w-.5)*1.5+(1.-exp(-q*4.))*(aR.x-.5)*3.4+uTm*(aR.y-.5)*.55; mat3 M=rA(ax,an);
     float fl=uFly*(aC.z>400.?1.2:aC.z>0.?1.:aC.z>-1200.?.13:.02); c+=(aC.x>0.&&aC.z>0.?vec3(-1250.,-2050.,260.):vec3(-2100.,-1250.,260.))*fl; vec3 w=M*position+c; vN=M*normal; vW=w; vS=M*vec3(normalize(aL+.01),0.); vE=aE; vL=aL; vZ=aC.z; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `uniform sampler2D tA; uniform vec3 uH,uCam; uniform float uHb; varying vec3 vN,vW,vS; varying vec2 vE,vL; varying float vZ; float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){ vec3 n=normalize(vN),v=normalize(uCam-vW); if(dot(n,v)<0.)n=-n; vec3 tH=uH-vW; float dh=length(tH); vec3 L=tH/dh; vec3 r=reflect(-v,n); float at=1./(1.+dh*dh/(560.*560.));
     vec2 uv=(vec2(770.,820.)+vec2(-vL.x,-vL.y)*1.25+n.xy*vec2(-760.,620.))/vec2(1536.,1768.); vec4 t=texture2D(tA,uv,.6); vec3 im=pow(max(t.rgb,0.),vec3(2.2))*step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.);
     float g=smoothstep(-.35,.95,r.y+.35*r.x); float st=vn(vec2(dot(vL,vec2(.8,.6))*.9,dot(vL,vec2(-.6,.8))*.016)); vec3 cold=mix(vec3(.0035,.005,.0065),vec3(.085,.115,.135),g*g)*(.62+.7*st);
     vec3 pk=vec3(1.,.235,.31); float sp=pow(max(dot(r,L),0.),6.); vec3 c=cold+im*vec3(.55,.62,.68)*(.42+.5*at)+pk*(sp*.95+max(dot(n,L),0.)*.20)*at*uHb*1.7*mix(.10,1.15,smoothstep(-.75,.95,dot(vS.xy,L.xy)))*(.55+.9*st);
     float e=1.-smoothstep(0.,1.6,vE.x); if(vE.y<.5){ float sd=dot(normalize(vS.xy+1e-4),L.xy); c+=mix(vec3(.30,.40,.46)*.8,pk*2.6*at*uHb,smoothstep(-.1,.75,sd))*e*(.35+.65*smoothstep(-.6,.4,sd)); } else c=mix(vec3(.05,.07,.085)*(.5+g),pk*(1.6*at)*uHb,smoothstep(.0,.8,dot(n,L)));
     if(vZ<-1200.)c*=.55; if(vZ>.2&&vZ<.8)c=c*2.7+vec3(.014,.019,.022); gl_FragColor=vec4(c,1.); }` });
  // 尾段加速斜掠的碎镜：aC=(离对角线的横距 px, 经过画心的时刻, 深度)，两条航道夹着她，不压脸、心和字
  const mat2 = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U, fragmentShader: mat.fragmentShader, vertexShader: mat.vertexShader.replace('uniform float uDt', 'uniform vec3 uCam; uniform float uS; uniform float uDt').replace(/void main\(\)\{[\s\S]*$/, `void main(){ float al=(uS-aC.y)*5200.,k=(uCam.z-aC.z)/${PZ}.; vec2 q=vec2(960.,540.)+vec2(-.857,.514)*al+vec2(.514,.857)*aC.x; vec3 c=vec3((q.x-${HX}.)*k+uCam.x,uCam.y-(q.y-${HY}.)*k,aC.z);
     vec3 ax=normalize(vec3(aR.x-.5,aR.y-.5,(aR.z-.5)*.7)+.001); mat3 M=rA(ax,(aR.w-.5)*2.+uS*(aR.x-.5)*7.); vec3 w=M*position+c; vN=M*normal; vW=w; vS=M*vec3(normalize(aL+.01),0.); vE=aE; vL=aL; vZ=.5; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`) });
  const S = [[mk([...back, ...far]), mat], [mk([...front, ...big]), mat], [mk(sw), mat2]].map(([q, mt]) => { const s = new THREE.Scene(), m = new THREE.Mesh(q, mt); m.frustumCulled = false; s.add(m); return s; }); return g._dMir = { S, U };
}
/** 绕心的三维字环：half -1 后半圈、1 前半圈 */
function loveRing(c, t, half, dz, o) {
  const ch = line('d1').chars.slice(0, 7), N = 28, R = 478, tilt = .262, roll = -.075, ct = Math.cos(tilt), st = Math.sin(tilt), cr = Math.cos(roll), sr = Math.sin(roll), F = PZ - dz, sz = 102, fd = o.a ?? 1;
  const map = (x, y, z) => { const y1 = y * ct - z * st, z1 = y * st + z * ct; return [x * cr - y1 * sr, x * sr + y1 * cr, z1]; }, pj = p => { const s = PZ / (F - p[2]); return [HX + p[0] * s, HY + 26 * s - p[1] * s, s]; };
  c.save(); c.globalAlpha = fd; const A0 = a => { c.globalAlpha = a * fd; };
  // 轨道细线与刻度
  c.lineWidth = 1; c.strokeStyle = half > 0 ? 'rgba(214,226,232,.42)' : 'rgba(255,150,168,.26)'; for (const [rr, dy] of [[R + 2, -70], [R + 2, 70]]) { c.beginPath(); let on = false; for (let i = 0; i <= 120; i++) { const a = i / 120 * TAU; if (Math.cos(a) * half < 0) { on = false; continue; } const p = pj(map(Math.sin(a) * rr, dy, Math.cos(a) * rr)); on ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); on = true; } c.stroke(); }
  c.beginPath(); for (let i = 0; i < 180; i++) { const a = i / 180 * TAU + o.ang * .5; if (Math.cos(a) * half < 0) continue; const L = i % 5 ? 7 : 16, p = pj(map(Math.sin(a) * R, -70, Math.cos(a) * R)), q = pj(map(Math.sin(a) * R, -70 - L, Math.cos(a) * R)); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); } c.stroke();
  for (let i = 0; i < N; i++) {
    const j = i % 7, dt = t - T1[j] - Math.abs(Math.floor(i / 7) - 1) * .03; let a = (i - 10) / N * TAU + o.ang; a = ((a + Math.PI) % TAU + TAU) % TAU - Math.PI; a += Math.sign(a || 1) * o.gap * Math.exp(-Math.abs(a) * 1.35); const ca = Math.cos(a), sa = Math.sin(a); if (ca * half <= 0) continue;
    const p = map(R * sa, 0, R * ca), u = map(ca, 0, -sa), w = map(0, -1, 0), [X, Y, s] = pj(p), k = s * s / PZ, ux = u[0] * s + p[0] * k * u[2], uy = -(u[1] * s + p[1] * k * u[2]), vx = w[0] * s + p[0] * k * w[2], vy = -(w[1] * s + p[1] * k * w[2]), dep = clamp((ca + 1) / 2);
    c.save(); c.transform(ux, uy, vx, vy, X, Y); const lv = j === 5 ? 1 : 0; if (dt < -.07) { A0(half > 0 ? .13 : .10); gspr(c, ch[j], sz, { col: '#c9d4da', sx: .92 }); c.restore(); continue; }
    const fl = dt >= 0 && dt < .05, al = half > 0 ? lerp(.72, 1, smooth(.35, .9, ca)) : lerp(.34, .66, 1 - dep) * (.75 + .3 * o.hb);
    if (dt >= 0) { const z = 1 + .16 * (1 - E.outExpo(clamp(dt / .18))); c.scale(z, z); A0(al); const col = c.fillStyle = half > 0 ? (lv && dt < .5 ? '#ffd3dc' : '#f6fafc') : '#e79aab'; if (fl) { c.fillRect(-sz * .53, -sz * .55, sz * 1.06, sz * 1.1); c.globalCompositeOperation = 'destination-out'; c.globalAlpha = 1; } gspr(c, ch[j], sz, { col, sx: .92 }); c.globalCompositeOperation = 'source-over'; c.scale(1 / z, 1 / z); }
    if (dt < .42) { A0(al * (dt < 0 ? 1 + dt / .07 : 1 - Math.pow(dt / .42, 2))); c.strokeStyle = half > 0 ? '#f6fafc' : '#e79aab'; frame(c, 0, 0, sz * 1.08, sz * 1.12, dt < .05 ? 0 : E.outCubic(clamp(dt / .42)), 1.6); } c.restore();
  }
  c.restore();
}
/** 贴着镜头斜掠过去的最后一片碎镜：盖住 D1→D2 的切点，镜面里拖着心的粉光。解析形状＋沿运动方向的软边 */
function glassWipe(g, t) {
  const u = inv(48.800, 48.906, t); if (u <= 0 || u >= 1) return;
  g.gen(`uniform float uA; void main(){ vec2 d=vec2(-.857,.514),n=vec2(.514,.857),p=P-vec2(960.,540.)-d*uA; float a=dot(p,d),b=dot(p,n);
    float f=1180.-(b<130.?(130.-b)*.62:(b-130.)*.46),r=-1330.+(b<-40.?(-40.-b)*.34:(b+40.)*.55); float cv=S(f+150.,f-120.,a)*S(r-150.,r+120.,a);
    float s1=vn(vec2(b*.021,4.)),s2=vn(vec2(b*.09,9.)),s3=vn(vec2(b*.37,2.)); vec3 c=mix(vec3(.018,.026,.032),vec3(.23,.31,.36),pow(s1*.6+s2*.3+s3*.1,2.4)*1.5)*(.75+.35*S(-1200.,900.,a));
    float hb=exp(-pow((b-66.)/150.,2.)); c+=vec3(1.,.30,.40)*hb*(.34+.5*s2)*S(-1300.,-200.,a); c+=vec3(1.,.80,.85)*(exp(-pow((b-58.)/20.,2.))*.85+exp(-pow((b-116.)/7.,2.))*.6+exp(-pow((b+22.)/5.,2.))*.4)*S(-1100.,100.,a); c+=vec3(.30,.44,.50)*exp(-pow((b+330.)/60.,2.))*(.3+.6*s3);
    c+=mix(vec3(.50,.58,.62),vec3(1.,.66,.73),hb)*(exp(-abs(a-f+30.)/60.)*.55+exp(-abs(a-r-30.)/80.)*.36)*(.6+.8*s2); o=vec4(c,1.)*cv; }`, { uA: lerp(-2360, 2420, u) }, 'over', 'd.wipe');
}
/** 沿左下斜线的运动模糊：长核一遍、短核一遍，去掉分身条纹 */
const sweep = (g, fn, q) => g.group(() => g.group(fn, { blur: [-.857 * q, .514 * q] }), { blur: [-.857 * q * .15, .514 * q * .15] });
const nai = T1[13];
const heartB = t => { let b = .72 + 1.1 * kick(t, 45.86, .5, 2.2); b += .20 * tw(t, T1[5], T1[5] + .10, E.outExpo) + .42 * kick(t, T1[5], .42, 2); b *= 1 - .74 * (tw(t, nai - .02, nai + .035, E.outQuad) - tw(t, nai + .10, nai + .30, E.ioCubic)); return b + .14 * tw(t, nai + .12, nai + .34) + .03 * Math.sin(t * 5.2); };
function D1(g, t, s) {
  const M = mirrorSet(g), A = getArt('M22'), hb = heartB(t), lt = s.lt, dz = go(t, 45.86, 48.86, 0, 150, E.sine) + 230 * kick(t, 45.86, .30, 2.6) + stairs(t, [nai], [0, 26], .12) + 90 * tw(t, 48.39, 48.86, E.inCubic), k = PZ / (PZ - dz), fly = Math.pow(inv(48.39, 48.92, t), 2.1), cam = pixelCam(HX, HY, dz);
  const ang = -.21 * (t - 46.42) - .10 * Math.pow(Math.max(0, t - 48.3), 2), gap = .30 * (tw(t, nai - .02, nai + .13, E.outExpo) - .8 * tw(t, 48.02, 48.5, E.ioCubic)), ro = { ang, gap, hb, a: 1 - tw(t, 48.27, 48.43, E.ioCubic) };
  Object.assign(M.U.uCam.value, cam.position); M.U.tA.value = A.ready ? A.tex : g.blank; M.U.uDt.value = lt + .02; M.U.uTm.value = t - 45; M.U.uHb.value = hb; M.U.uFly.value = fly; M.U.uS.value = 1.06 * Math.pow(inv(48.375, 48.885, t), 1.75);
  // 底：冷黑深处，粉暖只围着心，越往外越冷越暗
  g.gen(`uniform vec4 uH; void main(){ vec2 d=(P-uH.xy)*vec2(1.,1.08); float r=length(d); float n=fbm(P*.0019+vec2(uT*.02,3.)); vec3 c=vec3(.016,.021,.027)*(.7+.9*n); c+=vec3(.060,.092,.116)*exp(-pow((r-560.)/420.,2.))*(.35+1.05*n); c+=vec3(.50,.10,.135)*exp(-r*r/120000.)*uH.z*.72; c+=vec3(.20,.048,.062)*exp(-r/330.)*uH.z*(.5+.8*n); c*=1.+(vn(P*.33)-.5)*.10; o=vec4(c,1.); }`, { uH: [HX, HY - 30, hb, 0] }, 'none', 'd1.bg');
  g.group(() => g.scene3d(M.S[0], cam, { bloom: false, fog: { c: [.004, .0055, .007], d: .00006, h: 0 } }), { blur: [2.4, 1.5] });
  // 自心放射的细光线（人物身后）
  g.gen(`uniform vec4 uH; void main(){ vec2 d=P-uH.xy; float r=length(d); vec2 e=d/max(r,1.); float a=vn(e*4.6+vec2(uT*.10,2.))*vn(e*13.+vec2(5.,uT*.16)); float f=pow(vn(e*46.+vec2(uT*.07,uT*.05)),10.)*5.+pow(vn(e*120.+vec2(9.,uT*.11)),12.)*6.; float br=.62+.38*sin(uT*1.9+e.x*7.+e.y*4.); vec3 c=mix(vec3(1.,.40,.46),vec3(.27,.36,.42),S(120.,760.,r)); o=vec4(c*(pow(a,2.)*.75+f*br)*exp(-r/620.)*S(60.,200.,r)*uH.z*.60,0.); }`, { uH: [HX, HY - 6, hb, 0] }, 'add', 'd1.rays');
  g.ink(c => loveRing(c, t, -1, dz, ro));
  g.save(); g.translate(HX, HY); g.scale(k); g.translate(-HX, -HY);
  g.art('M22', { x: HX, y: HY, pin: [770, 1062], s: S22, con: 1.06, sat: .92, keep: 1, rim: { c: '#9fc4d2', w: 5, k: .34, dir: [-1, -.55] }, rim2: { c: '#7fa6b8', w: 5, k: .26, dir: [1, -.4] }, shadow: { x: 0, y: 26, b: 46, a: .55, c: '#020304' },
    u: { uHb: hb }, fx: `vec2 dh=px-vec2(770.,1050.); float rh=length(dh*vec2(1.,.92)); float ho=S(.14,.32,c.r-c.g)*S(330.,230.,rh); float near=exp(-rh*rh/150000.); vec3 am=mix(vec3(.30,.40,.49),vec3(.98,.95,.98),S(1040.,190.,rh)); c*=am; c+=c*vec3(.95,.24,.34)*near*uHb*.24; float inh=S(236.,176.,length((px-vec2(770.,1046.))*vec2(1.,1.06))); c=mix(c,c*(.56+.50*uHb)*vec3(1.08,.95,.97),inh); c+=vec3(1.,.46,.56)*l*S(560.,210.,rh)*(1.-inh)*uHb*.10; c+=vec3(1.,.74,.80)*S(.78,1.,l)*inh*max(uHb-.72,0.)*.5; c=mix(c,min(c,.80+.20*(1.-exp(-(c-.80)*2.6))),step(.80,c)); float bt=S(1766.,1560.,px.y); c*=mix(.42,1.,bt);` });
  g.restore();
  // 心口的光：贴着掌心最亮，漫到下颌与前襟
  g.gen('uniform vec4 uH; void main(){ float r=length((P-uH.xy)*vec2(1.,1.06)); vec3 c=vec3(1.,.42,.53)*(exp(-pow((r-170.)/110.,2.))*.10+exp(-r/230.)*.10); float f=exp(-abs(P.y-uH.y)/2.4)*exp(-abs(P.x-uH.x)/420.)*.10*S(150.,260.,abs(P.x-uH.x)); o=vec4((c+vec3(1.,.72,.79)*f)*uH.z,0.); }', { uH: [HX, HY - 6, hb * hb * 1.1, 0] }, 'add', 'd1.glow');
  const fg = () => g.scene3d(M.S[1], cam, { bloom: false, dof: { f: PZ - dz, a: 24, max: 30 } }); if (fly > .02) { const q = Math.min(70, 105 * Math.pow(inv(48.39, 48.92, t), 1.1)); sweep(g, fg, q); } else fg();
  // 两侧竖排：抱いていたく ／ ないの
  const out = tw(t, 48.24, 48.37, E.inCubic);
  g.ink(c => {
    loveRing(c, t, 1, dz, ro);
    if (t < 48.37) { c.save(); c.globalAlpha = 1 - out; lyric(c, t, { id: 'd1', from: 7, to: 13, x: 150, y: 128, dir: 'v', size: 138, weight: 600, sx: .90, track: -.02, color: '#eef4f7', life: .4, per: q => ({ dx: -92 * out, dy: 56 * out - (t - 46.9) * 5 }) });
      lyric(c, t, { id: 'd1', from: 13, to: 15, x: 1742, y: 150, dir: 'v', size: 276, weight: 900, sx: .90, track: -.05, color: C.red, boxColor: '#ff5a68', life: .5, pop: .34, lw: 4, per: (q, dt) => ({ dy: 78 * out + (t - 47.6) * 5, dx: -130 * out + (dt > 0 ? ring(dt, 17, 12) * 9 : 0) }) });
      lyric(c, t, { id: 'd1', from: 15, to: 16, x: 1742, y: 706, dir: 'v', size: 138, weight: 600, sx: .90, color: '#eef4f7', per: () => ({ dx: -130 * out, dy: 78 * out + (t - 47.6) * 5 }) }); c.restore(); }
    lyric(c, t, { id: 'd2', from: 0, to: 3, x: 92, y: 896, size: 262, weight: 900, sx: .88, track: -.07, valign: 'mid', sizes: (i, ch) => ch === 'っ' ? .74 : 1, color: '#f7fbfd', pop: .3, per: (q, dt) => ({ dy: q.c === 'っ' ? 24 : 0, dx: -46 * Math.pow(inv(48.70, 48.86, t), 2) }) });
  });
  // 尾段：两队碎镜夹着她加速向左下斜掠，最后一片盖过切点
  if (t > 48.40) { const q = 20 + 58 * Math.pow(inv(48.40, 48.86, t), 1.1); sweep(g, () => g.scene3d(M.S[2], cam, { bloom: false }), q); glassWipe(g, t); }
  if (lt < .7) ripple(g, [{ x: HX, y: HY, t0: 45.86, v: 1900, amp: 46, w: 150, life: .62, k: 1 }, { x: HX, y: HY, t0: 45.93, v: 1350, amp: 20, w: 80, life: .6, k: .7 }], { c: '#ff9db0', glow: 1.15, line: 1 });
  if (t < 46.12) { const q = t - 45.86, f = 34 * Math.pow(clamp(q / .16), 1.35); if (q < .012) breakLight(g, t); else g.gen('uniform vec4 uB; void main(){vec2 d=(P-vec2(960.,uB.w))/vec2(960.);float l=length(d);vec2 e=d/max(l,1e-3);float ry=vn(e*5.5+vec2(3.,uB.y*1.6))*.6+vn(e*17.+vec2(8.,uB.y*2.4))*.4;float c0=exp(-l*l*6.),c1=exp(-l*1.7);vec3 c=mix(vec3(.96,.655,.72),vec3(1.,.865,.89),sat(c1*1.6+(ry-.5)*.5));c=mix(c,vec3(1.,.975,.98),sat(c0*1.35));c*=.86+.26*c1+.66*c0+(ry-.5)*.26*S(.05,.5,l);float k=exp(-l*uB.x*(1.25-.5*ry));c=mix(c,c*vec3(1.,.40,.52),sat(uB.x*.12)*S(.02,.3,l));o=vec4(c*k*uB.z,0.);}', { uB: [f, t, 1.12 * (1 - tw(t, 45.94, 46.12, E.outQuad)), lerp(540, HY, clamp(q / .1))] }, 'add', 'd1.burst'); }
  blackShards(g, t);
  const lb = 128 * (1 - tw(t, 45.86, 46.0, E.outExpo)); g.post.lb = lb; jolt(g, [[45.862, 24, .34], [46.02, 13, .26]]); 
  Object.assign(g.post, { bloom: .62, vig: .34, ca: 4 * kick(t, 45.90, .2), rad: .07 * kick(t, 45.90, .16, 1.6), rc: [HX, HY], bx: -16 * Math.pow(inv(48.76, 48.86, t), 2), by: 10 * Math.pow(inv(48.76, 48.86, t), 2) });
}

// ============ D2 敲裂：两击，粉抽成冷，裂缝压平成一道光缝 ============
const SLIT = [283, 425], SY = (SLIT[0] + SLIT[1]) / 2; // D3 横切双眼的光缝（画面 y）
/** 猩红细弦在画幅边缘的锚点（D2 射出、D3 收回同一组） */
const CORDS = [[-20, 150], [-20, 905], [-20, 640], [330, 1100], [1660, 1100], [1940, 905], [1940, 610]];
function cord(c, A, B, { sag = 0, vib = 0, t = 0, i = 0, w = 2.4, a = 1, hot = 0, u0 = 0, u1 = 1 } = {}) {
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = -(B[1] - A[1]) / L, ny = (B[0] - A[0]) / L, P = []; for (let j = 0; j <= 26; j++) { const u = lerp(u0, u1, j / 26), e = 4 * u * (1 - u), v = Math.sin(u * Math.PI * (2 + i % 3)) * Math.sin(t * (118 + i * 9) + i * 2.1) * vib; P.push([lerp(A[0], B[0], u) + nx * v, lerp(A[1], B[1], u) + ny * v + sag * e]); }
  const tr = () => { c.beginPath(); P.forEach((p, j) => j ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); }; c.lineCap = 'round'; c.globalAlpha = a * .85; c.strokeStyle = 'rgba(20,0,3,.9)'; c.lineWidth = w + 2.6; tr(); c.globalAlpha = a; c.strokeStyle = C.red; c.lineWidth = w; tr(); if (hot > 0) { c.globalAlpha = a * clamp(hot); c.strokeStyle = '#ffb3ba'; c.lineWidth = w * .42; tr(); } return P;
}
const HIT1 = 48.893, HIT2 = 49.16;
function D2(g, t, s) {
  const pre = t < HIT1, cold = t >= HIT2, id = pre ? 'M22' : cold ? 'D10' : 'D09', k1 = kick(t, HIT1, .17, 2), k2 = kick(t, HIT2, .17, 2), k3 = kick(t, T2[5], .12, 2), fl = tw(t, 49.305, 49.405, E.inCubic), op = tw(t, 49.405, 49.455, E.outCubic), net = g._d2net ||= crackNet(4916, 0, 0, { style: 'glass', rays: 13, len: 620, step: 44, wob: .34, branch: .26, w: 5.4 });
  const z = 1 + .05 * s.u + stairs(t, [HIT1, HIT2], [0, .05, .12], .09, E.outExpo) + .075 * k1 + .10 * k2 + .03 * k3, X = 960, Y = 452, S = 1.5, L = cold ? [.80, .93, 1] : [1, .40, .47], hb = pre ? .9 : cold ? .92 + 1.0 * k2 : 1.12 + .8 * k1;
  g.gen('uniform vec4 uH; uniform vec3 uL; void main(){ vec2 d=P-uH.xy; float r=length(d*vec2(1.,1.1)); vec3 c=vec3(.014,.018,.023)*(.8+.5*fbm(P*.002)); float q=abs(fract((P.x*.8+P.y)/84.)-.5)*84.,w=abs(fract((P.x*.8-P.y)/84.)-.5)*84.; float e=S(1.5,.4,42.-q)+S(1.5,.4,42.-w); c+=vec3(.055,.072,.084)*e*.42*S(1300.,300.,r); c+=uL*(exp(-r*r/210000.)*.26+exp(-r/430.)*.13)*uH.z; o=vec4(c,1.); }', { uH: [X, Y, hb, 0], uL: L }, 'none', 'd2.bg');
  g.save(); g.translate(X, Y); g.scale(z); g.translate(-X, -Y);
  g.art(id, { x: X, y: Y, pin: [770, 1062], s: S, con: 1.08, sat: cold ? .8 : .94, keep: 1, rim: { c: cold ? '#dff3fb' : '#9fc4d2', w: 6, k: .3, dir: [-1, -.4] }, rim2: { c: cold ? '#dff3fb' : '#7fa6b8', w: 6, k: .26, dir: [1, -.4] }, u: { uHb: hb, uL: L }, fx: 'a*=S(.32,.80,textureLod(tMap,uv,2.4).a); vec2 dh=px-vec2(770.,1050.); float rh=length(dh*vec2(1.,.94)); float inh=S(232.,180.,length((px-vec2(770.,1046.))*vec2(1.,1.06))); vec3 am=mix(vec3(.20,.27,.33),vec3(.92,.94,.97),S(700.,190.,rh)); c*=am; c+=c*uL*exp(-rh*rh/120000.)*uHb*.32*(1.-inh*.8); c=mix(c,pow(c,vec3(1.42))*(.60+.34*uHb),inh); c+=uL*l*S(560.,210.,rh)*(1.-inh)*uHb*.11; c+=mix(uL,vec3(1.),.6)*S(.86,1.,l)*inh*max(uHb-1.,0.)*.5; c*=mix(.26,1.,S(560.,330.,abs(px.x-770.))); c=mix(c,min(c,.82+.24*(1.-exp(-(c-.82)*2.2))),step(.82,c));' });
  g.restore();
  g.gen('uniform vec4 uH; uniform vec3 uL; void main(){ float r=length((P-uH.xy)*vec2(1.,1.05)); vec2 e=(P-uH.xy)/max(r,1.); float ry=pow(vn(e*22.+uT*.3)*vn(e*61.+3.),2.2)*5.; o=vec4(uL*(exp(-pow((r-330.)/150.,2.))*.09+exp(-r/330.)*.05+ry*exp(-r/420.)*S(250.,430.,r)*.8)*uH.z,0.); }', { uH: [X, Y, hb * hb, 0], uL: L }, 'add', 'd2.glow');
  // 亮裂缝：第一击一道，第二击贯穿全心；镜尾整张压平、向两侧拉长
  const sq = (x, y) => { const yT = SY - Y; return [X + x * (1 + fl * fl * 7), Y + lerp(y, yT, fl)]; };
  const grow = cold ? tw(t, HIT2, HIT2 + .10, E.outExpo) : 0, fade = 1 - .45 * tw(t, HIT2 + .1, HIT2 + .24) * (1 - fl);
  g.ink(c => {
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (!pre && !cold) { const q = tw(t, HIT1, HIT1 + .07, E.outExpo), P = [[20, -250], [6, -190], [30, -128], [4, -62], [24, 6], [-6, 74], [10, 150], [2, 206]], n = Math.max(1, q * (P.length - 1)); for (const [w, col, a] of [[15, 'rgba(255,120,140,.30)', 1], [6, '#ffd7de', .9], [2.4, '#ffffff', 1]]) { c.globalAlpha = a * lerp(1, .55, tw(t, HIT1 + .06, HIT2)); c.strokeStyle = col; c.lineWidth = w * (1 + 1.6 * k1); c.beginPath(); P.forEach(([x, y], i) => { if (i > n + 1) return; const f = clamp(n - i + 1), pr = P[Math.max(0, i - 1)], xx = X + lerp(pr[0], x, f) * z, yy = Y + lerp(pr[1], y, f) * z; i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }); c.stroke(); } }
    if (cold && op < 1) { const D = net.max * grow; for (const pass of [0, 1]) { c.strokeStyle = pass ? '#ffffff' : 'rgba(170,215,235,.34)'; for (const [x0, y0, x1, y1, d0, d1, w] of net.segs) { if (d0 > D) continue; const f = clamp((D - d0) / (d1 - d0)), a = sq(x0 * z, y0 * z), b = sq(lerp(x0, x1, f) * z, lerp(y0, y1, f) * z); c.globalAlpha = fade * (pass ? 1 : .9) * (1 - op); c.lineWidth = Math.max(.7, w * (.5 + .9 * k2 + fl * .5)) * (pass ? .62 : 2.6); c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.stroke(); } } }
  }, { blend: 'add', gain: 1.5 + 1.2 * Math.max(k1, k2) });
  if (t >= HIT1 && t < HIT2 + .1) crystals(g, { x: X, y: Y, s: .70 * z, k: .16 + (t - HIT1) * 2.6, n: 26, seed: 9, size: .34, lit: 1.3, dof: 10, near: .7, core: [790, 780], a: 1 - tw(t, HIT2, HIT2 + .1) });
  if (cold) crystals(g, { x: X, y: Y, s: .74 * z, k: .16 + (t - HIT2) * 3.1, n: 44, seed: 21, size: .40, cold: 1, lit: 1.5, dof: 12, core: [790, 780], a: 1 - tw(t, 49.36, 49.42) });
  // 第二击后几根猩红细弦射向画外，镜尾往边缘回抽
  if (cold) g.ink(c => CORDS.forEach((A, i) => { const o = tw(t, HIT2 + .012 * i, HIT2 + .07 + .012 * i, E.outQuart), b = tw(t, 49.35 + .006 * i, 49.47, E.inCubic); if (o <= 0) return; cord(c, [X + (i - 3) * 9, Y + 20 + (i % 3) * 22], A, { t, i, vib: 7 * (1 - b), w: 2.6, hot: .8 * k2, u0: b * .93, u1: Math.max(o, b * .93 + .002) }); }), { gain: 1.1 });
  // 大字从镜头前砸下
  const cells = layout({ chars: line('d2').chars.slice(3, 7), x: X, y: 876, size: 352, sx: .86, track: -.05, align: 'c', sizes: (i, c) => c === 'ゃ' ? .74 : 1 }), sy = 1 - fl, land = [HIT1, T2[4], T2[5], HIT2];
  if (fl < 1) g.ink(c => { for (const q of cells) { const L0 = land[q.i], dt = t - L0, fly = -dt / .066; if (dt < -.066) continue; const cy = lerp(q.y + (q.c === 'ゃ' ? 36 : 0) + 6 * k2, SY, fl), sc = dt < 0 ? 1 + 2.7 * Math.pow(fly, 1.4) : 1 + .10 * kick(t, L0, .12, 2); c.save(); c.translate(960 + (q.x - 960) * (dt < 0 ? 1 + fly * .5 : 1) * (1 + fl * 1.4), cy + (dt < 0 ? 180 * fly : 0)); c.scale(sc, sc * Math.max(.012, sy)); c.globalAlpha = dt < 0 ? .35 + .5 * (1 - fly) : 1; c.fillStyle = '#04070a'; c.save(); c.translate(7, 9); c.globalAlpha *= .75; glyph(c, q.c, 352 * q.k, { weight: 900, sx: .86 }); c.restore();
      c.fillStyle = '#f7fbfd'; const w = q.w * 1.04, h = 352 * q.k * 1.02; if (dt >= 0 && dt < .034) { c.fillRect(-w / 2, -h / 2, w, h); c.globalCompositeOperation = 'destination-out'; } glyph(c, q.c, 352 * q.k, { weight: 900, sx: .86 }); c.globalCompositeOperation = 'source-over'; if (dt < .3) { c.strokeStyle = '#f7fbfd'; c.globalAlpha *= dt < 0 ? 1 : 1 - dt / .3; frame(c, 0, 0, w, h, dt < .034 ? 0 : E.outCubic(clamp(dt / .3)), 3); } c.restore(); } }, { blur: pre ? [0, 60 * (HIT1 - t) / .066] : undefined, gain: 1 + .5 * fl });
  // 收成一道横贯全幅的冷白光线 → 张开成 D3 双眼的光缝
  if (fl > 0) g.gen('uniform vec4 uS; uniform vec2 uK; void main(){ float o1=uK.y; float hh=mix(2.2,(uS.y-uS.x)*.5,o1); float d=abs(P.y-(uS.x+uS.y)*.5); float ins=S(hh+2.,hh-2.,d); float dk=uK.x*uK.x; float ed=exp(-abs(d-hh)/2.2)+.35*exp(-abs(d-hh)/16.); float ins2=ins*mix(1.6,.30+.16*fbm(vec2(P.x*.004,P.y*.05)),o1); float run=S(0.,1.,uK.x*1.25-abs(P.x-960.)/960.*.9); vec3 c=vec3(.86,.96,1.)*(ed*1.25+ins2+exp(-d/46.)*.35*(1.-o1))*run*uK.x; o=vec4(c,dk*(1.-ins*.35*(1.-o1))); }', { uS: [SLIT[0], SLIT[1], 0, 0], uK: [clamp(fl * 1.05), op] }, 'over', 'd2.line');
  glassWipe(g, t);
  jolt(g, [[HIT1, 26, .24, 1.2], [T2[5], 9, .12], [HIT2, 34, .28, -1.1]]); const lb = 46 * tw(t, HIT2, HIT2 + .1, E.outExpo); g.post.lb = lb;
  Object.assign(g.post, { bloom: .5, thr: .96, vig: .3, ca: 6 * Math.max(k1, k2), rad: .05 * Math.max(kick(t, HIT1, .12), kick(t, HIT2, .12)), rc: [X, Y], exp: 1 + .25 * k2 });
  flare(g, HIT1, .26, .11, { at: [X, Y], c: [1, .50, .58], r: 900, ex: .34 }); flare(g, HIT2, .30, .12, { at: [X, Y], r: 1150, ex: .40, white: .90 });
}

// ============ D3 横眼冷光缝 ============
const EX = 1216, EY = 364, S23 = .985, SNAP = T2[12], P23 = (x, y) => [EX + (x - 798) * S23, EY + (y - 672) * S23], FIST = P23(748, 876);
const BT3 = [49.462, 49.762, 50.062, 50.362];
function D3(g, t, s) {
  const br = t >= SNAP, db = t - SNAP, kb = kick(t, SNAP, .30, 2), beat = idx(t, BT3), ten = [0, .34, .66, 1][clamp(beat, 0, 3)], lock = br ? 0 : stairs(t, BT3.slice(1, 3), [.34, .66, .95], .07);
  const z = 1 + .022 * s.u + .012 * stairs(t, BT3.slice(1, 2), [0, 1], .1) + .085 * tw(t, SNAP, SNAP + .12, E.outExpo) + .05 * kick(t, SNAP, .16), zb = 1 + (z - 1) * .45, sy = y => EY + (y - EY) * z, S0 = sy(SLIT[0]), S1 = sy(SLIT[1]), op = tw(t, 49.46, 49.52, E.outCubic), F = [EX + (FIST[0] - EX) * z, EY + (FIST[1] - EY) * z];
  const slit = [S0, S1, op, 1 + .55 * kb + .25 * kick(t, 49.46, .16)];
  // 底：近黑，光缝自右向左漏过来，缝里有尘丝
  g.gen(`uniform vec4 uS; void main(){ float m=(S(uS.x-3.,uS.x+3.,P.y)*S(uS.y+3.,uS.y-3.,P.y)); float dy=max(max(uS.x-P.y,P.y-uS.y),0.); float n=fbm(vec2(P.x*.0032-uT*.05,P.y*.012)); vec3 c=vec3(.011,.015,.019)*(.8+.6*fbm(P*.003)); c+=vec3(.16,.21,.245)*exp(-dy/60.)*.55*(.6+.8*n)*(1.-m); float st=pow(vn(vec2(P.x*.0021+uT*.12,P.y*.55)),4.); c+=m*vec3(.70,.82,.89)*(.34+.30*n+.55*st)*uS.w*mix(.72,1.,P.x/1920.); float ed=exp(-abs(P.y-uS.x)/1.5)+exp(-abs(P.y-uS.y)/1.5); c+=vec3(.92,.98,1.)*ed*.95*uS.w; o=vec4(c,1.); }`, { uS: slit }, 'none', 'd3.bg');
  // 身后巨字「不安」：只有光缝照到的一截是亮的；断弦处沿斜线裂开错位
  const A0 = CORDS[1], cd = Math.atan2(FIST[1] - A0[1], FIST[0] - A0[0]), cn = [-Math.sin(cd), Math.cos(cd)], cD = cn[0] * FIST[0] + cn[1] * FIST[1], sp = br ? 1 - Math.exp(-db * 22) : 0, red = tw(t, SNAP + .03, SNAP + .10);
  const word = g.inkTex(c => { c.save(); c.translate(EX, EY); c.scale(zb, zb); c.translate(-EX, -EY); lyric(c, t, { id: 'd2', from: 7, to: 9, x: -104, y: 560, size: 690, weight: 900, sx: .82, track: -.075, valign: 'mid', color: '#ffffff', life: .3, pop: .12, flash: .034, boxLw: 3 }); c.restore(); }, false);
  const wfx = 'float mk=S(uS.x-3.,uS.x+3.,scr.y)*S(uS.y+3.,uS.y-3.,scr.y); float n=fbm(scr*.006); vec3 dk=mix(vec3(.17,.205,.235),vec3(.43,.035,.055),uR.x)*(.75+.5*n)*mix(1.,.55,S(500.,1000.,scr.y)); vec3 li=mix(vec3(.95,.99,1.),vec3(1.,.10,.17),uR.x); float ct=dot(scr,uC.xy)-uC.z; float e=exp(-abs(ct)/3.)*uR.y; c=(mix(dk,li,mk)+vec3(1.,.98,.98)*e*2.)*a; c*=1.+(vn(scr*.5)-.5)*.12;';
  for (const sd of br ? [-1, 1] : [0]) { const off = sd * sp, dx = Math.cos(cd) * 34 * off + cn[0] * 9 * off, dy = Math.sin(cd) * 34 * off + cn[1] * 9 * off, d2 = cD + (cn[0] * dx + cn[1] * dy); g.tex(word, { x: 960 + dx, y: 540 + dy, clip: sd ? { n: [cn[0] * sd, cn[1] * sd], d: d2 * sd, f: 1.2 } : undefined, fx: wfx, u: { uS: slit, uR: [red, br ? 1.4 * kick(t, SNAP, .22, 1.5) : 0], uC: [cn[0], cn[1], d2, 0] } }); }
  // 人物：右侧大半幅贴底，光缝里双眼最亮，嘴到拳仍可辨
  g.save(); g.translate(EX, EY); g.scale(z); g.translate(-EX, -EY);
  g.art('M23', { x: EX, y: EY, pin: [798, 672], s: S23, con: 1.10, exp: 1.06, sat: .92, keep: 1, shadow: { x: -26, y: 16, b: 54, a: .8, c: '#010203' }, rim: { c: '#cfe6f0', w: 7, k: .62, dir: [-1, -.15] }, rim2: { c: '#7f9fae', w: 5, k: .35, dir: [1, -.3] }, u: { uS: slit, uK: [lock, kb, br ? 1 : 0, 0] },
    fx: 'float m=S(uS.x-5.,uS.x+5.,scr.y)*S(uS.y+5.,uS.y-5.,scr.y); float fb=exp(-dot((px-vec2(742.,880.))/vec2(250.,215.),(px-vec2(742.,880.))/vec2(250.,215.))); float ey=exp(-dot((px-vec2(798.,672.))/vec2(330.,120.),(px-vec2(798.,672.))/vec2(330.,120.))); vec3 oc=c*mix(vec3(.40,.47,.54),vec3(.86,.93,.98),fb); vec3 ic=c*vec3(.90,.945,.965)*(1.+.05*ey+.35*uK.y)+vec3(.045,.06,.07)*(1.-l); c=mix(oc,ic,m); float rf=length(px-vec2(748.,876.)); c+=vec3(.95,.03,.07)*(l*1.15+.05)*exp(-rf*rf/42000.)*uK.x*1.25; c+=vec3(.8,.9,1.)*exp(-abs(scr.y-uS.x)/2.)*.25*a;' });
  g.restore();
  // 光缝越过人物的一层薄光 + 心电线（双眼处让开）
  const rate = kf(t, [[49.46, 0], [49.76, 1.5, E.lin], [50.06, 4.0, E.lin]]), gapA = EX - 236, gapB = EX + 232, pulse = u => { const f = u - Math.floor(u), g1 = (c0, w) => Math.exp(-Math.pow((f - c0) / w, 2)); return .10 * g1(.18, .035) - .16 * g1(.30, .010) + 1.0 * g1(.325, .010) - .38 * g1(.352, .012) + .20 * g1(.52, .04); }, amp = kf(t, [[49.46, 34], [49.76, 46], [50.05, 66, E.lin]]), cy = (S0 + S1) / 2;
  g.ink(c => {
    const flat = br ? tw(t, SNAP + .05, SNAP + .09, E.outExpo) : 0, y = x => br ? cy - (1 - flat) * (Math.exp(-Math.pow((x - 640) / 11, 2)) * 250 - Math.exp(-Math.pow((x - 668) / 10, 2)) * 130) : cy - amp * pulse(x / 210 * (1 + ten * .5) + rate * 1.0), col = br ? '#ff4a58' : '#e9fbfd';
    for (const [w, a] of [[7, .16], [2.2, 1]]) { c.lineWidth = w; c.strokeStyle = col; for (const [a0, b0] of [[-10, gapA], [gapB, 1930]]) { c.globalAlpha = a; c.beginPath(); for (let x = a0; x <= b0; x += 3) { x === a0 ? c.moveTo(x, y(x)) : c.lineTo(x, y(x)); } c.stroke(); } }
    c.globalAlpha = 1; for (const [x, d] of [[gapA, 1], [gapB, -1]]) { c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, cy - 9); c.lineTo(x, cy + 9); c.stroke(); }
    // 猩红细弦：开镜自边缘抽入，每拍更紧；「よ」全部自拳边崩断甩开
    CORDS.forEach((A, i) => { const inn = tw(t, 49.462 + i * .008, 49.55 + i * .008, E.outQuart); if (inn <= 0) return; if (!br) { const vb = (2.5 + 7 * ten) * (.4 + .6 * kicks(t, BT3.slice(0, 3), .22, 1.4)); cord(c, A, F, { t, i, sag: lerp(64, 0, clamp(ten * 1.5 + tw(t, BT3[0], BT3[0] + .3) * .3)) * (A[1] > 1000 ? .2 : 1), vib: vb, w: 2.3 + ten * 1.1, hot: ten * .55 + .4 * kicks(t, BT3.slice(1, 3), .14), u1: inn }); }
      else { const e = 1 - Math.exp(-db * (15 + (i % 3) * 5)), len = lerp(1, [.42, .30, .52, .60, .56, .40, .34][i], e), an = Math.atan2(A[1] - F[1], A[0] - F[0]), curl = Math.sin(e * 2.6 + i) * (150 + 40 * (i % 3)) * e * Math.exp(-db * 2.2), B = [lerp(A[0], F[0], len) - Math.sin(an) * curl, lerp(A[1], F[1], len) + Math.cos(an) * curl + 80 * e]; cord(c, A, B, { t, i, sag: (i % 2 ? 1 : -1) * 120 * e * Math.exp(-db * 1.6) + 46 * e, vib: 22 * Math.exp(-db * 9), w: 2.8, hot: kb }); } });
  }, { gain: 1.12 });
  if (!br) g.gen('uniform vec4 uF; void main(){ float r=length(P-uF.xy); o=vec4(vec3(.85,.02,.05)*(exp(-r*r/5200.)*.55+exp(-r/120.)*.16)*uF.z,0.); }', { uF: [F[0], F[1], lock, 0] }, 'add', 'd3.fist'); else g.ink(c => sparks(c, t, [{ t0: SNAP, n: 46, x: F[0], y: F[1], v: [200, 1900], life: [.08, .34], g: 500, drag: 5, seed: 5, w: 1.5 }], { hot: '#ffffff', mid: '#ff6a76', cold: C.red }), { blend: 'add', gain: 2 });
  // 胸前黑斜条：先一道细冷白划过，随即撑宽，字从条上滑出
  const an = -.105, kL = tw(t, 49.575, 49.645, E.outQuart), kW = tw(t, 49.625, 49.69, E.outExpo), hw = 78 * kW;
  g.save(); g.translate(960, 838); g.scale(1 + (z - 1) * 1.5); g.rotate(an);
  g.ink(c => {
    if (kL > 0 && kW < 1) { c.fillStyle = '#ffffff'; c.globalAlpha = 1 - kW * .8; c.fillRect(-1120 + 2240 * Math.max(0, kL - .55) * .9 * (1 - kW), -2, 2240 * kL, 4 + 3 * kW); c.globalAlpha = 1; }
    if (kW > 0) { c.fillStyle = '#030507'; c.fillRect(-1200, -hw, 2400, hw * 2); c.fillStyle = C.red; c.fillRect(-1200, -hw - 1, 2400, 5); c.fillStyle = 'rgba(190,205,212,.42)'; c.fillRect(-1200, hw - 1, 2400, 1); c.save(); c.beginPath(); c.rect(-1200, -hw + 4, 2400, hw * 2 - 5); c.clip();
      lyric(c, t, { id: 'd2', from: 9, to: 13, x: -268, y: 4, size: 146, weight: 900, sx: .92, track: .10, sizes: (i) => i === 3 ? 1.04 : 1, color: '#f6fafc', life: .3, flash: .034, per: (q, dt) => ({ dx: dt < 0 || q.i === 3 ? 0 : -150 * (1 - E.outExpo(clamp(dt / .16))), color: q.i === 3 ? (dt > .05 ? C.red : '#fff') : '#f6fafc', s: q.i === 3 ? 1 + .25 * kick(t, SNAP, .2) : 1 }) });
      for (let i = -44; i < 44; i++) { c.fillStyle = 'rgba(160,176,185,.34)'; c.fillRect(i * 26 + ((t * 30) % 26), hw - (i % 5 ? 8 : 15), 1, i % 5 ? 8 : 15); } c.restore(); }
  });
  g.restore();
  // 上方小字：被每拍收下来的上黑边一档档吞掉；光缝读数
  g.ink(c => { lyric(c, t, { id: 'd2', from: 0, to: 7, x: 92, y: 150, size: 104, weight: 600, sx: .86, track: -.01, color: '#dbe5ea', a: .92 }); const v = br ? '000' : String(Math.round(kf(t, [[49.46, 112], [49.76, 148, E.lin], [50.06, 203, E.lin]]))), col = br ? C.redHot : '#a9b5bc'; mono(c, 'BPM', 60, S1 + 34, { size: 15, color: col, track: .2 }); mono(c, v, 112, S1 + 34, { size: 24, color: br ? C.redHot : '#f4f8fa', weight: 700 }); if (br) mono(c, 'LINE OPEN', 184, S1 + 34, { size: 15, color: col, track: .2 }); });
  const jit = lerp(.6, 3.4, clamp((t - 49.46) / .6)) * (br ? Math.exp(-db * 5) : 1); g.post.x += n1(t * 31, 3) * jit; g.post.y += n1(t * 31, 8) * jit; jolt(g, [[49.462, 10, .14], [SNAP, 34, .34], [50.362, 8, .16]]);
  g.post.lb = [stairs(t, BT3, [46, 60, 122, 190, 226], .085), stairs(t, BT3, [46, 52, 66, 80, 88], .085)];
  Object.assign(g.post, { bloom: .55, exp: 1 + .26 * kb, vig: .3, ca: 7 * kick(t, SNAP, .18), rad: .045 * kick(t, SNAP, .14), rc: [EX, EY] }); flare(g, SNAP, .13, .13, { line: [0, 1, (S0 + S1) / 2], r: 420, ex: .10 });
}

// ============ D4 意象剧场：提线光碟与希区柯克变焦 ============
const S4 = .47, Y4 = 318, R4 = 540 * S4, PUSH = T3.slice(8, 15), LAST = T3[15], DUST = [T3[6], T3[7]];
const SIDE4 = [23, 36, 50, 63, 77].map(v => `rgb(${v},${v * 1.13 | 0},${v * 1.22 | 0})`), FACE4 = [[0, '#ffffff'], [.62, '#eef5f8'], [1, '#a9bac4']]; // 立体字侧壁由深到浅、正面受光
const u4 = t => { const u = clamp((t - 50.66) / (T3[6] - 50.66)); return .16 * u + .84 * Math.pow(u, 2.5); };
/** 镜头离光碟的距离（米）：加速推近 → 急停 → 每字再顶一档 → 倒带式急退 */
const dist4 = t => t < T3[6] ? Math.exp(lerp(Math.log(27), Math.log(3.3), u4(t))) : t < LAST ? stairs(t, PUSH, [3.3, 3.16, 3.02, 2.90, 2.78, 2.67, 2.42, 2.36], .085) - .05 * (t - T3[6]) : Math.exp(lerp(Math.log(2.29), Math.log(25), Math.pow(clamp((t - LAST) / (53.14 - LAST)), 1.45)));
const cam4 = t => { const d = dist4(t), r = t < T3[6] ? .056 * u4(t) : t < LAST ? .056 + stairs(t, PUSH, [0, .003, .006, .009, .012, .015, .026, .027], .09) : lerp(.083, .042, tw(t, LAST, 53.14, E.inQuad)); return { d, r, cam: dolly(d, { y: 1.74 + .1 * d, roll: r, S: S4, sy: Y4 }) }; };
function D4(g, t) {
  const hit = T3[6], cut = T3[13], { d, r, cam } = cam4(t), pv = cam4(t - 1 / 60), dh = t - hit, dc = t - cut, tug = [T3[3], T3[4]];
  const spot = t < tug[0] ? 1 : t < tug[0] + .05 ? .03 : t < tug[1] ? .78 : t < tug[1] + .05 ? .03 : t < 51.255 ? .5 : t < hit ? .5 - .43 * tw(t, 51.255, 51.30) : 1 + .35 * kick(t, hit, .26) + .10 * kicks(t, PUSH, .12) - .12 * tw(t, LAST, 53.14);
  const foot = FOOT.map((_, i) => t >= T3[8 + i] ? 1 + 1.1 * kick(t, T3[8 + i], .2) : 0), o = { cam, spot, foot, amb: .9 + .1 * spot, line: 1 + .5 * kick(t, hit, .2), flash: .17 * kick(t, hit, .09), scene: Math.abs(Math.log(d / pv.d)) > .012 ? { mb: { cam: pv.cam, k: .9 } } : {} };
  const th = theater(g, o), pc = th.pt([0, 0, .05]), pr = th.pt([2.15, 0, .05]), pf = th.pt([0, 0, 1.36]); // 光池中心、半宽、前沿
  cone(g, { k: spot * (t < hit ? 1.15 : 1.75), x: 960, y1: pc[1], w0: 44, w1: Math.hypot(pr[0] - pc[0], pr[1] - pc[1]), ell: Math.max(10, pf[1] - pc[1]), roll: r });
  // 光碟：画面上的大小位置一丝不动，只有光从碟面流过
  const sweep = t < hit ? -.95 + .5 * Math.sin(t * 1.3) : lerp(-1.25, .55, E.outCubic(clamp(dh / .62))) + .10 * dh, iri = t < hit ? .10 * spot : .13 + .62 * kick(t, hit, .7, 1.6) * tw(t, hit, hit + .05) + .12 * kicks(t, PUSH, .16);
  g.art('P02', { x: 960, y: Y4, pin: [770, 775], h: 1536 * S4 * 1080 / 1092, exp: .20 + .82 * Math.min(spot, 1.15), con: 1.08, sat: .9, keep: 1, shadow: { x: 0, y: 26, b: 60, a: .55 }, rim: { c: '#e8f7fd', w: 3.5, k: .8 * spot, dir: [0, -1] }, u: { uI: [sweep, iri, .42, 0] },
    fx: 'vec2 q4=px-vec2(770.,775.); float r4=length(q4)/546.; float a4=atan(q4.y,q4.x); float d4=mod(a4-uI.x+PI*.5,PI)-PI*.5; float h4=d4/uI.z; vec3 sp=vec3(exp(-pow((h4-.55)*2.3,2.)),exp(-pow(h4*2.3,2.)),exp(-pow((h4+.55)*2.3,2.))); sp=mix(vec3(dot(sp,vec3(.34))),sp,.62); float gr=.86+.14*sin(length(q4)*.9); float fc=1.-.62*exp(-dot((px-vec2(770.,500.))/vec2(190.,150.),(px-vec2(770.,500.))/vec2(190.,150.))); c+=sp*S(.31,.37,r4)*S(1.,.982,r4)*uI.y*fc*gr*(.35+.65*l);' });
  // 猩红丝线：松垂 ↔ 一拽绷直带余颤
  const list = LINES.map((l, i) => { const side = l.a[0] < 0 ? 0 : 1, tg = kick(t, tug[side], .26, 1.3), all = t >= hit; let sag = .34 + .10 * h2(i, 3), vib = 0, glow = 0;
    if (!all) { sag = lerp(sag, 0, tg) + .16 * tw(t, 51.255, 51.32); vib = 7 * tg; glow = .8 * tg; }
    else { const n = idx(t, PUSH), mine = n >= 0 && n < 7 && (n === 5 || (i + n * 4) % 5 < 2), p = n >= 0 ? kick(t, PUSH[n], .24, 1.4) : 0; sag = .02 + .10 * tw(t, hit + .16, hit + .36) * (mine ? 1 - p : 1) + .3 * tw(t, LAST + .03, 53.12); if (n >= 5) sag *= t < LAST ? .15 : 1; vib = 12 * Math.exp(-dh * 9) + (mine ? 8 * p : 0); glow = kick(t, hit, .3) + (mine ? p : 0); }
    return { a: i === 14 ? [1.95, 6.02, 1.0] : l.a, b: [960 + Math.cos(i === 14 ? -.72 : l.r[0]) * R4 * l.r[1], Y4 + Math.sin(i === 14 ? -.72 : l.r[0]) * R4 * l.r[1]], sag, sway: 10 * Math.sin(t * 2.1 + i * 1.7) * clamp(sag * 3), vib, glow, w: 2.5 + .9 * Math.min(1, glow) }; });
  const net = g._d4net ||= crackNet(5235, 7, -95, { style: 'glass', rays: 7, len: 250, step: 30, wob: .42, branch: .34, w: 2.6 }), MAIN = [[-262, -22], [-206, -58], [-150, -47], [-92, -84], [-40, -76], [7, -95], [58, -82], [96, -112], [160, -96], [208, -124], [262, -108]];
  g.ink(c => {
    c._t = t; strings(c, th, list);
    if (dc >= 0) { const q = E.outExpo(clamp(dc / .10)); c.save(); c.beginPath(); c.arc(960, Y4, R4 - 2, 0, TAU); c.arc(970, Y4 - 3, 36, 0, TAU, true); c.clip(); c.lineCap = 'round'; c.lineJoin = 'round';
      const hot = kick(t, cut, .22), draw = (ox, oy, col, k, a) => { c.globalAlpha = a; c.strokeStyle = col; const seg = (x0, y0, x1, y1, w) => { c.lineWidth = Math.max(.7, w * k); c.beginPath(); c.moveTo(960 + ox + x0, Y4 + oy + y0); c.lineTo(960 + ox + x1, Y4 + oy + y1); c.stroke(); };
        MAIN.forEach((p, i) => { if (!i) return; const a0 = MAIN[i - 1], m = Math.abs(i - 5.5) / 5.5; if (m > q * 1.2) return; seg(a0[0], a0[1], p[0], p[1], 4.4 - 2.4 * m); }); for (const [x0, y0, x1, y1, d0, , w] of net.segs) if (d0 < net.max * q * .62 && !(Math.min(y0, y1) < -118 && Math.abs(x0) < 150)) seg(x0, y0, x1, y1, w); };
      draw(1.6, 1.8, 'rgba(4,8,11,1)', 1.15, .8); draw(0, 0, '#ffffff', .55 + .8 * hot, 1); c.restore();
      const R = rng(77); c.fillStyle = '#eef6fa'; for (let i = 0; i < 13; i++) { const u = R(), a0 = MAIN[1 + Math.floor(u * 9)], vx = (R() - .5) * 260, vy = -60 - R() * 190, sz = 5 + R() * 13, x = 960 + a0[0] + vx * dc, y = Y4 + a0[1] + vy * dc + 1150 * dc * dc, an = R() * 6 + dc * (R() - .5) * 26; if (y > pf[1] + 10) continue; c.save(); c.translate(x, y); c.rotate(an); c.scale(1, .35 + .65 * Math.abs(Math.cos(an * 1.7))); c.globalAlpha = .95; c.beginPath(); c.moveTo(-sz, sz * .4); c.lineTo(sz * .2, -sz); c.lineTo(sz, sz * .7); c.closePath(); c.fill(); c.restore(); } }
  }, { gain: 1.08 });
  // 「ばぁ」：立体重字砸进光池，扬尘与贴地冲击波
  if (t >= hit - .06) {
    const B = th.pt([0, 0, .5]), Bu = th.pt([0, 1, .5]), pm = Math.hypot(Bu[0] - B[0], Bu[1] - B[1]), vp = th.pt([0, 1.74 + .1 * d, -4000]), z0 = B[2], fall = [0, 1].map(i => clamp((T3[6 + i] - t) / .06));
    const wave = DUST.map((T, i) => { const w = t - T; if (w < 0 || w > .75) return null; return { q: (i ? 2.3 : 3.7) * (1 - Math.exp(-w * 6.5)) + .5, a: Math.pow(1 - w / .75, 1.6) * (i ? .55 : 1), w }; }).filter(Boolean);
    g.ink(c => { c.lineCap = 'round'; for (const w of wave) for (const [k, lw, al] of [[1, 3.2, 1], [.86, 1.2, .6], [1.12, 1, .4]]) { c.strokeStyle = '#e9f7fc'; c.lineWidth = lw; let pen = false; c.globalAlpha = w.a * al; c.beginPath(); for (let i = 0; i <= 90; i++) { const a = i / 90 * TAU, z = .35 + Math.sin(a) * w.q * k, x = Math.cos(a) * w.q * k; if (z > 1.39 || z < -13) { pen = false; continue; } const p = th.pt([x, .004, z]); pen ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); pen = true; } c.stroke(); } }, { blend: 'add', gain: 1.6 });
    for (const w of wave) { const e = th.pt([w.q * .92, 0, .35]), f = th.pt([0, 0, Math.min(1.38, .35 + w.q)]); g.gen('uniform vec4 uC,uK; void main(){ vec2 q=(P-uC.xy)/uC.zw; float d=0.; for(int i=0;i<5;i++){ float h=float(i)/5.; vec2 e=q+vec2(0.,h*uK.y); float r=length(e); d+=exp(-pow((r-1.)/(.26+h*.3),2.))*(1.-h*.75); } float n=fbm(vec2(P.x*.007,P.y*.011+uK.z*.9)+q*uK.x*-1.4)*fbm(P*.018-q*uK.x*2.)*2.6; float a=d*.42*S(.18,.9,n)*uK.w; o=vec4(vec3(.74,.87,.94)*a*.62,a*.42); }', { uC: [B[0], th.pt([0, 0, .35])[1], Math.max(60, Math.abs(e[0] - B[0])), Math.max(24, f[1] - th.pt([0, 0, .35])[1]) * 1.2], uK: [w.w * 2, 1.1 + 2.2 * w.w, w.w, w.a] }, 'over', 'd4.dust'); }
    const blur = fall[0] > 0 ? fall[0] : 0; g.ink(c => {
      [['ば', -1.12, 2.80], ['ぁ', 1.20, 2.30]].forEach(([ch, x, sz], i) => { const dt = t - T3[6 + i]; if (dt < -.06) return; const px = sz * pm, off = -780 * Math.pow(fall[i], 1.25), k = 1 + .07 * kick(t, T3[6 + i], .13), X = B[0] + x * pm * Math.cos(r), Y = B[1] + x * pm * Math.sin(r) - .455 * px * k + off;
        const at = (q, col) => { c.save(); c.translate(vp[0] + (X - vp[0]) * q, vp[1] + (Y - vp[1]) * q); c.rotate(r); c.scale(q * k, q * k * (1 + .5 * fall[i])); gspr(c, ch, px, { col, sx: .92, base: i ? 300 : 400 }); c.restore(); };
        if (dt >= 0) { c.save(); c.translate(X, B[1] + x * pm * Math.sin(r) + 4); c.rotate(r); c.scale(1, .13); const G = c.createRadialGradient(0, 0, px * .06, 0, 0, px * .47); G.addColorStop(0, 'rgba(1,3,5,.7)'); G.addColorStop(1, 'rgba(1,3,5,0)'); c.fillStyle = G; c.fillRect(-px, -px, px * 2, px * 2); c.restore(); }
        for (let j = 13; j >= 1; j--) at(z0 / (z0 + .034 * j), SIDE4[(13 - j) / 2.6 | 0]);
        at(1, dt < .034 ? '#ffffff' : FACE4);
        if (dt < .32 && dt >= 0) { c.save(); c.translate(X, Y); c.rotate(r); c.globalAlpha = 1 - dt / .32; c.strokeStyle = '#ffffff'; frame(c, 0, 0, px * .98, px * 1.0, dt < .034 ? 0 : E.outCubic(dt / .32), 2.6); c.restore(); } });
    }, { blur: blur ? [0, 70 * blur] : undefined, gain: 1 + .5 * kick(t, hit, .09) });
  }
  // 台唇：一字一灯
  const La = th.pt([-2, -.44, 1.42]), Lb = th.pt([2, -.44, 1.42]), lr = Math.atan2(Lb[1] - La[1], Lb[0] - La[0]), lp = Math.hypot(Lb[0] - La[0], Lb[1] - La[1]) / 4;
  g.ink(c => {
    if (t > T3[8] - .08) { const cells = FOOT.map(([x], i) => { const p = th.pt([x, -.44, 1.42]); return { c: line('d3').chars[8 + i], i, k: 1, x: p[0], y: p[1], w: .70 * lp, h: .70 * lp }; });
      lyricS(c, t, { id: 'd3', from: 8, to: 16, cells, size: .66 * lp, weight: 900, sx: .96, color: '#f6fafc', life: .3, pop: .16, per: (q, dt) => ({ rot: lr, dy: dt < 0 ? 0 : -7 * kick(dt, 0, .12), color: dt < .3 ? '#ffffff' : '#e6eef2' }) }, 140); }
  });
  if (d > 4.3) theater(g, { ...o, house: true });
  // 台口边竖排：随台口外移，到画边停住
  g.ink(c => {
    const pw = 141 * d / Math.max(.6, d - 1.35), X = Math.max(106, 960 - 4.9 * pw), sz = Math.min(126, .70 * pw), kE = tw(t, LAST, 53.14, E.inQuad);
    const xv = lerp(X, 106, clamp((t - hit) * 20)); c.save(); c.translate(960 + (xv - 960) / (1 + 30 / 560 * kick(t, hit, .34)), 470); c.rotate(r * .8); { const G = c.createLinearGradient(-120, 0, 120, 0); G.addColorStop(0, 'rgba(6,9,11,.62)'); G.addColorStop(.62, 'rgba(6,9,11,.62)'); G.addColorStop(1, 'rgba(6,9,11,0)'); c.fillStyle = G; c.fillRect(-160, -560, 280, 1200); } lyricS(c, t, { id: 'd3', from: 0, to: 6, x: 0, y: 0, dir: 'v', align: 'c', size: t < hit ? sz : lerp(126, 104, kE), weight: 900, sx: .94, track: .01, color: '#f4f8fa', life: .3 }, 140); c.restore();
    // 变焦读数：小仪表牌
    const f = 12 / (3.6 / (2 * d * S4)); c.fillStyle = 'rgba(5,8,10,.86)'; c.fillRect(1656, 962, 204, 74); c.strokeStyle = 'rgba(200,214,221,.7)'; c.lineWidth = 1; c.strokeRect(1656.5, 962.5, 203, 73);
    c.fillStyle = '#d5dde1'; mono(c, 'LENS', 1672, 989, { size: 14, track: .16, a: .75 }); mono(c, `${f.toFixed(0).padStart(3, '0')} mm`, 1844, 990, { size: 18, align: 'r', track: .08 }); mono(c, 'DIST', 1672, 1012, { size: 14, track: .16, a: .75 }); mono(c, `${d.toFixed(2).padStart(5, '0')} m`, 1844, 1013, { size: 18, align: 'r', track: .08 });
    c.globalAlpha = .6; c.fillRect(1672, 1025, 172, 1); c.globalAlpha = 1; c.fillStyle = C.red; c.fillRect(1672 + 172 * clamp(Math.log(d / 2.2) / Math.log(12.3)) - 1, 1019, 3, 11);
  });
  jolt(g, [[tug[0], 5, .12], [tug[1], 6, .12], [hit, 30, .34, 1.5], [T3[7], 12, .16, 1.5], ...PUSH.map((T, i) => [T, i === 5 ? 24 : 7 + i, i === 5 ? .3 : .13, 1.5]), [LAST, 8, .14]]);
  const op = tw(t, 50.66, 50.80, E.outExpo); g.post.lb = [226 * (1 - op), 88 * (1 - op)];
  Object.assign(g.post, { bloom: .5, vig: .34, ca: 5 * kick(t, hit, .16) + 4 * kick(t, cut, .14), rad: .05 * kick(t, hit, .12) + .022 * tw(t, LAST + .06, 53.12), rc: [960, Y4], gl: t > LAST + .05 ? { amp: 9, h: 14, p: .14 } : null, exp: 1 + .10 * kick(t, hit, .2) });
  flare(g, hit, .10, .12, { at: [960, -40], r: 1000, ex: .16 }); flare(g, cut, .24, .10, { at: [960, Y4], r: 330, ex: .16 });
}

// ============ D5–D6 俯拍伸手：同一条一路升远的镜头，四帧崩坏 ============
const H5 = [T4[7], T4[9], T4[10]]; // 应 → R02，て → R03，よ → R04
/** 四个大字沿右臂方向斜上，越往外离镜头越近 */
const REACH = [['应', 1222, 896, 250, -.13], ['え', 1432, 734, 262, -.15], ['て', 1622, 566, 306, -.17], ['よ', 1664, 262, 486, -.15]];
const lift5 = t => -.17 * (t - 53.14) + stairs(t, H5, [0, -.15, -.32, -.555], .11, E.outExpo); // 镜头高度的对数，持续升远 + 三次顶远
/** 逐字轻颤时从她身边浮起的一批灰屑：抬离地面、外散、淡去，影子留在地上；一批比一批多 */
function ash(c, td, t) {
  for (let i = 0; i < 7; i++) { const dt = t - T4[i]; if (dt <= 0 || dt > .66) continue; const R = rng(700 + i * 13), N = 26 + 13 * i, up = 1 - Math.exp(-dt * 8.5), fa = smooth(0, .035, dt) * (1 - smooth(.26, .64, dt));
    for (let j = 0; j < N; j++) { const a = R() * TAU, r0 = 420 + R() * 560, k = R(), b = R(), v = R(), sp = (R() - .5) * 6, m = 3 + Math.floor(R() * 3), tl = .45 + .55 * R(), r = r0 + up * (26 + 120 * k), px = 890 + Math.cos(a) * r * 1.12, py = 800 + Math.sin(a) * r; if (Math.hypot(px - 888, (py - 600) * .85) < 300 || Math.hypot(px - 430, py - 520) < 262 || Math.hypot(px - 1350, py - 520) < 262) continue;
      const h = up * (.10 + .80 * k * k) * (.62 + .07 * i), P = td.pt([px, py], h), Q = td.pt([px + 60 * h, py + 90 * h], 0), s = (2.6 + b * b * b * (15 + 3.2 * i)) * td.scale(h), A = a * 3 + dt * sp, poly = (x, y, q) => { c.beginPath(); for (let e = 0; e < m; e++) { const w = A + (e + .34 * Math.sin(e * 5.1 + j)) / m * TAU, u = q * (.72 + .28 * Math.sin(e * 2.7 + j)); c.lineTo(x + Math.cos(w) * u, y + Math.sin(w) * u * tl); } c.closePath(); };
      c.globalAlpha = fa * .5; c.fillStyle = '#05080a'; poly(Q[0], Q[1], s * 1.1); c.fill(); const l = Math.round(lerp(126, 236, v * v * .7 + .3 * k)); c.globalAlpha = fa; c.fillStyle = `rgb(${l - 12},${l},${l + 6})`; poly(P[0], P[1], s); c.fill(); if (s > 7) { c.strokeStyle = 'rgba(8,12,15,.55)'; c.lineWidth = 1.2; c.stroke(); } } }
  c.globalAlpha = 1;
}
function D56(g, t) {
  const n = idx(t, H5), id = ['R01', 'R02', 'R03', 'R04'][n + 1], z = 1.17 * Math.exp(lift5(t)), rot = lerp(-.045, .075, (t - 53.14) / 1.92), kh = H5.map((T, i) => kick(t, T, [.26, .26, .42][i], 2)), kk = Math.max(...kh), red = tw(t, H5[2], H5[2] + .05), i0 = idx(t, T4.slice(0, 7)), small = i0 >= 0 && n < 0 ? kick(t, T4[i0], .15) * (.35 + .1 * i0) : 0;
  const crack = .115 + .035 * inv(53.14, 54.01, t) + stairs(t, H5, [0, .16, .42, .92], [.16, .16, .2][Math.max(n, 0)], E.outExpo), bursts = [];
  if (n < 0) T4.slice(0, 7).forEach((T, i) => { const dt = t - T; if (dt > 0 && dt < .62) bursts.push({ k: .07 + dt * .42, seed: 40 + i, n: [7 + 4 * i, 5 + 2 * i], r: [330, 820], out: [30, 190], up: [.03, .10 + .035 * i], size: [7, 24 + 5 * i], red: 0, spin: 1.6, a: 1 - smooth(.24, .60, dt) }); });
  H5.forEach((T, i) => { const dt = t - T; if (dt > 0 && dt < 1.05) bursts.push({ k: .10 * (1 - Math.exp(-dt * 26)) + dt * [.56, .60, .66][i], seed: 3 + i * 5, n: [[46, 34], [62, 46], [92, 70]][i], r: [280, 900 + i * 160], out: [240, 1500 + 260 * i], up: [.10, 1.02 + .06 * i], size: [16 + 2 * i, 120 + 26 * i], red: [.05, .08, .34][i] }); });
  const pop = n < 0 ? 1 : 1 - .16 * Math.exp(-(t - H5[n]) * 24), P0 = 1450 - 520 * inv(53.9, 55.06, t);
  const shp = REACH.map(([ch, x, y, s, r], i) => { const dt = t - T4[7 + i], big = i === 3, f = dt > 0 ? Math.exp((lift5(t) - lift5(T4[7 + i] + .11)) * .34) : 1, sc = dt < 0 ? 1 : big ? (dt < .055 ? lerp(.34, 1.40, E.outQuad(dt / .055)) : 1 + .40 * Math.exp(-(dt - .055) * 12)) : (dt < .05 ? lerp(.36, 1.14, E.outQuad(dt / .05)) : 1 + .14 * Math.exp(-(dt - .05) * 17)); return { ch, dt, x: 960 + (x - 960) * f, y: 540 + (y - 540) * f, s: s * f, sc, r: r + (rot - .02) * .5, big, i }; });
  const word = (c, q) => { if (q.dt < -.07) return; c.save(); c.translate(q.x, q.y); c.rotate(q.r); const w = q.s * .98, h = q.s * 1.0; if (q.dt < 0) { const e = 1 + q.dt / .07; c.globalAlpha = e; c.strokeStyle = '#f4f8fa'; frame(c, 0, 0, w * (1.5 - .5 * e), h * (1.5 - .5 * e), 0, 2.4); c.restore(); return; } c.save(); c.scale(q.sc, q.sc); if (q.dt < .034) { c.fillStyle = q.big ? C.redHot : '#ffffff'; c.fillRect(-w / 2, -h / 2, w, h); c.globalCompositeOperation = 'destination-out'; glyph(c, q.ch, q.s, { weight: 900, sx: .94 }); c.globalCompositeOperation = 'source-over'; } else { c.fillStyle = q.big ? C.red : '#f6fafc'; glyph(c, q.ch, q.s, { weight: 900, sx: .94 }); } c.restore(); if (q.dt < .34) { const k = q.dt / .34; c.globalAlpha = 1 - k * k; c.strokeStyle = q.big ? '#ff6a76' : '#f4f8fa'; frame(c, 0, 0, w * 1.04, h * 1.04, q.dt < .034 ? 0 : E.outCubic(k), 2.4); } c.restore(); };
  const td = topdown(g, { art: id, at: [890, 772], y: 556, zoom: z, rot, crack, open: 1 + .5 * tw(t, H5[2], H5[2] + .1), debris: pop, front: { k: 2.4 * Math.max(kh[0], kh[1]) + .5 * small + 1.2 * kh[2], c: red ? '#ff2a3c' : undefined }, net: { k: red * (1.25 + 1.5 * kh[2]) }, pit: red ? { c: [1, .03, .06], k: .9 * red + 2.2 * kh[2] } : undefined, rays: kh[2] > .02 ? { k: 1.5 * kh[2], len: .5, c: [1, .16, .20] } : undefined, bursts, lit: 1 + .30 * kk, pool: { x: 890, y: 800, r: P0, k: 1 },
    mid: () => { // 字悬在地面与镜头之间：影子先落在地上，字再压上去
      if (n >= 0) g.ink(c => { c.scale(.125, .125); for (const q of shp) { if (q.dt < .034) continue; const o = .10 * q.s * (1 + .5 * q.i / 3) * q.sc; c.save(); c.translate(q.x + o * .9, q.y + o); c.rotate(q.r); c.scale(q.sc, q.sc); c.fillStyle = '#000'; glyph(c, q.ch, q.s, { weight: 900, sx: .94 }); c.restore(); } }, { w: 240, h: 135, x: 960, y: 540, s: 8, blur: [2.2, 1.4], a: .85 });
    } });
  g.ink(c => {
    if (n < 0 || t < H5[0] + .45) ash(c, td, t);
    heightRuler(c, td.D * 2.2, { a: .95 }); asks(c, n < 0 ? i0 + 1 : 7 + idx(t, T4.slice(7)) + 1, { x: 84, y: 96, total: 11, state: red ? 1 : 0 });
    lyric(c, t, { id: 'd4', from: 0, to: 7, x: 84, y: 978, size: 124, weight: 600, sx: .84, track: -.02, color: '#eef4f7', life: .32, pop: .14, a: n < 0 ? 1 : lerp(1, .30, tw(t, H5[0], H5[0] + .2)), per: (q, dt) => ({ dy: dt < 0 ? 0 : -(10 + 2.5 * q.i) * Math.sin(Math.PI * clamp(dt / .11)) }) });
    if (n >= 0 || t > H5[0] - .07) shp.forEach(q => word(c, q));
  });
  jolt(g, [...T4.slice(0, 7).map((T, i) => [T, 2.5 + i * 1.5, .11]), [H5[0], 26, .28], [H5[1], 30, .28], [H5[2], 52, .46]], 4);
  Object.assign(g.post, { bloom: .5, vig: .40, ca: 6 * kk, rad: .06 * Math.max(...H5.map(T => kick(t, T, .11))), rc: [960, 480] });
  for (const i of [0, 1]) flare(g, H5[i], .22, .12, { at: [960, 980], r: 900, ex: .62 }); flare(g, H5[2], .20, .15, { at: [960, 1000], c: [1, .16, .21], r: 1100, ex: .50, white: .94 });
}

// ============ D7 / D9 nanana 深渊：三维锥形螺旋字圈 ============
const ROUND = .6, RHO = .70, RR = 690, EMH = 470, RINGS = [-9, 4], SWEEP = .40, LAY = 5; // 每轮 .6s 压进一圈；相邻两圈的画面半径比；圈半径；字号；圈号范围；一圈字唱出的时长；厚度层数
class Helix {
  constructor(g) {
    // 图集：左 n 右 a；R=实心 G=描边
    const CELL = 1024, em = CELL / 1.28, at = g.still('d7:atlas', CELL * 2, CELL, c => { c.fillStyle = '#000'; c.fillRect(0, 0, CELL * 2, CELL); c.globalCompositeOperation = 'lighter'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = font(em, 900, SERIF); c.lineJoin = 'round'; ['n', 'a'].forEach((ch, i) => { const x = CELL * (i + .5), y = CELL * .5 + em * .235; c.fillStyle = '#ff0000'; c.fillText(ch, x, y); c.strokeStyle = '#00ff00'; c.lineWidth = 15; c.strokeText(ch, x, y); }); }); at.anisotropy = 16;
    const mc = document.createElement('canvas').getContext('2d'); mc.font = font(400, 900, SERIF); const wn = mc.measureText('n').width / 400, wa = mc.measureText('a').width / 400, gap = .42, G = 3 * (wn + wa) + gap; // 组宽（em）
    const L = [], Hh = [], ring = []; for (let q = 0; q < 3; q++) { let x = q * G + gap / 2; for (let m = 0; m < 6; m++) { const w = m % 2 ? wa : wn; ring.push([(x + w / 2) / (3 * G), m % 2, w]); x += w; } }
    // 心形字圈：粉心轮廓向外等距偏移，剪掉凹口处自交的一段，再按弧长均匀排字
    const OF = 54, raw = Array.from({ length: 640 }, (_, i) => heartAt(i / 640, HEART)), out = raw.map(e => [e[0] + Math.sin(e[2]) * OF, e[1] - Math.cos(e[2]) * OF]).filter(p => raw.every(e => Math.hypot(e[0] - p[0], e[1] - p[1]) > OF - 1.5)), cum = [0]; for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
    const hp = ring.map(([f]) => { const s = f * cum[cum.length - 1]; let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const a = out[Math.max(0, i - 5)], b = out[Math.min(out.length - 1, i + 4)], p = out[i]; return [p[0] - 960, 540 - p[1], -Math.atan2(b[1] - a[1], b[0] - a[0])]; });
    for (let r = RINGS[0]; r < RINGS[1]; r++) for (let l = LAY; l >= 0; l--) ring.forEach(([f, gl, w], i) => { L.push(r + f, gl, l, w); Hh.push(...hp[i], r); });
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(L), 4)); q.setAttribute('aH', new THREE.InstancedBufferAttribute(new Float32Array(Hh), 4)); q.instanceCount = L.length / 4;
    const U = this.U = { tA: { value: at }, uS: { value: 0 }, uTw: { value: 0 }, uAx: { value: new THREE.Vector2() }, uNow: { value: 0 }, uT: { value: 0 }, uK: { value: new THREE.Vector4() }, uM: { value: 0 }, uC: { value: new THREE.Vector2(HEART.x - 960, 540 - HEART.y) } };
    const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aL,aH; uniform float uS,uTw,uNow,uT,uM; uniform vec2 uAx,uC; varying vec2 vQ; varying vec4 vI; varying float vU,vW,vLd; const float D=1800.,RHO=${RHO.toFixed(4)},R=${RR.toFixed(1)},EM=${EMH.toFixed(1)};
void main(){ float w=aL.x,l=aL.z,rg=aH.w,u=uS-w,th=-6.2831853*(w-rg)-uTw; float age=max(uNow-rg,0.); float fr=w-rg; float birth=rg<0.?-99.:rg*${ROUND.toFixed(2)}+fr*${SWEEP.toFixed(2)}; float dt=uT-birth; vU=u; vW=aL.w; vLd=l;
 float dep=D*(pow(RHO,-u)-1.); vec3 e=vec3(cos(th),sin(th),0.),tt=vec3(sin(th),-cos(th),0.); float tl=.72; vec3 up=e*cos(tl)+vec3(0.,0.,sin(tl)),nn=normalize(cross(tt,up)); float pop=1.+.22*exp(-max(dt,0.)*22.)*step(0.,rg)*(1.-uM);
 vec3 p=vec3(uAx*dep,-dep)+e*R+(tt*position.x*.775+up*position.y)*EM*1.28*pop-nn*l*13.;
 // 收拢成心：同一圈字沿心形轮廓排开，内圈依次缩进心里
 float sc=pow(.70,max(age,0.)); vec2 hc=uC+(aH.xy-uC)*sc; float ca=cos(aH.z),sa=sin(aH.z); vec2 hq=vec2(position.x*ca-position.y*sa,position.x*sa+position.y*ca)*178.*1.28*sc; vec3 h=vec3(hc+hq+vec2(0.,-l*1.6),-l*3.); p=mix(p,h,uM);
 vQ=position.xy; vI=vec4(aL.y,dt,age,rg); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); if(dt<-.07||(l>.5&&(u>2.3||dt<.02))||u<-1.6||u>16.)gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: `uniform sampler2D tA; uniform vec4 uK; uniform float uM; varying vec2 vQ; varying vec4 vI; varying float vU,vW,vLd;
vec2 g(vec2 q){ vec2 uv=vec2((clamp(q.x,-.495,.495)+.5+vI.x)*.5,.5-clamp(q.y,-.495,.495)); return texture2D(tA,uv).rg; }
void main(){ float dt=vI.y,age=vI.z; vec2 s=g(vQ); float shade=mix(.62,1.,smoothstep(-.26,.26,vQ.y)); float hot=uK.x;
 float b=age<1.?mix(1.,.36,age):.36*pow(.60,age-1.); float ol=smoothstep(1.2,2.0,age); float bo=.62*pow(.70,max(age-2.,0.)); float fog=exp(-max(vU-1.,0.)*.10); if(vI.w<0.){b*=.62;bo*=.62;} b=mix(b,1.,hot); bo=mix(bo,1.,hot); float inner=1.-uM*smoothstep(.2,.9,age); float pk=uK.y*smoothstep(1.2,5.,vU); fog=mix(fog,1.,pk*.7);
 if(vLd>.5){ float a=s.r*(1.-ol)*inner; gl_FragColor=vec4(vec3(.050,.066,.078)*(1.25-vLd*.17)*b*a,a)*uK.w; return; }
 float a=mix(s.r,s.g,ol); vec3 wc=vec3(.90,.97,1.)*1.62*shade*mix(b*b*1.0,bo*bo*1.5,ol)*fog*(1.+.7*exp(-max(dt,0.)*10.)*step(age,.9));
 float rd=max(g(vQ-vec2(.010,.026)).r-s.r,0.)*(1.-smoothstep(.0,1.3,age))*(1.-uM*.0); wc*=mix(vec3(1.),vec3(1.55,.62,.78)*1.35,pk); vec3 c=wc*a+vec3(.86,.008,.026)*1.25*rd*b; float al=max(a,rd);
 vec2 bx=vec2(vW*.5+.004,.30)/1.28,q=abs(vQ-vec2(0.,.0))/bx; float fw=fwidth(vQ.y)*1.3+.0022; float ins=step(max(q.x,q.y),1.); 
 if(vI.w>=0.&&dt<.036&&dt>=0.){ float k=ins*(1.-s.r); c=vec3(1.9)*k; al=k; }
 if(vI.w>=0.&&dt<.30){ float k=clamp(dt/.30,0.,1.); vec2 z=abs(vQ)-bx*(1.+.35*max(-dt/.07,0.)); float d=abs(max(z.x,z.y)); float ln=smoothstep(fw*1.5,fw*.4,d)*step(max(z.x,z.y),fw*2.); float cr=step(1.-mix(1.05,.22,k),min(q.x,q.y)); float fa=(dt<0.?1.+dt/.07:1.-k*k)*ln*cr; c=mix(c,vec3(1.7),fa); al=max(al,fa); }
 al*=inner; c*=inner; gl_FragColor=vec4(c,al)*uK.w; }` });
    const m = new THREE.Mesh(q, mat); m.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(m); this.cam = pixelCam(960, 540, 0);
  }
  /** t0 起唱；S 推进圈数；tw 旋拧角；ax 轴倾斜；morph 收成心；hot 收点时全体变亮 */
  render(g, { lt, S, tw: rot, ax = [0, 0], now, morph = 0, hot = 0, pink = 0, a = 1, cam }) { const U = this.U; U.uS.value = S; U.uTw.value = rot; U.uAx.value.set(ax[0], -ax[1]); U.uNow.value = now; U.uT.value = lt; U.uM.value = morph; U.uK.value.set(hot, pink, 0, a); g.scene3d(this.scene, cam || this.cam, { bloom: { k: .10, thr: 1.2 }, exp: 1 }); }
}
/** 螺旋推进：每轮开头猛压一圈，余下慢慢沉 */
const sink = lt => { const i = Math.floor(lt / ROUND), d = lt - i * ROUND; return i + .20 * d / ROUND + .80 * E.outQuint(clamp(d / .30)); };
const rnd = lt => { const i = Math.floor(lt / ROUND); return Math.max(0, i - 1 + E.outCubic(clamp((lt - i * ROUND) / .14))); };
/** 螺旋导轨、刻度与向外掠过的微尘 */
function rail(g, { S, tw: rot, ax, k, lt, dust = 1 }) {
  if (k > .004) g.gen(`uniform vec4 uA,uB; void main(){ vec2 c0=vec2(960.,540.),q=P-c0; float u=0.; for(int i=0;i<4;i++){ vec2 c=1800.*uA.zw*(1.-pow(${RHO.toFixed(4)},u)); u=log(max(length(q-c),1.)/${RR.toFixed(1)})/log(${RHO.toFixed(4)}); } vec2 c=1800.*uA.zw*(1.-pow(${RHO.toFixed(4)},u)); q-=c; float r=max(length(q),1.),th=atan(q.y,q.x); float w=(th-uA.y)/TAU; float dr=1./(abs(log(${RHO.toFixed(4)}))*r);
   float s=fract(uA.x-u-w+.5)-.0; float d=abs(s-.0); d=min(d,1.-d)/dr; float ln=S(1.25,.25,d); float tk=fract(w*120.+.5)-.5; float td=abs(tk)/120.*TAU*r; float mj=step(abs(fract(w*12.+.5)-.5)*10.,.5); float tl=mix(9.,20.,mj)*r/600.; float sd=(s>.5?s-1.:s)/dr; float tks=S(1.1,.3,td)*step(0.,sd)*step(sd,tl);
   float spoke=S(1.,.3,abs(fract(w*3.+.5)-.5)/3.*TAU*r)*.35; float f=exp(-max(u,0.)*.20)*S(8.,26.,r); vec3 col=mix(vec3(.37,.54,.57),vec3(.62,.72,.77),.4); o=vec4(col*(ln*.72+tks*.85+spoke*.8)*f*uB.x,0.); }`, { uA: [S, rot, ax[0], ax[1]], uB: [k, 0, 0, 0] }, 'add', 'd7.rail');
  if (dust * k > .01) g.ink(c => { c.lineCap = 'round'; for (let i = 0; i < 64; i++) { const sp = .34 + .5 * h2(i, 1), p = (lt * sp + h2(i, 2) + 4) % 1, z = Math.pow(26, p), r = 52 * z, L = r * (.030 + .05 * sp), a = h2(i, 3) * TAU + rot * .35, cx = 960 + 1800 * ax[0] * (1 - Math.min(1, r / 700)), cy = 540 + 1800 * ax[1] * (1 - Math.min(1, r / 700)); if (r > 1250) continue; const X = Math.cos(a), Y = Math.sin(a); c.globalAlpha = k * dust * Math.sin(Math.PI * Math.min(1, p * 1.15)) * (.26 + .62 * h2(i, 5)); c.strokeStyle = '#cfe2ea'; c.lineWidth = .6 + 1.7 * p * h2(i, 6); c.beginPath(); c.moveTo(cx + X * r, cy + Y * r); c.lineTo(cx + X * (r + L), cy + Y * (r + L)); c.stroke(); } });
}
/** 收进画心的一点：白芯猩红晕（D7 末 → D8 首共用） */
function ember(g, x, y, k, t) { if (k <= 0) return; g.gen('uniform vec4 uD; void main(){ float r=length(P-uD.xy); float b=.94+.06*sin(uT*46.); vec3 c=vec3(1.,.97,.96)*S(8.5,4.5,r)*1.9+vec3(1.,.10,.16)*(exp(-pow(r/17.,2.))*1.5+exp(-r/46.)*.62*b)+vec3(.62,.02,.05)*exp(-r/150.)*.30*b; float gl=exp(-abs(P.y-uD.y)/1.5)*exp(-abs(P.x-uD.x)/170.)*.55; c+=vec3(1.,.35,.40)*gl; o=vec4(c*uD.z,0.); }', { uD: [x, y, k, 0] }, 'add', 'd7.dot'); }
const helix = g => g._d7helix ||= new Helix(g);
const END7 = 57.262;
function D7(g, t) {
  const lt = t - 55.06, k = clamp((t - END7) / .235), q = Math.pow(k, 2.1), S = sink(Math.min(lt, END7 - 55.06)) + 13.5 * q, rot = -.62 * lt - 7.2 * q, sw = 1 - tw(t, END7 - .02, END7 + .14), ax = [.150 * Math.cos(lt * 1.35 + .55) * sw, .092 * Math.sin(lt * 1.7 + .3) * sw], ln = tw(t, 57.44, 57.50, E.outCubic);
  g.gen('uniform vec4 uA; void main(){ vec2 q=P-vec2(960.,540.)-uA.xy; float r=length(q); vec3 c=vec3(.012,.016,.020)*(.75+.5*fbm(P*.0022))*S(60.,900.,r); c+=vec3(.020,.028,.034)*exp(-pow((r-640.)/330.,2.))*uA.z; o=vec4(c,1.); }', { uA: [1800 * ax[0], 1800 * ax[1], 1 - ln, 0] }, 'none', 'd7.bg');
  rail(g, { S, tw: rot, ax, k: 1 - tw(t, END7, END7 + .13), lt });
  if (k < 1) helix(g).render(g, { lt, S, tw: rot, ax, now: rnd(Math.min(lt, END7 - 55.06)), hot: smooth(.05, .7, k) });
  ember(g, 960, 540, tw(t, 57.40, 57.48, E.outCubic) * (1 + 1.5 * kick(t, 57.485, .11, 1.6)), t);
  const T = [0, 1, 2, 3].map(i => 55.06 + i * ROUND); jolt(g, [...T.map((x, i) => [x, i ? 9 : 14, .14]), [END7, 10, .16], [57.49, 16, .1]]);
  Object.assign(g.post, { bloom: .34, thr: .97, vig: .42, rad: .030 * kicks(t, T, .16) + .075 * q * (1 - ln), ca: 3 * kicks(t, T, .14) + 5 * q * (1 - ln), exp: 1 + .10 * kicks(t, T, .14) });
}
// ---- D9 二轮深渊：停转、缩拢成粉心轮廓，左侧先立起「NO」 ----
const STOP9 = 62.062, SET9 = 62.50, morph9 = t => tw(t, STOP9 + .01, SET9, E.ioCubic), rot9 = t => { const q = .62 * (SET9 - STOP9) / 2; return -Math.PI / 2 + (t < STOP9 ? q + .62 * (STOP9 - t) : q * Math.pow(1 - inv(STOP9, SET9, t), 2)); };
const NO9 = { x: 280, y: 470, size: 372, sx: .86 }; // 「NO」预出位，D10 从这里起刀
/** 画一枚「NO」：(x,y) 字心；times 给了就按人声细方框出字 */
function noWord(c, t, { x, y, rot = 0, size = 404, sx = .86, a = 1, color = '#f6fafc', times, mode = 'fill', lw = 2 }) {
  c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = a; const cs = layout({ chars: ['N', 'O'], x: 0, y: 0, size, weight: 900, sx, track: -.035, align: 'c', valign: 'mid' });
  if (times) lyric(c, t, { chars: ['N', 'O'], times, cells: cs, size, weight: 900, sx, color, life: .3, pop: .10, boxLw: 3, a }); else { c.fillStyle = c.strokeStyle = color; for (const q of cs) { c.save(); c.translate(q.x, q.y); glyph(c, q.c, size, { weight: 900, sx, mode, lw }); c.restore(); } } c.restore();
}
function pinkMist(g, k, { x, y, s } = HEART) { if (k <= 0) return; g.art('P03', { x, y, pin: [780, 785], s: s * 1.02, fill: '#ff6f8c', lod: 6, sharp: 0, a: .085 * k, blend: 'add' }); g.art('P03', { x, y, pin: [780, 785], s: s * .94, blend: 'add', a: k, u: { uGlm: k }, fx: 'float hl=pow(l,3.2); float ed=S(420.,700.,length((px-vec2(780.,760.))*vec2(1.,1.04))); c=vec3(1.,.50,.61)*hl*(.16+.62*ed)*S(.0,1.,uGlm*1.6-.6*ed)+vec3(1.,.80,.85)*pow(l,9.)*.34;' }); g.gen('uniform vec4 uH; void main(){ float r=length(P-uH.xy)/uH.z; o=vec4(vec3(1.,.50,.60)*(exp(-r*r*2.4)*.16+exp(-r*2.2)*.09)*uH.w,0.); }', { uH: [x, y, 560 * s, k] }, 'add', 'd9.mist'); }
function D9(g, t) {
  const lt = t - 60.04, lc = Math.min(lt, 2.399), mo = morph9(t), S = sink(lc), sw = 1 - tw(t, STOP9 - .05, SET9 - .05, E.ioCubic), deep = inv(60.4, STOP9, t) * (1 - tw(t, STOP9 + .04, SET9, E.ioCubic)), ax = [-.142 * Math.cos(lt * 1.25 + .3) * sw, .100 * Math.sin(lt * 1.5 + 1.1) * sw], rot = rot9(t);
  g.gen('uniform vec4 uA; void main(){ vec2 q=P-vec2(960.,540.)-uA.xy; float r=length(q); vec3 c=vec3(.012,.016,.020)*(.75+.5*fbm(P*.0022))*S(60.,900.,r); c+=vec3(.020,.028,.034)*exp(-pow((r-640.)/330.,2.))*uA.z; o=vec4(c,1.); }', { uA: [1800 * ax[0], 1800 * ax[1], 1 - .7 * mo, 0] }, 'none', 'd7.bg');
  if (deep > 0) g.gen('uniform vec4 uH; void main(){ float r=length(P-uH.xy); float br=.90+.10*sin(uT*5.2); o=vec4((vec3(1.,.36,.48)*(exp(-r*r/5200.)*.34+exp(-r/88.)*.30+exp(-r/300.)*.10)+vec3(1.,.80,.85)*exp(-r*r/420.)*.55)*uH.z*br,0.); }', { uH: [960 + 1800 * ax[0], 540 + 1800 * ax[1], deep, 0] }, 'add', 'd9.deep');
  rail(g, { S, tw: rot, ax, k: 1 - tw(t, STOP9, STOP9 + .26), lt: lt + 7 });
  pinkMist(g, tw(t, STOP9 + .1, 62.62, E.sine));
  helix(g).render(g, { lt, S, tw: rot, ax, now: rnd(lc), morph: mo, pink: deep });
  if (t > 62.33) g.ink(c => noWord(c, t, { ...NO9, times: [T8[0], T8[1]] }));
  const T = [0, 1, 2, 3].map(i => 60.04 + i * ROUND); jolt(g, [...T.map((x, i) => [x, i ? 9 : 15, .14]), [T8[0], 9, .12], [T8[1], 7, .12]]);
  Object.assign(g.post, { bloom: .34, thr: .97, vig: .42, rad: .030 * kicks(t, T, .16), ca: 3 * kicks(t, T, .14), exp: 1 + .10 * kicks(t, T, .14) });
}

// ============ D8 核心宣言：“未完成” —— 斜切施工线推不到头 ============
const OPEN8 = 57.68, DRUM = [57.862, 58.462, 59.062, 59.662], SL = .79, SN = Math.hypot(1, SL), CHIN = [1462, 412], S8 = .84, WORD8 = { chars: [...'“未完成”'], x: -14, y: 238, size: 356, weight: 900, sx: .84, track: -.012, valign: 'mid' };
/** 施工线族 y + SL·x = c：自画心一点射出 → 甩到右下 → 四记重鼓越推越短，停在下颌跟前 */
const edge8 = t => t < DRUM[0] ? lerp(1298, 2270, tw(t, OPEN8 + .012, OPEN8 + .11, E.outQuart)) : stairs(t, DRUM, [2270, 1975, 1795, 1692, 1640], .13, E.outQuart) - 5 * (t - DRUM[0]);
const cam8 = t => { const u = inv(57.68, 60.04, t); return { cx: 1300, cy: 470, x: lerp(12, -16, u), y: 0, z: 1 + .045 * u + .045 * tw(t, 59.70, 60.04, E.inCubic) }; };
const toScr = (c, m) => m.z * c + (1 - m.z) * (m.cy + SL * m.cx) + m.y + SL * m.x;
function plan8(c) { // 静态结构线：头部定位圆、中轴与眼线、比例格、尺寸线、排线
  const L = 'rgba(150,196,208,.62)', D = 'rgba(120,170,184,.34)', [hx, hy] = [1424, 232];
  for (const [r, w, a] of [[196, 1.4, L], [246, 1, D], [330, 1, D]]) ui.ring(c, hx, hy, r, w, a); c.save(); c.translate(hx, hy); c.rotate(-.27); ui.ln(c, -360, 34, 360, 34, 1, L); ui.ln(c, 0, -300, 0, 560, 1.2, L); ui.ln(c, -250, 124, 250, 124, 1, D); ui.ln(c, -196, -196, -196, 196, 1, D); ui.ln(c, 196, -196, 196, 196, 1, D); c.restore();
  c.setLineDash([16, 6, 3, 6]); ui.ln(c, 1220, 0, 1220, 1080, 1, D); ui.ln(c, 0, 462, 1500, 462, 1, D); ui.ln(c, 690, 470, 690, 1080, 1, D); c.setLineDash([]);
  for (let i = 0; i < 8; i++) ui.ln(c, -40, 1000 + i * 140, 1500 + i * 60, -210 + i * 140, 1, 'rgba(120,170,184,.15)');
  ui.ruler(c, { x: 0, y: 0, len: 1920, dir: 'h', step: 12, major: 10, s: 7, l: 18, side: 1, col: D, label: n => String(n * 10), size: 11, lcol: 'rgba(170,205,214,.6)' }); ui.ruler(c, { x: 0, y: 0, len: 1080, dir: 'v', step: 12, major: 10, s: 7, l: 18, side: 1, col: D });
  // 字高尺寸线
  for (const y of [60, 416]) ui.ln(c, 22, y, 1190, y, 1, D); ui.ln(c, 30, 60, 30, 416, 1, L); for (const [y, s] of [[60, 1], [416, -1]]) { c.fillStyle = L; c.beginPath(); c.moveTo(30, y); c.lineTo(26, y + 12 * s); c.lineTo(34, y + 12 * s); c.fill(); }
  ui.hatch(c, 72, 884, 300, 116, 11, -Math.PI / 4, 1, 'rgba(150,196,208,.34)'); c.strokeStyle = L; c.lineWidth = 1.4; c.strokeRect(72.5, 884.5, 300, 116); for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? 'rgba(200,226,233,.8)' : 'rgba(200,226,233,0)'; c.fillRect(72 + i * 43, 1012, 43, 8); } c.strokeRect(72.5, 1012.5, 301, 8);
  c.fillStyle = 'rgba(196,222,230,.85)'; mono(c, 'FIG. 049', 392, 902, { size: 15, track: .16 }); mono(c, 'SCALE 1:1', 392, 926, { size: 13, track: .14, a: .8 }); mono(c, 'STATE  INCOMPLETE', 392, 950, { size: 13, track: .14, a: .8 }); for (const [x, y] of [[600, 520], [1010, 520], [600, 860], [1190, 40]]) ui.cross(c, x, y, 13, 3, 1, L);
}
function D8(g, t) {
  if (t < OPEN8) { g.fill('#020304'); const k = tw(t, 57.60, OPEN8, E.inCubic); ember(g, 960, 540, 1 + .9 * k, t); g.ink(c => { const L = 230 * k; ui.ln(c, 960 - L, 540 + L * SL, 960 + L, 540 - L * SL, 1.6, '#ffffff'); }, { blend: 'add', gain: 1.6 }); Object.assign(g.post, { bloom: .5, vig: .42 }); return; }
  const u = inv(57.68, 60.04, t), m = cam8(t), e0 = edge8(t), e = toScr(e0, m), n = idx(t, DRUM), kd = n >= 0 ? kick(t, DRUM[n], .30, 2) : 0, prev = n >= 0 ? toScr([2270, 1975, 1795, 1692][n], m) : e, op = kick(t, OPEN8, .22, 2), up = { n: [-SL / SN, -1 / SN], d: -e / SN, f: 1 }, dn = { n: [SL / SN, 1 / SN], d: e / SN, f: 1 }, art = { x: CHIN[0], y: CHIN[1], pin: [845, 545], s: S8 };
  // —— 左上：图纸与线稿 ——
  g.gen('uniform vec4 uC,uE; float gl(vec2 p,float s,float w){vec2 q=abs(fract(p/s+.5)-.5)*s*uC.z;return S(w,w*.25,min(q.x,q.y));} void main(){ vec2 p=(P-uC.xy)/uC.z; float n=fbm(p*.0026)-.5; vec3 c=vec3(.047,.135,.178)*(1.+n*.55+(vn(p*.8)-.5)*.12); float d=(uE.x-(P.y+.79*P.x))/1.274; c*=mix(.62,1.10,exp(-max(d,0.)/760.)); c+=vec3(.31,.53,.58)*(gl(p,30.,1.1)*.075+gl(p,150.,1.35)*.17)*(.8+n); c+=vec3(.10,.17,.20)*exp(-max(d,0.)/120.)*(.6+uE.y); o=vec4(c,1.); }', { uC: [m.cx * (1 - m.z) + m.x, m.cy * (1 - m.z), m.z, 0], uE: [e, kd + op, 0, 0] }, 'none', 'd8.blue');
  g.cam2(m, () => g.tex(g.still('d8:plan', 1920, 1080, plan8, false), { a: .9, clip: up }));
  // 巨字：全描边稿线砸下；未、完随重鼓按施工线同向的前沿填红；成与后引号永远停在稿线
  const cells = layout(WORD8); cells[4].x += 40; const hitC = [0, 57.68, 57.98, 58.16, 58.46], zt = 1 + .5 * Math.pow(1 - tw(t, OPEN8 - .02, OPEN8 + .085, E.outQuart), 1), dx = lerp(-14, 14, u), fill = [stairs(t, [DRUM[1]], [0, 1], .10), stairs(t, DRUM.slice(0, 2), [0, .54, 1], .15, E.outQuart), stairs(t, DRUM.slice(2), [0, .54, 1], .15, E.outQuart)];
  const wt = c => { c.translate(600 + dx, 238); c.scale(zt * (1 + .018 * u), zt * (1 + .018 * u)); c.translate(-600, -238); };
  g.ink(c => { wt(c);
    for (const q of cells) { const on = clamp((t - hitC[q.i]) / .05), hot = kick(t, hitC[q.i], .22); c.save(); c.translate(q.x, q.y); c.globalAlpha = lerp(.62, 1, on); c.strokeStyle = '#dff2f7'; glyph(c, q.c, 356, { weight: 900, sx: .84, mode: 'stroke', lw: 3 + 3.4 * hot }); if (q.i && q.i < 4 && t - hitC[q.i] < .34 && on > 0) { const k = (t - hitC[q.i]) / .34; c.globalAlpha = 1 - k * k; frame(c, 0, 0, q.w * .99, 356, E.outCubic(clamp(k)), 2.6); } c.restore(); }
    // 圆规：成的定位圆一鼓一段，永远合不上
    const q3 = cells[3], q4 = cells[4], sweep = stairs(t, [58.16, ...DRUM.slice(1)], [0, 118, 196, 262, 306], .22, E.outQuart) * Math.PI / 180, R = 212, a0 = -Math.PI * .62, a1 = a0 + sweep;
    if (t > 58.16) { c.strokeStyle = 'rgba(200,232,240,.30)'; c.lineWidth = 1; c.setLineDash([5, 8]); c.beginPath(); c.arc(q3.x, q3.y, R, 0, TAU); c.stroke(); c.setLineDash([]); ui.ring(c, q3.x, q3.y, R, 2.2, '#e6f6fa', a0, a1); ui.cross(c, q3.x, q3.y, 250, 0, 1, 'rgba(180,216,226,.42)'); const X = q3.x + Math.cos(a1) * R, Y = q3.y + Math.sin(a1) * R; ui.ln(c, q3.x, q3.y, X, Y, 2.4, C.red); c.fillStyle = C.red; c.save(); c.translate(X, Y); c.rotate(a1); c.beginPath(); c.moveTo(0, 0); c.lineTo(-19, -6); c.lineTo(-19, 6); c.fill(); c.restore(); ui.dot(c, q3.x, q3.y, 5, C.red); ui.ring(c, q3.x, q3.y, 11, 1.4, C.red);
      c.save(); c.translate(q3.x + Math.cos(a1) * R * .54, q3.y + Math.sin(a1) * R * .54); const fl = Math.cos(a1) < 0 ? Math.PI : 0; c.rotate(a1 + fl); c.fillStyle = 'rgba(9,26,34,.9)'; c.fillRect(-42, -27, 84, 21); c.fillStyle = C.redHot; mono(c, 'R 212.0', 0, -11, { size: 15, align: 'c', track: .06, weight: 700 }); c.restore(); }
    if (t > 58.46) { const k4 = tw(t, 58.46, 58.62), r4 = 58, a4 = -2.2 + 4.6 * k4 + .14 * Math.max(0, t - 58.6), qy = q4.y - 118; ui.ring(c, q4.x - 6, qy, r4, 1.8, '#e6f6fa', -2.2, a4); ui.ln(c, q4.x - 6, qy, q4.x - 6 + Math.cos(a4) * r4, qy + Math.sin(a4) * r4, 2, C.red); ui.dot(c, q4.x - 6, qy, 3.5, C.red); }
  });
  g.ink(c => { wt(c); for (const i of [0, 1, 2]) { const f = fill[i]; if (f <= 0) continue; const q = cells[i], x0 = q.x - q.w * .5 - 8, x1 = q.x + q.w * .5 + 8, y0 = q.y - 188, y1 = q.y + 188, cf = lerp(y1 + SL * x1 + 6, y0 + SL * x0 - 6, i ? f : 1), hf = i ? kick(t, DRUM[(i - 1) * 2 + (f > .54 ? 1 : 0)], .24) : 0; c.save(); c.globalAlpha = i ? 1 : f; c.save(); c.beginPath(); const at = X => cf - SL * X; if (!i) c.rect(-60, 0, 400, 500); c.moveTo(x0, Math.max(y0, at(x0))); c.lineTo(x0, at(x0)); c.lineTo(x1, at(x1)); c.lineTo(x1 + 4, y1 + 400); c.lineTo(x0, y1 + 400); c.closePath(); c.clip(); c.translate(q.x, q.y); c.fillStyle = C.red; glyph(c, q.c, 356, { weight: 900, sx: .84 }); c.restore();
      if (i && f < 1 || hf > 0) { c.globalCompositeOperation = 'source-atop'; c.strokeStyle = hf > .02 ? '#ffffff' : '#ffd7da'; c.lineWidth = 5 + 16 * hf; c.beginPath(); c.moveTo(x0, at(x0)); c.lineTo(x1, at(x1)); c.stroke(); } c.restore(); } }, { fx: 'c*=1.+(vn(scr*.55)-.5)*.16+(fbm(scr*vec2(.011,.05))-.5)*.20;' });
  // 人物：线稿 G07（先用图纸色垫住身形），过线即上色 M11
  g.cam2(m, () => {
    g.art('M11', { ...art, fill: '#0b2029', a: .86, clip: up, fade: [.10, 0, 0, 0] });
    g.art('G07', { ...art, fill: '#ffffff', a: 1, clip: up, fade: [.10, 0, 0, 0], u: { uE: [e, kd, 0, 0] }, fx: 'float ck=vn(px*.62)*.6+vn(px*1.7)*.4; float al=S(.20,.86,a); a=al*(.74+.42*ck)+(a-al*.8)*.16; float dl=(uE.x-(scr.y+.79*scr.x))/1.274; c=mix(vec3(.80,.93,.97),vec3(1.),S(180.,0.,dl))*(1.+.7*uE.y*exp(-max(dl,0.)/70.));' });
  });
  // —— 右下：完成的一侧，干净暗底 ——
  g.gen('uniform vec4 uE; void main(){ float d=((P.y+.79*P.x)-uE.x)/1.274; float a=S(-.7,.7,d); vec3 c=vec3(.016,.020,.025)*(.8+.6*fbm(P*.0022)); c+=vec3(.125,.160,.185)*exp(-max(d,0.)/230.)*(.75+.8*uE.y); c+=vec3(.030,.038,.046)*S(1100.,100.,length(P-vec2(1560.,820.))); c*=1.+(vn(P*.6)-.5)*.10; o=vec4(c*a,a); }', { uE: [e, kd, 0, 0] }, 'over', 'd8.dark');
  g.cam2(m, () => g.art('M11', { ...art, clip: dn, fade: [.08, 0, 0, 0], exp: 1.02, con: 1.07, sat: .96, keep: 1, shadow: { x: 26, y: 22, b: 60, a: .0 }, rim: { c: '#eef8fc', w: 6, k: .55, dir: [-.6, -1] }, u: { uE: [e, kd, 0, 0] }, fx: 'float dl=((scr.y+.79*scr.x)-uE.x)/1.274; c*=mix(.70,1.,exp(-max(dl-160.,0.)/620.)); c+=vec3(.80,.93,1.)*(l*.5+.10)*exp(-max(dl,0.)/46.)*(.35+uE.y*1.5);' }));
  // 新铺条：刚推过去的一带闪一下猩红
  if (kd > 0) g.gen('uniform vec4 uE; void main(){ float q=P.y+.79*P.x; float d=(q-uE.x)/1.274,wd=(uE.y-uE.x)/1.274; float in_=S(-1.,1.,d)*S(1.,-1.,d-wd); float st=.55+.45*step(.42,fract(d/15.)); float f=mix(1.,.25,sat(d/max(wd,1.))); o=vec4(vec3(1.,.045,.10)*in_*st*f*uE.z,0.); }', { uE: [e, prev, .95 * kd, 0] }, 'add', 'd8.strip');
  // 施工线：线稿一侧带刻度，三枚猩红校对标
  const ext = tw(t, OPEN8, OPEN8 + .07, E.outExpo);
  g.gen('uniform vec4 uE; void main(){ float q=P.y+.79*P.x,d=(q-uE.x)/1.274; float al=(P.x-960.)*1.274-(d*.62); float run=S(uE.z*1500.,uE.z*1500.-120.,abs(al)); float w=2.6+6.*uE.y; float core=S(w+1.,w-1.,abs(d)); vec3 c=vec3(.95,.99,1.)*core*(1.35+1.6*uE.y)+vec3(.45,.80,.90)*(exp(-abs(d)/9.)*.40+exp(-abs(d)/60.)*(.05+.40*uE.y)); o=vec4(c*run,core*run); }', { uE: [e, Math.max(kd, op), ext, 0] }, 'over', 'd8.line');
  const pct = Math.round(stairs(t, DRUM, [12, 43, 59, 67, 71], .22, E.outQuart));
  g.ink(c => { c.save(); c.translate(0, e); c.rotate(-Math.atan(SL)); // 局部坐标：x 沿线向右上，y 负侧=线稿侧
    const sh = -26 * (n + 1) + 60; c.globalAlpha = ext; c.strokeStyle = '#d6edf3'; c.lineWidth = 1.2; c.beginPath(); for (let i = -20; i < 190; i++) { const x = i * 14 + sh; c.moveTo(x, -6); c.lineTo(x, i % 10 ? (i % 5 ? -15 : -22) : -32); } c.stroke(); c.fillStyle = '#d6edf3'; for (let i = 0; i < 19; i++) mono(c, String(i * 10).padStart(3, '0'), i * 140 + sh + 6, -24, { size: 12, track: .06, a: .85 });
    const s0 = (e - 1080) / SL * SN, s1 = 1920 * SN; for (const [i, f] of [.13, .52, .86].entries()) { const X = lerp(s0, s1, f); c.fillStyle = C.red; c.save(); c.translate(X, 0); const z = 1 + .35 * kd; c.scale(z, z); c.fillRect(-8, -40, 16, 80); c.fillRect(-58, -9, 40, 18); if (i === 1) c.fillRect(18, -9, 40, 18); c.restore(); }
    c.fillStyle = '#f4fbfd'; mono(c, `COMPLETE ${String(pct).padStart(3, '0')}%`, lerp(s0, s1, .20) + 20, -48, { size: 20, track: .12, weight: 700 }); c.restore(); });
  // 后半句：逐字先出稿线，随即填成冷白
  g.ink(c => { const o = { size: 142, weight: 900, sx: .87, track: -.02, color: '#f6fbfd', life: .34, pop: .08, lw: 2.6, id: 'd6', per: (q, dt) => ({ mode: dt < .125 ? 'stroke' : 'fill', dx: dx * .7 }) }; lyric(c, t, { ...o, from: 5, to: 12, x: 68, y: 580 }); lyric(c, t, { ...o, from: 12, to: 16, x: 68, y: 744 }); });
  jolt(g, [[OPEN8, 40, .3], ...DRUM.map((T, i) => [T, 26 - 4 * i, .22, -.66])], 6);
  Object.assign(g.post, { bloom: .42, thr: .95, vig: .30, ca: 5 * Math.max(op, kd * .7), rad: .05 * kick(t, OPEN8, .12), rc: [960, 540] });
  const bar = [SL / SN, 1 / SN, e / SN]; flare(g, OPEN8, 1, .17, { line: bar, r: 620, ex: .9, white: .97 }); DRUM.forEach((T, i) => flare(g, T, .42 - .04 * i, .10, { line: bar, r: 210, ex: .22 }));
}

// ============ D10 挥空：「NO」贴着心尖抡过去，心却自己裂了 ============
const SWING = [62.80, 62.968], CRACK = 63.262, ARC = .000845, TIPY = HEART.y + (1168 - 785) * HEART.s; // 心尖 y
/** 「NO」的刀路：先往回一蓄，沿下摆弧横抡，停在右侧上扬 */
function no10(t) {
  if (t < SWING[0]) { const k = tw(t, 62.66, SWING[0], E.ioCubic); return { x: NO9.x - 58 * k, y: NO9.y - 34 * k, rot: -.15 * k, s: 1 + .03 * k, v: 0 }; }
  const u = clamp((t - SWING[0]) / (SWING[1] - SWING[0])), k = 1 - Math.pow(1 - u, 3.2), x = lerp(NO9.x - 58, 1604, k), yA = 836 - ARC * (x - 960) * (x - 960), y0 = lerp(NO9.y - 34, yA, clamp(k * 5)), r = Math.atan(-2 * ARC * (x - 960)) * .42, e = tw(t, SWING[1] - .06, SWING[1] + .30, E.outCubic);
  return { x: x + 18 * e, y: lerp(y0, 430, e), rot: lerp(lerp(-.15, r, clamp(k * 6)), -.105, e), s: 1 + .05 * Math.sin(Math.PI * u), v: u < 1 ? Math.pow(1 - u, 1.6) : 0 };
}
function D10(g, t) {
  const z = .985 + .02 * inv(62.66, 63.26, t) + .06 * tw(t, CRACK, CRACK + .10, E.outExpo) + .008 * inv(63.26, 63.56, t), br = t >= CRACK, kc = kick(t, CRACK, .20, 2), out = tw(t, 62.665, 62.98, E.outCubic), pass = Math.exp(-Math.pow((t - 62.838) / .034, 2)), n = no10(t), dim = br ? lerp(1, .34, tw(t, CRACK, CRACK + .10)) : 1;
  g.gen('uniform vec4 uH; void main(){ float r=length((P-uH.xy)*vec2(1.,1.15)); vec3 c=vec3(.0085,.010,.013)*(.7+.6*fbm(P*.0022)); c+=vec3(.060,.022,.029)*exp(-r*r/360000.)*uH.z; o=vec4(c,1.); }', { uH: [HEART.x, HEART.y, 1 + 2.2 * kc, 900] }, 'none', 'd10.bg');
  g.save(); g.translate(HEART.x, HEART.y); g.scale(z); g.translate(-HEART.x, -HEART.y);
  heart(g, { id: br ? 'P04' : 'P03', ...HEART, s: HEART.s * lerp(.955, 1, tw(t, 62.66, 62.74, E.outQuart)), halo: .55 + .9 * kc + .2 * (br ? 1 : 0), seam: br ? .8 + .5 * kc : 0, exp: 1 + .10 * kc, art: { rim: { c: '#eaf8fd', w: 12, k: 1.7 * pass + .12, dir: [clamp((n.x - 960) / 500, -1, 1), 1] }, u: { uCl: [pass, n.x] }, fx: 'c+=vec3(.75,.93,1.)*uCl.x*exp(-pow((scr.x-uCl.y)/210.,2.))*S(430.,700.,scr.y)*(.18+.6*l);' } });
  heartBurst(g, HEART.x + 6, HEART.y - 4, kc);
  // 刀路留下的空气刻痕：弧线外侧逐字
  const ck = { size: 158, weight: 900, sx: .92 }, chs = line('d8').chars.slice(2, 7);
  g.ink(c => {
    const pos = chs.map((ch, i) => { const s = (i - 2) * 150 + (i > 2 ? -10 : 0), X = 960 + s, Y = 934 - ARC * .92 * s * s; return { c: ch, i, k: 1, x: X, y: Y, w: 146, h: 158, r: Math.atan(-2 * ARC * .92 * s) * .9 }; });
    const da = tw(t, SWING[0], SWING[1], E.ioCubic); if (da > 0) { c.globalAlpha = .55 * dim * (1 - .45 * tw(t, 63.0, 63.3)); c.strokeStyle = '#cfe6ee'; c.lineWidth = 1.2; c.beginPath(); for (let i = 0; i <= 60; i++) { const X = lerp(330, lerp(330, 1590, da), i / 60), Y = 1034 - ARC * .86 * (X - 960) * (X - 960); i ? c.lineTo(X, Y) : c.moveTo(X, Y); } c.stroke(); c.globalAlpha = 1; }
    lyric(c, t, { chars: chs, times: T8.slice(2, 7), cells: pos, ...ck, color: '#f3f8fa', a: dim, life: .3, pop: .12, per: q => ({ rot: pos[q.i].r }) });
    // 心尖与刀锋之间的间隙尺寸
    const gk = tw(t, 62.84, 62.90), gf = 1 - tw(t, 63.24, 63.36); if (gk > 0 && gf > 0) { const y0 = TIPY + 2, y1 = TIPY + 15; c.globalAlpha = gf; c.strokeStyle = '#e9f7fc'; c.lineWidth = 1; c.beginPath(); c.moveTo(976, y0); c.lineTo(976 + 150 * gk, y0); c.moveTo(976, y1); c.lineTo(976 + 150 * gk, y1); c.moveTo(1078, y0 - 30); c.lineTo(1078, y0); c.moveTo(1078, y1); c.lineTo(1078, y1 + 30); c.stroke(); c.fillStyle = '#e9f7fc'; for (const [y, s] of [[y0, -1], [y1, 1]]) { c.beginPath(); c.moveTo(1078, y); c.lineTo(1074, y + 8 * s); c.lineTo(1082, y + 8 * s); c.fill(); } mono(c, 'GAP 0.4', 1140, y1 - 1, { size: 15, track: .1, a: gk }); }
  });
  g.restore();
  // 字圈残留一瞬，向外散开
  if (out < 1) { const k = out; helix(g).render(g, { lt: 2.62, S: 4, tw: -Math.PI / 2, now: 3, morph: 1, a: Math.pow(1 - k, 1.5), cam: pixelCam(960, 440, 1050 * k) }); }
  // 刀光与残影
  slash(g, { t0: SWING[0] + .004, a: [212, 520], b: [1700, 452], dur: .15, hold: .02, fade: .28, w: 46, bend: 336, core: '#ffffff', edge: '#8fd0e6', gain: 1.35, seed: 4 });
  g.ink(c => { if (n.v > .02 || t < SWING[1] + .1) for (let j = 7; j >= 1; j--) { const q = no10(t - j * .0085); if (t - j * .0085 < SWING[0] - .01) continue; noWord(c, t, { ...q, size: NO9.size * q.s, sx: NO9.sx, a: .20 * (1 - j / 8) * dim, color: '#cfeaf4' }); } noWord(c, t, { ...n, size: NO9.size * n.s, sx: NO9.sx, a: dim, color: '#f6fafc', times: t < 62.80 ? [T8[0], T8[1]] : undefined }); }, { blur: n.v > .3 ? [26 * n.v, 0] : undefined });
  jolt(g, [[62.835, 13, .16, 0], [SWING[1], 10, .14], [CRACK, 16, .22]], 3);
  Object.assign(g.post, { bloom: .46, vig: .40, ca: 4 * n.v + 4 * kc }); flare(g, CRACK, .20, .12, { at: [HEART.x, HEART.y], c: [1, .42, .52], r: 640, ex: .12 });
}

// ============ D11 回手一斩：重光轨劈错「NO」，心从里向外绽开 ============
const CUT = 63.56, BLOOM = 64.762, CK = -.4177, CB = 978, CA = Math.atan(CK), CD = [Math.cos(CA), Math.sin(CA)], CN = [-Math.sin(CA), Math.cos(CA)], cutY = x => CB + CK * x; // 切线 y = CB + CK·x；CN 指向切线下方
/** 不让晶片压住「爱の中で」 */
const clear11 = i => { const p = pose(i, { ...HEART11, k: .34, seed: 1 }); const d = (p.x) * CN[0] + (p.y - CB) * CN[1]; return !(d > -40 && d < 230 && p.x > 330 && p.x < 1060); };
function D11(g, t) {
  const z = lerp(.972, 1, inv(CUT, 65.0, t)), k1 = kick(t, CUT, .30, 2), k2 = kick(t, BLOOM, .34, 2), bl = t >= BLOOM, still = inv(63.75, BLOOM, t), seam = bl ? 1 : .30 + .22 * still + .72 * still * still * still, H = HEART11, gapv = 5 * tw(t, CUT + .045, CUT + .12, E.outExpo) + 7 * tw(t, BLOOM, BLOOM + .08, E.outExpo), off = 9 * tw(t, CUT + .045, CUT + .12, E.outExpo) + 21 * tw(t, BLOOM, BLOOM + .09, E.outExpo) + .8 * still;
  const id = t < CUT + .045 ? 'P04' : bl ? 'P06' : 'P05';
  g.gen('uniform vec4 uH,uL; void main(){ float r=length((P-uH.xy)*vec2(1.,1.1)); vec3 c=vec3(.0085,.010,.013)*(.7+.6*fbm(P*.0022)); c+=vec3(.082,.030,.040)*exp(-r*r/420000.)*uH.z; float d=dot(P-vec2(0.,uL.w),uL.xy); c+=vec3(.20,.012,.025)*exp(-abs(d)/90.)*uL.z; o=vec4(c,1.); }', { uH: [H.x, H.y, .6 + .8 * seam + 2.4 * k2, 0], uL: [CN[0], CN[1], .55 * k1 + .75 * k2 + .10, CB] }, 'none', 'd11.bg');
  g.cam2({ cx: H.x, cy: H.y, z }, () => {
    // 冷白「NO」：沿切口错开、悬空
    const w = g.inkTex(c => { noWord(c, t, { x: 1442, y: 424, size: 640, sx: .84, color: '#ffffff' }); }), sD = CN[0] * H.x + CN[1] * H.y, cd = z * (CN[1] * CB) + (1 - z) * sD;
    for (const s of [-1, 1]) { const dx = -CD[0] * off * s + CN[0] * gapv * .5 * s, dy = -CD[1] * off * s + CN[1] * gapv * .5 * s, m = g.m; g.save(); g.m = [1, 0, 0, 1, 0, 0]; g.tex(w, { x: 960 + dx, y: 540 + dy, clip: { n: [CN[0] * s, CN[1] * s], d: (cd + gapv * .5 * s) * s, f: 1.1 }, u: { uC: [CN[0], CN[1], cd + gapv * .5 * s, s], uK: [k1, k2, still, 0] }, fx: 'float dc=abs(dot(scr,uC.xy)-uC.z); float lo=S(210.,860.,scr.y); vec3 b=mix(vec3(.955,.985,1.),vec3(.52,.60,.66),lo*.8); b*=.93+.07*vn(scr*.7); b=mix(b,vec3(1.,.20,.26),exp(-dc/(7.+46.*max(uK.x,uK.y)))*(.55+.45*max(uK.x,uK.y))); c=b*a;' }); g.restore(); g.m = m; }
    heart(g, { id, ...H, halo: .45 + .35 * seam + 1.1 * k2 + .25 * k1, seam: bl ? .42 + .8 * k2 : seam, exp: 1 + .08 * k1, art: { rim: { c: '#ff5a68', w: 9, k: .9 * k1 + .55 * k2, dir: [.35, 1] } } });
  });
  // 切缝：一线猩红；末拍再燃
  const lin = z * CB + (1 - z) * (H.y - CK * H.x);
  g.gen('uniform vec4 uL,uK; void main(){ float d=dot(P-vec2(0.,uL.w),uL.xy), s=P.x/1920.; float w=1.5+uK.y*7.*S(1.,.3,abs(s-.5)*2.); float core=exp(-pow(d/w,2.)); float fl=.86+.14*vn(vec2(P.x*.02,uT*22.)); float ed=S(0.,.10,s)*S(1.,.93,s); vec3 c=vec3(1.,.06,.12)*(core*1.15+exp(-abs(d)/10.)*.30+exp(-abs(d)/46.)*(.06+.26*uK.y))*fl; c+=vec3(1.,.85,.86)*exp(-pow(d/(.8+w*.34),2.))*(.30+1.5*uK.y); o=vec4(c*uK.x*mix(ed,1.,uK.y),0.); }', { uL: [CN[0], CN[1], 0, lin], uK: [tw(t, CUT + .03, CUT + .09) * (.80 + .4 * k2), Math.max(.6 * k1, k2), 0, 0] }, 'add', 'd11.seam');
  slash(g, { t0: CUT - .012, a: [2040, cutY(2040)], b: [-120, cutY(-120)], dur: .095, hold: .05, fade: .24, w: 62, core: '#ffffff', edge: '#ff1f34', gain: 2.0, seed: 9 }); slash(g, { t0: BLOOM - .008, a: [2040, cutY(2040)], b: [-120, cutY(-120)], dur: .07, hold: .04, fade: .20, w: 40, core: '#ffffff', edge: '#ff1f34', gain: 1.5, seed: 5 });
  g.ink(c => { sparks(c, t, [{ t0: CUT + .02, n: 15, x: 1250, y: cutY(1250), v: [120, 900], ang: 2.2, spread: 1.0, life: [.18, .60], g: 260, drag: 3.4, seed: 8, w: 1.7 }, { t0: CUT + .012, n: 13, x: 1640, y: cutY(1640), v: [120, 800], ang: 2.2, spread: 1.0, life: [.18, .62], g: 260, drag: 3.4, seed: 12, w: 1.6 }], { hot: '#ffffff', mid: '#ff5a66', cold: C.red }); }, { blend: 'add', gain: 1.8 });
  // 「爱の中で」：挂在切缝下沿，随切口倾斜
  g.cam2({ cx: H.x, cy: H.y, z }, () => g.ink(c => { const P0 = [396, cutY(396)], adv = [0, 196, 352, 508], sz = [232, 160, 172, 160], cells = line('d8').chars.slice(7, 11).map((ch, i) => { const h = 26 + sz[i] * .52, a = 40 + adv[i]; return { c: ch, i, k: sz[i] / 160, x: P0[0] + CD[0] * a + CN[0] * h, y: P0[1] + CD[1] * a + CN[1] * h, w: sz[i] * .94, h: sz[i] }; });
    lyric(c, t, { chars: line('d8').chars.slice(7, 11), times: T8.slice(7, 11), cells, size: 160, weight: 900, sx: .94, color: '#f4f8fa', life: .34, pop: .12, a: bl ? lerp(1, .82, tw(t, BLOOM, BLOOM + .1)) : 1, per: () => ({ rot: CA }) }); }));
  if (bl) crystals(g, { ...H, k: petalK(t), n: 26, seed: 1, lit: 1.05 + .5 * k2, only: clear11 });
  heartBurst(g, H.x + 34, H.y - 34, k2, 1.22);
  jolt(g, [[CUT, 38, .30, CA], [BLOOM, 30, .28, CA]], 7);
  // 镜尾：光核一口气涨满整幅，末帧到冷白，交给 E1
  const wf = inv(65.004, 65.048, t); if (wf > 0) g.gen('uniform vec4 uH; void main(){ float r=length(P-uH.xy),k=uH.z; float v=k*k*3.2*exp(-r/(140.+2900.*k*k)); vec3 c=mix(vec3(1.,.60,.70),vec3(.955,.985,1.),S(.35,1.1,v+k*.35)); o=vec4(c*v,0.); }', { uH: [H.x + 34, H.y - 34, wf, 0] }, 'add', 'd11.out');
  Object.assign(g.post, { bloom: .48, vig: .38, ca: 6 * Math.max(k1, k2 * .8), rad: .035 * kick(t, BLOOM, .12), rc: [H.x, H.y] });
  flare(g, CUT, .95, .15, { line: [CN[0], CN[1], CN[1] * lin], c: [1, .20, .27], r: 430, ex: .6, white: .93 }); flare(g, BLOOM, .30, .14, { at: [H.x + 34, H.y - 34], c: [1, .46, .57], r: 760, ex: .24 });
  const wh = inv(65.036, 65.056, t); if (wh > 0) g.post.flash = [.955, .985, 1, wh];
}

export default [
  { id: 'D1', t0: 45.86, t1: 48.86, art: ['M22'], render: D1 },
  { id: 'D2', t0: 48.86, t1: 49.46, art: ['M22', 'D09', 'D10'], render: D2 },
  { id: 'D3', t0: 49.46, t1: 50.66, art: ['M23'], render: D3 },
  { id: 'D4', t0: 50.66, t1: 53.14, art: ['P02'], render: D4 },
  { id: 'D5', t0: 53.14, t1: 54.26, art: ['R01', 'R02'], render: D56 },
  { id: 'D6', t0: 54.26, t1: 55.06, art: ['R01', 'R02', 'R03', 'R04'], render: D56 },
  { id: 'D7', t0: 55.06, t1: 57.56, art: [], render: D7 },
  { id: 'D8', t0: 57.56, t1: 60.04, art: ['M11', 'G07'], render: D8 },
  { id: 'D9', t0: 60.04, t1: 62.66, art: ['P03'], render: D9 },
  { id: 'D10', t0: 62.66, t1: 63.56, art: ['P03', 'P04'], render: D10 },
  { id: 'D11', t0: 63.56, t1: 65.06, art: ['P04', 'P05', 'P06'], render: D11 },
];
