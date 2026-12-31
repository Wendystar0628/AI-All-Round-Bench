// 三份数据合成一个对象，页面和部件都从这里取数，不直接读 JSON。字段见 docs/data.md。
//
//   data.order                   按总分排好的型号 id
//   data.models                  按总分排好的型号对象
//   data.model(id)               { id, name, short, logo, effort, vendor, agent, tested, video? }
//   data.tasks                   十题，按题序。{ key, slug, area, title, line, minutes, items?, links }
//   data.task(题目键或路径名)
//   data.score(id)               { total, rank, tasks, cost }
//   data.result(id, 题目键)       { score, rank, result, items?, state?, minutes, tokens, api_cny, estimated }
//   data.cost(id)                { hours, tokens, cny, api_cny, weekly_pct, plan, estimated }，没有数据的字段不存在
//   data.ranking(题目键)          这一题按得分排好的型号 id，同分按总分先后
//   data.best(题目键)             { score, ids }，本题最高分和拿到它的型号
//   data.updated                 成绩更新日期
//   data.costSource              额度数据 { name, name_en, url, fetched, usd_cny }
//   data.explain                 逐题详解视频 { url, title }，只在 page.js 里有

export function derive({ models, tasks, scores, explain }) {
  const byModel = new Map(models.map((m) => [m.id, m]));
  const byTask = new Map(tasks.flatMap((x) => [[x.key, x], [x.slug, x]]));
  const order = (scores.order ?? []).filter((id) => byModel.has(id));
  const result = (id, key) => scores.scores[id]?.tasks?.[key] ?? {};
  const rankings = new Map();
  const ranking = (key) => {
    if (!rankings.has(key)) rankings.set(key, [...order].sort((a, b) => (result(a, key).rank ?? 1e9) - (result(b, key).rank ?? 1e9)));
    return rankings.get(key);
  };
  return {
    updated: scores.updated ?? '',
    costSource: scores.cost_source ?? null,
    explain: explain ?? null,
    order,
    models: order.map((id) => byModel.get(id)),
    model: (id) => byModel.get(id),
    tasks,
    task: (key) => byTask.get(key),
    score: (id) => scores.scores[id] ?? {},
    result,
    cost: (id) => scores.scores[id]?.cost ?? {},
    ranking,
    best(key) {
      const ids = ranking(key).filter((id) => result(id, key).rank === 1);
      return ids.length ? { score: result(ids[0], key).score, ids } : null;
    },
  };
}
