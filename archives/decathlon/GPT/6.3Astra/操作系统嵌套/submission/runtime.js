import {parse} from './node_modules/acorn/dist/acorn.mjs'
import {kernel,compiler} from './engine.js'
import {wm,controls} from './desktop.js'
import * as apps from './apps.js'
import * as office from './office.js'
import * as flight from './flight.js'
import {hangar} from './hangar.js'
import {manual} from './manual.js'
const res=hangar();res.record=flight.record(res)
const sample={cells:{A1:'项目',B1:'数量',C1:'单价',D1:'小计',A2:'项目 A',B2:'24',C2:'6',D2:'=B2*C2',A3:'项目 B',B3:'12',C3:'8',D3:'=B3*C3',A4:'项目 C',B4:'18',C4:'4',D4:'=B4*C4'},bold:{A1:1,B1:1,C1:1,D1:1}}
const base={'/Demo':'@dir','/Documents':'@dir','/Downloads':'@dir','/Trash':'@dir','/System':'@dir','/Programs':'@dir','/Kernels':'@dir',
 '/Documents/欢迎.txt':'欢迎来到岚屿。打开使用指南，开始第一次飞行。','/Documents/指南.txt':manual,
 '/Demo/helicopter-24.scene':JSON.stringify(res),
 '/Demo/航线配置.json':JSON.stringify({altitude:8,destination:36,controller:'/Programs/飞控.js'},null,2),
 '/Programs/累加.loom':'!loom\nset n 1000\nset sum 0\nloop:\nset sum v.sum+v.n\nset n v.n-1\nif loop v.n>0\nlog v.sum\nend',
 '/Programs/持续计算.loom':'!loom\nset n 0\nloop:\nset n v.n+1\nif loop v.n%100000!==0\nlog v.n\ngoto loop',
 '/Programs/接收.loom':'!loom\nloop:\nrecv msg\nlog v.msg\ngoto loop',
 '/Programs/发送.loom':'!loom\nset target os.find("接收.loom")\nset result os.send(v.target,"来自 "+os.id+" 的消息")\nlog v.result?"投递成功":"收件人不存在"\nend',
 '/Programs/飞控.js':flight.controller.toString().replace('let c=pilot(f)','// 读取传感器，用本文件中的闭环控制律求四路执行量\n let c=('+flight.pilot.toString()+')(f)'),'/System/compiler.js':compiler.toString(),'/System/wm.js':wm.toString(),'/System/ui.js':controls.toString(),'/System/dynamics.js':flight.dynamics.toString(),'/System/pilot.js':flight.pilot.toString()}
function browser(os,v,e){if(e.a)os.display('Chromium')}
for(let [k,f] of Object.entries({...apps,...office,...flight,browser}))base['/System/'+(k==='terminal'?'console':k)+'.js']=f.toString()
const copy=x=>x===undefined?undefined:structuredClone(x),size=x=>x==null?0:typeof x==='string'?x.length*2:JSON.stringify(x).length*2
const volumeCost=Math.ceil(size(base)/256)
let root,serial=0,clips=[],subs=[],token=0,ports={},dirtyFlag=false
const mark=()=>dirtyFlag=true,cache=new Map(),boxes=new WeakMap(),disks=new WeakMap(),bounds=new WeakMap()
let epoch=Date.now()
export const hooks={web:()=>0,copy:x=>{clips=[x,...clips.filter(y=>x!==y)].slice(0,20)}}
export const all=(s=root)=>[s,...s.kids.flatMap(all)],get=id=>all().find(s=>s.id===id),parent=s=>get(s.parentId)
export const proc=(s,w)=>s?.ps.find(p=>p.win===w&&!p.dead)
export function blocked(s){return !s||s.state!=='running'||s.parentId&&(blocked(parent(s))||carrier(s)?.hold)}
function carrier(s){return parent(s)?.ps.find(p=>p.kid===s.id&&!p.dead)}
function note(s,msg){s.notes.unshift({msg,time:s.time});s.toast=s.time+2600}
function disk(s){let c=disks.get(s);if(!c||c.rev!==s.rev){c={rev:s.rev,n:size(s.fs)};disks.set(s,c)}return c.n}
// 显示端口只传递序列化的画面以及资源。目标窗口保留自己的尺寸和输入。
const feeds=new WeakMap(),epochs=new WeakMap()
let serialEpoch=0
export function identity(s){if(!s)return 0;if(!epochs.has(s))epochs.set(s,++serialEpoch);return epochs.get(s)}
function sendFrame(s,p,force=false){
 let bus=feeds.get(s)
 if(!bus){if(!force)return;feeds.set(s,bus=new Map())}
 let frame=bus.get(p.win)
 if(!frame&&!force)return
 if(!frame||frame.key!==p.resourceVersion||frame.pid!==p.id){
   frame={pid:p.id,key:p.resourceVersion,asset:copy(p.resource)}
   bus.set(p.win,frame)
 }
 frame.view=copy(p.view)
}
export function projected(s,w){
 let p=proc(s,w)
 if(!p)return
 if(!feeds.get(s)?.has(w))sendFrame(s,p,true)
 let frame=feeds.get(s).get(w)
 return {view:frame.view,resource:frame.asset,hold:p.hold}
}
function projectionCost(s,p){
 if(!p.win||p.dead||!['player','charts'].includes(p.app))return 0
 for(let t=parent(s);t;t=parent(t))if(t.windows.some(x=>x.source===s.id&&x.sw===p.win))return (p.graphics||0)+size(p.view)+512
 return 0
}
function usage(s,storage=false){return (storage?disk(s):size(s.code)+s.ps.reduce((n,p)=>n+(p.kid?0:(p.mem||0)+projectionCost(s,p)),0))+s.kids.reduce((n,c)=>n+usage(c,storage),0)}
function fits(s,n,storage=false){return usage(s,storage)+n<=(storage?s.storage:s.memory)*1024&&(!s.parentId||fits(parent(s),n,storage))}
function fresh(id,parentId,fs,settings){
 let depth=parentId?get(parentId).depth+1:0
 return {id,parentId,depth,dateOrigin:epoch,fs:fs||{...base,...(!depth?{'/Demo/sample.sheet':JSON.stringify(sample)}:{})},rev:0,
  settings:settings||{name:depth?id:'岚屿',scale:100,accent:['#1479ed','#7255e5','#078f90','#ce672e'][depth%4],wallpaper:depth%4},
  state:'running',budget:12000,grant:0,memory:262144,storage:524288,rate:1,time:0,cursor:0,kids:[],windows:[],ps:[],pid:0,wid:0,raw:[],notes:[],compiler:compiler.toString()}
}
function vm(s){
 if(boxes.has(s))return boxes.get(s)
 let realm=new Compartment()
 let lib=s.loaded??={ui:s.fs['/System/ui.js'],dynamics:s.fs['/System/dynamics.js'],pilot:s.fs['/System/pilot.js']}
 let env=realm.evaluate('('+lib.ui+')()')
 realm=new Compartment({...env,dynamics:realm.evaluate('('+lib.dynamics+')'),pilot:realm.evaluate('('+lib.pilot+')')})
 const literal=src=>{let k=realm.evaluate('('+src+'\n)');if(typeof k!=='function')throw Error('无效程序');return k}
 let built=new Map()
 function execute(code,...a){
  if(!built.has(code))built.set(code,literal(code))
  let count=0
  return built.get(code)(()=>{if(++count>130000)throw Error('单次事件超出循环上限，请使用 !loom')})(...a)
 }
 let compile=src=>{
  let key=!s.compilerCode&&s.compiler===compiler.toString()?src:null
  if(key&&cache.has(key))return cache.get(key)
  let args=[{parse:t=>parse(t,{ecmaVersion:'latest'})},{},{source:src}]
  let code=s.compilerCode?execute(s.compilerCode,...args):literal(s.compiler)(...args)
  literal(code)
  if(key)cache.set(key,code)
  return code
 }
 let run=(event)=>execute(s.code,dev,s,event)
 let dev={volumeCost,present:p=>sendFrame(s,p),projectionCost:p=>projectionCost(s,p),copy,size,compile,execute,install:src=>{
 try{let self=compile(src),next=execute(self,{parse:t=>parse(t,{ecmaVersion:'latest'})},{},{source:src});literal(next);s.compiler=src;s.compilerCode=next;return '编译器已自编译并启用'}catch(err){return '编译器错误 '+err.message}},
 dirty:mark,bounds:()=>bounds.get(s)||{w:1080,h:630},
 room:n=>fits(s,n),disk:n=>fits(s,n,true),
 stats:()=>({epoch:s.dateOrigin??epoch,rate:s.rate,mem:usage(s),disk:usage(s,true),memory:s.memory,storage:s.storage,budget:s.budget,used:s.used,grant:s.grant,kcost:s.kcost,web:s===root?hooks.web():0}),
 processSize:p=>{
 let v=p.v
 if(p.app==='player'&&v.rec?.frames){
 if(p.lastKey!==v.key){p.lastKey=v.key;p.assets=size(v.res)+size(v.rec)+size(v.map);p.samples=v.rec.frames.length}
 return (p.assets||0)+Math.max(0,(v.rec?.frames.length-p.samples)*1024)+size(v.pending)
 }
 return size(v)
 },
 tree:()=>{
 function node(c){return {name:c.settings.name,id:c.id,time:c.time,rate:c.rate,state:carrier(c)?.hold?'held':c.state,error:c.error,count:c.ps.filter(p=>!p.dead).length,children:c.kids.map(node)}}
 return s.kids.map(node)
 },
 children:()=>s.kids.map(c=>({id:c.id,name:c.settings.name,state:c.state,time:c.time,rate:c.rate,error:c.error})),
 ancestors:()=>{let a=[];for(let p=parent(s);p;p=parent(p))a.push({id:p.id,name:p.settings.name});return a},
 manage:(...args)=>manage(s,...args),runChild:(id,grant,dt)=>{
 let c=s.kids.find(t=>t.id===id)
 if(!c||grant<=0||c.state!=='running'&&!c.step)return {used:0,mem:c?usage(c):0,kcost:0}
 let r=tick(c,grant,dt);return r
 },
 ports:()=>Object.entries(ports).map(([id,x])=>({id,path:x.path})),subscribe:(...a)=>subscribe(s,...a),broadcast:(id,o)=>{ports[id]=copy(o);for(let sub of subs)if(sub.source===id)publish(sub)},
 release:w=>release(s,w),unproject:(id,w)=>{let source=get(id);if(source&&s.windows.some(x=>x.source===id&&x.sw===w))feeds.get(source)?.delete(w)},project:(id,w,app)=>{
 const target=get(id);if(!target||!dev.ancestors().some(x=>x.id===id))return
 let old=all().flatMap(t=>t.windows.map(x=>[t,x])).find(([,x])=>x.source===s.id&&x.sw===w)
 if(old){input(old[0],{a:'front',w:old[1].id});return}
 let p=proc(s,w);if(!fits(s,(p?.graphics||0)+size(p?.view)+512)){note(s,'内存配额不足，无法投送');return}
 sendFrame(s,p,true)
 input(target,{a:'launch',app:'projection',o:{source:s.id,sw:w,sa:app,title:'投送　/　'+s.id+'　·　'+(app==='player'?'场景播放器':'图表工作台')}})
 },
 transfer:(kind,id,w,e)=>{let target=get(id);if(blocked(target)||!proc(target,w)||e.destEpoch&&e.destEpoch!==identity(target))return false
 if(kind==='file'){
 if(proc(target,w).app!=='files')return false
 input(target,{...e,a:'drop',w,content:true});return true
 }
 input(target,{...e,w,raw:false,content:true,projected:true});return true},
 capture:id=>{
  const c=s.kids.find(t=>t.id===id)
  if(!c||c.state==='stopped')return null
  return JSON.stringify({system:c,src:s.fs['/Kernels/'+id+'.js']})
 },clipboard:(text,list)=>{
 if(text!=null){clips=[text,...clips.filter(x=>x!==text)].slice(0,20);navigator.clipboard.writeText(text).catch(()=>{})}
 return list?copy(clips):clips[0]
 },exportFile:(name,x)=>{let a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([x]));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
 }
 boxes.set(s,{run,compile});return {run,compile}
}
function boot(s){
 try{
 s.code=s===root?vm(s).compile(kernel.toString()):vm(parent(s)).run({image:s.id});if(s.fs['/System/compiler.js']!==compiler.toString()){let src=s.fs['/System/compiler.js'];s.compilerCode=vm(s).compile(src);s.compiler=src}vm(s).run({boot:true})
 if(!s.wm)throw Error('内核未启动桌面')
 }catch(e){fail(s,e)}
}
function fail(s,e){
 s.state='error';s.error=e.message
 for(let t of all(s))for(let w of t.windows)release(t,w.id)
 console.error(s.id,e)
}
function tick(s,grant,dt){
 try{
 for(let sub of subs)if(sub.id===s.id&&sub.queue.length){
  if(vm(s).run({port:sub.rx,value:sub.queue[0]})){let event=sub.queue.shift();if(event.closed)subs=subs.filter(x=>x!==sub)}
 }
 let used=vm(s).run({grant,dt:s.step?20/s.rate:dt});if(!Number.isFinite(used)||used>grant||used<0)throw Error('内核返回的用量无效')
 s.step=false
 return {used,kcost:s.kcost,mem:usage(s)}
 }catch(e){fail(s,e);return {used:0,kcost:0,mem:0}}
}
function publish(sub){
 let {values,version}=ports[sub.source],packet=[]
 for(let i=sub.y;i<=sub.b;i++){
 let row={};for(let c=sub.x;c<=sub.a;c++){let k=String.fromCharCode(c);row[k]=values[k+i]??''}packet.push(row)
 }
 sub.queue.push({packet,version,token:sub.token})
}
function subscribe(s,w,source,r,rx){
 subs=subs.filter(x=>x.id!==s.id||x.w!==w)
 if(!source)return {error:'请先打开工作簿'}
 let m=/^([A-Z])(\d+):([A-Z])(\d+)$/.exec(r.toUpperCase())
 if(!ports[source]||!m||+m[2]<1||m[1]>m[3]||+m[2]>=+m[4]||+m[4]>100)return {error:'数据源或区域无效'}
 let sub={id:s.id,w,source,rx,token:++token,x:m[1].charCodeAt(),a:m[3].charCodeAt(),y:+m[2],b:+m[4],queue:[]}
 subs.push(sub);publish(sub);return {token,path:ports[source].path}
}
function release(s,w){
 feeds.get(s)?.delete(w)
 subs=subs.filter(x=>x.id!==s.id||x.w!==w)
 if(s===root&&ports[w]){delete ports[w];for(let sub of subs)if(sub.source===w)sub.queue.push({packet:[],closed:true,token:sub.token})}
 for(let t of all())for(let x of t.windows)if(x.source===s.id&&x.sw===w)input(t,{a:'unproject',w:x.id})
}
function manage(s,id,a,value,snapshot){
 let c=s.kids.find(t=>t.id===id)
 if(a==='new'){
 id='inner-'+ ++serial
 let path='/Kernels/'+id+'.js'
 if(!fits(s,size(base)+size(kernel.toString()),true)){note(s,'存储配额不足');return}
 s.fs[path]=kernel.toString();s.rev++;mark()
 c=fresh(id,s.id);s.kids.push(c);let box=bounds.get(s)
 if(box)bounds.set(c,{w:box.w-(s===root?137:58),h:box.h-114})
 vm(s).run({carrier:id});boot(c);input(s,{a:'openSystem',id})
 }else if(a==='restore'||a==='fork'){
 try{
 let snap=JSON.parse(s.fs[value]),n=snap.system
 if(!Array.isArray(n?.ps)||!Array.isArray(n.kids)||!n.fs||!/^inner-\d+$/.test(n.id))throw Error('快照格式错误')
 let old=s.kids.find(t=>t.id===n.id),fork=a==='fork'||all(n).some(t=>get(t.id)&&(!old||!all(old).includes(get(t.id))))
 if(!fits(s,usage(n)-(old&&!fork?usage(old):0))||!fits(s,usage(n,true)-(old&&!fork?usage(old,true):0),true))throw Error('配额不足')
 if(fork){
 let map={}
 for(let t of all(n))map[t.id]='inner-'+ ++serial
 for(let t of all(n)){
  let remap=id=>map[id]||id
  let wid=id=>id?.replace(/^inner-\d+/,remap)
  function rewrite(event){
   if(!event||typeof event!=='object')return
   for(let k of ['w','windowId','sw','sourceWindowId'])if(typeof event[k]==='string')event[k]=wid(event[k])
   for(let k of ['id','source','kid','system-id','target-system-id'])if(typeof event[k]==='string')event[k]=remap(event[k])
   if(event.hits)event.hits.forEach(rewrite)
  }
  t.raw.forEach(rewrite)
  for(let p of t.ps){
    if(p.app){for(let m of p.q)rewrite(m.data);rewrite(p.job?.data)}
    if(p.app==='wm'&&p.view){
     let update=str=>str.replace(/inner-\d+/g,remap)
     p.view.running=update(p.view.running);p.view.tray=update(p.view.tray)
     if(p.view.frames)p.view.frames=Object.fromEntries(Object.entries(p.view.frames).map(([k,v])=>[wid(k),update(v)]))
    }
  }
  t.id=remap(t.id);t.parentId=remap(t.parentId);t.settings.name=t.id
  for(let x of t.windows){x.id=wid(x.id);x.sw=wid(x.sw);x.source=remap(x.source);if(x.source)x.title=x.title.replace(/inner-\d+/g,remap);if(x.kid)x.title=x.kid=remap(x.kid)}
  t.focus=wid(t.focus)
  for(let p of t.ps){if(p.win)p.win=wid(p.win);if(p.kid){p.kid=remap(p.kid);p.name=p.kid+' / kernel'}}
  for(let kid of t.kids){let path='/Kernels/'+kid.id+'.js';t.fs['/Kernels/'+remap(kid.id)+'.js']=t.fs[path]}
  t.rendered=null
 }
 }
 n.parentId=s.id
 if(old&&!fork){
 let ids=all(old).map(x=>x.id)
 subs=subs.filter(x=>!ids.includes(x.id))
 for(let t of all(old))for(let x of t.windows)if(!proc(all(n).find(y=>y.id===t.id),x.id))release(t,x.id)
 s.kids[s.kids.indexOf(old)]=n
 }else s.kids.push(n)
 for(let t of all(n)){
 serial=Math.max(serial,+t.id.split('-')[1]);boxes.delete(t)
 for(let p of t.ps)if(p.app==='charts'&&!p.dead){
  token=Math.max(token,Number(p.v.token)||0)
  p.v.state='已恢复，待重新连接';p.v.ports=''
  const label=html=>html.replace(/(<footer class="graphinfo"><em class=")[^"]*("><\/em>)[^　<]*/,'$1$2'+p.v.state)
  if(typeof p.view==='string')p.view=label(p.view)
  for(let [op,args] of p.effects||[])if(op==='display'&&typeof args[0]==='string')args[0]=label(args[0])
 }
 }
 s.fs['/Kernels/'+n.id+'.js']??=snap.src;s.rev++;mark()
 if(!carrier(n))vm(s).run({carrier:n.id})
 carrier(n).loading=0
 input(s,{a:'openSystem',id:n.id})
 }catch(err){note(s,err.message)}
 }else if(c){
 if(a==='snap'){
 let path='/Documents/'+id+'-'+Math.floor(s.time)+'.snap',data=snapshot
 if(!data){note(s,'请先启动子系统');return}
 if(!fits(s,size(JSON.stringify(data))+size(path)+8,true)){note(s,'快照超出磁盘配额');return}
 s.fs[path]=data;s.rev++;mark();note(s,'已创建快照 '+path)
 }
 if(a==='speed')c.rate=+value
 if(a==='step'&&c.state==='paused')c.step=true
 if(a==='pause'&&c.state==='running')c.state='paused'
 if(a==='resume'&&c.state==='paused')c.state='running'
 if(a==='restart'||a==='stop'){
 for(let t of all(c))for(let x of t.windows)release(t,x.id)
 function rebuild(t){
 let kids=t.kids
 Object.assign(t,fresh(t.id,t.parentId,t.fs,t.settings),{kids,error:null,rendered:null,menu:'',focus:null,compilerCode:null})
 boxes.delete(t);disks.delete(t);feeds.delete(t);epochs.delete(t);delete t.ledger;delete t.loaded;delete t.step
 if(a==='stop'){delete t.code;t.state='stopped';for(let k of kids)rebuild(k);return}
 boot(t)
 if(t.state!=='error')for(let k of kids){vm(t).run({carrier:k.id});rebuild(k);input(t,{a:'openSystem',id:k.id})}
 }
 if(a==='restart'&&!carrier(c))vm(s).run({carrier:id})
 rebuild(c)
 if(a==='stop'){
 let p=carrier(c);if(p)p.dead=true;s.windows=s.windows.filter(x=>x.kid!==id)
 }else{
 if(!carrier(c))vm(s).run({carrier:id})
 input(s,{a:'openSystem',id})
 }
 }
 }
}
export function resize(s,w,h){bounds.set(s,{w,h})}
export function input(s,e){
 if(blocked(s))return
 if(['move','orbit','seek','text','formula','inline','range','note'].includes(e.a)){
 let last=s.raw.at(-1)||s.ps.find(p=>p.id===s.wm)?.q.at(-1)?.data
 if(last&&last.a===e.a&&last.w===e.w){if(e.a==='orbit'){last.dx+=e.dx;last.dy+=e.dy}else Object.assign(last,e);return}
 }
 s.raw.push(copy(e))
}
export function step(){if(root.state==='running'||root.step)tick(root,root.budget,20)}
export function save(){
 if(!dirtyFlag)return
 try{dirtyFlag=!window.desktopState(JSON.stringify({settings:root.settings,fs:root.fs,serial}))}catch{}
}
export function reset(clear=false){
 if(clear)window.desktopState('{}')
 let saved=JSON.parse(window.desktopState()||'{}')
 epoch=Date.now();ports={};subs=[];serial=saved.serial||0;clips=[]
 root=fresh('outer',null,saved.fs,saved.settings);boot(root);step()
}
export function clock(s){return new Date((s.dateOrigin??epoch)+s.time)}
export function inspect(){
 let systems=[],windows=[],players=[],charts=[],projections=[]
 for(let s of all()){
 systems.push({id:s.id,parentId:s.parentId,name:s.settings.name,state:s.state})
 for(let x of s.windows){
 let w={systemId:s.id,windowId:x.id,state:x.min?'minimized':x.mode||'normal'},v=proc(s,x.id)?.v
 windows.push({...w,id:x.id,appId:x.app,title:x.title})
 if(x.app==='player'&&v)players.push({...w,state:v.playing?'playing':'paused',position:v.shown||0,frameTime:v.shown||0,duration:v.duration,rate:v.rate,scene:v.path})
 if(x.app==='charts'&&v)charts.push({...w,range:v.range,chartType:v.type,sourceTitle:v.title||ports[v.source]?.path||'',connectionState:v.state})
 if(x.source)projections.push({...w,sourceSystemId:x.source,sourceWindowId:x.sw,sourceAppId:x.sa})
 }
 }
 return {systems,windows,players,charts,projections}
}
