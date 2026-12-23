// 根系统的宿主桥：根桌面与根应用的界面由宿主绘制，它们的文件、进程与子系统操作
// 都经由这个普通进程以系统调用执行，工作量计入根系统预算。
import "std";
fn start() {
  let a = args(); if (a.app == null) { sys("wm"); }
  sys("host", { t: "ready", app: a.app, inst: a.inst });
  while (true) {
    let m = recv(); let d = m.data;
    if (m.from == 0 && d.t == "rpc") {
      if (d.work != null) { burn(d.work); }
      if (d.call == null) { sys("host", { t: "res", id: d.id, v: true }); continue; }
      try { let r = sysv(d.call); sys("host", { t: "res", id: d.id, v: r }); }
      catch (e) { sys("host", { t: "res", id: d.id, err: errtext(e) }); }
    } else { sys("host", { t: "msg", m: d, from: m.from }); }
  }
}
