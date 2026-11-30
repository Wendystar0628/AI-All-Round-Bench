// 观测者票选（votes/）：观测者的票。设计见 docs/votes.md 4.2–4.6。
//   这一页是母版的夜，一盏吊星。
//   页首    标题（展示字 900，主角字放大，一颗星芒），身后一行斜体幽灵字；一句写给观测者的说明；
//           一行演职员表式的小字：总票数 · 投票的观测者数 · 截至几点几分；一张「去投票」的入口票，进投票页（vote/）。
//   总得票  一行一位设计师，按总票数从高到低；一根按卷分段的横条，每一段是那一卷的布色（parts.mjs voteTotals）。
//   星表    一张纸面的总表：十卷为列、设计师为行，每格票数和一颗星点，每卷票最多的那格标同一颗亮金四芒星（parts.mjs voteMatrix）；窄屏换成一人一张纸卡。
//   增长    票数的增长曲线（docs/votes.md 4.4）：投票流水累加（投一票上一格、撤一票落一格），每位设计师一条阶梯线，下面一条观测者人数的累计线；
//           上方一行筛选（卷、设计师）和「曲线 / 表格」，画和筛选都在 src/client/growth.js（数据取票箱的 /history）。
//   人气    按点亮数排的作品小榜（前十件），写明点亮不计入名次（parts.mjs lightBoard）。
// 页面在构建时按发布时的快照（votes.json）画好，没有脚本时就是快照，写「截至发布时」；
// 脚本（src/client/votes.js）取到票箱的计票后换成实时的数，票箱连不上时留着快照并注明。
// 名次只来自观测者。暂停公示时这一页只写那句公示。
import { dateDots, esc, pad2 } from '../context.mjs';
import { displayText, glint, hangingStar, lightBoard, modelName, obsCard, sectionHead, voteMatrix, voteTotals, votesConfig } from '../parts.mjs';

/** 快照的时间：构建时只写日期（东八区），具体到几点几分由脚本按观测者自己的时区写 */
const snapshotDate = (iso) => {
  const t = Date.parse(iso ?? '');
  return Number.isFinite(t) ? dateDots(new Date(t + 8 * 3600e3).toISOString()) : '';
};

/** 标题：展示字 900，主角字（votes.json 的 titleHero）放大，一颗星芒停在主角字的右上角（跟着主角字走，标题改了也不用挪）。
 *  ns 是文案的前缀：这一页 votes，投票页 votes.vote */
export function voteTitle(ctx, ns = 'votes') {
  const text = ctx.t(`${ns}.title`), hero = ctx.t(`${ns}.titleHero`);
  if (ctx.lang !== 'zh') return `<span class="vt-title-en">${esc(text)}</span>`;
  return displayText(text, hero).replace(/(class="ae-dcn is-hero">[^<]*)<\/span>/, `$1<span class="vt-glint" aria-hidden="true">${glint(12)}</span></span>`);
}

/** 演职员表式的一行：总票数 · 投票的观测者数 · 截至发布时（日期）。没有快照时只等脚本来填 */
function facts(ctx) {
  const s = ctx.data.votes.snapshot;
  const total = s ? Object.values(s.tasks).reduce((sum, row) => sum + Object.values(row).reduce((a, b) => a + b, 0), 0) : 0;
  const date = s ? snapshotDate(s.updated) : '';
  const items = s && total
    ? [ctx.t('votes.facts.votes', { n: total }), ctx.t('votes.facts.voters', { n: s.voters }), date ? ctx.t('votes.facts.asOfPublishAt', { time: date }) : ctx.t('votes.facts.asOfPublish')]
    : [];
  return `<p class="vt-facts" data-vote-facts aria-label="${esc(ctx.t('votes.facts.label'))}"${items.length ? '' : ' hidden'}>${items.map((x) => `<span>${esc(x)}</span>`).join('<i aria-hidden="true">·</i>')}</p>`;
}

/** 一句状态：没有快照、或快照里一票都没有时「还没有观测者投票。」；有快照时「这里是发布时的票数。」（脚本按票箱的情况改写） */
function stateLine(ctx) {
  const s = ctx.data.votes.snapshot;
  const any = s && Object.values(s.tasks).some((row) => Object.values(row).some(Boolean));
  return `<p class="vt-state" data-vote-state>${esc(ctx.t(any ? 'votes.state.static' : 'votes.state.none'))}</p>`;
}

/**
 * 每位设计师在增长曲线里的颜色：按参测登记的顺序取，固定不变（筛选只改看哪几条，不重排颜色）。
 * 六色在夜墙（--wall #0E1118）上验过：明度落在同一档、色度够、相邻两色在色弱下也分得开、对夜墙都不低于 3:1。
 * 登记超过六位时从头再取一遍（到那时再加色）。
 */
const SERIES = ['#5A8AD6', '#D2693C', '#3FA57A', '#A07AD2', '#B38A2A', '#D06A95'];

/**
 * 票数的增长：上方一行筛选（卷：十卷合计或某一卷；设计师：勾选看哪几位，勾选框带这条线的颜色，兼作图例）和「曲线 / 表格」，
 * 下面是脚本画的图（src/client/growth.js）。图要连上票箱才画得出来（数据取 /history），所以整块带 data-vote-ui，没有脚本时不出现。
 * 只列有能投作品的设计师；某一卷里没有作品的设计师，脚本把她的勾选框压暗。
 */
function growth(ctx) {
  const t = (k, vars) => ctx.t(`votes.growth.${k}`, vars);
  const models = ctx.data.models.map((m, i) => ({ m, color: SERIES[i % SERIES.length] }))
    .filter(({ m }) => m.works.some((w) => w.votable));
  if (!models.length) return '';
  const tasks = ctx.data.categories.flatMap((c) => c.tasks).filter((e) => e.votable.length);
  const meta = {
    ids: models.map(({ m }) => m.id),
    colors: Object.fromEntries(models.map(({ m, color }) => [m.id, color])),
    tasks: Object.fromEntries(tasks.map((e) => [e.key, e.votable.map((w) => w.model.id)])),
  };
  const options = [`<option value="">${esc(t('volAll'))}</option>`, ...tasks.map((e) => `<option value="${esc(e.key)}">${pad2(e.category.no)} ${esc(ctx.shortOf(e.category))} · ${esc(ctx.nameOf(e))}</option>`)].join('');
  const chips = models.map(({ m, color }) => `<label class="vg-chip" style="--c:${color}"><input type="checkbox" value="${esc(m.id)}" checked data-growth-who><i class="key" aria-hidden="true"></i>${modelName(ctx, m)}</label>`).join('');
  return `<section class="vt-sec vg" aria-labelledby="vt-growth-title" data-vote-growth data-vote-ui hidden data-growth='${esc(JSON.stringify(meta))}'>
        ${sectionHead(ctx, { id: 'vt-growth-title', title: t('title'), en: t('en'), line: t('line') })}
        <div class="vg-bar" role="group" aria-label="${esc(t('filters'))}">
          <label class="vg-field vg-vol"><span class="k">${esc(t('vol'))}</span><select data-growth-vol>${options}</select></label>
          <fieldset class="vg-field vg-who"><legend class="k">${esc(t('who'))}</legend>${chips}<button type="button" class="vg-all" data-growth-all>${esc(t('all'))}</button></fieldset>
          <div class="vg-field vg-views" role="group" aria-label="${esc(t('view'))}"><button type="button" data-growth-view="chart" aria-pressed="true">${esc(t('chart'))}</button><button type="button" data-growth-view="table" aria-pressed="false">${esc(t('table'))}</button></div>
        </div>
        <p class="vg-since" data-growth-since hidden></p>
        <p class="vg-note" data-growth-note>${esc(t('loading'))}</p>
        <div class="vg-plot" data-growth-plot hidden><div class="vg-tip ae-sheet" data-growth-tip hidden></div></div>
        <div class="vg-table" data-growth-table hidden></div>
      </section>`;
}

/** 去投票：一张开卷票那样的入口票，进投票页（vote/）；票根是母版的暖深灰 */
function goVote(ctx) {
  const g = (k) => ctx.t(`votes.goVote.${k}`);
  return obsCard(ctx, { href: ctx.href('vote/'), title: g('title'), sub: g('sub'), stub: g('stub'), stubEn: ctx.lang === 'zh' ? g('stubEn') : '', cls: 'vt-go' });
}

export function render(ctx) {
  const t = ctx.t;
  const head = `<header class="vt-head">
      <p class="vt-voice" aria-hidden="true">${esc(t('votes.voice'))}</p>
      <h1 class="vt-title" id="vt-title" aria-label="${esc(t('votes.title'))}">${voteTitle(ctx)}</h1>
      <i class="vt-hair ae-hair3" aria-hidden="true"></i>
      ${ctx.data.notice ? '' : `<p class="vt-lead">${esc(t('votes.lead'))}</p>${facts(ctx)}${stateLine(ctx)}${goVote(ctx)}`}
    </header>`;
  const body = ctx.data.notice
    ? `<p class="vt-notice">${esc(ctx.L(ctx.data.notice))}</p>`
    : `<section class="vt-sec" aria-labelledby="vt-totals-title">
        ${sectionHead(ctx, { id: 'vt-totals-title', title: t('votes.totals.title'), en: t('votes.totals.en'), line: t('votes.totals.line') })}
        ${voteTotals(ctx)}
      </section>
      <section class="vt-sec" aria-labelledby="vt-matrix-title">
        ${sectionHead(ctx, { id: 'vt-matrix-title', title: t('votes.matrix.title'), en: t('votes.matrix.en'), line: t('votes.matrix.line') })}
        ${voteMatrix(ctx)}
      </section>
      ${growth(ctx)}
      <section class="vt-sec vt-pop" aria-labelledby="vt-pop-title">
        ${sectionHead(ctx, { id: 'vt-pop-title', title: t('votes.light.boardTitle'), en: t('votes.light.boardEn'), line: t('votes.light.boardLine') })}
        ${lightBoard(ctx)}
      </section>
      ${votesConfig(ctx)}`;
  return {
    title: t('votes.title'),
    description: t('votes.description'),
    body: `<article class="vt" aria-labelledby="vt-title">
      <i class="vt-pool" aria-hidden="true"></i>
      <div class="vt-lamp" aria-hidden="true">${hangingStar({ size: 22, drop: 420, glow: true })}</div>
      ${head}
      ${body}
    </article>`,
    styles: ['/src/styles/pages/votes.css'],
    script: '/src/client/growth.js',
  };
}
