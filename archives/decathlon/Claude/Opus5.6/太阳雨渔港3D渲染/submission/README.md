# 太阳雨中的小渔港堤岸

Three.js 三渲二微缩场景。用本地网页服务器打开根目录的 `index.html` 即可（以本目录为根，不需要联网）：

    http://127.0.0.1:<端口>/index.html

需要支持 WebGL2 的桌面版 Chrome / Edge，建议独立显卡。画面会按实际帧时长自动调整超采样倍率。

## 操作

- 左键拖拽：旋转
- 右键拖拽：平移
- 滚轮：朝光标处缩放，可以一直推进到船舱、仓库、候船室和水下

镜头靠近时，停着的海鸥会飞走，港猫会抬头看镜头，鱼群会散开再聚拢。

## 视频导出

```js
window.videoExport.runs                                  // ['tour']
const { frames } = await videoExport.begin('tour', { fps: 60 })  // 65 秒：3 fps 为 195 帧，60 fps 为 3900 帧
await videoExport.frame(i)                               // 第 i 帧对应 i / fps 秒，返回时已显示在页面上
videoExport.end()                                        // 回到可操作状态
```

模拟以固定 1/60 秒步进、种子固定，画面只取决于时刻，不受机器快慢和帧率影响。分辨率跟随窗口大小，已在 3840×2160 下运行过。

## 目录

- `index.html`、`app.js`：作品本身（`app.js` 由 `src/` 打包而成，已含 three.js，MIT 许可）
- `src/`：源码。`scene/` 搭建场景，`render/` 着色与后期，`sim/` 天气与船，`life/` 海鸥、猫、鱼，`tour.js` 镜头组
- 重新构建：`npm install && npm run build`

模型、贴图与文字图案全部由代码生成，没有外部素材文件。
