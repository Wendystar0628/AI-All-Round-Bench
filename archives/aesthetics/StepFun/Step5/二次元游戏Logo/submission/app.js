(() => {
  "use strict";

  const DATA = window.LOGO_DATA || [];
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
  const range = (t, a, b) => clamp((t - a) / (b - a));
  const TAU = Math.PI * 2;

  const META = {
    endfield: {
      index: "01", material: "CAST METAL / SURVEY INK", motif: "SURVEY BEACON",
      concept: "把地平线锻造成可以居住的构件。",
      info: "塔卫二的荒原没有现成的道路。Logo 把“测深、立柱、奠基”压成一次铸件成形：中文像刚从模具里取出的结构件，唯一一处橙色，是地平线上被钉下的第一根测深塔。",
      temperaments: ["冷峻", "可建造", "粗粝"],
      object: "测深塔", action: "把地基钉进荒原",
      colors: [["字面色", "text"], ["主题色", "base"], ["阴影色", "shadow"], ["高光", "highlight"], ["点缀色", "accent"], ["金属", "text2"]],
    },
    starrail: {
      index: "02", material: "ENGRAVED BRASS / STAR BLUE", motif: "ASTRAL EXPRESS",
      concept: "让一颗行星，成为列车驶出的站台。",
      info: "星穹不是背景，而是一条被列车拉长的站台弧线。中文采用星图刻印的高反差衬线；穹字的穴顶点被置换成环行星，其余点统一退化为四角星，像一张可以穿行的星图。",
      temperaments: ["远征", "精密", "梦幻"],
      object: "环行星与星穹列车", action: "沿着星轨向上驶离",
      colors: [["字面色", "text"], ["主题色", "base"], ["阴影色", "shadow"], ["高光", "highlight"], ["点缀色", "accent"], ["金属", "text2"]],
    },
    wuthering: {
      index: "03", material: "PEARL GLASS / TIDAL RESIN", motif: "RESONANCE SHELL",
      concept: "悲鸣退去，余音凝结成一片新岸。",
      info: "声音消失以后，形状仍在。主字用液滴端头与轻重不对称的弧线表现余振；潮字氵的最后一提长成浪刃，托住一颗共鸣珠。海螺与回声弧把“频率”变成可见的物件。",
      temperaments: ["流动", "克制", "新生"],
      object: "共鸣海螺", action: "浪越过肩线，托起新声",
      colors: [["字面色", "text"], ["主题色", "base"], ["阴影色", "shadow"], ["高光", "highlight"], ["点缀色", "accent"], ["金属", "text2"]],
    },
  };

  const galleryView = $("#galleryView");
  const detailView = $("#detailView");
  const theater = $("#theater");
  const ambientCanvas = $("#ambientCanvas");
  const showCanvas = $("#showCanvas");
  let currentId = null;
  let currentLogo = null;
  let ambientRaf = 0;
  let ambientStart = performance.now();

  const show = {
    open: false, playing: false, time: 0, last: 0, raf: 0, export: false, fps: 3,
  };

  const imageCache = new Map();
  const layerImages = new Map();

  function logoById(id) { return DATA.find((d) => d.id === id); }
  function metaById(id) { return META[id]; }
  function basename(p) { return p.split("/").pop(); }

  function loadImage(src) {
    if (imageCache.has(src)) return imageCache.get(src);
    const p = new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error(`image failed: ${src}`));
      im.src = src;
    });
    imageCache.set(src, p);
    return p;
  }

  async function ensureLayerImages(id) {
    if (layerImages.has(id)) return layerImages.get(id);
    const logo = logoById(id);
    const entries = await Promise.all(logo.layers.map(async (rec) => {
      const src = `web/layers/${id}/${basename(rec.file)}`;
      try { return [rec.name, await loadImage(src)]; }
      catch (_) { return [rec.name, null]; }
    }));
    const map = new Map(entries);
    layerImages.set(id, map);
    return map;
  }

  // -------------------------------------------------------------------------
  // Routing and detail page
  // -------------------------------------------------------------------------

  function route() {
    const id = location.hash.replace(/^#\/?/, "").split("?")[0];
    if (id && logoById(id)) showDetail(id);
    else showGallery();
  }

  function showGallery() {
    currentId = null;
    currentLogo = null;
    galleryView.hidden = false;
    detailView.hidden = true;
    closeTheater();
    cancelAnimationFrame(ambientRaf);
    document.documentElement.style.setProperty("--accent", "#ff6b2c");
    window.scrollTo(0, 0);
  }

  function showDetail(id) {
    const logo = logoById(id);
    const meta = META[id];
    if (!logo || !meta) return;
    currentId = id;
    currentLogo = logo;
    galleryView.hidden = true;
    detailView.hidden = false;
    document.documentElement.style.setProperty("--accent", logo.colors.accent);
    $("#detailIndex").textContent = meta.index;
    $("#detailTitle").textContent = logo.name;
    $("#detailEn").textContent = logo.en;
    $("#detailConcept").textContent = meta.concept;
    $("#heroMaterial").textContent = meta.material;
    $("#heroMotif").textContent = meta.motif;
    $("#heroLogo").src = `web/final-${id}.png`;
    $("#heroLogo").alt = `${logo.name} Logo`;
    $("#infoConcept").textContent = meta.info;
    $("#temperaments").innerHTML = meta.temperaments.map((t) => `<span>${t}</span>`).join("");
    $("#ruleList").innerHTML = logo.rules.map((r) => `<li>${r.title}</li>`).join("");
    $("#colorList").innerHTML = meta.colors.map(([label, key]) => {
      const c = logo.colors[key];
      return `<div class="color-row"><i style="background:${c}"></i><b>${label}</b><code>${c.toUpperCase()}</code></div>`;
    }).join("");
    $("#layerGrid").innerHTML = logo.layers.map((rec, i) => `
      <button class="layer-item" data-layer="${i}" title="查看 ${rec.name}">
        <div class="layer-thumb"><img src="web/layers/${id}/${basename(rec.file)}" alt="${rec.name}"></div>
        <div class="layer-name"><span>${rec.name}</span><b>${String(i + 1).padStart(2, "0")}</b></div>
      </button>`).join("");
    $("#layerGrid").querySelectorAll(".layer-item").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = Number(el.dataset.layer);
        const rec = logo.layers[idx];
        $("#heroLogo").src = `web/layers/${id}/${basename(rec.file)}`;
        $("#heroLogo").alt = rec.name;
        $("#heroStage").scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => {
          if (currentId === id) $("#heroLogo").src = `web/final-${id}.png`;
        }, 1800);
      });
    });
    startAmbient();
    window.scrollTo(0, 0);
  }

  // -------------------------------------------------------------------------
  // Ambient code-drawn backgrounds
  // -------------------------------------------------------------------------

  const stars = Array.from({ length: 120 }, (_, i) => {
    const r = (n) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
    return { x: r(1), y: r(2), s: 0.4 + r(3) * 1.6, p: r(4) * TAU };
  });

  function fitCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function startAmbient() {
    cancelAnimationFrame(ambientRaf);
    ambientStart = performance.now();
    const loop = (now) => {
      if (!currentId || detailView.hidden) return;
      drawAmbient((now - ambientStart) / 1000);
      ambientRaf = requestAnimationFrame(loop);
    };
    ambientRaf = requestAnimationFrame(loop);
  }

  function drawAmbient(t) {
    const { ctx, w, h } = fitCanvas(ambientCanvas);
    const logo = currentLogo;
    if (!logo) return;
    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, "#05090d"); bg.addColorStop(0.55, logo.colors.base); bg.addColorStop(1, "#05090d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    if (logo.id === "endfield") {
      const vx = w * 0.56, vy = h * 0.42;
      ctx.strokeStyle = "rgba(127,166,173,.13)"; ctx.lineWidth = 1;
      for (let i = -12; i <= 12; i++) {
        ctx.beginPath(); ctx.moveTo(vx + i * 12, vy); ctx.lineTo(vx + i * 150, h); ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const p = ((i / 12 + t * 0.025) % 1);
        const y = vy + p * p * (h - vy);
        ctx.globalAlpha = 0.25 * (1 - p);
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const scan = ((t * 0.08) % 1) * w;
      const g = ctx.createLinearGradient(scan - 80, 0, scan + 80, 0);
      g.addColorStop(0, "rgba(255,107,44,0)"); g.addColorStop(.5, "rgba(255,107,44,.12)"); g.addColorStop(1, "rgba(255,107,44,0)");
      ctx.fillStyle = g; ctx.fillRect(scan - 80, 0, 160, h);
      for (let i = 0; i < 28; i++) {
        const x = (i * 193.7 + t * (4 + i % 3)) % w;
        const y = (i * 97.3 + Math.sin(t * .4 + i) * 12) % h;
        ctx.fillStyle = `rgba(200,220,225,${0.05 + (i % 4) * 0.015})`;
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    } else if (logo.id === "starrail") {
      const neb = ctx.createRadialGradient(w * .72, h * .32, 0, w * .72, h * .32, w * .55);
      neb.addColorStop(0, "rgba(94,83,160,.24)"); neb.addColorStop(.45, "rgba(47,74,135,.12)"); neb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb; ctx.fillRect(0, 0, w, h);
      for (const s of stars) {
        const a = .25 + .55 * (0.5 + 0.5 * Math.sin(t * .7 + s.p));
        ctx.fillStyle = `rgba(225,235,255,${a})`;
        ctx.beginPath(); ctx.arc(s.x * w, s.y * h, s.s, 0, TAU); ctx.fill();
      }
      ctx.save(); ctx.translate(w * .82, h * .38); ctx.rotate(t * .015);
      ctx.strokeStyle = "rgba(143,167,216,.16)"; ctx.lineWidth = 1;
      for (const r of [h * .19, h * .23, h * .31]) { ctx.beginPath(); ctx.arc(0, 0, r, -2.7, 2.2); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = "rgba(154,174,216,.10)";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath(); ctx.ellipse(w * .5, h * 1.08, w * (.45 + i * .08), h * (.38 + i * .05), -.08, Math.PI, TAU); ctx.stroke();
      }
    } else {
      const glow = ctx.createRadialGradient(w * .76, h * .42, 0, w * .76, h * .42, w * .38);
      glow.addColorStop(0, "rgba(115,184,177,.16)"); glow.addColorStop(1, "rgba(115,184,177,0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
      for (let layer = 0; layer < 6; layer++) {
        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += 12) {
          const y = h * (.58 + layer * .065) + Math.sin(x * .006 + t * (.25 + layer * .04) + layer) * (14 + layer * 4);
          if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineTo(w + 20, h + 20); ctx.lineTo(-20, h + 20); ctx.closePath();
        ctx.fillStyle = `rgba(${20 + layer * 4},${64 + layer * 7},${69 + layer * 7},${0.10 + layer * .02})`; ctx.fill();
        ctx.strokeStyle = `rgba(140,195,187,${0.05 + layer * .012})`; ctx.stroke();
      }
      for (let i = 0; i < 18; i++) {
        const x = (i * 137.5 + Math.sin(t * .3 + i) * 20) % w;
        const y = h * (.2 + ((i * .173 + t * .006) % .62));
        ctx.fillStyle = `rgba(190,230,220,${.05 + (i % 3) * .025})`;
        ctx.beginPath(); ctx.arc(x, y, 1 + (i % 3) * .6, 0, TAU); ctx.fill();
      }
    }
  }

  // -------------------------------------------------------------------------
  // Show film: vector construction, deterministic by time
  // -------------------------------------------------------------------------

  function openTheater(id) {
    show.open = true;
    theater.hidden = false;
    theater.classList.toggle("export-mode", show.export);
    document.body.style.overflow = "hidden";
    $("#filmTitle").textContent = logoById(id).name;
    document.documentElement.style.setProperty("--accent", logoById(id).colors.accent);
    resizeShowCanvas();
  }

  function closeTheater() {
    show.open = false;
    show.playing = false;
    show.export = false;
    theater.hidden = true;
    theater.classList.remove("export-mode");
    document.body.style.overflow = "";
    cancelAnimationFrame(show.raf);
    updateControls();
  }

  async function playFilm(id) {
    openTheater(id);
    show.time = 0;
    show.playing = true;
    show.last = performance.now();
    updateControls();
    cancelAnimationFrame(show.raf);
    show.raf = requestAnimationFrame(filmTick);
  }

  function filmTick(now) {
    if (!show.open) return;
    if (!show.export && show.playing) {
      show.time += (now - show.last) / 1000;
      if (show.time >= 90) { show.time = 90; show.playing = false; }
    }
    show.last = now;
    renderShow(show.time);
    updateControls();
    show.raf = requestAnimationFrame(filmTick);
  }

  function resizeShowCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, showCanvas.clientWidth);
    const h = Math.max(1, showCanvas.clientHeight);
    const nw = Math.round(w * dpr), nh = Math.round(h * dpr);
    if (showCanvas.width !== nw || showCanvas.height !== nh) {
      showCanvas.width = nw;
      showCanvas.height = nh;
      if (show.open) renderShow(show.time);
    }
  }

  function updateControls() {
    $("#togglePlay").textContent = show.playing ? "Ⅱ" : "▶";
    $("#seek").value = String(show.time);
    $("#timeNow").textContent = formatTime(show.time);
    $("#timeTotal").textContent = formatTime(90);
    const idx = Math.min(2, Math.floor(show.time / 30));
    $("#filmTitle").textContent = DATA[idx].name;
  }

  function formatTime(s) {
    s = Math.max(0, Math.floor(s));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function drawShowBackground(ctx, logo, t) {
    const c = logo.colors;
    ctx.fillStyle = "#04070b"; ctx.fillRect(0, 0, 1920, 1080);
    const g = ctx.createRadialGradient(1080, 390, 20, 1080, 390, 1050);
    g.addColorStop(0, c.base2); g.addColorStop(.52, c.base); g.addColorStop(1, "#04070b");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1920, 1080);

    if (logo.id === "endfield") {
      ctx.save(); ctx.strokeStyle = "rgba(127,166,173,.10)"; ctx.lineWidth = 1;
      const vx = 1030, vy = 430;
      for (let i = -14; i <= 14; i++) { ctx.beginPath(); ctx.moveTo(vx + i * 10, vy); ctx.lineTo(vx + i * 170, 1080); ctx.stroke(); }
      for (let i = 0; i < 14; i++) {
        const p = (i / 14 + t * .018) % 1; const y = vy + p * p * 650;
        ctx.globalAlpha = .22 * (1 - p); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1920, y); ctx.stroke();
      }
      ctx.restore();
      const x = (t * 42) % 2100 - 100;
      const sg = ctx.createLinearGradient(x - 130, 0, x + 130, 0);
      sg.addColorStop(0, "rgba(255,107,44,0)"); sg.addColorStop(.5, "rgba(255,107,44,.08)"); sg.addColorStop(1, "rgba(255,107,44,0)");
      ctx.fillStyle = sg; ctx.fillRect(x - 130, 0, 260, 1080);
    } else if (logo.id === "starrail") {
      const neb = ctx.createRadialGradient(1370, 300, 0, 1370, 300, 800);
      neb.addColorStop(0, "rgba(112,87,167,.20)"); neb.addColorStop(.5, "rgba(49,77,143,.10)"); neb.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb; ctx.fillRect(0, 0, 1920, 1080);
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]; const a = .18 + .5 * (.5 + .5 * Math.sin(t * .6 + s.p));
        ctx.fillStyle = `rgba(230,238,255,${a})`;
        ctx.beginPath(); ctx.arc(s.x * 1920, s.y * 1080, s.s * 1.25, 0, TAU); ctx.fill();
      }
      ctx.save(); ctx.translate(1530, 370); ctx.rotate(t * .012);
      ctx.strokeStyle = "rgba(143,167,216,.10)"; ctx.lineWidth = 1;
      for (const r of [210, 255, 340]) { ctx.beginPath(); ctx.arc(0, 0, r, -2.8, 2.25); ctx.stroke(); }
      ctx.restore();
    } else {
      const glow = ctx.createRadialGradient(1430, 410, 0, 1430, 410, 720);
      glow.addColorStop(0, "rgba(80,160,153,.17)"); glow.addColorStop(1, "rgba(80,160,153,0)");
      ctx.fillStyle = glow; ctx.fillRect(0, 0, 1920, 1080);
      for (let l = 0; l < 7; l++) {
        ctx.beginPath();
        for (let x = -30; x <= 1950; x += 14) {
          const y = 590 + l * 62 + Math.sin(x * .005 + t * (.22 + l * .035) + l) * (16 + l * 4);
          if (x === -30) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineTo(1950, 1110); ctx.lineTo(-30, 1110); ctx.closePath();
        ctx.fillStyle = `rgba(${16 + l * 3},${54 + l * 6},${59 + l * 6},${.10 + l * .015})`; ctx.fill();
        ctx.strokeStyle = `rgba(140,195,187,${.04 + l * .01})`; ctx.stroke();
      }
    }

    // 统一的边缘暗角，让画面中央成为唯一主角。
    const v = ctx.createRadialGradient(960, 510, 300, 960, 510, 1120);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.62)");
    ctx.fillStyle = v; ctx.fillRect(0, 0, 1920, 1080);
  }

  function polyPath(ctx, poly) {
    if (!poly || poly.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
  }

  function morphPoly(a, b, t) {
    if (!a) return b;
    if (!b) return a;
    const n = Math.min(a.length, b.length);
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = [lerp(a[i][0], b[i][0], t), lerp(a[i][1], b[i][1], t)];
    return out;
  }

  function drawPoly(ctx, poly, fill, alpha = 1, stroke = null, width = 1) {
    if (!poly || alpha <= 0) return;
    ctx.save(); ctx.globalAlpha *= alpha;
    polyPath(ctx, poly);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
    ctx.restore();
  }

  function drawStrokeState(ctx, st, from, to, p, fill, alpha = 1, outline = null) {
    const a = st.states[from] || st.states[0];
    const b = st.states[to] || st.states[3];
    const count = Math.max(a.length, b.length);
    const path = new Path2D();
    const addPoly = (poly) => {
      if (!poly || poly.length < 3) return;
      path.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) path.lineTo(poly[i][0], poly[i][1]);
      path.closePath();
    };
    for (let i = 0; i < count; i++) {
      let poly;
      if (from === to) poly = b[i] || a[0];
      else if (i === 0) poly = morphPoly(a[0], b[0], p);
      else {
        poly = b[i];
        if (poly && p < 1) {
          const c = poly.reduce((q, v) => [q[0] + v[0] / poly.length, q[1] + v[1] / poly.length], [0, 0]);
          const k = lerp(.72, 1, p);
          poly = poly.map((v) => [c[0] + (v[0] - c[0]) * k, c[1] + (v[1] - c[1]) * k]);
        }
      }
      addPoly(poly);
    }
    if (to === 3 && st.holes && st.holes.length) {
      for (const hole of st.holes) {
        let poly = hole;
        if (p < 1) {
          const c = hole.reduce((q, v) => [q[0] + v[0] / hole.length, q[1] + v[1] / hole.length], [0, 0]);
          const k = lerp(.72, 1, p);
          poly = hole.map((v) => [c[0] + (v[0] - c[0]) * k, c[1] + (v[1] - c[1]) * k]);
        }
        addPoly(poly);
      }
    }
    ctx.save(); ctx.globalAlpha *= alpha;
    ctx.fillStyle = fill; ctx.fill(path, st.holes && st.holes.length ? "evenodd" : "nonzero");
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 1.2; ctx.stroke(path); }
    ctx.restore();
  }

  function strokeStateAfterRules(st, t) {
    let state = 0;
    for (let r = 0; r < 3; r++) {
      if (!st.rules.includes(r + 1)) continue;
      if (st.accent && r === 2) continue;
      const p = ease(range(t, 9 + r * 2, 10.55 + r * 2));
      if (p > 0) state = r + 1;
    }
    return state;
  }

  function drawVectorText(ctx, logo, t, mode = "dialect", alpha = 1) {
    const groups = [...logo.chars, ...logo.series];
    const gray = "#C7CDD0";
    for (const ch of groups) {
      for (const st of ch.strokes) {
        let from = 0, to = 0, p = 1, fill = gray;
        if (mode === "entrance") {
          const order = logo.chars.indexOf(ch) * 10 + st.index;
          p = ease(range(t, 1.55 + order * .055, 2.15 + order * .055));
          from = to = 3; fill = st.accent ? logo.colors.accent : logo.colors.text;
          drawStrokeState(ctx, st, from, to, p, fill, alpha * p);
          continue;
        }
        if (mode === "deconstruct") {
          const p = ease(range(t, 6.7, 8.8));
          from = 3; to = 0; fill = "#9DA6AB";
          drawStrokeState(ctx, st, from, to, p, fill, alpha);
          continue;
        }
        if (mode === "dialect") {
          let state = 0;
          for (let r = 0; r < 3; r++) {
            if (!st.rules.includes(r + 1) || (st.accent && r === 2)) continue;
            const p = ease(range(t, 9 + r * 2, 10.55 + r * 2));
            if (p <= 0) break;
            from = state; to = r + 1; state = to;
          }
          p = from === to ? 1 : ease(range(t, 9 + (to - 1) * 2, 10.55 + (to - 1) * 2));
          fill = "#D5D9DA";
          drawStrokeState(ctx, st, from, to, p, fill, alpha);
          continue;
        }
        if (mode === "climax") {
          if (st.accent) {
            from = 2; to = 3; p = ease(range(t, 15.25, 16.45)); fill = logo.colors.accent;
          } else {
            from = to = strokeStateAfterRules(st, 14.99); fill = "#E2E4E2";
          }
          drawStrokeState(ctx, st, from, to, p, fill, alpha);
          continue;
        }
        if (mode === "compose") {
          from = to = st.accent ? 3 : strokeStateAfterRules(st, 14.99);
          fill = st.accent ? logo.colors.accent : "#E7E8E4";
          drawStrokeState(ctx, st, from, to, 1, fill, alpha);
        }
      }
    }
  }

  function drawBaseFont(ctx, logo, alpha) {
    if (alpha <= 0) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = "#8F989D";
    for (const ch of [...logo.chars, ...logo.series]) {
      const p = new Path2D(ch.baseD); ctx.fill(p);
    }
    ctx.restore();
  }

  function drawGuides(ctx, logo, alpha, accent = false) {
    if (alpha <= 0) return;
    ctx.save(); ctx.globalAlpha *= alpha;
    ctx.strokeStyle = accent ? logo.colors.accent : logo.colors.guide;
    ctx.lineWidth = 1; ctx.setLineDash([7, 8]);
    for (const y of logo.guides.h) {
      ctx.beginPath(); ctx.moveTo(80, y); ctx.lineTo(260, y); ctx.moveTo(1610, y); ctx.lineTo(1740, y); ctx.stroke();
    }
    const a = Math.atan2(Math.sin(logo.guides.angle * Math.PI / 180), Math.cos(logo.guides.angle * Math.PI / 180));
    for (const [x, y] of [[110, 790], [1640, 790]]) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 150 * Math.cos(a), y + 150 * Math.sin(a)); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.font = '15px "Consolas", monospace'; ctx.fillStyle = logo.colors.guide;
    ctx.fillText("SHARED BASELINE", 82, 28 + logo.guides.h[0]);
    ctx.fillText(`${Math.abs(logo.guides.angle)}°`, 1665, 775);
    ctx.restore();
  }

  function pathFromPolys(polys) {
    const p = new Path2D();
    for (const poly of polys || []) {
      if (!poly || poly.length < 3) continue;
      p.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) p.lineTo(poly[i][0], poly[i][1]);
      p.closePath();
    }
    return p;
  }

  function finalTextPolys(logo, which = "all") {
    const out = [];
    for (const ch of logo.chars) for (const st of ch.strokes) {
      if (which === "accent" && !st.accent) continue;
      if (which === "main" && st.accent) continue;
      out.push(...st.states[3]);
    }
    if (which === "all" || which === "series") {
      for (const ch of logo.series) for (const st of ch.strokes) out.push(...st.states[3]);
    }
    return out;
  }

  function finalTextHoles(logo) {
    const out = [];
    for (const ch of logo.chars) for (const st of ch.strokes) if (st.accent) out.push(...(st.holes || []));
    return out;
  }

  function fillMaterialPath(ctx, path, c, kind = "main", evenodd = false) {
    const g = ctx.createLinearGradient(0, kind === "series" ? 180 : 220, 0, kind === "series" ? 420 : 760);
    g.addColorStop(0, kind === "accent" ? c.accent : c.highlight);
    g.addColorStop(1, kind === "series" ? c.text2 : kind === "accent" ? c.highlight : c.text);
    ctx.fillStyle = g; ctx.fill(path, evenodd ? "evenodd" : "nonzero");
    // 统一左上光源：只在字形内部留下窄受光边与右下内阴影。
    ctx.save(); ctx.clip(path, evenodd ? "evenodd" : "nonzero"); ctx.translate(-2.2, -2.2); ctx.globalAlpha *= .34;
    ctx.fillStyle = c.highlight; ctx.fill(path, evenodd ? "evenodd" : "nonzero"); ctx.restore();
    ctx.save(); ctx.clip(path, evenodd ? "evenodd" : "nonzero"); ctx.translate(2.0, 2.0); ctx.globalAlpha *= .24;
    ctx.fillStyle = c.shadow; ctx.fill(path, evenodd ? "evenodd" : "nonzero"); ctx.restore();
  }

  function drawVectorLayer(ctx, logo, name, alpha = 1, dx = 0, dy = 0, filter = "") {
    if (alpha <= 0) return;
    const c = logo.colors;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.filter = filter; ctx.translate(dx, dy);
    if (name === "底板") {
      const g = ctx.createLinearGradient(0, 220, 0, 850);
      g.addColorStop(0, c.base2); g.addColorStop(1, c.base);
      ctx.fillStyle = g; ctx.fill(pathFromPolys(logo.basePolys));
      ctx.strokeStyle = c.guide; ctx.globalAlpha *= .18; ctx.lineWidth = 1.4; ctx.stroke(pathFromPolys(logo.basePolys));
      ctx.save(); ctx.clip(pathFromPolys(logo.basePolys)); ctx.globalAlpha *= .055; ctx.fillStyle = c.highlight;
      for (let i = 0; i < 520; i++) {
        const x = 90 + ((i * 193.7) % 1660); const y = 230 + ((i * 97.3) % 610);
        ctx.fillRect(x, y, 1.3, 1.3);
      }
      ctx.restore();
    } else if (name === "背景巨字") {
      ctx.globalAlpha *= .34; ctx.fillStyle = c.ghost;
      for (const e of logo.english) if (e.font === "display") ctx.fill(new Path2D(e.d));
    } else if (name === "主体元素") {
      const path = pathFromPolys([...logo.motif.polys, ...logo.motif.rings, ...logo.motif.cuts]);
      const g = ctx.createLinearGradient(0, 180, 0, 760);
      g.addColorStop(0, c.text2); g.addColorStop(1, c.base2);
      ctx.globalAlpha *= .86; ctx.fillStyle = g; ctx.fill(path, logo.motif.cuts.length ? "evenodd" : "nonzero");
      ctx.strokeStyle = c.text2; ctx.lineWidth = 2.2; ctx.globalAlpha *= .8;
      for (const ln of logo.motif.lines) {
        ctx.beginPath(); ctx.moveTo(ln[0][0], ln[0][1]);
        for (let i = 1; i < ln.length; i++) ctx.lineTo(ln[i][0], ln[i][1]);
        ctx.stroke();
      }
    } else if (name === "细线") {
      ctx.strokeStyle = c.guide; ctx.lineWidth = 1; ctx.globalAlpha *= .56;
      for (const [pts, width] of logo.guideLines) {
        ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
      }
    } else if (name === "字形投影") {
      const path = pathFromPolys([...finalTextPolys(logo, "all"), ...finalTextHoles(logo)]);
      ctx.fillStyle = c.shadow; ctx.shadowColor = c.shadow; ctx.shadowBlur = 8; ctx.shadowOffsetX = 8; ctx.shadowOffsetY = 11;
      ctx.globalAlpha *= .72; ctx.fill(path, finalTextHoles(logo).length ? "evenodd" : "nonzero");
    } else if (name === "中文主名") {
      fillMaterialPath(ctx, pathFromPolys(finalTextPolys(logo, "main")), c, "main");
    } else if (name === "中文系列名") {
      fillMaterialPath(ctx, pathFromPolys(finalTextPolys(logo, "series")), c, "series");
    } else if (name === "签名笔画") {
      fillMaterialPath(ctx, pathFromPolys([...finalTextPolys(logo, "accent"), ...finalTextHoles(logo)]), c, "accent", finalTextHoles(logo).length > 0);
    } else if (name === "英文") {
      ctx.fillStyle = c.text2; ctx.globalAlpha *= .92;
      for (const e of logo.english) if (e.font === "latin") ctx.fill(new Path2D(e.d));
    } else if (name === "星芒与呼应") {
      ctx.fillStyle = c.guide; ctx.globalAlpha *= .56; ctx.fill(pathFromPolys(logo.marks));
      const near = [], fallback = [];
      for (const ch of [...logo.chars, ...logo.series]) for (const st of ch.strokes) {
        if (!st.echo || st.accent) continue;
        const item = { ch: ch.ch, st };
        fallback.push(item);
        if (ch.ch === logo.climax.char) near.push(item);
      }
      ctx.fillStyle = c.accent; ctx.globalAlpha *= 1.4;
      for (const { st } of (near.length ? near : fallback).slice(0, 2)) {
        const poly = st.states[3][0]; const p = poly[Math.floor(poly.length * .18)];
        ctx.beginPath(); ctx.arc(p[0], p[1], 3.2, 0, TAU); ctx.fill();
      }
    } else if (name === "全局颗粒") {
      ctx.fillStyle = c.highlight; ctx.globalAlpha *= .05;
      for (let i = 0; i < 180; i++) {
        const x = (i * 193.7) % 1800; const y = 240 + ((i * 97.3) % 570);
        ctx.fillRect(x, y, 1.2, 1.2);
      }
    }
    ctx.restore();
  }

  const vectorLayerCache = new Map();
  let vectorCacheLogoId = null;
  let vectorCacheScale = 1;

  function drawVectorLayerCached(ctx, logo, name, alpha = 1, dx = 0, dy = 0, filter = "") {
    if (alpha <= 0) return;
    const key = `${logo.id}:${name}`;
    let tile = vectorLayerCache.get(key);
    if (!tile) {
      tile = document.createElement("canvas");
      tile.width = Math.round(1800 * vectorCacheScale);
      tile.height = Math.round(900 * vectorCacheScale);
      const tctx = tile.getContext("2d");
      tctx.setTransform(vectorCacheScale, 0, 0, vectorCacheScale, 0, 0);
      drawVectorLayer(tctx, logo, name, 1, 0, 0, "");
      vectorLayerCache.set(key, tile);
    }
    ctx.save(); ctx.globalAlpha *= alpha; ctx.filter = filter;
    ctx.drawImage(tile, dx, dy, 1800, 900);
    ctx.restore();
  }

  function drawVectorFinal(ctx, logo, alpha = 1, filter = "") {
    for (const rec of logo.layers) drawVectorLayerCached(ctx, logo, rec.name, alpha, 0, 0, filter);
  }

  function drawLightSweep(ctx, logo, t, alpha = 1) {
    const p = range(t, 25.7, 27.2);
    if (p <= 0 || p >= 1 || alpha <= 0) return;
    const x = lerp(-300, 2100, p);
    ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = alpha * Math.sin(p * Math.PI) * .20;
    ctx.translate(x, 0); ctx.rotate(-.28);
    const g = ctx.createLinearGradient(-120, 0, 120, 0);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(.5, logo.colors.highlight); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(-120, -300, 240, 1500); ctx.restore();
  }

  function drawAccentDiffusion(ctx, logo, t) {
    const p = range(t, 25.9, 27.3);
    if (p <= 0) return;
    const st = logo.chars.flatMap((c) => c.strokes).find((s) => s.accent);
    if (!st) return;
    const poly = st.states[3][0];
    const c = poly.reduce((q, v) => [q[0] + v[0] / poly.length, q[1] + v[1] / poly.length], [0, 0]);
    const r = 80 + p * 260;
    const g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r);
    g.addColorStop(0, logo.colors.accent + "66"); g.addColorStop(.45, logo.colors.accent + "22"); g.addColorStop(1, logo.colors.accent + "00");
    ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = Math.sin(p * Math.PI) * .55;
    ctx.fillStyle = g; ctx.fillRect(c[0] - r, c[1] - r, r * 2, r * 2); ctx.restore();
  }

  function drawSubtitle(ctx, logo, t) {
    let step = "", text = "";
    if (t < 3.8) { step = "01 / 成品入场"; text = "底板 → 巨字 → 主体 → 中文 → 英文 → 高光"; }
    else if (t < 6) { step = "01 / 成品入场"; text = "各层落位，中文主名保持最大体量与明度。"; }
    else if (t < 9) { step = "02 / 拆回底字"; text = "颜色褪去，装饰退场，字形回到灰色底字。"; }
    else if (t < 15) {
      const i = Math.min(2, Math.floor((t - 9) / 2)); step = "03 / 方言"; text = logo.rules[i].title;
    }
    else if (t < 18.3) { step = "04 / 高潮"; text = "推近高潮笔画，物件从原来的位置与走向中长出。"; }
    else if (t < 20) { step = "04 / 呼应"; text = "拉回全组，同类笔画依次亮起同族呼应。"; }
    else if (t < 24) { step = "05 / 组合"; text = "底板、主体与英文归位，细线标出对齐关系。"; }
    else if (t < 27) { step = "06 / 上色"; text = "黑白定格 → 按颜色角色上色 → 光扫过材质。"; }
    else { step = "07 / 分层与定格"; text = t < 29.2 ? "整块沿纵深展开，标出每一层的构造。" : "合回成品，只保留缓慢的光效。"; }

    const g = ctx.createLinearGradient(0, 860, 0, 1080);
    g.addColorStop(0, "rgba(3,6,9,0)"); g.addColorStop(1, "rgba(3,6,9,.88)");
    ctx.fillStyle = g; ctx.fillRect(0, 860, 1920, 220);
    ctx.fillStyle = logo.colors.accent; ctx.fillRect(82, 948, 34, 2);
    ctx.font = '16px "Microsoft YaHei", sans-serif'; ctx.fillStyle = logo.colors.accent;
    ctx.fillText(step, 132, 955);
    ctx.font = '25px "Microsoft YaHei", sans-serif'; ctx.fillStyle = "#E6EDF1";
    ctx.fillText(text, 82, 1003);
    ctx.font = '13px "Consolas", monospace'; ctx.fillStyle = "rgba(190,208,218,.42)";
    ctx.fillText(`${logo.en}   /   ${String(Math.floor(t)).padStart(2, "0")}s`, 82, 1040);
  }

  function drawAlignment(ctx, logo, t) {
    const p = ease(range(t, 21.7, 23.2)) * (1 - ease(range(t, 23.7, 24)));
    if (p <= 0) return;
    ctx.save(); ctx.globalAlpha = p; ctx.strokeStyle = logo.colors.accent; ctx.lineWidth = 1.2; ctx.setLineDash([5, 6]);
    ctx.beginPath(); ctx.moveTo(150, 795); ctx.lineTo(1710, 795); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1690, 410); ctx.lineTo(1690, 795); ctx.stroke();
    ctx.setLineDash([]); ctx.font = '16px "Microsoft YaHei", sans-serif'; ctx.fillStyle = logo.colors.accent;
    ctx.fillText("英文基线 / 主名底横", 1260, 782);
    ctx.fillText("字高 ≤ 1/3", 1500, 420);
    ctx.restore();
  }

  function drawEcho(ctx, logo, t) {
    const echoes = [];
    for (const ch of [...logo.chars, ...logo.series]) for (const st of ch.strokes) if (st.echo && !st.accent) echoes.push(st);
    echoes.forEach((st, i) => {
      const p = ease(range(t, 18.25 + i * .075, 18.75 + i * .075));
      if (p <= 0) return;
      ctx.save(); ctx.globalAlpha = p * .9; ctx.shadowColor = logo.colors.accent; ctx.shadowBlur = 12;
      drawPoly(ctx, st.states[3][0], null, 1, logo.colors.accent, 2.2);
      ctx.restore();
    });
    if (t > 18.7) {
      const st = echoes[0];
      if (st) {
        const poly = st.states[3][0];
        const c = poly.reduce((q, v) => [q[0] + v[0] / poly.length, q[1] + v[1] / poly.length], [0, 0]);
        ctx.save(); ctx.globalAlpha = ease(range(t, 18.7, 19.2)); ctx.strokeStyle = logo.colors.accent; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(220, 410); ctx.lineTo(110, 410); ctx.stroke();
        ctx.font = '17px "Microsoft YaHei", sans-serif'; ctx.fillStyle = logo.colors.accent; ctx.fillText("同族呼应 / 点·提·撇", 110, 398); ctx.restore();
      }
    }
  }

  function drawExploded(ctx, logo, map, t) {
    const spread = ease(range(t, 27.05, 28.15)) * (1 - ease(range(t, 28.55, 29.25)));
    if (spread < .001) return;
    ctx.save(); ctx.globalAlpha = spread;
    ctx.translate(340, 70); ctx.scale(.78, .78);
    logo.layers.forEach((rec, i) => {
      const k = i - (logo.layers.length - 1) / 2;
      const dx = k * 11 * spread;
      const dy = k * -7 * spread;
      const scale = 1 - Math.abs(k) * .006 * spread;
      ctx.save(); ctx.translate(900 + dx, 450 + dy); ctx.scale(scale, scale); ctx.translate(-900, -450);
      drawVectorLayerCached(ctx, logo, rec.name, .96, 0, 0);
      ctx.restore();
    });
    ctx.restore();
    ctx.save(); ctx.globalAlpha = spread;
    ctx.font = '15px "Microsoft YaHei", sans-serif';
    logo.layers.forEach((rec, i) => {
      const col = i < 6 ? 0 : 1;
      const row = i < 6 ? i : i - 6;
      const x = 62 + col * 118; const y = 230 + row * 48;
      ctx.fillStyle = logo.colors.accent; ctx.fillRect(x, y - 10, 5, 5);
      ctx.fillStyle = "rgba(225,235,241,.86)"; ctx.fillText(`${String(i + 1).padStart(2, "0")} ${rec.name}`, x + 14, y);
      ctx.strokeStyle = "rgba(140,174,188,.22)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 14, y + 10); ctx.lineTo(235, y + 10); ctx.stroke();
    });
    ctx.restore();
  }

  function renderLogoShot(ctx, logo, map, t) {
    const c = logo.colors;
    ctx.save(); ctx.translate(60, 70);

    if (t < 3.8) {
      drawVectorLayerCached(ctx, logo, "底板", ease(range(t, .05, .9)), 0, lerp(34, 0, ease(range(t, .05, .9))));
      drawVectorLayerCached(ctx, logo, "背景巨字", ease(range(t, .55, 1.35)), 0, lerp(18, 0, ease(range(t, .55, 1.35))));
      drawVectorLayerCached(ctx, logo, "主体元素", ease(range(t, 1.0, 1.9)), lerp(55, 0, ease(range(t, 1.0, 1.9))), 0);
      drawVectorLayerCached(ctx, logo, "细线", ease(range(t, 1.55, 2.2)));
      drawVectorLayerCached(ctx, logo, "字形投影", ease(range(t, 1.8, 2.4)));
      drawVectorText(ctx, logo, t, "entrance");
      drawVectorLayerCached(ctx, logo, "英文", ease(range(t, 2.9, 3.55)), 0, lerp(16, 0, ease(range(t, 2.9, 3.55))));
      drawVectorLayerCached(ctx, logo, "星芒与呼应", ease(range(t, 3.2, 3.75)));
      if (t > 3.55) drawVectorLayerCached(ctx, logo, "全局颗粒", ease(range(t, 3.55, 3.8)));
    } else if (t < 6) {
      drawVectorFinal(ctx, logo, 1);
      drawLightSweep(ctx, logo, 4.1 + (t - 3.8) * .35, .35);
    } else if (t < 9) {
      const fade = 1 - ease(range(t, 6.0, 7.35));
      drawVectorFinal(ctx, logo, fade, `grayscale(${ease(range(t, 6, 7.2))}) brightness(${1 - .08 * ease(range(t, 6, 7.2))})`);
      drawVectorText(ctx, logo, t, "deconstruct", ease(range(t, 6.75, 7.55)));
      drawBaseFont(ctx, logo, ease(range(t, 8.15, 9.0)));
      drawGuides(ctx, logo, ease(range(t, 7.6, 8.8)));
    } else if (t < 15) {
      drawBaseFont(ctx, logo, 1 - ease(range(t, 9, 9.45)));
      drawVectorText(ctx, logo, t, "dialect", ease(range(t, 8.95, 9.4)));
      drawGuides(ctx, logo, .58);
      // 当前执行的规则用一条扫光提示，不在画面上写完整概念。
      const i = Math.min(2, Math.floor((t - 9) / 2));
      const p = range(t, 9 + i * 2, 11 + i * 2);
      ctx.save(); ctx.globalCompositeOperation = "screen"; ctx.globalAlpha = Math.sin(p * Math.PI) * .08;
      const x = lerp(120, 1660, p); const g = ctx.createLinearGradient(x - 120, 0, x + 120, 0);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(.5, c.highlight); g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g; ctx.fillRect(x - 120, 180, 240, 600); ctx.restore();
    } else if (t < 20) {
      const zoomIn = ease(range(t, 15.0, 16.15));
      const zoomOut = ease(range(t, 17.15, 18.35));
      const z = 1 + .72 * zoomIn * (1 - zoomOut);
      const st = logo.chars.flatMap((ch) => ch.strokes).find((s) => s.accent);
      const poly = st ? st.states[2][0] : null;
      const focus = poly ? poly.reduce((q, v) => [q[0] + v[0] / poly.length, q[1] + v[1] / poly.length], [0, 0]) : [900, 450];
      ctx.save(); ctx.translate(focus[0], focus[1]); ctx.scale(z, z); ctx.translate(-focus[0], -focus[1]);
      drawVectorText(ctx, logo, t, "climax");
      drawGuides(ctx, logo, .32 * (1 - zoomIn));
      ctx.restore();
      if (t > 15.4 && t < 17.4) {
        ctx.save(); ctx.globalAlpha = Math.sin(range(t, 15.4, 17.4) * Math.PI) * .8;
        ctx.strokeStyle = c.accent; ctx.lineWidth = 1.2; ctx.setLineDash([4, 7]);
        ctx.beginPath(); ctx.arc(focus[0], focus[1], 92, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = '17px "Microsoft YaHei", sans-serif'; ctx.fillStyle = c.accent; ctx.fillText("同构落点", focus[0] + 110, focus[1] - 70);
        ctx.restore();
      }
      drawEcho(ctx, logo, t);
    } else if (t < 24) {
      drawVectorLayerCached(ctx, logo, "底板", ease(range(t, 20, 20.8)), 0, lerp(26, 0, ease(range(t, 20, 20.8))));
      drawVectorLayerCached(ctx, logo, "背景巨字", ease(range(t, 20.25, 21.0)));
      drawVectorLayerCached(ctx, logo, "主体元素", ease(range(t, 20.55, 21.4)), lerp(45, 0, ease(range(t, 20.55, 21.4))), 0);
      drawVectorLayerCached(ctx, logo, "细线", ease(range(t, 20.9, 21.6)));
      drawVectorLayerCached(ctx, logo, "字形投影", ease(range(t, 21.0, 21.6)));
      drawVectorText(ctx, logo, t, "compose", ease(range(t, 20.7, 21.5)));
      drawVectorLayerCached(ctx, logo, "英文", ease(range(t, 21.25, 22.0)), 0, lerp(18, 0, ease(range(t, 21.25, 22.0))));
      drawVectorLayerCached(ctx, logo, "星芒与呼应", ease(range(t, 21.7, 22.4)));
      drawAlignment(ctx, logo, t);
    } else if (t < 27) {
      logo.layers.forEach((rec, i) => {
        const p = ease(range(t, 24.85 + i * .09, 25.75 + i * .09));
        drawVectorLayerCached(ctx, logo, rec.name, 1, 0, 0, `grayscale(${1 - p})`);
      });
      drawLightSweep(ctx, logo, t, 1);
      drawAccentDiffusion(ctx, logo, t);
    } else if (t < 29.25) {
      drawExploded(ctx, logo, map, t);
    } else {
      drawVectorFinal(ctx, logo, ease(range(t, 29.2, 29.55)));
      drawLightSweep(ctx, logo, 26.0 + (t - 29.25) * .45, .28);
    }
    ctx.restore();
  }

  function renderShow(time) {
    const ctx = showCanvas.getContext("2d");
    const cw = showCanvas.width, ch = showCanvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#04070b"; ctx.fillRect(0, 0, cw, ch);
    const s = Math.min(cw / 1920, ch / 1080);
    const ox = (cw - 1920 * s) / 2, oy = (ch - 1080 * s) / 2;
    ctx.setTransform(s, 0, 0, s, ox, oy);
    const t = clamp(time, 0, 89.9999);
    const idx = Math.min(2, Math.floor(t / 30));
    const local = t - idx * 30;
    const logo = DATA[idx];
    const nextCacheScale = Math.min(2, Math.max(1, Math.min(cw / 1920, ch / 1080)));
    if (vectorCacheLogoId !== logo.id || Math.abs(vectorCacheScale - nextCacheScale) > .001) {
      vectorLayerCache.clear();
      vectorCacheLogoId = logo.id;
      vectorCacheScale = nextCacheScale;
    }
    const map = layerImages.get(logo.id) || new Map();
    drawShowBackground(ctx, logo, t);
    renderLogoShot(ctx, logo, map, local);
    drawSubtitle(ctx, logo, local);
  }

  // -------------------------------------------------------------------------
  // Export API
  // -------------------------------------------------------------------------

  window.videoExport = {
    runs: ["show"],
    async begin(name, opts = {}) {
      if (name !== "show") throw new Error("unknown run");
      show.fps = opts.fps || 3;
      show.export = true;
      show.playing = false;
      show.time = 0;
      cancelAnimationFrame(show.raf);
      openTheater(DATA[0].id);
      renderShow(0);
      return { frames: 90 * show.fps };
    },
    async frame(i) {
      show.time = i / show.fps;
      renderShow(show.time);
      await Promise.resolve();
    },
    end() {
      closeTheater();
    },
  };

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  window.addEventListener("hashchange", route);
  window.addEventListener("resize", () => { if (show.open) resizeShowCanvas(); });
  $("#playShow").addEventListener("click", () => { if (currentId) playFilm(currentId); });
  $("#closeTheater").addEventListener("click", closeTheater);
  $("#togglePlay").addEventListener("click", () => {
    if (show.time >= 90) show.time = 0;
    show.playing = !show.playing;
    show.last = performance.now();
    updateControls();
  });
  $("#restart").addEventListener("click", () => { show.time = 0; show.playing = true; show.last = performance.now(); updateControls(); });
  $("#seek").addEventListener("input", (e) => { show.time = Number(e.target.value); renderShow(show.time); updateControls(); });
  document.addEventListener("keydown", (e) => {
    if (!show.open) return;
    if (e.code === "Space") { e.preventDefault(); $("#togglePlay").click(); }
    if (e.code === "Escape") closeTheater();
  });

  route();
})();
