// Loom 源文件。启动时将函数正文作为文本复制进虚拟盘。
export function compiler(os,v,e){
 // 第一阶段编译指令语言，第二阶段为 JS 事件程序插入循环保护
 let src=e.source.trim()
 if(src.startsWith('!loom')){
   let lines=src.split('\n').slice(1).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'))
   let labels={}
   lines.forEach((l,i)=>{if(l.endsWith(':'))labels[l.slice(0,-1)]=i})
   let blocks=lines.map((l,i)=>{
     let [op,a,...args]=l.split(/\s+/),x=args.join(' '),t=l.slice(op.length).trim(),c=''
     if(l.endsWith(':'))c=''
     else if(op==='set')c='v.'+a+'=('+x+');os.measure(v.'+a+')'
     else if(op==='goto')c='v.pc='+labels[a]
     else if(op==='if')c='if('+x+')v.pc='+labels[a]
     else if(op==='recv')c='if(!os.inbox()){v.pc--;return os.waitMessage()} v.'+a+'=os.receive()'
     else if(op==='end')c='return os.exit()'
     else if(op==='sleep')c='return os.sleep('+t+')'
     else if(op==='log')c='os.log('+t+')'
     else c=t
     return 'case '+i+': v.pc++; '+c+'; break;'
   })
   src='function program(os,v,e){v.pc??=0; for(let i=0;i<e.units;i++){if(!os.count())return;switch(v.pc){'+blocks.join('\n')+' default:return os.exit()}}}'
 }
 let tree=os.parse('('+src+'\n)')
 let edits=[]
 function walk(n){
  if(!n||typeof n!='object')return
  if(['ForStatement','WhileStatement','DoWhileStatement','ForOfStatement','ForInStatement'].includes(n.type)){
    let b=n.body;edits.push([b.start-1,'{__guard();'],[b.end-1,'}'])
  }
  for(let k of Object.keys(n))walk(n[k])
 }
 walk(tree)
 for(let [i,txt] of edits.sort((a,b)=>b[0]-a[0]))src=src.slice(0,i)+txt+src.slice(i)
 return '(function(__guard){return ('+src+'\n)})'
}

export function kernel(d,S,E){
 const copy=d.copy, size=d.size
 const find=id=>S.ps.find(p=>p.id===id&&!p.dead)
 const info=p=>{let r=S.ledger?.rows[p.id]||p;return {id:p.id,name:p.name,app:p.app,parent:p.parent,cap:p.cap,used:r.used||0,total:r.total||0,left:p.job?.left??p.loading??0,mem:p.mem+d.projectionCost(p),state:p.dead?(p.error?'异常':'结束'):p.hold?'挂起':p.sleep>S.time?'等待时间':p.wait&&!p.job&&!p.q.length?'等待消息':r.used?'运行':'就绪',queue:p.q.length,log:p.log,error:p.error,kid:p.kid,kcost:r.kcost||0,inner:r.inner||0,pc:p.v.pc,sleep:p.sleep,preview:p.q.slice(0,3).map(m=>({from:m.from,bytes:size(m.data)}))}}
 function alert(msg){S.notes.unshift({msg:String(msg),time:S.time});S.notes.length=Math.min(40,S.notes.length);S.toast=S.time+2600}
 function end(p,error){
   if(!p||p.dead)return
   p.dead=true;p.error=error&&String(error);p.v={};p.mem=0;p.q=[];delete p.job;delete p.effects;delete p.view;delete p.resource;delete p.code
   if(p.kid)d.manage(p.kid,'stop')
   for(let c of S.ps)if(c.parent===p.id)end(c)
   if(error)alert(p.name+' · '+error)
   if(p.win){S.windows=S.windows.filter(w=>w.pid!==p.id);if(S.focus===p.win)S.focus=S.windows.filter(x=>!x.min).at(-1)?.id;d.release(p.win)}
 }
 function send(id,m,from){
   let p=find(id)
   if(!p)return false
   // 消息投递规则，可在此改写 m
   if(!d.room(size(m))&&p.app!=='wm'&&p.app!=='tasks'){if(from===S.wm)alert('内存不足，未交付输入 · '+p.name);return false}
   p.q.push({data:copy(m),from});p.mem+=size(m);return true
 }
 function read(path){return S.fs[path]??null}
 function write(path,data){
   if(!path.startsWith('/')||path.includes('/../'))return '路径无效'
   if(!d.disk(size(JSON.stringify(data))+size(path)-size(JSON.stringify(S.fs[path]))))return '存储配额不足'
   S.fs[path]=data;S.rev++;d.dirty();return true
 }
 function batch(changes,remove){
   let previous=S.fs
   S.fs={...previous};S.rev++
   for(let path of remove)delete S.fs[path]
   for(let [path,x] of changes){
     let result=write(path,x)
     if(result!==true){S.fs=previous;S.rev++;return result}
   }
   d.dirty()
   return true
 }
 function spawn(path,v={},parent=0,app='',win=''){
   let p={id:++S.pid,name:path.split('/').pop(),path,parent,app,win,v:copy(v),q:[],used:0,total:0,mem:0,log:[],cap:S.budget*4}
   S.ps.push(p)
   try{
     let src=read(path)
     if(typeof src!=='string')throw Error('程序不存在 '+path)
     p.code=d.compile(src);p.asm=src.trim().startsWith('!loom')
     p.mem=size(p.code)+size(v)+512
     if(!d.room(0)&&!['tasks','wm'].includes(app))throw Error('内存配额不足')
   }catch(e){end(p,e.message)}
   return p.id
 }
 function call(p,name,...a){
   switch(name){
    case 'log':p.log.push(String(a[0]).slice(0,4096));p.log=p.log.slice(-12);return true
    case 'double':return 2*a[0]
    case 'read':return read(a[0])
    case 'write':return write(a[0],String(a[1]))
    case 'send':return send(a[0],a[1],p.id)
    case 'spawn':return spawn(a[0],a[1],p.id)
    case 'kill':end(find(+a[0]));return true
    case 'resource':{
     let r=a[0],fx=r.effects||{},counts=[fx.smoke??0,fx.embers??0,fx.shards??0]
     if(!counts.every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('粒子数量无效')
     let buffers=1048576+r.nodes.length*512
     if(r.trees)buffers+=r.trees.length*192+9500*64
     for(let n of r.nodes)if(n.label)buffers+=512*256*4
     buffers+=counts[0]*4096+(counts[1]+counts[2])*768
     let bytes=buffers+size(r)
     if(!d.room(Math.max(0,bytes-(p.graphics||0))))throw Error('场景资源超出内存配额')
     p.resource=copy(r);p.resourceVersion=(p.resourceVersion||0)+1;p.graphics=bytes
     return true
    }
    case 'display':p.view=copy(a[0]);p.version=(p.version||0)+1;if(p.win)d.present(p);return true
    case 'clock':return S.time
    default:throw Error('未知系统调用 '+name)
   }
 }
 if(E.image){
    // 承载进程按父系统文件规则装入子机内核，再由父系统当前编译器编译。
    let host=S.ps.find(p=>!p.dead&&p.kid===E.image)
    if(!host)throw Error('缺少承载进程')
    let path='/Kernels/'+E.image+'.js'
    let source=read(path)
    if(!source)throw Error('找不到内核 '+path)
    let code=d.compile(source)
    host.loading=Math.max(1,Math.ceil((size(source)+size(code))/64))
    return code
 }
 if(E.boot){
   S.wm=spawn('/System/wm.js',{},0,'wm')
   if(!find(S.wm))throw Error('窗口管理器加载失败')
   S.raw.push({a:'boot'})
   return
 }
 if(E.carrier){
   let p={id:++S.pid,name:E.carrier+' / kernel',kid:E.carrier,total:0,used:0,mem:0,cap:E.cap??S.budget,q:[],log:[],v:{}}
   S.ps.push(p);return p.id
 }
 if(E.input){S.raw.push(copy(E.input));return}
 if(E.port)return send(E.port,E.value,0)
 let budget=Math.min(E.grant,S.budget),left=budget
 S.grant=budget;S.kcost=0;S.used=0
 if(budget<1)return 0
 S.time+=E.dt*S.rate
 for(let p of S.ps)p.used=0
 let base=Math.min(Math.max(left-1,0),1+Math.floor(S.ps.filter(p=>!p.dead).length/8)+Math.ceil(S.raw.length/4))
 left-=base;S.kcost+=base
 while(S.raw.length)send(S.wm,S.raw.shift(),0)
 function ready(p){return !p.dead&&!p.hold&&(p.job?.settle||(!(p.sleep>S.time)&&(p.job||!p.wait||p.q.length)))&&p.cap>0}
 // 调度策略。轮转起点避免固定优先级饥饿，weight 控制相对份额。
 function weight(p){return p.kid?6:1}
 let list=S.ps.filter(ready)
 if(list.length){let i=S.cursor%list.length;list=list.slice(i).concat(list.slice(0,i));S.cursor++}
 let weights=list.reduce((n,p)=>n+weight(p),0)
 for(let p of list){
   if(!left||!ready(p))continue
   let share=Math.min(p.cap,left,Math.max(1,Math.floor(left*weight(p)/weights)))
   weights-=weight(p)
   if(p.kid){
     let init=Math.min(p.loading||0,share)
     p.loading=(p.loading||0)-init
     let r=d.runChild(p.kid,share-init,E.dt*S.rate)
     r.kcost+=init;r.used+=init
     p.kcost=r.kcost;p.inner=r.used-r.kcost;p.used=r.used;p.mem=r.mem
     p.total+=p.used;left-=p.used;continue
   }
   p.prevMem=p.mem;let role=p.app,v=p.v,wm=role==='wm'
   if(role==='wm'&&!p.q.length&&!p.job&&S.rendered===JSON.stringify([S.windows,S.settings,S.focus,d.children().map(c=>c.state)]))continue
   if(!p.job){
     let msg=p.asm?null:p.q.shift(),data=msg?.data||{}
     let cost=1+Math.ceil(size(data)/64),snapshot=null,credit=0
     if(role==='scene'||role==='fx')cost+=Math.ceil((v.nodes||0)/3)
     if(role==='physics')cost+=Math.ceil((v.map?.count||0)/32)+Math.min(20,Math.ceil(Math.max(0,S.time-(v.last||S.time))/20))*12+(v.load||0)
     if(role==='pilot')cost+=184
     if(role==='files'&&data.a){
      cost+=Math.ceil(Object.keys(S.fs).length/2)
      if(['paste','delete','restore','confirm','key'].includes(data.a)){
       let roots=(data.a==='paste'||data.ctrl&&data.key==='v'?v.clip:v.sel)||[]
       for(let f in S.fs)if(roots.some(r=>f===r||f.startsWith(r+'/')))credit+=Math.ceil(size(read(f))/64)
      }
     }
     if(role==='player')cost+=(v.load||4)+Math.min(125,v.bake||0)*12
     if((role==='player'||role==='charts')&&d.projectionCost(p))cost+=Math.ceil(size(p.view)/256)
     if(role==='charts')cost+=v.rows?.length*3||1
     if(role==='spreadsheet'&&data.a)cost+=Object.keys(v.cells||{}).length*2
     if(!wm&&(data.path||data.a==='load')&&['init','load','imported','restore','fork','edit','export','dragOut'].includes(data.a))credit+=Math.ceil(size(read(data.path||data.value))/128)
     if(role==='player'&&data.a==='init'&&!data.path)credit+=Math.ceil(size(read('/Demo/helicopter-24.scene'))/128)
     if(data.a==='saveFlight'&&v.rec)credit+=Math.ceil((size(v.rec)+size(v.res))/128)
     if(data.a==='save'||data.a==='run'||data.ctrl&&data.key==='s')credit+=Math.ceil(size(v.text||v.cells)/64)
     if(role==='files'&&data.a==='overwrite')credit+=Math.ceil(size(v.replace?.text)/64)
     if(role==='files'&&data.a==='drop')credit+=Math.ceil(size(data.text)/64)
     if(data.a==='snap'&&!data.content&&['wm','manager'].includes(role)){
       snapshot=d.capture(data.id)
       if(!d.room(size(snapshot))){alert('快照工作内存不足');continue}
       cost+=Math.ceil(size(snapshot)/128)
       p.mem+=size(snapshot)
     }
     if(wm)cost+=S.windows.length
     if(data.a==='new'&&!data.content&&(wm||role==='manager'))cost+=d.volumeCost
     p.job={left:cost+credit,credit,snapshot,data,from:msg?.from,time:S.time}
   }
   let paid=Math.min(share,p.job.left);left-=paid;p.used+=paid;p.total+=paid;p.job.left-=paid
   if(p.job.left)continue
   let job=p.job;delete p.job
   if(job.settle){
     try{
       for(let [op,args] of p.effects||[])call(p,op,...args)
       p.effects=[]
       if(p.exiting)end(p)
       else{
         p.mem=512+size(p.code)+d.processSize(p)+size(p.view)+size(p.q)+size(p.log)+(p.graphics||0)
         if(!d.room(0)&&role!=='tasks'&&!wm&&p.mem>p.prevMem)throw Error('内存配额不足')
       }
     }catch(err){end(p,err.message)}
     continue
   }
   p.wait=false
   let units=share-paid
   if(p.asm&&!units){p.job=job;continue}
   let spent=0
   // 大块参数的跨进程副作用在所有复制成本结清后提交
   p.effects=[]
   function issue(op,...args){
    if(spent>units&&['send','write','display','resource','log'].includes(op)){
     if(op==='send'&&!find(args[0]))return false
     if(op==='write'&&!d.disk(size(args[1])-size(read(args[0]))))return '存储配额不足'
     p.effects.push([op,copy(args)]);return true
    }
    return call(p,op,...args)
   }
   function charge(a,bytes=64){
     let work=Math.ceil(size(a)/bytes),take=Math.min(job.credit||0,work)
     job.credit-=take;spent+=work-take
   }
   let api={
    id:p.id,parent:p.parent,system:S.id,time:()=>S.time,
    resource:r=>{charge(r,256);return issue('resource',r)},measure:x=>{if(typeof x==='object'||typeof x==='string')charge(x)},count:()=>{if(spent>=units)return false;spent++;return true},call:(op,...args)=>{if(['send','write','display','resource'].includes(op))charge(args);return issue(op,...args)},
    log:x=>{charge(x);return issue('log',typeof x==='string'?x:JSON.stringify(x))},
    sleep:ms=>p.sleep=S.time+Math.max(0,ms),exit:()=>p.exiting=true,waitMessage:()=>p.wait=true,
    inbox:()=>p.q.length,receive:()=>p.q.shift()?.data,
    find:name=>S.ps.find(x=>!x.dead&&x.name===name)?.id,
    send:(id,m)=>{charge(m);return issue('send',id,m)},
    spawn:(path,o)=>spawn(path,o,role==='editor'?0:p.id),kill:id=>call(p,'kill',id),
    read:path=>{let x=call(p,'read',path);charge(x,128);return x},
    write:(path,x)=>{charge(x,128);return issue('write',path,x)},
    display:o=>{if(role)spent+=Math.ceil((typeof o==='string'?o.length:o.html?.length||0)/2048);else charge(o);return issue('display',o)},
    note:alert,stat:path=>({dir:read(path)==='@dir',length:read(path)?.length||0}),paths:()=>Object.keys(S.fs),version:S.rev,
    window:p.win,request:m=>send(S.wm,m,p.id),
    settings:()=>copy(S.settings),ports:()=>d.ports(),ancestors:()=>d.ancestors()
   }
   if(v.$flight&&role==='pilot'){
    api.sensor=()=>copy(find(v.$flight)?.v.f)
    api.actuate=cmd=>send(v.$flight,{cmd,at:S.time},p.id)
   }
   if(role){
    Object.assign(api,{
     frozen:id=>!find(id)||find(id).hold,
     flight:(id,path)=>spawn(path||'/Programs/飞控.js',{$flight:id},p.id,'pilot'),
     
     output:(id,key)=>{let q=find(id);return q&&!q.app?{view:copy(q.view),version:q.resourceVersion,resource:q.resourceVersion!==key?copy(q.resource):null}:null},list:()=>S.ps.map(info),stats:()=>({...d.stats(),...S.ledger?.totals}),children:()=>d.children(),tree:d.tree,
     clockPause:()=>{if(!S.parentId)S.state='paused'},manage:(id,a,value)=>d.manage(id,a,value,job.snapshot),configure:o=>{Object.assign(S.settings,copy(o));d.dirty()},
     setLimit:(k,n)=>{if(['budget','memory','storage','rate'].includes(k))S[k]=k==='rate'?Math.max(.1,+n||1):Math.max(k==='budget'?10:0,Math.floor(+n||0))},
     control:(id,k,n)=>{let x=find(+id);if(x){if(k==='end')end(x);if(k==='hold')x.hold=!x.hold;if(k==='cap')x.cap=Math.max(0,Math.floor(n))}},
     batch,remove:path=>{delete S.fs[path];S.rev++;d.dirty()},
     service:(name,o)=>spawn('/System/'+name+'.js',o,p.id,name),
     open:(app,o)=>send(S.wm,{a:'launch',app,o},p.id),
     close:()=>send(S.wm,{a:'close',w:p.win,force:true},p.id),
     clipboard:d.clipboard,transfer:d.transfer,exportFile:d.exportFile,
     broadcast:o=>d.broadcast(p.win,o),subscribe:(...a)=>d.subscribe(p.win,...a),notifications:()=>copy(S.notes),
     compile:d.install,unproject:d.unproject,project:(id)=>d.project(id,p.win,role),
     childState:id=>({dirty:find(id)?.v.dirty||find(id)?.v.editing}),poke:id=>{let x=find(id);if(x)x.wait=false}
    })
   }
   if(wm){
     let desk={}
     for(let key of ['windows','settings','wid','focus','menu','mx','my','parentId','id'])Object.defineProperty(desk,key,{get:()=>S[key],set:x=>S[key]=x})
     Object.assign(api,{desk,start:spawn,stop:id=>end(find(id)),size:d.bounds})
   }
   try{
    d.execute(p.code,api,v,{...job.data,from:job.from,units,stamp:job.time})
    if(wm)S.rendered=JSON.stringify([S.windows,S.settings,S.focus,d.children().map(c=>c.state)]);let extra=Math.min(units,spent);p.used+=extra;p.total+=extra;left-=extra
    if(p.dead)continue
    if(spent>extra)p.job={left:spent-extra,settle:true}
    else if(p.exiting){end(p);continue}
    p.mem=512+size(p.code)+d.processSize(p)+size(p.effects)+size(p.view)+size(p.q)+size(p.log)+(p.graphics||0)
    if(!d.room(0)&&role!=='tasks'&&!wm&&p.mem>p.prevMem)throw Error('内存配额不足')
   }catch(err){end(p,err.message);if(wm)throw err}
 }
 S.used=budget-left
 S.ledger={rows:{},totals:{used:S.used,grant:budget,kcost:S.kcost,time:S.time}}
 for(let p of S.ps)S.ledger.rows[p.id]={total:p.total,used:p.used,kcost:p.kcost,inner:p.inner}
 return S.used
}
