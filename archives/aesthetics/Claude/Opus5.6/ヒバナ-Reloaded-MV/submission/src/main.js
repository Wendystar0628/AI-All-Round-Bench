// 播放页与导出接口
import * as THREE from '../lib/three/three.module.min.js';
import { Gfx } from './core/gfx.js';
import './core/stage3d.js';
import { bindRenderer, loadFonts, loadGlyphs } from './core/assets.js';
import { DUR, clamp } from './core/time.js';
import { Film } from './film.js';
import { Player, wavBlob } from './audio.js';
import { segments } from './timeline.js';
import { precompile } from './precompile.js';

const $ = s => document.querySelector(s), canvas = $('#film');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(1); renderer.setSize(1920, 1080, false); renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.localClippingEnabled = true; renderer.debug.checkShaderErrors = false;
bindRenderer(renderer);
const g = new Gfx(renderer), film = new Film(segments), snd = new Player();
g.film = film;
const core = Promise.all([loadFonts(), loadGlyphs()]);
let mode = 'page', last = -1, waiting = false;

function draw(t) { film.render(g, t); last = t; }
// ---- 播放页 ----
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const bar = $('#bar'), track = $('#track'), start = $('#start'); let hideT = 0, drag = false, started = false;
// 播放钮：与片头同一只光阑的线框，叶片随加载进度张开，全开即可播放
const setIris = (() => {
  const G = $('#irisIcon'), ns = 'http://www.w3.org/2000/svg', add = (n, a) => { const e = document.createElementNS(ns, n); for (const k in a) e.setAttribute(k, a[k]); G.append(e); return e; }, pt = (r, a) => `${(120 + Math.cos(a) * r).toFixed(2)} ${(120 + Math.sin(a) * r).toFixed(2)}`, N = 9;
  add('circle', { cx: 120, cy: 120, r: 112 }); add('circle', { cx: 120, cy: 120, r: 100, class: 't' }); for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; add('path', { d: `M${pt(i % 6 ? 107 : 103, a)}L${pt(112, a)}` }); }
  const blades = [...Array(N)].map(() => add('path', { class: 'b' }));
  return k => { const r = 5 + 45 * k, turn = 1.9 - .95 * k, spin = -.9 * (1 - k); blades.forEach((e, i) => { const a = i / N * Math.PI * 2 + spin; e.setAttribute('d', `M${pt(100, a)}C${pt(88, a + turn * .42)} ${pt(r + 34 * (1 - .35 * k), a + turn * .78)} ${pt(r, a + turn + .35)}`); }); };
})();
setIris(0);
for (const s of window.HIBANA_AUDIO?.sections || []) { if (s.start <= 0) continue; const i = document.createElement('i'); i.style.left = s.start / DUR * 100 + '%'; track.querySelector('.marks').append(i); }
function ui(t) { $('#now').value = fmt(t); track.querySelector('.fill').style.transform = `scaleX(${t / DUR})`; track.querySelector('.head').style.left = t / DUR * 100 + '%'; track.setAttribute('aria-valuenow', t.toFixed(2)); }
function wake() { bar.classList.add('on'); document.body.classList.remove('idle'); clearTimeout(hideT); hideT = setTimeout(sleep, 2200); }
function sleep() { if (drag || bar.matches(':hover') && !document.body.classList.contains('playing')) return; bar.classList.remove('on'); if (snd.playing) document.body.classList.add('idle'); }
let ready = false, wantPlay = false;
async function play() { if (!ready) { wantPlay = true; start.classList.remove('off'); start.classList.add('wait'); return; } started = true; start.classList.add('off'); await snd.play(); document.body.classList.add('playing'); }
function pause() { snd.pause(); document.body.classList.remove('playing', 'idle'); wake(); }
const toggle = () => snd.playing ? pause() : play();
function seek(t) { t = clamp(t, 0, DUR); snd.seek(t); started = true; start.classList.add('off'); if (!drag) film.prefetch(t, 6, 12); last = -1; ui(t); }
start.onclick = play; $('#pp').onclick = toggle; canvas.onclick = () => started && toggle();
$('#mute').onclick = () => { const m = document.body.classList.toggle('muted'); snd.setVolume(m ? 0 : 1); };
$('#full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
addEventListener('mousemove', wake); document.documentElement.addEventListener('mouseleave', () => { if (!drag) { clearTimeout(hideT); bar.classList.remove('on'); } });
const at = e => { const r = track.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width) * DUR; }, tip = track.querySelector('.tip');
track.addEventListener('pointerdown', e => { drag = true; track.classList.add('drag'); track.setPointerCapture(e.pointerId); seek(at(e)); });
track.addEventListener('pointermove', e => { const t = at(e); tip.style.left = t / DUR * 100 + '%'; tip.textContent = fmt(t); if (drag) seek(t); });
for (const n of ['pointerup', 'pointercancel']) track.addEventListener(n, () => { drag = false; track.classList.remove('drag'); film.prefetch(snd.time(), 6, 12); wake(); });
addEventListener('keydown', e => { if (mode !== 'page') return; const t = snd.time(); if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.code === 'ArrowRight') { seek(t + (e.shiftKey ? 1.2 : 5)); wake(); } else if (e.code === 'ArrowLeft') { seek(t - (e.shiftKey ? 1.2 : 5)); wake(); } else if (e.code === 'Home') seek(0); else if (e.code === 'KeyF') $('#full').click(); else if (e.code === 'KeyM') $('#mute').click(); });

let drawn = 0;
function tick(now) {
  requestAnimationFrame(tick); if (mode !== 'page' || !coreReady) return;
  if (snd.playing && now - drawn < 9.4) return; drawn = now; // 高刷新率屏幕隔帧绘制（120 Hz→60、144→72、160→80），把显卡余量留给画面
  let t = snd.time();
  if (!film.ready(t)) { // 画面素材未到位：声画一起停住等它
    film.ensure(t); if (snd.playing && !waiting) { waiting = true; snd.pos = t; snd._stop(); snd.playing = false; } return;
  }
  if (waiting) { waiting = false; snd.play(); return; }
  if (snd.playing && t >= DUR - .001) { pause(); snd.pos = DUR; }
  if (t !== last) { draw(t); ui(t); }
  if (!drag) film.prefetch(t, 10, 2);
}
let coreReady = false;
(async () => {
  const bar_ = start.querySelector('.load i'), pct = start.querySelector('.load b'), P = { sh: 0, au: 0, wm: 0 }, prog = o => { Object.assign(P, o); const k = .35 * P.sh + .05 * P.au + .6 * P.wm; bar_.style.transform = `scaleX(${k})`; pct.textContent = Math.floor(k * 100) + '%'; setIris(k * .55); };
  const compiled = precompile(renderer.getContext(), 'assets/shaders.bin', k => prog({ sh: k })), sound = snd.load().then(() => prog({ au: 1 }));
  await core; coreReady = true; const pre = await compiled;
  // 预热：每个镜头先在离屏层画几帧，建好三维场景与静态画布，播放和拖动时就不会顿
  const n = film.shots.length; requestAnimationFrame(tick);
  for (let i = 0; i < n; i++) {
    while (mode !== 'page') await new Promise(r => setTimeout(r, 120)); const s = film.shots[i]; film.prefetch(s.t0, 9, 12); await Promise.all([film.ensure(s.t0), pre.until(i)]);
    for (const k of [.02, .5, .96]) { try { g.warm(s, s.t0 + (s.t1 - s.t0) * k); } catch (e) { console.error(s.id, e); } }
    prog({ wm: (i + 1) / n }); await new Promise(r => setTimeout(r));
  }
  await sound; await pre.done; await film.ensure(snd.time()); film.prefetch(snd.time(), 12, 24); await Promise.all(film.shots.filter(s => s.t0 < 12).map(s => film.ensure(s.t0)));
  ready = true; last = -1; start.classList.remove('wait'); start.classList.add('ready'); const o0 = performance.now(), open = () => { const u = Math.min(1, (performance.now() - o0) / 420); setIris(.55 + .45 * (1 - Math.pow(1 - u, 4))); if (u < 1) requestAnimationFrame(open); }; open(); if (wantPlay) setTimeout(play, 260);
})();
g.warm = function (s, t) { const rt = this.warmRT ||= this._rt(); this.film = film; this.begin(t, rt); film.draw(this, s.id, t); this.end(); };

// ---- 视频导出接口 ----
const presented = () => new Promise(r => { let d = 0; const f = () => { if (!d) { d = 1; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });
window.videoExport = {
  runs: ['film'], _fps: 60,
  async begin(run = 'film', { fps = 60 } = {}) { if (snd.playing) pause(); mode = 'export'; document.body.classList.add('exporting'); this._fps = fps; await core; await film.ensure(0); draw(0); await presented(); return { frames: Math.ceil(DUR * fps) }; },
  async frame(i) { const t = Math.min(DUR, i / this._fps); await film.ensure(t); draw(t); renderer.getContext().finish(); await presented(); for (let k = 1; k <= 2; k++) film.prefetch(t, 5, 4); },
  audio: () => wavBlob(),
  end() { mode = 'page'; document.body.classList.remove('exporting'); last = -1; },
};
window.HB = { g, film, draw, renderer, core, snd }; // 供检查脚本取帧
