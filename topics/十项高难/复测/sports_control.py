"""仅供校准。三种确定性计算共用公开的 43 轴起步姿态，输出不用于驱动比赛。"""

import numpy as np
import scipy.linalg


def reset(event, course):
    global mode, target, nominal, gains
    mode = event
    target = list(course["base_state"]["target"])
    nominal = np.asarray(target, dtype=np.float64)
    # 固定初始化工作量。包含数值库加载、构造及求解带正则的耦合矩阵。
    jacobian = np.diag(1.25 + np.abs(nominal)) + np.eye(43, k=1) * 0.1
    gains = scipy.linalg.solve(jacobian.T @ jacobian + np.eye(43), jacobian.T,
                               assume_a="pos")


def step(observation):
    # Windows 约每 15.6 毫秒记一次进程 CPU 时间。每次请求算得够久，2,000 次累计的读数才稳定。
    q, dq = observation["q"], observation["dq"]
    if mode != "bmx":
        x = list(q)
        for _ in range(480 if mode == "obstacle" else 240):
            x = [a + 0.04 * (b - a) - 0.001 * v for a, b, v in zip(x, target, dq)]
    else:
        x = q
    if mode != "obstacle":
        x = np.asarray(x, dtype=np.float64)
        drift = np.asarray(dq, dtype=np.float64) * 0.001
        for _ in range(480 if mode == "bmx" else 240):
            x = x + 0.08 * (gains @ (nominal - x)) - drift
    return {"target": x, "feedforward": dq}
