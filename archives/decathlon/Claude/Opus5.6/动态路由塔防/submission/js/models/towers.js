// 六种塔（含等级与分支）的建模与动作。前方为 +Z，原点在安装面中心。
import { defineModel, uberMaterial } from '../geo.js';
import { angDiff } from '../sim.js';
const PI = Math.PI, S = Math.sin, C = Math.cos;
const IV = '#efe7d6', IV2 = '#d8cdb8', GR = '#a9b6ba', DK = '#22363d', DK2 = '#15262c', MT = '#56f2cc', BR = '#c79a54', ST = '#7d8f96';
export const friendMat = uberMaterial({ instanced: true, rim: '#1f5a50', rimPow: 3.2, scale: 1.7, bump: 0.011, dis: '#ffb45a' });
const iv = b => b.mat(IV, 0.08, 0.42), iv2 = b => b.mat(IV2, 0.1, 0.5), dk = b => b.mat(DK, 0.55, 0.45), dk2 = b => b.mat(DK2, 0.6, 0.5), st = b => b.mat(ST, 0.85, 0.34), br = b => b.mat(BR, 0.9, 0.3), mt = (b, e = 2.4, bl = 0) => b.mat(MT, 0, 0.4, e, bl);
const glow = (b, c, e = 2.4, bl = 0) => b.mat(c, 0, 0.4, e, bl);

// 平台塔共用底座：圆形法兰、四爪锁扣、线缆
function foot(b, accent, r = 0.4) {
  dk(b).cyl(r * 0.96, r, 0.07, 0, 0.035, 0, 28); iv(b).ring(r * 0.99, r * 0.74, 0.05, 0, 0.085, 0, 32); glow(b, accent, 1.7).ring(r * 0.72, r * 0.68, 0.03, 0, 0.09, 0, 32);
  for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2; b.push(0, 0, 0, a); iv2(b).box(0.13, 0.09, 0.14, 0, 0.055, r * 0.98, 0.02); st(b).bolt(0, 0.105, r * 1.02, 0.026, 0.02); dk(b).box(0.05, 0.05, 0.2, 0, 0.05, r * 0.8, 0.01); b.pop(); }
  dk2(b).tube([[r * 0.7, 0.03, 0.18], [r * 1.02, 0.05, 0.24], [r * 1.08, 0.01, 0.38]], 0.022, 12, 6);
}

// ---------- 防火墙 ----------
function brickPylon(b, side, h, lv) {
  // 错缝砖块堆成的立柱
  const x = side * 0.375; let y = 0.1, row = 0; dk(b).box(0.2, 0.1, 0.44, x, 0.05, 0, 0.02);
  while (y < h - 0.01) { const o = row % 2 ? 0.06 : -0.06; iv(b).box(0.17, 0.094, 0.2, x, y + 0.05, -0.11 + o * 0.4, 0.018); (row % 3 === 1 ? iv2(b) : iv(b)).box(0.17, 0.094, 0.19, x, y + 0.05, 0.1 + o * 0.4, 0.018); y += 0.103; row++; }
  dk(b).box(0.12, h - 0.1, 0.34, x, h / 2, 0, 0.01); mt(b, 2.2).box(0.012, h * 0.62, 0.03, x - side * 0.092, h * 0.52, 0, 0.004);
  br(b).box(0.21, 0.05, 0.42, x, h + 0.02, 0, 0.016); iv(b).box(0.15, 0.09, 0.3, x, h + 0.08, 0, 0.03); st(b).bolt(x, h + 0.13, 0.1, 0.02, 0.02).bolt(x, h + 0.13, -0.1, 0.02, 0.02);
  if (lv > 1) { iv(b).plate([[-0.05, 0], [0.12, 0.03], [0.17, 0.3], [0.05, 0.44], [-0.05, 0.36]], 0.05, x + side * 0.06, 0.2, 0.19, 0, side > 0 ? 0 : PI, 0); iv(b).plate([[-0.05, 0], [0.12, 0.03], [0.17, 0.3], [0.05, 0.44], [-0.05, 0.36]], 0.05, x + side * 0.06, 0.2, -0.19, 0, side > 0 ? 0 : PI, 0); glow(b, '#ffb45a', 2.4).box(0.03, 0.16, 0.36, x + side * 0.12, h * 0.7, 0, 0.008); }
}
const ram = lv => b => { st(b).cyl(0.026, 0.026, 0.2, 0, 0, 0.0, 10, PI / 2); iv(b).box(0.15, 0.19, 0.07, 0, 0, 0.12, 0.025); br(b).box(0.16, 0.035, 0.075, 0, 0.055, 0.122, 0.01).box(0.16, 0.035, 0.075, 0, -0.055, 0.122, 0.01); dk(b).cone(0.04, 0.07, 0, 0, 0.155, 4, PI / 2); if (lv > 1) glow(b, '#ffb45a', 2.6).box(0.05, 0.05, 0.012, 0, 0, 0.162, 0.004); };
function firewall(lv) {
  const h = lv > 1 ? 0.78 : 0.62;
  return bone => {
    bone('base', null, [0, 0, 0], b => { dk(b).box(0.96, 0.05, 0.5, 0, 0.025, 0, 0.015); iv2(b).box(0.6, 0.03, 0.08, 0, 0.055, 0.2, 0.01).box(0.6, 0.03, 0.08, 0, 0.055, -0.2, 0.01); mt(b, 2).box(0.56, 0.012, 0.03, 0, 0.06, 0, 0.003); });
    for (const s of [-1, 1]) bone(s < 0 ? 'pl' : 'pr', null, [0, 0, 0], b => { brickPylon(b, s, h, lv); b.ao(0, 0.35, 0.6); });
    bone('top', null, [0, h + 0.02, 0], b => { iv(b).box(0.62, 0.09, 0.2, 0, 0.09, 0, 0.03); dk(b).box(0.7, 0.05, 0.12, 0, 0.03, 0, 0.012); iv(b).plate([[0, -0.17], [0.13, -0.07], [0.14, 0.1], [0, 0.15], [-0.14, 0.1], [-0.13, -0.07]], 0.24, 0, 0.11, 0); br(b).plate([[0, -0.125], [0.09, -0.05], [0.1, 0.07], [0, 0.105], [-0.1, 0.07], [-0.09, -0.05]], 0.262, 0, 0.11, 0); glow(b, '#ffcf7d', 2.3).box(0.13, 0.022, 0.275, 0, 0.145, 0, 0.004).box(0.055, 0.022, 0.275, -0.036, 0.11, 0, 0.004).box(0.055, 0.022, 0.275, 0.036, 0.11, 0, 0.004).box(0.1, 0.022, 0.275, 0, 0.075, 0, 0.004).box(0.04, 0.02, 0.275, 0, 0.042, 0, 0.004); if (lv > 1) { iv(b).box(0.05, 0.2, 0.05, -0.24, 0.2, 0, 0.012).box(0.05, 0.2, 0.05, 0.24, 0.2, 0, 0.012); mt(b, 3, -0.3).box(0.03, 0.05, 0.052, -0.24, 0.29, 0).box(0.03, 0.05, 0.052, 0.24, 0.29, 0); } });
    for (const [n, x, z, r] of [['r0', -0.17, 0.12, 0], ['r1', 0.17, 0.12, 0], ['r2', -0.17, -0.12, PI], ['r3', 0.17, -0.12, PI]]) bone(n, null, [x, lv > 1 ? 0.36 : 0.3, z], ram(lv), [0, r, 0]);
    if (lv > 1) bone('scan', null, [0, 0.12, 0], b => { iv(b).box(0.6, 0.04, 0.08, 0, 0, 0, 0.012); glow(b, '#ffcf7d', 3).box(0.54, 0.016, 0.1, 0, 0, 0, 0.004); });
  };
}
function firewallNode(lv) {
  const h = lv > 1 ? 0.74 : 0.58;
  return bone => {
    bone('base', null, [0, 0, 0], b => { dk(b).cyl(0.42, 0.45, 0.06, 0, 0.03, 0, 8, 0, PI / 8, 0, 0.02, { flat: true }); mt(b, 2).ring(0.33, 0.3, 0.02, 0, 0.065, 0, 32); });
    bone('pl', null, [0, 0, 0], b => { for (let i = 0; i < 4; i++) { b.push(0, 0, 0, PI / 4 + i * PI / 2); let y = 0.06, r = 0; dk(b).box(0.13, h, 0.13, 0, h / 2, 0.36, 0.01); while (y < h) { iv(b).box(0.19, 0.09, 0.19, r % 2 ? 0.012 : -0.012, y + 0.05, 0.37, 0.02); y += 0.102; r++; } br(b).box(0.22, 0.04, 0.22, 0, h + 0.06, 0.37, 0.014); mt(b, 2.4).box(0.03, h * 0.6, 0.014, 0, h * 0.5, 0.47, 0.003); if (lv > 1) { iv(b).cone(0.1, 0.18, 0, h + 0.08, 0.37, 4); glow(b, '#ffb45a', 2.6).box(0.06, 0.06, 0.06, 0, h + 0.27, 0.37, 0.01); } b.pop(); } b.ao(0, 0.35, 0.6); });
    bone('top', null, [0, h, 0], b => { dk(b).ring(0.4, 0.33, 0.05, 0, 0.03, 0, 8); iv(b).cyl(0.17, 0.2, 0.12, 0, 0.09, 0, 8, 0, PI / 8, 0, 0.02, { flat: true }); br(b).cyl(0.1, 0.12, 0.08, 0, 0.18, 0, 8, 0, PI / 8, 0, 0.012, { flat: true }); glow(b, '#ffcf7d', 2.6, -0.2).ico(0.08, 0, 0.28, 0, 0); for (let i = 0; i < 4; i++) { b.push(0, 0, 0, i * PI / 2); iv(b).box(0.07, 0.05, 0.26, 0, 0.05, 0.25, 0.015); b.pop(); } });
    for (let i = 0; i < 4; i++) bone('r' + i, null, [S(i * PI / 2) * 0.2, 0.3, C(i * PI / 2) * 0.2], ram(lv), [0, i * PI / 2, 0]);
    if (lv > 1) bone('scan', null, [0, 0.12, 0], b => { iv(b).ring(0.3, 0.24, 0.035, 0, 0, 0, 24); glow(b, '#ffcf7d', 3).ring(0.31, 0.29, 0.014, 0, 0, 0, 24); });
  };
}
// ---------- 蜜罐 ----------
function honeypot(v) {
  const HN = '#ffb52e', HD = '#8a5312', big = v === 'a', net = v === 'b';
  return bone => {
    bone('base', null, [0, 0, 0], b => { dk(b).hex(0.36, 0.05, 0, 0.025); iv(b).ring(0.34, 0.27, 0.045, 0, 0.065, 0, 6); glow(b, HN, 1.8).ring(0.265, 0.235, 0.025, 0, 0.065, 0, 6); for (let i = 0; i < 6; i++) { b.push(0, 0, 0, i * PI / 3 + PI / 6); st(b).bolt(0, 0.095, 0.29, 0.02, 0.016); b.pop(); } });
    bone('pot', null, [0, 0.08, 0], b => {
      b.mat('#f0b445', 0.35, 0.26); b.cyl(0.13, 0.17, 0.05, 0, 0.02, 0, 24); const k = big ? 1.14 : 1;
      b.add(potGeo(k)); iv(b).ring(0.17 * k, 0.12 * k, 0.05, 0, 0.42 * k, 0, 28); b.mat(HD, 0.4, 0.4).ring(0.212 * k, 0.195 * k, 0.03, 0, 0.32 * k, 0, 28).ring(0.236 * k, 0.216 * k, 0.03, 0, 0.12 * k, 0, 28);
      glow(b, HN, 2.4).cyl(0.115 * k, 0.115 * k, 0.012, 0, 0.415 * k, 0, 24);
      for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { b.push(0, 0, 0, i * PI / 3 + r * PI / 6); const y = (0.17 + r * 0.095) * k, rr = (r ? 0.237 : 0.243) * k; b.mat(r ? '#ffd36b' : '#e79b25', 0.3, 0.25, 0.0); b.hex(0.05, 0.02, 0, y, rr, PI / 2, 0, 0, 0.006); glow(b, HN, 1.6, -0.1 - i * 0.05).hex(0.026, 0.024, 0, y, rr, PI / 2, 0, 0, 0.004); b.pop(); }
      if (big) for (let i = 0; i < 3; i++) { b.push(0, 0, 0, i * PI * 2 / 3 + 0.5); iv(b).box(0.18, 0.13, 0.025, 0, 0.3, 0.35, 0.01, -0.25); glow(b, '#ffd98a', 1.5, 0.2 + i * 0.13).box(0.15, 0.02, 0.03, 0, 0.33, 0.348, 0.002, -0.25).box(0.1, 0.014, 0.03, -0.02, 0.3, 0.353, 0.002, -0.25).box(0.13, 0.014, 0.03, 0, 0.275, 0.36, 0.002, -0.25); st(b).box(0.03, 0.2, 0.03, 0, 0.16, 0.33, 0.006); b.pop(); }
    });
    bone('lid', null, [0, big ? 0.58 : 0.52, 0], b => { iv(b).add(lidGeo()); b.mat(HD, 0.4, 0.4).ring(0.155, 0.13, 0.02, 0, 0.0, 0, 24); br(b).sph(0.035, 0, 0.1, 0); st(b).cyl(0.008, 0.012, 0.14, 0, 0.19, 0, 8); glow(b, HN, 3, -0.4).ico(0.035, 0, 0.28, 0, 1); });
    for (let i = 0; i < 6; i++) bone('p' + i, null, [0, 0.09, 0], b => { iv(b).plate([[0, -0.13], [0.115, -0.065], [0.115, 0.065], [0, 0.13], [-0.115, 0.065], [-0.115, -0.065]], 0.026, 0, 0.13, net ? 0.34 : 0.3); b.mat('#e79b25', 0.3, 0.3).plate([[0, -0.085], [0.075, -0.043], [0.075, 0.043], [0, 0.085], [-0.075, 0.043], [-0.075, -0.043]], 0.034, 0, 0.13, net ? 0.34 : 0.3); glow(b, HN, 2).plate([[0, -0.035], [0.03, -0.017], [0.03, 0.017], [0, 0.035], [-0.03, 0.017], [-0.03, -0.017]], 0.04, 0, 0.13, net ? 0.34 : 0.3); if (net) { st(b).tube([[0, 0.2, 0.34], [0, 0.42, 0.42], [0, 0.52, 0.34]], 0.012, 10, 5); glow(b, HN, 2.6).ico(0.03, 0, 0.53, 0.33, 0); } }, [0, i * PI / 3, 0]);
    bone('orbit', null, [0, 0.38, 0], b => { if (net) for (let i = 0; i < 6; i++) { b.push(0, 0, 0, i * PI / 3); b.mat('#ffd36b', 0.4, 0.3).tor(0.055, 0.012, 0, 0, 0.44, 0, 0, 0, PI * 2, 5, 6); glow(b, HN, 2).ico(0.02, 0, 0, 0.44, 0); b.pop(); } else if (big) { glow(b, HN, 1.6).ring(0.4, 0.388, 0.01, 0, 0, 0, 48); iv(b).box(0.05, 0.03, 0.04, 0.39, 0, 0, 0.008).box(0.05, 0.03, 0.04, -0.39, 0, 0, 0.008); } else { glow(b, HN, 1.4).ring(0.34, 0.332, 0.008, 0, 0, 0, 40); iv(b).box(0.035, 0.02, 0.03, 0.336, 0, 0, 0.005); } });
  };
}
import { lathe } from '../geo.js';
const potGeo = k => lathe([[0, 0.03], [0.15, 0.03], [0.205, 0.08], [0.235, 0.15], [0.24, 0.22], [0.222, 0.29], [0.18, 0.35], [0.145, 0.385], [0.14, 0.42], [0, 0.42]].map(p => [p[0] * k, p[1] * k]), 28);
const lidGeo = () => lathe([[0, -0.015], [0.15, -0.015], [0.165, 0.01], [0.13, 0.045], [0.06, 0.075], [0, 0.085]], 24);
// ---------- 网闸 ----------
function gate(lv) {
  const h = lv > 1 ? 0.6 : 0.5;
  return bone => {
    bone('base', null, [0, 0, 0], b => { dk(b).box(0.92, 0.06, 0.62, 0, 0.03, 0, 0.02); st(b).box(0.66, 0.03, 0.06, 0, 0.07, 0.12, 0.008).box(0.66, 0.03, 0.06, 0, 0.07, -0.12, 0.008); for (const x of [-0.42, 0.42]) for (const z of [-0.27, 0.27]) st(b).bolt(x, 0.07, z, 0.024, 0.02); b.mat('#f0c75a', 0.1, 0.5); for (let i = -2; i <= 2; i++) b.box(0.03, 0.006, 0.09, i * 0.06, 0.063, 0.26, 0.001, 0, 0.6).box(0.03, 0.006, 0.09, i * 0.06, 0.063, -0.26, 0.001, 0, 0.6); });
    for (const s of [-1, 1]) bone(s < 0 ? 'hl' : 'hr', null, [s * 0.3, 0.06, 0], b => {
      iv(b).box(0.26, h, 0.54, 0, h / 2, 0, 0.035); dk(b).box(0.03, h * 0.8, 0.44, -s * 0.125, h / 2, 0, 0.01); st(b).box(0.28, 0.06, 0.58, 0, 0.05, 0, 0.012).box(0.28, 0.06, 0.58, 0, h - 0.07, 0, 0.012);
      for (let i = 0; i < 4; i++) dk2(b).box(0.17, 0.022, 0.55, 0.0, 0.16 + i * 0.06, 0, 0.004); mt(b, 2.2, 0.21 + s * 0.1).box(0.025, 0.025, 0.56, s * 0.08, h - 0.15, 0, 0.004); b.mat('#cfe3ea', 0, 0.4, 1.8, 0.63 + s * 0.2).box(0.025, 0.025, 0.56, s * 0.03, h - 0.15, 0, 0.004);
      br(b).cyl(0.045, 0.045, 0.05, 0, h + 0.02, 0.14, 12).cyl(0.045, 0.045, 0.05, 0, h + 0.02, -0.14, 12); dk(b).box(0.13, 0.05, 0.12, 0, h + 0.02, 0, 0.01);
      if (lv > 1) { iv(b).plate([[0, 0], [0.16, 0.05], [0.16, 0.4], [0, 0.52]], 0.09, s * 0.12, 0.03, 0.2, 0, s > 0 ? 0 : PI, 0); iv(b).plate([[0, 0], [0.16, 0.05], [0.16, 0.4], [0, 0.52]], 0.09, s * 0.12, 0.03, -0.2, 0, s > 0 ? 0 : PI, 0); mt(b, 2.6).box(0.012, 0.3, 0.05, s * 0.2, 0.25, 0, 0.003); } b.ao(0, 0.35, 0.6);
    });
    bone('shuttle', null, [0, 0.12, 0], b => { iv2(b).box(0.17, 0.15, 0.3, 0, 0.08, 0, 0.025); dk(b).box(0.12, 0.1, 0.32, 0, 0.08, 0, 0.01); glow(b, '#bfeaff', 2.6, -0.3).box(0.07, 0.05, 0.335, 0, 0.08, 0, 0.008); st(b).cyl(0.03, 0.03, 0.05, 0, 0, 0.12, 10, PI / 2).cyl(0.03, 0.03, 0.05, 0, 0, -0.12, 10, PI / 2); });
    bone('bar', null, [0, h * 0.78, 0], b => { st(b).box(0.42, 0.05, 0.07, 0, 0, 0.2, 0.012).box(0.42, 0.05, 0.07, 0, 0, -0.2, 0.012); if (lv > 1) { glow(b, '#ffffff', 1.2).cyl(0.05, 0.05, 0.34, 0, 0, 0, 3, PI / 2, 0, 0, 0.01, { flat: true }); mt(b, 3).plate([[-0.06, -0.05], [0.06, 0], [-0.06, 0.05]], 0.03, 0, 0.1, 0); } });
  };
}
// ---------- 拦截器 ----------
function interceptor(v) {
  const AC = '#7fe3ff', rail = v === 'a', sup = v === 'b';
  return bone => {
    bone('base', null, [0, 0, 0], b => { foot(b, AC); dk(b).cyl(0.17, 0.23, 0.12, 0, 0.13, 0, 20); st(b).ring(0.21, 0.15, 0.03, 0, 0.19, 0, 28); });
    bone('yaw', null, [0, 0.2, 0], b => {
      iv(b).cyl(0.185, 0.2, 0.06, 0, 0.03, 0, 24); dk(b).box(0.17, 0.1, 0.2, 0, 0.09, -0.02, 0.02); for (const s of [-1, 1]) { iv(b).plate([[-0.14, 0], [0.12, 0], [0.09, 0.2], [-0.04, 0.26], [-0.13, 0.16]], 0.05, s * 0.14, 0.05, 0, 0, -PI / 2, 0); st(b).cyl(0.045, 0.045, 0.03, s * 0.175, 0.22, 0.0, 14, 0, 0, PI / 2); }
      if (sup) for (const s of [-1, 1]) { iv(b).plate([[-0.18, 0], [0.18, 0], [0.22, 0.12], [0.16, 0.3], [-0.05, 0.34], [-0.2, 0.2]], 0.045, s * 0.27, 0.0, 0.1, 0, -PI / 2 + s * 0.25, 0); glow(b, AC, 2).box(0.02, 0.16, 0.05, s * 0.295, 0.15, 0.14, 0.004); }
    });
    bone('pitch', 'yaw', [0, 0.22, 0], b => {
      if (rail) { iv(b).box(0.17, 0.16, 0.34, 0, 0, -0.1, 0.035); dk(b).box(0.13, 0.12, 0.1, 0, 0, -0.29, 0.02); br(b).ring(0.075, 0.045, 0.05, 0, 0, -0.35, 16, PI / 2); glow(b, AC, 2.6).cyl(0.04, 0.04, 0.02, 0, 0, -0.35, 12, PI / 2); iv(b).plate([[0, 0], [0.18, 0.05], [0.24, 0.16], [0, 0.12]], 0.02, 0.07, 0.02, -0.16, 0, 0, 0.2).plate([[0, 0], [0.18, 0.05], [0.24, 0.16], [0, 0.12]], 0.02, -0.07, 0.02, -0.16, 0, PI, -0.2); }
      else { iv(b).box(sup ? 0.24 : 0.2, 0.17, 0.3, 0, 0, -0.03, 0.04); dk(b).box(sup ? 0.2 : 0.15, 0.11, 0.12, 0, 0, -0.2, 0.02); iv2(b).box(0.1, 0.05, 0.2, 0, 0.1, -0.04, 0.015); glow(b, AC, 2.6).box(0.06, 0.02, 0.012, 0, 0.1, 0.066, 0.003); for (let i = 0; i < 3; i++) st(b).box(0.13, 0.012, 0.02, 0, 0.03 - i * 0.03, -0.265, 0.003); }
      if (sup) { st(b).cyl(0.09, 0.09, 0.06, 0.0, -0.02, 0.15, 18, PI / 2); dk(b).box(0.12, 0.16, 0.2, 0.2, -0.05, -0.08, 0.03); br(b).tube([[0.2, 0.0, 0.02], [0.17, 0.06, 0.1], [0.08, 0.02, 0.12]], 0.022, 12, 6); }
    });
    bone('barrel', 'pitch', [0, 0, 0], b => {
      if (rail) { for (const [x, y] of [[0, 0.055], [0.05, -0.03], [-0.05, -0.03]]) { iv(b).box(0.032, 0.032, 0.78, x, y, 0.4, 0.01); glow(b, AC, 2.2).box(0.012, 0.012, 0.74, x * 0.62, y * 0.62, 0.42, 0.002); } for (const z of [0.12, 0.34, 0.56, 0.76]) st(b).ring(0.085, 0.062, 0.03, 0, 0, z, 3, PI / 2, 0, 0); }
      else if (!sup) { for (const x of [-0.05, 0.05]) { st(b).cyl(0.026, 0.03, 0.34, x, 0, 0.26, 14, PI / 2); iv(b).cyl(0.04, 0.04, 0.09, x, 0, 0.2, 14, PI / 2); br(b).cyl(0.036, 0.036, 0.03, x, 0, 0.42, 14, PI / 2); glow(b, AC, 2.4).cyl(0.018, 0.018, 0.006, x, 0, 0.439, 10, PI / 2); } }
    });
    if (sup) bone('spin', 'pitch', [0, -0.02, 0.16], b => { for (let i = 0; i < 6; i++) { const a = i * PI / 3; st(b).cyl(0.018, 0.018, 0.3, S(a) * 0.055, C(a) * 0.055, 0.16, 10, PI / 2); glow(b, AC, 2.2).cyl(0.011, 0.011, 0.006, S(a) * 0.055, C(a) * 0.055, 0.313, 8, PI / 2); } dk(b).cyl(0.03, 0.03, 0.24, 0, 0, 0.13, 10, PI / 2); br(b).ring(0.085, 0.06, 0.025, 0, 0, 0.26, 18, PI / 2).ring(0.085, 0.06, 0.02, 0, 0, 0.08, 18, PI / 2); });
    bone('radar', 'yaw', [rail ? 0 : -0.13, rail ? 0.36 : 0.32, -0.12], b => { st(b).cyl(0.01, 0.014, 0.12, 0, 0.03, 0, 8); iv(b).add(lathe([[0.0, 0], [0.05, 0.008], [0.09, 0.035], [0.085, 0.04], [0.045, 0.016], [0, 0.01]], 18), 0, 0.12, 0.0, PI / 2.6); glow(b, AC, 2.6, 0.4).ico(0.014, 0, 0.14, 0.05, 0); });
  };
}
// ---------- 沙箱 ----------
function sandbox(lv) {
  const AC = '#8df5b0', w = lv > 1 ? 0.25 : 0.23, ch = lv > 1 ? 0.36 : 0.3;
  return bone => {
    bone('base', null, [0, 0, 0], b => { foot(b, AC); dk(b).box(0.48, 0.07, 0.48, 0, 0.14, 0, 0.02); iv(b).box(0.52, 0.03, 0.52, 0, 0.175, 0, 0.012); for (const x of [-1, 1]) for (const z of [-1, 1]) { iv(b).box(0.07, ch + 0.12, 0.07, x * w, 0.19 + ch / 2 + 0.03, z * w, 0.018); br(b).box(0.085, 0.03, 0.085, x * w, 0.23, z * w, 0.008).box(0.085, 0.03, 0.085, x * w, 0.19 + ch, z * w, 0.008); glow(b, AC, 1.8).box(0.012, ch * 0.6, 0.012, x * (w + 0.036), 0.36, z * (w + 0.036), 0.002); } if (lv > 1) for (let i = 0; i < 4; i++) { b.push(0, 0, 0, i * PI / 2); st(b).cyl(0.045, 0.045, 0.3, 0, 0.32, 0.33, 14); br(b).cyl(0.05, 0.05, 0.03, 0, 0.26, 0.33, 14).cyl(0.05, 0.05, 0.03, 0, 0.41, 0.33, 14); glow(b, '#ffd98a', 2, 0.1 + i * 0.2).cyl(0.03, 0.03, 0.02, 0, 0.48, 0.33, 12); b.pop(); } });
    bone('core', null, [0, 0.36, 0], b => { glow(b, AC, 1.9).box(0.11, 0.11, 0.11, 0, 0, 0, 0.02); b.mat('#d8ffe6', 0.1, 0.3, 0.7); for (const [x, y, z] of [[1, 1, 1], [-1, -1, 1], [1, -1, -1], [-1, 1, -1]]) b.box(0.05, 0.05, 0.05, x * 0.085, y * 0.085, z * 0.085, 0.01); });
    bone('ring', null, [0, 0.36, 0], b => { iv2(b).ring(0.21, 0.19, 0.018, 0, 0, 0, 4, 0, PI / 4); glow(b, AC, 3).ring(0.192, 0.182, 0.008, 0, 0, 0, 4, 0, PI / 4); });
    for (const s of [-1, 1]) bone(s < 0 ? 'll' : 'lr', null, [s * (w + 0.02), 0.25 + ch, 0], b => { iv(b).box(w + 0.02, 0.045, w * 2 + 0.05, -s * (w / 2 + 0.01), 0, 0, 0.014); dk(b).box(w * 0.6, 0.02, w * 1.4, -s * (w / 2), 0.028, 0, 0.006); br(b).cyl(0.02, 0.02, w * 1.8, 0, 0, 0, 10, PI / 2); glow(b, AC, 2).box(0.02, 0.01, w * 1.2, -s * w * 0.55, 0.04, 0, 0.002); });
    bone('tube', null, [0, 0.3, 0], b => { st(b).cyl(0.075, 0.085, 0.2, 0, 0, 0, 18); br(b).ring(0.09, 0.06, 0.03, 0, 0.1, 0, 18); dk2(b).cyl(0.055, 0.055, 0.01, 0, 0.104, 0, 16); });
    bone('scan', null, [0, 0.66 + (lv > 1 ? 0.08 : 0), 0], b => { st(b).ring(0.3, 0.285, 0.016, 0, 0, 0, 36); iv(b).box(0.09, 0.05, 0.05, 0, 0, 0.3, 0.012).box(0.07, 0.04, 0.05, 0, 0, -0.3, 0.012); glow(b, AC, 3).box(0.06, 0.02, 0.012, 0, 0, 0.33, 0.003); if (lv > 1) { iv(b).box(0.05, 0.05, 0.09, 0.3, 0, 0, 0.012).box(0.05, 0.05, 0.09, -0.3, 0, 0, 0.012); glow(b, AC, 3).box(0.012, 0.02, 0.06, 0.33, 0, 0, 0.003).box(0.012, 0.02, 0.06, -0.33, 0, 0, 0.003); } });
  };
}
// ---------- 修复进程 ----------
function repair(lv) {
  const AC = '#5ff0d0';
  return bone => {
    bone('base', null, [0, 0, 0], b => { foot(b, AC); iv(b).cyl(0.13, 0.2, 0.14, 0, 0.16, 0, 6, 0, 0, 0, 0.02, { flat: true }); dk(b).cyl(0.07, 0.09, 0.26, 0, 0.33, 0, 16); st(b).ring(0.1, 0.07, 0.025, 0, 0.27, 0, 20).ring(0.1, 0.07, 0.025, 0, 0.35, 0, 20); });
    bone('head', null, [0, 0.58, 0], b => { iv(b).box(0.11, 0.34, 0.11, 0, 0, 0, 0.03).box(0.34, 0.11, 0.11, 0, 0, 0, 0.03); glow(b, AC, 2.4, -0.15).box(0.05, 0.26, 0.122, 0, 0, 0, 0.012).box(0.26, 0.05, 0.122, 0, 0, 0, 0.012); br(b).cyl(0.05, 0.05, 0.13, 0, 0, 0, 16, PI / 2); glow(b, '#eafff9', 2.6).cyl(0.026, 0.026, 0.14, 0, 0, 0, 12, PI / 2); });
    const n = lv > 1 ? 4 : 3; for (let i = 0; i < n; i++) { bone('a' + i, null, [0, 0.36, 0], b => { st(b).cyl(0.03, 0.03, 0.05, 0, 0, 0.1, 12); iv(b).box(0.045, 0.05, 0.2, 0, 0.02, 0.19, 0.014, -0.35); }, [0, i * PI * 2 / n, 0]); bone('f' + i, 'a' + i, [0, 0.055, 0.28], b => { st(b).cyl(0.026, 0.026, 0.06, 0, 0, 0, 12, 0, 0, PI / 2); iv(b).box(0.035, 0.035, 0.16, 0, 0, 0.08, 0.01); dk(b).cone(0.028, 0.06, 0, 0, 0.16, 8, PI / 2); glow(b, AC, 3).ico(0.014, 0, 0, 0.225, 0); }); }
    const m = lv > 1 ? 3 : 1; for (let i = 0; i < m; i++) bone('d' + i, null, [0, 0.8, 0], b => { iv(b).cyl(0.05, 0.035, 0.035, 0, 0, 0, 14); glow(b, AC, 3).cyl(0.02, 0.02, 0.01, 0, -0.02, 0, 10); for (const s of [-1, 1]) { st(b).box(0.07, 0.008, 0.022, s * 0.075, 0.01, 0, 0.003); iv2(b).ring(0.035, 0.028, 0.01, s * 0.115, 0.01, 0, 14); } });
    if (lv > 1) bone('halo', null, [0, 0.58, 0], b => { iv(b).ring(0.29, 0.265, 0.03, 0, 0, 0, 40); glow(b, AC, 2.4).ring(0.264, 0.254, 0.012, 0, 0, 0, 40); for (let i = 0; i < 6; i++) { b.push(0, 0, 0, i * PI / 3); br(b).box(0.04, 0.045, 0.035, 0, 0, 0.278, 0.008); b.pop(); } });
  };
}
export const towerKey = (type, level, branch, node) => type === 'firewall' ? `t_firewall_${node ? 'n' : 'l'}${level}` : `t_${type}_${level < 2 ? 1 : branch || 2}`;
export function defineTowers() {
  const d = (k, f) => defineModel(k, friendMat, f);
  d('t_firewall_l1', firewall(1)); d('t_firewall_l2', firewall(2)); d('t_firewall_n1', firewallNode(1)); d('t_firewall_n2', firewallNode(2));
  d('t_honeypot_1', honeypot()); d('t_honeypot_a', honeypot('a')); d('t_honeypot_b', honeypot('b')); d('t_gate_1', gate(1)); d('t_gate_2', gate(2));
  d('t_interceptor_1', interceptor()); d('t_interceptor_a', interceptor('a')); d('t_interceptor_b', interceptor('b')); d('t_sandbox_1', sandbox(1)); d('t_sandbox_2', sandbox(2)); d('t_repair_1', repair(1)); d('t_repair_2', repair(2));
}
const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x), pulse = (x, a, b) => x < 0 || x > b ? 0 : x < a ? x / a : 1 - (x - a) / (b - a);
export const muzzle = { t_interceptor_1: [0, 0, 0.45], t_interceptor_a: [0, 0, 0.8], t_interceptor_b: [0, -0.02, 0.48], t_sandbox_1: [0, 0.42, 0], t_sandbox_2: [0, 0.42, 0] };
// s：{time, dt, build(0..1), dead(0..1), enc, atk(距上次攻击秒), hit(距上次受击秒), aim, t(塔数据), charge, trapA, skillA}
export function animTower(rig, s) {
  const b = rig.b, T = s.time, t = s.t, m = rig.mem, dt = s.dt, on = s.enc ? 0 : 1; const type = t.type;
  m.on = (m.on ?? 1) + (on - (m.on ?? 1)) * Math.min(1, dt * 5); const act = m.on; m.ph = (m.ph || 0) + dt * act; const P = m.ph; const atk = s.atk;
  const droop = 1 - act;
  if (type === 'firewall') {
    const k = pulse(atk, 0.07, 0.42), n = t.node; const engaged = s.engaged ? 1 : 0; m.eng = (m.eng || 0) + (engaged - (m.eng || 0)) * Math.min(1, dt * 7); const sq = m.sq = (m.sq || 0) + ((s.squash ? 1 : 0) - (m.sq || 0)) * Math.min(1, dt * 5);
    for (let i = 0; i < 4; i++) { const r = b['r' + i], p0 = r.userData.p0; let act_ = 0; if (n) { act_ = s.ram ? s.ram[i] : 0; } else act_ = (i < 2) === ((s.side ?? 1) > 0) ? 1 : 0; const a = t.level > 1 && !n ? 1 : (Math.floor((s.swing || 0)) % 2 === i % 2 || n ? 1 : 0.35); const out = 0.05 * m.eng * act_ + 0.2 * k * act_ * a - 0.1; const ang = n ? i * PI / 2 : (i < 2 ? 0 : PI); r.position.set(p0.x + S(ang) * out, p0.y - droop * 0.1 - sq * 0.2, p0.z + C(ang) * out); r.rotation.x = -droop * 0.4; }
    b.top.position.y = b.top.userData.p0.y + S(P * 1.7) * 0.004 - droop * 0.03 + sq * 0.0; b.top.rotation.z = S(T * 40) * 0.03 * Math.max(0, 1 - s.hit * 5);
    if (!n) { b.pl.position.x = -sq * 0.12 - k * 0.0; b.pr.position.x = sq * 0.12; b.pl.rotation.z = sq * 0.16; b.pr.rotation.z = -sq * 0.16; b.top.position.y += sq * 0.22; }
    if (b.scan) { b.scan.position.y = 0.16 + (0.5 + 0.5 * S(P * 2.2)) * (n ? 0.36 : 0.42) * act; b.scan.rotation.y = n ? P * 1.6 : 0; }
  } else if (type === 'honeypot') {
    const trap = s.trapA, open = trap < 4 ? ease(trap / 0.25) * ease((4 - trap) / 0.5) : 0, hit = Math.max(0, 1 - s.hit * 3), lure = s.engaged ? 1 : 0; m.lu = (m.lu || 0) + (lure - (m.lu || 0)) * Math.min(1, dt * 4);
    b.pot.rotation.z = S(T * 34) * 0.09 * hit; b.pot.rotation.x = C(T * 29) * 0.07 * hit; b.pot.position.y = 0.08 + S(P * 2.1) * 0.006; b.lid.position.y = b.lid.userData.p0.y + 0.03 + S(P * 2.1) * 0.02 + m.lu * 0.07 + open * 0.16; b.lid.rotation.y = P * (0.8 + m.lu * 2.4); b.lid.rotation.z = S(P * 1.7) * 0.08 + hit * S(T * 25) * 0.2;
    for (let i = 0; i < 6; i++) { const q = b['p' + i]; q.rotation.x = 0.08 + S(P * 1.6 + i) * 0.03 + open * 0.95 + m.lu * 0.22; q.position.y = 0.09 + open * 0.03; }
    b.orbit.rotation.y = -P * (0.9 + open * 6); b.orbit.position.y = 0.38 + S(P * 1.3) * 0.03; b.orbit.rotation.x = S(P * 0.7) * 0.12;
  } else if (type === 'gate') {
    const cl = ease(s.build * 1.4 - 0.4), hit = Math.max(0, 1 - s.hit * 3.2); for (const [n, q] of [['hl', -1], ['hr', 1]]) { b[n].position.x = q * (0.3 + (1 - cl) * 0.14) + q * hit * 0.025; b[n].rotation.z = -q * hit * S(T * 38) * 0.05; }
    const cyc = (P * 0.42) % 1, x = cyc < 0.5 ? ease(cyc * 4 - 0.4) : 1 - ease(cyc * 4 - 2.4); b.shuttle.position.x = (x - 0.5) * 0.16; b.shuttle.rotation.z = hit * S(T * 30) * 0.05; b.bar.position.z = 0; b.bar.position.x = S(P * 0.9) * 0.015; b.bar.scale.x = 0.6 + cl * 0.4;
  } else if (type === 'interceptor') {
    m.yaw = m.yaw ?? t.dir; const want = s.enc ? m.yaw : (t.target || atk < 0.8 ? t.aim : t.dir + S(T * 0.7 + t.id) * t.st.arc * PI / 180 * 0.22); m.yaw += angDiff(want, m.yaw) * Math.min(1, dt * (t.target ? 14 : 3)); b.yaw.rotation.y = m.yaw;
    const rc = pulse(atk, 0.03, t.branch === 'a' ? 0.7 : 0.22); b.pitch.rotation.x = 0.02 + droop * 0.5 - rc * (t.branch === 'a' ? 0.14 : 0.05) + (s.up ? -0.35 : 0.1) * act; m.up = b.pitch.rotation.x;
    b.barrel.position.z = -rc * (t.branch === 'a' ? 0.2 : 0.09); if (t.branch === 'a') { const ch = s.charge || 0; b.barrel.rotation.z = ch * PI * 0.66; b.barrel.scale.setScalar(1 + ch * 0.05); }
    if (b.spin) { m.sp = (m.sp || 0) + ((t.target ? 26 : 1) - (m.sp || 0)) * Math.min(1, dt * 4) * 1; m.sa = (m.sa || 0) + m.sp * dt * act; b.spin.rotation.z = m.sa; b.spin.position.z = 0.16 - rc * 0.03; } b.radar.rotation.y = P * 2.2;
  } else if (type === 'sandbox') {
    const op = atk < 0.75 ? ease(atk / 0.07) * ease((0.75 - atk) / 0.4) : 0; b.ll.rotation.z = op * 1.75 + droop * 0.12; b.lr.rotation.z = -op * 1.75 - droop * 0.12; b.tube.position.y = 0.3 + op * 0.27 - pulse(atk - 0.05, 0.05, 0.3) * 0.08; b.core.rotation.set(P * 1.3, P * 1.7, 0); b.core.scale.setScalar(1 + S(P * 5) * 0.06 + op * 0.25); b.core.position.y = 0.36 + S(P * 2) * 0.012;
    const cy = (P * 0.55) % 1; b.ring.position.y = 0.26 + 0.2 * (cy < 0.5 ? cy * 2 : 2 - cy * 2); b.scan.rotation.y = P * 1.7; b.scan.position.y = b.scan.userData.p0.y + S(P * 1.4) * 0.012 + op * 0.14; b.scan.rotation.x = droop * 0.25;
  } else if (type === 'repair') {
    const busy = t.heal.length ? 1 : 0; m.bz = (m.bz || 0) + (busy - (m.bz || 0)) * Math.min(1, dt * 4); const sk = pulse(s.skillA, 0.15, 1.2);
    m.yaw = m.yaw ?? 0; if (s.healDir != null) m.yaw += angDiff(s.healDir, m.yaw) * Math.min(1, dt * 6); else m.yaw += dt * 0.7 * act; b.head.rotation.y = m.yaw; b.head.rotation.z = droop * 0.5; b.head.position.y = 0.58 + S(P * 2) * 0.015 - droop * 0.07 + sk * 0.12; b.head.scale.setScalar(1 + sk * 0.35);
    const n = t.level > 1 ? 4 : 3; for (let i = 0; i < n; i++) { const a = b['a' + i], f = b['f' + i]; a.rotation.y = a.userData.r0.y + S(P * 0.8 + i * 2) * 0.35 * (1 - m.bz * 0.4) + m.yaw * 0.0; a.rotation.x = -0.1 - m.bz * 0.35 + S(P * 3.1 + i * 1.9) * 0.12 * (0.3 + m.bz) + droop * 0.5 - sk * 0.7; f.rotation.x = 0.9 - m.bz * 0.4 + S(P * 6.3 + i * 2.4) * 0.35 * (0.2 + m.bz); }
    for (let i = 0; i < 3; i++) { const d = b['d' + i]; if (!d) continue; const a = P * (1.1 + m.bz * 1.6) + i * PI * 2 / 3, r = (t.level > 1 ? 0.36 : 0.28) + m.bz * 0.08; d.position.set(S(a) * r, 0.78 + S(P * 2.6 + i * 2) * 0.05 - droop * 0.35, C(a) * r); d.rotation.set(S(a) * 0.3, a, 0); }
    if (b.halo) { b.halo.rotation.y = -P * 0.9; b.halo.rotation.x = 0.25 + S(P * 0.9) * 0.1; b.halo.position.y = 0.6 + S(P * 1.6) * 0.02; }
  }
}
