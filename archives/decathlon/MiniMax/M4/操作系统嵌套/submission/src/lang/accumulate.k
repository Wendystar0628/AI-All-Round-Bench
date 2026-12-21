// 预置程序：累加计算
// 从编辑器修改循环次数后运行，结果通过 report 报告。
func main() {
  let n = 1000;
  let total = 0;
  let i = 1;
  syscall("progress", 0, n);
  while (i <= n) {
    total = total + i;
    i = i + 1;
    if (i % 100 == 0) { syscall("progress", i, n); }
  }
  syscall("report", "1 到 " + n + " 的和 = " + total, null);
  while (true) { syscall("sleep", 1); }
}
