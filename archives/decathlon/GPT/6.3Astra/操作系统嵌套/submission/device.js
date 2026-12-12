import {all,blocked,clock,get,hooks,identity,input,inspect,proc,projected,reset,resize,save,step} from './runtime.js'
import {openWeb,browsers} from './web.js'
import {draw,pick} from './gpu.js'
import morph from './node_modules/morphdom/dist/morphdom-esm.js'
const $=(el,q)=>el.querySelector(q),mount=document.querySelector('#mount')
hooks.web=()=>browsers().length
function stamp(el,s,w){
 for(let n of el.querySelectorAll('[data-testid],button,input,select,textarea')){
 n.dataset.systemId=s.id
 if(w)n.dataset.windowId=w
 if(!n.getAttribute('aria-label'))n.setAttribute('aria-label',n.matches('button')&&n.textContent||n.dataset.testid||n.textContent||n.dataset.a||n.dataset.app)
 }
}
function patch(el,html,s,w){
 if(el.last===html)return
 el.last=html
 let t=document.createElement('template');t.innerHTML=html||''
 for(let n of t.content.querySelectorAll('script,iframe,object,embed,webview,style,link,meta,base,form,img,audio,video,foreignObject'))n.remove()
 for(let n of t.content.querySelectorAll('*'))for(let a of [...n.attributes])if(/^on|href|src/i.test(a.name))n.removeAttribute(a.name)
 let div=document.createElement('div');div.append(t.content)
 stamp(div,s,w)
 morph(el,div,{childrenOnly:true,onBeforeElUpdated:(a,b)=>{
 if(a.tagName==='CANVAS'&&b.tagName==='CANVAS')return false
 if(a===document.activeElement&&a.dataset.a===b.dataset.a&&a.matches('input,textarea,select')&&a.type!=='range'&&a.dataset.jump===b.dataset.jump)return false
 return true
 }})
 for(let b of el.querySelectorAll('.accent'))b.style.background=b.dataset.value
 let editor=el.querySelector('[data-testid=editor-text]')
 if(editor&&Number(editor.dataset.match)>=0&&editor.jump!==editor.dataset.jump){
   editor.jump=editor.dataset.jump
   let i=Number(editor.dataset.match)
   editor.focus();editor.setSelectionRange(i,i+Number(editor.dataset.count))
   let prefix=editor.value.slice(0,i),row=prefix.split('\n').length-1,col=i-1-prefix.lastIndexOf('\n')
   editor.scrollTop=Math.max(0,row*parseFloat(getComputedStyle(editor).lineHeight)-editor.clientHeight/3)
   let ctx=document.createElement('canvas').getContext('2d');ctx.font=getComputedStyle(editor).font
   editor.scrollLeft=Math.max(0,ctx.measureText(prefix.slice(i-col)).width-editor.clientWidth/3)
 }
 let query=el.querySelector('[data-testid=editor-query]')
 if(query&&!query.ready){query.ready=true;query.focus()}
}
function make(parent,cls,html=''){
 let el=document.createElement('div');el.className=cls;el.innerHTML=html;parent.append(el);return el
}
function rect(x,w,h){
 let m=x.mode
 if(m)return {x:m==='right'?w/2:0,y:0,w:m==='max'?w:w/2,h}
 let width=Math.min(x.w,w),height=Math.min(x.h,h)
 return {x:Math.min(x.x,w-width),y:Math.min(x.y,h-height),w:width,h:height}
}
const btn=(a,t,id=a)=>'<button data-a="'+a+'" data-testid="window-'+id+'">'+t+'</button>'
const winMap=new WeakMap(),desks=new WeakMap()
function paint(parent,s){
 let d=desks.get(s)
 if(!d||d.parentNode!==parent){
 parent.replaceChildren()
 d=make(parent,'desk','<div class="wall"></div><div class="icons"></div><div class="brand"><time></time><span></span></div><div class="work"></div><div class="taskbar"><div></div><div class="running"></div><div class="tray"></div></div><div class="popup"></div><div class="toast"></div><div class="freeze"></div>')
 d.dataset.systemId=s.id;d.dataset.testid='os-desktop';desks.set(s,d)
 }
 let [wall,icons,brand,work,bar,popup,toast,freeze]=d.children
 let scale=s.settings.scale/100*(s.parentId?1:Math.min(1.7,Math.max(1,Math.min(innerWidth/2120,innerHeight/1160)))),ww=parent.clientWidth,hh=parent.clientHeight
 if(!ww||!hh)return
 let w=ww/scale,h=hh/scale-48
 d.style.cssText='width:'+w+'px;height:'+(h+48)+'px;transform:scale('+scale+');--a:'+s.settings.accent
 resize(s,w,h)
 wall.dataset.value=s.settings.wallpaper
 let ui=s.ps.find(p=>p.app==='wm')?.view||{}
 patch(icons,ui.desks,s);patch(popup,ui.menu,s)
 Array.from(bar.children).forEach((b,i)=>patch(b,ui[['start','running','tray'][i]],s))
 let date=clock(s),time=date.toTimeString().slice(0,5)
 let day=(date.getMonth()+1)+'月'+date.getDate()+'日　星期'+'日一二三四五六'[date.getDay()]
 if(brand.dataset.time!==time||brand.dataset.name!==s.settings.name){
 brand.dataset.time=time;brand.dataset.name=s.settings.name
 brand.children[0].textContent=time;brand.children[1].textContent=day+'　 /　'+s.settings.name
 }
 let tt=$(bar,'time');if(tt)tt.innerText=s.parentId?(s.time/1000).toFixed(1)+' s':time
 let msg=s.toast>s.time&&!s.settings.dnd?s.notes[0]?.msg:''
 toast.textContent=msg||''
 let frozen=blocked(s)
 freeze.textContent=frozen?(s.error?'内核错误 · '+s.error:s.state==='stopped'?'系统已停止':'Ⅱ　系统暂停'):''
 if(s.error)Object.assign(freeze.dataset,{testid:'kernel-error',systemId:s.id});else delete freeze.dataset.testid
 d.inert=!!frozen
 for(let el of [...work.children])if(!s.windows.some(x=>x.id===el.dataset.windowId))el.remove()
 for(let [z,x] of s.windows.entries()){
 let el=winMap.get(x)
 if(!el||el.parentNode!==work){
  el=make(work,'win','<div class="title" data-testid="window-titlebar" data-a="titlebar"></div><div class="body"></div><div class="overlay"></div>'+['n','s','w','e','ne','sw','nw','se'].map(k=>'<div class="edge '+k+'" data-a="resize" data-side="'+k+'" '+(k==='se'?'data-testid="window-resize"':'')+'></div>').join(''))
  Object.assign(el.dataset,{windowId:x.id,systemId:s.id,appId:x.app,testid:'app-window'})
  if(x.source)Object.assign(el.dataset,{sourceSystemId:x.source,sourceWindowId:x.sw,sourceAppId:x.sa})
  stamp(el,s,x.id);winMap.set(x,el)
 }
 let [title,body,overlay]=el.children,b=rect(x,w,h)
 el.classList.toggle('front',s.focus===x.id);el.classList.toggle('full',!!x.mode)
 el.style.cssText='z-index:'+(z+1)+';left:'+b.x+'px;top:'+b.y+'px;width:'+b.w+'px;height:'+b.h+'px;'+(x.min?'display:none':'')
 patch(title,ui.frames?.[x.id],s,x.id)
 if(x.kid){
 let kid=get(x.kid);if(!kid)continue

 if(!x.min)paint(body,kid)
 continue
 }
 let source=x.source?get(x.source):s,p=x.source?projected(source,x.sw):proc(s,x.id)
 if(!p)continue
 let view=p.view,r=p.resource

 body.inert=!!(x.source&&blocked(source)||p.hold)
 overlay.textContent=blocked(source)?'Ⅱ　源系统暂停':p.hold?'进程已挂起':''
 if(x.app==='browser'){if(!body.children.length)openWeb(body,x.id,()=>{if(s.focus!==x.id)input(s,{a:'focus',w:x.id,raw:true})});continue}
 if(x.min)continue
 if(view){
 patch(body,typeof view==='string'?view:view.html,s,x.id)
 let canvas=$(body,'canvas');if(canvas&&r){try{draw(canvas,r,view)}catch(e){overlay.textContent='场景绘制失败 · '+e.message}}
 }
 }
}
function repaint(){
 let root=get('outer')
 paint(mount,root)
 let control=document.querySelector('.clockControl')
 if(root.state==='paused'){
 if(!control){
 control=make(document.body,'clockControl','<button>单步 20 ms</button><button>继续根系统</button>')
 control.children[0].onclick=()=>root.step=true
 control.children[1].onclick=()=>root.state='running'
 }
 }else control?.remove()
}
function context(t){
 let d=t.closest('.desk'),el=t.closest('.win')
 if(!d)return {}
 let s=get(d.dataset.systemId)
 if(!d.contains(el))el=null
 let w=el?.dataset.windowId,body=el?.children[1],content=body?.contains(t)&&el.dataset.appId!=='system'
 let scale=d.getBoundingClientRect().width/d.clientWidth
 return {s,d,w,el,body,content,scale}
}
function focusChain(t){
 let d=t.closest('.desk')
 while(d){
 let el=d.parentNode.closest('.win');if(!el)break
 let s=get(el.dataset.systemId);if(s&&s.focus!==el.dataset.windowId)input(s,{a:'focus',w:el.dataset.windowId})
 d=el.closest('.desk')
 }
}
function emit(t,a,ex={}){
 let {s,d,w,content}=context(t)
 if(!s)return
 let props={...t.dataset}
 if(content&&w){let source=s.windows.find(x=>x.id===w)?.source;if(source)props.destEpoch=identity(get(source))}
 if(!d.contains(t))return
 if(t.matches('input,select,textarea'))props.value=t.value
 if(w&&ex.x!=null&&ex.y!=null&&!ex.projected){
  let r=d.getBoundingClientRect(),z=r.width/d.clientWidth,seen=new Set()
  props.hits=[]
  for(let n of document.elementsFromPoint(r.x+ex.x*z,r.y+ex.y*z)){
    let c=context(n)
    if(c.d!==d||!c.w||seen.has(c.w))continue
    let ctl=n.closest('[data-a]')
    seen.add(c.w)
    props.hits.push({...ctl?.dataset,w:c.w,content:c.content})
  }
 }
 input(s,{raw:true,content,w,...props,a,...ex})
}
let drag=null,active=null,selecting=null
function eventTarget(e){return e.target.closest('[data-a]')}
function keyInfo(e){return {ctrl:e.ctrlKey,shift:e.shiftKey,key:e.key}}
function coords(e,d,scale){let r=d.getBoundingClientRect();return {x:(e.clientX-r.left)/scale,y:(e.clientY-r.top)/scale}}
function mouse(e,d){let t=document.elementFromPoint(e.clientX,e.clientY);return t?.closest(d)}
function onDown(e){
 let {s,d,el,w,scale,body,content}=context(e.target)
 if(!s)return
 focusChain(e.target)
 let t=eventTarget(e),a=t?.dataset.a
 active=el
 if(el&&s.focus!==w)input(s,{a:'focus',w,raw:true})
 if(!t&&!el)input(s,{a:'dismiss',raw:true,clearFocus:true})
 if(s.menu&&!e.target.closest('.popup')&&a!=='start'&&a!=='systemTools')input(s,{a:'dismiss',raw:true})
 if(e.button!==0)return
 if(!e.target.closest('input,textarea,select,webview')&&document.activeElement?.matches('input,textarea,webview'))document.activeElement.blur()
 let start=coords(e,d,scale)
 if(a==='titlebar'||a==='resize'||a==='view'||a==='pick'){
 let r=el.getBoundingClientRect(),pos=coords({clientX:r.left,clientY:r.top},d,scale)
 drag={s,d,el,w,scale,a,t,start,pos,width:r.width/scale,height:r.height/scale,side:t.dataset.side}
 if(a!=='pick')e.preventDefault()
 if(a==='titlebar'&&el.classList.contains('full')){let x=s.windows.find(x=>x.id===w);if(x){drag.width=x.w;drag.height=x.h;drag.pos.x=start.x-Math.min(x.w-40,Math.max(32,(start.x-pos.x)*x.w*scale/r.width))}}
 }
 if(a==='cell'){selecting={t,w};emit(t,'cell',keyInfo(e));e.preventDefault()}
}
document.addEventListener('pointerdown',onDown,true)
function clearDrag(){
 document.querySelectorAll('.dropping').forEach(x=>x.classList.remove('dropping'));document.querySelector('.ghost')?.remove();document.body.classList.remove('dragging')
 drag=null;selecting=null
}
document.addEventListener('pointermove',e=>{
 if(!e.buttons){clearDrag();return}
 if(selecting){
 let t=mouse(e,'[data-addr]');if(t&&t.dataset.windowId===selecting.w&&selecting.t!==t){selecting.t=t;emit(t,'range')}
 }
 if(!drag)return
 let {s,d,el,w,scale,a,t,start,pos,width,height,side}=drag,p=coords(e,d,scale),dx=p.x-start.x,dy=p.y-start.y
 if(!drag.moved&&Math.hypot(dx,dy)<4)return
 document.body.classList.add('dragging')
 drag.moved=true
 if(a==='pick'){
 let dest=mouse(e,'.items')
 document.querySelectorAll('.dropping').forEach(x=>x.classList.remove('dropping'))
 if(dest)dest.classList.add('dropping')
 let ghost=document.querySelector('.ghost')||make(document.body,'ghost')
 ghost.style.left=e.clientX+14+'px';ghost.style.top=e.clientY+6+'px';ghost.textContent=dest?'复制到 '+context(dest).s.id+' · '+dest.dataset.dir:'拖入文件夹'
 }else if(a==='view'){
 emit(t,'orbit',{dx:dx*.009,dy:dy*.007});drag.start=p
 }else{
 let {x,y}=pos
 if(side){
 if(side.includes('w')){x+=dx;width-=dx}
 if(side.includes('e'))width+=dx
 if(side.includes('n')){y+=dy;height-=dy}
 if(side.includes('s'))height+=dy
 }else{x+=dx;y+=dy}
 input(s,{a:'move',w,x,y,width:Math.max(342,width),height:Math.max(235,height)})
 }
})
document.addEventListener('pointerup',e=>{
 if(drag){
 let {s,d,w,t,scale,a,moved}=drag,p=coords(e,d,scale)
 if(a==='pick'&&moved){
 let dest=mouse(e,'.items')
 if(dest){
 let path=t.dataset.path;focusChain(dest)
 if(!blocked(s))emit(t,'dragOut',{path,to:context(dest).s.id,dest:context(dest).w,dir:dest.dataset.dir,destEpoch:identity(context(dest).s)})
 }
 }else if(a==='view'&&!moved){
 let r=t.getBoundingClientRect();emit(t,'pick',pick(t,(e.clientX-r.x)/r.width,(e.clientY-r.y)/r.height))
 }else if(a==='titlebar'&&moved){
 let edge=p.x<=8?'left':p.x>=d.clientWidth-8?'right':p.y<=6?'max':''
 if(edge)input(s,{a:edge,w})
 }
 }
 clearDrag()
})
window.addEventListener('blur',clearDrag)
document.addEventListener('pointercancel',clearDrag)
document.addEventListener('wheel',e=>{if(e.target.matches('canvas'))emit(e.target,'zoom',{dz:Math.sign(e.deltaY)})})
document.addEventListener('contextmenu',e=>{
 e.preventDefault()
 let {s,d,w,content,scale}=context(e.target)
 if(!s)return
 let t=eventTarget(e)
 if(content){let rect=context(e.target).body.getBoundingClientRect();emit(t||e.target,'context',{...keyInfo(e),localX:(e.clientX-rect.x)/scale,localY:(e.clientY-rect.y)/scale})}
 else input(s,{a:'context',...coords(e,d,scale)})
})
document.addEventListener('click',e=>{
 let t=eventTarget(e)
 if(!t||t.matches('input,textarea,select,canvas,td')||t.dataset.a==='resize'||t.dataset.a==='titlebar')return
 let {d,scale}=context(t),a=t.dataset.a
 if(a==='import'){
 let f=document.createElement('input');f.type='file';f.onchange=async()=>{let file=f.files[0];if(file)emit(t,'imported',{path:file.name,text:await file.text()})};f.click();return
 }
 emit(t,a,{...keyInfo(e),...coords(e,d,scale)})
})
document.addEventListener('dblclick',e=>{
 let t=eventTarget(e)
 if(t?.dataset.dbl){emit(t,t.dataset.dbl);if(t.dataset.dbl==='editCell')setTimeout(()=>{let f=t.querySelector('input');if(f){f.focus();f.select()}},160)}
 if(t?.dataset.a==='titlebar')emit(t,'max')
})
function edit(e){
 let t=e.target
 if(!t.dataset.a)return
 if((t.matches('select,input[type=number]')||['cap','limit'].includes(t.dataset.a))!==(e.type==='change'))return
 emit(t,t.dataset.a)
}
document.addEventListener('input',edit)
document.addEventListener('change',edit)
document.addEventListener('copy',()=>{let text=window.getSelection()?.toString(),el=document.activeElement;if(el.matches('textarea,input'))text=el.value.slice(el.selectionStart,el.selectionEnd);if(text)hooks.copy?.(text)})
document.addEventListener('keydown',e=>{
 let t=e.target,editing=t.matches('input,textarea,select'),el=editing?t.closest('.win'):active
 if(t.dataset?.a==='search'&&e.key==='Enter'){emit(t,'searchGo');e.preventDefault();return}
 if(e.key==='Escape'){
 for(let s of all())if(s.menu)input(s,{a:'dismiss'});clearDrag()
 }
 if(!editing){
 let s=get('outer'),x
 while(s){
 x=s.windows.find(w=>w.id===s.focus&&!w.min)
 if(!x?.kid||s.menu)break
 s=get(x.kid)
 }
 el=x&&winMap.get(x)
 }
 if(!el?.isConnected||el.dataset.appId==='browser')return
 let {s,w,body}=context(el),a=el.dataset.appId
 if(blocked(s)||s.focus!==w||s.menu)return
 let info={...keyInfo(e),field:t.dataset.a}
 if(a==='editor'&&(e.ctrlKey&&e.key==='f'||e.key==='F3')){
  e.preventDefault()
  let query=$(body,'[data-testid=editor-query]')
  if(e.key==='F3'&&query)emit(body,'match')
  else if(query){query.focus();query.select()}else emit(body,'findToggle')
  return
 }
 if(editing){
 if(e.ctrlKey&&e.key==='s'||e.key==='Escape'||e.key==='Enter'&&!t.matches('textarea')){
 e.preventDefault()
 if(e.key==='Enter'&&t.type==='number'){t.blur();return}
 if(e.key==='Enter'&&t.dataset.a==='filename'){t.blur();return}
 info.value=t.value;t.blur();emit(body,'key',info)
 }
 return
 }
 if((el.dataset.sourceAppId||a)==='player'&&[' ','ArrowRight','ArrowLeft','Home'].includes(e.key))e.preventDefault()
 if(a==='files'&&(e.ctrlKey||e.key==='F2'))e.preventDefault()
 if(a==='spreadsheet'){
 if(!e.ctrlKey&&!e.altKey&&e.key.length===1){
 let f=$(body,'[data-testid=sheet-formula]');f.focus();f.value=e.key;emit(f,'formula');e.preventDefault();return
 }
 if(e.ctrlKey&&e.key==='v'){navigator.clipboard.readText().then(text=>emit(body,'paste',{text})).catch(()=>emit(body,'paste'));e.preventDefault();return}
 if(e.ctrlKey||e.key.startsWith('Arrow'))e.preventDefault()
 }
 emit(body,'key',info)
})
window.bench={version:1,ready:async()=>true,inspect:async()=>({...inspect(),browsers:browsers()}),reset:async()=>{mount.replaceChildren();reset(true);repaint()}}
reset();repaint()
let last=performance.now()
function pump(){
 let now=performance.now(),n=Math.min(4,Math.floor((now-last)/20))
 if(n>0){
 last=Math.max(last+20*n,now-80)
 try{for(let i=0;i<n;i++)step();repaint()}catch(e){console.error(e)}
 }
}
setInterval(pump,10);setInterval(save,1500);window.addEventListener('beforeunload',save)
