import * as THREE from 'three';
import { rng, hash2, clamp, lerp } from './util.js';

// ---------------------------------------------------------------------------
// Procedural canvas textures. Everything is drawn by code; no external images.
// ---------------------------------------------------------------------------

export const JP_FONT = '"Yu Gothic","MS Gothic","Noto Sans SC","SimHei",sans-serif';

export function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  if (opts.wrap) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
  tex.needsUpdate = true;
  return tex;
}

function noiseSpeckle(g, w, h, count, alphaRange, sizeRange, rand, hue = '0,0,0') {
  for (let i = 0; i < count; i++) {
    const a = lerp(alphaRange[0], alphaRange[1], rand());
    const s = lerp(sizeRange[0], sizeRange[1], rand());
    g.fillStyle = `rgba(${hue},${a.toFixed(3)})`;
    g.fillRect(rand() * w, rand() * h, s, s);
  }
}

function softBlob(g, x, y, r, color, alpha) {
  const grd = g.createRadialGradient(x, y, 0, x, y, r);
  grd.addColorStop(0, `rgba(${color},${alpha})`);
  grd.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = grd;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

// ---- quay top: wet light-gray concrete ------------------------------------
export function concreteTopTexture(seed = 7, base = '#c2c8c5') {
  return canvasTex(512, 512, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    // large soft tone variation
    for (let i = 0; i < 26; i++) {
      const v = rand() > 0.5 ? '255,255,255' : '90,100,102';
      softBlob(g, rand() * w, rand() * h, 40 + rand() * 90, v, 0.05 + rand() * 0.06);
    }
    noiseSpeckle(g, w, h, 5200, [0.02, 0.09], [1, 2.4], rand, '60,70,72');
    noiseSpeckle(g, w, h, 2600, [0.03, 0.10], [1, 2], rand, '255,255,255');
    // wet patches (darker, soft edges)
    for (let i = 0; i < 4; i++) {
      const x = rand() * w, y = rand() * h, r = 60 + rand() * 90;
      softBlob(g, x, y, r, '70,86,90', 0.06 + rand() * 0.05);
    }
    // expansion joints
    g.strokeStyle = 'rgba(80,92,94,0.22)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, h * 0.5); g.lineTo(w, h * 0.5);
    g.moveTo(w * 0.5, 0); g.lineTo(w * 0.5, h);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, h * 0.5 + 2); g.lineTo(w, h * 0.5 + 2);
    g.moveTo(w * 0.5 + 2, 0); g.lineTo(w * 0.5 + 2, h);
    g.stroke();
    // fine cracks (very subtle)
    g.strokeStyle = 'rgba(70,80,82,0.06)';
    for (let i = 0; i < 5; i++) {
      g.lineWidth = 0.8;
      let x = rand() * w, y = rand() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (rand() - 0.5) * 40; y += (rand() - 0.5) * 40; g.lineTo(x, y); }
      g.stroke();
    }
  }, { wrap: true });
}

// ---- quay wall: concrete block courses, tide lines, barnacles --------------
// Texture v=0 is the wall bottom (seabed), v=1 the top (quay surface).
// The waterline sits at v≈0.8 for a wall spanning y[-6,1.5]; tide marks and
// barnacles are drawn around that band, algae below it.
export function quayWallTexture(seed = 11) {
  return canvasTex(512, 512, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#b9bfbc';
    g.fillRect(0, 0, w, h);
    // block courses
    const rows = 8;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 0.5;
      const cols = 4;
      for (let c = -1; c < cols + 1; c++) {
        const x = (c + off) * (w / cols);
        const shade = 176 + Math.floor(rand() * 26);
        g.fillStyle = `rgb(${shade},${shade + 4},${shade + 1})`;
        g.fillRect(x + 2, r * rh + 2, w / cols - 4, rh - 4);
        for (let i = 0; i < 60; i++) {
          g.fillStyle = `rgba(70,80,82,${0.03 + rand() * 0.06})`;
          g.fillRect(x + rand() * (w / cols), r * rh + rand() * rh, 1.5, 1.5);
        }
      }
      g.fillStyle = 'rgba(88,98,100,0.55)';
      g.fillRect(0, r * rh - 1, w, 3);
    }
    g.fillStyle = 'rgba(88,98,100,0.4)';
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 0.5;
      for (let c = 0; c < 4; c++) {
        const x = (c + off) * (w / 4);
        g.fillRect(x - 1, r * rh, 2.5, rh);
      }
    }
    // algae darkening in the lower (always submerged) part
    const grd = g.createLinearGradient(0, h * 0.30, 0, h);
    grd.addColorStop(0, 'rgba(46,84,72,0)');
    grd.addColorStop(1, 'rgba(38,74,62,0.55)');
    g.fillStyle = grd;
    g.fillRect(0, h * 0.30, w, h * 0.70);
    // tide lines straddling the waterline (canvas y is top-down: v=0.8 -> y=0.2h)
    const tides = [0.13, 0.19, 0.26, 0.34];
    tides.forEach((ty, i) => {
      g.beginPath();
      const y0 = ty * h;
      g.moveTo(0, y0);
      for (let x = 0; x <= w; x += 16) {
        g.lineTo(x, y0 + Math.sin(x * 0.05 + i * 2.1) * 4 + (rand() - 0.5) * 5);
      }
      g.lineTo(w, y0 + 8 + i * 3);
      for (let x = w; x >= 0; x -= 16) {
        g.lineTo(x, y0 + 8 + i * 3 + Math.sin(x * 0.04 + i) * 4);
      }
      g.closePath();
      g.fillStyle = `rgba(52,80,80,${0.20 + i * 0.06})`;
      g.fill();
    });
    // splash-zone darkening just above the waterline
    const grd2 = g.createLinearGradient(0, 0, 0, h * 0.22);
    grd2.addColorStop(0, 'rgba(60,84,84,0.30)');
    grd2.addColorStop(1, 'rgba(60,84,84,0)');
    g.fillStyle = grd2;
    g.fillRect(0, 0, w, h * 0.22);
    // barnacles clustered around the waterline band (y 0.12h..0.42h)
    for (let i = 0; i < 200; i++) {
      const y = h * (0.12 + rand() * 0.30);
      const x = rand() * w;
      const r = 1 + rand() * 2.2;
      g.fillStyle = `rgba(${210 + rand() * 30},${212 + rand() * 30},${200 + rand() * 30},0.55)`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(60,70,66,0.5)';
      g.beginPath(); g.arc(x, y, r * 0.35, 0, Math.PI * 2); g.fill();
    }
    // mussel clusters (dark elongated shells) just below the waterline
    for (let i = 0; i < 70; i++) {
      const y = h * (0.24 + rand() * 0.16);
      const x = rand() * w;
      g.fillStyle = `rgba(38,44,46,${0.25 + rand() * 0.25})`;
      g.beginPath();
      g.ellipse(x, y, 1.5 + rand() * 2, 3 + rand() * 3, rand() * 0.6 - 0.3, 0, Math.PI * 2);
      g.fill();
    }
    // wet streaks running down from the top
    for (let i = 0; i < 14; i++) {
      const x = rand() * w;
      const grd3 = g.createLinearGradient(0, 0, 0, h * 0.5);
      grd3.addColorStop(0, `rgba(70,88,90,${0.10 + rand() * 0.10})`);
      grd3.addColorStop(1, 'rgba(70,88,90,0)');
      g.fillStyle = grd3;
      g.fillRect(x, 0, 2 + rand() * 5, h * 0.5);
    }
  }, { wrap: true });
}

// ---- base side, land part: cross-section of quay fill -----------------------
export function baseSideLandTexture(seed = 21) {
  return canvasTex(512, 256, (g, w, h) => {
    const rand = rng(seed);
    // top concrete cap
    g.fillStyle = '#c2c8c5';
    g.fillRect(0, 0, w, h * 0.16);
    g.fillStyle = 'rgba(90,100,102,0.5)';
    g.fillRect(0, h * 0.16 - 2, w, 3);
    // rubble / earth fill below
    g.fillStyle = '#8d8578';
    g.fillRect(0, h * 0.16, w, h * 0.84);
    for (let i = 0; i < 900; i++) {
      const y = h * 0.16 + rand() * h * 0.84;
      const x = rand() * w;
      const s = 2 + rand() * 7;
      const v = 100 + rand() * 70;
      g.fillStyle = `rgba(${v},${v - 6},${v - 16},0.8)`;
      g.beginPath();
      g.ellipse(x, y, s, s * (0.5 + rand() * 0.5), rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // darker depth gradient
    const grd = g.createLinearGradient(0, h * 0.16, 0, h);
    grd.addColorStop(0, 'rgba(40,50,52,0)');
    grd.addColorStop(1, 'rgba(30,44,46,0.55)');
    g.fillStyle = grd;
    g.fillRect(0, h * 0.16, w, h * 0.84);
    // concrete cap speckle + tide stain at top edge
    noiseSpeckle(g, w, h * 0.16, 500, [0.03, 0.1], [1, 2], rand, '60,70,72');
    g.fillStyle = 'rgba(56,82,82,0.25)';
    g.fillRect(0, 0, w, h * 0.05);
  }, { wrap: true });
}

// ---- seabed gravel ----------------------------------------------------------
export function seabedTexture(seed = 31) {
  return canvasTex(512, 512, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#96a496';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const x = rand() * w, y = rand() * h;
      const s = 1.5 + rand() * 5;
      const v = 120 + rand() * 80;
      g.fillStyle = `rgba(${v * 0.92},${v},${v * 0.94},0.85)`;
      g.beginPath();
      g.ellipse(x, y, s, s * (0.6 + rand() * 0.4), rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // sand patches
    for (let i = 0; i < 10; i++) {
      softBlob(g, rand() * w, rand() * h, 30 + rand() * 60, '196,190,160', 0.25);
    }
    // teal depth tint
    g.fillStyle = 'rgba(40,90,88,0.18)';
    g.fillRect(0, 0, w, h);
  }, { wrap: true });
}

// ---- diagonal warning stripes (yellow/black, worn) --------------------------
export function warningStripeTexture(seed = 41) {
  return canvasTex(256, 64, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#c0a038';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#33332f';
    const sw = 32;
    for (let x = -h; x < w + h; x += sw * 2) {
      g.beginPath();
      g.moveTo(x, 0); g.lineTo(x + sw, 0); g.lineTo(x + sw + h, h); g.lineTo(x + h, h);
      g.closePath(); g.fill();
    }
    // wear: scratches and faded patches
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(190,196,192,${0.1 + rand() * 0.35})`;
      g.fillRect(rand() * w, rand() * h, 2 + rand() * 14, 1 + rand() * 3);
    }
    for (let i = 0; i < 12; i++) {
      softBlob(g, rand() * w, rand() * h, 6 + rand() * 16, '200,204,200', 0.25);
    }
  }, { wrap: true });
}

// ---- wood planks -------------------------------------------------------------
export function woodTexture(seed = 51, base = '#9a7b58', dark = '#7a5f42') {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const planks = 5;
    for (let p = 0; p < planks; p++) {
      const y = p * (h / planks);
      g.fillStyle = `rgba(0,0,0,${0.03 + rand() * 0.06})`;
      g.fillRect(0, y, w, h / planks);
      g.fillStyle = dark;
      g.fillRect(0, y, w, 2);
      // grain
      for (let i = 0; i < 22; i++) {
        g.strokeStyle = `rgba(60,44,30,${0.05 + rand() * 0.1})`;
        g.lineWidth = 0.8;
        const gy = y + rand() * (h / planks);
        g.beginPath();
        g.moveTo(0, gy);
        for (let x = 0; x <= w; x += 24) g.lineTo(x, gy + Math.sin(x * 0.05 + i) * 2);
        g.stroke();
      }
    }
  }, { wrap: true });
}

// ---- roof tiles ---------------------------------------------------------------
export function roofTileTexture(seed = 61, base = '#5c6f7a') {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const rows = 8, cols = 8;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * (w / cols), y = r * (h / rows);
        const v = rand() * 22 - 11;
        g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 160})`;
        g.fillRect(x + 1, y + 1, w / cols - 2, h / rows - 2);
        g.strokeStyle = 'rgba(30,40,46,0.5)';
        g.lineWidth = 1.5;
        g.strokeRect(x + 1, y + 1, w / cols - 2, h / rows - 2);
        // tile highlight
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(x + 2, y + 2, w / cols - 4, 3);
      }
    }
  }, { wrap: true });
}

// ---- fishing net (alpha map: white = net thread) ------------------------------
export function netAlphaTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff';
    g.lineWidth = 2.4;
    const s = 16;
    for (let i = -h; i < w + h; i += s) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke();
    }
  }, { linear: true, wrap: true });
}

// ---- rust ----------------------------------------------------------------------
export function rustTexture(seed = 71) {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#7a6a5a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      softBlob(g, rand() * w, rand() * h, 8 + rand() * 30,
        rand() > 0.5 ? '110,80,55' : '70,60,50', 0.15 + rand() * 0.25);
    }
    noiseSpeckle(g, w, h, 1500, [0.04, 0.15], [1, 3], rand, '50,40,32');
    noiseSpeckle(g, w, h, 500, [0.04, 0.12], [1, 2], rand, '190,140,95');
  }, { wrap: true });
}

// ---- soft round sprite (clouds, glows, foam) -----------------------------------
export function softCircleTexture(inner = '255,255,255', hard = 0.0) {
  return canvasTex(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, h * hard * 0.5, w / 2, h / 2, w / 2);
    grd.addColorStop(0, `rgba(${inner},1)`);
    grd.addColorStop(0.55, `rgba(${inner},0.55)`);
    grd.addColorStop(1, `rgba(${inner},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
  });
}

export function cloudTexture(seed = 81) {
  return canvasTex(256, 128, (g, w, h) => {
    const rand = rng(seed);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const x = w * (0.15 + rand() * 0.7);
      const y = h * (0.35 + rand() * 0.3);
      const r = 18 + rand() * 34;
      softBlob(g, x, y, r, '255,255,255', 0.16 + rand() * 0.14);
    }
  });
}

// ---- glass with subtle streaks (alpha) ------------------------------------------
export function glassTexture(clean = false) {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(210,235,238,0.05)';
    g.fillRect(0, 0, w, h);
    // diagonal reflection streaks
    for (let i = 0; i < 4; i++) {
      g.save();
      g.translate(w * (0.1 + i * 0.24), 0);
      g.rotate(-0.5);
      const grd = g.createLinearGradient(0, 0, 0, h * 1.6);
      grd.addColorStop(0, 'rgba(255,255,255,0)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0.07)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, -h * 0.2, 10 + i * 5, h * 1.6);
      g.restore();
    }
    if (clean) return;
    // rain droplets on glass
    const rand = rng(99);
    for (let i = 0; i < 40; i++) {
      const x = rand() * w, y = rand() * h, r = 1 + rand() * 2.2;
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(120,150,155,0.15)';
      g.beginPath(); g.arc(x + r * 0.3, y + r * 0.4, r * 0.5, 0, Math.PI * 2); g.fill();
    }
  }, { wrap: true });
}

// ---- text sign helper ------------------------------------------------------------
function signCanvas(w, h, draw) {
  return canvasTex(w, h, draw);
}

// port name board: 「太陽雨漁港」 + small note
export function portSignTexture() {
  return signCanvas(512, 256, (g, w, h) => {
    g.fillStyle = '#e9e4d4';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7a8a8c';
    g.lineWidth = 10;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#2f4a52';
    g.font = `bold 92px ${JP_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('太陽雨漁港', w / 2, h * 0.38);
    g.font = `bold 44px ${JP_FONT}`;
    g.fillStyle = '#b04a3a';
    g.fillText('注意落水', w / 2, h * 0.74);
    // weathering
    const rand = rng(5);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(120,120,110,${0.05 + rand() * 0.12})`;
      g.fillRect(rand() * w, rand() * h, 4 + rand() * 30, 2 + rand() * 6);
    }
  });
}

// small warning plate 「立入禁止」 style
export function warningPlateTexture(text = '危険', sub = '') {
  return signCanvas(256, 128, (g, w, h) => {
    g.fillStyle = '#e8c33c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2e2e2c';
    g.lineWidth = 8;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#2e2e2c';
    g.font = `bold 56px ${JP_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, sub ? h * 0.38 : h / 2);
    if (sub) {
      g.font = `bold 30px ${JP_FONT}`;
      g.fillText(sub, w / 2, h * 0.74);
    }
    const rand = rng(9);
    for (let i = 0; i < 24; i++) {
      g.fillStyle = `rgba(150,150,140,${0.06 + rand() * 0.14})`;
      g.fillRect(rand() * w, rand() * h, 3 + rand() * 20, 2 + rand() * 5);
    }
  });
}

// timetable poster (faded)
export function timetableTexture() {
  return signCanvas(256, 384, (g, w, h) => {
    g.fillStyle = '#f2efe4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a5a66';
    g.font = `bold 34px ${JP_FONT}`;
    g.textAlign = 'center';
    g.fillText('時刻表', w / 2, 44);
    g.strokeStyle = '#8aa0a8';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(16, 62); g.lineTo(w - 16, 62); g.stroke();
    const rand = rng(13);
    g.font = `22px ${JP_FONT}`;
    g.textAlign = 'left';
    for (let r = 0; r < 9; r++) {
      const y = 92 + r * 32;
      g.fillStyle = '#4a5a60';
      const hh = 6 + Math.floor(rand() * 12);
      const mm = ['00', '10', '20', '30', '40', '50'][Math.floor(rand() * 6)];
      g.fillText(`${hh}:${mm}`, 24, y);
      g.fillStyle = '#7a8a90';
      g.fillText(rand() > 0.5 ? '普通' : '快速', 110, y);
      g.fillStyle = '#9aa8ac';
      g.fillText(rand() > 0.5 ? '漁港' : '岬', 190, y);
      g.strokeStyle = 'rgba(140,160,168,0.4)';
      g.beginPath(); g.moveTo(16, y + 10); g.lineTo(w - 16, y + 10); g.stroke();
    }
    // fade / stain
    g.fillStyle = 'rgba(190,180,150,0.18)';
    g.fillRect(0, 0, w, h);
    softBlob(g, w * 0.8, h * 0.9, 60, '150,140,110', 0.25);
  });
}

// blackboard with auction prices
export function blackboardTexture() {
  return signCanvas(384, 256, (g, w, h) => {
    g.fillStyle = '#2c3a38';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8a6a4a';
    g.lineWidth = 12;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#e8e4d8';
    g.font = `bold 30px ${JP_FONT}`;
    g.textAlign = 'left';
    g.fillText('本日のセリ価格', 26, 44);
    g.font = `26px ${JP_FONT}`;
    const rows = [['アジ', '¥1,200'], ['サバ', '¥980'], ['イワシ', '¥760'], ['タコ', '¥2,300'], ['カレイ', '¥1,650']];
    rows.forEach((r, i) => {
      g.fillStyle = '#e8e4d8';
      g.fillText(r[0], 30, 92 + i * 32);
      g.fillStyle = '#f0d878';
      g.fillText(r[1], 200, 92 + i * 32);
    });
    // chalk dust
    const rand = rng(17);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(232,228,216,${0.03 + rand() * 0.06})`;
      g.fillRect(rand() * w, rand() * h, 2 + rand() * 10, 1 + rand() * 2);
    }
  });
}

// vending machine front
export function vendingFrontTexture() {
  return signCanvas(256, 512, (g, w, h) => {
    g.fillStyle = '#c8403a';
    g.fillRect(0, 0, w, h);
    // illuminated product window
    g.fillStyle = '#f4f8f6';
    g.fillRect(16, 20, w - 32, h * 0.52);
    const cols = ['#e05a4a', '#4a7ae0', '#e0c04a', '#5aa05a', '#e8e8e8', '#8a5ae0'];
    const rand = rng(23);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) {
        const x = 26 + c * ((w - 52) / 5);
        const y = 30 + r * (h * 0.52 / 4);
        g.fillStyle = cols[Math.floor(rand() * cols.length)];
        g.fillRect(x + 3, y + 6, (w - 52) / 5 - 8, h * 0.52 / 4 - 16);
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.fillRect(x + 3, y + 6, (w - 52) / 5 - 8, 8);
        g.fillStyle = '#333';
        g.fillRect(x + 8, y + h * 0.52 / 4 - 14, (w - 52) / 5 - 18, 5);
      }
    }
    // coin panel + buttons
    g.fillStyle = '#3a3a3c';
    g.fillRect(16, h * 0.58, w - 32, h * 0.10);
    g.fillStyle = '#e8e8e8';
    g.font = `bold 26px ${JP_FONT}`;
    g.textAlign = 'center';
    g.fillText('つめた〜い', w / 2, h * 0.655);
    // dispense flap
    g.fillStyle = '#2a2a2c';
    g.fillRect(30, h * 0.74, w - 60, h * 0.14);
    g.fillStyle = '#111';
    g.fillRect(40, h * 0.76, w - 80, h * 0.10);
    g.fillStyle = '#f0f0f0';
    g.font = `20px ${JP_FONT}`;
    g.fillText('飲み物', w / 2, h * 0.95);
    // glow bleed
    const grd = g.createLinearGradient(0, 0, 0, h * 0.55);
    grd.addColorStop(0, 'rgba(255,255,255,0.25)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h * 0.55);
  });
}

// sea chart paper (for cabin wall)
export function chartTexture() {
  return signCanvas(256, 192, (g, w, h) => {
    g.fillStyle = '#f4f0e2';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7aa0b0';
    g.lineWidth = 1.5;
    // coastline squiggle
    g.beginPath();
    g.moveTo(0, h * 0.7);
    for (let x = 0; x <= w; x += 12) g.lineTo(x, h * 0.7 + Math.sin(x * 0.06) * 14 + Math.sin(x * 0.13) * 6);
    g.stroke();
    g.fillStyle = 'rgba(140,190,200,0.35)';
    g.fillRect(0, h * 0.72, w, h * 0.28);
    // depth numbers
    g.fillStyle = '#5a7a88';
    g.font = '16px sans-serif';
    const rand = rng(29);
    for (let i = 0; i < 14; i++) {
      g.fillText(String(2 + Math.floor(rand() * 20)), rand() * w, h * (0.76 + rand() * 0.2));
    }
    // route line
    g.strokeStyle = '#c05a4a';
    g.setLineDash([6, 5]);
    g.beginPath(); g.moveTo(w * 0.15, h * 0.3); g.lineTo(w * 0.85, h * 0.55); g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#3a5a66';
    g.font = `bold 20px ${JP_FONT}`;
    g.fillText('太陽雨湾', 12, 28);
  });
}

// tide table sheet
export function tideTableTexture() {
  return signCanvas(192, 256, (g, w, h) => {
    g.fillStyle = '#f6f2e6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a5a66';
    g.font = `bold 24px ${JP_FONT}`;
    g.textAlign = 'center';
    g.fillText('潮汐表', w / 2, 32);
    g.font = '15px sans-serif';
    g.textAlign = 'left';
    const rand = rng(31);
    for (let r = 0; r < 10; r++) {
      const y = 58 + r * 19;
      g.fillStyle = '#4a5a60';
      g.fillText(`${r + 1}日`, 14, y);
      g.fillStyle = '#7a8a90';
      g.fillText(`${(rand() * 5 + 0.5).toFixed(1)}m`, 70, y);
      g.fillText(`${(rand() * 5 + 0.5).toFixed(1)}m`, 130, y);
      g.strokeStyle = 'rgba(140,160,168,0.35)';
      g.beginPath(); g.moveTo(10, y + 5); g.lineTo(w - 10, y + 5); g.stroke();
    }
  });
}

// omamori charm
export function omamoriTexture() {
  return signCanvas(96, 128, (g, w, h) => {
    g.fillStyle = '#c84a3a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e8c04a';
    g.lineWidth = 4;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#f4e8c8';
    g.font = `bold 34px ${JP_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('漁', w / 2, h * 0.36);
    g.fillText('安', w / 2, h * 0.66);
    // cord
    g.strokeStyle = '#e8c04a';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, 14); g.stroke();
  });
}

// small fishing photo (fish catch)
export function fishPhotoTexture() {
  return signCanvas(128, 96, (g, w, h) => {
    g.fillStyle = '#dfe8ea';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#9ec4cc';
    g.fillRect(0, h * 0.55, w, h * 0.45);
    // fish shape
    g.fillStyle = '#8a9aa0';
    g.beginPath();
    g.ellipse(w * 0.5, h * 0.45, w * 0.3, h * 0.14, -0.15, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(w * 0.78, h * 0.45); g.lineTo(w * 0.95, h * 0.32); g.lineTo(w * 0.95, h * 0.58);
    g.closePath(); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(w * 0.28, h * 0.42, 3, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.strokeRect(2, 2, w - 4, h - 4);
  });
}

// buoy number plate
export function buoyNumberTexture(num = '3') {
  return signCanvas(128, 128, (g, w, h) => {
    g.fillStyle = '#e8e4d8';
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.46, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#b04a3a';
    g.lineWidth = 6;
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.40, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#b04a3a';
    g.font = `bold 64px ${JP_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(num, w / 2, h / 2 + 4);
    const rand = rng(37);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = `rgba(120,120,110,${0.08 + rand() * 0.15})`;
      g.fillRect(rand() * w, rand() * h, 3 + rand() * 12, 2 + rand() * 4);
    }
  });
}

// boat registration plate
export function boatPlateTexture(text = '太陽丸') {
  return signCanvas(256, 64, (g, w, h) => {
    g.fillStyle = '#f0ede2';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3a5a66';
    g.lineWidth = 4;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = '#2f4a52';
    g.font = `bold 36px ${JP_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
}

// radio dial
export function radioDialTexture() {
  return signCanvas(256, 96, (g, w, h) => {
    g.fillStyle = '#e8e0c8';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#6a5a3a';
    g.lineWidth = 2;
    for (let i = 0; i <= 20; i++) {
      const x = 12 + i * ((w - 24) / 20);
      g.beginPath(); g.moveTo(x, 12); g.lineTo(x, i % 5 === 0 ? 34 : 24); g.stroke();
    }
    g.fillStyle = '#3a3a3a';
    g.font = '14px sans-serif';
    g.textAlign = 'center';
    ['53', '60', '70', '80', '90', '100', '108'].forEach((t, i) => {
      g.fillText(t, 12 + i * ((w - 24) / 6), 52);
    });
    g.fillStyle = '#b04a3a';
    g.fillRect(w * 0.62, 8, 4, 30);
    g.fillStyle = '#6a5a3a';
    g.font = `bold 16px ${JP_FONT}`;
    g.fillText('AM / FM', w / 2, 80);
  });
}

// clock face
export function clockTexture() {
  return signCanvas(128, 128, (g, w, h) => {
    g.fillStyle = '#f4f0e4';
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.47, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3a4a50';
    g.lineWidth = 5;
    g.beginPath(); g.arc(w / 2, h / 2, w * 0.45, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#3a4a50';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.save();
      g.translate(w / 2, h / 2);
      g.rotate(a);
      g.fillRect(-2, -w * 0.40, 4, i % 3 === 0 ? 12 : 7);
      g.restore();
    }
    // hands ~ 3:40 (after school)
    g.strokeStyle = '#2a3a40';
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + w * 0.22, h / 2 + h * 0.10); g.stroke();
    g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 - w * 0.05, h / 2 - h * 0.30); g.stroke();
    g.fillStyle = '#b04a3a';
    g.beginPath(); g.arc(w / 2, h / 2, 4, 0, Math.PI * 2); g.fill();
  });
}

// posterized foam blob (for wave foam decals)
export function foamTexture(seed = 43) {
  return canvasTex(128, 128, (g, w, h) => {
    const rand = rng(seed);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      const r = rand() * w * 0.32;
      const x = w / 2 + Math.cos(a) * r;
      const y = h / 2 + Math.sin(a) * r * 0.7;
      const rr = 4 + rand() * 12;
      g.fillStyle = `rgba(255,255,255,${0.5 + rand() * 0.5})`;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
  });
}

// caustics tile (used additively on ceilings)
export function causticsTexture(seed = 47) {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 40; i++) {
      g.lineWidth = 1 + rand() * 2.5;
      g.beginPath();
      let x = rand() * w, y = rand() * h;
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (rand() - 0.5) * 60; y += (rand() - 0.5) * 60;
        g.quadraticCurveTo(x + (rand() - 0.5) * 30, y + (rand() - 0.5) * 30, x, y);
      }
      g.stroke();
    }
    // blur-ish: overlay soft blobs
    for (let i = 0; i < 30; i++) {
      softBlob(g, rand() * w, rand() * h, 10 + rand() * 26, '255,255,255', 0.10);
    }
  }, { linear: true, wrap: true });
}

// hull paint: white with subtle panel lines + rust streaks
export function hullTexture(seed = 53) {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#f2f4f2';
    g.fillRect(0, 0, w, h);
    // panel lines
    g.strokeStyle = 'rgba(120,140,145,0.35)';
    g.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(0, (h / 4) * i); g.lineTo(w, (h / 4) * i); g.stroke();
    }
    // rust streaks near bottom
    for (let i = 0; i < 12; i++) {
      const x = rand() * w;
      const grd = g.createLinearGradient(0, h * 0.55, 0, h);
      grd.addColorStop(0, 'rgba(150,90,50,0)');
      grd.addColorStop(1, `rgba(150,90,50,${0.08 + rand() * 0.14})`);
      g.fillStyle = grd;
      g.fillRect(x, h * 0.55, 1.5 + rand() * 3, h * 0.45);
    }
    for (let i = 0; i < 9; i++) {
      softBlob(g, rand() * w, h * (0.7 + rand() * 0.3), 3 + rand() * 8, '140,84,46', 0.22);
    }
    // scuffs
    noiseSpeckle(g, w, h, 300, [0.02, 0.07], [1, 3], rand, '100,110,112');
  }, { wrap: true });
}

// green hill grass
export function grassTexture(seed = 57) {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#7fae6a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      const v = rand();
      g.fillStyle = v > 0.5 ? `rgba(96,140,80,${0.2 + rand() * 0.3})` : `rgba(150,190,120,${0.2 + rand() * 0.3})`;
      g.fillRect(rand() * w, rand() * h, 1.5, 2 + rand() * 3);
    }
    for (let i = 0; i < 8; i++) {
      softBlob(g, rand() * w, rand() * h, 20 + rand() * 40, '90,130,70', 0.18);
    }
  }, { wrap: true });
}

// concrete for breakwater / tetrapods (plain rough)
export function roughConcreteTexture(seed = 59, base = '#c4c9c6') {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    noiseSpeckle(g, w, h, 2600, [0.03, 0.12], [1, 2.5], rand, '70,80,82');
    noiseSpeckle(g, w, h, 1200, [0.04, 0.12], [1, 2], rand, '255,255,255');
    for (let i = 0; i < 8; i++) {
      softBlob(g, rand() * w, rand() * h, 16 + rand() * 40, '80,92,94', 0.08);
    }
    // tide darkening bottom
    const grd = g.createLinearGradient(0, h * 0.6, 0, h);
    grd.addColorStop(0, 'rgba(50,80,78,0)');
    grd.addColorStop(1, 'rgba(50,80,78,0.35)');
    g.fillStyle = grd;
    g.fillRect(0, h * 0.6, w, h * 0.4);
  }, { wrap: true });
}

// ---- life ring: orange with white bands (wraps around torus u) --------------
export function lifeRingTexture() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#e8703a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4f0e6';
    for (let i = 0; i < 4; i++) {
      g.fillRect((i / 4) * w + w * 0.06, 0, w * 0.12, h);
    }
    // wear
    const rand = rng(67);
    for (let i = 0; i < 30; i++) {
      g.fillStyle = `rgba(120,100,90,${0.05 + rand() * 0.12})`;
      g.fillRect(rand() * w, rand() * h, 2 + rand() * 8, 1 + rand() * 3);
    }
  }, { wrap: true });
}

// ---- radar screen (green sweep) ----------------------------------------------
export function radarScreenTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#0a2a24';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(80,220,160,0.5)';
    g.lineWidth = 1.5;
    for (const r of [0.25, 0.5, 0.75]) {
      g.beginPath(); g.arc(w / 2, h / 2, w * 0.46 * r, 0, Math.PI * 2); g.stroke();
    }
    g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w / 2, h - 6); g.stroke();
    g.beginPath(); g.moveTo(6, h / 2); g.lineTo(w - 6, h / 2); g.stroke();
    // sweep wedge
    const grd = g.createConicGradient ? null : null;
    g.fillStyle = 'rgba(80,255,170,0.35)';
    g.beginPath();
    g.moveTo(w / 2, h / 2);
    g.arc(w / 2, h / 2, w * 0.46, -0.5, 0.15);
    g.closePath();
    g.fill();
    // blips
    g.fillStyle = '#a8ffd8';
    for (const [x, y] of [[0.62, 0.3], [0.35, 0.62], [0.7, 0.68], [0.44, 0.4]]) {
      g.beginPath(); g.arc(w * x, h * y, 2.5, 0, Math.PI * 2); g.fill();
    }
  });
}

// ---- fish finder screen (depth graph) -----------------------------------------
export function fishFinderTexture() {
  return canvasTex(128, 96, (g, w, h) => {
    g.fillStyle = '#1a2a3a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,180,220,0.4)';
    g.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      g.beginPath(); g.moveTo(0, (h / 4) * i); g.lineTo(w, (h / 4) * i); g.stroke();
    }
    // bottom contour
    g.strokeStyle = '#e8c86a';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(0, h * 0.72);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.72 + Math.sin(x * 0.09) * 6 + Math.sin(x * 0.03) * 4);
    g.stroke();
    // fish arcs
    g.strokeStyle = '#7ae0c0';
    g.lineWidth = 2;
    for (const [x, y, r] of [[0.3, 0.35, 7], [0.55, 0.5, 5], [0.72, 0.28, 6], [0.45, 0.6, 4]]) {
      g.beginPath(); g.arc(w * x, h * y, r, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    }
    g.fillStyle = '#9ad0e8';
    g.font = 'bold 14px sans-serif';
    g.fillText('12.4m', 6, 16);
  });
}

// ---- corrugated metal siding (vertical ridges) --------------------------------
export function corrugatedTexture(seed = 91, base = '#d8e0e2') {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const n = 16;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * w;
      const grd = g.createLinearGradient(x, 0, x + w / n, 0);
      grd.addColorStop(0, 'rgba(255,255,255,0.25)');
      grd.addColorStop(0.5, 'rgba(0,0,0,0.10)');
      grd.addColorStop(1, 'rgba(255,255,255,0.18)');
      g.fillStyle = grd;
      g.fillRect(x, 0, w / n, h);
    }
    // rust streaks + grime at bottom
    for (let i = 0; i < 10; i++) {
      const x = rand() * w;
      const grd2 = g.createLinearGradient(0, h * 0.5, 0, h);
      grd2.addColorStop(0, 'rgba(130,90,60,0)');
      grd2.addColorStop(1, `rgba(130,90,60,${0.06 + rand() * 0.12})`);
      g.fillStyle = grd2;
      g.fillRect(x, h * 0.5, 2 + rand() * 5, h * 0.5);
    }
    const grd3 = g.createLinearGradient(0, h * 0.8, 0, h);
    grd3.addColorStop(0, 'rgba(60,70,70,0)');
    grd3.addColorStop(1, 'rgba(60,70,70,0.25)');
    g.fillStyle = grd3;
    g.fillRect(0, h * 0.8, w, h * 0.2);
    noiseSpeckle(g, w, h, 400, [0.02, 0.06], [1, 2], rand, '60,70,70');
  }, { wrap: true });
}

// ---- shutter door (horizontal corrugation) --------------------------------------
export function shutterTexture(seed = 93) {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = '#9aa8ac';
    g.fillRect(0, 0, w, h);
    const n = 20;
    for (let i = 0; i < n; i++) {
      const y = (i / n) * h;
      const grd = g.createLinearGradient(0, y, 0, y + h / n);
      grd.addColorStop(0, 'rgba(255,255,255,0.28)');
      grd.addColorStop(0.5, 'rgba(0,0,0,0.14)');
      grd.addColorStop(1, 'rgba(255,255,255,0.15)');
      g.fillStyle = grd;
      g.fillRect(0, y, w, h / n);
    }
    for (let i = 0; i < 8; i++) {
      softBlob(g, rand() * w, rand() * h, 8 + rand() * 20, '120,90,60', 0.10);
    }
    noiseSpeckle(g, w, h, 300, [0.02, 0.07], [1, 2], rand, '50,60,60');
  }, { wrap: true });
}

// ---- cream plaster wall -----------------------------------------------------------
export function plasterTexture(seed = 95, base = '#efe8d8') {
  return canvasTex(256, 256, (g, w, h) => {
    const rand = rng(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    noiseSpeckle(g, w, h, 1500, [0.02, 0.06], [1, 2], rand, '120,110,95');
    for (let i = 0; i < 6; i++) {
      softBlob(g, rand() * w, rand() * h, 20 + rand() * 50, '150,140,120', 0.06);
    }
    // water stain near bottom
    const grd = g.createLinearGradient(0, h * 0.75, 0, h);
    grd.addColorStop(0, 'rgba(110,120,110,0)');
    grd.addColorStop(1, 'rgba(110,120,110,0.18)');
    g.fillStyle = grd;
    g.fillRect(0, h * 0.75, w, h * 0.25);
  }, { wrap: true });
}

// ---- light shaft gradient (bright at top, fading down) ------------------------------
export function shaftTexture() {
  return canvasTex(64, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(255,244,214,0.85)');
    grd.addColorStop(0.4, 'rgba(255,244,214,0.35)');
    grd.addColorStop(1, 'rgba(255,244,214,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // soft horizontal falloff
    const grd2 = g.createLinearGradient(0, 0, w, 0);
    grd2.addColorStop(0, 'rgba(0,0,0,1)');
    grd2.addColorStop(0.5, 'rgba(0,0,0,0)');
    grd2.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = grd2;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
  }, { linear: true });
}

// ---- co-op sign --------------------------------------------------------------------------
export function coopSignTexture() {
  return signCanvas(512, 128, (g, w, h) => {
    g.fillStyle = '#f0ece0';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3a5a66';
    g.lineWidth = 6;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#2f4a52';
    g.font = `bold 54px ${JP_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('太陽雨漁業協同組合', w / 2, h / 2 + 4);
    const rand = rng(3);
    for (let i = 0; i < 20; i++) {
      g.fillStyle = `rgba(120,120,110,${0.05 + rand() * 0.1})`;
      g.fillRect(rand() * w, rand() * h, 4 + rand() * 20, 2 + rand() * 4);
    }
  });
}
