// 水槽渲染：由粒子重建水面距离场，逐像素追踪玻璃、水面、球、地形与推板；焦散由光子穿过真实水面得到。
import { U, R, RW, TEX, STEX, SAMP, Block } from '../common/gpu.js';
import { studioWGSL, writeCam, CAM_FLOATS, halton } from '../common/studio.js';
import { DX, NX, NY, NZ, LX, LY, LZ, WATER0, MAXB, geomWGSL } from './geom.js';
import { FX, FY, FZ, FOAM_CAP } from './sim.js';
import { fullscreenVS } from '../common/post.js';

export const HW = 1.20, GW = 0.022, BASE = 0.055, YB = 0.30;
const CW = 1536, CH = 384, PHX = 2304, PHZ = 620;
const DROP_CAP = 400000;

const common = /* wgsl */`
${geomWGSL}
${studioWGSL}
const FX: i32 = ${FX}; const FY: i32 = ${FY}; const FZ: i32 = ${FZ}; const H: f32 = ${DX / 2};
const HW: f32 = ${HW}; const GW: f32 = ${GW}; const BASE: f32 = ${BASE}; const YB: f32 = ${YB};
const IW: f32 = 1.333;
struct TR { padX: f32, padV: f32, nb: u32, foamK: f32, calm: f32, delta: f32, w0: f32, tscale: f32, tint: vec4f };
`;

export class TankRender {
  constructor(g, sim) {
    this.g = g; this.sim = sim;
    this.cam = new Block(g, 'tankCam', CAM_FLOATS); this.T = new Block(g, 'tankR', 12);
    const u3 = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    const t3 = (n, s, f = 'rgba16float') => g.texture(n, s, f, u3, { dimension: '3d' }).createView();
    this.fa = t3('fa', [FX, FY, FZ]); this.fb = t3('fb', [FX, FY, FZ]); this.fc = t3('fc', [FX, FY, FZ]);
    this.fld = t3('fld', [FX, FY, FZ]);
    this.brick = t3('brick', [FX / 8, FY / 8, FZ / 8], 'rgba16float');
    this.splat = g.buffer('splat', FX * FY * FZ * 4); this.splatF = g.buffer('splatF', FX * FY * FZ * 4);
    const uc = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const t2 = (n) => g.texture(n, [CW, CH], 'rgba16float', uc).createView();
    this.cA = t2('cA'); this.cB = t2('cB'); this.cA2 = t2('cA2'); this.cB2 = t2('cB2');
    this.drops = g.buffer('drops', DROP_CAP * 16); this.dropArgs = g.buffer('dropArgs', 32, GPUBufferUsage.INDIRECT);
    this.kernels();
  }

  kernels() {
    const g = this.g, s = this.sim, C = U(this.cam.buf, 'Cam'), T = U(this.T.buf, 'TR');
    const V4 = 'array<vec4f>', AU = 'array<atomic<u32>>', AR = 'array<u32>', BA = `array<Ball, ${MAXB}>`, T3 = 'texture_3d<f32>';
    const K = (n, b, c) => g.kernel('tr.' + n, b, c, common);
    const P = { P: U(s.P.buf, 'TPx') }; const tpx = 'struct TPx { np: u32, nb: u32, tick: u32, foamCap: u32 };';
    const splatBody = /* wgsl */`
      let gp = p / H - 0.5; let b = vec3i(floor(gp)); let f = gp - floor(gp);
      for (var o = 0; o < 8; o++) { let d = vec3i(o & 1, (o >> 1) & 1, (o >> 2) & 1); let q = clamp(b + d, vec3i(0), vec3i(FX, FY, FZ) - 1); let w3 = select(1.0 - f, f, d == vec3i(1)); atomicAdd(&dst[q.x + FX * (q.y + FY * q.z)], u32(w3.x * w3.y * w3.z * 4096.0 * wgt)); }`;
    this.kSplat = K('splat', { ...P, T, pos: R(s.pos, V4), vel: R(s.vel, V4), dst: RW(this.splat, AU) }, `${tpx}
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x >= P.np) { return; } let p = pos[id.x].xyz + vel[id.x].xyz * T.delta; if (p.y > LY) { return; } let wgt = 1.0; ${splatBody} }`);
    this.kSplatF = K('splatF', { T, pos: R(s.foamP, V4), vel: R(s.foamV, V4), dst: RW(this.splatF, AU) }, `
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { let a = pos[id.x]; if (a.w <= 0.0) { return; } let p = a.xyz + vel[id.x].xyz * T.delta; if (p.y > LY) { return; } let wgt = smoothstep(0.0, 0.5, a.w); ${splatBody} }`);
    const W3 = '@compute @workgroup_size(8,8,4) fn main(@builtin(global_invocation_id) id: vec3u) { let q = vec3i(id); if (q.x >= FX || q.y >= FY || q.z >= FZ) { return; }';
    this.kF0 = K('f0', { T, splat: R(this.splat, AR), splatF: R(this.splatF, AR), balls: R(s.ballBuf, BA), ballCell: R(s.ballCell, AR), dst: STEX(this.fa, 'rgba16float') }, /* wgsl */`
      ${W3} let i = q.x + FX * (q.y + FY * q.z); let p = (vec3f(q) + 0.5) * H;
        var m = clamp(sdTerrain(p) / H - 0.1, 0.0, 1.0) * clamp(0.5 + (p.x - T.padX) / H, 0.0, 1.0);
        let bi = i32(ballCell[nid(q.x / 2, q.y / 2, q.z / 2)] & 255u) - 1;
        if (bi >= 0) { let b = balls[bi]; if (b.on > 0.5) { m *= clamp((length(p - b.p - b.v * T.delta) - b.r) / H - 0.1, 0.0, 1.0); } }
        textureStore(dst, q, vec4f(f32(splat[i]) / 4096.0, m, f32(splatF[i]) / 4096.0, 0.0)); }`);
    const blur = (n, src, dst, ax, wide) => K(n, { src: TEX(src, T3), smp: SAMP(g.linear), dst: STEX(dst, 'rgba16float') }, /* wgsl */`
      ${W3} let uv = (vec3f(q) + 0.5) / vec3f(f32(FX), f32(FY), f32(FZ)); var d = vec3f(0.0); d[${ax}] = 1.0 / f32(${['FX', 'FY', 'FZ'][ax]});
        ${wide ? `var c = textureSampleLevel(src, smp, uv, 0.0) * 0.1540; var w = array<f32, 4>(0.2430, 0.1220, 0.0440, 0.0140); var o = array<f32, 4>(1.46, 3.40, 5.36, 7.32);
        for (var k = 0; k < 4; k++) { c += (textureSampleLevel(src, smp, uv + d * o[k], 0.0) + textureSampleLevel(src, smp, uv - d * o[k], 0.0)) * w[k]; }`
        : `var c = textureSampleLevel(src, smp, uv, 0.0) * 0.3333; c += (textureSampleLevel(src, smp, uv + d * 1.261, 0.0) + textureSampleLevel(src, smp, uv - d * 1.261, 0.0)) * 0.3187; c += (textureSampleLevel(src, smp, uv + d * 3.0, 0.0) + textureSampleLevel(src, smp, uv - d * 3.0, 0.0)) * 0.0146;`}
        textureStore(dst, q, c); }`);
    this.kB = [blur('bx', this.fa, this.fb, 0), blur('by', this.fb, this.fa, 1), blur('bz', this.fa, this.fb, 2), blur('wx', this.fb, this.fa, 0, 1), blur('wy', this.fa, this.fc, 1, 1), blur('wz', this.fc, this.fa, 2, 1)];
    this.kF1 = K('f1', { fine: TEX(this.fb, T3), broad: TEX(this.fa, T3), phi: R(s.phi, 'array<f32>'), dst: STEX(this.fld, 'rgba16float') }, /* wgsl */`
      ${W3} let a = textureLoad(fine, q, 0); let b = textureLoad(broad, q, 0);
        let pf = (0.5 - a.x / max(a.y, 0.18)) * 3.2 * H; let ps = (0.5 - b.x / max(b.y, 0.18)) * 6.9 * H;
        let k = smoothstep(0.10, 0.70, abs(pf - clamp(ps, -1.6 * H, 1.6 * H)) / H);
        var ph = mix(ps, pf, max(k, smoothstep(0.55, 0.30, b.y)));
        let sp = phi[nid(q.x / 2, q.y / 2, q.z / 2)];                       // 求解网格判定为水体内部处不留假空隙
        if (sp < -0.55) { ph = min(ph, mix(-0.2 * H, -1.2 * H, smoothstep(-0.55, -0.95, sp))); }
        textureStore(dst, q, vec4f(clamp(ph, -2.4 * H, 2.4 * H), a.z * (1.0 - smoothstep(0.2, 1.8, ph / H) * 0.85), a.x, 0.0)); }`);
    this.kBrick = K('brick', { src: TEX(this.fld, T3), dst: STEX(this.brick, 'rgba16float') }, /* wgsl */`
      @compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) { let b = vec3i(id); if (any(b >= vec3i(FX, FY, FZ) / 8)) { return; }
        var lo = 9.0; var hi = -9.0; var f = 0.0;
        for (var k = -1; k < 9; k++) { for (var j = -1; j < 9; j++) { for (var i = -1; i < 9; i++) { let c = textureLoad(src, clamp(b * 8 + vec3i(i, j, k), vec3i(0), vec3i(FX, FY, FZ) - 1), 0); lo = min(lo, c.x); hi = max(hi, c.x); f = max(f, c.y); } } }
        var s = 2.0; if (lo > 0.0) { s = 0.0; } else if (hi < 0.0) { s = 1.0; }          // 0 空气 1 水 2 含界面
        textureStore(dst, b, vec4f(s, f, 0.0, 0.0)); }`);

    // 网格外飞散的水滴
    this.kDrops = K('drops', { ...P, T, pos: R(s.pos, V4), vel: R(s.vel, V4), fld: TEX(this.fld, T3), smp: SAMP(g.linear), drops: RW(this.drops, V4), da: RW(this.dropArgs, AU) }, `${tpx}
      @compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id: vec3u) { if (id.x >= P.np) { return; } let p = pos[id.x].xyz + vel[id.x].xyz * T.delta;
        if (p.y < LY) { let c = textureSampleLevel(fld, smp, p / vec3f(LX, LY, LZ), 0.0); if (c.x < 0.45 * H) { return; } }
        let i = atomicAdd(&da[1], 1u); if (i < ${DROP_CAP}u) { drops[i] = vec4f(p, 0.0021 + 0.0026 * pow(hash13(vec3f(pos[id.x].w * 0.13, 1.7, 3.1)), 2.0)); } else { atomicSub(&da[1], 1u); } }`);

    const fieldFns = /* wgsl */`
      fn fs4(p: vec3f) -> vec4f { return textureSampleLevel(fld, smp, p / vec3f(LX, LY, LZ), 0.0); }
      fn phiR(p: vec3f) -> f32 { return textureSampleLevel(fld, smp, p / vec3f(LX, LY, LZ), 0.0).x; }
      fn nWater(p: vec3f) -> vec3f { let e = H * 1.1; return normalize(vec3f(phiR(p + vec3f(e, 0, 0)) - phiR(p - vec3f(e, 0, 0)), phiR(p + vec3f(0, e, 0)) - phiR(p - vec3f(0, e, 0)), phiR(p + vec3f(0, 0, e)) - phiR(p - vec3f(0, 0, e))) + vec3f(0.0, 1e-6, 0.0)); }`;

    // ---------- 焦散光子 ----------
    const photon = (mid) => /* wgsl */`${fieldFns}
      struct PO { @builtin(position) p: vec4f, @location(0) e: f32 };
      @vertex fn vs(@builtin(vertex_index) vi: u32) -> PO {
        var o: PO; o.p = vec4f(-9.0, -9.0, 0.0, 1.0); o.e = 0.0;
        let ix = f32(vi % ${PHX}u); let iz = f32(vi / ${PHX}u); let y0 = 1.02; let dir = -KEY;
        let sx = LX + 0.60; let sz = LZ + 0.56;
        let jx = fract(iz * 0.618034); 
        var p = vec3f(-0.58 + (ix + jx) / ${PHX}.0 * sx, y0, -0.54 + (iz + 0.5) / ${PHZ}.0 * sz);
        let ah = sx * sz / (${PHX}.0 * ${PHZ}.0);
        var hit = false; var foam = 0.0; var last = 0.02;
        for (var i = 0; i < 110; i++) {
          let c = fs4(p); foam += c.y * 0.010; if (c.x < 0.0) { p += dir * (last * c.x / max(last * 0.9 - c.x, 1e-4)); hit = true; break; }
          last = max(c.x * 0.9, 0.0035); p += dir * last; if (p.y < 0.03) { break; }
        }
        var d = dir; var w = 1.0;
        if (hit) { let n = nWater(p); d = refract(dir, n, 1.0 / IW); if (dot(d, d) < 0.5) { d = dir; } w = 1.0 - fresnelD(max(dot(-dir, n), 0.0), 1.0 / IW); foam += fs4(p + d * 0.012).y * 0.022 + fs4(p + d * 0.03).y * 0.03; }
        w *= exp(-foam * 0.8 * T.foamK);
        var q: vec3f;
        ${mid ? `q = p + d * ((YB - p.y) / d.y);` : `
        var t = 0.0; for (var i = 0; i < 30; i++) { let s = sdTerrain(p + d * t); t += max(s, 0.0015); if (s < 0.002) { break; } }
        q = p + d * t;
        for (var b = 0u; b < T.nb; b++) { let B = balls[b]; if (B.on < 0.5) { continue; } let c = B.p + B.v * T.delta; var h = isect(p, d, c, B.r); if (h > 0.0 && h < t) { return o; } h = isect(p - dir * -1.2, dir, c, B.r); if (h > 0.0 && h < 1.2) { return o; } }
        if (p.x < T.padX && p.x > T.padX - 0.04 && p.y < 0.97) { return o; }`}
        o.e = w * ah / (LX / ${CW}.0 * LZ / ${CH}.0);
        o.p = vec4f(q.x / LX * 2.0 - 1.0, 1.0 - q.z / LZ * 2.0, 0.0, 1.0); return o;
      }
      @fragment fn fs(o: PO) -> @location(0) vec4f { return vec4f(o.e, 0.0, 0.0, 1.0); }`;
    const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
    const pd = { topology: 'point-list', targets: [{ format: 'rgba16float', blend: add }] };
    const pb = { T, fld: TEX(this.fld, T3), smp: SAMP(g.linear) };
    this.kPhA = g.render('tr.phA', { ...pb, balls: R(s.ballBuf, BA) }, photon(false), pd, common);
    this.kPhB = g.render('tr.phB', pb, photon(true), pd, common);
    const cb = (src) => g.render('tr.cblur', { src: TEX(src) }, fullscreenVS + /* wgsl */`@fragment fn fs(v: VO) -> @location(0) vec4f { let q = vec2i(v.p.xy); let m = vec2i(textureDimensions(src)) - 1; var s = 0.0; var w = 0.0; for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) { let k = exp(-f32(i * i + j * j) * 0.42); s += textureLoad(src, clamp(q + vec2i(i, j), vec2i(0), m), 0).x * k; w += k; } } return vec4f(s / w, 0.0, 0.0, 1.0); }`, { targets: [{ format: 'rgba16float' }] });
    this.kCbA = cb(this.cA); this.kCbB = cb(this.cB);

    // ---------- 主追踪 ----------
    this.kMain = g.render('tr.main', { C, T, fld: TEX(this.fld, T3), brick: TEX(this.brick, T3), smp: SAMP(g.linear), cA: TEX(this.cA2), cB: TEX(this.cB2), balls: R(s.ballBuf, BA) }, fullscreenVS + fieldFns + traceWGSL, { targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] }, common);

    // ---------- 精灵：飞沫、泡沫点、水下气泡、水滴 ----------
    const dummy = g.texture('d2', [4, 4], 'rgba16float', GPUTextureUsage.TEXTURE_BINDING).createView();
    const sprite = (isDrop) => /* wgsl */`${fieldFns}
      struct SO { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) a: vec4f, @location(2) @interpolate(flat) k: f32 };
      @vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO {
        var o: SO; o.p = vec4f(-9.0, -9.0, 0.0, 1.0);
        ${isDrop ? 'let a = drops[ii]; var x = a.xyz; var r = a.w; let life = 1.0; let f = 1.0;'
        : 'let a = foamP[ii]; if (a.w <= 0.0) { return o; } var x = a.xyz + foamV[ii].xyz * T.delta; var r = 0.0011 + 0.0019 * pow(foamV[ii].w, 2.0); let life = smoothstep(0.0, 0.45, a.w); let f = select(phiR(x), H * 2.4, x.y > LY);'}
        let eye = C.eye.xyz; var dist = length(x - eye); var kind = 0.0;      // 0 空中 1 水面 2 水下
        if (f < -1.1 * H) { kind = 2.0; r *= 1.25;
          // 透过正面玻璃看水下气泡：求折射入射点，把气泡放到视位置
          if (eye.z < LZ) { return o; }
          let ze = eye.z - LZ; let zi = LZ - x.z; let lat = x.xy - eye.xy; let L = max(length(lat), 1e-5); var s = L * ze / (ze + zi / IW);
          for (var i = 0; i < 4; i++) { let sa = s / sqrt(s * s + ze * ze); let sb = (L - s) / sqrt((L - s) * (L - s) + zi * zi); let e = sa - IW * sb; let de = ze * ze / pow(s * s + ze * ze, 1.5) + IW * zi * zi / pow((L - s) * (L - s) + zi * zi, 1.5); s = clamp(s - e / de, 0.0, L); }
          let G = vec3f(eye.xy + lat / L * s, LZ); if (G.x < 0.0 || G.x > LX || G.y < 0.0) { return o; }
          dist = length(G - eye) + length(x - G); x = eye + normalize(G - eye) * dist;
        } else if (f < 0.75 * H) { kind = 1.0; }
        let c = C.vp * vec4f(x, 1.0); if (c.w < 0.05) { return o; }
        let q = vec2f(f32(vi & 1u) * 2.0 - 1.0, f32(vi >> 1u) * 2.0 - 1.0);
        let pxr = r / (c.w * C.eye.w) * C.res.y * 0.5; let R0 = max(pxr, 0.62); let cov = min(1.0, pow(pxr / 0.62, 2.0));
        o.p = vec4f(c.xy + q * R0 * 2.0 / C.res.xy * c.w, c.z, c.w); o.uv = q; o.k = kind + select(0.0, 4.0, ${isDrop});
        o.a = vec4f(dist, cov * life, pxr, hash13(vec3f(f32(ii) * 0.137, 2.0, 5.0))); return o;
      }
      @fragment fn fs(o: SO) -> @location(0) vec4f {
        let r2 = dot(o.uv, o.uv); if (r2 > 1.0) { discard; }
        let g = textureLoad(aux, vec2i(o.p.xy), 0); let kind = o.k % 4.0;
        if (kind > 1.5) { if (g.z < 0.5 || o.a.x > g.y - 0.004 || o.a.x < g.x) { discard; } }
        else if (o.a.x > g.x + select(0.004, 0.020, kind > 0.5)) { discard; }
        let n2 = vec3f(o.uv.x, -o.uv.y, sqrt(max(1.0 - r2, 0.0))); let n = normalize(C.right.xyz * n2.x + C.up.xyz * n2.y - C.fwd.xyz * n2.z);
        let kl = max(dot(n, KEY), 0.0); let hv = normalize(KEY - C.fwd.xyz); let sp = pow(max(dot(n, hv), 0.0), 40.0);
        var col = vec3f(0.0); var al = 0.0; let soft = smoothstep(1.0, 0.55, r2);
        if (o.k > 3.5) { let e = env(refract(C.fwd.xyz, n, 0.75), 0.25); col = e * 0.75 + vec3f(0.10, 0.13, 0.14) + sp * 6.0; al = (0.42 + 0.5 * r2) * soft * o.a.y; }
        else if (kind > 1.5) { let rim = smoothstep(0.35, 1.0, r2); col = vec3f(0.62, 0.80, 0.84) * (0.35 + 0.75 * rim + 0.3 * kl) + sp * 2.2; al = (0.22 + 0.5 * rim) * soft * o.a.y; col *= exp(-T.tint.xyz * max(o.a.x - g.x, 0.0) * 1.0); }
        else { col = vec3f(0.93, 0.955, 0.965) * (0.46 + 0.62 * kl) + sp * 0.8; al = select(0.62, 0.50, kind > 0.5) * soft * o.a.y; }
        return vec4f(col * al, al);
      }`;
    const sb = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const sd = { topology: 'triangle-strip', targets: [{ format: 'rgba16float', blend: { color: sb, alpha: sb } }] };
    const sbase = { C, T, fld: TEX(this.fld, T3), smp: SAMP(g.linear), aux: TEX(dummy) };
    this.kSprF = g.render('tr.sprF', { ...sbase, foamP: R(s.foamP, V4), foamV: R(s.foamV, V4) }, sprite(false), sd, common);
    this.kSprD = g.render('tr.sprD', { ...sbase, drops: R(this.drops, V4) }, sprite(true), sd, common);
  }

  resize(w, h) {
    const u = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, g = this.g;
    this.hdrT?.destroy(); this.auxT?.destroy();
    this.hdrT = g.texture('tHdr', [w, h], 'rgba16float', u); this.auxT = g.texture('tAux', [w, h], 'rgba16float', u);
    this.hdr = this.hdrT.createView(); this.aux = this.auxT.createView(); this.w = w; this.h = h;
    this.gF = this.kSprF.with({ aux: TEX(this.aux) }); this.gD = this.kSprD.with({ aux: TEX(this.aux) });
  }

  // delta：把粒子与球外推到演示时刻（|delta| 小于一个时间步）
  render(post, cam, { spp = 4, exposure = 1, fade = 1, delta = 0, target } = {}) {
    const g = this.g, s = this.sim, T = this.T;
    T.f[0] = s.padX + s.padV * delta; T.f[1] = s.padV; T.u[2] = s.nb; T.f[3] = 1; T.f[4] = 0; T.f[5] = delta; T.f[6] = WATER0; T.f[7] = 3.4; T.f.set([0.62, 0.155, 0.115, 1], 8); T.flush();
    let e = g.device.createCommandEncoder();
    e.clearBuffer(this.splat); e.clearBuffer(this.splatF);
    g.write(this.dropArgs, new Uint32Array([4, 0, 0, 0]));
    let p = e.beginComputePass();
    const D = [FX / 8, FY / 8, FZ / 4];
    this.kSplat.run(p, Math.ceil(s.np / 256)); this.kSplatF.run(p, FOAM_CAP / 256);
    this.kF0.run(p, ...D); for (const k of this.kB) k.run(p, ...D); this.kF1.run(p, ...D);
    this.kBrick.run(p, Math.ceil(FX / 32), Math.ceil(FY / 32), Math.ceil(FZ / 32));
    this.kDrops.run(p, Math.ceil(s.np / 256));
    p.end();
    const pass = (view, k, n, inst = 1) => { const r = e.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); k.draw(r, n, inst); r.end(); };
    pass(this.cA, this.kPhA, PHX * PHZ); pass(this.cB, this.kPhB, PHX * PHZ); pass(this.cA2, this.kCbA, 3); pass(this.cB2, this.kCbB, 3);
    g.queue.submit([e.finish()]);
    post.begin(spp, exposure, fade);
    const c = { ...cam, eye: [cam.eye[0] + LX / 2, cam.eye[1], cam.eye[2] + LZ / 2], at: [cam.at[0] + LX / 2, cam.at[1], cam.at[2] + LZ / 2] };
    for (let i = 0; i < spp; i++) {
      writeCam(this.cam, c, this.w, this.h, spp > 1 ? halton(i + 1, 2) - 0.5 : 0, spp > 1 ? halton(i + 1, 3) - 0.5 : 0);
      e = g.device.createCommandEncoder();
      const r = e.beginRenderPass({ colorAttachments: [{ view: this.hdr, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }, { view: this.aux, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
      this.kMain.draw(r, 3); r.end();
      const q = e.beginRenderPass({ colorAttachments: [{ view: this.hdr, loadOp: 'load', storeOp: 'store' }] });
      this.kSprF.draw(q, 4, FOAM_CAP, this.gF); this.kSprD.drawIndirect(q, this.dropArgs, 0, this.gD); q.end();
      post.add(e, this.hdr);
      g.queue.submit([e.finish()]);
    }
    e = g.device.createCommandEncoder(); post.finish(e, target); g.queue.submit([e.finish()]);
  }
}

const traceWGSL = /* wgsl */`
fn ballC(i: u32) -> vec3f { return balls[i].p + balls[i].v * T.delta; }
fn hitBalls(ro: vec3f, rd: vec3f, tm: f32) -> vec2f { var r = vec2f(tm, -1.0); for (var i = 0u; i < T.nb; i++) { if (balls[i].on < 0.5) { continue; } let t = isect(ro, rd, ballC(i), balls[i].r); if (t > 0.0 && t < r.x) { r = vec2f(t, f32(i)); } } return r; }
fn sdBox(p: vec3f, b: vec3f, r: f32) -> f32 { let q = abs(p) - b + r; return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
fn sdCylX(p: vec3f, r: f32, h: f32) -> f32 { let d = vec2f(length(p.yz) - r, abs(p.x) - h); return min(max(d.x, d.y), 0.0) + length(max(d, vec2f(0.0))); }
// 造浪机：推板 + 横梁 + 导轨 + 电动缸。返回 (距离, 材质)
fn sdMachine(p: vec3f) -> vec2f {
  let zc = LZ * 0.5; let px = T.padX;
  var d = vec2f(sdBox(p - vec3f(px - 0.016, 0.505, zc), vec3f(0.013, 0.475, zc - 0.010), 0.004), 1.0);
  let q = vec3f(p.x - (px - 0.045), p.y - 0.52, abs(p.z - zc) - 0.27);
  let rib = sdBox(q, vec3f(0.020, 0.44, 0.009), 0.003); if (rib < d.x) { d = vec2f(rib, 2.0); }
  let post = sdBox(vec3f(p.x - (px - 0.045), p.y - 1.08, abs(p.z - zc) - 0.27), vec3f(0.018, 0.16, 0.018), 0.004); if (post < d.x) { d = vec2f(post, 2.0); }
  let beam = sdBox(p - vec3f(px - 0.045, 1.262, zc), vec3f(0.060, 0.026, zc + 0.075), 0.008); if (beam < d.x) { d = vec2f(beam, 3.0); }
  let rail = sdBox(vec3f(p.x - 0.36, p.y - 1.214, abs(p.z - zc) - (zc + 0.011)), vec3f(0.52, 0.013, 0.020), 0.003); if (rail < d.x) { d = vec2f(rail, 4.0); }
  let shaft = sdCylX(p - vec3f((px - 0.52) * 0.5, 1.262, zc), 0.017, max((px + 0.52) * 0.5 - 0.06, 0.01)); if (shaft < d.x) { d = vec2f(shaft, 5.0); }
  let bar = sdCylX(p - vec3f(-0.62, 1.262, zc), 0.052, 0.30) - 0.006; if (bar < d.x) { d = vec2f(bar, 2.0); }
  let cap = sdCylX(p - vec3f(-0.325, 1.262, zc), 0.060, 0.022) - 0.004; if (cap < d.x) { d = vec2f(cap, 3.0); }
  let mot = sdBox(p - vec3f(-0.98, 1.262, zc), vec3f(0.085, 0.080, 0.080), 0.014); if (mot < d.x) { d = vec2f(mot, 3.0); }
  let ped = sdBox(p - vec3f(-0.66, 0.560, zc), vec3f(0.17, 0.62, 0.13), 0.012); if (ped < d.x) { d = vec2f(ped, 6.0); }
  return d;
}
fn hitMachine(ro: vec3f, rd: vec3f, tm: f32) -> vec2f {
  let lo = vec3f(-1.10, -0.08, -0.12); let hi = vec3f(max(T.padX + 0.02, 0.90), 1.36, LZ + 0.12);
  let a = (lo - ro) / rd; let b = (hi - ro) / rd; let mn = min(a, b); let mx = max(a, b); var t = max(max(mn.x, max(mn.y, mn.z)), 0.0); let te = min(min(mx.x, min(mx.y, mx.z)), tm);
  if (t >= te) { return vec2f(tm, -1.0); }
  for (var i = 0; i < 70; i++) { let d = sdMachine(ro + rd * t); if (d.x < 0.0008) { return vec2f(t, d.y); } t += d.x; if (t > te) { break; } }
  return vec2f(tm, -1.0);
}
fn nMachine(p: vec3f) -> vec3f { let e = vec2f(0.0008, -0.0008); return normalize(e.xyy * sdMachine(p + e.xyy).x + e.yyx * sdMachine(p + e.yyx).x + e.yxy * sdMachine(p + e.yxy).x + e.xxx * sdMachine(p + e.xxx).x); }
fn shadeMachine(p: vec3f, rd: vec3f, m: f32, wet: bool) -> vec3f {
  let n = nMachine(p); let r = reflect(rd, n); let nl = max(dot(n, KEY), 0.0);
  var alb = vec3f(0.60, 0.61, 0.60); var f0 = 0.05; var ro = 0.35;
  if (m == 2.0) { alb = vec3f(0.10, 0.115, 0.13); } else if (m == 3.0) { alb = vec3f(0.80, 0.205, 0.055); } else if (m == 4.0 || m == 5.0) { alb = vec3f(0.36, 0.37, 0.38); f0 = 0.45; ro = 0.14; } else if (m == 6.0) { alb = vec3f(0.135, 0.150, 0.165); ro = 0.5; }
  if (m == 1.0) { let g = abs(fract(p.y / 0.1 + 0.5) - 0.5) * 0.1; let mk = (1.0 - smoothstep(0.0012, 0.0022, g)) * step(abs(p.z - LZ * 0.5), 0.46); alb = mix(alb, vec3f(0.14, 0.16, 0.18), mk * 0.65); }
  let sh = mix(0.35, 1.0, smoothstep(0.0, 0.05, sdMachine(p + KEY * 0.05).x));
  return alb * (KEYC * nl * sh + ambient(n)) * 0.9 + env(r, ro) * fresnel(dot(-rd, n), f0) * select(1.0, 0.35, wet);
}
fn ballColor(g: f32) -> vec3f { if (g < 0.5) { return vec3f(0.92, 0.155, 0.045); } if (g < 1.5) { return vec3f(0.95, 0.56, 0.035); } if (g < 2.5) { return vec3f(0.62, 0.115, 0.52); } return vec3f(0.030, 0.052, 0.115); }
fn causB(p: vec3f) -> f32 {           // 任意点沿折射光线投到参考平面取光子密度
  let ld = -refract(-KEY, vec3f(0, 1, 0), 1.0 / IW); let q = p + ld * ((YB - p.y) / ld.y);
  return textureSampleLevel(cB, smp, clamp(q.xz / vec2f(LX, LZ), vec2f(0.004), vec2f(0.996)), 0.0).x;
}
fn shadeBall(i: u32, p: vec3f, rd: vec3f, wet: bool, depth: f32) -> vec3f {
  let b = balls[i]; let n = normalize(p - ballC(i)); let l = qrot(qinv(b.q), n); let g = b.m.y;
  var alb = ballColor(g);
  let band = smoothstep(0.170, 0.150, abs(l.y)); let dot1 = smoothstep(0.915, 0.925, abs(l.y));
  let mark = select(vec3f(0.88, 0.87, 0.84), vec3f(0.55, 0.64, 0.74), g > 2.5); alb = mix(alb, mark, max(band, dot1));
  var sh = 1.0; var ao = 1.0;
  let ld = select(KEY, -refract(-KEY, vec3f(0, 1, 0), 1.0 / IW), wet);
  for (var j = 0u; j < T.nb; j++) { if (j == i || balls[j].on < 0.5) { continue; } let c = ballC(j); if (dot(c - p, c - p) > 0.64) { continue; } sh *= sphShadow(p, ld, c, balls[j].r, 0.10); ao *= sphAO(p, n, c, balls[j].r); }
  ao *= 0.45 + 0.55 * smoothstep(-0.03, 0.10, sdTerrain(p + n * 0.05));
  let nl = max(dot(n, ld), 0.0); let r = reflect(rd, n);
  if (wet) {
    let at = exp(-T.tint.xyz * depth * 1.15); let k = causB(p);
    let e = KEYC * nl * sh * mix(1.0, k, 0.85) * at + ambient(n) * ao * (0.35 + 0.65 * at) * vec3f(0.80, 1.0, 1.04);
    return alb * e + vec3f(0.10, 0.17, 0.19) * fresnel(dot(-rd, n), 0.02) + pow(max(dot(r, ld), 0.0), 90.0) * 0.7 * sh * k;
  }
  let f = fresnel(dot(-rd, n), 0.045);
  return alb * (KEYC * nl * sh + ambient(n) * ao) + env(r, 0.05) * f * mix(0.5, 1.0, ao);
}
fn terrainAlb(p: vec3f, n: vec3f) -> vec3f {
  let g = vnoise(p * 190.0); let b = fbm(p * vec3f(3.0, 5.0, 4.0));
  let sand = mix(vec3f(0.60, 0.515, 0.385), vec3f(0.735, 0.655, 0.515), b) * (0.86 + 0.24 * g);
  let peb = smoothstep(0.80, 0.90, vnoise(p * 62.0 + 5.0)); let s2 = mix(sand, vec3f(0.36, 0.34, 0.31), peb * 0.45);
  let rk = mix(vec3f(0.135, 0.150, 0.160), vec3f(0.30, 0.30, 0.29), fbm(p * vec3f(10.0, 22.0, 10.0))) * (0.8 + 0.4 * g);
  return mix(rk, s2, smoothstep(-0.004, 0.020, sdRocks(p)));
}
fn shadeTerrain(p: vec3f, rd: vec3f, wet: bool, depth: f32) -> vec3f {
  let n0 = nTerrain(p); let e = 0.004; let bp = vec3f(vnoise((p + vec3f(e, 0, 0)) * 150.0), 0.0, vnoise((p + vec3f(0, 0, e)) * 150.0)) - vnoise(p * 150.0);
  let n = normalize(n0 - vec3f(bp.x, 0.0, bp.z) * 0.22); let alb = terrainAlb(p, n);
  var ao = 0.55 + 0.45 * smoothstep(0.0, 0.07, sdTerrain(p + n0 * 0.07)); for (var j = 0u; j < T.nb; j++) { if (balls[j].on < 0.5) { continue; } ao *= sphAO(p, n0, ballC(j), balls[j].r); }
  let ld = select(KEY, -refract(-KEY, vec3f(0, 1, 0), 1.0 / IW), wet);
  let k = textureSampleLevel(cA, smp, clamp(p.xz / vec2f(LX, LZ), vec2f(0.003), vec2f(0.997)), 0.0).x;
  let at = select(vec3f(1.0), exp(-T.tint.xyz * depth * 1.15), wet);
  let nl = max(dot(n, ld), 0.0) / max(ld.y, 0.3);
  return alb * (KEYC * 0.92 * nl * k * at + ambient(n) * ao * (0.40 + 0.60 * at)) * select(1.0, 0.92, wet);
}
// 紧贴玻璃的地形剖面：分层砂岩
fn shadeSection(p: vec3f, n: vec3f, wet: bool) -> vec3f {
  let top = terrainH(p.x, p.z) - p.y; let w = p.y + 0.018 * sin(p.x * 3.1 + 0.8) + 0.010 * fbm(vec3f(p.x * 5.0, p.y * 12.0, 1.0));
  let band = fbm(vec3f(p.x * 1.5, w * 62.0, 3.0)); let g = vnoise(p * vec3f(260.0, 260.0, 90.0));
  var alb = mix(vec3f(0.36, 0.295, 0.215), vec3f(0.60, 0.515, 0.385), band) * (0.84 + 0.28 * g);
  let peb = smoothstep(0.80, 0.88, vnoise(vec3f(p.x * 46.0, p.y * 60.0, 9.0))); alb = mix(alb, vec3f(0.26, 0.255, 0.25), peb * 0.55);
  alb *= 0.62 + 0.38 * smoothstep(0.16, 0.0, top);
  return alb * (ambient(n) * 1.55 + KEYC * 0.10) * mix(0.80, 1.0, smoothstep(0.0, 0.05, p.y));
}
fn hitTerrain(ro: vec3f, rd: vec3f, tm: f32) -> f32 {
  var t = 0.0; if (ro.y > 0.66) { if (rd.y >= 0.0) { return -1.0; } t = (0.66 - ro.y) / rd.y; }
  for (var i = 0; i < 60; i++) { if (t > tm) { return -1.0; } let p = ro + rd * t; if (p.y > 0.67 && rd.y > 0.0) { return -1.0; } let d = sdTerrain(p); if (d < 0.0009) { return t; } t += max(d * 0.92, 0.0012); }
  return t;
}
fn waterDepth(p: vec3f) -> f32 { return max(T.w0 + 0.02 - p.y, 0.0); }

// 槽外：石台、造浪机支架、背景
fn boxChord(ro: vec3f, rd: vec3f, lo: vec3f, hi: vec3f) -> f32 { let a = (lo - ro) / rd; let b = (hi - ro) / rd; let mn = min(a, b); let mx = max(a, b); return max(min(mx.x, min(mx.y, mx.z)) - max(max(mn.x, max(mn.y, mn.z)), 0.0), 0.0); }
fn outside(ro: vec3f, rd: vec3f, tmin: f32) -> vec3f {
  var t = 1e9; if (rd.y < -1e-4) { t = (-BASE - ro.y) / rd.y; }
  let m = hitMachine(ro, rd, min(t, 9.0)); if (m.y > 0.0) { return shadeMachine(ro + rd * m.x, rd, m.y, false); }
  if (t > 60.0) { return backdrop(rd); }
  let p = ro + rd * t; let c = vec3f(p.x - LX * 0.5, 0.0, p.z - LZ * 0.5); let sc = T.tscale;
  let body = boxChord(p, KEY, vec3f(-GW, -BASE, -GW), vec3f(LX + GW, 0.05, LZ + GW)); let wat = boxChord(p, KEY, vec3f(0.0, 0.05, 0.0), vec3f(LX, T.w0, LZ));
  let ped = boxChord(p, KEY, vec3f(-0.83, -BASE, LZ * 0.5 - 0.13), vec3f(-0.49, 1.18, LZ * 0.5 + 0.13)) + boxChord(p, KEY, vec3f(-1.06, 1.18, LZ * 0.5 - 0.08), vec3f(-0.30, 1.34, LZ * 0.5 + 0.08));
  let q = p + KEY * ((YB - p.y) / KEY.y); var cau = 1.0; if (q.x > 0.0 && q.x < LX && q.z > 0.0 && q.z < LZ) { cau = textureSampleLevel(cB, smp, q.xz / vec2f(LX, LZ), 0.0).x; }
  var L = mix(1.0, 0.05, smoothstep(0.0, 0.10, body)) * mix(1.0, 0.08, smoothstep(0.0, 0.08, ped));
  let lw = smoothstep(0.0, 0.10, wat); let Lc = KEYC * KEY.y * L * mix(vec3f(1.0), exp(-T.tint.xyz * wat * 1.3) * (0.30 + 0.62 * cau), lw);
  let dx = max(max(-GW - p.x, p.x - LX - GW), max(-GW - p.z, p.z - LZ - GW)); let ao = 0.35 + 0.65 * smoothstep(0.0, 0.42, dx);
  let alb = tableAlbedo(p.xz, sc * 0.55); let f = fresnel(-rd.y, 0.035);
  var col = alb * (Lc + ambient(vec3f(0, 1, 0)) * ao * 0.92);
  let r = vec3f(rd.x, -rd.y, rd.z);
  // 石台对水槽的弱反射
  let rb = boxChord(p, r, vec3f(0.0, 0.0, 0.0), vec3f(LX, T.w0, LZ)); let refl = mix(env(r, 0.35), vec3f(0.085, 0.14, 0.155), smoothstep(0.0, 0.3, rb) * 0.8);
  col += refl * f * 0.75 * mix(0.6, 1.0, ao);
  return fogTable(col, c, ro, rd, sc);
}
fn skyRefl(p: vec3f, r: vec3f) -> vec3f {
  let h = hitBalls(p + r * 0.004, r, 2.0); if (h.y >= 0.0) { let q = p + r * h.x; return shadeBall(u32(h.y), q, r, false, 0.0); }
  if (r.x < 0.0) { let t = (T.padX - p.x) / r.x; let q = p + r * t; if (t > 0.0 && q.y < 0.98 && q.z > 0.0 && q.z < LZ) { return vec3f(0.36, 0.37, 0.365); } }
  return env(r, 0.03);
}
// 沿射线找水面；同时积分泡沫。返回 (t, 泡沫光学厚度)
fn march(ro: vec3f, rd: vec3f, tm: f32, wet: bool) -> vec2f {
  let sg = select(1.0, -1.0, wet); var t = 0.0; var od = 0.0; var pt = 0.0; var pv = 1.0; let inv = 1.0 / rd;
  for (var i = 0; i < 260; i++) {
    if (t >= tm) { return vec2f(-1.0, od); }
    let p = ro + rd * t;
    if (p.y >= LY - H) { if (rd.y >= 0.0) { return vec2f(-1.0, od); } t += max((LY - 1.5 * H - p.y) / rd.y, 0.002); continue; }
    let b = clamp(vec3i(p / (H * 8.0)), vec3i(0), vec3i(FX, FY, FZ) / 8 - 1); let bk = textureLoad(brick, b, 0);
    let same = (bk.x < 0.5 && !wet) || (bk.x > 0.5 && bk.x < 1.5 && wet);
    if (same && bk.y < 0.02) { let lo = vec3f(b) * H * 8.0; let e = max((lo - p) * inv, (lo + H * 8.0 - p) * inv); t += max(min(e.x, min(e.y, e.z)), 0.0) + 0.0008; pt = t; pv = 1.0; continue; }
    let c = fs4(p); let v = c.x * sg;
    if (v < 0.0) { if (i == 0 || pv >= 1.0) { return vec2f(t, od); } let tt = mix(pt, t, pv / (pv - v)); return vec2f(tt, od); }
    let st = clamp(v * 0.85, 0.0016, 0.013); od += c.y * st; pt = t; pv = v; t += st;
  }
  return vec2f(-1.0, od);
}
fn foamLit(p: vec3f, wet: bool, depth: f32) -> vec3f {
  let up = clamp(phiR(p + KEY * 0.03) / H, -1.0, 1.0) * 0.5 + 0.5; let a = select(vec3f(1.0), exp(-T.tint.xyz * depth * 1.3), wet);
  return vec3f(0.90, 0.935, 0.95) * (KEYC * (0.20 + 0.24 * up) + ambient(vec3f(0, 1, 0)) * 0.9) * mix(vec3f(0.62, 0.86, 0.90), vec3f(1.0), a);
}
struct FO { @location(0) c: vec4f, @location(1) g: vec4f };
@fragment fn fs(v: VO) -> FO {
  var out: FO; let eye = C.eye.xyz; var rd = camRay(C, v.p.xy); var ro = eye; var col = vec3f(0.0); var th = vec3f(1.0);
  out.g = vec4f(1e4, 1e4, 0.0, 0.0);
  let lo = vec3f(-GW, -BASE, -GW); let hi = vec3f(LX + GW, HW, LZ + GW);
  let a = (lo - ro) / rd; let b = (hi - ro) / rd; let mn = min(a, b); let mx = max(a, b); let t0 = max(mn.x, max(mn.y, mn.z)); let t1 = min(mx.x, min(mx.y, mx.z));
  let mc = hitMachine(ro, rd, select(9.0, t0, t0 > 0.0 && t0 < t1));
  if (mc.y > 0.0) { out.c = vec4f(shadeMachine(ro + rd * mc.x, rd, mc.y, false), 1.0); out.g = vec4f(mc.x, mc.x, 0, 0); return out; }
  if (t0 >= t1 || t1 < 0.0) { out.c = vec4f(outside(ro, rd, 0.0), 1.0); if (rd.y < 0.0) { let tt = (-BASE - ro.y) / rd.y; out.g = vec4f(tt, tt, 0, 0); } return out; }
  var tacc = 0.0; var wet = false;
  if (t0 > 0.0) {
    let p = ro + rd * t0; tacc = t0; var n = vec3f(0.0); if (mn.x >= t0) { n = vec3f(-sign(rd.x), 0, 0); } else if (mn.y >= t0) { n = vec3f(0, -sign(rd.y), 0); } else { n = vec3f(0, 0, -sign(rd.z)); }
    let inTop = n.y > 0.5; let rim = p.x < 0.0 || p.x > LX || p.z < 0.0 || p.z > LZ;
    if (p.y < 0.0 && !inTop) {                                     // 底座
      let l = max(dot(n, KEY), 0.0); let f = fresnel(dot(-rd, n), 0.05); let g = vec3f(0.115, 0.130, 0.145);
      let ln = smoothstep(0.002, 0.0, abs(p.y + 0.004)); out.c = vec4f(mix(g, vec3f(0.80, 0.205, 0.055), ln * 0.0) * (KEYC * l + ambient(n) * 1.4) + env(reflect(rd, n), 0.25) * f, 1.0); out.g = vec4f(t0, t0, 0, 0); return out;
    }
    let c = dot(-rd, n); let F = fresnelD(c, 1.0 / 1.5); let rf = env(reflect(rd, n), 0.02);
    if (inTop && rim) { let e = max(max(-p.x, p.x - LX), max(-p.z, p.z - LZ)) / GW; col = vec3f(0.22, 0.40, 0.38) * (0.7 + 0.6 * smoothstep(0.5, 0.0, abs(e - 0.5))) + rf * (F + 0.10); out.c = vec4f(col, 1.0); out.g = vec4f(t0, t0, 0, 0); return out; }
    if (!inTop) {
      col += rf * F * 1.55; th *= (1.0 - F) * (1.0 - F) * vec3f(0.955, 0.985, 0.975);
      // 玻璃棱边：竖向接缝与上沿
      let ex = select(min(p.x + GW, LX + GW - p.x), min(p.z + GW, LZ + GW - p.z), abs(n.x) > 0.5); let ey = HW - p.y;
      let sg = smoothstep(GW * 1.25, GW * 0.85, ex); let st = smoothstep(0.0040, 0.0016, ey) + smoothstep(0.0016, 0.0005, abs(ex - GW)) * 0.5;
      let eg = vec3f(0.17, 0.34, 0.32) * (0.75 + 0.5 * env(reflect(rd, n), 0.6)); col += th * eg * sg * 0.75 + vec3f(0.62, 0.86, 0.82) * st * 0.55; th *= 1.0 - 0.72 * sg;
      // 水位刻度（正面玻璃左右两侧）
      if (n.z > 0.5) { let gx = min(abs(p.x - 0.045), abs(p.x - (LX - 0.045))); let cm = p.y / 0.05; let major = abs(fract(cm * 0.5 + 0.5) - 0.5) < 0.022 * 0.5; let ln = select(0.0, 1.0, abs(fract(cm + 0.5) - 0.5) < 0.020) * step(gx, select(0.011, 0.024, major)) * step(0.05, p.y) * step(p.y, 1.01);
        let w0 = smoothstep(0.0020, 0.0008, abs(p.y - T.w0)) * step(gx, 0.040); col += th * vec3f(0.85, 0.92, 0.92) * ln * 0.42 + vec3f(1.25, 0.34, 0.10) * w0 * 0.8; th *= 1.0 - max(ln * 0.45, w0 * 0.9); }
      let dg = refract(rd, n, 1.0 / 1.5); ro = p + dg * (GW / max(dot(-dg, n), 0.1));
      if (sdTerrain(ro) < 0.0 && ro.y < 0.7) { col += th * shadeSection(ro, n, true); out.c = vec4f(col, 1.0); out.g = vec4f(tacc, tacc, 0, 0); return out; }
      ro = clamp(ro, vec3f(0.0005, 0.0005, 0.0005), vec3f(LX - 0.0005, HW + 1.0, LZ - 0.0005)); tacc += GW / max(dot(-dg, n), 0.1);
      wet = phiR(ro) < 0.0 && ro.x > T.padX && ro.y < LY;
      if (wet) { rd = refract(rd, n, 1.0 / IW); }
    } else { ro = p; ro.y -= 0.0005; }
  }
  var done = false; out.g = vec4f(1e4, 1e4, select(0.0, 1.0, wet), 0.0); var first = true; if (wet) { out.g.x = tacc; }
  let ilo = vec3f(0.0); let ihi = vec3f(LX, HW, LZ);
  for (var s = 0; s < 8; s++) {
    let ia = (ilo - ro) / rd; let ib = (ihi - ro) / rd; let im = max(ia, ib); let tw = max(min(im.x, min(im.y, im.z)), 0.0);
    var ts = tw; var kind = 0; var id = 0.0;                                            // 0 壁 1 地形 2 球 3 机
    let tt = hitTerrain(ro, rd, tw); if (tt >= 0.0) { ts = tt; kind = 1; }
    let hb = hitBalls(ro, rd, ts); if (hb.y >= 0.0) { ts = hb.x; kind = 2; id = hb.y; }
    if (ro.x < 1.0 || rd.x < 0.0) { let hm = hitMachine(ro, rd, ts); if (hm.y > 0.0) { ts = hm.x; kind = 3; id = hm.y; } }
    let mr = march(ro, rd, ts, wet); let surf = mr.x >= 0.0; let tl = select(ts, mr.x, surf); let p = ro + rd * tl; let dep = waterDepth(p);
    if (first) { if (wet) { out.g.y = tacc + tl; } else { out.g.x = tacc + tl; } first = false; }
    if (wet) {
      // 水体吸收与微弱散射（受焦散调制的光柱）
      let at = exp(-T.tint.xyz * tl); let mid = ro + rd * tl * 0.35; var sh = 0.0; for (var q = 0; q < 4; q++) { sh += causB(ro + rd * tl * (f32(q) + 0.5) * 0.25); } sh *= 0.25;
      col += th * (vec3f(1.0) - exp(-vec3f(0.030, 0.105, 0.120) * tl * 1.1)) * (0.10 + 0.34 * sh) * exp(-T.tint.xyz * waterDepth(mid) * 0.8); th *= at;
    }
    if (mr.y > 0.0) { let k = 1.0 - exp(-mr.y * 95.0 * T.foamK); let fp = ro + rd * tl * select(0.92, 0.35, wet); col += th * k * foamLit(fp, wet, waterDepth(fp)); th *= 1.0 - k; }
    if (max(th.x, max(th.y, th.z)) < 0.012) { done = true; break; }
    if (surf) {
      var n = nWater(p); if (dot(n, rd) > 0.0 && !wet) { n = normalize(n - rd * dot(n, rd) * 1.05); } if (wet) { n = -n; if (dot(n, rd) > 0.0) { n = normalize(n - rd * dot(n, rd) * 1.05); } }
      let eta = select(1.0 / IW, IW, wet); let ci = max(dot(-rd, n), 0.0); let F = fresnelD(ci, eta); let r = reflect(rd, n);
      // 表面泡沫：漫反射白水
      let fm = fs4(p).y; let fk = 1.0 - exp(-fm * 0.85 * T.foamK); if (fk > 0.01) { let nn = select(n, -n, wet); let lit = vec3f(0.90, 0.935, 0.95) * (KEYC * (0.12 + 0.44 * max(dot(nn, KEY), 0.0)) + ambient(nn) * 0.9); col += th * fk * lit; th *= 1.0 - fk; }
      if (F >= 0.999) { rd = r; ro = p + n * 0.0018; th *= 0.985; tacc += tl; continue; }
      if (!wet) { col += th * F * skyRefl(p, r); } else { col += th * F * vec3f(0.045, 0.095, 0.105); }
      th *= 1.0 - F; rd = refract(rd, n, eta); ro = p - n * 0.0018; wet = !wet; tacc += tl; continue;
    }
    tacc += tl;
    if (kind == 1) { col += th * shadeTerrain(p, rd, wet, dep); done = true; break; }
    if (kind == 2) { col += th * shadeBall(u32(id), p, rd, wet, dep); done = true; break; }
    if (kind == 3) { var c = shadeMachine(p, rd, id, wet); if (wet) { c *= exp(-T.tint.xyz * dep * 1.1) * mix(1.0, causB(p), 0.5); } col += th * c; done = true; break; }
    // 玻璃内壁
    var n = vec3f(0.0); if (im.x <= tw + 1e-5) { n = vec3f(-sign(rd.x), 0, 0); } else if (im.y <= tw + 1e-5) { n = vec3f(0, -sign(rd.y), 0); } else { n = vec3f(0, 0, -sign(rd.z)); }
    if (p.y > HW - 0.004 && n.y < 0.0) { col += th * outside(p, rd, 0.0); done = true; break; }
    if (wet) { let F = fresnelD(max(dot(-rd, n), 0.0), IW); if (F > 0.6) { rd = reflect(rd, n); ro = p + n * 0.001; th *= vec3f(0.90, 0.95, 0.94); continue; } col += th * F * vec3f(0.05, 0.10, 0.11); th *= (1.0 - F) * vec3f(0.955, 0.985, 0.975); rd = refract(rd, n, IW); }
    else { let F = fresnelD(max(dot(-rd, n), 0.0), 1.0 / 1.5); col += th * F * 1.4 * env(reflect(rd, n), 0.03); th *= (1.0 - F) * (1.0 - F) * vec3f(0.955, 0.985, 0.975); }
    { let ey = HW - p.y; let ex = select(min(p.x, LX - p.x), min(p.z, LZ - p.z), abs(n.x) > 0.5); col += th * vec3f(0.50, 0.74, 0.70) * (smoothstep(0.022, 0.017, ey) * 0.30 + smoothstep(0.0045, 0.0012, ex) * 0.26); }
    let q = p - n * GW * 1.02; col += th * outside(vec3f(q.x, max(q.y, -BASE + 0.001), q.z), rd, 0.0); done = true; break;
  }
  if (!done) { col += th * vec3f(0.05, 0.10, 0.11); }
  out.c = vec4f(col, 1.0); return out;
}
`;
