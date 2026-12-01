// inner-1 内核程序 · 由父系统承载进程执行
// 修改配置并重启后，调度、消息、文件与窗口规则立即按新值运行。
var quantum = 18
var scheduler = "round-robin"
var grantRatio = 0.58
var messageRule = "fifo"
var fileSort = "name"
var windowRule = "focus"
var hitRule = "topmost"
var chartRule = "grouped"

func custom_double(x) { return x * 2 }
syscall("register", "custom.double", "custom_double")
syscall("kernel.config", {quantum: quantum, scheduler: scheduler, grantRatio: grantRatio, messageRule: messageRule, fileSort: fileSort, windowRule: windowRule, hitRule: hitRule, chartRule: chartRule})

while (running()) {
  syscall("kernel.tick", get_time())
  sleep(0.1)
}
