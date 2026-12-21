// 程序化高清 Canvas 纹理生成器（近看具备精细微结构，确保道路、旧链路、高台、节点与障碍一眼区分）

import * as THREE from 'three';

const cache = new Map();

function makeCanvas(w, h, drawFn, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export function getTextures() {
  if (cache.size > 0) return Object.fromEntries(cache);

  // 1. 标准链路纹理（无缝连通光纤桥面：深海蓝钢底板 + 精密十字光纤槽，去掉生硬四方亮框以保证整条道路连贯通透）
  cache.set(
    'link',
    makeCanvas(256, 256, (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, '#13273d');
      bg.addColorStop(0.5, '#18324e');
      bg.addColorStop(1, '#112338');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 微细蚀刻电路网格
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.13)';
      ctx.lineWidth = 1.5;
      for (let i = 32; i < w; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }

      // 贯通十字高速光纤主槽（延伸至纹理边缘，相邻链路格自动无缝拼接！）
      ctx.fillStyle = '#0b1829';
      ctx.fillRect(w * 0.28, 0, w * 0.44, h);
      ctx.fillRect(0, h * 0.28, w, h * 0.44);

      // 槽内平行微光纤束
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.36)';
      ctx.lineWidth = 2;
      for (const frac of [0.34, 0.66]) {
        ctx.beginPath();
        ctx.moveTo(w * frac, 0);
        ctx.lineTo(w * frac, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, h * frac);
        ctx.lineTo(w, h * frac);
        ctx.stroke();
      }

      // 中心微菱形接驳核
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(w * 0.38, h * 0.38, w * 0.24, h * 0.24);

      // 四角精密铆钉
      ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
      for (const [cx, cy] of [[24, 24], [w - 24, 24], [24, h - 24], [w - 24, h - 24]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    })
  );

  // 2. 旧链路纹理（高辨识度复古黄铜工业格栅 + 贯通串行双绞铜轨 + 琥珀校验脉冲纹）
  cache.set(
    'legacy',
    makeCanvas(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#2b1b0e';
      ctx.fillRect(0, 0, w, h);

      // 工业散热格栅孔阵
      ctx.fillStyle = '#140c06';
      for (let y = 16; y < h - 12; y += 20) {
        for (let x = 16; x < w - 12; x += 20) {
          ctx.fillRect(x, y, 12, 12);
        }
      }

      // 横纵枕木式复古黄铜肋条
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
      ctx.lineWidth = 4;
      for (let i = 32; i < w; i += 64) {
        ctx.beginPath();
        ctx.moveTo(12, i);
        ctx.lineTo(w - 12, i);
        ctx.stroke();
      }

      // 边缘琥珀警示边框
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, w - 10, h - 10);

      // 贯通裸露双绞铜线导轨
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([14, 8]);
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h);
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.stroke();
      ctx.setLineDash([]);
    })
  );

  // 3. 设备平台顶部纹理（沉稳哑光钛灰装甲面 + 内敛圆形挂载坞，绝不喧宾夺主干扰路线辨识！）
  cache.set(
    'platform',
    makeCanvas(256, 256, (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, w * 0.72);
      grad.addColorStop(0, '#222b3d');
      grad.addColorStop(1, '#141a26');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 哑光装甲斜角接缝（低调灰蓝，取代原先刺眼的亮蓝方框）
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, w - 20, h - 20);

      // 四角重型机械定位槽
      ctx.fillStyle = '#0d121c';
      for (const [x, y] of [[16, 16], [w - 40, 16], [16, h - 40], [w - 40, h - 40]]) {
        ctx.fillRect(x, y, 24, 24);
      }

      // 中央战术设备挂载圆坞
      ctx.fillStyle = 'rgba(10, 16, 28, 0.72)';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 66, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 10]);
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 中心精细十字准星
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 26, 0, Math.PI * 2);
      ctx.moveTo(w / 2 - 38, h / 2);
      ctx.lineTo(w / 2 - 14, h / 2);
      ctx.moveTo(w / 2 + 14, h / 2);
      ctx.lineTo(w / 2 + 38, h / 2);
      ctx.moveTo(w / 2, h / 2 - 38);
      ctx.lineTo(w / 2, h / 2 - 14);
      ctx.moveTo(w / 2, h / 2 + 14);
      ctx.lineTo(w / 2, h / 2 + 38);
      ctx.stroke();
    })
  );

  // 4. 交换节点甲板纹理（高精度核心路由转盘 + 八向总线针脚）
  cache.set(
    'nodeDeck',
    makeCanvas(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#0e2229';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#14b8a6';
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);

      ctx.fillStyle = '#07151a';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 88, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(45, 212, 191, 0.65)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 86, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 46, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(w / 2 + Math.cos(a) * 46, h / 2 + Math.sin(a) * 46);
        ctx.lineTo(w / 2 + Math.cos(a) * 108, h / 2 + Math.sin(a) * 108);
        ctx.stroke();
      }
    })
  );

  // 5. 企业机柜正面纹理（阵列指示灯 + 刀片服务器面板）
  cache.set(
    'serverRack',
    makeCanvas(128, 256, (ctx, w, h) => {
      ctx.fillStyle = '#0c1320';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#1e324d';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);

      for (let y = 16; y < h - 18; y += 20) {
        ctx.fillStyle = '#070b13';
        ctx.fillRect(12, y, w - 24, 13);
        ctx.fillStyle = y % 40 === 16 ? '#38bdf8' : '#10b981';
        ctx.fillRect(16, y + 4, 9, 5);
        ctx.fillStyle = y % 60 === 16 ? '#fbbf24' : '#0284c7';
        ctx.fillRect(29, y + 4, 5, 5);
        ctx.fillStyle = '#182436';
        ctx.fillRect(40, y + 3, w - 56, 7);
      }
    })
  );

  // 6. 公网数据洪流滚动纹理（用于骨干流域 z=5 横贯河道）
  cache.set(
    'publicStream',
    makeCanvas(
      512,
      128,
      (ctx, w, h) => {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#060d24');
        g.addColorStop(0.2, '#0c2454');
        g.addColorStop(0.5, '#133b7a');
        g.addColorStop(0.8, '#0c2454');
        g.addColorStop(1, '#060d24');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        // 细密光纤底线
        ctx.strokeStyle = 'rgba(99, 102, 241, 0.25)';
        ctx.lineWidth = 1;
        for (let y = 12; y < h; y += 12) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // 高速多频段公网数据包流光带
        const lanes = [
          { y: 14, len: 115, x: 15, col: '#38bdf8', th: 5 },
          { y: 28, len: 155, x: 190, col: '#fbbf24', th: 6 },
          { y: 46, len: 130, x: 65, col: '#22d3ee', th: 7 },
          { y: 64, len: 185, x: 270, col: '#818cf8', th: 6 },
          { y: 82, len: 110, x: 130, col: '#38bdf8', th: 5 },
          { y: 98, len: 145, x: 350, col: '#f472b6', th: 6 },
          { y: 112, len: 95, x: 40, col: '#34d399', th: 4 }
        ];
        for (const ln of lanes) {
          const lg = ctx.createLinearGradient(ln.x, 0, ln.x + ln.len, 0);
          lg.addColorStop(0, 'rgba(0,0,0,0)');
          lg.addColorStop(0.55, ln.col);
          lg.addColorStop(1, '#ffffff');
          ctx.fillStyle = lg;
          ctx.fillRect(ln.x, ln.y, ln.len, ln.th);
        }
      },
      true
    )
  );

  // 7. 工业气隙黄黑警示条纹理
  cache.set(
    'hazard',
    makeCanvas(
      256,
      64,
      (ctx, w, h) => {
        ctx.fillStyle = '#141417';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f59e0b';
        for (let x = -64; x < w + 64; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + 24, 0);
          ctx.lineTo(x + 8, h);
          ctx.lineTo(x - 16, h);
          ctx.closePath();
          ctx.fill();
        }
      },
      true
    )
  );

  // 8. 当前路线流光箭头带纹理（高对比定向 chevron，支持 UV 滚动）
  cache.set(
    'routeArrow',
    makeCanvas(
      128,
      64,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.22, 'rgba(255,255,255,0.45)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.78)');
        grad.addColorStop(0.78, 'rgba(255,255,255,0.45)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 8, w, h - 16);

        ctx.fillStyle = '#ffffff';
        for (const ox of [20, 84]) {
          ctx.beginPath();
          ctx.moveTo(ox, 9);
          ctx.lineTo(ox + 26, h / 2);
          ctx.lineTo(ox, h - 9);
          ctx.lineTo(ox + 13, h - 9);
          ctx.lineTo(ox + 39, h / 2);
          ctx.lineTo(ox + 13, 9);
          ctx.closePath();
          ctx.fill();
        }
      },
      true
    )
  );

  // 9. 预览路线高对比虚线箭头纹理（与当前连续流光带一眼区分！）
  cache.set(
    'routePreview',
    makeCanvas(
      128,
      64,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.fillRect(6, 19, 44, h - 38);
        ctx.beginPath();
        ctx.moveTo(62, 5);
        ctx.lineTo(106, h / 2);
        ctx.lineTo(62, h - 5);
        ctx.lineTo(82, h - 5);
        ctx.lineTo(123, h / 2);
        ctx.lineTo(82, 5);
        ctx.closePath();
        ctx.fill();
      },
      true
    )
  );

  // 10. 柔光粒子贴图
  cache.set(
    'glow',
    makeCanvas(64, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    })
  );

  return Object.fromEntries(cache);
}
