import * as THREE from '../vendor/three/three.module.min.js';

/**
 * Merge static opaque meshes (and their ink outlines / edge lines) inside a group
 * by material to dramatically cut draw calls. Anything animated must be flagged
 * with userData.noBatch = true (on the object or an ancestor below root).
 */
export function batchStatic(root, opts = {}) {
  if (!root) return { merged: 0 };
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const _rel = new THREE.Matrix4();
  const _nm = new THREE.Matrix3();
  const _v = new THREE.Vector3();
  const _n = new THREE.Vector3();

  const hasNoBatchAncestor = (o) => {
    let p = o;
    while (p && p !== root) {
      if (p.userData && p.userData.noBatch) return true;
      p = p.parent;
    }
    return false;
  };

  const candidates = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    if (o === root) return;
    if (o.name === 'outline' || o.name === 'ink') return;
    if (hasNoBatchAncestor(o)) return;
    if (!o.visible) return;
    if (Array.isArray(o.material)) return;
    const m = o.material;
    if (!m) return;
    if (m.transparent || m.isShaderMaterial || m.blending === THREE.AdditiveBlending) return;
    if (o.renderOrder && o.renderOrder > 0) return;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position || !g.attributes.normal) return;
    candidates.push(o);
  });

  const buckets = new Map();
  candidates.forEach((o) => {
    const m = o.material;
    const cast = o.castShadow ? 1 : 0;
    const recv = o.receiveShadow ? 1 : 0;
    const refl = (o.layers.mask & 2) ? 1 : 0;
    let b = null;
    let key = null;
    if (m.isMeshToonMaterial && !m.map && !m.vertexColors) {
      // plain cel-shaded colours can share one vertex-coloured material
      key = 'toon|' + m.side + '|' + m.emissive.getHexString() + '|' + Number(m.emissiveIntensity || 1).toFixed(2) + '|' + cast + recv + refl + '|' + (m.alphaTest || 0);
      b = buckets.get(key);
      if (!b) {
        const mat = new THREE.MeshToonMaterial({
          color: 0xffffff, gradientMap: m.gradientMap, side: m.side, vertexColors: true,
          emissive: m.emissive.clone(), emissiveIntensity: m.emissiveIntensity,
        });
        b = { mat, cast, recv, refl, colorMerge: true, items: [] };
        buckets.set(key, b);
      }
    } else if (m.isMeshBasicMaterial && !m.map && !m.vertexColors) {
      key = 'basic|' + m.side + '|' + m.blending + '|' + (m.fog ? 1 : 0) + '|' + (m.depthWrite ? 1 : 0) + '|' + cast + recv + refl;
      b = buckets.get(key);
      if (!b) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: m.side, blending: m.blending, fog: m.fog, depthWrite: m.depthWrite, vertexColors: true });
        b = { mat, cast, recv, refl, colorMerge: true, items: [] };
        buckets.set(key, b);
      }
    } else {
      key = m.uuid + '|' + cast + recv + refl;
      b = buckets.get(key);
      if (!b) { b = { mat: m, cast, recv, refl, items: [] }; buckets.set(key, b); }
    }
    b.items.push(o);
  });

  let mergedCount = 0;
  let removed = 0;
  const outlineBuckets = new Map();
  const lineBuckets = new Map();
  const toRemove = new Set();

  const addOutlineGeo = (o, width, colorMat) => {
    const g = o.geometry;
    const key = width.toFixed(4) + '|' + colorMat.uniforms.uColor.value.getHexString() + '|' + (width > 0 ? 'w' : 'z');
    let b = outlineBuckets.get(key);
    if (!b) {
      const mat = colorMat.clone();
      mat.uniforms = {
        uWidth: { value: 0 },
        uColor: { value: colorMat.uniforms.uColor.value.clone() },
      };
      b = { mat, pos: [] };
      outlineBuckets.set(key, b);
    }
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.attributes.position, n = src.attributes.normal;
    _rel.multiplyMatrices(invRoot, o.matrixWorld);
    _nm.getNormalMatrix(_rel);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      _n.fromBufferAttribute(n, i);
      const l = _n.length() || 1;
      _v.x += (_n.x / l) * width; _v.y += (_n.y / l) * width; _v.z += (_n.z / l) * width;
      _v.applyMatrix4(_rel);
      b.pos.push(_v.x, _v.y, _v.z);
    }
  };

  const addInkLines = (o, lineObj) => {
    const lm = lineObj.material;
    const key = lm.uuid + '|' + (lm.transparent ? 1 : 0);
    let b = lineBuckets.get(key);
    if (!b) {
      b = { mat: lm, pos: [] };
      lineBuckets.set(key, b);
    }
    const p = lineObj.geometry.attributes.position;
    _rel.multiplyMatrices(invRoot, o.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(_rel);
      b.pos.push(_v.x, _v.y, _v.z);
    }
  };

  for (const b of buckets.values()) {
    if (b.items.length < 2) continue;
    const pos = [], nor = [], uv = [], cols = [];
    for (const o of b.items) {
      const g = o.geometry;
      const src = g.index ? g.toNonIndexed() : g;
      const p = src.attributes.position, n = src.attributes.normal;
      const hasUV = !!src.attributes.uv;
      _rel.multiplyMatrices(invRoot, o.matrixWorld);
      _nm.getNormalMatrix(_rel);
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i).applyMatrix4(_rel);
        _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
        pos.push(_v.x, _v.y, _v.z);
        nor.push(_n.x, _n.y, _n.z);
        if (b.colorMerge) {
          const c = o.material.color;
          cols.push(c.r, c.g, c.b);
        }
        if (hasUV) { uv.push(src.attributes.uv.getX(i), src.attributes.uv.getY(i)); }
        else { uv.push(0, 0); }
      }
      // children: ink outline / edge lines
      for (const ch of o.children) {
        if (ch.name === 'outline' && ch.isMesh && ch.material && ch.material.isShaderMaterial && ch.material.uniforms && ch.material.uniforms.uWidth) {
          addOutlineGeo(o, ch.material.uniforms.uWidth.value, ch.material);
        } else if (ch.name === 'ink' && ch.isLineSegments) {
          addInkLines(o, ch);
        }
      }
      toRemove.add(o);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (b.colorMerge) geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.castShadow = !!b.cast;
    mesh.receiveShadow = !!b.recv;
    mesh.layers.mask = 1 | (b.refl ? 2 : 0);
    mesh.name = 'batched';
    root.add(mesh);
    mergedCount++;
    removed += b.items.length;
  }

  // remove originals that were merged
  for (const o of toRemove) {
    if (o.parent) o.parent.remove(o);
  }

  // merged ink hulls
  for (const b of outlineBuckets.values()) {
    if (b.pos.length < 9) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.name = 'batchedOutline';
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.layers.mask = 1;
    mesh.frustumCulled = true;
    root.add(mesh);
    mergedCount++;
  }
  // merged edge lines
  for (const b of lineBuckets.values()) {
    if (b.pos.length < 6) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.computeBoundingSphere();
    const ls = new THREE.LineSegments(geo, b.mat);
    ls.name = 'batchedInk';
    ls.layers.mask = 1;
    ls.renderOrder = 2;
    root.add(ls);
    mergedCount++;
  }
  return { merged: mergedCount, removed };
}
