// inner-N 内核程序 · 由父系统承载进程执行
// 本程序实际选择下一个进程、拨付执行额度并驱动直属子系统。
// 修改调度策略、量子或拨付比例后重启，进程进展会按新规则变化。
var quantum = 18
var scheduler = "round-robin"
var grantRatio = 0.58
var messageRule = "fifo"
var fileSort = "name"
var windowRule = "focus"
var hitRule = "topmost"
var chartRule = "grouped"
var cursor = 0

func custom_double(x) { return x * 2 }
syscall("register", "custom.double", "custom_double")
syscall("kernel.config", {quantum: quantum, scheduler: scheduler, grantRatio: grantRatio, messageRule: messageRule, fileSort: fileSort, windowRule: windowRule, hitRule: hitRule, chartRule: chartRule})

while (running()) {
  var remaining = syscall("kernel.remaining").remaining
  if (remaining < 4) {
    sleep(0.1)
  } else {
    var jobs = syscall("kernel.ready").jobs
    if (len(jobs) == 0) {
      sleep(0.1)
    } else {
      var chosen = jobs[0]
      var i = 1
      if (scheduler == "priority") {
        while (i < len(jobs)) {
          if (jobs[i].quota > chosen.quota) { chosen = jobs[i] }
          i = i + 1
        }
      } else if (scheduler == "fifo") {
        while (i < len(jobs)) {
          if (jobs[i].id < chosen.id) { chosen = jobs[i] }
          i = i + 1
        }
      } else {
        chosen = jobs[cursor % len(jobs)]
        cursor = cursor + 1
      }
      var amount = quantum
      if (chosen.kind == "flight-physics") { amount = chosen.quota }
      if (chosen.kind == "carrier") {
        amount = remaining * grantRatio
        if (amount > chosen.quota) { amount = chosen.quota }
        if (amount > chosen.childBudget) { amount = chosen.childBudget }
      }
      if (amount > remaining) { amount = remaining }
      if (amount < 1) { amount = 1 }
      syscall("kernel.run", chosen.id, amount)
    }
  }
}
