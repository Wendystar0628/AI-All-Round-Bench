'use strict';
/* 远景层：海面尽头一段更长的防波堤（带小灯塔与消波块）、朦胧岛影、淡雾带，
   以及在远堤前缓缓驶过的渔船。全部向雾色淡出，使纵深呈现
   “近景底座 → 泊位与灯塔 → 远堤 → 海天一线” 的层次。放在 FX 层，不参与轮廓线。 */
const DISTANT = { boat: null };

function distMat(o = {}) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, side: THREE.DoubleSide, vertexColors: true, fog: false,
    uniforms: {
      uFog: U.uFogCol, uSunDirW: U.uSunDirW, uSun: U.uSun, uTime: U.uTime,
      uHaze: { value: o.haze !== undefined ? o.haze : 0.6 },
      uY0: { value: o.y0 !== undefined ? o.y0 : -0.4 }, uY1: { value: o.y1 !== undefined ? o.y1 : 0.7 },
      uDark: { value: 0 }
    },
    vertexShader: `varying vec3 vC; varying float vY; varying vec3 vN;
      void main(){ vC=color; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vY=w.y; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uFog; uniform vec3 uSunDirW; uniform float uSun; uniform float uHaze; uniform float uY0; uniform float uY1; uniform float uDark; varying vec3 vC; varying float vY; varying vec3 vN;
      void main(){
        vec3 n=normalize(vN);
        float l=dot(n,normalize(uSunDirW));
        float b = l>0.55 ? 1.0 : (l>0.0 ? 0.93 : 0.84);           // 两阶平涂
        vec3 col = vC*b;
        float hz = clamp(uHaze + (1.0-smoothstep(uY0, uY1, vY))*0.25, 0., 0.97);
        col = mix(col, uFog*vec3(0.97,1.0,1.0), hz);
        col *= mix(1.0, 0.72, uDark*0.55);
        float a = smoothstep(uY0, uY1, vY);
        gl_FragColor = vec4(col, a);
      }`
  });
}

function mistBand(w, h, seed, a, px, py, pz, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: U.uTime, uSeed: { value: seed }, uA: { value: a }, uFog: U.uFogCol },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform float uTime; uniform float uSeed; uniform float uA; uniform vec3 uFog; varying vec2 vUv;
      float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y); }
      void main(){
        float t = uTime*0.010;
        float n = vn(vec2(vUv.x*9.0 + t*10.0 + uSeed, vUv.y*2.0)) * 0.6 + vn(vec2(vUv.x*21.0 - t*14.0 + uSeed*3.0, vUv.y*4.0)) * 0.4;
        float edge = smoothstep(0.0,0.25,vUv.x)*smoothstep(1.0,0.75,vUv.x)*smoothstep(0.0,0.5,vUv.y)*smoothstep(1.0,0.5,vUv.y);
        float m = n*edge;
        float a = step(0.30,m)*0.5 + step(0.44,m)*0.5;
        gl_FragColor = vec4(uFog, a*uA);
      }`
  }));
  m.position.set(px, py, pz); m.rotation.y = ry; m.layers.set(LAYER.FX); m.renderOrder = 4;
  return m;
}

function buildDistant(scene) {
  const SEA = 0.0;
  const place = (geo, mat, x, z, ry, order) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, SEA, z); m.rotation.y = ry; m.layers.set(LAYER.FX); m.renderOrder = order; m.castShadow = false; m.receiveShadow = false; scene.add(m); return m; };
  const dir = new V3(-0.58, 0, -0.81), tan = new V3(0.81, 0, -0.58);
  const ang = Math.atan2(0.58, 0.81);       // 局部 +x 对齐 tan

  /* ---- 朦胧岛影：两层低矮的岬角 ---- */
  const hill = (P, cx, cz, w, h, d, col) => {
    P.sph(1, [cx, -0.2, cz], col, [w, h, d], 18, 8);
  };
  const Pi1 = new Parts(); Pi1.jit = 0.02;
  hill(Pi1, -84, -34, 18, 6.0, 9, '#9dbdc1'); hill(Pi1, -73, -42, 12, 4.4, 7, '#a7c5c8');
  hill(Pi1, -52, -86, 22, 5.2, 8, '#a2c1c5'); hill(Pi1, -36, -92, 11, 3.6, 7, '#a9c8cb');
  hill(Pi1, 22, -92, 16, 4.2, 8, '#a4c3c7');
  place(Pi1.build(), distMat({ haze: 0.78, y0: -0.2, y1: 2.8 }), 0, 0, 0, -46);

  /* ---- 远堤：一段比近处防波堤更长的混凝土堤，堤头立着小灯塔 ---- */
  const P = new Parts(); P.jit = 0.02;
  const L = 64, hl = L / 2;
  P.box(L, 1.9, 2.5, [0, 0.35, 0], '#cdd9d6');
  P.box(L + 0.4, 0.2, 2.7, [0, 1.38, 0], '#bccbc8');
  P.box(L, 0.55, 0.34, [0, 1.75, -1.05], '#c3d1ce');                       // 外侧胸墙
  for (let x = -hl + 1.2; x < hl - 2; x += 2.6) P.box(0.34, 0.5, 0.5, [x, 1.72, 0.9], '#b3c4c1');   // 港侧护栏墩
  for (let x = -hl + 2; x < hl - 3; x += 7.4) { P.rod([x, 1.45, 0.8], [x, 3.0, 0.8], 0.05, '#7f9a9c', 5); P.sph(0.2, [x, 3.15, 0.8], '#f1f1e4', null, 6, 5); }  // 灯杆
  // 外侧消波块与护脚石
  for (let i = 0; i < 46; i++) {
    const x = -hl + 0.6 + i * (L - 1.2) / 45 + rnd(-0.3, 0.3), r = rnd(0.55, 0.95);
    P.sph(r, [x, -0.1 + rnd(-0.1, 0.2), -1.9 - rnd(0, 0.5)], pick(['#c3d2d0', '#b5c6c4', '#ccd9d6']), [1.0, 0.8, 0.9], 6, 5);
    if (i % 2) P.sph(r * 0.75, [x + 0.5, 0.6 + rnd(0, 0.3), -1.65], '#c7d5d2', [1, 0.8, 0.9], 6, 5);
  }
  for (let i = 0; i < 30; i++) { const x = -hl + 1 + i * (L - 2) / 29 + rnd(-0.4, 0.4); P.sph(rnd(0.35, 0.6), [x, -0.15, 1.65 + rnd(0, 0.35)], '#b0c2c0', [1.1, 0.7, 1], 6, 5); }
  // 堤头：加宽的平台 + 小灯塔
  P.box(6.0, 1.9, 5.4, [hl + 2.2, 0.35, 0], '#d3dedb'); P.box(6.2, 0.2, 5.6, [hl + 2.2, 1.38, 0], '#c2d0cd');
  P.cyl(0.62, 0.78, 1.3, 10, [hl + 2.6, 2.1, 0], '#f2f4ef'); P.cyl(0.54, 0.62, 1.3, 10, [hl + 2.6, 3.35, 0], '#d9453a');
  P.cyl(0.46, 0.54, 1.2, 10, [hl + 2.6, 4.55, 0], '#f2f4ef'); P.cyl(0.62, 0.62, 0.12, 10, [hl + 2.6, 5.2, 0], '#6a7f82');
  P.cyl(0.36, 0.36, 0.55, 10, [hl + 2.6, 5.55, 0], '#ffe9b0'); P.cone(0.55, 0.5, 10, [hl + 2.6, 6.1, 0], '#d9453a');
  // 另一端：小红色航标
  P.cyl(0.18, 0.24, 1.3, 8, [-hl - 0.4, 2.0, 0.2], '#d9453a'); P.sph(0.2, [-hl - 0.4, 2.8, 0.2], '#f2e8c0', null, 6, 5);
  const bw = place(P.build(), distMat({ haze: 0.60, y0: -0.3, y1: 1.1 }), -32.5, -45.4, ang, -45);

  /* ---- 第二道更远的堤：只露出淡淡一线 ---- */
  const P2 = new Parts(); P2.jit = 0.02;
  P2.box(46, 1.4, 2.0, [0, 0.2, 0], '#bcd0d0'); P2.box(46.4, 0.16, 2.2, [0, 0.98, 0], '#aec4c5');
  for (let i = 0; i < 22; i++) P2.sph(rnd(0.5, 0.8), [-22 + i * 2.1 + rnd(-0.3, 0.3), -0.1, -1.6], '#b3c8c8', [1, 0.8, 0.9], 6, 5);
  P2.cyl(0.4, 0.5, 2.2, 8, [-22.5, 1.9, 0], '#e7eeea'); P2.sph(0.36, [-22.5, 3.15, 0], '#f2e8c0', null, 6, 5);
  const ang2 = Math.atan2(0.1, 0.99);
  place(P2.build(), distMat({ haze: 0.76, y0: -0.3, y1: 1.0 }), -10, -80, 0.35 + ang2 - 0.1, -47);

  /* ---- 淡雾带：让堤脚沉入雾里 ---- */
  scene.add(mistBand(78, 3.6, 2.0, 0.34, -32.5, 0.6, -43.0, ang));
  scene.add(mistBand(70, 4.2, 6.0, 0.28, -38, 1.0, -52, ang));
  scene.add(mistBand(60, 4.0, 9.0, 0.26, -20, 0.8, -78, ang + 0.2));

  /* ---- 远堤前缓缓驶过的渔船 ---- */
  const B = new Parts(); B.jit = 0.02;
  B.box(0.9, 0.5, 2.8, [0, 0.0, 0], '#e6efee'); B.box(0.86, 0.14, 2.8, [0, -0.2, 0], '#3f6f7a');
  B.cone(0.45, 0.8, 4, [0, 0.0, 1.8], '#e6efee', [Math.PI / 2, Math.PI / 4, 0]);
  B.box(0.72, 0.62, 0.9, [0, 0.55, -0.45], '#f3f6f3'); B.box(0.8, 0.07, 1.0, [0, 0.9, -0.45], '#d0ddda');
  B.rod([0, 0.9, -0.2], [0, 1.85, -0.2], 0.04, '#97aaaa', 5);
  const bm = new THREE.Mesh(B.build(), distMat({ haze: 0.5, y0: -0.3, y1: 0.0 }));
  const bg = new THREE.Group(); bg.add(bm); bg.layers.set(LAYER.FX); bm.layers.set(LAYER.FX); bm.renderOrder = -44;
  // 浅色航迹
  const wk = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uFog: U.uFogCol },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 uFog; varying vec2 vUv; void main(){ float w=abs(vUv.x-0.5)*2.0; float a=(1.0-vUv.y)*smoothstep(1.0,0.2,w*(0.35+vUv.y*1.4))*0.8; gl_FragColor=vec4(mix(vec3(1.0),uFog,0.15), clamp(a,0.,1.)); }`
  }));
  wk.rotation.x = -Math.PI / 2; wk.scale.set(2.6, 9, 1); wk.position.set(0, 0.03, -5.4); wk.layers.set(LAYER.FX); wk.renderOrder = -43; bg.add(wk);
  scene.add(bg);
  const along = tan.clone(), base = new V3(-32.5, 0, -42.2);
  const mats = []; scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.uHaze) mats.push(o.material); });
  DISTANT.boat = { g: bg, u: 0.2, dir: 1, speed: 0.012, wait: 0 };
  Systems.push((dt, t) => {
    for (const m of mats) m.uniforms.uDark.value = Env.dark;
    const b = DISTANT.boat;
    if (b.wait > 0) { b.wait -= dt; bg.visible = false; return; }
    bg.visible = true;
    b.u += dt * b.speed * b.dir;
    if (b.u > 1.0 || b.u < 0.0) { b.dir *= -1; b.u = clamp(b.u, 0, 1); b.wait = 40; return; }
    const s = lerp(-27, 27, b.u);
    bg.position.set(base.x + along.x * s, SEA + Math.sin(t * 0.9) * 0.03, base.z + along.z * s);
    bg.rotation.y = ang + (b.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    bg.rotation.z = Math.sin(t * 0.7) * 0.015;
  });
}
