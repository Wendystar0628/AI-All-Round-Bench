// 编译器是普通系统程序；宿主显示设备只接收它提交的数据。
// 编辑器调用本进程的 compile 服务，把 .os 源文件编译为指令表。
while (running()) {
  var job = recv()
  if (job != null) {
    var result = syscall("compiler.compile", job.source)
    report("编译器完成，指令数 " + result.instructionCount)
  }
}
