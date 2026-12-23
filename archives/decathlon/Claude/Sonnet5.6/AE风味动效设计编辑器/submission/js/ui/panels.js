// 左侧项目面板：合成、添加图层、效果、空间场
import { store } from '../core/store.js';
import { h, clear, icon, menu, modal, numberField, select, toast } from './dom.js';
import * as A from './actions.js';
import { EFFECTS, LAYER_TYPES } from '../core/project.js';
import { INSTRUMENTS } from '../audio/synth.js';

export class ProjectPanel {
  constructor(app) {
    this.app = app;
    this.body = h('div', { class: 'proj-body' });
    this.el = h('nav', { class: 'project', 'aria-label': '项目' }, h('div', { class: 'panel-head' }, '项目'), this.body);
    this.sig = '';
  }
  refresh(force) {
    const p = store.project;
    const sig = `${p.name}|${store.compId}|${p.compOrder.map((id) => `${id}:${p.comps[id].name}:${p.comps[id].layers.length}:${p.comps[id].duration}`).join()}`;
    if (!force && sig === this.sig) return;
    this.sig = sig;
    clear(this.body);
    const comps = h('ul', { class: 'comp-list' }, p.compOrder.map((id) => {
      const c = p.comps[id];
      const li = h('li', { class: `comp-item${id === store.compId ? ' on' : ''}`, draggable: 'true', title: '单击打开 · 右键更多 · 拖到画布或时间轴即引用为预合成图层' },
        h('button', { type: 'button', class: 'comp-open', onclick: () => store.openComp(id) },
          icon('layers', 13), h('span', { class: 'cname' }, c.name), h('span', { class: 'cmeta' }, `${c.duration}s · ${c.layers.length}层`)));
      li.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/comp', id); e.dataTransfer.effectAllowed = 'copy'; });
      li.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        menu(e.clientX, e.clientY, [
          { label: '打开', action: () => store.openComp(id) },
          { label: '作为图层引用到当前合成', disabled: id === store.compId, action: () => { A.addPrecompLayer(id); this.app.refresh(); } },
          { label: '合成设置…', action: () => this.app.compDialog(id) },
          { label: '复制合成', action: () => this.duplicateComp(id) },
          '-',
          { label: '删除合成', action: () => { A.deleteComp(id); this.app.refresh(); } },
        ]);
      });
      return li;
    }));
    const tile = (ic, label, fn) => h('button', { class: 'tile', type: 'button', onclick: (e) => { fn(e); this.app.refresh(); } }, icon(ic, 16), h('span', null, label));
    const sub = (items) => (e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.right + 4, r.top, items); };
    const act = (fn) => () => { fn(); this.app.refresh(); };
    this.body.append(
      h('div', { class: 'proj-sec' }, h('span', null, '合成'), h('button', { class: 'icon-btn sm', type: 'button', title: '新建合成（Ctrl+N）', 'aria-label': '新建合成', onclick: () => this.app.compDialog(null) }, icon('plus', 12))),
      comps,
      h('div', { class: 'proj-sec' }, h('span', null, '添加图层')),
      h('div', { class: 'tiles' },
        tile('rect', '形状', sub([['rect', '矩形'], ['ellipse', '椭圆'], ['polygon', '多边形'], ['star', '星形']].map(([k, label]) => ({ label, action: act(() => A.addShape(k)) })))),
        tile('text', '文字', () => { const l = A.addText('文字'); this.app.focusText(l.id); }),
        tile('layers', '纯色', () => A.addLayer('solid')),
        tile('anchor', '空对象', () => A.addLayer('null')),
        tile('fx', '调整层', () => A.addLayer('adjustment')),
        tile('camera', '摄像机', () => A.addCamera()),
        tile('dots', '灯光', sub([{ label: '平行光（投射阴影）', action: act(() => A.addLight('directional')) }, { label: '点光', action: act(() => A.addLight('point')) }])),
        tile('cube', '三维几何', sub([
          { label: '由所选图层挤出', disabled: !['shape', 'text', 'solid'].includes(store.primary?.type), action: act(() => A.addGeo()) },
          '-',
          ...[['box', '立方体'], ['rounded', '圆角块'], ['sphere', '球体'], ['cylinder', '圆柱'], ['torus', '圆环'], ['plane', '平面']].map(([k, label]) => ({ label, action: act(() => A.addGeo(k)) })),
        ])),
        tile('star', '粒子', () => A.addParticles()),
        tile('blur', '空间场', sub([['falloff', '距离衰减场'], ['noise', '噪声场'], ['vortex', '旋涡场']].map(([k, label]) => ({ label, action: act(() => A.addField(k)) })))),
        tile('speaker', '音色', sub(Object.entries(INSTRUMENTS).map(([k, v]) => ({ label: v.name, action: act(() => A.addAudio(k)) })))),
      ),
      h('div', { class: 'proj-sec' }, h('span', null, '效果（应用到所选图层）')),
      h('div', { class: 'fx-list' }, Object.entries(EFFECTS).map(([k, d]) => h('button', { class: 'fx-item', type: 'button', title: `应用「${d.name}」`, onclick: () => { A.addEffect(k); this.app.refresh(); } }, d.name))),
    );
  }
  duplicateComp(id) {
    store.commit('复制合成', (p) => {
      const src = p.comps[id];
      const c = JSON.parse(JSON.stringify(src));
      p.nextId = (p.nextId || 1) + 1;
      c.id = `C${p.nextId}`;
      c.name = `${src.name} 副本`;
      p.comps[c.id] = c;
      p.compOrder.push(c.id);
    });
    this.app.refresh();
  }
}

export function compDialog(app, id) {
  const comp = id ? store.project.comps[id] : null;
  const cur = store.comp;
  const f = {
    name: h('input', { class: 'text-input', value: comp ? comp.name : `合成 ${store.project.compOrder.length + 1}` }),
    width: h('input', { class: 'text-input', type: 'number', value: comp?.width || cur.width, min: 16, max: 4096 }),
    height: h('input', { class: 'text-input', type: 'number', value: comp?.height || cur.height, min: 16, max: 4096 }),
    fps: h('input', { class: 'text-input', type: 'number', value: comp?.fps || cur.fps, min: 1, max: 120 }),
    duration: h('input', { class: 'text-input', type: 'number', value: comp?.duration || 10, min: 0.1, max: 600, step: 0.5 }),
  };
  const row = (label, el) => h('label', { class: 'row' }, h('span', { class: 'rlabel' }, label), h('span', { class: 'rctl' }, el));
  modal(comp ? '合成设置' : '新建合成', h('div', null, row('名称', f.name), row('宽度（像素）', f.width), row('高度（像素）', f.height), row('帧率', f.fps), row('时长（秒）', f.duration)), [
    { label: '取消' },
    {
      label: '确定', primary: true,
      action: () => {
        const num = (el, lo, hi, d) => { const v = Number(el.value); return isFinite(v) && v >= lo ? Math.min(hi, v) : d; };
        const opts = { name: f.name.value.trim() || '合成', width: Math.round(num(f.width, 16, 4096, 1920)), height: Math.round(num(f.height, 16, 4096, 1080)), fps: num(f.fps, 1, 120, 30), duration: num(f.duration, 0.1, 600, 10) };
        if (comp) store.commit('合成设置', () => { const c = store.project.comps[id]; Object.assign(c, opts); c.workStart = Math.min(c.workStart, c.duration); c.workEnd = c.workEnd > c.duration || c.workEnd === comp.duration ? c.duration : c.workEnd; if (c.workStart >= c.workEnd) c.workStart = 0; });
        else A.createComp(opts);
        app.refresh();
      },
    },
  ]);
}
export { numberField, select, toast, LAYER_TYPES };
