import * as T from "./lib/three.module.min.js";
import { val, clamp } from "./model.js";
import { rect, shapes } from "./geometry.js";
export function random(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}
export const metal = (c, m = 0.85, r = 0.32) =>
  new T.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
function plateGeometry(w, h, th, b = 4, cut = 9) {
  let x = w / 2,
    y = h / 2,
    k = Math.min(cut, x / 2, y / 2);
  let s = new T.Shape(
    [
      [-x + k, -y],
      [x - k, -y],
      [x, -y + k],
      [x, y - k],
      [x - k, y],
      [-x + k, y],
      [-x, y - k],
      [-x, -y + k],
    ].map((p) => new T.Vector2(...p)),
  );
  return new T.ExtrudeGeometry(s, {
    depth: th,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 2,
    steps: 1,
  });
}
function add(g, geo, mat, x = 0, y = 0, z = 0) {
  let m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}
function box(g, w, h, d, mat, x = 0, y = 0, z = 0) {
  return add(g, new T.BoxGeometry(w, h, d), mat, x, y, z);
}
function ring(g, r1, r2, mat, x, y, z, segments = 40) {
  return add(g, new T.RingGeometry(r1, r2, segments), mat, x, y, z);
}
function bolt(g, x, y, z, r, materials) {
  let [dark, steel, edge] = materials;
  ring(g, r * 1.08, r * 1.45, dark, x, y, z);
  ring(g, r * 1.3, r * 1.47, edge, x, y, z + 0.1);
  let head = new T.CylinderGeometry(r, r, 2, 16);
  head.rotateX(Math.PI / 2);
  add(g, head, steel, x, y, z + 1);
  let inset = new T.CircleGeometry(r * 0.5, 6);
  inset.rotateZ(0.32);
  add(g, inset, dark, x, y, z + 2.05);
}
function badge(g, str, x, y, z, w, h, face = false) {
  let canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  let a = canvas.getContext("2d");
  a.fillStyle = "#adb1ab";
  a.font = "bold 50px Consolas, monospace";
  a.textBaseline = "middle";
  a.textAlign = "center";
  a.fillText(str, 256, 48);
  let tex = new T.CanvasTexture(canvas),
    mat = new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
  let m = add(g, new T.PlaneGeometry(w, h), mat, x, y, z);
  m.castShadow = false;
  if (face) m.rotation.x = Math.PI / 2;
}
export function machine(l, v) {
  let g = new T.Group(),
    w = v("width"),
    h = v("height"),
    d = v("depth"),
    col = l.fill,
    top = surface(l),
    dark = metal("#23272a", 0.8, 0.43),
    steel = metal("#707578", 0.88, 0.26),
    edge = metal("#686b69", 0.87, 0.33),
    slot = metal("#14181a", 0.5, 0.6),
    brass = metal("#b27440", 0.8, 0.38);
  if (l.primitive === "floor") {
    let m = add(g, new T.PlaneGeometry(w, h), top);
    m.castShadow = false;
    return g;
  }
  if (l.primitive === "hammer") {
    add(g, plateGeometry(w, h, d, 4, 8), top);
    add(g, plateGeometry(w * 0.88, h * 0.88, 10, 3, 4), steel, 0, 0, -9);
    add(g, plateGeometry(w + 2, h + 2, 5, 1), dark, 0, 0, d * 0.8);
    add(g, plateGeometry(w * 0.65, h * 0.65, 260, 4), dark, 0, 0, d + 1);
    for (let i = -2; i <= 2; i++)
      box(g, 7, 1.5, 17, brass, i * 20, -h / 2 - 4, d * 0.49).rotation.y =
        -0.45;
    return g;
  }
  let deckZ = d * 0.52;
  add(g, plateGeometry(w, h, d * 0.55, 4.5, 13), top);
  add(g, plateGeometry(w + 8, h + 8, 8, 2, 15), steel, 0, 0, -11);
  add(g, plateGeometry(w + 1, h + 1, 13, 2, 11), dark, 0, 0, -27);
  add(g, plateGeometry(w + 25, h + 25, 14, 4, 18), top, 0, 0, -45);
  let seam = metal("#854228", 0.78, 0.43);
  for (let yy of [-1, 1]) {
    box(g, w * 0.8, 1.5, 1.65, seam, 0, yy * (h / 2 + 1), -17.6);
  }
  for (let x of [-1, 1])
    for (let y of [-1, 1]) {
      add(
        g,
        plateGeometry(54, 48, 13, 2, 6),
        dark,
        x * (w * 0.5 - 22),
        y * (h * 0.5 - 18),
        -58,
      );
      bolt(g, x * (w * 0.5 - 17), y * (h * 0.5 - 17), d * 0.55 + 4.6, 6.3, [
        slot,
        steel,
        edge,
      ]);
    }
  for (let y of [-1, 1]) {
    box(g, w * 0.64, 0.8, 0.25, dark, 0, y * (h / 2 - 8), d * 0.55 + 4.65);
    for (let i = -17; i <= 17; i++) {
      let long = i % 5 === 0 ? 5.8 : 2.7;
      box(
        g,
        0.55,
        long,
        0.2,
        edge,
        i * w * 0.021,
        y * (h / 2 - 10 - long / 2),
        d * 0.55 + 4.75,
      );
    }
  }
  for (let x of [-1, 1]) {
    box(g, 1, h * 0.69, 0.25, dark, x * (w / 2 - 9), 0, d * 0.55 + 4.75);
    for (let y of [-0.28, 0.28]) {
      box(g, 4, 24, 8, steel, x * (w / 2 + 4.4), y * h, -21);
    }
  }
  for (let j of [-1, 1]) {
    for (let k = 0; k < 7; k++)
      box(
        g,
        3,
        0.8,
        6,
        brass,
        j * (w / 2 - 35) + k * 1.6,
        -h / 2 - 4.6,
        7,
      ).rotation.y = -0.45;
  }
  badge(g, "FT / 04", -w * 0.26, -h / 2 - 4.8, 9, 44, 8, true);
  badge(g, "F O U N D R Y", w * 0.19, -h / 2 - 4.8, 9, 72, 8, true);
  return g;
}
export function surface(l) {
  let u = {
    heat: { value: 0 },
    base: { value: new T.Color(l.fill) },
    floor: { value: l.primitive === "floor" ? 1 : 0 },
    forge: { value: l.type === "solid" ? 1 : 0 },
  };
  let m = new T.MeshStandardMaterial({
    color: l.fill,
    metalness: l.props.metal,
    roughness: l.props.rough,
    side: T.DoubleSide,
  });
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
      "varying vec3 forgePos;varying vec3 forgeNorm;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nforgePos=position;forgeNorm=normal;",
      );
    sh.fragmentShader =
      "varying vec3 forgePos;varying vec3 forgeNorm;uniform float heat;uniform float floor;uniform float forge;float hashf(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float noiseF(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hashf(i),hashf(i+vec2(1,0)),u.x),mix(hashf(i+vec2(0,1)),hashf(i+1.),u.x),u.y);}\n".replaceAll(
        "uniform float floor;",
        "uniform float groundMode;",
      ) + sh.fragmentShader;
    sh.uniforms.groundMode = u.floor;
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
vec2 fp=forgePos.xy+.36*forgePos.z;
float n=noiseF(fp*.15)*.48+noiseF(fp*.8)*.34+noiseF(fp*2.2)*.18;
float sc=pow(noiseF(vec2(fp.x*.035,fp.y*2.+fp.x*.38)),8.);
diffuseColor.rgb*=.75+n*.42-sc*.42;
if(forge>.5){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.037,.009)*(.4+n),clamp(heat,0.,1.)*.8);}
if(groundMode>.5){vec2 gr=abs(fract(fp/85.+.5)-.5)/max(fwidth(fp/85.),vec2(.002));float line=1.-clamp(min(gr.x,gr.y),0.,1.);diffuseColor.rgb*=.94-line*.31;}`,
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
if(forge>.5){float edge=1.-abs(normalize(forgeNorm).z);float fire=max(0.,heat)*(.54+n*.73+.13*noiseF(fp*.039));float scaleOx=smoothstep(.26,.69,n);vec3 hot=mix(vec3(.82,.025,.0015),vec3(1.,.225,.011),clamp((fire-.69)*1.56+edge*.84,0.,1.));totalEmissiveRadiance+=hot*pow(fire,1.65)*(.83+scaleOx*.45+edge*1.45);}`,
    );
  };
  return m;
}
export function environment(renderer) {
  let w = 384,
    h = 192,
    data = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let u = x / w,
        v = y / h;
      let light = (a, b, rx, ry) =>
        Math.exp(
          -Math.pow(Math.abs((u - a) / rx), 6) -
            Math.pow(Math.abs((v - b) / ry), 6),
        );
      let cool =
          light(0.21, 0.66, 0.083, 0.14) * 3.8 +
          light(0.75, 0.79, 0.042, 0.2) * 3.3,
        warm = light(0.48, 0.52, 0.13, 0.04) * 2.4,
        white = light(0.92, 0.65, 0.018, 0.21) * 4;
      let i = (y * w + x) * 4;
      data[i] = 0.16 + cool * 0.81 + warm + white;
      data[i + 1] = 0.18 + cool * 0.91 + warm * 0.51 + white;
      data[i + 2] = 0.2 + cool + warm * 0.23 + white;
      data[i + 3] = 1;
    }
  let tex = new T.DataTexture(data, w, h, T.RGBAFormat, T.FloatType);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  let pm = new T.PMREMGenerator(renderer),
    rt = pm.fromEquirectangular(tex);
  pm.dispose();
  tex.dispose();
  return rt.texture;
}
