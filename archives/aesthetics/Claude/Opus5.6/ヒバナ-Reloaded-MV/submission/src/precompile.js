// 并行预编译：把全片用到的着色器程序（assets/shaders.bin，按片中首次出现排序）一次性交给显卡驱动的后台线程编译；
// 之后引擎要建程序时，按源码直接领用编译好的程序对象，不再等第二次编译。
// 清单缺失、过期或浏览器不支持并行编译都不影响画面，只是首次加载会慢一些。
export async function precompile(gl, url, progress = () => {}) {
  const none = { until: async () => {}, done: Promise.resolve(0) }, ext = gl.getExtension('KHR_parallel_shader_compile'); if (!ext || typeof DecompressionStream === 'undefined') return none;
  let m; try { const r = await fetch(url); if (!r.ok) return none; m = JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()); } catch { return none; }
  const P = WebGL2RenderingContext.prototype, isV = new Set(m.p.map(p => p[0])), sh = new Array(m.s.length), pool = new Map(), keyOf = (v, f, a) => [v, f, ...a.map(x => x.join(':'))].join('\u0001');
  const shader = i => { if (!sh[i]) { const x = sh[i] = P.createShader.call(gl, isV.has(i) ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER); P.shaderSource.call(gl, x, m.s[i]); P.compileShader.call(gl, x); } return sh[i]; };
  const link = it => { const p = P.createProgram.call(gl); P.attachShader.call(gl, p, shader(it.v)); P.attachShader.call(gl, p, shader(it.f)); for (const [i, n] of it.a) P.bindAttribLocation.call(gl, p, i, n); P.linkProgram.call(gl, p); return p; };
  const items = m.p.map(([v, f, a = [], n = 1, k = 0]) => ({ v, f, a, n, k, q: [], first: null }));
  for (const it of items) pool.set(keyOf(m.s[it.v], m.s[it.f], it.a), it);

  // ---- 领用：引擎照常 createProgram / shaderSource / linkProgram，源码对得上就换成编译好的那一个 ----
  const src = new WeakMap(), att = new WeakMap(), bnd = new WeakMap(), sent = new WeakSet(), alias = new WeakMap(), R = p => p && alias.get(p) || p;
  const send = s => { if (sent.has(s) || !src.has(s)) return; sent.add(s); P.shaderSource.call(gl, s, src.get(s)); P.compileShader.call(gl, s); };
  gl.shaderSource = (s, t) => { src.set(s, t); sent.delete(s); }; gl.compileShader = () => {};
  gl.getShaderParameter = (s, q) => { send(s); return P.getShaderParameter.call(gl, s, q); }; gl.getShaderInfoLog = s => { send(s); return P.getShaderInfoLog.call(gl, s); };
  gl.attachShader = (p, s) => { att.has(p) || att.set(p, []); att.get(p).push(s); }; gl.bindAttribLocation = (p, i, n) => { bnd.has(p) || bnd.set(p, []); bnd.get(p).push([i, n]); };
  gl.linkProgram = p => {
    const S = att.get(p) || [], B = bnd.get(p) || [], it = S.length === 2 && pool.get(keyOf(src.get(S[0]), src.get(S[1]), B)), q = it && it.q.shift();
    if (q) { alias.set(p, q); return; }
    for (const s of S) { send(s); P.attachShader.call(gl, p, s); } for (const [i, n] of B) P.bindAttribLocation.call(gl, p, i, n); P.linkProgram.call(gl, p);
  };
  for (const n of ['useProgram', 'getProgramParameter', 'getProgramInfoLog', 'getUniformLocation', 'getAttribLocation', 'getActiveUniform', 'getActiveAttrib', 'getActiveUniforms', 'getActiveUniformBlockName', 'getActiveUniformBlockParameter', 'getUniformBlockIndex', 'getUniformIndices', 'getUniform', 'uniformBlockBinding', 'getFragDataLocation', 'validateProgram']) { const f = P[n]; gl[n] = (p, ...a) => f.call(gl, R(p), ...a); }
  gl.deleteProgram = p => { const q = alias.get(p); if (q) { alias.delete(p); P.deleteProgram.call(gl, q); } P.deleteProgram.call(gl, p); };

  // ---- 按片中顺序送编，谁先用谁先好 ----
  const wait = []; let next = 0, ok = 0; const last = Math.max(0, ...items.map(i => i.k)), left = new Uint32Array(last + 2); for (const it of items) left[it.k]++;
  let front = -1; const advance = () => { while (front < last && !left[front + 1]) front++; for (let i = wait.length; i--;) if (wait[i][0] <= front || front >= last) wait.splice(i, 1)[0][1](); };
  const done = (async () => {
    const T = performance.now(), live = new Set(); let sentAll = false;
    while (!sentAll || live.size) {
      const n0 = performance.now(); while (next < items.length && performance.now() - n0 < 6) { const it = items[next++]; it.first = link(it); it.q.push(it.first); live.add(it); } if (next >= items.length && !sentAll) { sentAll = true; gl.flush(); }
      for (const it of live) { if (P.getProgramParameter.call(gl, it.first, ext.COMPLETION_STATUS_KHR) !== false) { live.delete(it); ok++; left[it.k]--; if (it.n > 1) { P.getProgramParameter.call(gl, it.first, gl.LINK_STATUS); for (let i = 1; i < it.n; i++) it.q.push(link(it)); } } if (performance.now() - n0 > 9) break; }
      advance(); progress(ok / items.length); if (performance.now() - T > 90000) break; await new Promise(r => setTimeout(r, 8));
    }
    front = last; advance(); for (const s of sh) if (s) P.deleteShader.call(gl, s); return ok;
  })();
  return { done, until: k => k <= front ? Promise.resolve() : new Promise(r => { wait.push([Math.min(k, last), r]); }) };
}
