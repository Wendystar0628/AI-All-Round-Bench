// 每个网址由 scripts/routes.mjs 用 src/pages/<类>/page.js 和数据生成。
// 站内根路径取 ONESHOT_SITE_BASE，数据目录取 ONESHOT_SITE_DATA_DIR（website/README.md「站点项目契约」）。
import { defineConfig } from 'vite';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { routePlugin } from './scripts/routes.mjs';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command }) => {
  const base = process.env.ONESHOT_SITE_BASE?.trim();
  if (!base && command === 'build') throw new Error('ONESHOT_SITE_BASE 没有设置：构建须给出站内根路径（如 /decathlonhard/），由 website/tools/publish.py 传入');
  return {
    root,
    base: base || '/',
    appType: 'mpa',
    plugins: [routePlugin({ root })],
    server: { port: 5198 },
    build: { outDir: 'dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
  };
});
