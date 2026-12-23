// 贪心合面 + 逐顶点环境光遮蔽。每个四边形打包成 3 个 uint32：
//  w0: x(9) | z(9)<<9 | y(10)<<18 | 朝向(3)<<28      朝向 0..5 = +x -x +y -y +z -z
//  w1: 宽-1(4) | 高-1(4)<<4 | 材质(10)<<8 | AO 四角(2×4)<<18
//  w2: 平滑法线（八面体 8+8）
import { ISGLASS, ISTHIN } from '../../shared/palette.js';
const S = 16, P = S + 2, P2 = P * P;
const idx = (x, y, z) => (x + 1) + P * ((y + 1) + P * (z + 1));
const AX = [[0, 2, 1], [0, 2, 1], [1, 0, 2], [1, 0, 2], [2, 0, 1], [2, 0, 1]]; // [法线轴, u 轴, v 轴]
const SGN = [1, -1, 1, -1, 1, -1];
const STR = [1, P, P2];
export const FOREIGN = 0xffff; // 另一套网格里的实心体素：只遮挡，不出面

const unpackN = p => { let u = ((p >> 8) - 128) / 127, v = ((p & 255) - 128) / 127, y = 1 - Math.abs(u) - Math.abs(v); if (y < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), b = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; v = b; } return [u, y, v]; };

const M = new Uint16Array(P * P * P), N = new Uint16Array(P * P * P), OC = new Uint8Array(P * P * P);
const maskM = new Uint16Array(S * S), maskA = new Uint8Array(S * S), maskN = new Uint16Array(S * S);

// load(M,N) 填好 18³ 邻域；emit(glass, x,y,z,dir,w,h,mat,ao,nrm)
export function meshBlock(load, emit) {
  if (!load(M, N)) return;
  for (let i = 0; i < M.length; i++) OC[i] = M[i] !== 0 && !ISGLASS[M[i]] && !ISTHIN[M[i]] ? 1 : 0;
  const p = [0, 0, 0];
  for (let d = 0; d < 6; d++) {
    const [an, au, av] = AX[d], sn = SGN[d] * STR[an], su = STR[au], sv = STR[av];
    for (let s = 0; s < S; s++) {
      let any = false; p[an] = s;
      for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
        p[au] = u; p[av] = v; const i = idx(p[0], p[1], p[2]), m = M[i], o = v * S + u; maskM[o] = 0;
        if (m === 0 || m === FOREIGN) continue; const q = M[i + sn], g = ISGLASS[m];
        if (q !== 0 && (g || !ISGLASS[q])) continue;
        const n = N[i]; if (g && n) { const w = unpackN(n); if (w[an] * SGN[d] < 0.12) continue; }
        const b = i + sn, a0 = OC[b - su], a1 = OC[b + su], b0 = OC[b - sv], b1 = OC[b + sv];
        const c00 = a0 && b0 ? 0 : 3 - a0 - b0 - OC[b - su - sv], c10 = a1 && b0 ? 0 : 3 - a1 - b0 - OC[b + su - sv], c01 = a0 && b1 ? 0 : 3 - a0 - b1 - OC[b - su + sv], c11 = a1 && b1 ? 0 : 3 - a1 - b1 - OC[b + su + sv];
        maskM[o] = m; maskA[o] = c00 | (c10 << 2) | (c01 << 4) | (c11 << 6); maskN[o] = n; any = true;
      }
      if (!any) continue;
      for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) {
        const o = v * S + u, m = maskM[o]; if (!m) continue; const a = maskA[o], n = maskN[o];
        const c00 = a & 3, c10 = (a >> 2) & 3, c01 = (a >> 4) & 3, c11 = a >> 6;
        let w = 1, h = 1;
        if (c00 === c10 && c01 === c11) while (u + w < S && maskM[o + w] === m && maskA[o + w] === a && maskN[o + w] === n) w++;
        if (c00 === c01 && c10 === c11) { ext: while (v + h < S) { const r = o + h * S; for (let k = 0; k < w; k++) if (maskM[r + k] !== m || maskA[r + k] !== a || maskN[r + k] !== n) break ext; h++; } }
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) maskM[o + y * S + x] = 0;
        p[au] = u; p[av] = v; emit(ISGLASS[m], p[0], p[1], p[2], d, w, h, m, a, n);
      }
    }
  }
}
export const pack = (x, y, z, d, w, h, m, a, n) => [(x | (z << 9) | (y << 18) | (d << 28)) >>> 0, ((w - 1) | ((h - 1) << 4) | (m << 8) | (a << 18)) >>> 0, n];

// 大世界：处理一批区块。other = 另一套网格（细网格传入粗网格，用于遮挡）
export function meshChunks(grid, list, tileVox, other = null) {
  const out = new Map(), T = tileVox, r = other ? Math.round(other.vs / grid.vs) : 1;
  const put = (key, g, rec) => { const k = key + (g ? 'g' : 's'); let a = out.get(k); if (!a) out.set(k, a = []); a.push(rec[0], rec[1], rec[2]); };
  for (const ci of list) {
    const c = grid.table[ci]; if (c < 0) continue;
    const a = ci % grid.n[0], b = Math.floor(ci / grid.n[0]) % grid.n[1], d = Math.floor(ci / (grid.n[0] * grid.n[1])), X = grid.o[0] + a * S, Y = grid.o[1] + b * S, Z = grid.o[2] + d * S;
    const base = c * 4096; let any = false; for (let i = 0; i < 4096; i++) if (grid.data[base + i]) { any = true; break; } if (!any) continue;
    const tx = Math.floor((X - grid.o[0]) / T), tz = Math.floor((Z - grid.o[2]) / T), key = tx + ',' + tz, ox = tx * T + grid.o[0], oz = tz * T + grid.o[2];
    meshBlock((M, N) => {
      for (let z = -1; z <= S; z++) for (let y = -1; y <= S; y++) for (let x = -1; x <= S; x++) {
        const i = idx(x, y, z); let m, n = 0;
        if (x >= 0 && y >= 0 && z >= 0 && x < S && y < S && z < S) { const k = base + (x | (y << 4) | (z << 8)); m = grid.data[k]; n = grid.nrm[k]; } else m = grid.get(X + x, Y + y, Z + z);
        if (other && m === 0) { const q = other.get(Math.floor((X + x) / r), Math.floor((Y + y) / r), Math.floor((Z + z) / r)); if (q && !ISGLASS[q]) m = FOREIGN; }
        M[i] = m; N[i] = n;
      } return true;
    }, (g, x, y, z, dir, w, h, m, ao, n) => put(key, g, pack(X + x - ox, Y + y - grid.o[1], Z + z - oz, dir, w, h, m, ao, n)));
  }
  return out;
}

// 小模型 → { solid:Uint32Array, glass:Uint32Array }，坐标相对模型原点 o
export function meshModel(mod) {
  const A = [], B = [], [sx, sy, sz] = mod.d;
  for (let bz = 0; bz < sz; bz += S) for (let by = 0; by < sy; by += S) for (let bx = 0; bx < sx; bx += S) meshBlock((M, N) => {
    let any = false; for (let z = -1; z <= S; z++) for (let y = -1; y <= S; y++) for (let x = -1; x <= S; x++) { const i = idx(x, y, z), X = mod.o[0] + bx + x, Y = mod.o[1] + by + y, Z = mod.o[2] + bz + z; M[i] = mod.get(X, Y, Z); N[i] = mod.getN(X, Y, Z); if (M[i]) any = true; } return any;
  }, (g, x, y, z, d, w, h, m, ao, n) => { (g ? B : A).push(...pack(bx + x, by + y, bz + z, d, w, h, m, ao, n)); });
  return { solid: new Uint32Array(A), glass: new Uint32Array(B) };
}
