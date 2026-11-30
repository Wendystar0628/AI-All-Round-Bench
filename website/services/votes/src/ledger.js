// 投票流水账：每次投票成功记一笔 +1、每次撤回成功记一笔 -1，只增不删（表 ledger）。
// 流水里没有观测者 id、ipHash 或它们的哈希，主键是 (<专题>:<卷>, <毫秒>-<随机>)。
// 流水从「起点补记」完成那一刻开始记：补记把现有每张选票里的每件作品按投出时间补一笔 +1，
// 最后条件写入一行标记（getLedgerStart / putLedgerStart）；标记写入前，实时的投票和撤回不记流水。
import { randomBytes } from 'node:crypto';

/** 按时间排序的唯一串：13 位毫秒 + 随机 */
export const newEntryId = t => `${String(Math.max(0, Math.trunc(t))).padStart(13, '0')}-${randomBytes(4).toString('hex')}`;

/**
 * 补记条目：每张非空选票里的每件作品一笔 +1，时间是 ballots.times 里这件的投出时间；没有时间的算 noTime，不补。
 * 主键 b-<毫秒>-<型号>-<序号> 由内容决定、不含观测者，重复执行是覆盖不是追加。
 */
export function backfillEntries(ballots) {
  const entries = [];
  const seq = new Map();
  let noTime = 0;
  const sorted = [...ballots].sort((a, b) => (a.task < b.task ? -1 : a.task > b.task ? 1 : a.voter < b.voter ? -1 : a.voter > b.voter ? 1 : 0));
  for (const b of sorted) {
    for (const model of b.models ?? []) {
      const t = b.times?.[model];
      if (!Number.isFinite(t)) { noTime++; continue; }
      const k = `${b.task}\u0000${t}\u0000${model}`;
      const n = seq.get(k) ?? 0;
      seq.set(k, n + 1);
      entries.push({ task: b.task, id: `b-${t}-${model}-${n}`, t, model, delta: 1 });
    }
  }
  return { entries, noTime };
}

/** 补记（只做一次）：标记已在就直接返回「已做过」；否则写全部补记条目，最后条件写标记 */
export async function ledgerBackfill(store, { now = Date.now, log = console } = {}) {
  const started = Date.now();
  const mark = await store.getLedgerStart();
  if (mark) return { already: true, since: mark.at };
  const { entries, noTime } = backfillEntries(await store.scanBallots());
  for (let i = 0; i < entries.length; i += 20) {
    await Promise.all(entries.slice(i, i + 20).map(e => store.appendLedger(e)));
  }
  const at = now();
  if (!await store.putLedgerStart(at)) return { already: true, since: (await store.getLedgerStart())?.at ?? null };
  log.info?.(JSON.stringify({ at: 'ledger-backfill', entries: entries.length, noTime }));
  return { already: false, entries: entries.length, noTime, since: at, ms: Date.now() - started };
}
