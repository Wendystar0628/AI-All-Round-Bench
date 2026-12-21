'use strict';

const Shaders = (() => {
  const FULLSCREEN_VERT = /* wgsl */`
    struct VSOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
    @vertex fn vsMain(@builtin(vertex_index) vi: u32) -> VSOut {
      var p = array<vec2<f32>, 3>(vec2<f32>(-1.0,-1.0), vec2<f32>(3.0,-1.0), vec2<f32>(-1.0,3.0));
      var o: VSOut;
      o.pos = vec4<f32>(p[vi], 0.9999, 1.0);
      o.uv = p[vi] * vec2<f32>(0.5, -0.5) + 0.5;
      return o;
    }
  `;

  const GLOBALS = /* wgsl */`
    struct Globals {
      viewProj: mat4x4<f32>,
      lightVP: mat4x4<f32>,
      invViewProj: mat4x4<f32>,
      camera: vec4<f32>,
      lightDir: vec4<f32>,
      time: vec4<f32>,
      params: vec4<f32>,
      resolution: vec4<f32>,
    };
    @group(0) @binding(0) var<uniform> g: Globals;
    @group(0) @binding(1) var shadowMap: texture_depth_2d;
    @group(0) @binding(2) var shadowSampler: sampler_comparison;
  `;

  const SURFACE_COMMON = /* wgsl */`
    fn shadowFactor(p: vec3<f32>, n: vec3<f32>) -> f32 {
      let lp = g.lightVP * vec4<f32>(p + n * 0.018, 1.0);
      let q = lp.xyz / lp.w;
      let uv = q.xy * vec2<f32>(0.5, -0.5) + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || q.z > 1.0) { return 1.0; }
      let texel = 1.0 / vec2<f32>(textureDimensions(shadowMap));
      var s = 0.0;
      for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
          s += textureSampleCompareLevel(shadowMap, shadowSampler, uv + vec2<f32>(f32(x),f32(y)) * texel, q.z - 0.0012);
        }
      }
      return s / 9.0;
    }
    fn envColor(r: vec3<f32>) -> vec3<f32> {
      let t = clamp(r.y * 0.5 + 0.5, 0.0, 1.0);
      var c = mix(vec3<f32>(0.018,0.035,0.052), vec3<f32>(0.38,0.55,0.64), pow(t,1.2));
      let sun = pow(max(dot(r, normalize(g.lightDir.xyz)), 0.0), 90.0);
      c += vec3<f32>(1.0,0.86,0.66) * sun * 2.4;
      let band = pow(max(0.0, 1.0 - abs(r.y - 0.12) * 5.0), 5.0);
      c += vec3<f32>(0.08,0.16,0.18) * band;
      return c;
    }
    fn shadeSurface(base: vec3<f32>, p: vec3<f32>, n: vec3<f32>, metallic: f32, roughness: f32, shadow: f32) -> vec3<f32> {
      let V = normalize(g.camera.xyz - p);
      let L = normalize(g.lightDir.xyz);
      let H = normalize(V + L);
      let NdotL = max(dot(n,L),0.0);
      let NdotV = max(dot(n,V),0.001);
      let NdotH = max(dot(n,H),0.0);
      let VdotH = max(dot(V,H),0.0);
      let a = max(roughness * roughness, 0.025);
      let a2 = a*a;
      let d = NdotH*NdotH*(a2-1.0)+1.0;
      let D = a2 / max(3.14159265*d*d, 0.0001);
      let k = (roughness+1.0)*(roughness+1.0)/8.0;
      let G = (NdotV/(NdotV*(1.0-k)+k)) * (NdotL/(NdotL*(1.0-k)+k));
      let F0 = mix(vec3<f32>(0.04), base, metallic);
      let F = F0 + (vec3<f32>(1.0)-F0)*pow(1.0-VdotH,5.0);
      let spec = D*G*F/max(4.0*NdotV*NdotL,0.001);
      let diff = (vec3<f32>(1.0)-F)*(1.0-metallic)*base/3.14159265;
      let sky = mix(vec3<f32>(0.035,0.055,0.075), vec3<f32>(0.20,0.29,0.34), n.y*0.5+0.5);
      let ground = vec3<f32>(0.025,0.032,0.040);
      let ambient = sky * (0.55 + 0.45*n.y) + ground * (0.45 - 0.45*n.y);
      var col = (ambient * base * (1.0-metallic) + diff * NdotL * shadow * 3.2 + spec * NdotL * shadow * 3.2);
      let rim = pow(1.0-NdotV,3.0);
      col += vec3<f32>(0.10,0.30,0.34) * rim * (0.25+shadow*0.75);
      let dist = length(g.camera.xyz-p);
      let fog = 1.0-exp(-dist*0.012);
      col = mix(col, vec3<f32>(0.025,0.052,0.070), fog);
      return col;
    }
    fn aces(x: vec3<f32>) -> vec3<f32> {
      return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    }
    fn gamma(c: vec3<f32>) -> vec3<f32> { return pow(c, vec3<f32>(1.0/2.2)); }
  `;

  const MESH_SHADER = /* wgsl */`
    ${GLOBALS}
    ${SURFACE_COMMON}
    struct VertexIn {
      @location(0) pos: vec3<f32>,
      @location(1) normal: vec3<f32>,
      @location(2) color: vec3<f32>,
      @location(3) material: vec2<f32>,
    };
    struct VertexOut {
      @builtin(position) pos: vec4<f32>,
      @location(0) world: vec3<f32>,
      @location(1) normal: vec3<f32>,
      @location(2) color: vec3<f32>,
      @location(3) material: vec2<f32>,
      @location(4) shadowPos: vec4<f32>,
    };
    @vertex fn vsMain(in: VertexIn) -> VertexOut {
      var o: VertexOut;
      o.pos = g.viewProj * vec4<f32>(in.pos,1.0);
      o.world = in.pos;
      o.normal = in.normal;
      o.color = in.color;
      o.material = in.material;
      o.shadowPos = g.lightVP * vec4<f32>(in.pos,1.0);
      return o;
    }
    @fragment fn fsMain(in: VertexOut) -> @location(0) vec4<f32> {
      let n = normalize(in.normal);
      let sh = shadowFactor(in.world,n);
      var col = shadeSurface(in.color,in.world,n,in.material.x,in.material.y,sh);
      if (in.world.y < -0.405) {
        let grid = abs(fract(in.world.xz * 0.5 - 0.5) - 0.5);
        let line = 1.0-smoothstep(0.0,0.022,min(grid.x,grid.y));
        col += vec3<f32>(0.015,0.045,0.052) * line * 0.35;
      }
      return vec4<f32>(gamma(aces(col)),1.0);
    }
    @vertex fn vsShadow(in: VertexIn) -> @builtin(position) vec4<f32> {
      return g.lightVP * vec4<f32>(in.pos,1.0);
    }
    @fragment fn fsShadow() {}
  `;

  const OBJECT_SHADER = /* wgsl */`
    ${GLOBALS}
    ${SURFACE_COMMON}
    struct Object {
      center: vec4<f32>,
      color: vec4<f32>,
      params: vec4<f32>,
      state: vec4<f32>,
    };
    @group(0) @binding(3) var<storage, read> objects: array<Object>;
    struct VertexIn { @location(0) pos: vec3<f32>, @location(1) normal: vec3<f32> };
    struct VertexOut {
      @builtin(position) pos: vec4<f32>,
      @location(0) world: vec3<f32>,
      @location(1) normal: vec3<f32>,
      @location(2) color: vec3<f32>,
      @location(3) material: vec2<f32>,
      @location(4) shadowPos: vec4<f32>,
    };
    @vertex fn vsMain(in: VertexIn, @builtin(instance_index) ii: u32) -> VertexOut {
      let o = objects[ii];
      var p = in.pos;
      var n = in.normal;
      if (o.params.w > 0.5) { p = p * o.params.xyz; }
      else { p = p * o.center.w * o.params.xyz; }
      let world = o.center.xyz + p;
      var out: VertexOut;
      out.pos = g.viewProj * vec4<f32>(world,1.0);
      out.world = world;
      out.normal = n;
      out.color = o.color.rgb;
      out.material = o.state.yz;
      out.shadowPos = g.lightVP * vec4<f32>(world,1.0);
      if (g.time.x < o.state.x || o.state.w < 0.5) { out.pos = vec4<f32>(2.0,2.0,2.0,1.0); }
      return out;
    }
    @fragment fn fsMain(in: VertexOut) -> @location(0) vec4<f32> {
      let n = normalize(in.normal);
      let sh = shadowFactor(in.world,n);
      var col = shadeSurface(in.color,in.world,n,in.material.x,in.material.y,sh);
      return vec4<f32>(gamma(aces(col)),1.0);
    }
    @vertex fn vsShadow(in: VertexIn, @builtin(instance_index) ii: u32) -> @builtin(position) vec4<f32> {
      let o = objects[ii];
      var p = in.pos;
      if (o.params.w > 0.5) { p = p * o.params.xyz; }
      else { p = p * o.center.w * o.params.xyz; }
      let world = o.center.xyz + p;
      if (g.time.x < o.state.x || o.state.w < 0.5) { return vec4<f32>(2.0,2.0,2.0,1.0); }
      return g.lightVP * vec4<f32>(world,1.0);
    }
    @fragment fn fsShadow() {}
  `;

  const BACKGROUND_SHADER = /* wgsl */`
    ${FULLSCREEN_VERT}
    struct Uniforms { camera:vec4<f32>, params:vec4<f32>, resolution:vec4<f32> };
    @group(0) @binding(0) var<uniform> u: Uniforms;
    @fragment fn fsMain(in: VSOut) -> @location(0) vec4<f32> {
      let uv = in.uv;
      let aspect = u.resolution.x / max(u.resolution.y,1.0);
      var col = mix(vec3<f32>(0.025,0.060,0.078), vec3<f32>(0.010,0.020,0.032), smoothstep(0.0,1.0,uv.y));
      let p = (uv-0.5)*vec2<f32>(aspect,1.0);
      let glowA = exp(-length(p-vec2<f32>(-0.42,0.02))*3.2);
      let glowB = exp(-length(p-vec2<f32>(0.48,-0.08))*4.0);
      col += vec3<f32>(0.025,0.15,0.16)*glowA*0.55;
      col += vec3<f32>(0.16,0.055,0.075)*glowB*0.35;
      let line = smoothstep(0.497,0.5,abs(fract(uv.y*aspect*7.0)-0.5));
      col += vec3<f32>(0.008,0.018,0.022)*line;
      let vign = smoothstep(0.95,0.25,length(p));
      col *= 0.72 + 0.28*vign;
      return vec4<f32>(col,1.0);
    }
  `;

  const DENSITY_SHADER = /* wgsl */`
    ${FULLSCREEN_VERT}
    struct Uniforms {
      invViewProj: mat4x4<f32>,
      viewProj: mat4x4<f32>,
      camera: vec4<f32>,
      gridMin: vec4<f32>,
      gridMax: vec4<f32>,
      lightDir: vec4<f32>,
      color0: vec4<f32>,
      color1: vec4<f32>,
      color2: vec4<f32>,
      params: vec4<f32>,
      params2: vec4<f32>,
    };
    @group(0) @binding(0) var<uniform> u: Uniforms;
    @group(0) @binding(1) var densityTex: texture_3d<f32>;
    @group(0) @binding(2) var densitySampler: sampler;
    @group(0) @binding(3) var sceneDepth: texture_depth_2d;

    fn sampleDensity(p: vec3<f32>) -> vec4<f32> {
      let uvw = (p-u.gridMin.xyz)/(u.gridMax.xyz-u.gridMin.xyz);
      if (any(uvw < vec3<f32>(0.0)) || any(uvw > vec3<f32>(1.0))) { return vec4<f32>(0.0); }
      return textureSampleLevel(densityTex,densitySampler,uvw,0.0);
    }
    fn component(d: vec4<f32>, i: u32) -> f32 {
      if (i == 0u) { return d.r; }
      if (i == 1u) { return d.g; }
      if (i == 2u) { return d.b; }
      return d.a;
    }
    fn intersectBox(ro: vec3<f32>, rd: vec3<f32>) -> vec2<f32> {
      let inv = 1.0 / rd;
      let t0 = (u.gridMin.xyz-ro)*inv;
      let t1 = (u.gridMax.xyz-ro)*inv;
      let tmin = min(t0,t1);
      let tmax = max(t0,t1);
      return vec2<f32>(max(max(tmin.x,tmin.y),tmin.z), min(min(tmax.x,tmax.y),tmax.z));
    }
    fn hash31(p: vec3<f32>) -> f32 {
      var q = fract(p*0.1031);
      q += dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    fn gamma(c: vec3<f32>) -> vec3<f32> { return pow(max(c,vec3<f32>(0.0)),vec3<f32>(1.0/2.2)); }
    fn envColor(r: vec3<f32>) -> vec3<f32> {
      let t = clamp(r.y*0.5+0.5,0.0,1.0);
      var c = mix(vec3<f32>(0.015,0.040,0.055),vec3<f32>(0.42,0.62,0.67),pow(t,1.25));
      let sun = pow(max(dot(r,normalize(u.lightDir.xyz)),0.0),110.0);
      c += vec3<f32>(1.0,0.88,0.68)*sun*3.0;
      return c;
    }
    @fragment fn fsMain(in: VSOut) -> @location(0) vec4<f32> {
      let px = vec2<i32>(in.pos.xy);
      let sceneZ = textureLoad(sceneDepth,px,0);
      let ndc = vec4<f32>(in.uv*2.0-1.0,1.0,1.0);
      let farP = u.invViewProj*ndc;
      let farW = farP.xyz/farP.w;
      let ro = u.camera.xyz;
      let rd = normalize(farW-ro);
      let box = intersectBox(ro,rd);
      var tStop = 1e6;
      if (sceneZ < 0.99999) {
        let wp = u.invViewProj*vec4<f32>(in.uv*2.0-1.0,sceneZ,1.0);
        tStop = length(wp.xyz/wp.w-ro);
      }
      let start = max(box.x,0.0);
      let finish = min(box.y,tStop);
      if (finish <= start) { discard; }
      let threshold = u.params.x;
      let mode = u.params.y;
      let baseStep = (finish-start)/92.0;
      var t = start;
      var stepLen = baseStep;
      var hit = false;
      var hitT = finish;
      var channel = 0u;
      var maxD = 0.0;
      for (var i = 0; i < 108; i = i + 1) {
        let p = ro + rd*t;
        let d = sampleDensity(p);
        if (mode < 0.5) {
          maxD = d.r;
          channel = 0u;
          if (d.g > maxD) { maxD=d.g; channel=1u; }
          if (d.b > maxD) { maxD=d.b; channel=2u; }
          if (d.a > maxD) { maxD=d.a; channel=3u; }
        } else { maxD = d.r; channel = 0u; }
        if (maxD > threshold) {
          var lo = max(start,t-stepLen*1.2);
          var hi = t;
          for (var j=0; j<5; j=j+1) {
            let mid = (lo+hi)*0.5;
            if (component(sampleDensity(ro+rd*mid),channel) > threshold) { hi=mid; } else { lo=mid; }
          }
          hitT = hi;
          hit = true;
          break;
        }
        let speed = select(1.45,0.72,maxD > threshold*0.18);
        stepLen = baseStep*speed;
        t += stepLen;
        if (t > finish) { break; }
      }
      if (!hit) { discard; }
      let p = ro + rd*hitT;
      let dims = vec3<f32>(textureDimensions(densityTex));
      let cell = (u.gridMax.xyz-u.gridMin.xyz)/dims;
      let eps = max(min(min(cell.x,cell.y),cell.z)*0.72,0.018);
      let dx = vec3<f32>(eps,0.0,0.0);
      let dy = vec3<f32>(0.0,eps,0.0);
      let dz = vec3<f32>(0.0,0.0,eps);
      let grad = vec3<f32>(
        component(sampleDensity(p+dx),channel)-component(sampleDensity(p-dx),channel),
        component(sampleDensity(p+dy),channel)-component(sampleDensity(p-dy),channel),
        component(sampleDensity(p+dz),channel)-component(sampleDensity(p-dz),channel)
      );
      let n = normalize(-grad + vec3<f32>(0.00001));
      let V = normalize(ro-p);
      let L = normalize(u.lightDir.xyz);
      let NdotV = clamp(dot(n,V),0.0,1.0);
      let fres = 0.02 + 0.98*pow(1.0-NdotV,5.0);
      let R = reflect(-V,n);
      let env = envColor(R);
      let spec = pow(max(dot(R,L),0.0),select(150.0,260.0,mode>0.5));
      let dHere = sampleDensity(p);
      var col = vec3<f32>(0.0);
      var alpha = 0.0;
      if (mode < 0.5) {
        var base = u.color0.rgb;
        if (channel == 1u) { base=u.color1.rgb; }
        if (channel == 2u) { base=u.color2.rgb; }
        if (channel == 3u) { base=u.color0.rgb*vec3<f32>(1.1,0.85,0.65); }
        let inner = clamp(component(sampleDensity(p-n*eps*2.4),channel)/max(threshold,0.001),0.0,1.0);
        let ao = clamp(component(sampleDensity(p+n*eps*1.8),channel)/max(threshold,0.001),0.25,1.0);
        let sss = pow(max(dot(-n,L),0.0),1.5)*0.34 + pow(max(dot(V,-L),0.0),4.0)*0.12;
        let micro = hash31(floor(p*16.0));
        let bubbles = smoothstep(0.975,1.0,micro)*0.16;
        col = base*(0.34+0.50*max(n.y,0.0))*ao;
        col += base*sss*inner;
        col += env*(0.16+fres*0.72);
        col += vec3<f32>(1.0,0.94,0.86)*spec*1.8;
        col += vec3<f32>(0.12,0.32,0.30)*pow(1.0-NdotV,2.4)*0.55;
        col += vec3<f32>(0.7,0.95,1.0)*bubbles;
        col *= 0.92 + 0.08*sin(p.y*11.0+u.params.z*1.7);
        alpha = 0.69 + fres*0.23;
      } else {
        let foam = smoothstep(0.10,0.62,dHere.g);
        let depthTint = clamp((p.y-u.gridMin.y)/(u.gridMax.y-u.gridMin.y),0.0,1.0);
        let shallow = vec3<f32>(0.035,0.42,0.45);
        let deep = vec3<f32>(0.008,0.115,0.17);
        var water = mix(deep,shallow,pow(depthTint,0.65));
        let c1 = sin(p.x*5.2+p.z*3.7+u.params.z*1.9);
        let c2 = sin(p.z*6.1-p.x*2.8-u.params.z*1.3);
        let caustic = pow(max(0.0,1.0-abs(c1+c2)*0.55),9.0);
        water += vec3<f32>(0.08,0.32,0.30)*caustic*(0.25+0.75*max(n.y,0.0));
        water += env*(0.10+fres*0.82);
        water += vec3<f32>(1.0,0.96,0.82)*spec*2.2;
        water += vec3<f32>(0.03,0.16,0.17)*pow(1.0-NdotV,2.0);
        let foamNoise = hash31(floor(p*22.0+u.params.z*0.7));
        let white = mix(vec3<f32>(0.68,0.86,0.86),vec3<f32>(0.96,0.99,0.97),foamNoise);
        col = mix(water,white,clamp(foam*1.25,0.0,0.94));
        alpha = 0.40 + fres*0.39 + foam*0.18;
      }
      let clip = u.viewProj*vec4<f32>(p,1.0);
      let outDepth = clip.z/clip.w;
      return vec4<f32>(gamma(clamp(col,vec3<f32>(0.0),vec3<f32>(1.8))),clamp(alpha,0.0,0.96));
    }
  `;

  const JELLY_SURFACE_SHADER = /* wgsl */`
    ${GLOBALS}
    ${SURFACE_COMMON}
    struct Node { pos:vec4<f32>,vel:vec4<f32> };
    struct Tet { i0:u32,i1:u32,i2:u32,i3:u32,restVol:f32,alive:u32,group:u32,strain:f32,e0:u32,e1:u32,e2:u32,e3:u32,e4:u32,e5:u32,lambda:f32,pad:u32 };
    struct Face { i0:u32,i1:u32,i2:u32,tet:u32,neighbor:u32,group:u32,pad0:u32,pad1:u32 };
    @group(0) @binding(3) var<storage,read> faces:array<Face>;
    @group(0) @binding(4) var<storage,read> nodes:array<Node>;
    @group(0) @binding(5) var<storage,read> tets:array<Tet>;
    @group(0) @binding(6) var densityTex:texture_3d<f32>;
    @group(0) @binding(7) var densitySampler:sampler;
    struct VertexOut { @builtin(position) pos:vec4<f32>,@location(0) world:vec3<f32>,@location(1) normal:vec3<f32>,@location(2) color:vec3<f32>,@location(3) material:vec2<f32>,@location(4) shadowPos:vec4<f32> };
    fn dens(p:vec3<f32>,group:u32)->f32 {
      let uvw=(p-vec3<f32>(-8.0,-0.15,-5.0))/vec3<f32>(16.0,5.35,10.0);
      let d=textureSampleLevel(densityTex,densitySampler,clamp(uvw,vec3<f32>(0.001),vec3<f32>(0.999)),0.0);
      if(group==0u){return d.r;}if(group==1u){return d.g;}return d.b;
    }
    @vertex fn vsMain(@builtin(vertex_index) vi:u32)->VertexOut {
      let fi=vi/3u;let corner=vi%3u;let f=faces[fi];let t=tets[f.tet];
      let crack=f.neighbor!=0xffffffffu && tets[f.neighbor].alive==0u;
      var o:VertexOut;
      if(t.alive==0u || (f.pad0==0u && !crack)){o.pos=vec4<f32>(2.0,2.0,2.0,1.0);o.world=vec3<f32>(0.0);o.normal=vec3<f32>(0.0,1.0,0.0);o.color=vec3<f32>(0.0);o.material=vec2<f32>(0.0);o.shadowPos=vec4<f32>(0.0);return o;}
      let p0=nodes[f.i0].pos.xyz;let p1=nodes[f.i1].pos.xyz;let p2=nodes[f.i2].pos.xyz;
      var p=p0;if(corner==1u){p=p1;}if(corner==2u){p=p2;}
      let tc=(nodes[t.i0].pos.xyz+nodes[t.i1].pos.xyz+nodes[t.i2].pos.xyz+nodes[t.i3].pos.xyz)*0.25;
      var faceN=normalize(cross(p1-p0,p2-p0)+vec3<f32>(0.00001));if(dot(faceN,(p0+p1+p2)/3.0-tc)<0.0){faceN=-faceN;}
      let e=0.075;let grad=vec3<f32>(dens(p+vec3<f32>(e,0,0),t.group)-dens(p-vec3<f32>(e,0,0),t.group),dens(p+vec3<f32>(0,e,0),t.group)-dens(p-vec3<f32>(0,e,0),t.group),dens(p+vec3<f32>(0,0,e),t.group)-dens(p-vec3<f32>(0,0,e),t.group));
      var n=normalize(-grad+vec3<f32>(0.00001));if(dot(n,faceN)<0.0){n=-n;}if(length(grad)<0.0001){n=faceN;}
      var base=vec3<f32>(1.0,0.30,0.48);if(t.group==1u){base=vec3<f32>(0.63,0.95,0.34);}if(t.group==2u){base=vec3<f32>(1.0,0.72,0.24);}
      o.pos=g.viewProj*vec4<f32>(p,1.0);o.world=p;o.normal=n;o.color=base;o.material=vec2<f32>(0.02,0.24);o.shadowPos=g.lightVP*vec4<f32>(p,1.0);return o;
    }
    @fragment fn fsMain(in:VertexOut)->@location(0) vec4<f32> {
      let n=normalize(in.normal);let V=normalize(g.camera.xyz-in.world);let L=normalize(g.lightDir.xyz);let sh=shadowFactor(in.world,n);
      var col=shadeSurface(in.color,in.world,n,in.material.x,in.material.y,sh);
      let back=pow(max(dot(-n,L),0.0),1.4);let wrap=pow(max(dot(V,-L),0.0),3.0);
      col+=in.color*(back*0.52+wrap*0.16)+vec3<f32>(0.20,0.52,0.50)*pow(1.0-max(dot(n,V),0.0),2.6)*0.42;
      return vec4<f32>(gamma(aces(col)),0.91);
    }
  `;

  const WATER_SURFACE_SHADER = /* wgsl */`
    ${GLOBALS}
    ${SURFACE_COMMON}
    struct VertexIn { @location(0) pos:vec3<f32>,@location(1) uv:vec2<f32>,@location(2) kind:f32 };
    struct VertexOut { @builtin(position) pos:vec4<f32>,@location(0) world:vec3<f32>,@location(1) normal:vec3<f32>,@location(2) uv:vec2<f32>,@location(3) kind:f32 };
    @group(0) @binding(3) var<storage,read> surface:array<f32>;
    @group(0) @binding(4) var densityTex:texture_3d<f32>;
    @group(0) @binding(5) var densitySampler:sampler;
    fn rawHeight(x:f32,z:f32)->f32 { let c=clamp(vec2<i32>(floor((vec2<f32>(x,z)-vec2<f32>(-6.0,-3.0))/0.25)),vec2<i32>(0),vec2<i32>(47,23));let h=surface[c.x+c.y*48];return select(2.65,clamp(h,0.1,3.8),h>0.1); }
    fn heightAt(x:f32,z:f32)->f32 { var sum=0.0;var wsum=0.0;for(var j=-3;j<=3;j++){for(var i=-3;i<=3;i++){let d=f32(i*i+j*j);let w=exp(-d/6.0);sum+=rawHeight(x+f32(i)*0.25,z+f32(j)*0.25)*w;wsum+=w;}}return sum/wsum; }
    @vertex fn vsMain(in:VertexIn)->VertexOut {
      let h=heightAt(in.pos.x,in.pos.z);var p=in.pos;var n=vec3<f32>(0.0,1.0,0.0);
      if(in.kind<0.5){
        p.y=h;let e=0.25;let hl=heightAt(in.pos.x-e,in.pos.z);let hr=heightAt(in.pos.x+e,in.pos.z);let hd=heightAt(in.pos.x,in.pos.z-e);let hu=heightAt(in.pos.x,in.pos.z+e);n=normalize(vec3<f32>(hl-hr,2.0*e,hd-hu));
      }else{
        p.y=mix(0.12,h,in.uv.y);if(in.kind<1.5){n=vec3<f32>(0.0,0.0,1.0);}else if(in.kind<2.5){n=vec3<f32>(0.0,0.0,-1.0);}else if(in.kind<3.5){n=vec3<f32>(-1.0,0.0,0.0);}else{n=vec3<f32>(1.0,0.0,0.0);}
      }
      var o:VertexOut;o.pos=g.viewProj*vec4<f32>(p,1.0);o.world=p;o.normal=n;o.uv=in.uv;o.kind=in.kind;return o;
    }
    @fragment fn fsMain(in:VertexOut)->@location(0) vec4<f32> {
      let n=normalize(in.normal);let V=normalize(g.camera.xyz-in.world);let L=normalize(g.lightDir.xyz);let fres=0.025+0.975*pow(1.0-max(dot(n,V),0.0),5.0);let R=reflect(-V,n);let env=envColor(R);let spec=pow(max(dot(R,L),0.0),180.0);
      let uvw=(in.world-vec3<f32>(-6.0,0.0,-3.0))/vec3<f32>(12.0,6.0,6.0);let d=textureSampleLevel(densityTex,densitySampler,clamp(uvw,vec3<f32>(0.001),vec3<f32>(0.999)),0.0);let foam=smoothstep(0.22,0.78,d.g);
      let depthTint=clamp(in.world.y/3.2,0.0,1.0);var col=mix(vec3<f32>(0.008,0.16,0.20),vec3<f32>(0.03,0.48,0.50),depthTint);
      let c1=sin(in.world.x*5.2+in.world.z*3.7+g.time.x*1.9);let c2=sin(in.world.z*6.1-in.world.x*2.8-g.time.x*1.3);let caustic=pow(max(0.0,1.0-abs(c1+c2)*0.55),9.0);col+=vec3<f32>(0.08,0.32,0.30)*caustic*0.55;
      col+=env*(0.16+fres*0.88)+vec3<f32>(1.0,0.96,0.82)*spec*2.4;col=mix(col,vec3<f32>(0.82,0.96,0.94),foam*0.72);
      let alpha=0.30+fres*0.42+foam*0.22;return vec4<f32>(gamma(aces(col)),clamp(alpha,0.0,0.92));
    }
  `;

  const PARTICLE_SHADER = /* wgsl */`
    ${GLOBALS}
    struct Particle { pos:vec4<f32>, vel:vec4<f32>, info:vec4<f32> };
    @group(0) @binding(3) var<storage, read> particles: array<Particle>;
    struct VertexIn { @location(0) pos:vec2<f32>, @location(1) uv:vec2<f32> };
    struct VertexOut {
      @builtin(position) pos:vec4<f32>,
      @location(0) uv:vec2<f32>,
      @location(1) life:f32,
      @location(2) kind:f32,
      @location(3) seed:f32,
    };
    @vertex fn vsMain(in: VertexIn, @builtin(instance_index) ii:u32) -> VertexOut {
      let p = particles[ii];
      let mode = g.params.x;
      var size = p.pos.w;
      var visible = step(0.001,p.vel.w)*p.info.w;
      if (mode > 0.5 && mode < 1.5) {
        visible *= 1.0-step(0.5,abs(p.info.x-1.0));
      } else if (mode < 0.5) {
        visible *= 1.0-step(0.5,p.info.x);
      }
      if (mode > 1.5 && mode < 2.5) {
        size = (0.035 + p.pos.w*0.11) * smoothstep(0.32,0.85,p.pos.w);
        visible *= step(0.30,p.pos.w);
      }
      if (visible < 0.5) { size = 0.0; }
      let view = normalize(g.camera.xyz-p.pos.xyz);
      let right = normalize(cross(vec3<f32>(0.0,1.0,0.0),view)+vec3<f32>(0.0001));
      let up = cross(view,right);
      let world = p.pos.xyz + (right*in.pos.x+up*in.pos.y)*size;
      var o:VertexOut;
      o.pos = g.viewProj*vec4<f32>(world,1.0);
      o.uv = in.uv;
      o.life = clamp(p.vel.w,0.0,1.0);
      o.kind = p.info.x;
      o.seed = p.info.y;
      return o;
    }
    @fragment fn fsMain(in:VertexOut) -> @location(0) vec4<f32> {
      let q = in.uv*2.0-1.0;
      let r = length(q);
      if (r > 1.0) { discard; }
      let mode = g.params.x;
      var col = vec3<f32>(0.82,0.97,1.0);
      var a = (1.0-smoothstep(0.55,1.0,r))*0.78;
      if (mode > 0.5 && mode < 1.5) {
        let ring = smoothstep(0.42,0.72,r)*(1.0-smoothstep(0.78,1.0,r));
        let hi = 1.0-smoothstep(0.0,0.32,length(q-vec2<f32>(-0.32,0.34)));
        col = vec3<f32>(0.66,0.91,0.96);
        a = ring*0.42 + hi*0.75;
      } else if (mode > 1.5) {
        let n = hash2(in.uv+in.seed);
        col = mix(vec3<f32>(0.67,0.84,0.84),vec3<f32>(0.98,1.0,0.97),n);
        a *= 0.72;
      } else {
        let hl = 1.0-smoothstep(0.0,0.38,length(q-vec2<f32>(-0.30,0.34)));
        col += vec3<f32>(0.35)*hl;
      }
      a *= smoothstep(0.0,0.18,in.life);
      return vec4<f32>(col,a);
    }
    fn hash2(p:vec2<f32>)->f32 { return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453); }
  `;

  const GLASS_SHADER = /* wgsl */`
    ${GLOBALS}
    ${SURFACE_COMMON}
    struct VertexIn { @location(0) pos:vec3<f32>, @location(1) normal:vec3<f32>, @location(2) color:vec3<f32>, @location(3) material:vec2<f32> };
    struct VertexOut { @builtin(position) pos:vec4<f32>, @location(0) world:vec3<f32>, @location(1) normal:vec3<f32>, @location(2) color:vec3<f32> };
    @vertex fn vsMain(in:VertexIn)->VertexOut {
      var o:VertexOut; o.pos=g.viewProj*vec4<f32>(in.pos,1.0); o.world=in.pos; o.normal=in.normal; o.color=in.color; return o;
    }
    @fragment fn fsMain(in:VertexOut)->@location(0) vec4<f32> {
      let n=normalize(in.normal);
      let V=normalize(g.camera.xyz-in.world);
      let fres=pow(1.0-abs(dot(n,V)),3.0);
      let spec=pow(max(dot(reflect(-V,n),normalize(g.lightDir.xyz)),0.0),180.0);
      var col=in.color*0.35+vec3<f32>(0.30,0.72,0.75)*fres*0.65+vec3<f32>(1.0)*spec;
      return vec4<f32>(gamma(col),0.025+fres*0.17+spec*0.35);
    }
  `;

  const CONTACT_SHADOW = /* wgsl */`
    ${GLOBALS}
    struct VertexIn { @location(0) pos:vec3<f32>, @location(1) uv:vec2<f32> };
    struct VertexOut { @builtin(position) pos:vec4<f32>, @location(0) uv:vec2<f32> };
    @vertex fn vsMain(in:VertexIn)->VertexOut { var o:VertexOut; o.pos=g.viewProj*vec4<f32>(in.pos,1.0); o.uv=in.uv; return o; }
    @fragment fn fsMain(in:VertexOut)->@location(0) vec4<f32> {
      let r=length((in.uv-0.5)*2.0);
      let a=(1.0-smoothstep(0.15,1.0,r))*0.26;
      return vec4<f32>(0.0,0.008,0.012,a);
    }
  `;

  const CONTACT_SHADER = /* wgsl */`
    ${GLOBALS}
    struct VertexIn { @location(0) pos:vec3<f32>, @location(1) uv:vec2<f32> };
    struct VertexOut { @builtin(position) pos:vec4<f32>, @location(0) uv:vec2<f32> };
    @vertex fn vsMain(in:VertexIn)->VertexOut { var o:VertexOut; o.pos=g.viewProj*vec4<f32>(in.pos,1.0); o.uv=in.uv; return o; }
    @fragment fn fsMain(in:VertexOut)->@location(0) vec4<f32> {
      let r=length((in.uv-0.5)*2.0);
      let a=(1.0-smoothstep(0.15,1.0,r))*0.26;
      return vec4<f32>(0.0,0.008,0.012,a);
    }
  `;

  const BLIT_SHADER = /* wgsl */`
    ${FULLSCREEN_VERT}
    struct Uniforms { time:vec4<f32>, resolution:vec4<f32> };
    @group(0) @binding(0) var<uniform> u:Uniforms;
    @group(0) @binding(1) var src:texture_2d<f32>;
    @group(0) @binding(2) var samp:sampler;
    @fragment fn fsMain(in:VSOut)->@location(0) vec4<f32> {
      var col=textureSampleLevel(src,samp,in.uv,0.0).rgb;
      let p=in.uv-0.5;
      let vig=1.0-smoothstep(0.35,0.82,length(p))*0.16;
      col*=vig;
      let grain=fract(sin(dot(in.uv*u.resolution.xy+u.time.x,vec2<f32>(12.9898,78.233)))*43758.5453)-0.5;
      col+=grain*0.006;
      return vec4<f32>(clamp(col,vec3<f32>(0.0),vec3<f32>(1.0)),1.0);
    }
  `;

  return { FULLSCREEN_VERT, MESH_SHADER, OBJECT_SHADER, JELLY_SURFACE_SHADER, WATER_SURFACE_SHADER, BACKGROUND_SHADER, DENSITY_SHADER, PARTICLE_SHADER, GLASS_SHADER, CONTACT_SHADER, BLIT_SHADER };
})();
