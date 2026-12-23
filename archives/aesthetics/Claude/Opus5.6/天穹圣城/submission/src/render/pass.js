// 全屏通道与渲染目标的小工具
import * as THREE from 'three';

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
const mesh = new THREE.Mesh(tri), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
mesh.frustumCulled = false; scene.add(mesh); scene.matrixAutoUpdate = false;

export const VS = `precision highp float; in vec3 position; out vec2 vUV; void main(){ vUV = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;
export const HEAD = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray; precision highp sampler2DShadow; precision highp sampler2DArrayShadow;\n`;

export class Pass {
  constructor(frag, uniforms = {}, o = {}) {
    this.u = uniforms;
    this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: HEAD + frag, uniforms, depthTest: false, depthWrite: false, blending: o.blending ?? THREE.NoBlending, defines: o.defines || {}, name: o.name || 'pass' });
    if (o.blendSrc) { this.mat.blending = THREE.CustomBlending; this.mat.blendSrc = o.blendSrc; this.mat.blendDst = o.blendDst; this.mat.blendEquation = THREE.AddEquation; this.mat.blendSrcAlpha = o.blendSrcA ?? o.blendSrc; this.mat.blendDstAlpha = o.blendDstA ?? o.blendDst; this.mat.transparent = true; }
  }
  render(r, target = null, layer = 0) { mesh.material = this.mat; r.setRenderTarget(target, layer); r.render(scene, cam); }
  compile(r) { mesh.material = this.mat; r.compile(scene, cam); }
}
/** 供 compileAsync 使用：把若干材质挂到一个临时场景 */
export function materialScene(mats) { const s = new THREE.Scene(); for (const m of mats) { const k = new THREE.Mesh(tri, m); k.frustumCulled = false; s.add(k); } return { scene: s, cam }; }

export function rt(w, h, o = {}) {
  const t = new THREE.WebGLRenderTarget(w, h, { type: o.type ?? THREE.HalfFloatType, format: o.format ?? THREE.RGBAFormat, minFilter: o.filter ?? THREE.LinearFilter, magFilter: o.filter ?? THREE.LinearFilter, wrapS: o.wrap ?? THREE.ClampToEdgeWrapping, wrapT: o.wrap ?? THREE.ClampToEdgeWrapping, depthBuffer: !!o.depth, stencilBuffer: false, count: o.count ?? 1, generateMipmaps: false, internalFormat: o.internalFormat ?? null });
  if (o.depthTexture) { t.depthBuffer = true; t.depthTexture = o.depthTexture; }
  return t;
}
/** 带多个层附件的 3D / 数组渲染目标 */
export function layered(kind, w, h, d, o = {}) {
  const C = kind === '3d' ? THREE.WebGL3DRenderTarget : THREE.WebGLArrayRenderTarget, n = o.count ?? 1;
  const t = new C(w, h, d, { count: n, depthBuffer: !!o.depth, stencilBuffer: false });
  for (let i = 0; i < n; i++) {
    const x = i ? t.textures[0].clone() : t.textures[0]; x.isRenderTargetTexture = true; x.renderTarget = t;
    x.type = o.type ?? THREE.HalfFloatType; x.format = o.format ?? THREE.RGBAFormat; x.minFilter = o.min ?? THREE.LinearFilter; x.magFilter = o.mag ?? THREE.LinearFilter;
    x.wrapS = x.wrapT = x.wrapR = o.wrap ?? THREE.ClampToEdgeWrapping; x.generateMipmaps = false; x.anisotropy = o.aniso ?? 1; x.internalFormat = o.internalFormat ?? null; x.colorSpace = THREE.NoColorSpace;
    t.textures[i] = x;
  }
  return t;
}
/** 手动生成 mip（避免每渲染一层就触发一次） */
export function mipmap(r, tex, target) {
  const gl = r.getContext(), p = r.properties.get(tex); r.state.bindTexture(target, p.__webglTexture); gl.generateMipmap(target); r.state.unbindTexture();
}
