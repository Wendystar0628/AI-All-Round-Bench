export function dynamics(){
 // 由实际几何构造高度查询，按 8 m 单元对静态碰撞体分区。
 function collision(res){
   let grid={},count=0
   function add(item){
     let [x,z,y,w,d=w]=item
     if(!Number.isFinite(x+z+y+w+d)||Math.max(w,d)>256)throw Error('无效碰撞体')
     for(let i=Math.floor((x-w)/8);i<=Math.floor((x+w)/8);i++)
       for(let j=Math.floor((z-d)/8);j<=Math.floor((z+d)/8);j++)
         (grid[i+','+j]??=[]).push(item)
     count++
   }
   for(let b of res.blocks||[])add(b)
   for(let n of res.nodes)if(n.group==='world'&&n.solid!==false){
     let [x,y,z]=n.p,[w,h,d]=n.s||[1,1,1]
     if(n.g==='box')add([x,z,y+h/2,w/2,d/2])
     if(n.g==='tube'&&n.b)add([x,z,Math.max(y,n.b[1]),Math.max(w,h)])
     if(n.g==='sphere'&&n.solid)add([x,z,y+h,w])
   }
   for(let [x,y,z,h] of res.trees||[])add([x,z,y+h*1.17,h*.23])
   return {terrain:res.terrain,grid,count,damage:res.damage||{}}
 }
 function ground(map,x,z){
  let y=0
  for(let {grid,heights:h} of map.terrain||[]){
    let u=x/grid+(h.length-1)/2,v=z/grid+(h.length-1)/2,i=Math.floor(u),j=Math.floor(v)
    if(h[i+1]?.[j+1]!=null&&i>=0&&j>=0){let a=u-i,b=v-j;y=(1-a)*(1-b)*h[i][j]+a*(1-b)*h[i+1][j]+(1-a)*b*h[i][j+1]+a*b*h[i+1][j+1]}
  }
  for(let [a,b,c,d,e] of map.grid?.[Math.floor(x/8)+','+Math.floor(z/8)]||map.blocks||[])if(e?Math.abs(x-a)<=d&&Math.abs(z-b)<=e:(x-a)**2+(z-b)**2<d*d)y=Math.max(y,c)
  return y
 }
 function initial(){return {x:0,y:1.64,z:0,vx:0,vy:0,vz:0,t:0,roll:0,pitch:0,yaw:0,dr:0,dp:0,rot:0,rpm:0,wind:0,heading:0,target:8}}
 function advance(f,c,map){
  let dt=.02,k={...f},cl=(x,a)=>Math.min(a,Math.max(-a,x))
  k.t=+(f.t+dt).toFixed(2)
  k.rpm=Math.max(0,Math.min(1,f.rpm+dt*(f.hit?-.75:f.fault?-.53:.56)))
  k.rot+=dt*k.rpm*32
  if(k.hit){
   let u=k.t-k.hit
   k.x+=dt*k.vx;k.z+=dt*k.vz;k.vx*=.94;k.vz*=.94
   k.roll+=((k.rest??1.44)-k.roll)*.085;k.pitch*=.94;k.vy=0
   k.y=ground(map,k.x,k.z)+1.06+.52*Math.exp(-u*3)+Math.abs(Math.sin(u*8))*Math.min(.93,k.energy*.08)*Math.exp(-u*2.4)
   return k
  }
  let fail=f.fault?Math.min(1,(k.t-f.fault)*1.35):0
  let airborne=f.y>ground(map,f.x,f.z)+1.53
  k.dr+=dt*(5*f.roll+cl(c.bank||0,10)+.36+.24*Math.sin(5*f.t)+f.wind*.27+fail*6-.62*f.dr)
  k.dp+=dt*(4*f.pitch+cl(c.tilt||0,9)+.14+.15*Math.sin(7*f.t)+fail*2-.64*f.dp)
  k.roll+=dt*k.dr;k.pitch+=dt*k.dp;k.yaw+=dt*((c.turn||0)+fail*1.97)
  let force=Math.min(22,Math.max(0,c.lift||0))*k.rpm
  k.vy+=dt*(force*Math.cos(k.roll)*Math.cos(k.pitch)-9.8-.22*k.vy)
  k.vx+=dt*(force*Math.sin(k.pitch)*Math.cos(k.yaw)-.18*k.vx)
  k.vz+=dt*(force*(Math.sin(k.roll)-Math.sin(k.pitch)*Math.sin(k.yaw))+f.wind*.43-.35*k.vz)
  k.x+=k.vx*dt;k.y+=k.vy*dt;k.z+=k.vz*dt
  let floor=ground(map,k.x,k.z)
  k.grounded=false
  let wall=floor>f.y-.56&&airborne
  if(k.y<floor+1.49||airborne&&Math.abs(k.roll)>1.2&&k.y<floor+2.9){
    k.energy=Math.hypot(k.vx,k.vy,k.vz)
    if(airborne&&(wall||k.vy< -3.4||Math.abs(k.roll)>.59||k.energy>9)){
     k.strike=[k.vx,k.vy,k.vz,k.yaw,k.roll];if(wall){k.x=f.x;k.z=f.z;k.vx*=-.28;k.vz*=-.28;floor=ground(map,f.x,f.z)}
     k.hit=k.t;k.impact=[k.x,floor,k.z];k.y=wall?f.y:floor+1.58
     k.energy+=Math.min(3,Math.abs(k.dr)*.25);k.rest=Math.sign(k.roll||1)*(1.15+Math.min(.35,k.energy*.03))
     k.damage=Object.keys(map.damage||{}).filter(id=>k.energy>=map.damage[id])
    }
    else{k.grounded=true;k.y=floor+1.49;k.vy=0;k.roll*=.7;k.dr*=.66;k.pitch*=.7;k.dp*=.66;k.vx*=.86;k.vz*=.86}
  }
  return k
 }
 return {ground,initial,advance,collision}
}
export function pilot(f){
 // 总距、横滚、俯仰、偏航；第二停机坪中心 (36,0)
 let height=f.target, dest=f.destination??36
 let goal=Math.max(-.28,Math.min(.32,(dest-f.x)*.063-f.vx*.31))
 let bank=Math.max(-.24,Math.min(.24,-.09*f.z-.15*f.vz-f.wind*.043))
 return {lift:9.8+(height-f.y)*3.5-f.vy*3.1+5*(f.pitch*f.pitch+f.roll*f.roll),
 bank:-28*(f.roll-bank)-7*f.dr-.36,tilt:-26*(f.pitch-goal)-7*f.dp-.14,turn:2*(f.heading*Math.PI/180-f.yaw)}
}
export function record(map){
 let {initial,advance,collision}=dynamics(),f=initial(),control=[];map=collision(map)
 for(let i=0;i<750;i++){
  let x={...f,target:f.t<1.86?1.64:9,heading:f.t>4?19:0}
  if(f.t>=8&&!x.fault)x.fault=f.t
  let c=pilot(x)
  if(f.t<1.86)c={lift:5}
  if(x.fault)c={lift:10,bank:-x.roll*3,tilt:-x.pitch*4}
  control.push([i/50,{cmd:c,input:{target:x.target,heading:x.heading,fault:x.fault}}]);f=advance(x,c,map)
 }
 return {initial:initial(),control,step:0.02}
}
export function controller(os,v,e){
 let f=os.sensor()
 if(!f)return
 let c=pilot(f)
 os.actuate(c)
 v.last=f.t
}
export function physics(os,v,e){
 let {advance}=dynamics()
 if(!v.last)v.last=os.time()
 let msgs=[e];while(os.inbox())msgs.push(os.receive())
 for(let m of msgs)if(m.cmd||m.input)v.pending.push(m)
 let frames=[],events=[],steps=0
 while(v.last+20<=os.time()+.001&&steps++<20){
  while(v.pending.length&&v.pending[0].at<=v.last+.001){
   let m=v.pending.shift()
   if(m.cmd){v.cmd=m.cmd;v.f.interval=v.stamp==null?0:Math.round(m.at-v.stamp);v.stamp=m.at}
   if(m.input)Object.assign(v.f,m.input)
   events.push([v.f.t,m])
  }
  v.f=advance(v.f,v.cmd,v.map)
  v.f.delay=v.stamp==null?Math.round(v.last-v.start):Math.round(v.last-v.stamp)
  frames.push(v.f);v.last+=20
 }
 if(frames.length)os.send(os.parent,{frames,events,at:v.last})
}
export function scene(os,v,e){
 while(os.inbox())e=os.receive()
 if(e.f){
  let f=e.f
  os.send(os.parent,{pose:{p:[f.x,f.y,f.z],rot:[f.roll,f.yaw,-f.pitch],spin:f.rot,rpm:f.rpm,hit:f.hit,energy:f.energy,damage:f.damage},generation:e.generation,seq:e.seq,f})
 }
 os.waitMessage()
}
export function fx(os,v,e){
 while(os.inbox())e=os.receive()
 if(e.f){let f=e.f
 os.send(os.parent,{fx:{age:f.hit?f.t-f.hit:-1,dust:Math.max(0,(6-f.y)/5)*f.rpm,smoke:f.fault?f.t-f.fault:f.hit?f.t-f.hit:0,impact:f.impact,emitter:[f.x,f.y,f.z],strike:f.strike,wind:f.wind,energy:f.energy,t:f.t},generation:e.generation,seq:e.seq})}
 os.waitMessage()
}
export function player(os,v,e){
 const a=e.a
 function halt(){
 if(v.physics)os.kill(v.physics)
 if(v.controller)os.kill(v.controller)
 v.live=false;v.physics=v.controller=null
 }
 function load(path){
 try{
 let res=JSON.parse(os.read(path))
 if(!res?.nodes?.length||!res.camera?.length||!res.materials)throw Error('资源缺少 nodes、materials 或 camera')
 if(res.duration!=null&&(!Number.isFinite(res.duration)||res.duration<0))throw Error('场景时长无效')
 let rec=res.record||{frames:[],control:[]};delete res.record
 let config=res.config?JSON.parse(os.read(res.config)||'{}'):{}
 let map=dynamics().collision(res)
 if(!(Array.isArray(rec.frames)||rec.initial)||!Array.isArray(rec.control))throw Error('无效飞行记录')
 halt()
 if(v.scene)os.kill(v.scene)
 if(v.fx)os.kill(v.fx)
 v.config=config;v.map=map;v.bake=0;v.tools=false;v.projects=false;v.lag=0
 if(rec.initial&&!rec.frames){
   rec.frames=[rec.initial];v.bake=Math.round((res.duration??15)*50);v.eventIndex=0;v.held={lift:0}
 }
 os.request({a:'title',w:os.window,path,title:'场景播放器　·　'+(res.title||name(path))})
 Object.assign(v,{path,res,rec,duration:res.duration??15,pos:0,rate:1,playing:false,cam:'演出',yaw:.7,tilt:.25,dist:16,seq:0,selected:'',wind:0,heading:0,load:Math.ceil(res.nodes.length/10),pending:{},key:(v.key||0)+1})
 v.scene=os.service('scene',{nodes:res.parts||res.nodes.length})
 v.fx=os.service('fx',{nodes:(res.effects?.smoke||0)+(res.effects?.embers||0)+(res.effects?.shards||0)})
 v.generation=(v.generation||0)+1;v.frame=null;v.shown=0;v.minSeq=1;v.dirtyFrame=true;v.later=[];v.lastSeq=0
 os.resource(res)
 }catch(err){if(err.message?.includes('配额'))throw err;os.note('场景加载失败 · '+err.message)}
 }
 if(a==='init'||a==='load'&&e.value)load(e.path||e.value||'/Demo/helicopter-24.scene')
 if(!v.res){os.display('<div class="pad"><h3>无法加载场景</h3>'+select('load','',[['','选择其他场景…'],...os.paths().filter(p=>/\.(scene|flight)$/.test(p))],'player-open')+'</div>');os.waitMessage();return}
 let now=os.time(),msgs=[e]
 if(v.bake){
   let {advance}=dynamics(),r=v.rec
   for(let i=0;i<125&&v.bake;i++){
    let f={...r.frames.at(-1)}
    while(v.eventIndex<r.control.length&&r.control[v.eventIndex][0]<=f.t+1e-7){
      let m=r.control[v.eventIndex++][1]
      if(m.cmd)v.held=m.cmd
      if(m.input)Object.assign(f,m.input)
    }
    r.frames.push(advance(f,v.held,v.map));v.bake--
   }
   if(v.bake){
    if(a&&a!=='init'&&a!=='load')v.later.push(e)
    os.display('<div class="prepare">正在计算航线　'+Math.floor(100*(1-v.bake/(v.duration*50)))+'%</div>')
    return
   }
   v.key++;v.redraw=true
 }
 while(os.inbox()&&msgs.length<16){let m=os.receive();if(m.a){v.later??=[];v.later.push(m)}else msgs.push(m)}
 let action=e
 if(v.later?.length&&!e.a)action=v.later.shift()
 let k=action.a,val=action.value
 if(k==='key'){
  if(action.key===' ')k=v.playing?'pause':'play'
  if(action.key==='Home')k='stop'
  if(['ArrowLeft','ArrowRight'].includes(action.key)){k='seek';val=(v.shown||0)+(action.key==='ArrowRight'?1:-1)*(action.shift?.02:1)}
 }
 for(let m of msgs){
 if(m.frames&&v.live){
 v.lag=Math.max(0,now-m.at)
 v.rec.frames.push(...m.frames);v.rec.control.push(...m.events);v.duration=v.pos=v.rec.frames.at(-1).t;v.dirtyFrame=true
 if(v.pos-v.rec.frames.at(-1).hit>5.5){halt();v.playing=false;v.tools=true}
 }
 if(m.seq&&m.seq>=v.minSeq&&m.seq>=(v.lastSeq||0)&&m.generation===v.generation){
 let p=v.pending[m.seq]??={}
 Object.assign(p,m)
 if(p.pose&&p.fx||p.pose&&os.frozen(v.fx)||p.fx&&os.frozen(v.scene)){
 v.frame={...v.frame,...p};v.lastSeq=m.seq;v.shown=p.f?.t??p.fx.t
 delete v.pending[m.seq];v.redraw=true
 }
 }
 }
 if(k==='load'&&val&&!a){load(val);return}
 if(k==='live'&&v.res.flight&&!v.live){
 let i=Math.round((v.shown||0)*50),f={...v.rec.frames[i]}
 if(!Number.isFinite(f.t)){os.note('场景缺少有效飞行初态');return}
 if(f.hit){os.note('请从碰撞之前续演');return}
 v.rec={frames:v.rec.frames.slice(0,i+1),control:v.rec.control.filter(x=>x[0]<f.t)}
 let command=v.rec.control.findLast(x=>x[1]?.cmd)?.[1].cmd||{lift:10}
 f.target=v.config.altitude??8;f.destination=v.config.destination??36
 v.heading=f.heading;v.wind=f.wind
 v.rec.control.push([f.t,{cmd:command,input:{target:f.target,destination:f.destination}}])
 v.key++;v.minSeq=v.seq+1;v.pending={};v.dirtyFrame=true
 v.start=now;v.physics=os.service('physics',{start:now,last:now,map:v.map,cmd:command,pending:[],f,load:72})
 v.controller=os.flight(v.physics,v.config.controller);v.live=true;v.playing=true;v.pos=v.duration=f.t
 }
 if(k==='saveFlight'){
 let path='/Documents/排演-'+Math.floor(now)+'.flight'
 let r=os.write(path,JSON.stringify({...v.res,record:v.rec,duration:v.duration}))
 os.note(r===true?'已保存 '+path:r)
 }
 if(k==='controller'&&v.controller)os.control(v.controller,'hold')
 if(k==='controller'&&!v.controller)os.note('请先启动飞行排演')
 if(k==='editPilot')os.open('editor',{path:v.config.controller||'/Programs/飞控.js'})
 if(k==='pause'&&v.live)halt()
 if(k==='pause'){v.playing=false;v.pos=v.shown??v.pos;v.minSeq=v.seq+1;v.pending={}}
 if(k==='play'){if(v.pos>=v.duration&&!v.live)v.pos=0;v.playing=true;v.dirtyFrame=true}
 if(k==='loop')v.loop=!v.loop
 if(k==='rate')v.rate=+val
 if(['stop','seek','time','step'].includes(k)){
 halt()
 if(k==='stop'||k==='step')v.playing=false
 v.pos=Math.min(v.duration,Math.max(0,k==='stop'?0:k==='step'?(v.shown||0)+1/(v.res.fps||50):+val||0))
 v.dirtyFrame=true;v.pending={};v.minSeq=v.seq+1
 }else if(v.playing&&!v.live&&k!=='play'){
 v.pos+=(now-v.last)*v.rate/1000
 if(v.pos>=v.duration){if(v.loop)v.pos=0;else{v.pos=v.duration;v.playing=false}}
 v.dirtyFrame=true
 }
 v.last=now
 if(k==='camera')v.cam=val
 if(k==='orbit'||k==='zoom'){v.cam='自由';v.yaw+=action.dx||0;v.tilt=Math.max(.03,Math.min(1.46,v.tilt+(action.dy||0)));v.dist=Math.max(4,Math.min(65,v.dist+(action.dz||0)))}
 if(k==='pick'){v.selected=val;if(action.heading!=null&&v.live){k='heading';val=action.heading}}
 if(['wind','heading','fault','land'].includes(k)){
 let input={}
 if(k==='fault')input.fault=v.pos||.01
 else if(k==='land')input.target=(v.frame?.f?.target<=1.5?v.config.altitude??8:1.5)
 else input[k]=v[k]=Number(val)
 if(v.live)os.send(v.physics,{input,at:now});else os.note('在飞行排演中可调整飞行输入')
 }
 if(v.dirtyFrame){
 let index=Math.floor(v.pos*50+.00000001),u=v.pos*50-index
 let f={...(v.rec.frames[index]||{x:0,y:0,z:0,yaw:0,roll:0,pitch:0,rot:0}),t:v.pos}
 let next=v.rec.frames[index+1]
 if(next&&u>.0000001)for(let k of ['x','y','z','roll','yaw','pitch','rot','rpm','vx','vy','vz'])f[k]+=(next[k]-f[k])*u
 let seq=++v.seq;v.minSeq??=1
 for(let id of [v.scene,v.fx])os.send(id,{seq,f,generation:v.generation})
 v.dirtyFrame=false
 for(let i in v.pending)if(+i<seq-6)delete v.pending[i]
 }
 if(!v.playing&&!v.later?.length&&!v.bake)os.waitMessage()
 if(!k&&!v.redraw)return
 v.redraw=false
 let frame=v.frame,t=v.shown||0,f=frame?.f||{},status=(v.live?'排演中':v.playing?'播放中':t===v.duration?'已结束':'已暂停')+(f.hit?'　·　撞击':f.fault?'　·　旋翼故障':'')
 let project=projects(os,v,action)
 let hud=''
 if(k==='flightTools')v.tools=!v.tools
 if(v.live||v.path.endsWith('.flight')||v.tools&&v.res.flight){
   let trail=[]
   let start=Math.min(v.rec.frames.length-1,Math.floor(t*50))
   for(let i=Math.max(0,start-1400);i<=start;i+=8){
     let g=v.rec.frames[i];trail.push((17+g.x*3.2).toFixed(1)+','+(38+g.z*3.2).toFixed(1))
   }
   let elapsed=f.interval??0,late=f.delay||0,stalled=v.live&&os.frozen(v.controller)
   let line=stalled?'飞控挂起':f.hit?'已撞击':f.target<=1.5&&f.grounded?'平稳着陆':v.live&&f.target<=1.5?'正在降落':v.live&&Math.abs(f.x-f.destination)<2&&Math.hypot(f.vx,f.vz)<.5?'抵达 · 可降落':v.live?'飞控周期 '+elapsed+' ms':v.path.endsWith('.flight')?'记录回放':'航线预览'
   let point=(17+(f.x||0)*3.2)+' '+(38+(f.z||0)*3.2)
   hud='<div class="radar"><div class="flightstate '+(stalled||late>120?'warn':'')+'"><em></em>'+line+'</div><svg viewBox="0 0 154 76"><path d="M0 38H154M17 0V76M132 0V76" stroke="#d5efff30" stroke-dasharray="4 3"/><g stroke="#fff8" fill="none"><circle cx="17" cy="38" r="11"/><circle cx="132" cy="38" r="11"/></g><g fill="#fff9" font-size="10"><text x="13" y="42">H</text><text x="128" y="42">H</text></g><polyline fill="none" stroke="#51e2d8" stroke-width="2" points="'+trail.join(' ')+'"/><path transform="translate('+point+') rotate('+(-(f.yaw||0)*180/Math.PI)+')" d="M8 0L-5 -5L-3 0L-5 5Z" fill="#ffcf48" stroke="#fff"/></svg><div class="coord">X '+(f.x||0).toFixed(1)+'　 Z '+(f.z||0).toFixed(1)+'</div>'+(v.live&&v.lag>=100?'<div class="warn">物理滞后 '+v.lag+' ms</div>':'')+'</div>'
 }
 let html='<div class="bar tools">'+select('load',v.path,os.paths().filter(p=>/\.(scene|flight)$/.test(p)).map(p=>[p,name(p)]),'player-open')+select('camera',v.cam,['演出','跟随','自由'],'player-camera')+b('live','飞行排演','rehearsal-start')+b('flightTools','飞控面板')+'<u></u>'+b('project','↗ 投送','window-project',{},'primary')+'</div>'
 if(v.tools||v.live)html+='<div class="bar tools">风'+input('wind',v.wind,'rehearsal-wind','type="number"')+'航向'+input('heading',v.heading,'rehearsal-heading','type="number"')+b('fault','故障','rehearsal-fault')+b('controller',v.controller&&os.frozen(v.controller)?'继续飞控':'挂起飞控','rehearsal-controller')+b('land',f.target<=1.5?'复飞':'降落','rehearsal-land')+b('editPilot','改飞控')+b('saveFlight','保存记录','rehearsal-save',{},'soft')+'</div>'
 html+='<div class="stage grow"><canvas data-testid="player-view" data-a="view"></canvas>'+hud+'<div class="hud">'+esc(v.res.title)+'　｜　'+status+'</div><div class="readout" data-testid="player-selection">'+esc(v.selected)+(v.selected?(f.damage?.includes(v.selected)||v.selected==='碎片'?' · 损坏':v.selected==='主旋翼'&&f.fault?' · 故障':' · 完好'):'')+(v.live?'　HDG '+Math.round((f.yaw||0)*180/Math.PI)+'°　'+Math.hypot(f.vx||0,f.vz||0).toFixed(1)+' m/s':'')+'　 ALT '+(f.y||0).toFixed(1)+' m　'+Math.round((f.rpm||0)*100)+'% RPM</div></div>'
 html+='<div class="transport">'+input('seek',t,'player-seek','type="range" min="0" step=".01" max="'+v.duration+'"')+'<div class="bar">'+b('stop','■','player-stop')+b(v.playing?'pause':'play',v.playing?'Ⅱ':'▶',v.playing?'player-pause':'player-play',{},'primary')+b('step','▷|','player-step')+input('time',t.toFixed(2),'player-time','type="number" step=".02"')+' / '+v.duration.toFixed(2)+' s<u></u>'+b('loop',v.loop?'循环开':'循环','player-loop',{},v.loop?'active':'')+select('rate',v.rate,[.25,.5,1,1.5,2,4].map(n=>[n,n+'×']),'player-rate')+'</div></div>'
 os.display({html:html+project,frame,cam:v.cam,yaw:v.yaw,tilt:v.tilt,dist:v.dist,key:v.key})
}
