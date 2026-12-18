// Procedural HDR Equirectangular Environment Maps for realistic GGX metallic & non-metallic reflections!

const _envTextures = new Map();

export function getEnvironmentTexture(glManager, preset = 'forge') {
  if (_envTextures.has(preset)) return _envTextures.get(preset);

  const w = 256;
  const h = 128;
  const gl = glManager.gl;
  const useFloat = glManager.hasFloatRT;
  const data = useFloat ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4);

  const addLobe = (dx, dy, dz, lx, ly, lz, power, col, gain) => {
    const dot = Math.max(0, dx * lx + dy * ly + dz * lz);
    const k = Math.pow(dot, power) * gain;
    return [col[0] * k, col[1] * k, col[2] * k];
  };

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const phi = (v - 0.5) * Math.PI; // -pi/2 to +pi/2
    const cosP = Math.cos(phi), sinP = Math.sin(phi);
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const theta = (u - 0.5) * Math.PI * 2;
      const dx = cosP * Math.cos(theta);
      const dy = sinP;
      const dz = cosP * Math.sin(theta);

      let r = 0, g = 0, b = 0;
      if (preset === 'forge') {
        // Dramatic industrial blacksmith foundry: cool steel sky strip + fiery furnace hearth glow + bright studio rim softboxes!
        const horizon = Math.exp(-Math.pow(dy * 3.8, 2));
        const up = Math.max(0, dy);
        const dn = Math.max(0, -dy);
        // Base ambient dark slate ceiling / subtle cool steel floor
        r += 0.07 + up * 0.14 + dn * 0.06 + horizon * 0.10;
        g += 0.09 + up * 0.17 + dn * 0.06 + horizon * 0.12;
        b += 0.13 + up * 0.24 + dn * 0.08 + horizon * 0.16;

        // Sharp silver-warm key softbox overhead-front-right (crisp titanium bevel highlights!)
        let l = addLobe(dx, dy, dz, 0.55, 0.62, 0.56, 22, [0.96, 0.94, 0.92], 3.8);
        r += l[0]; g += l[1]; b += l[2];
        // Crisp cool cyan-steel rim strip behind-left (unmistakable metallic contrast!)
        l = addLobe(dx, dy, dz, -0.78, 0.42, -0.45, 24, [0.48, 0.80, 1.0], 4.2);
        r += l[0]; g += l[1]; b += l[2];
        // Subtle lower warm foundry ember kiss (restrained so quenched steel stays cool iron!)
        l = addLobe(dx, dy, dz, -0.35, -0.35, 0.86, 12, [1.0, 0.42, 0.12], 0.92);
        r += l[0]; g += l[1]; b += l[2];
        // Overhead crisp studio tube strip (bevel curves catch sleek linear silver reflections!)
        const strip = Math.exp(-Math.pow(dy - 0.52, 2) * 65.0) * Math.exp(-Math.pow(dz + 0.10, 2) * 3.5);
        r += strip * 1.65; g += strip * 1.75; b += strip * 1.95;
        // Side specular kicker strip right
        const kick = Math.exp(-Math.pow(dx - 0.90, 2) * 30.0) * Math.exp(-Math.pow(dy - 0.12, 2) * 16.0);
        r += kick * 1.85; g += kick * 1.75; b += kick * 1.65;
      } else if (preset === 'studio') {
        const up = Math.max(0, dy);
        r = 0.22 + up * 0.35; g = 0.24 + up * 0.38; b = 0.28 + up * 0.42;
        const k1 = addLobe(dx, dy, dz, 0.5, 0.7, 0.5, 14, [1, 0.97, 0.92], 3.5);
        const k2 = addLobe(dx, dy, dz, -0.7, 0.3, -0.6, 16, [0.75, 0.88, 1.0], 2.8);
        r += k1[0] + k2[0]; g += k1[1] + k2[1]; b += k1[2] + k2[2];
      } else if (preset === 'sunset') {
        const hor = Math.exp(-Math.pow(dy * 3.0, 2));
        r = 0.15 + hor * 0.75; g = 0.12 + hor * 0.35; b = 0.25 + Math.max(0, dy) * 0.4;
        const sun = addLobe(dx, dy, dz, -0.6, 0.22, -0.75, 48, [1.0, 0.65, 0.25], 6.0);
        r += sun[0]; g += sun[1]; b += sun[2];
      } else {
        // cool
        const up = Math.max(0, dy);
        r = 0.10 + up * 0.18; g = 0.15 + up * 0.26; b = 0.26 + up * 0.42;
        const rim = addLobe(dx, dy, dz, 0.6, 0.5, 0.6, 20, [0.7, 0.9, 1.0], 3.2);
        r += rim[0]; g += rim[1]; b += rim[2];
      }

      const idx = (y * w + x) * 4;
      if (useFloat) {
        data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 1.0;
      } else {
        data[idx] = Math.min(255, Math.round(r * 255));
        data[idx + 1] = Math.min(255, Math.round(g * 255));
        data[idx + 2] = Math.min(255, Math.round(b * 255));
        data[idx + 3] = 255;
      }
    }
  }

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D, 0,
    useFloat ? gl.RGBA16F : gl.RGBA8,
    w, h, 0,
    gl.RGBA,
    useFloat ? gl.FLOAT : gl.UNSIGNED_BYTE,
    data
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  _envTextures.set(preset, tex);
  return tex;
}
