# 太阳雨中的小渔港堤岸

Three.js r180 制作的三渲二微缩场景。模型、贴图全部由代码生成，依赖已放在 `vendor/`，离线可用。

## 运行

在本目录启动任意静态网页服务器，打开 `index.html`，例如：

```
python -m http.server 8000
```

然后访问 `http://127.0.0.1:8000/index.html`。面向 PC 浏览器（需 WebGL2）。

## 操作

- 左键拖动：旋转
- 右键拖动：平移
- 滚轮：朝鼠标位置缩放

画面没有任何 UI。可以贴近看驾驶舱、渔协仓库、候船室内部和水下剖面；镜头靠近时海鸥会飞走、港猫会抬头、鱼群会散开。

## 日常观看中的环境节奏

约 204 秒一个周期，同一时间基本只有一件较明显的事：阵风自海面向岸推进、云影掠过、雨势暂歇并出现淡虹、港猫出来散步、白色渔船出港绕防波堤后回泊、天色暗下灯塔亮起。

## 视频导出接口

```js
window.videoExport.runs                          // ['tour']
await window.videoExport.begin('tour', { fps })  // 回到初始状态，返回 { frames }
await window.videoExport.frame(i)                // 从 0 起按顺序调用，resolve 时第 i 帧已显示
window.videoExport.end()                         // 回到交互模式
```

`tour` 时长 68 秒，共 12 个镜头。导出模式下时间只由 `frame(i)` 推进，相同时刻的画面与帧率、机器速度无关。分辨率取决于窗口大小，最高 3840×2160。

## 目录

- `src/core/`：渲染管线（描边、阴影、倒影、泛光）、卡通材质与程序化贴图
- `src/world/`：底座、堤岸、船只、建筑、陈设、水面、天气
- `src/life/`：海鸥、港猫、鱼群
- `src/director/`：镜头组、环境时间线、出港航线
- `vendor/three/`：Three.js（MIT，见其中 LICENSE）
