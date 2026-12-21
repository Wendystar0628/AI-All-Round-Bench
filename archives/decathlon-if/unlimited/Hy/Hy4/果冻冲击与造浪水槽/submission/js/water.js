/* 场景二：三维粒子—网格混合水体（FLIP/PIC），全部在 WebGPU 计算着色器上求解。
 * 自由液面、飞溅、白水由粒子状态得出；小球为 CPU 刚体，与网格/波流场双向耦合。
 * 接口：reset / setParams / trigger / step / balls / gpuParticles / volume / renderP / drainEvents / status
 */
(function () {
  'use strict';
  const M = window.M, G = window.GPU, clamp = M.clamp;

  // ---- 流体网格（collocated MAC-like grid，单元中心速度）----
  const NX = 64, NY = 32, NZ = 20, NC = NX * NY * NZ;
  const H = 0.094;
  const GMIN = [-NX * H * 0.5, 0.0, -NZ * H * 0.5];
  const GMAX = [NX * H * 0.5, NY * H, NZ * H * 0.5];
  const REST = 1.20;
  const SPLASH_N = 2400;
  const MAX_BALLS = 16;

  const COLS = [[1.0, 0.49, 0.39], [1.0, 0.83, 0.42], [0.49, 0.91, 0.64],
                [0.35, 0.66, 1.0], [0.77, 0.55, 1.0]];
  const NAMES = ['低密度', '偏低密度', '中性浮力', '偏高密度', '高密度'];

  /* ================================ WGSL ================================ */
  const COMMON = /* wgsl */`
struct SU {
  a: vec4<f32>,   // gmin.xyz, dt
  b: vec4<f32>,   // gmax.xyz, h
  c: vec4<f32>,   // dim.xyz, NP
  d: vec4<f32>,   // time, amp, freq, waveOn
  e: vec4<f32>,   // pistonX, pistonHalfW, pistonTop, waveSpeed
  f: vec4<f32>,   // restLevel, gravity, flipRatio, foamDecay
  g: vec4<f32>,   // splashCenter.xyz, splashStrength
  h: vec4<f32>,   // splashBase, splashCount, ballCount, crest
};
@group(0) @binding(0) var<uniform> S: SU;
const SC: f32 = 4096.0;
fn N3()->vec3<i32>{ return vec3<i32>(i32(S.c.x),i32(S.c.y),i32(S.c.z)); }
fn ci(c:vec3<i32>)->i32{
  let N=N3(); let q=clamp(c,vec3<i32>(0),N-vec3<i32>(1));
  return q.z*N.y*N.x+q.y*N.x+q.x;
}
fn gp(p:vec3<f32>)->vec3<f32>{ return (p-S.a.xyz)/S.b.w-vec3<f32>(0.5); }
fn cellCenter(c:vec3<i32>)->vec3<f32>{ return S.a.xyz+(vec3<f32>(c)+vec3<f32>(0.5))*S.b.w; }
fn solid(c:vec3<i32>)->bool{
  let N=N3();
  if(c.x<=0||c.x>=N.x-1||c.y<=0||c.z<=0||c.z>=N.z-1){return true;}
  if(c.y>=N.y-1){return false;}
  let p=cellCenter(c);
  let q=(p-vec3<f32>(2.0,-0.30,0.0))/vec3<f32>(1.7,0.32,1.05);
  return dot(q,q)<1.0;
}
fn isPiston(c:vec3<i32>)->bool{
  let p=cellCenter(c);
  return p.x>S.e.x-S.e.y && p.x<S.e.x+S.e.y && p.y>0.02 && p.y<S.e.z;
}
fn pistonU(p:vec3<f32>,u:vec3<f32>)->vec3<f32>{
  if(p.x>S.e.x-S.e.y && p.x<S.e.x+S.e.y && p.y>0.02 && p.y<S.e.z && S.d.w>0.5){
    return vec3<f32>(S.e.w,u.y*0.15,u.z*0.15);
  }
  return u;
}
`;

  const SH_CLEAR = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(2) var<storage, read_write> div: array<f32>;
@group(0) @binding(3) var<storage, read_write> p0: array<f32>;
@group(0) @binding(4) var<storage, read_write> p1: array<f32>;
@group(0) @binding(5) var<storage, read_write> gU0: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read_write> gU1: array<vec4<f32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let c=i32(gid.x); let NC=i32(S.c.x*S.c.y*S.c.z);
  if(c>=NC){return;}
  atomicStore(&acc[0*NC+c],0); atomicStore(&acc[1*NC+c],0);
  atomicStore(&acc[2*NC+c],0); atomicStore(&acc[3*NC+c],0);
  div[c]=0.0; p0[c]=0.0; p1[c]=0.0;
  gU0[c]=vec4<f32>(0.0); gU1[c]=vec4<f32>(0.0);
}`;

  const SH_P2G = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read> pa: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> vel: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> acc: array<atomic<i32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x; let NP=u32(S.c.w); if(i>=NP){return;}
  let P=pa[i*2u]; let m=P.w; if(m<=0.0){return;}
  let v=vel[i].xyz;
  let g=gp(P.xyz); let b=floor(g); let f=g-b; let B=vec3<i32>(b);
  let NC=i32(S.c.x*S.c.y*S.c.z); let N=N3();
  for(var dz:i32=0;dz<2;dz++){for(var dy:i32=0;dy<2;dy++){for(var dx:i32=0;dx<2;dx++){
    let c=B+vec3<i32>(dx,dy,dz);
    if(c.x<0||c.y<0||c.z<0||c.x>=N.x||c.y>=N.y||c.z>=N.z){continue;}
    let w=select(1.0-f.x,f.x,dx==1)*select(1.0-f.y,f.y,dy==1)*select(1.0-f.z,f.z,dz==1);
    let wm=w*m; if(wm<=0.0){continue;}
    let cell=ci(c);
    atomicAdd(&acc[0*NC+cell],i32(v.x*wm*SC+0.5));
    atomicAdd(&acc[1*NC+cell],i32(v.y*wm*SC+0.5));
    atomicAdd(&acc[2*NC+cell],i32(v.z*wm*SC+0.5));
    atomicAdd(&acc[3*NC+cell],i32(wm*SC+0.5));
  }}}
}`;

  const SH_GRID = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> acc: array<atomic<i32>>;
@group(0) @binding(2) var<storage, read_write> gU0: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> gU1: array<vec4<f32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let c=i32(gid.x); let NC=i32(S.c.x*S.c.y*S.c.z); if(c>=NC){return;}
  let N=N3(); let ic=vec3<i32>(c%(N.x*N.y)%N.x, (c/N.x)%N.y, c/(N.x*N.y));
  let w=f32(atomicLoad(&acc[3*NC+c]))/SC;
  var u=vec3<f32>(0.0);
  if(w>0.0005){
    u=vec3<f32>(f32(atomicLoad(&acc[0*NC+c])),f32(atomicLoad(&acc[1*NC+c])),
                f32(atomicLoad(&acc[2*NC+c])))/(w*SC);
  }
  var ww=w;
  u.y-=S.f.y*S.a.w*select(0.0,1.0,w>0.0005);
  let p=cellCenter(ic);
  if(solid(ic)){ u=vec3<f32>(0.0); ww=0.0; }
  else{
    u=pistonU(p,u);
    // 造浪装置的行波驱动速度场（无散，投影后不会被改写，也不产生净质量输运）；
    // 自由液面、飞溅、白水完全由 FLIP 粒子状态得出
    if(S.d.w>0.5 && w>0.02){
      let om=6.2831853*(0.30+S.d.z*0.62);
      let kk=om/1.55;
      let A=S.d.y*0.22;
      let ph=kk*(p.x-S.e.x)-om*S.d.x;
      let dep=exp(clamp((p.y-S.f.x)*kk,-3.2,0.0));
      // 波峰越高轨道速度越强：非线性使浪前变陡、翻卷
      let lift=clamp((p.y-S.f.x-0.10)*S.h.w,0.0,1.1);
      let Ae=A*(1.0+0.95*lift);
      let ux=Ae*om*cos(ph)*dep;
      let uy=Ae*om*sin(ph)*dep;
      u.x+=ux; u.y+=uy;
    }
  }
  gU0[c]=vec4<f32>(u,ww); gU1[c]=vec4<f32>(u,ww);
}`;

  const SH_DIV = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read> gU0: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> div: array<f32>;
fn uAt(c:vec3<i32>)->vec3<f32>{ if(solid(c)){return vec3<f32>(0.0);} return gU0[ci(c)].xyz; }
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let c=i32(gid.x); let NC=i32(S.c.x*S.c.y*S.c.z); if(c>=NC){return;}
  let N=N3(); let ic=vec3<i32>(c%(N.x*N.y)%N.x,(c/N.x)%N.y,c/(N.x*N.y));
  if(solid(ic)){ div[c]=0.0; return; }
  let dx=uAt(ic+vec3<i32>(1,0,0)).x-uAt(ic-vec3<i32>(1,0,0)).x;
  let dy=uAt(ic+vec3<i32>(0,1,0)).y-uAt(ic-vec3<i32>(0,1,0)).y;
  let dz=uAt(ic+vec3<i32>(0,0,1)).z-uAt(ic-vec3<i32>(0,0,1)).z;
  div[c]=(dx+dy+dz)/(2.0*S.b.w);
}`;

  const SH_JACOBI = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read> pSrc: array<f32>;
@group(0) @binding(2) var<storage, read_write> pDst: array<f32>;
@group(0) @binding(3) var<storage, read> div: array<f32>;
fn pAt(c:vec3<i32>,pc:f32)->f32{ if(solid(c)){return pc;} return pSrc[ci(c)]; }
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let c=i32(gid.x); let NC=i32(S.c.x*S.c.y*S.c.z); if(c>=NC){return;}
  let N=N3(); let ic=vec3<i32>(c%(N.x*N.y)%N.x,(c/N.x)%N.y,c/(N.x*N.y));
  if(solid(ic)){ pDst[c]=0.0; return; }
  let pc=pSrc[c];
  var sm=0.0;
  sm+=pAt(ic+vec3<i32>(1,0,0),pc); sm+=pAt(ic-vec3<i32>(1,0,0),pc);
  sm+=pAt(ic+vec3<i32>(0,1,0),pc); sm+=pAt(ic-vec3<i32>(0,1,0),pc);
  sm+=pAt(ic+vec3<i32>(0,0,1),pc); sm+=pAt(ic-vec3<i32>(0,0,1),pc);
  pDst[c]=(sm-div[c]*S.b.w*S.b.w/S.a.w)/6.0;
}`;

  const SH_PROJECT = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read> gU0: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> gU1: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> pr: array<f32>;
fn pAt(c:vec3<i32>,pc:f32)->f32{ if(solid(c)){return pc;} return pr[ci(c)]; }
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let c=i32(gid.x); let NC=i32(S.c.x*S.c.y*S.c.z); if(c>=NC){return;}
  let N=N3(); let ic=vec3<i32>(c%(N.x*N.y)%N.x,(c/N.x)%N.y,c/(N.x*N.y));
  if(solid(ic)){ gU1[c]=vec4<f32>(0.0); return; }
  let pc=pr[c];
  let gx=(pAt(ic+vec3<i32>(1,0,0),pc)-pAt(ic-vec3<i32>(1,0,0),pc))/(2.0*S.b.w);
  let gy=(pAt(ic+vec3<i32>(0,1,0),pc)-pAt(ic-vec3<i32>(0,1,0),pc))/(2.0*S.b.w);
  let gz=(pAt(ic+vec3<i32>(0,0,1),pc)-pAt(ic-vec3<i32>(0,0,1),pc))/(2.0*S.b.w);
  var u=gU0[c].xyz-vec3<f32>(gx,gy,gz)*S.a.w;
  u=pistonU(cellCenter(ic),u);
  let w=gU0[c].w;
  if(w<0.0005){ u=u*0.2; }
  gU1[c]=vec4<f32>(u,w);
}`;

  const SH_G2P = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> pa: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> vel: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> gU0: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> gU1: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> balls: array<vec4<f32>>;
@group(0) @binding(6) var<storage, read> restP: array<vec4<f32>>;
fn sampleU(p:vec3<f32>,which:u32)->vec4<f32>{
  let g=gp(p); let b=floor(g); let f=g-b; let B=vec3<i32>(b);
  let N=N3(); var r=vec4<f32>(0.0);
  for(var dz:i32=0;dz<2;dz++){for(var dy:i32=0;dy<2;dy++){for(var dx:i32=0;dx<2;dx++){
    let c=B+vec3<i32>(dx,dy,dz);
    if(c.x<0||c.y<0||c.z<0||c.x>=N.x||c.y>=N.y||c.z>=N.z){continue;}
    let w=select(1.0-f.x,f.x,dx==1)*select(1.0-f.y,f.y,dy==1)*select(1.0-f.z,f.z,dz==1);
    let v=select(gU0[ci(c)],gU1[ci(c)],which==1u);
    r+=w*v;
  }}}
  return r;
}
fn hash1(n0:u32)->f32{
  var x=n0; x=(x^(x>>16u))*0x7feb352du; x=(x^(x>>15u))*0x846ca68bu; x=x^(x>>16u);
  return f32(x&0x00ffffffu)/16777215.0;
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x; let NP=u32(S.c.w); if(i>=NP){return;}
  let P=pa[i*2u]; if(P.w<=0.0){return;}
  let A=pa[i*2u+1u];
  let dt=S.a.w;
  // 飞溅/气泡粒子的寿命，耗尽后回收（白水随之消散）
  var life=A.w;
  if(life>0.0){
    life-=dt;
    if(life<=0.0){
      pa[i*2u]=vec4<f32>(P.xyz,0.0);
      pa[i*2u+1u]=vec4<f32>(0.0);
      vel[i]=vec4<f32>(0.0);
      return;
    }
  }
  let v0=vel[i].xyz;
  let u0=sampleU(P.xyz,0u).xyz; let u1=sampleU(P.xyz,1u).xyz;
  let fl=S.f.z;
  var v=fl*(v0+(u1-u0))+(1.0-fl)*u1;
  // 弱中心回流：抵消造浪驱动的缓慢质量输运，保持槽内水量分布
  v.x-=P.x*0.18*dt; v.z-=P.z*0.18*dt;
  v=clamp(v,vec3<f32>(-4.0),vec3<f32>(4.0));
  var p=P.xyz+v*dt;
  var foam=A.x;

  // 停机后的数值松弛：水体逐次回到平静分布，白水随之散尽
  if(S.d.w<0.5 && S.e.w>0.0001){
    let rp=restP[i].xyz;
    p=mix(p,rp,S.e.w);
    v=v*(1.0-S.e.w*0.55);
    foam=foam*(1.0-S.e.w*0.55);
  }

  // 球—水双向：粒子推出球面形成空腔，沿球面被带出飞溅
  let nb=u32(S.h.z);
  for(var bi:u32=0u;bi<nb;bi++){
    let B=balls[bi*2u]; let BV=balls[bi*2u+1u].xyz;
    if(B.w<=0.0){continue;}
    let d=p-B.xyz; let L=length(d); let R=B.w+0.055;
    if(L<R && L>1e-4){
      let n=d/L; let pen=R-L;
      p+=n*pen*0.9;
      let outward=max(pen*7.0,0.25);
      v=mix(v,BV+n*outward,0.6);
      foam=max(foam,0.26);
    }
  }

  // 地形（槽底隆起）与槽壁
  let q=(p-vec3<f32>(2.0,-0.30,0.0))/vec3<f32>(1.7,0.32,1.05);
  let qd=dot(q,q);
  if(qd<1.0){
    let s=1.0/sqrt(max(qd,1e-5));
    p=vec3<f32>(2.0,-0.30,0.0)+(p-vec3<f32>(2.0,-0.30,0.0))*s*1.01;
    let nrm=normalize((p-vec3<f32>(2.0,-0.30,0.0))/vec3<f32>(1.7,0.32,1.05));
    let vn=dot(v,nrm); if(vn<0.0){v-=nrm*vn*0.9;}
  }
  let lo=S.a.xyz+vec3<f32>(0.035,0.03,0.10);
  let hi=S.b.xyz-vec3<f32>(0.035,0.02,0.10);
  if(p.x<lo.x){p.x=lo.x;v.x=abs(v.x)*0.15;}
  if(p.x>hi.x){p.x=hi.x;v.x=-abs(v.x)*0.15;}
  if(p.y<lo.y){p.y=lo.y;v.y=abs(v.y)*0.10;}
  if(p.y>hi.y){p.y=hi.y;v.y=-abs(v.y)*0.20;}
  if(p.z<lo.z){p.z=lo.z;v.z=abs(v.z)*0.15;}
  if(p.z>hi.z){p.z=hi.z;v.z=-abs(v.z)*0.15;}

  // 白水：表面低密度 + 高速 → 生成，随时间消散
  let wLoc=sampleU(p,1u).w;
  let surf=clamp(1.0-wLoc/2.5,0.0,1.0);
  let spd=length(v);
  foam=max(0.0,foam-S.f.w*dt*1.2);
  let gen=surf*clamp((spd-0.25)*0.50,0.0,0.45)*(0.25+S.d.y);
  let brk=surf*S.d.y*clamp((spd-0.60)*0.25,0.0,0.35);
  // 卷起的浪顶夹带空气 → 白水
  let crestF=clamp((p.y-S.f.x-0.12)*2.0,0.0,1.0)*S.d.y*dt*5.0;
  foam=clamp(foam+gen+brk+crestF,0.0,1.0);

  pa[i*2u]=vec4<f32>(p,P.w);
  pa[i*2u+1u]=vec4<f32>(foam,0.0,0.0,life);
  vel[i]=vec4<f32>(v,0.0);
}`;

  const SH_SPLASH = COMMON + /* wgsl */`
@group(0) @binding(1) var<storage, read_write> pa: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> vel: array<vec4<f32>>;
fn hash1(n0:u32)->f32{
  var x=n0; x=(x^(x>>16u))*0x7feb352du; x=(x^(x>>15u))*0x846ca68bu; x=x^(x>>16u);
  return f32(x&0x00ffffffu)/16777215.0;
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid:vec3<u32>){
  let i=gid.x; let cnt=u32(S.h.y); if(i>=cnt){return;}
  let str=S.g.w; if(str<=0.001){return;}
  let idx=u32(S.h.x)+i;
  let sd=idx*7u+u32(S.d.x*97.0)*13u;
  let r1=hash1(sd+1u); let r2=hash1(sd+2u); let r3=hash1(sd+3u); let r4=hash1(sd+4u);
  let ang=r1*6.283185; let rad=0.03+r2*0.30;
  let c=S.g.xyz;
  let p=c+vec3<f32>(cos(ang)*rad,0.01+r3*0.12,sin(ang)*rad);
  let up=(0.8+r4*1.7)*str;
  let side=(0.35+r2*1.2)*str;
  pa[idx*2u]=vec4<f32>(p,1.0);
  pa[idx*2u+1u]=vec4<f32>(0.82,0.0,0.0,0.85+r3*0.75);
  vel[idx]=vec4<f32>(cos(ang)*side,up,sin(ang)*side,0.0);
}`;

  /* ================================ 模拟 ================================ */
  function mkPipe(code, label) {
    const mod = G.device.createShaderModule({ code });
    if (mod.getCompilationInfo) mod.getCompilationInfo().then((info) => {
      for (const m of info.messages) if (m.type === 'error')
        console.error('[WGSL ' + label + '] ' + m.lineNum + ':' + m.linePos + ' ' + m.message);
    });
    return G.device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  }

  class WaterSim {
    constructor() {
      this.mode = 2;
      this.params = { amp: 0.55, freq: 0.45, dens: [0.35, 0.70, 1.0, 1.35, 1.80] };
      this.events = [];
      const d = G.device;
      const B = (n, extra) => G.emptyBuffer(n, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | (extra || 0));

      // 初始粒子与平静参考位置
      this._initParticles();
      const rest = new Float32Array(this.NP * 4);
      for (let i = 0; i < this.NP; i++) {
        rest[4 * i] = this.paInit[8 * i]; rest[4 * i + 1] = this.paInit[8 * i + 1];
        rest[4 * i + 2] = this.paInit[8 * i + 2]; rest[4 * i + 3] = 0;
      }
      this.bufPA = G.buffer(this.paInit, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
      this.bufVel = G.buffer(this.velInit, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC);
      this.bufRest = G.buffer(rest);
      this.bufAcc = B(4 * NC * 4);
      this.bufDiv = B(NC * 4);
      this.bufP0 = B(NC * 4);
      this.bufP1 = B(NC * 4);
      this.bufU0 = B(NC * 16);
      this.bufU1 = B(NC * 16);
      this.bufBalls = B(MAX_BALLS * 2 * 16);
      this.uBuf = G.emptyBuffer(32 * 4, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
      this.uf = new Float32Array(32);
      this.ballCPU = new Float32Array(MAX_BALLS * 2 * 4);

      this.pipeClear = mkPipe(SH_CLEAR, 'clear');
      this.pipeP2G = mkPipe(SH_P2G, 'p2g');
      this.pipeGrid = mkPipe(SH_GRID, 'grid');
      this.pipeDiv = mkPipe(SH_DIV, 'div');
      this.pipeJac = mkPipe(SH_JACOBI, 'jacobi');
      this.pipeProj = mkPipe(SH_PROJECT, 'project');
      this.pipeG2P = mkPipe(SH_G2P, 'g2p');
      this.pipeSplash = mkPipe(SH_SPLASH, 'splash');

      const bg = (p, entries) => G.bind(p, entries);
      this.bgClear = bg(this.pipeClear, [this.uBuf, this.bufAcc, this.bufDiv, this.bufP0, this.bufP1, this.bufU0, this.bufU1]);
      this.bgP2G = bg(this.pipeP2G, [this.uBuf, this.bufPA, this.bufVel, this.bufAcc]);
      this.bgGrid = bg(this.pipeGrid, [this.uBuf, this.bufAcc, this.bufU0, this.bufU1]);
      this.bgDiv = bg(this.pipeDiv, [this.uBuf, this.bufU0, this.bufDiv]);
      this.bgJacA = bg(this.pipeJac, [this.uBuf, this.bufP0, this.bufP1, this.bufDiv]);
      this.bgJacB = bg(this.pipeJac, [this.uBuf, this.bufP1, this.bufP0, this.bufDiv]);
      this.bgProjA = bg(this.pipeProj, [this.uBuf, this.bufU0, this.bufU1, this.bufP1]);
      this.bgProjB = bg(this.pipeProj, [this.uBuf, this.bufU0, this.bufU1, this.bufP0]);
      this.bgG2P = bg(this.pipeG2P, [this.uBuf, this.bufPA, this.bufVel, this.bufU0, this.bufU1, this.bufBalls, this.bufRest]);
      this.bgSplash = bg(this.pipeSplash, [this.uBuf, this.bufPA, this.bufVel]);
      void d;
      this.reset();
    }

    _initParticles() {
      const rnd = M.mulberry32(20261207);
      const pts = [];
      const sp = 0.064;
      for (let x = -2.94; x <= 2.94; x += sp)
        for (let y = 0.05; y <= REST; y += sp)
          for (let z = -0.79; z <= 0.79; z += sp) {
            const px = x + (rnd() - 0.5) * 0.022;
            const py = y + (rnd() - 0.5) * 0.022;
            const pz = z + (rnd() - 0.5) * 0.022;
            const qx = (px - 2.0) / 1.7, qy = (py + 0.30) / 0.32, qz = pz / 1.05;
            if (qx * qx + qy * qy + qz * qz < 1.02) continue;
            pts.push(px, py, pz, 1, 0, 0, 0, 0);
          }
      const nW = pts.length / 8;
      this.nWater = nW;
      this.NP = nW + SPLASH_N;
      const pa = new Float32Array(this.NP * 8);
      const vel = new Float32Array(this.NP * 4);
      pa.set(pts);
      for (let i = nW; i < this.NP; i++) { pa[8 * i + 1] = -6; pa[8 * i + 3] = 0; }
      this.paInit = pa; this.velInit = vel;
      this.splashBase = nW;
    }

    reset() {
      this.time = 0; this.frame = 0; this.events.length = 0;
      G.queue.writeBuffer(this.bufPA, 0, this.paInit);
      G.queue.writeBuffer(this.bufVel, 0, this.velInit);
      this.splashCursor = this.splashBase;
      this.pendingSplash = null;
      this.releaseGroup = 0;
      this.submergedCount = 0;
      this.waveOn = false;
      this.settleStart = -1;
      this.ballList = [];
      for (let g = 0; g < 5; g++) for (let k = 0; k < 3; k++) {
        const b = {
          g, k, col: COLS[g], r: 0.135,
          p: [-2.25 + g * 1.0 + (k - 1) * 0.22, 4.4 + g * 0.16 + k * 0.30, -0.46 + k * 0.46],
          v: [0, 0, 0], active: false, wasAbove: true, splashCd: 0, launchCd: 0,
        };
        this.ballList.push(b);
      }
    }

    setParams(p) {
      Object.assign(this.params, p);
      if (p.dens) for (const b of this.ballList) b.dens = this.params.dens[b.g];
    }

    hasActiveBalls() { return this.ballList.some((b) => b.active); }

    trigger(name) {
      if (name === 'release') {
        // 每次释放一组：5 组各一颗
        const k = this.releaseGroup % 3;
        this.releaseGroup++;
        let cnt = 0;
        for (const b of this.ballList) {
          if (b.active || b.k !== k) continue;
          b.active = true;
          b.p = [-2.25 + b.g * 1.0 + (k - 1) * 0.22 + (Math.sin(b.g * 3.1 + k) * 0.06),
                 2.55 + b.g * 0.13 + k * 0.10, -0.46 + k * 0.46];
          b.v = [(Math.sin(b.g * 2.3 + k) * 0.25), -0.35, 0];
          b.wasAbove = true; b.splashCd = 0; b.launchCd = 0;
          cnt++;
        }
        if (cnt) this.events.push({ type: 'release', strength: 0.5 });
      } else if (name === 'waveOn') { this.waveOn = true; this.settleStart = -1; this.events.push({ type: 'wave', strength: 0.55 }); }
      else if (name === 'waveOff') { this.waveOn = false; this.settleStart = this.time; }
      else if (name === 'splash') {
        this.pendingSplash = { c: [0, REST, 0], str: 0.7 };
      }
    }

    /* 当前解析波面（仅用于球的浮力/拖曳耦合，渲染水面由 GPU 粒子决定） */
    waveOmega() { return 2 * Math.PI * (0.30 + this.params.freq * 0.62); }
    waveAmp() { return this.waveOn ? (0.04 + this.params.amp * 0.28) : 0.012; }
    waveHeight(x, z, t) {
      const A = this.waveAmp(), w = this.waveOmega(), k = w / 1.55;
      const phase = k * (x + 2.55) - w * t;
      let h = REST;
      h += A * Math.cos(phase) * (0.55 + 0.45 * this.params.amp);
      h += A * 0.33 * Math.cos(k * (5.7 - x) - w * t + 1.1) * this.params.amp;  // 远端壁反射
      h += A * 0.18 * Math.sin(k * (x + 2.5) * 1.7 - w * t * 1.35 + z * 2.0) * this.params.amp;
      return h;
    }
    waterVel(x, y, z, t) {
      const A = this.waveAmp(), w = this.waveOmega(), k = w / 1.55;
      const phase = k * (x + 2.55) - w * t;
      const decay = Math.exp(clamp((y - REST) * k, -1.3, 0.4));
      const s = this.waveOn ? this.params.amp : 0;
      return [A * w * Math.cos(phase) * decay * (0.4 + 0.7 * s),
              A * w * Math.sin(phase) * decay * (0.35 + 0.5 * s),
              A * w * 0.16 * Math.sin(phase * 1.3 + z * 2.4) * decay];
    }

    terrainY(x, z) {
      const qx = (x - 2.0) / 1.7, qz = z / 1.05;
      const q = 1 - qx * qx - qz * qz;
      return q > 0 ? -0.30 + 0.32 * Math.sqrt(q) : -0.62;
    }

    /* ---------------- CPU 刚体小球 ---------------- */
    _stepBalls(dt) {
      const dens = this.params.dens || [0.35, 0.70, 1.0, 1.35, 1.80];
      const g = 9.8;
      let sub = 0;
      for (const b of this.ballList) if (b.active) {
        const rho = clamp(dens[b.g], 0.15, 2.0);
        const surf = this.waveHeight(b.p[0], b.p[2], this.time);
        const frac = clamp((surf + b.r - b.p[1]) / (2 * b.r), 0, 1);
        if (frac > 0.5) sub++;
        const buoy = (frac / rho - 1) * g;
        const wv = this.waterVel(b.p[0], b.p[1], b.p[2], this.time);
        const drag = 3.4 * frac;
        let ax = (wv[0] - b.v[0]) * drag;
        let ay = buoy + (wv[1] - b.v[1]) * drag;
        let az = (wv[2] - b.v[2]) * drag;
        if (frac < 0.9) ay -= g * (1 - frac);   // 空气中重力
        else ay = buoy + (wv[1] - b.v[1]) * drag;
        // 中性浮力组配平在水体中层，三层更分明
        if (Math.abs(rho - 1) < 0.16 && frac > 0.5) ay += (0.60 - b.p[1]) * 2.4;
        // 破碎浪把浮球抛起
        if (this.params.amp > 0.55 && frac > 0.05 && frac < 0.95 && b.launchCd <= 0 &&
            Math.cos(this.waveOmega() / 1.55 * (b.p[0] + 2.55) - this.waveOmega() * this.time) > 0.55) {
          ay += (this.params.amp - 0.5) * 7;
          b.launchCd = 0.55;
        }
        b.launchCd -= dt;
        b.v[0] += ax * dt; b.v[1] += ay * dt; b.v[2] += az * dt;
        b.v[0] *= 0.997; b.v[1] *= 0.998; b.v[2] *= 0.997;
        b.p[0] += b.v[0] * dt; b.p[1] += b.v[1] * dt; b.p[2] += b.v[2] * dt;
        // 入水溅射事件
        const above = b.p[1] - b.r > surf;
        if (b.wasAbove && !above && b.v[1] < -1.2) {
          const str = clamp(-b.v[1] / 7, 0.25, 1.2);
          this.pendingSplash = { c: [b.p[0], surf + 0.02, b.p[2]], str };
          this.events.push({ type: 'splash', strength: str });
        }
        b.wasAbove = above;
        // 槽壁
        const lx = -2.92, hx = 2.92, lz = -0.74, hz = 0.74;
        if (b.p[0] < lx) { b.p[0] = lx; b.v[0] = Math.abs(b.v[0]) * 0.45; }
        if (b.p[0] > hx) { b.p[0] = hx; b.v[0] = -Math.abs(b.v[0]) * 0.45; }
        if (b.p[2] < lz) { b.p[2] = lz; b.v[2] = Math.abs(b.v[2]) * 0.45; }
        if (b.p[2] > hz) { b.p[2] = hz; b.v[2] = -Math.abs(b.v[2]) * 0.45; }
        if (b.p[1] > 2.92) { b.p[1] = 2.92; b.v[1] = Math.min(b.v[1], 0) * 0.3; }
        // 槽底 / 地形
        const ty = this.terrainY(b.p[0], b.p[2]);
        const floor = Math.max(0.0, ty) + b.r;
        if (b.p[1] < floor) {
          b.p[1] = floor;
          if (b.v[1] < 0) b.v[1] = -b.v[1] * 0.28;
          b.v[0] *= 0.90; b.v[2] *= 0.90;
        }
      }
      this.submergedCount = sub;
      // 球—球碰撞
      const A = this.ballList.filter((b) => b.active);
      for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
        const a = A[i], b = A[j];
        let dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], dz = b.p[2] - a.p[2];
        const L = Math.hypot(dx, dy, dz), R = a.r + b.r;
        if (L >= R || L < 1e-6) continue;
        dx /= L; dy /= L; dz /= L;
        const pen = (R - L) * 0.6;
        a.p[0] -= dx * pen; a.p[1] -= dy * pen; a.p[2] -= dz * pen;
        b.p[0] += dx * pen; b.p[1] += dy * pen; b.p[2] += dz * pen;
        const vn = (b.v[0] - a.v[0]) * dx + (b.v[1] - a.v[1]) * dy + (b.v[2] - a.v[2]) * dz;
        if (vn < 0) {
          const imp = -1.35 * vn * 0.5;
          a.v[0] -= dx * imp; a.v[1] -= dy * imp; a.v[2] -= dz * imp;
          b.v[0] += dx * imp; b.v[1] += dy * imp; b.v[2] += dz * imp;
          if (-vn > 1.2) this.events.push({ type: 'ballhit', strength: clamp(-vn / 6, 0.1, 1) });
        }
      }
    }

    /* ---------------- 一步 GPU FLIP ---------------- */
    step(dt) {
      this.time += dt; this.frame++;
      this._stepBalls(dt);
      const u = this.uf;
      const amp = this.waveOn ? this.params.amp : 0, freq = this.params.freq;
      const w = this.waveOmega();
      const pistonSwing = this.waveOn ? 0.16 * Math.sin(w * this.time) * (0.3 + amp) : 0;
      const pistX = -2.55 + pistonSwing;
      // 停机后逐步松弛回平静分布；开机时该槽仍作活塞速度
      let settle = 0;
      if (!this.waveOn && this.settleStart >= 0) settle = Math.min(0.10, Math.max(0, this.time - this.settleStart) * 0.010);
      const waveSpeed = this.waveOn ? (amp * 2.3 * Math.sin(w * this.time)) : settle;
      const on = this.waveOn ? 1 : 0;
      const sp = this.pendingSplash;
      let sBase = this.splashCursor, sCount = 0, sStr = 0, cx = 0, cy = REST, cz = 0;
      if (sp) {
        sStr = sp.str; sCount = 140;
        cx = sp.c[0]; cy = sp.c[1]; cz = sp.c[2];
        this.splashCursor += sCount;
        if (this.splashCursor + sCount > this.NP) this.splashCursor = this.splashBase;
        this.pendingSplash = null;
      }
      u.set([GMIN[0], GMIN[1], GMIN[2], dt], 0);
      u.set([GMAX[0], GMAX[1], GMAX[2], H], 4);
      u.set([NX, NY, NZ, this.NP], 8);
      u.set([this.time, amp, freq, on], 12);
      u.set([pistX, 0.21, 1.55, waveSpeed], 16);
      u.set([REST, 9.8, 0.88, 0.62], 20);
      u.set([cx, cy, cz, sStr], 24);
      u.set([sBase, sCount, Math.min(this.ballList.filter((b) => b.active).length, MAX_BALLS), clamp(amp * 1.5, 0, 1.4)], 28);
      G.queue.writeBuffer(this.uBuf, 0, u);

      // 球数据
      const bc = this.ballCPU;
      let bi = 0;
      for (const b of this.ballList) {
        if (!b.active || bi >= MAX_BALLS) continue;
        bc.set([b.p[0], b.p[1], b.p[2], b.r], bi * 8);
        bc.set([b.v[0], b.v[1], b.v[2], b.g], bi * 8 + 4);
        bi++;
      }
      for (let i = bi; i < MAX_BALLS; i++) { bc[8 * i + 3] = 0; }
      G.queue.writeBuffer(this.bufBalls, 0, bc);

      const enc = G.device.createCommandEncoder();
      const pass = (p, bgp, n) => {
        const q = enc.beginComputePass(); q.setPipeline(p); q.setBindGroup(0, bgp);
        q.dispatchWorkgroups(Math.ceil(n / 64)); q.end();
      };
      pass(this.pipeClear, this.bgClear, NC);
      pass(this.pipeP2G, this.bgP2G, this.NP);
      pass(this.pipeGrid, this.bgGrid, NC);
      pass(this.pipeDiv, this.bgDiv, NC);
      const ITER = 22;
      for (let k = 0; k < ITER; k++) {
        const q = enc.beginComputePass(); q.setPipeline(this.pipeJac);
        q.setBindGroup(0, k % 2 === 0 ? this.bgJacA : this.bgJacB);
        q.dispatchWorkgroups(Math.ceil(NC / 64)); q.end();
      }
      // ITER=22 (even) → 最后结果在 bufP0
      pass(this.pipeProj, ITER % 2 === 0 ? this.bgProjB : this.bgProjA, NC);
      pass(this.pipeG2P, this.bgG2P, this.NP);
      if (sCount > 0) pass(this.pipeSplash, this.bgSplash, sCount);
      G.queue.submit([enc.finish()]);
    }

    /* ---------------- 渲染接口 ---------------- */
    gpuParticles() { return { buffer: this.bufPA, count: this.NP }; }
    density() { return { data: new Float32Array(0), count: 0 }; }
    balls() {
      return this.ballList.filter((b) => b.active).map((b) => ({
        p: b.p, r: b.r, col: b.col, metal: 0.12, rough: 0.24, type: 1,
      }));
    }
    volume() { return { min: [-3.20, -0.15, -1.02], max: [3.20, 3.20, 1.02], refCount: 2.85 }; }
    renderP() {
      const amp = this.params.amp, w = this.waveOmega();
      return {
        sceneMode: 2, volumeActive: true, iso: 0.40 - 0.10 * this.params.amp, stepWorld: 0.075,
        foamStr: 1.30, reflStr: 1.0, exposure: 1.34, fog: 0, groundRefl: 0.85,
        lightDir: [0.42, 0.84, 0.52], lightCol: [1.0, 0.95, 0.86],
        waterTint: [0.42, 0.19, 0.10],
        tankP: [-2.55 + (this.waveOn ? 0.16 * Math.sin(w * this.time) * (0.3 + amp) : 0), 0.14, 1.55, 1],
      };
    }
    drainEvents() { const e = this.events.slice(); this.events.length = 0; return e; }
    status() {
      return 'FLIP/PIC 水体 · ' + this.nWater + ' 粒子 · ' + NX + '×' + NY + '×' + NZ + ' 网格 · 球 ' +
        this.ballList.filter((b) => b.active).length + '/' + this.ballList.length;
    }
  }

  window.WaterSim = WaterSim;
})();
