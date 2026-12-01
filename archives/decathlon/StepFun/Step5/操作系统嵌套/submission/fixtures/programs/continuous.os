// 持续计算：不主动等待，用于检验公平调度。
var n = 0
while (running()) {
  n = n + 3
  if (n % 300 == 0) { report("持续计算 n=" + n) }
}
