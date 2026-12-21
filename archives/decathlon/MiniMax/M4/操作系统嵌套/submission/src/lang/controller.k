// 飞控进程 controller.k
// 排演中保持直升机飞行的普通程序：经系统接口读取带时间戳的传感器值，写入总距与舵面。
// 控制量保持到下一次写入，错过周期的控制不补发；修改本文件会改变飞行结果。
//
// 传感器消息：{t, pos:[x,y,z], vel:[vx,vy,vz], att:[roll,pitch,yaw], rate:[p,q,r], rotor, target, wind, groundY, padB}
// 控制消息：{collective:0..1, pitch:-1..1, roll:-1..1, yaw:-1..1}

let scenePid = 0;
let me = 0;
let targetAlt = 12;
let landed = false;

func clamp(v, lo, hi) { if (v < lo) { return lo; } if (v > hi) { return hi; } return v; }

func control(s) {
  let pos = s["pos"];
  let vel = s["vel"];
  let att = s["att"];
  let rate = s["rate"];
  let gy = num(s["groundY"]);
  let padB = s["padB"];
  let h = num(pos[1]) - gy;
  // 目标：先在目标高度悬停，再飞向第二停机坪并降落
  let tx = num(padB["x"]);
  let tz = num(padB["z"]);
  let dx = tx - num(pos[0]);
  let dz = tz - num(pos[2]);
  let dist = sqrt(dx * dx + dz * dz);
  let wantYaw = atan2(dx, dz);
  if (dist < 3) { landed = true; }
  let wantAlt = targetAlt;
  if (dist < 14) { wantAlt = num(padB["y"]) + 0.35 + max(0, (dist - 3) * 0.5); }
  if (landed) { wantAlt = num(padB["y"]) + 0.35; }
  // 高度控制（总距）
  let errAlt = wantAlt - num(pos[1]);
  let collective = 0.52 + errAlt * 0.09 - num(vel[1]) * 0.12;
  if (landed && h < 0.6) { collective = 0.0; }
  collective = clamp(collective, 0, 1);
  // 姿态控制：比例微分
  let wantPitch = 0;
  let wantRoll = 0;
  if (!landed) {
    wantPitch = clamp(dist * 0.035, 0, 0.32);
    let ey = wantYaw - num(att[2]);
    while (ey > 3.14159) { ey = ey - 6.28318; }
    while (ey < -3.14159) { ey = ey + 6.28318; }
    wantRoll = clamp(ey * 0.6, -0.5, 0.5);
  }
  let pitch = clamp((wantPitch - num(att[1])) * 2.6 - num(rate[1]) * 0.9, -1, 1);
  let roll = clamp((wantRoll - num(att[0])) * 2.6 - num(rate[0]) * 0.9, -1, 1);
  let yawErr = wantYaw - num(att[2]);
  while (yawErr > 3.14159) { yawErr = yawErr - 6.28318; }
  while (yawErr < -3.14159) { yawErr = yawErr + 6.28318; }
  let yaw = clamp(yawErr * 1.6 - num(rate[2]) * 0.8, -1, 1);
  if (landed && h < 0.6) { pitch = 0; roll = 0; yaw = 0; }
  return {"type": "ctrl", "collective": collective, "pitch": pitch, "roll": roll, "yaw": yaw, "t": s["t"]};
}

func main(a) {
  me = syscall("self");
  syscall("register_app", "controller");
  if (a != null && len(a) > 0 && a[0] != null) { scenePid = num(a[0]); }
  syscall("report", "飞控进程已启动", null);
  while (true) {
    let m = syscall("recv");
    if (m == null) { continue; }
    let d = m["data"];
    if (d == null) { continue; }
    if (d["type"] == "sensors") {
      if (num(d["rotor"]) < 0.3) { continue; }
      let c = control(d);
      syscall("send", m["from"], c);
      continue;
    }
    if (d["type"] == "target") { targetAlt = num(d["alt"]); continue; }
  }
}
