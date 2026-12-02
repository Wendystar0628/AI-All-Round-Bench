(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const VIEWS = [
    { name: '全景', jp: 'ぜんこく', target: [0, 2.2, 0], theta: .62, phi: .92, radius: 54, minR: 32, maxR: 82, minPhi: .35, maxPhi: 1.46 },
    { name: '底座剖面', jp: 'だんち', target: [0, -.8, 13.8], theta: .02, phi: 1.53, radius: 18, minR: 10, maxR: 29, minTheta: -.6, maxTheta: .6, minPhi: 1.22, maxPhi: 1.64 },
    { name: '鸟居与参道', jp: 'とりい', target: [8.5, 2.9, 5.4], theta: .12, phi: 1.18, radius: 21, minR: 10, maxR: 33, minPhi: .62, maxPhi: 1.5 },
    { name: '手水舍', jp: 'てみずや', target: [2.0, 4.45, -7.1], theta: .15, phi: 1.22, radius: 11.5, minR: 5.5, maxR: 18, minTheta: -.45, maxTheta: .75, minPhi: .72, maxPhi: 1.43 },
    { name: '社殿', jp: 'ほこでん', target: [8.5, 4.7, -9.8], theta: .18, phi: 1.3, radius: 20, minR: 9, maxR: 29, minTheta: -.8, maxTheta: .95, minPhi: .72, maxPhi: 1.48 },
    { name: '稻荷小祠', jp: 'いなり', target: [14.0, 2.8, -12.0], theta: -.5, phi: 1.32, radius: 13.5, minR: 6, maxR: 19, minTheta: -.9, maxTheta: .2, minPhi: .75, maxPhi: 1.48 },
    { name: '御神木与红毡长凳', jp: 'ごしんぼく', target: [0, 6.5, -4.5], theta: .55, phi: .9, radius: 31, minR: 16, maxR: 41, minPhi: .48, maxPhi: 1.4 },
    { name: '溪、小桥与枯山水', jp: 'せせらぎ', target: [-1.8, 1.25, 2.1], theta: .7, phi: .94, radius: 22, minR: 10, maxR: 35, minPhi: .48, maxPhi: 1.47 },
    { name: '庭门、盆景架与菊花台', jp: 'にわもん', target: [-9.1, 1.85, 6.0], theta: .35, phi: 1.04, radius: 22, minR: 10, maxR: 33, minTheta: -.45, maxTheta: 1.05, minPhi: .58, maxPhi: 1.48 },
    { name: '甜点水池', jp: 'スイーツポンド', target: [0, .25, 10.2], theta: .45, phi: .88, radius: 18, minR: 9, maxR: 29, minTheta: -.8, maxTheta: 1.15, minPhi: .42, maxPhi: 1.5 },
    { name: '檐廊与花摊', jp: 'えんかわ', target: [-10.2, 2.75, -2.6], theta: .58, phi: 1.07, radius: 13.2, minR: 6, maxR: 21, minTheta: -.1, maxTheta: 1.2, minPhi: .58, maxPhi: 1.43 },
    { name: '画室全貌', jp: 'アトリエ', target: [-9.1, 3.0, -7.0], theta: -.25, phi: .72, radius: 17.5, minR: 9, maxR: 27, minTheta: -.68, maxTheta: .42, minPhi: .32, maxPhi: 1.22 },
    { name: '观星球', jp: 'アストララベ', target: [-9.05, 3.17, -7.15], theta: .12, phi: 1.28, radius: 5.8, minR: 2.8, maxR: 9.5, minTheta: -.25, maxTheta: .58, minPhi: .92, maxPhi: 1.45 },
    { name: '画画的角落与茶席', jp: 'おちゃ', target: [-8.2, 2.3, -5.2], theta: -.25, phi: 1.22, radius: 10, minR: 4.5, maxR: 14, minTheta: -.58, maxTheta: .12, minPhi: .9, maxPhi: 1.43 },
    { name: '观星与读书的角落', jp: 'ほんぞん', target: [-6.6, 2.9, -9.3], theta: .35, phi: 1.33, radius: 6.2, minR: 4, maxR: 9.5, minTheta: -.12, maxTheta: .68, minPhi: 1.02, maxPhi: 1.45 },
    { name: '从拉门内向外望', jp: 'ながめ', target: [-3.0, 2.6, 9.5], theta: Math.PI + .5, phi: 1.48, radius: 20, minR: 14, maxR: 24, minTheta: Math.PI + .42, maxTheta: Math.PI + .62, minPhi: 1.3, maxPhi: 1.56 }
  ];

  const TOUR = [
    { d: 6, from: [34, 25, 40], to: [28, 22, 34], tf: [0, 2.0, 0], tt: [0, 2.6, 0], ease: 'linear' },
    { d: 6, from: [28, 22, 34], via: [-38, 24, -2], to: [-27, 20, -31], tf: [0, 2.6, 0], tt: [0, 3.2, -2], ease: 'linear' },
    { d: 7, from: [8.5, 3.6, 15.5], to: [8.5, 6.1, -5.8], tf: [8.5, 3.8, 7.0], tt: [8.5, 5.7, -10.5], ease: 'linear' },
    { d: 5, from: [8.5, 4.2, 11.8], to: [10.2, 4.6, 9.0], tf: [-8.8, 3.2, -6.8], tt: [-9.0, 3.1, -7.0], ease: 'easeInOut' },
    { d: 6, from: [4.0, 7.2, 2.5], to: [12.0, 6.8, -.5], tf: [6.5, 4.0, -8.0], tt: [14.2, 3.5, -11.8], ease: 'linear' },
    { d: 6, from: [5.2, 4.2, -1.0], to: [5.8, 11.8, -3.0], tf: [0, 4.8, -6.3], tt: [0, 11.8, -6.3], ease: 'linear' },
    { d: 6, from: [6.2, 3.4, -5.8], to: [5.2, 3.2, 3.2], tf: [3.5, 1.0, -3.8], tt: [1.0, .8, 6.2], ease: 'linear' },
    { d: 5, from: [-11.8, 6.8, 11.8], to: [-6.2, 5.6, 7.2], tf: [-6.8, .9, 4.8], tt: [-.2, 2.0, -1.2], ease: 'easeInOut' },
    { d: 6, from: [-13.8, 4.0, 16.0], to: [-1.5, 4.8, 4.5], tf: [-11.4, 1.8, 12.5], tt: [-5.0, 2.0, -.2], ease: 'linear' },
    { d: 6, from: [9.5, 8.2, 17.5], to: [4.8, 6.8, 15.0], tf: [0, .2, 10.2], tt: [0, .4, 10.4], ease: 'linear' },
    { d: 7, from: [4.2, 3.0, 18.8], to: [0, -.3, 14.8], tf: [0, -.2, 10.8], tt: [0, -1.3, 14.8], ease: 'easeIn' },
    { d: 6, from: [-15.0, 12.5, 2.5], to: [-16.0, 4.8, -1.5], tf: [-9.0, 4.3, -6.8], tt: [-10.8, 2.7, -3.2], ease: 'linear' },
    { d: 7, from: [-7.0, 3.4, -1.0], to: [-7.2, 3.6, -4.9], tf: [-11.1, 2.7, -4.4], tt: [-9.05, 3.17, -7.15], ease: 'easeInOut' },
    { d: 5, from: [-9.8, 3.0, -1.8], to: [-9.2, 2.7, -3.0], tf: [-6.8, 2.1, -5.2], tt: [-6.55, 2.0, -4.9], ease: 'linear' },
    { d: 6, from: [-10.4, 3.6, -6.2], to: [-10.1, 3.4, -5.4], tf: [0, 2.6, 8.5], tt: [1.0, 2.8, 10.5], ease: 'easeOut' }
  ];
  const TOUR_DURATION = TOUR.reduce((s, shot) => s + shot.d, 0);

  D.build();

  const stage = document.getElementById('stage');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  stage.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('tabindex', '0');

  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, .08, 260);
  camera.up.set(0, 1, 0);

  const state = {
    index: 0,
    target: new THREE.Vector3(...VIEWS[0].target),
    desiredTarget: new THREE.Vector3(...VIEWS[0].target),
    theta: VIEWS[0].theta,
    desiredTheta: VIEWS[0].theta,
    phi: VIEWS[0].phi,
    desiredPhi: VIEWS[0].phi,
    radius: VIEWS[0].radius,
    desiredRadius: VIEWS[0].radius
  };

  function shortestAngle(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return from + d;
  }

  function applyCamera() {
    const sinPhi = Math.sin(state.phi);
    camera.position.set(
      state.target.x + state.radius * sinPhi * Math.sin(state.theta),
      state.target.y + state.radius * Math.cos(state.phi),
      state.target.z + state.radius * sinPhi * Math.cos(state.theta)
    );
    camera.lookAt(state.target);
  }

  function clampView(v) {
    if (v.minTheta != null) state.desiredTheta = Math.max(v.minTheta, Math.min(v.maxTheta, state.desiredTheta));
    if (v.maxTheta != null) state.desiredTheta = Math.min(v.maxTheta, state.desiredTheta);
    state.desiredPhi = Math.max(v.minPhi != null ? v.minPhi : .25, Math.min(v.maxPhi != null ? v.maxPhi : 1.58, state.desiredPhi));
    state.desiredRadius = Math.max(v.minR, Math.min(v.maxR, state.desiredRadius));
  }

  const menu = document.getElementById('view-menu');
  const button = document.getElementById('view-button');
  const label = document.getElementById('view-label');
  const options = [];
  VIEWS.forEach((v, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'view-option';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
    b.innerHTML = `<span class="num">${String(i + 1).padStart(2, '0')}</span><span>${v.name}</span><span class="jp">${v.jp}</span>`;
    b.addEventListener('click', () => {
      goToView(i);
      closeMenu();
    });
    menu.appendChild(b);
    options.push(b);
  });

  function goToView(i, instant) {
    state.index = (i + VIEWS.length) % VIEWS.length;
    const v = VIEWS[state.index];
    state.desiredTarget.set(...v.target);
    state.desiredTheta = shortestAngle(state.theta, v.theta);
    state.desiredPhi = v.phi;
    state.desiredRadius = v.radius;
    clampView(v);
    label.textContent = v.name;
    options.forEach((o, n) => o.setAttribute('aria-selected', n === state.index ? 'true' : 'false'));
    if (instant) {
      state.target.copy(state.desiredTarget);
      state.theta = state.desiredTheta;
      state.phi = state.desiredPhi;
      state.radius = state.desiredRadius;
      applyCamera();
    }
  }

  function openMenu() {
    menu.classList.add('open');
    button.setAttribute('aria-expanded', 'true');
  }
  function closeMenu() {
    menu.classList.remove('open');
    button.setAttribute('aria-expanded', 'false');
  }
  button.addEventListener('click', e => {
    e.stopPropagation();
    if (menu.classList.contains('open')) closeMenu(); else openMenu();
  });
  document.addEventListener('click', e => {
    if (!menu.contains(e.target) && !button.contains(e.target)) closeMenu();
  });

  let dragging = false, lastX = 0, lastY = 0;
  renderer.domElement.addEventListener('pointerdown', e => {
    if (exporting) return;
    dragging = true;
    lastX = e.clientX; lastY = e.clientY;
    renderer.domElement.classList.add('dragging');
    renderer.domElement.setPointerCapture(e.pointerId);
    closeMenu();
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (!dragging || exporting) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    state.desiredTheta -= dx * .005;
    state.desiredPhi -= dy * .004;
    clampView(VIEWS[state.index]);
  });
  function endDrag(e) {
    dragging = false;
    renderer.domElement.classList.remove('dragging');
    if (e && renderer.domElement.hasPointerCapture(e.pointerId)) renderer.domElement.releasePointerCapture(e.pointerId);
  }
  renderer.domElement.addEventListener('pointerup', endDrag);
  renderer.domElement.addEventListener('pointercancel', endDrag);
  renderer.domElement.addEventListener('wheel', e => {
    if (exporting) return;
    e.preventDefault();
    state.desiredRadius *= Math.exp(e.deltaY * .001);
    clampView(VIEWS[state.index]);
  }, { passive: false });
  renderer.domElement.addEventListener('dblclick', () => goToView(state.index));

  window.addEventListener('keydown', e => {
    if (exporting) return;
    if (e.key === 'Escape') { closeMenu(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); goToView(state.index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); goToView(state.index - 1); }
    else if (e.key === '+' || e.key === '=') { state.desiredRadius *= .9; clampView(VIEWS[state.index]); }
    else if (e.key === '-') { state.desiredRadius *= 1.1; clampView(VIEWS[state.index]); }
    else if (/^[1-9]$/.test(e.key)) goToView(Number(e.key) - 1);
  });

  function ease(q, type) {
    if (type === 'easeInOut') return q * q * (3 - 2 * q);
    if (type === 'easeIn') return q * q * q;
    if (type === 'easeOut') return 1 - Math.pow(1 - q, 3);
    return q;
  }

  const tourPos = new THREE.Vector3();
  const tourTarget = new THREE.Vector3();
  function setTourCamera(t) {
    let start = 0, shot = TOUR[TOUR.length - 1], q = 1;
    for (let i = 0; i < TOUR.length; i++) {
      if (t < start + TOUR[i].d || i === TOUR.length - 1) {
        shot = TOUR[i];
        q = Math.max(0, Math.min(1, (t - start) / shot.d));
        break;
      }
      start += TOUR[i].d;
    }
    q = ease(q, shot.ease);
    if (shot.via) {
      const a = new THREE.Vector3(...shot.from), b = new THREE.Vector3(...shot.via), c = new THREE.Vector3(...shot.to);
      tourPos.copy(a).multiplyScalar((1 - q) * (1 - q)).addScaledVector(b, 2 * (1 - q) * q).addScaledVector(c, q * q);
    } else {
      tourPos.set(...shot.from).lerp(new THREE.Vector3(...shot.to), q);
    }
    tourTarget.set(...shot.tf).lerp(new THREE.Vector3(...shot.tt), q);
    camera.position.copy(tourPos);
    camera.lookAt(tourTarget);
  }

  let exporting = false;
  let exportFps = 60;
  let simTime = 0;
  let savedTime = 0;
  let lastTime = performance.now();
  let firstFrame = true;
  let renderFrame = 0;

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(exporting ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - lastTime) / 1000);
    lastTime = now;
    if (exporting) return;
    simTime += dt;
    const damp = 1 - Math.exp(-dt * 5.2);
    state.target.lerp(state.desiredTarget, damp);
    state.theta = lerp(state.theta, shortestAngle(state.theta, state.desiredTheta), damp);
    state.phi = lerp(state.phi, state.desiredPhi, damp);
    state.radius = lerp(state.radius, state.desiredRadius, damp);
    applyCamera();
    D.update(simTime, camera);
    renderFrame++;
    if (renderFrame % 10 === 0) renderer.shadowMap.needsUpdate = true;
    renderer.render(D.scene, camera);
    if (firstFrame) {
      firstFrame = false;
      requestAnimationFrame(() => document.getElementById('loading').classList.add('done'));
    }
  }

  window.videoExport = {
    runs: ['tour'],
    async begin(run, opts) {
      if (run !== 'tour') throw new Error('Unknown export run: ' + run);
      exporting = true;
      exportFps = opts && opts.fps ? opts.fps : 60;
      savedTime = simTime;
      document.body.classList.add('exporting');
      closeMenu();
      renderer.setPixelRatio(1);
      renderer.setSize(window.innerWidth, window.innerHeight);
      simTime = 0;
      D.update(0, camera);
      setTourCamera(0);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(D.scene, camera);
      return { frames: Math.round(TOUR_DURATION * exportFps) };
    },
    async frame(i) {
      if (!exporting) throw new Error('Call begin() before frame()');
      const t = Math.max(0, Math.min(TOUR_DURATION - 1 / exportFps, i / exportFps));
      simTime = t;
      setTourCamera(t);
      D.update(t, camera);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(D.scene, camera);
      return;
    },
    end() {
      exporting = false;
      document.body.classList.remove('exporting');
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(window.innerWidth, window.innerHeight);
      simTime = savedTime;
      goToView(state.index, true);
      lastTime = performance.now();
    }
  };

  goToView(0, true);
  requestAnimationFrame(tick);
})();
