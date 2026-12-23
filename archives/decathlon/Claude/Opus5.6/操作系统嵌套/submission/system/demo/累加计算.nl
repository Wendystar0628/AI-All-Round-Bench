// 累加计算：从 1 加到 N。改变 N 后重新运行，工作量随之变化。
import "std";
let N = 100000;
fn start() {
  let sum = 0;
  for (let i = 1; i <= N; i += 1) { sum += i; }
  print("1 到 " + N + " 的和 = " + sum);
  write("/Documents/累加结果.txt", "1 到 " + N + " 的和 = " + sum + "\n");
  return sum;
}
