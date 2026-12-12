import * as T from './node_modules/three/build/three.module.js'
const V=(...a)=>new T.Vector3(...a),pi=Math.PI,cache=new Map(),pickers=new WeakMap()
let gl,epoch=0
function build(r){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(40,1,.09,370)
 const l=r.lights||{}
 let sun=new T.DirectionalLight(0xffefd4,l.power??2)
 sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-20,right:20,bottom:-20,top:20,near:.1,far:150})
 sun.castShadow=true;sun.shadow.bias=-.00022;sun.shadow.normalBias=.017
 scene.add(sun,sun.target,new T.HemisphereLight(0xf2faff,0xdbc6bb,1.56))
 const rim=new T.DirectionalLight(0xd5eeff,1.3);rim.position.set(-5,3,-3);scene.add(rim)
 let sky=document.createElement('canvas');sky.width=2;sky.height=512
 let c=sky.getContext('2d'),g=c.createLinearGradient(0,0,0,512)
 g.addColorStop(0,'#298dda');g.addColorStop(.35,l.sky||'#92caff');g.addColorStop(.52,l.fog||'#ffffff');c.fillStyle=g;c.fillRect(0,0,2,512)
 let env=new T.CanvasTexture(sky);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace
 scene.background=env;scene.environment=env;scene.environmentIntensity=.36;scene.fog=new T.FogExp2(l.fog||'#fffafa',.0125)
 let body=new T.Group(),groups={body,world:scene},mats={},geo={box:new T.BoxGeometry(),sphere:new T.SphereGeometry(1,32,20),cone:new T.ConeGeometry(1,1,7)}
 scene.add(body)
 for(let [k,p] of Object.entries(r.pivots||{})){let h=groups[k]=new T.Group();body.add(h);h.position.set(...p)}
 for(let [k,[color,roughness=.76,metalness=.04,emissive=0]] of Object.entries(r.materials||{}))mats[k]=new T.MeshStandardMaterial({color,roughness,metalness,emissive,side:T.DoubleSide,flatShading:['pine','fir','rock','leaf','peak'].includes(k)})
 function make(group,g,m,p,s,rot,id){
  let o=new T.Mesh(g,m);group.add(o);o.position.set(...p);if(s)o.scale.set(...s);if(rot)o.rotation.set(...rot)
  o.name=id;o.castShadow=o.receiveShadow=true;return o
 }
 let anim=[],rotor=[],discs=[],fragile=[]
 for(let n of r.nodes){
  let {g,m,p,s,rot,id}=n,geom=geo[g],mat=mats[m]
  if(g==='disc'){
   geom=new T.CircleGeometry(1,90);geom.rotateX(-pi/2)
   mat=new T.MeshBasicMaterial({color:0x433951,side:T.DoubleSide,transparent:true,opacity:.16,depthWrite:false})
  }
  if(g==='mesh'){
   geom=new T.BufferGeometry()
   for(let k of ['position','uv'])geom.setAttribute(k,new T.Float32BufferAttribute(k==='uv'?n.uv:n.pts,k==='uv'?2:3))
   geom.setIndex(n.idx);geom.computeVertexNormals()
   if(n.label){
    let a=document.createElement('canvas');a.width=512;a.height=256
    let c=a.getContext('2d');c.fillStyle='white';c.textAlign='center';c.font='italic 1000 257px Arial';c.fillText(n.label,248,220)
    mat=mat.clone();mat.map=new T.CanvasTexture(a);mat.alphaTest=.35
   }
  }
  if(g==='ring'){geom=new T.RingGeometry(s[0],s[1],96);rot=[-pi/2,0,0];s=null}
  if(g==='tube'){
   let dir=V(...n.b).sub(V(...p))
   geom=new T.CylinderGeometry(s[1],s[0],dir.length(),s[0]>1?72:16)
   geom.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.clone().normalize()))
   p=V(...p).addScaledVector(dir,.5).toArray();s=null
  }
  let o=make(groups[n.group]||body,geom,mat,p,s,rot,id)
  if(g==='disc'){o.castShadow=false;discs.push(o)}
  if(n.group==='main'&&g==='box'){
   o.material=o.material.clone();o.material.transparent=true;rotor.push(o)
  }
  if(n.breakAt)fragile.push([o,n.breakAt]);if(n.keys)anim.push([o,n.keys])
 }
 for(let {grid,heights,m} of r.terrain||[]){
  let n=heights.length-1,geom=new T.PlaneGeometry(n*grid,n*grid,n,n)
  geom.rotateX(-pi/2)
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)geom.attributes.position.setY(j*(n+1)+i,heights[i][j])
  geom.computeVertexNormals();let o=make(scene,geom,mats[m],[0,0,0],null,null,'地面');o.castShadow=false
 }
 let seed=174,rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 let dummy=new T.Object3D()
 function instances(ge,m,data){
 let o=new T.InstancedMesh(ge,mats[m],data.length)
 data.forEach(([x,y,z,w,h,d],i)=>{dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(0,i,0);dummy.updateMatrix();o.setMatrixAt(i,dummy.matrix)})
 scene.add(o);o.receiveShadow=o.castShadow=true;return o
 }
 let grass=[],blades
 if(r.trees){
 for(let m of ['pine','fir'])instances(geo.cone,m,r.trees.filter(t=>t[4]===m).flatMap(([x,y,z,h])=>[0,.3].map(u=>[x,y+h*(.47+u),z,h*(.26-u*.31),h*.8,h*(.26-u*.31)])))
 for(let i=0;i<9500;i++){
 let x=rnd()*66-12,z=rnd()*24-12
 if(Math.hypot(x,z)<6.5||Math.hypot(x-36,z)<6.5)continue
 grass.push([x,.1,z,.047,rnd()*.39+.15,.048])
 }
 blades=instances(geo.cone,'leaf',grass);blades.castShadow=false
 }
 let particles=[],bits=[],char,embers=[],flash=new T.PointLight(0xff600e,0,13)
 scene.add(flash)
 if(r.effects){
 char=make(scene,new T.CircleGeometry(1,28),new T.MeshBasicMaterial({color:0x45252a,transparent:true,opacity:.5,depthWrite:false}),[0,.045,0],[1,1,1],[-pi/2,0,0])
 char.castShadow=false
 for(let i=0;i<(r.effects.embers||0);i++){
 let o=make(scene,geo.box,new T.MeshBasicMaterial({color:i%2?0xffeb74:0xff8435}),[0,0,0],[.04,.05,.33])
 o.castShadow=false
 embers.push([o,rnd()*pi*2,2+rnd()*11,rnd()*8])
 }
 for(let i=0;i<r.effects.smoke;i++){
 let m=new T.MeshStandardMaterial({color:0xffcb78,transparent:true,flatShading:true,depthWrite:false})
 let o=make(scene,new T.IcosahedronGeometry(1,1),m,[0,0,0]);o.castShadow=false
 particles.push([o,rnd(),rnd(),rnd()])
 }
 for(let i=0;i<r.effects.shards;i++){
 let o=make(scene,geo.box,mats[['plum','gold','iron','violet'][i%4]],[0,0,0],[.24+rnd()*.67,.09+rnd()*.17,.33],null,'碎片')
 bits.push([o,rnd()*6.28,rnd(),rnd()])
 }
 }
 function sample(keys,t){
 let i=keys.findIndex(k=>k[0]>=t)
 if(i<=0)return keys[i<0?keys.length-1:0].slice(1)
 let a=keys[i-1],b=keys[i],u=(t-a[0])/(b[0]-a[0])
 u=u*u*(3-2*u)
 return b.slice(1).map((n,j)=>a[j+1]*(1-u)+n*u)
 }
 function update(view){
 let {pose,fx={},f}=view.frame,t=f?.t||0
 if(!pose)return
 body.position.set(...pose.p);body.rotation.set(...pose.rot,'YXZ')
 for(let o of discs)o.material.opacity=pose.rpm*.15
 for(let o of rotor){o.material.opacity=1-.66*pose.rpm;o.visible=true;o.castShadow=true}
 for(let [o,limit] of fragile)o.visible=!pose.hit||pose.energy<limit
 if(groups.main)groups.main.rotation.y=pose.spin
 if(groups.rear)groups.rear.rotation.z=pose.spin*3
 for(let [o,keys] of anim)o.position.set(...sample(keys,t))
 let at=body.position.clone(),emitter=fx.emitter?V(...fx.emitter):at,fxTime=fx.t??t
 sun.target.position.copy(at);sun.position.copy(at).add(V(...(l.sun||[25,45,25])))
 if(blades&&fx.dust>0||blades&&blades.userData.bent){
 blades.userData.bent=fx.dust>0
 grass.forEach(([x,y,z,w,h,d],i)=>{
 let a=x-emitter.x,b=z-emitter.z,u=fx.dust*Math.max(0,1-Math.hypot(a,b)/11)
 dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(b*.22*u,0,-a*.22*u);dummy.updateMatrix();blades.setMatrixAt(i,dummy.matrix)
 });blades.instanceMatrix.needsUpdate=true
 }
 let age=fx.age??-1,origin=fx.impact||[0,0,0],[vx,vy,vz,direction,roll]=fx.strike||[0,0,0,0,0]
 if(char){
 char.visible=age>0;char.position.set(origin[0],origin[1]+.05,origin[2]);char.scale.set(Math.min(3,age*5),Math.min(2.6,age*5),1)
 }
 embers.forEach(([o,angle,speed,vy])=>{
 let up=1+age*(vy-7*age)
 o.visible=age>=0&&up>0
 if(o.visible){
 let x=Math.sin(angle+direction)*speed+vx*.35,z=Math.cos(angle+direction)*speed+vz*.35
 o.position.set(origin[0]+x*age,origin[1]+up,origin[2]+z*age)
 o.lookAt(o.position.clone().add(V(x,vy-14*age,z)))
 }
 })
 flash.intensity=age>=0?Math.max(0,1-age)*185:0;flash.position.set(...origin);flash.position.y+=2
 bits.forEach(([o,a,b,c])=>{
 o.visible=age>=0
 if(o.visible){
 let speed=(3+c*8)*Math.min(1.3,fx.energy/8),u=Math.min(age,1.85),s=(1-Math.exp(-u*2))*speed
 let height=.14+Math.max(0,1+u*(4+6*b)-8*u*u)+Math.max(0,Math.sin(u*13)*(.92-u*.5))
 let dx=Math.cos(a+direction)*s+vx*(1-Math.exp(-u*2))*.29,dz=Math.sin(a+direction)*s+vz*(1-Math.exp(-u*2))*.29
 o.position.set(origin[0]+dx,origin[1]+height,origin[2]+dz)
 let spin=u*(1-u/3.7)
 o.rotation.set(spin*(7+roll),a+spin*b*12,spin*c*13)
 }})
 particles.forEach(([o,a,b,c],i)=>{
 let fire=age>=0&&i%3===0,smoke=fx.smoke>0&&i%3!==1,u=(fxTime*.87+b)%1,dir=a*2*pi,m=o.material
 let sz=0;m.emissive.set(0);o.visible=true
 if(fire&&age<2.6){
 let duration=1.3+b*1.3,k=age/duration
 sz=(.5+c*1.9)*Math.max(0,1-k)*Math.min(1,age*9)
 o.position.set(origin[0]+Math.sin(dir)*age*3,origin[1]+.9+b*age*4,origin[2]+Math.cos(dir)*age*3)
 m.color.set(0xff4400);m.emissive.set(k<.35?(i%2?0xff8d1f:0xffdb40):0xf33804);m.opacity=.83
 }else if(smoke){
 let y=(age<0?3:age>2.5?5:8)*u
 sz=(.18+u*.84)*(age<0?.8:1.83)*Math.min(1,fx.smoke*3)
 o.position.copy(emitter).add(V(-.83-u*2+Math.cos(dir)*u,1+y,Math.sin(dir)*u+(fx.wind||0)*u*.25))
 m.color.set(i%2?0x484256:0x605964);m.opacity=(1-u)*Math.min(1,Math.max(.24,4.6-age))*.85
 }else if(fx.dust>0||age>=0&&age<3){
 let spread=age<0?u*7+1:age*(2+b*3)
 o.position.set(emitter.x+Math.cos(dir)*spread,(age<0?0:origin[1])+.32+c*1.4,emitter.z+Math.sin(dir)*spread)
 m.color.set(0xe4b579);m.opacity=age<0?(1-u)*fx.dust*.36:.55*(1-age/3)
 sz=age<0?.22+u*1.25:age*.66+.5
 }
 o.visible=sz>.001;o.scale.setScalar(sz);o.rotation.set(a+fxTime,b+fxTime,c)
 })
 let delta=V(...sample(r.camera,t))
 if(view.cam==='跟随')delta=V(-10,5,12).applyAxisAngle(V(0,1,0),f.yaw)
 if(view.cam==='自由')delta=V().setFromSphericalCoords(view.dist,Math.PI/2-view.tilt,view.yaw)
 if(r.flight)at.add(V(-.68,0,0).applyAxisAngle(V(0,1,0),f.yaw))
 cam.position.copy(at).addScaledVector(delta,Math.max(.79,1.47/cam.aspect));cam.lookAt(at);cam.updateProjectionMatrix()
 }
 return {scene,cam,update,body}
}
export function draw(canvas,r,view){
 if(!view.frame?.pose||!r||!canvas.clientWidth||!canvas.clientHeight)return
 if(cache.has(r))cache.get(r).last=performance.now()
 let w=canvas.clientWidth,h=canvas.clientHeight,tag=[w,h,epoch,view.frame.seq,view.cam,view.yaw,view.tilt,view.dist,view.key].join()
 if(canvas.tag===tag&&canvas.res===r)return
 if(!gl){
 gl=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
 gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap
 gl.domElement.addEventListener('webglcontextrestored',()=>epoch++)
 }
 let world=cache.get(r)
 if(!world)cache.set(r,world=build(r));world.last=performance.now()
 let {scene,cam,update,body}=world
 cam.aspect=w/h;update(view)
 gl.setSize(w,h,false);gl.render(scene,cam)
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 canvas.getContext('2d').drawImage(gl.domElement,0,0)
 canvas.tag=tag;canvas.res=r
 pickers.set(canvas,()=>{cam.aspect=w/h;update(view);return {cam,scene,body}})
}
export function pick(canvas,x,y){
 if(!pickers.has(canvas))return {}
 let {cam,scene,body}=pickers.get(canvas)(),ray=new T.Raycaster()
 ray.setFromCamera({x:x*2-1,y:1-y*2},cam)
 let hit=ray.intersectObjects(scene.children,true).find(h=>h.object.name&&h.object.visible&&h.object.material.opacity>.25)
 if(!hit)return {}
 let dir=hit.point.sub(body.position)
 return {value:hit.object.name,heading:['地面','停机坪 1','停机坪 2'].includes(hit.object.name)?Math.round(Math.atan2(-dir.z,dir.x)*180/pi):null}
}

// 保留最近露出的场景。释放 GPU 资源不会清空各显示区的二维帧缓冲。
setInterval(()=>{
 for(let [r,world] of cache)if(performance.now()-world.last>6500){
 let scene=world.scene
 scene.traverse(o=>{
 o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose()
 o.shadow?.dispose()
 if(o.isInstancedMesh)o.dispose()
 })
 scene.environment?.dispose()
 cache.delete(r)
 }
},4000)
