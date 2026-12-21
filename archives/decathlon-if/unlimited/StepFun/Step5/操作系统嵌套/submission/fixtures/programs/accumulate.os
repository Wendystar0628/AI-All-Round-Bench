// 累加计算：修改变量、次数或步长后点“运行”。
var total = 0
var i = 0
while (i < 20) {
  total = total + i
  i = i + 1
  report("累加进度 " + i + " → " + total)
}
report("完成，total=" + total)
