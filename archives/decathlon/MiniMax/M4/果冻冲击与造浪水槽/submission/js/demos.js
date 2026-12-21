/* 四段预置演示（初版，随调参更新） */
(function (root) {
  'use strict';
  const M = root.M3;
  const ease = (u) => u * u * (3 - 2 * u);
  function kf(t, keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t < keys[i][0]) {
        const a = keys[i - 1], b = keys[i];
        if (b[2]) return a[1];
        const u = ease((t - a[0]) / (b[0] - a[0]));
        return M.v3.lerp(a[1], b[1], u);
      }
    }
    return keys[keys.length - 1][1];
  }
  function scaleFn(keys) {
    return (t) => {
      if (t <= keys[0][0]) return keys[0][1];
      for (let i = 1; i < keys.length; i++) {
        if (t < keys[i][0]) { const a = keys[i - 1], b = keys[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); }
      }
      return keys[keys.length - 1][1];
    };
  }
  const Demos = {};
  Demos['jelly-center'] = {
    title: '正中单击', scene: 'jelly', duration: 7.6,
    setup(app) { const s = app.scene; s.params.target = 0; s.trigger('center', { target: 0, mass: 0.7, radius: 0.036, height: 0.3, mat: 'steel' }); },
    events: [],
    scale: scaleFn([[0, 1], [0.2, 1], [0.26, 0.18], [0.62, 0.18], [0.74, 1]]),
    camera(t, cam) {
      cam.pos = kf(t, [[0, [0.0, 0.34, 0.98]], [0.3, [0.06, 0.27, 0.72]], [0.9, [0.1, 0.3, 0.86]], [7.6, [0.12, 0.34, 1.0]]]);
      cam.target = kf(t, [[0, [0.0, 0.13, 0]], [0.3, [0.0, 0.08, 0]], [7.6, [0.0, 0.08, 0]]]);
      cam.fov = 32;
    },
  };
  Demos['jelly-multi'] = {
    title: '连击', scene: 'jelly', duration: 9.6,
    setup(app) { const s = app.scene; s.params.target = 0; s.trigger('multi', { target: 0, mass: 0.7, radius: 0.036, height: 0.3, masses: [0.35, 0.7, 2.2], times: [0, 0.9, 1.8] }); },
    events: [],
    scale: scaleFn([[0, 1], [2.05, 1], [2.12, 0.16], [2.75, 0.16], [2.9, 1]]),
    camera(t, cam) {
      cam.pos = kf(t, [[0, [0.1, 0.36, 1.0]], [2.0, [0.0, 0.3, 0.8]], [3.2, [0.05, 0.34, 0.9]], [9.6, [0.1, 0.4, 1.05]]]);
      cam.target = kf(t, [[0, [0.0, 0.1, 0]], [9.6, [0.0, 0.07, 0]]]);
      cam.fov = 32;
    },
  };
  Demos['jelly-offset'] = {
    title: '偏击', scene: 'jelly', duration: 7.6,
    setup(app) {
      const s = app.scene; s.params.target = 0;
      s.spawnBall({ c: [0.2, 0.034, 0.05], R: 0.034, M: 0.5, mat: 'stone' });
      s.trigger('offset', { target: 0, mass: 0.9, radius: 0.038, height: 0.3, vx: 1.0, off: -0.055, mat: 'steel' });
    },
    events: [],
    scale: scaleFn([[0, 1], [0.2, 1], [0.26, 0.2], [0.6, 0.2], [0.72, 1]]),
    camera(t, cam) {
      cam.pos = kf(t, [[0, [-0.05, 0.36, 1.0]], [0.5, [0.02, 0.3, 0.78]], [2.0, [0.16, 0.3, 0.85]], [7.6, [0.2, 0.36, 1.0]]]);
      cam.target = kf(t, [[0, [0.0, 0.1, 0]], [2.0, [0.12, 0.06, 0.02]], [7.6, [0.14, 0.06, 0.02]]]);
      cam.fov = 32;
    },
  };
  root.Demos = Demos;
})(typeof window !== 'undefined' ? window : globalThis);
