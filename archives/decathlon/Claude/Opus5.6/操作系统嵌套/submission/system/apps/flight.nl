// 飞行场景进程：载入场景资源，按记录或实时控制演化状态，把部件位姿、镜头与过程记录交给播放器和环境特效进程。
// 由播放器启动，参数 {player: 进程号}。消息：
//   {t:"load", path, fx}       载入场景或记录          {t:"want", T, n}  取第 T 秒的状态
//   {t:"live", T, paused}      从 T 处转入排演          {t:"halt"}        结束排演，保留为可回放的记录
//   {t:"pause", on}            排演暂停                 {t:"ev", e}       输入事件 [类别, ...]   {t:"cmd", cmd} 交给飞控的指令
//   {t:"save", path, name}     把场景与记录写入文件
import "std"; import "flightsim";
let P = 0; let FX = 0; let SC = null; let path = ""; let has = false; let idx = {}; let gen = 0;
let CTL = []; let EV = []; let KEYS = []; let S = null; let endk = 900; let live = false; let paused = false; let t0 = 0; let k0 = 0; let want = null; let sent = 0; let cmd = { mode: "hover", heading: 90 }; let pern = 0; let pert = 0; let per = 0; let lastat = -1; let maxper = 0; let nctl = 0; let chkt = 0; let hist = [];
let TR = []; let pi = []; let pbox = []; let prest = []; let chunk = []; let rot = []; let sockn = -1; let sockp = null; let show = []; let gy = {};
fn deg(a) { return a * 0.0174533; }
fn euler(r) { // 度，先绕 Y，再绕 X，再绕 Z
  let x = deg(r[0]) / 2; let y = deg(r[1]) / 2; let z = deg(r[2]) / 2; let a = sin(x); let b = cos(x); let c = sin(y); let d = cos(y); let e = sin(z); let f = cos(z); return [a * d * f + b * c * e, b * c * f - a * d * e, b * d * e - a * c * f, b * d * f + a * c * e];
}
fn load(p) {
  let txt = read(p); if (txt == null) { throw "打不开文件 " + p; } let sc = parse(txt); if (type(sc) != "record" || sc.format != "nested-scene") { throw "不是场景资源：缺少 format \"nested-scene\""; } if (type(sc.nodes) != "array") { throw "场景缺少 nodes 部件表"; }
  SC = sc; path = p; gen += 1; idx = {}; let i = 0; for (let n of sc.nodes) { if (n.id == null) { throw "第 " + (i + 1) + " 个部件没有 id"; } idx[n.id] = i; i += 1; } has = sc.flight != null && sc.terrain != null; live = false; paused = false; CTL = []; EV = []; KEYS = []; LOG = []; logk = -1; sent = 0; S = null; hist = [];
  if (sc.terrain != null) { world_load(has ? sc : { terrain: sc.terrain, flight: { params: {}, parts: [], rotor: { blades: [], center: [0, 0, 0], r: 1 } } }); sc.terrain.heights = TG; if (sc.terrain.far != null && sc.terrain.far.heights == null) { let a = TG; let b = TN; let c = TC; let d = TH; let f = sc.terrain.far; f.heights = terrain_build(f); TG = a; TN = b; TC = c; TH = d; } for (let n of sc.nodes) { if (n.ground == true) { n.pos = [n.pos[0], hgt(n.pos[0], n.pos[2]) + n.pos[1], n.pos[2]]; } if (n.at != null && n.id == "rocks") { for (let q of n.at) { q[1] = hgt(q[0], q[2]) + q[1]; } } } }
  show = sc.cameras != null && len(sc.cameras) > 0 ? sc.cameras[0].keys : [[0, 8, 5, 10, 0, 1, 0, 40, 0]]; let dur = sc.duration == null ? 10 : sc.duration;
  if (has) {
    let f = sc.flight; pi = []; pbox = []; prest = []; for (let q of f.parts) { let k = idx[q.node]; if (k == null) { throw "飞行部件 " + q.node + " 不在 nodes 中"; } push(pi, k); push(pbox, q.box); push(prest, sc.nodes[k].pos == null ? [0, 0, 0] : sc.nodes[k].pos); } chunk = []; if (f.chunks != null) { for (let q of f.chunks) { push(chunk, idx[q.node]); } }
    let rec = sc.record; if (rec != null) { if (rec.start != null) { f.start = rec.start; } CTL = rec.ctl; EV = rec.ev == null ? [] : rec.ev; dur = rec.end; } S = init_state(f); if (rec != null && rec.wind != null) { S.w = rec.wind; } if (rec != null && rec.cmd != null) { cmd = rec.cmd; } sockn = idx["sock"] == null ? -1 : idx["sock"]; if (sockn >= 0) { sockp = sc.nodes[sockn].pos; } keep();
  }
  endk = round(dur * HZ); let res = { format: sc.format, env: sc.env, textures: sc.textures, materials: sc.materials, nodes: sc.nodes, terrain: sc.terrain, trees: sc.trees, obstacles: sc.obstacles, species: sc.species, scatter: sc.scatter, lights: sc.lights };
  if (sc.terrain != null) { let t = copy(sc.terrain); del(t, "noise"); del(t, "hills"); del(t, "flats"); res.terrain = t; } sys("gfx", "R_" + self(), res); res = null; let pn = []; for (let n of sc.nodes) { push(pn, n.part == true ? [n.id, n.name, n.parent] : null); }
  if (FX > 0) { send(FX, { t: "reset", gen: gen, wind: S == null ? [0, 0] : S.w }); }
  send(P, { t: "loaded", path: p, gen: gen, name: sc.name == null ? p : sc.name, dur: dur, fps: sc.fps == null ? 60 : sc.fps, flight: has, parts: pn, res: "R_" + self(), marks: marks(), title: sc.recname, controller: has ? sc.flight.controller : null, cams: sc.cameras == null ? 0 : len(sc.cameras), cmd: cmd });
}
fn marks() { let r = []; for (let e of EV) { if (e[1] == 2) { push(r, [e[0] / HZ, "故障"]); } } return r; }
fn keep() { push(KEYS, [S.k, clone(S), len(LOG)]); }
// 到达第 k 步：从当前状态或最近的关键状态起算，结果只与记录有关
fn goto(k) {
  if (k < S.k || (len(KEYS) > 0 && k - S.k > 240 && KEYS[len(KEYS) - 1][0] > S.k)) { let b = KEYS[0]; for (let q of KEYS) { if (q[0] <= k && q[0] >= b[0]) { b = q; } } if (k < S.k || b[0] > S.k) { S = clone(b[1]); } }
  let c = 0; while (S.k < k) { advance(); c += 1; if (c % 90 == 0 && !live) { let ms = sys("recvall", 0); let stop = false; for (let m of ms) { if (m.data.t == "want" && m.from == P) { want = m.data; stop = true; } else { handle(m); if (S == null || live) { return false; } } } if (stop) { return false; } } } return true;
}
fn advance() { step(S, CTL, EV); if (S.k % 60 == 0 && S.k > KEYS[len(KEYS) - 1][0]) { keep(); } }
// ---------- 排演
fn golive(T, pz) {
  let k = min(endk, round(T * HZ)); goto(k); live = true; paused = pz; k0 = S.k; t0 = time(); let n = 0; while (n < len(CTL) && CTL[n][0] <= k) { n += 1; } CTL = slice(CTL, 0, n); n = 0; while (n < len(EV) && EV[n][0] <= k) { n += 1; } EV = slice(EV, 0, n); while (len(KEYS) > 1 && KEYS[len(KEYS) - 1][0] > k) { pop(KEYS); } n = len(LOG); while (n > 0 && LOG[n - 1][0] > k * DT) { n -= 1; } LOG = slice(LOG, 0, n); logk = k; S.ci = len(CTL); S.ei = len(EV); if (KEYS[len(KEYS) - 1][0] < k) { keep(); }
  if (sent > n) { sent = n; } gen += 1; if (FX > 0) { send(FX, { t: "cut", gen: gen, n: n }); } let l = lean(S); cmd = { mode: cmd.mode, heading: S.k < 10 ? S.b[7] >= 0 ? 90 : 90 : round(l.hdg), x: S.b[0], z: S.b[2] }; lastat = -1; per = 0; pern = 0; maxper = 0; nctl = 0; hist = []; publish(); send(P, { t: "live", gen: gen, T: S.k * DT, cmd: cmd, wind: S.w });
}
fn stepof(at) { return k0 + floor((at - t0) * 0.12 + 0.001); }
fn control(d) {
  if (!live || type(d.u) != "array") { return null; } let u = []; for (let i = 0; i < 4; i += 1) { let v = d.u[i]; if (type(v) != "number") { v = 0; } push(u, round(max(i == 0 ? 0 : -1, min(1, v)) * 1000) / 1000); } let k = paused ? S.k + 1 : max(S.k + 1, stepof(d.at)); let l = len(CTL); let e = [k, u[0], u[1], u[2], u[3]];
  if (l > 0 && CTL[l - 1][0] >= k) { if (S.ci < l) { CTL[l - 1] = [CTL[l - 1][0], u[0], u[1], u[2], u[3]]; } else { e[0] = CTL[l - 1][0] + 1; push(CTL, e); } } else { push(CTL, e); }
  if (lastat >= 0 && d.at > lastat) { let q = d.at - lastat; per = per == 0 ? q : per + (q - per) * 0.12; } lastat = d.at; nctl += 1;
}
fn publish() {
  let l = lean(S); let b = S.b; let pd = []; for (let q of PADS) { push(pd, { x: q[0], y: q[1], z: q[2], r: q[3] }); } let r = 0; if (S.w != null) { r = S.w[0]; }
  sys("plant", { k: S.k, x: b[0], y: b[1] - PRM.stand, z: b[2], vx: b[3], vy: b[4], vz: b[5], lf: l.lf, lr: l.lr, lfr: l.lfr, lrr: l.lrr, yr: l.yr, hdg: l.hdg, vf: l.vf, vr: l.vr, up: l.up, rpm: S.om, agl: b[1] - PRM.stand - hgt(b[0], b[2]), fault: S.fk, broken: S.ex >= 0, u: S.u, cmd: cmd, pads: pd, params: PRM }, t0 + (S.k - k0) / 0.12);
}
fn run_live() {
  if (paused) { return null; } let k = min(stepof(time()), HZ * 300); let n = 0; while (S.k < k && n < 24) { advance(); n += 1; } if (S.k > endk || live) { endk = max(1, S.k); } if (n > 0) { publish(); if (S.k % 4 < 2) { let l = lean(S); push(hist, [l.lf, l.lr]); if (len(hist) > 90) { remove(hist, 0, 1); } } } if (S.k >= HZ * 300) { halt(); }
}
fn halt() { if (!live) { return null; } live = false; paused = false; endk = S.k; keep(); send(P, { t: "halted", dur: endk / HZ, marks: marks() }); }
// ---------- 输出一帧
fn put(N, i, mode, x, y, z, q, dm, op) { push(N, i); push(N, mode); push(N, x); push(N, y); push(N, z); push(N, q[0]); push(N, q[1]); push(N, q[2]); push(N, q[3]); push(N, dm); push(N, op); }
let IDQ = [0, 0, 0, 1];
fn qmul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
fn qrot(q, v) { let x = q[0]; let y = q[1]; let z = q[2]; let w = q[3]; let tx = 2 * (y * v[2] - z * v[1]); let ty = 2 * (z * v[0] - x * v[2]); let tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }
fn poses() {
  let N = []; let b = S.b; let om = S.om; let rq = [0, sin(S.ra / 2), 0, cos(S.ra / 2)]; let blur = max(0, min(1, (om - 0.12) / 0.45)); let bop = 1 - 0.80 * blur; let tq = [0, 0, sin(S.ta / 2), cos(S.ta / 2)]; let tb = max(0, min(1, (om * (0.15 + 0.85 * S.tail) - 0.06) / 0.3));
  for (let i = 0; i < len(PART); i += 1) { let n = pi[i]; if (S.at[i] == 0) { continue; } let r = prest[i]; let nm = PART[i].node;
    if (i == 0) { put(N, n, 1, b[0], b[1], b[2], [b[6], b[7], b[8], b[9]], S.dm[0], 1); } else if (nm == "hub") { put(N, n, 0, r[0], r[1], r[2], rq, S.dm[i], 1); } else if (nm == "trotor") { put(N, n, 0, r[0], r[1], r[2], tq, S.dm[i], 1); }
    else { let bi = indexof(BL, nm); if (bi >= 0) { let a = bi * 0.7853982; let dr = 0.035 * (1 - min(1, om * 1.6)) - 0.05 * om * om * S.u[0]; let q = qmul([0, sin(a), 0, cos(a)], [0, 0, 0 - dr, 1]); put(N, n, 0, 0, 0, 0, q, S.dm[i], bop); } else if (S.dm[i] > 0) { put(N, n, 0, r[0], r[1], r[2], IDQ, S.dm[i], 1); } } }
  for (let d of S.det) { let q = [d.b[6], d.b[7], d.b[8], d.b[9]]; if (d.p >= 1000) { put(N, chunk[d.p - 1000], 1, d.b[0], d.b[1], d.b[2], q, 0.7, 1); continue; } let i = d.p; let c = pbox[i]; let r = prest[i]; let bi = indexof(BL, PART[i].node); let v = bi >= 0 ? [RR * 0.55, 0, 0] : [c[0] - r[0], c[1] - r[1], c[2] - r[2]]; let o = qrot(q, v); put(N, pi[i], 1, d.b[0] - o[0], d.b[1] - o[1], d.b[2] - o[2], q, max(S.dm[i], 0.25), 1); }
  for (let r of SC.rotors == null ? [] : SC.rotors) { let i = idx[r.disc]; if (i != null) { let hp = part_no(r.hub); if (hp >= 0 && S.at[hp] == 1) { put(N, i, 0, 0, 0, 0, IDQ, 0, r.kind == "tail" ? tb * 0.8 : blur * S.nb / 4 * 0.85); } else { put(N, i, 2, 0, 0, 0, IDQ, 0, 0); } if (r.kind == "tail") { for (let m of r.blades) { if (idx[m] != null) { put(N, idx[m], 0, 0, 0, 0, IDQ, 0, 1 - 0.8 * tb); } } } } }
  if (sockn >= 0) { let sp = S.w[0]; let a = deg(270 - S.w[1] - 180); let t = S.k * DT; let dr = 0 - (1 - min(1, sp / 9)) * 1.05 + 0.06 * sin(t * 3.1); a = a + 0.1 * sin(t * 1.7); put(N, sockn, 0, sockp[0], sockp[1], sockp[2], qmul([0, sin(a / 2), 0, cos(a / 2)], [0, 0, sin(dr / 2), cos(dr / 2)]), 0, 1); }
  return N;
}
fn seg(keys, T) { let n = len(keys); let i = 0; while (i < n - 2 && keys[i + 1][0] <= T) { i += 1; } return i; }
fn cat(a, b, c, d, t) { return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }
fn sample(keys, T) { let n = len(keys); if (n == 1) { return keys[0]; } let i = seg(keys, T); let a = keys[i]; let b = keys[i + 1]; let f = b[0] > a[0] ? max(0, min(1, (T - a[0]) / (b[0] - a[0]))) : 0; let p = i > 0 && keys[i - 1][0] < a[0] ? keys[i - 1] : a; let q = i + 2 < n && keys[i + 2][0] > b[0] ? keys[i + 2] : b; let r = [T]; for (let c = 1; c < len(a); c += 1) { push(r, cat(p[c], a[c], b[c], q[c], f)); } return r; }
fn center() { // 机体位置的短时平均，镜头因此有轻微滞后；只取当前位置之前的过程
  let t = S.k * DT; let i = len(LOG) - 1; while (i > 0 && LOG[i][0] > t) { i -= 1; } let x = S.b[0]; let y = S.b[1]; let z = S.b[2]; let n = 1; while (i >= 0 && LOG[i][0] > t - 0.4) { let e = LOG[i]; if (e[1] == 0) { x += e[2]; y += e[3]; z += e[4]; n += 1; } i -= 1; } return [x / n, y / n, z / n];
}
fn frame_of(n, T) {
  if (!has) { let N = []; let tr = {}; for (let q of SC.tracks == null ? [] : SC.tracks) { let i = idx[q.node]; if (i == null) { continue; } let nd = SC.nodes[i]; if (tr[q.node] == null) { tr[q.node] = [i, nd.pos == null ? [0, 0, 0] : nd.pos, nd.rot == null ? [0, 0, 0] : nd.rot]; } let v = sample(q.keys, T); if (q.prop == "rot") { tr[q.node][2] = [v[1], v[2], v[3]]; } else { tr[q.node][1] = [v[1], v[2], v[3]]; } }
    for (let k of keys(tr)) { let q = tr[k]; put(N, q[0], 0, q[1][0], q[1][1], q[1][2], euler(q[2]), 0, 1); } let c = sample(show, T); return { t: "st", n: n, gen: gen, T: T, N: N, hp: [c[4], c[5], c[6]], cam: [c[1], c[2], c[3], c[4], c[5], c[6], c[7]], gy: -1000, dm: [], alt: 0 }; }
  let hp = center(); let c = sample(show, T); let r = c[8]; let cx = c[1] + hp[0] * r; let cy = c[2] + hp[1] * r; let cz = c[3] + hp[2] * r; cy = max(cy, hgt(cx, cz) + 0.55); let b = S.b; let g = hgt(b[0], b[2]); let ag = b[1] - g - PRM.stand; let om = S.om; let ws = om * om * S.u[0] * (S.nb / 4) * 2; ws = ws * max(0, 1 - ag / 13) * (S.ex >= 0 ? 0 : 1); if (S.k % 10 < 0) { ws = 0; }
  let dm = []; for (let i = 0; i < len(PART); i += 1) { push(dm, S.at[i] == 1 ? S.dm[i] : S.at[i] == 0 ? 2 : S.dm[i] + 3); } let bx = []; for (let d of S.det) { if (d.p < 1000) { push(bx, [d.p, d.b[0], d.b[1], d.b[2], d.b[6], d.b[7], d.b[8], d.b[9]]); } }
  let wa = deg(S.w[1]); let l = lean(S); let o = { t: "st", n: n, gen: gen, T: S.k * DT, N: poses(), hp: hp, cam: [cx, cy, cz, c[4] + hp[0] * r, c[5] + hp[1] * r, c[6] + hp[2] * r, c[7]], wash: [b[0], b[2], RR, min(1.2, ws)], wind: [0 - sin(wa), cos(wa), S.w[0]], w: S.w, gy: g, dm: dm, bx: bx, b: b, ra: S.ra, alt: ag, spd: sqrt(b[3] * b[3] + b[4] * b[4] + b[5] * b[5]), hdg: l.hdg, lf: l.lf, lr: l.lr, vy: b[4], rpm: om, u: S.u, ex: S.ex >= 0, fk: S.fk, still: S.rest >= 60 || (S.k > 5 && om == 0 && S.ex >= 0) };
  if (live) { o.live = true; o.per = per; o.nctl = nctl; o.lag = paused ? 0 : max(0, stepof(time()) - S.k) * DT; o.hist = hist; o.lastat = lastat; } return o;
}
fn answer_want() {
  let w = want; if (w == null || SC == null) { return null; } if (has && !live) { let k = round(w.T * HZ); if (k > endk) { k = endk; } if (!goto(k)) { return null; } } want = null; lastT = w.T; if (len(LOG) > sent && FX > 0) { send(FX, { t: "log", gen: gen, from: sent, l: slice(LOG, sent) }); sent = len(LOG); } send(P, frame_of(w.n, w.T));
}
fn save(d) {
  let s = parse(read(path)); s.record = { start: SC.flight.start, wind: KEYS[0][1].w, end: S.k > endk || live ? S.k / HZ : endk / HZ, hz: HZ, ctl: CTL, ev: EV, cmd: cmd }; s.duration = s.record.end; s.recname = d.name; let o = {}; o.format = s.format; for (let k of keys(s)) { o[k] = s[k]; } let r = write(d.path, json(o)); send(P, { t: "saved", path: d.path, ok: r == true, err: r == true ? null : str(r) });
}
// ---------- 点选：射线与部件外形盒、桨叶、地面求交
fn slab(o, d, c, h) { let t0 = 0; let t1 = 1e9; for (let i = 0; i < 3; i += 1) { let a = o[i] - c[i]; let e = h[i] + 0.04; if (abs(d[i]) < 1e-7) { if (abs(a) > e) { return -1; } continue; } let p = (0 - e - a) / d[i]; let q = (e - a) / d[i]; if (p > q) { let z = p; p = q; q = z; } t0 = max(t0, p); t1 = min(t1, q); } return t0 <= t1 ? t0 : -1; }
fn conj(q) { return [0 - q[0], 0 - q[1], 0 - q[2], q[3]]; }
fn sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
fn bbox(g) { // 通用场景：由几何参数求外形盒
  if (type(g) == "array") { let lo = [1e9, 1e9, 1e9]; let hi = [-1e9, -1e9, -1e9]; for (let q of g) { let b = bbox(q); for (let i = 0; i < 3; i += 1) { lo[i] = min(lo[i], b[0][i] - b[1][i]); hi[i] = max(hi[i], b[0][i] + b[1][i]); } } return [[(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2]]; }
  let c = g.pos == null ? [0, 0, 0] : g.pos; if (g.type == "box") { return [c, [g.s[0] / 2, g.s[1] / 2, g.s[2] / 2]]; } if (g.type == "sphere") { return [c, [g.r, g.r, g.r]]; } if (g.type == "cyl") { let r = max(g.r0 == null ? 0 : g.r0, g.r1 == null ? 0 : g.r1); if (g.r != null) { r = g.r; } return [c, [r, g.h / 2, r]]; }
  let p = []; if (g.type == "mesh") { p = g.v; } else if (g.type == "lathe") { let r = 0; let a = 1e9; let b = -1e9; for (let q of g.points) { r = max(r, q[0]); a = min(a, q[1]); b = max(b, q[1]); } return [[c[0], c[1] + (a + b) / 2, c[2]], [r, (b - a) / 2, r]]; } let lo = [1e9, 1e9, 1e9]; let hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < len(p); i += 1) { lo[i % 3] = min(lo[i % 3], p[i]); hi[i % 3] = max(hi[i % 3], p[i]); } if (len(p) == 0) { return [c, [0.5, 0.5, 0.5]]; } return [[(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2]]; }
fn pick(o, d) {
  let l = sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]); d = [d[0] / l, d[1] / l, d[2] / l]; let best = 1e9; let r = null;
  if (has) { let q = conj([S.b[6], S.b[7], S.b[8], S.b[9]]); let lo = qrot(q, sub3(o, [S.b[0], S.b[1], S.b[2]])); let ld = qrot(q, d);
    for (let i = 0; i < len(PART); i += 1) { if (S.at[i] != 1) { continue; } let bi = indexof(BL, PART[i].node); let t = -1; if (bi >= 0) { let a = 0 - (S.ra + bi * 1.5707963) / 2; let w = [0, sin(a), 0, cos(a)]; t = slab(qrot(w, sub3(lo, HUB)), qrot(w, ld), [RR * 0.55, 0, 0], [RR * 0.45, 0.06, 0.24]); } else { t = slab(lo, ld, pbox[i], [pbox[i][3], pbox[i][4], pbox[i][5]]); if (i == 0 && t >= 0) { t += 0.35; } } if (t >= 0 && t < best) { best = t; r = { t: "picked", k: "part", i: i, node: pi[i], name: PART[i].name }; } }
    for (let e of S.det) { if (e.p >= 1000) { continue; } let w = conj([e.b[6], e.b[7], e.b[8], e.b[9]]); let t = slab(qrot(w, sub3(o, [e.b[0], e.b[1], e.b[2]])), qrot(w, d), [0, 0, 0], e.h); if (t >= 0 && t < best) { best = t; r = { t: "picked", k: "part", i: e.p, node: pi[e.p], name: PART[e.p].name }; } } }
  else { let N = frame_of(0, want == null ? lastT : want.T).N; let i = 0; for (let n of SC.nodes) { if (n.part == true && n.geo != null) { let p = n.pos == null ? [0, 0, 0] : n.pos; let w = n.rot == null ? IDQ : euler(n.rot); for (let j = 0; j < len(N); j += 11) { if (N[j] == i) { p = [N[j + 2], N[j + 3], N[j + 4]]; w = [N[j + 5], N[j + 6], N[j + 7], N[j + 8]]; } } let b = bbox(n.geo); let c = conj(w); let t = slab(qrot(c, sub3(o, p)), qrot(c, d), b[0], b[1]); if (t >= 0 && t < best) { best = t; r = { t: "picked", k: "part", i: null, node: i, name: n.name == null ? n.id : n.name }; } } i += 1; } }
  if (SC.terrain != null) { let t = 0; let k = 0; while (t < best && k < 400) { let y = o[1] + d[1] * t; let g = hgt(o[0] + d[0] * t, o[2] + d[2] * t); if (y < g) { r = { t: "picked", k: "ground", x: o[0] + d[0] * t, z: o[2] + d[2] * t }; break; } t += max(0.3, (y - g) * 0.5); k += 1; if (t > 500) { break; } } }
  send(P, r == null ? { t: "picked", k: "none" } : r);
}
let lastT = 0;
fn handle(m) {
  let d = m.data; if (d.t == "ctl") { control(d); return null; } if (m.from != P) { return null; }
  if (d.t == "want") { want = d; } else if (d.t == "load") { FX = d.fx; try { load(d.path); } catch (e) { SC = null; send(P, { t: "fail", msg: errtext(e) }); } }
  else if (d.t == "live") { if (has) { golive(d.T, d.paused == true); } } else if (d.t == "halt") { halt(); } else if (d.t == "pause" && live) { if (d.on && !paused) { run_live(); paused = true; } else if (!d.on && paused) { paused = false; k0 = S.k; t0 = time(); lastat = -1; } }
  else if (d.t == "ev" && live) { let e = [S.k + 1]; for (let v of d.e) { push(e, v); } let l = len(EV); if (l > 0 && EV[l - 1][0] >= e[0] && S.ei < l && EV[l - 1][1] == e[1]) { EV[l - 1] = e; } else { push(EV, e); } } else if (d.t == "pick" && SC != null) { pick(d.o, d.d); } else if (d.t == "cmd") { cmd = d.cmd; if (live) { publish(); } } else if (d.t == "save" && has) { try { save(d); } catch (e) { send(P, { t: "saved", ok: false, err: errtext(e) }); } } else if (d.t == "fx") { FX = d.pid; sent = 0; send(FX, { t: "reset", gen: gen, wind: S == null ? [0, 0] : S.w }); }
}
fn start() {
  P = args().player;
  while (true) {
    let ms = sys("recvall", want != null ? 0 : live && !paused ? 1 : 4000); if (len(ms) == 0 && !live && sys("pstate", P) == "gone") { exit(); } if (live && time() - chkt > 4000) { chkt = time(); if (sys("pstate", P) == "gone") { exit(); } }
    for (let m of ms) { handle(m); } if (live) { run_live(); } if (want != null) { answer_want(); }
  }
}
