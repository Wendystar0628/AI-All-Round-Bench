import * as THREE from 'three';
import { L } from './layout.js';
import { toon, flat, addOutline, GRAD_SOFT, GRAD_MID } from './materials.js';
import {
  concreteTopTexture, quayWallTexture, baseSideLandTexture, seabedTexture,
  roughConcreteTexture, grassTexture, rustTexture
} from './textures.js';
import { rng, TAU } from './util.js';

// ---------------------------------------------------------------------------
// The square base: quay slabs with visible cross-section sides, inner quay
// walls, seabed, semi-transparent water cross-section panels and the
// underwater environment (tire, chain, rocks, swaying sea grass).
// ---------------------------------------------------------------------------

function tclone(tex, rx, ry, ox = 0, oy = 0) {
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.offset.set(ox, oy);
  t.needsUpdate = true;
  return t;
}

export function createBase(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const texConcrete = concreteTopTexture(7);
  const texWall = quayWallTexture(11);
  const texWall2 = quayWallTexture(12);
  const texLand = baseSideLandTexture(21);
  const texSeabed = seabedTexture(31);
  const texRough = roughConcreteTexture(59);
  const texGrass = grassTexture(57);
  const texRust = rustTexture(71);

  const darkSide = flat(0x2e4248);
  const bottomMat = flat(0x24383e);

  function slab(w, h, d, cx, cy, cz, mats) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, mats);
    m.position.set(cx, cy, cz);
    m.receiveShadow = true;
    m.castShadow = false;
    group.add(m);
    return m;
  }

  const quayTopMat = (rx, ry) => toon({ map: tclone(texConcrete, rx, ry), wet: { specStrength: 0.10, shininess: 180, specSteps: 2, rimStrength: 0.10 } });
  const wallMat = (rx, ry, tex = texWall) => toon({ map: tclone(tex, rx, ry), grad: GRAD_MID, wet: { specStrength: 0.25, shininess: 30, rimStrength: 0.12 } });
  const landMat = (rx, ry) => toon({ map: tclone(texLand, rx, ry), grad: GRAD_MID });
  const roughMat = (rx, ry) => toon({ map: tclone(texRough, rx, ry), grad: GRAD_MID, wet: { specStrength: 0.3, shininess: 36 } });

  // ---- south quay slab: x[-24,24], z[6,24], y[-6,1.5] ----
  slab(48, 7.5, 18, 0, -2.25, 15, [
    landMat(3, 1),                    // +x (east outer wall)
    landMat(3, 1),                    // -x (west outer wall)
    quayTopMat(10, 3.8),              // +y top
    bottomMat,                        // -y
    landMat(8, 1),                    // +z (south outer wall)
    wallMat(8, 1)                     // -z inner wall facing the basin
  ]);

  // ---- east quay slab: x[13,24], z[-18,6] ----
  slab(11, 7.5, 24, 18.5, -2.25, -6, [
    landMat(4, 1),                    // +x outer
    wallMat(4, 1, texWall2),          // -x inner wall facing basin
    quayTopMat(2.2, 4.8),             // top
    bottomMat,
    wallMat(2, 1),                    // +z (internal, abuts south quay)
    darkSide                          // -z (internal, abuts hill fill)
  ]);

  // ---- hill fill: x[13,24], z[-24,-18] ----
  const hillFillTop = toon({ map: tclone(texGrass, 2, 1.2), grad: GRAD_SOFT });
  const hillBankMat = toon({ map: tclone(texGrass, 1.5, 1), color: 0x9ab88a, grad: GRAD_MID });
  slab(11, 7.5, 6, 18.5, -2.25, -21, [
    landMat(1, 1),                    // +x outer
    hillBankMat,                      // -x grassy bank facing the water strip
    hillFillTop,                      // top (under mound)
    bottomMat,
    darkSide,                         // +z internal
    landMat(1, 1)                     // -z outer (north wall)
  ]);

  // ---- breakwater: x[-4,13], z[-18.5,-16], y[-5,1.8] ----
  const bw = slab(17, 6.8, 2.5, 4.5, -1.6, -17.25, [
    darkSide,                         // +x internal
    roughMat(0.4, 1),                 // -x west end
    roughMat(6, 1),                   // top
    bottomMat,
    wallMat(6, 2, texWall2),          // +z south face (basin side)
    roughMat(6, 2)                    // -z north face (open sea)
  ]);
  bw.castShadow = true;

  // ---- distant breakwater (NW, fades into fog) ----
  const dbwMat = toon({ map: tclone(texRough, 4, 1), grad: GRAD_SOFT, color: 0xbfd0d2 });
  slab(14, 5.8, 1, -17, -2.1, -22, [dbwMat, dbwMat, dbwMat, bottomMat, dbwMat, dbwMat]);

  // ---- base bottom plate ----
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(48.4, 0.35, 48.4), flat(0x22363c));
  bottom.position.y = -6.15;
  group.add(bottom);

  // ---- seabed ----
  const seabed = new THREE.Mesh(
    new THREE.PlaneGeometry(37, 30),
    toon({ map: tclone(texSeabed, 7, 6), grad: GRAD_MID, color: 0xc0d0c4 })
  );
  seabed.rotation.x = -Math.PI / 2;
  seabed.position.set(-5.5, L.seabedY, -9);
  group.add(seabed);

  // skirt walls below the seabed at the open (water) edges of the base
  const skirtMat = toon({ color: 0x5a6e6e, grad: GRAD_MID });
  const skirtW = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.1, 30), skirtMat);
  skirtW.position.set(-24.05, -5.5, -9);
  group.add(skirtW);
  const skirtN = new THREE.Mesh(new THREE.BoxGeometry(37, 1.1, 0.3), skirtMat);
  skirtN.position.set(-5.5, -5.5, -24.05);
  group.add(skirtN);

  // ---- hill mound + retaining wall ----
  const moundGeo = new THREE.SphereGeometry(1, 28, 18);
  {
    // gentle noise so the hill is not a perfect dome + vertex color variation
    const pos = moundGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cA = new THREE.Color(0x8aa878);
    const cB = new THREE.Color(0xa0b890);
    const cC = new THREE.Color(0x74906a);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = 1 + 0.11 * Math.sin(x * 7.1 + 1.3) * Math.sin(z * 6.3 + 2.1) + 0.07 * Math.sin(y * 9.7 + x * 3.1);
      pos.setXYZ(i, x * n, y * n, z * n);
      const v = 0.5 + 0.5 * Math.sin(x * 5.3 + z * 4.1) * Math.sin(z * 6.7 - x * 2.2);
      tmp.copy(cA).lerp(cB, v);
      if (y < 0.35) tmp.lerp(cC, 0.5);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    moundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    moundGeo.computeVertexNormals();
  }
  const mound = new THREE.Mesh(moundGeo, toon({ grad: GRAD_SOFT, vertexColors: true }));
  mound.scale.set(7.0, 4.6, 3.6);
  mound.position.set(18.2, 1.2, -21.2);
  mound.castShadow = true;
  mound.receiveShadow = true;
  group.add(mound);

  const retainMat = toon({ map: tclone(texRough, 3, 0.6), grad: GRAD_MID });
  const retainW = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.2, 3.2), retainMat);
  retainW.position.set(13.3, 1.7, -20.8);
  retainW.castShadow = true;
  group.add(retainW);
  addOutline(retainW, 0.03);

  // ---- perimeter rim frame (model-base edge; frames the water sides) ----
  const rimMat = toon({ color: 0x4a5e64, grad: GRAD_MID });
  const rimH = 0.34, rimT = 0.3, rimY = 0.05;
  const rimN = new THREE.Mesh(new THREE.BoxGeometry(48.6, rimH, rimT), rimMat);
  rimN.position.set(0, rimY, -24.15);
  group.add(rimN);
  const rimW = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, 48.6), rimMat);
  rimW.position.set(-24.15, rimY, 0);
  group.add(rimW);
  const rimS = new THREE.Mesh(new THREE.BoxGeometry(48.6, rimH, rimT), rimMat);
  rimS.position.set(0, rimY, 24.15);
  group.add(rimS);
  const rimE = new THREE.Mesh(new THREE.BoxGeometry(rimT, rimH, 48.6), rimMat);
  rimE.position.set(24.15, rimY, 0);
  group.add(rimE);

  // =====================================================================
  // Semi-transparent water cross-section panels (north + west base walls)
  // =====================================================================
  const panelUniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(0x6fb8b4) },
    uDeep: { value: new THREE.Color(0x2a6068) },
    uLine: { value: new THREE.Color(0xdff2ee) },
    uSky: { value: new THREE.Color(0xe8f4f4) }
  };
  const panelMat = new THREE.ShaderMaterial({
    uniforms: panelUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4( position, 1.0 );
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying vec3 vWorld;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uLine;
      uniform vec3 uSky;
      void main() {
        float depth = clamp( -vWorld.y / 5.0, 0.0, 1.0 );
        vec3 col = mix( uShallow, uDeep, depth * 0.85 );
        // slow caustic shimmer
        float c = sin( vWorld.x * 1.6 + uTime * 0.6 ) * sin( vWorld.z * 1.2 - uTime * 0.45 + vWorld.y * 2.2 );
        float c2 = sin( vWorld.x * 0.7 - uTime * 0.3 + vWorld.y * 1.4 ) * sin( vWorld.z * 1.9 + uTime * 0.5 );
        col += vec3( 0.06, 0.10, 0.10 ) * smoothstep( 0.55, 1.0, c * 0.6 + c2 * 0.4 + 0.5 ) * ( 1.0 - depth * 0.6 );
        // bright waterline band at y = 0
        float wl = exp( -abs( vWorld.y ) * 5.0 );
        col += uLine * wl * 0.35;
        // suspended particles
        float p = fract( sin( dot( floor( vWorld.xz * 3.0 + vWorld.y ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        col += vec3( 0.10 ) * step( 0.985, p ) * ( 0.5 + 0.5 * sin( uTime * 2.0 + p * 40.0 ) );
        // fresnel: more opaque + sky tint at grazing angles
        vec3 viewDir = normalize( cameraPosition - vWorld );
        float fres = pow( 1.0 - abs( viewDir.y * 0.3 + 0.7 ), 2.0 );
        col = mix( col, uSky, fres * 0.25 );
        float alpha = mix( 0.16, 0.30, depth ) + fres * 0.10 + wl * 0.18;
        // soften panel edges
        float edge = smoothstep( 0.0, 0.04, vUv.x ) * smoothstep( 1.0, 0.96, vUv.x )
                   * smoothstep( 0.0, 0.06, vUv.y ) * smoothstep( 1.0, 0.97, vUv.y );
        gl_FragColor = vec4( col, clamp( alpha, 0.0, 0.85 ) * edge );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const northPanel = new THREE.Mesh(new THREE.PlaneGeometry(37, 5), panelMat);
  northPanel.position.set(-5.5, -2.5, -23.94);
  northPanel.renderOrder = 8;
  group.add(northPanel);
  const westPanel = new THREE.Mesh(new THREE.PlaneGeometry(30, 5), panelMat);
  westPanel.rotation.y = Math.PI / 2;
  westPanel.position.set(-23.94, -2.5, -9);
  westPanel.renderOrder = 8;
  group.add(westPanel);

  // =====================================================================
  // Underwater environment
  // =====================================================================
  const underwater = new THREE.Group();
  group.add(underwater);

  const rand = rng(1234);

  // old tire on the seabed
  const tireMat = toon({ color: 0x3a3f42, grad: GRAD_MID });
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.24, 10, 22), tireMat);
  tire.rotation.x = Math.PI / 2 + 0.25;
  tire.rotation.z = 0.4;
  tire.position.set(-10.5, -4.62, -6.5);
  underwater.add(tire);
  addOutline(tire, 0.03, 0x1e2a2e);
  // tire tread blocks
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.3), tireMat);
    b.position.set(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0);
    b.rotation.z = a;
    tire.add(b);
  }

  // anchor chain snaking across the seabed
  const chainMat = toon({ color: 0x6a5a4a, grad: GRAD_MID, map: tclone(texRust, 1, 1) });
  const chainPts = [];
  for (let i = 0; i <= 16; i++) {
    const u = i / 16;
    chainPts.push(new THREE.Vector3(
      lerpNum(1.5, 7.5, u) + Math.sin(u * 5) * 0.8,
      -4.82 + Math.sin(u * 9) * 0.06,
      lerpNum(-7.5, -13.5, u) + Math.cos(u * 4) * 0.6
    ));
  }
  for (let i = 0; i < chainPts.length - 1; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.045, 6, 10), chainMat);
    link.position.copy(chainPts[i]);
    link.rotation.y = (i % 2) * Math.PI / 2 + 0.3;
    link.rotation.x = Math.PI / 2 + (rand() - 0.5) * 0.4;
    underwater.add(link);
  }
  // small old anchor at the chain end
  const anchor = new THREE.Group();
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), chainMat);
  shank.rotation.z = Math.PI / 2.4;
  anchor.add(shank);
  const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6), chainMat);
  stock.rotation.x = Math.PI / 2;
  stock.position.set(-0.32, 0.28, 0);
  anchor.add(stock);
  for (const s of [-1, 1]) {
    const fluke = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 5), chainMat);
    fluke.position.set(0.38, -0.18, s * 0.16);
    fluke.rotation.z = -0.9;
    fluke.rotation.x = s * 0.5;
    anchor.add(fluke);
  }
  anchor.position.set(7.8, -4.7, -13.8);
  anchor.rotation.y = 0.7;
  underwater.add(anchor);

  // scattered rocks
  const rockMat = toon({ color: 0x7d8f8c, grad: GRAD_MID });
  for (let i = 0; i < 9; i++) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25 + rand() * 0.45, 0), rockMat);
    r.position.set(-20 + rand() * 30, -4.85 + rand() * 0.15, -22 + rand() * 26);
    r.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    r.scale.y = 0.6;
    underwater.add(r);
  }

  // starfish
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2;
    const r = i % 2 === 0 ? 0.28 : 0.11;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(x, y); else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const starMat = toon({ color: 0xd98a4a, grad: GRAD_SOFT, side: THREE.DoubleSide });
  for (const [sx, sz, sr] of [[-9.2, -5.4, 0.4], [3.5, -11.5, 1.2], [-15, -12, 2.1]]) {
    const star = new THREE.Mesh(new THREE.ShapeGeometry(starShape), starMat);
    star.rotation.x = -Math.PI / 2;
    star.rotation.z = sr;
    star.position.set(sx, -4.93, sz);
    underwater.add(star);
  }

  // ---- swaying sea grass clusters ----
  const bladeMat = toon({ color: 0x4e8a5e, grad: GRAD_SOFT, side: THREE.DoubleSide });
  const bladeMat2 = toon({ color: 0x6aa06a, grad: GRAD_SOFT, side: THREE.DoubleSide });
  const swayers = []; // { mesh, phase, amp, baseRot }
  function grassCluster(x, z, n, scale = 1, onWall = null) {
    const g = new THREE.Group();
    g.position.set(x, onWall ? onWall.y : L.seabedY + 0.05, z);
    if (onWall) g.rotation.y = onWall.ry || 0;
    for (let i = 0; i < n; i++) {
      const h = (0.7 + rand() * 0.9) * scale;
      const geo = new THREE.PlaneGeometry(0.09 * scale, h, 1, 3);
      // taper the blade
      const pos = geo.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const yy = pos.getY(v);
        const t = (yy + h / 2) / h;
        pos.setX(v, pos.getX(v) * (1 - t * 0.85));
        pos.setZ(v, Math.sin(t * 3) * 0.06);
      }
      geo.translate(0, h / 2, 0);
      const blade = new THREE.Mesh(geo, rand() > 0.5 ? bladeMat : bladeMat2);
      blade.position.set((rand() - 0.5) * 0.5 * scale, 0, (rand() - 0.5) * 0.5 * scale);
      blade.rotation.y = rand() * TAU;
      const base = (rand() - 0.5) * 0.5;
      blade.rotation.z = base;
      g.add(blade);
      swayers.push({ mesh: blade, phase: rand() * TAU, amp: 0.16 + rand() * 0.14, base, speed: 0.9 + rand() * 0.5 });
    }
    underwater.add(g);
    return g;
  }
  // seabed clusters
  grassCluster(-16, 4.6, 6, 1.1);
  grassCluster(-11, 4.9, 5, 0.9);
  grassCluster(-5, 4.7, 6, 1.0);
  grassCluster(12.2, -3, 5, 1.0);
  grassCluster(12.2, -9, 6, 1.1);
  grassCluster(12.2, -14.5, 5, 0.9);
  grassCluster(1, -15.6, 5, 1.0);
  grassCluster(6, -15.6, 6, 1.05);
  grassCluster(-19, -18, 5, 1.2);
  grassCluster(-2, -10, 4, 0.8);
  grassCluster(8, -3, 4, 0.85);
  // wall-hugging seaweed (on inner walls, just above seabed)
  grassCluster(-8, 5.75, 5, 0.8, { y: -4.4, ry: Math.PI });
  grassCluster(2, 5.75, 4, 0.7, { y: -4.5, ry: Math.PI });
  grassCluster(12.75, -6, 5, 0.8, { y: -4.4, ry: -Math.PI / 2 });

  // ---- mooring rings on inner walls ----
  const ironMat = toon({ color: 0x3c4448, grad: GRAD_MID, wet: { specStrength: 0.3, shininess: 50 } });
  function mooringRing(x, y, z, ry) {
    const g = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.08), ironMat);
    g.add(plate);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 8, 14), ironMat);
    ring.position.set(0, -0.22, 0.06);
    ring.rotation.x = 0.35;
    g.add(ring);
    g.position.set(x, y, z);
    g.rotation.y = ry;
    group.add(g);
  }
  mooringRing(-4, 0.85, 5.94, Math.PI);
  mooringRing(6.5, 0.85, 5.94, Math.PI);
  mooringRing(-14, 0.85, 5.94, Math.PI);
  mooringRing(12.94, 0.85, -2, -Math.PI / 2);
  mooringRing(12.94, 0.85, -10, -Math.PI / 2);

  // ---- rusty ladders down the walls ----
  function ladder(x, z, ry, topY = 1.5, bottomY = -1.2) {
    const g = new THREE.Group();
    const h = topY - bottomY;
    const rustMat = toon({ map: tclone(texRust, 1, 2), color: 0x9a7a5a, grad: GRAD_MID });
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, h, 6), rustMat);
      rail.position.set(s * 0.24, h / 2, 0);
      g.add(rail);
    }
    const n = Math.floor(h / 0.32);
    for (let i = 1; i < n; i++) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.48, 6), rustMat);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(0, (i / n) * h, 0);
      g.add(rung);
    }
    g.position.set(x, bottomY, z);
    g.rotation.y = ry;
    group.add(g);
  }
  ladder(-1.5, 5.9, Math.PI);
  ladder(12.9, -5.5, -Math.PI / 2);

  // =====================================================================
  function update(T) {
    panelUniforms.uTime.value = T;
    for (const s of swayers) {
      s.mesh.rotation.z = s.base + Math.sin(T * s.speed + s.phase) * s.amp
        + Math.sin(T * s.speed * 2.3 + s.phase * 1.7) * s.amp * 0.3;
      s.mesh.rotation.x = Math.sin(T * s.speed * 0.7 + s.phase * 2.1) * s.amp * 0.4;
    }
  }

  return { group, update, panelMat, underwater };
}

function lerpNum(a, b, t) { return a + (b - a) * t; }
