// 启动：载入字库与示例，挂载界面，提供逐帧导出接口
import { U, comp, dirty, select1, toast } from './ui/core.js';
import * as model from './core/model.js';
import { G } from './core/anim.js';
import * as app from './ui/app.js';
import * as act from './ui/actions.js';
import * as vp from './ui/viewport.js';
import * as tl from './ui/timeline.js';
import { loadFont, pendingFonts } from './geo/font.js';
import { mixComp } from './audio/synth.js';
import { simOf } from './sim/particles.js';
import { buildDemo, DEMO_FONTS } from './demo.js';

const $ = id => document.getElementById(id), raf = () => new Promise(r => { let d = 0; const f = () => { if (!d) { d = 1; r(); } }; requestAnimationFrame(f); setTimeout(f, 120); }), tick = () => new Promise(r => setTimeout(r));
const say = async (p, s) => { $('bar').style.width = p * 100 + '%'; $('loadmsg').textContent = s; await raf(); };

function openDemo(quiet) { act.stop(); buildDemo(); model.hydrate(); model.resetHistory(); act.afterLoad(); U.touched = false; U.demo = true; if (!quiet) toast('已打开示例「锻字」'); }
U.openDemo = openDemo;
async function warm() { // 预热：粒子模拟分段推进，声音混音
  const c = model.byId(G.project.main), ps = G.project.comps.flatMap(x => x.layers.filter(l => l.type === 'particle')); let n = 0; const tot = ps.length * c.dur || 1; for (const l of ps) for (let t = 1; t <= l._c.dur; t += 1) { simOf(l, Math.min(t, l._c.dur - .001)); await say(.45 + .4 * ++n / tot, '计算火星'); } await say(.9, '合成声音'); mixComp(c);
}
const ready = (async () => {
  U.loading = true; try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('这个浏览器不支持 WebGL2，无法渲染合成画面');
    await say(.05, '载入字库'); let k = 0; await Promise.all(DEMO_FONTS.map(f => loadFont(f).then(() => say(.05 + .35 * ++k / DEMO_FONTS.length, '载入字库')))); await document.fonts.load('500 12px Cond').catch(() => { }); await document.fonts.load('12px Mono').catch(() => { });
    model.newProject(); buildDemo(); model.hydrate(); model.resetHistory(); app.mount(document.body); act.afterLoad(); U.demo = true; await warm(); await say(1, '完成'); U.loading = false; app.flush(true); $('load').classList.add('out'); setTimeout(() => $('load').remove(), 500);
  } catch (e) { console.error(e); $('loadmsg').textContent = '启动失败：' + e.message; throw e; }
})();

// ---------- 逐帧导出 ----------
let saved = null; const settle = async () => { for (let i = 0; i < 20 && pendingFonts().length; i++) await Promise.all(pendingFonts()).catch(() => { }); };
async function paint() { dirty('time', 'view', 'ov'); app.flush(true); await settle(); if (Object.keys(U.dirty).length) app.flush(true); const gl = vp.renderer().g.gl; gl.finish(); await raf(); await raf(); }
window.videoExport = {
  runs: ['demo'],
  async begin(id, { fps = 60 } = {}) {
    if (id !== 'demo') throw new Error('没有名为 ' + id + ' 的片段'); await ready; act.stop(); if (!saved) saved = { json: U.demo ? null : JSON.stringify(G.project), t: U.t, comp: U.comp, loop: 0 };
    if (!U.demo) openDemo(true); U.export = true; document.querySelector('.load')?.remove(); document.querySelector('.toast')?.remove(); document.querySelector('.scrim')?.remove(); U.comp = G.project.main; U.crumbs = []; U.graphPath = []; U.linkSel = null; select1([]); U.tool = 'select'; vp.V0.mode = 'camera'; vp.V0.res = 1; vp.V0.fit(); app.rescale(); tl.fitTime(); U.t = 0; this.fps = fps; dirty('doc', 'sel', 'tool', 'tl', 'aux'); await document.fonts.ready; await paint(); dirty('doc'); await paint();
    return { frames: Math.round(comp().dur * fps) };
  },
  async frame(i) { if (!U.export) throw new Error('请先调用 begin'); U.t = Math.min(i / this.fps, comp().dur - 1e-4); await paint(); return true; },
  end() { if (!U.export) return; U.export = false; const s = saved; saved = null; if (s?.json) { model.load(s.json); act.afterLoad(); U.demo = false; } else if (s) { U.t = s.t; if (model.byId(s.comp)) U.comp = s.comp; } dirty('doc', 'sel', 'time', 'view', 'tl', 'aux', 'tool'); },
};
window.forge = { U, model, G, act, app, vp, ready }; void tick;
