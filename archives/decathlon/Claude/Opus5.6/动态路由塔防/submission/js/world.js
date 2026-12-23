// 三张地图的地形、设施与远景
import * as THREE from 'three';
import { Builder, uberMaterial, shared, lathe } from './geo.js';
import { mulberry } from './sim.js';
const PI = Math.PI, S = Math.sin, C = Math.cos;
export const ROUTE_COLORS = { A: '#ffbf47', B: '#4fb2ff', C: '#c792ff' };
export const PLAT_Y = 0.42, NODE_Y = 0.07;

export const THEMES = {
  intranet: {
    env: { top: '#3d5b9c', mid: '#8d86ad', low: '#1a1c36', key: '#ffe3bd', fill: '#7fb0ff', rim: '#ffc7a1' }, envI: 0.62,
    sky: ['#141c44', '#44558f', '#f0b098'], fog: '#3f4f88', fogD: 0.0125, sun: '#ffe0b8', sunI: 3.1, sunP: [-9, 17, 9], hemi: ['#a9c0ff', '#2a2244', 0.62],
    link: '#5d6f98', linkTop: '#7e90b8', curb: '#aebbd6', strip: '#8fb6ff', plat: '#97a4c8', platTop: '#2e3860', platSide: '#4d5a86', platGlow: '#8fe0ff', deck: '#46527a', layer: ['#5f8dff', '#9a84f0', '#e0a090'], city: ['#4b5c93', '#ffe6bd'], look: { exposure: 1.02, tint: '#fff6ee', lift: '#04061a', sat: 1.1, bloom: 0.36, vig: 0.3 },
  },
  backbone: {
    env: { top: '#7ec8d2', mid: '#cfe6df', low: '#164049', key: '#ffffff', fill: '#8ff0e6', rim: '#d8fff2' }, envI: 0.52,
    sky: ['#062430', '#17525e', '#cfe8cf'], fog: '#175663', fogD: 0.0135, sun: '#fff1d6', sunI: 2.75, sunP: [10, 18, 6], hemi: ['#c9fff5', '#12444c', 0.5],
    link: '#46626e', linkTop: '#6a8a93', curb: '#dcebe6', strip: '#8ff5e4', plat: '#9cc0bf', platTop: '#173842', platSide: '#3c6670', platGlow: '#a6fff0', deck: '#2a4c5a', layer: ['#3fd8d0', '#69b8ff', '#d8ffcf'], city: ['#2a7180', '#e4fff6'], look: { exposure: 0.96, tint: '#f4fffb', lift: '#01140f', sat: 1.08, bloom: 0.32, vig: 0.26 },
  },
  airgap: {
    env: { top: '#56635f', mid: '#a39478', low: '#171a19', key: '#ffe0b4', fill: '#8fbab4', rim: '#ffb878' }, envI: 0.62,
    sky: ['#1a1815', '#4a443b', '#d09a5a'], fog: '#46413a', fogD: 0.0145, sun: '#ffd9a6', sunI: 3.0, sunP: [8, 16, 10], hemi: ['#d8d2b8', '#1a2624', 0.6],
    link: '#5e6869', linkTop: '#848e8b', curb: '#c9c6b2', strip: '#ffcf70', plat: '#a89c80', platTop: '#2b2c2a', platSide: '#5a564a', platGlow: '#ffd98a', deck: '#4d4a44', layer: ['#e0a04c', '#6fb3a4', '#c9a05a'], city: ['#6b6458', '#ffd48a'], look: { exposure: 1.02, tint: '#fffaf0', lift: '#040503', sat: 1.08, bloom: 0.36, vig: 0.34 },
  },
};

const additive = o => ({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
const VS = 'varying vec2 vUv;varying vec3 vW;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
const NOISE = 'float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}float fb(vec2 p){return n2(p)*.5+n2(p*2.1)*.27+n2(p*4.3)*.15+n2(p*8.7)*.08;}';

function textPlane(text, h, color, o = 0.8, ink = false, font = '"阿里妈妈数黑体","HarmonyOS Sans SC","Microsoft YaHei"') {
  const c = document.createElement('canvas'), x = c.getContext('2d'); x.font = `700 96px ${font}`; const w = Math.ceil(x.measureText(text).width) + 40; c.width = w; c.height = 132; x.font = `700 96px ${font}`; x.textBaseline = 'middle'; if (ink) { x.strokeStyle = 'rgba(4,14,20,.85)'; x.lineWidth = 16; x.lineJoin = 'round'; x.strokeText(text, 20, 70); } x.fillStyle = '#fff'; x.fillText(text, 20, 70);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(h * w / 132, h), new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(color), opacity: o, ...(ink ? { transparent: true, depthWrite: false, toneMapped: false } : additive()), fog: false })); m.rotation.x = -PI / 2; return m;
}

// ---------- 障碍设施 ----------
const PROPS = {
  intranet: {
    d(b, R) { b.mat('#7c86a6', 0.2, 0.6).box(0.92, 0.03, 0.92, 0, 0.015, 0, 0.01); for (const z of [-0.23, 0.23]) { b.mat('#d9c7a8', 0.05, 0.55).box(0.78, 0.035, 0.3, 0, 0.2, z, 0.012); b.mat('#5a6488', 0.4, 0.5).box(0.03, 0.2, 0.26, -0.35, 0.1, z, 0.006).box(0.03, 0.2, 0.26, 0.35, 0.1, z, 0.006); for (const x of [-0.2, 0.18]) { b.mat('#222b45', 0.5, 0.4).box(0.24, 0.16, 0.02, x, 0.32, z - 0.05, 0.006).box(0.04, 0.05, 0.03, x, 0.23, z - 0.05, 0.004); b.mat(R() < 0.5 ? '#ffd9a0' : '#9fd0ff', 0, 0.5, 0.9 + R() * 0.5, R() < 0.3 ? R() : 0).box(0.2, 0.12, 0.006, x, 0.323, z - 0.037, 0.002); b.mat('#e8e2d6', 0.1, 0.6).box(0.17, 0.012, 0.06, x, 0.224, z + 0.06, 0.003); } b.mat('#3f8f86', 0.1, 0.7).cyl(0.06, 0.07, 0.05, 0.05 * (z > 0 ? 1 : -1), 0.12, z + 0.2, 12); } b.mat('#8b95b5', 0.2, 0.6).box(0.84, 0.28, 0.025, 0, 0.17, 0.005, 0.008); if (R() < 0.5) { b.mat('#4d8a5c', 0, 0.8).ico(0.08, 0.4, 0.3, 0.38, 1).mat('#c9b48e', 0, 0.7).cyl(0.05, 0.04, 0.1, 0.4, 0.2, 0.38, 10); } },
    s(b, R) { for (let i = 0; i < 3; i++) { const x = -0.3 + i * 0.3, h = 0.72 + R() * 0.1; b.mat('#3a4568', 0.6, 0.4).box(0.27, h, 0.74, x, h / 2, 0, 0.018); b.mat('#1a2138', 0.5, 0.5).box(0.225, h * 0.88, 0.76, x, h / 2, 0, 0.006); for (let k = 0; k < 8; k++) { b.mat('#50608c', 0.6, 0.35).box(0.2, 0.05, 0.775, x, 0.1 + k * 0.077, 0, 0.005); if (R() < 0.75) b.mat(['#7fd8ff', '#8cffb8', '#ffd07a'][R() * 3 | 0], 0, 0.4, 2.2, 0.05 + R() * 0.9).box(0.035, 0.014, 0.785, x - 0.06 + R() * 0.03, 0.1 + k * 0.077, 0, 0.002).box(0.018, 0.014, 0.785, x + 0.06, 0.1 + k * 0.077, 0, 0.002); } b.mat('#aebbd6', 0.7, 0.35).box(0.2, 0.03, 0.5, x, h + 0.015, 0, 0.008); } b.mat('#c98e4a', 0.8, 0.35).tube([[-0.3, 0.8, -0.2], [-0.1, 0.9, -0.24], [0.15, 0.88, -0.2], [0.3, 0.8, -0.22]], 0.018, 16, 6); },
    z(b, R) { b.mat('#46527a', 0.5, 0.45).box(0.86, 0.36, 0.5, 0, 0.18, 0, 0.03); b.mat('#f0ece2', 0.1, 0.45).box(0.8, 0.05, 0.54, 0, 0.38, 0, 0.015); for (let i = 0; i < 6; i++) b.mat('#1a2138', 0.3, 0.5).box(0.09, 0.07, 0.52, -0.32 + i * 0.128, 0.15, 0, 0.008).mat('#8cffb8', 0, 0.4, 2, 0.1 + R()).box(0.02, 0.012, 0.525, -0.34 + i * 0.128, 0.215, 0, 0.002).mat('#ffbf66', 0, 0.4, 2, 0.1 + R()).box(0.02, 0.012, 0.525, -0.3 + i * 0.128, 0.215, 0, 0.002); b.mat('#aebbd6', 0.8, 0.3).cyl(0.02, 0.02, 0.3, -0.28, 0.52, 0, 8).cyl(0.02, 0.02, 0.3, 0.28, 0.52, 0, 8); b.mat('#7fb4ff', 0, 0.4, 1.6, -0.2).ring(0.12, 0.1, 0.02, 0, 0.42, 0, 24); },
    t(b, R) { b.mat('#d6dbe6', 0.35, 0.4).cyl(0.36, 0.38, 0.66, 0, 0.33, 0, 28); for (let i = 0; i < 5; i++) b.mat('#5d6f98', 0.6, 0.4).ring(0.39, 0.34, 0.035, 0, 0.08 + i * 0.13, 0, 28); for (let i = 0; i < 8; i++) { const a = i * PI / 4; b.push(0, 0, 0, a); b.mat('#8fc0ff', 0, 0.4, 1.5, -0.1 - R()).box(0.05, 0.42, 0.02, 0, 0.33, 0.372, 0.004); b.pop(); } b.mat('#aebbd6', 0.6, 0.35).cyl(0.2, 0.3, 0.1, 0, 0.71, 0, 24); b.mat('#ffd07a', 0, 0.4, 2, -0.4).cyl(0.06, 0.06, 0.02, 0, 0.77, 0, 16); },
    c(b, R) { b.mat('#c9b48e', 0.1, 0.7).box(0.7, 0.55, 0.36, -0.06, 0.275, -0.22, 0.02); b.mat('#8d7a58', 0.2, 0.6).box(0.66, 0.05, 0.38, -0.06, 0.1, -0.22, 0.008); for (const x of [-0.22, 0.1]) { b.mat('#e8dcc0', 0.3, 0.5).cyl(0.11, 0.11, 0.03, x, 0.38, -0.03, 20, PI / 2); b.mat('#4a3d2a', 0.3, 0.5).cyl(0.06, 0.06, 0.036, x, 0.38, -0.03, 16, PI / 2); } b.mat('#c9b48e', 0.1, 0.7).box(0.3, 0.26, 0.28, 0.18, 0.16, 0.26, 0.03); b.mat('#ffb84d', 0, 0.5, 1.5, 0.37).box(0.22, 0.16, 0.012, 0.18, 0.18, 0.402, 0.01); b.mat('#b7a27a', 0.1, 0.7).box(0.3, 0.05, 0.14, -0.22, 0.05, 0.3, 0.01); b.mat('#d06a4a', 0, 0.5, 1.2, 0.8).box(0.03, 0.03, 0.02, 0.26, 0.48, -0.035, 0.004); },
    k(b) { for (const x of [-0.24, 0.24]) { b.mat('#8f97aa', 0.6, 0.4).box(0.42, 0.34, 0.8, x, 0.17, 0, 0.02); for (const z of [-0.2, 0.2]) { b.mat('#3a4568', 0.6, 0.4).ring(0.17, 0.14, 0.04, x, 0.36, z, 24); b.mat('#d6dbe6', 0.6, 0.35); for (let i = 0; i < 5; i++) b.box(0.05, 0.01, 0.13, x + S(i * 1.257) * 0.07, 0.355, z + C(i * 1.257) * 0.07, 0.002, 0.25, i * 1.257); } } },
  },
  backbone: {
    s(b, R) { const cc = ['#8fb0b0', '#d29c42', '#4c9a98'][R() * 3 | 0]; b.mat(cc, 0.15, 0.5).box(0.86, 0.36, 0.38, 0, 0.2, -0.22, 0.02).box(0.86, 0.36, 0.38, 0, 0.2, 0.22, 0.02); b.mat('#2f5663', 0.4, 0.5); for (let i = 0; i < 9; i++) b.box(0.025, 0.3, 0.86, -0.36 + i * 0.09, 0.2, 0, 0.004); for (let i = 0; i < 4; i++) b.mat('#9dffe9', 0, 0.4, 2, R()).box(0.05, 0.02, 0.86, -0.3 + i * 0.2, 0.33, 0, 0.002); if (R() < 0.7) b.mat('#cfe0de', 0.5, 0.35).cyl(0.12, 0.13, 0.14, -0.2, 0.45, 0.2, 18).cyl(0.12, 0.13, 0.14, 0.2, 0.45, -0.2, 18); },
    d(b, R) { b.mat('#7fa3a8', 0.25, 0.45).box(0.96, 0.46, 0.96, 0, 0.23, 0, 0.025); b.mat('#2f5663', 0.5, 0.4).box(0.975, 0.1, 0.975, 0, 0.12, 0, 0.01); for (let i = 0; i < 5; i++) for (const k of [0, PI / 2]) { b.push(0, 0, 0, k); b.mat('#aef5ff', 0, 0.4, 1.0 + R() * 0.8, R() < 0.3 ? R() : 0).box(0.1, 0.12, 0.985, -0.36 + i * 0.18, 0.32, 0, 0.004); b.pop(); } b.mat('#9fb9ba', 0.5, 0.4).cyl(0.17, 0.2, 0.2, -0.2, 0.55, -0.2, 20).cyl(0.17, 0.2, 0.2, 0.24, 0.55, 0.16, 20); b.mat('#1d3b44', 0.5, 0.5).cyl(0.13, 0.13, 0.01, -0.2, 0.655, -0.2, 20).cyl(0.13, 0.13, 0.01, 0.24, 0.655, 0.16, 20); b.mat('#5fb3b0', 0.5, 0.4).box(0.3, 0.1, 0.24, -0.2, 0.5, 0.24, 0.015); },
    a(b) { b.mat('#5f8c96', 0.5, 0.45).cyl(0.2, 0.28, 0.2, 0, 0.1, 0, 8, 0, 0, 0, 0.02, { flat: true }); b.mat('#bfdcdc', 0.7, 0.35).cyl(0.05, 0.07, 0.24, 0, 0.3, 0, 12); b.mat('#fbf6e9', 0.15, 0.4).add(lathe([[0, 0], [0.2, 0.03], [0.36, 0.11], [0.46, 0.22], [0.44, 0.235], [0.34, 0.135], [0.18, 0.055], [0, 0.03]], 32), 0, 0.4, 0, -0.75, 0.5); b.mat('#8ff5e4', 0, 0.4, 2.4, -0.2).ico(0.03, -0.12, 0.72, -0.24, 1); b.mat('#bfdcdc', 0.7, 0.35).cyl(0.008, 0.008, 0.36, -0.06, 0.57, -0.12, 6, -0.72, 0.5); },
  },
  airgap: {
    t(b, R) { b.mat('#b9ab8c', 0.45, 0.45).cyl(0.4, 0.4, 0.6, 0, 0.34, 0, 30); b.mat('#8b5a34', 0.6, 0.5).ring(0.415, 0.38, 0.04, 0, 0.12, 0, 30).ring(0.415, 0.38, 0.04, 0, 0.56, 0, 30); b.mat('#d8cba8', 0.4, 0.45).add(lathe([[0.4, 0], [0.33, 0.07], [0.18, 0.11], [0, 0.12]], 30), 0, 0.63, 0); b.mat('#f0c040', 0.1, 0.5).ring(0.408, 0.39, 0.07, 0, 0.34, 0, 30); b.mat('#4d4a44', 0.7, 0.4).tube([[0.0, 0.74, 0], [0.12, 0.84, 0.1], [0.36, 0.7, 0.3], [0.42, 0.2, 0.36], [0.44, 0, 0.44]], 0.03, 20, 8); b.mat('#ff9a3c', 0, 0.4, 2.2, R()).ico(0.03, 0, 0.78, 0, 0); for (let i = 0; i < 6; i++) b.mat('#6a665f', 0.7, 0.4).box(0.1, 0.012, 0.03, -0.3, 0.12 + i * 0.09, 0.3, 0.002, 0, -0.75); },
    p(b, R) { const cs = ['#5f8f86', '#b9743c', '#c9bfa8']; for (let i = 0; i < 3; i++) { b.mat(cs[i], 0.55, 0.4).cyl(0.07, 0.07, 0.94, 0, 0.14 + i * 0.16, -0.28 + i * 0.28, 16, 0, 0, PI / 2); b.mat('#4d4a44', 0.7, 0.4); for (const x of [-0.38, 0.02, 0.36]) b.cyl(0.095, 0.095, 0.05, x, 0.14 + i * 0.16, -0.28 + i * 0.28, 16, 0, 0, PI / 2); } b.mat('#d0402c', 0.3, 0.45).tor(0.1, 0.016, 0.16, 0.36, 0.0, PI / 2, 0, 0, PI * 2, 6, 18); b.mat('#4d4a44', 0.7, 0.4).box(0.05, 0.3, 0.7, -0.2, 0.15, 0, 0.01).box(0.05, 0.42, 0.05, 0.2, 0.2, 0.28, 0.01); },
    b(b, R) { b.mat('#8b867b', 0.6, 0.42).cyl(0.3, 0.3, 0.9, 0, 0.34, 0, 28, 0, 0, PI / 2); b.mat('#6b4a30', 0.6, 0.5); for (const x of [-0.32, 0, 0.32]) b.cyl(0.32, 0.32, 0.05, x, 0.34, 0, 28, 0, 0, PI / 2); b.mat('#4d4a44', 0.6, 0.45).box(0.8, 0.12, 0.5, 0, 0.06, 0, 0.02); b.mat('#ff8a34', 0, 0.4, 2.2, -0.2).box(0.3, 0.05, 0.02, 0, 0.3, 0.3, 0.005).box(0.3, 0.05, 0.02, 0, 0.38, 0.296, 0.005); b.mat('#c9bfa8', 0.5, 0.4).cyl(0.07, 0.08, 0.3, 0.2, 0.74, 0, 14).cyl(0.05, 0.06, 0.22, -0.2, 0.7, 0, 14); },
    l(b, R) { for (const x of [-0.24, 0.24]) { b.mat('#7d8a80', 0.4, 0.5).box(0.44, 0.72, 0.42, x, 0.36, -0.1, 0.02); b.mat('#5b665f', 0.4, 0.5).box(0.38, 0.62, 0.43, x, 0.36, -0.1, 0.01); b.mat('#a8e8d0', 0, 0.5, 1.4, R() < 0.4 ? R() : 0).box(0.22, 0.1, 0.44, x, 0.54, -0.1, 0.004); for (let i = 0; i < 6; i++) b.mat(['#ff6a3c', '#ffd070', '#8cffb8'][R() * 3 | 0], 0, 0.4, 2, R()).cyl(0.014, 0.014, 0.44, x - 0.13 + (i % 3) * 0.13, 0.34 - (i / 3 | 0) * 0.09, -0.1, 8, PI / 2); } b.mat('#f0c040', 0.1, 0.5).box(0.9, 0.02, 0.08, 0, 0.01, 0.3, 0.003); },
    v(b) { b.mat('#6f8b86', 0.55, 0.4).cyl(0.13, 0.13, 0.94, 0, 0.22, 0, 20, 0, 0, PI / 2); b.mat('#4d4a44', 0.7, 0.4); for (const x of [-0.4, -0.12, 0.12, 0.4]) b.cyl(0.17, 0.17, 0.04, x, 0.22, 0, 20, 0, 0, PI / 2); b.cyl(0.05, 0.06, 0.3, 0, 0.44, 0, 14); b.mat('#d0402c', 0.3, 0.45).tor(0.17, 0.022, 0, 0.62, 0, PI / 2, 0, 0, PI * 2, 7, 22).box(0.32, 0.016, 0.03, 0, 0.62, 0, 0.003).box(0.03, 0.016, 0.32, 0, 0.62, 0, 0.003); },
  },
};

export class World {
  constructor(g, theme) {
    this.g = g; this.t = THEMES[theme]; this.themeId = theme; this.group = new THREE.Group(); this.R = mulberry(g.def.index * 999 + 5); this.anim = []; this.disp = [];
    this.cx = (g.w - 1) / 2; this.cz = (g.h - 1) / 2;
    this.mat = uberMaterial({ scale: 1, bump: 0.02 }); this.matP = uberMaterial({ scale: 0.8, bump: 0.018 });
    this.buildTerrain(); this.buildGates(); this.buildSky(); this.buildLayers(); this.buildFar(); this.buildLabels();
    if (theme === 'backbone') this.buildRiver(); if (theme === 'airgap') this.buildShaft();
    this.group.traverse(o => { if (o.isMesh && !o.userData.dyn) { o.updateMatrixWorld(true); o.matrixAutoUpdate = false; } });
  }
  add(m, cast = false, recv = false) { m.castShadow = cast; m.receiveShadow = recv; this.group.add(m); return m; }
  cell(x, y) { return x < 0 || y < 0 || x >= this.g.w || y >= this.g.h ? null : this.g.cells[y * this.g.w + x]; }

  buildTerrain() {
    const { g, t, R } = this, L = new Builder(), P = new Builder(), O = new Builder();
    const D4 = [[0, 1, 0], [1, 0, PI / 2], [0, -1, PI], [-1, 0, -PI / 2]], tunnel = [];
    for (const c of g.cells) {
      if (c.pass) {
        const over = this.themeId === 'backbone' && this.isRiver(c.x - 1, c.y) && this.isRiver(c.x + 1, c.y); L.push(c.x, 0, c.y);
        const open = D4.map(([dx, dy]) => { const n = this.cell(c.x + dx, c.y + dy); return n && n.pass; });
        if (c.legacy) {
          const horiz = open[1] || open[3]; L.mat('#4a3423', 0.5, 0.6).box(horiz ? 1 : 0.62, 0.1, horiz ? 0.62 : 1, 0, -0.15, 0, 0.02);
          for (let k = 0; k < 4; k++) { const o = -0.375 + k * 0.25, dy = (R() - 0.5) * 0.012, r = (R() - 0.5) * 0.03; L.mat(['#a8703c', '#94612f', '#b98148'][R() * 3 | 0], 0.55, 0.5); horiz ? L.box(0.2, 0.09, 0.94, o, -0.045 + dy, 0, 0.018, 0, r) : L.box(0.94, 0.09, 0.2, 0, -0.045 + dy, o, 0.018, 0, r); L.mat('#e0b070', 0.8, 0.35); for (const s of [-0.38, 0.38]) horiz ? L.hex(0.022, 0.014, o, 0.004, s) : L.hex(0.022, 0.014, s, 0.004, o); }
          for (let s = 0; s < 4; s++) if (!open[s]) { L.push(0, 0, 0, D4[s][2]); L.mat('#6b4a2c', 0.6, 0.5).box(1, 0.05, 0.05, 0, 0.012, 0.47, 0.01); L.mat('#ffb45a', 0, 0.5, 1.2, R() < 0.35 ? R() : -0.2).box(0.12, 0.02, 0.02, -0.25, 0.042, 0.47, 0.004).box(0.12, 0.02, 0.02, 0.25, 0.042, 0.47, 0.004); L.mat('#3a2a1e', 0.2, 0.7).tube([[-0.5, 0.0, 0.52], [-0.2, -0.05, 0.54], [0.2, -0.02, 0.54], [0.5, 0.0, 0.52]], 0.022, 10, 5); L.pop(); }
          if (R() < 0.6) L.mat('#5a4030', 0.6, 0.5).cyl(0.03, 0.02, 0.6 + R(), (R() - 0.5) * 0.4, -0.6, (R() - 0.5) * 0.4, 7);
        } else {
          L.mat(t.link, 0.45, 0.5).box(1.0, 0.2, 1.0, 0, -0.11, 0, 0.012); L.mat(t.linkTop, 0.3, 0.48).box(0.8, 0.02, 0.8, 0, -0.004, 0, 0.008);
          const n = open.filter(Boolean).length, str = n === 2 && ((open[0] && open[2]) || (open[1] && open[3]));
          if (str && c.t === '#') { L.push(0, 0, 0, open[1] ? PI / 2 : 0); L.mat(t.link, 0.5, 0.45); for (const x of [-0.27, 0.27]) L.box(0.02, 0.012, 1.0, x, 0.004, 0, 0.003); L.mat(t.curb, 0.6, 0.4); for (const z of [-0.36, 0.36]) L.box(0.12, 0.012, 0.03, 0, 0.007, z, 0.003); if (R() < 0.3) { L.mat('#22304d', 0.5, 0.5).box(0.16, 0.012, 0.22, 0, 0.007, 0, 0.004); L.mat(t.curb, 0.6, 0.4); for (let q = 0; q < 4; q++) L.box(0.13, 0.008, 0.02, 0, 0.012, -0.07 + q * 0.047, 0.002); } L.pop(); }
          for (let s = 0; s < 4; s++) {
            L.push(0, 0, 0, D4[s][2]);
            if (!open[s]) { L.mat(t.curb, 0.35, 0.42).box(1.0, 0.09, 0.075, 0, 0.012, 0.462, 0.016); L.mat(t.strip, 0, 0.4, 0.85).box(0.94, 0.014, 0.014, 0, 0.022, 0.421, 0.002); L.mat(t.link, 0.6, 0.45).box(0.92, 0.09, 0.05, 0, -0.1, 0.5, 0.012); const r = R(); if (r < 0.35) { L.mat(t.deck, 0.5, 0.5).box(0.2, 0.12, 0.07, 0.2, -0.05, 0.535, 0.012); L.mat(t.strip, 0, 0.4, 2, R()).box(0.03, 0.02, 0.075, 0.15, -0.03, 0.537, 0.002); } else if (r < 0.6) L.mat('#26324c', 0.3, 0.6).tube([[-0.45, -0.08, 0.53], [-0.15, -0.16, 0.55], [0.15, -0.12, 0.55], [0.45, -0.08, 0.53]], 0.024, 12, 6); }
            else if (s < 2) { L.mat(t.curb, 0.6, 0.4).box(0.16, 0.014, 0.09, -0.34, 0.004, 0.5, 0.004).box(0.16, 0.014, 0.09, 0.34, 0.004, 0.5, 0.004); }
            L.pop();
          }
          for (const [sx, sz, a, b_] of [[1, 1, 0, 1], [1, -1, 1, 2], [-1, -1, 2, 3], [-1, 1, 3, 0]]) if (!open[a] && !open[b_]) L.mat(t.curb, 0.4, 0.4).cyl(0.055, 0.06, 0.13, sx * 0.45, 0.03, sz * 0.45, 10); 
          L.mat(t.deck, 0.5, 0.55).box(0.62, 0.12, 0.62, 0, -0.26, 0, 0.03); const r = R(); if (r < 0.22) { L.mat(t.link, 0.5, 0.5).cyl(0.09, 0.03, 0.9 + R() * 1.4, 0, -0.9, 0, 8); L.mat(t.strip, 0, 0.4, 2, -0.3).cyl(0.035, 0.02, 0.05, 0, -1.6, 0, 8); } else if (r < 0.5) L.mat(t.deck, 0.5, 0.5).box(0.3, 0.2 + R() * 0.3, 0.3, (R() - 0.5) * 0.3, -0.45, (R() - 0.5) * 0.3, 0.02);
        }
        if (over) { L.mat(t.curb, 0.5, 0.45).cyl(0.12, 0.2, 1.6, 0, -1.0, 0, 12); L.mat(t.deck, 0.5, 0.5).cyl(0.28, 0.28, 0.1, 0, -0.62, 0, 16); if (!c.legacy) tunnel.push(c); }
        L.pop();
      } else if (c.t === 'P') {
        P.push(c.x, 0, c.y); P.mat(t.platSide, 0.35, 0.5).box(0.92, 0.42, 0.92, 0, 0.17, 0, 0.035); P.mat(t.plat, 0.05, 0.42).box(0.96, 0.07, 0.96, 0, PLAT_Y - 0.035, 0, 0.022);
        P.mat(t.platTop, 0.35, 0.52).box(0.82, 0.014, 0.82, 0, PLAT_Y, 0, 0.004); P.mat(t.platSide, 0.6, 0.4).ring(0.36, 0.3, 0.014, 0, PLAT_Y + 0.008, 0, 40); P.mat(t.platGlow, 0, 0.4, 1.5).ring(0.292, 0.27, 0.012, 0, PLAT_Y + 0.008, 0, 40);
        for (let s = 0; s < 4; s++) { P.push(0, 0, 0, s * PI / 2); P.mat(t.platGlow, 0, 0.4, 1.2).box(0.09, 0.008, 0.014, 0, PLAT_Y + 0.008, 0.375, 0.002); P.mat(t.plat, 0.3, 0.45).box(0.1, 0.01, 0.03, 0.31, PLAT_Y + 0.006, 0.34, 0.003).box(0.03, 0.01, 0.1, 0.345, PLAT_Y + 0.006, 0.305, 0.003); P.pop(); }
        for (const x of [-1, 1]) for (const z of [-1, 1]) { P.mat('#9aa3b0', 0.8, 0.3).hex(0.028, 0.02, x * 0.405, PLAT_Y + 0.008, z * 0.405); P.mat(t.platSide, 0.5, 0.45).box(0.13, 0.36, 0.13, x * 0.42, 0.16, z * 0.42, 0.02); }
        for (let s = 0; s < 4; s++) { P.push(0, 0, 0, s * PI / 2); P.mat('#2c3650', 0.4, 0.5).box(0.52, 0.2, 0.02, 0, 0.19, 0.462, 0.006); P.mat(t.platSide, 0.6, 0.4); for (let k = 0; k < 4; k++) P.box(0.48, 0.016, 0.03, 0, 0.12 + k * 0.045, 0.468, 0.003); P.mat(t.platGlow, 0, 0.4, 1.5).box(0.3, 0.014, 0.012, 0, 0.335, 0.463, 0.002); P.pop(); }
        P.mat(t.deck, 0.5, 0.5).cyl(0.3, 0.12, 0.34, 0, -0.2, 0, 8, 0, PI / 8, 0, 0.02, { flat: true }); P.mat(t.platGlow, 0, 0.4, 2.2, -0.15).cyl(0.09, 0.06, 0.05, 0, -0.38, 0, 12); if (R() < 0.35) P.mat('#7a8296', 0.7, 0.4).cyl(0.02, 0.012, 1 + R() * 1.2, 0.1, -0.9, 0, 6);
        P.pop();
      } else if (c.t === 'x' && c.prop !== 'r' && c.prop !== 'g') {
        O.push(c.x, 0, c.y); O.mat(t.deck, 0.45, 0.55).box(0.98, 0.14, 0.98, 0, -0.07, 0, 0.02); O.mat(t.link, 0.4, 0.5).box(0.9, 0.012, 0.9, 0, 0.002, 0, 0.004); O.mat(t.deck, 0.5, 0.5).box(0.5, 0.18, 0.5, 0, -0.22, 0, 0.03); PROPS[this.themeId][c.prop]?.(O, R); O.pop();
      }
    }
    this.add(new THREE.Mesh(L.build(), this.mat), true, true); this.add(new THREE.Mesh(P.build(), this.matP), true, true); if (!O.empty) this.add(new THREE.Mesh(O.build(), this.mat), true, true);
    if (tunnel.length) this.buildTunnel(tunnel);
  }
  isRiver(x, y) { const c = this.cell(x, y); return c && c.prop === 'r'; }
  buildTunnel(cs) {
    const b = new Builder(), x = cs[0].x, z0 = Math.min(...cs.map(c => c.y)) - 0.5, z1 = Math.max(...cs.map(c => c.y)) + 0.5;
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 8) { b.mat('#e9f6f2', 0.3, 0.35).tor(0.56, 0.028, x, 0.02, z, 0, 0, 0, PI, 8, 22); b.mat('#8ff5e4', 0, 0.4, 1.7).tor(0.535, 0.009, x, 0.02, z, 0, 0, 0, PI, 5, 22); }
    for (const a of [0.0, PI * 0.5, PI]) b.mat('#cfe6e2', 0.4, 0.35).box(0.05, 0.05, z1 - z0, x + C(a) * 0.56, 0.02 + S(a) * 0.56, (z0 + z1) / 2, 0.01); this.add(new THREE.Mesh(b.build(), this.mat), true, true);
    const gl = new THREE.CylinderGeometry(0.55, 0.55, z1 - z0, 28, 1, true, -PI / 2, PI); gl.rotateX(-PI / 2); gl.rotateZ(PI); gl.scale(1, -1, 1); gl.translate(x, 0.02, (z0 + z1) / 2);
    this.add(new THREE.Mesh(gl, new THREE.MeshPhysicalMaterial({ color: '#bff5ee', transparent: true, opacity: 0.13, roughness: 0.08, metalness: 0, side: THREE.DoubleSide, depthWrite: false })));
  }

  // ---------- 入口与出口 ----------
  buildGates() {
    const { g, t } = this, b = new Builder();
    this.portals = [];
    for (const e of g.entries) {
      const dir = e.y === 0 ? 0 : e.x === 0 ? PI / 2 : e.x === g.w - 1 ? -PI / 2 : PI, col = ROUTE_COLORS[e.key]; b.push(e.x, 0, e.y, dir);
      b.mat(t.link, 0.4, 0.5).box(1.5, 0.26, 0.7, 0, -0.12, -0.72, 0.03); b.mat('#e6e2d8', 0.2, 0.42); for (const s of [-1, 1]) { b.box(0.2, 1.12, 0.3, s * 0.62, 0.5, -0.62, 0.05); b.box(0.12, 0.5, 0.42, s * 0.72, 0.2, -0.62, 0.03); }
      b.box(1.44, 0.18, 0.3, 0, 1.12, -0.62, 0.05).box(0.6, 0.14, 0.34, 0, 1.26, -0.62, 0.04); b.mat(col, 0, 0.4, 2.0); for (const s of [-1, 1]) b.box(0.03, 0.9, 0.31, s * 0.53, 0.52, -0.62, 0.006); b.box(1.02, 0.03, 0.31, 0, 1.02, -0.62, 0.006).box(0.34, 0.05, 0.36, 0, 1.26, -0.62, 0.01);
      b.mat(t.curb, 0.6, 0.4); for (let i = 0; i < 3; i++) b.box(0.05, 0.2, 0.36, -0.5 + i * 0.5, 1.24, -0.62, 0.01); b.mat(col, 0, 0.45, 1.0); for (let i = 0; i < 3; i++) b.plate([[-0.16, -0.05], [0, 0.05], [0.16, -0.05], [0.16, 0.0], [0, 0.1], [-0.16, 0.0]], 0.012, 0, 0.012, -0.2 + i * 0.2, PI / 2);
      b.pop();
      const pm = new THREE.ShaderMaterial({ ...additive({ side: THREE.DoubleSide }), uniforms: { uT: shared.uTime, c: { value: new THREE.Color(col) }, k: { value: 0.5 } }, vertexShader: VS, fragmentShader: `varying vec2 vUv;uniform float uT,k;uniform vec3 c;${NOISE}void main(){vec2 p=vUv-.5;float a=atan(p.y,p.x),r=length(p*vec2(1.,1.05))*2.;float s=fb(vec2(a*2.5+r*3.-uT*.9,r*4.-uT*1.4));float e=smoothstep(1.05,.55,r)*.25+smoothstep(.0,.9,abs(p.x)*2.)*.35+smoothstep(.2,1.,abs(p.y)*2.)*.2;float v=pow(s,1.6)*1.3+e*.6;gl_FragColor=vec4(c*v*(k*1.3),v);}` });
      const pl = this.add(new THREE.Mesh(new THREE.PlaneGeometry(1.04, 1.02), pm)); pl.position.set(e.x - S(dir) * 0.62, 0.51, e.y - C(dir) * 0.62); pl.rotation.y = dir; this.portals.push({ key: e.key, mat: pm });
    }
    this.cores = [];
    for (const o of g.exits) {
      const dir = o.y >= g.h - 1 || (o.y === g.h - 2 && o.x > 2 && o.x < g.w - 3) ? 0 : o.x <= 2 ? -PI / 2 : o.x >= g.w - 3 ? PI / 2 : 0; const w = this.coreShape(b, o, dir); this.cores.push(w);
    }
    this.add(new THREE.Mesh(b.build(), this.mat), true, true);
  }
  // 出口核心：主体沉在道路平面以下，不遮挡战场
  coreShape(b, o, dir) {
    const id = this.themeId, t = this.t, y = o.key === 'Y'; b.push(o.x + S(dir) * 1.75, 0, o.y + C(dir) * 1.75, dir); const hue = id === 'intranet' ? '#7fd8ff' : id === 'backbone' ? (y ? '#ffe08a' : '#7ffbe0') : (y ? '#ffe27a' : '#ff9a4a');
    b.mat('#dfe3e6', 0.2, 0.42).cyl(1.28, 1.36, 0.24, 0, -0.18, 0, 8, 0, PI / 8, 0, 0.05, { flat: true }); b.mat(t.link, 0.5, 0.45).cyl(1.05, 1.05, 0.06, 0, -0.04, 0, 8, 0, PI / 8, 0, 0.02, { flat: true }); b.mat(hue, 0, 0.4, 1.7).ring(1.12, 1.07, 0.03, 0, -0.05, 0, 48);
    b.mat(t.curb, 0.4, 0.42); for (const s of [-1, 1]) { b.box(0.24, 0.5, 0.42, s * 0.66, 0.08, -1.18, 0.05); b.mat(hue, 0, 0.4, 2.2).box(0.05, 0.34, 0.44, s * 0.545, 0.12, -1.18, 0.008).mat(t.curb, 0.4, 0.42); }
    if (id === 'intranet') { for (let i = 0; i < 4; i++) { b.mat('#eef0f2', 0.45, 0.3).cyl(0.78, 0.78, 0.2, 0, -0.3 - i * 0.32 + 0.42, 0, 40, 0, 0, 0, 0.04); b.mat(hue, 0, 0.4, 1.9, i ? -0.2 * i : 0).ring(0.785, 0.7, 0.03, 0, -0.3 - i * 0.32 + 0.27, 0, 40); } b.mat('#8fa0c4', 0.7, 0.3).cyl(0.28, 0.3, 0.1, 0, 0.26, 0, 32); b.mat(hue, 0, 0.4, 2.4, -0.1).ring(0.5, 0.46, 0.03, 0, 0.23, 0, 40).cyl(0.14, 0.14, 0.03, 0, 0.32, 0, 24); for (let i = 0; i < 12; i++) { const a = i * PI / 6; b.mat('#5d6f98', 0.6, 0.4).box(0.05, 0.02, 0.18, S(a) * 0.62, 0.225, C(a) * 0.62, 0.004, 0, a); } }
    else if (id === 'backbone') { b.mat('#f4f1e6', 0.12, 0.42).box(1.3, 0.34, 0.9, 0, 0.1, 0.06, 0.04); b.mat('#2f5663', 0.5, 0.4).box(1.32, 0.08, 0.92, 0, 0.12, 0.06, 0.01); for (let i = 0; i < 8; i++) b.mat(hue, 0, 0.4, 1.7, i % 3 ? 0 : 0.2 + i * 0.1).box(0.09, 0.05, 0.93, -0.53 + i * 0.15, 0.2, 0.06, 0.006); if (y) for (let i = 0; i < 3; i++) { b.mat('#9fb9ba', 0.5, 0.4).cyl(0.16, 0.19, 0.18, -0.4 + i * 0.4, 0.34, 0.06, 20); b.mat(hue, 0, 0.4, 1.6, -0.3).cyl(0.11, 0.11, 0.01, -0.4 + i * 0.4, 0.434, 0.06, 18); } else { b.mat('#5fb3b0', 0.4, 0.4).box(0.5, 0.14, 0.5, -0.26, 0.33, 0.06, 0.02).box(0.3, 0.1, 0.36, 0.34, 0.31, 0.06, 0.02); b.mat(hue, 0, 0.4, 2.2, -0.2).ring(0.18, 0.14, 0.02, -0.26, 0.41, 0.06, 28); } }
    else if (!y) { b.mat('#a59a86', 0.6, 0.4).cyl(0.7, 0.74, 0.3, 0, 0.06, 0, 32); b.mat('#6b4a30', 0.6, 0.45).ring(0.76, 0.66, 0.06, 0, 0.17, 0, 32); b.mat(hue, 0, 0.4, 2.4, -0.15).cyl(0.42, 0.42, 0.03, 0, 0.215, 0, 32); b.mat('#3a3633', 0.7, 0.4); for (let i = 0; i < 6; i++) b.box(0.07, 0.05, 0.9, 0, 0.235, 0, 0.01, 0, i * PI / 6); for (let i = 0; i < 6; i++) { const a = i * PI / 3 + 0.3; b.mat('#c9bfa8', 0.5, 0.4).cyl(0.075, 0.075, 0.36, S(a) * 0.86, 0.1, C(a) * 0.86, 14); b.mat('#b9743c', 0.6, 0.4).cyl(0.09, 0.09, 0.04, S(a) * 0.86, 0.22, C(a) * 0.86, 14); } }
    else { b.mat('#cfc7ae', 0.3, 0.45).box(1.1, 0.26, 1.0, 0, 0.05, 0, 0.05); b.mat('#f0c040', 0.1, 0.5).box(1.12, 0.05, 1.02, 0, 0.1, 0, 0.01); b.mat('#5b665f', 0.4, 0.45).plate([[0, -0.42], [0.34, -0.2], [0.36, 0.24], [0, 0.4], [-0.36, 0.24], [-0.34, -0.2]], 0.1, 0, 0.22, 0, -PI / 2); b.mat(hue, 0, 0.4, 2.2, -0.15).plate([[0, -0.3], [0.23, -0.14], [0.25, 0.16], [0, 0.28], [-0.25, 0.16], [-0.23, -0.14]], 0.11, 0, 0.225, 0, -PI / 2); b.mat('#5b665f', 0.4, 0.45).ring(0.11, 0.075, 0.02, 0, 0.29, -0.07, 28).box(0.22, 0.024, 0.17, 0, 0.29, 0.07, 0.01).mat(hue, 0, 0.4, 2).cyl(0.03, 0.03, 0.03, 0, 0.295, 0.07, 12); }
    b.mat(t.deck, 0.5, 0.5).cyl(0.9, 0.3, 1.5, 0, -1.3, 0, 8, 0, PI / 8, 0, 0.05, { flat: true }); b.mat(hue, 0, 0.4, 2, -0.3).cyl(0.26, 0.2, 0.1, 0, -2.08, 0, 16); b.pop();
    return { key: o.key, x: o.x + S(dir) * 1.75, z: o.y + C(dir) * 1.75, dir, hue };
  }

  // ---------- 天空、协议层、远景 ----------
  buildSky() {
    const s = this.t.sky.map(c => new THREE.Color(c)); this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: s[0] }, b: { value: s[1] }, c: { value: s[2] }, f: { value: new THREE.Color(this.t.fog) }, uT: shared.uTime }, vertexShader: 'varying vec3 v;void main(){v=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: `varying vec3 v;uniform vec3 a,b,c,f;uniform float uT;${NOISE}void main(){vec3 d=normalize(v);float h=d.y;vec3 k=mix(b,a,smoothstep(.02,.65,h));k=mix(k,c,smoothstep(.26,-.02,h)*smoothstep(-.4,-.04,h)*.75);vec2 g=d.xz/max(.2,-d.y);float cl=fb(g*1.7+uT*.01);k=mix(k,mix(f*.42,f*1.05,cl*cl*1.7)*(1.-.35*smoothstep(.4,1.6,length(g))),smoothstep(-.02,-.4,h));vec2 q=vec2(atan(d.x,d.z)*2.2,h*5.);float n=fb(q*1.3+vec2(uT*.006,0.));k+=b*.5*smoothstep(.48,.85,n)*smoothstep(-.25,.15,h);float st=step(.9975,h2(floor(vec2(atan(d.x,d.z)*180.,h*220.))));k+=vec3(.8,.9,1.)*st*smoothstep(.08,.4,h)*(.4+.6*sin(uT*1.5+h*900.));gl_FragColor=vec4(k,1.);}` });
    const m = new THREE.Mesh(new THREE.SphereGeometry(150, 40, 24), this.skyMat); m.renderOrder = -10; m.frustumCulled = false; this.add(m);
  }
  buildLayers() {
    // 三个逐渐下沉的协议层，图案不同，都有流动的数据
    const pats = ['vec2 q=p*.62;vec2 g=abs(fract(q)-.5);float ln=smoothstep(.485,.5,max(g.x,g.y))*.5;vec2 id=floor(q);float r=h2(id);float bx=step(.72,r)*smoothstep(.34,.32,max(g.x,g.y))*(.18+.3*step(.5,fract(uT*.2+r*7.)));float fl=0.;fl+=smoothstep(.06,.0,abs(fract(p.y*.31)-.5))*smoothstep(.8,1.,fract(p.x*.05+uT*.16*(h2(vec2(floor(p.y*.31),1.))-.4)+h2(vec2(floor(p.y*.31),4.))));fl+=smoothstep(.06,.0,abs(fract(p.x*.31)-.5))*smoothstep(.8,1.,fract(p.y*.05+uT*.13*(h2(vec2(floor(p.x*.31),2.))-.6)));float v=ln*.55+bx+fl*1.5;',
      'vec2 q=p*.42;q.x+=.5*mod(floor(q.y*1.1547),2.);vec2 g=vec2(fract(q.x)-.5,fract(q.y*1.1547)-.5);float r=h2(floor(vec2(q.x,q.y*1.1547)));float hx=max(abs(g.x),abs(g.x)*.5+abs(g.y)*.9);float v=smoothstep(.42,.45,hx)*smoothstep(.5,.47,hx)*.6+step(.8,r)*smoothstep(.36,.3,hx)*(.25+.35*sin(uT*.8+r*40.)*.5+.2);float ring=fract(length(p)*.035-uT*.05);v+=smoothstep(.93,1.,ring)*.35;',
      'float w=fb(p*.16+vec2(uT*.03,0.));float v=smoothstep(.02,.0,abs(fract(w*7.)-.5)-.02)*.7+pow(w,3.)*.7;float s=fract(p.x*.02+p.y*.013-uT*.05);v+=smoothstep(.985,1.,s)*.8;'];
    const th = this.t; this.layerMats = [];
    [[-4.6, 46], [-10, 62], [-18, 90]].forEach(([y, r], i) => {
      const m = new THREE.ShaderMaterial({ ...additive({ side: THREE.DoubleSide }), uniforms: { uT: shared.uTime, c: { value: new THREE.Color(th.layer[i]) }, r: { value: r }, o: { value: [0.5, 0.42, 0.26][i] }, ctr: { value: new THREE.Vector2(this.cx, this.cz) } }, vertexShader: VS, fragmentShader: `varying vec3 vW;uniform float uT,r,o;uniform vec3 c;uniform vec2 ctr;${NOISE}void main(){vec2 p=vW.xz-ctr;float d=length(p);${pats[i]}float f=smoothstep(r,r*.25,d);gl_FragColor=vec4(c*v*o*f,v*f*o);}` });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), m); q.rotation.x = -PI / 2; q.position.set(this.cx, y, this.cz); q.renderOrder = -5 - i; this.add(q);
    });
    [['传输层 L4', -4.55, 15.5], ['网络层 L3', -9.95, 25], ['链路层 L2', -17.9, 40]].forEach(([s, y, d], i) => { const m = textPlane(s, 1.1 + i * 0.9, th.layer[i], 0.42 - i * 0.06); m.position.set(this.cx + (i % 2 ? 1 : -1) * d * 0.72, y, this.cz + d * 0.36); this.add(m); });
    // 贯通各层的主干
    const b = new Builder(), R = this.R; for (const n of [...this.g.nodes, ...this.g.exits]) { b.mat(th.link, 0.5, 0.5).cyl(0.07, 0.07, 17, n.x, -9.2, n.y + (n.t === 'O' ? 1.7 : 0), 8); for (let k = 0; k < 4; k++) b.mat(th.layer[0], 0, 0.4, 1.8, -R()).cyl(0.14, 0.14, 0.12, n.x, -2 - k * 3.6 - R(), n.y + (n.t === 'O' ? 1.7 : 0), 10); }
    for (let i = 0; i < 26; i++) { const a = R() * PI * 2, d = 5 + R() * 10; const x = this.cx + S(a) * d * 1.2, z = this.cz + C(a) * d * 0.8; b.mat(th.deck, 0.5, 0.5).box(0.5 + R(), 0.4 + R() * 0.8, 0.5 + R(), x, -4.6 - R() * 0.4, z, 0.05); b.mat(th.layer[0], 0, 0.4, 1.4, R()).box(0.3, 0.05, 0.05, x, -4.3, z + 0.4, 0.01); }
    this.add(new THREE.Mesh(b.build(), this.mat), false, true);
  }
  buildFar() {
    const R = this.R, th = this.t, N = 900, geo = new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.ShaderMaterial({ fog: false, uniforms: { uT: shared.uTime, a: { value: new THREE.Color(th.city[0]) }, b: { value: new THREE.Color(th.city[1]) }, f: { value: new THREE.Color(th.fog) }, fd: { value: th.fogD } }, vertexShader: 'attribute float rnd;varying vec3 vP,vN,vS;varying float vR,vD,vY;void main(){vP=position;vY=(instanceMatrix*vec4(position,1.)).y;vN=normal;vR=rnd;vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vec4 q=modelViewMatrix*instanceMatrix*vec4(position,1.);vD=-q.z;gl_Position=projectionMatrix*q;}', fragmentShader: 'varying vec3 vP,vN,vS;varying float vR,vD,vY;uniform vec3 a,b,f;uniform float uT,fd;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}void main(){vec3 s=vP*vS;vec2 u=abs(vN.y)>.5?s.xz:(abs(vN.x)>.5?s.zy:s.xy);vec2 c=floor(u*vec2(2.6,3.4)),g=fract(u*vec2(2.6,3.4));float r=h(c+vR*17.);float w=step(.58,r)*step(.2,g.x)*step(g.x,.8)*step(.3,g.y)*step(g.y,.72)*(.5+.5*sin(uT*(.3+r)+r*50.));float l=.55+.45*dot(vN,normalize(vec3(.4,.9,.3)));vec3 k=a*l*(.55+vR*.6)*mix(.34,1.,smoothstep(-17.,-5.,vY));if(abs(vN.y)<.5)k+=b*w*.85;else {vec2 e=vS.xz*.5-abs(s.xz);k+=b*.16*smoothstep(.16,.1,min(e.x,e.y));k*=1.-.3*step(.5,fract(vR*13.))*step(max(abs(s.x),abs(s.z)),min(vS.x,vS.z)*.22);};k=mix(f,k,exp(-fd*fd*vD*vD*1.6));gl_FragColor=vec4(k,1.);}' });
    const im = new THREE.InstancedMesh(geo, m, N), rnd = new Float32Array(N), M = new THREE.Matrix4(), q = new THREE.Quaternion(); im.frustumCulled = false; let k = 0; this.hubs = [];
    const put = (x, y, z, w, h, d) => { if (k >= N) return; M.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, h, d)); rnd[k] = R(); im.setMatrixAt(k++, M); };
    for (let c = 0; c < 13; c++) { const a = c / 13 * PI * 2 + R() * 0.3, d = 42 + R() * 38, x = this.cx + S(a) * d, z = this.cz + C(a) * d, y = -13 + R() * 12, n = 26 + R() * 16 | 0; this.hubs.push(new THREE.Vector3(x, y + 3, z)); put(x, y - 0.6, z, 11 + R() * 5, 0.7, 11 + R() * 5); for (let i = 0; i < n; i++) { const u = (R() + R() - 1) * 6, v = (R() + R() - 1) * 6, h = 1 + Math.max(0, 7 - Math.hypot(u, v)) * R() * 1.1; put(x + u, y + h / 2 - 0.2, z + v, 0.8 + R() * 1.3, h, 0.8 + R() * 1.3); } }
    while (k < N) { const a = R() * PI * 2, d = 6 + Math.pow(R(), 0.7) * 40, h = 0.6 + R() * 3.4; put(this.cx + S(a) * d * 1.15, -18 + h / 2, this.cz + C(a) * d, 0.9 + R() * 2, h, 0.9 + R() * 2); }
    geo.setAttribute('rnd', new THREE.InstancedBufferAttribute(rnd, 1)); this.add(im);
    // 集群之间往来的数据流
    const lm = new THREE.ShaderMaterial({ ...additive(), uniforms: { uT: shared.uTime, c: { value: new THREE.Color(th.layer[0]) }, c2: { value: new THREE.Color(th.city[1]) } }, vertexShader: 'attribute float sd;varying vec2 vUv;varying float vS;void main(){vUv=uv;vS=sd;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 vUv;varying float vS;uniform float uT;uniform vec3 c,c2;void main(){float f=fract(vUv.x*3.-uT*(.12+vS*.12)+vS*9.);float p=pow(f,14.);float e=smoothstep(0.,.08,vUv.x)*smoothstep(1.,.92,vUv.x);gl_FragColor=vec4((c*.2+mix(c,c2,.35)*p*.75)*e,1.);}' });
    const geos = [], hub = this.hubs; const arc = (A, B, h, r) => { const mid = A.clone().add(B).multiplyScalar(0.5); mid.y += h; const g = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, mid, B), 40, r, 5); g.setAttribute('sd', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(R()), 1)); geos.push(g); };
    for (let i = 0; i < hub.length; i++) { arc(hub[i], hub[(i + 1) % hub.length], 3 + R() * 7, 0.09); if (i % 2) arc(hub[i], hub[(i + 4) % hub.length], 12 + R() * 8, 0.07); arc(hub[i], new THREE.Vector3(this.cx + S(i) * 9, -4.8, this.cz + C(i) * 6), 2 + R() * 3, 0.07); }
    for (const e of this.g.entries) { const dir = e.y === 0 ? [0, -1] : e.x === 0 ? [-1, 0] : [1, 0]; const A = new THREE.Vector3(e.x + dir[0] * 0.8, 0.45, e.y + dir[1] * 0.8); const h = hub.slice().sort((p, q) => (q.x - e.x) * dir[0] + (q.z - e.y) * dir[1] - (p.x - e.x) * dir[0] - (p.z - e.y) * dir[1])[0]; for (let i = 0; i < 3; i++) arc(A.clone().add(new THREE.Vector3(dir[1] * (i - 1) * 0.2, 0, dir[0] * (i - 1) * 0.2)), h, 2 + i, 0.045); }
    for (const g of geos) this.add(new THREE.Mesh(g, lm));
    // 悬浮尘埃与比特
    const n = 700, ps = new Float32Array(n * 3), sd = new Float32Array(n); for (let i = 0; i < n; i++) { ps[i * 3] = this.cx + (R() - 0.5) * 60; ps[i * 3 + 1] = -12 + R() * 20; ps[i * 3 + 2] = this.cz + (R() - 0.5) * 44; sd[i] = R(); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(ps, 3)); pg.setAttribute('sd', new THREE.BufferAttribute(sd, 1)); this.moteMat = new THREE.ShaderMaterial({ ...additive(), uniforms: { uT: shared.uTime, c: { value: new THREE.Color(th.city[1]) }, px: { value: 1 } }, vertexShader: 'attribute float sd;uniform float uT,px;varying float a;void main(){vec3 p=position;p.y+=mod(uT*(.1+sd*.25)+sd*20.,20.)-10.;p.x+=sin(uT*.2+sd*40.)*.8;vec4 q=modelViewMatrix*vec4(p,1.);a=(.3+.7*sin(uT*(.6+sd)+sd*60.))*smoothstep(3.,9.,-q.z);gl_PointSize=px*(26.+sd*40.)/max(1.,-q.z);gl_Position=projectionMatrix*q;}', fragmentShader: 'varying float a;uniform vec3 c;void main(){vec2 p=abs(gl_PointCoord-.5);float s=step(max(p.x,p.y),.28);gl_FragColor=vec4(c*a*s*.32,1.);}' });
    const pts = new THREE.Points(pg, this.moteMat); pts.frustumCulled = false; this.add(pts);
  }
  buildLabels() { this.zones = []; for (const z of this.g.def.zones) { const m = textPlane(z.name, 0.6, '#dcebe8', 0.72, true); m.position.set(z.x, 0.03, z.y); m.renderOrder = 1; this.zones.push(this.add(m)); } }

  // 公网流：横贯战场并在两端跌落的数据洪流
  buildRiver() {
    const g = this.g, top = [], bot = []; for (let x = 0; x < g.w; x++) { let a = 99, b = -99; for (let y = 0; y < g.h; y++) if (this.isRiver(x, y) || (this.isRiver(x - 1, y) && this.isRiver(x + 1, y))) { a = Math.min(a, y); b = Math.max(b, y); } top.push(a - 0.5); bot.push(b + 0.5); }
    const sm = (arr, x) => { let s = 0, w = 0; for (let k = -2; k <= 2; k++) { const i = Math.min(arr.length - 1, Math.max(0, Math.round(x) + k)), q = Math.exp(-((x - i) ** 2) / 1.6); s += arr[i] * q; w += q; } return s / w; };
    const N = 180, M = 14, x0 = -16, x1 = 40, pos = [], uv = [], idx = [], bank = new Builder();
    for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N, xc = Math.min(g.w - 1, Math.max(0, x)); let a = sm(top, xc), b = sm(bot, xc); const over = Math.max(0, Math.max(x0 + 14 - x, x - (g.w + 1))) ; const mean = (a + b) / 2, half = (b - a) / 2 + over * 0.12; const wob = S(x * 0.35) * 0.3 * Math.min(1, over); const fall = x < -2 ? -Math.pow(-2 - x, 1.7) * 0.18 : 0; for (let j = 0; j <= M; j++) { const v = j / M; pos.push(x, -0.62 + fall, mean + wob + (v - 0.5) * 2 * half); uv.push(x, v); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j; idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1); }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ge.setIndex(idx);
    const m = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { uT: shared.uTime }, vertexShader: 'varying vec2 vUv;varying vec3 vW;uniform float uT;void main(){vUv=uv;vec3 p=position;p.y+=sin(p.x*1.3+uT*2.)*.035+sin(p.x*2.7+uv.y*9.+uT*3.1)*.03;vec4 w=modelMatrix*vec4(p,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `varying vec2 vUv;varying vec3 vW;uniform float uT;${NOISE}void main(){vec2 p=vec2(vUv.x,vUv.y*4.);float sp=1.5;float n=fb(vec2(p.x*.55+uT*sp*.6,p.y*1.6));float n2_=fb(vec2(p.x*1.4+uT*sp,p.y*3.+n*2.));vec3 deep=vec3(.012,.13,.185),mid=vec3(.035,.35,.40),hi=vec3(.55,.84,.80);vec3 c=mix(deep,mid,smoothstep(.25,.75,n));c=mix(c,hi,smoothstep(.62,.84,n2_)*.34);float row=floor(vUv.y*26.);float rr=h2(vec2(row,3.));float d=fract(p.x*(.16+rr*.1)+uT*(.35+rr*.5)+rr*13.);float ln=smoothstep(.42,.3,abs(fract(vUv.y*26.)-.5));float dash=step(.84,d)*ln;vec3 dc=mix(vec3(.6,1.,.95),vec3(1.,.86,.5),step(.8,rr));c+=dc*dash*(.13+.45*rr*rr);float e=min(vUv.y,1.-vUv.y);c+=hi*smoothstep(.06,.0,e)*(.35+.4*n2_);float a=smoothstep(0.,.02,e)*.94;a*=smoothstep(-16.,-8.,vW.x)*smoothstep(40.,30.,vW.x);gl_FragColor=vec4(c,a);}` });
    const r = this.add(new THREE.Mesh(ge, m)); r.renderOrder = -1;
    for (let x = 0; x < g.w; x++) for (const [arr, s] of [[top, -1], [bot, 1]]) { const z = sm(arr, x) + s * 0.12; const c = this.cell(x, Math.round(z + s * 0.3)); if (c && c.pass) continue; bank.mat(x % 3 ? '#4d7a80' : '#6a9a9c', 0.35, 0.55).box(0.98, 0.5, 0.2, x, -0.58, z, 0.05); if (x % 2) bank.mat('#9dffe9', 0, 0.4, 1.4, -0.2).box(0.3, 0.03, 0.03, x, -0.36, z - s * 0.1, 0.006); }
    this.add(new THREE.Mesh(bank.build(), this.mat), false, true);
  }
  // 气隙：没有任何链路触及的竖井
  buildShaft() {
    const g = this.g, gs = g.cells.filter(c => c.prop === 'g' || (c.legacy && c.x >= 7 && c.x <= 15 && c.y >= 5 && c.y <= 9)), b = new Builder(), has = (x, y) => gs.some(c => c.x === x && c.y === y);
    for (const c of gs) for (const [dx, dy, r] of [[0, 1, 0], [1, 0, PI / 2], [0, -1, PI], [-1, 0, -PI / 2]]) { if (has(c.x + dx, c.y + dy)) continue; b.push(c.x, 0, c.y, r); b.mat('#4a443d', 0.5, 0.55).box(1.0, 0.24, 0.12, 0, -0.14, 0.52, 0.02); for (let i = 0; i < 5; i++) b.mat(i % 2 ? '#1f1c19' : '#f0b429', 0.1, 0.5).box(0.2, 0.03, 0.13, -0.4 + i * 0.2, -0.01, 0.52, 0.004); for (let k = 0; k < 7; k++) { b.mat(k % 2 ? '#3b352f' : '#524a41', 0.4, 0.6).box(1.0, 0.92, 0.1, 0, -0.75 - k * 0.94, 0.52 + k * 0.03, 0.02); if ((c.x + c.y + k) % 3 === 0) b.mat('#ff8a34', 0, 0.4, 2.2 - k * 0.2, -0.2).box(0.36, 0.04, 0.03, 0, -0.6 - k * 0.94, 0.46 + k * 0.03, 0.006); } if ((c.x + c.y) % 3 === 0) b.mat('#c9bfa8', 0.6, 0.4).cyl(0.035, 0.035, 0.36, 0.42, 0.05, 0.52, 10).mat('#ff4a2a', 0, 0.4, 2.6, 0.3).ico(0.045, 0.42, 0.26, 0.52, 1); b.pop(); }
    this.add(new THREE.Mesh(b.build(), this.mat), false, true); const cx = 11, cz = 7;
    const m = new THREE.ShaderMaterial({ ...additive({ side: THREE.DoubleSide }), uniforms: { uT: shared.uTime }, vertexShader: VS, fragmentShader: `varying vec2 vUv;uniform float uT;${NOISE}void main(){vec2 p=(vUv-.5)*vec2(8.,5.);float n=fb(p*.8+vec2(uT*.05,-uT*.08));float v=pow(n,1.7);vec3 c=mix(vec3(.5,.08,.01),vec3(1.,.55,.16),v);vec2 e=smoothstep(vec2(.5),vec2(.32),abs(vUv-.5));gl_FragColor=vec4(c*v*1.5*e.x*e.y,1.);}` }); const pl = this.add(new THREE.Mesh(new THREE.PlaneGeometry(9, 6), m)); pl.rotation.x = -PI / 2; pl.position.set(cx, -6.6, cz);
    // 隔离幕：缓慢扫过的低亮度光栅
    const cm = new THREE.ShaderMaterial({ ...additive({ side: THREE.DoubleSide }), uniforms: { uT: shared.uTime }, vertexShader: VS, fragmentShader: `varying vec2 vUv;varying vec3 vW;uniform float uT;void main(){vec2 g=abs(fract(vW.xz*2.)-.5);float l=smoothstep(.47,.5,max(g.x,g.y));float s=smoothstep(.0,.12,.12-abs(fract(vW.x*.08-uT*.07)-.5)*1.);float e=smoothstep(0.,.1,vUv.x)*smoothstep(1.,.9,vUv.x)*smoothstep(0.,.12,vUv.y)*smoothstep(1.,.88,vUv.y);gl_FragColor=vec4(vec3(.36,.85,.72)*(l*.1+s*.12*(.4+l))*e,1.);}` }); const cp = this.add(new THREE.Mesh(new THREE.PlaneGeometry(8.9, 4.9), cm)); cp.rotation.x = -PI / 2; cp.position.set(cx, -0.5, cz);
    const li = new THREE.PointLight('#ff8a3c', 14, 9, 1.8); li.position.set(cx, -1.6, cz); this.add(li);
  }
  dispose() { this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); this.group.removeFromParent(); }
}
