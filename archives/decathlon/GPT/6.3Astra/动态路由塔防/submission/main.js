import {T,V,group,backdrop,lighting,hero,pi} from './art.js'
import {icon,thumb} from './icons.js'
import {maps,gear,threats,rules} from './data.js'
import {Game,dist} from './sim.js'
const $=q=>document.querySelector(q),ui=$('#ui'),modal=$('#modal'),tip=$('#tip'),world=$('#world'),ov=$('#overlay'),ctx=ov.getContext('2d'),cursor=$('#cursor')
const renderer=new T.WebGLRenderer({canvas:world,antialias:true,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:true})
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
let scene,cam=new T.OrthographicCamera(-1,1,1,-1,.1,160),animate,bg,game,level=0,W,H,r,dpr,clock=0,speed=1,paused=false,exp=false,demo=null,view={},drawGame,sel,pick,hover,drag,confirm,mode,mouse={},notes=[],sound=true,volume=.5
const btn=(act,label='',ic='',cl='btn',title='')=>`<button class="${cl}" data-a="${act}" title="${title}">${ic!==''?icon(ic):''}${label}</button>`
const ib=(act,ic,title)=>btn(act,'',ic,'ic',title)
const audioBtn=()=>ib('audio',sound?'sound':'mute',sound?'静音':'启用声音')
function resetScene(){
 scene?.traverse(o=>{if(o.shadow)o.shadow.dispose();if(o.isInstancedMesh)o.dispose();if(o.userData.unique)o.geometry.dispose()})
 scene=new T.Scene();lighting(scene,level,!game);bg=backdrop(scene,level,!game)
}
function camera(x,y,z,yaw,elev,size){
 cam.left=-size*W/H/2;cam.right=-cam.left;cam.top=size/2;cam.bottom=-size/2
 cam.position.set(x+35*Math.sin(yaw)*Math.cos(elev),y+35*Math.sin(elev),z+35*Math.cos(yaw)*Math.cos(elev));cam.lookAt(x,y,z);cam.updateMatrixWorld();cam.updateProjectionMatrix()
}
function resize(){
 if(W===innerWidth&&H===innerHeight&&dpr===Math.min(2,devicePixelRatio))return
 W=innerWidth;H=innerHeight;r=Math.min(W/1440,H/840);dpr=Math.min(2,devicePixelRatio)
 renderer.setPixelRatio(dpr);renderer.setSize(W,H,false)
 ov.width=W*dpr;ov.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0)
 if(!game)homeCam();else if(exp)render()
}
function homeCam(){
 let size=Math.max(12,19*H/W),off=size*W/H*.192
 camera(-off*Math.cos(.69),1.21,off*Math.sin(.69),.69,.46,size)
}
function mapRow(m,i,preview=false){
 return `<button style="--c:${m.theme}" data-a="${preview?'demo':'map'}${i}" class="map ${i==level&&!preview?'sel':''}">${thumb(i)}<div class="grow"><em>0${i+1} / ${m.en}</em><b>${preview?m.demo:m.title}</b></div><small>${preview?m.title:m.small+'　'+(14+i)+' 波'}</small>${preview?icon('play'):'<i class="radio">'+(i==level?icon('check',16):'')+'</i>'}</button>`
}
function home(i=level){
 close();game=null;demo=null;level=i;setAudio();ui.className='home';resetScene();homeCam();animate=hero(scene,i)
 ui.innerHTML=`<header><div class="brand row">${icon('logo',39)}汐域<em>守护进程</em></div><div class="grow"></div><div class="online"><i class="dot"></i>系统在线</div>${btn('book','作战手册','book')}${audioBtn()}${ib('settings','settings','系统设置')}</header>
 <main class="main"><div class="eyebrow mono">CYBER DEFENSE　//　守护终端</div>
 <h1>网络安全<span>攻防战</span></h1><p class="tagline">检测到「蛰影」入侵。重构流量路径，守住中枢。</p>
 <div class="section row">选择战区<em>SELECT SECTOR</em></div>
 ${maps.map((m,i)=>mapRow(m,i)).join('')}
 <div class="row launch">${btn('enter','接入战场　'+icon('right',26),'','primary grow')}${btn('demos','实战演示','demo')}</div></main>
 <footer><i class="stripes mint"></i> X I Y U　/　NET.OS　v 3.0<div class="grow"></div>${icon('wave')}链路稳定　·　加密连接</footer>`
}
function close(){modal.innerHTML='';cursor.style.display='none';tip.innerHTML=''}
function dialog(title,body,ic='logo',can=true){
 tip.innerHTML=''
 modal.innerHTML=`<div class="dialog"><div class="row"><span class="mint">${icon(ic,29)}</span><h2 class="grow">${title}</h2>${can?ib('close','close','关闭'):''}</div>${body}</div>`
}
function action(a){
 if(exp)return
 if(a.startsWith('map'))home(+a[3])
 else if(a=='enter'||a=='restart')battle(level)
 else if(a=='home')home()
 else if(a=='demos')dialog('实战演示',maps.map((m,i)=>mapRow(m,i,true)).join(''),'demo')
 else if(a.startsWith('demo'))battle(+a[4],true)
 else if(a=='audio'){sound=!sound;document.querySelectorAll('[data-a="audio"]').forEach(el=>el.outerHTML=audioBtn());setAudio()}
 else if(a=='settings')dialog('系统设置',`<div class="row" style="gap:16rem">${audioBtn()}主音量<input class="grow" type="range" min="0" max="100" value="${volume*100}"></div>`,'settings')
 else if(a=='book')book(0)
 else if(a.startsWith('tab'))book(+a[3])
 else if(a.startsWith('iso'))$('#sim'+a[3]).innerHTML=schematic(+a[3],+a[4])
 else if(a=='close')close()
 else if(game)playAction(a)
}
modal.oninput=e=>{volume=e.target.value/100;setAudio()}
document.addEventListener('click',e=>{let b=e.target.closest('[data-a]');if(b)action(b.dataset.a);else if(e.target===modal&&!game?.over)close()})
window.onresize=resize
let last=0
function render(){
 ctx.clearRect(0,0,W,H)
 if(game)drawGame()
 else{bg(clock);animate(clock)}
 renderer.render(scene,cam)
}
function loop(ms){
 let dt=Math.min(.1,(ms-last)/1000);last=ms
 if(!exp){clock+=dt;if(game)advance(dt);render()}
 requestAnimationFrame(loop)
}
resize();home();requestAnimationFrame(loop)
import {routeSheet,detail,bossName,location,obstacle,schematic} from './tactics.js'
import {overlay3D} from './effects.js'
let extras
import {board,infrastructure,routes,box,neon,gold,red,white,blue,mint,ring,tau,glass} from './art.js'
import {model,colors} from './models.js'
let emphasis=-1,actors=new Map(),fx=[],roadGroup,roads=[],pathKey='',ticks=0,sub=0,alarm=0,simTime=0
let cards=[]
function portrait(k,hostile=false){
 let id=k+(hostile?9:0)
 if(!cards[id]){
 let sc=new T.Scene(),cc=new T.OrthographicCamera(-1,1,1,-1,.01,20)
 lighting(sc,0,true);sc.background=null;sc.fog=null
 let size=hostile?k>=6?1.52:k==4?.94:k==0?.584:.726:.883
 cc.position.set(3,3.9,6);cc.lookAt(0,k==4&&hostile?1.72:hostile?k>=6?1.06:.53:.689,0);cc.zoom=1/size;cc.updateProjectionMatrix()
 let v={x:0,z:0,age:2,level:1,k,hit:0,fire:0,c:hostile?null:{},angle:-.4,face:-.36,phase:hostile&&k>=6?1:0}
 model(sc,v).update(1)
 let sizePx=192
 renderer.setClearColor(0,0);renderer.setViewport(0,0,sizePx/dpr,sizePx/dpr);renderer.render(sc,cc)
 let out=document.createElement('canvas');out.width=out.height=sizePx;out.getContext('2d').drawImage(world,0,world.height-sizePx,sizePx,sizePx,0,0,sizePx,sizePx)
 renderer.setViewport(0,0,W,H)
 cards[id]=out.toDataURL()
 }
 return '<img draggable="false" class="portrait" src="'+cards[id]+'">'
}
const rate=t=>Math.max(0,Math.ceil(t)),price=(p,n)=>`<div class="price">${p?'<span>'+icon('cpu',15)+p+'</span>':''}${n?'<span class="ip">'+icon('intel',15)+n+'</span>':''}</div>`
const metric=(ic,name,col,id)=>`<div class="metric" style="color:${col}">${icon(ic,25)}${name}<b id="${id}"></b></div>`
function battle(i,auto=false){
 close();level=i;setAudio();game=new Game(i,event);demo=null;emphasis=-1;paused=false;speed=1;alarm=0;pathKey='';actors.clear();fx=[];notes=[];roadGroup=null;sub=ticks=simTime=0;resetPick();hover=null;drag=null;mouse={};viewDefault()
 resetScene();animate=board(scene,game);infrastructure(scene,i);extras=overlay3D(scene,game)
 ui.className='fight'
 ui.innerHTML=`<header><div class="brand row">${icon('logo',32)}${game.map.title}</div>${metric('cpu','算力',neon,'pow')}${metric('intel','情报','#c6a4ff','intel')}${metric('shield','中枢完整度',mint,'life')}${metric('wave','波次','#ffcb79','wave')}<div class="grow"></div>
 ${ib('camera','cam','复位视角 F')}${ib('book','book','作战手册')}${audioBtn()}${ib('pause','pause','暂停 / 继续　空格')}${btn('speed','1×','speed')}${auto?btn('home','退出演示','close'):ib('menu','menu','系统菜单')}</header>
 <div id="forecast"></div><div id="leader"></div><div id="inspect"></div><div id="toasts"></div>
 <div id="guide">${auto?'':icon('cam',18)+' 中键环绕　Shift + 中键平移<br>滚轮缩放　 F 复位　 Esc 取消'}</div>
 <div id="legend"><span class="mint">◆</span> 交换节点　<span class="gold">///</span> 旧链路<br>＋ 设备平台　<span class="pink">▥</span> 隔离中</div><div id="caption"></div>
 <div class="dock">${gear.map(([name,job,where,p,n],j)=>`<button class="card ${j>=6?'item item'+j:''}" data-k="${j}" style="--c:${colors[j]}"><em>${j+1}</em>${j<6?portrait(j)+'<i class="role">'+icon(j,17)+'</i>':icon(j,33)}<b>${name}</b><small>${j<6?job+' · ':''}${where}</small>${price(p,n)}${j>=6?'<i class="cd"></i>':''}</button>`).join('')}<button class="go primary" data-a="start"></button></div>`
 if(auto)setupDemo()
 forecast();hud();drawGame=playRender
}
function forecast(){
 let g=game,plan=g.active?g.queue:g.wavePlan();g.shown=plan.length
 if(!g.active&&!sel&&pick==null)inspect()
 $('#forecast').innerHTML=`<h3 class="row">${icon('wave')}流量预报</h3><small>${g.wave==g.max?'首领入侵':g.wave==10&&level?'洪峰警报':'第 '+g.wave+' 波'}　/　${g.active?'传输中':'等待接入'}</small>`+g.inputs.map((c,j)=>{
 let counts={}
 for(let o of plan)if(o.c==c)counts[o.k]=(counts[o.k]||0)+1
 return `<section data-entry="${j}" style="--lane:${routes[j]}"><div class="row" title="查看入口路径"><i class="entry" style="--c:${routes[j]}">${c.tag}</i><b class="grow" style="font-size:${c.name.length>5?14:16}rem">${c.name}</b><em style="color:${routes[j]}">→${g.net.paths[j].at(-1).tag}</em></div><p class="enemies">${Object.keys(counts).map(k=>'<span data-threat="'+k+'" title="'+threats[k][0]+'">'+portrait(+k,true)+'<i>'+threats[k][0]+' ×'+counts[k]+'</i></span>').join('')||'<span class="mut">无新增威胁</span>'}</p></section>`
 }).join('')
}
function put(id,str){let el=$(id);if(el&&el.innerHTML!=str)el.innerHTML=str}
function hud(){
 let g=game
 if(sel&&sel.hp<=0)resetPick()
 if(g.active&&g.queue.length!=g.shown)forecast()
 if(sel&&!confirm){
 if(!sel.c&&sel.hp>0&&sel.k>=6)put('#inspect h3 span',bossName(sel))
 if(!sel.hp&&sel.rev!==[g.rev,g.net.d.get(sel),sel.hole>0,sel.slow>0].join('/'))inspect()
 put('#readings',detail(sel,g))
 }
 if(confirm&&pick===8){
 let v=confirm.c.tower
 if(!v)resetPick();else put('.restore',restoreText(v))
 }
 if(confirm?.net&&(confirm.base!==g.net||confirm.rev!==g.rev)){
 confirm.rev=g.rev;
 confirm.base=g.net
 if(confirm.sell)confirm.net=g.route([],confirm.c)
 else confirm.net=g.check(pick,confirm.c).net
 if(confirm.net)inspect();else resetPick()
 }
 const boss=g.units.find(v=>v.k>=6)
 if(boss){
 const pct=Math.max(0,boss.hp/boss.max*100)
 if(!$('#leader img'))$('#leader').innerHTML=portrait(boss.k,true)+'<div class="grow"><div class="row"><b id="leaderName" class="grow"></b><em id="leaderLife"></em></div><div class="track"><i></i></div><small id="leaderState"></small></div>'
 put('#leaderName',bossName(boss));put('#leaderLife',Math.ceil(pct)+'%')
 $('#leader .track i').style.width=pct+'%'
 put('#leaderState',boss.warning?['洪峰冲击','伪路由','锁死运维环'][level]+' · '+boss.warning.left.toFixed(1)+'s':[['洪峰冲击','已释放蠕虫群'],['黑洞持续 6 秒','护盾衰减'],[boss.hidden?'潜伏 · 需要检测':'潜伏 · 已检测','护甲强化','护甲强化']][level][boss.phase])
 }else put('#leader','')
 put('#pow',''+Math.floor(g.power));put('#intel',''+g.intel);put('#life',g.life+'<small> / 20</small>');put('#wave',String(g.wave).padStart(2,'0')+'<small> / '+g.max+'</small>')
 let start=$('.go');start.classList.toggle('busy',!!g.active)
 let txt=demo?'演示中':g.active?'交战中':'开始波次'
 if(start.dataset.state!=txt+g.wave||g.active){
 start.dataset.state=txt+g.wave
 let str=(g.active?icon('wave',28):icon('play',26))+txt+'<small>'+(g.active?'剩余 '+(g.queue.length+g.units.length)+' 威胁':'WAVE '+String(g.wave).padStart(2,'0'))+'</small>'
 if(start.dataset.html!=str){start.dataset.html=str;start.innerHTML=str}
 }
 document.querySelectorAll('.card').forEach((el,k)=>{
 el.classList.toggle('chosen',k===pick)
 el.classList.toggle('insuff',g.power<gear[k][3]||g.intel<gear[k][4]||g.cd[k-6]>0)
 if(k>=6){let cd=g.cd[k-6]
 el.lastElementChild.textContent=(cd>0?rate(cd):gear[k][8])+'s'
 el.classList.toggle('cooling',cd>0);el.style.setProperty('--remain',100*cd/gear[k][8]+'%')
 }
 })
 
 if(sel?.hp)put('#condition',condition(sel))
 if(sel?.c&&$('#skill'))put('#skill',skillTitle(sel))
}
const condition=v=>`<span class="${v.c?'mint':'pink'}">生命 ${rate(v.hp)} / ${Math.ceil(v.max)}</span>`+(v.shield>0?'　护盾 '+rate(v.shield):'')+(v.enc>0?'　加密 '+rate(v.enc)+'s':'')+(v.trap>0?'　禁锢':'')+(v.hidden?'　隐匿':'')+(v.stun>0?'　压制':'')+(v.block?'　被阻挡':'')+(v.c&&v.k==6?'　剩余 '+rate(14-v.age)+'s':'')
const skillTitle=v=>(v.k==1?'诱捕':'冗余切换')+(v.skill>0?' · '+rate(v.skill)+'s':v.enc>0?' · 加密中':'')
function deviceText(v){
 let k=v.k,b=v.branch
 if(!b)return gear[k][7]
 return ['反击间隔 0.72 秒，每次 34 伤害。节点模式同时拦截相邻链路。','提供 2 个阻挡位，吸引附近攻塔敌人。免疫加密，诱捕冷却 16 秒。','隔离交换节点，无法攻击。','120° 扇区内对地对空，射程 3.65 格。每 0.47 秒造成 38 伤害。','持续检测与显形，对地面造成 58 点范围伤害。','每秒为每个目标恢复 22 生命。冗余切换解除周围友塔加密，冷却 20 秒。'][k]
}
const restoreText=v=>gear[v.k][0]+'　'+rate(v.hp)+' → '+rate(Math.min(v.max,v.hp+.55*v.max))+(v.enc>0?'<br>解除加密':'')
function inspect(){
 let v=sel,s='',h='',g=game
 const quick=(k,label=gear[k][0])=>btn('quick'+k,label+price(gear[k][3],gear[k][4]+(v?.type==='node'&&k===0?2:0)),k,'btn quick')
 if(confirm){
 let c=confirm.c,k=pick
 h=confirm.sell?'撤下设备':gear[k][0]
 s='<b class="mint">'+(confirm.sell?'旁路预览':k==3?'移动指针设定朝向':c.name||gear[k][2])+'</b><p>'+(confirm.sell?'可回收 '+Math.floor(c.tower.cost*.55)+' 算力':gear[k][7])+'</p>'
 if(confirm.net)s+=routeSheet(g,confirm.net,confirm.sell?c:null)
 if(k==8&&c.tower)s+='<div class="restore">'+restoreText(c.tower)+'</div>'
  if(!confirm.sell&&!confirm.rotate)s+=price(gear[k][3],confirm.ip)
 s+=k==3?'<div class="tutorial">在地图上点击目标方向即可锁定。按 R 转向，回车确认。</div>':btn('confirm','确认执行','check','primary')
 s+=btn('cancel','取消')
 }else if(v){
 if(v.c){
 let a=gear[v.k],up=Math.round(a[3]*.8)
 h=a[0]+(v.k<6?' · Lv.'+v.level:'')
 s='<div id="condition">'+condition(v)+'</div><p>'+deviceText(v)+'</p>'
 s+='<div id="readings">'+detail(v,g)+'</div>'
 if(v.level==2)s+='<b class="gold">'+a[6+v.branch*2]+'</b><p>'+a[7+v.branch*2]+'</p>'
 if([1,5].includes(v.k))s+='<button data-a="skill" class="primary" id="skill">'+skillTitle(v)+'</button>'
 if(v.k<6){
 if(v.level==1){
 s+='<div class="row" style="margin-top:12rem"><b class="grow">升级至 Lv.2</b>'+price(up,a[10]?2:0)+'</div>'
 for(let j of a[10]?[1,2]:[1])s+=btn('up'+j,a[6+2*j]+'<small>'+a[7+2*j]+'</small>','','btn branch')
 }
 if(v.k==3)s+=btn('rotate','调整朝向　R')
 s+=btn('sell','撤下　+'+Math.floor(v.cost*.55)+' 算力')
 }
 }else if(v.hp){
 h=v.k>=6?bossName(v):threats[v.k][0];s='<div class="enemyID">'+portrait(v.k,true)+'</div><div id="condition">'+condition(v)+'</div><p>'+threats[v.k][3]+'</p><div id="readings"></div>'
 }else{
 v.rev=[g.rev,g.net.d.get(v),v.hole>0,v.slow>0].join('/')
 h=v.name||({pad:'设备平台',prop:location(v,level),road:v.hole>0?'中断链路':v.old?'旧链路':v.slow>0?'临时旧链路':'链路'})[v.type]
 s=(v.name||v.type=='prop'?'':'<b class="local">'+location(v,level)+'</b>')+'<p>'+({pad:'部署拦截器、沙箱或修复进程。',node:'直通交换节点，可部署网闸、防火墙或应急隔离器。',input:'入侵入口 '+v.tag,output:'中枢出口 '+v.tag,prop:({中央气隙:'物理隔离区。地面威胁沿运维环分流，注意无线层的直飞目标。',公网流:'横贯南北岸的高速数据流。仅西部专线隧道与东部旧专线可供地面单位跨越。',协议底板:'网格下方的协议层。'})[v.zone]||'网络基础设施。',road:v.hole>0?'路由中断':v.old||v.slow>0?rules[4][1]:'可部署防火墙或蜜罐。'})[v.type]+(v.type=='prop'?'不可通行或部署。':'')+'</p><div id="readings">'+detail(v,g)+'</div>'
 if(v.type=='node')s+='<b class="local">隔离预览</b>'+quick(2)+quick(0)+quick(6)
 if(v.type=='input')s+=routeSheet(g,g.net)
 }
 }else if(pick!=null){h=gear[pick][0];s='<b class="mint">投放 · '+gear[pick][2]+'</b><p>'+gear[pick][7]+'</p>'+btn('cancel','取消操作')}
 if(!h&&!g.active&&!g.over&&!g.dismissed){
 h='战区简报'
 s='<div class="row report">'+portrait(6+level,true)+'<div><small>最终威胁　/　'+g.max+' 波</small><h4>'+g.map.boss+'</h4></div></div><p>'+g.map.desc+'</p><div class="tutorial">点按或拖动卡片部署。<br>在菱形节点预览改道。</div>'
 }
 $('#inspect').innerHTML=h?'<h3 class="row"><span class="grow">'+h+'</span>'+btn('cancel','','close','')+'</h3>'+s:''
}
function resetPick(){drag=null;sel=pick=confirm=null;mode=0;tip.innerHTML='';if($('#inspect')&&game)inspect()}
function changed(p,i){return p.length!=game.net.paths[i].length||p.some((x,j)=>game.net.paths[i][j]!=x)}
function note(s,bad=false){
 if(!game)return
 notes.unshift({s,bad,end:simTime+2.75});notes=notes.slice(0,2);showNotes()
}
function showNotes(){put('#toasts',notes.map(n=>'<div class="note '+(n.bad?'err':'')+'">'+n.s+'</div>').join('')+(paused?'<div class="note">系统暂停　II</div>':''))}
function choose(k){
 game.dismissed=true;resetPick();pick=k;inspect()
}
function target(c){
 let ck=game.check(pick,c)
 if(ck.err){note(ck.err,true);sfx('error');return}
 confirm={c,...ck,base:game.net,rev:game.rev};mode=0
 if(pick==3)mode=Math.atan2(7-c.x,4-c.z)
 if(!ck.net&&pick<6&&pick!=3)commit()
 else inspect()
}
function commit(){
 if(!confirm)return
 let {c,sell,rotate}=confirm
 if((sell||rotate)&&!c.tower)return resetPick()
 if(sell)game.remove(c.tower,true)
 else if(rotate){c.tower.face=c.tower.angle=mode;game.rev++}
 else if(!game.place(pick,c,mode))return
 resetPick()
}
function playAction(a){
 let g=game
 if(a=='pause'){paused=!paused;$('[data-a=pause]').innerHTML=icon(paused?'play':'pause');showNotes()}
 if(a=='speed'){speed=speed==1?2:speed==2?3:1;$('[data-a=speed]').innerHTML=icon('speed')+speed+'×'}
 if(demo)return
 if(a.startsWith('quick')&&sel){let c=sel;choose(+a.slice(5));target(c)}
 if(a=='start')g.start()
 if(a=='camera')viewDefault()
 if(a=='menu')dialog('守护终端',btn('close','继续作战','play','primary')+btn('book','作战手册','book')+btn('settings','音量设置','sound')+btn('restart','重新开始',8)+btn('home','关卡选择','home'),'menu')
 if(a=='cancel'){if(!sel&&pick==null)g.dismissed=true;resetPick()}
 if(a=='confirm')commit()
 if(a=='skill'&&sel?.c)g.ability(sel)
 if(a=='rotate'&&sel?.c&&sel.k==3){pick=3;mode=sel.angle;confirm={c:sel.c,rotate:true};inspect()}
 if(a=='sell'&&sel?.c){confirm={sell:true,c:sel.c,net:sel.c.type=='node'?g.route([],sel.c):null};inspect()}
 if(a.startsWith('up')&&sel?.c){g.upgrade(sel,+a[2]);inspect()}
}
function event(type,v,w,k){
 let g=game
 if(type=='msg'){sfx('error');return note(v,true)}
 if(type=='break')note((v.k==6?'隔离器失效':gear[v.k][0]+' 被摧毁')+'　/　'+(v.c.name||v.c.id),true)
 if(type=='credit'||type=='payload'||type=='reveal')effect(type,v)
 if(type=='withdraw'||type=='expire')effect('open',v)
 if(type=='new'&&v.k>=6)effect('phase',v)
 if(type=='route'){forecast()
 g.shifted=v
 note('路由收敛　'+v.map(tag=>{let j='ABC'.indexOf(tag),p=g.net.paths[j],old=w.paths[j]
 return tag+' → '+p.at(-1).tag+'　'+w.d.get(p[0]).toFixed(1)+' → '+g.net.d.get(p[0]).toFixed(1)+' 秒'}).join('　｜　'));alarm=g.t+2.4}
 if(type=='ready'){forecast();note('威胁清除　算力 +65　情报 +2')}
 if(type=='start'){g.dismissed=true;inspect();forecast();note('接入第 '+v+' 波'+(v==10&&level?' · 洪峰':''))}
 if(type=='new')note((v.k>=6?'首领入侵':'识别新威胁')+'　//　'+threats[v.k][0],true)
 if(type=='die'||type=='leak'){
 g.lanes??=threats.map(()=>[0,0])
 g.lanes[v.k][type=='die'?0:1]++
 }
 if(type=='leak')note('中枢告警　'+threats[v.k][0]+' 突破防线',true)
 if(type=='warn')note(['洪峰冲击','伪路由黑洞','运维环锁死'][level]+'　/　位置预警',true)
 if(type=='phase')note(threats[v.k][0]+'　//　'+(v.phase==2?'破坏':['傀儡增殖','路由风暴','提权'][level]),true)
 if(type=='open')note(v.name+'　旁路直通')
 if(type=='end'){
 resetPick()
 let color=v?neon:'#ff728b',ratio=+(g.kills*100/Math.max(1,g.kills+g.leaks)).toFixed(1)
 let stats=(g.lanes||[]).map(([d,l],k)=>!d&&!l?'':'<div class="row stat">'+portrait(k,true)+'<b>'+threats[k][0]+'</b><div class="bar grow"><div style="width:'+(100*d/(d+l))+'%"></div></div><em>'+d+' <i class="pink">/ '+l+'</i></em></div>').join('')
 dialog('事件报告　<span style="color:'+color+'">'+(v?'防守成功':'中枢失联')+'</span>','<div class="endgrid"><section><p>'+g.map.title+'　//　'+(v?'入侵流量已清除。':'完整度归零，守护进程已中止。')+'</p><div class="results">'+['波次','完整度','消灭威胁','突破数量','路由变更','损失设备'].map((s,i)=>'<div>'+s+'<b>'+[g.wave+' / '+g.max,g.life,g.kills,g.leaks,g.shift,g.loss][i]+'</b></div>').join('')+'</div></section><section class="breakdown"><div class="row"><strong class="grow">处置明细</strong><span class="mint">消灭</span>　/　<span class="pink">突破</span></div>'+stats+'<div class="row total"><span class="grow">已结束交战的拦截率</span><b class="mint mono">'+ratio+'%</b></div></section></div><div class="row endbtn">'+btn('home','关卡选择','home','btn grow')+btn('restart','重新开始',8,'primary grow')+'</div>','shield',false)
 $('.dialog').classList.add('final')
 }
 if(['die','build','seal','open','beam','item','break','phase','skill','clone','shell','impact','leak'].includes(type))effect(type,v,w,k)
 sfx(type,type=='end'?v:k??v?.k??w)
}
function book(tab){
 let names=['设备手册','威胁档案','战术道具','防守协议','战区资料'],s=''
 function article(title,sub,body,ic,col=neon){s+='<article><h3 style="color:'+col+'">'+(tab==0?portrait(ic):tab==1?portrait(threats.findIndex(a=>a[0]==title),true):icon(ic,23))+title+'<small>'+sub+'</small></h3><p>'+body+'</p></article>'}
 if(tab==0||tab==2)gear.forEach((a,j)=>{
 if((j<6)!=(tab==0))return
 article(a[0],a[2]+'　'+(a[3]?a[3]+' 算力 ':'')+(a[4]?a[4]+' 情报':'')+(j<6?'　HP '+a[5]:'　冷却 '+a[8]+'s'),a[7]+(j<6?'<br><b class="gold">Ⅱ '+a[8]+'</b>　'+a[9]+(a[10]?'<br><b class="gold">或 '+a[10]+'</b>　'+a[11]:''):''),j,colors[j])
 })
 if(tab==1)threats.forEach((a,j)=>article(a[0],j<6?'基础生命 '+a[1]:'首领 · '+maps[j-6].title,a[3],'bug',j<6?'#ff90a6':gold))
 if(tab==3)rules.forEach(a=>article(a[0],'',a[1],'logo'))
 if(tab==4)maps.forEach((m,i)=>article(m.title,m.small,'<span id="sim'+i+'" class="sim">'+schematic(i)+'</span>'+m.desc+'<br><b class="gold">布防提示</b>　'+['西边界隔离后，可沿 DMZ 部署贯穿阵列。在核心前留一道防火墙，拦截两线漏网单位。','封锁东岸分流时，C 改投 X，B 仍向 Y 绕行。降级一侧跨越点前，注意另一岸的火力缺口。','过程枢纽隔离会把 A、B 一起推向 Y。用沙箱侦测潜伏的蛰影，给西侧修复进程预留平台。'][i]+'<br>入口　'+m.in.map((c,j)=>'ABC'[j]+' '+c[2]).join(' / ')+'<br>中枢　'+m.out.map(c=>c[2]).join(' / '),'grid',m.theme))
 dialog('作战手册','<div class="row tabs">'+names.map((n,j)=>btn('tab'+j,n,'',j==tab?'primary':'btn')).join('')+'</div>'+(tab===4?'<div class="simTip">选择节点试算隔离后的路径，再点一次恢复直通。通行时间按每秒 1 格计算，试算不影响对局。</div>':'')+'<div class="entries manual'+tab+'">'+s+'</div>','book')
 $('.dialog').classList.add('manual')
}
function viewDefault(){view={x:level==1?7.5:7,z:level==2?5:4.5,yaw:.127,tilt:.925,zoom:1}}
function setView(){
 let a=view.yaw,t=view.tilt,x=level==1?16:15,z=level==2?11:10
 let size=Math.max(((x*Math.abs(Math.sin(a))+z*Math.abs(Math.cos(a)))*Math.sin(t)+1.78)*H/(H-247*r), (Math.abs(Math.cos(a))*x+Math.abs(Math.sin(a))*z+.45)*H/(W-460*r))/view.zoom
 let off=38*r*size/H/Math.sin(t)
 camera(view.x+off*Math.sin(a),.16,view.z+off*Math.cos(a),a,t,size)
}
function screen(x,y,z){
 let p=V(x,y,z).project(cam)
 return [(p.x+1)*W/2,(1-p.y)*H/2]
}
function point(v,y=0){return screen(v.x+(v.ox||0),y,v.z+(v.oz||0))}
function floor(x,y,h=0){
 let p=V(x*2/W-1,1-y*2/H,0).unproject(cam),d=cam.getWorldDirection(V())
 return p.addScaledVector(d,(h-p.y)/d.y)
}
function cellAt(x,y){
 let p=floor(x,y,.25),c=game.at(Math.round(p.x),Math.round(p.z))
 if(c?.type=='pad')return c
 p=floor(x,y,.043);let a=Math.round(p.x),b=Math.round(p.z)
 return game.at(a,b)||obstacle(a,b,level)
}
function height(v){return v.c?(v.c.type=='pad'?1.12:.86):v.k==4?1.81:v.k>=6?1.13:.54}
let orbit
world.onwheel=e=>{if(!game||demo||exp||modal.innerHTML)return;view.zoom=Math.min(3.8,Math.max(.6,view.zoom*Math.exp(-e.deltaY*.0013)))}
window.oncontextmenu=e=>e.preventDefault()
window.onpointerdown=e=>{
 if(exp)return
 audioInit()
 if(e.target.closest('button'))sfx('click')
 if(!game||demo||modal.innerHTML)return
 if(e.button==2){drag=null;return resetPick()}
 if(e.button==1){e.preventDefault();orbit={x:e.clientX,y:e.clientY};return}
 if(e.button!=0)return
 let card=e.target.closest('[data-k]')
 if(card){choose(+card.dataset.k);drag={x:e.clientX,y:e.clientY};return}
 if(e.target!==world){
 let entry=e.target.closest('[data-entry]')
 if(entry&&!e.target.closest('[data-threat]')){resetPick();sel=game.inputs[+entry.dataset.entry];inspect()}
 return
 }
 let x=e.clientX,y=e.clientY,c=cellAt(x,y)
 if(confirm){if(pick==3){if(!orbit){let p=floor(x,y,.28);if(dist(p,confirm.c)>.24)mode=Math.atan2(p.x-confirm.c.x,p.z-confirm.c.z);commit()}} else if(c==confirm.c)commit();else resetPick();return}
 if(pick!=null){target(c);return}
 let hit=[...game.units,...game.towers].sort((a,b)=>b.z-a.z).find(v=>{
 let [sx,sy]=point(v,height(v)*.83)
 return Math.hypot(sx-x,sy-y)<H/cam.top*(v.k>=6&&!v.c ? .39:.21)
 })
 sel=hit||c?.tower||c;inspect()
}
window.onpointerup=e=>{
 if(e.button==1)orbit=null
 if(!drag||!game||demo)return
 let d=drag;drag=null
 if(e.target==world)target(cellAt(e.clientX,e.clientY))
 else if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>24)resetPick()
}
window.onpointermove=e=>{
 if(!game||demo||exp||modal.innerHTML)return
 let x=e.clientX,y=e.clientY;mouse={x,y}
 if(orbit){
 let a=orbit.x-x,b=orbit.y-y
 if(e.shiftKey){let p=floor(x,y),q=floor(orbit.x,orbit.y);view.x+=q.x-p.x;view.z+=q.z-p.z}
 else{view.yaw-=a*.007;view.tilt=Math.max(.27,Math.min(1.51,view.tilt-b*.007))}
 orbit=mouse
 }
 hover=e.target==world?cellAt(x,y):null
 if(!orbit&&confirm&&pick==3&&e.target===world){
 let p=floor(x,y,.28);if(dist(p,confirm.c)>.24)mode=Math.atan2(p.x-confirm.c.x,p.z-confirm.c.z)
 }
 let card=e.target.closest('[data-k]')
 emphasis=+(e.target.closest('[data-entry]')?.dataset.entry??-1)
 let threat=e.target.closest('[data-threat]')
 if(threat){
 let k=+threat.dataset.threat;tip.style.left=242*r+'px';tip.style.bottom=Math.max(140*r,H-y-80*r)+'px'
 tip.innerHTML='<div class="panel"><h3>'+threats[k][0]+'</h3>'+threats[k][3]+'</div>'
 }else if(card&&!drag&&pick==null){
 let k=+card.dataset.k
 tip.style.left=Math.min(W-306*r,card.getBoundingClientRect().left)+'px';tip.style.bottom=145*r+'px'
 tip.innerHTML='<div class="panel"><h3>'+gear[k][0]+'　·　'+gear[k][2]+'</h3>'+gear[k][7]+'</div>'
 }else tip.innerHTML=''
}
window.onkeydown=e=>{
 if(exp||e.repeat)return
 audioInit()
 if(e.key=='Escape'){if(modal.innerHTML&&!game?.over)close();else if(demo)home();else if(game&&!game.over){if(sel||pick!=null)resetPick();else playAction('menu')}return}
 if(!game||modal.innerHTML)return
 if(e.code=='Space'){e.preventDefault();playAction('pause')}
 if(demo)return
 if(e.code=='KeyF')viewDefault()
 if(e.code=='KeyR'){if(pick==3)mode+=pi/2;else playAction('rotate')}
 if(e.key=='Enter'&&confirm){e.preventDefault();commit()}
 if(+e.key>0&&+e.key<=9)choose(+e.key-1)
}
function line(pts,c,w=2,fill='',dash=[]){
 ctx.beginPath();for(let p of pts)ctx.lineTo(...p)
 if(fill){ctx.fillStyle=fill;ctx.fill()}
 if(c){ctx.setLineDash(dash);ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke();ctx.setLineDash([])}
}
function label(txt,x,y,c=white,s=14,bg='#06162cee'){
 ctx.font='bold '+s*r+'px "Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
 if(bg){let w=ctx.measureText(txt).width+14*r;ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(x-w/2,y-(s+9)*r/2,w,(s+9)*r,5*r);ctx.fill()}
 ctx.fillStyle=c;ctx.fillText(txt,x,y)
}
function circle(v,rad,c,h=.1,fill=true,ang=null){
 let pts=[],sector=ang!=null
 if(sector)pts.push(point(v,h))
 for(let j=0;j<=54;j++){
 let a=sector?ang+(j/54-.5)*tau/3:j*tau/54
 pts.push(screen(v.x+rad*Math.sin(a),h,v.z+rad*Math.cos(a)))
 }
 if(sector)pts.push(point(v,h))
 line(pts,c,2*r,fill?c.slice(0,7)+'29':'')
}
function tile(c,col,h=.12,alpha='36'){
 line([[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([a,b])=>screen(c.x+a*.46,h,c.z+b*.46)),col,1.8*r,col+alpha)
}
function pathGraphics(){
 let g=game,net=g.net,key=net.paths.map(p=>p.map(c=>c.id).join('|')).join(';')
 if(key!=pathKey){
 pathKey=key;roadGroup?.removeFromParent();roadGroup=group(scene);roads=[]
 net.paths.forEach((p,j)=>{
 let col='!'+routes[j]
 for(let l=1;l<p.length;l++){
 let u=p[l-1],v=p[l],a=Math.atan2(v.x-u.x,v.z-u.z),o=group(roadGroup,u.x,.034+j*.008,u.z);o.rotation.y=a
 let offset=(j-(g.inputs.length-1)/2)*.151
 box(o,col,offset,0,.5,.065,.014,1.015)
 let arrow=group(o,offset,.013,0)
 for(let s of [-1,1])box(arrow,col,s*.064,0,0,.055,.017,.191).rotation.y=-s*.78
 roads.push({o:arrow,j,l})
 }
 })
 }
 for(let {o,j,l} of roads){o.position.z=(g.t*1.4+.05)%1;o.visible=l%2==0||alarm>g.t;o.scale.setScalar(alarm>g.t&&g.shifted?.includes(g.inputs[j].tag)?1.2+.25*Math.sin(g.t*14):1)}
}
function effect(type,v,w,k){
 extras.addFX(type,v,w,k)
 if(type=='impact'){for(let c of w)effect('blast',c);return}
 let src=V(v.x+(v.ox||0),height(v)||.4,v.z+(v.oz||0)),dst=type=='beam'?V(w.x+(w.ox||0),height(w),w.z+(w.oz||0)):null
 let c=type=='beam'?k==13?'#ff4bc3':k>=10?red:k==3&&v.branch==1?gold:k==3&&v.branch==2?'#bc8aff':colors[k]:type=='die'||type=='break'||type=='blast'||type=='phase'||type=='leak'?red:type=='shell'?blue:type=='item'?colors[w]:type=='skill'?colors[v.k]:neon
 fx.push({type,v,c,src,dst,k,start:game.t,life:dst?(k==5?.43:.28):.76,rad:type=='item'?gear[w][6]||.87:type=='skill'?v.range:type=='shell'?2.3:type=='phase'?3:.84})
}
function effects(){
 let t=game.t
 fx=fx.filter(f=>t-f.start<f.life)
 for(let {type,v,c,src,dst,k,start,life,rad} of fx){
 let u=(t-start)/life
 ctx.save();ctx.globalAlpha=Math.min(1,1.6-u*1.6);ctx.shadowColor=c;ctx.shadowBlur=8*r
 if(type=='credit'){
 let [x,y]=screen(src.x,src.y+1.17,src.z)
 label('情报 +1',x,y-u*25*r,'#d2adff',14,null)
 }else if(type=='reveal'){
 let [x,y]=screen(src.x,1.67,src.z)
 label('显形',x,y-u*23*r,'#e5caff',13)
 circle(src,.49+u*.19,'#d7a3ff',.16+u*.45,false)
 }else if(type=='payload'){
 circle(src,1.65*Math.sqrt(u),'#ff4264',.35)
 label('载荷引爆',...point(src,1.72+u*.52),'#ff8d9c')
 }else if(dst){
 let p=src.clone().lerp(dst,Math.min(1,u*4)),a=screen(...src),b=screen(...p)
 if(k==4){
 const t=Math.min(1,u*3.5),arc=s=>{let q=src.clone().lerp(dst,s);q.y+=Math.sin(s*pi)*.88;return screen(...q)}
 b=arc(t);if(t<1)line(Array.from({length:11},(_,i)=>arc(t*(.46+i*.054))),c,4*r)
 }
 else if(k==13||k==5){
 let pts=[a]
 for(let j=1;j<9;j++){let q=src.clone().lerp(p,j/9);q.y+=k==5?Math.sin(pi*j/9)*.45:Math.sin(u*22+j*5)*.13;pts.push(screen(...q))}
 line([...pts,b],c,3*r)
 }else{
 if(k==3){let p0=src.clone().lerp(dst,Math.min(.86,.68/src.distanceTo(dst)));a=screen(...p0)}
 if(k==11||k==10||k==0||k>=16){
 let mid=src.clone().lerp(dst,.54);mid.y+=.32*(1-u)
 line([a,screen(...mid),b],c,6*r);circle(dst,.46*u,c,.42,false)
 }else{line([a,b],c,(k==3?3:6)*r);line([a,b],'white',1.38*r)}
 }
 if(k==4)circle(dst,(v.branch?1.45:1.05)*Math.sqrt(u),c,.25)
 if(k==5)label('+',b[0],b[1]-u*29*r,c,22,null)
 else for(let j=0;j<6;j++){
 let x=Math.cos(j*pi/3+u)*u*21*r,y=Math.sin(j*pi/3+u)*u*21*r
 line([[b[0]+x*.47,b[1]+y*.47],[b[0]+x,b[1]+y]],c,2*r)
 }
 }else{
 circle(src,rad*Math.sqrt(u),c,.15,false)
 for(let j=0;j<13;j++){
 let a=j*2.4,d=rad*u*(.4+(j%5)/8),p=screen(src.x+Math.cos(a)*d,.26+(j%4)*.47*Math.sin(pi*u),src.z+Math.sin(a)*d)
 ctx.fillStyle=j%3?c:white;ctx.fillRect(...p,4*r*(1-u),6*r)
 }
 }
 ctx.restore()
 }
}
function overlay(){
 let g=game,t=g.t
 ctx.lineJoin='round'
 let at=confirm?.c||hover,pr=confirm||(pick!=null&&at?g.check(pick,at):null)
 if(pick!=null&&!confirm)for(let c of g.cells){
 if((pick==8?c.tower&&c.tower.k<6:pick==7?g.road(c):!c.tower&&[c.type=='node'||c.type=='road',c.type=='road',c.type=='node',c.type=='pad',c.type=='pad',c.type=='pad',c.type=='node'][pick]))tile(c,'#6cfce1',c.type=='pad'?.28:.07,'15')
 }
 if(at&&(!demo||pick!=null)&&(pick!=null||!at.zone))tile(at,pr?.err?red:neon,at.type=='pad'?.29:.11)
 if(sel?.type&&pick==null&&!confirm)tile(sel,white,sel.type=='pad'?.31:.18,'13')
 if(at&&pick!=null&&gear[pick][6]){
 circle(at,pick==0&&at.type=='node'?1.09:gear[pick][6],pr?.err?red:colors[pick],.2,true,pick==3?mode:null)
 if(pick==3)line([point(at,.3),screen(at.x+Math.sin(mode)*3.65,.3,at.z+Math.cos(mode)*3.65)],white,r*2)
 }
 if(sel?.range&&pick==null)circle(sel,sel.k==0&&sel.c.type=='node'?1.09:sel.range,colors[sel.k],.22,true,sel.k==3?sel.angle:null)
 if(!g.active&&g.wave>2)for(let c of g.inputs){
 if(!g.wavePlan().some(o=>o.c===c&&o.k==4))continue
 let exit=g.outputs.slice().sort((a,b)=>dist(c,a)-dist(c,b))[0]
 line([point(c,1.4),point(exit,1.4)],'#d1ebff9c',1.7*r,'',[3*r,7*r])
 }
 if(!pr&&!demo){
 let entry=emphasis>=0?emphasis:g.inputs.indexOf(sel)
 if(entry>=0){
 let p=g.net.paths[entry],col=routes[entry],pts=p.map(c=>point(c,.185))
 line(pts,col+'55',11*r)
 line(pts,col,3*r)
 circle(p.at(-1),.89,col,.17,false)
 }
 }
 if(pr?.net)pr.net.paths.forEach((p,i)=>{
 let pts=p.map(c=>screen(c.x+.124*i-.08,.25,c.z+.125*i-.08))
 line(pts,'#021326',6*r);line(pts,routes[i],4*r,'',[10*r,6*r])
 
 })
 for(let c of g.cells){
 if(c.slow>0&&sel==c)tile(c,gold,.058,'0b')
 if(c.hole>0){tile(c,red,.12,'19');label((level==1?'黑洞 ':'锁死 ')+rate(c.hole),...point(c,.99),white,13,'#aa1846')}
 }
 if(level==2)label('气 隙　//　AIR GAP',...screen(7,-.85,5.49),'#ffba73',13,'#260f2099')
 if(level==1)label('公 网 流　≫',...screen(7.5,-.36,4.5),'#e6cfff',14,'#251946da')
 for(let c of [...g.inputs,...g.outputs]){
 let j=g.inputs.indexOf(c),col=j>=0?routes[j]:neon
 if(j>=0&&alarm>g.t&&g.shifted?.includes(c.tag))circle(c,.58+((alarm-g.t)*1.5%1)*.68,col,.16,false)
 let xy=j>=0?point(c,1.68):screen(c.x,-.22,c.z+.77)
 if(!g.units.some(u=>u.k>=6&&dist(c,u)<1.42)){
 label((j>=0&&pr?.net&&changed(pr.net.paths[j],j)?'改道 ':'')+c.tag+'  '+c.name,...xy,col,15)
 }
 }
 for(let c of g.nodes){
 if(c.tower){circle(c,.588,red,.146,false);label('隔离',...point(c,.31),white,12,'#be2449df')}
 else if(c.lock>0)label(rate(c.lock)+'s',...point(c,.42),gold,13)
 }
 effects()
 let occupied=[],tags=[]
 for(let v of [...g.towers,...g.units]){
 let boss=!v.c&&v.k>=6
 if(v.block)line([point(v,.44),point(v.block,.5)],gold,3*r,'',[4*r,3*r])
 else if(v.intent&&v.intent.hp>0)line([point(v,.47),point(v.intent,.78)],v.intent.k==1?gold:red,1.65*r,'',[4*r,5*r])
 if(v.warning)for(let c of v.warning.cells){tile(c,red,.3);circle(c,.63+.13*Math.sin(t*11),red,.19);label('! '+v.warning.left.toFixed(1),...point(c,.69),white,16,'#d41443')}
 let [x,y]=point(v,height(v)+(boss?1.24:v.c?.65:.49)),w=(boss?82:v.c?37:v.size<.89?21:29)*r
 if(!v.c){let y0=y
 while(occupied.some(([a,b,w0])=>Math.abs(a-x)<(w+w0)*.5+2*r&&Math.abs(y-b)<r*9)&&y0-y<r*40)y-=9*r
 }
 occupied.push([x,y,w])
 ctx.fillStyle='#041226';ctx.fillRect(x-w/2-1,y-r,w+2,r*6)
 if(v.c&&v.peak>v.hp){
 ctx.fillStyle='#ff8c61';ctx.fillRect(x-w/2,y,w*v.peak/v.max,3.8*r)
 }
 if(v.c&&t-v.hitTime<.64){
 let u=(t-v.hitTime)/.64
 ctx.save();ctx.globalAlpha=Math.min(1,(1-u)*2)
 label(v.damage?'−'+rate(v.damage):'盾 −'+rate(v.absorb),x+w*.92,y-8*r-u*23*r,v.damage?'#ff9979':'#8feaff',14,'#142033ea')
 ctx.restore()
 }
 ctx.fillStyle=v.hit>0?white:v.c?mint:red;ctx.fillRect(x-w/2,y,w*v.hp/v.max,3.8*r)
 if(v.shield>0){ctx.fillStyle=blue;ctx.fillRect(x-w*.5,y-4*r,w*Math.min(1,v.shield/120),3*r)}
 let text=v.enc>0?'加密':v.trap>0?'禁锢':v.stun>0?'压制':boss?'':v.c&&v.k==6?rate(14-v.age)+'s':v.c&&v.level==2?'Ⅱ':v.hidden?'伪装':v.block&&!v.c&&v.size>.89?'⚔':''
 if(boss)text=''
 if(text)tags.push({v,x,y:y-(v.shield>0?15:12)*r,text})
 if(sel===v){
 circle(v,.61,white,.21,false)
 if(!v.c){
 let n=v.k==4?v.dest:g.anchor(v,g.net.d),ps=[point(v,height(v))]
 while(n){ps.push(point(n,v.k==4?1.7:.23));n=v.k==4?null:g.net.next.get(n)}
 if(!v.intent)line(ps,white,2.3*r,'',[6*r,5*r])
 if(v.k==3||v.k==5)circle(v,v.k==3?2.8:2.3,v.k==3?'#f86bde':blue,.11)
 }
 }
 }
 // Keep status chips clear of nearby health bars, with encryption and stealth first.
 let placed=[]
 for(let {v,x,y,text} of tags.sort((a,b)=>(b.v.enc>0||b.v.hidden?1:0)-(a.v.enc>0||a.v.hidden?1:0))){
 let w=(text.length>1?39:25)*r
 if(placed.some(m=>m.text==text&&Math.abs(m.x-x)<w*1.14&&Math.abs(m.y-y)<24*r)&&!v.c)continue
 let offset=[0,-10,-20,-30].find(d=>!placed.some(m=>Math.abs(m.x-x)<(w+m.w)/2&&Math.abs(m.y-y-d*r)<22*r)&&!occupied.some(([a,b,w0])=>Math.abs(a-x)<(w0+w)/2&&Math.abs(b-y-d*r)<12*r))
 if(offset===undefined){if(!(v.enc>0||v.hidden||v.trap>0||v.c&&v.k==6))continue;offset=0}
 y+=offset*r
 placed.push({x,y,w,text})
 label(text,x,y,v.enc>0?'#ea7dff':v.stun>0?'#e6b4ff':white,12)
 }
 if(!confirm&&pick!=null&&mouse.x&&(demo||drag)){
 let x=mouse.x+28*r,y=mouse.y-12*r
 ctx.fillStyle='#091934ed';ctx.beginPath();ctx.roundRect(x,y,47*r,47*r,9*r);ctx.fill();ctx.strokeStyle=colors[pick];ctx.lineWidth=r*1.5;ctx.stroke()
 let img=$('.card[data-k="'+pick+'"] img');if(img?.complete&&img.naturalWidth)ctx.drawImage(img,x,y,47*r,47*r)
 else label(['封','降','复'][pick-6],x+24*r,y+24*r,colors[pick],21,null)
 }
 if(at&&!confirm&&pick!=null){
 let pos=point(at,1.2)
 label(pr.err||gear[pick][0]+' · '+(at.name||'可投放'),...pos,pr.err?'#ff8a97':neon)
 
 }else if(hover&&pick==null&&!demo&&!sel&&hover.type=='node')label(hover.name+' · '+(hover.tower?'已隔离':'直通'),...point(hover,1.05),mint)
 if(pr?.net?.bad){let bad=pr.net.bad;label('通路封死',...point(bad,1.96),white,17,'#d41c48');circle(bad,.59,red,.29)}
}
function playRender(){
 let g=game
 hud()
 setView();bg(g.t);animate(g.t);pathGraphics();extras.update()
 for(let [v,o] of actors)if(v.hp<=0||v.level!=o.level){o.root.removeFromParent();actors.delete(v)}
 for(let v of [...g.units,...g.towers]){
 if(!actors.has(v))actors.set(v,{...model(scene,v),level:v.level})
 actors.get(v).update(g.t)
 }
 overlay()
 if(notes.some(n=>n.end<simTime)){notes=notes.filter(n=>n.end>=simTime);showNotes()}
}
function advance(dt){
 if(modal.innerHTML||paused)return
 sub+=dt*speed
 while(sub>=1/60){
 if(!game||game.over)break
 sub-=1/60;ticks++;simTime=ticks/60
 game.tick(1/60)
 if(demo)demoFrame(simTime)
 }
}
import {init,mixAudio,soundEffect} from './audio.js'
function audioInit(){if(!exp){init();setAudio()}}
function sfx(id,k){if(!exp)soundEffect(id,k)}
function setAudio(){mixAudio(sound&&!exp?volume:0,level)}

import {scenario,shots,lines} from './demo.js'
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x),mix=(a,b,t)=>a+(b-a)*t
function setupDemo(){
 demo=scenario(game)
 fx=[];notes=[];showNotes();alarm=0
 cursor.innerHTML='<svg viewBox="0 0 32 40"><path fill="#041934" stroke="white" stroke-width="2.8" d="M3 3L27 21 16 22 23 34 17 37 10 25 3 32Z"/></svg>'
 $('#guide').innerHTML='<b class="mint">实战演示　0'+(level+1)+' / 03</b><br>'+game.map.demo
 demoFrame(0)
}
function mid(q){
 let el=$(q)
 if(!el)return [W*.9,H*.45]
 let b=el.getBoundingClientRect()
 return [b.x+b.width*.5,b.y+b.height*.5]
}
function demoFrame(t){
 let d=demo,g=game,i=level,keys=shots[i],j=keys.findIndex(k=>k[0]>t)
 if(j<0)j=keys.length-1
 let a=keys[j-1],b=keys[j],u=ease((t-a[0])/(b[0]-a[0])),[,x,z,yaw,tilt,zoom]=a.map((v,n)=>mix(v,b[n],u))
 view={x,z,yaw,tilt,zoom};setView()
 let title=lines[i].filter(k=>t>=k[0]).at(-1)[1]
 put('#caption','<span class="mint">0'+(i+1)+'　/　</span>'+title)
 let dest=point(d.target,i==2?.95:.23),p=[W*.68,H*.54],press=false,hide=false
 const slide=(a,b,l,h)=>a.map((v,j)=>mix(v,b[j],ease((t-l)/(h-l))))
 if(i!=2){
 let k=i?7:2,begin=i?5.32:2.15,drop=i?7.28:3.73,go=i?9.16:6,card=mid('[data-k="'+k+'"]')
 p=slide(p,card,begin-.84,begin)
 if(t>=begin){
 if(!d.drag){choose(k);d.drag=true;sfx('click')}
 p=slide(card,dest,begin+.14,drop)
 if(t<drop){hover=cellAt(...p);press=true;mouse={x:p[0],y:p[1]}}
 else{
 if(!d.preview){hover=d.target;target(d.target);d.preview=true}
 if(!d.done)d.button=mid('[data-a=confirm]')
 p=slide(dest,d.button,go-.94,go-.15)
 if(t>=go){
 if(!d.done){commit();hover=null;d.done=true;sfx('click')}
 press=t<go+.2;hide=t>go+.69
 }
 }
 }
 if(i==1&&t>=4.66&&d.gate.hp>0)g.hurt(d.gate,800)
 }else{
 if(t>=2.6&&d.boss.phase<2)d.boss.hp=Math.min(d.boss.hp,1235)
 p=slide(p,dest,8.26,9.35)
 if(t>=9.45){
 if(!d.select){sel=d.repair;inspect();sfx('click');d.select=true}
 if(!d.done)d.button=mid('#skill')
 p=slide(dest,d.button,9.68,10.39)
 press=t<9.66||t>10.47&&t<10.73
 if(t>=10.48&&!d.done){g.ability(d.repair);d.done=true}
 if(t>11.6){hide=true;if(sel)resetPick()}
 }
 }
 cursor.style.cssText='display:'+(hide?'none':'block')+';left:'+p[0]+'px;top:'+p[1]+'px;transform:scale('+(press?.81:1)+')'
 if(t>=18&&!exp)home()
}
async function finishFrame(){
 render()
 const pending=Array.from(document.images).filter(img=>!img.complete)
 if(pending.length){await Promise.all(pending.map(img=>img.decode()));render()}
}
let exportFPS
window.videoExport={
 runs:['demo-1','demo-2','demo-3'],
 async begin(id,{fps=30}={}){
 let i=window.videoExport.runs.indexOf(id);if(i<0||!(fps>0))throw Error('无效演示参数')
 exp=true;document.body.classList.add('export');exportFPS=fps;setAudio()
 battle(i,true);await finishFrame()
 return {frames:Math.ceil(18*fps)}
 },
 async frame(i){
 if(!exp)return
 let step=Math.max(1,Math.ceil(60/exportFPS)),hz=exportFPS*step
 while(ticks<i*step){simTime=++ticks/hz;game.tick(1/hz);demoFrame(simTime)}
 await finishFrame()
 },
 end(){exp=false;document.body.classList.remove('export');home();setAudio()}
}
