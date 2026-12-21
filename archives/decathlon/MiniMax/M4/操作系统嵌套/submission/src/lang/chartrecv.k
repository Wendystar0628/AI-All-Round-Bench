// 数据接收进程 chartrecv.k
// 接收根系统电子表格发布的数据版本（经总线以副本跨层传递），
// 保存本系统自己的数据，并把新版本转发给图表计算与绘制进程。
// 版本只前进不后退；断开的连接不再改变图表。

let me = 0;
let drawPid = 0;
let uiPid = 0;
let version = 0;
let rows = [];
let title = "";
let range = "";
let docId = "";

func main(a) {
  me = syscall("self");
  syscall("register_app", "chartdata");
  if (a != null && len(a) > 0 && a[0] != null) { uiPid = num(a[0]); }
  syscall("report", "等待数据", null);
  while (true) {
    let m = syscall("recv");
    if (m == null) { continue; }
    let d = m["data"];
    if (d == null) { continue; }
    let ty = d["type"];
    if (ty == "setup") { drawPid = num(d["draw"]); continue; }
    if (ty == "bus") {
      let b = d["body"];
      if (b == null) { continue; }
      if (b["kind"] == "sub_data") {
        let v = num(b["version"]);
        if (v < version) { continue; }
        version = v;
        rows = b["rows"];
        title = b["title"];
        range = b["range"];
        docId = b["docId"];
        syscall("progress", version, version);
        if (drawPid > 0) { syscall("send", drawPid, {"type": "data", "version": version, "rows": rows, "title": title, "range": range}); }
        if (uiPid > 0) { syscall("send", uiPid, {"type": "data", "version": version}); }
        continue;
      }
      if (b["kind"] == "sub_closed") {
        // 源工作簿已关闭：保留已接收数据并明确提示
        if (uiPid > 0) { syscall("send", uiPid, {"type": "closed", "docId": b["docId"]}); }
        continue;
      }
      continue;
    }
  }
}
