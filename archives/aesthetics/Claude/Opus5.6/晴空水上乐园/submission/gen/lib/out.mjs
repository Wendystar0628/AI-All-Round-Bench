import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ASSETS = path.join(ROOT, 'assets');
export function writeGz(name, typed) { const b = zlib.gzipSync(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), { level: 7 }); fs.writeFileSync(path.join(ASSETS, name), b); return b.length; }
export function writeJson(name, o) { const s = JSON.stringify(o); fs.writeFileSync(path.join(ASSETS, name), s); return s.length; }
