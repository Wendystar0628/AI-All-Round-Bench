// 时序进程 timeline.k
// 持有播放位置、速率与循环开关，按所属系统的虚拟时间推进，
// 并通过消息驱动飞行场景进程与环境特效进程更新；自身不绘制画面。

let me = 0;
let scenePid = 0;
let fxPid = 0;
let uiPid = 0;
let duration = 15;
let pos = 0;
let rate = 1;
let loop = false;
let playing = false;
let lastT = 0;
let fps = 30;

func send3(pid, d) { if (pid > 0) { syscall("send", pid, d); } }

func tick() {
  send3(uiPid, {"type": "tick", "t": pos, "playing": playing, "duration": duration, "rate": rate, "loop": loop});
}

func advance(dt) {
  if (!playing) { return; }
  pos = pos + dt * rate;
  if (pos >= duration) {
    if (loop) { pos = pos - duration; send3(scenePid, {"type": "seek", "t": pos}); }
    else { pos = duration; playing = false; }
  }
  send3(scenePid, {"type": "advance", "t": pos});
  send3(fxPid, {"type": "advance", "t": pos});
  tick();
}

func main(a) {
  me = syscall("self");
  syscall("register_app", "timeline");
  lastT = syscall("time");
  if (a != null && len(a) > 0 && a[0] != null) { duration = num(a[0]); }
  while (true) {
    let m = syscall("recv_timeout", 0.02);
    let now = syscall("time");
    let dt = now - lastT;
    lastT = now;
    if (dt > 0.25) { dt = 0.25; }
    if (m != null) {
      let d = m["data"];
      if (d != null) {
        let ty = d["type"];
        if (ty == "setup") {
          scenePid = num(d["scene"]); fxPid = num(d["fx"]); uiPid = num(d["ui"]);
          duration = num(d["duration"]);
          continue;
        }
        if (ty == "play") { playing = true; lastT = now; continue; }
        if (ty == "pause") { playing = false; tick(); continue; }
        if (ty == "stop") {
          playing = false; pos = 0;
          send3(scenePid, {"type": "seek", "t": 0});
          send3(fxPid, {"type": "advance", "t": 0});
          tick();
          continue;
        }
        if (ty == "seek") {
          pos = num(d["t"]);
          send3(scenePid, {"type": "seek", "t": pos});
          send3(fxPid, {"type": "advance", "t": pos});
          tick();
          continue;
        }
        if (ty == "rate") { rate = num(d["rate"]); tick(); continue; }
        if (ty == "loop") { loop = d["on"]; tick(); continue; }
        if (ty == "step") {
          pos = pos + 1 / fps;
          send3(scenePid, {"type": "advance", "t": pos});
          send3(fxPid, {"type": "advance", "t": pos});
          tick();
          continue;
        }
        if (ty == "duration") { duration = num(d["t"]); continue; }
      }
    }
    advance(dt);
  }
}
