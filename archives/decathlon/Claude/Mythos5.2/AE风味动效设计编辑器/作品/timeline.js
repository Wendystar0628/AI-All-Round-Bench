import * as T from "./lib/three.module.min.js";
import { world } from "./space.js";
import { clamp, val, key, copy, id, formatTime, types } from "./model.js";
import { names } from "./inspector.js";
import { nodeEditor } from "./nodes.js";
export function timeline(A) {
  let { $, ic, esc } = A,
    tl = $("#timelineView"),
    gv = $("#graphView"),
    clip = [],
    curveType = "value",
    curveRange = [0, 1],
    dragLayer = null;
  const allKeys = () =>
    A.c.layers.flatMap((l) =>
      Object.entries(l.keys).flatMap(([p, ks]) => ks.map((k) => ({ l, p, k }))),
    );
  const chosen = () => allKeys().filter((a) => A.keySel.has(a.k.id));
  let span = () => A.c.duration / A.zoomTime,
    offset = () => A.timeOffset || 0,
    frac = (t) => ((t - offset()) / span()) * 100;
  function timeAt(x) {
    let r = tl.querySelector(".ruler").getBoundingClientRect();
    return clamp(offset() + ((x - r.left) / r.width) * span(), 0, A.c.duration);
  }
  function snap(t, other = false) {
    if (!A.snap) return clamp(t, 0, A.c.duration);
    let v = Math.round(t * A.c.fps) / A.c.fps;
    if (other) {
      let opts = [
          A.t,
          A.c.ws,
          A.c.we,
          ...allKeys()
            .filter((a) => !A.keySel.has(a.k.id))
            .map((a) => a.k.t),
        ],
        near = opts.find((x) => Math.abs(x - t) < span() * 0.0045);
      if (near != null) v = near;
    }
    return clamp(v, 0, A.c.duration);
  }
  function selectKey(l, p, k, add = false, group = false) {
    if (!add) A.keySel.clear();
    let ks = group
      ? allKeys()
          .filter((a) => a.l === l && Math.abs(a.k.t - k.t) < 0.0001)
          .map((a) => a.k)
      : [k];
    let remove = add && A.keySel.has(k.id);
    ks.forEach((k) => (remove ? A.keySel.delete(k.id) : A.keySel.add(k.id)));
    A.selected = [l.id];
    A.prop = p;
    A.inspector();
  }
  function waveform(l) {
    if (l.type !== "audio") return "";
    let pts = [],
      steps = 240;
    for (let i = 0; i < steps; i++) {
      let t = l.start + ((l.end - l.start) * i) / steps,
        beat = Math.max(0.09, A.v(l, "beat", t)),
        f = A.v(l, "pitch", t),
        attack = Math.exp(-(t % beat) * 9),
        impact = (l.events || []).reduce(
          (s, u) => s + (t >= u ? Math.exp(-(t - u) * 15) : 0),
          0,
        ),
        a = Math.min(
          4.6,
          (attack * 0.55 + impact) * 4 * Math.abs(Math.sin(t * f)) + 0.3,
        );
      pts.push("M" + i + " " + (5 - a).toFixed(1) + "v" + (a * 2).toFixed(1));
    }
    return (
      '<svg class="wavebars" viewBox="0 0 240 10" preserveAspectRatio="none"><path d="' +
      pts.join("") +
      '" stroke="currentColor" stroke-width=".7"/></svg>'
    );
  }
  function dots(l, p, ks) {
    let seen = new Set();
    return ks
      .map((k) => {
        if (seen.has(k.t)) return "";
        seen.add(k.t);
        return (
          '<i class="keydot ' +
          (A.keySel.has(k.id) ? "selected" : "") +
          '" data-k="' +
          k.id +
          '" data-p="' +
          esc(p || "") +
          '" style="left:' +
          frac(k.t) +
          '%" title="' +
          esc(names[p] || l.name) +
          " · " +
          formatTime(k.t, A.c.fps) +
          '"></i>'
        );
      })
      .join("");
  }
  A.timeline = () => {
    let c = A.c,
      old = tl.querySelector(".tracks")?.scrollTop || 0;
    A.timeOffset = clamp(A.timeOffset || 0, 0, c.duration - span());
    let major =
        span() <= 2
          ? 0.25
          : span() <= 6
            ? 1
            : span() <= 18
              ? 2
              : Math.ceil(span() / 10),
      ticks = "";
    for (
      let t = Math.floor(offset() / major) * major;
      t <= offset() + span() + 0.001;
      t += major / 5
    ) {
      let is = Math.abs(t / major - Math.round(t / major)) < 0.001;
      ticks +=
        '<i class="tick ' +
        (is ? "major" : "") +
        '" style="left:' +
        frac(t) +
        '%">' +
        (is ? "<span>" + Math.max(0, +t.toFixed(2)) + "s</span>" : "") +
        "</i>";
    }
    let rows = c.layers
      .map((l, i) => {
        let keys = Object.values(l.keys).flat(),
          exp = A.expanded.has(l.id),
          sel = A.selected.includes(l.id);
        return (
          '<div class="track ' +
          (sel ? "sel" : "") +
          '" data-l="' +
          l.id +
          '"><div class="tracklabel" draggable="true"><button data-eye="' +
          l.id +
          '" class="' +
          (l.visible ? "" : "off") +
          '" title="显示 / 隐藏">' +
          ic("eye") +
          '</button><button data-lock="' +
          l.id +
          '" class="' +
          (l.locked ? "" : "off") +
          '" title="锁定 / 解锁">' +
          ic(l.locked ? "lock" : "open") +
          '</button><button data-expand="' +
          l.id +
          '" title="展开动画通道">' +
          ic(exp ? "down" : "chevronR") +
          "</button><small>" +
          String(i + 1).padStart(2, "0") +
          '</small><span class="typeico" style="color:' +
          l.color +
          '">' +
          ic(l.type) +
          "</span><b>" +
          esc(l.name) +
          '</b></div><div class="lane"><div class="bar" style="--tc:' +
          l.color +
          ";left:" +
          frac(l.start) +
          "%;width:" +
          ((l.end - l.start) / span()) * 100 +
          '%">' +
          waveform(l) +
          '<b class="trimhandle" data-trim="start"></b><b class="trimhandle end" data-trim="end"></b></div>' +
          dots(l, "", keys) +
          "</div></div>" +
          (exp
            ? Object.entries(l.keys)
                .map(
                  ([p, ks]) =>
                    '<div class="track subtrack ' +
                    (sel ? "sel" : "") +
                    '" data-l="' +
                    l.id +
                    '" data-channel="' +
                    p +
                    '"><div class="tracklabel">' +
                    ic("clock") +
                    " " +
                    esc(names[p] || p) +
                    '</div><div class="lane">' +
                    dots(l, p, ks) +
                    "</div></div>",
                )
                .join("")
            : "")
        );
      })
      .join("");
    tl.innerHTML =
      '<div class="rulerline"><div class="clockread"><span class="time" title="点击跳转时间"></span><small>' +
      c.fps +
      ' FPS</small></div><div class="ruler"><div class="workarea" style="left:' +
      frac(c.ws) +
      "%;width:" +
      ((c.we - c.ws) / span()) * 100 +
      '%"></div>' +
      ticks +
      '</div></div><div class="tracks">' +
      rows +
      '</div><div class="playline"></div>' +
      (!c.layers.length ? '<div class="timelineEmpty">时间轴为空</div>' : "");
    tl.querySelector(".tracks").scrollTop = old;
    $("#timelineTools").innerHTML =
      '<button class="icon" data-act="addMenu" title="添加图层">' +
      ic("plus") +
      '</button><button data-interp title="关键帧插值" class="icon">' +
      ic("diamond") +
      '</button><button class="icon ' +
      (A.snap ? "on" : "") +
      '" data-act="snap" title="关键帧吸附">' +
      ic("magnet") +
      '</button><span class="sep"></span><button class="icon" data-tzoom="-1" title="缩小时间轴">' +
      ic("minus") +
      '</button><input id="tzoom" type="range" min="1" max="10" value="' +
      A.zoomTime +
      '" step=".25" title="时间轴缩放"><button class="icon" data-tzoom="1" title="放大时间轴">' +
      ic("plus") +
      "</button>";
    A.timeUpdate();
  };
  function zoom(n) {
    A.zoomTime = clamp(n, 1, 10);
    A.timeOffset = clamp(A.t - span() / 2, 0, A.c.duration - span());
    A.timeline();
    if (A.tab === "curve") A.curve();
  }
  $("#timelineTools").oninput = (e) => {
    if (e.target.id === "tzoom") zoom(+e.target.value);
  };
  $("#timelineTools").onclick = (e) => {
    let b = e.target.closest("button");
    if (b?.dataset.tzoom) zoom(A.zoomTime + +b.dataset.tzoom);
    if (b?.hasAttribute("data-interp")) interpMenu(e.clientX, e.clientY);
  };
  function interpMenu(x, y) {
    let a = [
      ["线性", () => A.interpolate("linear")],
      ["缓入缓出", () => A.interpolate("bezier"), null, "F9"],
      ["定格", () => A.interpolate("hold")],
      null,
      ...["in", "out"].flatMap((side) =>
        ["linear", "bezier", "hold"].map((v, i) => [
          (side === "in" ? "进入" : "离开") +
            " · " +
            ["线性", "贝塞尔", "定格"][i],
          () => A.interpolate(v, side),
        ]),
      ),
      null,
      ["位置 · 曲线路径", () => spatial(true)],
      ["位置 · 直线路径", () => spatial(false)],
    ];
    A.popup(x, y, a);
  }
  function spatial(on) {
    let selected = chosen();
    if (!selected.length && A.l)
      selected = allKeys().filter(
        (a) => a.l === A.l && ["x", "y"].includes(a.p),
      );
    A.edit(() => {
      for (let { l, k } of selected)
        for (let p of ["x", "y"]) {
          if (!l.keys[p]) l.keys[p] = [];
          let b = l.keys[p].find((b) => Math.abs(b.t - k.t) < 0.001);
          if (!b) {
            b = key(k.t, A.v(l, p, k.t));
            l.keys[p].push(b);
            l.keys[p].sort((a, b) => a.t - b.t);
          }
          b.spatial = on;
          b.sout ??= [40, 30];
          b.sin ??= [-40, -30];
        }
      A.guide = true;
    });
  }
  A.interpolate = (mode, side) => {
    let s = chosen();
    if (!s.length && A.l)
      s = allKeys().filter((a) => a.l === A.l && a.p === A.prop);
    if (!s.length) {
      A.notify("请先选择关键帧");
      return;
    }
    A.edit(() =>
      s.forEach(({ k, l }) => {
        if (l.locked) return;
        if (!side || side === "in") k.in = mode;
        if (!side || side === "out") k.out = mode;
        if (mode === "bezier") {
          k.v1 = 0;
          k.v2 = 1;
        }
      }),
    );
  };
  A.copyKeys = () => {
    let s = chosen();
    if (!s.length) return;
    let min = Math.min(...s.map((a) => a.k.t));
    clip = s.map((a) => ({
      p: a.p,
      l: a.l.id,
      k: copy(a.k),
      offset: a.k.t - min,
    }));
    A.notify("已复制 " + s.length + " 个关键帧");
  };
  A.pasteKeys = () => {
    if (!clip.length) return;
    A.edit(() => {
      A.keySel.clear();
      let one = new Set(clip.map((a) => a.l)).size === 1;
      for (let a of clip) {
        let l = one && A.l ? A.l : A.c.layers.find((l) => l.id === a.l);
        if (!l || l.locked) continue;
        let t = clamp(A.t + a.offset, 0, A.c.duration),
          k = { ...a.k, id: id(), t };
        let arr = (l.keys[a.p] ??= []);
        l.keys[a.p] = arr
          .filter((k) => Math.abs(k.t - t) > 0.001)
          .concat(k)
          .sort((a, b) => a.t - b.t);
        A.keySel.add(k.id);
      }
    });
  };
  A.removeKeys = () =>
    A.edit(() => {
      for (let l of A.c.layers)
        if (!l.locked)
          for (let [p, ks] of Object.entries(l.keys)) {
            let v = A.v(l, p);
            l.keys[p] = ks.filter((k) => !A.keySel.has(k.id));
            if (!l.keys[p].length) {
              delete l.keys[p];
              l.props[p] = v;
            }
          }
      A.keySel.clear();
    });
  A.jump = (d) => {
    let ks = allKeys()
      .filter((a) => !A.l || a.l === A.l)
      .map((a) => a.k.t)
      .sort((a, b) => a - b);
    A.scrub(
      d === 1
        ? (ks.find((t) => t > A.t + 0.001) ?? A.c.we)
        : (ks.filter((t) => t < A.t - 0.001).at(-1) ?? A.c.ws),
    );
  };
  A.timeUpdate = () => {
    let el = tl.querySelector(".time");
    if (el) el.textContent = formatTime(A.t, A.c.fps);
    let line = tl.querySelector(".playline"),
      r = tl.querySelector(".ruler");
    if (line && r) {
      line.style.left =
        r.offsetLeft + (clamp(frac(A.t), 0, 100) * r.clientWidth) / 100 + "px";
      line.style.display = frac(A.t) < 0 || frac(A.t) > 100 ? "none" : "";
    }
    if (A.tab === "curve") {
      let s = gv.querySelector("#curveTime");
      if (s) {
        let x = 42 + ((gv.clientWidth - 58) * A.t) / A.c.duration;
        s.setAttribute("x1", x);
        s.setAttribute("x2", x);
      }
    }
  };
  function trackDrag(e, move, up) {
    let id = e.pointerId;
    let m = (ev) => {
        if (ev.pointerId === id) move(ev);
      },
      u = (ev) => {
        if (ev.pointerId !== id) return;
        window.removeEventListener("pointermove", m);
        window.removeEventListener("pointerup", u);
        up?.(ev);
      };
    window.addEventListener("pointermove", m);
    window.addEventListener("pointerup", u);
  }
  tl.onpointerdown = (e) => {
    if (e.button !== 0 || A.exp) return;
    let hit = e.target,
      track = hit.closest(".track"),
      l = A.c.layers.find((l) => l.id === track?.dataset.l);
    if (hit.closest(".ruler")) {
      A.scrub(snap(timeAt(e.clientX)));
      trackDrag(e, (ev) => A.scrub(snap(timeAt(ev.clientX))));
      return;
    }
    if (hit.closest(".time")) {
      A.dialog(
        "跳转时间",
        '<label>时间（秒）<input name="t" type="number" min="0" step="any" value="' +
          A.t.toFixed(3) +
          '"></label>',
        (d) => A.scrub(+d.t),
      );
      return;
    }
    if (!l || hit.closest("button")) return;
    if (hit.dataset.k) {
      let ref = allKeys().find((a) => a.k.id === hit.dataset.k);
      if (!ref || l.locked) return;
      let already = A.keySel.has(ref.k.id);
      if (!already || e.shiftKey)
        selectKey(l, ref.p, ref.k, e.shiftKey, !hit.dataset.p);
      let s = chosen()
          .filter((a) => !a.l.locked)
          .map((a) => ({ ...a, t: a.k.t })),
        start = timeAt(e.clientX),
        min = Math.min(...s.map((a) => a.t)),
        max = Math.max(...s.map((a) => a.t)),
        anchor = Math.abs(ref.k.t - min) < 0.001 ? max : min,
        orig = ref.k.t;
      A.begin();
      A.timeline();
      trackDrag(
        e,
        (ev) => {
          let delta = snap(orig + timeAt(ev.clientX) - start, true) - orig;
          for (let a of s)
            a.k.t = clamp(
              ev.altKey && max > min
                ? anchor +
                    ((a.t - anchor) * (orig + delta - anchor)) /
                      (orig - anchor || 1)
                : a.t + delta,
              0,
              A.c.duration,
            );
          for (let a of s) a.l.keys[a.p].sort((a, b) => a.t - b.t);
          A.timeline();
          A.preview.invalidate();
          A.draw();
        },
        () => A.refresh(true),
      );
      return;
    }
    if (hit.dataset.trim) {
      let side = hit.dataset.trim;
      if (l.locked) return;
      A.begin();
      trackDrag(
        e,
        (ev) => {
          let v = snap(timeAt(ev.clientX), true);
          l[side] =
            side === "start"
              ? Math.min(v, l.end - 0.001)
              : Math.max(v, l.start + 0.001);
          A.timeline();
          A.draw();
        },
        () => A.refresh(true),
      );
      return;
    }
    if (hit.closest(".tracklabel") || hit.closest(".bar")) {
      let ids = e.shiftKey
        ? A.selected.includes(l.id)
          ? A.selected.filter((i) => i !== l.id)
          : [l.id, ...A.selected]
        : [l.id];
      if (track.dataset.channel) A.prop = track.dataset.channel;
      A.select(ids);
      if (hit.closest(".tracklabel") && !l.locked) {
        let y = e.clientY,
          target = null;
        trackDrag(
          e,
          (ev) => {
            if (Math.abs(ev.clientY - y) < 5) return;
            target = document
              .elementFromPoint(ev.clientX, ev.clientY)
              ?.closest(".track")?.dataset.l;
            for (let row of tl.querySelectorAll(".track"))
              row.style.borderTop =
                row.dataset.l === target ? "1px solid #ffa66a" : "";
          },
          () => {
            if (target && target !== l.id)
              A.edit(() => {
                let a = A.c.layers,
                  j = a.findIndex((v) => v.id === target);
                a.splice(j, 0, a.splice(a.indexOf(l), 1)[0]);
              });
            else A.timeline();
          },
        );
      }
      return;
    }
    if (hit.closest(".lane")) {
      let r = tl.getBoundingClientRect(),
        x = e.clientX,
        y = e.clientY,
        box = document.createElement("div");
      box.className = "boxsel";
      tl.append(box);
      if (!e.shiftKey) A.keySel.clear();
      let keep = new Set(A.keySel);
      trackDrag(
        e,
        (ev) => {
          let left = Math.min(x, ev.clientX),
            right = Math.max(x, ev.clientX),
            top = Math.min(y, ev.clientY),
            bottom = Math.max(y, ev.clientY);
          Object.assign(box.style, {
            left: left - r.left + "px",
            top: top - r.top + "px",
            width: right - left + "px",
            height: bottom - top + "px",
          });
          A.keySel = new Set(keep);
          for (let d of tl.querySelectorAll(".keydot")) {
            let b = d.getBoundingClientRect(),
              sel =
                b.x + 3 >= left &&
                b.x + 3 <= right &&
                b.y + 3 >= top &&
                b.y + 3 <= bottom;
            if (sel) {
              let a = allKeys().find((k) => k.k.id === d.dataset.k);
              if (a)
                for (let ref of allKeys().filter(
                  (k) =>
                    k.l === a.l &&
                    Math.abs(k.k.t - a.k.t) < 0.001 &&
                    (!d.dataset.p || k.p === d.dataset.p),
                ))
                  A.keySel.add(ref.k.id);
            }
            d.classList.toggle("selected", A.keySel.has(d.dataset.k));
          }
        },
        () => {
          box.remove();
          A.timeline();
        },
      );
    }
  };
  tl.onclick = (e) => {
    let b = e.target.closest("button"),
      d = b?.dataset;
    if (!d) return;
    let l = A.c.layers.find((l) => l.id === (d.eye || d.lock || d.expand));
    if (!l) return;
    if (d.expand) {
      A.expanded.has(l.id) ? A.expanded.delete(l.id) : A.expanded.add(l.id);
      A.timeline();
    } else
      A.edit(() => (d.eye ? (l.visible = !l.visible) : (l.locked = !l.locked)));
  };
  tl.oncontextmenu = (e) => {
    e.preventDefault();
    let d = e.target.closest(".keydot");
    if (d) {
      let ref = allKeys().find((a) => a.k.id === d.dataset.k);
      if (!A.keySel.has(ref.k.id))
        selectKey(ref.l, ref.p, ref.k, false, !d.dataset.p);
      A.timeline();
      interpMenu(e.clientX, e.clientY);
    } else {
      let r = e.target.closest(".track");
      if (r) A.select(r.dataset.l);
      A.popup(e.clientX, e.clientY, [
        ["重命名", () => A.act("rename")],
        ["复制图层", () => A.act("duplicate")],
        ["预合成…", () => A.act("precomp")],
        ["删除", () => A.act("delete")],
      ]);
    }
  };
  tl.ondragstart = (e) => {
    dragLayer = e.target.closest(".track")?.dataset.l;
    e.dataTransfer.setData("text/plain", dragLayer || "");
  };
  tl.ondragover = (e) => e.preventDefault();
  tl.ondrop = (e) => {
    e.preventDefault();
    let target = e.target.closest(".track")?.dataset.l;
    if (!target || !dragLayer || target === dragLayer) return;
    A.edit(() => {
      let a = A.c.layers,
        i = a.findIndex((l) => l.id === dragLayer),
        j = a.findIndex((l) => l.id === target);
      if (i >= 0 && j >= 0) a.splice(j, 0, a.splice(i, 1)[0]);
    });
    dragLayer = null;
  };
  tl.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        zoom(A.zoomTime + (e.deltaY < 0 ? 0.5 : -0.5));
      } else if (e.shiftKey && A.zoomTime > 1) {
        e.preventDefault();
        A.timeOffset = clamp(
          offset() + Math.sign(e.deltaY) * span() * 0.08,
          0,
          A.c.duration - span(),
        );
        A.timeline();
      }
    },
    { passive: false },
  );
  function graphVal(l, p, t) {
    if (curveType === "value") return A.v(l, p, t);
    let dt = 0.002,
      t0 = clamp(t - dt, 0, A.c.duration),
      t1 = clamp(t + dt, 0, A.c.duration);
    if (["x", "y", "z"].includes(p)) {
      let pos = (t) =>
        new T.Vector3(
          ...["ax", "ay", "az"].map((k) => A.v(l, k, t)),
        ).applyMatrix4(world(A.c, l, t));
      return pos(t1).distanceTo(pos(t0)) / (t1 - t0);
    }
    return (A.v(l, p, t1) - A.v(l, p, t0)) / (t1 - t0);
  }
  A.curve = (freeze = false) => {
    let l = A.l;
    if (!l) {
      gv.innerHTML = '<div class="empty">选择一个带属性的图层以编辑曲线</div>';
      return;
    }
    let p = A.prop,
      w = gv.clientWidth || 600,
      h = Math.max(50, gv.clientHeight - 31),
      left = 42,
      right = w - 16,
      top = 14,
      bottom = h - 19,
      vals = Array.from({ length: 181 }, (_, i) =>
        graphVal(l, p, (A.c.duration * i) / 180),
      );
    if (!freeze) {
      let min = Math.min(...vals),
        max = Math.max(...vals),
        pad = (max - min) * 0.16 || 10;
      curveRange = [min - pad, max + pad];
    }
    let [min, max] = curveRange,
      X = (t) => left + ((right - left) * t) / A.c.duration,
      Y = (v) => bottom - ((bottom - top) * (v - min)) / (max - min);
    let path = vals
        .map(
          (v, i) =>
            (i ? "L" : "M") +
            X((i * A.c.duration) / 180).toFixed(2) +
            " " +
            Y(v).toFixed(2),
        )
        .join(" "),
      grid = "";
    for (let i = 0; i <= 4; i++) {
      let y = top + ((bottom - top) * i) / 4;
      grid +=
        '<path d="M' +
        left +
        " " +
        y +
        "H" +
        right +
        '" stroke="#383c41"/><text x="4" y="' +
        (y + 3) +
        '">' +
        (max - ((max - min) * i) / 4).toFixed(1) +
        "</text>";
    }
    for (let i = 0; i <= 10; i++) {
      let x = left + ((right - left) * i) / 10;
      grid +=
        '<path d="M' +
        x +
        " " +
        top +
        "V" +
        bottom +
        '" stroke="#2d3034"/><text x="' +
        (x - 3) +
        '" y="' +
        (h - 4) +
        '">' +
        ((A.c.duration * i) / 10).toFixed(1) +
        "</text>";
    }
    let ks = l.keys[p] || [],
      points = ks
        .map((k, i) => {
          let x = X(k.t),
            y = Y(graphVal(l, p, k.t)),
            out = "",
            b = ks[i + 1];
          if (
            curveType === "value" &&
            b &&
            (A.keySel.has(k.id) || A.keySel.has(b.id))
          ) {
            for (let side of ["a", "b"]) {
              let isA = side === "a",
                hx = X(k.t + (b.t - k.t) * (isA ? k.h1 : b.h2)),
                hy = Y(k.v + (b.v - k.v) * (isA ? k.v1 : b.v2));
              out +=
                '<line x1="' +
                (isA ? x : X(b.t)) +
                '" y1="' +
                (isA ? y : Y(b.v)) +
                '" x2="' +
                hx +
                '" y2="' +
                hy +
                '" stroke="#d2ae90"/><circle cx="' +
                hx +
                '" cy="' +
                hy +
                '" r="4" fill="#dac2a9" data-h="' +
                k.id +
                '" data-side="' +
                side +
                '"/>';
            }
          }
          if (
            curveType === "speed" &&
            b &&
            (A.keySel.has(k.id) || A.keySel.has(b.id))
          ) {
            for (let side of ["a", "b"]) {
              let tt = k.t + (b.t - k.t) * (side === "a" ? 0.12 : 0.88),
                hx = X(tt),
                hy = Y(graphVal(l, p, tt));
              out +=
                '<circle cx="' +
                hx +
                '" cy="' +
                hy +
                '" r="4" fill="#cab69e" data-sh="' +
                k.id +
                '" data-side="' +
                side +
                '"/>';
            }
          }
          return (
            out +
            '<rect x="' +
            (x - 3.5) +
            '" y="' +
            (y - 3.5) +
            '" width="7" height="7" transform="rotate(45 ' +
            x +
            " " +
            y +
            ')" fill="' +
            (A.keySel.has(k.id) ? "#fff0da" : "#f3985f") +
            '" data-gk="' +
            k.id +
            '"/>'
          );
        })
        .join("");
    gv.innerHTML =
      '<div class="viewbar"><select id="curveProp">' +
      Object.keys(l.props)
        .filter((k) => names[k] || l.keys[k] || l.expr[k])
        .map(
          (k) =>
            '<option value="' +
            k +
            '" ' +
            (k === p ? "selected" : "") +
            ">" +
            esc(names[k] || k) +
            "</option>",
        )
        .join("") +
      '</select><button data-mode="value" class="' +
      (curveType === "value" ? "on" : "") +
      '">值曲线</button><button data-mode="speed" class="' +
      (curveType === "speed" ? "on" : "") +
      '">速度曲线</button><span class="push">' +
      esc(l.name) +
      '</span><button data-gadd>＋ 关键帧</button></div><svg id="curveSvg" viewBox="0 0 ' +
      w +
      " " +
      h +
      '" style="font:9px Consolas,monospace;fill:#90959b">' +
      grid +
      '<path d="' +
      path +
      " L" +
      right +
      " " +
      bottom +
      "H" +
      left +
      'Z" fill="#dc895111"/><path d="' +
      path +
      '" fill="none" stroke="#f39b60" stroke-width="2"/>' +
      points +
      '<line id="curveTime" x1="' +
      X(A.t) +
      '" x2="' +
      X(A.t) +
      '" y1="0" y2="' +
      bottom +
      '" stroke="#fba16d" stroke-dasharray="3 3"/></svg>';
    gv.querySelector("#curveProp").onchange = (e) => {
      A.prop = e.target.value;
      A.curve();
    };
  };
  gv.onclick = (e) => {
    let b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.mode) {
      curveType = b.dataset.mode;
      A.curve();
    }
    if (b.hasAttribute("data-gadd") && A.l)
      A.edit(() => {
        let l = A.l,
          p = A.prop,
          a = (l.keys[p] ??= []),
          v = A.v(l, p);
        l.keys[p] = a
          .filter((k) => Math.abs(k.t - A.t) > 0.001)
          .concat(key(A.t, v))
          .sort((a, b) => a.t - b.t);
      });
  };
  gv.onpointerdown = (e) => {
    let svg = e.target.closest("svg");
    if (!svg || !A.l) return;
    let r = svg.getBoundingClientRect(),
      w = r.width - 58,
      h = r.height - 33,
      X = (x) => clamp((x - r.left - 42) / w) * A.c.duration,
      Y = (y) =>
        curveRange[0] +
        ((r.bottom - 19 - y) / h) * (curveRange[1] - curveRange[0]),
      id = e.target.dataset.gk || e.target.dataset.h || e.target.dataset.sh,
      ks = A.l.keys[A.prop] || [],
      k = ks.find((k) => k.id === id);
    if (!k) {
      A.scrub(snap(X(e.clientX)));
      trackDrag(e, (ev) => A.scrub(snap(X(ev.clientX))));
      return;
    }
    if (A.l.locked) return;
    let speedHandle = e.target.dataset.sh,
      handle = e.target.dataset.h,
      side = e.target.dataset.side,
      next = ks[ks.indexOf(k) + 1];
    A.begin();
    if (!e.shiftKey) A.keySel.clear();
    A.keySel.add(k.id);
    A.curve(true);
    trackDrag(
      e,
      (ev) => {
        if (speedHandle && next) {
          let duration = next.t - k.t,
            delta = next.v - k.v;
          if (["x", "y", "z"].includes(A.prop)) {
            let sum = 0,
              last = null;
            for (let i = 0; i <= 28; i++) {
              let t = k.t + (duration * i) / 28,
                pt = new T.Vector3(
                  ...["ax", "ay", "az"].map((p) => A.v(A.l, p, t)),
                ).applyMatrix4(world(A.c, A.l, t));
              if (last) sum += pt.distanceTo(last);
              last = pt;
            }
            delta = sum;
          }
          let slope = (Y(ev.clientY) * duration) / (delta || 1);
          if (side === "a") {
            k.out = "bezier";
            k.v1 = slope * k.h1;
          } else {
            next.in = "bezier";
            next.v2 = 1 - slope * (1 - next.h2);
          }
        } else if (handle && next) {
          let u = clamp((X(ev.clientX) - k.t) / (next.t - k.t || 1)),
            v = (Y(ev.clientY) - k.v) / (next.v - k.v || 1);
          if (side === "a") {
            k.h1 = u;
            k.v1 = v;
            k.out = "bezier";
          } else {
            next.h2 = u;
            next.v2 = v;
            next.in = "bezier";
          }
        } else {
          k.t = snap(X(ev.clientX));
          if (curveType === "value") k.v = Y(ev.clientY);
          ks.sort((a, b) => a.t - b.t);
        }
        A.preview.invalidate();
        A.draw();
        A.curve(true);
      },
      () => A.refresh(true),
    );
  };
  nodeEditor(A);
}
