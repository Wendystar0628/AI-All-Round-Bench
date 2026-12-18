// Procedural Canvas PBR textures for 《网络安全攻防战》 — zero external image downloads needed!
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext('2d') };
}

function finalizeTex(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTextureLibrary() {
  const lib = {};

  // 1. Normal Link Roadbed (albedo, bump, emissive)
  {
    const { c, ctx } = makeCanvas(256, 256);
    const { c: cb, ctx: ctxB } = makeCanvas(256, 256);
    const { c: ce, ctx: ctxE } = makeCanvas(256, 256);

    ctx.fillStyle = '#1b2839';
    ctx.fillRect(0, 0, 256, 256);
    ctxB.fillStyle = '#606060';
    ctxB.fillRect(0, 0, 256, 256);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 256, 256);

    // Subtle micro-bevel brushed lines
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(0, y, 256, 4);
      ctxB.fillStyle = y % 16 === 0 ? '#747474' : '#565656';
      ctxB.fillRect(0, y, 256, 4);
    }

    // Center recessed fiber trace
    ctx.fillStyle = '#121d2b';
    ctx.fillRect(28, 28, 200, 200);
    ctxB.fillStyle = '#383838';
    ctxB.fillRect(28, 28, 200, 200);

    // Panel grid seams
    ctx.strokeStyle = '#314968';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 244, 244);
    ctxB.strokeStyle = '#c8c8c8';
    ctxB.lineWidth = 6;
    ctxB.strokeRect(6, 6, 244, 244);

    // Subtle inner cross etching
    ctx.strokeStyle = 'rgba(71, 130, 190, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, 28); ctx.lineTo(128, 228);
    ctx.moveTo(28, 128); ctx.lineTo(228, 128);
    ctx.stroke();

    // Glowing corner edge ticks
    ctxE.fillStyle = '#1c5a8a';
    ctxE.fillRect(18, 18, 36, 5); ctxE.fillRect(18, 18, 5, 36);
    ctxE.fillRect(202, 18, 36, 5); ctxE.fillRect(233, 18, 5, 36);
    ctxE.fillRect(18, 233, 36, 5); ctxE.fillRect(18, 202, 5, 36);
    ctxE.fillRect(202, 233, 36, 5); ctxE.fillRect(233, 202, 5, 36);

    ctxE.strokeStyle = '#113c5e';
    ctxE.lineWidth = 3;
    ctxE.strokeRect(36, 36, 184, 184);

    // Rivets
    ctx.fillStyle = '#4f6f91';
    ctxB.fillStyle = '#f0f0f0';
    for (const [rx, ry] of [[20, 20], [236, 20], [20, 236], [236, 236]]) {
      ctx.beginPath(); ctx.arc(rx, ry, 5, 0, Math.PI * 2); ctx.fill();
      ctxB.beginPath(); ctxB.arc(rx, ry, 5, 0, Math.PI * 2); ctxB.fill();
    }

    lib.linkMap = finalizeTex(c, 1, 1, true);
    lib.linkBump = finalizeTex(cb, 1, 1, false);
    lib.linkEmissive = finalizeTex(ce, 1, 1, true);
  }

  // 2. Legacy Link Roadbed (aged brass/amber ribbed caution corridor)
  {
    const { c, ctx } = makeCanvas(256, 256);
    const { c: cb, ctx: ctxB } = makeCanvas(256, 256);
    const { c: ce, ctx: ctxE } = makeCanvas(256, 256);

    ctx.fillStyle = '#31261a';
    ctx.fillRect(0, 0, 256, 256);
    ctxB.fillStyle = '#585858';
    ctxB.fillRect(0, 0, 256, 256);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 256, 256);

    // Diagonal amber hazard stripes along border
    ctx.save();
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 14;
    for (let i = -256; i < 512; i += 36) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke();
    }
    ctx.restore();

    // Inner ribbed brass deck
    ctx.fillStyle = '#292016';
    ctx.fillRect(22, 22, 212, 212);
    for (let y = 30; y < 226; y += 20) {
      ctx.fillStyle = '#473620';
      ctx.fillRect(28, y, 200, 10);
      ctxB.fillStyle = '#b8b8b8';
      ctxB.fillRect(28, y, 200, 10);
      ctxE.fillStyle = '#4a2906';
      ctxE.fillRect(40, y + 3, 176, 3);
    }

    // Oxidized center scan bars
    ctxE.fillStyle = '#c26c0c';
    ctxE.fillRect(20, 20, 216, 6);
    ctxE.fillRect(20, 230, 216, 6);
    ctxE.fillRect(20, 20, 6, 216);
    ctxE.fillRect(230, 20, 6, 216);

    // Legacy diamond glyph in center
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 72); ctx.lineTo(184, 128); ctx.lineTo(128, 184); ctx.lineTo(72, 128);
    ctx.closePath();
    ctx.stroke();

    lib.legacyMap = finalizeTex(c, 1, 1, true);
    lib.legacyBump = finalizeTex(cb, 1, 1, false);
    lib.legacyEmissive = finalizeTex(ce, 1, 1, true);
  }

  // 3. Elevated Platform Tile (crisp brushed titanium/ceramic pad with circular socket)
  {
    const { c, ctx } = makeCanvas(256, 256);
    const { c: cb, ctx: ctxB } = makeCanvas(256, 256);
    const { c: ce, ctx: ctxE } = makeCanvas(256, 256);

    ctx.fillStyle = '#33465b';
    ctx.fillRect(0, 0, 256, 256);
    ctxB.fillStyle = '#707070';
    ctxB.fillRect(0, 0, 256, 256);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 256, 256);

    // Subtle metallic grain
    for (let x = 0; x < 256; x += 2) {
      ctx.fillStyle = x % 4 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
      ctx.fillRect(x, 0, 1, 256);
    }

    // Beveled outer rim
    ctx.strokeStyle = '#607a96';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 240, 240);
    ctxB.strokeStyle = '#e0e0e0';
    ctxB.lineWidth = 12;
    ctxB.strokeRect(8, 8, 240, 240);

    // Circular deployment socket ring
    ctx.fillStyle = '#253445';
    ctx.beginPath(); ctx.arc(128, 128, 82, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#84a5c6';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(128, 128, 82, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([18, 14]);
    ctx.strokeStyle = '#4f7ca8';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(128, 128, 56, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // Corner mounting bolts
    ctx.fillStyle = '#9bb6d1';
    ctxE.fillStyle = '#28648f';
    for (const [bx, by] of [[32, 32], [224, 32], [32, 224], [224, 224]]) {
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.fill();
      ctxE.beginPath(); ctxE.arc(bx, by, 4, 0, Math.PI * 2); ctxE.fill();
    }

    // Small center cross
    ctxE.fillStyle = '#235e86';
    ctxE.fillRect(114, 126, 28, 4);
    ctxE.fillRect(126, 114, 4, 28);

    lib.platformMap = finalizeTex(c, 1, 1, true);
    lib.platformBump = finalizeTex(cb, 1, 1, false);
    lib.platformEmissive = finalizeTex(ce, 1, 1, true);
  }

  // 4. Server Rack Facade (Map 1 obstacles)
  {
    const { c, ctx } = makeCanvas(256, 256);
    const { c: ce, ctx: ctxE } = makeCanvas(256, 256);
    ctx.fillStyle = '#182436';
    ctx.fillRect(0, 0, 256, 256);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 256, 256);

    for (let row = 0; row < 12; row++) {
      const y = 12 + row * 20;
      ctx.fillStyle = '#24354c';
      ctx.fillRect(14, y, 228, 14);
      ctx.fillStyle = '#0f1724';
      ctx.fillRect(24, y + 3, 140, 8);
      for (let i = 0; i < 6; i++) {
        const lx = 176 + i * 10;
        const lit = (row * 7 + i * 3) % 5 !== 0;
        if (lit) {
          const col = (row + i) % 6 === 0 ? '#f59e0b' : '#2ee6d6';
          ctx.fillStyle = col;
          ctx.fillRect(lx, y + 4, 6, 6);
          ctxE.fillStyle = col;
          ctxE.fillRect(lx, y + 4, 6, 6);
        }
      }
    }
    lib.serverMap = finalizeTex(c, 1, 1, true);
    lib.serverEmissive = finalizeTex(ce, 1, 1, true);
  }

  // 5. Industrial Bunker Hazard Texture (Map 3 obstacles)
  {
    const { c, ctx } = makeCanvas(256, 256);
    const { c: ce, ctx: ctxE } = makeCanvas(256, 256);
    ctx.fillStyle = '#2c2924';
    ctx.fillRect(0, 0, 256, 256);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 256, 256);

    // Hazard stripe band at base and top
    for (const bandY of [0, 224]) {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(0, bandY, 256, 32);
      ctx.fillStyle = '#1f1c17';
      for (let i = -64; i < 320; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, bandY); ctx.lineTo(i + 16, bandY);
        ctx.lineTo(i + 4, bandY + 32); ctx.lineTo(i - 12, bandY + 32);
        ctx.closePath(); ctx.fill();
      }
    }

    // Steel ribs & warning light
    ctx.strokeStyle = '#52493b';
    ctx.lineWidth = 5;
    ctx.strokeRect(18, 46, 220, 164);
    for (let x = 58; x < 220; x += 40) {
      ctx.fillStyle = '#3a342c';
      ctx.fillRect(x, 54, 18, 148);
    }
    ctxE.fillStyle = '#c2740c';
    ctxE.fillRect(28, 120, 200, 6);

    lib.bunkerMap = finalizeTex(c, 1, 1, true);
    lib.bunkerEmissive = finalizeTex(ce, 1, 1, true);
  }

  // 6. Animated Public Internet River texture (Map 2)
  {
    const { c, ctx } = makeCanvas(512, 256);
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#072047');
    grad.addColorStop(0.5, '#0b3a73');
    grad.addColorStop(1, '#072047');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    for (let i = 0; i < 42; i++) {
      const y = (i * 19 + 7) % 250;
      const x = (i * 83) % 512;
      const len = 45 + (i % 6) * 28;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(56,189,248,0.65)' : (i % 3 === 1 ? 'rgba(129,140,248,0.45)' : 'rgba(46,230,214,0.55)');
      ctx.fillRect(x, y, len, 3 + (i % 3));
      if (x + len > 512) ctx.fillRect(0, y, x + len - 512, 3 + (i % 3));
    }
    lib.riverMap = finalizeTex(c, 3, 1, true);
  }

  // 7. Deep Protocol Layer Grid texture
  {
    const { c, ctx } = makeCanvas(512, 512);
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.clearRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 512, 512);

    // Subtle hex/circuit traces
    ctx.strokeStyle = 'rgba(46, 230, 214, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(64, 64); ctx.lineTo(192, 64); ctx.lineTo(256, 128); ctx.lineTo(448, 128);
    ctx.moveTo(128, 448); ctx.lineTo(256, 320); ctx.lineTo(384, 320);
    ctx.stroke();

    ctx.fillStyle = 'rgba(96, 165, 250, 0.55)';
    for (const [cx, cy] of [[64, 64], [256, 128], [448, 128], [128, 448], [384, 320]]) {
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    }
    lib.protocolGrid = finalizeTex(c, 10, 10, true);
  }

  // 8. Soft radial glow sprite
  {
    const { c, ctx } = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    lib.glowSprite = tex;
  }

  // 9. Warm Industrial Platform tint for Map 3 (matches cool platform detail density!)
  {
    const { c, ctx } = makeCanvas(256, 256);
    ctx.fillStyle = '#40392f';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 2) {
      ctx.fillStyle = x % 4 === 0 ? 'rgba(255,244,214,0.03)' : 'rgba(0,0,0,0.03)';
      ctx.fillRect(x, 0, 1, 256);
    }
    ctx.strokeStyle = '#7c6b4f';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 240, 240);
    ctx.fillStyle = '#2d2821';
    ctx.beginPath(); ctx.arc(128, 128, 82, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c29043';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(128, 128, 82, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([18, 14]);
    ctx.strokeStyle = '#8b6d3c';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(128, 128, 56, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#b99d6d';
    for (const [bx, by] of [[32, 32], [224, 32], [32, 224], [224, 224]]) {
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#9c783d';
    ctx.fillRect(114, 126, 28, 4);
    ctx.fillRect(126, 114, 4, 28);
    lib.platformWarmMap = finalizeTex(c, 1, 1, true);
  }

  return lib;
}
