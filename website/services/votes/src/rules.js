// 投票规则，写在存储接口之上，Tablestore 和内存两种实现共用（votes.md 第二节、第 9.1 节、第 10.3 节）。
// - 每卷最多三票，投给三件不同的作品；可以撤回，撤回后能改投。
// - 只收名单里的作品；不在名单里的旧票留在库里、不计入显示，也不占这一卷的三个孔位：
//   这一卷再投新票时，旧票才从这张观测者票上清掉。
// - 先按版本号条件写 ballots，成功后再给 tallies 原子加一；中间失败由每日对账从 ballots 重算。
import { VoteError } from './errors.js';
import { newEntryId } from './ledger.js';

export const VOTES_PER_TASK = 3;
export const LIGHT = '~light:';    // tallies 里记「点亮数」的行：型号列写成 ~light:<型号id>
export const VOTERS = '~voters';   // tallies 里记「投票的观测者数」的那一行（型号 id 不会以 ~ 开头）
const MAX_ATTEMPTS = 8;
const LEDGER_ATTEMPTS = 3;            // 写流水账失败时的尝试次数
const LEDGER_RECHECK_MS = 10_000;     // 流水还没开始记时，隔多久再看一次起点标记

export function createRules({ store, votable, topic, now, log = console, ledgerRetryMs = 100 }) {
  const prefix = `${topic}:`;
  const key = task => prefix + task;
  const iso = () => new Date(now()).toISOString();
  const allowed = (list, task, model) => !!list?.tasks.get(task)?.has(model);
  const live = (list, task, models) => models.filter(m => allowed(list, task, m));

  async function taskResult(list, task, models) {
    const tally = Object.fromEntries([...list.tasks.get(task)].map(m => [m, 0]));
    let voters = 0;
    for (const r of await store.listTallies(key(task))) {
      if (r.task !== key(task)) continue;
      if (r.model === VOTERS) voters = Math.max(0, r.count);
      else if (Object.hasOwn(tally, r.model)) tally[r.model] = Math.max(0, r.count);
    }
    return { task, votes: live(list, task, models), tally, voters, updated: iso() };
  }

  async function lightResult(list, voter, task, model, lit) {
    const lights = voter
      ? (await store.listLights(voter)).filter(l => l.task === key(task) && allowed(list, task, l.model)).map(l => l.model).sort()
      : [];
    const row = (await store.listTallies(key(task))).find(r => r.task === key(task) && r.model === LIGHT + model);
    return { task, model, lit, count: Math.max(0, row?.count ?? 0), lights };
  }

  // 这位观测者在这一卷从没有票变成有票（或反过来）：本卷观测者数加减一；
  // 别的卷也都没票时，专题的观测者数跟着加减一。并发下可能差一，由对账修正。
  async function voterMoved(voter, task, delta) {
    await store.addTally(key(task), VOTERS, delta);
    const others = (await store.listBallots(voter))
      .filter(b => b.task.startsWith(prefix) && b.task !== key(task) && b.models.length);
    if (!others.length) await store.addTally(topic, VOTERS, delta);
  }

  // 流水账：选票和计票写成功之后记；起点标记不在时不记；失败重试，再失败只打日志，不影响投票结果。
  // 标记在了就一直在（只增不删），缓存下来；还不在的，隔 10 秒再看。
  let ledgerStartedAt = null, ledgerCheckedAt = -Infinity;
  async function ledgerStart() {
    if (ledgerStartedAt !== null) return ledgerStartedAt;
    const t = now();
    if (t >= ledgerCheckedAt && t - ledgerCheckedAt < LEDGER_RECHECK_MS) return null;
    const mark = await store.getLedgerStart();
    ledgerCheckedAt = t;
    if (mark) ledgerStartedAt = mark.at;
    return ledgerStartedAt;
  }
  async function record(task, t, items) {
    try {
      if (await ledgerStart() === null) return;
      for (const { model, delta } of items) {
        const entry = { task: key(task), id: newEntryId(t), t, model, delta };   // 重试用同一个主键：写成了又报错时不会记两笔
        for (let attempt = 1; ; attempt++) {
          try { await store.appendLedger(entry); break; }
          catch (err) {
            if (attempt >= LEDGER_ATTEMPTS) { log.error?.(JSON.stringify({ at: 'ledger', task, model, delta, error: String(err?.message ?? err) })); break; }
            await new Promise(r => setTimeout(r, ledgerRetryMs * attempt));
          }
        }
      }
    } catch (err) {
      log.error?.(JSON.stringify({ at: 'ledger', task, error: String(err?.message ?? err) }));
    }
  }

  return {
    allowed,

    async tally() {
      const list = await votable.get();
      const body = { updated: iso(), voters: 0, taskVoters: {}, tasks: {}, lights: {} };
      if (!list) return body;
      for (const [task, models] of list.tasks) {
        body.tasks[task] = Object.fromEntries([...models].map(m => [m, 0]));
        body.lights[task] = Object.fromEntries([...models].map(m => [m, 0]));
        body.taskVoters[task] = 0;
      }
      for (const r of await store.listTallies(topic)) {
        const n = Math.max(0, r.count);
        if (r.task === topic) { if (r.model === VOTERS) body.voters = n; continue; }
        const task = r.task.slice(prefix.length);
        if (!Object.hasOwn(body.tasks, task)) continue;
        if (r.model.startsWith(LIGHT)) {
          const m = r.model.slice(LIGHT.length);
          if (Object.hasOwn(body.lights[task], m)) body.lights[task][m] = n;
        }
        else if (r.model === VOTERS) body.taskVoters[task] = n;
        else if (Object.hasOwn(body.tasks[task], r.model)) body.tasks[task][r.model] = n;
      }
      return body;
    },

    // 公开只读的增长曲线：每件作品按投票流水给 [投出时间, 增减]（投 +1、撤 -1，改投是旧的 -1、新的 +1），按时间升序；
    // since 是流水开始记的时间（补记完成、写入起点标记的那一刻），补记还没做时是 null，tasks 里都是空数组。
    // voters 是每位计入观测者第一次来的时间，升序，不带观测者 id：口径和 tally.voters 一致（本专题至少有一张非空选票的
    // 观测者，不看名单）；issued 缺失时用这位观测者选票里最早的投出时间，两样都没有的不列。
    async history() {
      const list = await votable.get();
      const body = { updated: iso(), since: null, voters: [], tasks: {} };
      if (list) for (const [task, models] of list.tasks) body.tasks[task] = Object.fromEntries([...models].map(m => [m, []]));
      const mark = await store.getLedgerStart();
      if (mark) {
        body.since = mark.at;
        const rows = [];
        for (const e of await store.scanLedger()) {
          if (!e.task.startsWith(prefix) || !Number.isFinite(e.t)) continue;
          const task = e.task.slice(prefix.length);
          if (Object.hasOwn(body.tasks, task) && allowed(list, task, e.model)) rows.push(e);
        }
        rows.sort((x, y) => x.t - y.t || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
        for (const e of rows) body.tasks[e.task.slice(prefix.length)][e.model].push([e.t, e.delta]);
      }
      const byVoter = new Map();   // voter → 计入的选票里最早的投出时间
      const [ballots, voters] = await Promise.all([store.scanBallots(), store.scanVoters()]);
      for (const b of ballots) {
        if (!b.task.startsWith(prefix) || !b.models.length) continue;
        let first = byVoter.get(b.voter) ?? Infinity;
        for (const m of b.models) {
          const t = b.times?.[m];
          if (Number.isFinite(t)) first = Math.min(first, t);
        }
        byVoter.set(b.voter, first);
      }
      const issued = new Map(voters.map(v => [v.voter, v.issued]));
      for (const [voter, first] of byVoter) {
        const t = Number.isFinite(issued.get(voter)) ? issued.get(voter) : first;
        if (Number.isFinite(t)) body.voters.push(t);
      }
      body.voters.sort((x, y) => x - y);
      return body;
    },

    async me(voter) {
      const list = await votable.get();
      const votes = {}, lights = {};
      if (!voter || !list) return { votes, lights };
      for (const b of await store.listBallots(voter)) {
        if (!b.task.startsWith(prefix)) continue;
        const task = b.task.slice(prefix.length);
        const models = live(list, task, b.models);
        if (models.length) votes[task] = models;
      }
      for (const l of await store.listLights(voter)) {
        if (!l.task.startsWith(prefix)) continue;
        const task = l.task.slice(prefix.length);
        if (allowed(list, task, l.model)) (lights[task] ??= []).push(l.model);
      }
      return { votes, lights };
    },

    // 点亮：只表达喜欢，不占投票名额，不限数量；每位观测者每件作品一行（有行就是亮着），
    // 先写明细、成功后再给点亮计数加减；中间失败由每日对账从明细重算。重复点亮、取消没亮过的都不改计数。
    async light(voter, task, model) {
      const list = await votable.get();
      if (!allowed(list, task, model)) throw new VoteError('not_votable');
      if (await store.setLight(voter, key(task), model)) await store.addTally(key(task), LIGHT + model, 1);
      return lightResult(list, voter, task, model, true);
    },

    async unlight(voter, task, model) {
      const list = await votable.get();
      if (!allowed(list, task, model)) throw new VoteError('not_votable');
      if (voter && await store.clearLight(voter, key(task), model)) await store.addTally(key(task), LIGHT + model, -1);
      return lightResult(list, voter, task, model, false);
    },

    async vote(voter, task, model) {
      const list = await votable.get();
      if (!allowed(list, task, model)) throw new VoteError('not_votable');
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const ballot = await store.getBallot(voter, key(task));
        const current = ballot?.models ?? [];
        const kept = live(list, task, current);
        if (kept.includes(model)) throw new VoteError('already_voted', { votes: kept });
        if (kept.length >= VOTES_PER_TASK) throw new VoteError('limit_reached', { votes: kept });
        const models = [...kept, model];
        const times = Object.fromEntries(kept.map(m => [m, ballot.times?.[m] ?? null]));
        const t = now();
        times[model] = t;
        if (!await store.putBallot(voter, key(task), { models, times }, ballot?.version ?? 0)) continue;   // 别的请求先写了：重读再判
        const dropped = current.filter(m => !kept.includes(m));
        await Promise.all([store.addTally(key(task), model, 1), ...dropped.map(m => store.addTally(key(task), m, -1))]);
        if (!current.length) await voterMoved(voter, task, 1);
        await record(task, t, [{ model, delta: 1 }, ...dropped.map(m => ({ model: m, delta: -1 }))]);
        return taskResult(list, task, models);
      }
      throw new Error('ballot write kept conflicting');
    },

    async retract(voter, task, model) {
      const list = await votable.get();
      if (!allowed(list, task, model)) throw new VoteError('not_votable');
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const ballot = voter ? await store.getBallot(voter, key(task)) : null;
        const current = ballot?.models ?? [];
        if (!current.includes(model)) return taskResult(list, task, current);   // 本来就没投：照实返回
        const models = current.filter(m => m !== model);
        const times = Object.fromEntries(models.map(m => [m, ballot.times?.[m] ?? null]));
        if (!await store.putBallot(voter, key(task), { models, times }, ballot.version)) continue;
        await store.addTally(key(task), model, -1);
        if (!models.length) await voterMoved(voter, task, -1);
        await record(task, now(), [{ model, delta: -1 }]);
        return taskResult(list, task, models);
      }
      throw new Error('ballot write kept conflicting');
    },
  };
}
