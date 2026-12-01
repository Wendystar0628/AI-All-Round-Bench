import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let code = fs.readFileSync(path.join(root, 'src/fixtures.js'), 'utf8');
code = code.replace(/^import .*?;\r?\n/m, '').replace(/export const /g, 'const ').replace(/export class /g, 'class ');
code += '\nexport { DEFAULT_SCENE, SAMPLE_WORKBOOK, KERNEL_SOURCE, FLIGHT_CONTROL_SOURCE, PROGRAMS };\n';
const fixtures = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const out = path.join(root, 'fixtures');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'sample.sheet'), JSON.stringify(fixtures.SAMPLE_WORKBOOK, null, 2));
fs.writeFileSync(path.join(out, 'helicopter-24.scene'), JSON.stringify(fixtures.DEFAULT_SCENE, null, 2));
fs.writeFileSync(path.join(out, 'kernel.os'), fixtures.KERNEL_SOURCE);
fs.writeFileSync(path.join(out, 'flight-control.os'), fixtures.FLIGHT_CONTROL_SOURCE);
fs.mkdirSync(path.join(out, 'programs'), { recursive: true });
for (const [name, source] of Object.entries(fixtures.PROGRAMS)) fs.writeFileSync(path.join(out, 'programs', name), source);
console.log('fixtures exported');
