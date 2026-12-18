(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});

  function buildAllAssets() {
    const t0 = performance.now();
    const flagship = App.Ships.buildFlagship();
    const pulseHull = App.Ships.buildPulseTurret(false);
    const pulseFloat = App.Ships.buildPulseTurret(true);
    const closeEscort = App.Ships.buildCloseEscort();
    const ciwsTurret = App.Ships.buildCIWSTurret();
    const forwardEscort = App.Ships.buildForwardEscort();
    const missile = App.Ships.buildMissile();
    const shuttle = App.Ships.buildShuttle();

    // 6 Hero Pre-Fractured Asteroids (exact match to HERO_DEF in timeline.js!)
    const heroAsteroids = [
      // 0: Hero A — Giant Main Beam Target (168v across, clean split halves!)
      App.Asteroids.buildFracturedAsteroid({ rx: 74, ry: 58, rz: 66, seed: 101, splitTwoHalves: true, hollowTunnel: false }),
      // 1: Hero B1 — Pulse Target
      App.Asteroids.buildFracturedAsteroid({ rx: 44, ry: 36, rz: 42, seed: 211, chunks: 7 }),
      // 2: Hero B2 — Pulse Target
      App.Asteroids.buildFracturedAsteroid({ rx: 46, ry: 38, rz: 40, seed: 307, chunks: 7 }),
      // 3: Hero C1 — CIWS Small Target
      App.Asteroids.buildFracturedAsteroid({ rx: 25, ry: 22, rz: 24, seed: 419, chunks: 6 }),
      // 4: Hero C2 — CIWS Small Target
      App.Asteroids.buildFracturedAsteroid({ rx: 27, ry: 20, rz: 25, seed: 523, chunks: 6 }),
      // 5: Hero D — Giant Arched Missile Target!
      App.Asteroids.buildFracturedAsteroid({ rx: 64, ry: 52, rz: 60, seed: 641, chunks: 8, hollowTunnel: true })
    ];

    const ambientAsteroids = [
      App.Asteroids.buildAmbientAsteroid(48, 36, 44, 711, false),
      App.Asteroids.buildAmbientAsteroid(62, 46, 54, 823, true),
      App.Asteroids.buildAmbientAsteroid(32, 28, 30, 937, false),
      App.Asteroids.buildAmbientAsteroid(42, 34, 48, 1049, false)
    ];

    const debris = [
      App.Asteroids.buildDebrisChunk(4, 111),
      App.Asteroids.buildDebrisChunk(6, 222),
      App.Asteroids.buildDebrisChunk(5, 333)
    ];

    const bridge = App.Interiors.buildBridge();
    const atrium = App.Interiors.buildPowerCoreAtrium();
    const hangar = App.Interiors.buildHangar();
    const corridor = App.Interiors.buildEnergyCorridor();

    const buildMs = Math.round(performance.now() - t0);
    console.log(`[Starship] Built voxel world in ${buildMs}ms | Flagship verts: ${flagship.meshData.opaque.vCount}`);

    return {
      flagship, pulseHull, pulseFloat, closeEscort, ciwsTurret, forwardEscort, missile, shuttle,
      heroAsteroids, ambientAsteroids, debris, bridge, atrium, hangar, corridor
    };
  }

  let readyResolve;
  const readyPromise = new Promise(res => { readyResolve = res; });
  root.__starshipReady = readyPromise;

  let renderer = null;
  let timeline = null;
  let exportMode = false;
  let activeRun = null;
  let liveTime = 0.0;
  let lastPerf = 0;

  function renderAtTime(t) {
    const st = timeline.evaluate(t);
    renderer.render(st);
  }

  function resizeNow() {
    if (!renderer) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.min(3840, Math.round(window.innerWidth * dpr));
    const h = Math.min(2160, Math.round(window.innerHeight * dpr));
    renderer.resize(w, h);
  }

  function loop(now) {
    if (!exportMode) {
      const dt = Math.min(0.1, Math.max(0, (now - lastPerf) * 0.001));
      lastPerf = now;
      liveTime = (liveTime + dt) % timeline.duration;
      renderAtTime(liveTime);
    } else {
      lastPerf = now;
    }
    requestAnimationFrame(loop);
  }

  // Expose fixed deterministic videoExport interface (Section 2.12)!
  root.videoExport = {
    runs: ['establish', 'hull_and_hangar', 'interiors_bridge_core', 'interior_corridor_exit', 'combat', 'shield_and_accel'],
    async begin(runId, opts) {
      await readyPromise;
      const fps = (opts && opts.fps) ? Number(opts.fps) : 60;
      const run = timeline.runs.find(r => r.id === runId);
      if (!run) throw new Error(`Unknown runId: ${runId}`);
      exportMode = true;
      activeRun = {
        id: run.id,
        start: run.start,
        duration: run.duration,
        fps,
        frames: Math.round(run.duration * fps)
      };
      resizeNow();
      // Rebuild exact initial state at run.start immediately
      liveTime = run.start;
      renderAtTime(run.start);
      renderer.gl.finish();
      return { frames: activeRun.frames };
    },
    async frame(i) {
      await readyPromise;
      if (!activeRun) throw new Error('videoExport.begin() must be called before frame().');
      const globalT = activeRun.start + i / activeRun.fps;
      liveTime = globalT % timeline.duration;
      renderAtTime(globalT);
      renderer.gl.finish();
    },
    end() {
      exportMode = false;
      activeRun = null;
      lastPerf = performance.now();
    }
  };

  function boot() {
    const canvas = document.getElementById('c');
    try {
      const assets = buildAllAssets();
      timeline = new App.Timeline(assets);
      renderer = new App.Renderer(canvas, assets);
      window.__starshipDebug = {
        renderTime: (t) => { exportMode = true; liveTime = t; renderAtTime(t); renderer.gl.finish(); },
        resume: () => { exportMode = false; lastPerf = performance.now(); },
        getDuration: () => timeline.duration,
        getStats: () => ({
          flagshipVerts: assets.flagship.meshData.opaque.vCount,
          flagshipTris: assets.flagship.meshData.opaque.iCount / 3,
          closeVerts: assets.closeEscort.meshData.opaque.vCount,
          forwardVerts: assets.forwardEscort.meshData.opaque.vCount,
          shuttleVerts: assets.shuttle.meshData.opaque.vCount,
          bridgeVerts: assets.bridge.meshData.opaque.vCount,
          atriumVerts: assets.atrium.atriumMesh.opaque.vCount,
          hangarVerts: assets.hangar.hangarMesh.opaque.vCount,
          corridorVerts: assets.corridor.corridorMesh.opaque.vCount,
          width: renderer.width,
          height: renderer.height,
          msaa: renderer.useMSAA
        })
      };
      resizeNow();
      window.addEventListener('resize', resizeNow);
      readyResolve();
      lastPerf = performance.now();
      renderAtTime(0.0);
      requestAnimationFrame(loop);
    } catch (err) {
      console.error('[Starship] Init failed:', err);
      const d = document.createElement('pre');
      d.style.cssText = 'position:fixed;inset:20px;color:#ff8080;background:#120808;padding:20px;overflow:auto;font:14px monospace;';
      d.textContent = err.stack || String(err);
      document.body.appendChild(d);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
