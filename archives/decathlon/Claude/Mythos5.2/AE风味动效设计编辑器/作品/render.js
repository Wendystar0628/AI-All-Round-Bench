import { colorAt, activeCamera } from "./model.js";
import * as T from "./lib/three.module.min.js";
import { val, clamp } from "./model.js";
import {
  meshGeometry,
  outlines,
  strokePath,
  shapes,
  shapePoints,
  smoothPath,
} from "./geometry.js";
import { network } from "./network.js";
import { machine, environment, surface } from "./stage.js";
import { world, particleObject, invalidateSim } from "./simulation.js";
const vert =
  "varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}";
const frag = `varying vec2 uv0;uniform sampler2D a;uniform sampler2D b;uniform sampler2D dm;uniform vec2 px;uniform vec2 dir;uniform int mode;uniform int blend;uniform float amt;uniform vec3 hsb;uniform vec3 bg;uniform vec4 lens;uniform float opacity;
vec3 tone(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec4 blur9(sampler2D s,vec2 uv,vec2 delta){vec4 sum=texture2D(s,uv)*.227027;sum+=(texture2D(s,uv+delta*1.384615)+texture2D(s,uv-delta*1.384615))*.316216;sum+=(texture2D(s,uv+delta*3.230769)+texture2D(s,uv-delta*3.230769))*.07027;return sum;}
void main(){vec2 uv=uv0;vec4 A=texture2D(a,uv),B=texture2D(b,uv);vec4 res=A;
if(mode==0){vec3 col=A.rgb/max(A.a,.00001);if(lens.w>0.){float d=texture2D(dm,uv).x;float depth=lens.x*lens.y/(lens.y-d*(lens.y-lens.x));float r=clamp(abs(depth-lens.z)/max(depth,1.)*lens.w,0.,7.);vec4 disc=A*2.;for(int j=0;j<12;j++){float n=float(j)+.5;vec2 p=vec2(cos(n*2.39996),sin(n*2.39996))*sqrt(n/12.);disc+=texture2D(a,uv+p*r*px);}col=disc.rgb/max(disc.a,.00001);}float vg=1.-.19*pow(length((uv-.5)*1.3),1.7);col=tone(col*vg*1.06);col=mix(12.92*col,1.055*pow(col,vec3(1./2.4))-.055,step(.0031308,col));res=vec4(col*A.a,A.a);}
if(mode==1){float aa=A.a,ba=B.a*opacity;vec3 x=A.rgb/max(aa,.0001),y=B.rgb/max(B.a,.0001);vec3 z=y;if(blend==1)z=x+y;if(blend==2)z=x+y-x*y;if(blend==3)z=x*y;if(blend==4)z=mix(2.*x*y,1.-2.*(1.-x)*(1.-y),step(.5,x));res=vec4((1.-ba)*A.rgb+(1.-aa)*y*ba+aa*ba*z,aa+ba-aa*ba);}
if(mode==2)res=blur9(a,uv,dir*px);
if(mode==3){float factor=clamp(B.a*amt,0.,1.);res=vec4(A.rgb+B.rgb*amt,clamp(A.a+factor*(1.-A.a),0.,1.));}
if(mode==4){float k=texture2D(b,uv+vec2(-5.,8.)*px).a*.7;res=vec4(A.rgb,A.a+(1.-A.a)*k);}
if(mode==5){float an=hsb.x;vec3 k=vec3(.57735);vec3 rgb=A.rgb*cos(an)+cross(k,A.rgb)*sin(an)+k*dot(k,A.rgb)*(1.-cos(an));res=vec4(mix(vec3(dot(rgb,vec3(.2126,.7152,.0722))),rgb,hsb.y)*hsb.z,A.a);}
if(mode==6){float k=blend>=2?dot(B.rgb,vec3(.2126,.7152,.0722)):B.a;if(blend==1||blend==3)k=1.-k;res=A*k;}
if(mode==9)res=mix(A,B,texture2D(dm,uv).a*opacity);if(mode==7)res=mix(A,B,amt);if(mode==8)res=vec4(bg*amt,amt);
gl_FragColor=res;}`;
function dispose(o) {
  o?.traverse((a) => {
    a.geometry?.dispose();
    a.shadow?.dispose?.();
    for (let m of Array.isArray(a.material) ? a.material : [a.material]) {
      if (m && !m.userData.shared) {
        if (m.map?.isCanvasTexture) m.map.dispose();
        m.dispose();
      }
    }
  });
}
const blendIndex = (s) =>
  ["normal", "add", "screen", "multiply", "overlay"].indexOf(s);
export class Preview {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = T.PCFSoftShadowMap;
    this.r.setClearColor(0, 0);
    this.env = environment(this.r);
    this.engines = new Map();
    this.targets = [];
    this.tmp = 0;
    this.postScene = new T.Scene();
    this.postCam = new T.Camera();
    this.shader = new T.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
      uniforms: Object.fromEntries(
        [
          "a",
          "b",
          "dm",
          "px",
          "dir",
          "mode",
          "blend",
          "amt",
          "hsb",
          "bg",
          "lens",
          "opacity",
        ].map((k) => [k, { value: null }]),
      ),
    });
    this.postScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), this.shader));
    this.zoom = 1;
    this.res = 1;
    this.current = null;
  }
  invalidate() {
    for (let e of this.engines.values())
      for (let o of e.objects.values()) dispose(o);
    this.engines.clear();
    invalidateSim();
  }
  size(w, h) {
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    if (this.w === w && this.h === h) return;
    this.w = w;
    this.h = h;
    this.r.setSize(w, h, false);
    for (let a of this.targets) a.dispose();
    this.targets = [];
  }
  target(depth = false) {
    let i = this.tmp++,
      a = this.targets[i];
    if (!a || !!a.depthTexture !== depth) {
      a?.dispose();
      a = new T.WebGLRenderTarget(this.w, this.h, {
        type: T.HalfFloatType,
        minFilter: T.LinearFilter,
        magFilter: T.LinearFilter,
        depthBuffer: depth,
        samples: depth ? Math.min(this.r.capabilities.maxSamples, 4) : 0,
      });
      if (depth)
        a.depthTexture = new T.DepthTexture(this.w, this.h, T.UnsignedIntType);
      this.targets[i] = a;
    }
    return a;
  }
  post(mode, a, b, opts = {}, out) {
    let rt = out === null ? null : out || this.target();
    let uni = this.shader.uniforms,
      defaults = {
        a: a?.texture || a || null,
        b: b?.texture || b || null,
        dm: null,
        mode,
        blend: 0,
        amt: 1,
        opacity: 1,
        px: new T.Vector2(1 / this.w, 1 / this.h),
        dir: new T.Vector2(),
        hsb: new T.Vector3(0, 1, 1),
        bg: new T.Vector3(),
        lens: new T.Vector4(),
      };
    for (let [k, v] of Object.entries({ ...defaults, ...opts }))
      uni[k].value = v;
    this.r.setRenderTarget(rt);
    this.r.render(this.postScene, this.postCam);
    return rt;
  }
  engine(c) {
    if (this.engines.has(c.id)) return this.engines.get(c.id);
    let scene = new T.Scene();
    scene.environment = this.env;
    scene.environmentIntensity = 0.92;
    let hemi = new T.HemisphereLight(0xf0eeea, 0x343841, 1.2);
    hemi.layers.enableAll();
    scene.add(hemi);
    let e = { scene, objects: new Map(), camera: null };
    this.engines.set(c.id, e);
    return e;
  }
  camera(c, t) {
    const l = activeCamera(c, t);
    let cam;
    if (l) {
      let v = (p) => val(c, l, p, t);
      cam = new T.PerspectiveCamera(
        clamp(v("fov"), 5, 130),
        c.w / c.h,
        2,
        15000,
      );
      cam.up.set(0, 0, 1);
      cam.position.setFromMatrixPosition(world(c, l, t));
      let parent = c.layers.find((a) => a.id === l.parent),
        basis = parent ? world(c, parent, t) : new T.Matrix4();
      if (l.basis) basis.multiply(new T.Matrix4().fromArray(l.basis));
      cam.up.transformDirection(basis);
      cam.lookAt(
        new T.Vector3(v("targetX"), v("targetY"), v("targetZ")).applyMatrix4(
          basis,
        ),
      );
      let rad = Math.PI / 180;
      cam.rotateX(v("rx") * rad);
      cam.rotateY(v("ry") * rad);
      cam.rotateZ(v("rz") * rad);
      cam.userData.lens = new T.Vector4(
        cam.near,
        cam.far,
        v("focus"),
        v("aperture") * 16,
      );
    } else {
      cam = new T.OrthographicCamera(
        -c.w / 2,
        c.w / 2,
        c.h / 2,
        -c.h / 2,
        0.1,
        20000,
      );
      cam.position.z = 6000;
      cam.userData.lens = new T.Vector4();
    }
    cam.updateMatrixWorld();
    return cam;
  }
  update(c, l, t, e, stack) {
    let old = e.objects.get(l.id),
      v = (p) => val(c, l, p, t),
      o = old;
    if (l.type === "particles") {
      if (old) {
        e.scene.remove(old);
        dispose(old);
      }
      o = particleObject(c, l, t);
      for (let ch of o.children)
        if (ch.material.uniforms?.px)
          ch.material.uniforms.px.value = this.h * 1.6;
    } else if (l.type === "light") {
      if (!o) {
        o =
          l.lightType === "point"
            ? new T.PointLight()
            : new T.DirectionalLight();
        o.castShadow = !l.noShadow;
        o.shadow.mapSize.set(1024, 1024);
        o.shadow.bias = -0.0003;
        o.shadow.normalBias = 0.65;
        o.shadow.camera.near = 4;
        o.shadow.camera.far = 3500;
        if (!o.isPointLight)
          Object.assign(o.shadow.camera, {
            left: -350,
            right: 350,
            top: 350,
            bottom: -350,
          });
        o.shadow.camera.updateProjectionMatrix();
      }
      o.color.set(colorAt(c, l, "fill", t));
      o.intensity = v("power") * (o.isPointLight ? 65000 : 1);
    } else if (l.type === "comp") {
      let sub = this.project.comps.find((a) => a.id === l.ref);
      if (!sub || stack.includes(sub.id)) return;
      let st = l.remapping ? v("remap") : t - l.start,
        rt = this.paint(sub, clamp(st, 0, sub.duration), [...stack, sub.id]);
      if (!o) {
        o = new T.Mesh(
          new T.PlaneGeometry(sub.w, sub.h),
          new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide }),
        );
      }
      o.userData.compTarget = rt;
      o.material.map = rt.texture;
      o.material.opacity = clamp(v("opacity") / 100);
      o.material.depthWrite = false;
      o.material.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace(
          "#include <map_fragment>",
          "#include <map_fragment>\ndiffuseColor.rgb/=max(.00001,texture2D(map,vMapUv).a);",
        );
      };
      o.material.needsUpdate = true;
    } else if (["text", "shape", "solid"].includes(l.type)) {
      let key = l.primitive
        ? [v("width"), v("height"), v("depth")].join()
        : l.field ||
            l.pins?.length ||
            Object.keys(l.keys).some(
              (p) =>
                ![
                  "x",
                  "y",
                  "z",
                  "rx",
                  "ry",
                  "rz",
                  "sx",
                  "sy",
                  "sz",
                  "heat",
                  "metal",
                  "rough",
                  "opacity",
                ].includes(p),
            ) ||
            Object.keys(l.expr).some(
              (p) => !["x", "y", "z", "rz", "heat", "opacity"].includes(p),
            ) ||
            this.hasDependencyAnimation(c, l)
          ? t
          : 0;
      if (!o || o.userData.key !== key) {
        if (l.primitive) {
          if (o) {
            e.scene.remove(o);
            dispose(o);
          }
          o = machine(l, v);
        } else {
          let g = meshGeometry(c, l, t);
          if (o) {
            o.geometry.dispose();
            o.geometry = g;
          } else {
            o = new T.Mesh(
              g,
              l.type === "solid" || l.threeD
                ? surface(l)
                : new T.MeshBasicMaterial({
                    color: l.fill,
                    side: T.DoubleSide,
                  }),
            );
          }
          for (let child of o.children.slice()) {
            o.remove(child);
            dispose(child);
          }
          if (v("stroke") > 0 && l.closed !== false) {
            let polys = outlines(c, l, t).flatMap((p) =>
              p.flatMap((r) => strokePath(r, v("stroke"))),
            );
            let line = new T.Mesh(
              new T.ShapeGeometry(shapes(polys)),
              new T.MeshBasicMaterial({
                color: colorAt(c, l, "strokeColor", t),
                side: T.DoubleSide,
              }),
            );
            line.position.z =
              (l.type === "solid" ? v("depth") + v("bevel") : 0.1) + 0.1;
            o.add(line);
          }
        }
        o.userData.key = key;
      }
      let net = network(c, l, t);
      o.traverse((a) => {
        if (!a.material) return;
        let mat = a.material;
        if (mat.userData.u) {
          mat.userData.u.heat.value = v("heat");
          mat.color.set(net.color);
          mat.roughness = clamp(v("rough"), 0.035, 1);
          mat.metalness = clamp(v("metal"));
        }
        if (mat.isMeshBasicMaterial && !mat.map && a === o)
          mat.color.set(
            l.closed === false ? colorAt(c, l, "strokeColor", t) : net.color,
          );
        let op = clamp(v("opacity") / 100),
          alpha = !!a.geometry?.attributes.color;
        if (
          (mat.userData.u || mat.isMeshBasicMaterial) &&
          mat.vertexColors !== alpha
        ) {
          mat.vertexColors = alpha;
          mat.needsUpdate = true;
        }
        if (!mat.map) {
          mat.transparent = op < 0.999 || alpha;
          mat.opacity = op;
          mat.depthWrite = op >= 0.99 && !alpha;
        }
        a.castShadow = l.cast;
        a.receiveShadow = l.receive;
      });
    } else return;
    if (o !== old || !o.parent) e.scene.add(o);
    e.objects.set(l.id, o);
    o.userData.layer = l.id;
    o.userData.pickParent = l.pickParent;
    o.visible = true;
    if (l.type !== "particles") {
      o.matrixAutoUpdate = false;
      o.matrix.copy(world(c, l, t));
      if (l.screenSpace && l.type === "comp") {
        let cam = e.camera,
          d = cam.isPerspectiveCamera ? cam.position.length() : 6000,
          sy = cam.isPerspectiveCamera
            ? (2 * d * Math.tan((cam.fov * Math.PI) / 360)) / c.h
            : 1;
        let m = cam.matrixWorld
          .clone()
          .multiply(new T.Matrix4().makeTranslation(0, 0, -d))
          .multiply(new T.Matrix4().makeScale(sy, sy, sy));
        o.matrix.premultiply(m);
      }
      o.matrixWorldNeedsUpdate = true;
    }
    return o;
  }
  hasDependencyAnimation(c, l, seen = []) {
    if (seen.includes(l.id)) return false;
    let ids = [
      l.source,
      ...l.ops.map((op) => op.source),
      ...l.nodes.map((n) => n.source),
      ...(l.fields || []),
    ].filter(Boolean);
    return ids.some((id) => {
      let a = c.layers.find((x) => x.id === id);
      return (
        a &&
        (Object.keys(a.keys).length ||
          Object.keys(a.expr).length ||
          a.pathKeys?.length ||
          this.hasDependencyAnimation(c, a, [...seen, l.id]))
      );
    });
  }
  blur(rt, r) {
    let a = this.post(2, rt, null, { dir: new T.Vector2(r, 0) });
    return this.post(2, a, null, { dir: new T.Vector2(0, r) });
  }
  effects(c, l, t, rt) {
    let v = (p) => val(c, l, p, t);
    for (let fx of l.fx) {
      if (fx === "blur") rt = this.blur(rt, v("blur") * 0.45);
      if (fx === "glow")
        rt = this.post(3, rt, this.blur(rt, 4 + v("glow") * 0.15), {
          amt: v("glow") * 0.025,
        });
      if (fx === "shadow")
        rt = this.post(4, rt, this.blur(rt, v("shadow") * 0.45));
      if (fx === "hsl")
        rt = this.post(5, rt, null, {
          hsb: new T.Vector3(
            (v("hue") * Math.PI) / 180,
            v("saturation") / 100,
            v("brightness") / 100,
          ),
        });
    }
    return rt;
  }
  mask(c, l, t, cam, rt) {
    let mat = world(c, l, t);
    for (let m of l.masks) {
      let cn =
        this.maskCanvas || (this.maskCanvas = document.createElement("canvas"));
      cn.width = this.w;
      cn.height = this.h;
      let ctx = cn.getContext("2d");
      let cx = val(c, l, m.id + "x", t),
        cy = val(c, l, m.id + "y", t),
        w = val(c, l, m.id + "w", t) || 160,
        h = val(c, l, m.id + "h", t) || 120;
      let ps =
        m.type === "path"
          ? smoothPath(
              shapePoints({ paths: [m.points], pathKeys: m.pathKeys }, t)[0] ||
                [],
              true,
            )
          : m.type === "ellipse"
            ? Array.from({ length: 60 }, (_, i) => [
                (w / 2) * Math.cos((i * Math.PI) / 30),
                (h / 2) * Math.sin((i * Math.PI) / 30),
              ])
            : [
                [-w / 2, -h / 2],
                [w / 2, -h / 2],
                [w / 2, h / 2],
                [-w / 2, h / 2],
              ];
      ctx.fillStyle = "white";
      ctx.filter =
        "blur(" +
        (Math.max(0, val(c, l, m.id + "f", t)) * this.h) / c.h +
        "px)";
      ctx.beginPath();
      ps.forEach(([x, y], i) => {
        let p = new T.Vector3(x + cx, y + cy, 0).applyMatrix4(mat).project(cam);
        ctx[i ? "lineTo" : "moveTo"](
          ((p.x + 1) * this.w) / 2,
          ((1 - p.y) * this.h) / 2,
        );
      });
      ctx.closePath();
      ctx.fill();
      let tex = new T.CanvasTexture(cn);
      rt = this.post(6, rt, tex, { blend: m.invert ? 1 : 0 });
      tex.dispose();
    }
    return rt;
  }
  flatten(c, t) {
    let refs = c.layers.filter(
      (l) =>
        l.type === "comp" &&
        l.collapse &&
        l.visible &&
        !l.remapping &&
        !l.start &&
        l.end >= t &&
        !l.fx.length &&
        !l.masks.length &&
        !l.matte &&
        l.blend === "normal" &&
        val(c, l, "opacity", t) === 100 &&
        world(c, l, t).equals(new T.Matrix4()) &&
        c.layers.filter((a) => a.ref === l.ref).length === 1,
    );
    if (!refs.length) return c;
    let layers = c.layers.slice();
    for (let ref of refs) {
      let sub = this.project.comps.find((a) => a.id === ref.ref);
      if (!sub || sub.w !== c.w || sub.h !== c.h) continue;
      let children = sub.layers.filter((a) => !a.helper),
        ids = new Set(children.map((a) => a.id));
      if (layers.some((a) => ids.has(a.id) && !a.proxy)) continue;
      layers = layers.filter((a) => !ids.has(a.id));
      let i = layers.indexOf(ref);
      layers.splice(
        i,
        1,
        ...children.map((a) => ({ ...a, pickParent: ref.id })),
      );
      for (let a of sub.layers.filter((a) => a.helper))
        if (!layers.some((l) => l.id === a.id))
          layers.push({ ...a, visible: false });
    }
    return { ...c, layers };
  }
  paint(c, t, stack = [c.id], freeze = null) {
    c = this.flatten(c, t);
    let e = this.engine(c),
      cam = this.camera(c, t);
    e.camera = cam;
    e.scene.background = null;
    let active = c.layers.filter(
      (l) => l.visible && t >= l.start && t < l.end + 1e-6,
    );
    for (let o of e.objects.values()) o.visible = false;
    let stationary =
      freeze !== null
        ? cam.matrixWorld
            .clone()
            .multiply(this.camera(c, freeze).matrixWorldInverse)
        : null;
    for (let l of active) {
      let o = this.update(
        c,
        l,
        freeze !== null && !l.motion ? freeze : t,
        e,
        stack,
      );
      if (stationary && o && !l.motion && !o.isLight) {
        o.matrixAutoUpdate = false;
        if (l.type === "particles") o.matrix.identity();
        o.matrix.premultiply(stationary);
        o.matrixWorldNeedsUpdate = true;
      }
    }
    let renderGroup = (ls) => {
      for (let [i, l] of ls.entries()) {
        let o = e.objects.get(l.id);
        o?.traverse((a) => {
          a.renderOrder = i;
        });
      }
      for (let [id, o] of e.objects)
        if (!o.isLight) o.visible = ls.some((l) => l.id === id);
      let rt = this.target(true);
      this.r.setRenderTarget(rt);
      this.r.setClearColor(0, 0);
      this.r.clear();
      this.r.render(e.scene, cam);
      return rt;
    };
    let drawable = active.filter((l) =>
      ["text", "shape", "solid", "particles", "comp", "adjust"].includes(
        l.type,
      ),
    );
    let bg = new T.Color(c.bg);
    let base = this.post(8, null, null, {
      bg: new T.Vector3(bg.r, bg.g, bg.b),
      amt: c.transparent ? 0 : 1,
    });
    let bucket = [],
      depth = null;
    const flush = () => {
      if (!bucket.length) return;
      let rt = renderGroup(bucket);
      depth = rt.depthTexture;
      base = this.post(1, base, rt);
      bucket = [];
    };
    for (let l of drawable.slice().reverse()) {
      if (l.type === "adjust") {
        flush();
        let effect = this.effects(c, l, t, base);
        if (l.masks.length) {
          let coverage = this.mask(
            c,
            l,
            t,
            cam,
            this.post(8, null, null, { bg: new T.Vector3(1, 1, 1), amt: 1 }),
          );
          base = this.post(9, base, effect, {
            dm: coverage.texture,
            opacity: val(c, l, "opacity", t) / 100,
          });
        } else
          base = this.post(7, base, effect, {
            amt: val(c, l, "opacity", t) / 100,
          });
        continue;
      }
      let flat = ["text", "shape"].includes(l.type) && !l.threeD;
      if (
        !flat &&
        !l.screenSpace &&
        !l.masks.length &&
        !l.fx.length &&
        !l.matte &&
        l.blend === "normal"
      ) {
        bucket.push(l);
        continue;
      }
      flush();
      let obj = e.objects.get(l.id),
        sub = l.screenSpace && this.project.comps.find((a) => a.id === l.ref),
        direct =
          sub &&
          sub.w === c.w &&
          sub.h === c.h &&
          world(c, l, t).equals(new T.Matrix4()) &&
          val(c, l, "opacity", t) === 100;
      let rt = direct ? obj.userData.compTarget : renderGroup([l]);
      rt = this.mask(c, l, t, cam, rt);
      if (l.matte) {
        let m = c.layers.find((x) => x.id === l.matte);
        if (m) {
          this.update(c, m, t, e, stack);
          rt = this.post(6, rt, renderGroup([m]), {
            blend: ["alpha", "invAlpha", "luma", "invLuma"].indexOf(
              l.matteMode,
            ),
          });
        }
      }
      rt = this.effects(c, l, t, rt);
      base = this.post(1, base, rt, { blend: blendIndex(l.blend) });
    }
    flush();
    for (let [id, o] of e.objects) o.visible = active.some((l) => l.id === id);
    base.userData = { depth, lens: cam.userData.lens };
    return base;
  }
  draw(p, c, t) {
    this.project = p;
    this.tmp = 0;
    let rt = this.paint(c, t);
    let lens = rt.userData.lens,
      depth = rt.userData.depth;
    if (c.motion && c.layers.some((l) => l.motion)) {
      for (let i = 0; i < 5; i++) {
        let u = clamp(
          t + (c.phase / 360 + ((c.shutter / 360) * i) / 4) / c.fps,
          0,
          c.duration,
        );
        let next = this.paint(c, u, [c.id], t);
        rt = i === 0 ? next : this.post(7, rt, next, { amt: 1 / (i + 1) });
      }
      this.engine(c).camera = this.camera(c, t);
    }
    this.post(0, rt, null, { dm: depth, lens }, null);
    this.current = { p, c, t };
  }
  projectPoint(c, l, t, pt = [0, 0, 0]) {
    let cam = this.engine(c).camera || this.camera(c, t),
      v = new T.Vector3(...pt);
    if (l) v.applyMatrix4(world(c, l, t));
    v.project(cam);
    return [(v.x + 1) / 2, (1 - v.y) / 2, v.z];
  }
  screenLocal(c, l, t, x, y, z = 0) {
    let cam = this.engine(c).camera || this.camera(c, t),
      ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), cam);
    let m = l ? world(c, l, t) : new T.Matrix4(),
      inv = m.clone().invert(),
      r = ray.ray.clone().applyMatrix4(inv),
      k = (z - r.origin.z) / r.direction.z;
    return r.at(k, new T.Vector3()).toArray();
  }
  pick(c, t, x, y) {
    let e = this.engine(c),
      ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), e.camera);
    let objs = [...e.objects.values()].filter(
      (o) =>
        o.visible &&
        !o.isLight &&
        c.layers.some(
          (l) =>
            l.id === (o.userData.pickParent || o.userData.layer) &&
            !l.locked &&
            l.type !== "particles",
        ),
    );
    for (let h of ray.intersectObjects(objs, true)) {
      let o = h.object;
      while (o && !o.userData.layer) o = o.parent;
      if (o) {
        let id = o.userData.pickParent || o.userData.layer,
          l = c.layers.find((a) => a.id === id);
        if (
          !l ||
          val(c, l, "opacity", t) < 0.1 ||
          h.object.material?.opacity < 0.001
        )
          continue;
        let p = h.point.clone().applyMatrix4(world(c, l, t).invert()),
          allowed = true;
        for (let m of l.masks) {
          let x = p.x - val(c, l, m.id + "x", t),
            y = p.y - val(c, l, m.id + "y", t),
            w = val(c, l, m.id + "w", t) || 160,
            hg = val(c, l, m.id + "h", t) || 120,
            inside =
              m.type === "ellipse"
                ? (x / (w / 2)) ** 2 + (y / (hg / 2)) ** 2 <= 1
                : Math.abs(x) <= w / 2 && Math.abs(y) <= hg / 2;
          if (m.type === "path") {
            inside = false;
            let ring = shapePoints(
              { paths: [m.points], pathKeys: m.pathKeys },
              t,
            )[0];
            for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
              let a = ring[i],
                b = ring[j];
              if (
                a[1] > y !== b[1] > y &&
                x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
              )
                inside = !inside;
            }
          }
          if (inside === !!m.invert) allowed = false;
        }
        if (allowed) return id;
      }
    }
    return null;
  }
}
