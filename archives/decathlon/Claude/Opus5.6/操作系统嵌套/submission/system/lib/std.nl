// 基本系统接口的薄封装。每个函数都只是一次系统调用。
fn args() { return sys("args"); }
fn self() { return sys("self"); }
fn time() { return sys("time"); }                    // 本系统虚拟时间，毫秒
fn sleep(ms) { return sys("sleep", ms); }            // 等待指定时长
fn exit(v) { return sys("exit", v); }
fn spawn(path, a, opts) { return sys("spawn", path, a, opts); }  // 启动程序，返回进程号
fn kill(pid) { return sys("kill", pid); }
fn send(pid, v) { return sys("send", pid, v); }      // 成功返回 true，否则返回原因文本
fn recv(ms) { return sys("recv", ms); }              // 取一条消息 {from, t, data}；超时返回 null
fn print(s) { return sys("print", type(s) == "string" ? s : str(s)); }
fn read(path) { return sys("read", path); }
fn write(path, text) { return sys("write", path, text); }
fn errtext(e) { return type(e) == "string" ? e : e.msg != null ? e.msg : str(e); }
