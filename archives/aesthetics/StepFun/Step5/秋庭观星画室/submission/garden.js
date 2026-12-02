(function () {
  'use strict';

  function buildPool() {
    const M = D.mats;
    const W = D.world;
    const cx = 0, cz = 10.6, R = 5.5;
    const cutA = .42, cutB = .88;
    const pool = new THREE.Group();
    pool.name = '水果塔水池';
    W.add(pool);
    D.refs.pool = pool;

    function diskGeometry(radius, y, rings, segments, exclude) {
      const pos = [0, y, 0], idx = [];
      for (let r = 1; r <= rings; r++) {
        const rr = radius * r / rings;
        for (let s = 0; s < segments; s++) {
          const a = s / segments * Math.PI * 2;
          pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
        }
      }
      for (let s = 0; s < segments; s++) {
        const am = (s + .5) / segments * Math.PI * 2;
        if (!exclude || !exclude(am)) idx.push(0, 1 + s, 1 + (s + 1) % segments);
      }
      for (let r = 1; r < rings; r++) {
        const inner = 1 + (r - 1) * segments;
        const outer = 1 + r * segments;
        for (let s = 0; s < segments; s++) {
          const sn = (s + 1) % segments;
          const am = (s + .5) / segments * Math.PI * 2;
          if (exclude && exclude(am)) continue;
          idx.push(inner + s, outer + s, inner + sn, inner + sn, outer + s, outer + sn);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    }

    const crustPos = [], crustCol = [], crustIdx = [];
    const colTop = new THREE.Color(0xdca356), colOuter = new THREE.Color(0xb87839), colInner = new THREE.Color(0xe7b464), colBottom = new THREE.Color(0x9d6334);
    function quad(a, b, c, d, color) {
      const base = crustPos.length / 3;
      [a, b, c, d].forEach(p => { crustPos.push(p[0], p[1], p[2]); crustCol.push(color.r, color.g, color.b); });
      crustIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const segs = 144;
    for (let i = 0; i < segs; i++) {
      const a0 = i / segs * Math.PI * 2, a1 = (i + 1) / segs * Math.PI * 2;
      const am = (a0 + a1) / 2;
      if (am > cutA && am < cutB) continue;
      if (Math.sin(am) * R + cz > 15.02) continue;
      const wave = Math.sin(am * 32) * .11;
      const ro0 = R + wave, ro1 = R + Math.sin(a1 * 32) * .11;
      const ri = R - .58;
      const p = (r, a, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
      const ot0 = p(ro0, a0, .64), ot1 = p(ro1, a1, .64);
      const ob0 = p(ro0, a0, -2.08), ob1 = p(ro1, a1, -2.08);
      const it0 = p(ri, a0, .58), it1 = p(ri, a1, .58);
      const ib0 = p(ri, a0, -2.08), ib1 = p(ri, a1, -2.08);
      quad(ot0, ot1, it1, it0, i % 5 === 0 ? colInner : colTop);
      quad(ot0, ob0, ob1, ot1, colOuter);
      quad(it0, it1, ib1, ib0, colInner);
      quad(ob0, ib0, ib1, ob1, colBottom);
      if (i % 2 === 0) {
        const bead = D.sphere(.19, i % 4 ? M.crust : M.crustLight, cx + Math.cos(am) * (R + .02), .62, cz + Math.sin(am) * (R + .02), pool, 1.02, 1, .72, 1);
        bead.rotation.y = -am;
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(crustPos, 3));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(crustCol, 3));
    cg.setIndex(crustIdx);
    cg.computeVertexNormals();
    const crust = D.add(cg, D.toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), pool, 1.006);

    const bottom = D.add(diskGeometry(R - .56, -2.08, 10, 96, a => a > cutA && a < cutB), M.crustDark, pool);
    bottom.castShadow = false;

    const waterMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      uniforms: {
        time: { value: 0 },
        deep: { value: new THREE.Color(0x2e96ad) },
        shallow: { value: new THREE.Color(0x91ddd8) },
        gleam: { value: new THREE.Color(0xd9fff1) }
      },
      vertexShader: `
        uniform float time;
        varying vec3 vW;
        varying float vWave;
        void main(){
          vec3 p=position;
          float w=sin(p.x*1.55+time*.72)*.025+sin(p.z*2.1-time*.55)*.018+sin((p.x+p.z)*3.2+time*.4)*.009;
          p.y+=w;
          vec4 world=modelMatrix*vec4(p,1.0);
          vW=world.xyz; vWave=w;
          gl_Position=projectionMatrix*viewMatrix*world;
        }`,
      fragmentShader: `
        uniform float time;
        uniform vec3 deep;
        uniform vec3 shallow;
        uniform vec3 gleam;
        varying vec3 vW;
        varying float vWave;
        void main(){
          if(vW.z>15.03) discard;
          float n=sin(vW.x*2.2+time*.5)*sin(vW.z*2.7-time*.38);
          float band=smoothstep(-.25,.55,n);
          vec3 c=mix(deep,shallow,.46+band*.38+vWave*2.0);
          float lines=abs(sin(vW.x*3.4+vW.z*1.7+time*.42));
          float caustic=smoothstep(.91,1.0,lines)*.34;
          float ring=abs(sin(length(vW.xz-vec2(1.2,10.2))*5.0-time*.6));
          caustic+=smoothstep(.965,1.0,ring)*.18;
          c=mix(c,gleam,caustic);
          float edge=smoothstep(4.1,5.0,length(vW.xz-vec2(0.0,10.6)));
          c=mix(c,shallow,edge*.22);
          gl_FragColor=vec4(c,.8);
        }`
    });
    const water = D.add(diskGeometry(R - .5, .57, 22, 120, a => a > cutA && a < cutB), waterMat, pool);
    water.castShadow = false;
    water.receiveShadow = false;
    water.renderOrder = 3;
    D.refs.poolWaterMat = waterMat;
    D.refs.poolWater = water;
    for (let i = 0; i < 5; i++) {
      const a = .35 + i * 1.18;
      const mat = new THREE.MeshBasicMaterial({ color: i % 2 ? 0xd9fff1 : 0xffe3a2, transparent: true, opacity: .05, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const ring = D.torus(.22 + (i % 2) * .12, .012, mat, Math.cos(a) * 4.45, .7, cz + Math.sin(a) * 4.45, pool, 4, 22, Math.PI * 1.35);
      ring.rotation.x = Math.PI / 2;
      ring.rotation.z = a;
      ring.castShadow = false;
      D.anim.caustics.push({ mesh: ring, base: ring.position.clone(), phase: i * .9 + .3 });
    }

    const sideShape = new THREE.Shape();
    sideShape.moveTo(-3.28, .57);
    sideShape.lineTo(3.28, .57);
    sideShape.lineTo(3.28, -2.08);
    sideShape.lineTo(-3.28, -2.08);
    sideShape.closePath();
    const side = D.add(new THREE.ShapeGeometry(sideShape), M.waterSide, pool);
    side.position.z = 15.075;
    side.castShadow = false;
    side.renderOrder = 4;
    D.box(6.58, .34, .16, M.crustDark, 0, -2.22, 15.02, pool, 1.015);
    D.box(6.6, .07, .18, M.crustLight, 0, -2.03, 15.03, pool);

    function limeSlice(x, y, z, r, rot, parent, submerged) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rot || 0;
      (parent || pool).add(g);
      D.cyl(r, r, .065, 24, M.lime, 0, 0, 0, g, 1.025);
      D.cyl(r * .84, r * .84, .07, 24, M.limeLight, 0, .006, 0, g);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        const line = D.box(.018, .012, r * .76, M.cream, Math.sin(a) * r * .4, .045, Math.cos(a) * r * .4, g);
        line.rotation.y = a;
        line.castShadow = false;
      }
      if (submerged) g.position.y = y;
      return g;
    }

    const limes = [
      [-2.8, 10.0, .72, .3], [-1.2, 12.2, .54, 1.2], [1.5, 8.3, .62, 2.2],
      [3.1, 10.7, .46, .8], [-3.4, 12.3, .4, 1.8], [.4, 6.1, .5, .2],
      [2.6, 6.9, .36, 1.1], [-1.7, 7.2, .43, 2.8]
    ];
    D.refs.limes = limes.map((p, i) => {
      const g = limeSlice(p[0], .68, p[1], p[2], p[3], pool);
      g.userData.baseRotY = g.rotation.y;
      D.anim.floatingLeaves.push({ group: g, base: g.position.clone(), phase: i * .9, amp: .035, kind: 'lime' });
      return g;
    });

    for (let i = 0; i < 11; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = 1.0 + Math.random() * 3.1;
      const mint = D.add(D.leafGeometry('ginkgo'), M.leafGreen, pool);
      mint.position.set(Math.cos(a) * rr, .7, cz + Math.sin(a) * rr);
      mint.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
      mint.scale.set(.22, .12, .22);
      mint.castShadow = false;
    }
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = 1.3 + Math.random() * 2.8;
      D.sphere(.09 + Math.random() * .04, M.blueberry, Math.cos(a) * rr, .67, cz + Math.sin(a) * rr, pool, 1.03);
    }
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = 1.2 + Math.random() * 2.8;
      const leaf = D.add(D.leafGeometry(i % 2 ? 'maple' : 'ginkgo'), i % 2 ? M.leafOrange : M.leafGold, pool);
      leaf.position.set(Math.cos(a) * rr, .705, cz + Math.sin(a) * rr);
      leaf.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
      leaf.scale.setScalar(.18 + Math.random() * .1);
      leaf.castShadow = false;
      D.anim.floatingLeaves.push({ group: leaf, base: leaf.position.clone(), phase: i, amp: .025, kind: 'leaf' });
    }

    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 ? .13 : .32;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();
    for (let i = 0; i < 4; i++) {
      const st = D.add(new THREE.ExtrudeGeometry(starShape, { depth: .055, bevelEnabled: true, bevelSize: .02, bevelThickness: .015, bevelSegments: 1 }), M.limeLight, pool, 1.02);
      st.rotation.set(-Math.PI / 2, 0, i * 1.3);
      st.position.set(-2.4 + i * 1.45, .7, 9.0 + (i % 2) * 2.8);
      st.scale.setScalar(.65 + i * .08);
    }

    const slice = new THREE.Group();
    slice.position.set(1.55, .13, 1.05);
    slice.rotation.y = -.08;
    pool.add(slice);
    D.refs.poolSlice = slice;
    const sliceWaterGeo = diskGeometry(R - .58, .55, 10, 18, a => a < cutA || a > cutB);
    // diskGeometry's center remains at the origin; the excluded wedge is the rest of the circle.
    const sw = D.add(sliceWaterGeo, waterMat, slice);
    sw.castShadow = false;
    const sliceBottom = D.add(diskGeometry(R - .58, -2.08, 5, 18, a => a < cutA || a > cutB), M.crustDark, slice);
    const arcPos = [], arcIdx = [];
    for (let i = 0; i <= 18; i++) {
      const a = cutA + (cutB - cutA) * i / 18;
      arcPos.push(Math.cos(a) * R, .62, Math.sin(a) * R, Math.cos(a) * R, -2.08, Math.sin(a) * R);
      if (i < 18) {
        const b = i * 2;
        arcIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(arcPos, 3));
    arcGeo.setIndex(arcIdx); arcGeo.computeVertexNormals();
    D.add(arcGeo, M.crust, slice, 1.01);
    [cutA, cutB].forEach(a => {
      const face = D.box(R - .55, 2.65, .08, M.crustLight, Math.cos(a) * (R / 2), -.73, Math.sin(a) * (R / 2), slice, 1.01);
      face.rotation.y = -a + Math.PI / 2;
      const waterFace = D.box(R - 1.05, 2.45, .085, M.waterSide, Math.cos(a) * (R / 2), -.68, Math.sin(a) * (R / 2), slice);
      waterFace.rotation.y = -a + Math.PI / 2;
    });
    limeSlice(-.5, .68, 2.9, .52, .7, slice);
    limeSlice(1.8, .68, 2.1, .38, 1.8, slice);

    const server = D.box(5.3, .12, 3.1, M.silver, 2.2, -2.2, 12.0, pool, 1.018);
    server.rotation.y = -.28;
    const serverLip = D.box(5.5, .18, .16, M.silver, 2.2, -2.08, 13.45, pool, 1.015);
    serverLip.rotation.y = -.28;
    const handle = D.box(3.2, .12, .28, M.silver, 5.25, -1.98, 11.25, pool, 1.02);
    handle.rotation.y = -.72;

    function koi(color, scale) {
      const g = new THREE.Group();
      pool.add(g);
      D.sphere(.28, M.koiWhite, 0, 0, 0, g, 1.025, 1.7, .62, .72);
      D.sphere(.17, color, .12, .04, 0, g, 0, 1.25, .75, .8);
      D.sphere(.12, color, -.17, -.03, .02, g, 0, 1, .8, .9);
      const tail = D.add(new THREE.ConeGeometry(.22, .38, 3), color, g, 1.02);
      tail.rotation.z = Math.PI / 2;
      tail.position.x = -.53;
      tail.scale.z = .35;
      [-1, 1].forEach(s => {
        const fin = D.add(new THREE.ConeGeometry(.1, .24, 3), M.koiWhite, g);
        fin.position.set(.02, -.02, s * .2);
        fin.rotation.x = s * Math.PI / 2;
        fin.scale.z = .3;
      });
      g.scale.setScalar(scale || 1);
      return g;
    }
    const fishData = [];
    for (let i = 0; i < 9; i++) {
      const f = koi([M.koiRed, M.koiGold, M.koiWhite][i % 3], .72 + (i % 3) * .12);
      fishData.push({ group: f, phase: i * .71, radius: 1.2 + (i % 4) * .66, speed: .11 + (i % 3) * .025, depth: -.35 - (i % 3) * .38, front: i === 0 });
    }
    D.refs.fish = fishData;
    D.anim.fish.push(...fishData);

    const frontFish = koi(M.koiRed, .9);
    frontFish.position.set(-1.6, -.85, 14.86);
    frontFish.rotation.y = Math.PI / 2;
    D.refs.frontFish = frontFish;

    limeSlice(-1.65, -.45, 15.02, .48, 0, pool);
    limeSlice(.85, -1.25, 15.04, .36, .4, pool);
    const starFront = D.add(new THREE.ExtrudeGeometry(starShape, { depth: .05, bevelEnabled: false }), M.limeLight, pool);
    starFront.position.set(1.75, -.55, 15.05);
    starFront.scale.setScalar(.7);

    const turtle = new THREE.Group();
    turtle.position.set(-2.8, .82, 10.0);
    pool.add(turtle);
    D.refs.turtle = turtle;
    D.sphere(.26, D.toon(0x607b4d), 0, .12, 0, turtle, 1.03, 1.3, .55, 1);
    D.sphere(.12, D.toon(0x8b9b61), 0, .24, 0, turtle, 0, 1.2, .35, 1);
    D.sphere(.1, D.toon(0x91a06c), .29, .12, 0, turtle, 1.03);
    [[-.16, -.18], [.16, -.18], [-.16, .18], [.16, .18]].forEach(p => D.sphere(.07, D.toon(0x718658), p[0], .04, p[1], turtle, 0, 1.2, .5, 1));
    D.sphere(.018, M.black, .36, .15, .06, turtle);
    D.sphere(.018, M.black, .36, .15, -.06, turtle);

    const dragon = new THREE.Group();
    pool.add(dragon);
    D.refs.dragonfly = dragon;
    D.beam([0, 0, 0], [.42, 0, 0], .018, M.redDark, dragon);
    D.sphere(.055, M.red, .43, 0, 0, dragon, 1.02, 1.3, .8, .8);
    [-1, 1].forEach(s => {
      const wing = D.plane(.36, .1, D.toon(0xd9f0ec, { transparent: true, opacity: .55, side: THREE.DoubleSide }), .12, .02, s * .12, dragon);
      wing.rotation.x = -Math.PI / 2;
      wing.rotation.z = s * .25;
    });

    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xd8fff4, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const ring = D.torus(.2, .012, mat, -2 + i * 1.1, .72, 11.5 + (i % 2) * 1.3, pool, 4, 32);
      ring.rotation.x = Math.PI / 2;
      ring.castShadow = false;
      D.anim.ripples.push({ mesh: ring, phase: i * 1.37, speed: .32 });
    }

    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = R + .3 + Math.random() * .8;
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      if (z > 14.8) continue;
      D.sphere(.05 + Math.random() * .05, i % 3 ? M.crustLight : M.crustDark, x, .31, z, pool, 0, 1, .5, 1);
    }

    D.stoneLantern(-6.25, 11.3, .72, W);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.3;
      D.stone(-6.0 + Math.cos(a) * .8, .38, 12.5 + Math.sin(a) * .6, .35 + Math.random() * .25, .22, .35, i % 2 ? M.stone : M.moss, W);
    }
    const stool = new THREE.Group();
    stool.position.set(5.2, .28, 12.9);
    stool.rotation.y = -.35;
    W.add(stool);
    D.box(1.1, .09, .7, M.woodLight, 0, .48, 0, stool, 1.02);
    [-1, 1].forEach(s => D.beam([s * .42, .45, -.25], [s * .48, 0, .3], .035, M.woodDark, stool));
    D.beam([-.42, .45, .25], [.48, 0, -.3], .035, M.woodDark, stool);
    const sketch = D.plane(.72, .5, new THREE.MeshBasicMaterial({ map: Tex.painting, side: THREE.DoubleSide }), 0, .55, 0, stool);
    sketch.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 3; i++) D.beam([.25 + i * .06, .58, -.18], [.32 + i * .06, .58, .2], .009, M.woodDark, stool);

    buildPineAndPampas();
  }

  function buildPineAndPampas() {
    const M = D.mats, W = D.world;
    D.makeTree('pine', 5.7, 7.4, 1.05, W);
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4;
      const rr = .35 + Math.random() * .9;
      const x = -5.3 + Math.cos(a) * rr;
      const z = 9.0 + Math.sin(a) * rr;
      const g = new THREE.Group();
      g.position.set(x, .25, z);
      W.add(g);
      for (let j = 0; j < 5; j++) {
        const h = .55 + Math.random() * .55;
        D.beam([(Math.random() - .5) * .12, 0, (Math.random() - .5) * .12], [(Math.random() - .5) * .28, h, (Math.random() - .5) * .2], .009, M.mossDark, g);
        D.sphere(.06, M.cream, (Math.random() - .5) * .2, h, (Math.random() - .5) * .16, g, 0, .55, 2.6, .55);
      }
      D.anim.pampas.push({ group: g, phase: i * .7, amp: .07 });
    }
  }

  function buildCreek() {
    const M = D.mats, W = D.world;
    const creek = new THREE.Group();
    W.add(creek);
    D.refs.creek = creek;
    const points = [[3.55, .31, -4.75], [3.9, .3, -2.7], [3.2, .29, -.6], [2.7, .29, 1.4], [1.7, .3, 3.6], [.7, .34, 5.25]];
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    D.refs.creekCurve = curve;
    D.anim.creekLeaves = [];
    for (let i = 0; i < 7; i++) {
      const leaf = D.add(D.leafGeometry(i % 2 ? 'maple' : 'ginkgo'), i % 2 ? M.leafOrange : M.leafGold, creek);
      leaf.scale.setScalar(.14 + (i % 3) * .025);
      leaf.castShadow = false;
      D.anim.creekLeaves.push({ mesh: leaf, offset: i / 7, phase: i * .8 });
    }
    const pos = [], idx = [];
    for (let i = 0; i <= 50; i++) {
      const t = i / 50;
      const p = curve.getPoint(t);
      const tangent = curve.getTangent(t);
      const n = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      const width = .48 + Math.sin(t * Math.PI) * .14;
      pos.push(p.x + n.x * width, p.y, p.z + n.z * width, p.x - n.x * width, p.y, p.z - n.z * width);
      if (i < 50) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const water = D.add(geo, D.toon(0x69b9c1, { transparent: true, opacity: .82, side: THREE.DoubleSide }), creek);
    water.castShadow = false;
    D.refs.creekWater = water;
    for (let i = 0; i < 44; i++) {
      const t = i / 44;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const n = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      [-1, 1].forEach(s => {
        D.stone(p.x + n.x * .62 * s, .28, p.z + n.z * .62 * s, .22 + Math.random() * .15, .12, .2, i % 4 ? M.stoneCool : M.moss, creek);
      });
      if (i % 3 === 0) D.sphere(.12, M.gravel, p.x + (Math.random() - .5) * .4, .27, p.z, creek, 0, 1.3, .4, 1);
    }
    const fall = D.plane(.72, 2.75, D.toon(0x9adfe0, { transparent: true, opacity: .68, side: THREE.DoubleSide }), 3.55, 1.78, -4.78, creek);
    fall.castShadow = false;
    D.refs.waterfall = fall;
    for (let i = 0; i < 5; i++) D.sprite(0xd8fff5, .45 + i * .04, 3.55 + (Math.random() - .5) * .4, .45 + Math.random() * .4, -4.55, creek, .25);

    const bridge = new THREE.Group();
    bridge.position.set(3.05, .25, -.15);
    creek.add(bridge);
    D.refs.bridge = bridge;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = -1.55 + t * 3.1;
      const y = Math.sin(t * Math.PI) * .7;
      const plank = D.box(.23, .11, 1.15, i % 2 ? M.red : M.redBright, x, y, 0, bridge, 1.025);
      plank.rotation.z = Math.cos(t * Math.PI) * .22;
    }
    [-1, 1].forEach(s => {
      const railPoints = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        railPoints.push([-1.55 + t * 3.1, Math.sin(t * Math.PI) * .7 + .62, s * .53]);
      }
      D.tube(railPoints, .045, M.redDark, bridge, 30);
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        D.beam([-1.55 + t * 3.1, Math.sin(t * Math.PI) * .7, s * .53], [-1.55 + t * 3.1, Math.sin(t * Math.PI) * .7 + .62, s * .53], .035, M.red, bridge);
      }
    });

    const spout = new THREE.Group();
    spout.position.set(4.15, .35, -1.85);
    creek.add(spout);
    D.refs.spout = spout;
    D.beam([-.45, .15, 0], [-.45, 1.1, 0], .06, M.bamboo, spout);
    D.beam([.45, .15, 0], [.45, 1.1, 0], .06, M.bamboo, spout);
    D.beam([-.5, 1.05, 0], [.55, 1.05, 0], .055, M.bambooDark, spout);
    const pivot = new THREE.Group();
    pivot.position.set(-.35, 1.02, 0);
    spout.add(pivot);
    D.cyl(.1, .1, 1.25, 10, M.bamboo, .58, 0, 0, pivot, 1.025).rotation.z = Math.PI / 2;
    D.cyl(.12, .12, .08, 10, M.bambooDark, 1.18, 0, 0, pivot).rotation.z = Math.PI / 2;
    D.refs.spoutPivot = pivot;
    D.stone(.95, .38, 0, .45, .18, .38, M.stoneCool, spout);
    const pour = D.cyl(.025, .045, .8, 7, D.toon(0xa8e7e4, { transparent: true, opacity: .7 }), 1.0, .58, 0, spout);
    pour.castShadow = false;
    D.refs.spoutWater = pour;

    D.cyl(.52, .6, .32, 12, M.stone, 4.75, .42, .65, creek, 1.03);
    D.cyl(.43, .43, .04, 18, M.water, 4.75, .6, .65, creek);
    D.beam([4.4, .68, .65], [5.15, .82, .65], .025, M.bamboo, creek);
    D.cyl(.05, .04, .28, 8, M.bamboo, 4.35, .73, .65, creek).rotation.z = Math.PI / 2;

    const lowBridge = new THREE.Group();
    lowBridge.position.set(1.55, .34, 3.75);
    lowBridge.rotation.y = -.42;
    creek.add(lowBridge);
    for (let i = 0; i < 7; i++) {
      const p = D.box(.28, .08, .95, M.woodLight, -1 + i * .33, Math.sin(i / 6 * Math.PI) * .08, 0, lowBridge, 1.02);
      p.rotation.z = Math.sin(i / 6 * Math.PI) * .06;
    }
  }

  function buildKaresansui() {
    const M = D.mats, W = D.world;
    const patch = D.plane(6.2, 5.0, M.sand, -7.25, .285, 5.35, W);
    patch.rotation.x = -Math.PI / 2;
    patch.receiveShadow = true;
    for (let i = 0; i < 18; i++) {
      const t = i / 18;
      D.stone(-10.3 + t * 6.1, .33, 2.88, .28, .12, .18, i % 3 ? M.stone : M.moss, W);
      D.stone(-10.3 + t * 6.1, .33, 7.82, .28, .12, .18, i % 3 ? M.stone : M.moss, W);
    }
    [[-8.1, .7, 5.2, .75, .8, .6], [-7.1, .55, 5.9, .55, .55, .7], [-6.4, .42, 4.8, .4, .35, .45]].forEach((p, i) => {
      D.stone(p[0], p[1], p[2], p[3], p[4], p[5], i % 2 ? M.stoneCool : M.stone, W);
      D.sphere(.35, M.moss, p[0], .34, p[2], W, 0, 1.3, .18, 1);
    });
    for (let i = 0; i < 9; i++) {
      const leaf = D.add(D.leafGeometry('maple'), i % 2 ? M.leafRed : M.leafOrange, W);
      leaf.position.set(-9.6 + Math.random() * 4.5, .31, 3.5 + Math.random() * 3.6);
      leaf.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
      leaf.scale.setScalar(.16 + Math.random() * .08);
      leaf.castShadow = false;
    }
    const rake = new THREE.Group();
    rake.position.set(-10.0, .3, 7.2);
    rake.rotation.z = -.25;
    rake.rotation.x = .2;
    W.add(rake);
    D.beam([0, 0, 0], [0, 1.7, 0], .025, M.bamboo, rake);
    D.box(.8, .06, .08, M.bambooDark, 0, .08, 0, rake);
    for (let i = 0; i < 7; i++) D.box(.025, .13, .04, M.bambooDark, -.35 + i * .117, .02, 0, rake);
  }

  function buildGateWellBicycle() {
    const M = D.mats, W = D.world;
    const gate = new THREE.Group();
    gate.position.set(-11.45, .25, 12.55);
    W.add(gate);
    D.refs.gate = gate;
    [-1.55, 1.55].forEach(x => {
      D.box(.28, 2.75, .28, M.woodDark, x, 1.38, 0, gate, 1.025);
      D.box(.42, .18, .42, M.stone, x, .09, 0, gate, 1.02);
    });
    D.box(3.55, .24, .32, M.wood, 0, 2.55, 0, gate, 1.02);
    D.box(3.9, .18, .38, M.woodDark, 0, 2.78, 0, gate, 1.02);
    const roof = D.curvedRoof(4.4, 1.6, .55, M.roof, gate);
    roof.position.y = 2.85;
    D.label('秋庭', .9, .42, 0, 2.56, .2, gate, { color: '#e7d8b3', fontSize: 105, background: '#40352d' });

    for (let side = -1; side <= 1; side += 2) {
      const startX = side < 0 ? -14.8 : -9.9;
      const endX = side < 0 ? -13.0 : -6.9;
      for (let x = startX; x <= endX; x += .28) {
        D.cyl(.035, .045, 1.45 + Math.random() * .2, 6, M.bamboo, x, .92, 12.55, W);
      }
      D.box(Math.abs(endX - startX), .08, .08, M.bambooDark, (startX + endX) / 2, .65, 12.55, W);
      D.box(Math.abs(endX - startX), .08, .08, M.bambooDark, (startX + endX) / 2, 1.35, 12.55, W);
    }

    const post = new THREE.Group();
    post.position.set(-9.35, .25, 12.6);
    W.add(post);
    D.box(.72, 1.2, .55, M.red, 0, .85, 0, post, 1.03);
    D.box(.78, .12, .62, M.redDark, 0, 1.5, 0, post, 1.02);
    D.box(.38, .08, .03, M.black, 0, 1.12, .29, post);
    D.label('〒', .25, .25, 0, 1.12, .31, post, { color: '#eee4cc', fontSize: 130 });

    const bike = new THREE.Group();
    bike.position.set(-13.55, .35, 11.55);
    bike.rotation.y = .18;
    bike.rotation.z = -.08;
    W.add(bike);
    [-.72, .72].forEach(x => {
      D.torus(.43, .035, M.black, x, .43, 0, bike, 6, 28);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        D.beam([x, .43, 0], [x + Math.cos(a) * .4, .43 + Math.sin(a) * .4, 0], .006, M.silver, bike);
      }
    });
    const framePts = [[-.72, .43, 0], [-.2, .95, 0], [.15, .43, 0], [.55, .95, 0], [.72, .43, 0]];
    D.tube([framePts[0], framePts[1], framePts[2], framePts[0]], .025, M.redDark, bike, 20);
    D.tube([framePts[1], framePts[3], framePts[4], framePts[2]], .025, M.redDark, bike, 20);
    D.beam([.55, .95, 0], [.5, 1.25, 0], .025, M.silver, bike);
    D.box(.42, .06, .16, M.black, -.2, 1.08, 0, bike, 1.02);
    D.box(.48, .34, .42, M.woodLight, .72, 1.05, 0, bike, 1.02);
    for (let i = 0; i < 5; i++) {
      D.beam([.6 + i * .06, 1.1, 0], [.65 + i * .05, 1.45, 0], .012, M.leafDark, bike);
      D.sphere(.07, i % 2 ? M.cream : M.pink, .65 + i * .05, 1.47, 0, bike, 1.02);
    }

    const well = new THREE.Group();
    well.position.set(-7.25, .25, 10.55);
    W.add(well);
    D.cyl(.92, 1.0, .75, 14, M.stone, 0, .38, 0, well, 1.025);
    D.cyl(.73, .73, .05, 24, D.toon(0x355c61), 0, .78, 0, well);
    D.torus(.86, .1, M.stoneLight, 0, .78, 0, well, 6, 32).rotation.x = Math.PI / 2;
    [-1, 1].forEach(s => D.box(.14, 2.1, .14, M.woodDark, s * .82, 1.25, 0, well, 1.02));
    D.beam([-1.0, 2.25, 0], [1.0, 2.25, 0], .09, M.wood, well, 1.02);
    D.cyl(.16, .16, .55, 10, M.woodLight, 0, 1.9, 0, well, 1.025).rotation.z = Math.PI / 2;
    D.tube([[0, 1.9, 0], [0, 1.1, 0]], .015, M.woodDark, well, 5);
    D.cyl(.25, .2, .34, 10, M.woodLight, 0, .93, 0, well, 1.025);
    const lid = D.box(1.55, .12, .8, M.wood, -.25, 1.0, .55, well, 1.02);
    lid.rotation.z = .15;
    D.cyl(.28, .23, .38, 10, M.woodLight, 1.15, .2, .45, well, 1.025);
  }

  function buildBonsaiAndFlowers() {
    const M = D.mats, W = D.world;
    const shelf = new THREE.Group();
    shelf.position.set(-5.15, .25, -.45);
    shelf.rotation.y = -.12;
    W.add(shelf);
    for (let level = 0; level < 3; level++) {
      const y = .35 + level * .55;
      const width = 2.8 - level * .35;
      D.box(width, .12, .72, M.woodDark, 0, y, 0, shelf, 1.02);
      [-1, 1].forEach(s => D.box(.12, y, .12, M.wood, s * (width / 2 - .12), y / 2, 0, shelf));
    }
    for (let i = 0; i < 6; i++) {
      const level = Math.floor(i / 2), col = i % 2;
      const x = (col ? .62 : -.62) * (1 - level * .1);
      const y = .48 + level * .55;
      D.cyl(.23, .17, .2, 9, i % 2 ? M.blue : M.crustDark, x, y, 0, shelf, 1.03);
      D.sphere(.18, M.moss, x, y + .16, 0, shelf, 0, 1.2, .5, 1);
      D.beam([x, y + .18, 0], [x + .08, y + .62, 0], .035, M.woodDark, shelf);
      D.sphere(.25, i % 2 ? M.leafRed : M.leafDark, x + .08, y + .63, 0, shelf, 1.02, 1.3, .38, 1);
    }
    D.cyl(.42, .34, .62, 12, M.crustDark, 1.7, .31, .25, W, 1.03);
    D.cyl(.35, .35, .04, 18, M.water, 1.7, .64, .25, W);
    for (let i = 0; i < 2; i++) {
      const fish = new THREE.Group();
      W.add(fish);
      D.sphere(.12, i ? M.koiWhite : M.koiGold, 0, 0, 0, fish, 1.02, 1.55, .32, .58);
      const tail = D.add(new THREE.ConeGeometry(.1, .2, 3), i ? M.koiRed : M.koiGold, fish, 1.02);
      tail.rotation.z = Math.PI / 2;
      tail.position.x = -.22;
      tail.scale.z = .35;
      D.anim.goldfish.push({ group: fish, center: new THREE.Vector3(1.7, .67, .25), phase: i * Math.PI, radius: .16 + i * .04, speed: .45 + i * .12 });
    }
    D.cyl(.2, .14, .28, 9, M.crust, -1.7, .14, .35, W, 1.03);
    D.box(.12, .32, .06, M.woodLight, -1.55, .16, .5, W).rotation.z = -.4;

    const flowerMats = [M.goldLight, M.cream, M.purple];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 7; i++) {
        const x = -9.2 + i * .62;
        const z = .45 + row * .8;
        D.cyl(.22, .16, .3, 9, M.crustDark, x, .4, z, W, 1.025);
        for (let j = 0; j < 8; j++) {
          const a = j / 8 * Math.PI * 2;
          D.beam([x, .52, z], [x + Math.cos(a) * .17, .78 + (j % 2) * .08, z + Math.sin(a) * .17], .012, M.leafDark, W);
          D.sphere(.085, flowerMats[row], x + Math.cos(a) * .18, .8 + (j % 2) * .08, z + Math.sin(a) * .18, W, 1.015, 1, .45, 1);
        }
        D.sphere(.07, M.gold, x, .86, z, W);
      }
    }
  }

  function buildBenchAndUmbrella() {
    const M = D.mats, W = D.world;
    const bench = new THREE.Group();
    bench.position.set(.35, .25, -1.55);
    W.add(bench);
    D.refs.bench = bench;
    D.box(3.0, .16, .72, M.woodDark, 0, .55, 0, bench, 1.02);
    D.box(2.8, .12, .64, M.redDark, 0, .68, 0, bench, 1.02);
    [[-1.2, -.25], [1.2, -.25], [-1.2, .25], [1.2, .25]].forEach(p => D.box(.14, .52, .14, M.woodDark, p[0], .26, p[1], bench));
    D.cyl(.32, .32, .04, 16, M.cream, -.45, .78, 0, bench, 1.02);
    for (let i = 0; i < 3; i++) D.sphere(.11, i % 2 ? M.cream : M.pink, -.58 + i * .13, .87, 0, bench, 1.025);
    D.cyl(.11, .09, .16, 10, M.cream, .55, .82, .1, bench, 1.025);
    D.cyl(.11, .09, .16, 10, M.cream, .95, .82, -.12, bench, 1.025);

    const umbrella = new THREE.Group();
    umbrella.position.set(.35, .25, -1.55);
    W.add(umbrella);
    D.refs.umbrella = umbrella;
    D.beam([0, 0, 0], [0, 3.3, 0], .045, M.woodDark, umbrella);
    const canopy = D.add(new THREE.ConeGeometry(1.95, .72, 16, 1, true), D.toon(0xc54936, { side: THREE.DoubleSide }), umbrella, 1.018);
    canopy.position.y = 3.35;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      D.beam([0, 3.72, 0], [Math.cos(a) * 1.92, 3.0, Math.sin(a) * 1.92], .012, M.redDark, umbrella);
    }
    D.sphere(.09, M.gold, 0, 3.78, 0, umbrella, 1.03);

    const pile = new THREE.Group();
    pile.position.set(2.1, .25, -3.0);
    W.add(pile);
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.random() * .7;
      const leaf = D.add(D.leafGeometry(i % 3 ? 'maple' : 'ginkgo'), i % 3 ? M.leafOrange : M.leafGold, pile);
      leaf.position.set(Math.cos(a) * rr, .08 + Math.random() * .22, Math.sin(a) * rr);
      leaf.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      leaf.scale.setScalar(.17 + Math.random() * .12);
    }
    D.sphere(.22, M.crustDark, 0, .15, 0, pile, 1.02, 1.3, .6, 1);
    const broom = new THREE.Group();
    broom.position.set(3.1, .25, -2.8);
    broom.rotation.z = -.28;
    W.add(broom);
    D.beam([0, 0, 0], [0, 1.85, 0], .025, M.bamboo, broom);
    for (let i = 0; i < 12; i++) D.beam([0, .18, 0], [(i % 4 - 1.5) * .05, -.12, (Math.floor(i / 4) - 1) * .05], .012, M.bambooDark, broom);
  }

  function buildWindmillAndJizo() {
    const M = D.mats, W = D.world;
    const rack = new THREE.Group();
    rack.position.set(5.35, .25, 4.35);
    rack.rotation.y = -.16;
    W.add(rack);
    D.refs.windmillRack = rack;
    [-1.25, 1.25].forEach(x => D.box(.12, 2.6, .12, M.woodDark, x, 1.3, 0, rack, 1.025));
    for (let y = .55; y < 2.5; y += .62) D.box(2.65, .09, .1, M.wood, 0, y, 0, rack);
    const colors = [M.redBright, M.orange, M.goldLight, M.cream];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const pivot = new THREE.Group();
        pivot.position.set(-.93 + col * .62, .9 + row * .62, .12);
        rack.add(pivot);
        for (let b = 0; b < 4; b++) {
          const shape = new THREE.Shape();
          shape.moveTo(0, 0); shape.lineTo(.24, .06); shape.lineTo(.19, .25); shape.lineTo(0, .16); shape.closePath();
          const blade = D.add(new THREE.ShapeGeometry(shape), colors[(row + col + b) % 4], pivot);
          blade.rotation.z = b * Math.PI / 2;
          blade.material.side = THREE.DoubleSide;
          blade.castShadow = false;
        }
        D.sphere(.035, M.woodDark, 0, 0, .02, pivot);
        D.anim.pinwheels.push({ group: pivot, phase: col * .55 + row * .3, speed: .45 + (col % 2) * .15 });
      }
    }

    for (let i = 0; i < 5; i++) {
      const x = 5.65 + i * .52;
      const z = 7.0 + (i % 2) * .16;
      const jizo = new THREE.Group();
      jizo.position.set(x, .25, z);
      W.add(jizo);
      D.cyl(.22, .27, .48, 10, M.stone, 0, .3, 0, jizo, 1.025);
      D.sphere(.21, M.stoneLight, 0, .7, 0, jizo, 1.03, 1, 1.05, .9);
      D.sphere(.026, M.black, -.07, .73, .18, jizo);
      D.sphere(.026, M.black, .07, .73, .18, jizo);
      D.box(.32, .25, .05, M.red, 0, .45, .22, jizo, 1.015);
      if (i % 2 === 0) D.cyl(.23, .23, .1, 10, M.redDark, 0, .89, 0, jizo, 1.02);
      D.sphere(.09, M.orange, .32, .1, .15, jizo, 1.03);
      if (i < 3) D.cyl(.07, .07, .025, 10, M.brass, -.3, .04, .25, jizo).rotation.x = Math.PI / 2;
    }
  }

  function buildPlants() {
    const M = D.mats, W = D.world;
    D.makeTree('maple', -13.7, 7.9, 1.05, W);
    D.makeTree('maple', 13.8, 12.6, .92, W);
    D.makeTree('maple', 14.0, 2.7, .78, W);
    D.makeTree('maple', -5.6, 3.4, .58, W);

    for (let i = 0; i < 26; i++) {
      const x = -13.5 + Math.random() * 27;
      const z = -2.5 + Math.random() * 14;
      if (x > -5 && z < 1) continue;
      if (x * x + (z - 10.6) * (z - 10.6) < 40) continue;
      const g = new THREE.Group();
      g.position.set(x, .25, z);
      W.add(g);
      for (let j = 0; j < 4; j++) {
        const a = j * 2.4;
        D.beam([0, 0, 0], [Math.cos(a) * .16, .38 + Math.random() * .2, Math.sin(a) * .16], .01, M.leafDark, g);
        D.sphere(.045, M.redBright, Math.cos(a) * .16, .43 + Math.random() * .15, Math.sin(a) * .16, g, 0, 1, .4, 1);
      }
    }

    for (let i = 0; i < 12; i++) {
      const x = -13.8 + Math.random() * 5;
      const z = 9.5 + Math.random() * 4;
      D.cyl(.025, .03, .28, 6, M.leafDark, x, .39, z, W);
      D.sphere(.13, M.cream, x, .55, z, W, 0, 1, .35, 1);
      D.sphere(.035, M.gold, x, .59, z, W);
    }

    const nandina = new THREE.Group();
    nandina.position.set(-9.0, .25, 13.2);
    W.add(nandina);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      D.beam([0, 0, 0], [Math.cos(a) * .35, .8 + Math.random() * .4, Math.sin(a) * .35], .025, M.woodDark, nandina);
      for (let j = 0; j < 5; j++) D.add(D.leafGeometry('ginkgo'), M.leafDark, nandina).position.set(Math.cos(a) * .35 + (Math.random() - .5) * .3, .8 + Math.random() * .4, Math.sin(a) * .35 + (Math.random() - .5) * .3);
      D.sphere(.07, M.red, Math.cos(a) * .4, .55, Math.sin(a) * .4, nandina, 1.02);
    }
    const camellia = new THREE.Group();
    camellia.position.set(-14.0, .25, 10.0);
    W.add(camellia);
    D.beam([0, 0, 0], [.2, 1.5, 0], .08, M.woodDark, camellia);
    for (let i = 0; i < 9; i++) {
      D.sphere(.22, M.leafDark, (Math.random() - .5) * 1.2, 1.2 + Math.random() * .8, (Math.random() - .5) * .8, camellia, 0, 1.3, .5, 1);
      if (i % 2 === 0) D.sphere(.12, M.pink, (Math.random() - .5) * 1.1, 1.3 + Math.random() * .7, .35, camellia, 1.02, 1, .5, 1);
    }
  }

  D.builders.push(function () {
    buildPool();
    buildCreek();
    buildKaresansui();
    buildGateWellBicycle();
    buildBonsaiAndFlowers();
    buildBenchAndUmbrella();
    buildWindmillAndJizo();
    buildPlants();
  });
})();
