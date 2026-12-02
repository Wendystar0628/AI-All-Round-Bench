(function () {
  'use strict';

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const waterTemp = new THREE.Vector3();

  function gustAt(t) {
    const p = t % 29;
    return smooth(8, 12, p) * (1 - smooth(17, 22, p));
  }

  function cloudAt(t) {
    const p = t % 38;
    return smooth(11, 16, p) * (1 - smooth(23, 29, p));
  }

  function updateWater(t, gust) {
    const R = D.refs;
    if (R.poolWaterMat) R.poolWaterMat.uniforms.time.value = t;
    if (R.creekWater) {
      R.creekWater.material.opacity = .78 + Math.sin(t * 1.7) * .05;
      R.creekWater.position.y = Math.sin(t * .9) * .008;
    }
    if (R.waterfall) {
      R.waterfall.scale.x = .92 + Math.sin(t * 5.2) * .08;
      R.waterfall.material.opacity = .58 + Math.sin(t * 4.1) * .08;
    }
    if (R.handwashStream) R.handwashStream.scale.y = .94 + Math.sin(t * 6.3) * .06;
    if (R.handwashOverflow) R.handwashOverflow.material.opacity = .5 + Math.sin(t * 4.7) * .08;
    if (R.creekCurve && D.anim.creekLeaves) D.anim.creekLeaves.forEach(l => {
      const p = Math.min(.9999, (t * .028 + l.offset) % 1);
      const pts = R.creekCurve.points;
      const f = p * (pts.length - 1);
      const i = Math.min(pts.length - 2, Math.floor(f));
      if (!Number.isFinite(p) || !pts[i] || !pts[i + 1]) return;
      waterTemp.copy(pts[i]).lerp(pts[i + 1], f - i);
      l.mesh.position.set(waterTemp.x, waterTemp.y + .045, waterTemp.z);
      l.mesh.rotation.set(-Math.PI / 2 + Math.sin(t * 2 + l.phase) * .08, 0, t * .25 + l.phase);
    });

    if (R.spoutPivot) {
      const p = (t % 5.4) / 5.4;
      let angle = 0;
      if (p > .58 && p < .72) angle = -smooth(.58, .72, p) * 1.05;
      else if (p >= .72 && p < .84) angle = -1.05 + smooth(.72, .84, p) * 1.05;
      R.spoutPivot.rotation.z = angle;
      if (R.spoutWater) {
        R.spoutWater.visible = p > .66 && p < .86;
        R.spoutWater.scale.y = .7 + Math.sin(t * 8) * .12;
      }
    }

    if (R.limes) R.limes.forEach((g, i) => {
      g.position.y = .68 + Math.sin(t * .72 + i * .9) * .025;
      g.rotation.y = (g.userData.baseRotY || 0) + Math.sin(t * .22 + i) * .045;
    });
    if (D.anim.floatingLeaves) D.anim.floatingLeaves.forEach(f => {
      f.group.position.y = f.base.y + Math.sin(t * .8 + f.phase) * f.amp;
    });

    D.anim.ripples.forEach(r => {
      const p = (t * r.speed + r.phase) % 1;
      r.mesh.scale.setScalar(.5 + p * 3.8);
      r.mesh.material.opacity = Math.sin(p * Math.PI) * .28;
    });

    if (R.frontFish) {
      R.frontFish.position.x = -1.7 + Math.sin(t * .22) * 1.25;
      R.frontFish.position.y = -.82 + Math.sin(t * .45) * .1;
      R.frontFish.rotation.y = Math.PI / 2 + Math.cos(t * .22) * .22;
    }
  }

  function updateFish(t, camera) {
    const R = D.refs;
    if (!R.fish) return;
    const close = camera ? camera.position.distanceTo(new THREE.Vector3(0, 0, 10.6)) < 9 : false;
    R.fish.forEach((f, i) => {
      const a = f.phase + t * f.speed * (close ? 1.45 : 1);
      const rr = f.radius * (close ? 1.22 : 1);
      f.group.position.set(Math.cos(a) * rr, f.depth + Math.sin(t * .55 + i) * .08, 10.6 + Math.sin(a) * rr * .7);
      const dx = -Math.sin(a), dz = Math.cos(a) * .7;
      f.group.rotation.y = Math.atan2(-dz, dx);
      f.group.rotation.z = Math.sin(t * 1.2 + i) * .035;
    });
    if (R.turtle) {
      const p = (t % 21) / 21;
      if (p > .38 && p < .58) {
        const q = smooth(.38, .58, p);
        R.turtle.position.x = lerp(-2.8, -1.2, q);
        R.turtle.position.z = lerp(10.0, 12.2, q);
        R.turtle.position.y = .74 - Math.sin(q * Math.PI) * .22;
      } else {
        R.turtle.position.x = -2.8 + Math.sin(t * .15) * .05;
        R.turtle.position.z = 10.0;
        R.turtle.position.y = .82 + Math.sin(t * .8) * .012;
      }
    }
    if (R.dragonfly) {
      const p = t % 10;
      if (p < 7.4) {
        R.dragonfly.position.set(Math.cos(t * .72) * 3.6, 1.15 + Math.sin(t * 1.3) * .32, 10.6 + Math.sin(t * .72) * 2.7);
        R.dragonfly.rotation.y = -t * .72;
      } else if (p < 8.8) {
        R.dragonfly.position.set(-2.8, .92, 10.0);
        R.dragonfly.rotation.y = .5;
      } else {
        R.dragonfly.position.set(5.28, 1.43, -1.85);
        R.dragonfly.rotation.y = -.7;
      }
      R.dragonfly.children.forEach((c, i) => {
        if (i > 1) c.rotation.z = Math.sin(t * 28) * .25;
      });
    }
  }

  function updateWind(t, gust) {
    const treeGust = smooth(.12, .72, gust);
    const flowerGust = smooth(.3, .92, gust);
    D.anim.trees.forEach(tr => {
      const wave = Math.sin(t * .62 + tr.phase) * .55 + Math.sin(t * 1.17 + tr.phase * 1.7) * .22;
      tr.foliage.rotation.z = wave * tr.amp * (1 + treeGust * 4.2);
      tr.foliage.rotation.x = Math.cos(t * .49 + tr.phase) * tr.amp * .55 * (1 + treeGust * 2.5);
    });
    D.anim.lanterns.forEach(l => {
      l.pivot.rotation.z = Math.sin(t * 1.05 + l.phase) * l.amp * (.35 + gust * 2.8);
      l.pivot.rotation.x = Math.cos(t * .83 + l.phase) * l.amp * .45;
    });
    D.anim.pinwheels.forEach(p => {
      const delayed = clamp(gust * 1.45 - p.phase * .025, 0, 1);
      p.group.rotation.z = t * p.speed * (.025 + delayed * 1.9) + Math.sin(t * .37 + p.phase) * .18;
    });
    D.anim.flags.forEach(f => {
      f.mesh.rotation.y = Math.sin(t * 2.2 + f.phase) * f.amp * (.25 + gust * 2.3);
      f.mesh.rotation.z = Math.sin(t * 1.4 + f.phase) * .04;
    });
    D.anim.papers.forEach(p => {
      if (p.group) p.mesh.rotation.z = Math.sin(t * 1.55 + p.phase) * p.amp * (.3 + gust * 2.7);
      else p.mesh.rotation.z = p.base + Math.sin(t * (p.ground ? 2.7 : 1.45) + p.phase) * p.amp * (.18 + gust * (p.ground ? 5 : 2.4));
    });
    D.anim.flowerSways.forEach(f => {
      f.group.rotation.z = Math.sin(t * 1.35 + f.phase) * f.amp * (.3 + flowerGust * 3.0);
      f.group.rotation.x = Math.cos(t * 1.1 + f.phase) * f.amp * .4;
    });
    D.anim.pampas.forEach(p => {
      p.group.rotation.z = Math.sin(t * 1.25 + p.phase) * p.amp * (.25 + treeGust * 4.5);
    });
    D.anim.chimes.forEach(c => {
      c.group.rotation.z = Math.sin(t * 2.1 + c.phase) * c.amp * (.2 + gust * 3.5);
    });
  }

  function updateSteam(t, gust) {
    D.anim.steam.forEach((p, i) => {
      const q = (t * (p.kind === 'smoke' ? .095 : .16) + p.phase) % 1;
      const drift = p.kind === 'smoke' ? .28 : .12;
      p.sprite.position.set(
        p.base.x + Math.sin(q * 5 + i) * drift * q + gust * q * .32,
        p.base.y + q * (p.kind === 'smoke' ? 1.65 : 1.05),
        p.base.z + Math.cos(q * 4 + i) * drift * q
      );
      const sc = p.size * (.45 + q * 1.45);
      p.sprite.scale.set(sc, sc * (p.kind === 'smoke' ? 1.25 : 1), 1);
      p.sprite.material.opacity = Math.sin(q * Math.PI) * (p.kind === 'smoke' ? .12 : .2);
    });
  }

  function updateGlobe(t, cloud) {
    const R = D.refs;
    if (!R.globe) return;
    const cycle = t % 14;
    const pulse = Math.exp(-Math.pow(cycle - 7, 2) / .085);
    if (R.planetMaterial) {
      R.planetMaterial.uniforms.time.value = t;
      R.planetMaterial.uniforms.pulse.value = pulse;
    }
    if (R.globeRingData) R.globeRingData.forEach((r, i) => {
      r.pivot.rotation.x = r.base.x + t * r.speed * (.7 + i * .12);
      r.pivot.rotation.y = r.base.y + t * r.speed;
      r.pivot.rotation.z = r.base.z + t * r.speed * .28;
    });
    if (R.globeGlow) {
      R.globeGlow.material.opacity = .34 + pulse * .34 + cloud * .12;
      const s = 3.0 + pulse * 1.25 + Math.sin(t * .8) * .12;
      R.globeGlow.scale.set(s, s, 1);
    }
    if (R.coreLight) R.coreLight.intensity = 2.0 + pulse * 2.4 + cloud * 1.1 + Math.sin(t * .7) * .15;
    if (R.planet) R.planet.rotation.y = t * .08;
    if (R.moons) R.moons.forEach((m, i) => {
      m.pivot.rotation.y = t * m.speed + i;
      m.pivot.rotation.z = Math.sin(t * .17 + i) * .25;
    });
    if (R.globePoints) {
      R.globePoints.rotation.y = t * .035;
      R.globePoints.rotation.z = Math.sin(t * .11) * .08;
      R.globePoints.material.opacity = .62 + pulse * .3;
    }
    if (R.projections) R.projections.forEach((p, i) => {
      p.sprite.position.x = p.base.x + Math.sin(t * .21 + p.phase) * .16;
      p.sprite.position.y = p.base.y + Math.cos(t * .18 + p.phase) * .06;
      p.sprite.material.opacity = .2 + pulse * .42 + cloud * .22 + Math.sin(t * .6 + i) * .05;
    });
    D.anim.fireflies.forEach(f => {
      f.sprite.position.x = f.base.x + Math.sin(t * f.speed + f.phase) * .22;
      f.sprite.position.y = f.base.y + Math.cos(t * f.speed * .8 + f.phase) * .18;
      f.sprite.position.z = f.base.z + Math.sin(t * f.speed * .6 + f.phase) * .18;
      f.sprite.material.opacity = .35 + Math.sin(t * 1.2 + f.phase) * .25;
    });
  }

  function updateGoldfish(t) {
    D.anim.goldfish.forEach((f, i) => {
      const a = t * f.speed + f.phase;
      f.group.position.set(f.center.x + Math.cos(a) * f.radius, f.center.y + Math.sin(t * .7 + i) * .012, f.center.z + Math.sin(a) * f.radius * .7);
      f.group.rotation.y = Math.atan2(-Math.cos(a) * .7, -Math.sin(a));
    });
    D.anim.caustics.forEach((c, i) => {
      c.mesh.position.x = c.base.x + Math.sin(t * .34 + c.phase) * .18;
      c.mesh.position.z = c.base.z + Math.cos(t * .29 + c.phase) * .12;
      c.mesh.rotation.z = t * .025 + c.phase;
      c.mesh.material.opacity = .045 + Math.sin(t * .8 + c.phase) * .018;
    });
  }

  function updateClockAndFan(t) {
    D.anim.fans.forEach(f => f.group.rotation.y = t * f.speed);
    D.anim.pendulums.forEach(p => p.group.rotation.z = Math.sin(t * 1.65 + p.phase) * p.amp);
    if (D.refs.planetModelMoves) D.refs.planetModelMoves.forEach((p, i) => {
      p.pivot.rotation.z = Math.sin(t * .38 + p.phase) * .12;
      p.pivot.rotation.y = t * (.05 + i * .012);
    });
    if (D.refs.planetModel) D.refs.planetModel.rotation.y = Math.sin(t * .07) * .08;
  }

  function updateFallingLeaves(t, gust) {
    const R = D.refs.fallingLeaves;
    if (!R) return;
    const dummy = new THREE.Object3D();
    R.data.forEach((d, i) => {
      const life = 13.5 + d.speed * 3;
      const p = ((t + d.offset) % life) / life;
      let y = lerp(10.8 + (i % 5) * .55, .34, p);
      let x = d.source[0] + Math.sin(p * 5.2 + d.phase) * d.drift * .34 + p * d.drift * (.32 + gust * 1.8);
      let z = d.source[1] + Math.cos(p * 4.1 + d.phase) * .55 + p * (1.0 + gust * 1.3);
      if (d.type === 'ginkgo') x += Math.sin(t * 2.0 + d.phase) * .28 * (1 + gust * 2);
      const overPool = x * x + (z - 10.6) * (z - 10.6) < 24 && z < 15;
      if (overPool && y < .74) y = .73 + Math.sin(t * 1.2 + d.phase) * .018;
      dummy.position.set(x, y, z);
      if (overPool && y < .76) {
        dummy.rotation.set(-Math.PI / 2, 0, d.phase + t * .04);
      } else if (d.type === 'maple') {
        dummy.rotation.set(p * 9 * d.spin + d.phase, p * 6 * d.spin, Math.sin(t * 1.7 + d.phase) * 1.4);
      } else {
        dummy.rotation.set(p * 4.5, d.phase + t * .3, Math.sin(t * 2.2 + d.phase) * 1.15);
      }
      const sc = d.scale * (overPool && y < .76 ? 1.0 : 1);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      if (i < 58) R.maple.setMatrixAt(i, dummy.matrix);
      else R.ginkgo.setMatrixAt(i - 58, dummy.matrix);
    });
    R.maple.instanceMatrix.needsUpdate = true;
    R.ginkgo.instanceMatrix.needsUpdate = true;
  }

  function updateBirds(t, gust, camera) {
    D.anim.birds.forEach((b, i) => {
      const p = (t + b.phase * 2.2) % 19;
      let fly = smooth(11, 13, p) * (1 - smooth(16, 18.5, p));
      if (camera && b.baseWorld && camera.position.distanceTo(b.baseWorld) < 4.2) fly = Math.max(fly, .85);
      if (gust > .58) fly = Math.max(fly, smooth(.58, .85, gust));
      const q = clamp(fly, 0, 1);
      b.group.position.set(
        b.base.x + Math.sin(t * .55 + b.phase) * q * 2.2,
        b.base.y + Math.sin(q * Math.PI) * (2.4 + i * .18) + q * .35,
        b.base.z + Math.cos(t * .48 + b.phase) * q * 1.7
      );
      if (i === 3 && q < .1) {
        const drink = smooth(3, 4.2, p) * (1 - smooth(5.6, 6.8, p));
        b.group.position.y -= drink * 1.05;
        b.group.position.z += drink * .32;
        b.group.rotation.x = drink * .42;
      } else {
        b.group.rotation.x = 0;
      }
      b.group.rotation.y = Math.sin(t * .55 + b.phase) * q;
      b.wings.forEach((w, j) => w.rotation.x = (j ? 1 : -1) * Math.sin(t * 18 + b.phase) * q * .9);
    });
    const crow = D.refs.crow;
    if (crow) {
      const p = t % 43;
      crow.visible = p > 29 && p < 36;
      if (crow.visible) {
        const q = (p - 29) / 7;
        crow.position.set(-38 + q * 76, 19 + Math.sin(q * Math.PI) * 3, -27 + q * 5);
        crow.rotation.y = 0;
        crow.children.forEach((c, i) => { if (i > 2) c.rotation.z = Math.sin(t * 7) * .35; });
      }
    }
  }

  const tempVec = new THREE.Vector3();

  function updateCat(t, camera) {
    const cat = D.refs.cat;
    if (!cat) return;
    const p = t % 45;
    const trip = Math.floor(t / 45) % 3;
    const base = [-6.7, 1.53, -4.15];
    const points = [
      [0, base], [18, base], [21, [-6.55, 1.53, -4.15]],
      [25, [-4.2, 1.25, -2.8]], [28, [-8.8, .36, -.1]],
      [31, [-5.5 + (trip - 1) * .75, .3, 7.7 + (trip % 2) * .55]], [34, base], [45, base]
    ];
    let pos = base, moving = false, next = base;
    for (let i = 0; i < points.length - 1; i++) {
      if (p >= points[i][0] && p <= points[i + 1][0]) {
        const q = (p - points[i][0]) / (points[i + 1][0] - points[i][0]);
        pos = [lerp(points[i][1][0], points[i + 1][1][0], q), lerp(points[i][1][1], points[i + 1][1][1], q), lerp(points[i][1][2], points[i + 1][1][2], q)];
        moving = i >= 2;
        next = points[i + 1][1];
        break;
      }
    }
    cat.position.set(pos[0], pos[1] + (moving ? Math.abs(Math.sin(t * 7)) * .035 : Math.sin(t * 1.3) * .008), pos[2]);
    if (moving) cat.rotation.y = Math.atan2(-(next[2] - pos[2]), next[0] - pos[0]);
    else cat.rotation.y = -.25;
    if (D.refs.catBody) {
      const stretch = p > 18 && p < 21 ? Math.sin((p - 18) / 3 * Math.PI) : 0;
      D.refs.catBody.scale.set(1.35 + stretch * .35, .72 - stretch * .12 + Math.sin(t * 1.3) * .015, .8);
    }
    if (D.refs.catHead) {
      D.refs.catHead.rotation.y = p > 18 && p < 21 ? -.35 : Math.sin(t * .34) * .08;
      D.refs.catHead.rotation.z = p > 31 && p < 34 ? -.18 : 0;
      if (camera && camera.position.distanceTo(tempVec.copy(cat.position)) < 5) D.refs.catHead.rotation.y = .25;
    }
    if (D.refs.catTail) D.refs.catTail.rotation.z = Math.sin(t * .8) * .08;
    if (D.refs.catPaw) {
      const reach = p > 31 && p < 34 ? Math.max(0, Math.sin((p - 31) / 3 * Math.PI * 2)) : 0;
      D.refs.catPaw.position.y = .12 + reach * .28;
      D.refs.catPaw.rotation.z = -reach * .85;
    }
  }

  function updateFox(t, camera) {
    const fox = D.refs.inariFox;
    if (!fox) return;
    const p = t % 31;
    let visible = (p > 3.5 && p < 15.5) || (p > 20.5 && p < 29.5);
    let hide = 0;
    if (camera && visible) {
      const base = D.refs.inariFoxBase || fox.position;
      if (fox.parent) fox.parent.localToWorld(tempVec.copy(base));
      else tempVec.copy(base);
      const d = camera.position.distanceTo(tempVec);
      hide = 1 - smooth(3.4, 5.4, d);
    }
    fox.visible = visible;
    if (fox.visible) {
      const base = D.refs.inariFoxBase || fox.position;
      fox.position.set(base.x, base.y + Math.sin(t * 1.1) * .008, base.z - hide * .82);
      fox.rotation.y = Math.sin(t * .22) * .12 + hide * .25;
    }
  }

  function updateSkyAndLight(t, cloud) {
    const R = D.refs;
    if (R.sun) R.sun.intensity = 3.15 - cloud * 1.05;
    if (R.hemi) R.hemi.intensity = 1.65 - cloud * .34;
    if (R.fill) R.fill.intensity = .72 + cloud * .12;
    if (R.skylightShaft) R.skylightShaft.material.opacity = .032 * (1 - cloud * .7) + .006;
    if (R.sunBeams) R.sunBeams.forEach((b, i) => b.material.opacity = (.016 + i * .002) * (1 - cloud * .82));
    D.anim.clouds.forEach(c => {
      c.sprite.position.x = c.baseX + Math.sin(t * .007 + c.phase) * 12;
      c.sprite.material.opacity = .28 + Math.sin(t * .015 + c.phase) * .07 + cloud * .1;
    });
    if (R.dust) {
      R.dust.rotation.y = t * .004;
      R.dust.position.y = Math.sin(t * .12) * .12;
      R.dust.material.opacity = .42 + (1 - cloud) * .16;
    }
  }

  D.update = function (t, camera) {
    const gust = gustAt(t);
    const cloud = cloudAt(t);
    updateWater(t, gust);
    updateFish(t, camera);
    updateWind(t, gust);
    updateSteam(t, gust);
    updateGlobe(t, cloud);
    updateClockAndFan(t);
    updateGoldfish(t);
    updateFallingLeaves(t, gust);
    updateBirds(t, gust, camera);
    updateCat(t, camera);
    updateFox(t, camera);
    updateSkyAndLight(t, cloud);
  };
})();
