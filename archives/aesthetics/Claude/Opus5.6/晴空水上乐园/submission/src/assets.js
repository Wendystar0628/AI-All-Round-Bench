// 读取生成器产出的二进制资源（gzip 压缩，浏览器端解压）
import * as THREE from '../vendor/three/three.module.js';
import { MATS, hex2rgb } from '../shared/palette.js';
const BASE = new URL('../assets/', import.meta.url);
export async function gz(name) { const r = await fetch(new URL(name, BASE)); if (!r.ok) throw new Error(name + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }
export const json = async name => (await fetch(new URL(name, BASE))).json();
export const lin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
export const linHex = h => new THREE.Vector3(...hex2rgb(h).map(lin));
export function tex3D(data, nx, ny, nz, format, linear = true) { const t = new THREE.Data3DTexture(data, nx, ny, nz); t.format = format; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; }
export function tex2D(data, w, h, format, { type = THREE.UnsignedByteType, linear = true, repeat = false, mip = false } = {}) { const t = new THREE.DataTexture(data, w, h, format, type); t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : t.magFilter; t.generateMipmaps = mip; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; }
export function paletteTexture() { // 每种材质 2 个纹素：线性色+类型，明暗差/高光
  const d = new Float32Array(256 * 2 * 4); for (const m of MATS) { const c = hex2rgb(m.color).map(lin); d.set([...c, m.t], m.id * 4); d.set([m.jitter, m.spec, 0, 0], (256 + m.id) * 4); } return tex2D(d, 256, 2, THREE.RGBAFormat, { type: THREE.FloatType, linear: false });
}
