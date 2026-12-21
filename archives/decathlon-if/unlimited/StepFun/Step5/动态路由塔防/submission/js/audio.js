(function(global){
'use strict';
class AudioEngine{
  constructor(){this.ctx=null;this.master=null;this.music=null;this.sfxGain=null;this.ambient=null;this.enabled=false;this.muted=false;this.silent=false;this.volume=.55;this.uiVolume=.7;this.mapIndex=0;this.timer=null;this.step=0;this.nextNote=0;this.voices=0;this.lastSfx={};}
  init(){if(this.ctx){if(this.ctx.state==='suspended')this.ctx.resume();return;}try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;this.ctx=new AC();this.master=this.ctx.createGain();this.master.gain.value=this.muted?0:this.volume;this.master.connect(this.ctx.destination);this.music=this.ctx.createGain();this.music.gain.value=.18;this.music.connect(this.master);this.sfxGain=this.ctx.createGain();this.sfxGain.gain.value=.55;this.sfxGain.connect(this.master);this.noise=this.makeNoise();this.enabled=true;if(this.ambientWanted)this.startMap(this.mapIndex);}catch(e){console.warn('audio unavailable',e);}}
  makeNoise(){const ctx=this.ctx,b=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),d=b.getChannelData(0);let last=0;for(let i=0;i<d.length;i++){last=(last+(Math.random()*2-1)*.02)/1.02;d[i]=last*3.5;}return b;}
  startMap(index){this.mapIndex=index;this.ambientWanted=true;if(!this.ctx||this.silent)return;this.stopMap();const ctx=this.ctx;this.ambient=ctx.createGain();this.ambient.gain.value=.12;this.ambient.connect(this.music);const o1=ctx.createOscillator(),o2=ctx.createOscillator(),f=ctx.createBiquadFilter(),n=ctx.createBufferSource();o1.type='sine';o2.type='triangle';f.type='lowpass';f.frequency.value=420;n.buffer=this.noise;n.loop=true;o1.connect(f);o2.connect(f);n.connect(f);f.connect(this.ambient);const base=[55,49,41][index]||55;o1.frequency.value=base;o2.frequency.value=base*1.5;o1.start();o2.start();n.start();this.ambientNodes=[o1,o2,n];this.step=0;this.nextNote=ctx.currentTime+.1;this.timer=setInterval(()=>this.schedule(),120);}
  stopMap(){if(this.timer){clearInterval(this.timer);this.timer=null;}if(this.ambientNodes){for(const n of this.ambientNodes){try{n.stop();}catch(e){}}this.ambientNodes=null;}if(this.ambient){try{this.ambient.disconnect();}catch(e){}this.ambient=null;}}
  schedule(){if(!this.ctx||!this.music||this.silent)return;const ctx=this.ctx;if(this.nextNote<ctx.currentTime-.5)this.nextNote=ctx.currentTime+.05;const scales=[[0,7,12,15,19,24],[0,3,7,10,14,19],[0,2,7,9,12,17]];const scale=scales[this.mapIndex]||scales[0];const base=[220,196,164][this.mapIndex]||220;const beat=60/([82,92,70][this.mapIndex]||82)/2;let guard=0;while(this.nextNote<ctx.currentTime+.3&&guard++<8){const s=scale[(this.step*3+Math.floor(this.step/4))%scale.length];this.tone(base*Math.pow(2,s/12),this.nextNote,beat*1.8,'sine',.035,this.music);if(this.step%4===0)this.tone(base/2*Math.pow(2,s/12),this.nextNote,beat*3.2,'triangle',.045,this.music);this.step++;this.nextNote+=beat;}}
  tone(freq,when,dur,type='sine',vol=.1,dest=null,slide=null){if(!this.ctx||this.silent||this.voices>28)return;const ctx=this.ctx,o=ctx.createOscillator(),g=ctx.createGain();this.voices++;o.onended=()=>{this.voices=Math.max(0,this.voices-1);};o.type=type;o.frequency.setValueAtTime(freq,when);if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(20,slide),when+dur);g.gain.setValueAtTime(.0001,when);g.gain.exponentialRampToValueAtTime(Math.max(.0002,vol),when+.012);g.gain.exponentialRampToValueAtTime(.0001,when+dur);o.connect(g);g.connect(dest||this.sfxGain);o.start(when);o.stop(when+dur+.03);}
  noiseHit(when,dur,vol,freq,dest=null){if(!this.ctx||this.silent||this.voices>28)return;const ctx=this.ctx,s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();this.voices++;s.onended=()=>{this.voices=Math.max(0,this.voices-1);};s.buffer=this.noise;f.type='bandpass';f.frequency.value=freq;f.Q.value=.8;g.gain.setValueAtTime(vol,when);g.gain.exponentialRampToValueAtTime(.0001,when+dur);s.connect(f);f.connect(g);g.connect(dest||this.sfxGain);s.start(when);s.stop(when+dur+.02);}
  sfx(name){if(!this.ctx||this.muted||this.silent)return;const now=this.ctx.currentTime,minGap=['shoot','laser','hit'].includes(name)?.07:.025;if(this.lastSfx[name]&&now-this.lastSfx[name]<minGap)return;this.lastSfx[name]=now;const t=now+.005;switch(name){
    case'ui':this.tone(620,t,.06,'sine',.05,null,820);break;
    case'deploy':this.tone(180,t,.18,'triangle',.1,null,420);this.noiseHit(t,.12,.08,900);break;
    case'upgrade':this.tone(420,t,.12,'sine',.08,null,700);this.tone(700,t+.08,.18,'sine',.07,null,1100);break;
    case'shoot':this.tone(880,t,.07,'square',.025,null,320);break;
    case'laser':this.tone(1200,t,.1,'sawtooth',.025,null,260);break;
    case'hit':this.noiseHit(t,.08,.07,260);break;
    case'explode':this.noiseHit(t,.35,.18,120);this.tone(90,t,.3,'sine',.12,null,35);break;
    case'heal':this.tone(520,t,.22,'sine',.05,null,920);break;
    case'shield':this.tone(240,t,.3,'triangle',.07,null,720);break;
    case'alert':this.tone(740,t,.13,'square',.045,null,540);this.tone(540,t+.16,.18,'square',.04,null,400);break;
    case'route':this.tone(300,t,.16,'sine',.06,null,620);this.tone(620,t+.1,.2,'sine',.05,null,940);break;
    case'deny':this.tone(160,t,.16,'sawtooth',.06,null,110);break;
    case'boss':this.tone(70,t,.8,'sawtooth',.1,null,42);this.noiseHit(t,.7,.13,90);break;
    case'trap':this.tone(760,t,.16,'sine',.06,null,180);this.tone(180,t+.12,.28,'triangle',.06,null,520);break;
    case'sandbox':this.noiseHit(t,.16,.06,1800);this.tone(340,t,.18,'sine',.05,null,720);break;
    case'isolate':this.noiseHit(t,.12,.09,480);this.tone(130,t,.2,'square',.05,null,65);break;
    case'downgrade':this.tone(880,t,.12,'sawtooth',.04,null,220);this.tone(220,t+.1,.22,'square',.035,null,110);break;
    case'backup':[440,660,880].forEach((f,i)=>this.tone(f,t+i*.07,.22,'sine',.05));break;
    case'worm':this.tone(190,t,.08,'sawtooth',.025,null,120);break;
    case'flood':this.noiseHit(t,.18,.08,180);this.tone(85,t,.2,'triangle',.06,null,45);break;
    case'ransom':this.tone(430,t,.12,'square',.035,null,300);this.tone(300,t+.1,.16,'square',.03,null,180);break;
    case'shell':this.tone(270,t,.16,'triangle',.04,null,540);break;
    case'win':[[523,0],[659,.13],[784,.26],[1046,.42]].forEach(([f,d])=>this.tone(f,t+d,.4,'sine',.07));break;
    case'lose':[[330,0],[277,.18],[220,.38],[146,.62]].forEach(([f,d])=>this.tone(f,t+d,.45,'triangle',.07));break;
  }}
  setVolume(v){this.volume=v;if(this.master&&this.ctx)this.master.gain.setTargetAtTime(this.muted?0:v,this.ctx.currentTime,.04);}
  setUIVolume(v){this.uiVolume=v;if(this.sfxGain&&this.ctx)this.sfxGain.gain.setTargetAtTime(.55*v,this.ctx.currentTime,.04);}
  setMuted(m){this.muted=m;if(this.master&&this.ctx)this.master.gain.setTargetAtTime(m?0:this.volume,this.ctx.currentTime,.04);}
}
global.audio=new AudioEngine();
})(window);
