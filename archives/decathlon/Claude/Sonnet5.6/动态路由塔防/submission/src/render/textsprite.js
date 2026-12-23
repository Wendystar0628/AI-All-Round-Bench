// Canvas-drawn text for in-world labels (signs, zone names, popups).
import * as THREE from 'three';

export const FONT_UI = '"HarmonyOS Sans SC","MiSans","Noto Sans SC","Microsoft YaHei",sans-serif';
export const FONT_NUM = '"Orbitron","Bahnschrift","HarmonyOS Sans SC",sans-serif';
export const FONT_MONO = '"JetBrains Mono","Cascadia Mono",Consolas,monospace';

export function textTexture(text, { size = 56, color = '#dff4ff', bg = null, border = null, pad = 18, font = FONT_UI, weight = 600, glow = null, sub = null, subColor = '#8fb8d8' } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `${weight} ${size}px ${font}`;
  let w = g.measureText(text).width;
  const subSize = Math.round(size * 0.55);
  if (sub) { g.font = `500 ${subSize}px ${FONT_MONO}`; w = Math.max(w, g.measureText(sub).width); }
  const W = Math.ceil(w + pad * 2 + 8);
  const H = Math.ceil(size * 1.35 + pad + (sub ? subSize * 1.3 : 0));
  c.width = W; c.height = H;
  if (bg) {
    g.fillStyle = bg;
    roundRect(g, 2, 2, W - 4, H - 4, 10); g.fill();
  }
  if (border) {
    g.strokeStyle = border; g.lineWidth = 3;
    roundRect(g, 2, 2, W - 4, H - 4, 10); g.stroke();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${weight} ${size}px ${font}`;
  if (glow) { g.shadowColor = glow; g.shadowBlur = 14; }
  g.fillStyle = color;
  g.fillText(text, W / 2, pad / 2 + size * 0.7);
  g.shadowBlur = 0;
  if (sub) {
    g.font = `500 ${subSize}px ${FONT_MONO}`;
    g.fillStyle = subColor;
    g.fillText(sub, W / 2, pad / 2 + size * 1.35 + subSize * 0.55);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData = { w: W, h: H };
  return t;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Camera-facing label. `height` is in world units. */
export function labelSprite(text, height, opts = {}) {
  const tex = textTexture(text, opts);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: opts.depthTest ?? true, toneMapped: false });
  const s = new THREE.Sprite(mat);
  s.scale.set((height * tex.userData.w) / tex.userData.h, height, 1);
  return s;
}

/** Flat label lying on the ground plane. */
export function floorLabel(text, height, opts = {}) {
  const tex = textTexture(text, opts);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, opacity: opts.opacity ?? 0.85 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry((height * tex.userData.w) / tex.userData.h, height), mat);
  m.rotation.x = -Math.PI / 2;
  return m;
}
