(function (tideline) {
'use strict';
const {Blocks, TAU, add, clamp, mix, mul, point, random, smooth, transform, unit} = tideline;
const {M, V, digits, gate, side} = tideline;

const cyan=[.20,.83,1.55], ice=[.57,1.25,1.75], gold=[1.8,.53,.13], amber=[1.5,.63,.20];
const displayInk=[.52,.98,1.56], displayGrid=[.18,.43,.72], displayWhite=[.78,1.19,1.65];
const coolFloor=unit([-.33,.86,.41]);
const warmFloor=unit([.5,.83,.30]);
const ROOM_SCENES={
  hangar:{sky:true,sun:coolFloor,key:[.31,.38,.48],ambient:[.16,.19,.24],fill:[.07,.18,.23],density:.00185,fog:[.018,.034,.049],near:.8,exposure:1.07,contact:13},
  bridge:{sky:true,sun:coolFloor,key:[.42,.51,.63],ambient:[.19,.21,.25],fill:[.08,.17,.25],density:.00195,fog:[.012,.027,.046],near:.55,exposure:1.03,contact:8},
  core:{sun:coolFloor,key:[.20,.24,.34],ambient:[.13,.17,.235],fill:[.13,.18,.26],density:.00225,fog:[.013,.029,.040],near:.85,exposure:1.04,contact:17},
  rail:{sun:warmFloor,key:[.24,.28,.31],ambient:[.135,.15,.20],fill:[.11,.12,.17],density:.00185,fog:[.023,.025,.039],near:.65,exposure:1.05,contact:10}
};
function bunk(b,s,z,n) {
  side(b,s,31,-37,z-15,68,-31,z+24,M.ink);
  side(b,s,35,-31,z-14,62,-28,z+22,M.steel);
  side(b,s,37,-28,z-12,60,-27,z+19,M.navy);
  side(b,s,34,-28,z-12,36,-27,z+17,M.teal);
  side(b,s,61,-28,z-12,63,-27,z+17,M.dullGold);
  side(b,s,34,-31,z+10,35,-29,z+21,M.aqua);
  side(b,s,32,-33,z+22,68,-29,z+25,M.bone);
  side(b,s,67,-31,z-16,73,5,z+22,M.dark);
  side(b,s,64,-29,z-13,68,-22,z+18,M.steel);
  side(b,s,66,-17,z-14,69,6,z+22,M.navy);
  side(b,s,65,4,z-10,67,6,z+14,M.teal);
  side(b,s,65,10,z-18,72,15,z+22,M.bone);
  side(b,s,61,20,z-20,73,31,z-12,M.navy);
  side(b,s,42,16,z-17,71,21,z-10,M.steel);
  side(b,s,43,16,z-16,51,18,z-9,M.copper);
  side(b,s,42,0,z-16,46,16,z-11,M.navy);
  side(b,s,40,-1,z-15,48,4,z-10,M.bone);
  side(b,s,43,-2,z-14,46,0,z-10,M.amber);
  side(b,s,56,11,z-10,63,14,z+17,M.steel);
  side(b,s,56,10,z-9,59,11,z+15,M.teal);
  for(let j=0;j<5;j++){
    side(b,s,70,-25,z-10+j*7,76,8,z-7+j*7,j%2===0?M.dark:M.navy);
  }
  if(s>0) digits(b,String(n).padStart(2,'0'),56,-26,z-8,1,'y',M.dullGold);
}
function hangar(r) {
  const b=new Blocks(),rnd=random(701),status=[];
  b.box(-78,-41,-192,78,-37,192,M.dark);
  b.box(-36,-37,-192,36,-34,192,M.steel);
  b.box(-27,-34,-192,27,-33,192,M.navy);
  b.box(-78,38,-193,78,48,193,M.ink);
  for(const s of [-1,1]){
    side(b,s,73,-41,-192,81,43,192,M.dark);
    side(b,s,65,23,-191,73,34,194,M.navy);
    side(b,s,63,22,-191,67,24,194,M.bone);
    side(b,s,64,20,-178,65,22,180,M.teal);
    side(b,s,29,-34,-192,33,-32,192,M.navy);
    side(b,s,29,-32,-190,30,-31,190,M.teal);
    side(b,s,20,-33,-192,21,-32,192,M.steel);
    side(b,s,18,35,-190,22,39,190,M.steel);
    side(b,s,21,34,-190,22,36,190,M.teal);
    for(let z=-165,n=1;z<=160;z+=43,n++){
      bunk(b,s,z,n+(s>0?10:0));
      side(b,s,74,-33,z-17,78,37,z-10,M.steel);
      side(b,s,72,-17,z-16,74,29,z-11,M.bone);
      side(b,s,71,6,z-14,73,26,z-12,M.teal);
      side(b,s,31,29,z-15,70,32,z-9,M.steel);
      side(b,s,46,28,z-14,62,29,z-11,M.aqua);
      side(b,s,23,-33,z,28,-32,z+9,M.sand);
      side(b,s,26,-32,z+1,28,-31,z+6,M.dullGold);
    }
  }
  for(let z=-186;z<185;z+=13){
    b.box(-18,-34,z,18,-33,z+12,M.navy,.84+rnd()*.23);
    if(z%39===9 || z%39===-30) b.box(-1,-33,z+1,1,-32,z+6,M.teal);
  }
  for(const z of [-185,-111,-38,40,114,176]){
    gate(b,0,0,z,77,40,7,7,12,M.steel);
    gate(b,0,0,z+7,75,38,3,4,10,M.bone);
    if(z===-185 || z===176) gate(b,0,0,z+10,72,34,2,2,9,M.teal);
    b.box(-39,25,z-2,39,32,z+11,M.navy);
    b.box(-31,24,z-2,31,25,z+1,M.titanium);
    for(let x=-28;x<35;x+=14) b.box(x,23,z+1,x+7,24,z+4,M.aqua);
    b.box(-17,25,z+6,17,28,z+13,M.bone);
    if(z===-111 || z===40 || z===114){
      status.push(screen(b,-14,27,z-4,28,6,z+190,M.signal,'BERTH'));
    }
    for(const x of [-63,60]) {
      b.box(x,5,z-3,x+3,25,z+2,M.navy);
      b.box(x,9,z-4,x+3,18,z-3,M.amber);
    }
  }
  gate(b,0,0,189,71,33,7,9,12,M.dark);
  gate(b,0,0,193,61,27,4,3,9,M.blue);
  gate(b,0,0,198,57,24,1,1,8,M.aqua);
  b.box(-79,-37,197,79,-31,224,M.navy);
  b.box(-65,31,198,65,37,221,M.dark);
  gate(b,0,-1,234,66,35,4,5,13,M.steel);
  for(const s of [-1,1]){
    side(b,s,53,-29,204,59,-25,241,M.pearl);
    side(b,s,53,-25,205,54,-24,237,M.teal);
    side(b,s,57,23,199,61,29,241,M.navy);
    side(b,s,56,22,208,59,23,239,M.teal);
  }
  const tender=new Blocks();
  tender.box(-2,-9,-3,2,8,3,M.navy).box(-3,-8,-3,3,-2,3,M.bone)
    .box(-4,-12,-4,4,-8,4,M.steel).box(-2,-13,-2,2,-12,2,M.amber);
  return {mesh:r.mesh(b),tender:r.mesh(tender),status};
}
function screen(b,x,y,z,w,h,seed,mat=M.signal,mode='NAV') {
  b.box(x-1,y-1,z,x+w+1,y+h+1,z+3,M.navy);
  b.box(x,y,z-1,x+w,y+h,z+1,M.panel);
  b.box(x,y+h,z-2,x+w,y+h+1,z+2,M.bone);
  b.box(x,y-1,z-2,x+w,y,z+1,M.steel);
  b.box(x,y-1,z-3,x+Math.min(4,Math.floor(w*.22)),y,z-2,mat);
  b.box(x+w-2,y+h,z-3,x+w-1,y+h+1,z-2,mat);
  for(const k of [-1,w]){
    b.box(x+k,y,z-2,x+k+1,y+h,z+1,M.steel);
    b.box(x+k,y+1,z-3,x+k+1,y+2,z-2,M.pin);
    b.box(x+k,y+h-2,z-3,x+k+1,y+h-1,z-2,M.pin);
  }
  // A pair of physical light guides mark the recessed face.
  b.box(x+1,y,z-2,x+2,y+h,z-1,M.glass);
  b.box(x+w-2,y,z-2,x+w-1,y+h,z-1,M.glass);
  return {x,y,z:z-3.04,w,h,seed,mode};
}
const SCREEN_FONT={
  A:[2,5,7,5,5], B:[6,5,6,5,6], D:[6,5,5,5,6], E:[7,4,6,4,7],
  F:[7,4,6,4,4], G:[3,4,5,5,3], H:[5,5,7,5,5], I:[7,2,2,2,7],
  M:[5,7,7,5,5], N:[5,7,7,7,5], O:[2,5,5,5,2], R:[6,5,6,5,5],
  S:[3,4,2,1,6], T:[7,2,2,2,2], V:[5,5,5,5,2],
  0:[7,5,5,5,7], 1:[2,6,2,2,7], 2:[6,1,7,4,7], 3:[6,1,3,1,6],
  4:[5,5,7,1,1], 5:[7,4,6,1,6], 6:[3,4,6,5,2], 7:[7,1,2,2,2],
  8:[2,5,2,5,2], 9:[2,5,3,1,6]
};
function displayText(fx,label,x,y,z,pixel,alpha){
  for(let i=0;i<label.length;i++){
    const glyph=SCREEN_FONT[label[i]];
    if(!glyph) continue;
    for(let j=0;j<5;j++){
      for(let k=0;k<3;k++){
        if(!(glyph[j] & (4>>k))) continue;
        const x0=x-(4*i+k)*pixel, y0=y+(4-j)*pixel;
        fx.beam([x0,y0,z],[x0-pixel*.82,y0,z],pixel*.37,pixel*.37,displayWhite,alpha,alpha,4);
      }
    }
  }
}
function drawScreen(fx,screen,t){
  const {x,y,z,w,h,mode,seed}=screen;
  const at=(u,v)=>[x+w*(1-u),y+h*v,z];
  function line(a,b,c,d,alpha=.39,width=.057,color=displayInk){
    fx.beam(at(a,b),at(c,d),width,width,color,alpha,alpha,4);
  }
  fx.glow(at(.50,.44),w*.49,displayGrid,.17,h*.49);
  line(.071,.79,.930,.79,.42,.05);
  line(.072,.14,.930,.14,.35,.049);
  line(.075,.146,.075,.78,.24,.05,displayGrid);
  line(.924,.146,.924,.78,.24,.05,displayGrid);
  const pixel=Math.min(h*.020,w*.013);
  displayText(fx,mode,x+w*.912,y+h*.846,z,pixel,.65);
  displayText(fx,String(100+Math.floor((seed+t*2)%893)),x+w*.195,y+h*.846,z,pixel,.49);
  for(let i=0;i<16;i++){
    const u=.085+i*.055;
    line(u,.112,u,i%4===0?.049:.073,.24,.04,displayGrid);
  }
  if(mode==='NAV'){
    for(let j=0;j<3;j++) for(let i=0;i<28;i++){
      if(j===2 && i%7>=5) continue;
      const a=i*TAU/28,b=(i+1)*TAU/28, k=(j+1)/3;
      line(.359+.237*k*Math.cos(a),.467+.288*k*Math.sin(a),.359+.237*k*Math.cos(b),.467+.288*k*Math.sin(b),
        .17+j*.064,.050,displayGrid);
    }
    line(.115,.467,.612,.467,.22,.06,displayGrid);
    line(.359,.174,.359,.757,.22,.06,displayGrid);
    for(let i=0;i<7;i++){
      const p=t*.49+i*2.39996, r=.31+(i%4)*.19;
      const u=.359+Math.cos(p)*.228*r,v=.467+Math.sin(p)*.28*r;
      line(u-.008,v,u+.01,v,.69,.09,displayWhite);
      line(u,v,u+.035*Math.sin(p),v+.053*Math.cos(p),.29,.06);
      if(i%3===0) fx.glow(at(u,v),w*.025,displayInk,.31,h*.049);
    }
    for(let k=0;k<6;k++){
      const v=.233+k*.094, span=.035+.10*(.5+.5*Math.sin(t*.55+k*.72));
      line(.655,v,.887,v,.19,.044,displayGrid);
      line(.658,v,.694+span,v,.56,.084);
      line(.89,v,.907,v,.79,.064,displayWhite);
    }
  } else if(mode==='DRIVE'){
    for(let i=0;i<12;i++){
      const u=.107+i*.071;
      line(u,.18,u,.750,i%3===0?.28:.14,.043,displayGrid);
    }
    for(let k=0;k<3;k++){
      const mid=.254+k*.205;
      const wave=i=>{
        const a=i*.34+t*(1.2+k*.4)+k*.96;
        return mid+Math.sin(a)*(.026+.027*Math.cos(i*.28+t*.35))+.018*Math.sin(a*1.91);
      };
      line(.097,mid,.906,mid,.27,.052,displayGrid);
      for(let i=0;i<24;i++) line(.097+i*.0334,wave(i),.097+(i+1)*.0334,wave(i+1),.59-k*.10,.074);
    }
  } else if(mode==='BERTH'){
    for(let i=0;i<9;i++){
      const u=.112+i*.093;
      const glow=.31+.31*(.5+.5*Math.sin(i*.48-t*1.52));
      line(u,.30,u+.049,.30,.39,.065,displayGrid);
      line(u,.57,u+.049,.57,glow,.10,displayWhite);
      line(u+.006,.33,u+.006,.53,.42,.064);
      line(u+.043,.33,u+.043,.53,.42,.064);
    }
  } else if(mode==='RANGE'){
    for(let i=1;i<=9;i++){
      const u=.094+i*.081;
      line(u,.197,u,.743,.21,.047,displayGrid);
    }
    for(let k=0;k<3;k++){
      const v=.282+k*.159, u=.22+k*.152+.062*Math.sin(t*.67+k);
      line(.105,v,.900,v,.27,.047,displayGrid);
      line(u-.055,v,u-.019,v,.56,.068);
      line(u+.019,v,u+.078,v,.56,.068);
      line(u,v-.088,u,v+.087,.61,.074,displayWhite);
      line(u-.016,v+.089,u+.017,v+.089,.50,.065);
      line(u-.016,v-.089,u+.017,v-.089,.50,.065);
      fx.glow(at(u,v),w*.064,displayInk,.20,h*.099);
    }
  } else {
    for(let k=0;k<3;k++){
      const v=.249+k*.191;
      line(.108,v,.890,v,.22,.045,displayGrid);
      for(let i=0;i<6-k;i++){
        const u=.205+i*.104+k*.051;
        const s=Math.sin(t*.81+i*.92+k)*.032;
        line(u-.024,v+s,u,v+s+.075,.67,.062);
        line(u,v+s+.075,u+.024,v+s,.67,.062);
        line(u,v+s+.063,u,v+s-.053,.47,.054);
      }
    }
  }
}
const HOLO_HULL=[
  [-2,-7],[-3,-4],[-3,4],[-2,8],[-1,8],[-1,4],
  [1,4],[1,8],[2,8],[3,4],[3,-4],[2,-7],[-2,-7]
];
const HOLO_ESCORT=[[-1,-2],[-2,-.5],[-1,1],[0,3],[1,1],[2,-.5],[1,-2],[-1,-2]];
function drawHoloShip(fx,model,flag){
  const contour=flag?HOLO_HULL:HOLO_ESCORT;
  const width=flag?.18:.105;
  for(let j=1;j<contour.length;j++){
    const a=contour[j-1],b=contour[j];
    fx.beam(point(model,[a[0],1.14,a[1]]),point(model,[b[0],1.14,b[1]]),
      width,width,displayWhite,flag?.88:.58,flag?.75:.52,4);
  }
  fx.beam(point(model,[0,1.45,-2]),point(model,[0,1.45,flag?4:2]),
    width*.71,width*.71,displayInk,.62,flag?.83:.45,4);
  fx.glow(point(model,[0,1.30,-.55]),flag?4.3:2.6,displayInk,flag?.26:.17,flag?2.3:1.45);
}
function bridge(r) {
  const b=new Blocks(), glazing=new Blocks(), displays=new Blocks(), panels=[];
  b.box(-66,-31,-70,66,-28,69,M.ink);
  b.box(-65,-28,-70,65,-24,69,M.navy);
  b.box(-65,31,-70,65,38,69,M.ink);
  for(let z=-69;z<65;z+=12){
    b.box(-26,-24,z,26,-23,z+11,M.steel,.90+Math.sin(z)*.08);
    b.box(-25,-23,z+2,-23,-22,z+9,M.teal);
    b.box(23,-23,z+2,25,-22,z+9,M.teal);
  }
  for(const s of [-1,1]){
    side(b,s,64,-29,-70,69,32,67,M.dark);
    side(b,s,48,10,-69,64,14,67,M.navy);
    side(b,s,47,10,-69,49,12,67,M.steel);
    side(b,s,35,-19,-68,64,-15,60,M.navy);
    side(b,s,40,-15,-69,64,-12,58,M.bone);
    side(b,s,34,-15,-65,40,-13,53,M.steel);
    side(b,s,34,-13,-66,35,-11,55,M.teal);
    side(b,s,37,12,-68,63,15,58,M.steel);
    side(b,s,40,15,-68,63,17,55,M.navy);
    side(b,s,38,17,-68,39,20,57,M.bone);
    side(b,s,37,17,-68,38,18,58,M.teal);
    for(let z=-60,n=0;z<=49;z+=17,n++){
      side(b,s,48,-16,z,63,14,z+3,M.navy);
      side(b,s,61,-9,z-2,65,27,z+3,M.steel);
      side(b,s,61,-6,z-1,62,21,z+1,M.teal);
      side(b,s,38,-12,z+4,55,-9,z+14,M.dark);
      side(b,s,38,-9,z+3,53,-6,z+12,M.bone);
      side(b,s,39,-6,z+4,51,-5,z+10,M.panel);
      side(b,s,39,-5,z+4,51,-4,z+5,M.glass);
      for(let x=40;x<50;x+=3){
        side(b,s,x,-5,z+6,x+2,-4,z+7,M.signal);
        side(b,s,x,-5,z+8,x+1,-4,z+9,M.teal);
      }
      side(b,s,50,17,z+2,61,23,z+9,M.navy);
      side(b,s,51,23,z+3,60,24,z+8,M.teal);
      side(b,s,55,-24,z,62,-20,z+10,M.bone);
      if(n%2===0) panels.push(screen(b,s>0?45:-59,25,z+7,13,5,217+n+(s>0?5:0),M.signal,'RANGE'));
    }
  }
  for(const z of [-62,-30,22,59]){
    gate(b,0,2,z,64,33,4,5,13,M.steel);
    b.box(-49,24,z+4,49,26,z+7,M.bone);
    b.box(-31,23,z+4,31,24,z+5,M.teal);
    b.box(-37,29,z-1,37,33,z+10,M.navy);
  }
  gate(b,0,0,63,66,33,7,7,12,M.pearl);
  gate(b,0,0,70,61,29,3,2,10,M.navy);
  gate(b,0,0,73,58,27,2,1,8,M.teal);
  b.box(-59,-24,58,59,-17,73,M.steel);
  b.box(-57,-17,62,57,-14,70,M.pearl);
  for(const x of [-37,36]){
    b.box(x,-14,65,x+3,25,72,M.steel);
    b.box(x-1,7,67,x,25,70,M.bone);
  }
  for(const [a,c] of [[-56,-37],[-34,36],[39,56]]) glazing.box(a,-14,68,c,24,69,M.glass);
  for(const s of [-1,1]) for(let z=-55;z<48;z+=15) {
    side(glazing,s,38,17,z,39,22,z+12,M.glass);
    side(b,s,37,21,z,40,22,z+12,M.steel);
  }
  for(let j=0;j<5;j++){
    const w=25-j*2, z=-23+j*2;
    b.box(-w,-23+j*2,z,w,-21+j*2,35-j*2,j%2===0?M.bone:M.navy);
  }
  b.box(-18,-13,-16,18,-11,28,M.blue);
  b.box(-15,-11,-12,15,-9,23,M.ink);
  b.box(-9,-9,-10,9,-6,21,M.steel);
  b.box(-8,-6,-8,8,-5,19,M.blackGlass);
  for(const s of [-1,1]){
    side(b,s,15,-11,-10,17,-9,23,M.teal);
    side(b,s,8,-6,-8,10,-4,19,M.aqua);
    side(b,s,10,-8,15,15,-3,24,M.dark);
    side(b,s,10,-3,17,14,-2,23,M.amber);
  }
  for(const [x,y,z,w,h,seed,mode] of [
    [-56,9,28,24,13,308,'NAV'],[29,10,32,24,13,401,'DRIVE'],
    [-25,18,42,15,8,551,'FORMATION'],[13,16,39,15,8,605,'RANGE']
  ]){
    b.box(x+2,y+h,z,x+4,26,z+2,M.navy);
    b.box(x+w-4,y+h,z,x+w-2,28,z+2,M.steel);
    panels.push(screen(b,x,y,z,w,h,seed,M.signal,mode));
    displays.box(x+1,y+1,z-3,x+w-1,y+h-1,z-2,M.glass);
  }
  const icon=new Blocks();
  icon.box(-2,0,-7,2,1,5,M.teal).box(-1,1,-5,1,2,3,M.signal)
    .box(-3,0,-5,-2,1,6,M.aqua).box(2,0,-5,3,1,6,M.aqua)
    .box(-2,0,5,-1,1,8,M.signal).box(1,0,5,2,1,8,M.signal);
  const escort=new Blocks();
  escort.box(-1,0,-2,1,1,3,M.signal).box(-2,0,-1,2,1,0,M.teal);
  return {mesh:r.mesh(b),glazing:r.mesh(glazing),displays:r.mesh(displays),icon:r.mesh(icon),pip:r.mesh(escort),panels};
}
function floorGate(b, y, off, w,h,d,wall,clip,mat) {
  const p={box:(x,z,Y,X,Z,V,m)=>b.box(x,Y,z,X,V,Z,m)};
  gate(p,0,off,y,w,h,d,wall,clip,mat);
}
const CORE_COLLARS=[-109,-55,0,54,105];
const CORE_ROTORS=[-82,-27,27,80];

function core(r) {
  const b=new Blocks(), rotor=new Blocks(), smallRotor=new Blocks(),bright=new Blocks();
  b.box(-128,-129,-128,128,-123,128,M.dark);
  b.box(-128,123,-128,128,130,128,M.ink);
  for(const s of [-1,1]){
    side(b,s,122,-125,-127,129,125,127,M.ink);
    b.box(-123,-125,s>0?121:-128,123,125,s>0?128:-121,M.dark);
    for(let z=-105;z<=108;z+=26){
      side(b,s,114,-122,z,124,124,z+8,M.navy);
      side(b,s,111,-117,z+1,115,118,z+5,M.steel);
      side(b,s,110,-103,z+2,111,106,z+4,M.blue);
      b.box(z,-121,s>0?115:-125,z+8,124,s>0?125:-115,M.navy);
      b.box(z+1,-119,s>0?111:-117,z+5,119,s>0?117:-111,M.steel);
    }
  }
  for(const y of [-107,-73,-38,-3,32,67,101]){
    floorGate(b,y,0,119,119,7,30,24,M.navy);
    floorGate(b,y+6,0,119,119,3,24,22,M.steel);
    floorGate(b,y+9,0,115,115,1,22,21,M.bone);
    floorGate(b,y+10,0,94,94,2,2,12,M.blue);
    floorGate(b,y+10,0,93,93,1,1,12,M.teal);
    for(const s of [-1,1]){
      for(let z=-83;z<88;z+=18){
        side(b,s,92,y+8,z,94,y+15,z+2,M.steel);
        side(b,s,92,y+14,z,94,y+16,z+16,M.bone);
        b.box(z,y+8,s>0?92:-94,z+2,y+15,s>0?94:-92,M.steel);
        b.box(z,y+14,s>0?92:-94,z+16,y+16,s>0?94:-92,M.bone);
        side(b,s,101,y-1,z+4,109,y+1,z+8,M.teal);
      }
      for(const z of [-103,101]){
        side(b,s,104,y-4,z-2,116,y+17,z+9,M.navy);
        side(b,s,100,y+4,z,104,y+9,z+7,M.copper);
      }
    }
  }
  for(const y of CORE_COLLARS){
    floorGate(b,y-6,0,33,33,8,6,9,M.navy);
    floorGate(b,y+2,0,33,33,3,4,9,M.bone);
    floorGate(b,y+5,0,30,30,1,1,8,M.teal);
    for(const s of [-1,1]){
      // The fixed trusses meet the stator collars between the moving rings.
      for(const a of [-10,8]){
        side(b,s,31,y-5,a,118,y-2,a+2,M.navy);
        side(b,s,34,y+3,a,115,y+5,a+2,M.steel);
        b.box(a,y-5,s>0?31:-118,a+2,y-2,s>0?118:-31,M.navy);
        b.box(a,y+3,s>0?34:-115,a+2,y+5,s>0?115:-34,M.steel);
      }
      for(let q=34;q<=112;q+=13){
        side(b,s,q,y-4,-10,q+3,y+4,10,M.navy);
        side(b,s,q,y+4,-6,q+2,y+5,6,M.bone);
        side(b,s,q+1,y+5,-5,q+2,y+6,5,M.teal);
        const a=s>0?q:-q-3;
        b.box(-10,y-4,a,10,y+4,a+3,M.navy);
        b.box(-6,y+4,a,6,y+6,a+2,M.copper);
        for(let step=0;step<7;step++){
          side(b,s,q+3+step,y-4+step,-9,q+4+step,y-3+step,-7,M.steel);
          side(b,s,q+3+step,y-4+step,7,q+4+step,y-3+step,9,M.steel);
        }
      }
      side(b,s,43,y+5,-9,110,y+6,-8,M.teal);
    }
  }
  // The core and its four fixed pillars fit entirely in the inner bore of each rotor.
  for(const s of [-1,1]) for(const z of [-19,13]){
    side(b,s,19,-111,z,25,115,z+6,M.steel);
    side(b,s,24,-107,z+1,27,111,z+5,M.navy);
    side(b,s,26,-101,z+2,28,108,z+4,M.teal);
    for(let y=-100;y<111;y+=11){
      side(b,s,22,y,z-1,28,y+4,z+7,M.bone);
      side(b,s,28,y+1,z,29,y+3,z+6,y%22===10?M.teal:M.petrol);
      if(y%22===-12 || y%22===10) side(b,s,20,y,z+1,22,y+4,z+5,M.copper);
    }
  }
  for(const y of [-120,-116,109,115]){
    floorGate(b,y,0,43,43,6,10,14,M.navy);
    floorGate(b,y+2,0,36,36,3,4,11,M.copper);
  }
  for(let y=-103;y<112;y+=4){
    const taper=Math.sin((y+105)*Math.PI/218), wave=Math.sin((y+100)*.095);
    const w=Math.round(8+7*taper+wave*2.1), s=Math.round(w*.54);
    const color=y%12===1?M.aqua:M.teal;
    bright.box(-w,y,-s,w,y+4,s,color);
    bright.box(-s,y,-w,s,y+4,w,color);
    if(y%12===1 || y%12===-11){
      for(const n of [-1,1]) side(bright,n,w-2,y+1,-3,w+2,y+3,3,M.aqua);
      for(const n of [-1,1]){
        side(bright,n,w-1,y,-3,w+3,y+1,3,M.aqua);
        bright.box(-3,y,n>0?w-1:-w-3,3,y+1,n>0?w+3:-w+1,M.aqua);
      }
    }
  }
  for(let k=0;k<2;k++){
    const mesh=k?smallRotor:rotor,w=k?47:54;
    floorGate(mesh,5,0,w-1,w-1,2,3,17,M.bone);
    floorGate(mesh,-6,0,w-1,w-1,2,3,17,M.petrol);
    floorGate(mesh,7,0,w-2,w-2,1,1,17,M.teal);
    floorGate(mesh,-7,0,w-2,w-2,1,1,17,M.blue);
    for(const s of [-1,1]){
      for(const z of [-25,-14,10,21]){
        const c=z===-25||z===21?M.steel:M.copper;
        side(mesh,s,w-4,-5,z,w+2,6,z+5,c);
        side(mesh,s,w+2,-2,z+1,w+3,3,z+4,z>0?M.amber:M.teal);
        mesh.box(z,-5,s>0?w-4:-w-2,z+5,6,s>0?w+2:-w+4,c);
        mesh.box(z+1,-2,s>0?w+2:-w-3,z+4,3,s>0?w+3:-w-2,M.teal);
      }
      for(const z of [-22,9]){
        side(mesh,s,w-3,7,z,w+1,10,z+12,M.steel);
        side(mesh,s,w-2,10,z+2,w,11,z+10,M.aqua);
      }
    }
  }
  return {mesh:r.mesh(b),rotor:r.mesh(rotor),smallRotor:r.mesh(smallRotor),bright:r.mesh(bright)};
}
function rail(r) {
  const b=new Blocks(), clampJaw=new Blocks(), fuel=new Blocks(), glazing=new Blocks();
  b.box(-56,-39,-185,56,-33,187,M.dark);
  b.box(-56,37,-185,56,45,192,M.ink);
  b.box(-57,-38,-185,-53,39,190,M.dark);
  b.box(53,-38,-185,57,39,190,M.dark);
  for(let z=-177,n=0;z<171;z+=31,n++){
    for(const s of [-1,1]){
      side(b,s,20,-33,z-4,52,-27,z+22,M.navy);
      side(b,s,22,-27,z-4,50,-24,z+22,M.bone);
      side(b,s,40,-24,z,47,27,z+18,M.ink);
      side(b,s,29,-21,z+2,40,23,z+15,M.dark);
      side(b,s,27,-16,z+4,35,17,z+14,M.dullGold);
      for(let y=-16;y<17;y+=7){
        const cut=y%3===0?2:0;
        side(b,s,26+cut,y,z+4,31,y+5,z+14,M.steel);
        side(b,s,24+cut,y+1,z+6,29,y+5,z+12,M.amber);
        side(b,s,23+cut,y+2,z+7,24+cut,y+4,z+11,M.gold);
      }
      side(glazing,s,22,-16,z+5,23,17,z+13,M.glass);
      for(const i of [0,13]){
        side(b,s,20,-22,z+i,25,22,z+i+4,M.steel);
        side(b,s,19,-18,z+i+1,21,18,z+i+3,M.copper);
        side(b,s,22,17,z+i,48,24,z+i+4,M.bone);
        side(b,s,21,-23,z+i,45,-17,z+i+4,M.navy);
      }
      side(b,s,23,23,z-1,50,27,z+18,M.navy);
      side(b,s,25,27,z+2,48,30,z+15,M.bone);
      side(b,s,36,17,z+5,42,20,z+12,M.blue);
      side(b,s,14,20,z+8,29,23,z+12,M.navy);
      side(b,s,14,19,z+8,21,20,z+12,M.steel);
      side(b,s,15,19,z+9,19,20,z+11,M.signal);
      side(b,s,50,-30,z-4,54,31,z+2,M.steel);
      side(b,s,49,-15,z-2,51,19,z,M.teal);
      for(let yy=-25;yy<28;yy+=7){
        side(b,s,45,yy,z+3,50,yy+2,z+17,M.steel);
      }
    }
    if(n%2===0) {
      gate(b,0,0,z-10,55,39,6,6,11,M.steel);
      gate(b,0,0,z-4,52,36,2,2,10,M.bone);
      b.box(-23,30,z-12,23,35,z+1,M.navy);
      b.box(-24,29,z-8,24,30,z-6,M.teal);
    }
    b.box(-17,-33,z-10,17,-31,z+17,M.steel,.9+Math.sin(z)*.08);
    b.box(-10,-31,z-9,10,-30,z+16,M.navy);
    b.box(-3,-30,z-8,3,-29,z+15,M.ink);
    b.box(-1,-29,z-5,1,-28,z+8,M.dullGold);
  }
  for(const s of [-1,1]){
    side(b,s,11,25,-185,17,30,186,M.navy);
    side(b,s,11,24,-184,13,26,186,M.steel);
    side(b,s,12,23,-181,13,24,183,M.teal);
    side(b,s,11,-32,-185,13,-29,186,M.blue);
    side(b,s,12,-29,-181,13,-28,183,M.teal);
    side(b,s,6,24,-181,9,26,167,M.steel);
    side(b,s,7,23,-178,8,24,164,M.glass);
    side(b,s,6,-31,-181,9,-29,167,M.blue);
    side(b,s,7,-29,-177,8,-28,164,M.glass);
    side(b,s,18,-33,-185,20,-31,186,M.copper);
  }
  gate(b,0,-1,168,54,38,10,8,13,M.navy);
  gate(b,0,-1,179,43,31,5,6,11,M.bone);
  gate(b,0,-1,185,37,25,6,3,10,M.copper);
  gate(b,0,-1,191,32,20,12,5,6,M.steel);
  gate(b,0,-1,200,27,15,4,2,4,M.amber);
  b.box(-24,-15,221,24,14,224,M.dullGold);
  b.box(-23,-13,220,23,12,221,M.navy);
  b.box(-21,-10,219,21,9,220,M.dark);
  for(let x=-18;x<22;x+=6){
    b.box(x,-11,217,x+3,10,219,M.dullGold);
    b.box(x+1,-8,216,x+2,7,217,M.gold);
  }
  clampJaw.box(-3,-7,-2,3,7,2,M.steel).box(-5,-5,-3,-2,4,3,M.bone)
    .box(2,-5,-3,5,4,3,M.bone).box(-2,-3,-3,2,3,-2,M.dullGold);
  fuel.box(-2,-2,-6,2,2,6,M.steel).box(-1,-1,-7,1,1,7,M.gold)
    .box(-3,-1,-3,3,1,4,M.amber).box(-1,-3,-3,1,3,4,M.amber);
  return {mesh:r.mesh(b),jaw:r.mesh(clampJaw),fuel:r.mesh(fuel),glazing:r.mesh(glazing)};
}
function buildRooms(r) {return {hangar:hangar(r),bridge:bridge(r),core:core(r),rail:rail(r)};}
function shuttleShip(objects, plumes, assets, p, yaw, pitch=0, roll=0, power=0) {
  const model=transform(p,yaw,pitch,roll);
  objects.push({mesh:assets.shuttle,model});
  if(power) plumes.push([model,power]);
}
function shuttlePlume(fx,m,power) {
  for(const [x,y,z] of V.shuttleNozzles) {
    const a=point(m,[x,y,z]), b=point(m,[x,y,z-11*power]);
    fx.beam(a,b,1.45,.32,ice,.8*clamp(power),0,2,cyan);
    fx.glow(a,2.6,cyan,.5*clamp(power));
  }
}
function roomFrame(name,t,g,assets) {
  const room=assets.rooms[name], objects=[{mesh:room.mesh}], lights=[];
  const frame={scene:ROOM_SCENES[name],objects,lights};
  if(name==='hangar'){
    const plumes=[];
    for(const s of [-1,1]) for(let i=0;i<8;i++){
      const z=-165+i*43;
      if((i+s+6)%3!==1 && !(s===-1&&i===7)){
        shuttleShip(objects,plumes,assets,[s*48,-23,z+5],s===1?Math.PI:0);
      }
      if(i%2===0){
        const y=10+Math.sin(t*.61+i+s)*3;
        objects.push({mesh:room.tender,model:transform([s*52,y,z-8])});
      }
    }
    const landing=smooth(9.45,10,t), slide=smooth(8.60,9.70,t);
    const brake=clamp((t-9.3)/.7);
    const inbound=[
      mix(-15-1.4*Math.sin(t*.56),-48,slide),
      mix(-8.2+1.45*Math.sin(t*.77),-25,landing),
      -174+32.6*(Math.min(t,9.3)+.7*(brake-brake**3+.5*brake**4))
    ];
    const inboundYaw=-.026*Math.cos(t*.56)*(1-slide)-.62*smooth(8.57,8.95,t)*(1-smooth(9.40,9.78,t));
    const outbound=[15+1.28*Math.sin(t*.67+1),-11+1.6*Math.sin(t*.53),230-53*t];
    shuttleShip(objects,plumes,assets,inbound,inboundYaw,-.025*(1-landing),.06*Math.cos(t*.44)*(1-landing),
      1-.78*smooth(8.80,9.96,t));
    shuttleShip(objects,plumes,assets,outbound,Math.PI+.020*Math.cos(t*.67),.03,-.09,.97);

    // The third shuttle lifts from the open port berth and joins behind the outbound craft.
    const d=Math.max(0,t-4.9);
    const berth=[-48+63*smooth(3.35,4.95,t),-25+16*smooth(2.1,3.5,t),
      55-66*(d-.78*(1-Math.exp(-d/.78)))];
    const turn=smooth(3.22,3.66,t)*(1-smooth(4.41,4.97,t));
    const bank=smooth(3.1,3.8,t)*(1-smooth(4.1,4.8,t));
    shuttleShip(objects,plumes,assets,berth,Math.PI-.95*turn,-.013*smooth(5.1,6.1,t),.08*bank,
      .23*smooth(2.1,2.8,t)+.72*smooth(4.9,6.2,t));
    for(const z of [-167,-87,0,83,165]) lights.push([[0,23,z],74,[.57,.86,1.03]]);
    lights.push([[47,-14,-45],64,[.65,.29,.095]], [[-44,11,61],65,[.47,.27,.14]], [[-3,0,199],122,[.30,1.08,1.55]]);
    frame.fx=fx=>{
      for(const [m,power] of plumes) shuttlePlume(fx,m,power);
      for(const panel of room.status) drawScreen(fx,panel,t);
      for(const z of [-181,-40,115,181]) fx.glow([0,26,z],17,cyan,.11,6);
      for(let i=0;i<11;i++) {
        const z=-177+(i*32+t*27)%350;
        fx.beam([-28,-31,z],[-28,-31,z+5],.50,.25,cyan,.54,.12,3);
        fx.beam([28,-31,z],[28,-31,z+5],.50,.25,cyan,.54,.12,3);
      }
    };
  } else if(name==='bridge'){
    frame.glass=[{mesh:room.glazing,opacity:.12},{mesh:room.displays,opacity:.19}];
    const y=Math.sin(t*.91)*.55;
    const lead=transform([0,4+y,11],t*.37+.18), markers=[];
    frame.glass.push({mesh:room.icon,model:lead,opacity:.26});
    for(let i=0;i<19;i++){
      const a=i*TAU/19+t*.29, radius=13+(i%4)*4.5;
      const model=transform([Math.cos(a)*radius,1.9+(i%4)*2.2+y,10+Math.sin(a)*radius*.69],t*.29);
      markers.push(model);
      frame.glass.push({mesh:room.pip,model,opacity:.15});
    }
    const windowShips=[];
    for(let i=0;i<10;i++){
      const pos=[(i%2===0?-1:1)*(92+i*25)+(t*2.4),-33+(i%4)*43,305+i*95+Math.sin(t*.41+i)*3.1];
      const model=transform(pos,.07), nearEscort=i%3!==0;
      objects.push({mesh:nearEscort?assets.guard:assets.vanguard,model,boost:.94});
      windowShips.push([model,nearEscort?V.guardNozzles:V.vanguardNozzles]);
    }
    lights.push([[0,9,12],58,[.31,.94,1.43]],[[0,0,62],102,[.59,.74,.87]], [[40,0,-31],44,[.20,.61,.96]],
      [[-43,0,-30],49,[.30,.58,.82]],[[36,18,21],43,[.32,.66,1.02]],[[-42,18,21],41,[.27,.58,.92]]);
    frame.fx=fx=>{
      for(const panel of room.panels) drawScreen(fx,panel,t);
      drawHoloShip(fx,lead,true);
      for(const model of markers) drawHoloShip(fx,model,false);
      for(const [model,nozzles] of windowShips) for(const [x,y,z,r] of nozzles){
        const a=point(model,[x,y,z]), b=point(model,[x,y,z-27]);
        fx.beam(a,b,r*.70,r*.20,ice,.55,0,2,cyan);
        fx.glow(a,r*1.28,cyan,.34);
      }
      for(let k=0;k<3;k++){
        const n=28, a0=t*(k%2===0?.32:-.37)+k;
        const r=13+6*k,y0=-2+k*2.7+y,c=k===2?displayWhite:displayInk;
        const p=j=>[Math.cos(a0+j*TAU/n)*r,y0,11+Math.sin(a0+j*TAU/n)*r*.69];
        for(let j=0;j<n;j++) if((j+2*k)%8<6) fx.beam(p(j),p(j+1),.14,.105,c,.72,.4,4);
      }
      fx.glow([0,-4,11],16,cyan,.40,7);
      for(let i=0;i<6;i++){
        const a=i*TAU/6+t*.3, a1=i*TAU/6+t*.3+.4;
        fx.beam([Math.cos(a)*8,-4,Math.sin(a)*6+11],[Math.cos(a1)*21,8,Math.sin(a1)*14+11],.23,.18,cyan,.22,.06);
      }
      for(let z=-44;z<55;z+=17) fx.glow([44,-5,z+6],5,cyan,.19,2);
    };
  } else if(name==='core'){
    const breath=.71+.19*Math.sin(t*1.53);
    objects.push({mesh:room.bright,boost:breath});
    const ys=CORE_ROTORS;
    for(let k=0;k<ys.length;k++){
      const a=(k%2===0?1:-1)*(t*(.18+k*.013)+k*.5);
      const y=ys[k]+Math.sin(t*.65+k)*1.8;
      objects.push({mesh:k%2===0?room.rotor:room.smallRotor,model:transform([0,y,0],a,.027*Math.sin(t*.53+k),.019*Math.cos(t*.6+k)),
        boost:.8+.2*Math.sin(t*1.3+k)});
      lights.push([[0,y,0],107,mul([.37,1.18,1.61],breath)]);
    }
    lights.push([[103,-28,-56],112,[.65,.34,.17]],[[58,71,-70],113,[.28,.53,.90]], [[-53,100,69],106,[.18,.47,.68]]);
    frame.fx=fx=>{
      for(let i=0;i<24;i++){
        const a=i*2.39+t*.42, y=-106+(i*19+t*(18+(i%4)*2))%214;
        const d=16+(i%5)*2.5, p=[Math.cos(a)*d,y,Math.sin(a)*d];
        fx.beam(add(p,[0,-4,0]),p,.27+(i%3)*.12,.46,cyan,.01,.78,3);
        if(i%3===0) fx.glow(p,3.4,cyan,.34);
      }
      for(let j=0;j<ys.length;j++){
        const z=ys[j], r=36-(j%2)*1.5, a=t*.79+j*1.56;
        const p=k=>[Math.cos(a+k*.15)*r,z+Math.sin(k*.27+t)*2.6,Math.sin(a+k*.15)*r];
        for(let k=0;k<19;k++) fx.beam(p(k),p(k+1),.55,.44,cyan,(k+1)/40,(k+2)/40,3);
        fx.glow([0,z,0],28,cyan,.13*breath,20);
      }
      for(const y of CORE_COLLARS) for(const s of [-1,1]){
        const a=42+(t*19+y+190)%59;
        fx.beam([s*a,y+6,0],[s*(a+10),y+6,0],.45,.6,cyan,.07,.8,3);
        fx.beam([0,y+6,s*a],[0,y+6,s*(a+10)],.45,.6,cyan,.07,.8,3);
      }
    };
  } else if(name==='rail'){
    frame.glass=[{mesh:room.glazing,opacity:.16}];
    for(let i=0;i<12;i++){
      const z=-177+i*31;
      for(const s of [-1,1]){
        const a=.5+.5*Math.sin(t*1.06+i*.39+s*.80);
        const y=-2+a*13;
        objects.push({mesh:room.jaw,model:transform([s*(14+a*2),y,z+10],0,0,s*(a-.5)*.22),boost:.67+a*.5});
        if(i%2===0) lights.push([[s*25,y,z+7],56,[1.12+.46*a,.44+.13*a,.15]]);
      }
    }
    lights.sort((a,b)=>Math.abs(a[0][2]-(-155+t*32))-Math.abs(b[0][2]-(-155+t*32)));
    lights.length=6;
    lights.push([[0,5,180],103,[2.25,1.02,.30]],[[0,19,-15],120,[.29,.71,.84]]);
    for(let i=0;i<16;i++){
      const phase=(g*41+i*57)%335;
      const s=i%2===0?1:-1, z=-174+phase,y=i%4<2?20:-25;
      objects.push({mesh:room.fuel,model:transform([s*7,y,z]),boost:.77+.3*Math.sin(i+g*2)});
    }
    frame.fx=fx=>{
      fx.glow([0,-1,208],33,gold,.29,20);
      for(let i=0;i<18;i++){
        const z=-175+(t*54+i*29)%347,s=i%2===0?1:-1;
        fx.beam([s*7,20,z-4],[s*7,20,z+7],1,.57,i%3===0?cyan:amber,0,.79,3);
        fx.beam([s*7,-25,z-3],[s*7,-25,z+5],.65,.44,cyan,0,.73,3);
      }
    };
  }
  return frame;
}


Object.assign(tideline, {ROOM_SCENES, buildRooms, shuttlePlume, roomFrame});
})(globalThis.Tideline);
