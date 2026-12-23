// 环绕镜头：左键旋转，右键平移，滚轮推拉
export class Orbit {
  constructor(el, o) {
    Object.assign(this, { yaw: 0, pitch: 0.3, dist: 2, fov: 30, min: 0.4, max: 6 }, o); this.at = [...o.at]; this.t = { yaw: this.yaw, pitch: this.pitch, dist: this.dist, at: [...this.at] };
    let d = null;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => { if (!o.on()) return; d = { x: e.clientX, y: e.clientY, b: e.button || (e.shiftKey ? 2 : 0) }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!d || !o.on()) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY; const T = this.t;
      if (d.b === 2 || d.b === 1) { const k = T.dist * 0.0011, c = Math.cos(T.yaw), s = Math.sin(T.yaw); T.at[0] -= dx * k * c; T.at[2] += dx * k * s; T.at[1] = Math.min(this.max * 0.22, Math.max(0, T.at[1] + dy * k)); const R = this.max * 0.26; T.at[0] = Math.min(R, Math.max(-R, T.at[0])); T.at[2] = Math.min(R, Math.max(-R, T.at[2])); }
      else { T.yaw -= dx * 0.0052; T.pitch = Math.min(1.45, Math.max(0.02, T.pitch + dy * 0.0042)); }
    });
    const up = () => (d = null); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { if (!o.on()) return; e.preventDefault(); this.t.dist = Math.min(this.max, Math.max(this.min, this.t.dist * Math.exp(e.deltaY * 0.0011))); }, { passive: false });
  }
  update(dt) { const k = 1 - Math.exp(-dt * 11), T = this.t; this.yaw += (T.yaw - this.yaw) * k; this.pitch += (T.pitch - this.pitch) * k; this.dist += (T.dist - this.dist) * k; for (let i = 0; i < 3; i++) this.at[i] += (T.at[i] - this.at[i]) * k; }
  cam() { const c = Math.cos(this.pitch), y = this.at[1] + Math.sin(this.pitch) * this.dist; return { eye: [this.at[0] + Math.sin(this.yaw) * c * this.dist, Math.max(0.02, y), this.at[2] + Math.cos(this.yaw) * c * this.dist], at: [...this.at], fov: this.fov }; }
}
