// 声音：解码整首歌，按采样精度从任意时刻起播；导出为 WAV。
import { DUR } from './core/time.js';
const URL_MP3 = ['素材', '音乐', 'hibana_reloaded.mp3'].map(encodeURIComponent).join('/');
let raw = null;
const bytes = async () => (raw ||= await (await fetch(URL_MP3)).arrayBuffer()).slice(0);
export class Player {
  constructor() { this.ctx = null; this.buf = null; this.src = null; this.pos = 0; this.playing = false; this.vol = 1; }
  async load() { const o = new OfflineAudioContext(2, 1, 48000); this.buf = await o.decodeAudioData(await bytes()); }
  _ctx() { if (!this.ctx) { this.ctx = new AudioContext({ latencyHint: 'interactive' }); this.gain = this.ctx.createGain(); this.gain.gain.value = this.vol; this.gain.connect(this.ctx.destination); } return this.ctx; }
  setVolume(v) { this.vol = v; if (this.gain) this.gain.gain.setTargetAtTime(v, this.ctx.currentTime, .012); }
  _start(at) { const c = this._ctx(); this._stop(); const s = c.createBufferSource(); s.buffer = this.buf; s.connect(this.gain); this.t0 = c.currentTime + .02; s.start(this.t0, Math.min(at, this.buf.duration)); this.src = s; this.from = at; }
  _stop() { if (this.src) { try { this.src.stop(); } catch { } this.src.disconnect(); this.src = null; } }
  async play() { const c = this._ctx(); if (c.state !== 'running') await c.resume(); if (this.pos >= DUR - .02) this.pos = 0; this._start(this.pos); this.playing = true; }
  pause() { this.pos = this.time(); this._stop(); this.playing = false; }
  seek(t) { this.pos = Math.max(0, Math.min(DUR, t)); if (this.playing) this._start(this.pos); }
  time() { if (!this.playing) return this.pos; const lat = this.ctx.outputLatency || this.ctx.baseLatency || 0; return Math.max(this.from, Math.min(DUR, this.from + this.ctx.currentTime - this.t0 - lat)); }
}
/** 全片立体声 WAV（16 bit / 44.1 kHz），长度与画面完全一致 */
export async function wavBlob() {
  const sr = 44100, n = Math.round(DUR * sr), b = await new OfflineAudioContext(2, 1, sr).decodeAudioData(await bytes()), L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L;
  const d = new DataView(new ArrayBuffer(44 + n * 4)), w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, sr, true); d.setUint32(28, sr * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, n * 4, true);
  const q = v => { v = Math.max(-1, Math.min(1, v || 0)); return v < 0 ? v * 32768 : v * 32767; };
  for (let i = 0, o = 44; i < n; i++, o += 4) { d.setInt16(o, q(L[i]), true); d.setInt16(o + 2, q(R[i]), true); }
  return new Blob([d.buffer], { type: 'audio/wav' });
}
