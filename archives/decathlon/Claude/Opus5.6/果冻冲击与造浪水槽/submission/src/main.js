import { GPU } from './common/gpu.js';
import { Post } from './common/post.js';
import { JellySim } from './jelly/sim.js';
import { JellyStage, FREE_LAYOUT, NAMES } from './jelly/stage.js';
import { PALETTE } from './jelly/render.js';
import { SHAPES } from './jelly/mesh.js';
import { TankStage, GROUPS } from './tank/stage.js';
import { DEMOS, DemoPlayer } from './demos.js';
import { installExport } from './export.js';
import { Sound, SoundDirector } from './audio.js';
import { Orbit } from './orbit.js';
import { Gauge } from './gauge.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const app = { scene: 'jelly', mode: 'boot', paused: false, slow: 1, demo: null };
window.app = app;
let readyOk; app.whenReady = new Promise((r) => (readyOk = r));
installExport(app);

const boot = (msg, p) => { $('boot-msg').textContent = msg; $('boot-bar').style.width = p * 100 + '%'; };
const fail = (m) => { $('boot').className = 'fail'; $('boot').hidden = false; $('boot').style.opacity = 1; $('boot-msg').textContent = '无法运行这件作品。\n' + m; };

// ---------- 启动 ----------
async function start() {
  boot('正在连接显卡', 0.08);
  const g = (app.g = await GPU.create((m) => fail('显卡设备已断开，请刷新页面。' + m)));
  app.post = new Post(g, canvas);
  boot('正在载入果冻网格', 0.22);
  const assets = await JellySim.load();
  app.jelly = new JellyStage(g, app.post, assets);
  boot('正在注水', 0.40); await new Promise((r) => setTimeout(r));
  app.tank = new TankStage(g, app.post);
  boot('正在编译着色器', 0.62);
  await g.ready();
  app.stages = { jelly: app.jelly, tank: app.tank };
  app.player = new DemoPlayer(g, app.stages);
  boot('正在布置台面', 0.88);
  app.layout = FREE_LAYOUT.map((l) => ({ ...l }));
  await app.tank.load(); await app.jelly.load(app.layout);
  buildUI();
  app.sound = new Sound(); app.director = new SoundDirector(app.sound);
  app.jelly.rb.onData = (d) => onJelly(d); app.tank.rb.onData = (d) => onTank(d);
  $('ui').hidden = false; $('boot').classList.add('done'); setTimeout(() => ($('boot').hidden = true), 500);
  app.mode = 'free'; setScene('jelly', true); readyOk();
  requestAnimationFrame(loop);
}

// ---------- 主循环 ----------
let last = 0, busy = false, ema = 16; const cost = { jelly: 1500, tank: 950 };   // 毫秒 / 模拟秒
async function loop(now) {
  requestAnimationFrame(loop);
  if (app.mode === 'export' || app.mode === 'boot' || app.switching) { last = now; return; }
  if (busy) return;                              // 上一帧还在算：不重置计时，补到下一帧
  busy = true; const t0 = performance.now(), real = Math.min(0.045, Math.max(0.001, (now - last) / 1000)); last = now;
  try {
    ensureSize();
    const st = app.stages[app.scene]; let rate = 0;
    if (app.mode === 'demo') {
      if (!app.paused) { await app.player.advance(app.player.t + real * app.slow); rate = app.player.speed() * app.slow; }
      if (app.mode === 'demo') { app.player.render({ spp: spp() }); st.rb.request(now / 1000); $('demo-prog').style.width = app.player.t / app.player.d.duration * 100 + '%'; if (app.player.t >= app.player.d.duration - 1e-3 && !app.paused) demoEnd(); }
    } else {
      if (!app.paused) {
        // 单帧求解时间有上限：显卡跟不上时动作放慢，但画面仍连贯
        const dt = Math.min(real * app.slow, 48 / cost[app.scene]); rate = dt / real; const c0 = performance.now(); await st.advance(dt); await app.g.queue.onSubmittedWorkDone(); app.clock += dt;
        if (dt > 0.002) cost[app.scene] += (Math.max(20, (performance.now() - c0) / dt) - cost[app.scene]) * 0.15;
      }
      app.orbit[app.scene].update(real);
      st.render(app.orbit[app.scene].cam(), { spp: app.paused ? 8 : spp(), delta: app.scene === 'tank' && !app.paused ? 0 : 0 }); st.rb.request(now / 1000);
      $('clock').textContent = app.clock.toFixed(2) + ' s';
    }
    app.sound.rate = rate || 1; if (!rate) app.sound.quiet();
    await app.g.queue.onSubmittedWorkDone();
  } catch (e) { console.error(e); }
  ema = ema * 0.9 + (performance.now() - t0) * 0.1; busy = false; app.frameMs = ema;
}
const spp = () => (ema > 40 ? 2 : 4);
function ensureSize() {
  const d = Math.min(2, window.devicePixelRatio || 1), w = Math.max(2, Math.round(innerWidth * d)), h = Math.max(2, Math.round(innerHeight * d));
  app.post.resize(w, h); app.stages[app.scene].resize(w, h);
}

// ---------- 模式切换 ----------
const idle = async () => { while (busy) await new Promise((r) => setTimeout(r, 4)); };
async function setScene(id, first) {
  if (app.mode === 'demo') await leaveDemo(false);
  if (app.scene === id && !first) return;
  app.scene = id; app.clock = 0; setPaused(false); app.director.reset(); app.sound?.quiet(); gauge.reset(id);
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.scene === id);
  $('panel-jelly').hidden = id !== 'jelly'; $('panel-tank').hidden = id !== 'tank';
  if (id === 'tank' && !app.tank.released) release(); if (first) setTimeout(() => { if (app.mode === 'free' && app.scene === 'jelly' && app.jelly.next === 0) app.jelly.fire('center'); }, 350);
}
async function playDemo(id) {
  app.switching = true; await idle(); app.sound.unlock(); const d = DEMOS.find((x) => x.id === id);
  app.mode = 'demo'; app.scene = d.scene; app.slow = 1; setPaused(false); app.director.reset(); document.body.classList.add('demo');
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.scene === d.scene);
  $('demo-bar').hidden = false; $('demo-name').textContent = d.title; ensureSize(); await app.player.begin(id); app.switching = false;
}
function demoEnd() { setPaused(true); $('demo-name').textContent = app.player.d.title + ' · 已结束'; }
async function restoreFree(id) {
  if (id === 'jelly') await app.jelly.load(app.layout);
  else { app.tank.rho = [...app.rho]; await app.tank.reset(); app.tank.wave = { ...app.waveUI, on: false }; app.tank._wave(); updateWaveBtn(); }
}
async function leaveDemo(stay = true) {
  app.switching = true; await idle(); document.body.classList.remove('demo'); $('demo-bar').hidden = true; app.mode = 'free'; app.player.d && (await restoreFree(app.player.d.scene)); app.player.d = null;
  app.slow = 1; syncSpeed(); setPaused(false); app.clock = 0; app.director.reset(); app.sound.quiet(); const s = app.scene; app.switching = false; if (stay) { $('panel-jelly').hidden = s !== 'jelly'; $('panel-tank').hidden = s !== 'tank'; gauge.reset(s); if (s === 'tank') release(); }
}
app.enterExport = async () => { app.switching = true; if (app.mode !== 'export') { app.prev = { scene: app.scene }; app.mode = 'export'; } await idle(); document.body.classList.add('exporting'); document.body.classList.remove('demo'); $('demo-bar').hidden = true; app.sound.quiet(); };
app.exportRender = async () => { app.scene = app.player.d.scene; ensureSize(); app.player.render({ spp: app.exportSpp ?? 8 }); await app.g.queue.onSubmittedWorkDone(); };
app.leaveExport = async () => {
  if (app.mode !== 'export') return; const sc = app.player.d?.scene; if (sc) await restoreFree(sc); app.player.d = null; const back = app.prev.scene; app.mode = 'free'; document.body.classList.remove('exporting'); app.switching = false;
  await setScene(back, true); };

// ---------- 操作 ----------
function setPaused(v) { app.paused = v; $('play-ico').setAttribute('d', v ? 'M8 5l11 7-11 7z' : 'M7 5h4v14H7zM13 5h4v14h-4z'); $('play').setAttribute('aria-label', v ? '继续' : '暂停'); if (v) app.sound?.quiet(); }
async function guarded(fn) { app.switching = true; await idle(); try { await fn(); } finally { app.switching = false; } }
function reset() { return guarded(async () => { app.clock = 0; app.director.reset(); gauge.reset(app.scene); if (app.scene === 'jelly') await app.jelly.reset(); else { const w = { ...app.tank.wave, on: false }; await app.tank.reset(); app.tank.wave = w; app.tank._wave(); updateWaveBtn(); app.tank.released = 1; } setPaused(false); }); }
async function rerun() { const wasWave = app.tank.wave.on, k = app.jelly.last; await reset(); if (app.scene === 'jelly') fire(k); else { release(); if (wasWave) toggleWave(true); } }
function fire(k) { app.sound.unlock(); if (app.paused) setPaused(false); app.jelly.fire(k); }
function release() { app.sound?.ctx && app.sound.unlock(); if (app.paused) setPaused(false); app.tank.release(); }
function toggleWave(v = !app.tank.wave.on) { app.sound.unlock(); if (app.paused) setPaused(false); app.tank.setWave({ on: v }); updateWaveBtn(); }
function updateWaveBtn() { const on = app.tank.wave.on; $('wave').classList.toggle('on', on); $('wave').firstElementChild.textContent = on ? '停止造浪' : '开始造浪'; }

function slider(host, { label, min, max, step, value, fmt, ends, log, set }) {
  const d = document.createElement('div'); d.className = 'ctl'; const id = 'c' + Math.random().toString(36).slice(2, 8);
  d.innerHTML = `<label for="${id}">${label}</label><output for="${id}"></output><input type="range" id="${id}" min="0" max="1000" step="1">${ends ? `<div class="ends"><span>${ends[0]}</span><span>${ends[1]}</span></div>` : ''}`;
  const inp = d.querySelector('input'), out = d.querySelector('output');
  const toV = (u) => { let v = log ? min * Math.pow(max / min, u) : min + (max - min) * u; return Math.round(v / step) * step; }, toU = (v) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
  const show = (v) => { out.innerHTML = fmt(v); inp.style.setProperty('--p', toU(v) * 100 + '%'); inp.setAttribute('aria-valuetext', out.textContent); };
  const api = { put(v) { inp.value = toU(v) * 1000; show(v); } }; inp.addEventListener('input', () => { const v = toV(inp.value / 1000); show(v); set(v); }); api.put(value); host.append(d); return api;
}
const radio = (host, items, cur, on) => { host.innerHTML = ''; const bs = items.map(([k, html]) => { const b = document.createElement('button'); b.setAttribute('role', 'radio'); b.innerHTML = html; b.onclick = () => { sel(k); on(k); }; b.dataset.k = k; host.append(b); return b; }); const sel = (k) => bs.forEach((b) => b.setAttribute('aria-checked', b.dataset.k === String(k))); sel(cur); return sel; };
let syncSpeed = () => {}, gauge = null;

function buildUI() {
  gauge = new Gauge($('g-cv'), $('g-title'), $('g-val'));
  app.orbit = { jelly: new Orbit(canvas, { at: [0.10, 0.12, 0], dist: 1.78, yaw: 0.06, pitch: 0.30, fov: 30, min: 0.5, max: 3.4, on: () => app.mode === 'free' && app.scene === 'jelly' }), tank: new Orbit(canvas, { at: [0.02, 0.42, 0], dist: 5.5, yaw: 0.12, pitch: 0.13, fov: 29, min: 1.6, max: 9, on: () => app.mode === 'free' && app.scene === 'tank' }) };
  for (const d of DEMOS) { const b = document.createElement('button'); b.innerHTML = `<b>${d.title}<i>${d.duration.toFixed(1)} s</i></b><span>${d.note}</span>`; b.onclick = () => playDemo(d.id); b.dataset.demo = d.id; $('demos').append(b); }
  for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => { app.sound.unlock(); if (app.mode === 'demo') leaveDemo(false).then(() => setScene(b.dataset.scene, true)); else setScene(b.dataset.scene); };
  for (const b of document.querySelectorAll('[data-fire]')) b.onclick = () => fire(b.dataset.fire);
  // 果冻
  const L = app.layout; let cSoft, cStr;
  const pick = (i) => { app.jelly.target = i; const l = L[i]; $('mat-name').innerHTML = `<span class="dot" style="background:${PALETTE[l.color].css}"></span>${NAMES[l.shape]}`; cSoft?.put(l.mu); cStr?.put(l.strength); };
  app.pickTarget = radio($('targets'), L.map((l, i) => [i, `<span class="dot" style="background:${PALETTE[l.color].css}"></span>${NAMES[l.shape].slice(0, 2) === '高柱' ? '高柱' : NAMES[l.shape].slice(2)}`]), 1, (k) => pick(+k));
  const apply = () => { const i = app.jelly.target, l = L[i]; app.jelly.setMaterial(i, l.mu, l.strength); };
  cSoft = slider($('s-mat'), { label: '软硬', min: 1800, max: 26000, step: 100, log: true, value: 4600, fmt: (v) => `${(v * 3 / 1000).toFixed(1)}<small>kPa 弹性模量</small>`, ends: ['软', '硬'], set: (v) => { L[app.jelly.target].mu = v; apply(); } });
  cStr = slider($('s-mat'), { label: '结实程度', min: 6000, max: 120000, step: 500, log: true, value: 26000, fmt: (v) => `${(v / 1000).toFixed(1)}<small>kPa 断裂强度</small>`, ends: ['易裂', '结实'], set: (v) => { L[app.jelly.target].strength = v; apply(); } });
  const B = app.jelly.ball, sb = $('s-ball'); const mats = document.createElement('div'); mats.className = 'seg'; sb.append(mats); radio(mats, [[0, '抛光钢'], [1, '花岗岩']], 0, (k) => { B.mat = +k; });
  slider(sb, { label: '质量', min: 0.5, max: 14, step: 0.1, log: true, value: B.mass, fmt: (v) => `${v.toFixed(1)}<small>kg</small>`, set: (v) => (B.mass = v) });
  slider(sb, { label: '直径', min: 0.07, max: 0.16, step: 0.002, value: B.radius * 2, fmt: (v) => `${(v * 100).toFixed(1)}<small>cm</small>`, set: (v) => (B.radius = v / 2) });
  slider(sb, { label: '下落高度', min: 0.05, max: 2.0, step: 0.01, value: B.height, fmt: (v) => `${v.toFixed(2)}<small>m</small>`, set: (v) => (B.height = v) });
  pick(1);
  // 水槽
  app.rho = GROUPS.map((x) => x.rho); app.waveUI = { amp: 0.62, freq: 0.66 }; app.tank.wave = { ...app.waveUI, on: false }; app.tank._wave();
  const word = (r) => (r < 0.93 ? '上浮' : r > 1.07 ? '下沉' : '悬浮');
  GROUPS.forEach((G, i) => slider($('s-rho'), { label: `<span class="dot" style="background:${G.css}"></span>${G.name}`, min: 0.12, max: 4, step: 0.01, log: true, value: G.rho, fmt: (v) => `${v.toFixed(2)}<small>g/cm³ ${word(v)}</small>`, set: (v) => { app.rho[i] = v; app.tank.setDensity(i, v); } }));
  slider($('s-wave'), { label: '幅度', min: 0.05, max: 1, step: 0.01, value: 0.62, fmt: (v) => `±${((0.02 + 0.185 * v) * 100).toFixed(1)}<small>cm 推板行程</small>`, ends: ['平缓长波', '破碎浪'], set: (v) => { app.waveUI.amp = v; app.tank.setWave({ amp: v }); } });
  slider($('s-wave'), { label: '频率', min: 0.35, max: 1.2, step: 0.01, value: 0.66, fmt: (v) => { let k = 2; const w = 2 * Math.PI * v; for (let i = 0; i < 30; i++) k = w * w / (9.81 * Math.tanh(k * 0.55)); return `${v.toFixed(2)}<small>Hz 浪距 ${(2 * Math.PI / k).toFixed(1)} m</small>`; }, ends: ['疏', '密'], set: (v) => { app.waveUI.freq = v; app.tank.setWave({ freq: v }); } });
  $('release').onclick = () => { app.sound.unlock(); release(); }; $('wave').onclick = () => toggleWave();
  // 走带
  $('play').onclick = () => { app.sound.unlock(); setPaused(!app.paused); }; $('reset').onclick = reset; $('rerun').onclick = rerun; $('demo-exit').onclick = () => leaveDemo();
  syncSpeed = () => sp(app.slow); const sp = radio($('speeds'), [[1, '1×'], [0.5, '0.5×'], [0.25, '0.25×'], [0.1, '0.1×']], 1, (k) => { app.slow = +k; });
  $('sound').onclick = () => { app.sound.unlock(); app.sound.setOn(!app.sound.on); $('sound').setAttribute('aria-pressed', app.sound.on); $('sound').textContent = app.sound.on ? '声音 开' : '声音 关'; };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || app.mode === 'export') return; const k = e.key.toLowerCase(), J = app.scene === 'jelly', onBtn = e.target.tagName === 'BUTTON';
    if (k === 'escape' && app.mode === 'demo') return leaveDemo(); if (k === ' ' && !onBtn) { e.preventDefault(); return setPaused(!app.paused); } if (k === 'm') return $('sound').click(); if (app.mode === 'demo') return;
    if (k === 'r') reset(); else if (k === 'enter' && !onBtn) rerun(); else if (J && '123'.includes(k)) fire(['center', 'offset', 'multi'][+k - 1]); else if (!J && k === '1') $('release').click(); else if (!J && k === '2') toggleWave();
  });
}

// ---------- 回读：读数与声音 ----------
function onJelly(d) {
  if (app.scene !== 'jelly' || app.mode === 'export') return; app.director.jelly(d, app.jelly, d.tag);
  if (app.mode === 'free' && !app.paused) { const o = app.jelly.target * 16, L = app.layout[app.jelly.target], h = d.stat[o + 8] / 1e4; gauge.push(app.clock, h * 100, { title: NAMES[L.shape] + ' 顶面高度', unit: 'cm', base: SHAPES[L.shape].top * 100, lo: 0, hi: SHAPES[L.shape].top * 145 }); }
}
function onTank(d) {
  if (app.scene !== 'tank' || app.mode === 'export') return; app.director.tank(d, app.tank, d.tag);
  if (app.mode === 'free' && !app.paused) gauge.push(app.clock, d.stats[0] * 100, { title: '平均水位', unit: 'cm', base: 55, lo: 50, hi: 62 });
}
start().catch((e) => { console.error(e); fail(e.message || String(e)); });
