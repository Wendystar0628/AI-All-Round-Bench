'use strict';
// ---------------------------------------------------------------------------
// Hangar: long bay inside each sponson; side mouth at forward end, berths both
// sides, overhead bridges, maintenance frames, inner hatch, lit far end.
// ---------------------------------------------------------------------------
function buildHangarInto(S, h, rnd) {
  const { g, B, C, X } = S;
  const outer = 168;
  // carve volume
  C(h.dx0, h.y0, h.z0, h.dx1, h.y1, h.z1);
  // shell lining
  B(h.dx0 - 4, h.y0 - 6, h.z0 - 6, h.dx0 - 1, h.y1 + 6, h.z1 + 6, MAT.WALL);
  B(h.dx1 + 1, h.y0 - 6, h.z0 - 6, h.dx1 + 4, h.y1 + 6, h.z1 + 6, MAT.WALL);
  B(h.dx0, h.y0 - 6, h.z0 - 6, h.dx1, h.y0 - 1, h.z1 + 6, MAT.FLOOR);
  B(h.dx0, h.y1 + 1, h.z0 - 6, h.dx1, h.y1 + 8, h.z1 + 6, MAT.DEEP);
  B(h.dx0, h.y0, h.z0 - 6, h.dx1, h.y1, h.z0 - 1, MAT.WALL);
  B(h.dx0, h.y0, h.z1 + 1, h.dx1, h.y1, h.z1 + 6, MAT.WALL);
  const cxm = Math.round((h.dx0 + h.dx1) / 2);
  // far end: lit back wall with a bright aperture
  // far end: recessed stepped portal (receding frames) around a bright aperture
  C(cxm - 26, h.y0 + 4, h.z0 - 6, cxm + 26, h.y1 - 6, h.z0 - 1);
  B(cxm - 30, h.y0, h.z0, cxm + 30, h.y1 - 2, h.z0 + 2, MAT.HULL); C(cxm - 26, h.y0 + 4, h.z0, cxm + 26, h.y1 - 6, h.z0 + 2);
  B(cxm - 26, h.y0 + 4, h.z0 - 3, cxm + 26, h.y1 - 6, h.z0 - 2, MAT.HULL3); C(cxm - 22, h.y0 + 7, h.z0 - 3, cxm + 22, h.y1 - 9, h.z0 - 2);
  B(cxm - 22, h.y0 + 7, h.z0 - 5, cxm + 22, h.y1 - 9, h.z0 - 4, MAT.DEEP); C(cxm - 18, h.y0 + 10, h.z0 - 5, cxm + 18, h.y1 - 12, h.z0 - 4);
  B(cxm - 18, h.y0 + 10, h.z0 - 6, cxm + 18, h.y1 - 12, h.z0 - 6, MAT.LAMP);
  for (let x = cxm - 16; x <= cxm + 16; x += 8) B(x, h.y0 + 10, h.z0 - 5, x + 1, h.y1 - 12, h.z0 - 5, MAT.DEEP2);
  B(cxm - 30, h.y1 - 2, h.z0 + 1, cxm + 30, h.y1 - 1, h.z0 + 1, MAT.GLOW_DIM);
  // upper gallery: ceiling girders (dark upper level)
  for (let z = h.z0 + 6; z < h.z1; z += 18) B(h.dx0, h.y1 - 6, z, h.dx1, h.y1, z + 3, MAT.DEEP);
  for (let x = h.dx0 + 8; x < h.dx1; x += 16) B(x, h.y1 - 3, h.z0, x + 2, h.y1, h.z1, MAT.DEEP2);
  // lit strips on the inner upper wall
  for (let z = h.z0 + 10; z < h.z1; z += 36) B(h.dx0, h.y1 - 14, z, h.dx0, h.y1 - 12, z + 20, MAT.LAMP_DIM);
  // berths: alcoves on both side walls (recessed)
  const berths = [];
  const bayLen = 34;
  for (const z of [h.z0 + 14, h.z0 + 56, h.z0 + 98, h.z0 + 162, h.z0 + 204, h.z0 + 246]) {
    for (const side of [0, 1]) {
      const wx = side ? h.dx1 : h.dx0;
      const dir = side ? 1 : -1;
      // alcove carved into the wall beyond the hangar volume
      const xa = side ? h.dx1 - 18 : h.dx0, xb = side ? h.dx1 : h.dx0 + 18;
      // pad + frame inside the bay volume along the wall
      B(xa, h.y0, z, xb, h.y0 + 2, z + bayLen, MAT.FLOOR);
      B(xa, h.y0 + 3, z - 3, xb, h.y0 + 30, z - 1, MAT.HULL2);
      B(xa, h.y0 + 28, z - 3, xb, h.y0 + 32, z + bayLen + 3, MAT.HULL2);
      B(xa, h.y0 + 3, z + bayLen + 1, xb, h.y0 + 30, z + bayLen + 3, MAT.HULL2);
      B(side ? xb - 1 : xa, h.y0 + 3, z, side ? xb : xa + 1, h.y0 + 28, z + bayLen, MAT.DEEP);
      B(xa + 2, h.y0 + 3, z + 4, xb - 2, h.y0 + 3, z + bayLen - 4, MAT.CHASE);
      B(side ? xa : xb, h.y0 + 31, z, side ? xa : xb, h.y0 + 31, z + bayLen, MAT.LAMP_DIM);
      // abstract maintenance frame: arm reaching from the upper wall
      B(side ? xa - 2 : xb, h.y0 + 34, z + 12, side ? xa : xb + 2, h.y0 + 36, z + 22, MAT.GUN);
      B(side ? xa - 6 : xb + 2, h.y0 + 30, z + 14, side ? xa - 3 : xb + 5, h.y0 + 34, z + 20, MAT.TRIM);
      berths.push([X(side ? h.dx1 - 9 : h.dx0 + 9), h.y0 + 6, z + bayLen / 2]);
    }
  }
  // floor: guide light lanes converging to the far end + grid
  for (let z = h.z0; z < h.z1; z += 1) { if (z % 6 < 3) { B(cxm - 14, h.y0 - 1, z, cxm - 13, h.y0 - 1, z, MAT.CHASE); B(cxm + 13, h.y0 - 1, z, cxm + 14, h.y0 - 1, z, MAT.CHASE); } }
  for (let z = h.z0; z < h.z1; z += 12) B(h.dx0 + 18, h.y0 - 1, z, h.dx1 - 18, h.y0 - 1, z, MAT.DEEP);
  // overhead bridges spanning the bay
  for (const z of [h.z0 + 70, h.z0 + 170, h.z0 + 250]) {
    B(h.dx0, h.y1 - 22, z, h.dx1, h.y1 - 16, z + 7, MAT.HULL2);
    B(h.dx0, h.y1 - 24, z + 1, h.dx1, h.y1 - 23, z + 6, MAT.TRIM);
    B(h.dx0, h.y1 - 15, z + 2, h.dx1, h.y1 - 15, z + 5, MAT.LAMP);
    for (let x = h.dx0 + 6; x < h.dx1; x += 10) B(x, h.y1 - 16, z, x + 1, h.y1, z + 7, MAT.DEEP);
  }
  // inner (second) hatch: thick stepped frame narrowing the bay
  const hz = h.z0 + 142;
  for (let k = 0; k < 3; k++) {
    const in_ = 6 + k * 3;
    B(h.dx0, h.y0, hz + k * 4, h.dx0 + in_, h.y1, hz + k * 4 + 3, k === 1 ? MAT.DEEP : MAT.HULL);
    B(h.dx1 - in_, h.y0, hz + k * 4, h.dx1, h.y1, hz + k * 4 + 3, k === 1 ? MAT.DEEP : MAT.HULL);
    B(h.dx0, h.y1 - in_, hz + k * 4, h.dx1, h.y1, hz + k * 4 + 3, k === 1 ? MAT.DEEP : MAT.HULL);
  }
  B(h.dx0 + 12, h.y1 - 12, hz + 4, h.dx1 - 12, h.y1 - 12, hz + 6, MAT.GLOW);
  B(h.dx0 + 8, h.y0, hz + 4, h.dx0 + 9, h.y1 - 12, hz + 6, MAT.GLOW_DIM);
  B(h.dx1 - 9, h.y0, hz + 4, h.dx1 - 8, h.y1 - 12, hz + 6, MAT.GLOW_DIM);
  // mouth: open the outer wall at the forward end, stepped recessed frames
  C(h.dx1 - 2, h.y0 + 2, h.mouthZ0, outer + 4, h.y1 - 4, h.mouthZ1);
  for (let k = 0; k < 4; k++) {
    const d = k * 3; const xo = outer - k * 4;
    B(xo - 3, h.y0 - 4 + d, h.mouthZ0 - 6 + d, xo, h.y0 + 1 + d, h.mouthZ1 + 6 - d, k % 2 ? MAT.HULL3 : MAT.HULL2);
    B(xo - 3, h.y1 - 3 - d, h.mouthZ0 - 6 + d, xo, h.y1 + 2 - d, h.mouthZ1 + 6 - d, k % 2 ? MAT.HULL3 : MAT.HULL2);
    B(xo - 3, h.y0 - 4 + d, h.mouthZ0 - 6 + d, xo, h.y1 + 2 - d, h.mouthZ0 - 2 + d, k % 2 ? MAT.HULL3 : MAT.HULL2);
    B(xo - 3, h.y0 - 4 + d, h.mouthZ1 + 2 - d, xo, h.y1 + 2 - d, h.mouthZ1 + 6 - d, k % 2 ? MAT.HULL3 : MAT.HULL2);
  }
  // launch bay opposite the mouth: ribbed inner wall, gantry, deck markings
  for (let z = h.mouthZ0 - 4; z < h.z1; z += 14) {
    B(h.dx0, h.y0, z, h.dx0 + 3, h.y1, z + 3, MAT.HULL2);
    B(h.dx0 + 3, h.y0 + 8, z + 1, h.dx0 + 4, h.y1 - 8, z + 2, MAT.DEEP);
  }
  for (let z = h.mouthZ0 + 3; z < h.z1 - 4; z += 14) { B(h.dx0, h.y0 + 30, z, h.dx0, h.y0 + 32, z + 8, MAT.LAMP_DIM); B(h.dx0, h.y0 + 12, z + 2, h.dx0 + 1, h.y0 + 22, z + 6, MAT.DEEP2); }
  B(h.dx0 + 4, h.y1 - 12, h.mouthZ0 + 10, h.dx1 - 4, h.y1 - 8, h.mouthZ0 + 16, MAT.GUN);
  B(h.dx0 + 4, h.y1 - 13, h.mouthZ0 + 11, h.dx1 - 4, h.y1 - 13, h.mouthZ0 + 15, MAT.GLOW_DIM);
  B(Math.round((h.dx0 + h.dx1) / 2) - 3, h.y1 - 17, h.mouthZ0 + 9, Math.round((h.dx0 + h.dx1) / 2) + 3, h.y1 - 13, h.mouthZ0 + 17, MAT.HULL3);
  for (let x = h.dx0 + 10; x < h.dx1 - 10; x += 8) B(x, h.y0 - 1, h.mouthZ0 + 30, x + 4, h.y0 - 1, h.mouthZ0 + 33, MAT.WARN);
  // lip lights and landing deck extension at the mouth
  B(h.dx1 - 2, h.y0 - 2, h.mouthZ0 + 4, outer - 10, h.y0, h.mouthZ1 - 4, MAT.FLOOR);
  for (let z = h.mouthZ0 + 6; z < h.mouthZ1 - 4; z += 8) B(outer - 14, h.y0 + 1, z, outer - 12, h.y0 + 1, z + 3, MAT.GLOW);
  B(outer - 13, h.y1 - 6, h.mouthZ0, outer - 12, h.y1 - 5, h.mouthZ1, MAT.GLOW_DIM);
  h.berths = berths;
}

// ---------------------------------------------------------------------------
// Bridge: command hall ~130 wide x 130 deep x 60 high inside the crown.
// Stepped hub under a suspended display ring, terraced side tiers with console
// rows, thin hanging screens, ceiling arches, a wide window with forked mullions.
// ---------------------------------------------------------------------------
function buildBridgeInto(g, CX) {
  const x0 = CX - 65, x1 = CX + 64, y0 = 192, y1 = 252, z0 = 652, z1 = 782;
  const bx = (a, b, c, d, e, f, m) => g.box(a, b, c, d, e, f, m);
  bx(x0, y0, z0, x1, y1, z1, 0);
  // lining: dark bulkheads with ribs and panels, floor, coffered ceiling
  bx(x0 - 3, y0 - 3, z0 - 3, x0 - 1, y1 + 3, z1 + 3, MAT.IWALL);
  bx(x1 + 1, y0 - 3, z0 - 3, x1 + 3, y1 + 3, z1 + 3, MAT.IWALL);
  bx(x0, y0 - 3, z0 - 3, x1, y0 - 1, z1 + 3, MAT.FLOOR);
  bx(x0, y1 + 1, z0 - 3, x1, y1 + 3, z1 + 3, MAT.IWALL);
  bx(x0, y0, z0 - 3, x1, y1, z0 - 1, MAT.IWALL);
  for (let z = z0 + 4; z < z1; z += 13) { bx(x0, y0, z, x0, y1, z + 2, MAT.HULL2); bx(x1, y0, z, x1, y1, z + 2, MAT.HULL2); }
  for (let z = z0 + 8; z < z1 - 6; z += 13) for (const yy of [y0 + 26, y0 + 40]) { bx(x0, yy, z, x0, yy + 9, z + 7, MAT.IPANEL); bx(x1, yy, z, x1, yy + 9, z + 7, MAT.IPANEL); }
  for (let x = x0 + 6; x < x1; x += 16) bx(x, y1, z0, x + 1, y1, z1, MAT.DEEP2);
  // floor inlays radiating from the hub
  const hx = CX - 0.5, hz = z0 + 64;
  for (let a = 0; a < 16; a++) { const an = (a / 16) * Math.PI * 2; for (let r = 30; r < 62; r++) { const x = Math.round(hx + Math.cos(an) * r), z = Math.round(hz + Math.sin(an) * r); if (r % 4 < 2) bx(x, y0 - 1, z, x, y0 - 1, z, MAT.GLOW_DIM); } }
  // ---- front observation window with forked mullions
  const wy0 = y0 + 8, wy1 = y1 - 6;
  bx(x0 + 6, wy0, z1 - 2, x1 - 6, wy1, z1 + 26, 0);
  bx(x0 + 6, wy0 - 2, z1 - 2, x1 - 6, wy0 - 1, z1 + 4, MAT.HULL3);
  bx(x0 + 6, wy0 - 3, z1 - 6, x1 - 6, wy0 - 3, z1 - 3, MAT.GLOW_DIM);
  bx(x0 + 6, wy1 + 1, z1 - 2, x1 - 6, wy1 + 2, z1 + 4, MAT.HULL3);
  for (const dx of [-44, -15, 15, 44]) {
    const fy = wy0 + 22; // fork point
    bx(CX + dx - 2, wy0, z1 - 1, CX + dx + 1, fy, z1 + 3, MAT.HULL2);
    bx(CX + dx - 1, wy0, z1 + 3, CX + dx, fy, z1 + 6, MAT.TRIM);
    for (let y = fy; y <= wy1; y++) { const o = Math.round((y - fy) * 0.55); for (const s of [-1, 1]) bx(CX + dx + s * o - 1, y, z1 - 1, CX + dx + s * o, y, z1 + 3, MAT.HULL2); }
  }
  bx(x0 + 6, wy0 + 15, z1, x1 - 6, wy0 + 16, z1 + 2, MAT.HULL2);
  // ---- side tiers: two terraces per side, glowing edges, stairs, console rows
  const consoles = [];
  for (const side of [-1, 1]) {
    for (let t = 0; t < 2; t++) {
      const py = y0 + 5 + t * 8; const w = 40 - t * 16;
      const xa = side < 0 ? x0 : x1 - w, xb = side < 0 ? x0 + w : x1; const ex = side < 0 ? xb : xa;
      bx(xa, y0, z0 + 6, xb, py, z1 - 18, t ? MAT.IPANEL : MAT.DEEP);
      bx(xa, py, z0 + 6, xb, py, z1 - 18, MAT.FLOOR);
      bx(ex, py - 3, z0 + 6, ex, py, z1 - 18, MAT.HULL3);
      bx(ex, py - 1, z0 + 6, ex, py - 1, z1 - 18, MAT.GLOW_DIM);
      for (let z = z0 + 14; z < z1 - 26; z += 15) {
        const cx = side < 0 ? xb - 7 : xa + 3;
        bx(cx, py + 1, z, cx + 4, py + 4, z + 10, MAT.GUN);
        bx(side < 0 ? cx + 4 : cx, py + 5, z + 1, side < 0 ? cx + 4 : cx, py + 5, z + 9, MAT.TRIM);
        bx(side < 0 ? cx + 3 : cx + 1, py + 5, z + 1, side < 0 ? cx + 3 : cx + 1, py + 7, z + 9, (Math.round(z / 15) + t) % 3 === 0 ? MAT.SCREEN2 : MAT.SCREEN);
        bx(side < 0 ? cx : cx + 4, py + 5, z, side < 0 ? cx : cx + 4, py + 11, z + 10, MAT.GUN);
        bx(side < 0 ? cx + 1 : cx + 3, py + 7, z + 1, side < 0 ? cx + 1 : cx + 3, py + 10, z + 9, MAT.SCREEN);
        consoles.push([cx + 2, py + 7, z + 5]);
      }
    }
    for (let k = 0; k < 8; k++) { const xi = side < 0 ? x0 + 40 + k : x1 - 40 - k; bx(xi, y0, z1 - 34, xi, y0 + 5 - Math.floor(k * 0.7), z1 - 24, MAT.HULL3); }
    // thin hanging screens over the tiers (dark frame, glowing face toward the hall)
    for (let z = z0 + 18; z < z1 - 34; z += 30) {
      const hxp = side < 0 ? x0 + 30 : x1 - 31;
      bx(hxp, y1 - 21, z, hxp + 1, y1 - 11, z + 16, MAT.GUN);
      bx(side < 0 ? hxp + 1 : hxp, y1 - 20, z + 1, side < 0 ? hxp + 1 : hxp, y1 - 12, z + 15, MAT.SCREEN);
      bx(hxp, y1 - 10, z + 7, hxp + 1, y1, z + 8, MAT.DEEP);
      bx(hxp - 1, y1 - 22, z, hxp + 2, y1 - 22, z + 16, MAT.TRIM);
    }
  }
  // ---- central command hub: stepped octagonal base, column, suspended ring of displays
  for (let k = 0; k < 6; k++) { const r = 27 - k * 4; g.cyl('y', hx, hz, r, y0 + k * 2, y0 + k * 2 + 1, k % 2 ? MAT.IPANEL : MAT.HULL); g.cyl('y', hx, hz, r, y0 + k * 2 + 1, y0 + k * 2 + 1, k % 2 ? MAT.HULL2 : MAT.HULL3); }
  g.cyl('y', hx, hz, 24, y0 + 1, y0 + 1, MAT.GLOW_DIM); g.cyl('y', hx, hz, 23, y0 + 1, y0 + 1, MAT.IPANEL);
  g.cyl('y', hx, hz, 7, y0 + 12, y0 + 16, MAT.GUN); g.cyl('y', hx, hz, 8, y0 + 16, y0 + 17, MAT.TRIM); g.cyl('y', hx, hz, 5, y0 + 17, y0 + 17, MAT.GLOW);
  for (let a = 0; a < 12; a++) {
    const an = (a / 12) * Math.PI * 2; const px = hx + Math.cos(an) * 31, pz = hz + Math.sin(an) * 31;
    bx(px - 2, y1 - 20, pz - 2, px + 2, y1 - 19, pz + 2, MAT.GUN);
    bx(px - 1, y1 - 18, pz - 1, px + 1, y1 - 13, pz + 1, MAT.GUN);
    const ix = Math.round(px - Math.cos(an) * 1.6), iz = Math.round(pz - Math.sin(an) * 1.6);
    bx(ix, y1 - 17, iz, ix, y1 - 14, iz, a % 3 ? MAT.SCREEN : MAT.SCREEN2);
    bx(px, y1 - 13, pz, px, y1, pz, MAT.DEEP);
  }
  for (let a = 0; a < 48; a++) { const an = (a / 48) * Math.PI * 2; bx(hx + Math.cos(an) * 34, y1 - 20, hz + Math.sin(an) * 34, hx + Math.cos(an) * 34, y1 - 20, hz + Math.sin(an) * 34, MAT.HULL2); }
  // ---- ceiling arches (stepped) and longitudinal girders with lamps
  for (let z = z0 + 10; z < z1; z += 26) {
    bx(x0, y1 - 5, z, x1, y1, z + 5, MAT.HULL2);
    bx(x0, y1 - 7, z + 1, x1, y1 - 6, z + 4, MAT.DEEP);
    bx(x0 + 30, y1 - 8, z + 2, x1 - 30, y1 - 8, z + 3, MAT.LAMP_DIM);
    for (const s of [-1, 1]) { const xb = s < 0 ? x0 : x1 - 6; bx(xb, y0 + 13, z, xb + 6, y1, z + 5, MAT.HULL2); bx(s < 0 ? xb + 6 : xb, y0 + 24, z + 1, s < 0 ? xb + 6 : xb, y1 - 8, z + 4, MAT.GLOW_DIM); for (let k = 0; k < 3; k++) bx(s < 0 ? xb + 6 + k : xb - k, y1 - 6 - k * 3, z, s < 0 ? xb + 6 + k : xb - k, y1 - 6, z + 5, MAT.HULL2); }
  }
  for (const gx of [CX - 34, CX + 33]) bx(gx - 1, y1 - 4, z0, gx + 1, y1 - 1, z1, MAT.DEEP);
  // ---- back wall: stepped doorway with status panel
  for (let k = 0; k < 3; k++) bx(CX - 18 + k * 3, y0, z0 + k * 2, CX + 17 - k * 3, y0 + 28 - k * 3, z0 + k * 2 + 1, k % 2 ? MAT.DEEP : MAT.HULL);
  bx(CX - 9, y0, z0, CX + 8, y0 + 19, z0 + 6, MAT.DEEP2);
  bx(CX - 12, y0 + 30, z0, CX + 11, y0 + 38, z0, MAT.SCREEN2);
  // ---- front console arc facing the window
  for (let a = -5; a <= 5; a++) {
    const px = CX + a * 9, pz = z1 - 14 - Math.abs(a) * 1.3;
    bx(px - 3, y0, pz, px + 3, y0 + 4, pz + 4, MAT.GUN);
    bx(px - 3, y0 + 5, pz, px + 3, y0 + 5, pz + 4, a % 2 ? MAT.SCREEN2 : MAT.SCREEN);
    bx(px - 3, y0 + 5, pz + 4, px + 3, y0 + 8, pz + 4, MAT.GUN);
  }
  return { min: [x0 - 1, y0 - 1, z0 - 1], max: [x1 + 1, y1 + 1, z1 + 26], hub: [CX, y0 + 30, hz], window: [CX, (wy0 + wy1) / 2, z1 + 6], consoles };
}
