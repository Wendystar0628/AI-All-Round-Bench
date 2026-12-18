import * as THREE from 'three';

// Deterministic PRNG for procedural textures (consistent every run & export)
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, clamp = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const FONT_JP = '"Yu Gothic", "Noto Sans SC", "Source Han Sans CN", "Microsoft YaHei", sans-serif';
const FONT_SERIF = '"Source Han Serif CN", "Noto Serif SC", "STKaiti", Georgia, serif';

// 1. Wet rough concrete deck with anime watercolor blotches, expansion joints, and damp water stains
export function createConcreteDeckTexture(repeatX = 4, repeatY = 4) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rng = mulberry32(101);

  ctx.fillStyle = '#cdd6d5';
  ctx.fillRect(0, 0, 512, 512);

  // Soft watercolor damp patches
  for (let i = 0; i < 48; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 28 + rng() * 90;
    const grad = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    const cool = rng() > 0.35;
    grad.addColorStop(0, cool ? 'rgba(136,164,169,0.22)' : 'rgba(242,245,242,0.28)');
    grad.addColorStop(1, 'rgba(136,164,169,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle wet aggregate speckles
  for (let i = 0; i < 1600; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const s = 1 + rng() * 2.2;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(110,130,135,0.16)' : 'rgba(250,252,250,0.22)';
    ctx.fillRect(x, y, s, s);
  }

  // Concrete slab expansion joints (4x4 grid)
  ctx.strokeStyle = 'rgba(72,94,102,0.34)';
  ctx.lineWidth = 2.5;
  for (let k = 0; k <= 4; k++) {
    const p = (k * 512) / 4;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }
  // Highlight edge beside joint
  ctx.strokeStyle = 'rgba(255,255,252,0.28)';
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 4; k++) {
    const p = (k * 512) / 4 + 3;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
  }

  // Fine hairline cracks
  ctx.strokeStyle = 'rgba(78,96,102,0.28)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 9; i++) {
    let x = rng() * 512;
    let y = rng() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (rng() - 0.5) * 42;
      y += (rng() - 0.5) * 42;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  return finalizeTexture(c, { repeatX, repeatY });
}

// 2. Layered concrete quay wall with masonry joints & tide waterline bands
// UV v=1 (canvas y=0) is quay top; UV v=0 (canvas y=512) is seabed bottom
export function createQuayWallTexture(repeatX = 4) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rng = mulberry32(202);

  // Base vertical tidal gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#d6ddd9');   // Top dry-ish coping edge
  grad.addColorStop(0.14, '#c2cbca');  // Wet splash zone
  grad.addColorStop(0.28, '#90a4a4');  // High-tide watermark
  grad.addColorStop(0.45, '#5f7e7f');  // Intertidal algae band
  grad.addColorStop(0.72, '#3d6363');  // Submerged olive-teal wall
  grad.addColorStop(1.0, '#2a4d52');   // Deep base
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Masonry concrete block courses
  const rows = 8;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 4;
    const colW = 512 / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * colW + offset;
      // Subtle per-block tonal shift
      const shift = (rng() - 0.5) * 0.14;
      ctx.fillStyle = shift > 0 ? `rgba(240,248,246,${shift})` : `rgba(32,58,64,${-shift})`;
      ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
    }
    // Horizontal mortar seam
    ctx.fillStyle = 'rgba(28,48,54,0.48)';
    ctx.fillRect(0, y, 512, 3);
    ctx.fillStyle = 'rgba(235,244,242,0.18)';
    ctx.fillRect(0, y + 3, 512, 2);
    // Vertical mortar seams
    for (let col = 0; col <= cols; col++) {
      const x = ((col * colW + offset) % 512 + 512) % 512;
      ctx.fillStyle = 'rgba(28,48,54,0.42)';
      ctx.fillRect(x, y, 3, rowH);
    }
  }

  // Wavy tidal scum & moss lines
  for (let b = 0; b < 3; b++) {
    const baseY = 110 + b * 55;
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    for (let x = 0; x <= 512; x += 16) {
      ctx.lineTo(x, baseY + Math.sin(x * 0.04 + b * 2.1) * 8 + (rng() - 0.5) * 6);
    }
    ctx.lineTo(512, baseY + 18);
    ctx.lineTo(0, baseY + 18);
    ctx.closePath();
    ctx.fillStyle = b === 0 ? 'rgba(65,92,88,0.28)' : 'rgba(42,78,70,0.34)';
    ctx.fill();
  }

  // Vertical rain drips & rust streaks from top coping
  for (let i = 0; i < 24; i++) {
    const x = rng() * 512;
    const h = 40 + rng() * 140;
    const dg = ctx.createLinearGradient(x, 0, x, h);
    const rusty = rng() > 0.72;
    dg.addColorStop(0, rusty ? 'rgba(138,76,50,0.35)' : 'rgba(62,84,88,0.28)');
    dg.addColorStop(1, 'rgba(62,84,88,0)');
    ctx.fillStyle = dg;
    ctx.fillRect(x, 0, 2 + rng() * 5, h);
  }

  // Barnacle/speckle clusters along lower half
  for (let i = 0; i < 420; i++) {
    const x = rng() * 512;
    const y = 180 + rng() * 320;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(218,226,214,0.32)' : 'rgba(42,74,64,0.35)';
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + rng() * 3.0, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(c, { repeatX, repeatY: 1 });
}

// 3. Diagonal yellow/black hazard curb with weathered chipped paint
export function createHazardCurbTexture(repeatX = 6) {
  const c = makeCanvas(512, 128);
  const ctx = c.getContext('2d');
  const rng = mulberry32(303);

  ctx.fillStyle = '#efc036';
  ctx.fillRect(0, 0, 512, 128);

  // Diagonal black stripes
  ctx.fillStyle = '#263238';
  for (let x = -128; x < 640; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 48 + 72, 128);
    ctx.lineTo(x + 72, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Chipped concrete wear patches
  for (let i = 0; i < 160; i++) {
    const x = rng() * 512;
    const y = rng() * 128;
    const w = 3 + rng() * 18;
    const h = 2 + rng() * 8;
    ctx.fillStyle = rng() > 0.4 ? 'rgba(196,208,207,0.46)' : 'rgba(115,128,128,0.30)';
    ctx.fillRect(x, y, w, h);
  }

  // Bottom damp dirt band
  const dirt = ctx.createLinearGradient(0, 88, 0, 128);
  dirt.addColorStop(0, 'rgba(65,86,88,0)');
  dirt.addColorStop(1, 'rgba(65,86,88,0.45)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, 88, 512, 40);

  return finalizeTexture(c, { repeatX, repeatY: 1 });
}

// 4. Seabed sand & pebble gravel texture
export function createSeabedTexture(repeatX = 5, repeatY = 5) {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rng = mulberry32(404);

  ctx.fillStyle = '#89a8a2';
  ctx.fillRect(0, 0, 512, 512);

  // Sand ripples
  for (let y = 0; y < 512; y += 22) {
    ctx.fillStyle = 'rgba(175,204,196,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.03 + y * 0.08) * 5);
    }
    ctx.lineTo(512, y + 8);
    ctx.lineTo(0, y + 8);
    ctx.closePath();
    ctx.fill();
  }

  // Pebbles & gravel stones
  for (let i = 0; i < 650; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const rx = 2 + rng() * 7;
    const ry = rx * (0.6 + rng() * 0.35);
    const tone = rng();
    ctx.fillStyle = tone < 0.35 ? 'rgba(92,115,115,0.62)' : tone < 0.7 ? 'rgba(128,149,144,0.58)' : 'rgba(195,208,199,0.52)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(c, { repeatX, repeatY });
}

// 5. Boat hull white paint with subtle rust streaks, seam lines, and red-brown waterline stripe
export function createBoatHullTexture(trimColor = '#2e6f93', nameText = '潮風丸') {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');
  const rng = mulberry32(nameText.charCodeAt(0) * 97 + 13);

  // Clean off-white marine paint
  ctx.fillStyle = '#f3f5f1';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle horizontal hull panel shading
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(255,255,255,0.3)');
  g.addColorStop(0.55, 'rgba(205,219,220,0.2)');
  g.addColorStop(0.65, 'rgba(182,199,201,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Trim stripe near gunwale
  ctx.fillStyle = trimColor;
  ctx.fillRect(0, 26, 512, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 50, 512, 5);

  // Anti-fouling red-brown lower hull band
  ctx.fillStyle = '#b44a3c';
  ctx.fillRect(0, 178, 512, 78);
  ctx.fillStyle = '#6f2e26';
  ctx.fillRect(0, 174, 512, 6);

  // Mottled localized rust drips from scuppers & bolts
  for (let i = 0; i < 18; i++) {
    const x = rng() * 512;
    const h = 16 + rng() * 44;
    const y = rng() > 0.45 ? 18 + rng() * 20 : 108 + rng() * 24;
    const rg = ctx.createLinearGradient(x, y, x, y + h);
    rg.addColorStop(0, 'rgba(155,80,48,0.62)');
    rg.addColorStop(0.5, 'rgba(176,104,64,0.32)');
    rg.addColorStop(1, 'rgba(176,104,64,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x, y, 2 + rng() * 4, h);
  }

  // Waterline moss scuffs (nameplate rendered separately on each hull side so it reads forward both sides!)
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = 'rgba(56,92,82,0.22)';
    ctx.fillRect(rng() * 512, 166 + rng() * 22, 4 + rng() * 14, 2 + rng() * 5);
  }

  // Remove baked-in name from shared hull texture so separate bow plates read forward on BOTH sides!
  return finalizeTexture(c, { repeatX: 1, repeatY: 1, clamp: true });
}

// 6. Corrugated rolling shutter / siding texture
export function createShutterTexture() {
  const c = makeCanvas(512, 512);
  const ctx = c.getContext('2d');
  const rng = mulberry32(606);

  ctx.fillStyle = '#9aa8ab';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 16) {
    ctx.fillStyle = 'rgba(235,244,245,0.28)';
    ctx.fillRect(0, y, 512, 5);
    ctx.fillStyle = 'rgba(48,68,78,0.38)';
    ctx.fillRect(0, y + 12, 512, 4);
  }
  // Vertical weather drips & rust at bottom
  for (let i = 0; i < 20; i++) {
    const x = rng() * 512;
    const h = 40 + rng() * 140;
    const dg = ctx.createLinearGradient(x, 0, x, h);
    dg.addColorStop(0, 'rgba(130,72,48,0.28)');
    dg.addColorStop(1, 'rgba(130,72,48,0)');
    ctx.fillStyle = dg;
    ctx.fillRect(x, 0, 3 + rng() * 5, h);
  }
  return finalizeTexture(c, { repeatX: 1, repeatY: 1 });
}

// 7. Scalloped Japanese clay roof tile texture (kawara)
export function createRoofTileTexture(baseHex = '#4b616e', lightHex = '#6c8491', darkHex = '#2e414d') {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  const cols = 8;
  const rows = 8;
  const cw = 256 / cols;
  const rh = 256 / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const y = r * rh;
      // Tile highlight rib
      const g = ctx.createLinearGradient(x, y, x + cw, y);
      g.addColorStop(0, darkHex);
      g.addColorStop(0.32, lightHex);
      g.addColorStop(0.75, baseHex);
      g.addColorStop(1, darkHex);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cw, rh - 2);
      // Lower lip shadow
      ctx.fillStyle = darkHex;
      ctx.fillRect(x, y + rh - 4, cw, 4);
    }
  }
  return finalizeTexture(c, { repeatX: 3, repeatY: 2 });
}

// 8. Weathered wood planks texture (skiff, bench, pilings, dock)
export function createWoodTexture(base = '#9d7654', dark = '#6d4f37', dampBottom = false) {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');
  const rng = mulberry32(base.charCodeAt(2) * 31 + 7);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 256);

  const planks = 6;
  const ph = 256 / planks;
  for (let p = 0; p < planks; p++) {
    const y = p * ph;
    const shift = (rng() - 0.5) * 0.14;
    ctx.fillStyle = shift > 0 ? `rgba(255,235,205,${shift})` : `rgba(45,32,24,${-shift})`;
    ctx.fillRect(0, y, 512, ph);
    // Grain streaks
    ctx.strokeStyle = 'rgba(72,48,30,0.26)';
    for (let g = 0; g < 12; g++) {
      ctx.lineWidth = 0.8 + rng() * 1.4;
      const gy = y + rng() * ph;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (rng() - 0.5) * 8, 340, gy + (rng() - 0.5) * 8, 512, gy);
      ctx.stroke();
    }
    // Plank gap
    ctx.fillStyle = dark;
    ctx.fillRect(0, y, 512, 2.5);
  }

  if (dampBottom) {
    const dg = ctx.createLinearGradient(0, 170, 0, 256);
    dg.addColorStop(0, 'rgba(42,72,62,0)');
    dg.addColorStop(1, 'rgba(42,72,62,0.48)');
    ctx.fillStyle = dg;
    ctx.fillRect(0, 170, 512, 86);
  }
  return finalizeTexture(c, { repeatX: 1, repeatY: 1 });
}

// 9. Faded harbor signboard: 汐見漁港 / 注意落水
export function createHarborSignTexture() {
  const c = makeCanvas(512, 384);
  const ctx = c.getContext('2d');
  const rng = mulberry32(909);

  // Sun-bleached cream enamel board
  ctx.fillStyle = '#e7ece8';
  ctx.fillRect(0, 0, 512, 384);

  // Faded teal border
  ctx.strokeStyle = '#477a86';
  ctx.lineWidth = 18;
  ctx.strokeRect(18, 18, 476, 348);

  // Top header band
  ctx.fillStyle = '#3f7684';
  ctx.fillRect(36, 36, 440, 96);
  ctx.fillStyle = '#f1f6f4';
  ctx.font = `700 54px ${FONT_SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('汐見漁港', 256, 86);

  // Warning sub-banner
  ctx.fillStyle = '#d45a44';
  ctx.fillRect(66, 166, 380, 108);
  ctx.fillStyle = '#fbfaf4';
  ctx.font = `700 62px ${FONT_JP}`;
  ctx.fillText('注意落水', 256, 222);

  // Small harbor safety note
  ctx.fillStyle = '#44636e';
  ctx.font = `600 22px ${FONT_JP}`;
  ctx.fillText('足元すべりやすい・関係者以外立入禁止', 256, 316);

  // Bolt heads + rust drips
  const bolts = [[42, 42], [470, 42], [42, 342], [470, 342]];
  for (const [bx, by] of bolts) {
    ctx.fillStyle = '#6f5343';
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();
    const rg = ctx.createLinearGradient(bx, by, bx, by + 58);
    rg.addColorStop(0, 'rgba(155,80,48,0.52)');
    rg.addColorStop(1, 'rgba(155,80,48,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(bx - 3, by, 6, 58);
  }

  // Sun-fade mottled overlay
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = 'rgba(242,246,242,0.16)';
    ctx.beginPath();
    ctx.arc(rng() * 512, rng() * 384, 8 + rng() * 28, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(c, { clamp: true });
}

// 10. Warehouse Auction Blackboard (本日の水揚げ)
export function createBlackboardTexture() {
  const c = makeCanvas(512, 320);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#2d4741';
  ctx.fillRect(0, 0, 512, 320);

  // Chalk dust smear
  const g = ctx.createRadialGradient(260, 160, 20, 260, 160, 260);
  g.addColorStop(0, 'rgba(235,244,238,0.12)');
  g.addColorStop(1, 'rgba(235,244,238,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 320);

  ctx.strokeStyle = '#9d7452';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 306);

  ctx.fillStyle = '#eef5ef';
  ctx.font = `700 30px ${FONT_JP}`;
  ctx.fillText('本日の水揚げ せり値', 36, 54);
  ctx.strokeStyle = 'rgba(240,248,242,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(32, 68); ctx.lineTo(476, 68); ctx.stroke();

  const rows = [
    ['マダイ', '2,400円 / kg'],
    ['マアジ', '  850円 / kg'],
    ['ケンサキイカ', '1,180円 / kg'],
    ['サバ', '  620円 / kg'],
    ['生ワカメ', '  400円 / 束'],
  ];
  ctx.font = `600 26px ${FONT_JP}`;
  rows.forEach(([fish, price], i) => {
    const y = 112 + i * 38;
    ctx.fillStyle = i === 0 ? '#f7dfa0' : '#ebf4ee';
    ctx.fillText(fish, 42, y);
    ctx.fillText(price, 268, y);
  });

  // Little chalk fish doodle
  ctx.strokeStyle = 'rgba(244,244,210,0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(438, 44, 24, 11, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(462, 44); ctx.lineTo(478, 34); ctx.lineTo(478, 54); ctx.closePath();
  ctx.stroke();

  return finalizeTexture(c, { clamp: true });
}

// 11. Waiting Room Faded Ferry Timetable
export function createTimetableTexture() {
  const c = makeCanvas(512, 384);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ece8da';
  ctx.fillRect(0, 0, 512, 384);

  ctx.strokeStyle = '#536f75';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 364);

  ctx.fillStyle = '#3d6d78';
  ctx.fillRect(28, 28, 456, 56);
  ctx.fillStyle = '#f5f6ee';
  ctx.font = `700 30px ${FONT_SERIF}`;
  ctx.textAlign = 'center';
  ctx.fillText('汐見港 定期船時刻表', 256, 66);

  ctx.textAlign = 'left';
  const times = ['06:40', '08:15', '10:30', '12:45', '15:20', '17:10', '18:35'];
  const dest = ['青島', '青島・岬', '青島', '岬港', '青島', '青島・岬', '青島'];

  ctx.font = `700 22px ${FONT_JP}`;
  ctx.fillStyle = '#344c54';
  ctx.fillText('出発', 54, 118);
  ctx.fillText('行先', 160, 118);
  ctx.fillText('備考', 320, 118);

  times.forEach((t, i) => {
    const y = 152 + i * 32;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92,132,140,0.12)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(36, y - 22, 440, 29);
    ctx.fillStyle = i === 4 ? '#a93f2d' : '#1b313a';
    ctx.font = `700 22px Consolas, monospace`;
    ctx.fillText(t, 50, y);
    ctx.font = `700 21px ${FONT_JP}`;
    ctx.fillText(dest[i], 158, y);
    ctx.fillStyle = '#3f5a63';
    ctx.font = `600 17px ${FONT_JP}`;
    ctx.fillText(i === 0 ? '平日のみ' : i === 6 ? '最終便' : '毎日運航', 318, y);
  });

  // Sun-fade tint
  ctx.fillStyle = 'rgba(244,238,214,0.24)';
  ctx.fillRect(0, 0, 512, 384);

  return finalizeTexture(c, { clamp: true });
}

// 12. Clock face texture (slightly crooked hanging clock)
export function createClockTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4f0e4';
  ctx.beginPath(); ctx.arc(128, 128, 122, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3d4f58';
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(128, 128, 118, 0, Math.PI * 2); ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const x1 = 128 + Math.cos(a) * 90;
    const y1 = 128 + Math.sin(a) * 90;
    const x2 = 128 + Math.cos(a) * 106;
    const y2 = 128 + Math.sin(a) * 106;
    ctx.strokeStyle = '#2d4048';
    ctx.lineWidth = i % 3 === 0 ? 6 : 3;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  ctx.fillStyle = '#2d4048';
  ctx.font = `700 26px ${FONT_SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('12', 128, 56);
  ctx.fillText('3', 202, 128);
  ctx.fillText('6', 128, 200);
  ctx.fillText('9', 54, 128);
  return finalizeTexture(c, { clamp: true });
}

// 13. Cockpit glowing radar screen & fishfinder textures
export function createRadarTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#072227';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(92,240,190,0.45)';
  ctx.lineWidth = 2;
  for (let r = 32; r <= 112; r += 26) {
    ctx.beginPath(); ctx.arc(128, 128, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(16, 128); ctx.lineTo(240, 128); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(128, 16); ctx.lineTo(128, 240); ctx.stroke();

  // Sweep cone
  const sg = ctx.createRadialGradient(128, 128, 4, 128, 128, 114);
  sg.addColorStop(0, 'rgba(120,255,200,0.65)');
  sg.addColorStop(1, 'rgba(60,210,160,0.08)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.moveTo(128, 128); ctx.arc(128, 128, 112, -0.8, -0.15); ctx.closePath(); ctx.fill();

  // Harbor contour & blips
  ctx.fillStyle = '#7dffcf';
  [[96, 86, 6], [164, 112, 4], [150, 168, 5], [112, 148, 3]].forEach(([x, y, r]) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  });
  return finalizeTexture(c, { clamp: true });
}

export function createFishfinderTexture() {
  const c = makeCanvas(256, 192);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c2340';
  ctx.fillRect(0, 0, 256, 192);

  // Depth lines
  ctx.strokeStyle = 'rgba(130,200,240,0.28)';
  for (let y = 32; y < 192; y += 36) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  // Seabed profile in bright orange-red
  ctx.fillStyle = '#e86f38';
  ctx.beginPath();
  ctx.moveTo(0, 192);
  for (let x = 0; x <= 256; x += 12) {
    ctx.lineTo(x, 128 + Math.sin(x * 0.04) * 16 + Math.cos(x * 0.09) * 8);
  }
  ctx.lineTo(256, 192);
  ctx.closePath();
  ctx.fill();
  // Fish school arches in neon yellow/green
  ctx.fillStyle = '#99f778';
  [[72, 82], [96, 76], [118, 92], [176, 68], [192, 84]].forEach(([x, y]) => {
    ctx.beginPath(); ctx.ellipse(x, y, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#fff5aa';
  ctx.font = '700 22px Consolas, monospace';
  ctx.fillText('12.4m', 12, 26);
  return finalizeTexture(c, { clamp: true });
}

// 14. Nautical chart & tide table clipped on wooden board
export function createChartTexture() {
  const c = makeCanvas(256, 192);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efe9d4';
  ctx.fillRect(0, 0, 256, 192);

  // Sea contours
  ctx.fillStyle = '#b9dce0';
  ctx.fillRect(10, 10, 160, 172);
  ctx.strokeStyle = '#4e8a98';
  ctx.lineWidth = 1.6;
  for (let r = 20; r <= 70; r += 16) {
    ctx.beginPath(); ctx.ellipse(105, 100, r * 1.1, r * 0.75, 0.3, 0, Math.PI * 2); ctx.stroke();
  }
  // Land mass
  ctx.fillStyle = '#d9cfa8';
  ctx.beginPath(); ctx.moveTo(10, 10); ctx.lineTo(82, 10); ctx.quadraticCurveTo(64, 96, 98, 182); ctx.lineTo(10, 182); ctx.closePath(); ctx.fill();
  // Compass rose
  ctx.strokeStyle = '#b84b39';
  ctx.beginPath(); ctx.arc(132, 46, 16, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(132, 26); ctx.lineTo(132, 66); ctx.moveTo(112, 46); ctx.lineTo(152, 46); ctx.stroke();

  // Tide table curve on right column
  ctx.fillStyle = '#faf6e8';
  ctx.fillRect(178, 10, 68, 172);
  ctx.strokeStyle = '#3d6e82';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let y = 26; y <= 166; y += 6) {
    const x = 212 + Math.sin(y * 0.08) * 20;
    if (y === 26) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  return finalizeTexture(c, { clamp: true });
}

// 15. Catch photo taped near cockpit window
export function createCatchPhotoTexture() {
  const c = makeCanvas(160, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8f6ee';
  ctx.fillRect(0, 0, 160, 128);
  ctx.fillStyle = '#8ec8d2';
  ctx.fillRect(10, 10, 140, 88);
  // Stylized red sea bream silhouette
  ctx.fillStyle = '#e27462';
  ctx.beginPath(); ctx.ellipse(82, 54, 42, 20, -0.1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(122, 50); ctx.lineTo(138, 36); ctx.lineTo(138, 68); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(58, 48, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#243a47';
  ctx.beginPath(); ctx.arc(57, 48, 2, 0, Math.PI * 2); ctx.fill();
  ctx.font = `600 12px ${FONT_JP}`;
  ctx.fillText('汐見沖 大鯛!', 38, 114);
  return finalizeTexture(c, { clamp: true });
}

// 16. Vending machine glowing front panel
export function createVendingFrontTexture() {
  const c = makeCanvas(256, 512);
  const ctx = c.getContext('2d');
  const rng = mulberry32(1616);

  // Cream-teal anime body
  ctx.fillStyle = '#f0f3ee';
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = '#3a7a88';
  ctx.fillRect(0, 0, 256, 58);
  ctx.fillStyle = '#f6f8f4';
  ctx.font = `700 22px ${FONT_JP}`;
  ctx.textAlign = 'center';
  ctx.fillText('しおみドリンク', 128, 38);

  // Lit drink showcase window
  ctx.fillStyle = '#fff9e6';
  ctx.fillRect(18, 72, 220, 228);
  ctx.strokeStyle = '#6c848c';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 72, 220, 228);

  const canColors = ['#3b87b8', '#60a85b', '#e6a03a', '#d95342', '#e8eef2', '#70b2b8', '#6b4d3e'];
  for (let row = 0; row < 3; row++) {
    const sy = 96 + row * 72;
    ctx.fillStyle = '#c4cfd0';
    ctx.fillRect(22, sy + 44, 212, 6);
    for (let col = 0; col < 6; col++) {
      const cx = 30 + col * 34;
      const colHex = canColors[(row * 6 + col) % canColors.length];
      // Can/bottle
      ctx.fillStyle = colHex;
      ctx.fillRect(cx, sy + 8, 22, 34);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(cx + 3, sy + 11, 5, 28);
      // Button + price strip
      ctx.fillStyle = row === 1 && col === 4 ? '#f2a57a' : '#73b3c4';
      ctx.fillRect(cx, sy + 52, 22, 9);
    }
  }

  // Control panel & coin slot
  ctx.fillStyle = '#d3dcda';
  ctx.fillRect(18, 318, 220, 62);
  ctx.fillStyle = '#2d4048';
  ctx.fillRect(180, 330, 32, 38);
  ctx.fillStyle = '#f2be42';
  ctx.fillRect(188, 340, 16, 4);

  // Lower pickup flap
  ctx.fillStyle = '#2d434d';
  ctx.fillRect(24, 404, 208, 74);
  ctx.fillStyle = '#536e78';
  ctx.fillRect(32, 412, 192, 58);

  // Subtle rust along bottom edge
  for (let i = 0; i < 25; i++) {
    ctx.fillStyle = 'rgba(148,82,52,0.38)';
    ctx.fillRect(rng() * 256, 488 + rng() * 24, 8 + rng() * 18, 6 + rng() * 14);
  }
  return finalizeTexture(c, { clamp: true });
}

// 17. Numbered mooring buoy texture
export function createBuoyNumberTexture(numStr = '01', stripeHex = '#e26a3f') {
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#eceee8';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 0, 256, 30);
  ctx.fillRect(0, 98, 256, 30);
  ctx.fillStyle = 'rgba(42,60,68,0.72)';
  ctx.font = '700 46px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numStr, 64, 64);
  ctx.fillText(numStr, 192, 64);
  // Salt-fade spots
  const rng = mulberry32(numStr.charCodeAt(1) * 53);
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = 'rgba(232,238,236,0.28)';
    ctx.fillRect(rng() * 256, rng() * 128, 8 + rng() * 16, 4 + rng() * 10);
  }
  return finalizeTexture(c, { clamp: false });
}

// 18. Blue perforated plastic fish crate texture
export function createCrateBlueTexture() {
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4083a6';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#6ba7c4';
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillStyle = '#255873';
  for (let x = 14; x < 242; x += 28) {
    for (let y = 30; y < 108; y += 26) {
      ctx.fillRect(x, y, 16, 14);
    }
  }
  return finalizeTexture(c, { clamp: true });
}

// 19. Wet rope fiber texture (seamless)
export function createRopeTexture() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d8613a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#993e22';
  ctx.lineWidth = 7;
  for (let y = -128; y < 256; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y + 64); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,190,150,0.32)';
  ctx.lineWidth = 3;
  for (let y = -128; y < 256; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y + 6); ctx.lineTo(128, y + 70); ctx.stroke();
  }
  return finalizeTexture(c, { repeatX: 1, repeatY: 10 });
}

// 20. Fishing net mesh alpha texture (delicate draped net)
export function createFishNetTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = '#486b68';
  ctx.lineWidth = 3.2;
  const step = 20;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i, 256); ctx.lineTo(i + 256, 0); ctx.stroke();
  }
  // Subtle highlight weave
  ctx.strokeStyle = 'rgba(130,175,165,0.45)';
  ctx.lineWidth = 1.2;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath(); ctx.moveTo(i + 2, 0); ctx.lineTo(i + 258, 256); ctx.stroke();
  }
  return finalizeTexture(c, { repeatX: 3, repeatY: 2 });
}

// 21. Layered geological hillside earth/rock cutaway texture (for authentic 360° diorama sides!)
export function createCliffStrataTexture(repeatX = 2) {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');
  const rng = mulberry32(2121);

  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#4f854d');   // Grassy top lip
  g.addColorStop(0.11, '#587846');
  g.addColorStop(0.16, '#7b634e');  // Rich brown topsoil
  g.addColorStop(0.45, '#8c725c');  // Clay loam band
  g.addColorStop(0.72, '#6d6962');  // Weathered rocky sub-soil
  g.addColorStop(1.0, '#4c5960');   // Slate coastal bedrock
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Organic wavy strata layers
  for (let b = 0; b < 5; b++) {
    const by = 40 + b * 44;
    ctx.strokeStyle = b % 2 === 0 ? 'rgba(52,44,38,0.28)' : 'rgba(205,186,162,0.18)';
    ctx.lineWidth = 6 + rng() * 6;
    ctx.beginPath();
    ctx.moveTo(0, by);
    for (let x = 0; x <= 512; x += 32) {
      ctx.lineTo(x, by + Math.sin(x * 0.025 + b * 1.9) * 8 + (rng() - 0.5) * 4);
    }
    ctx.stroke();
  }
  // Embedded pebbles & small stones
  for (let i = 0; i < 160; i++) {
    const x = rng() * 512;
    const y = 38 + rng() * 208;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(130,132,126,0.45)' : 'rgba(62,56,52,0.38)';
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + rng() * 8, 2 + rng() * 4.5, rng() * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Scalloped mossy grass overhang along top edge
  ctx.fillStyle = '#487f4d';
  for (let x = 0; x <= 512; x += 18) {
    ctx.beginPath();
    ctx.arc(x, 12 + Math.sin(x * 0.06) * 5, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(c, { repeatX, repeatY: 1 });
}

// 22. Soft radial circular glow sprite (for warehouse sunlit motes & lamp halos — zero square pixels!)
export function createSoftGlowTexture() {
  const c = makeCanvas(64, 64);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 250, 214, 1.0)');
  g.addColorStop(0.35, 'rgba(255, 238, 170, 0.55)');
  g.addColorStop(1.0, 'rgba(255, 230, 145, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return finalizeTexture(c, { clamp: true });
}
