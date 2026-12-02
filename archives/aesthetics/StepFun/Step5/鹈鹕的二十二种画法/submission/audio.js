(() => {
  'use strict';
  const DURATION=149, SR=44100, BEAT=.5, BAR=2, WORLD=6, INTRO=5, OUTRO=137, TAU=Math.PI*2;
  const midi=n=>440*Math.pow(2,(n-69)/12);
  const roots=[50,38,53,48,43,48,45,41,50,45,36,43,38,38,48,41,48,40,48,33,41,38];
  const motif=[0,3,7,10,7,5,3,2];
  const BUS={music:.82,drums:.72,fx:.5};
  let scoreBuffer=null,buildPromise=null,ctx=null,liveSource=null,liveGain=null,masterLive=null,anchorTime=0,anchorOffset=0;
  let toneEvents=[],noiseEvents=[];

  function seeded(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
  function hash(n){const x=Math.sin(n*127.1)*43758.5453;return x-Math.floor(x);}
  function tone(dest,when,dur,freq,opts={}){
    if(when>=DURATION||when<0)return;
    if(![when,dur,freq,opts.vol,opts.attack,opts.release,opts.filter,opts.slideTo,opts.pan].every(v=>v===undefined||Number.isFinite(v)))throw new Error('Non-finite tone '+JSON.stringify({when,dur,freq,opts}));
    toneEvents.push({bus:dest,when,dur,freq,type:opts.type||'sine',vol:opts.vol??.1,attack:opts.attack??.008,release:opts.release??.12,pan:opts.pan||0,detune:opts.detune||0,slideTo:opts.slideTo,vibrato:opts.vibrato,vibDepth:opts.vibDepth||4,filter:opts.filter,filterType:opts.filterType||'lowpass',q:opts.q||.7,wet:opts.wet});
  }
  function noiseHit(dest,buffer,when,dur,vol,opts={}){
    if(when>=DURATION)return;
    if(![when,dur,vol,opts.filter,opts.rate,opts.pan].every(v=>v===undefined||Number.isFinite(v)))throw new Error('Non-finite noise');
    noiseEvents.push({bus:dest,when,dur,vol,filter:opts.filter,filterType:opts.filterType||'bandpass',q:opts.q||.8,rate:opts.rate||1,pan:opts.pan||0,attack:opts.attack??.002,release:opts.release??.03,seed:Math.floor(hash(when*1000+dur*100+vol*10000)*1e9)});
  }
  function kick(dest,when,vol=.18){tone(dest,when,.16,110,{type:'sine',vol,slideTo:42,release:.07,attack:.002});}
  function snare(dest,buf,when,vol=.07){noiseHit(dest,buf,when,.12,vol,{filter:1800,q:.6,release:.04});tone(dest,when,.06,190,{type:'triangle',vol:.025,slideTo:120});}
  function hat(dest,buf,when,vol=.025,pan=0){noiseHit(dest,buf,when,.035,vol,{filter:7200,q:.7,release:.015,pan});}
  function bell(dest,when,freq=1760,vol=.08,pan=0){tone(dest,when,.34,freq,{type:'sine',vol,release:.3,pan,wet:true});tone(dest,when,.22,freq*2.41,{type:'sine',vol:vol*.36,release:.2,pan,wet:true});}

  function voice(ac,dest,rev,kind,when,dur,note,vol=.08,pan=0){
    const fq=midi(note);
    switch(kind){
      case 'piano':tone(dest,when,dur*.9,fq,{type:'triangle',vol,release:.18,filter:3200,wet:true,pan});tone(dest,when,dur*.45,fq*2,{type:'sine',vol:vol*.28,release:.12,pan});break;
      case 'celesta':tone(dest,when,dur,fq,{type:'sine',vol,release:.28,wet:true,pan});tone(dest,when,dur*.6,fq*3.01,{type:'sine',vol:vol*.24,release:.16,pan});break;
      case 'strings':tone(dest,when,dur*1.1,fq,{type:'sawtooth',vol:vol*.42,attack:.13,release:.25,filter:1700,detune:-6,wet:true,pan});tone(dest,when,dur*1.1,fq,{type:'sawtooth',vol:vol*.42,attack:.13,release:.25,filter:1700,detune:6,pan});break;
      case 'brass':tone(dest,when,dur*.8,fq,{type:'sawtooth',vol,attack:.025,release:.1,filter:1900,q:.8,wet:true,pan});break;
      case 'flute':tone(dest,when,dur*.95,fq,{type:'sine',vol,attack:.05,release:.12,vibrato:5,vibDepth:4,wet:true,pan});break;
      case 'bass':tone(dest,when,dur*.82,fq,{type:'sawtooth',vol,attack:.01,release:.08,filter:480,q:1,wet:true,pan});break;
      case 'pluck':tone(dest,when,dur*.7,fq,{type:'triangle',vol,attack:.003,release:.14,filter:4200,wet:true,pan});break;
      case 'bell':bell(dest,when,fq,vol,pan);break;
      case 'square':tone(dest,when,dur*.72,fq,{type:'square',vol:vol*.7,attack:.003,release:.05,filter:5200,pan});tone(dest,when,dur*.36,fq*2,{type:'square',vol:vol*.16,release:.03,pan});break;
      case 'pulse':tone(dest,when,dur*.62,fq,{type:'square',vol:vol*.62,attack:.002,release:.03,filter:6000,pan});break;
      case 'organ':tone(dest,when,dur*.9,fq,{type:'square',vol:vol*.35,attack:.02,release:.1,filter:1800,wet:true,pan});tone(dest,when,dur*.9,fq*2,{type:'sine',vol:vol*.3,release:.1,pan});break;
      case 'guitar':tone(dest,when,dur*.7,fq,{type:'sawtooth',vol:vol*.65,attack:.004,release:.13,filter:2600,q:1.2,wet:true,pan});break;
      case 'accordion':tone(dest,when,dur*.85,fq,{type:'sawtooth',vol:vol*.45,attack:.035,release:.1,filter:2200,detune:-4,wet:true,pan});tone(dest,when,dur*.85,fq,{type:'sawtooth',vol:vol*.45,attack:.035,release:.1,filter:2200,detune:4,pan});break;
      case 'synth':tone(dest,when,dur*.85,fq,{type:'sawtooth',vol:vol*.6,attack:.02,release:.15,filter:1600,q:2,wet:true,pan});tone(dest,when,dur*.85,fq*.5,{type:'square',vol:vol*.2,release:.12,pan});break;
      case 'tape':tone(dest,when,dur*1.1,fq*.84,{type:'triangle',vol,attack:.05,release:.32,filter:1500,wet:true,pan});tone(dest,when,dur*1.05,fq*1.68,{type:'sine',vol:vol*.28,release:.3,pan});break;
      case 'shamisen':tone(dest,when,dur*.55,fq,{type:'triangle',vol,attack:.002,release:.09,filter:4800,wet:true,pan});noiseHit(dest,null,when,.025,vol*.25,{filter:3200,pan});break;
      case 'wood':tone(dest,when,dur*.45,fq,{type:'sine',vol,attack:.002,release:.07,wet:true,pan});tone(dest,when,dur*.22,fq*3.9,{type:'sine',vol:vol*.2,release:.04,pan});break;
      default:tone(dest,when,dur,fq,{type:'sine',vol,wet:true,pan});
    }
  }

  function compose(){
    toneEvents=[];noiseEvents=[];
    for(let b=8;b<296;b++)noiseHit('drums',null,b*BEAT,.025,.012,{filter:4200,q:1.4,pan:b%2?.22:-.22});
    for(let k=0;k<10;k++)voice(null,'music',null,k<5?'celesta':'piano',.25+k*.25,.34,74+motif[k%8],.105,k%2?.15:-.15);
    bell('music',4.0,1568,.08,0);
    const leadKinds=['brass','strings','flute','piano','piano','celesta','square','piano','piano','accordion','synth','wood','flute','shamisen','bell','piano','guitar','synth','pulse','synth','tape','pulse'];
    const bassKinds=['bass','bass','bass','bass','bass','pluck','bass','bass','bass','bass','bass','wood','pluck','bass','pluck','bass','bass','bass','square','bass','bass','square'];
    for(let wi=0;wi<22;wi++){
      const start=INTRO+wi*WORLD,root=roots[wi],lead=leadKinds[wi],bassKind=bassKinds[wi];
      for(let bar=0;bar<3;bar++){
        const bs=start+bar*BAR,chord=[0,3,7];
        if([1,2,8,15].includes(wi))chord.forEach((n,j)=>voice(null,'music',null,'strings',bs,1.85,root+24+n,.034,(j-1)*.28));
        else if([3,4,6,20].includes(wi))chord.forEach((n,j)=>voice(null,'music',null,wi===20?'tape':'organ',bs,1.5,root+24+n,.025,(j-1)*.24));
        else if(wi===12||wi===13){voice(null,'music',null,'pluck',bs,1.7,root+12,.04,-.15);voice(null,'music',null,'pluck',bs+.06,1.6,root+19,.028,.18);}
        else {voice(null,'music',null,wi===18?'pulse':(wi===10?'organ':'piano'),bs,1.2,root+12,.035,-.15);voice(null,'music',null,'piano',bs+.04,1.1,root+19,.026,.15);}
        for(let beat=0;beat<4;beat++)voice(null,'music',null,bassKind,bs+beat*BEAT,.36,root-12+(beat===2?7:0),wi===10?.07:.052,0);
        for(let k=0;k<8;k++){
          const when=bs+k*.25,note=root+24+motif[k]+(bar===2&&k>5?12:0),vol=.066+(k===0?.018:0);
          if(wi===21){for(let j=0;j<3;j++)voice(null,'music',null,'pulse',when+j*.045,.055,note+(j%2?12:0),vol*.65,(j-1)*.45);noiseHit('fx',null,when,.035,.028,{filter:2600,q:2,pan:Math.sin(k)*.6});}
          else if(wi===20)voice(null,'music',null,'tape',when,.48,note,vol*.85,Math.sin(k*.7)*.2);
          else voice(null,'music',null,lead,when,wi===1?.52:.31,note,vol,Math.sin(k*.8)*.18);
        }
        if([0,3,6,7,8,16,17,18,19,21].includes(wi)){
          for(let beat=0;beat<4;beat++){const when=bs+beat*BEAT;if(beat%2===0||wi===17)kick('drums',when,wi===6?.16:.12);if(beat%2===1)snare('drums',null,when,wi===7?.045:.06);hat('drums',null,when,.018,beat%2?.2:-.2);hat('drums',null,when+.25,.012,beat%2?-.2:.2);}
          if(wi===0)for(let k=0;k<4;k++)snare('drums',null,bs+.75+k*.25,.025);
          if(wi===17){snare('drums',null,bs+1.75,.05);noiseHit('fx',null,bs+1.5,.18,.05,{filter:900,q:.7,rate:.6});}
          if(wi===21)noiseHit('fx',null,bs+1.0,.12,.05,{filter:1200,q:1.5,rate:2});
        } else if(wi===10){
          for(let k=0;k<8;k++){noiseHit('drums',null,bs+k*.25,k%2?.08:.035,k%2?.055:.025,{filter:k%2?620:3400,q:k%2?2:1,pan:k%2?.3:-.3});if(k%4===0)kick('drums',bs+k*.25,.14);}
        } else if(wi===11){for(let k=0;k<12;k++)noiseHit('fx',null,bs+k/6,.018,.02,{filter:2600+hash(k)*1800,q:2,pan:k%2?.35:-.35});}
        else if(wi===12||wi===13){kick('drums',bs,.07);kick('drums',bs+1,.045);noiseHit('drums',null,bs+1.5,.06,.03,{filter:420,q:1.5});}
        else if(wi===14){for(let k=0;k<4;k++)bell('drums',bs+k*.5,midi(84+[0,4,7,11][k]),.018,Math.sin(k)*.5);}
        else if(wi===1){for(let k=0;k<8;k++)noiseHit('drums',null,bs+k*.25,.04,.018,{filter:1100,q:.8,pan:k%2?.4:-.4});}
        else {for(let k=0;k<4;k++)hat('drums',null,bs+k*.5,.008,k%2?.2:-.2);}
        bell('music',bs,wi===7?1320:1760,.045,0);
        if(bar===1){kick('drums',bs,.16);tone('fx',bs,.35,wi===10?90:160,{type:'sine',vol:.08,slideTo:55});}
        if(bar===2){kick('drums',bs,.12);bell('music',bs+.05,2093,.055,0);}
      }
      if(wi===1){bell('fx',start+2.7,2637,.09,.2);bell('fx',start+3.05,3136,.06,-.2);}
      if(wi===7){for(let k=0;k<6;k++)tone('fx',start+3.0+k*.08,.18,280+80*k,{type:'sine',vol:.045,slideTo:520+k*90,release:.15,pan:k%2?.3:-.3});}
      if(wi===8){voice(null,'music',null,'strings',start+2.2,2.2,root+36,.045,0);noiseHit('fx',null,start+2.3,1.2,.045,{filter:500,q:.5,rate:.55});}
      if(wi===10){noiseHit('fx',null,start+2.6,.5,.07,{filter:1800,q:3,rate:.8});bell('fx',start+3.55,1320,.06,.1);}
      if(wi===18)[76,79,84,88].forEach((n,k)=>voice(null,'fx',null,'pulse',start+3.75+k*.09,.13,n,.05,(k-1.5)*.2));
      if(wi===20){const base=midi(root+24);tone('music',start,.65,base*1.22,{type:'triangle',vol:.05,attack:.02,release:.25,filter:1500,slideTo:base*.84,pan:-.1});tone('music',start+5.45,.5,base*.84,{type:'triangle',vol:.045,attack:.01,release:.18,filter:1800,slideTo:base,pan:.1});for(let k=0;k<4;k++)noiseHit('fx',null,start+3.15+k*.22,.07,.04,{filter:1400,q:1,rate:k%2?.5:1.4});}
      if(wi===21)noiseHit('fx',null,start+2.25,.45,.07,{filter:800,q:4,rate:.35});
    }
    const finalKinds=['brass','strings','flute','piano','celesta','square','accordion','synth','wood','shamisen','bell','guitar','tape','pulse','organ','pluck'];
    for(let bar=0;bar<6;bar++){
      const bs=OUTRO+bar*BAR,lastBar=bar===5;
      [0,3,7].forEach((n,j)=>voice(null,'music',null,'strings',bs,lastBar?.9:1.85,50+24+n,.034,(j-1)*.35));
      const melodyNotes=lastBar?4:8;
      for(let k=0;k<melodyNotes;k++){const when=bs+k*.25,note=62+motif[k];voice(null,'music',null,'piano',when,lastBar?.22:.35,note,.058,Math.sin(k)*.2);if(bar<5)voice(null,'music',null,'flute',when,.38,note+12,.03,Math.cos(k)*.25);if(bar<4)voice(null,'music',null,'guitar',when,.28,note-12,.025,Math.sin(k)*.35);}
      const ensembleNotes=lastBar?2:8;
      for(let k=0;k<ensembleNotes;k++)voice(null,'music',null,finalKinds[(bar*5+k)%finalKinds.length],bs+k*.25,.24,[62,65,69,72,74,77,81,84][k],.012,(k/7)*1.2-.6);
      for(let beat=0;beat<4;beat++){if(bar<5)kick('drums',bs+beat*BEAT,.09);if(bar<5||beat<2)hat('drums',null,bs+beat*BEAT,.01,beat%2?.2:-.2);}
    }
    for(let i=0;i<22;i++){
      const f=midi(74+[0,3,7,10,12][i%5])*(i%3===0?2:1),p=(i/21)*1.3-.65;
      tone('music',148.5,.16,f,{type:'sine',vol:.028,release:.32,pan:p,wet:true});
      tone('music',148.5,.1,f*2.41,{type:'sine',vol:.028*.36,release:.24,pan:p,wet:true});
    }
  }

  function wave(type,phase){
    if(type==='sine')return Math.sin(phase*TAU);
    if(type==='triangle')return 2/Math.PI*Math.asin(Math.sin(phase*TAU));
    if(type==='square')return Math.sin(phase*TAU)>=0?1:-1;
    return 2*(phase-Math.floor(phase+.5));
  }
  function renderTone(ev,L,R){
    const start=Math.floor(ev.when*SR),total=Math.ceil((ev.dur+ev.release)*SR),end=Math.min(L.length,start+total);if(end<=start)return;
    const bus=BUS[ev.bus]??1,pl=Math.cos((ev.pan+1)*Math.PI/4),pr=Math.sin((ev.pan+1)*Math.PI/4),vol=ev.vol*bus;
    let phase=0,filterState=0;const baseF=ev.freq*Math.pow(2,ev.detune/1200),alpha=ev.filter?1-Math.exp(-TAU*ev.filter/SR):1;
    for(let i=start;i<end;i++){
      const tt=(i-start)/SR;let freq=baseF;
      if(ev.slideTo)freq*=Math.pow(ev.slideTo/baseF,clamp(tt/.5));
      if(ev.vibrato)freq*=Math.pow(2,Math.sin(tt*TAU*ev.vibrato)*ev.vibDepth/1200);
      phase+=freq/SR;if(phase>1e6)phase-=Math.floor(phase);
      let x=wave(ev.type,phase);if(ev.filter)filterState+=alpha*(x-filterState),x=filterState;
      let en;
      if(tt<ev.attack)en=tt/ev.attack;else if(tt<ev.dur)en=.78+.22*Math.exp(-(tt-ev.attack)*8);else en=.78*Math.pow(Math.max(0,1-(tt-ev.dur)/ev.release),1.7);
      const v=x*en*vol;L[i]+=v*pl;R[i]+=v*pr;
    }
  }
  function clamp(v,a=0,b=1){return Math.max(a,Math.min(b,v));}
  function renderNoise(ev,L,R){
    const start=Math.floor(ev.when*SR),end=Math.min(L.length,start+Math.ceil((ev.dur+ev.release)*SR));if(end<=start)return;
    const rnd=seeded(ev.seed),bus=BUS[ev.bus]??1,pl=Math.cos((ev.pan+1)*Math.PI/4),pr=Math.sin((ev.pan+1)*Math.PI/4);let lp=0,hp=0;
    const alpha=ev.filter?1-Math.exp(-TAU*ev.filter/SR):1;
    for(let i=start;i<end;i++){
      const n=rnd()*2-1;lp+=alpha*(n-lp);let x=ev.filterType==='lowpass'?lp:(ev.filterType==='highpass'?n-lp:n-lp*.7);
      const tt=(i-start)/SR;let en=tt<ev.attack?tt/ev.attack:tt<ev.dur?1:Math.max(0,1-(tt-ev.dur)/ev.release);
      const v=x*en*ev.vol*bus;L[i]+=v*pl;R[i]+=v*pr;
    }
  }
  function synthesize(){
    compose();const n=Math.ceil(DURATION*SR),L=new Float32Array(n),R=new Float32Array(n);
    for(const ev of toneEvents)renderTone(ev,L,R);for(const ev of noiseEvents)renderNoise(ev,L,R);
    // original surface beds: vinyl dust, cyber rain, tape wobble
    const rnd=seeded(713);let lp=0,rainLp=0;
    for(let i=0;i<n;i++){
      const t=i/SR,nz=rnd()*2-1;lp+=.16*(nz-lp);const bed=t<148.35?1:clamp((148.5-t)/.15);L[i]+=lp*.004*bed;R[i]+=lp*.0035*bed;
      if(t>=INTRO+19*WORLD&&t<INTRO+20*WORLD){rainLp+=.42*(nz-rainLp);const v=(nz-rainLp)*.012;L[i]+=v;R[i]+=v*.9;}
      if(t>=INTRO+20*WORLD&&t<INTRO+21*WORLD){const wow=1+.18*Math.sin(t*TAU*.7);L[i]*=wow;R[i]*=2-wow;}
    }
    // compact stereo room: four synthetic early reflections, no impulse samples
    const dryL=L.slice(),dryR=R.slice(),delays=[[.113,.11],[.227,.085],[.389,.06],[.613,.04]];
    for(const [d,g] of delays){const o=Math.floor(d*SR);for(let i=o;i<n;i++){L[i]+=dryR[i-o]*g;R[i]+=dryL[i-o]*g;}}
    for(let i=0;i<n;i++){L[i]=Math.tanh(L[i]*2.15)*.9;R[i]=Math.tanh(R[i]*2.15)*.9;}
    const buffer=new AudioBuffer({length:n,numberOfChannels:2,sampleRate:SR});buffer.copyToChannel(L,0);buffer.copyToChannel(R,1);return buffer;
  }
  async function ensure(){if(scoreBuffer)return scoreBuffer;if(!buildPromise)buildPromise=Promise.resolve().then(synthesize).then(b=>{scoreBuffer=b;return b;}).catch(e=>{buildPromise=null;throw e;});return buildPromise;}
  async function initLive(){if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;ctx=new AC();masterLive=ctx.createGain();masterLive.gain.value=.85;masterLive.connect(ctx.destination);}if(ctx.state==='suspended')await ctx.resume();}
  async function playFrom(offset){await ensure();await initLive();stop();const src=ctx.createBufferSource(),g=ctx.createGain();src.buffer=scoreBuffer;src.connect(g);g.connect(masterLive);g.gain.setValueAtTime(.0001,ctx.currentTime);g.gain.linearRampToValueAtTime(1,ctx.currentTime+.025);src.start(0,Math.max(0,Math.min(DURATION-.001,offset)));liveSource=src;liveGain=g;anchorTime=ctx.currentTime;anchorOffset=offset;}
  function stop(){if(liveSource){try{liveSource.stop();}catch(e){}liveSource.disconnect();liveSource=null;}if(liveGain){liveGain.disconnect();liveGain=null;}}
  function position(){if(!ctx||!liveSource)return anchorOffset;return Math.min(DURATION,anchorOffset+(ctx.currentTime-anchorTime));}
  async function ringBell(){
    await initLive();const when=ctx.currentTime+.005;
    [0,7,12].forEach((n,i)=>{const o=ctx.createOscillator(),g=ctx.createGain(),p=ctx.createStereoPanner();o.type='sine';o.frequency.value=midi(86+n);g.gain.setValueAtTime(.0001,when);g.gain.exponentialRampToValueAtTime(.07-i*.012,when+.008);g.gain.exponentialRampToValueAtTime(.0001,when+.62);p.pan.value=(i-1)*.25;o.connect(g);g.connect(p);p.connect(masterLive);o.start(when);o.stop(when+.65);});
  }
  function wavBlob(buffer){
    const channels=buffer.numberOfChannels,len=buffer.length,bytes=44+len*channels*2,ab=new ArrayBuffer(bytes),v=new DataView(ab),str=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
    str(0,'RIFF');v.setUint32(4,bytes-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,buffer.sampleRate,true);v.setUint32(28,buffer.sampleRate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,len*channels*2,true);
    const data=[];for(let c=0;c<channels;c++)data.push(buffer.getChannelData(c));let o=44;for(let i=0;i<len;i++)for(let c=0;c<channels;c++){let x=Math.max(-1,Math.min(1,data[c][i]));v.setInt16(o,x<0?x*32768:x*32767,true);o+=2;}return new Blob([ab],{type:'audio/wav'});
  }
  window.AudioEngine={ensure,playFrom,stop,position,ringBell,wavBlob,get buffer(){return scoreBuffer;},get context(){return ctx;},get eventCount(){return toneEvents.length+noiseEvents.length;}};
})();
