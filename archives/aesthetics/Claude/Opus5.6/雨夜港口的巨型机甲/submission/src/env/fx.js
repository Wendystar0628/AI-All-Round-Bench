// 雨与水：雨丝、砸在甲面上的碎水花、垂落的水线与水滴、腿边与岸边的浪花水雾。全部无状态，由时刻 t 直接算出
import * as THREE from 'three';
import { U, raw } from '../render/core.js';
import { pick } from '../render/mech.js';
import { MATH, ATMO, LIGHTS, ENV } from '../render/glsl.js';
import { rng } from '../geo/math.js';
import { LEGS, QUAY_Z, QUAY_Y, SHIP, SWELL, crests, gustI, gust, bigWave, seaH, sm } from './world.js';

const FALL = 12.5, WIND = [.17, .035], GW = [.42, .08];
const LIT = `
uniform vec4 uUp[3]; uniform vec4 uUd[3];
/* 粒子受光：主光源 + 额部与双肩光束，前向散射更亮 */
vec3 litAt(vec3 p,vec3 vd,float g){ vec3 s=vec3(0.),L; for(int i=0;i<uNL;i++){ vec3 E=lightAt(i,p,L); float c=dot(vd,L); s+=E*(.30+g*pow(sat(c*.5+.5),6.)); } for(int i=0;i<3;i++){ vec3 r=p-uUp[i].xyz; float l=length(r); float c=dot(r/l,uUd[i].xyz); s+=vec3(.86,.95,1.)*smoothstep(.9955,.9990,c)*uUp[i].w*160./(l*l+60.); } return s; }
vec3 cool(vec3 c){ float l=dot(c,vec3(.25,.60,.15)); return mix(vec3(l),c,.42)*vec3(.84,.985,1.13); }`;
const DEP = `uniform sampler2D uDepth; uniform vec4 uPj; uniform vec2 uRes; float sz(){ return uPj.w/(textureLod(uDepth,gl_FragCoord.xy/uRes,0.).r*2.-1.+uPj.z); }`;
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; };
const ia = (g, n, a, k = 4) => g.setAttribute(n, new THREE.InstancedBufferAttribute(a, k));

export function createFx(R, mech, harbor) {
  const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false;
  const D = { uDepth: { value: null }, uPj: { value: new THREE.Vector4() } }, up = { uUp: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uUd: { value: [0, 1, 2].map(() => new THREE.Vector4()) } };
  const lit = { ...pick(['uCam', 'uT', 'uFlash', 'uGust', 'uNoise', 'uNL', 'uLP', 'uLD', 'uLC', 'uLS', 'uSM', 'uShadow', 'uShTexel', 'uEnv', 'uSH', 'uEnvK', 'uPxH', 'uRes', 'uSpray']), ...D, ...up };
  const add = (g, vs, fs, un, o = {}) => { const m = raw(MATH + ATMO + LIGHTS + ENV + LIT + vs, MATH + DEP + fs, { ...lit, ...un }, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...o }); const e = new THREE.Mesh(g, m); e.frustumCulled = false; scene.add(e); return e; };

  // —— 雨丝：三层以镜头为心的环绕盒 ——
  const RL = [{ n: 2400, b: [15, 13, 15], w: .0042, l: .62, a: .75 }, { n: 9500, b: [58, 42, 58], w: .0085, l: 1.05, a: .62 }, { n: 17000, b: [190, 95, 190], w: .021, l: 1.9, a: .5 }], wd = { value: new THREE.Vector2() }, vel = { value: new THREE.Vector3() };
  const rainVS = `in vec3 position; in vec4 iR; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uBox,uVel; uniform vec2 uWd; uniform vec4 uL; uniform float uPxH; out vec3 vC; out vec2 vQ; out float vZ;
    void main(){ float sp=.86+.28*iR.w; vec3 w=iR.xyz*uBox+vec3(uWd.x,-${FALL.toFixed(1)}*uT,uWd.y)*sp; vec3 p=mod(w-uCam,uBox)-uBox*.5+uCam; vec3 v=normalize(uVel); vec3 to=p-uCam; float d=length(to); vec3 vd=to/max(d,.01); vec3 s=normalize(cross(v,vd)+1e-5); float wm=uL.x*(.7+.6*iR.w),wp=max(wm,d*uPxH*.62); float len=uL.y*(.7+.6*fract(iR.w*7.))*(1.+uGust*.35);
      vec3 q=p+s*position.x*wp+v*position.y*len*.5; vQ=position.xy; float edge=smoothstep(.5,.36,max(abs(to.x)/uBox.x,abs(to.z)/uBox.z)); float a=uL.z*min(1.,wm/wp*1.6)*edge*smoothstep(.35,1.3,d); vec3 c=litAt(p,vd,3.)*.115+(fogTint(vd)*4.2+flashFog(vd)*3.)+envDiff(-vd)*uEnvK*.9; vC=c*a*fogT(p); vec4 e=viewMatrix*vec4(q,1.); vZ=-e.z; gl_Position=projectionMatrix*e; if(p.y<-1.5) gl_Position=vec4(2.); }`;
  const rainFS = `in vec3 vC; in vec2 vQ; in float vZ; out vec4 o; void main(){ if(vZ>sz()) discard; float a=(1.-vQ.x*vQ.x)*(1.-abs(vQ.y)*abs(vQ.y)); o=vec4(vC*a,0.); }`;
  const rains = RL.map((L, k) => { const g = quad(), a = new Float32Array(L.n * 4), r = rng(100 + k); for (let i = 0; i < a.length; i++) a[i] = r(); ia(g, 'iR', a); g.instanceCount = L.n; const e = add(g, rainVS, rainFS, { uBox: { value: new THREE.Vector3(...L.b) }, uVel: vel, uWd: wd, uL: { value: new THREE.Vector4(L.w, L.l, L.a, 0) } }); return { e, g, n: L.n }; });

  // —— 从机甲网格里挑受雨点与滴水点 ——
  const B = mech.body, P = B.pos, N = B.nrm, A = B.att, cs = .34, ox = -30, oz = -14, nx = 200, nz = 90, cell = new Map(), key = (x, z) => ((z - oz) / cs | 0) * nx + ((x - ox) / cs | 0);
  for (let i = 0; i < B.nv; i += 1) { const y = P[i * 3 + 1]; if (y < 1) continue; const k = key(P[i * 3], P[i * 3 + 2]); let c = cell.get(k); if (!c) cell.set(k, c = []); c.push(y); }
  for (const c of cell.values()) c.sort((a, b) => a - b);
  const r0 = rng(7), hits = [], drips = [], gapBelow = (x, y, z) => { const c = cell.get(key(x, z)); if (!c) return y; let lo = 0, hi = c.length; while (lo < hi) { const m = lo + hi >> 1; if (c[m] < y - .35) lo = m + 1; else hi = m; } return lo ? y - c[lo - 1] : y; }, topAt = (x, z) => { const c = cell.get(key(x, z)); return c ? c[c.length - 1] : -1; };
  const dGrid = new Set();
  for (let i = 0; i < B.nv; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], ny = N[i * 4 + 1] / 32767, m = A[i * 4]; if (y < 2.5 || m === 18 || m === 21) continue; const e = A[i * 4 + 2];
    if (ny > .42 && y > topAt(x, z) - .9 && r0() < .27) hits.push([x, y, z, ny, N[i * 4] / 32767, N[i * 4 + 2] / 32767]);
    if (e > 200 && ny < .12 && ny > -.98 && r0() < .16) { const dk = `${Math.round(x / .55)},${Math.round(y / .5)},${Math.round(z / .55)}`; if (dGrid.has(dk)) continue; const g = gapBelow(x, y, z); if (g < 1.3) continue; dGrid.add(dk); drips.push([x + N[i * 4] / 32767 * .05, y - .05, z + N[i * 4 + 2] / 32767 * .05, Math.min(g, 15)]); }
  }
  const pickN = (a, n) => { const o = []; const s = Math.max(1, a.length / n); for (let i = 0; i < a.length; i += s) o.push(a[i | 0]); return o; };
  const H = pickN(hits, 8200), DR = pickN(drips, 860); for (const k in mech.tags) { const t = mech.tags[k]; if (k.startsWith('tip') || k === 'sawTip') for (let j = 0; j < 2; j++) DR.push([t[0], t[1], t[2], Math.max(2, t[1] - .2), 1]); }
  // 甲面上的碎水花
  { const g = quad(), a = new Float32Array(H.length * 4), b = new Float32Array(H.length * 4); H.forEach((h, i) => { a.set([h[0], h[1], h[2], r0()], i * 4); b.set([h[4], h[3], h[5], r0()], i * 4); }); ia(g, 'iP', a); ia(g, 'iN', b); g.instanceCount = H.length;
    add(g, `in vec3 position; in vec4 iP,iN; uniform mat4 viewMatrix,projectionMatrix; uniform float uPxH; out vec3 vC; out vec2 vQ; flat out vec4 vS; out float vZ;
      void main(){ float per=.24+.30*iP.w,t=uT/per+iP.w*17.,n=floor(t),s=fract(t); vec4 h=hash41(n*3.1+iP.w*917.); vec3 c=iP.xyz+(h.xyz-.5)*vec3(.5,0.,.5)*iN.y; float d=length(uCam-c); vec3 vd=(c-uCam)/d; float sz=.15+.23*h.w*h.w; float px=sz/(d*uPxH); vec3 rt=normalize(cross(vd,vec3(0.,1.,.001))),uu=cross(rt,vd);
        vec4 e=viewMatrix*vec4(c+iN.xyz*.02+rt*position.x*sz+uu*(position.y+.70)*sz,1.); vZ=-e.z-.10; gl_Position=projectionMatrix*e; float on=step(h.x,.50+.42*uGust)*smoothstep(1.2,3.,px)*smoothstep(.6,2.,d); vec3 L=cool(litAt(c+iN.xyz*.2,vd,2.4)*.060+envDiff(iN.xyz)*uEnvK*1.1+flashFog(vd)*2.2); vC=L*fogT(c)*on; vQ=position.xy; vS=vec4(s,n*7.7+iP.w*313.,sqrt(max(0.,1.-vd.y*vd.y)),px); if(on<.004) gl_Position=vec4(2.); }`,
      `in vec3 vC; in vec2 vQ; flat in vec4 vS; in float vZ; out vec4 o; void main(){ if(vZ>sz()) discard; float s=vS.x,cu=vS.z,sv=sqrt(1.-cu*cu),a=0.,rr=max(.026,.80/vS.w),nk=min(1.,pow(.026/rr,1.4)*1.5);
        for(int i=0;i<7;i++){ vec4 h=hash41(vS.y+float(i)*7.13); float an=h.x*6.2832,R=.18+.85*h.y,T=.50+.5*h.z,u=s/T; if(u>1.) continue; float H=.12+.95*h.w*h.w*h.w; vec2 q=vec2(cos(an)*R*u,4.*H*u*(1.-u)*cu+sin(an)*R*u*sv-.70),v=vec2(cos(an)*R,4.*H*(1.-2.*u)*cu+sin(an)*R*sv)*.020; vec2 pa=vQ-q+v,ba=2.*v; float k=clamp(dot(pa,ba)/(dot(ba,ba)+1e-6),0.,1.); float l=length(pa-ba*k); a+=smoothstep(rr,rr*.25,l)*(1.-u*.55); }
        vec2 e=(vQ+vec2(0.,.70))*vec2(1.5,1.5/max(.25,sv)); float b=exp(-dot(e,e)*9.)*pow(1.-s,5.)*.40; float m=exp(-dot(vQ+vec2(0.,.35),vQ+vec2(0.,.35))*4.)*s*(1.-s)*.16; a=a*nk+b+m; o=vec4(vC*a,a*.25); }`, {}); }
  // 肩头、头顶被雨打起的水雾
  { const top = H.filter(h => h[1] > 40), n = 420, g = quad(), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const h = top[r0() * top.length | 0]; a.set([h[0], h[1], h[2], r0()], i * 4); } ia(g, 'iP', a); g.instanceCount = n;
    add(g, `in vec3 position; in vec4 iP; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uVel; out vec4 vC; out vec2 vU; out float vZ;
      void main(){ float per=1.7+1.6*iP.w,t=uT/per+iP.w*31.,n=floor(t),s=fract(t); vec4 h=hash41(n*1.7+iP.w*411.); vec3 c=iP.xyz+(h.xyz-.5)*vec3(2.,.5,2.)+vec3(uVel.x,.0,uVel.z)*s*(1.1+uGust*1.6)*per*.42+vec3(0.,.55*s-.9*s*s,0.); float d=length(uCam-c); vec3 vd=(c-uCam)/d; float sz=(.7+1.3*h.w)*(.55+1.1*s); vec4 e=viewMatrix*vec4(c,1.); float a=h.x*6.28+s*.6; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*sz; vec2 wd=(mat3(viewMatrix)*vec3(uVel.x,0.,uVel.z)).xy; wd/=max(length(wd),.01); q+=wd*dot(q,wd)*(.5+uGust*1.9); e.xy+=q; vZ=-e.z; gl_Position=projectionMatrix*e; float al=smoothstep(0.,.18,s)*(1.-s)*.055*(1.+uGust*.35)*smoothstep(2.5,8.,d); vec3 L=cool(litAt(c,vd,2.6)*.070+envDiff(vec3(0.,1.,0.))*uEnvK*.8+flashFog(vd)*1.8); vC=vec4(L*fogT(c),al); vU=(vec2(floor(h.y*4.),floor(h.z*4.))+position.xy*.5+.5)*.25; }`,
      `in vec4 vC; in vec2 vU; in float vZ; out vec4 o; uniform sampler2D uSpray; void main(){ float f=sat((sz()-vZ+.55)/1.3); vec4 t=texture(uSpray,vU); float a=(t.b*.8+t.r*.25)*vC.a*f; o=vec4(vC.rgb*a,a*.55); }`, { uVel: vel }); }
  // 甲缘垂落的水线、指尖与剑尖的水滴
  { const g = quad(), a = new Float32Array(DR.length * 4), b = new Float32Array(DR.length * 4); DR.forEach((h, i) => { a.set([h[0], h[1], h[2], h[3]], i * 4); b.set([r0(), r0(), r0(), h[4] ? 1 : 0], i * 4); }); ia(g, 'iP', a); ia(g, 'iN', b); g.instanceCount = DR.length;
    add(g, `in vec3 position; in vec4 iP,iN; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uVel; uniform float uPxH; out vec3 vC; out vec3 vQ; flat out vec4 vI; out float vZ;
      void main(){ float L=iP.w*(iN.w>.5?1.:mix(.45,1.,iN.x)); float v=position.y*.5+.5; float s=v*L; vec3 mid=iP.xyz-vec3(0.,min(L*.3,1.5),0.); float d=length(uCam-mid); vec3 vd=(mid-uCam)/d; vec3 c=iP.xyz+vec3(uVel.x*(.010*s+.0032*s*s),-s,uVel.z*(.010*s+.0032*s*s)); float wm=mix(.012,.030,iN.y*iN.y),w=max(wm,d*uPxH*.52); vec3 r=normalize(cross(vec3(0.,1.,0.),vd)); vec4 e=viewMatrix*vec4(c+r*position.x*w,1.); vZ=-e.z; gl_Position=projectionMatrix*e;
        vec3 l=cool(litAt(mid,vd,4.)*.036+envDiff(-vd)*uEnvK*.55+envSpec(reflect(vd,normalize(-vd+r*.6)),.1)*.28+flashFog(vd)*2.); vC=l*min(1.,wm/w*1.3)*fogT(mid)*mix(.30,1.,smoothstep(120.,30.,d))*smoothstep(.6,2.5,d); vQ=vec3(position.x,v,s); vI=iN; }`,
      `in vec3 vC; in vec3 vQ; flat in vec4 vI; in float vZ; out vec4 o; uniform float uT; uniform sampler2D uNoise; void main(){ if(vZ-.06>sz()) discard; float s=vQ.z; float ts=sqrt(2.*s/9.81+.02),vs=9.81*ts; float tt=uT-ts; float a;
        if(vI.w>.5){ float rt=mix(.9,1.6,vI.z),u=tt*rt+vI.x*40.,f=(fract(u)-.5)/rt*vs; float h=hash12(vec2(floor(u),vI.y*97.)); float len=.05+vs*.010; a=smoothstep(len,len*.4,abs(f))*step(.22,h)*2.6; float hang=smoothstep(.10,.02,s)*.8; a+=hang; }
        else { float fl=smoothstep(.36,.66,textureLod(uNoise,vec2(vI.x*7.3+tt*.031,vI.y*3.1),0.).r+.10*(vI.z-.5)); float Lc=.25+1.7*fl*vI.z; float co=smoothstep(Lc*1.5+.1,Lc*.6,s); float rt=mix(2.4,5.5,vI.z),u=tt*rt+vI.x*40.,f=(fract(u)-.5)/rt*vs; float h=hash12(vec2(floor(u),vI.y*97.)); float len=.05+.42*h*h*fl+vs*.012; float dr=smoothstep(len,len*.45,abs(f))*step(.42-.25*fl,h); a=max(co*(.55+.45*fl),dr*.9)*fl*mix(1.,.45,smoothstep(2.,9.,s)); }
        a*=(1.-vQ.x*vQ.x)*smoothstep(1.,.86,vQ.y); if(a<.004) discard; o=vec4(vC*a*1.15,a*.10); }`, { uVel: vel }); }

  // —— 浪花：腿边（迎浪面炸起）与码头前沿 ——
  const NE = 30, em = { value: Array.from({ length: NE }, () => new THREE.Vector4()) }, ep = { value: Array.from({ length: NE }, () => new THREE.Vector4()) };
  const quayX = []; for (let x = -101; x <= 52; x += 14) quayX.push(x);
  { const per = [], G0 = []; const cnt = e => e < 6 ? 1500 : 260; for (let e = 0; e < NE; e++) for (let i = 0; i < cnt(e); i++) { per.push(e, r0(), r0(), r0()); G0.push(r0(), r0(), r0(), r0()); } const g = quad(); ia(g, 'iA', new Float32Array(per)); ia(g, 'iB', new Float32Array(G0)); g.instanceCount = per.length / 4;
    add(g, `in vec3 position; in vec4 iA,iB; uniform mat4 viewMatrix,projectionMatrix; uniform vec4 uEm[${NE}],uEp[${NE}]; uniform vec3 uVel; uniform float uPxH; out vec4 vC; out vec4 vU; out float vZ,vK,vSf;
      void main(){ int e=int(iA.x+.5); vec4 E=uEm[e],Q=uEp[e]; float S=E.w; gl_Position=vec4(2.); if(S<.02) return; bool leg=e<6; float kind=iA.w<(leg?.11:.12)?2.:iA.w>.50?1.:0.; bool mist=kind>1.5,drop=kind>.5&&!mist; float tau=E.z-iB.x*(leg?.42:.5)*(mist?1.5:1.); if(tau<0.) return;
        vec3 p,v; float pw=drop?mix(.25,1.12,iB.y):iB.y; if(leg){ float a=(iA.y-.5)*3.7; a+=.16*sin(iA.y*57.); vec2 n=vec2(sin(a),cos(a)); p=vec3(E.x+n.x*Q.x*.96,Q.y-.9+iB.w*.8,E.y+n.y*Q.x*.96); float f=(.35+.65*sat(n.y))*(.74+.42*sin(iA.y*41.+E.x)*sin(iA.y*19.+2.)); float big=smoothstep(1.3,2.7,S); float up=(3.2+9.2*pow(pw,mix(1.7,1.15,big)))*(.55+.50*S)*(1.+.12*big)*f; v=vec3(n.x*(2.2+4.6*iB.z)*(.6+.35*S),up,n.y*(1.2+2.4*iB.z)-1.6*S); if(drop) v.xz*=1.35; }
        else { p=vec3(E.x+(iA.y-.5)*15.,min(Q.y,3.2)-.4,${QUAY_Z.toFixed(1)}+.5+iB.w*.8); float up=(3.+8.5*pow(pw,1.5))*(.45+.55*S)*(.55+.45*sin(iA.y*3.14))*(.72+.4*sin(iA.y*23.+E.x)); v=vec3((iB.z-.5)*4.2,up,-(.8+3.2*iB.w)*(.5+.5*S)); }
        float life=mist?2.4+2.3*iB.z:min(3.6,2.*v.y/9.81+.6); float s=tau/life; if(s>1.) return; float kd=mist?1.5:drop?.18:.42; float D=(1.-exp(-kd*tau))/kd; vec3 q=p+v*vec3(1.,mist?.62:1.,1.)*D-vec3(0.,4.905*tau*tau*(mist?.045:.93),0.)+vec3(uVel.x*.16+.4,0.,uVel.z*.2-.5)*tau*tau*(mist?.42:drop?.06:.10);
        vec3 vv=v*exp(-kd*tau)-vec3(0.,9.81*tau*(mist?.09:.95),0.); float d=length(uCam-q); vec3 vd=(q-uCam)/d; float sz=mist?(1.2+2.5*iB.w)*(.55+1.9*s)*(.7+.4*S):drop?.011+.042*pow(iB.w,4.)+.006*S:(.17+.62*iB.w*iB.w)*(.55+1.75*s)*(.75+.35*S)*(leg?1.+.22*smoothstep(1.3,2.7,S):1.); float mn=d*uPxH*.62,cov=1.; if(drop){ cov=min(1.,sz/mn); sz=max(sz,mn); }
        vec4 c=viewMatrix*vec4(q,1.); vec2 dir=(mat3(viewMatrix)*vv).xy; float sp=length(dir); float st=mist?1.:drop?1.+sp*.0065/sz:1.+min(2.2,sp*.13); dir=sp>.01?dir/sp:vec2(0.,1.); vec2 k=position.xy; if(mist){ float a=iB.x*6.28+s*.5; k=mat2(cos(a),sin(a),-sin(a),cos(a))*k; c.xy+=k*sz; } else c.xy+=vec2(dir.y,-dir.x)*k.x*sz+dir*k.y*sz*st; vZ=-c.z; gl_Position=projectionMatrix*c;
        float al=mist?.10*smoothstep(0.,.12,s)*(1.-s):drop?cov*smoothstep(1.,.8,s)*.95:.62*smoothstep(0.,.04,s)*pow(1.-s,leg?mix(1.5,1.05,smoothstep(1.3,2.7,S)):1.5); al*=smoothstep(.0,.25,S)*smoothstep(1.2,5.,d); vec3 L=cool(litAt(q,vd,mist?2.6:drop?3.2:1.3)*(drop?.070:.058)+envDiff(vec3(0.,1.,0.))*uEnvK*1.15+flashFog(vd)*3.); vC=vec4(L*fogT(q),al); vK=kind; vSf=drop?.1:sz; vU=vec4((vec2(floor(fract(iB.z*13.)*4.),floor(fract(iB.w*17.)*4.))+position.xy*.5+.5)*.25,position.xy); }`,
      `in vec4 vC; in vec4 vU; in float vZ,vK,vSf; out vec4 o; uniform sampler2D uSpray; void main(){ float f=sat((sz()-vZ+vSf*.25)/(vSf*.9)); if(vK>.5&&vK<1.5){ float a=sat(1.-dot(vU.zw,vU.zw))*vC.a*f; o=vec4(vC.rgb*a*1.25,a*.7); return; } bool mist=vK>1.5; vec4 t=texture(uSpray,vU.xy); float a=(mist?t.b*.9+t.r*.2:t.r)*vC.a*f; o=vec4(vC.rgb*(.62+.85*t.g)*a,a*(mist?.6:.9)); }`, { uEm: em, uEp: ep, uVel: vel }); }
  // 腿边不断翻起的碎沫
  { const n = 420, g = quad(), a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a.set([i % 2, r0(), r0(), r0()], i * 4); b.set([r0(), r0(), r0(), r0()], i * 4); } ia(g, 'iA', a); ia(g, 'iB', b); g.instanceCount = n; const lh = { value: [0, 1].map(() => new THREE.Vector4()) };
    const e = add(g, `in vec3 position; in vec4 iA,iB; uniform mat4 viewMatrix,projectionMatrix; uniform vec4 uLh[2]; uniform vec3 uVel; out vec4 vC; out vec2 vU; out float vZ,vSf;
      void main(){ vec4 E=uLh[int(iA.x+.5)]; float per=.9+.9*iA.y,t=uT/per+iA.z*13.,n=floor(t),s=fract(t),tau=s*per; vec4 h=hash41(n*2.3+iA.w*613.); float a=h.x*6.2832; vec2 r=vec2(sin(a),cos(a)); vec3 p=vec3(E.x+r.x*E.w,E.z-.35,E.y+r.y*E.w); vec3 v=vec3(r.x*(1.+2.2*h.y),1.2+3.6*h.z*h.z*(1.+.6*r.y),r.y*(1.+1.4*h.y)-1.1); vec3 q=p+v*tau-vec3(0.,4.9*tau*tau,0.); float d=length(uCam-q); vec3 vd=(q-uCam)/d; float sz=(.25+.55*h.w)*(.7+1.2*s); vec4 c=viewMatrix*vec4(q,1.); c.xy+=position.xy*sz; vZ=-c.z; vSf=sz; gl_Position=projectionMatrix*c; vec3 L=cool(litAt(q,vd,1.2)*.060+envDiff(vec3(0.,1.,0.))*uEnvK*1.15+flashFog(vd)*3.); vC=vec4(L*fogT(q),.50*smoothstep(0.,.1,s)*(1.-s)*smoothstep(1.5,5.,d)); vU=(vec2(floor(iB.x*4.),floor(iB.y*4.))+position.xy*.5+.5)*.25; }`,
      `in vec4 vC; in vec2 vU; in float vZ,vSf; out vec4 o; uniform sampler2D uSpray; void main(){ float f=sat((sz()-vZ+vSf*.3)/(vSf*.9)); vec4 t=texture(uSpray,vU); float a=(t.r+t.b*.3)*vC.a*f; o=vec4(vC.rgb*(.75+.6*t.g)*a,a*.85); }`, { uLh: lh, uVel: vel }); e.userData.lh = lh; scene.userData.lh = lh; }

  let over = 0;
  return {
    scene, D, counts: { hits: H.length, drips: DR.length },
    update(t, cam, g) {
      const gi = gustI(t), k = FALL; wd.value.set((WIND[0] * t + GW[0] * gi) * k, (WIND[1] * t + GW[1] * gi) * k); vel.value.set((WIND[0] + GW[0] * g) * k, -k, (WIND[1] + GW[1] * g) * k);
      for (const r of rains) r.g.instanceCount = Math.round(r.n * (.80 + .20 * Math.min(1, g)));
      const lh = scene.userData.lh.value; LEGS.forEach((L, i) => lh[i].set(L[0], L[1], seaH(L[0], L[1] + 1, t), L[2]));
      let e = 0; for (const L of LEGS) { const c = crests(L[0], L[1] + L[2], t, 6.5, .1).slice(-3).reverse(); for (let j = 0; j < 3; j++, e++) { const q = c[j]; if (q) { const bw = bigWave(q.t)[0]; em.value[e].set(L[0], L[1], t - q.t + .12, Math.min(2.9, Math.max(0, q.h * .33) + bw * .24)); ep.value[e].set(L[2], q.h, 0, 0); } else em.value[e].w = 0; } }
      over = 0; for (const x of quayX) { const c = crests(x, QUAY_Z + 1, t, 5, .1).slice(-2).reverse(); for (let j = 0; j < 2; j++, e++) { const q = c[j]; if (q && e < NE) { const s = Math.min(2.4, Math.max(0, (q.h - .5) * .52)); em.value[e].set(x, 0, t - q.t + .1, s); ep.value[e].set(0, q.h * .9, 0, 0); over = Math.max(over, s * Math.exp(-(t - q.t) * .35)); } else if (e < NE) em.value[e].w = 0; } }
      if (harbor) harbor.over.value.set(Math.min(1.2, over * .7), 0, 0, 0);
    },
    bind(P, L) { D.uDepth.value = P.dt; D.uPj.value.copy(P.D.uPj.value); L.upB.forEach((b, i) => { if (i > 2) return; up.uUp.value[i].set(b.p.x, b.p.y, b.p.z, b.k * 1.3); up.uUd.value[i].set(b.d.x, b.d.y, b.d.z, 0); }); },
  };
}
