export function controls(){
 function esc(x=''){return String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')}
 function attr(o={}){return Object.entries(o).map(([k,x])=>' data-'+k+'="'+esc(x)+'"').join('')}
 function test(t){return t?' data-testid="'+t+'"':''}
 function icon(n){return '<i class="ico i-'+esc(n)+'"></i>'}
 function b(a,label,t='',o={},cl=''){return '<button class="'+cl+'" data-a="'+a+'"'+test(t)+attr(o)+'>'+label+'</button>'}
 function input(a,val,t,other='',o={}){return '<input data-a="'+a+'" value="'+esc(val)+'"'+test(t)+attr(o)+' '+other+'>'}
 function select(a,x,opts,t,o={}){return '<select data-a="'+a+'"'+test(t)+attr(o)+'>'+opts.map(y=>{let [v,l]=Array.isArray(y)?y:[y,y];return '<option value="'+esc(v)+'" '+(v==x?'selected':'')+'>'+esc(l)+'</option>'}).join('')+'</select>'}
 function parent(path){return path.slice(0,path.lastIndexOf('/'))||'/'}
 function name(path){return path.split('/').pop()}
 function join(dir,n){return (dir==='/'?'':dir)+'/'+n}
 function format(t){return [Math.floor(t/60),Math.floor(t%60)].map(x=>('0'+x).slice(-2)).join(':')+'.'+Math.floor(t*10%10)}
 function projects(os,v,e){
   if(e.key==='Escape')v.projects=false
   if(e.a==='project')v.projects=!v.projects
   if(e.a==='target'){os.project(e.id);v.projects=false}
   return v.projects?'<div class="float"><b>投送至桌面</b>'+os.ancestors().map(x=>b('target',icon('system')+esc(x.name),'project-target',{id:x.id,'target-system-id':x.id})).join('')+b('project','取消')+'</div>':''
 }
 return {esc,attr,test,icon,b,input,select,parent,name,join,format,projects}
}

export function wm(os,v,e){
 const S=os.desk,W=S.windows,{w,h}=os.size(),root=!S.parentId
 const names={files:'文件管理器',spreadsheet:'电子表格',widgets:'小组件',browser:'浏览器',tasks:'任务管理器',editor:'编辑器',settings:'设置',help:'使用指南',charts:'图表工作台',player:'场景播放器',system:'子系统',manager:'系统树',projection:'投送',notice:'通知中心',console:'程序终端'}
 const apps=root?['files','browser','spreadsheet','widgets','manager','editor','tasks','settings','help']:['files','player','charts','manager','editor','tasks','settings','help']
 const get=id=>S.windows.find(x=>x.id===id)
 function focus(x){
   if(!x)return
   // 调整窗口层叠与焦点规则
   S.windows=S.windows.filter(y=>y!==x).concat(x)
   x.min=false;S.focus=x.id
 }
 function next(){S.focus=S.windows.filter(x=>!x.min).at(-1)?.id}
 function launch(app,o={}){
   let old=S.windows.find(x=>x.app===app&&(app==='system'?o.kid===x.kid:app==='projection'?o.source===x.source&&o.sw===x.sw:!['player','charts','console','editor','spreadsheet'].includes(app)||app!=='player'&&o.path&&x.path===o.path))
   if(old){if(app==='notice'&&S.focus===old.id&&!old.min){old.min=true;next();return}focus(old);if(o.path&&app==='files')os.send(old.pid,{a:'dir',path:o.path});return}
   let wide=app==='system'||app==='player'||app==='projection'
   let [mw,mh]=({system:[w-(root?135:56),h-28],player:[w-112,h-54],projection:[w*.79,h*.86],browser:[w*.84,h*.86],widgets:[670,600],notice:[366,480],tasks:[1000,620],spreadsheet:[920,606],settings:[670,534],files:[788,522],help:[840,690],manager:[710,500]})[app]||[856,580]
   mw=Math.min(w,mw);mh=Math.min(h,mh)
   let i=++S.wid,id=S.id+'-w'+i
   let x={id,app,path:o.path,title:o.title||names[app],x:Math.round(wide?(w-mw)*.86:Math.max(0,(w-mw)/2+(i%4)*13)),y:Math.round((h-mh)/2),w:mw,h:mh}
   if(app==='system'||app==='projection')Object.assign(x,o)
   else{
    x.pid=os.start('/System/'+app+'.js',o,0,app,id)
    if(!os.list().some(t=>t.id===x.pid&&!['结束','异常'].includes(t.state)))return
    os.send(x.pid,{a:'init',path:o.path})
   }
   if(app==='notice'){x.x=w-mw-10;x.y=h-mh-8}
   focus(x)
 }
 function close(x){
   if(x.source)os.unproject(x.source,x.sw)
   if(x.pid)os.stop(x.pid)
   S.windows=S.windows.filter(y=>y!==x);next()
 }
 // 控件命中。设备提供指针下的矩形候选与控件标记。
 function hit(){
   if(!e.hits?.length)return get(e.w)
   // 从最上层开始测试；将 reverse() 去掉可试验穿透
   let target=S.windows.slice().reverse().find(x=>!x.min&&e.hits.some(h=>h.w===x.id))
   if(!target)return get(e.w)
   let record=e.hits.find(h=>h.w===target.id)
   if(record.w!==e.w)Object.assign(e,record)
   delete e.hits
   return target
 }
 let x=hit(),a=e.a
 const deskActions=['focus','move','min','max','close','left','right','front','task','dismiss','yes','pause','resume','step','restart','kernel','snap','stop','back','systemTools']
 if(e.raw&&a!=='searchGo'&&a!=='key'&&a!=='search'&&a!=='selectIcon'&&a!=='context'&&a!=='systemTools'){S.menu='';v.search=''}
 if(e.content&&x){
   if(e.raw&&a!=='input'&&a!=='key')focus(x)
   if(x.pid)os.send(x.pid,{...e,content:false})
   if(x.app==='projection')os.transfer('input',x.source,x.sw,e)
 }else if(a==='boot'){if(!root)launch('player')}
 else if(a==='launch')launch(e.app,e.o||{})
 else if(a==='selectIcon'){v.selected=e.app;S.focus=null}
 else if(a==='start'){S.menu=e.was?'':'start';v.search=''}
 else if(a==='search')v.search=e.value
 else if(a==='searchGo'){let choice=apps.find(k=>names[k].includes(v.search||'')||k.includes(v.search||''));if(choice)launch(choice);S.menu=''}
 else if(a==='context'){S.menu='context';S.mx=Math.max(0,Math.min(w-208,e.x));S.my=Math.max(0,Math.min(h-222,e.y))}
 else if(a==='dismiss'||a==='key'&&e.key==='Escape'){S.menu='';v.selected='';if(a==='dismiss'&&e.clearFocus)S.focus=null}
 else if(a==='welcome')launch('editor',{path:'/Documents/欢迎.txt'})
 else if(a==='new')os.manage('','new')
 else if(a==='openSystem')launch('system',{kid:e.id,title:e.id})
 else if(a==='unproject'){if(x)close(x);os.note('投送已结束')}
 else if(a==='title'){if(x){x.title=e.title;if(e.path)x.path=e.path}}
 else if(a==='systemTools'){S.menu=S.menu==='tools'?'':'tools';v.kid=e.id;S.mx=Math.max(0,Math.min(w-220,e.x));S.my=Math.min(h-312,e.y)}
 else if(a==='back'){if(x){x.min=true;next()}}
 else if(['pause','resume','step','restart','snap','stop'].includes(a)){os.manage(e.id,a)}
 else if(a==='kernel')launch('editor',{path:'/Kernels/'+e.id+'.js'})
 else if(a==='yes'){os.manage(v.confirm,'stop');v.confirm=''}
 else if(a==='cancel')v.confirm=''
 else if(x){
   if(a==='task'&&S.focus===x.id&&!x.min||a==='min'){x.min=true;next()}
   else if(a==='close'){
    if(x.kid)v.confirm=x.kid
    else if(!e.force&&os.childState(x.pid)?.dirty)os.send(x.pid,{a:'closing'})
    else close(x)
   }else{
    focus(x)
    if(a==='max')x.mode=x.mode==='max'?'':'max'
    if(a==='left'||a==='right')x.mode=a
    if(a==='move'){x.mode='';x.w=e.width;x.h=e.height;x.x=Math.min(w-96,Math.max(0,e.x));x.y=Math.min(h-36,Math.max(0,e.y))}
   }
 }
 
 {
  let desks=apps.map(k=>b('selectIcon',icon(k)+'<span>'+names[k]+'</span>','desktop-icon',{'app-id':k,app:k,dbl:'launch'},v.selected===k?'sel':'')).join('')
  desks+=b('selectIcon',icon('doc')+'欢迎.txt','desktop-icon',{'file-path':'/Documents/欢迎.txt',app:'welcome',dbl:'welcome'})

  let start=b('start',icon('logo'),'start-toggle',{was:S.menu==='start'?'1':''})+apps.slice(0,root?4:3).map(k=>b('launch',icon(k),k==='widgets'?'widgets-toggle':'pin-'+k,{app:k})).join('')+b('new',icon('new')+'<strong>新建系统</strong>','system-new')
  let running=S.windows.slice().sort((a,b)=>a.id.localeCompare(b.id)).map(y=>b('task',icon(y.app)+'<span>'+esc(y.title)+'</span>','taskbar-item',{'window-id':y.id,w:y.id},S.focus===y.id?'active':'')).join('')
  let tray=b('launch',icon('settings'),'quick-settings',{app:'settings'})+b('launch','<em></em>'+esc(S.id),'tree-toggle',{app:'manager'})+b('launch','<time></time>','clock',{app:root?'widgets':'manager'})+b('launch',icon('bell'),'notifications-toggle',{app:'notice'})
  let menu=''
  if(S.menu==='start')menu='<section class="start" data-testid="start-menu">'+input('search',v.search,'start-search','placeholder="搜索应用"')+'<h3>应用</h3><div>'+apps.filter(k=>names[k].includes(v.search||'')||k.includes(v.search||'')).map(k=>b('launch',icon(k)+names[k],'launch-'+k,{app:k})).join('')+'</div><footer>'+icon('logo')+esc(S.settings.name)+'　/　'+S.id+'</footer></section>'
  if(S.menu==='context')menu='<section class="menu" style="left:'+S.mx+'px;top:'+S.my+'px">'+b('new',icon('new')+'新建子系统')+['files','manager','settings','help'].map(k=>b('launch',icon(k)+names[k],'',{app:k})).join('')+'</section>'
  if(S.menu==='tools')menu='<section class="menu" style="left:'+S.mx+'px;top:'+Math.max(0,S.my)+'px">'+['step','snap','kernel','restart'].map((k,i)=>b(k,['单步 · 20 ms','创建快照','打开内核源文件','重启系统'][i],k==='kernel'?'kernel-open':'system-'+k,{id:v.kid,'target-system-id':v.kid})).join('')+b('launch','管理系统树','',{app:'manager'})+'</section>'
  if(v.confirm)menu='<div class="shade"><section><h3>停止 '+v.confirm+' 和全部后代？</h3>未保存的进度将丢失。<footer>'+b('cancel','取消')+b('yes','停止系统','','','primary')+'</footer></section></div>'
  let frames={}
  for(let win of S.windows){
    let tools='',id=win.kid
    if(id){
     let state=os.children().find(c=>c.id===id)?.state
     let ctl=(a,t,key)=>b(a,t,key||'system-'+a,{id,'target-system-id':id})
     tools='<em></em> '+({paused:'暂停',running:'运行中',error:'错误',stopped:'已停止'})[state]+'　'+ctl('back','↑ 父桌面')+(state==='paused'?ctl('resume','▷ 继续'):ctl('pause','Ⅱ 暂停'))+ctl('step','单步')+ctl('kernel','内核','kernel-open')+ctl('restart','重启')+ctl('systemTools','•••')
    }
    frames[win.id]=icon(win.app)+'<strong>'+esc(win.title)+'</strong><div class="childtools">'+tools+'</div>'+b('min','─','window-minimize')+b('max',win.mode==='max'?'❐':'□','window-maximize')+b('close','×','window-close')
  }
  os.display({desks,start,running,tray,menu,frames})
 }
}

