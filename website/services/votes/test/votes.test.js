// 函数的单元测试：真的起一个 HTTP 服务，用内存票箱（votes.md 第十一节）。  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createHandler } from '../src/handler.js';
import { createMemoryStore } from '../src/store/memory.js';
import { reconcile, purge } from '../src/reconcile.js';
import { ledgerBackfill, backfillEntries } from '../src/ledger.js';
import { createSigner, leadingZeroBits } from '../src/signing.js';

const VOTABLE = { updated: '2026-11-27T00:00:00Z', tasks: { 'vol-a': ['m1', 'm2', 'm3', 'm4'], 'vol-b': ['m1', 'm2'] } };
const FETCH_BLOCKED = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
const NO_LIMITS = { ipPerMinute: 0, voterPerMinute: 0, newIdsPerIp: 0 };

async function start({ limits = {}, votable = VOTABLE, store = createMemoryStore(), ...rest } = {}) {
  let t = Date.UTC(2026, 10, 27, 12, 0, 30);
  let list = votable;
  const handle = createHandler({
    store,
    votable: () => (typeof list === 'function' ? list() : list),
    secret: 'test-secret',
    limits: { ...NO_LIMITS, ...limits },
    now: () => t,
    clientIp: req => req.headers['x-test-ip'] ?? '10.0.0.1',
    log: { error() {}, info() {} },
    ...rest,
  });
  const server = http.createServer(handle);
  // fetch 会拒绝浏览器封的端口（6000、10080 等）：系统随机分到这些端口时重分一个
  do await new Promise(r => server.listen(0, '127.0.0.1', r));
  while (FETCH_BLOCKED.has(server.address().port) && await new Promise(r => server.close(r)) === undefined);
  const base = `http://127.0.0.1:${server.address().port}/api/votes/v1/aesthetics`;
  return {
    store, base,
    close: () => new Promise(r => server.close(r)),
    advance: ms => { t += ms; },
    setVotable: v => { list = v; },
    browser: (ip, cookie = '') => browser(base, ip, cookie),
  };
}

// 一个只记 Cookie 的小浏览器
function browser(base, ip, cookie) {
  async function req(method, path, body, headers = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(cookie && { cookie }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(ip && { 'x-test-ip': ip }),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { status: res.status, headers: res.headers, body: await res.json(), setCookie };
  }
  return {
    req,
    vote: (task, model, extra = {}) => req('POST', '/vote', { task, model, ...extra }),
    retract: (task, model) => req('DELETE', '/vote', { task, model }),
    me: () => req('GET', '/me'),
    tally: () => req('GET', '/tally'),
    get cookie() { return cookie; },
  };
}

test('计票：名单里的作品都列出，没票写 0；缓存 30 秒', async () => {
  const s = await start();
  const r = await s.browser().tally();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=30');
  assert.deepEqual(r.body.tasks, { 'vol-a': { m1: 0, m2: 0, m3: 0, m4: 0 }, 'vol-b': { m1: 0, m2: 0 } });
  assert.equal(r.body.voters, 0);
  assert.ok(!Number.isNaN(Date.parse(r.body.updated)));
  await s.close();
});

test('第一次投票发签名 Cookie；我的票和计票跟着变', async () => {
  const s = await start();
  const b = s.browser();
  assert.deepEqual((await b.me()).body, { votes: {}, lights: {} });
  const r = await b.vote('vol-a', 'm1');
  assert.equal(r.status, 200);
  assert.match(r.setCookie, /^octa_voter=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}; Max-Age=63072000; Path=\/api\/votes\/; HttpOnly; Secure; SameSite=Lax$/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(r.body.votes, ['m1']);
  assert.deepEqual(r.body.tally, { m1: 1, m2: 0, m3: 0, m4: 0 });
  assert.equal(r.body.voters, 1);
  const me = await b.me();
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.deepEqual(me.body, { votes: { 'vol-a': ['m1'] }, lights: {} });
  const t = (await b.tally()).body;
  assert.equal(t.tasks['vol-a'].m1, 1);
  assert.equal(t.voters, 1);
  assert.deepEqual(t.taskVoters, { 'vol-a': 1, 'vol-b': 0 });
  await s.close();
});

test('每卷三票的上限；十卷各自独立', async () => {
  const s = await start();
  const b = s.browser();
  assert.equal((await b.vote('vol-a', 'm1')).status, 200);
  assert.equal((await b.vote('vol-a', 'm2')).status, 200);
  assert.equal((await b.vote('vol-a', 'm3')).status, 200);
  const fourth = await b.vote('vol-a', 'm4');
  assert.equal(fourth.status, 409);
  assert.equal(fourth.body.error, 'limit_reached');
  assert.ok(fourth.body.message.zh.includes('三票') && fourth.body.message.en);
  assert.deepEqual(fourth.body.votes, ['m1', 'm2', 'm3']);
  assert.equal((await b.vote('vol-b', 'm1')).status, 200);   // 另一卷照常
  assert.deepEqual((await b.tally()).body.tasks['vol-a'], { m1: 1, m2: 1, m3: 1, m4: 0 });
  assert.deepEqual((await b.me()).body.votes['vol-a'], ['m1', 'm2', 'm3']);
  await s.close();
});

test('同一件作品不能投两次（三票没满也一样）', async () => {
  const s = await start();
  const b = s.browser();
  await b.vote('vol-a', 'm1');
  const again = await b.vote('vol-a', 'm1');
  assert.equal(again.status, 409);
  assert.equal(again.body.error, 'already_voted');
  await b.vote('vol-a', 'm2');
  await b.vote('vol-a', 'm3');
  const full = await b.vote('vol-a', 'm3');   // 满了再投已投过的：先说已经投过
  assert.equal(full.body.error, 'already_voted');
  assert.equal((await b.tally()).body.tasks['vol-a'].m1, 1);
  assert.equal((await b.tally()).body.tasks['vol-a'].m3, 1);
  await s.close();
});

test('撤回后能改投；撤回没投过的作品照实返回', async () => {
  const s = await start();
  const b = s.browser();
  await b.vote('vol-a', 'm1');
  await b.vote('vol-a', 'm2');
  await b.vote('vol-a', 'm3');
  const r = await b.retract('vol-a', 'm1');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.votes, ['m2', 'm3']);
  assert.equal(r.body.tally.m1, 0);
  const re = await b.vote('vol-a', 'm4');
  assert.equal(re.status, 200);
  assert.deepEqual(re.body.votes, ['m2', 'm3', 'm4']);
  assert.deepEqual(re.body.tally, { m1: 0, m2: 1, m3: 1, m4: 1 });
  assert.equal((await b.vote('vol-a', 'm1')).body.error, 'limit_reached');   // 又满了
  await b.retract('vol-a', 'm4');
  const noop = await b.retract('vol-a', 'm4');
  assert.equal(noop.status, 200);
  assert.deepEqual(noop.body.votes, ['m2', 'm3']);
  // 一卷的票全撤回，本卷和专题的观测者数都减一
  await b.retract('vol-a', 'm2');
  const last = await b.retract('vol-a', 'm3');
  assert.equal(last.body.voters, 0);
  assert.equal((await b.tally()).body.voters, 0);
  await s.close();
});

test('名单外的作品不收；名单读不到时计票为空、一律不收', async () => {
  const s = await start();
  const b = s.browser();
  for (const [task, model] of [['vol-a', 'm9'], ['vol-z', 'm1'], ['vol-b', 'm3']]) {
    const r = await b.vote(task, model);
    assert.equal(r.status, 404);
    assert.equal(r.body.error, 'not_votable');
  }
  assert.equal((await b.retract('vol-a', 'm9')).body.error, 'not_votable');
  await b.vote('vol-a', 'm1');
  s.setVotable(() => { throw new Error('missing'); });
  const t = await b.tally();
  assert.equal(t.status, 200);
  assert.deepEqual(t.body.tasks, {});
  assert.equal((await b.vote('vol-a', 'm2')).body.error, 'not_votable');
  assert.deepEqual((await b.me()).body, { votes: {}, lights: {} });
  s.setVotable(null);
  assert.deepEqual((await b.tally()).body.tasks, {});
  await s.close();
});

test('撤下的作品：旧票不计入显示，也不占孔位；再投时从票上清掉', async () => {
  const s = await start();
  const b = s.browser();
  await b.vote('vol-a', 'm1');
  await b.vote('vol-a', 'm2');
  await b.vote('vol-a', 'm3');
  s.setVotable({ tasks: { 'vol-a': ['m2', 'm3', 'm4'] } });
  assert.deepEqual((await b.me()).body.votes, { 'vol-a': ['m2', 'm3'] });
  assert.equal('m1' in (await b.tally()).body.tasks['vol-a'], false);
  const r = await b.vote('vol-a', 'm4');   // 名单里只占两个孔位，还能投一票
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.votes, ['m2', 'm3', 'm4']);
  s.setVotable(VOTABLE);   // 重新上架：m1 的那一票已经清掉了
  assert.deepEqual((await b.me()).body.votes, { 'vol-a': ['m2', 'm3', 'm4'] });
  assert.equal((await b.tally()).body.tasks['vol-a'].m1, 0);
  await s.close();
});

test('并发投第四票时只成功三票', async () => {
  const s = await start();
  const b = s.browser();
  await b.vote('vol-b', 'm1');   // 先领到观测者 ID
  for (let round = 0; round < 5; round++) {
    const results = await Promise.all(['m1', 'm2', 'm3', 'm4'].map(m => b.vote('vol-a', m)));
    assert.equal(results.filter(r => r.status === 200).length, 3);
    assert.equal(results.filter(r => r.status === 409 && r.body.error === 'limit_reached').length, 1);
    assert.equal((await b.me()).body.votes['vol-a'].length, 3);
    const tally = (await b.tally()).body.tasks['vol-a'];
    assert.equal(Object.values(tally).reduce((a, n) => a + n, 0), 3);
    for (const m of (await b.me()).body.votes['vol-a']) await b.retract('vol-a', m);
  }
  // 两个标签页同时投同一件：只记一票
  const same = await Promise.all([b.vote('vol-a', 'm1'), b.vote('vol-a', 'm1'), b.vote('vol-a', 'm1')]);
  assert.equal(same.filter(r => r.status === 200).length, 1);
  assert.equal((await b.tally()).body.tasks['vol-a'].m1, 1);
  await s.close();
});

test('限频：按观测者 ID 和按 IP 每分钟的次数，带 Retry-After', async () => {
  const s = await start({ limits: { voterPerMinute: 3, ipPerMinute: 5 } });
  const b = s.browser('10.0.0.2');
  assert.equal((await b.vote('vol-a', 'm1')).status, 200);   // 领 ID 这一次不算观测者 ID 的次数
  assert.equal((await b.retract('vol-a', 'm1')).status, 200);
  assert.equal((await b.vote('vol-a', 'm1')).status, 200);
  assert.equal((await b.retract('vol-a', 'm1')).status, 200);
  const r = await b.vote('vol-a', 'm1');
  assert.equal(r.status, 429);
  assert.equal(r.body.error, 'rate_limited');
  assert.equal(r.body.message.zh, '投得太快了，稍等一下再试。');
  assert.equal(r.headers.get('retry-after'), '30');
  s.advance(30_000);
  assert.equal((await b.vote('vol-a', 'm1')).status, 200);
  // 同一个 IP 上换不同的浏览器，也挡在每分钟 5 次
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await s.browser('10.0.0.3').vote('vol-a', 'm2')).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429]);
  await s.close();
});

test('同一个 IP 一段时间里只能领有限个新 ID', async () => {
  const s = await start({ limits: { newIdsPerIp: 2, newIdWindowSeconds: 3600 } });
  assert.equal((await s.browser('10.0.0.4').vote('vol-a', 'm1')).status, 200);
  assert.equal((await s.browser('10.0.0.4').vote('vol-a', 'm1')).status, 200);
  const third = await s.browser('10.0.0.4').vote('vol-a', 'm1');
  assert.equal(third.status, 429);
  assert.equal(third.setCookie, null);
  const kept = s.browser('10.0.0.4');
  assert.equal((await s.browser('10.0.0.5').vote('vol-a', 'm1')).status, 200);   // 别的 IP 照常
  s.advance(3600_000);
  assert.equal((await kept.vote('vol-a', 'm1')).status, 200);
  assert.equal((await s.browser('10.0.0.4').tally()).body.tasks['vol-a'].m1, 4);
  await s.close();
});

test('伪造或改过的 Cookie 不认；旧密钥签的 Cookie 认并换发', async () => {
  const store = createMemoryStore();
  const s = await start({ store });
  const b = s.browser();
  await b.vote('vol-a', 'm1');
  const [name, value] = b.cookie.split('=');
  const forged = s.browser('', `${name}=${value.slice(0, -2)}xx`);
  assert.deepEqual((await forged.me()).body.votes, {});
  const r = await forged.vote('vol-a', 'm1');   // 当成新观测者
  assert.equal(r.status, 200);
  assert.notEqual(forged.cookie, b.cookie);
  await s.close();

  // 轮换密钥：新密钥在前，旧密钥在后
  const rotated = await start({ store, secret: ['new-secret', 'test-secret'] });
  const old = rotated.browser('', b.cookie);
  const me = await old.me();
  assert.deepEqual(me.body.votes, { 'vol-a': ['m1'] });
  assert.ok(me.setCookie, '换发了新签名的 Cookie');
  assert.notEqual(old.cookie, b.cookie);
  assert.equal((await old.vote('vol-a', 'm1')).body.error, 'already_voted');
  await rotated.close();
});

test('对账能修正计票', async () => {
  const s = await start();
  const a = s.browser(), b = s.browser();
  await a.vote('vol-a', 'm1');
  await a.vote('vol-a', 'm2');
  await b.vote('vol-a', 'm1');
  await b.vote('vol-b', 'm2');
  // 模拟加一失败、多加、残留
  await s.store.addTally('aesthetics:vol-a', 'm1', -1);
  await s.store.addTally('aesthetics:vol-a', 'm3', 4);
  await s.store.addTally('aesthetics:vol-a', '~voters', 3);
  await s.store.addTally('aesthetics', '~voters', -2);
  const res = await reconcile(s.store);
  assert.equal(res.skipped, 0);
  assert.ok(res.fixed >= 4);
  const t = (await a.tally()).body;
  assert.deepEqual(t.tasks, { 'vol-a': { m1: 2, m2: 1, m3: 0, m4: 0 }, 'vol-b': { m1: 0, m2: 1 } });
  assert.deepEqual(t.taskVoters, { 'vol-a': 2, 'vol-b': 1 });
  assert.equal(t.voters, 2);
  assert.equal((await reconcile(s.store)).fixed, 0);   // 再跑一遍没有可改的
  await s.close();
});

test('对账时计数刚被改过的那一行跳过，不盖掉新票', async () => {
  const store = createMemoryStore();
  const s = await start({ store });
  await s.browser().vote('vol-a', 'm1');
  await store.addTally('aesthetics:vol-a', 'm1', 5);
  const realSet = store.setTally;
  store.setTally = async (...args) => { await store.addTally('aesthetics:vol-a', 'm1', 1); store.setTally = realSet; return realSet(...args); };
  const res = await reconcile(store);
  assert.equal(res.skipped, 1);
  await s.close();
});

test('清票：删掉一卷的票和只为这一卷来的观测者，再对账', async () => {
  const s = await start({ limits: { ipPerMinute: 100 } });
  const a = s.browser(), b = s.browser();
  await a.vote('vol-a', 'm1');
  await a.vote('vol-b', 'm1');
  await b.vote('vol-a', 'm2');
  const res = await purge(s.store, { topic: 'aesthetics', task: 'vol-a', limits: true });
  assert.equal(res.votesRemoved, 2);
  assert.equal(res.votersRemoved, 1);
  assert.ok(res.limitsCleared > 0);
  const t = (await a.tally()).body;
  assert.deepEqual(t.tasks['vol-a'], { m1: 0, m2: 0, m3: 0, m4: 0 });
  assert.equal(t.voters, 1);
  const { ballots, voters, tallies } = s.store._dump();
  assert.equal(ballots.size, 1);
  assert.equal(voters.size, 1);
  assert.equal([...tallies.values()].filter(r => r.task === 'aesthetics:vol-a').length, 0);
  await s.close();
});

test('正文不对回 400；路径不对 404；方法不对 405；别的路径交给 next', async () => {
  const s = await start();
  const b = s.browser();
  const cases = [
    await b.req('POST', '/vote', '{"task":', {}),
    await b.req('POST', '/vote', { task: 'vol-a' }),
    await b.req('POST', '/vote', { task: 'Vol A', model: 'm1' }),
    await b.req('POST', '/vote', 'task=vol-a&model=m1', { 'content-type': 'application/x-www-form-urlencoded' }),
    await b.req('POST', '/vote', { task: 'vol-a', model: 'm1', pad: 'x'.repeat(5000) }),
  ];
  for (const r of cases) {
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'bad_request');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await b.req('GET', '/nope')).body.error, 'not_found');
  const m = await b.req('PUT', '/vote', { task: 'vol-a', model: 'm1' });
  assert.equal(m.status, 405);
  assert.equal(m.headers.get('allow'), 'POST, DELETE');
  assert.equal((await fetch(s.base.replace('/aesthetics', '/other') + '/tally')).status, 404);
  await s.close();

  const handle = createHandler({ votable: VOTABLE, log: { error() {} } });
  let passed = false;
  await handle({ url: '/aesthetics/index.html', headers: {} }, {}, () => { passed = true; });
  assert.ok(passed);
});

test('票箱关闭时投票回 503，计票照常', async () => {
  const s = await start({ closed: true });
  const b = s.browser();
  const r = await b.vote('vol-a', 'm1');
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'closed');
  assert.equal((await b.tally()).status, 200);
  await s.close();
});

test('存储出错时回 503 closed', async () => {
  const store = createMemoryStore();
  store.listTallies = async () => { throw new Error('down'); };
  const s = await start({ store });
  const r = await s.browser().tally();
  assert.equal(r.status, 503);
  assert.equal(r.body.error, 'closed');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  await s.close();
});

test('无感校验打开时：先答题再投票，一题只能用一次', async () => {
  const s = await start({ pow: 8 });
  const b = s.browser();
  const me = await b.me();
  assert.equal(me.body.pow.difficulty, 8);
  const r = await b.vote('vol-a', 'm1');
  assert.equal(r.status, 403);
  assert.equal(r.body.error, 'pow_required');
  const { challenge } = r.body.pow;
  let nonce = 0;
  while (leadingZeroBits(createHash('sha256').update(`${challenge}:${nonce}`).digest()) < 8) nonce++;
  const ok = await b.vote('vol-a', 'm1', { pow: { challenge, nonce: String(nonce) } });
  assert.equal(ok.status, 200);
  const reused = await b.vote('vol-a', 'm2', { pow: { challenge, nonce: String(nonce) } });
  assert.equal(reused.body.error, 'pow_required');
  assert.equal((await b.retract('vol-a', 'm1')).status, 200);   // 撤回不用答题
  await s.close();
});

test('签名：口令和 Cookie 只认对的密钥', () => {
  const a = createSigner('one'), b = createSigner('two');
  assert.ok(a.checkAdmin(a.adminToken()));
  assert.ok(!b.checkAdmin(a.adminToken()));
  assert.ok(!a.checkAdmin(undefined));
  const id = a.newVoterId();
  assert.deepEqual(a.readCookie(a.cookieValue(id)), { id, stale: false });
  assert.equal(b.readCookie(a.cookieValue(id)), null);
  assert.equal(a.readCookie('garbage'), null);
});

test('跨源：列出的来源能带凭证调用，预检回 204；别的来源不给放行头', async () => {
  const site = 'https://octathlon.wendystars.com';
  const s = await start({ cors: [site] });
  const pre = await fetch(`${s.base}/vote`, { method: 'OPTIONS', headers: { origin: site, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), site);
  assert.equal(pre.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(pre.headers.get('access-control-allow-methods'), 'GET, POST, DELETE');
  assert.equal(pre.headers.get('access-control-allow-headers'), 'Content-Type');
  assert.equal(pre.headers.get('vary'), 'Origin');

  const b = s.browser('', '');
  const r = await b.req('POST', '/vote', { task: 'vol-a', model: 'm1' }, { origin: site });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), site);
  assert.equal(r.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(r.headers.get('vary'), 'Origin');
  const t = await b.req('GET', '/tally', undefined, { origin: site });
  assert.equal(t.headers.get('access-control-allow-origin'), site);
  assert.equal(t.headers.get('cache-control'), 'public, max-age=30');
  const limited = await b.req('POST', '/vote', { task: 'vol-a', model: 'm1' }, { origin: site });
  assert.equal(limited.headers.get('access-control-allow-origin'), site);   // 错误回复也带，前端才读得到

  const evil = await fetch(`${s.base}/vote`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
  assert.equal(evil.status, 204);
  assert.equal(evil.headers.get('access-control-allow-origin'), site);   // 对不上请求的来源，浏览器就拦下
  assert.equal(evil.headers.get('access-control-allow-credentials'), null);
  assert.equal(evil.headers.get('access-control-allow-methods'), null);
  const evilGet = await s.browser().req('GET', '/tally', undefined, { origin: 'https://evil.example' });
  assert.equal(evilGet.headers.get('access-control-allow-origin'), site);
  assert.equal(evilGet.headers.get('vary'), 'Origin');
  await s.close();
});

test('history：名单外的旧票不出现', async () => {
  const s = await start();
  const a = s.browser();
  await a.vote('vol-a', 'm4');
  s.setVotable({ tasks: { 'vol-a': ['m1', 'm2', 'm3'], 'vol-b': ['m1', 'm2'] } });
  s.advance(31000);
  const h = (await a.req('GET', '/history')).body;
  assert.deepEqual(h.tasks['vol-a'], { m1: [], m2: [], m3: [] });
  await s.close();
});

test('history：voters 只算有票的观测者，和 tally.voters 一致，取第一次来的时间', async () => {
  const s = await start();
  const t0 = Date.UTC(2026, 10, 27, 12, 0, 30);
  const a = s.browser('1.1.1.1'), b = s.browser('2.2.2.2'), c = s.browser('3.3.3.3');
  await a.vote('vol-a', 'm1');                         // 观测者 a 来于 t0
  s.advance(3000); await b.vote('vol-b', 'm1');        // 观测者 b 来于 t0+3s
  s.advance(3000); await b.vote('vol-a', 'm2');
  await s.store.createVoter('lurker', { issued: t0 - 1000, ipHash: 'x' });   // 领了 ID 没有票：不算
  s.advance(1000); await c.vote('vol-a', 'm3'); await c.retract('vol-a', 'm3');   // 票全撤回：不算
  s.advance(31000);
  const h = (await a.req('GET', '/history')).body;
  const tally = (await a.tally()).body;
  assert.equal(tally.voters, 2);
  assert.deepEqual(h.voters, [t0, t0 + 3000]);
  assert.equal(h.voters.length, tally.voters);

  // voters 行被删（issued 缺失）：退回这位观测者选票里最早的投出时间，数组不变（种子测试里有 issued 比选票晚的情形）
  const idA = a.cookie.split('=')[1].split('.')[0];
  await s.store.deleteVoter(idA);
  s.advance(31000);
  assert.deepEqual((await a.req('GET', '/history')).body.voters, [t0, t0 + 3000]);
  await s.close();
});

test('history：内存里缓存 30 秒，同一时刻的请求共用一次计算，失败不留', async () => {
  const store = createMemoryStore();
  let scans = 0;
  const scan = store.scanBallots;
  store.scanBallots = async () => { scans++; return scan(); };
  const s = await start({ store });
  const a = s.browser();
  await a.vote('vol-a', 'm1');
  const first = (await a.req('GET', '/history')).body;
  await Promise.all([a.req('GET', '/history'), a.req('GET', '/history')]);
  await a.vote('vol-a', 'm2');
  s.advance(29000);
  assert.deepEqual((await a.req('GET', '/history')).body, first);
  assert.equal(scans, 1);
  s.advance(2000);
  assert.equal((await a.req('GET', '/history')).body.tasks['vol-a'].m2.length, 1);
  assert.equal(scans, 2);

  const scanVoters = store.scanVoters;
  store.scanVoters = async () => { throw new Error('down'); };
  s.advance(31000);
  const bad = await a.req('GET', '/history');
  assert.equal(bad.status, 503);
  assert.equal(bad.headers.get('cache-control'), 'no-store');
  store.scanVoters = scanVoters;
  assert.equal((await a.req('GET', '/history')).status, 200);   // 失败的结果没有留在缓存里
  await s.close();
});

const T0 = Date.UTC(2026, 10, 27, 12, 0, 30);   // start() 里的起始时间
const sumsOf = async store => {
  const sums = {};
  for (const e of await store.scanLedger()) {
    const task = e.task.replace(/^aesthetics:/, '');
    sums[task] ??= {};
    sums[task][e.model] = (sums[task][e.model] ?? 0) + e.delta;
  }
  return sums;
};
const tallyOf = async s => (await s.browser().tally()).body.tasks;
const hist = async (s, b = s.browser()) => { s.advance(31000); return (await b.req('GET', '/history')).body; };

test('history：按流水给 [时间, 增减]，投 +1、撤 -1、改投是旧的 -1 新的 +1，时间升序', async () => {
  const s = await start();
  const a = s.browser('1.1.1.1'), b = s.browser('2.2.2.2');
  await b.vote('vol-a', 'm1');                         // T0 +1
  s.advance(5000); await a.vote('vol-a', 'm1');        // T0+5s +1
  s.advance(5000); await a.vote('vol-a', 'm2');        // T0+10s +1
  s.advance(5000); await a.retract('vol-a', 'm1');     // T0+15s -1
  s.advance(5000); await a.vote('vol-a', 'm3');        // T0+20s +1（改投：m1 退、m3 进）
  const h = await hist(s);
  assert.equal(typeof h.since, 'number');
  assert.ok(!Number.isNaN(Date.parse(h.updated)));
  assert.deepEqual(h.tasks['vol-a'], {
    m1: [[T0, 1], [T0 + 5000, 1], [T0 + 15000, -1]],
    m2: [[T0 + 10000, 1]],
    m3: [[T0 + 20000, 1]],
    m4: [],
  });
  assert.deepEqual(h.tasks['vol-b'], { m1: [], m2: [] });
  assert.deepEqual(await sumsOf(s.store), { 'vol-a': { m1: 1, m2: 1, m3: 1 } });
  assert.deepEqual((await tallyOf(s))['vol-a'], { m1: 1, m2: 1, m3: 1, m4: 0 });
  // 撤回没投过的作品不记流水
  const n = (await s.store.scanLedger()).length;
  await a.retract('vol-b', 'm1');
  assert.equal((await s.store.scanLedger()).length, n);
  await s.close();
});

test('history：只含名单内的作品；名单外旧票被清掉那一下记 -1', async () => {
  const s = await start();
  const a = s.browser();
  await a.vote('vol-a', 'm4');
  s.setVotable({ tasks: { 'vol-a': ['m1', 'm2', 'm3'], 'vol-b': ['m1', 'm2'] } });
  s.advance(1000);
  assert.deepEqual((await hist(s, a)).tasks['vol-a'], { m1: [], m2: [], m3: [] });
  const t1 = T0 + 1000 + 31000;
  s.advance(1000); await a.vote('vol-a', 'm1');   // m4 的旧票这时才从票上清掉
  const rows = (await s.store.scanLedger()).filter(e => e.model === 'm4').sort((x, y) => x.t - y.t);
  assert.deepEqual(rows.map(e => [e.t, e.delta]), [[T0, 1], [t1 + 1000, -1]]);
  assert.deepEqual((await hist(s, a)).tasks['vol-a'], { m1: [[t1 + 1000, 1]], m2: [], m3: [] });
  await s.close();
});

test('流水：起点补记之前不记实时的投撤；补记只做一次，重复执行是覆盖不是追加', async () => {
  const store = createMemoryStore({ ledger: false });
  const s = await start({ store });
  const a = s.browser('1.1.1.1'), b = s.browser('2.2.2.2');
  await a.vote('vol-a', 'm1');                         // T0
  s.advance(2000); await a.vote('vol-a', 'm2');        // T0+2s
  s.advance(2000); await b.vote('vol-a', 'm1');        // T0+4s
  s.advance(1000); await b.retract('vol-a', 'm1');     // 撤掉的票补记找不回来
  assert.deepEqual(await store.scanLedger(), []);
  let h = await hist(s);
  assert.equal(h.since, null);
  assert.deepEqual(h.tasks['vol-a'], { m1: [], m2: [], m3: [], m4: [] });

  const r = await ledgerBackfill(store, { now: () => T0 + 99000, log: { info() {} } });
  assert.equal(r.already, false);
  assert.equal(r.entries, 2);
  assert.equal(r.since, T0 + 99000);
  const rows = await store.scanLedger();
  assert.deepEqual(rows.map(e => [e.model, e.t, e.delta]).sort(), [['m1', T0, 1], ['m2', T0 + 2000, 1]]);
  assert.ok(rows.every(e => e.id.startsWith('b-') && !JSON.stringify(e).includes('voter')));

  // 做过了：直接返回，条目数不变
  const again = await ledgerBackfill(store, { now: () => T0 + 200000, log: { info() {} } });
  assert.equal(again.already, true);
  assert.equal(again.since, T0 + 99000);
  assert.equal((await store.scanLedger()).length, 2);
  // 就算补记条目又写一遍（中途断了重来），主键由内容决定：覆盖，不增加
  for (const e of backfillEntries([...store._dump().ballots.values()]).entries) await store.appendLedger(e);
  assert.equal((await store.scanLedger()).length, 2);

  // 标记写入后，实时的投撤开始记（流水开始前缓存的「没开始」最多 10 秒）
  s.advance(11000);
  await b.vote('vol-a', 'm3');
  assert.deepEqual((await store.scanLedger()).filter(e => e.model === 'm3').map(e => e.delta), [1]);
  h = await hist(s);
  assert.equal(h.since, T0 + 99000);
  assert.deepEqual(h.tasks['vol-a'].m1, [[T0, 1]]);
  await s.close();
});

test('对账：流水求和对不上计票时补修正流水，终点和计票一致；还没补记就不核对', async () => {
  const s = await start();
  const a = s.browser('1.1.1.1'), b = s.browser('2.2.2.2');
  await a.vote('vol-a', 'm1'); await a.vote('vol-a', 'm2'); await b.vote('vol-a', 'm1'); await b.vote('vol-b', 'm2');
  assert.equal((await reconcile(s.store)).ledgerFixed, 0);
  // 丢一笔、多一笔、凭空多一件
  const [first] = await s.store.scanLedger();
  s.store._dump().ledger.delete(`${first.task}\u0000${first.id}`);
  await s.store.appendLedger({ task: 'aesthetics:vol-b', id: '0000000000001-aaaa', t: 1, model: 'm1', delta: 3 });
  const res = await reconcile(s.store, { now: () => T0 + 60000 });
  assert.equal(res.ledgerFixed, 2);
  const fixes = (await s.store.scanLedger()).filter(e => e.fix);
  assert.equal(fixes.length, 2);
  assert.ok(fixes.every(e => e.t === T0 + 60000));
  const tally = await tallyOf(s);
  const sums = await sumsOf(s.store);
  for (const [task, models] of Object.entries(tally)) for (const [m, n] of Object.entries(models)) assert.equal(sums[task]?.[m] ?? 0, n);
  assert.equal((await reconcile(s.store)).ledgerFixed, 0);

  // 清票也走这一条：票没了，流水里补一笔 -1，求和回到计票
  await purge(s.store, { topic: 'aesthetics', task: 'vol-a' });
  const after = await sumsOf(s.store);
  assert.deepEqual(after['vol-a'], { m1: 0, m2: 0 });
  assert.equal((await reconcile(s.store)).ledgerFixed, 0);

  // 还没补记：不核对，也不写流水
  const raw = createMemoryStore({ ledger: false });
  await raw.putBallot('v', 'aesthetics:vol-a', { models: ['m1'], times: { m1: 5 } }, 0);
  assert.equal((await reconcile(raw)).ledgerFixed, 0);
  assert.deepEqual(await raw.scanLedger(), []);
  await s.close();
});

test('流水：写失败重试，再失败只打日志，不影响投票结果', async () => {
  const logs = [];
  const store = createMemoryStore();
  const append = store.appendLedger;
  let failures = 2;
  store.appendLedger = async e => { if (failures-- > 0) throw new Error('ots busy'); return append(e); };
  const s = await start({ store, ledgerRetryMs: 1, log: { error: m => logs.push(m), info() {} } });
  const a = s.browser();
  assert.equal((await a.vote('vol-a', 'm1')).status, 200);   // 前两次失败，第三次写成
  assert.equal((await store.scanLedger()).length, 1);
  assert.equal(logs.length, 0);

  store.appendLedger = async () => { throw new Error('ots down'); };
  const r = await a.vote('vol-a', 'm2');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.votes, ['m1', 'm2']);
  assert.equal(r.body.tally.m2, 1);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /"at":"ledger"/);
  assert.equal((await a.retract('vol-a', 'm2')).status, 200);
  assert.equal((await tallyOf(s))['vol-a'].m2, 0);
  store.appendLedger = append;
  await reconcile(store, { now: () => T0 });   // 对账把丢掉的补回来
  assert.deepEqual((await sumsOf(store))['vol-a'], { m1: 1 });
  await s.close();
});

test('history：回复和流水里没有观测者 id、哈希或 Cookie；缓存头、跨源、非 GET 回 405', async () => {
  const site = 'https://octathlon.wendystars.com';
  const s = await start({ cors: [site] });
  const a = s.browser('1.1.1.1');
  await a.vote('vol-a', 'm1');
  await a.retract('vol-a', 'm1');
  await a.vote('vol-a', 'm2');
  const id = a.cookie.split('=')[1].split('.')[0];
  const ipHash = createSigner('test-secret').ipHash('1.1.1.1');
  s.advance(31000);
  await reconcile(s.store);
  const r = await s.browser().req('GET', '/history', undefined, { origin: site });
  assert.ok(![JSON.stringify(r.body), JSON.stringify(await s.store.scanLedger())].some(t => t.includes(id) || t.includes(ipHash)));
  assert.deepEqual(Object.keys(r.body).sort(), ['since', 'tasks', 'updated', 'voters']);
  for (const e of await s.store.scanLedger()) assert.deepEqual(Object.keys(e).sort(), ['delta', 'id', 'model', 't', 'task']);
  assert.equal(r.setCookie, null);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=30');
  assert.equal(r.headers.get('access-control-allow-origin'), site);
  assert.equal(r.headers.get('vary'), 'Origin');
  for (const method of ['POST', 'DELETE', 'PUT']) {
    const m = await a.req(method, '/history', method === 'PUT' ? undefined : {});
    assert.equal(m.status, 405);
    assert.equal(m.headers.get('allow'), 'GET');
    assert.equal(m.headers.get('cache-control'), 'no-store');
  }
  const pre = await fetch(`${s.base}/history`, { method: 'OPTIONS', headers: { origin: site, 'access-control-request-method': 'GET' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), site);
  await s.close();
});

test('内存票箱的种子：载入后计票、我的票、history 都和种子一致，自动补记起点曲线；之后的投撤实时记', async () => {
  const A = 'AAAAAAAAAAAAAAAAAAAAAA', B = 'BBBBBBBBBBBBBBBBBBBBBB', C = 'CCCCCCCCCCCCCCCCCCCCCC';
  const t0 = Date.UTC(2026, 10, 20);
  const seed = {
    ballots: [
      { voter: A, task: 'aesthetics:vol-a', models: ['m1', 'm2'], times: { m1: t0 + 5, m2: t0 + 9 } },
      { voter: A, task: 'aesthetics:vol-b', models: ['m2'], times: { m2: t0 + 20 } },
      { voter: B, task: 'aesthetics:vol-a', models: ['m1'], times: { m1: t0 + 7 } },
      { voter: B, task: 'aesthetics:vol-b', models: [], times: {} },
      { voter: C, task: 'aesthetics:vol-a', models: ['m4', 'gone'], times: { m4: t0 + 30, gone: t0 + 31 } },
    ],
    voters: [{ voter: A, issued: t0 }, { voter: B, issued: t0 + 3 }, { voter: 'D'.repeat(22), issued: t0 + 4 }],
  };
  const store = createMemoryStore({ seed, now: () => t0 + 100 });
  const s = await start({ store });
  const a = s.browser('', `octa_voter=${createSigner('test-secret').cookieValue(A)}`);

  const tally = (await a.tally()).body;
  assert.deepEqual(tally.tasks, { 'vol-a': { m1: 2, m2: 1, m3: 0, m4: 1 }, 'vol-b': { m1: 0, m2: 1 } });
  assert.deepEqual(tally.taskVoters, { 'vol-a': 3, 'vol-b': 1 });
  assert.equal(tally.voters, 3);
  assert.deepEqual((await a.me()).body, { votes: { 'vol-a': ['m1', 'm2'], 'vol-b': ['m2'] }, lights: {} });

  const h = (await a.req('GET', '/history')).body;
  assert.equal(h.since, t0 + 100);
  assert.deepEqual(h.tasks, {
    'vol-a': { m1: [[t0 + 5, 1], [t0 + 7, 1]], m2: [[t0 + 9, 1]], m3: [], m4: [[t0 + 30, 1]] },
    'vol-b': { m1: [], m2: [[t0 + 20, 1]] },
  });
  assert.deepEqual(h.voters, [t0, t0 + 3, t0 + 30]);   // C 没有 voters 行：用最早的投出时间
  assert.equal(h.voters.length, tally.voters);

  // 种子载入的计票、流水都和对账一致；种子里的票照常受规则管
  const res = await reconcile(store);
  assert.equal(res.fixed, 0);
  assert.equal(res.ledgerFixed, 0);
  assert.equal((await a.vote('vol-a', 'm3')).status, 200);   // 种子里 A 在 vol-a 有两票，还能投第三票
  assert.equal((await a.vote('vol-a', 'm4')).body.error, 'limit_reached');

  // 之后本地的投撤实时记
  assert.equal((await a.retract('vol-a', 'm1')).status, 200);
  s.advance(31000);
  const h2 = (await a.req('GET', '/history')).body;
  assert.deepEqual(h2.tasks['vol-a'].m1.map(x => x[1]), [1, 1, -1]);
  assert.equal(h2.since, t0 + 100);

  // 不给种子：空票箱，流水从头记；ledger:false 带种子：像线上补记之前
  const empty = createMemoryStore();
  assert.deepEqual(await empty.scanBallots(), []);
  assert.deepEqual(await empty.scanLedger(), []);
  assert.ok(await empty.getLedgerStart());
  const pending = createMemoryStore({ seed, ledger: false });
  assert.equal(await pending.getLedgerStart(), null);
  assert.deepEqual(await pending.scanLedger(), []);
  await s.close();
});

test('流水：三票情形下仍正确（满了被拒的不记，撤一票改投记 -1/+1，求和等于计票）', async () => {
  const s = await start();
  const a = s.browser('1.1.1.1');
  await a.vote('vol-a', 'm1');                           // T0 +1
  s.advance(1000); await a.vote('vol-a', 'm2');          // +1
  s.advance(1000); await a.vote('vol-a', 'm3');          // +1
  s.advance(1000); assert.equal((await a.vote('vol-a', 'm4')).status, 409);   // 被拒：不记
  assert.equal((await s.store.scanLedger()).length, 3);
  s.advance(1000); await a.retract('vol-a', 'm2');       // -1
  s.advance(1000); await a.vote('vol-a', 'm4');          // +1
  const h = await hist(s, a);
  assert.deepEqual(h.tasks['vol-a'], {
    m1: [[T0, 1]],
    m2: [[T0 + 1000, 1], [T0 + 4000, -1]],
    m3: [[T0 + 2000, 1]],
    m4: [[T0 + 5000, 1]],
  });
  const tally = await tallyOf(s);
  assert.deepEqual(tally['vol-a'], { m1: 1, m2: 0, m3: 1, m4: 1 });
  const sums = await sumsOf(s.store);
  for (const [m, n] of Object.entries(tally['vol-a'])) assert.equal(sums['vol-a'][m], n);
  assert.equal((await reconcile(s.store)).ledgerFixed, 0);
  await s.close();
});

// ---------------- 点亮
const lightOf = b => (task, model) => b.req('POST', '/light', { task, model });
const unlightOf = b => (task, model) => b.req('DELETE', '/light', { task, model });

test('点亮：第一次点亮发 Cookie 领 ID；回复只有这件的点亮数和这位观测者在这一卷点亮的作品', async () => {
  const s = await start();
  const b = s.browser();
  assert.deepEqual((await b.tally()).body.lights, { 'vol-a': { m1: 0, m2: 0, m3: 0, m4: 0 }, 'vol-b': { m1: 0, m2: 0 } });
  const r = await lightOf(b)('vol-a', 'm1');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { task: 'vol-a', model: 'm1', lit: true, count: 1, lights: ['m1'] });
  assert.ok(r.setCookie?.startsWith('octa_voter='));
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const second = await lightOf(b)('vol-a', 'm3');
  assert.deepEqual(second.body, { task: 'vol-a', model: 'm3', lit: true, count: 1, lights: ['m1', 'm3'] });
  const other = await lightOf(s.browser('2.2.2.2'))('vol-a', 'm1');   // 另一位观测者：这件的点亮数 2
  assert.equal(other.body.count, 2);
  assert.deepEqual(other.body.lights, ['m1']);
  assert.deepEqual((await b.tally()).body.lights['vol-a'], { m1: 2, m2: 0, m3: 1, m4: 0 });
  assert.deepEqual((await b.me()).body, { votes: {}, lights: { 'vol-a': ['m1', 'm3'] } });
  await s.close();
});

test('点亮：重复点亮不重复计；取消；取消没点亮过的不算错', async () => {
  const s = await start();
  const b = s.browser();
  const light = lightOf(b), unlight = unlightOf(b);
  await light('vol-a', 'm1');
  const again = await light('vol-a', 'm1');
  assert.equal(again.status, 200);
  assert.deepEqual(again.body, { task: 'vol-a', model: 'm1', lit: true, count: 1, lights: ['m1'] });
  assert.equal((await b.tally()).body.lights['vol-a'].m1, 1);
  const off = await unlight('vol-a', 'm1');
  assert.equal(off.status, 200);
  assert.deepEqual(off.body, { task: 'vol-a', model: 'm1', lit: false, count: 0, lights: [] });
  assert.equal((await b.tally()).body.lights['vol-a'].m1, 0);
  const offAgain = await unlight('vol-a', 'm1');   // 没亮着：照样 200，计数不会变负
  assert.equal(offAgain.status, 200);
  assert.equal(offAgain.body.count, 0);
  assert.equal(offAgain.body.lit, false);
  assert.equal((await b.me()).body.lights['vol-a'], undefined);
  // 没有 Cookie 的人取消：也是 200，不发 Cookie
  const stranger = await unlightOf(s.browser('9.9.9.9'))('vol-a', 'm2');
  assert.equal(stranger.status, 200);
  assert.equal(stranger.setCookie, null);
  assert.equal(stranger.body.count, 0);
  // 取消后能再点亮
  assert.equal((await light('vol-a', 'm1')).body.count, 1);
  await s.close();
});

test('点亮：同卷想点亮几件都行，不占投票名额，不计入名次', async () => {
  const s = await start();
  const b = s.browser();
  for (const m of ['m1', 'm2', 'm3']) assert.equal((await b.vote('vol-a', m)).status, 200);
  assert.equal((await b.vote('vol-a', 'm4')).body.error, 'limit_reached');   // 投满三票
  for (const m of ['m1', 'm2', 'm3', 'm4']) assert.equal((await lightOf(b)('vol-a', m)).status, 200);   // 照样能点亮
  const me = (await b.me()).body;
  assert.deepEqual(me.lights['vol-a'], ['m1', 'm2', 'm3', 'm4']);
  assert.deepEqual(me.votes['vol-a'], ['m1', 'm2', 'm3']);
  const t = (await b.tally()).body;
  assert.deepEqual(t.tasks['vol-a'], { m1: 1, m2: 1, m3: 1, m4: 0 });   // 点亮不进名次
  assert.deepEqual(t.lights['vol-a'], { m1: 1, m2: 1, m3: 1, m4: 1 });
  assert.equal(t.voters, 1);
  // 点亮先于投票也不占名额
  const c = s.browser('3.3.3.3');
  await lightOf(c)('vol-b', 'm1'); await lightOf(c)('vol-b', 'm2');
  assert.equal((await c.vote('vol-b', 'm1')).status, 200);
  assert.equal((await c.tally()).body.tasks['vol-b'].m1, 1);
  // 撤回投票不动点亮
  await b.retract('vol-a', 'm1');
  assert.equal((await b.tally()).body.lights['vol-a'].m1, 1);
  // 点亮不进流水账
  assert.equal((await s.store.scanLedger()).every(e => !JSON.stringify(e).includes('light')), true);
  await s.close();
});

test('点亮：名单外不收（404 not_votable）；撤下的作品不显示', async () => {
  const s = await start();
  const b = s.browser();
  assert.equal((await lightOf(b)('vol-a', 'zzz')).body.error, 'not_votable');
  assert.equal((await lightOf(b)('vol-a', 'zzz')).status, 404);
  assert.equal((await lightOf(b)('vol-x', 'm1')).status, 404);
  assert.equal((await unlightOf(b)('vol-a', 'zzz')).status, 404);
  assert.equal((await b.req('POST', '/light', { task: 'Bad Task', model: 'm1' })).body.error, 'bad_request');
  assert.equal((await b.req('POST', '/light', { task: 'vol-a' })).body.error, 'bad_request');
  assert.equal(b.cookie, '');   // 被拒的请求不领 ID
  await lightOf(b)('vol-a', 'm4');
  await lightOf(b)('vol-a', 'm1');
  s.setVotable({ tasks: { 'vol-a': ['m1', 'm2', 'm3'], 'vol-b': ['m1', 'm2'] } });
  const t = (await b.tally()).body;
  assert.deepEqual(t.lights['vol-a'], { m1: 1, m2: 0, m3: 0 });
  assert.deepEqual((await b.me()).body.lights, { 'vol-a': ['m1'] });
  assert.equal((await lightOf(b)('vol-a', 'm4')).status, 404);
  s.setVotable(null);
  assert.deepEqual((await b.tally()).body.lights, {});
  assert.deepEqual((await b.me()).body, { votes: {}, lights: {} });
  await s.close();
});

test('点亮：方法、关闭、无感校验、限频都照现有那一套', async () => {
  const s = await start({ limits: { voterPerMinute: 2 } });
  const b = s.browser();
  const get = await b.req('GET', '/light');
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST, DELETE');
  assert.equal((await b.req('PUT', '/light', { task: 'vol-a', model: 'm1' })).status, 405);
  // 点亮、取消、投票计入同一个观测者的每分钟次数（领 ID 的第一次请求还没有 ID，不计）
  assert.equal((await lightOf(b)('vol-a', 'm1')).status, 200);
  assert.equal((await unlightOf(b)('vol-a', 'm1')).status, 200);
  assert.equal((await b.vote('vol-a', 'm1')).status, 200);
  const limited = await lightOf(b)('vol-a', 'm2');
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error, 'rate_limited');
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
  s.advance(60000);
  assert.equal((await lightOf(b)('vol-a', 'm2')).status, 200);
  await s.close();

  const byIp = await start({ limits: { ipPerMinute: 2 } });
  assert.equal((await lightOf(byIp.browser('5.5.5.5'))('vol-a', 'm1')).status, 200);
  assert.equal((await lightOf(byIp.browser('5.5.5.5'))('vol-a', 'm2')).status, 200);
  assert.equal((await lightOf(byIp.browser('5.5.5.5'))('vol-a', 'm3')).status, 429);
  await byIp.close();

  const ids = await start({ limits: { newIdsPerIp: 1, newIdWindowSeconds: 3600 } });   // 第一次点亮也领 ID，受新 ID 上限管
  assert.equal((await lightOf(ids.browser('6.6.6.6'))('vol-a', 'm1')).status, 200);
  const second = await lightOf(ids.browser('6.6.6.6'))('vol-a', 'm1');
  assert.equal(second.status, 429);
  await ids.close();

  const closed = await start({ closed: true });
  const c = await lightOf(closed.browser())('vol-a', 'm1');
  assert.equal(c.status, 503);
  assert.equal((await closed.browser().tally()).status, 200);
  await closed.close();

  const pow = await start({ pow: 8 });
  const p = pow.browser();
  const need = await lightOf(p)('vol-a', 'm1');
  assert.equal(need.status, 403);
  assert.equal(need.body.error, 'pow_required');
  const { challenge } = need.body.pow;
  let nonce = 0;
  while (leadingZeroBits(createHash('sha256').update(`${challenge}:${nonce}`).digest()) < 8) nonce++;
  const ok = await p.req('POST', '/light', { task: 'vol-a', model: 'm1', pow: { challenge, nonce: String(nonce) } });
  assert.equal(ok.status, 200);
  assert.equal((await unlightOf(p)('vol-a', 'm1')).status, 200);   // 取消不用答题
  await pow.close();
});

test('点亮：对账从明细重算点亮计数，对不上的按条件写修正', async () => {
  const s = await start();
  const a = s.browser('1.1.1.1'), b = s.browser('2.2.2.2');
  await lightOf(a)('vol-a', 'm1'); await lightOf(a)('vol-a', 'm2'); await lightOf(b)('vol-a', 'm1'); await lightOf(b)('vol-b', 'm2');
  await a.vote('vol-a', 'm1');
  // 模拟明细写成了计数没加、多加、凭空多一行、明细丢了
  await s.store.addTally('aesthetics:vol-a', '~light:m1', -1);
  await s.store.addTally('aesthetics:vol-a', '~light:m3', 4);
  await s.store.addTally('aesthetics:vol-b', '~light:m1', 2);
  const lights = s.store._dump().lights;
  lights.delete([...lights.keys()].find(k => k.endsWith('vol-b\u0000m2')));
  const res = await reconcile(s.store);
  assert.equal(res.skipped, 0);
  assert.equal(res.lights, 3);
  assert.ok(res.fixed >= 4);
  const t = (await a.tally()).body;
  assert.deepEqual(t.lights, { 'vol-a': { m1: 2, m2: 1, m3: 0, m4: 0 }, 'vol-b': { m1: 0, m2: 0 } });
  assert.deepEqual(t.tasks['vol-a'], { m1: 1, m2: 0, m3: 0, m4: 0 });   // 投票计数不受影响
  assert.equal(t.voters, 1);
  assert.equal((await reconcile(s.store)).fixed, 0);                     // 再跑一遍没有可改的
  assert.equal((await reconcile(s.store)).ledgerFixed, 0);               // 点亮的计数行不进流水核对
  await s.close();
});

test('点亮：回复里没有观测者 id 和哈希；计票里的点亮数公开、缓存 30 秒', async () => {
  const s = await start();
  const b = s.browser('1.1.1.1');
  const r = await lightOf(b)('vol-a', 'm1');
  const id = b.cookie.split('=')[1].split('.')[0];
  const ipHash = createSigner('test-secret').ipHash('1.1.1.1');
  const t = await b.tally();
  assert.equal(t.headers.get('cache-control'), 'public, max-age=30');
  for (const body of [r.body, t.body, (await b.me()).body]) {
    const text = JSON.stringify(body);
    assert.ok(!text.includes(id) && !text.includes(ipHash));
  }
  assert.deepEqual(Object.keys(t.body).sort(), ['lights', 'taskVoters', 'tasks', 'updated', 'voters']);
  await s.close();
});

test('内存票箱的种子：可选的点亮明细载入后点亮计数正确；没有就全 0', async () => {
  const A = 'AAAAAAAAAAAAAAAAAAAAAA', B = 'BBBBBBBBBBBBBBBBBBBBBB';
  const seed = {
    ballots: [{ voter: A, task: 'aesthetics:vol-a', models: ['m1'], times: { m1: 5 } }],
    lights: [
      { voter: A, task: 'aesthetics:vol-a', model: 'm1' }, { voter: A, task: 'aesthetics:vol-a', model: 'm2' },
      { voter: B, task: 'aesthetics:vol-a', model: 'm1' }, { voter: B, task: 'aesthetics:vol-b', model: 'm2' },
      { voter: B, task: 'aesthetics:vol-a', model: 'gone' },
    ],
  };
  const store = createMemoryStore({ seed });
  const s = await start({ store });
  const a = s.browser('', `octa_voter=${createSigner('test-secret').cookieValue(A)}`);
  const t = (await a.tally()).body;
  assert.deepEqual(t.lights, { 'vol-a': { m1: 2, m2: 1, m3: 0, m4: 0 }, 'vol-b': { m1: 0, m2: 1 } });
  assert.deepEqual(t.tasks['vol-a'], { m1: 1, m2: 0, m3: 0, m4: 0 });
  assert.deepEqual((await a.me()).body, { votes: { 'vol-a': ['m1'] }, lights: { 'vol-a': ['m1', 'm2'] } });
  assert.equal((await reconcile(store)).fixed, 0);
  assert.equal((await lightOf(a)('vol-a', 'm2')).body.count, 1);           // 种子里已亮：重复点亮不重复计
  assert.equal((await unlightOf(a)('vol-a', 'm1')).body.count, 1);
  const none = createMemoryStore({ seed: { ballots: seed.ballots } });
  assert.deepEqual(await none.scanLights(), []);
  assert.deepEqual((await none.listTallies()).filter(r => r.model.startsWith('~light:')), []);
  await s.close();
});
