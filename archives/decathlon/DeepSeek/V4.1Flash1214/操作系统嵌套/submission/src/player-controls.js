import { h, clear, icon, fmtTime, clamp, esc } from './ui.js';

export function buildPlayerControls(ctx) {
  // ctx: { os, win, getState(), onAction(action, value), local:{open, save, continue, picker?}, isFrozen(), projection }
  const { os, win, getState, onAction } = ctx;
  const local = ctx.local || {};
  const el = h('div', { class: 'player-controls' });
  const refs = {};
  const disabledAll = () => !!ctx.isFrozen?.();
  const btn = (cls, testid, iconName, label, action) => {
    const b = h('button', {
      class: `pc-btn ${cls}`, testid, type: 'button', dataset: { systemId: win.systemId, windowId: win.id },
      attrs: { 'aria-label': label, title: label }, html: `${icon(iconName)}<span class="pc-btn-label">${label}</span>`,
    });
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (b.disabled) return;
      if (action) action();
    });
    return b;
  };
  // Transport row
  const transport = h('div', { class: 'pc-row pc-transport' });
  refs.open = btn('pc-open', 'player-open', 'folder', '打开', () => local.open?.());
  refs.play = btn('pc-play primary', 'player-play', 'play', '播放', () => onAction('play'));
  refs.pause = btn('pc-pause', 'player-pause', 'pause', '暂停', () => onAction('pause'));
  refs.stop = btn('pc-stop', 'player-stop', 'stop', '停止', () => onAction('stop'));
  refs.step = btn('pc-step', 'player-step', 'step', '逐帧', () => onAction('step'));
  const loopWrap = h('label', { class: 'pc-loop', title: '循环播放' });
  refs.loop = h('input', { testid: 'player-loop', type: 'checkbox', attrs: { 'aria-label': '循环播放' } });
  refs.loop.addEventListener('change', () => onAction('loop', refs.loop.checked));
  loopWrap.append(refs.loop, h('span', { class: 'pc-loop-ico', html: icon('loop') }), h('span', { text: '循环' }));
  const modeChip = h('span', { class: 'pc-mode-chip' });
  refs.modeChip = modeChip;
  const transportSpacer = h('span', { class: 'flex-spacer' });
  const ctrlStatus = h('span', { class: 'pc-ctrl-status' });
  refs.ctrlStatus = ctrlStatus;
  transport.append(refs.open, refs.play, refs.pause, refs.stop, refs.step, loopWrap, transportSpacer, ctrlStatus, modeChip);

  // Timeline row
  const timeline = h('div', { class: 'pc-row pc-timeline' });
  refs.time = h('span', { class: 'pc-time', testid: 'player-time' });
  refs.seek = h('input', {
    class: 'pc-seek', testid: 'player-seek', type: 'range', min: 0, max: 15, step: 0.01, value: 0,
    attrs: { 'aria-label': '播放进度' },
  });
  let seekDragging = false;
  refs.seek.addEventListener('pointerdown', () => { seekDragging = true; });
  refs.seek.addEventListener('input', () => {
    const st = getState();
    const v = Number(refs.seek.value);
    if (refs.time && st.playback) refs.time.textContent = `${fmtTime(v)} / ${fmtTime(st.playback.duration || 0)} · 取样中…`;
  });
  const commitSeek = () => {
    seekDragging = false;
    if (disabledAll()) return;
    onAction('seek', Number(refs.seek.value));
  };
  refs.seek.addEventListener('change', commitSeek);
  refs.seek.addEventListener('pointerup', () => { /* change fires; keep flag cleared via change */ setTimeout(() => { seekDragging = false; }, 30); });
  refs.seek.addEventListener('pointercancel', () => { seekDragging = false; });
  refs.frameInfo = h('span', { class: 'pc-frame-info' });
  timeline.append(refs.time, refs.seek, refs.frameInfo);

  // Options row
  const options = h('div', { class: 'pc-row pc-options' });
  const mkSelect = (testid, label, optionsList, onChange) => {
    const wrap = h('label', { class: 'pc-field' });
    wrap.appendChild(h('span', { class: 'pc-field-label', text: label }));
    const sel = h('select', { class: 'pc-select', testid, attrs: { 'aria-label': label } });
    for (const [val, text] of optionsList) sel.appendChild(h('option', { value: val, text }));
    sel.addEventListener('change', () => onChange(sel.value));
    wrap.appendChild(sel);
    return { wrap, sel };
  };
  const rateSel = mkSelect('player-rate', '速率', [['0.25', '0.25×'], ['0.5', '0.5×'], ['1', '1×'], ['1.5', '1.5×'], ['2', '2×'], ['4', '4×']], (v) => onAction('rate', Number(v)));
  refs.rate = rateSel.sel;
  const camSel = mkSelect('player-camera', '镜头', [['show', '演出镜头'], ['follow', '跟随镜头'], ['free', '自由环绕']], (v) => onAction('camera-mode', v));
  refs.camera = camSel.sel;
  refs.cameraHint = h('span', { class: 'pc-hint', text: '自由镜头：在视图内拖动环绕 · 滚轮缩放 · 点击部件查看名称与损坏' });
  const optSpacer = h('span', { class: 'flex-spacer' });
  refs.fpsInfo = h('span', { class: 'pc-fps', text: '30 FPS · 固定物理步 1/60s' });
  options.append(rateSel.wrap, camSel.wrap, refs.cameraHint, optSpacer, refs.fpsInfo);

  // Rehearsal row
  const rehearse = h('div', { class: 'pc-row pc-rehearsal' });
  refs.rehearsalStart = btn('pc-rehearsal-start primary-soft', 'rehearsal-start', 'rehearsal', '开始排演', () => onAction('rehearsal-start'));
  const mkInput = (testid, label, type, attrs = {}, onChange) => {
    const wrap = h('label', { class: 'pc-field' });
    wrap.appendChild(h('span', { class: 'pc-field-label', text: label }));
    const input = h('input', { class: 'pc-input', testid, type, attrs: { 'aria-label': label, ...attrs } });
    input.addEventListener('change', () => onChange(input.value));
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); });
    wrap.appendChild(input);
    return { wrap, input };
  };
  const wind = mkInput('rehearsal-wind', '风速 m/s', 'number', { min: 0, max: 14, step: 0.5 }, (v) => onAction('rehearsal-wind', Number(v)));
  refs.wind = wind.input;
  const heading = mkInput('rehearsal-heading', '目标航向 °', 'number', { min: -360, max: 360, step: 1 }, (v) => onAction('rehearsal-heading', Number(v)));
  refs.heading = heading.input;
  const faultWrap = h('label', { class: 'pc-field' });
  faultWrap.appendChild(h('span', { class: 'pc-field-label', text: '故障触发' }));
  refs.fault = h('select', { class: 'pc-select', testid: 'rehearsal-fault', attrs: { 'aria-label': '故障触发' } });
  for (const [v, t] of [['none', '无故障'], ['tailRotor', '尾桨失效'], ['mainRotor', '主旋翼失稳'], ['engine', '发动机失效']]) refs.fault.appendChild(h('option', { value: v, text: t }));
  refs.fault.addEventListener('change', () => onAction('rehearsal-fault', refs.fault.value));
  faultWrap.appendChild(refs.fault);
  const ctrlWrap = h('label', { class: 'pc-field pc-controller-field' });
  ctrlWrap.appendChild(h('span', { class: 'pc-field-label', text: '飞控程序' }));
  refs.controller = h('select', { class: 'pc-select', testid: 'rehearsal-controller', attrs: { 'aria-label': '飞控程序' } });
  refs.controller.addEventListener('change', () => onAction('rehearsal-controller', refs.controller.value));
  ctrlWrap.appendChild(refs.controller);
  refs.continueBtn = btn('pc-continue', 'player-continue-rehearsal', 'play', '从此处继续排演', () => local.continue?.());
  refs.saveBtn = btn('pc-save', 'player-save-record', 'save', '保存排演记录', () => local.save?.());
  rehearse.append(refs.rehearsalStart, wind.wrap, heading.wrap, faultWrap, ctrlWrap, refs.continueBtn, refs.saveBtn);
  el.append(transport, timeline, options, rehearse);

  let lastCtrlSig = '';
  function populateControllers(st) {
    if (!refs.controller) return;
    let files = [];
    try { files = ctx.listControllers ? ctx.listControllers() : []; } catch (e) { files = []; }
    if (!files.length) files = ['/Programs/flight-control.nprog'];
    const sig = files.join('|');
    if (sig !== lastCtrlSig && document.activeElement !== refs.controller) {
      lastCtrlSig = sig;
      const cur = st.rehearsalInputs?.controllerPath || '/Programs/flight-control.nprog';
      clear(refs.controller);
      for (const f of files) refs.controller.appendChild(h('option', { value: f, text: f.split('/').pop() }));
      if (files.includes(cur)) refs.controller.value = cur; else refs.controller.value = files[0];
    }
  }
  function update() {
    const st = getState();
    if (!st) return;
    const pb = st.playback || { status: 'stopped', position: 0, duration: 0, rate: 1, loop: false };
    const simT = st.simState ? st.simState.t : (st.frameTime ?? 0);
    const startPos = st.mode === 'replay' || st.mode === 'rehearsal' ? (st.record?.basePosition ?? 0) : 0;
    const dur = Math.max(pb.duration || 0, st.mode === 'rehearsal' ? startPos + 60 : 0);
    const seeking = !!(st.simSeeking || st.fxSeeking || st.seeking);
    const frozen = disabledAll();
    const playing = pb.status === 'playing';
    refs.seek.min = String(Math.max(0, startPos).toFixed(2));
    refs.seek.max = String(Math.max(dur, startPos + 0.01).toFixed(2));
    if (!seekDragging) refs.seek.value = String(clamp(pb.position ?? simT, startPos, Math.max(dur, startPos + 0.01)));
    const statLabel = st.mode === 'show' ? '默认演出' : st.mode === 'rehearsal' ? '飞行排演' : '记录回放';
    refs.time.textContent = `${fmtTime(seeking ? pb.position : simT)} / ${fmtTime(pb.duration || 0)} · ${playing ? '播放中' : pb.status === 'paused' ? '已暂停' : pb.status === 'ended' ? '停在末帧' : '已停止'}${seeking ? ' · 取样中…' : ''}`;
    refs.frameInfo.textContent = seeking ? '正在取样…' : (Math.abs(simT - (pb.position || 0)) > 0.04 ? `目标 ${fmtTime(pb.position)} · 已算到 ${fmtTime(simT)}` : `帧时刻 ${fmtTime(simT)}`);
    refs.modeChip.textContent = statLabel;
    refs.modeChip.className = `pc-mode-chip mode-${st.mode || 'show'}`;
    refs.rate.value = String(pb.rate || 1);
    refs.camera.value = st.cameraMode || 'show';
    refs.loop.checked = !!pb.loop;
    // buttons
    const dis = (el, d) => { el.disabled = !!d; el.classList.toggle('is-disabled', !!d); };
    dis(refs.open, false);
    dis(refs.play, frozen || playing);
    dis(refs.pause, frozen || !playing);
    dis(refs.stop, frozen || (pb.status === 'stopped' && Math.abs(simT - startPos) < 0.01 && !pb.position));
    dis(refs.step, frozen || playing);
    dis(refs.rate, frozen);
    dis(refs.camera, false);
    dis(refs.seek, frozen);
    dis(refs.loop, frozen);
    refs.play.querySelector('.pc-btn-label').textContent = pb.status === 'ended' ? '重播' : (pb.status === 'paused' && (pb.position || 0) > startPos + 0.005 ? '继续' : '播放');
    // rehearsal inputs
    const ri = st.rehearsalInputs || {};
    const active = document.activeElement;
    for (const [inp, val] of [[refs.wind, ri.windSpeed ?? 0.65], [refs.heading, ri.headingDeg ?? 0]]) {
      if (active !== inp) { const s = Number(val); inp.value = String(Number.isFinite(s) ? Math.round(s * 10) / 10 : val); }
    }
    if (active !== refs.fault) refs.fault.value = ri.fault || 'none';
    populateControllers(st);
    if (active !== refs.controller && st.rehearsalInputs?.controllerPath) {
      const exists = [...refs.controller.options].some((o) => o.value === st.rehearsalInputs.controllerPath);
      if (exists) refs.controller.value = st.rehearsalInputs.controllerPath;
    }
    // rehearsal buttons
    refs.rehearsalStart.disabled = frozen && st.mode !== 'replay';
    refs.rehearsalStart.classList.toggle('is-disabled', refs.rehearsalStart.disabled);
    refs.rehearsalStart.querySelector('.pc-btn-label').textContent = st.mode === 'replay' ? '从回放位置继续排演' : st.mode === 'rehearsal' ? '重新开始排演' : '开始排演';
    refs.rehearsalStart.classList.toggle('hidden', st.mode === 'replay');
    refs.continueBtn.classList.toggle('hidden', st.mode !== 'replay');
    refs.saveBtn.classList.toggle('hidden', st.mode !== 'rehearsal');
    dis(refs.wind, frozen || st.mode !== 'rehearsal');
    dis(refs.heading, frozen || st.mode !== 'rehearsal');
    dis(refs.fault, frozen || st.mode !== 'rehearsal');
    dis(refs.controller, frozen || st.mode === 'show');
    dis(refs.rehearsalStart, frozen && st.mode !== 'replay');
    dis(refs.continueBtn, frozen);
    dis(refs.saveBtn, frozen || st.mode !== 'rehearsal');
    // controller status
    if (st.mode === 'rehearsal') {
      if (st.controllerError) {
        refs.ctrlStatus.innerHTML = `<span class="ctrl-bad">${icon('error')} 飞控异常：${esc(st.controllerError)}</span>`;
        refs.ctrlStatus.className = 'pc-ctrl-status error';
      } else if (st.flightPid) {
        const p = (st._sys || ctx.getSystem?.())?.findProc(st.flightPid);
        const stt = !p ? '已结束' : p.status === 'waiting' ? '等待周期' : p.status === 'error' ? '异常' : p.status === 'suspended' ? '已挂起' : '运行';
        refs.ctrlStatus.innerHTML = `<span class="ctrl-ok">${icon('check')} 飞控 PID ${st.flightPid} · ${stt} · 写入 ${st.controlWrites || 0} 次</span>`;
        refs.ctrlStatus.className = 'pc-ctrl-status ok';
      } else {
        refs.ctrlStatus.innerHTML = `<span class="ctrl-warn">${icon('warning')} 飞控未运行 · 无控制输入将失稳</span>`;
        refs.ctrlStatus.className = 'pc-ctrl-status warn';
      }
    } else {
      refs.ctrlStatus.innerHTML = st.mode === 'replay' ? `<span>${icon('info')} 记录回放 · 结果与当前预算无关</span>` : `<span>${icon('info')} 预置飞行记录 · 15s 完整演出</span>`;
      refs.ctrlStatus.className = 'pc-ctrl-status';
    }
  }
  return { el, refs, update };
}
