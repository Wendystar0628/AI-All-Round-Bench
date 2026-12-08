import {reflectWetQuay} from './wetQuay.js';
import {harborMusic} from './music.js';
import {poseTour} from './tour.js';
import {T,V,clamp,smooth,rng,group,mesh,canvasMap} from './model.js';
import {OrbitControls} from './OrbitControls.js';
import {illustration} from './illustration.js';
import {batch} from './batch.js';
import {buildTerrain,tideTime} from './terrain.js';
import {buildOuterPort} from './outerport.js';
import {dressPier} from './pier.js';
import {buildBeacon} from './beacon.js';
import {buildSubmerged} from './submerged.js';
import {buildWater,buildRipples} from './water.js';
import {buildSunshower} from './sunshower.js';
import {buildGlitter} from './glitter.js';
import {buildWeather} from './weather.js';
import {buildVillage} from './village.js';
import {buildFleet,fleetWake,fleetTourTarget} from './fleet.js';
import {buildQuay} from './quay.js';

const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),alpha:true,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:true});
const gl=renderer.getContext();gl.disable(gl.DITHER);
renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;renderer.setClearColor(0x000000,0);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
const finishPainting=illustration(renderer);
const scene=new T.Scene();const airFog=new T.Color('#c7dcdf'),seaFog=new T.Color('#57a6b4');scene.fog=new T.FogExp2(airFog,.0035);
const camera=new T.OrthographicCamera(-21,21,12,-12,.08,165),film=new T.PerspectiveCamera(34,1,.035,170);
const center=V(0,2.52,0),userEye=V(18.15,21.65,38.92);camera.position.copy(userEye);camera.lookAt(center);
const controls=new OrbitControls(camera,renderer.domElement);
controls.target.copy(center);controls.enableDamping=true;controls.dampingFactor=.12;
controls.minPolarAngle=.11;controls.maxPolarAngle=Math.PI*.526;controls.minZoom=.70;controls.maxZoom=17;controls.zoomSpeed=.96;controls.rotateSpeed=.73;controls.panSpeed=.82;controls.zoomToCursor=true;
const sky=new T.HemisphereLight(0xd9eeff,0x80a6ac,1.44);scene.add(sky);
const sun=new T.DirectionalLight(0xffe0ad,2.70);sun.position.set(-17,27,15);
sun.castShadow=true;sun.shadow.mapSize.set(3072,3072);Object.assign(sun.shadow.camera,{left:-21,right:21,bottom:-21,top:21,near:1,far:77});sun.shadow.bias=-.00022;sun.shadow.normalBias=.018;sun.shadow.radius=2.6;scene.add(sun);
const bounce=new T.DirectionalLight(0xb8e0f2,.42);bounce.position.set(12,7,-14);scene.add(bounce);
const shadowFloor=group(scene);shadowFloor.name='Ground shadow';
let catchShadow=mesh(shadowFloor,new T.PlaneGeometry(185,185),new T.ShadowMaterial({opacity:.057,depthWrite:false}),0,-2.738,0);catchShadow.rotation.x=-Math.PI/2;catchShadow.castShadow=false;catchShadow.renderOrder=-3;
const contact=canvasMap(512,512,(g,w,h)=>{
 let img=g.createImageData(w,h);for(let j=0;j<h;j++)for(let i=0;i<w;i++){let x=Math.abs(i/w*50-25)-12.5,z=Math.abs(j/h*50-25)-12.3,d=Math.hypot(Math.max(0,x),Math.max(0,z)),k=(i+j*w)*4;img.data[k]=45;img.data[k+1]=84;img.data[k+2]=80;img.data[k+3]=68*Math.exp(-d*d/5.2)+17*Math.exp(-d*d/26);}
 g.putImageData(img,0,0);
});
const ao=mesh(shadowFloor,new T.PlaneGeometry(50,50),new T.MeshBasicMaterial({map:contact,transparent:true,depthWrite:false}),.45,-2.734,.14);ao.rotation.x=-Math.PI/2;ao.castShadow=false;ao.receiveShadow=false;ao.renderOrder=-2;
const terrain=buildTerrain(scene);batch(terrain);batch(dressPier(scene));
const outer=buildOuterPort(scene);
const reef=buildSubmerged(scene);batch(reef.staticGroup);
const beacon=buildBeacon(scene);for(let q of beacon.staticGroups)batch(q);
const ctx={scene,THREE:T};
const village=buildVillage(ctx),fleet=buildFleet(ctx),quay=buildQuay(ctx);
const water=buildWater(scene,renderer,reef.root,shadowFloor);
const swash=buildRipples(scene),weather=buildWeather(scene),glitter=buildGlitter(scene),shower=buildSunshower(scene);
let width=1,height=1,span=24,exporting=false,frameRate=60,elapsed=0,last=performance.now(),lastMirror=-1e6;
let near=0,currentT=0,timeBefore=0, dt=0,focus=V(),look=V(),lastPose=new T.Matrix4(),lastZoom=0;
const state={t:0,dt:0,exporting:false,near:0,rain:.6,beacon:0,rainbow:0,
 wind(x,z){let q=(currentT%84)-14.6+(x+z)*.087;return Math.exp(-q*q/5.3);},
 cloud(x,z){let q=(currentT%84)-40.75+(x*.115+z*.061);return Math.exp(-q*q/5.8)*.88+.10*(1+Math.sin(currentT*.064+x*.061+z*.042))*.5;},
 wake(x,z){return fleetWake(currentT,x,z);},
 nearAt(x,y,z){const d=Math.hypot(focus.x-x,(focus.y-y)*.78,focus.z-z);return near*(1-smooth(1.15,7.85,d));}
};
function resize(){
 width=innerWidth;height=innerHeight;const aspect=width/Math.max(1,height);span=Math.max(26.9,38.5/aspect);
 renderer.setPixelRatio(Math.max(1,Math.min(devicePixelRatio,1.6,3960/width,2250/height)));renderer.setSize(width,height,false);
 camera.left=-span*aspect/2;camera.right=span*aspect/2;camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();film.aspect=aspect;film.updateProjectionMatrix();lastMirror=-1e6;
}
resize();addEventListener('resize',resize);
const mix=(a,b,f)=>a+(b-a)*f;
function filmPose(t){near=poseTour(t,film,focus,fleetTourTarget);return film;}
const tourDuration=60;
let focusTween=null,tourStartedAt=null;
const music=harborMusic(document.querySelector('#harbor-music'),()=>
 tourStartedAt===null?null:Math.max(0,(performance.now()-tourStartedAt)/1000));
renderer.domElement.addEventListener('pointerdown',music.play);
renderer.domElement.addEventListener('click',music.play);

function startTour(){
 if(exporting||tourStartedAt!==null)return;
 controls.enabled=false;focusTween=null;lastMirror=-Infinity;dt=0;
 tourStartedAt=performance.now();
 paintAt(0,filmPose(0));
 // Finish compiling the first shot before starting the playback clock.
 tourStartedAt=performance.now();last=tourStartedAt;music.startTour();
}
function restoreInteractiveView(){
 controls.enabled=true;last=performance.now();lastMirror=-Infinity;dt=0;
 focus.copy(controls.target);near=smooth(1.8,5.1,camera.zoom);paintAt(elapsed,camera);
}
function leaveTour(){
 tourStartedAt=null;
 if(location.hash==='#tour')history.replaceState(history.state,'',location.href.split('#')[0]);
}
addEventListener('keydown',event=>{
 if(exporting||event.repeat||event.isComposing||event.ctrlKey||event.altKey||event.metaKey)return;
 if(event.code==='KeyM'||event.key.toLowerCase()==='m'){event.preventDefault();music.toggleMute();return;}
 if(event.code==='KeyT'||event.key.toLowerCase()==='t'){event.preventDefault();startTour();}
 else if(event.key==='Escape'&&tourStartedAt!==null){event.preventDefault();leaveTour();restoreInteractiveView();}
 music.play();
});
addEventListener('hashchange',()=>{
 if(location.hash==='#tour')startTour();
 else if(tourStartedAt!==null){leaveTour();restoreInteractiveView();}
});
renderer.domElement.addEventListener('dblclick',e=>{
 if(exporting||tourStartedAt!==null)return;let ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(2*e.clientX/width-1,1-2*e.clientY/height),camera);
 const hits=ray.intersectObjects(scene.children,true);
 const hit=hits.find(h=>h.object.isMesh&&h.object.visible&&!h.object.isSprite&&h.object.material&&!Array.isArray(h.object.material)&&!h.object.material.transparent&&h.point.y> -2.55);
 focusTween={from:controls.target.clone(),to:hit?hit.point.clone():center.clone(),offset:camera.position.clone().sub(controls.target),zoom:camera.zoom,toZoom:hit?Math.max(3.4,camera.zoom):1,at:performance.now()};
});
controls.addEventListener('start',()=>{focusTween=null;});
function paintAt(t,cam){
 state.eye=cam.position;currentT=t;tideTime(t);const cyc=t%84;state.t=t;state.dt=dt;state.exporting=exporting||tourStartedAt!==null;state.near=near;
 const clearing=1-smooth(2.0,9.4,cyc)+smooth(76.0,83.2,cyc);
 state.rain=clamp(.73-.16*clearing+.15*Math.sin(t*.175+.5)-.62*smooth(21.4,25.5,cyc)*(1-smooth(33.5,38.8,cyc)),.12,.93);
 state.rainbow=.43*clearing+smooth(23.7,28.2,cyc)*(1-smooth(32.7,37.5,cyc));
 state.beacon=Math.floor(t/84)%3===0?smooth(38.3,40.1,cyc)*(1-smooth(41.7,43.3,cyc)):0;
 const eye=cam.position;
 const inBasin=(eye.x> -7&&eye.x<13&&eye.z> -4&&eye.z<13)||(eye.x>7&&eye.x<13&&eye.z>-13&&eye.z<=-4);
 const under=inBasin?smooth(.004,.077,-eye.y):0;
 scene.fog.color.copy(airFog).lerp(seaFog,under);scene.fog.density=.0035+under*.103;
 const cloud=state.cloud(0,0);sun.intensity=2.70*(1-cloud*.42);sky.intensity=1.44+cloud*.095;
 outer(t,state);village(t,state);fleet(t,state);quay(t,state);reef.update(t,state);beacon.update(t,state);water.update(t,state,cam);swash(t,state);
 let pixel=cam.isOrthographicCamera?span/(camera.zoom*height):Math.tan(film.fov*Math.PI/360)*2*film.position.distanceTo(focus)/height;
 weather(t,state,{pixel});glitter(t,state,pixel);shower(t,state,cam);cam.updateMatrixWorld();
 // Wet concrete excludes the basin from its reflection. The sea can then reflect the freshly lit quay.
 reflectWetQuay(scene,renderer,cam,t,exporting);
 const moved=!cam.matrixWorld.equals(lastPose)||lastZoom!==cam.zoom;
 if(exporting||moved||t-lastMirror>.105||t<lastMirror){
 water.reflect(cam);lastMirror=t;lastPose.copy(cam.matrixWorld);lastZoom=cam.zoom;
 }
 finishPainting(scene,cam,t,cloud);
}
function interactive(now){
 if(!exporting){
  dt=Math.min(.35,Math.max(0,(now-last)/1000));
  if(tourStartedAt!==null){
   const t=Math.max(0,(now-tourStartedAt)/1000);
   if(t<tourDuration)paintAt(t,filmPose(t));
   else{leaveTour();restoreInteractiveView();}
  }else{
   elapsed+=dt;
   if(focusTween){
    const f=clamp((now-focusTween.at)/660),k=smooth(0,1,f);
    controls.target.lerpVectors(focusTween.from,focusTween.to,k);
    camera.position.copy(controls.target).add(focusTween.offset);
    camera.zoom=mix(focusTween.zoom,focusTween.toZoom,k);camera.updateProjectionMatrix();
    if(f===1)focusTween=null;
   }
   controls.update();focus.copy(controls.target);near=smooth(1.8,5.1,camera.zoom);paintAt(elapsed,camera);
  }
 }
 last=now;requestAnimationFrame(interactive);
}
async function exportFrame(i){if(width!==innerWidth||height!==innerHeight)resize();if(!Number.isInteger(i)||i<0||i>=Math.round(tourDuration*frameRate))throw new RangeError('Frame outside tour');
 const t=i/frameRate,cam=filmPose(t);dt=1/frameRate;paintAt(t,cam);renderer.getContext().finish();
 await new Promise(done=>{const fallback=setTimeout(done,48);requestAnimationFrame(()=>{clearTimeout(fallback);done();});});}
window.videoExport={runs:['tour'],async begin(runId,{fps=60}={}){
 if(runId!=='tour'||!Number.isFinite(fps)||fps<=0)throw new RangeError('Unknown run or frame rate');
 music.suspend();
 if(tourStartedAt!==null)leaveTour();
 if(!exporting)timeBefore=elapsed;exporting=true;controls.enabled=false;frameRate=fps;resize();await exportFrame(0);return {frames:Math.round(tourDuration*fps)};
 },async frame(i){if(!exporting)throw new Error('Begin the tour first');await exportFrame(i);},
 end(){if(!exporting)return;exporting=false;elapsed=timeBefore;restoreInteractiveView();music.resume();}
};
controls.update();focus.copy(controls.target);
if(location.hash==='#tour')startTour();else{paintAt(0,camera);music.play();}
last=performance.now();requestAnimationFrame(interactive);

