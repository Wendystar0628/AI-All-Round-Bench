// Orbit camera with Blender-style controls: MMB orbit, Shift+MMB pan, wheel zoom.
import * as THREE from 'three';

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.goal = { target: new THREE.Vector3(), theta: 0, phi: 0.72, radius: 40 };
    this.now = { target: new THREE.Vector3(), theta: 0, phi: 0.72, radius: 40 };
    this.home = { target: new THREE.Vector3(), theta: 0, phi: 0.72, radius: 40 };
    this.offset = { x: 0, y: 0 };
    this.viewport = { w: 1920, h: 1080 };
    this.bounds = { x: 17, z: 13 };
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };
    this.drag = null;
    this.enabled = true;
  }

  /** Fit the whole board into the part of the screen not covered by panels. */
  fit(halfX, halfZ, insets, viewport, snap = true) {
    // a window resize keeps a view the player has moved; the default view follows the new fit
    const previous = this.home.radius;
    const atHome = Math.abs(this.goal.radius - this.home.radius) < 0.01 && this.goal.target.distanceTo(this.home.target) < 0.01
      && Math.abs(this.goal.theta - this.home.theta) < 0.001 && Math.abs(this.goal.phi - this.home.phi) < 0.001;
    this.bounds = { x: halfX, z: halfZ };
    this.insets = insets;
    this.viewport = viewport;
    const { w, h } = viewport;
    const freeW = Math.max(100, w - insets.left - insets.right);
    const freeH = Math.max(100, h - insets.top - insets.bottom);
    const cam = this.camera;
    cam.aspect = w / h;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    const pts = [];
    for (const x of [-halfX, 0, halfX]) {
      for (const z of [-halfZ, 0, halfZ]) {
        pts.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 1.4, z));
      }
    }
    pts.push(new THREE.Vector3(0, 3.6, -halfZ), new THREE.Vector3(-halfX, 3.2, -halfZ), new THREE.Vector3(halfX, 3.2, -halfZ));
    const phi = 0.68;
    const measure = (radius) => {
      place(cam, { target: new THREE.Vector3(0, 0, 0), theta: 0, phi, radius });
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of pts) {
        const v = p.clone().project(cam);
        const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      return { x0, x1, y0, y1 };
    };
    let lo = 8, hi = 200;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const b = measure(mid);
      if (b.x1 - b.x0 <= freeW && b.y1 - b.y0 <= freeH) hi = mid; else lo = mid;
    }
    const b = measure(hi);
    this.offset = {
      x: (b.x0 + b.x1) / 2 - (insets.left + freeW / 2),
      y: (b.y0 + b.y1) / 2 - (insets.top + freeH / 2),
    };
    this.home = { target: new THREE.Vector3(0, 0, 0), theta: 0, phi, radius: hi };
    if (snap || atHome) this.reset(true);
    else {
      this.goal.radius *= hi / previous;
      this.now.radius *= hi / previous;
      this.applyOffset();
      this.apply();
    }
  }

  applyOffset() {
    const { w, h } = this.viewport;
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, this.offset.x, this.offset.y, w, h);
    this.camera.updateProjectionMatrix();
  }

  reset(snap = false) {
    copy(this.goal, this.home);
    if (snap) copy(this.now, this.home);
    this.applyOffset();
    this.apply();
  }

  top() { this.goal.phi = 0.04; this.goal.theta = 0; }

  set(state, snap = true) {
    this.goal.target.copy(state.target); this.goal.theta = state.theta; this.goal.phi = state.phi; this.goal.radius = state.radius;
    if (snap) copy(this.now, this.goal);
    this.apply();
  }

  startDrag(x, y, pan) { this.drag = { x, y, pan }; }
  moveDrag(x, y) {
    if (!this.drag) return;
    const dx = x - this.drag.x, dy = y - this.drag.y;
    this.drag.x = x; this.drag.y = y;
    const g = this.goal;
    if (this.drag.pan) {
      const scale = (g.radius * 2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.viewport.h;
      const right = new THREE.Vector3(Math.cos(g.theta), 0, -Math.sin(g.theta));
      const fwd = new THREE.Vector3(Math.sin(g.theta), 0, Math.cos(g.theta));
      g.target.addScaledVector(right, -dx * scale);
      g.target.addScaledVector(fwd, (-dy * scale) / Math.max(0.35, Math.cos(g.phi)));
      g.target.x = THREE.MathUtils.clamp(g.target.x, -this.bounds.x - 6, this.bounds.x + 6);
      g.target.z = THREE.MathUtils.clamp(g.target.z, -this.bounds.z - 6, this.bounds.z + 6);
    } else {
      g.theta -= dx * 0.0062;
      g.phi = THREE.MathUtils.clamp(g.phi - dy * 0.0052, 0.03, 1.45);
    }
  }
  endDrag() { this.drag = null; }

  zoom(deltaY) {
    const k = Math.exp(Math.sign(deltaY) * Math.min(Math.abs(deltaY), 240) * 0.0013);
    this.goal.radius = THREE.MathUtils.clamp(this.goal.radius * k, 4.5, this.home.radius * 1.9);
  }

  update(dt) {
    const k = 1 - Math.exp(-dt * 18);
    const n = this.now, g = this.goal;
    n.target.lerp(g.target, k);
    n.theta += (g.theta - n.theta) * k;
    n.phi += (g.phi - n.phi) * k;
    n.radius += (g.radius - n.radius) * k;
    this.apply();
  }

  apply() { place(this.camera, this.now); }
}

function copy(dst, src) {
  dst.target.copy(src.target); dst.theta = src.theta; dst.phi = src.phi; dst.radius = src.radius;
}

function place(cam, s) {
  const sp = Math.sin(s.phi), cp = Math.cos(s.phi);
  cam.position.set(s.target.x + s.radius * sp * Math.sin(s.theta), s.target.y + s.radius * cp, s.target.z + s.radius * sp * Math.cos(s.theta));
  cam.up.set(0, 1, 0);
  cam.lookAt(s.target);
  cam.updateMatrixWorld();
}
