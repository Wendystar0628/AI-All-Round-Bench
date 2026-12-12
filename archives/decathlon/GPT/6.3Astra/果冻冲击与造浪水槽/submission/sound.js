let ctx,master,noise
const recent={}
function mixBus(){
 master=ctx.createGain()
 master.gain.value=.42
 master.connect(ctx.destination)
}
function tone(f0,f1,gain,duration,type='sine',delay=0){
 const t=ctx.currentTime+delay,osc=ctx.createOscillator(),v=ctx.createGain()
 osc.type=type;osc.frequency.setValueAtTime(f0,t);osc.frequency.exponentialRampToValueAtTime(f1,t+duration)
 v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(gain,t+.005)
 v.gain.exponentialRampToValueAtTime(.0001,t+duration)
 osc.connect(v).connect(master);osc.start(t);osc.stop(t+duration+.01)
}
function hiss(freq,q,gain,length,attack=.003){
 const t=ctx.currentTime,n=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),v=ctx.createGain()
 n.buffer=noise;filter.type='bandpass';filter.frequency.value=freq;filter.Q.value=q
 v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(gain,t+attack);v.gain.exponentialRampToValueAtTime(.0001,t+length)
 n.connect(filter).connect(v).connect(master);n.start(t);n.stop(t+length)
}
export const audio={
 enabled:false,
 async toggle(){
   if(!ctx){
     ctx=new AudioContext()
     mixBus()
     noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
     let a=noise.getChannelData(0)
     for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1
   }
   await ctx.resume();this.enabled=!this.enabled;if(!this.enabled)this.quiet()
 },
 quiet(){
   if(!ctx)return
   const previous=master
   previous.gain.setTargetAtTime(0,ctx.currentTime,.009)
   setTimeout(()=>previous.disconnect(),120)
   mixBus()
   for(let name in recent)delete recent[name]
 },
 play(kind,energy){
   if(!this.enabled||ctx.currentTime-(recent[kind]??-1)<.067)return
   recent[kind]=ctx.currentTime
   let g=Math.min(1,energy*.124)
   if(kind=='hit'){tone(160,38,.78*g,.29);hiss(390,.66,.9*g,.17);tone(290,90,.16*g,.12)}
   if(kind=='boing'){tone(103,339,g*.3,.32);tone(177,95,g*.21,.28)}
   if(kind=='metal'){for(let f of [385,913,1812,2824])tone(f,f*.97,g*.24,.45);hiss(2900,1,g*.42,.08)}
   if(kind=='crack'){hiss(1700,.64,g*1.75,.23);for(let i=0;i<9;i++)tone(290+i*93,76,.27*g,.078,'triangle',i*.013)}
   if(kind=='splash'){hiss(1850,.42,.74*g,.67,.028);tone(130,59,.48*g,.28);for(let i=0;i<5;i++)tone(300+i*154,943+i*112,g*.08,.11,'sine',i*.037)}
   if(kind=='bead'){tone(925,604,g*.29,.086);tone(1370,1200,.16*g,.08);hiss(680,.55,.62*g,.15)}
   if(kind=='surf'){hiss(850,.43,.67*g,1.28,.19);hiss(3960,.56,.33*g,1.13,.21);tone(99,42,.17*g,.46)}
   if(kind=='wall'){hiss(235,.53,1.38*g,.97,.04);tone(119,38,.41*g,.44);hiss(1760,.42,.95*g,1.19,.091)}
   if(kind=='wave'){hiss(360,.45,1.25*g,2.48,.63);hiss(2800,.63,.32*g,2.45,.94);tone(51,39,.25*g,1.6)}
 }
}
