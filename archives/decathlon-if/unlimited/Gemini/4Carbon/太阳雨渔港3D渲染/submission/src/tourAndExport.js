import { clamp, lerp, smootherstep } from './prng.js';

export const TOUR_DURATION = 60.0; // 60 seconds total for 'tour'

const TOUR_SHOTS = [
  // Shot 1 (0.0 - 5.5s): 远景 — High outer-harbor aerial push-in framing full square diorama base, L-quay, lighthouse & sunshower
  {
    t0: 0.0, t1: 5.5,
    pos0: [35.2, 22.4, 36.2], pos1: [24.2, 14.2, 25.2],
    look0: [-0.4, -0.3, 0.2], look1: [-1.0, 1.6, -2.2],
    fov0: 40, fov1: 39,
  },
  // Shot 2 (5.5 - 10.5s): 中景 — Lateral glide along quay berths, moored white fishing boats, posterized reflections & buoys
  {
    t0: 5.5, t1: 10.5,
    pos0: [9.6, 4.45, 3.8], pos1: [8.8, 4.05, -8.4],
    look0: [-2.4, 1.25, 1.2], look1: [-2.2, 1.32, -8.2],
    fov0: 38, fov1: 38,
  },
  // Shot 3 (10.5 - 15.0s): 特写 — Perched seagull on matte-black bollard; pushes in, seagull flaps off toward distant rainbow sky
  {
    t0: 10.5, t1: 15.0,
    pos0: [8.6, 3.05, 8.1], pos1: [6.4, 2.45, 6.1],
    look0: [4.95, 2.18, 4.32], look1: [5.35, 3.25, 2.4],
    fov0: 34, fov1: 34,
  },
  // Shot 4 (15.0 - 20.0s): 中景 — Silver instrument hard cases, beaded transparent umbrella on steps & puddle reflecting boats/lamp/gulls!
  {
    t0: 15.0, t1: 20.0,
    pos0: [3.95, 2.30, 14.55], pos1: [3.65, 2.16, 13.75],
    look0: [2.25, 1.50, 8.50], look1: [2.35, 1.50, 8.30],
    fov0: 42, fov1: 40,
  },
  // Shot 5 (20.0 - 24.5s): 特写 — Harbor cat sheltering under upside-down cedar sampan, lifting head to gaze at the lens
  {
    t0: 20.0, t1: 24.5,
    pos0: [1.14, 1.06, 5.50], pos1: [1.46, 0.96, 5.80],
    look0: [2.55, 0.88, 6.18], look1: [2.55, 0.89, 6.18],
    fov0: 34, fov1: 31,
  },
  // Shot 6 (24.5 - 29.5s): 中景 — Sea gust sweeping across water ripples, flags, windsock, drying net, float string & hillside trees
  {
    t0: 24.5, t1: 29.5,
    pos0: [2.2, 4.4, -3.6], pos1: [0.2, 4.0, -5.2],
    look0: [-5.2, 3.05, -11.4], look1: [-5.0, 3.15, -12.4],
    fov0: 42, fov1: 42,
  },
  // Shot 7 (29.5 - 34.5s): 特写 — Unobstructed push toward Boat #2 wheelhouse glass: wheel, glowing radar/fishfinder, chart, thermos/mug, raincoat & omamori/photo
  {
    t0: 29.5, t1: 34.5,
    pos0: [0.45, 1.50, -1.18], pos1: [-0.68, 1.25, -1.44],
    look0: [-2.58, 0.98, -1.56], look1: [-2.65, 0.97, -1.55],
    fov0: 38, fov1: 36,
  },
  // Shot 8 (34.5 - 39.5s): 中景 — Street glide past glowing vending machine, bucket/net & half-raised shutter into Warehouse sunbeams, ceiling caustics & rain boots
  {
    t0: 34.5, t1: 39.5,
    pos0: [-3.15, 2.52, 6.05], pos1: [-5.65, 2.34, 11.55],
    look0: [-10.6, 2.60, 8.6], look1: [-14.2, 3.15, 11.4],
    fov0: 42, fov1: 42,
  },
  // Shot 9 (39.5 - 44.0s): 中景 — Lateral glide outside Ferry Waiting Room floor-to-ceiling glass: benches, vintage radio, crooked clock, timetable, kettle & pothos
  {
    t0: 39.5, t1: 44.0,
    pos0: [-5.6, 2.74, 2.1], pos1: [-5.6, 2.66, -3.6],
    look0: [-13.3, 2.58, 1.0], look1: [-13.5, 2.58, -1.7],
    fov0: 41, fov1: 41,
  },
  // Shot 10 (44.0 - 49.5s): 中景 — Descending diorama side cross-section: seawall tidal lines, seabed gravel, sunken tires, anchor & scattering two-tone fish
  {
    t0: 44.0, t1: 49.5,
    pos0: [12.4, 2.35, 27.6], pos1: [11.8, -1.45, 24.2],
    look0: [10.0, -0.75, 15.5], look1: [11.2, -2.25, 14.5],
    fov0: 38, fov1: 38,
  },
  // Shot 11 (49.5 - 54.5s): 中景 — Breakwater red-and-white lighthouse & surging tetrapod foam as rare passing cloud triggers daytime lamp glow
  {
    t0: 49.5, t1: 54.5,
    pos0: [21.0, 5.2, -3.5], pos1: [19.0, 4.5, -6.2],
    look0: [8.6, 3.55, -14.3], look1: [8.5, 3.70, -14.3],
    fov0: 39, fov1: 38,
  },
  // Shot 12 (54.5 - 60.0s): 远景 — Rising high behind returning white fishing boat (#4) and its cel-shaded white V-wake back to diorama overview
  {
    t0: 54.5, t1: 60.0,
    pos0: [18.8, 8.8, 2.4], pos1: [35.2, 22.4, 36.2],
    look0: [7.6, 0.6, -8.2], look1: [-0.4, -0.3, 0.2],
    fov0: 41, fov1: 40,
  },
];

export function evaluateTourCamera(t, camera) {
  const tc = clamp(t, 0, TOUR_DURATION);
  let shot = TOUR_SHOTS[TOUR_SHOTS.length - 1];
  for (const s of TOUR_SHOTS) {
    if (tc >= s.t0 && tc < s.t1) {
      shot = s;
      break;
    }
  }
  const rawU = clamp((tc - shot.t0) / (shot.t1 - shot.t0 || 1), 0, 1);
  const u = lerp(rawU, smootherstep(0, 1, rawU), 0.45);

  camera.position.set(
    lerp(shot.pos0[0], shot.pos1[0], u),
    lerp(shot.pos0[1], shot.pos1[1], u),
    lerp(shot.pos0[2], shot.pos1[2], u)
  );
  camera.up.set(0, 1, 0);
  camera.fov = lerp(shot.fov0, shot.fov1, u);
  camera.lookAt(
    lerp(shot.look0[0], shot.look1[0], u),
    lerp(shot.look0[1], shot.look1[1], u),
    lerp(shot.look0[2], shot.look1[2], u)
  );
  camera.updateProjectionMatrix();
}

/**
 * Installs the required window.videoExport fixed interface (Section 10.7).
 */
export function setupVideoExport({
  camera,
  controls,
  renderer,
  stepAndRenderAtTime,
  setExportActive,
  restoreInteractiveView,
}) {
  let activeRun = null;
  let activeFps = 30;
  let totalFrames = 0;

  window.videoExport = {
    runs: ['tour'],

    async begin(runId = 'tour', options = {}) {
      if (runId !== 'tour') {
        throw new Error(`Unknown runId: ${runId}`);
      }
      const fps = Number(options.fps) > 0 ? Number(options.fps) : 30;
      activeRun = runId;
      activeFps = fps;
      totalFrames = Math.round(TOUR_DURATION * fps);

      setExportActive(true);
      controls.enabled = false;

      // Reset to initial state of tour (frame 0 -> t = 0) and render synchronously
      evaluateTourCamera(0, camera);
      stepAndRenderAtTime(0, true);
      const gl = renderer.getContext();
      if (gl && gl.finish) gl.finish();

      return { frames: totalFrames };
    },

    async frame(i) {
      if (!activeRun) {
        await window.videoExport.begin('tour', { fps: activeFps });
      }
      const frameIndex = Math.max(0, Number(i) || 0);
      const exactTime = frameIndex / activeFps;

      evaluateTourCamera(exactTime, camera);
      stepAndRenderAtTime(exactTime, true);

      const gl = renderer.getContext();
      if (gl && gl.finish) gl.finish();
    },

    end() {
      activeRun = null;
      setExportActive(false);
      controls.enabled = true;
      restoreInteractiveView();
      stepAndRenderAtTime(0, false);
    },
  };
}
