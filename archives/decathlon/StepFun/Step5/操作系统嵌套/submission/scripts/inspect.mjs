import { chromium } from 'playwright-core';
import fs from 'node:fs';

const browser = await chromium.connectOverCDP('http://127.0.0.1:18104');
const context = browser.contexts()[0];
const page = context.pages()[0];
page.on('console', (msg) => console.log('CONSOLE', msg.type(), msg.text()));
page.on('pageerror', (err) => console.log('PAGEERROR', err.stack || err.message));
await page.waitForFunction(() => !!window.bench, null, { timeout: 15000 });
await page.evaluate(() => window.bench.ready());
console.log('BENCH', JSON.stringify(await page.evaluate(() => window.bench.inspect()), null, 2));
console.log('BODY', (await page.locator('body').innerText()).slice(0, 1200));
const shot = 'C:/Users/AIAgent/AppData/Local/Temp/nested-os-shot-1.png';
await page.screenshot({ path: shot });
console.log('SHOT', shot, fs.statSync(shot).size);
await browser.close();
