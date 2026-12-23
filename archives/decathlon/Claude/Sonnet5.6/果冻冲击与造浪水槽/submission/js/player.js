// Deterministic playback of a demo: video time -> simulated time (with slow
// motion), scripted events on simulation steps and a smooth camera path.

const RATE_DT = 1 / 2000;

function rateAt(curve, t) {
  if (t <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (t <= curve[i][0]) {
      const [t0, r0] = curve[i - 1], [t1, r1] = curve[i];
      const u = (t - t0) / (t1 - t0);
      return r0 + (r1 - r0) * u * u * (3 - 2 * u);
    }
  }
  return curve[curve.length - 1][1];
}

// Catmull-Rom through the camera keys (monotone enough for gentle moves)
function cameraAt(keys, t) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (t > keys[i + 1][0]) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
  const h = k2[0] - k1[0];
  const u = (t - k1[0]) / h;
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const interp = (f) => {
    const p1 = f(k1[1]), p2 = f(k2[1]);
    // finite-difference tangents, clamped so the path never overshoots a hold
    let m1 = ((p2 - f(k0[1])) / (k2[0] - k0[0] || 1)) * h;
    let m2 = ((f(k3[1]) - p1) / (k3[0] - k1[0] || 1)) * h;
    const d = p2 - p1;
    if (i === 0) m1 = d * 0.6;
    if (i === n - 2) m2 = 0;
    const lim = 2.2 * Math.abs(d);
    m1 = Math.max(-lim, Math.min(lim, m1));
    m2 = Math.max(-lim, Math.min(lim, m2));
    return h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
  };
  return {
    target: [interp((p) => p.target[0]), interp((p) => p.target[1]), interp((p) => p.target[2])],
    yaw: interp((p) => p.yaw),
    pitch: interp((p) => p.pitch),
    dist: interp((p) => p.dist),
    fov: interp((p) => p.fov),
  };
}

export class DemoPlayer {
  constructor(demo, scene) {
    this.demo = demo;
    this.scene = scene;
    this.duration = demo.duration;
    // integrate the rate curve once: simulated time at each video instant
    const n = Math.ceil(demo.duration / RATE_DT) + 2;
    this.table = new Float64Array(n);
    for (let i = 1; i < n; i++) this.table[i] = this.table[i - 1] + rateAt(demo.rate, (i - 0.5) * RATE_DT) * RATE_DT;
    this.events = demo.events.slice().sort((a, b) => a[0] - b[0]);
  }

  async start() {
    this.next = 0;
    this.steps = 0;
    await this.scene.reset(this.demo.params, true);
    this._fire();
  }

  simTime(t) {
    const x = Math.min(this.table.length - 1.001, Math.max(0, t / RATE_DT));
    const i = Math.floor(x);
    return this.table[i] + (this.table[i + 1] - this.table[i]) * (x - i);
  }

  camera(t) {
    return cameraAt(this.demo.camera, t);
  }

  _fire() {
    const simNow = this.steps * this.scene.dt;
    while (this.next < this.events.length && this.events[this.next][0] <= simNow + this.scene.dt * 0.5) this.events[this.next++][1](this.scene);
  }

  // advance the simulation to the state shown at video time t
  async seek(t, budget = Infinity) {
    const target = Math.round(this.simTime(t) / this.scene.dt);
    let n = 0;
    while (this.steps < target && n < budget) {
      this._fire();
      this.scene.step();
      this.steps++;
      n++;
    }
    await this.scene.flush?.();
    return this.steps >= target;
  }
}
