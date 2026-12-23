// Turns mouse / keyboard input into game actions, with placement previews,
// route-change confirmation and interceptor facing. Demos drive the same
// methods with scripted coordinates.
import * as THREE from 'three';
import { TOWERS, ITEMS, TOWER_ORDER, ITEM_ORDER } from '../sim/data.js';
import { DIRS, isRoadType } from '../sim/routing.js';
import { createTower } from '../render/towerModels.js';
import { tileWorld } from '../render/terrain.js';
import { ROUTE_CSS, TILE } from '../render/themes.js';
import { h, clear, setHTML, toggle } from './dom.js';
import { icon } from './icons.js';
import { towerStats } from './info.js';

const DIR_NAMES = ['北', '东', '南', '西'];

export class Controller {
  constructor(session, canvas, hud, { interactive = true } = {}) {
    this.session = session;
    this.canvas = canvas;
    this.hud = hud;
    this.interactive = interactive;
    this.mode = null;
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2 };
    this.ghost = null;
    this.widget = null;
    this.removalPreview = null;
    this.nodePreview = null;
    this.listeners = [];
    if (interactive) this.bind();
  }

  get game() { return this.session.game; }
  get view() { return this.session.view; }
  get overlays() { return this.session.view.world.overlays; }

  destroy() {
    for (const [t, type, fn, opt] of this.listeners) t.removeEventListener(type, fn, opt);
    this.listeners = [];
    this.cancel();
    this.canvas.style.cursor = '';
  }

  on(target, type, fn, opt) {
    target.addEventListener(type, fn, opt);
    this.listeners.push([target, type, fn, opt]);
  }

  bind() {
    const c = this.canvas;
    this.on(c, 'pointerdown', (e) => this.canvasDown(e));
    this.on(window, 'pointermove', (e) => this.pointerMove(e));
    this.on(window, 'pointerup', (e) => this.pointerUp(e));
    this.on(c, 'wheel', (e) => { e.preventDefault(); this.view.rig.zoom(e.deltaY); }, { passive: false });
    this.on(c, 'contextmenu', (e) => e.preventDefault());
    this.on(c, 'mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
    this.on(c, 'auxclick', (e) => e.preventDefault());
    this.on(window, 'keydown', (e) => this.key(e));
    this.on(window, 'blur', () => this.view.rig.endDrag());
  }

  busy() { return !!this.mode; }

  // ------------------------------------------------------------ raw input
  canvasDown(e) {
    this.mouse = { x: e.clientX, y: e.clientY };
    if (e.button === 1) {
      e.preventDefault();
      this.view.rig.startDrag(e.clientX, e.clientY, e.shiftKey);
      this.canvas.setPointerCapture?.(e.pointerId);
      return;
    }
    if (e.button === 2) { this.cancel(); return; }
    if (e.button === 0) this.click(e.clientX, e.clientY);
  }

  pointerMove(e) {
    if (this.view.rig.drag) this.view.rig.moveDrag(e.clientX, e.clientY);
    this.overCanvas = e.target === this.canvas;
    this.move(e.clientX, e.clientY, this.overCanvas);
  }

  pointerUp(e) {
    if (e.button === 1) { this.view.rig.endDrag(); return; }
    if (e.button !== 0) return;
    const over = document.elementFromPoint(e.clientX, e.clientY) === this.canvas;
    this.release(e.clientX, e.clientY, over);
  }

  cardDown(e, spec) {
    if (!this.interactive || e.button !== 0) return;
    e.preventDefault();
    this.press(spec, e.clientX, e.clientY);
  }

  // ------------------------------------------------------------ logical input
  /** Left button pressed on a dock card. */
  press(spec, x, y) {
    const again = this.mode?.kind === 'place' && this.mode.spec.type === spec.type;
    this.cancel();
    this.hud.hideTip();
    if (again) return;
    this.mode = { kind: 'place', spec, start: { x, y }, pressed: true, dragging: false, tile: -1 };
    this.hud.setActiveCard(spec);
    this.deselect();
    this.refresh(true);
  }

  move(x, y, overCanvas = true) {
    this.mouse = { x, y };
    const m = this.mode;
    if (!m) {
      if (overCanvas && this.interactive) this.canvas.style.cursor = this.enemyAt(x, y) != null || this.towerUnder(x, y) ? 'pointer' : '';
      return;
    }
    if (m.kind === 'place') {
      if (m.pressed && !m.dragging && Math.hypot(x - m.start.x, y - m.start.y) > 8) m.dragging = true;
      const tile = overCanvas ? this.pick(x, y, m.spec) : -1;
      if (tile !== m.tile) { m.tile = tile; this.refresh(true); }
      this.canvas.style.cursor = overCanvas ? (m.result?.ok ? 'copy' : 'not-allowed') : '';
    } else if (m.kind === 'facing') {
      const dir = this.dirToward(m.tile, x, y);
      if (dir >= 0 && dir !== m.dir) { m.dir = dir; this.refreshFacing(); }
    }
  }

  release(x, y, overCanvas = true) {
    const m = this.mode;
    if (!m || m.kind !== 'place' || !m.pressed) return;
    m.pressed = false;
    if (!m.dragging) return;                 // a plain click arms the card
    if (!overCanvas) { this.cancel(); return; }
    m.tile = this.pick(x, y, m.spec);
    this.commit(m.tile);
  }

  click(x, y) {
    const m = this.mode;
    if (m?.kind === 'place') {
      const tile = this.pick(x, y, m.spec);
      m.tile = tile;
      this.commit(tile);
      return;
    }
    if (m?.kind === 'facing') {
      const dir = this.dirToward(m.tile, x, y);
      if (dir >= 0) m.dir = dir;
      this.confirm();
      return;
    }
    if (m?.kind === 'confirm') { this.cancel(); return; }
    const enemy = this.enemyAt(x, y);
    if (enemy != null) { this.select({ enemyId: enemy }); return; }
    const tw = this.towerUnder(x, y);
    if (tw) { this.select({ towerId: tw.id, tile: tw.tile }); return; }
    const tile = this.view.pickTile(x, y);
    if (tile >= 0) this.select({ tile });
    else this.deselect();
  }

  key(e) {
    const s = this.session;
    if (s.app.modalOpen()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const num = TOWER_ORDER.find((t) => TOWERS[t].hotkey === k);
    const item = ITEM_ORDER.find((i) => ITEMS[i].hotkey.toLowerCase() === k);
    if (num || item) {
      const spec = num ? { kind: 'tower', type: num } : { kind: 'item', type: item };
      this.press(spec, -100, -100);
      if (this.mode) { this.mode.pressed = false; this.mode.tile = this.pick(this.mouse.x, this.mouse.y, spec); this.refresh(true); }
    } else if (k === ' ') s.togglePause();
    else if (k === 'Tab') s.setSpeed((s.speed % 3) + 1);
    else if (k === 'Escape') {
      if (this.mode) this.cancel();
      else if (this.hud.selection) this.deselect();
      else s.app.openPause();
    } else if (k === 'Enter') this.confirm();
    else if (k === 'r') this.rotate();
    else if (k === 'n') s.callWave();
    else if (k === 'Home') this.resetCamera();
    else if (k === 't') this.view.rig.top();
    else if (k === 'm') s.app.toggleMute();
    else if (k === 'h') s.app.openHelp();
    else if (k === 'b') s.app.openCodex();
    else if (k === 'u' || k === 'i') {
      const tw = this.selectedTower();
      const opt = tw && this.game.upgradeInfo(tw)[k === 'u' ? 0 : 1];
      if (opt) s.act(() => this.game.upgrade(tw.id, opt.branch));
    } else if (k === 'e') {
      const tw = this.selectedTower();
      if (tw && TOWERS[tw.type].skill) s.act(() => this.game.useSkill(tw.id));
    } else if (k === 'Delete' || k === 'Backspace') {
      const tw = this.selectedTower();
      if (tw) this.requestRemove(tw.id);
    } else return;
    e.preventDefault();
  }

  // ------------------------------------------------------------ picking
  selectedTower() {
    const sel = this.hud.selection;
    return sel?.towerId != null ? this.game.towerById(sel.towerId) : null;
  }

  towerUnder(x, y) {
    // the upper body of a tower is often drawn over the tile behind it
    const world = this.view.world;
    let best = null, bd = 30 * (innerHeight / 1080 + 0.2);
    for (const tw of this.game.towers) {
      const p = world.entities.towerPosition(tw.id, 0.7);
      if (!p) continue;
      const s = this.view.project(p);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = tw; }
    }
    if (best) return best;
    const tile = this.view.pickTile(x, y);
    return tile >= 0 ? this.game.towerAt(tile) : null;
  }

  enemyAt(x, y) {
    let best = null, bd = 30 * (innerHeight / 1080 + 0.2);
    for (const e of this.game.enemies) {
      const p = this.view.world.entities.enemyPosition(e.id);
      if (!p) continue;
      const s = this.view.project(p);
      const d = Math.hypot(s.x - x, s.y - y) - (e.boss ? 30 : 0);
      if (d < bd) { bd = d; best = e.id; }
    }
    return best;
  }

  pick(x, y, spec) {
    if (spec.type === 'backup') {
      const tw = this.towerUnder(x, y);
      return tw ? tw.tile : this.view.pickTile(x, y);
    }
    return this.view.pickTile(x, y);
  }

  dirToward(tile, x, y) {
    const c = this.view.tileScreen(tile, 0.62);
    const vx = x - c.x, vy = y - c.y;
    if (Math.hypot(vx, vy) < 14) return -1;
    let best = -1, bs = -2;
    const g = this.view.world.grid;
    DIRS.forEach(([dx, dz], d) => {
      const p = tileWorld(g, (tile % g.W) + dx, ((tile / g.W) | 0) + dz);
      p.y = 0.62;
      const s = this.view.project(p);
      const wx = s.x - c.x, wy = s.y - c.y;
      const score = (vx * wx + vy * wy) / (Math.hypot(vx, vy) * Math.hypot(wx, wy) || 1);
      if (score > bs) { bs = score; best = d; }
    });
    return best;
  }

  // ------------------------------------------------------------ evaluation
  validTiles(spec) {
    const g = this.game, G = g.grid;
    const out = [];
    if (spec.kind === 'tower') {
      G.type.forEach((t, i) => {
        if (!TOWERS[spec.type].places.includes(t) || g.towerAt(i) || g.isolatorAt(i) || g.holes.some((x) => x.tiles.includes(i))) return;
        if (t === 'node' && g.nodeCd.get(i) > 0) return;
        out.push(i);
      });
    } else if (spec.type === 'isolator') {
      G.type.forEach((t, i) => { if (t === 'node' && !g.towerAt(i) && !g.isolatorAt(i) && !(g.nodeCd.get(i) > 0)) out.push(i); });
    } else if (spec.type === 'backup') {
      for (const tw of g.towers) if (tw.hp < tw.maxHp || tw.encT > 0) out.push(tw.tile);
    }
    return out;
  }

  coverage(tile, dir, s) {
    const g = this.game, G = g.grid;
    const [dx, dz] = DIRS[dir];
    let routed = 0, roads = 0;
    const onRoute = new Set(Object.values(g.routes).flat());
    G.type.forEach((t, i) => {
      if (!isRoadType(t)) return;
      const rx = g.tx(i) - g.tx(tile), rz = g.tz(i) - g.tz(tile);
      const fwd = rx * dx + rz * dz, side = Math.abs(rx * -dz + rz * dx);
      if (fwd >= -0.25 && fwd <= s.len + 0.3 && side <= s.halfW) { roads++; if (onRoute.has(i)) routed++; }
    });
    // tiles that current routes actually use matter far more than idle links
    return { score: routed * 10 + roads, routed, roads };
  }

  bestDir(tile, s) {
    let best = 0, bs = -1;
    for (let d = 0; d < 4; d++) {
      const c = this.coverage(tile, d, s).score;
      if (c > bs) { bs = c; best = d; }
    }
    return best;
  }

  ranges(type, tile, dir, level = 1, branch = null) {
    const s = towerStats(type, level, branch);
    const x = this.game.tx(tile), z = this.game.tz(tile);
    if (type === 'interceptor') return [{ shape: 'zone', x, z, dir, len: s.len, halfW: s.halfW, color: branch === 'pierce' ? 0x7fd8ff : branch === 'suppress' ? 0xffd070 : 0x5ad8ff }];
    if (type === 'sandbox') return [{ shape: 'circle', x, z, radius: s.radius, color: 0xb58cff }];
    if (type === 'repair') return [{ shape: 'circle', x, z, radius: s.radius, color: 0x3dffb0 }, { shape: 'circle', x, z, radius: s.skill.radius, color: 0x3dffb0, alpha: 0.25, y: 0.67 }];
    if (type === 'honeypot') return [{ shape: 'circle', x, z, radius: s.lureRadius, color: 0xffc83a, y: 0.24 }];
    return [];
  }

  evaluate(spec, tile) {
    const g = this.game;
    const out = { ok: false, reason: '', preview: null, ranges: [], seal: null, isolates: false };
    if (tile < 0) return out;
    const tt = g.grid.type[tile];
    if (spec.kind === 'tower') {
      const def = TOWERS[spec.type];
      const res = g.canPlace(spec.type, tile);
      Object.assign(out, { ok: res.ok, reason: res.reason || '', seal: res.seal });
      if (!def.places.includes(tt)) return out;
      if (tt === 'node' && !g.towerAt(tile) && !g.isolatorAt(tile)) {
        out.isolates = true;
        const seal = g.checkSeal(tile);
        if (seal.ok) out.preview = g.previewRoutes({ block: [tile] });
        else out.seal = seal;
      }
      const dir = spec.type === 'interceptor' ? this.bestDir(tile, def) : 0;
      out.ranges = this.ranges(spec.type, tile, dir);
    } else if (spec.type === 'backup') {
      const tw = g.towerAt(tile);
      const res = g.canUseItem('backup', tw?.id);
      Object.assign(out, { ok: res.ok, reason: res.reason || '', target: tw?.id });
    } else {
      const res = g.canUseItem(spec.type, tile);
      Object.assign(out, { ok: res.ok, reason: res.reason || '', seal: res.seal });
      if (spec.type === 'downgrade') {
        const tiles = g.downgradeTiles(tile);
        out.ranges = [{ shape: 'square', x: g.tx(tile), z: g.tz(tile), radius: ITEMS.downgrade.radius, color: 0xffa726 }];
        if (tiles.length) out.preview = g.previewRoutes({ slow: tiles });
      } else if (tt === 'node' && !g.towerAt(tile) && !g.isolatorAt(tile)) {
        out.isolates = true;
        const seal = g.checkSeal(tile);
        if (seal.ok) out.preview = g.previewRoutes({ block: [tile] });
        else out.seal = seal;
      }
    }
    return out;
  }

  // ------------------------------------------------------------ placement
  refresh(tileChanged = false) {
    const m = this.mode;
    if (!m || m.kind !== 'place') return;
    const res = this.evaluate(m.spec, m.tile);
    m.result = res;
    const o = this.overlays;
    o.setPlacement({ valid: this.validTiles(m.spec), hover: m.tile, ok: res.ok });
    o.setRanges(res.ranges);
    o.setPreview(res.preview);
    if (tileChanged) o.setSealed(res.seal && !res.seal.ok ? [...res.seal.sealed, ...res.seal.occupied] : null);
    this.setGhost(m.spec, m.tile, res);
    const name = m.spec.kind === 'tower' ? TOWERS[m.spec.type].name : ITEMS[m.spec.type].name;
    let hint = `${m.spec.kind === 'tower' ? '部署' : '使用'} <b>${name}</b>：拖到或点击目标位置　<span class="key">右键</span> / <span class="key">Esc</span> 取消`;
    if (m.tile >= 0 && !res.ok && res.reason) hint = `<span style="color:var(--red)">✕ ${res.reason}</span>`;
    else if (res.preview?.changed.length) hint = `虚线为${res.isolates ? '隔离' : '降级'}后的新路线（${res.preview.changed.join('、')} 改道）　松开后确认`;
    else if (res.isolates && res.ok) hint = '隔离后路线不变，仅作为节点阻挡　松开后确认';
    this.hud.setHint(hint);
  }

  setGhost(spec, tile, res) {
    const world = this.view.world;
    const usable = spec.kind === 'tower' && tile >= 0 && TOWERS[spec.type].places.includes(this.game.grid.type[tile]) && !this.game.towerAt(tile);
    const key = usable ? `${spec.type}:${tile}` : '';
    if (this.ghost?.key !== key) {
      this.removeGhost();
      if (usable) {
        const onNode = this.game.grid.type[tile] === 'node';
        const model = createTower(spec.type, 1, null, { onNode, roadDirs: world.entities.roadDirs(tile) });
        model.group.traverse((o) => {
          if (!o.material) return;
          o.castShadow = false;
          o.material.transparent = true;
          if (o.material.opacity !== undefined && !o.material.isShaderMaterial) o.material.opacity *= 0.55;
          o.material.depthWrite = false;
        });
        const p = tileWorld(world.grid, this.game.tx(tile), this.game.tz(tile));
        p.y = world.entities.towerBaseY(tile);
        model.group.position.copy(p);
        world.scene.add(model.group);
        this.ghost = { key, model, scene: world.scene, t: 0 };
      }
    }
    if (this.ghost && spec.type === 'interceptor') {
      const [dx, dz] = DIRS[this.mode?.dir ?? this.bestDir(tile, TOWERS.interceptor)];
      this.ghost.model.facing = Math.atan2(dx, dz);
      this.ghost.model.group.rotation.y = this.ghost.model.facing;
    }
    if (this.ghost) this.ghost.model.group.traverse((o) => { if (o.material?.userData?.u) o.material.userData.u.uTint.value.set(res.ok ? 0xbfffe8 : 0xff8090); });
  }

  removeGhost() {
    if (!this.ghost) return;
    this.ghost.scene.remove(this.ghost.model.group);
    this.ghost.model.group.traverse((o) => o.material?.dispose?.());
    this.ghost = null;
  }

  commit(tile) {
    const m = this.mode;
    if (!m) return;
    const spec = m.spec;
    const res = this.evaluate(spec, tile);
    if (tile < 0) { this.cancel(); return; }
    if (!res.ok) {
      // let the simulation issue the refusal so it is logged and shown
      this.session.act(() => (spec.kind === 'tower' ? this.game.place(spec.type, tile) : this.game.useItem(spec.type, spec.type === 'backup' ? res.target : tile)));
      if (res.reason) this.hud.notice(res.reason);
      this.cancel({ keepSealed: true });
      return;
    }
    if (spec.type === 'interceptor') {
      this.mode = { kind: 'facing', spec, tile, dir: this.bestDir(tile, TOWERS.interceptor) };
      this.overlays.setPlacement({ valid: [], hover: tile, ok: true });
      this.buildFacingWidget();
      this.refreshFacing();
      return;
    }
    if (res.isolates || (spec.type === 'downgrade' && res.preview?.changed.length)) {
      this.mode = { kind: 'confirm', action: 'place', spec, tile, result: res };
      this.buildConfirm();
      return;
    }
    this.apply(spec, tile, res);
  }

  apply(spec, tile, res, dir = 0) {
    const g = this.game;
    this.cancel();
    this.session.act(() => {
      if (spec.kind === 'tower') return g.place(spec.type, tile, dir);
      return g.useItem(spec.type, spec.type === 'backup' ? res.target : tile);
    });
  }

  confirm() {
    const m = this.mode;
    if (!m) return;
    if (m.kind === 'facing') this.apply(m.spec, m.tile, null, m.dir);
    else if (m.kind === 'confirm') {
      if (m.action === 'remove') { const id = m.towerId; this.cancel(); this.deselect(); this.session.act(() => this.game.remove(id)); }
      else {
        const res = this.evaluate(m.spec, m.tile);
        if (!res.ok) { this.hud.notice(res.reason); this.cancel(); return; }
        this.apply(m.spec, m.tile, res);
      }
    }
  }

  rotate() {
    const m = this.mode;
    if (m?.kind === 'facing') { m.dir = (m.dir + 1) % 4; this.refreshFacing(); }
  }

  cancel({ keepSealed = false } = {}) {
    const had = this.mode;
    this.mode = null;
    this.removeGhost();
    this.widget?.remove();
    this.widget = null;
    if (!this.view.world) return;
    if (had) {
      this.overlays.setPlacement(null);
      this.overlays.setRanges([]);
      this.overlays.setPreview(null);
      if (!keepSealed) this.overlays.setSealed(null);
      this.hud.setHint('');
      this.hud.setActiveCard(null);
    }
    this.canvas.style.cursor = '';
  }

  // ------------------------------------------------------------ widgets
  routeSummary(preview) {
    const g = this.game;
    const exitOf = (route) => Object.entries(g.grid.exits).find(([, t]) => t === route[route.length - 1])?.[0];
    return Object.keys(g.grid.entries).map((key) => {
      const name = g.map.entries[key].name;
      const item = h('li', { style: { 'border-color': ROUTE_CSS[key] } }, h('b', { style: { color: ROUTE_CSS[key] } }, `${key} ${name}`));
      if (!preview?.changed.includes(key)) { item.append(h('em', '　路线不变')); return item; }
      const next = preview.routes[key], old = g.routes[key];
      const via = next.filter((t) => g.grid.type[t] === 'node' && !old.includes(t)).map((t) => this.hud.nodeName(t));
      const a = exitOf(old), b = exitOf(next);
      item.append(h('br'),
        h('em', via.length ? `改经 ${via.join('、')}　` : '改走旁路　'),
        h('em', `路程 ${old.length - 1} → ${next.length - 1} 格`),
        a !== b ? h('em', { style: { color: 'var(--amber)' } }, `　目标改为 ${g.map.exits[b].name}`) : '');
      return item;
    });
  }

  buildConfirm() {
    const m = this.mode;
    const g = this.game;
    const list = h('ul');
    let title, ok, danger = false;
    if (m.action === 'remove') {
      title = `拆除并恢复直通 · ${this.hud.nodeName(m.tile)}`;
      ok = '确认拆除';
      danger = true;
    } else if (m.spec.type === 'downgrade') {
      title = '协议降级';
      ok = `确认释放（${ITEMS.downgrade.cost.intel} 情报）`;
    } else {
      title = `隔离节点 · ${this.hud.nodeName(m.tile)}`;
      const def = m.spec.kind === 'tower' ? TOWERS[m.spec.type] : null;
      ok = def ? `确认部署（${def.cost} 算力 · ${def.nodeIntel} 情报）` : `确认插入（${ITEMS.isolator.cost.intel} 情报）`;
    }
    this.widget = h('div.confirm.panel',
      h('h5', { html: `${icon('route')} ` }, title), list,
      h('div.row',
        h(`button.btn.${danger ? 'danger' : 'primary'}`, { 'data-role': 'confirm', onclick: () => this.confirm(), html: `${icon('check')} ${ok}` }),
        h('button.btn', { 'data-role': 'cancel', onclick: () => this.cancel(), style: { flex: '0 0 auto' }, html: '取消 <span class="key">Esc</span>' })));
    this.hud.el.append(this.widget);
    this.confirmList = list;
    this.refreshConfirm(true);
    this.hud.setHint('<span class="key">Enter</span> 确认　<span class="key">Esc</span> / <span class="key">右键</span> 取消　虚线为确认后的新路线');
  }

  /** Battle continues while confirming, so the preview is kept current. */
  refreshConfirm(force = false) {
    const m = this.mode;
    if (m?.kind !== 'confirm') return;
    let preview, ranges = [];
    if (m.action === 'remove') {
      if (!this.game.towerById(m.towerId)) { this.cancel(); return; }
      preview = this.game.previewRemoval(m.towerId);
    } else {
      const res = this.evaluate(m.spec, m.tile);
      preview = res.preview;
      ranges = res.ranges;
      m.result = res;
    }
    const sig = JSON.stringify([preview?.changed, preview?.changed.map((k) => preview.routes[k])]);
    if (force || sig !== m.sig) {
      m.sig = sig;
      clear(this.confirmList).append(...this.routeSummary(preview));
      this.overlays.setPreview(preview);
      this.overlays.setRanges(ranges);
      this.overlays.setPlacement({ valid: [], hover: m.tile, ok: true });
    }
  }

  buildFacingWidget() {
    const m = this.mode;
    this.widget = h('div.facing');
    this.facingBtns = DIRS.map((_, d) => {
      const c = this.coverage(m.tile, d, TOWERS.interceptor);
      const btn = h('button', { 'data-dir': d, onclick: () => { m.dir = d; this.refreshFacing(); this.confirm(); }, onpointerenter: () => { if (this.mode === m) { m.dir = d; this.refreshFacing(); } } },
        h('span', { html: icon('arrow'), style: { display: 'flex' } }), h('small', `${DIR_NAMES[d]} · 路线 ${c.routed} 格`));
      this.widget.append(btn);
      return btn;
    });
    this.widget.append(h('button', { 'data-role': 'cancel', title: '取消部署', onclick: () => this.cancel(), html: icon('close') }));
    this.hud.el.append(this.widget);
    this.hud.setHint('选择拦截器朝向：移动鼠标后<b>单击确认</b>　<span class="key">R</span> 旋转　<span class="key">Esc</span> / <span class="key">右键</span> 取消');
    this.canvas.style.cursor = 'crosshair';
  }

  refreshFacing() {
    const m = this.mode;
    this.overlays.setRanges(this.ranges('interceptor', m.tile, m.dir));
    this.setGhost(m.spec, m.tile, { ok: true });
    this.facingBtns.forEach((b, d) => toggle(b, 'on', d === m.dir));
  }

  layoutWidgets() {
    const m = this.mode;
    if (!m || !this.widget) return;
    if (m.kind === 'facing') {
      const c = this.view.tileScreen(m.tile, 0.62);
      const R = Math.max(62, 74 * (innerHeight / 1080));
      this.facingBtns.forEach((b, d) => {
        const g = this.view.world.grid;
        const p = tileWorld(g, (m.tile % g.W) + DIRS[d][0], ((m.tile / g.W) | 0) + DIRS[d][1]);
        p.y = 0.62;
        const s = this.view.project(p);
        const len = Math.hypot(s.x - c.x, s.y - c.y) || 1;
        b.style.left = `${c.x + ((s.x - c.x) / len) * R}px`;
        b.style.top = `${c.y + ((s.y - c.y) / len) * R}px`;
        b.firstChild.style.transform = `rotate(${Math.atan2(s.y - c.y, s.x - c.x)}rad)`;
      });
      const x = this.widget.lastChild;
      x.style.left = `${c.x + R * 0.9}px`;
      x.style.top = `${c.y - R * 0.9}px`;
    }
  }

  // ------------------------------------------------------------ selection
  select(sel) {
    this.cancel();
    this.hud.select(sel);
  }

  deselect() {
    const previewing = this.removalPreview != null || this.nodePreview != null;
    this.removalPreview = null;
    this.nodePreview = null;
    if (previewing && !this.mode && this.view.world) { this.overlays.setPreview(null); this.overlays.setSealed(null); }
    if (this.hud.selection) this.hud.select(null);
  }

  requestRemove(id) {
    const tw = this.game.towerById(id);
    if (!tw) return;
    if (this.hud.selection?.towerId !== id) this.hud.select({ towerId: id, tile: tw.tile });
    if (tw.onNode) {
      // removal reopens the bypass: preview it and ask for confirmation
      this.cancel();
      this.mode = { kind: 'confirm', action: 'remove', towerId: id, tile: tw.tile };
      this.buildConfirm();
      return;
    }
    if (this.hud.removeArmed) {
      this.deselect();
      this.session.act(() => this.game.remove(id));
    } else {
      this.hud.removeArmed = true;
      this.hud.updateInspector();
    }
  }

  previewRemoval(id) {
    if (this.mode) return;
    this.removalPreview = id;
    if (id == null) this.overlays.setPreview(null);
  }

  previewNode(spec, tile) {
    if (this.mode) return;
    this.nodePreview = spec ? { spec, tile } : null;
    if (!spec) { this.overlays.setPreview(null); this.overlays.setSealed(null); return; }
    const res = this.evaluate(spec, tile);
    this.overlays.setPreview(res.preview);
    this.overlays.setSealed(res.seal && !res.seal.ok ? [...res.seal.sealed, ...res.seal.occupied] : null);
  }

  quickIsolate(spec, tile) {
    this.cancel();
    this.mode = { kind: 'place', spec, tile, pressed: false };
    this.commit(tile);
  }

  resetCamera() { this.view.rig.reset(false); }

  // ------------------------------------------------------------ frame
  update(dt) {
    const m = this.mode;
    if (this.ghost) {
      this.ghost.t += dt;
      this.ghost.model.update(dt, this.ghost.t, { id: 0, age: 9, attackAge: 9, hitAge: 9, skillAge: 9, hp: 1, encrypted: false, wreck: false, facing: this.ghost.model.facing || 0, aim: null, cooldown: 0, healing: false, healYaw: null });
    }
    if (m?.kind === 'place') {
      // state under the cursor can change while the battle runs
      this.refreshT = (this.refreshT || 0) - dt;
      if (this.refreshT <= 0) { this.refreshT = 0.2; this.refresh(false); }
    } else if (m?.kind === 'confirm') this.refreshConfirm();
    this.layoutWidgets();
    if (!m && this.view.world) {
      // selection decorations
      const sel = this.hud.selection;
      this.overlays.setSelection(sel ? (sel.enemyId != null ? { enemyId: sel.enemyId } : { tile: sel.tile }) : null);
      const tw = this.selectedTower();
      this.overlays.setRanges(tw ? this.ranges(tw.type, tw.tile, tw.dir, tw.level, tw.branch) : []);
      if (this.removalPreview != null) this.overlays.setPreview(this.game.previewRemoval(this.removalPreview));
    } else if (this.view.world) this.overlays.setSelection(null);
  }
}
