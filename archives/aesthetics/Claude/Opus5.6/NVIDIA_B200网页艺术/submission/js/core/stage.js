// 渲染与后期：线性 HDR → 环境遮蔽 → 景深 → 运动模糊 → 辉光 → 调色。
import * as THREE from '../../vendor/three.module.js';
import { COMMON, TONEMAP } from './glsl.js';

// 全片共享的 uniform：所有材质引用同一批对象
export const U = {
  uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uExpo: { value: 1 },
  uSeam: { value: new THREE.Vector4(1, 0, 0, 1e6) }, uSeamGlow: { value: 0 }, uGlobalNight: { value: 0 },
  uKeyDir: { value: new THREE.Vector3(-0.46, 0.80, -0.30).normalize() },
  uShMap: { value: null }, uShMat: { value: new THREE.Matrix4() }, uShPar: { value: new THREE.Vector4(1, 0.01, 0.1, 0) },
  uPxScale: { value: 1 }, uSoft: { value: 1 }, uEnvC: { value: new THREE.Vector4(0, 0, 0, 95) }, // 视口高 / (2 tan(fov/2))：距离 1 处一单位对应的像素
};

const FS_VERT = /* glsl */`out vec2 vUv; void main(){ vUv = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(vUv*2.-1., 0., 1.); }`;

export function pass(fragment, uniforms = {}, extra = {}) {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\n' + FS_VERT, fragmentShader: 'precision highp float; precision highp int;\nin vec2 vUv; out vec4 o;\n' + fragment, uniforms, depthTest: false, depthWrite: false, ...extra });
}

const DEPTH_FN = /* glsl */`
uniform highp sampler2D tDepth; uniform mat4 uPInv; uniform mat4 uP;
float viewZ(vec2 uv){ float d = textureLod(tDepth, uv, 0.).r*2.-1.; return -(uP[3][2])/(d*uP[2][3]*-1. - uP[2][2])*1.; }
vec3 viewPos(vec2 uv){ float d = textureLod(tDepth, uv, 0.).r; vec4 q = uPInv*vec4(uv*2.-1., d*2.-1., 1.); return q.xyz/q.w; }
`;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, stencil: false, depth: false });
    r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = false; r.info.autoReset = false;
    this.gl = r.getContext();
    this.fsScene = new THREE.Scene(); this.fsCam = new THREE.Camera();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.fsMesh = new THREE.Mesh(g, null); this.fsMesh.frustumCulled = false; this.fsScene.add(this.fsMesh);
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
    this.fx = { ao: 1, aoR: 3, dof: 0, focus: 100, bloom: .55, bloomT: 1.0, vig: .30, grain: .018, ca: .0, mb: 0, sat: 1.0, lift: 0, scrim: 0, scr: [.12, .2, .2, .3] };
    this.prevVP = new THREE.Matrix4(); this.shadowRT = null; this.msaa = 4;
    this._passes(); this.w = 0; this.h = 0;
  }

  _passes() {
    this.pAO = pass(DEPTH_FN + /* glsl */`
      uniform vec2 uRes; uniform float uR; uniform float uK;
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main(){
        float dc = textureLod(tDepth, vUv, 0.).r; if (dc >= 1.) { o = vec4(1.); return; }
        vec2 px = 1./uRes; vec3 P = viewPos(vUv);
        vec3 a = viewPos(vUv+vec2(px.x,0.))-P, b = P-viewPos(vUv-vec2(px.x,0.)); vec3 dx = abs(a.z)<abs(b.z)?a:b;
        a = viewPos(vUv+vec2(0.,px.y))-P; b = P-viewPos(vUv-vec2(0.,px.y)); vec3 dy = abs(a.z)<abs(b.z)?a:b;
        vec3 N = normalize(cross(dx,dy)); float rp = uR*uK/(-P.z); rp = min(rp, .16*uRes.y);
        if (rp < 1.5) { o = vec4(1.); return; }
        float s = 0., ph = ign(gl_FragCoord.xy)*6.2832;
        for (int i=0;i<18;i++){ float t = (float(i)+.5)/18.; float an = ph + float(i)*2.39996; vec2 q = vUv + vec2(cos(an),sin(an))*rp*sqrt(t)*px;
          vec3 v = viewPos(q)-P; float vv = dot(v,v), vn = dot(v,N); float f = max(uR*uR-vv, 0.); s += f*f*f*max((vn - .0025*(-P.z))/(vv+uR*uR*.0006), 0.); }
        float A = max(0., 1. - s*5./(pow(uR,6.)*18.)*uR*1.15); o = vec4(A, 0., 0., 1.);
      }`, { tDepth: { value: null }, uPInv: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uR: { value: 3 }, uK: { value: 1 } });
    this.pAOBlur = pass(DEPTH_FN + /* glsl */`
      uniform sampler2D tAO; uniform vec2 uDir;
      void main(){ float z0 = viewPos(vUv).z; float s = 0., w = 0.;
        for (int i=-3;i<=3;i++){ vec2 q = vUv+uDir*float(i); float z = viewPos(q).z; float k = exp(-float(i*i)*.14)*max(0., 1.-abs(z-z0)/(abs(z0)*.012+1e-6)); if(i==0) k=1.; s += texture(tAO,q).r*k; w += k; }
        o = vec4(s/w,0.,0.,1.); }`, { tDepth: { value: null }, uPInv: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, tAO: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.pPre = pass(DEPTH_FN + /* glsl */`
      uniform sampler2D tC; uniform float uFocus, uDof, uMax; uniform vec2 uRes;
      void main(){ vec2 h = .5/uRes; vec3 c = vec3(0.); float ws=0.;
        for(int i=0;i<4;i++){ vec2 q = vUv + (vec2(float(i&1),float(i>>1))-.5)*h*2.; vec3 k = textureLod(tC,q,0.).rgb; float w = 1./(1.+max(k.r,max(k.g,k.b))*.25); c += k*w; ws += w; }
        float z = -viewPos(vUv).z; float coc = clamp((z-uFocus)/z*uDof, -uMax, uMax); o = vec4(c/ws, coc); }`,
      { tDepth: { value: null }, uPInv: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, tC: { value: null }, uFocus: { value: 1 }, uDof: { value: 1 }, uMax: { value: 16 }, uRes: { value: new THREE.Vector2() } });
    this.pDof = pass(/* glsl */`
      uniform sampler2D tC; uniform vec2 uRes; uniform float uMax;
      void main(){ vec4 c0 = textureLod(tC, vUv, 0.); vec3 col = c0.rgb; float tot = 1.; float cs = abs(c0.a); float mx = 0.;
        const float N = 88.;
        float j0 = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); for (float i=0.; i<N; i++){ float r = sqrt((i+j0)/N)*uMax, a = i*2.39996323 + j0*2.4; vec4 s = textureLod(tC, vUv+vec2(cos(a),sin(a))*r/uRes, 0.); float ss = abs(s.a);
          if (s.a > c0.a) ss = min(ss, cs*2.); float m = smoothstep(r-1.0, r+1.0, ss); col += mix(col/tot, s.rgb, m); tot += 1.; mx = max(mx, m*ss); }
        o = vec4(col/tot, clamp(max(cs, mx)/2.0 - .25, 0., 1.)); }`, { tC: { value: null }, uRes: { value: new THREE.Vector2() }, uMax: { value: 16 } });
    this.pMB = pass(/* glsl */`
      uniform sampler2D tC; uniform highp sampler2D tDepth; uniform mat4 uReproj; uniform vec2 uRes; uniform float uAmt;
      void main(){ float d = textureLod(tDepth, vUv, 0.).r; vec4 q = uReproj*vec4(vUv*2.-1., min(d,.99999)*2.-1., 1.); vec2 p = q.xy/q.w*.5+.5; vec2 v = (vUv-p)*uAmt; vec2 vp = v*uRes; float l = length(vp);
        float mx = .035*uRes.y; if (l > mx) v *= mx/l; if (l < .75) { o = textureLod(tC, vUv, 0.); return; }
        float j = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - .5; vec4 c = vec4(0.);
        for (int i=0;i<14;i++) c += textureLod(tC, vUv + v*((float(i)+.5+j)/14.-.5), 0.); o = c/14.; }`,
      { tC: { value: null }, tDepth: { value: null }, uReproj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uAmt: { value: 1 } });
    this.pBright = pass(/* glsl */`uniform sampler2D tC; uniform vec2 uPx; uniform float uT;
      vec3 s(vec2 q){ vec3 c = min(textureLod(tC,q,0.).rgb, vec3(24.)); float l = max(c.r,max(c.g,c.b)); return c*smoothstep(uT*.6, uT*1.7, l)/(1.+l*.12); }
      void main(){ vec3 c = s(vUv)*.25; for(int i=0;i<4;i++){ vec2 k = vec2(i&1,i>>1)*2.-1.; c += s(vUv+k*uPx)*.1875; } o = vec4(c,1.); }`, { tC: { value: null }, uPx: { value: new THREE.Vector2() }, uT: { value: 1 } });
    this.pDown = pass(/* glsl */`uniform sampler2D tC; uniform vec2 uPx;
      void main(){ vec3 c = texture(tC,vUv).rgb*.125; vec2 p = uPx;
        c += (texture(tC,vUv+p*vec2(-1,-1)).rgb+texture(tC,vUv+p*vec2(1,-1)).rgb+texture(tC,vUv+p*vec2(-1,1)).rgb+texture(tC,vUv+p*vec2(1,1)).rgb)*.125;
        c += (texture(tC,vUv+p*vec2(-2,0)).rgb+texture(tC,vUv+p*vec2(2,0)).rgb+texture(tC,vUv+p*vec2(0,-2)).rgb+texture(tC,vUv+p*vec2(0,2)).rgb)*.0625;
        c += (texture(tC,vUv+p*vec2(-2,-2)).rgb+texture(tC,vUv+p*vec2(2,-2)).rgb+texture(tC,vUv+p*vec2(-2,2)).rgb+texture(tC,vUv+p*vec2(2,2)).rgb)*.03125; o = vec4(c,1.); }`, { tC: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.pUp = pass(/* glsl */`uniform sampler2D tC, tB; uniform vec2 uPx; uniform float uK;
      void main(){ vec3 c = texture(tC,vUv).rgb*4.; c += (texture(tC,vUv+uPx*vec2(-1,0)).rgb+texture(tC,vUv+uPx*vec2(1,0)).rgb+texture(tC,vUv+uPx*vec2(0,-1)).rgb+texture(tC,vUv+uPx*vec2(0,1)).rgb)*2.;
        c += texture(tC,vUv+uPx*vec2(-1,-1)).rgb+texture(tC,vUv+uPx*vec2(1,-1)).rgb+texture(tC,vUv+uPx*vec2(-1,1)).rgb+texture(tC,vUv+uPx*vec2(1,1)).rgb; o = vec4(texture(tB,vUv).rgb + c/16.*uK, 1.); }`, { tC: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 1 } });
    this.pComp = pass(TONEMAP + /* glsl */`
      uniform sampler2D tC, tBloom, tAO, tDof; uniform vec2 uRes; uniform float uAO, uBloom, uVig, uGrain, uCA, uTime, uExpo, uSat, uDofOn, uLift, uScrA; uniform vec4 uScr; uniform vec3 uAoTint;
      float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      vec3 src(vec2 q){ vec3 c = textureLod(tC,q,0.).rgb; if (uDofOn > .5) { vec2 px = 1.6/uRes; vec4 d = (texture(tDof,q+px*vec2(1.,.4))+texture(tDof,q+px*vec2(-.4,1.))+texture(tDof,q+px*vec2(-1.,-.4))+texture(tDof,q+px*vec2(.4,-1.)))*.25; c = mix(c, d.rgb, d.a); } return c; }
      void main(){ vec2 q = vUv, c2 = q-.5; vec3 c;
        if (uCA > 0.) { vec2 k = c2*dot(c2,c2)*uCA; c = vec3(src(q+k).r, src(q).g, src(q-k).b); } else c = src(q);
        float ao = texture(tAO, q).r; float l = max(c.r,max(c.g,c.b)); c *= mix(vec3(1.), mix(uAoTint, vec3(1.), ao), uAO*(1.-smoothstep(1.2,3.5,l)));
        c += texture(tBloom, q).rgb*uBloom; c *= uExpo;
        vec2 v = c2*vec2(uRes.x/uRes.y,1.); c *= mix(1., smoothstep(1.25,.25,length(v*vec2(.82,1.))), uVig);
        { vec2 k = (q-uScr.xy)/uScr.zw; c *= 1.-uScrA*exp(-dot(k,k)); } c = neutralTM(c); float g = dot(c, vec3(.2126,.7152,.0722)); c = max(mix(vec3(g), c, uSat), 0.);
        c = toSRGB(c); c = c*(1.-uLift)+uLift*vec3(.10,.12,.16);
        float f = floor(uTime*24.); float n = hash12(gl_FragCoord.xy+vec2(f*17.3,f*9.1)) + hash12(gl_FragCoord.xy*1.37+vec2(f*3.7,f*21.9)) - 1.;
        c += n*uGrain*(.6+.4*(1.-g)) + (hash12(gl_FragCoord.xy+3.3)-.5)/255.; o = vec4(c, 1.); }`,
      { tC: { value: null }, tBloom: { value: null }, tAO: { value: null }, tDof: { value: null }, uRes: { value: new THREE.Vector2() }, uAO: { value: 1 }, uBloom: { value: .5 }, uVig: { value: .3 }, uGrain: { value: .02 }, uCA: { value: 0 }, uTime: U.uTime, uExpo: U.uExpo, uSat: { value: 1 }, uDofOn: { value: 0 }, uLift: { value: 0 }, uScrA: { value: 0 }, uScr: { value: new THREE.Vector4(.12, .2, .2, .3) }, uAoTint: { value: new THREE.Vector3(.02, .05, .07) } });
    this.pCopy = pass(`uniform sampler2D tC; void main(){ o = texture(tC, vUv); }`, { tC: { value: null } });
  }

  resize(w, h) { // 像素尺寸
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h) return; this.w = w; this.h = h;
    this.r.setPixelRatio(1); this.r.setSize(w, h, false);
    this._free(); const HF = THREE.HalfFloatType, mk = (a, b, o = {}) => { const t = new THREE.WebGLRenderTarget(a, b, { type: HF, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); this._rts.push(t); return t; };
    const depth = () => { const d = new THREE.DepthTexture(w, h, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter; return d; };
    this.rtScene = mk(w, h, { depthBuffer: true, samples: this.msaa, depthTexture: depth() });
    const hw = w >> 1, hh = h >> 1; this.hw = hw; this.hh = hh;
    this.rtAO = mk(hw, hh, { type: THREE.UnsignedByteType }); this.rtAO2 = mk(hw, hh, { type: THREE.UnsignedByteType });
    this.rtPre = mk(hw, hh); this.rtDof = mk(hw, hh); this.rtMB = mk(w, h); this.rtOut = null;
    this.bl = []; this.bu = []; let bw = hw, bh = hh; for (let i = 0; i < 7; i++) { this.bl.push(mk(bw, bh)); this.bu.push(mk(bw, bh)); bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); }
    U.uRes.value.set(w, h);
  }
  _free() { for (const t of this._rts || []) t.dispose(); this._rts = []; }
  extraRT(w, h, o = {}) { return new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); }

  blit(mat, target) { this.fsMesh.material = mat; this.r.setRenderTarget(target || null); if (!target) this.r.setViewport(0, 0, this.w, this.h); this.r.render(this.fsScene, this.fsCam); }

  /** 聚光方向的正交阴影图；调用方给出中心与半径 */
  shadow(scene, center, radius, size = 4096, soft = 0.012) {
    if (!this.shadowRT || this.shadowRT.width !== size) { this.shadowRT?.dispose(); const d = new THREE.DepthTexture(size, size, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter; this.shadowRT = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.shCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.shCam.layers.set(1); }
    const c = this.shCam, L = U.uKeyDir.value; c.left = c.bottom = -radius; c.right = c.top = radius; c.near = 0; c.far = radius * 6; c.position.copy(center).addScaledVector(L, radius * 3); c.up.set(0, 0, -1); c.lookAt(center); c.updateProjectionMatrix(); c.updateMatrixWorld();
    const swaps = []; scene.traverseVisible(o => { if (o.userData.depthMat) { swaps.push([o, o.material]); o.material = o.userData.depthMat; } });
    this.r.setRenderTarget(this.shadowRT); this.r.clear(); U.uShPar.value.w = 0; this.r.render(scene, c); for (const [o, m] of swaps) o.material = m;
    U.uShMap.value = this.shadowRT.depthTexture; U.uShMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uShPar.value.set(6.0, soft, radius / size * 2.0, 1);
  }

  /** 场景 → HDR 目标 */
  begin(cam, clear) {
    this.r.info.reset(); U.uPxScale.value = this.h * 0.5 * cam.projectionMatrix.elements[5];
    this.r.setRenderTarget(this.rtScene); this.r.setClearColor(clear ?? 0x000000, 1); this.r.clear(true, true, false);
  }
  draw(scene, cam) { this.r.setRenderTarget(this.rtScene); this.r.render(scene, cam); }

  /** 后期；target 为空则直接上屏 */
  post(cam, target = null) {
    const fx = this.fx, { hw, hh, w, h } = this, P = cam.projectionMatrix, PI = cam.projectionMatrixInverse; const sc = h / 1080;
    const setD = m => { m.uniforms.tDepth.value = this.rtScene.depthTexture; m.uniforms.uPInv.value.copy(PI); m.uniforms.uP.value.copy(P); };
    if (fx.ao > 0.01) {
      setD(this.pAO); this.pAO.uniforms.uRes.value.set(hw, hh); this.pAO.uniforms.uR.value = fx.aoR; this.pAO.uniforms.uK.value = hh * .5 * P.elements[5]; this.blit(this.pAO, this.rtAO);
      setD(this.pAOBlur); this.pAOBlur.uniforms.tAO.value = this.rtAO.texture; this.pAOBlur.uniforms.uDir.value.set(1 / hw, 0); this.blit(this.pAOBlur, this.rtAO2);
      this.pAOBlur.uniforms.tAO.value = this.rtAO2.texture; this.pAOBlur.uniforms.uDir.value.set(0, 1 / hh); this.blit(this.pAOBlur, this.rtAO);
    }
    let src = this.rtScene.texture; const dofOn = fx.dof > .2;
    if (fx.mb > .001) { const u = this.pMB.uniforms; u.tC.value = src; u.tDepth.value = this.rtScene.depthTexture; u.uRes.value.set(w, h); u.uAmt.value = fx.mb; u.uReproj.value.copy(cam.projectionMatrixInverse).premultiply(cam.matrixWorld).premultiply(this.prevVP); this.blit(this.pMB, this.rtMB); src = this.rtMB.texture; }
    if (dofOn) {
      const mx = 15 * sc; setD(this.pPre); const u = this.pPre.uniforms; u.tC.value = src; u.uFocus.value = fx.focus; u.uDof.value = fx.dof * sc * .5; u.uMax.value = mx; u.uRes.value.set(w, h); this.blit(this.pPre, this.rtPre);
      this.pDof.uniforms.tC.value = this.rtPre.texture; this.pDof.uniforms.uRes.value.set(hw, hh); this.pDof.uniforms.uMax.value = mx; this.blit(this.pDof, this.rtDof);
    }
    const b = this.pBright.uniforms; b.tC.value = dofOn ? this.rtDof.texture : src; b.uPx.value.set(1 / w, 1 / h); b.uT.value = fx.bloomT; this.blit(this.pBright, this.bl[0]);
    const N = this.bl.length; for (let i = 1; i < N; i++) { this.pDown.uniforms.tC.value = this.bl[i - 1].texture; this.pDown.uniforms.uPx.value.set(1 / this.bl[i - 1].width, 1 / this.bl[i - 1].height); this.blit(this.pDown, this.bl[i]); }
    let up = this.bl[N - 1]; for (let i = N - 2; i >= 0; i--) { const u = this.pUp.uniforms; u.tC.value = up.texture; u.tB.value = this.bl[i].texture; u.uPx.value.set(1 / up.width, 1 / up.height); u.uK.value = .92; this.blit(this.pUp, this.bu[i]); up = this.bu[i]; }
    const c = this.pComp.uniforms; c.tC.value = src; c.tBloom.value = up.texture; c.tAO.value = fx.ao > .01 ? this.rtAO.texture : this.white; c.tDof.value = dofOn ? this.rtDof.texture : this.black; c.uDofOn.value = dofOn ? 1 : 0;
    c.uRes.value.set(w, h); c.uAO.value = fx.ao; c.uBloom.value = fx.bloom / N * 2.2; c.uVig.value = fx.vig; c.uGrain.value = fx.grain; c.uCA.value = fx.ca; c.uSat.value = fx.sat; c.uLift.value = fx.lift; c.uScrA.value = fx.scrim; c.uScr.value.set(...fx.scr);
    this.blit(this.pComp, target);
    this.prevVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
}
