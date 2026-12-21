// 预置程序：消息发送
// 向接收进程发送消息；没有接收进程时先启动一个。
// 修改消息内容或发送次数后重新运行，接收方会按新内容收到。
func main() {
  let target = syscall("app_pid", "receiver");
  if (target == 0 || target == null) {
    let r = syscall("spawn", "/sys/receiver.k", "receiver", []);
    if (!r["ok"]) { syscall("report", "无法启动接收进程：" + str(r["err"]), null); return; }
    target = r["pid"];
    syscall("sleep", 0.3);
  }
  let count = 3;
  let i = 0;
  while (i < count) {
    let ok = syscall("send", target, {"text": "你好，第 " + (i + 1) + " 条", "seq": i, "reply": true});
    if (!ok) { syscall("report", "发送失败：目标进程不存在", null); return; }
    i = i + 1;
    syscall("sleep", 0.2);
  }
  syscall("report", "已发送 " + count + " 条消息给进程 " + target, null);
  while (true) { syscall("sleep", 1); }
}
