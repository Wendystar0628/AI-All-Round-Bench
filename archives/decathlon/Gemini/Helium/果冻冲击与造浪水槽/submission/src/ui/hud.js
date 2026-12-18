// Minimal refined Chinese HUD Controller for both scenes

export function createHUD(callbacks) {
  const $ = (id) => document.getElementById(id);

  const tabJelly = $('tab-jelly');
  const tabTank = $('tab-tank');
  const paramsJelly = $('params-jelly');
  const paramsTank = $('params-tank');
  const triggersJelly = $('dock-triggers-jelly');
  const triggersTank = $('dock-triggers-tank');
  const drawer = $('param-drawer');
  const drawerTitle = $('drawer-title');
  const statusPill = $('sim-status-pill');
  const telMain = $('tel-main');
  const telSub = $('tel-sub');
  const btnPlay = $('btn-play');
  const btnSpeed = $('btn-speed');
  const btnAudio = $('btn-audio');
  const audioLabel = $('audio-label');
  const btnWaveToggle = $('btn-wave-toggle');
  const btnDockWave = $('btn-dock-wave');
  const demoBanner = $('demo-banner');
  const demoBannerName = $('demo-banner-name');
  const demoBannerTime = $('demo-banner-time');

  const speeds = [1.0, 0.5, 0.25];
  let speedIdx = 0;

  function setActiveScene(sceneId) {
    const isJelly = sceneId === 'jelly';
    tabJelly.classList.toggle('active', isJelly);
    tabTank.classList.toggle('active', !isJelly);
    paramsJelly.classList.toggle('hidden', !isJelly);
    paramsTank.classList.toggle('hidden', isJelly);
    triggersJelly.classList.toggle('hidden', !isJelly);
    triggersTank.classList.toggle('hidden', isJelly);
    drawerTitle.textContent = isJelly ? '软体与冲击参数' : '造浪与多密度球';
  }

  function setPaused(paused) {
    btnPlay.textContent = paused ? '继续' : '暂停';
    statusPill.textContent = paused ? '已暂停' : '运行中';
    statusPill.classList.toggle('paused', paused);
  }

  function setWaveState(on) {
    btnWaveToggle.textContent = on ? '停止造浪' : '开始造浪';
    btnWaveToggle.classList.toggle('active', on);
    btnDockWave.textContent = on ? '造浪：开' : '造浪：关';
    btnDockWave.classList.toggle('wave-on', on);
  }

  function setDemoBanner(active, label = '', t = 0, dur = 0) {
    demoBanner.classList.toggle('hidden', !active);
    if (active) {
      demoBannerName.textContent = label;
      demoBannerTime.textContent = `${t.toFixed(1)} / ${dur.toFixed(1)} s`;
    }
  }

  function syncJellySliders(params) {
    const set = (id, vid, val, dig = 2) => {
      const inp = $(id);
      if (inp) inp.value = val;
      const sp = $(vid);
      if (sp) sp.textContent = Number(val).toFixed(dig);
    };
    set('inp-jelly-stiffness', 'val-jelly-stiffness', params.stiffness, 2);
    set('inp-jelly-toughness', 'val-jelly-toughness', params.toughness, 2);
    set('inp-jelly-damping', 'val-jelly-damping', params.damping, 2);
    set('inp-ball-mass', 'val-ball-mass', params.ballMass, 1);
    set('inp-ball-height', 'val-ball-height', params.ballHeight, 2);
  }

  function syncTankSliders(params) {
    $('inp-wave-amp').value = params.waveAmp;
    $('val-wave-amp').textContent = params.waveAmp.toFixed(2);
    $('inp-wave-freq').value = params.waveFreq;
    $('val-wave-freq').textContent = params.waveFreq.toFixed(2);
    for (let i = 0; i < 5; i++) {
      $(`inp-d${i}`).value = params.densities[i];
      $(`val-d${i}`).textContent = params.densities[i].toFixed(2);
    }
    setWaveState(params.waveEnabled);
  }

  // Bind UI events
  tabJelly.addEventListener('click', () => callbacks.onSwitchScene('jelly'));
  tabTank.addEventListener('click', () => callbacks.onSwitchScene('tank'));

  $('btn-drawer-toggle').addEventListener('click', () => drawer.classList.toggle('collapsed'));
  $('btn-cam-reset').addEventListener('click', () => callbacks.onResetCamera());

  btnAudio.addEventListener('click', async () => {
    const on = await callbacks.onToggleAudio();
    btnAudio.classList.toggle('audio-on', on);
    btnAudio.setAttribute('aria-pressed', String(on));
    audioLabel.textContent = on ? '音效开' : '静音';
  });

  btnPlay.addEventListener('click', () => callbacks.onTogglePause());
  btnSpeed.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % speeds.length;
    const s = speeds[speedIdx];
    btnSpeed.textContent = `${s.toFixed(s === 0.25 ? 2 : 1)}× 速度`;
    callbacks.onSetSpeed(s);
  });
  $('btn-reset').addEventListener('click', () => callbacks.onResetScene());

  // Scene 1 triggers & sliders
  $('btn-hit-center').addEventListener('click', () => callbacks.onJellyTrigger('center'));
  $('btn-hit-offset').addEventListener('click', () => callbacks.onJellyTrigger('offset'));
  $('btn-hit-multi').addEventListener('click', () => callbacks.onJellyTrigger('multi'));

  const bindSlider = (id, vid, dig, fn) => {
    const inp = $(id);
    const val = $(vid);
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      val.textContent = v.toFixed(dig);
      fn(v);
    });
  };

  bindSlider('inp-jelly-stiffness', 'val-jelly-stiffness', 2, (v) => callbacks.onJellyParam('stiffness', v));
  bindSlider('inp-jelly-toughness', 'val-jelly-toughness', 2, (v) => callbacks.onJellyParam('toughness', v));
  bindSlider('inp-jelly-damping', 'val-jelly-damping', 2, (v) => callbacks.onJellyParam('damping', v));
  bindSlider('inp-ball-mass', 'val-ball-mass', 1, (v) => callbacks.onJellyParam('ballMass', v));
  bindSlider('inp-ball-height', 'val-ball-height', 2, (v) => callbacks.onJellyParam('ballHeight', v));

  // Scene 2 triggers & sliders
  const toggleWave = () => callbacks.onToggleWave();
  btnWaveToggle.addEventListener('click', toggleWave);
  btnDockWave.addEventListener('click', toggleWave);
  $('btn-drop-balls').addEventListener('click', () => callbacks.onTankDropBalls());
  $('btn-dock-drop').addEventListener('click', () => callbacks.onTankDropBalls());
  bindSlider('inp-wave-amp', 'val-wave-amp', 2, (v) => callbacks.onTankParam('waveAmp', v));
  bindSlider('inp-wave-freq', 'val-wave-freq', 2, (v) => callbacks.onTankParam('waveFreq', v));
  for (let i = 0; i < 5; i++) {
    bindSlider(`inp-d${i}`, `val-d${i}`, 2, (v) => callbacks.onTankDensity(i, v));
  }

  // Scene 1 target jelly pills & preset demo chips
  document.querySelectorAll('.target-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.target-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      callbacks.onJellyTarget(Number(btn.dataset.target));
    });
  });

  // Preset demo chips
  document.querySelectorAll('.demo-chip').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onPlayDemo(btn.dataset.run));
  });
  $('btn-demo-stop').addEventListener('click', () => callbacks.onStopDemo());

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (document.body.dataset.exporting === 'true') return;
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      callbacks.onTogglePause();
    } else if (e.key === 'h' || e.key === 'H') {
      drawer.classList.toggle('collapsed');
    } else if (e.key === 'r' || e.key === 'R') {
      callbacks.onResetCamera();
    } else if (e.key === '1') {
      callbacks.onSwitchScene('jelly');
    } else if (e.key === '2') {
      callbacks.onSwitchScene('tank');
    }
  });

  return {
    setActiveScene,
    setPaused,
    setWaveState,
    setDemoBanner,
    syncJellySliders,
    syncTankSliders,
    updateTelemetry: (main, sub) => {
      telMain.textContent = main;
      telSub.textContent = sub;
    },
  };
}
