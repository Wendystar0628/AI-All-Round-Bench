// 素材加载：插画 PNG（素材/人物、素材/道具）→ GPU 纹理；按镜头预取，显存做 LRU 上限。
import * as THREE from '../../lib/three/three.module.min.js';
const enc = p => p.split('/').map(encodeURIComponent).join('/');
export const artURL = id => enc(id[0] === 'P' ? `素材/道具/${id}.png` : `素材/人物/${id}.png`);
const MAX = 64;                       // 同时驻留显存的插画张数上限
const map = new Map();                // id -> {tex,w,h,ready,p,used}
let renderer = null, tick = 0;
export const bindRenderer = r => { renderer = r; };

export function loadArt(id) {
  let a = map.get(id);
  if (a) { a.used = ++tick; return a; }
  a = { id, tex: null, w: 1, h: 1, ready: false, used: ++tick, p: null };
  map.set(id, a);
  a.p = (async () => {
    const r = await fetch(artURL(id)); if (!r.ok) throw new Error('missing art ' + id);
    const bm = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bm);
    t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    t.needsUpdate = true; a.w = bm.width; a.h = bm.height; a.tex = t;
    renderer.initTexture(t); bm.close?.();
    a.ready = true; evict();
    return a;
  })();
  a.p.catch(e => { console.error(e); map.delete(id); });
  return a;
}
function evict() {
  if (map.size <= MAX) return;
  const list = [...map.values()].filter(a => a.ready && !a.pin).sort((x, y) => x.used - y.used);
  while (map.size > MAX && list.length) { const a = list.shift(); a.tex.dispose(); map.delete(a.id); }
}
export const ensureArt = ids => Promise.all(ids.map(id => loadArt(id).p));
export const artReady = ids => ids.every(id => map.get(id)?.ready);
export const getArt = id => { const a = loadArt(id); a.used = ++tick; return a; };

// ---- 字体 ----
export async function loadFonts() {
  const F = [['HB Serif', '900'], ['HB Serif', '600'], ['HB Serif', '400'], ['HB Serif', '200'], ['HB Mono', '400'], ['HB Mono', '700']];
  await Promise.all(F.map(async ([f, w]) => {
    const file = `assets/fonts/${f === 'HB Mono' ? 'hb-mono' : 'hb-serif'}-${w}.woff2`;
    const ff = new FontFace(f, `url(${file}) format('woff2')`, { weight: w }); await ff.load(); document.fonts.add(ff);
  }));
}
// ---- 字形轮廓（三维挤出字） ----
let glyphs = null;
export async function loadGlyphs() { glyphs = await (await fetch('assets/glyphs.json')).json(); return glyphs; }
export const glyphData = () => glyphs;

// ---- 响度（素材 audio.js） ----
export function loud(t) {
  const L = window.HIBANA_AUDIO?.loudness; if (!L) return 0;
  const A = Array.isArray(L) ? L : L.values || L.rms || []; const x = t / 0.05, i = Math.max(0, Math.min(A.length - 2, Math.floor(x))), f = x - i;
  const g = v => Math.max(0, Math.min(1, ((typeof v === 'number' ? v : -60) + 36) / 30));
  return g(A[i]) * (1 - f) + g(A[i + 1]) * f;
}
