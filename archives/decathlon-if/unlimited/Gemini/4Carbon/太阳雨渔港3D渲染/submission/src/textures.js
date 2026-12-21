import * as THREE from 'three';
import { mulberry32 } from './prng.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function buildAllTextures() {
  const textures = {};

  // 1. Rain-wet rough concrete deck texture (1024x1024 tileable, high-key watercolor washes + aggregate + expansion joints)
  {
    const rng = mulberry32(101);
    const c = makeCanvas(1024, 1024);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dfe7e8';
    ctx.fillRect(0, 0, 1024, 1024);

    // Soft watercolor washes & damp tide/rain stains
    for (let i = 0; i < 95; i++) {
      const x = rng() * 1024;
      const y = rng() * 1024;
      const r = 36 + rng() * 135;
      const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
      const mode = rng();
      if (mode < 0.45) {
        grad.addColorStop(0, 'rgba(142, 166, 173, 0.22)');
      } else if (mode < 0.82) {
        grad.addColorStop(0, 'rgba(245, 250, 251, 0.24)');
      } else {
        grad.addColorStop(0, 'rgba(156, 168, 158, 0.16)');
      }
      grad.addColorStop(1, 'rgba(200, 212, 215, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine coastal sand/gravel aggregate speckles
    for (let i = 0; i < 5200; i++) {
      const x = rng() * 1024;
      const y = rng() * 1024;
      const sz = 1.0 + rng() * 2.2;
      ctx.fillStyle = rng() > 0.48 ? 'rgba(116, 134, 140, 0.16)' : 'rgba(250, 254, 254, 0.24)';
      ctx.fillRect(x, y, sz, sz);
    }

    // Subtle hairline surface wear & weathered scuffs
    ctx.strokeStyle = 'rgba(126, 144, 150, 0.20)';
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 18; k++) {
      let cx = rng() * 1024;
      let cy = rng() * 1024;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (rng() - 0.5) * 38;
        cy += (rng() - 0.5) * 38;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Concrete slab expansion joints (2x2 slabs per tile, with crisp light bevel & damp joint darkening)
    for (const p of [0, 512]) {
      ctx.fillStyle = 'rgba(136, 156, 162, 0.18)';
      ctx.fillRect(p - 6, 0, 12, 1024);
      ctx.fillRect(0, p - 6, 1024, 12);

      ctx.strokeStyle = 'rgba(248, 252, 253, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p + 3, 0); ctx.lineTo(p + 3, 1024);
      ctx.moveTo(0, p + 3); ctx.lineTo(1024, p + 3);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(104, 124, 130, 0.48)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(p, 0); ctx.lineTo(p, 1024);
      ctx.moveTo(0, p); ctx.lineTo(1024, p);
      ctx.stroke();
    }
    textures.wetConcrete = toTexture(c, 5, 5);
  }

  // 2. Concrete Seawall Blocks + Multi-Band Tidal Watermarks
  // World Y maps from -4.40 (UV.v = 0 -> canvas y = 512) to +1.65 (UV.v = 1 -> canvas y = 0).
  // Waterline y = 0.0 is at UV.v = 4.40 / 6.05 = 0.7273 -> canvas y = (1 - 0.7273) * 512 = 139.6 px!
  {
    const rng = mulberry32(202);
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#cbd6d8';
    ctx.fillRect(0, 0, 512, 512);

    const rows = 10;
    const rowH = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const cols = 4;
      const colW = 512 / cols;
      const offset = (r % 2) * (colW * 0.5);
      for (let k = -1; k <= cols; k++) {
        const x = k * colW + offset;
        const shade = Math.floor(192 + (rng() - 0.5) * 22);
        ctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 10})`;
        ctx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);

        // Top highlight bevel on masonry course
        ctx.fillStyle = 'rgba(244, 250, 251, 0.35)';
        ctx.fillRect(x + 3, y + 3, colW - 6, 3);

        // Formwork tie-hole recess
        ctx.fillStyle = 'rgba(88, 108, 114, 0.34)';
        ctx.beginPath();
        ctx.arc(x + colW * 0.5, y + rowH * 0.5, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // Rough coastal concrete pitting
        for (let s = 0; s < 22; s++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(86, 106, 112, 0.18)' : 'rgba(242, 248, 249, 0.16)';
          ctx.fillRect(x + 4 + rng() * (colW - 8), y + 5 + rng() * (rowH - 10), 2.5 + rng() * 5, 2 + rng() * 4);
        }
      }
      // Horizontal mortar joint
      ctx.fillStyle = 'rgba(78, 98, 104, 0.62)';
      ctx.fillRect(0, y, 512, 3);
    }

    // Layered tidal lines & long-term immersion bands centered around waterline py = 140px
    const bands = [
      { y0: 104, y1: 142, col: 'rgba(72, 100, 92, 0.44)' },   // Upper splash & high-tide band
      { y0: 130, y1: 186, col: 'rgba(42, 78, 66, 0.68)' },    // Rich intertidal green-teal algal belt
      { y0: 174, y1: 270, col: 'rgba(46, 86, 82, 0.48)' },    // Low-tide barnacle/moss zone
      { y0: 255, y1: 512, col: 'rgba(38, 76, 84, 0.40)' },    // Deep submerged marine patina
    ];
    for (const b of bands) {
      const g = ctx.createLinearGradient(0, b.y0, 0, b.y1);
      g.addColorStop(0, 'rgba(48, 78, 74, 0)');
      g.addColorStop(0.32, b.col);
      g.addColorStop(0.78, b.col);
      g.addColorStop(1, 'rgba(42, 74, 76, 0.16)');
      ctx.fillStyle = g;
      ctx.fillRect(0, b.y0, 512, b.y1 - b.y0);
    }

    // Distinct wavy tidal watermark lines of varying darkness (3.1 表面具有深浅不一的潮位线)
    const tideSpecs = [
      { y: 115, alpha: 0.34, w: 2.0 },
      { y: 128, alpha: 0.52, w: 2.6 },
      { y: 140, alpha: 0.72, w: 3.2 },
      { y: 154, alpha: 0.60, w: 2.5 },
      { y: 171, alpha: 0.42, w: 2.0 },
      { y: 192, alpha: 0.28, w: 1.8 },
    ];
    tideSpecs.forEach((ts, idx) => {
      ctx.strokeStyle = `rgba(36, 68, 58, ${ts.alpha})`;
      ctx.lineWidth = ts.w;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 8) {
        const wy = ts.y + Math.sin(x * 0.036 + idx * 1.6) * 3.5 + (rng() - 0.5) * 2.2;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    });

    textures.seawallBlocks = toTexture(c, 1, 1);
    textures.seawallBlocksWide = toTexture(c, 3, 1);
  }

  // 3. Weathered Yellow & Black Diagonal Hazard Curb
  {
    const rng = mulberry32(303);
    const c = makeCanvas(512, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f1c23a';
    ctx.fillRect(0, 0, 512, 128);

    ctx.fillStyle = '#29343a';
    const stripeW = 32;
    for (let x = -128; x < 640; x += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + stripeW, 0);
      ctx.lineTo(x + stripeW - 96, 128);
      ctx.lineTo(x - 96, 128);
      ctx.closePath();
      ctx.fill();
    }

    // Natural paint chips & cement wear along curb edge (4.1 漆面具有自然磨损)
    for (let i = 0; i < 310; i++) {
      const x = rng() * 512;
      const y = rng() < 0.68 ? rng() * 30 : rng() * 128;
      ctx.fillStyle = rng() > 0.3 ? 'rgba(210, 219, 221, 0.72)' : 'rgba(128, 142, 146, 0.45)';
      ctx.fillRect(x, y, 3 + rng() * 11, 2 + rng() * 6);
    }
    textures.hazardStripes = toTexture(c, 6, 1);
  }

  // 4. Clean White Boat Hull Paint with Crisp Marine-Blue Sheer Stripe & Localized Rust Streaks
  // Note: UV.v = 1 (gunwale) -> canvas y = 0; UV.v = 0 (keel) -> canvas y = 256!
  {
    const rng = mulberry32(404);
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f6fbfb';
    ctx.fillRect(0, 0, 512, 256);

    // Top gunwale white rub-strake lip (y = 0..15) + crisp marine-blue sheer stripe (y = 15..33) + thin teal pin-stripe
    ctx.fillStyle = '#34819b';
    ctx.fillRect(0, 15, 512, 18);
    ctx.fillStyle = '#5ab5be';
    ctx.fillRect(0, 36, 512, 4);

    // Scupper drain slots & restrained localized rust streaks dripping DOWNWARD (5.1 船体以干净的白色船漆为主，局部带斑驳锈迹)
    const scupperXs = [86, 178, 282, 372, 448];
    for (const sx of scupperXs) {
      ctx.fillStyle = '#485a61';
      ctx.fillRect(sx - 6, 48, 12, 5);
      const h = 28 + rng() * 52;
      const g = ctx.createLinearGradient(sx, 52, sx, 52 + h);
      g.addColorStop(0, 'rgba(176, 90, 50, 0.72)');
      g.addColorStop(0.45, 'rgba(188, 108, 64, 0.34)');
      g.addColorStop(1, 'rgba(188, 108, 64, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - 3, 52, 6 + rng() * 4, h);
    }

    // Subtle fender rub scuffs & minor rust spots along mid-hull
    for (let i = 0; i < 9; i++) {
      const x = 30 + rng() * 452;
      const y = 34 + rng() * 110;
      const h = 14 + rng() * 34;
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, 'rgba(172, 92, 56, 0.52)');
      g.addColorStop(1, 'rgba(172, 92, 56, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - 2, y, 3 + rng() * 5, h);
    }

    // Boot-top waterline stripe & lower submerged anti-fouling red-brown paint (y = 196..256 -> sits right at waterline!)
    ctx.fillStyle = '#2d687d';
    ctx.fillRect(0, 190, 512, 6);
    ctx.fillStyle = 'rgba(172, 82, 66, 0.88)';
    ctx.fillRect(0, 196, 512, 60);

    textures.boatHull = toTexture(c, 1, 1);
  }

  // 5. Faded Harbor Name & Warning Signboard ("汐見漁港 / 注意落水")
  {
    const rng = mulberry32(505);
    const c = makeCanvas(512, 384);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e8efee';
    ctx.fillRect(0, 0, 512, 384);

    ctx.strokeStyle = '#4b7e8e';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 484, 356);

    ctx.fillStyle = '#3b7385';
    ctx.fillRect(24, 24, 464, 78);
    ctx.fillStyle = '#f4f9f9';
    ctx.font = 'bold 44px "Shippori Mincho B1 Medium", "Source Han Serif CN", "Yu Gothic", serif';
    ctx.textAlign = 'center';
    ctx.fillText('汐 見 漁 港', 256, 79);

    ctx.fillStyle = '#cf5c44';
    ctx.font = 'bold 54px "Source Han Sans CN", "Noto Sans SC", "Yu Gothic", sans-serif';
    ctx.fillText('注意落水', 256, 186);

    ctx.fillStyle = '#3e5963';
    ctx.font = 'bold 28px "Yu Gothic", "Noto Sans SC", sans-serif';
    ctx.fillText('岸壁・階段すべりやすい', 256, 246);
    ctx.font = '22px "Yu Gothic", "Noto Sans SC", sans-serif';
    ctx.fillStyle = '#59747d';
    ctx.fillText('関係者以外立入注意 ・ 汐見町漁協', 256, 312);

    // Sun-fading & rust streaks around corner bolts
    for (const [bx, by] of [[34, 34], [478, 34], [34, 350], [478, 350]]) {
      ctx.fillStyle = '#7d4a35';
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();
      const rg = ctx.createLinearGradient(bx, by, bx, by + 48);
      rg.addColorStop(0, 'rgba(155, 84, 48, 0.55)');
      rg.addColorStop(1, 'rgba(155, 84, 48, 0)');
      ctx.fillStyle = rg;
      ctx.fillRect(bx - 5, by, 10, 48);
    }
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = 'rgba(236, 243, 243, 0.25)';
      ctx.fillRect(rng() * 512, rng() * 384, 8 + rng() * 26, 4 + rng() * 12);
    }
    textures.harborSign = toTexture(c);
  }

  // 6. Fishery Co-op Warehouse Sign & Auction Blackboard ("黑板上写着拍卖价格")
  {
    const c = makeCanvas(512, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dde7e8';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#51737d';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = '#2b5260';
    ctx.font = 'bold 42px "Shippori Mincho B1 Medium", "Source Han Serif CN", serif';
    ctx.textAlign = 'center';
    ctx.fillText('汐見漁業協同組合 荷捌所', 256, 78);
    textures.coopSign = toTexture(c);
  }

  {
    const c = makeCanvas(512, 320);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#213f36';
    ctx.fillRect(0, 0, 512, 320);
    // Chalk dust smudge
    ctx.fillStyle = 'rgba(235, 246, 240, 0.09)';
    ctx.fillRect(22, 22, 468, 276);

    ctx.strokeStyle = 'rgba(236, 246, 241, 0.62)';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(18, 18, 476, 284);
    ctx.beginPath();
    ctx.moveTo(18, 76); ctx.lineTo(494, 76);
    ctx.moveTo(222, 76); ctx.lineTo(222, 302);
    ctx.moveTo(362, 76); ctx.lineTo(362, 302);
    ctx.stroke();

    ctx.fillStyle = '#f5f9f3';
    ctx.font = 'bold 29px "KaiTi", "STKaiti", "Yu Gothic", serif';
    ctx.textAlign = 'left';
    ctx.fillText('本日競り値（kg単価）  11/13', 34, 57);

    const items = [
      ['真鯛 (マダイ)', '¥2,450', '天然・特上'],
      ['真鯵 (マアジ)', '¥  980', '定置網'],
      ['鯖   (サバ)',   '¥  840', '朝獲れ'],
      ['障泥烏賊',       '¥3,100', '活〆'],
      ['鰤   (ブリ)',   '¥1,890', '一本釣'],
    ];
    ctx.font = '24px "KaiTi", "STKaiti", "Yu Gothic", sans-serif';
    items.forEach(([fish, price, note], idx) => {
      const y = 116 + idx * 40;
      ctx.fillStyle = '#f3f8f2';
      ctx.fillText(fish, 32, y);
      ctx.fillStyle = '#ffe692';
      ctx.fillText(price, 236, y);
      ctx.fillStyle = '#bce6db';
      ctx.fillText(note, 374, y);
    });
    textures.auctionBlackboard = toTexture(c);
  }

  // 7. Ferry Waiting Room Sign, Faded Timetable, Island Route Map Poster, Clock
  {
    const c = makeCanvas(512, 112);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f1f6f5';
    ctx.fillRect(0, 0, 512, 112);
    ctx.strokeStyle = '#487987';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 500, 100);
    ctx.fillStyle = '#2b5b6a';
    ctx.font = 'bold 40px "Zen Kaku Gothic New Medium", "Yu Gothic", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('汐見港 連絡船待合所', 256, 70);
    textures.ferrySign = toTexture(c);
  }

  {
    const rng = mulberry32(707);
    const c = makeCanvas(384, 512);
    const ctx = c.getContext('2d');
    // Sun-bleached aged paper with slight yellowed corners (褪色的航班时刻表)
    const pg = ctx.createLinearGradient(0, 0, 384, 512);
    pg.addColorStop(0, '#f3eedf');
    pg.addColorStop(1, '#e8dfc9');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, 384, 512);

    ctx.fillStyle = '#63939c';
    ctx.fillRect(20, 20, 344, 64);
    ctx.fillStyle = '#faf8f2';
    ctx.font = 'bold 30px "Yu Gothic", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('定期船 発着時刻表', 192, 62);

    ctx.strokeStyle = '#8da5a8';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, 344, 470);

    const rows = [
      ['07 : 15', '青島・本港 行'],
      ['09 : 40', '青島・岬浦 行'],
      ['12 : 30', '本港 直行便'],
      ['15 : 50', '青島・本港 行'],
      ['17 : 45', '最終 本港 行'],
    ];
    rows.forEach(([time, dest], i) => {
      const y = 138 + i * 66;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(138, 175, 182, 0.15)' : 'rgba(0,0,0,0)';
      ctx.fillRect(24, y - 36, 336, 52);
      ctx.fillStyle = '#c46f58';
      ctx.font = 'bold 28px "Consolas", "Yu Gothic", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(time, 38, y);
      ctx.fillStyle = '#4e656b';
      ctx.font = '22px "Yu Gothic", "Noto Sans SC", sans-serif';
      ctx.fillText(dest, 168, y);
    });
    ctx.fillStyle = '#7e8f90';
    ctx.font = '18px "Yu Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('荒天時は欠航する場合があります', 192, 468);

    // Sun-bleached fade patches
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(248, 245, 236, 0.22)';
      ctx.fillRect(rng() * 384, rng() * 512, 16 + rng() * 44, 10 + rng() * 28);
    }
    textures.ferryTimetable = toTexture(c);
  }

  // Coastal Island Ferry Route Map Poster for Waiting Room North Wall
  {
    const c = makeCanvas(384, 288);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dceef0';
    ctx.fillRect(0, 0, 384, 288);
    ctx.strokeStyle = '#6c929c';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 364, 268);
    // Stylized islands
    ctx.fillStyle = '#8ab896';
    ctx.beginPath();
    ctx.moveTo(18, 180); ctx.quadraticCurveTo(95, 145, 125, 210); ctx.lineTo(18, 268); ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(275, 105, 58, 34, -0.25, 0, Math.PI * 2);
    ctx.fill();
    // Dotted ferry route
    ctx.setLineDash([8, 7]);
    ctx.strokeStyle = '#d4654c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(105, 185); ctx.quadraticCurveTo(185, 130, 232, 115);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#2d5766';
    ctx.font = 'bold 22px "Yu Gothic", "Noto Sans SC", sans-serif';
    ctx.fillText('汐見 〜 青島 航路案内', 28, 46);
    textures.islandRoutePoster = toTexture(c);
  }

  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8f5ec';
    ctx.beginPath();
    ctx.arc(128, 128, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4c6269';
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.fillStyle = '#2f434a';
    ctx.font = 'bold 24px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let h = 1; h <= 12; h++) {
      const ang = (h * Math.PI) / 6 - Math.PI / 2;
      ctx.fillText(String(h), 128 + Math.cos(ang) * 90, 128 + Math.sin(ang) * 90);
    }
    for (let m = 0; m < 60; m++) {
      const ang = (m * Math.PI) / 30;
      const r0 = m % 5 === 0 ? 105 : 110;
      ctx.strokeStyle = '#3b5159';
      ctx.lineWidth = m % 5 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(ang) * r0, 128 + Math.sin(ang) * r0);
      ctx.lineTo(128 + Math.cos(ang) * 115, 128 + Math.sin(ang) * 115);
      ctx.stroke();
    }
    textures.clockDial = toTexture(c);
  }

  // 8. Vending Machine Illuminated Front
  {
    const c = makeCanvas(256, 512);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#eef5f6';
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#3884a0';
    ctx.fillRect(0, 320, 256, 192);

    // Glowing drink display window
    ctx.fillStyle = '#fff9e6';
    ctx.fillRect(18, 32, 220, 228);
    ctx.strokeStyle = '#86a2ab';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 32, 220, 228);

    const canColors = ['#e35b48', '#3da1c4', '#63b86c', '#f2b63d', '#4c75b8', '#e88a3e'];
    for (let row = 0; row < 3; row++) {
      const sy = 50 + row * 68;
      ctx.fillStyle = '#cfdce0';
      ctx.fillRect(24, sy + 44, 208, 8);
      for (let col = 0; col < 6; col++) {
        const cx = 32 + col * 33;
        ctx.fillStyle = canColors[(row * 3 + col) % canColors.length];
        ctx.fillRect(cx, sy + 5, 23, 37);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(cx + 3, sy + 14, 17, 8);
      }
      ctx.fillStyle = row === 2 ? '#d95745' : '#3a8cb5';
      ctx.fillRect(24, sy + 45, 208, 6);
    }

    ctx.fillStyle = '#25353c';
    ctx.fillRect(28, 360, 144, 88);
    ctx.fillStyle = '#dce8eb';
    ctx.fillRect(184, 278, 46, 56);
    textures.vendingFront = toTexture(c);
  }

  // 9. Wheelhouse Interior Screens & Documents (Radar, Fishfinder, Chart+Tide, Omamori, Catch Photo)
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0b2528';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#40f5cb';
    ctx.lineWidth = 2.2;
    for (const r of [36, 72, 108]) {
      ctx.beginPath(); ctx.arc(128, 128, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(16, 128); ctx.lineTo(240, 128);
    ctx.moveTo(128, 16); ctx.lineTo(128, 240);
    ctx.stroke();
    ctx.fillStyle = 'rgba(92, 255, 202, 0.82)';
    ctx.beginPath();
    ctx.moveTo(45, 70); ctx.lineTo(115, 62); ctx.lineTo(148, 88); ctx.lineTo(95, 105); ctx.closePath();
    ctx.fill();
    ctx.fillRect(156, 114, 26, 11);
    ctx.fillRect(90, 162, 15, 10);
    const sg = ctx.createLinearGradient(128, 128, 225, 65);
    sg.addColorStop(0, 'rgba(95, 255, 208, 0.56)');
    sg.addColorStop(1, 'rgba(95, 255, 208, 0.05)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.arc(128, 128, 108, -0.88, -0.22);
    ctx.closePath();
    ctx.fill();
    textures.radarScreen = toTexture(c);
  }

  {
    const c = makeCanvas(256, 192);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f2843';
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = '#dd5c39';
    ctx.beginPath();
    ctx.moveTo(0, 192);
    for (let x = 0; x <= 256; x += 8) {
      const y = 134 + Math.sin(x * 0.04) * 18 + Math.cos(x * 0.09) * 8;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(256, 192);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffdc60';
    for (const [fx, fy] of [[66, 82], [84, 74], [98, 88], [162, 68], [178, 74], [194, 62]]) {
      ctx.fillRect(fx, fy, 13, 6);
    }
    ctx.fillStyle = '#7ff6ff';
    ctx.font = 'bold 21px Consolas, monospace';
    ctx.fillText('14.8m', 14, 28);
    ctx.fillText('18.2°C', 168, 28);
    textures.fishFinder = toTexture(c);
  }

  {
    const c = makeCanvas(256, 320);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f7f3e3';
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = '#d7e2c5';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(155, 0); ctx.lineTo(120, 95); ctx.lineTo(42, 130); ctx.lineTo(0, 150);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#569cb3';
    ctx.lineWidth = 2;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.arc(185, 115, 35 + k * 24, 1.5, 4.4);
      ctx.stroke();
    }
    ctx.strokeStyle = '#c25b4a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(194, 64, 22, 0, Math.PI * 2);
    ctx.moveTo(194, 36); ctx.lineTo(194, 92);
    ctx.moveTo(166, 64); ctx.lineTo(222, 64);
    ctx.stroke();

    // Lower half: Tide Table Curve ("潮汐表")
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(14, 180, 228, 126);
    ctx.strokeStyle = '#6c858d';
    ctx.strokeRect(14, 180, 228, 126);
    ctx.fillStyle = '#314f59';
    ctx.font = 'bold 18px "Yu Gothic", sans-serif';
    ctx.fillText('汐見港 潮汐表 11月', 24, 204);
    ctx.strokeStyle = '#2b84a3';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    for (let x = 24; x <= 232; x += 4) {
      const y = 258 + Math.sin((x - 24) * 0.058) * 27;
      if (x === 24) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    textures.chartAndTide = toTexture(c);
  }

  {
    // Omamori charm ("海上安全") & Fish Catch Photo ("渔获照片")
    const c1 = makeCanvas(128, 192);
    const ctx1 = c1.getContext('2d');
    ctx1.fillStyle = '#d64137';
    ctx1.fillRect(0, 0, 128, 192);
    ctx1.strokeStyle = '#f6d26d';
    ctx1.lineWidth = 8;
    ctx1.strokeRect(10, 10, 108, 172);
    ctx1.fillStyle = '#fbf6e7';
    ctx1.fillRect(34, 24, 60, 144);
    ctx1.fillStyle = '#29221e';
    ctx1.font = 'bold 29px "Shippori Mincho B1 Medium", "Source Han Serif CN", serif';
    ctx1.textAlign = 'center';
    ['海', '上', '安', '全'].forEach((ch, i) => ctx1.fillText(ch, 64, 57 + i * 31));
    textures.omamori = toTexture(c1);

    const c2 = makeCanvas(192, 160);
    const ctx2 = c2.getContext('2d');
    ctx2.fillStyle = '#faf8f2';
    ctx2.fillRect(0, 0, 192, 160);
    ctx2.fillStyle = '#a8dbe3';
    ctx2.fillRect(14, 14, 164, 108);
    ctx2.fillStyle = '#4ca8ad';
    ctx2.fillRect(14, 78, 164, 44);
    ctx2.fillStyle = '#e36f5b';
    ctx2.beginPath();
    ctx2.ellipse(92, 68, 48, 22, -0.08, 0, Math.PI * 2);
    ctx2.fill();
    ctx2.beginPath();
    ctx2.moveTo(136, 65); ctx2.lineTo(158, 48); ctx2.lineTo(155, 82); ctx2.closePath();
    ctx2.fill();
    ctx2.fillStyle = '#223136';
    ctx2.beginPath(); ctx2.arc(58, 63, 4, 0, Math.PI * 2); ctx2.fill();
    ctx2.font = 'bold 16px "KaiTi", "Yu Gothic", sans-serif';
    ctx2.textAlign = 'center';
    ctx2.fillText('大漁 真鯛 68cm', 96, 145);
    textures.catchPhoto = toTexture(c2);
  }

  // 10. Japanese Kawara Roof Tiles & Seabed Gravel
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#475c68';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) {
      const g = ctx.createLinearGradient(x, 0, x + 32, 0);
      g.addColorStop(0, '#364852');
      g.addColorStop(0.45, '#5b7482');
      g.addColorStop(1, '#30414a');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 32, 256);
    }
    ctx.strokeStyle = 'rgba(28, 40, 46, 0.58)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }
    textures.kawaraTiles = toTexture(c, 3, 2);
  }

  {
    const rng = mulberry32(909);
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8faaa6';
    ctx.fillRect(0, 0, 512, 512);
    const pebbleCols = ['#769592', '#a5bcb6', '#678482', '#bad0c9', '#5a7777'];
    for (let i = 0; i < 1100; i++) {
      const x = rng() * 512;
      const y = rng() * 512;
      const rx = 3 + rng() * 9.5;
      const ry = 2 + rng() * 7;
      ctx.fillStyle = pebbleCols[Math.floor(rng() * pebbleCols.length)];
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    textures.seabedGravel = toTexture(c, 4, 4);
  }

  // 11. Diorama Base Cross-Section Cutaway Texture (2.1 底座侧壁清晰可见，强化微缩模型的实体感)
  {
    const rng = mulberry32(1111);
    const c = makeCanvas(1024, 512);
    const ctx = c.getContext('2d');

    // Top layer (y = 0..92px): Poured coastal concrete deck slab cross-section
    ctx.fillStyle = '#cfdadb';
    ctx.fillRect(0, 0, 1024, 94);
    // Vertical concrete panel joints
    ctx.strokeStyle = 'rgba(112, 130, 136, 0.35)';
    ctx.lineWidth = 2;
    for (let x = 128; x < 1024; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 92); ctx.stroke();
    }
    for (let x = 64; x < 1024; x += 128) {
      ctx.fillStyle = 'rgba(92, 110, 116, 0.48)';
      ctx.beginPath(); ctx.arc(x, 46, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(96, 114, 120, 0.55)';
    ctx.fillRect(0, 91, 1024, 4);

    // Middle layer (y = 94..225px): Compacted crushed coastal stone sub-base
    ctx.fillStyle = '#aebbbe';
    ctx.fillRect(0, 94, 1024, 132);
    const gravelShades = ['#96a7ab', '#becace', '#86979b', '#c9d4d6'];
    for (let i = 0; i < 820; i++) {
      const gx = rng() * 1024;
      const gy = 98 + rng() * 122;
      ctx.fillStyle = gravelShades[Math.floor(rng() * gravelShades.length)];
      ctx.beginPath();
      ctx.ellipse(gx, gy, 4 + rng() * 8.5, 2.5 + rng() * 4.5, (rng() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(82, 98, 104, 0.50)';
    ctx.fillRect(0, 224, 1024, 3);

    // Lower layer (y = 226..512px): Stratified coastal bedrock / harbor foundation masonry
    const rockGrad = ctx.createLinearGradient(0, 226, 0, 512);
    rockGrad.addColorStop(0, '#9baab0');
    rockGrad.addColorStop(0.5, '#899a9f');
    rockGrad.addColorStop(1, '#75878c');
    ctx.fillStyle = rockGrad;
    ctx.fillRect(0, 226, 1024, 286);

    ctx.strokeStyle = 'rgba(66, 82, 88, 0.36)';
    for (let sy = 258; sy < 500; sy += 36) {
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let x = 0; x <= 1024; x += 16) {
        const wy = sy + Math.sin(x * 0.018 + sy) * 3.5;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }

    textures.dioramaCutaway = toTexture(c, 2, 1);
  }

  // 12. Weathered Cedar Plank Texture for Inverted Wooden Sampan ("倒扣着的小木舢板")
  {
    const rng = mulberry32(1313);
    const c = makeCanvas(512, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#a48465';
    ctx.fillRect(0, 0, 512, 256);

    const planks = 6;
    const ph = 256 / planks;
    const plankColors = ['#aa8a6b', '#9d7d5f', '#af8f70', '#97775a', '#a68667', '#907054'];
    for (let p = 0; p < planks; p++) {
      const py = p * ph;
      ctx.fillStyle = plankColors[p % plankColors.length];
      ctx.fillRect(0, py + 1, 512, ph - 2);

      for (let g = 0; g < 18; g++) {
        const gy = py + 3 + rng() * (ph - 6);
        ctx.strokeStyle = rng() > 0.5 ? 'rgba(90, 64, 42, 0.24)' : 'rgba(220, 196, 168, 0.20)';
        ctx.lineWidth = 1 + rng() * 1.4;
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 32) {
          const wy = gy + Math.sin(x * 0.02 + g + p) * 1.6;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(66, 46, 32, 0.74)';
      ctx.fillRect(0, py, 512, 2.5);
    }

    // Damp moss patina near gunwale (top of canvas = UV.v=1 = gunwale) & salt bleach near keel (bottom = UV.v=0 = keel)
    const dampGrad = ctx.createLinearGradient(0, 0, 0, 56);
    dampGrad.addColorStop(0, 'rgba(56, 74, 64, 0.44)');
    dampGrad.addColorStop(1, 'rgba(56, 74, 64, 0)');
    ctx.fillStyle = dampGrad;
    ctx.fillRect(0, 0, 512, 56);

    const keelBleach = ctx.createLinearGradient(0, 200, 0, 256);
    keelBleach.addColorStop(0, 'rgba(218, 212, 200, 0)');
    keelBleach.addColorStop(1, 'rgba(218, 212, 200, 0.30)');
    ctx.fillStyle = keelBleach;
    ctx.fillRect(0, 200, 512, 56);

    textures.woodenSampan = toTexture(c, 1, 1);
  }

  return textures;
}

/**
 * Generates a custom faded buoy number texture or boat registration plaque.
 */
export function makeNumberedTexture(label, bgHex = '#eb7b46', textHex = '#f7f8f2') {
  const rng = mulberry32(label.charCodeAt(0) * 97 + label.length * 31);
  const c = makeCanvas(256, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = textHex;
  ctx.font = 'bold 52px "Consolas", "Yu Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 64);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = bgHex;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(rng() * 256, rng() * 128, 4 + rng() * 14, 3 + rng() * 8);
  }
  return toTexture(c);
}
