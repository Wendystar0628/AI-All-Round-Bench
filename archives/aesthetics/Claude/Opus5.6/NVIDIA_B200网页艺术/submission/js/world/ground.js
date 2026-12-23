// 绢：全片的地。左右两色由「缝」分开——昼侧石绿，夜侧石青；织纹随观看尺度自动换档，远近都看得到经纬。
import * as THREE from '../../vendor/three.module.js';
import { U } from '../core/stage.js';
import { COMMON, LIGHT, SHADE, SHADOW } from '../core/glsl.js';

export const SILK = /* glsl */`
// 织纹：两档频率按视距交替淡入，保证任何尺度下线距都在几像素
vec3 silk(vec2 p, float pxu, out float sheen){
  float lod = log2(max(pxu,1e-6)/3.4), k0 = floor(lod), f = smoothstep(.25,.75,fract(lod)); vec3 r = vec3(0.); sheen = 0.;
  for (int i=0;i<2;i++){ float s = exp2(k0+float(i)); float w = i==0 ? 1.-f : f; vec2 q = p*s; vec2 c = floor(q);
    float warp_ = .5+.5*cos(6.2832*q.x), weft = .5+.5*cos(6.2832*q.y); float chk = mod(c.x+c.y,2.); float h = mix(warp_,weft,chk);
    float sx = vnoise(vec2(q.x*.045, c.y*.73)), sy = vnoise(vec2(c.x*.61, q.y*.045)); // 竹节
    r.x += w*(h-.5); r.y += w*(sx-.5)*1.1; r.z += w*(sy-.5)*.7; sheen += w*mix(sx,sy,chk); }
  return r;
}
`;

export class Ground extends THREE.Group {
  constructor() {
    super();
    this.u = { ...U, uFog: { value: 900 }, uPool: { value: new THREE.Vector4(0, 0, 95, 1) }, uSpill: { value: new THREE.Vector4(0, 0, 40, 0) }, uSeamLine: { value: 1 }, uSeamW: { value: 0.16 }, uDim: { value: 1 }, uHole: { value: new THREE.Vector4(0, 0, 0, 0) }, uTone: { value: 0 }, uA: { value: 1 } };
    const head = 'layout(location=0) out vec4 o_;\n' + COMMON + LIGHT + SHADE + SHADOW + SILK + /* glsl */`
      uniform float uFog, uSeamLine, uSeamW, uDim, uPxScale, uTone, uA; uniform vec4 uPool, uSpill, uHole; in vec3 vW;
      vec3 fogCol(vec3 d, float n){ float h = smoothstep(-.12,.55,d.y); return mix(mix(vec3(.050,.170,.122), vec3(.120,.300,.225), h), mix(vec3(.0060,.0150,.050), vec3(.0035,.0070,.022), h), n)*uDim; }`;
    const plane = new THREE.PlaneGeometry(2, 2); plane.rotateX(-Math.PI / 2);
    this.plane = new THREE.Mesh(plane, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, vertexShader: 'out vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: head + /* glsl */`
      void main(){ vec3 V = cameraPosition-vW; float dist = length(V); V /= dist; float n = nightAt(vW); float pxu = uPxScale/dist*max(.25,V.y);
        if (uHole.w > .5 && abs(vW.x-uHole.x) < uHole.z && abs(vW.z-uHole.y) < uHole.z) discard;
        float sh_; vec3 w = silk(vW.xz, pxu, sh_); vec3 N = normalize(vec3(w.z*.10, 1., w.y*.10));
        vec3 alb = mix(MALA*1.02, AZUR*1.0, n); alb = mix(alb, mix(vec3(.030,.120,.085), vec3(.006,.018,.070), n), uTone);
        alb *= 1. + w.x*.16 + w.y*.26 + w.z*.20;
        float d = length((vW.xz-uPool.xy)*vec2(.80,1.))/uPool.z; float pool = mix(.40, 1.36, exp(-d*d*.85));
        float sh = n<1. ? shadowAt(vW, vec3(0,1,0), gl_FragCoord.xy) : 1.;
        vec3 H = normalize(V+uKeyDir); float an = pow(sat(1.-abs(dot(H, vec3(1,0,0)))), 1.)*pow(sat(H.y),14.);
        vec3 day = alb*(.34*mix(.62,1.,sh) + .98*sh)*pool + vec3(.55,.66,.48)*an*(.06+.10*sh_)*sh*pool;
        vec3 ngt = alb*(.50*pool+.05) + vec3(.16,.30,.80)*an*.045*sh_;
        float sp = length(max(abs(vW.xz-uSpill.xy)-vec2(uSpill.z),0.))/uSpill.z; ngt += (vec3(.16,.30,.10)+vec3(.30,.17,.05))*uSpill.w*exp(-sp*3.2)*(.8+w.y+w.x*.5);
        vec3 c = mix(day, ngt, n);
        float s = abs(seamSide(vW)); float px = 1./pxu; float lw = max(uSeamW, px*1.3); float ln = sat((lw*.5-s)/px+.5)*min(1.,uSeamW/(px*1.3)+.35); c = mix(c, vec3(1.,.90,.66)*2.6, ln*uSeamLine); c += vec3(1.,.72,.34)*uSeamLine*.10*exp(-s/(uSeamW*7.+px*5.));
        float fg = 1.-exp(-pow(dist/uFog,2.)); c = mix(c*uDim, fogCol(-V, n), fg); o_ = vec4(c,uA); }` }));
    this.plane.frustumCulled = false; this.plane.renderOrder = -5; this.add(this.plane);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'out vec3 vW; void main(){ vW = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*10.,1.); gl_Position = p.xyww; }',
      fragmentShader: head + `void main(){ vec3 d = normalize(vW); vec3 P = cameraPosition + d*1e5; float n = nightAt(P); vec3 c = fogCol(d, n); o_ = vec4(c,1.); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.add(this.dome);
  }
  set(y, size) { this.plane.position.y = y; this.plane.scale.set(size, 1, size); }
}
