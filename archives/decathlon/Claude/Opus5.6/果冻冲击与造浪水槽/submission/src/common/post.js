// 画面输出：多次抖动采样累积 → 泛光 → 色调映射
import { U, TEX, SAMP, Block } from './gpu.js';

const FS = /* wgsl */`
struct VO { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> VO { var o: VO; let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); o.p = vec4f(q * 2.0 - 1.0, 0.0, 1.0); o.uv = vec2f(q.x, 1.0 - q.y); return o; }
`;
export const fullscreenVS = FS;
const LV = 6;

export class Post {
  constructor(g, canvas) {
    this.g = g; this.canvas = canvas; this.ctx = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.ctx.configure({ device: g.device, format: this.format, alphaMode: 'opaque' });
    this.P = new Block(g, 'postP', 8);
    const dummy = g.texture('d', [4, 4], 'rgba16float', GPUTextureUsage.TEXTURE_BINDING);
    const T = { src: TEX(dummy.createView()), smp: SAMP(g.linear) };
    this.kAdd = g.render('post.add', { src: TEX(dummy.createView()), P: U(this.P.buf, 'vec4f') }, FS + `@fragment fn fs(v: VO) -> @location(0) vec4f { let c = textureLoad(src, vec2i(v.p.xy), 0); return vec4f(min(max(c.rgb, vec3f(0.0)), vec3f(24.0)) * P.x, P.x); }`,
      { targets: [{ format: 'rgba16float', blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } }] });
    this.kDown = g.render('post.down', T, FS + /* wgsl */`@fragment fn fs(v: VO) -> @location(0) vec4f { let t = 1.0 / vec2f(textureDimensions(src)); var c = textureSampleLevel(src, smp, v.uv, 0.0).rgb * 0.25;
      for (var i = 0; i < 4; i++) { let o = vec2f(f32(i & 1) * 2.0 - 1.0, f32(i >> 1) * 2.0 - 1.0); c += textureSampleLevel(src, smp, v.uv + o * t * 1.0, 0.0).rgb * 0.125; c += textureSampleLevel(src, smp, v.uv + vec2f(select(o.x, 0.0, i > 1), select(0.0, o.x, i > 1)) * t * 2.0, 0.0).rgb * 0.0625; } return vec4f(c, 1.0); }`, { targets: [{ format: 'rgba16float' }] });
    this.kUp = g.render('post.up', T, FS + /* wgsl */`@fragment fn fs(v: VO) -> @location(0) vec4f { let t = 1.0 / vec2f(textureDimensions(src)); var c = textureSampleLevel(src, smp, v.uv, 0.0).rgb * 0.28;
      for (var i = 0; i < 8; i++) { let a = f32(i) * 0.7853982; c += textureSampleLevel(src, smp, v.uv + vec2f(cos(a), sin(a)) * t * 1.4, 0.0).rgb * 0.09; } return vec4f(c, 1.0); }`,
      { targets: [{ format: 'rgba16float', blend: { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } }] });
    this.kFinal = g.render('post.final', { src: TEX(dummy.createView()), blm: TEX(dummy.createView()), smp: SAMP(g.linear), P: U(this.P.buf, 'array<vec4f, 2>') }, FS + /* wgsl */`
      fn tone(c0: vec3f) -> vec3f {                       // 中性曲线：中间调保色，高光向白收敛
        var c = c0; let x = min(c.r, min(c.g, c.b)); let off = select(0.04, x - 6.25 * x * x, x < 0.08); c -= off;
        let pk = max(c.r, max(c.g, c.b)); let st = 0.72; if (pk < st) { return c; }
        let d = 1.0 - st; let np = 1.0 - d * d / (pk + d - st); c *= np / pk; let g = 1.0 - 1.0 / (0.13 * (pk - np) + 1.0); return mix(c, vec3f(np), g);
      }
      fn srgb(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c < vec3f(0.0031308)); }
      @fragment fn fs(v: VO) -> @location(0) vec4f {
        var c = textureLoad(src, vec2i(v.p.xy), 0).rgb; let b = textureSampleLevel(blm, smp, v.uv, 0.0).rgb;
        c = c * 0.955 + b * 0.034;
        let q = v.uv - 0.5; c *= 1.0 - 0.50 * smoothstep(0.18, 0.85, dot(q, q) * 1.9);
        c = tone(c * P[0].y * P[0].z);
        let n = fract(52.9829189 * fract(dot(v.p.xy, vec2f(0.06711056, 0.00583715)))) - 0.5;
        return vec4f(srgb(c) + n / 255.0, 1.0);
      }`, { targets: [{ format: this.format }] });
  }

  resize(w, h) {
    if (this.w === w && this.h === h) return false;
    const g = this.g; this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    this.tex?.forEach((t) => t.destroy());
    const u = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.accum = g.texture('accum', [w, h], 'rgba16float', u | GPUTextureUsage.COPY_SRC); this.tex = [this.accum];
    this.accumV = this.accum.createView();
    this.blm = [];
    for (let i = 0; i < LV; i++) { const t = g.texture('blm' + i, [Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))], 'rgba16float', u); this.tex.push(t); this.blm.push(t.createView()); }
    this.gDown = this.blm.map((_, i) => this.kDown.with({ src: TEX(i ? this.blm[i - 1] : this.accumV) }));
    this.gUp = this.blm.map((v) => this.kUp.with({ src: TEX(v) }));
    this.gFinal = this.kFinal.with({ src: TEX(this.accumV), blm: TEX(this.blm[0]) });
    return true;
  }

  begin(n, exposure = 1, fade = 1) { this.P.f.set([1 / n, exposure, fade, 0]); this.P.flush(); this.first = true; }
  // 累积一个采样
  add(e, hdrView) {
    this._addG ??= new WeakMap(); let gr = this._addG.get(hdrView); if (!gr) { gr = this.kAdd.with({ src: TEX(hdrView) }); this._addG.set(hdrView, gr); }
    const p = e.beginRenderPass({ colorAttachments: [{ view: this.accumV, loadOp: this.first ? 'clear' : 'load', clearValue: [0, 0, 0, 0], storeOp: 'store' }] });
    this.kAdd.draw(p, 3, 1, gr); p.end(); this.first = false;
  }
  finish(e, target) {
    const run = (k, gr, view, load) => { const p = e.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); k.draw(p, 3, 1, gr); p.end(); };
    for (let i = 0; i < LV; i++) run(this.kDown, this.gDown[i], this.blm[i], 'clear');
    for (let i = LV - 1; i > 0; i--) run(this.kUp, this.gUp[i], this.blm[i - 1], 'load');
    run(this.kFinal, this.gFinal, target ?? this.ctx.getCurrentTexture().createView(), 'clear');
  }
}
