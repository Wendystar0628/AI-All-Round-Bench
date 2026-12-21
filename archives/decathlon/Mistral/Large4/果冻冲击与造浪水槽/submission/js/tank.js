// ============================================================================
// 场景二：多密度小球 + 透明造浪水槽
// ============================================================================
import * as THREE from '../lib/three.module.js';
import { TANK } from './fluid.js';
import { WaterRenderer } from './water_render.js';
import { addLights } from './common.js';

export const GROUP_COLORS = [0xff5a4d, 0xffb14d, 0x53d769, 0x4d8dff];
export const GROUP_NAMES = ['低密度', '中低', '中高', '高密度'];
const BALL_R = 0.085;
const N_PER_GROUP = 3;

export class TankScene {
  constructor(fluid, hooks) {
    this.fluid = fluid;
    this.hooks = hooks; // {onSplash(strength), onClack(strength), onWaveLevel(v)}
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0e14);
    this.lights = addLights(this.scene);
    this.lights.key.shadow.camera.left = -3; this.lights.key.shadow.camera.right = 3;
    this.lights.key.shadow.camera.top = 3; this.lights.key.shadow.camera.bottom = -3;
    this.water = null; // 稍后由 bind() 创建
    this.balls = [];
    this.densities = [500, 850, 1150, 1600]; // kg/m³
    this.wave = { on: false, amp: 0.4, freq: 1.1, t: 0 };
    this.time = 0;
    this._buildTank();
    this._buildBalls();
    this._pendingDrops = [];
    this.waterLevel = fluid.waterLevel;
  }

  bind(renderer, camera) {
    this.renderer = renderer;
    this.camera = camera;
    this.water = new WaterRenderer(renderer, camera);
  }

  _buildTank() {
    const s = this.scene;
    const g = 0.03; // 玻璃厚度
    const matSlab = new THREE.MeshStandardMaterial({ color: 0x232a38, roughness: 0.55, metalness: 0.35 });
    // 底座
    const slab = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 1.7), matSlab);
    slab.position.set(0, -0.08, 0);
    slab.receiveShadow = true;
    s.add(slab);
    // 玻璃水槽（内腔尺寸见 TANK）
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbfe6ff, transparent: true, opacity: 0.08, roughness: 0.06, metalness: 0,
      side: THREE.DoubleSide, depthWrite: false
    });
    const W = TANK.maxX - TANK.minX, H = TANK.topY, D = TANK.maxZ - TANK.minZ;
    const cx = (TANK.minX + TANK.maxX) / 2, cz = (TANK.minZ + TANK.maxZ) / 2;
    const mkWall = (w, h, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, g), glassMat);
      m.position.set(x, y, z); m.rotation.y = ry;
      return m;
    };
    this.glassBack = mkWall(W + 2 * g, H + g, cx, H / 2, TANK.minZ - g / 2);
    this.glassLeft = mkWall(g, H + g, TANK.minX - g / 2, H / 2, cz);
    this.glassRight = mkWall(g, H + g, TANK.maxX + g / 2, H / 2, cz);
    this.glassFront = mkWall(W + 2 * g, H + g, cx, H / 2, TANK.maxZ + g / 2);
    s.add(this.glassBack, this.glassLeft, this.glassRight);
    // 前玻璃放进叠加层，水面合成之后再画
    this.overlay = new THREE.Scene();
    this.glassFront.renderOrder = 30;
    this.overlay.add(this.glassFront);
    // 玻璃边缘高光
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.85 });
    const box = new THREE.BoxGeometry(W + 2 * g, H + g, D + 2 * g);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(box), edgeMat);
    edges.position.set(cx, H / 2, cz);
    s.add(edges);
    // 槽内楔形地形（右端斜坡）
    const wedgeMat = new THREE.MeshStandardMaterial({ color: 0x8d7f6a, roughness: 0.9, metalness: 0.05 });
    const x0 = TANK.wedgeX0, x1 = TANK.maxX, hMax = TANK.wedgeH;
    const z0 = TANK.minZ, z1 = TANK.maxZ;
    const geo = new THREE.BufferGeometry();
    const v = [
      // 底面三角柱: (x0,0)-(x1,0)-(x1,hMax)
      x0, 0, z0,  x1, 0, z0,  x1, hMax, z0,
      x0, 0, z1,  x1, hMax, z1,  x1, 0, z1,
      // 顶面斜坡
      x0, 0, z0,  x1, hMax, z0,  x1, hMax, z1,
      x0, 0, z0,  x1, hMax, z1,  x0, 0, z1,
      // 两个端面
      x0, 0, z0,  x0, 0, z1,  x1, 0, z1,  x1, 0, z1,  x1, hMax, z1,  x1, 0, z0,
      x0, 0, z0,  x1, 0, z0,  x1, hMax, z0
    ];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    geo.computeVertexNormals();
    const wedge = new THREE.Mesh(geo, wedgeMat);
    wedge.castShadow = true; wedge.receiveShadow = true;
    s.add(wedge);
    // 造浪活塞板
    this.paddleMat = new THREE.MeshStandardMaterial({ color: 0x3d6f9e, roughness: 0.35, metalness: 0.8 });
    this.paddle = new THREE.Mesh(new THREE.BoxGeometry(0.08, H * 0.75, D - 0.06), this.paddleMat);
    this.paddle.castShadow = true;
    this._syncPaddleMesh();
    s.add(this.paddle);
    // 刻度背板
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshStandardMaterial({ color: 0x141b29, roughness: 0.95 })
    );
    back.position.set(cx, H / 2, TANK.minZ - g - 0.005);
    back.receiveShadow = true;
    s.add(back);
  }

  _syncPaddleMesh() {
    const x = this.fluid.paddle.x;
    this.paddle.position.set(x - 0.04, TANK.topY * 0.375, 0);
  }

  _buildBalls() {
    if (this.ballMeshes) for (const m of this.ballMeshes) this.scene.remove(m);
    this.ballMeshes = [];
    const geo = new THREE.SphereGeometry(BALL_R, 28, 20);
    for (let g = 0; g < 4; g++) {
      for (let i = 0; i < N_PER_GROUP; i++) {
        const mat = new THREE.MeshStandardMaterial({
          color: GROUP_COLORS[g], roughness: 0.25, metalness: 0.55
        });
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = true;
        this.scene.add(m);
        this.ballMeshes.push(m);
      }
    }
  }

  ballMass(density) { return density * 4 / 3 * Math.PI * BALL_R ** 3; }

  // 释放一批小球（从水面上方落下）
  dropBalls() {
    this.balls = [];
    let k = 0;
    for (let g = 0; g < 4; g++) {
      for (let i = 0; i < N_PER_GROUP; i++) {
        const x = -0.9 + (k % 6) * 0.36 + (g - 1.5) * 0.05;
        const z = -0.32 + Math.floor(k / 6) * 0.64;
        this.balls.push({
          x, y: 1.02, z, vx: 0, vy: 0, vz: 0, r: BALL_R,
          density: this.densities[g], group: g,
          inWater: false, spin: 0
        });
        k++;
      }
    }
    this._syncFluidBalls();
  }

  setDensity(group, densityKgM3) {
    this.densities[group] = Math.min(2200, Math.max(200, densityKgM3));
    for (const b of this.balls) if (b.group === group) b.density = this.densities[group];
  }
  setWaveAmp(v) { this.wave.amp = v; }
  setWaveFreq(v) { this.wave.freq = 0.4 + v * 1.8; }
  setWaveOn(on) { this.wave.on = on; }

  _syncFluidBalls() {
    const f = this.fluid;
    f.balls = this.balls.map(b => ({
      x: b.x, y: b.y, z: b.z, r: b.r,
      vx: b.vx, vy: b.vy, vz: b.vz,
      invMass: 1 / this.ballMass(b.density)
    }));
  }

  reset() {
    this.time = 0;
    this.wave.t = 0; this.wave.on = false;
    this.fluid.paddle.x = TANK.paddleBaseX; this.fluid.paddle.vel = 0;
    this.balls = [];
    this._syncFluidBalls();
    // 重新初始化水体粒子
    this.fluid.reinitWater && this.fluid.reinitWater();
  }

  // 推进 dt 秒（内部固定子步）
  async step(dt) {
    const SUB = 1 / 480;
    let remaining = dt;
    const events = [];
    // 活塞
    if (this.wave.on) {
      this.wave.t += dt;
      const w = 2 * Math.PI * this.wave.freq;
      const a = this.wave.amp * TANK.paddleMaxAmp;
      const targetX = TANK.paddleBaseX + a * Math.sin(w * this.wave.t);
      this.fluid.paddle.vel = (targetX - this.fluid.paddle.x) / Math.max(dt, 1e-4);
      this.fluid.paddle.x = targetX;
    } else {
      this.fluid.paddle.x = TANK.paddleBaseX;
      this.fluid.paddle.vel = 0;
    }
    this._syncPaddleMesh();
    while (remaining > 1e-9) {
      const h = Math.min(SUB, remaining);
      this.fluid.step(h);
      remaining -= h;
    }
    this.time += dt;
    // 读回
    const { pos, ballForce } = await this.fluid.readback();
    this.lastParticles = pos;
    // 局部水面高度估计（xz 分桶取每桶最高粒子）
    const surfMap = new Map();
    if (pos) {
      const cell = 0.12, cnt = this.fluid.particleCount;
      for (let i = 0; i < cnt; i++) {
        const y = pos[i * 8 + 1];
        if (y < 0.06) continue;
        const k = Math.floor(pos[i * 8] / cell) + ':' + Math.floor(pos[i * 8 + 2] / cell);
        const cur = surfMap.get(k);
        if (cur === undefined || y > cur) surfMap.set(k, y);
      }
    }
    const localSurface = (x, z) => {
      const cx = Math.floor(x / 0.12), cz = Math.floor(z / 0.12);
      let s = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const v = surfMap.get((cx + dx) + ':' + (cz + dz));
        if (v !== undefined && v > s) s = v;
      }
      return s;
    };
    // 小球 CPU 积分
    const g = -9.8;
    const RHO_W = 1000;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      const m = this.ballMass(b.density);
      let fx = ballForce[i * 4], fy = ballForce[i * 4 + 1], fz = ballForce[i * 4 + 2];
      fy += m * g;
      // 显式浮力：按局部水面与球的浸没球冠体积
      if (pos) {
        const s = localSurface(b.x, b.z);
        const hSub = Math.min(Math.max(s - (b.y - b.r), 0), 2 * b.r);
        if (hSub > 0) {
          const V = Math.PI * hSub * hSub * (b.r - hSub / 3);
          fy += RHO_W * 9.8 * V;
        }
      }
      b.vx += fx / m * dt; b.vy += fy / m * dt; b.vz += fz / m * dt;
      // 阻尼
      const damp = b.y < this.waterLevel + BALL_R ? 0.995 : 0.999;
      b.vx *= damp; b.vy *= damp; b.vz *= damp;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      // 入水检测 -> 水花音效
      if (!b.inWater && b.y - b.r < this.waterLevel && b.vy < 0) {
        b.inWater = true;
        events.push({ type: 'splash', strength: Math.min(1, -b.vy / 6), x: b.x, y: b.y, z: b.z });
      }
      if (b.inWater && b.y - b.r > this.waterLevel + 0.05) b.inWater = false;
      // 槽壁
      const rest = 0.42;
      if (b.x - b.r < TANK.minX) { b.x = TANK.minX + b.r; if (b.vx < 0) { events.push({ type: 'clack', strength: Math.min(1, -b.vx / 5) }); b.vx = -b.vx * rest; } }
      if (b.x + b.r > TANK.maxX) { b.x = TANK.maxX - b.r; if (b.vx > 0) { events.push({ type: 'clack', strength: Math.min(1, b.vx / 5) }); b.vx = -b.vx * rest; } }
      if (b.y - b.r < TANK.floorY) { b.y = TANK.floorY + b.r; if (b.vy < 0) { events.push({ type: 'clack', strength: Math.min(1, -b.vy / 5) }); b.vy = -b.vy * rest; b.vx *= 0.86; b.vz *= 0.86; } }
      if (b.z - b.r < TANK.minZ) { b.z = TANK.minZ + b.r; if (b.vz < 0) { events.push({ type: 'clack', strength: Math.min(1, -b.vz / 5) }); b.vz = -b.vz * rest; } }
      if (b.z + b.r > TANK.maxZ) { b.z = TANK.maxZ - b.r; if (b.vz > 0) { events.push({ type: 'clack', strength: Math.min(1, b.vz / 5) }); b.vz = -b.vz * rest; } }
      // 活塞
      const px = this.fluid.paddle.x;
      if (b.x - b.r < px + 0.04) { b.x = px + 0.04 + b.r; if (b.vx < this.fluid.paddle.vel) b.vx = this.fluid.paddle.vel; }
      // 楔形坡
      if (b.x > TANK.wedgeX0) {
        const s = TANK.wedgeH / (TANK.maxX - TANK.wedgeX0);
        const planeY = s * (b.x - TANK.wedgeX0);
        if (b.y - b.r < planeY) {
          const n = new THREE.Vector2(-s, 1).normalize();
          b.y = planeY + b.r * n.y + 0.001;
          const vn = b.vx * n.x + b.vy * n.y;
          if (vn < 0) {
            b.vx -= n.x * vn * 1.4; b.vy -= n.y * vn * 1.4;
            b.vx *= 0.9;
          }
        }
      }
    }
    // 球-球碰撞
    for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) {
      const a = this.balls[i], b = this.balls[j];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d2 = dx * dx + dy * dy + dz * dz, rr = 2 * b.r;
      if (d2 < rr * rr && d2 > 1e-9) {
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d;
        const ma = this.ballMass(a.density), mb = this.ballMass(b.density);
        const overlap = rr - d;
        a.x -= nx * overlap * mb / (ma + mb); a.y -= ny * overlap * mb / (ma + mb); a.z -= nz * overlap * mb / (ma + mb);
        b.x += nx * overlap * ma / (ma + mb); b.y += ny * overlap * ma / (ma + mb); b.z += nz * overlap * ma / (ma + mb);
        const rvx = b.vx - a.vx, rvy = b.vy - a.vy, rvz = b.vz - a.vz;
        const vn = rvx * nx + rvy * ny + rvz * nz;
        if (vn < 0) {
          const e = 0.55, imp = -(1 + e) * vn / (1 / ma + 1 / mb);
          a.vx -= imp / ma * nx; a.vy -= imp / ma * ny; a.vz -= imp / ma * nz;
          b.vx += imp / mb * nx; b.vy += imp / mb * ny; b.vz += imp / mb * nz;
          events.push({ type: 'clack', strength: Math.min(1, -vn / 5) });
        }
      }
    }
    this._syncFluidBalls();
    // 同步网格
    for (let i = 0; i < this.ballMeshes.length; i++) {
      const m = this.ballMeshes[i], b = this.balls[i];
      if (b) { m.visible = true; m.position.set(b.x, b.y, b.z); }
      else m.visible = false;
    }
    // 水花粒子属性
    if (this.lastParticles) this.water.setParticles(this.lastParticles, this.fluid.particleCount);
    if (this.wave.on) events.push({ type: 'wave', level: Math.abs(this.fluid.paddle.vel) });
    return events;
  }

  // 渲染：先把水下场景渲染到 sceneRT，再粒子深度、模糊、合成水面，最后叠加前玻璃
  render(renderer, camera, time) {
    const r = renderer;
    r.setRenderTarget(this.water.sceneRT);
    r.setClearColor(this.scene.background, 1);
    r.clear();
    r.render(this.scene, camera);
    this.water.renderDepth();
    this.water.blur();
    this.water.composite(time);
    r.setRenderTarget(null);
    r.render(this.overlay, camera); // 前玻璃高光叠加
  }
}
