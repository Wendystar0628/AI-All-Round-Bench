import * as THREE from 'three';
import { boatSchedule, boatPathAt } from './env.js';
import { clamp, lerp, easeInOut, easeOut, smoothstep } from './util.js';

// ---------------------------------------------------------------------------
// The built-in 'tour' camera run: ~60 seconds, twelve shots mixing wide,
// medium and close framings. Pure function of time T.
// ---------------------------------------------------------------------------

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// each shot: { t0, t1, ease, cam(u) -> { pos, target } }
const shots = [
  // 1. wide: push in from outside the port toward the L-shaped quay
  {
    t0: 0, t1: 6, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(-36, -26, u), lerp(20, 15, u), lerp(40, 27, u)),
      target: V(lerp(-2, 2, u), lerp(0, 0.5, u), lerp(-4, -8, u))
    })
  },
  // 2. medium: track along the quay past the moored boats and buoys
  {
    t0: 6, t1: 11, ease: (x) => x,
    cam: (u) => {
      const z = lerp(7, -7.5, u);
      return { pos: V(3.2, lerp(3.4, 2.9, u), z), target: V(11.2, 1.1, z - 3.2) };
    }
  },
  // 3. close: the gull on the bollard, slight push-in (it flushes)
  {
    t0: 11, t1: 15, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(20.0, 14.5, u), lerp(4.5, 2.5, u), lerp(11.0, 5.0, u)),
      target: V(13.55, 2.3, 4.0)
    })
  },
  // 4. medium: instrument cases + transparent umbrella + puddle reflections
  {
    t0: 15, t1: 20, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(0.5, 3.2, u), lerp(3.1, 2.4, u), lerp(12.5, 10.6, u)),
      target: V(lerp(2.5, 4.5, u), 1.6, lerp(8.6, 7.6, u))
    })
  },
  // 5. close: the cat under the overturned sampan looks up at the camera
  {
    t0: 20, t1: 24, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(-4.8, -6.6, u), lerp(2.0, 1.75, u), lerp(6.9, 7.25, u)),
      target: V(-8.0, 1.58, 7.3)
    })
  },
  // 6. medium: a gust arrives — nets, float line and pennants stir in turn
  {
    t0: 24, t1: 29, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(-8.0, -11.0, u), lerp(3.6, 3.0, u), lerp(14.5, 12.5, u)),
      target: V(-13.5, 2.0, 9.8)
    })
  },
  // 7. close: through the open cabin door toward the wheel, radar and thermos
  {
    t0: 29, t1: 34, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(11.2, 11.7, u), lerp(1.5, 1.15, u), lerp(-4.2, -6.0, u)),
      target: V(11.9, 0.95, -8.4)
    })
  },
  // 8. medium: along the alley to the half-raised shutter, light shafts inside
  {
    t0: 34, t1: 39, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(-4.5, -8.0, u), lerp(2.9, 2.5, u), lerp(9.5, 12.0, u)),
      target: V(-14.5, 2.3, 15.2)
    })
  },
  // 9. medium: track across the waiting room glass — bench, radio, clock
  {
    t0: 39, t1: 44, ease: (x) => x,
    cam: (u) => ({
      pos: V(lerp(-5.5, 2.5, u), 2.5, 12.6),
      target: V(lerp(-1.5, 1.5, u), 2.1, 17.0)
    })
  },
  // 10. medium: sink along the base side wall — wall section, seabed, fish
  {
    t0: 44, t1: 49, ease: easeInOut,
    cam: (u) => ({
      pos: V(-30, lerp(6.5, 0.8, u), lerp(-1.0, -5.0, u)),
      target: V(lerp(-20, -17, u), lerp(-0.5, -3.0, u), lerp(-7, -10, u))
    })
  },
  // 11. medium: the lighthouse at the breakwater tip, waves among tetrapods
  {
    t0: 49, t1: 54, ease: easeInOut,
    cam: (u) => ({
      pos: V(lerp(-13, -8.5, u), lerp(3.8, 3.0, u), lerp(-7.5, -10.5, u)),
      target: V(-3.2, 3.4, -17.2)
    })
  },
  // 12. wide: rise following the departing white boat and its wake
  {
    t0: 54, t1: 60, ease: easeInOut,
    cam: (u) => {
      const s = boatSchedule(54 + u * 6);
      let bu = 0;
      if (s.phase === 'out') bu = s.u * 0.45;
      else if (s.phase === 'loop') bu = 0.45 + s.u * 0.30;
      else if (s.phase === 'back') bu = 0.75 + s.u * 0.25;
      const bp = boatPathAt(bu);
      const off = V(lerp(5, 15, u), lerp(2.5, 13, u), lerp(7, 19, u));
      return {
        pos: V(bp.x + off.x, off.y, bp.z + off.z),
        target: V(bp.x, 0.6, bp.z)
      };
    }
  }
];

export const TOUR_DURATION = 60;

export function tourCamera(T) {
  const t = clamp(T, 0, TOUR_DURATION - 1e-6);
  let shot = shots[shots.length - 1];
  for (const s of shots) {
    if (t >= s.t0 && t < s.t1) { shot = s; break; }
  }
  const u = clamp((t - shot.t0) / (shot.t1 - shot.t0), 0, 1);
  const e = shot.ease(u);
  return shot.cam(e);
}
