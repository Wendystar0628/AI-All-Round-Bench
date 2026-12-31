import{Dr as e,St as t,U as n,Xt as r,Yt as i,ar as a,do as o,ea as s,io as c,jr as l,na as u,or as d,pa as f,qt as p,ro as m,sr as h,ta as g}from"./three.core-BYoksY3U.js";import{t as _}from"./three.module-BSSp6ZBb.js";var v={name:`HorizontalBlurShader`,uniforms:{tDiffuse:{value:null},h:{value:1/512}},vertexShader:`

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		uniform sampler2D tDiffuse;
		uniform float h;

		varying vec2 vUv;

		void main() {

			vec4 sum = vec4( 0.0 );

			sum += texture2D( tDiffuse, vec2( vUv.x - 4.0 * h, vUv.y ) ) * 0.051;
			sum += texture2D( tDiffuse, vec2( vUv.x - 3.0 * h, vUv.y ) ) * 0.0918;
			sum += texture2D( tDiffuse, vec2( vUv.x - 2.0 * h, vUv.y ) ) * 0.12245;
			sum += texture2D( tDiffuse, vec2( vUv.x - 1.0 * h, vUv.y ) ) * 0.1531;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y ) ) * 0.1633;
			sum += texture2D( tDiffuse, vec2( vUv.x + 1.0 * h, vUv.y ) ) * 0.1531;
			sum += texture2D( tDiffuse, vec2( vUv.x + 2.0 * h, vUv.y ) ) * 0.12245;
			sum += texture2D( tDiffuse, vec2( vUv.x + 3.0 * h, vUv.y ) ) * 0.0918;
			sum += texture2D( tDiffuse, vec2( vUv.x + 4.0 * h, vUv.y ) ) * 0.051;

			gl_FragColor = sum;

		}`},y={name:`VerticalBlurShader`,uniforms:{tDiffuse:{value:null},v:{value:1/512}},vertexShader:`

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		uniform sampler2D tDiffuse;
		uniform float v;

		varying vec2 vUv;

		void main() {

			vec4 sum = vec4( 0.0 );

			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 4.0 * v ) ) * 0.051;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 3.0 * v ) ) * 0.0918;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 2.0 * v ) ) * 0.12245;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 1.0 * v ) ) * 0.1531;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y ) ) * 0.1633;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 1.0 * v ) ) * 0.1531;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 2.0 * v ) ) * 0.12245;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 3.0 * v ) ) * 0.0918;
			sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 4.0 * v ) ) * 0.051;

			gl_FragColor = sum;

		}`},b={metal:{sky:[`#eef3fb`,.5],horizon:[`#dfe8f6`,.62],floor:[`#c9d6ea`,.34],env:1.05,panels:[{dir:[-.15,1,.5],along:[1,0,0],size:[1.9,.27],power:5.2,soft:.1},{dir:[-1,.3,.45],along:[0,1,0],size:[1,.2],power:4,soft:.12},{dir:[1,.28,.4],along:[0,1,0],size:[1,.18],power:3.4,soft:.12},{dir:[0,.06,1],along:[1,0,0],size:[2.6,.05],power:2.6,soft:.08},{dir:[.1,.62,1],along:[1,0,0],size:[2,.16],power:-.6,soft:.2},{dir:[0,-.22,1],along:[1,0,0],size:[2,.13],power:-.32,soft:.2},{dir:[-.5,-.4,1],along:[1,0,0],size:[.7,.2],power:.8,soft:.5}],key:{dir:[-.5,1,.72],color:`#ffffff`,power:1.5},fill:[`#eaf1ff`,`#b9c8e6`,.35]},day:{sky:[`#f6f9ff`,1],horizon:[`#e6eefb`,.9],floor:[`#cfdcf4`,.62],env:.62,panels:[{dir:[-.4,1,.5],along:[1,0,0],size:[.9,.6],power:1.7,soft:.5},{dir:[1,.4,.3],along:[0,1,0],size:[.8,.25],power:.9,soft:.4}],key:{dir:[-.55,1.1,.85],color:`#fffdf6`,power:2.1},fill:[`#ffffff`,`#b8c7ea`,1.05]}},x=`
varying vec3 vDir;
uniform vec3 sky, horizon, ground;
uniform vec3 pDir[8], pAlong[8];
uniform vec4 pSize[8];
void main() {
  vec3 d = normalize(vDir);
  vec3 c = mix(horizon, d.y > 0. ? sky : ground, smoothstep(0., .55, abs(d.y)));
  for (int i = 0; i < 8; i++) {
    if (pSize[i].w == 0.) continue;
    vec3 n = normalize(pDir[i]);
    float z = dot(d, n);
    if (z <= .02) continue;
    vec3 u = normalize(pAlong[i] - n * dot(pAlong[i], n)), w = cross(n, u);
    vec2 q = abs(vec2(dot(d, u), dot(d, w)) / z);
    float s = pSize[i].z, a = (1. - smoothstep(pSize[i].x - s, pSize[i].x + s, q.x)) * (1. - smoothstep(pSize[i].y - s * .6, pSize[i].y + s * .6, q.y));
    c = pSize[i].w > 0. ? c + a * pSize[i].w : c * (1. + a * pSize[i].w);
  }
  gl_FragColor = vec4(max(c, 0.), 1.);
}`;function S(e,i){let{renderer:o,scene:l}=e,u=([e,t])=>new n(e).multiplyScalar(t),d=Array.from({length:8},(e,t)=>i.panels[t]),p=new g({side:1,depthWrite:!1,toneMapped:!1,uniforms:{sky:{value:u(i.sky)},horizon:{value:u(i.horizon)},ground:{value:u(i.floor)},pDir:{value:d.map(e=>new m(...e?.dir??[0,1,0]))},pAlong:{value:d.map(e=>new m(...e?.along??[1,0,0]))},pSize:{value:d.map(e=>new c(...e?.size??[1,1],e?.soft??.1,e?.power??0))}},vertexShader:`varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:x}),h=new s,v=new a(new f(10,48,32),p);h.add(v);let y=new _(o);l.environment?.dispose?.(),l.environment=y.fromScene(h,0,.1,100).texture,l.environmentIntensity=i.env,y.dispose(),v.geometry.dispose(),p.dispose();for(let t of e.lamps??[])t.removeFromParent();let b=new t(i.key.color,i.key.power),S=new r(...i.fill);b.castShadow=!0,b.shadow.mapSize.set(2048,2048),b.shadow.radius=5,b.shadow.normalBias=.02,b.userData.dir=new m(...i.key.dir).normalize(),l.add(b,b.target,S),e.lamps=[b,b.target,S];let C=(t=e.home.at,n=e.home.tall)=>{b.target.position.copy(Array.isArray(t)?new m(...t):t),b.position.copy(b.target.position).addScaledVector(b.userData.dir,n*3),Object.assign(b.shadow.camera,{left:-n,right:n,top:n,bottom:-n,near:n*.5,far:n*6}),b.shadow.camera.updateProjectionMatrix(),b.shadow.normalBias=n/700,e.wake()};return C(),{key:b,sun:S,reach:C}}function C(t,{y:n=0,shade:r=.16,contact:s=.5,at:c=[0,0],size:f=[10,10],height:m,blur:_=2.4,color:b=`#1d3a78`,live:x=!1,detail:S=512}={}){let C=new p;C.position.set(c[0],n,c[1]),t.scene.add(C);let w=Math.max(...f)*4,T=new a(new l(w,w).rotateX(-Math.PI/2),new u({color:b,opacity:r,depthWrite:!1}));if(T.receiveShadow=!0,T.renderOrder=-2,r&&C.add(T),!s)return{group:C,cast:T,update(){},touch(){}};let E=m??Math.max(...f)*.35,[D,O]=f,k=Math.round(S*Math.min(1,D/O)),A=Math.round(S*Math.min(1,O/D)),j=()=>new o(k,A,{type:i}),M=j(),N=j(),P=new l(D,O).rotateX(Math.PI/2),F=new a(P,new d({map:M.texture,transparent:!0,opacity:s,depthWrite:!1,toneMapped:!1,color:b}));F.scale.y=-1,F.renderOrder=-1,C.add(F);let I=new e(-D/2,D/2,O/2,-O/2,0,E);I.rotation.x=Math.PI/2,C.add(I);let L=new h;L.onBeforeCompile=e=>{e.fragmentShader=e.fragmentShader.replace(/gl_FragColor = vec4\( vec3\( 1\.0 - fragCoordZ \), opacity \);/,`float near = 1. - fragCoordZ; gl_FragColor = vec4(vec3(1.), near * near);`)},Object.assign(L,{depthTest:!1,depthWrite:!1,blending:5,blendEquation:104,blendSrc:201,blendDst:201});let R=new a(P.clone(),null),z=new g(v),B=new g(y);z.depthTest=B.depthTest=!1,R.visible=!1,C.add(R);let V=!0,H=(e,t,n,r,i)=>{R.material=r,r.uniforms.tDiffuse.value=t.texture,r.uniforms[r===z?`h`:`v`].value=i/256,e.setRenderTarget(n),e.render(R,I)};return{group:C,cast:T,view:F,touch:()=>(V=!0,t.wake()),update(e,t){if(!V&&!x)return;V=!1;let n=[],r=t.background,i=e.getClearAlpha();t.traverse(e=>{e.visible&&(e.userData.noContact||e.isLine||e.isSprite||e.isPoints||e===C)&&(n.push(e),e.visible=!1)}),t.background=null,t.overrideMaterial=L,e.setClearAlpha(0),I.updateMatrixWorld(),C.updateMatrixWorld();let a=e.shadowMap.autoUpdate;e.shadowMap.autoUpdate=!1,e.setRenderTarget(M),e.clear(),e.render(t,I),t.overrideMaterial=null,R.visible=!0;for(let t of[_,_*.5,_*.25])H(e,M,N,z,t),H(e,N,M,B,t);R.visible=!1,e.setRenderTarget(null),e.shadowMap.autoUpdate=a,e.setClearAlpha(i),t.background=r;for(let e of n)e.visible=!0}}}export{C as n,S as r,b as t};