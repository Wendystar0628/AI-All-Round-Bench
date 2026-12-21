import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { canvas: c, ctx: c.getContext('2d') };
}

function toTex(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures() {
  // ==================== 1. HIGH-SPEED FIBER LINK DECK (512x512 Albedo + Bump) ====================
  const linkA = makeCanvas(512, 512);
  const linkB = makeCanvas(512, 512);
  {
    const { ctx } = linkA;
    const bctx = linkB.ctx;
    ctx.fillStyle = '#0c1a2c';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#606060';
    bctx.fillRect(0, 0, 512, 512);

    // Precision micro-grid optical substrate
    ctx.strokeStyle = 'rgba(42, 128, 184, 0.22)';
    ctx.lineWidth = 1.5;
    bctx.strokeStyle = '#3c3c3c';
    bctx.lineWidth = 1.5;
    for (let i = 0; i <= 512; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
      bctx.beginPath(); bctx.moveTo(i, 0); bctx.lineTo(i, 512); bctx.stroke();
      bctx.beginPath(); bctx.moveTo(0, i); bctx.lineTo(512, i); bctx.stroke();
    }

    // Recessed dark-glass central optical conduit
    const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 240);
    grad.addColorStop(0, '#0a1626');
    grad.addColorStop(0.7, '#10243b');
    grad.addColorStop(1, '#152e4a');
    ctx.fillStyle = grad;
    ctx.fillRect(36, 36, 440, 440);
    bctx.fillStyle = '#484848';
    bctx.fillRect(36, 36, 440, 440);

    // Subtle hexagonal optical waveguide weave inside center
    ctx.strokeStyle = 'rgba(56, 178, 232, 0.14)';
    ctx.lineWidth = 1.5;
    for (let y = 64; y < 448; y += 48) {
      for (let x = 64; x < 448; x += 64) {
        const ox = ((y / 48) % 2) * 32;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const px = x + ox + Math.cos(a) * 16;
          const py = y + Math.sin(a) * 16;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Raised metallic bevel border
    ctx.strokeStyle = '#2d638a';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, 484, 484);
    bctx.strokeStyle = '#dcdcdc';
    bctx.lineWidth = 12;
    bctx.strokeRect(14, 14, 484, 484);

    // Inner fiber-optic trim channels
    ctx.strokeStyle = 'rgba(48, 210, 255, 0.56)';
    ctx.lineWidth = 3;
    ctx.strokeRect(42, 42, 428, 428);

    // Etched data bus PCB traces
    ctx.strokeStyle = 'rgba(72, 206, 255, 0.34)';
    ctx.lineWidth = 3;
    bctx.strokeStyle = '#9a9a9a';
    bctx.lineWidth = 5;
    for (const c of [ctx, bctx]) {
      c.beginPath();
      c.moveTo(128, 44); c.lineTo(128, 176); c.lineTo(188, 236); c.lineTo(188, 468);
      c.moveTo(384, 44); c.lineTo(384, 296); c.lineTo(324, 356); c.lineTo(324, 468);
      c.moveTo(44, 256); c.lineTo(148, 256); c.moveTo(364, 256); c.lineTo(468, 256);
      c.stroke();
    }

    // Machined corner clamp bolts
    for (const [bx, by] of [[28, 28], [484, 28], [28, 484], [484, 484]]) {
      ctx.fillStyle = '#5eb8de';
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0c1a2c';
      ctx.beginPath(); ctx.arc(bx, by, 3, 0, Math.PI * 2); ctx.fill();
      bctx.fillStyle = '#ffffff';
      bctx.beginPath(); bctx.arc(bx, by, 8, 0, Math.PI * 2); bctx.fill();
    }
  }

  // ==================== 2. LEGACY PROTOCOL DECK (512x512 Copper Bus & Hazard Grate) ====================
  const legacyA = makeCanvas(512, 512);
  const legacyB = makeCanvas(512, 512);
  {
    const { ctx } = legacyA;
    const bctx = legacyB.ctx;
    ctx.fillStyle = '#24170c';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#2e2e2e';
    bctx.fillRect(0, 0, 512, 512);

    // Caution amber diagonal stripe border
    ctx.save();
    ctx.beginPath();
    ctx.rect(14, 14, 484, 484);
    ctx.clip();
    ctx.strokeStyle = 'rgba(232, 146, 36, 0.34)';
    ctx.lineWidth = 26;
    for (let i = -512; i < 1024; i += 68) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 512, 512); ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(28, 18, 10, 0.86)';
    ctx.fillRect(54, 54, 404, 404);
    bctx.fillStyle = '#242424';
    bctx.fillRect(54, 54, 404, 404);

    // Parallel braided legacy copper bus bars with insulating rings
    for (let x = 104; x <= 408; x += 76) {
      const g = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
      g.addColorStop(0, '#5c3410');
      g.addColorStop(0.35, '#e89d34');
      g.addColorStop(0.55, '#ffd070');
      g.addColorStop(1, '#4c2a0d');
      ctx.fillStyle = g;
      ctx.fillRect(x - 11, 58, 22, 396);
      bctx.fillStyle = '#d4d4d4';
      bctx.fillRect(x - 13, 58, 26, 396);

      // Ribbed copper windings
      ctx.fillStyle = 'rgba(40, 20, 6, 0.35)';
      bctx.fillStyle = '#808080';
      for (let ry = 74; ry < 440; ry += 18) {
        ctx.fillRect(x - 11, ry, 22, 4);
        bctx.fillRect(x - 13, ry, 26, 4);
      }
    }

    // Heavy horizontal riveted iron cross-clamps
    for (const cy of [136, 352]) {
      ctx.fillStyle = '#4a3a2b';
      ctx.fillRect(52, cy, 408, 24);
      ctx.strokeStyle = '#8c6d4e';
      ctx.lineWidth = 2;
      ctx.strokeRect(52, cy, 408, 24);
      bctx.fillStyle = '#ffffff';
      bctx.fillRect(52, cy, 408, 24);
    }

    ctx.strokeStyle = '#eb9b2e';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 488, 488);
    bctx.strokeStyle = '#e8e8e8';
    bctx.lineWidth = 14;
    bctx.strokeRect(12, 12, 488, 488);

    ctx.fillStyle = '#ffcb6b';
    for (const [bx, by] of [[34, 34], [478, 34], [34, 478], [478, 478]]) {
      ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.fill();
    }
  }

  // ==================== 3. ELEVATED DEVICE PLATFORM (512x512 Brushed Titanium Mounting Deck) ====================
  const platA = makeCanvas(512, 512);
  const platB = makeCanvas(512, 512);
  {
    const { ctx } = platA;
    const bctx = platB.ctx;
    const bg = ctx.createRadialGradient(256, 256, 28, 256, 256, 320);
    bg.addColorStop(0, '#325270');
    bg.addColorStop(0.65, '#213a52');
    bg.addColorStop(1, '#16283b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    bctx.fillStyle = '#8c8c8c';
    bctx.fillRect(0, 0, 512, 512);

    // Brushed titanium grain
    ctx.strokeStyle = 'rgba(185, 228, 255, 0.055)';
    ctx.lineWidth = 1.5;
    for (let y = 0; y < 512; y += 4) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }

    // Diagonal panel seam cuts
    ctx.strokeStyle = 'rgba(10, 22, 36, 0.55)';
    ctx.lineWidth = 3;
    bctx.strokeStyle = '#3a3a3a';
    bctx.lineWidth = 4;
    for (const c of [ctx, bctx]) {
      c.beginPath();
      c.moveTo(40, 256); c.lineTo(136, 256);
      c.moveTo(376, 256); c.lineTo(472, 256);
      c.moveTo(256, 40); c.lineTo(256, 136);
      c.moveTo(256, 376); c.lineTo(256, 472);
      c.stroke();
    }

    // Chamfered outer frame
    ctx.strokeStyle = '#74bddf';
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, 476, 476);
    bctx.strokeStyle = '#ededed';
    bctx.lineWidth = 14;
    bctx.strokeRect(18, 18, 476, 476);

    // Illuminated cyan mounting corner brackets
    ctx.strokeStyle = '#5ee8ff';
    ctx.lineWidth = 9;
    bctx.strokeStyle = '#ffffff';
    bctx.lineWidth = 10;
    const bLen = 58;
    const drawCorner = (c, x, y, dx, dy) => {
      c.beginPath();
      c.moveTo(x + dx * bLen, y);
      c.lineTo(x, y);
      c.lineTo(x, y + dy * bLen);
      c.stroke();
    };
    for (const c of [ctx, bctx]) {
      drawCorner(c, 42, 42, 1, 1);
      drawCorner(c, 470, 42, -1, 1);
      drawCorner(c, 42, 470, 1, -1);
      drawCorner(c, 470, 470, -1, -1);
    }

    // Recessed octagonal hardware socket bay
    ctx.fillStyle = '#15293d';
    ctx.beginPath();
    ctx.arc(256, 256, 134, 0, Math.PI * 2);
    ctx.fill();
    bctx.fillStyle = '#545454';
    bctx.beginPath();
    bctx.arc(256, 256, 134, 0, Math.PI * 2);
    bctx.fill();

    ctx.strokeStyle = 'rgba(105, 228, 255, 0.56)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(256, 256, 134, 0, Math.PI * 2); ctx.stroke();

    ctx.setLineDash([22, 14]);
    ctx.strokeStyle = 'rgba(128, 238, 255, 0.42)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(256, 256, 98, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // Precision crosshair center alignment glyph
    ctx.strokeStyle = 'rgba(110, 232, 255, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(222, 256); ctx.lineTo(290, 256);
    ctx.moveTo(256, 222); ctx.lineTo(256, 290);
    ctx.stroke();
  }

  // ==================== 4. ENTERPRISE SERVER RACK FACE (Map 1 Obstacles & Distant Spires) ====================
  const rackA = makeCanvas(256, 512);
  const rackB = makeCanvas(256, 512);
  {
    const { ctx } = rackA;
    const bctx = rackB.ctx;
    ctx.fillStyle = '#0e1b2c';
    ctx.fillRect(0, 0, 256, 512);
    bctx.fillStyle = '#404040';
    bctx.fillRect(0, 0, 256, 512);

    // Brushed steel side vertical pillars
    ctx.fillStyle = '#203852';
    ctx.fillRect(0, 0, 20, 512);
    ctx.fillRect(236, 0, 20, 512);
    bctx.fillStyle = '#e5e5e5';
    bctx.fillRect(0, 0, 20, 512);
    bctx.fillRect(236, 0, 20, 512);

    for (let i = 0; i < 14; i++) {
      const y = 12 + i * 35;
      ctx.fillStyle = i % 4 === 0 ? '#182c42' : '#132437';
      ctx.fillRect(24, y, 208, 28);
      ctx.strokeStyle = '#31587d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(24, y, 208, 28);

      bctx.fillStyle = '#a8a8a8';
      bctx.fillRect(24, y, 208, 28);

      // Louvered cooling vents
      ctx.fillStyle = '#08101c';
      bctx.fillStyle = '#1e1e1e';
      for (let vx = 34; vx < 148; vx += 10) {
        ctx.fillRect(vx, y + 7, 5, 14);
        bctx.fillRect(vx, y + 7, 5, 14);
      }

      // Crisp telemetry LEDs
      const ledColors = ['#2de8ff', '#32f5a4', '#38d8ff', '#ffb830'];
      for (let l = 0; l < 4; l++) {
        const on = ((i * 7 + l * 3) % 5) !== 0;
        ctx.fillStyle = on ? ledColors[(i + l) % ledColors.length] : '#1c344d';
        ctx.fillRect(162 + l * 16, y + 10, 9, 8);
      }
    }
  }

  // ==================== 5. BACKBONE FIBER SUBSTATION (Map 2 Obstacles — High-Contrast Telecom Bays!) ====================
  const subA = makeCanvas(256, 256);
  const subB = makeCanvas(256, 256);
  {
    const { ctx } = subA;
    const bctx = subB.ctx;
    ctx.fillStyle = '#132638';
    ctx.fillRect(0, 0, 256, 256);
    bctx.fillStyle = '#555555';
    bctx.fillRect(0, 0, 256, 256);

    // Anodized teal-slate structural framing
    ctx.strokeStyle = '#2e6582';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 244);
    bctx.strokeStyle = '#e0e0e0';
    bctx.lineWidth = 10;
    bctx.strokeRect(6, 6, 244, 244);

    // Vertical optical transponder cooling fins
    for (let x = 26; x < 230; x += 24) {
      ctx.fillStyle = '#1d3952';
      ctx.fillRect(x, 22, 14, 138);
      ctx.fillStyle = '#0c1a29';
      ctx.fillRect(x + 14, 22, 10, 138);
      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(x, 22, 14, 138);
      bctx.fillStyle = '#222222';
      bctx.fillRect(x + 14, 22, 10, 138);
    }

    // Lower illuminated optical fiber bus bar
    ctx.fillStyle = '#0c1a2b';
    ctx.fillRect(22, 174, 212, 60);
    ctx.strokeStyle = '#2ce0c8';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(22, 174, 212, 60);

    // Glowing cyan/teal/violet fiber patch ports
    const cols = ['#32f5dc', '#28d0ff', '#32f5dc', '#b86bff', '#28d0ff', '#32f5dc'];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = cols[i];
      ctx.fillRect(34 + i * 32, 194, 20, 20);
      bctx.fillStyle = '#ffffff';
      bctx.fillRect(34 + i * 32, 194, 20, 20);
    }
  }

  // ==================== 6. INDUSTRIAL SCADA SWITCHGEAR (Map 3 Obstacles) ====================
  const hazardA = makeCanvas(256, 256);
  const hazardB = makeCanvas(256, 256);
  {
    const { ctx } = hazardA;
    const bctx = hazardB.ctx;
    ctx.fillStyle = '#1b2829';
    ctx.fillRect(0, 0, 256, 256);
    bctx.fillStyle = '#686868';
    bctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#e59a1e';
    ctx.lineWidth = 18;
    for (let i = -256; i < 512; i += 44) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 256, 256); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(18, 30, 32, 0.84)';
    ctx.fillRect(0, 38, 256, 180);
    ctx.strokeStyle = '#30e6ad';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 48, 232, 160);

    bctx.fillStyle = '#b8b8b8';
    bctx.fillRect(14, 50, 228, 156);
    bctx.fillStyle = '#202020';
    bctx.fillRect(126, 52, 4, 152);

    // SCADA CRT waveform telemetry readout + breaker toggles
    ctx.fillStyle = '#091517';
    ctx.fillRect(28, 68, 88, 52);
    ctx.strokeStyle = '#2df5a8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(34, 96); ctx.lineTo(48, 96); ctx.lineTo(58, 78); ctx.lineTo(70, 110); ctx.lineTo(84, 86); ctx.lineTo(110, 96);
    ctx.stroke();

    // Status dials on right cabinet panel
    ctx.fillStyle = '#0e1d1f';
    ctx.fillRect(142, 68, 86, 52);
    ctx.fillStyle = '#2df5a8';
    ctx.fillRect(152, 82, 34, 10);
    ctx.fillStyle = '#f5a623';
    ctx.fillRect(192, 82, 24, 10);
    ctx.fillStyle = '#38d8ff';
    ctx.fillRect(152, 100, 64, 8);

    // Lower slotted industrial louvers
    ctx.fillStyle = '#0c1618';
    bctx.fillStyle = '#242424';
    for (let y = 136; y <= 186; y += 12) {
      ctx.fillRect(28, y, 200, 6);
      bctx.fillRect(28, y, 200, 6);
    }
  }

  // ==================== 7. FRIENDLY PORCELAIN-TITANIUM ARMOR (512x512 Tower Hardware!) ====================
  const fArmorA = makeCanvas(512, 512);
  const fArmorB = makeCanvas(512, 512);
  {
    const { ctx } = fArmorA;
    const bctx = fArmorB.ctx;
    ctx.fillStyle = '#b8d0e4';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#9a9a9a';
    bctx.fillRect(0, 0, 512, 512);

    // Subtle satin brushed metal grain
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 512; y += 4) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(512, y); ctx.stroke();
    }

    // Layered precision CNC armor panels
    const panels = [
      [16, 16, 232, 232],
      [264, 16, 232, 232],
      [16, 264, 232, 232],
      [264, 264, 232, 232],
    ];
    for (const [px, py, pw, ph] of panels) {
      ctx.fillStyle = '#c4daec';
      ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = '#537391';
      ctx.lineWidth = 4;
      ctx.strokeRect(px, py, pw, ph);

      bctx.fillStyle = '#c8c8c8';
      bctx.fillRect(px, py, pw, ph);
      bctx.strokeStyle = '#303030';
      bctx.lineWidth = 6;
      bctx.strokeRect(px, py, pw, ph);

      // Recessed micro-vent slots & telemetry accent strip
      ctx.fillStyle = '#405d78';
      bctx.fillStyle = '#3a3a3a';
      for (let v = 0; v < 4; v++) {
        ctx.fillRect(px + 24, py + 24 + v * 16, 72, 7);
        bctx.fillRect(px + 24, py + 24 + v * 16, 72, 7);
      }
      ctx.fillStyle = '#28c8f0';
      ctx.fillRect(px + 120, py + 26, 84, 8);

      // Corner titanium bolts
      for (const [dx, dy] of [[14, 14], [pw - 14, 14], [14, ph - 14], [pw - 14, ph - 14]]) {
        ctx.fillStyle = '#6f90ad';
        ctx.beginPath(); ctx.arc(px + dx, py + dy, 5, 0, Math.PI * 2); ctx.fill();
        bctx.fillStyle = '#ffffff';
        bctx.beginPath(); bctx.arc(px + dx, py + dy, 6, 0, Math.PI * 2); bctx.fill();
      }
    }
  }

  // ==================== 8. HOSTILE OBSIDIAN-HEX CARAPACE (512x512 Enemy & Boss Armor!) ====================
  const eArmorA = makeCanvas(512, 512);
  const eArmorB = makeCanvas(512, 512);
  {
    const { ctx } = eArmorA;
    const bctx = eArmorB.ctx;
    ctx.fillStyle = '#241e30';
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#555555';
    bctx.fillRect(0, 0, 512, 512);

    // Metallic faceted carbon hex scales (high contrast so rim light catches every facet!)
    const r = 28;
    for (let row = -1; row < 14; row++) {
      for (let col = -1; col < 12; col++) {
        const cx = col * r * 1.732 + (row % 2 ? r * 0.866 : 0);
        const cy = row * r * 1.5;
        ctx.beginPath();
        bctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 + Math.PI / 6;
          const x = cx + Math.cos(a) * (r - 2);
          const y = cy + Math.sin(a) * (r - 2);
          if (k === 0) { ctx.moveTo(x, y); bctx.moveTo(x, y); }
          else { ctx.lineTo(x, y); bctx.lineTo(x, y); }
        }
        ctx.closePath(); bctx.closePath();
        ctx.fillStyle = (row + col) % 3 === 0 ? '#2f253e' : '#251d33';
        ctx.fill();
        ctx.strokeStyle = '#120d1a';
        ctx.lineWidth = 3;
        ctx.stroke();

        bctx.fillStyle = (row + col) % 3 === 0 ? '#b8b8b8' : '#969696';
        bctx.fill();
        bctx.strokeStyle = '#1e1e1e';
        bctx.lineWidth = 4;
        bctx.stroke();
      }
    }

    // Subtle sinister crimson-violet circuit vein fractures
    ctx.strokeStyle = 'rgba(255, 62, 102, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 128); ctx.lineTo(140, 128); ctx.lineTo(204, 192); ctx.lineTo(512, 192);
    ctx.moveTo(0, 360); ctx.lineTo(280, 360); ctx.lineTo(344, 296); ctx.lineTo(512, 296);
    ctx.stroke();
  }

  // ==================== 9. PUBLIC INTERNET TORRENT (Scrolling Plasma River - Map 2) ====================
  const torrentA = makeCanvas(512, 256);
  {
    const { ctx } = torrentA;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#041226');
    g.addColorStop(0.5, '#0d3b66');
    g.addColorStop(1, '#041226');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    for (let i = 0; i < 64; i++) {
      const y = (i * 23) % 244 + 6;
      const x = (i * 83) % 440;
      const len = 55 + (i * 37) % 145;
      const col = i % 3 === 0 ? '#3bf2ff' : i % 3 === 1 ? '#68a4ff' : '#d25eff';
      const sg = ctx.createLinearGradient(x, 0, x + len, 0);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.5, col);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, len, i % 4 === 0 ? 4 : 2);
    }
  }

  // ==================== 10. AIR-GAP FARADAY PIT FLOOR GRATE (Map 3 Chasm) ====================
  const pitA = makeCanvas(512, 512);
  {
    const { ctx } = pitA;
    ctx.fillStyle = '#070f12';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(42, 148, 122, 0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    // Concentric Faraday induction chamber rings
    ctx.strokeStyle = 'rgba(245, 166, 35, 0.32)';
    ctx.lineWidth = 4;
    for (const rad of [84, 148, 212]) {
      ctx.beginPath(); ctx.arc(256, 256, rad, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(46, 238, 174, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(40, 256); ctx.lineTo(472, 256);
    ctx.moveTo(256, 40); ctx.lineTo(256, 472);
    ctx.stroke();
  }

  // ==================== 11. DEEP PROTOCOL LAYER GRID ====================
  const protoA = makeCanvas(512, 512);
  {
    const { ctx } = protoA;
    ctx.clearRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(46, 184, 245, 0.36)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(80, 232, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(95, 240, 255, 0.6)';
    for (let x = 0; x <= 512; x += 64) {
      for (let y = 0; y <= 512; y += 64) {
        ctx.fillRect(x - 3, y - 3, 6, 6);
      }
    }
  }

  // ==================== 12. SOFT RADIAL GLOW PARTICLE SPRITE ====================
  const glowA = makeCanvas(128, 128);
  {
    const { ctx } = glowA;
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(180,245,255,0.75)');
    g.addColorStop(0.65, 'rgba(60,180,255,0.2)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }

  return {
    linkMap: toTex(linkA.canvas, 1, 1),
    linkBump: toTex(linkB.canvas, 1, 1, false),
    legacyMap: toTex(legacyA.canvas, 1, 1),
    legacyBump: toTex(legacyB.canvas, 1, 1, false),
    platformMap: toTex(platA.canvas, 1, 1),
    platformBump: toTex(platB.canvas, 1, 1, false),
    rackMap: toTex(rackA.canvas, 1, 1),
    rackBump: toTex(rackB.canvas, 1, 1, false),
    substationMap: toTex(subA.canvas, 1, 1),
    substationBump: toTex(subB.canvas, 1, 1, false),
    hazardMap: toTex(hazardA.canvas, 1, 1),
    hazardBump: toTex(hazardB.canvas, 1, 1, false),
    friendlyArmorMap: toTex(fArmorA.canvas, 1, 1),
    friendlyArmorBump: toTex(fArmorB.canvas, 1, 1, false),
    enemyCarapaceMap: toTex(eArmorA.canvas, 1, 1),
    enemyCarapaceBump: toTex(eArmorB.canvas, 1, 1, false),
    torrentMap: toTex(torrentA.canvas, 4, 1),
    pitMap: toTex(pitA.canvas, 2, 2),
    protocolMap: toTex(protoA.canvas, 12, 12),
    glowMap: toTex(glowA.canvas, 1, 1),
  };
}
