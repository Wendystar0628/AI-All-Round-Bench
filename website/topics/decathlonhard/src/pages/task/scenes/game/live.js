// 围棋的操作：播放、拖到某一手、点空的交叉点从那里往下推演
import { lang, t as say } from '../../../../core/index.js';
import { mountStage } from '../../../../stage/index.js';
import { play } from '../draw.js';
import { influence } from './influence.js';
import { END, RECORD, boards } from './rules.js';
import { read } from './tree.js';

const START = 40, READY = 34, PACE = 0.42; // 静态图是第 34 手，载入后接着下到第 40 手

export default function live(root) {
  const $ = (q) => root.querySelector(q), bar = $('[data-bar]'), range = $('input'), button = bar.querySelector('button'), count = $('[data-count]'), plies = $('[data-plies]'), tell = $('[data-seen]');
  let n = START, on = false, wait = 0, later = 0;
  const box = $('.stage');
  const fmt = new Intl.NumberFormat(lang === 'en' ? 'en' : 'zh-CN');

  // 往后 k 手一共有多少种下法，按空着的交叉点连乘
  const onGrow = (k, nodes) => {
    const free = 361 - boards[n].filter(Boolean).length;
    let all = 1n;
    for (let i = 0; i < Math.max(1, k); i++) all *= BigInt(free - i);
    plies.textContent = say('task.game.plies', { n: Math.max(1, k) });
    count.textContent = fmt.format(all);
    tell.innerHTML = say('task.game.seen', { n: `<b>${nodes}</b>` });
    tell.style.visibility = k && nodes ? '' : 'hidden';
  };
  const stage = mountStage(box, () => import('./model.js'), { onGrow, first: [boards[READY], RECORD[READY - 1]] }, { always: true, margin: 200 });
  onGrow(4, read(boards[n], n).nodes.length);

  const words = () => {
    $('[data-now]').textContent = n >= END ? say('task.game.over', { n }) : say('task.game.now', { n, side: say(`task.game.turn.${n % 2 ? 'w' : 'b'}`) });
    range.value = n;
    range.setAttribute('aria-valuetext', $('[data-now]').textContent);
    bar.style.setProperty('--at', n / END);
    bar.classList.toggle('is-on', on);
    button.setAttribute('aria-label', say(`task.game.${on ? 'pause' : 'play'}`));
  };
  function to(next, quiet) {
    n = Math.max(0, Math.min(END, next));
    words();
    stage.on((m) => (m.show(boards[n], RECORD[n - 1]), m.tree(null)));
    clearTimeout(later);
    if (!quiet && n < END) later = setTimeout(() => stage.on((m) => m.tree(read(boards[n], n))), 260);
    else onGrow(1, 0);
  }
  const run = play(root, () => {});
  const paint = influence($('.gm-land'));
  let half = 0;
  play(root, (t, dt) => {
    if (half++ % 2 === 0) paint(t);
    if (!on || (wait += dt) < PACE) return;
    wait = 0;
    if (n + 1 >= END) on = false;
    to(n + 1, on);
  });
  const go = (v) => ((on = v), (wait = PACE), run.calm && ((on = false), to(n + 1)), v || to(n), words());
  button.addEventListener('click', () => (n >= END && !on && (n = 0), go(!on)));
  range.addEventListener('input', () => ((on = false), to(Number(range.value))));
  $('[data-back]').addEventListener('click', () => ((on = false), to(n - 1)));
  $('[data-next]').addEventListener('click', () => ((on = false), to(n + 1)));

  stage.on((m) => {
    m.show(boards[n], RECORD[n - 1], RECORD, READY);
    later = setTimeout(() => m.tree(read(boards[n], n)), run.calm ? 0 : 1300);
    m.onTap((p) => {
      if (p == null) return;
      on = false;
      words();
      clearTimeout(later);
      m.tree(read(boards[n], n, p));
    });
    box.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && !e.buttons && box.classList.toggle('can-grab', m.ghost(e, n % 2 ? 'w' : 'b') != null));
    box.addEventListener('pointerleave', () => m.ghost(null));
  });
  words();
}
