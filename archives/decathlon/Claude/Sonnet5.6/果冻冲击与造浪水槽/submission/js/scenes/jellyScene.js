// Scene wrapper around the jelly world: reset/settle cache, fixed-step advance,
// the three impact triggers and the renderer.
import { JellyWorld, DT, JELLIES, BALL_TYPES } from '../jelly/world.js';
import { JellyView } from '../render/jellyView.js';

export const JELLY_DEFAULTS = { softness: 1, toughness: 1, mass: 3, height: 0.5, ball: 'steel', target: 0 };

const TOPS = [0.161, 0.156, 0.2];

export class JellyScene {
  constructor(device, kernel) {
    this.kind = 'jelly';
    this.kernel = kernel;
    this.params = { ...JELLY_DEFAULTS };
    this.dt = DT;
    this.cache = new Map();
    this.queue = [];
    this.acc = 0;
    this.world = this._build();
    // without a device the scene still simulates (used by headless tests)
    this.view = device ? new JellyView(device, this.world) : null;
    this.defaultPose = { target: [0.0, 0.09, 0.0], yaw: 0.16, pitch: 0.43, dist: 1.42, fov: 0.6 };
  }

  _build() {
    const world = new JellyWorld(this.kernel, { softness: this.params.softness, toughness: this.params.toughness });
    const key = this.params.softness.toFixed(3);
    const state = this.cache.get(key);
    if (state) world.restore(state);
    else {
      world.settle();
      this.cache.set(key, world.snapshot());
    }
    return world;
  }

  get time() {
    return this.world.time;
  }

  // `demo` performances bring their own parameters; endDemo() hands back the visitor's
  reset(params, demo) {
    if (demo) {
      this.saved = this.saved || { ...this.params };
      this.params = { ...JELLY_DEFAULTS, ...params };
    }
    this.queue.length = 0;
    this.acc = 0;
    this.world = this._build();
    this.view?.setWorld(this.world);
  }

  endDemo() {
    if (!this.saved) return;
    this.params = this.saved;
    this.saved = null;
    this.world.applyParams({ softness: this.params.softness, toughness: this.params.toughness });
  }

  // double click: drop the selected ball where the pointer ray meets the table
  // or a jelly
  pick(app, eye, dir) {
    if (dir[1] > -0.02) return;
    for (let t = 0.2; t < 5; t += 0.008) {
      const x = eye[0] + dir[0] * t, y = eye[1] + dir[1] * t, z = eye[2] + dir[2] * t;
      if (Math.abs(x) > 0.7 || Math.abs(z) > 0.46) continue;
      if (y <= Math.max(0.005, this.surfaceHeight(x, z))) {
        app.trigger(() => this.dropAt(x, z));
        return;
      }
    }
  }

  setParams(p) {
    Object.assign(this.params, p);
    this.world.applyParams({ softness: this.params.softness, toughness: this.params.toughness });
  }

  // run `fn` after `delay` seconds of simulated time
  schedule(delay, fn) {
    this.queue.push({ t: this.world.time + delay, fn });
    this.queue.sort((a, b) => a.t - b.t);
  }

  step() {
    while (this.queue.length && this.queue[0].t <= this.world.time + DT * 0.5) this.queue.shift().fn(this);
    this.world.step();
  }

  // real-time stepping; returns the number of fixed steps taken
  advance(seconds, budget = 40) {
    this.acc += seconds;
    let n = 0;
    while (this.acc >= DT && n < budget) {
      this.step();
      this.acc -= DT;
      n++;
    }
    if (n === budget) this.acc = 0;
    return n;
  }

  takeEvents() {
    return this.world.takeEvents();
  }

  drop(type, x, z, height, mass, velocity = [0, 0, 0]) {
    const def = BALL_TYPES[type];
    const top = this.surfaceHeight(x, z);
    return this.world.addBall({ type, position: [x, top + def.radius + height, z], velocity, mass: mass ?? def.mass });
  }

  // highest point of any jelly below (x, z)
  surfaceHeight(x, z) {
    const soft = this.world.soft;
    let h = 0;
    for (let i = 0; i < soft.nv; i++) {
      const dx = soft.x[i * 4] - x, dz = soft.x[i * 4 + 2] - z;
      if (dx * dx + dz * dz < 0.0016) h = Math.max(h, soft.x[i * 4 + 1]);
    }
    return h;
  }

  centreOf(index) {
    const a = this.world.soft.bodies[index].aabb;
    return [(a[0] + a[3]) / 2, a[4], (a[2] + a[5]) / 2];
  }

  // the three impacts of the control panel
  impact(kind) {
    const { target, ball, mass, height } = this.params;
    const [cx, , cz] = this.centreOf(target);
    const reach = [0.085, 0.082, 0.062][target];
    if (kind === 'center') {
      this.drop(ball, cx, cz, height, mass);
    } else if (kind === 'offset') {
      // a slanting blow high on one side: the jelly tilts and slides away from it
      const side = target === 2 ? 1 : -1;
      const def = BALL_TYPES[ball];
      const speed = Math.sqrt(2 * 9.81 * height) * [1.05, 0.9, 0.68][target];
      const top = this.centreOf(target)[1];
      this.world.addBall({
        type: ball, mass,
        position: [cx + side * (reach + 0.17), top + def.radius * [0.25, 0.45, 0.7][target] + height * 0.1, cz + 0.045],
        velocity: [-side * speed, -0.35, -0.04],
      });
    } else {
      const seq = [['brass', 0.62, 0.55, -0.012, 0.004], [ball, 0.86, 1.0, 0.018, 0.01], [ball === 'iron' ? 'iron' : 'stone', 1.25, 1.9, -0.006, -0.008]];
      let delay = 0;
      for (const [type, hk, mk, ox, oz] of seq) {
        const h = Math.min(1.3, height * hk), m = Math.min(10, mass * mk);
        this.schedule(delay, () => this.drop(type, cx + ox, cz + oz, h, m));
        delay += 0.36;
      }
    }
  }

  // drop one ball at a point picked on the table
  dropAt(x, z) {
    const { ball, mass, height } = this.params;
    this.drop(ball, x, z, height, mass);
  }

  render(encoder, camera) {
    this.view.render(encoder, camera, this.world.time);
  }

  resize(w, h) {
    this.view.resize(w, h);
  }

  get output() {
    return this.view.output;
  }

  jellyNames() {
    return JELLIES.map((j) => j.label);
  }

  static get tops() {
    return TOPS;
  }
}
