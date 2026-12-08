import { addNode, id, copy, keyed } from "./model.js";
export const nodeDefs = {
  source: ["源几何", "geo", []],
  rect: ["矩形", "geo", []],
  ellipse: ["椭圆", "geo", []],
  transform: ["变换几何", "geo", ["geo", "amount", "vec"]],
  repeat: ["沿线分布", "geo", ["geo", "amount"]],
  deform: ["场变形", "geo", ["geo", "field"]],
  extrude: ["挤出实体", "geo", ["geo", "amount"]],
  union: ["布尔并集", "geo", ["geo", "b"]],
  difference: ["布尔差集", "geo", ["geo", "b"]],
  intersection: ["布尔交集", "geo", ["geo", "b"]],
  scalar: ["标量", "scalar", []],
  vector: ["向量", "vector", []],
  color: ["材质色", "color", []],
  field: ["空间场", "field", []],
  output: ["几何输出", "geo", ["geo", "color"]],
  group: ["节点组", "geo", ["geo"]],
};
const kinds = {
    geo: "几何",
    amount: "标量",
    vec: "向量",
    color: "颜色",
    field: "场",
    b: "几何 B",
    scalar: "标量",
    vector: "向量",
  },
  type = (k) => ({ amount: "scalar", vec: "vector", b: "geo" })[k] || k;
const palette = {
  geo: "#9bc4ad",
  scalar: "#d4b276",
  vector: "#87adc8",
  color: "#c58db2",
  field: "#ab97c8",
};
export function nodeEditor(A) {
  let { $, ic, esc } = A,
    view = $("#nodeView"),
    sel = new Set(),
    wire = null,
    owner = null,
    inside = null,
    scroll = [0, 0];
  function graph() {
    return inside?.children || A.l?.nodes || [];
  }
  function title(n) {
    return n.name || nodeDefs[n.kind]?.[0] || n.kind;
  }
  function inputs(n) {
    return n.kind === "group"
      ? (n.exposed || []).map((a) => a.key)
      : nodeDefs[n.kind][2];
  }
  function portType(n, k) {
    return n.kind === "group"
      ? (n.exposed || []).find((a) => a.key === k)?.type || "geo"
      : type(k);
  }
  function diagrams() {
    let map = view.querySelector(".nodeMap");
    if (!map) return;
    let el = map.querySelector("svg"),
      r = map.getBoundingClientRect();
    let lines = "";
    for (let n of graph())
      for (let [k, from] of Object.entries(n.inputs)) {
        let src = map.querySelector('[data-out="' + from + '"]'),
          dest = map.querySelector('[data-in="' + n.id + ":" + k + '"]');
        if (!src || !dest) continue;
        let a = src.getBoundingClientRect(),
          b = dest.getBoundingClientRect(),
          x = a.right - r.left,
          y = a.top + a.height / 2 - r.top,
          xx = b.left - r.left,
          yy = b.top + b.height / 2 - r.top;
        lines +=
          '<path d="M' +
          x +
          " " +
          y +
          " C" +
          (x + 58) +
          " " +
          y +
          " " +
          (xx - 58) +
          " " +
          yy +
          " " +
          xx +
          " " +
          yy +
          '" fill="none" stroke="' +
          palette[portType(n, k)] +
          '" stroke-width="1.6"/>';
      }
    el.innerHTML = lines;
  }
  A.nodes = () => {
    if (owner !== A.l?.id) {
      sel.clear();
      wire = null;
      inside = null;
      owner = A.l?.id;
      scroll = [0, 0];
    }
    let l = A.l;
    if (!l || !["solid", "shape", "text"].includes(l.type)) {
      view.innerHTML =
        '<div class="empty">' +
        ic("nodes") +
        "<p>选择文字、形状或三维几何以编辑节点</p></div>";
      return;
    }
    let g = graph(),
      w = Math.max(600, ...g.map((n) => n.x + 170)),
      h = Math.max(135, ...g.map((n) => n.y + 145));
    let cards = g
      .map((n) => {
        let def = nodeDefs[n.kind],
          out = def[1],
          inp = inputs(n),
          param = "";
        if (n.kind === "source" || n.kind === "field") {
          let layers = A.c.layers.filter(
            (a) =>
              a !== l &&
              (n.kind === "field"
                ? a.type === "field"
                : ["solid", "text", "shape"].includes(a.type)),
          );
          param =
            '<select data-nsource="' +
            n.id +
            '"><option value="">本层基础轮廓</option>' +
            layers
              .map(
                (a) =>
                  '<option value="' +
                  a.id +
                  '" ' +
                  (n.source === a.id ? "selected" : "") +
                  ">" +
                  esc(a.name) +
                  "</option>",
              )
              .join("") +
            "</select>";
        }
        if (n.kind === "scalar")
          param =
            '数值 <input data-nval="' +
            n.id +
            '" value="' +
            A.v(l, "node_" + n.id) +
            '">';
        if (["repeat", "transform"].includes(n.kind))
          param =
            '偏移 <input data-param="' +
            n.id +
            ':amount" value="' +
            (n.params.amount ?? A.v(l, "offset")) +
            '">';
        if (n.kind === "repeat")
          param +=
            ' 数量 <input data-param="' +
            n.id +
            ':count" value="' +
            (n.params.count ?? A.v(l, "count")) +
            '">';
        if (n.kind === "vector")
          param = ["x", "y", "z"]
            .map(
              (k) =>
                k +
                ' <input data-param="' +
                n.id +
                ":" +
                k +
                '" value="' +
                (n.params[k] || 0) +
                '">',
            )
            .join(" ");
        if (n.kind === "color")
          param =
            '<input type="color" data-param="' +
            n.id +
            ':color" value="' +
            (n.params.color || l.fill) +
            '">';
        if (n.kind === "extrude")
          param =
            '深度 <input data-nprop="depth" value="' +
            A.v(l, "depth").toFixed(1) +
            '">';
        if (n.kind === "deform")
          param =
            '弯曲 <input data-nprop="bend" value="' +
            A.v(l, "bend").toFixed(1) +
            '">';
        if (n.kind === "output") {
          let usage = A.c.layers.filter(
            (a) =>
              a.source === l.id ||
              a.collider === l.id ||
              (a.colliders || []).includes(l.id),
          );
          param =
            '<div class="nodeUses">' +
            (usage.length
              ? usage
                  .map(
                    (a) =>
                      '<button data-use="' +
                      a.id +
                      '">' +
                      esc(a.name) +
                      " · " +
                      (a.source === l.id ? "输入" : "碰撞") +
                      "</button>",
                  )
                  .join("")
              : "本层显示") +
            "</div>";
        }
        return (
          '<div class="node ' +
          (sel.has(n.id) ? "active" : "") +
          '" data-n="' +
          n.id +
          '" style="left:' +
          n.x +
          "px;top:" +
          n.y +
          'px"><h4 style="color:' +
          palette[out] +
          '">' +
          esc(title(n)) +
          '</h4><div class="ports"><div>' +
          inp
            .map(
              (k) =>
                '<button class="port" data-in="' +
                n.id +
                ":" +
                k +
                '" style="--pc:' +
                palette[portType(n, k)] +
                '">' +
                esc(kinds[k] || k) +
                "</button>",
            )
            .join("") +
          '</div><button class="port out ' +
          (wire === n.id ? "pending" : "") +
          '" data-out="' +
          n.id +
          '" style="--pc:' +
          palette[out] +
          '">' +
          kinds[out] +
          "</button></div>" +
          (param ? '<div class="nparam">' + param + "</div>" : "") +
          "</div>"
        );
      })
      .join("");
    view.innerHTML =
      '<div class="viewbar"><button data-na="add">' +
      ic("plus") +
      '添加节点</button><button data-na="copy">复制</button><button data-na="group">封装</button><button data-na="del">删除</button>' +
      (inside ? '<button data-na="back">返回父图</button>' : "") +
      '<span class="push">' +
      (wire
        ? "点击输入端口完成连线"
        : esc(inside ? title(inside) : l.name) + " · " + g.length + " 节点") +
      '</span></div><div class="nodeArea"><div class="nodeMap" style="width:' +
      w +
      "px;height:" +
      h +
      'px"><svg width="' +
      w +
      '" height="' +
      h +
      '"></svg>' +
      cards +
      (!g.length
        ? '<div class="empty"><button class="proplink" data-na="basic">创建基础节点图</button></div>'
        : "") +
      "</div></div>";
    let area = view.querySelector(".nodeArea");
    area.scrollLeft = scroll[0];
    area.scrollTop = scroll[1];
    area.onscroll = () => (scroll = [area.scrollLeft, area.scrollTop]);
    diagrams();
  };
  function add(kind) {
    let g = graph(),
      n = {
        id: id(),
        kind,
        x: 24 + (g.length % 4) * 169,
        y: 22 + Math.floor(g.length / 4) * 134,
        params: {},
        inputs: {},
      };
    if (kind === "source") n.source = A.l.source || "";
    if (kind === "scalar") A.l.props["node_" + n.id] = 10;
    g.push(n);
    sel = new Set([n.id]);
    return n;
  }
  function group() {
    let g = graph(),
      picked = g.filter((n) => sel.has(n.id));
    if (!picked.length) return;
    let outs = picked.filter(
      (n) =>
        g.some(
          (b) => !sel.has(b.id) && Object.values(b.inputs).includes(n.id),
        ) || n.kind === "output",
    );
    let end = outs[0] || picked.at(-1);
    if (outs.length > 1) {
      A.notify("请选择具有单一输出的节点集合");
      return;
    }
    A.edit(() => {
      let box = {
        id: id(),
        kind: "group",
        name: "节点组 " + (1 + g.filter((a) => a.kind === "group").length),
        x: picked[0].x,
        y: picked[0].y,
        children: copy(picked),
        outId: end.id,
        params: {},
        inputs: {},
        exposed: [],
      };
      for (let n of box.children)
        for (let [k, v] of Object.entries(n.inputs))
          if (!sel.has(v)) {
            let name = k + "_" + box.exposed.length;
            box.exposed.push({
              key: name,
              type: portType(n, k),
              node: n.id,
              port: k,
            });
            box.inputs[name] = v;
            delete n.inputs[k];
          }
      for (let b of g)
        for (let k of Object.keys(b.inputs))
          if (b.inputs[k] === end.id) b.inputs[k] = box.id;
      g.splice(0, g.length, ...g.filter((n) => !sel.has(n.id)), box);
      sel = new Set([box.id]);
    });
  }
  view.onclick = (e) => {
    let b = e.target.closest("button");
    if (!b || !A.l || A.l.locked) return;
    let g = graph(),
      d = b.dataset,
      r = b.getBoundingClientRect();
    if (d.use) {
      A.select(d.use);
      return;
    }
    if (d.na === "add")
      A.popup(
        r.left,
        r.bottom,
        Object.entries(nodeDefs)
          .filter(([k]) => k !== "group")
          .map(([k, def]) => [def[0], () => A.edit(() => add(k))]),
      );
    if (d.na === "basic")
      A.edit(() => {
        let a = add("source"),
          b = add("extrude"),
          c = add("output");
        b.inputs.geo = a.id;
        c.inputs.geo = b.id;
      });
    if (d.na === "back") {
      inside = null;
      sel.clear();
      A.nodes();
    }
    if (d.na === "copy")
      A.edit(() => {
        let map = new Map([...sel].map((k) => [k, id()])),
          dups = g
            .filter((n) => sel.has(n.id))
            .map((n) => {
              let b = copy(n);
              b.id = map.get(n.id);
              b.x += 25;
              b.y += 44;
              for (let p in b.inputs)
                if (map.has(b.inputs[p])) b.inputs[p] = map.get(b.inputs[p]);
              return b;
            });
        g.push(...dups);
        sel = new Set(map.values());
      });
    if (d.na === "group") group();
    if (d.na === "del")
      A.edit(() => {
        g.splice(0, g.length, ...g.filter((n) => !sel.has(n.id)));
        for (let n of g)
          for (let p in n.inputs) if (sel.has(n.inputs[p])) delete n.inputs[p];
        sel.clear();
      });
    if (d.out) {
      wire = wire === d.out ? null : d.out;
      A.nodes();
    }
    if (d.in) {
      let [nid, k] = d.in.split(":"),
        n = g.find((n) => n.id === nid),
        src = g.find((n) => n.id === wire);
      if (!src) {
        if (n.inputs[k]) A.edit(() => delete n.inputs[k]);
        return;
      }
      if (src === n || nodeDefs[src.kind][1] !== portType(n, k)) {
        A.notify("端口类型不匹配");
        return;
      }
      function reaches(a, seen = []) {
        return (
          a === n ||
          (a &&
            !seen.includes(a.id) &&
            Object.values(a.inputs).some((i) =>
              reaches(
                g.find((b) => b.id === i),
                [...seen, a.id],
              ),
            ))
        );
      }
      if (reaches(src)) {
        A.notify("连线会形成循环");
        return;
      }
      A.edit(() => {
        n.inputs[k] = src.id;
        wire = null;
      });
    }
  };
  view.onchange = (e) => {
    let d = e.target.dataset,
      l = A.l;
    if (!l || l.locked) return;
    let g = graph();
    A.edit(() => {
      if (d.nsource) {
        let n = g.find((n) => n.id === d.nsource);
        n.source = e.target.value;
        if (n.kind === "source") l.source = n.source;
      }
      if (d.nval) A.propChange(l, "node_" + d.nval, +e.target.value || 0);
      if (d.nprop) A.propChange(l, d.nprop, +e.target.value || 0);
      if (d.param) {
        let [i, k] = d.param.split(":"),
          n = g.find((n) => n.id === i);
        if (k === "color") n.params[k] = e.target.value;
        else {
          let p = "node_" + n.id + "_" + k;
          if (!(p in l.props)) l.props[p] = n.params[k] || 0;
          keyed(l, p, A.t, +e.target.value || 0);
          n.params[k] = +e.target.value || 0;
        }
      }
    });
  };
  view.onpointerdown = (e) => {
    let h = e.target.closest("h4");
    if (!h || e.button !== 0 || A.l?.locked) return;
    let card = h.parentElement,
      n = graph().find((n) => n.id === card.dataset.n);
    if (e.shiftKey) {
      sel.has(n.id) ? sel.delete(n.id) : sel.add(n.id);
    } else if (!sel.has(n.id)) sel = new Set([n.id]);
    for (let el of view.querySelectorAll(".node"))
      el.classList.toggle("active", sel.has(el.dataset.n));
    let x = e.clientX,
      y = e.clientY,
      g = graph()
        .filter((n) => sel.has(n.id))
        .map((n) => [n, n.x, n.y]);
    A.begin();
    h.setPointerCapture(e.pointerId);
    h.onpointermove = (ev) => {
      for (let [a, ox, oy] of g) {
        a.x = Math.max(0, ox + ev.clientX - x);
        a.y = Math.max(0, oy + ev.clientY - y);
        let el = view.querySelector('[data-n="' + a.id + '"]');
        el.style.left = a.x + "px";
        el.style.top = a.y + "px";
      }
      diagrams();
    };
    h.onpointerup = () => {
      h.onpointermove = h.onpointerup = null;
    };
  };
  view.ondblclick = (e) => {
    let n = graph().find((n) => n.id === e.target.closest(".node")?.dataset.n);
    if (n?.kind === "group") {
      inside = n;
      sel.clear();
      wire = null;
      A.nodes();
    }
  };
  view.oncontextmenu = (e) => {
    let el = e.target.closest("[data-param],[data-nval],[data-nprop]");
    if (el) {
      e.preventDefault();
      let d = el.dataset,
        [nid, k] = (d.param || "").split(":"),
        p = d.nprop || (d.nval ? "node_" + d.nval : "node_" + nid + "_" + k);
      if (k === "color") return;
      A.popup(e.clientX, e.clientY, [
        [
          "添加参数关键帧",
          () =>
            A.edit(() => {
              if (!(p in A.l.props)) A.l.props[p] = Number(el.value) || 0;
              let v = A.v(A.l, p);
              A.l.keys[p] ??= [];
              keyed(A.l, p, A.t, v);
              A.prop = p;
            }),
        ],
        [
          "查看参数曲线",
          () => {
            A.prop = p;
            A.chooseTab("curve");
          },
        ],
      ]);
      return;
    }
    let b = e.target.closest("[data-in]");
    if (!b) return;
    e.preventDefault();
    let [id, k] = b.dataset.in.split(":"),
      n = graph().find((n) => n.id === id);
    A.popup(e.clientX, e.clientY, [
      ["断开输入", () => A.edit(() => delete n.inputs[k])],
    ]);
  };
}
