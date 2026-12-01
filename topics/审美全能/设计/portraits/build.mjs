// 给网站预渲进光立绘（质感贯穿方案 1.4、4.1）：网页没法逐像素进光，就用视频模板的进光部件 VX.ae.relight 在各盏灯下预先渲好，网站只放成品图。
//   选手（观测者页、型号页）站在那轮日前：灯 sun，立绘取「设计师」身份的默认那张，文件 players/<型号 id>.webp；
//   评委（评委页）各在自己的灯下：立绘取「评委」身份的默认那张，文件 judges/<评委 id>.webp。立绘都经取立绘函数（videos/engine/portraits.mjs）拿。
//   每张按原图大小渲，下半身化进雾里（透明；不是全身的立绘按头部框起雾，见 render.html），不带场景的暗角。portraits.json 按型号 id、评委 id 记每张的来源（身份/格/图）、灯和尺寸，
//   网站的同步脚本照它取。还没有默认立绘的型号跳过（网站上用数据里的立绘或小吊星）。
// 运行：node topics/审美全能/设计/portraits/build.mjs（参测的型号、评委登记、立绘清单、进光参数变了就重跑）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../../../../videos/engine/browser.mjs';
import { portrait } from '../../../../videos/engine/portraits.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../../..');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^﻿/, ''));
const models = read('models.json'), entries = Object.keys(read('topics/审美全能/参测.json'));
const judges = read('videos/topics/aesthetics/judges/judges.json').judges;

const job = (kind, role, id, light) => {
  const p = portrait(role, id);
  if (!p) console.log(`${role}/${id} 没有默认立绘，跳过`);
  return p && { kind, id, light, p, from: `${role}/${id}/${p.file}` };
};
const jobs = [
  ...entries.map(key => {
    const m = models.find(x => x.key === key);
    if (!m) throw Error('型号登记里没有这个参测型号：' + key);
    return job('players', '设计师', m.id, 'sun');
  }),
  ...judges.map(j => job('judges', '评委', j.id, j.id)),
].filter(Boolean);

const b = await launch({ entry: path.join(HERE, 'render.html'), width: 1920, height: 1080, ready: 'window.renderPortrait' });
const manifest = { note: '进光立绘（build.mjs 生成，不手改）', players: {}, judges: {} };
try {
  for (const k of ['players', 'judges']) fs.mkdirSync(path.join(HERE, k), { recursive: true });
  for (const j of jobs) {
    const r = await b.page.evaluate(`window.renderPortrait(${JSON.stringify(j.p.url)}, ${JSON.stringify(j.light)}, ${JSON.stringify(j.p)})`);
    const file = `${j.kind}/${j.id}.webp`;
    fs.writeFileSync(path.join(HERE, file), Buffer.from(r.data.split(',')[1], 'base64'));
    manifest[j.kind][j.id] = { file, portrait: j.from, light: j.light, w: r.w, h: r.h };
    console.log(`${file}  ${r.w}×${r.h}  灯 ${j.light}  ${j.from}`);
  }
  fs.writeFileSync(path.join(HERE, 'portraits.json'), JSON.stringify(manifest, null, 1) + '\n');
} finally {
  await b.close();
}
