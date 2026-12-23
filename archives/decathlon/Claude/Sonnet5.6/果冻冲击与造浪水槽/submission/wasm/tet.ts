// SIMD kernel for the coupled stable Neo-Hookean XPBD solve (AssemblyScript).
// Build:  npx asc wasm/tet.ts -o wasm/tet.wasm -O3 --noAssert --runtime stub --enable simd
//
// Memory is laid out by the JavaScript side:
//   x, p : f32x4 per vertex  (x, y, z, inverse mass)
//   batch: 4 vertex-disjoint tetrahedra, 320 bytes
//          i32x4 v0..v3 (byte offsets), f32x4 q0..q8 (inverse rest matrix),
//          f32x4 cD, cH, gamma, tau, then padding

const BATCH: i32 = 320;

export function solve(xPtr: usize, pPtr: usize, batchPtr: usize, nBatches: i32, reverse: i32, idt2: f32, idt: f32): void {
  const vIdt2 = f32x4.splat(idt2);
  const vIdt = f32x4.splat(idt);
  const eps = f32x4.splat(1e-12);
  const one = f32x4.splat(1.0);
  const bulkDamp = f32x4.splat(0.12);

  for (let n: i32 = 0; n < nBatches; n++) {
    const b: usize = batchPtr + <usize>((reverse ? nBatches - 1 - n : n) * BATCH);

    // vertex byte offsets, one array per lane
    const a0: usize = <usize>load<i32>(b, 0), a1: usize = <usize>load<i32>(b, 4), a2: usize = <usize>load<i32>(b, 8), a3: usize = <usize>load<i32>(b, 12);
    const b0: usize = <usize>load<i32>(b, 16), b1: usize = <usize>load<i32>(b, 20), b2: usize = <usize>load<i32>(b, 24), b3: usize = <usize>load<i32>(b, 28);
    const c0: usize = <usize>load<i32>(b, 32), c1: usize = <usize>load<i32>(b, 36), c2: usize = <usize>load<i32>(b, 40), c3: usize = <usize>load<i32>(b, 44);
    const d0: usize = <usize>load<i32>(b, 48), d1: usize = <usize>load<i32>(b, 52), d2: usize = <usize>load<i32>(b, 56), d3: usize = <usize>load<i32>(b, 60);

    // gather positions and transpose to structure-of-arrays
    let r0 = v128.load(xPtr + a0), r1 = v128.load(xPtr + a1), r2 = v128.load(xPtr + a2), r3 = v128.load(xPtr + a3);
    let t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5), t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    let t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7), t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const Ax = v128.shuffle<f32>(t0, t1, 0, 1, 4, 5), Ay = v128.shuffle<f32>(t0, t1, 2, 3, 6, 7);
    const Az = v128.shuffle<f32>(t2, t3, 0, 1, 4, 5), Aw = v128.shuffle<f32>(t2, t3, 2, 3, 6, 7);
    r0 = v128.load(xPtr + b0); r1 = v128.load(xPtr + b1); r2 = v128.load(xPtr + b2); r3 = v128.load(xPtr + b3);
    t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5); t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7); t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const Bx = v128.shuffle<f32>(t0, t1, 0, 1, 4, 5), By = v128.shuffle<f32>(t0, t1, 2, 3, 6, 7);
    const Bz = v128.shuffle<f32>(t2, t3, 0, 1, 4, 5), Bw = v128.shuffle<f32>(t2, t3, 2, 3, 6, 7);
    r0 = v128.load(xPtr + c0); r1 = v128.load(xPtr + c1); r2 = v128.load(xPtr + c2); r3 = v128.load(xPtr + c3);
    t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5); t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7); t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const Cx = v128.shuffle<f32>(t0, t1, 0, 1, 4, 5), Cy = v128.shuffle<f32>(t0, t1, 2, 3, 6, 7);
    const Cz = v128.shuffle<f32>(t2, t3, 0, 1, 4, 5), Cw = v128.shuffle<f32>(t2, t3, 2, 3, 6, 7);
    r0 = v128.load(xPtr + d0); r1 = v128.load(xPtr + d1); r2 = v128.load(xPtr + d2); r3 = v128.load(xPtr + d3);
    t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5); t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7); t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const Dx = v128.shuffle<f32>(t0, t1, 0, 1, 4, 5), Dy = v128.shuffle<f32>(t0, t1, 2, 3, 6, 7);
    const Dz = v128.shuffle<f32>(t2, t3, 0, 1, 4, 5), Dw = v128.shuffle<f32>(t2, t3, 2, 3, 6, 7);

    const q0 = v128.load(b, 64), q1 = v128.load(b, 80), q2 = v128.load(b, 96);
    const q3 = v128.load(b, 112), q4 = v128.load(b, 128), q5 = v128.load(b, 144);
    const q6 = v128.load(b, 160), q7 = v128.load(b, 176), q8 = v128.load(b, 192);

    // edge matrix
    const e00 = f32x4.sub(Bx, Ax), e10 = f32x4.sub(By, Ay), e20 = f32x4.sub(Bz, Az);
    const e01 = f32x4.sub(Cx, Ax), e11 = f32x4.sub(Cy, Ay), e21 = f32x4.sub(Cz, Az);
    const e02 = f32x4.sub(Dx, Ax), e12 = f32x4.sub(Dy, Ay), e22 = f32x4.sub(Dz, Az);

    // deformation gradient F = Ds * Q
    const f00 = f32x4.add(f32x4.add(f32x4.mul(e00, q0), f32x4.mul(e01, q3)), f32x4.mul(e02, q6));
    const f01 = f32x4.add(f32x4.add(f32x4.mul(e00, q1), f32x4.mul(e01, q4)), f32x4.mul(e02, q7));
    const f02 = f32x4.add(f32x4.add(f32x4.mul(e00, q2), f32x4.mul(e01, q5)), f32x4.mul(e02, q8));
    const f10 = f32x4.add(f32x4.add(f32x4.mul(e10, q0), f32x4.mul(e11, q3)), f32x4.mul(e12, q6));
    const f11 = f32x4.add(f32x4.add(f32x4.mul(e10, q1), f32x4.mul(e11, q4)), f32x4.mul(e12, q7));
    const f12 = f32x4.add(f32x4.add(f32x4.mul(e10, q2), f32x4.mul(e11, q5)), f32x4.mul(e12, q8));
    const f20 = f32x4.add(f32x4.add(f32x4.mul(e20, q0), f32x4.mul(e21, q3)), f32x4.mul(e22, q6));
    const f21 = f32x4.add(f32x4.add(f32x4.mul(e20, q1), f32x4.mul(e21, q4)), f32x4.mul(e22, q7));
    const f22 = f32x4.add(f32x4.add(f32x4.mul(e20, q2), f32x4.mul(e21, q5)), f32x4.mul(e22, q8));

    let r2sum = f32x4.add(f32x4.add(f32x4.mul(f00, f00), f32x4.mul(f01, f01)), f32x4.mul(f02, f02));
    r2sum = f32x4.add(r2sum, f32x4.add(f32x4.add(f32x4.mul(f10, f10), f32x4.mul(f11, f11)), f32x4.mul(f12, f12)));
    r2sum = f32x4.add(r2sum, f32x4.add(f32x4.add(f32x4.mul(f20, f20), f32x4.mul(f21, f21)), f32x4.mul(f22, f22)));
    const r = f32x4.sqrt(f32x4.max(r2sum, eps));
    const ir = f32x4.div(one, r);

    // cofactor matrix (gradient of det F)
    const k00 = f32x4.sub(f32x4.mul(f11, f22), f32x4.mul(f12, f21));
    const k01 = f32x4.sub(f32x4.mul(f12, f20), f32x4.mul(f10, f22));
    const k02 = f32x4.sub(f32x4.mul(f10, f21), f32x4.mul(f11, f20));
    const k10 = f32x4.sub(f32x4.mul(f02, f21), f32x4.mul(f01, f22));
    const k11 = f32x4.sub(f32x4.mul(f00, f22), f32x4.mul(f02, f20));
    const k12 = f32x4.sub(f32x4.mul(f01, f20), f32x4.mul(f00, f21));
    const k20 = f32x4.sub(f32x4.mul(f01, f12), f32x4.mul(f02, f11));
    const k21 = f32x4.sub(f32x4.mul(f02, f10), f32x4.mul(f00, f12));
    const k22 = f32x4.sub(f32x4.mul(f00, f11), f32x4.mul(f01, f10));
    const J = f32x4.add(f32x4.add(f32x4.mul(f00, k00), f32x4.mul(f01, k01)), f32x4.mul(f02, k02));

    // deviatoric gradients (vertices b, c, d; a = minus their sum)
    const bx = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f00, q0), f32x4.mul(f01, q1)), f32x4.mul(f02, q2)), ir);
    const by = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f10, q0), f32x4.mul(f11, q1)), f32x4.mul(f12, q2)), ir);
    const bz = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f20, q0), f32x4.mul(f21, q1)), f32x4.mul(f22, q2)), ir);
    const cx = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f00, q3), f32x4.mul(f01, q4)), f32x4.mul(f02, q5)), ir);
    const cy = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f10, q3), f32x4.mul(f11, q4)), f32x4.mul(f12, q5)), ir);
    const cz = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f20, q3), f32x4.mul(f21, q4)), f32x4.mul(f22, q5)), ir);
    const dx = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f00, q6), f32x4.mul(f01, q7)), f32x4.mul(f02, q8)), ir);
    const dy = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f10, q6), f32x4.mul(f11, q7)), f32x4.mul(f12, q8)), ir);
    const dz = f32x4.mul(f32x4.add(f32x4.add(f32x4.mul(f20, q6), f32x4.mul(f21, q7)), f32x4.mul(f22, q8)), ir);
    const ax = f32x4.neg(f32x4.add(f32x4.add(bx, cx), dx));
    const ay = f32x4.neg(f32x4.add(f32x4.add(by, cy), dy));
    const az = f32x4.neg(f32x4.add(f32x4.add(bz, cz), dz));

    // volume gradients
    const Bhx = f32x4.add(f32x4.add(f32x4.mul(k00, q0), f32x4.mul(k01, q1)), f32x4.mul(k02, q2));
    const Bhy = f32x4.add(f32x4.add(f32x4.mul(k10, q0), f32x4.mul(k11, q1)), f32x4.mul(k12, q2));
    const Bhz = f32x4.add(f32x4.add(f32x4.mul(k20, q0), f32x4.mul(k21, q1)), f32x4.mul(k22, q2));
    const Chx = f32x4.add(f32x4.add(f32x4.mul(k00, q3), f32x4.mul(k01, q4)), f32x4.mul(k02, q5));
    const Chy = f32x4.add(f32x4.add(f32x4.mul(k10, q3), f32x4.mul(k11, q4)), f32x4.mul(k12, q5));
    const Chz = f32x4.add(f32x4.add(f32x4.mul(k20, q3), f32x4.mul(k21, q4)), f32x4.mul(k22, q5));
    const Dhx = f32x4.add(f32x4.add(f32x4.mul(k00, q6), f32x4.mul(k01, q7)), f32x4.mul(k02, q8));
    const Dhy = f32x4.add(f32x4.add(f32x4.mul(k10, q6), f32x4.mul(k11, q7)), f32x4.mul(k12, q8));
    const Dhz = f32x4.add(f32x4.add(f32x4.mul(k20, q6), f32x4.mul(k21, q7)), f32x4.mul(k22, q8));
    const Ahx = f32x4.neg(f32x4.add(f32x4.add(Bhx, Chx), Dhx));
    const Ahy = f32x4.neg(f32x4.add(f32x4.add(Bhy, Chy), Dhy));
    const Ahz = f32x4.neg(f32x4.add(f32x4.add(Bhz, Chz), Dhz));

    const G11 = f32x4.add(
      f32x4.add(f32x4.mul(Aw, f32x4.add(f32x4.add(f32x4.mul(ax, ax), f32x4.mul(ay, ay)), f32x4.mul(az, az))),
        f32x4.mul(Bw, f32x4.add(f32x4.add(f32x4.mul(bx, bx), f32x4.mul(by, by)), f32x4.mul(bz, bz)))),
      f32x4.add(f32x4.mul(Cw, f32x4.add(f32x4.add(f32x4.mul(cx, cx), f32x4.mul(cy, cy)), f32x4.mul(cz, cz))),
        f32x4.mul(Dw, f32x4.add(f32x4.add(f32x4.mul(dx, dx), f32x4.mul(dy, dy)), f32x4.mul(dz, dz)))));
    const G22 = f32x4.add(
      f32x4.add(f32x4.mul(Aw, f32x4.add(f32x4.add(f32x4.mul(Ahx, Ahx), f32x4.mul(Ahy, Ahy)), f32x4.mul(Ahz, Ahz))),
        f32x4.mul(Bw, f32x4.add(f32x4.add(f32x4.mul(Bhx, Bhx), f32x4.mul(Bhy, Bhy)), f32x4.mul(Bhz, Bhz)))),
      f32x4.add(f32x4.mul(Cw, f32x4.add(f32x4.add(f32x4.mul(Chx, Chx), f32x4.mul(Chy, Chy)), f32x4.mul(Chz, Chz))),
        f32x4.mul(Dw, f32x4.add(f32x4.add(f32x4.mul(Dhx, Dhx), f32x4.mul(Dhy, Dhy)), f32x4.mul(Dhz, Dhz)))));
    const G12 = f32x4.add(
      f32x4.add(f32x4.mul(Aw, f32x4.add(f32x4.add(f32x4.mul(ax, Ahx), f32x4.mul(ay, Ahy)), f32x4.mul(az, Ahz))),
        f32x4.mul(Bw, f32x4.add(f32x4.add(f32x4.mul(bx, Bhx), f32x4.mul(by, Bhy)), f32x4.mul(bz, Bhz)))),
      f32x4.add(f32x4.mul(Cw, f32x4.add(f32x4.add(f32x4.mul(cx, Chx), f32x4.mul(cy, Chy)), f32x4.mul(cz, Chz))),
        f32x4.mul(Dw, f32x4.add(f32x4.add(f32x4.mul(dx, Dhx), f32x4.mul(dy, Dhy)), f32x4.mul(dz, Dhz)))));

    // damping: relative motion during this substep projected on the gradients
    r0 = v128.load(pPtr + a0); r1 = v128.load(pPtr + a1); r2 = v128.load(pPtr + a2); r3 = v128.load(pPtr + a3);
    t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5); t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7); t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const s0x = f32x4.sub(Ax, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)), s0y = f32x4.sub(Ay, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7)), s0z = f32x4.sub(Az, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5));
    r0 = v128.load(pPtr + b0); r1 = v128.load(pPtr + b1); r2 = v128.load(pPtr + b2); r3 = v128.load(pPtr + b3);
    t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5); t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7); t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const s1x = f32x4.sub(Bx, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)), s1y = f32x4.sub(By, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7)), s1z = f32x4.sub(Bz, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5));
    r0 = v128.load(pPtr + c0); r1 = v128.load(pPtr + c1); r2 = v128.load(pPtr + c2); r3 = v128.load(pPtr + c3);
    t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5); t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7); t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const s2x = f32x4.sub(Cx, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)), s2y = f32x4.sub(Cy, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7)), s2z = f32x4.sub(Cz, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5));
    r0 = v128.load(pPtr + d0); r1 = v128.load(pPtr + d1); r2 = v128.load(pPtr + d2); r3 = v128.load(pPtr + d3);
    t0 = v128.shuffle<f32>(r0, r1, 0, 4, 1, 5); t1 = v128.shuffle<f32>(r2, r3, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(r0, r1, 2, 6, 3, 7); t3 = v128.shuffle<f32>(r2, r3, 2, 6, 3, 7);
    const s3x = f32x4.sub(Dx, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)), s3y = f32x4.sub(Dy, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7)), s3z = f32x4.sub(Dz, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5));

    const dotD = f32x4.add(
      f32x4.add(f32x4.add(f32x4.add(f32x4.mul(ax, s0x), f32x4.mul(ay, s0y)), f32x4.mul(az, s0z)),
        f32x4.add(f32x4.add(f32x4.mul(bx, s1x), f32x4.mul(by, s1y)), f32x4.mul(bz, s1z))),
      f32x4.add(f32x4.add(f32x4.add(f32x4.mul(cx, s2x), f32x4.mul(cy, s2y)), f32x4.mul(cz, s2z)),
        f32x4.add(f32x4.add(f32x4.mul(dx, s3x), f32x4.mul(dy, s3y)), f32x4.mul(dz, s3z))));
    const dotH = f32x4.add(
      f32x4.add(f32x4.add(f32x4.add(f32x4.mul(Ahx, s0x), f32x4.mul(Ahy, s0y)), f32x4.mul(Ahz, s0z)),
        f32x4.add(f32x4.add(f32x4.mul(Bhx, s1x), f32x4.mul(Bhy, s1y)), f32x4.mul(Bhz, s1z))),
      f32x4.add(f32x4.add(f32x4.add(f32x4.mul(Chx, s2x), f32x4.mul(Chy, s2y)), f32x4.mul(Chz, s2z)),
        f32x4.add(f32x4.add(f32x4.mul(Dhx, s3x), f32x4.mul(Dhy, s3y)), f32x4.mul(Dhz, s3z))));

    const cD = f32x4.mul(v128.load(b, 208), vIdt2);
    const cH = f32x4.mul(v128.load(b, 224), vIdt2);
    const gam = v128.load(b, 240);
    const tau = f32x4.mul(v128.load(b, 256), vIdt);
    const tauH = f32x4.mul(tau, bulkDamp);

    const onePt = f32x4.add(one, tau), onePh = f32x4.add(one, tauH);
    const m11 = f32x4.add(f32x4.mul(onePt, G11), cD);
    const m12 = f32x4.mul(onePt, G12);
    const m21 = f32x4.mul(onePh, G12);
    const m22 = f32x4.add(f32x4.mul(onePh, G22), cH);
    const rhs1 = f32x4.neg(f32x4.add(r, f32x4.mul(tau, dotD)));
    const rhs2 = f32x4.neg(f32x4.add(f32x4.sub(J, gam), f32x4.mul(tauH, dotH)));
    let det = f32x4.sub(f32x4.mul(m11, m22), f32x4.mul(m12, m21));
    det = v128.bitselect(det, one, f32x4.gt(f32x4.abs(det), eps));
    const idet = f32x4.div(one, det);
    const l1 = f32x4.mul(f32x4.sub(f32x4.mul(rhs1, m22), f32x4.mul(m12, rhs2)), idet);
    const l2 = f32x4.mul(f32x4.sub(f32x4.mul(m11, rhs2), f32x4.mul(rhs1, m21)), idet);

    // scatter back (the fourth component keeps the inverse mass)
    const nAx = f32x4.add(Ax, f32x4.mul(Aw, f32x4.add(f32x4.mul(ax, l1), f32x4.mul(Ahx, l2))));
    const nAy = f32x4.add(Ay, f32x4.mul(Aw, f32x4.add(f32x4.mul(ay, l1), f32x4.mul(Ahy, l2))));
    const nAz = f32x4.add(Az, f32x4.mul(Aw, f32x4.add(f32x4.mul(az, l1), f32x4.mul(Ahz, l2))));
    t0 = v128.shuffle<f32>(nAx, nAy, 0, 4, 1, 5); t1 = v128.shuffle<f32>(nAz, Aw, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(nAx, nAy, 2, 6, 3, 7); t3 = v128.shuffle<f32>(nAz, Aw, 2, 6, 3, 7);
    v128.store(xPtr + a0, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)); v128.store(xPtr + a1, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7));
    v128.store(xPtr + a2, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5)); v128.store(xPtr + a3, v128.shuffle<f32>(t2, t3, 2, 3, 6, 7));

    const nBx = f32x4.add(Bx, f32x4.mul(Bw, f32x4.add(f32x4.mul(bx, l1), f32x4.mul(Bhx, l2))));
    const nBy = f32x4.add(By, f32x4.mul(Bw, f32x4.add(f32x4.mul(by, l1), f32x4.mul(Bhy, l2))));
    const nBz = f32x4.add(Bz, f32x4.mul(Bw, f32x4.add(f32x4.mul(bz, l1), f32x4.mul(Bhz, l2))));
    t0 = v128.shuffle<f32>(nBx, nBy, 0, 4, 1, 5); t1 = v128.shuffle<f32>(nBz, Bw, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(nBx, nBy, 2, 6, 3, 7); t3 = v128.shuffle<f32>(nBz, Bw, 2, 6, 3, 7);
    v128.store(xPtr + b0, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)); v128.store(xPtr + b1, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7));
    v128.store(xPtr + b2, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5)); v128.store(xPtr + b3, v128.shuffle<f32>(t2, t3, 2, 3, 6, 7));

    const nCx = f32x4.add(Cx, f32x4.mul(Cw, f32x4.add(f32x4.mul(cx, l1), f32x4.mul(Chx, l2))));
    const nCy = f32x4.add(Cy, f32x4.mul(Cw, f32x4.add(f32x4.mul(cy, l1), f32x4.mul(Chy, l2))));
    const nCz = f32x4.add(Cz, f32x4.mul(Cw, f32x4.add(f32x4.mul(cz, l1), f32x4.mul(Chz, l2))));
    t0 = v128.shuffle<f32>(nCx, nCy, 0, 4, 1, 5); t1 = v128.shuffle<f32>(nCz, Cw, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(nCx, nCy, 2, 6, 3, 7); t3 = v128.shuffle<f32>(nCz, Cw, 2, 6, 3, 7);
    v128.store(xPtr + c0, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)); v128.store(xPtr + c1, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7));
    v128.store(xPtr + c2, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5)); v128.store(xPtr + c3, v128.shuffle<f32>(t2, t3, 2, 3, 6, 7));

    const nDx = f32x4.add(Dx, f32x4.mul(Dw, f32x4.add(f32x4.mul(dx, l1), f32x4.mul(Dhx, l2))));
    const nDy = f32x4.add(Dy, f32x4.mul(Dw, f32x4.add(f32x4.mul(dy, l1), f32x4.mul(Dhy, l2))));
    const nDz = f32x4.add(Dz, f32x4.mul(Dw, f32x4.add(f32x4.mul(dz, l1), f32x4.mul(Dhz, l2))));
    t0 = v128.shuffle<f32>(nDx, nDy, 0, 4, 1, 5); t1 = v128.shuffle<f32>(nDz, Dw, 0, 4, 1, 5);
    t2 = v128.shuffle<f32>(nDx, nDy, 2, 6, 3, 7); t3 = v128.shuffle<f32>(nDz, Dw, 2, 6, 3, 7);
    v128.store(xPtr + d0, v128.shuffle<f32>(t0, t1, 0, 1, 4, 5)); v128.store(xPtr + d1, v128.shuffle<f32>(t0, t1, 2, 3, 6, 7));
    v128.store(xPtr + d2, v128.shuffle<f32>(t2, t3, 0, 1, 4, 5)); v128.store(xPtr + d3, v128.shuffle<f32>(t2, t3, 2, 3, 6, 7));
  }
}
