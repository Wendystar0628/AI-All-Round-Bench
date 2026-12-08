// 造浪水槽的尺寸、网格与物理参数（米 / 秒）
export function makeTankConfig() {
  const dx = 0.025;
  const L = 3.0, W = 0.6, Hwall = 0.62, depth = 0.3, domainH = 0.85;
  const GX = Math.round(L / dx) + 4, GZ = Math.round(W / dx) + 4, GY = Math.round(domainH / dx) + 4;
  const c = (m) => m / dx;
  const cfg = {
    dx, L, W, Hwall, depth, GX, GY, GZ,
    MAXB: 48,
    MAXP: 420000,
    paddleRest: 2 + c(0.16),
    // 槽内地形：偏向后壁的平顶暗礁（浪可从前侧绕行）+ 一块小礁石
    terrain: [
      { x: 2 + c(1.86), z: 2 + c(0.3 - 0.11), sx: c(0.36), sz: c(0.2), a: c(0.205), p: 2.0 },
      { x: 2 + c(0.98), z: 2 + c(0.3 + 0.15), sx: c(0.09), sz: c(0.09), a: c(0.11), p: 1.0 },
      { x: 2 + c(2.55), z: 2 + c(0.3 + 0.12), sx: c(0.07), sz: c(0.08), a: c(0.07), p: 1.0 },
    ],
    ballRadius: 0.055,
    // 世界坐标：槽内壁 x∈[-L/2, L/2]，z∈[-W/2, W/2]，槽底 y=0
    toWorld(gx, gy, gz) { return [(gx - 2) * dx - L / 2, (gy - 2) * dx, (gz - 2) * dx - W / 2]; },
    toGrid(x, y, z) { return [(x + L / 2) / dx + 2, y / dx + 2, (z + W / 2) / dx + 2]; },
  };
  const g = 9.81 / dx;
  const rho0 = 8.0;
  const cs = 7.2 / dx;
  const gamma = 3.0;
  cfg.phys = {
    g, rho0, gamma,
    K: cs * cs * rho0 / gamma,
    visc: 1.2,
    foamDecay: 0.45,
    foamGain: 20.0,
    maxV: 4.6 / dx,
    drag: 0.9,
  };
  cfg.dt = 1 / 1500;
  return cfg;
}
