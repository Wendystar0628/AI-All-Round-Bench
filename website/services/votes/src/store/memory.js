// 内存里的票箱：本地开发和测试用，进程退出票就没了。
// 和 Tablestore 那一份实现同一个存储接口（见 README「存储接口」）。每个操作先让出一次事件循环，
// 这样并发的请求会真的交错，「先读再按版本号写」的规则在这里也要经得起并发。
import { wantedTallies } from '../reconcile.js';
import { backfillEntries } from '../ledger.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const k2 = (a, b) => `${a}\u0000${b}`;
const k3 = (a, b, c) => `${a}\u0000${b}\u0000${c}`;
const copy = row => row && { ...row, models: [...row.models], times: { ...row.times } };

/**
 * @param {object} [o]
 * @param {{ballots?: Array<{voter, task, models, times}>, voters?: Array<{voter, issued}>}} [o.seed]
 *   本地开发的种子：载入选票和观测者，计票（含各卷和专题的 ~voters 行）按对账同样的算法算好，
 *   并自动做一次流水起点补记。task 是库里的写法 <专题>:<卷key>
 * @param {Array<{voter, task, model}>} [o.seed.lights]  点亮明细（没有就全 0），task 同样是 <专题>:<卷key>
 * @param {boolean} [o.ledger]  流水账一开始就算已开始（默认 true：空票箱没有要补的，载入种子时补记种子里的票）；
 *   给 false 则像线上补记之前，流水不记，要等 ledgerBackfill(store) 补记完才开始
 * @param {() => number} [o.now]  记补记标记的时间（毫秒）
 */
export function createMemoryStore({ seed, ledger: ledgerOn = true, now = Date.now } = {}) {
  const ballots = new Map();   // voter\0task → {voter, task, models, times, version}
  const tallies = new Map();   // task\0model → {task, model, count}
  const voters = new Map();    // voter → {issued, ipHash}
  const limits = new Map();    // key\0window → count
  const lights = new Map();    // voter\0task\0model → {voter, task, model}（有行就是亮着）
  const ledger = new Map();    // task\0id → {task, id, t, model, delta, fix?}
  let ledgerStart = null;      // 起点标记 {at}

  for (const b of seed?.ballots ?? []) {
    ballots.set(k2(b.voter, b.task), { voter: b.voter, task: b.task, models: [...b.models], times: { ...b.times }, version: 1 });
  }
  for (const v of seed?.voters ?? []) voters.set(v.voter, { issued: v.issued });
  for (const l of seed?.lights ?? []) lights.set(k3(l.voter, l.task, l.model), { voter: l.voter, task: l.task, model: l.model });
  for (const [id, count] of wantedTallies([...ballots.values()], [...lights.values()])) {
    const [task, model] = id.split('\u0000');
    tallies.set(id, { task, model, count });
  }
  if (ledgerOn) {
    for (const e of backfillEntries([...ballots.values()]).entries) ledger.set(k2(e.task, e.id), e);
    ledgerStart = { at: now() };
  }

  return {
    kind: 'memory',

    async getBallot(voter, task) {
      await tick();
      return copy(ballots.get(k2(voter, task))) ?? null;
    },
    async putBallot(voter, task, { models, times }, expectedVersion) {
      await tick();
      const id = k2(voter, task);
      const cur = ballots.get(id);
      if ((cur?.version ?? 0) !== expectedVersion) return false;
      ballots.set(id, { voter, task, models: [...models], times: { ...times }, version: expectedVersion + 1 });
      return true;
    },
    async deleteBallot(voter, task, expectedVersion) {
      await tick();
      const id = k2(voter, task);
      if (ballots.get(id)?.version !== expectedVersion) return false;
      ballots.delete(id);
      return true;
    },
    async listBallots(voter) {
      await tick();
      return [...ballots.values()].filter(b => b.voter === voter).map(copy);
    },
    async scanBallots() {
      await tick();
      return [...ballots.values()].map(copy);
    },

    async addTally(task, model, delta) {
      await tick();
      const id = k2(task, model);
      tallies.set(id, { task, model, count: (tallies.get(id)?.count ?? 0) + delta });
    },
    async listTallies(prefix) {
      await tick();
      return [...tallies.values()]
        .filter(r => prefix === undefined || r.task === prefix || r.task.startsWith(`${prefix}:`))
        .map(r => ({ ...r }));
    },
    async setTally(task, model, count, expected) {
      await tick();
      const id = k2(task, model);
      if ((tallies.get(id)?.count ?? null) !== expected) return false;
      if (count === 0) tallies.delete(id);
      else tallies.set(id, { task, model, count });
      return true;
    },

    async setLight(voter, task, model) {
      await tick();
      const id = k3(voter, task, model);
      if (lights.has(id)) return false;
      lights.set(id, { voter, task, model });
      return true;
    },
    async clearLight(voter, task, model) {
      await tick();
      return lights.delete(k3(voter, task, model));
    },
    async listLights(voter) {
      await tick();
      return [...lights.values()].filter(l => l.voter === voter).map(l => ({ ...l })).sort((a, b) => (a.task + a.model < b.task + b.model ? -1 : 1));
    },
    async scanLights() {
      await tick();
      return [...lights.values()].map(l => ({ ...l }));
    },

    async appendLedger(entry) {
      await tick();
      ledger.set(k2(entry.task, entry.id), { ...entry });
    },
    async scanLedger() {
      await tick();
      return [...ledger.values()].map(e => ({ ...e }));
    },
    async getLedgerStart() {
      await tick();
      return ledgerStart && { ...ledgerStart };
    },
    async putLedgerStart(at) {
      await tick();
      if (ledgerStart) return false;
      ledgerStart = { at };
      return true;
    },

    async createVoter(id, info) {
      await tick();
      voters.set(id, { ...info });
    },
    async scanVoters() {
      await tick();
      return [...voters].map(([voter, info]) => ({ voter, ...info }));
    },
    async deleteVoter(id) {
      await tick();
      voters.delete(id);
    },

    async hit(key, window) {
      await tick();
      const id = k2(key, window);
      const n = (limits.get(id) ?? 0) + 1;
      limits.set(id, n);
      return n;
    },
    async clearLimits() {
      await tick();
      const n = limits.size;
      limits.clear();
      return n;
    },

    /** 只给测试看的内部状态 */
    _dump: () => ({ ballots, tallies, voters, limits, ledger, lights }),
  };
}
