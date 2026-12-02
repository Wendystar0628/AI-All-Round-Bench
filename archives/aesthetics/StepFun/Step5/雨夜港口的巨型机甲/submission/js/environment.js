/* Rain, ocean, port, helicopters and atmospheric lighting. All assets are procedural. */
(function () {
  'use strict';
  const B = window.BD;

  function buildEnvironment(scene, renderer, mech, M) {
    const random = B.rng(1947);
    const colliders = [];
    const dynamic = { helicopters: [], beacons: [], mist: [], foamRings: [], foamPatches: [], lightning: [], cranes: [] };

    scene.fog = new THREE.FogExp2(0x07131e, .0031);

    /* ——— Low storm cloud sky ——— */
    const skyUniforms = { uTime: { value: 0 }, uFlash: { value: 0 } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1250, 36, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: skyUniforms,
      vertexShader: 'varying vec3 vWorld; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: [
        'varying vec3 vWorld; uniform float uTime; uniform float uFlash;',
        'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
        'float noise(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}',
        'float fbm(vec2 p){float v=0.,a=.5; for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+17.1;a*=.5;}return v;}',
        'void main(){ vec3 d=normalize(vWorld-cameraPosition); float h=clamp(d.y*.9+.12,0.,1.);',
        'vec3 col=mix(vec3(.055,.095,.13),vec3(.009,.019,.034),pow(h,.55));',
        'vec2 cp=d.xz/(abs(d.y)+.24)*1.45+vec2(uTime*.006,uTime*.002);',
        'float clouds=fbm(cp*1.8)+.45*fbm(cp*4.1+9.2);',
        'col*=mix(.48,1.28,smoothstep(.25,.82,clouds));',
        'float horizon=exp(-abs(d.y+.01)*10.); col+=vec3(.12,.062,.025)*horizon*max(0.,-d.z);',
        'float lightning=uFlash*(.55+.45*noise(cp*8.+uTime)); col+=vec3(.62,.76,.92)*lightning*(.35+.65*clouds);',
        'gl_FragColor=vec4(col,1.); }'
      ].join('\n')
    }));
    sky.frustumCulled = false; scene.add(sky);

    const boltMat = new THREE.LineBasicMaterial({ color: new THREE.Color(2.2, 2.6, 3.0), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    const boltPoints = [
      [-185, 275, -540], [-168, 238, -522], [-184, 216, -514], [-151, 187, -498],
      [-169, 160, -490], [-124, 132, -474], [-138, 104, -466], [-112, 78, -458]
    ];
    const boltGeo = new THREE.BufferGeometry().setFromPoints(boltPoints.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    const bolt = new THREE.Line(boltGeo, boltMat); bolt.frustumCulled = false; scene.add(bolt); dynamic.lightning.push(bolt);
    [
      [[-168, 238, -522], [-122, 226, -512], [-104, 202, -502], [-72, 194, -496]],
      [[-151, 187, -498], [-185, 171, -492], [-205, 145, -482]],
      [[-124, 132, -474], [-83, 119, -466], [-66, 96, -458]]
    ].forEach(function (pts) {
      const bg = new THREE.BufferGeometry().setFromPoints(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
      const bl = new THREE.Line(bg, boltMat); bl.frustumCulled = false; scene.add(bl); dynamic.lightning.push(bl);
    });

    const hemi = new THREE.HemisphereLight(0x6689a2, 0x071019, .84); scene.add(hemi);
    const portAmbient = new THREE.AmbientLight(0x284355, .22); scene.add(portAmbient);
    const moon = new THREE.DirectionalLight(0xb8d9ee, 2.25);
    moon.position.set(95, 125, 120); moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.left = -95; moon.shadow.camera.right = 95;
    moon.shadow.camera.top = 105; moon.shadow.camera.bottom = -65;
    moon.shadow.camera.near = 10; moon.shadow.camera.far = 360;
    moon.shadow.bias = -.00035; moon.shadow.normalBias = .12;
    moon.target.position.set(0, 30, 0); scene.add(moon, moon.target);
    const rim = new THREE.DirectionalLight(0xffb56e, 1.9); rim.position.set(-80, 70, -130); scene.add(rim);
    const flashLight = new THREE.DirectionalLight(0xd9edff, 0); flashLight.position.set(-160, 180, 80); scene.add(flashLight);

    /* ——— Ocean: analytic swell, broken reflections, rain rings and foam ——— */
    const oceanUniforms = {
      uTime: { value: 0 }, uStorm: { value: 0 }, uBigWave: { value: 0 },
      uFlash: { value: 0 }, uDeep: { value: new THREE.Color(0x03111d) },
      uShallow: { value: new THREE.Color(0x0b3445) }
    };
    const oceanGeo = new THREE.PlaneGeometry(1450, 1250, 230, 200);
    oceanGeo.rotateX(-Math.PI / 2);
    const ocean = new THREE.Mesh(oceanGeo, new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: [
        'uniform float uTime; uniform float uStorm; uniform float uBigWave;',
        'varying vec3 vWorld; varying float vHeight; varying vec2 vP; varying vec3 vNormal;',
        'float waves(vec2 p){ float t=uTime;',
        'float a=sin(p.y*.072+p.x*.026+t*1.08)*1.85;',
        'float b=sin(p.x*.112-p.y*.058+t*1.47)*.76;',
        'float c=sin(p.x*.225+p.y*.137+t*2.12)*.3;',
        'float d=sin(p.x*.41-p.y*.24+t*2.9)*.11;',
        'float big=uBigWave*4.6*exp(-pow((p.y-13.)/19.,2.))*(.72+.28*sin(p.x*.13+t*2.));',
        'return a+b+c+d+big; }',
        'void main(){ vec3 p=position; vec2 q=p.xz; float h=waves(q);',
        'float e=.55; float hx=waves(q+vec2(e,0.))-waves(q-vec2(e,0.)); float hz=waves(q+vec2(0.,e))-waves(q-vec2(0.,e));',
        'p.y=h; vHeight=h; vP=q; vNormal=normalize(vec3(-hx/(2.*e),1.,-hz/(2.*e))); vec4 w=modelMatrix*vec4(p,1.); vWorld=w.xyz;',
        'gl_Position=projectionMatrix*viewMatrix*w; }'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform float uStorm; uniform float uBigWave; uniform float uFlash; uniform vec3 uDeep; uniform vec3 uShallow;',
        'varying vec3 vWorld; varying float vHeight; varying vec2 vP; varying vec3 vNormal;',
        'float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5453);}',
        'float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}',
        'void main(){ vec3 n=normalize(vNormal);',
        'vec2 p=vWorld.xz; float t=uTime;',
        'n.xz+=vec2(sin(p.x*6.7+t*3.1),cos(p.y*7.9-t*2.7))*.008; n=normalize(n);',
        'vec3 viewDir=normalize(cameraPosition-vWorld); float fres=pow(1.-max(dot(n,viewDir),0.),3.);',
        'vec3 col=mix(uDeep,uShallow,.34+.25*n.y+.18*sin(p.y*.04+t*.3));',
        'col=mix(col,vec3(.075,.14,.18),fres*.7);',
        'vec3 l1=normalize(vec3(.35,.8,.45)); vec3 l2=normalize(vec3(-.45,.55,-.65));',
        'float s1=pow(max(dot(reflect(-l1,n),viewDir),0.),95.); float s2=pow(max(dot(reflect(-l2,n),viewDir),0.),150.);',
        'col+=vec3(.62,.82,.9)*s1*1.8+vec3(1.,.58,.24)*s2*1.5;',
        'float grain=noise(p*2.4+vec2(t*.3,-t*.5));',
        'float refl=exp(-abs(p.x)*.16)*exp(-abs(p.y-9.)*.035); col+=vec3(1.5,.46,.08)*refl*(.18+.55*grain);',
        'float dock=exp(-abs(p.y+63.)*.28); col+=vec3(.9,.53,.2)*dock*(.12+.35*grain);',
        'float city=exp(-abs(p.y+430.)*.012)*exp(-abs(p.x)*.0018); col+=vec3(.32,.22,.12)*city*grain;',
        'float crest=smoothstep(2.15,3.05,vHeight+.35*noise(p*.7+t*.2));',
        'float legs=exp(-length(p-vec2(-9.25,1.))* .34)+exp(-length(p-vec2(9.25,1.))*.34);',
        'float shore=exp(-abs(p.y+61.)*.65);',
        'float bigFoam=uBigWave*smoothstep(5.,18.,p.y)*(1.-smoothstep(34.,58.,p.y))*smoothstep(.28,.72,noise(p*.42+vec2(t*.6,-t*.9))+.35*crest);',
        'float whitecap=smoothstep(2.5,3.0,vHeight)*smoothstep(.62,.84,noise(p*.28+vec2(t*.04,-t*.07)));',
        'float foam=clamp(max(max(crest*.38,bigFoam*.94),whitecap*.42)+(legs*.34+shore*.55)*smoothstep(.25,.85,grain+crest),0.,1.);',
        'col=mix(col,vec3(.78,.88,.9),foam*.88);',
        'col+=vec3(.35,.48,.58)*uFlash*(.3+.7*fres);',
        'gl_FragColor=vec4(col,1.); }'
      ].join('\n'),
      extensions: { derivatives: true }
    }));
    ocean.receiveShadow = false; ocean.frustumCulled = false; scene.add(ocean);

    /* Contact darkness beneath the feet, broken by foam. */
    const shadowTex = B.canvasTexture(256, 256, function (ctx, w, h) {
      const g = ctx.createRadialGradient(w / 2, h / 2, 5, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,.7)'); g.addColorStop(.45, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    for (const s of [-1, 1]) {
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(24, 30), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: .55, depthWrite: false }));
      sp.rotation.x = -Math.PI / 2; sp.position.set(s * 9.25, .18, 1); scene.add(sp);
    }

    /* ——— Rain fields ——— */
    function rainField(count, near) {
      const pos = new Float32Array(count * 6), tail = new Float32Array(count * 2), seed = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        const x = (random() - .5) * (near ? 90 : 720);
        const y = random() * (near ? 48 : 180);
        const z = (random() - .5) * (near ? 90 : 690) + (near ? 0 : 20);
        pos.set([x, y, z, x, y, z], i * 6);
        tail[i * 2] = 0; tail[i * 2 + 1] = 1;
        seed[i * 2] = seed[i * 2 + 1] = random();
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
      g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      const uniforms = {
        uTime: { value: 0 }, uWind: { value: .25 }, uNear: { value: near ? 1 : 0 },
        uCenter: { value: new THREE.Vector3() }, uOpacity: { value: near ? .34 : .2 }
      };
      const mat = new THREE.ShaderMaterial({
        uniforms: uniforms, transparent: true, depthWrite: false, blending: THREE.NormalBlending,
        vertexShader: [
          'uniform float uTime; uniform float uWind; uniform float uNear; uniform vec3 uCenter;',
          'attribute float aTail; attribute float aSeed; varying float vAlpha;',
          'void main(){ vec3 p=position; float span=mix(180.,48.,uNear);',
          'float fall=mod(p.y-uTime*(34.+aSeed*22.),span); p.y=fall;',
          'p.x+=(span-fall)*uWind*.48; p.z+=(span-fall)*uWind*.12;',
          'p.y-=aTail*(1.2+aSeed*2.4); p.x-=aTail*uWind*2.2;',
          'if(uNear>.5){p+=uCenter; p.y+=uCenter.y-18.;}',
          'vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;',
          'vAlpha=(.35+.65*aSeed)*mix(.35,1.,clamp(p.y/span,0.,1.)); }'
        ].join('\n'),
        fragmentShader: [
          'uniform float uOpacity; varying float vAlpha;',
          'void main(){ gl_FragColor=vec4(.63,.78,.86,uOpacity*vAlpha); }'
        ].join('\n')
      });
      const lines = new THREE.LineSegments(g, mat); lines.frustumCulled = false; scene.add(lines);
      return { lines: lines, uniforms: uniforms };
    }
    const rainFar = rainField(10500, false);
    const rainNear = rainField(900, true);

    /* ——— Port concrete, quay furniture and container yard ——— */
    const portStatic = new THREE.Group(); scene.add(portStatic);
    const concrete = new THREE.MeshStandardMaterial({ color: 0x242d31, roughness: .74, metalness: .16 });
    const concreteWet = new THREE.MeshPhysicalMaterial({ color: 0x1b272d, roughness: .28, metalness: .3, clearcoat: .8, clearcoatRoughness: .16 });
    const cranePaint = new THREE.MeshStandardMaterial({ color: 0xa96d2f, roughness: .48, metalness: .55 });
    const craneDark = new THREE.MeshStandardMaterial({ color: 0x4b463b, roughness: .55, metalness: .65 });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x17232b, roughness: .42, metalness: .78 });
    const lampWhite = new THREE.MeshBasicMaterial({ color: 0xdff5ff, toneMapped: false });
    const lampWarm = new THREE.MeshBasicMaterial({ color: 0xffbd6d, toneMapped: false });
    const lampRed = new THREE.MeshBasicMaterial({ color: 0xff392d, toneMapped: false });

    B.plate(portStatic, 760, 4.2, 520, concrete, 0, 2.0, -324, 0, 0, 0, .08);
    B.plate(portStatic, 760, 16, 7, concreteWet, 0, -4.0, -62.5, 0, 0, 0, .05);
    B.plate(portStatic, 750, .18, 1.0, M.yellow, 0, 4.2, -67, 0, 0, 0, .02);
    const dockGlowTex = B.canvasTexture(64, 64, function (ctx, w, h) {
      const gg = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(.18, 'rgba(255,212,150,.85)'); gg.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.fillStyle = gg; ctx.fillRect(0, 0, w, h);
    });
    for (let i = 0; i < 46; i++) {
      const x = -360 + i * 16;
      B.plate(portStatic, 7.8, .12, 1.2, i % 2 ? M.black : M.yellow, x, 4.24, -69.2, 0, 0, 0, .01);
      B.disc(portStatic, .62, 1.1, steelDark, x, 4.7, -75, 0, 0, 0, 10);
      B.plate(portStatic, 1.8, .45, .7, steelDark, x, 5.15, -75, 0, 0, 0, .06);
      B.disc(portStatic, .85, 3.6, M.rubber, x, -.2, -57.8, Math.PI / 2, 0, 0, 12);
      if (i % 3 === 0) {
        B.disc(portStatic, .22, 1.4, steelDark, x, 5.0, -70.2, 0, 0, 0, 8);
        B.plate(portStatic, .7, .28, .55, lampWarm, x, 5.75, -70.2, 0, 0, 0, .04);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dockGlowTex, color: 0xffc27d, transparent: true, opacity: .68, blending: THREE.AdditiveBlending, depthWrite: false }));
        glow.position.set(x, 5.8, -70.0); glow.scale.set(3.4, 3.4, 1); scene.add(glow);
      }
    }
    for (let i = 0; i < 13; i++) B.plate(portStatic, .16, .03, 420, M.white, -330 + i * 55, 4.24, -330, 0, 0, 0, .005);

    const corrugated = B.canvasTexture(512, 128, function (ctx, w, h) {
      ctx.fillStyle = '#b7c0c1'; ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 18) {
        const g = ctx.createLinearGradient(x, 0, x + 18, 0);
        g.addColorStop(0, '#788487'); g.addColorStop(.35, '#d3d9d8'); g.addColorStop(.7, '#a8b2b2'); g.addColorStop(1, '#687477');
        ctx.fillStyle = g; ctx.fillRect(x, 0, 18, h);
      }
      ctx.fillStyle = 'rgba(20,28,30,.5)'; ctx.fillRect(0, 0, w, 5); ctx.fillRect(0, h - 5, w, 5);
      ctx.fillStyle = 'rgba(230,238,235,.65)'; ctx.font = '700 23px Arial'; ctx.fillText('DPDC  //  07', 28, 72);
    }, [1, 1]);
    const containerMat = new THREE.MeshStandardMaterial({ map: corrugated, color: 0xffffff, roughness: .58, metalness: .42 });
    const containerGeo = new THREE.BoxGeometry(12.2, 2.6, 2.55);
    const containerData = [];
    const palette = [0x8e3d32, 0x2d5870, 0xb16b32, 0x3e6655, 0x9ba6a3, 0x505c63, 0x786342];
    for (let row = 0; row < 17; row++) {
      for (let col = 0; col < 22; col++) {
        if (random() < .17) continue;
        const x = -315 + col * 29.2 + (row % 2) * 5;
        const z = -112 - row * 23.5;
        const levels = 2 + Math.floor(random() * 4);
        for (let l = 0; l < levels; l++) containerData.push({ x: x, y: 5.55 + l * 2.64, z: z, ry: random() < .12 ? Math.PI / 2 : 0, c: palette[Math.floor(random() * palette.length)] });
      }
    }
    const containers = new THREE.InstancedMesh(containerGeo, containerMat, containerData.length);
    const dummy = new THREE.Object3D();
    containerData.forEach(function (d, i) {
      dummy.position.set(d.x, d.y, d.z); dummy.rotation.set(0, d.ry, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      containers.setMatrixAt(i, dummy.matrix); containers.setColorAt(i, new THREE.Color(d.c));
    });
    containers.castShadow = true; containers.receiveShadow = true; containers.userData.noMerge = true;
    containers.instanceMatrix.needsUpdate = true; if (containers.instanceColor) containers.instanceColor.needsUpdate = true;
    scene.add(containers);
    colliders.push({ min: new THREE.Vector3(-340, 4, -540), max: new THREE.Vector3(340, 19, -96) });

    function beamBetween(parent, a, b, width, mat, depth) {
      const av = new THREE.Vector3(a[0], a[1], a[2]), bv = new THREE.Vector3(b[0], b[1], b[2]);
      const dir = bv.clone().sub(av), len = dir.length();
      const m = B.plate(parent, width, len, depth || width, mat, 0, 0, 0, 0, 0, 0, Math.min(.07, width * .12));
      m.position.copy(av).add(bv).multiplyScalar(.5);
      m.quaternion.setFromUnitVectors(B.UP, dir.normalize());
      return m;
    }

    function makeCrane(x, z, withContainer) {
      const g = new THREE.Group(); g.position.set(x, 4, z); portStatic.add(g);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        beamBetween(g, [sx * 13, 0, sz * 12], [sx * 10, 45, sz * 9], 1.65, cranePaint, 1.65);
        B.plate(g, 3.2, 1.2, 5.0, craneDark, sx * 13, .5, sz * 12, 0, 0, 0, .12);
      }
      beamBetween(g, [-13, 12, -12], [13, 12, -12], 1.1, cranePaint);
      beamBetween(g, [-13, 12, 12], [13, 12, 12], 1.1, cranePaint);
      beamBetween(g, [-13, 34, -12], [13, 34, -12], 1.0, cranePaint);
      beamBetween(g, [-13, 34, 12], [13, 34, 12], 1.0, cranePaint);
      for (const sx of [-1, 1]) {
        beamBetween(g, [sx * 8.5, 45, -34], [sx * 8.5, 45, 78], 1.25, cranePaint, 1.25);
        beamBetween(g, [sx * 8.5, 51, -30], [sx * 8.5, 51, 72], .8, cranePaint, .8);
        for (let i = 0; i < 12; i++) {
          const zz = -30 + i * 8.6;
          beamBetween(g, [sx * 8.5, 45, zz], [sx * 8.5, 51, zz + 5.2], .42, cranePaint, .42);
          beamBetween(g, [sx * 8.5, 51, zz + 5.2], [sx * 8.5, 45, zz + 8.6], .42, cranePaint, .42);
        }
      }
      for (let i = 0; i < 8; i++) beamBetween(g, [-8.5, 45, -28 + i * 13], [8.5, 45, -28 + i * 13], .55, cranePaint, .55);
      B.plate(g, 18, 3.0, 12, cranePaint, 0, 46, -2, 0, 0, 0, .16);
      B.plate(g, 6, 4, 6, craneDark, 0, 42, 10, 0, 0, 0, .15);
      B.plate(g, 5.2, 2.0, .25, M.lamp, 0, 42.7, 13.1, 0, 0, 0, .04);
      B.plate(g, 7, .7, 3.0, craneDark, 0, 43.5, 48, 0, 0, 0, .1);
      for (const sx of [-1, 1]) B.plate(g, .18, 18, .18, steelDark, sx * 2.8, 34, 48, 0, 0, 0, .02);
      if (withContainer) {
        const hanging = new THREE.Group(); hanging.position.set(0, 25, 48); g.add(hanging);
        B.plate(hanging, 12.2, 2.6, 2.55, new THREE.MeshStandardMaterial({ color: 0x85503a, map: corrugated, roughness: .6, metalness: .4 }), 0, 0, 0, 0, 0, 0, .06);
        hanging.userData.noMerge = true;
        hanging.traverse(function (o) { o.userData.noMerge = true; });
        dynamic.cranes.push({ group: hanging, phase: random() * 6.28 });
      }
      for (const sx of [-1, 1]) {
        B.plate(g, 3.8, .45, .8, lampWhite, sx * 7, 50.8, 58, -.2, 0, 0, .05);
        B.plate(g, 3.8, .45, .8, lampWhite, sx * 7, 50.8, -22, .2, 0, 0, .05);
      }
      const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: B.canvasTexture(64, 64, function (ctx, w, h) {
        const gg = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(.2, 'rgba(255,80,50,.9)'); gg.addColorStop(1, 'rgba(255,30,10,0)'); ctx.fillStyle = gg; ctx.fillRect(0, 0, w, h);
      }), color: 0xff4b32, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      beacon.position.set(0, 53, -25); beacon.scale.set(3, 3, 1); g.add(beacon); dynamic.beacons.push({ sprite: beacon, phase: random() * 6.28 });
      colliders.push({ min: new THREE.Vector3(x - 16, 4, z - 38), max: new THREE.Vector3(x + 16, 58, z + 82) });
    }
    makeCrane(-155, -178, false);
    makeCrane(25, -190, true);
    makeCrane(205, -178, false);

    /* High mast lights with warm pools and visible rain shafts. */
    const polePositions = [[-285, -105], [-95, -105], [105, -105], [295, -105], [-245, -285], [-35, -300], [175, -300], [330, -390]];
    polePositions.forEach(function (p, i) {
      B.disc(portStatic, .28, 35, steelDark, p[0], 21.5, p[1], 0, 0, 0, 8);
      B.plate(portStatic, 7.5, .45, .65, steelDark, p[0], 38.8, p[1], 0, 0, 0, .06);
      for (let j = 0; j < 4; j++) B.plate(portStatic, 1.25, .35, .8, i % 3 ? lampWarm : lampWhite, p[0] - 2.7 + j * 1.8, 38.45, p[1] + .2, .3, 0, 0, .04);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: B.canvasTexture(64, 64, function (ctx, w, h) {
        const gg = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(.18, 'rgba(255,220,160,.8)'); gg.addColorStop(1, 'rgba(255,180,90,0)'); ctx.fillStyle = gg; ctx.fillRect(0, 0, w, h);
      }), color: i % 3 ? 0xffb35f : 0xd9f3ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .72 }));
      sp.position.set(p[0], 38.2, p[1]); sp.scale.set(8, 8, 1); scene.add(sp);
      if (i < 5) {
        const pl = new THREE.PointLight(i % 3 ? 0xffb267 : 0xd9f3ff, 2.25, 92, 2);
        pl.position.set(p[0], 36, p[1]); scene.add(pl);
      }
    });

    /* Broad flood pools lift the container faces without flattening the mech's silhouette. */
    [[-215, 31, -92], [5, 34, -88], [225, 31, -96]].forEach(function (p) {
      const pl = new THREE.PointLight(0xffc58b, 3.8, 185, 2);
      pl.position.set(p[0], p[1], p[2]); scene.add(pl);
    });

    /* Straddle carriers give the container yard a human scale. */
    function makeCarrier(x, z, rot) {
      const g = new THREE.Group(); g.position.set(x, 4.3, z); g.rotation.y = rot; portStatic.add(g);
      B.plate(g, 4.0, 1.2, 9.0, cranePaint, 0, 1.3, 0, 0, 0, 0, .15);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        B.disc(g, 1.0, .7, M.rubber, sx * 2.0, .7, sz * 3.2, Math.PI / 2, 0, 0, 14);
        beamBetween(g, [sx * 1.7, 1.5, sz * 3.3], [sx * 1.7, 6.7, sz * 3.3], .35, craneDark, .35);
      }
      B.plate(g, 3.6, .5, 8.2, craneDark, 0, 6.8, 0, 0, 0, 0, .08);
      B.plate(g, 2.8, 2.0, 3.0, cranePaint, 0, 5.7, 1.8, 0, 0, 0, .12);
      B.plate(g, 2.4, 1.0, .2, M.lamp, 0, 5.9, 3.35, 0, 0, 0, .03);
    }
    makeCarrier(-230, -145, .05); makeCarrier(-62, -238, -.08); makeCarrier(145, -128, .1); makeCarrier(275, -345, -.04);

    /* ——— Half-loaded 300 m freighter ——— */
    const ship = new THREE.Group(); ship.position.set(-255, 0, -198); scene.add(ship);
    const shipStatic = new THREE.Group(); ship.add(shipStatic);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x172b39, roughness: .4, metalness: .62 });
    const hullRed = new THREE.MeshStandardMaterial({ color: 0x6f2925, roughness: .58, metalness: .35 });
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-18, -148); hullShape.lineTo(18, -148); hullShape.lineTo(18, 132); hullShape.lineTo(10, 150); hullShape.lineTo(-10, 150); hullShape.lineTo(-18, 132); hullShape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 10, bevelEnabled: true, bevelSegments: 1, bevelSize: .6, bevelThickness: .6, steps: 1 });
    hullGeo.rotateX(Math.PI / 2);
    B.mesh(shipStatic, hullGeo, hullRed, 0, 8.5, 0);
    B.plate(shipStatic, 35, 5.0, 270, hullMat, 0, 11.2, -8, 0, 0, 0, .35);
    B.plate(shipStatic, 33, .8, 275, steelDark, 0, 14.0, -8, 0, 0, 0, .15);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 12; col++) {
      if (random() < .2) continue;
      const levels = 1 + Math.floor(random() * 3);
      for (let l = 0; l < levels; l++) B.plate(shipStatic, 9.0, 2.35, 2.35, new THREE.MeshStandardMaterial({ color: palette[Math.floor(random() * palette.length)], map: corrugated, roughness: .62, metalness: .35 }), -10.5 + row * 10.5, 15.6 + l * 2.4, 82 - col * 14.5, 0, 0, 0, .05);
    }
    B.plate(shipStatic, 30, 15, 18, M.white, 0, 21.0, -132, 0, 0, 0, .3);
    B.plate(shipStatic, 34, 3, 22, hullMat, 0, 29.0, -132, 0, 0, 0, .25);
    B.plate(shipStatic, 27, 2.2, .3, M.lamp, 0, 26.3, -122.8, 0, 0, 0, .04);
    B.disc(shipStatic, .35, 8, steelDark, 0, 33, -132, 0, 0, 0, 8);
    B.plate(shipStatic, 8, .4, .5, steelDark, 0, 36.5, -132, 0, 0, 0, .05);
    const shipOptimized = B.optimizeStatic(shipStatic); ship.add(shipOptimized);
    colliders.push({ min: new THREE.Vector3(-276, 0, -355), max: new THREE.Vector3(-234, 38, -42) });

    /* ——— Distant city and horizon lights ——— */
    const cityMat = new THREE.MeshStandardMaterial({ color: 0x0b1721, roughness: .9, metalness: .1 });
    const cityGeo = new THREE.BoxGeometry(1, 1, 1);
    const city = new THREE.InstancedMesh(cityGeo, cityMat, 150);
    const windowPos = [], windowCol = [];
    for (let i = 0; i < 150; i++) {
      const x = (random() - .5) * 1300, z = -650 - random() * 220, h = 15 + random() * 90;
      dummy.position.set(x, h * .5 - 3, z); dummy.scale.set(10 + random() * 22, h, 10 + random() * 20); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); city.setMatrixAt(i, dummy.matrix);
      for (let j = 0; j < 5; j++) if (random() > .35) {
        windowPos.push(x + (random() - .5) * 10, 5 + random() * (h - 8), z + 11);
        const c = new THREE.Color(random() > .3 ? 0xffb56d : 0x9dc9dc); windowCol.push(c.r, c.g, c.b);
      }
    }
    city.userData.noMerge = true; scene.add(city);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(windowPos, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(windowCol, 3));
    const windows = new THREE.Points(wg, new THREE.PointsMaterial({ size: 1.4, vertexColors: true, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(windows);

    /* ——— Volumetric light cone material ——— */
    function beamMaterial(color, opacity) {
      return new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uTime: { value: 0 } },
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv;}',
        fragmentShader: [
          'uniform vec3 uColor; uniform float uOpacity; uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;',
          'void main(){float edge=pow(abs(dot(normalize(vN),normalize(vV))),.55); float fade=pow(1.-vUv.y,.7);',
          'float grain=.82+.18*sin(vUv.y*90.-uTime*7.+vUv.x*31.); gl_FragColor=vec4(uColor,uOpacity*fade*edge*grain);}'
        ].join('\n')
      });
    }

    /* Head and shoulder searchlights rake upward through the rain. */
    const mechBeams = [];
    mech.beamAnchors.forEach(function (a) {
      const mat = beamMaterial(0xcceeff, .105);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(.18, a.width, 1, 20, 1, true), mat);
      const target = a.p.clone().addScaledVector(a.dir, a.length);
      cone.position.copy(a.p).add(target).multiplyScalar(.5);
      cone.scale.y = a.length;
      cone.quaternion.setFromUnitVectors(B.UP, a.p.clone().sub(target).normalize());
      cone.frustumCulled = false; scene.add(cone); mechBeams.push({ mesh: cone, mat: mat, anchor: a });
    });

    /* ——— Helicopters ——— */
    function makeHelicopter(pos, phase, scale) {
      const g = new THREE.Group(); g.position.copy(pos); g.scale.setScalar(scale); scene.add(g);
      const bodyMat = new THREE.MeshStandardMaterial({ color: 0x17242c, roughness: .38, metalness: .72 });
      const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x183a49, emissive: 0x0b2633, emissiveIntensity: .5, roughness: .12, metalness: .5, clearcoat: 1 });
      const body = B.mesh(g, new THREE.SphereGeometry(2.5, 16, 10), bodyMat, 0, 0, 0); body.scale.set(1, .82, 1.85);
      const cockpit = B.mesh(g, new THREE.SphereGeometry(2.15, 14, 8), glassMat, 0, .25, 3.0); cockpit.scale.set(.92, .7, 1.0);
      B.cylinderBetween(g, [0, .3, -3.5], [0, .8, -10.5], .55, bodyMat, 10, .25);
      B.plate(g, .35, 3.2, 2.0, bodyMat, 0, 1.6, -9.7, -.25, 0, 0, .08);
      B.plate(g, 5.5, .35, 1.2, bodyMat, 0, -.9, .2, 0, 0, 0, .08);
      for (const sx of [-1, 1]) {
        B.disc(g, .42, .45, M.rubber, sx * 2.3, -1.25, .5, Math.PI / 2, 0, 0, 10);
        B.plate(g, .25, .25, .3, sx > 0 ? M.green : M.redLamp, sx * 2.45, .2, 1.4, 0, 0, 0, .03);
      }
      const rotor = new THREE.Group(); rotor.position.set(0, 2.25, -.2); g.add(rotor);
      for (let i = 0; i < 4; i++) {
        const blade = B.plate(rotor, .55, 9.0, .12, steelDark, 0, 0, 0, 0, 0, i * Math.PI / 2, .025);
        blade.position.set(Math.sin(i * Math.PI / 2) * 4.2, 0, Math.cos(i * Math.PI / 2) * 4.2);
      }
      B.disc(rotor, .55, .45, M.silver, 0, 0, 0, 0, 0, 0, 12);
      const tailRotor = new THREE.Group(); tailRotor.position.set(.35, 1.0, -10.0); g.add(tailRotor);
      for (let i = 0; i < 2; i++) B.plate(tailRotor, .16, 3.2, .12, M.silver, 0, 0, 0, 0, 0, i * Math.PI / 2, .02);
      const source = new THREE.Object3D(); source.position.set(0, -1.4, 2.0); g.add(source);
      const target = new THREE.Object3D(); target.position.set((random() - .5) * 18, 42 + random() * 18, (random() - .5) * 10); scene.add(target);
      const spot = new THREE.SpotLight(0xc7ecff, 4.2, 240, .2, .65, 1.2); spot.target = target; g.add(spot);
      const beamMat = beamMaterial(0xbfe9ff, .115);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(.25, 9.5, 1, 20, 1, true), beamMat); beam.frustumCulled = false; scene.add(beam);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: B.canvasTexture(64, 64, function (ctx, w, h) {
        const gg = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(.2, 'rgba(190,235,255,.8)'); gg.addColorStop(1, 'rgba(120,210,255,0)'); ctx.fillStyle = gg; ctx.fillRect(0, 0, w, h);
      }), color: 0xc9efff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.set(5, 5, 1); source.add(glow);
      dynamic.helicopters.push({ group: g, base: pos.clone(), phase: phase, rotor: rotor, tailRotor: tailRotor, source: source, target: target, spot: spot, beam: beam, beamMat: beamMat });
    }
    makeHelicopter(new THREE.Vector3(-61, 83, 42), .4, 1.0);
    makeHelicopter(new THREE.Vector3(53, 97, -4), 2.2, .9);
    makeHelicopter(new THREE.Vector3(-18, 113, -76), 4.1, .82);

    /* ——— Foam, spray, drips and expanding surge rings ——— */
    const softTex = B.canvasTexture(128, 128, function (ctx, w, h) {
      for (let i = 0; i < 18; i++) {
        const x = 30 + random() * 68, y = 30 + random() * 68, r = 14 + random() * 30;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    });
    for (let i = 0; i < 44; i++) {
      const leg = i % 2 ? 1 : -1;
      const mat = new THREE.SpriteMaterial({ map: softTex, color: 0xb8d9e1, transparent: true, opacity: .1, depthWrite: false, blending: THREE.AdditiveBlending });
      const sp = new THREE.Sprite(mat);
      const base = new THREE.Vector3(leg * (7 + random() * 6), .8 + random() * 3.5, -3 + random() * 11);
      sp.position.copy(base); const size = 5 + random() * 11; sp.scale.set(size, size * .6, 1); scene.add(sp);
      dynamic.mist.push({ sprite: sp, base: base, phase: random() * 6.28, size: size, speed: .18 + random() * .25 });
    }
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xc9e2e5, transparent: true, opacity: .0, side: THREE.DoubleSide, depthWrite: false });
      const ringMesh = new THREE.Mesh(new THREE.RingGeometry(.88, 1, 48), mat);
      ringMesh.rotation.x = -Math.PI / 2; ringMesh.position.set(i % 2 ? 9.25 : -9.25, .35, 1); scene.add(ringMesh);
      dynamic.foamRings.push({ mesh: ringMesh, phase: i / 10 });
    }
    for (let i = 0; i < 12; i++) {
      const leg = i % 2 ? 1 : -1;
      const mat = new THREE.MeshBasicMaterial({ map: softTex, color: 0xd7e8e8, transparent: true, opacity: .18, depthWrite: false, side: THREE.DoubleSide });
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(leg * (7.1 + random() * 4.8), .28 + i * .006, -2 + random() * 10);
      patch.scale.set(5 + random() * 7, 3 + random() * 5, 1);
      scene.add(patch);
      dynamic.foamPatches.push({ mesh: patch, phase: random() * 6.28, baseScale: patch.scale.clone() });
    }

    const sprayCount = 720, sprayPos = new Float32Array(sprayCount * 3), sprayData = [];
    for (let i = 0; i < sprayCount; i++) {
      const leg = i % 2 ? 1 : -1;
      sprayData.push({ x: leg * (6.5 + random() * 6), z: -2 + random() * 10, phase: random(), speed: .32 + random() * .48, dx: (random() - .5) * 8, dz: (random() - .5) * 7, h: 2 + random() * 8 });
    }
    const sprayGeo = new THREE.BufferGeometry(); sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
    const spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ color: 0xd6edf0, size: .42, map: softTex, transparent: true, opacity: .66, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    spray.frustumCulled = false; scene.add(spray);

    const dripAnchors = mech.dripAnchors;
    const dripCount = dripAnchors.length * 3;
    const dripPos = new Float32Array(dripCount * 3), dripData = [];
    for (let i = 0; i < dripCount; i++) dripData.push({ a: dripAnchors[Math.floor(i / 3)], phase: random(), speed: .18 + random() * .24 });
    const dripGeo = new THREE.BufferGeometry(); dripGeo.setAttribute('position', new THREE.BufferAttribute(dripPos, 3));
    const drips = new THREE.Points(dripGeo, new THREE.PointsMaterial({ color: 0xd9f3f7, size: .26, map: softTex, transparent: true, opacity: .8, depthWrite: false, blending: THREE.AdditiveBlending }));
    drips.frustumCulled = false; scene.add(drips);

    const armorCount = 180, armorPos = new Float32Array(armorCount * 3), armorData = [];
    for (let i = 0; i < armorCount; i++) {
      const s = random() > .5 ? 1 : -1, zone = i % 3;
      let a;
      if (zone === 0) a = new THREE.Vector3(s * (10.5 + random() * 6.5), 66.6, -2 + random() * 5);
      else if (zone === 1) a = new THREE.Vector3(s * (2.5 + random() * 6.5), 63.6, 2 + random() * 2);
      else a = new THREE.Vector3((random() - .5) * 3.8, 69.5, -1 + random() * 3);
      armorData.push({ a: a, phase: random(), speed: .8 + random() * 1.2, dx: (random() - .5) * 1.2, dz: (random() - .5) * 1.2, h: .25 + random() * .75 });
    }
    const armorGeo = new THREE.BufferGeometry(); armorGeo.setAttribute('position', new THREE.BufferAttribute(armorPos, 3));
    const armorSplashes = new THREE.Points(armorGeo, new THREE.PointsMaterial({ color: 0xdaf2f6, size: .14, map: softTex, transparent: true, opacity: .62, depthWrite: false, blending: THREE.AdditiveBlending }));
    armorSplashes.frustumCulled = false; scene.add(armorSplashes);

    /* Optimize the immutable port after dynamic pieces have been marked. */
    const portOptimized = B.optimizeStatic(portStatic); scene.add(portOptimized);

    function update(t, camera, state) {
      const flash = state.flash || 0, wave = state.wave || 0, wind = state.wind || 0;
      skyUniforms.uTime.value = t; skyUniforms.uFlash.value = flash;
      boltMat.opacity = Math.min(1, flash * 1.35);
      oceanUniforms.uTime.value = t; oceanUniforms.uStorm.value = wind; oceanUniforms.uBigWave.value = wave; oceanUniforms.uFlash.value = flash;
      flashLight.intensity = flash * 7.5; hemi.intensity = .84 + flash * 1.1;
      rainFar.uniforms.uTime.value = rainNear.uniforms.uTime.value = t;
      rainFar.uniforms.uWind.value = rainNear.uniforms.uWind.value = .22 + wind * 1.45;
      rainFar.uniforms.uOpacity.value = .17 + wind * .15;
      rainNear.uniforms.uOpacity.value = .27 + wind * .18;
      rainNear.uniforms.uCenter.value.copy(camera.position);

      mech.furnaceUniforms.uTime.value = t;
      mech.streakUniforms.uTime.value = t;
      mech.furnaceUniforms.uPulse.value = 1 + Math.sin(t * 2.1) * .055 + Math.sin(t * 5.7) * .018;
      mech.rotor.rotation.z = -t * .62;
      mech.reactorLight.intensity = 3.2 + Math.sin(t * 2.1) * .35;
      mech.signals.forEach(function (s) {
        if (s.kind === 'beacon') s.sprite.material.opacity = .2 + .8 * Math.pow(Math.max(0, Math.sin(t * 2.4 + s.phase)), 8);
        else if (s.kind === 'reactor') s.sprite.material.opacity = .48 + Math.sin(t * 2.1) * .07;
        else s.sprite.material.opacity = .52 + Math.sin(t * 1.3 + s.phase) * .08;
      });
      mechBeams.forEach(function (b, i) { b.mat.uniforms.uTime.value = t + i; });

      dynamic.helicopters.forEach(function (h, i) {
        h.group.position.y = h.base.y + Math.sin(t * .72 + h.phase) * .65;
        h.group.position.x = h.base.x + Math.sin(t * .21 + h.phase) * 1.5;
        h.group.rotation.z = Math.sin(t * .53 + h.phase) * .018;
        h.group.rotation.x = Math.sin(t * .39 + h.phase) * .012;
        h.rotor.rotation.y = t * (20 + i * 1.7);
        h.tailRotor.rotation.x = t * 31;
        h.target.position.set(Math.sin(t * .24 + h.phase) * 15, 43 + Math.sin(t * .31 + h.phase) * 15, Math.cos(t * .19 + h.phase) * 8);
        h.group.updateMatrixWorld(true);
        const src = new THREE.Vector3(); h.source.getWorldPosition(src);
        const dst = h.target.position;
        const dir = src.clone().sub(dst), len = dir.length();
        h.beam.position.copy(src).add(dst).multiplyScalar(.5);
        h.beam.scale.y = len;
        h.beam.quaternion.setFromUnitVectors(B.UP, dir.normalize());
        h.beamMat.uniforms.uTime.value = t;
      });
      dynamic.beacons.forEach(function (b) { b.sprite.material.opacity = .12 + .88 * Math.pow(Math.max(0, Math.sin(t * 2.5 + b.phase)), 10); });
      dynamic.cranes.forEach(function (c) { c.group.rotation.z = Math.sin(t * .45 + c.phase) * .008; });
      ship.position.y = Math.sin(t * .57) * .26;
      ship.rotation.z = Math.sin(t * .43) * .004;
      ship.rotation.x = Math.sin(t * .37 + 1.2) * .003;

      dynamic.mist.forEach(function (m) {
        const k = (t * m.speed + m.phase) % 1;
        m.sprite.position.set(m.base.x + Math.sin(t * .4 + m.phase) * 2.4 + k * wind * 4, m.base.y + k * 4.5, m.base.z + k * 2.8);
        const sc = m.size * (.65 + k * .85);
        m.sprite.scale.set(sc, sc * (.42 + k * .2), 1);
        m.sprite.material.opacity = (.04 + .1 * Math.sin(k * Math.PI)) * (1 + wave * .9);
      });
      dynamic.foamRings.forEach(function (r) {
        const k = (t * .24 + r.phase) % 1, sc = 2 + k * 15;
        r.mesh.scale.set(sc, sc, 1); r.mesh.material.opacity = (1 - k) * (.1 + wave * .18);
      });
      dynamic.foamPatches.forEach(function (f) {
        const k = .82 + .18 * Math.sin(t * .8 + f.phase);
        f.mesh.scale.set(f.baseScale.x * k * (1 + wave * .35), f.baseScale.y * k * (1 + wave * .35), 1);
        f.mesh.material.opacity = (.11 + .08 * Math.sin(t * .7 + f.phase) * .5) * (1 + wave * 1.2);
      });
      for (let i = 0; i < sprayCount; i++) {
        const d = sprayData[i], k = (t * d.speed + d.phase) % 1;
        sprayPos[i * 3] = d.x + d.dx * k + wind * k * 3;
        sprayPos[i * 3 + 1] = .3 + Math.sin(k * Math.PI) * d.h * (1 + wave * .7);
        sprayPos[i * 3 + 2] = d.z + d.dz * k;
      }
      sprayGeo.attributes.position.needsUpdate = true;
      spray.material.opacity = .48 + wave * .28;
      for (let i = 0; i < dripCount; i++) {
        const d = dripData[i], k = (t * d.speed + d.phase) % 1;
        dripPos[i * 3] = d.a.x + Math.sin(t * .7 + i) * .08 + wind * k * .6;
        dripPos[i * 3 + 1] = Math.max(.15, d.a.y - k * Math.min(22, d.a.y));
        dripPos[i * 3 + 2] = d.a.z + k * .25;
      }
      dripGeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < armorCount; i++) {
        const d = armorData[i], k = (t * d.speed + d.phase) % 1;
        armorPos[i * 3] = d.a.x + d.dx * k;
        armorPos[i * 3 + 1] = d.a.y + Math.sin(k * Math.PI) * d.h;
        armorPos[i * 3 + 2] = d.a.z + d.dz * k;
      }
      armorGeo.attributes.position.needsUpdate = true;
    }

    return {
      update: update, colliders: colliders, ocean: ocean, sky: sky,
      helicopters: dynamic.helicopters, ship: ship,
      flashlight: flashLight, rainFar: rainFar, rainNear: rainNear
    };
  }

  window.BD.buildEnvironment = buildEnvironment;
})();
