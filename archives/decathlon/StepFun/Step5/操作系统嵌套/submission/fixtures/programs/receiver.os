// 按发送顺序接收消息；没有消息时进入等待。
while (running()) {
  var message = recv()
  report("收到消息：" + message.text + " / " + message.value)
}
