// 对账：从 ballots 重算 tallies（每天一次，由定时触发器经 /invoke 调用）。
// 先读 tallies 再扫 ballots，每一行按「读到的旧值」条件写：对账途中有人投票、计数变了，
// 那一行就跳过，留给下一次对账，不会把新加的一票盖掉。
// 清票：维护用，删掉一卷（或一卷里某一件作品）的票，再对账。
import { LIGHT, VOTERS } from './rules.js';
import { newEntryId } from './ledger.js';

const k2 = (a, b) => `${a}\u0000${b}`;

/** 从全部选票和点亮明细算出该有的计数：Map<卷或专题\0型号、~voters 或 ~light:型号, 数>（内存票箱载入种子时也用它） */
export function wantedTallies(ballots, lights = []) {
  const want = new Map();
  const bump = (task, model) => want.set(k2(task, model), (want.get(k2(task, model)) ?? 0) + 1);
  const topicVoters = new Map();
  for (const b of ballots) {
    if (!b.models.length) continue;
    for (const m of b.models) bump(b.task, m);
    bump(b.task, VOTERS);
    const topic = b.task.split(':')[0];
    if (!topicVoters.has(topic)) topicVoters.set(topic, new Set());
    topicVoters.get(topic).add(b.voter);
  }
  for (const [topic, set] of topicVoters) want.set(k2(topic, VOTERS), set.size);
  for (const l of lights) bump(l.task, LIGHT + l.model);   // 每件作品的点亮数 = 明细行数
  return want;
}

export async function reconcile(store, { now = Date.now } = {}) {
  const ledgerStarted = !!await store.getLedgerStart();   // 起点标记之前（还没补记）不核对流水
  const before = await store.listTallies();
  const ballots = await store.scanBallots();
  const lights = await store.scanLights();
  const want = wantedTallies(ballots, lights);

  let fixed = 0, skipped = 0;
  const seen = new Set();
  for (const r of before) {
    const id = k2(r.task, r.model);
    seen.add(id);
    const n = want.get(id) ?? 0;
    if (n === r.count && n !== 0) continue;
    (await store.setTally(r.task, r.model, n, r.count)) ? fixed++ : skipped++;
  }
  for (const [id, n] of want) {
    if (seen.has(id)) continue;
    const [task, model] = id.split('\u0000');
    (await store.setTally(task, model, n, null)) ? fixed++ : skipped++;
  }
  const ledgerFixed = ledgerStarted ? await fixLedger(store, want, now()) : 0;
  return { ballots: ballots.length, lights: lights.length, rows: want.size, fixed, skipped, ledgerFixed };
}

// 流水按卷按作品求和应当等于计票：对不上的补一笔修正流水（增减 = 差值，fix 标记），让曲线终点和计票一致。
// 对账途中有人投票造成的出入，由下一次对账再修正。
async function fixLedger(store, want, t) {
  const sums = new Map();
  for (const e of await store.scanLedger()) sums.set(k2(e.task, e.model), (sums.get(k2(e.task, e.model)) ?? 0) + e.delta);
  let fixed = 0;
  for (const id of new Set([...want.keys(), ...sums.keys()])) {
    const [task, model] = id.split('\u0000');
    if (model === VOTERS || model.startsWith(LIGHT)) continue;
    const diff = (want.get(id) ?? 0) - (sums.get(id) ?? 0);
    if (!diff) continue;
    await store.appendLedger({ task, id: newEntryId(t), t, model, delta: diff, fix: true });
    fixed++;
  }
  return fixed;
}

export async function purge(store, { topic, task, model = null, limits = false }) {
  const taskKey = `${topic}:${task}`;
  const rows = (await store.scanBallots()).filter(b => b.task === taskKey);
  let votesRemoved = 0;
  const touched = new Set();
  for (const row of rows) {
    let cur = row;
    for (let attempt = 0; cur && attempt < 8; attempt++) {
      const models = model ? cur.models.filter(m => m !== model) : [];
      if (model && models.length === cur.models.length) break;
      const ok = models.length
        ? await store.putBallot(cur.voter, taskKey, { models, times: Object.fromEntries(models.map(m => [m, cur.times?.[m] ?? null])) }, cur.version)
        : await store.deleteBallot(cur.voter, taskKey, cur.version);
      if (ok) { votesRemoved += cur.models.length - models.length; touched.add(cur.voter); break; }
      cur = await store.getBallot(row.voter, taskKey);
      if (cur) cur.voter = row.voter;
    }
  }
  // 只为这一卷来过的观测者，连 voters 里那一行一起删
  let votersRemoved = 0;
  for (const voter of touched) {
    if ((await store.listBallots(voter)).length) continue;
    await store.deleteVoter(voter);
    votersRemoved++;
  }
  const limitsCleared = limits ? await store.clearLimits() : 0;
  return { votesRemoved, votersRemoved, limitsCleared, reconcile: await reconcile(store) };
}
