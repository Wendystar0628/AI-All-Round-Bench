// 厂商图标：assets/厂商图标/mark/ -> public/logos/<名>.svg，一个厂商一个文件。
// 有彩色版的取彩色版，没有的把单色版涂成墨色。页面一律用 <img>，见 src/core/names.js。
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const INK = '#16223A';
const site = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(site, '../../../assets/厂商图标/mark');
const out = join(site, 'public/logos');
if (!existsSync(src)) {
  console.error(`[sync] 素材目录不存在：${src}`);
  process.exit(1);
}
mkdirSync(out, { recursive: true });

const files = readdirSync(src).filter((f) => f.endsWith('.svg'));
const names = files.filter((f) => !f.endsWith('-color.svg'));
let changed = 0;
for (const name of names) {
  const colour = name.replace('.svg', '-color.svg');
  const text = files.includes(colour)
    ? readFileSync(join(src, colour), 'utf8')
    : readFileSync(join(src, name), 'utf8').replaceAll('currentColor', INK);
  const to = join(out, name);
  if (existsSync(to) && readFileSync(to, 'utf8') === text) continue;
  writeFileSync(to, text);
  changed++;
}
for (const f of readdirSync(out)) if (!names.includes(f)) rmSync(join(out, f), { recursive: true, force: true });
console.log(`[sync] 厂商图标 ${names.length} 个，更新 ${changed} 个`);
