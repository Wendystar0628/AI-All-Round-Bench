// 左下角记录仪：果冻顶面高度 / 平均水位随时间的曲线
export class Gauge {
  constructor(cv, title, val) { this.cv = cv; this.c = cv.getContext('2d'); this.title = title; this.val = val; this.d = []; this.span = 6; }
  reset() { this.d = []; this.val.textContent = '—'; this.c.clearRect(0, 0, this.cv.width, this.cv.height); }
  push(t, v, o) {
    if (!Number.isFinite(v)) return; if (this.d.length && t < this.d[this.d.length - 1][0]) this.d = []; this.d.push([t, v]); while (this.d.length && this.d[0][0] < t - this.span) this.d.shift();
    this.title.textContent = o.title; this.val.textContent = v.toFixed(1) + ' ' + o.unit; const { c, cv } = this, W = cv.width, H = cv.height, y = (x) => H - 6 - (Math.min(o.hi, Math.max(o.lo, x)) - o.lo) / (o.hi - o.lo) * (H - 14), x = (q) => W - 4 - (t - q) / this.span * (W - 8);
    c.clearRect(0, 0, W, H); c.lineWidth = 1; c.strokeStyle = 'rgba(190,212,222,.16)'; c.beginPath(); for (let s = Math.ceil(t - this.span); s <= t; s++) { c.moveTo(x(s), 0); c.lineTo(x(s), H); } c.stroke();
    c.strokeStyle = 'rgba(190,212,222,.55)'; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(0, y(o.base)); c.lineTo(W, y(o.base)); c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#ff7a4d'; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath(); this.d.forEach(([a, b], i) => (i ? c.lineTo(x(a), y(b)) : c.moveTo(x(a), y(b)))); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x(t), y(v), 4.5, 0, 7); c.fill();
  }
}
