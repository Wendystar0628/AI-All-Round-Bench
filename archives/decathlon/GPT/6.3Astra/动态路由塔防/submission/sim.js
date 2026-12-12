import {maps,gear,threats} from './data.js'
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const coord=s=>s.split(' ').map(p=>p.split(',').map(Number))
const within=(a,b,r)=>dist(a,b)<=r+.0001
function trace(path,fn){
 let [p,...tail]=coord(path)
 fn(...p)
 for(let q of tail)while(p[0]!=q[0]||p[1]!=q[1]){
 p=p.map((x,i)=>x+Math.sign(q[i]-x));fn(...p)
 }
}
export class Game{
 constructor(i,ev=()=>{}){
 this.i=i;this.map=maps[i];this.t=0;this.ev=ev;this.cells=[];this.grid={};this.towers=[];this.units=[];this.inputs=[];this.outputs=[];this.nodes=[]
 this.power=360+i*55;this.intel=6;this.life=20;this.wave=1;this.max=14+i;this.kills=this.loss=this.leaks=this.shift=this.deployed=0;this.cd=[0,0,0];this.queue=[];this.seen=new Set()
 const add=(x,z,type)=>{
 let id=x+','+z,c=this.grid[id]
 if(!c){c=this.grid[id]={x,z,id,type,adj:[],lock:0,slow:0,hole:0};this.cells.push(c)}
 return c}
 for(let p of this.map.roads)trace(p,(x,z)=>add(x,z,'road'))
 for(let p of this.map.old)trace(p,(x,z)=>this.at(x,z).old=true)
 for(let [key,arr,type] of [['in',this.inputs,'input'],['out',this.outputs,'output'],['nodes',this.nodes,'node']])
 this.map[key].forEach(([x,z,name],i)=>{let c=this.at(x,z);Object.assign(c,{name,type,tag:(type=='input'?'ABC':type=='output'?'XY':'12345')[i]});arr.push(c)})
 for(let c of this.cells)c.adj=[[0,1],[0,-1],[1,0],[-1,0]].map(([a,b])=>this.at(c.x+a,c.z+b)).filter(Boolean)
 for(let [x,z] of coord(this.map.pads))add(x,z,'pad')
 for(let [x,z] of coord(this.map.props))add(x,z,'prop')
 this.net=this.route()
 this.rev=0
 }
 at(x,z){return this.grid[x+','+z]}
 road(c){return c&&c.adj.length}
 closed(c){return c.hole>0||c.type=='node'&&c.tower}
 cost(c){return c.old||c.slow>0?1/.55:1}
 route(block=[],open=null,area=null,goal=null){
 let d=new Map(),next=new Map(),q=goal?[goal]:[...this.outputs]
 let cost=c=>area&&within(area,c,2.25)?1/.55:this.cost(c)
 for(let c of q)d.set(c,0)
 while(q.length){
 q.sort((a,b)=>d.get(b)-d.get(a))
 let c=q.pop()
 for(let n of c.adj){
 if(block.includes(n)||n!=open&&this.closed(n))continue
 let v=d.get(c)+(cost(n)+cost(c))*.5
 if(!d.has(n)||v<d.get(n)-.0001){d.set(n,v);next.set(n,c);q.push(n)}
 }}
 let paths=this.inputs.map(c=>{let p=[];while(c){p.push(c);c=next.get(c)}return p})
 let bad=this.inputs.find(c=>!d.has(c))
 if(!goal&&!bad)bad=this.units.find(u=>u.k!=4&&u.hp>0&&!this.anchor(u,d,cost))
 let left=new Map()
 for(let c of d.keys()){
 let n=c,len=0;while(next.has(n)){n=next.get(n);len++}
 left.set(c,len)
 }
 return {d,next,paths,bad,left,cost}
 }
 // 在边内折返时，分别按两半格的实际协议计时。
 anchor(u,d,cost=c=>this.cost(c)){
 let a=u.a,b=u.b
 if(!b||dist(u,a)<.001)return d.has(a)?a:null
 if(dist(u,b)<.001)return d.has(b)?b:null
 if(!d.has(a))return d.has(b)?b:null
 if(!d.has(b))return a
 let l=dist(a,u),ta=Math.min(.5,l)*cost(a)+Math.max(0,l-.5)*cost(b)
 return d.get(a)+ta<d.get(b)+.5*(cost(a)+cost(b))-ta-.00001?a:b
 }
 reroute(){
 let old=this.net;this.net=this.route()
 let changed=this.net.paths.map((p,i)=>p.some((c,j)=>old.paths[i][j]!=c)||old.paths[i].length!=p.length?this.inputs[i].tag:'').filter(Boolean)
 if(changed.length){this.shift++;this.ev('route',changed,old)}
 for(let u of this.units)u.chase=null
 }
 check(k,c){
 let a=gear[k],err,net
 if(!c)return {err:'请指向网络格位'}
 let node=c.type=='node',road=c.type=='road',ip=a[4]+(k==0&&node?2:0)
 if(k==8){if(!c.tower||c.tower.k==6)err='请选择友方设备';else if(c.tower.hp>=c.tower.max&&c.tower.enc<=0)err='设备完好，无需还原'}
 else if(k==7){if(!this.road(c))err='降级中心需要位于链路上';else net=this.route([],null,c)}
 else if(c.tower||this.closed(c))err='此处已占用或道路中断'
 else if(![road||node,road,node,c.type=='pad',c.type=='pad',c.type=='pad',node][k])err='部署位置 · '+a[2]
 else if(node){
 if(c.lock>0)err='旁路保护中 · '+Math.ceil(c.lock)+' 秒'
 else {net=this.route([c]);if(net.bad)err='将封死 '+(net.bad.tag||threats[net.bad.k][0])+' 的通路'}
 }
 if(!err)err=this.cd[k-6]>0?'道具冷却中':this.power<a[3]?'算力不足':this.intel<ip?'情报不足':null
 return {err,net,ip}
 }
 place(k,c,angle=0,free=false){
 let a=gear[k],{err,ip}=this.check(k,c)
 if(!free){if(err){this.ev('msg',err);return}this.power-=a[3];this.intel-=ip}
 if(k>=6){this.cd[k-6]=a[8];this.ev('item',c,k)}
 if(k==7){for(let n of this.cells)if(this.road(n)&&within(c,n,a[6]))n.slow=12;this.reroute();return true}
 if(k==8){let t=c.tower;t.hp=Math.min(t.max,t.hp+t.max*.55);t.enc=0;return true}
 let t={c,x:c.x,z:c.z,k,angle,hp:a[5],max:a[5],range:a[6],level:1,branch:0,cost:a[3],cd:0,skill:0,enc:0,shield:0,age:0,capacity:[3,2][k]||0,hit:0,fire:0}
 this.rev++;this.towers.push(t);c.tower=t;this.deployed++
 if(c.type=='node'){this.reroute();this.ev('seal',c)}
 this.ev('build',t)
 return t
 }
 upgrade(t,b){
 if(t.level!=1||t.k>=6)return
 let cost=Math.round(t.cost*.8),ip=gear[t.k][10]?2:0
 if(this.power<cost||this.intel<ip)return this.ev('msg',ip>this.intel?'情报不足':'算力不足')
 this.power-=cost;this.intel-=ip;this.rev++;t.cost+=cost;t.branch=b;t.level++;t.hp+=100;t.max+=100
 if(t.k==0)t.capacity=5
 if(t.k==4)t.range=3.2
 if(t.k==1&&b==1)t.range=3.3
 this.ev('build',t)
 }
 ability(t){
 if(t.skill>0||t.enc>0||t.hp<=0)return this.ev('msg','设备加密或技能尚未就绪')
 if(t.k==1){
 t.skill=16
 for(let u of this.units)if(within(u,t,t.range)&&(u.lure==t||u.block==t)){u.trap=t.branch==1?7:4;if(t.branch==2)this.hurt(u,105,t)}
 }else if(t.k==5){
 t.skill=20
 for(let v of this.towers)if(t!=v&&v.k!=6&&within(v,t,t.range)){v.enc=0;v.shield=Math.max(v.shield,t.level==1?130:220);this.ev('beam',t,v,5)}
 }else return
 this.ev('skill',t)
 }
 remove(t,sell=false){
 if(!t.c.tower)return
 if(sell)this.power+=Math.floor(t.cost*.55);else if(t.k!=6)this.loss++
 this.rev++;this.towers.splice(this.towers.indexOf(t),1);t.c.tower=null;t.hp=0
 for(let u of this.units){if(u.block===t)u.block=null;if(u.lure===t)u.lure=null;if(u.intent===t)u.intent=null;if(u.attacking===t)u.attacking=null;if(u.chase?.goal===t)u.chase=null}
 this.ev(sell?'withdraw':t.k==6&&t.age>=14?'expire':'break',t)
 if(t.c.type=='node'){t.c.lock=8;this.ev('open',t.c);this.reroute()}
 }
 wavePlan(){
 let w=this.wave,peak=this.i&&w==10,list=[],m=this.inputs.length
 let pool=[[0],[0,2],[0,1],[0,2,4],[0,3,2],[0,1,5],[4,2,3],[0,5,1,3],[2,4,4,0],[0,1,3,5,2],[3,5,1,4],[4,0,2,3,1],[5,2,3,1,0],[1,4,5,3,2],[3,5,4,1],[5,2,0,1,3,2,4,0]][w-1]
 if(w==this.max)pool=[[5,0,1,0,3,0,4,1],[3,4,5,2,1,4,2,0],[5,2,0,1,3,2,4,0]][this.i]
 if(w==this.max)list.push({k:this.i+6,c:this.inputs[this.i==1?2:0],time:0})
 for(let j=0;j<(peak?30:4+w+(w>7?this.i*2:0));j++){
 let h=peak?j%m:w==1?0:w==2?1:(j+Math.floor(j/4)+w)%m
 list.push({c:this.inputs[h],k:pool[(j+Math.floor(j/5))%pool.length],time:(w==this.max?1:0)+(peak?Math.floor(j/m)*.88:j*(w<4?1.45:.79))})
 }return list
 }
 start(){if(this.active||this.over)return;this.active=true;this.elapsed=0;this.queue=this.wavePlan();this.ev('start',this.wave)}
 spawn(k,c,copy=false){
 let hp=threats[k][1]*(copy?.58:1)*(k<6?1+(this.wave-1)*.075:1)
 let u={x:c.x,z:c.z,a:c,b:null,k,hp,max:hp,copy,speed:threats[k][2],age:0,cd:.45,shield:0,trap:0,stun:0,hit:0,fire:0,buff:.3,phase:0,special:3,id:this.uid=(this.uid||0)+1}
 if(k==4)u.dest=[...this.outputs].sort((a,b)=>dist(c,a)-dist(c,b))[0]
 if(k==2||k==8)u.hidden=true;this.units.push(u)
 if(!this.seen.has(k)){this.seen.add(k);this.ev('new',u)}
 return u
 }
 hurt(v,amount,source){
 if(v.hp<=0)return
 if(v.k==8&&v.phase>0)amount*=.74
 if(v.c&&v.k==2&&v.level==2&&source?.k==1)amount*=.5
 let soak=Math.min(v.shield,amount)
 v.shield-=soak;v.hp-=amount-soak;v.hit=.21
 if(v.c){
 v.absorb=soak;v.hitTime=this.t;v.damage=amount-soak
 v.peak=Math.max(v.peak||0,v.hp+amount-soak)
 }
 if(v.c&&v.branch==2&&v.k==1&&source&&!source.c)this.hurt(source,amount*.45,v)
 if(v.hp<=0){
 if(v.c)this.remove(v)
 else{
 this.kills++;this.power+=v.copy?2:v.k==0?4:7
 if([1,3,5].includes(v.k)){this.intel++;this.ev('credit',v)}
 this.ev('die',v)
 if(v.k==2&&!v.visible){this.ev('payload',v);for(let t of [...this.towers])if(within(t,v,1.65))this.hurt(t,68,v)}
 }}
 }
 warn(u){
 let cells=[]
 if(u.k==6)cells=this.nodes.filter(c=>c.tower)
 else{
 let a=this.anchor(u,this.net.d),p=[]
 while(a){p.push(a);a=this.net.next.get(a)}
 for(let n of [2,1]){if(n==2&&u.k!=8)continue
 let candidates=[...new Set([...p.slice(2),...this.net.paths.flat(),...this.cells])]
 if(u.k==8){
 let ring=c=>((c.x==3||c.x==11)&&c.z>=2&&c.z<=8||(c.z==2||c.z==8)&&c.x>=3&&c.x<=11)
 candidates.sort((a,b)=>Number(ring(b))-Number(ring(a)))
 }
 for(let c of candidates){
 let seg=n==2?[c,this.net.next.get(c)]:[c]
 if(seg.every(x=>x&&x.type=='road'&&!x.tower&&!this.closed(x))&&!this.route(seg).bad){
 let test=this.route(seg)
 if(test.paths.some((path,i)=>path.some((x,j)=>x!=this.net.paths[i][j]))){cells=seg;break}
 }}
 if(cells.length)break
 }}
 if(cells.length){u.warning={cells,left:2.6};this.ev('warn',u)}
 }
 boss(u,dt){
 if(!u.phase&&u.hp/u.max<=(u.k==8?.7:.5)){
 u.phase=1;this.ev('phase',u)
 if(u.k!=7)for(let i=0;i<(u.k==6?7:4);i++)this.queue.push({c:this.anchor(u,this.net.d),k:u.k==6?0:2,time:this.elapsed+i*.43,reinforce:true})
 }
 if(u.k==8&&u.phase==1&&u.hp/u.max<=.4){u.phase=2;u.special=0;this.ev('phase',u)}
 if(u.k==7&&u.phase)for(let t of this.towers)if(within(t,u,4))t.shield=Math.max(0,t.shield-dt*65)
 if(u.warning){
 if((u.warning.left-=dt)<=0){
 let cells=u.warning.cells;u.warning=null
 if(u.k==6){for(let c of cells)if(c.tower){this.ev('beam',u,c.tower,16);this.hurt(c.tower,390,u)}}
 else if(this.route(cells).bad||cells.some(c=>c.tower)){this.warn(u);return}
 else {u.casts=(u.casts||0)+1;for(let c of cells)c.hole=u.k==8?10:6;this.reroute()}
 this.ev('impact',u,cells)
 }
 }else if((u.k==6||!u.casts||u.k==7&&u.casts<2)&&(u.k!=8||u.phase==2)&&(u.special-=dt)<=0){u.special=u.k==8?14:10;this.warn(u)}
 }
 move(u,dt){
 let {k}=u
 let a0=this.anchor(u,this.net.d)
 if(a0)u.left=this.net.left.get(a0)+dist(a0,u)
 if(k>=6)this.boss(u,dt)
 if(k==5&&(u.buff-=dt)<=0){
 for(let v of this.units)if(v!=u&&within(u,v,2.3))v.shield=Math.max(v.shield,50)
 u.buff=4;this.ev('shell',u)
 }
 let lure=u.lure=[0,1,3].includes(k)?this.towers.filter(t=>t.k==1&&within(u,t,k==3?2.8:t.range)).sort((a,b)=>dist(a,u)-dist(b,u))[0]:null
 const here=u.b&&dist(u,u.a)>=.5?u.b:u.a
 if(k==2&&!u.visible&&(here.old||here.slow>0)){u.visible=true;this.ev('reveal',u)}
 u.hidden=(k==2&&!u.visible||k==8&&!u.phase)&&!this.towers.some(t=>t.k==4&&t.enc<=0&&within(t,u,t.range))
 if(k==2&&!u.hidden&&!u.visible){u.visible=true;this.ev('reveal',u)}
 u.block=null
 if(k!=4){
 let b=this.towers.find(t=>t.load+(k==1?2:1)<=t.capacity&&within(u,t,t.c.type=='node'?1.09:.56))
 if(b){b.load+=k==1?2:1;u.block=b;if(k==2&&!u.visible){u.hidden=false;u.visible=true;this.ev('reveal',u)}}
 }
 u.attacking=u.intent=null;if(u.trap>0||u.age<u.forming)return
 let goal=null,hit=null
 if(k==3)hit=(lure&&within(lure,u,2.8)?lure:null)||u.block||this.towers.filter(t=>within(t,u,2.8)).sort((a,b)=>dist(u,a)-dist(u,b))[0]
 else if([0,1,6,7,8].includes(k)){
 hit=u.block
 if(!hit&&k<2){
 // 一旦沿可达的短支路追击，就走到目标旁。绕过拐角时可能暂时离开诱敌圆。
 const prior=u.chase?.goal
 goal=prior?.k==1?prior:lure||prior||(k==1&&this.nodes.find(c=>c.tower&&within(c,u,3.7))?.tower)
 if(goal&&prior!==goal){
 const chase=this.route([],null,null,goal.c)
 if(Math.min(chase.d.get(u.a)??Infinity,chase.d.get(u.b)??Infinity)<7)u.chase={goal,net:chase}
 else goal=prior||null
 }
 if(goal?.k==1&&within(u,goal,goal.range))u.lure=goal
 if(goal&&within(goal,u,1.08)&&(goal.c.adj.includes(u.a)||goal.c.adj.includes(u.b)||goal.c==u.a||goal.c==u.b))hit=goal
 }}
 u.attacking=hit;u.intent=goal
 if(hit&&u.cd<=0){
 u.cd=k==3?2.6:k==1?1.5:.95;u.fire=.32;u.aim=hit
 this.ev('beam',u,hit,10+k)
 if(k==3&&hit.k!=1)hit.enc=2.4
 this.hurt(hit,k==3?32:k==1?105:k>=6?94:20,u)
 }
 if(u.block||hit&&k!=3)return
 let target=u.dest
 if(k!=4){
 let net=goal?u.chase.net:this.net
 let a=this.anchor(u,net.d)
 if(!a){net=this.net;a=this.anchor(u,net.d)}
 if(u.b&&a==u.a&&dist(u,u.a)>.001)[u.a,u.b]=[u.b,u.a]
 if(!u.b||dist(u,u.a)<.001){u.a=a;u.b=net.next.get(a)}
 target=u.b
 if(net==this.net)u.left=(this.net.left.get(target)??0)+(target?dist(u,target):0)
 }else u.left=dist(u,target)
 if(target){
 let d=dist(u,target),step=Math.min(d,dt*u.speed*(u.stun>0?.45:1)/(k==4?1:this.cost(dist(u,u.a)<.5?u.a:target)))
 u.dx=(target.x-u.x)/(d||1);u.dz=(target.z-u.z)/(d||1)
 u.x+=u.dx*step;u.z+=u.dz*step
 if(d>step+.000001)return
 u.a=target;u.b=null
 if(k==0&&!u.copy&&!u.cloned&&target.type=='node'){u.cloned=true;let clone=this.spawn(0,target,true);clone.forming=.6;this.ev('clone',u)}
 }
 if(u.a.type=='output'){u.hp=0;this.life=Math.max(0,this.life-(k>=6?20:k==1?2:1));this.leaks++;this.ev('leak',u)}
 }
 defend(t,dt){
 if(t.enc>0)return
 let {k,branch:b}=t
 if(k==2&&t.level==2)t.hp=Math.min(t.max,t.hp+dt*9)
 if(t.cd>0||k==2||k==1||k==6)return
 let ok=v=>within(v,t,t.range)
 if(k==5){
 let allies=this.towers.filter(v=>v!=t&&v.k!=6&&v.hp<v.max&&ok(v)).sort((a,b)=>a.hp/a.max-b.hp/b.max)
 for(let v of allies.slice(0,t.level)){v.hp=Math.min(v.max,v.hp+11);this.ev('beam',t,v,5);t.cd=.5;t.fire=.25}
 return
 }
 let list=this.units.filter(u=>u.hp>0&&(k==0?u.block==t:ok(u)&&(k==4?u.k!=4:!u.hidden&&((u.x-t.x)*Math.sin(t.angle)+(u.z-t.z)*Math.cos(t.angle))>=dist(t,u)*.5))).sort((a,b)=>a.left-b.left)
 let u=list[0];if(!u)return
 t.cd=k==0?.72:k==3?.47:1.32;t.fire=.26;t.aim=u
 this.ev('beam',t,u,k)
 if(k==0)for(let v of list.slice(0,t.level==1?1:10)){if(v!==u)this.ev('beam',t,v,0);this.hurt(v,t.level==1?23:34,t)}
 if(k==4)for(let v of this.units)if(v.k!=4&&within(v,u,b?1.45:1.05)){if(b)v.shield=0;this.hurt(v,b?58:42,t)}
 if(k==3){
 if(b==2)u.stun=1.6
 if(b==1)for(let v of this.units)if(v!=u&&ok(v)){
 let x=v.x-t.x,z=v.z-t.z,dx=u.x-t.x,dz=u.z-t.z
 if(x*dx+z*dz>0&&Math.abs(x*dz-z*dx)<.38*dist(t,u))this.hurt(v,30.4,t)
 }
 this.hurt(u,b?38:29,t)
 }
 }
 tick(dt){
 if(this.over)return
 this.t+=dt
 let dirty=false
 this.cd=this.cd.map(x=>Math.max(0,x-dt))
 for(let c of this.cells){c.lock=Math.max(0,c.lock-dt);for(let key of ['slow','hole'])if(c[key]>0&&(c[key]-=dt)<=0)dirty=true}
 if(dirty)this.reroute()
 for(let t of [...this.towers]){
 if(t.hit<=0)t.peak=Math.max(t.hp,(t.peak||0)-dt*t.max*.55)
 t.load=0;t.enc-=dt;t.cd-=dt;t.skill-=dt;t.hit-=dt;t.fire-=dt;t.age+=dt
 if(t.k==6&&t.age>=14)this.remove(t)
 else if(this.active&&t.c.type=='node'&&t.k!=6){t.held=(t.held||0)+dt;if(t.held>=12){this.intel++;t.held=0;this.ev("credit",t)}}
 }
 if(!this.active)return
 this.elapsed+=dt;this.power+=dt*1.75
 this.queue=this.queue.filter(o=>{if(o.time>this.elapsed)return true;this.spawn(o.k,this.closed(o.c)?this.inputs[0]:o.c);return false})
 for(let u of [...this.units])if(u.hp>0){u.age+=dt;u.hit-=dt;u.fire-=dt;u.cd-=dt;u.trap-=dt;u.stun-=dt;this.move(u,dt)}
 for(let t of [...this.towers])if(t.hp>0)this.defend(t,dt)
 for(let v of [...this.units,...this.towers]){
 let u=v.fire>0&&v.aim||v.c&&v.fire>-.46&&v.aim?Math.atan2(v.aim.x-v.x,v.aim.z-v.z):v.c?v.angle:Math.atan2(v.dx||0,v.dz||0)
 if(!v.c&&v.k<6&&v.k!=4){
 let near=0,side=0
 // Keep the simulated position on its edge. Spread overlapping hulls within its lane.
 for(let m of this.units)if(m!==v&&m.k!==4&&Math.abs(m.x-v.x)<.82&&Math.abs(m.z-v.z)<.82){
 let d=dist(m,v)
 if(d<.82){near+=1-d/.82;side+=Math.sign(v.id-m.id)*(1-d/.82)}
 }
 let lane=.242*Math.tanh(2.7*side)
 let tx=lane*Math.abs(v.dz||0),tz=lane*Math.abs(v.dx||0)
 let blend=1-Math.exp(-14*dt)
 v.ox=(v.ox||0)*(1-blend)+blend*tx;v.oz=(v.oz||0)*(1-blend)+blend*tz
 v.size=(v.size??1)*(1-blend)+blend*(1-.24*Math.min(1,near))*(v.copy?.79:1)
 }
 let a=u-(v.face??u);v.face=(v.face??u)+Math.atan2(Math.sin(a),Math.cos(a))*Math.min(1,dt*(v.c?23:14))
 }
 this.units=this.units.filter(u=>u.hp>0)
 if(this.demo)return
 if(!this.life||!this.units.length&&!this.queue.length){
 this.active=false
 if(!this.life||this.wave==this.max){this.over=true;this.ev('end',this.life>0)}
 else{this.wave++;this.power+=65;this.intel+=2;this.ev('ready',this.wave)}
 }
 }
}
