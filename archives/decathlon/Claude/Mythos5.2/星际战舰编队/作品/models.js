(function (tideline) {
'use strict';
const {Blocks, HullBlocks, material, mix, random, clamp} = tideline;

const M = {
  pearl:material('a9c9de',0,.34), chalk:material('d2e6f2',0,.35), bone:material('89a7c1',0,.47),
  clay:material('917161',0,.46), copper:material('b59477',0,.31), sand:material('728ba3',0,.50),
  navy:material('20334c',0,.50), dark:material('142238',0,.60), ink:material('0a1728',0,.70),
  steel:material('546d88',0,.40), titanium:material('97adbf',0,.34), blue:material('325673',0,.43),
  petrol:material('244450',0,.38), enamel:material('789aba',0,.37), frost:material('bdd9ec',0,.30),
  haze:material('98b6cf',0,.39), pin:material('526c83',0,.23), panel:material('1c354e',.10,.21),
  glass:material('24496a',.14,.19), blackGlass:material('112439',.12,.17),
  teal:material('49a3d1',.91,.42), aqua:material('91ceed',1.68,.32), white:material('d6edff',2.75,.27),
  signal:material('b4def9',.68,.28),
  fleetDark:material('161b22',0,.52,0,.15), fleetRoot:material('282e35',0,.47,0,.26),
  fleetShadow:material('38424c',0,.42,0,.38), fleetPlate:material('416780',0,.38,0,.43),
  fleetShell:material('597e96',0,.35,0,.51), fleetCap:material('7192a3',0,.31,0,.59),
  fleetSilver:material('a3acae',0,.29,0,.78), fleetGlass:material('22354a',.14,.21,0,.67),
  satinShade:material('5c666c',0,.39,0,.61), satin:material('879397',0,.34,0,.74),
  brassDark:material('7d664b',0,.41,0,.50), brass:material('b0945d',0,.34,0,.79),
  fleetEdge:material('5fadde',.93,.29), fleetSignal:material('a4d9ef',.92,.27),
  patinated:material('977b54',0,.36,0,.64),
  amber:material('f3a154',1.95,.41), gold:material('ffcf84',3.8,.31), dullGold:material('b96a37',.66,.45),
  red:material('ed674e',1.5,.44),
  rock:[material('635866',0,.89),material('786a72',0,.84),material('514c5b',0,.93),
        material('9c817a',0,.82),material('463d49',0,.96),material('513143',0,.92,.46),
        material('755457',0,.83,1),material('452d3b',0,.9,.75)]
};
const V = {
  flagNozzles: [[-132,-9,-518,15],[-87,-12,-546,18],[-44,-23,-555,20],[0,-35,-562,22],
    [44,-23,-555,20],[87,-12,-546,18],[132,-9,-518,15]],
  flagMuzzle:[0,8,538],
  pulseMounts:[[-94,36,218],[94,36,218],[-132,44,81],[132,44,81],[-152,53,-11],[152,53,-11],
    [-151,63,-121],[151,63,-121],[-158,56,-279],[158,56,-279]],
  guardNozzles:[[-19,-4,-79,6],[0,-8,-88,8],[19,-4,-79,6]],
  guardMounts:[[-20,16,32],[20,16,32],[-28,18,-37],[28,18,-37]],
  vanguardNozzles:[[-16,-3,-83,5],[16,-3,-83,5],[0,-8,-90,6]],
  rackMouths:[[-32,7,59],[-27,7,60],[-22,7,61],[22,7,61],[27,7,60],[32,7,59]],
  shuttleNozzles:[[-3,0,-13,1.3],[3,0,-13,1.3]]
};
function side(b, s, x0,y0,z0,x1,y1,z1,m,k=1) {
  if(s>0) b.box(x0,y0,z0,x1,y1,z1,m,k);
  else b.box(-x1,y0,z0,-x0,y1,z1,m,k);
}
// Clipped corners consist of integer rows with matching runs merged.
function gate(b,x,y,z,hx,hy,depth,wall,clip,mat) {
  let previous, start=-hy;
  function submit(yy,row,lo) {
    if(!row) return;
    const [outer,inner]=row;
    if(inner>0){
      b.box(x-outer,y+lo,z,x-inner,y+yy,z+depth,mat);
      b.box(x+inner,y+lo,z,x+outer,y+yy,z+depth,mat);
    }else b.box(x-outer,y+lo,z,x+outer,y+yy,z+depth,mat);
  }
  for(let j=-hy;j<hy;j++){
    const dist=hy-Math.max(j,-j-1)-1;
    const outer=hx-Math.max(0,clip-dist);
    const inner=dist<wall?0:Math.max(0,Math.min(outer-1,hx-wall-Math.max(0,clip-wall/2-(dist-wall))));
    const row=[outer,Math.round(inner)];
    if(!previous || previous[0]!==row[0] || previous[1]!==row[1]){
      submit(j,previous,start); start=j; previous=row;
    }
  }
  submit(hy,previous,start);
}
function cutBox(b, bounds, hole, mat, tone=1) {
  const [x,y,z,X,Y,Z]=bounds;
  const [a,c,e,A,C,E]=hole;
  const l=Math.max(x,a), h=Math.min(X,A), j=Math.max(y,c), k=Math.min(Y,C);
  const n=Math.max(z,e), p=Math.min(Z,E);
  if(l>=h || j>=k || n>=p) { b.box(...bounds,mat,tone); return; }
  b.box(x,y,z,l,Y,Z,mat,tone); b.box(h,y,z,X,Y,Z,mat,tone);
  b.box(l,y,z,h,j,Z,mat,tone); b.box(l,k,z,h,Y,Z,mat,tone);
  b.box(l,j,z,h,k,n,mat,tone); b.box(l,j,p,h,k,Z,mat,tone);
}
const DIGITS = {
  '0':['111','101','101','101','111'], '1':['010','110','010','010','111'],
  '2':['111','001','111','100','111'], '3':['111','001','111','001','111'],
  '4':['101','101','111','001','001'], '5':['111','100','111','001','111'],
  '6':['111','100','111','101','111'], '7':['111','001','010','010','010'],
  '8':['111','101','111','101','111'], '9':['111','101','111','001','111']
};
function digits(b,label,x,y,z,sz,dir,mat) {
  for(let i=0;i<label.length;i++) for(let r=0;r<5;r++) for(let c=0;c<3;c++) {
    if(DIGITS[label[i]][r][c]==='0') continue;
    const u=(i*4+c)*sz, v=(4-r)*sz;
    if(dir==='z') b.box(x+u,y+v,z,x+u+sz,y+v+sz,z+1,mat);
    if(dir==='y') b.box(x+u,y,z+v,x+u+sz,y+1,z+v+sz,mat);
    if(dir==='x') {
      const lane=(label.length*4-2)*sz-u;
      b.box(x,y+v,z+lane,x+1,y+v+sz,z+lane+sz,mat);
    }
  }
}
function engine(b,x,y,z,r,heavy=false) {
  const h=Math.round(r*.82);
  gate(b,x,y,z,r+7,h+5,12,Math.max(3,Math.round(r*.21)),Math.round(r*.42),M.fleetRoot);
  gate(b,x,y,z-3,r+4,h+3,4,2,Math.round(r*.36),heavy?M.brass:M.satinShade);
  gate(b,x,y,z-5,r+2,h+2,2,2,Math.round(r*.32),M.fleetSilver);
  gate(b,x,y,z+3,r,h,14,Math.max(2,Math.round(r*.19)),Math.round(r*.33),M.dark);
  gate(b,x,y,z+11,r-2,h-1,3,2,Math.round(r*.28),M.teal);
  gate(b,x,y,z+16,r-3,h-2,4,2,Math.round(r*.24),M.aqua);
  const a=Math.max(2,Math.round(r*.51)), c=Math.max(2,Math.round(r*.47));
  b.box(x-a,y-c,z+24,x+a,y+c,z+29,M.teal);
  if(heavy) {
    for(let j=-1;j<=1;j++){
      b.box(x+j*5-1,y-c+1,z+21,x+j*5+1,y+c-1,z+24,M.white);
    }
    b.box(x-r-5,y-2,z-7,x-r-3,y+2,z+7,M.aqua);
    b.box(x+r+3,y-2,z-7,x+r+5,y+2,z+7,M.aqua);
  }
}
function pulseBase(b,x,y,z) {
  loft(b,[
    [z-15,x,y-5,6,3,5],[z-7,x,y-4,11,6,7],[z+5,x,y-4,12,6,7],
    [z+12,x,y-5,8,4,6],[z+16,x,y-6,3,3,4]
  ],PLATE_SECTION,STEEL_COAT,{step:2,row:2});
  b.box(x-8,y+1,z-7,x+8,y+5,z+7,M.fleetRoot);
  for(const s of [-1,1]) b.box(x+s*8-1,y,z-4,x+s*8+1,y+3,z+6,M.patinated);
}
// Each station specifies z, center x and y, half beam, and the rise and drop of the section.
const BODY_SECTION=[
  [-1,.14],[-.86,.43],[-.64,.69],[-.38,.91],[-.11,1],
  [.13,1],[.37,.92],[.61,.75],[.83,.49],[1,.15]
];
const FIN_SECTION=[
  [-1,.16],[-.83,.45],[-.56,.74],[-.24,.93],[.06,1],
  [.30,.96],[.57,.80],[.81,.56],[1,.20]
];
const PLATE_SECTION=[[-1,.24],[-.64,.66],[-.20,.92],[.20,1],[.64,.81],[1,.32]];

function loftStation(z, keys) {
  const next=keys.findIndex((k,j)=>j>0&&k[0]>=z);
  const i=next<0?keys.length-2:next-1;
  const a=keys[i], b=keys[i+1], p=keys[i-1], q=keys[i+2];
  const span=b[0]-a[0], t=clamp((z-a[0])/span), t2=t*t, t3=t2*t;
  function tangent(left,right) {
    return left*right<=0?0:2*left*right/(left+right);
  }
  return a.slice(1).map((v,k)=>{
    const j=k+1, w=b[j], rise=(w-v)/span;
    const before=p?(v-p[j])/(a[0]-p[0]):rise;
    const after=q?(q[j]-w)/(q[0]-b[0]):rise;
    const m=span*tangent(before,rise), n=span*tangent(rise,after);
    return (2*t3-3*t2+1)*v+(t3-2*t2+t)*m+(-2*t3+3*t2)*w+(t3-t2)*n;
  });
}

function loft(b,stations,section,coat,{sign=0,step=4,row=5,hole}={}) {
  const sink=b instanceof HullBlocks?b.curved:b;
  if(sink!==b){step=1; row=1;}
  for(let z=stations[0][0];z<stations.at(-1)[0];z+=step){
    const Z=Math.min(z+step,stations.at(-1)[0]);
    const at=(z+Z)*.5, [cx,cy,width,up,down]=loftStation(at,stations);
    const level=t=>cy+t*(t<0?down:up);
    const tone=.97+.046*Math.sin(at*.038)+.018*Math.sin(at*.097+2);
    for(let i=0;i<section.length-1;i++){
      const [y,w]=section[i], [Y,W]=section[i+1];
      const from=Math.round(level(y)), to=Math.round(level(Y)), span=to-from;
      const mat=typeof coat==='function'?coat(i,at):coat[Math.min(i,coat.length-1)];
      for(let a=from;a<to;a+=row){
        const top=Math.min(a+row,to);
        const r=Math.max(1,Math.round(width*mix(w,W,((a+top)*.5-from)/span)));
        const x=Math.round(cx), lo=sign<0?-x-r:x-r, hi=sign<0?-x+r:x+r;
        if(hole) cutBox(sink,[lo,a,z,hi,top,Z],hole,mat,tone);
        else sink.box(lo,a,z,hi,top,Z,mat,tone);
      }
    }
  }
}

const KEEL_COAT=[M.fleetDark,M.fleetDark,M.fleetRoot,M.fleetRoot,M.fleetShadow,M.fleetShadow,
  M.fleetPlate,M.fleetShell,M.fleetPlate];
const BLADE_COAT=[M.fleetDark,M.fleetShadow,M.fleetPlate,M.fleetShell,M.fleetCap];
const STEEL_COAT=[M.fleetDark,M.fleetRoot,M.satinShade,M.satin,M.fleetSilver];
const ENGINE_CAP=[M.fleetDark,M.fleetRoot,M.satinShade,M.brassDark,M.brass];

function rimRow(section,y,cy,up,down,w,row) {
  const level=v=>Math.round(cy+v*(v<0?down:up));
  for(let i=1;i<section.length;i++){
    const start=level(section[i-1][0]), end=level(section[i][0]);
    if(y<start || y>=end) continue;
    const slice=start+Math.floor((y-start)/row)*row;
    const t=((slice+Math.min(slice+row,end))*.5-start)/(end-start);
    return Math.max(1,Math.round(w*mix(section[i-1][1],section[i][1],t)));
  }
  return Math.max(1,Math.round(w*section.at(-1)[1]));
}

// Narrow standing seams follow the bevels on either face of a swept plate.
function hullRim(b,stations,section,s,from,to,level,mat,{inboard=false,thick=2,step=3,row=4}={}) {
  if(b instanceof HullBlocks){step=1; row=1;}
  const start=stations[0][0], first=start+Math.floor((from-start)/step)*step;
  for(let z=first;z<to;z+=step){
    const Z=Math.min(z+step,stations.at(-1)[0]), at=(z+Z)*.5;
    const [cx,cy,w,up,down]=loftStation(at,stations);
    const h=typeof level==='function'?level(clamp((at-from)/(to-from))):level;
    const y=Math.round(cy+h*(h<0?down:up));
    const x=Math.round(cx)+(inboard?-1:1)*rimRow(section,y,cy,up,down,w,row);
    side(b,s,x-(inboard?2:3),y,Math.max(from,z),x+(inboard?3:2),y+thick,Math.min(to,Z),mat);
  }
}
function armorPatch(b,s,base,shape,finish=BLADE_COAT){
  const contour=shape.map(([z,offset,span,raise])=>{
    const [x,y,w,top]=loftStation(z,base);
    return [z,x+offset*w,y+top*.81,span,raise,Math.max(3,top*.25)];
  });
  loft(b,contour,PLATE_SECTION,finish,{sign:s,step:3,row:3});
}

const FLAG_KEEL=[
  [-548,0,-24,50,28,35],[-515,0,-18,68,40,47],[-454,0,-12,81,52,63],
  [-363,0,-9,93,65,77],[-285,0,-3,96,81,88],[-206,0,0,101,96,101],
  [-126,0,1,108,107,105],[-43,0,0,108,101,101],[63,0,-1,91,81,83],
  [140,0,-4,69,59,63],[206,0,-7,50,41,44],[274,0,-9,29,28,28],[344,0,-12,12,11,14]
];
const FLAG_FORK=[
  [-514,132,-11,16,14,16],[-479,146,-10,25,22,25],[-413,158,-4,30,33,35],
  [-350,165,-1,33,38,42],[-287,161,2,39,44,49],[-221,151,6,46,47,56],
  [-145,151,14,49,45,54],[-92,152,17,47,36,50],[-43,153,18,44,29,43],
  [16,146,13,44,29,39],[82,132,9,42,31,35],[144,110,7,39,31,32],
  [204,97,7,33,27,30],[266,89,6,27,24,27],[339,78,5,22,22,22],
  [413,66,7,17,19,16],[476,55,10,12,17,13],[525,51,14,8,12,9],[563,54,21,1,2,3]
];

function flagshipEngineBeds(b){
  for(const [x,y,z,r] of V.flagNozzles){
    const endX=x===0?0:x*.89, up=r+7,low=r+6;
    const bed=[
      [z+6,x,y,r+7,up,low],[z+30,x,y+1,r+9,up+3,low+3],
      [z+66,x*.96,y+7,r+8,up+9,low+7],
      [z+103,endX,y+12,r+4,up+13,low+4],
      [z+146,endX,y+17,r-4,r+3,r]
    ];
    loft(b,bed,FIN_SECTION,KEEL_COAT,{step:4,row:4});
    engine(b,x,y,z,r,true);
    for(const s of [-1,1]){
      const flank=x+s*(r+5);
      b.box(flank-1,y-4,z+8,flank+1,y-1,z+16,M.fleetSilver);
      b.box(flank-1,y+1,z+10,flank+1,y+3,z+27,M.brass);
    }
  }
}
function flagshipBridge(b){
  const bridge=[
    [-307,0,62,13,9,15],[-249,0,76,41,17,21],[-181,0,88,52,25,24],
    [-118,0,96,49,27,24],[-58,0,89,46,26,20],[8,0,80,37,20,20],[76,0,67,14,10,14]
  ];
  loft(b,bridge,BODY_SECTION,[M.fleetDark,M.fleetRoot,M.fleetRoot,M.fleetShadow,M.fleetGlass,M.fleetGlass,
    M.fleetPlate,M.fleetCap,M.fleetPlate],{step:3,row:4});
  loft(b,[
    [-217,0,104,11,6,15],[-173,0,113,23,12,15],[-127,0,118,32,14,15],
    [-82,0,113,31,12,14],[-34,0,102,25,9,16],[8,0,91,12,5,9]
  ],PLATE_SECTION,STEEL_COAT,{step:3,row:3});
  for(const s of [-1,1]){
    // The flight deck windows follow a single swept brow.
    hullRim(b,bridge,BODY_SECTION,s,-166,13,.23,M.fleetGlass,{thick:5});
    hullRim(b,bridge,BODY_SECTION,s,-141,-3,.29,M.fleetEdge,{thick:1});
    for(const z of [-156,-142,-128,-111,-94,-76,-57,-38,-22]){
      const [,y,w,top,bottom]=loftStation(z,bridge), h=Math.round(y+top*.23);
      const x=rimRow(BODY_SECTION,h,y,top,bottom,w,1);
      side(b,s,x-2,h,z,x+3,h+3,z+5,M.fleetSignal);
    }
    side(b,s,16,124,-162,23,133,-143,M.fleetShadow);
    side(b,s,18,132,-158,22,144,-151,M.fleetSilver);
    side(b,s,20,141,-153,30,143,-151,M.fleetPlate);
    side(b,s,28,142,-153,31,144,-150,s>0?M.red:M.aqua);
  }
  b.box(-16,130,-116,16,132,-94,M.fleetPlate);
  b.box(-15,132,-114,15,133,-96,M.fleetShadow);
  digits(b,'07',-13,133,-112,3,'y',M.fleetSilver);
}
function launchGallery(b){
  b.box(59,-31,-233,62,33,-87,M.fleetDark);
  b.box(61,-34,-231,178,-30,-91,M.fleetShadow);
  b.box(61,31,-233,179,34,-87,M.fleetRoot);
  const transverse={box:(z,y,x,Z,Y,X,mat)=>b.box(x,y,z,X,Y,Z,mat)};
  gate(transverse,-162,-1,65,60,28,5,5,11,M.fleetPlate);
  gate(transverse,-162,-1,71,56,26,3,2,10,M.fleetEdge);
  gate(transverse,-162,-1,83,62,29,9,6,13,M.fleetShadow);
  b.box(63,19,-200,87,22,-193,M.fleetCap);
  b.box(64,17,-197,84,18,-195,M.fleetSignal);
  b.box(62,-28,-192,97,-25,-171,M.fleetPlate);
  b.box(65,-25,-188,93,-24,-187,M.fleetEdge);
  b.box(62,-23,-124,73,17,-118,M.patinated);
  for(let z=-231;z<-89;z+=3){
    const edge=Math.min((z+231)/27,(-89-z)/26,1);
    const x=172+Math.round(12*Math.max(0,edge)), Z=Math.min(-89,z+3);
    b.box(169,-39+Math.round(5*edge),z,x+7,-29,Z,M.fleetPlate);
    b.box(170,-29,z,x+2,-27,Z,M.fleetCap);
    b.box(x,-31,z,x+4,-30,Z,M.fleetSilver);
    b.box(167,31,z,x+4,37+Math.round(5*edge),Z,M.fleetShadow);
    b.box(x-1,31,z,x+2,33,Z,M.fleetEdge);
  }
  for(const [z,length] of [[-234,6],[-96,7]]){
    b.box(150,-31,z,185,34,z+length,M.fleetShadow);
    b.box(179,-26,z,190,28,z+length-2,M.satinShade);
    b.box(188,-21,z+1,191,16,z+3,M.brass);
    b.box(187,19,z+1,191,22,z+3,M.fleetSignal);
  }
  for(const z of [-216,-182,-111]){
    b.box(87,-28,z,115,31,z+5,M.fleetRoot);
    b.box(96,23,z,163,30,z+5,M.fleetPlate);
    b.box(99,22,z+1,151,23,z+3,M.fleetEdge);
    b.box(87,-29,z+10,165,-28,z+12,M.fleetSignal);
  }
  for(const z of [-197,-124]) {
    b.box(130,-29,z,173,-28,z+3,M.patinated);
    b.box(157,-28,z+4,177,-27,z+5,M.fleetEdge);
  }
  b.box(186,-48,-201,189,-38,-166,M.fleetShadow);
  digits(b,'07',189,-46,-190,2,'x',M.fleetSilver);
}
function spinalGun(b){
  const barrel=[
    [113,0,-8,52,29,32],[176,0,-4,44,28,30],[248,0,-4,35,26,24],
    [368,0,-2,29,21,21],[451,0,1,27,22,20],[494,0,4,29,21,18]
  ];
  loft(b,barrel,BODY_SECTION,[M.fleetDark,M.fleetDark,M.fleetRoot,M.fleetRoot,M.fleetShadow,
    M.fleetPlate,M.fleetShadow,M.fleetPlate,M.fleetRoot],{step:3,row:4});
  for(const s of [-1,1]){
    hullRim(b,barrel,BODY_SECTION,s,178,486,.51,M.fleetCap,{thick:2});
    for(const [z,length] of [[243,12],[264,16],[290,22],[325,20],[359,18],[390,19],[423,17],[454,17]]){
      side(b,s,14,18,z-2,22,21,z+length+2,M.fleetDark);
      side(b,s,15,20,z,21,23,z+length,M.patinated);
      side(b,s,17,23,z+2,19,24,z+length-2,M.dullGold);
      side(b,s,16,21,z,17,22,z+length,M.fleetSilver);
    }
  }
  gate(b,0,8,450,34,24,21,6,11,M.fleetShadow);
  gate(b,0,8,470,35,25,13,7,11,M.fleetPlate);
  gate(b,0,8,481,32,24,26,6,11,M.fleetPlate);
  gate(b,0,8,501,29,21,27,5,9,M.fleetRoot);
  gate(b,0,8,521,28,21,17,5,8,M.fleetShadow);
  gate(b,0,8,529,28,21,3,3,8,M.satin);
  gate(b,0,8,533,28,20,4,3,7,M.brass);
  gate(b,0,8,523,22,15,7,2,7,M.dullGold);
  gate(b,0,8,508,19,13,8,2,6,M.amber);
  b.box(-13,-3,489,13,19,496,M.dullGold);
  b.box(-9,0,496,9,17,498,M.gold);
}
function buildFlagship(r) {
  const b=new HullBlocks();
  const opening=[59,-32,-232,212,32,-89];
  loft(b,FLAG_KEEL,BODY_SECTION,KEEL_COAT,{step:4,row:5,hole:opening});

  for(const s of [-1,1]){
    const forkCoat=(i,z)=>{
      if(i<3) return z<-300?M.fleetDark:M.fleetRoot;
      if(i===3) return z>240?M.fleetShadow:M.fleetDark;
      if(i===4) return z>116?M.fleetPlate:M.fleetShadow;
      if(i===5) return z<-354?M.fleetRoot:z<-280?M.satinShade:z<-92?M.fleetPlate:M.fleetShell;
      if(i===6) return z<-339?M.fleetPlate:z<-118?M.fleetShell:z<197?M.fleetPlate:M.fleetShell;
      return z>186?M.fleetCap:M.fleetShell;
    };
    loft(b,FLAG_FORK,FIN_SECTION,forkCoat,{sign:s,step:3,row:4,hole:s>0?opening:null});

    // Three separated root braces expose the rear channels and their inner ribs.
    for(const [z,y,span] of [[-455,-15,19],[-364,-8,25],[-277,17,31],[-83,36,22]]){
      loft(b,[
        [z-34,93,y,13,8,6],[z-13,114,y+3,28,14,11],
        [z+5,120,y+5,span+13,16,15],[z+27,108,y+9,27,9,7],[z+44,94,y+11,10,5,5]
      ],PLATE_SECTION,KEEL_COAT,{sign:s,step:4,row:4,hole:s>0?opening:null});
    }
    loft(b,[[-285,93,-44,13,10,11],[-212,117,-53,28,12,23],[-123,123,-49,33,14,24],
      [-48,113,-37,26,13,19],[32,92,-29,16,9,10],[92,72,-31,5,7,6]],
      FIN_SECTION,[M.fleetDark,M.fleetDark,M.fleetShadow,M.fleetShadow,M.fleetRoot,
        M.fleetRoot,M.fleetPlate,M.fleetCap],{sign:s,step:4,row:4});
    loft(b,[[-102,72,38,6,7,18],[-72,102,40,22,15,16],[8,113,33,26,17,14],
      [78,95,30,24,12,13],[135,79,25,14,10,11],[178,69,18,7,4,6]],
      PLATE_SECTION,[M.fleetDark,M.fleetRoot,M.fleetShadow,M.fleetPlate,M.fleetCap],{sign:s,step:3,row:4});

    // These plates have different footprints and overlap in the direction of travel.
    armorPatch(b,s,FLAG_FORK,[[-478,-.12,4,3],[-426,-.08,14,6],[-379,.12,22,7],[-319,.19,21,9],[-279,.28,6,4]],ENGINE_CAP);
    armorPatch(b,s,FLAG_FORK,[[-323,-.23,4,4],[-275,-.33,19,9],[-215,-.31,28,10],[-173,-.12,31,10],
      [-125,.05,20,7],[-99,.21,3,3]],STEEL_COAT);
    armorPatch(b,s,FLAG_FORK,[[-114,-.18,5,4],[-71,-.03,24,7],[-23,.19,30,8],[41,.14,27,7],
      [95,.04,23,8],[139,-.16,13,5],[175,-.22,3,3]]);
    armorPatch(b,s,FLAG_FORK,[[103,.27,4,3],[155,.29,13,6],[216,.28,18,6],[274,.24,13,5],[310,.12,3,2]],STEEL_COAT);
    armorPatch(b,s,FLAG_FORK,[[243,-.3,3,3],[300,-.32,12,5],[378,-.24,12,5],[447,-.04,10,5],
      [513,.06,6,4],[548,.10,3,2]]);
    armorPatch(b,s,FLAG_KEEL,[[-405,.14,8,4],[-328,.29,17,6],[-242,.37,20,7],[-194,.42,12,4],[-151,.36,4,3]]);
    armorPatch(b,s,FLAG_KEEL,[[-66,.21,7,3],[-33,.30,12,6],[21,.42,19,8],[77,.51,15,7],[132,.57,10,5],[181,.52,2,2]]);

    hullRim(b,FLAG_FORK,FIN_SECTION,s,-450,-365,q=>-.31+.18*q,M.fleetCap);
    hullRim(b,FLAG_FORK,FIN_SECTION,s,-393,-293,q=>.11-.24*q,M.brass);
    hullRim(b,FLAG_FORK,FIN_SECTION,s,-77,114,q=>-.33+.28*q,M.fleetEdge);
    hullRim(b,FLAG_FORK,FIN_SECTION,s,156,317,q=>.24-.36*q,M.fleetCap);
    hullRim(b,FLAG_FORK,FIN_SECTION,s,202,528,q=>.12+.20*q,M.fleetEdge,{inboard:true,thick:1});
    hullRim(b,FLAG_FORK,FIN_SECTION,s,377,543,q=>.36+.22*q,M.brass,{thick:1});
    if(s<0) hullRim(b,FLAG_FORK,FIN_SECTION,s,-211,-115,q=>.18+.12*q,M.fleetSilver);
    for(const [z,count] of [[-426,5],[-350,3],[-302,4]]){
      for(let i=0;i<count;i++){
        const p=z+i*7, [x,y,w,,down]=loftStation(p,FLAG_FORK);
        const height=Math.round(y-.34*down);
        const edge=Math.round(x+w*.96);
        for(let k=0;k<6;k++){
          side(b,s,edge-4,height+k*3,p+k,edge+1,height+k*3+2,p+k+2,i===0?M.brass:M.fleetRoot);
        }
      }
    }
    for(const z of [-55,-32,16,58,93]){
      const [x,y,w,up]=loftStation(z,FLAG_FORK);
      const center=Math.round(x+w*.78), level=Math.round(y+up*.53);
      side(b,s,center-6,level,z,center+3,level+3,z+6,M.fleetShadow);
      side(b,s,center-4,level+3,z+1,center+2,level+4,z+5,M.fleetEdge);
      side(b,s,center-3,level+4,z+2,center-2,level+5,z+4,M.pin);
    }
  }
  launchGallery(b);
  spinalGun(b);
  flagshipBridge(b);
  flagshipEngineBeds(b);
  for(const [x,y,z] of V.pulseMounts) pulseBase(b,x,y,z);
  return r.mesh(b);
}
function buildPulse(r) {
  const b=new Blocks();
  loft(b,[
    [-14,0,5,4,4,4],[-9,0,6,8,5,6],[-3,0,7,10,5,7],[4,0,6,9,5,6],[12,0,5,6,4,4]
  ],PLATE_SECTION,[M.fleetDark,M.fleetRoot,M.fleetShadow,M.fleetCap,M.fleetPlate],{step:2,row:2});
  for(const s of [-1,1]){
    loft(b,[
      [4,5,6,3,3,3],[13,5,6,3,3,3],[23,5,6,2,3,2],[29,5,6,2,2,2]
    ],PLATE_SECTION,BLADE_COAT,{sign:s,step:2,row:1});
    side(b,s,4,6,26,6,8,29,M.fleetDark);
    side(b,s,4,6,29,6,8,30,M.fleetEdge);
    side(b,s,7,5,3,9,7,11,M.patinated);
  }
  b.box(-1,11,-3,1,12,3,M.fleetSignal);
  return r.mesh(b);
}
function buildFlak(r) {
  const b=new Blocks();
  b.box(-4,0,-4,4,2,4,M.bone);
  b.box(-3,2,-3,3,5,3,M.dark);
  b.box(-3,5,-2,3,6,2,M.pearl);
  for(const s of [-1,1]){
    side(b,s,1,3,1,3,5,9,M.steel);
    side(b,s,1,3,9,3,5,10,M.teal);
  }
  return r.mesh(b);
}
const GUARD_KEEL=[
  [-88,0,-9,12,7,8],[-73,0,-5,19,13,13],[-53,0,-3,28,18,15],
  [-23,0,-2,32,24,18],[6,0,0,27,22,15],[34,0,-1,22,16,13],
  [62,0,-1,14,10,8],[85,0,0,4,4,3]
];
const GUARD_WING=[
  [-79,19,-4,7,5,4],[-57,27,-3,13,8,7],[-36,34,-4,17,12,10],
  [-11,33,-4,15,11,10],[13,27,-3,13,10,8],[33,22,0,11,9,8],
  [54,17,1,7,8,5],[71,12,4,4,6,4],[84,10,7,2,2,2]
];
const VANGUARD_KEEL=[
  [-91,0,-8,9,7,6],[-76,0,-4,15,11,9],[-54,0,-2,19,16,13],
  [-29,0,-1,22,15,12],[-7,0,-2,17,14,11],[23,0,-1,13,11,8],
  [51,0,1,10,9,6],[75,0,3,6,6,5],[94,0,4,1,3,3]
];
const VANGUARD_RAIL=[
  [-80,15,-3,7,6,5],[-56,23,-5,12,9,8],[-32,25,-6,12,10,8],
  [-2,25,-7,11,10,8],[25,24,-6,11,10,7],[50,25,-5,11,8,6],
  [63,28,-3,7,6,4],[73,29,0,2,3,3]
];

function escortDrive(b,nozzles) {
  for(const [x,y,z,r] of nozzles){
    const bed=[
      [z+6,x,y,r+5,r+3,r+3],[z+18,x,y+1,r+7,r+8,r+5],
      [z+32,x*.83,y+3,r+5,r+11,r+4],[z+46,x*.70,y+4,r+1,r+7,r+3]
    ];
    loft(b,bed,FIN_SECTION,KEEL_COAT,{step:3,row:3});
    engine(b,x,y,z,r);
  }
}

function buildGuard(r) {
  const b=new HullBlocks();
  loft(b,GUARD_KEEL,BODY_SECTION,KEEL_COAT,{step:2,row:3});
  for(const s of [-1,1]){
    loft(b,GUARD_WING,FIN_SECTION,[M.fleetDark,M.fleetRoot,M.fleetRoot,M.fleetShadow,
      M.fleetShadow,M.fleetPlate,M.satinShade,M.fleetShell],{sign:s,step:2,row:3});
    armorPatch(b,s,GUARD_WING,[[-55,-.09,2,2],[-38,.10,9,4],[-13,.18,10,4],[5,.08,6,3],[18,-.07,2,1]]);
    armorPatch(b,s,GUARD_WING,[[17,.12,3,2],[40,.04,6,3],[58,-.03,4,2],[73,0,1,1]],STEEL_COAT);
    hullRim(b,GUARD_WING,FIN_SECTION,s,-44,-8,.18,M.patinated,{thick:1,step:2,row:3});
    hullRim(b,GUARD_WING,FIN_SECTION,s,29,76,q=>.26+q*.23,M.fleetEdge,{thick:1,step:2,row:3});
    loft(b,[[-65,14,-10,3,6,4],[-44,20,-11,7,9,8],[-8,18,-9,9,10,7],
      [24,14,-7,7,7,6],[46,11,-4,4,5,3]],PLATE_SECTION,BLADE_COAT,{sign:s,step:2,row:3});
  }
  // The dorsal pod tapers into the keel instead of forming a separate block.
  loft(b,[
    [-56,0,11,4,6,7],[-34,0,16,12,10,9],[-15,0,19,14,10,9],
    [7,0,17,11,9,10],[21,0,12,7,6,9],[36,0,8,2,4,6]
  ],PLATE_SECTION,[M.fleetRoot,M.fleetShadow,M.fleetGlass,M.fleetCap,M.fleetShell],{step:2,row:2});
  for(const [x,y,z] of V.guardMounts){
    loft(b,[[z-10,x,8,3,5,4],[z-4,x,10,6,y-9,4],[z+4,x,10,5,y-9,4],
      [z+8,x,8,3,5,4]],PLATE_SECTION,STEEL_COAT,{step:2,row:2});
  }
  for(const s of [-1,1]){
    side(b,s,1,26,-26,4,27,-19,M.fleetEdge);
    side(b,s,3,24,-5,7,25,1,M.fleetSignal);
  }
  escortDrive(b,V.guardNozzles);
  return r.mesh(b);
}

function buildVanguard(r) {
  const b=new HullBlocks();
  loft(b,VANGUARD_KEEL,BODY_SECTION,KEEL_COAT,{step:2,row:3});
  for(const s of [-1,1]){
    loft(b,VANGUARD_RAIL,FIN_SECTION,KEEL_COAT,{sign:s,step:2,row:2});
    // The six launch wells stay open on top and at the bow.
    side(b,s,18,2,-46,36,5,58,M.fleetDark);
    for(let j=0;j<4;j++){
      const left=19+j*5, start=-42+j*3, end=63-j;
      side(b,s,left,4,start,left+1,10,end,M.fleetShadow);
      side(b,s,left,10,start+5,left+1,11,end-2,j===3?M.satin:M.brass);
      if(j<3) side(b,s,left+2,4,38,left+4,5,end-1,M.fleetEdge);
    }
    loft(b,[
      [-48,35,2,1,4,4],[-25,37,4,3,7,7],[7,38,3,3,8,6],[37,37,4,3,7,6],
      [63,35,7,2,5,4],[77,32,9,1,2,2]
    ],PLATE_SECTION,STEEL_COAT,{sign:s,step:2,row:2});
    loft(b,[
      [14,13,2,3,5,3],[41,14,3,5,6,4],[63,14,4,5,6,4],
      [81,12,6,3,5,3],[92,11,8,1,2,1]
    ],PLATE_SECTION,BLADE_COAT,{sign:s,step:2,row:2});
    for(const z of [-29,-6,18]){
      side(b,s,35,8,z,39,11,z+4,M.fleetRoot);
      side(b,s,37,10,z+1,39,12,z+3,M.fleetSignal);
    }
    hullRim(b,VANGUARD_RAIL,FIN_SECTION,s,-53,-11,-.28,M.patinated,{thick:1,step:2,row:2});
  }
  loft(b,[[-46,0,8,4,6,4],[-29,0,12,8,8,5],[-6,0,12,9,8,5],
    [13,0,10,6,7,5],[31,0,7,2,3,4]],
    PLATE_SECTION,[M.fleetShadow,M.fleetGlass,M.fleetGlass,M.fleetShell,M.fleetCap],{step:2,row:2});
  b.box(-2,18,0,2,19,7,M.fleetEdge);
  escortDrive(b,V.vanguardNozzles);
  return r.mesh(b);
}

function buildEscort(r,wide) {
  return wide?buildGuard(r):buildVanguard(r);
}

function buildShuttle(r) {
  const b=new Blocks(), stations=[
    [-13,0,0,3,2,2],[-10,0,.5,4,3,2],[-5,0,.5,5,3,2],
    [2,0,1,4,3,2],[7,0,0,4,2,2],[11,0,0,3,2,1],[14,0,0,1,1,1]
  ];
  loft(b,stations,PLATE_SECTION,BLADE_COAT,{step:1,row:1});
  b.box(-2,3,-2,2,5,6,M.fleetGlass);
  b.box(-1,5,0,1,6,5,M.fleetEdge);
  for(const s of [-1,1]){
    loft(b,[[-12,7,0,2,1,1],[-8,7,.5,3,2,2],[-4,6,0,3,2,2],
      [1,5,1,2,1,1],[6,4,1,1,1,1]],PLATE_SECTION,STEEL_COAT,{sign:s,step:1,row:1});
    side(b,s,8,1,-8,9,2,-5,M.patinated);
    side(b,s,2,-1,-14,4,2,-10,M.fleetRoot);
    side(b,s,2,0,-15,4,1,-14,M.fleetSignal);
    side(b,s,3,1,7,4,2,10,M.fleetCap);
  }
  return r.mesh(b);
}
function buildMissile(r) {
  const b=new Blocks();
  b.box(-1,-1,-6,1,1,4,M.pearl);
  b.box(-1,-1,1,1,1,3,M.clay);
  b.box(-1,0,4,1,1,6,M.bone);
  b.box(0,0,6,1,1,7,M.navy);
  b.box(-2,-1,-5,2,1,-3,M.steel);
  b.box(-1,-2,-5,1,2,-3,M.steel);
  b.box(-1,-1,-7,1,1,-6,M.amber);
  return r.mesh(b);
}
function buildFlake(r,seed,size) {
  const b=new Blocks(), rand=random(seed);
  for(let z=-size;z<size;z++){
    const t=Math.sin(Math.PI*(z+size+1)/(size*2+1));
    const w=Math.max(1,Math.round(t*size*(.42+.36*rand())));
    const h=Math.max(1,Math.round(t*size*(.46+.42*rand())));
    b.box(-w,-Math.floor(h/2),z,w,h,z+1,M.rock[z%3===0?2:0]);
    if(z%3===1) b.box(-w+1,h,z,w-1,h+1,z+1,M.rock[3]);
  }
  return r.mesh(b);
}
function noiseInt(x,y,z,seed) {
  let h=Math.imul(x+113,374761393)^Math.imul(y+174,668265263)^Math.imul(z+37,3266489917)^seed;
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}
// Build the exposed faces of each pre-scored chunk on exactly the same grid.
// Contact faces are already present when the chunks pull apart.
function buildRock(r,shape,seed,split=true) {
  const [rx,ry,rz]=shape,half=shape.map(x=>x+5), dim=half.map(x=>x*2);
  const [w,h,d]=dim;
  const field=new Uint8Array(w*h*d);
  const tone=new Uint8Array(field.length);
  const sums=Array.from({length:split?4:1},()=>[0,0,0,0]);
  const bounds=sums.map(()=>[w,h,d,0,0,0]);
  const phase=(seed%75)*.084;
  for(let z=0,idx=0;z<d;z++) for(let y=0;y<h;y++) for(let x=0;x<w;x++,idx++){
    const X=x-half[0]+.5,Y=y-half[1]+.5,Z=z-half[2]+.5;
    const a=X/rx,b=Y/ry,c=Z/rz;
    const coarse=.10*Math.sin(a*6.3+b*4.0+phase)*Math.cos(c*4.2-b*3.1)
      +.075*Math.cos(a*9.6-c*5.5+phase)*Math.sin(b*7.1+c*2.5)
      +.029*Math.sin(X*.64+Y*.31)*Math.cos(Z*.55-X*.16);
    const value=Math.pow(Math.abs(a+.10*b-.08*c),1.75)+Math.pow(Math.abs(b-.15*c),1.65)+Math.pow(Math.abs(c),1.65);
    if(value>1+coarse*2.22) continue;
    const cavity=(a-.46+b*.23)**2+(b+.37-c*.19)**2;
    const cavity2=(a+.64-c*.59)**2+(c-.21+b*.46)**2;
    if((cavity<.066+.017*Math.sin(c*13.+phase)&&c<.37) ||
       (cavity2<.055+.018*Math.cos(b*9.)&&b>.12)) continue;
    const seam=X+Y*.37+Z*.19 + Math.sin(Y*.36+Z*.17)*2.6+Math.sin(Z*.72)*.8;
    const fault=Y-X*.26+Z*.34 + Math.sin(X*.31-Z*.28)*2.2;
    const id=split?(seam>0?(fault>4?1:2):(fault>-5?3:4)):1;
    if(split && value>.79 && Math.abs(seam)<.85 && (Z<rz*.8 || b>.47)) continue;
    field[idx]=id;
    const s=sums[id-1];
    s[0]+=X; s[1]+=Y; s[2]+=Z; s[3]++;
    const box=bounds[id-1];
    box[0]=Math.min(box[0],x); box[3]=Math.max(box[3],x+1);
    box[1]=Math.min(box[1],y); box[4]=Math.max(box[4],y+1);
    box[2]=Math.min(box[2],z); box[5]=Math.max(box[5],z+1);
    const strat=Math.sin(Y*.31+X*.10-Z*.07+phase)+Math.sin(Y*.113+Z*.061)*.9;
    const fleck=noiseInt(x,y,z,seed);
    tone[idx]=split && Math.abs(seam)<2.3?5:strat>1.28?3:strat<-.9?2:fleck>.93?1:fleck<.027?4:0;
  }
  const centers=sums.map(s=>s.slice(0,3).map(x=>Math.round(x/Math.max(1,s[3]))));
  const anchors=sums.map(()=>null), anchorDistance=sums.map(()=>Infinity);
  for(let z=0,index=0;z<d;z++) for(let y=0;y<h;y++) for(let x=0;x<w;x++,index++){
    const id=field[index]-1;
    if(id<0) continue;
    const c=centers[id];
    const a=x-half[0]+.5-c[0], b=y-half[1]+.5-c[1], d0=z-half[2]+.5-c[2];
    const distance=a*a+b*b+d0*d0;
    if(distance<anchorDistance[id]){
      anchorDistance[id]=distance;
      anchors[id]=[a,b,d0];
    }
  }
  const parts=sums.map(()=>new Blocks());
  const stride=[1,w,w*h];
  for(let axis=0;axis<3;axis++) for(const dir of [-1,1]){
    const u=(axis+1)%3,v=(axis+2)%3,W=dim[u],H=dim[v];
    const mask=new Uint8Array(W*H);
    for(let a=0;a<dim[axis];a++){
      for(let j=0,k=0;j<H;j++) for(let i=0;i<W;i++,k++){
        const p=a*stride[axis]+i*stride[u]+j*stride[v];
        const id=field[p];
        const other=a+dir>=0&&a+dir<dim[axis]?field[p+dir*stride[axis]]:0;
        mask[k]=id&&id!==other?(id<<3)|(other?(tone[p]%3===0?6:7):tone[p]):0;
      }
      for(let j=0;j<H;j++) for(let i=0;i<W;i++){
        const val=mask[i+j*W];
        if(!val) continue;
        let nx=i+1,ny=j+1;
        while(nx<W&&mask[nx+j*W]===val) nx++;
        extension: while(ny<H) {
          for(let k=i;k<nx;k++) if(mask[k+ny*W]!==val) break extension;
          ny++;
        }
        for(let row=j;row<ny;row++) mask.fill(0,i+row*W,nx+row*W);
        const k=(val>>3)-1;
        parts[k].face(axis,dir,a-half[axis]+(dir>0?1:0),i-half[u],j-half[v],
          nx-half[u],ny-half[v],M.rock[val&7],centers[k]);
      }
    }
  }
  const grid={field,half,stride};
  return parts.map((part,i)=>({
    mesh:r.mesh(part),center:centers[i],mass:sums[i][3],anchor:anchors[i],
    collision:{grid,bounds:bounds[i],id:i+1}
  })).filter(p=>p.mesh.count);
}


Object.assign(tideline, {M, V, side, gate, cutBox, digits, buildFlagship, buildPulse, buildFlak, buildEscort, buildShuttle, buildMissile, buildFlake, buildRock});
})(globalThis.Tideline);


