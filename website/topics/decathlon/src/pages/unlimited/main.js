// 不限时榜 /unlimited/ (docs/unlimited.md): the unlimited-time line on its own page. Head (what it is and the models
// it has) → the two rules → the boards of the leaderboard locked to this line (src/pages/leaderboard/
// mount.js: ranking with the main-line total in violet and the gain in lime, the five views and compare, the
// frontier of score against time, the matrix) with the 用时 board (time.js) right under the ranking.
import './style.css';
import { boot } from '../../shell/index.js';
import { h, t, loadUnlimited, unlimitedView } from '../../core/index.js';
import { mountLeaderboard, mountNoData } from '../leaderboard/mount.js';
import { createTimeBoard } from './time.js';

boot(
  async ({ data }) => {
    const main = document.querySelector('main');
    const lede = main.querySelector('[data-slot="lede"]');
    const rules = main.querySelector('[data-slot="rules"]');
    const unl = data ? await loadUnlimited() : null;
    const view = data && unlimitedView(data, unl);
    if (!view) {
      lede.replaceChildren();
      rules.hidden = true;
      mountNoData(t(data ? 'unlimited.empty' : 'leaderboard.empty.noData'));
      return;
    }
    lede.textContent = t('unlimited.lede');
    // the rules: continued from the timed answers, the same grading guide
    rules.append(
      h(
        'ol.un-rules-list',
        ['go', 'grade'].map((k, i) =>
          h(
            'li.un-rule',
            h('span.un-rule-no.num', { 'aria-hidden': 'true' }, String(i + 1).padStart(2, '0')),
            h('span.un-rule-k.st-eyebrow', t(`unlimited.rules.${k}.k`)),
            h('b.un-rule-t', t(`unlimited.rules.${k}.t`)),
            h('p.un-rule-d', t(`unlimited.rules.${k}.d`)),
          ),
        ),
      ),
    );
    const time = createTimeBoard({ data: view });
    mountLeaderboard({ data, unl, locked: true, afterBoard: [time.el] });
  },
  { ns: ['leaderboard'] },
);
