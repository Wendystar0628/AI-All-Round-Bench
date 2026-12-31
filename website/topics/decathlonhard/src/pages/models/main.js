// 型号页的交互。换型号不离开本页：网址跟着变，柱高和数字从旧值走到新值，读到哪里还在哪里
import { altHref, enter, fmtScore, fmtTotal, getParam, isTyping, lang, links, modelLabel, node, route, setParams, t, vendorIcon, words } from '../../core/index.js';
import { boot } from '../../shell/boot.js';
import { dur, tween } from '../../motion.js';
import { attachTip, getCompare, hideTip, onCompare, paintCompare, planText, sortBy } from '../../ui/index.js';
import { listOrder, wireSide } from './side.js';
import { FIGURES, SORTS, actions, cells, colLabel, detailBody, figure, identity, isEstimated, place, quota, tileTip } from './view.js';

boot(({ data, root, id }) => {
  if (!data.model(id)) return;
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => [...root.querySelectorAll(s)];
  const list = $('.mp-cols');
  const colOf = new Map($$('.mp-col').map((el) => [el.dataset.task, el]));
  const detailOf = new Map($$('[data-detail]').map((el) => [el.dataset.detail, el]));

  /* ---------- 十题排序 ---------- */

  let order = SORTS[getParam('sort')] ? getParam('sort') : 'order';
  function arrange() {
    const keys = data.tasks.map((x) => x.key);
    const next = SORTS[order] ? sortBy(keys, (k) => SORTS[order](data.result(id, k)), 'desc') : keys;
    list.append(...next.map((k) => colOf.get(k)));
    for (const b of $$('[data-order]')) b.setAttribute('aria-pressed', String(b.dataset.order === order));
    point();
  }

  /* ---------- 分题详情：宽屏在图的下面，手机上接在这一题后面 ---------- */

  const phone = matchMedia('(max-width: 720px)');
  let open = null;
  function point() {
    const el = open && colOf.get(open);
    if (el && !phone.matches) $('.mp-details').style.setProperty('--at', `${list.offsetLeft + el.offsetLeft + el.offsetWidth / 2}px`);
  }
  function pick(key) {
    open = key;
    for (const [k, el] of detailOf) {
      const on = k === key;
      const home = phone.matches ? colOf.get(k) : $('.mp-details');
      if (el.parentElement !== home) home.append(el);
      el.hidden = !on;
      colOf.get(k).classList.toggle('is-open', on);
      colOf.get(k).querySelector('.mp-hit').setAttribute('aria-expanded', String(on));
    }
    point();
  }
  const first = data.tasks.find((x) => x.slug === getParam('task'))?.key;
  pick(first ?? (phone.matches ? null : data.tasks[0].key));
  phone.addEventListener('change', () => pick(open ?? (phone.matches ? null : data.tasks[0].key)));
  addEventListener('resize', point);

  root.addEventListener('click', (e) => {
    const hit = e.target.closest('.mp-hit');
    if (hit) {
      const key = hit.closest('.mp-col').dataset.task;
      pick(phone.matches && open === key ? null : key);
      setParams({ task: open && data.task(open).slug });
    }
    const by = e.target.closest('[data-order]');
    if (by) {
      order = by.dataset.order;
      setParams({ sort: order === 'order' ? null : order });
      arrange();
    }
  });
  if (order !== 'order') arrange();

  attachTip(root, '.mp-tile', (el) => tileTip(data, id, data.task(el.dataset.tile)));

  /* ---------- 对比、下载 ---------- */

  function paintLink(ids = getCompare()) {
    const a = $('[data-compare-link]');
    if (!a) return;
    a.hidden = !ids.length;
    a.href = links.leaderboard({ view: 'compare', cmp: ids });
    a.textContent = t('models.compare', { n: ids.length });
  }
  paintLink();
  onCompare(paintLink);

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-save]');
    if (!b || b.disabled) return;
    const say = b.dataset.save === 'image' ? b : $('[popovertarget]');
    $('#mp-dl')?.hidePopover?.();
    const old = say.textContent;
    b.disabled = true;
    try {
      const save = await import('./save.js');
      await save[b.dataset.save]({ data, id, root });
      say.textContent = t('models.saved');
    } catch (err) {
      console.error(err);
      say.textContent = t('models.failed');
    }
    b.disabled = false;
    setTimeout(() => (say.textContent = old), 1600);
  });
  // 菜单开在按钮下面
  root.addEventListener('toggle', (e) => {
    if (e.target.id !== 'mp-dl' || e.newState !== 'open') return;
    const r = $('[popovertarget]').getBoundingClientRect();
    e.target.style.left = `${Math.max(8, Math.min(innerWidth - e.target.offsetWidth - 8, r.left))}px`;
    e.target.style.top = `${r.bottom + 8}px`;
  }, true);
  addEventListener('scroll', () => $('#mp-dl')?.matches(':popover-open') && $('#mp-dl').hidePopover(), { passive: true });

  /* ---------- 换型号 ---------- */

  const side = wireSide($('.mp-side'), data, (next) => go(next));
  const fade = (el) => el.animate?.([{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], { duration: dur('page'), easing: 'cubic-bezier(.22,.7,.2,1)' });
  const redraw = (selector, content) => {
    const el = node(content);
    $(selector).replaceWith(el);
    fade(el);
  };

  function show(next) {
    const prev = id;
    if (next === prev || !data.model(next)) return;
    id = next;
    hideTip();
    enter({ ...route, id, path: `${lang === 'en' ? 'en/' : ''}models/${id}/` }, { zh: words('zh'), en: words('en') });
    document.title = document.title.replace(modelLabel(data.model(prev)), modelLabel(data.model(id)));
    for (const a of document.querySelectorAll('a[data-lang]')) a.href = altHref(a.dataset.lang);
    side.update(id);

    redraw('.mp-id', identity(data, id));
    redraw('.mp-actions', actions(data, id));
    paintCompare(root);
    paintLink();

    // 总分台
    const [was, now] = [data.score(prev), data.score(id)];
    const coin = $('.mp-coin');
    coin.innerHTML = String(vendorIcon(data.model(id)));
    coin.animate?.([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: dur('move'), easing: 'cubic-bezier(.22,.7,.2,1)' });
    $('[data-rank]').innerHTML = String(place(data, now.rank));
    tween(was.total, now.total, (v) => {
      $('[data-figure="total"]').textContent = fmtTotal(v);
    });

    // 四个数
    const [from, cost] = [data.cost(prev), data.cost(id)];
    for (const [key, [get, fmt]] of Object.entries(FIGURES)) {
      const [a, b] = [get(from), get(cost)];
      const el = $(`.mp-figure[data-figure="${key}"]`);
      const put = (v) => (el.innerHTML = String(figure(fmt(v, cost), v)));
      a != null && b != null ? tween(a, b, put) : put(b);
    }
    $('[data-plan]').textContent = cost.cny != null ? planText(cost.plan) : '';

    // 十根柱子、详情、开销拼图
    for (const task of data.tasks) {
      const [a, r] = [data.result(prev, task.key), data.result(id, task.key)];
      const el = colOf.get(task.key);
      el.style.setProperty('--v', r.score);
      el.querySelector('.mp-state').textContent = r.state ? t(`common.state.${r.state}`) : '';
      el.querySelector('.mp-hit').setAttribute('aria-label', colLabel(task, r));
      const num = el.querySelector('[data-num]');
      tween(a.score, r.score, (v) => (num.textContent = fmtScore(v)));
      for (const [k, f] of Object.entries(cells)) el.querySelector(`[data-cell="${k}"] dd`).innerHTML = String(f(data, task, r));
      el.querySelector('.mp-dial-used').setAttribute('stroke-dasharray', `${Math.min(r.minutes ?? 0, 180)} 180`);
      detailOf.get(task.key).querySelector('.mp-d-body').innerHTML = String(detailBody(data, id, task));

      const tile = $(`[data-tile="${task.key}"]`);
      tile.style.setProperty('--v', r.api_cny ?? 0);
      const put = (v) => (tile.querySelector('[data-num]').textContent = FIGURES.api_cny[1](v, r));
      a.api_cny != null && r.api_cny != null ? tween(a.api_cny, r.api_cny, put) : put(r.api_cny);
    }
    let all = 0;
    for (const row of $$('.mp-mosaic > div')) {
      const sum = [...row.children].reduce((n, el) => n + (data.result(id, el.dataset.tile).api_cny ?? 0), 0);
      row.style.setProperty('--v', sum);
      all += sum;
    }
    $('.mp-mosaic').toggleAttribute('data-empty', !all);
    $('[data-quota]').innerHTML = String(quota(cost));
    $('[data-estimated]').hidden = !isEstimated(data, id);
    if (order !== 'order') arrange();
  }

  const go = (next) => {
    if (next === id) return;
    history.pushState(null, '', links.model(next) + location.search);
    show(next);
  };
  const idOf = (path) => decodeURIComponent(path.match(/\/models\/([^/]+)\//)?.[1] ?? data.order[0]);
  addEventListener('popstate', () => show(idOf(location.pathname)));

  const ids = listOrder(data);
  addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by || isTyping() || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || document.querySelector('dialog[open]')) return;
    const next = ids[ids.indexOf(id) + by];
    if (next) go(next);
  });
});
