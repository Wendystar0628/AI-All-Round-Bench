// Single Shared WebGL2 Three.js Display Renderer
// - Uses ONE WebGL2 context total across the entire application -> unlimited simultaneous 3D views (20+)
// - Automatically recovers from WebGL context loss from stored pure-JSON scene resources
// - 100% resource-driven: zero hardcoded helicopter; builds any nos-scene-v1 JSON cleanly
// - Pure stateless frame render: same scene3dPacket -> exact same image (never advances state internally)

import * as THREE from 'three';

function evalTerrainY(terrain, x, z) {
  if (!terrain) return 0;
  let h = 0;
  if (terrain.waves) {
    for (const w of terrain.waves) {
      h += Number(w.amp || 0) * Math.sin(x * Number(w.fx || 0) + Number(w.phase || 0)) * Math.cos(z * Number(w.fz || 0) - Number(w.phase || 0) * 0.5);
    }
  }
  if (terrain.flatPads) {
    for (const pad of terrain.flatPads) {
      const dx = x - Number(pad.x || 0);
      const dz = z - Number(pad.z || 0);
      const d = Math.hypot(dx, dz);
      const r = Number(pad.radius || 0);
      const b = Math.max(0.5, Number(pad.blend || 1));
      if (d <= r) h = Number(pad.y || 0);
      else if (d < r + b) {
        const u = (d - r) / b;
        const sm = u * u * (3 - 2 * u);
        h = Number(pad.y || 0) * (1 - sm) + h * sm;
      }
    }
  }
  return h;
}

function makeSeededRand(seed) {
  let s = (seed >>> 0) || 12345;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ==================== Procedural Canvas Textures ====================

function createDecalTexture(desc) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Rich metallic base with subtle vertical hull shading
  ctx.fillStyle = desc.bg || '#552583';
  ctx.fillRect(0, 0, 1024, 512);

  const sheen = ctx.createLinearGradient(0, 0, 0, 512);
  sheen.addColorStop(0.0, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(0.35, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(0.75, 'rgba(0,0,0,0.08)');
  sheen.addColorStop(1.0, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle aerospace fuselage panel seams & rivet dots
  ctx.strokeStyle = 'rgba(20, 8, 36, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(160, 0); ctx.lineTo(160, 512);
  ctx.moveTo(864, 0); ctx.lineTo(864, 512);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 240, 210, 0.22)';
  for (let y = 32; y < 500; y += 44) {
    ctx.beginPath(); ctx.arc(172, y, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(852, y, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // Sweeping championship gold racing stripes (top double pinstripe + bold lower band)
  ctx.fillStyle = desc.stripe || '#FDB927';
  ctx.fillRect(0, 38, 1024, 18);
  ctx.fillRect(0, 64, 1024, 7);
  ctx.fillRect(0, 412, 1024, 42);
  ctx.fillStyle = 'rgba(255, 255, 240, 0.55)';
  ctx.fillRect(0, 412, 1024, 5);
  ctx.fillStyle = '#240f40';
  ctx.fillRect(0, 405, 1024, 7);

  // Crisp high-contrast aircraft side number ("24" or custom text from .scene JSON)
  const text = String(desc.text || '');
  ctx.save();
  ctx.translate(512, 244);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 288px "Arial Black", "Segoe UI", Impact, sans-serif';
  // Drop shadow for crisp readability at any angle
  ctx.shadowColor = 'rgba(12, 4, 24, 0.65)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.lineWidth = 28;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = desc.outline || '#1b0a30';
  ctx.strokeText(text, 0, 0);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Metallic gold gradient fill on digits
  const numGrad = ctx.createLinearGradient(0, -120, 0, 130);
  numGrad.addColorStop(0.0, '#fff3b8');
  numGrad.addColorStop(0.35, desc.textColor || '#FDB927');
  numGrad.addColorStop(0.75, '#e69b12');
  numGrad.addColorStop(1.0, '#ffd466');
  ctx.fillStyle = numGrad;
  ctx.fillText(text, 0, 0);

  // Inner specular rim stroke
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255, 253, 232, 0.65)';
  ctx.strokeText(text, -2, -3);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createHelipadTexture(pad) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Weathered asphalt/concrete pad with subtle tire & exhaust patina
  const bgGrad = ctx.createRadialGradient(256, 256, 30, 256, 256, 260);
  bgGrad.addColorStop(0, '#363c46');
  bgGrad.addColorStop(0.7, pad.padColor || '#414854');
  bgGrad.addColorStop(1, '#313742');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 512, 512);

  const rnd = makeSeededRand(9924);
  for (let i = 0; i < 2400; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const g = 46 + Math.floor(rnd() * 44);
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 6},0.16)`;
    ctx.fillRect(x, y, 2 + rnd() * 3, 2 + rnd() * 3);
  }
  // Subtle concrete expansion joints
  ctx.strokeStyle = 'rgba(18, 22, 30, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 0); ctx.lineTo(256, 512);
  ctx.moveTo(0, 256); ctx.lineTo(512, 256);
  ctx.stroke();

  // Outer safety ring
  ctx.strokeStyle = pad.ringColor || '#FDB927';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(256, 256, 212, 0, Math.PI * 2);
  ctx.stroke();

  // Inner dashed alignment ring
  ctx.setLineDash([24, 16]);
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(241,245,249,0.72)';
  ctx.beginPath();
  ctx.arc(256, 256, 174, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center "H" or "H2"
  ctx.fillStyle = pad.ringColor || '#FDB927';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lbl = String(pad.label || 'H');
  ctx.font = lbl.length > 1 ? '900 165px "Segoe UI", Arial, sans-serif' : '900 220px "Segoe UI", Arial, sans-serif';
  ctx.fillText(lbl, 256, 266);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createSkyTexture(env) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, env.skyTop || '#101d3b');
  g.addColorStop(0.26, '#1e325c');
  g.addColorStop(0.43, env.skyMid || '#3e5c7c');
  g.addColorStop(0.51, '#b87b64');
  g.addColorStop(0.56, env.skyHorizon || '#f0a76a');
  g.addColorStop(0.64, env.fogColor || '#d6a47a');
  g.addColorStop(1.0, '#44382f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Soft warm golden-hour sun glow on horizon
  const sunGlow = ctx.createRadialGradient(340, 260, 4, 340, 260, 145);
  sunGlow.addColorStop(0.0, 'rgba(255, 250, 224, 0.92)');
  sunGlow.addColorStop(0.14, 'rgba(255, 222, 155, 0.56)');
  sunGlow.addColorStop(0.45, 'rgba(244, 158, 96, 0.22)');
  sunGlow.addColorStop(1.0, 'rgba(244, 158, 96, 0.0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 512, 512);

  // Soft wispy high-altitude golden-hour cloud streaks
  const rnd = makeSeededRand(2424);
  for (let i = 0; i < 28; i++) {
    const cx = rnd() * 512;
    const cy = 145 + rnd() * 105;
    const rx = 28 + rnd() * 75;
    const ry = 4 + rnd() * 10;
    const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
    cg.addColorStop(0, i % 2 === 0 ? 'rgba(255,214,172,0.22)' : 'rgba(220,175,180,0.16)');
    cg.addColorStop(1, 'rgba(255,214,172,0.0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParticleTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const rnd = makeSeededRand(kind === 'smoke' ? 401 : (kind === 'fire' ? 402 : (kind === 'dust' ? 403 : 404)));

  if (kind === 'spark') {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 58);
    g.addColorStop(0.0, 'rgba(255,255,245,1)');
    g.addColorStop(0.22, 'rgba(255,220,110,0.98)');
    g.addColorStop(0.55, 'rgba(255,115,20,0.55)');
    g.addColorStop(1.0, 'rgba(255,60,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  } else if (kind === 'fire') {
    // Multi-lobe turbulent plasma flame
    for (let i = 0; i < 8; i++) {
      const ox = 64 + (rnd() - 0.5) * 30;
      const oy = 64 + (rnd() - 0.5) * 30;
      const r = 24 + rnd() * 26;
      const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, r);
      g.addColorStop(0.0, 'rgba(255,252,220,0.92)');
      g.addColorStop(0.35, 'rgba(255,165,40,0.78)');
      g.addColorStop(0.75, 'rgba(225,52,12,0.34)');
      g.addColorStop(1.0, 'rgba(120,12,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Organic billowing smoke / dust cloud made from overlapping soft puffs
    const lobes = kind === 'smoke' ? 11 : 9;
    for (let i = 0; i < lobes; i++) {
      const ang = (i / lobes) * Math.PI * 2 + rnd() * 0.4;
      const dist = i === 0 ? 0 : (10 + rnd() * 20);
      const ox = 64 + Math.cos(ang) * dist;
      const oy = 64 + Math.sin(ang) * dist;
      const r = 26 + rnd() * 18;
      const g = ctx.createRadialGradient(ox, oy, 3, ox, oy, r);
      g.addColorStop(0.0, 'rgba(255,255,255,0.62)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
      g.addColorStop(1.0, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ox, oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createScorchTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
  g.addColorStop(0.0, 'rgba(12, 10, 10, 0.88)');
  g.addColorStop(0.45, 'rgba(28, 22, 18, 0.65)');
  g.addColorStop(0.78, 'rgba(55, 42, 30, 0.25)');
  g.addColorStop(1.0, 'rgba(55, 42, 30, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  // Radial blast streaks
  const rnd = makeSeededRand(9024);
  for (let i = 0; i < 24; i++) {
    const a = rnd() * Math.PI * 2;
    const len = 65 + rnd() * 55;
    ctx.strokeStyle = 'rgba(18, 14, 12, 0.35)';
    ctx.lineWidth = 3 + rnd() * 6;
    ctx.beginPath();
    ctx.moveTo(128, 128);
    ctx.lineTo(128 + Math.cos(a) * len, 128 + Math.sin(a) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRotorBlurTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  // Subtle directional blade streaks + golden outer tip ring
  const g = ctx.createRadialGradient(256, 256, 28, 256, 256, 252);
  g.addColorStop(0.0, 'rgba(30,26,44,0.0)');
  g.addColorStop(0.18, 'rgba(30,26,44,0.22)');
  g.addColorStop(0.82, 'rgba(30,26,44,0.26)');
  g.addColorStop(0.89, 'rgba(253,185,39,0.68)');
  g.addColorStop(0.96, 'rgba(253,185,39,0.28)');
  g.addColorStop(1.0, 'rgba(253,185,39,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // 4 sweeping motion-blur wedges
  ctx.save();
  ctx.translate(256, 256);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    const wg = ctx.createLinearGradient(0, -18, 0, 32);
    wg.addColorStop(0, 'rgba(24,20,36,0.34)');
    wg.addColorStop(1, 'rgba(24,20,36,0.0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(22, -6);
    ctx.arc(0, 0, 246, -0.06, 0.24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrassTuftGeometry() {
  const positions = [];
  const normals = [];
  const indices = [];
  const blades = [
    { ang: 0.0, lean: 0.22, h: 0.72, w: 0.075, ox: 0.0, oz: 0.0 },
    { ang: 1.25, lean: 0.28, h: 0.62, w: 0.068, ox: 0.06, oz: -0.04 },
    { ang: 2.51, lean: 0.25, h: 0.68, w: 0.07, ox: -0.05, oz: 0.05 },
    { ang: 3.77, lean: 0.30, h: 0.56, w: 0.065, ox: -0.04, oz: -0.06 },
    { ang: 5.02, lean: 0.20, h: 0.65, w: 0.07, ox: 0.05, oz: 0.06 },
  ];
  let baseIdx = 0;
  for (const b of blades) {
    const ca = Math.cos(b.ang);
    const sa = Math.sin(b.ang);
    const px = -sa * b.w;
    const pz = ca * b.w;
    const tipX = b.ox + ca * b.lean;
    const tipZ = b.oz + sa * b.lean;
    positions.push(
      b.ox - px, 0, b.oz - pz,
      b.ox + px, 0, b.oz + pz,
      tipX, b.h, tipZ
    );
    normals.push(ca, 0.6, sa, ca, 0.6, sa, ca, 0.8, sa);
    indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
    indices.push(baseIdx + 2, baseIdx + 1, baseIdx);
    baseIdx += 3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createTerrainDetailTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ecefe6';
  ctx.fillRect(0, 0, 512, 512);
  const rnd = makeSeededRand(8824);
  // Organic meadow patches
  for (let i = 0; i < 240; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const r = 10 + rnd() * 28;
    const v = 212 + Math.floor(rnd() * 38);
    ctx.fillStyle = `rgba(${v - 4},${v},${v - 10},0.18)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine grass & earth grain
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const v = 200 + Math.floor(rnd() * 52);
    ctx.fillStyle = `rgba(${v},${v + 2},${v - 8},0.28)`;
    ctx.fillRect(x, y, 2 + rnd() * 3, 2 + rnd() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = 4;
  return tex;
}

// ==================== Generic Resource-Driven Parametric Geometry Builders ====================

function buildLoftGeometry(g) {
  // Generic smooth lofted solid along Z from pure-JSON cross-section definitions:
  // sections: [{ z, rx, ry, cy, sq }] (sq: superellipse roundness, default 2.0 = ellipse, >2 = flatter sides/bottom)
  const sections = Array.isArray(g.sections) && g.sections.length >= 2
    ? g.sections
    : [{ z: -1, rx: 0.5, ry: 0.5, cy: 0 }, { z: 1, rx: 0.5, ry: 0.5, cy: 0 }];
  const radSegs = g.radialSegments || 28;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let is = 0; is < sections.length; is++) {
    const sec = sections[is];
    const z = Number(sec.z || 0);
    const rx = Math.max(0.002, Number(sec.rx ?? 0.5));
    const ry = Math.max(0.002, Number(sec.ry ?? 0.5));
    const cy = Number(sec.cy || 0);
    const pow = Number(sec.sq || 2.0);
    const exp = 2.0 / pow;
    const v = is / (sections.length - 1);

    for (let ir = 0; ir <= radSegs; ir++) {
      const u = ir / radSegs;
      const theta = u * Math.PI * 2;
      const ct = Math.cos(theta);
      const st = Math.sin(theta);
      const sx = Math.sign(ct) * Math.pow(Math.abs(ct), exp);
      const sy = Math.sign(st) * Math.pow(Math.abs(st), exp);
      positions.push(sx * rx, cy + sy * ry, z);
      uvs.push(u, v);
    }
  }

  const ringStride = radSegs + 1;
  const zInc = Number(sections[sections.length - 1].z || 0) >= Number(sections[0].z || 0);
  for (let is = 0; is < sections.length - 1; is++) {
    for (let ir = 0; ir < radSegs; ir++) {
      const a = is * ringStride + ir;
      const b = a + 1;
      const c = a + ringStride;
      const d = c + 1;
      if (zInc) {
        indices.push(a, b, d, a, d, c);
      } else {
        indices.push(a, c, d, a, d, b);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildExtrudeProfileGeometry(g) {
  // Generic extruded beveled 2D profile (e.g. swept tail fin, airfoil, winglet, intake)
  const pts = Array.isArray(g.points) && g.points.length >= 3
    ? g.points
    : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  const shape = new THREE.Shape();
  shape.moveTo(Number(pts[0][0]), Number(pts[0][1]));
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(Number(pts[i][0]), Number(pts[i][1]));
  }
  shape.closePath();
  const depth = Number(g.depth ?? 0.2);
  const bevel = Number(g.bevel ?? 0.03);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function buildTubePathGeometry(g) {
  // Generic smooth 3D tube along JSON waypoints (e.g. curved skids, pipes, struts)
  const pts = (g.points || [[0, 0, 0], [0, 0, 1]]).map((p) => new THREE.Vector3(Number(p[0]), Number(p[1]), Number(p[2])));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.25);
  return new THREE.TubeGeometry(curve, g.segments || 28, g.radius || 0.075, g.radialSegments || 10, false);
}

function buildCurvedHullDecalGeometry(g, side) {
  // Wraps cleanly around any lofted or cylindrical side profile along Z, UV-mapped left-to-right on BOTH sides!
  const rx = Number(g.rx ?? g.radius ?? 1.04);
  const ry = Number(g.ry ?? g.radius ?? 0.96);
  const cy = Number(g.cy ?? 0);
  const sq = Number(g.sq ?? 2.0);
  const exp = 2.0 / sq;
  const arc = Number(g.arc ?? 0.92);
  const lenZ = Number(g.height ?? 1.75);
  const offset = Number(g.offset ?? 0.018);
  const segU = 18;
  const segV = 10;
  const geo = new THREE.BufferGeometry();
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const isRight = side === 'right';

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 (bottom) .. 1 (top)
    const phi = (v - 0.5) * arc;
    const ct = Math.cos(phi);
    const st = Math.sin(phi);
    const sx = (isRight ? 1 : -1) * Math.pow(Math.abs(ct), exp);
    const sy = Math.sign(st) * Math.pow(Math.abs(st), exp);
    const px = sx * (rx + offset);
    const py = cy + sy * (ry + offset);
    const nx = (isRight ? 1 : -1) * ct;
    const ny = st;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      // Right side (+X): looking from +X, left is +Z, right is -Z -> u=0 -> +lenZ/2, u=1 -> -lenZ/2
      // Left side (-X): looking from -X, left is -Z, right is +Z -> u=0 -> -lenZ/2, u=1 -> +lenZ/2
      const pz = isRight ? (0.5 - u) * lenZ : (u - 0.5) * lenZ;
      positions.push(px, py, pz);
      normals.push(nx, ny, 0);
      uvs.push(u, v);
    }
  }
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildGeometryFromDesc(g, side) {
  if (!g) return new THREE.BoxGeometry(1, 1, 1);
  switch (g.type) {
    case 'box':
      return new THREE.BoxGeometry(g.size[0], g.size[1], g.size[2]);
    case 'sphere':
      return new THREE.SphereGeometry(g.radius || 1, 28, 20);
    case 'cylinder':
      return new THREE.CylinderGeometry(g.radiusTop ?? 0.5, g.radiusBottom ?? 0.5, g.height || 1, g.segments || 24);
    case 'cone':
      return new THREE.ConeGeometry(g.radius || 0.5, g.height || 1, 18);
    case 'torus':
      return new THREE.TorusGeometry(g.radius || 0.6, g.tube || 0.08, 12, 32);
    case 'capsule':
      return new THREE.CapsuleGeometry(g.radius || 1, g.length || 2, 14, 28);
    case 'loft':
      return buildLoftGeometry(g);
    case 'extrude_profile':
      return buildExtrudeProfileGeometry(g);
    case 'tube_path':
      return buildTubePathGeometry(g);
    case 'curved_panel':
    case 'curved_hull_decal':
      return buildCurvedHullDecalGeometry(g, side);
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

function buildMaterialFromDesc(m, texCache) {
  const opts = {
    color: new THREE.Color(m?.color || '#cccccc'),
    roughness: m?.roughness ?? 0.45,
    metalness: m?.metalness ?? 0.2,
  };
  if (m?.emissive) {
    opts.emissive = new THREE.Color(m.emissive);
    opts.emissiveIntensity = m.emissiveIntensity ?? 1.0;
  }
  if (m?.transparent || (m?.opacity !== undefined && m.opacity < 1)) {
    opts.transparent = true;
    opts.opacity = m.opacity ?? 0.85;
  }
  if (m?.side === 'double') opts.side = THREE.DoubleSide;
  if (m?.texture) {
    const key = JSON.stringify(m.texture);
    let tex = texCache.get(key);
    if (!tex) {
      if (m.texture.type === 'decal_number') tex = createDecalTexture(m.texture);
      if (tex) texCache.set(key, tex);
    }
    if (tex) opts.map = tex;
  }
  if (m?.clearcoat !== undefined && m.clearcoat > 0) {
    return new THREE.MeshPhysicalMaterial({
      ...opts,
      clearcoat: m.clearcoat,
      clearcoatRoughness: m.clearcoatRoughness ?? 0.14,
      reflectivity: m.reflectivity ?? 0.85,
    });
  }
  return new THREE.MeshStandardMaterial(opts);
}

// Continuous sculpted alpine ridge ring (replaces primitive low-poly cones)
function buildAlpineMountainRing(veg) {
  const innerR = (veg.mountainsRadius || 110) - 18;
  const outerR = innerR + 72;
  const segA = 128;
  const segR = 12;
  const positions = [];
  const colors = [];
  const indices = [];

  const cFoot = new THREE.Color('#39483b');
  const cRock = new THREE.Color('#4d5364');
  const cRidge = new THREE.Color('#6a6a7c');
  const cSnow = new THREE.Color('#f0e5dc');
  const cTmp = new THREE.Color();

  for (let ir = 0; ir <= segR; ir++) {
    const fr = ir / segR; // 0 = inner edge, 1 = outer edge
    const r = innerR + fr * (outerR - innerR);
    // Arch envelope peaks around fr=0.55 and fades smoothly at inner/outer edges
    const env = Math.sin(fr * Math.PI);
    for (let ia = 0; ia <= segA; ia++) {
      const ang = (ia / segA) * Math.PI * 2;
      // Multi-octave deterministic ridge noise
      const n1 = Math.abs(Math.sin(ang * 5.0 + 0.6)) * 0.55 + Math.abs(Math.cos(ang * 9.0 - 1.1)) * 0.35;
      const n2 = Math.sin(ang * 17.0 + fr * 4.2) * 0.18 + Math.cos(ang * 23.0 - fr * 3.1) * 0.12;
      const ridge = Math.max(0.08, n1 + n2);
      const h = -3.0 + env * env * (18.0 + ridge * 46.0);
      positions.push(Math.cos(ang) * r, h, Math.sin(ang) * r);

      const hNorm = THREE.MathUtils.clamp((h + 2) / 52, 0, 1);
      if (hNorm < 0.25) cTmp.lerpColors(cFoot, cRock, hNorm / 0.25);
      else if (hNorm < 0.64) cTmp.lerpColors(cRock, cRidge, (hNorm - 0.25) / 0.39);
      else cTmp.lerpColors(cRidge, cSnow, THREE.MathUtils.smoothstep(hNorm, 0.62, 0.88));
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }

  const stride = segA + 1;
  for (let ir = 0; ir < segR; ir++) {
    for (let ia = 0; ia < segA; ia++) {
      const a = ir * stride + ia;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.04, flatShading: true })
  );
}

// ==================== Main Shared WebGL2 Renderer ====================

export class SharedRenderer3D {
  constructor() {
    this.glCanvas = document.createElement('canvas');
    this.glCanvas.width = 640;
    this.glCanvas.height = 400;
    this.contextLost = false;
    this.renderer = null;
    this.sceneCache = new Map(); // resourceId -> built GPU scene bundle
    this.resourceStore = new Map(); // resourceId -> pure JSON resource (survives GPU context loss!)
    this.particleTextures = {};
    this.rotorBlurTex = null;
    this.scorchTex = null;
    this._dummy = new THREE.Object3D();
    this._initRenderer();
  }

  _initRenderer() {
    if (this.renderer) {
      try { this.renderer.dispose(); } catch {}
    }
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.glCanvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.contextLost = false;

    this.glCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.clearAllScenes();
    }, false);

    this.glCanvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.clearAllScenes();
      this._initSharedTextures();
      if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
    }, false);

    this._initSharedTextures();
  }

  _initSharedTextures() {
    this.particleTextures = {
      dust: createParticleTexture('dust'),
      smoke: createParticleTexture('smoke'),
      fire: createParticleTexture('fire'),
      spark: createParticleTexture('spark'),
    };
    this.rotorBlurTex = createRotorBlurTexture();
    this.scorchTex = createScorchTexture();
  }

  clearAllScenes() {
    for (const bundle of this.sceneCache.values()) {
      this._disposeBundle(bundle);
    }
    this.sceneCache.clear();
  }

  _disposeBundle(bundle) {
    if (!bundle) return;
    try {
      bundle.scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
      if (bundle.texCache) {
        for (const t of bundle.texCache.values()) t.dispose();
      }
    } catch {}
  }

  simulateContextLoss() {
    const gl = this.renderer?.getContext();
    const ext = gl?.getExtension('WEBGL_lose_context');
    if (ext) {
      ext.loseContext();
      setTimeout(() => {
        try { ext.restoreContext(); } catch {}
      }, 220);
      return true;
    }
    return false;
  }

  _buildSceneBundle(resource) {
    const scene = new THREE.Scene();
    const texCache = new Map();
    const env = resource.environment || {};

    if (env.fogColor) {
      scene.fog = new THREE.Fog(env.fogColor, env.fogNear ?? 58, env.fogFar ?? 230);
    }

    // Sky Dome
    const skyTex = createSkyTexture(env);
    texCache.set('__sky', skyTex);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(240, 32, 22),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    scene.add(skyDome);

    // Ambient & Hemisphere Lighting
    scene.add(new THREE.AmbientLight(env.ambientColor || '#7b8db5', env.ambientIntensity ?? 0.68));
    scene.add(new THREE.HemisphereLight(env.hemiSky || '#b5d5f5', env.hemiGround || '#5d4d38', env.hemiIntensity ?? 0.72));

    // Scene Lights from resource
    let sunLight = null;
    if (Array.isArray(resource.lights)) {
      for (const l of resource.lights) {
        if (l.type === 'directional') {
          const dl = new THREE.DirectionalLight(l.color || '#ffffff', l.intensity ?? 2.2);
          dl.position.set(l.pos?.[0] ?? 30, l.pos?.[1] ?? 40, l.pos?.[2] ?? 20);
          if (l.castShadow) {
            dl.castShadow = true;
            dl.shadow.mapSize.width = 2048;
            dl.shadow.mapSize.height = 2048;
            const ext = Math.min(54, l.shadowExtent ?? 52);
            dl.shadow.camera.left = -ext;
            dl.shadow.camera.right = ext;
            dl.shadow.camera.top = ext;
            dl.shadow.camera.bottom = -ext;
            dl.shadow.camera.near = 2;
            dl.shadow.camera.far = 190;
            dl.shadow.bias = -0.0004;
            dl.shadow.normalBias = 0.03;
            sunLight = dl;
          }
          scene.add(dl);
        } else if (l.type === 'point') {
          const pl = new THREE.PointLight(l.color || '#ffffff', l.intensity ?? 2.0, l.distance ?? 40);
          pl.position.set(l.pos?.[0] ?? 0, l.pos?.[1] ?? 5, l.pos?.[2] ?? 0);
          scene.add(pl);
        }
      }
    }

    // Dynamic impact/fire point light (controlled purely by submitted frameState.flash)
    const flashLight = new THREE.PointLight('#ff8b2b', 0, 44, 1.35);
    scene.add(flashLight);

    // Terrain Heightfield (when defined in resource)
    if (resource.terrain) {
      const tr = resource.terrain;
      const size = tr.size || 240;
      const seg = tr.segments || 96;
      const geo = new THREE.PlaneGeometry(size, size, seg, seg);
      geo.rotateX(-Math.PI / 2);
      const posAttr = geo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const cLow = new THREE.Color(tr.lowColor || '#486636');
      const cMid = new THREE.Color(tr.midColor || '#687b46');
      const cHigh = new THREE.Color(tr.highColor || '#837663');
      const cTmp = new THREE.Color();

      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const vy = evalTerrainY(tr, vx, vz);
        posAttr.setY(i, vy);
        const hNorm = THREE.MathUtils.clamp((vy + 2.5) / 8.0, 0, 1);
        if (hNorm < 0.5) cTmp.lerpColors(cLow, cMid, hNorm * 2);
        else cTmp.lerpColors(cMid, cHigh, (hNorm - 0.5) * 2);
        colors[i * 3] = cTmp.r;
        colors[i * 3 + 1] = cTmp.g;
        colors[i * 3 + 2] = cTmp.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const tDetail = createTerrainDetailTexture();
      texCache.set('__terrainDetail', tDetail);
      const terrainMesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ vertexColors: true, map: tDetail, roughness: 0.9, metalness: 0.03 })
      );
      terrainMesh.receiveShadow = true;
      scene.add(terrainMesh);
    }

    // Helipads + Windsock
    let windsockPivot = null;
    if (Array.isArray(resource.helipads)) {
      for (let pi = 0; pi < resource.helipads.length; pi++) {
        const pad = resource.helipads[pi];
        const grp = new THREE.Group();
        const py = resource.terrain ? evalTerrainY(resource.terrain, pad.pos[0], pad.pos[2]) : (pad.pos[1] || 0);
        grp.position.set(pad.pos[0], py + 0.08, pad.pos[2]);

        const padTex = createHelipadTexture(pad);
        texCache.set('pad:' + pad.id, padTex);
        const slab = new THREE.Mesh(
          new THREE.CylinderGeometry(pad.radius || 6, (pad.radius || 6) + 0.65, 0.28, 32),
          [
            new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.85, metalness: 0.12 }),
            new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.76, metalness: 0.1 }),
            new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.9 }),
          ]
        );
        slab.receiveShadow = true;
        slab.castShadow = true;
        grp.add(slab);

        // 8 Perimeter aviation beacon lights with metal housing
        const housingMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5, metalness: 0.7 });
        const beaconMat = new THREE.MeshStandardMaterial({
          color: pad.ringColor || '#FDB927',
          emissive: pad.ringColor || '#FDB927',
          emissiveIntensity: 1.7,
          roughness: 0.2,
        });
        for (let b = 0; b < 8; b++) {
          const ang = (b / 8) * Math.PI * 2;
          const rr = (pad.radius || 6) - 0.15;
          const base = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 0.12, 10), housingMat);
          base.position.set(Math.cos(ang) * rr, 0.16, Math.sin(ang) * rr);
          grp.add(base);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), beaconMat);
          lamp.position.set(Math.cos(ang) * rr, 0.25, Math.sin(ang) * rr);
          grp.add(lamp);
        }

        // Windsock mast beside first helipad
        if (pi === 0) {
          const wx = (pad.radius || 6) + 2.4;
          const wz = -2.8;
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.08, 4.4, 8),
            new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4, metalness: 0.6 })
          );
          pole.position.set(wx, 2.2, wz);
          pole.castShadow = true;
          grp.add(pole);

          windsockPivot = new THREE.Group();
          windsockPivot.position.set(wx, 4.25, wz);
          const sockColors = ['#f97316', '#f8fafc', '#f97316', '#f8fafc'];
          for (let s = 0; s < 4; s++) {
            const segMesh = new THREE.Mesh(
              new THREE.CylinderGeometry(0.28 - s * 0.045, 0.24 - s * 0.045, 0.44, 10, 1, true),
              new THREE.MeshStandardMaterial({ color: sockColors[s], roughness: 0.75, side: THREE.DoubleSide })
            );
            segMesh.rotation.z = -Math.PI / 2;
            segMesh.position.x = 0.25 + s * 0.42;
            windsockPivot.add(segMesh);
          }
          grp.add(windsockPivot);
        }

        scene.add(grp);
      }
    }

    // Buildings & Obstacles (detailed architectural forms)
    if (Array.isArray(resource.obstacles)) {
      for (const ob of resource.obstacles) {
        const grp = new THREE.Group();
        const oy = resource.terrain ? evalTerrainY(resource.terrain, ob.pos[0], ob.pos[2]) : (ob.pos[1] || 0);
        grp.position.set(ob.pos[0], oy, ob.pos[2]);
        grp.rotation.y = ob.rotY || 0;
        const [sx, sy, sz] = ob.size || [6, 5, 6];

        if (ob.kind === 'hangar') {
          // Concrete apron foundation
          const apron = new THREE.Mesh(
            new THREE.BoxGeometry(sx + 2.6, 0.22, sz + 3.2),
            new THREE.MeshStandardMaterial({ color: '#47505c', roughness: 0.88 })
          );
          apron.position.y = 0.11;
          apron.receiveShadow = true;
          grp.add(apron);

          const body = new THREE.Mesh(
            new THREE.BoxGeometry(sx, sy * 0.68, sz),
            new THREE.MeshStandardMaterial({ color: ob.wallColor || '#4c5564', roughness: 0.64, metalness: 0.34 })
          );
          body.position.y = sy * 0.34 + 0.12;
          body.castShadow = true;
          body.receiveShadow = true;
          grp.add(body);

          // Curved vaulted hangar roof (horizontal half-cylinder spanning width sx along length sz)
          const arch = new THREE.Mesh(
            new THREE.CylinderGeometry(sx * 0.505, sx * 0.505, sz + 0.5, 22, 1, false, Math.PI / 2, Math.PI),
            new THREE.MeshStandardMaterial({ color: ob.roofColor || '#334155', roughness: 0.42, metalness: 0.62 })
          );
          arch.rotation.x = Math.PI / 2;
          arch.scale.set(1, 1, 0.34);
          arch.position.y = sy * 0.68 + 0.12;
          arch.castShadow = true;
          arch.receiveShadow = true;
          grp.add(arch);

          // Open hangar door bay + interior glowing work lights
          const bay = new THREE.Mesh(
            new THREE.BoxGeometry(sx * 0.68, sy * 0.52, 0.3),
            new THREE.MeshStandardMaterial({ color: '#0b1120', roughness: 0.92 })
          );
          bay.position.set(0, sy * 0.26 + 0.12, sz * 0.5 + 0.02);
          grp.add(bay);
          const bayLight = new THREE.Mesh(
            new THREE.BoxGeometry(sx * 0.52, 0.14, 0.14),
            new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#fde68a', emissiveIntensity: 1.6 })
          );
          bayLight.position.set(0, sy * 0.5 + 0.12, sz * 0.5 + 0.12);
          grp.add(bayLight);

          // Championship gold fascia stripe
          const stripe = new THREE.Mesh(
            new THREE.BoxGeometry(sx + 0.16, 0.36, sz + 0.16),
            new THREE.MeshStandardMaterial({ color: ob.accentColor || '#FDB927', roughness: 0.34, metalness: 0.42 })
          );
          stripe.position.y = sy * 0.62 + 0.12;
          grp.add(stripe);
        } else if (ob.kind === 'tower') {
          const base = new THREE.Mesh(
            new THREE.BoxGeometry(sx * 0.88, sy * 0.14, sz * 0.88),
            new THREE.MeshStandardMaterial({ color: '#5c6675', roughness: 0.84 })
          );
          base.position.y = sy * 0.07;
          base.castShadow = true;
          base.receiveShadow = true;
          grp.add(base);

          const shaft = new THREE.Mesh(
            new THREE.CylinderGeometry(sx * 0.34, sx * 0.42, sy * 0.66, 8),
            new THREE.MeshStandardMaterial({ color: ob.wallColor || '#d4dbe4', roughness: 0.72, metalness: 0.14 })
          );
          shaft.position.y = sy * 0.42;
          shaft.castShadow = true;
          shaft.receiveShadow = true;
          grp.add(shaft);

          const deck = new THREE.Mesh(
            new THREE.CylinderGeometry(sx * 0.64, sx * 0.46, 0.55, 8),
            new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.45 })
          );
          deck.position.y = sy * 0.73;
          deck.castShadow = true;
          grp.add(deck);

          // Panoramic tinted glass control cab
          const cab = new THREE.Mesh(
            new THREE.CylinderGeometry(sx * 0.66, sx * 0.54, sy * 0.17, 8),
            new THREE.MeshPhysicalMaterial({ color: ob.glassColor || '#153957', roughness: 0.08, metalness: 0.75, clearcoat: 1.0 })
          );
          cab.position.y = sy * 0.82;
          cab.castShadow = true;
          grp.add(cab);

          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(sx * 0.72, sx * 0.68, 0.42, 8),
            new THREE.MeshStandardMaterial({ color: ob.accentColor || '#552583', roughness: 0.38, metalness: 0.42 })
          );
          cap.position.y = sy * 0.92;
          cap.castShadow = true;
          grp.add(cap);

          // Roof radar mast + red obstruction beacon
          const mast = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.12, 1.4, 8),
            new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 })
          );
          mast.position.y = sy * 0.97;
          grp.add(mast);
          const radar = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.24, 0.18),
            new THREE.MeshStandardMaterial({ color: '#FDB927', roughness: 0.35, metalness: 0.45 })
          );
          radar.position.y = sy * 0.96;
          grp.add(radar);
          const beacon = new THREE.Mesh(
            new THREE.SphereGeometry(0.24, 12, 8),
            new THREE.MeshStandardMaterial({ color: '#ff3b30', emissive: '#ff2d20', emissiveIntensity: 2.2 })
          );
          beacon.position.y = sy * 1.02;
          grp.add(beacon);
        } else if (ob.kind === 'mast') {
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.85, sy, 6),
            new THREE.MeshStandardMaterial({ color: ob.wallColor || '#c0392b', roughness: 0.52, metalness: 0.45 })
          );
          pole.position.y = sy * 0.5;
          pole.castShadow = true;
          grp.add(pole);
          for (let r = 1; r <= 3; r++) {
            const band = new THREE.Mesh(
              new THREE.CylinderGeometry(0.16 + (1 - r * 0.25) * 0.68, 0.16 + (1 - r * 0.25 + 0.08) * 0.68, sy * 0.12, 6),
              new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.5 })
            );
            band.position.y = sy * (r * 0.25);
            grp.add(band);
          }
          const topLight = new THREE.Mesh(
            new THREE.SphereGeometry(0.28, 10, 8),
            new THREE.MeshStandardMaterial({ color: '#ff3b30', emissive: '#ff3b30', emissiveIntensity: 2.4 })
          );
          topLight.position.y = sy + 0.25;
          grp.add(topLight);
        } else {
          const tankMat = new THREE.MeshStandardMaterial({ color: ob.wallColor || '#d4dce6', roughness: 0.35, metalness: 0.58 });
          for (const ox of [-sx * 0.24, sx * 0.24]) {
            const tank = new THREE.Mesh(new THREE.CylinderGeometry(sz * 0.36, sz * 0.36, sy * 0.85, 20), tankMat);
            tank.position.set(ox, sy * 0.45, 0);
            tank.castShadow = true;
            tank.receiveShadow = true;
            grp.add(tank);
          }
          const band = new THREE.Mesh(
            new THREE.BoxGeometry(sx, 0.34, sz * 0.9),
            new THREE.MeshStandardMaterial({ color: ob.accentColor || '#FDB927', roughness: 0.42 })
          );
          band.position.y = 0.2;
          grp.add(band);
        }
        scene.add(grp);
      }
    }

    // Vegetation: Multi-tier Organic Pines, Dense Color-Varied Downwash Grass, & Continuous Alpine Mountain Ring
    let grassInst = null;
    let grassBase = [];
    if (resource.vegetation && resource.terrain) {
      const veg = resource.vegetation;
      const tr = resource.terrain;
      const rndT = makeSeededRand(veg.treeSeed || 2401);
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#4c3624', roughness: 0.92 });
      const foliageMats = [
        new THREE.MeshStandardMaterial({ color: '#264528', roughness: 0.86 }),
        new THREE.MeshStandardMaterial({ color: '#1f3b24', roughness: 0.88 }),
        new THREE.MeshStandardMaterial({ color: '#315230', roughness: 0.84 }),
      ];
      const treeCount = veg.treeCount || 72;
      const minR = veg.treeMinRadius || 23;
      const maxR = veg.treeMaxRadius || 88;

      for (let i = 0; i < treeCount; i++) {
        const ang = rndT() * Math.PI * 2;
        const r = minR + rndT() * (maxR - minR);
        const tx = Math.cos(ang) * r;
        const tz = Math.sin(ang) * r;
        // Keep helipads, flight/crash valley meadow & obstacles wide open
        if (Math.hypot(tx - 38, tz + 26) < 12.5) continue;
        if (Math.hypot(tx - 15, tz + 2) < 17.0) continue;
        if (Math.hypot(tx + 20, tz + 14) < 12.5) continue;
        if (Math.hypot(tx - 10, tz + 26) < 9.5) continue;
        const ty = evalTerrainY(tr, tx, tz);
        const sc = 0.78 + rndT() * 0.78;
        const tree = new THREE.Group();
        tree.position.set(tx, ty, tz);
        tree.rotation.set((rndT() - 0.5) * 0.06, rndT() * Math.PI * 2, (rndT() - 0.5) * 0.06);

        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * sc, 0.28 * sc, 2.0 * sc, 7), trunkMat);
        trunk.position.y = 1.0 * sc;
        trunk.castShadow = true;
        tree.add(trunk);

        // 4 organic layered bough tiers
        const mat = foliageMats[i % foliageMats.length];
        const tiers = [
          { r: 1.85, h: 2.5, y: 2.35 },
          { r: 1.52, h: 2.3, y: 3.55 },
          { r: 1.15, h: 2.1, y: 4.65 },
          { r: 0.74, h: 1.7, y: 5.55 },
        ];
        for (const t of tiers) {
          const c = new THREE.Mesh(new THREE.ConeGeometry(t.r * sc, t.h * sc, 9), mat);
          c.position.y = t.y * sc;
          c.rotation.y = t.y;
          c.castShadow = true;
          c.receiveShadow = true;
          tree.add(c);
        }
        scene.add(tree);
      }

      // Dynamic multi-blade grass tufts around helipads & valley (bend organically under rotor downwash!)
      const rndG = makeSeededRand(veg.grassSeed || 2402);
      const gCount = veg.grassCount || 640;
      const grassGeo = createGrassTuftGeometry();
      const grassMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.84, metalness: 0.02, side: THREE.DoubleSide });
      grassInst = new THREE.InstancedMesh(grassGeo, grassMat, gCount);
      grassInst.receiveShadow = true;
      const gCol = new THREE.Color();

      for (let i = 0; i < gCount; i++) {
        let gx = 0, gz = 0;
        for (let tries = 0; tries < 10; tries++) {
          if (i < gCount * 0.42) {
            const ang = rndG() * Math.PI * 2;
            const r = 7.0 + rndG() * 14.5;
            gx = Math.cos(ang) * r;
            gz = Math.sin(ang) * r;
          } else if (i < gCount * 0.68) {
            const ang = rndG() * Math.PI * 2;
            const r = 6.7 + rndG() * 12.0;
            gx = 38 + Math.cos(ang) * r;
            gz = -26 + Math.sin(ang) * r;
          } else {
            gx = (rndG() - 0.5) * 76;
            gz = (rndG() - 0.5) * 66;
          }
          // Keep concrete helipads & building aprons 100% grass-free
          if (Math.hypot(gx, gz) < 6.9) continue;
          if (Math.hypot(gx - 38, gz + 26) < 6.6) continue;
          if (Math.hypot(gx + 20, gz + 14) < 9.2) continue;
          if (Math.hypot(gx - 10, gz + 26) < 4.5) continue;
          if (Math.hypot(gx + 16, gz - 15) < 5.5) continue;
          break;
        }
        const gy = evalTerrainY(tr, gx, gz);
        const sc = 0.72 + rndG() * 0.85;
        const rotY = rndG() * Math.PI * 2;
        grassBase.push({ x: gx, y: gy, z: gz, sc, rotY });
        this._dummy.position.set(gx, gy, gz);
        this._dummy.rotation.set(0, rotY, 0);
        this._dummy.scale.set(sc, sc, sc);
        this._dummy.updateMatrix();
        grassInst.setMatrixAt(i, this._dummy.matrix);
        // Natural sunlit meadow green-olive variation
        gCol.setHSL(0.24 + (rndG() - 0.5) * 0.05, 0.38 + rndG() * 0.14, 0.28 + rndG() * 0.12);
        grassInst.setColorAt(i, gCol);
      }
      grassInst.instanceMatrix.needsUpdate = true;
      if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
      scene.add(grassInst);

      // Continuous Sculpted Alpine Mountain Ridge Ring
      scene.add(buildAlpineMountainRing(veg));
    }

    // Build Resource Parts Group (Helicopter or ANY arbitrary nos-scene-v1 objects!)
    const rootActor = new THREE.Group();
    const partNodes = new Map();
    const rotorNodes = [];
    const tailRotorNodes = [];
    let rotorBlurMesh = null;

    if (Array.isArray(resource.parts)) {
      for (const p of resource.parts) {
        const pg = new THREE.Group();
        pg.name = p.id;
        pg.position.set(p.pos?.[0] ?? 0, p.pos?.[1] ?? 0, p.pos?.[2] ?? 0);
        if (p.rot) pg.rotation.set(p.rot[0] || 0, p.rot[1] || 0, p.rot[2] || 0);

        const shapes = Array.isArray(p.subShapes) && p.subShapes.length > 0
          ? p.subShapes
          : (p.geom ? [{ geom: p.geom, material: p.material }] : []);

        for (const sh of shapes) {
          const geo = buildGeometryFromDesc(sh.geom, sh.side);
          const mat = buildMaterialFromDesc(sh.material, texCache);
          const mesh = new THREE.Mesh(geo, mat);
          if (sh.pos) mesh.position.set(sh.pos[0] || 0, sh.pos[1] || 0, sh.pos[2] || 0);
          if (sh.rot && sh.geom?.type !== 'curved_panel' && sh.geom?.type !== 'curved_hull_decal') {
            mesh.rotation.set(sh.rot[0] || 0, sh.rot[1] || 0, sh.rot[2] || 0);
          }
          if (sh.scale) mesh.scale.set(sh.scale[0] || 1, sh.scale[1] || 1, sh.scale[2] || 1);
          mesh.castShadow = sh.castShadow !== false;
          mesh.receiveShadow = sh.receiveShadow !== false;
          pg.add(mesh);
        }

        if (p.rotorBlurRadius && this.rotorBlurTex) {
          const disc = new THREE.Mesh(
            new THREE.CircleGeometry(p.rotorBlurRadius, 48),
            new THREE.MeshBasicMaterial({
              map: this.rotorBlurTex,
              transparent: true,
              opacity: 0,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          disc.rotation.x = -Math.PI / 2;
          disc.position.y = 0.04;
          pg.add(disc);
          rotorBlurMesh = disc;
        }

        rootActor.add(pg);
        partNodes.set(p.id, pg);
        if (p.role === 'main_rotor') rotorNodes.push(pg);
        if (p.role === 'tail_rotor') tailRotorNodes.push(pg);
      }
    }
    scene.add(rootActor);

    // Impact Ground Scorch Decal (visible only when submitted aircraft.crashed is true)
    const scorchMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(10.5, 10.5),
      new THREE.MeshBasicMaterial({
        map: this.scorchTex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    scorchMesh.rotation.x = -Math.PI / 2;
    scorchMesh.visible = false;
    scene.add(scorchMesh);

    // Debris Pool (thick 3D rigid debris bodies with real shadows)
    const debrisGroup = new THREE.Group();
    const debrisMeshes = [];
    scene.add(debrisGroup);

    // Volumetric 3D Particle Sprite Pool (up to 220 depth-tested sprites)
    const particleGroup = new THREE.Group();
    const particlePool = [];
    for (let i = 0; i < 220; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.particleTextures.smoke,
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      particleGroup.add(sp);
      particlePool.push(sp);
    }
    scene.add(particleGroup);

    // Rehearsal Target Waypoint Beacon (visible only in rehearsal mode)
    const markerGroup = new THREE.Group();
    const mRing = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.5, 28),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
    mRing.rotation.x = -Math.PI / 2;
    mRing.position.y = 0.2;
    const mPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 4.5, 8),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.72 })
    );
    mPole.position.y = 2.4;
    markerGroup.add(mRing, mPole);
    markerGroup.visible = false;
    scene.add(markerGroup);

    const camera = new THREE.PerspectiveCamera(45, 1.6, 0.25, 460);

    return {
      scene,
      camera,
      texCache,
      sunLight,
      flashLight,
      windsockPivot,
      scorchMesh,
      rootActor,
      partNodes,
      rotorNodes,
      tailRotorNodes,
      rotorBlurMesh,
      grassInst,
      grassBase,
      debrisGroup,
      debrisMeshes,
      particlePool,
      markerGroup,
      resource,
    };
  }

  renderToCanvas(targetCanvas, packet) {
    if (!targetCanvas || !packet) return;
    if (this.contextLost || (this.renderer && this.renderer.getContext().isContextLost())) {
      const ctx = targetCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '13px "Microsoft YaHei UI", sans-serif';
        ctx.fillText('图形上下文恢复中...', 18, 30);
      }
      return;
    }

    const resId = packet.resourceId || 'default';
    if (packet.resource) {
      this.resourceStore.set(resId, packet.resource);
    }
    let bundle = this.sceneCache.get(resId);
    const resObj = packet.resource || this.resourceStore.get(resId);
    if (!bundle && resObj) {
      if (this.sceneCache.size > 32) {
        const oldestKey = this.sceneCache.keys().next().value;
        this._disposeBundle(this.sceneCache.get(oldestKey));
        this.sceneCache.delete(oldestKey);
      }
      bundle = this._buildSceneBundle(resObj);
      this.sceneCache.set(resId, bundle);
    }
    if (!bundle) return;

    const w = Math.max(64, Math.floor(targetCanvas.width));
    const h = Math.max(64, Math.floor(targetCanvas.height));
    if (this.glCanvas.width !== w || this.glCanvas.height !== h) {
      this.renderer.setSize(w, h, false);
    }

    // Apply submitted camera pose (respecting THIS viewport's own aspect ratio — never stretched!)
    const camData = packet.camera || { pos: [10, 5, 10], target: [0, 1.5, 0], fov: 45 };
    bundle.camera.fov = camData.fov || 45;
    bundle.camera.aspect = w / h;
    bundle.camera.position.set(camData.pos[0], camData.pos[1], camData.pos[2]);
    bundle.camera.lookAt(camData.target[0], camData.target[1], camData.target[2]);
    bundle.camera.updateProjectionMatrix();

    // Update windsock orientation from submitted wind vector (purely stateless from packet)
    if (bundle.windsockPivot) {
      const wx = packet.windX || 0;
      const wz = packet.windZ || 0;
      const wSpd = Math.hypot(wx, wz);
      bundle.windsockPivot.rotation.y = wSpd > 0.1 ? Math.atan2(-wz, wx) : 0.4;
      bundle.windsockPivot.rotation.z = -THREE.MathUtils.clamp(0.75 - wSpd * 0.08, 0.04, 0.75);
    }

    // Apply submitted aircraft / scene actor pose & damage
    const ac = packet.aircraft;
    if (packet.isFlightScene && ac) {
      bundle.rootActor.position.set(ac.pos[0], ac.pos[1], ac.pos[2]);
      bundle.rootActor.rotation.order = 'YXZ';
      bundle.rootActor.rotation.set(ac.rot[0], ac.rot[1], ac.rot[2]);

      if (bundle.sunLight) {
        bundle.sunLight.target.position.set(ac.pos[0], ac.pos[1], ac.pos[2]);
        bundle.sunLight.position.set(ac.pos[0] + 44, ac.pos[1] + 38, ac.pos[2] + 30);
        bundle.sunLight.target.updateMatrixWorld();
      }

      for (const rn of bundle.rotorNodes) rn.rotation.y = ac.rotorAngle || 0;
      for (const tn of bundle.tailRotorNodes) tn.rotation.x = ac.tailAngle || 0;
      if (bundle.rotorBlurMesh) {
        const rpm = ac.rotorRpm || 0;
        bundle.rotorBlurMesh.material.opacity = ac.crashed ? 0 : THREE.MathUtils.clamp((rpm - 0.35) * 0.88, 0, 0.72);
      }

      if (ac.damage) {
        for (const [pid, node] of bundle.partNodes.entries()) {
          const d = ac.damage[pid];
          node.visible = !(d && d.detached);
        }
      }

      // Ground scorch decal under crash site
      if (bundle.scorchMesh) {
        if (ac.crashed && ac.crashPos) {
          const gy = bundle.resource.terrain ? evalTerrainY(bundle.resource.terrain, ac.crashPos[0], ac.crashPos[2]) : ac.crashPos[1];
          bundle.scorchMesh.visible = true;
          bundle.scorchMesh.position.set(ac.crashPos[0], gy + 0.06, ac.crashPos[2]);
        } else {
          bundle.scorchMesh.visible = false;
        }
      }
    } else {
      bundle.rootActor.position.set(0, 0, 0);
      bundle.rootActor.rotation.set(0, 0, 0);
      for (const node of bundle.partNodes.values()) node.visible = true;
      if (bundle.scorchMesh) bundle.scorchMesh.visible = false;
    }

    // Apply dynamic grass downwash bend (frozen in place if player_fx.nos is suspended)
    if (!packet.fxFrozen && bundle.grassInst && bundle.grassBase.length > 0) {
      const dw = packet.downwash;
      for (let i = 0; i < bundle.grassBase.length; i++) {
        const gb = bundle.grassBase[i];
        let tiltX = 0;
        let tiltZ = 0;
        if (dw && dw.strength > 0.01) {
          const dx = gb.x - dw.x;
          const dz = gb.z - dw.z;
          const dist = Math.hypot(dx, dz);
          if (dist < dw.radius && dist > 0.05) {
            const f = (1 - dist / dw.radius) * dw.strength;
            const bend = f * 1.25;
            tiltZ = -(dx / dist) * bend;
            tiltX = (dz / dist) * bend;
          }
        }
        this._dummy.position.set(gb.x, gb.y, gb.z);
        this._dummy.rotation.set(tiltX, gb.rotY, tiltZ);
        this._dummy.scale.set(gb.sc, gb.sc, gb.sc);
        this._dummy.updateMatrix();
        bundle.grassInst.setMatrixAt(i, this._dummy.matrix);
      }
      bundle.grassInst.instanceMatrix.needsUpdate = true;
    }

    // Apply thick 3D rigid debris bodies
    const debrisList = Array.isArray(packet.debris) ? packet.debris : [];
    while (bundle.debrisMeshes.length < debrisList.length) {
      const idx = bundle.debrisMeshes.length;
      const d = debrisList[idx];
      const sz = d.size || [1, 0.2, 0.4];
      const grp = new THREE.Group();
      const mainMesh = new THREE.Mesh(
        new THREE.BoxGeometry(sz[0], sz[1], sz[2]),
        new THREE.MeshPhysicalMaterial({ color: d.color || '#552583', roughness: 0.36, metalness: 0.45, clearcoat: 0.6 })
      );
      mainMesh.castShadow = true;
      mainMesh.receiveShadow = true;
      grp.add(mainMesh);
      if (d.accent) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(sz[0] * 0.26, sz[1] * 1.08, sz[2] * 1.05),
          new THREE.MeshStandardMaterial({ color: d.accent, roughness: 0.32, metalness: 0.45 })
        );
        stripe.position.x = sz[0] * 0.32;
        stripe.castShadow = true;
        grp.add(stripe);
      }
      bundle.debrisGroup.add(grp);
      bundle.debrisMeshes.push(grp);
    }
    for (let i = 0; i < bundle.debrisMeshes.length; i++) {
      const m = bundle.debrisMeshes[i];
      if (i < debrisList.length) {
        const d = debrisList[i];
        m.visible = true;
        m.position.set(d.pos[0], d.pos[1], d.pos[2]);
        m.rotation.order = 'YXZ';
        m.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
      } else {
        m.visible = false;
      }
    }

    // Apply 3D depth-tested volumetric particles (frozen in place if player_fx.nos is suspended)
    if (!packet.fxFrozen) {
      const parts = Array.isArray(packet.particles) ? packet.particles : [];
      for (let i = 0; i < bundle.particlePool.length; i++) {
        const sp = bundle.particlePool[i];
        if (i < parts.length) {
          const p = parts[i];
          sp.visible = true;
          sp.position.set(p.pos[0], p.pos[1], p.pos[2]);
          const s = p.size || 1.0;
          sp.scale.set(s, s, 1);
          const tex = this.particleTextures[p.kind] || this.particleTextures.smoke;
          if (sp.material.map !== tex) sp.material.map = tex;
          sp.material.color.set(p.color || '#ffffff');
          sp.material.opacity = THREE.MathUtils.clamp(p.opacity ?? 0.6, 0, 1);
          const isAdditive = (p.kind === 'fire' || p.kind === 'spark');
          sp.material.blending = isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending;
          sp.renderOrder = isAdditive ? 2 : 1;
        } else {
          sp.visible = false;
        }
      }
    }

    // Apply impact flash light
    if (packet.flash && packet.flash.intensity > 0.01) {
      bundle.flashLight.intensity = packet.flash.intensity;
      bundle.flashLight.position.set(packet.flash.pos[0], packet.flash.pos[1], packet.flash.pos[2]);
    } else {
      bundle.flashLight.intensity = 0;
    }

    // Rehearsal waypoint marker
    if (packet.targetMarker) {
      bundle.markerGroup.visible = true;
      bundle.markerGroup.position.set(packet.targetMarker[0], packet.targetMarker[1], packet.targetMarker[2]);
    } else {
      bundle.markerGroup.visible = false;
    }

    // Render using single shared WebGL2 context and blit onto target 2D canvas
    this.renderer.render(bundle.scene, bundle.camera);
    const ctx2d = targetCanvas.getContext('2d');
    if (ctx2d) {
      ctx2d.clearRect(0, 0, w, h);
      ctx2d.drawImage(this.glCanvas, 0, 0, w, h, 0, 0, w, h);
    }
  }
}
