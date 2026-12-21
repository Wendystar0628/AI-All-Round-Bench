// 预置程序：持续计算
// 循环中不主动等待也不让出执行权，用于检验调度：它会一直占用自己的额度，
// 但调度仍会让其他程序与系统控制继续运行。
func main() {
  let x = 0;
  let rounds = 0;
  while (true) {
    x = x + 1;
    if (x > 1000000) { x = 0; rounds = rounds + 1; }
    if (rounds % 50 == 49) { syscall("report", "已循环 " + (rounds + 1) + " 轮", null); }
  }
}
