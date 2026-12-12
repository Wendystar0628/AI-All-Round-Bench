import {Jelly} from './jelly.js'
import {setup,Water} from './water.js'
import {View} from './view.js'
import {audio} from './sound.js'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const icons={
 jelly:'M3 17 5 7q1-4 7-4t7 4l2 10q0 4-9 4t-9-4M5 7q7 4 14 0M9 12l-.4 5m6-5 .4 5',
 wave:'M2 17q2 3 5 0t5 0 5 0 5 0M2 13c7 0 5-10 14-10q6 0 6 6-4-4-7 0t4 4',
 film:'M3 4h18v16H3zM3 9h18M9 4 6 9m10-5-3 5m-3 4 4 2-4 2z',
 mute:'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
 sound:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12',
 full:'M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5',
 center:'M12 8v9m-4-4 4 4 4-4M3 20h18M14 4a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
 multi:'M6 10v7m-3-3 3 3 3-3m7-6v9m-3-3 3 3 3-3M2 21h20M8 6a2 2 0 1 0-4 0 2 2 0 1 0 4 0M18 4a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
 offset:'M9 8l9 9m-6 0h6v-6M3 21h18M8 5a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
 drop:'M12 13V3m-4 6 4 4 4-4M4 14v6h16v-6',
 reset:'M4 10a8.5 8.5 0 1 1 1.3 7M4 4v6h6',
 step:'M5 5l10 7-10 7zM19 5v14',
 pause:'M7 5h3v14H7zM15 5h3v14h-3z',
 play:'M6 4 20 12 6 20z',
 close:'M5 5l14 14M5 19 19 5',
 mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
 home:'M4 10V5h5m6 0h5v5M4 14v5h5m6 0h5v-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0'
}
const icon=k=>`<svg viewBox="0 0 24 24" fill="${['pause','play'].includes(k)?'currentColor':'none'}" stroke="currentColor" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[k]}"/></svg>`
$$('[data-icon]').forEach(b=>b.innerHTML=icon(b.dataset.icon)+b.innerHTML)
const runs=['jelly-center','jelly-multi','jelly-offset','tank-full'],dur=[7.2,8.6,5.9,19.6]
const names=['正中单击','连击破裂','偏心冲击','风浪水槽']
const presets=[
 {mass:5.45,height:3.45,tough:6.8,stiff:.57},
 {mass:3.65,height:3,tough:3,stiff:.92},
 {mass:4.3,height:3.3,tough:5,stiff:.64},
 {amp:0,freq:.44,density:[.33,1,1.89]}]
const manual=[{mass:3.6,height:1.3,tough:2.1,stiff:.9},{amp:1.95,freq:.44,density:[.33,1,1.89]}]
const warps=[
 [[0,0],[.53,.46],[.91,.56],[2.16,.83],[3.08,1.15],[3.73,1.61],[4.42,1.96],[5.2,2.49],[7.2,5.7]],
 [[0,0],[.47,.41],[1.37,.81],[1.71,1.04],[2.56,1.46],[3.1,1.83],[3.61,1.96],[4.76,2.21],[5.94,2.69],[6.8,3.45],[8.6,6.55]],
 [[0,0],[.49,.438],[.94,.557],[2.1,.787],[3.15,1.19],[4.39,2.03],[5.9,4.44]],
 [[0,0],[.31,.235],[1.86,.79],[3.2,2.13],[8.2,7.13],[9.34,7.88],[10.95,8.51],[12.59,10.14],[14.48,11.04],[16.48,13.02],[19.6,17.18]]
]
// time, vertical coverage, yaw, pitch, aim height, horizontal framing
const shots=[
 [[0,8.88,.22,.255,3.21,0],[.54,6.36,.19,.30,2.32,0],[1.08,5.34,.13,.42,1.52,0],[1.77,5.28,-.05,.57,.98,0],[2.45,4.98,-.18,.31,.98,0],[3.17,6.19,-.24,.245,1.84,0],[3.65,6.22,-.26,.26,1.88,0],[4.5,5.05,-.24,.36,1.55,0],[5.25,5.5,-.17,.39,1.47,0],[7.2,6.24,.09,.32,1.46,0]],
 [[0,7.75,-.24,.3,2.69,0],[.95,5.11,-.12,.37,1.51,0],[1.47,7.22,-.056,.324,2.52,0],[2.16,5.68,.056,.35,1.78,0],[2.68,8.22,.16,.31,2.91,0],[3.68,5.85,.14,.596,1.61,0],[4.55,6.61,-.12,.67,1.07,0],[5.92,8.15,-.28,.47,.94,0],[8.6,8.41,.11,.34,1.03,0]],
 [[0,8.52,-.3,.24,3.,-.38],[.6,5.89,-.26,.29,2.19,.42],[1.36,5.15,-.17,.42,1.36,.79],[2.5,5.31,.0,.33,1.11,1.26],[3.6,6.28,.25,.39,1.09,1.43],[5.9,7.53,.41,.39,1.23,.63]],
 [[0,9.24,.26,.31,2.78,0],[.67,6.92,.22,.37,2.24,0],[1.57,5.83,.15,.45,2.1,0],[3.15,6.65,-.09,.12,1.76,0],[4.64,8.13,-.16,.134,2.2,0],[6.67,8.53,.13,.216,2.4,0],[8.32,7.94,.2,.177,2.55,-.44],[9.06,7.21,.15,.126,2.68,-1.31],[10.44,7.02,.03,.151,2.44,.36],[11.37,7.53,-.168,.218,2.41,.95],[12.14,7.15,-.156,.122,2.68,-.78],[13.46,6.59,.048,.145,2.38,1.22],[14.64,7.58,.145,.186,2.89,1.59],[15.76,7.86,.31,.23,2.23,1.34],[17.2,8.27,.251,.18,2.22,.28],[19.6,9.22,.15,.27,2.57,0]]
]
function track(keys,t,smooth=false){
 let i=1
 while(i<keys.length-1&&keys[i][0]<t)i++
 let a=keys[i-1],b=keys[i],c=keys[i-2]||a,d=keys[i+1]||b
 const u=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0])))
 return a.map((x,j)=>{
   // Weighted harmonic derivatives keep the time map increasing and
   // maintain continuous camera velocity across unequal shot intervals.
   const h=b[0]-a[0],s=(b[j]-x)/h
   function tangent(p,r,fallback){
     const l=r[0]-p[0]
     if(!l)return fallback
     const d=(r[j]-p[j])/l
     if(d*s<=0)return 0
     return 3*(h+l)/((2*h+l)/d+(h+2*l)/s)
   }
   let m=tangent(c,a,smooth?0:s),n=tangent(b,d,smooth?0:s)
   return x+(b[j]-x)*u*u*(3-2*u)+h*u*(1-u)*((1-u)*m-u*n)
 })
}
const view=new View($('#stage'))
let sim,tank=false,ready=true,paused=false,run=-1,mode=0,target=0,exporting=false,speed=1
let elapsed=0,steps=0,alpha=1,rate=30,dirty=true,busy=false,version=0
let yaw=0,pitch=0,zoom=1,drag
function resize(){
 const scale=exporting?1:Math.min(devicePixelRatio,1.5)
 view.resize(Math.round(innerWidth*scale),Math.round(innerHeight*scale));dirty=true
}
window.addEventListener('resize',resize)
function home(){yaw=pitch=0;zoom=1;dirty=true}
function draw(){
 if(!sim)return
 let ratio=innerWidth/innerHeight,span,angle,elev,y,x,offset=0
 if(run<0){
   const free=1-($('footer').offsetHeight+95)/innerHeight
   offset=($('footer').offsetHeight-38)/innerHeight*.5
   angle=tank?.218:.21;elev=tank?.274:.34;x=0
   y=tank?2.66:2.02
   span=tank?Math.max(14.95/ratio,7.13/free):Math.max(12.49/ratio,5.59/free)
   if(!tank){
     let height=Math.max(4.4,...sim.balls.map(b=>b.y+b.r))
     // Ease back in advance of a scheduled release.
     for(const b of sim.queue){
       const u=Math.min(1,Math.max(0,1-(b.at-sim.t)/.32))
       height=Math.max(height,4.4+(b.y+b.r-4.4)*u*u*(3-2*u))
     }
     y+=.56*(height-4.4)
     span=Math.max(span,(height+1.01)/free)
   }
 }else{
   let row=track(shots[run],elapsed,true)
   ;[,span,angle,elev,y,x]=row
   span*=Math.max(1,1.7/ratio)
   if(!exporting){span*=1.24;offset=.041}
 }
 view.draw(sim.sample(alpha),tank,{x,y,z:0,angle:angle+yaw,elev:Math.max(.037,Math.min(1.48,elev+pitch)),span:span*zoom},offset)
 dirty=false
}
function sync(){
 $('#jelly').classList.toggle('active',!tank);$('#tank').classList.toggle('active',tank)
 document.body.classList.toggle('wet',tank)
 $('#panel').hidden=run>=0;$('#cinema').hidden=run<0
 $('#cinema b').textContent=names[run]||''
 $('#launch').innerHTML=icon('drop')+(tank?'释放小球':'释放重球')
 $('#pause').innerHTML=icon((paused||ready)?'play':'pause')
 $('#pause').title=(ready?'开始':paused?'继续':'暂停')+'（空格键）'
 $('#speed').textContent=speed==1?'1.0×':speed+'×'
 $('#wave').innerHTML=icon('wave')+(sim?.wave?'停止造浪':'开始造浪')
 $('#status').textContent=paused?'暂停':ready?'就绪':run>=0?'演示中':'运行中'
 $('.clock i').style.background=paused?'#ed9936':'#0cbd91'
}
function timer(){
 $('time').textContent=elapsed.toFixed(2).padStart(5,'0')+' s'
 if(run>=0)$('progress').value=elapsed/dur[run]
}
const sound=(type,s)=>{if(!exporting&&!paused)audio.play(type,s)}
function initJ(){
 sim=new Jelly(run<0?manual[0]:presets[run],sound)
 sim.launch(run<0?mode:run,run<0?target:0)
}
async function reset(wet=tank,id=-1){
 audio.quiet()
 const tag=++version
 $('#menu').hidden=true;$('#notice').hidden=true
 tank=wet;run=id;paused=false;ready=id<0;elapsed=steps=0;alpha=1;speed=1;home()
 sim=null
 sync();timer()
 if(wet){
   try{
    await setup()
    if(tag!=version)return
    sim=new Water(id<0?manual[1]:structuredClone(presets[3]),sound)
    sim.release()
   }catch(e){
    $('#notice').hidden=false;$('#notice').textContent='水槽需要启用 WebGPU · '+e.message
    throw e
   }
 }else initJ()
 if(tag==version){draw();sync()}
}
function script(w){
 const t=w.t-2.17
 w.wave=t>=0&&t<4/.44
 if(w.wave)w.params.amp=[.43,1.09,2.1,2.22][Math.floor(t*.44)]||2.22
}
async function advance(t){
 const tag=version
 elapsed=t
 let physical=run<0?t:track(warps[run],t)[1]
 let exact=physical*(tank?90:150)
 let count=Math.ceil(exact-1e-8),n=count-steps
 alpha=Math.min(1,1+exact-count)
 steps=count
 if(tank){if(n>0)await sim.advance(n,run>=0?script:null)}
 else for(let k=0;k<n;k++)sim.step()
 if(tag!==version)return
 draw();timer()
 if(run>=0&&t>=dur[run]){paused=true;sync()}
}
let last=0
async function loop(now){
 requestAnimationFrame(loop)
 if(exporting||busy||!sim)return
 let delta=Math.min(.083,(now-last)/1000)*speed
 last=now
 if(ready||paused){if(dirty)draw();return}
 busy=true
 try{
   await advance(Math.min(elapsed+delta,run<0?1e6:dur[run]))
 }finally{busy=false}
}
async function nextFrame(){
 if(!sim||exporting||busy||run>=0&&elapsed>=dur[run])return
 paused=true;ready=false;busy=true
 audio.quiet();sync()
 try{
   await advance(Math.min(elapsed+1/30,run<0?1e6:dur[run]))
 }finally{busy=false}
}
$('#step').onclick=nextFrame
function start(){
 if(!sim)return
 if(!ready){
   if(tank){if(sim.count>=60){
     $('#notice').textContent='已释放 60 颗小球，重置水槽后可重新投放'
     $('#notice').hidden=false;setTimeout(()=>$('#notice').hidden=true,2500);return
   }sim.release()}
   else sim.launch(mode,target)
 }
 paused=false;ready=false;sync()
}
function pause(){
 if(ready){start();return}
 if(run>=0&&elapsed>=dur[run]){reset(tank,run);return}
 paused=!paused;if(paused)audio.quiet();sync()
}
function preview(){if(ready&&!tank){initJ();dirty=true}}
function slider(root,label,i,min,max,step,unit='',color=''){
 let params=root=='gelParams'?manual[0]:root=='density'?manual[1].density:manual[1]
 let l=document.createElement('label')
 l.title=root=='density'?'相对水的密度，低于 1 上浮，等于 1 悬浮，高于 1 下沉':{
   stiff:'硬度越低，果冻越柔软，振荡越慢',
   tough:'结实度越高，果冻越难开裂',
   mass:'连续模式会逐次增加冲击质量',
   height:'下次投放时的起始高度',
   amp:'推板向前移动的距离',
   freq:'每秒造浪次数'
 }[i]
 l.innerHTML=`<div>${color?'<em style="background:'+color+'"></em>':''}${label}<output></output></div><input aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}" value="${params[i]}">`
 $('#'+root).append(l)
 const input=l.querySelector('input')
 if(root==='density'){
   const neutral=document.createElement('button')
   neutral.type='button'
   neutral.className='neutral'
   neutral.title='设为中性浮力（1.00）'
   neutral.onclick=e=>{e.preventDefault();input.value=1;input.oninput()}
   l.append(neutral)
 }
 function show(){
  input.style.setProperty('--range',(params[i]-min)/(max-min)*100+'%')
  l.querySelector('output').value=params[i].toFixed(step<.1?2:1)+unit
 }
 input.oninput=()=>{params[i]=+input.value;show();preview()}
 show()
}
slider('gelParams','硬度','stiff',.3,2,.05)
slider('gelParams','结实度','tough',.3,9,.1)
slider('gelParams','重球质量','mass',.5,7,.1,' kg')
slider('gelParams','下落高度','height',.4,5,.1,' m')
;['红球密度','黄球密度','紫球密度'].forEach((s,i)=>slider('density',s,i,.2,2.8,.01,'',['#ff4d24','#e9b600','#6636e4'][i]))
slider('waveParams','推板幅度','amp',.1,2.4,.05,' m')
slider('waveParams','造浪频率','freq',.24,.64,.02,' Hz')
$$('#mode button').forEach((b,i)=>b.onclick=()=>{
 mode=Number(b.dataset.mode);$$('#mode button').forEach(x=>x.classList.toggle('active',x==b));preview()
})
$$('.targets button').forEach(b=>b.onclick=()=>{
 target=+b.dataset.i;$$('.targets button').forEach(x=>x.classList.toggle('chosen',x==b));preview()
})
$('#jelly').onclick=()=>reset(false);$('#tank').onclick=()=>reset(true)
$('#home').onclick=home
$('#launch').onclick=start
$('#wave').onclick=()=>{
 if(!sim)return
 if(ready){sim=new Water(manual[1],sound);ready=false}
 sim.wave=!sim.wave;paused=false;sync()
}
$('#pause').onclick=pause;$('#reset').onclick=()=>reset(tank,run)
$('#speed').onclick=()=>{speed=speed==1?.5:speed==.5?.25:1;sync()}
$('#exit').onclick=()=>reset()
$('#replay').onclick=()=>reset(tank,run)
$('#sound').onclick=async()=>{
 await audio.toggle()
 $('#sound').innerHTML=icon(audio.enabled?'sound':'mute');$('#sound').title=audio.enabled?'关闭音效':'开启音效'
}
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
$('#demo').onclick=()=>$('#menu').hidden=!$('#menu').hidden
names.forEach((name,i)=>{
 let b=document.createElement('button')
 b.innerHTML=icon(['center','multi','offset','wave'][i])+name+'<small>'+dur[i].toFixed(1)+' s</small>'
 b.onclick=()=>reset(i==3,i)
 $('#menu').append(b)
})
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#demo,#menu'))$('#menu').hidden=true})
$('#stage').onpointerdown=e=>{if(!exporting){drag=e;$('#stage').setPointerCapture(e.pointerId)}}
$('#stage').onpointermove=e=>{
 if(!drag||exporting)return
 yaw-=(e.clientX-drag.clientX)*.006;pitch+=(e.clientY-drag.clientY)*.005
 drag=e;dirty=true
}
$('#stage').onlostpointercapture=()=>drag=null
$('#stage').onwheel=e=>{if(!exporting){zoom=Math.min(1.85,Math.max(.45,zoom*Math.exp(e.deltaY*.001)));dirty=true}}
document.onkeydown=e=>{
 if(exporting)return
 if(e.code=='Space'){e.preventDefault();pause()}
 if(e.code=='ArrowRight'&&e.target.tagName!='INPUT'){e.preventDefault();nextFrame()}
 if(e.code=='KeyR')reset(tank,run)
 if(e.key=='Escape'&&run>=0)reset()
}
resize()
await reset(false)
requestAnimationFrame(loop)
window.videoExport={
 runs,
 async begin(id,{fps}){
   const i=runs.indexOf(id)
   if(i<0)throw Error('未知演示')
   exporting=true;rate=fps;document.body.classList.add('export')
   while(busy)await new Promise(r=>setTimeout(r,1))
   resize();await reset(i==3,i)
   return {frames:Math.ceil(dur[i]*fps)}
 },
 async frame(i){await advance(i/rate)},
 end(){exporting=false;document.body.classList.remove('export');resize();return reset(tank)}
}
