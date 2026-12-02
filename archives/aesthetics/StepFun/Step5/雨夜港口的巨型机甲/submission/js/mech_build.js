/* The 70 m Breaker Delta, assembled from beveled plates, curved shells and exposed mechanics. */
(function () {
  'use strict';
  const B = window.BD;

  function glowTexture() {
    return B.canvasTexture(128, 128, function (ctx, w, h) {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(.12, 'rgba(255,255,255,.85)');
      g.addColorStop(.35, 'rgba(255,255,255,.2)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
  }

  function buildBreakerDelta(M) {
    const root = new THREE.Group();
    root.name = 'Breaker Delta';
    const S = new THREE.Group();
    const D = new THREE.Group();
    const decals = new THREE.Group();
    const signalSprites = [];
    const beamAnchors = [];
    const dripAnchors = [];
    const random = B.rng(707);

    const numberTex = B.decalTexture(512, 300, function (ctx, w, h) {
      ctx.fillStyle = '#d6dedb'; ctx.font = '700 190px Bahnschrift, Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('07', w * .5, h * .43);
      ctx.strokeStyle = '#d6dedb'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(w * .5, h * .76, 29, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w * .5, h * .69); ctx.lineTo(w * .5, h * .86);
      ctx.moveTo(w * .39, h * .76); ctx.lineTo(w * .61, h * .76); ctx.stroke();
      ctx.beginPath(); ctx.arc(w * .5, h * .75, 42, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 220; i++) ctx.fillRect(random() * w, random() * h, 1 + random() * 6, .6 + random() * 2.4);
    });
    const nameTex = B.textTexture('BREAKER DELTA', '#d5dedb', 61);
    const warningTex = B.decalTexture(512, 128, function (ctx, w, h) {
      ctx.fillStyle = '#c8d2cf'; ctx.font = '600 34px Bahnschrift, Arial, sans-serif'; ctx.textBaseline = 'middle';
      ctx.fillText('CAUTION  //  REACTOR VENT', 18, 38);
      ctx.fillStyle = '#b78a4b'; ctx.fillRect(18, 69, 360, 5);
      ctx.fillStyle = '#c8d2cf'; ctx.font = '500 22px monospace'; ctx.fillText('BD-07   Mk.IV   70.0 M', 18, 101);
    });
    const maskTex = B.canvasTexture(512, 256, function (ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#fff2a8'); g.addColorStop(.42, '#ffc44e'); g.addColorStop(1, '#d97816');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(73,42,12,.48)'; ctx.lineWidth = 2;
      const r = 15, hw = Math.sqrt(3) * r;
      for (let col = -1; col < w / hw + 1; col++) {
        for (let row = -1; row < h / (r * 1.5) + 1; row++) {
          const cx = col * hw + (row % 2 ? hw * .5 : 0), cy = row * r * 1.5;
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = Math.PI / 3 * i + Math.PI / 6;
            const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.stroke();
        }
      }
      const shine = ctx.createLinearGradient(0, 0, w, h);
      shine.addColorStop(0, 'rgba(255,255,255,.38)'); shine.addColorStop(.35, 'rgba(255,255,255,0)'); shine.addColorStop(1, 'rgba(94,38,0,.2)');
      ctx.fillStyle = shine; ctx.fillRect(0, 0, w, h);
    });
    M.visor = M.visor.clone();
    M.visor.map = maskTex; M.visor.emissiveMap = maskTex; M.visor.emissiveIntensity = 2.15;

    function signal(x, y, z, color, size, kind) {
      const mat = new THREE.SpriteMaterial({ map: glowTexture(), color: color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .8 });
      const sp = new THREE.Sprite(mat); sp.position.set(x, y, z); sp.scale.set(size, size, 1); D.add(sp);
      signalSprites.push({ sprite: sp, kind: kind || 'signal', phase: random() * 6.28 });
      return sp;
    }

    function panelLine(x, y, z, w, h, rot) {
      return B.plate(S, w, h, .09, M.black, x, y, z, 0, 0, rot || 0, .015);
    }

    /* Feet, stabilizers and ankle assemblies. */
    for (const s of [-1, 1]) {
      const legPartsStart = S.children.length;
      const x = s * 9.25;
      B.plate(S, 7.1, 2.3, 11.8, M.navyDark, x, 2.15, 1.7, 0, 0, 0, .28);
      B.plate(S, 7.7, 1.55, 4.1, M.navy, x, 1.9, 7.35, -.08, 0, 0, .22);
      B.plate(S, 5.4, 2.7, 3.5, M.darkSteel, x, 2.45, -4.35, .05, 0, 0, .2);
      B.plate(S, 6.5, 1.15, 7.4, M.navyLight, x, 3.65, 1.15, -.19, 0, 0, .18);
      B.plate(S, 5.9, .55, 2.2, M.steel, x, 3.25, 6.3, -.22, 0, 0, .1);
      for (const ps of [-1, 1]) {
        B.plate(S, 1.15, 1.05, 11.4, M.darkSteel, x + ps * 4.05, 1.05, 1.45, 0, 0, 0, .13);
        B.plate(S, .8, .55, 3.1, M.silver, x + ps * 4.05, 1.55, 6.0, 0, 0, 0, .08);
      }
      for (let i = 0; i < 5; i++) B.plate(S, 5.4, .11, .16, M.black, x, 3.95 - i * .05, -1.7 + i * 1.55, -.18, 0, 0, .015);
      B.rivets(S, [[x - 2.8, 2.9, 7.5], [x + 2.8, 2.9, 7.5], [x - 2.7, 3.4, -4.7], [x + 2.7, 3.4, -4.7]], M.silver, .13);

      B.disc(S, 2.45, 6.4, M.darkSteel, x, 5.8, -.3, 0, 0, Math.PI / 2, 24);
      B.disc(S, 2.05, .75, M.brass, x + s * 3.45, 5.8, -.3, 0, 0, Math.PI / 2, 24);
      B.ring(S, 1.55, .15, M.silver, x + s * 3.87, 5.8, -.3, 0, Math.PI / 2, 0);
      B.disc(S, .72, .9, M.darkSteel, x + s * 3.95, 5.8, -.3, 0, 0, Math.PI / 2, 16);
      B.disc(S, 1.05, 4.4, M.steel, x, 4.65, -3.25, 0, 0, Math.PI / 2, 18);
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        B.plate(S, .16, .65, .22, M.brass, x + s * 3.9, 5.8 + Math.sin(a) * 1.18, -.3 + Math.cos(a) * 1.18, a, 0, 0, .02);
      }
      B.plate(S, 5.8, 2.1, 3.0, M.navy, x, 7.3, 1.6, -.22, 0, 0, .18);

      /* Lower leg: broad upper shin, long bowed tibia, rear wedge and exposed hydraulics. */
      const lx = s * 9.35;
      B.mesh(S, B.shellPlate(6.7, 15.4, 4.8, 1.0, 1.08, .7), M.navy, lx, 15.2, .45);
      B.mesh(S, B.shellPlate(7.7, 6.6, 5.8, 1.15, 1.0, .88), M.navyLight, lx, 21.0, .1);
      B.plate(S, 5.8, 1.0, 5.0, M.navyDark, lx, 12.1, .15, 0, 0, 0, .12);
      B.plate(S, 4.8, 6.5, 1.1, M.navyLight, lx, 15.1, 3.45, -.06, 0, 0, .16);
      panelLine(lx, 15.2, 4.06, 3.5, .12, 0);
      panelLine(lx, 17.9, 4.03, 2.6, .1, 0);
      B.plate(S, 1.1, 8.8, 1.0, M.steel, lx + s * 3.05, 15.0, 1.45, 0, 0, s * .035, .1);
      const wedge = B.extrude([[-2.8, 2.8], [2.9, 1.6], [2.0, -5.6], [-.7, -8.4], [-2.6, -5.4]], 2.4, .18);
      B.mesh(S, wedge, M.navyDark, lx + s * .3, 18.1, -3.45, 0, Math.PI / 2, 0);
      B.plate(S, 2.5, 8.1, .65, M.black, lx, 15.3, -4.15, 0, 0, 0, .1);
      for (let i = 0; i < 9; i++) B.plate(S, 2.15, .32, .28, M.brass, lx, 11.9 + i * .82, -4.56, .18, 0, 0, .035);
      for (const hx of [-1, 1]) {
        B.cylinderBetween(S, [lx + hx * 2.15, 8.0, -2.8], [lx + hx * 2.45, 21.5, -2.55], .36, M.silver, 10);
        B.cylinderBetween(S, [lx + hx * 2.15, 8.0, -2.8], [lx + hx * 2.25, 13.4, -2.7], .62, M.darkSteel, 10);
      }
      B.tube(S, [[lx - 2.5, 22, -2], [lx - 3.2, 17, -2.8], [lx - 2.7, 10, -3.1]], .18, M.rubber, 14);
      B.rivets(S, [[lx - 2.6, 21.8, 3.5], [lx + 2.6, 21.8, 3.5], [lx - 2.2, 9.1, 3.1], [lx + 2.2, 9.1, 3.1]], M.silver, .12);
      for (let i = legPartsStart; i < S.children.length; i++) S.children[i].position.z += 1.15;

      /* Knee cavity, axis covers and green ring light. */
      B.disc(S, 3.0, 7.3, M.darkSteel, s * 9.45, 25.2, .0, 0, 0, Math.PI / 2, 24);
      B.disc(S, 2.45, .9, M.steel, s * 13.15, 25.2, 0, 0, 0, Math.PI / 2, 24);
      B.ring(S, 1.78, .12, M.green, s * 13.66, 25.2, 0, 0, Math.PI / 2, 0, 4.9);
      B.disc(S, .65, 1.0, M.brass, s * 13.72, 25.2, 0, 0, 0, Math.PI / 2, 16);
      B.plate(S, 6.2, 4.5, 3.2, M.navy, s * 9.45, 25.0, 3.35, -.08, 0, 0, .24);
      B.plate(S, 4.5, .8, 2.7, M.navyLight, s * 9.45, 27.0, 3.55, -.12, 0, 0, .12);
      B.disc(S, 1.55, 1.3, M.brass, s * 9.45, 23.0, -3.8, Math.PI / 2, 0, 0, 20);
      B.ring(S, 1.12, .12, M.darkSteel, s * 9.45, 23.0, -4.5, 0, 0, 0);
      signal(s * 13.8, 25.2, .1, 0x63ffc1, 1.6, 'green');

      /* Thigh armor, scale marks, hip axis and rear pistons. */
      B.mesh(S, B.shellPlate(7.55, 16.3, 5.9, 1.12, 1.04, .78), M.navy, s * 8.55, 35.0, .15);
      B.plate(S, 2.15, 11.7, .65, M.black, s * 8.55, 35.0, 4.18, 0, 0, 0, .08);
      B.plate(S, 1.35, 10.5, .8, M.navyLight, s * 8.55, 35.0, 4.56, 0, 0, 0, .1);
      for (let i = 0; i < 10; i++) B.plate(S, i % 5 === 0 ? .8 : .48, .1, .08, M.white, s * 8.55 + .52, 39.4 - i * .9, 5.02, 0, 0, 0, .01);
      const tri = B.extrude([[-.65, .45], [.65, .45], [0, -.65]], .12, .02);
      B.mesh(S, tri, M.white, s * 8.55, 30.2, 5.03);
      B.plate(S, 1.0, 8.8, 4.2, M.navyDark, s * 12.25, 35.2, -.2, 0, 0, s * .04, .13);
      B.plate(S, 5.7, 2.0, 4.7, M.navyLight, s * 8.55, 42.5, -.2, 0, 0, 0, .16);
      B.cylinderBetween(S, [s * 8.2, 43.0, -3.0], [s * 9.0, 28.0, -3.3], .42, M.silver, 10);
      B.cylinderBetween(S, [s * 8.2, 43.0, -3.0], [s * 8.5, 36.0, -3.1], .72, M.darkSteel, 10);
      B.tube(S, [[s * 6.0, 43, -2.4], [s * 5.4, 37, -3.5], [s * 6.6, 29, -3.0]], .21, M.rubber, 16);
      B.rivets(S, [[s * 8.55 - 2.7, 41.7, 3.8], [s * 8.55 + 2.7, 41.7, 3.8], [s * 8.55 - 2.4, 28.3, 3.6], [s * 8.55 + 2.4, 28.3, 3.6]], M.silver, .12);
      B.plate(S, .75, .38, .25, M.lamp, s * 8.55, 40.1, 5.08, 0, 0, 0, .04);

      B.disc(S, 2.8, 5.1, M.darkSteel, s * 7.4, 44.0, -.2, 0, 0, Math.PI / 2, 24);
      B.disc(S, 2.2, .75, M.brass, s * 10.05, 44.0, -.2, 0, 0, Math.PI / 2, 24);
      B.ring(S, 1.6, .12, M.silver, s * 10.47, 44.0, -.2, 0, Math.PI / 2, 0);
    }

    /* Pelvis, waist and layered abdominal plates. */
    B.plate(S, 12.5, 7.0, 7.8, M.darkSteel, 0, 44.2, -.3, 0, 0, 0, .4);
    B.disc(S, 4.8, 4.3, M.black, 0, 49.7, -.2, 0, 0, 0, 16);
    for (let i = 0; i < 3; i++) B.plate(S, 10.8 - i * .25, 2.25, 6.6 - i * .35, i % 2 ? M.navyDark : M.navy, 0, 51.4 - i * 2.25, .15 + i * .12, 0, 0, 0, .18);
    B.plate(S, 3.0, 7.6, 3.1, M.navyLight, 0, 52.3, 3.9, 0, 0, 0, .18);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) B.plate(S, 4.3, 2.15, 3.0, i % 2 ? M.navy : M.navyLight, s * 3.25, 54.1 - i * 2.15, 3.55 + i * .1, .05, s * .08, s * .08, .14);
      B.cylinderBetween(S, [s * 5.0, 47.0, -1.7], [s * 6.2, 54.2, -1.4], .48, M.silver, 10);
      B.cylinderBetween(S, [s * 5.0, 47.0, -1.7], [s * 5.5, 50.3, -1.6], .75, M.darkSteel, 10);
      B.tube(S, [[s * 4.5, 48, -3.1], [s * 5.8, 51, -3.5], [s * 4.7, 55, -3.0]], .22, M.rubber, 15);
      const hipPoints = [[.7, 2.9], [7.9, 4.2], [10.0, 1.5], [7.0, -3.2], [1.0, -4.0]].map(function (p) { return [p[0] * s, p[1]]; });
      if (s < 0) hipPoints.reverse();
      const hip = B.extrude(hipPoints, 2.5, .22);
      B.mesh(S, hip, M.navy, 0, 44.0, 4.15);
      const finPoints = [[0, 0], [1.6, 3.4], [3.5, .4]].map(function (p) { return [p[0] * s, p[1]]; });
      if (s < 0) finPoints.reverse();
      const fin = B.extrude(finPoints, 2.1, .14);
      B.mesh(S, fin, M.navyLight, s * 8.3, 46.1, 1.2);
      B.mesh(S, B.shellPlate(5.1, 8.8, 5.8, .75, .85, 1), M.navyDark, s * 9.0, 43.9, -.4, 0, s * .12, s * .05);
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        B.plate(S, 1.15, .5, .22, i % 2 ? M.white : M.red, s * (2.2 + t * 6.3), 40.5 + t * 1.55, 5.55, 0, 0, s * .23, .035);
      }
      B.disc(S, 1.6, .65, M.brass, s * 10.4, 44.2, 2.0, 0, 0, Math.PI / 2, 24);
      B.ring(S, 1.15, .1, M.darkSteel, s * 10.77, 44.2, 2.0, 0, Math.PI / 2, 0);
    }
    B.plate(S, 4.1, 8.2, 2.8, M.navyLight, 0, 42.7, 5.05, -.04, 0, 0, .24);
    B.plate(S, 2.5, 4.8, .8, M.navy, 0, 41.9, 6.62, -.04, 0, 0, .14);
    B.plate(S, 1.1, 2.6, .2, M.white, 0, 42.0, 7.08, -.04, 0, 0, .03);
    for (const s of [-1, 1]) B.plate(S, 7.2, 5.4, 2.8, M.navyDark, s * 5.0, 43.1, -4.7, .05, 0, s * .04, .22);

    /* Torso core and two curved chest shells. */
    B.plate(S, 15.8, 12.2, 9.3, M.darkSteel, 0, 58.0, -.65, 0, 0, 0, .5);
    for (const s of [-1, 1]) {
      B.mesh(S, B.shellPlate(10.4, 8.8, 2.6, 2.0, .9, .72), M.navy, s * 5.45, 59.2, 1.4, 0, s * .1, s * -.025);
      B.plate(S, 9.2, 1.25, 3.7, M.navyLight, s * 5.9, 55.0, 2.55, .08, s * .08, s * -.03, .16);
      B.plate(S, 8.1, .7, 3.2, M.navyDark, s * 5.9, 54.05, 2.7, .1, s * .08, s * -.03, .1);
      B.plate(S, 9.0, 2.0, 4.4, M.navyLight, s * 6.0, 63.55, 1.15, .16, s * .08, s * .1, .18);
      for (let j = 0; j < 2; j++) {
        B.plate(S, 2.65, .48, 1.05, M.black, s * (4.5 + j * 3.0), 64.56, .25, .16, 0, s * .1, .09);
        B.ring(S, .48, .1, M.steel, s * (4.5 + j * 3.0), 64.67, .79, Math.PI / 2, 0, 0);
      }
      for (let j = 0; j < 3; j++) B.plate(S, .95, 1.75, .8, M.silver, s * (9.0 + j * 1.15), 62.65, 4.45, .15, s * .18, s * -.2, .12);
      for (let j = 0; j < 8; j++) {
        const a = -.78 + j * .223;
        const xx = s * (4.7 + Math.cos(a) * 1.65), yy = 59.0 + Math.sin(a) * 3.25;
        B.plate(S, j % 3 === 0 ? .18 : .1, j % 3 === 0 ? .85 : .52, .1, M.white, xx, yy, 5.38, 0, 0, -s * a, .012);
      }
      for (let j = 0; j < 3; j++) B.plate(S, .26, .26, .25, j === 0 ? M.redLamp : M.lamp, s * (8.0 + j * .65), 62.4, 4.9, 0, 0, 0, .03);
      B.decal(decals, nameTex, 5.2, .78, s * 6.65, 56.25, 5.38, 0, s * .13, s * -.02, .78);
      B.tube(S, [[s * 8.0, 55.0, 1.2], [s * 8.9, 58.0, .3], [s * 8.4, 62.0, -.4]], .25, M.rubber, 16);
    }

    /* Reactor: segmented steel ring, gold lip, glowing disk and independently rotating turbine. */
    const reactor = new THREE.Group();
    reactor.position.set(0, 59.0, 5.0);
    S.add(reactor);
    B.ring(reactor, 3.92, .58, M.darkSteel, 0, 0, 0);
    B.ring(reactor, 3.35, .2, M.brass, 0, 0, .26);
    B.disc(reactor, 3.42, .5, M.black, 0, 0, -.02, Math.PI / 2, 0, 0, 48);
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2;
      B.plate(reactor, 1.55, .92, 1.05, i % 2 ? M.steel : M.darkSteel, Math.sin(a) * 4.12, Math.cos(a) * 4.12, .0, 0, 0, -a, .13);
      B.bolt(reactor, Math.sin(a) * 4.55, Math.cos(a) * 4.55, .58, .12, M.silver, 'z');
    }
    const furnaceUniforms = { uTime: { value: 0 }, uPulse: { value: 1 } };
    const furnaceMat = new THREE.ShaderMaterial({
      uniforms: furnaceUniforms,
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: [
        'varying vec2 vUv; uniform float uTime; uniform float uPulse;',
        'void main(){ vec2 p=vUv-.5; float r=length(p)*2.; float a=atan(p.y,p.x);',
        'float swirl=sin(a*7.-r*19.+uTime*1.7)*.5+.5; float veins=sin(a*13.+r*31.-uTime*2.2)*.5+.5;',
        'vec3 edge=vec3(1.25,.105,.008); vec3 mid=vec3(2.8,.62,.035); vec3 core=vec3(4.2,2.7,.85);',
        'vec3 c=mix(edge,mid,smoothstep(.98,.45,r)); c=mix(c,core,smoothstep(.48,.02,r));',
        'c+=vec3(.55,.2,.02)*swirl*(1.-r)+vec3(.3,.09,0.)*veins*r;',
        'c*=uPulse; gl_FragColor=vec4(c,1.); }'
      ].join('\n'),
      side: THREE.DoubleSide, toneMapped: false
    });
    B.mesh(reactor, new THREE.CircleGeometry(3.18, 64), furnaceMat, 0, 0, .34, 0, 0, 0, false);
    const rotor = new THREE.Group(); rotor.position.set(0, 59.0, 5.49); D.add(rotor);
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(.55, -.13);
    bladeShape.bezierCurveTo(1.35, -.48, 2.35, -.82, 2.92, -.45);
    bladeShape.lineTo(2.7, .18);
    bladeShape.bezierCurveTo(1.9, .02, 1.1, .36, .58, .42);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: .16, bevelEnabled: true, bevelSegments: 1, bevelSize: .035, bevelThickness: .035, curveSegments: 5 });
    bladeGeo.translate(0, 0, -.08);
    for (let i = 0; i < 13; i++) {
      const blade = B.mesh(rotor, bladeGeo, i % 2 ? M.brass : M.darkSteel, 0, 0, 0, 0, 0, i / 13 * Math.PI * 2);
      blade.castShadow = false;
    }
    B.disc(rotor, .68, .42, M.silver, 0, 0, .08, Math.PI / 2, 0, 0, 24);
    B.disc(rotor, .31, .5, M.furnaceHot, 0, 0, .14, Math.PI / 2, 0, 0, 20);
    const reactorLight = new THREE.PointLight(0xff8b32, 3.4, 34, 2);
    reactorLight.position.set(0, 59, 9); D.add(reactorLight);
    signal(0, 59, 6.1, 0xff9c3e, 8.5, 'reactor');

    /* Collar ring and its armored front shield. */
    B.disc(S, 2.75, 4.6, M.black, 0, 65.0, -.15, 0, 0, 0, 20);
    B.mesh(S, new THREE.CylinderGeometry(4.35, 5.55, 3.5, 12, 1, true), M.navyDark, 0, 63.5, -.1);
    B.ring(S, 4.45, .26, M.steel, 0, 65.15, -.1, Math.PI / 2, 0, 0);
    B.ring(S, 5.45, .22, M.navyLight, 0, 61.8, -.1, Math.PI / 2, 0, 0);
    const collarFront = B.extrude([[-2.8, 1.5], [2.8, 1.5], [2.35, -1.25], [0, -1.9], [-2.35, -1.25]], 1.25, .15);
    B.mesh(S, collarFront, M.navy, 0, 62.7, 4.55);
    B.plate(S, .65, 2.2, .45, M.navyLight, 0, 62.4, 5.32, 0, 0, 0, .08);
    for (const s of [-1, 1]) {
      B.plate(S, 1.5, 1.5, .3, M.black, s * 1.8, 62.6, 5.28, 0, 0, 0, .06);
      for (let j = 0; j < 5; j++) B.plate(S, 1.15, .09, .12, M.steel, s * 1.8, 62.05 + j * .27, 5.48, 0, 0, 0, .01);
      for (let j = 0; j < 4; j++) B.plate(S, .33, .24, .2, M.lamp, s * (1.2 + j * .48), 63.55, 5.52, 0, 0, s * .12, .025);
      signal(s * 2.9, 62.8, 5.3, 0xcdefff, 2.4, 'lamp');
    }

    /* Helmet, golden hex visor, brow and cheek armor. */
    const crown = new THREE.SphereGeometry(2.82, 20, 10, 0, Math.PI * 2, 0, Math.PI * .53);
    const crownMesh = B.mesh(S, crown, M.navy, 0, 68.45, .15);
    crownMesh.scale.set(1, .64, .93);
    B.plate(S, 4.6, 3.4, 3.7, M.darkSteel, 0, 67.1, .45, 0, 0, 0, .3);
    const visorShape = B.extrude([[-2.28, .86], [-1.2, 1.02], [0, .47], [1.2, 1.02], [2.28, .86], [1.88, -.63], [0, -.28], [-1.88, -.63]], .34, .055);
    B.mesh(S, visorShape, M.visor, 0, 67.35, 3.03);
    const faceLight = new THREE.PointLight(0xffb84d, 1.25, 13, 2);
    faceLight.position.set(0, 67.1, 5.0); D.add(faceLight);
    const brow = B.extrude([[-2.62, 1.18], [-1.35, 1.43], [0, .81], [1.35, 1.43], [2.62, 1.18], [2.42, .62], [0, .12], [-2.42, .62]], 1.0, .12);
    B.mesh(S, brow, M.navyLight, 0, 67.48, 3.12);
    const chin = B.extrude([[-2.18, -.42], [0, .0], [2.18, -.42], [1.42, -1.55], [0, -1.85], [-1.42, -1.55]], 1.1, .12);
    B.mesh(S, chin, M.navy, 0, 67.25, 3.0);
    B.plate(S, .8, 1.7, .55, M.navyLight, 0, 66.55, 3.76, -.12, 0, 0, .1);
    for (const s of [-1, 1]) {
      B.plate(S, 1.1, 3.2, 2.0, M.navyDark, s * 2.42, 67.0, 2.02, 0, s * .55, s * -.1, .15);
      B.plate(S, .34, 1.55, .2, M.visor, s * 2.63, 67.35, 2.85, 0, s * .72, s * -.16, .035);
      B.plate(S, .11, 2.25, .12, M.red, s * 2.1, 66.6, 3.54, 0, 0, s * .25, .015);
      for (let j = 0; j < 3; j++) B.plate(S, .65, .11, .16, M.black, s * 1.55, 66.15 - j * .28, 3.61, 0, 0, s * -.32, .015);
    }
    for (let i = 0; i < 3; i++) B.plate(S, .42, .28, 3.4 - i * .25, M.red, 0, 69.82 - i * .22, .45 - i * .7, -.08 - i * .1, 0, 0, .05);
    B.disc(S, .38, .45, M.lamp, 0, 69.32, 2.84, Math.PI / 2, 0, 0, 16);
    signal(0, 69.35, 3.15, 0xdff8ff, 3.2, 'lamp');
    beamAnchors.push({ p: new THREE.Vector3(0, 69.4, 2.9), dir: new THREE.Vector3(0, .36, 1).normalize(), length: 72, width: 5.5 });
    B.plate(S, .22, .22, .2, M.green, 2.72, 67.25, 2.62, 0, 0, 0, .025);
    signal(2.78, 67.25, 2.72, 0x63ffc1, 1.4, 'green');

    /* Rear neck guard, highest silhouette, with red/white spine stripe. */
    const guard = B.extrude([[-3.05, 2.15], [3.05, 2.15], [2.55, -2.65], [-2.55, -2.65]], 1.1, .14);
    B.mesh(S, guard, M.navyDark, 0, 68.85, -2.2);
    B.plate(S, 1.0, 4.4, .18, M.red, 0, 69.05, -2.86, 0, 0, 0, .03);
    B.plate(S, .42, 4.4, .2, M.white, 0, 69.05, -2.98, 0, 0, 0, .025);
    for (const s of [-1, 1]) {
      B.disc(S, .27, .25, s > 0 ? M.green : M.redLamp, s * 2.35, 70.35, -2.9, Math.PI / 2, 0, 0, 14);
      signal(s * 2.35, 70.35, -3.02, s > 0 ? 0x63ffc1 : 0xff4938, 1.8, 'beacon');
    }
    dripAnchors.push(new THREE.Vector3(0, 71.0, -2.4), new THREE.Vector3(2.8, 70.5, -2.5));

    /* Back wing plates: thick flanges arch out and down below the helmet. */
    for (const s of [-1, 1]) {
      const wingPoints = [[2.3, -1.5], [5.4, 1.2], [10.4, 3.05], [14.2, 1.15], [14.55, -.35], [10.3, .05], [5.7, -1.9], [2.8, -2.65]].map(function (p) { return [p[0] * s, p[1]]; });
      if (s < 0) wingPoints.reverse();
      B.mesh(S, B.extrude(wingPoints, 1.2, .16), M.navy, 0, 66.55, -2.65);
      const flangePoints = [[4.2, .4], [10.5, 3.15], [14.35, 1.15], [14.55, -.35], [13.7, -.1], [10.2, 2.2], [4.4, -.35]].map(function (p) { return [p[0] * s, p[1]]; });
      if (s < 0) flangePoints.reverse();
      B.mesh(S, B.extrude(flangePoints, 1.55, .12), M.navyLight, 0, 66.55, -2.72);
      for (let j = 0; j < 3; j++) B.plate(S, 3.1, .11, .15, M.black, s * (6.3 + j * 2.55), 67.1 + j * .45, -1.93, 0, 0, s * -.25, .015);
      B.plate(S, .42, .28, .28, s > 0 ? M.green : M.redLamp, s * 14.1, 67.25, -1.85, 0, 0, 0, .03);
      signal(s * 14.1, 67.25, -1.75, s > 0 ? 0x63ffc1 : 0xff4938, 1.8, 'beacon');
      B.plate(S, 3.6, 1.0, 2.0, M.darkSteel, s * 3.6, 65.1, -3.3, .1, 0, s * .12, .12);
    }

    /* Shoulder armor, cylindrical bulls-eye bumps and upper chest fittings. */
    for (const s of [-1, 1]) {
      B.mesh(S, new THREE.SphereGeometry(3.0, 16, 10), M.darkSteel, s * 12.8, 63.2, -.2);
      B.mesh(S, B.shellPlate(8.5, 7.6, 7.9, 1.2, .95, .83), M.navy, s * 13.75, 63.7, .0, 0, s * .04, s * .06);
      B.plate(S, 7.6, 1.35, 7.1, M.navyLight, s * 13.75, 66.45, .1, .03, 0, s * .06, .2);
      B.plate(S, 6.2, 4.0, 6.1, M.navyDark, s * 14.8, 60.55, -.1, .05, 0, s * .19, .2);
      B.plate(S, 1.05, 5.2, .35, M.white, s * 11.15, 63.55, 4.98, 0, s * .08, s * -.05, .08);
      B.plate(S, .18, 5.4, .38, M.navyLight, s * 11.85, 63.55, 5.12, 0, s * .08, s * -.05, .03);
      B.disc(S, 2.5, 4.2, M.darkSteel, s * 16.05, 64.15, -.15, 0, 0, Math.PI / 2, 24);
      B.disc(S, 2.12, .55, M.steel, s * 18.25, 64.15, -.15, 0, 0, Math.PI / 2, 24);
      B.ring(S, 1.55, .12, M.silver, s * 18.57, 64.15, -.15, 0, Math.PI / 2, 0);
      B.disc(S, .55, .7, M.black, s * 18.62, 64.15, -.15, 0, 0, Math.PI / 2, 16);
      for (let j = 0; j < 3; j++) B.plate(S, .82, 1.55, .75, M.silver, s * (10.0 + j * 1.05), 62.4, 4.8, .12, s * .15, s * -.18, .1);
      B.rivets(S, [[s * 11.0, 66.1, 4.0], [s * 16.6, 66.1, 3.8], [s * 11.1, 61.0, 4.5], [s * 16.5, 60.9, 4.3]], M.silver, .13);
      B.disc(S, .42, .5, M.lamp, s * 13.5, 67.0, 2.15, Math.PI / 2, 0, 0, 16);
      signal(s * 13.5, 67.05, 2.45, 0xdff8ff, 3.4, 'lamp');
      beamAnchors.push({ p: new THREE.Vector3(s * 13.5, 67.0, 2.2), dir: new THREE.Vector3(s * .16, .42, 1).normalize(), length: 82, width: 6.5 });
      if (s > 0) B.decal(decals, numberTex, 4.2, 2.45, 13.75, 64.0, 5.38, 0, .04, .06, .9);
      dripAnchors.push(new THREE.Vector3(s * 16.6, 60.2, 3.8), new THREE.Vector3(s * 10.8, 66.3, 4.0));
    }

    function buildArm(s, swordArm) {
      const shoulder = new THREE.Vector3(s * 13.9, 62.2, .0);
      const elbow = new THREE.Vector3(s * (swordArm ? 17.2 : 16.5), swordArm ? 50.4 : 50.8, swordArm ? 2.7 : .8);
      const wrist = new THREE.Vector3(swordArm ? 22.6 : -18.4, swordArm ? 36.0 : 39.2, swordArm ? 7.0 : 3.4);
      function segment(a, b, radius, fore) {
        const g = new THREE.Group();
        const dir = b.clone().sub(a), len = dir.length();
        g.position.copy(a).add(b).multiplyScalar(.5);
        g.quaternion.setFromUnitVectors(B.UP, dir.clone().normalize());
        S.add(g);
        B.disc(g, radius, len - 1.2, M.darkSteel, 0, 0, 0, 0, 0, 0, 14);
        if (!fore) {
          B.mesh(g, B.shellPlate(5.9, len - 2.0, 4.6, .8, .92, 1.0), M.navy, 0, 0, .25);
          B.plate(g, 4.7, 1.1, 4.0, M.navyLight, 0, len * .34, .6, 0, 0, 0, .12);
          for (const xx of [-1, 0, 1]) B.cylinderBetween(g, [xx * 1.55, -len * .4, -1.7], [xx * 1.55, len * .42, -1.65], .18, M.silver, 8);
          B.plate(g, 1.1, .55, .3, M.lamp, 0, len * .18, 3.52, 0, 0, 0, .06);
          signal(g.position.x, g.position.y + len * .16, g.position.z + 3.55, 0xdff8ff, 2.0, 'lamp');
        } else {
          const wedge = B.extrude([[-3.2, len * .46], [3.2, len * .46], [3.75, -len * .28], [2.35, -len * .52], [-2.5, -len * .52], [-3.7, -len * .25]], 5.5, .2);
          B.mesh(g, wedge, M.navyDark, 0, 0, .1);
          B.mesh(g, B.shellPlate(6.3, len - 1.7, 1.3, .78, 1.02, .82), M.navyLight, 0, 0, 2.75);
          B.plate(g, 1.25, len - 1.0, 4.9, M.navy, s * 3.25, .35, .15, 0, 0, s * .035, .15);
          for (let j = 0; j < 4; j++) B.plate(g, .12, len * .58, .18, M.black, s * 3.92, .4, -.8 + j * .85, 0, 0, 0, .015);
          for (let j = 0; j < 9; j++) B.plate(g, .62, .55, .18, j % 2 ? M.white : M.red, -s * 2.38, -len * .34 + j * .92, 4.18, 0, 0, -s * .08, .03);
          B.plate(g, 3.9, 1.1, .4, M.steel, 0, -len * .31, 4.12, 0, 0, 0, .08);
          B.rivets(g, [[-2.6, len * .34, 4.08], [2.6, len * .34, 4.08], [-2.3, -len * .36, 4.05], [2.3, -len * .36, 4.05]], M.silver, .12);
          if (!swordArm) {
            B.plate(g, .35, .35, .25, M.green, s * 3.95, -len * .12, 1.4, 0, 0, 0, .035);
            signal(g.position.x + s * 4.0, g.position.y - len * .1, g.position.z + 1.5, 0x63ffc1, 1.6, 'green');
          }
        }
        return { group: g, len: len };
      }
      const upper = segment(shoulder, elbow, 2.25, false);
      const fore = segment(elbow, wrist, 2.05, true);
      B.disc(S, 2.7, 6.2, M.darkSteel, elbow.x, elbow.y, elbow.z, 0, 0, Math.PI / 2, 24);
      B.disc(S, 2.15, .75, M.steel, elbow.x + s * 3.35, elbow.y, elbow.z, 0, 0, Math.PI / 2, 24);
      B.ring(S, 1.48, .12, M.brass, elbow.x + s * 3.77, elbow.y, elbow.z, 0, Math.PI / 2, 0);
      B.disc(S, .55, .85, M.black, elbow.x + s * 3.82, elbow.y, elbow.z, 0, 0, Math.PI / 2, 14);
      if (!swordArm) {
        B.disc(S, 2.15, 4.4, M.darkSteel, elbow.x, elbow.y + .3, elbow.z - 3.0, Math.PI / 2, 0, 0, 20);
        B.ring(S, 1.72, .18, M.steel, elbow.x, elbow.y + .3, elbow.z - 5.2, 0, 0, 0);
        B.disc(S, 1.38, .3, M.black, elbow.x, elbow.y + .3, elbow.z - 5.35, Math.PI / 2, 0, 0, 20);
        for (let j = 0; j < 8; j++) {
          const a = j / 8 * Math.PI * 2;
          B.plate(S, .24, 1.5, .35, M.steel, elbow.x + Math.sin(a) * 2.05, elbow.y + .3 + Math.cos(a) * 2.05, elbow.z - 3.1, 0, 0, -a, .03);
        }
        B.plate(S, 3.5, 1.2, 3.0, M.navyDark, elbow.x, elbow.y - 2.0, elbow.z - 2.6, .2, 0, 0, .14);
      }
      const wristDir = wrist.clone().sub(elbow).normalize();
      const handPos = wrist.clone().add(wristDir.clone().multiplyScalar(2.4));
      B.disc(S, 1.7, 2.3, M.steel, wrist.x, wrist.y, wrist.z, 0, 0, 0, 18);
      B.ring(S, 1.55, .15, M.darkSteel, wrist.x, wrist.y, wrist.z, Math.PI / 2, 0, 0);

      if (!swordArm) {
        B.plate(S, 4.9, 4.7, 3.2, M.navyDark, handPos.x, handPos.y - .4, handPos.z, -.05, 0, -.06, .25);
        B.plate(S, 4.3, 3.6, .8, M.navy, handPos.x, handPos.y - .3, handPos.z + 1.9, -.05, 0, -.06, .14);
        for (let f = 0; f < 4; f++) {
          const fx = handPos.x - 1.75 + f * 1.16;
          const spread = (f - 1.5) * .18;
          let py = handPos.y - 2.3, pz = handPos.z + .25;
          for (let k = 0; k < 3; k++) {
            const plen = k === 0 ? 1.65 : 1.4;
            B.disc(S, .48, 1.0, M.darkSteel, fx + spread * k * .4, py, pz, 0, 0, Math.PI / 2, 12);
            B.plate(S, .94, plen, 1.18, k === 1 ? M.navyLight : M.navy, fx + spread * (k + 1) * .4, py - plen * .5, pz + .15, -.12 - k * .08, 0, spread * .12, .11);
            py -= plen; pz += .18 + k * .08;
          }
          dripAnchors.push(new THREE.Vector3(fx + spread, py, pz + .3));
        }
        const tx = handPos.x + 2.45, ty = handPos.y - .2;
        B.cylinderBetween(S, [tx - .5, ty + .8, handPos.z], [tx + .6, ty - 1.0, handPos.z + 1.0], .52, M.darkSteel, 10);
        B.plate(S, 1.1, 2.2, 1.3, M.navy, tx + .45, ty - 1.25, handPos.z + 1.1, -.4, 0, -.55, .13);
      } else {
        B.plate(S, 5.1, 4.5, 3.5, M.navyDark, handPos.x, handPos.y - .4, handPos.z, -.1, 0, .08, .25);
        for (let f = 0; f < 4; f++) {
          const fx = handPos.x - 1.8 + f * 1.18;
          B.disc(S, .5, 1.0, M.darkSteel, fx, handPos.y - 1.5, handPos.z + 1.9, 0, 0, Math.PI / 2, 12);
          B.plate(S, 1.06, 2.15, 1.35, f % 2 ? M.navyLight : M.navy, fx, handPos.y - 1.7, handPos.z + 2.0, -.18, 0, 0, .12);
          B.plate(S, .92, .85, 1.05, M.steel, fx, handPos.y - 2.95, handPos.z + 1.45, -.5, 0, 0, .09);
        }
        B.plate(S, 1.35, 2.8, 1.5, M.navy, handPos.x - 2.55, handPos.y - .65, handPos.z + 1.5, -.15, 0, -.7, .14);
      }
      return { shoulder: shoulder, elbow: elbow, wrist: wrist, hand: handPos };
    }

    const rightArm = buildArm(-1, false);
    const leftArm = buildArm(1, true);
    dripAnchors.push(rightArm.elbow.clone().add(new THREE.Vector3(-2.2, -1.4, 2.0)), leftArm.elbow.clone().add(new THREE.Vector3(2.0, -1.0, 2.5)));

    /* Chainsaw: 20 linked U-rings, rectangular teeth and one solid curved tip. */
    const swordStart = leftArm.hand.clone().add(new THREE.Vector3(.4, 1.15, 1.3));
    const swordDir = new THREE.Vector3(18, -28.5, 10.5).normalize();
    const sword = new THREE.Group();
    sword.position.copy(swordStart);
    sword.quaternion.setFromUnitVectors(B.UP, swordDir);
    S.add(sword);
    B.plate(sword, 3.8, 3.0, 3.3, M.navyDark, 0, .2, -.2, 0, 0, 0, .22);
    B.plate(sword, 3.0, 1.1, 3.6, M.navyLight, 0, 1.4, 0, 0, 0, 0, .14);
    for (let i = 0; i < 20; i++) {
      const y = 2.0 + i * 1.02;
      B.plate(sword, .95, .78, 1.05, i % 2 ? M.steel : M.darkSteel, 0, y, 0, 0, 0, 0, .09);
      B.disc(sword, .34, 1.18, M.brass, 0, y, .08, Math.PI / 2, 0, 0, 14);
      B.ring(sword, .43, .1, M.silver, 0, y, .68, 0, 0, Math.PI);
      for (const ts of [-1, 1]) {
        B.plate(sword, 1.18, .5, .62, i % 3 ? M.steel : M.silver, ts * 1.43, y + .08, 0, 0, 0, 0, .055);
        B.plate(sword, .22, .56, .68, M.darkSteel, ts * .87, y + .08, 0, 0, 0, 0, .025);
      }
    }
    const tip = B.extrude([[-1.75, 0], [1.75, 0], [2.0, 1.35], [1.38, 4.4], [0, 7.0], [-1.38, 4.4], [-2.0, 1.35]], 1.15, .16);
    B.mesh(sword, tip, M.steel, 0, 21.25, 0);
    B.plate(sword, .36, 5.8, .38, M.silver, 0, 24.5, .69, 0, 0, 0, .055);
    B.plate(sword, 2.4, .5, .25, M.darkSteel, 0, 22.0, .69, 0, 0, 0, .04);
    S.updateMatrixWorld(true);
    const swordTipWorld = sword.localToWorld(new THREE.Vector3(0, 28.2, 0));
    dripAnchors.push(swordTipWorld.clone(), swordTipWorld.clone().add(new THREE.Vector3(0, .4, 0)));

    /* Back: segmented spine, brass ventilation banks and C-shaped scapula armor. */
    for (let i = 0; i < 11; i++) {
      const w = 3.4 - i * .11;
      B.plate(S, w, 1.25, 2.0, i % 2 ? M.steel : M.darkSteel, 0, 63.6 - i * 1.42, -5.0 - Math.sin(i / 10 * Math.PI) * .4, -.05, 0, 0, .12);
      B.disc(S, .35, 1.8, M.black, 0, 63.6 - i * 1.42, -6.1, Math.PI / 2, 0, 0, 10);
    }
    for (const s of [-1, 1]) {
      const ventShape = new THREE.Shape();
      ventShape.absellipse(0, 0, 2.9, 5.7, 0, Math.PI * 2, false);
      const ventHole = new THREE.Path();
      ventHole.absellipse(0, 0, 2.05, 4.85, 0, Math.PI * 2, true);
      ventShape.holes.push(ventHole);
      const ventGeo = new THREE.ExtrudeGeometry(ventShape, { depth: 1.4, bevelEnabled: true, bevelSegments: 1, bevelSize: .12, bevelThickness: .12, curveSegments: 20, steps: 1 });
      ventGeo.translate(0, 0, -.7);
      B.mesh(S, ventGeo, M.navyDark, s * 5.15, 58.2, -5.75, 0, s * -.08, s * .035);
      const ventInset = B.mesh(S, new THREE.CircleGeometry(1, 40), M.black, s * 5.15, 58.2, -6.72, 0, Math.PI + s * -.08, s * .035);
      ventInset.scale.set(2.05, 4.85, 1);
      for (let j = 0; j < 11; j++) {
        const yy = 54.25 + j * .78, dy = (yy - 58.2) / 4.85;
        const width = 3.8 * Math.sqrt(Math.max(.08, 1 - dy * dy));
        B.plate(S, width, .38, .3, M.brass, s * 5.15, yy, -7.12, .22, s * -.08, s * .035, .04);
      }
      B.mesh(S, B.shellPlate(4.2, 10.8, 2.2, .65, 1.08, .88), M.navy, s * 8.0, 58.4, -4.85, 0, s * .18, s * -.04);
      B.tube(S, [[s * 2.4, 64, -5.1], [s * 3.0, 59, -6.4], [s * 2.7, 51, -5.8]], .24, M.rubber, 18);
      B.decal(decals, warningTex, 3.8, .95, s * 5.15, 58.4, -7.35, 0, Math.PI + s * .08, 0, .66);
    }

    /* A few wet edge highlights and panel seams stay as linework after merging. */
    const edgeGroup = new THREE.Group();
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xa9c1c8, transparent: true, opacity: .13 });
    function edgeBox(w, h, d, x, y, z, rx, ry, rz) {
      const g = new THREE.EdgesGeometry(B.chamferBox(w, h, d, .12), 32);
      const line = new THREE.LineSegments(g, edgeMat);
      line.position.set(x, y, z); line.rotation.set(rx || 0, ry || 0, rz || 0); edgeGroup.add(line);
    }
    edgeBox(10.2, 8.5, 3.0, -5.45, 59.2, 2.2, 0, -.1, .025);
    edgeBox(10.2, 8.5, 3.0, 5.45, 59.2, 2.2, 0, .1, -.025);
    edgeBox(7.3, 15.0, 4.0, -9.35, 15.2, 1.5, 0, 0, .025);
    edgeBox(7.3, 15.0, 4.0, 9.35, 15.2, 1.5, 0, 0, -.025);

    /* Thin travelling highlights read as rainwater running over the armor. */
    const streakPos = [], streakSeed = [];
    function streak(x, y, z, len, seed) {
      streakPos.push(x, y, z, x + .04, y - len, z + .03);
      streakSeed.push(seed, seed);
    }
    for (const s of [-1, 1]) {
      streak(s * 7.9, 62.5, 4.9, 6.4, .13); streak(s * 8.5, 61.8, 4.7, 4.8, .47);
      streak(s * 16.4, 66.0, 4.4, 4.6, .71); streak(s * 11.2, 65.8, 4.9, 3.7, .29);
      streak(s * 8.55, 41.5, 5.12, 8.2, .57); streak(s * 9.35, 21.5, 4.15, 9.4, .83);
      streak(s * 20.4, 47.0, 7.4, 6.1, .37); streak(s * 21.0, 43.5, 8.2, 4.4, .67);
    }
    const streakGeo = new THREE.BufferGeometry();
    streakGeo.setAttribute('position', new THREE.Float32BufferAttribute(streakPos, 3));
    streakGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(streakSeed, 1));
    const streakUniforms = { uTime: { value: 0 } };
    const streakMat = new THREE.ShaderMaterial({
      uniforms: streakUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aSeed; varying float vY; varying float vSeed; void main(){vY=position.y; vSeed=aSeed; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform float uTime; varying float vY; varying float vSeed; void main(){float f=fract(vY*.17+uTime*.42+vSeed); float a=smoothstep(0.,.12,f)*(1.-smoothstep(.12,.46,f)); gl_FragColor=vec4(.72,.88,.94,a*.32);}'
    });
    D.add(new THREE.LineSegments(streakGeo, streakMat));

    const optimized = B.optimizeStatic(S);
    root.add(optimized, D, decals, edgeGroup);

    /* Static rain beads catch sharp highlights on upward-facing armor. */
    const beadMat = new THREE.MeshPhysicalMaterial({ color: 0xb9d9e3, roughness: .035, metalness: .08, transparent: true, opacity: .42, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 2.0 });
    const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(.085, 6, 4), beadMat, 150);
    const beadDummy = new THREE.Object3D();
    for (let i = 0; i < 150; i++) {
      const s = random() > .5 ? 1 : -1, zone = i % 4;
      let x, y, z;
      if (zone === 0) { x = s * (10.2 + random() * 6.8); y = 66.55 + random() * .12; z = -2.2 + random() * 5.3; }
      else if (zone === 1) { x = s * (2.4 + random() * 6.8); y = 63.45 + random() * .18; z = 1.8 + random() * 2.1; }
      else if (zone === 2) { x = (random() - .5) * 3.7; y = 69.35 + random() * .35; z = -1.4 + random() * 3.1; }
      else { x = s * 8.55 + (random() - .5) * 4.2; y = 40.3 + random() * 2.0; z = 4.35 + random() * .35; }
      beadDummy.position.set(x, y, z); beadDummy.scale.setScalar(.55 + random() * 1.25); beadDummy.updateMatrix(); beads.setMatrixAt(i, beadDummy.matrix);
    }
    beads.instanceMatrix.needsUpdate = true; root.add(beads);
    root.updateMatrixWorld(true);

    return {
      group: root,
      rotor: rotor,
      furnaceUniforms: furnaceUniforms,
      streakUniforms: streakUniforms,
      reactorLight: reactorLight,
      signals: signalSprites,
      beamAnchors: beamAnchors,
      dripAnchors: dripAnchors,
      swordTip: swordTipWorld,
      swordStart: swordStart,
      swordDirection: swordDir,
      arms: { right: rightArm, left: leftArm },
      colliders: [
        { min: new THREE.Vector3(-19.5, 0, -8), max: new THREE.Vector3(19.5, 71.5, 10) },
        { min: new THREE.Vector3(19, 2, 5), max: new THREE.Vector3(42, 38, 24) }
      ]
    };
  }

  window.BD.buildBreakerDelta = buildBreakerDelta;
})();
