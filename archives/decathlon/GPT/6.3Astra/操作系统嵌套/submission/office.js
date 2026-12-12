export function spreadsheet(os,v,e){
 const col=i=>String.fromCharCode(65+i),xy=k=>[k.charCodeAt(0)-65,+k.slice(1)]
 function rect(a,z=a){
 let [x,y]=xy(a),[i,j]=xy(z),rows=[]
 for(let r=Math.min(y,j);r<=Math.max(y,j);r++){let row=[];for(let c=Math.min(x,i);c<=Math.max(x,i);c++)row.push(col(c)+r);rows.push(row)}
 return rows
 }
 function calc(){
 let res={},stack=[]
 function ref(k){
  if(!/^[A-Z]([1-9]|[1-9]\d|100)$/.test(k))throw '#REF!'
  if(stack.includes(k))throw '#循环!'
  if(k in res)return res[k]
  let s=String(v.cells[k]??'')
  if(!s.startsWith('='))return res[k]=s
  stack.push(k)
  let toks=s.slice(1).toUpperCase().replace(/\s/g,'').match(/SUM|[A-Z]+\d+|\d*\.?\d+|./g)||[],i=0
  function num(x){if(isNaN(+x))throw String(x).startsWith('#')?x:'#VALUE!';return +x}
  function expect(t){if(toks[i++]!==t)throw '#格式!'}
  function expr(level=0){
   let t=toks[i++],x
   if(t==='('){x=expr();expect(')')}
   else if(t==='-')x=-expr(3)
   else if(t==='SUM'){
    expect('(');x=0
    do{
     if(toks[i+1]===':'){
      let l=toks[i],r=toks[i+2];i+=3
      ref(l);ref(r)
      for(let k of rect(l,r).flat()){let y=ref(k);if(!isNaN(+y)||String(y).startsWith('#'))x+=num(y)}
     }else x+=expr()
    }while(toks[i]===','&&i++)
    expect(')')
   }else x=num(/^[A-Z]/.test(t)?ref(t):t)
   while(i<toks.length){
    let op=toks[i],pr=['+','-'].includes(op)?1:['*','/'].includes(op)?2:0
    if(pr<=level)break
    i++;let y=expr(pr)
    if(op==='/'&&!y)throw '#DIV/0!'
    x=op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:x/y
   }
   return x
  }
  try{res[k]=expr();if(i<toks.length)throw '#格式!'}catch(err){res[k]=String(err)}
  stack.pop();return res[k]
 }
 for(let k in v.cells)ref(k)
 v.values=res;v.ver++;os.broadcast({path:v.path,values:res,version:v.ver})
 }
 function load(path){
 let data=path?JSON.parse(os.read(path)||'{}'):{}
 Object.assign(v,{cells:data.cells||{},bold:data.bold||{},path:path||'/Documents/工作簿'+os.id+'.sheet',ver:0,sel:'A1',end:'A1',undo:[],redo:[],dirty:false,editing:false})
 calc()
 }
 const state=()=>JSON.stringify([v.cells,v.bold])
 function before(){v.undo.push(state());v.undo=v.undo.slice(-50);v.redo=[]}
 function commit(){v.dirty=true;v.editing=false;calc()}
 function set(k,t){before();v.cells[k]=t;commit()}
 let a=e.a,key=e.key
 if(a==='init')load(e.path)
 if(!a)return
 if(a==='filename'){v.path=e.value;v.dirty=true}
 if(a==='cell'||a==='range'||a==='editCell'){
  if(v.editing)set(v.sel,v.draft)
  if(!e.shift&&a!=='range')v.sel=e.addr
  v.end=e.addr;v.editing=a==='editCell';v.draft=v.cells[v.sel]||''
 }
 if(a==='formula'||a==='inline'){v.editing=true;v.draft=e.value}
 if(a==='key'&&key==='Enter'){
   if(v.editing||e.field==='formula'||e.field==='inline')set(v.sel,e.value??v.draft)
   let [x,y]=xy(v.sel);v.end=v.sel=col(x)+Math.min(100,y+1)
 }
 if(key==='Escape')v.editing=false
 if(key?.startsWith('Arrow')&&!v.editing){let [x,y]=xy(v.end);v.end=col(Math.min(25,Math.max(0,x+(key==='ArrowRight')-(key==='ArrowLeft'))))+Math.min(100,Math.max(1,y+(key==='ArrowDown')-(key==='ArrowUp')));if(!e.shift)v.sel=v.end}
 let range=rect(v.sel,v.end),sel=range.flat()
 if(e.ctrl)a=({c:'copy',v:'paste',z:'undo',y:'redo',s:'save',b:'bold'})[key]||a
 if(a==='copy'){
 let txt=range.map(r=>r.map(k=>v.values[k]??'').join('\t')).join('\n')
 v.copied={txt,x:xy(range[0][0])[0],y:xy(range[0][0])[1],fields:range.map(row=>row.map(k=>[v.cells[k]||'',!!v.bold[k]]))};os.clipboard(txt);os.note('已复制 '+sel.length+' 个单元格')
 }
 if(a==='paste'){
 let [x,y]=xy(v.sel);before()
 let txt=(e.text??os.clipboard()??'').replace(/\r/g,'')
 if(v.copied?.txt===txt){
  let dx=x-v.copied.x,dy=y-v.copied.y
  v.copied.fields.forEach((row,i)=>row.forEach(([raw,bold],j)=>{
   if(x+j>=26||y+i>100)return
   let key=col(x+j)+(y+i)
   v.cells[key]=String(raw).startsWith('=')?raw.replace(/\b([A-Z])(\d+)\b/gi,(_,c,n)=>{
    let i=c.toUpperCase().charCodeAt(0)-65+dx,k=+n+dy
    return i<0||i>25||k<1||k>100?'A0':col(i)+k
   }):raw
   v.bold[key]=bold
  }))
 }else txt.split('\n').forEach((row,i)=>row.split('\t').forEach((val,j)=>{if(x+j<26&&y+i<=100)v.cells[col(x+j)+(y+i)]=val}))
 commit()
 }
 if(a==='bold'||key==='Delete'){before();for(let k of sel)if(a==='bold')v.bold[k]=!v.bold[k];else delete v.cells[k];commit()}
 if((a==='undo'||a==='redo')&&v[a].length){
 v[a==='undo'?'redo':'undo'].push(state());[v.cells,v.bold]=JSON.parse(v[a].pop());commit()
 }
 if(a==='new')os.open('spreadsheet')
 if(a==='open'&&e.value&&e.value!==v.path){if(v.dirty||v.editing){v.ask=true;v.openNext=e.value}else os.open('spreadsheet',{path:e.value})}
 if(a==='closing')v.ask=true
 if(a==='discard'){if(v.openNext)os.open('spreadsheet',{path:v.openNext});os.close()}
 if(a==='cancel'||key==='Escape'){v.ask=false;v.openNext=null}
 if(a==='save'){
  if(v.editing)set(v.sel,v.draft)
  let r=os.write(v.path,JSON.stringify({cells:v.cells,bold:v.bold}))
  if(r===true){v.dirty=false;os.note('工作簿已保存');if(v.ask){if(v.openNext)os.open('spreadsheet',{path:v.openNext});os.close()}}else os.note(r)
 }
 let title=(v.dirty?'● ':'')+name(v.path)+'　·　电子表格'
 if(v.title!==title||v.openPath!==v.path){v.title=title;v.openPath=v.path;os.request({a:'title',w:os.window,path:v.path,title})}
 let grid='<thead><tr><th></th>'
 for(let j=0;j<26;j++)grid+='<th>'+col(j)+'</th>'
 grid+='</tr></thead><tbody>'
 for(let i=1;i<=100;i++){
 grid+='<tr><th>'+i+'</th>'
 for(let j=0;j<26;j++){
 let k=col(j)+i,x=v.values[k]??''
 grid+='<td data-a="cell" data-dbl="editCell" data-addr="'+k+'" data-testid="sheet-cell" data-cell-address="'+k+'" class="'+(sel.includes(k)?'sel ':'')+(v.sel===k?'current ':'')+(String(x).startsWith('#')?'bad ':'')+(v.bold[k]?'bold':'')+'">'+(v.editing&&v.sel===k?input('inline',v.draft,'sheet-inline'):esc(x))+'</td>'
 }
 grid+='</tr>'
 }
 os.display('<div class="bar">'+b('new','新建')+select('open','',[['','打开'],...os.paths().filter(f=>f.endsWith('.sheet')).map(f=>[f,name(f)])])+(v.dirty?'●':'')+input('filename',v.path,'sheet-filename','class="grow"')+b('save','保存','sheet-save',{},'primary')+'</div><div class="bar">'+b('undo','撤销')+b('redo','重做')+b('bold','<b>B</b>')+b('copy','复制')+b('paste','粘贴')+'<u></u>版本 '+v.ver+'</div><div class="bar"><b>'+v.sel+'</b>　ƒx '+input('formula',v.editing?v.draft:v.cells[v.sel]??'','sheet-formula','class="grow"')+'</div><div class="scroll grow"><table class="sheet" data-testid="sheet-grid">'+grid+'</tbody></table></div><footer>工作表 1　 ·　'+sel.length+' 项</footer>'+(v.ask?'<div class="shade"><section><h3>保存工作簿？</h3>'+b('cancel','取消')+b('discard','放弃')+b('save','保存')+'</section></div>':''))
}

export function receiver(os,v,e){
 if(e.packet)os.send(os.parent,e)
 os.waitMessage()
}
export function charts(os,v,e){
 let a=e.a,ports=os.ports()
 if(a==='init'){Object.assign(v,{rx:os.service('receiver',{}),range:'A1:D4',label:'A',series:'D',type:'bar',state:'未连接',rows:[]})}
 if(!ports.some(p=>p.id===v.source))v.source=ports[0]?.id||''
 if(['range','label','series','source','type'].includes(a))v[a]=e.value
 if(a==='connect'){
 let cols=v.series.toUpperCase().split(/[,， ]+/).filter(Boolean)
 let bounds=/^([A-Z])[1-9]\d*:([A-Z])[1-9]\d*$/.exec(v.range.toUpperCase())
 if(!bounds||!cols.length||[...cols,v.label.toUpperCase()].some(k=>k.length!==1||k<bounds[1]||k>bounds[2])){os.note('请检查区域与列名，例如 A1:D4 及 B,D');return}
 let r=os.subscribe(v.source,v.range,v.rx)
 if(r.error){os.note(r.error);v.state=r.error;v.token=null;v.request=null}
 else{v.state='等待数据';v.token=r.token;v.request={title:r.path,cols,key:v.label.toUpperCase()}}
 }
 if(a==='disconnect'){os.subscribe();v.token=null;v.request=null;v.state='已断开'}
 if(e.packet&&e.token===v.token){
   if(e.closed){if(!v.state.startsWith('已恢复'))v.state='数据源已关闭';v.token=null;v.request=null}
   else if(v.request||e.version>v.version){
    if(v.request){
     Object.assign(v,v.request,{request:null,point:''})
     if(!v.state.startsWith('已恢复'))v.state='已连接'
    }
    v.version=e.version
    let [header,...data]=e.packet
    v.headers=v.cols.map(c=>header[c]||c)
    v.old=v.rows
    // 取值规则
    v.rows=data.map(r=>({label:r[v.key],nums:v.cols.map(c=>isFinite(r[c])?Number(r[c]):0)}))
    v.since=os.time()
   }
 }
 if(a==='point')v.point=v.point===e.value?'':e.value
 let t=Math.min(1,(os.time()-(v.since??-600))/450)
 if(!a&&!e.packet&&v.t===1&&JSON.stringify(ports)===v.ports)return
 v.ports=JSON.stringify(ports);v.t=t
 let colors=['#247bfa','#06ac99','#f9a23c','#925ae7','#df5271'],rows=v.rows
 let svg='',legend=''
 if(rows.length){
 let values=rows.flatMap(r=>r.nums),top=Math.max(...values,0),low=Math.min(0,...values),span=top-low||1,pow=10**Math.floor(Math.log10(span/5)),unit=[1,2,2.5,4,5,10].find(x=>x*pow>=span/5)*pow
 let max=Math.max(unit,Math.ceil(top/unit)*unit),min=Math.floor(low/unit)*unit,step=640/rows.length,Y=n=>280-(n-min)/(max-min)*224
 let ticks=Math.round((max-min)/unit)
 for(let i=0;i<=ticks;i++){
 let n=min+unit*i,y=Y(n)
 svg+='<path d="M60 '+y+'H710" stroke="#dde6ef"/><text x="48" y="'+(y+5)+'" text-anchor="end">'+Number(n.toPrecision(4))+'</text>'
 }
 v.cols.forEach((c,j)=>{
 let color=colors[j%5],line='',pts=''
 legend+='<span style="color:'+color+'">● '+esc(v.headers[j])+'　</span>'
 rows.forEach((r,i)=>{
 let end=r.nums[j],start=Math.max(min,Math.min(max,v.old?.[i]?.nums[j]||0)),n=start+(end-start)*(1-(1-t)**3)
 let w=Math.min(110,step*.68/v.cols.length),x=62+step*(i+.5),y=Y(n)
 if(j===0&&i%Math.max(1,Math.ceil(74/step))===0)svg+='<text x="'+x+'" y="307" text-anchor="middle">'+esc(String(r.label??'').slice(0,12))+'</text>'
 if(v.type==='bar')x+=w*(j-(v.cols.length-1)/2)
 line+=(i?' L':'M')+x+' '+y
 let tag=esc(r.label+' · '+v.headers[j]+'　'+end),selected=v.point===i+','+j
 if(selected)v.pointText=tag
 pts+='<g data-a="point" class="'+(selected?'selected':'')+'" data-value="'+i+','+j+'" fill="'+color+'" opacity="'+(v.point&&!selected?.56:1)+'"><title>'+tag+'</title>'+(v.type==='bar'?'<rect rx="5" x="'+(x-w*.42)+'" y="'+Math.min(Y(0),y)+'" width="'+w*.84+'" height="'+Math.abs(Y(0)-y)+'"/>':'<circle cx="'+x+'" cy="'+y+'" r="6"/>')+(selected||step/v.cols.length>32?'<text text-anchor="middle" x="'+x+'" y="'+(y-10)+'">'+Number(end.toPrecision(6))+'</text>':'')+'</g>'
 })
 svg+=(v.type==='line'?'<path fill="none" stroke="'+color+'" stroke-width="3" d="'+line+'"/>':'')+pts
 })
 }
 os.display('<div class="bar connection">'+select('source',v.source,ports.length?ports.map(x=>[x.id,name(x.path)]):[['','请打开根工作簿']],'chart-source')+'区域'+input('range',v.range,'chart-range')+'标签'+input('label',v.label,'chart-label-column')+'数值'+input('series',v.series,'chart-series','placeholder="B,D"')+b('connect','连接','chart-connect',{},'primary')+b('disconnect','断开','chart-disconnect')+'</div><div class="bar graphhead"><b>'+esc(v.title?name(v.title):'数据视图')+'</b>　'+legend+'<u></u>'+select('type',v.type,[['bar','柱状图'],['line','折线图']],'chart-type')+b('project','↗ 投送','window-project')+'</div><div class="grow graph">'+(svg?'<svg viewBox="0 0 740 326" class="plot">'+svg+'</svg>':'<center>'+icon('charts')+'<h3>从工作簿生成图表</h3>在根桌面打开电子表格，再选择数据区域和列。<br>支持同时输入多个数值列，例如 B,D。</center>')+'</div><footer class="graphinfo"><em class="'+(v.state==='已连接'?'online':'')+'"></em>'+esc(v.state)+'　版本 '+(v.version>=0?v.version:'—')+'　'+(v.point?v.pointText:'')+'<u></u>'+rows.length+' 项　'+os.system+'</footer>'+projects(os,v,e))
}

export function widgets(os,v,e){
 let now=os.time(),a=e.a
 if(a==='init'){v.seconds=60;v.note=os.settings().note||'';v.month=0;v.sw=0}
 if(a==='seconds'){v.seconds=+e.value;v.left=null}
 if(a==='start'&&!v.until)v.until=now+(v.left||v.seconds*1000)
 if(a==='reset'){v.until=null;v.left=null}
 if(v.until){v.left=v.until-now;if(v.left<=0){os.note('倒计时结束 · '+v.seconds+' 秒');v.until=null;v.left=0}}
 if(a==='pause')v.until=null
 if(a==='sw'){if(v.begin){v.sw+=now-v.begin;v.begin=null}else v.begin=now}
 if(a==='zero'){v.sw=0;v.begin=null}
 if(a==='note')v.note=e.value
 if(a==='save'){os.configure({note:v.note});os.note('便笺已保存')}
 if(a==='prev')v.month--
 if(a==='next')v.month++
 if(a==='clip')os.clipboard(e.value)
 if(a==='dnd')os.configure({dnd:!os.settings().dnd})
 if(!a&&now<v.next)return
 v.next=now+100
 let d=new Date(os.stats().epoch+now),m=new Date(d.getFullYear(),d.getMonth()+v.month,1)
 let cal='日一二三四五六'.split('').map(x=>'<b>'+x+'</b>').join('')+'<span></span>'.repeat(m.getDay())
 for(let i=1;i<=new Date(m.getFullYear(),m.getMonth()+1,0).getDate();i++)cal+='<span class="'+(!v.month&&i===d.getDate()?'primary':'')+'">'+i+'</span>'
 os.display('<div class="grow scroll tiles"><article><h2>'+d.toTimeString().slice(0,8)+'</h2>'+b('prev','‹ 上月')+m.getFullYear()+' 年 '+(m.getMonth()+1)+' 月'+b('next','下月 ›')+'<div class="cal">'+cal+'</div></article><article><h3>倒计时　'+format((v.left??v.seconds*1000)/1000)+'</h3>'+input('seconds',v.seconds,'widget-timer-input','type="number"')+' 秒<br>'+b('start','开始','widget-timer-start',{},'primary')+b('pause','暂停','widget-timer-pause')+b('reset','重置','widget-timer-reset')+'<hr><h3>秒表　'+format((v.sw+(v.begin?now-v.begin:0))/1000)+'</h3>'+b('sw',v.begin?'停止':'计时')+b('zero','归零')+'</article><article class="note"><b>便笺</b>'+b('save','保存','widget-note-save')+'<textarea data-a="note" data-testid="widget-note-text">'+esc(v.note)+'</textarea></article><article data-testid="widget-clipboard-list"><b>剪贴板历史</b><br>'+os.clipboard(null,true).map(x=>b('clip',esc(x),'',{value:x})).join('')+'</article><article data-testid="widget-notifications">通知　'+b('dnd',os.settings().dnd?'已免打扰':'免打扰')+os.notifications().slice(0,5).map(x=>'<p>'+esc(x.msg)+'</p>').join('')+'</article></div>')
}

