/* Scene assembly, camera viewpoints, deterministic tour and frame-export API. */
(function () {
  'use strict';
  const B = window.BD;
  const TOUR_DURATION = 58;
  const stage = document.getElementById('stage');
  const boot = document.getElementById('boot');
  const errorBox = document.getElementById('error');

  function fail(message) {
    errorBox.textContent = message; errorBox.classList.add('show'); boot.classList.add('done');
    console.error(message);
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  } catch (e) {
    fail('无法初始化 WebGL。请使用启用硬件加速的 Chrome 打开本作品。'); return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('tabindex', '0');
  renderer.domElement.setAttribute('aria-label', '可拖拽旋转、滚轮缩放的机甲三维场景');
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050b12);
  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, .35, 1900);
  camera.position.set(82, 8.5, 122);

  try { scene.environment = B.makeEnvMap(renderer); } catch (e) { console.warn('Environment map unavailable', e); }
  const materials = B.makeMaterials();
  const mech = B.buildBreakerDelta(materials);
  scene.add(mech.group);
  const env = B.buildEnvironment(scene, renderer, mech, materials);

  /* ——— Post processing: restrained bloom, cool grade, vignette and fine film grain ——— */
  const composer = new THREE.EffectComposer(renderer);
  composer.addPass(new THREE.RenderPass(scene, camera));
  const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), .46, .62, .82);
  composer.addPass(bloom);
  const finalPass = new THREE.ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) }
    },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uResolution; varying vec2 vUv;',
      'float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',
      'void main(){ vec2 uv=vUv; vec2 d=uv-.5; float r2=dot(d,d);',
      'vec2 off=d*r2*.0017; vec3 col;',
      'col.r=texture2D(tDiffuse,uv+off).r; col.g=texture2D(tDiffuse,uv).g; col.b=texture2D(tDiffuse,uv-off).b;',
      'col*=vec3(.94,1.01,1.055); col+=vec3(.012,.019,.026);',
      'float vig=1.-smoothstep(.18,.78,r2)*.48; col*=vig;',
      'float grain=hash(uv*uResolution+fract(uTime)*173.)-.5; col+=grain*.018;',
      'col=pow(max(col,0.),vec3(.97)); gl_FragColor=vec4(col,1.); }'
    ].join('\n')
  });
  composer.addPass(finalPass);

  /* ——— Viewpoints ——— */
  const views = [
    { name: '全景', en: 'PANORAMA', pos: [82, 8.5, 122], target: [0, 35, 0], fov: 48, min: 42, max: 310, phi: [.32, 1.82] },
    { name: '头部与护领', en: 'HEAD', pos: [15, 68.5, 23], target: [0, 67, 2.2], fov: 42, min: 9, max: 70, phi: [.35, 2.25] },
    { name: '核动力炉', en: 'REACTOR', pos: [11, 60.5, 25], target: [0, 59, 4.8], fov: 40, min: 10, max: 65, phi: [.45, 2.25] },
    { name: '右臂与手', en: 'RIGHT ARM', pos: [-42, 41, 34], target: [-17.5, 39.5, 3], fov: 48, min: 12, max: 85, phi: [.35, 2.35] },
    { name: '左臂与链锯剑', en: 'CHAINSAW', pos: [54, 24, 44], target: [30, 20.5, 13], fov: 50, min: 12, max: 105, phi: [.28, 1.62] },
    { name: '肩甲与翼板', en: 'SHOULDER', pos: [34, 74, 33], target: [10.5, 65.2, -.8], fov: 44, min: 13, max: 85, phi: [.25, 2.2] },
    { name: '背部', en: 'DORSAL', pos: [48, 60, -88], target: [0, 54, -4], fov: 46, min: 24, max: 145, phi: [.35, 2.25] },
    { name: '腰腹与骨盆', en: 'WAIST', pos: [27, 49, 40], target: [0, 46.5, 1.8], fov: 43, min: 14, max: 85, phi: [.4, 2.2] },
    { name: '腿部与海浪', en: 'LEGS', pos: [34, 8, 52], target: [0, 14, 2.5], fov: 48, min: 18, max: 110, phi: [.45, 1.82] },
    { name: '港口', en: 'HARBOR', pos: [175, 82, 120], target: [-45, 24, -180], fov: 52, min: 80, max: 430, phi: [.25, 1.5] },
    { name: '直升机视角', en: 'AERIAL', pos: [118, 148, 168], target: [0, 29, -25], fov: 50, min: 75, max: 430, phi: [.18, 1.42] }
  ];

  const viewList = document.getElementById('view-list');
  const readout = document.getElementById('view-readout');
  views.forEach(function (v, i) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'view-btn' + (i === 0 ? ' active' : '');
    btn.innerHTML = '<span class="num">' + String(i + 1).padStart(2, '0') + '</span><span class="name">' + v.name + '</span>';
    btn.title = v.name + ' · ' + (i < 9 ? String(i + 1) : i === 9 ? '0' : '–');
    btn.addEventListener('click', function () { setView(i); });
    viewList.appendChild(btn);
  });

  const orbit = { target: new THREE.Vector3(), desiredTarget: new THREE.Vector3(), radius: 100, desiredRadius: 100, theta: 0, desiredTheta: 0, phi: 1, desiredPhi: 1, min: 20, max: 300, phiMin: .2, phiMax: 1.55 };
  let currentView = 0, fly = null, dragging = false, pointerX = 0, pointerY = 0;
  let normalTime = 0, lastNow = performance.now(), tourPlaying = false, tourStart = 0;
  let exportState = null, renderingExport = false;

  function syncOrbitFromCamera() {
    orbit.target.copy(camera.userData.lookTarget || new THREE.Vector3(0, 35, 0));
    orbit.desiredTarget.copy(orbit.target);
    const off = camera.position.clone().sub(orbit.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    orbit.radius = orbit.desiredRadius = sph.radius;
    orbit.theta = orbit.desiredTheta = sph.theta;
    orbit.phi = orbit.desiredPhi = sph.phi;
    const v = views[currentView];
    orbit.min = v.min; orbit.max = v.max; orbit.phiMin = v.phi[0]; orbit.phiMax = v.phi[1];
  }

  function updateReadout(i) {
    readout.innerHTML = '<b>' + String(i + 1).padStart(2, '0') + '</b><span>' + views[i].name + '</span>';
    Array.from(viewList.children).forEach(function (b, j) { b.classList.toggle('active', j === i); });
  }

  function setView(i, instant) {
    if (exportState) return;
    if (tourPlaying) stopTour(false);
    currentView = (i + views.length) % views.length;
    const v = views[currentView];
    updateReadout(currentView);
    const endPos = new THREE.Vector3().fromArray(v.pos);
    const endTarget = new THREE.Vector3().fromArray(v.target);
    if (instant) {
      camera.position.copy(endPos); camera.fov = v.fov; camera.updateProjectionMatrix();
      camera.userData.lookTarget = endTarget.clone(); camera.lookAt(endTarget); syncOrbitFromCamera();
      fly = null;
    } else {
      fly = {
        start: performance.now(), duration: 1650,
        fromPos: camera.position.clone(), toPos: endPos,
        fromTarget: (camera.userData.lookTarget || orbit.target).clone(), toTarget: endTarget,
        fromFov: camera.fov, toFov: v.fov
      };
    }
  }

  function updateFly(now) {
    if (!fly) return;
    const raw = Math.min(1, (now - fly.start) / fly.duration);
    const k = raw < .5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
    camera.position.lerpVectors(fly.fromPos, fly.toPos, k);
    const target = new THREE.Vector3().lerpVectors(fly.fromTarget, fly.toTarget, k);
    camera.userData.lookTarget = target.clone(); camera.lookAt(target);
    camera.fov = fly.fromFov + (fly.toFov - fly.fromFov) * k; camera.updateProjectionMatrix();
    if (raw >= 1) { fly = null; syncOrbitFromCamera(); }
  }

  function collideCamera(pos) {
    let ground = pos.z < -61 ? 5.4 : 2.35;
    pos.y = Math.max(pos.y, ground);
    const boxes = mech.colliders.concat(env.colliders);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i], pad = 1.1;
        if (pos.x > b.min.x - pad && pos.x < b.max.x + pad && pos.y > b.min.y - pad && pos.y < b.max.y + pad && pos.z > b.min.z - pad && pos.z < b.max.z + pad) {
          const distances = [
            { d: Math.abs(pos.x - (b.min.x - pad)), axis: 'x', value: b.min.x - pad },
            { d: Math.abs(pos.x - (b.max.x + pad)), axis: 'x', value: b.max.x + pad },
            { d: Math.abs(pos.y - (b.min.y - pad)), axis: 'y', value: b.min.y - pad },
            { d: Math.abs(pos.y - (b.max.y + pad)), axis: 'y', value: b.max.y + pad },
            { d: Math.abs(pos.z - (b.min.z - pad)), axis: 'z', value: b.min.z - pad },
            { d: Math.abs(pos.z - (b.max.z + pad)), axis: 'z', value: b.max.z + pad }
          ].filter(function (c) { return c.axis !== 'y' || c.value >= ground; }).sort(function (a, c) { return a.d - c.d; });
          if (distances.length) pos[distances[0].axis] = distances[0].value;
        }
      }
    }
    ground = pos.z < -61 ? 5.4 : 2.35;
    pos.y = Math.max(pos.y, ground);
    return pos;
  }

  function updateOrbit(dt) {
    if (fly || tourPlaying || exportState) return;
    const damp = 1 - Math.exp(-dt * 10);
    orbit.theta += (orbit.desiredTheta - orbit.theta) * damp;
    orbit.phi += (orbit.desiredPhi - orbit.phi) * damp;
    orbit.radius += (orbit.desiredRadius - orbit.radius) * damp;
    orbit.target.lerp(orbit.desiredTarget, damp);
    const sph = new THREE.Spherical(orbit.radius, orbit.phi, orbit.theta);
    const pos = new THREE.Vector3().setFromSpherical(sph).add(orbit.target);
    collideCamera(pos);
    camera.position.copy(pos);
    camera.userData.lookTarget = orbit.target.clone();
    camera.lookAt(orbit.target);
  }

  const canvas = renderer.domElement;
  window.addEventListener('pointerdown', function () { B.AudioEngine.ensure(); }, { passive: true });
  canvas.addEventListener('pointerdown', function (e) {
    B.AudioEngine.ensure();
    if (e.button !== 0) return;
    if (tourPlaying) { stopTour(); return; }
    fly = null; dragging = true; pointerX = e.clientX; pointerY = e.clientY;
    canvas.classList.add('dragging'); canvas.setPointerCapture(e.pointerId);
    document.getElementById('drag-hint').classList.remove('show');
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    const dx = e.clientX - pointerX, dy = e.clientY - pointerY;
    pointerX = e.clientX; pointerY = e.clientY;
    orbit.desiredTheta -= dx * .0052;
    orbit.desiredPhi = Math.max(orbit.phiMin, Math.min(orbit.phiMax, orbit.desiredPhi - dy * .0045));
  });
  function endDrag(e) {
    dragging = false; canvas.classList.remove('dragging');
    if (e && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault(); B.AudioEngine.ensure();
    if (tourPlaying) return;
    fly = null;
    orbit.desiredRadius = Math.max(orbit.min, Math.min(orbit.max, orbit.desiredRadius * Math.exp(e.deltaY * .001)));
  }, { passive: false });
  canvas.addEventListener('dblclick', function () { setView(currentView); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* ——— Fourteen-shot, 58 second camera score ——— */
  const shots = [
    { d: 4.0, a: [115, 3.2, 210], b: [76, 6.0, 145], ta: [0, 33, 0], tb: [0, 38, 0], fa: 51, fb: 49 },
    { d: 4.5, a: [27, 3.8, 61], b: [20, 11, 54], ta: [0, 5, 0], tb: [0, 67, 2], fa: 52, fb: 47 },
    { d: 3.5, a: [14, 68, 22], b: [-10, 69, 24], ta: [0, 67, 2], tb: [0, 67.4, 2.2], fa: 41, fb: 40 },
    { d: 4.0, a: [36, 72, 28], b: [23, 69, 35], ta: [11, 64, 0], tb: [5, 65, -1], fa: 46, fb: 43 },
    { d: 4.5, a: [17, 62, 31], b: [7, 59.5, 19], ta: [0, 59, 4.5], tb: [0, 59, 5.0], fa: 42, fb: 37 },
    { d: 4.0, a: [-34, 55, 27], b: [-42, 40, 24], ta: [-16, 51, 1], tb: [-18, 36, 4], fa: 45, fb: 43 },
    { d: 5.0, a: [50, 35, 32], b: [47, 12, 33], ta: [29, 27, 11], tb: [38, 10, 18], fa: 46, fb: 44 },
    { d: 5.0, a: [52, 63, -82], b: [-38, 61, -90], ta: [0, 55, -4], tb: [0, 55, -4], fa: 47, fb: 47 },
    { d: 4.0, a: [27, 52, 30], b: [-25, 50, 29], ta: [0, 47, 1], tb: [0, 47, 1], fa: 45, fb: 45 },
    { d: 5.0, a: [31, 6.5, 50], b: [24, 5.5, 40], ta: [0, 13, 2], tb: [0, 12, 2], fa: 51, fb: 49 },
    { d: 4.0, a: [115, 132, 150], b: [82, 116, 118], ta: [0, 29, -28], tb: [0, 32, -20], fa: 53, fb: 50 },
    { d: 3.5, a: [-119, 14, -103], b: [-126, 10, -116], ta: [0, 42, 2], tb: [0, 44, 3], fa: 54, fb: 51 },
    { d: 3.5, a: [75, 10, 120], b: [60, 14, 135], ta: [0, 37, 0], tb: [0, 37, 0], fa: 52, fb: 52 },
    { d: 3.5, a: [60, 14, 135], b: [35, 18, 170], ta: [0, 35, 0], tb: [0, 35, 0], fa: 50, fb: 50 }
  ];
  let shotStart = 0;
  shots.forEach(function (s) { s.start = shotStart; shotStart += s.d; });

  function cameraAt(t) {
    t = Math.max(0, Math.min(TOUR_DURATION - .00001, t));
    let shot = shots[shots.length - 1];
    for (let i = 0; i < shots.length; i++) if (t >= shots[i].start && t < shots[i].start + shots[i].d) { shot = shots[i]; break; }
    let u = (t - shot.start) / shot.d;
    if (shot === shots[shots.length - 1]) u = 1 - Math.pow(1 - u, 1.35);
    const position = new THREE.Vector3().fromArray(shot.a).lerp(new THREE.Vector3().fromArray(shot.b), u);
    const target = new THREE.Vector3().fromArray(shot.ta).lerp(new THREE.Vector3().fromArray(shot.tb), u);
    return { position: position, target: target, fov: shot.fa + (shot.fb - shot.fa) * u, shot: shot };
  }

  function tourState(t) {
    let flash = 0, wave = 0, wind = 0;
    if (t >= 12 && t < 15.8) wind = Math.sin((t - 12) / 3.8 * Math.PI);
    if (t >= 39 && t < 44.2) wave = Math.sin((t - 39) / 5.2 * Math.PI);
    if (t >= 52 && t < 54.4) {
      const x = t - 52;
      flash = x < .12 ? 1 : x < .24 ? .12 : x < .38 ? .72 : Math.exp(-(x - .38) * 1.7) * .48;
    }
    return { flash: flash, wave: wave, wind: wind };
  }

  function normalState(t) {
    const x = t % 48;
    let flash = 0, wave = 0, wind = 0;
    if (x >= 7 && x < 10.5) {
      const k = x - 7;
      flash = k < .12 ? 1 : k < .24 ? .08 : k < .38 ? .62 : Math.exp(-(k - .38) * 1.45) * .42;
    }
    if (x >= 22 && x < 27.2) wave = Math.sin((x - 22) / 5.2 * Math.PI);
    if (x >= 35 && x < 39) wind = Math.sin((x - 35) / 4 * Math.PI);
    return { flash: flash, wave: wave, wind: wind };
  }

  function applyCamera(cam) {
    camera.position.copy(cam.position); camera.fov = cam.fov; camera.updateProjectionMatrix();
    camera.userData.lookTarget = cam.target.clone(); camera.lookAt(cam.target);
  }

  function renderScene(t, state, cam) {
    if (cam) applyCamera(cam);
    env.update(t, camera, state);
    finalPass.uniforms.uTime.value = t;
    composer.render();
  }

  function startTour() {
    if (exportState) return;
    B.AudioEngine.ensure();
    tourPlaying = true; tourStart = performance.now(); document.body.classList.add('cinema');
    document.getElementById('drag-hint').classList.remove('show');
  }
  function stopTour(restore) {
    tourPlaying = false; document.body.classList.remove('cinema');
    if (restore !== false) setView(currentView);
  }
  document.getElementById('tour-btn').addEventListener('click', startTour);

  /* ——— Keyboard ——— */
  window.addEventListener('keydown', function (e) {
    B.AudioEngine.ensure();
    if (e.key === 'Escape') { if (tourPlaying) stopTour(); return; }
    if (exportState) return;
    if (e.key.toLowerCase() === 't') { if (tourPlaying) stopTour(); else startTour(); return; }
    if (tourPlaying) return;
    if (/^[1-9]$/.test(e.key)) setView(parseInt(e.key, 10) - 1);
    else if (e.key === '0') setView(9);
    else if (e.key === '-' || e.key === '_') setView(10);
    else if (e.key === 'ArrowRight') setView(currentView + 1);
    else if (e.key === 'ArrowLeft') setView(currentView - 1);
    else if (e.key === 'Home') setView(currentView);
  });

  /* ——— Resize ——— */
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
    finalPass.uniforms.uResolution.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
  }
  window.addEventListener('resize', resize);

  /* ——— Export API ——— */
  const helicopterPositions = env.helicopters.map(function (h) { return h.base.clone(); });
  const reactorPosition = new THREE.Vector3(0, 59, 7);
  window.videoExport = {
    runs: ['tour'],
    begin: async function (run, options) {
      if (run !== 'tour') throw new Error('Unknown export run: ' + run);
      const fps = options && options.fps ? options.fps : 60;
      if (fps !== 3 && fps !== 60) throw new Error('fps must be 3 or 60');
      tourPlaying = false; document.body.classList.add('cinema');
      exportState = { fps: fps, frames: Math.round(TOUR_DURATION * fps), time: 0 };
      normalTime = 0;
      renderScene(0, tourState(0), cameraAt(0));
      return { frames: exportState.frames };
    },
    frame: async function (i) {
      if (!exportState) throw new Error('Call begin() before frame()');
      const frame = Math.max(0, Math.min(exportState.frames - 1, Math.floor(i)));
      exportState.time = frame / exportState.fps;
      renderingExport = true;
      renderScene(exportState.time, tourState(exportState.time), cameraAt(exportState.time));
      await new Promise(function (resolve) { requestAnimationFrame(resolve); });
      renderingExport = false;
    },
    audio: async function () {
      if (!exportState) throw new Error('Call begin() before audio()');
      return B.AudioEngine.renderTour(TOUR_DURATION, cameraAt, helicopterPositions, reactorPosition);
    },
    end: function () {
      exportState = null; renderingExport = false; document.body.classList.remove('cinema');
      normalTime = 0; setView(currentView);
    }
  };

  /* ——— Main loop ——— */
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(.05, (now - lastNow) / 1000); lastNow = now;
    if (exportState || renderingExport) return;
    if (tourPlaying) {
      const t = (now - tourStart) / 1000;
      if (t >= TOUR_DURATION) { stopTour(); return; }
      renderScene(t, tourState(t), cameraAt(t));
      B.AudioEngine.update(t, camera, tourState(t), helicopterPositions, reactorPosition);
    } else {
      normalTime += dt;
      updateFly(now); updateOrbit(dt);
      const state = normalState(normalTime);
      renderScene(normalTime, state, null);
      B.AudioEngine.update(normalTime, camera, state, helicopterPositions, reactorPosition);
    }
  }

  setView(0, true);
  resize();
  renderScene(0, normalState(0), null);
  requestAnimationFrame(function () {
    boot.classList.add('done');
    setTimeout(function () { document.getElementById('drag-hint').classList.add('show'); }, 500);
    setTimeout(function () { document.getElementById('drag-hint').classList.remove('show'); }, 7000);
  });
  requestAnimationFrame(animate);

  window.__BD_DEBUG = {
    scene: scene, camera: camera, renderer: renderer, mech: mech, env: env,
    views: views, setView: setView, cameraAt: cameraAt, tourState: tourState,
    get exportState() { return exportState; }, get tourPlaying() { return tourPlaying; },
    stats: function () { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; }
  };
})();
