(function () {
  'use strict';

  const D = window.GAME_DATA;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const stage = $('#stage');
  const screens = $$('.screen');

  const state = {
    screen: 'title',
    titleStarted: false,
    menuIndex: 0,
    difficulty: 'extreme',
    selectedMission: 'e1',
    party: ['elin', 'roc', 'shia', 'baldo'],
    selectedChar: 'elin',
    chars: D.CHARACTERS.map(c => JSON.parse(JSON.stringify(c))),
    storyIndex: 0,
    storyShown: 0,
    storyFull: false,
    storyAuto: false,
    storyFast: false,
    storyTimer: null,
    chapterShown: false,
    battle: null,
    ultimate: null,
    result: null,
    transitioning: false,
    exportMode: false,
    demoPlaying: false,
    demoTime: 0,
    demoLast: 0,
    sound: true,
    reducedMotion: false,
    modal: null,
    lastFrame: performance.now()
  };

  function icon(name, cls = '') {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D.ICONS[name] || D.ICONS.spark}</svg>`;
  }

  function charById(id) { return state.chars.find(c => c.id === id); }
  function originalChar(id) { return D.CHARACTERS.find(c => c.id === id); }
  function skillById(id) { return D.SKILLS[id]; }
  function sigilById(id) { return D.SIGILS[id]; }
  function missionById(id) { return Object.values(D.MISSIONS).flat().find(m => m.id === id); }
  function elementInfo(id) { return D.ELEMENTS[id]; }

  function bonusForLoadout(skills, sigils) {
    const bonus = { atk: 0, hp: 0, def: 0, crit: 0 };
    skills.filter(Boolean).forEach(id => {
      const s = skillById(id);
      if (s) Object.keys(bonus).forEach(k => bonus[k] += s.delta[k] || 0);
    });
    sigils.filter(Boolean).forEach(id => {
      const s = sigilById(id);
      if (s) Object.keys(bonus).forEach(k => bonus[k] += s.stats[k] || 0);
    });
    return bonus;
  }

  function effectiveStats(char, skills = char.skills, sigils = char.sigils) {
    const original = originalChar(char.id);
    const baseBonus = bonusForLoadout(original.skills, original.sigils);
    const bonus = bonusForLoadout(skills, sigils);
    const stats = {};
    Object.keys(char.stats).forEach(k => stats[k] = char.stats[k] + (bonus[k] || 0) - (baseBonus[k] || 0));
    return stats;
  }

  function powerFor(char) {
    const stats = effectiveStats(char);
    const base = originalChar(char.id);
    return Math.round(base.power + (stats.atk - base.stats.atk) * 6 + (stats.hp - base.stats.hp) * .35 + (stats.def - base.stats.def) * 3 + (stats.crit - base.stats.crit) * 45);
  }

  function partyPower() { return state.party.reduce((sum, id) => sum + powerFor(charById(id)), 0); }

  function traitSummary(char) {
    const map = new Map();
    char.sigils.filter(Boolean).forEach(id => {
      const s = sigilById(id);
      map.set(s.trait, (map.get(s.trait) || 0) + s.level);
    });
    return Array.from(map.entries());
  }

  function fitStage() {
    const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  }
  window.addEventListener('resize', fitStage);
  fitStage();

  let audioCtx = null;
  function playSound(type = 'move') {
    if (!state.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const tones = { move: [520, .025, .025], confirm: [740, .07, .06], back: [330, .05, .045], hit: [130, .045, .035], chest: [880, .09, .07] };
      const [freq, dur, vol] = tones[type] || tones.move;
      osc.type = type === 'hit' ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (type === 'confirm') osc.frequency.exponentialRampToValueAtTime(freq * 1.5, now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(.0001, now + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now); osc.stop(now + dur + .02);
    } catch (_) { /* audio is optional */ }
  }

  function showScreen(name, instant = false) {
    state.screen = name;
    screens.forEach(s => {
      const active = s.dataset.screen === name;
      s.classList.toggle('active', active);
      s.inert = !active;
      s.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
    stage.dataset.current = name;
    if (name !== 'story') clearStoryTimer();
    if (!instant) {
      const active = $(`#screen-${name}`);
      if (active && !state.reducedMotion) active.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
    }
  }

  async function transitionTo(name, prepare) {
    if (state.transitioning || state.exportMode) return;
    state.transitioning = true;
    playSound('confirm');
    $('#transition-curtain').classList.add('show');
    await wait(290);
    if (prepare) prepare();
    showScreen(name, true);
    await wait(170);
    $('#transition-curtain').classList.remove('show');
    state.transitioning = false;
  }

  function toast(message) {
    const el = $('#toast');
    el.querySelector('span').textContent = message;
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.classList.remove('show'), 1700);
  }

  function openModal(html, tour = false) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    root.classList.add('open');
    if (!tour) playSound('move');
  }
  function closeModal() {
    $('#modal-root').classList.remove('open');
    $('#modal-root').innerHTML = '';
    state.modal = null;
  }
  function modalHead(kicker, title) {
    return `<div class="modal-head"><div><span>${kicker}</span><h3>${title}</h3></div><button class="modal-close" data-modal-close aria-label="关闭">${icon('close')}</button></div>`;
  }

  /* TITLE */
  function resetTitle() {
    state.titleStarted = false;
    state.menuIndex = 0;
    stage.classList.remove('title-started');
    stage.classList.remove('title-ready');
    void stage.offsetWidth;
    stage.classList.add('title-ready');
    $('#title-menu').classList.remove('open');
    $('#title-menu').style.display = '';
    $$('#title-menu button').forEach((b, i) => {
      b.classList.toggle('selected', i === 0);
      b.style.opacity = '';
      b.style.transform = '';
    });
    $('#title-crest').style.opacity = '';
    $('#title-crest').style.transform = '';
    $('#title-logo').style.opacity = '';
    $('#title-logo').style.transform = '';
    $('#title-logo').style.top = '';
  }
  function startTitleMenu() {
    if (state.titleStarted) return;
    state.titleStarted = true;
    stage.classList.add('title-started');
    $('#title-menu').classList.add('open');
    playSound('confirm');
  }
  function selectMenu(index) {
    state.menuIndex = (index + 3) % 3;
    $$('#title-menu button').forEach((b, i) => b.classList.toggle('selected', i === state.menuIndex));
    playSound('move');
  }
  function activateMenu(action) {
    if (action === 'settings') {
      openModal(`${modalHead('SYSTEM · OPTIONS', '设置')}
        <div class="settings-row"><div><span>界面音效</span><small>技能、确认与宝箱的合成音效</small></div><button class="settings-toggle ${state.sound ? 'on' : ''}" data-setting="sound" aria-label="切换界面音效"><i></i></button></div>
        <div class="settings-row"><div><span>减少动态效果</span><small>降低界面装饰动画，保留必要反馈</small></div><button class="settings-toggle ${state.reducedMotion ? 'on' : ''}" data-setting="motion" aria-label="切换减少动态效果"><i></i></button></div>
        <div class="settings-row"><div><span>画面比例</span><small>固定 16:9 · 自动等比适配窗口</small></div><button class="text-button" data-modal-close>1920 × 1080</button></div>
        <div class="modal-actions"><button class="primary-button" data-modal-close><span>完成</span></button></div>`);
    } else {
      transitionTo('story', () => startStory());
    }
  }

  /* STORY */
  function clearStoryTimer() {
    if (state.storyTimer) { clearTimeout(state.storyTimer); state.storyTimer = null; }
  }
  function startStory() {
    clearStoryTimer();
    state.storyIndex = 0;
    state.storyShown = 0;
    state.storyFull = false;
    state.storyAuto = false;
    state.storyFast = false;
    state.chapterShown = false;
    $('#chapter-card').classList.remove('show');
    $('#story-auto').classList.remove('active');
    $('#story-fast').classList.remove('active');
    $('#term-tooltip').classList.remove('show');
    renderStoryLine();
  }
  function storyPlainText(line) { return line.text.replace(/\[\[(.*?)\|(.*?)\]\]/g, '$1'); }
  function renderStoryText(line, shown = Infinity) {
    const raw = line.text;
    let visible = '';
    let count = 0;
    let i = 0;
    while (i < raw.length) {
      if (raw.startsWith('[[', i)) {
        const end = raw.indexOf(']]', i);
        const inner = raw.slice(i + 2, end);
        const split = inner.indexOf('|');
        const term = inner.slice(0, split);
        const definition = inner.slice(split + 1);
        const take = Math.max(0, Math.min(term.length, shown - count));
        if (take > 0) visible += `<span class="term" data-term="${term}" data-def="${definition}">${term.slice(0, take)}</span>`;
        count += term.length;
        i = end + 2;
      } else {
        if (count < shown) visible += raw[i];
        count++;
        i++;
      }
      if (count >= shown) break;
    }
    $('#dialogue-text').innerHTML = visible;
  }
  function renderStoryLine() {
    clearStoryTimer();
    const line = D.STORY[state.storyIndex];
    state.storyShown = 0;
    state.storyFull = false;
    $('#speaker-name').textContent = line.speaker;
    $('#speaker-role').textContent = line.role;
    $('#speaker-medallion span').textContent = line.initial;
    $('#term-tooltip').classList.remove('show');
    renderStoryText(line, 0);
    const full = storyPlainText(line);
    const step = () => {
      if (state.exportMode || state.screen !== 'story' || state.chapterShown) return;
      if (state.storyFull) return;
      state.storyShown = Math.min(full.length, state.storyShown + (state.storyFast ? 4 : 1));
      renderStoryText(line, state.storyShown);
      if (state.storyShown >= full.length) {
        state.storyFull = true;
        if (state.storyAuto) state.storyTimer = setTimeout(nextStory, state.storyFast ? 700 : 1900);
      } else {
        state.storyTimer = setTimeout(step, state.storyFast ? 18 : 34);
      }
    };
    state.storyTimer = setTimeout(step, 180);
  }
  function completeStoryLine() {
    const line = D.STORY[state.storyIndex];
    state.storyShown = storyPlainText(line).length;
    state.storyFull = true;
    renderStoryText(line, state.storyShown);
  }
  function nextStory() {
    clearStoryTimer();
    if (state.chapterShown) return;
    if (!state.storyFull) { completeStoryLine(); return; }
    if (state.storyIndex < D.STORY.length - 1) {
      state.storyIndex++;
      renderStoryLine();
    } else {
      state.chapterShown = true;
      $('#chapter-card').classList.add('show');
      playSound('confirm');
    }
  }
  function finishChapter() {
    if (!state.chapterShown) return;
    transitionTo('mission', () => renderMissions());
  }
  function showTermTooltip(termEl) {
    const tooltip = $('#term-tooltip');
    tooltip.querySelector('strong').textContent = termEl.dataset.term;
    tooltip.querySelector('span').textContent = termEl.dataset.def;
    const panel = $('#dialogue-panel').getBoundingClientRect();
    const rect = termEl.getBoundingClientRect();
    const scale = panel.width / $('#dialogue-panel').offsetWidth;
    let left = (rect.left - panel.left) / scale - 40;
    let top = (rect.top - panel.top) / scale + 34;
    left = clamp(left, 20, panel.width / scale - 360);
    top = Math.min(top, 120);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.classList.add('show');
  }

  /* MISSIONS */
  function renderMissions() {
    const list = D.MISSIONS[state.difficulty];
    if (!list.some(m => m.id === state.selectedMission)) state.selectedMission = list[0].id;
    $$('#difficulty-rail button').forEach(b => b.classList.toggle('selected', b.dataset.difficulty === state.difficulty));
    const labels = { normal: '普通任务', hard: '困难任务', extreme: '极难任务', legendary: '传说任务' };
    $('#mission-list-title').textContent = labels[state.difficulty];
    $('#mission-count').textContent = `${String(list.length).padStart(2, '0')} CONTRACTS`;
    $('#mission-party-power').textContent = fmt(partyPower());
    $('#mission-list').innerHTML = list.map(m => `
      <button class="mission-item ${m.id === state.selectedMission ? 'selected' : ''}" data-mission="${m.id}">
        <span class="mission-icon">${icon(m.icon)}</span>
        <h3>${m.name}<span class="mission-type">${m.type}</span></h3>
        <div class="mission-meta"><span>${icon('pin')}${m.location}</span><span>${icon('power')}推荐 ${fmt(m.power)}</span><span>${icon('hourglass')}${m.time}</span></div>
        <div class="mission-reward">主要奖励 · <b>${m.reward}</b></div>
      </button>`).join('');
    renderMissionDetail();
  }
  function renderMissionDetail() {
    const m = missionById(state.selectedMission);
    const power = partyPower();
    const ratio = clamp(power / m.power, 0, 1);
    const boss = m.boss ? `<div class="boss-contract">
      <div class="boss-contract-icon">${icon('fire')}</div>
      <div><small>${m.boss.title} · Lv.${m.boss.level}</small><strong>${m.boss.name}</strong></div>
      <div class="boss-element"><span>弱点</span><b class="element-water">${icon('water')}</b></div>
    </div>` : `<div class="boss-contract"><div class="boss-contract-icon">${icon(m.icon)}</div><div><small>任务目标</small><strong>${m.type} · ${m.location}</strong></div></div>`;
    $('#mission-detail').innerHTML = `
      <div class="detail-kicker"><span>CONTRACT DETAIL</span><i></i><span>${m.type}</span></div>
      <h2>${m.name}</h2>
      <div class="detail-location">${icon('pin')}${m.location}<span>·</span>预计 ${m.time}</div>
      <p class="detail-objective">${m.objective}</p>
      ${boss}
      <div class="contract-rewards"><span>可能获得的奖励</span><div class="reward-chips">${m.rewards.map(r => `<b>${r}</b>`).join('')}</div></div>
      <div class="power-contract">
        <div><span>当前队伍战力</span><strong>${fmt(power)}</strong></div>
        <div class="power-bar"><i style="width:${ratio * 100}%"></i><b style="left:${Math.min(99, ratio * 100)}%"></b></div>
        <button class="primary-button" id="mission-depart"><span>出发</span><small>DEPLOY</small></button>
      </div>`;
  }

  /* FORMATION */
  function renderFormation() {
    $('#formation-power').textContent = fmt(partyPower());
    $('#formation-slots').innerHTML = state.party.map((id, index) => {
      const c = charById(id);
      const el = elementInfo(c.element);
      return `<button class="formation-slot element-${c.element} ${id === state.selectedChar ? 'selected' : ''}" data-slot="${index}">
        <span class="slot-element">${icon(el.name === '风' ? 'wind' : c.element)}</span>
        <span class="slot-role">${index === 0 ? '操作角色 · 点击更换' : '队员 · 点击更换'}</span>
        <h3>${c.name}</h3>
        <div class="slot-weapon">${c.weapon}<b>${el.name}属性</b></div>
        <div class="slot-stats"><span>Lv.${c.level} · ${c.weapon}</span><strong>${fmt(powerFor(c))}</strong></div>
      </button>`;
    }).join('');
    renderCharacterSummary();
    renderLoadout();
  }
  function renderCharacterSummary(previewStats = null, previewPower = null) {
    const c = charById(state.selectedChar);
    const el = elementInfo(c.element);
    const stats = previewStats || effectiveStats(c);
    const base = effectiveStats(c);
    const power = previewPower == null ? powerFor(c) : previewPower;
    const deltaClass = (key) => {
      const diff = stats[key] - base[key];
      return diff > 0 ? 'delta-up' : diff < 0 ? 'delta-down' : '';
    };
    const deltaText = (key) => {
      const diff = Math.round(stats[key] - base[key]);
      return diff ? `${diff > 0 ? '+' : ''}${diff}` : '';
    };
    $('#character-summary').style.setProperty('--el', el.color);
    $('#character-summary').innerHTML = `
      <div class="summary-top">
        <div class="summary-emblem">${icon(c.element)}</div>
        <div class="summary-name"><h3>${c.name}</h3><p>${c.title} · ${c.weapon}</p></div>
        <div class="summary-level"><span>LEVEL</span><strong>${c.level}</strong></div>
      </div>
      <div class="summary-exp"><div><span>经验值</span><span>${c.exp}% · 距离下一级 ${Math.round((100 - c.exp) * 128)} EXP</span></div><div class="exp-track"><i style="width:${c.exp}%"></i></div></div>
      <div class="stat-grid">
        ${[['atk', '攻击', 'attack'], ['hp', '生命', 'health'], ['def', '防御', 'defense'], ['crit', '暴击', 'crit']].map(([key, label, ic]) => `<div class="stat-cell">${icon(ic)}<span>${label}</span><strong>${fmt(stats[key])}${key === 'crit' ? '%' : ''}</strong><em class="${deltaClass(key)}">${deltaText(key)}</em></div>`).join('')}
      </div>
      <div class="summary-power"><span>角色战力</span><strong>${fmt(power)}</strong></div>`;
  }
  function renderLoadout() {
    const c = charById(state.selectedChar);
    const el = elementInfo(c.element);
    $('#loadout-panel').style.setProperty('--el', el.color);
    const traits = traitSummary(c);
    $('#loadout-panel').innerHTML = `
      <div class="loadout-section">
        <div class="loadout-heading"><div><span>WEAPON</span><strong>武器</strong></div><small>已装备</small></div>
        <div class="weapon-row"><div class="weapon-icon">${icon(c.weaponIcon)}</div><div><h4>${c.weaponName}</h4><p>${c.weapon} · ${el.name}属性 · 契合度 92%</p></div><span class="weapon-level">Lv.${c.weaponLevel}</span></div>
      </div>
      <div class="loadout-section">
        <div class="loadout-heading"><div><span>SKILLS</span><strong>技能配置</strong></div><small>点击技能替换 · 属性实时预览</small></div>
        <div class="skill-grid">${c.skills.map((id, i) => { const s = skillById(id); return `<button class="skill-slot" data-skill-slot="${i}"><span class="skill-replace">⇄</span><div class="skill-icon">${icon(s.icon)}</div><h4>${s.name}</h4><p>冷却 ${s.cooldown} 秒</p><p class="skill-desc">${s.desc}</p></button>`; }).join('')}</div>
      </div>
      <div class="loadout-section">
        <div class="loadout-heading"><div><span>SIGILS</span><strong>徽印镶嵌</strong></div><small>同类特性可叠加</small></div>
        <div class="sigil-row">${c.sigils.map((id, i) => { const s = id ? sigilById(id) : null; return s ? `<button class="sigil-slot rarity-${s.rarity}" data-sigil-slot="${i}"><span class="sigil-gem">${icon(s.icon)}</span><span><h4>${s.name}</h4><p>${s.trait} · Lv.${s.level}</p></span></button>` : `<button class="sigil-slot empty" data-sigil-slot="${i}">${icon('plus')}<span>空置徽印槽</span></button>`; }).join('')}</div>
        <div class="trait-summary">${traits.map(([trait, lv]) => `<b>${trait}特性 · Lv.${lv}</b>`).join('')}</div>
      </div>`;
  }
  function selectFormationSlot(index) {
    state.selectedChar = state.party[index];
    renderFormation();
    playSound('move');
  }
  function renderRosterModal(slotIndex, tour = false, selectedId = null) {
    state.modal = { type: 'roster', slotIndex, selectedId };
    openModal(`${modalHead(`SQUAD SLOT 0${slotIndex + 1}`, '选择队员')}
      <div class="roster-grid">${state.chars.map(c => `<button class="roster-card element-${c.element} ${c.id === selectedId ? 'selected' : ''}" data-roster="${c.id}"><span class="roster-icon">${icon(c.element)}</span><h4>${c.name}</h4><p>${c.weapon} · ${elementInfo(c.element).name}属性</p><span class="roster-power">${fmt(powerFor(c))}</span><span class="roster-level">Lv.${c.level}</span></button>`).join('')}</div>
      <div class="modal-actions"><button class="secondary-button" data-modal-close><span>取消</span></button><button class="primary-button" data-tour="confirm" data-confirm-roster ${selectedId ? '' : 'style="opacity:.45"'}><span>确认替换</span></button></div>`, tour);
  }
  function confirmRoster(id) {
    if (!state.modal || state.modal.type !== 'roster') return;
    const slot = state.modal.slotIndex;
    state.party[slot] = id;
    state.selectedChar = id;
    closeModal();
    renderFormation();
    playSound('confirm');
    toast(`${charById(id).name} 已加入编队`);
  }
  function renderSkillModal(slotIndex, selectedId, tour = false) {
    const c = charById(state.selectedChar);
    state.modal = { type: 'skill', slotIndex, selectedId };
    const oldId = c.skills[slotIndex];
    const nextSkills = c.skills.slice(); nextSkills[slotIndex] = selectedId;
    const preview = effectiveStats(c, nextSkills, c.sigils);
    const current = effectiveStats(c);
    const previewPower = powerFor({ ...c, skills: nextSkills });
    openModal(`${modalHead('SKILL LOADOUT · 实时预览', '替换技能')}
      <div class="replacement-list">${Object.values(D.SKILLS).map(s => `<button class="replacement-card element-${c.element} ${s.id === selectedId ? 'selected' : ''}" data-replace-skill="${s.id}"><span class="replacement-icon">${icon(s.icon)}</span><h4>${s.name}</h4><p>${s.desc}</p><div class="replacement-meta">冷却 ${s.cooldown} 秒 · ${s.id === oldId ? '当前装备' : '可替换'}</div></button>`).join('')}</div>
      <div class="preview-strip"><span>属性预览</span>${[['atk', '攻击'], ['hp', '生命'], ['crit', '暴击']].map(([k, label]) => { const diff = Math.round(preview[k] - current[k]); return `<div class="preview-stat">${label}<strong>${fmt(preview[k])}${k === 'crit' ? '%' : ''}</strong><em class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? '+' : ''}${diff || '—'}</em></div>`; }).join('')}<div class="preview-stat">战力<strong>${fmt(previewPower)}</strong></div></div>
      <div class="modal-actions"><button class="secondary-button" data-modal-close><span>取消</span></button><button class="primary-button" data-tour="confirm" data-confirm-skill><span>确认替换</span></button></div>`, tour);
    renderCharacterSummary(preview, previewPower);
  }
  function confirmSkill(id) {
    if (!state.modal || state.modal.type !== 'skill') return;
    const c = charById(state.selectedChar);
    c.skills[state.modal.slotIndex] = id;
    closeModal();
    renderFormation();
    playSound('confirm');
    toast(`已装备 ${skillById(id).name}`);
  }
  function renderSigilModal(slotIndex, selectedId, tour = false) {
    const c = charById(state.selectedChar);
    state.modal = { type: 'sigil', slotIndex, selectedId };
    const nextSigils = c.sigils.slice(); nextSigils[slotIndex] = selectedId;
    const preview = effectiveStats(c, c.skills, nextSigils);
    const current = effectiveStats(c);
    const previewPower = powerFor({ ...c, sigils: nextSigils });
    openModal(`${modalHead('SIGIL ATTUNEMENT · 实时预览', '替换徽印')}
      <div class="replacement-list">${Object.values(D.SIGILS).map(s => `<button class="replacement-card rarity-${s.rarity} ${s.id === selectedId ? 'selected' : ''}" data-replace-sigil="${s.id}"><span class="replacement-icon">${icon(s.icon)}</span><h4>${s.name}</h4><p>${s.desc}</p><div class="replacement-meta">${s.trait}特性 · Lv.${s.level} · ${D.RARITIES[s.rarity].name}品</div></button>`).join('')}</div>
      <div class="preview-strip"><span>属性预览</span>${[['atk', '攻击'], ['hp', '生命'], ['crit', '暴击']].map(([k, label]) => { const diff = Math.round(preview[k] - current[k]); return `<div class="preview-stat">${label}<strong>${fmt(preview[k])}${k === 'crit' ? '%' : ''}</strong><em class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? '+' : ''}${diff || '—'}</em></div>`; }).join('')}<div class="preview-stat">战力<strong>${fmt(previewPower)}</strong></div></div>
      <div class="modal-actions"><button class="secondary-button" data-modal-close><span>取消</span></button><button class="primary-button" data-tour="confirm" data-confirm-sigil><span>确认镶嵌</span></button></div>`, tour);
    renderCharacterSummary(preview, previewPower);
  }
  function confirmSigil(id) {
    if (!state.modal || state.modal.type !== 'sigil') return;
    const c = charById(state.selectedChar);
    c.sigils[state.modal.slotIndex] = id;
    closeModal();
    renderFormation();
    playSound('confirm');
    toast(`已镶嵌 ${sigilById(id).name}`);
  }

  /* BATTLE */
  function startBattle() {
    closeModal();
    state.ultimate = null;
    state.battle = {
      t: 0,
      layers: [100, 100, 100],
      mode: 0,
      chain: 0,
      chainTime: false,
      overload: false,
      broken: false,
      chainDone: false,
      overloadDone: false,
      ultimateStarted: false,
      skillCds: [0, 0, 0, 0],
      ults: [100, 58, 26, 12],
      hp: [86, 74, 81, 92],
      combo: 0,
      event: null,
      eventUntil: 0,
      nextDamage: 3.0,
      finished: false
    };
    $('#damage-layer').innerHTML = '';
    $('#screen-battle').classList.remove('chain-time', 'overload', 'break-state');
    buildTeamHud();
    buildBossLayers();
    buildSkillDock();
    updateBattleHud();
    showScreen('battle', true);
    showBattleEvent('天渊兽现身', '焰冠龙 伊格瑞斯 · 火山霸主', '', 2.5);
    playSound('confirm');
  }

  function buildTeamHud() {
    $('#team-hud').innerHTML = state.party.map((id, i) => {
      const c = charById(id);
      return `<div class="team-member element-${c.element} ${i === 0 ? 'active' : ''}" data-team="${i}">
        <div class="team-portrait">${icon(c.element)}</div>
        <div class="team-name-row"><strong>${c.name}</strong><span>Lv.${c.level}</span><b>${i === 0 ? '操作角色' : elementInfo(c.element).name + '属性'}</b></div>
        <div class="team-bars"><div class="hp-track"><i data-hp="${i}"></i></div><div class="ult-row"><span>奥义</span><div class="ult-track">${Array.from({ length: 5 }, (_, j) => `<i data-ult="${i}-${j}"></i>`).join('')}</div><b data-ult-value="${i}">0%</b></div></div>
      </div>`;
    }).join('');
  }

  function buildBossLayers() {
    $('#boss-layers').innerHTML = ['I', 'II', 'III'].map((label, i) => `<div class="boss-layer" data-layer-row="${i}"><span>${label}</span><div class="layer-track"><i data-layer="${i}"></i></div></div>`).join('');
  }

  function buildSkillDock() {
    const c = charById(state.party[0]);
    const el = elementInfo(c.element);
    $('#skill-dock').innerHTML = c.skills.map((id, i) => {
      const s = skillById(id);
      return `<button class="battle-skill element-${c.element}" data-battle-skill="${i}"><span class="skill-key">${i + 1}</span><span class="cooldown-mask"></span><span class="cooldown-text">0</span><span class="battle-skill-icon">${icon(s.icon)}</span><h4>${s.name}</h4></button>`;
    }).join('') + `<button class="ultimate-button element-${c.element}" id="battle-ultimate"><span class="ult-key">Q</span><span class="ult-icon">${icon(c.element)}</span><strong>奥义</strong><small id="ult-button-state">READY</small></button>`;
    $('#skill-dock').style.setProperty('--el', el.color);
  }

  function updateBattleHud() {
    const b = state.battle;
    if (!b) return;
    const total = Math.floor(b.t);
    $('#battle-time').textContent = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    b.layers.forEach((v, i) => {
      const bar = $(`[data-layer="${i}"]`);
      if (bar) bar.style.width = `${clamp(v, 0, 100)}%`;
      const row = $(`[data-layer-row="${i}"]`);
      if (row) row.classList.toggle('depleted', v <= 0);
    });
    const remainingLayers = b.layers.filter(v => v > 0).length;
    $('#boss-layer-count').textContent = remainingLayers ? `剩余 ${remainingLayers} 层` : '生命层耗尽';
    const modeWidth = b.broken ? 0 : b.overload ? b.mode : Math.min(100, b.mode);
    $('#boss-mode-fill').style.width = `${modeWidth}%`;
    $('#boss-mode-label').textContent = b.broken ? '破防' : b.overload ? '超载' : b.mode > 70 ? '临界' : '稳定';
    $('#boss-hud').classList.toggle('overload', b.overload && !b.broken);
    $('#boss-state-badge').textContent = b.broken ? 'BREAK · 破防' : b.overload ? 'OVERLOAD · 超载' : b.chainTime ? 'SYNCHRO · 连携时刻' : '稳定';
    $('#boss-state-badge').style.color = b.broken ? '#8ff0db' : b.overload ? '#ff8c68' : b.chainTime ? '#8ff0db' : '#cf9e74';
    $('#break-timer').textContent = `无法行动 · ${Math.max(0, 39 - b.t).toFixed(1)}s`;
    $('#screen-battle').classList.toggle('chain-time', b.chainTime);
    $('#screen-battle').classList.toggle('overload', b.overload && !b.broken);
    $('#screen-battle').classList.toggle('break-state', b.broken);
    $('#chain-value').textContent = Math.round(b.chain);
    $('#chain-ring-fill').style.strokeDashoffset = 314 * (1 - b.chain / 100);
    $('#chain-state').textContent = b.chainTime ? '连携时刻' : b.chain >= 100 ? '可以发动' : '蓄势中';
    $('#chain-hint').textContent = b.chainTime ? '敌军动作减慢 · 全队强化' : b.chain >= 100 ? '按 E 发动连携时刻' : '全员协作，积攒连携时刻';
    $('#combo-counter strong').textContent = b.combo;
    state.party.forEach((id, i) => {
      const hp = $(`[data-hp="${i}"]`);
      if (hp) hp.style.width = `${b.hp[i]}%`;
      const ult = b.ults[i];
      for (let j = 0; j < 5; j++) {
        const seg = $(`[data-ult="${i}-${j}"]`);
        if (seg) seg.classList.toggle('filled', ult >= (j + 1) * 20);
      }
      const value = $(`[data-ult-value="${i}"]`);
      if (value) value.textContent = `${Math.round(ult)}%`;
      const member = $(`[data-team="${i}"]`);
      if (member) member.classList.toggle('ult-ready', ult >= 100);
    });
    const c = charById(state.party[0]);
    c.skills.forEach((id, i) => {
      const btn = $(`[data-battle-skill="${i}"]`);
      if (!btn) return;
      const max = skillById(id).cooldown;
      const cd = b.skillCds[i];
      const wasCooling = btn.dataset.cooling === '1';
      const isCooling = cd > 0;
      btn.classList.toggle('cooling', isCooling);
      btn.dataset.cooling = isCooling ? '1' : '0';
      if (wasCooling && !isCooling) {
        btn.classList.remove('ready-flash');
        void btn.offsetWidth;
        btn.classList.add('ready-flash');
      }
      btn.style.setProperty('--cd', `${cd / max * 360}deg`);
      btn.querySelector('.cooldown-text').textContent = cd > 0 ? Math.ceil(cd) : '';
    });
    const ultBtn = $('#battle-ultimate');
    if (ultBtn) {
      ultBtn.classList.toggle('locked', b.ults[0] < 100);
      $('#ult-button-state').textContent = b.ults[0] >= 100 ? 'READY' : `${Math.round(b.ults[0])}%`;
    }
    const event = $('#battle-event');
    if (b.event && performance.now() < b.eventUntil) {
      event.classList.add('show');
      event.className = `battle-event show ${b.event.type || ''}`;
      event.querySelector('span').textContent = b.event.kicker || 'BATTLE EVENT';
      event.querySelector('strong').textContent = b.event.title;
      event.querySelector('small').textContent = b.event.sub;
    } else {
      event.classList.remove('show');
    }
  }

  function showBattleEvent(title, sub, type = '', duration = 2.2, kicker = 'BATTLE EVENT') {
    if (!state.battle) return;
    state.battle.event = { title, sub, type, kicker };
    state.battle.eventUntil = performance.now() + duration * 1000;
    updateBattleHud();
  }

  function spawnDamage(amount, type = 'normal', x, y) {
    const layer = $('#damage-layer');
    const el = document.createElement('div');
    el.className = `damage-number ${type}`;
    const px = x == null ? 760 + Math.random() * 400 : x;
    const py = y == null ? 350 + Math.random() * 270 : y;
    el.style.left = `${px}px`;
    el.style.top = `${py}px`;
    const label = type === 'crit' ? 'CRITICAL' : type === 'weak' ? 'WEAK HIT' : type === 'heal' ? 'RECOVER' : '';
    el.innerHTML = `${fmt(amount)}${label ? `<small>${label}</small>` : ''}`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 1150);
  }

  function damageBoss(percent) {
    const b = state.battle;
    if (!b || b.broken) return;
    let remaining = percent;
    for (let i = 0; i < b.layers.length && remaining > 0; i++) {
      const dealt = Math.min(b.layers[i], remaining);
      b.layers[i] -= dealt;
      remaining -= dealt;
    }
    if (b.layers.every(v => v <= 0) && !b.broken) b.layers[2] = 1;
  }

  function useBattleSkill(index) {
    const b = state.battle;
    if (!b || state.screen !== 'battle' || b.broken || b.skillCds[index] > 0) return;
    const c = charById(state.party[0]);
    const s = skillById(c.skills[index]);
    b.skillCds[index] = s.cooldown;
    b.combo += 3 + index;
    b.ults[0] = clamp(b.ults[0] + 9, 0, 100);
    b.ults[1] = clamp(b.ults[1] + 3, 0, 100);
    b.chain = clamp(b.chain + 6, 0, 100);
    const type = index === 3 ? 'weak' : index === 1 ? 'crit' : 'normal';
    const amount = type === 'crit' ? 18600 : type === 'weak' ? 24800 : 12400 + index * 1800;
    damageBoss(type === 'weak' ? 7 : 4.5);
    spawnDamage(amount, type);
    playSound('hit');
    const btn = $(`[data-battle-skill="${index}"]`);
    if (btn) { btn.classList.remove('ready-flash'); void btn.offsetWidth; btn.classList.add('ready-flash'); }
    updateBattleHud();
  }

  function triggerChainTime() {
    const b = state.battle;
    if (!b || b.chainTime) return;
    b.chainTime = true;
    b.chain = 100;
    b.ults = b.ults.map(v => clamp(v + 18, 0, 100));
    showBattleEvent('连携时刻', '敌军动作减慢 · 全队攻击与奥义获得强化', '', 2.6, 'SYNCHRO TIME');
    playSound('confirm');
  }

  function triggerOverload() {
    const b = state.battle;
    if (!b || b.overload || b.broken) return;
    b.overload = true;
    b.overloadDone = true;
    b.mode = 100;
    showBattleEvent('首领超载', '警告：伊格瑞斯的攻击变得狂暴', 'danger', 2.8, 'OVERLOAD WARNING');
    playSound('hit');
  }

  function triggerBreak() {
    const b = state.battle;
    if (!b) return;
    b.broken = true;
    b.overload = false;
    b.chainTime = false;
    b.chain = 0;
    b.mode = 0;
    b.layers = [0, 0, 0];
    showBattleEvent('破防', '焰冠龙 伊格瑞斯 无法行动 · 全队输出提升', 'break', 2.8, 'BREAK STATE');
    playSound('confirm');
  }

  function startUltimate() {
    const b = state.battle;
    if (!b || state.ultimate || b.broken) return;
    if (b.ults[0] < 100) { toast('奥义槽尚未充满'); return; }
    b.ultimateStarted = true;
    b.ults = [100, 100, 100, 100];
    b.chain = 100;
    state.ultimate = { t: 0, skipped: false, total: 1286400 };
    $('#chain-nodes').innerHTML = state.party.map(charById).map((c, i) => `<div class="chain-node element-${c.element}"><b><span>${i + 1}</span></b><div><strong>${c.name}</strong><small>${elementInfo(c.element).name}属性 · 奥义</small></div></div>`).join('');
    showScreen('ultimate', true);
    applyUltimateVisual(0);
    playSound('confirm');
  }

  function applyUltimateVisual(time) {
    const u = state.ultimate;
    if (!u) return;
    const party = state.party.map(charById);
    const stageIndex = Math.min(3, Math.floor(time / 1.8));
    const c = party[stageIndex];
    const el = elementInfo(c.element);
    const screen = $('#screen-ultimate');
    screen.style.setProperty('--ult-color', el.color);
    $('#ultimate-portrait').style.color = el.color;
    $('#ultimate-portrait span').textContent = c.name.slice(0, 1);
    $('#ultimate-element').textContent = `${el.name}属性`;
    $('#ultimate-element').style.color = el.color;
    $('#ultimate-name').textContent = c.ultimate;
    $('#ultimate-user').textContent = c.name;
    $('#ultimate-chain-count').textContent = `CHAIN 0${stageIndex + 1}`;
    $$('.chain-node').forEach((n, i) => n.classList.toggle('active', i <= stageIndex));
    const stageTime = time - stageIndex * 1.8;
    const damages = [186400, 224800, 198600, 241000];
    $('#ultimate-damage').classList.toggle('show', stageTime > .75);
    $('#ultimate-damage strong').textContent = fmt(damages[stageIndex]);
    $('#ultimate-damage small').textContent = stageIndex === 2 ? '弱点属性' : '奥义伤害';
    $('#ultimate-finisher').classList.toggle('show', time >= 7.2);
    const first = party[0];
    const firstEl = elementInfo(first.element);
    const finisherNames = { wind: '风神龙吟', fire: '炎帝龙吟', water: '沧澜龙吟', earth: '山岳龙吟', light: '晨星龙吟', dark: '无明龙吟' };
    if (time >= 7.2) screen.style.setProperty('--ult-color', firstEl.color);
    $('#finisher-name').textContent = `终焉 · ${finisherNames[first.element]}`;
    $('#finisher-element').textContent = `第一释放者属性 · ${firstEl.name}`;
    $('#finisher-total').textContent = fmt(u.total);
  }

  function finishUltimate(skipped = false) {
    if (!state.ultimate) return;
    state.ultimate = null;
    const b = state.battle;
    if (b) {
      b.t = 36;
      b.layers = [0, 0, 0];
      b.mode = 0;
      b.chain = 0;
      b.chainTime = false;
      b.broken = true;
      b.overload = false;
    }
    showScreen('battle', true);
    triggerBreak();
    if (skipped) toast('已跳过连锁奥义演出');
  }

  function updateUltimate(dt) {
    const u = state.ultimate;
    if (!u) return;
    u.t += dt;
    applyUltimateVisual(u.t);
    if (u.t >= 10.4) finishUltimate(false);
  }

  function updateBattle(dt) {
    const b = state.battle;
    if (!b || state.screen !== 'battle' || state.ultimate || b.finished) return;
    b.t += dt;
    b.skillCds = b.skillCds.map(v => Math.max(0, v - dt));
    b.ults = b.ults.map((v, i) => clamp(v + (i === 0 ? .7 : .35) * dt, 0, 100));
    if (b.chainTime) {
      b.chain = Math.max(0, b.chain - dt * 18);
      if (b.chain <= 0) b.chainTime = false;
    } else if (!b.broken) {
      b.chain = clamp(b.chain + dt * 14.2, 0, 100);
    }
    if (b.overload && !b.broken) {
      b.mode = Math.max(12, b.mode - dt * 3.2);
    } else if (!b.broken) {
      b.mode = clamp(b.mode + dt * 6.8, 0, 100);
    }
    if (b.t >= 7 && !b.chainDone) {
      b.chainDone = true;
      triggerChainTime();
    }
    if (b.t >= 15 && !b.overloadDone) triggerOverload();
    if (b.t > 2.7 && b.t < 20 && b.t >= b.nextDamage && !b.broken) {
      const type = Math.random() > .72 ? 'crit' : Math.random() > .55 ? 'weak' : 'normal';
      const amount = type === 'crit' ? 18600 : type === 'weak' ? 22400 : 12800;
      spawnDamage(amount, type);
      damageBoss(type === 'weak' ? 6 : 4);
      b.combo += type === 'crit' ? 5 : 3;
      b.nextDamage = b.t + 1.05;
    }
    if (b.t >= 20 && !b.ultimateStarted) startUltimate();
    if (b.broken && b.t >= 39 && !b.finished) {
      b.finished = true;
      showResults();
    }
    updateBattleHud();
  }

  /* RESULTS */
  const CONTRIBUTIONS = [
    { id: 'elin', value: 38, damage: '486,200' },
    { id: 'roc', value: 27, damage: '344,900' },
    { id: 'shia', value: 21, damage: '267,300' },
    { id: 'baldo', value: 14, damage: '178,000' }
  ];
  const RANKS = ['C', 'B', 'A', 'S', 'S+'];
  const RANK_COMMENTS = ['航路仍待开拓', '可靠的空行者', '出色的战术执行', '群岛传颂的威名', '超越传说的晨星'];

  function chestSvg(rarity) {
    return `<svg viewBox="0 0 120 96" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">
      <g class="chest-lid"><path d="M12 40V26a14 14 0 0 1 14-14h68a14 14 0 0 1 14 14v14Z"/><path d="M12 40h96M31 13v27m58-27v27"/></g>
      <path d="M12 40h96v42H12Z"/><path d="M31 40v42m58-42v42"/><path d="m60 47 6 12 12 6-12 6-6 12-6-12-12-6 12-6Z" fill="currentColor" opacity=".55"/>
    </svg>`;
  }

  function showResults() {
    state.ultimate = null;
    state.result = { t: 0, opened: [false, false, false], skipped: false, rankIndex: 0, exp: 0 };
    $('#result-time').textContent = '03:42';
    $('#contribution-list').innerHTML = CONTRIBUTIONS.map((row, i) => {
      const c = charById(row.id);
      return `<div class="contribution-row element-${c.element} ${i === 0 ? 'mvp' : ''}" data-contribution="${i}"><div class="contribution-name">${icon(c.element)}${c.name}</div><div class="contribution-track"><i style="width:0"></i></div><div class="contribution-value">${row.value}%</div></div>`;
    }).join('');
    const chestItems = [[D.ITEMS[3]], [D.ITEMS[2]], [D.ITEMS[0], D.ITEMS[1]]];
    $('#chest-row').innerHTML = ['copper', 'silver', 'gold'].map((rarity, i) => `<button class="chest-card rarity-${rarity}" data-chest="${i}"><span class="chest-rarity">${D.RARITIES[rarity].name}宝箱</span><div class="chest-visual">${chestSvg(rarity)}</div><strong class="chest-name">${['铜', '银', '金'][i]}之宝箱</strong><span class="chest-status">点击开启</span><div class="chest-items">${chestItems[i].map(item => `<b style="--item-color:${D.RARITIES[item.rarity].color}" title="${item.name} ×${item.qty}">${icon(item.icon)}</b>`).join('')}</div></button>`).join('');
    $('#loot-summary').innerHTML = '<span>点击宝箱开启奖励</span>';
    $('#rank-letter').textContent = 'C';
    $('#rank-caption').textContent = 'RANK';
    $('#rank-comment').textContent = RANK_COMMENTS[0];
    $('#exp-gain').textContent = '+0';
    $('#level-after').textContent = 'Lv.42';
    $('#exp-fill').style.width = '0%';
    $$('.contribution-track i').forEach(i => i.style.width = '0%');
    showScreen('result', true);
    playSound('confirm');
  }

  function openChest(index, silent = false) {
    const r = state.result;
    if (!r || r.opened[index]) return;
    r.opened[index] = true;
    const card = $(`[data-chest="${index}"]`);
    if (card) card.classList.add('opened');
    const names = ['铜宝箱：航行货币 ×32,000', '银宝箱：星辉恢复药 ×3', '金宝箱：火核晶 ×2、极难徽印 ×1'];
    $('#loot-summary').innerHTML = `<span>${names[index]}</span>`;
    if (!silent) playSound('chest');
  }

  function skipResults() {
    const r = state.result;
    if (!r) return;
    r.skipped = true;
    r.t = 12;
    r.rankIndex = 4;
    r.exp = 24800;
    for (let i = 0; i < 3; i++) openChest(i, true);
    updateResultsVisual();
  }

  function updateResultsVisual() {
    const r = state.result;
    if (!r) return;
    $('#rank-letter').textContent = RANKS[r.rankIndex];
    $('#rank-comment').textContent = RANK_COMMENTS[r.rankIndex];
    $('#rank-caption').textContent = r.rankIndex === 4 ? 'LEGENDARY RANK' : 'RANK';
    $('#exp-gain').textContent = `+${fmt(r.exp)}`;
    $('#level-after').textContent = r.exp >= 20000 ? 'Lv.43' : 'Lv.42';
    $('#exp-fill').style.width = `${clamp(r.exp / 24800) * 100}%`;
    $$('.contribution-row').forEach((row, i) => {
      const width = clamp((r.t - .7 - i * .18) / 1.1) * CONTRIBUTIONS[i].value;
      row.querySelector('.contribution-track i').style.width = `${width}%`;
    });
  }

  function updateResults(dt) {
    const r = state.result;
    if (!r || state.screen !== 'result' || r.skipped) return;
    r.t += dt;
    r.rankIndex = r.t < 2.3 ? Math.min(4, Math.floor(r.t / .46)) : 4;
    r.exp = Math.round(24800 * easeOut((r.t - .8) / 2.2));
    if (r.t >= 4.2) openChest(0, true);
    if (r.t >= 6.1) openChest(1, true);
    if (r.t >= 8.2) openChest(2, true);
    updateResultsVisual();
  }

  /* NAVIGATION + INPUT */
  function goBack() {
    if ($('#modal-root').classList.contains('open')) { closeModal(); renderFormation(); return; }
    if ($('#directory').classList.contains('open')) { $('#directory').classList.remove('open'); return; }
    if (state.screen === 'title' && state.titleStarted) { resetTitle(); return; }
    if (state.screen === 'story') transitionTo('title', resetTitle);
    else if (state.screen === 'mission') transitionTo('story', startStory);
    else if (state.screen === 'formation') transitionTo('mission', renderMissions);
    else if (state.screen === 'battle') transitionTo('formation', renderFormation);
    else if (state.screen === 'ultimate') finishUltimate(true);
    else if (state.screen === 'result') transitionTo('mission', renderMissions);
  }

  function jumpTo(name) {
    $('#directory').classList.remove('open');
    $('#directory-toggle').classList.remove('active');
    closeModal();
    if (name === 'title') { resetTitle(); showScreen('title', true); }
    else if (name === 'story') { startStory(); showScreen('story', true); }
    else if (name === 'mission') { renderMissions(); showScreen('mission', true); }
    else if (name === 'formation') { renderFormation(); showScreen('formation', true); }
    else if (name === 'battle') startBattle();
    else if (name === 'ultimate') { startBattle(); startUltimate(); }
    else if (name === 'result') showResults();
  }

  document.addEventListener('click', async (event) => {
    const target = event.target;
    if (state.exportMode || state.demoPlaying) return;
    const menuButton = target.closest('#title-menu button');
    if (menuButton) { activateMenu(menuButton.dataset.action); return; }
    if (target.closest('#screen-title') && !state.titleStarted && !target.closest('button')) { startTitleMenu(); return; }
    if (target.closest('#story-auto')) {
      state.storyAuto = !state.storyAuto;
      $('#story-auto').classList.toggle('active', state.storyAuto);
      if (!state.storyAuto && state.storyFull) clearStoryTimer();
      if (state.storyAuto && state.storyFull) state.storyTimer = setTimeout(nextStory, 700);
      playSound('move'); return;
    }
    if (target.closest('#story-fast')) {
      state.storyFast = !state.storyFast;
      $('#story-fast').classList.toggle('active', state.storyFast);
      if (state.storyFast) completeStoryLine();
      playSound('move'); return;
    }
    if (target.closest('#dialogue-panel') && !target.closest('.term')) { nextStory(); return; }
    if (target.closest('#chapter-card')) { finishChapter(); return; }
    const diff = target.closest('[data-difficulty]');
    if (diff) { state.difficulty = diff.dataset.difficulty; renderMissions(); playSound('move'); return; }
    const mission = target.closest('[data-mission]');
    if (mission) { state.selectedMission = mission.dataset.mission; renderMissions(); playSound('move'); return; }
    if (target.closest('#mission-depart')) { transitionTo('formation', renderFormation); return; }
    const slot = target.closest('[data-slot]');
    if (slot) {
      const index = Number(slot.dataset.slot);
      const wasSelected = state.selectedChar === state.party[index];
      selectFormationSlot(index);
      if (target.closest('.slot-role') || wasSelected) renderRosterModal(index);
      return;
    }
    const skillSlot = target.closest('[data-skill-slot]');
    if (skillSlot) {
      const index = Number(skillSlot.dataset.skillSlot);
      const c = charById(state.selectedChar);
      renderSkillModal(index, c.skills[index]); return;
    }
    const sigilSlot = target.closest('[data-sigil-slot]');
    if (sigilSlot) {
      const index = Number(sigilSlot.dataset.sigilSlot);
      const c = charById(state.selectedChar);
      renderSigilModal(index, c.sigils[index] || 'courage'); return;
    }
    if (target.closest('[data-modal-close]')) { closeModal(); renderFormation(); playSound('back'); return; }
    const roster = target.closest('[data-roster]');
    if (roster) {
      const id = roster.dataset.roster;
      $$('.roster-card').forEach(c => c.classList.toggle('selected', c.dataset.roster === id));
      const confirm = $('[data-confirm-roster]');
      if (confirm) confirm.style.opacity = '1';
      state.modal.selectedId = id;
      playSound('move'); return;
    }
    if (target.closest('[data-confirm-roster]')) { if (state.modal && state.modal.selectedId) confirmRoster(state.modal.selectedId); return; }
    const replaceSkill = target.closest('[data-replace-skill]');
    if (replaceSkill) { renderSkillModal(state.modal.slotIndex, replaceSkill.dataset.replaceSkill); return; }
    if (target.closest('[data-confirm-skill]')) { if (state.modal) confirmSkill(state.modal.selectedId); return; }
    const replaceSigil = target.closest('[data-replace-sigil]');
    if (replaceSigil) { renderSigilModal(state.modal.slotIndex, replaceSigil.dataset.replaceSigil); return; }
    if (target.closest('[data-confirm-sigil]')) { if (state.modal) confirmSigil(state.modal.selectedId); return; }
    const setting = target.closest('[data-setting]');
    if (setting) {
      if (setting.dataset.setting === 'sound') state.sound = !state.sound;
      if (setting.dataset.setting === 'motion') state.reducedMotion = !state.reducedMotion;
      setting.classList.toggle('on', setting.dataset.setting === 'sound' ? state.sound : state.reducedMotion);
      playSound('move'); return;
    }
    const battleSkill = target.closest('[data-battle-skill]');
    if (battleSkill) { useBattleSkill(Number(battleSkill.dataset.battleSkill)); return; }
    if (target.closest('#battle-ultimate')) { startUltimate(); return; }
    if (target.closest('#ultimate-skip')) { finishUltimate(true); return; }
    const chest = target.closest('[data-chest]');
    if (chest) { openChest(Number(chest.dataset.chest)); updateResultsVisual(); return; }
    if (target.closest('#result-skip')) { skipResults(); return; }
    if (target.closest('#result-retry')) { transitionTo('battle', startBattle); return; }
    if (target.closest('#result-return')) { transitionTo('mission', renderMissions); return; }
    if (target.closest('#directory-toggle')) {
      $('#directory').classList.toggle('open');
      $('#directory-toggle').classList.toggle('active');
      playSound('move'); return;
    }
    if (target.closest('[data-demo]')) { startDemo(); return; }
    const jump = target.closest('[data-jump]');
    if (jump) { jumpTo(jump.dataset.jump); return; }
  });

  document.addEventListener('dblclick', (event) => {
    if (state.exportMode || state.demoPlaying) return;
    const slot = event.target.closest('[data-slot]');
    if (slot) renderRosterModal(Number(slot.dataset.slot));
  });

  document.addEventListener('mouseover', (event) => {
    const term = event.target.closest('.term');
    if (term && !state.exportMode && !state.demoPlaying) showTermTooltip(term);
  });
  document.addEventListener('mouseout', (event) => {
    const term = event.target.closest('.term');
    if (term && !event.relatedTarget?.closest?.('.term')) $('#term-tooltip').classList.remove('show');
  });
  document.addEventListener('click', (event) => {
    const term = event.target.closest('.term');
    if (term && !state.exportMode && !state.demoPlaying) { showTermTooltip(term); event.stopPropagation(); }
  }, true);

  document.addEventListener('keydown', (event) => {
    if (state.demoPlaying) {
      if (event.key === 'Escape') stopDemo();
      return;
    }
    if (state.exportMode) return;
    const key = event.key;
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) event.preventDefault();
    if (key === 'Escape') { goBack(); return; }
    if (state.screen === 'title') {
      if (!state.titleStarted) { startTitleMenu(); return; }
      if (key === 'ArrowDown') selectMenu(state.menuIndex + 1);
      else if (key === 'ArrowUp') selectMenu(state.menuIndex - 1);
      else if (key === 'Enter' || key === ' ') activateMenu($$('#title-menu button')[state.menuIndex].dataset.action);
      return;
    }
    if (state.screen === 'story') {
      if (key === ' ' || key === 'Enter') nextStory();
      else if (key.toLowerCase() === 'a') $('#story-auto').click();
      else if (key.toLowerCase() === 'f') $('#story-fast').click();
      return;
    }
    if (state.screen === 'mission') {
      const list = D.MISSIONS[state.difficulty];
      const index = list.findIndex(m => m.id === state.selectedMission);
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        state.selectedMission = list[(index + (key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].id;
        renderMissions(); playSound('move');
      } else if (key === 'Enter') $('#mission-depart')?.click();
      return;
    }
    if (state.screen === 'formation') {
      if (/^[1-4]$/.test(key)) selectFormationSlot(Number(key) - 1);
      else if (key === 'Enter') $('#deploy-button').click();
      return;
    }
    if (state.screen === 'battle') {
      if (/^[1-4]$/.test(key)) useBattleSkill(Number(key) - 1);
      else if (key.toLowerCase() === 'q') startUltimate();
      else if (key.toLowerCase() === 'e') {
        if (state.battle.chain >= 100) triggerChainTime(); else toast('连携值尚未达到 100%');
      } else if (key === ' ') {
        const b = state.battle;
        b.combo += 1; b.chain = clamp(b.chain + 2, 0, 100); b.ults[0] = clamp(b.ults[0] + 3, 0, 100);
        spawnDamage(9800, 'normal'); damageBoss(1.5); playSound('hit'); updateBattleHud();
      }
      return;
    }
    if (state.screen === 'ultimate') { if (key === ' ' || key === 'Enter') finishUltimate(true); return; }
    if (state.screen === 'result') {
      if (key === ' ') skipResults();
      else if (key === 'Enter') $('#result-return').click();
    }
  });

  $('#deploy-button').addEventListener('click', () => transitionTo('battle', startBattle));

  function tick(now) {
    const dt = Math.min(.05, (now - state.lastFrame) / 1000);
    state.lastFrame = now;
    if (state.demoPlaying) {
      state.demoTime += dt;
      if (state.demoTime >= TOUR_DURATION) stopDemo();
      else renderTour(state.demoTime);
      requestAnimationFrame(tick);
      return;
    }
    if (!state.exportMode) {
      if (state.screen === 'battle') updateBattle(dt);
      else if (state.screen === 'ultimate') updateUltimate(dt);
      else if (state.screen === 'result') updateResults(dt);
    }
    requestAnimationFrame(tick);
  }

  /* DETERMINISTIC TOUR + VIDEO EXPORT */
  const TOUR_DURATION = 96;
  const tour = { time: 0, cache: new Map(), lastScreen: '', sound: false, fps: 60 };

  function tourEnsure(key, fn) {
    if (!tour.cache.has(key)) { tour.cache.set(key, true); fn(); }
  }

  function tourPoint(selector, fallback = { x: 960, y: 540 }) {
    const el = $(selector);
    if (!el) return fallback;
    const r = el.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - s.left) / (s.width / 1920), y: (r.top + r.height / 2 - s.top) / (s.height / 1080) };
  }

  function setTourCursor(points, local, show = true, clickTimes = []) {
    const cursor = $('#tour-cursor');
    cursor.classList.toggle('show', show);
    if (!show || !points.length) return;
    let a = points[0], b = points[points.length - 1];
    for (let i = 0; i < points.length - 1; i++) {
      if (local >= points[i].t && local <= points[i + 1].t) { a = points[i]; b = points[i + 1]; break; }
    }
    if (local <= points[0].t) { a = b = points[0]; }
    if (local >= points[points.length - 1].t) { a = b = points[points.length - 1]; }
    const p = clamp((local - a.t) / Math.max(.001, b.t - a.t));
    const x = lerp(a.x, b.x, easeOut(p));
    const y = lerp(a.y, b.y, easeOut(p));
    cursor.style.transform = `translate(${x - 4}px, ${y - 3}px)`;
    let clickAge = 99;
    clickTimes.forEach(t => { if (local >= t) clickAge = Math.min(clickAge, local - t); });
    const pulse = cursor.querySelector('i');
    if (clickAge < .32) {
      pulse.style.opacity = String(1 - clickAge / .32);
      pulse.style.transform = `scale(${.3 + clickAge / .32 * 1.5})`;
    } else {
      pulse.style.opacity = '0';
    }
  }

  function updateTourCurtain(t) {
    let opacity = 0;
    [8, 20, 31, 48, 84].forEach(b => {
      const d = Math.abs(t - b);
      if (d < .34) opacity = Math.max(opacity, 1 - d / .34);
    });
    const curtain = $('#transition-curtain');
    curtain.style.opacity = String(opacity);
    curtain.classList.toggle('show', opacity > 0);
  }

  function tourSceneAt(t) {
    if (t < 8) return 'title';
    if (t < 20) return 'story';
    if (t < 31) return 'mission';
    if (t < 48) return 'formation';
    if (t < 84) return 'battle';
    return 'result';
  }

  function renderTourTitle(local) {
    stage.classList.add('title-ready');
    const started = local >= 4.8;
    stage.classList.toggle('title-started', started);
    $('#title-menu').classList.toggle('open', started);
    const crest = $('#title-crest');
    const logo = $('#title-logo');
    const crestP = easeOut((local - .15) / 1.15);
    const logoP = easeOut((local - .35) / 1.25);
    crest.style.opacity = String(crestP);
    crest.style.transform = `translateX(-50%) scale(${lerp(.7, 1, crestP)}) rotate(${lerp(-25, 0, crestP)}deg)`;
    logo.style.opacity = String(logoP);
    logo.style.transform = `translateX(-50%) translateY(${lerp(30, 0, logoP)}px)`;
    const moveP = easeOut((local - 4.8) / .8);
    logo.style.top = `${lerp(274, 186, moveP)}px`;
    $$('#title-menu button').forEach((btn, i) => {
      const p = easeOut((local - 5.0 - i * .12) / .45);
      btn.style.opacity = String(started ? p : 0);
      btn.style.transform = `translateX(${lerp(-18, 0, p)}px)`;
      btn.classList.toggle('selected', started && i === 0);
    });
    const cont = tourPoint('#title-menu button[data-action="continue"]', { x: 960, y: 590 });
    setTourCursor([{ t: 0, x: 1480, y: 850 }, { t: 4.7, x: 1480, y: 850 }, { t: 6.0, ...cont }, { t: 8, ...cont }], local, local > 4.6, [6.25]);
  }

  function renderTourStory(local) {
    const starts = [0, 3.2, 6.0, 8.4, 10.4];
    let index = 0;
    for (let i = 0; i < starts.length; i++) if (local >= starts[i]) index = i;
    state.storyIndex = Math.min(index, D.STORY.length - 1);
    state.chapterShown = local >= 10.4;
    const line = D.STORY[state.storyIndex];
    $('#speaker-name').textContent = line.speaker;
    $('#speaker-role').textContent = line.role;
    $('#speaker-medallion span').textContent = line.initial;
    const full = storyPlainText(line);
    const p = index >= 4 ? 1 : clamp((local - starts[index] - .2) / 1.45);
    renderStoryText(line, Math.floor(full.length * p));
    const lineReveal = index >= 4 ? 1 : easeOut((local - starts[index]) / .28);
    $('#dialogue-panel').style.opacity = index >= 4 ? String(1 - easeOut((local - 10.4) / .35)) : String(lineReveal);
    $('#chapter-card').classList.toggle('show', local >= 10.4);
    const chapterReveal = easeOut((local - 10.4) / .65);
    $('#chapter-card').style.opacity = String(chapterReveal);
    $('#chapter-card').style.transform = `scale(${lerp(1.035, 1, chapterReveal)})`;
    $('#term-tooltip').classList.remove('show');
    let termPoint = null;
    if (index === 0 && local >= 1.9 && local < 3.15) {
      const term = $('.term');
      if (term) {
        showTermTooltip(term);
        termPoint = tourPoint('.term');
        const tipReveal = easeOut((local - 1.9) / .18);
        $('#term-tooltip').style.opacity = String(tipReveal);
        $('#term-tooltip').style.transform = `translateY(${lerp(8, 0, tipReveal)}px)`;
      }
    }
    if (termPoint) setTourCursor([{ t: 1.2, x: 1250, y: 900 }, { t: 1.9, ...termPoint }, { t: 3.15, ...termPoint }], local, true, [2.2]);
    else setTourCursor([], local, false);
  }

  function renderTourMission(local) {
    const difficulty = local < 1.2 ? 'hard' : 'extreme';
    const selected = local < 2.2 ? D.MISSIONS[difficulty][0].id : 'e1';
    const key = `mission-${difficulty}-${selected}`;
    tourEnsure(key, () => {
      state.difficulty = difficulty;
      state.selectedMission = selected;
      renderMissions();
    });
    const detailOut = local >= 1.9 && local < 2.2 ? 1 - (local - 1.9) / .3 : 1;
    const detailIn = local < 2.2 ? 0 : easeOut((local - 2.2) / .45);
    const detailOpacity = local < 1.9 ? 1 : local < 2.2 ? detailOut : detailIn;
    $('#mission-detail').style.opacity = String(detailOpacity);
    $('#mission-detail').style.transform = `translateY(${local < 2.2 ? 0 : lerp(12, 0, detailIn)}px)`;
    const extreme = tourPoint('[data-difficulty="extreme"]', { x: 150, y: 550 });
    const mission = tourPoint('[data-mission="e1"]', { x: 560, y: 330 });
    const depart = tourPoint('#mission-depart', { x: 1710, y: 900 });
    setTourCursor([
      { t: .5, x: 320, y: 880 }, { t: 1.1, ...extreme }, { t: 1.8, ...extreme },
      { t: 2.25, ...mission }, { t: 7.9, ...mission }, { t: 8.8, ...depart }, { t: 11, ...depart }
    ], local, local > .45, [1.2, 2.2, 8.9]);
  }

  function syncTourFormation(local) {
    const party = ['elin', 'roc', 'shia', local >= 4.2 && local < 14.6 ? 'lin' : 'baldo'];
    let changed = party.join() !== state.party.join();
    state.party = party;
    state.selectedChar = local >= 14.6 || local < 2.2 ? 'elin' : local >= 13.2 ? 'lin' : local >= 5.0 ? 'elin' : local >= 4.2 ? 'lin' : 'baldo';
    const elin = charById('elin');
    const skill = local >= 9.2 ? 'galeWing' : 'skyCross';
    const sigil = local >= 12.8 ? 'precision' : 'focus';
    if (elin.skills[1] !== skill || elin.sigils[2] !== sigil) changed = true;
    elin.skills[1] = skill;
    elin.sigils[2] = sigil;
    return changed;
  }

  function renderTourFormation(local) {
    syncTourFormation(local);
    const elin = charById('elin');
    const key = `formation-${state.party.join()}-${state.selectedChar}-${elin.skills.join()}-${elin.sigils.join()}`;
    tourEnsure(key, renderFormation);
    let modalKey = '';
    if (local >= 2.2 && local < 4.2) modalKey = `roster-${local >= 3.0 ? 'lin' : ''}`;
    else if (local >= 7.0 && local < 9.2) modalKey = `skill-${local >= 8.0 ? 'galeWing' : 'skyCross'}`;
    else if (local >= 10.5 && local < 12.8) modalKey = `sigil-${local >= 11.5 ? 'precision' : 'focus'}`;
    else if (local >= 13.2 && local < 14.6) modalKey = `roster-back-${local >= 13.7 ? 'baldo' : ''}`;
    if (modalKey) {
      tourEnsure(`modal-${modalKey}`, () => {
        if (modalKey.startsWith('roster')) renderRosterModal(3, true, modalKey.endsWith('lin') ? 'lin' : modalKey.endsWith('baldo') ? 'baldo' : null);
        else if (modalKey.startsWith('skill')) renderSkillModal(1, modalKey.endsWith('galeWing') ? 'galeWing' : 'skyCross', true);
        else renderSigilModal(2, modalKey.endsWith('precision') ? 'precision' : 'focus', true);
      });
    } else if (state.modal) {
      closeModal();
      renderFormation();
    }
    if (modalKey) {
      const modalStart = local < 4.2 ? 2.2 : local < 9.2 ? 7.0 : local < 12.8 ? 10.5 : 13.2;
      const modalReveal = easeOut((local - modalStart) / .28);
      const modal = $('.modal');
      if (modal) {
        modal.style.opacity = String(modalReveal);
        modal.style.transform = `translateY(${lerp(14, 0, modalReveal)}px) scale(${lerp(.98, 1, modalReveal)})`;
      }
      $('#modal-root').style.opacity = String(modalReveal);
    } else {
      $('#modal-root').style.opacity = '';
    }
    let points = [];
    if (local >= 1.7 && local < 4.2) {
      const slot = tourPoint('[data-slot="3"]', { x: 1618, y: 279 });
      const lin = tourPoint('[data-roster="lin"]', { x: 960, y: 590 });
      const confirm = tourPoint('[data-confirm-roster]', { x: 1220, y: 900 });
      points = [{ t: 1.7, x: 1200, y: 850 }, { t: 2.2, ...slot }, { t: 2.8, ...slot }, { t: 3.25, ...lin }, { t: 3.8, ...lin }, { t: 4.15, ...confirm }];
    } else if (local >= 4.2 && local < 7.0) {
      const slot = tourPoint('[data-slot="0"]', { x: 289, y: 279 });
      const confirm = tourPoint('[data-confirm-roster]', { x: 1220, y: 900 });
      points = [{ t: 4.2, x: confirm.x, y: confirm.y }, { t: 5.1, ...slot }, { t: 6.9, ...slot }];
    } else if (local >= 7.0 && local < 10.5) {
      const skill = tourPoint('[data-skill-slot="1"]', { x: 1060, y: 675 });
      const gale = tourPoint('[data-replace-skill="galeWing"]', { x: 760, y: 670 });
      const confirm = tourPoint('[data-confirm-skill]', { x: 1220, y: 900 });
      points = [{ t: 7.0, x: 1100, y: 800 }, { t: 7.35, ...skill }, { t: 7.8, ...skill }, { t: 8.2, ...gale }, { t: 8.8, ...gale }, { t: 9.15, ...confirm }];
    } else if (local >= 10.5 && local < 13.2) {
      const sigil = tourPoint('[data-sigil-slot="2"]', { x: 1360, y: 850 });
      const precision = tourPoint('[data-replace-sigil="precision"]', { x: 1100, y: 730 });
      const confirm = tourPoint('[data-confirm-sigil]', { x: 1220, y: 900 });
      points = [{ t: 10.5, x: 1200, y: 920 }, { t: 10.85, ...sigil }, { t: 11.25, ...sigil }, { t: 11.7, ...precision }, { t: 12.35, ...precision }, { t: 12.75, ...confirm }, { t: 13.15, ...confirm }];
    } else if (local >= 13.2 && local < 14.6) {
      const slot = tourPoint('[data-slot="3"]', { x: 1618, y: 279 });
      const baldo = tourPoint('[data-roster="baldo"]', { x: 700, y: 590 });
      const confirm = tourPoint('[data-confirm-roster]', { x: 1220, y: 900 });
      points = [{ t: 13.2, x: 1480, y: 700 }, { t: 13.45, ...slot }, { t: 13.75, ...baldo }, { t: 14.15, ...baldo }, { t: 14.55, ...confirm }];
    } else if (local >= 14.6) {
      const deploy = tourPoint('#deploy-button', { x: 1740, y: 120 });
      points = [{ t: 14.6, x: 1220, y: 900 }, { t: 15.7, ...deploy }, { t: 17, ...deploy }];
    }
    setTourCursor(points, local, points.length > 0, [2.25, 3.95, 5.1, 7.05, 8.95, 10.55, 12.65, 13.25, 14.45, 15.8]);
  }

  function tourLayers(local) {
    if (local < 6) return [100 - local / 6 * 100, 100, 100];
    if (local < 14) return [0, 100 - (local - 6) / 8 * 100, 100];
    if (local < 20) return [0, 0, 100 - (local - 14) / 6 * 70];
    if (local < 30) return [0, 0, 30];
    return [0, 0, 0];
  }

  function renderTourDamage(local) {
    const spawns = [
      [3.1, '12,840', 'normal', 830, 430], [4.2, '18,600', 'crit', 1010, 380], [5.3, '22,400', 'weak', 920, 500],
      [8.1, '16,200', 'normal', 860, 460], [9.3, '28,900', 'weak', 1040, 420], [12.1, '19,800', 'crit', 940, 520],
      [13.2, '14,600', 'normal', 820, 390], [16.1, '24,100', 'weak', 1010, 480], [17.3, '21,800', 'crit', 900, 410], [18.4, '17,200', 'normal', 980, 530]
    ];
    $('#damage-layer').innerHTML = spawns.map(([t, amount, type, x, y]) => {
      const age = local - t;
      if (age < 0 || age > 1.05) return '';
      const p = clamp(age / 1.05);
      const label = type === 'crit' ? 'CRITICAL' : type === 'weak' ? 'WEAK HIT' : '';
      return `<div class="damage-number ${type}" style="left:${x}px;top:${y}px;opacity:${p < .12 ? p / .12 : 1 - Math.max(0, p - .68) / .32};transform:translate(-50%,${10 - p * 95}px) scale(${.7 + Math.sin(Math.min(1, p * 4) * Math.PI / 2) * .35})">${amount}${label ? `<small>${label}</small>` : ''}</div>`;
    }).join('');
  }

  function setTourBattleEvent(local) {
    const el = $('#battle-event');
    let data = null;
    if (local >= .25 && local < 2.6) data = ['天渊兽现身', '焰冠龙 伊格瑞斯 · 火山霸主', '', 'BOSS ENCOUNTER', .25];
    else if (local >= 7 && local < 9.7) data = ['连携时刻', '敌军动作减慢 · 全队攻击与奥义获得强化', '', 'SYNCHRO TIME', 7];
    else if (local >= 15 && local < 17.8) data = ['首领超载', '警告：伊格瑞斯的攻击变得狂暴', 'danger', 'OVERLOAD WARNING', 15];
    else if (local >= 30 && local < 33) data = ['破防', '焰冠龙 伊格瑞斯 无法行动 · 全队输出提升', 'break', 'BREAK STATE', 30];
    else if (local >= 33 && local < 36) data = ['讨伐成功', '群岛的平衡正在恢复', 'break', 'MISSION COMPLETE', 33];
    el.classList.toggle('show', !!data);
    if (data) {
      el.className = `battle-event show ${data[2]}`;
      el.querySelector('span').textContent = data[3];
      el.querySelector('strong').textContent = data[0];
      el.querySelector('small').textContent = data[1];
      const eventReveal = easeOut((local - data[4]) / .3);
      el.style.opacity = String(eventReveal);
      el.style.transform = `translate(-50%, ${lerp(-10, 0, eventReveal)}px)`;
    } else {
      el.querySelector('span').textContent = '';
      el.querySelector('strong').textContent = '';
      el.querySelector('small').textContent = '';
      el.style.opacity = '';
      el.style.transform = '';
    }
  }

  function renderTourBattle(local) {
    const inUltimate = local >= 20 && local < 30;
    if (inUltimate) {
      if (state.screen !== 'ultimate') {
        showScreen('ultimate', true);
        state.ultimate = { t: local - 20, total: 1286400 };
        const party = state.party.map(charById);
        $('#chain-nodes').innerHTML = party.map((c, i) => `<div class="chain-node element-${c.element}"><b><span>${i + 1}</span></b><div><strong>${c.name}</strong><small>${elementInfo(c.element).name}属性 · 奥义</small></div></div>`).join('');
      }
      state.ultimate.t = local - 20;
      applyUltimateVisual(local - 20);
      const ultimateTime = local - 20;
      const stageIndex = Math.min(3, Math.floor(ultimateTime / 1.8));
      const stageTime = ultimateTime - stageIndex * 1.8;
      const reveal = easeOut(stageTime / .34);
      $('#ultimate-portrait').style.opacity = String(reveal);
      $('#ultimate-portrait').style.transform = `translateX(${lerp(-34, 0, reveal)}px) scale(${lerp(.94, 1, reveal)})`;
      $('#ultimate-copy').style.opacity = String(reveal);
      $('#ultimate-copy').style.transform = `translateX(${lerp(38, 0, reveal)}px)`;
      const damageReveal = easeOut((stageTime - .75) / .24);
      $('#ultimate-damage').style.opacity = String(damageReveal);
      $('#ultimate-damage').style.transform = `translateY(${lerp(12, 0, damageReveal)}px)`;
      const finisherReveal = easeOut((ultimateTime - 7.2) / .45);
      $('#ultimate-finisher').style.opacity = String(finisherReveal);
      $('#ultimate-finisher').style.transform = `scale(${lerp(1.04, 1, finisherReveal)})`;
      setTourCursor([], local, false);
      return;
    }
    if (state.screen !== 'battle') showScreen('battle', true);
    state.ultimate = null;
    if (!state.battle) {
      state.battle = { t: 0, layers: [100, 100, 100], mode: 0, chain: 0, chainTime: false, overload: false, broken: false, chainDone: true, overloadDone: true, ultimateStarted: true, skillCds: [0, 0, 0, 0], ults: [100, 100, 100, 100], hp: [86, 74, 81, 92], combo: 0, event: null, eventUntil: 0, nextDamage: 0, finished: false };
      buildTeamHud(); buildBossLayers(); buildSkillDock();
    }
    const b = state.battle;
    b.t = local;
    b.layers = tourLayers(local);
    b.broken = local >= 30;
    b.overload = local >= 15 && local < 30;
    b.chainTime = local >= 7 && local < 11.5;
    b.chain = local < 7 ? 68 : local < 11.5 ? 100 - (local - 7) / 4.5 * 80 : local < 15 ? 42 : local < 20 ? 76 : local < 30 ? 100 : 0;
    b.mode = local < 15 ? Math.min(100, local / 15 * 100) : local < 30 ? Math.max(18, 100 - (local - 15) * 5) : 0;
    b.ults = local < 7 ? [100, 62, 38, 20] : local < 15 ? [100, 84, 66, 48] : [100, 100, 100, 100];
    b.skillCds = local < 20 ? [0, Math.max(0, 4 - (local % 5)), 0, Math.max(0, 7 - (local % 8))] : [0, 0, 0, 0];
    b.combo = Math.floor(local * 2.4);
    updateBattleHud();
    if (local >= 30) $('#break-timer').textContent = `无法行动 · ${Math.max(0, 36 - local).toFixed(1)}s`;
    setTourBattleEvent(local);
    renderTourDamage(local);
    const ult = tourPoint('#battle-ultimate', { x: 1450, y: 950 });
    setTourCursor([{ t: 17.7, x: 1380, y: 1000 }, { t: 19.2, ...ult }, { t: 20, ...ult }], local, local >= 17.7 && local < 20, [19.35]);
  }

  function renderTourResult(local) {
    tourEnsure('result-build', showResults);
    const r = state.result;
    r.t = local;
    r.rankIndex = local < 2.3 ? Math.min(4, Math.floor(local / .46)) : 4;
    r.exp = Math.round(24800 * easeOut((local - .8) / 2.2));
    r.opened = [local >= 4.2, local >= 6.1, local >= 8.3];
    const openTimes = [4.2, 6.1, 8.3];
    $$('.chest-card').forEach((card, i) => {
      card.classList.toggle('opened', r.opened[i]);
      const age = local - openTimes[i];
      const openReveal = age < 0 ? 0 : easeOut(age / .5);
      const lid = card.querySelector('.chest-lid');
      const visual = card.querySelector('.chest-visual');
      const items = card.querySelector('.chest-items');
      if (lid) lid.style.transform = `translateY(${-24 * openReveal}px) rotate(${-12 * openReveal}deg)`;
      if (visual) visual.style.transform = `translateX(-50%) translateY(${8 * openReveal}px)`;
      if (items) {
        const itemReveal = easeOut((age - .15) / .35);
        items.style.opacity = String(itemReveal);
        items.style.transform = `translateY(${lerp(8, 0, itemReveal)}px)`;
      }
      if (i === 2) {
        card.style.boxShadow = age >= 0 && age < 1.1 ? `0 0 ${70 * (1 - age / 1.1)}px rgba(242,202,119,.55), inset 0 0 ${50 * (1 - age / 1.1)}px rgba(242,202,119,.2)` : '';
      }
    });
    const messages = ['铜宝箱：航行货币 ×32,000', '银宝箱：星辉恢复药 ×3', '金宝箱：火核晶 ×2、极难徽印 ×1'];
    const lastOpen = r.opened.lastIndexOf(true);
    $('#loot-summary').innerHTML = `<span>${lastOpen >= 0 ? messages[lastOpen] : '点击宝箱开启奖励'}</span>`;
    updateResultsVisual();
    const rankPhase = local < 2.3 ? local % .46 : 1;
    const rankReveal = local < .3 ? easeOut(local / .3) : 1;
    $('#rank-letter').style.opacity = String(rankReveal);
    $('#rank-letter').style.transform = `scale(${1 + (1 - rankPhase / .46) * .08})`;
    const bronze = tourPoint('[data-chest="0"]', { x: 1130, y: 600 });
    const silver = tourPoint('[data-chest="1"]', { x: 1370, y: 600 });
    const gold = tourPoint('[data-chest="2"]', { x: 1610, y: 600 });
    setTourCursor([{ t: 3.6, x: 1050, y: 900 }, { t: 4.15, ...bronze }, { t: 4.7, ...bronze }, { t: 5.8, ...silver }, { t: 6.4, ...silver }, { t: 7.9, ...gold }, { t: 9.2, ...gold }, { t: 12, x: 1740, y: 1000 }], local, local > 3.5, [4.2, 6.1, 8.3]);
  }

  function renderTour(t) {
    t = clamp(t, 0, TOUR_DURATION - .0001);
    if (t < tour.time - .001) tour.cache.clear();
    tour.time = t;
    const scene = tourSceneAt(t);
    if (scene !== tour.lastScreen) {
      tour.lastScreen = scene;
      closeModal();
      tour.cache.clear();
      showScreen(scene, true);
    }
    if (scene === 'title') renderTourTitle(t);
    else if (scene === 'story') renderTourStory(t - 8);
    else if (scene === 'mission') renderTourMission(t - 20);
    else if (scene === 'formation') renderTourFormation(t - 31);
    else if (scene === 'battle') renderTourBattle(t - 48);
    else renderTourResult(t - 84);
    updateTourCurtain(t);
  }

  function clearTourInlineStyles() {
    ['#dialogue-panel', '#chapter-card', '#term-tooltip', '#mission-detail', '#modal-root', '#ultimate-portrait', '#ultimate-copy', '#ultimate-damage', '#ultimate-finisher', '#battle-event', '#rank-letter'].forEach(selector => {
      const el = $(selector);
      if (!el) return;
      el.style.removeProperty('opacity');
      el.style.removeProperty('transform');
    });
    $$('.chest-card').forEach(card => {
      card.style.removeProperty('box-shadow');
      const lid = card.querySelector('.chest-lid');
      const visual = card.querySelector('.chest-visual');
      const items = card.querySelector('.chest-items');
      if (lid) lid.style.removeProperty('transform');
      if (visual) visual.style.removeProperty('transform');
      if (items) { items.style.removeProperty('opacity'); items.style.removeProperty('transform'); }
    });
  }

  function prepareTour(mode = 'export') {
    clearTourInlineStyles();
    state.exportMode = mode === 'export';
    state.demoPlaying = mode === 'demo';
    if (state.demoPlaying) state.demoTime = 0;
    tour.sound = state.sound;
    state.sound = false;
    tour.time = 0;
    tour.cache.clear();
    tour.lastScreen = '';
    closeModal();
    state.chars = D.CHARACTERS.map(c => JSON.parse(JSON.stringify(c)));
    state.party = ['elin', 'roc', 'shia', 'baldo'];
    state.selectedChar = 'elin';
    state.battle = null;
    state.ultimate = null;
    state.result = null;
    state.difficulty = 'extreme';
    state.selectedMission = 'e1';
    $('#directory').classList.remove('open');
    $('#directory-toggle').classList.remove('active');
    $('#term-tooltip').classList.remove('show');
    $('#damage-layer').innerHTML = '';
    stage.classList.toggle('export-mode', state.exportMode);
    stage.classList.toggle('demo-playing', state.demoPlaying);
    if (document.getAnimations) document.getAnimations().forEach(animation => animation.cancel());
    stage.classList.remove('title-started');
    $('#title-menu').classList.remove('open');
    showScreen('title', true);
  }

  function startDemo() {
    if (state.exportMode || state.demoPlaying || state.transitioning) return;
    prepareTour('demo');
    renderTour(0);
    toast('内置演示录像 · Esc 退出');
  }

  function stopDemo() {
    if (!state.demoPlaying) return;
    state.demoPlaying = false;
    stage.classList.remove('demo-playing');
    state.sound = tour.sound;
    clearTourInlineStyles();
    clearTimeout(toast._timer);
    $('#toast').classList.remove('show');
    state.battle = null;
    state.ultimate = null;
    state.result = null;
    closeModal();
    resetTitle();
    showScreen('title', true);
  }

  async function paintFrame() {
    await new Promise(resolve => requestAnimationFrame(() => resolve()));
  }

  window.videoExport = {
    runs: ['tour'],
    async begin(run, options = {}) {
      if (run !== 'tour') throw new Error(`Unknown export run: ${run}`);
      const fps = Number(options.fps || 60);
      if (![3, 60].includes(fps)) throw new Error('fps must be 3 or 60');
      tour.fps = fps;
      prepareTour();
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      renderTour(0);
      await paintFrame();
      return { frames: Math.round(TOUR_DURATION * fps) };
    },
    async frame(index) {
      const i = Math.max(0, Math.min(Math.round(TOUR_DURATION * tour.fps) - 1, Math.round(index)));
      renderTour(i / tour.fps);
      await paintFrame();
    },
    end() {
      clearTourInlineStyles();
      state.exportMode = false;
      state.demoPlaying = false;
      stage.classList.remove('demo-playing');
      state.sound = tour.sound;
      stage.classList.remove('export-mode');
      $('#tour-cursor').classList.remove('show');
      $('#transition-curtain').classList.remove('show');
      $('#transition-curtain').style.opacity = '';
      state.battle = null;
      state.ultimate = null;
      state.result = null;
      closeModal();
      resetTitle();
      showScreen('title', true);
    }
  };

  resetTitle();
  showScreen('title', true);
  requestAnimationFrame(tick);
})();
