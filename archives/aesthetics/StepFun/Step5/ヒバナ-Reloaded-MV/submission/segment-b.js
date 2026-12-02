/* Segment B — polished surfaces, signal failure and the advancing wall */
(function(){
  const {addScene,C,W,H,clamp,lerp,ease,out,hash,TAU}=MV;
  const mono=MV.MONO;
  function flash(g,t,at,len=.1,max=.8){const d=t-at;return d>=0&&d<len?max*(1-d/len):0}
  function reveal(t,start,dur,n){return clamp((t-start)/dur*n)}
  function archiveIcon(g,kind,x,y,w,h,alpha=1){
    g.save();g.ctx.globalAlpha=alpha;g.rect(x,y,w,h,'#11171c','#7b8a93',1);g.blueprintGrid(x+8,y+8,w-16,h-16,{step:24,color:'rgba(160,190,205,.12)',majorColor:'rgba(160,190,205,.2)',crosses:false});
    if(kind===0){g.heartPath(x+w*.5,y+h*.52,h*.25);g.ctx.strokeStyle='#aebdc5';g.ctx.lineWidth=2;g.ctx.stroke();g.line([[x+20,y+h*.25],[x+w*.48,y+h*.55],[x+w-20,y+h*.25]],'#aebdc5',2);g.circle(x+w*.5,y+h*.58,8,null,'#aebdc5',2)}
    if(kind===1){g.rect(x+w*.42,y+18,w*.16,h-36,'#06090c','#9aabb4',1);g.rect(x+w*.45,y+h*.62,w*.1,24,C.red);for(let i=0;i<7;i++)g.line([[x+w*.34,y+30+i*22],[x+w*.4,y+30+i*22]],'#9aabb4',1)}
    if(kind===2){g.rect(x+w*.27,y+22,w*.46,h-44,'#313d45','#9aabb4',2);g.rect(x+w*.34,y+h*.3,w*.32,h*.22,'#090e12','#72838d',2);g.circle(x+w*.72,y+h*.52,5,C.red)}
    g.micro(['B2 / HEART','B6 / MUTE','A8 / DOOR'][kind],x+10,y+h-8,{size:8,spacing:1,color:'#778791'});g.restore();
  }

  addScene('B1',16.83,18.63,(g,t,l,d)=>{
    g.gradientRect(0,0,W,H,[[0,'#59666f'],[.48,'#35434c'],[1,'#182229']]);
    for(let y=0;y<H;y+=7)g.line([[0,y],[W,y+3]],'rgba(225,240,248,.035)',1);
    g.blueprintGrid(0,0,W,H,{step:80,color:'rgba(190,220,235,.05)',majorColor:'rgba(190,220,235,.09)',crosses:true});
    const cx=1100,cy=610;
    for(const at of [16.44,16.59,17.43]){const age=t-at;if(age>=0&&age<1.6){for(let j=0;j<3;j++)g.ripple(cx,cy,40+age*520+j*58,j===0?C.cyan:'#b8d4df',j===0?2.2:1,(1-age/1.6)*(j===0?.8:.35))}}
    g.verticalText('コンコン',250,180,142,'rgba(224,239,245,.62)',{weight:200,step:164,alpha:.92});
    g.verticalText('優しくノックして',470,270,34,'rgba(223,238,245,.5)',{weight:300,step:49});
    g.micro('ETCHED GLASS / 01',92,120,{size:11,spacing:3,color:'#b4c5ce'});
    g.micro('REFRACTION INDEX 1.52',1828,120,{size:11,spacing:2,align:'right',color:'#b4c5ce'});
    const id=t<17.43?'D01':'M01';g.asset(id,1120,270,560,810,{mode:'contain',anchor:'bottom',filter:'brightness(.78) saturate(.72) contrast(1.08)'});
    g.glowLine([[1390,330],[1435,470],[1420,690],[1370,840]],'rgba(190,235,250,.5)',2,14,.55);
    g.crosshair(cx,cy,38,C.cyan,.85);g.circle(cx,cy,4,C.cyan);
    for(let i=0;i<22;i++){const y=260+i*27;g.line([[1812,y],[1830,y]],'#b9cbd4',1,.55)}
    g.poly([[1806,cy],[1794,cy-7],[1794,cy+7]],C.cyan);
    g.boxText('コンコン　優しくノックして',120,902,{size:22,cell:31,gap:6,progress:reveal(t,16.44,2.1,15),color:'#dceaf0',border:'rgba(190,220,232,.42)',fill:'rgba(8,13,17,.32)'});
    g.rect(0,0,W,78,'#000');g.rect(0,H-78,W,78,'#000');g.rect(0,0,18,H,'#0a0e12');g.rect(W-18,0,18,H,'#0a0e12');
    for(const x of [30,960,1890])for(const y of [30,1050])g.circle(x,y,5,'#161d22','#7b8b94',1);
    const f=flash(g,t,17.43,.12,.2);if(f)g.rect(0,0,W,H,`rgba(220,245,255,${f})`);
    g.grain(.032);
  });

  addScene('B2',18.63,21.18,(g,t,l,d)=>{
    g.gradientRect(0,0,W,H,[[0,'#dbe3e6'],[1,'#aebbc2']]);g.blueprintGrid(0,0,W,H,{step:48,color:'rgba(30,55,68,.14)',majorColor:'rgba(30,55,68,.24)',crosses:false});
    g.micro('SECTION A—A / HEART RECOVERY',92,120,{size:12,spacing:3,color:'#3d535f'});
    g.micro('SCALE 1:50 / REV 04',1828,120,{size:11,spacing:2,align:'right',color:'#3d535f'});
    // flanking rooms and thick central walls
    g.rect(150,235,520,560,null,'#314955',5);g.rect(1250,235,520,560,null,'#314955',5);
    g.rect(670,190,115,660,'#394b55','#1d323d',3);g.rect(1135,190,115,660,'#394b55','#1d323d',3);
    for(let y=220;y<830;y+=24){g.line([[675,y],[780,y+28]],'#1d323d',1,.7);g.line([[1140,y],[1245,y+28]],'#1d323d',1,.7)}
    for(const x of [360,1560]){g.rect(x-55,470,110,210,null,'#435b68',3);g.circle(x+35,575,5,'#6b0d20');g.line([[x-80,420],[x+80,420]],'#435b68',3)}
    // scan drones
    for(const x of [360,1560]){g.poly([[x,350],[x-42,385],[x+42,385]],'rgba(150,20,45,.18)','rgba(150,20,45,.4)',1);g.circle(x,350,7,null,'#6d7f89',1);g.line([[x,350],[x,440]],'rgba(150,20,45,.25)',1)}
    const beatPhase=(t-18.63)/.6,beat=Math.pow(Math.max(0,Math.sin(beatPhase*Math.PI)),6),beat2=Math.pow(Math.max(0,Math.sin((beatPhase-.45)*Math.PI)),8)*.55;
    const pulse=clamp(beat+beat2),cx=960,cy=520;
    if(pulse>.02){for(let i=0;i<3;i++)g.ring(cx,cy,250+i*105+pulse*35,`rgba(242,13,47,${pulse*(.48-i*.1)})`,3-i*.6);g.radial(cx,cy,360,[[0,`rgba(242,13,47,${pulse*.24})`],[1,'rgba(242,13,47,0)']])}
    g.save();g.heartPath(cx,cy,220+pulse*13);g.ctx.fillStyle='#26343d';g.ctx.fill();g.ctx.strokeStyle='#152833';g.ctx.lineWidth=6;g.ctx.stroke();g.ctx.clip();
    for(let i=0;i<15;i++)g.line([[cx-260+i*36,cy-240],[cx-120+i*36,cy+240]],'rgba(200,220,230,.12)',1);
    g.line([[cx,cy-230],[cx-18,cy-80],[cx+24,cy+10],[cx-8,cy+95],[cx,cy+230]],`rgba(242,13,47,${.35+pulse*.65})`,5);
    g.restore();
    // chains and lock
    for(const a of [[710,330],[1210,330],[710,710],[1210,710]]){g.line([a,[cx+(a[0]<cx?-80:80),cy+(a[1]<cy?-55:55)]],'#1b2b34',8);g.line([a,[cx+(a[0]<cx?-80:80),cy+(a[1]<cy?-55:55)]],'#71838d',2)}
    g.line([[760,520],[1160,520]],'#1b2b34',8);g.line([[760,520],[1160,520]],'#71838d',2);
    g.rect(cx-38,cy-28,76,64,'#394a54','#172831',3);g.ring(cx,cy-34,27,'#172831',8);g.circle(cx,cy-34,7,'#0c171d');g.rect(cx-5,cy-10,10,24,'#0c171d');
    // dimension lines and labels
    g.line([[150,880],[1670,880]],'#3a5260',1);for(let x=150;x<=1670;x+=190)g.line([[x,872],[x,888]],'#3a5260',1);
    g.micro('00        02        04        06        08 M',150,910,{size:10,spacing:2,color:'#49606c'});
    g.micro('HEART / CONFINEMENT',960,210,{size:11,spacing:4,align:'center',color:'#314955'});
    g.boxText('乗り込め　ココロの奪還戦',330,940,{size:23,cell:33,gap:7,progress:reveal(t,18.74,2.3,14),color:'#17303e',border:'rgba(28,55,70,.55)',fill:'rgba(235,242,245,.28)'});
    if(t>21.03){const p=clamp((t-21.03)/.15);g.ring(cx,cy,lerp(240,760,ease(p)),'#f2f6f8',lerp(3,18,p),.9);g.ring(cx,cy,lerp(240,690,ease(p)),'#101a21',lerp(8,26,p),1)}
    g.letterbox(78,78);g.grain(.025);
  });

  addScene('B3',21.18,22.83,(g,t,l,d)=>{
    let world=0;if(t>=21.93)world=1;if(t>=22.23)world=2;if(t>=22.53)world=3;
    if(world===0)g.gradientRect(0,0,W,H,[[0,'#28343c'],[1,'#0e151a']]);
    if(world===1){g.fill('#0a1419');g.blueprintGrid(0,0,W,H,{step:70,color:'rgba(99,231,255,.2)',majorColor:'rgba(99,231,255,.35)'});for(let i=0;i<8;i++)g.micro(String(Math.floor(t*30+i*17)%999).padStart(3,'0'),120+i*230,160+(i%3)*310,{size:14,spacing:2,color:C.cyan})}
    if(world===2){g.fill('#d9e2e6');for(let i=0;i<20;i++)g.line([[0,i*70],[W,i*70-380]],'#17242c',2,.65);g.text('妄想',460,570,260,'#101a21',{weight:800,align:'center'});g.ctx.save();g.ctx.translate(1920,0);g.ctx.scale(-1,1);g.text('妄想',460,570,260,'#101a21',{weight:800,align:'center'});g.ctx.restore()}
    if(world===3){g.fill('#080b0e');for(let i=0;i<5;i++)g.ring(960,540,170+i*110,i%2?C.red:'#d9e6ec',i%2?3:1,.55);for(let i=0;i<36;i++){const a=i/36*TAU;g.line([[960+Math.cos(a)*150,540+Math.sin(a)*150],[960+Math.cos(a)*720,540+Math.sin(a)*720]],'#b9cbd4',1,.4)}}
    if(world===0){
      for(const side of [-1,1]){const x=side<0?120:1510;g.rect(x,170,290,740,'#dbe3e6','#7c8d97',2);g.micro(side<0?'PLATE 01':'PLATE 02',x+20,210,{size:11,spacing:2,color:'#536772'});g.line([[x+25,250],[x+265,250]],'#899aa4',1);g.asset('G01',x+55,350,180,500,{mode:'contain',flip:side>0,filter:'contrast(1.2)'})}
    }
    const shrink=world===3?ease(clamp((t-22.7)/.13)):0,cx=lerp(960,790,shrink),cy=lerp(540,585,shrink),r=lerp(355,8,shrink);
    // strings to plate figures
    if(!shrink){g.line([[cx-150,cy+150],[350,650]],C.red,3,.9);g.line([[cx+150,cy+150],[1570,650]],C.red,3,.9);if(t>=21.63){g.line([[cx-150,cy+150],[350,650]],'#ff6b86',1,.8);g.line([[cx+150,cy+150],[1570,650]],'#ff6b86',1,.8)}}
    g.circle(cx,cy,r+18,'#05090c','#c7d7df',3);g.save();g.ctx.beginPath();g.ctx.arc(cx,cy,r,0,TAU);g.ctx.clip();g.gradientRect(cx-r,cy-r,r*2,r*2,[[0,'#26343d'],[1,'#0a1116']]);g.asset('M18',cx-r*1.05,cy-r*1.22,r*2.1,r*2.5,{mode:'contain',anchor:'bottom',filter:'saturate(.55) brightness(.82) contrast(1.1)'});g.restore();g.ring(cx,cy,r,'#e7f1f5',4,.95);
    if(t>=21.63&&!shrink)g.ring(cx,cy,r+42,'#dceaf0',2,.7);
    const col=world===2?'#13232c':C.paper;
    g.boxText('妄想',150,150,{size:42,cell:60,gap:10,progress:reveal(t,21.18,.25,2),color:world===2?'#efe7e8':C.red,border:'rgba(220,235,242,.6)'});
    g.boxText('ばかりが',150,240,{size:28,cell:40,gap:8,progress:reveal(t,21.5,.5,4),color:col,border:'rgba(220,235,242,.45)'});
    g.boxText('フラッシュして',1230,790,{size:32,cell:45,gap:8,progress:reveal(t,22.38,.45,8),color:col,border:'rgba(220,235,242,.5)'});
    g.micro('DELUSION / FRAME '+String(world+1).padStart(2,'0'),92,120,{size:11,spacing:3,color:world===2?'#405763':'#9fb2bc'});
    g.letterbox(78,78);g.grain(.03);
  });

  addScene('B4',22.83,24.03,(g,t,l,d)=>{
    g.gradientRect(0,0,W,H,[[0,'#c7d2d7'],[1,'#8e9da6']]);g.blueprintGrid(0,0,W,H,{step:60,color:'rgba(35,65,80,.16)',majorColor:'rgba(35,65,80,.25)',crosses:false});
    const snap=1-ease(clamp(l/.08));g.ctx.save();g.ctx.translate((1-snap)*30,0);
    g.micro('WALL SECTION / ROOM 03',92,120,{size:12,spacing:3,color:'#36505e'});
    // empty room behind section wall
    g.rect(930,210,720,610,null,'#36505e',4);g.line([[930,820],[1650,820]],'#36505e',4);
    for(let x=980;x<1620;x+=120)g.line([[x,250],[x,790]],'rgba(45,75,90,.15)',1);
    g.micro('VACANT / 6.0 × 4.8 × 3.2 M',1370,270,{size:11,spacing:2,color:'#4b6470'});
    // wall
    g.rect(790,150,140,730,'#3c4e59','#1d3542',3);for(let y=170;y<860;y+=22)g.line([[795,y],[925,y+35]],'#1d3542',1,.8);
    g.asset('M10',160,230,690,850,{mode:'contain',anchor:'bottom',filter:'brightness(.82) saturate(.55) contrast(1.08)'});
    g.glowLine([[735,360],[790,420],[790,700],[745,780]],'rgba(225,245,255,.6)',2,14,.5);
    // stress contours from palm
    for(let i=0;i<5;i++){const r=50+i*44+Math.sin(t*8+i)*3;g.ctx.save();g.ctx.beginPath();g.ellipse(790,585,r,r*.72,0,Math.PI*.55,Math.PI*1.45);g.ctx.strokeStyle=`rgba(60,160,190,${.5-i*.07})`;g.ctx.lineWidth=1.5;g.ctx.stroke();g.ctx.restore()}
    g.micro('STRESS '+(12+Math.floor(Math.sin(t*9)*4))+'.4 kPa',830,880,{size:11,spacing:2,color:'#36505e'});
    if(t>=23.43){const p=clamp((t-23.43)/.12);g.poly([[160,430],[160+1500*p,390],[160+1500*p,455],[160,495]],'rgba(242,246,248,.94)');g.ctx.save();g.ctx.translate(1210,650);g.ctx.rotate(-.12);g.ctx.strokeStyle='#7b0d24';g.ctx.lineWidth=5;g.ctx.strokeRect(-95,-48,190,96);g.ctx.strokeRect(-82,-35,164,70);g.micro('ARCHIVED',0,7,{size:20,spacing:4,align:'center',color:'#7b0d24'});g.ctx.restore()}
    // ECG paper baseline
    const y=650;g.line([[120,y],[1800,y]],'#48606c',2,.8);
    if(t>=23.85){const p=clamp((t-23.85)/1.1);g.ctx.save();g.ctx.beginPath();g.rect(120,y-120,1680*p,240);g.ctx.clip();const pts=[[120,y]];for(let x=120;x<1800;x+=8){let yy=y;const q=(x-120)%150;if(q>55&&q<68)yy-=65;if(q>=68&&q<78)yy+=38;if(q>=78&&q<88)yy-=12;pts.push([x,yy])}g.line(pts,C.red,3,.95);g.ctx.restore();g.boxText('加速するパルス　答えはどこだろう',1180,850,{size:20,cell:29,gap:6,progress:reveal(t,23.85,.8,17),color:'#263e4b',border:'rgba(35,65,80,.45)'})}
    g.ctx.restore();
    if(t>23.94){const p=clamp((t-23.94)/.09);g.poly([[0,0],[W*p,0],[W*p-260,H],[0,H]],'rgba(20,35,43,.86)');g.line([[W*p,0],[W*p-260,H]],C.cyan,5,.8)}
    g.letterbox(78,78);g.grain(.025);
  });

  addScene('B5',24.03,26.43,(g,t,l,d)=>{
    g.fill('#0b1116');g.radial(700,520,900,[[0,'rgba(35,75,88,.24)'],[1,'rgba(0,0,0,0)']]);
    // incoming scan wipe
    const intro=clamp(l/.12);if(intro<1){g.poly([[0,0],[W*intro,0],[W*intro-300,H],[0,H]],'rgba(50,160,190,.28)');g.line([[W*intro,0],[W*intro-300,H]],C.cyan,5,.8)}
    const x=150,y=170,w=690,h=740;
    g.rect(x,y,w,h,'#14232b','#6d8793',2);g.rect(x+10,y+10,w-20,54,'#0b171e','#4d6975',1);
    g.micro('CH 21 / NARROW BAND',x+28,y+44,{size:12,spacing:2,color:'#9fc6d3'});
    for(let i=0;i<12;i++){const a=.25+.75*Math.abs(Math.sin(t*8+i*1.7));g.rect(x+w-155+i*9,y+24,5,24,`rgba(99,231,255,${a})`)}
    const jitter=Math.sin(t*53)>.965?3:0;
    g.clipRect(x+18,y+76,w-36,500,()=>{g.ctx.save();g.ctx.translate(jitter,0);g.asset('T03',x+18,y+76,w-36,500,{mode:'cover',anchor:'bottom',filter:'saturate(.35) brightness(.66) contrast(1.25)'});g.ctx.restore()});
    g.rect(x+18,y+76,w-36,500,null,'#4b6c79',1);
    // signal scan and sparse compression blocks
    const scanY=y+76+((t*180)%500);g.rect(x+18,scanY,w-36,16,'rgba(150,245,255,.1)');
    for(let i=0;i<28;i++){const bx=x+25+hash(i*3.1)* (w-70),by=y+90+hash(i*7.7)*470;g.rect(bx,by,8+hash(i)*42,2+hash(i*2)*6,`rgba(190,245,255,${.025+hash(i*5)*.06})`)}
    g.scanlines(.18,4,'#001014');
    g.rect(x+18,y+596,w-36,70,'#08151c','#365763',1);
    g.boxText(t<26.16?'加速するパルス　答えはどこだろう':'さあさあ弱音はミュートして',x+30,y+612,{size:16,cell:23,gap:4,progress:reveal(t,t<26.16?23.85:26.16,.9,18),color:'#a8e9f5',border:'rgba(120,210,230,.45)',fill:'rgba(0,0,0,.18)'});
    g.micro('48 kbps / MONO / FILTER ON',x+28,y+700,{size:10,spacing:2,color:'#668d9b'});
    g.micro('SIGNAL '+String(Math.floor(62+Math.abs(Math.sin(t*11))*35)).padStart(3,'0')+'%',x+w-28,y+700,{size:10,spacing:2,align:'right',color:'#668d9b'});
    // right field ECG
    g.micro('PULSE MONITOR / 200 BPM',960,190,{size:12,spacing:3,color:'#71858f'});
    const base=650,pts=[[900,base]];const step=t>=25.23?4:8;
    for(let xx=900;xx<=1840;xx+=step){const q=(xx-900)%(t>=25.23?88:160);let yy=base;if(q>36&&q<48)yy-=80;if(q>=48&&q<60)yy+=46;if(q>=60&&q<72)yy-=18;pts.push([xx,yy])}
    g.line(pts,C.red,3,.95);g.glowLine(pts,C.red,1.2,12,.4);
    for(let i=0;i<8;i++){const x0=930+i*115;g.line([[x0,700],[x0+70,700]],'#566771',1,.45)}
    g.text(String(Math.floor(132+Math.abs(Math.sin(t*8))*56)),1780,810,92,C.red,{weight:200,align:'right',spacing:-3});
    g.micro('BPM',1780,842,{size:12,spacing:4,align:'right',color:'#8a4b58'});
    g.boxText('答えはどこだろう',1060,900,{size:22,cell:32,gap:7,progress:reveal(t,24.8,1.1,9),color:'#c6d4da',border:'rgba(190,215,225,.35)'});
    if(t>26.36){const p=clamp((t-26.36)/.07);for(let i=0;i<6;i++)g.rect(0,220+i*120,W*p,3,`rgba(99,231,255,${.5-i*.06})`)}
    g.letterbox(78,78);g.grain(.035);
  });

  addScene('B6',26.43,28.23,(g,t,l,d)=>{
    g.gradientRect(0,0,W,H,[[0,'#101519'],[1,'#030506']]);g.radial(960,520,680,[[0,'rgba(80,100,112,.13)'],[1,'rgba(0,0,0,0)']]);
    const line='さあさあ弱音はミュートして',n=line.length,p=reveal(t,26.43,1.2,n),done=t>=27.63;
    const x=880,y=170,w=160,h=740;
    g.rect(x-70,y-30,w+140,h+60,'#20292f','#697983',2);g.rect(x,y,w,h,'#090d10','#46555f',2);
    for(let i=0;i<26;i++){const yy=y+22+i*(h-44)/25;g.line([[x-42,yy],[x-18,yy]],'#84949d',1,.65);g.micro(String(26-i).padStart(2,'0'),x-52,yy+4,{size:9,spacing:0,align:'right',color:'#64757f'})}
    for(let i=0;i<9;i++){g.rect(x+w+34,y+30+i*72,16,44,i/9<p?'#d7e6ec':'#26343c');if(i/9<p)g.rect(x+w+34,y+30+i*72,16,44,`rgba(242,13,47,${.3+i*.05})`)}
    const fy=lerp(y+50,y+h-82,ease(p));g.rect(x+12,fy-82,w-24,164,`rgba(242,13,47,${.12*p})`);
    g.rect(x+26,fy-42,w-52,84,'#c4cdd2','#f2f6f8',2);g.rect(x+38,fy-31,w-76,62,'#1b242a');for(let i=0;i<7;i++)g.line([[x+44,fy-24+i*8],[x+w-44,fy-24+i*8]],'#71808a',1,.65);
    g.line([[x+w/2,fy],[x+w/2+120,fy]],'#9fb0ba',1,.55);
    g.boxText(line,1190,250,{size:30,cell:43,gap:9,vertical:true,progress:p,color:t>=27.0&&t<27.63?C.red:'#c5d1d7',border:'rgba(190,215,225,.38)'});
    g.micro('CHANNEL 04 / SOFTNESS',910,132,{size:11,spacing:3,color:'#7c8e98'});
    if(done){
      const q=clamp((t-27.63)/.12);g.rect(0,0,W,H,`rgba(255,255,255,${flash(g,t,27.63,.08,.7)})`);
      g.radial(960,540,360,[[0,'rgba(242,13,47,.16)'],[1,'rgba(242,13,47,0)']]);g.circle(960,540,126,null,C.red,20);g.line([[875,455],[1045,625]],C.red,20);g.cornerMarks(760,340,400,400,C.red,.65,26,1);
      g.boxText('て',960,730,{size:28,cell:40,progress:reveal(t,27.63,.2,1),color:'#73828b',border:'rgba(140,160,170,.3)'});
      g.ring(960,540,180+q*180,'#dce8ee',1.5,.5*(1-q));
    }
    g.letterbox(78,78);g.grain(.03);
  });

  addScene('B7',28.23,30.79,(g,t,l,d)=>{
    g.gradientRect(0,0,W,H,[[0,'#11181e'],[1,'#070b0f']]);g.blueprintGrid(0,0,W,H,{step:54,color:'rgba(160,195,212,.09)',majorColor:'rgba(160,195,212,.16)',crosses:true});
    const pull=out(clamp((t-28.83)/.24)),fw=lerp(1920,570,pull),fh=fw*9/16,fx=(W-fw)/2,fy=(H-fh)/2;
    // surrounding hollow characters
    if(t>=29.28){const a=clamp((t-29.28)/.15);g.text('躊',390,710,330,'rgba(0,0,0,0)',{weight:200,stroke:'rgba(205,225,235,.22)',strokeWidth:2,alpha:a});g.text('躇',1510,710,330,'rgba(0,0,0,0)',{weight:200,stroke:'rgba(205,225,235,.18)',strokeWidth:2,alpha:a})}
    // archives
    if(t>=29.13)archiveIcon(g,0,180,260,260,180,clamp((t-29.13)/.1));
    if(t>=29.28)archiveIcon(g,1,1480,260,260,180,clamp((t-29.28)/.1));
    if(t>=29.73)archiveIcon(g,2,1330,720,300,210,clamp((t-29.73)/.1));
    for(const a of [[440,440],[1480,440],[1480,830]])g.line([a,[fx+fw/2,fy+fh/2]],'rgba(160,195,212,.25)',1,[5,7]);
    if(pull<1){for(let i=0;i<18;i++){const a=i/18*TAU;g.line([[960+Math.cos(a)*fw*.55,540+Math.sin(a)*fh*.55],[960+Math.cos(a)*fw*.8,540+Math.sin(a)*fh*.8]],'rgba(210,230,240,.18)',1)}}
    g.rect(fx-8,fy-8,fw+16,fh+16,'#05090c','#c7d7df',2);g.cornerMarks(fx-24,fy-24,fw+48,fh+48,C.cyan,.7,24,1);
    g.save();g.ctx.beginPath();g.ctx.rect(fx,fy,fw,fh);g.ctx.clip();g.gradientRect(fx,fy,fw,fh,[[0,'#27353e'],[1,'#0a1116']]);g.asset('D03',fx+fw*.15,fy+fh*.04,fw*.7,fh*.94,{mode:'contain',anchor:'bottom',filter:'brightness(.82) saturate(.65) contrast(1.12)'});g.crosshair(fx+fw/2,fy+fh/2,20,C.red,.8);g.restore();
    g.micro('ORIGIN / HESITATION',W/2,fy-42,{size:10,spacing:3,align:'center',color:'#81949f'});
    g.boxText('くだらないことで',fx+20,fy+22,{size:18,cell:26,gap:5,progress:reveal(t,28.3,.8,9),color:'#d2dfe5',border:'rgba(200,225,235,.4)'});
    const typed='躊躇して';const count=Math.floor(clamp((t-29.43)/1.1)*typed.length);const shown=typed.slice(0,Math.max(0,count-(t>30.18&&t<30.34?1:0)));g.boxText(shown,W/2,fy+fh+44,{size:28,cell:40,gap:8,align:'center',progress:1,color:'#dce8ed',border:'rgba(200,225,235,.45)'});if(Math.floor(t*3)%2===0)g.rect(W/2+shown.length*24,fy+fh+50,2,34,C.cyan);
    if(t>30.03||t>30.63){/* two tightening passes are carried by the frame scale */}
    const tight=1-(t>30.03?.035:0)-(t>30.63?.035:0);g.ctx.save();g.ctx.translate(W/2,H/2);g.ctx.scale(tight,tight);g.ctx.translate(-W/2,-H/2);
    g.cornerMarks(fx-24,fy-24,fw+48,fh+48,C.cyan,.45,24,1);g.ctx.restore();
    if(t>30.68){const p=clamp((t-30.68)/.11);g.ctx.save();g.ctx.translate(W/2,H/2);g.ctx.rotate(p*.025);g.ctx.translate(-W/2,-H/2);g.rect(0,0,W,H,null,`rgba(210,235,245,${p*.5})`,2);g.ctx.restore()}
    g.letterbox(78,78);g.grain(.03);
  });

  addScene('B8',30.79,33.03,(g,t,l,d)=>{
    const settle=ease(clamp(l/.12));g.ctx.save();g.ctx.translate(W/2,H/2);g.ctx.rotate((1-settle)*-.025);g.ctx.translate(-W/2,-H/2);
    g.gradientRect(0,0,W,H,[[0,'#4b575f'],[.55,'#2b353c'],[1,'#11181d']]);
    for(let y=0;y<H;y+=7)g.line([[0,y],[W,y+2]],'rgba(230,240,245,.045)',1);
    for(let x=0;x<W;x+=240)g.line([[x,0],[x,H]],'#121a20',5);for(const y of [210,540,870])g.line([[0,y],[W,y]],'#131c22',6);
    // diagonal hard shadow
    g.poly([[0,0],[1040,0],[760,H],[0,H]],'rgba(4,7,10,.58)');
    g.text('冗談',900,500,300,'#10171c',{weight:800,align:'center',spacing:8});g.ctx.save();g.ctx.beginPath();g.ctx.moveTo(0,0);g.ctx.lineTo(1040,0);g.ctx.lineTo(760,H);g.ctx.lineTo(0,H);g.ctx.closePath();g.ctx.clip();g.text('冗談',900,500,300,'#d8e3e8',{weight:800,align:'center',spacing:8});g.ctx.restore();g.text('ばかりね？',1220,610,82,'#d8e3e8',{weight:400,align:'center',spacing:5});
    g.asset('M21',130,220,650,860,{mode:'contain',anchor:'bottom',filter:'brightness(.7) saturate(.55) contrast(1.12)'});
    g.glowLine([[320,280],[370,470],[350,780],[300,900]],'rgba(220,240,250,.45)',2,14,.5);
    function slot(x,y,w,h,at,src,dir){
      if(t<at)return;const p=out(clamp((t-at)/.18)),xx=lerp(dir>0?W+200:-200,x,p);g.ctx.save();g.ctx.translate(xx+w/2,y+h/2);g.ctx.rotate(dir*.08);g.ctx.translate(-xx-w/2,-y-h/2);g.rect(xx,y,w,h,'#0b1014','#8999a3',3);g.rect(xx+14,y+14,w-28,h-28,'#1b262d','#5b6d78',2);g.save();g.ctx.beginPath();g.ctx.rect(xx+20,y+20,w-40,h-40);g.ctx.clip();g.asset('M21',xx+20,y+20,w-40,h-40,{source:src,mode:'cover',filter:'saturate(.35) brightness(.88) contrast(1.18)'});g.restore();g.micro(dir>0?'REEL A':'REEL B',xx+22,y+h-24,{size:9,spacing:2,color:'#9fb1bb'});g.ctx.restore();
    }
    slot(1270,170,420,270,31.23,[480,260,520,330],1);slot(1120,590,470,290,31.83,[260,520,700,480],-1);
    // three painted laugh arcs
    const laughs=[32.13,32.43,32.73];
    laughs.forEach((at,i)=>{if(t<at)return;const p=out(clamp((t-at)/.16));g.ctx.save();g.ctx.translate(960,650+i*55);g.ctx.rotate((i%2?-.08:.08));g.ctx.scale(1,p);g.ctx.beginPath();g.ctx.moveTo(-1050,0);g.ctx.bezierCurveTo(-520,-210-i*35,520,-210-i*35,1050,0);g.ctx.bezierCurveTo(520,160+i*45,-520,160+i*45,-1050,0);g.ctx.strokeStyle=i===2?'#c70929':C.red;g.ctx.lineWidth=34+i*13;g.ctx.lineCap='round';g.ctx.stroke();g.ctx.beginPath();g.ctx.moveTo(-1020,4);g.ctx.bezierCurveTo(-500,-170-i*30,500,-170-i*30,1010,2);g.ctx.strokeStyle='rgba(90,0,17,.55)';g.ctx.lineWidth=5;g.ctx.stroke();g.ctx.restore();g.boxText(['あっ','はっ','は'][i],-330+i*620,700+i*48,{size:52,cell:72,gap:10,progress:clamp((t-at)/.08),color:'#fff1f2',border:'rgba(255,230,235,.75)',fill:'rgba(90,0,17,.28)'})});
    g.micro('FALSE SMILE / TAKE '+String(laughs.filter(a=>t>=a).length).padStart(2,'0'),92,120,{size:11,spacing:3,color:'#bac9d1'});
    g.ctx.restore();
    if(t>=32.93){const p=clamp((t-32.93)/.1);g.rect(W*(1-p),0,W*p,H,'#000')}
    g.letterbox(78,78);g.grain(.032);
  });

  addScene('B9',33.03,36.03,(g,t,l,d)=>{
    const close=t>=34.83,red=t>=35.73;
    if(!close){
      g.gradientRect(0,0,W,H,[[0,'#1a2228'],[1,'#070b0e']]);
      const push=steppedB(t);const left=lerp(-220,720,push);
      g.poly([[0,0],[left,120],[left,920],[0,H]],'#37434b','#5e6c75',2);g.poly([[W,0],[1450,160],[1450,900],[W,H]],'#252f36','#4d5c65',2);
      for(let y=160;y<900;y+=120)g.line([[0,y],[left,y+40]],'rgba(210,225,232,.09)',2);
      g.text('壊せない壁',left-80,570,190,'#10181e',{weight:800,align:'center',spacing:4});
      if(t>=33.5){const sx=lerp(left-520,left+520,clamp((t-33.5)/1.33));g.clipRect(sx-34,300,68,430,()=>g.text('壊せない壁',left-80,570,190,'rgba(225,243,250,.82)',{weight:800,align:'center',spacing:4}));g.glowLine([[sx,330],[sx,700]],'rgba(220,245,255,.55)',2,14,.55)}
      g.micro('UNBREAKABLE / 03',92,120,{size:11,spacing:3,color:'#91a3ad'});
      g.asset('M10',1120,170,650,900,{mode:'contain',anchor:'bottom',filter:'brightness(.55) saturate(.45) contrast(1.18)'});
      g.glowLine([[1510,210],[1460,500],[1490,850]],'rgba(220,240,250,.5)',2,16,.55);
      const side=clamp(push)*110;g.rect(0,0,78+side,H,'#000');g.rect(W-78-side,0,78+side,H,'#000');
      g.boxText('が',300,150,{size:24,cell:34,progress:reveal(t,33.5,.2,1),color:'#d4e0e6',border:'rgba(210,230,240,.4)'});
      g.boxText('キスを迫るでしょう',430,142,{size:22,cell:31,gap:6,progress:reveal(t,33.65,1.1,10),color:'#d4e0e6',border:'rgba(210,230,240,.4)'});
      g.micro('FIELD WIDTH '+String(Math.round(8.4-push*5.1)).padStart(3,'0')+' CM',1828,120,{size:10,spacing:2,align:'right',color:'#91a3ad'});
      const f=flash(g,t,33.63,.08,.12)+flash(g,t,34.23,.08,.12);if(f)g.rect(0,0,W,H,`rgba(220,240,250,${f})`);
    }else{
      g.fill('#020304');g.asset('M10',420,-120,1120,1240,{source:[420,80,760,760],mode:'cover',filter:'brightness(.68) saturate(.32) contrast(1.22)'});
      const slit=lerp(150,34,clamp((t-34.83)/1.05));g.rect(0,540-slit/2,W,slit,red?'rgba(120,5,28,.12)':'rgba(220,240,250,.08)');g.glowLine([[0,540-slit/2],[W,540-slit/2]],red?'#c30828':'#f4fbff',2,22,.85);g.glowLine([[0,540+slit/2],[W,540+slit/2]],red?'#8f061f':'#cfe8f2',1.5,16,.55);
      g.rect(0,0,W,540-slit/2,'rgba(0,0,0,.90)');g.rect(0,540+slit/2,W,H-540-slit/2,'rgba(0,0,0,.92)');
      if(t>=35.88){const p=out(clamp((t-35.88)/.15));g.rect(0,0,W,H,'#000');const x2=lerp(-200,2120,p),y2=lerp(900,80,p);g.line([[0,900],[x2,y2]],'#7f071d',7,.95);g.glowLine([[0,900],[x2,y2]],'#c30828',2,18,.6)}
    }
    g.letterbox(78,78);g.grain(.028);
  });
  function steppedB(t){if(t<33.63)return 0;if(t<34.23)return .34;if(t<34.83)return .68;return 1}
})();
