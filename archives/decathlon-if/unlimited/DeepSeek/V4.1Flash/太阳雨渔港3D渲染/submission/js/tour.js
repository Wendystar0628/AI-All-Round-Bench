/* =========================================================
   汐見漁港 — cinematic tour + fixed video export API
   ========================================================= */
(function (H) {
  'use strict';
  var DURATION = 62.0;
  var SHOTS = [
    { // 0 — far establishing: drift down over the sun-shower harbour
      t0: 0, t1: 6.5, fov: 30,
      from: { p: [52, 34, 56], t: [0.0, 0.6, -2.0] },
      to: { p: [38, 23, 42], t: [0.0, 0.5, -2.0] }
    },
    { // 1 — low glide along the foreground quay toward the berths
      t0: 6.5, t1: 12.0, fov: 38,
      from: { p: [-12.5, 4.0, 18.5], t: [6.0, 1.0, 4.5] },
      to: { p: [-2.0, 3.4, 15.5], t: [7.0, 1.1, 5.0] }
    },
    { // 2 — bollard gull close-up, it takes off as we push in
      t0: 12.0, t1: 16.5, fov: 30,
      from: { p: [8.6, 2.7, 11.4], t: [11.2, 1.05, 7.55] },
      to: { p: [9.7, 1.95, 9.9], t: [11.2, 1.0, 7.55] }
    },
    { // 3 — instrument cases, leaning umbrella, puddle reflections
      t0: 16.5, t1: 22.0, fov: 36,
      from: { p: [6.4, 2.8, 14.8], t: [1.7, 0.40, 10.5] },
      to: { p: [4.0, 2.0, 13.0], t: [1.6, 0.35, 10.3] }
    },
    { // 4 — the harbour cat by the overturned dinghy
      t0: 22.0, t1: 27.0, fov: 30,
      from: { p: [-1.2, 1.5, 12.8], t: [-4.2, 0.45, 10.0] },
      to: { p: [-2.7, 0.85, 11.4], t: [-4.4, 0.35, 10.05] }
    },
    { // 5 — a gust from the sea: nets, float ropes, flags in sequence
      t0: 27.0, t1: 32.5, fov: 40,
      from: { p: [4.0, 5.0, 16.8], t: [-8.0, 2.4, 7.2] },
      to: { p: [0.0, 4.2, 13.8], t: [-8.5, 2.1, 7.0] }
    },
    { // 6 — through the wheelhouse glass: radar, charts, thermos
      t0: 32.5, t1: 38.5, fov: 30,
      from: { p: [9.4, 2.3, 11.6], t: [7.9, 1.15, 5.6] },
      to: { p: [8.8, 1.55, 8.8], t: [7.9, 1.0, 5.6] }
    },
    { // 7 — the co-op warehouse, half-raised shutter, light shafts
      t0: 38.5, t1: 44.0, fov: 40,
      from: { p: [-4.0, 3.3, 7.4], t: [-15.6, 1.7, 0.8] },
      to: { p: [-6.2, 2.9, 5.6], t: [-15.4, 1.65, 0.9] }
    },
    { // 8 — the waiting room through its floor-to-ceiling glass
      t0: 44.0, t1: 48.5, fov: 40,
      from: { p: [17.0, 3.1, 23.4], t: [12.4, 1.35, 14.2] },
      to: { p: [14.6, 2.6, 21.8], t: [12.4, 1.30, 14.2] }
    },
    { // 9 — sink past the base rim into the water cutaway
      t0: 48.5, t1: 53.5, fov: 36,
      from: { p: [33.5, 1.2, 10.5], t: [18.5, -3.2, -6.0] },
      to: { p: [30.5, -0.8, 4.0], t: [18.5, -3.4, -6.0] }
    },
    { // 10 — the lighthouse, tetrapods and turning foam
      t0: 53.5, t1: 58.0, fov: 40,
      from: { p: [19.5, 8.6, -19.5], t: [8.6, 4.0, -13.3] },
      to: { p: [16.0, 7.2, -17.2], t: [8.6, 4.1, -13.3] }
    },
    { // 11 — follow the departing boat, then pull up over the harbour
      t0: 58.0, t1: 62.0, fov: 32,
      custom: 'boat'
    }
  ];

  var cam = null;

  function shotCamera(s, t) {
    var u = H.clamp((t - s.t0) / (s.t1 - s.t0), 0, 1);
    var e = H.easeInOut(u);
    var pos, target;
    if (s.custom === 'boat') {
      var bp = H.boatPose ? H.boatPose(t) : { x: 11.6, y: -0.3, z: -4.8 };
      var k = H.easeInOut(H.clamp(u * 0.92, 0, 1));
      var startPos = new THREE.Vector3(bp.x + 6.8, 4.6, bp.z + 5.8);
      var endPos = new THREE.Vector3(41, 24, 19);
      var startT = new THREE.Vector3(bp.x, bp.y + 0.9, bp.z);
      var endT = new THREE.Vector3(4, 0.5, -5);
      pos = startPos.lerp(endPos, k);
      var tk = H.easeInOut(H.clamp(u * 0.80, 0, 1));
      target = startT.lerp(endT, tk);
      var fov = H.lerp(30, 33, k);
      return { pos: pos, target: target, fov: fov };
    }
    var a = new THREE.Vector3(s.from.p[0], s.from.p[1], s.from.p[2]);
    var b = new THREE.Vector3(s.to.p[0], s.to.p[1], s.to.p[2]);
    pos = a.lerp(b, e);
    var ta = new THREE.Vector3(s.from.t[0], s.from.t[1], s.from.t[2]);
    var tb = new THREE.Vector3(s.to.t[0], s.to.t[1], s.to.t[2]);
    target = ta.lerp(tb, e);
    return { pos: pos, target: target, fov: s.fov };
  }

  function cameraAt(t) {
    if (!cam) cam = H.camera;
    t = H.clamp(t, 0, DURATION - 0.0001);
    var s = SHOTS[SHOTS.length - 1];
    for (var i = 0; i < SHOTS.length; i++) {
      if (t >= SHOTS[i].t0 && t < SHOTS[i].t1) { s = SHOTS[i]; break; }
    }
    var r = shotCamera(s, t);
    cam.position.copy(r.pos);
    cam.lookAt(r.target);
    if (Math.abs(cam.fov - r.fov) > 0.001) {
      cam.fov = r.fov;
      cam.updateProjectionMatrix();
    }
  }
  H.updateCameraTour = cameraAt;
  H.TOUR_DURATION = DURATION;

  // -----------------------------------------------------------------
  // video export API
  // -----------------------------------------------------------------
  var active = false;
  var fps = 60;

  var api = {
    runs: ['tour'],
    begin: async function (runId, opts) {
      if (runId !== 'tour') throw new Error('unknown run: ' + runId);
      if (H.ensureSize) H.ensureSize();
      fps = Math.max(1, Math.round((opts && opts.fps) || 60));
      active = true;
      H.videoActive = true;
      if (H.resetLife) H.resetLife();
      H.time = 0;
      H.SU.uTime.value = 0;
      cameraAt(0);
      H.renderNow(0);
      return { frames: Math.max(1, Math.round(DURATION * fps)) };
    },
    frame: async function (i) {
      if (!active) return;
      if (H.ensureSize) H.ensureSize();
      H.renderNow(i / fps);
    },
    end: function () {
      active = false;
      H.videoActive = false;
      if (H.resumeNormal) H.resumeNormal();
      if (H.setCameraFov) H.setCameraFov(31);
      if (H.resetLife) H.resetLife();
      H.time = 0;
      H.SU.uTime.value = 0;
      if (H.updateCamera) H.updateCamera(1);
    }
  };
  window.videoExport = api;

})(window.H);
