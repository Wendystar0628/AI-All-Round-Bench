// 程序化材质：26 种可平铺材质由 GPU 生成到纹理数组（A: √反照率 + 粗糙度；B: 法线 + 凹陷 + 金属度）
import * as THREE from 'three';
import { Pass, HEAD, layered, mipmap, materialScene } from './pass.js';
import { NOISE2 } from './glsl.js';

const LIB = NOISE2 + `
// 错缝砌块：返回 (到缝距离 m, id, 块内 x, 块内 y)
float J(float c,float r,float cols,float j){ return (h12(vec2(mod(c,cols),r+11.))-.5)*j; }
vec4 bond(vec2 uv,float rows,float cols,float S,float j){
  float y=uv.y*rows,r=mod(floor(y),rows),fy=fract(y),x=uv.x*cols+floor(h12(vec2(r,3.))*cols*2.)*.5+.25*h12(vec2(r,5.)),c=floor(x),fx=x-c,jc=J(c,r,cols,j),jn=J(c+1.,r,cols,j),a,b;
  if(fx<jc){ a=c-1.+J(c-1.,r,cols,j); b=c+jc; c-=1.; } else if(fx>1.+jn){ a=c+1.+jn; b=c+2.+J(c+2.,r,cols,j); c+=1.; } else { a=c+jc; b=c+1.+jn; }
  float dx=min(x-a,b-x)*S/cols,dy=min(fy,1.-fy)*S/rows,k=.02; float d=max(min(dx,dy)-.0,0.); d=min(d,length(max(vec2(k)-vec2(dx,dy),0.))>0.?k-length(max(vec2(k)-vec2(dx,dy),0.)):d); return vec4(max(d,0.),h12(vec2(mod(c,cols),r+29.)),(x-a)/(b-a),fy); }
float speck(vec2 uv,float p,float t){ vec3 w=wor(uv*p,p); return smoothstep(t,0.,w.x)*step(.55,w.z); }
`;
const M = (S, H, C, cav = [0, 1]) => ({ S, H, C, cav });
/** S：每张贴图覆盖的米数 */
export const DEFS = [
  /* 0 ASHLAR  */ M(4.8, `vec4 b=bond(uv,8.,4.,4.8,.5); return smoothstep(.003,.026,b.x)*.013+b.y*.004+fb(uv,40.,3)*.004+fb(uv,5.,2)*.004;`,
    `vec4 b=bond(uv,8.,4.,4.8,.5); float n=fb(uv,6.,4),g=fb(uv,90.,2),e=smoothstep(.002,.018,b.x); a=vec3(.735,.660,.540)*(.86+.24*b.y)*mix(vec3(1.),vec3(1.03,.985,.92),h12(vec2(b.y*91.,2.)))*(.86+.28*n)*(.93+.14*g); a=mix(vec3(.40,.35,.275),a,e); r=.82-.1*b.y;`, [0, .02]),
  /* 1 MASONRY */ M(6, `vec4 b=bond(uv,8.,5.,6.,.62); float e=smoothstep(.0,.075,b.x); return e*.045+e*(fb(uv+b.y,18.,4)*.045+b.y*.03)+fb(uv,70.,2)*.005;`,
    `vec4 b=bond(uv,8.,5.,6.,.62); float n=fb(uv,7.,4),g=fb(uv,60.,3),e=smoothstep(.002,.03,b.x); a=vec3(.665,.600,.490)*(.80+.34*b.y)*(.80+.4*n)*(.88+.24*g); a=mix(a,a*vec3(.93,.97,1.05),h12(vec2(b.y*57.,7.))); a=mix(vec3(.30,.265,.21),a,e); r=.9;`, [0, .11]),
  /* 2 STONE   */ M(3, `return fb(uv,30.,4)*.0035-speck(uv,40.,.2)*.002;`,
    `float n=fb(uv,5.,4),g=fb(uv,110.,2),v=fb2(uv,vec2(3.,22.),3); a=vec3(.775,.700,.578)*(.87+.24*n)*(.94+.12*g)*(.95+.1*v); r=.72;`, [-.002, .004]),
  /* 3 PLASTER */ M(5, `float p=smoothstep(.27,.2,fb(uv+.31,5.,4)); return fb(uv,9.,5)*.009-p*.012+p*bond(uv,40.,12.,5.,.3).x*.2;`,
    `float n=fb(uv,4.,5),g=fb(uv,50.,3),s=fb2(uv,vec2(18.,2.),3); float p=smoothstep(.27,.2,fb(uv+.31,5.,4)); a=vec3(.80,.742,.645)*(.86+.24*n)*(.94+.12*g)*(.94+.1*s); vec4 b=bond(uv,40.,12.,5.,.3); a=mix(a,vec3(.50,.385,.28)*(.7+.5*b.y),p*.85); r=.9;`, [-.004, .008]),
  /* 4 COPPER  */ M(3.2, `float y=uv.y*8.,row=floor(y),fy=fract(y),x=uv.x*10.+mod(row,2.)*.5,fx=fract(x),id=h12(vec2(mod(floor(x),10.),row)); float e=min(fx,1.-fx)*.32; return (1.-fy)*.026+smoothstep(.0,.012,e)*.006+id*.004+fb(uv,30.,2)*.002;`,
    `float y=uv.y*8.,row=floor(y),fy=fract(y),x=uv.x*10.+mod(row,2.)*.5,fx=fract(x),id=h12(vec2(mod(floor(x),10.),row)),n=fb(uv,5.,4),g=fb(uv,46.,3),s=fb2(uv,vec2(40.,3.),3);
     a=mix(vec3(.105,.265,.225),vec3(.285,.525,.440),clamp(id*.55+n*.75-.12,0.,1.)); a=mix(a,vec3(.46,.66,.56),smoothstep(.55,.8,s)*.35); a*=.82+.36*g; float ed=smoothstep(.17,.02,fy)*smoothstep(.35,.6,n+id*.3); a=mix(a,vec3(.40,.225,.125),ed*.75); float e=min(fx,1.-fx)*.32; a*=mix(.45,1.,smoothstep(.0,.014,e)); a*=mix(.55,1.,smoothstep(1.,.9,fy)); r=mix(.62,.42,ed); m=ed*.6+.08;`, [0, .03]),
  /* 5 TERRA   */ M(3.36, `float y=uv.y*8.,row=floor(y),fy=fract(y),x=uv.x*14.; return (.5+.5*sin(6.28318*x))*.055+(1.-fy)*.022+fb(uv,40.,2)*.003;`,
    `float y=uv.y*8.,row=floor(y),fy=fract(y),x=uv.x*14.,id=h12(vec2(mod(floor(x*2.),28.),row)),n=fb(uv,5.,4),g=fb(uv,50.,3); a=mix(vec3(.40,.145,.075),vec3(.66,.31,.165),id*.7+n*.35); a=mix(a,vec3(.70,.50,.33),step(.9,id)*.5); a*=.8+.4*g; a=mix(a,vec3(.55,.52,.42),smoothstep(.62,.8,fb(uv+.5,14.,3))*.4); a*=mix(.5,1.,smoothstep(1.,.86,fy))*mix(.55,1.,.5+.5*sin(6.28318*x)); r=.85;`, [0, .07]),
  /* 6 PLANK   */ M(3, `float x=uv.x*12.,c=floor(x),fx=fract(x),id=h12(vec2(c,1.)); float e=min(fx,1.-fx)*.25; return smoothstep(.0,.014,e)*.016+id*.006+fb2(uv,vec2(90.,5.),3)*.006;`,
    `float x=uv.x*12.,c=floor(x),fx=fract(x),id=h12(vec2(c,1.)),e=min(fx,1.-fx)*.25,g=fb2(uv+id,vec2(96.,4.),4),n=fb(uv,6.,3); a=mix(vec3(.225,.165,.115),vec3(.47,.385,.295),clamp(g*.9+id*.45-.15,0.,1.)); a=mix(a,vec3(.42,.40,.36),n*.4); float cut=abs(fract(uv.y*1.+id)-.5); a*=mix(.35,1.,smoothstep(.0,.003,cut)); a*=mix(.25,1.,smoothstep(.0,.012,e)); vec2 nl=vec2(abs(fx-.5)-.32,abs(fract(uv.y+id+.012)-.5)*12.); a*=mix(.4,1.,smoothstep(.02,.05,length(nl))); r=.88;`, [0, .022]),
  /* 7 TIMBER  */ M(2, `return fb2(uv,vec2(40.,3.),4)*.012-smoothstep(.62,.75,fb2(uv+.3,vec2(24.,2.),3))*.01;`,
    `float g=fb2(uv,vec2(56.,3.),4),n=fb(uv,5.,3),k=smoothstep(.62,.75,fb2(uv+.3,vec2(24.,2.),3)); a=mix(vec3(.175,.115,.070),vec3(.39,.285,.195),g)*(.8+.4*n); a*=1.-.5*k; r=.85;`, [0, .012]),
  /* 8 COBBLE  */ M(4, `vec3 w=wor(uv*18.,18.); return smoothstep(.02,.45,w.y-w.x)*.035+w.z*.008+fb(uv,60.,2)*.003;`,
    `vec3 w=wor(uv*18.,18.); float e=smoothstep(.03,.16,w.y-w.x),n=fb(uv,5.,4),g=fb(uv,70.,2); a=mix(vec3(.40,.360,.300),vec3(.63,.570,.475),w.z)*(.82+.36*n)*(.9+.2*g); a=mix(a,a*vec3(.9,.95,1.06),h12(vec2(w.z*77.,4.))); a=mix(mix(vec3(.17,.15,.115),vec3(.13,.16,.07),smoothstep(.45,.6,n)),a,e); r=mix(.95,.74,e);`, [0, .04]),
  /* 9 PAVING  */ M(6, `vec4 b=bond(uv,8.,6.,6.,.55); return smoothstep(.002,.02,b.x)*.012+b.y*.006+fb(uv,26.,3)*.005;`,
    `vec4 b=bond(uv,8.,6.,6.,.55); float n=fb(uv,5.,4),g=fb(uv,80.,2),e=smoothstep(.001,.014,b.x); a=vec3(.655,.590,.490)*(.80+.34*b.y)*(.84+.32*n)*(.94+.12*g); a=mix(a,a*vec3(1.06,.96,.88),step(.72,b.y)*.7); a=mix(vec3(.27,.245,.18),a,e); r=mix(.95,.66,e);`, [0, .018]),
  /* 10 GRASS  */ M(6, `return fb(uv,34.,3)*.05+fb2(uv.yx,vec2(120.,40.),2)*.03;`,
    `float n=fb(uv,4.,4),g=fb(uv,90.,3),k=fb2(uv,vec2(150.,60.),2); a=mix(vec3(.105,.155,.040),vec3(.300,.360,.105),clamp(g*.8+k*.55-.2,0.,1.)); a=mix(a,vec3(.375,.350,.145),smoothstep(.50,.78,n)*.26); vec3 w=wor(uv*46.,46.); float f=smoothstep(.13,.07,w.x)*step(.86,w.z)*smoothstep(.45,.6,fb(uv+.2,3.,3)); a=mix(a,w.z>.95?vec3(.85,.72,.25):vec3(.85,.82,.78),f); r=.95;`, [.02, .07]),
  /* 11 ROCK   */ M(14, `float s=fb2(uv,vec2(4.,34.),4),n=fb(uv,7.,5),c=abs(fb(uv+.2,11.,4)*2.-1.),d=abs(fb2(uv+.6,vec2(20.,7.),3)*2.-1.); return n*.30+s*.26-smoothstep(.10,.0,c)*.13-smoothstep(.07,.0,d)*.09+fb(uv,64.,3)*.05;`,
    `float s=fb2(uv,vec2(3.,26.),4),n=fb(uv,6.,5),g=fb(uv,70.,3),c=abs(fb(uv+.2,11.,4)*2.-1.); a=mix(vec3(.290,.245,.205),vec3(.560,.475,.375),clamp(n*.7+s*.6-.15,0.,1.)); a=mix(a,vec3(.45,.435,.435),smoothstep(.5,.72,fb(uv+.4,4.,3))*.5); a*=.78+.44*g; a*=1.-.45*smoothstep(.09,.0,c); r=.92;`, [.10, .52]),
  /* 12 MARBLE */ M(4, `return fb(uv,20.,2)*.0006;`,
    `float n=fb(uv,4.,5),v=abs(fb(uv+n*.12,5.,5)*2.-1.),g=fb(uv,24.,3); a=mix(vec3(.80,.745,.655),vec3(.70,.645,.560),n); a=mix(a,vec3(.47,.42,.38),smoothstep(.09,.0,v)*.55); a*=.95+.1*g; r=.26+.12*g;`, [0, .001]),
  /* 13 IRON   */ M(2, `return fb(uv,24.,4)*.008+fb(uv,90.,2)*.002;`,
    `float n=fb(uv,6.,5),g=fb(uv,50.,3); a=mix(vec3(.105,.090,.080),vec3(.20,.165,.135),g); float rs=smoothstep(.47,.68,n); a=mix(a,vec3(.27,.125,.060),rs*.8); a=mix(a,vec3(.16,.27,.23),smoothstep(.60,.78,fb(uv+.4,7.,4))*.5); r=mix(.48,.9,rs); m=mix(.75,.1,rs);`, [0, .01]),
  /* 14 GOLD   */ M(2, `return fb(uv,16.,3)*.004;`,
    `float n=fb(uv,5.,4),g=fb(uv,60.,3); a=mix(vec3(.93,.60,.205),vec3(1.,.73,.33),g)*(.88+.2*n); r=.24+.22*n; m=1.;`, [0, .004]),
  /* 15 DOME   */ M(6, `float x=fract(uv.x*8.),y=uv.y*3.+floor(uv.x*8.)*.37,fy=fract(y); float e=min(x,1.-x)*.75,q=min(fy,1.-fy)*2.; return smoothstep(.05,.0,e)*.03+smoothstep(.02,.0,q)*.008+fb(uv,12.,3)*.012;`,
    `float cx=floor(uv.x*8.),x=fract(uv.x*8.),y=uv.y*3.+cx*.37,fy=fract(y),id=h12(vec2(cx,mod(floor(y),3.)+cx*3.)),n=fb(uv,4.,5),s=fb2(uv,vec2(44.,3.),4),g=fb(uv,60.,2); a=mix(vec3(.125,.305,.262),vec3(.300,.545,.455),clamp(n*.7+s*.55+id*.25-.3,0.,1.)); a=mix(a,vec3(.50,.70,.60),smoothstep(.56,.78,s)*.45); a=mix(a,vec3(.30,.19,.115),smoothstep(.60,.80,fb(uv+.5,9.,4))*.35); float e=min(x,1.-x)*.75,q=min(fy,1.-fy)*2.; a*=mix(.68,1.,smoothstep(.0,.045,abs(e-.055)))*mix(.7,1.,smoothstep(.0,.02,q)); a*=.9+.2*g; r=.52; m=.12;`, [0, .03]),
  /* 16 FABRIC */ M(1, `return (sin(uv.x*6.28318*60.)*sin(uv.y*6.28318*60.))*.001+fb(uv,8.,3)*.01;`,
    `float w=.5+.5*sin(uv.x*6.28318*60.)*sin(uv.y*6.28318*60.),n=fb(uv,5.,4); a=vec3(.86)*(.82+.2*w)*(.85+.25*n); r=.95;`, [-.001, .012]),
  /* 17 SOIL   */ M(4, `vec3 w=wor(uv*46.,46.); return fb(uv,14.,4)*.03+smoothstep(.4,.1,w.x)*step(.6,w.z)*.012;`,
    `vec3 w=wor(uv*46.,46.); float n=fb(uv,6.,4),g=fb(uv,80.,2); a=mix(vec3(.225,.165,.105),vec3(.43,.345,.235),n)*(.8+.4*g); a=mix(a,vec3(.52,.47,.39)*(.6+.6*w.z),smoothstep(.36,.2,w.x)*step(.6,w.z)); r=.96;`, [0, .035]),
  /* 18 BARK   */ M(1.5, `float n=fb2(uv,vec2(14.,3.),4); return abs(n*2.-1.)*.05+fb(uv,40.,2)*.008;`,
    `float n=abs(fb2(uv,vec2(14.,3.),4)*2.-1.),g=fb(uv,30.,3); a=mix(vec3(.085,.062,.044),vec3(.335,.265,.190),smoothstep(.0,.5,n))*(.7+.6*g); r=.95;`, [0, .04]),
  /* 19 MOSS   */ M(3, `vec3 w=wor(uv*20.,20.); return (1.-w.x)*.03+fb(uv,40.,3)*.03;`,
    `vec3 w=wor(uv*20.,20.); float g=fb(uv,60.,3),n=fb(uv,5.,3); a=mix(vec3(.085,.115,.030),vec3(.285,.335,.095),clamp((1.-w.x)*.6+g*.6-.2,0.,1.)); a=mix(a,vec3(.30,.285,.10),smoothstep(.5,.75,n)*.4); r=1.;`, [.01, .055]),
  /* 20 STAINED*/ M(2.4, `vec2 p=uv*10.; vec2 q=abs(fract(vec2(p.x+p.y,p.x-p.y)*.5*2.)-.5); return -smoothstep(.40,.47,max(q.x,q.y))*.0+smoothstep(.40,.46,max(q.x,q.y))*.012;`,
    `vec2 p=uv*10.,c=vec2(p.x+p.y,p.x-p.y),q=abs(fract(c)-.5); vec2 i=mod(floor(c),10.); float id=h12(i+3.),l=smoothstep(.40,.46,max(q.x,q.y)); vec3 k=id<.30?vec3(.10,.22,.80):id<.46?vec3(.72,.08,.10):id<.62?vec3(.95,.62,.16):id<.74?vec3(.10,.50,.32):id<.86?vec3(.42,.16,.62):vec3(.80,.86,.92); a=k*(.55+.6*h12(i+9.)); a=mix(a,vec3(.035),l); r=mix(.12,.6,l);`, [0, .012]),
  /* 21 GLASS  */ M(1.6, `vec2 q=abs(fract(uv*vec2(6.,5.))-.5); return smoothstep(.44,.48,max(q.x,q.y))*.01+h12(floor(uv*vec2(6.,5.)))*.004*fract(uv.x*6.);`,
    `vec2 g=uv*vec2(6.,5.),q=abs(fract(g)-.5); float id=h12(floor(g)+5.),l=smoothstep(.44,.475,max(q.x,q.y)); a=mix(vec3(.035,.052,.070),vec3(.085,.115,.135),id); a=mix(a,vec3(.12,.10,.085),l); r=mix(.07+.1*id,.6,l);`, [0, .01]),
  /* 22 CRYSTAL*/ M(4, `return abs(fb2(uv,vec2(5.,2.),3)*2.-1.)*.03;`, `float n=fb2(uv,vec2(6.,2.),4),v=abs(fb(uv+n*.2,6.,4)*2.-1.); a=mix(vec3(.30,.62,.90),vec3(.72,.93,1.),n); a=mix(a,vec3(.95,1.,1.),smoothstep(.1,.0,v)); r=.08+.1*n;`, [0, .03]),
  /* 23 FLAT   */ M(2, `return fb2(uv,vec2(50.,4.),3)*.004;`, `float g=fb2(uv,vec2(60.,4.),3),n=fb(uv,5.,3); a=vec3(.80)*(.86+.2*g)*(.9+.15*n); r=.62;`, [0, .004]),
  /* 24 OLDST  */ M(4, `float n=fb(uv,8.,5); return n*.05-speck(uv,30.,.35)*.012-smoothstep(.06,.0,abs(fb(uv+.3,7.,4)*2.-1.))*.02;`,
    `float n=fb(uv,6.,5),g=fb(uv,60.,3),s=fb2(uv,vec2(20.,2.),3); a=vec3(.545,.497,.408)*(.72+.5*n)*(.82+.36*g); a=mix(a,vec3(.26,.255,.21),smoothstep(.55,.75,s)*.5); a=mix(a,vec3(.52,.50,.30),speck(uv+.2,16.,.5)*.6); a=mix(a,vec3(.70,.70,.64),speck(uv+.7,22.,.4)*.5); r=.92;`, [0, .045]),
  /* 25 ROPE   */ M(.5, `float t=uv.x*2.+uv.y*4.; return abs(sin(3.14159*t))*.012+fb(uv,40.,2)*.003;`, `float t=uv.x*2.+uv.y*4.,k=abs(sin(3.14159*t)); a=mix(vec3(.16,.115,.065),vec3(.48,.385,.255),k)*(.8+.4*fb(uv,40.,2)); r=.95;`, [0, .013])
];
export const SCALE = DEFS.map(d => 1 / d.S);
const f = x => (Number.isInteger(x) ? x + '.' : String(x));

export async function buildMaterials(r, size = 1024) {
  const t = layered('array', size, size, DEFS.length, { count: 2, type: THREE.UnsignedByteType, wrap: THREE.RepeatWrapping, min: THREE.LinearMipmapLinearFilter, aniso: 8 });
  const ps = DEFS.map((d, i) => new Pass(`in vec2 vUV; layout(location=0) out vec4 A; layout(location=1) out vec4 B; ${LIB}
    float H(vec2 uv){ ${d.H} }
    void C(vec2 uv,out vec3 a,out float r,out float m){ m=0.; ${d.C} }
    void main(){ vec2 uv=vUV; float e=1./${f(size)},h=H(uv),k=1./(${f(d.S)}*e); vec2 g=vec2(H(uv+vec2(e,0.))-H(uv-vec2(e,0.)),H(uv+vec2(0.,e))-H(uv-vec2(0.,e)))*.5*k; vec3 n=normalize(vec3(-g,1.)); vec3 a; float r,m; C(uv,a,r,m);
      A=vec4(sqrt(clamp(a,0.,1.)),clamp(r,.03,1.)); B=vec4(n.xy*.5+.5,clamp((h-(${f(d.cav[0])}))/${f(d.cav[1] - d.cav[0])},0.,1.),clamp(m,0.,1.)); }`, {}, { name: 'mat' + i }));
  const ms = materialScene(ps.map(p => p.mat)); r.setRenderTarget(t, 0); await r.compileAsync(ms.scene, ms.cam);
  ps.forEach((p, i) => { p.render(r, t, i); p.mat.dispose(); });
  r.setRenderTarget(null); const gl = r.getContext(); mipmap(r, t.textures[0], gl.TEXTURE_2D_ARRAY); mipmap(r, t.textures[1], gl.TEXTURE_2D_ARRAY);
  return { A: t.textures[0], B: t.textures[1] };
}
