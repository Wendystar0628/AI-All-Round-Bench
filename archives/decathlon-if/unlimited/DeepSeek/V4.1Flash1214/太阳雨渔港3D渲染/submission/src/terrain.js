import * as THREE from '../vendor/three/three.module.min.js';
import {
  TAU, clamp, lerp, sstep, smooth01, mulberry32, canvasTexture, makeCanvas, toon, basic,
  addBox, addCyl, addSphere, addGroup, addEdges, addOutline, mergeGeos, xform, tubeFromPoints,
  ctext, grunge, roundRect, PALETTE,
} from './utils.js';

export const W = {
  quayTop: 1.2,
  waterY: 0,
  seabed: -1.85,
  baseBottom: -2.4,
  half: 10,
  sunDir: new THREE.Vector3(0.52, 0.74, 0.42).normalize(),
};

/* ================================================================== textures */
function quayTopTexture() {
  return canvasTexture(1024, 1024, (ctx, W_, H_) => {
    const rng = mulberry32(1337);
    const wx = (x) => ((x + 10) / 20) * W_;
    const wz = (z) => ((10 - z) / 20) * H_;
    ctx.fillStyle = '#d3dad6';
    ctx.fillRect(0, 0, W_, H_);
    // broad damp / dry cloudiness
    for (let i = 0; i < 90; i++) {
      const x = rng() * W_, y = rng() * H_, r = 40 + rng() * 130;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const dark = rng() < 0.58;
      g.addColorStop(0, dark ? 'rgba(120,148,147,0.16)' : 'rgba(247,249,244,0.18)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // aggregate speckles
    for (let i = 0; i < 9000; i++) {
      const x = rng() * W_, y = rng() * H_;
      const c = rng();
      ctx.fillStyle = c < 0.45 ? 'rgba(92,116,115,0.20)' : (c < 0.8 ? 'rgba(255,255,255,0.26)' : 'rgba(60,84,86,0.22)');
      const s = 0.6 + rng() * 1.8;
      ctx.fillRect(x, y, s, s);
    }
    // expansion joints on the quay areas
    ctx.lineCap = 'round';
    const joint = (x0, z0, x1, z1, w = 2.6, alpha = 0.42) => {
      ctx.strokeStyle = `rgba(72,96,98,${alpha})`;
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(wx(x0), wz(z0)); ctx.lineTo(wx(x1), wz(z1)); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(wx(x0) + 2, wz(z0) + 2); ctx.lineTo(wx(x1) + 2, wz(z1) + 2); ctx.stroke();
    };
    // foreground slabs
    for (const x of [-7.4, -4.0, -0.6, 2.8, 6.2, 9.2]) joint(x, 4, x, 10);
    for (const z of [4, 6.1, 8.0, 9.85]) joint(-10, z, 10, z);
    // left quay slabs
    for (const x of [-9.7, -7.6, -5.6]) joint(x, -10, x, 4);
    for (const z of [-8.3, -6.1, -3.6, -1.0, 1.6]) joint(-10, z, -4, z);
    // subtle extra cracks
    for (let i = 0; i < 16; i++) {
      let x = wx(-10 + rng() * 20), y = wz(4 + rng() * 6);
      ctx.strokeStyle = 'rgba(80,104,105,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (rng() - 0.5) * 46; y += (rng() - 0.5) * 34;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // damp patches near the edges + around puddles
    const wet = [ [-3.3, 4.8, 1.4], [2.8, 4.9, 1.2], [-6.8, 5.2, 1.2], [7.6, 4.9, 1.0], [-3.7, 8.9, 1.0], [9.4, 8.4, 1.2], [-8.5, 9.3, 1.3], [-4.6, -6.9, 0.9] ];
    for (const [x, z, r] of wet) {
      const g = ctx.createRadialGradient(wx(x), wz(z), 0, wx(x), wz(z), r * 51.2);
      g.addColorStop(0, 'rgba(82,116,118,0.30)');
      g.addColorStop(0.7, 'rgba(92,126,127,0.16)');
      g.addColorStop(1, 'rgba(92,126,127,0)');
      ctx.fillStyle = g; ctx.fillRect(wx(x) - r * 52, wz(z) - r * 52, r * 104, r * 104);
    }
    // soft white sky-sheen streaks on wet concrete
    ctx.save();
    for (const [x, z, w, h, a] of [[-0.5, 5.8, 3.6, 0.5, 0.12], [4.2, 7.4, 2.6, 0.35, 0.10], [-6.5, 7.2, 2.2, 0.3, 0.09], [-3.2, 1.0, 0.28, 2.6, 0.08]]) {
      ctx.save(); ctx.translate(wx(x), wz(z)); ctx.rotate(-0.25);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 51.2 * 0.55);
      g.addColorStop(0, `rgba(255,255,248,${a})`); g.addColorStop(1, 'rgba(255,255,248,0)');
      ctx.scale(1, (h / w) * 1.7);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * 51.2 * 0.55, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    // painted berth numbers along the left quay (worn stencil)
    const nums = [['4', -3.35, -4.3], ['1', -3.35, -0.6], ['2', -3.35, 1.5], ['3', -3.35, 3.0]];
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [n, x, z] of nums) {
      ctx.save();
      ctx.translate(wx(x), wz(z));
      ctx.rotate(-Math.PI / 2);
      ctx.font = '900 40px Arial, sans-serif';
      ctx.fillStyle = 'rgba(248,246,228,0.62)';
      ctx.fillText(n, 0, 0);
      // wear
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = 'rgba(200,210,205,0.8)';
        ctx.fillRect((rng() - 0.5) * 36, (rng() - 0.5) * 44, 4 + rng() * 9, 2 + rng() * 4);
      }
      ctx.restore();
    }
    ctx.restore();
    // step-edge yellow hatch paint (worn) near the stairs x 0.2..1.8, z 3.7..4.1
    ctx.save();
    ctx.strokeStyle = 'rgba(236,196,82,0.65)'; ctx.lineWidth = 4;
    for (let i = 0; i < 9; i++) {
      const x = wx(-0.15 + i * 0.24);
      ctx.beginPath(); ctx.moveTo(x, wz(3.55)); ctx.lineTo(x + 14, wz(3.95)); ctx.stroke();
    }
    ctx.restore();
    // drain grate near center
    ctx.save();
    ctx.translate(wx(3.7), wz(6.0));
    ctx.fillStyle = 'rgba(58,80,84,0.85)'; roundRect(ctx, -15, -9, 30, 18, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(196,214,208,0.8)'; ctx.lineWidth = 1.5;
    for (let i = -11; i <= 11; i += 5) { ctx.beginPath(); ctx.moveTo(i, -7); ctx.lineTo(i, 7); ctx.stroke(); }
    ctx.restore();
    // manhole / access cover on left walkway
    ctx.save();
    ctx.translate(wx(-4.8), wz(-2.2));
    ctx.fillStyle = 'rgba(150,167,163,0.85)'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(80,100,100,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke();
    ctx.restore();
    grunge(ctx, W_, H_, rng, 150, ['rgba(70,95,95,0.06)', 'rgba(255,255,255,0.07)'], 24);
  }, { aniso: 16 });
}

function crossSectionTexture() {
  return canvasTexture(768, 256, (ctx, w, h) => {
    const rng = mulberry32(77);
    ctx.fillStyle = '#bac5c0'; ctx.fillRect(0, 0, w, h);
    // top concrete slab
    ctx.fillStyle = '#d8ded8'; ctx.fillRect(0, 0, w, 30);
    ctx.fillStyle = 'rgba(70,94,96,0.5)'; ctx.fillRect(0, 30, w, 3);
    // layered concrete pours
    const bands = [
      [33, 74, '#b3c0bb'], [107, 78, '#a9b8b4'], [185, 74, '#9caaa7'],
    ];
    for (const [y0, hh, c] of bands) {
      ctx.fillStyle = c; ctx.fillRect(0, y0, w, hh);
      ctx.fillStyle = 'rgba(70,92,94,0.32)'; ctx.fillRect(0, y0, w, 2.5);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(0, y0 + 3, w, 1.5);
    }
    // aggregate stones inside layers
    for (let i = 0; i < 420; i++) {
      const x = rng() * w, y = 36 + rng() * (h - 46);
      const r = 1.5 + rng() * 4.5;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(228,235,226,0.35)' : 'rgba(86,108,108,0.32)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.65, rng() * 3.14, 0, TAU); ctx.fill();
    }
    // vertical joints & cracks
    for (let i = 0; i < 7; i++) {
      const x = 40 + i * 108 + rng() * 30;
      ctx.strokeStyle = 'rgba(70,92,94,0.35)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rng() - 0.5) * 14, 66); ctx.stroke();
    }
    // dark damp bottom
    const g = ctx.createLinearGradient(0, 140, 0, h);
    g.addColorStop(0, 'rgba(60,96,98,0)'); g.addColorStop(1, 'rgba(50,86,90,0.5)');
    ctx.fillStyle = g; ctx.fillRect(0, 140, w, h - 140);
    // small seam ticks between blocks
    for (let x = 0; x < w; x += 150) { ctx.fillStyle = 'rgba(55,80,83,0.36)'; ctx.fillRect(x, 31, 3, h); }
    grunge(ctx, w, h, rng, 100, ['rgba(84,106,104,0.10)', 'rgba(240,244,236,0.08)'], 12);
  }, { aniso: 8 });
}

function landCrossTexture() {
  return canvasTexture(512, 256, (ctx, w, h) => {
    const rng = mulberry32(404);
    ctx.fillStyle = '#9e8e72'; ctx.fillRect(0, 0, w, h);
    // green turf top
    ctx.fillStyle = '#6fa47b'; ctx.fillRect(0, 0, w, 26);
    ctx.fillStyle = '#4f8167'; ctx.fillRect(0, 26, w, 6);
    // soil strata
    const cols = ['#b39d79', '#937e62', '#a89575', '#82735f', '#b7aa88'];
    for (let i = 0; i < 15; i++) {
      const y = 30 + i * 16;
      ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.55 + rng() * 0.25;
      ctx.beginPath(); ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 4 + (rng() - 0.5) * 5);
      ctx.lineTo(w, y + 18); ctx.lineTo(0, y + 18); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // stones
    for (let i = 0; i < 110; i++) {
      const x = rng() * w, y = 44 + rng() * (h - 54), r = 3 + rng() * 9;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(210,204,184,0.45)' : 'rgba(84,74,62,0.38)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.65, rng() * 3, 0, TAU); ctx.fill();
    }
    grunge(ctx, w, h, rng, 90, ['rgba(60,52,42,0.10)', 'rgba(255,246,222,0.08)'], 16);
  });
}

function quayWallTexture() {
  return canvasTexture(1024, 256, (ctx, w, h) => {
    const rng = mulberry32(2025);
    // vertical mapping: canvas top = wall top (y=+1.2), bottom = y=-1.9; waterline at canvas y = (1.2-0)/3.1 * h ≈ 99
    ctx.fillStyle = '#b5c3bf'; ctx.fillRect(0, 0, w, h);
    // large concrete blocks, 3 courses staggered
    const rows = 3, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? 64 : 0;
      for (let x = -off; x < w; x += 128) {
        const shade = 176 + Math.floor(rng() * 26);
        ctx.fillStyle = `rgb(${shade - 12},${shade + 2},${shade})`;
        ctx.fillRect(x + 2, r * rh + 2, 124, rh - 4);
        // hatch/speckle inside block
        for (let k = 0; k < 26; k++) {
          ctx.fillStyle = rng() < 0.5 ? 'rgba(80,104,104,0.18)' : 'rgba(255,255,255,0.15)';
          ctx.fillRect(x + 4 + rng() * 118, r * rh + 4 + rng() * (rh - 8), 2 + rng() * 6, 1 + rng() * 3);
        }
        // block border
        ctx.strokeStyle = 'rgba(64,88,92,0.6)'; ctx.lineWidth = 2.4;
        ctx.strokeRect(x + 2, r * rh + 2, 124, rh - 4);
        ctx.strokeStyle = 'rgba(250,252,244,0.28)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x + 4, r * rh + 4); ctx.lineTo(x + 124, r * rh + 4); ctx.stroke();
      }
    }
    // top cap highlight + wet drips
    ctx.fillStyle = 'rgba(246,248,240,0.5)'; ctx.fillRect(0, 0, w, 7);
    for (let i = 0; i < 70; i++) {
      const x = rng() * w, len = 16 + rng() * 78;
      const g = ctx.createLinearGradient(0, 6, 0, 6 + len);
      g.addColorStop(0, 'rgba(74,100,96,0.30)'); g.addColorStop(1, 'rgba(74,100,96,0)');
      ctx.fillStyle = g; ctx.fillRect(x, 6, 2 + rng() * 5, len);
    }
    // tide line: dark green-brown band around waterline (y≈99) + upper damp stain
    let g = ctx.createLinearGradient(0, 52, 0, 190);
    g.addColorStop(0, 'rgba(78,110,108,0)');
    g.addColorStop(0.28, 'rgba(74,112,110,0.42)');
    g.addColorStop(0.42, 'rgba(54,92,84,0.64)');
    g.addColorStop(0.55, 'rgba(50,86,78,0.5)');
    g.addColorStop(1, 'rgba(42,76,76,0.18)');
    ctx.fillStyle = g; ctx.fillRect(0, 52, w, 204);
    // white salt/tide scum line and green algae line
    ctx.fillStyle = 'rgba(222,232,214,0.5)'; ctx.fillRect(0, 82, w, 3);
    ctx.fillStyle = 'rgba(62,110,86,0.55)'; ctx.fillRect(0, 95, w, 10);
    ctx.fillStyle = 'rgba(40,80,74,0.55)'; ctx.fillRect(0, 105, w, 28);
    // barnacle speckles lower zone
    for (let i = 0; i < 420; i++) {
      const x = rng() * w, y = 118 + rng() * (h - 124), r = 1.2 + rng() * 3.2;
      ctx.fillStyle = rng() < 0.55 ? 'rgba(235,236,218,0.75)' : 'rgba(88,104,96,0.7)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(40,56,56,0.6)'; ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, TAU); ctx.fill();
    }
    // rust streaks
    for (let i = 0; i < 9; i++) {
      const x = 70 + rng() * (w - 140), len = 50 + rng() * 110;
      const g2 = ctx.createLinearGradient(0, 10, 0, 10 + len);
      g2.addColorStop(0, 'rgba(164,96,54,0.55)'); g2.addColorStop(1, 'rgba(164,96,54,0)');
      ctx.fillStyle = g2; ctx.fillRect(x, 10, 3 + rng() * 7, len);
    }
    // dark bottom
    g = ctx.createLinearGradient(0, 178, 0, h);
    g.addColorStop(0, 'rgba(30,68,72,0)'); g.addColorStop(1, 'rgba(26,64,72,0.62)');
    ctx.fillStyle = g; ctx.fillRect(0, 178, w, h - 178);
    grunge(ctx, w, h, rng, 120, ['rgba(46,80,80,0.10)', 'rgba(255,255,255,0.06)'], 14);
  }, { aniso: 16 });
}

function stoneTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(88);
    ctx.fillStyle = '#aabbb6'; ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = c * 64 + (r % 2 ? -24 : 0), y = r * 64;
        const sh = 150 + Math.floor(rng() * 40);
        ctx.fillStyle = `rgb(${sh - 8},${sh + 10},${sh + 4})`;
        roundRect(ctx, x + 3, y + 3, 62, 58, 8); ctx.fill();
        ctx.strokeStyle = 'rgba(58,84,88,0.55)'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        roundRect(ctx, x + 8, y + 8, 40, 16, 6); ctx.fill();
      }
    }
    grunge(ctx, w, h, rng, 65, ['rgba(40,70,72,0.10)', 'rgba(255,255,255,0.08)'], 16);
  });
}

function plaqueTexture() {
  return canvasTexture(1024, 160, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#e9d7a8'); g.addColorStop(0.5, '#d8bd85'); g.addColorStop(1, '#b99861');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(92,66,32,0.8)'; ctx.lineWidth = 7; ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.strokeStyle = 'rgba(255,244,208,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = '#4b3820';
    ctext(ctx, '潮見漁港  ―  太陽雨の午後', w / 2, 62, '700 52px "Yu Mincho", "Yu Gothic", "MS Gothic", serif', '#4b3820');
    ctext(ctx, 'SHIOMI HARBOR  ·  A MINIATURE DIORAMA', w / 2, 116, '600 24px Georgia, "Yu Gothic", serif', 'rgba(75,56,32,0.82)');
    // screws
    for (const x of [36, w - 36]) {
      ctx.fillStyle = '#8a6a3a'; ctx.beginPath(); ctx.arc(x, h / 2, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#4b3820'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - 7, h / 2 - 4); ctx.lineTo(x + 7, h / 2 + 4); ctx.stroke();
    }
  }, { aniso: 8 });
}

function roofTileTexture(base = '#4f7b80', dark = '#355d66') {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    // horizontal courses
    for (let y = 0; y < h; y += 32) {
      ctx.fillStyle = dark; ctx.globalAlpha = 0.55; ctx.fillRect(0, y, w, 4);
      ctx.globalAlpha = 0.28; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, y + 4, w, 2);
      ctx.globalAlpha = 1;
    }
    // vertical ribs
    for (let x = 0; x < w; x += 22) {
      ctx.fillStyle = dark; ctx.globalAlpha = 0.42; ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.18; ctx.fillRect(x + 4, 0, 2, h);
      ctx.globalAlpha = 1;
    }
    const rng = mulberry32(12);
    grunge(ctx, w, h, rng, 60, ['rgba(20,50,56,0.12)', 'rgba(220,240,235,0.10)'], 18);
  }, { repeat: [2, 2] });
}

function mistTexture() {
  return canvasTexture(256, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(0.45, 'rgba(244,252,250,0.45)');
    g.addColorStop(1, 'rgba(240,250,248,0)');
    ctx.fillStyle = g;
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(1, 0.42); ctx.beginPath(); ctx.arc(0, 0, w / 2, 0, TAU); ctx.fill(); ctx.restore();
  }, { aniso: 4 });
}

function foamTexture() {
  return canvasTexture(256, 256, (ctx, w, h) => {
    const rng = mulberry32(55);
    ctx.clearRect(0, 0, w, h);
    const c = w / 2;
    for (let i = 0; i < 46; i++) {
      const a = rng() * TAU;
      const rr = c * (0.5 + rng() * 0.38);
      const x = c + Math.cos(a) * rr, y = c + Math.sin(a) * rr * 0.9;
      const r = 6 + rng() * 20;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,252,0.92)'); g.addColorStop(0.6, 'rgba(246,255,252,0.55)'); g.addColorStop(1, 'rgba(240,255,250,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    // inner broken ring
    ctx.strokeStyle = 'rgba(255,255,250,0.9)'; ctx.lineWidth = 7;
    for (let k = 0; k < 14; k++) {
      const a0 = (k / 14) * TAU + rng() * 0.2, a1 = a0 + 0.22 + rng() * 0.2;
      ctx.beginPath(); ctx.arc(c, c * 0.97, c * 0.55 + (rng() - 0.5) * 12, a0, a1); ctx.stroke();
    }
  }, { aniso: 4 });
}

/* ================================================================== sky */
function buildSky(S) {
  const scene = S.scene;
  scene.fog = new THREE.Fog(0xd8efee, 52, 135);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: S.U.time, uSun: S.U.sun },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform float uSun;
      varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
      }
      float fbm(vec2 p){
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(11.3, 7.1); a *= 0.5; }
        return v;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 cH = vec3(0.85, 0.91, 0.86);
        vec3 cL = vec3(0.40, 0.69, 0.77);
        vec3 cT = vec3(0.16, 0.46, 0.66);
        vec3 col = mix(cH, cL, smoothstep(0.455, 0.64, h));
        col = mix(col, cT, smoothstep(0.58, 0.97, h));
        // sun glow
        vec3 sunDir = normalize(vec3(0.52, 0.74, 0.42));
        float sd = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.80, 0.52) * (pow(sd, 220.0) * 0.9 + pow(sd, 14.0) * 0.26 + pow(sd, 3.0) * 0.06) * (0.65 + 0.35 * uSun);
        // high thin clouds (projected plane)
        float yUp = max(d.y, 0.035);
        vec2 cuv = d.xz / (yUp + 0.32);
        cuv = cuv * 0.75 + vec2(uTime * 0.010, uTime * 0.006) + vec2(3.1, 1.7);
        float n = fbm(cuv * 1.25);
        float n2 = fbm(cuv * 2.7 + vec2(9.0, 3.0) - uTime * 0.012);
        float cl = smoothstep(0.47, 0.70, n * 0.72 + n2 * 0.28);
        cl *= smoothstep(0.002, 0.1, d.y) * (0.55 + 0.45 * smoothstep(0.95, 0.35, d.y));
        vec3 cloudCol = mix(vec3(0.88, 0.93, 0.92), vec3(0.98, 0.97, 0.91), smoothstep(0.0, 0.6, sd));
        col = mix(col, cloudCol, cl * 0.68);
        // broad soft water-colour cloud banks drifting slowly behind the harbour
        float nb = fbm(cuv * 0.62 + vec2(-1.7, 4.2) - uTime * 0.007);
        float bank = smoothstep(0.43, 0.69, nb) * smoothstep(0.025, 0.16, d.y) * (0.45 + 0.55 * smoothstep(0.85, 0.32, d.y));
        vec3 bankCol = mix(vec3(0.90, 0.955, 0.935), vec3(0.995, 0.985, 0.935), smoothstep(0.0, 0.65, sd));
        col = mix(col, bankCol, bank * 0.46);
        // horizon haze
        float haze = smoothstep(0.522, 0.495, h) * smoothstep(0.484, 0.500, h);
        col = mix(col, vec3(0.88, 0.94, 0.90), haze * 0.7);
        // distant sea band below the horizon
        float sea = smoothstep(0.502, 0.492, h);
        vec3 seaCol = mix(vec3(0.72, 0.87, 0.86), vec3(0.44, 0.71, 0.77), smoothstep(0.50, 0.36, h));
        col = mix(col, seaCol, sea * 0.92);
        col = mix(col, vec3(0.80, 0.90, 0.88), smoothstep(0.32, 0.16, h) * 0.65);
        // hazy distant islands sitting on the horizon
        float az = atan(d.z, d.x);
        float isl = smoothstep(0.52, 0.68, fbm(vec2(az * 1.7 + 4.3, 2.0)));
        isl *= smoothstep(0.500, 0.507, h) * smoothstep(0.535, 0.508, h);
        col = mix(col, vec3(0.55, 0.73, 0.76), isl * 0.55);
        // soft sea sparkle band just below the horizon
        float sparkle = smoothstep(0.56, 0.86, fbm(vec2(az * 9.0, h * 120.0 + uTime * 0.03))) * smoothstep(0.498, 0.488, h) * smoothstep(0.455, 0.482, h);
        col += vec3(0.20, 0.20, 0.16) * sparkle * 0.55;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(150, 40, 24), skyMat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  // soft sun sprite
  const sunTex = canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,250,226,1)'); g.addColorStop(0.12, 'rgba(255,240,196,0.95)');
    g.addColorStop(0.3, 'rgba(255,224,160,0.42)'); g.addColorStop(0.6, 'rgba(255,220,160,0.10)'); g.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, opacity: 0.95 }));
  sunSprite.position.copy(W.sunDir).multiplyScalar(118);
  sunSprite.scale.set(46, 46, 1);
  sunSprite.renderOrder = -9;
  scene.add(sunSprite);
  S.sunSprite = sunSprite;

  // 3d cartoon clouds far away
  const cloudMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fbfaf2'), transparent: true, opacity: 0.86, depthWrite: false, fog: false });
  const cloudMat2 = new THREE.MeshBasicMaterial({ color: new THREE.Color('#eef8f7'), transparent: true, opacity: 0.75, depthWrite: false, fog: false });
  const cloudGeo = new THREE.SphereGeometry(1, 12, 8);
  const clouds = addGroup(scene, 'clouds');
  const cloudDefs = [
    [-26, 16, -34, 6.5], [17, 19, -45, 8.5], [-44, 15, -6, 7], [38, 18, -12, 6.2], [-6, 23, -60, 9], [54, 22, -42, 8],
  ];
  const cloudAnims = [];
  cloudDefs.forEach(([x, y, z, s], ci) => {
    const g = addGroup(clouds, 'cloud');
    g.position.set(x, y, z);
    const rng = mulberry32(900 + ci);
    const n = 5 + (ci % 2);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(cloudGeo, i % 2 ? cloudMat2 : cloudMat);
      m.position.set((i - n / 2) * s * 0.55 + (rng() - 0.5) * s * 0.3, (rng() - 0.5) * s * 0.18, (rng() - 0.5) * s * 0.4);
      m.scale.set(s * (0.55 + rng() * 0.45), s * (0.22 + rng() * 0.14), s * (0.4 + rng() * 0.25));
      g.add(m);
    }
    cloudAnims.push({ g, x0: x, speed: 0.28 + ci * 0.05, y, z });
  });
  S.updaters.push((t) => {
    for (const c of cloudAnims) {
      c.g.position.x = ((c.x0 + t * c.speed + 70) % 140) - 70;
    }
  });

  // lights
  const hemi = new THREE.HemisphereLight(0xe6f6ff, 0x377a84, 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.55);
  sun.position.copy(W.sunDir).multiplyScalar(36).add(new THREE.Vector3(0, 0, 0));
  sun.target.position.set(0, 0.5, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -15; sc.right = 15; sc.top = 15; sc.bottom = -15; sc.near = 4; sc.far = 75;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.2;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0x9bd4e4, 0.52);
  fill.position.set(-14, 9, -8);
  scene.add(fill);
  S.lights = { hemi, sun, fill, sunBase: 2.55, hemiBase: 1.3, fillBase: 0.52, sunDir: W.sunDir };
}

/* ================================================================== base + quay */
function buildBase(S) {
  const scene = S.scene;
  const base = addGroup(scene, 'base');
  const top = W.quayTop, bot = W.baseBottom;
  const quayTopTex = quayTopTexture();
  const topMat = toon('#ffffff', { map: quayTopTex, unique: true });
  const crossMat = toon('#ffffff', { map: crossSectionTexture(), unique: true });
  const wallTex = quayWallTexture();
  const wallMat = toon('#ffffff', { map: wallTex, unique: true });
  const stoneMat = toon('#ffffff', { map: stoneTexture(), unique: true });

  // ---- plinth
  const plinthMat = toon('#e7dcc6');
  const plinth = addBox(base, 20.34, 0.24, 20.34, plinthMat, 0, bot - 0.12, 0, { outline: 0.03, ink: '#6d6a58', inkOpacity: 0.5 });
  addEdges(plinth, 20, '#6c6652', 0.6);
  const plinthTop = toon('#d6c8ac');
  addBox(base, 20.22, 0.05, 20.22, plinthTop, 0, bot - 0.015, 0, { cast: false });
  // brass plaque on front of plinth
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.72), basic('#ffffff', { map: plaqueTexture() }));
  plaque.position.set(0.2, bot - 0.125, 10.345);
  base.add(plaque);

  // ---- quay blocks (side cross-section)
  const topY = top - 0.012, botY = bot;
  const fgH = topY - botY, leftH = topY - botY;
  const fg = addBox(base, 20, fgH, 6, crossMat, 0, (topY + botY) / 2, 7, { cast: true, receive: true });
  const lg = addBox(base, 6, leftH, 14, crossMat, -7, (topY + botY) / 2, -3, { cast: true, receive: true });
  // keep cross-section crisp ink
  addEdges(fg, 25, '#37575c', 0.55);
  addEdges(lg, 25, '#37575c', 0.55);

  // ---- quay top surface (global UV mapped)
  const quads = [
    [-10, 10, 4, 10],
    [-10, -4, -10, 4],
  ];
  for (const [x0, x1, z0, z1] of quads) {
    const geo = new THREE.BufferGeometry();
    const y = top + 0.001;
    const pos = new Float32Array([
      x0, y, z0, x0, y, z1, x1, y, z1,
      x0, y, z0, x1, y, z1, x1, y, z0,
    ]);
    const uv = new Float32Array([
      (x0 + 10) / 20, (z0 + 10) / 20, (x0 + 10) / 20, (z1 + 10) / 20, (x1 + 10) / 20, (z1 + 10) / 20,
      (x0 + 10) / 20, (z0 + 10) / 20, (x1 + 10) / 20, (z1 + 10) / 20, (x1 + 10) / 20, (z0 + 10) / 20,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, topMat);
    m.receiveShadow = true;
    m.castShadow = false;
    base.add(m);
  }

  // ---- water-facing quay walls (detailed)
  // front quay wall at z = 4, facing -z, x in [-4, 10]
  {
    const geo = new THREE.BufferGeometry();
    const x0 = -4, x1 = 10, z = 3.992, y0 = -1.9, y1 = top - 0.005;
    const pos = new Float32Array([
      x1, y0, z, x0, y0, z, x0, y1, z,
      x1, y0, z, x0, y1, z, x1, y1, z,
    ]);
    const uv = new Float32Array([1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1]);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, wallMat);
    m.receiveShadow = true;
    base.add(m);
  }
  // left quay wall at x = -4, facing +x, z in [-10, 4]
  {
    const geo = new THREE.BufferGeometry();
    const z0 = -10, z1 = 4, x = -3.992, y0 = -1.9, y1 = top - 0.005;
    const pos = new Float32Array([
      x, y0, z0, x, y0, z1, x, y1, z1,
      x, y0, z0, x, y1, z1, x, y1, z0,
    ]);
    const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, wallMat);
    m.receiveShadow = true;
    base.add(m);
  }
  // concrete kerb along the L-shaped edge (raised lip)
  const kerbMat = toon('#cbd4cf');
  addBox(base, 4.0, 0.09, 0.22, kerbMat, -1.95, top + 0.045, 3.93, { edges: 35, inkOpacity: 0.4 });
  addBox(base, 6.07, 0.09, 0.22, kerbMat, 4.985, top + 0.045, 3.93, { edges: 35, inkOpacity: 0.4 });
  addBox(base, 0.22, 0.09, 13.94, kerbMat, -3.93, top + 0.045, -2.96, { edges: 35, inkOpacity: 0.4 });

  // ---- hill land block (right-back corner)
  const landMat = toon('#ffffff', { map: landCrossTexture(), unique: true });
  const land = addBox(base, 4.6, 2.9, 4.3, landMat, 7.7, -0.95, -7.85, {});
  addEdges(land, 25, '#3b5a5d', 0.5);

  // ---- front cross-section detail overlay (slightly in front of block face)
  const frontCross = canvasTexture(1024, 192, (ctx, w, h) => {
    const rng = mulberry32(31);
    ctx.fillStyle = '#c3cec8'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dbe1db'; ctx.fillRect(0, 0, w, 22);
    for (let b = 0; b < 3; b++) {
      const y0 = 24 + b * 52;
      ctx.fillStyle = ['#b4c1bc', '#a8b6b2', '#98a8a5'][b]; ctx.fillRect(0, y0, w, 50);
      ctx.fillStyle = 'rgba(60,84,86,0.35)'; ctx.fillRect(0, y0, w, 2);
    }
    for (let i = 0; i < 380; i++) {
      const x = rng() * w, y = 26 + rng() * (h - 30), r = 1.4 + rng() * 4;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(232,238,229,0.32)' : 'rgba(78,100,100,0.32)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, TAU); ctx.fill();
    }
    for (let x = 0; x < w; x += 132) { ctx.fillStyle = 'rgba(52,76,80,0.35)'; ctx.fillRect(x, 24, 3, h); }
    const g = ctx.createLinearGradient(0, 110, 0, h);
    g.addColorStop(0, 'rgba(40,72,78,0)'); g.addColorStop(1, 'rgba(36,64,72,0.32)');
    ctx.fillStyle = g; ctx.fillRect(0, 110, w, h - 110);
    // faded stencilled harbour name + wave crest on the base side
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctext(ctx, '潮見漁港', 352, 80, `900 78px "Yu Mincho", "Yu Gothic", serif`, '#2c5862');
    ctext(ctx, 'SHIOMI  HARBOR', 352, 126, '700 22px Georgia, serif', '#3f6a70');
    ctx.strokeStyle = '#2c5862'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let x = 40; x <= 222; x += 10) {
        const yy = 68 + k * 18 + Math.sin(x * 0.09 + k * 1.4) * 7;
        if (x === 40) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#d77f48';
    ctx.beginPath(); ctx.arc(132, 62, 20, 0, TAU); ctx.fill();
    ctx.restore();
    // peeling paint wear over the stencil
    for (let i = 0; i < 120; i++) {
      const x = 30 + rng() * 640, y = 28 + rng() * 140, r = 2 + rng() * 12;
      ctx.fillStyle = 'rgba(190,202,196,0.79)';
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.5, rng() * 3, 0, TAU); ctx.fill();
    }
    // water-level gauge strip
    ctx.fillStyle = 'rgba(232,238,228,0.8)'; ctx.fillRect(878, 36, 34, 144);
    ctx.strokeStyle = 'rgba(58,88,92,0.75)'; ctx.lineWidth = 3; ctx.strokeRect(878, 36, 34, 144);
    for (let i = 0; i <= 12; i++) {
      const yy = 40 + i * 11.3;
      ctx.fillStyle = 'rgba(48,78,84,0.82)';
      ctx.fillRect(878, yy, i % 3 === 0 ? 22 : 12, 3);
    }
    ctx.save(); ctx.translate(928, 50); ctx.rotate(0); ctx.fillStyle = 'rgba(52,82,88,0.8)';
    ctext(ctx, 'T.P. +1.20', 0, 0, '700 15px Consolas, monospace', 'rgba(52,82,88,0.85)', 'left');
    ctext(ctx, '±0.00', 0, 62, '700 15px Consolas, monospace', 'rgba(52,82,88,0.8)', 'left');
    ctext(ctx, '-1.20', 0, 126, '700 15px Consolas, monospace', 'rgba(52,82,88,0.8)', 'left');
    ctx.restore();
    // form-tie holes & rust drips
    for (let i = 0; i < 26; i++) {
      const x = 40 + rng() * (w - 80), y = 30 + rng() * 130;
      ctx.fillStyle = 'rgba(70,94,96,0.55)'; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fill();
      const gr = ctx.createLinearGradient(0, y, 0, y + 28);
      gr.addColorStop(0, 'rgba(146,84,46,0.5)'); gr.addColorStop(1, 'rgba(146,84,46,0)');
      ctx.fillStyle = gr; ctx.fillRect(x - 1.5, y, 3.5, 28);
    }
  }, { aniso: 8 });
  const frontStripe = new THREE.Mesh(new THREE.PlaneGeometry(20, 3.6), toon('#ffffff', { map: frontCross, unique: true }));
  frontStripe.position.set(0, (top + bot) / 2, 10.006);
  base.add(frontStripe);
  // the same weathered cut-section treatment on the left and rear quay faces
  {
    const leftFace = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.6), frontStripe.material);
    leftFace.position.set(-10.006, (top + bot) / 2, -3);
    leftFace.rotation.y = -Math.PI / 2;
    base.add(leftFace);
    const rearFace = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.6), frontStripe.material);
    rearFace.position.set(-7, (top + bot) / 2, -10.006);
    rearFace.rotation.y = Math.PI;
    base.add(rearFace);
  }
  addBox(base, 20.06, 0.1, 0.06, toon('#eef1ea'), 0, top - 0.03, 10.01, { cast: false });
  addBox(base, 20.06, 0.1, 0.06, toon('#8aa3a1'), 0, top - 0.12, 10.01, { cast: false });
  // two vertical service pipes on the cut base
  for (const px of [-7.15, 6.7]) {
    addCyl(base, 0.07, 0.07, 3.0, 9, toon('#6f8d8f'), px, -0.85, 10.075, { outline: 0.016 });
    for (const py of [0.75, -0.5, -1.85]) addBox(base, 0.26, 0.09, 0.09, toon('#4c6c70'), px, py, 10.07, { edges: 30, inkOpacity: 0.6 });
    addCyl(base, 0.095, 0.095, 0.1, 9, toon('#54777b'), px, -2.32, 10.075, { outline: 0.014 });
  }

  // thin ink line on base top edges
  S.world = { base, topMat, wallMat, stoneMat, crossMat };
}

/* ================================================================== hill & houses & trees */
function moundHeightA(x, z) {
  const dx = (x - 8.15) / 1.86, dz = (z + 8.15) / 1.86;
  const q = 1 - dx * dx - dz * dz;
  return q > 0 ? 0.35 + 1.9 * Math.sqrt(q) : 0.48;
}
function moundHeightB(x, z) {
  const dx = (x - 6.86) / 1.31, dz = (z + 6.9) / 1.12;
  const q = 1 - dx * dx - dz * dz;
  return q > 0 ? 0.3 + 1.12 * Math.sqrt(q) : 0.48;
}
function hillY(x, z) {
  return Math.max(0.48, moundHeightA(x, z), moundHeightB(x, z));
}

function buildMinka(S, opts) {
  const { w = 1.55, d = 1.05, wallH = 0.74, roofH = 0.56, wallColor = '#f1ead8', roofColor = '#4d777c', base = '#9d9483', glow = true } = opts;
  const g = new THREE.Group();
  const roofTex = roofTileTexture(roofColor, '#2e545d');
  const roofMat = toon('#ffffff', { map: roofTex, unique: true });
  const wallMat = toon(wallColor);
  const woodMat = toon('#7c5a3f');
  const darkMat = toon('#3a4c50');
  const stoneBase = addBox(g, w + 0.14, 0.16, d + 0.14, toon(base), 0, 0.08, 0, { edges: 35, inkOpacity: 0.55 });
  // main wall
  addBox(g, w, wallH, d, wallMat, 0, 0.16 + wallH / 2, 0, { edges: 35, inkOpacity: 0.6 });
  // dark timber wainscot + beams
  addBox(g, w + 0.02, 0.2, d + 0.02, woodMat, 0, 0.16 + 0.1, 0, { cast: false });
  for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05]) {
    addBox(g, 0.055, wallH, 0.045, woodMat, x, 0.16 + wallH / 2, d / 2 + 0.01, { cast: false });
    addBox(g, 0.055, wallH, 0.045, woodMat, x, 0.16 + wallH / 2, -d / 2 - 0.01, { cast: false });
  }
  addBox(g, w + 0.04, 0.055, 0.05, woodMat, 0, 0.16 + wallH - 0.06, d / 2 + 0.015, { cast: false });
  // gable triangles
  const triShape = new THREE.Shape();
  triShape.moveTo(-w / 2, 0); triShape.lineTo(w / 2, 0); triShape.lineTo(0, roofH * 0.96); triShape.lineTo(-w / 2, 0);
  for (const zz of [d / 2, -d / 2]) {
    const tri = new THREE.Mesh(new THREE.ShapeGeometry(triShape), toon(wallColor, { side: THREE.DoubleSide }));
    tri.position.set(0, 0.16 + wallH, zz);
    g.add(tri);
  }
  // roof slabs
  const over = 0.18;
  const slope = Math.sqrt((w / 2) * (w / 2) + roofH * roofH);
  const ang = Math.atan2(roofH, w / 2);
  for (const s of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(slope + over, 0.07, d + over * 1.8), roofMat);
    slab.position.set(s * (w / 4 + over * 0.18), 0.16 + wallH + roofH / 2 + 0.035 + 0.01, 0);
    slab.rotation.z = -s * ang;
    slab.castShadow = true; slab.receiveShadow = true;
    addEdges(slab, 35, '#193a42', 0.7);
    g.add(slab);
  }
  addBox(g, 0.1, 0.09, d + over * 1.95, darkMat, 0, 0.16 + wallH + roofH + 0.06, 0, { edges: 35 });
  // ridge end caps
  for (const zz of [d / 2 + over * 0.95, -d / 2 - over * 0.95]) {
    addBox(g, 0.16, 0.13, 0.1, darkMat, 0, 0.16 + wallH + roofH + 0.06, zz, { edges: 30 });
  }
  // windows: warm shoji / dark frames
  const winMat = basic(glow ? '#ffe3a2' : '#35576a');
  const winMat2 = basic(glow ? '#ffd98c' : '#2f4e62');
  const addWin = (x, y, z, ww, wh, mat = winMat, face = 'front') => {
    addBox(g, ww + 0.07, wh + 0.07, 0.03, darkMat, x, y, z, { cast: false });
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), mat);
    pane.position.set(x, y, face === 'front' ? z + 0.02 : (face === 'back' ? z - 0.02 : z));
    if (face === 'back') pane.rotation.y = Math.PI;
    if (face === 'sideX') { pane.rotation.y = face === 'sideX' ? Math.PI / 2 : 0; pane.position.x += 0.02; }
    g.add(pane);
    // lattice
    for (let i = 1; i < 3; i++) addBox(g, 0.022, wh, 0.03, woodMat, x - ww / 2 + (ww * i) / 3, y, face === 'front' ? z + 0.035 : z - 0.035, { cast: false });
    addBox(g, ww, 0.022, 0.03, woodMat, x, y, face === 'front' ? z + 0.035 : z - 0.035, { cast: false });
  };
  addWin(-w * 0.22, 0.16 + wallH * 0.55, d / 2 + 0.02, w * 0.3, wallH * 0.4, winMat);
  addWin(w * 0.24, 0.16 + wallH * 0.55, d / 2 + 0.02, w * 0.22, wallH * 0.38, winMat2);
  // side window
  addBox(g, 0.03, wallH * 0.36 + 0.06, 0.3 + 0.06, darkMat, -w / 2 - 0.015, 0.16 + wallH * 0.56, 0.05, { cast: false });
  const paneS = new THREE.Mesh(new THREE.PlaneGeometry(0.3, wallH * 0.36), winMat);
  paneS.rotation.y = -Math.PI / 2; paneS.position.set(-w / 2 - 0.035, 0.16 + wallH * 0.56, 0.05); g.add(paneS);
  // door
  addBox(g, 0.28, 0.42, 0.035, toon('#5c4634'), w * 0.02, 0.16 + 0.21, d / 2 + 0.025, { cast: false });
  addBox(g, 0.34, 0.045, 0.09, darkMat, w * 0.02, 0.16 + 0.44, d / 2 + 0.03, { cast: false });
  // small eave over door
  const eave = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.26), toon('#41656c'));
  eave.position.set(w * 0.02, 0.16 + 0.54, d / 2 + 0.12); eave.rotation.x = 0.22; eave.castShadow = true; g.add(eave);
  // little chimney
  addBox(g, 0.11, 0.34, 0.11, toon('#95a09a'), w * 0.28, 0.16 + wallH + roofH * 0.55, -d * 0.18, { edges: 30 });
  addBox(g, 0.15, 0.05, 0.15, darkMat, w * 0.28, 0.16 + wallH + roofH * 0.55 + 0.19, -d * 0.18, { edges: 30 });
  // small AC unit / crate / plant near door
  addBox(g, 0.22, 0.16, 0.16, toon('#e4e5da'), w * 0.36, 0.16 + 0.08, d / 2 + 0.14, { edges: 30 });
  // tiny lantern
  if (glow) {
    addBox(g, 0.035, 0.12, 0.035, darkMat, -w * 0.34, 0.16 + 0.5, d / 2 + 0.06, { cast: false });
    const lm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), basic('#ffe8b0'));
    lm.position.set(-w * 0.34, 0.16 + 0.58, d / 2 + 0.06); g.add(lm);
  }
  return g;
}

function buildTree(S, x, z, scale = 1, variant = 0) {
  const y = hillY(x, z);
  const g = new THREE.Group();
  g.position.set(x, y - 0.04, z);
  const rng = mulberry32(300 + variant * 17 + Math.floor(x * 10));
  const trunkMat = toon('#7a5940');
  const trunk = addCyl(g, 0.055 * scale, 0.09 * scale, 0.85 * scale, 7, trunkMat, 0, 0.42 * scale, 0, { outline: 0.02, outline: undefined });
  // a couple of branches
  for (let i = 0; i < 2; i++) {
    const br = addCyl(g, 0.028 * scale, 0.04 * scale, 0.4 * scale, 5, trunkMat, (i ? -1 : 1) * 0.12 * scale, 0.72 * scale, 0.02 * scale, { rotZ: (i ? -1 : 1) * 0.6 });
  }
  const greens = [
    ['#3f8d72', '#59a97c', '#86c98c'],
    ['#3a876b', '#68b07c', '#96d28f'],
    ['#4a9472', '#75b984', '#a5d998'],
  ][variant % 3];
  const blobs = [
    [0, 1.18, 0, 0.46, 0.38, 0.44, 0],
    [-0.32, 1.02, 0.08, 0.34, 0.3, 0.33, 0],
    [0.33, 1.08, -0.06, 0.35, 0.31, 0.34, 1],
    [0.06, 1.02, 0.3, 0.3, 0.27, 0.28, 1],
    [-0.08, 1.4, -0.1, 0.32, 0.27, 0.3, 2],
    [0.24, 1.3, 0.22, 0.25, 0.22, 0.24, 2],
  ];
  for (const [bx, by, bz, sx, sy, sz, ci] of blobs) {
    const mat = toon(greens[ci]);
    addSphere(g, 1, mat, bx * scale, by * scale, bz * scale, {
      sx: sx * scale, sy: sy * scale, sz: sz * scale, ws: 12, hs: 8, outline: 0.034, cast: true, receive: true,
    });
  }
  // dark inner branches to make canopy read nicely
  g.rotation.y = rng() * TAU;
  S.scene.add(g);
  S.swayTrees.push({ g, phase: rng() * TAU, baseRotZ: 0, baseRotX: 0, amp: 0.035 + rng() * 0.02, pos: new THREE.Vector3(x, y, z) });
  S.markReflect(g);
  return g;
}

function buildHill(S) {
  const scene = S.scene;
  const hill = addGroup(scene, 'hill');
  S.hill = hill;
  const rockMat = toon('#a9b8b4');
  const rockDark = toon('#8fa3a0');
  const mossMat = toon('#6fa47b');
  const rng = mulberry32(501);

  // stone sea wall along water-facing sides of the hill land block
  const stoneMat = onestoneMat();
  function onestoneMat() {
    return toon('#ffffff', { map: stoneTexture(), unique: true });
  }
  // left face x=5.4 from z -10..-5.7, facing -x
  for (let i = 0; i < 6; i++) {
    const z = -9.7 + i * 0.7;
    const h = 1.75 + (i % 2) * 0.12;
    addBox(hill, 0.34, h, 0.68, stoneMat, 5.28 - (i % 2) * 0.05, 0.92 - h / 2 + 0.4, z, { edges: 35, inkOpacity: 0.55, rotY: (rng() - 0.5) * 0.08 });
  }
  // front face z=-5.7 from x 5.4..10
  for (let i = 0; i < 6; i++) {
    const x = 5.72 + i * 0.76;
    const h = 1.7 + ((i + 1) % 2) * 0.14;
    addBox(hill, 0.74, h, 0.34, stoneMat, x, 0.9 - h / 2 + 0.42, -5.58 + (i % 2) * 0.05, { edges: 35, inkOpacity: 0.55, rotY: (rng() - 0.5) * 0.07 });
  }
  // top terrace slabs behind sea wall
  addBox(hill, 4.5, 0.26, 4.2, toon('#8eb07d'), 7.7, 0.72, -7.82, { cast: false, receive: true });

  // mounds
  const moundMatA = toon('#7fba83');
  const moundMatB = toon('#6fa97c');
  const moundMatC = toon('#8bc38a');
  addSphere(hill, 1, moundMatB, 6.86, 0.3, -6.9, { sx: 1.31, sy: 1.12, sz: 1.12, ws: 24, hs: 14, outline: 0.045 });
  addSphere(hill, 1, moundMatA, 8.15, 0.35, -8.15, { sx: 1.86, sy: 1.9, sz: 1.86, ws: 28, hs: 16, outline: 0.045 });
  addSphere(hill, 1, moundMatC, 9.0, 0.4, -9.0, { sx: 1.0, sy: 1.5, sz: 1.0, ws: 18, hs: 12, outline: 0.04 });
  // mossy boulders & bushes on slopes
  for (let i = 0; i < 9; i++) {
    const a = rng() * TAU, rr = 0.9 + rng() * 0.7;
    const x = clamp(8.1 + Math.cos(a) * rr * 1.4, 5.95, 9.7), z = clamp(-8.1 + Math.sin(a) * rr * 1.4, -9.8, -6.2);
    const y = hillY(x, z);
    addSphere(hill, 1, toon(rng() < 0.5 ? '#7db882' : '#6aa47a'), x, y - 0.06, z, { sx: 0.4 + rng() * 0.3, sy: 0.3 + rng() * 0.2, sz: 0.4 + rng() * 0.3, ws: 10, hs: 7, outline: 0.028 });
  }
  for (let i = 0; i < 5; i++) {
    const x = 5.75 + rng() * 0.9, z = -6.5 - rng() * 2.4;
    addBox(hill, 0.32 + rng() * 0.25, 0.3 + rng() * 0.2, 0.3 + rng() * 0.2, rng() < 0.5 ? rockMat : rockDark,
      x, 0.82 + rng() * 0.2, z, { edges: 28, rotY: rng() * 2 });
  }

  // houses
  const h1 = buildMinka(S, { w: 1.55, d: 1.05, wallH: 0.72, roofH: 0.54, wallColor: '#f3ecda', roofColor: '#4f7a80' });
  h1.position.set(7.05, 1.84, -8.55);
  h1.rotation.y = -0.06;
  hill.add(h1);
  S.markReflect(h1);

  const h2 = buildMinka(S, { w: 1.42, d: 1.0, wallH: 0.68, roofH: 0.52, wallColor: '#efe2c8', roofColor: '#547d7c' });
  h2.position.set(9.02, 1.78, -8.98);
  h2.rotation.y = -0.3;
  hill.add(h2);
  S.markReflect(h2);

  const h3 = buildMinka(S, { w: 1.22, d: 0.9, wallH: 0.64, roofH: 0.48, wallColor: '#f4ead7', roofColor: '#5b8384' });
  h3.position.set(6.5, 1.28, -6.98);
  h3.rotation.y = 0.16;
  hill.add(h3);
  S.markReflect(h3);

  // little torii / gateway? a small red postbox near h3 adds a warm accent
  const post = addGroup(hill, 'postbox');
  post.position.set(7.68, hillY(7.68, -7.45), -7.45);
  addCyl(post, 0.085, 0.085, 0.42, 10, toon('#cf5148'), 0, 0.21, 0, { outline: 0.018 });
  addSphere(post, 0.11, toon('#cf5148'), 0, 0.43, 0, { sy: 0.6, ws: 12, hs: 8, outline: 0.016 });
  addBox(post, 0.15, 0.03, 0.02, toon('#3a2a20'), 0, 0.3, 0.09, { cast: false });
  S.markReflect(post);

  // hydrangeas in bloom along the lane (a small rainy-season accent on the hillside)
  {
    const leafCols = ['#6aad80', '#79ba8c', '#5f9f76'];
    const bloomCols = ['#7f9fea', '#a98fe0', '#f0e2f7', '#6f93dd', '#c9a5e6', '#8fb6f2', '#d7a8cf'];
    const clumps = [[8.62, -6.3, 1.15, 0], [7.12, -6.18, 1.0, 1], [8.75, -7.55, 0.92, 2], [6.02, -6.45, 0.88, 3], [9.35, -6.55, 0.95, 4], [6.15, -9.18, 0.95, 5], [8.4, -8.15, 0.82, 6]];
    clumps.forEach(([cx2, cz2, sc, ci]) => {
      const g = addGroup(hill, 'hydrangea');
      g.position.set(cx2, hillY(cx2, cz2) + 0.02, cz2);
      const r2 = mulberry32(311 + ci * 13);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + ci;
        addSphere(g, 0.42 * sc, toon(leafCols[(i + ci) % leafCols.length]), Math.cos(a) * 0.22 * sc, 0.22 * sc, Math.sin(a) * 0.22 * sc, { sx: 1.3, sy: 0.88, sz: 1.2, ws: 10, hs: 7, outline: 0.026 });
      }
      const nb = 8 + (ci % 2);
      for (let i = 0; i < nb; i++) {
        const a = (i / nb) * TAU + r2() * 0.6;
        const rr = (0.17 + r2() * 0.17) * sc;
        const col = bloomCols[Math.floor(r2() * bloomCols.length)];
        addSphere(g, (0.15 + r2() * 0.055) * sc, toon(col), Math.cos(a) * rr, (0.44 + r2() * 0.14) * sc, Math.sin(a) * rr - 0.03 * sc, { ws: 9, hs: 7, outline: 0.022 });
      }
    });
    // uneven stepping stones linking the three houses
    const slabMat = toon('#b7c0b8');
    const slabs = [[7.22, -7.86], [7.42, -7.6], [7.78, -7.5], [8.02, -7.78], [7.92, -8.08], [7.52, -8.22], [6.3, -7.62], [6.68, -7.66]];
    slabs.forEach(([sx2, sz2], i) => {
      addBox(hill, 0.27 + (i % 2) * 0.06, 0.055, 0.22 + (i % 3) * 0.02, slabMat, sx2, hillY(sx2, sz2) + 0.036, sz2, { rotY: i * 0.7, edges: 24, inkOpacity: 0.35, cast: false });
    });
  }

  // trees
  buildTree(S, 5.98, -8.25, 1.15, 0);
  buildTree(S, 9.58, -7.72, 1.02, 1);
  buildTree(S, 8.18, -9.62, 1.22, 2);
  buildTree(S, 9.3, -6.95, 0.8, 0);
  buildTree(S, 5.8, -6.15, 0.8, 1);
  buildTree(S, 7.95, -7.0, 0.86, 2);
  // the hillside, its flowers and stones also feed the colour-block reflections in the basin
  S.markReflect(hill);
}

/* ================================================================== breakwater, lighthouse, tetrapods */
function tetrapodGeometry() {
  const geos = [];
  const dirs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
  for (const d of dirs) {
    const v = new THREE.Vector3(...d).normalize();
    const leg = new THREE.CylinderGeometry(0.088, 0.195, 0.62, 8, 1);
    leg.translate(0, 0.31, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
    leg.applyMatrix4(m);
    geos.push(leg);
  }
  addSphereArr(geos);
  return mergeGeos(geos);
}
function addSphereArr(geos) {
  const core = new THREE.SphereGeometry(0.195, 9, 7);
  geos.push(core);
}

function buildBreakwater(S) {
  const scene = S.scene;
  const bw = addGroup(scene, 'breakwater');
  S.breakwater = bw;
  const topMat = toon('#cfd7d2');
  const sideMat = toon('#ffffff', { map: crossSectionTexture(), unique: true });
  // main pier box from x -4 .. -1.45
  const body = addBox(bw, 2.6, 2.9, 1.16, sideMat, -2.7, -0.42, -6.4, {});
  addBox(bw, 2.6, 0.1, 1.16, topMat, -2.7, 1.02, -6.4, { edges: 30, inkOpacity: 0.55 });
  // end platform box
  addBox(bw, 1.5, 2.9, 1.5, sideMat, -1.52, -0.42, -6.4, {});
  addBox(bw, 1.5, 0.1, 1.5, topMat, -1.52, 1.02, -6.4, { edges: 30, inkOpacity: 0.55 });
  // low kerbs along the pier
  const kerb = toon('#bcc9c4');
  addBox(bw, 2.5, 0.24, 0.14, kerb, -2.72, 1.18, -6.94, { edges: 30, inkOpacity: 0.55 });
  addBox(bw, 2.2, 0.24, 0.14, kerb, -2.86, 1.18, -5.86, { edges: 30, inkOpacity: 0.55 });
  addBox(bw, 0.14, 0.24, 1.3, kerb, -0.82, 1.18, -6.42, { edges: 30, inkOpacity: 0.55 });
  // yellow-black hazard slab on edge of platform
  const hzTex = canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#e8c246'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2b3435';
    for (let i = -h; i < w + h; i += 44) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 22, 0); ctx.lineTo(i + 22 + h, h); ctx.lineTo(i + h, h); ctx.closePath(); ctx.fill(); }
    const rng = mulberry32(9);
    grunge(ctx, w, h, rng, 45, ['rgba(200,215,207,0.75)', 'rgba(90,100,98,0.4)'], 10);
  });
  const hz = addBox(bw, 1.42, 0.05, 0.16, toon('#ffffff', { map: hzTex, unique: true }), -1.52, 1.1, -5.7, { cast: false });
  // ladder on seaward wall
  const rustMat = toon('#8b5a3c');
  const ladder = addGroup(bw, 'ladder');
  ladder.position.set(-2.55, 0.1, -6.99);
  for (const x of [-0.18, 0.18]) addCyl(ladder, 0.024, 0.024, 1.9, 6, rustMat, x, 0.35, 0, { outline: 0.01 });
  for (let i = 0; i < 7; i++) addCyl(ladder, 0.02, 0.02, 0.4, 6, rustMat, 0, 1.22 - i * 0.26, 0, { rotZ: Math.PI / 2 });
  bw.add(ladder);
  // tyres hanging on harbour-side wall
  const tireMat = toon('#2b3538');
  for (const x of [-3.3, -2.2]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.075, 8, 16), tireMat);
    t.position.set(x, 0.35, -5.78); t.castShadow = true; addOutline(t, 0.016); bw.add(t);
  }

  // ---- tetrapods
  const tetraGroup = addGroup(bw, 'tetrapods');
  const tetraGeo = tetrapodGeometry();
  const tetraMats = [toon('#a7b9b4'), toon('#93a8a4'), toon('#b4c3be'), toon('#9fb2ad')];
  const tPositions = [
    [-1.18, 0.18, -7.02, 0.95, 0.3, 0.4, 1.05],
    [-0.78, 0.12, -7.08, 0.9, 0.8, 1.1, 0.95],
    [-1.82, 0.16, -7.05, 1.0, 1.9, 0.6, 1.1],
    [-0.62, 0.15, -6.55, 0.95, 2.4, 0.2, 1.0],
    [-0.6, 0.16, -6.02, 0.92, 0.6, 2.2, 0.98],
    [-0.95, 0.18, -5.66, 0.86, 1.2, 0.4, 0.9],
    [-2.42, 0.15, -7.05, 1.0, 2.8, 1.0, 1.02],
    [-3.12, 0.13, -7.02, 0.92, 0.2, 2.6, 0.96],
    [-3.68, 0.12, -7.05, 0.88, 1.4, 0.1, 0.9],
    [-0.78, 0.62, -6.92, 0.9, 1.2, 2.4, 0.95],
    [-1.62, 0.58, -7.02, 0.85, 2.0, 0.6, 0.9],
    [0.3, 0.14, -8.98, 0.85, 0.4, 1.2, 0.92],
    [5.62, 0.1, -5.22, 0.8, 1.9, 0.7, 0.9],
    [6.2, 0.12, -5.05, 0.8, 0.4, 2.2, 0.86],
    [-3.35, 0.2, -8.25, 0.95, 0.5, 1.4, 1.0],
    [-2.82, 0.22, -8.5, 0.88, 1.5, 0.5, 1.02],
    [-3.78, 0.18, -8.58, 0.86, 2.2, 0.9, 0.94],
    [-2.05, 0.16, -8.15, 0.82, 0.8, 1.9, 0.9],
  ];
  tPositions.forEach((p, i) => {
    const m = new THREE.Mesh(tetraGeo, tetraMats[i % tetraMats.length]);
    m.position.set(p[0], p[1], p[2]);
    m.rotation.set(p[4] + 0.2, p[5], p[6]);
    m.scale.setScalar(p[3]);
    m.castShadow = true; m.receiveShadow = true;
    addOutline(m, 0.024);
    tetraGroup.add(m);
  });
  S.markReflect(tetraGroup);
  S.tetraPositions = tPositions;

  // ---- foams around tetrapods / breakwater
  const foamMatTex = foamTexture();
  const foamDefs = [
    [-1.05, -7.18, 1.25, 0.0], [-0.45, -6.5, 1.1, 1.3], [-0.65, -5.78, 1.0, 2.4],
    [-1.95, -7.12, 1.3, 0.8], [-2.85, -7.08, 1.2, 3.0], [-3.62, -7.1, 1.1, 1.7],
    [0.28, -9.06, 0.95, 2.1], [5.85, -5.22, 1.0, 0.4], [6.28, -5.04, 0.85, 2.8],
    [1.25, -5.5, 0.8, 1.0],
    [-3.15, -8.3, 1.15, 0.6], [-3.72, -8.62, 1.0, 2.2],
  ];
  S.foams = [];
  const foamGeo = new THREE.PlaneGeometry(1, 1);
  foamGeo.rotateX(-Math.PI / 2);
  foamDefs.forEach(([x, z, s, ph], i) => {
    const mat = new THREE.MeshBasicMaterial({ map: foamMatTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const m = new THREE.Mesh(foamGeo, mat);
    m.position.set(x, 0.035 + i * 0.002, z);
    m.scale.setScalar(s * 0.86);
    m.renderOrder = 5;
    scene.add(m);
    S.foams.push({ m, phase: ph, base: s * 0.86, rate: 0.5 + (i % 3) * 0.12, pos: new THREE.Vector2(x, z), baseOp: 0.42 });
  });

  // ---- lighthouse
  const lh = addGroup(scene, 'lighthouse');
  lh.position.set(-1.55, 1.07, -6.4);
  S.lighthouseGroup = lh;
  const whiteMat = toon('#f4f1e4');
  const redMat = toon('#d25447');
  const darkTeal = toon('#233f46');
  addCyl(lh, 0.46, 0.5, 0.18, 12, toon('#9fb0ac'), 0, 0.09, 0, { outline: 0.02, edges: 35 });
  addCyl(lh, 0.42, 0.47, 0.14, 12, toon('#b8c5bf'), 0, 0.24, 0, { outline: 0.02 });
  const towerBase = 0.3;
  const bands = [
    [0.36, 0.39, 0.58, whiteMat], [0.33, 0.36, 0.48, redMat], [0.30, 0.33, 0.46, whiteMat],
    [0.275, 0.30, 0.42, redMat], [0.25, 0.275, 0.28, whiteMat],
  ];
  let yy = towerBase;
  for (const [rt, rb, hh, mat] of bands) {
    addCyl(lh, rt, rb, hh, 14, mat, 0, yy + hh / 2, 0, { outline: 0.022 });
    yy += hh;
  }
  const topY = yy; // ~2.52
  // door + windows
  addBox(lh, 0.28, 0.46, 0.06, toon('#26444c'), 0, towerBase + 0.23, 0.355, { cast: false, rotX: -0.05 });
  addBox(lh, 0.2, 0.05, 0.08, toon('#d9d4c4'), 0, towerBase + 0.47, 0.36, { cast: false });
  for (const [wy, ang] of [[1.26, 0.5], [1.96, -0.6]]) {
    const wg = addGroup(lh);
    wg.position.set(0, wy, 0);
    const rAt = wy < 1.6 ? 0.34 : 0.28;
    const wm = addBox(wg, 0.13, 0.22, 0.03, basic('#ffe8af', { transparent: true, opacity: 0.95 }), 0, 0, rAt, { cast: false });
    addBox(wg, 0.18, 0.26, 0.035, toon('#29474f'), 0, 0, rAt - 0.01, { cast: false });
    wg.rotation.y = ang;
    // reorder: dark frame slightly behind pane
  }
  // gallery deck & railing
  addCyl(lh, 0.43, 0.4, 0.09, 14, darkTeal, 0, topY + 0.045, 0, { outline: 0.018 });
  const railY = topY + 0.08;
  const railR = 0.4;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    addCyl(lh, 0.016, 0.016, 0.24, 5, darkTeal, Math.cos(a) * railR, railY + 0.12, Math.sin(a) * railR, { cast: false });
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(railR, 0.018, 6, 22), darkTeal);
  ring.rotation.x = Math.PI / 2; ring.position.y = railY + 0.24; ring.castShadow = true; lh.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(railR, 0.013, 6, 22), darkTeal);
  ring2.rotation.x = Math.PI / 2; ring2.position.y = railY + 0.13; lh.add(ring2);
  // lantern room
  const lampY = railY + 0.36;
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d7f2f2'), transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.0,
    clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false, side: THREE.DoubleSide,
  });
  const lanternGlass = addCyl(lh, 0.215, 0.225, 0.36, 10, glassMat, 0, lampY + 0.13, 0, { cast: false, receive: false });
  lanternGlass.renderOrder = 9;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.2;
    addBox(lh, 0.04, 0.42, 0.04, darkTeal, Math.cos(a) * 0.225, lampY + 0.16, Math.sin(a) * 0.225, { cast: false, rotY: -a });
  }
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0c0'), transparent: true, opacity: 1 });
  const lampCore = addCyl(lh, 0.085, 0.085, 0.19, 10, lampMat, 0, lampY + 0.15, 0, { cast: false, receive: false });
  const lampCap = addSphere(lh, 0.09, lampMat, 0, lampY + 0.25, 0, { cast: false, receive: false, sy: 0.6 });
  // cap roof
  addCyl(lh, 0.02, 0.28, 0.24, 12, redMat, 0, lampY + 0.55, 0, { outline: 0.018 });
  addSphere(lh, 0.055, darkTeal, 0, lampY + 0.72, 0, { cast: false, outline: 0.012 });
  addCyl(lh, 0.012, 0.012, 0.3, 5, darkTeal, 0, lampY + 0.84, 0, { cast: false });
  // glow sprite
  const glowTex = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,244,200,1)'); g.addColorStop(0.25, 'rgba(255,224,150,0.65)'); g.addColorStop(0.6, 'rgba(255,210,130,0.2)'); g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, lampY + 0.2, 0);
  glow.scale.set(1.8, 1.8, 1);
  lh.add(glow);
  // rotating beam cones (only when lit)
  const beamGroup = addGroup(lh, 'beam');
  beamGroup.position.set(0, lampY + 0.18, 0);
  const BEAM_LEN = 4.9;
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uOn: { value: 0.0 }, uColor: { value: new THREE.Color('#ffe3a6') }, uTime: S.U.time },
    vertexShader: /* glsl */`
      uniform float uTime;
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main(){
        vAlong = clamp(position.x / ${BEAM_LEN.toFixed(2)}, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uOn, uTime; uniform vec3 uColor;
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main(){
        float facing = pow(clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.5);
        float fall = pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.25);
        float near = smoothstep(0.0, 0.07, vAlong);
        float bands = 0.80 + 0.20 * sin(vAlong * 20.0 - uTime * 2.0 + vN.x * 5.0);
        vec3 col = uColor * (0.82 + 0.28 * facing);
        float a = uOn * 0.23 * facing * fall * near * bands;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  });
  for (const s of [0, Math.PI]) {
    const cg = new THREE.ConeGeometry(0.4, BEAM_LEN, 16, 1, true);
    cg.translate(0, BEAM_LEN / 2, 0);
    cg.rotateZ(Math.PI / 2);
    cg.translate(BEAM_LEN, 0, 0);
    const cone = new THREE.Mesh(cg, beamMat);
    cone.rotation.y = s;
    cone.frustumCulled = false;
    cone.renderOrder = 16;
    beamGroup.add(cone);
  }
  const lampLight = new THREE.PointLight(0xffd88f, 0.6, 6, 2.0);
  lampLight.position.set(0, lampY + 0.2, 0);
  lh.add(lampLight);
  S.lighthouse = { group: lh, lampMat, glowMat, glow, beamMat, beamGroup, lampLight, lampY };
  S.markReflect(lh);
  S.lighthouseLightPos = new THREE.Vector3(-1.55, 1.07 + lampY + 0.2, -6.4);
}

/* ================================================================== far breakwater & mist */
function buildFar(S) {
  const scene = S.scene;
  const far = addGroup(scene, 'far');
  const paleMat = toon('#b9d1cf');
  const paleMat2 = toon('#94b6b8');
  // long background breakwater
  addBox(far, 6.7, 1.25, 0.42, paleMat2, 1.75, 0.1, -9.28, { edges: 30, ink: '#5d858a', inkOpacity: 0.5 });
  addBox(far, 6.8, 0.14, 0.55, paleMat, 1.75, 0.72, -9.28, {});
  // small beacon at the end
  addCyl(far, 0.05, 0.075, 0.75, 8, toon('#d5dfda'), 4.95, 1.16, -9.28, { outline: 0.015 });
  const bm = addSphere(far, 0.085, basic('#f2a65a'), 4.95, 1.58, -9.28, { cast: false });
  addBox(far, 0.32, 0.08, 0.32, toon('#8aa4a2'), 4.95, 0.82, -9.28, { edges: 30 });
  // block joints, horizontal seam and a low railing so the distant mole reads as a real structure
  {
    const joint = toon('#7f9fa2');
    for (let i = 0; i < 9; i++) addBox(far, 0.035, 1.02, 0.02, joint, -1.35 + i * 0.76, 0.04, -9.06, { cast: false });
    addBox(far, 6.7, 0.035, 0.02, joint, 1.75, 0.22, -9.065, { cast: false });
    const rail = toon('#6f9498');
    for (let i = 0; i < 7; i++) addBox(far, 0.045, 0.2, 0.045, rail, -1.2 + i * 0.98, 0.9, -9.0, { cast: false });
    addBox(far, 6.1, 0.035, 0.035, rail, 1.75, 1.0, -9.0, { cast: false });
    addCyl(far, 0.014, 0.014, 0.55, 5, toon('#e6efea'), 5.02, 1.62, -9.3, { rotZ: 0.0 });
  }
  // a couple of far tetrapods
  const tg = tetrapodGeometry();
  const farTetra = new THREE.InstancedMesh(tg, toon('#a8bfbd'), 6);
  const dd = new THREE.Object3D();
  [[-1.35, 0.12, -9.45, 0.8, 0.2, 1.1], [-0.7, 0.1, -9.12, 0.7, 1.1, 0.3], [2.6, 0.1, -9.5, 0.72, 2.0, 0.6], [3.3, 0.1, -9.1, 0.7, 0.4, 2.2], [0.6, 0.1, -9.54, 0.68, 1.8, 0.9], [4.5, 0.1, -9.12, 0.66, 1.2, 0.2]].forEach((p, i) => {
    dd.position.set(p[0], p[1], p[2]); dd.rotation.set(p[4], p[5], 0); dd.scale.setScalar(p[3]); dd.updateMatrix(); farTetra.setMatrixAt(i, dd.matrix);
  });
  farTetra.receiveShadow = true; farTetra.castShadow = true;
  far.add(farTetra);
  S.markReflect(far);

  // drifting mist sprites over far water
  const mistTex = mistTexture();
  const mistDefs = [
    [-1.5, 0.65, -8.8, 6.4, 1.5, 0.38, 0.14], [2.4, 0.8, -8.4, 7.2, 1.7, 0.32, 0.10], [4.8, 0.5, -6.8, 5.2, 1.3, 0.26, 0.18],
    [-3.2, 0.5, -7.6, 4.6, 1.1, 0.24, 0.12], [0.6, 1.2, -9.6, 8.4, 1.8, 0.30, 0.08], [7.4, 0.5, -3.6, 4.2, 0.9, 0.18, 0.11],
    [1.2, 0.55, -8.6, 10.8, 1.45, 0.20, 0.06],
  ];
  S.mists = [];
  for (const [x, y, z, sx, sy, op, sp] of mistDefs) {
    const mat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: op, depthWrite: false, fog: false, color: new THREE.Color('#f2fbf7') });
    const sp2 = new THREE.Sprite(mat);
    sp2.position.set(x, y, z);
    sp2.scale.set(sx, sy, 1);
    sp2.renderOrder = 3;
    scene.add(sp2);
    S.mists.push({ sp: sp2, x0: x, baseOp: op, speed: sp, phase: sp * 17.0 % 3.1, sx });
  }
}

/* ================================================================== entry */
export function buildTerrain(S) {
  S.swayTrees = [];
  S.foams = [];
  buildSky(S);
  buildBase(S);
  buildHill(S);
  buildBreakwater(S);
  buildFar(S);
}
