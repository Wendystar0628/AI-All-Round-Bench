import * as T from './three.module.js';
export {T};
export const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export function smooth(a,b,x){let f=clamp((x-a)/(b-a));return f*f*(3-2*f);}
export function rng(seed){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296;}}
export function material(color,opts={}){return new T.MeshStandardMaterial({color,roughness:.78,metalness:.025,...opts});}
export function group(p,x=0,y=0,z=0){const o=new T.Group();p.add(o);o.position.set(x,y,z);return o;}
export function mesh(p,g,m,x=0,y=0,z=0){const o=new T.Mesh(g,m);o.position.set(x,y,z);p.add(o);o.castShadow=!m.transparent;o.receiveShadow=true;return o;}
const cube=new T.BoxGeometry();
export function box(p,x,y,z,w,h,d,m){let o=mesh(p,cube,m,x,y,z);o.scale.set(w,h,d);return o;}
export function cyl(p,x,y,z,rt,rb,h,m,s=16){return mesh(p,new T.CylinderGeometry(rt,rb,h,s),m,x,y,z);}
export function ball(p,x,y,z,rx,ry,rz,m,detail=1){let o=mesh(p,new T.IcosahedronGeometry(1,detail),m,x,y,z);o.scale.set(rx,ry,rz);return o;}
export function beam(p,a,b,r,m,s=8){a=V(...a);b=V(...b);let d=b.clone().sub(a),o=cyl(p,0,0,0,r,r,d.length(),m,s);o.position.copy(b).add(a).multiplyScalar(.5);o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;}
export function path(p,points,r,m,s=6,st=20){let c=new T.CatmullRomCurve3(points.map(q=>V(...q)));return mesh(p,new T.TubeGeometry(c,st,r,s,false),m);}
export function hoop(p,x,y,z,r,t,m,orient='xy',n=40){let o=mesh(p,new T.TorusGeometry(r,t,8,n),m,x,y,z);if(orient==='xz')o.rotation.x=Math.PI/2;if(orient==='yz')o.rotation.y=Math.PI/2;return o;}
export function canvasMap(w,h,fn){let c=document.createElement('canvas');c.width=w;c.height=h;const cx=c.getContext('2d');fn(cx,w,h);const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;tx.anisotropy=8;return tx;}
export function face(p,tex,x,y,z,w,h,angle=0){let o=mesh(p,new T.PlaneGeometry(w,h),material(0xffffff,{map:tex,transparent:true,side:T.DoubleSide,roughness:.7,depthWrite:false}),x,y,z);o.rotation.y=angle;o.castShadow=false;return o;}
export function instance(p,g,m,items){let obj=new T.InstancedMesh(g,m,items.length), tmp=new T.Object3D();items.forEach((q,i)=>{tmp.position.set(...q.p);tmp.rotation.set(...(q.r||[0,0,0]));tmp.scale.set(...(q.s||[1,1,1]));tmp.updateMatrix();obj.setMatrixAt(i,tmp.matrix);if(q.c!==undefined)obj.setColorAt(i,new T.Color(q.c));});p.add(obj);obj.castShadow=true;obj.receiveShadow=true;return obj;}
export function planeXZ(p,x,y,z,w,d,m){let o=mesh(p,new T.PlaneGeometry(w,d),m,x,y,z);o.rotation.x=-Math.PI/2;return o;}

