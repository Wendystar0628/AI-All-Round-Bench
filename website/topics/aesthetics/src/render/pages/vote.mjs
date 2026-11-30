// 投票（vote/）：十卷的票在这一页投完。设计见 docs/votes.md 4.1。线上地址 /aesthetics/vote/ 会贴进视频里，路径不改。
//   这一页是母版的夜，一盏吊星（页首和观测者票选页同一套，样式借 votes.css 的 vt-）。
//   页首    标题（展示字 900，主角字放大，一颗星芒）、一句怎么投、去观测者票选页的链接；
//           十卷的孔位：每卷三个，投了几票打穿几个，点了跳到那一卷；一句「已投几票，还能投几票」。
//   每一卷  卷的小标、迷你锁定的题名（进题目页）；左边是这一卷能投的作品，一件一张能点选的小图版，
//           右边是这一卷的观测票：票面写明点选的是哪位设计师的哪件作品和「去看作品」（进题目页选中这一件），按票根投给它
//           （parts.mjs ballot、pick）。进页面时每一卷都没有选中。每张图版下面一颗点亮星（和投票分开）。
//           这一卷还没有能投的作品时只写一句，盖一枚云遮印。
//   页尾    一张入口票，进观测者票选页。
// 投票、撤回、孔位都靠脚本（src/client/votes.js）；没有脚本时观测票不出现，页首写一句投票要用到脚本。暂停公示时只写那句公示。
import { esc, pad2 } from '../context.mjs';
import { ballot, cloudStamp, hangingStar, lightButton, miniLockup, obsCard, pick, volumeLabel, votesConfig } from '../parts.mjs';
import { voteTitle } from './votes.mjs';

/** 页首十卷的孔位：每卷能投几票就几个孔（最多三个），投了几票打穿几个（脚本填） */
function progress(ctx) {
  const t = ctx.t;
  const items = ctx.data.pages.map((e) => {
    const cat = e.category, cap = Math.min(3, e.votable.length);
    const holes = Array.from({ length: cap }, () => '<i></i>').join('');
    return `<li><a class="${cap ? '' : 'is-none'}" href="#vo-${esc(e.key)}" data-progress="${esc(e.key)}" data-cap="${cap}" data-no="${pad2(cat.no)}" data-name="${esc(ctx.shortOf(cat))}" style="--lit:${cat.skin.lit}">
        <span class="no" aria-hidden="true">${pad2(cat.no)}</span>
        <span class="sh" aria-hidden="true">${esc(ctx.shortOf(cat))}</span>
        <span class="holes" aria-hidden="true">${holes}</span>
        <span class="sr-only" data-progress-sr>${esc(`${pad2(cat.no)} ${ctx.shortOf(cat)}`)}</span>
      </a></li>`;
  }).join('');
  return `<nav class="vo-progress" data-vote-progress data-vote-ui hidden aria-label="${esc(t('votes.vote.progress'))}">
      <p class="vo-count" data-progress-count></p>
      <ol>${items}</ol>
    </nav>`;
}

/** 一卷：小标和题名，一排能点选的图版，这一卷的观测票。进页面时每一卷都没有选中（不替观测者挑） */
function volume(ctx, e) {
  const t = ctx.t, cat = e.category, id = `vo-${e.key}`;
  const href = ctx.href(e.path);
  const head = `<header class="vo-vol-head">
        ${volumeLabel(ctx, cat)}
        <h2 class="vo-vol-title" id="${id}-t"><a href="${esc(href)}">${miniLockup(ctx, e, { form: 'mini' })}</a></h2>
        <a class="ae-more vo-vol-more" href="${esc(href)}">${esc(t('votes.vote.volume'))}</a>
      </header>`;
  const body = e.votable.length
    ? `<div class="vo-vol-body">
        <div class="vo-picks" role="group" aria-label="${esc(t('votes.vote.picks', { name: ctx.nameOf(e) }))}">${e.votable.map((w) => `<div class="vo-pickcell">${pick(ctx, w)}${lightButton(ctx, w, { cls: 'vo-light' })}</div>`).join('')}</div>
        ${ballot(ctx, e, { cls: 'vo-ballot', view: true })}
      </div>`
    : `<p class="vo-none">${cloudStamp(ctx, { cls: 'vo-none-stamp' })}<span>${esc(t('votes.vote.none'))}</span></p>`;
  return `<section class="vo-vol" id="${id}" aria-labelledby="${id}-t" style="--lit:${cat.skin.lit}">${head}${body}</section>`;
}

export function render(ctx) {
  const t = ctx.t;
  const head = `<header class="vt-head vo-head">
      <p class="vt-voice" aria-hidden="true">${esc(t('votes.vote.voice'))}</p>
      <h1 class="vt-title" id="vo-title" aria-label="${esc(t('votes.vote.title'))}">${voteTitle(ctx, 'votes.vote')}</h1>
      <i class="vt-hair ae-hair3" aria-hidden="true"></i>
      ${ctx.data.notice ? '' : `<p class="vt-lead">${esc(t('votes.vote.lead'))}</p>
      <p class="ae-likehint" data-vote-ui hidden>${esc(t('votes.light.hint'))}</p>
      <p class="vo-links"><a class="ae-more" href="${esc(ctx.href('votes/'))}">${esc(t('votes.vote.results'))}</a></p>
      <p class="vo-nojs">${esc(t('votes.vote.nojs'))}</p>
      <p class="vo-closed" data-vote-box hidden>${esc(t('votes.vote.closed'))}</p>
      ${progress(ctx)}`}
    </header>`;
  const body = ctx.data.notice
    ? `<p class="vt-notice">${esc(ctx.L(ctx.data.notice))}</p>`
    : `<div class="vo-vols">${ctx.data.pages.map((e) => volume(ctx, e)).join('')}</div>
      <div class="vo-foot">${obsCard(ctx, {
        href: ctx.href('votes/'), title: t('votes.vote.footTitle'), sub: t('votes.vote.footSub'),
        stub: t('votes.vote.footStub'), stubEn: ctx.lang === 'zh' ? t('votes.vote.footStubEn') : '',
      })}</div>
      ${votesConfig(ctx)}`;
  return {
    title: t('votes.vote.title'),
    description: t('votes.vote.description'),
    body: `<article class="vt vo" aria-labelledby="vo-title">
      <i class="vt-pool" aria-hidden="true"></i>
      <div class="vt-lamp" aria-hidden="true">${hangingStar({ size: 22, drop: 420, glow: true })}</div>
      ${head}
      ${body}
    </article>`,
    styles: ['/src/styles/pages/votes.css', '/src/styles/pages/vote.css'],
    script: '/src/client/votes.js',
  };
}
