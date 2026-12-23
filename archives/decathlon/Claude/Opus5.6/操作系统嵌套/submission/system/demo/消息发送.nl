// 消息发送：向接收进程依次发送几条消息。TO 为 0 时读取接收程序写下的进程号。
import "std";
let TO = 0;
let COUNT = 5;
let TEXT = "你好";
fn start() {
  let to = TO > 0 ? TO : num(read("/Documents/接收进程号.txt"));
  for (let i = 1; i <= COUNT; i += 1) {
    let r = send(to, { 序号: i, 内容: TEXT });
    print("发送第 " + i + " 条给 " + to + "：" + (r == true ? "成功" : r));
    sleep(200);
  }
  send(to, "结束");
}
