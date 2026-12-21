// 飞行场景进程 scene.k
// 负责直升机与碎片的动力学：按时间推进积分、地面接触、撞击与损坏、碎片运动。
// 它不直接绘制画面：每次推进后把场景状态发给环境特效进程，由后者提交显示。

let scenePath = "";
let res = null;        // 场景资源
let terrain = null;
let keys = [];
let fxPid = 0;
let uiPid = 0;
let me = 0;

// 飞行状态
let t = 0;
let px = 0; let py = 0; let pz = 0;
let vx = 0; let vy = 0; let vz = 0;
let roll = 0; let pitch = 0; let yaw = 0;
let p = 0; let q = 0; let r = 0;
let rotor = 0; let tail = 1;
let crashed = false;
let crashT = 0;
let damage = {};
let debris = [];
let rotorAng = 0;
let tailAng = 0;

// 控制量（由记录或飞控进程写入，保持到下一次写入）
let cCol = 0; let cPitch = 0; let cRoll = 0; let cYaw = 0;
let cTail = 1;
let lastCtrlT = -1;
let ctrlFrom = 0;

// 排演输入
let wind = [0, 0];
let targetHeading = 0;
let faultAt = -1;
let faultOn = false;
let recordMode = false;   // 回放：使用记录中的控制时序
let recControls = [];
let recInputs = [];
let inputs = [];

// ------------------------------------------------------------ 地形
func hash2(x, y, seed) {
  let h = sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return h - floor(h);
}
func vnoise(x, y, seed) {
  let xi = floor(x);
  let yi = floor(y);
  let xf = x - xi;
  let yf = y - yi;
  let u = xf * xf * (3 - 2 * xf);
  let v = yf * yf * (3 - 2 * yf);
  let a = hash2(xi, yi, seed);
  let b = hash2(xi + 1, yi, seed);
  let c = hash2(xi, yi + 1, seed);
  let d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
func fbm(x, y, seed) {
  return vnoise(x, y, seed) * 0.5 + vnoise(x * 2.1, y * 2.1, seed + 1) * 0.25 + vnoise(x * 4.3, y * 4.3, seed + 2) * 0.125 + vnoise(x * 8.9, y * 8.9, seed + 3) * 0.0625;
}
func terrainY(x, z) {
  let size = num(terrain["size"]);
  let amp = num(terrain["height"]);
  let seed = num(terrain["seed"]);
  let freq = num(terrain["freq"]);
  let h = (fbm(x * freq + 40, z * freq + 40, seed) - 0.45) * amp * 2;
  let pads = terrain["pads"];
  let i = 0;
  while (i < len(pads)) {
    let pd = pads[i];
    let dx = x - num(pd["x"]);
    let dz = z - num(pd["z"]);
    let d = sqrt(dx * dx + dz * dz);
    let pr = num(pd["r"]);
    let py2 = num(pd["y"]);
    if (d < pr * 1.6) {
      let k = max(0, min(1, (d - pr) / (pr * 0.6)));
      let s = k * k * (3 - 2 * k);
      h = py2 * (1 - s) + h * s;
    }
    i = i + 1;
  }
  return h;
}

// ------------------------------------------------------------ 初始化与复位
func reset() {
  let st = res["show"]["start"];
  px = num(st["pos"][0]);
  pz = num(st["pos"][2]);
  py = terrainY(px, pz) + 0.35;
  vx = 0; vy = 0; vz = 0;
  roll = 0; pitch = 0;
  yaw = num(st["yaw"]);
  p = 0; q = 0; r = 0;
  rotor = 0; tail = 1;
  crashed = false;
  crashT = 0;
  damage = {};
  t = 0;
  cCol = 0; cPitch = 0; cRoll = 0; cYaw = 0; cTail = 1;
  lastCtrlT = -1;
  faultOn = false;
  rotorAng = 0; tailAng = 0;
  // 碎片初始为不可见
  debris = [];
  let n = len(res["debris"]);
  let i = 0;
  while (i < n) {
    push(debris, {"visible": false, "pos": [0, -100, 0], "rot": [0, 0, 0], "vel": [0, 0, 0], "spin": [0, 0, 0], "rest": true, "scale": 1});
    i = i + 1;
  }
}

func loadScene(path) {
  scenePath = path;
  let txt = syscall("file_read", path);
  if (txt == null) { syscall("report", null, "无法读取场景资源 " + path); return false; }
  res = unjson(txt);
  terrain = res["terrain"];
  keys = res["show"]["keys"];
  reset();
  return true;
}

// 记录中的控制量（关键帧线性插值）
func recordCtrl(time) {
  if (len(keys) == 0) { return; }
  let i = 0;
  while (i < len(keys) - 1 && num(keys[i + 1]["t"]) <= time) { i = i + 1; }
  let a = keys[i];
  let b = keys[i];
  if (i < len(keys) - 1) { b = keys[i + 1]; }
  let ta = num(a["t"]);
  let tb = num(b["t"]);
  let k = 0;
  if (tb > ta) { k = (time - ta) / (tb - ta); }
  if (k < 0) { k = 0; }
  if (k > 1) { k = 1; }
  cCol = num(a["collective"]) + (num(b["collective"]) - num(a["collective"])) * k;
  cPitch = num(a["pitch"]) + (num(b["pitch"]) - num(a["pitch"])) * k;
  cRoll = num(a["roll"]) + (num(b["roll"]) - num(a["roll"])) * k;
  cYaw = num(a["yaw"]) + (num(b["yaw"]) - num(a["yaw"])) * k;
  cTail = num(a["tail"]) + (num(b["tail"]) - num(a["tail"])) * k;
}

// ------------------------------------------------------------ 积分
func step(dt) {
  if (recordMode) {
    // 回放：使用记录中保存的控制时序
    let i = 0;
    let n = len(recControls);
    while (i < n && num(recControls[i]["t"]) <= t) {
      let c = recControls[i];
      cCol = num(c["c"]); cPitch = num(c["p"]); cRoll = num(c["r"]); cYaw = num(c["y"]);
      i = i + 1;
    }
  } else {
    if (!faultOn && faultAt >= 0 && t >= faultAt) { faultOn = true; }
    if (faultOn) { cTail = 0; }
  }
  // 旋翼与尾桨转速
  let rt = 1;
  if (crashed) { rt = 0; }
  rotor = rotor + (rt - rotor) * dt * 1.5;
  tail = tail + (cTail - tail) * dt * 2.2;
  rotorAng = rotorAng + rotor * 34 * dt;
  tailAng = tailAng + tail * 60 * dt;

  let thrust = cCol * 27 * rotor * rotor;
  let sy = sin(yaw);
  let cy = cos(yaw);
  let sp = sin(pitch);
  let sr = sin(roll);
  let ax = thrust * (sp * sy + sr * cy);
  let ay = thrust * cos(pitch) * cos(roll) - 9.8;
  let az = thrust * (sp * cy - sr * sy);
  // 阻力与风
  ax = ax - (vx - wind[0]) * 0.35;
  az = az - (vz - wind[1]) * 0.35;
  ay = ay - vy * 0.4;
  vx = vx + ax * dt;
  vy = vy + ay * dt;
  vz = vz + az * dt;
  px = px + vx * dt;
  py = py + vy * dt;
  pz = pz + vz * dt;

  // 姿态：不稳定对象，没有控制输入就会发散
  let gust = 0.32 * sin(t * 1.7) + 0.2 * sin(t * 3.1 + 1.3);
  let rollAcc = 3.0 * roll - 2.6 * p + 4.6 * cRoll + gust;
  let pitchAcc = 3.0 * pitch - 2.6 * q + 4.6 * cPitch + 0.25 * sin(t * 2.3);
  let yawAcc = -2.2 * r + 3.6 * cYaw + (1 - tail) * rotor * 5.2;
  p = p + rollAcc * dt;
  q = q + pitchAcc * dt;
  r = r + yawAcc * dt;
  roll = roll + p * dt;
  pitch = pitch + q * dt;
  yaw = yaw + r * dt;

  // 地面接触
  let gy = terrainY(px, pz) + 0.35;
  if (py <= gy) {
    let speed = sqrt(vx * vx + vz * vz);
    if (!crashed && (vy < -4.2 || speed > 8 || abs(roll) > 0.7 || abs(pitch) > 0.7)) {
      doCrash(speed);
    }
    py = gy;
    if (vy < 0) { vy = 0; }
    vx = vx * (1 - 2.4 * dt);
    vz = vz * (1 - 2.4 * dt);
    p = p * (1 - 4 * dt);
    q = q * (1 - 4 * dt);
    r = r * (1 - 3 * dt);
    if (!crashed) {
      roll = roll * (1 - 3 * dt);
      pitch = pitch * (1 - 3 * dt);
    } else {
      // 残骸翻滚后停稳
      roll = roll + (0.5 - roll) * dt * 2.2;
      pitch = pitch + (0.25 - pitch) * dt * 2.2;
      vx = vx * (1 - 3 * dt);
      vz = vz * (1 - 3 * dt);
      r = r * (1 - 5 * dt);
    }
  }
  // 碎片
  let i = 0;
  while (i < len(debris)) {
    let d = debris[i];
    if (d["visible"] && !d["rest"]) {
      let v = d["vel"];
      v[1] = v[1] - 9.8 * dt;
      let pos = d["pos"];
      pos[0] = pos[0] + v[0] * dt;
      pos[1] = pos[1] + v[1] * dt;
      pos[2] = pos[2] + v[2] * dt;
      let rot = d["rot"];
      let sp2 = d["spin"];
      rot[0] = rot[0] + sp2[0] * dt;
      rot[1] = rot[1] + sp2[1] * dt;
      rot[2] = rot[2] + sp2[2] * dt;
      let g2 = terrainY(pos[0], pos[2]) + 0.12;
      if (pos[1] <= g2) {
        pos[1] = g2;
        if (v[1] < -1.2) { v[1] = -v[1] * 0.32; }
        else { v[1] = 0; }
        v[0] = v[0] * (1 - 4.5 * dt);
        v[2] = v[2] * (1 - 4.5 * dt);
        sp2[0] = sp2[0] * (1 - 5 * dt);
        sp2[1] = sp2[1] * (1 - 5 * dt);
        sp2[2] = sp2[2] * (1 - 5 * dt);
        if (abs(v[0]) + abs(v[2]) + abs(v[1]) < 0.25) { d["rest"] = true; }
      }
    }
    i = i + 1;
  }
  t = t + dt;
}

func doCrash(speed) {
  crashed = true;
  crashT = t;
  damage = {"rotor": 1, "tail": 1, "fin": 1, "tailRotor": 1, "nose": 0.6, "numL": 0.4, "numR": 0.4, "skidL": 0.8, "skidR": 0.8};
  let n = len(debris);
  let i = 0;
  while (i < n) {
    let d = debris[i];
    let a = i * 0.9 + 0.3;
    d["visible"] = true;
    d["rest"] = false;
    d["pos"] = [px + cos(a) * 0.8, py + 1.2, pz + sin(a) * 0.8];
    d["vel"] = [vx * 0.6 + cos(a) * (2 + i * 0.7), 3 + (i % 4) * 1.6, vz * 0.6 + sin(a) * (2 + i * 0.7)];
    d["spin"] = [3 - i * 0.7, 2 + i * 0.5, 1.5 + i * 0.3];
    d["rot"] = [0, a, 0];
    i = i + 1;
  }
  syscall("report", "撞击：速度 " + fmt(speed, 1) + " m/s，损坏 " + json(damage), null);
}

func stateMsg() {
  let parts = {};
  parts["rotor"] = {"rot": [0, rotorAng, 0]};
  parts["tailRotor"] = {"rot": [tailAng, 0, 0]};
  let ks = keys(damage);
  let i = 0;
  while (i < len(ks)) { parts[ks[i]] = {"damage": damage[ks[i]]}; i = i + 1; }
  let dl = [];
  i = 0;
  while (i < len(debris)) {
    let d = debris[i];
    if (d["visible"]) { push(dl, {"visible": true, "pos": d["pos"], "rot": d["rot"], "scale": d["scale"]}); }
    else { push(dl, {"visible": false}); }
    i = i + 1;
  }
  return {
    "type": "state", "t": t,
    "heli": {"heli24": {"pos": [px, py, pz], "rot": [roll, pitch, yaw]}},
    "parts": parts,
    "debris": dl,
    "rotor": {"blur": rotor, "radius": 5.2, "height": 2.72},
    "rotorRpm": rotor, "tailRpm": tail,
    "crashed": crashed, "crashT": crashT,
    "pos": [px, py, pz], "vel": [vx, vy, vz], "att": [roll, pitch, yaw], "rate": [p, q, r],
    "groundY": terrainY(px, pz),
    "wind": wind
  };
}

func sensorsMsg() {
  return {"type": "sensors", "t": t, "pos": [px, py, pz], "vel": [vx, vy, vz], "att": [roll, pitch, yaw],
    "rate": [p, q, r], "rotor": rotor, "tail": tail, "target": num(targetHeading), "wind": wind, "crashed": crashed,
    "groundY": terrainY(px, pz), "padB": res["rehearsal"]["padB"]};
}

// 推进到指定时刻（落后时补算，仍按虚拟时间与当时的控制量）
func advanceTo(target) {
  let dt = 1 / 120;
  let guard = 0;
  let n = 0;
  while (t < target - 0.0001 && guard < 4000 && n < 240) {
    guard = guard + 1;
    n = n + 1;
    if (!recordMode && !faultOn) { recordCtrl(t); }
    if (rehearsal && ctrlPid > 0) {
      // 飞控进程按周期给出控制量；错过周期不补发
      if (floor(t / 0.05) != floor((t - dt) / 0.05)) { syscall("send", ctrlPid, sensorsMsg()); }
    }
    step(dt);
  }
  syscall("progress", floor(t * 120), floor(num(res["duration"]) * 120));
  if (fxPid > 0) { syscall("send", fxPid, stateMsg()); }
  if (uiPid > 0) { syscall("send", uiPid, {"type": "ui", "pos": [px, py, pz], "att": [roll, pitch, yaw], "groundY": terrainY(px, pz), "crashed": crashed, "t": t}); }
}

let rehearsal = false;
let ctrlPid = 0;

func seekTo(target) {
  reset();
  if (recordMode) { t = 0; }
  advanceTo(target);
}

func main(a) {
  me = syscall("self");
  syscall("register_app", "scene");
  let path = "/Demo/helicopter-24.scene";
  if (a != null && len(a) > 0 && a[0] != null) { path = a[0]; }
  if (!loadScene(path)) { while (true) { syscall("sleep", 1); } }
  while (true) {
    let m = syscall("recv");
    if (m == null) { continue; }
    let d = m["data"];
    if (d == null) { continue; }
    let ty = d["type"];
    if (ty == "advance") { advanceTo(num(d["t"])); continue; }
    if (ty == "seek") { seekTo(num(d["t"])); continue; }
    if (ty == "ctrl") {
      cCol = num(d["collective"]); cPitch = num(d["pitch"]); cRoll = num(d["roll"]); cYaw = num(d["yaw"]);
      lastCtrlT = t;
      push(recControls, {"t": t, "c": cCol, "p": cPitch, "r": cRoll, "y": cYaw});
      if (len(recControls) > 4000) { remove(recControls, 0); }
      continue;
    }
    if (ty == "rehearsal") {
      rehearsal = d["on"];
      ctrlPid = num(d["ctrl"]);
      if (rehearsal) { reset(); recControls = []; recInputs = []; }
      continue;
    }
    if (ty == "input") {
      if (has(d, "wind")) { wind = d["wind"]; }
      if (has(d, "heading")) { targetHeading = num(d["heading"]); }
      if (has(d, "fault")) { faultAt = t + num(d["fault"]); }
      push(recInputs, {"t": t, "wind": wind, "heading": targetHeading, "faultAt": faultAt});
      continue;
    }
    if (ty == "record") {
      if (d["mode"] == "save") {
        let rec = {"kind": "rehearsal-record", "scene": scenePath, "start": res["show"]["start"],
          "controls": recControls, "inputs": recInputs, "duration": t};
        syscall("file_write", d["path"], json(rec));
        syscall("report", "记录已保存 " + d["path"], null);
      } else {
        let txt = syscall("file_read", d["path"]);
        if (txt == null) { syscall("report", null, "找不到记录文件"); }
        else {
          let rec = unjson(txt);
          recordMode = true;
          recControls = rec["controls"];
          recInputs = rec["inputs"];
          reset();
        }
      }
      continue;
    }
    if (ty == "live") { recordMode = false; reset(); continue; }
    if (ty == "fx") { fxPid = num(d["pid"]); continue; }
    if (ty == "ui") { uiPid = num(d["pid"]); continue; }
    if (ty == "get") { syscall("send", m["from"], {"type": "info", "duration": num(res["duration"]), "t": t, "crashed": crashed}); continue; }
  }
}
