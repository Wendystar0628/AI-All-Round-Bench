"use strict";
const canvas = (w, h) => {
    let a = document.createElement("canvas");
    a.width = w;
    a.height = h;
    return a;
  },
  ctx = (a) => a.getContext("2d"),
  renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    premultipliedAlpha: true,
  }),
  gl = renderer.domElement;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const screen = $("#screen"),
  overlay = $("#overlay"),
  output = screen.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
let program = output.createProgram();
for (let [type, source] of [
  [
    35633,
    "out vec2 uv;void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0.,1.);}",
  ],
  [
    35632,
    "precision highp float;in vec2 uv;uniform sampler2D img;out vec4 color;void main(){color=texture(img,uv);}",
  ],
]) {
  let s = output.createShader(type);
  output.shaderSource(s, "#version 300 es\n" + source);
  output.compileShader(s);
  output.attachShader(program, s);
}
output.linkProgram(program);
output.useProgram(program);
output.bindTexture(3553, output.createTexture());
output.texParameteri(3553, 10241, 9729);
output.pixelStorei(37441, true);
function present(a) {
  if (screen.width != a.width || screen.height != a.height) {
    screen.width = overlay.width = a.width;
    screen.height = overlay.height = a.height;
    output.viewport(0, 0, a.width, a.height);
  }
  output.texImage2D(3553, 0, 6408, 6408, 5121, a);
  output.drawArrays(4, 0, 3);
}
function path2(paths) {
  let p = new Path2D();
  for (let a of paths) {
    if (!a.pts.length) continue;
    p.moveTo(...a.pts[0]);
    for (let q of a.pts.slice(1)) p.lineTo(...q);
    if (a.closed) p.closePath();
  }
  return p;
}
function noiseTex(n) {
  let a = canvas(n, n),
    x = ctx(a),
    d = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    let u = noise(i) * 255;
    d.data.set([u, u, u, 255], i * 4);
  }
  x.putImageData(d, 0, 0);
  return a;
}
const grains = noiseTex(512),
  bump = new T.CanvasTexture(grains);
bump.wrapS = bump.wrapT = T.RepeatWrapping;
bump.repeat.set(0.003, 0.003);
function studio() {
  let a = canvas(1024, 512),
    x = ctx(a);
  x.fillStyle = "#10131a";
  x.fillRect(0, 0, 1024, 512);
  for (let [x0, y, w, h, col] of [
    [0, 80, 400, 90, "#bdcfe4"],
    [40, 174, 220, 7, "#ffffff"],
    [330, 12, 92, 360, "#fdfaff"],
    [404, 120, 48, 252, "#869cb0"],
    [532, 116, 280, 65, "#ffffff"],
    [540, 186, 225, 8, "#97a9ba"],
    [680, 245, 210, 65, "#51483e"],
    [887, 68, 58, 340, "#ffe2bd"],
    [980, 80, 44, 240, "#abc3d9"],
    [0, 357, 1024, 72, "#967660"],
  ]) {
    x.fillStyle = col;
    x.fillRect(x0, y, w, h);
  }
  let m = new T.CanvasTexture(a);
  m.mapping = T.EquirectangularReflectionMapping;
  m.colorSpace = T.SRGBColorSpace;
  return m;
}
const env = studio();
let cameraMode = "active";
// An intact in-place group shares the original 3D space and blend stack.
// Once retimed, transformed or filtered it is sampled as an independent image.
function stackAt(c,t,seen=new Set()){
  if(seen.has(c))return []
  const list=c.layers.map(l=>({l}))
  for(let z of list.slice()){
    let a=z.l
    if(a.type!="comp"||!a.stack||!a.collapse||!visible(a,t)||a.remapped||
       a.masks.length||a.effects.length||a.matte||a.blend!="source-over"||a.motion||a.parent||
       Math.abs(sourceTime(a,t)-t)>.000001||val(a,"opacity",t)!=100||
       !world(a,t).equals(new M().makeTranslation(c.w/2,c.h/2,0)))continue
    let b=comp(a.ref)
    if(!b||b.w!=c.w||b.h!=c.h||b.fps!=c.fps||b.d!=c.d||b.blur!=c.blur||
       b.blur&&(b.angle!=c.angle||b.phase!=c.phase))continue
    let rows=stackAt(b,t,new Set([...seen,c])).map(r=>({l:r.l,group:a}))
    let orig=a.stack.filter(id=>!b.layers.some(x=>x.id==id))
    orig.splice(a.stack.indexOf(b.layers[0]?.id),0,a.id)
    if(orig.length==c.layers.length&&orig.every((id,i)=>id==c.layers[i].id)&&
       rows.length==b.layers.length&&b.layers.map(x=>x.id).join()==a.stack.filter(id=>b.layers.some(x=>x.id==id)).join()){
      list.splice(list.indexOf(z),1)
      for(let r of rows){
        let i=a.stack.indexOf(r.l.id)
        let after=list.find(z=>a.stack.indexOf(z.l.id)>i)
        list.splice(after?list.indexOf(after):list.length,0,r)
      }
    }else list.splice(list.indexOf(z),1,...rows)
  }
  return list
}
function lighting(c,t){
  let layers=stackAt(c,t).map(z=>z.l)
  if(c.origin){
    let src=comp(c.origin)
    for(let l of src?.layers||[])if(c.links.includes(l.id)&&!layers.includes(l))layers.push(l)
  }
  return layers
}
function cameraFor(c, t) {
  if (c === C && cameraMode != "active") {
    let center = new V(c.w / 2, -c.h / 2, cameraMode == "front" ? 0 : 650),
      size = cameraMode == "front" ? 0.69 : 1.14,
      cam = new T.OrthographicCamera(-c.w * size, c.w * size, c.h * size, -c.h * size, 1, 30000);
    cam.position
      .copy(center)
      .add(
        vec(
          { front: [0, 0, 5400], top: [0, 5400, 0.001], side: [5400, 0, 0], iso: [3200, 2700, 4000] }[
            cameraMode
          ],
        ),
      );
    cam.lookAt(center);
    cam.updateMatrixWorld();
    cam.userData = { ap: 0 };
    return cam;
  }
  let l = lighting(c,t).find((l) => l.type == "camera" && visible(l, t)),
    v = l ? new V().applyMatrix4(matrix(l, t)) : new V(c.w / 2, -c.h / 2, 1550),
    tar = l
      ? vec(val(l, "target", t))
          .applyMatrix4(parentM(l, t))
          .applyMatrix4(flip)
      : new V(c.w / 2, -c.h / 2, 0),
    cam = new T.PerspectiveCamera(
      l ? clamp(val(l, "fov", t), 2, 155) : (2 * Math.atan(c.h / 3100)) / rad,
      c.w / c.h,
      5,
      30000,
    );
  cam.position.copy(v);
  cam.lookAt(tar);
  if (l) cam.rotateZ(-val(l, "rotation", t) * rad);
  cam.updateMatrixWorld();
  cam.userData = { focus: l ? val(l, "focus", t) : 1550, ap: l ? val(l, "aperture", t) : 0 };
  return cam;
}
function design(l, t, w, h) {
  let g = (k) => val(l, k, t),
    id = JSON.stringify([l.id, w, h, g("fill"), g("stroke"), l.pattern, g("seed"), g("density")]);
  if (cache.has(id)) return cache.get(id);
  let a = canvas(w, h),
    x = ctx(a),
    rand = (i) => noise(i + g("seed") * 789);
  x.translate(w / 2, h / 2);
  x.scale(w / 1920, h / 1080);
  x.fillStyle = g("fill");
  x.fillRect(-960, -540, 1920, 1080);
  function haze(u, v, r, col, op) {
    let d = x.createRadialGradient(u, v, 0, u, v, r);
    d.addColorStop(0, col);
    d.addColorStop(1, col + "00");
    x.globalAlpha = op;
    x.fillStyle = d;
    x.fillRect(u - r, v - r, 2 * r, 2 * r);
  }
  x.globalCompositeOperation = "lighter";
  haze(0, -180, 800, g("stroke"), 0.22);
  for (let i = 0; i < 58; i++)
    haze(
      rand(i) * 1800 - 900,
      rand(i + 60) * 1200 - 600,
      40 + rand(i + 80) * 330,
      g("stroke"),
      rand(i + 99) * 0.035,
    );
  if (l.pattern == "星盘") {
    haze(0, 240, 690, "#fc4d14", 0.142);
    haze(320,-310,625,"#4c78b5",.115);
    // Layer deterministic, low-frequency turbulence under the engraved marks.
    x.globalCompositeOperation="soft-light"
    for(let i=0;i<6;i++){
      let n=7*2**i
      x.globalAlpha=.078-i*.009
      x.drawImage(grains,Math.floor(rand(65+i)*120),Math.floor(rand(72+i)*120),n*1.54,n,-960,-540,1920,1080)
    }
    x.globalCompositeOperation="lighter";
    haze(-590, 130, 620, "#c0380e", 0.07);
    for (let i = 0; i < 200; i++) {
      let u = rand(i) * 2100 - 1050,
        v = rand(i + 553) * 1200 - 600;
      x.lineWidth = rand(i + 430) * 1.6;
      x.globalAlpha = 0.05 * rand(i + 33);
      x.strokeStyle = "#ffddaf";
      x.beginPath();
      x.moveTo(u, v);
      x.lineTo(u + rand(i + 190) * 440, v - rand(i + 191) * 100);
      x.stroke();
    }
    x.strokeStyle = "#e29e66";
    for (let [r, o, b] of [
      [371, 0.13, 1],
      [383, 0.16, 1],
      [417, 0.3, 1.4],
      [425, 0.11, 1],
      [487, 0.14, 1],
      [490, 0.15, 1],
      [644, 0.07, 1],
    ]) {
      x.globalAlpha = o;
      x.lineWidth = b;
      x.beginPath();
      x.arc(0, 0, r, 0, Math.PI * 2);
      x.stroke();
    }
    for (let i = 0; i < 180; i++) {
      x.rotate(Math.PI / 90);
      x.globalAlpha = i % 5 ? 0.32 : 0.64;
      x.lineWidth = i % 5 ? 1 : 2;
      x.beginPath();
      x.moveTo(414, 0);
      x.lineTo(i % 5 ? 408 : 397, 0);
      x.stroke();
      if (i % 15 == 0) {
        x.globalAlpha = 0.4;
        x.fillStyle = "#edac73";
        x.fillRect(414, -3, 6, 6);
        x.globalAlpha = 0.13;
        x.fillRect(427, 0, 180, 1);
      }
    }
    for (let j of [-1, 1])
      for (let k of [-1, 1]) {
        x.globalAlpha = 0.55;
        x.fillRect(862 * j - 11, 439 * k, 23, 1.5);
        x.fillRect(862 * j, 439 * k - 11, 1.5, 23);
      }
    for (let i = 0; i < g("density") * 6; i++) {
      let u = rand(i + 781) * 1920 - 960,
        v = rand(i + 311) * 1080 - 540,
        b = rand(i + 742) ** 4 * 3 + 0.4;
      haze(u, v, b * 6, "#ff4506", 0.17);
      x.globalAlpha = rand(i + 728) * 0.41;
      x.fillStyle = "#ff7623";
      x.fillRect(u, v, b, b * 0.7);
    }
  }
  x.globalAlpha = 0.19;
  x.globalCompositeOperation = "overlay";
  for (let i = -960; i < 960; i += 512) for (let j = -540; j < 540; j += 512) x.drawImage(grains, i, j);
  for(let k of cache.keys())if(k.startsWith("["+JSON.stringify(l.id)))cache.delete(k)
  cache.set(id, a);
  return a;
}
const metalCache = new Map();
function paintMetal(l, t, ps, mat) {
  let g = (k) => val(l, k, t),
    write = g("write") * 0.01,
    grain = g("grain") * 0.01;
  if (!grain && write >= 1) return;
  let size = 1024,
    id = JSON.stringify([l.id, ps.map((p) => p.pts)]),
    tex = metalCache.get(id);
  if (!tex) {
    let a = canvas(size, size),
      x = ctx(a);
    x.fillStyle = "#000";
    x.fillRect(0, 0, size, size);
    x.translate(size / 2, size / 2);
    for (let j = 0; j < 4; j++) {
      let n = 2 ** j * 128;
      x.globalAlpha = [0.27, 0.19, 0.3, 0.68][j];
      for (let u = -512; u < 512; u += n) for (let v = -512; v < 512; v += n) x.drawImage(grains, u, v, n, n);
    }
    for (let i = 0; i < 6400; i++) {
      let u = noise(i) * size - 512,
        v = noise(i + 77) * size - 512;
      x.fillStyle = i % 2 ? "#ffffff" : "#100903";
      x.globalAlpha = noise(i + 131) * 0.57;
      x.fillRect(u, v, noise(i + 314) ** 5 * 49 + 1, 0.5 + noise(i + 255) * 1.6);
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = "multiply";
    x.fillStyle = "#ff0000";
    x.fillRect(-512, -512, size, size);
    x.globalCompositeOperation = "lighter";
    let extent=size/2
    for(let p of ps)for(let [u,v] of p.pts)extent=Math.max(extent,Math.abs(u)+22,Math.abs(v)+22)
    let factor=size/(extent*2);x.scale(factor,factor)
    x.globalCompositeOperation="lighten"
    for(let {pts,dx,dy,lo,hi,start,end} of strokePlan(ps)){
      let path=path2([contour(pts)])
      let grad=x.createLinearGradient(lo*dx,lo*dy,hi*dx,hi*dy)
      grad.addColorStop(0,"rgb(0,"+Math.round(255*start)+",0)")
      grad.addColorStop(1,"rgb(0,"+Math.round(255*end)+",0)")
      x.fillStyle=x.strokeStyle=grad;x.lineWidth=8;x.fill(path);x.stroke(path)
    }
    x.globalCompositeOperation="lighter"
    let outline = path2(ps);
    x.strokeStyle = "#0000ff";
    x.lineWidth = 3;
    x.shadowColor = "#0000ff";
    x.shadowBlur = 13;
    x.stroke(outline);
    x.shadowBlur = 4;
    x.stroke(outline);
    tex = new T.CanvasTexture(a);
    tex.offset.set(0.5, 0.5);
    tex.repeat.set(factor / size, factor / size);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    metalCache.set(id, tex);
    if (metalCache.size > 18) {
      let k = metalCache.keys().next().value;
      metalCache.get(k).dispose();
      metalCache.delete(k);
    }
  }
  mat.map = tex;
  mat.bumpMap = bump;
  mat.bumpScale = grain * 0.38;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWrite = { value: write };
    shader.uniforms.uGrain = { value: grain };
    shader.fragmentShader =
      "uniform float uWrite;uniform float uGrain;\n" +
      shader.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
vec3 pat=texture2D(map,vMapUv).rgb;
float face=smoothstep(.08,.82,abs(dot(normalize(vNormal),normalize(vViewPosition))));
float metalNoise=(pat.r-.5)*uGrain;
float writing=1.-smoothstep(.978,1.,uWrite);
float progress=uWrite-pat.g;
float heated=smoothstep(-.01,.02,progress);
float band=exp(-abs(progress+metalNoise*.058)*100.)*writing;
float puddle=smoothstep(-.006,.005,progress)*(1.-smoothstep(.005,.18,progress))*writing;
diffuseColor.rgb *= max(.06,1.+metalNoise*2.75+uGrain*(.12*sin(vMapUv.y*22.+vMapUv.x*9.)+.05*sin(vMapUv.y*217.)));
diffuseColor.rgb *= mix(1.,mix(.005,1.,heated),writing);
totalEmissiveRadiance *= max(.15,1.+metalNoise*2.4)*mix(.43,1.,face);
totalEmissiveRadiance += pat.b*vec3(1.0,.62,.12)*min(1.,emissive.r*1.3)*mix(.15,1.,face);

totalEmissiveRadiance += writing*(vec3(1.,.15,.009)*pat.b*(.48+metalNoise+heated*.92)+vec3(1.,.67,.26)*(band*3.3+pat.b*heated)+vec3(1.,.21,.02)*puddle*.52);
`,
        )
        .replace(
          "#include <opaque_fragment>",
          `
vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
float brush=sin(30.*vMapUv.y+vMapUv.x*5.)*.02+sin(146.*vMapUv.y)*.012;
reflected.y+=brush*uGrain*.35;
float stripe=reflected.y+.46*reflected.x;
float softbox=.055+.61*exp(-pow(abs(stripe+.475)*6.,2.))+.29*exp(-pow(abs(stripe-.08)*13.,2.))+.48*exp(-pow(abs(stripe+.31)*83.,2.));
float polish=1.-smoothstep(.17,.4,roughnessFactor);
float line=reflected.x*.78+reflected.y*.66;
float strip= .48*exp(-pow((abs(line+.11)*11.),2.))+.12*exp(-pow(abs(line+.25)*35.,2.))+.17*exp(-pow(abs(line-.32)*26.,2.));
outgoingLight+=vec3(.83,.94,1.)*polish*metalnessFactor*strip;
outgoingLight+=softbox*metalnessFactor*diffuseColor.rgb*(1.-roughnessFactor)*uGrain*(1.-writing)*vec3(1.,1.16,1.32);
#include <opaque_fragment>
`,
        )
        .replace(
          "#include <metalnessmap_fragment>",
          "#include <metalnessmap_fragment>\nmetalnessFactor*=1.-writing*(1.-heated)*.97;",
        );
  };
}
let pass = new T.Scene(),
  ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
  target;
let shader = new T.ShaderMaterial({
  uniforms: { tex: {}, depthMap: {}, focus: {}, ap: {}, res: {} },
  vertexShader: "varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}",
  fragmentShader: `varying vec2 q;uniform sampler2D tex,depthMap;uniform float focus,ap;uniform vec2 res;
void main(){float z=texture2D(depthMap,q).x;float d=150000./(30000.-z*29995.);float r=z>=.99999?0.:min(26.,abs(d-focus)/max(100.,d)*ap)*res.y/1080.;
vec4 col=texture2D(tex,q);if(r>.25){for(int i=1;i<22;i++){float f=float(i);col+=texture2D(tex,q+vec2(cos(f*2.4),sin(f*2.4))*sqrt(f/22.)*r/res);}col/=22.;}gl_FragColor=col;
#include <colorspace_fragment>
}`,
});
pass.add(new T.Mesh(new T.PlaneGeometry(2, 2), shader));
let pick = [],
  mainCamera;
function render3(c, t, ls, w, h, save, centerTime, occluders=[]) {
  let scene = new T.Scene(),
    camera = cameraFor(c, t),
    tempMaps = [];
  scene.environment = env;
  scene.environmentIntensity = 1.16;
  scene.add(new T.AmbientLight(0xfff7ee, 0.32));
  let shadows = [];
  for (let l of lighting(c,t))
    if (l.type == "light" && visible(l, t)) {
      let point = l.light == "点光源",
        g = (k) => val(l, k, t),
        a = point
          ? new T.PointLight(g("color"), g("intensity") * 400000)
          : new T.DirectionalLight(g("color"), g("intensity"));
      a.position.setFromMatrixPosition(matrix(l, t));
      if (!point) {
        a.target.position.copy(vec(g("target")).applyMatrix4(parentM(l, t)).applyMatrix4(flip));
        scene.add(a.target);
      }
      if (l.cast) {
        a.castShadow = true;
        Object.assign(a.shadow.camera, {
          near: 5,
          far: 6000,
          left: -1300,
          right: 1300,
          top: 1300,
          bottom: -1300,
        });
        a.shadow.camera.updateProjectionMatrix();
        a.shadow.mapSize.setScalar(point ? 512 : 1536);
        a.shadow.bias = -0.0002;
        a.shadow.normalBias = 2;
        shadows.push(a);
      }
      scene.add(a);
    }
  let sampleTime = t,
    stillCam = centerTime == null ? camera : cameraFor(c, centerTime),
    correction = camera.matrixWorld
      .clone()
      .multiply(camera.projectionMatrixInverse)
      .multiply(stillCam.projectionMatrix)
      .multiply(stillCam.matrixWorldInverse);
  for (let l of [...occluders,...ls]) {
    let depthOnly=!ls.includes(l)
    let frozen = centerTime != null && !l.motion,
      t = frozen ? centerTime : sampleTime;
    if(t<l.start||t>=l.end)continue;
    if (l.type == "particle") {
      particles(scene, l, t, frozen ? stillCam : camera);
      if (frozen) scene.children.at(-1).applyMatrix4(correction);
      continue;
    }
    let g = (k) => val(l, k, t),
      geo = geometry(l, t),
      opacity = g("opacity") * 0.01,
      mat = new T.MeshStandardMaterial({
        color: geo.color || g("fill"),
        metalness: g("metal") / 100,
        roughness: Math.max(0.04, g("rough") / 100),
        side: T.DoubleSide,
        transparent: opacity < 1,
        opacity,
        depthWrite: opacity >= 1,
        emissive: g("color"),
        emissiveIntensity: g("emission") * 0.01,
      });
    paintMetal(l, t, geo.raw, mat);
    let geom = meshGeo(l, t, geo);
    if (geo.raw.some((p) => p.opacity != 1) && geom.attributes.position) {
      let uv = geom.attributes.uv,
        count = uv.count,
        colors = new Float32Array(count * 4).fill(1),
        boxes = geo.raw.map(({ pts, opacity }) => {
          let xs = pts.map((p) => p[0]),
            ys = pts.map((p) => p[1]);
          return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), opacity];
        });
      for (let i = 0; i < count; i += 3) {
        let x = (uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3,
          y = -(uv.getY(i) + uv.getY(i + 1) + uv.getY(i + 2)) / 3,
          dist = Infinity,
          v = 1;
        for (let b of boxes) {
          let d = Math.max(b[0] - x, x - b[2], b[1] - y, y - b[3], 0);
          if (d < dist) {
            dist = d;
            v = b[4];
          }
        }
        colors[i * 4 + 3] = colors[i * 4 + 7] = colors[i * 4 + 11] = v;
      }
      geom.setAttribute("color", new T.BufferAttribute(colors, 4));
      mat.vertexColors = true;
      mat.transparent = true;
      mat.alphaTest = 0.001;
      mat.depthWrite = false;
    }
    let screenMask;
    if ((ls.length>1||depthOnly)&&(l.masks.length||l.matte)) {
      screenMask = masks(l, t, c, w, h, new Set([c]));
      let tex = new T.CanvasTexture(screenMask),
        old = mat.onBeforeCompile,
        prior = mat.customProgramCacheKey();
      tempMaps.push(tex);
      mat.transparent = true;
      mat.alphaTest = 0.002;
      mat.customProgramCacheKey = () => prior + "-mask";
      mat.onBeforeCompile = (shader) => {
        old.call(mat, shader);
        shader.uniforms.layerMask = { value: tex };
        shader.uniforms.viewport = { value: new T.Vector2(w, h) };
        shader.fragmentShader =
          "uniform sampler2D layerMask;uniform vec2 viewport;\n" +
          shader.fragmentShader.replace(
            "#include <alphatest_fragment>",
            "diffuseColor.a *= texture2D(layerMask,gl_FragCoord.xy/viewport).a;\n#include <alphatest_fragment>",
          );
      };
    }
    let o = new T.Mesh(geom, mat);
    o.userData.screenMask=screenMask
    if(depthOnly){
      mat.colorWrite=false;mat.depthWrite=true;mat.transparent=false;mat.alphaTest=.995;o.renderOrder=-9
    }
    o.matrixAutoUpdate = false;
    o.matrix.copy(matrix(l, t));
    if (frozen) o.matrix.premultiply(correction);
    o.castShadow = l.cast;
    o.receiveShadow = l.receive;
    o.userData.l = l;
    scene.add(o);
    if (!depthOnly && save && !l.lock && opacity > 0.01) pick.push(o);
  }
  if (gl.width != w || gl.height != h) renderer.setSize(w, h, false);
  if (camera.userData.ap > 0) {
    if (!target || target.width != w || target.height != h) {
      target?.dispose();
      target = new T.WebGLRenderTarget(w, h, { depthTexture: new T.DepthTexture(w, h), samples: 4 });
    }
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    for (let [k, v] of Object.entries({
      tex: target.texture,
      depthMap: target.depthTexture,
      res: new T.Vector2(w, h),
      ...camera.userData,
    }))
      shader.uniforms[k].value = v;
    renderer.render(pass, ortho);
  } else renderer.render(scene, camera);
  scene.traverse((a) => {
    if (a.geometry) {
      a.geometry.dispose();
      a.material.dispose();
    }
  });
  shadows.forEach((a) => a.shadow.dispose());
  tempMaps.forEach((tex) => tex.dispose());
  return gl;
}
function transform2(x, l, t, c) {
  let m = world(l, t).elements,
    s = x.canvas.width / c.w;
  x.setTransform(m[0] * s, m[1] * s, m[4] * s, m[5] * s, m[12] * s, m[13] * s);
}
function copy(a, filter = "none") {
  let b = canvas(a.width, a.height),
    x = ctx(b);
  x.filter = filter;
  x.drawImage(a, 0, 0);
  return b;
}
function effects(a, l, t, c) {
  let s = a.width / c.w;
  for (let f of l.effects)
    if (f.on) {
      let g = (k) => val(l, f.id + k, t);
      if (f.type == "blur") a = copy(a, "blur(" + Math.max(0, g("blur") * s) + "px)");
      if (f.type == "glow") {
        let b = copy(a, "blur(" + Math.max(0, g("glow") * s) + "px) brightness(1.35)"),
          x = ctx(a);
        x.save();
        x.globalCompositeOperation = "screen";
        x.globalAlpha = clamp(g("power") * 0.01);
        x.drawImage(b, 0, 0);
        x.restore();
      }
      if (f.type == "shadow") {
        let b = canvas(a.width, a.height),
          x = ctx(b);
        x.shadowOffsetX = g("x") * s;
        x.shadowOffsetY = g("y") * s;
        x.shadowColor =
          g("color") +
          Math.round(clamp(g("opacity") * 0.01) * 255)
            .toString(16)
            .padStart(2, "0");
        x.shadowBlur = Math.max(0, g("blur") * s);
        x.drawImage(a, 0, 0);
        a = b;
      }
      if (f.type == "hsl")
        a = copy(
          a,
          "hue-rotate(" + g("hue") + "deg) saturate(" + g("sat") + "%) brightness(" + g("bright") + "%)",
        );
    }
  return a;
}
function masks(l, t, c, w, h, stack) {
  let a = canvas(w, h),
    x = ctx(a);
  x.fillStyle = "#fff";
  x.fillRect(0, 0, w, h);
  for (let m of l.masks) {
    let b = canvas(w, h),
      y = ctx(b),
      g = (k) => val(l, m.id + k, t);
    if (!is3(l)) transform2(y, l, t, c);
    else y.scale(w / c.w, h / c.h);
    let p =
      m.type == "path"
        ? flatten(g("path"))
        : m.type == "ellipse"
          ? ellipse(...g("size"))
          : rect(...g("size"));
    if (is3(l)) {
      let cam = cameraFor(c, t),
        mat = matrix(l, t),
        z = val(l, "depth", t) * 0.5,
        [dx, dy] = g("move");
      p = contour(
        p.pts.map(([a, b]) => {
          let v = new V(a + dx, -b - dy, z).applyMatrix4(mat).project(cam);
          return [((1 + v.x) * c.w) / 2, ((1 - v.y) * c.h) / 2];
        }),
      );
    } else y.translate(...g("move"));
    y.filter = "blur(" + Math.max(0, (g("blur") * w) / c.w) + "px)";
    y.fill(path2([p]));
    x.globalCompositeOperation = m.invert ? "destination-out" : "destination-in";
    x.drawImage(b, 0, 0);
  }
  let z = by(l.matte, c);
  if (z && z != l && !stack.has(z)) {
    let b=t>=z.start&&t<z.end?single(c,t,[z],w,h,new Set([...stack,l]),false):canvas(w,h);
    if (l.channel?.includes("亮度")) {
      let y = ctx(b),
        pixels = y.getImageData(0, 0, w, h),
        d = pixels.data;
      for (let i = 0; i < d.length; i += 4)
        d[i + 3] *= (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      y.putImageData(pixels, 0, 0);
    }
    x.globalCompositeOperation = l.channel?.includes("反转") ? "destination-out" : "destination-in";
    x.drawImage(b, 0, 0);
  }
  return a;
}
function single(c, t, ls, w, h, stack, save, centerTime,peers=[]) {
  let l = ls[0],
    a = canvas(w, h),
    x = ctx(a),
    g = (p) => val(l, p, t);
  if (is3(l)) x.drawImage(render3(c, t, ls, w, h, save, centerTime,peers), 0, 0);
  else {
    transform2(x, l, t, c);
    x.globalAlpha = clamp(g("opacity") / 100);
    if (l.type == "comp") {
      let b = comp(l.ref),
        u = sourceTime(l,t);
      if (b && u >= 0 && u <= b.d && !stack.has(b)) {
        let source = render(
          b,
          Math.min(u, b.d - 0.00001),
          Math.round((w * b.w) / c.w),
          Math.round((h * b.h) / c.h),
          stack,
          false,
        );
        if (b.w == c.w && b.h == c.h && world(l, t).equals(new M().makeTranslation(c.w / 2, c.h / 2, 0))) {
          x.resetTransform();
          x.drawImage(source, 0, 0);
        } else x.drawImage(source, -b.w / 2, -b.h / 2, b.w, b.h);
      }
    } else if (l.type == "texture") x.drawImage(design(l, t, w, h), -c.w / 2, -c.h / 2, c.w, c.h);
    else if (["shape", "text","solid"].includes(l.type)) {
      let { paths, color } = geometry(l, t);
      if (g("write") < 100) paths=l.type=="text"?writtenOutlines(paths,g("write")/100):trim(paths,0,g("write"));
      let alphas = new Set(paths.map((p) => p.opacity));
      for (let op of alphas) {
        x.globalAlpha = clamp(g("opacity") * 0.01 * op);
        let path = path2(paths.filter((p) => p.opacity == op));
        x.fillStyle = color || g("fill");
        if (l.filled !== false) x.fill(path, "nonzero");
        if (g("line") > 0) {
          x.lineJoin=x.lineCap="round";x.lineWidth = g("line");
          x.strokeStyle = g("stroke");
          x.stroke(path);
        }
      }
    }
    x.resetTransform();
    x.globalAlpha = 1;
  }
  if (ls.length == 1) {
    a = effects(a, l, t, c);
    if (l.masks.length || l.matte) {
      x = ctx(a);
      x.globalCompositeOperation = "destination-in";
      x.drawImage(masks(l, t, c, w, h, stack), 0, 0);
      x.globalCompositeOperation = "source-over";
    }
  }
  return a;
}
let invisible = ["light", "camera", "field", "null", "sound"];
function render(c, t, w, h, stack = new Set(), save = true) {
  stack = new Set([...stack, c]);
  let a = canvas(w, h),
    x = ctx(a),
    layers = stackAt(c,t).map(z=>z.l).filter((l) => visible(l, t) && !invisible.includes(l.type)).reverse(),
    clean = (l) =>
      is3(l) &&
      (l.type != "particle" || !l.masks.length) &&
      !l.effects.length &&
      !l.matte &&
      ["source-over", "lighter"].includes(l.blend);
  // Neighbouring 3D layers still participate in visibility and shadows
  // when a layer's local effects require a separate color pass.
  const peers=new Map()
  for(let i=0;i<layers.length;){
    if(!is3(layers[i])){i++;continue}
    let run=[];while(i<layers.length&&is3(layers[i]))run.push(layers[i++])
    if(run.length>1&&run.some(z=>!clean(z)))for(let z of run)peers.set(z,run)
  }
  for (let i = 0; i < layers.length; i++) {
    let l = layers[i];
    if (l.type == "adjust") {
      let b = effects(copy(a), l, t, c),
        m = masks(l, t, c, w, h, stack),
        y = ctx(b);
      y.globalCompositeOperation = "destination-in";
      y.drawImage(m, 0, 0);
      x.globalAlpha = clamp(val(l, "opacity", t) * 0.01);
      x.globalCompositeOperation = "destination-out";
      x.drawImage(m, 0, 0);
      x.globalCompositeOperation = "lighter";
      x.drawImage(b, 0, 0);
      x.globalAlpha = 1;
      x.globalCompositeOperation = "source-over";
      continue;
    }
    let ls = [l];
    if (clean(l)) while (layers[i + 1] && clean(layers[i + 1])) ls.push(layers[++i]);
    let other=(peers.get(l)||[]).filter(z=>!ls.includes(z)&&z.type!="particle"&&val(z,"opacity",t)>=99.99)
    let b;
    if (ls.some((l) => l.motion) && c.blur && c.angle > 0) {
      let sum = new Uint32Array(w * h * 4),
        y = ctx((b = canvas(w, h))),
        data = y.createImageData(w, h);
      for (let j = 0; j < 8; j++) {
        let u = t + (c.phase + (c.angle * (j + 0.5)) / 8) / 360 / c.fps;
        if (ls.length == 1 && !visible(l, u)) continue;
        let sample = ctx(single(c, u, ls, w, h, stack, save && j == 4, t,other)).getImageData(0, 0, w, h).data;

        for (let i = 0; i < sample.length; i += 4) {
          let z = sample[i + 3];
          sum[i] += sample[i] * z;
          sum[i + 1] += sample[i + 1] * z;
          sum[i + 2] += sample[i + 2] * z;
          sum[i + 3] += z;
        }
      }
      for (let i = 0; i < sum.length; i += 4) {
        let a = sum[i + 3];
        if (a) {
          data.data[i] = sum[i] / a;
          data.data[i + 1] = sum[i + 1] / a;
          data.data[i + 2] = sum[i + 2] / a;
          data.data[i + 3] = a / 8;
        }
      }
      y.putImageData(data, 0, 0);
    } else b = single(c,t,ls,w,h,stack,save,undefined,other);
    x.globalCompositeOperation = ls.length > 1 ? "source-over" : l.blend;
    x.drawImage(b, 0, 0);
  }
  return a;
}
function draw() {
  pick = [];
  mainCamera = cameraFor(C, time);
  let r = screen.getBoundingClientRect(),
    w = Math.max(8, Math.round(((r.width * devicePixelRatio) / zoom) * ratio)),
    h = Math.max(8, Math.round((w * C.h) / C.w)),
    img = render(C, time, w, h);
  present(img);
  guides();
  let thumb = $("#thumb");
  if (thumb) ctx(thumb).drawImage(img, 0, 0, thumb.width, thumb.height);
}
