// 原创实时合成。音乐、环境和短音效共用压缩器。
let ac,master,noise,music,timer,playing=-1,vol=0,beat=0,stepAt,amb=[]
function tone(hz,end,dur,amp,kind='sine',delay=0,attack=.008,bus=master){
 let start=ac.currentTime+delay,osc=ac.createOscillator(),gain=ac.createGain()
 osc.type=kind;osc.frequency.setValueAtTime(hz,start);osc.frequency.exponentialRampToValueAtTime(end,start+dur)
 gain.gain.setValueAtTime(.00001,start);gain.gain.exponentialRampToValueAtTime(amp,start+attack);gain.gain.exponentialRampToValueAtTime(.0001,start+dur)
 osc.connect(gain).connect(bus);osc.start(start);osc.stop(start+dur+.025)
}
function hiss(f,dur,g,t=0,type='bandpass'){
 let n=ac.createBufferSource(),flt=ac.createBiquadFilter(),gain=ac.createGain(),st=ac.currentTime+t
 n.buffer=noise;flt.type=type;flt.frequency.value=f;flt.Q.value=.86
 gain.gain.setValueAtTime(g,st);gain.gain.exponentialRampToValueAtTime(.0001,st+dur)
 n.connect(flt).connect(gain).connect(master);n.start(st);n.stop(st+dur)
}
const themes=[
 [[0,3,7,10,14,15,19,22],[0,0,-5,-2],[0,2,4,6,5,2,4,3,0,1,2,3,6,4,2,3],55,.212],
 [[0,2,5,7,9,12,16,17],[0,-2,-5,-7],[7,5,3,1,2,4,0,2,4,2,0,1,4,3,2,5],65.406,.191],
 [[0,1,3,7,8,12,13,15],[0,-1,0,3],[0,0,3,0,4,1,0,2,0,5,4,3,0,2,1,3],46.25,.164]]
function tick(){
 if(!ac||!vol||playing<0)return
 if(stepAt<ac.currentTime)stepAt=ac.currentTime
 let [scale,bass,mel,base,dt]=themes[playing]
 while(stepAt<ac.currentTime+.12){
 let t=stepAt-ac.currentTime,j=beat%16,f=base*2**(bass[(beat>>4)%4]/12),n=scale[mel[j]],h=f*4*2**(n/12)
 if(!j){
 for(let k of [0,scale[2],scale[3],12])tone(f*2*2**(k/12),f*2*2**(k/12)*1.003,dt*22,.048,'sine',t,.43,music)
 }
 if(j%4==0||j==11)tone(f*1.04,f,dt*3.9,.14,'triangle',t,.011,music)
 if(j%4==0)tone(118,39,.34,.16,'sine',t)
 if(j%2)hiss(playing==2?3200:7100,.084,.029,t)
 if(j==4||j==12)hiss(1600,.19,.045,t)
 if(playing||j%3)tone(h,h*.998,.47,.037,'triangle',t,.024,music)
 if(j%2==0)tone(h*2,h*2,.35,.017,'sine',t+dt*.74,.019,music)
 beat++;stepAt+=dt
 }}
export function init(){
 if(ac){if(ac.state=='suspended')ac.resume();return}
 ac=new AudioContext()
 let comp=ac.createDynamicsCompressor()
 master=ac.createGain();master.gain.value=0;master.connect(comp).connect(ac.destination)
 music=ac.createGain();music.connect(master)
 let delay=ac.createDelay(),fb=ac.createGain();delay.delayTime.value=.322;fb.gain.value=.26
 music.connect(delay).connect(fb);fb.connect(master);fb.connect(delay)
 noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate)
 let a=noise.getChannelData(0),seed=14431
 for(let j=0;j<a.length;j++){seed=seed*16807%2147483647;a[j]=seed/1073741824-1}
 timer=setInterval(tick,48)
}
export function mixAudio(v,i){
 if(!ac)return
 vol=v;master.gain.setTargetAtTime(v,ac.currentTime,.033)
 if(playing==i)return
 for(let o of amb)o.stop()
 amb=[];playing=i;beat=0;stepAt=ac.currentTime
 let n=ac.createBufferSource(),flt=ac.createBiquadFilter(),gain=ac.createGain()
 n.buffer=noise;n.loop=true;flt.type='lowpass';flt.frequency.value=[365,1250,195][i];gain.gain.value=[.061,.035,.124][i]
 n.connect(flt).connect(gain).connect(master);n.start();amb.push(n)
 for(let f of [[55,82.56],[65.4,98.2],[46.25,47.02]][i]){
 let o=ac.createOscillator(),g=ac.createGain();o.frequency.value=f;g.gain.value=.036;o.connect(g).connect(master);o.start();amb.push(o)
 }
}
let times={}
function bossSignal(k,warning){
 const f=[55,73.42,46.25][k-6]||55
 // 集群的重拍、蜃楼的双声干涉、蛰影的降调脉冲。
 if(k===6){
 for(let j=0;j<4;j++){
 let t=j*.234
 tone(f*2.55,f*.7,.59,.223,'triangle',t);hiss(620-j*93,.374,.234,t)
 tone(f*6,f*3,.19,.055,'sawtooth',t+.032)
 }
 }else if(k===7){
 for(let j=0;j<3;j++)for(let s of [-1,1]){
 let a=f*[3,4,6][j];tone(a+s*3,a*1.54+s*6,.92,.072,'sine',j*.187,.096)
 }
 tone(f*1.7,f*.63,1.4,.175,'triangle');hiss(1250,1.3,.14)
 }else{
 hiss(405,1.6,.24);tone(93,29,1.6,.25,'triangle')
 for(let j=0;j<7;j++){
 let a=f*(14-j*1.69)
 tone(a,a*.47,.227,.062,'sawtooth',j*.12)
 }
 }
 if(warning)for(let j=0;j<3;j++)tone(880,850,.17,.071,'sine',j*.66)
}

export function soundEffect(id,k){
 if(!ac||!vol)return
 let key=id+k
 if(ac.currentTime-times[key]<.054)return
 times[key]=ac.currentTime
 switch(id){
 case 'click':tone(940,1340,.061,.057);tone(550,550,.12,.052,'triangle',.036);break
 case 'error':tone(290,128,.31,.086,'triangle');break
 case 'leak':tone(290,128,.43,.096,'sawtooth');tone(185,46,.89,.16,'triangle',.147);break
 case 'withdraw':case 'expire':tone(470,180,.28,.081,'sine');hiss(1280,.26,.064);break
 case 'payload':tone(186,36,.573,.19,'triangle');hiss(950,.57,.253);break
 case 'credit':tone(990,1320,.17,.041);tone(1485,1485,.28,.039,'sine',.069);break
 case 'reveal':tone(495,1190,.283,.069,'sine');hiss(3260,.24,.087);break
 case 'end':
 for(let j=0;j<5;j++){
 let f=(k?[261.63,329.63,392,523.25,659.26]:[261.63,246.94,196,174.61,130.81])[j]
 tone(f,f,1.42,.088,'triangle',j*.163,.036);tone(f*.5,f*.5,1.64,.074,'sine',j*.163,.05)
 }
 break
 case 'build':case 'ready':case 'item':case 'skill':case 'route':
 for(let j=0;j<3;j++){let f=([330,415,495,610,740,880,990,1100,1320][k]||420)*[1,1.5,2][j];tone(f*.96,f,id=='skill'?.87:.31,.085,'sine',j*.075)}
 if(id=='skill'||id=='item'){
 hiss(1900,.72,.143)
 if(k==1||k==6)tone(596,74,.736,.112,'triangle')
 if(k==7)for(let j=0;j<4;j++)tone(630-j*74,220,.24,.104,'triangle',j*.135)
 if(k==5||k==8)for(let j=0;j<4;j++)tone(392*1.25**j,394*1.25**j,.78,.053,'sine',j*.11,.06)
 }
 break
 case 'seal':case 'open':tone(id=='seal'?255:69,id=='seal'?62:312,.46,.18,'triangle');hiss(1440,.33,.136);break
 case 'start':case 'new':case 'warn':case 'phase':
 if(k>=6||id=='warn'||id=='phase'){
 bossSignal(k,id=='warn')
 }else{tone(420,420,.28,.092);tone(id=='new'?315:630,id=='new'?300:630,.46,.12,'triangle',.16)}break
 case 'shell':tone(246,493,.546,.067);tone(370,740,.46,.059,'sine',.057);break
 case 'clone':tone(451,953,.19,.08);tone(951,493,.215,.045,'sine',.102);break
 case 'beam':
 if(k==3)tone(1360,215,.132,.079,'triangle')
 else if(k==5)tone(620,930,.26,.028)
 else if(k==4){tone(560,90,.32,.129);hiss(1300,.28,.14)}
 else if(k>=16){hiss(981,.47,.22);tone(141,31,.56,.19,'triangle')}
 else if(k==13)tone(790,97,.26,.042,'sawtooth')
 else{hiss(k==0?2100:820,.2,.16);tone(k==11?94:191,46,.24,.185,'triangle')}
 break
 case 'die':case 'impact':case 'break':
 hiss(740,id=='die'?.22:.81,.25);tone(165,28,id=='die'?.23:.68,.17,'triangle');break
 }
}
