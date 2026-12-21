/* 资源加载：内核源文件、子系统应用程序、预置程序、飞控程序、场景、示例工作簿。
 * 全部随项目交付，断网可用。 */
(function () {
  'use strict';
  const fs = require('fs');
  const path = require('path');
  const base = fs.existsSync(path.join(__dirname, 'assets')) ? path.join(__dirname, 'assets') : path.join(__dirname, '..', 'assets');
  function read(rel) { return fs.readFileSync(path.join(base, rel), 'utf8'); }
  function readJSON(rel) { return JSON.parse(read(rel)); }

  // 根系统默认壁纸（自己制作的风景 SVG）
  const wallpaperSVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a1440"/><stop offset=".45" stop-color="#4b2a7a"/>
      <stop offset=".72" stop-color="#c65d3b"/><stop offset="1" stop-color="#f2b134"/>
    </linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a2a6e"/><stop offset="1" stop-color="#141031"/>
    </linearGradient>
    <radialGradient id="sun" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#fff3c4"/><stop offset=".6" stop-color="#ffd166"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <circle cx="1380" cy="640" r="190" fill="url(#sun)"/>
  <circle cx="1380" cy="640" r="86" fill="#ffe9a8"/>
  <path d="M0 760 Q 300 700 620 750 T 1240 745 T 1920 760 L1920 1080 L0 1080 Z" fill="url(#sea)"/>
  <path d="M0 760 Q 300 700 620 750 T 1240 745 T 1920 760" fill="none" stroke="#ffd166" stroke-opacity=".5" stroke-width="3"/>
  <path d="M0 830 L240 700 L430 830 Z" fill="#241a4d"/>
  <path d="M330 830 L560 660 L820 830 Z" fill="#2d2160"/>
  <path d="M700 830 L900 710 L1120 830 Z" fill="#241a4d"/>
  <path d="M1500 830 L1700 690 L1920 830 Z" fill="#2d2160"/>
  <g fill="#0f0b26">
    <rect x="500" y="800" width="14" height="34"/><circle cx="507" cy="794" r="10"/>
    <rect x="880" y="806" width="12" height="28"/><circle cx="886" cy="800" r="9"/>
    <rect x="1620" y="802" width="13" height="32"/><circle cx="1626" cy="796" r="9"/>
  </g>
  <g stroke="#ffd166" stroke-opacity=".35" stroke-width="2">
    <line x1="1380" y1="730" x2="1380" y2="1080"/>
    <line x1="1300" y1="760" x2="1460" y2="1080"/>
    <line x1="1220" y1="800" x2="1540" y2="1080"/>
  </g>
</svg>`;

  window.Assets = {
    kernel: read('kernel.mos'),
    compiler: read('compiler.mos'),
    wm: read('apps/wm.mos'),
    appFiles: read('apps/files.mos'),
    appEditor: read('apps/editor.mos'),
    appTasks: read('apps/tasks.mos'),
    appPlayer: read('apps/player.mos'),
    appCharts: read('apps/charts.mos'),
    progAcc: read('programs/acc.mos'),
    progSend: read('programs/send.mos'),
    progRecv: read('programs/recv.mos'),
    progBusy: read('programs/busy.mos'),
    fc: read('fc.mos'),
    scene: read('helicopter-24.scene'),
    sceneObj: readJSON('helicopter-24.scene'),
    workbook: read('sample.sheet'),
    wallpaperSVG,
    wallpapers: {
      aurora: 'data:image/svg+xml;utf8,' + encodeURIComponent(wallpaperSVG),
      dusk: 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b3d5c"/><stop offset="1" stop-color="#123c2e"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#g)"/><circle cx="400" cy="300" r="140" fill="#9fe8c9" opacity=".25"/><circle cx="1500" cy="700" r="220" fill="#7c5cff" opacity=".18"/></svg>`),
      violet: 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1650"/><stop offset="1" stop-color="#0d0a1e"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#g)"/><path d="M0 900 Q480 780 960 880 T1920 860 L1920 1080 L0 1080Z" fill="#3b1f6e"/><path d="M0 960 Q520 860 1040 940 T1920 930 L1920 1080 L0 1080Z" fill="#241245"/></svg>`),
    },
    // 子系统预置文件表（写入每个新建子系统的文件系统）
    seedFiles() {
      return {
        '/Apps/wm.mos': this.wm,
        '/Apps/files.mos': this.appFiles,
        '/Apps/editor.mos': this.appEditor,
        '/Apps/tasks.mos': this.appTasks,
        '/Apps/player.mos': this.appPlayer,
        '/Apps/charts.mos': this.appCharts,
        '/Programs/acc.mos': this.progAcc,
        '/Programs/send.mos': this.progSend,
        '/Programs/recv.mos': this.progRecv,
        '/Programs/busy.mos': this.progBusy,
        '/System/fc.mos': this.fc,
        '/System/compiler.mos': this.compiler,
        '/Demo/helicopter-24.scene': this.scene,
        '/Documents/说明.txt': 'Nested OS 子系统。\n内核源文件在父系统的 /System/<名称>/kernel.mos。\n飞控程序在 /System/fc.mos。\n'
      };
    }
  };
})();
