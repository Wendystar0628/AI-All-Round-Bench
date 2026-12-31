const V=T.Vector3,M=T.Matrix4,PI=Math.PI,rad=PI/180
const vec=a=>new V().fromArray(a), f32=s=>new Float32Array(bytes(s).buffer)
const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
renderer.setPixelRatio(Math.min(1.6,window.devicePixelRatio||1))
renderer.outputColorSpace=T.SRGBColorSpace
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=1.04
renderer.localClippingEnabled=false
const canvas=renderer.domElement
el('view').appendChild(canvas)
const scene=new T.Scene()
const camera=new T.OrthographicCamera(-1,1,1,-1,.05,40000)
camera.up.set(0,0,1)
const ctrl=new OrbitControls(camera,canvas)
ctrl.enableDamping=false
ctrl.zoomToCursor=true;ctrl.minZoom=.04;ctrl.maxZoom=180
const query=new URLSearchParams(location.search)
const views=[
 ['whole','整体',null,[.53,-1,.32],0,null],
 ['front','正视',null,[0,-1,0],0,null],
 ['end','右视',null,[1,0,0],0,null],
 ['top','俯视',null,[0,-.001,1],0,null],
 ['section','剖切',null,[.38,-1,.27],0,null],
 ['rear','后视',null,[-.7,1,.47],0,null]
]
let mode=0,vheight=0,box=null,bound=null,sliced=false
let playing=false,t=0,timeLast=null,seq,total=0,activeSelection=null
let dirty=true,posed=true
const hidden=new Set()
const bounds=new T.Box3(...data.bounds.map(vec))
function illuminate(){
  const width=768,height=384,buffer=new Float32Array(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4,u=x/width,v=y/height
    let g=.15+.48*v
    const panel=(l,r,b,t)=>u>l&&u<r&&v>b&&v<t
    if(panel(.06,.19,.51,.79)||panel(.47,.51,.57,.87)||panel(.60,.85,.68,.77))g+=3.7
    if(panel(.15,.33,.26,.31)||panel(.72,.78,.27,.59)||panel(.9,.94,.4,.84))g+=1.32
    if(panel(.43,.61,.18,.48)||panel(.01,.99,.41,.435))g*=.09
    buffer[i]=g;buffer[i+1]=g*1.04;buffer[i+2]=g*1.07;buffer[i+3]=1
  }
  const texture=new T.DataTexture(buffer,width,height,T.RGBAFormat,T.FloatType)
  texture.mapping=T.EquirectangularReflectionMapping;texture.needsUpdate=true
  const generator=new T.PMREMGenerator(renderer)
  scene.environment=generator.fromEquirectangular(texture).texture
  scene.environmentIntensity=.68
  texture.dispose();generator.dispose()
  scene.add(new T.HemisphereLight(0xf4fbff,0x607075,.8))
  function lamp(pos,color,pow){
    const light=new T.DirectionalLight(color,pow)
    light.position.fromArray(pos);scene.add(light);return light
  }
  const center=bounds.getCenter(new V())
  const radius=Math.max(20,bounds.getSize(new V()).length()*.6)
  const key=lamp([1,-1,2],0xfff6e8,2.25)
  key.target.position.copy(center);scene.add(key.target)
  key.position.normalize().multiplyScalar(radius*2).add(center)
  key.castShadow=true;key.shadow.mapSize.set(2048,2048)
  Object.assign(key.shadow.camera,{near:radius*.1,far:radius*4,left:-radius,right:radius,top:radius,bottom:-radius});key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.00009;key.shadow.normalBias=radius*.001;key.shadow.radius=3;key.shadow.intensity=.82
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
  lamp([-1,1,1],0xe1f2ff,2.4);lamp([-.8,-.6,.17],0xd7e9ff,.68)
}
illuminate()
const steel=['steel','dark','silver','brass','bronze','tool','copper','spring']
const materials=new Map()
function finish(mat){
  if(!materials.has(mat)){
    const isMetal=steel.includes(mat)
    const g=new T.MeshStandardMaterial({color:'#'+data.finishes[mat],
      roughness:isMetal?(mat==='brass'?.22:.28):.39,metalness:isMetal?.81:.31,side:T.DoubleSide,flatShading:false})
    materials.set(mat,g)
  }return materials.get(mat)
}
const meshes=data.meshes.map(row=>{
  const [v,n,i,s]=row,geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.BufferAttribute(f32(v),3))
  geom.setAttribute('normal',new T.BufferAttribute(new Int8Array(bytes(n).buffer),3,true))
  geom.setIndex(new T.BufferAttribute(new (s?Uint16Array:Uint32Array)(bytes(i).buffer),1))
  geom.computeBoundingBox();geom.computeBoundingSphere()
  return geom
})
function base(p,r){
  return new M().makeRotationFromEuler(new T.Euler(r[0]*rad,r[1]*rad,r[2]*rad,'ZYX')).setPosition(...p)
}
const root={world:new M()},lookup=new Map([['world',root]])
const bodies=data.bodies.map(([id,parent,p,r,j])=>{
  const body={id,base:base(p,r),parent:lookup.get(parent)||root,world:new M(),j}
  lookup.set(id,body);return body
})
const grouped=new Map(),models=[]
for(const [id,b,ix,mat,p,r] of data.items){
  const key=ix+':'+mat
  const body=lookup.get(b)||root
  const model={id,owner:b,body,geom:meshes[ix],mat,local:base(p,r),world:new M()}
  if(!grouped.has(key))grouped.set(key,[])
  grouped.get(key).push(model);models.push(model)
}
const batches=[]
for(const rows of grouped.values()){
  const mesh=new T.InstancedMesh(rows[0].geom,finish(rows[0].mat),rows.length)
  mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.userData.list=[];scene.add(mesh);batches.push({mesh,rows})
}
const ground=document.createElement('canvas');ground.width=512;ground.height=192
const gc=ground.getContext('2d')
gc.scale(1,192/512);const gd=gc.createRadialGradient(256,256,30,256,256,250)
gd.addColorStop(0,'#0e2a32aa');gd.addColorStop(.55,'#18333ccc');gd.addColorStop(1,'#253f4900')
gc.fillStyle=gd;gc.fillRect(0,0,512,512)
const shadow=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:new T.CanvasTexture(ground),transparent:true,opacity:.45,depthWrite:false}))
scene.add(shadow)
function change(n){
  if(n<0||n>=data.history.length)return
  t=0;seq=data.history[n];total=seq.size-1
  for(const b of bodies){
    b.q=Object.hasOwn(seq.q,b.id)?f32(seq.q[b.id]):null
    b.frames=Object.hasOwn(seq.poses||{},b.id)?f32(seq.poses[b.id]):null
  }
  seq.values=f32(seq.inputs)
  el('route').value=String(n)
  el('marks').replaceChildren()
  for(const [j,at] of seq.stops.entries()){
    if(!at||at>=total)continue
    const m=document.createElement('i')
    m.style.left=(100*at/total)+'%';m.title='转折点 '+j
    el('marks').appendChild(m)
  }
  const count=seq.issues.length,broken=seq.detached.length
  el('warnings').hidden=!(count||broken)
  el('warnings').textContent='检查提示 '+count+' · 未接通 '+broken
  el('details').hidden=true
  el('details').textContent=seq.issues.slice(0,50).map(x=>x.id+'   '+x.message).join('\n')+(broken?'\n未接通  '+seq.detached.slice(0,20).join('、'):'')
  posed=dirty=true;pause()
}
function lerp(arr,i,j,w){return arr[i]+(arr[j]-arr[i])*w}
function putMesh(m,M){m.matrix.copy(M);m.matrixWorldNeedsUpdate=true}
const m0=new M(),mb=new M(),testV=new V()
const rodA=new M(),rodB=new M(),rotA=new T.Quaternion(),rotB=new T.Quaternion()
const posA=new V(),posB=new V()
function rodPose(a,i,k,f){
  rodA.fromArray(a,i*16).transpose()
  if(!f)return rodA
  rodB.fromArray(a,k*16).transpose()
  posA.setFromMatrixPosition(rodA).lerp(posB.setFromMatrixPosition(rodB),f)
  rotA.setFromRotationMatrix(rodA).slerp(rotB.setFromRotationMatrix(rodB),f)
  return rodA.makeRotationFromQuaternion(rotA).setPosition(posA)
}
function pose(){
  const i=Math.floor(t),k=Math.min(total,i+1),f=t-i
  for(const b of bodies){
    if(b.frames){
      b.world.multiplyMatrices(b.parent.world,rodPose(b.frames,i,k,f))
      continue
    }
    b.world.multiplyMatrices(b.parent.world,b.base)
    if(!b.q)continue
    const v=lerp(b.q,i,k,f)
    switch(b.j){
      case 'rx':m0.makeRotationX(v*rad);break;case 'ry':m0.makeRotationY(v*rad);break;case 'rz':m0.makeRotationZ(v*rad);break;
      case 'tx':m0.makeTranslation(v,0,0);break;case 'ty':m0.makeTranslation(0,v,0);break;case 'tz':m0.makeTranslation(0,0,v);break;
      default:continue
    }
    b.world.multiply(m0)
  }
  for(const {mesh,rows} of batches){
    let count=0;const list=mesh.userData.list
    for(const row of rows){
      row.world.multiplyMatrices(row.body.world,row.local)
      if(hidden.has(row.id))continue
      if(box){
        const sph=row.geom.boundingSphere
        testV.copy(sph.center).applyMatrix4(row.world)
        if(box.distanceToPoint(testV)>sph.radius)continue
      }
      list[count]=row;mesh.setMatrixAt(count++,row.world)
    }
    mesh.count=list.length=count;mesh.visible=count>0;mesh.instanceMatrix.needsUpdate=true
    mesh.boundingSphere=null
  }
  if(activeSelection)putMesh(mark,activeSelection.world)
  const pct=t/total,reading=n=>lerp(seq.values,i*3+n,k*3+n,f).toFixed(1)
  el('input').textContent='输入 A '+reading(0)+'°    ·    B '+reading(1)+' mm    ·    C '+reading(2)+' mm'
  el('frame').textContent=(100*pct).toFixed(1)+'%'
  el('seek').style.setProperty('--filled',(100*pct)+'%')
  el('seek').value=10000*pct
  el('state').textContent='实体 '+data.n.parts+'　活动副 '+data.n.movable
  el('progress').textContent='帧 '+i+' / '+total
  dirty=true;posed=false
}
function resize(){
  const w=innerWidth,h=innerHeight
  renderer.setSize(w,h,false)
  const top=document.querySelector('header').offsetHeight,bt=document.querySelector('footer').offsetHeight
  const available=Math.max(.28,(h-top-bt)/h)
  const extent=Math.max(vheight/available,!views[mode][2]?bound.x*h/w:0)
  camera.top=extent/2;camera.bottom=-extent/2;camera.left=-extent*w/h/2;camera.right=-camera.left;camera.updateProjectionMatrix();dirty=true
}
const directions=[new V(1,0,0),new V(0,1,0),new V(0,0,1)]
function setPlanes(){
  const planes=[]
  if(box)for(let i=0;i<3;i++){
    const n=directions[i]
    planes.push(new T.Plane(n,-box.min.getComponent(i)),new T.Plane(n.clone().negate(),box.max.getComponent(i)))
  }
  if(sliced){
    const n=camera.getWorldDirection(new V())
    planes.push(new T.Plane(n,-n.dot(ctrl.target)+Number(el('depth').value)*.01*vheight))
  }
  renderer.clippingPlanes=planes;el('slice').hidden=!sliced
  el('clip').setAttribute('aria-pressed',sliced?'true':'false');dirty=true
}
function preset(i,restore=true){
  mode=i
  if(restore){hidden.clear();selectPart(null);sliced=i===4;el('depth').value=0}
  const [,name,loc,dir,height,bounds]=views[i]
  const bb=new T.Box3(...data.bounds.map(vec))
  box=bounds?new T.Box3(vec(bounds.slice(0,3)),vec(bounds.slice(3))):null
  const center=loc?vec(loc):bb.getCenter(new V())
  const d=vec(dir).normalize()
  ctrl.target.copy(center);camera.position.copy(center).addScaledVector(d,5000)
  camera.up.set(0,0,1);camera.zoom=1;camera.lookAt(center);ctrl.update()
  const dim=bb.getSize(new V())
  const ax=new V().setFromMatrixColumn(camera.matrix,0),ay=new V().setFromMatrixColumn(camera.matrix,1)
  const proj=a=>Math.abs(dim.x*a.x)+Math.abs(dim.y*a.y)+Math.abs(dim.z*a.z)
  const boundMesh=new T.Box3()
  const viewMatrix=camera.matrixWorldInverse.clone()
  if(!loc){
    const clip=new T.Box3()
    for(const x of models)boundMesh.union(clip.copy(x.geom.boundingBox).applyMatrix4(mb.multiplyMatrices(viewMatrix,x.world)))
    if(!boundMesh.isEmpty()){
      const shift=boundMesh.getCenter(new V())
      center.addScaledVector(ax,shift.x).addScaledVector(ay,shift.y)
      ctrl.target.copy(center);camera.position.copy(center).addScaledVector(d,5000);ctrl.update()
    }
  }
  bound=boundMesh.isEmpty()?new V(proj(ax),proj(ay),0):boundMesh.getSize(new V())
  bound.x=Math.max(bound.x*1.095,30)
  vheight=height||Math.max(30,bound.y*1.115)
  shadow.visible=i===0&&models.length>0
  if(shadow.visible){bb.getCenter(shadow.position);shadow.position.z=bb.min.z-dim.z*.001;shadow.scale.set(dim.x*1.32,dim.y*1.28,1)}
  el('angles').querySelectorAll('button').forEach((b,j)=>{b.classList.toggle('on',i===j);b.setAttribute('aria-pressed',String(i===j))})
  resize();setPlanes();posed=dirty=true
}
function reveal(){
  document.body.classList.toggle('clean')
  resize()
}
function pause(){
  playing=false;timeLast=null;el('play').setAttribute('aria-label','播放');el('play').querySelector('path').setAttribute('d','M6 3v18l15-9z')
}
function play(){
  if(!models.length)return
  if(playing){pause();return}
  if(t>=total)t=0
  playing=true;timeLast=null;el('play').setAttribute('aria-label','暂停')
  el('play').querySelector('path').setAttribute('d','M6 4h4v16H6zM14 4h4v16h-4z')
}
function seek(x){pause();t=Math.max(0,Math.min(total,x));posed=dirty=true}
function step(i){seek(i<0?Math.ceil(t-.00001)-1:Math.floor(t+.00001)+1)}
const mark=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:0xff9c31,transparent:true,opacity:.72,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
mark.matrixAutoUpdate=false;mark.visible=false;scene.add(mark)
function selectPart(row){
  activeSelection=row;mark.visible=!!row;el('part').hidden=!row
  if(row){mark.geometry=row.geom;putMesh(mark,row.world);el('part').querySelector('span').textContent=row.id+'  /  '+row.owner}
  dirty=true
}
const pick=new T.Raycaster()
let down=null
canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]})
canvas.addEventListener('pointerup',e=>{
  if(!down||e.button!==0||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5||document.body.classList.contains('clean'))return
  pick.setFromCamera(new T.Vector2(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight),camera)
  const hit=pick.intersectObjects(batches.filter(b=>b.mesh.visible).map(b=>b.mesh),false)
    .find(h=>renderer.clippingPlanes.every(p=>p.distanceToPoint(h.point)>-.01))
  selectPart(hit?hit.object.userData.list[hit.instanceId]:null)
})
el('focus').onclick=()=>{
  if(!activeSelection)return
  const b=activeSelection.geom.boundingSphere
  const step=b.center.clone().applyMatrix4(activeSelection.world).sub(ctrl.target)
  ctrl.target.add(step);camera.position.add(step)
  camera.zoom=Math.max(.1,Math.min(140,vheight/(Math.max(b.radius,6)*3.3)))
  camera.updateProjectionMatrix();ctrl.update();setPlanes()
}
el('hide').onclick=()=>{if(activeSelection)hidden.add(activeSelection.id);selectPart(null);posed=true}
el('clear').onclick=()=>selectPart(null)
el('clip').onclick=()=>{sliced=!sliced;setPlanes()}
el('depth').oninput=()=>setPlanes()
el('clean').onclick=reveal
el('reset').onclick=()=>preset(mode)
el('prev').onclick=()=>step(-1);el('next').onclick=()=>step(1)
el('play').onclick=play;el('seek').oninput=e=>seek(Number(e.target.value)*total/10000)
el('route').onchange=e=>change(Number(e.target.value))
el('warnings').onclick=()=>{el('details').hidden=!el('details').hidden}
el('note').textContent='拖动旋转　右键平移　滚轮缩放　点击选件　H 隐藏界面'
el('source').textContent=data.label;el('source').title=data.label+'   '+data.n.parts+' 件 · '+data.n.movable+' 个活动副\n'+data.source
document.title=data.label+' · 三维装配回放'
for(const [i,v] of views.entries()){
  const b=document.createElement('button');b.textContent=v[1];b.onclick=()=>preset(i);b.title=v[1]+'  ('+(i+1)+')'
  el('angles').appendChild(b)
}
for(const [i,path] of data.history.entries()){
  const o=document.createElement('option');o.value=i;o.textContent=path.name;el('route').appendChild(o)
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey)return
  if(e.target.tagName==='SELECT'&&['ArrowDown','ArrowUp',' '].includes(e.key))return
  const k=e.key.toLowerCase()
  if(k===' '){e.preventDefault();play()}
  if(k==='h'||(k==='escape'&&document.body.classList.contains('clean')))reveal()
  if(k==='r')preset(mode)
  if(k==='c'){sliced=!sliced;setPlanes()}
  if(k==='arrowright'||k==='arrowleft'){e.preventDefault();step(k==='arrowright'?1:-1)}
  if(k==='escape'){selectPart(null);el('details').hidden=true}
  if(/^[1-9]$/.test(k)&&Number(k)<=views.length)preset(Number(k)-1)
})
window.addEventListener('resize',resize)
ctrl.addEventListener('change',()=>{dirty=true;if(sliced)setPlanes()})
// Orthographic, millimetre-scaled depth obscurance for the inside of the
// assembly. Sample both sides of a line so a tilted plane doesn't darken.
const off=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:true,samples:4})
off.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
const compos=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,1)
const ao=new T.ShaderMaterial({
 uniforms:{img:{value:off.texture},zbuf:{value:off.depthTexture},unit:{value:1},stepUV:{value:new T.Vector2()}},
 vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:`varying vec2 tex;
 uniform sampler2D img,zbuf;
 uniform float unit;
 uniform vec2 stepUV;
 float z(vec2 uv){return texture2D(zbuf,uv).r*39999.95;}
 void main(){
  vec4 base=texture2D(img,tex);
  float here=z(tex);
  float occ=0.;
  if(here<39998. && base.a>.05){
   float angle=fract(sin(dot(gl_FragCoord.xy,vec2(11.7,73.3)))*2019.13)*3.14159;
   for(int i=0;i<14;i++){
    float r=1.4+float(i)*1.35;
    float a=angle+float(i)*2.4;
    vec2 off=vec2(cos(a),sin(a))*r*stepUV;
    float f=max(here-z(tex+off),here-z(tex-off));
    float b=min(here-z(tex+off),here-z(tex-off));
    float reach=unit*(r+1.);
    float u=smoothstep(.04,1.4,(f+min(0.,b))/reach);
    float v=smoothstep(.2,1.9,f/reach);
    occ+=max(.36*v,u)*(1.-smoothstep(2.,8.,f/reach));
   }
   base.rgb*=max(.19,1.-1.38*occ/14.);
  }
  gl_FragColor=base;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
 depthTest:false,depthWrite:false,transparent:true,premultipliedAlpha:true
})
const quad=new T.Mesh(new T.PlaneGeometry(2,2),ao)
quad.frustumCulled=false;compos.add(quad)
const full=renderer.capabilities.isWebGL2&&!!renderer.extensions.has('EXT_color_buffer_float')&&!query.has('lite')
const draw=()=>{
  if(!full){renderer.render(scene,camera);return}
  const w=canvas.width,h=canvas.height
  if(w!==off.width||h!==off.height)off.setSize(w,h)
  ao.uniforms.stepUV.value.set(1/w,1/h)
  ao.uniforms.unit.value=(camera.top-camera.bottom)/h/camera.zoom
  renderer.setRenderTarget(off);renderer.render(scene,camera)
  renderer.setRenderTarget(null);renderer.render(compos,flat)
}
function paint(){if(posed)pose();if(dirty){draw();dirty=false}}
function animate(now){
  if(playing){
    const advance=(now-(timeLast??now))*.001
    t=Math.min(total,t+Math.min(.15,advance)*Number(el('rate').value)*30)
    timeLast=now;posed=true
    if(t>=total)pause()
  }
  paint();requestAnimationFrame(animate)
}
const pathIndex=data.history.findIndex(e=>e.id===query.get('route'))
change(Math.max(0,pathIndex));pose()
preset(Math.max(0,views.findIndex(v=>v[0]===query.get('view'))))
if(query.has('clean'))reveal()
if(query.has('slice')){sliced=true;el('depth').value=Number(query.get('slice'));setPlanes()}
if(query.has('pos'))seek(Number(query.get('pos'))*total)
if(query.has('frame'))seek(Number(query.get('frame')))
if(!models.length){
  el('empty').hidden=false;el('empty').textContent='当前文件没有可显示的实体'
  el('play').disabled=true
}
paint();el('loading').hidden=true
window.captureView={ready:true,seek:x=>{seek(x*total);paint()},frame:x=>{seek(x);paint()},preset:i=>{preset(i);paint()},route:n=>{change(n);paint()},get readout(){return {t,total,active:playing,route:seq.id,items:data.n.parts,drew:renderer.info.render.triangles}}}
requestAnimationFrame(animate)
