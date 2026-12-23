// 默认演出的飞手：离线飞出一段控制时序。生成的记录写入场景资源，之后按记录重演。
import "flightsim";
fn clamp(v, a) { return max(-a, min(a, v)); }
fn start() {
  let sc = sys("scene"); let A = sys("tune"); world_load(sc); let S = init_state(sc.flight); let CTL = []; let EV = []; let out = []; let hist = []; let N = A.end * HZ; let iy = 0; let hh = 90;
  for (let k = 0; k < N; k += 1) { let t = k * DT;
    if (k % 2 == 0) { let q = lean(S); q.y = S.b[1] - PRM.stand; q.x = S.b[0]; q.z = S.b[2]; push(hist, q); let lag = t < A.fault + 0.25 ? 0 : floor(min(A.lag, (t - A.fault - 0.25) * A.lagr) * 60); let s = hist[max(0, len(hist) - 1 - lag)];
      let yd = interp(A.alt, t); let vd = interp(A.vel, t); let hd = interp(A.hdg, t); let sd = interp(A.side, t); let c = 0;
      if (t > A.lift) { let ay = 1.6 * (yd - s.y) - 2.2 * s.vy; iy = clamp(iy + (yd - s.y) * 0.006, 0.5); c = max(0.02, min(1, (9.81 + ay + iy) / 9.81 * 0.5 / max(0.7, q.up))); if (t < A.lift + 0.5) { c = min(c, (t - A.lift) * 1.15); } } if (t > A.fault + 1.0) { c = c * interp(A.cut, t); }
      let ld = clamp((vd - s.vf) * 0.09 + (t > A.lift + 0.6 ? 0 : 0), 0.32); let rd = clamp((sd - s.vr) * 0.09, 0.26); let g = t < A.lift ? 0 : min(1, (t - A.lift) / 0.5); let kk = PRM.unstable * PRM.unstable; let lon = g * (22 * (ld - s.lf) - 7 * s.lfr - kk * s.lf) / 28; let lat = g * (22 * (rd - s.lr) - 7 * s.lrr - kk * s.lr) / 28;
      if (t > A.fault) { lon += interp(A.jlon, t); lat += interp(A.jlat, t); } let he = (hd - s.hdg + 540) % 360 - 180; let ped = g * clamp(he * 0.05 - s.yr * 0.55, 1); push(CTL, [k + 1, r3(c), r3(clamp(lon, 1)), r3(clamp(lat, 1)), r3(ped)]); }
    if (k == floor(A.fault * HZ)) { push(EV, [k, 2, A.kind]); } step(S, CTL, EV);
    if (k % 30 == 29) { let l = lean(S); push(out, [t, S.b[0], S.b[1] - PRM.stand, S.b[2], l.vf, l.vy, l.hdg, l.lf, l.lr, l.yr, S.om, S.ex, len(S.det), S.nb, S.rest]); }
  }
  let mv = 0; let wh = []; for (let d of S.det) { if (d.z < 40) { mv += 1; push(wh, [d.p, d.b[3], d.b[4], d.b[5], d.b[1] - hgt(d.b[0], d.b[2])]); } } return { out: out, ctl: CTL, ev: EV, mv: mv, wh: wh, dm: S.dm, at: S.at, hit: S.hit, log: len(LOG) };
}
fn r3(v) { return round(v * 1000) / 1000; }
fn interp(a, t) { if (t <= a[0][0]) { return a[0][1]; } for (let i = 1; i < len(a); i += 1) { if (t < a[i][0]) { let f = (t - a[i - 1][0]) / (a[i][0] - a[i - 1][0]); f = f * f * (3 - 2 * f); return a[i - 1][1] + (a[i][1] - a[i - 1][1]) * f; } } return a[len(a) - 1][1]; }
