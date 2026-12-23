// Frame-accurate export interface used to capture the four demos.
import { DEMOS, RUN_IDS } from './demos.js';
import { DemoPlayer } from './player.js';

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

export function installExport(app) {
  let session = null;

  window.videoExport = {
    runs: RUN_IDS.slice(),

    async begin(runId, { fps = 30 } = {}) {
      const demo = DEMOS[runId];
      if (!demo) throw new Error(`unknown run: ${runId}`);
      app.stopDemo();
      app.exporting = true;
      document.body.classList.add('exporting');
      // wait for an in-flight interactive frame to finish
      while (app.busy || app.starting) await nextFrame();
      await app.useScene(demo.scene);
      app.resize(true);
      const player = new DemoPlayer(demo, app.scene);
      await player.start();
      app.scene.takeEvents();
      const frames = Math.max(1, Math.floor(demo.duration * fps + 1e-6));
      session = { player, fps, frames };
      return { frames };
    },

    async frame(i) {
      if (!session) throw new Error('call begin() first');
      const { player, fps } = session;
      const t = Math.min(i / fps, player.duration);
      await player.seek(t);
      app.scene.takeEvents();
      app.resize();
      app.camera.jump(player.camera(t));
      app.render();
      await app.device.queue.onSubmittedWorkDone();
      // two animation frames so the compositor has put the canvas on screen
      await nextFrame();
      await nextFrame();
    },

    end() {
      if (!session) return;
      session = null;
      app.scene.endDemo?.();
      app.scene.reset();
      app.camera.jump(app.scene.defaultPose);
      document.body.classList.remove('exporting');
      app.exporting = false;
      app.last = performance.now();
      app.syncUI?.();
    },
  };
}
