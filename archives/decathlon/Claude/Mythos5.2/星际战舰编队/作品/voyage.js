(function (tideline) {
'use strict';
const {
  TAU, add, clamp, cross, dot, lerp, mix, mul, point, random, smooth, sub, transform, unit
} = tideline;
const {
  V, buildEscort, buildFlagship, buildFlak, buildFlake, buildMissile, buildPulse, buildRock, buildShuttle
} = tideline;
const {buildRooms, shuttlePlume} = tideline;

const LENGTH=78;
const CYAN=[.22,.91,1.70], AETHER=[.14,.45,1.22], IVORY=[1.9,2.05,2.45];
const PULSE=[.38,1.44,2.60], GOLD=[2.78,1.19,.36], HOT=[3.10,2.35,1.28], EMBER=[2.15,.45,.18], RED=[1.1,.18,.095];
const SPACE={
  sky:true,key:[1.42,1.31,1.18],ambient:[.183,.232,.32],fill:[.135,.225,.33],
  fog:[.014,.025,.042],density:.00012,near:1.7,far:9800,exposure:1.0,contact:23
};
const guardRows=[
  [269,58,-218], [252,-62,-364], [183,83,-488], [295,-53,128], [215,-99,226],
  [316,49,437], [192,72,-780], [351,-83,-552], [357,-117,327]
];
const vanguardRows=[
  [344,132,597], [456,46,644], [467,-80,368], [543,159,852], [567,-134,712],
  [374,-137,764], [173,181,884], [644,75,1014], [614,-62,407], [482,137,-102]
];
const ROCKS=[
  [[26,13,1166],[57,45,49],93,'beam'],
  [[210,25,1076],[35,30,32],70,'pulse'],
  [[276,82,1199],[32,27,28],61,'pulse'],
  [[384,42,920],[24,19,20],53,'flak'],
  [[432,-17,1044],[20,17,18],801,'flak'],
  [[494,55,1269],[47,36,43],27,'missile'],
  [[606,99,1374],[52,38,41],127,'missile'],
  [[-174,21,1177],[41,31,34],151,'pulse'],
  [[-281,84,1304],[35,29,31],39,'missile'],
  [[98,128,1474],[25,22,22],80,'passive'],
  [[-393,-66,961],[23,20,20],388,'flak'],
  [[278,-94,969],[25,20,23],371,'flak'],
  [[651,-8,1253],[25,20,22],174,'missile'],
  [[152,-28,1201],[13,10,12],521,'passive']
];
const pulseTarget=[7,1,7,1,7,2,7,2,7,2];
const mod=(x,n)=>((x%n)+n)%n;
const fleetSpecs=[
  {type:'flagship',base:[0,0,0],sign:0,index:0,seed:.21,shieldAt:66.8},
  ...[1,-1].flatMap(s=>guardRows.map(([x,y,z],i)=>({
    type:'guard',base:[s*x,y+(s===1?0:22*Math.sin(i*2.1)-16),z+(s===1?0:39*Math.cos(i*1.4)-27)],
    sign:s,index:i,seed:i*.472+(s===1?.46:2.41),shieldAt:67.95+(i%5)*.41+(s===1?.0:.42)
  }))),
  ...[1,-1].flatMap(s=>vanguardRows.map(([x,y,z],i)=>({
    type:'vanguard',base:[s*x,y+(s===1?0:51*Math.sin(i*2.03)+14),z+(s===1?0:39*Math.sin(i*1.4)+27)],
    sign:s,index:i,seed:i*.531+(s===1?1.68:4.13),shieldAt:68.35+(i%5)*.53+(s===1?.06:.49)
  })))
];
const shipId=(type,index,sign=1)=>fleetSpecs.findIndex(s=>s.type===type&&s.index===index&&s.sign===sign);
function enginePower(t){
  return 1+.84*(1-smooth(.0,7.6,t)+smooth(68.5,77.2,t));
}
function smoothArea(a,b,t) {
  const x=clamp((t-a)/(b-a));
  return (b-a)*(x**3-.5*x**4)+Math.max(0,t-b);
}
const streamDistance=t=>25*t+210*(t-smoothArea(0,7.6,t)+smoothArea(68.5,77.2,t));
const streamSpan=streamDistance(LENGTH);
function rockOffset(t) {return 2260*(1-smooth(-.5,48.8,t))-Math.max(0,t-64.7)**2*19;}
function rockDrift(rock,t) {
  const [x,y,z]=rock.base;
  const a=t/LENGTH*TAU;
  return [x+Math.sin(a*2+rock.seed)*7,y+Math.sin(a+rock.seed)*6,z];
}
function rockCenter(rock,t,zShift=0) {
  const p=rockDrift(rock,t);
  p[2]+=rockOffset(t)+zShift;
  return p;
}
function shipPose(spec,t){
  const [x,y,z]=spec.base;
  const a=t/LENGTH*TAU,s=spec.seed;
  if(spec.type==='flagship'){
    const yaw=Math.sin(a+.4)*.006, pitch=Math.sin(a*2)*.006;
    const model=transform([0,Math.sin(a)*3,0],yaw,pitch,Math.sin(a*2+.9)*.005);
    return {model,yaw,pitch};
  }
  const spread=smooth(42.6+(spec.index%4)*.7,51.6,t)*(1-smooth(64,76.2,t));
  const squeeze=smooth(69.5+(spec.index%3)*.4,74.6,t)*(1-smooth(74.8,78.0,t));
  const p=[x+Math.sin(a*2+s)*9+spec.sign*spread*(34+spec.index%4*8),
    y+Math.sin(a*3+s)*8+(spec.index%3-1)*spread*8,
    z+Math.sin(a+s)*13+squeeze*(23+spec.index%5*9)];
  const yaw=Math.sin(a*3+s)*.026+spread*spec.sign*.038, pitch=Math.cos(a*2-s)*.024;
  return {model:transform(p,yaw,pitch,Math.sin(a*2+s)*.026),yaw,pitch};
}
function gunPose(ship,local,target,weight,offsetY=0){
  const origin=point(ship.model,add(local,[0,offsetY,0]));
  const d=sub(target,origin), yaw=Math.atan2(d[0],d[2]), pitch=-Math.atan2(d[1],Math.hypot(d[0],d[2]));
  return transform(origin,mix(ship.yaw,yaw,weight),mix(ship.pitch,pitch,weight)*.75);
}
const HIT_FORCE={beam:.94,pulse:1.15,flak:.21,missile:12.2};
const OPEN_SPEED={beam:33,pulse:28,flak:23,missile:49};
const BEAM_FIRST=51.20, BEAM_LAST=55.80, BEAM_STEP=.025;

// The shot timeline stores impulses. A seek reconstructs the same state
// as playback by evaluating displacement from each recorded impulse.
function coast(t,ramp){
  if(t<=0) return 0;
  return t<ramp?t*t/(2*ramp):t-ramp*.5;
}
function integrate(events,t){
  const displacement=[0,0,0], turn=[0,0,0];
  for(const event of events){
    if(t<event.at) break;
    const elapsed=coast(t-event.at,event.ramp);
    for(let k=0;k<3;k++){
      displacement[k]+=event.velocity[k]*elapsed;
      turn[k]+=event.spin[k]*elapsed;
    }
  }
  return {displacement,turn};
}
function initializeRock(rock,shots) {
  const hits=shots.filter(s=>s.rock===rock.index).sort((a,b)=>a.hit-b.hit);
  rock.impulses=[];
  rock.mass=rock.parts.reduce((mass,p)=>mass+p.mass,0);
  rock.order=[...rock.parts].sort((a,b)=>b.mass-a.mass);
  rock.scorchAt=rock.kind==='beam'?51.40:(hits[0]?.hit??Infinity);
  const release=rock.kind==='missile'?1:rock.kind==='flak'?6:4;
  rock.splitAt=rock.kind==='beam'?53.09:hits.length?hits[Math.min(hits.length-1,release)].hit+
    (rock.kind==='missile'?.47:rock.kind==='pulse'?.43:.29):Infinity;
  const weighted=rock.parts.reduce((a,p)=>add(a,mul(p.center,p.mass/rock.mass)),[0,0,0]);
  const velocity=rock.parts.map((p,j)=>{
    const direction=unit(add(sub(p.center,weighted),[j%2===0?4:-4,j<2?4:-3,j%3===0?-6:4]));
    const weight=.72+Math.sqrt(p.mass/rock.mass)*.66;
    return mul(direction,(OPEN_SPEED[rock.kind]||0)/weight);
  });
  const recoil=rock.parts.reduce((a,p,j)=>add(a,mul(velocity[j],p.mass/rock.mass)),[0,0,0]);
  for(let j=0;j<rock.parts.length;j++){
    const p=rock.parts[j], b=p.collision.bounds;
    p.opening=sub(velocity[j],recoil);
    p.release=j*.075+(p.mass/rock.mass)*.18;
    p.radius=Math.max(5,Math.hypot(b[3]-b[0],b[4]-b[1],b[5]-b[2])*.29);
    p.impulses=[]; p.sparks=[]; p.flight=null; p.exit=null;
    const n=unit(cross(p.opening,[.42,.81,-.39]));
    p.twist=mul(n,(.16+(j%3)*.10)*(rock.kind==='missile'?1.30:1));
  }
}
function rockAngles(rock,t) {
  const a=t/LENGTH*TAU;
  return [rock.seed*.05+.15*Math.sin(a*2+rock.seed),.12*Math.sin(a+rock.seed),.11*Math.cos(a+rock.seed)];
}
function rootPose(rock,t) {
  const [yaw,pitch,roll]=rockAngles(rock,t);
  const common=integrate(rock.impulses,t);
  const angles=[yaw+common.turn[1],pitch+common.turn[0],roll+common.turn[2]];
  const model=transform(add(rockDrift(rock,t),common.displacement),...angles);
  return {model,angles};
}
function releaseMotion(rock,part,t) {
  // A fragment inherits the translation and rotation at its release, then
  // follows its own flight in world space.
  const {model,angles}=rootPose(rock,t);
  const prior=rootPose(rock,t-.01);
  const center=point(model,part.center);
  return {
    center,angles,
    velocity:mul(sub(center,point(prior.model,part.center)),100),
    angularVelocity:mul(sub(angles,prior.angles),100),
    opening:worldDirection(model,part.opening),
    twist:worldDirection(model,part.twist)
  };
}
function rockPartPose(rock,part,t,zShift=0,intact=false) {
  const offset=rockOffset(t)+zShift;
  if(intact){
    const angles=rockAngles(rock,t);
    return transform(point(transform(rockCenter(rock,t,zShift),...angles),part.center),...angles);
  }
  const age=t-rock.splitAt-part.release;
  const individual=integrate(part.impulses,t);
  let center,angles,spin=individual.turn;
  if(age<0){
    const root=rootPose(rock,t);
    center=point(root.model,part.center);
    angles=root.angles;
  }else{
    const motion=part.flight??=releaseMotion(rock,part,rock.splitAt+part.release);
    center=add(add(motion.center,mul(motion.velocity,age)),mul(motion.opening,coast(age,.34)));
    angles=add(motion.angles,mul(motion.angularVelocity,age));
    spin=add(spin,mul(motion.twist,coast(age-.33,.38)));
  }
  center=add(center,individual.displacement);
  center[2]+=offset;

  // The convoy accelerates down the opening between the debris streams.
  const early=rock.kind==='flak'||rock.kind==='pulse';
  const begin=(early?63.14:64.62)+(rock.seed%5)*.041, span=early?3.55:3.83;
  const u=clamp((t-begin)/span), slope=.37;
  const travel=u*u*((3-slope)-(2-slope)*u)+slope*Math.max(0,t-begin-span)/span;
  const baseHeight=rock.base[1]+part.center[1], side=baseHeight>=0?1:-1;
  center[1]+=side*Math.max(0,(side>0?318:298)-side*baseHeight)*travel;
  if(part.exit) center[1]+=part.exit.speed*coast(t-part.exit.at,.78);

  return transform(center,angles[0]+spin[1],angles[1]+spin[0],angles[2]+spin[2]);
}
function worldDirection(model,v){
  return [model[0]*v[0]+model[4]*v[1]+model[8]*v[2],model[1]*v[0]+model[5]*v[1]+model[9]*v[2],model[2]*v[0]+model[6]*v[1]+model[10]*v[2]];
}
function localDirection(m,v){
  return [m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[4]*v[0]+m[5]*v[1]+m[6]*v[2],m[8]*v[0]+m[9]*v[1]+m[10]*v[2]];
}
function localPoint(m,v){return localDirection(m,sub(v,[m[12],m[13],m[14]]));}

function castPiece(origin,direction,part,model,limit){
  const {grid,bounds,id}=part.collision;
  const {field,half,stride}=grid;
  const d=localDirection(model,direction);
  const p=add(add(localPoint(model,origin),part.center),half);
  let near=0,far=limit,entry=-1;
  for(let k=0;k<3;k++){
    if(Math.abs(d[k])<1e-8){
      if(p[k]<bounds[k] || p[k]>=bounds[k+3]) return null;
    }else{
      const a=(bounds[k]-p[k])/d[k], b=(bounds[k+3]-p[k])/d[k];
      if(Math.min(a,b)>near){ near=Math.min(a,b); entry=k; }
      far=Math.min(far,Math.max(a,b));
    }
  }
  if(near>=far) return null;
  const cell=add(p,mul(d,near+1e-5)).map(Math.floor);
  const step=d.map(Math.sign);
  const next=cell.map((v,i)=>step[i]?(v+(step[i]>0?1:0)-p[i])/d[i]:Infinity);
  const delta=d.map(x=>x===0?Infinity:1/Math.abs(x));
  let n=near;
  while(n<far+1e-6){
    if(cell.some((v,i)=>v<bounds[i]||v>=bounds[i+3])) return null;
    if(field[cell[0]+cell[1]*stride[1]+cell[2]*stride[2]]===id){
      const normal=[0,0,0];
      if(entry>=0) normal[entry]=-step[entry];
      return {distance:n,point:add(origin,mul(direction,n)),part,model,
        normal:entry<0?mul(direction,-1):unit(worldDirection(model,normal))};
    }
    const k=next[0]<=next[1]&&next[0]<=next[2]?0:next[1]<=next[2]?1:2;
    n=next[k]; entry=k;
    cell[k]+=step[k]; next[k]+=delta[k];
  }
  return null;
}
function castRock(origin,target,rock,poses,overrun=24){
  const d=sub(target,origin), distance=Math.hypot(...d), direction=unit(d);
  let impact=null, limit=distance+overrun;
  for(let j=0;j<rock.parts.length;j++){
    const hit=castPiece(origin,direction,rock.parts[j],poses[j],limit);
    if(hit){ impact=hit; limit=hit.distance; }
  }
  return impact;
}
function transferImpact(rock,hit,dir,t,kind){
  const body=t<rock.splitAt?rock:hit.part;
  const position=body===rock?rootPose(rock,t).model:hit.model;
  const bodyPosition=[position[12],position[13],position[14]+(body===rock?rockOffset(t):0)];
  const size=body===rock?Math.max(...rock.shape):body.radius;
  const weight=.58+(body.mass/68000)**.65;
  const strength=HIT_FORCE[kind]/weight;
  const velocity=mul(dir,strength), offset=sub(hit.point,bodyPosition);
  const spin=mul(cross(offset,dir),strength*.74/(size*size+30));
  body.impulses.push({at:t,velocity,spin,ramp:kind==='missile'?.13:.065});
  hit.part.sparks.push({t,heat:kind==='missile'?.31:kind==='beam'?.15:kind==='pulse'?.088:.045});
}
function beamRay(rock,t){
  const origin=point(shipPose(fleetSpecs[0],t).model,V.flagMuzzle);
  const center=rockCenter(rock,t);
  const poses=rock.parts.map(part=>rockPartPose(rock,part,t));
  const core=rock.order[0], lock=point(poses[rock.parts.indexOf(core)],core.anchor);
  const guide=add(center,[.9*Math.sin(t*1.32),.7*Math.sin(t*.83),0]);
  const target=lerp(guide,lock,smooth(rock.splitAt-.29,rock.splitAt+.27,t));
  const contact=castRock(origin,target,rock,poses,95);
  const far=add(target,mul(unit(sub(target,origin)),84));
  return {origin,target,contact,far};
}
function solveEngagement(rocks,shots) {
  for(let i=0;i<rocks.length;i++){ rocks[i].index=i; initializeRock(rocks[i],shots); }
  const beamEvents=Array.from({length:36},(_,i)=>({kind:'beam',hit:51.39+i*.118,rock:0}));
  const events=[...shots,...beamEvents].sort((a,b)=>a.hit-b.hit);
  for(const s of events){
    const rock=rocks[s.rock], t=s.hit;
    let hit=null, dir;
    if(s.kind==='beam'){
      const beam=beamRay(rock,t);
      s.origin=beam.origin; s.dest=beam.contact?.point||beam.far;
      hit=beam.contact; dir=unit(sub(s.dest,s.origin));
    }else{
      const poses=rock.parts.map(p=>rockPartPose(rock,p,t));
      const piece=rock.order[s.order%rock.order.length], pose=poses[rock.parts.indexOf(piece)];
      const anchor=point(pose,piece.anchor);
      const aim=add(anchor,mul(s.offset,.35));
      const host=shipPose(fleetSpecs[s.ship],s.start);
      let from;
      function aimAt(target){
        s.aim=target;
        if(s.kind==='missile'){
          s.origin=point(host.model,add(V.rackMouths[s.mount],[0,0,-10]));
          s.p1=add(s.origin,[13*s.arc,23+Math.abs(s.arc)*9,62]);
          s.p2=add(target,[s.arc*119,60+Math.abs(s.arc)*58,-132]);
          from=s.p2;
        }else{
          const pulse=s.kind==='pulse', mounts=pulse?V.pulseMounts:V.guardMounts;
          const gun=gunPose(host,mounts[s.mount],target,1,pulse?5:1);
          s.origin=point(gun,pulse?[s.barrel*5,6,30.2]:[s.barrel*2,4,10.4]);
          from=s.origin;
        }
        return castRock(from,target,rock,poses);
      }
      hit=aimAt(aim)||aimAt(anchor);
      s.dest=hit?.point||add(s.aim,mul(unit(sub(s.aim,from)),50));
      dir=unit(sub(s.dest,from));
    }
    if(hit){
      const local=localPoint(hit.model,hit.point);
      const prior=point(rockPartPose(rock,hit.part,t-.02),local);
      const systemMotion=[0,0,rockOffset(t)-rockOffset(t-.02)];
      s.inherited=mul(sub(sub(hit.point,prior),systemMotion),50);
      s.normal=hit.normal;
      transferImpact(rock,hit,dir,t,s.kind);
    }
  }
  const beam=[];
  for(let i=0,count=Math.round((BEAM_LAST-BEAM_FIRST)/BEAM_STEP);i<=count;i++){
    const t=BEAM_FIRST+i*BEAM_STEP, b=beamRay(rocks[0],t);
    beam.push({point:b.contact?.point||b.far,strike:b.contact?1:0});
  }
  const bursts=events.filter((s,i)=>s.normal&&
    (s.kind==='beam'?beamEvents.indexOf(s)%8===3:s.kind==='flak'?i%3===0:true));
  // A rising transverse wake carries the debris over and under the formation.
  // Choose the side from the fragment's existing route after the last volley.
  const lastHit=shots.reduce((last,shot)=>Math.max(last,shot.hit),0);
  for(const rock of rocks) for(const part of rock.parts) {
    if(rock.kind!=='passive'){
      const at=lastHit+.08+(rock.seed%5)*.039;
      const height=rockPartPose(rock,part,at)[13];
      const vy=(height-rockPartPose(rock,part,at-.02)[13])*50;
      const side=Math.sign(height+vy*.64)||1;
      part.exit={at,speed:side*(26+Math.max(0,78-side*vy))};
    }
    delete part.collision;
  }
  return {beam,bursts};
}
function buildShots(rocks) {
  const shots=[];
  function shot(kind,start,duration,ship,mount,rock,barrel,offset,arc=0){
    shots.push({kind,start,hit:start+duration,ship,mount,rock,barrel,offset,arc,order:shots.length});
  }
  for(let i=0;i<10;i++){
    for(let wave=0;wave<4;wave++) for(let k=0;k<3;k++){
      const start=53.43+(i%2)*.20+(i>>1)*.081+wave*1.07+k*.132;
      shot('pulse',start,.70+i*.018,0,i,pulseTarget[i],k%2===0?1:-1,
        [Math.sin(i+wave*3+k)*14,Math.cos(i+k+wave)*9,Math.sin(k+i*2)*7]);
    }
  }
  const screens=[
    [1,5,1,3,56.94],[1,3,1,4,57.28],[1,8,0,4,57.48],[1,4,1,11,58.12],[1,0,1,11,58.51],
    [-1,5,0,10,56.71],[-1,3,0,10,57.17],[-1,8,0,10,57.99]
  ];
  for(const [s,index,mount,target,begins] of screens){
    for(let burst=0;burst<4;burst++) for(let k=0;k<7;k++){
      const start=begins+burst*.81+k*.043;
      shot('flak',start,.39+(index%3)*.095,shipId('guard',index,s),mount,target,k%2?1:-1,
        [Math.sin(k+burst*3+index)*10,Math.cos(k*.8+index)*7,Math.sin(k*2+index)*3]);
    }
  }
  const salvos=[
    [1,1,3,5,58.24,1.0],[1,0,0,5,58.95,-.53],[1,3,0,6,59.78,.77],[1,4,0,6,60.37,-.62],
    [1,7,3,12,60.94,.63],[1,1,0,5,61.56,1.36],[1,5,0,6,62.10,-1.18],[1,8,3,12,62.57,.99],
    [-1,1,0,8,58.62,-1.06],[-1,0,3,8,59.59,.62],[-1,5,0,7,61.27,-.71],[-1,7,3,8,62.20,-.94]
  ];
  for(const [s,index,first,target,start,arc] of salvos) for(let i=0;i<3;i++){
    const duration=1.79+i*.12+(index%3)*.15;
    shot('missile',start+i*.224,duration,shipId('vanguard',index,s),first+i,target,1,
      [Math.sin(i+index)*16,Math.cos(i+index)*10,Math.sin(i*2)*8],arc+(i-1)*.27);
  }
  const engagement=solveEngagement(rocks,shots);
  return {shots,...engagement};
}
function buildDust(){
  const rnd=random(47101);
  const dust=[];
  for(let i=0;i<290;i++){
    const amount=i<70?.78:1.0;
    dust.push({
      base:[(rnd()-.5)*1670*amount,(rnd()-.5)*580*amount,rnd()*streamSpan],
      phase:rnd()*TAU, color:i%9===0?EMBER:i%4===0?PULSE:[.32,.48,.61],
      size:i<20?2+rnd()*5:.1+rnd()*.78,solid:i<32
    });
  }
  return dust;
}
function makeBurst(shot,id){
  const rnd=random(743+id*167);
  const k=shot.kind==='beam'?65:shot.kind==='missile'?42:shot.kind==='pulse'?11:5;
  const ray=shot.normal;
  return {
    ...shot,ray,
    motes:Array.from({length:k},(_,i)=>{
      const scatter=unit([rnd()*2-1,rnd()*2-1,rnd()*2-1]);
      const outward=dot(scatter,ray);
      const d=unit(add(scatter,mul(ray,Math.max(.19,.36-outward))));
      const big=i<(shot.kind==='beam'?25:shot.kind==='missile'?13:shot.kind==='pulse'?3:1);
      const spread=shot.kind==='beam'?102:shot.kind==='missile'?118:shot.kind==='pulse'?61:48;
      return {d,speed:spread*(big?.18+rnd()*.34:.34+rnd()*.95),
        life:(big?4.9:1.55)*(.63+rnd()*.70),big,seed:rnd()*TAU};
    })
  };
}
function buildAssets(renderer){
  const rocks=ROCKS.map(([base,shape,seed,kind])=>({base,shape,seed,kind,
    parts:buildRock(renderer,shape,seed,kind!=='passive')}));
  const {shots,beam,bursts}=buildShots(rocks);
  const weaponPlan=Array.from({length:fleetSpecs.length},()=>[]);
  for(const s of shots) (weaponPlan[s.ship][s.mount]??=[]).push(s);
  for(const ship of weaponPlan) for(const mount of ship) if(mount) mount.sort((a,b)=>a.start-b.start);
  return {
    flagship:buildFlagship(renderer),guard:buildEscort(renderer,true),vanguard:buildEscort(renderer,false),
    pulse:buildPulse(renderer),flak:buildFlak(renderer),missile:buildMissile(renderer),shuttle:buildShuttle(renderer),
    rooms:buildRooms(renderer),rocks,shots,weaponPlan,beam,bursts:bursts.map(makeBurst),dust:buildDust(),
    flakes:Array.from({length:8},(_,i)=>buildFlake(renderer,481+i*71,1+(i%5)))
  };
}
function shieldState(spec,ship,t,idx){
  const age=mod(t-spec.shieldAt,LENGTH);
  const flag=idx===0;
  const dur=flag?2.48:1.22+(spec.index%3)*.20;
  const f=smooth(0,dur,age);
  const s=1-smooth(flag?4.5:3.8,flag?15.4:15.9,age);
  if(s<.004 || f<.0001) return null;
  const radii=flag?[257,180,684]:spec.type==='guard'?[65,43,117]:[52,36,116];
  const start=.87+.13*f;
  return {model:ship.model,radii:mul(radii,start),progress:-.07+f*1.18,
    alpha:s*(flag?1.24:1.36)*(1+.29*Math.sin(f*Math.PI)),seed:spec.seed};
}
// The port lanes are separated along z. The inside turn links them below the roof.
const boatRoute=[
  [0,[150,-6,-193]], [.10,[233,-5,-193]], [.25,[248,10,82]], [.43,[172,24,306]],
  [.53,[146,34,442]], [.62,[225,47,321]], [.77,[246,19,-10]], [.88,[224,7,-132]],
  [.94,[149,-6,-132]], [1,[150,-6,-193]]
];
function boatPos(q){
  q=mod(q,1);
  const i=boatRoute.findIndex(n=>n[0]>q)-1;
  const [a,v]=boatRoute[i], [b,w]=boatRoute[i+1];
  const count=boatRoute.length-1;
  const [priorTime,prior]=boatRoute[(i+count-1)%count];
  const [nextTime,next]=boatRoute[(i+2)%count];
  const priorQ=priorTime-(i===0?1:0),nextQ=nextTime+(i+2>=count?1:0);
  const t=(q-a)/(b-a), tt=t*t, u=tt*t;
  const da=mul(sub(w,prior),.86*(b-a)/(b-priorQ)),dw=mul(sub(next,v),.86*(b-a)/(nextQ-a));
  return add(add(mul(v,2*u-3*tt+1),mul(da,u-2*tt+t)),add(mul(w,-2*u+3*tt),mul(dw,u-tt)));
}
function missileAt(s,p){
  const k=.23*p+.77*Math.pow(p,1.63),v=1-k;
  return add(add(mul(s.origin,v*v*v),mul(s.p1,3*k*v*v)),add(mul(s.p2,3*k*k*v),mul(s.dest,k*k*k)));
}
function pathFor(s,u){
  return s.kind==='missile'?missileAt(s,u):lerp(s.origin,s.dest,u);
}
function rockPoseObjects(objects,rock,t,zShift=0,intact=false) {
  for(const part of rock.parts){
    const model=rockPartPose(rock,part,t,zShift,intact);
    let heat=0;
    if(!intact && t>=rock.scorchAt){
      const age=Math.max(0,t-rock.splitAt-part.release);
      heat=.27*smooth(rock.scorchAt,rock.splitAt,t)*(1-smooth(rock.splitAt,rock.splitAt+1.5,t));
      heat+=(rock.kind==='missile'?.93:rock.kind==='beam'?.71:.49)*smooth(0,.31,age)*Math.exp(-age*.49);
      for(const spark of part.sparks) {
        if(spark.t>t) break;
        if(t-spark.t<3) heat+=spark.heat*Math.exp(-(t-spark.t)*2.1);
      }
    }
    objects.push({mesh:part.mesh,model,heat:Math.min(heat,1.15)});
  }
}
function plume(fx,model,nozzles,power,type,t,seed){
  const flag=type==='flagship', long=flag?165:type==='guard'?47:61;
  for(let i=0;i<nozzles.length;i++){
    const [x,y,z,r]=nozzles[i];
    const beat=.94+.06*Math.sin(t*TAU*55/LENGTH+seed+i*.68);
    const gain=power*beat;
    const extent=long*gain*(flag?.79+.009*r:1);
    const p=point(model,[x,y,z+1]), q=point(model,[x,y,z-extent]);
    const mid=point(model,[x,y,z-extent*.34]);
    fx.beam(p,q,r*.90,r*.23,CYAN,.64*gain,0,2,AETHER);
    fx.beam(p,mid,r*.49,r*.22,IVORY,.67*gain,0,2,CYAN);
    fx.beam(p,q,r*.50,r*.21,AETHER,.49*gain,0,3,CYAN);
    fx.glow(p,r*1.61,CYAN,.48*gain,r*1.19);
    fx.glow(point(model,[x,y,z-4]),r*.75,IVORY,.53*gain,r*.75);
    if(flag){
      for(let j=0;j<5;j++){
        const f=mod(t*44/LENGTH+j*.202+seed+i*.041,1), jx=(j-2)*r*.29+Math.sin(t*TAU*87/LENGTH+j)*r*.12;
        const a=point(model,[x+jx,y+Math.sin(j*2.28)*r*.53,z-f*extent]);
        const b=point(model,[x+jx*.8,y+Math.sin(j*2.28)*r*.49,z-(f+.13)*extent]);
        fx.beam(a,b,.74,.19,PULSE,(1-f)*.94,0,3);
      }
    }
  }
}
function battleBeams(fx,assets,t,flag,lights) {
  const charge=smooth(48.1,51.25,t)*(1-smooth(54.6,56.23,t));
  const fire=smooth(51.19,51.45,t)*(1-smooth(55.24,55.80,t));
  const contact=smooth(51.39,51.57,t)*(1-smooth(55.57,56.39,t));
  if(charge+fire+contact<.002) return;
  const o=point(flag.model,V.flagMuzzle);
  const sample=clamp((t-BEAM_FIRST)/BEAM_STEP,0,assets.beam.length-1), i=Math.floor(sample);
  const a=assets.beam[i], b=assets.beam[Math.min(i+1,assets.beam.length-1)];
  const dest=lerp(a.point,b.point,sample-i), surface=mix(a.strike,b.strike,sample-i);
  const n=unit(sub(dest,o));
  if(charge>.001){
    const pulse=.7+Math.sin(t*28)*.16;
    fx.glow(o,23+11*charge,GOLD,.87*charge,20+9*charge);
    fx.glow(o,10+16*charge,HOT,charge*(.51+fire*.3));
    for(let i=0;i<16;i++){
      const active=smooth(48.2+i*.121,48.9+i*.121,t)*(1-smooth(55.33,56.34,t));
      for(const s of [-1,1]){
        const p=point(flag.model,[s*18,25,247+14*i]), q=point(flag.model,[s*18,25,255+14*i]);
        fx.beam(p,q,2.2,1.1,GOLD,.66*active,.34*active,3);
        if(i%3===0) fx.glow(q,7.7,GOLD,.37*active*pulse,5);
      }
    }
    for(let j=0;j<3;j++){
      const k=mod(t*1.87+j*.33,1);
      fx.ring(add(o,mul(n,k*44)),n,9+k*19,.44+(1-k)*.65,GOLD,charge*(1-k)*.48);
    }
  }
  if(fire>.001){
    const f=(.96+Math.sin(t*48)*.052+Math.sin(t*19)*.046)*fire;
    const a=lerp(o,dest,clamp((t-55.44)/.36)), b=lerp(o,dest,clamp((t-BEAM_FIRST)/.19));
    fx.beam(a,b,20*f,16*f,GOLD,.61*f,.76*f,2);
    fx.beam(a,b,10*f,8*f,GOLD,1.04*f,.74*f,3);
    fx.beam(a,b,5.0*f,4.0*f,HOT,1.16*f,1.28*f);
    const r=unit(cross(n,[0,1,0])),u=cross(r,n);
    for(let k=0;k<5;k++){
      const h=mod(t*1.6+k*.223,1);
      const p=lerp(a,b,h),q=lerp(a,b,Math.min(1,h+.089));
      const d=add(mul(r,Math.sin(h*4+t*12+k)*8),mul(u,Math.cos(h*4+t*12+k)*7));
      fx.beam(add(p,d),add(q,mul(d,.73)),.9,.34,HOT,.20*f,.93*f,3);
      fx.ring(p,n,8+h*11,1.27-h*.66,GOLD,(1-h)*.48*fire,29);
    }
  }
  if(contact*surface>.001){
    const k=(.77+Math.sin(t*31)*.23)*contact*surface;
    fx.glow(dest,49,GOLD,.76*k);
    fx.glow(dest,15,HOT,1.24*k);
    lights.push([dest,168,mul(GOLD,1.35*k)]);
  }
  lights.push([o,130,mul(GOLD,.74*charge+fire*.92)]);
}
function fireEffects(fx,active,t){
  for(const [s,u] of active){
    const from=s.origin, p=pathFor(s,u), younger=t-s.start, age=t-s.hit;
    if(s.kind==='missile'){
      const life=clamp(1-age/1.72);
      if(life<=0) continue;
      const tail=Math.max(0,(younger-1.12-Math.max(0,age)*.45)/(s.hit-s.start));
      const step=(u-tail)/23;
      let old=pathFor(s,tail);
      for(let i=1;i<=23;i++){
        const f=i/23, k=tail+i*step;
        let q=pathFor(s,k);
        const t0=t-s.start-k*(s.hit-s.start);
        if(t0>.08) q=add(q,[Math.sin(k*28+t*4)*t0,Math.sin(k*37+t*3)*t0*1.77,-t0*.72]);
        const a=f**1.65*life, width=2.9+(1-f)*5.7+Math.max(age,0)*2.8;
        fx.beam(old,q,width,width*.94,EMBER,a*.25,a*.36,2,RED);
        fx.beam(old,q,1.1+1.1*(1-f),1.18,GOLD,a*.38,a*.72,0);
        if(i>16 && age<.03) fx.beam(old,q,.51,.55,HOT,a*.18,a*.76,3);
        old=q;
      }
      if(age<0){
        const q=pathFor(s,Math.max(0,u-.011)); 
        fx.glow(q,5,GOLD,.86,4);
        fx.glow(q,2.9,HOT,.84);
      }
    }else if(age<.075){
      const pulse=s.kind==='pulse', dir=unit(sub(p,from));
      const fade=1-smooth(0,.075,age), len=Math.min(pulse?43:36,Math.hypot(...sub(p,from)));
      const back=sub(p,mul(dir,len));
      fx.beam(back,p,pulse?3.4:.68,pulse?5.9:1.19,pulse?PULSE:GOLD,0,1.54*fade,3);
      fx.beam(lerp(back,p,.23),p,pulse?.92:.29,pulse?2.2:.43,pulse?IVORY:HOT,.10,1.39*fade,4);
      if(pulse){
        fx.glow(p,10.4,PULSE,.75*fade,6.5);
        fx.glow(p,3.2,IVORY,.7*fade);
      }
    }
    if(younger<.20){
      const flash=1-smooth(0,s.kind==='flak'?.087:.19,younger);
      const p=s.origin, c=s.kind==='pulse'?PULSE:GOLD;
      const k=s.kind==='pulse'?11:s.kind==='flak'?4.7:7.0;
      fx.glow(p,k,c,1.32*flash);
      fx.glow(p,k*.34,HOT,flash);
    }
  }
}
function burstObjects(assets,t,objects){
  const effects=[];
  for(const burst of assets.bursts){
    const age=t-burst.hit;
    if(age<0||age>6.4) continue;
    const drift=rockOffset(t)-rockOffset(burst.hit);
    const origin=add(burst.dest,[0,0,drift]);
    const fragments=[];
    for(const m of burst.motes){
      if(age>m.life || (burst.kind==='flak'&&age>.97)) continue;
      const d=m.speed*age;
      const p=add(add(origin,mul(burst.inherited,age)),mul(m.d,d));
      const fade=1-smooth(.05,m.life,age);
      if(m.big && age>.045){
        const ix=burst.kind==='flak'?0:burst.kind==='pulse'?1:Math.round(m.seed)%8;
        const model=transform(p,age*.93+m.seed,age*.71+m.seed,age*.62);
        objects.push({mesh:assets.flakes[ix],model,heat:fade*.23});
      }
      if(!m.big||age<.9) fragments.push([p,m,fade]);
    }
    effects.push([burst,age,origin,fragments]);
  }
  return effects;
}
function burstFx(fx,effects){
  for(const [e,t,p,fragments] of effects){
    const power=e.kind==='beam'?1.22:e.kind==='missile'?1.26:e.kind==='pulse'?.60:.26;
    const c=e.kind==='pulse'?PULSE:GOLD;
    const flash=(1-smooth(0,e.kind==='flak'?.21:.75,t))*power;
    const rad=e.kind==='beam'?30:e.kind==='missile'?32:e.kind==='pulse'?15:8;
    fx.glow(p,rad*(1+t*.7),c,1.12*flash);
    fx.glow(p,rad*.42,HOT,1.62*flash);
    if(e.kind==='beam'||e.kind==='missile'){
      const shock=(1-smooth(.04,1.51,t))*power;
      const axis=unit(add(mul(e.ray,.64),mul(unit(sub(e.origin,e.dest)),.36)));
      const q=add(p,mul(axis,2+t*13));
      const expansion=e.kind==='beam'?41:32+(e.order%5)*5.1;
      fx.ring(q,axis,10+t*expansion,2.3-t*.77,c,shock*.56,46);
      fx.glow(q,37+t*19,c,shock*.29,28+t*17);
      fx.glow(add(p,[t*7,-t*3,-t*19]),26+t*28,RED,(1-smooth(.2,3.1,t))*.22);
    }
    for(const [q,m,fade] of fragments){
      const end=sub(q,mul(m.d,(5.5+8*power)*fade));
      fx.beam(end,q,.29,.83*(.58+power),t<.55?c:EMBER,.04*fade,fade*(.25+power)*1.35,3);
      if(m.seed>4.6) fx.glow(q,e.kind==='flak'?1.8:3.1,EMBER,fade*.46);
    }
  }
}
function rockReplacementZ(t) {
  return 2260*(1-smooth(-.5,48.8,0))+(LENGTH-t)*211-rockOffset(t);
}
function plannedAim(plan,t,fallback){
  if(!plan?.length) return [fallback,0];
  const first=plan[0],last=plan.at(-1);
  const strength=smooth(first.start-2.25,first.start-.20,t)*(1-smooth(last.start+.16,last.start+1.46,t));
  if(t<=first.start) return [first.aim,strength];
  if(t>=last.start) return [last.aim,strength];
  const i=plan.findIndex(s=>s.start>=t), a=plan[i-1], b=plan[i];
  return [lerp(a.aim,b.aim,smooth(a.start,b.start,t)),strength];
}
function spaceFrame(t,assets){
  const objects=[],lights=[],shields=[],trailHelp=[],shadowObjects=[],eventLights=[],environment=[];
  const power=enginePower(t);
  const fleet=fleetSpecs.map((spec,i)=>{
    const pose=shipPose(spec,t), o={mesh:assets[spec.type],model:pose.model,
      shadow:i===0,boost:(.95+(power-1)*.20)*(i===0?1+.25*smooth(48.3,51.6,t)*(1-smooth(54.9,57,t)):1)};
    objects.push(o);
    if(i===0) shadowObjects.push(o);
    const shield=shieldState(spec,pose,t,i);
    if(shield) shields.push(shield);
    if(i===0){
      for(let j=0;j<V.pulseMounts.length;j++){
        const [target,aim]=plannedAim(assets.weaponPlan?.[i][j],t,rockCenter(assets.rocks[pulseTarget[j]],t));
        const o={mesh:assets.pulse,model:gunPose(pose,V.pulseMounts[j],target,aim,5),shadow:true};
        objects.push(o);
        shadowObjects.push(o);
      }
    }else if(spec.type==='guard'){
      const fallback=rockCenter(assets.rocks[spec.sign<0?10:spec.index===3?4:3],t);
      for(let j=0;j<V.guardMounts.length;j++){
        const [target,aim]=plannedAim(assets.weaponPlan?.[i][j],t,fallback);
        objects.push({mesh:assets.flak,model:gunPose(pose,V.guardMounts[j],target,aim,1)});
      }
    }else{
      for(let j=0;j<V.rackMouths.length;j++){
        const planned=assets.weaponPlan?.[i][j]?.[0], stop=planned && planned.start<=t;
        if(stop&&t<76.6) continue;
        const m=V.rackMouths[j], q=point(pose.model,[m[0],m[1],m[2]-10]);
        objects.push({mesh:assets.missile,model:transform(q,pose.yaw,pose.pitch)});
      }
    }
    const nozzles=i===0?V.flagNozzles:spec.type==='guard'?V.guardNozzles:V.vanguardNozzles;
    const delay=clamp((940-spec.base[2])/1520)*1.88;
    const throttle=1-smooth(0,7.6,t)+smooth(68.42+delay,75.65+delay,t);
    const gain=1+.84*throttle*(.93+.07*Math.sin(spec.seed+t*TAU*5/LENGTH));
    trailHelp.push([pose.model,nozzles,gain,spec.type,spec.seed]);
    return pose;
  });
  const shuttles=[];
  const tenderCount=5, flag=fleet[0].model;
  for(let i=0;i<tenderCount;i++){
    const q=mod(t/LENGTH*3+i/tenderCount,1);
    const p=boatPos(q), d=sub(point(flag,boatPos(q+.002)),point(flag,boatPos(q-.002)));
    p[1]+=Math.sin(i*1.7)*2;p[2]+=Math.sin(i*2.8)*3;
    const model=transform(point(flag,p),Math.atan2(d[0],d[2]),-Math.atan2(d[1],Math.hypot(d[0],d[2])),Math.sin(q*TAU+i)*.21);
    shuttles.push([model,.83+.31*Math.sin(q*TAU)**2]);
    objects.push({mesh:assets.shuttle,model});
  }
  const next=t>72;
  for(const rock of assets.rocks){
    rockPoseObjects(objects,rock,t);
    if(next) rockPoseObjects(objects,rock,0,rockReplacementZ(t)-rockOffset(0)+rockOffset(t),true);
  }
  const active=[];
  for(const s of assets.shots){
    if(t<s.start||t>s.hit+(s.kind==='missile'?1.72:.08)) continue;
    const u=clamp((t-s.start)/(s.hit-s.start));
    active.push([s,u]);
    if(s.kind==='missile'&&u<1){
      const p=missileAt(s,u),d=sub(missileAt(s,Math.min(1,u+.009)),missileAt(s,Math.max(0,u-.009)));
      objects.push({mesh:assets.missile,model:transform(p,Math.atan2(d[0],d[2]),-Math.atan2(d[1],Math.hypot(d[0],d[2])))});
    }
  }
  const hits=burstObjects(assets,t,objects);
  const dust=[];
  for(let i=0;i<assets.dust.length;i++){
    const m=assets.dust[i];
    const z=mod(m.base[2]-streamDistance(t),streamSpan)-1325;
    const x=m.base[0]+Math.sin(t/LENGTH*TAU*4+m.phase)*11;
    const y=m.base[1]+Math.sin(t/LENGTH*TAU*2+m.phase)*5;
    const p=[x,y,z],fade=smooth(-1325,-1135,z)*(1-smooth(streamSpan-1550,streamSpan-1326,z));
    if(m.solid && fade>.96) objects.push({mesh:assets.flakes[2+i%6],model:transform(p,m.phase+t/LENGTH*TAU*2,.50*t/LENGTH*TAU*2+m.phase)});
    dust.push([m,p,fade]);
  }
  if(t>48&&t<67){
    for(const [hit,age,p] of hits){
      if(age>.56 || hit.kind==='flak') continue;
      const factor=(1-smooth(.04,.56,age))*(hit.kind==='missile'?1.73:hit.kind==='beam'?1.25:.58);
      eventLights.push([p,hit.kind==='missile'?164:85,mul(hit.kind==='pulse'?PULSE:GOLD,factor),factor]);
    }
    for(const [s] of active){
      const age=t-s.start;
      if(age>.16) continue;
      const factor=(1-smooth(0,s.kind==='flak'?.073:.16,age))*(s.kind==='flak'?.39:1);
      eventLights.push([s.origin,s.kind==='pulse'?58:s.kind==='flak'?26:45,
        mul(s.kind==='pulse'?PULSE:GOLD,factor),factor]);
    }
  }
  if(t>65.8 || t<6.2){
    const s=shieldState(fleetSpecs[0],fleet[0],t,0);
    if(s) environment.push([[20,50,mix(463,-440,clamp(s.progress))],412,mul(CYAN,s.alpha*.44)]);
  }
  environment.push([[0,-20,-568],196,mul(CYAN,.70*power)],[[125,-5,-152],119,[.19,.56,.69]],
    [[74,9,-162],82,[.24,.52,.81]]);
  const frame={scene:SPACE,objects,lights,shields,shadowObjects};
  frame.fx=(fx,camera)=>{
    const eye=camera.eye;
    for(const [m,p,fade] of dust){
      if(fade<.004) continue;
      const dist=Math.hypot(...sub(eye,p));
      if(dist<4) continue;
      const streak=(power-1)*Math.max(1,21-dist*.028);
      const intensity=fade*(.18+.57*(1-smooth(70,627,dist)));
      if(streak>1.4) fx.beam(p,add(p,[.10,.02,-streak]),m.size*.53,m.size*.23,m.color,intensity,.015,3);
      else fx.glow(p,m.size,m.color,intensity);
    }
    for(const [m,nozzles,gain,type,seed] of trailHelp) plume(fx,m,nozzles,gain,type,t,seed);
    for(const [m,force] of shuttles) shuttlePlume(fx,m,force);
    battleBeams(fx,assets,t,fleet[0],lights);
    function importance(lamp){
      const delta=sub(lamp[0],eye);
      return lamp[3]/(1+dot(delta,delta)/128000);
    }
    eventLights.sort((a,b)=>importance(b)-importance(a));
    for(const [p,r,color] of eventLights.slice(0,Math.max(0,7-lights.length))) lights.push([p,r,color]);
    lights.push(...environment);
    fireEffects(fx,active,t);
    burstFx(fx,hits);
  };
  return frame;
}


Object.assign(tideline, {LENGTH, buildAssets, spaceFrame});
})(globalThis.Tideline);

