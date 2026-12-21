'use strict';
/* 入口：自动循环播放 + 确定性视频导出接口 */
(function (VS) {
  const T = VS.T, R = VS.R;
  let canvas, t0 = 0, fixedT = null, exportMode = false, expT0 = 0, expFps = 60, curT = 0;
  const loadEl = document.getElementById('load'), loadMsg = document.getElementById('loadmsg');
  function setLoad(s) { if (loadMsg) loadMsg.textContent = s; }

  async function main() {
    canvas = document.getElementById('view');
    R.init(canvas);
    const q = new URLSearchParams(location.search);
    if (q.has('t')) fixedT = parseFloat(q.get('t'));
    await T.build(async (s) => { setLoad(s); await new Promise(r => setTimeout(r, 20)); });
    if (loadEl) loadEl.style.display = 'none';
    window.VS_DEBUG = {
      setT(t) { fixedT = t; renderAt(t); },
      cam(p, q, f, t) { camOv = { pos: p, target: q, fov: f || 0.9, zone: 'ext' }; if (t !== undefined) fixedT = t; renderAt(fixedT === null ? 0 : fixedT); },
      nocam() { camOv = null; },
      free() { fixedT = null; t0 = performance.now(); },
      info() { return { avoid: T.avoidFixed, D: T.D }; },
      // 调试：把若干时刻的画面拼成一张联系表
      contact(times, cols) {
        let cv = document.getElementById('contact');
        if (!cv) { cv = document.createElement('canvas'); cv.id = 'contact'; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:9;width:100vw;height:100vh'; document.body.appendChild(cv); }
        const rows = Math.ceil(times.length / cols);
        const cw = 320, ch = 180;
        cv.width = cols * cw; cv.height = rows * ch;
        const g = cv.getContext('2d');
        times.forEach((t, i) => {
          renderAt(t);
          const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
          g.drawImage(canvas, x, y, cw, ch);
          g.fillStyle = '#ff0'; g.font = '14px monospace';
          g.fillText('t=' + t.toFixed(1), x + 6, y + 16);
        });
      }
    };
    t0 = performance.now();
    requestAnimationFrame(loop);
    window.READY = true;
  }

  let camOv = null;
  function renderAt(t) {
    curT = t;
    R.resize();
    const S = T.state(t);
    if (camOv) S.cam = camOv;
    R.render(S);
  }

  function loop(now) {
    if (!exportMode) {
      const t = fixedT !== null ? fixedT : ((now - t0) / 1000) % T.DUR;
      renderAt(t);
    }
    requestAnimationFrame(loop);
  }

  // ---------------- 视频导出 ----------------
  const RUNS = [{ id: 'tour', t0: 0, dur: T.DUR }];
  window.videoExport = {
    runs: RUNS.map(r => r.id),
    async begin(runId, opt) {
      const run = RUNS.find(r => r.id === runId) || RUNS[0];
      const fps = (opt && opt.fps) || 60;
      exportMode = true; expFps = fps; expT0 = run.t0;
      R.resize();
      renderAt(expT0);
      return { frames: Math.round(run.dur * fps) };
    },
    async frame(i) {
      renderAt(expT0 + i / expFps);
      await new Promise(r => requestAnimationFrame(() => r()));
    },
    end() {
      exportMode = false;
      t0 = performance.now() - curT * 1000;
    }
  };

  window.addEventListener('load', () => { main().catch(e => { console.error(e); setLoad('初始化失败：' + e.message); }); });
})(window.VS);
