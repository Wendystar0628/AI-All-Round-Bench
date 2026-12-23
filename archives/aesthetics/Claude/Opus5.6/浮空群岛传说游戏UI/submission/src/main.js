// 入口：场景登记、输入、界面目录、演示录像与逐帧导出接口
import { App } from './core/app.js';
import { newSave } from './data/save.js';
import { TitleScene } from './scenes/title.js';
import { StoryScene } from './scenes/story.js';
import { QuestScene } from './scenes/quest.js';
import { PartyScene } from './scenes/party.js';
import { BattleScene } from './scenes/battle.js';
import { ResultScene } from './scenes/result.js';
import { Tour, TOUR_SECONDS } from './tour.js';

const boot = document.getElementById('boot');
let app, resolveReady; const ready = new Promise(r => { resolveReady = r; });

// ---------- 逐帧导出 ----------
const X = { fps: 60, n: 0, on: false }; let own = null; // own：放录像前玩家自己的设置
const restart = () => { new Tour(app); X.n = 0; };
const painted = () => new Promise(r => { let k = false; const f = () => { if (!k) { k = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });
window.videoExport = {
  runs: ['tour'],
  async begin(name = 'tour', { fps = 60 } = {}) { if (name !== 'tour') throw new Error('未知的录像：' + name); await ready; stopTour(); if (!X.on) own = app.settings; app.mode = 'export'; X.on = true; X.fps = fps; fit(); restart(); app.draw(); return { frames: Math.round(TOUR_SECONDS * fps) }; },
  async frame(i) { const n = Math.round(i / X.fps * 60); if (n < X.n) restart(); if (n > X.n) { app.tick(n - X.n); X.n = n; } fit(); app.draw(); app.r.gl.finish(); await painted(); },
  end() { if (!X.on) return; X.on = false; home(); app.mode = 'live'; },
};

const fit = () => { if (app) app.size(innerWidth, innerHeight, devicePixelRatio || 1); };
// 回到可操作的标题画面
function home() { app.tour = null; const s = own || app.settings; own = null; app.hardReset(); app.settings = s; app.save = newSave(); app.show('title'); }

try {
  app = new App(document.getElementById('stage'), document.getElementById('view'));
  app.reg('title', new TitleScene()); app.reg('story', new StoryScene()); app.reg('quest', new QuestScene()); app.reg('party', new PartyScene()); app.reg('battle', new BattleScene()); app.reg('result', new ResultScene());
  fit(); await app.r.bake(); app.save = newSave(); app.show('title');
} catch (e) { boot.dataset.err = '1'; boot.querySelector('p').textContent = '这台设备暂时无法起航：' + e.message; throw e; }

// ---------- 界面目录 ----------
const jump = (name, data) => { const was = app.tour; stopTour(); if (was) app.save = newSave(); app.trans = null; app.go(name, { data, dur: .42, hold: .02 }); };
const at = (n, f) => () => !app.tour && app.scene.name === n && (!f || f(app.scene));
app.dirItems = [
  { n: '标题', en: 'TITLE', on: at('title'), run: () => jump('title') },
  { n: '剧情', en: 'STORY', on: at('story'), run: () => jump('story') },
  { n: '任务', en: 'QUEST', on: at('quest'), run: () => jump('quest', { tier: 2, sel: 2 }) },
  { n: '编队', en: 'PARTY', on: at('party', s => s.mode !== 'detail'), run: () => jump('party') },
  { n: '养成', en: 'GROWTH', on: at('party', s => s.mode === 'detail'), run: () => jump('party', { detail: app.save.party[0] }) },
  { n: '战斗', en: 'BATTLE', on: at('battle', s => !s.cine), run: () => jump('battle') },
  { n: '奥义', en: 'ARTS', on: at('battle', s => !!s.cine), run: () => jump('battle', { at: 'ougi' }) },
  { n: '结算', en: 'RESULT', on: at('result'), run: () => jump('result') },
  { n: '录像', en: 'TOUR', on: () => !!app.tour, run: () => { if (app.tour) return stopTour(); own = app.settings; new Tour(app).onEnd = home; } },
];

// ---------- 输入 ----------
function stopTour() { if (!app.tour || X.on) return; app.tour = null; app.press = null; app.ptr.down = false; if (own) { app.settings = own; own = null; } }
const pos = e => { const r = app.canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 1920, (e.clientY - r.top) / r.height * 1080]; };
const live = () => app.mode === 'live'; let lastMove = null;
addEventListener('pointermove', e => { if (!live()) return; const p = pos(e); if (app.tour) { if (!lastMove) lastMove = p; if (Math.hypot(p[0] - lastMove[0], p[1] - lastMove[1]) < 60) return; stopTour(); } lastMove = null; app.pointer(...p); });
addEventListener('pointerdown', e => { if (!live() || e.button > 0) return; stopTour(); app.pointer(...pos(e)); app.down(); });
addEventListener('pointerup', e => { if (!live() || e.button > 0) return; app.pointer(...pos(e)); app.up(); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { app.press = null; app.ptr.down = false; });
const OURS = new Set(['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Backspace', 'Enter', 'Escape']);
addEventListener('keydown', e => { if (!live() || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key) || e.key === 'Shift') return; if (OURS.has(e.key)) e.preventDefault(); if (e.repeat && !e.key.startsWith('Arrow')) return; if (app.tour) stopTour(); app.key(e.key); });
addEventListener('resize', fit);

boot.remove(); window.__app = app; app.live(); resolveReady(); window.__ready = true;
