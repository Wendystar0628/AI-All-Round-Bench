// Plays one scripted demonstration on the live game: fixed-step simulation,
// key events, a visible virtual cursor driving the real controller, camera
// moves and captions. Everything is a function of demo time, so the same code
// serves real-time playback and frame-by-frame video export.
import * as THREE from 'three';
import { STEP } from '../sim/game.js';
import { TOWERS, ITEMS } from '../sim/data.js';
import { Session } from '../session.js';
import { tileWorld } from '../render/terrain.js';
import { h, setText, toggle } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { portraitKey } from '../ui/portraits.js';
import { DEMOS, DEMO_IDS, kit } from './scripts.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (u) => u * u * u * (u * (u * 6 - 15) + 10);
const lerp = (a, b, u) => a + (b - a) * u;

export class Demo {
  constructor(app, id, { chain = false } = {}) {
    this.app = app;
    this.def = DEMOS[id];
    this.id = id;
    this.chain = chain;
    this.index = DEMO_IDS.indexOf(id);
    this.steps = 0;
    this.clock = 0;
    this.stopped = false;

    this.session = new Session(app, this.def.map, { mode: 'demo', interactive: false, seed: this.def.seed });
    app.session = this.session;
    app.view.time = 0;
    const game = this.session.game;
    this.def.setup(game);
    game.waveState = 'active';
    game.drainEvents();
    this.kit = kit(game);
    this.events = this.def.events.map((e) => ({ ...e }));
    this.actions = this.buildActions();
    this.buildLayer();
    app.ui.classList.add('demo-mode');
    this.render(0, 0);
  }

  get duration() { return this.def.duration; }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.layer.remove();
    this.app.ui.classList.remove('demo-mode');
  }

  exit() { this.app.showTitle(); }

  // ------------------------------------------------------------ timeline
  /** Turn gestures into timed one-off actions; cursor motion is derived from them. */
  buildActions() {
    const list = [];
    const s = this.session;
    for (const g of this.def.gestures) {
      if (g.kind === 'deploy') {
        list.push({ t: g.press, run: () => { const p = this.cardPoint(g.spec); s.controller.press(g.spec, p.x, p.y); this.ripple(p); } });
        list.push({ t: g.drop, run: () => { const p = this.tilePoint(g.tile); s.controller.move(p.x, p.y, true); s.controller.release(p.x, p.y, true); this.ripple(p); } });
        if (g.confirm != null) list.push({ t: g.confirm, run: () => { const p = this.domPoint('[data-role=confirm]'); if (p) this.ripple(p); s.controller.confirm(); } });
      } else if (g.kind === 'select') {
        list.push({ t: g.at, run: () => {
          const tile = this.kit.tile(g.tile), tw = s.game.towerAt(tile);
          this.ripple(this.towerPoint(g.tile));
          if (tw) s.controller.select({ towerId: tw.id, tile });
        } });
      } else if (g.kind === 'button') {
        list.push({ t: g.at, run: () => {
          const btn = this.app.ui.querySelector(g.selector);
          const p = this.domPoint(g.selector);
          if (p) this.ripple(p);
          if (btn && !btn.disabled) btn.click();
          else s.act(() => g.run(s.game));
        } });
      } else if (g.kind === 'deselect') list.push({ t: g.at, run: () => s.controller.deselect() });
    }
    return list.sort((a, b) => a.t - b.t);
  }

  /** Run the battle up to demo time t (seconds) in exact fixed steps. */
  advanceTo(t) {
    const s = this.session;
    const target = Math.min(t, this.duration);
    let n = 0;
    while ((this.steps + 1) * STEP <= target + 1e-9) {
      const now = this.steps * STEP;
      while (this.events.length && this.events[0].t <= now + 1e-9) { this.events.shift().run(s.game, this.kit); s.flush(); }
      while (this.actions.length && this.actions[0].t <= now + 1e-9) {
        const a = this.actions.shift();
        this.applyCamera(now);
        a.run();
      }
      s.game.step(STEP);
      s.flush();
      this.steps++;
      n++;
    }
    return n;
  }

  /** Real-time playback. */
  tick(dt) {
    const s = this.session;
    if (this.stopped) return;
    if (!s.paused && !s.menuOpen) this.clock += dt;
    if (this.clock >= this.duration + 0.1 && this.chain && DEMO_IDS[this.index + 1]) {
      this.app.startDemo(DEMO_IDS[this.index + 1], true);
      return;
    }
    const n = this.advanceTo(this.clock);
    this.render(Math.min(this.clock, this.duration), s.paused ? 0 : dt, n * STEP);
    if (this.clock >= this.duration) toggle(this.endActions, 'hidden', this.chain && !!DEMO_IDS[this.index + 1]);
  }

  /** Bring every visual to demo time t; ambient = seconds since the last frame. */
  render(t, ambient, battleDt = ambient) {
    this.applyCamera(t);
    this.updateCursor(t);
    this.session.present(battleDt, ambient);
    this.updateText(t);
  }

  // ------------------------------------------------------------ camera
  cameraAt(t) {
    const view = this.app.view, rig = view.rig, grid = view.world.grid;
    const state = (k) => {
      if (k.home) return { target: rig.home.target.clone(), theta: rig.home.theta, phi: rig.home.phi, radius: rig.home.radius };
      const p = tileWorld(grid, k.at[0], k.at[1]);
      return { target: new THREE.Vector3(p.x, 0, p.z), theta: k.theta ?? 0, phi: k.phi ?? 0.7, radius: rig.home.radius * k.r };
    };
    let cur = state(this.def.camera[0]);
    for (let i = 1; i < this.def.camera.length; i++) {
      const k = this.def.camera[i];
      if (t < k.t) break;
      const next = state(k);
      const u = smooth(clamp01((t - k.t) / (k.dur || 1)));
      cur = { target: cur.target.lerp(next.target, u), theta: lerp(cur.theta, next.theta, u), phi: lerp(cur.phi, next.phi, u), radius: lerp(cur.radius, next.radius, u) };
    }
    return cur;
  }

  applyCamera(t) { this.app.view.rig.set(this.cameraAt(t), true); }

  // ------------------------------------------------------------ screen points
  cardPoint(spec) {
    const sel = spec.kind === 'tower' ? `[data-tower=${spec.type}]` : `[data-item=${spec.type}]`;
    return this.domPoint(sel) || this.restPoint();
  }

  domPoint(selector) {
    const el = this.app.ui.querySelector(selector);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.55 };
  }

  tilePoint(at) { return this.app.view.tileScreen(this.kit.tile(at)); }

  towerPoint(at) {
    const tw = this.session.game.towerAt(this.kit.tile(at));
    const p = tw && this.app.view.world.entities.towerPosition(tw.id, 0.5);
    return p ? this.app.view.project(p) : this.tilePoint(at);
  }

  restPoint() { return { x: innerWidth * 0.6, y: innerHeight * 0.68 }; }

  // ------------------------------------------------------------ cursor
  /** Where the hand is at time t: a list of moves derived from the gestures. */
  cursorAt(t) {
    let pos = this.restPoint(), alpha = 0, drag = null, pressed = false;
    const travel = (from, to, a, b) => {
      const u = smooth(clamp01((t - a) / Math.max(0.01, b - a)));
      const dx = to.x - from.x, dy = to.y - from.y;
      const arc = Math.sin(Math.PI * u) * 0.07;
      return { x: from.x + dx * u + dy * arc, y: from.y + dy * u - dx * arc };
    };
    for (const g of this.def.gestures) {
      if (g.kind === 'deselect') continue;
      const first = g.start - 0.35;
      const last = g.kind === 'deploy' ? (g.confirm ?? g.drop) : g.at;
      if (t < first || t > last + 1.0) continue;
      alpha = Math.min(clamp01((t - first) / 0.3), clamp01((last + 1.0 - t) / 0.35));
      const rest = this.restPoint();
      let end;
      if (g.kind === 'deploy') {
        const card = this.cardPoint(g.spec), tile = this.tilePoint(g.tile);
        const lift = g.press + 0.2;
        if (t < g.press) pos = travel(rest, card, g.start, g.press - 0.1);
        else if (t < g.drop) {
          pos = travel(card, tile, lift, g.drop - (g.hover ?? 0.25));
          pressed = true;
          drag = g.spec;
        } else pos = tile;
        end = tile;
        if (g.confirm != null && t >= g.drop) {
          const btn = this.domPoint('[data-role=confirm]');
          if (btn) { this.lastConfirm = btn; pos = travel(tile, btn, g.drop + 0.7, g.confirm - 0.3); end = btn; }
          else if (t >= g.confirm && this.lastConfirm) { pos = this.lastConfirm; end = this.lastConfirm; }
        }
      } else {
        const target = g.kind === 'select' ? this.towerPoint(g.tile) : this.domPoint(g.selector) || this.restPoint();
        const from = g.kind === 'button' ? (this.lastSelect || rest) : rest;
        pos = travel(from, target, g.start, g.at - 0.2);
        if (g.kind === 'select') this.lastSelect = target;
        end = target;
      }
      if (t > last + 0.25) pos = travel(end, rest, last + 0.25, last + 1.0);
    }
    return { pos, alpha, drag, pressed };
  }

  updateCursor(t) {
    const c = this.cursorAt(t);
    this.cursor.style.opacity = c.alpha;
    this.cursor.style.transform = `translate(${c.pos.x}px, ${c.pos.y}px) scale(${c.pressed ? 0.86 : 1})`;
    if (c.drag) {
      // the hand carries the card; over the board the model preview takes over
      this.session.controller.move(c.pos.x, c.pos.y, document.elementFromPoint(c.pos.x, c.pos.y) === this.app.canvas);
      if (this.chipKey !== c.drag.type) {
        this.chipKey = c.drag.type;
        const isTower = c.drag.kind === 'tower';
        this.chip.replaceChildren(
          isTower ? h('img', { src: this.app.portraits[portraitKey(c.drag.type)] }) : h('span', { html: icon(c.drag.type) }),
          h('b', isTower ? TOWERS[c.drag.type].name : ITEMS[c.drag.type].name));
      }
      this.chip.style.transform = `translate(${c.pos.x}px, ${c.pos.y}px)`;
    }
    toggle(this.chip, 'hidden', !c.drag);
    for (const r of this.ripples) {
      const age = (t - r.t) / 0.5;
      if (age < 0 || age > 1) { r.el.style.opacity = 0; continue; }
      r.el.style.opacity = 1 - age;
      r.el.style.transform = `translate(${r.x}px, ${r.y}px) scale(${0.35 + age * 1.1})`;
    }
  }

  ripple(p) {
    const el = h('div.demo-ripple');
    this.layer.append(el);
    this.ripples.push({ el, x: p.x, y: p.y, t: this.steps * STEP });
  }

  // ------------------------------------------------------------ text
  buildLayer() {
    const d = this.def, n = this.index + 1;
    this.ripples = [];
    this.caption = h('div.demo-caption', this.captionTag = h('small'), this.captionText = h('span'));
    this.title = h('div.demo-card', h('i', `LIVE DEMO ${n} / ${DEMO_IDS.length}`), h('b', d.title[1]), h('span', d.title[2]));
    const next = DEMO_IDS[this.index + 1];
    this.endActions = h('div.demo-end-actions.hidden',
      h('button.btn', { onclick: () => this.app.startDemo(this.id), html: `${icon('restart')} 重播本段` }),
      next ? h('button.btn.primary', { onclick: () => this.app.startDemo(next, this.chain), html: `${icon('film')} 下一段演示` }) : null,
      h('button.btn', { onclick: () => this.exit(), html: `${icon('back')} 返回主菜单` }));
    this.ending = h('div.demo-card.ending', h('i', 'INCIDENT NOTE'), h('b', d.ending[0]), h('span', d.ending[1]), this.endActions);
    this.cursor = h('div.demo-cursor', { html: '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M3 2l16 11-7 1.2 4.2 7.2-3.4 1.6-3.9-7.5L3 20z" fill="#fff" stroke="#08122a" stroke-width="1.5" stroke-linejoin="round"/></svg>' });
    this.chip = h('div.demo-chip.hidden');
    this.bar = h('div.demo-progress');
    this.layer = h('div.demo-layer',
      this.caption, this.title, this.ending, this.chip, this.cursor, this.bar,
      h('button.btn.demo-exit', { onclick: () => this.exit(), html: `${icon('close')} 退出演示 <span class="key">Esc</span>` }));
    this.app.ui.append(this.layer);
  }

  updateText(t) {
    const d = this.def;
    const fade = (a, b, f = 0.3) => Math.min(clamp01((t - a) / f), clamp01((b - t) / f));
    this.title.style.opacity = clamp01((1.45 - t) / 0.4);
    this.title.style.visibility = t < 1.45 ? 'visible' : 'hidden';
    const endAt = this.duration - 2.3;
    const e = clamp01((t - endAt) / 0.45);
    this.ending.style.opacity = e;
    this.ending.style.visibility = e > 0 ? 'visible' : 'hidden';
    const cap = d.captions.find(([a, b]) => t >= a && t < b);
    let a = cap ? fade(cap[0], cap[1], 0.22) : 0;
    if (t >= endAt) a = 0;
    this.caption.style.opacity = a;
    if (cap) {
      setText(this.captionTag, `${d.title[0]} · ${d.title[1]}`);
      setText(this.captionText, cap[2]);
    }
    this.bar.style.width = `${(100 * t) / this.duration}%`;
  }
}
