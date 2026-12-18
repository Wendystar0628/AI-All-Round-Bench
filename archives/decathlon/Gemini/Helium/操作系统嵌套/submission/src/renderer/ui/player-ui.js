// 3D Scene Player & Flight Rehearsal UI component.
// Used identically for BOTH subsystem source player windows AND ancestor projection windows.
// Never drives animation locally: renders strictly the latest committed frame packet from source system!

import { sharedWebGL } from './webgl-device.js';

export function mountPlayerUI(container, ctx) {
  // ctx: { sysId, windowId, isProjection, sourceSystemId, sourceWindowId, sendCmd(payload), onPick(normX, normY, canvas), onOpenFilePicker() }
  const { sysId, windowId, isProjection } = ctx;
  const tagAttrs = `data-system-id="${sysId}" data-window-id="${windowId}"`;

  container.innerHTML = `
    <div class="player-root">
      <div class="player-stage">
        <canvas class="player-canvas" data-testid="player-view" ${tagAttrs}></canvas>
        <div class="player-hud-tl">
          <span class="player-hud-pill" data-role="hud-title">未加载</span>
          <span class="player-hud-pill" data-role="hud-mode">默认演出</span>
          <span class="player-hud-pill mono" data-role="hud-alt">ALT 0.0m</span>
          <span class="player-hud-pill mono" data-role="hud-rpm">RPM 0</span>
        </div>
        <div class="player-hud-sel" data-testid="player-selection" ${tagAttrs} data-role="selection" style="display:none"></div>
        <div class="player-hud-sel" data-role="error" style="display:none;background:rgba(153,27,27,0.9);color:#FEE2E2;bottom:auto;top:40px"></div>
      </div>
      <div class="player-controls">
        <div class="player-row">
          <button class="btn btn-primary" data-testid="player-play" ${tagAttrs} aria-label="播放">▶ 播放</button>
          <button class="btn" data-testid="player-pause" ${tagAttrs} aria-label="暂停">⏸ 暂停</button>
          <button class="btn" data-testid="player-stop" ${tagAttrs} aria-label="停止并回到开头">■ 停止</button>
          <button class="btn" data-role="replay" aria-label="重播">↻ 重播</button>
          <button class="btn" data-testid="player-step" ${tagAttrs} aria-label="逐帧前进">+1帧</button>
          <input type="range" class="player-seek" data-testid="player-seek" ${tagAttrs} min="0" max="15" step="0.033" value="0" aria-label="播放进度" />
          <span class="mono" data-testid="player-time" ${tagAttrs} style="font-size:11px;min-width:92px;text-align:right">0.00 / 15.00s</span>
          <select class="field-select" data-testid="player-rate" ${tagAttrs} aria-label="播放速率">
            <option value="0.25">0.25x</option>
            <option value="0.5">0.5x</option>
            <option value="1" selected>1x</option>
            <option value="1.5">1.5x</option>
            <option value="2">2x</option>
            <option value="3">3x</option>
          </select>
          <label style="display:inline-flex;align-items:center;gap:3px;font-size:11px;cursor:pointer">
            <input type="checkbox" data-testid="player-loop" ${tagAttrs} aria-label="循环播放" /> 循环
          </label>
        </div>
        <div class="player-row">
          <select class="field-select" data-testid="player-camera" ${tagAttrs} aria-label="镜头模式">
            <option value="cinematic">演出镜头</option>
            <option value="follow">跟随镜头</option>
            <option value="orbit">自由环绕</option>
          </select>
          <button class="btn" data-testid="player-open" ${tagAttrs} aria-label="打开场景或记录">打开资源…</button>
          <span style="width:1px;height:16px;background:rgba(255,255,255,0.16);margin:0 2px"></span>
          <button class="btn btn-rehearse" data-testid="rehearsal-start" ${tagAttrs} aria-label="进入飞行排演">飞行排演</button>
          <label style="font-size:10.5px;display:inline-flex;align-items:center;gap:3px">风X
            <input class="field-input" data-testid="rehearsal-wind" ${tagAttrs} type="number" step="1" min="-14" max="14" value="0" style="width:46px" aria-label="横向风速" />
          </label>
          <label style="font-size:10.5px;display:inline-flex;align-items:center;gap:3px">航向°
            <input class="field-input" data-testid="rehearsal-heading" ${tagAttrs} type="number" step="15" value="0" style="width:52px" aria-label="目标航向" />
          </label>
          <button class="btn btn-danger" data-testid="rehearsal-fault" ${tagAttrs} aria-label="触发尾旋翼故障">故障</button>
          <label style="font-size:10.5px;display:inline-flex;align-items:center;gap:3px">故障时机
            <input class="field-input" data-role="fault-time" type="number" step="0.5" min="0" max="60" placeholder="s" style="width:44px" aria-label="故障触发时机(秒)" />
          </label>
          <select class="field-select" data-testid="rehearsal-controller" ${tagAttrs} aria-label="飞控程序">
            <option value="/programs/flight_ctrl.sys">flight_ctrl.sys</option>
            <option value="/programs/flight_ctrl_naive.sys">flight_ctrl_naive.sys</option>
          </select>
          <button class="btn" data-role="save-rec" aria-label="保存排演记录">保存记录</button>
          <button class="btn" data-role="land-pad2" aria-label="飞往2号停机坪">去 H2</button>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector('[data-testid="player-view"]');
  const seekEl = container.querySelector('[data-testid="player-seek"]');
  const timeEl = container.querySelector('[data-testid="player-time"]');
  const rateEl = container.querySelector('[data-testid="player-rate"]');
  const loopEl = container.querySelector('[data-testid="player-loop"]');
  const camEl = container.querySelector('[data-testid="player-camera"]');
  const windEl = container.querySelector('[data-testid="rehearsal-wind"]');
  const headEl = container.querySelector('[data-testid="rehearsal-heading"]');
  const ctrlEl = container.querySelector('[data-testid="rehearsal-controller"]');
  const playBtn = container.querySelector('[data-testid="player-play"]');
  const pauseBtn = container.querySelector('[data-testid="player-pause"]');
  const hudTitle = container.querySelector('[data-role="hud-title"]');
  const hudMode = container.querySelector('[data-role="hud-mode"]');
  const hudAlt = container.querySelector('[data-role="hud-alt"]');
  const hudRpm = container.querySelector('[data-role="hud-rpm"]');
  const selEl = container.querySelector('[data-role="selection"]');
  const errEl = container.querySelector('[data-role="error"]');
  const rehearseBtn = container.querySelector('[data-testid="rehearsal-start"]');

  let isSeeking = false;
  let lastPlayerState = null;
  let lastFxState = null;
  let lastSceneHash = null;
  let lastSceneJson = null;
  let lastRenderSig = '';
  let frozen = false;

  // Controls send strictly into source system's timeline/scene message queues!
  container.querySelector('[data-testid="player-play"]').addEventListener('click', () => {
    if (!frozen) ctx.sendTimeline({ type: 'play' });
  });
  container.querySelector('[data-testid="player-pause"]').addEventListener('click', () => {
    if (!frozen) ctx.sendTimeline({ type: 'pause' });
  });
  container.querySelector('[data-testid="player-stop"]').addEventListener('click', () => {
    if (!frozen) ctx.sendTimeline({ type: 'stop' });
  });
  container.querySelector('[data-role="replay"]').addEventListener('click', () => {
    if (!frozen) ctx.sendTimeline({ type: 'replay' });
  });
  container.querySelector('[data-testid="player-step"]').addEventListener('click', () => {
    if (!frozen) ctx.sendTimeline({ type: 'step', dir: 1 });
  });
  seekEl.addEventListener('pointerdown', () => { isSeeking = true; });
  seekEl.addEventListener('input', () => {
    if (!frozen) ctx.sendTimeline({ type: 'seek', time: Number(seekEl.value) });
  });
  seekEl.addEventListener('change', () => {
    isSeeking = false;
    if (!frozen) ctx.sendTimeline({ type: 'seek', time: Number(seekEl.value) });
  });
  const onSeekEnd = () => { isSeeking = false; };
  window.addEventListener('pointerup', onSeekEnd);
  window.addEventListener('pointercancel', onSeekEnd);

  rateEl.addEventListener('change', () => {
    if (!frozen) ctx.sendTimeline({ type: 'set_rate', rate: Number(rateEl.value) });
  });
  loopEl.addEventListener('change', () => {
    if (!frozen) ctx.sendTimeline({ type: 'set_loop', loop: loopEl.checked });
  });
  camEl.addEventListener('change', () => {
    if (!frozen) ctx.sendScene({ type: 'set_camera', mode: camEl.value });
  });
  container.querySelector('[data-testid="player-open"]').addEventListener('click', () => {
    if (!frozen && ctx.onOpenFilePicker) ctx.onOpenFilePicker();
  });
  rehearseBtn.addEventListener('click', () => {
    if (frozen) return;
    if (lastPlayerState && lastPlayerState.mode === 'rehearsal') {
      ctx.sendScene({ type: 'stop_rehearsal' });
    } else {
      ctx.sendScene({ type: 'start_rehearsal', ctrlPath: ctrlEl.value });
    }
  });
  windEl.addEventListener('change', () => {
    if (!frozen) ctx.sendScene({ type: 'set_wind', x: Number(windEl.value) || 0, z: 0, gust: 0.4 });
  });
  headEl.addEventListener('change', () => {
    if (!frozen) ctx.sendScene({ type: 'set_heading', heading: Number(headEl.value) || 0 });
  });
  container.querySelector('[data-testid="rehearsal-fault"]').addEventListener('click', () => {
    if (!frozen) ctx.sendScene({ type: 'trigger_fault' });
  });
  const ftEl = container.querySelector('[data-role="fault-time"]');
  if (ftEl) {
    ftEl.addEventListener('keydown', (e) => e.stopPropagation());
    ftEl.addEventListener('change', () => {
      if (!frozen) {
        const v = ftEl.value.trim();
        ctx.sendScene({ type: 'set_fault_time', time: v === '' ? null : Number(v) });
      }
    });
  }
  windEl.addEventListener('keydown', (e) => e.stopPropagation());
  headEl.addEventListener('keydown', (e) => e.stopPropagation());
  ctrlEl.addEventListener('change', () => {
    if (!frozen) ctx.sendScene({ type: 'set_controller', path: ctrlEl.value });
  });
  container.querySelector('[data-role="save-rec"]').addEventListener('click', () => {
    if (!frozen) ctx.sendScene({ type: 'save_recording' });
  });
  container.querySelector('[data-role="land-pad2"]').addEventListener('click', () => {
    if (!frozen) ctx.sendScene({ type: 'set_target_pos', pos: { x: 34, y: 8.5, z: -22 }, heading: 120 });
  });

  // Free orbit camera drag + click raycast picking on canvas
  let dragging = false;
  let moved = false;
  let lx = 0, ly = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (frozen) return;
    dragging = true;
    moved = false;
    lx = e.clientX;
    ly = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || frozen) return;
    const dx = e.clientX - lx;
    const dy = e.clientY - ly;
    if (Math.hypot(dx, dy) > 2) moved = true;
    lx = e.clientX;
    ly = e.clientY;
    if (moved) {
      ctx.sendScene({ type: 'orbit_drag', dyaw: -dx * 0.008, dpitch: dy * 0.006 });
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    if (!moved && !frozen && lastSceneHash && lastSceneJson && lastPlayerState) {
      const r = canvas.getBoundingClientRect();
      const nx = (e.clientX - r.left) / Math.max(1, r.width);
      const ny = (e.clientY - r.top) / Math.max(1, r.height);
      const aspect = Math.max(1, r.width) / Math.max(1, r.height);
      const hit = sharedWebGL.pick(
        lastSceneHash,
        lastSceneJson,
        lastPlayerState.frame,
        lastFxState,
        lastPlayerState.cameraMode,
        lastPlayerState.orbit,
        nx,
        ny,
        aspect
      );
      if (hit) {
        ctx.sendScene({ type: 'pick_result', selection: hit });
      }
    }
  });
  canvas.addEventListener('pointercancel', (e) => {
    if (!dragging) return;
    dragging = false;
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  });
  canvas.addEventListener('wheel', (e) => {
    if (frozen) return;
    e.preventDefault();
    ctx.sendScene({ type: 'orbit_zoom', delta: e.deltaY * 0.015 });
  }, { passive: false });

  function update(playerState, fxState, sceneHash, sceneJson, isFrozen) {
    frozen = Boolean(isFrozen);
    container.querySelectorAll('button, input, select').forEach((el) => {
      el.disabled = frozen;
    });
    if (!playerState) return;
    lastPlayerState = playerState;
    lastFxState = fxState;
    lastSceneHash = sceneHash;
    lastSceneJson = sceneJson;

    const dur = Math.max(0.5, playerState.duration || 15);
    const pos = playerState.position || 0;
    if (!isSeeking) {
      seekEl.max = String(dur);
      seekEl.value = String(Math.min(dur, pos));
    }
    timeEl.textContent = `${pos.toFixed(2)} / ${dur.toFixed(2)}s`;
    if (document.activeElement !== rateEl) rateEl.value = String(playerState.rate || 1);
    if (document.activeElement !== windEl && playerState.wind) windEl.value = String(Math.round(playerState.wind.x || 0));
    if (document.activeElement !== headEl && playerState.targetHeading != null) headEl.value = String(Math.round(playerState.targetHeading));
    if (document.activeElement !== ctrlEl && playerState.ctrlPath) ctrlEl.value = playerState.ctrlPath;
    loopEl.checked = Boolean(playerState.loop);
    if (document.activeElement !== camEl) camEl.value = playerState.cameraMode || 'cinematic';
    const isPlaying = playerState.playState === 'playing';
    playBtn.classList.toggle('btn-primary', !isPlaying);
    pauseBtn.classList.toggle('btn-primary', isPlaying);

    hudTitle.textContent = playerState.sceneTitle || playerState.scenePath || '未加载';
    const modeMap = { performance: '默认演出', rehearsal: '闭环排演中', replay: '记录回放' };
    hudMode.textContent = `${modeMap[playerState.mode] || playerState.mode} · ${playerState.playState === 'playing' ? '播放' : (playerState.playState === 'ended' ? '已结束' : '暂停')}`;
    rehearseBtn.textContent = playerState.mode === 'rehearsal' ? '结束排演' : '飞行排演';

    const sSum = playerState.stateSummary;
    const isGeneric = playerState.sceneKind === 'generic';
    hudAlt.style.display = isGeneric ? 'none' : 'inline-flex';
    hudRpm.style.display = isGeneric ? 'none' : 'inline-flex';
    rehearseBtn.disabled = frozen || isGeneric;
    windEl.disabled = frozen || isGeneric;
    headEl.disabled = frozen || isGeneric;
    if (ftEl) ftEl.disabled = frozen || isGeneric;
    ctrlEl.disabled = frozen || isGeneric;
    container.querySelector('[data-role="land-pad2"]').disabled = frozen || isGeneric;
    container.querySelector('[data-role="save-rec"]').disabled = frozen || isGeneric;
    container.querySelector('[data-testid="rehearsal-fault"]').disabled = frozen || isGeneric;
    if (!isGeneric && sSum && sSum.pos) {
      hudAlt.textContent = `ALT ${sSum.pos.y.toFixed(1)}m${sSum.crashed ? ' · 已坠毁' : (sSum.landed ? ' · 停机' : '')}`;
      hudRpm.textContent = `RPM ${Math.round(sSum.rotorRPM || 0)}`;
    }

    if (playerState.selection) {
      selEl.style.display = 'block';
      const s = playerState.selection;
      selEl.textContent = s.kind === 'part'
        ? `部件: ${s.label} · 损坏 ${s.damage}%`
        : `目标地面: (${s.point.x}, ${s.point.y}, ${s.point.z})`;
    } else {
      selEl.style.display = 'none';
    }

    if (playerState.error) {
      errEl.style.display = 'block';
      errEl.textContent = playerState.error;
    } else {
      errEl.style.display = 'none';
    }

    if (sceneHash && sceneJson && playerState.frame) {
      const r = canvas.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) {
        lastRenderSig = '';
      } else if (sharedWebGL.contextLost) {
        lastRenderSig = '';
        sharedWebGL.renderToCanvas(canvas, sceneHash, sceneJson, playerState.frame, fxState, playerState.cameraMode, playerState.orbit);
      } else {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const rw = Math.round(r.width * dpr);
        const rh = Math.round(r.height * dpr);
        const sig = `${sharedWebGL.renderEpoch}|${sceneHash}|${rw}x${rh}|${playerState.cameraMode}|${playerState.frameTime}|${JSON.stringify(playerState.orbit)}|${JSON.stringify(playerState.frame)}|${JSON.stringify(fxState)}`;
        if (sig !== lastRenderSig) {
          const okDraw = sharedWebGL.renderToCanvas(
            canvas,
            sceneHash,
            sceneJson,
            playerState.frame,
            fxState,
            playerState.cameraMode,
            playerState.orbit
          );
          if (okDraw) lastRenderSig = sig;
        }
      }
    }
  }

  function destroy() {
    window.removeEventListener('pointerup', onSeekEnd);
    window.removeEventListener('pointercancel', onSeekEnd);
  }

  return { update, canvas, destroy };
}
