// 飞控程序：每 50ms 虚拟时间读取一次传感器并写入控制量。
// 控制量保持到下一次写入；预算不足时不会补发错过的周期。
func stabilize() {
  var s = sensor()
  var altitudeError = 4.2 - s.altitude
  var horizontalX = s.targetX - s.x
  var horizontalZ = s.targetZ - s.z
  var collective = 0.52 + altitudeError * 0.06 - s.vy * 0.06
  var pitch = -s.pitch * 3.0 - s.pitchRate * 0.8 + s.vz * 0.1 - horizontalZ * 0.006
  var roll = -s.roll * 3.0 - s.rollRate * 0.8 - s.vx * 0.1 + horizontalX * 0.006
  var yaw = (s.targetHeading - s.heading) * 1.2 - s.yawRate * 0.4
  control({collective: collective, pitch: pitch, roll: roll, yaw: yaw})
}
while (running()) {
  stabilize()
  sleep(0.05)
}
