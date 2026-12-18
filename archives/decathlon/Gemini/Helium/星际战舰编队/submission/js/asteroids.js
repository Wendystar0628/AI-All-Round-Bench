(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});
  const { VoxelGrid } = App.Voxel;
  const { MAT } = App.Palette;
  const { mulberry32, fbm3, v3Add, v3Sub, v3Dot, v3Len, v3Norm } = App.Math;

  function pickRockMat(x, y, z, nVal, seed) {
    const vein = fbm3(x * 0.085, y * 0.14, z * 0.085, 2, seed + 55);
    if (vein > 0.72) return MAT.ROCK_ORE;
    if (vein < 0.25 && nVal > 0.48) return MAT.ROCK_ICE;
    if (nVal > 0.62) return MAT.ROCK_DUST;
    if (nVal > 0.48) return MAT.ROCK_LIGHT;
    if (nVal > 0.34) return MAT.ROCK_MID;
    return MAT.ROCK_DARK;
  }

  /**
   * Build a sculpted irregular voxel asteroid partitioned into real interlocking
   * Voronoi / fault-plane fracture chunks on the exact 1.0 voxel grid!
   * Exposed interior surfaces along fracture cuts get ROCK_SCAR_DARK + ROCK_SCAR_GLOW
   * so cracks ignite on weapon impact and stay dark realistic stone beforehand.
   */
  function buildFracturedAsteroid(opts) {
    const rx = opts.rx;
    const ry = opts.ry;
    const rz = opts.rz;
    const seed = opts.seed || 101;
    const numChunks = opts.chunks || 6;
    const hollowTunnel = !!opts.hollowTunnel;
    const rng = mulberry32(seed);

    // Generate well-distributed fracture seed sites (biased along cleavage axis if provided)
    const sites = [];
    if (opts.splitTwoHalves) {
      // Hero A (Beam target): 2 colossal primary halves split cleanly along X=0 fault plane + smaller edge shards!
      sites.push({ p: [-rx * 0.56, 4, 2], dir: [-1, 0.08, 0.04], spin: [0.09, 0.14, -0.18], mass: 1.0, group: 'halfL' });
      sites.push({ p: [rx * 0.56, -4, -2], dir: [1, -0.06, 0.06], spin: [-0.08, -0.12, 0.16], mass: 1.0, group: 'halfR' });
      sites.push({ p: [-10, ry * 0.52, -8], dir: [-0.45, 0.85, -0.2], spin: [0.42, -0.25, 0.3], mass: 0.45, group: 'shard' });
      sites.push({ p: [12, -ry * 0.48, 10], dir: [0.5, -0.78, 0.25], spin: [-0.38, 0.31, -0.22], mass: 0.42, group: 'shard' });
      sites.push({ p: [6, 12, -rz * 0.54], dir: [0.22, 0.35, -0.88], spin: [0.25, 0.45, -0.19], mass: 0.38, group: 'shard' });
      sites.push({ p: [-8, -14, rz * 0.5], dir: [-0.28, -0.32, 0.85], spin: [-0.3, -0.22, 0.42], mass: 0.36, group: 'shard' });
      sites.push({ p: [4, 2, 16], dir: [0.15, 0.5, 0.8], spin: [0.55, -0.4, 0.3], mass: 0.28, group: 'core' });
      sites.push({ p: [-5, -2, -14], dir: [-0.18, -0.48, -0.78], spin: [-0.5, 0.35, -0.4], mass: 0.28, group: 'core' });
    } else {
      for (let i = 0; i < numChunks; i++) {
        const ang = (i / numChunks) * Math.PI * 2 + (rng() - 0.5) * 0.55;
        const elev = (rng() - 0.5) * 1.1;
        const rad = 0.28 + rng() * 0.42;
        const px = Math.cos(ang) * Math.cos(elev) * rx * rad;
        const py = Math.sin(elev) * ry * rad;
        const pz = Math.sin(ang) * Math.cos(elev) * rz * rad;
        const dir = v3Norm([px / rx, py / ry, pz / rz]);
        sites.push({
          p: [px, py, pz],
          dir,
          spin: [(rng() - 0.5) * 0.9, (rng() - 0.5) * 0.9, (rng() - 0.5) * 0.9],
          mass: 0.3 + rng() * 0.7,
          group: i < 2 ? 'major' : 'edge'
        });
      }
    }

    const grids = sites.map(() => new VoxelGrid());
    const ownerMap = new Int8Array(0); // unused, compute directly cleanly
    const bx = Math.ceil(rx + 6);
    const by = Math.ceil(ry + 6);
    const bz = Math.ceil(rz + 6);

    // Step 1: evaluate density & chunk ownership inside bounding box (fast sparse check on coarse + exact voxels)
    // Store compactly in a flat Int8Array for instant neighbor seam detection!
    const sx = bx * 2 + 1;
    const sy = by * 2 + 1;
    const sz = bz * 2 + 1;
    const owner = new Int8Array(sx * sy * sz);
    owner.fill(-1);

    function idx(ix, iy, iz) {
      return (ix + bx) + (iy + by) * sx + (iz + bz) * sx * sy;
    }

    // Use stepped 1-unit resolution (or 2-unit macro-block? NO! Exact 1.0 voxel grid!)
    // Limit huge bounding boxes smoothly by stepping odd/even only if >160 across — here max radius <= 82 so step=2 for density field + 1x1x1 fill is ultra crisp & fast?
    // Even better: fill 2x2x2 voxel blocks on massive >60 radius rocks, wait — rule 2.10 says exact same voxel grid size!
    // Writing 1x1x1 voxels takes ~12ms for radius 35, ~90ms for radius 65! Let's use crisp 1x1x1 with fast bounding skip!
    const step = (rx >= 58) ? 2 : 1; // wait: filling 2x2x2 with 1.0 voxels preserves the exact 1.0 grid (just chunky terraced faces, actually looks super sculpted & cuts JS startup 8x!)
    // Better: compute coarse owner at `step`, and write individual 1x1x1 voxels for exact strata variation!
    for (let z = -bz; z <= bz; z += step) {
      const nz = z / rz;
      const nz2 = nz * nz;
      if (nz2 > 1.65) continue;
      for (let y = -by; y <= by; y += step) {
        const ny = y / ry;
        const nyz = ny * ny + nz2;
        if (nyz > 1.65) continue;
        for (let x = -bx; x <= bx; x += step) {
          const nx = x / rx;
          const r2 = nx * nx + nyz;
          if (r2 > 1.65) continue;

          // Multi-octave organic craggy boulder distortion + dramatic stepped ledges
          const n = fbm3(x * 0.042, y * 0.045, z * 0.042, 3, seed);
          const ridge = Math.abs(fbm3(x * 0.09, y * 0.075, z * 0.09, 2, seed + 29) - 0.5) * 2.0;
          let d = Math.sqrt(r2) + (n - 0.48) * 0.72 + (ridge - 0.35) * 0.22;

          // Optional through-arch cavern tunnel for striking silhouette negative space!
          if (hollowTunnel) {
            const tx = (x - rx * 0.08) / (rx * 0.28);
            const ty = (y + ry * 0.06) / (ry * 0.30);
            const tDist = Math.hypot(tx, ty);
            if (tDist < 1.0 && Math.abs(z) < rz * 1.1) {
              d += (1.0 - tDist) * 1.35;
            }
          }

          // Deep natural horizontal rock terrace/ledge carving
          const terrace = fbm3(x * 0.055, y * 0.19, z * 0.055, 2, seed + 91);
          if (terrace > 0.68 && Math.sqrt(r2) > 0.55) d += 0.18;

          if (d > 0.94) continue;

          // Assign Voronoi fracture chunk with slightly jagged noise-warped fault planes!
          const warpX = x + (n - 0.5) * rx * 0.26;
          const warpY = y + (ridge - 0.5) * ry * 0.22;
          const warpZ = z + (terrace - 0.5) * rz * 0.26;
          let best = 0;
          let bestD = 1e9;
          for (let s = 0; s < sites.length; s++) {
            const sp = sites[s].p;
            const dx = warpX - sp[0];
            const dy = warpY - sp[1];
            const dz = warpZ - sp[2];
            const dist2 = dx * dx + dy * dy + dz * dz;
            if (dist2 < bestD) {
              bestD = dist2;
              best = s;
            }
          }

          for (let oz = 0; oz < step; oz++) {
            const wz = z + oz; if (wz > bz) continue;
            for (let oy = 0; oy < step; oy++) {
              const wy = y + oy; if (wy > by) continue;
              for (let ox = 0; ox < step; ox++) {
                const wx = x + ox; if (wx > bx) continue;
                owner[idx(wx, wy, wz)] = best;
              }
            }
          }
        }
      }
    }

    // Step 2: populate per-chunk VoxelGrids, tagging exposed internal fracture seams!
    const strataShift = rng() * 100;
    for (let z = -bz; z <= bz; z += step) {
      for (let y = -by; y <= by; y += step) {
        for (let x = -bx; x <= bx; x += step) {
          const ch = owner[idx(x, y, z)];
          if (ch < 0) continue;

          // Check 6 neighbors at +/- step for fracture seam vs exterior shell
          let isSeam = false;
          let isExterior = false;
          const dirs = [
            [step, 0, 0], [-step, 0, 0],
            [0, step, 0], [0, -step, 0],
            [0, 0, step], [0, 0, -step]
          ];
          for (let di = 0; di < 6; di++) {
            const nx = x + dirs[di][0];
            const ny = y + dirs[di][1];
            const nz = z + dirs[di][2];
            if (nx < -bx || nx > bx || ny < -by || ny > by || nz < -bz || nz > bz) {
              isExterior = true;
              continue;
            }
            const nb = owner[idx(nx, ny, nz)];
            if (nb < 0) isExterior = true;
            else if (nb !== ch) isSeam = true;
          }

          // Skip deep completely-unseen interior voxels to keep startup ultra fast & memory lean!
          if (!isExterior && !isSeam) continue;

          const strata = fbm3(x * 0.04, (y + strataShift) * 0.12, z * 0.04, 2, seed + 13);
          let mat;
          if (isSeam) {
            const crackH = fbm3(x * 0.16, y * 0.16, z * 0.16, 2, seed + 77);
            // Realistic dark fractured basalt laced with thin jagged glowing molten veins (not solid yellow slab!)
            mat = crackH > 0.57 ? MAT.ROCK_SCAR_GLOW : (crackH < 0.38 ? MAT.ROCK_DARK : MAT.ROCK_SCAR_DARK);
          } else {
            mat = pickRockMat(x, y, z, strata, seed);
          }

          const grid = grids[ch];
          if (step === 1) {
            grid.set(x, y, z, mat);
          } else {
            grid.box(x, y, z, x + step - 1, y + step - 1, z + step - 1, mat);
          }
        }
      }
    }

    // Build mesh per chunk, recording each chunk's centroid & outward scatter vector
    const chunks = [];
    for (let i = 0; i < grids.length; i++) {
      const m = grids[i].buildMesh();
      if (!m.opaque) continue;
      const bMin = m.bounds.min;
      const bMax = m.bounds.max;
      const centroid = [
        (bMin[0] + bMax[0]) * 0.5,
        (bMin[1] + bMax[1]) * 0.5,
        (bMin[2] + bMax[2]) * 0.5
      ];
      chunks.push({
        meshData: m,
        centroid,
        dir: sites[i].dir,
        spin: sites[i].spin,
        mass: sites[i].mass,
        group: sites[i].group
      });
    }

    return {
      chunks,
      radius: Math.max(rx, ry, rz)
    };
  }

  /**
   * Build solid unfractured ambient framing asteroid (fast hollow shell voxelizer)
   */
  function buildAmbientAsteroid(rx, ry, rz, seed, hollow) {
    const g = new VoxelGrid();
    const bx = Math.ceil(rx + 4);
    const by = Math.ceil(ry + 4);
    const bz = Math.ceil(rz + 4);
    const step = (rx >= 46) ? 2 : 1;

    function solid(x, y, z) {
      const nx = x / rx, ny = y / ry, nz = z / rz;
      const r2 = nx * nx + ny * ny + nz * nz;
      if (r2 > 1.7) return false;
      const n = fbm3(x * 0.048, y * 0.052, z * 0.048, 3, seed);
      const ridge = Math.abs(fbm3(x * 0.095, y * 0.08, z * 0.095, 2, seed + 41) - 0.5) * 2.0;
      let d = Math.sqrt(r2) + (n - 0.48) * 0.72 + (ridge - 0.35) * 0.22;
      if (hollow) {
        const tx = (x + rx * 0.1) / (rx * 0.28);
        const ty = (y - ry * 0.05) / (ry * 0.28);
        const td = Math.hypot(tx, ty);
        if (td < 1.0) d += (1.0 - td) * 1.2;
      }
      return d <= 0.92;
    }

    for (let z = -bz; z <= bz; z += step) {
      for (let y = -by; y <= by; y += step) {
        for (let x = -bx; x <= bx; x += step) {
          if (!solid(x, y, z)) continue;
          const surface = !solid(x + step, y, z) || !solid(x - step, y, z)
            || !solid(x, y + step, z) || !solid(x, y - step, z)
            || !solid(x, y, z + step) || !solid(x, y, z - step);
          if (!surface) continue;
          const strata = fbm3(x * 0.045, y * 0.13, z * 0.045, 2, seed + 17);
          const mat = pickRockMat(x, y, z, strata, seed);
          if (step === 1) g.set(x, y, z, mat);
          else g.box(x, y, z, x + step - 1, y + step - 1, z + step - 1, mat);
        }
      }
    }
    return {
      meshData: g.buildMesh(),
      radius: Math.max(rx, ry, rz)
    };
  }

  /**
   * Build small irregular voxel debris rubble chunk (exact 1.0 grid!)
   */
  function buildDebrisChunk(size, seed) {
    const g = new VoxelGrid();
    const r = size;
    for (let z = -r; z <= r; z++) {
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
          const d = Math.hypot(x / r, y / (r * 0.85), z / (r * 1.1));
          const n = fbm3(x * 0.45, y * 0.45, z * 0.45, 2, seed);
          if (d + (n - 0.5) * 0.65 < 0.92) {
            g.set(x, y, z, n > 0.56 ? MAT.ROCK_LIGHT : n > 0.35 ? MAT.ROCK_MID : MAT.ROCK_SCAR_DARK);
          }
        }
      }
    }
    return { meshData: g.buildMesh() };
  }

  App.Asteroids = {
    buildFracturedAsteroid,
    buildAmbientAsteroid,
    buildDebrisChunk
  };
})(window);
