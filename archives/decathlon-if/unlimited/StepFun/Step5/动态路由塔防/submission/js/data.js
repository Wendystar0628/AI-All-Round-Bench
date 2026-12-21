(function(global){
'use strict';
const ENTRY_COLORS={A:'#3987e5',B:'#d95926',C:'#199e70'};
const TOWER_TYPES={
  firewall:{name:'防火墙',role:'阻挡 / 节点隔离',cost:90,hp:340,range:2.5,rate:1.0,damage:20,block:2,color:'#55d9ff',icon:'firewall',place:'链路或交换节点',desc:'在链路上拦住有限数量的敌人并还击；部署在节点时隔离节点，同时拦截相邻链路。',upgrade:'阻挡容量 +1，伤害与耐久提高。'},
  honeypot:{name:'蜜罐',role:'诱敌阻挡',cost:65,hp:170,range:3.4,rate:1.1,damage:12,block:1,color:'#f5a3d5',icon:'honeypot',place:'仅链路',desc:'以伪造应答吸引附近会攻塔的地面敌人，替其他设备承担攻击；不会被加密。',upgrade:'二选一：诱饵共振扩大诱敌范围；反制蜜网强化困敌与显形。'},
  gate:{name:'网闸',role:'隔离 / 道路控制',cost:45,hp:430,range:0,rate:0,damage:0,block:0,color:'#ffbe70',icon:'gate',place:'仅交换节点',desc:'低成本隔离节点，切断通行但不攻击。恢复直通前有再次隔离间隔，仍会被敌人破坏。',upgrade:'耐久提高，恢复直通后的冷却缩短。'},
  interceptor:{name:'拦截器',role:'远程 / 朝向',cost:110,hp:200,range:5.6,rate:.82,damage:31,block:0,color:'#9be7ff',icon:'interceptor',place:'仅设备平台',desc:'在朝向决定的扇形区域攻击单个地面或飞行目标。伪装目标显形前无法选中。',upgrade:'二选一：贯穿弹丸攻击一条直线；压制弹丸施加减速。'},
  sandbox:{name:'沙箱',role:'检测 / 范围攻击',cost:120,hp:210,range:3.9,rate:1.25,damage:22,block:0,color:'#a78bfa',icon:'sandbox',place:'仅设备平台',desc:'检测范围内伪装与潜伏目标，使其显形，并对地面敌人造成范围伤害。',upgrade:'检测范围与爆炸范围扩大，伤害提高。'},
  repair:{name:'修复进程',role:'治疗 / 冗余切换',cost:100,hp:190,range:4.2,rate:1,damage:0,block:0,color:'#72e7bd',icon:'repair',place:'仅设备平台',desc:'持续恢复范围内其他受损塔的生命。主动技能为附近友塔提供护盾并解除加密。',upgrade:'治疗速度提高，冗余切换护盾更厚。'}
};
const TOWER_ORDER=['firewall','honeypot','gate','interceptor','sandbox','repair'];
const ENEMY_TYPES={
  worm:{name:'蠕虫',hp:58,speed:1.12,damage:11,rate:1.05,block:1,reward:8,color:'#f0738c',radius:.28,desc:'被阻挡时持续攻击挡路设备。首次经过直通交换节点时复制一名同伴。'},
  flood:{name:'洪泛团',hp:175,speed:.7,damage:30,rate:1.35,block:3,reward:18,color:'#f39a52',radius:.46,desc:'占用三点阻挡容量。会冲向附近被隔离节点，重击网闸或隔离器，打通后继续前进。'},
  trojan:{name:'木马',hp:86,speed:.98,damage:9,rate:1.1,block:1,reward:12,color:'#c99cff',radius:.3,desc:'伪装成正常封装数据包，显形前无法被远程单体攻击选中；被范围攻击消灭时释放载荷。'},
  ransom:{name:'勒索者',hp:105,speed:.82,damage:15,rate:1.5,block:1,reward:16,color:'#ff667e',radius:.34,range:4.7,desc:'远程攻击射程内的塔，包括平台设备，并施加加密；优先攻击蜜罐。'},
  hotspot:{name:'伪热点',hp:62,speed:1.48,damage:0,rate:0,block:0,reward:11,color:'#ffd166',radius:.27,flying:true,desc:'沿无线层由入口直飞出口，不受地面道路与阻挡影响，需要拦截器应对。'},
  shell:{name:'加壳器',hp:135,speed:.78,damage:12,rate:1.2,block:2,reward:17,color:'#69d5c1',radius:.38,shield:75,desc:'为附近同伴提供可被打破的护盾。先处理支援者，还是集中火力前排，是布防取舍。'},
  boss:{name:'Boss',hp:1800,speed:.47,damage:42,rate:1.25,block:6,reward:180,color:'#ff4f78',radius:.75,desc:'地图最终波的特殊威胁，拥有独立阶段与改道能力。'}
};
const BOSSES={
  0:{name:'万傀',title:'僵尸网络集群控制者',hp:1750,speed:.45,color:'#ff5b7f',phase:'洪峰 / 群傀释放',ability:'洪峰重创隔离节点与塔；生命低于 55% 时释放成群蠕虫。'},
  1:{name:'蜃楼',title:'路由欺骗实体',hp:2050,speed:.44,color:'#b47bff',phase:'伪路由 / 路由风暴',ability:'在前方链路制造临时路由黑洞；生命低于 60% 时发动路由风暴，削弱附近塔的护盾。'},
  2:{name:'蛰影',title:'蛰影组织核心威胁',hp:2400,speed:.42,color:'#ff785a',phase:'潜伏 / 提权 / 破坏',ability:'潜伏时需检测才能选中；提权后强化护甲并释放木马；破坏阶段锁死前方运维环。'}
};
const ITEM_TYPES={
  isolate:{name:'应急隔离器',short:'隔离',resource:'intel',cost:20,cooldown:16,color:'#ffbe70',icon:'isolate',range:1.25,desc:'临时隔离一个直通节点。具有耐久与 14 秒有效期，会被敌人冲毁，不产生情报。'},
  downgrade:{name:'协议降级',short:'降级',resource:'intel',cost:15,cooldown:18,color:'#b69cff',icon:'downgrade',range:3.1,desc:'让一片链路临时使用旧协议：地面敌人减速，伪装木马显形，路线会按新的通行速度重新计算。'},
  backup:{name:'备份还原',short:'还原',resource:'compute',cost:55,cooldown:20,color:'#72e7bd',icon:'backup',range:2.4,desc:'恢复范围内一座塔 38% 的最大生命，并解除加密。'}
};
const MAPS=[
 {
  id:0,name:'分段内网',en:'ENTERPRISE',sector:'SECTOR 01',waves:14,theme:'#3987e5',accent:'#55d9ff',difficulty:2,boss:'万傀',
  desc:'办公网段与业务网段通过 DMZ 互联。隔离西边界节点，A 入口折向 DMZ 互联；隔离核心前节点，流量转向两侧外环。',
  entries:{A:{name:'门户网站',pos:[-10,0,-3.5]},B:{name:'邮件网关',pos:[-10,0,3.5]}},
  exits:{X:{name:'核心数据库',pos:[10,0,0]}},
  nodes:[
   {id:'a1',name:'网段交换机 A',p:[-7,0,-3.5],type:'relay'},
   {id:'b1',name:'网段交换机 B',p:[-7,0,3.5],type:'relay'},
   {id:'west',name:'西边界节点',p:[-4,0,-1.7],type:'switch',key:true},
   {id:'south',name:'南边界节点',p:[-4,0,1.7],type:'switch'},
   {id:'dmz',name:'DMZ 互联',p:[0,0,0],type:'switch',key:true},
   {id:'oldN',name:'旧系统北节点',p:[-2.2,0,-4.7],type:'relay'},
   {id:'oldS',name:'旧系统南节点',p:[-2.2,0,4.7],type:'relay'},
   {id:'n1',name:'业务网段北',p:[3,0,-2.2],type:'switch'},
   {id:'s1',name:'业务网段南',p:[3,0,2.2],type:'relay'},
   {id:'coreN',name:'核心前置北',p:[7,0,-1.5],type:'switch',key:true},
   {id:'coreS',name:'核心前置南',p:[7,0,1.5],type:'switch',key:true},
   {id:'outerN',name:'灾备环北',p:[5.4,0,-5.2],type:'relay'},
   {id:'outerS',name:'灾备环南',p:[5.4,0,5.2],type:'relay'}
  ],
  edges:[
   ['A','a1'],['B','b1'],['a1','west'],['a1','oldN'],['oldN','dmz'],['b1','south'],['b1','oldS'],['oldS','dmz'],['west','dmz'],['south','dmz'],
   ['dmz','n1'],['dmz','s1'],['n1','coreN'],['n1','outerN'],['outerN','coreN'],['s1','coreS'],['s1','outerS'],['outerS','coreS'],
   ['coreN','X'],['coreS','X'],['outerN','X'],['outerS','X'],['oldN','outerN','old'],['oldS','outerS','old']
  ],
  platforms:[{id:'p1',p:[-5.4,.72,-6.1]},{id:'p2',p:[.4,.72,-6.2]},{id:'p3',p:[4.6,.72,0]},{id:'p4',p:[.2,.72,6.2]},{id:'p5',p:[7.8,.72,-4.5]},{id:'p6',p:[-7.7,.72,0]}],
  obstacles:[{p:[-5.8,0,0],s:[1.4,1.5,1.2],kind:'rack'},{p:[1.4,0,-3.8],s:[1.3,1.1,1],kind:'rack'},{p:[1.5,0,3.9],s:[1.3,1.2,1],kind:'rack'},{p:[6.4,0,4.4],s:[1.7,.8,1.1],kind:'rack'}],
  props:'enterprise'
 },
 {
  id:1,name:'骨干流域',en:'BACKBONE',sector:'SECTOR 02',waves:15,theme:'#199e70',accent:'#55d9ff',difficulty:3,boss:'蜃楼',
  desc:'互联网、分支专线与云端互联通向双活数据中心。隔离旧专线汇聚节点，C、B 改走另一条骨干，并与 A 重新汇流。',
  entries:{A:{name:'互联网',pos:[-10,0,0]},C:{name:'分支专线',pos:[-9.4,0,-5]},B:{name:'云端互联',pos:[-9.4,0,5]}},
  exits:{X:{name:'数据中心 X',pos:[9.5,0,-3]},Y:{name:'数据中心 Y',pos:[9.5,0,2.35]}},
  nodes:[
   {id:'apub',name:'公网接入',p:[-6.4,0,0],type:'relay'},
   {id:'cn',name:'专线接入 C',p:[-6.2,0,-5],type:'relay'},
   {id:'bs',name:'云端接入 B',p:[-6.2,0,5],type:'relay'},
   {id:'acore',name:'骨干交汇',p:[-2.2,0,0],type:'switch',key:true},
   {id:'oldN',name:'旧专线北',p:[-3.2,0,-3.6],type:'switch'},
   {id:'oldS',name:'旧专线南',p:[-3.2,0,3.6],type:'switch'},
   {id:'hub',name:'旧专线汇聚',p:[-.4,0,0],type:'switch',key:true},
   {id:'midN',name:'北向骨干',p:[3.1,0,-3],type:'switch'},
   {id:'midS',name:'南向骨干',p:[3.1,0,2.35],type:'switch'},
   {id:'xn',name:'X 核心前置',p:[6.5,0,-3],type:'switch'},
   {id:'ys',name:'Y 核心前置',p:[6.5,0,2.35],type:'switch'},
   {id:'cross',name:'双活交换',p:[3.2,0,0],type:'relay'}
  ],
  edges:[
   ['A','apub'],['C','cn'],['B','bs'],['apub','acore'],['apub','oldN'],['cn','oldN'],['bs','oldS'],['oldN','hub'],['oldS','hub'],
   ['acore','hub'],['hub','midN'],['hub','midS'],['acore','midN'],['acore','midS'],['midN','xn'],['midS','ys'],
   ['midN','ys'],['midS','xn'],['xn','X'],['ys','Y'],['midN','cross'],['midS','cross'],['cn','acore'],['bs','acore'],
   ['oldN','midN','old'],['oldS','midS','old']
  ],
  platforms:[{id:'p1',p:[-5.1,.72,2.6]},{id:'p2',p:[-1.7,.72,-6.1]},{id:'p3',p:[1.4,.72,0]},{id:'p4',p:[5.1,.72,-6.1]},{id:'p5',p:[5.1,.72,6.1]},{id:'p6',p:[-7.4,.72,0]},{id:'p7',p:[-1.2,.72,2.6]},{id:'p8',p:[1.2,.72,-2.6]}],
  obstacles:[{p:[-3.9,0,1.8],s:[1.2,1.7,1],kind:'dc'},{p:[1.1,0,-5.2],s:[1.8,.7,1],kind:'stream'},{p:[1.2,0,5.2],s:[1.8,.7,1],kind:'stream'}],
  props:'backbone'
 },
 {
  id:2,name:'气隙深层',en:'AIR-GAPPED OT',sector:'SECTOR 03',waves:16,theme:'#d95926',accent:'#fab219',difficulty:4,boss:'蛰影',
  desc:'运维环绕过中央气隙连通南北，老工控总线构成慢速支路。隔离运维环不同节点，会让入侵在两条狭窄通道间转移。',
  entries:{A:{name:'运维跳板机',pos:[-10,0,-4]},B:{name:'办公网下行',pos:[-10,0,4]},C:{name:'供应商远程维护',pos:[-10,0,0]}},
  exits:{X:{name:'过程控制核心',pos:[9.5,0,-3]},Y:{name:'安全联锁核心',pos:[9.5,0,3]}},
  nodes:[
   {id:'aa',name:'运维接入',p:[-7,0,-4],type:'relay'},
   {id:'bb',name:'办公接入',p:[-7,0,4],type:'relay'},
   {id:'cc',name:'维护接入',p:[-7,0,0],type:'relay'},
   {id:'n1',name:'运维环西北',p:[-4.2,0,-4.8],type:'switch',key:true},
   {id:'n2',name:'运维环气隙北',p:[-1.1,0,-5],type:'switch',key:true},
   {id:'n3',name:'运维环东北',p:[3.1,0,-4.5],type:'switch',key:true},
   {id:'s1',name:'运维环西南',p:[-4.2,0,4.8],type:'switch',key:true},
   {id:'s2',name:'运维环气隙南',p:[-1.1,0,5],type:'switch',key:true},
   {id:'s3',name:'运维环东南',p:[3.1,0,4.5],type:'switch',key:true},
   {id:'centerN',name:'北侧窄通道',p:[-3.2,0,-1.7],type:'switch'},
   {id:'centerS',name:'南侧窄通道',p:[-3.2,0,1.7],type:'relay'},
   {id:'midN',name:'工控总线北',p:[1,0,-2.1],type:'switch'},
   {id:'midS',name:'工控总线南',p:[1,0,2.1],type:'relay'},
   {id:'xpre',name:'X 控制前置',p:[6.4,0,-3],type:'switch'},
   {id:'ypre',name:'Y 控制前置',p:[6.4,0,3],type:'switch'}
  ],
  edges:[
   ['A','aa'],['B','bb'],['C','cc'],['aa','n1'],['aa','centerN'],['bb','s1'],['bb','centerS'],['n1','n2'],['n2','n3'],['n3','xpre'],['xpre','X'],
   ['bb','s1'],['s1','s2'],['s2','s3'],['s3','ypre'],['ypre','Y'],
   ['cc','centerN'],['cc','centerS'],['centerN','midN'],['centerS','midS'],['midN','xpre'],['midS','ypre'],
   ['n1','centerN'],['n2','midN'],['s1','centerS'],['s2','midS'],['n3','ypre'],['s3','xpre'],['xpre','Y'],['ypre','X'],
   ['cc','midN','old'],['cc','midS','old']
  ],
  platforms:[{id:'p1',p:[-6,.72,0]},{id:'p2',p:[-2.7,.72,-2.9]},{id:'p3',p:[-2.7,.72,2.9]},{id:'p4',p:[3.8,.72,0]},{id:'p5',p:[.1,.72,6.1]},{id:'p6',p:[7.6,.72,0]}],
  obstacles:[{p:[0,0,0],s:[4.1,1.4,3.2],kind:'airgap'},{p:[4.9,0,-5.5],s:[1.2,1.5,1.1],kind:'plant'},{p:[4.9,0,5.5],s:[1.2,1.5,1.1],kind:'plant'},{p:[-5.4,0,6.2],s:[2,.7,1],kind:'plant'}],
  props:'industrial'
 }
];
function edgeKey(a,b){return a<b?a+'|'+b:b+'|'+a;}
function buildMapRuntime(index){
  const src=MAPS[index], nodes={}, edges=[];
  for(const [id,e] of Object.entries(src.entries))nodes[id]={id,p:e.pos,type:'entry',name:e.name,entry:id};
  for(const [id,e] of Object.entries(src.exits))nodes[id]={id,p:e.pos,type:'exit',name:e.name,exit:id};
  for(const n of src.nodes)nodes[n.id]={...n,isolated:false,lock:0,blackhole:0,tower:null,isolator:null,bypassLock:0};
  for(const e of src.edges){const [a,b,old]=e;edges.push({a,b,old:!!old,key:edgeKey(a,b),downgrade:0,blackhole:0});}
  return {...src,nodes,edges,platforms:src.platforms.map(p=>({...p,tower:null})),entryList:Object.keys(src.entries),exitList:Object.keys(src.exits)};
}
function wavePlan(mapIndex,wave){
  const intro={
   0:{trojan:3,flood:5,ransom:7,hotspot:9,shell:11},
   1:{trojan:2,flood:4,hotspot:6,ransom:8,shell:10},
   2:{flood:3,trojan:4,ransom:6,hotspot:8,shell:10}
  }[mapIndex];
  const w={groups:[],rewardCompute:34+wave*4,rewardIntel:9+Math.floor(wave/2),label:''};
  if(wave===MAPS[mapIndex].waves){
    const entries=Object.keys(MAPS[mapIndex].entries);
    w.groups.push({t:0,entry:entries[0],type:'boss',count:1,interval:1});
    for(let i=1;i<entries.length;i++)w.groups.push({t:2+i,entry:entries[i],type:wave>10?'shell':'worm',count:5,interval:.75});
    w.rewardCompute=100;w.rewardIntel=35;w.label='BOSS // '+BOSSES[mapIndex].name;return w;
  }
  const entries=Object.keys(MAPS[mapIndex].entries);
  const baseCount=4+Math.floor(wave*.5);
  w.groups.push({t:0,entry:entries[wave%entries.length],type:'worm',count:baseCount,interval:Math.max(.38,.72-wave*.015)});
  if(wave>=2)w.groups.push({t:2.4,entry:entries[(wave+1)%entries.length],type:'worm',count:Math.max(2,baseCount-2),interval:.62});
  if(wave>=intro.trojan)w.groups.push({t:4.1,entry:entries[(wave+2)%entries.length],type:'trojan',count:2+Math.floor(wave/4),interval:.9});
  if(wave>=intro.flood)w.groups.push({t:5.5,entry:entries[wave%entries.length],type:'flood',count:1+Math.floor(wave/6),interval:1.5});
  if(wave>=intro.ransom)w.groups.push({t:6.4,entry:entries[(wave+1)%entries.length],type:'ransom',count:1+Math.floor(wave/7),interval:1.25});
  if(wave>=intro.hotspot)w.groups.push({t:3.2,entry:entries[(wave+2)%entries.length],type:'hotspot',count:2+Math.floor(wave/6),interval:.8});
  if(wave>=intro.shell)w.groups.push({t:7.1,entry:entries[wave%entries.length],type:'shell',count:1+Math.floor(wave/8),interval:1.4});
  const peak=mapIndex===1?8:mapIndex===2?9:0;
  if(wave===peak){
    w.groups=[];
    entries.forEach((e,i)=>w.groups.push({t:i*.5,entry:e,type:i===1?'flood':'worm',count:10,interval:.43}));
    w.groups.push({t:5,entry:entries[0],type:'hotspot',count:4,interval:.65});
    w.label='洪峰 // 三入口同时涌入';
  }else w.label=wave<3?'侦察流量':'复合威胁';
  return w;
}
const HANDBOOK_SYSTEMS=[
 {name:'交换与改道',tag:'ROUTING',icon:'route',desc:'隔离交换节点会截断道路。所有入口与场上地面敌人会同步重新寻路；任何导致入口或敌人无路可走的操作都会被拒绝且不消耗资源。',lines:['虚线为预览路线，实线为当前路线','节点恢复直通后有 4 秒再次隔离间隔（Lv.2 网闸为 2.5 秒）','Boss 黑洞与锁死段同样触发路由收敛']},
 {name:'阻挡与容量',tag:'BLOCKING',icon:'shield',desc:'防火墙与蜜罐在链路上拦住有限数量的敌人。阻挡不会改变道路通行状态；超过容量的敌人继续前进。',lines:['蠕虫 1 容量 / 洪泛团 3 容量 / 加壳器 2 容量','被阻挡的攻塔敌人持续攻击挡路设备','节点上的网闸与防火墙会承受洪泛团冲击']},
 {name:'检测与显形',tag:'DETECTION',icon:'eye',desc:'木马与潜伏状态的蛰影会伪装成正常数据。沙箱、旧链路与阻挡可使其显形，显形后才能被远程单体攻击选中。',lines:['范围伤害仍可命中伪装目标','未显形木马被范围消灭时释放载荷','协议降级可让一片链路临时产生旧协议效果']},
 {name:'护盾与加密',tag:'STATUS',icon:'lock',desc:'护盾优先吸收伤害。加密使塔停止攻击、治疗与释放技能，但不解除阻挡或节点隔离。',lines:['加壳器为同伴提供护盾','勒索者与 Boss 可施加加密','修复进程的冗余切换可解除加密并提供护盾']},
 {name:'资源与取舍',tag:'ECONOMY',icon:'cpu',desc:'算力用于部署、升级与备份还原；情报用于隔离节点、升级分支与情报道具。两种资源不能互换。',lines:['消灭敌人回收算力，重点威胁提供情报','持续守住隔离节点会获得情报','撤下塔返还 55% 算力，被摧毁不退款']},
 {name:'地形与平台',tag:'TERRAIN',icon:'route',desc:'链路承载地面交通；设备平台高于链路，仅供远程与支援设备部署；障碍不可通行。旧链路减速并显形木马。',lines:['防火墙可部署在链路或交换节点','蜜罐仅链路 / 网闸仅节点 / 拦截器、沙箱、修复仅平台','交换节点隔离后阻断通行，恢复直通有再次隔离间隔']},
 {name:'镜头与快捷键',tag:'CONTROLS',icon:'target',desc:'中键拖动环绕，Shift + 中键平移，滚轮缩放。左键只用于点选和拖放部署。',lines:['空格暂停 / 1 / 2 / 3 调速','Q / W / E 选择情报道具','Esc 取消当前操作或关闭面板','H 手册 / R 回到默认视角']}
];
global.DATA={ENTRY_COLORS,TOWER_TYPES,TOWER_ORDER,ENEMY_TYPES,BOSSES,ITEM_TYPES,MAPS,buildMapRuntime,wavePlan,HANDBOOK_SYSTEMS};
})(window);
