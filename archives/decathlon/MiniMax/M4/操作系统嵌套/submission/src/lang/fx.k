// 环境特效进程 fx.k
// 接收飞行场景进程发来的场景状态，按状态时刻确定性地计算下洗气流尘土、烟与火，
// 连同镜头一起提交给显示设备。相同的提交得到相同的画面。

let me = 0;
let sid = 0;
let scene = null;
let last = null;
let cam = null;
let t = 0;
let uiPid = 0;
let projTargets = [];
let lastSt = null;
let myId = "";

func submit() {
  if (sid <= 0 || scene == null || last == null) { return; }
  let st = {
    "t": t,
    "heli": last["heli"],
    "parts": last["parts"],
    "debris": last["debris"],
    "rotor": last["rotor"],
    "emitters": [],
    "camera": cam
  };
  let em = st["emitters"];
  let pos = last["pos"];
  let gy = num(last["groundY"]);
  let rpm = num(last["rotorRpm"]);
  let crashed = last["crashed"];
  let h = num(pos[1]) - gy;
  // 下洗气流：旋翼高度越低，带起的尘土越多
  if (rpm > 0.2 && h < 14 && !crashed) {
    let k = (1 - h / 14) * rpm;
    push(em, {"type": "dust", "pos": [pos[0], gy + 0.15, pos[2]], "age": t, "count": 26 + floor(k * 90),
      "spread": 3.2, "speed": 5.5, "life": 1.5, "rise": 0.35, "seed": 3});
  }
  // 撞击后的烟与火
  if (crashed) {
    let ct = t - num(last["crashT"]);
    if (ct < 0.4) {
      push(em, {"type": "dust", "pos": [pos[0], gy + 0.3, pos[2]], "age": ct, "count": 110, "spread": 4.5, "speed": 9, "life": 2.2, "rise": 0.5, "seed": 11});
    }
    let smoke = min(1, ct / 1.2);
    push(em, {"type": "smoke", "pos": [pos[0], pos[1] + 0.8, pos[2]], "age": t, "count": 30 + floor(smoke * 60),
      "spread": 1.6, "speed": 0.6, "life": 3.4, "rise": 3.4, "seed": 17});
    if (ct < 9) {
      push(em, {"type": "fire", "pos": [pos[0], pos[1] + 0.5, pos[2]], "age": t, "count": 24 + floor((1 - ct / 9) * 30),
        "spread": 1.2, "speed": 0.4, "life": 1.1, "rise": 2.6, "seed": 23});
    }
  }
  syscall("surface_3d", sid, scene, st);
  lastSt = st;
  // 投送：把可复制的场景资源与逐次状态以副本交给目标桌面
  let i = 0;
  while (i < len(projTargets)) {
    syscall("bus_send", projTargets[i], {"kind": "proj_frame", "src": {"sys": myId, "wid": 0, "app": "player"}, "data": {"scene": scene, "state": st}});
    i = i + 1;
  }
}

func main(a) {
  me = syscall("self");
  myId = syscall("machine_id");
  syscall("register_app", "fx");
  while (true) {
    let m = syscall("recv");
    if (m == null) { continue; }
    let d = m["data"];
    if (d == null) { continue; }
    let ty = d["type"];
    if (ty == "setup") {
      sid = num(d["sid"]);
      scene = d["scene"];
      if (d["cam"] != null) { cam = d["cam"]; }
      continue;
    }
    if (ty == "camera") { cam = d["cam"]; submit(); continue; }
    if (ty == "project") {
      push(projTargets, d["target"]);
      if (d["ui"] != null) { uiPid = num(d["ui"]); }
      submit();
      continue;
    }
    if (ty == "bus") {
      let b = d["body"];
      if (b == null) { continue; }
      if (b["kind"] == "proj_req") {
        if (lastSt != null) {
          syscall("bus_send", d["from"], {"kind": "proj_frame", "src": {"sys": myId, "wid": 0, "app": "player"}, "data": {"scene": scene, "state": lastSt}});
        }
        continue;
      }
      if (b["kind"] == "proj_input") {
        if (uiPid > 0) { syscall("send", uiPid, {"type": "bus", "body": b}); }
        continue;
      }
      continue;
    }
    if (ty == "advance") { t = num(d["t"]); submit(); continue; }
    if (ty == "state") { last = d; t = num(d["t"]); submit(); continue; }
    if (ty == "pick") {
      let r = syscall("pick3d", sid, num(d["x"]), num(d["y"]));
      syscall("send", m["from"], {"type": "picked", "result": r, "req": d["req"]});
      continue;
    }
  }
}
