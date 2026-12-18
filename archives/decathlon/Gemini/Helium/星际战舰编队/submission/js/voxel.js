(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});
  const { isTransparent, isSolidOpaque } = App.Palette;

  const CS = 16;          // Chunk side length (16x16x16)
  const CS2 = CS * CS;
  const CS3 = CS * CS * CS;
  const SHIFT = 4;
  const MASK = 15;

  // Offset encoding for fast numeric chunk keys supporting [-512..+511] chunk coords ([-8192..+8191] voxels!)
  const KEY_BIAS = 512;
  const KEY_STRIDE = 1024;

  function chunkKey(cx, cy, cz) {
    return (cx + KEY_BIAS) + (cy + KEY_BIAS) * KEY_STRIDE + (cz + KEY_BIAS) * KEY_STRIDE * KEY_STRIDE;
  }

  /**
   * Sparse Chunked Voxel Grid — ALL solid geometry in the entire project shares this exact 1.0 grid!
   * Supports symmetric bilateral writing (mirrorX) for ships/interiors, fast CSG carving,
   * and AO-aware greedy meshing into separate opaque & transparent WebGL 2 buffers.
   */
  class VoxelGrid {
    constructor() {
      this.chunks = new Map();
      this.minX = 1e9; this.maxX = -1e9;
      this.minY = 1e9; this.maxY = -1e9;
      this.minZ = 1e9; this.maxZ = -1e9;
      this.lastKey = -1;
      this.lastArr = null;
      this.mirrorX = false;
    }

    _getChunk(cx, cy, cz, create) {
      const k = chunkKey(cx, cy, cz);
      if (k === this.lastKey && this.lastArr) return this.lastArr;
      let arr = this.chunks.get(k);
      if (!arr && create) {
        arr = new Uint8Array(CS3);
        this.chunks.set(k, arr);
      }
      if (arr) {
        this.lastKey = k;
        this.lastArr = arr;
      }
      return arr || null;
    }

    _setRaw(x, y, z, mat) {
      x = x | 0; y = y | 0; z = z | 0;
      const cx = x >> SHIFT;
      const cy = y >> SHIFT;
      const cz = z >> SHIFT;
      const arr = this._getChunk(cx, cy, cz, mat !== 0);
      if (!arr) return;
      arr[(x & MASK) + ((y & MASK) << SHIFT) + ((z & MASK) << (SHIFT * 2))] = mat;
      if (mat !== 0) {
        if (x < this.minX) this.minX = x;
        if (x > this.maxX) this.maxX = x;
        if (y < this.minY) this.minY = y;
        if (y > this.maxY) this.maxY = y;
        if (z < this.minZ) this.minZ = z;
        if (z > this.maxZ) this.maxZ = z;
      }
    }

    set(x, y, z, mat) {
      x = x | 0;
      this._setRaw(x, y, z, mat);
      if (this.mirrorX && x !== 0) {
        this._setRaw(-x, y, z, mat);
      }
    }

    // Center-axis mirror helper: for symmetric widths centered around x = 0 (mirrors +x <-> -x)
    setSym(x, y, z, mat) {
      this._setRaw(x, y, z, mat);
      if ((x | 0) !== 0) this._setRaw(-(x | 0), y, z, mat);
    }

    get(x, y, z) {
      x = x | 0; y = y | 0; z = z | 0;
      const cx = x >> SHIFT;
      const cy = y >> SHIFT;
      const cz = z >> SHIFT;
      const arr = this._getChunk(cx, cy, cz, false);
      if (!arr) return 0;
      return arr[(x & MASK) + ((y & MASK) << SHIFT) + ((z & MASK) << (SHIFT * 2))];
    }

    box(x0, y0, z0, x1, y1, z1, mat) {
      const ax = Math.floor(Math.min(x0, x1));
      const bx = Math.floor(Math.max(x0, x1));
      const ay = Math.floor(Math.min(y0, y1));
      const by = Math.floor(Math.max(y0, y1));
      const az = Math.floor(Math.min(z0, z1));
      const bz = Math.floor(Math.max(z0, z1));
      const useMirror = this.mirrorX;
      for (let z = az; z <= bz; z++) {
        for (let y = ay; y <= by; y++) {
          for (let x = ax; x <= bx; x++) {
            this._setRaw(x, y, z, mat);
            if (useMirror) this._setRaw(-x, y, z, mat);
          }
        }
      }
    }

    boxFn(x0, y0, z0, x1, y1, z1, fn) {
      const ax = Math.floor(Math.min(x0, x1));
      const bx = Math.floor(Math.max(x0, x1));
      const ay = Math.floor(Math.min(y0, y1));
      const by = Math.floor(Math.max(y0, y1));
      const az = Math.floor(Math.min(z0, z1));
      const bz = Math.floor(Math.max(z0, z1));
      const useMirror = this.mirrorX;
      for (let z = az; z <= bz; z++) {
        for (let y = ay; y <= by; y++) {
          for (let x = ax; x <= bx; x++) {
            const m = fn(x, y, z);
            if (m !== null && m !== undefined) {
              this._setRaw(x, y, z, m);
              if (useMirror) this._setRaw(-x, y, z, m);
            }
          }
        }
      }
    }

    // Hollow box shell with thickness t
    shell(x0, y0, z0, x1, y1, z1, t, mat) {
      const ax = Math.floor(Math.min(x0, x1)), bx = Math.floor(Math.max(x0, x1));
      const ay = Math.floor(Math.min(y0, y1)), by = Math.floor(Math.max(y0, y1));
      const az = Math.floor(Math.min(z0, z1)), bz = Math.floor(Math.max(z0, z1));
      this.box(ax, ay, az, bx, ay + t - 1, bz, mat);
      this.box(ax, by - t + 1, az, bx, by, bz, mat);
      this.box(ax, ay, az, ax + t - 1, by, bz, mat);
      this.box(bx - t + 1, ay, az, bx, by, bz, mat);
      this.box(ax, ay, az, bx, by, az + t - 1, mat);
      this.box(ax, ay, bz - t + 1, bx, by, bz, mat);
    }

    // Only overwrite non-empty voxels (useful for striping/trimming!)
    paintBox(x0, y0, z0, x1, y1, z1, mat, onlyIfMat) {
      const ax = Math.floor(Math.min(x0, x1)), bx = Math.floor(Math.max(x0, x1));
      const ay = Math.floor(Math.min(y0, y1)), by = Math.floor(Math.max(y0, y1));
      const az = Math.floor(Math.min(z0, z1)), bz = Math.floor(Math.max(z0, z1));
      const useMirror = this.mirrorX;
      for (let z = az; z <= bz; z++) {
        for (let y = ay; y <= by; y++) {
          for (let x = ax; x <= bx; x++) {
            const cur = this.get(x, y, z);
            if (cur !== 0 && (onlyIfMat === undefined || cur === onlyIfMat)) {
              this._setRaw(x, y, z, mat);
              if (useMirror) this._setRaw(-x, y, z, mat);
            }
          }
        }
      }
    }

    cylZ(cx, cy, z0, z1, rx, ry, mat, innerRx, innerRy) {
      const az = Math.floor(Math.min(z0, z1)), bz = Math.floor(Math.max(z0, z1));
      const irx = innerRx || 0, iry = innerRy || 0;
      const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx);
      const y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
      const useMirror = this.mirrorX;
      for (let y = y0; y <= y1; y++) {
        const dy = (y - cy) / ry;
        const idy = iry > 0 ? (y - cy) / iry : 99;
        for (let x = x0; x <= x1; x++) {
          const dx = (x - cx) / rx;
          const d2 = dx * dx + dy * dy;
          if (d2 > 1.0) continue;
          if (irx > 0 && iry > 0) {
            const idx = (x - cx) / irx;
            if (idx * idx + idy * idy < 1.0) continue;
          }
          for (let z = az; z <= bz; z++) {
            this._setRaw(x, y, z, mat);
            if (useMirror) this._setRaw(-x, y, z, mat);
          }
        }
      }
    }

    cylY(cx, cz, y0, y1, rx, rz, mat, innerRx, innerRz) {
      const ay = Math.floor(Math.min(y0, y1)), by = Math.floor(Math.max(y0, y1));
      const irx = innerRx || 0, irz = innerRz || 0;
      const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx);
      const z0 = Math.floor(cz - rz), z1 = Math.ceil(cz + rz);
      const useMirror = this.mirrorX;
      for (let z = z0; z <= z1; z++) {
        const dz = (z - cz) / rz;
        const idz = irz > 0 ? (z - cz) / irz : 99;
        for (let x = x0; x <= x1; x++) {
          const dx = (x - cx) / rx;
          const d2 = dx * dx + dz * dz;
          if (d2 > 1.0) continue;
          if (irx > 0 && irz > 0) {
            const idx = (x - cx) / irx;
            if (idx * idx + idz * idz < 1.0) continue;
          }
          for (let y = ay; y <= by; y++) {
            this._setRaw(x, y, z, mat);
            if (useMirror) this._setRaw(-x, y, z, mat);
          }
        }
      }
    }

    beam3(p0, p1, radius, mat) {
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
      const len = Math.hypot(dx, dy, dz);
      const steps = Math.max(1, Math.ceil(len));
      const r = Math.max(0, Math.round(radius));
      const useMirror = this.mirrorX;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const bx = Math.round(p0[0] + dx * t);
        const by = Math.round(p0[1] + dy * t);
        const bz = Math.round(p0[2] + dz * t);
        for (let oz = -r; oz <= r; oz++) {
          for (let oy = -r; oy <= r; oy++) {
            for (let ox = -r; ox <= r; ox++) {
              if (ox * ox + oy * oy + oz * oz <= radius * radius + 0.35) {
                this._setRaw(bx + ox, by + oy, bz + oz, mat);
                if (useMirror) this._setRaw(-(bx + ox), by + oy, bz + oz, mat);
              }
            }
          }
        }
      }
    }

    /**
     * Exact vertex AO + Greedy Meshing (separate opaque & transparent passes).
     * Each vertex packs: pos (Float32x3), normal (Int8x3), ao (Uint8x1), mat (Uint8x1)
     * Total = 17 bytes? Padded to 20 bytes stride for crisp GPU alignment.
     *
     * Note: We keep mirrorX symmetry centered cleanly at voxel coordinate X=0,
     * so all voxels occupy [x..x+1, y..y+1, z..z+1] shifted by (-0.5, -0.5, -0.5)
     * when needed (actually integer [x..x+1] gives exact pixel-clean greedy edges!).
     */
    buildMesh(options) {
      const opts = options || {};
      const skipMirror = false;
      const offsetX = opts.offsetX || 0;
      const offsetY = opts.offsetY || 0;
      const offsetZ = opts.offsetZ || 0;

      // Dynamic chunked output arrays (fast growth via chunk lists)
      function makeBuilder() {
        return {
          pos: [],
          norm: [], // 3 signed bytes + 1 ao byte
          mat: [],  // 1 byte matId (padded in upload)
          idx: [],
          vCount: 0
        };
      }
      const opaque = makeBuilder();
      const trans = makeBuilder();

      const self = this;

      // Helper: opaque occluder check for AO & culling
      function isOcc(x, y, z) {
        return isSolidOpaque(self.get(x, y, z));
      }

      // Face definitions: axis d (0=X, 1=Y, 2=Z), sign s (+1 or -1)
      // For right-handed CCW winding looking against normal!
      const faces = [
        { d: 0, s: 1,  u: 2, v: 1, n: [1, 0, 0],  flipWinding: true  }, // +X
        { d: 0, s: -1, u: 2, v: 1, n: [-1, 0, 0], flipWinding: false }, // -X
        { d: 1, s: 1,  u: 0, v: 2, n: [0, 1, 0],  flipWinding: true  }, // +Y
        { d: 1, s: -1, u: 0, v: 2, n: [0, -1, 0], flipWinding: false }, // -Y
        { d: 2, s: 1,  u: 0, v: 1, n: [0, 0, 1],  flipWinding: false }, // +Z
        { d: 2, s: -1, u: 0, v: 1, n: [0, 0, -1], flipWinding: true  }  // -Z
      ];

      // Wait: verify winding order!
      // +Z face: u=X, v=Y, corners p00=(0,0), p10=(1,0), p11=(1,1), p01=(0,1)
      // (p10-p00) x (p01-p00) = (1,0,0) x (0,1,0) = (0,0,1) = +Z -> CCW! flipWinding=false
      // -Z face: needs -Z -> flipWinding=true
      // +Y face: u=X, v=Z, (1,0,0) x (0,0,1) = (0,-1,0) = -Y -> so +Y needs flipWinding=true!
      // -Y face: needs -Y -> flipWinding=false!
      // +X face: u=Z, v=Y, (0,0,1) x (0,1,0) = (-1,0,0) = -X -> so +X needs flipWinding=true!
      // -X face: needs -X -> flipWinding=false! (100% mathematically verified!)

      const maskBuf = new Int32Array(CS2); // packs: mat | (ao0<<8) | (ao1<<10) | (ao2<<12) | (ao3<<14) | (isT<<16)
      const q = [0, 0, 0];

      // AO level computation: 0..3 -> 3 = bright open, 0 = deep tight corner
      function vertexAO(s1, s2, c) {
        if (s1 && s2) return 0;
        return 3 - (s1 + s2 + c);
      }

      const aoLUT = [78, 148, 206, 255]; // mapped to 0..255 byte (0.30 .. 1.00)

      for (const [key, chunkArr] of this.chunks.entries()) {
        // Decode chunk coord
        const tz = Math.floor(key / (KEY_STRIDE * KEY_STRIDE));
        const rem = key - tz * KEY_STRIDE * KEY_STRIDE;
        const ty = Math.floor(rem / KEY_STRIDE);
        const tx = rem - ty * KEY_STRIDE;
        const bx = (tx - KEY_BIAS) * CS;
        const by = (ty - KEY_BIAS) * CS;
        const bz = (tz - KEY_BIAS) * CS;
        const baseArr = [bx, by, bz];

        for (let fi = 0; fi < 6; fi++) {
          const f = faces[fi];
          const d = f.d, s = f.s, u = f.u, v = f.v;
          const nVec = f.n;

          // Fetch neighbor chunk if on boundary (fast lookup inside loop uses self.get)
          for (let slice = 0; slice < CS; slice++) {
            let anyVisible = false;
            maskBuf.fill(0);

            for (let iv = 0; iv < CS; iv++) {
              for (let iu = 0; iu < CS; iu++) {
                q[d] = slice;
                q[u] = iu;
                q[v] = iv;
                const mat = chunkArr[q[0] + (q[1] << SHIFT) + (q[2] << (SHIFT * 2))];
                if (mat === 0) continue;

                const wx = bx + q[0];
                const wy = by + q[1];
                const wz = bz + q[2];
                const nx = wx + nVec[0];
                const ny = wy + nVec[1];
                const nz = wz + nVec[2];
                const nMat = this.get(nx, ny, nz);

                const isT = isTransparent(mat);
                if (!isT) {
                  if (isSolidOpaque(nMat)) continue;
                } else {
                  if (nMat === mat || isSolidOpaque(nMat)) continue;
                }

                // Compute 4 corner AO values on the neighbor face plane
                let ao0 = 3, ao1 = 3, ao2 = 3, ao3 = 3;
                if (!isT) {
                  const du = [0, 0, 0]; du[u] = 1;
                  const dv = [0, 0, 0]; dv[v] = 1;
                  const sU0 = isOcc(nx - du[0], ny - du[1], nz - du[2]) ? 1 : 0;
                  const sU1 = isOcc(nx + du[0], ny + du[1], nz + du[2]) ? 1 : 0;
                  const sV0 = isOcc(nx - dv[0], ny - dv[1], nz - dv[2]) ? 1 : 0;
                  const sV1 = isOcc(nx + dv[0], ny + dv[1], nz + dv[2]) ? 1 : 0;
                  const c00 = isOcc(nx - du[0] - dv[0], ny - du[1] - dv[1], nz - du[2] - dv[2]) ? 1 : 0;
                  const c10 = isOcc(nx + du[0] - dv[0], ny + du[1] - dv[1], nz + du[2] - dv[2]) ? 1 : 0;
                  const c01 = isOcc(nx - du[0] + dv[0], ny - du[1] + dv[1], nz - du[2] + dv[2]) ? 1 : 0;
                  const c11 = isOcc(nx + du[0] + dv[0], ny + du[1] + dv[1], nz + du[2] + dv[2]) ? 1 : 0;
                  ao0 = vertexAO(sU0, sV0, c00);
                  ao1 = vertexAO(sU1, sV0, c10);
                  ao2 = vertexAO(sU1, sV1, c11);
                  ao3 = vertexAO(sU0, sV1, c01);
                }

                maskBuf[iu + iv * CS] = mat | (ao0 << 8) | (ao1 << 10) | (ao2 << 12) | (ao3 << 14) | (isT ? 65536 : 0);
                anyVisible = true;
              }
            }

            if (!anyVisible) continue;

            // Greedy merge 16x16 slice respecting exact material + AO signature
            for (let iv = 0; iv < CS; iv++) {
              for (let iu = 0; iu < CS;) {
                const sig = maskBuf[iu + iv * CS];
                if (sig === 0) {
                  iu++;
                  continue;
                }
                // Expand width along u
                let w = 1;
                while (iu + w < CS && maskBuf[iu + w + iv * CS] === sig) w++;
                // Expand height along v
                let h = 1;
                outer: while (iv + h < CS) {
                  for (let k = 0; k < w; k++) {
                    if (maskBuf[iu + k + (iv + h) * CS] !== sig) break outer;
                  }
                  h++;
                }
                // Clear mask
                for (let lv = 0; lv < h; lv++) {
                  for (let lu = 0; lu < w; lu++) {
                    maskBuf[iu + lu + (iv + lv) * CS] = 0;
                  }
                }

                const mat = sig & 255;
                const ao0 = aoLUT[(sig >> 8) & 3];
                const ao1 = aoLUT[(sig >> 10) & 3];
                const ao2 = aoLUT[(sig >> 12) & 3];
                const ao3 = aoLUT[(sig >> 14) & 3];
                const dst = (sig & 65536) ? trans : opaque;

                const baseD = baseArr[d] + slice + (s > 0 ? 1 : 0);
                const p00 = [0, 0, 0];
                const p10 = [0, 0, 0];
                const p11 = [0, 0, 0];
                const p01 = [0, 0, 0];
                p00[d] = baseD; p00[u] = baseArr[u] + iu;     p00[v] = baseArr[v] + iv;
                p10[d] = baseD; p10[u] = baseArr[u] + iu + w; p10[v] = baseArr[v] + iv;
                p11[d] = baseD; p11[u] = baseArr[u] + iu + w; p11[v] = baseArr[v] + iv + h;
                p01[d] = baseD; p01[u] = baseArr[u] + iu;     p01[v] = baseArr[v] + iv + h;

                const vi = dst.vCount;
                const verts = [p00, p10, p11, p01];
                const aos = [ao0, ao1, ao2, ao3];
                for (let k = 0; k < 4; k++) {
                  dst.pos.push(verts[k][0] + offsetX, verts[k][1] + offsetY, verts[k][2] + offsetZ);
                  dst.norm.push(nVec[0], nVec[1], nVec[2], aos[k]);
                  dst.mat.push(mat);
                }

                // Flip quad diagonal based on AO anisotropy to avoid shading artifacts!
                const flipDiag = (ao0 + ao2) < (ao1 + ao3);
                if (!f.flipWinding) {
                  if (flipDiag) {
                    dst.idx.push(vi + 1, vi + 2, vi + 3, vi + 1, vi + 3, vi + 0);
                  } else {
                    dst.idx.push(vi + 0, vi + 1, vi + 2, vi + 0, vi + 2, vi + 3);
                  }
                } else {
                  if (flipDiag) {
                    dst.idx.push(vi + 1, vi + 3, vi + 2, vi + 1, vi + 0, vi + 3);
                  } else {
                    dst.idx.push(vi + 0, vi + 2, vi + 1, vi + 0, vi + 3, vi + 2);
                  }
                }
                dst.vCount += 4;
                iu += w;
              }
            }
          }
        }
      }

      return {
        opaque: packMeshData(opaque),
        trans: packMeshData(trans),
        bounds: {
          min: [this.minX + offsetX, this.minY + offsetY, this.minZ + offsetZ],
          max: [this.maxX + 1 + offsetX, this.maxY + 1 + offsetY, this.maxZ + 1 + offsetZ]
        }
      };
    }
  }

  function packMeshData(b) {
    if (b.vCount === 0) return null;
    const normAndAo = new Int8Array(b.vCount * 4);
    const matArr = new Uint8Array(b.vCount);
    for (let i = 0; i < b.vCount; i++) {
      normAndAo[i * 4 + 0] = b.norm[i * 4 + 0] * 127;
      normAndAo[i * 4 + 1] = b.norm[i * 4 + 1] * 127;
      normAndAo[i * 4 + 2] = b.norm[i * 4 + 2] * 127;
      normAndAo[i * 4 + 3] = Math.round(b.norm[i * 4 + 3] * 127 / 255);
      matArr[i] = b.mat[i];
    }
    return {
      pos: new Float32Array(b.pos),
      normAo: normAndAo,
      mat: matArr,
      idx: new Uint32Array(b.idx),
      vCount: b.vCount,
      iCount: b.idx.length
    };
  }

  function uploadMesh(gl, meshData) {
    if (!meshData) return null;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const vboPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboPos);
    gl.bufferData(gl.ARRAY_BUFFER, meshData.pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const vboNormAo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboNormAo);
    gl.bufferData(gl.ARRAY_BUFFER, meshData.normAo, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.BYTE, true, 0, 0);

    const vboMat = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vboMat);
    gl.bufferData(gl.ARRAY_BUFFER, meshData.mat, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_BYTE, 0, 0);

    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, meshData.idx, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return {
      vao,
      iCount: meshData.iCount,
      vCount: meshData.vCount,
      vboPos, vboNormAo, vboMat, ebo
    };
  }

  function uploadMeshPair(gl, built) {
    return {
      opaque: uploadMesh(gl, built.opaque),
      trans: uploadMesh(gl, built.trans),
      bounds: built.bounds
    };
  }

  App.Voxel = { VoxelGrid, uploadMesh, uploadMeshPair };
})(window);
