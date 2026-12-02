(function () {
  'use strict';

  const T = {};
  let seed = 82471;
  function rand() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function textureFromCanvas(c, repeatX, repeatY) {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (repeatX || repeatY) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX || 1, repeatY || 1);
    }
    t.anisotropy = 4;
    return t;
  }

  T.toon = new THREE.DataTexture(new Uint8Array([72, 128, 190, 238, 255]), 5, 1, THREE.RedFormat);
  T.toon.minFilter = THREE.NearestFilter;
  T.toon.magFilter = THREE.NearestFilter;
  T.toon.generateMipmaps = false;
  T.toon.needsUpdate = true;

  T.moss = (function () {
    const c = makeCanvas(512, 512);
    const x = c.getContext('2d');
    x.fillStyle = '#70834b';
    x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const a = 0.04 + rand() * 0.14;
      const light = rand() > .48;
      x.fillStyle = light ? `rgba(190,198,105,${a})` : `rgba(37,66,45,${a})`;
      const r = .6 + rand() * 3.2;
      x.beginPath();
      x.arc(rand() * 512, rand() * 512, r, 0, Math.PI * 2);
      x.fill();
    }
    for (let i = 0; i < 90; i++) {
      x.strokeStyle = 'rgba(42,70,42,.12)';
      x.lineWidth = .7;
      x.beginPath();
      const px = rand() * 512, py = rand() * 512;
      x.moveTo(px, py);
      x.quadraticCurveTo(px + rand() * 8 - 4, py - 5, px + rand() * 10 - 5, py - 10 - rand() * 8);
      x.stroke();
    }
    return textureFromCanvas(c, 7, 7);
  })();

  T.sand = (function () {
    const c = makeCanvas(768, 640);
    const x = c.getContext('2d');
    x.fillStyle = '#e9dfc5';
    x.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 7000; i++) {
      x.fillStyle = rand() > .5 ? 'rgba(255,251,231,.22)' : 'rgba(128,111,84,.1)';
      x.fillRect(rand() * c.width, rand() * c.height, 1, 1);
    }
    x.save();
    x.translate(300, 300);
    x.strokeStyle = 'rgba(137,123,96,.42)';
    x.lineWidth = 2.2;
    for (let r = 34; r < 290; r += 18) {
      x.beginPath();
      x.arc(0, 0, r, 0, Math.PI * 2);
      x.stroke();
    }
    x.restore();
    x.strokeStyle = 'rgba(137,123,96,.36)';
    x.lineWidth = 2;
    for (let yy = 18; yy < 640; yy += 19) {
      if (yy > 120 && yy < 500) continue;
      x.beginPath();
      x.moveTo(0, yy);
      x.lineTo(768, yy);
      x.stroke();
    }
    for (let xx = 18; xx < 768; xx += 19) {
      x.beginPath();
      x.moveTo(xx, 0);
      x.lineTo(xx, 95);
      x.moveTo(xx, 520);
      x.lineTo(xx, 640);
      x.stroke();
    }
    return textureFromCanvas(c);
  })();

  T.wood = (function () {
    const c = makeCanvas(256, 512);
    const x = c.getContext('2d');
    x.fillStyle = '#76513b';
    x.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 110; i++) {
      const px = rand() * 256;
      x.strokeStyle = rand() > .5 ? 'rgba(42,27,24,.22)' : 'rgba(224,177,113,.14)';
      x.lineWidth = .5 + rand() * 1.8;
      x.beginPath();
      x.moveTo(px, 0);
      for (let yy = 0; yy <= 512; yy += 24) {
        x.lineTo(px + Math.sin(yy * .025 + i) * (2 + rand() * 4), yy);
      }
      x.stroke();
    }
    for (let i = 0; i < 8; i++) {
      x.strokeStyle = 'rgba(45,28,23,.25)';
      x.lineWidth = 1.5;
      x.beginPath();
      x.ellipse(rand() * 256, rand() * 512, 4 + rand() * 8, 16 + rand() * 25, 0, 0, Math.PI * 2);
      x.stroke();
    }
    return textureFromCanvas(c, 2, 2);
  })();

  T.tatami = (function () {
    const c = makeCanvas(256, 256);
    const x = c.getContext('2d');
    x.fillStyle = '#b6b77b';
    x.fillRect(0, 0, 256, 256);
    for (let yy = 0; yy < 256; yy += 3) {
      x.fillStyle = yy % 6 === 0 ? 'rgba(71,83,47,.18)' : 'rgba(244,232,164,.16)';
      x.fillRect(0, yy, 256, 1);
    }
    for (let xx = 0; xx < 256; xx += 8) {
      x.fillStyle = 'rgba(83,91,51,.08)';
      x.fillRect(xx, 0, 1, 256);
    }
    return textureFromCanvas(c, 2, 1);
  })();

  T.paper = (function () {
    const c = makeCanvas(256, 256);
    const x = c.getContext('2d');
    x.fillStyle = '#f4ecd4';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = rand() > .5 ? 'rgba(255,255,245,.22)' : 'rgba(139,119,83,.07)';
      x.fillRect(rand() * 256, rand() * 256, 1 + rand(), .6 + rand());
    }
    return textureFromCanvas(c, 2, 2);
  })();

  T.roof = (function () {
    const c = makeCanvas(256, 256);
    const x = c.getContext('2d');
    x.fillStyle = '#4c5158';
    x.fillRect(0, 0, 256, 256);
    for (let yy = 0; yy < 256; yy += 32) {
      x.fillStyle = 'rgba(20,26,34,.28)';
      x.fillRect(0, yy, 256, 3);
      x.fillStyle = 'rgba(167,177,181,.15)';
      x.fillRect(0, yy + 4, 256, 2);
    }
    for (let xx = 0; xx < 256; xx += 42) {
      x.fillStyle = 'rgba(210,218,216,.08)';
      x.fillRect(xx, 0, 5, 256);
    }
    return textureFromCanvas(c, 3, 2);
  })();

  T.glow = (function () {
    const c = makeCanvas(256, 256);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(.12, 'rgba(255,255,255,.9)');
    g.addColorStop(.32, 'rgba(255,255,255,.32)');
    g.addColorStop(.68, 'rgba(255,255,255,.07)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    return textureFromCanvas(c);
  })();

  T.cloud = (function () {
    const c = makeCanvas(512, 256);
    const x = c.getContext('2d');
    for (let i = 0; i < 28; i++) {
      const px = 70 + rand() * 370;
      const py = 100 + rand() * 70;
      const r = 30 + rand() * 62;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(255,253,242,.34)');
      g.addColorStop(.55, 'rgba(255,253,242,.17)');
      g.addColorStop(1, 'rgba(255,253,242,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    }
    return textureFromCanvas(c);
  })();

  T.waterSide = (function () {
    const c = makeCanvas(128, 512);
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#8fe1df');
    g.addColorStop(.22, '#59bfc9');
    g.addColorStop(.7, '#2d91ad');
    g.addColorStop(1, '#246783');
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 512);
    x.strokeStyle = 'rgba(224,255,246,.34)';
    x.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const yy = 25 + i * 39;
      x.beginPath();
      x.moveTo(0, yy);
      for (let xx = 0; xx <= 128; xx += 8) x.lineTo(xx, yy + Math.sin(xx * .09 + i) * 5);
      x.stroke();
    }
    return textureFromCanvas(c);
  })();

  T.painting = (function () {
    const c = makeCanvas(512, 384);
    const x = c.getContext('2d');
    const sky = x.createLinearGradient(0, 0, 0, 384);
    sky.addColorStop(0, '#b8dce7');
    sky.addColorStop(.62, '#f2ddaf');
    sky.addColorStop(1, '#7f8e56');
    x.fillStyle = sky;
    x.fillRect(0, 0, 512, 384);
    x.fillStyle = '#d9c58d';
    x.beginPath();
    x.moveTo(0, 270);
    x.quadraticCurveTo(260, 220, 512, 280);
    x.lineTo(512, 384); x.lineTo(0, 384); x.fill();
    x.fillStyle = '#6f8050';
    for (let i = 0; i < 24; i++) {
      x.beginPath();
      x.ellipse(rand() * 512, 270 + rand() * 80, 20 + rand() * 45, 8 + rand() * 18, rand(), 0, Math.PI * 2);
      x.fill();
    }
    x.strokeStyle = '#a94432';
    x.lineWidth = 13;
    x.lineCap = 'round';
    x.beginPath(); x.moveTo(320, 300); x.lineTo(320, 135); x.moveTo(405, 300); x.lineTo(405, 135); x.stroke();
    x.lineWidth = 16;
    x.beginPath(); x.moveTo(286, 145); x.quadraticCurveTo(362, 119, 439, 145); x.stroke();
    x.lineWidth = 10;
    x.beginPath(); x.moveTo(300, 178); x.lineTo(425, 178); x.stroke();
    x.fillStyle = '#3e332d'; x.fillRect(343, 153, 38, 24);
    x.fillStyle = '#b84b35';
    for (let i = 0; i < 55; i++) {
      const px = rand() * 170, py = 80 + rand() * 210;
      x.beginPath(); x.arc(px, py, 4 + rand() * 10, 0, Math.PI * 2); x.fill();
    }
    x.fillStyle = 'rgba(246,239,210,.82)';
    for (let i = 0; i < 9; i++) x.fillRect(20 + i * 14, 342, 7, 2);
    return textureFromCanvas(c);
  })();

  T.note = (function () {
    const c = makeCanvas(512, 320);
    const x = c.getContext('2d');
    x.fillStyle = '#f3e8c9'; x.fillRect(0, 0, 512, 320);
    x.strokeStyle = 'rgba(83,91,104,.35)'; x.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      x.beginPath(); x.arc(110 + i * 62, 170, 34, 0, Math.PI * 2); x.stroke();
      x.beginPath(); x.moveTo(76 + i * 62, 170); x.lineTo(144 + i * 62, 170); x.moveTo(110 + i * 62, 136); x.lineTo(110 + i * 62, 204); x.stroke();
    }
    x.fillStyle = '#6d7886';
    for (let i = 0; i < 30; i++) x.fillRect(35 + rand() * 420, 250 + rand() * 35, 2, 2);
    x.strokeStyle = '#b28c4c'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(52, 84); x.bezierCurveTo(180, 20, 330, 120, 460, 58); x.stroke();
    return textureFromCanvas(c);
  })();

  T.shadow = (function () {
    const c = makeCanvas(512, 512);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(256, 256, 20, 256, 256, 250);
    g.addColorStop(0, 'rgba(49,53,65,.32)');
    g.addColorStop(.55, 'rgba(49,53,65,.17)');
    g.addColorStop(1, 'rgba(49,53,65,0)');
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    return textureFromCanvas(c);
  })();

  T.foliage = (function () {
    const c = makeCanvas(256, 256);
    const x = c.getContext('2d');
    x.fillStyle = '#ffffff';
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const light = rand() > .52;
      x.fillStyle = light ? 'rgba(255,255,255,.5)' : `rgba(74,67,58,${.025 + rand() * .08})`;
      const r = .5 + rand() * 2.2;
      x.beginPath();
      x.arc(rand() * 256, rand() * 256, r, 0, Math.PI * 2);
      x.fill();
    }
    for (let i = 0; i < 420; i++) {
      x.strokeStyle = `rgba(80,72,60,${.03 + rand() * .07})`;
      x.lineWidth = .7;
      const px = rand() * 256, py = rand() * 256;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(px + rand() * 6 - 3, py - 3, px + rand() * 8 - 4, py - 7 - rand() * 5);
      x.stroke();
    }
    return textureFromCanvas(c, 2, 2);
  })();

  T.mapleSketch = (function () {
    const c = makeCanvas(384, 480);
    const x = c.getContext('2d');
    x.fillStyle = '#f1e6c8'; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#9b4938'; x.fillStyle = 'rgba(190,78,52,.18)'; x.lineWidth = 5; x.lineJoin = 'round';
    x.beginPath();
    x.moveTo(192, 392); x.lineTo(205, 300); x.lineTo(272, 326); x.lineTo(250, 254);
    x.lineTo(330, 236); x.lineTo(264, 190); x.lineTo(286, 122); x.lineTo(214, 150);
    x.lineTo(192, 70); x.lineTo(170, 150); x.lineTo(98, 122); x.lineTo(120, 190);
    x.lineTo(54, 236); x.lineTo(134, 254); x.lineTo(112, 326); x.lineTo(179, 300);
    x.closePath(); x.fill(); x.stroke();
    x.strokeStyle = '#7f5b3d'; x.lineWidth = 4;
    x.beginPath(); x.moveTo(192, 180); x.lineTo(192, 420); x.moveTo(192, 270); x.lineTo(145, 225); x.moveTo(192, 300); x.lineTo(246, 250); x.stroke();
    x.fillStyle = 'rgba(90,75,55,.55)'; x.font = '22px "Yu Mincho", serif'; x.fillText('紅葉', 28, 446);
    return textureFromCanvas(c);
  })();

  T.toriiSketch = (function () {
    const c = makeCanvas(384, 480);
    const x = c.getContext('2d');
    x.fillStyle = '#f1e6c8'; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#9d4333'; x.lineWidth = 10; x.lineCap = 'round';
    x.beginPath(); x.moveTo(105, 392); x.lineTo(112, 142); x.moveTo(279, 392); x.lineTo(272, 142); x.stroke();
    x.lineWidth = 13; x.beginPath(); x.moveTo(70, 150); x.quadraticCurveTo(192, 118, 314, 150); x.stroke();
    x.lineWidth = 9; x.beginPath(); x.moveTo(92, 212); x.lineTo(292, 212); x.stroke();
    x.strokeStyle = '#66513e'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(105, 392); x.lineTo(279, 392); x.moveTo(92, 212); x.lineTo(292, 212); x.stroke();
    x.fillStyle = 'rgba(90,75,55,.55)'; x.font = '22px "Yu Mincho", serif'; x.fillText('鳥居', 28, 446);
    return textureFromCanvas(c);
  })();

  T.moonPhase = (function () {
    const c = makeCanvas(640, 300);
    const x = c.getContext('2d');
    x.fillStyle = '#f1e6c8'; x.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 8; i++) {
      const cx = 55 + i * 76, cy = 120, r = 25;
      x.fillStyle = '#d8cba7'; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#6f7890';
      const phase = i / 8 * Math.PI * 2;
      x.beginPath();
      x.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2);
      x.ellipse(cx, cy, Math.max(2, Math.abs(Math.cos(phase)) * r), r, 0, -Math.PI / 2, Math.PI / 2, phase > Math.PI);
      x.fill();
    }
    x.strokeStyle = 'rgba(96,91,105,.45)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(40, 196); x.lineTo(600, 196); x.stroke();
    x.fillStyle = '#6f6b60'; x.font = '24px "Yu Mincho", serif'; x.fillText('月 相', 42, 250);
    return textureFromCanvas(c);
  })();

  window.Tex = T;
})();
