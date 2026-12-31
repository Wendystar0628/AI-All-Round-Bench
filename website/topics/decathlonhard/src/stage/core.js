// 3D 舞台的引擎，由 index.js 按需载入。管画布、镜头、拖动、影子、标注和只在看得见时才画。用法见 README.md「3D 舞台」。
import * as THREE from 'three';
import { reduced } from '../motion.js';
import { lead } from './index.js';
import { createFloor, studio, STUDIO } from './light.js';

const RAD = Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const small = matchMedia('(max-width: 1080px)');

export function createStage(el, { shooting = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'stage-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  el.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: shooting, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 100);

  // 画幅和画布：k 是画幅一个单位等于多少像素，画幅左上角在画布的 (x, y)
  const size = { w: 1, h: 1, fw: 1, fh: 1, k: 1, x: 0, y: 0 };
  const home = { at: new THREE.Vector3(), yaw: 0, pitch: 12, tall: 10, fov: 24, shift: [0, 0], ortho: false };
  const turn = { yaw: 0, pitch: 0, vy: 0, vp: 0, on: null, limit: null, idle: 0, rest: 0 };
  const sway = { x: 0, y: 0, tx: 0, ty: 0, deg: 0 };
  const marks = new Map();
  const grabs = [];
  const ticks = new Set();
  const v = new THREE.Vector3();
  let model = {}, raf = 0, last = 0, clock = 0, seen = false, dirty = true, live = false, sizing = [];

  function measure() {
    const css = getComputedStyle(el), num = (n) => Number(css.getPropertyValue(n));
    size.w = el.clientWidth || 1;
    size.h = el.clientHeight || 1;
    size.fw = num('--fw');
    size.fh = num('--fh');
    size.k = Math.min(size.w / size.fw, size.h / size.fh);
    size.x = (size.w - size.fw * size.k) * num('--ox');
    size.y = (size.h - size.fh * size.k) * num('--oy');
    s.phone = small.matches;
    const area = size.w * size.h, ratio = shooting ? shot.scale : Math.min(devicePixelRatio, 2, Math.sqrt(5e6 / area));
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.w, size.h, false);
    el.querySelector('.stage-leads')?.setAttribute('viewBox', `0 0 ${size.fw} ${size.fh}`);
    for (const fn of sizing) fn();
    aim();
    dirty = true;
  }

  // 镜头：home 是原位，turn 是拖出来的角度，sway 是随指针的一点视差
  function aim() {
    const yaw = (home.yaw + turn.yaw + sway.x * sway.deg) * RAD, pitch = (home.pitch + turn.pitch + sway.y * sway.deg * 0.6) * RAD;
    camera.fov = home.fov;
    camera.aspect = size.fw / size.fh;
    const far = home.tall / 2 / Math.tan((home.fov * RAD) / 2);
    camera.position.set(home.at.x + far * Math.sin(yaw) * Math.cos(pitch), home.at.y + far * Math.sin(pitch), home.at.z + far * Math.cos(yaw) * Math.cos(pitch));
    camera.up.set(0, 1, 0);
    if (Math.abs(pitch) > 89.4 * RAD) camera.up.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    camera.lookAt(home.at);
    camera.near = Math.max(far * 0.02, far - home.tall * 6);
    camera.far = far + home.tall * 10;
    const { fw, fh, k, w, h, x, y } = size;
    camera.setViewOffset(fw * k, fh * k, -x - home.shift[0] * k, -y - home.shift[1] * k, w, h);
    camera.updateMatrixWorld();
  }

  function layMarks() {
    const box = el.querySelector('.stage-frame'), frame = box.getBoundingClientRect(), u = size.k;
    for (const [id, m] of marks) {
      let p = typeof m.at === 'function' ? m.at() : m.at;
      const off = !p || m.off;
      m.label?.classList.toggle('is-off', !!off && !m.keep);
      m.g?.classList.toggle('is-off', !!off);
      if (off) continue;
      if (m.host) p = m.host.localToWorld(v.copy(p));
      const [x, y] = s.project(p);
      m.x = x;
      m.y = y;
      if (m.follow && m.label) {
        const [dx, dy] = m.follow;
        m.label.style.setProperty('--x', x + dx / u);
        m.label.style.setProperty('--y', y + dy / u);
        m.label.style.setProperty('--px', x + dx / u);
        m.label.style.setProperty('--py', y + dy / u);
      }
      if (m.g) {
        m.g.querySelector('path').setAttribute('d', m.label ? lead(m.label, x, y, u, frame, m.label.dataset.side) : '');
        const c = m.g.querySelector('circle');
        c.setAttribute('cx', x);
        c.setAttribute('cy', y);
        c.setAttribute('r', 4 / u);
      }
      m.paint?.(x, y, u);
    }
  }

  function tick(now) {
    raf = 0;
    if (!seen && !shooting) return;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    clock += dt;
    let moving = spin(dt);
    if (model.frame?.(clock, dt) !== false) moving = true;
    for (const fn of ticks) if (fn(clock, dt) === false) ticks.delete(fn);
      else moving = true;
    if (moving || dirty) paint();
    dirty = false;
    if (moving) next();
    else last = 0;
  }
  function paint() {
    aim();
    for (const f of s.floors) f.update(renderer, scene);
    renderer.render(scene, camera);
    layMarks();
    if (!live) {
      live = true;
      el.classList.add('is-live');
    }
  }
  const next = () => raf || (raf = requestAnimationFrame(tick));

  // 惯性、自转和视差。返回是否还在动
  function spin(dt) {
    let moving = !!turn.on;
    if (!turn.on && turn.limit && (Math.abs(turn.vy) > 0.6 || Math.abs(turn.vp) > 0.6)) {
      const f = Math.exp(-4.2 * dt);
      turn.vy *= f;
      turn.vp *= f;
      rotate(turn.vy * dt, turn.vp * dt);
      moving = true;
    } else if (turn.idle && !turn.on && !s.calm && clock > turn.rest) {
      turn.yaw += turn.idle * dt;
      moving = true;
    }
    if (sway.deg && !s.calm) {
      const f = 1 - Math.exp(-5 * dt), dx = (sway.tx - sway.x) * f, dy = (sway.ty - sway.y) * f;
      sway.x += dx;
      sway.y += dy;
      if (Math.abs(sway.tx - sway.x) + Math.abs(sway.ty - sway.y) > 0.004) moving = true;
    }
    return moving;
  }
  function rotate(dy, dp) {
    const { yaw, pitch } = turn.limit;
    const y = turn.yaw + dy, p = turn.pitch + dp;
    turn.yaw = yaw ? clamp(y, yaw[0] - home.yaw, yaw[1] - home.yaw) : y;
    turn.pitch = pitch ? clamp(p, pitch[0] - home.pitch, pitch[1] - home.pitch) : 0;
    if (yaw && turn.yaw !== y) turn.vy = 0;
    if (pitch && turn.pitch !== p) turn.vp = 0;
  }

  // 指针：先看有没有抓到可以拖的东西，没有就转镜头。触屏上竖着划仍归页面滚动（touch-action: pan-y）
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const aimRay = (e) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    return ray;
  };
  const hit = (e) => {
    aimRay(e);
    for (const g of grabs) {
      if (g.off?.()) continue;
      const [first] = ray.intersectObjects([g.objects].flat(), true);
      if (first) return { g, first };
    }
    return null;
  };
  const free = (e) => !e.target.closest('button, a, input, select, label, [data-solid]');
  el.addEventListener('pointerdown', (e) => {
    if (e.button || !free(e) || turn.on) return;
    const h = grabs.length && hit(e);
    if (!h && !turn.limit) return;
    turn.on = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), h, far: 0 };
    turn.vy = turn.vp = 0;
    if (h) h.g.start?.(h.first, ray, e);
    if (e.pointerType === 'mouse' || h?.g?.hold) el.setPointerCapture(e.pointerId);
    el.classList.add('is-turning');
    s.wake();
  });
  el.addEventListener('pointermove', (e) => {
    const on = turn.on;
    if (!on) {
      if (e.pointerType === 'mouse') {
        if (sway.deg) {
          sway.tx = clamp((e.clientX - el.getBoundingClientRect().left) / size.w, 0, 1) * -2 + 1;
          sway.ty = clamp((e.clientY - el.getBoundingClientRect().top) / size.h, 0, 1) * 2 - 1;
          s.wake();
        }
        if (grabs.length) {
          const h = free(e) ? hit(e) : null;
          el.classList.toggle('can-grab', !!h);
          for (const g of grabs) g.hover?.(h?.g === g ? h.first : null, e);
        }
      }
      return;
    }
    if (e.pointerId !== on.id) return;
    const dx = e.clientX - on.x, dy = e.clientY - on.y, now = performance.now(), dt = Math.max(1, now - on.t) / 1000;
    on.far += Math.abs(dx) + Math.abs(dy);
    Object.assign(on, { x: e.clientX, y: e.clientY, t: now });
    if (on.h) on.h.g.move?.(aimRay(e), e);
    else if (turn.limit) {
      const g = -0.32 * (home.speed ?? 1), a = dx * g, b = e.pointerType === 'mouse' ? -dy * g * 0.7 : 0;
      rotate(a, b);
      turn.vy = turn.vy * 0.6 + (a / dt) * 0.4;
      turn.vp = turn.vp * 0.6 + (b / dt) * 0.4;
    }
    s.wake();
  });
  const drop = (e) => {
    const on = turn.on;
    if (!on || e.pointerId !== on.id) return;
    turn.on = null;
    turn.rest = clock + 2.5;
    if (performance.now() - on.t > 90) turn.vy = turn.vp = 0;
    el.classList.remove('is-turning');
    if (on.h) on.h.g.end?.(e, on.far < 6);
    if (on.far < 6 && e.type === 'pointerup') s.tap?.(e, on.h?.first);
    s.wake();
  };
  el.addEventListener('pointerup', drop);
  el.addEventListener('pointercancel', drop);
  el.addEventListener('pointerleave', () => {
    sway.tx = sway.ty = 0;
    for (const g of grabs) g.hover?.(null);
    if (sway.deg) s.wake();
  });

  const shot = { scale: 1 };
  const s = {
    THREE, el, canvas, renderer, scene, camera, floors: [], phone: small.matches,
    /** 开了「减少动态效果」或正在导出静态图：直接画终态 */
    calm: reduced() || shooting,
    shooting,
    /** 镜头。at 看着哪一点，它落在画幅正中，shift 再挪开几个画幅单位；yaw 左右、pitch 俯仰，用度；tall 是画幅高度对应的模型长度 */
    view(o) {
      const { at, ...rest } = o;
      if (at) home.at.set(...(at.isVector3 ? at.toArray() : at));
      Object.assign(home, rest);
      if (o.yaw != null || o.pitch != null) turn.yaw = turn.pitch = turn.vy = turn.vp = 0;
      aim();
      s.wake();
    },
    get home() {
      return home;
    },
    get turned() {
      return turn;
    },
    /** 能拖动旋转。yaw、pitch 是允许的范围 [起, 止]，不写 yaw 就能转一整圈，不写 pitch 就不能俯仰；idle 是没人动时每秒自转几度 */
    orbit({ yaw = null, pitch = null, idle = 0 } = {}) {
      turn.limit = { yaw, pitch };
      turn.idle = idle;
      el.classList.add('can-turn');
      s.wake();
    },
    /** 随指针的视差，度 */
    parallax(deg) {
      sway.deg = deg;
    },
    /** 灯光。STUDIO.metal 是金属棚拍，STUDIO.day 是明亮的漫射光，也可以自己写，见 light.js */
    studio: (o = STUDIO.metal) => studio(s, o),
    /** 接影子的地面：投影加接触影 */
    floor: (o) => {
      const f = createFloor(s, o);
      s.floors.push(f);
      return f;
    },
    /** 让物体和它的子件都投影、接影 */
    solid(o) {
      o.traverse((m) => m.isMesh && (m.castShadow = m.receiveShadow = true));
      return o;
    },
    /** 世界里一点在画幅里的坐标 [x, y, 深度] */
    project(p) {
      v.copy(p.isVector3 ? p : new THREE.Vector3(...p)).project(camera);
      return [(((v.x + 1) / 2) * size.w - size.x) / size.k, (((1 - v.y) / 2) * size.h - size.y) / size.k, v.z];
    },
    size,
    /** 标注的锚点。at 是世界坐标，或返回坐标的函数，返回 null 时这个标注隐去。host 给出时 at 按它的局部坐标。follow: [dx, dy] 让文字跟着锚点走，像素 */
    point(id, at, { host, follow, keep, paint: draw } = {}) {
      const label = el.querySelector(`[data-mark="${id}"]`);
      const svg = el.querySelector('.stage-leads');
      let g = svg?.querySelector(`[data-lead="${id}"]`);
      if (!g && svg && label && label.dataset.side !== 'none') {
        g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.dataset.lead = id;
        g.innerHTML = '<path/><circle r="4"/>';
        svg.append(g);
      }
      const m = { at: Array.isArray(at) ? new THREE.Vector3(...at) : at, host, follow, keep, label, g, paint: draw, off: false };
      marks.set(id, m);
      s.wake();
      return m;
    },
    unpoint(id) {
      const m = marks.get(id);
      m?.g?.classList.add('is-off');
      marks.delete(id);
    },
    /** 可以拖的东西。{ objects, start(交点, 射线), move(射线), end(事件, 是否只是点了一下), hover(交点或 null), hold } hold 为真时触屏上竖着拖也归它 */
    grab(o) {
      grabs.push(o);
      if (o.hold) el.style.touchAction = 'none';
      return o;
    },
    /** 画布大小变了以后调用，手机和桌面换镜头写在这里 */
    onSize(fn) {
      sizing.push(fn);
      fn();
    },
    /** 每帧调用，返回 false 时结束 */
    each(fn) {
      ticks.add(fn);
      s.wake();
    },
    /** 从现在起 ms 毫秒内走完 0 到 1 */
    tween(ms, fn, ease = (x) => x * x * (3 - 2 * x)) {
      if (s.calm) return Promise.resolve(fn(1));
      return new Promise((ok) => {
        let t = 0;
        s.each((_, dt) => {
          t = Math.min(1, t + (dt * 1000) / ms);
          fn(ease(t));
          if (t < 1) return true;
          ok();
          return false;
        });
      });
    },
    /** 有东西变了，再画一帧 */
    wake() {
      dirty = true;
      if (seen || shooting) next();
    },
    get visible() {
      return seen;
    },
    async run(build, ctx) {
      measure();
      model = (await build(s, ctx)) ?? {};
      measure();
      const sizer = new ResizeObserver(() => {
        const { w, h } = size;
        if (el.clientWidth !== w || el.clientHeight !== h) measure(), seen && paint();
      });
      sizer.observe(el);
      small.addEventListener('change', measure);
      new IntersectionObserver((list) => {
        seen = list.at(-1).isIntersecting;
        last = 0;
        if (seen) s.wake();
      }, { rootMargin: '60px 0px' }).observe(el);
      await renderer.compileAsync(scene, camera);
      model.frame?.(0, 0);
      paint();
      if (shooting) next();
      return model;
    },
    /** 导出静态图：透明底，裁到有内容的范围，box 是它在画幅里的位置，points 是各个锚点。只给 scripts/still.mjs 用 */
    async still(scale = 2) {
      shot.scale = scale;
      Object.assign(turn, { yaw: 0, pitch: 0 });
      measure();
      model.still?.();
      model.frame?.(clock, 0);
      paint();
      const W = canvas.width, H = canvas.height, flat = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = flat.getContext('2d', { willReadFrequently: true });
      g.drawImage(canvas, 0, 0);
      const a = g.getImageData(0, 0, W, H).data;
      let [x0, y0, x1, y1] = [W, H, 0, 0];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 5) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y));
      const w = x1 - x0 + 1, h = y1 - y0 + 1, out = Object.assign(document.createElement('canvas'), { width: w, height: h }), px = (n) => +(n / scale / size.k).toFixed(2);
      out.getContext('2d').drawImage(flat, -x0, -y0);
      const points = {};
      for (const [id, m] of marks) if (m.g && m.x != null && !m.g.classList.contains('is-off')) points[id] = [+m.x.toFixed(1), +m.y.toFixed(1)];
      return { image: out.toDataURL('image/webp', 0.88), box: [px(x0) - +(size.x / size.k).toFixed(2), px(y0) - +(size.y / size.k).toFixed(2), px(w), px(h)].map((n) => +n.toFixed(2)), points };
    },
  };
  return s;
}
