// Hovering helicopters with sweeping searchlights.
import * as THREE from 'three';
import * as G from '../mech/geo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function heliGeometry() {
  // fuselage along +z (nose at +z), length ~20 incl. tail
  const body = G.loft([
    { c: -4.2, pts: G.superEllipse(0.7, 0.75, 2.6, 24, 0, 1.6) },
    { c: -2.5, pts: G.superEllipse(1.35, 1.35, 2.6, 24, 0, 1.4) },
    { c: 0.5, pts: G.superEllipse(1.55, 1.55, 2.8, 24, 0, 1.2) },
    { c: 3.3, pts: G.superEllipse(1.35, 1.25, 2.6, 24, 0, 1.0) },
    { c: 5.0, pts: G.superEllipse(0.75, 0.8, 2.4, 24, 0, 0.75) },
    { c: 5.7, pts: G.superEllipse(0.25, 0.3, 2.2, 24, 0, 0.6) },
  ], { axis: 'z', crease: 60 });
  const boom = G.loft([
    { c: -4.0, pts: G.superEllipse(0.55, 0.6, 2.4, 16, 0, 1.75) },
    { c: -12.5, pts: G.superEllipse(0.22, 0.32, 2.4, 16, 0, 2.2) },
  ], { axis: 'z', crease: 60 });
  const fin = G.plate([[-0.0, 0], [1.8, 0], [2.6, 2.6], [1.6, 2.7]], { t: 0.18, bevel: 0.05, bseg: 1 });
  G.xf(fin, { r: [0, -Math.PI / 2, 0], p: [0, 2.0, -11.6] });
  const stab = G.rbox(3.6, 0.12, 0.9, 0.05, 1); G.xf(stab, { p: [0, 2.1, -10.8] });
  const engine = G.rbox(1.8, 0.9, 3.6, 0.35, 2); G.xf(engine, { p: [0, 2.9, -0.8] });
  const mast = G.cyl(0.22, 0.9, { seg: 10 }); G.xf(mast, { p: [0, 3.6, 0] });
  const skids = [];
  for (const s of [-1, 1]) {
    skids.push(G.xf(G.cyl(0.09, 6.0, { seg: 8 }), { r: [Math.PI / 2, 0, 0], p: [s * 1.3, -0.65, 0.4] }));
    for (const z of [-1.2, 1.8]) skids.push(G.between(G.cyl(0.07, 1.0, { seg: 6 }), V(s * 0.8, 0.45, z), V(s * 1.3, -0.65, z)));
  }
  const glass = G.loft([
    { c: 2.4, pts: G.superEllipse(1.25, 0.8, 2.4, 20, 0, 1.75) },
    { c: 4.3, pts: G.superEllipse(0.95, 0.62, 2.4, 20, 0, 1.3) },
    { c: 5.3, pts: G.superEllipse(0.45, 0.35, 2.2, 20, 0, 1.0) },
  ], { axis: 'z', crease: 60 });
  return {
    body: G.merge([body, boom, fin, stab, engine, mast]),
    dark: G.merge(skids),
    glass,
  };
}

export function createHelicopters(scene, mechTargets) {
  const geo = heliGeometry();
  const toStd = (g) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', g.attributes.position); b.setAttribute('normal', g.attributes.normal); return b; };
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2d3338, roughness: 0.4, metalness: 0.4 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xbfc2c0, roughness: 0.4, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.5, metalness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.05, metalness: 0.9 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.6, metalness: 0.3 });
  const discMat = new THREE.MeshBasicMaterial({ color: 0x9aa4ad, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide });
  const lensMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.94).multiplyScalar(80), toneMapped: false });
  const defs = [
    { base: V(-58, 94, 66), yaw: 2.35, target: 'chest', sweep: [7, 4], phase: 0.0, shadow: true },
    { base: V(82, 57, 50), yaw: -2.1, target: 'arm', sweep: [6, 5], phase: 1.7, shadow: true },
    { base: V(-36, 122, -78), yaw: 0.6, target: 'back', sweep: [6, 4], phase: 3.1, shadow: false },
  ];
  const helis = defs.map((d, i) => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    body.add(new THREE.Mesh(toStd(geo.body), bodyMat));
    body.add(new THREE.Mesh(toStd(geo.dark), darkMat));
    body.add(new THREE.Mesh(toStd(geo.glass), glassMat));
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.35, 6.5), stripeMat); stripe.position.set(0, 0.95, 0.6); body.add(stripe);
    // main rotor
    const rotor = new THREE.Group(); rotor.position.set(0, 4.05, 0);
    for (let k = 0; k < 4; k++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 7.4), rotorMat);
      b.position.z = 3.8; const arm = new THREE.Group(); arm.rotation.y = k * Math.PI / 2; arm.add(b); rotor.add(arm);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(7.6, 48), discMat); disc.rotation.x = -Math.PI / 2; rotor.add(disc);
    body.add(rotor);
    const trotor = new THREE.Group(); trotor.position.set(0.3, 2.2, -12.2);
    for (let k = 0; k < 2; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.4, 0.22), rotorMat); b.rotation.x = k * Math.PI / 2; trotor.add(b); }
    body.add(trotor);
    // searchlight turret under the nose
    const turret = new THREE.Group(); turret.position.set(0, -0.4, 3.6);
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.9, 16), darkMat); housing.rotation.x = Math.PI / 2; turret.add(housing);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), lensMat); lens.position.z = 0.46; turret.add(lens);
    body.add(turret);
    // navigation lights: red beacon (top), white tail strobe, red/green position lights
    const mk = (col, r, p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(col), toneMapped: false })); m.position.set(...p); body.add(m); return m; };
    const beacon = mk(0xff2010, 0.2, [0, 3.2, -1.6]);
    const beacon2 = mk(0xff2010, 0.16, [0, -1.0, -0.6]);
    const strobe = mk(0xffffff, 0.16, [0, 4.55, -12.2]);
    const navL = mk(0xff1a10, 0.14, [1.62, 1.0, 0.6]);
    const navR = mk(0x10ff40, 0.14, [-1.62, 1.0, 0.6]);
    // spotlight
    const spot = new THREE.SpotLight(0xe8f0ff, 0, 0, 0.075, 0.55, 2);
    spot.castShadow = d.shadow;
    if (d.shadow) {
      spot.shadow.mapSize.set(2048, 2048);
      spot.shadow.camera.near = 20; spot.shadow.camera.far = 260;
      spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.04;
    }
    scene.add(spot); scene.add(spot.target);
    root.position.copy(d.base);
    root.rotation.y = d.yaw;
    root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return { root, body, rotor, trotor, turret, spot, def: d, lensWorld: new THREE.Vector3(), aim: new THREE.Vector3(), lights: { beacon, beacon2, strobe, navL, navR } };
  });
  for (const h of helis) scene.add(h.root);
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
  return {
    helis,
    update(t, targets) {
      for (const h of helis) {
        const d = h.def, ph = d.phase;
        h.root.position.set(
          d.base.x + Math.sin(t * 0.21 + ph) * 3.0 + Math.sin(t * 0.53 + ph * 2) * 0.8,
          d.base.y + Math.sin(t * 0.37 + ph) * 1.6 + Math.sin(t * 0.91 + ph) * 0.35,
          d.base.z + Math.cos(t * 0.17 + ph) * 3.0);
        h.body.rotation.set(Math.sin(t * 0.43 + ph) * 0.035 + 0.06, Math.sin(t * 0.11 + ph) * 0.08, Math.sin(t * 0.39 + ph * 1.3) * 0.05);
        h.rotor.rotation.y = t * 28.0 + ph;
        {
          const bph = (t * 1.05 + ph * 0.37) % 1, sph2 = (t * 0.8 + ph * 0.21) % 1;
          const on = bph < 0.14 ? 1 : 0.0, st = sph2 < 0.05 ? 1 : 0.0;
          h.lights.beacon.material.color.setRGB(1.0, 0.12, 0.06).multiplyScalar(0.3 + 45 * on);
          h.lights.beacon2.material.color.setRGB(1.0, 0.12, 0.06).multiplyScalar(0.3 + 30 * (((t * 1.05 + ph * 0.37 + 0.5) % 1) < 0.14 ? 1 : 0));
          h.lights.strobe.material.color.setRGB(1, 1, 1).multiplyScalar(0.4 + 90 * st);
          h.lights.navL.material.color.setRGB(1.0, 0.1, 0.06).multiplyScalar(9);
          h.lights.navR.material.color.setRGB(0.1, 1.0, 0.25).multiplyScalar(9);
        }
        h.trotor.rotation.x = t * 60.0;
        h.root.updateMatrixWorld(true);
        h.turret.getWorldPosition(h.lensWorld);
        // sweeping aim around a target anchor on the mech
        const anchor = targets[d.target] || targets.chest;
        const sw = targets._cued && targets._cued.has(d.target) ? 0.2 : 1.0;
        h.aim.copy(anchor).add(_v.set(Math.sin(t * 0.13 + ph) * d.sweep[0] * sw, Math.sin(t * 0.19 + ph * 1.7) * d.sweep[1] * sw, Math.cos(t * 0.11 + ph) * 2.0 * sw));
        h.spot.position.copy(h.lensWorld);
        h.spot.target.position.copy(h.aim);
        h.spot.target.updateMatrixWorld();
        // point turret at aim
        h.turret.parent.getWorldQuaternion(_q);
        const dir = _v.copy(h.aim).sub(h.lensWorld).normalize();
        const localDir = dir.clone().applyQuaternion(_q.invert());
        h.turret.quaternion.setFromUnitVectors(V(0, 0, 1), localDir);
      }
    },
  };
}
