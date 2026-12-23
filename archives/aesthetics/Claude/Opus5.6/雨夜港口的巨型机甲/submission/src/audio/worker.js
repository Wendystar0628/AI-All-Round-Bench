// 在后台线程里合成声音素材，不占用画面线程
import { JOBS } from './synth.js';
onmessage = e => { const ch = JOBS[e.data](); postMessage({ name: e.data, ch }, ch.map(c => c.buffer)); };
