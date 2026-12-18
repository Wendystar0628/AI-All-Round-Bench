// Fixed deterministic frame-by-frame export bridge required by Section 4.2:
//   window.videoExport.runs                        // ['demo']
//   await window.videoExport.begin(runId, { fps }) // returns { frames: 15 * fps }
//   await window.videoExport.frame(i)              // sets editor cleanly to i / fps sec
//   window.videoExport.end()                       // restores interactive state

import { createForgeDemoProject } from '../demo/forgeDemo.js';
import { invalidateNodeCache } from '../geom/nodes.js';
import { invalidateParticleCache } from '../sim/particles.js';

export function installVideoExportBridge(app) {
  let exportState = null;

  window.videoExport = {
    runs: ['demo'],

    async begin(runId = 'demo', opts = {}) {
      if (runId !== 'demo') {
        throw new Error(`未知导出分段：${runId}`);
      }
      const fps = Math.max(1, Number(opts.fps) || 30);
      app.pause();
      app.audio.stopAll();
      app.isExportMode = true;

      // Ensure fonts are loaded and demo project is freshly reset at t = 0
      await app.readyPromise;
      app.loadProject(createForgeDemoProject(), 'demo_reset', false);
      invalidateNodeCache();
      invalidateParticleCache();
      app.compositor.invalidateAllCaches();

      // Keep demo hero solid selected so Inspector shows live animated properties
      // while Timeline keeps all 8 core tracks + audio waveforms visible at once!
      const comp = app.getActiveComp();
      const hero = comp?.layers?.find((l) => l.id === 'lyr_hero_solid');
      if (hero) {
        app.selectedLayerIds = new Set([hero.id]);
        app.timeline.expandedLayers.delete(hero.id);
      }

      const totalSec = comp?.duration ?? 15;
      const frames = Math.round(totalSec * fps);
      exportState = { runId, fps, frames, totalSec };

      app.setBottomTab('timeline');
      app.refreshAll();
      app.setTime(0, true);

      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { frames };
    },

    async frame(i) {
      if (!exportState) {
        throw new Error('videoExport.frame 调用前必须先调用 begin()');
      }
      const t = Math.min(exportState.totalSec, Math.max(0, i / exportState.fps));
      app.setTime(t, true);
      // Force browser layout/paint completion before screenshot capture
      await new Promise((r) => requestAnimationFrame(r));
    },

    end() {
      exportState = null;
      app.isExportMode = false;
      app.renderNow(false);
    },
  };
}
