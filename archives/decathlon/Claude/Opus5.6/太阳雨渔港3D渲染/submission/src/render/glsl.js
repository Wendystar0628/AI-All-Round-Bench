// 共享 GLSL：噪声、风、云影、天空、光照。全部颜色直接在显示空间调配（绘画式配色）。
export const COMMON = /* glsl */`
uniform float uTime, uDark, uRain, uRainbow, uPx, uFlash;
uniform vec3 uSun, uCam;
uniform sampler2D uNoise;
uniform vec4 uGust;      // x 前锋位置, y 强度, z 长度
uniform vec2 uGustDir;
uniform vec4 uCloud;     // x 前缘, y 后缘, z 遮蔽强度
uniform vec2 uCloudDir;
#define sat(x) clamp(x,0.,1.)
float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 hash22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float gustAt(vec2 p){float f=uGust.x-(dot(p,uGustDir)+32.);return uGust.y*smoothstep(0.,6.,f)*(1.-smoothstep(uGust.z,uGust.z+20.,f));}
float windAt(vec2 p){return .20+.08*sin(uTime*.55+p.x*.13)+.06*sin(uTime*.91+p.y*.17)+gustAt(p);}
float cloudCover(vec2 p){
  float n=texture(uNoise,p*.014+vec2(uTime*.004,0.)).r;
  float s=dot(p,uCloudDir)+36.+(n-.5)*22.;
  return sat(smoothstep(-2.5,2.5,uCloud.x-s)-smoothstep(-2.5,2.5,uCloud.y-s))*uCloud.z;
}
float sunVis(vec3 w){vec2 p=w.xz-uSun.xz/uSun.y*w.y;return (1.-cloudCover(p))*(1.-uDark);}
vec3 mood(vec3 c){ // 天色暗下时整体压低、偏蓝
  float l=dot(c,vec3(.3,.55,.15));
  return mix(c,mix(vec3(l),c,.86)*vec3(.63,.72,.80),uDark);
}
float waveH(vec2 p){
  float t=uTime;
  float h=.026*sin(p.x*.62+p.y*.35+t*.92)+.021*sin(-p.x*.41+p.y*.88-t*1.13)+.014*sin(p.x*1.33-p.y*.92+t*1.71)+.009*sin(p.x*2.1+p.y*1.7-t*2.3);
  return h*(1.+1.4*gustAt(p));
}
float caustic(vec2 p,float t){
  vec2 w=(texture(uNoise,p*.05+t*.004).ra-.5)*.9;
  float a=texture(uNoise,(p+w)*.085+vec2(t*.010,t*.006)).g,b=texture(uNoise,(p.yx-w)*.075+vec2(-t*.008,t*.009)).g;
  return min(a,b);
}
vec3 skyBase(vec3 d,float hz){ // hz: 地平线下沉量
  float e=d.y+hz;
  vec3 zen=vec3(.60,.835,.885),mid=vec3(.80,.93,.94),low=vec3(.945,.975,.955);
  vec3 c=mix(low,mid,smoothstep(0.,.22,e)); c=mix(c,zen,smoothstep(.15,.95,e));
  float s=max(dot(d,uSun),0.);
  c+=vec3(.16,.12,.03)*pow(s,6.)+vec3(.25,.2,.1)*pow(s,60.);
  return c;
}
`;

export const SHADOW = /* glsl */`
uniform highp sampler2DShadow uShA,uShB;
uniform mat4 uShAM,uShBM;
uniform vec3 uShTx; // A 纹素, B 纹素, B 开关
float shTap(highp sampler2DShadow m,vec3 c,float r,float rot){
  float s=0.; 
  for(int i=0;i<8;i++){float a=float(i)*2.399+rot,q=sqrt((float(i)+.5)/8.)*r;s+=texture(m,vec3(c.xy+vec2(cos(a),sin(a))*q,c.z));}
  return s/8.;
}
float shadowAt(vec3 w,vec3 n){
  float nb=1.-abs(dot(n,uSun))*.6;
  if(uShTx.z>.5){
    vec4 b=uShBM*vec4(w+n*(.012+.03*nb),1.); vec3 c=b.xyz*.5+.5;
    vec2 e=abs(c.xy-.5); if(max(e.x,e.y)<.485&&c.z<1.&&c.z>0.) {c.z-=.0004;return smoothstep(.18,.82,shTap(uShB,c,uShTx.y*1.8,0.));}
  }
  vec4 a=uShAM*vec4(w+n*(.03+.06*nb),1.); vec3 c=a.xyz*.5+.5; c.z-=.0004;
  if(c.x<0.||c.x>1.||c.y<0.||c.y>1.) return 1.;
  return smoothstep(.18,.82,shTap(uShA,c,uShTx.x*1.6,0.));
}
`;

export const LIGHT = /* glsl */`
vec3 shadeTint(vec3 N,vec3 w,float indoor){
  vec3 t=mix(vec3(.47,.665,.73),vec3(.715,.855,.885),smoothstep(-.95,.95,N.y));
  t*=mix(vec3(1.),vec3(.66,.90,.96),smoothstep(1.5,-1.2,w.y));
  vec3 i=mix(vec3(.70,.775,.785),vec3(.90,.925,.90),smoothstep(-1.,1.,N.y+.25*N.x));
  return mix(t,i,indoor);
}
// 三渲二：两级明暗 + 云影，明暗交界带一点手绘抖动
vec3 toon(vec3 base,vec3 N,vec3 w,float indoor,float shMul,out float lit,out float cv){
  float wob=(texture(uNoise,w.xz*.13+w.y*.11).r-.5)*.10;
  float ndl=dot(N,uSun);
  cv=sunVis(w);
  float sh=ndl>-.08?shadowAt(w,N):0.;
  lit=smoothstep(.015,.075,ndl+wob*.5)*sh*shMul;
  float mid=smoothstep(.34,.44,ndl+wob);
  vec3 litT=mix(vec3(.955,.965,.945),vec3(1.055,1.035,.985),mid);
  vec3 over=mix(vec3(.70,.80,.845),vec3(.785,.862,.890),smoothstep(-.4,1.,N.y));
  vec3 st=shadeTint(N,w,indoor);
  return base*mix(st,mix(over,litT,cv),lit);
}
`;

export const GBUF_OUT = /* glsl */`
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oNrm; layout(location=2) out vec4 oZ;
vec2 octE(vec3 n){n/=(abs(n.x)+abs(n.y)+abs(n.z));vec2 e=n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);return e*.5+.5;}
`;

export const FULLVS = /* glsl */`
out vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;
