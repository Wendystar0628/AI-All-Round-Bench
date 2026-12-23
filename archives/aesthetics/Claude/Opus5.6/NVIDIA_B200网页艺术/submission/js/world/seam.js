// 接缝：两颗晶粒之间的上千根丝。拉开时绷直，合拢时缩成一线光；从主视角看，丝上的明暗拼成「缝」字。
import * as THREE from '../../vendor/three.module.js';
import { threadGeometry, threadMaterial } from '../core/threads.js';
import { drawGlyph } from '../core/glyphs.js';
import { DIE } from './layout.js';

export function glyphMask(chars, w, h, place, opt = {}) { // 字形遮罩贴图
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); chars.forEach((ch, i) => { const [x, y, s] = place(i); drawGlyph(g, ch, x, y, s, { solid: true, ...opt }); });
  const t = new THREE.CanvasTexture(c); t.flipY = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; return t;
}

export class SeamThreads extends THREE.Group {
  constructor() {
    super(); const lines = []; const rows = 4, cols = 400; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const z = (c + .5 + r * .25) / cols * 31.4 - 15.7, y = 3.52 - r * .22 + (rnd() - .5) * .01; const p = []; for (let k = 0; k <= 8; k++) p.push([k / 8, y, z]); lines.push({ pts: p, id: rnd(), a: [r / (rows - 1), rnd(), z, c % 2] }); }
    this.uni = { uGap: { value: .5 }, uSlack: { value: .3 }, uKeyVP: { value: new THREE.Matrix4() }, uMask: { value: glyphMask(['缝'], 512, 512, () => [16, 16, 480]) }, uGlyph: { value: 0 }, uAll: { value: 1 } };
    const head = 'uniform float uGap, uSlack;'; const warp = `float t = p.x; p.x = (t-.5)*(uGap+.10); float sg = 1.-(2.*t-1.)*(2.*t-1.); p.y -= sg*uSlack*(.35+.65*a.y)*uGap*.16; p.z += sg*sin(a.y*40.)*uSlack*.03;`;
    this.mat = threadMaterial({ width: .058, minPx: .8, pulse: 1, gap: 1.0, speed: 1.0, tail: .28, lum: 2.2, emisDay: .10, emisNight: .30, head, warp, uniforms: this.uni,
      headF: 'uniform mat4 uKeyVP; uniform sampler2D uMask; uniform float uGlyph, uAll, uGap;',
      mod: /* glsl */`{ float dir = vA.w*2.-1.; float t = len; float sp = .35+.4*vA.y; cyc = fract((dir>0.?t:1.-t)*.8 - uTime*sp + rnd*7.); pul = exp(-(1.-cyc)*9.)*uPulse*(.35+.65*step(.45,fract(rnd*13.7)));
        if (uGlyph > 0.) { vec4 k = uKeyVP*vec4(vW,1.); vec2 q = k.xy/k.w; float m = 0.; if (k.w>0.&&abs(q.x)<1.&&abs(q.y)<1.) m = textureLod(uMask, q*.5+.5, 0.).r; float top = step(vA.x,.01); float wd = mix(.36, mix(.20*top+.10, .96*top, smoothstep(.25,.75,m)), uGlyph); al *= sat((wd-abs(x))/max(ex,1e-4)+.5); al *= mix(1., mix(.30, 1., top), uGlyph); col = mix(col, vec3(1.,.84,.52), m*uGlyph*top); pul = mix(pul, pul*.5*(1.-m) + m*top*(.16+.5*pul), uGlyph); } else al *= sat((.36-abs(x))/max(ex,1e-4)+.5);
        al *= uAll; }` });
    const m = new THREE.Mesh(threadGeometry(lines), this.mat); m.frustumCulled = false; m.renderOrder = 4; this.add(m);
  }
}
