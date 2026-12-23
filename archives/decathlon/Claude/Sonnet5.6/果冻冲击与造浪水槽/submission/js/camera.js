// Orbit camera shared by both scenes: user-driven (with damping) or scripted.
import { clamp, lookAt, perspective, multiply, invert, v3 } from './math.js';

export class Camera {
  constructor(preset) {
    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.viewProj = new Float32Array(16);
    this.invViewProj = new Float32Array(16);
    this.eye = [0, 0, 1];
    this.set(preset);
    this.goal = this.pose();
  }

  // pose = { target: [x,y,z], yaw, pitch, dist, fov }
  set(p) {
    this.target = p.target.slice();
    this.yaw = p.yaw;
    this.pitch = p.pitch;
    this.dist = p.dist;
    this.fov = p.fov;
  }

  pose() {
    return { target: this.target.slice(), yaw: this.yaw, pitch: this.pitch, dist: this.dist, fov: this.fov };
  }

  jump(p) {
    this.set(p);
    this.goal = this.pose();
  }

  orbit(dx, dy) {
    this.goal.yaw -= dx * 0.006;
    this.goal.pitch = clamp(this.goal.pitch + dy * 0.005, 0.03, 1.45);
  }

  pan(dx, dy) {
    const right = [this.view[0], this.view[4], this.view[8]];
    const up = [this.view[1], this.view[5], this.view[9]];
    const k = this.dist * 0.0012;
    this.goal.target = v3.add(this.goal.target, v3.add(v3.scale(right, -dx * k), v3.scale(up, dy * k)));
    this.goal.target[0] = clamp(this.goal.target[0], -1.2, 1.2);
    this.goal.target[1] = clamp(this.goal.target[1], -0.1, 0.8);
    this.goal.target[2] = clamp(this.goal.target[2], -0.8, 0.8);
  }

  zoom(delta) {
    this.goal.dist = clamp(this.goal.dist * Math.exp(delta * 0.001), 0.35, 6);
  }

  smooth(dt) {
    const k = 1 - Math.exp(-dt * 14);
    const g = this.goal;
    this.yaw += (g.yaw - this.yaw) * k;
    this.pitch += (g.pitch - this.pitch) * k;
    this.dist += (g.dist - this.dist) * k;
    this.fov += (g.fov - this.fov) * k;
    this.target = v3.lerp(this.target, g.target, k);
  }

  update(aspect) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    // on narrow windows widen the vertical field so the stage still fits
    const fov = aspect < 1.6 ? 2 * Math.atan(Math.tan(this.fov / 2) * (1.6 / Math.max(aspect, 0.6))) : this.fov;
    this.eye = [
      this.target[0] + this.dist * cp * Math.sin(this.yaw),
      this.target[1] + this.dist * sp,
      this.target[2] + this.dist * cp * Math.cos(this.yaw),
    ];
    lookAt(this.view, this.eye, this.target, [0, 1, 0]);
    perspective(this.proj, fov, aspect, 0.03, 30);
    multiply(this.viewProj, this.proj, this.view);
    invert(this.invViewProj, this.viewProj);
  }
}
