/* 求值引擎：按依赖顺序求属性、图层世界矩阵、摄像机、场；带循环检测与缓存 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A;
  const E = FM.E = {};
  E.version = 1; // 工程内容每变化一次自增，用于使模拟缓存失效

  E.context = function (project, compId, time) {
    const comp = M.compById(project, compId) || project.comps[0];
    return { project: project, comp: comp, compId: comp.id, time: Math.max(0, time), cache: new Map(), visiting: new Set(), geo: new Map() };
  };

  E.propValue = function (ctx, layer, prop, t, noCache) {
    if (t === undefined) t = ctx.time;
    const pid = prop._pid || (prop._pid = U.uid('p'));
    const key = pid + '@' + t.toFixed(5);
    if (!noCache) { const c = ctx.cache.get(key); if (c !== undefined) return c; }
    if (ctx.visiting.has(key)) {
      const err = new Error('循环引用：属性 ' + pid + ' 的表达式依赖了它自己');
      err.cycle = true; err.props = [prop];
      throw err;
    }
    ctx.visiting.add(key);
    const prev = ctx.layer;
    ctx.layer = layer;
    let v;
    try { v = A.evalProp(prop, t, ctx); }
    catch (e) { if (e.cycle && e.props.indexOf(prop) < 0) e.props.push(prop); throw e; }
    finally { ctx.visiting.delete(key); ctx.layer = prev; }
    if (!noCache) ctx.cache.set(key, v);
    return v;
  };
  E.propValueSafe = function (ctx, layer, prop, t) {
    try { return E.propValue(ctx, layer, prop, t); }
    catch (e) { if (e.cycle) { e.props.forEach((p) => { p._err = e.message; }); return A.keyValueAt(prop, t === undefined ? ctx.time : t); } throw e; }
  };
  E.val = function (ctx, layer, prop, t) { return E.propValueSafe(ctx, layer, prop, t); };

  E.outPoint = (comp, layer) => (layer.outPoint === null || layer.outPoint === undefined ? comp.duration : layer.outPoint);

  E.layerVisible = function (ctx, layer) {
    if (!layer.enabled) return false;
    const t = ctx.time;
    if (t < (layer.inPoint || 0) - 1e-6 || t >= E.outPoint(ctx.comp, layer) - 1e-6) return false;
    if (ctx.comp.layers.some((l) => l.solo) && !layer.solo) return false;
    return true;
  };

  E.localMatrix = function (ctx, layer) {
    const T = layer.transform;
    const anchor = E.val(ctx, layer, T.anchor), pos = E.val(ctx, layer, T.position), sc = E.val(ctx, layer, T.scale), rot = E.val(ctx, layer, T.rotation);
    if (!layer.threeD) return U.m4.compose(anchor, pos, [sc[0], sc[1], 100], [0, 0, rot[2]]);
    return U.m4.compose(anchor, pos, sc, rot);
  };
  E.worldMatrix = function (ctx, layer, depth) {
    const key = 'wm:' + layer.id;
    let m = ctx.cache.get(key);
    if (m) return m;
    m = E.localMatrix(ctx, layer);
    if (layer.parentId && (depth || 0) < 32) {
      const p = M.layerById(ctx.comp, layer.parentId);
      if (p) m = U.m4.mul(E.worldMatrix(ctx, p, (depth || 0) + 1), m);
    }
    ctx.cache.set(key, m);
    return m;
  };
  E.opacity = (ctx, layer) => U.clamp(E.val(ctx, layer, layer.transform.opacity) / 100, 0, 1);

  // 摄像机
  E.cameraLayer = function (comp) {
    for (let i = 0; i < comp.layers.length; i++) { const l = comp.layers[i]; if (l.type === 'camera' && l.enabled) return l; }
    return null;
  };
  E.cameraState = function (ctx, camLayer) {
    const c = ctx.comp;
    if (!camLayer) {
      return { eye: [c.width / 2, c.height / 2, c.height * 1.1], target: [c.width / 2, c.height / 2, 0], fov: 50, focus: c.height * 1.1, aperture: 0, layer: null };
    }
    const eye = E.val(ctx, camLayer, camLayer.transform.position).slice();
    const target = E.val(ctx, camLayer, camLayer.transform.target).slice();
    return {
      eye: eye, target: target,
      fov: U.clamp(E.val(ctx, camLayer, camLayer.fov), 1, 170),
      focus: Math.max(1, E.val(ctx, camLayer, camLayer.focusDistance)),
      aperture: Math.max(0, E.val(ctx, camLayer, camLayer.aperture)),
      layer: camLayer,
    };
  };
  E.cameraMatrices = function (cam, aspect, near, far) {
    const view = U.m4.lookAt(cam.eye, cam.target, [0, -1, 0]);
    const proj = U.m4.perspective(cam.fov, aspect, near || 5, far || 30000);
    return { view: view, proj: proj, vp: U.m4.mul(proj, view) };
  };
  E.defaultCamera = (comp) => ({ eye: [comp.width / 2, comp.height / 2, comp.height * 1.1], target: [comp.width / 2, comp.height / 2, 0], fov: 50, focus: comp.height * 1.1, aperture: 0, layer: null });

  // 场
  E.fieldState = function (ctx, f) {
    const st = {
      id: f.id, type: f.type, blend: f.blend || 'add', enabled: f.enabled !== false,
      pos: E.val(ctx, null, f.position).slice(), radius: Math.max(0, E.val(ctx, null, f.radius)), strength: E.val(ctx, null, f.strength),
    };
    if (f.type === 'falloff') st.direction = U.v3.norm(E.val(ctx, null, f.direction));
    if (f.type === 'noise') { st.frequency = E.val(ctx, null, f.frequency); st.octaves = Math.max(1, Math.round(E.val(ctx, null, f.octaves))); st.evolution = E.val(ctx, null, f.evolution); st.seed = E.val(ctx, null, f.seed); }
    if (f.type === 'vortex') { st.axis = U.v3.norm(E.val(ctx, null, f.axis)); st.pull = E.val(ctx, null, f.pull); }
    return st;
  };

  // 预合成时间
  E.precompTime = function (ctx, layer) {
    const local = ctx.time - (layer.startTime || 0);
    if (layer.remapEnabled) return Math.max(0, E.val(ctx, layer, layer.timeRemap));
    return Math.max(0, local);
  };

  // 递归收集工程中所有属性错误
  E.collectErrors = function (obj, out) {
    out = out || [];
    if (Array.isArray(obj)) { obj.forEach((o) => E.collectErrors(o, out)); return out; }
    if (obj && typeof obj === 'object') {
      if (M.isProp(obj) && obj._err) out.push(obj._err);
      for (const k in obj) if (k[0] !== '_') E.collectErrors(obj[k], out);
    }
    return out;
  };
})();
