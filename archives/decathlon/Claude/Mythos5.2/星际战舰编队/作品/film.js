(function (tideline) {
'use strict';
const {Renderer, clamp} = tideline;
const {buildAssets, LENGTH, spaceFrame} = tideline;
const {roomFrame} = tideline;

// The last exterior move and the opening share this single spline.
const DEPARTURE=[
  [68.40,[858,193,285],[33,19,152],58,-.019],
  [70.70,[815,54,-178],[7,17,137],57,-.024],
  [72.12,[721,-84,-492],[23,0,86],55,-.033],
  [73.55,[654,47,-768],[47,10,6],54,-.019],
  [75.02,[578,148,-876],[57,13,-26],53,.010],
  [78.00,[481,183,-566],[45,21,104],54,.017],
  [81.05,[410,113,-247],[36,10,121],54,.022],
  [83.15,[531,247,-72],[20,13,106],55,.003],
  [85.30,[650,432,278],[18,15,83],53,-.026],
  [86.96,[593,361,473],[11,8,92],55,-.021],
  [88.24,[462,211,409],[40,8,71],54,.003],
  [89.57,[331,41,111],[84,-4,-116],51,.024],
  [91.00,[204,-12,-163],[87,-5,-163],51,.011]
];
const HANGAR=[
  [13.00,[32,8,-206],[-4,-9,74],60,.012],
  [15.12,[22,-4,-129],[-3,-12,103],57,.007],
  [17.72,[-17,-10,-48],[5,-7,119],55,-.014],
  [20.32,[-20,-1,42],[1,-8,155],59,-.018],
  [21.76,[0,5,75],[-16,-10,146],56,-.004],
  [23.00,[9,8,104],[-25,-13,151],57,.005]
];
const BRIDGE=[
  [23.00,[37,0,-60],[-3,0,33],60,.007],
  [25.16,[24,5,-43],[-2,2,42],57,-.018],
  [27.46,[14,12,-21],[-3,4,52],57,-.010],
  [30.10,[20,17,9],[-12,7,70],54,.006]
];
const CORE=[
  [30.10,[83,-88,-82],[0,-44,-5],64,.017],
  [32.72,[70,-59,-79],[0,-16,2],63,.028],
  [35.07,[74,-15,-78],[0,12,0],64,-.017],
  [37.18,[81,39,-62],[0,19,0],64,-.024],
  [38.28,[75,85,-42],[0,30,-3],63,-.009],
  [39.25,[77,94,22],[0,27,-8],62,.013]
];
const RAIL=[
  [39.25,[-4,-10,-173],[2,0,42],59,.008],
  [41.67,[7,-8,-102],[-13,-3,102],60,.019],
  [44.15,[-6,-3,-31],[17,6,105],59,-.010],
  [46.29,[-7,2,52],[1,3,189],58,-.018],
  [48.36,[7,6,126],[0,0,207],53,.006]
];
const MAIN_GUN=[
  [48.36,[252,108,610],[10,19,550],58,.011],
  [50.18,[271,153,698],[24,24,730],67,-.014],
  [51.84,[293,167,755],[26,24,800],70,-.023],
  [53.00,[264,120,847],[21,21,916],66,-.017],
  [53.91,[219,75,917],[25,11,1026],56,-.008],
  [55.68,[131,50,1009],[26,13,1153],52,.010]
];
const PULSE_FIRE=[
  [55.68,[281,125,-64],[116,51,310],58,-.015],
  [56.93,[316,143,39],[129,44,371],59,-.011],
  [58.12,[371,133,177],[172,41,540],59,.004]
];
const SCREEN_FIRE=[
  [58.12,[454,121,312],[419,52,637],57,.012],
  [59.64,[496,111,485],[419,47,809],58,-.011],
  [61.42,[575,110,642],[486,65,1050],55,-.025]
];
const CROSSFIRE=[
  [61.42,[139,311,349],[68,41,1064],58,.006],
  [62.35,[209,275,468],[88,51,1144],59,-.018],
  [63.24,[278,246,593],[131,60,1202],58,-.024]
];
const FRACTURE=[
  [63.24,[637,120,981],[471,56,1269],55,-.020],
  [64.76,[683,116,1086],[533,71,1292],58,-.017],
  [66.45,[729,134,1044],[530,64,1215],55,.020],
  [68.40,[761,154,931],[396,45,1078],58,.020]
];
const SHOTS=[
  {until:13,path:DEPARTURE,wrap:true},
  {until:23,path:HANGAR,room:'hangar'},
  {until:30.1,path:BRIDGE,room:'bridge'},
  {until:39.25,path:CORE,room:'core'},
  {until:48.36,path:RAIL,room:'rail'},
  {until:55.68,path:MAIN_GUN},
  {until:58.12,path:PULSE_FIRE},
  {until:61.42,path:SCREEN_FIRE},
  {until:63.24,path:CROSSFIRE},
  {until:68.4,path:FRACTURE},
  {until:LENGTH,path:DEPARTURE}
];

function interpolate(keys,t,field,axis) {
  let i=keys.findIndex((k,j)=>j>0&&k[0]>=t)-1;
  if(i<0) i=keys.length-2;
  const a=keys[i], b=keys[i+1], p=keys[i-1]||a, q=keys[i+2]||b;
  const duration=b[0]-a[0], x=clamp((t-a[0])/duration);
  const val=k=>axis===undefined?k[field]:k[field][axis];
  const gain=field<=2?.83:.74;
  const m=duration*gain*(val(b)-val(p))/(b[0]-p[0]);
  const n=duration*gain*(val(q)-val(a))/(q[0]-a[0]);
  return (2*x*x*x-3*x*x+1)*val(a)+(x*x*x-2*x*x+x)*m+
    (-2*x*x*x+3*x*x)*val(b)+(x*x*x-x*x)*n;
}
function cameraAt(path,t) {
  return {
    eye:[0,1,2].map(axis=>interpolate(path,t,1,axis)),
    look:[0,1,2].map(axis=>interpolate(path,t,2,axis)),
    fov:interpolate(path,t,3),tilt:interpolate(path,t,4)
  };
}
function install(canvas){
  const renderer=new Renderer(canvas);
  const assets=buildAssets(renderer);
  let time=0, anchor=performance.now(), mode=null;
  function render(t){
    const shot=SHOTS.find(s=>t<s.until)||SHOTS.at(-1);
    const index=SHOTS.indexOf(shot),start=index?SHOTS[index-1].until:0;
    const camera=cameraAt(shot.path,shot.wrap?t+LENGTH:t);
    const frame=shot.room?roomFrame(shot.room,t-start,t,assets):spaceFrame(t,assets);
    renderer.render({...camera,...frame,time:t});
  }
  function play(now){
    requestAnimationFrame(play);
    if(mode) return;
    time=((now-anchor)/1000)%LENGTH;
    render(time);
  }
  window.videoExport={
    runs:Object.freeze(['tour']),
    async begin(runId,{fps}){
      if(runId!=='tour'||!Number.isFinite(fps)||fps<=0) throw new RangeError('未知分块或帧率。');
      mode={fps,frames:Math.round(LENGTH*fps)};
      time=0;
      render(time);
      renderer.gl.finish();
      return {frames:mode.frames};
    },
    async frame(i){
      if(!mode || !Number.isInteger(i) || i<0 || i>=mode.frames) throw new RangeError('帧号超出导出范围。');
      time=i/mode.fps;
      render(time);
      renderer.gl.finish();
    },
    end(){
      if(mode) anchor=performance.now()-1000*time;
      mode=null;
    }
  };
  render(0);
  anchor=performance.now();
  requestAnimationFrame(play);
}
try {
  install(document.getElementById('film'));
} catch(e){
  console.error(e);
  const error=document.getElementById('error');
  error.textContent='无法启动实时渲染。'+e.message;
  error.hidden=false;
}
})(globalThis.Tideline);
