# 浮空群岛传说 · 游戏 UI 原型

## 运行

直接双击根目录 `index.html`，使用 Chrome 打开即可。项目不依赖服务器、外部图片、字体 CDN 或 ES Module。

## 操作

- 标题：任意键展开主选单，方向键选择，Enter 确认。
- 剧情：点击对话框或按 Space / Enter 推进；A 切换自动，F 快进。
- 任务：切换难度，选择委托，点击「出发」。
- 编队：点击编队位查看详情，再次点击或点击「点击更换」打开换人列表；点击技能、徽印可替换并实时预览属性。
- 战斗：1—4 使用技能，Q 释放奥义，E 发动连携时刻，Space 普通攻击，Esc 返回。
- 结算：点击宝箱开启，Space 跳过演出。
- 左下角「界面目录」可直接跳转七个界面，也可播放 96 秒内置演示；播放中按 Esc 退出。

## 视频导出接口

```js
// 3 fps 预览：288 帧；60 fps 正式：5760 帧
const { frames } = await window.videoExport.begin('tour', { fps: 60 });
for (let i = 0; i < frames; i++) {
  await window.videoExport.frame(i);
  // 在此将当前画面录制为视频帧
}
window.videoExport.end();
```

`tour` 总长 96 秒，依次展示标题、剧情、任务、编队养成、战斗、连锁奥义与结算。导出模式隐藏界面目录，画面时间只由 `frame(i)` 推进。

## 文件

- `index.html`：入口与七套界面结构。
- `styles.css`：统一视觉语言、HUD、动效与 16:9 舞台。
- `data.js`：角色、任务、技能、徽印、道具与剧情数据。
- `app.js`：交互、战斗编排、结算与确定性录像导出。
