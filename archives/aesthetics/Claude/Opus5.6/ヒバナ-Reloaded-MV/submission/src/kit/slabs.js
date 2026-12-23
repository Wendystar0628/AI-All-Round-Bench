// 三块斜立巨碑：Y01 暗碑冷白线刻 / Y02 冷白碑负片墨线 / Y03 暗碑粗网点（可由外向内溶成连续色调）。
// 真实三维：同一束左前上方硬光、湿地倒影、砸落的立体假名、前景负片小框、极远处的空心大「心」。碑面坐标用插画像素（1536 见方 = 4 米）。
import { THREE, hex } from '../core/gfx.js';
import { rng, clamp, lerp, inv, E, TAU } from '../core/time.js';
import { mono, serif, font } from '../core/type.js';
import { getArt } from '../core/assets.js';
import { makeCam, project } from '../core/stage3d.js';
import { Mirror, std, box, env, TILE, texs } from './mat.js';
import { glyphGeo } from './glyph3d.js';
import { DRY, NOISE } from './stroke.js';
import { reg } from './ui.js';

const W = 4, D = .95, Y0 = -3.9, Y1 = 4.3, AY = .1, STEP = [-7.7, -4.4];   // 碑宽、厚、底、顶、画心高、相邻两碑的错位
export const at = i => [STEP[0] * i, 0, STEP[1] * i];
/** 插画像素 → 第 i 块碑面上的世界坐标 */
export const onSlab = (i, px, py, z = 0) => { const o = at(i); return [o[0] + px / 384 - 2, AY + 2 - py / 384, o[2] + z]; };

// ---- 分色版：由线稿分区得到的矢量轮廓（768 网格，差分编码），三张脸共用 ----
const MASK = { skin: ["s#n13%773+aa'#77/)+-+%39#1)/;9%++)+G/5$='%%1))#S9M,;()-C45.E65'-#5(147%Q''$111#145P;k&7*+%G('0%4.*#(*$..0*$008,,,$6(032',<<&#648&*,H4@64:#:66,644&#<@($&6&&#8',(*#.),%08F#6KV+])0-R+0+#/3'51=5U31+715)35=+95;%+))+$+,#*+*+$-.$0)*#,&*#L(2#45@#,+*%0)*'kB).", "liwI/%3-5'1+G(/+?C%5+7#1/=/-+;#k;(7@^()k0#l,#'8-8%k0&,+4,D$8).)&%*;@)8/.+$", "vgxC7#53-33/'75?=3+-3%7+K*?<#&/.'#OL?&/)/3-'EK1A37#?#k5ml#$0.4#428&2*.%0(*#0*.(6((#,(..0&8(,#,"], hair: ["qE#mC#'+31#'31=I'5+/,C#-AQ)'-;9C&C)1)'/C7G%7+1%C&'8%(7$A''#kk*-J#&&%<.4&>.0$*:8(.#0*0***$22&#66&#__2*666#,3&kC(+$1*+#-4A#5)3#M'+#-(+%1,/*%*+$/,+,($*.00B,.0@(&2D204T0<(8,.,%(/,S(1*^JW#79G#+*3#/)+&-#9'''987$3*/'K#5(+'Q:AP3.-8-@#&'#-)/$333$1+313'#?='7=-)+3+G%+'''%?IG'1/-1=++5O#-)/#1&'#?*/#)(-87</63:+.;kV#14?f#k:(600.<$:(,&8<>.*F)0*4&2,.$PQ*%./(9:A$+('(/%9-E*5'-$k1,9&9kJ##np7<-@#.&&#P+4#89k,)F+4/])*)k&&&(kP#N'&$V+>'H),%05D/4?@/%+)%16g#-0S#3315O++3'CC+#7B#4?X-J+,&B%6&(#.9T#*,0#*3@%01:$.CD'.IH'#127.)*Q:%&?.=#9+3#", "wK+Q'''-#C/CA-=--%-+/1k#)-)=-g)k9)5)camW/I-c-;+G+3#31?)A-1#nY26*66:&,22,&.2.(>'>?61./#'>=@+,#(&<&>:,&4>&62.,2428#$6.2%2.6(4#0*,+0'J1Z?k(+.3$)()2#F)HV&<0:8:$$0*.#(3>A$567.9<'k,-N#Z(2+*7#-2'k,%0),#((*%<(4#>+,#,,J#B)*3*#,.@H<&>*(>&46#<C#70", "ueqSK#''&'D'"], cloth: ["u9uC+#C3)+%?)-%;/?#-17/++1#1)5/7$3/3#3')(-#-)-'9/1)/#-/5#++/#1)+$1+/'339#5))+7#)lD#k_#*k6'21:7]12#0*<%@&:(.*(.<00,60,$>#*3.1#G,c@78$,00", "qouc9'''9#)1%7--3)75+%/1%/))$M/7'3+-&M(7#1)+#-HO&32/.;&98W.Ml>#T#%*-27(+*/&'(;,;81>#>'&#06].2&.8:&0HF$>3(?$?#+)5$).%23,/4-*#&-*+:'R"], tie: ["s;vy+#5/+#-(+%37%+11/=+))/';$A+=#1036^0;&3+k7_#kF#/L9V'8/:3.'2IN#,(*#0)6'L*,&2.6"], orn: ["tQ#l7##;))%C33?'+)'?I=/A#-2+(+#C-K#-*-#?)5$=)+*A&k-,36#*+)3#[,O&k-8=&#:701>$&02>#PE$'(&&J#$*K#+,#kj&&%@)69$'&$B*0$66F.B(&(0'B8B,:(&@P#,-B*.&4<H20#&20", "mAke1%IK7%%-0;$12A#+-1#+8U#/')$7'C*-,K>Y#5,/&1()*#*,,(02.$.,4N20#21R#,7f$0*(*#$*MV5f#,+*", "omru)%55#'A='/=?#;/5G=I5--*9*+0+*$6$<'(&J&2*8<4(*.2&#8&2#()*&]+.%2"], neck: ["u3t/7#'+$;8?%Q''$111#145P;k&7*+%G('0%4.*#(*$.&$*.*$642(.0#2(032%*I67#E/7&eb#&74),7&"] };
let PATH = null;
function paths() {
  if (PATH) return PATH; const CH = []; for (let i = 35; i < 127; i++) if (i !== 92 && i !== 96) CH.push(i); const B = CH.length, ix = new Map(CH.map((c, i) => [c, i])); PATH = {};
  for (const k in MASK) { const p = new Path2D(); for (const s of MASK[k]) { let i = 0, x = 0, y = 0, n = 0; const num = () => { let v = ix.get(s.charCodeAt(i++)); if (v >= B - 20) v = B - 20 + (v - (B - 20)) * B + ix.get(s.charCodeAt(i++)); return v & 1 ? -((v + 1) >> 1) : v >> 1; }; while (i < s.length) { x += num(); y += num(); n++ ? p.lineTo(x * 2, y * 2) : p.moveTo(x * 2, y * 2); } p.closePath(); } PATH[k] = p; }
  return PATH;
}
/** 分色掩模：R 头发 G 皮肤 B 其余 */
const maskTex = g => g.still('slab.mask', 1536, 1536, c => { const P = paths(); c.fillStyle = '#000'; c.fillRect(0, 0, 1536, 1536); for (const [k, col] of [['cloth', '#00f'], ['tie', '#00f'], ['orn', '#00f'], ['skin', '#0f0'], ['neck', '#0f0'], ['hair', '#f00']]) { c.fillStyle = c.strokeStyle = col; c.lineWidth = 3; c.lineJoin = 'round'; c.fill(P[k], 'evenodd'); c.stroke(P[k]); } });
/** 连续色调版：同一束左上硬光下的明暗（刘海投影、眼窝、发流高光、虹膜），墨线另压 */
const toneTex = g => g.still('slab.tone', 1536, 1536, c => {
  const P = paths(), v = (x, a = 1) => { const q = Math.round(clamp(x) * 255); return `rgba(${q},${q},${q},${a})`; }, lg = (x0, y0, x1, y1, ...s) => { const l = c.createLinearGradient(x0, y0, x1, y1); s.forEach(([k, x]) => l.addColorStop(k, v(x))); return l; }, R = rng(11);
  const bgd = c.createRadialGradient(470, 330, 80, 600, 620, 1200); bgd.addColorStop(0, v(.30)); bgd.addColorStop(.55, v(.17)); bgd.addColorStop(1, v(.08)); c.fillStyle = bgd; c.fillRect(0, 0, 1536, 1536);
  const put = (k, f) => { c.fillStyle = c.strokeStyle = f; c.lineWidth = 4; c.lineJoin = 'round'; c.fill(P[k], 'evenodd'); c.stroke(P[k]); };
  put('cloth', lg(560, 1040, 1180, 1536, [0, .93], [.5, .84], [1, .56])); put('tie', lg(760, 1160, 900, 1536, [0, .36], [1, .18])); put('orn', lg(150, 130, 1200, 700, [0, .30], [1, .20])); put('skin', lg(470, 560, 1040, 960, [0, .97], [.5, .925], [1, .78])); put('neck', lg(720, 980, 980, 1100, [0, .50], [1, .70])); put('hair', lg(330, 40, 1180, 1250, [0, .60], [.35, .47], [1, .30]));
  // 皮肤：刘海的硬投影 + 眼窝 + 右颊转折 + 鼻、唇
  c.save(); c.clip(P.skin, 'evenodd'); c.globalCompositeOperation = 'multiply';
  c.save(); c.filter = 'blur(2.5px)'; c.translate(17, 34); c.fillStyle = v(.655); c.fill(P.hair, 'evenodd'); c.restore(); c.save(); c.filter = 'blur(22px)'; c.translate(12, 30); c.fillStyle = v(.84); c.fill(P.hair, 'evenodd'); c.restore();
  c.save(); c.filter = 'blur(5px)'; c.fillStyle = v(.72); c.beginPath(); c.moveTo(1030, 560); c.quadraticCurveTo(985, 660, 984, 742); c.quadraticCurveTo(968, 812, 936, 850); c.quadraticCurveTo(914, 900, 900, 936); c.quadraticCurveTo(880, 972, 846, 990); c.lineTo(860, 1030); c.lineTo(1080, 900); c.closePath(); c.fill(); c.restore();
  c.filter = 'blur(16px)'; for (const [x, y, rx, ry, r, q] of [[606, 676, 98, 44, -.10, .80], [930, 592, 98, 44, -.42, .78], [1010, 800, 60, 210, .22, .74], [790, 985, 150, 26, .10, .86]]) { c.fillStyle = v(q); c.beginPath(); c.ellipse(x, y, rx, ry, r, 0, TAU); c.fill(); }
  c.filter = 'blur(3px)'; c.fillStyle = v(.70); c.beginPath(); c.moveTo(772, 768); c.quadraticCurveTo(796, 800, 812, 830); c.quadraticCurveTo(822, 846, 800, 852); c.quadraticCurveTo(784, 852, 778, 842); c.quadraticCurveTo(794, 838, 786, 814); c.quadraticCurveTo(780, 792, 772, 768); c.closePath(); c.fill(); c.fillStyle = v(.84); c.beginPath(); c.ellipse(812, 922, 30, 6, -.12, 0, TAU); c.fill(); c.filter = 'none';
  c.globalCompositeOperation = 'source-over'; c.filter = 'blur(9px)'; c.fillStyle = v(1, .62); c.beginPath(); c.ellipse(752, 770, 8, 34, -.16, 0, TAU); c.fill(); c.filter = 'none';
  // 眼：巩膜、上睑影、虹膜（上暗下亮）、瞳、高光
  for (const [cx, cy, r, S, tl] of [[604, 694, 37, [[506, 722], [526, 700], [566, 678], [616, 668], [646, 684], [640, 708], [616, 724], [580, 732], [540, 732]], -.10], [931, 607, 38, [[864, 634], [884, 612], [920, 586], [966, 578], [998, 592], [996, 618], [968, 634], [930, 642], [896, 642]], -.40]]) {
    c.save(); c.beginPath(); S.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = v(.90); c.fill(); c.clip(); c.fillStyle = lg(cx, cy - 40, cx, cy + 6, [0, .30], [1, .90]); c.globalAlpha = .75; c.fillRect(cx - 130, cy - 60, 260, 66); c.globalAlpha = 1;
    c.translate(cx, cy); c.rotate(tl); const q = c.createLinearGradient(0, -r, 0, r); q.addColorStop(0, v(.10)); q.addColorStop(.42, v(.26)); q.addColorStop(.78, v(.72)); q.addColorStop(1, v(.52)); c.fillStyle = q; c.beginPath(); c.ellipse(0, 0, r, r * .95, 0, 0, TAU); c.fill(); c.strokeStyle = v(.06); c.lineWidth = 5; c.stroke(); c.fillStyle = v(.03); c.beginPath(); c.arc(0, -3, r * .40, 0, TAU); c.fill();
    c.strokeStyle = v(.95, .5); c.lineWidth = 2; for (let i = 0; i < 13; i++) { const a = .35 + i / 12 * (Math.PI - .7); c.beginPath(); c.moveTo(Math.cos(a) * r * .50, Math.sin(a) * r * .50); c.lineTo(Math.cos(a) * r * .84, Math.sin(a) * r * .84); c.stroke(); } c.restore(); c.fillStyle = v(1); c.beginPath(); c.arc(cx - 3, cy - 10, 7.5, 0, TAU); c.fill(); c.beginPath(); c.arc(cx + 12, cy + 15, 3.4, 0, TAU); c.fill(); }
  c.restore();
  // 头发：沿发流的明暗丝缕 + 一圈断续高光
  c.save(); c.clip(P.hair, 'evenodd'); c.lineCap = 'round';
  const flow = (S, Ends, n, bul, ring) => { for (let i = 0; i < n; i++) { const q = R() * (Ends.length - 1), a = Math.floor(q), f = q - a, ex = lerp(Ends[a][0], Ends[a + 1]?.[0] ?? Ends[a][0], f), ey = lerp(Ends[a][1], Ends[a + 1]?.[1] ?? Ends[a][1], f), sx = S[0] + (R() - .5) * 60, sy = S[1] + (R() - .5) * 40, mx = (sx + ex) / 2 + (sx + ex > S[2] * 2 ? 1 : -1) * bul * (.5 + R() * .5) * Math.min(1, Math.abs((sx + ex) / 2 - S[2]) / 160), my = (sy + ey) / 2 - bul * .55, B = u => [(1 - u) ** 2 * sx + 2 * u * (1 - u) * mx + u * u * ex, (1 - u) ** 2 * sy + 2 * u * (1 - u) * my + u * u * ey];
      const seg = (u0, u1, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); for (let k = 0; k <= 14; k++) { const [x, y] = B(lerp(u0, u1, k / 14)); k ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); };
      const lt = R(); seg(R() * .3, .6 + R() * .4, 3 + R() * 12, lt < .56 ? v(.16, .16) : v(.86, .10)); if (ring && R() < .8) { const u = ring[0] + (R() - .5) * ring[1], l = .025 + R() * .07; seg(u - l, u + l, 2 + R() * 7, v(1, .34 + R() * .4)); } } };
  flow([625, 95, 640], [[230, 520], [270, 740], [350, 900], [440, 900], [520, 730], [600, 660], [700, 700], [770, 660], [800, 420], [900, 560], [990, 620], [1050, 800], [1070, 900], [1095, 640]], 330, 120, [.47, .10]); flow([1190, 90, 1300], [[1070, 1260], [1180, 1300], [1300, 1290], [1420, 1290], [1500, 1160], [1450, 700]], 170, 60, [.36, .12]); flow([190, 250, 170], [[20, 1180], [90, 1260], [200, 1290], [330, 1250], [420, 1180], [600, 1300]], 150, -40, [.34, .12]);
  c.globalCompositeOperation = 'multiply'; c.filter = 'blur(14px)'; c.fillStyle = v(.60); c.beginPath(); c.moveTo(380, 760); c.lineTo(480, 700); c.lineTo(520, 1000); c.lineTo(420, 1120); c.lineTo(300, 900); c.closePath(); c.fill(); c.beginPath(); c.moveTo(1010, 640); c.lineTo(1090, 640); c.lineTo(1200, 1240); c.lineTo(1080, 1290); c.lineTo(1020, 900); c.closePath(); c.fill(); c.restore();
});

// ---- 碑面排印：档案号 / 印法 / 序号 / 灰梯尺；下沿渐变网点与标注 ----
const PX = 256, TH = Math.round((Y1 - Y0) * PX);
const INFO = [['No. 0831', '01', 'LINE', 'WHITE LINE ON BLACK', 'PRETENCE', 'SMILE, WORN'], ['No. 0832', '02', 'NEGA', 'NEGATIVE / INK LINE', 'TREMOR', 'OUT OF REGISTER'], ['No. 0833', '03', 'DOTS', '45° HALFTONE / 18 LPI', 'RESOLVE', 'NO RETOUCHING']];
const typTex = (g, i) => g.still('slab.typ' + i, W * PX, TH, c => {
  const [no, n, pr, sub, cap, note] = INFO[i], w = W * PX, L = 44, R = w - 44, yA = (Y1 - (AY + 2)) * PX, yB = (Y1 - (AY - 2)) * PX; c.fillStyle = c.strokeStyle = '#fff';
  c.fillRect(16, 0, 5, TH); c.fillRect(w - 21, 0, 5, TH); c.fillRect(16, yA - 9, w - 32, 9); c.fillRect(16, yB, w - 32, 13);                          // 两侧硬边、画心上下的压条
  c.fillRect(L, 44, R - L, 6); c.fillRect(L, 57, R - L, 1.5); mono(c, no, L, 100, { size: 36, weight: 700, track: .04 }); mono(c, `${i + 1} — 3`, R, 100, { size: 36, weight: 700, align: 'r', track: .04 });
  serif(c, n, L - 14, 322, { size: 420, weight: 200, track: -.05, sx: .86 }); serif(c, pr, R, 214, { size: 128, weight: 900, align: 'r', track: -.02, sx: .9 }); mono(c, sub, R, 312, { size: 25, align: 'r', track: .08 });
  for (let k = 0; k < 9; k++) { c.globalAlpha = (k + 1) / 9; c.fillRect(R - 9 * 40 + k * 40, 344, 40, 40); } c.globalAlpha = 1; c.lineWidth = 2; c.strokeRect(R - 360, 344, 360, 40); reg(c, R - 408, 364, 20, 2.5); mono(c, 'KO / KO / RO', R, 436, { size: 25, align: 'r', track: .22 });
  // 下沿：灰渐变网点
  const y0 = yB + 13, hh = 176, s = 13; for (let y = 0; y * s * .5 < hh; y++) for (let x = 0; x * s < w - 40; x++) { const X = 22 + x * s + (y & 1 ? s / 2 : 0), Y = y0 + y * s * .5, r = s * .56 * Math.pow(1 - y * s * .5 / hh, .75); if (r > .8 && X < w - 24) { c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fill(); } }
  serif(c, cap, L - 4, y0 + 256, { size: 104, weight: 900, track: -.02, sx: .9 }); mono(c, 'FIG. ' + (i + 1), R, y0 + 238, { size: 30, weight: 700, align: 'r', track: .06 }); mono(c, note, R, y0 + 276, { size: 25, align: 'r', track: .08 }); c.fillRect(L, y0 + 318, R - L, 2); mono(c, 'KOKORO / PLATE ' + n, L, y0 + 356, { size: 25, track: .1 });
});

const FACE = `varying vec2 vP; varying vec3 vW; void main(){vP=position.xy;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const FFRAG = NOISE + DRY + `varying vec2 vP; varying vec3 vW; uniform sampler2D tArt,tTone,tMask,tTyp,tStone; uniform float uMode,uR,uGain; uniform vec4 uAB,uDw; uniform vec3 uL; uniform vec2 uReg;
float A(vec2 p,float b){vec2 u=p/1536.;return (u.x<0.||u.y<0.||u.x>1.||u.y>1.)?0.:texture2D(tArt,u,b).a;}
void main(){ vec2 p=vec2((vP.x+2.)*384.,(${(AY + 2).toFixed(2)}-vP.y)*384.); float inA=step(0.,p.y)*step(p.y,1536.);
 vec3 st=texture2D(tStone,vP/3.+uMode*.37).rgb; float sg=st.g/.27; float ln=A(p,-.7), ty=texture2D(tTyp,vec2((vP.x+2.)/4.,(${Y1.toFixed(1)}-vP.y)/${(Y1 - Y0).toFixed(1)}),-.6).a;
 vec2 e=vec2(1.5,1.7); float emb=(A(p+e,0.)-A(p-e,0.)); vec3 white=vec3(.88,.95,.99), ink=vec3(.0062,.0078,.0098), c; vec3 mk=texture2D(tMask,p/1536.).rgb*inA;
 if(uMode<.5){ ln*=mix(1.,S(.55,.9,ln),S(47.,37.,length(p-vec2(748.,755.)))); c=vec3(.0125,.0155,.0185)*(.5+.5*sg)*(1.+.75*(mk.g+mk.b)+.30*mk.r); c=mix(c,white,max(ln*1.04,ty)); c*=1.+emb*.55; }                                             // 线刻填白
 else if(uMode<1.5){ vec3 pa=vec3(.70,.765,.80)*(.80+.20*sg); float hr=S(.35,.65,texture2D(tMask,(p+uReg)/1536.).r)*inA; c=mix(pa,ink,hr*.985); c=mix(c,mix(ink,pa*.96,hr),ln); c=mix(c,ink,ty); }   // 负片：发作实黑、线反白，黑版没套准
 else { ln*=mix(1.,S(.55,.9,ln),S(47.,37.,length(p-vec2(748.,755.)))); float cell=21.5; mat2 m=mat2(.7071,-.7071,.7071,.7071); vec2 q=m*p/cell, cp=(floor(q)+.5)*m*cell; float tc=texture2D(tTone,cp/1536.,1.6).r, tp=texture2D(tTone,p/1536.,-.5).r; float w=fwidth(q.x)+fwidth(q.y);
  float r=length((p-vec2(770.,720.))*vec2(1.,1.08)); float k=S(uR-150.,uR+150.,r); float s=.5-.25*(cos(6.2832*q.x)+cos(6.2832*q.y)); float cv=pow(mix(tc,tp,.35),2.1); float th=1.-clamp(cv,.012,.965);
  float dt=S(th-w*1.5-.04-k*.6,th+w*1.5+.04+k*.6,s); dt=mix(dt,cv,S(.9,1.9,w)); float ct=pow(tp,2.1); float val=mix(dt,ct,S(.25,1.,k)); val=mix(val,texture2D(tTone,p/1536.).r*.02,1.-inA);
  c=mix(vec3(.0105,.0130,.0160)*(.6+.4*sg),mix(white,vec3(.74,.86,.93),k),val); c=mix(c,ink*mix(1.,.8,k),ln*(.86+.14*k)); c=mix(c,white*.94,ty); c*=1.+emb*.12*(1.-k); }
 vec3 V=normalize(cameraPosition-vW); float g0=vP.y-(-1.86+.40*vP.x), key=S(-.035,.035,g0)+S(-.02,.02,g0+.62)*S(.02,-.02,g0+.44)*.8; key=mix(.17,1.,sat(key)); float fall=1.+.055*vP.y-.05*vP.x;     // 硬光：下缘一道斜切 + 一条漏光
 vec4 d=dry(p,uAB.xy,uAB.zw,uDw.x,uDw.y,uDw.z,uDw.w); float rd=d.x*step(.001,uDw.y);
 vec3 o=c*(.05+1.02*key*fall); vec3 H=normalize(uL+V); float sp=pow(max(H.z,0.),46.)*.20+pow(1.-max(V.z,0.),4.)*.24; o+=vec3(.72,.86,.95)*sp*(.35+.65*key)*(.6+.4*sg)*(uMode>.5&&uMode<1.5?.25:.55);
 vec3 red=vec3(.80,.0036,.022)*(.74+.42*d.y)*(1.+d.z*.45); o=mix(o,red*(.34+.72*key),rd*.985);
 gl_FragColor=vec4(o*uGain,1.);}`;

// ---- 前景负片小框 ----
const filmTex = (g, i, no, tc) => g.still('slab.film' + i, 640, 480, c => { c.fillStyle = 'rgba(0,0,0,.0)'; c.fillStyle = c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeRect(5, 5, 630, 470); c.lineWidth = 2; c.strokeRect(62, 62, 516, 356); for (let k = 0; k < 12; k++) { for (const y of [22, 440]) { c.beginPath(); c.roundRect(46 + k * 46.5, y, 26, 18, 4); c.fill(); } }
  c.lineWidth = 3; for (const [x, y, a, b] of [[80, 80, 1, 1], [560, 80, -1, 1], [560, 400, -1, -1], [80, 400, 1, -1]]) { c.beginPath(); c.moveTo(x, y + b * 34); c.lineTo(x, y); c.lineTo(x + a * 34, y); c.stroke(); } mono(c, no, 92, 392, { size: 24, weight: 700, track: .04 }); mono(c, tc, 548, 392, { size: 24, align: 'r', track: .04 }); });
// ---- 假名：砸落的位置（两碑之间的空隙）、字号、落点时刻 ----
const KANA = [['こ', [-4.45, -3.05, -2.0], 2.75], ['こ', [-12.1, -2.25, -6.4], 2.7], ['ろ', [-19.1, Y0, -7.1], 3.5]];
const HEART = { p: [-29, 1.4, -19.5], s: 17 };

export class Slabs {
  /** films: [[插画, 位置, 宽, 绕 y, 绕 z, 编号, 原镜时间码]…] */
  constructor(g, films) {
    const S = this.scene = new THREE.Scene(); this.L = new THREE.Vector3(-.50, .62, .60).normalize(); S.environment = env(g, 'dark'); S.environmentIntensity = .5;
    const key = new THREE.DirectionalLight(0xf2f8ff, 4.2); key.position.set(-8 + this.L.x * 40, this.L.y * 40, -4 + this.L.z * 40); key.target.position.set(-8, 0, -4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -17, right: 17, top: 14, bottom: -14, near: 10, far: 70 }); key.shadow.bias = -.0006; key.shadow.normalBias = .03; S.add(key, key.target); S.add(new THREE.HemisphereLight(0x8fa6b2, 0x0a0d10, .22));
    const rim = new THREE.DirectionalLight(0x8fd0e4, .55); rim.position.set(10, 6, -14); S.add(rim);
    const T = texs(g); this.hide = []; this.slabs = [0, 1, 2].map(i => {
      const o = at(i), G = new THREE.Group(); G.position.set(o[0], 0, o[2]); const body = new THREE.Mesh(box(W, Y1 - Y0, D, { tile: TILE.concrete, bevel: .022, uo: [i * .3, .1] }), std(g, 'concrete', { color: i === 1 ? '#e8f0f3' : '#59626a', rough: .9, env: .5 })); body.position.set(0, (Y0 + Y1) / 2, -D / 2); body.castShadow = body.receiveShadow = true; G.add(body);
      const m = new THREE.ShaderMaterial({ vertexShader: FACE, fragmentShader: FFRAG, uniforms: { tArt: { value: null }, tTone: { value: toneTex(g) }, tMask: { value: maskTex(g) }, tTyp: { value: typTex(g, i) }, tStone: { value: T.concrete.al }, uMode: { value: i }, uR: { value: 3000 }, uGain: { value: 1 }, uAB: { value: new THREE.Vector4(...[[430, 1262, 862, 1066], [452, 452, 872, 286], [856, 1112, 1262, 846]][i]) }, uDw: { value: new THREE.Vector4([74, 70, 76][i], 0, 2.3 + i * 3.1, .84) }, uL: { value: this.L }, uReg: { value: new THREE.Vector2(0, 0) } } });
      const f = new THREE.Mesh(new THREE.PlaneGeometry(W - .044, Y1 - Y0 - .044).translate(0, (Y0 + Y1) / 2, .002), m); G.add(f); S.add(G); return { G, m };
    });
    // 地面：湿地倒影
    this.mir = new Mirror(g, { y: Y0 }); const fl = this.floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 70).rotateX(-Math.PI / 2), this.mir.material({ color: '#8b979f', env: .12 })); const uv = fl.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 90 / TILE.floor, uv.getY(i) * 70 / TILE.floor); fl.position.set(-10, Y0, -8); fl.receiveShadow = true; S.add(fl);
    // 天幕：极淡测绘网格，按方向角画，只随转向平移、随侧倾旋转
    const sky = this.sky = new THREE.Mesh(new THREE.SphereGeometry(70, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uG: { value: 1 } }, vertexShader: 'varying vec3 v; void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 v; uniform float uG; float gl(vec2 a,float s){vec2 q=abs(fract(a/s+.5)-.5)*s,f=fwidth(a);vec2 l=1.-smoothstep(f*.35,f*1.3,q);return max(l.x,l.y);} void main(){vec2 a=vec2(atan(v.x,-v.z),asin(clamp(v.y,-1.,1.)))*57.2958;float h=exp(-pow((a.y-4.)/26.,2.))*exp(-pow((a.x+52.)/46.,2.));vec3 c=mix(vec3(.0018,.0024,.0030),vec3(.0100,.0135,.0165),h);c+=vec3(.55,.72,.80)*(gl(a,2.5)*.010+gl(a,12.5)*.026)*uG*step(-16.,a.y);gl_FragColor=vec4(c,1.);}` })); sky.position.set(-8, 0, 0); sky.renderOrder = -5; S.add(sky);
    // 立体假名 + 竖轨
    this.kana = KANA.map(([c, p, s], i) => { const m = new THREE.Mesh(glyphGeo(c, { depth: .20, bevel: .014 }), Object.assign(std(g, 'concrete', { rough: .85, bump: .5, env: .8 }), { color: new THREE.Color().setRGB(3.3, 3.45, 3.55) })); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; m.userData = { base: p[1] - b.min.y * s, p, s, b }; m.position.set(p[0], m.userData.base, p[2]); S.add(m);
      const rl = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(.10, .13, .15) })), q = []; for (const x of [b.min.x - .07, b.max.x + .07]) { const a = p[0] + x * s, w = .012; q.push(a - w, Y0, 0, a + w, Y0, 0, a + w, 9, 0, a - w, Y0, 0, a + w, 9, 0, a - w, 9, 0); } if (p[1] > Y0) q.push(...[[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].flatMap(([u, v]) => [p[0] + (b.min.x - .07 + u * (b.max.x - b.min.x + .14)) * s, p[1] - .10 + v * .07, 0])); rl.geometry.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); rl.position.z = p[2]; S.add(rl); this.hide.push(rl);
      const t = g.still('slab.kn' + i, 128, 512, x => { x.fillStyle = x.strokeStyle = '#fff'; mono(x, `0${i + 1}`, 64, 74, { size: 74, weight: 700, align: 'c' }); x.fillRect(62, 104, 4, 150); mono(x, ['KO', 'KO', 'RO'][i], 34, 290, { size: 58, rot: Math.PI / 2, track: .2 }); }); const lb = new THREE.Mesh(new THREE.PlaneGeometry(.375, 1.5), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color().setRGB(.62, .72, .78), side: THREE.DoubleSide })); lb.geometry.attributes.uv.setXY(0, 0, 0); lb.geometry.attributes.uv.setXY(1, 1, 0); lb.geometry.attributes.uv.setXY(2, 0, 1); lb.geometry.attributes.uv.setXY(3, 1, 1); lb.position.set(p[0] + (b.max.x + .07) * s + .16, p[1] + s * .46, p[2] + .1); S.add(lb); this.hide.push(lb); m.userData.lb = lb; return m; });
    // 远处空心稿线大「心」：右点缺着，第三拍才补上
    const ht = (k, clip) => g.still('slab.heart' + k, 1024, 1024, c => { c.save(); if (clip) { c.beginPath(); clip(c); c.clip('evenodd'); } c.font = font(900, 600); c.textAlign = 'center'; c.lineJoin = 'miter'; c.miterLimit = 3; c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeText('心', 512, 512 + 900 * .38); c.restore(); }), dotR = c => { c.moveTo(716, 330); c.lineTo(1024, 330); c.lineTo(1024, 760); c.lineTo(800, 760); c.lineTo(716, 520); c.closePath(); };
    this.heart = [ht('a', c => { c.rect(0, 0, 1024, 1024); dotR(c); }), ht('b', dotR)].map(t => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: t }, a: { value: 1 } }, vertexShader: 'varying vec2 v; void main(){v=vec2(uv.x,1.-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v; uniform sampler2D t; uniform float a; void main(){float k=texture2D(t,v,-.6).a;gl_FragColor=vec4(vec3(.62,.76,.84),k*a);}' })); m.scale.setScalar(HEART.s); m.position.set(...HEART.p); m.lookAt(-7, 0, 6); m.renderOrder = -1; S.add(m); this.hide.push(m); return m; });
    // 负片小框
    this.films = films.map(([id, p, w, ry, rz, no, tc], i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * .75), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { tA: { value: null }, tF: { value: filmTex(g, i, no, tc) }, uK: { value: 1 } }, vertexShader: 'varying vec2 v; varying vec3 vW; void main(){v=vec2(uv.x,1.-uv.y);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `varying vec2 v; varying vec3 vW; uniform sampler2D tA,tF; uniform float uK; void main(){float f=texture2D(tF,v,-.4).a;vec2 q=(v-vec2(.5))*vec2(4./3.,1.)/.70+.5;vec4 a=(q.x<0.||q.y<0.||q.x>1.||q.y>1.)?vec4(0.):texture2D(tA,mix(vec2(.115),vec2(.885),q),-.5);float l=dot(a.rgb/max(a.a,.02),vec3(.299,.587,.114));float ins=step(.098,v.x)*step(v.x,.902)*step(.13,v.y)*step(v.y,.87);
       vec3 nb=vec3(.150,.176,.192);vec3 c=mix(vec3(.010,.012,.014),mix(nb,vec3(.62,.70,.74)*pow(1.-l*.96,1.7)+.004,a.a),ins);c=mix(c,vec3(.50,.58,.62),f*.92);gl_FragColor=vec4(c*uK,mix(.96,.90,ins));}` })); m.position.set(...p); m.rotation.set(0, ry, rz); S.add(m); this.hide.push(m); m.userData = { id, p }; return m; });
  }
  /**
   * 渲染一帧。o: {cam, prev, dash:[k0,k1,k2] 红短杠行笔, drop:[y0,y1,y2] 假名离地高度, on:[..] 是否出现, soft: 网点溶解半径(插画像素，3000=全网点，-200=全连续), reg:[dx,dy] 负片套版偏移, dot: 0..1「心」缺笔补全, dotY 落差, dof, mb, exp, film 0..1}
   */
  render(g, o) {
    const ids = ['Y01', 'Y02', 'Y03']; this.slabs.forEach(({ m }, i) => { const A = getArt(ids[i]); m.uniforms.tArt.value = A.tex; m.uniforms.uDw.value.y = o.dash[i]; }); this.slabs[1].m.uniforms.uReg.value.set(...o.reg); this.slabs[2].m.uniforms.uR.value = o.soft;
    this.kana.forEach((m, i) => { m.visible = o.on[i]; m.position.y = m.userData.base + o.drop[i]; m.userData.lb.visible = o.on[i] && o.drop[i] < .4; });
    this.heart[0].material.uniforms.a.value = .30 * (o.heartA ?? 1); this.heart[1].material.uniforms.a.value = .30 * o.dot * (1 + 1.6 * (o.dotHot ?? 0)); this.heart[1].visible = o.dot > 0; this.heart[1].position.y = HEART.p[1] + o.dotY;
    this.films.forEach(m => { m.material.uniforms.tA.value = getArt(m.userData.id).tex; m.visible = (o.film ?? 1) > 0; });
    this.mir.U.uRk.value = 1.1; this.mir.capture(this.scene, o.cam, [this.floor, this.sky, ...this.hide]);
    g.scene3d(this.scene, o.cam, { bg: [.003, .004, .005], ao: { r: .5, k: .9 }, fog: { c: [.0060, .0082, .0102], d: .014, h: 0 }, mb: o.mb ? { cam: o.prev, k: o.mb } : null, dof: o.dof || null, bloom: { k: .16, thr: 1.0 }, exp: o.exp ?? 1, con: 1.10 });
  }
}
export { KANA, HEART, W as SW, Y0, Y1, AY, makeCam, project };
