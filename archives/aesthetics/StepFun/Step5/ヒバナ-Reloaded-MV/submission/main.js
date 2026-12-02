/* Playback shell, precise seeking and deterministic frame-export interface */
(function(){
  const canvas=document.getElementById('film'),ctx=canvas.getContext('2d',{alpha:false,desynchronized:true});
  const audio=document.getElementById('audio'),seek=document.getElementById('seek'),playBtn=document.getElementById('play'),timeEl=document.getElementById('time'),chapterEl=document.getElementById('chapter');
  const boot=document.getElementById('boot'),bootBar=document.getElementById('bootBar'),bootStatus=document.getElementById('bootStatus'),start=document.getElementById('start');
  const controls=document.getElementById('controls');
  let playing=false,exportMode=false,exportFPS=60,exportTime=0,uiTimer=0,loaded=0,assetsReady=null;
  const ids=Object.keys(MV.bbox),total=ids.length;
  audio.volume=1;

  function pad(n,l=2){return String(n).padStart(l,'0')}
  function fmt(t){t=Math.max(0,t);return pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))+'.'+pad(Math.floor((t%1)*100))}
  function chapter(id){return ({A:'A / IGNITION',B:'B / POLITE SILENCE',C:'C / FRACTURE',D:'D / INNER THEATRE',E:'E / WHITE-OUT'})[id[0]]+'  ·  '+id}
  function updateUI(t){
    seek.value=t;seek.style.setProperty('--p',(t/MV.DURATION*100)+'%');
    timeEl.textContent=fmt(t)+' / 01:35.06';
    const s=MV.findScene(t);chapterEl.textContent=chapter(s.id);
  }
  function renderAt(t){
    t=MV.clamp(t,0,MV.DURATION-.0001);
    const s=MV.render(ctx,t);updateUI(t);return s;
  }
  function showUI(){document.body.classList.add('ui-visible');clearTimeout(uiTimer);uiTimer=setTimeout(()=>{if(!controls.matches(':hover'))document.body.classList.remove('ui-visible')},2300)}
  function setPlaying(v){
    playing=v;
    playBtn.innerHTML=v?'<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>':'<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>';
    if(v){start.classList.remove('visible');audio.play().catch(()=>{playing=false;start.classList.add('visible');setPlaying(false)})}
    else audio.pause();
  }
  function toggle(){if(exportMode)return;if(audio.currentTime>=MV.DURATION-.02)audio.currentTime=0;setPlaying(!playing)}
  function jump(t){if(exportMode)return;audio.currentTime=MV.clamp(t,0,MV.DURATION-.001);renderAt(audio.currentTime);showUI()}

  playBtn.addEventListener('click',toggle);
  start.addEventListener('click',()=>{audio.currentTime=0;renderAt(0);setPlaying(true);showUI()});
  seek.addEventListener('input',()=>{const t=Number(seek.value);audio.currentTime=t;renderAt(t);showUI()});
  seek.addEventListener('pointerdown',showUI);
  document.getElementById('full').addEventListener('click',()=>{if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.()});
  window.addEventListener('mousemove',showUI);
  window.addEventListener('keydown',e=>{
    if(e.code==='Space'){e.preventDefault();toggle()}
    else if(e.code==='ArrowRight'){e.preventDefault();jump(audio.currentTime+(e.shiftKey?5:1))}
    else if(e.code==='ArrowLeft'){e.preventDefault();jump(audio.currentTime-(e.shiftKey?5:1))}
    else if(e.code==='Home'){e.preventDefault();jump(0)}
    else if(e.code==='End'){e.preventDefault();jump(MV.DURATION-.01)}
  });
  audio.addEventListener('ended',()=>{playing=false;setPlaying(false);renderAt(MV.DURATION-.001);start.classList.add('visible')});

  function loop(){
    if(playing&&!exportMode){try{renderAt(audio.currentTime)}catch(err){console.error('Render error',err);setPlaying(false)}}
    requestAnimationFrame(loop);
  }

  function loadAssets(){
    return Promise.all(ids.map(id=>new Promise(resolve=>{
      const im=new Image();im.decoding='async';
      im.onload=()=>{MV.assets[id]=im;loaded++;bootBar.style.width=(loaded/total*100)+'%';bootStatus.textContent='LOADING OPTICAL ASSETS / '+pad(loaded)+' — '+id;resolve()};
      im.onerror=()=>{loaded++;bootBar.style.width=(loaded/total*100)+'%';bootStatus.textContent='ASSET ERROR / '+id;console.warn('Asset failed:',id);resolve()};
      im.src=(id[0]==='P'?'素材/道具/':'素材/人物/')+id+'.png';
    })));
  }

  function dataURLBytes(url){
    const b64=url.slice(url.indexOf(',')+1),bin=atob(b64),len=bin.length,bytes=new Uint8Array(len);
    for(let i=0;i<len;i++)bytes[i]=bin.charCodeAt(i);return bytes
  }
  function wavFromBuffer(buffer){
    const sr=buffer.sampleRate,channels=2,frames=Math.floor(buffer.duration*sr),bytes=frames*channels*2;
    const ab=new ArrayBuffer(44+bytes),v=new DataView(ab);
    const str=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
    str(0,'RIFF');v.setUint32(4,36+bytes,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,sr,true);v.setUint32(28,sr*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,bytes,true);
    const left=buffer.getChannelData(0),right=buffer.numberOfChannels>1?buffer.getChannelData(1):left;let o=44;
    for(let i=0;i<frames;i++){let a=MV.clamp(left[i]||0,-1,1),b=MV.clamp(right[i]||0,-1,1);v.setInt16(o,a<0?a*32768:a*32767,true);v.setInt16(o+2,b<0?b*32768:b*32767,true);o+=4}
    return new Blob([ab],{type:'audio/wav'})
  }
  function silentWav(){
    const sr=44100,frames=Math.floor(MV.DURATION*sr),ab=new ArrayBuffer(44+frames*4),v=new DataView(ab);
    const str=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
    str(0,'RIFF');v.setUint32(4,36+frames*4,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,sr,true);v.setUint32(28,sr*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,frames*4,true);return new Blob([ab],{type:'audio/wav'})
  }
  let wavPromise=null;
  function exportWav(){
    if(wavPromise)return wavPromise;
    wavPromise=(async()=>{
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC||!window.HIBANA_SONG)return silentWav();
      const ac=new AC();
      try{const bytes=dataURLBytes(window.HIBANA_SONG);const buffer=await ac.decodeAudioData(bytes.buffer);return wavFromBuffer(buffer)}
      catch(err){console.warn('WAV decode failed; returning silent bed',err);return silentWav()}
      finally{ac.close?.()}
    })();
    return wavPromise
  }

  window.videoExport={
    runs:['film'],
    async begin(run,opts={}){
      if(run!=='film')throw new Error('Unknown export run: '+run);
      if(assetsReady)await assetsReady;
      audio.pause();playing=false;exportMode=true;exportFPS=opts.fps||60;exportTime=0;
      document.body.classList.add('exporting');renderAt(0);
      return {frames:Math.ceil(MV.DURATION*exportFPS)};
    },
    async frame(i){
      if(!exportMode)throw new Error('begin() must be called before frame()');
      exportTime=MV.clamp(i/exportFPS,0,MV.DURATION-.0001);renderAt(exportTime);
      await new Promise(resolve=>requestAnimationFrame(resolve));
    },
    audio(){return exportWav()},
    end(){
      exportMode=false;document.body.classList.remove('exporting');audio.currentTime=exportTime;renderAt(exportTime);showUI();
    }
  };

  // Small deterministic hooks used only for local visual QA.
  window.__MV_DEBUG__={
    seek(t){audio.pause();playing=false;audio.currentTime=MV.clamp(t,0,MV.DURATION-.001);renderAt(audio.currentTime)},
    render(t){renderAt(t)},
    play(){setPlaying(true)},
    pause(){setPlaying(false)},
    mute(v=true){audio.muted=v},
    get time(){return audio.currentTime},
    get playing(){return playing},
    get ready(){return MV.ready},
    assets:Object.keys(MV.bbox).length,
    scenes:()=>MV.scenes.map(s=>({id:s.id,start:s.start,end:s.end}))
  };

  async function init(){
    requestAnimationFrame(loop);
    assetsReady=loadAssets();
    await assetsReady;
    MV.ready=true;renderAt(0);boot.classList.add('done');start.classList.add('visible');
    // A user gesture is required by Chrome for audible local playback.
    setTimeout(()=>{if(!playing)start.classList.add('visible')},650);
  }
  init().catch(err=>{console.error(err);bootStatus.textContent='INITIALIZATION FAILED / '+err.message});
})();
