/* Segment A — ignition and the sealed corridor */
(function(){
  const {addScene,C,W,H,clamp,lerp,ease,out,hash,TAU}=MV;
  const metal='#20272d';
  function flash(g,t,at,len=.12,max=.9){const d=t-at;if(d<0||d>len)return 0;return max*(1-d/len)}
  function stepped(t,events){let v=events[0][1];for(const e of events)if(t>=e[0])v=e[1];return v}
  function opticalLayout(g,t,red=false){
    const c=g.ctx;
    g.gradientRect(0,0,W,H,red?[[0,'#27040b'],[.55,'#090204'],[1,'#020102']]:[[0,'#f2f6f7'],[.58,'#cbd5da'],[1,'#8e9ba3']]);
    if(!red){
      g.blueprintGrid(0,0,W,H,{step:60,color:'rgba(20,40,50,.13)',majorColor:'rgba(20,40,50,.24)',alpha:.9});
      for(let i=0;i<12;i++){const a=i/12*TAU;g.line([[960+Math.cos(a)*260,540+Math.sin(a)*260],[960+Math.cos(a)*690,540+Math.sin(a)*690]],'rgba(25,55,70,.18)',1)}
      for(let i=0;i<5;i++)g.ring(960,540,220+i*95,'rgba(30,65,80,.15)',1);
    }else{
      for(let i=0;i<16;i++)g.line([[0,i*72],[W,i*72-260]],'rgba(242,13,47,.13)',1);
      g.ring(960,540,360,C.red,2,.5);
    }
    g.micro('OPTICAL CALIBRATION / UNIT 07',92,102,{size:14,spacing:3,color:red?'#ff728a':'#31434e'});
    g.micro('FOCAL LENGTH 85 mm   ·   IRIS f / 1.4—16',92,972,{size:12,spacing:2,color:red?'#b84a5d':'#43545e'});
    g.crosshair(960,540,34,red?C.red:'#233d4b',.8);
    g.cornerMarks(110,140,1700,800,red?C.red:'#29424f',.65,28,1);
    const n=clamp(Math.floor((t*3.4)%12),1,16);
    g.text(String(red?n:1.4+n*.9).padStart(red?2:4,'0'),960,566,red?210:190,red?C.red:'#172832',{weight:200,align:'center',spacing:-4,alpha:.92});
    g.micro(red?'TERMINAL APERTURE':'EXPOSURE / '+String(n).padStart(2,'0'),960,650,{size:14,spacing:5,align:'center',color:red?'#ff516d':'#40545f'});
    // aperture scale
    const x0=520,y=824,w=880;
    g.line([[x0,y],[x0+w,y]],red?C.red:'#203844',2,.8);
    for(let i=0;i<33;i++){const x=x0+w*i/32;g.line([[x,y],[x,y-(i%4===0?24:12)]],red?C.red:'#203844',i%4===0?2:1,.75)}
    const p=clamp((t%1.2)/1.2);g.poly([[x0+w*p,y-34],[x0+w*p+12,y-20],[x0+w*p,y-6],[x0+w*p-12,y-20]],red?C.red:'#1b303c');
    g.micro('1.4        2.8        5.6        11       16',x0,y+42,{size:11,spacing:2,color:red?'#c3485d':'#41545e'});
  }

  addScene('A1',0,1.23,(g,t,l,d)=>{
    if(t<.033){g.fill('#000');return}
    opticalLayout(g,t,false);
    const events=[[.033,555],[.233,500],[.433,438],[.633,368],[.833,306],[1.033,254]];
    let inner=events[0][1],rot=0;
    for(let i=0;i<events.length;i++){const e=events[i];if(t>=e[0]){const nxt=events[i+1]?.[1]??e[1];inner=lerp(e[1],nxt,ease((t-e[0])/.08));rot+=(i+1)*.16}}
    const f=flash(g,t,.033,.16,1);if(f){g.rect(0,0,W,H,`rgba(255,255,255,${f})`)}
    g.iris(960,540,705,inner,{rotation:rot,blades:9});
    for(const e of events){const fl=flash(g,t,e[0],.1,.9);if(fl>0){g.sparks(960,540,46,inner+95,{progress:1,seed:e[0]*100,alpha:fl,color:'#fff4d6',accent:C.red,radius:inner+130})}}
    g.micro('FRAME 0001 / IGNITION',92,1002,{size:11,spacing:3,color:'#61717b'});
    g.grain(.035);
  });

  addScene('A2',1.23,2.43,(g,t,l,d)=>{
    if(t>=2.07){g.fill('#000');const p=clamp((t-2.13)/.3);if(t>=2.13){g.radial(960,540,80,[[0,`rgba(242,13,47,${.28*(1-p)})`],[1,'rgba(242,13,47,0)']]);g.circle(960,540,6,C.red);g.ring(960,540,18+p*80,C.red,1.3,.65*(1-p))}return}
    const red=t>=1.83;
    opticalLayout(g,t,red);
    let inner=560,rot=.4;
    const ev=[[1.233,560],[1.433,478],[1.633,392],[1.833,168]];
    for(let i=0;i<ev.length;i++){if(t>=ev[i][0]){const nx=ev[i+1]?.[1]??ev[i][1];inner=lerp(ev[i][0],nx,0);inner=lerp(ev[i][1],nx,ease((t-ev[i][0])/.07));rot+=.2}}
    if(t>2.02)inner=lerp(168,0,ease((t-2.02)/.05));
    const f=flash(g,t,1.233,.15,1);if(f)g.rect(0,0,W,H,`rgba(255,255,255,${f})`);
    if(red){g.rect(0,0,W,H,`rgba(242,13,47,${flash(g,t,1.833,.09,.22)})`)}
    g.iris(960,540,705,inner,{rotation:rot,hot:red});
    for(const at of [1.233,1.433,1.633,1.833]){const a=flash(g,t,at,.1,.9);if(a)g.sparks(960,540,34,inner+70,{seed:at*90,alpha:a,color:red?C.red:'#fff2cf',accent:C.red})}
    g.grain(.03);
  });

  addScene('A3',2.43,6.03,(g,t,l,d)=>{
    const z=stepped(t,[[2.43,.30],[3.63,.43],[4.83,.56],[5.43,.70],[5.73,.82]]);
    const flicker=.86+.14*Math.sin(t*9.1);
    g.corridor({zoom:z,bright:.72*flicker,pink:1,heart:'P03',person:'M08',lock:true,key:true,personScale:.72});
    if(z<.52){const a=1-clamp((z-.30)/.22);g.save();g.ctx.filter='blur(16px)';g.poly([[0,78],[150,110],[230,1002],[0,1002]],`rgba(7,11,15,${.82*a})`);g.line([[92,78],[168,1002]],`rgba(160,195,210,${.18*a})`,18);g.restore()}
    g.letterbox(78,78);
    g.micro('CORRIDOR / AXIS 00',92,118,{size:11,spacing:3,color:'#93a4ae'});
    g.micro('DIST '+String(Math.round(12.8-z*10.4)).padStart(4,'0')+' M',1818,118,{size:11,spacing:2,align:'right',color:'#93a4ae'});
    for(let i=0;i<12;i++){const y=250+i*48;g.line([[1828,y],[1810,y]],'#91a3ad',1,.5)}
    g.grain(.028);
  });

  addScene('A4',6.03,6.48,(g,t,l,d)=>{
    if(t>=6.22&&t<6.42){g.fill('#000');const p=clamp((t-6.22)/.2);g.line([[960-420*(1-p),540],[960+420*(1-p),540]],'#dcebf2',2,.9*(1-p));return}
    g.gradientRect(0,0,W,H,[[0,'#59646c'],[.45,'#303941'],[1,'#171e24']]);
    for(let y=0;y<H;y+=5)g.line([[0,y],[W,y+2]],'rgba(230,240,245,.045)',1);
    g.rect(250,120,80,840,'#11181e','#64727b',2);g.rect(274,120,2,840,'#96a5ae',1,.5);
    const cx=1000,cy=548,cut=t<6.13;
    if(cut){g.radial(cx,cy,340,[[0,'rgba(255,122,171,.55)'],[.25,'rgba(255,90,150,.22)'],[1,'rgba(255,80,140,0)']]);g.lightBeam(cx,cy,1510,900,150,'rgba(255,105,160,.16)')}
    g.circle(cx,cy,92,'#05080b','#a6b5be',5);g.circle(cx,cy,73,'#0b1116','#4d5c66',3);
    g.poly([[cx-43,cy+48],[cx+43,cy+48],[cx+67,cy+172],[cx-67,cy+172]],'#05080b','#9aaab4',4);
    const coreA=cut?Math.sin((t-6.03)*38)*.18:0;
    g.line([[cx-52*Math.cos(coreA),cy-52*Math.sin(coreA)],[cx+52*Math.cos(coreA),cy+52*Math.sin(coreA)]],cut?'#ff9dbf':'#74838d',7,cut?.9:.55);
    g.circle(cx,cy,14,cut?'#ffb2cd':'#151d24','#c4d1d8',2);
    g.micro('KEYHOLE / LOCK CORE',92,120,{size:12,spacing:3,color:'#b5c2c9'});
    g.micro(cut?'OVERRIDE DETECTED':'MECHANICALLY SEALED',1828,972,{size:12,spacing:3,align:'right',color:cut?'#ff9fba':'#9caab3'});
    g.cornerMarks(720,300,560,500,'#b9c8d0',.45,24,1);
    if(t>=6.13&&t<6.22){g.rect(0,0,W,H,`rgba(210,240,255,${flash(g,t,6.13,.09,.55)})`)}
    g.letterbox(78,78);g.grain(.03);
  });

  addScene('A5',6.48,6.93,(g,t,l,d)=>{
    const p=clamp(l/.19);g.gradientRect(0,0,W,H,[[0,'#30383e'],[1,'#151b20']]);
    for(let i=0;i<8;i++)g.line([[0,170+i*110],[W,170+i*110]],'rgba(210,225,232,.035)',1);
    if(t<6.67){
      const r=lerp(260,180,ease(p));g.cornerMarks(960-r,540-r*.56,r*2,r*1.12,C.cyan,.9,36,1.5);
      g.crosshair(960,540,110,C.cyan,.9);g.circle(960,540,9,C.red);g.ring(960,540,26,C.red,2,.8);
      for(let i=0;i<20;i++){const a=i/20*TAU;g.line([[960+Math.cos(a)*130,540+Math.sin(a)*130],[960+Math.cos(a)*(i%5===0?174:153),540+Math.sin(a)*(i%5===0?174:153)]],C.cyan,1,.65)}
      g.micro('X 000.000 / Y 000.000',1460,230,{size:12,spacing:2,color:'#9eb2bd'});
      g.micro('SCALE 1:200',92,900,{size:12,spacing:3,color:'#8fa2ad'});
    }else{
      const q=clamp((t-6.67)/.2);g.rect(0,0,W,H,`rgba(0,0,0,${q})`);const ww=760*(1-q);g.line([[960-ww/2,540],[960+ww/2,540]],'#e8f6ff',2,1-q);
    }
    g.letterbox(78,78);g.grain(.025);
  });

  addScene('A6',6.93,7.23,(g,t,l,d)=>{
    const flip=clamp((t-7.13)/.1),ang=flip*Math.PI/2,sx=Math.max(.025,Math.cos(ang));
    g.fill('#000');g.ctx.save();g.ctx.translate(960,540);g.ctx.scale(sx,1);g.ctx.translate(-960,-540);
    g.gradientRect(0,0,W,H,[[0,'#11171c'],[1,'#2a333a']]);
    g.rect(0,0,250,H,'#161d23','#58656e',3);g.rect(1670,0,250,H,'#161d23','#58656e',3);
    for(let x=40;x<250;x+=54){g.line([[x,0],[x,H]],'rgba(210,230,240,.07)',2);g.circle(x+18,120,5,'#070a0d','#78868f',1)}
    for(let x=1690;x<1920;x+=54){g.line([[x,0],[x,H]],'rgba(210,230,240,.07)',2);g.circle(x+18,120,5,'#070a0d','#78868f',1)}
    g.gradientRect(250,210,1420,660,[[0,'#0a1117'],[.5,'#111c24'],[1,'#060b10']]);
    g.rect(250,210,1420,660,null,'#87959e',20);g.rect(278,238,1364,604,null,'#c3d3dc',3);
    for(let i=1;i<5;i++){g.line([[278+i*273,238],[278+i*273,842]],'rgba(180,210,225,.07)',1);g.line([[278,238+i*151],[1642,238+i*151]],'rgba(180,210,225,.06)',1)}
    g.poly([[300,250],[800,250],[520,830],[300,830]],'rgba(225,245,255,.12)');
    g.poly([[1150,250],[1300,250],[900,830],[760,830]],'rgba(225,245,255,.07)');
    g.ctx.restore();
    if(flip>0){g.rect(960,0,3,H,`rgba(99,231,255,${flip})`);g.rect(0,0,960,H,`rgba(0,0,0,${flip*.78})`)}
    g.letterbox(78,78);g.grain(.025);
  });

  addScene('A7',7.23,13.23,(g,t,l,d)=>{
    const z=lerp(.08,.42,clamp(l/d));g.corridor({zoom:z,bright:.38,pink:.7,heart:'P03',person:'M08',lock:true,key:false,personScale:.72});
    // fixed, asynchronous architectural light seams
    for(let i=0;i<7;i++){const a=.12+.2*(.5+.5*Math.sin(t*(.7+i*.13)+i*2.1));g.rect(70+i*255,260+(i%3)*90,4,410,`rgba(99,231,255,${a})`)}
    g.line([[110,770],[1810,350]],'rgba(165,10,40,.55)',2);
    const lockA=t>=8.43,lockB=t>=10.83,tear=t>=12.03&&t<12.2;
    const chars='アイウエオカキクケコサシスセソタチツテト0123456789';
    function word(str,x,y,size,locked,seed){
      const c=g.ctx;c.save();c.font=`200 ${size}px ${MV.FONT}`;c.textBaseline='middle';
      const spacing=size*.045,total=g.measure(str,size,200,spacing);let xx=x-total/2;
      [...str].forEach((ch,i)=>{const show=locked?ch:chars[(Math.floor(t*14+i*7+seed)%chars.length)];const off=locked?0:(hash(i+seed+Math.floor(t*12))-.5)*18;g.text(show,xx+off,y+(locked?0:(hash(i*3+Math.floor(t*10))-.5)*8),size,'#c8d2d8',{weight:200,spacing:0,shadow:'rgba(180,225,245,.25)',shadowBlur:8});xx+=c.measureText(ch).width+spacing});c.restore();
    }
    // suspension cables and feet
    g.line([[610,0],[610,300]],'#7f8c94',2,.65);g.line([[1310,0],[1310,300]],'#7f8c94',2,.65);
    g.line([[610,895],[610,1010]],'#6f7c84',5,.7);g.line([[1310,895],[1310,1010]],'#6f7c84',5,.7);
    word('ヒバナ',960,310,150,lockA,3);word('-Reloaded-',960,805,104,lockB,11);
    for(const at of [8.43,10.83]){const f=flash(g,t,at,.16,.8);if(f>0)g.sparks(at<9?960:1110,at<9?310:805,22,at<9?260:210,{seed:at*50,alpha:f,color:'#eaf8ff',accent:C.red,width:1.2})}
    if(tear){for(let i=0;i<9;i++){const y=180+i*92,off=(hash(i+Math.floor(t*30))-.5)*150;g.clipRect(0,y,W,46,()=>{g.ctx.save();g.ctx.translate(off,0);word('ヒバナ',960,310,150,true,3);word('-Reloaded-',960,805,104,true,11);g.ctx.restore()});g.rect(0,y,W,2,`rgba(210,240,255,${.2+hash(i)*.35})`)}}
    if(lockA||lockB){g.cornerMarks(lockA?430:500,lockA?220:735,lockA?1060:920,lockA?180:150,C.cyan,.75,22,1);g.micro(lockA?'TITLE LOCK / A':'TITLE LOCK / B',lockA?455:525,lockA?250:765,{size:10,spacing:3,color:C.cyan});g.circle(lockA?1460:1390,lockA?250:765,4,C.red)}
    if(t>10.83){g.micro('作詞・作曲 / DECO*27　　編曲 / Rockwell',92,1000,{size:11,spacing:2,color:'#9aa8b1'});g.micro('ヒバナ -RELOADED- / HALF CUT',1828,1000,{size:10,spacing:2,align:'right',color:'#77858e'})}
    const endFade=clamp((t-12.97)/.22);if(endFade)g.rect(0,0,W,H,`rgba(190,220,235,${endFade*.2})`);
    g.letterbox(78,78);g.grain(.03);
  });

  addScene('A8',13.23,15.63,(g,t,l,d)=>{
    const p=out(clamp(l/.48)),z=lerp(.52,.78,p)+Math.sin(clamp((l-.48)/.3)*Math.PI)*.015;
    const fl=t>15.03&&t<15.13?.35:1;
    g.corridor({zoom:z,bright:.88*fl,pink:1,heart:'P03',person:'M08',lock:true,key:true,personScale:.72});
    const tight=t>=14.43?92:78;g.letterbox(tight,tight);
    g.micro('NO RESPONSE / ROOM 00',92,tight+34,{size:10,spacing:3,color:'#8b9ba5'});
    g.micro('LOCK STATUS : CLOSED',1828,tight+34,{size:10,spacing:3,align:'right',color:'#8b9ba5'});
    g.grain(.026);
  });

  addScene('A9',15.63,16.83,(g,t,l,d)=>{
    const steps=[[15.63,0],[15.77,.2],[15.92,.4],[16.07,.6],[16.22,.8],[16.36,1]];
    const z=stepped(t,steps),scale=lerp(1,1.65,ease(z));
    g.ctx.save();g.ctx.translate(1100,610);g.ctx.scale(scale,scale);g.ctx.translate(-1100,-610);
    g.gradientRect(-300,-200,2520,1480,[[0,'#68757d'],[.45,'#35424b'],[1,'#141c22']]);
    for(let y=-100;y<1280;y+=6)g.line([[-200,y],[2120,y+8]],'rgba(230,242,248,.04)',1);
    g.rect(380,60,1500,880,null,'#0b1116',34);g.rect(416,96,1428,808,null,'#9aa9b2',4);
    g.gradientRect(416,96,1428,808,[[0,'#111a21'],[.5,'#1d2a33'],[1,'#0a1117']]);
    for(let i=1;i<4;i++){g.line([[416+i*357,96],[416+i*357,904]],'rgba(180,210,225,.07)',1);g.line([[416,96+i*202],[1844,96+i*202]],'rgba(180,210,225,.06)',1)}
    g.radial(1100,180,480,[[0,`rgba(255,125,170,${.2+z*.28})`],[1,'rgba(255,100,160,0)']]);
    g.poly([[440,110],[990,110],[650,890],[440,890]],'rgba(230,245,255,.12)');
    g.poly([[1500,110],[1660,110],[1220,890],[1080,890]],'rgba(230,245,255,.06)');
    g.ctx.restore();
    const cx=1100,cy=610;
    for(const at of [16.44,16.59]){const age=t-at;if(age>=0&&age<.7){for(let j=0;j<2;j++)g.ripple(cx,cy,30+age*460+j*46,C.cyan,j===0?2.4:1.2,(1-age/.7)*(j===0?.9:.5))}}
    const pink=clamp(.15+z*.3+(t>=16.44?.28:0)+(t>=16.59?.35:0));g.radial(1100,170,500,[[0,`rgba(255,125,170,${pink*.45})`],[1,'rgba(255,100,160,0)']]);
    g.crosshair(cx,cy,42,C.cyan,.9);g.cornerMarks(cx-150,cy-110,300,220,C.cyan,.6,22,1);
    g.micro('CONTACT / X 1100 Y 610',1500,260,{size:11,spacing:2,color:'#b5c6cf'});
    g.micro('MAG '+scale.toFixed(2)+'×',1500,292,{size:11,spacing:2,color:'#b5c6cf'});
    for(let i=0;i<18;i++){const y=350+i*27;g.line([[1810,y],[1830,y]],'#b5c6cf',1,.55)}
    const cursorY=350+clamp((cy-350)/(1080-350))*17*27;g.poly([[1802,cursorY],[1792,cursorY-7],[1792,cursorY+7]],C.cyan);
    if(t>=16.44)g.boxText('コン',cx-110,cy+105,{size:34,cell:50,gap:8,progress:clamp((t-16.44)/.06),color:C.paper,border:'rgba(190,230,240,.75)'});
    if(t>=16.59)g.boxText('コン',cx+28,cy+105,{size:34,cell:50,gap:8,progress:clamp((t-16.59)/.06),color:C.paper,border:'rgba(190,230,240,.75)'});
    g.letterbox(92,92);g.grain(.028);
  });
})();
