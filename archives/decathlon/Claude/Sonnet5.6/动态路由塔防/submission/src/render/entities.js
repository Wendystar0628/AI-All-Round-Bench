// Mirrors simulation objects (towers, enemies, isolators, hazards) as animated models.
import * as THREE from 'three';
import { DIRS, isRoadType } from '../sim/routing.js';
import { createTower, makeLockCage } from './towerModels.js';
import { createEnemy } from './enemyModels.js';
import { createBoss } from './bossModels.js';
import { createIsolator, createHazard } from './props.js';
import { makeHexShield, makeGlow } from './materials.js';
import { TILE } from './themes.js';
import { tileWorld } from './terrain.js';

const shieldGeo = new THREE.SphereGeometry(1, 20, 14);
const ringGeo = new THREE.RingGeometry(0.78, 1.0, 24);
const trapGeo = new THREE.CylinderGeometry(1, 1, 0.9, 8, 3, true);

export class EntityLayer {
  constructor(scene, grid, fx) {
    this.scene = scene;
    this.grid = grid;
    this.fx = fx;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.towers = new Map();
    this.enemies = new Map();
    this.isolators = new Map();
    this.hazards = new Map();
    this.dying = [];
  }

  world(x, z, y = 0) {
    const v = tileWorld(this.grid, x, z);
    v.y = y;
    return v;
  }

  towerBaseY(tile) { return this.grid.type[tile] === 'platform' ? 0.62 : this.grid.type[tile] === 'node' ? 0.05 : 0.01; }

  roadDirs(tile) {
    const x = tile % this.grid.W, z = (tile / this.grid.W) | 0;
    return DIRS.filter(([dx, dz]) => {
      const nx = x + dx, nz = z + dz;
      return nx >= 0 && nz >= 0 && nx < this.grid.W && nz < this.grid.H && isRoadType(this.grid.type[nz * this.grid.W + nx]);
    });
  }

  /** Link towers turn their face toward the side the traffic arrives from. */
  linkFacing(game, tile) {
    for (const n of this.grid.neighbors[tile]) {
      if (game.flow.next[n] === tile) {
        return Math.atan2((n % this.grid.W) - (tile % this.grid.W), ((n / this.grid.W) | 0) - ((tile / this.grid.W) | 0));
      }
    }
    const d = this.roadDirs(tile)[0] || [0, -1];
    return Math.atan2(d[0], d[1]);
  }

  addTower(tw, game, { instant = false } = {}) {
    const onNode = this.grid.type[tw.tile] === 'node';
    const model = createTower(tw.type, tw.level, tw.branch, { onNode, roadDirs: this.roadDirs(tw.tile) });
    const p = this.world(tw.x, tw.z, this.towerBaseY(tw.tile));
    model.group.position.copy(p);
    const onLink = !onNode && this.grid.type[tw.tile] !== 'platform';
    if (tw.type === 'interceptor') {
      const [dx, dz] = DIRS[tw.dir];
      model.facing = Math.atan2(dx, dz);
      model.group.rotation.y = model.facing;
    } else if (onLink) {
      model.group.rotation.y = this.linkFacing(game, tw.tile);
    }
    this.group.add(model.group);
    const view = { model, tile: tw.tile, level: tw.level, branch: tw.branch, born: instant ? -10 : 0, age: instant ? 10 : 0, attackAge: 9, hitAge: 9, skillAge: 9, flash: 0, extras: {}, onLink, smoke: 0 };
    this.towers.set(tw.id, view);
    return view;
  }

  removeTowerView(id, kind) {
    const v = this.towers.get(id);
    if (!v) return;
    this.towers.delete(id);
    for (const key of Object.keys(v.extras)) v.model.group.remove(v.extras[key]);
    this.dying.push({ obj: v.model.group, mats: [v.model.mat], t: 0, dur: kind === 'removed' ? 0.45 : 0.75, tower: true, removed: kind === 'removed', baseY: v.model.group.position.y });
  }

  addEnemy(e) {
    const model = e.boss ? createBoss(e.type) : createEnemy(e.type);
    const view = { model, type: e.type, boss: e.boss, age: 0, attackAge: 9, hitAge: 9, revealedAge: e.revealed ? 9 : 0, flash: 0, phase: Math.abs(e.id * 1.7), pos: new THREE.Vector3(), heading: null, extras: {}, casting: 0, lastX: e.x, lastZ: e.z };
    this.group.add(model.group);
    this.enemies.set(e.id, view);
    this.placeEnemy(view, e, 1);
    view.model.group.position.copy(view.pos);
    return view;
  }

  placeEnemy(v, e, k) {
    const h = e.heading;
    const lane = e.lane * TILE;
    const p = this.world(e.x, e.z);
    p.x += Math.cos(h) * lane;
    p.z -= Math.sin(h) * lane;
    p.y = e.flying ? e.def.height * TILE : e.def.height;
    if (k >= 1) v.pos.copy(p); else v.pos.lerp(p, k);
  }

  handle(ev, game) {
    switch (ev.type) {
      case 'place': { const tw = game.towerById(ev.id); if (tw && !this.towers.has(tw.id)) this.addTower(tw, game); break; }
      case 'upgrade': {
        const tw = game.towerById(ev.id);
        const old = this.towers.get(ev.id);
        if (!tw || !old) break;
        this.group.remove(old.model.group);
        this.towers.delete(ev.id);
        const v = this.addTower(tw, game, { instant: true });
        v.flash = 1;
        break;
      }
      case 'remove': this.removeTowerView(ev.id, 'removed'); break;
      case 'towerDestroyed': this.removeTowerView(ev.id, 'destroyed'); break;
      case 'towerHit': { const v = this.towers.get(ev.id); if (v) { v.hitAge = 0; v.flash = Math.max(v.flash, ev.kind === 'ranged' || ev.kind === 'surge' ? 0.9 : 0.55); } break; }
      case 'towerAttack': case 'beam': case 'pulse': { const v = this.towers.get(ev.id); if (v) v.attackAge = 0; break; }
      case 'skill': { const v = this.towers.get(ev.id); if (v) v.skillAge = 0; break; }
      case 'spawn': { const e = game.enemyById(ev.id); if (e && !this.enemies.has(e.id)) this.addEnemy(e); break; }
      case 'death': case 'leak': {
        const v = this.enemies.get(ev.id);
        if (!v) break;
        this.enemies.delete(ev.id);
        for (const key of Object.keys(v.extras)) v.model.group.remove(v.extras[key]);
        for (const m of v.model.mats) m.userData.u.uDissolveColor.value.set(ev.type === 'leak' ? 0xff2a4a : 0x6ff0ff);
        this.dying.push({ obj: v.model.group, mats: v.model.mats, t: 0, dur: v.boss ? 2.4 : ev.type === 'leak' ? 0.5 : 0.55, boss: v.boss, leak: ev.type === 'leak', baseY: v.model.group.position.y });
        break;
      }
      case 'hit': { const v = this.enemies.get(ev.id); if (v) { v.flash = Math.max(v.flash, ev.kind === 'pierce' ? 1 : 0.7); v.hitAge = 0; } break; }
      case 'enemyAttack': case 'slam': case 'shieldCast': case 'surge': case 'storm': case 'summon': {
        const v = this.enemies.get(ev.id);
        if (v) v.attackAge = 0;
        break;
      }
      case 'bossWarn': { const v = this.enemies.get(ev.id); if (v) v.casting = 0.001; v && (v.castDur = ev.dur); break; }
      case 'reveal': { const v = this.enemies.get(ev.id); if (v) v.revealedAge = 0; break; }
      case 'turnBack': { const v = this.enemies.get(ev.id); if (v) v.turned = 0.9; break; }
      case 'restore': break;
      default:
    }
  }

  update(game, dt, t, ambient = dt) {
    this.updateTowers(game, dt, t, ambient);
    this.updateEnemies(game, dt, t);
    this.updateProps(game, dt, t);
    this.updateDying(dt);
  }

  updateTowers(game, dt, t, ambient = dt) {
    const alive = new Set();
    for (const tw of game.towers) {
      alive.add(tw.id);
      let v = this.towers.get(tw.id);
      if (!v) v = this.addTower(tw, game, { instant: true });
      // construction plays on the frame clock so devices placed while paused still appear
      v.age += dt || ambient; v.attackAge += dt; v.hitAge += dt; v.skillAge += dt;
      v.flash = Math.max(0, v.flash - dt * 4);
      const g = v.model.group;
      if (v.onLink && !game.enemies.some((e) => e.blockedBy === tw.id)) {
        const want = this.linkFacing(game, tw.tile);
        let d = want - g.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        g.rotation.y += d * Math.min(1, dt * 6);
      }
      // materialise on deployment
      const appear = Math.min(1, v.age / 0.6);
      v.model.mat.userData.u.uDissolve.value = appear < 1 ? (1 - appear) * 0.95 : 0;
      g.position.y = this.towerBaseY(tw.tile) + (appear < 1 ? (1 - appear) * (1 - appear) * 0.9 : 0);
      const u = v.model.mat.userData.u;
      u.uFlash.value = v.flash * 0.75;
      u.uFlashColor.value.set(tw.encT > 0 ? 0xff4d9a : 0xffffff);
      const hpRatio = tw.maxHp ? tw.hp / tw.maxHp : 0;
      if (tw.encT > 0) u.uTint.value.setRGB(0.55, 0.3, 0.5);
      else if (hpRatio < 0.35) u.uTint.value.setRGB(1, 0.62, 0.55);
      else u.uTint.value.setRGB(1, 1, 1);
      let aim = null;
      if (tw.aim && v.attackAge < 2.5) aim = Math.atan2(tw.aim.x - tw.x, tw.aim.z - tw.z);
      let healYaw = null;
      if (tw.healing.length) {
        const o = game.towerById(tw.healing[0]);
        if (o) healYaw = Math.atan2(o.x - tw.x, o.z - tw.z) - g.rotation.y;
      }
      v.model.update(dt, t, {
        id: tw.id, age: v.age, attackAge: v.attackAge, hitAge: v.hitAge, skillAge: v.skillAge, hp: hpRatio,
        encrypted: tw.encT > 0, wreck: tw.wreckT > 0, facing: v.model.facing ?? 0, aim: aim, cooldown: Math.max(0, tw.cd),
        healing: tw.healing.length > 0, healYaw,
      });
      // status dressing
      this.toggle(v, 'cage', tw.encT > 0, () => makeLockCage(), (cage) => {
        cage.position.y = 0.7;
        cage.rotation.y += dt * 1.6;
        cage.userData.lock.position.y = v.model.height - 0.3 + Math.sin(t * 3) * 0.06;
      });
      this.toggle(v, 'shield', tw.shield > 0, () => new THREE.Mesh(shieldGeo, makeHexShield(0x6fd8ff, { opacity: 0.55, scale: 4.5, fill: 0.02 })), (s) => {
        const k = 1 + Math.sin(t * 4) * 0.02;
        s.scale.set(1.05 * k, (v.model.height * 0.62 + 0.3) * k, 1.05 * k);
        s.position.y = 0.5;
        s.material.uniforms.uHit.value = v.hitAge < 0.25 ? 0.7 : 0;
      });
      // damage smoke and sparks
      if (hpRatio < 0.55 && dt > 0) {
        v.smoke -= dt;
        if (v.smoke <= 0) {
          v.smoke = 0.08 + hpRatio * 0.35;
          this.fx.damageSmoke(g.position.x, g.position.y + v.model.height * 0.5, g.position.z, hpRatio);
        }
      }
    }
    for (const id of [...this.towers.keys()]) if (!alive.has(id)) this.removeTowerView(id, 'removed');
  }

  updateEnemies(game, dt, t) {
    const alive = new Set();
    for (const e of game.enemies) {
      alive.add(e.id);
      let v = this.enemies.get(e.id);
      if (!v) v = this.addEnemy(e);
      v.age += dt; v.attackAge += dt; v.hitAge += dt; v.revealedAge += dt;
      v.flash = Math.max(0, v.flash - dt * 5);
      if (v.casting > 0) { v.casting = Math.min(1, v.casting + dt / (v.castDur || 2)); if (v.casting >= 1) v.casting = 0; }
      const dist = Math.hypot(e.x - v.lastX, e.z - v.lastZ);
      v.lastX = e.x; v.lastZ = e.z;
      const moving = dt > 0 && dist / dt > 0.08;
      v.phase += dist > 0 ? Math.min(dist, 0.1) : dt * 0.06;
      this.placeEnemy(v, e, dt > 0 ? 1 - Math.exp(-dt * 16) : 0);
      const g = v.model.group;
      g.position.copy(v.pos);
      // face the thing being attacked, otherwise the direction of travel
      let want = e.heading;
      const blocker = e.blockedBy ? game.towerById(e.blockedBy) : null;
      if (blocker) want = Math.atan2(blocker.x - e.x, blocker.z - e.z);
      else if (e.slamming && e.seek) want = Math.atan2((e.seek.node % this.grid.W) - e.x, ((e.seek.node / this.grid.W) | 0) - e.z);
      if (v.heading == null) v.heading = want;
      let d = want - v.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      v.heading += d * Math.min(1, dt * 10);
      g.rotation.y = v.heading;
      // materialise at the gateway
      const appear = Math.min(1, v.age / (v.boss ? 1.8 : 0.45));
      const hidden = e.type === 'boss_shadow' && game.isHidden(e);
      v.stealth = (v.stealth || 0) + ((hidden ? 1 : 0) - (v.stealth || 0)) * Math.min(1, dt * 4);
      for (const m of v.model.mats) {
        const u = m.userData.u;
        const base = appear < 1 ? (1 - appear) * 0.96 : 0;
        const veil = v.stealth * (0.4 + Math.sin(t * 2.3) * 0.06);
        if (e.type !== 'trojan' || m === v.model.mats[0]) u.uDissolve.value = Math.max(base, veil);
        else u.uDissolve.value = base;
        u.uFlash.value = v.flash;
        u.uTint.value.setRGB(1, 1, 1);
        if (e.trapT > 0) u.uTint.value.setRGB(1.0, 0.85, 0.45);
        else if (e.slowT > 0) u.uTint.value.setRGB(0.6, 0.95, 1.1);
        if (e.boss && e.armor) u.uTint.value.multiplyScalar(1.05);
        u.uDissolveColor.value.set(v.stealth > 0.3 ? 0x9a3cff : 0x6ff0ff);
      }
      v.model.update(dt, t, {
        id: e.id, phase: v.phase, moving, blocked: !!e.blockedBy, attackAge: v.attackAge, hitAge: v.hitAge,
        revealed: e.revealed, revealedAge: v.revealedAge, bossPhase: e.phase || 1, casting: v.casting,
      });
      const sc = v.model.scale || 1;
      const r = v.model.radius / sc, mh = v.model.height / sc;
      this.toggle(v, 'shield', e.shield > 0, () => new THREE.Mesh(shieldGeo, makeHexShield(0xffb02a, { opacity: 0.7, scale: 4, fill: 0.03 })), (s) => {
        const k = r * (1.02 + Math.sin(t * 5 + e.id) * 0.03);
        s.scale.set(k, k * 0.9, k);
        s.position.y = mh * 0.4;
        s.material.uniforms.uHit.value = v.hitAge < 0.2 ? 0.8 : 0;
      });
      this.toggle(v, 'trap', e.trapT > 0, () => new THREE.Mesh(trapGeo, new THREE.MeshBasicMaterial({ color: 0xffc83a, wireframe: true, transparent: true, opacity: 0.9, toneMapped: false })), (s) => {
        s.scale.set(r * 1.05, mh * 0.9, r * 1.05);
        s.position.y = mh * 0.4;
        s.rotation.y = t * 1.5 - g.rotation.y;
      });
      this.toggle(v, 'slow', e.slowT > 0, () => new THREE.Mesh(ringGeo, makeGlow(0x5affc8, { opacity: 0.75 })), (s) => {
        s.rotation.x = -Math.PI / 2;
        s.position.y = (0.06 - (e.flying ? 0 : e.def.height)) / sc;
        s.scale.setScalar(r * (1.1 + Math.sin(t * 6) * 0.1));
      });
      this.toggle(v, 'tag', e.tagT > 0, () => new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 4, 4), makeGlow(0xffa23a, { opacity: 0.95, depthTest: false })), (s) => {
        s.position.y = mh + 0.28 + Math.sin(t * 5 + e.id) * 0.05;
        s.rotation.y = t * 3;
        s.renderOrder = 20;
      });
      // a ground shadow marker under flyers keeps their height readable
      this.toggle(v, 'drop', e.flying, () => {
        const grp = new THREE.Group();
        const disc = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 20), makeGlow(0xff4fd8, { opacity: 0.7 }));
        disc.rotation.x = -Math.PI / 2;
        const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true), makeGlow(0xff4fd8, { opacity: 0.35 }));
        line.position.y = 0.5;
        grp.add(disc, line);
        grp.userData.line = line;
        return grp;
      }, (s) => {
        const h = v.pos.y / sc;
        s.position.y = -h + 0.08;
        s.userData.line.scale.y = h;
        s.userData.line.position.y = h / 2;
      });
    }
    for (const [id, v] of [...this.enemies]) {
      if (!alive.has(id)) {
        this.enemies.delete(id);
        this.group.remove(v.model.group);
      }
    }
  }

  toggle(view, key, on, make, update) {
    let obj = view.extras[key];
    if (on && !obj) {
      obj = make();
      view.extras[key] = obj;
      view.model.group.add(obj);
    }
    if (obj) {
      obj.visible = on;
      if (on) update(obj);
    }
  }

  updateProps(game, dt, t) {
    const seen = new Set();
    for (const iso of game.isolators) {
      seen.add(iso.id);
      let v = this.isolators.get(iso.id);
      if (!v) {
        v = createIsolator(this.roadDirs(iso.tile));
        v.group.position.copy(this.world(iso.x, iso.z, 0.06));
        this.group.add(v.group);
        this.isolators.set(iso.id, v);
      }
      v.update(dt, t, iso.hp / iso.maxHp, iso.t / iso.dur);
    }
    for (const [id, v] of [...this.isolators]) if (!seen.has(id)) { this.group.remove(v.group); this.isolators.delete(id); }

    const live = new Set();
    for (const h of game.holes) {
      live.add(h.id);
      let v = this.hazards.get(h.id);
      if (!v) {
        v = createHazard(h.kind, h.tiles.map((i) => this.world(i % this.grid.W, (i / this.grid.W) | 0)));
        this.group.add(v.group);
        this.hazards.set(h.id, v);
      }
      v.update(dt, t, h.t, h.dur);
    }
    for (const [id, v] of [...this.hazards]) if (!live.has(id)) { this.group.remove(v.group); this.hazards.delete(id); }
  }

  updateDying(dt) {
    const keep = [];
    for (const d of this.dying) {
      d.t += dt;
      const u = Math.min(1, d.t / d.dur);
      for (const m of d.mats) {
        m.userData.u.uDissolve.value = u;
        m.userData.u.uFlash.value = Math.max(0, 0.9 - u * 3);
        if (d.tower && !d.removed) m.userData.u.uDissolveColor.value.set(0xff5a3a);
      }
      if (d.boss) {
        d.obj.position.y = d.baseY + Math.sin(d.t * 40) * 0.05 * (1 - u) - u * 0.3;
        d.obj.rotation.z = Math.sin(d.t * 23) * 0.08 * (1 - u);
      } else if (d.tower) {
        d.obj.scale.y = d.removed ? 1 - u * 0.7 : 1 - u * 0.4;
        if (!d.removed) d.obj.rotation.z = u * 0.2;
      } else {
        if (d.leak) { d.obj.scale.setScalar(1 - u * 0.8); d.obj.position.y = d.baseY + u * 0.7; } else d.obj.position.y = d.baseY + u * 0.12;
      }
      if (u >= 1) this.group.remove(d.obj);
      else keep.push(d);
    }
    this.dying = keep;
  }

  /** Data the HP bar / status layer needs, in world space. */
  barData(game) {
    const out = [];
    for (const tw of game.towers) {
      const v = this.towers.get(tw.id);
      if (!v) continue;
      const g = v.model.group.position;
      out.push({ x: g.x, y: g.y + v.model.height + 0.14, z: g.z, hp: tw.hp / tw.maxHp, shield: tw.shield > 0 ? tw.shield / 180 : 0, kind: 'tower', size: 1.15, encrypted: tw.encT > 0, wreck: tw.wreckT > 0, level: tw.level });
    }
    for (const e of game.enemies) {
      const v = this.enemies.get(e.id);
      if (!v) continue;
      const g = v.model.group.position;
      const damaged = e.hp < e.maxHp || e.shield > 0 || e.boss;
      if (!damaged) continue;
      out.push({ x: g.x, y: g.y + v.model.height + 0.1, z: g.z, hp: e.hp / e.maxHp, shield: e.shield > 0 ? e.shield / (e.shieldMax || 1) : 0, kind: e.boss ? 'boss' : 'enemy', size: e.boss ? 2.8 : e.def.weight >= 3 ? 1.0 : 0.72 });
    }
    for (const iso of game.isolators) {
      const p = this.world(iso.x, iso.z, 1.45);
      out.push({ x: p.x, y: p.y, z: p.z, hp: iso.hp / iso.maxHp, shield: 0, kind: 'tower', size: 1.0 });
    }
    return out;
  }

  /** World position of a tower's weapon, for projectiles and beams. */
  muzzle(id) {
    const v = this.towers.get(id);
    if (!v) return null;
    v.model.group.updateMatrixWorld(true);
    const m = v.model.muzzle();
    if (v.model.yaw) return m;               // interceptor already returns world space
    return m.add(v.model.group.position);
  }

  enemyPosition(id) {
    const v = this.enemies.get(id);
    if (!v) return null;
    return new THREE.Vector3(v.model.group.position.x, v.model.group.position.y + v.model.height * 0.42, v.model.group.position.z);
  }

  towerPosition(id, y = 0.8) {
    const v = this.towers.get(id);
    if (!v) return null;
    const p = v.model.group.position;
    return new THREE.Vector3(p.x, p.y + y, p.z);
  }
}
