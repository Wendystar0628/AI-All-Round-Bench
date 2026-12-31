// 搭场地用：同一种材质的零件并成一个网格
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

/** mats 是 { 名字: 材质 }。零件都写材质的名字，最后调用 done() */
export function builder(parent, mats) {
  const bag = {};
  const put = (key, geo, m) => {
    geo = geo.index ? geo.toNonIndexed() : geo;
    if (m) geo.applyMatrix4(m);
    for (const a of Object.keys(geo.attributes)) if (a !== 'position' && a !== 'normal') geo.deleteAttribute(a);
    (bag[key] ??= []).push(geo);
    return api;
  };
  const api = {
    put,
    box: (key, x, y, z, w, h, d, turn = 0) => put(key, new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeRotationZ(turn).setPosition(x, y, z)),
    /** 台子：x0 到 x1，y0 到 y1，z0 到 z1 */
    block: (key, x0, x1, y0, y1, z0, z1) => api.box(key, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0),
    quad(key, a, b, c, d) {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
      g.computeVertexNormals();
      return put(key, g);
    },
    rod(key, a, b, r, round = false) {
      const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length();
      return put(key, round ? new THREE.CapsuleGeometry(r, L, 5, 14) : new THREE.CylinderGeometry(r, r, L, 16), new THREE.Matrix4().compose(A.addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1)));
    },
    ring(key, x, y, z, R, r, turn = 0) {
      return put(key, new THREE.TorusGeometry(R, r, 12, 56).rotateY(turn), new THREE.Matrix4().makeTranslation(x, y, z));
    },
    done(o = {}) {
      return Object.entries(bag).map(([key, list]) => {
        const m = new THREE.Mesh(mergeGeometries(list), mats[key]);
        m.castShadow = o.cast ?? true;
        m.receiveShadow = true;
        parent.add(m);
        return m;
      });
    },
  };
  return api;
}
