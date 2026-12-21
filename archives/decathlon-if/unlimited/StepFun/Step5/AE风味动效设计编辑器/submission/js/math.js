(function(global){
'use strict';
const M={};
M.clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
M.lerp=(a,b,t)=>a+(b-a)*t;
M.invLerp=(a,b,v)=>(v-a)/(b-a||1);
M.smooth=(a,b,v)=>{const t=M.clamp((v-a)/(b-a||1),0,1);return t*t*(3-2*t)};
M.easeInOut=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
M.easeOut=t=>1-Math.pow(1-t,3);
M.easeIn=t=>t*t*t;
M.hash=(n)=>{const x=Math.sin(n*127.1+311.7)*43758.5453123;return x-Math.floor(x)};
M.noise2=(x,y)=>{const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);const a=M.hash(ix+iy*57),b=M.hash(ix+1+iy*57),c=M.hash(ix+(iy+1)*57),d=M.hash(ix+1+(iy+1)*57);return M.lerp(M.lerp(a,b,u),M.lerp(c,d,u),v)*2-1};
M.uid=(prefix='id')=>prefix+'_'+Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-3);
M.deg=d=>d*Math.PI/180;
M.rad=r=>r*180/Math.PI;
M.Vec={
  add:(a,b)=>[a[0]+b[0],a[1]+b[1],(a[2]||0)+(b[2]||0)],
  sub:(a,b)=>[a[0]-b[0],a[1]-b[1],(a[2]||0)-(b[2]||0)],
  mul:(a,s)=>[a[0]*s,a[1]*s,(a[2]||0)*s],
  dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+(a[2]||0)*(b[2]||0),
  cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
  len:a=>Math.hypot(a[0],a[1],a[2]||0),
  norm:a=>{const l=M.Vec.len(a)||1;return [a[0]/l,a[1]/l,(a[2]||0)/l]},
  dist:(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],(a[2]||0)-(b[2]||0)),
  mix:(a,b,t)=>[M.lerp(a[0],b[0],t),M.lerp(a[1],b[1],t),M.lerp(a[2]||0,b[2]||0,t)]
};
M.Mat={
  identity:()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]),
  multiply(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},
  translation(x,y,z){const m=M.Mat.identity();m[12]=x;m[13]=y;m[14]=z;return m},
  scaling(x,y,z){const m=M.Mat.identity();m[0]=x;m[5]=y;m[10]=z;return m},
  rotationX(a){const c=Math.cos(a),s=Math.sin(a),m=M.Mat.identity();m[5]=c;m[6]=s;m[9]=-s;m[10]=c;return m},
  rotationY(a){const c=Math.cos(a),s=Math.sin(a),m=M.Mat.identity();m[0]=c;m[2]=-s;m[8]=s;m[10]=c;return m},
  rotationZ(a){const c=Math.cos(a),s=Math.sin(a),m=M.Mat.identity();m[0]=c;m[1]=s;m[4]=-s;m[5]=c;return m},
  perspective(fovy,aspect,near,far){const f=1/Math.tan(fovy/2),nf=1/(near-far),m=new Float32Array(16);m[0]=f/aspect;m[5]=f;m[10]=(far+near)*nf;m[11]=-1;m[14]=2*far*near*nf;return m},
  ortho(l,r,b,t,n,f){const m=M.Mat.identity();m[0]=2/(r-l);m[5]=2/(t-b);m[10]=-2/(f-n);m[12]=-(r+l)/(r-l);m[13]=-(t+b)/(t-b);m[14]=-(f+n)/(f-n);return m},
  lookAt(eye,target,up=[0,1,0]){const z=M.Vec.norm(M.Vec.sub(eye,target));const x=M.Vec.norm(M.Vec.cross(up,z));const y=M.Vec.cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-M.Vec.dot(x,eye),-M.Vec.dot(y,eye),-M.Vec.dot(z,eye),1])},
  transform(m,v){const x=v[0],y=v[1],z=v[2]||0,w=m[3]*x+m[7]*y+m[11]*z+m[15]||1;return [(m[0]*x+m[4]*y+m[8]*z+m[12])/w,(m[1]*x+m[5]*y+m[9]*z+m[13])/w,(m[2]*x+m[6]*y+m[10]*z+m[14])/w,w]},
  transformPoint(m,v){const x=v[0],y=v[1],z=v[2]||0,w=m[3]*x+m[7]*y+m[11]*z+m[15]||1;return [(m[0]*x+m[4]*y+m[8]*z+m[12])/w,(m[1]*x+m[5]*y+m[9]*z+m[13])/w,(m[2]*x+m[6]*y+m[10]*z+m[14])/w,w]},
  invert(a){const o=new Float32Array(16),a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7],a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15],b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12,b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;let det=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;if(!det)return M.Mat.identity();det=1/det;o[0]=(a11*b11-a12*b10+a13*b09)*det;o[1]=(a02*b10-a01*b11-a03*b09)*det;o[2]=(a31*b05-a32*b04+a33*b03)*det;o[3]=(a22*b04-a21*b05-a23*b03)*det;o[4]=(a12*b08-a10*b11-a13*b07)*det;o[5]=(a00*b11-a02*b08+a03*b07)*det;o[6]=(a32*b02-a30*b05-a33*b01)*det;o[7]=(a20*b05-a22*b02+a23*b01)*det;o[8]=(a10*b10-a11*b08+a13*b06)*det;o[9]=(a01*b08-a00*b10-a03*b06)*det;o[10]=(a30*b04-a31*b02+a33*b00)*det;o[11]=(a21*b02-a20*b04-a23*b00)*det;o[12]=(a11*b07-a10*b09-a12*b06)*det;o[13]=(a00*b09-a01*b07+a02*b06)*det;o[14]=(a31*b01-a30*b03-a32*b00)*det;o[15]=(a20*b03-a21*b01+a22*b00)*det;return o},
  compose(position=[0,0,0],rotation=[0,0,0],scale=[1,1,1],anchor=[0,0,0]){let m=M.Mat.translation(position[0],position[1],position[2]||0);m=M.Mat.multiply(m,M.Mat.rotationY(M.deg(rotation[1]||0)));m=M.Mat.multiply(m,M.Mat.rotationX(M.deg(rotation[0]||0)));m=M.Mat.multiply(m,M.Mat.rotationZ(M.deg(rotation[2]||0)));m=M.Mat.multiply(m,M.Mat.scaling(scale[0],scale[1],scale[2]||1));m=M.Mat.multiply(m,M.Mat.translation(-anchor[0],-anchor[1],-(anchor[2]||0)));return m},
  normalMatrix(m){const inv=M.Mat.invert(m);return new Float32Array([inv[0],inv[4],inv[8],inv[1],inv[5],inv[9],inv[2],inv[6],inv[10]])}
};
M.color={
  hex(h){h=h.replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');return [parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255]},
  rgb(c){return '#'+c.map(v=>Math.round(M.clamp(v,0,1)*255).toString(16).padStart(2,'0')).join('')},
  mix:(a,b,t)=>a.map((v,i)=>M.lerp(v,b[i],t)),
  mul:(a,s)=>a.map(v=>v*s)
};
M.pointInPoly=(p,poly)=>{let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const xi=poly[i][0],yi=poly[i][1],xj=poly[j][0],yj=poly[j][1];if(((yi>p[1])!==(yj>p[1]))&&(p[0]<(xj-xi)*(p[1]-yi)/(yj-yi)+xi))inside=!inside}return inside};
M.polyArea=p=>{let a=0;for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length];a+=p[i][0]*q[1]-q[0]*p[i][1]}return a/2};
M.polyLength=p=>{let l=0;for(let i=0;i<p.length;i++)l+=M.Vec.dist(p[i],p[(i+1)%p.length]);return l};
M.resampleClosed=(p,n)=>{if(!p.length)return [];const lengths=[0];for(let i=0;i<p.length;i++)lengths.push(lengths[i]+M.Vec.dist(p[i],p[(i+1)%p.length]));const total=lengths[lengths.length-1],out=[];let seg=0;for(let i=0;i<n;i++){const d=total*i/n;while(seg<p.length-1&&lengths[seg+1]<d)seg++;const t=(d-lengths[seg])/(lengths[seg+1]-lengths[seg]||1);out.push(M.Vec.mix(p[seg],p[(seg+1)%p.length],t))}return out};
M.polyCentroid=p=>{let area=0,c=[0,0];for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length],f=p[i][0]*q[1]-q[0]*p[i][1];area+=f;c[0]+=(p[i][0]+q[0])*f;c[1]+=(p[i][1]+q[1])*f}area*=3;if(Math.abs(area)<1e-8)return p[0]||[0,0];return [c[0]/area,c[1]/area]};
M.bezier=(p0,p1,p2,p3,t)=>{const u=1-t;return [u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1],u*u*u*(p0[2]||0)+3*u*u*t*(p1[2]||0)+3*u*t*t*(p2[2]||0)+t*t*t*(p3[2]||0)]};
M.formatTime=(t,fps=30)=>{t=Math.max(0,t);const f=Math.floor(t*fps+1e-5),s=Math.floor(f/fps),ff=f%fps;return `00:${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}:${String(ff).padStart(2,'0')}`};
M.deepClone=o=>JSON.parse(JSON.stringify(o));
global.M=M;
})(window);
