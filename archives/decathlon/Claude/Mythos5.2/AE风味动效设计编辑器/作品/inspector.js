import { colorAt } from "./model.js";
import { outlines } from "./geometry.js";
import {
  types,
  colors,
  clamp,
  val,
  key,
  keyed,
  errors,
  id,
  copy,
} from "./model.js";
const names = {
  x: "位置 X",
  y: "位置 Y",
  z: "位置 Z",
  ax: "锚点 X",
  ay: "锚点 Y",
  az: "锚点 Z",
  sx: "缩放 X",
  sy: "缩放 Y",
  sz: "缩放 Z",
  rx: "旋转 X",
  ry: "旋转 Y",
  rz: "旋转 Z",
  opacity: "不透明度",
  depth: "挤出深度",
  bevel: "倒角半径",
  heat: "热辐射",
  metal: "金属度",
  rough: "粗糙度",
  width: "宽度",
  height: "高度",
  size: "字号",
  tracking: "字距",
  leading: "行距倍率",
  trim: "路径进度",
  stroke: "描边宽度",
  count: "重复数量",
  offset: "副本间距",
  bend: "弯曲量",
  twist: "扭转角度",
  radius: "场半径",
  strength: "场强",
  frequency: "频率",
  rate: "发射速率",
  speed: "初速度",
  life: "粒子寿命",
  gravity: "重力",
  drag: "空气阻力",
  seed: "随机种子",
  trail: "拖尾时长",
  emitX: "区域中心 X",
  emitY: "区域中心 Y",
  emitRadius: "采样半径",
  trailWidth: "拖尾宽度",
  particleSize: "粒子大小",
  bounce: "反弹系数",
  friction: "表面摩擦",
  forceX: "方向力 X",
  forceY: "方向力 Y",
  rangeStart: "范围起点",
  rangeEnd: "范围终点",
  rangeOffset: "选择器偏移",
  softness: "软边",
  charY: "字符位移",
  charR: "字符旋转",
  charS: "字符缩放",
  charO: "字符透明度",
  targetX: "目标 X",
  targetY: "目标 Y",
  targetZ: "目标 Z",
  fov: "视角",
  focus: "对焦距离",
  aperture: "光圈",
  power: "光照强度",
  volume: "音量",
  pitch: "基准音高",
  beat: "节拍间隔",
  remap: "源时间",
  blur: "模糊半径",
  glow: "发光强度",
  shadow: "阴影模糊",
  hue: "色相",
  saturation: "饱和度",
  brightness: "亮度",
};
export { names };
export function inspector(A) {
  let { $, esc, ic } = A,
    panel = $("#insBody"),
    opened = {},
    currentId = "",
    expression = "";
  const group = (k, title, body, open = true, extra = "") =>
    '<details class="group" data-group="' +
    k +
    '" ' +
    ((opened[k] ?? open) ? "open" : "") +
    "><summary>" +
    title +
    "<span>" +
    extra +
    "</span></summary>" +
    body +
    "</details>";
  const parts = (p, label, unit = "") => {
    let l = A.l;
    return (
      '<div class="prop"><button class="clockbtn ' +
      (l.keys[p] ? "on" : "") +
      '" data-clock="' +
      p +
      '" title="启用 / 移除关键帧">' +
      ic("clock") +
      '</button><label data-scrub="' +
      p +
      '" title="横向拖动调值">' +
      esc(label || names[p] || p) +
      '</label><span class="numfield"><input aria-label="' +
      esc(label || names[p] || p) +
      '" data-num="' +
      p +
      '" type="text" inputmode="decimal" value="' +
      format(A.v(l, p)) +
      '">' +
      (unit ? "<small>" + unit + "</small>" : "") +
      '</span><button class="exprbtn ' +
      (l.expr[p] ? "on" : "") +
      '" data-expr="' +
      p +
      '" title="编辑表达式">ƒx</button></div>' +
      (expression === p
        ? '<textarea class="exprArea" data-expression="' +
          p +
          '" placeholder="例如 value + sin(time * 2) * 10">' +
          esc(l.expr[p] || "") +
          '</textarea><div class="insnote">失焦或 Ctrl + Enter 应用表达式</div>'
        : "") +
      (errors.has(l.id + "." + p)
        ? '<div class="err">' + esc(errors.get(l.id + "." + p)) + "</div>"
        : "")
    );
  };
  const fields = (...keys) => keys.map((p) => parts(p)).join("");
  const prop = (label, html) =>
    '<div class="prop"><label>' + label + "</label>" + html + "</div>";
  const opts = (arr, v) =>
    arr
      .map((a) => {
        let [k, n] = Array.isArray(a) ? a : [a, a];
        return (
          '<option value="' +
          esc(k) +
          '" ' +
          (String(k) === String(v) ? "selected" : "") +
          ">" +
          esc(n) +
          "</option>"
        );
      })
      .join("");
  const sel = (label, p, arr) =>
    prop(
      label,
      '<select data-sel="' + p + '">' + opts(arr, A.l[p] ?? "") + "</select>",
    );
  const check = (label, p) =>
    prop(
      label,
      '<input class="check" type="checkbox" data-check="' +
        p +
        '" ' +
        (A.l[p] ? "checked" : "") +
        ">",
    );
  const color = (label, p) =>
    prop(
      label,
      '<span class="mono" style="font-size:9px;color:#aaa">' +
        esc(colorAt(A.c, A.l, p, A.t)).toUpperCase() +
        '</span><input style="width:35px" type="color" data-color="' +
        p +
        '" value="' +
        esc(colorAt(A.c, A.l, p, A.t)) +
        '"><button title="颜色通道与关键帧" class="exprbtn" data-channels="' +
        p +
        '">⋯</button>',
    ) +
    (opened["channels" + p]
      ? [..."RGB"].map((ch) => parts(p + ch, label + " " + ch)).join("")
      : "");
  const btn = (label, p) =>
    '<button class="proplink" data-cmd="' + p + '">' + label + "</button>";
  const choices = (filter = () => true) => [
    ["", "无"],
    ...A.c.layers
      .filter((l) => l !== A.l && filter(l))
      .map((l) => [l.id, l.name]),
  ];
  const sourceChoice = () =>
    choices((l) => ["solid", "shape", "text"].includes(l.type));
  function format(x) {
    return !Number.isFinite(x) ? "0" : String(+x.toFixed(2));
  }
  function xform() {
    let l = A.l;
    const vec = (title, ks) =>
      '<div class="vecrow"><label>' +
      title +
      "</label><div>" +
      ks
        .map(
          (p, i) =>
            '<span class="veccell"><button class="vclock ' +
            (l.keys[p] ? "on" : "") +
            '" data-clock="' +
            p +
            '" title="' +
            names[p] +
            ' · 动画">' +
            ["X", "Y", "Z"][i] +
            '</button><input data-num="' +
            p +
            '" aria-label="' +
            names[p] +
            '" title="' +
            names[p] +
            '" value="' +
            format(A.v(l, p)) +
            '"></span>',
        )
        .join("") +
      "</div></div>";
    return (
      group(
        "transform",
        "变换",
        vec("位置", ["x", "y", "z"]) +
          vec("旋转", ["rx", "ry", "rz"]) +
          vec("缩放", ["sx", "sy", "sz"]) +
          parts("opacity", null, "%") +
          sel("父级", "parent", choices()) +
          btn("锚点与表达式", "transformMore"),
        true,
        "TRANSFORM",
      ) +
      (opened.extra
        ? group(
            "extra",
            "独立变换通道",
            fields(
              "ax",
              "ay",
              "az",
              "x",
              "y",
              "z",
              "rx",
              "ry",
              "rz",
              "sx",
              "sy",
              "sz",
            ),
          )
        : "")
    );
  }
  function fxPanel(l) {
    let fxnames = {
      blur: "高斯模糊",
      glow: "发光",
      shadow: "投影",
      hsl: "色相 / 饱和度 / 亮度",
    };
    return (
      group(
        "blend",
        "合成方式",
        sel("混合模式", "blend", [
          ["normal", "正常"],
          ["add", "相加"],
          ["screen", "滤色"],
          ["multiply", "正片叠底"],
          ["overlay", "叠加"],
        ]) +
          sel("轨道遮罩", "matte", choices()) +
          sel("遮罩通道", "matteMode", [
            ["alpha", "Alpha"],
            ["invAlpha", "反转 Alpha"],
            ["luma", "亮度"],
            ["invLuma", "反转亮度"],
          ]) +
          check("图层运动模糊", "motion"),
      ) +
      group(
        "fx",
        "效果堆栈",
        l.fx
          .map(
            (f, i) =>
              '<div class="stackrow"><b>' +
              fxnames[f] +
              "</b>" +
              btn("↑", "fxup:" + i) +
              btn("×", "fxdel:" + i) +
              "</div>" +
              (f === "hsl"
                ? fields("hue", "saturation", "brightness")
                : fields(f)),
          )
          .join("") + btn("＋ 添加效果", "fxadd"),
      ) +
      group(
        "masks",
        "蒙版",
        l.masks
          .map(
            (m, i) =>
              '<div class="stackrow"><b>蒙版 ' +
              (i + 1) +
              "</b>" +
              btn(m.invert ? "已反转" : "反转", "minv:" + i) +
              btn("×", "mdel:" + i) +
              "</div>" +
              parts(m.id + "x", "中心 X") +
              parts(m.id + "y", "中心 Y") +
              (m.type === "path"
                ? btn("编辑路径", "mpath:" + i) + btn("记录路径帧", "mkey:" + i)
                : parts(m.id + "w", "宽度") + parts(m.id + "h", "高度")) +
              parts(m.id + "f", "羽化"),
          )
          .join("") + btn("＋ 添加蒙版", "maskadd"),
      )
    );
  }
  function body(l) {
    let h = "",
      v = l.type;
    if (["solid", "shape", "text"].includes(v)) {
      if (v === "solid")
        h += group(
          "geometry",
          "实体几何",
          sel("几何类型", "primitive", [
            ["", "轮廓挤出"],
            ["anvil", "锻造模台"],
            ["hammer", "冲压锤头"],
            ["floor", "地坪平面"],
          ]) +
            (l.primitive
              ? fields("width", "height") +
                (l.primitive === "floor" ? "" : fields("depth"))
              : sel("生成源", "source", sourceChoice()) +
                (l.source ? "" : fields("width", "height")) +
                fields("depth", "bevel", "trim") +
                btn("编辑节点图", "nodes") +
                (l.source ? btn("定位源对象", "goSource") : "")),
          true,
          "GEOMETRY",
        );
      if (v === "text")
        h +=
          group(
            "type",
            "文字内容",
            '<div class="prop"><textarea data-text="text" rows="2">' +
              esc(l.text) +
              "</textarea></div>" +
              check("三维平面", "threeD") +
              sel("字体", "font", ["刻铸体", "黑体", "宋体"]) +
              '<div class="insnote">刻铸体内置「火」字。黑体使用随工程提供的思源黑体，支持简体中文与拉丁字母。</div>' +
              fields("size", "leading", "tracking") +
              sel("段落对齐", "align", [
                ["left", "左对齐"],
                ["center", "居中"],
                ["right", "右对齐"],
              ]) +
              btn("创建挤出实体", "extrude") +
              btn("文字转路径", "toPath"),
          ) +
          group(
            "animator",
            "文字动画器",
            sel("选择单位", "unit", [
              ["char", "字符"],
              ["word", "词"],
              ["line", "行"],
            ]) +
              fields(
                "rangeStart",
                "rangeEnd",
                "rangeOffset",
                "softness",
                "charY",
                "charR",
                "charS",
                "charO",
              ),
            false,
          );
      if (v === "shape")
        h += group(
          "shape",
          "矢量轮廓",
          check("三维平面", "threeD") +
            sel("形状", "shape", [
              ["rect", "矩形"],
              ["ellipse", "椭圆"],
              ["path", "贝塞尔路径"],
            ]) +
            fields("width", "height", "stroke") +
            color("描边色", "strokeColor") +
            (l.shape === "path"
              ? check("闭合路径", "closed") +
                btn("添加轮廓", "path") +
                btn("记录形状关键帧", "morph")
              : "") +
            btn("创建挤出实体", "extrude"),
        );
      h += group(
        "material",
        "表面材质",
        color("基础色", "fill") +
          fields("metal", "rough", "heat") +
          check("投射阴影", "cast") +
          check("接收阴影", "receive"),
        true,
        "MATERIAL",
      );
      h += group(
        "deform",
        "场与变形",
        sel(
          "空间场",
          "field",
          choices((a) => a.type === "field"),
        ) +
          btn("叠加空间场", "mixField") +
          fields("bend", "twist") +
          btn("＋ 放置图钉", "pin") +
          l.pins
            .map(
              (p, i) =>
                '<div class="insnote">图钉 ' +
                (i + 1) +
                "</div>" +
                parts(p.id + "x", "位移 X") +
                parts(p.id + "y", "位移 Y") +
                parts(p.id + "r", "旋转角度") +
                parts(p.id + "s", "缩放 %"),
            )
            .join(""),
        false,
      );
      h += group(
        "ops",
        "形状操作",
        l.ops
          .map(
            (a, i) =>
              '<div class="stackrow">' +
              {
                trim: "修剪路径",
                repeat: "重复器",
                union: "并集",
                difference: "差集",
                intersection: "交集",
              }[a.kind] +
              btn("↑", "opup:" + i) +
              btn("×", "opdel:" + i) +
              "</div>" +
              (a.kind === "trim"
                ? fields("trim")
                : a.kind === "repeat"
                  ? fields("count", "offset")
                  : ""),
          )
          .join("") + btn("＋ 添加操作", "opadd"),
        false,
      );
    }
    if (v === "particles")
      h +=
        group(
          "emitter",
          "粒子发射",
          sel("发射类型", "emitter", [
            ["surface", "几何表面"],
            ["curve", "几何边线"],
            ["point", "点"],
          ]) +
            sel("发射源", "source", sourceChoice()) +
            color("粒子颜色", "fill") +
            color("拖尾颜色", "trailColor") +
            color("碰撞颜色", "hitColor") +
            fields(
              "rate",
              "speed",
              "life",
              "seed",
              "particleSize",
              "trail",
              "trailWidth",
            ) +
            check("限制发射区域", "region") +
            (l.region ? fields("emitX", "emitY", "emitRadius") : "") +
            (l.emitters || [])
              .map(
                (em, i) =>
                  '<div class="stackrow"><b>附加发射器 ' +
                  (i + 1) +
                  "</b>" +
                  btn("×", "edel:" + i) +
                  '</div><div class="insnote">' +
                  esc(
                    A.c.layers.find((a) => a.id === em.source)?.name ||
                      "点发射",
                  ) +
                  "</div>" +
                  parts(em.id + "rate", "发射速率") +
                  parts(em.id + "speed", "初速度"),
              )
              .join("") +
            btn("＋ 添加发射器", "emitterAdd"),
        ) +
        group(
          "force",
          "力与碰撞",
          sel(
            "空间场",
            "field",
            choices((a) => a.type === "field"),
          ) +
            btn("叠加空间场", "mixField") +
            sel("碰撞物", "collider", sourceChoice()) +
            fields(
              "gravity",
              "drag",
              "forceX",
              "forceY",
              "bounce",
              "friction",
            ) +
            check("碰撞次级发射", "secondary") +
            check("碰撞缩短寿命", "hitLife"),
        );
    if (v === "camera")
      h += group(
        "lens",
        "摄像机镜头",
        fields("targetX", "targetY", "targetZ", "fov", "focus", "aperture"),
      );
    if (v === "field")
      h += group(
        "field",
        "空间场",
        sel("场类型", "fieldType", [
          ["radial", "距离衰减"],
          ["vortex", "旋涡"],
          ["noise", "噪声"],
        ]) + fields("radius", "strength"),
      );
    if (v === "light")
      h += group(
        "light",
        "灯光",
        sel("类型", "lightType", [
          ["point", "点光源"],
          ["sun", "平行光"],
        ]) +
          color("光色", "fill") +
          fields("power"),
      );
    if (v === "audio")
      h += group(
        "tone",
        "内置合成器",
        sel("音色", "tone", [
          ["forge", "炉膛与钢鸣"],
          ["sine", "正弦钟音"],
          ["saw", "锯齿低音"],
        ]) +
          fields("volume", "pitch", "beat") +
          btn("在当前时间添加重音", "hit"),
      );
    if (v === "comp")
      h += group(
        "composition",
        "时间重映射",
        sel(
          "源合成",
          "ref",
          A.p.comps.filter((c) => c !== A.c).map((c) => [c.id, c.name]),
        ) +
          check("启用重映射", "remapping") +
          check("连续栅格化", "collapse") +
          fields("remap") +
          btn("打开源合成", "goComp"),
      );
    if (v === "adjust") h += fxPanel(l);
    return (
      h +
      group(
        "timing",
        "图层时间",
        prop(
          "入点（秒）",
          '<input type="text" data-fixed="start" value="' + l.start + '">',
        ) +
          prop(
            "出点（秒）",
            '<input type="text" data-fixed="end" value="' + l.end + '">',
          ) +
          check("运动模糊", "motion"),
        false,
      )
    );
  }
  A.inspector = () => {
    let l = A.l;
    if (currentId !== l?.id) {
      expression = "";
      currentId = l?.id;
    }
    if (!l) {
      panel.innerHTML =
        '<div class="empty">' +
        ic("sliders") +
        "<p>选择图层以编辑属性</p>" +
        btn("合成设置", "compSettings") +
        "</div>";
      return;
    }
    let top =
      '<div class="selTitle"><span class="bigico" style="color:' +
      l.color +
      '">' +
      ic(l.type) +
      "</span><div><b>" +
      esc(l.name) +
      "</b><small>" +
      types[l.type] +
      "图层" +
      (l.locked ? " · 已锁定" : "") +
      '</small></div><span class="tag">' +
      (A.selected.length > 1
        ? "×" + A.selected.length
        : l.type === "solid"
          ? "3D"
          : String(A.c.layers.indexOf(l) + 1).padStart(2, "0")) +
      "</span></div>";
    panel.innerHTML = top + (A.ins === "fx" ? fxPanel(l) : xform() + body(l));
    for (let d of panel.querySelectorAll("details"))
      d.ontoggle = () => (opened[d.dataset.group] = d.open);
    for (let inp of panel.querySelectorAll("input,textarea,select"))
      inp.disabled = l.locked;
  };
  A.insUpdate = () => {
    let l = A.l;
    if (!l) return;
    for (let inp of panel.querySelectorAll("[data-num]"))
      if (document.activeElement !== inp)
        inp.value = format(A.v(l, inp.dataset.num));
  };
  panel.onchange = (e) => {
    let l = A.l,
      d = e.target.dataset,
      el = e.target;
    if (!l || l.locked) return;
    if (d.num) {
      let n = Number(el.value);
      if (isFinite(n)) A.edit(() => A.propChange(l, d.num, n));
      return;
    }
    if (d.expression) {
      A.edit(() => {
        l.expr[d.expression] = el.value.trim();
        A.prop = d.expression;
      });
      return;
    }
    A.edit(() => {
      if (d.sel === "parent") A.reparent(l, el.value);
      else if (d.sel) {
        l[d.sel] = el.value;
        if (d.sel === "matte" && el.value) {
          let matte = A.c.layers.find((a) => a.id === el.value);
          if (matte) matte.visible = false;
        }
        if (d.sel === "source") {
          let n = l.nodes.find((n) => n.kind === "source");
          if (n) n.source = el.value;
        }
        if (d.sel === "shape" && el.value === "path" && !l.paths) {
          l.paths = [];
          A.changeTool("pen");
        }
      }
      if (d.check) {
        l[d.check] = el.checked;
        if (d.check === "remapping" && el.checked && !l.keys.remap) {
          let sub = A.p.comps.find((a) => a.id === l.ref),
            duration = sub?.duration || A.c.duration;
          l.keys.remap = [
            key(l.start, 0, "linear"),
            key(l.end, Math.min(duration, l.end - l.start), "linear"),
          ];
        }
      }
      if (d.text) l[d.text] = el.value;
      if (d.color) {
        l[d.color] = el.value;
        [..."RGB"].forEach((ch, i) =>
          keyed(
            l,
            d.color + ch,
            A.t,
            parseInt(el.value.slice(1 + i * 2, 3 + i * 2), 16),
          ),
        );
      }
      if (d.fixed) l[d.fixed] = clamp(+el.value || 0, 0, A.c.duration);
    });
  };
  panel.onkeydown = (e) => {
    if (e.key === "Enter" && e.target.dataset.num) e.target.blur();
    if (e.ctrlKey && e.key === "Enter" && e.target.tagName === "TEXTAREA")
      e.target.blur();
  };
  panel.oncontextmenu = (e) => {
    let p = e.target.closest("[data-num],[data-clock],[data-scrub]");
    if (p) {
      e.preventDefault();
      let k = p.dataset.num || p.dataset.clock || p.dataset.scrub;
      A.popup(e.clientX, e.clientY, [
        ["编辑表达式", () => showExpr(k)],
        [
          "查看值曲线",
          () => {
            A.prop = k;
            A.chooseTab("curve");
          },
        ],
        [
          "添加关键帧",
          () =>
            A.edit(() => {
              let l = A.l;
              if (!l.keys[k]) l.keys[k] = [];
              keyed(l, k, A.t, A.v(l, k));
            }),
        ],
      ]);
    }
  };
  function showExpr(k) {
    let l = A.l;
    A.dialog(
      (names[k] || k) + " · 表达式",
      '<textarea name="expr" placeholder="value + wiggle(2, 8)">' +
        esc(l.expr[k] || "") +
        '</textarea><p class="insnote">支持 time、value、wiggle、loopOut、linear、ease 与 valueAtTime。引用示例：thisComp.layer("控制器").transform.rotation</p>',
      (d) =>
        A.edit(() => {
          l.expr[k] = d.expr.trim();
          A.prop = k;
        }),
    );
  }
  panel.onclick = (e) => {
    let b = e.target.closest("button");
    if (!b) return;
    let d = b.dataset,
      l = A.l,
      r = b.getBoundingClientRect();
    if (d.cmd === "compSettings") {
      A.act("compSettings");
      return;
    }
    if (!l || l.locked) return;
    if (d.channels) {
      let n = "channels" + d.channels;
      opened[n] = !opened[n];
      A.inspector();
      return;
    }
    if (d.clock) {
      let k = d.clock;
      A.edit(() => {
        let v = A.v(l, k);
        if (l.keys[k]) {
          delete l.keys[k];
          l.props[k] = v;
        } else l.keys[k] = [key(A.t, v)];
        A.prop = k;
      });
      return;
    }
    if (d.expr) {
      showExpr(d.expr);
      return;
    }
    let [cmd, arg] = (d.cmd || "").split(":"),
      i = +arg,
      menu = (a) => A.popup(r.left, r.bottom, a),
      swap = (a) => {
        if (i > 0) [a[i], a[i - 1]] = [a[i - 1], a[i]];
      };
    let handlers = {
      transformMore: () => {
        opened.extra = !opened.extra;
        A.inspector();
      },
      nodes: () => A.chooseTab("nodes"),
      goSource: () => A.select(l.source),
      extrude: () => A.add("solid"),
      goComp: () => {
        A.p.active = l.ref;
        A.selected = [];
        A.t = 0;
        A.refresh(true);
      },
      toPath: () =>
        A.edit(() => {
          let poly = outlines(A.c, l, A.t);
          l.paths = poly.flatMap((p) =>
            p.map((r) => r.slice(0, -1).map((q) => [...q, 0, 0, 0, 0])),
          );
          l.type = "shape";
          l.shape = "path";
          l.closed = true;
          l.nodes = [];
          l.source = "";
          l.ops = [];
          l.color = colors.shape;
          A.guide = true;
        }),
      pin: () => {
        A.changeTool("pin");
        A.notify("在画布上点击几何以放置图钉");
      },
      path: () => {
        A.startPath?.(l);
        A.changeTool("pen");
      },
      morph: () =>
        A.edit(() => {
          let a = l.pathKeys || (l.pathKeys = []),
            k = a.find((k) => Math.abs(k.t - A.t) < 0.001);
          if (k) k.paths = copy(l.paths);
          else a.push({ t: A.t, paths: copy(l.paths) });
          a.sort((a, b) => a.t - b.t);
        }),
      edel: () => A.edit(() => l.emitters.splice(i, 1)),
      emitterAdd: () =>
        menu(
          sourceChoice().map(([source, name]) => [
            source ? name : "点发射器",
            () =>
              A.edit(() => {
                let em = {
                  id: id(),
                  source,
                  type: source ? "surface" : "point",
                  seed: 1 + (l.emitters?.length || 0) * 137,
                };
                (l.emitters ??= []).push(em);
                l.props[em.id + "rate"] = 20;
                l.props[em.id + "speed"] = 140;
              }),
          ]),
        ),
      mixField: () =>
        menu(
          choices((a) => a.type === "field")
            .slice(1)
            .map(([id, name]) => [
              name,
              () =>
                A.edit(() => {
                  l.fields ??= [];
                  l.fields.includes(id)
                    ? (l.fields = l.fields.filter((x) => x !== id))
                    : l.fields.push(id);
                }),
            ]),
        ),
      hit: () =>
        A.edit(() => {
          (l.events ??= []).push(A.t);
        }),
      fxadd: () =>
        menu(
          [
            ["blur", "高斯模糊", 5],
            ["glow", "发光", 18],
            ["shadow", "投影", 8],
            ["hsl", "色相 / 饱和度 / 亮度", 0],
          ].map(([k, n, v]) => [
            n,
            () =>
              A.edit(() => {
                if (!l.fx.includes(k)) l.fx.push(k);
                if (v) keyed(l, k, A.t, v);
              }),
          ]),
        ),
      fxup: () => A.edit(() => swap(l.fx)),
      fxdel: () => A.edit(() => l.fx.splice(i, 1)),
      minv: () => A.edit(() => (l.masks[i].invert = !l.masks[i].invert)),
      mdel: () => A.edit(() => l.masks.splice(i, 1)),
      mpath: () => A.editMask?.(l.masks[i]),
      mkey: () =>
        A.edit(() => {
          let m = l.masks[i],
            ks = (m.pathKeys ??= []),
            k = ks.find((k) => Math.abs(k.t - A.t) < 0.001);
          if (k) k.paths = [copy(m.points)];
          else ks.push({ t: A.t, paths: [copy(m.points)] });
          ks.sort((a, b) => a.t - b.t);
        }),
      maskadd: () =>
        menu(
          [
            ["rect", "矩形"],
            ["ellipse", "椭圆"],
            ["path", "自由路径"],
          ].map(([type, n]) => [
            n,
            () =>
              A.edit(() => {
                let m = {
                  id: id(),
                  type,
                  invert: false,
                  points: [
                    [-80, -60],
                    [80, -60],
                    [80, 60],
                    [-80, 60],
                  ],
                };
                l.masks.push(m);
                Object.assign(l.props, {
                  [m.id + "w"]: 160,
                  [m.id + "h"]: 120,
                  [m.id + "x"]: 0,
                  [m.id + "y"]: 0,
                  [m.id + "f"]: 0,
                });
                if (type === "path") A.editMask?.(m);
              }),
          ]),
        ),
      opup: () => A.edit(() => swap(l.ops)),
      opdel: () => A.edit(() => l.ops.splice(i, 1)),
      opadd: () =>
        menu(
          [
            ["trim", "修剪路径"],
            ["repeat", "重复器"],
            ["union", "布尔并集"],
            ["difference", "布尔差集"],
            ["intersection", "布尔交集"],
          ].map(([kind, n]) => [
            n,
            () => {
              if (["trim", "repeat"].includes(kind))
                A.edit(() => l.ops.push({ kind }));
              else
                menu(
                  sourceChoice()
                    .slice(1)
                    .map(([source, n]) => [
                      n,
                      () =>
                        A.edit(() => {
                          l.ops.push({ kind, source });
                          let operand = A.c.layers.find((a) => a.id === source);
                          if (operand) operand.visible = false;
                        }),
                    ]),
                );
            },
          ]),
        ),
    };
    handlers[cmd]?.();
  };
  panel.addEventListener("pointerdown", (e) => {
    let el = e.target.closest("[data-scrub]");
    if (!el || !A.l || A.l.locked) return;
    let k = el.dataset.scrub,
      x = e.clientX,
      v = A.v(A.l, k);
    A.begin();
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => {
      A.propChange(A.l, k, v + (ev.clientX - x) * (ev.shiftKey ? 0.1 : 1));
      A.preview.invalidate();
      A.draw();
    };
    el.onpointerup = () => {
      el.onpointermove = el.onpointerup = null;
      A.refresh(true);
    };
  });
}
