'use strict';
/* 入口：并行构建模型 → 自动循环播放；提供 window.videoExport 确定性导出接口 */
(function () {
  const canvas = document.getElementById('c');
  const status = document.getElementById('s');
  const params = new URLSearchParams(location.search);
  let renderer;
  try { renderer = SF.Renderer(canvas); } catch (e) { console.error(e); status.textContent = '此浏览器不支持 WebGL2'; return; }

  const RUNS = [['tour_1_exterior', 0, 20], ['tour_2_interior', 20, 40], ['tour_3_fire', 40, 60], ['tour_4_shield', 60, 80]];
  let show = null, exportMode = false, exportT0 = 0, exportFps = 60, tNow = 0, paused = false, rs = 1, last = 0;
  const info = { build: {} };
  let resolveReady;
  const ready = new Promise((r) => { resolveReady = r; });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.round(window.innerWidth * dpr * rs), h = Math.round(window.innerHeight * dpr * rs);
    const k = Math.min(1, 3840 / w, 2160 / h); w = Math.max(2, Math.round(w * k)); h = Math.max(2, Math.round(h * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    renderer.resize(w, h);
  }
  function renderAt(t) { resize(); renderer.render(show.frame(t, canvas.width / canvas.height)); }

  async function boot() {
    const t0 = performance.now();
    let A;
    try { A = await SF.buildAll(params.has('workers') ? { workers: parseInt(params.get('workers'), 10) || 0 } : {}); } catch (e) { console.error(e); status.textContent = '构建失败：' + (e && e.message ? e.message : e); return; }
    const fleet = A.fleet, interiors = A.interiors, rocks = A.rocks;
    const t1 = performance.now();
    const gm = (m) => renderer.createMesh(m);
    const G = {
      flag: gm(fleet.flag.mesh), barrel: gm(fleet.barrel.mesh), guard: gm(fleet.guard.mesh), vanguard: gm(fleet.vanguard.mesh),
      shuttle: gm(fleet.shuttle.mesh), missile: gm(fleet.missile.mesh), turret: gm(fleet.turret.mesh),
      bridge: gm(interiors.bridge.mesh), bridgeT: gm(interiors.bridge.meshT), reactor: gm(interiors.reactor.mesh), reactorT: gm(interiors.reactor.meshT),
      hangar: gm(interiors.hangar.mesh), hangarT: gm(interiors.hangar.meshT), corridor: gm(interiors.corridor.mesh), corridorT: gm(interiors.corridor.meshT),
      block: gm(interiors.corridor.block.mesh), blockT: gm(interiors.corridor.block.meshT), jaw: gm(interiors.corridor.jaw.mesh),
      rings: interiors.reactor.rings.map((r) => gm(r.mesh)), sleeve: gm(interiors.reactor.sleeve.mesh),
      rock: {}, chips: rocks.chips.map((c) => gm(c.mesh)), sparse: rocks.sparse.map((s) => gm(s.rock.intact)),
    };
    for (const id in rocks.rocks) { const r = rocks.rocks[id]; G.rock[id] = { intact: gm(r.intact), frags: r.frags ? r.frags.map((f) => gm(f.mesh)) : [] }; }
    const t2 = performance.now();
    show = SF.Show({ fleet, interiors, rocks }, G, renderer);
    info.build = { build: Math.round(t1 - t0), upload: Math.round(t2 - t1), total: Math.round(performance.now() - t0), mode: A.mode, jobs: A.jobs, timing: A.timing };
    info.tris = { flag: fleet.flag.mesh.ni / 3, guard: fleet.guard.mesh.ni / 3, vanguard: fleet.vanguard.mesh.ni / 3, bridge: interiors.bridge.mesh.ni / 3, reactor: interiors.reactor.mesh.ni / 3, hangar: interiors.hangar.mesh.ni / 3, corridor: interiors.corridor.mesh.ni / 3 };
    status.style.display = 'none';
    if (params.has('t')) { tNow = parseFloat(params.get('t')) || 0; paused = true; }
    last = performance.now();
    if (params.has('t') || params.has('debug')) {
      window.__sf = { hold: false, show, renderer, info, fleet, interiors, rocks, G,
        sheet(times, cols, w, h) {
          cols = cols || 3; w = w || 640; h = h || 360;
          const old = document.getElementById('sheet'); if (old) old.remove();
          const c = document.createElement('canvas'); c.id = 'sheet'; c.width = cols * w; c.height = Math.ceil(times.length / cols) * h; c.style.cssText = 'position:fixed;left:0;top:0;z-index:9';
          const g = c.getContext('2d');
          times.forEach((t, i) => {
            canvas.width = w; canvas.height = h; renderer.resize(w, h);
            renderer.render(show.frame(t, w / h));
            g.drawImage(canvas, (i % cols) * w, ((i / cols) | 0) * h);
            g.fillStyle = '#fff'; g.font = '15px monospace'; g.fillText('t=' + t, (i % cols) * w + 6, ((i / cols) | 0) * h + 18);
          });
          document.body.appendChild(c); this.hold = true; return [c.width, c.height];
        }, seek(t) { tNow = ((t % show.T) + show.T) % show.T; renderAt(tNow); }, pause(p) { paused = p; last = performance.now(); }, get t() { return tNow; }, renderAt };
    }
    resolveReady();
    requestAnimationFrame(tick);
  }

  let acc = 0, cnt = 0, lastAdj = 0;
  function tick(now) {
    requestAnimationFrame(tick);
    if (exportMode || !show || (window.__sf && window.__sf.hold)) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!paused) tNow = (tNow + dt) % show.T;
    renderAt(tNow);
    // 自适应分辨率（仅实时播放；导出模式固定满分辨率）
    acc += dt; cnt++;
    if (cnt >= 45) {
      const avg = acc / cnt; acc = 0; cnt = 0;
      if (now - lastAdj > 1500) {
        if (avg > 0.045 && rs > 0.5) { rs = Math.max(0.5, rs * 0.82); lastAdj = now; }
        else if (avg < 0.02 && rs < 1) { rs = Math.min(1, rs * 1.12); lastAdj = now; }
      }
      info.avg = avg; info.rs = rs;
    }
  }

  /* 等到这一帧已交给合成器（rAF 之后的一次宏任务）；页面不可见时用定时器兜底 */
  const presented = () => new Promise((r) => {
    let done = false;
    const fin = () => { if (!done) { done = true; r(); } };
    requestAnimationFrame(() => setTimeout(fin, 0));
    setTimeout(fin, 80);
  });

  window.videoExport = {
    runs: RUNS.map((r) => r[0]),
    /* 重建该分块在整轮中的起始状态；返回 { frames } */
    async begin(runId, opt) {
      await ready;
      const r = RUNS.find((x) => x[0] === runId) || RUNS[0];
      exportFps = (opt && opt.fps) || 60;
      exportMode = true; rs = 1; resize();
      exportT0 = r[1]; tNow = r[1];
      const frames = Math.round((r[2] - r[1]) * exportFps);
      renderAt(exportT0);
      await presented();
      return { frames };
    },
    /* 第 i 帧 = 分块起点 + i / fps；返回时该帧已完整显示 */
    async frame(i) {
      await ready;
      const t = exportT0 + i / exportFps;
      tNow = t; renderAt(t);
      renderer.gl.finish();
      await presented();
    },
    end() { exportMode = false; last = performance.now(); },
  };

  setTimeout(boot, 30);
})();
