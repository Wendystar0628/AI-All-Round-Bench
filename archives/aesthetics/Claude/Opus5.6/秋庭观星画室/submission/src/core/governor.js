// 按显卡实际用时微调渲染分辨率：跟不上刷新时逐级降低，有富余时再升回来
export class Governor {
  constructor(gl) { this.gl = gl; this.k = 1; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.q = null; this.live = false; this.n = 0; this.S = []; this.hold = 0; }
  begin() { const { gl, x } = this; if (!x || this.q || this.n++ % 6) return; this.q = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, this.q); this.live = true; }
  end() {
    const { gl, x } = this; if (this.live) { gl.endQuery(x.TIME_ELAPSED_EXT); this.live = false; return; } if (!this.q || !gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) return;
    const bad = gl.getParameter(x.GPU_DISJOINT_EXT), ms = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(this.q); this.q = null; if (bad) return; this.S.push(ms); if (this.S.length < 9) return;
    const m = (this.ms = this.S.sort((a, b) => a - b)[4]); this.S = []; if (this.hold > 0) { this.hold--; return; }
    if (m > 15 && this.k > 0.55) { this.k = Math.max(0.55, this.k * Math.max(0.75, Math.sqrt(13 / m))); this.hold = 2; } else if (m < 7.5 && this.k < 1) { this.k = Math.min(1, this.k * 1.12); this.hold = 6; }
  }
}
