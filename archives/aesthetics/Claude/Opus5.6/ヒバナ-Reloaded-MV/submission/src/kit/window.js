// 双层冷雾防爆玻璃：门后空荡暗室（射线求交的墙地接缝）、磨砂散射、两道斜向反光带、只在反光里亮起的细划痕、窗顶透入的粉光。
// 用在走廊门扇上的那扇观察窗（corridor.js），坐标单位=米，原点在窗心。
import { THREE } from '../core/gfx.js';
export const WIN = { x: 0, y: 2.2, w: 1.12, h: .6 };
export function glassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uSz: { value: new THREE.Vector2(WIN.w, WIN.h) }, uC: { value: new THREE.Vector3(WIN.x, WIN.y, -.05) }, uBand: { value: 1 }, uBandX: { value: 0 }, uPink: { value: 0 }, uPkF: { value: 8.5 }, uFocus: { value: 1 }, uRoom: { value: 1 }, uLit: { value: 1 }, uFrost: { value: 1 }, uTint: { value: new THREE.Vector3(.62, .80, .86) }, uPinkC: { value: new THREE.Vector3(1, .36, .50) }, uBack: { value: new THREE.Vector4(0, 0, 0, 0) } },
    vertexShader: 'varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `precision highp float; varying vec3 vW; uniform vec2 uSz; uniform vec3 uC,uTint,uPinkC; uniform vec4 uBack; uniform float uBand,uBandX,uPink,uPkF,uFocus,uRoom,uLit,uFrost;
    float h1(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);} float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
    #define S smoothstep
    float scratch(vec2 p,float n,float seed){float r=0.;for(int k=0;k<3;k++){float fk=float(k);vec2 q=p*n+fk*3.7+seed;vec2 c=floor(q),f=fract(q)-.5;for(int j=0;j<4;j++){vec2 o=vec2(float(j%2),float(j/2))-.5;vec2 id=c+floor(o+.5);float h=h2(id+seed*9.);if(h>.42){vec2 d=fract(q)-.5-(floor(o+.5))-(vec2(h2(id+1.3),h2(id+4.7))-.5)*.7;float a=(h2(id+2.1)-.5)*2.2+.5;d=mat2(cos(a),-sin(a),sin(a),cos(a))*d;d.y+=d.x*d.x*(h2(id+6.)-.5)*.6;float L=.10+.38*h2(id+3.9);r=max(r,S(.0075,.0015,abs(d.y))*S(L,L*.55,abs(d.x))*(.35+.65*h2(id+8.)));}}}return r;}
    void main(){ vec2 p=vW.xy-uC.xy; vec3 V=normalize(vW-cameraPosition); vec2 e=abs(p)/(uSz*.5); float ed=min(uSz.x*.5-abs(p.x),uSz.y*.5-abs(p.y));
     float fr=fb(p*7.+3.),fr2=fb(p*42.+9.),fine=vn(p*900.);
     // 门后暗室：3.6×3.4×3.6 m 的空盒子
     vec3 rd=normalize(V+vec3((fr2-.5)*.012,(fb(p*40.+20.)-.5)*.012,0.)*uFocus*uFrost); vec3 ro=vec3(vW.xy,-.12); vec3 b0=vec3(-1.8,0.,-3.9),b1=vec3(1.8,3.5,-.12); vec3 t1=(b0-ro)/rd,t2=(b1-ro)/rd; vec3 tm=max(t1,t2); float t=min(tm.x,min(tm.y,tm.z)); vec3 h=ro+rd*t; vec2 q; float shade; if(t==tm.z){q=h.xy;shade=.8;}else if(t==tm.x){q=h.zy;shade=.55;}else{q=h.xz;shade=h.y<1.?1.15:.35;}
     float w=mix(.007,.085,uFocus); vec2 g=abs(fract(q/.9+.5)-.5)*.9; float sm=S(w,w*.15,min(g.x,g.y)); vec3 bx=min(abs(h-b0),abs(h-b1)); float cor=min(max(bx.x,0.)+max(bx.z,0.),min(bx.x+bx.y,bx.y+bx.z)); float cr=S(mix(.03,.12,uFocus),0.,cor);
     float dk=exp(-t*.30); vec3 room=vec3(.020,.027,.031)*shade*(.55+.9*dk); room+=vec3(.040,.055,.062)*(sm*mix(.75,.30,uFocus)+cr*.9)*dk; room*=uRoom; room=mix(room,uBack.rgb,uBack.a);
     // 磨砂散射：四边更重，受门外冷光照亮
     float mist=(.25+.75*fr)*(.5+.5*fr2)+.5*S(.11,.0,ed)*(.4+fr); vec3 c=room*(1.-.35*mist*uFrost)+uTint*.055*mist*uFrost*uLit*(1.05-.35*p.y/uSz.y);
     // 两层玻璃各一道斜向反光带；内层随视线错开
     float k=p.x*.86+p.y*.52; float px=V.x*.35+V.y*.12; float b1v=S(.0,.05,k+.17-uBandX-px*.3)*S(.23,.17,k+.17-uBandX-px*.3); float k2=k-.36-uBandX*.7-px*.75; float b2v=S(0.,.025,k2)*S(.075,.05,k2)*.75; float bd=(b1v*(.62+.38*fr2)+b2v)*uBand; c+=uTint*bd*.105*uLit*(.8+.4*fine*uFocus);
     float sc=scratch(p,5.5,1.)*.8+scratch(p,13.,5.)*.55; c+=vec3(.75,.92,1.)*sc*(bd*.42+.010)*uFocus*uLit;
     // 双层压框的内侧投影与玻璃边的一线亮
     c*=1.-.62*S(.045,.0,ed); c+=uTint*S(.0065,.0045,abs(ed-.0125))*.05*uLit;
     float dn=uSz.y*.5-p.y; float pk=exp(-dn*uPkF)*(.45+.95*fr)*(.75+.45*fr2)+.055*exp(-dn*2.6)*(.5+fr); c+=uPinkC*pk*uPink; gl_FragColor=vec4(c,1.); }`
  });
}
