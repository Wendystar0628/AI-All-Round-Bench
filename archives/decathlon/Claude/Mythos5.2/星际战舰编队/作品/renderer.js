(function (tideline) {
'use strict';
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]
];
const unit = v => mul(v, 1 / (Math.hypot(...v) || 1));
const lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
function random(seed) {
  return () => {
    let x = seed += 0x6d2b79f5;
    x = Math.imul(x ^ x >>> 15, x | 1);
    x ^= x + Math.imul(x ^ x >>> 7, x | 61);
    return ((x ^ x >>> 14) >>> 0) / 4294967296;
  };
}
function material(hex, glow = 0, roughness = 0.5, hot = 0, sheen = 0) {
  const n = parseInt(hex, 16);
  return [[n >> 16, n >> 8 & 255, n & 255].map(v => (v / 255) ** 2.2), glow, roughness, hot, sheen].flat();
}
class Blocks {
  constructor() {
    this.vertices = [];
    this.indices = [];
    this.planes = Array.from({length:6},()=>new Map());
  }
  quad(points, normal, mat, shade = 1) {
    const i = this.vertices.length / 13;
    const [r, g, b, glow, rough, hot, sheen] = mat;
    for (const p of points) this.vertices.push(...p, ...normal, r * shade, g * shade, b * shade, glow, rough, hot, sheen);
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return this;
  }
  box(x0, y0, z0, x1, y1, z1, mat, shade = 1, faces = 63) {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return this;
    const lo = [x0, y0, z0], hi = [x1, y1, z1];
    for (let i = 0; i < 6; i++) {
      if (!(faces & (1 << i))) continue;
      const axis=i>>1, u=(axis+1)%3, v=(axis+2)%3;
      const plane=i%2===0?hi[axis]:lo[axis], groups=this.planes[i];
      if(!groups.has(plane)) groups.set(plane,[]);
      groups.get(plane).push([lo[u],lo[v],hi[u],hi[v],mat,shade]);
    }
    return this;
  }
  finish() {
    const zero=[0,0,0];
    for(let i=0;i<6;i++) for(const [plane,surfaces] of this.planes[i]){
      // Resolve stacked paint, cladding and adjoining faces on the integer plane.
      // Later plates own the overlapping area.
      for(let j=surfaces.length-1;j>=0;j--){
        const [x,y,X,Y,mat,shade]=surfaces[j];
        let faces=[[x,y,X,Y]];
        for(let k=j+1;k<surfaces.length&&faces.length;k++){
          const [l,b,h,t]=surfaces[k];
          if(l>=X||h<=x||b>=Y||t<=y) continue;
          const rest=[];
          for(const f of faces){
            const [a,c,A,C]=f, u=Math.max(a,l),v=Math.max(c,b),U=Math.min(A,h),V=Math.min(C,t);
            if(u>=U||v>=V){rest.push(f);continue;}
            if(a<u) rest.push([a,c,u,C]);
            if(U<A) rest.push([U,c,A,C]);
            if(c<v) rest.push([u,c,U,v]);
            if(V<C) rest.push([u,V,U,C]);
          }
          faces=rest;
        }
        for(const f of faces) this.face(i>>1,i%2===0?1:-1,plane,...f,mat,zero,shade);
      }
    }
    for(const map of this.planes) map.clear();
  }
  // An exposed rectangular run from the common voxel grid.
  face(axis, dir, plane, u0, v0, u1, v1, mat, shift, shade = 1, lightingNormal = null) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const normal = [0, 0, 0];
    normal[axis] = dir;
    const uv = dir > 0 ? [[u0,v0],[u1,v0],[u1,v1],[u0,v1]] : [[u0,v1],[u1,v1],[u1,v0],[u0,v0]];
    const points = uv.map(([x,y]) => {
      const p = [0,0,0];
      p[axis] = plane - shift[axis]; p[u] = x - shift[u]; p[v] = y - shift[v];
      return p;
    });
    return this.quad(points, lightingNormal || normal, mat, shade);
  }
}

// Opaque hulls share this sparse voxel grid. Each y/z row stores ordered x runs.
class HullBlocks extends Blocks {
  constructor() {
    super();
    this.cuboids=[];
    this.palette=[null];
    this.tags=new Map();
    this.curved={box:(...args)=>this.record(true,...args)};
  }
  box(...args) {
    this.record(false,...args);
    return this;
  }
  record(curved,x,y,z,X,Y,Z,mat,shade=1) {
    if(X<=x || Y<=y || Z<=z) return;
    let colors=this.tags.get(mat);
    if(!colors){ colors=new Map(); this.tags.set(mat,colors); }
    const key=curved?'curved':shade;
    let tag=colors.get(key);
    if(tag===undefined){
      tag=this.palette.length;
      colors.set(key,tag);
      this.palette.push({mat,shade:curved?1:shade,curved});
    }
    this.cuboids.push([x,y,z,X,Y,Z,tag]);
  }
  finish() {
    if(!this.cuboids.length) return;
    let x0=Infinity,x1=-Infinity,y0=Infinity,z0=Infinity,y1=-Infinity,z1=-Infinity;
    for(const [x,y,z,X,Y,Z] of this.cuboids){
      x0=Math.min(x0,x); x1=Math.max(x1,X);
      y0=Math.min(y0,y); z0=Math.min(z0,z);
      y1=Math.max(y1,Y); z1=Math.max(z1,Z);
    }
    const height=y1-y0, rows=new Array(height*(z1-z0));
    const index=(y,z)=>(z-z0)*height+y-y0;
    for(const [x,y,z,X,Y,Z,value] of this.cuboids){
      for(let k=z;k<Z;k++) for(let j=y;j<Y;j++){
        const i=index(j,k), old=rows[i];
        if(!old){ rows[i]=[x,X,value]; continue; }
        const next=[];
        let inserted=false;
        for(let m=0;m<old.length;m+=3){
          const a=old[m],b=old[m+1],tag=old[m+2];
          if(b<=x){ next.push(a,b,tag); continue; }
          if(a>=X){
            if(!inserted){ next.push(x,X,value); inserted=true; }
            next.push(a,b,tag);
          }else{
            if(a<x) next.push(a,x,tag);
            if(b>X){
              if(!inserted){ next.push(x,X,value); inserted=true; }
              next.push(X,b,tag);
            }
          }
        }
        if(!inserted) next.push(x,X,value);
        let end=0;
        for(let m=0;m<next.length;m+=3){
          const a=next[m],b=next[m+1],tag=next[m+2];
          if(end && next[end-2]===a && next[end-1]===tag) next[end-2]=b;
          else { next[end++]=a; next[end++]=b; next[end++]=tag; }
        }
        next.length=end;
        rows[i]=next;
      }
    }
    this.cuboids.length=0;
    this.tags.clear();

    const at=(y,z)=>y>=y0&&y<y1&&z>=z0&&z<z1?rows[index(y,z)]:undefined;
    const solidRows=rows.map(row=>{
      const solid=[];
      for(let j=0;j<row.length;j+=3){
        if(solid.length&&solid.at(-1)===row[j]) solid[solid.length-1]=row[j+1];
        else solid.push(row[j],row[j+1]);
      }
      return solid;
    });
    const solidAt=(y,z)=>y>=y0&&y<y1&&z>=z0&&z<z1?solidRows[index(y,z)]:undefined;
    function coverage(lo,hi,row) {
      if(!row) return 0;
      let total=0;
      for(let j=0;j<row.length && row[j]<hi;j+=2){
        const a=row[j],b=row[j+1];
        if(b>lo) total+=(b<hi?b:hi)-(a>lo?a:lo);
      }
      return total;
    }
    const cachedSlopes=new Map(), stride=x1-x0;
    function softenedNormal(p,axis,dir) {
      // The opposing slices of this local volume filter give a hull normal
      // at a scale above the unit stair, while its cut edges stay on the grid.
      const [x,y,z]=p.map(Math.floor), key=index(y,z)*stride+x-x0;
      let g=cachedSlopes.get(key);
      if(!g){
        g=[0,0,0];
        const left=x-4,right=x+4;
        for(let u=-3;u<=3;u++){
          for(let v=-3;v<=3;v++){
            const row=solidAt(y+u,z+v);
            if(!row) continue;
            for(let j=0;j<row.length&&row[j]<=right;j+=2){
              const a=row[j],b=row[j+1];
              if(a<=left&&b>left) g[0]++;
              if(b>right) g[0]--;
            }
          }
          g[1]+=coverage(x-3,x+4,solidAt(y-4,z+u))-coverage(x-3,x+4,solidAt(y+4,z+u));
          g[2]+=coverage(x-3,x+4,solidAt(y+u,z-4))-coverage(x-3,x+4,solidAt(y+u,z+4));
        }
        cachedSlopes.set(key,g);
      }
      if(g[axis]*dir<=0) return null;
      const n=unit(g);
      n[axis]+=dir*.11;
      return unit(n);
    }

    // Join matching exposed runs in the scan direction before creating quads.
    const faces=[], open=Array.from({length:6},()=>new Map());
    function expose(axis,dir,plane,line,lo,hi,tag){
      if(hi<=lo) return;
      const group=open[axis*2+(dir<0?1:0)];
      const key=plane+':'+lo+':'+hi+':'+tag;
      const prior=group.get(key);
      if(prior && prior.last===line) prior.last=line+1;
      else{
        const f={axis,dir,plane,first:line,last:line+1,lo,hi,tag};
        group.set(key,f); faces.push(f);
      }
    }
    function exposeAgainst(axis,dir,plane,line,row,other) {
      let cursor=0;
      for(let j=0;j<row.length;j+=3){
        let x=row[j];
        const end=row[j+1], tag=row[j+2];
        if(other) {
          while(cursor<other.length && other[cursor+1]<=x) cursor+=3;
          while(cursor<other.length && other[cursor]<end) {
            expose(axis,dir,plane,line,x,other[cursor],tag);
            x=Math.max(x,other[cursor+1]);
            if(x>=end) break;
            cursor+=3;
          }
        }
        expose(axis,dir,plane,line,x,end,tag);
      }
    }
    for(let z=z0;z<z1;z++){
      const sides=[new Map(),new Map()];
      function exposedEnd(dir,x,y,tag){
        const map=sides[dir>0?0:1], strip=map.get(x);
        if(!strip){ map.set(x,[y,y+1,tag]); return; }
        const n=strip.length;
        if(strip[n-2]===y && strip[n-1]===tag) strip[n-2]=y+1;
        else strip.push(y,y+1,tag);
      }
      for(let y=y0;y<y1;y++){
        const row=at(y,z);
        if(!row) continue;
        for(let j=0;j<row.length;j+=3){
          if(j===0 || row[j-2]!==row[j]) exposedEnd(-1,row[j],y,row[j+2]);
          if(j+3===row.length || row[j+3]!==row[j+1]) exposedEnd(1,row[j+1],y,row[j+2]);
        }
        exposeAgainst(1,-1,y,z,row,at(y-1,z));
        exposeAgainst(1,1,y+1,z,row,at(y+1,z));
        exposeAgainst(2,-1,z,y,row,at(y,z-1));
        exposeAgainst(2,1,z+1,y,row,at(y,z+1));
      }
      for(let s=0;s<sides.length;s++) for(const [x,strip] of sides[s]){
        for(let j=0;j<strip.length;j+=3) expose(0,s===0?1:-1,x,z,strip[j],strip[j+1],strip[j+2]);
      }
    }
    const origin=[0,0,0];
    for(const f of faces){
      // Canonical quad axes are (y,z), (z,x) and (x,y) respectively.
      const uv=f.axis===1?[f.first,f.lo,f.last,f.hi]:[f.lo,f.first,f.hi,f.last];
      const color=this.palette[f.tag];
      let normal=null;
      if(color.curved){
        const p=[0,0,0];
        p[f.axis]=f.plane-f.dir*.5;
        p[(f.axis+1)%3]=(uv[0]+uv[2])*.5;
        p[(f.axis+2)%3]=(uv[1]+uv[3])*.5;
        normal=softenedNormal(p,f.axis,f.dir);
      }
      this.face(f.axis,f.dir,f.plane,...uv,color.mat,origin,color.shade,normal);
    }
  }
}
function transform(pos = [0,0,0], yaw = 0, pitch = 0, roll = 0) {
  const a = Math.cos(yaw), b = Math.sin(yaw);
  const c = Math.cos(pitch), d = Math.sin(pitch);
  const e = Math.cos(roll), f = Math.sin(roll);
  return new Float32Array([
    a*e + b*d*f, c*f, -b*e + a*d*f, 0,
    -a*f + b*d*e, c*e, b*f + a*d*e, 0,
    b*c, -d, a*c, 0,
    ...pos, 1
  ]);
}
const IDENTITY = transform();
function point(m, p) {
  const [x,y,z] = p;
  return [m[0]*x + m[4]*y + m[8]*z + m[12], m[1]*x + m[5]*y + m[9]*z + m[13], m[2]*x + m[6]*y + m[10]*z + m[14]];
}
function product(a,b) {
  const m = new Float32Array(16);
  for (let i=0;i<4;i++) {
    for (let j=0;j<4;j++) m[i*4+j] = a[j]*b[i*4] + a[j+4]*b[i*4+1] + a[j+8]*b[i*4+2] + a[j+12]*b[i*4+3];
  }
  return m;
}
function view(eye, target, tilt = 0) {
  const f = unit(sub(target, eye));
  let right = unit(cross(f, [0,1,0]));
  let up = cross(right, f);
  if (tilt) {
    const c = Math.cos(tilt), s = Math.sin(tilt);
    [right, up] = [add(mul(right,c),mul(up,s)), add(mul(up,c),mul(right,-s))];
  }
  return {
    eye, f, right, up,
    matrix: new Float32Array([
      right[0],up[0],-f[0],0, right[1],up[1],-f[1],0, right[2],up[2],-f[2],0,
      -dot(right,eye),-dot(up,eye),dot(f,eye),1
    ])
  };
}
function perspective(k, aspect, n, f) {
  return new Float32Array([1/(k*aspect),0,0,0, 0,1/k,0,0, 0,0,(n+f)/(n-f),-1, 0,0,2*n*f/(n-f),0]);
}
function ortho(size, near, far) {
  return new Float32Array([1/size,0,0,0, 0,1/size,0,0, 0,0,-2/(far-near),0, 0,0,-(far+near)/(far-near),1]);
}
const VERT = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in vec3 aMat;
uniform mat4 uView, uModel, uShadow;
out vec3 vWorld, vLocal, vNormal;
out vec4 vColor, vShadow;
out vec3 vMat;
void main(){
  vec4 p=uModel*vec4(aPosition,1.);
  vWorld=p.xyz; vLocal=aPosition; vNormal=mat3(uModel)*aNormal;
  vColor=aColor; vMat=aMat;
  vShadow=uShadow*p;
  gl_Position=uView*p;
}`;
const SOLID = `#version 300 es
precision highp float;
in vec3 vWorld, vLocal, vNormal;
in vec4 vColor, vShadow;
in vec3 vMat;
uniform vec3 uEye, uSun, uKey, uAmbient, uFog, uFill;
uniform vec4 uLamp[8];
uniform vec3 uLampColor[8];
uniform float uDensity, uBoost, uHeat, uOpacity;
uniform sampler2D uShadowTex;
uniform bool uShadows;
out vec4 outColor;
float shadow(float nl){
  if(!uShadows) return 1.;
  vec3 q=vShadow.xyz*.5+.5;
  if(any(lessThan(q,vec3(.004)))||any(greaterThan(q,vec3(.996)))) return 1.;
  float z=q.z-max(.00066,.00193*(1.-nl));
  float l=0.;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++)
    l+=step(z,texture(uShadowTex,q.xy+vec2(x,y)*.00061).r);
  return .33+.67*l/9.;
}
void main(){
  vec3 n=normalize(vNormal), view=normalize(uEye-vWorld);
  float nd=max(dot(n,uSun),0.);
  float sky=.42+.58*max(dot(n,vec3(.13,.97,-.18)),0.);
  float vis=shadow(nd);
  vec3 diffuse=uAmbient*sky+uKey*(.07+nd*.93)*vis;
  diffuse+=uFill*(.2+.8*max(dot(n,normalize(vec3(-.8,.35,-.48))),0.));
  vec3 spec=uKey*pow(max(dot(n,normalize(uSun+view)),0.),mix(126.,18.,vMat.x))
      *mix(.48,.12,vMat.x)*nd*vis;
  vec3 highlights=vec3(0.);
  for(int i=0;i<8;i++){
    vec3 d=uLamp[i].xyz-vWorld;
    float ratio=dot(d,d)*uLamp[i].w;
    if(ratio<1.){
      vec3 l=normalize(d+vec3(.001));
      float fall=1.-ratio;
      fall=fall*fall/(1.+3.3*ratio);
      diffuse+=uLampColor[i]*fall*(.16+.84*max(dot(n,l),0.));
      highlights+=uLampColor[i]*fall*pow(max(dot(n,normalize(l+view)),0.),mix(68.,16.,vMat.x))*.28;
    }
  }
  vec3 ink=vColor.rgb;
  vec3 fw=fwidth(vLocal);
  vec3 fra=abs(fract(vLocal+.5)-.5);
  vec3 seams=(1.-smoothstep(vec3(.022),vec3(.022)+min(fw,vec3(.29)),fra))
     *(1.-smoothstep(vec3(.12),vec3(.56),fw))*step(vec3(.0006),fw);
  float grain=dot(seams,vec3(.09-.044*vMat.z))*(1.-clamp(vColor.a,0.,1.));
  float fleck=fract(sin(dot(floor(vLocal+.0003),vec3(75.14,43.23,84.67)))*43758.55);
  ink*=1.-grain+(fleck-.5)*(.045-.021*vMat.z)*(1.-smoothstep(.22,.74,max(fw.x,max(fw.y,fw.z))));
  vec3 c=ink*diffuse+(spec+highlights)*(vec3(.18)+sqrt(ink)*.69);
  if(vMat.z>.001){
    vec3 reflected=reflect(-view,n);
    float skyLight=smoothstep(-.42,.86,reflected.y);
    float grazing=pow(1.-max(dot(n,view),0.),3.);
    float sunHalo=pow(max(dot(reflected,uSun),0.),7.5)*vis;
    vec3 polar=mix(vec3(.026,.040,.067),vec3(.13,.24,.37),skyLight);
    vec3 reflectedLight=polar*(.36+.65*grazing)+(uKey*.28)*sunHalo;
    c=c*(1.-vMat.z*.13)+vMat.z*(.19+sqrt(ink)*.74)*reflectedLight;
  }
  c+=ink*vColor.a*uBoost;
  if(vMat.y>0.01){
    float streak=sin(vLocal.x*.22+vLocal.z*.13-vLocal.y*.41)*.5+.5;
    c+=vec3(1.7,.32,.042)*(uHeat*vMat.y*(.39+.61*streak*streak));
  }
  float dist=length(uEye-vWorld);
  float fog=1.-exp(-dist*uDensity);
  c=mix(c,uFog,fog);
  float rim=pow(1.-abs(dot(view,n)),3.);
  c+=vec3(.11,.27,.34)*rim*(1.-uOpacity);
  outColor=vec4(c,uOpacity+(1.-uOpacity)*rim*.43);
}`;
const SHADOW_VERT = `#version 300 es
layout(location=0) in vec3 aPosition;
uniform mat4 uLight,uModel;
void main(){gl_Position=uLight*uModel*vec4(aPosition,1.);}`;
const SHADOW_FRAG = `#version 300 es
precision highp float;
void main(){}`;
const TRI = `#version 300 es
out vec2 vUv;
void main(){
  vec2 a=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  vUv=a;
  gl_Position=vec4(a*2.-1.,0.,1.);
}`;
const SKY = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uRight, uUp, uForward, uSun;
uniform vec2 uView;
out vec4 outColor;
float hash(vec3 p){
  p=fract(p*.3183099+vec3(.11,.23,.39));
  p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}
float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
    mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
    mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
}
float fbm(vec3 p){
  float f=0.,w=.56;
  for(int i=0;i<4;i++){
    f+=w*noise(p);
    p=vec3(p.z-p.y*.34,p.x+p.z*.45,p.y)*2.04+5.76;
    w*=.49;
  }
  return f;
}
float star(vec3 d,float freq,float threshold){
  vec3 p=d*freq,i=floor(p);
  float h=hash(i);
  vec3 loc=.2+.6*vec3(hash(i+5.),hash(i+32.),hash(i+21.));
  float r=length(fract(p)-loc), aa=max(length(fwidth(p))*.32,.012);
  return (1.-smoothstep(.048,.075+aa,r))*step(threshold,h)*(.35+1.9*pow(h,16.))
    + .022*exp(-r*r*18.)*step(.997,h);
}
void main(){
  vec2 q=(vUv*2.-1.)*uView;
  vec3 d=normalize(uForward+q.x*uRight+q.y*uUp);
  vec3 n=normalize(vec3(-.22,.47,.85));
  float band=exp(-abs(dot(d,n)+.04)*3.4);
  vec3 p=d*4.9+4.6;
  float fb=fbm(p+fbm(p*.63+1.2)*2.0);
  float fil=pow(max(0.,fb-.27)*1.62,2.0);
  float wash=fbm(d*2.32+vec3(9,7,12));
  float blue=smoothstep(.31,.72,wash);
  vec3 col=vec3(.0024,.0048,.0096);
  col+=band*.032*mix(vec3(.74,.33,.22),vec3(.16,.39,.76),blue);
  col+=band*fil*mix(vec3(.21,.085,.050),vec3(.025,.105,.176), blue);
  col*=.72+.28*smoothstep(.13,.44,fb);
  col+=vec3(.287,.44,.61)*star(d,124.,.82);
  col+=vec3(.66,.52,.44)*star(d+3.3,78.,.986);
  vec3 center=normalize(vec3(-.69,-.155,.88));
  float planetDot=dot(d,center), radius=.219;
  vec3 perp=d-planetDot*center;
  float r=length(perp)/sin(radius);
  if(planetDot>.5 && r<1.07){
    float rim=exp(-abs(r-1.)*62.);
    vec3 atmosphere=vec3(.11,.44,.72)*rim*.65;
    if(r<1.){
      float h=sqrt(max(0.,1.-r*r));
      vec3 norm=normalize(perp/sin(radius)-h*center);
      float light=dot(norm,normalize(vec3(.50,.78,.39)));
      float bands=fbm(norm*5.+vec3(3,1,7))+fbm(norm*12.+vec3(1,9,2))*.28;
      float ribbons=.5+.5*sin(norm.y*15.+bands*6.+norm.x*2.4);
      vec3 gas=mix(vec3(.037,.081,.115),vec3(.18,.28,.33),bands*.68+ribbons*.21);
      float day=.07+.86*smoothstep(-.27,.77,light);
      col=gas*day+atmosphere*(.32+max(day,.06)*.65);
    }else col+=atmosphere;
  }
  float sun=pow(max(dot(d,uSun),0.),340.);
  col+=vec3(1.,.66,.33)*sun*.15;
  outColor=vec4(col,1.);
}`;
const FX_VERT = `#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=1) in vec4 aColor;
layout(location=2) in vec3 aData;
uniform mat4 uView;
out vec4 vColor;
out vec2 vUv;
flat out int vKind;
void main(){vColor=aColor; vUv=aData.xy; vKind=int(aData.z+.5); gl_Position=uView*vec4(aPosition,1.);}`;
const FX_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
in vec2 vUv;
flat in int vKind;
uniform float uTime;
out vec4 outColor;
void main(){
  float x=vUv.x,y=vUv.y,a=1.;
  vec3 c=vColor.rgb;
  if(vKind==1){
    float r=dot(vUv,vUv);
    a=exp(-r*5.9)*(1.-smoothstep(.66,1.,r));
  }else if(vKind==2){
    float phase=uTime*6.2831853/78.;
    float drift=sin(y*32.-phase*248.+x*17.)*sin(y*11.-phase*87.-x*14.);
    float k=abs(x)+drift*(.055+.17*y);
    a=exp(-k*k*4.1)*(1.-smoothstep(.52,1.,abs(x)));
    a*=.78+.22*sin(y*52.-phase*298.+x*x*4.);
  }else if(vKind==3){
    a=pow(max(0.,1.-abs(x)),1.55);
    a*=.72+.28*sin(y*50.-uTime*(6.2831853*348./78.)+abs(x)*6.);
  }else if(vKind==4){
    a=max(0.,1.-abs(x));
  }else if(vKind==5){
    float r=length(vUv);
    a=exp(-abs(r-.82)*23.)*(1.-smoothstep(.92,1.,r));
  }else{
    a=exp(-x*x*5.)*(1.-smoothstep(.68,1.,abs(x)));
  }
  outColor=vec4(c*a*vColor.a,0.);
}`;
const SHIELD_VERT = `#version 300 es
layout(location=0) in vec3 aSphere;
uniform mat4 uView,uModel;
uniform vec3 uRadii;
out vec3 vP,vNormal,vSphere;
void main(){
  vec4 p=uModel*vec4(aSphere*uRadii,1.);
  vP=p.xyz; vSphere=aSphere;
  vNormal=mat3(uModel)*(aSphere/uRadii);
  gl_Position=uView*p;
}`;
const SHIELD_FRAG = `#version 300 es
precision highp float;
in vec3 vP,vNormal,vSphere;
uniform vec3 uEye;
uniform float uTime,uProgress,uAlpha,uSeed;
out vec4 outColor;
vec2 hex(vec2 p) {
  const vec2 r=vec2(1.,1.73205);
  vec2 a=mod(p,r)-r*.5,b=mod(p-r*.5,r)-r*.5;
  return dot(a,a)<dot(b,b)?a:b;
}
void main(){
  vec3 s=normalize(vSphere), n=normalize(vNormal);
  float at=dot(n,normalize(uEye-vP));
  float limb=pow(1.-abs(at),4.3);
  float angle=atan(s.y,s.x)/6.2831853;
  vec2 st=vec2(angle*23.+uSeed,asin(s.z)*10.2);
  vec2 h=abs(hex(st));
  float edge=max(h.x,dot(h,vec2(.5,.866)));
  float cell=smoothstep(.463,.499,edge);
  float axis=(1.-s.z)*.5;
  float wave=exp(-abs(axis-uProgress)*25.);
  float front=smoothstep(-.07,.035,uProgress-axis);
  float phase=uTime*6.2831853/78.;
  float ripples=pow(.5+.5*sin(axis*31.-phase*39.+sin(angle*18.85)*1.6+uSeed),9.);
  float mosaic=.24+.76*pow(.5+.5*sin(angle*31.415+axis*19.-phase*25.),3.);
  float pattern=limb*(.36+.38*ripples)+cell*(.015+.16*limb+.26*wave)*mosaic;
  pattern+=.14*wave+.40*limb*wave+.027*ripples+.008;
  vec3 color=mix(vec3(.055,.34,.78),vec3(.17,1.04,1.24),.43+wave*.5);
  outColor=vec4(color*pattern*front*uAlpha*(at<0.?.34:1.),0.);
}`;
const BLOOM = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uImage;
uniform vec2 uStep;
uniform int uMode;
out vec4 outColor;
void main(){
  vec3 c;
  if(uMode<2){
    c=texture(uImage,vUv+uStep*vec2(-.65,-.65)).rgb
      +texture(uImage,vUv+uStep*vec2(.65,-.65)).rgb
      +texture(uImage,vUv+uStep*vec2(-.65,.65)).rgb
      +texture(uImage,vUv+uStep*vec2(.65,.65)).rgb;
    c*=.25;
    if(uMode==0) {
      float l=max(c.r,max(c.g,c.b));
      c*=smoothstep(.25,1.8,l)*.72;
    }
  }else{
    c=texture(uImage,vUv).rgb*.227027;
    c+=(texture(uImage,vUv+uStep*1.384615).rgb+texture(uImage,vUv-uStep*1.384615).rgb)*.316216;
    c+=(texture(uImage,vUv+uStep*3.230769).rgb+texture(uImage,vUv-uStep*3.230769).rgb)*.070270;
  }
  outColor=vec4(c,1.);
}`;
const CONTACT = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uDepth;
uniform vec2 uNearFar,uView,uPixel;
uniform float uRadius;
out vec4 outColor;
vec3 positionAt(vec2 uv){
  float z=texture(uDepth,uv).r;
  float depth=uNearFar.x*uNearFar.y/(uNearFar.y-z*(uNearFar.y-uNearFar.x));
  return vec3((uv*2.-1.)*uView*depth,depth);
}
void main(){
  vec3 p=positionAt(vUv);
  if(p.z>uNearFar.y*.915){outColor=vec4(0.,0.,0.,1.);return;}
  vec3 dl=p-positionAt(vUv-vec2(uPixel.x,0.)),dr=positionAt(vUv+vec2(uPixel.x,0.))-p;
  vec3 db=p-positionAt(vUv-vec2(0.,uPixel.y)),dt=positionAt(vUv+vec2(0.,uPixel.y))-p;
  vec3 n=-normalize(cross(abs(dl.z)<abs(dr.z)?dl:dr,abs(db.z)<abs(dt.z)?db:dt)+vec3(0.,0.,1e-6));
  vec2 delta=min(vec2(.13),.5*uRadius/(uView*p.z));
  float ao=0.;
  for(int i=0;i<9;i++){
    float f=float(i), a=f*2.399963+.24, r=.25+.73*f/8.;
    vec2 q=vUv+vec2(cos(a),sin(a))*delta*r;
    vec3 d=positionAt(q)-p;
    float len=length(d);
    float facing=dot(n,d)/max(.15,len);
    ao+=max(0.,facing-.09)*(1.-smoothstep(uRadius*.20,uRadius*1.18,len))
      *smoothstep(.2,uRadius*.15,len);
  }
  outColor=vec4(clamp(ao*.39,0.,.76),0.,0.,1.);
}`;
const FINAL = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uImage,uBlur0,uBlur1,uBlur2,uContact;
uniform vec2 uPixel;
uniform float uExposure;
out vec4 outColor;
vec3 grade(vec3 c){
  c*=uExposure;
  c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
  return pow(clamp(c,0.,1.),vec3(.455));
}
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
  vec3 c=texture(uImage,vUv).rgb;
  vec3 a=texture(uImage,vUv+vec2(0,uPixel.y)).rgb;
  vec3 b=texture(uImage,vUv-vec2(0,uPixel.y)).rgb;
  vec3 d=texture(uImage,vUv+vec2(uPixel.x,0)).rgb;
  vec3 e=texture(uImage,vUv-vec2(uPixel.x,0)).rgb;
  float dy=abs(lum(a)-lum(b)), dx=abs(lum(d)-lum(e));
  float edge=smoothstep(.075,.42,max(dx,dy)/(lum(c)+.21));
  c=mix(c,(dy>dx?(a+b):(d+e))*.5,edge*.20);
  float ao=texture(uContact,vUv).r*.60;
  ao+=(texture(uContact,vUv+uPixel*vec2(1.7,1.7)).r+texture(uContact,vUv-uPixel*vec2(1.7,1.7)).r)*.20;
  c*=1.-ao*(.71-.33*smoothstep(.7,1.7,lum(c)));
  vec3 bloom=texture(uBlur0,vUv).rgb*.18+texture(uBlur1,vUv).rgb*.21+texture(uBlur2,vUv).rgb*.28;
  float v=length((vUv-.5)*vec2(1.1,.88));
  c=grade((c+bloom)*(1.-.29*smoothstep(.26,.70,v)));
  float grain=fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))*52.9829189)-.5;
  outColor=vec4(c+grain*.0029,1.);
}`;

function createProgram(gl, vertex, fragment, names) {
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const vs=compile(gl.VERTEX_SHADER,vertex), fs=compile(gl.FRAGMENT_SHADER,fragment);
  const p=gl.createProgram();
  gl.attachShader(p,vs); gl.attachShader(p,fs); gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  gl.deleteShader(vs); gl.deleteShader(fs);
  return { p, u:Object.fromEntries(names.split(' ').map(n=>[n,gl.getUniformLocation(p,n)])) };
}
class Effects {
  constructor(gl) {
    this.gl=gl;
    this.data=new Float32Array(64000);
    this.length=0;
    this.vao=gl.createVertexArray();
    this.buffer=gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    for(const [i,size,offset] of [[0,3,0],[1,4,12],[2,3,28]]){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,size,gl.FLOAT,false,40,offset);
    }
    gl.bindVertexArray(null);
  }
  reset(camera) { this.camera=camera; this.length=0; }
  vertex(p,c,a,u,v,k) {
    if(this.length+10>this.data.length){
      const larger=new Float32Array(this.data.length*2);
      larger.set(this.data); this.data=larger;
    }
    this.data.set([p[0],p[1],p[2],c[0],c[1],c[2],a,u,v,k],this.length);
    this.length+=10;
  }
  quad(a,b,c,d,color,aa,bb,kind, endColor=color, y0=0, y1=1) {
    this.vertex(a,color,aa,-1,y0,kind); this.vertex(b,color,aa,1,y0,kind);
    this.vertex(c,endColor,bb,1,y1,kind); this.vertex(a,color,aa,-1,y0,kind);
    this.vertex(c,endColor,bb,1,y1,kind); this.vertex(d,endColor,bb,-1,y1,kind);
  }
  beam(a,b,w0,w1,color,alpha0=1,alpha1=1,kind=0,endColor=color) {
    if(alpha0+alpha1<.001) return;
    const d=sub(b,a);
    const side=unit(cross(d,sub(this.camera.eye,lerp(a,b,.5))));
    const v=mul(side,w0), w=mul(side,w1);
    this.quad(sub(a,v),add(a,v),add(b,w),sub(b,w),color,alpha0,alpha1,kind,endColor);
  }
  glow(p,x,color,alpha=1,y=x,kind=1) {
    if(alpha<.001 || x<.01) return;
    const v=mul(this.camera.right,x),w=mul(this.camera.up,y);
    this.quad(sub(sub(p,v),w),add(sub(p,w),v),add(add(p,v),w),add(sub(p,v),w),color,alpha,alpha,kind,color,-1,1);
  }
  ring(p,n,r,width,color,alpha=1,segments=32) {
    if(alpha<.001 || width<.01) return;
    const right=unit(cross(n,Math.abs(n[1])>.88?[1,0,0]:[0,1,0])), up=cross(right,n);
    let old=add(p,mul(right,r));
    for(let i=1;i<=segments;i++){
      const u=i*TAU/segments;
      const next=add(p,add(mul(right,Math.cos(u)*r),mul(up,Math.sin(u)*r)));
      this.beam(old,next,width,width,color,alpha,alpha,4);
      old=next;
    }
  }
}
class Renderer {
  constructor(canvas) {
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true, powerPreference:'high-performance'});
    if(!gl) throw new Error('此作品需要启用 WebGL 2。');
    this.gl=gl;
    this.canvas=canvas;
    this.hdr=!!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.solid=createProgram(gl,VERT,SOLID,'uView uModel uShadow uEye uSun uKey uAmbient uFog uFill uLamp[0] uLampColor[0] uDensity uBoost uHeat uOpacity uShadowTex uShadows');
    this.sky=createProgram(gl,TRI,SKY,'uRight uUp uForward uSun uView');
    this.shadow=createProgram(gl,SHADOW_VERT,SHADOW_FRAG,'uLight uModel');
    this.fxProgram=createProgram(gl,FX_VERT,FX_FRAG,'uView uTime');
    this.shieldProgram=createProgram(gl,SHIELD_VERT,SHIELD_FRAG,'uView uModel uRadii uEye uTime uProgress uAlpha uSeed');
    this.bloomProgram=createProgram(gl,TRI,BLOOM,'uImage uStep uMode');
    this.contactProgram=createProgram(gl,TRI,CONTACT,'uDepth uNearFar uView uPixel uRadius');
    this.finalProgram=createProgram(gl,TRI,FINAL,'uImage uBlur0 uBlur1 uBlur2 uContact uPixel uExposure');
    this.effects=new Effects(gl);
    this.sphere=this.createSphere();
    this.fullscreen=gl.createVertexArray();
    this.sun=unit([.66,.68,.32]);
    this.lamps=new Float32Array(32);
    this.lampColors=new Float32Array(24);
    this.shadowTarget=this.target(2048,2048,true,true);
    gl.clearDepth(1);
    gl.disable(gl.DITHER);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.depthFunc(gl.LEQUAL);
  }
  mesh(blocks) {
    blocks.finish();
    const gl=this.gl, vao=gl.createVertexArray();
    const data=gl.createBuffer(), index=gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,data);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(blocks.vertices),gl.STATIC_DRAW);
    for(const [i,size,offset] of [[0,3,0],[1,3,12],[2,4,24],[3,3,40]]){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,size,gl.FLOAT,false,52,offset);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(blocks.indices),gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return {vao,count:blocks.indices.length};
  }
  createSphere() {
    const gl=this.gl, vao=gl.createVertexArray();
    const p=[],ix=[], lat=20,lon=48;
    for(let j=0;j<=lat;j++){
      const a=j*Math.PI/lat;
      for(let i=0;i<=lon;i++){
        const b=i*TAU/lon;
        p.push(Math.cos(b)*Math.sin(a),Math.sin(b)*Math.sin(a),Math.cos(a));
      }
    }
    for(let j=0;j<lat;j++) for(let i=0;i<lon;i++){
      const a=j*(lon+1)+i,b=a+lon+1;
      ix.push(a,b,a+1,b,b+1,a+1);
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(p),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(ix),gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return {vao,count:ix.length};
  }
  target(w,h,depth=false,depthOnly=false) {
    const gl=this.gl, fbo=gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
    const make=(format,attach,filter)=>{
      const tex=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texStorage2D(gl.TEXTURE_2D,1,format,w,h);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,attach,gl.TEXTURE_2D,tex,0);
      return tex;
    };
    const color=depthOnly?null:make(this.hdr?gl.RGBA16F:gl.RGBA8,gl.COLOR_ATTACHMENT0,gl.LINEAR);
    const z=depth?make(gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT,gl.NEAREST):null;
    if(depthOnly){gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);}
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw new Error('无法分配 WebGL 帧缓冲。');
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    return {fbo,color,z,w,h};
  }
  multisample(w,h) {
    const gl=this.gl, format=this.hdr?gl.RGBA16F:gl.RGBA8;
    const depthOptions=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,gl.SAMPLES);
    const colorOptions=gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES);
    const samples=[4,2].find(n=>n<=(w*h>3200000?2:4)&&depthOptions.includes(n)&&colorOptions.includes(n));
    if(!samples) return null;
    const fbo=gl.createFramebuffer(), buffers=[];
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
    for(const [storage,attachment] of [[format,gl.COLOR_ATTACHMENT0],[gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT]]){
      const rb=gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER,samples,storage,w,h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,attachment,gl.RENDERBUFFER,rb);
      buffers.push(rb);
    }
    const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    const target={fbo,buffers,w,h};
    if(complete){
      this.resolve(target);
      if(gl.getError()===gl.NO_ERROR) return target;
    }
    this.dropMultisample(target);
    return null;
  }
  dropMultisample(target) {
    for(const buffer of target.buffers) this.gl.deleteRenderbuffer(buffer);
    this.gl.deleteFramebuffer(target.fbo);
  }
  resolve(source) {
    const gl=this.gl, {w,h}=source;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,source.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,this.scene.fbo);
    gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  resize() {
    const gl=this.gl, canvas=this.canvas, scale=window.devicePixelRatio || 1;
    const width=Math.max(1,Math.round(canvas.clientWidth*scale));
    const height=Math.max(1,Math.round(canvas.clientHeight*scale));
    const fit=Math.min(1,3840/width,2160/height);
    const w=Math.max(1,Math.round(width*fit)),h=Math.max(1,Math.round(height*fit));
    if(this.scene && canvas.width===w && canvas.height===h) return;
    canvas.width=w; canvas.height=h;
    const destroy=t=>{
      gl.deleteTexture(t.color); if(t.z) gl.deleteTexture(t.z);
      gl.deleteFramebuffer(t.fbo);
    };
    if(this.scene){
      destroy(this.scene); destroy(this.contact);
      for(const pair of this.blurs) for(const t of pair) destroy(t);
      if(this.msaa) this.dropMultisample(this.msaa);
    }
    this.scene=this.target(w,h,true);
    this.msaa=this.multisample(w,h);
    this.contact=this.target(Math.max(1,w>>1),Math.max(1,h>>1));
    this.blurs=[2,4,8].map(div=>{
      const a=Math.max(1,w>>Math.log2(div)), b=Math.max(1,h>>Math.log2(div));
      return [this.target(a,b),this.target(a,b)];
    });
  }
  texture(tex,unit) {
    const gl=this.gl;
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(gl.TEXTURE_2D,tex);
  }
  draw(mesh) {
    const gl=this.gl;
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_INT,0);
  }
  bindTarget(t) {
    const gl=this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER,t?t.fbo:null);
    gl.viewport(0,0,t?t.w:this.canvas.width,t?t.h:this.canvas.height);
  }
  render({eye,look,fov=54,tilt=0,time,scene,objects,glass=[],shields=[],lights=[],fx,shadowObjects=[]}) {
    this.resize();
    const gl=this.gl;
    const camera=view(eye,look,tilt);
    const aspect=this.canvas.width/this.canvas.height, k=Math.tan(fov*Math.PI/360);
    const near=scene.near||1.3,far=scene.far||9000;
    const vp=product(perspective(k,aspect,near,far),camera.matrix);
    this.effects.reset(camera);
    fx?.(this.effects,camera);
    let lightMatrix=IDENTITY;
    if(shadowObjects.length){
      const center=scene.shadowCenter || [0,0,-40];
      lightMatrix=product(ortho(scene.shadowSize||620,20,2100),view(add(center,mul(this.sun,1100)),center).matrix);
      this.bindTarget(this.shadowTarget);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.25,2.);
      gl.useProgram(this.shadow.p);
      gl.uniformMatrix4fv(this.shadow.u.uLight,false,lightMatrix);
      for(const o of shadowObjects){
        gl.uniformMatrix4fv(this.shadow.u.uModel,false,o.model||IDENTITY);
        this.draw(o.mesh);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    this.bindTarget(this.msaa||this.scene);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(...(scene.clear||[.003,.005,.009]),1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(scene.sky){
      const {p,u}=this.sky;
      gl.useProgram(p); gl.bindVertexArray(this.fullscreen);
      gl.uniform3fv(u.uRight,camera.right); gl.uniform3fv(u.uUp,camera.up); gl.uniform3fv(u.uForward,camera.f);
      gl.uniform3fv(u.uSun,this.sun); gl.uniform2f(u.uView,k*aspect,k);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    const {p,u}=this.solid;
    gl.useProgram(p);
    gl.uniformMatrix4fv(u.uView,false,vp);
    gl.uniformMatrix4fv(u.uShadow,false,lightMatrix);
    gl.uniform3fv(u.uEye,eye); gl.uniform3fv(u.uSun,scene.sun||this.sun);
    gl.uniform3fv(u.uKey,scene.key); gl.uniform3fv(u.uAmbient,scene.ambient);
    gl.uniform3fv(u.uFog,scene.fog); gl.uniform3fv(u.uFill,scene.fill);
    gl.uniform1f(u.uDensity,scene.density); gl.uniform1f(u.uOpacity,1);
    this.lamps.fill(0); this.lampColors.fill(0);
    for(let i=0;i<Math.min(lights.length,8);i++){
      const [pos,r,col]=lights[i];
      this.lamps.set([...pos,1/(r*r)],i*4);
      this.lampColors.set(col,i*3);
    }
    gl.uniform4fv(u['uLamp[0]'],this.lamps);
    gl.uniform3fv(u['uLampColor[0]'],this.lampColors);
    gl.uniform1i(u.uShadowTex,3); this.texture(this.shadowTarget.z,3);
    for(const o of objects){
      gl.uniformMatrix4fv(u.uModel,false,o.model||IDENTITY);
      gl.uniform1f(u.uBoost,o.boost??1);
      gl.uniform1f(u.uHeat,o.heat||0);
      gl.uniform1i(u.uShadows,o.shadow&&shadowObjects.length?1:0);
      this.draw(o.mesh);
    }
    if(glass.length){
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1i(u.uShadows,0); gl.uniform1f(u.uHeat,0); gl.uniform1f(u.uBoost,.8);
      for(const o of glass){
        gl.uniformMatrix4fv(u.uModel,false,o.model||IDENTITY);
        gl.uniform1f(u.uOpacity,o.opacity??.20);
        this.draw(o.mesh);
      }
    }
    gl.disable(gl.CULL_FACE); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
    if(shields.length){
      const {p,u}=this.shieldProgram;
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uView,false,vp); gl.uniform3fv(u.uEye,eye); gl.uniform1f(u.uTime,time);
      for(const s of shields){
        gl.uniformMatrix4fv(u.uModel,false,s.model); gl.uniform3fv(u.uRadii,s.radii);
        gl.uniform1f(u.uProgress,s.progress); gl.uniform1f(u.uAlpha,s.alpha); gl.uniform1f(u.uSeed,s.seed);
        this.draw(this.sphere);
      }
    }
    if(this.effects.length){
      const {p,u}=this.fxProgram;
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.uView,false,vp); gl.uniform1f(u.uTime,time);
      gl.bindVertexArray(this.effects.vao); gl.bindBuffer(gl.ARRAY_BUFFER,this.effects.buffer);
      gl.bufferData(gl.ARRAY_BUFFER,this.effects.data.subarray(0,this.effects.length),gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES,0,this.effects.length/10);
    }
    gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    if(this.msaa) this.resolve(this.msaa);
    const contact=this.contactProgram;
    this.bindTarget(this.contact);
    gl.useProgram(contact.p); gl.bindVertexArray(this.fullscreen);
    this.texture(this.scene.z,0);
    gl.uniform1i(contact.u.uDepth,0);
    gl.uniform2f(contact.u.uNearFar,near,far); gl.uniform2f(contact.u.uView,k*aspect,k);
    gl.uniform2f(contact.u.uPixel,1/this.canvas.width,1/this.canvas.height);
    gl.uniform1f(contact.u.uRadius,scene.contact||12);
    gl.drawArrays(gl.TRIANGLES,0,3);
    const bloom=this.bloomProgram;
    gl.useProgram(bloom.p); gl.bindVertexArray(this.fullscreen);
    gl.uniform1i(bloom.u.uImage,0);
    let source=this.scene;
    for(let i=0;i<this.blurs.length;i++){
      const [a,b]=this.blurs[i];
      this.bindTarget(a); this.texture(source.color,0);
      gl.uniform2f(bloom.u.uStep,1/source.w,1/source.h);
      gl.uniform1i(bloom.u.uMode,i===0?0:1); gl.drawArrays(gl.TRIANGLES,0,3);
      this.bindTarget(b); this.texture(a.color,0);
      gl.uniform2f(bloom.u.uStep,1/a.w,0);
      gl.uniform1i(bloom.u.uMode,2); gl.drawArrays(gl.TRIANGLES,0,3);
      this.bindTarget(a); this.texture(b.color,0);
      gl.uniform2f(bloom.u.uStep,0,1/a.h);
      gl.drawArrays(gl.TRIANGLES,0,3);
      source=a;
    }
    this.bindTarget(null);
    const post=this.finalProgram;
    gl.useProgram(post.p);
    this.texture(this.scene.color,0); gl.uniform1i(post.u.uImage,0);
    for(let i=0;i<3;i++){
      this.texture(this.blurs[i][0].color,i+1);
      gl.uniform1i(post.u['uBlur'+i],i+1);
    }
    this.texture(this.contact.color,4); gl.uniform1i(post.u.uContact,4);
    gl.uniform2f(post.u.uPixel,1/this.canvas.width,1/this.canvas.height);
    gl.uniform1f(post.u.uExposure,scene.exposure||1);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
}



Object.assign(tideline, {TAU, clamp, mix, smooth, add, sub, mul, dot, cross, unit, lerp, random, material, Blocks, HullBlocks, transform, IDENTITY, point, Renderer});
})(globalThis.Tideline = {});
