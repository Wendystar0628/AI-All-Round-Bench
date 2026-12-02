# 鹈鹕的二十二种画法

一支 149 秒、120 BPM 的 SVG 动画短片。一只鹈鹕骑着自行车，把一封信送过二十二种画风，最后送到「你」手里。

## 运行

直接用 Chrome 打开根目录的 `index.html`。无需服务器、构建步骤、网络或外部素材。

- `Space`：播放 / 暂停
- `←` / `→`：前后 5 秒
- `1`–`9`：跳至对应世界
- `B`：按响车铃
- 底部进度条：拖动定位；右侧 `i`：作品说明与二十二站目录

## 两处主动扩张

1. **星尘轨迹**：每经过一个世界都会出现一粒小星星，片尾连成一条二十二星的私人星座。
2. **车铃密码**：控制条车铃按钮或 `B` 键会合成一声短促铃声，并在画面中泛起声波圆环。

## 实现

- 画面：全部由 SVG 形状、路径、渐变、图案、滤镜、遮罩和裁切实时生成；无位图、视频、Canvas 或 WebGL。
- 声音：全部由 JavaScript 合成，包括主旋律、二十二种风格化编配、噪声打击乐、雨声、磁带底噪与车铃；无外部音频或采样。
- 时间：画面与声音共用同一条 149 秒时间轴，可确定性寻址。
- 字体：使用本机中英文字体。

## 逐帧导出接口

```js
window.videoExport.runs                    // ['film']
await window.videoExport.begin('film', { fps: 60 }) // { frames: 8940 }
await window.videoExport.frame(0)          // 显示 0 秒并等待绘制
await window.videoExport.frame(447)        // 显示 7.45 秒
const wav = await window.videoExport.audio() // WAV 立体声 Blob
window.videoExport.end()                   // 回到播放页
```

预览可使用 `fps: 3`。导出模式会隐藏播放控制条，SVG 随调用方窗口尺寸缩放，最高支持 3840×2160。
