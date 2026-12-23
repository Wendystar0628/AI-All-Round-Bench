export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true, desynchronized: false });
  if (!gl) throw new Error('需要 WebGL 2');
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_float_blend');
  return gl;
}
export function program(gl, vs, fs, name = '') {
  const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;precision highp samplerCube;precision highp sampler2DArrayShadow;precision highp usampler2D;\n' + src); gl.compileShader(s); return s; };
  const p = gl.createProgram(), a = mk(gl.VERTEX_SHADER, vs), b = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const l = [gl.getShaderInfoLog(a), gl.getShaderInfoLog(b), gl.getProgramInfoLog(p)].join('\n'); console.error('shader ' + name + ':\n' + l); throw new Error('shader ' + name + ': ' + l); }
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); let unit = 0; const samplers = {};
  gl.useProgram(p);
  for (let i = 0; i < n; i++) { const f = gl.getActiveUniform(p, i), nm = f.name.replace('[0]', ''), loc = gl.getUniformLocation(p, f.name); u[nm] = loc; if ([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_ARRAY_SHADOW, gl.UNSIGNED_INT_SAMPLER_2D, gl.SAMPLER_2D_ARRAY].includes(f.type)) { samplers[nm] = unit; gl.uniform1i(loc, unit++); } }
  return { p, u, samplers, use() { gl.useProgram(p); return this; },
    tex(nm, target, t) { if (nm in samplers) { gl.activeTexture(gl.TEXTURE0 + samplers[nm]); gl.bindTexture(target, t); } return this; },
    f(nm, ...v) { const l = u[nm]; if (l !== undefined) gl['uniform' + v.length + 'f'](l, ...v); return this; }, i(nm, v) { const l = u[nm]; if (l !== undefined) gl.uniform1i(l, v); return this; },
    v3(nm, v) { const l = u[nm]; if (l !== undefined) gl.uniform3fv(l, v); return this; }, v4(nm, v) { const l = u[nm]; if (l !== undefined) gl.uniform4fv(l, v); return this; }, m4(nm, m) { const l = u[nm]; if (l !== undefined) gl.uniformMatrix4fv(l, false, m instanceof Float32Array ? m : new Float32Array(m)); return this; } };
}
export function tex2D(gl, w, h, ifmt, fmt, type, filter = gl.NEAREST, data = null, wrap = gl.CLAMP_TO_EDGE) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t;
}
export function fbo(gl, colors, depth = null) {
  const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  colors.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
  const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s !== gl.FRAMEBUFFER_COMPLETE) console.error('fbo', s.toString(16)); return f;
}
