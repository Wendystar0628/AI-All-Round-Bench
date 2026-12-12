"use strict";
const tones = l=>l.notes || [[0,220,1,1]]
const tau=2*Math.PI
// Phase integration at control rate lets a pitch keyframe bend an existing note.
function pitchCurve(l,t){
  if(!l.keys.hz?.length&&!l.expr.hz)return t*l.p.hz
  let k="pitch/"+owner(l).id+l.id, sums=cache.get(k)||[0],step=1/240
  t=Math.max(0,t)
  let index=Math.floor(t/step)
  for(let j=sums.length-1;j<=index;j++)sums.push(sums[j]+val(l,"hz",(j+.5)*step)*step)
  cache.set(k,sums)
  return mix(sums[index],sums[index+1],t/step-index)
}
function sourceTime(l,t){
  return l.remapped?val(l,"remap",t):t-l.start+(l.shift||0)
}
function synth(l,t){
  if(t<l.start||t>=l.end)return 0
  let v=0,at=l.start-(l.shift||0),phase=pitchCurve(l,t)
  for(let [b,h,m,d] of tones(l)){
    let age=t-at-b
    if(age<0)continue
    let life=Math.max(.002,d*val(l,'decay',b+at))
    if(age>life)continue
    let envelope=Math.min(1,age/.004,(life-age)/.017)*m
    let f=age/life,phi=(phase-pitchCurve(l,b+at))*h/220*tau
    let n=Math.floor(age*24000),wave=Math.sin(phi),tail=Math.exp(-5*f)
    if(l.tone=='钟鸣'){
      let strike=m>=.9
      if(strike){
        let u=Math.min(.19,age)
        phi*=1-.46*(age-u+u*u/.38)/Math.max(.0001,age)
        v+=envelope*(1.6*Math.exp(-age*8)*Math.sin(tau*(54*age+3.2*(1-Math.exp(-24*age))))+
          .86*Math.exp(-age*24)*(noise(n*3.7)-noise(n*3.7+1))+
          .35*Math.exp(-age*4.6)*Math.sin(tau*1180*age)+.22*Math.exp(-age*6)*Math.sin(tau*1687*age))
      }
      wave=Math.sin(phi)+Math.exp(-2*f)*(.49*Math.sin(phi*2.01)+.26*Math.sin(phi*3.5)+.1*Math.sin(phi*5.7))
    }else if(l.tone=='噪声')wave=noise(n)*2-1
    else if(l.tone=='三角')wave=Math.asin(wave)*2/Math.PI
    else if(l.tone=='方波')wave=Math.sign(wave)*.7
    v+=envelope*tail*wave
  }
  return v*clamp(val(l,"gain",t),0,100)*.004
}
function buildMix(c,ancestors=[]){
 if(!c||ancestors.includes(c))return null
 let sources=[]
 for(let l of c.layers){
   if(!l.on)continue
   if(l.type=="sound")sources.push(t=>synth(l,t))
   if(l.type=="comp"){
     let child=buildMix(comp(l.ref),[...ancestors,c])
     if(child)sources.push(t=>visible(l,t)?child(sourceTime(l,t)):0)
   }
 }
 if(!sources.length)return null
 return t=>{let v=0;if(t>=0&&t<c.d)for(let source of sources)v+=source(t);return v}
}
function notePanel(l){
 return '<div class="noteHead"><span>时间 s</span><span>音高 Hz</span><span>力度</span><span>时值 s</span></div>'+
 tones(l).map((a,i)=>'<div class="noteRow">'+a.map((v,j)=>`<input type="number" step="${[.01,1,.05,.01][j]}" value="${v}" onchange="changeNote(${i},${j},+this.value)">`).join("")+btn("trash","移除音符",`changeNote(${i},-1)`,"small dim")+"</div>").join("")+
 btn("plus","在播放头处加入音符","changeNote(-1)","border","在当前帧添加音符")
}
function changeNote(i,j,v){
 let l=sel();if(l.lock)return
 history();l.notes??=tones(l)
 if(i==-1)l.notes.push([round(Math.max(0,time-l.start+(l.shift||0))),220,.65,1])
 else if(j==-1)l.notes.splice(i,1)
 else if(isFinite(v))l.notes[i][j]=clamp(v,[0,1,0,.01][j],[C.d,16000,1,C.d][j])
 l.notes.sort((a,b)=>a[0]-b[0]);refresh()
}
let audioOrigin=0,queued=0,soundSource
function audioSync(){
 silence();soundSource=null
 if(playing)clockStart=performance.now()-time*1000
 if(!playing||muted||exporting)return
 audio??=new AudioContext()
 audio.resume()
 soundSource=buildMix(C)
 if(!soundSource)return
 queued=time
 audioOrigin=audio.currentTime-time+.032
 queueSound(true)
}
function queueSound(first=false){
 if(!soundSource||muted||exporting||queued>=C.work[1]||queued>time+1.25)return
 let rate=24000,count=Math.ceil(Math.min(2.5,C.work[1]-queued)*rate)
 if(count<=0)return
 let b=audio.createBuffer(1,count,rate),a=b.getChannelData(0)
 for(let j=0;j<count;j++)a[j]=Math.tanh(soundSource(queued+j/rate))
 if(first)audioOrigin=audio.currentTime-time+.012
 let s=audio.createBufferSource();s.buffer=b;s.connect(audio.destination);s.start(audioOrigin+queued)
 voices.push(s);queued+=count/rate
}
function level(){
 let key="mix/"+C.id,source=cache.get(key)
 if(!source){source=buildMix(C)||(()=>0);cache.set(key,source)}
 let v=0
 if(!muted)for(let j=0;j<48;j++)v+=source(time+j*.00021)**2
 for(let [i,bar] of $$(".levels i").entries())bar.style.width=clamp((v/48)**.22*(1.34-i*.13))*100+"%"
}
