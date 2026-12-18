// Deterministic ~60-second cinematic tour sequence for window.videoExport ('tour').
// Returns { pos, target, fov } cleanly for any time t in [0, TOUR_DURATION].

export const TOUR_DURATION = 60.0;

function smoothstep01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function lerpVec(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

// Each shot cuts cleanly (like anime storyboards) with gentle eased camera motion inside each shot.
const SHOTS = [
  // 1. Establishing Wide Hero (远景): high outer harbor framing entire 44x44 cutaway diorama cleanly
  {
    t0: 0.0, t1: 6.5, fov0: 38, fov1: 37,
    p0: [38.0, 25.5, 42.0], p1: [31.5, 21.5, 36.0],
    l0: [-1.2, 1.3, -1.2],  l1: [-1.2, 1.4, -1.0],
  },
  // 2. Berth Lateral Glide (中景): skim quay basin across moored fishing boats & buoys
  {
    t0: 6.5, t1: 12.0, fov0: 38, fov1: 38,
    p0: [12.5, 5.2, 11.8], p1: [11.8, 5.0, -5.8],
    l0: [-2.0, 1.8, 1.5],  l1: [-1.8, 2.0, -6.5],
  },
  // 3. Bollard Seagull Close-Up (特写): gently push in, gull flaps & takes off!
  {
    t0: 12.0, t1: 16.5, fov0: 34, fov1: 32,
    p0: [5.4, 3.6, 11.8], p1: [2.8, 2.8, 9.8],
    l0: [0.8, 2.05, 7.55], l1: [0.8, 2.55, 7.3],
  },
  // 4. Traces of Life & Puddle Reflection (中景): instrument cases, clear umbrella, reflective puddle
  {
    t0: 16.5, t1: 21.5, fov0: 36, fov1: 36,
    p0: [-1.2, 3.1, 16.0], p1: [1.3, 2.75, 14.2],
    l0: [0.6, 1.75, 10.1], l1: [0.9, 1.85, 9.95],
  },
  // 5. Harbor Cat under Inverted Skiff (特写): low peek right inside open arch; cat looks straight up!
  {
    t0: 21.5, t1: 26.5, fov0: 34, fov1: 32,
    p0: [2.75, 1.88, 18.6], p1: [2.68, 1.72, 17.5],
    l0: [2.62, 1.54, 15.2], l1: [2.62, 1.58, 15.25],
  },
  // 6. Sea Gust Sweeping Across Harbor (中景): nets, float balls, windsock, hillside trees sway sequentially
  {
    t0: 26.5, t1: 31.5, fov0: 38, fov1: 38,
    p0: [10.8, 6.4, 24.5], p1: [6.5, 5.8, 23.0],
    l0: [-4.0, 2.8, 10.5], l1: [-5.5, 3.2, 8.5],
  },
  // 7. Boat 2 Cockpit Interior Close-Up (特写): lower eye-level framing straight through glass into wheelhouse!
  {
    t0: 31.5, t1: 37.0, fov0: 36, fov1: 32,
    p0: [2.8, 2.02, -4.4], p1: [1.35, 1.95, -5.2],
    l0: [-1.55, 1.72, -6.95], l1: [-1.62, 1.76, -7.08],
  },
  // 8. Alley & Warehouse Interior (中景): past glowing vending machine into raised shutter & sunbeams
  {
    t0: 37.0, t1: 42.5, fov0: 42, fov1: 40,
    p0: [-3.5, 3.45, 2.6], p1: [-5.2, 3.15, -2.0],
    l0: [-12.2, 2.95, -2.6], l1: [-13.4, 3.0, -3.7],
  },
  // 9. Waiting Room Floor-to-Ceiling Glass (中景): dolly across windows showing benches, radio, timetable, clock
  {
    t0: 42.5, t1: 48.0, fov0: 36, fov1: 36,
    p0: [-15.8, 3.2, 15.6], p1: [-8.6, 3.1, 14.8],
    l0: [-13.4, 2.65, 8.0], l1: [-12.2, 2.75, 7.6],
  },
  // 10. Cutaway Wall & Underwater Seabed (中景): descend beside translucent teal cutaway & fish school
  {
    t0: 48.0, t1: 53.0, fov0: 38, fov1: 38,
    p0: [28.5, 3.8, 25.5], p1: [26.8, -1.6, 17.5],
    l0: [12.0, -1.2, 9.5], l1: [13.5, -1.5, 9.8],
  },
  // 11. Breakwater Lighthouse & Tetrapods (中景): pull slightly back so dome spire & foam breathe cleanly!
  {
    t0: 53.0, t1: 56.8, fov0: 42, fov1: 40,
    p0: [20.5, 6.8, -1.8], p1: [18.2, 6.2, -6.5],
    l0: [5.8, 4.8, -13.8], l1: [5.8, 5.1, -13.8],
  },
  // 12. Ascending Finale Following Boat 4 Wake (远景): rise high behind returning white fishing boat
  {
    t0: 56.8, t1: 60.0, fov0: 37, fov1: 38,
    p0: [20.5, 10.5, 18.5], p1: [29.5, 18.5, 31.0],
    l0: [5.5, 1.4, 2.2],    l1: [-0.5, 1.4, -1.0],
  },
];

export function evaluateTourCamera(tRaw) {
  const t = Math.max(0, Math.min(TOUR_DURATION, tRaw));
  for (let i = 0; i < SHOTS.length; i++) {
    const s = SHOTS[i];
    if (t <= s.t1 || i === SHOTS.length - 1) {
      const k = smoothstep01((t - s.t0) / Math.max(0.001, s.t1 - s.t0));
      return {
        shotIndex: i,
        pos: lerpVec(s.p0, s.p1, k),
        target: lerpVec(s.l0, s.l1, k),
        fov: s.fov0 + (s.fov1 - s.fov0) * k,
      };
    }
  }
  const last = SHOTS[SHOTS.length - 1];
  return { shotIndex: SHOTS.length - 1, pos: last.p1, target: last.l1, fov: last.fov1 };
}
