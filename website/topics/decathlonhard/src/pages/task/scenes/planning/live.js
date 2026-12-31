import { mountStage } from '../../../../stage/index.js';
import { t } from '../../../../core/index.js';
import { LEVEL, createGame } from './game.js';

const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };

export default (root) => {
  const $ = (q) => root.querySelector(q);
  const game = createGame(LEVEL), box = $('.stage');
  let past = [], st = { ...game.start }, queue = [];
  const stage = mountStage(box, () => import('./model.js'), { game, first: st }, { always: true });

  // 推不出来的箱子：停在死格里的；都不在死格里，就是先归位的箱子挡住了路
  const stuck = (s) => {
    if (game.left(s) >= 0) return [];
    const corner = s.boxes.flatMap((b, i) => (game.dead.has(b) ? [i] : []));
    return corner.length ? corner : s.boxes.flatMap((b, i) => (game.goal.has(b) && !game.won(s) ? [i] : []));
  };
  function paint(glide = true) {
    const bad = stuck(st), all = [...past, st], pushes = all.filter((x) => x.pushed != null);
    const state = game.won(st) ? 'won' : !bad.length ? (past.length ? 'fine' : 'start') : st.boxes.some((b) => game.dead.has(b)) ? 'corner' : 'order';
    $('[data-state]').textContent = t(`task.planning.${state}`);
    root.dataset.state = state;
    $('[data-home]').textContent = st.boxes.filter((b) => game.goal.has(b)).length;
    $('[data-push]').textContent = pushes.length;
    $('[data-steps]').innerHTML = pushes.map((x) => `<li${game.left(x) < 0 ? ' class="is-bad"' : ''}></li>`).join('');
    $('[data-undo]').disabled = $('[data-reset]').disabled = !past.length;
    $('[data-back]').hidden = !bad.length;
    stage.on((m) => m.show(st, bad, glide));
  }
  function go(dir) {
    const n = game.step(st, dir);
    if (!n) return false;
    past.push(st);
    st = n;
    paint();
    return true;
  }
  const back = (list) => {
    queue = [];
    past = list;
    st = past.pop() ?? game.start;
    paint();
  };
  // 点地面走过去，点旁边的箱子推一下；一格一格地走
  stage.on((m) => {
    const { s } = stage;
    s.tap = (e) => {
      const ray = new s.THREE.Raycaster(), r = s.canvas.getBoundingClientRect();
      ray.setFromCamera(new s.THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), s.camera);
      const to = m.cell(ray.intersectObjects(m.pickables, true)[0]);
      if (to < 0) return;
      const side = game.next[st.player].indexOf(to);
      queue = st.boxes.includes(to) && side >= 0 ? [Object.values(KEYS)[side]] : game.path(st, to) ?? [];
    };
    s.each(() => {
      if (queue.length && !m.busy) go(queue.shift());
    });
  });

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.dir) (queue = []), go(b.dataset.dir);
    if ('undo' in b.dataset) back(past.slice());
    if ('reset' in b.dataset) (past = [game.start]), back(past);
    if ('back' in b.dataset) {
      const all = [...past];
      while (all.length > 1 && game.left(all.at(-1)) < 0) all.pop();
      back(all);
    }
  });
  addEventListener('keydown', (e) => {
    const dir = KEYS[e.key];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey || !root.contains(document.activeElement)) return;
    e.preventDefault();
    queue = [];
    go(dir);
    const key = $(`[data-dir="${dir}"]`);
    key.classList.add('is-pressed');
    setTimeout(() => key.classList.remove('is-pressed'), 120);
  });
  box.addEventListener('pointerdown', () => box.focus({ preventScroll: true }));
};
