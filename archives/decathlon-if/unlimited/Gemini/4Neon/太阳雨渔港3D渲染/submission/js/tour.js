// 60-Second 11-Shot Cinematic Tour Choreography & Fixed window.videoExport API (Section 10.7)
(function () {
  const { clamp } = window.HARBOR;

  const TOUR_DURATION = 60.0;

  function easeInOutCubic(u) {
    const t = clamp(u, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function easeOutQuad(u) {
    const t = clamp(u, 0, 1);
    return 1 - (1 - t) * (1 - t);
  }
  function easeLinearSoft(u) {
    const t = clamp(u, 0, 1);
    return t * 0.4 + easeInOutCubic(t) * 0.6;
  }

  // 12 Cinematic Japanese Anime Shots spanning exactly [0.0s .. 60.0s]
  const SHOTS = [
    {
      name: 'wide_establishing',
      start: 0.0, end: 6.0,
      pos0: [26.4, 16.0, 27.4], pos1: [18.8, 11.3, 21.6],
      tgt0: [-0.9, 1.8, -0.9],  tgt1: [-1.1, 1.7, -0.7],
      fov0: 38, fov1: 38, ease: easeLinearSoft
    },
    {
      name: 'quay_berths_track',
      start: 6.0, end: 10.8,
      pos0: [8.4, 4.4, 10.6],   pos1: [5.9, 4.0, -0.7],
      tgt0: [-1.7, 1.5, 3.5],   tgt1: [-2.2, 1.4, -2.8],
      fov0: 40, fov1: 40, ease: easeLinearSoft
    },
    {
      name: 'seagull_bollard_flush',
      start: 10.8, end: 15.2,
      pos0: [4.65, 2.75, 14.35], pos1: [3.65, 2.68, 13.55],
      tgt0: [1.52, 2.08, 12.65], tgt1: [2.35, 3.25, 11.85],
      fov0: 40, fov1: 40, ease: easeInOutCubic
    },
    {
      name: 'still_life_puddle',
      start: 15.2, end: 20.0,
      pos0: [-2.45, 2.38, 14.45], pos1: [-3.25, 2.24, 13.65],
      tgt0: [0.15, 1.82, 8.75],   tgt1: [0.42, 1.92, 8.35],
      fov0: 42, fov1: 42, ease: easeLinearSoft
    },
    {
      name: 'cat_under_skiff',
      start: 20.0, end: 24.5,
      // Cleanly above open slipway (z <= 7.22, y >= 1.42) — zero concrete deck clipping!
      pos0: [-1.92, 1.56, 7.22], pos1: [-2.58, 1.42, 6.86],
      tgt0: [-3.96, 0.96, 6.08], tgt1: [-3.96, 1.01, 6.08],
      fov0: 35, fov1: 33, ease: easeOutQuad
    },
    {
      name: 'sea_gust_sequence',
      start: 24.5, end: 29.8,
      pos0: [3.2, 4.35, 15.1],   pos1: [0.7, 4.45, 13.4],
      tgt0: [-4.4, 2.55, 8.8],   tgt1: [-5.3, 3.05, 7.2],
      fov0: 41, fov1: 41, ease: easeLinearSoft
    },
    {
      name: 'boat_cabin_interior',
      start: 29.8, end: 34.8,
      pos0: [-1.45, 1.76, -3.52], pos1: [-2.56, 1.44, -3.12],
      tgt0: [-4.32, 1.24, -2.52], tgt1: [-4.32, 1.22, -2.48],
      fov0: 38, fov1: 35, ease: easeInOutCubic
    },
    {
      name: 'warehouse_interior',
      start: 34.8, end: 39.2,
      // Smooth dolly across wide open roller shutter (z in [-0.30 .. -1.85], 100% clear of jib crane mast at z=-2.55!)
      pos0: [-4.45, 2.66, -0.35], pos1: [-5.10, 2.58, -1.85],
      tgt0: [-11.8, 2.86, -1.70], tgt1: [-11.8, 2.94, -1.60],
      fov0: 46, fov1: 46, ease: easeLinearSoft
    },
    {
      name: 'waiting_room_glass',
      start: 39.2, end: 43.4,
      pos0: [-4.65, 2.64, 5.15],  pos1: [-4.65, 2.58, 8.55],
      tgt0: [-11.4, 2.42, 6.05],  tgt1: [-11.2, 2.38, 6.65],
      fov0: 45, fov1: 45, ease: easeLinearSoft
    },
    {
      name: 'cutaway_underwater_descent',
      start: 43.4, end: 48.0,
      pos0: [8.4, 2.4, 24.2],   pos1: [9.8, -1.05, 22.6],
      tgt0: [7.0, -1.25, 12.2], tgt1: [9.2, -1.55, 11.8],
      fov0: 40, fov1: 40, ease: easeInOutCubic
    },
    {
      name: 'lighthouse_tetrapods_blink',
      start: 48.0, end: 53.0,
      pos0: [14.4, 4.9, -1.8],  pos1: [14.2, 5.3, -11.4],
      tgt0: [4.3, 3.85, -6.9],  tgt1: [4.3, 3.70, -6.9],
      fov0: 42, fov1: 42, ease: easeLinearSoft
    },
    {
      name: 'departing_boat_finale',
      start: 53.0, end: 60.0,
      pos0: [11.2, 5.6, 11.8],  pos1: [23.2, 15.0, 24.2],
      tgt0: [4.8, 1.1, 3.6],    tgt1: [0.6, 1.8, -0.5],
      fov0: 40, fov1: 38, ease: easeInOutCubic
    }
  ];

  const vPos = new THREE.Vector3();
  const vTgt = new THREE.Vector3();

  function evaluateTourCamera(t, camera) {
    const clampedT = clamp(t, 0, TOUR_DURATION - 0.0001);
    let shot = SHOTS[SHOTS.length - 1];
    for (let i = 0; i < SHOTS.length; i++) {
      if (clampedT >= SHOTS[i].start && clampedT < SHOTS[i].end) {
        shot = SHOTS[i];
        break;
      }
    }
    const rawU = clamp((clampedT - shot.start) / (shot.end - shot.start), 0, 1);
    const u = shot.ease ? shot.ease(rawU) : rawU;

    vPos.set(
      shot.pos0[0] + (shot.pos1[0] - shot.pos0[0]) * u,
      shot.pos0[1] + (shot.pos1[1] - shot.pos0[1]) * u,
      shot.pos0[2] + (shot.pos1[2] - shot.pos0[2]) * u
    );
    vTgt.set(
      shot.tgt0[0] + (shot.tgt1[0] - shot.tgt0[0]) * u,
      shot.tgt0[1] + (shot.tgt1[1] - shot.tgt0[1]) * u,
      shot.tgt0[2] + (shot.tgt1[2] - shot.tgt0[2]) * u
    );
    const fov = shot.fov0 + (shot.fov1 - shot.fov0) * u;

    camera.position.copy(vPos);
    camera.up.set(0, 1, 0);
    camera.lookAt(vTgt);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(true);
    return shot.name;
  }

  function installVideoExport(controller) {
    let exportActive = false;
    let exportFps = 60;
    let exportFrames = 3600;
    let savedCamState = null;

    function waitForPaint() {
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (!done) {
            done = true;
            resolve();
          }
        };
        requestAnimationFrame(() => finish());
        setTimeout(finish, 40);
      });
    }

    window.videoExport = {
      runs: ['tour'],

      async begin(runId, opts) {
        if (runId !== 'tour') {
          throw new Error('Unknown videoExport runId: ' + runId);
        }
        const fps = (opts && opts.fps && opts.fps > 0) ? opts.fps : 60;
        exportFps = fps;
        exportFrames = Math.round(TOUR_DURATION * fps);

        if (!exportActive) {
          savedCamState = controller.saveCameraState();
        }
        exportActive = true;
        controller.setExportMode(true);
        controller.syncViewportSize();

        // Prepare initial frame 0 state immediately
        evaluateTourCamera(0, controller.camera);
        controller.renderDeterministicFrame(0);
        await waitForPaint();

        return { frames: exportFrames };
      },

      async frame(i) {
        if (!exportActive) {
          throw new Error('videoExport.frame called before begin()');
        }
        const idx = clamp(i, 0, Math.max(0, exportFrames - 1));
        const t = idx / exportFps;
        controller.syncViewportSize();
        evaluateTourCamera(t, controller.camera);
        controller.renderDeterministicFrame(t);
        await waitForPaint();
      },

      end() {
        if (!exportActive) return;
        exportActive = false;
        controller.setExportMode(false);
        if (savedCamState) {
          controller.restoreCameraState(savedCamState);
          savedCamState = null;
        }
      }
    };
  }

  window.HARBOR_TOUR = {
    TOUR_DURATION,
    SHOTS,
    evaluateTourCamera,
    installVideoExport
  };
})();
