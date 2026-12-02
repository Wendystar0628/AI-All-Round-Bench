(() => {
  'use strict';
  const C=window.FilmCore, D=C.DURATION;
  const film=document.getElementById('film'),app=document.getElementById('app'),controls=document.getElementById('controls');
  const playBtn=document.getElementById('play-btn'),stagePlay=document.getElementById('stage-play'),seek=document.getElementById('seek');
  const currentLabel=document.getElementById('current-time'),worldName=document.getElementById('world-name'),totalLabel=document.getElementById('total-time');
  const loading=document.getElementById('loading-note'),infoPanel=document.getElementById('info-panel'),infoBtn=document.getElementById('info-btn'),closeInfo=document.getElementById('close-info');
  const bellBtn=document.getElementById('bell-btn'),worldList=document.getElementById('world-list'),ticks=document.getElementById('chapter-ticks'),seekTip=document.getElementById('seek-tip');
  let time=0,playing=false,scrubbing=false,wasPlaying=false,exporting=false,lastFrame=performance.now(),fallbackAnchor=0,playToken=0,hideTimer=0,lastRendered=-1;

  const fmt=s=>{s=Math.max(0,Math.floor(s));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');};
  totalLabel.textContent=fmt(D);seek.max=D;

  function chapterAt(t){
    if(t<C.INTRO)return {name:'片头 · 一封信',index:-1};
    if(t>=C.OUTRO)return {name:'片尾 · 送达',index:22};
    const i=Math.floor((t-C.INTRO)/C.WORLD_LEN),w=C.WORLDS[i];
    return {name:`${String(i+1).padStart(2,'0')} · ${w.cn} / ${w.en}`,index:i};
  }
  function render(t){
    time=Math.max(0,Math.min(D,t));
    film.innerHTML=window.FilmScenes.renderScene(time);
    lastRendered=time;
    const p=time/D*100;seek.value=time;seek.style.setProperty('--progress',p+'%');currentLabel.textContent=fmt(time);
    worldName.textContent=chapterAt(time).name;
    document.body.classList.toggle('playing',playing);
    stagePlay.classList.toggle('visible',!playing&&!exporting&&time<D-.02);
    playBtn.setAttribute('aria-label',playing?'暂停':'播放');
  }
  function paint(){return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}
  async function play(){
    if(playing||exporting)return;const token=++playToken;
    loading.classList.remove('done');loading.lastChild.textContent=' 正在调音 · 程序合成配乐';
    try{
      await window.AudioEngine.ensure();
      if(token!==playToken)return;
      await window.AudioEngine.playFrom(time>=D-.02?0:time);
      if(token!==playToken)return;
      if(time>=D-.02)time=0;
      playing=true;fallbackAnchor=performance.now();lastFrame=fallbackAnchor;
      loading.classList.add('done');render(time);armHide();
    }catch(e){console.error('Audio start failed',e);playing=true;fallbackAnchor=performance.now();lastFrame=fallbackAnchor;loading.classList.add('done');render(time);}
  }
  function pause(){playToken++;playing=false;window.AudioEngine.stop();render(time);controls.classList.remove('hidden');}
  function toggle(){playing?pause():play();}
  function jump(t,resume=playing){
    playToken++;playing=false;window.AudioEngine.stop();time=Math.max(0,Math.min(D,t));render(time);
    if(resume)play();
  }
  function loop(now){
    const dt=Math.min(.08,(now-lastFrame)/1000);lastFrame=now;
    if(playing&&!scrubbing&&!exporting){
      let nt;
      if(window.AudioEngine.buffer&&window.AudioEngine.context){nt=window.AudioEngine.position();}
      else {nt=time+dt;}
      if(nt>=D){time=D;playing=false;window.AudioEngine.stop();render(time);}
      else if(Math.abs(nt-time)>.008){time=nt;render(time);}
    }
    requestAnimationFrame(loop);
  }

  function armHide(){
    clearTimeout(hideTimer);controls.classList.remove('hidden');
    if(!playing)return;
    hideTimer=setTimeout(()=>{if(playing&&!scrubbing&&!infoPanel.classList.contains('open'))controls.classList.add('hidden');},2600);
  }
  document.addEventListener('mousemove',armHide);
  document.addEventListener('touchstart',armHide,{passive:true});
  controls.addEventListener('mouseenter',()=>{clearTimeout(hideTimer);controls.classList.remove('hidden');});
  controls.addEventListener('mouseleave',armHide);
  playBtn.addEventListener('click',toggle);stagePlay.addEventListener('click',toggle);film.addEventListener('click',toggle);
  seek.addEventListener('pointerdown',()=>{scrubbing=true;wasPlaying=playing;if(playing){playing=false;window.AudioEngine.stop();}controls.classList.remove('hidden');});
  seek.addEventListener('input',()=>{time=Number(seek.value);render(time);const ch=chapterAt(time);seekTip.textContent=ch.name;seekTip.style.left=(time/D*100)+'%';seekTip.classList.add('show');});
  const finishScrub=()=>{if(!scrubbing)return;scrubbing=false;seekTip.classList.remove('show');if(wasPlaying)play();else render(time);wasPlaying=false;armHide();};
  seek.addEventListener('pointerup',finishScrub);seek.addEventListener('change',finishScrub);window.addEventListener('pointerup',finishScrub);
  seek.addEventListener('mousemove',e=>{const r=seek.getBoundingClientRect(),q=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),t=q*D;seekTip.textContent=chapterAt(t).name;seekTip.style.left=(q*100)+'%';seekTip.classList.add('show');});
  seek.addEventListener('mouseleave',()=>{if(!scrubbing)seekTip.classList.remove('show');});

  function openInfo(){infoPanel.classList.add('open');infoPanel.setAttribute('aria-hidden','false');controls.classList.remove('hidden');}
  function closeInfoFn(){infoPanel.classList.remove('open');infoPanel.setAttribute('aria-hidden','true');armHide();}
  infoBtn.addEventListener('click',openInfo);closeInfo.addEventListener('click',closeInfoFn);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){closeInfoFn();return;}
    if(e.target===seek)return;
    if(e.code==='Space'){e.preventDefault();toggle();}
    else if(e.key==='ArrowRight'){e.preventDefault();jump(time+5);}
    else if(e.key==='ArrowLeft'){e.preventDefault();jump(time-5);}
    else if(e.key.toLowerCase()==='b'){ring();}
    else if(/^[1-9]$/.test(e.key)){jump(C.INTRO+(Number(e.key)-1)*C.WORLD_LEN);}
  });
  async function ring(){bellBtn.classList.remove('ringing');void bellBtn.offsetWidth;bellBtn.classList.add('ringing');setTimeout(()=>bellBtn.classList.remove('ringing'),450);try{await window.AudioEngine.ringBell();}catch(e){console.warn(e);}}
  bellBtn.addEventListener('click',ring);

  C.WORLDS.forEach((w,i)=>{
    const tick=document.createElement('span');tick.className='chapter-tick';tick.style.left=((C.INTRO+i*C.WORLD_LEN)/D*100)+'%';ticks.appendChild(tick);
    const item=document.createElement('div');item.className='world-item';item.innerHTML=`<b>${String(i+1).padStart(2,'0')}</b><span>${w.cn}<em>${w.en}</em></span>`;item.addEventListener('click',()=>{closeInfoFn();jump(C.INTRO+i*C.WORLD_LEN);});worldList.appendChild(item);
  });

  document.getElementById('audio-download').addEventListener('click',async e=>{
    const b=e.currentTarget;b.disabled=true;b.textContent='合成中…';
    try{const buf=await window.AudioEngine.ensure(),blob=window.AudioEngine.wavBlob(buf),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='鹈鹕的二十二种画法_原创合成配乐.wav';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);b.textContent='已导出 WAV';}
    catch(err){console.error(err);b.textContent='导出失败，请重试';}
    setTimeout(()=>{b.disabled=false;b.textContent='下载合成音轨 WAV';},1800);
  });

  window.videoExport={
    runs:['film'],
    async begin(run,options={}){
      if(run!=='film')throw new Error('Unknown run: '+run);
      const fps=options.fps===3?3:60;playToken++;playing=false;window.AudioEngine.stop();exporting=true;document.body.classList.add('exporting');infoPanel.classList.remove('open');infoPanel.setAttribute('aria-hidden','true');controls.classList.add('hidden');time=0;render(0);await paint();
      return {frames:Math.round(D*fps),fps,duration:D};
    },
    async frame(i){
      if(!exporting)throw new Error('Call begin() before frame()');
      const fps=window.videoExport._fps||60;time=Math.max(0,Math.min(D,i/fps));
      render(time);await paint();
    },
    async audio(){const b=await window.AudioEngine.ensure();return window.AudioEngine.wavBlob(b);},
    end(){exporting=false;window.videoExport._fps=null;document.body.classList.remove('exporting');time=0;playing=false;render(0);controls.classList.remove('hidden');}
  };
  const originalBegin=window.videoExport.begin;
  window.videoExport.begin=async function(run,options={}){const r=await originalBegin(run,options);window.videoExport._fps=r.fps;return {frames:r.frames};};

  render(0);requestAnimationFrame(loop);
  window.AudioEngine.ensure().then(()=>{loading.classList.add('done');}).catch(e=>{console.error('Score render failed',e);loading.classList.add('done');});
})();
