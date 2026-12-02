# ヒバナ -Reloaded- / HALF CUT MV

1920×1080 静止画 MV。入口为 `index.html`，可直接在 Chrome 中以本地文件方式打开。

## 播放

- 点击画面开始播放；浏览器需要一次用户手势才会允许出声。
- 空格：播放／暂停
- ← / →：前后 1 秒（按住 Shift 为 5 秒）
- Home / End：跳至开头／结尾
- 底部控制条在鼠标移动后出现，静止约 2.3 秒自动隐藏。

## 逐帧导出接口

```js
window.videoExport.runs                    // ['film']
await window.videoExport.begin('film', { fps: 60 })
await window.videoExport.frame(0)
const wav = await window.videoExport.audio() // WAV 立体声 Blob
window.videoExport.end()
```

导出模式只由 `frame(i)` 推进时间，不播放控制条，合成铺满 1920×1080 窗口。接口在 `file://` 下同样可用。

## 结构

- `core.js`：确定性 Canvas 图形引擎、材质、光阑、走廊与排版辅助函数
- `segment-a.js` … `segment-e.js`：49 镜分镜
- `main.js`：播放、精确 seek、WAV 导出与播放页控制
- `素材/`：题面提供的透明底插画与半曲音轨

画面中的空间、光影、粒子、裂纹、排版与动效均由代码生成；未使用外部图片、视频或图库。
