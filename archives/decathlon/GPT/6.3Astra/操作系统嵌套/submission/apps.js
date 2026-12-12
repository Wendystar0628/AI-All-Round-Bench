export function files(os,v,e){
 let a=e.a,p=e.path
 if(e.ctrl)a=({c:'copy',x:'cut',v:'paste'})[e.key]||a
 if(!v.op&&!v.replace&&e.key==='Enter')a='open'
 if(e.key==='Delete'&&!v.op)a='delete'
 if(e.key==='F2')a='rename'
 v.dir??='/Demo';v.sel??=[]
 const path=v.sel[0],dir=v.dir
 function go(f){if(f!=='/'&&!os.stat(f).dir){os.note('目录不存在');return}v.dir=f;v.sel=[];v.ctx=false}
 function save(f,x){let r=os.write(f,x);if(r===true){os.note('已保存 '+f);return true}os.note(r)}
 function move(f,to,del=true){
  if(f===to||to.startsWith(f+'/'))return
  if(os.paths().includes(to)){os.note('目标已存在');return}
  let group=os.paths().filter(x=>x===f||x.startsWith(f+'/'))
  if(!group.length){os.note('来源不存在');return false}
  let result=os.batch(group.map(x=>[to+x.slice(f.length),os.read(x)]),del?group:[])
  os.note(result===true?(del?'已移动至 ':'已复制到 ')+to:result)
  return result===true
 }
 function type(f){return os.stat(f).dir?'folder':f.endsWith('.sheet')?'spreadsheet':/\.(scene|flight)$/.test(f)?'player':f.endsWith('.snap')?'system':f.endsWith('.js')||f.endsWith('.loom')?'editor':'doc'}
 function open(f){
   if(!f)return
   let t=type(f)
   if(t==='folder')go(f)
   else if(t==='system')os.open('manager')
   else if(t==='player'&&os.system==='outer')os.note('拖入子系统后打开场景')
   else os.open(t==='doc'||t==='spreadsheet'&&os.system!=='outer'?'editor':t,{path:f})
 }
 if(a==='init'&&p||a==='dir')go(p)
 if(a==='up')go(parent(dir))
 if(a==='pick'||a==='context'){
   if(a==='context'){v.mx=e.localX??100;v.my=e.localY??20}
   if(e.shift&&path){let i=v.items.indexOf(path),j=v.items.indexOf(p);v.sel=v.items.slice(Math.min(i,j),Math.max(i,j)+1)}
   else if(e.ctrl)v.sel=v.sel.includes(p)?v.sel.filter(x=>x!==p):[...v.sel,p]
   else if(a!=='context'||!v.sel.includes(p))v.sel=p?[p]:[]
   v.ctx=a==='context'
 }else if(a)v.ctx=false
 if(a==='open')open(p||path)
 if(a==='edit'&&path&&!os.stat(path).dir)os.open('editor',{path})
 if(['rename','file','folder'].includes(a)){v.op=a;v.newName=a==='rename'?name(path||''):(a==='file'?'新建.txt':'新建文件夹')}
 if(a==='newName')v.newName=e.value
 if(a==='confirm'||e.key==='Enter'&&v.op){
   if(v.newName&&v.newName!=='.'&&v.newName!=='..'&&!v.newName.includes('/')){
    let f=join(dir,v.newName)
    if(os.paths().includes(f))os.note('同名文件已存在')
    else if(v.op==='rename'&&path)move(path,f)
    else save(f,v.op==='folder'?'@dir':'')
    v.op=''
   }
 }
 if(a==='copy'||a==='cut'){v.clip=v.sel;v.cut=a==='cut';os.note('已选 '+v.sel.length+' 项')}
 if(a==='paste'){
  for(let f of v.clip||[]){
   let target=join(dir,name(f))
   if(target===f&&v.cut)continue
   while(os.paths().includes(target))target=join(dir,'副本-'+name(target))
   move(f,target,v.cut)
  }
  if(v.cut)v.clip=[]
 }
 if(a==='delete'||a==='restore'){
  let trash=os.settings().trash||{}
  for(let f of v.sel){
   if(a==='restore'){
    if(move(f,trash[f]||'/Documents/'+name(f)))delete trash[f]
   }else if(dir==='/Trash'){
    os.batch([],os.paths().filter(x=>x===f||x.startsWith(f+'/')));delete trash[f];os.note('已永久删除 '+name(f))
   }else if(f==='/Trash')os.note('无法删除回收站')
   else{
    let to='/Trash/'+name(f),i=1
    while(os.paths().includes(to))to='/Trash/'+(i++)+'-'+name(f)
    if(move(f,to))trash[to]=f
   }
  }
  os.configure({trash});v.sel=[]
 }
 if(a==='export'&&path)os.exportFile(name(path),os.read(path))
 if(a==='dragOut'){
  let text=os.read(p)
  if(text==='@dir'||text==null)os.note('仅支持拖入文件')
  else if(!os.transfer('file',e.to,e.dest,{path:p,text,dir:e.dir,destEpoch:e.destEpoch}))os.note('目标不可用或已暂停')
 }
 if(a==='drop'||a==='imported'){
  let f=join(e.dir||v.dir,name(p))
  if(os.paths().includes(f))v.replace={f,text:e.text}
  else save(f,e.text)
 }
 if(a==='overwrite'&&v.replace){save(v.replace.f,v.replace.text);v.replace=null}
 if(a==='cancel'||e.key==='Escape'){v.replace=null;v.op=''}
 if(v.rev===os.version&&!a)return
 v.rev=os.version
 let nav=['/','/Demo','/Documents','/Downloads','/System','/Kernels','/Programs','/Trash'].map((f,i)=>b('dir',icon(['system','folder','doc','folder','settings','editor','tasks','trash'][i])+['本地磁盘','演示资源','文档','下载','系统','内核','程序','回收站'][i],'files-nav',{path:f,'file-path':f},f===v.dir?'active':'')).join('')
 // 文件排序规则
 v.items=os.paths().filter(f=>parent(f)===v.dir).sort((x,y)=>x.localeCompare(y))
 let items=v.items.map(f=>b('pick',icon(type(f))+'<span>'+esc(name(f))+'</span><small>'+esc(type(f)==='folder'?'文件夹':os.stat(f).length+' 字符')+'</small>','files-item',{path:f,'file-path':f,dbl:'open'},v.sel.includes(f)?'sel':'')).join('')
 let ops=['open','edit','copy','cut','paste','rename','delete','export'].map((k,i)=>b(k,['打开','编辑','复制','剪切','粘贴','重命名','删除','导出'][i],'files-'+k)).join('')+(v.dir==='/Trash'?b('restore','还原'):'')
 os.display('<div class="bar">'+b('up','↑')+'<b data-testid="files-path">'+esc(v.dir)+'</b><u></u>'+b('file','＋ 文件','files-new-file')+b('folder','＋ 文件夹','files-new-folder')+b('import','导入')+'</div><div class="bar">'+(v.ctx?'':ops)+'</div><div class="flex grow"><aside>'+nav+'</aside><div class="items grow" data-testid="files-list" data-dir="'+esc(v.dir)+'">'+(items||'<center>空文件夹 · 可拖入文件</center>')+'</div></div><footer>'+v.items.length+' 个项目　选中 '+v.sel.length+' 项　·　'+os.system+'</footer>'+(v.ctx?'<section class="menu" style="left:clamp(0px,'+v.mx+'px,100% - 205px);top:clamp(0px,'+v.my+'px,100% - 368px)">'+ops+'</section>':'')+(v.replace||v.op?'<div class="shade"><section><h3>'+(v.replace?'覆盖 '+esc(v.replace.f)+'？':'输入名称')+'</h3>'+(v.op?input('newName',v.newName):'')+'<footer>'+b('cancel','取消')+b(v.replace?'overwrite':'confirm','确定','','','primary')+'</footer></section></div>':''))
}

export function editor(os,v,e){
 let a=e.a
 if(a==='blank'&&v.dirty){os.open('editor');return}
 if(a==='init'||a==='blank'){v.path=e.path||'/Documents/新程序.loom';v.text=e.path?os.read(e.path):'!loom\nlog "你好，"+os.system\nend';v.dirty=false}
 if(a==='filename'){v.path=e.value;v.dirty=true}
 if(a==='text'){v.text=e.value;v.dirty=true}
 if(a==='findToggle'){v.search=!v.search;v.query='';v.match=-1}
 if(a==='query'){v.query=e.value;v.match=-1}
 if(a==='match'||a==='key'&&e.key==='Enter'&&v.search){let i=v.query?v.text.indexOf(v.query,(v.match??-1)+1):-1;v.match=i<0&&v.query?v.text.indexOf(v.query):i;v.jump=(v.jump||0)+1;if(v.match<0)os.note('没有匹配的文本')}
 if(a==='key'&&e.key==='Escape')v.search=false
 if(a==='closing'||a==='blankAsk'&&v.dirty)v.ask=true
 if(a==='cancel'||e.key==='Escape')v.ask=false
 if(a==='discard')os.close()
 if(a==='save'||a==='run'||a==='key'&&e.ctrl&&e.key==='s'){
  let r=os.write(v.path,v.text)
  if(r!==true)os.note(r)
  else{
   v.dirty=false;os.note('已保存 '+v.path)
   if(v.ask)os.close()
   if(v.path==='/System/compiler.js')os.note(os.compile(v.text))
   else if(a==='run'){v.pid=os.spawn(v.path,{});os.open('console',{target:v.pid})}
  }
 }
 if(a==='load'&&e.value){if(v.dirty)os.open('editor',{path:e.value});else{v.path=e.value;v.text=os.read(v.path);v.search=false;v.match=-1}}
 if(!a)return
 let title=(v.dirty?'● ':'')+name(v.path)+'　·　编辑器'
 if(v.title!==title||v.openPath!==v.path){v.title=title;v.openPath=v.path;os.request({a:'title',w:os.window,path:v.path,title})}
 os.display('<div class="bar">'+b('blank','新建')+select('load',v.path,[['','打开文件…'],...os.paths().filter(f=>/\.(js|loom|txt|scene|json)$/.test(f))])+'<u></u>'+b('findToggle','查找','editor-find')+b('save','保存','editor-save')+b('run','▷ 保存并运行','editor-run',{},'primary')+'</div><div class="bar">'+(v.dirty?'●':'')+input('filename',v.path,'editor-filename','class="grow"')+'</div>'+(v.search?'<div class="bar">'+input('query',v.query,'editor-query','class="grow" placeholder="输入关键字，回车定位"')+b('match','下一处','editor-next')+b('findToggle','收起')+'</div>':'')+'<textarea wrap="off" spellcheck="false" class="code grow" data-testid="editor-text" data-a="text" data-match="'+(v.search?v.match:-1)+'" data-count="'+(v.query?.length||0)+'" data-jump="'+(v.jump||0)+'">'+esc(v.text)+'</textarea><footer>LOOM　/　JavaScript　 ·　'+v.text.length+' 字符　'+(v.dirty?'未保存':'已载入')+'</footer>'+(v.ask?'<div class="shade"><section><h3>保存修改？</h3>'+b('cancel','取消')+b('discard','放弃')+b('save','保存')+'</section></div>':''))
}
export function terminal(os,v,e){
 let p=os.list().find(x=>x.id===v.target)
 if(p){
 let out=os.output(v.target,v.version)
 if(out?.view){
  if(e.a&&e.a!=='init')os.send(v.target,e)
  if(out.resource){v.version=out.version;os.resource(out.resource)}
  os.display(out.view)
 }else os.display('<div class="code grow">PID '+p.id+'　'+esc(p.name)+' · '+p.state+'\n'+esc(p.log.join('\n'))+'\n'+esc(p.error||'')+'</div>')
 }
}

export function tasks(os,v,e){
 let a=e.a
 if(a==='limit')os.setLimit(e.k,e.value)
 if(a==='rootPause')os.clockPause()
 if(a==='cap'||a==='hold'||a==='end')os.control(e.id,a,e.value)
 if(a==='details')v.pid=e.id
 if(!a&&os.time()<(v.next||0))return
 v.next=os.time()+180
 let t=os.stats(),ps=os.list(),p=ps.find(x=>x.id==v.pid)
 const units=n=>n>1048576?(n/1048576).toFixed(1)+' MiB':Math.ceil(n/1024)+' KiB'
 const meter=(label,n,d,txt,desc,color)=>{
  let pct=Math.min(100,n*100/Math.max(1,d))
  return '<div class="meter"><small>'+label+'</small><strong>'+txt+'</strong><i><span style="width:'+pct+'%;background:'+(n>d?'#dd504d':color)+'"></span></i><small>'+desc+'</small></div>'
 }
 let totals=meter('执行量 / 实际拨付',t.used,t.grant,t.used+' / '+t.grant,'内核 '+t.kcost+'　用户与承载 '+(t.used-t.kcost),'var(--a)')+meter('内存',t.mem,t.memory*1024,units(t.mem),'配额 '+units(t.memory*1024),'#8260df')+meter('虚拟磁盘',t.disk,t.storage*1024,units(t.disk),'配额 '+units(t.storage*1024),'#0caa8c')
 const chips={wm:'窗口管理',scene:'机体',fx:'特效',physics:'动力学',player:'时序',pilot:'飞控',charts:'图表',receiver:'数据接收',files:'文件',tasks:'进程管理'}
 let rows=ps.map(x=>{
  let done=['结束','异常'].includes(x.state),status=x.state
  let child=x.kid&&os.children().find(k=>k.id===x.kid)
  if(!done&&child&&child.state!=='running')status={paused:'暂停',error:'内核错误',stopped:'停止'}[child.state]
  if(!done&&x.cap===0)status='无额度'
  let title=b('details',(x.parent?'↳ '+x.parent+'　':'')+esc(x.name),'process-info',{id:x.id})
  let sub=x.kid?'内核 '+x.kcost+' / 内部 '+x.inner:chips[x.app]||''
  let credit=done?'—':input('cap',x.cap,x.kid?'tasks-grant':'','type="number" min="0"',{id:x.id,'target-system-id':x.kid||''})
  let buttons=done?'—':b('hold',x.state==='挂起'?'继续':'挂起','',{id:x.id})+b('end','结束','',{id:x.id},'danger')
  return '<tr data-pid="'+x.id+'" class="'+(x===p?'sel':'')+'"><td>'+x.id+'</td><td>'+title+(sub?'<small>'+sub+'</small>':'')+'</td><td><span class="state" data-value="'+status+'">'+status+'</span></td><td>'+x.used+' / '+x.total+'</td><td>'+x.left+'</td><td>'+Math.ceil(x.mem/1024)+'</td><td>'+x.queue+'</td><td>'+credit+'</td><td>'+buttons+'</td></tr>'
 }).join('')
 let details='点击进程名查看消息、变量位置、输出和错误'
 if(p){
   details='PID '+p.id+'　'+esc(p.name)+'　'+p.state+(p.pc!=null?'　PC '+p.pc:'')+'　'+p.left+' 单位待完成'
   if(p.preview.length)details+='\n收件箱　'+p.preview.map(m=>'来自 '+(m.from||'设备')+' · '+m.bytes+' B').join('　')
   if(p.error||p.log.length)details+='\n'+esc(p.error||p.log.join('\n'))
 }
 let config=['budget','memory','storage'].map((k,i)=>['步预算','内存 KiB','存储 KiB'][i]+input('limit',t[k],'tasks-'+k,'type="number" min="0"',{k})).join('')
 if(os.system==='outer')config+=select('limit',t.rate,[.5,1,2,4].map(x=>[x,x+'×']),'root-rate',{k:'rate'})+b('rootPause','暂停根系统')
 os.display('<div class="bar config">'+config+'<u></u><b>'+os.system+'　'+((t.time||0)/1000).toFixed(2)+' s</b></div><div class="meters">'+totals+'</div><div class="grow scroll"><table class="process"><thead><tr>'+['PID','进程 / 父级','状态','上步 / 累计','剩余','KiB','消息','上限','管理'].map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'+(t.web?'<footer>Chromium 网页视图 × '+t.web+'　独立执行</footer>':'')+'<div class="output">'+details+'</div>')
}
export function manager(os,v,e){
 let a=e.a,id=e.id
 if(a==='new'||['pause','resume','step','restart','snap','stop','speed','restore','fork'].includes(a))os.manage(id,a,e.value||e.path)
 if(a==='show')os.request({a:'openSystem',id})
 if(a==='kernel')os.open('editor',{path:'/Kernels/'+id+'.js'})
 if(!a&&os.time()<(v.next||0))return
 v.next=os.time()+250
 let tree=os.tree(),labels={paused:'暂停',running:'运行',error:'内核错误',stopped:'已停止',held:'挂起'}
 function branch(x){
  return '<div class="branch">'+x.children.map(c=>'<div><b>'+esc(c.name)+'</b>　<small>'+labels[c.state]+'　'+(c.time/1000).toFixed(2)+' s　'+c.count+' 个进程</small>'+branch(c)+'</div>').join('')+'</div>'
 }
 let cards=tree.map(x=>{
 let o={id:x.id,'target-system-id':x.id},k=x.state==='paused'?'resume':'pause'
 let keys=b('show','查看','system-show',o)
 if(['running','paused'].includes(x.state))keys+=b(k,k==='pause'?'暂停':'继续','system-'+k,o)+(k==='resume'?b('step','单步 20 ms','system-step',o):'')+select('speed',x.rate,[.25,.5,1,2,4,8].map(n=>[n,n+'×']),'system-rate',o)+b('snap','快照','system-snapshot',o)
 keys+=b('kernel','内核','kernel-open',o)+b('restart',x.state==='stopped'?'启动':'重启','system-restart',o)+(x.state==='stopped'?'':b('stop','停止','system-stop',o,'danger'))
 return '<article class="node"><div class="row">'+icon('system')+'<b>'+esc(x.name)+'</b><span class="state" data-value="'+labels[x.state]+'">'+labels[x.state]+'</span><u></u><small>'+x.id+'　'+(x.time/1000).toFixed(2)+' s　'+x.count+' 个进程</small></div>'+(x.error?'<p data-testid="kernel-error">'+esc(x.error)+'</p>':'')+'<div class="bar">'+keys+'</div>'+branch(x)+'</article>'
 }).join('')
 let snaps=os.paths().filter(x=>x.endsWith('.snap')).reverse()
 os.display('<div class="bar treebar">'+icon('system')+'<b>'+esc(os.ancestors().reverse().map(x=>x.id).concat(os.system).join('　›　'))+'</b><u></u>'+b('new','＋ 新建子系统','tree-new',{},'primary')+'</div><div class="scroll grow pad"><h3>直属系统　<small>'+tree.length+' 台</small></h3>'+(cards||'<center>点击右上角新建子系统</center>')+'<h3>本地快照　<small>'+snaps.length+' 份</small></h3>'+snaps.map(path=>'<article class="row">'+icon('doc')+esc(name(path))+'<small>'+Math.ceil(os.stat(path).length*2/1024)+' KiB</small><u></u>'+b('restore','恢复','snapshot-restore',{path})+b('fork','分叉','snapshot-fork',{path},'primary')+'</article>').join('')+(snaps.length?'':'<small>点击系统卡片上的快照，将当前子树存入文档。</small>')+'</div>')
}
export function settings(os,v,e){
 let s=os.settings()
 if(e.a==='option'){s[e.k]=e.value;os.configure(s)}
 if(e.a==='name'){s.name=e.value;os.configure(s)}
 if(!e.a&&v.dnd===s.dnd)return
 v.dnd=s.dnd
 function opts(k,arr){return arr.map((x,i)=>b('option',k==='accent'?'':k==='scale'?x+'%':['镜湖','灯塔','青岚','夜航'][i],'settings-'+k,{value:x,k},(s[k]==x?'sel ':'')+k)).join('')}
 os.display('<div class="pad scroll grow"><h2>个性化　<small>'+os.system+'</small></h2>桌面名称　'+input('name',s.name)+'<h3>壁纸</h3><div class="row">'+opts('wallpaper',[0,1,2,3])+'</div><h3>强调色</h3><div class="row">'+opts('accent',['#1479ed','#7352de','#079980','#d85570','#cd7018','#30527c'])+'</div><h3>界面缩放</h3>'+opts('scale',[80,90,100,110,125,150])+'<hr>'+b('option',s.dnd?'关闭免打扰':'开启免打扰','',{k:'dnd',value:s.dnd?'':'on'})+'</div>')
}
export function notice(os,v,e){
 let s=os.settings()
 if(e.a==='dnd'){s.dnd=!s.dnd;os.configure(s)}
 os.display('<div class="bar"><b>通知中心</b><u></u>'+b('dnd',s.dnd?'免打扰已开':'免打扰')+'</div><div class="pad scroll grow">'+(os.notifications().map(x=>'<article>'+esc(x.msg)+'<br><small>'+format(x.time/1000)+'</small></article>').join('')||'暂无通知')+'</div>')
}
export function help(os,v,e){
 if(!e.a)return
 if(!v.parts){
   let docs=(os.read('/Documents/指南.txt')||'指南文件缺失').split(/\n\n(?=\d\d　)/)
   v.parts=docs.map((s,i)=>({title:i?s.split('\n')[0]:'开始使用',body:s.slice(s.indexOf('\n')+1).trim()}))
   v.page=0
 }
 if(e.a==='page')v.page=+e.page
 let p=v.parts[v.page],text=p.body.split('\n\n').map(part=>{
  let code=/^(!loom|function |\{)/.test(part)
  return code?'<pre>'+esc(part)+'</pre>':'<p>'+esc(part)+'</p>'
 }).join('')
 let nav=v.parts.map((x,i)=>b('page',esc(x.title),'manual-page',{page:i},i===v.page?'active':'')).join('')
 os.display('<div class="bar treebar">'+icon('help')+'<b>岚屿使用指南</b><u></u><small>'+os.system+'　·　'+(v.page+1)+' / '+v.parts.length+'</small></div><div class="flex grow guide"><aside>'+nav+'</aside><div class="grow scroll manual" id="guide-'+v.page+'"><h2>'+esc(p.title)+'</h2>'+text+(v.page+1<v.parts.length?b('page','下一节　›','manual-next',{page:v.page+1},'primary'):'')+'</div></div>')
}

