import {gear,threats} from './data.js'
import {routes} from './art.js'
import {Game,dist} from './sim.js'

// 标准速度为一格每秒，比较路线本身。临时效果按当前路况计算。
function routeStats(g,net,i,removed){
 const path=net.paths[i],time=net.d.get(path[0])
 if(time==null)return null
 const towers=g.towers.filter(t=>t.c!==removed&&[3,4].includes(t.k))
 function covered(c){
 return towers.some(t=>dist(t,c)<=t.range&&(t.k==4||(c.x-t.x)*Math.sin(t.angle)+(c.z-t.z)*Math.cos(t.angle)>=dist(t,c)*.5))
 }
 let fire=0
 path.forEach((c,j)=>{if(covered(c))fire+=net.cost(c)*(j===0||j===path.length-1?.5:1)})
 return {time,fire,n:path.length-1,to:path.at(-1).tag}
}
export function routeSheet(g,net,removed){
 const diff=(a,b)=>{
 let d=b-a
 return Math.abs(d)<.05?'<span class="flat">持平</span>':'<span class="'+(d>0?'boost':'drop')+'">'+(d>0?'+':'−')+Math.abs(d).toFixed(1)+'</span>'
 }
 return '<div class="routeSheet"><div class="routeHead"><b>入口</b><b>通行</b><b>火力覆盖</b></div>'+net.paths.map((p,i)=>{
 let old=routeStats(g,g.net,i),cur=routeStats(g,net,i,removed)
 let changed=p.some((c,j)=>g.net.paths[i][j]!=c)
 if(!cur)return '<div class="pink">'+p[0].tag+' 通路中断</div>'
 return '<div class="routeLine"><strong style="color:'+routes[i]+'">'+p[0].tag+'→'+cur.to+'<small>'+(changed?'改道':cur.n+' 格')+'</small></strong><div>'+cur.time.toFixed(1)+diff(old.time,cur.time)+'</div><div>'+cur.fire.toFixed(1)+diff(old.fire,cur.fire)+'</div></div>'
 }).join('')+'</div><small class="routeHelp">'+(net===g.net?'':'虚线为预计路径。')+'按每秒 1 格估算通行与处在远程火力内的秒数。</small>'
}
export function detail(v,g){
 if(v.c){
 let k=v.k,b=v.branch
 let stats=[['反击', (b?34:23)+' / 0.72 秒'],['诱敌半径',v.range+' 格'],['自修复',b?'9 / 秒':'无'],['单发伤害',(b?38:29)+' / 0.47 秒'],['范围伤害',(b?58:42)+' / 1.32 秒'],['修复量','22 / 秒 × '+v.level],['有效期','14 秒']][k]
 let lines=[stats]
 if(v.capacity)lines.push(['阻挡负荷',(v.load||0)+' / '+v.capacity])
 if(v.c.type=='node'&&k!=6)lines.push(['节点情报',Math.floor(v.held||0)+' / 12 秒'])
 if(k>=3&&k<6)lines.push([['射程','检测半径','支援半径'][k-3],v.range+' 格'])
 return detailRows(lines)
 }
 if(v.hp){
 let state=v.hidden?'隐匿':v.stun>0?'压制':v.trap>0?'禁锢':v.block?'交战':v.attacking?'攻击中':v.intent?'追击':v.k==4?'无线层':'推进'
 let a=g.anchor(v,g.net.d),c=a
 while(g.net.next.has(c))c=g.net.next.get(c)
 let speed=v.k==4?v.speed:v.speed*(v.stun>0?.45:1)/g.cost(v.b&&dist(v,v.a)>.5?v.b:v.a)
 let rows=[['当前状态',state],['移动速度',((v.block||v.trap>0||v.attacking&&v.k!=3)?0:speed).toFixed(2)+' 格/秒']]
 let target=v.attacking||v.intent||v.block
 if(target)rows.push(['交战目标',gear[target.k][0]])
 else if(c||v.dest)rows.push(['目标中枢',(v.dest||c).tag+' · '+(v.left||0).toFixed(1)+' 格'])
 return detailRows(rows)
 }
 let lines=[]
 if(v.hole>0)lines.push(['恢复通行',Math.ceil(v.hole)+' 秒'])
 if(v.lock>0)lines.push(['可再次隔离',Math.ceil(v.lock)+' 秒'])
 if(v.slow>0)lines.push(['降级剩余',Math.ceil(v.slow)+' 秒'])
 if(v.adj?.length){
 let tags=g.inputs.filter((c,i)=>g.net.paths[i].includes(v)).map(c=>c.tag)
 lines.push(['经过入口',tags.join(' / ')||'无'])
 let time=g.net.d.get(v)
 if(time>0)lines.push(['到中枢耗时',time.toFixed(1)+' 秒'])
 }
 return lines.length?detailRows(lines):''
}
function detailRows(lines){
 return '<div class="readings">'+lines.map(([name,val])=>'<div class="row"><span class="grow">'+name+'</span><b>'+val+'</b></div>').join('')+'</div>'
}
export function bossName(v){
 return threats[v.k][0]+' · '+[['集群','增殖'],['伪路由','风暴'],['潜伏','提权','破坏']][v.k-6][v.phase]
}

// 区域取自战区的链路布局，仅用于地形说明，不参与通路判定。
export function location(c,i){
 const {x,z}=c
 if(c.type==='prop')return c.zone||['服务器阵列','卫星中继站','工业控制站'][i]
 if(c.type==='node')return c.name
 if(i===0){
 if(x===0||x===14)return '外围旧系统'
 if(z>=7||z===6&&(x<3||x>11))return '灾备环'
 if(z===2||z<2&&x>=4&&x<=10)return 'DMZ 互联'
 if(z===4&&x>3&&x<11)return '网段间旧链路'
 return x===7?'核心汇流区':x<7?'办公网段':'业务网段'
 }
 if(i===1){
 if(z===4||z===5)return x<7?'专线隧道':'旧专线'
 if(z<=3)return x===8?'分支接入区':x<8?'公网接入区':'云端接入区'
 return x<8?'西岸数据中心':'东岸数据中心'
 }
 if(c.old)return '老工控总线'
 if(z>=9)return x<7?'过程控制区':'安全联锁区'
 if(x<3)return '运维接入区'
 if(x>11)return '供应商接入区'
 if(z<2)return '办公网下行'
 return x===3?'运维环西段':x===11?'运维环东段':z<5?'运维环北段':'运维环南段'
}
export function obstacle(x,z,i){
 if(x<0||x>(i==1?15:14)||z<0||z>(i==2?10:9))return
 const zone=i==2&&x>=5&&x<=9&&z>=4&&z<=7?'中央气隙':i==1&&(z===4||z===5)?'公网流':'协议底板'
 return {x,z,type:'prop',zone,adj:[]}
}

// 手册中的试算使用独立战区，不读写正在运行的对局。
export function schematic(i,selected=-1){
 const g=new Game(i),n=g.nodes[selected],net=n?g.route([n]):g.net
 const x=c=>20+(i===1?0:8)+c.x*16,y=c=>15+(i===2?0:6)+c.z*14
 let drawing='<svg viewBox="0 0 280 170" class="scheme" aria-label="入口与核心的最低耗时路线">'
 if(i===1)drawing+='<path d="M1 80H279 M1 84H279 M1 88H279" stroke="#634997" stroke-width="2"/>'
 if(i===2)drawing+='<rect x="101" y="68" width="77" height="54" rx="6" fill="#ffbc6812" stroke="#9e6959" stroke-dasharray="3 4"/>'
 const path=(p,stroke,width,off=0)=>'<polyline points="'+p.map(c=>(x(c)+off)+','+(y(c)+off)).join(' ')+'" fill="none" stroke="'+stroke+'" stroke-linejoin="round" stroke-width="'+width+'"/>'
 for(let c of g.cells)for(let a of c.adj)if(x(c)>x(a)||y(c)>y(a))drawing+=path([c,a],a.old||c.old?'#946239':'#405b7f',5)
 net.paths.forEach((p,j)=>drawing+=path(p,routes[j],2.5,(j-1)*2.4))
 for(let c of g.nodes)drawing+='<path transform="translate('+x(c)+' '+y(c)+')" d="M0 -6L6 0 0 6 -6 0Z" fill="'+(n===c?'#ff3e62':'#11253a')+'" stroke="'+(n===c?'#ffb7b4':'#54ffbf')+'" stroke-width="2"/>'
 for(let c of [...g.inputs,...g.outputs]){
 let col=c.type==='input'?routes[g.inputs.indexOf(c)]:'#53eedb'
 drawing+='<circle cx="'+x(c)+'" cy="'+y(c)+'" r="10" fill="'+col+'"/><text x="'+x(c)+'" y="'+(y(c)+4.5)+'" fill="#081530" text-anchor="middle" font-size="14" font-weight="900">'+c.tag+'</text>'
 }
 return drawing+'</svg><span class="sims">'+g.nodes.map((c,j)=>'<button class="btn '+(n===c?'blocked':'')+'" data-a="iso'+i+(c===n?'x':j)+'">'+(c===n?'× ':'◇ ')+c.name+'</button>').join('')+'</span><span class="simResult">'+g.inputs.map((c,j)=>{
 const old=g.net.paths[j],p=net.paths[j]
 const changed=p.some((a,k)=>old[k]!==a)
 return '<span style="color:'+routes[j]+'">'+c.tag+' → '+p.at(-1).tag+'<b class="'+(changed?'gold':'mut')+'">'+net.d.get(c).toFixed(1)+' s</b></span>'
 }).join('')+'</span>'
}
