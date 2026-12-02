# 天穹圣城

离线 Three.js 三维场景。直接双击 `index.html` 即可在 Chrome 中运行，无需服务器或网络。

## 操作

- 鼠标左键拖拽：旋转
- 滚轮：缩放
- 左下角按钮：选择 16 个观景点
- `←` / `→`：切换观景点
- `1`–`9`：快速选择前 9 个观景点
- `H`：展开/收起观景点面板
- `Esc`：关闭面板

## 视频导出接口

```js
window.videoExport.runs                 // ['tour']
await window.videoExport.begin('tour', { fps: 3 })
await window.videoExport.frame(i)
window.videoExport.end()
```

`tour` 为 60 秒、14 镜头镜头组；`fps: 3` 时共 180 帧，也支持 `fps: 60`。导出期间场景时间仅由 `frame(i)` 决定，观景点界面自动隐藏。

## 文件

- `index.html`：入口
- `styles.css`：界面与载入层
- `scene.js`：程序化场景、交互、动效与导出接口
- `three.min.js`：本地 Three.js 运行库
