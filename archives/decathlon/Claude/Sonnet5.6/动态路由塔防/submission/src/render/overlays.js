// Information layer: routes and previews, ranges, node state, boss warnings,
// block links, health bars and status icons.
import * as THREE from 'three';
import { DIRS, isRoadType } from '../sim/routing.js';
import { TOWERS } from '../sim/data.js';
import { TILE, ROUTE_COLORS, ROUTE_CSS } from './themes.js';
import { tileWorld } from './terrain.js';
import { makeGlow, clock } from './materials.js';
import { textTexture, FONT_UI, FONT_NUM, roundRect } from './textsprite.js';

const MAX_BARS = 260;

// ------------------------------------------------------------------ helpers
function hudSprite(tex, px) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, sizeAttenuation: false }));
  s.userData.px = px;
  s.userData.aspect = tex.userData.w / tex.userData.h;
  return s;
}

/** Offset polyline along tile centres, mitred at corners. */
function routePoints(grid, route, offset) {
  const c = route.map((i) => tileWorld(grid, i % grid.W, (i / grid.W) | 0));
  const n = [];
  for (let i = 0; i + 1 < c.length; i++) {
    const d = c[i + 1].clone().sub(c[i]).normalize();
    n.push(new THREE.Vector3(-d.z, 0, d.x));
  }
  return c.map((p, i) => {
    const a = n[Math.max(0, i - 1)] || new THREE.Vector3(1, 0, 0);
    const b = n[Math.min(n.length - 1, i)] || a;
    const m = a.clone().add(b).divideScalar(Math.max(0.3, 1 + a.dot(b)));
    return { p: p.clone().addScaledVector(m, offset), m };
  });
}

function ribbonGeometry(pts, width, y) {
  const pos = [], uv = [], idx = [];
  let len = 0;
  pts.forEach((q, i) => {
    if (i) len += q.p.distanceTo(pts[i - 1].p);
    for (const s of [-1, 1]) {
      pos.push(q.p.x + q.m.x * s * width / 2, y, q.p.z + q.m.z * s * width / 2);
      uv.push(len, s < 0 ? 0 : 1);
    }
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.userData.len = len;
  return g;
}

// style: 0 live route, 1 preview, 2 abandoned route
function ribbonMaterial(color, style) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: clock, uOpacity: { value: 1 }, uLen: { value: 1 }, uStyle: { value: style }, uBoost: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime, uOpacity, uLen, uStyle, uBoost; varying vec2 vUv;
      void main(){
        float across = abs(vUv.y - 0.5) * 2.0;
        float ends = smoothstep(0.1, 0.9, vUv.x) * smoothstep(0.1, 0.9, uLen - vUv.x);
        vec3 col = uColor; float a;
        if (uStyle < 0.5) {
          float f = fract((vUv.x - uTime * 1.25) / 1.05 + across * 0.26);
          float chev = smoothstep(0.0, 0.07, f) * smoothstep(0.46, 0.38, f) * smoothstep(1.0, 0.75, across);
          float core = smoothstep(0.42, 0.2, across);
          a = max(chev * 0.95, core * 0.34);
          col = mix(uColor, vec3(1.0), chev * 0.22 + uBoost * 0.55 * step(0.5, fract(uTime*5.0)));
          a = min(1.0, a + uBoost * 0.35 * core);
        } else if (uStyle < 1.5) {
          float f = fract((vUv.x - uTime * 2.2) / 0.72);
          float dash = smoothstep(0.0, 0.08, f) * smoothstep(0.66, 0.58, f);
          float rim = smoothstep(0.55, 0.68, across) * smoothstep(1.0, 0.9, across);
          a = max(dash * step(across, 0.55), rim * 0.95);
          col = mix(uColor, vec3(1.0), rim * 0.92);
        } else {
          float f = fract(vUv.x / 0.5);
          a = step(f, 0.45) * smoothstep(0.8, 0.5, across) * 0.75;
          col = mix(uColor, vec3(0.55, 0.58, 0.68), 0.65);
        }
        gl_FragColor = vec4(col, a * uOpacity * ends);
      }`,
  });
}

// shape: 0 disc, 1 rectangle zone with chevrons, 2 hazard square
function areaMaterial(color, shape) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: clock, uSize: { value: new THREE.Vector2(1, 1) }, uShape: { value: shape }, uAlpha: { value: 1 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime, uShape, uAlpha; uniform vec2 uSize; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * uSize;
        float a = 0.0;
        if (uShape < 0.5) {
          float r = length(p), R = uSize.x * 0.5;
          if (r > R) discard;
          float edge = smoothstep(R - 0.14, R - 0.06, r);
          float ang = atan(p.y, p.x);
          float tick = step(0.5, fract(ang * 6.366 + uTime * 0.35)) * smoothstep(R - 0.34, R - 0.26, r) * smoothstep(R - 0.14, R - 0.2, r);
          float sweep = pow(fract(ang / 6.2831 - uTime * 0.22), 6.0) * 0.09;
          a = 0.055 + edge * 0.8 + tick * 0.45 + sweep;
        } else if (uShape < 1.5) {
          vec2 d = uSize * 0.5 - abs(p);
          float edge = 1.0 - smoothstep(0.04, 0.12, min(d.x, d.y));
          float f = fract((-p.y - uTime * 1.6) / 1.1 + abs(p.x) * 0.45);
          float chev = step(f, 0.18) * step(abs(p.x), uSize.x * 0.5 - 0.3);
          a = 0.12 + edge * 0.8 + chev * 0.3;
        } else {
          vec2 d = uSize * 0.5 - abs(p);
          float edge = 1.0 - smoothstep(0.06, 0.16, min(d.x, d.y));
          float stripe = step(0.55, fract((p.x + p.y) * 1.6 - uTime * 1.2));
          a = 0.12 + edge * 0.8 + stripe * 0.2;
        }
        gl_FragColor = vec4(uColor, a * uAlpha);
      }`,
  });
}

function iconTexture(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  const color = { encrypted: '#ff5fb4', slow: '#6affd2', trapped: '#ffd04a', tagged: '#ffa23a', stealth: '#c99aff', wreck: '#ff6a5a', warn: '#ff5a6a' }[kind];
  g.fillStyle = 'rgba(7,12,28,0.92)';
  g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill();
  g.strokeStyle = color; g.lineWidth = 6; g.stroke();
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 8; g.fillStyle = color;
  if (kind === 'encrypted') {
    g.beginPath(); g.arc(48, 38, 13, Math.PI, 0); g.lineTo(61, 48); g.moveTo(35, 38); g.lineTo(35, 48); g.stroke();
    roundRect(g, 27, 46, 42, 28, 5); g.fill();
    g.fillStyle = '#070c1c'; g.fillRect(44, 54, 8, 12);
  } else if (kind === 'slow') {
    for (const y of [28, 46, 64]) { g.beginPath(); g.moveTo(30, y - 4); g.lineTo(48, y + 8); g.lineTo(66, y - 4); g.stroke(); }
  } else if (kind === 'trapped') {
    g.lineWidth = 6;
    for (const x of [32, 48, 64]) { g.beginPath(); g.moveTo(x, 24); g.lineTo(x, 72); g.stroke(); }
    for (const y of [28, 68]) { g.beginPath(); g.moveTo(26, y); g.lineTo(70, y); g.stroke(); }
  } else if (kind === 'tagged') {
    g.beginPath(); g.arc(48, 48, 18, 0, 7); g.stroke();
    for (const [a, b, x, y] of [[48, 16, 48, 32], [48, 80, 48, 64], [16, 48, 32, 48], [80, 48, 64, 48]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); }
  } else if (kind === 'stealth') {
    g.beginPath(); g.moveTo(22, 48); g.quadraticCurveTo(48, 20, 74, 48); g.quadraticCurveTo(48, 76, 22, 48); g.stroke();
    g.beginPath(); g.moveTo(28, 70); g.lineTo(68, 26); g.stroke();
  } else if (kind === 'wreck') {
    g.beginPath(); g.moveTo(30, 30); g.lineTo(66, 66); g.moveTo(66, 30); g.lineTo(30, 66); g.stroke();
  } else {
    g.beginPath(); g.moveTo(48, 24); g.lineTo(48, 52); g.stroke();
    g.beginPath(); g.arc(48, 70, 6, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData = { w: 96, h: 96 };
  return t;
}

/** Row of coloured entry letters, e.g. which ingresses reach a core. */
function lettersTexture(prefix, keys, suffix) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `700 40px ${FONT_UI}`;
  g.font = font;
  const pw = prefix ? g.measureText(prefix).width + 14 : 0;
  const sw = suffix ? g.measureText(suffix).width + 8 : 0;
  c.width = Math.ceil(pw + keys.length * 52 + sw + 28);
  c.height = 64;
  g.fillStyle = 'rgba(6,12,28,0.86)';
  roundRect(g, 1, 1, c.width - 2, 62, 14); g.fill();
  g.textBaseline = 'middle';
  let x = 14;
  g.font = font;
  if (prefix) { g.fillStyle = '#cfe4ff'; g.fillText(prefix, x, 34); x += pw; }
  for (const k of keys) {
    g.fillStyle = ROUTE_CSS[k];
    roundRect(g, x + 2, 10, 44, 44, 10); g.fill();
    g.fillStyle = '#06101f'; g.font = `800 32px ${FONT_NUM}`; g.textAlign = 'center';
    g.fillText(k, x + 24, 34);
    g.textAlign = 'left'; g.font = font;
    x += 52;
  }
  if (suffix) { g.fillStyle = keys.length === 1 ? ROUTE_CSS[keys[0]] : '#cfe4ff'; g.fillText(suffix, x + 6, 34); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData = { w: c.width, h: c.height };
  return t;
}

const CORE_CSS = {
  enterprise: { X: '#6fe6ff' },
  backbone: { X: '#6fe6ff', Y: '#ff8ad8' },
  industrial: { X: '#ffa53a', Y: '#7dff9c' },
};

function signTexture({ badge, title, sub, color, lead, keys }) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const tf = `700 40px ${FONT_UI}`, sf = `600 27px ${FONT_UI}`;
  g.font = tf;
  const tw = g.measureText(title).width;
  g.font = sf;
  const sw = g.measureText(sub).width;
  const left = badge ? 92 : 24;
  const right = lead ? Math.max(1, keys.length) * 46 + 82 : 24;
  c.width = Math.ceil(left + Math.max(tw, sw) + right);
  c.height = 104;
  g.fillStyle = 'rgba(5,11,26,0.88)';
  roundRect(g, 2, 2, c.width - 4, 100, 14); g.fill();
  g.strokeStyle = color; g.lineWidth = 3;
  roundRect(g, 2, 2, c.width - 4, 100, 14); g.stroke();
  g.textBaseline = 'middle';
  if (badge) {
    g.fillStyle = color;
    roundRect(g, 14, 18, 66, 68, 10); g.fill();
    g.fillStyle = '#06101f'; g.font = `800 46px ${FONT_NUM}`; g.textAlign = 'center';
    g.fillText(badge, 47, 54);
  }
  g.textAlign = 'left';
  g.fillStyle = '#f1f8ff'; g.font = tf; g.fillText(title, left, 36);
  g.fillStyle = color; g.font = sf; g.fillText(sub, left, 75);
  if (lead) {
    let x = c.width - right + 16;
    g.fillStyle = '#9fbbe0'; g.font = sf; g.fillText(lead, x, 53);
    x += 60;
    if (!keys.length) { g.fillText('—', x, 53); }
    for (const k of keys) {
      g.fillStyle = ROUTE_CSS[k];
      roundRect(g, x, 33, 40, 40, 8); g.fill();
      g.fillStyle = '#06101f'; g.font = `800 28px ${FONT_NUM}`; g.textAlign = 'center';
      g.fillText(k, x + 20, 54);
      g.textAlign = 'left';
      x += 46;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData = { w: c.width, h: c.height };
  return t;
}

export class OverlayLayer {
  constructor(scene, map, grid, hud) {
    this.scene = scene;
    this.hud = hud;
    this.map = map;
    this.grid = grid;
    this.group = new THREE.Group();
    scene.add(this.group);
    const keys = Object.keys(grid.entries);
    this.offsets = keys.length === 3 ? { A: -0.36, B: 0.36, C: 0 } : { A: -0.24, B: 0.24, C: 0 };
    this.routes = {};
    this.ghosts = [];
    this.changeTags = [];
    this.preview = null;
    this.previewObjs = [];
    this.sealed = [];
    this.warnings = [];
    this.attackLines = [];
    this.downViews = new Map();
    this.airLanes = new Map();
    this.ranges = [];
    this.pixelScale = 1;
    this.viewport = { w: 1280, h: 720 };
    this.icons = {};
    this.iconPool = [];
    this.badgeTex = {};
    this.chips = {};
    this.initBars();
    this.initLinks();
    this.initPlacement();
    this.initSelection();
    this.terrain = null;
    this.nodeExtras = new Map();
    this.showRoutes = true;
  }

  setViewport(w, h) { this.viewport = { w, h }; this.pixelScale = Math.max(0.7, h / 1080); }

  tilePos(tile, y = 0) {
    const p = tileWorld(this.grid, tile % this.grid.W, (tile / this.grid.W) | 0);
    p.y = y;
    return p;
  }

  disposeMesh(m) {
    m.parent?.remove(m);
    m.geometry?.dispose();
    m.material?.dispose();
  }

  // ------------------------------------------------------------ routes
  buildRoute(key, route, style, y) {
    const g = new THREE.Group();
    if (route.length < 2) return g;
    const pts = routePoints(this.grid, route, this.offsets[key]);
    const geo = ribbonGeometry(pts, style === 1 ? 0.5 : 0.32, y);
    const mesh = new THREE.Mesh(geo, ribbonMaterial(ROUTE_COLORS[key], style));
    mesh.material.uniforms.uLen.value = geo.userData.len;
    mesh.renderOrder = style === 1 ? 5 : 3;
    g.add(mesh);
    g.userData.ribbon = mesh;
    return g;
  }

  badge(key) {
    if (!this.badgeTex[key]) this.badgeTex[key] = lettersTexture('', [key], '');
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.badgeTex[key], transparent: true, depthWrite: false, toneMapped: false }));
    s.scale.set(0.52, 0.42, 1);
    s.renderOrder = 6;
    return s;
  }

  syncRoutes(game) {
    let changed = false;
    Object.entries(game.routes).forEach(([key, route], k) => {
      const sig = route.join();
      let v = this.routes[key];
      if (v && v.sig === sig) return;
      if (v) this.removeRoute(v);
      const group = this.buildRoute(key, route, 0, 0.135);
      const pts = routePoints(this.grid, route, this.offsets[key]);
      for (let i = 2 + k; i < pts.length - 1; i += 4) {
        const s = this.badge(key);
        s.position.set(pts[i].p.x, 0.42, pts[i].p.z);
        group.add(s);
      }
      this.group.add(group);
      v = this.routes[key] = { sig, group, route: route.slice(), boost: v ? 1 : 0 };
      changed = true;
    });
    if (changed) this.syncChips(game);
  }

  removeRoute(v) {
    this.group.remove(v.group);
    v.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } else if (o.isSprite) o.material.dispose(); });
  }

  /** Signboards: "[A] 门户网站 → 核心数据库" at each ingress, "核心数据库 ← [A][B]" at each core. */
  syncChips(game) {
    const exitKey = (tile) => Object.entries(this.grid.exits).find(([, t]) => t === tile)?.[0];
    const card = (id, spec, pos) => {
      const old = this.chips[id];
      if (old) {
        if (old.userData.sig === JSON.stringify(spec)) return;
        this.hud.remove(old); old.material.map.dispose(); old.material.dispose();
      }
      const s = hudSprite(signTexture(spec), 44);
      s.userData.sig = JSON.stringify(spec);
      s.position.copy(pos);
      s.renderOrder = 31;
      this.hud.add(s);
      this.chips[id] = s;
    };
    for (const [k, tile] of Object.entries(this.grid.exits)) {
      const keys = Object.entries(game.routes).filter(([, r]) => r[r.length - 1] === tile).map(([key]) => key);
      card(`x${k}`, { title: this.map.exits[k].name, sub: `CORE ${k} · ${this.map.exits[k].tag}`, color: CORE_CSS[this.map.theme][k] || '#6fe6ff', lead: '来路', keys }, this.tilePos(tile, 4.5));
    }
    for (const [k, tile] of Object.entries(this.grid.entries)) {
      const r = game.routes[k];
      const x = exitKey(r[r.length - 1]);
      card(`e${k}`, { badge: k, title: this.map.entries[k].name, sub: `→ ${x ? this.map.exits[x].name : '—'}`, color: ROUTE_CSS[k], keys: [] }, this.tilePos(tile, 3.0));
    }
  }

  setPreview(preview) {
    const sig = preview ? JSON.stringify(preview.changed.map((k) => [k, preview.routes[k]])) : '';
    if (sig === this.previewSig) return;
    this.previewSig = sig;
    for (const o of this.previewObjs) {
      o.parent?.remove(o);
      o.traverse((m) => { m.geometry?.dispose?.(); if (m.material) m.material.dispose(); });
    }
    this.previewObjs = [];
    this.preview = preview && preview.changed.length ? preview : null;
    if (!this.preview) return;
    for (const key of this.preview.changed) {
      const route = this.preview.routes[key];
      const g = this.buildRoute(key, route, 1, 0.22);
      this.group.add(g);
      this.previewObjs.push(g);
      const old = this.routes[key]?.route || [];
      let i = 0;
      while (i < route.length - 1 && old[i] === route[i]) i++;
      const end = Object.entries(this.grid.exits).find(([, t]) => t === route[route.length - 1])?.[0];
      const tag = hudSprite(lettersTexture('预览', [key], `→ ${end ? this.map.exits[end].name : ''}`), 30);
      tag.position.copy(this.tilePos(route[Math.min(route.length - 1, i + 1)], 1.5 + this.previewObjs.length * 0.18));
      tag.renderOrder = 33;
      this.hud.add(tag);
      this.previewObjs.push(tag);
    }
  }

  setSealed(list) {
    for (const s of this.sealed) { this.disposeMesh(s.mesh); this.hud.remove(s.tag); s.tag.material.map.dispose(); s.tag.material.dispose(); }
    this.sealed = [];
    if (!list) return;
    for (const item of list) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), areaMaterial(0xff2a48, 2));
      mesh.material.uniforms.uSize.value.set(2, 2);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.copy(this.tilePos(item.tile, 0.3));
      mesh.renderOrder = 6;
      this.group.add(mesh);
      const text = item.kind === 'entry' ? `入口 ${item.key} 将被封死` : item.kind === 'enemy' ? '该进程将无路可走' : '节点被进程占用';
      const tex = textTexture(text, { size: 40, color: '#ffffff', bg: 'rgba(150,10,40,0.92)', border: '#ff8090', weight: 700 });
      const tag = hudSprite(tex, 34);
      tag.position.copy(this.tilePos(item.tile, 1.5));
      tag.renderOrder = 34;
      this.hud.add(tag);
      this.sealed.push({ mesh, tag, t: 2.6 });
    }
  }

  // ------------------------------------------------------------ events
  handle(ev, game) {
    if (ev.type === 'reroute') {
      for (const c of ev.changes) {
        const ghost = this.buildRoute(c.entry, c.from, 2, 0.12);
        this.group.add(ghost);
        this.ghosts.push({ group: ghost, t: 0, dur: 3.6 });
        let i = 0;
        while (i < c.to.length - 1 && c.from[i] === c.to[i]) i++;
        const tag = hudSprite(lettersTexture('路线变更', [c.entry], ''), 30);
        tag.position.copy(this.tilePos(c.to[Math.max(0, i - 1)], 1.3));
        // labels whose anchors are close are stacked in screen space so they never cover each other
        const stacked = this.changeTags.filter((q) => q.t < q.dur && q.s.position.distanceTo(tag.position) < 3.5).length;
        tag.center.set(0.5, 0.5 - stacked * 1.15);
        tag.renderOrder = 32;
        this.hud.add(tag);
        this.changeTags.push({ s: tag, t: 0, dur: 3.2 });
      }
    } else if (ev.type === 'bossWarn') {
      this.addWarning(ev);
    } else if (ev.type === 'enemyAttack' && ev.kind === 'ranged') {
      this.attackLines.push({ enemy: ev.id, tower: ev.to, t: 0, dur: 0.7 });
    } else if (ev.type === 'refused' && ev.seal && !ev.seal.ok) {
      this.setSealed([...ev.seal.sealed, ...ev.seal.occupied]);
    }
  }

  addWarning(ev) {
    const col = ev.kind === 'surge' ? 0xff6a20 : ev.kind === 'blackhole' ? 0xb060ff : 0xff2a48;
    const items = [];
    if (ev.kind === 'surge') {
      const R = (ev.radius || 1.3) * TILE;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), areaMaterial(col, 0));
      mesh.material.uniforms.uSize.value.set(R * 2, R * 2);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.copy(ev.tiles.length ? this.tilePos(ev.tiles[0], 0.32) : tileWorld(this.grid, ev.x, ev.z).setY(0.32));
      items.push(mesh);
    } else {
      for (const t of ev.tiles) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), areaMaterial(col, 2));
        mesh.material.uniforms.uSize.value.set(1.9, 1.9);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.copy(this.tilePos(t, 0.3));
        items.push(mesh);
      }
    }
    for (const m of items) { m.renderOrder = 7; this.group.add(m); }
    const name = ev.kind === 'surge' ? (ev.tiles.length ? '洪峰猛撞节点' : '洪峰震荡') : ev.kind === 'blackhole' ? '伪路由黑洞' : '链路即将锁死';
    const w = { items, name, t: 0, dur: ev.dur, id: ev.id, follow: ev.kind === 'surge' && !ev.tiles.length, tag: null, shown: -1, pos: items[0].position.clone() };
    this.warnings.push(w);
  }

  updateWarnings(game, dt) {
    this.warnings = this.warnings.filter((w) => {
      w.t += dt;
      const left = w.dur - w.t;
      const boss = w.id != null ? game.enemyById(w.id) : null;
      if (left <= 0 || (w.id != null && !boss)) {
        for (const m of w.items) this.disposeMesh(m);
        if (w.tag) { this.hud.remove(w.tag); w.tag.material.map.dispose(); w.tag.material.dispose(); }
        return false;
      }
      if (w.follow && boss) { const p = tileWorld(this.grid, boss.x, boss.z); w.items[0].position.set(p.x, 0.32, p.z); w.pos.copy(w.items[0].position); }
      const blink = 0.65 + 0.35 * Math.sin(w.t * (8 + 14 * (w.t / w.dur)));
      for (const m of w.items) m.material.uniforms.uAlpha.value = blink;
      const sec = Math.ceil(left * 2) / 2;
      if (sec !== w.shown) {
        w.shown = sec;
        if (w.tag) { this.hud.remove(w.tag); w.tag.material.map.dispose(); w.tag.material.dispose(); }
        w.tag = hudSprite(textTexture(`⚠ ${w.name}  ${sec.toFixed(1)}s`, { size: 40, color: '#ffffff', bg: 'rgba(120,20,30,0.9)', border: '#ff9a70', weight: 700 }), 36);
        w.tag.renderOrder = 35;
        this.hud.add(w.tag);
      }
      w.tag.position.set(w.pos.x, 2.6, w.pos.z);
      return true;
    });
  }

  // ------------------------------------------------------------ ranges
  /** list: [{shape:'circle'|'zone'|'square', x, z (tile units), radius, dir, len, halfW, color}] */
  setRanges(list = []) {
    const sig = JSON.stringify(list);
    if (sig === this.rangeSig) return;
    this.rangeSig = sig;
    for (const m of this.ranges) this.disposeMesh(m);
    this.ranges = list.map((r) => {
      const color = r.color ?? 0x5ad8ff;
      let mesh;
      const p = tileWorld(this.grid, r.x, r.z);
      const y = r.y ?? 0.69;
      if (r.shape === 'zone') {
        const [dx, dz] = DIRS[r.dir];
        const w = r.halfW * 2 * TILE, h = (r.len + 0.55) * TILE;
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), areaMaterial(color, 1));
        mesh.material.uniforms.uSize.value.set(w, h);
        mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz));
        const mid = ((r.len + 0.3 - 0.25) / 2) * TILE;
        mesh.position.set(p.x + dx * mid, y, p.z + dz * mid);
      } else if (r.shape === 'square') {
        const s = (r.radius * 2 + 1) * TILE;
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(s, s), areaMaterial(color, 2));
        mesh.material.uniforms.uSize.value.set(s, s);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(p.x, r.y ?? 0.25, p.z);
      } else {
        const d = r.radius * TILE * 2;
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(d, d), areaMaterial(color, 0));
        mesh.material.uniforms.uSize.value.set(d, d);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(p.x, y, p.z);
      }
      mesh.material.uniforms.uAlpha.value = r.alpha ?? 0.9;
      mesh.renderOrder = 4;
      this.group.add(mesh);
      return mesh;
    });
  }

  initPlacement() {
    const geo = new THREE.RingGeometry(0.98, 1.16, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2);
    this.slots = new THREE.InstancedMesh(geo, makeGlow(0x4affc8, { opacity: 0.6 }), 200);
    this.slots.count = 0;
    this.slots.frustumCulled = false;
    this.slots.renderOrder = 6;
    this.group.add(this.slots);
    this.hover = new THREE.Group();
    this.hoverMat = makeGlow(0x4affc8, { opacity: 0.72, depthTest: false });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9).rotateX(-Math.PI / 2), makeGlow(0x4affc8, { opacity: 0.16 }));
    this.hover.add(fill);
    this.hoverFill = fill;
    this.hover.add(this.brackets(this.hoverMat, 0.98));
    this.hover.visible = false;
    this.hover.renderOrder = 9;
    this.group.add(this.hover);
    this.dummy = new THREE.Object3D();
  }

  brackets(mat, half) {
    const g = new THREE.Group();
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.09), mat);
      a.position.set(sx * (half - 0.25), 0, sz * half);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.5), mat);
      b.position.set(sx * half, 0, sz * (half - 0.25));
      g.add(a, b);
    }
    return g;
  }

  tileY(tile) { return this.grid.type[tile] === 'platform' ? 0.68 : 0.17; }

  /** {valid:[tiles], hover:tile, ok:boolean} or null */
  setPlacement(spec) {
    const valid = spec?.valid || [];
    this.slots.count = valid.length;
    valid.forEach((t, i) => {
      this.dummy.position.copy(this.tilePos(t, this.tileY(t)));
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.slots.setMatrixAt(i, this.dummy.matrix);
    });
    this.slots.instanceMatrix.needsUpdate = true;
    if (spec && spec.hover >= 0 && this.grid.type[spec.hover] !== 'void') {
      this.hover.visible = true;
      this.hover.position.copy(this.tilePos(spec.hover, this.tileY(spec.hover) + 0.02));
      const col = spec.ok ? 0x4affc8 : 0xff3a55;
      this.hoverMat.color.set(col);
      this.hoverFill.material.color.set(col);
    } else this.hover.visible = false;
  }

  initSelection() {
    this.selMat = makeGlow(0x8fd8ff, { opacity: 0.6, depthTest: false });
    this.selTile = this.brackets(this.selMat, 1.0);
    this.selTile.visible = false;
    this.selRing = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 40, 1).rotateX(-Math.PI / 2), makeGlow(0x8fd8ff, { opacity: 0.6, depthTest: false }));
    this.selRing.visible = false;
    this.group.add(this.selTile, this.selRing);
    this.selection = null;
  }

  setSelection(sel) { this.selection = sel; }

  updateSelection(game, t, entities) {
    const s = this.selection;
    this.selTile.visible = false;
    this.selRing.visible = false;
    if (!s) return;
    if (s.enemyId != null) {
      const v = entities?.enemies.get(s.enemyId);
      if (!v) return;
      this.selRing.visible = true;
      this.selRing.position.copy(v.model.group.position);
      this.selRing.position.y += 0.1;
      this.selRing.scale.setScalar(v.model.radius * (1.1 + Math.sin(t * 5) * 0.08));
    } else if (s.tile >= 0) {
      this.selTile.visible = true;
      this.selTile.position.copy(this.tilePos(s.tile, this.tileY(s.tile) + 0.04));
      this.selTile.scale.setScalar(1.02 + Math.sin(t * 4) * 0.035);
    }
  }

  // ------------------------------------------------------------ node state
  syncNodes(game, t) {
    if (!this.terrain) return;
    for (const [tile, n] of this.terrain.nodes) {
      let x = this.nodeExtras.get(tile);
      if (!x) {
        const bars = new THREE.Group();
        const mat = areaMaterial(0xff3a55, 2);
        mat.uniforms.uSize.value.set(1.6, 0.34);
        DIRS.forEach(([dx, dz]) => {
          const px = (tile % this.grid.W) + dx, pz = ((tile / this.grid.W) | 0) + dz;
          if (px < 0 || pz < 0 || px >= this.grid.W || pz >= this.grid.H || !isRoadType(this.grid.type[pz * this.grid.W + px])) return;
          const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.34), mat);
          bar.rotation.set(-Math.PI / 2, 0, dx ? Math.PI / 2 : 0);
          bar.position.set(n.pos.x + dx * 1.12, 0.17, n.pos.z + dz * 1.12);
          bar.renderOrder = 6;
          bars.add(bar);
        });
        const arc = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.18, 48, 1, 0, Math.PI * 2), makeGlow(0xffc247, { opacity: 0.95, additive: false }));
        arc.rotation.x = -Math.PI / 2;
        arc.position.set(n.pos.x, 0.19, n.pos.z);
        this.group.add(bars, arc);
        x = { bars, mat, arc, arcStep: -1 };
        this.nodeExtras.set(tile, x);
      }
      const tower = game.towers.some((w) => w.tile === tile);
      const iso = game.isolators.some((w) => w.tile === tile);
      const hole = game.holes.some((h) => h.tiles.includes(tile));
      const cd = game.nodeCd.get(tile) || 0;
      const color = tower ? 0xff4d6a : iso ? 0x45d6ff : hole ? 0xb060ff : cd > 0 ? 0xffc247 : 0x3dffb0;
      n.ring.material.color.set(color);
      n.halo.material.color.set(color);
      n.halo.material.opacity = tower || iso ? 0.6 + Math.sin(t * 4) * 0.2 : 0.3;
      n.halo.rotation.z = Math.PI / 4 * 0 + (tower || iso ? 0 : Math.sin(t * 0.8 + tile) * 0.06);
      x.bars.visible = tower || iso;
      if (x.bars.visible) x.mat.uniforms.uColor.value.set(tower ? 0xff3a55 : 0x45d6ff);
      x.arc.visible = cd > 0 && !tower && !iso;
      if (x.arc.visible) {
        const step = Math.max(1, Math.ceil((cd / 8) * 48));
        if (step !== x.arcStep) {
          x.arcStep = step;
          x.arc.geometry.dispose();
          x.arc.geometry = new THREE.RingGeometry(0.98, 1.18, 48, 1, Math.PI / 2, (step / 48) * Math.PI * 2);
        }
      }
    }
  }

  // ------------------------------------------------------------ downgrade & air lanes
  syncDowngrades(game) {
    const live = new Set();
    for (const d of game.downgrades) {
      live.add(d.id);
      let v = this.downViews.get(d.id);
      if (!v) {
        const mat = areaMaterial(0xffa726, 2);
        mat.uniforms.uSize.value.set(1.96, 1.96);
        const g = new THREE.Group();
        for (const t of d.tiles) {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.96), mat);
          m.rotation.x = -Math.PI / 2;
          m.position.copy(this.tilePos(t, 0.125));
          m.renderOrder = 2;
          g.add(m);
        }
        this.group.add(g);
        v = { g, mat, tag: null, shown: -1 };
        this.downViews.set(d.id, v);
      }
      v.mat.uniforms.uAlpha.value = Math.min(1, d.t / 1.5) * 0.85;
      const sec = Math.ceil(d.t);
      if (sec !== v.shown) {
        v.shown = sec;
        if (v.tag) { this.hud.remove(v.tag); v.tag.material.map.dispose(); v.tag.material.dispose(); }
        v.tag = hudSprite(textTexture(`降级中 ${sec}s`, { size: 36, color: '#ffe0b0', bg: 'rgba(90,50,8,0.88)', border: '#ffa726' }), 27);
        v.tag.position.copy(this.tilePos(d.center, 1.15));
        this.hud.add(v.tag);
      }
    }
    for (const [id, v] of [...this.downViews]) {
      if (live.has(id)) continue;
      v.g.children.forEach((m) => m.geometry.dispose());
      v.mat.dispose();
      this.group.remove(v.g);
      if (v.tag) { this.hud.remove(v.tag); v.tag.material.map.dispose(); v.tag.material.dispose(); }
      this.downViews.delete(id);
    }
  }

  syncAirLanes(game) {
    const want = new Set();
    for (const e of game.enemies) if (e.flying) want.add(e.entry);
    for (const k of [game.waveIndex - 1, game.waveIndex]) {
      const f = game.forecast(k);
      if (!f || (k === game.waveIndex - 1 && game.waveState !== 'active')) continue;
      for (const [entry, types] of Object.entries(f)) if (types.hotspot) want.add(entry);
    }
    for (const key of want) {
      if (this.airLanes.has(key)) continue;
      const a = game.grid.entries[key];
      let best = null, bd = Infinity;
      for (const t of Object.values(game.grid.exits)) {
        const d = Math.hypot(game.tx(t) - game.tx(a), game.tz(t) - game.tz(a));
        if (d < bd) { bd = d; best = t; }
      }
      const h = 1.3 * TILE + 0.45;
      const pts = [this.tilePos(a, h), this.tilePos(best, h)];
      const len = pts[0].distanceTo(pts[1]);
      const dir = pts[1].clone().sub(pts[0]).normalize();
      const m = new THREE.Vector3(-dir.z, 0, dir.x);
      const geo = ribbonGeometry(pts.map((p) => ({ p, m })), 0.085, h);
      const mesh = new THREE.Mesh(geo, ribbonMaterial(0xff4fd8, 0));
      mesh.material.uniforms.uLen.value = len;
      mesh.material.uniforms.uOpacity.value = 0.42;
      this.group.add(mesh);
      const tag = hudSprite(lettersTexture('空中通道', [key], ''), 25);
      tag.position.lerpVectors(pts[0], pts[1], 0.42).y += 0.4;
      this.hud.add(tag);
      this.airLanes.set(key, { mesh, tag });
    }
    for (const [key, v] of [...this.airLanes]) {
      if (want.has(key)) continue;
      this.disposeMesh(v.mesh);
      this.hud.remove(v.tag); v.tag.material.map.dispose(); v.tag.material.dispose();
      this.airLanes.delete(key);
    }
  }

  // ------------------------------------------------------------ links
  initLinks() {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.links = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }), 420);
    this.links.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(420 * 3), 3);
    this.links.count = 0;
    this.links.frustumCulled = false;
    this.links.renderOrder = 9;
    this.group.add(this.links);
  }

  segment(n, a, b, width, color) {
    this.dummy.position.copy(a).add(b).multiplyScalar(0.5);
    this.dummy.scale.set(width, width, Math.max(0.01, a.distanceTo(b)));
    this.dummy.lookAt(b);
    this.dummy.updateMatrix();
    this.links.setMatrixAt(n, this.dummy.matrix);
    this.links.setColorAt(n, color);
  }

  updateLinks(game, dt, t, entities) {
    let n = 0;
    if (!entities) return;
    const amber = this.amber || (this.amber = new THREE.Color(0xffc24a));
    const red = this.red || (this.red = new THREE.Color(0xff2e55));
    const a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
    // who is holding whom: dashed amber tethers on the ground
    for (const tw of game.towers) {
      for (const id of tw.blocked) {
        const tp = entities.towerPosition(tw.id, 0), ep = entities.enemies.get(id)?.model.group.position;
        if (!tp || !ep || n > 400) continue;
        a.copy(ep).setY(0.2);
        b.copy(tp).setY(0.2);
        for (let i = 0; i < 3; i++) {
          p.lerpVectors(a, b, i / 3 + 0.04);
          q.lerpVectors(a, b, i / 3 + 0.22);
          this.segment(n++, p, q, 0.07, amber);
        }
      }
    }
    // ranged attacks: marching red line from attacker to target
    this.attackLines = this.attackLines.filter((l) => {
      l.t += dt;
      const from = entities.enemyPosition(l.enemy), to = entities.towerPosition(l.tower, 0.9);
      if (l.t >= l.dur || !from || !to) return false;
      const fade = 1 - l.t / l.dur;
      for (let i = 0; i < 8 && n < 410; i++) {
        const u = ((i + (l.t * 5) % 1) / 8);
        p.lerpVectors(from, to, u);
        q.lerpVectors(from, to, Math.min(1, u + 0.06));
        this.segment(n++, p, q, 0.055 * fade + 0.015, red);
      }
      return true;
    });
    this.links.count = n;
    this.links.instanceMatrix.needsUpdate = true;
    this.links.instanceColor.needsUpdate = true;
  }

  // ------------------------------------------------------------ bars & icons
  initBars() {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.barAnchor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 3), 3);
    this.barInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS * 4), 4);
    this.barFlag = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BARS), 1);
    geo.setAttribute('aAnchor', this.barAnchor);
    geo.setAttribute('aInfo', this.barInfo);
    geo.setAttribute('aFlag', this.barFlag);
    geo.instanceCount = 0;
    this.barUniforms = { uRes: { value: new THREE.Vector2(1280, 720) }, uScale: { value: 1 }, uTime: clock };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.barUniforms, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: /* glsl */`
        attribute vec3 aAnchor; attribute vec4 aInfo; attribute float aFlag;
        uniform vec2 uRes; uniform float uScale;
        varying vec2 vUv; varying vec4 vInfo; varying float vFlag; varying vec2 vPx;
        void main(){
          vec4 clip = projectionMatrix * viewMatrix * vec4(aAnchor, 1.0);
          float w = aInfo.z * uScale;
          float h = (aInfo.w > 1.5 ? 12.0 : aInfo.w < 0.5 ? 7.5 : 6.0) * uScale;
          clip.xy += vec2(position.x * w, position.y * h) / uRes * 2.0 * clip.w;
          vUv = position.xy + vec2(0.5, 0.0); vInfo = aInfo; vFlag = aFlag; vPx = vec2(w, h);
          gl_Position = clip;
        }`,
      fragmentShader: /* glsl */`
        uniform float uScale, uTime; varying vec2 vUv; varying vec4 vInfo; varying float vFlag; varying vec2 vPx;
        void main(){
          vec2 p = vUv * vPx;
          float bd = max(1.0, 1.4 * uScale);
          float kind = vInfo.w;
          vec3 col = kind < 0.5 ? vec3(0.62, 0.86, 1.0) : kind < 1.5 ? vec3(0.45, 0.1, 0.2) : vec3(1.0, 0.75, 0.4);
          float a = 0.95;
          if (p.x > bd && p.x < vPx.x - bd && p.y > bd && p.y < vPx.y - bd) {
            float u = (p.x - bd) / (vPx.x - 2.0 * bd);
            vec3 fill = kind < 0.5 ? (vInfo.x > 0.6 ? vec3(0.2, 0.95, 0.66) : vInfo.x > 0.3 ? vec3(1.0, 0.76, 0.2) : vec3(1.0, 0.28, 0.3))
                                   : vec3(1.0, 0.24, 0.46);
            if (vFlag > 0.5) fill = mix(vec3(0.95, 0.3, 0.75), vec3(0.45, 0.1, 0.4), step(0.5, fract((p.x + p.y) / (7.0 * uScale) - uTime)));
            col = u < vInfo.x ? fill * (0.82 + 0.3 * vUv.y) : vec3(0.05, 0.07, 0.13);
            if (u < vInfo.y && vUv.y > 0.5) col = kind < 0.5 ? vec3(0.55, 0.88, 1.0) : vec3(1.0, 0.7, 0.15);
            if (kind > 1.5) { float m = fract(u * 3.0); if (m < 0.012 && u > 0.05) col = vec3(1.0, 0.9, 0.7); }
            else if (kind < 0.5) { if (fract(u * 5.0) < 0.06 && u > 0.05) col *= 0.55; }
          } else col *= 0.55;
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.bars = new THREE.Mesh(geo, mat);
    this.bars.frustumCulled = false;
    this.bars.renderOrder = 25;
    this.hud.add(this.bars);
  }

  updateBars(game, entities) {
    if (!entities) return;
    const data = entities.barData(game);
    let n = 0;
    for (const d of data) {
      if (n >= MAX_BARS) break;
      this.barAnchor.setXYZ(n, d.x, d.y, d.z);
      const kind = d.kind === 'tower' ? 0 : d.kind === 'boss' ? 2 : 1;
      this.barInfo.setXYZW(n, Math.max(0, d.hp), Math.min(1, d.shield), kind === 2 ? 150 : 46 * d.size, kind);
      this.barFlag.setX(n, d.encrypted ? 1 : 0);
      n++;
    }
    this.bars.geometry.instanceCount = n;
    this.barAnchor.needsUpdate = this.barInfo.needsUpdate = this.barFlag.needsUpdate = true;
    this.barUniforms.uRes.value.set(this.viewport.w, this.viewport.h);
    this.barUniforms.uScale.value = this.pixelScale;
  }

  updateIcons(game, entities, t) {
    if (!entities) return;
    let n = 0;
    const put = (pos, lift, kinds) => {
      kinds.forEach((kind, i) => {
        let s = this.iconPool[n];
        if (!s) {
          s = hudSprite(this.icons.warn || (this.icons.warn = iconTexture('warn')), 22);
          s.renderOrder = 27;
          this.iconPool[n] = s;
          this.hud.add(s);
        }
        if (!this.icons[kind]) this.icons[kind] = iconTexture(kind);
        s.material.map = this.icons[kind];
        s.visible = true;
        s.position.set(pos.x, pos.y + lift, pos.z);
        s.center.set(0.5 - (i - (kinds.length - 1) / 2) * 1.05, 0.1);
        n++;
      });
    };
    for (const tw of game.towers) {
      const v = entities.towers.get(tw.id);
      if (!v) continue;
      const k = [];
      if (tw.encT > 0) k.push('encrypted');
      if (tw.wreckT > 0) k.push('wreck');
      if (k.length) put(v.model.group.position, v.model.height + 0.42, k);
    }
    for (const e of game.enemies) {
      const v = entities.enemies.get(e.id);
      if (!v) continue;
      const k = [];
      if (e.trapT > 0) k.push('trapped');
      else if (e.slowT > 0) k.push('slow');
      if (e.tagT > 0) k.push('tagged');
      if (e.type === 'boss_shadow' && game.isHidden(e)) k.push('stealth');
      if (k.length) put(v.model.group.position, v.model.height + 0.4, k);
    }
    for (let i = n; i < this.iconPool.length; i++) this.iconPool[i].visible = false;
  }

  // ------------------------------------------------------------ frame
  update(game, dt, t, camera, entities, ambient = dt) {
    this.syncRoutes(game);
    for (const key of Object.keys(this.routes)) {
      const v = this.routes[key];
      v.boost = Math.max(0, v.boost - ambient * 0.45);
      const mesh = v.group.userData.ribbon;
      if (!mesh) continue;
      mesh.material.uniforms.uBoost.value = v.boost;
      mesh.material.uniforms.uOpacity.value = this.preview?.changed.includes(key) ? 0.34 : 0.9;
      v.group.visible = this.showRoutes;
    }
    this.ghosts = this.ghosts.filter((g) => {
      g.t += ambient;
      const mesh = g.group.userData.ribbon;
      if (g.t >= g.dur || !mesh) { this.removeRoute(g); return false; }
      mesh.material.uniforms.uOpacity.value = Math.min(1, (g.dur - g.t) / 1.2);
      return true;
    });
    this.changeTags = this.changeTags.filter((c) => {
      c.t += ambient;
      c.s.material.opacity = Math.min(1, (c.dur - c.t) / 0.6);
      c.s.userData.pop = Math.max(0, 1 - c.t * 3.5);
      if (c.t < c.dur) return true;
      this.hud.remove(c.s); c.s.material.map.dispose(); c.s.material.dispose();
      return false;
    });
    if (this.sealed.length) {
      this.sealed[0].t -= ambient;
      for (const s of this.sealed) s.mesh.material.uniforms.uAlpha.value = 0.7 + 0.3 * Math.sin(t * 14);
      if (this.sealed[0].t <= 0) this.setSealed(null);
    }
    this.updateWarnings(game, dt);
    this.syncNodes(game, t);
    this.syncDowngrades(game);
    this.syncAirLanes(game);
    this.updateLinks(game, dt, t, entities);
    this.updateBars(game, entities);
    this.updateIcons(game, entities, t);
    this.updateSelection(game, t, entities);
    this.hover.scale.setScalar(1 + Math.sin(t * 6) * 0.02);
    this.slots.material.opacity = 0.45 + Math.sin(t * 4) * 0.2;
    // keep screen-space labels at a constant pixel height
    if (camera) {
      const k = (2 * Math.tan((camera.fov * Math.PI) / 360)) / this.viewport.h;
      this.hud.traverse((o) => {
        if (!o.isSprite || !o.userData.px) return;
        const h = o.userData.px * this.pixelScale * k * (1 + (o.userData.pop || 0) * 0.35);
        o.scale.set(h * (o.material.map.userData.w / o.material.map.userData.h), h, 1);
      });
    }
  }
}

export function towerRange(type, level, branch) {
  const def = TOWERS[type];
  if (level < 2) return def;
  return { ...def, ...(branch ? def.branches[branch] : def.upgrade) };
}
