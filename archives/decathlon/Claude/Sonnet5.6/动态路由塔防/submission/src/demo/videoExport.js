// Frame-by-frame export of the three demonstrations (window.videoExport).
// Frame i shows demo time i / fps, however long rendering takes: the real-time
// loop is suspended, the director advances the battle in fixed steps, and CSS
// animations are sought to the matching time instead of running on the clock.
import { DEMOS, DEMO_IDS } from './scripts.js';

const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

export function installVideoExport(app) {
  let fps = 30, frames = 0, next = 0, last = 0;
  let born = new Map();

  function seekAnimations(t) {
    for (const a of document.getAnimations()) {
      if (!born.has(a)) { born.set(a, t); a.pause(); }
      a.currentTime = (t - born.get(a)) * 1000;
    }
  }

  window.videoExport = {
    runs: [...DEMO_IDS],

    async begin(runId, options = {}) {
      if (!DEMOS[runId]) throw new Error(`unknown run: ${runId}`);
      fps = options.fps > 0 ? options.fps : 30;
      frames = Math.round(DEMOS[runId].duration * fps);
      next = 0;
      last = 0;
      born = new Map();
      app.exporting = true;
      await document.fonts.ready;
      app.resize();
      app.startDemo(runId);
      // images in the HUD must be decoded before frame 0 is captured
      await Promise.all([...app.ui.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));
      return { frames };
    },

    async frame(i) {
      const demo = app.demo;
      if (!demo || !app.exporting) throw new Error('call videoExport.begin first');
      if (i !== next) throw new Error(`frames must be requested in order (expected ${next})`);
      next++;
      const t = i / fps;
      const dt = t - last;
      last = t;
      const steps = demo.advanceTo(t);
      demo.render(t, dt, steps / 60);
      seekAnimations(t);
      app.view.render();
      await Promise.all([...app.ui.querySelectorAll('img')].filter((img) => !img.complete).map((img) => img.decode().catch(() => {})));
      await nextPaint();
    },

    end() {
      app.exporting = false;
      born = new Map();
      app.showTitle();
      app.last = performance.now();
    },
  };
}
