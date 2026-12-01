// 向接收进程发送三条带值的消息。
var target = start("receiver.os")
send(target, {text: "你好", value: 24})
send(target, {text: "第二条", value: 48})
send(target, {text: "完成", value: 72})
report("三条消息已发送到 PID " + target)
