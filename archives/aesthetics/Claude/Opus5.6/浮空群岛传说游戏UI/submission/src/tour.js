// 演示录像：一只看得见的光标，按游戏流程把七个界面走一遍。
// 脚本只通过光标与按键操作界面，和玩家走的是同一条路；时间全部来自固定步长，所以每次重放都逐帧相同。
import { clamp, lerp, E } from './core/util.js';
import { newSave } from './data/save.js';

export const TOUR_SECONDS = 98;

export class Tour {
  constructor(app) { this.app = app; this.w = 0; this.mv = null; this.over = false; this.T = 0; this.onEnd = null; app.hardReset(); app.save = newSave(); app.save.party[3] = 'weiaola'; app.settings = { text: 1, shake: 1, dmg: 0, auto: 0 }; app.show('title'); app.ptr.x = 1560; app.ptr.y = 1130; this.g = this.script(); app.tour = this; }
  update(dt) {
    this.T += dt; const m = this.mv; if (m) { m.t += dt; const p = clamp(m.t / m.d), e = E.inOutCubic(p), b = Math.sin(p * Math.PI) * m.arc; this.app.pointer(lerp(m.x0, m.x1, e) + m.nx * b, lerp(m.y0, m.y1, e) + m.ny * b); if (p >= 1) this.mv = null; }
    if (this.onEnd && this.T > TOUR_SECONDS + .4) return this.onEnd();
    if (this.over) return; this.w -= dt; while (this.w <= 1e-6) { const r = this.g.next(); if (r.done) { this.over = true; return; } this.w += r.value; }
  }
  // ---- 动作 ----
  *to(x, y, d = .5) { const p = this.app.ptr, dx = x - p.x, dy = y - p.y, l = Math.hypot(dx, dy) || 1; this.mv = { x0: p.x, y0: p.y, x1: x, y1: y, t: 0, d, nx: -dy / l, ny: dx / l, arc: Math.min(60, l * .08) }; yield d + .02; }
  *hover(id, d = .5, fx = .5, fy = .55) { for (let i = 0; i < 90 && !this.app.find(id); i++) yield 1 / 60; const z = this.app.find(id); if (z) yield* this.to(z.x + z.w * fx, z.y + z.h * fy, d); }
  *press() { this.app.down(); yield .10; this.app.up(); yield .06; }
  *click(id, d = .5, fx = .5, fy = .55) { yield* this.hover(id, d, fx, fy); yield .10; yield* this.press(); }
  *until(fn, max = 30) { for (let t = 0; t < max && !fn(); t += 1 / 60) yield 1 / 60; }

  *script() {
    const a = this.app, on = n => () => a.scene.name === n && !(a.trans && a.trans.t < a.trans.dur + a.trans.hold);
    // 标题：标志入场 → 展开主选单 → 依次掠过 → 继续游戏
    yield 3.0; yield* this.to(1060, 884, .7); yield .12; yield* this.press(); yield .62;
    yield* this.hover('m1', .40, .42); yield .26; yield* this.hover('m2', .30, .46); yield .24; yield* this.click('m0', .42, .40);
    // 剧情：逐字对话 → 点开名词 → 快进 → 章节卡
    yield* this.until(on('story')); const S = a.scenes.story; yield* this.to(1180, 640, .6); yield* this.until(() => S.i === 0 && S.done); yield .35; yield* this.press();
    yield* this.until(() => S.i === 1 && S.n > 7); yield* this.hover('tm天渊兽', .5); yield .08; yield* this.press(); yield 1.9; yield* this.to(1180, 690, .35); yield* this.press(); yield* this.until(() => !S.pin, 1); if (S.i === 1) { yield .15; yield* this.press(); }
    yield* this.until(() => S.i === 2 && S.n > 6); yield* this.click('ff', .45); yield* this.until(() => S.phase === 'card'); yield* this.to(1700, 980, .8);
    // 任务柜台：换难度档 → 选中委托 → 看详情 → 出发
    yield* this.until(on('quest')); yield .35; yield* this.click('t1', .5); yield .45; yield* this.click('t2', .34); yield .5; yield* this.hover('q1', .34, .36); yield* this.click('q2', .30, .36); yield .75; yield* this.to(1236, 640, .6); yield .7; yield* this.to(1180, 826, .4); yield .6; yield* this.click('go', .5, .42);
    // 编队：四号位换人，战力越过推荐线
    yield* this.until(on('party')); yield .6; yield* this.click('s3', .45, .5, .45); yield .3; yield* this.hover('r4', .36); yield .15; yield* this.hover('r3', .24); yield .55; yield* this.press(); yield .95;
    // 养成：给艾琳换一个技能、一枚徽印，看升降
    yield* this.click('g0', .5); yield .9; yield* this.click('sk1', .42, .4); yield .28; yield* this.hover('c4', .34, .5); yield .4; yield* this.hover('c5', .22, .5); yield .9; yield* this.press(); yield .65;
    yield* this.click('sg2', .42, .5, .45); yield .28; yield* this.hover('c2', .36, .5); yield .32; yield* this.hover('c0', .24, .5); yield .9; yield* this.press(); yield .8; yield* this.click('dback', .45, .4); yield .4; yield* this.click('go', .45, .42);
    // 战斗：登场 → 交战 → 连携时刻 → 超载 → 四人连锁 → 破防 → 讨伐成功
    yield* this.until(on('battle')); const B = a.scenes.battle; yield* this.to(1320, 1010, .8); yield* this.until(() => B.ph === 'fight'); yield .35; yield* this.click('k0', .35, .5, .45); yield 1.25; yield* this.click('k2', .32, .5, .45); yield 1.5; yield* this.click('k1', .3, .5, .45); yield 1.35; yield* this.click('k3', .32, .5, .45);
    yield* this.until(() => B.ph === 'link'); yield 1.75; yield* this.click('k0', .4, .5, .45); yield 1.0; yield* this.click('k1', .3, .5, .45); yield* this.until(() => B.ph === 'over'); yield 1.7; yield* this.hover('kr', .7, .5, .45); yield* this.until(() => B.pt >= 3.2 && B.lead.og >= 100); yield* this.press(); yield* this.to(1830, 1010, .5);
    // 结算：评价、经验、宝箱
    yield* this.until(on('result')); const R = a.scenes.result; yield* this.until(() => R.done); yield .35; yield* this.hover('o0', .7, .45); yield .35; yield* this.hover('o1', .45, .45); yield 60;
  }
}
