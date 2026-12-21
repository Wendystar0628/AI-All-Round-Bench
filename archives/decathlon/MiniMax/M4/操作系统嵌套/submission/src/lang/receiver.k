// 预置程序：消息接收
// 等待并接收消息，按到达顺序处理，并把收到的内容报告出来。
func main() {
  syscall("register_app", "receiver");
  let count = 0;
  syscall("report", "等待消息…", null);
  while (true) {
    let m = syscall("recv");
    count = count + 1;
    let d = m["data"];
    syscall("report", "第 " + count + " 条来自进程 " + m["from"] + "：" + json(d), null);
    if (d != null && has(d, "reply")) { syscall("send", m["from"], {"echo": d["text"], "from": syscall("self")}); }
  }
}
