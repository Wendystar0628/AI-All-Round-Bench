// The browser keeps the music file playable from a local folder as well as over HTTP.
export function harborMusic(media, tourTime){
 let suspended=false;
 media.volume=.72;
 try{media.muted=localStorage.getItem('shiomachi.music.muted')==='yes';}catch{}

 function seekToPicture(force=false){
  const t=tourTime();
  if(t===null)return;
  const duration=Number.isFinite(media.duration)?media.duration:60;
  const target=Math.max(0,t)%duration;
  if(force||Math.abs(media.currentTime-target)>.14)media.currentTime=target;
 }
 function play(){
  if(suspended||document.hidden||!media.paused)return;
  seekToPicture();
  media.play().catch(error=>{
   // A trusted click or key press retries playback on browsers that require activation.
   if(error.name!=='NotAllowedError'&&error.name!=='AbortError')
    console.warn('Harbour music playback:',error.message);
  });
 }
 media.addEventListener('playing',()=>seekToPicture());
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)media.pause();
  else play();
 });
 return {
  play,
  startTour(){seekToPicture(true);play();},
  toggleMute(){
   media.muted=!media.muted;
   try{localStorage.setItem('shiomachi.music.muted',media.muted?'yes':'no');}catch{}
   play();
  },
  suspend(){suspended=true;media.pause();},
  resume(){suspended=false;play();}
 };
}

