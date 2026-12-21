// 三维路线导引带、改道虚线预览、封死警示、全息部署鬼影、差异化武器弹道/抛物线/近战弧光与敌方攻塔溯源特效

import * as THREE from 'three';
import { ENTRY_COLORS, TILE_SIZE } from './constants.js';
import { gridToWorld } from './pathfinding.js';
import { getTextures } from './textures.js';
import { createTowerGhostModel } from './models.js';

const LANE_OFFSETS = {
  A: -0.24,
  C: 0.0,
  B: 0.24
};

export class VFXManager {
  constructor(scene, map) {
    this.scene = scene;
    this.map = map;
    this.tex = getTextures();

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.routeGroup = new THREE.Group();
    this.businessTrafficGroup = new THREE.Group();
    this.previewRouteGroup = new THREE.Group();
    this.blockedMarkerGroup = new THREE.Group();
    this.placementGroup = new THREE.Group();
    this.affectedCellsGroup = new THREE.Group();
    this.enemyReticleGroup = new THREE.Group();
    this.hazardGroup = new THREE.Group();
    this.tetherGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();

    this.root.add(
      this.routeGroup,
      this.businessTrafficGroup,
      this.previewRouteGroup,
      this.blockedMarkerGroup,
      this.placementGroup,
      this.affectedCellsGroup,
      this.enemyReticleGroup,
      this.hazardGroup,
      this.tetherGroup,
      this.fxGroup
    );

    this.activeRouteMeshes = {}; // entryId -> { mesh, mat, tex, flashTimer }
    this.businessStreams = [];
    this.previewMeshes = [];
    this.tetherMeshes = [];
    this.beams = [];
    this.projectiles = []; // 具有空间飞行轨迹的差异化弹道（等离子弹、抛物线沙箱球、治疗纳米球、勒索密码弹、近战弧光）
    this.rings = [];
    this.particles = [];
    this.zones = [];
    this.hazardMeshes = new Map();
    this.ghostCache = new Map(); // "type_onNode" -> ghostBundle
    this.activeGhost = null;
    this.blockedFlashTimer = 0; // 被拒封路红柱保留倒计时

    this._initPlacementHelpers();
    this._initEnemyReticle();
  }

  _initPlacementHelpers() {
    // 格子选中高亮框
    const tileMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.tileCursor = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.94, 4), tileMat);
    this.tileCursor.rotation.x = -Math.PI / 2;
    this.tileCursor.rotation.z = Math.PI / 4;
    this.tileCursor.visible = false;
    this.placementGroup.add(this.tileCursor);

    // 圆形作用范围预览圈（大幅降低底色雾感至 0.065，绝不遮挡战场细节，保留清晰双环边界！）
    this.rangeCircleMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.065,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.rangeCircle = new THREE.Mesh(new THREE.CircleGeometry(1, 56), this.rangeCircleMat);
    this.rangeCircle.rotation.x = -Math.PI / 2;
    this.rangeCircle.visible = false;
    this.placementGroup.add(this.rangeCircle);

    this.rangeBorderMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.rangeBorder = new THREE.Mesh(new THREE.RingGeometry(0.978, 1.0, 56), this.rangeBorderMat);
    this.rangeBorder.rotation.x = -Math.PI / 2;
    this.rangeBorder.visible = false;
    this.placementGroup.add(this.rangeBorder);

    // 拦截器矩形定向射界预览框（通透不遮挡）
    this.dirSectorGroup = new THREE.Group();
    const boxPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })
    );
    boxPlane.rotation.x = -Math.PI / 2;
    boxPlane.position.set(0, 0, 0.5);
    this.dirBoxPlane = boxPlane;

    const borderPts = [
      new THREE.Vector3(-0.5, 0, 0),
      new THREE.Vector3(0.5, 0, 0),
      new THREE.Vector3(0.5, 0, 1),
      new THREE.Vector3(-0.5, 0, 1),
      new THREE.Vector3(-0.5, 0, 0)
    ];
    this.dirBorderLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(borderPts),
      new THREE.LineBasicMaterial({ color: 0x00e5ff })
    );
    this.dirSectorInner = new THREE.Group();
    this.dirSectorInner.add(boxPlane, this.dirBorderLine);
    this.dirSectorGroup.add(this.dirSectorInner);
    this.dirSectorGroup.visible = false;
    this.placementGroup.add(this.dirSectorGroup);
  }

  _initEnemyReticle() {
    this.enemyReticleRing = new THREE.Mesh(
      new THREE.RingGeometry(0.58, 0.72, 24),
      new THREE.MeshBasicMaterial({ color: 0xfb7185, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
    );
    this.enemyReticleRing.rotation.x = -Math.PI / 2;
    this.enemyAuraRing = new THREE.Mesh(
      new THREE.RingGeometry(0.98, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0xe879f9, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })
    );
    this.enemyAuraRing.rotation.x = -Math.PI / 2;
    this.enemyReticleGroup.add(this.enemyReticleRing, this.enemyAuraRing);
    this.enemyReticleGroup.visible = false;
  }

  // 构建光滑带偏移的路线流光丝带几何体
  _buildRibbonMesh(path, laneOffset, yHeight, colorHex, texSource, width = 0.28, opacity = 0.86) {
    if (!path || path.length < 2) return null;

    const rawPts = path.map((p) => {
      const w = gridToWorld(this.map, p.x, p.z, yHeight);
      return new THREE.Vector3(w.x, yHeight, w.z);
    });

    const pts = [rawPts[0]];
    for (let i = 1; i < rawPts.length - 1; i++) {
      const prev = rawPts[i - 1];
      const cur = rawPts[i];
      const next = rawPts[i + 1];
      const pA = new THREE.Vector3().lerpVectors(cur, prev, 0.22);
      const pB = new THREE.Vector3().lerpVectors(cur, next, 0.22);
      pts.push(pA, cur, pB);
    }
    pts.push(rawPts[rawPts.length - 1]);

    const positions = [];
    const uvs = [];
    const indices = [];
    let accLen = 0;

    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const tangent = new THREE.Vector3().subVectors(next, prev);
      if (tangent.lengthSq() < 1e-6) tangent.set(0, 0, 1);
      tangent.normalize();
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x);

      if (i > 0) accLen += cur.distanceTo(prev);

      const center = cur.clone().addScaledVector(side, laneOffset);
      const left = center.clone().addScaledVector(side, -width * 0.5);
      const right = center.clone().addScaledVector(side, width * 0.5);

      positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
      const u = accLen * 0.72;
      uvs.push(u, 0, u, 1);

      if (i < pts.length - 1) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const clonedTex = texSource.clone();
    clonedTex.wrapS = THREE.RepeatWrapping;
    clonedTex.wrapT = THREE.RepeatWrapping;
    clonedTex.needsUpdate = true;

    const mat = new THREE.MeshBasicMaterial({
      map: clonedTex,
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 8;
    return { mesh, mat, tex: clonedTex };
  }

  // 更新当前全部入口的实时路线标记（changedEntries 触发高亮扫掠动效）
  rebuildActiveRoutes(routes, changedEntries = []) {
    while (this.routeGroup.children.length > 0) {
      const ch = this.routeGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
    }
    while (this.businessTrafficGroup.children.length > 0) {
      this.businessTrafficGroup.children.pop();
    }
    this.activeRouteMeshes = {};
    this.businessStreams = [];

    const packetGeo = new THREE.BoxGeometry(0.14, 0.04, 0.28);

    const entryIdxMap = { A: 0, C: 1, B: 2 };
    for (const entry of this.map.entries) {
      const r = routes[entry.id];
      if (!r || !r.path) continue;
      const col = ENTRY_COLORS[entry.id] || ENTRY_COLORS.A;
      const lane = LANE_OFFSETS[entry.id] ?? 0;
      const y = 0.055 + (entryIdxMap[entry.id] || 0) * 0.012;
      const built = this._buildRibbonMesh(r.path, lane, y, col.hex, this.tex.routeArrow, 0.29, 0.88);
      if (built) {
        this.routeGroup.add(built.mesh);
        this.activeRouteMeshes[entry.id] = {
          ...built,
          flashTimer: changedEntries.includes(entry.id) ? 2.2 : 0
        };
      }

      // 构建沿当前有效链路匀速传输的正常业务光学微数据包（直观体现“链路同时承载正常业务”）
      if (r.path.length >= 2) {
        const pts = r.path.map((p) => {
          const w = gridToWorld(this.map, p.x, p.z, 0.085);
          return new THREE.Vector3(w.x, 0.085, w.z);
        });
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15);
        const pktMat = new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const pktCount = Math.max(4, Math.min(8, Math.floor(r.path.length * 0.45)));
        const packets = [];
        for (let k = 0; k < pktCount; k++) {
          const pm = new THREE.Mesh(packetGeo, pktMat);
          this.businessTrafficGroup.add(pm);
          packets.push({ mesh: pm, phase: k / pktCount });
        }
        this.businessStreams.push({
          curve,
          laneOffset: lane * 0.85,
          speed: 1 / Math.max(3.5, r.path.length * 0.36),
          packets
        });
      }
    }
  }

  _clearBlockedMarkers() {
    while (this.blockedMarkerGroup.children.length > 0) {
      const ch = this.blockedMarkerGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
    }
  }

  _populateBlockedMarkers(previewResult) {
    this._clearBlockedMarkers();
    if (!previewResult) return;

    const markPos = (wx, wz) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.96, 28),
        new THREE.MeshBasicMaterial({ color: 0xff1744, side: THREE.DoubleSide, transparent: true, opacity: 0.94, depthTest: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(wx, 0.22, wz);
      ring.renderOrder = 22;

      // 交叉封死警示 X
      const crossMat = new THREE.MeshBasicMaterial({ color: 0xff5252, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthTest: false });
      const bar1 = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.16), crossMat);
      bar1.rotation.x = -Math.PI / 2;
      bar1.rotation.z = Math.PI / 4;
      bar1.position.set(wx, 0.23, wz);
      bar1.renderOrder = 23;
      const bar2 = bar1.clone();
      bar2.rotation.z = -Math.PI / 4;

      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.5, 3.5, 12),
        new THREE.MeshBasicMaterial({ color: 0xff1744, transparent: true, opacity: 0.44, depthWrite: false })
      );
      beam.position.set(wx, 1.75, wz);
      this.blockedMarkerGroup.add(ring, bar1, bar2, beam);
    };

    for (const ent of previewResult.blockedEntries || []) {
      const wp = gridToWorld(this.map, ent.x, ent.z);
      markPos(wp.x, wp.z);
    }
    for (const en of previewResult.trappedEnemies || []) {
      markPos(en.x, en.z);
    }
  }

  // 当玩家点击/松手执行会被封死的操作被拒绝时，在场上保留高危封死光柱 2.4 秒，清晰指出会被封死的位置（2.12.1）
  flashBlockedPreview(previewResult, duration = 2.4) {
    if (!previewResult || previewResult.ok) return;
    this._populateBlockedMarkers(previewResult);
    this.blockedFlashTimer = duration;
  }

  // 显示改道预览路线（虚线高亮流光）或封死位置红圈警示
  showRoutePreview(previewResult, currentRoutes) {
    this.clearRoutePreview(false);
    if (!previewResult) return;

    if (!previewResult.ok) {
      this._populateBlockedMarkers(previewResult);
      return;
    }

    for (const entry of this.map.entries) {
      const curR = currentRoutes[entry.id];
      const newR = previewResult.previewRoutes[entry.id];
      if (!newR) continue;
      let diff = false;
      if (!curR || curR.path.length !== newR.path.length) {
        diff = true;
      } else {
        for (let i = 0; i < curR.path.length; i++) {
          if (curR.path[i].x !== newR.path[i].x || curR.path[i].z !== newR.path[i].z) {
            diff = true;
            break;
          }
        }
      }

      if (diff) {
        if (this.activeRouteMeshes[entry.id]) {
          this.activeRouteMeshes[entry.id].mat.opacity = 0.24;
        }
        const col = ENTRY_COLORS[entry.id] || ENTRY_COLORS.A;
        const lane = LANE_OFFSETS[entry.id] ?? 0;
        const built = this._buildRibbonMesh(newR.path, lane, 0.145, 0xffffff, this.tex.routePreview, 0.37, 0.96);
        if (built) {
          built.mat.color.setHex(col.hex).lerp(new THREE.Color(0xffffff), 0.4);
          this.previewRouteGroup.add(built.mesh);
          this.previewMeshes.push(built);
        }
      }
    }
  }

  clearRoutePreview(keepFlashedBlocked = true) {
    while (this.previewRouteGroup.children.length > 0) {
      const ch = this.previewRouteGroup.children.pop();
      if (ch.geometry) ch.geometry.dispose();
    }
    this.previewMeshes = [];

    if (!keepFlashedBlocked || this.blockedFlashTimer <= 0) {
      this._clearBlockedMarkers();
      this.blockedFlashTimer = 0;
    }

    for (const id of Object.keys(this.activeRouteMeshes)) {
      this.activeRouteMeshes[id].mat.opacity = 0.88;
    }
  }

  _clearAffectedCells() {
    while (this.affectedCellsGroup.children.length > 0) {
      this.affectedCellsGroup.children.pop();
    }
  }

  _hideGhost() {
    if (this.activeGhost) {
      this.activeGhost.root.visible = false;
      this.activeGhost = null;
    }
  }

  // 显示部署/选中范围、全息 3D 塔模型鬼影、拦截器朝向框及协议降级受影响链路格
  showPlacementPreview({
    wx,
    wy,
    wz,
    valid,
    radius = 0,
    oriented = false,
    dirAngle = 0,
    forwardLen = 4.3,
    halfWidth = 1.55,
    towerType = null,
    onNode = false,
    affectedCells = null
  }) {
    this.tileCursor.visible = true;
    this.tileCursor.position.set(wx, wy + 0.05, wz);
    this.tileCursor.material.color.setHex(valid ? 0x38bdf8 : 0xff1744);

    // 1. 3D 全息塔预览鬼影（仅在拖拽或设定朝向期间显示，选中已有塔时不叠加鬼影）
    this._hideGhost();
    if (towerType) {
      const gKey = `${towerType}_${onNode ? 1 : 0}`;
      let ghost = this.ghostCache.get(gKey);
      if (!ghost) {
        ghost = createTowerGhostModel(towerType, onNode);
        this.placementGroup.add(ghost.root);
        this.ghostCache.set(gKey, ghost);
      }
      ghost.root.visible = true;
      ghost.root.position.set(wx, wy, wz);
      ghost.ghostMat.color.setHex(valid ? 0x38bdf8 : 0xff1744);
      ghost.ghostMat.opacity = valid ? 0.52 : 0.34;
      if (ghost.parts?.turret) {
        ghost.parts.turret.rotation.y = dirAngle;
      }
      this.activeGhost = ghost;
    }

    // 2. 协议降级受影响链路格高亮预览
    this._clearAffectedCells();
    if (affectedCells && affectedCells.length > 0) {
      const cellGeo = new THREE.PlaneGeometry(TILE_SIZE * 0.88, TILE_SIZE * 0.88);
      const cellMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      for (const c of affectedCells) {
        const cwp = gridToWorld(this.map, c.x, c.z, 0.045);
        const m = new THREE.Mesh(cellGeo, cellMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(cwp.x, 0.045, cwp.z);
        this.affectedCellsGroup.add(m);
      }
    }

    // 3. 范围或定向扇区
    if (oriented) {
      this.rangeCircle.visible = false;
      this.rangeBorder.visible = false;
      this.dirSectorGroup.visible = true;
      this.dirSectorGroup.position.set(wx, 0.22, wz);
      this.dirSectorGroup.rotation.y = dirAngle;
      this.dirSectorInner.scale.set(halfWidth * 2 * TILE_SIZE, 1, forwardLen * TILE_SIZE);
    } else if (radius > 0) {
      this.dirSectorGroup.visible = false;
      const worldR = radius * TILE_SIZE;
      this.rangeCircle.visible = true;
      this.rangeBorder.visible = true;
      this.rangeCircle.position.set(wx, 0.2, wz);
      this.rangeBorder.position.set(wx, 0.21, wz);
      this.rangeCircle.scale.setScalar(worldR);
      this.rangeBorder.scale.setScalar(worldR);
      this.rangeCircleMat.color.setHex(valid ? 0x38bdf8 : 0xff1744);
      this.rangeBorderMat.color.setHex(valid ? 0x7dd3fc : 0xfb7185);
    } else {
      this.rangeCircle.visible = false;
      this.rangeBorder.visible = false;
      this.dirSectorGroup.visible = false;
    }
  }

  hidePlacementPreview() {
    this.tileCursor.visible = false;
    this.rangeCircle.visible = false;
    this.rangeBorder.visible = false;
    this.dirSectorGroup.visible = false;
    this._hideGhost();
    this._clearAffectedCells();
  }

  // 选中敌方威胁时的实时追踪准星与射程/光环圈
  syncSelectedEnemy(enemy, simTime) {
    if (!enemy || enemy.dead) {
      this.enemyReticleGroup.visible = false;
      return;
    }
    this.enemyReticleGroup.visible = true;
    this.enemyReticleGroup.position.set(enemy.x, 0.16, enemy.z);
    const baseScale = enemy.isBoss ? 1.55 : 1.0;
    this.enemyReticleRing.scale.setScalar(baseScale * (0.95 + 0.08 * Math.sin(simTime * 7.0)));
    this.enemyReticleRing.rotation.z = simTime * 1.8;

    const auraR = enemy.def.rangedRange || enemy.def.shieldRadius || 0;
    if (auraR > 0) {
      this.enemyAuraRing.visible = true;
      this.enemyAuraRing.scale.setScalar(auraR * TILE_SIZE);
      this.enemyAuraRing.material.color.setHex(enemy.def.color || 0xe879f9);
    } else {
      this.enemyAuraRing.visible = false;
    }
  }

  // 发射瞬时光束/激光连线（保留双层高亮核心，更具能量质感）
  spawnBeam(from, to, colorHex, width = 0.08, duration = 0.16) {
    const start = new THREE.Vector3(from.x, from.y, from.z);
    const end = new THREE.Vector3(to.x, to.y, to.z);
    const dist = start.distanceTo(end);
    if (dist < 0.05) return;

    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const grp = new THREE.Group();
    grp.position.copy(mid);
    grp.lookAt(end);

    const outerGeo = new THREE.CylinderGeometry(width, width, dist, 6);
    outerGeo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const outerMesh = new THREE.Mesh(outerGeo, mat);
    grp.add(outerMesh);

    if (width >= 0.07) {
      const coreGeo = new THREE.CylinderGeometry(width * 0.42, width * 0.42, dist, 6);
      coreGeo.rotateX(Math.PI / 2);
      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      grp.add(new THREE.Mesh(coreGeo, coreMat));
    }

    this.fxGroup.add(grp);
    this.beams.push({ mesh: grp, mat, timer: duration, maxTimer: duration });
  }

  // 发射具有专属空间弹道与命中表现的投射物（2.11“各类攻击有各自的弹道和命中特效” & 2.12.2“敌人攻击塔时看出攻击来源与受击对象”）
  spawnProjectile(from, to, { kind = 'bolt', colorHex = 0x00e5ff, duration = 0.15, arcHeight = 0, impactRadius = 0 } = {}) {
    const p0 = new THREE.Vector3(from.x, from.y, from.z);
    const p1 = new THREE.Vector3(to.x, to.y, to.z);
    const grp = new THREE.Group();
    grp.position.copy(p0);

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    if (kind === 'bolt') {
      // 拦截器高速等离子穿甲梭
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.42, 6), mat);
      head.rotation.x = Math.PI / 2;
      const tail = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.065, 0.72, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      tail.rotation.x = Math.PI / 2;
      tail.position.z = -0.32;
      grp.add(head, tail);
    } else if (kind === 'arc_orb') {
      // 沙箱抛物线特征解析球
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), mat);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.028, 6, 14), mat);
      grp.add(orb, halo);
    } else if (kind === 'heal_pulse') {
      // 修复进程纳米修复光球（配合柔和绿色引导线）
      this.spawnBeam(from, to, 0x69f0ae, 0.045, duration + 0.08);
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), mat);
      const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      grp.add(sphere, cross1, cross2);
    } else if (kind === 'melee_slash') {
      // 防火墙 / 蜜罐近战脉冲半月斩弧
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.055, 6, 16, Math.PI * 0.85), mat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = -Math.PI * 0.42;
      grp.add(arc);
    } else if (kind === 'ransom_bolt') {
      // 勒索者远程攻塔密码锁飞弹（带醒目品红溯源尾迹，清晰指向受击友塔！）
      this.spawnBeam(from, to, 0xe040fb, 0.04, duration + 0.12);
      const cube = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), mat);
      const wire = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.32, 0.32),
        new THREE.MeshBasicMaterial({ color: 0xf5d0fe, wireframe: true })
      );
      grp.add(cube, wire);
    } else if (kind === 'enemy_strike') {
      // 蠕虫噬咬 / 洪泛团重锤冲击弹体（带猩红/烈橙溯源冲击锥与受击塔警示底环）
      this.spawnBeam(from, to, colorHex, 0.065, duration + 0.1);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.52, 5), mat);
      spike.rotation.x = Math.PI / 2;
      grp.add(spike);
    }

    grp.lookAt(p1);
    this.fxGroup.add(grp);
    this.projectiles.push({
      mesh: grp,
      mat,
      p0,
      p1,
      kind,
      colorHex,
      arcHeight,
      impactRadius,
      elapsed: 0,
      duration: Math.max(0.05, duration)
    });
  }

  // 地面扩散波纹环（范围攻击、技能爆发、破闸震波、冗余切换、受击塔底警示圈）
  spawnRing(wx, wy, wz, maxRadius, colorHex, duration = 0.42) {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.78, 1.0, 32), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(wx, wy + 0.08, wz);
    mesh.scale.setScalar(0.2);
    this.fxGroup.add(mesh);
    this.rings.push({ mesh, mat, maxRadius, timer: duration, maxTimer: duration });
  }

  // 粒子爆裂（命中火花、单位崩解、木马载荷自爆、加密碎裂）
  spawnBurst(wx, wy, wz, colorHex, count = 10, speed = 3.2) {
    const geo = new THREE.BoxGeometry(0.13, 0.13, 0.13);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.set(wx, wy, wz);
      const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.2;
      const spd = speed * (0.55 + (i % 4) * 0.2);
      const vx = Math.cos(ang) * spd;
      const vz = Math.sin(ang) * spd;
      const vy = 1.4 + (i % 3) * 0.9;
      this.fxGroup.add(m);
      this.particles.push({ mesh: m, mat, vx, vy, vz, timer: 0.42, maxTimer: 0.42 });
    }
  }

  // 同步 Boss 地形改变预警框、伪路由黑洞与工控锁死屏障（2.5 & 2.12.2）
  syncHazards(simHazards, simTime) {
    const activeIds = new Set(simHazards.map((h) => h.id));
    for (const [id, grp] of this.hazardMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.hazardGroup.remove(grp);
        this.hazardMeshes.delete(id);
      }
    }

    for (const h of simHazards) {
      let grp = this.hazardMeshes.get(h.id);
      if (!grp) {
        grp = new THREE.Group();
        for (const cell of h.cells) {
          const wp = gridToWorld(this.map, cell.x, cell.z, 0);
          const cg = new THREE.Group();
          cg.position.set(wp.x, 0, wp.z);

          if (h.state === 'warning') {
            const warnPlane = new THREE.Mesh(
              new THREE.RingGeometry(0.52, 0.94, 4),
              new THREE.MeshBasicMaterial({ color: 0xff3d00, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
            );
            warnPlane.rotation.x = -Math.PI / 2;
            warnPlane.rotation.z = Math.PI / 4;
            warnPlane.position.y = 0.16;

            const innerCross = new THREE.Mesh(
              new THREE.RingGeometry(0.18, 0.34, 4),
              new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
            );
            innerCross.rotation.x = -Math.PI / 2;
            innerCross.position.y = 0.17;

            const pillar = new THREE.Mesh(
              new THREE.CylinderGeometry(0.52, 0.52, 2.4, 8, 1, true),
              new THREE.MeshBasicMaterial({ color: 0xff3d00, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false })
            );
            pillar.position.y = 1.2;
            cg.add(warnPlane, innerCross, pillar);
          } else if (h.kind === 'blackhole') {
            const sphere = new THREE.Mesh(
              new THREE.SphereGeometry(0.56, 16, 16),
              new THREE.MeshBasicMaterial({ color: 0x120024 })
            );
            sphere.position.y = 0.62;
            const disk = new THREE.Mesh(
              new THREE.TorusGeometry(0.82, 0.1, 8, 28),
              new THREE.MeshBasicMaterial({ color: 0xd500f9 })
            );
            disk.rotation.x = Math.PI / 2.2;
            disk.position.y = 0.62;
            disk.name = 'spinDisk';
            cg.add(sphere, disk);
          } else if (h.kind === 'lockdown') {
            const barrierMat = new THREE.MeshBasicMaterial({ color: 0xff1744, transparent: true, opacity: 0.68, side: THREE.DoubleSide });
            const wall1 = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 1.38), barrierMat);
            wall1.position.y = 0.69;
            const wall2 = wall1.clone();
            wall2.rotation.y = Math.PI / 2;
            const post = new THREE.Mesh(
              new THREE.CylinderGeometry(0.2, 0.28, 1.48, 6),
              new THREE.MeshStandardMaterial({ color: 0x1f2937, emissive: 0xff1744, emissiveIntensity: 0.85 })
            );
            post.position.y = 0.74;
            cg.add(wall1, wall2, post);
          }
          grp.add(cg);
        }
        grp.userData.state = h.state;
        this.hazardGroup.add(grp);
        this.hazardMeshes.set(h.id, grp);
      } else if (grp.userData.state !== h.state) {
        this.hazardGroup.remove(grp);
        this.hazardMeshes.delete(h.id);
      }

      for (const cg of grp.children) {
        const disk = cg.getObjectByName('spinDisk');
        if (disk) disk.rotation.z = simTime * 4.5;
        if (h.state === 'warning') {
          cg.scale.setScalar(0.92 + 0.1 * Math.sin(simTime * 12.0));
        }
      }
    }
  }

  // 同步沙箱 Lv.2 地面特征码驻留区
  syncSandboxZones(simZones, simTime) {
    while (this.zones.length > simZones.length) {
      const m = this.zones.pop();
      this.fxGroup.remove(m);
    }
    while (this.zones.length < simZones.length) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.2, 1.0, 6),
        new THREE.MeshBasicMaterial({
          color: 0x00e676,
          transparent: true,
          opacity: 0.26,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      m.rotation.x = -Math.PI / 2;
      this.fxGroup.add(m);
      this.zones.push(m);
    }
    for (let i = 0; i < simZones.length; i++) {
      const z = simZones[i];
      const m = this.zones[i];
      m.position.set(z.x, 0.06, z.z);
      m.scale.setScalar(z.radius);
      m.rotation.z = simTime * 1.2;
      m.material.opacity = 0.16 + 0.1 * Math.sin(simTime * 6.0);
    }
  }

  // 同步近战阻挡与蜜罐诱敌牵引连线（让阻挡关系与诱敌关系一目了然！）
  syncBlockTethers(towers, enemies, simTime) {
    const pairs = [];
    for (const tw of towers) {
      if (tw.dead) continue;
      const col = tw.type === 'honeypot' ? 0xffca28 : 0x38bdf8;
      for (const eid of tw.blockedIds) {
        const en = enemies.find((x) => !x.dead && x.dyingTimer <= 0 && x.id === eid);
        if (en) pairs.push({ tw, en, col, thickness: 1.0 });
      }
    }
    // 正在被蜜罐伪造应答沿路吸引过来的敌人也绘制金色细牵引波束
    for (const en of enemies) {
      if (en.dead || en.dyingTimer > 0 || en.blockedByTowerId || !en.lureTarget) continue;
      const tw = towers.find((t) => !t.dead && t.id === en.lureTarget.towerId);
      if (tw) pairs.push({ tw, en, col: 0xffd54f, thickness: 0.65 });
    }

    while (this.tetherMeshes.length > pairs.length) {
      const m = this.tetherMeshes.pop();
      this.tetherGroup.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    while (this.tetherMeshes.length < pairs.length) {
      const geo = new THREE.CylinderGeometry(0.034, 0.034, 1, 6);
      geo.rotateX(Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const m = new THREE.Mesh(geo, mat);
      this.tetherGroup.add(m);
      this.tetherMeshes.push(m);
    }

    const pulse = 0.52 + 0.25 * Math.sin(simTime * 8.0);
    for (let i = 0; i < pairs.length; i++) {
      const { tw, en, col, thickness } = pairs[i];
      const m = this.tetherMeshes[i];
      const p1 = new THREE.Vector3(tw.x, 0.34, tw.z);
      const p2 = new THREE.Vector3(en.x, 0.34, en.z);
      const dist = p1.distanceTo(p2);
      if (dist < 0.05) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      m.position.addVectors(p1, p2).multiplyScalar(0.5);
      m.scale.set(thickness, thickness, dist);
      m.lookAt(p2);
      m.material.color.setHex(col);
      m.material.opacity = pulse * thickness;
    }
  }

  update(dt, simTime) {
    // 0. 被拒封路警示保留计时
    if (this.blockedFlashTimer > 0) {
      this.blockedFlashTimer -= dt;
      if (this.blockedFlashTimer <= 0) {
        this._clearBlockedMarkers();
      }
    }

    // 1. 路线 UV 流动动画、改道高光闪烁与正常业务流量包平滑传输
    for (const id of Object.keys(this.activeRouteMeshes)) {
      const r = this.activeRouteMeshes[id];
      r.tex.offset.x = -(simTime * 1.35) % 1;
      if (r.flashTimer > 0) {
        r.flashTimer = Math.max(0, r.flashTimer - dt);
        r.mat.opacity = 0.66 + 0.34 * Math.abs(Math.sin(simTime * 10.0));
      }
    }
    const tmpPt = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    for (const st of this.businessStreams) {
      for (const pkt of st.packets) {
        const u = (pkt.phase + simTime * st.speed) % 1;
        st.curve.getPointAt(u, tmpPt);
        st.curve.getTangentAt(u, tmpTan);
        const sideX = -tmpTan.z * st.laneOffset;
        const sideZ = tmpTan.x * st.laneOffset;
        pkt.mesh.position.set(tmpPt.x + sideX, 0.088, tmpPt.z + sideZ);
        pkt.mesh.rotation.y = Math.atan2(tmpTan.x, tmpTan.z);
      }
    }
    for (const pr of this.previewMeshes) {
      pr.tex.offset.x = -(simTime * 2.4) % 1;
    }

    // 2. 差异化弹道空间飞行与落地命中特效
    const curPos = new THREE.Vector3();
    const nextPos = new THREE.Vector3();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.elapsed += dt;
      const u = Math.min(1, pr.elapsed / pr.duration);

      curPos.lerpVectors(pr.p0, pr.p1, u);
      if (pr.arcHeight > 0) {
        curPos.y += 4 * pr.arcHeight * u * (1 - u);
      }
      pr.mesh.position.copy(curPos);

      if (pr.kind === 'arc_orb' || pr.kind === 'ransom_bolt') {
        pr.mesh.rotation.x += dt * 12;
        pr.mesh.rotation.y += dt * 15;
      } else if (u < 0.98) {
        const uNext = Math.min(1, u + 0.05);
        nextPos.lerpVectors(pr.p0, pr.p1, uNext);
        if (pr.arcHeight > 0) nextPos.y += 4 * pr.arcHeight * uNext * (1 - uNext);
        pr.mesh.lookAt(nextPos);
      }

      if (pr.elapsed >= pr.duration) {
        // 抵达目标时触发专属命中反馈！
        if (pr.kind === 'bolt') {
          this.spawnBurst(pr.p1.x, pr.p1.y, pr.p1.z, pr.colorHex, 5, 2.2);
        } else if (pr.kind === 'arc_orb') {
          this.spawnRing(pr.p1.x, 0.16, pr.p1.z, pr.impactRadius || 2.6, pr.colorHex, 0.36);
          this.spawnBurst(pr.p1.x, 0.38, pr.p1.z, pr.colorHex, 7, 2.5);
        } else if (pr.kind === 'heal_pulse') {
          this.spawnRing(pr.p1.x, pr.p1.y - 0.35, pr.p1.z, 1.05, 0x69f0ae, 0.32);
        } else if (pr.kind === 'ransom_bolt') {
          this.spawnRing(pr.p1.x, pr.p1.y - 0.45, pr.p1.z, 1.25, 0xe040fb, 0.35);
          this.spawnBurst(pr.p1.x, pr.p1.y, pr.p1.z, 0xe040fb, 6, 2.2);
        } else if (pr.kind === 'enemy_strike') {
          this.spawnRing(pr.p1.x, Math.max(0.14, pr.p1.y - 0.32), pr.p1.z, 1.15, pr.colorHex, 0.28);
        }
        this.fxGroup.remove(pr.mesh);
        pr.mat.dispose();
        this.projectiles.splice(i, 1);
      }
    }

    // 3. 光束衰减
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.timer -= dt;
      if (b.timer <= 0) {
        this.fxGroup.remove(b.mesh);
        b.mat.dispose();
        this.beams.splice(i, 1);
      } else {
        b.mat.opacity = (b.timer / b.maxTimer) * 0.9;
      }
    }

    // 4. 波纹扩散
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.timer -= dt;
      if (r.timer <= 0) {
        this.fxGroup.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mat.dispose();
        this.rings.splice(i, 1);
      } else {
        const p = 1 - r.timer / r.maxTimer;
        r.mesh.scale.setScalar(0.25 + p * r.maxRadius);
        r.mat.opacity = (1 - p) * 0.85;
      }
    }

    // 5. 粒子运动
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.timer -= dt;
      if (pt.timer <= 0) {
        this.fxGroup.remove(pt.mesh);
        pt.mat.dispose();
        this.particles.splice(i, 1);
      } else {
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.vy -= 6.5 * dt;
        pt.mat.opacity = pt.timer / pt.maxTimer;
      }
    }
  }

  dispose() {
    this.scene.remove(this.root);
  }
}
