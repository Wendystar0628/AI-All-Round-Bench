// 消息接收：等待消息并逐条输出，收到 "结束" 后退出。先运行它，记下进程号。
import "std";
fn start() {
  print("接收进程号 " + self() + "，等待消息…"); write("/Documents/接收进程号.txt", str(self()));
  let n = 0;
  while (true) {
    let m = recv(); n += 1;
    print("#" + n + " 来自 " + m.from + " 于 " + fixed(m.t / 1000, 2) + " 秒: " + str(m.data));
    if (m.data == "结束") { return n; }
  }
}
