(() => {
  'use strict';
  const C=window.FilmCore;
  const {W,H,TAU,clamp,lerp,ease,easeOut,fract,hash,esc,f,px,pt,pts,star,circle,rect,ellipse,line,path,text,cloud,pelicanBike,pelicanBody,bikeFrame,wheel,envelope,stampIcon,titleCard,riderDistance,arrivalX}=C;
  const TAU2=TAU;
  function alpha(t){return clamp(t/.22)*clamp((1.95-t)/.35);}
  function localFade(t,inA=.15,outA=5.8){return clamp(t/inA)*clamp((6-t)/outA);}
  function sceneIntro(t){
    let s=rect(0,0,W,H,'#f3eee4')+rect(0,0,W,H,'url(#woodgrain)','opacity=".12"');
    s+=`<g opacity=".35">${line(110,90,1810,90,'#bdb3a1',1)}${line(110,990,1810,990,'#bdb3a1',1)}${text(110,70,'A FILM IN TWENTY-TWO MOVING STYLES',13,'#8d8373','font-family="monospace" letter-spacing="4"')}${text(1810,1020,'149 SEC / 120 BPM / SVG',12,'#8d8373','text-anchor="end" font-family="monospace" letter-spacing="2"')}</g>`;
    const l1='画一只骑自行车的鹈鹕。', n1=Math.floor(clamp((t-.15)/1.7)*l1.length);
    s+=text(220,205,l1.slice(0,n1),43,'#292720','font-family="Microsoft YaHei,sans-serif" font-weight="500" letter-spacing="3"');
    if(t<2.1&&fract(t*3)<.55)s+=rect(224+n1*45,169,3,48,'#292720');
    const draw=ease(clamp((t-.65)/1.65));
    s+=`<g transform="translate(380 800) scale(1.15)" opacity=".96">`;
    s+=`<g fill="none" stroke="#292720" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${px(1400*draw)} 1400">`;
    s+=circle(0,0,52,'none')+circle(150,0,52,'none')+path('M0 0L70 -3L54 -78L0 0M54 -78L125 -78L70 -3L150 0L125 -78M125 -78L119 -104L145 -111');
    s+=ellipse(56,-108,48,43,'none')+path('M69 -131C64 -154 74 -174 98 -181C114 -187 122 -174 115 -158L192 -166L120 -151C103 -118 93 -91 82 -83');
    s+=path('M28 -121Q52 -140 75 -116Q57 -90 32 -92');
    s+=path('M132 -118H184L176 -76H141ZM138 -108H180M143 -96H178M145 -85H175');
    s+='</g></g>';
    // envelope falls under gravity, with a small paper flutter
    if(t>2.05){
      const q=clamp((t-2.05)/.9), fy=lerp(-120,675,easeOut(q)), rot=Math.sin(q*TAU*2)*12*(1-q);
      s+=envelope(380+150*1.15+12,fy,1.05,{style:'folded',angle:rot,stamp:0});
      if(q>.92&&t<2.7){const r=(t-2.7)*90;s+=ellipse(564,678,35+r,8+r*.2,'none','stroke="#a89b86" stroke-width="2" opacity=".5"');}
    }
    const l2='把这封信送到画风的尽头。',n2=Math.floor(clamp((t-3.0)/.9)*l2.length);
    if(n2>0)s+=text(220,945,l2.slice(0,n2),37,'#b23f33','font-family="Microsoft YaHei,sans-serif" font-weight="600" letter-spacing="2"');
    if(t>4.05){
      const q=easeOut(clamp((t-4.05)/.95));
      s+=`<g transform="translate(${px(q*155)} 0)">${pelicanBike(545,800,1.15,{kind:'line',distance:q*C.wheelC,main:'#f3eee4',beak:'#f3eee4',frame:'#292720',tire:'#292720',rim:'#292720',spoke:'#292720',basket:false})}<path d="M531 665H592L582 713H541ZM537 675H588M540 687H585M542 699H583" fill="none" stroke="#292720" stroke-width="3"/>${envelope(727,688,.52,{style:'folded',angle:-4,stamp:0,fill:'#f3eee4',stroke:'#292720'})}</g>`;
      s+=path(`M${180+q*155} 865Q${480+q*100} 830 ${860+q*240} 865`,'none','stroke="#b23f33" stroke-width="3" stroke-dasharray="10 14" opacity=".5"');
    }
    // a small folded recipient corner, never readable yet
    if(t>3.05)s+=path('M1595 748L1700 780L1595 812Z','#ddd3c0','stroke="#a99b86" stroke-width="2"')+text(1648,793,'?',30,'#9b8e7b','text-anchor="middle" font-family="Georgia,serif"');
    return s;
  }

  function sceneOutro(t){
    let s=rect(0,0,W,H,'#f3eee4')+rect(0,0,W,H,'url(#woodgrain)','opacity=".1"');
    s+=text(120,92,'FINAL DELIVERY / 22 OF 22',13,'#968b79','font-family="monospace" letter-spacing="4"');
    if(t<2.2){
      const q=ease(clamp(t/1.2));
      s+=`<g transform="translate(${px(lerp(480,850,q))} 820) scale(1.05)">${pelicanBike(0,0,1,{kind:'line',distance:q*C.wheelC,basket:false,frame:'#292720',tire:'#292720',rim:'#292720',spoke:'#292720'})}</g>`;
      s+=path('M350 888Q800 920 1530 888','none','stroke="#b8ab96" stroke-width="2" stroke-dasharray="8 12"');
    }
    if(t>1.7&&t<5.2){
      const q=clamp((t-1.7)/3.5), cx=960,cy=lerp(760,520,ease(clamp((t-1.7)/.8))),sc=lerp(1.8,3.1,ease(q));
      if(t<3.0)s+=pelicanBike(960,970,.5,{kind:'line',distance:0,basket:false,frame:'#292720',tire:'#292720',rim:'#292720',spoke:'#292720',opacity:clamp((3.0-t)/.5)});
      s+=`<g transform="translate(${cx} ${cy}) scale(${sc}) translate(${-cx} ${-cy})">`;
      s+=envelope(cx,cy,1,{w:210,h:135,stamp:null,fill:'#f7f0df',stroke:'#8c7b61'});
      for(let i=0;i<22;i++){
        const col=i%6,row=Math.floor(i/6),x=cx-78+col*31,y=cy-43+row*26;
        const lit=t>2.0+i*.115;
        s+=stampIcon(i,x,y,.28,(i%3-1)*8,true);
        if(lit)s+=circle(x,y,18,'url(#lampGlow)');
      }
      s+='</g>';
      s+=text(960,1000,`已盖邮戳 ${Math.min(22,Math.floor(clamp((t-2)/2.5)*22))} / 22`,18,'#8e7e67','text-anchor="middle" font-family="monospace" letter-spacing="4"');
    }
    if(t>=5.2&&t<9.25){
      const q=ease(clamp((t-5.2)/.9));
      s+=`<g transform="translate(960 510) scale(${lerp(1.5,1,q)}) translate(-960 -510)">`;
      s+=envelope(960,510,1,{w:520,h:330,stamp:null,fill:'#faf5e9',stroke:'#8c7b61'});
      // folded recipient flap opens to reveal 你
      s+=path('M700 345L960 520L1220 345','none','stroke="#8c7b61" stroke-width="3"');
      const open=ease(clamp((t-5.5)/.8));
      s+=`<g transform="translate(960 350) scale(1 ${lerp(.05,1,open)}) translate(-960 -350)">${path('M700 350L960 190L1220 350Z','#eee4cf','stroke="#8c7b61" stroke-width="3"')}${text(960,322,'你',82,'#a73e33','text-anchor="middle" font-family="SimSun,serif" font-weight="700"')}</g>`;
      s+='</g>';
      if(t>6.25){
        const q2=ease(clamp((t-6.25)/.8));
        s+=`<g transform="translate(960 520) scale(1 ${q2}) translate(-960 -520)">${rect(675,390,570,300,'#fffaf0','stroke="#8c7b61" stroke-width="3"')}${text(960,548,'一只鹈鹕，',43,'#292720','text-anchor="middle" font-family="SimSun,serif" letter-spacing="5"')}${text(960,615,'二十二种画法。',43,'#292720','text-anchor="middle" font-family="SimSun,serif" letter-spacing="5"')}</g>`;
      }
    }
    if(t>8.75){
      const q=easeOut(clamp((t-8.75)/2.5)),rideT=Math.min(t,11.5);
      // constellation gathered from the twenty-two worlds
      const constellation=[];
      for(let i=0;i<22;i++){const a=-Math.PI*.92+i/21*Math.PI*1.84;const rx=730,ry=350;const x=960+Math.cos(a)*rx,y=535+Math.sin(a)*ry*.7;const lx=lerp(1500+(i%4)*70, x, q),ly=lerp(80+Math.floor(i/4)*45,y,q);constellation.push([lx,ly]);s+=star(lx,ly,5+(i%3),'#d3a743',`opacity="${.35+.65*q}"`);}
      s+=`<polyline points="${pts(constellation)}" fill="none" stroke="#c9a24b" stroke-width="1.5" stroke-dasharray="4 9" opacity="${.45*q}"/>`;
      s+=text(960,115,'星尘轨迹 · 22 颗星星，一条只属于你的星座',15,'#9b8250','text-anchor="middle" font-family="monospace" letter-spacing="3"');
      // group portrait: main courier in front, all twenty-two riders behind
      const kinds=['sharp','gold','cape','soft','soft','chibi','idol','hose','anime','occult','armor','line','ink','ukiyo','paper','brush','comic','spray','pixel','neon','wire','glitch'];
      const frames=['#e6352b','#d9ad55','#e0ad3d','#54aee8','#ef9db5','#f2a6bb','#fa55bb','#eee8dc','#64bfff','#8d6d43','#e7bb32','#78bfff','#252825','#255b91','#d87376','#73a76e','#ffd527','#61e6b1','#74e06d','#25f4ee','#fa8ee8','#ff3d8d'];
      for(let i=0;i<22;i++){
        const row=i<11?0:1, col=i%11, tx=300+col*130, ty=row?695:535;
        const sx=lerp(i%2?1850:-100,tx,q), sy=lerp(row?1020:-120,ty,q);
        s+=pelicanBike(sx,sy,row?.25:.29,{kind:kinds[i],distance:(rideT-9)*C.wheelC*.4,frame:frames[i],tire:'#292720',rim:'#d8d0c1',basket:false,opacity:.96});
      }
      s+=pelicanBike(960,915,.72,{kind:'line',distance:(rideT-9)*C.wheelC,basket:false,frame:'#292720',tire:'#292720',rim:'#292720',spoke:'#292720'});
      if(t>11.5){
        const r=(Math.min(t,11.7)-11.5)*180;
        for(let i=0;i<3;i++)s+=ellipse(960,720,60+r+i*45,20+r*.25,'none',`stroke="#c5a04c" stroke-width="${3-i*.6}" opacity="${.55-i*.12}"`);
        s+=text(960,1000,'最后一拍 · 所有车铃齐响',18,'#a73e33','text-anchor="middle" font-family="monospace" letter-spacing="5"');
      }
    }
    return s;
  }

  function scene0(t){
    let s=rect(0,0,W,H,'#eee9dd');
    s+=`<g transform="rotate(-5 960 540)">`;
    s+=rect(-120,-100,2160,1300,'#f0ece2');
    s+=path('M-100 770L260 180L590 770Z','#171717')+path('M380 770L790 80L1100 770Z','#d62e27')+path('M900 770L1260 210L1580 770Z','#171717')+path('M1390 770L1730 100L2070 770Z','#d62e27');
    s+=circle(1500,240,128,'#d62e27')+path('M1300 240H1710M1500 40V440M1350 90L1650 390M1650 90L1350 390','#171717','stroke="#171717" stroke-width="8" opacity=".8"');
    // diagonal editorial panels
    s+=path('M-80 80L590 30L320 520L-80 610Z','#d62e27" stroke="#171717" stroke-width="8"');
    s+=path('M650 10L1110 -30L1450 320L900 420Z','#171717')+text(790,175,'EXTRA',86,'#eee9dd','font-family="Impact,Arial Black" font-weight="900" transform="rotate(-8)"')+text(795,270,'EXPRESS',86,'#d62e27','font-family="Impact,Arial Black" font-weight="900" transform="rotate(-8)"');
    s+=path('M1180 430L2000 340L2000 970L1490 1010Z','#eee9dd" stroke="#171717" stroke-width="8"');
    s+=path('M-50 710L480 640L720 1110L-50 1110Z','#171717');
    // city silhouettes and road
    s+=path('M0 650V430h90v90h70V350h100v130h80V390h120v260h90V460h100v190h90V330h130v320h80V420h110v230h90V370h120v280h100V440h110v210h130V390h120v260h100V460h100v190h150v260Z','#171717');
    s+=path('M-200 870L2100 520','none','stroke="#eee9dd" stroke-width="9" stroke-dasharray="40 26"');
    // crowd opens a path
    for(let i=0;i<11;i++){
      const x=130+i*165,y=775-(i%3)*32, sc=.8+(i%2)*.2;
      s+=`<g transform="translate(${x} ${y}) scale(${sc})">${circle(0,-82,20,'#171717')}${path('M-30 0V-62Q0 -85 30 -62V0Z','#171717')}${line(-18,-45,-55,-95,'#171717',9)}${line(18,-45,48,-91,'#171717',9)}`;
      if(i%2===0)s+=`<g transform="translate(${i%4?55:-100} -135) rotate(${i%4?-8:7})">${rect(-40,-20,80,40,'#eee9dd','stroke="#171717" stroke-width="4"')}${text(0,8,['快','让','路','走'][i%4],22,'#171717','text-anchor="middle" font-weight="900"')}</g>`;
      s+='</g>';
    }
    const qt=Math.floor(t*8)/8;
    const x=arrivalX(qt,700,-300)+(qt>4?(qt-4)*340:0), d=riderDistance(qt);
    s+=pelicanBike(x,820,.92,{kind:'sharp',distance:d,main:'#111',shade:'#e6352b',beak:'#e6352b',frame:'#e6352b',tire:'#111',rim:'#eee9dd',spoke:'#eee9dd',basket:'#e6352b'});
    if(t<4)s+=envelope(x+145,704,.6,{angle:-8,stamp:t>3.2?0:null,fill:'#eee9dd',stroke:'#171717'});
    // wind tears the slogan into flying characters
    if(t>2.05&&t<3.65){
      const q=clamp((t-2.05)/1.25), chars=['急','件','鹈','鹕'],origins=[[170,180],[1760,150],[140,930],[1790,920]];
      for(let i=0;i<chars.length;i++){
        const sx=origins[i][0],sy=origins[i][1],tx=960+(i-1.5)*150,ty=545;
        const xx=lerp(sx,tx,ease(q)),yy=lerp(sy,ty,ease(q))-Math.sin(q*Math.PI)*180;
        s+=text(xx,yy,chars[i],lerp(30,94,ease(q)),i%2?'#d62e27':'#171717','text-anchor="middle" font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" transform="rotate('+px(lerp(i*23-30,0,q))+')"');
      }
    }
    if(t>2.85)s+=text(960,555,'急件·鹈鹕',112,'#d62e27','text-anchor="middle" font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" letter-spacing="5" transform="rotate(-4)"');
    // giant stamp impact
    if(t>3.15){
      const q=clamp((t-3.15)/.35), yy=lerp(-260,470,easeOut(q));
      s+=`<g transform="translate(1040 ${yy}) rotate(-13) scale(${lerp(1.5,1,q)})">${rect(-150,-90,300,180,'#d62e27','stroke="#171717" stroke-width="12"')}${rect(-132,-72,264,144,'none','stroke="#eee9dd" stroke-width="4" stroke-dasharray="9 6"')}${text(0,38,'急件',104,'#eee9dd','text-anchor="middle" font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900"')}</g>`;
      if(t<3.65){const r=(t-3.15)*380;s+=circle(1040,470,r,'none','stroke="#d62e27" stroke-width="8" opacity=".7"');}
    }
    s+='</g>';
    s+=titleCard(0,610,170,{mode:'poster',opacity:alpha(t),rotate:-5});
    return s;
  }

  function scene1(t){
    let s=rect(0,0,W,H,'url(#nightSky)');
    // layered parallax stars
    for(let layer=0;layer<3;layer++)for(let i=0;i<38;i++){
      const x=C.fract(hash(i+layer*80)-riderDistance(t)*(.00003+layer*.000025))*W;
      const y=70+hash(i+layer*80+5)*690,r=layer===2?2.2:1.2+hash(i+2)*1.5;
      s+=circle(x,y,r,layer===2?'#fff2c4':'#bfd9ff',`opacity="${.35+hash(i+9)*.6}"`);
    }
    s+=ellipse(1460,280,240,120,'#6b4b8c','opacity=".22" filter="url(#blur26)"')+ellipse(320,390,260,100,'#2e6f92','opacity=".2" filter="url(#blur26)"');
    // constellation lines
    s+=`<g stroke="#d8b564" stroke-width="1.3" opacity=".55">${line(120,180,245,115, '#d8b564',1.3)}${line(245,115,340,210,'#d8b564',1.3)}${line(340,210,290,315,'#d8b564',1.3)}${line(290,315,160,295,'#d8b564',1.3)}${line(160,295,120,180,'#d8b564',1.3)}${circle(120,180,4,'#f4d98a')}${circle(245,115,4,'#f4d98a')}${circle(340,210,4,'#f4d98a')}${circle(290,315,4,'#f4d98a')}${circle(160,295,4,'#f4d98a')}</g>`;
    // orbital map
    s+=`<g transform="translate(1510 235)" fill="none" stroke="#d8b564" opacity=".45"><ellipse rx="180" ry="72" transform="rotate(-18)"/><ellipse rx="130" ry="130"/><path d="M-220 0H220M0 -160V160" stroke-dasharray="3 8"/></g>`;
    s+=circle(1510,235,52,'#273858','stroke="#d8b564" stroke-width="2"')+ellipse(1494,219,33,17,'#506887','opacity=".6"');
    // luminous rail and sleepers move with distance
    const scroll=riderDistance(t)%90;
    s+=path('M-100 795L2020 610','none','stroke="#d8b564" stroke-width="5" filter="url(#glow)"');
    s+=path('M-100 825L2020 640','none','stroke="#789bc8" stroke-width="3" opacity=".8"');
    for(let i=-2;i<27;i++){const x=i*90-scroll,y=795-(x+100)*185/2120;s+=line(x,y,x+18,y+65,'#d8b564',3,'opacity=".5"');}
    // interstellar train
    const tx=lerp(100,660,clamp(t/1.5))-(t>4?(t-4)*300:0);
    s+=`<g transform="translate(${tx} 640)">`;
    for(let car=0;car<4;car++){
      const x=-car*310;
      s+=path(`M${x} 0H${x-280}Q${x-302} 12 ${x-302} 38V116Q${x-302} 140 ${x-280} 140H${x}Z`,'#18233b','stroke="#d8b564" stroke-width="2.5"');
      s+=rect(x-280,26,240,64,'#f3c76b','opacity=".18"');
      for(let k=0;k<4;k++){
        const wx=x-260+k*58;
        s+=rect(wx,34,42,48,'#f4d68a','opacity=".65"');
        const look=clamp((t-1.1-car*.13-k*.09)/.35);
        if(look>0)s+=`<g opacity="${look}">${circle(wx+20,61,8,'#3b3028')}${ellipse(wx+20,80,15,19,'#3b3028')}${circle(wx+17,58,1.4,'#f4d68a')}${circle(wx+23,58,1.4,'#f4d68a')}</g>`;
      }
      s+=circle(x-235,142,17,'#0c1324','stroke="#d8b564" stroke-width="3"')+circle(x-70,142,17,'#0c1324','stroke="#d8b564" stroke-width="3"');
    }
    s+=path('M0 12L45 -35H95L120 12Z','#223450','stroke="#d8b564" stroke-width="2"');
    // conductor
    if(t>1.8&&t<4.1){const q=clamp((t-1.8)/.5),head=circle(0,-82,18,'#e8c47c'),body=path('M-25 -25V-64Q0 -90 25 -64V-25Z','#26385b','stroke="#d8b564" stroke-width="2"'),arm=path('M18 -62L82 -38','none','stroke="#e8c47c" stroke-width="8" stroke-linecap="round"'),punch=path('M75 -47l30 -12 -8 34 -24 -4Z','#d8b564','stroke="#7c5b2c" stroke-width="2"');s+=`<g transform="translate(35 ${-q*70})">${head}${body}${arm}${punch}</g>`;}
    s+='</g>';
    const bx=t<2?arrivalX(t,660,-260):660+(t>4?(t-4)*330:0),by=785-(bx+100)*185/2120;
    s+=pelicanBike(bx,by,.9,{kind:'gold',distance:riderDistance(t),main:'#101626',shade:'#d8b564',beak:'#d8b564',frame:'#d8b564',tire:'#080d1b',rim:'#d8b564',spoke:'#d8b564',basket:'#6e5635',glow:'#d8b564'});
    // star punch and inserted ticket
    if(t>2.25&&t<4.7){
      const x=t<3.1?lerp(980,1070,ease(clamp((t-2.25)/.6))):1070,y=470;
      s+=envelope(x,y,1.35,{angle:-5,fill:'#ead8aa',stroke:'#8d6c39',stamp:t>3.0?1:null,style:'clipping'});
      if(t>3.05)s+=`<g transform="translate(${x+35} ${y+80}) rotate(8)"><g transform="scale(1.3)">${envelope(0,0,1,{style:'ticket',w:190,h:70,fill:'#e8c46b',stroke:'#5e472a'})}</g></g>`;
      if(t>2.65&&t<3.3){const q=clamp((t-2.65)/.45);s+=star(x,y,lerp(70,18,q),'none','stroke="#fff0ad" stroke-width="5" opacity=".8"');}
    }
    s+=titleCard(1,520,180,{mode:'ticket',opacity:alpha(t)});
    s+=text(1770,980,'NEXT STOP → 下一种画法',17,'#d8b564','text-anchor="end" font-family="monospace" letter-spacing="3"');
    return s;
  }

  function scene2(t){
    let s=rect(0,0,W,H,'#8fd0ef');
    s+=circle(1560,220,90,'#fff1a6','opacity=".8" filter="url(#glow)"');
    s+=cloud(340,210,1.1)+cloud(1180,150,.8)+cloud(1680,330,.65);
    s+=path('M0 570L260 300L500 520L760 250L1080 540L1360 330L1680 540L1920 360V820H0Z','#789d87')+path('M0 640L360 410L650 610L980 390L1340 630L1630 430L1920 610V850H0Z','#5c8c66');
    s+=path('M0 760Q420 620 840 720T1920 680V1080H0Z','#8fbb62');
    // lake and cliff
    s+=path('M900 760Q1260 690 1700 740Q1850 830 1920 920H780Q750 840 900 760Z','#4c9fc5')+path('M1000 805Q1320 760 1660 805M930 850Q1290 810 1770 850','none','stroke="#bfe9e4" stroke-width="4" opacity=".6"');
    s+=path('M770 1080L810 760L1080 690L1230 1080Z','#7b6647')+path('M810 760L890 730L960 755L1080 690','none','stroke="#c4ad71" stroke-width="8"');
    // castle
    s+=`<g transform="translate(1480 460)"><rect x="-80" y="30" width="160" height="150" fill="#d9d2b4" stroke="#66755e" stroke-width="3"/><rect x="-110" y="0" width="45" height="180" fill="#c4bda4" stroke="#66755e" stroke-width="3"/><rect x="65" y="0" width="45" height="180" fill="#c4bda4" stroke="#66755e" stroke-width="3"/><path d="M-110 0l22-45 23 45M65 0l22-45 23 45M-80 30l40-55 40 55 40-55 40 55" fill="#416b81" stroke="#66755e" stroke-width="3"/><rect x="-18" y="100" width="36" height="80" fill="#5c6658"/></g>`;
    // ornate gold frame
    s+=rect(24,24,1872,1032,'none','stroke="#8a5d1c" stroke-width="22"')+rect(42,42,1836,996,'none','stroke="url(#gold)" stroke-width="9"');
    for(let i=0;i<18;i++){s+=star(55+i*107,55,9,'#d8af51')+star(55+i*107,1025,9,'#d8af51');}
    const camScale=lerp(1.18,1,ease(clamp(t/1.8))),camY=lerp(-60,0,ease(clamp(t/1.8)));
    s+=`<g transform="translate(960 540) scale(${camScale}) translate(-960 ${-540+camY})">`;
    // path and knight
    s+=path('M240 890Q600 790 810 720','none','stroke="#d8c58d" stroke-width="54" stroke-linecap="round"')+path('M240 890Q600 790 810 720','none','stroke="#b69c62" stroke-width="3" stroke-dasharray="8 16"');
    let bx=t<2?arrivalX(t,680,150):680, by=780, sc=.62;
    if(t>=4){const q=clamp(t-4);bx=680+q*430;by=780-q*220;sc=lerp(.62,.48,q);}
    if(t>=4){s+=path(`M${bx-20} ${by-130}Q${bx-170} ${by-190} ${bx-260} ${by-80}L${bx-70} ${by-92}Z`,'#e8d59b','stroke="#735b35" stroke-width="3"')+path(`M${bx+40} ${by-130}Q${bx+150} ${by-200} ${bx+250} ${by-90}L${bx+80} ${by-92}Z`,'#f1e3b7','stroke="#735b35" stroke-width="3"');}
    s+=pelicanBike(bx,by,sc,{kind:'cape',distance:riderDistance(t),main:'#f6f0df',shade:'#d9d0b8',beak:'#e8a23d',frame:'#9b5c3e',tire:'#3d382d',rim:'#d9c79b',lamp:true});
    if(t>=4){for(let i=0;i<7;i++){const a=-.4+i*.23;s+=path(`M${bx+130+i*10} ${by-155}q30 -18 55 -5q-28 4 -55 20`,'#334d5c');}}
    // knight at cliff
    const kneel=t>2.75;
    s+=`<g transform="translate(1040 ${kneel?760:735})"><path d="M-45 0L-30 -95L25 -95L50 0Z" fill="#b9c3c1" stroke="#4b5a5d" stroke-width="4"/><circle cx="0" cy="-120" r="28" fill="#d6d9cf" stroke="#4b5a5d" stroke-width="4"/><path d="M-30 -122Q0 -160 31 -122Z" fill="#496c86" stroke="#4b5a5d" stroke-width="3"/><path d="M${kneel?-5:-35} -75L${kneel?-80:-110} ${kneel?-5:-155}" stroke="#6e5638" stroke-width="8" stroke-linecap="round"/><path d="M${kneel?-80:-110} ${kneel?-5:-155}l-12 -65 12 -18 12 18Z" fill="#dbe4df" stroke="#4b5a5d" stroke-width="3"/><path d="M-35 -75Q-95 -55 -110 0M30 -75Q85 -60 100 0" fill="none" stroke="#7f9293" stroke-width="16" stroke-linecap="round"/></g>`;
    if(t>1.8&&t<3.8){const q=clamp((t-1.8)/.5);s+=envelope(lerp(760,930,q),lerp(650,610,q),.75,{style:'scroll',angle:-8,stamp:t>3.0?2:null,fill:'#f3e7c8',stroke:'#8f7245'});}
    if(t>2.55)s+=text(1035,565,'通行证？',24,'#3f4d48','text-anchor="middle" font-family="SimSun,serif" font-weight="700"');
    if(t>3.05)s+=stampIcon(2,930,610,.8,-12,true);
    s+='</g>';
    s+=titleCard(2,960,140,{mode:'fantasy',opacity:alpha(t)});
    return s;
  }

  function student(x,y,s,color='#4b8fc7',pose=0){
    return `<g transform="translate(${x} ${y}) scale(${s})"><circle cy="-105" r="19" fill="#f2c7a5"/><path d="M-19 -112Q-17 -139 2 -136Q24 -134 20 -108L11 -120L-10 -118Z" fill="#3b3533"/><path d="M-28 0V-80Q0 -94 28 -80V0Z" fill="${color}"/><path d="M-22 -48L-45 ${pose? -105:-20}M22 -48L45 ${pose? -105:-20}" stroke="#f2c7a5" stroke-width="10" stroke-linecap="round"/>${pose?rect(33,-124,22,34,'#273642','rx="4"')+circle(44,-107,7,'#83d8ff'):''}<path d="M-17 0V-22H17V0" fill="#35445c"/></g>`;
  }
  function scene3(t){
    let s=rect(0,0,W,H,'url(#campusSky)');
    s+=cloud(250,180,1.1)+cloud(1390,150,.9)+circle(1620,180,64,'#fff4b5','opacity=".8"');
    // distant city and light rail
    for(let i=0;i<12;i++){const x=80+i*165,h=100+hash(i)*180;s+=rect(x,610-h,120,h,i%2?'#dcecf3':'#c5dde9')+rect(x+18,625-h,84,12,'#a8c9da');}
    s+=path('M0 610H1920','none','stroke="#9bb9c8" stroke-width="8"')+path('M0 635H1920','none','stroke="#eef7fb" stroke-width="5"');
    s+=`<g transform="translate(${lerp(-300,1200,t/2)})"><rect x="0" y="500" width="520" height="92" rx="28" fill="#f8fcff" stroke="#8bbbd4" stroke-width="3"/>${rect(25,518,440,34,'#89c7e7','rx="12"')}${[70,180,290,400].map(x=>rect(x,550,45,25,'#b4d9e9','rx="5"')).join('')}</g>`;
    // school building and gate
    s+=rect(390,280,1140,360,'#f9fcff','stroke="#c4dbe7" stroke-width="3"')+path('M360 290L960 130L1560 290Z','#e4f1f7','stroke="#b6d2e1" stroke-width="3"');
    s+=rect(830,380,260,260,'#d7edf7')+text(960,455,'青 空 学 园',35,'#4f8eaf','text-anchor="middle" font-family="SimSun,serif" font-weight="700" letter-spacing="5"')+text(960,510,'A O Z O R A   A C A D E M Y',13,'#79a9c2','text-anchor="middle" font-family="monospace" letter-spacing="3"');
    for(let i=0;i<8;i++)s+=rect(435+i*133,330,82,74,'#a8d6ed','stroke="#fff" stroke-width="5"')+line(476+i*133,330,476+i*133,404,'#fff',3);
    s+=rect(745,560,430,28,'#5ba9d2')+rect(770,588,30,140,'#d5e8f0')+rect(1120,588,30,140,'#d5e8f0');
    // road perspective
    s+=path('M780 620L400 1080H1520L1140 620Z','#a9b7bf')+path('M900 650L730 1080M1020 650L1190 1080','none','stroke="#f7f3d9" stroke-width="8" stroke-dasharray="36 28"');
    const approach=clamp(t/2), bx=960+Math.sin(t*.8)*20, by=lerp(680,875,approach), sc=lerp(.38,.88,approach);
    const x=bx+(t>4?(t-4)*250:0);
    s+=pelicanBike(x,by,sc,{kind:'soft',distance:riderDistance(t),main:'#fbfcfa',shade:'#dceef5',beak:'#efb04f',frame:'#59a8d2',tire:'#374b59',rim:'#eef8fc',spoke:'#aac6d4'});
    // students gather and lift phones
    const gather=clamp((t-1.1)/.8);
    for(let i=0;i<8;i++){
      const side=i%2?1:-1,xx=960+side*(150+i*58),yy=780+(i%3)*55;
      s+=student(xx,yy,.7+(i%2)*.12,i%3?'#5a9fce':'#e6b365',t>2.45?1:0);
    }
    if(t>2.1&&t<3.8)s+=student(960,890,1.05,'#4d94c2',0)+rect(905,875,110,48,'#f7fbff','stroke="#6faecb" stroke-width="3" rx="8"')+text(960,907,'访客章',20,'#5b9fbe','text-anchor="middle" font-weight="700"');
    if(t>2.5)s+=envelope(960,765,.8,{style:'pass',angle:-5,stamp:3,fill:'#f8fcff',stroke:'#73aec9'});
    if(t>2.8)s+=`<g transform="translate(1280 230)"><rect width="470" height="102" rx="24" fill="#f9fdff" stroke="#b9d9e8" stroke-width="2" filter="url(#softShadow)"/><path d="M35 102L60 130L85 102" fill="#f9fdff"/><circle cx="52" cy="50" r="23" fill="#77c8ef"/><text cx="52" cy="58" font-size="24" text-anchor="middle" fill="#fff">i</text>${text(94,44,'鹈鹕骑车来送信了',23,'#3d6c84','font-weight="600"')}${text(94,75,'校门口 · 刚刚',15,'#8aa8b7')}</g>`;
    s+=titleCard(3,490,165,{mode:'window',opacity:alpha(t)});
    return s;
  }

  function animeGirl(x,y,s,mood='soft'){
    let g=`<g transform="translate(${x} ${y}) scale(${s})">`;
    g+=path('M-130 0Q-120 -260 -45 -292Q25 -325 92 -268Q150 -210 142 0Z','#3b2e3b');
    g+=path('M-72 0Q-78 -210 0 -220Q84 -215 82 0Z','#f4d3c2');
    g+=path('M-92 -190Q-110 -300 5 -310Q118 -300 103 -184L71 -227Q30 -255 -10 -224L-55 -245L-78 -170Z','#4a3545');
    g+=path('M-92 -190Q-122 -140 -106 -40L-72 -60L-55 -195M92 -190Q121 -135 106 -38L72 -60L57 -195','#4a3545');
    g+=ellipse(-30,-162,8,mood==='puff'?3:11,'#513b42')+ellipse(31,-162,8,mood==='puff'?3:11,'#513b42');
    if(mood!=='puff'){g+=circle(-28,-165,2.5,'#fff')+circle(33,-165,2.5,'#fff');}
    g+=path(mood==='puff'?'M-13 -123Q0 -137 14 -123':'M-12 -127Q0 -116 13 -127','none','stroke="#b26f76" stroke-width="3" stroke-linecap="round"');
    if(mood==='puff'){g+=ellipse(-54,-135,19,9,'#ef9da5','opacity=".55"')+ellipse(55,-135,19,9,'#ef9da5','opacity=".55"')+path('M85 -130l20 8 -16 10M-82 -130l-20 8 16 10','none','stroke="#c3797e" stroke-width="2"');}
    g+=path('M-66 -8L-75 -200L0 -231L78 -199L69 -8Z','#f8f5f2','stroke="#d8c7ce" stroke-width="2"');
    g+=path('M-32 -211L0 -170L32 -211L17 -148L0 -126L-18 -148Z','#a85b7e');
    g+=path('M-73 -195L-110 -85M74 -195L110 -85','none','stroke="#f4d3c2" stroke-width="18" stroke-linecap="round"');
    g+='</g>';return g;
  }
  function scene4(t){
    let s=rect(0,0,W,H,'#f5dce5');
    s+=rect(0,0,W,760,'url(#campusSky)');
    s+=circle(1510,170,72,'#fff2cd','opacity=".7" filter="url(#glow)"');
    // slow parallax sakura slope
    const shift=Math.sin(t*.35)*35;
    s+=`<g transform="translate(${shift} 0)">${path('M0 760L0 510Q420 470 830 530T1920 470V760Z','#b7cf9c')}${path('M760 760Q1040 560 1920 520V760Z','#d7c7b5')}${path('M780 760Q1080 570 1920 540','none','stroke="#f3e8db" stroke-width="8"')}`;
    for(let i=0;i<8;i++){const x=80+i*260,y=430-(i%3)*40;s+=rect(x,y,180,260,'#e9dfd5','stroke="#c8b9b3" stroke-width="3"')+rect(x+25,y+35,130,80,'#9fc3d1')+rect(x+25,y+140,130,90,'#b8d4dd');}
    s+=path('M-20 570Q400 520 760 560','none','stroke="#6d5b58" stroke-width="12"');
    for(let i=0;i<18;i++){const x=100+i*110,y=60+hash(i)*400;s+=circle(x,y,16,'#f7b7cd','opacity=".7"');}
    // falling petals deterministic
    for(let i=0;i<34;i++){const x=C.fract(hash(i)+t*.014*(1+i%3))*2000-40,y=C.fract(hash(i+50)+t*.035)*760;s+=ellipse(x,y,7,3,i%2?'#f9c4d6':'#fff1f5',`transform="rotate(${t*70+i*31} ${x} ${y})" opacity=".8"`);}
    s+='</g>';
    // pelican half-body standing at left, riding implied by bobbing
    const bob=Math.sin(t*TAU)*4;
    s+=`<g transform="translate(380 880) scale(2.25) translate(0 ${bob})">${pelicanBody({kind:'soft',main:'#fbf8f4',shade:'#e4d9e1',beak:'#e9a46e'})}<path d="M85 -104Q120 -110 145 -95" stroke="#d7c7cf" stroke-width="7" stroke-linecap="round"/></g>`;
    s+=path('M120 845Q250 805 400 830','none','stroke="#8a6a73" stroke-width="12" stroke-linecap="round"')+circle(150,850,28,'none','stroke="#55464f" stroke-width="8"');
    const mood=t>3.75?'puff':'soft';
    s+=animeGirl(1470,790,1.05,mood);
    // dialogue box
    s+=rect(115,825,1690,205,'#fdf7fb','stroke="#fff" stroke-width="6" rx="18" opacity=".94"')+rect(115,825,1690,205,'none','stroke="#dca9c1" stroke-width="2" rx="18"');
    s+=path('M190 825L225 770L265 825Z','#fdf7fb','stroke="#fff" stroke-width="4"');
    s+=rect(160,850,250,54,'#efbad2','rx="9"')+text(285,887,'鹈鹕',26,'#7f3e61','text-anchor="middle" font-family="SimSun,serif" font-weight="700"');
    const msg='……那个，这封信是给我的吗？',count=Math.floor(clamp((t-2.05)/1.0)*msg.length);
    s+=text(450,895,msg.slice(0,count),29,'#644554','font-family="Microsoft YaHei,sans-serif" letter-spacing="1"');
    if(t>3.1){
      s+=rect(1160,862,255,64,'#fff','stroke="#d99fbb" stroke-width="2" rx="10"')+text(1288,904,'是的',26,'#7f3e61','text-anchor="middle"');
      s+=rect(1450,862,300,64,t>3.55?'#f2c5d8':'#fff','stroke="#d99fbb" stroke-width="2" rx="10"')+text(1600,904,'不是，借过',25,'#7f3e61','text-anchor="middle"');
      const cx=t>3.55?1425:1135,cy=895;
      s+=path(`M${cx} ${cy}l0 22 8 -7 7 14 7 -4 -7 -13 11 -1Z`,'#6e425b','stroke="#fff" stroke-width="2"');
    }
    if(t>2.45&&t<4.6)s+=envelope(1050,650,1.0,{style:'heart',angle:-9,stamp:4,fill:'#fff4f8',stroke:'#d78eac'});
    s+=titleCard(4,960,145,{mode:'gal',opacity:alpha(t)});
    return s;
  }

  function isoHouse(x,y,s,c){
    return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-55 0L0 -30L55 0L0 30Z" fill="${c}" stroke="#b78491" stroke-width="2"/><path d="M-55 0V-60L0 -90V-30Z" fill="${c}" stroke="#b78491" stroke-width="2"/><path d="M0 -30V-90L55 -60V0Z" fill="#fff1dc" stroke="#b78491" stroke-width="2"/><path d="M-65 -60L0 -105L65 -60L0 -18Z" fill="#d77e92" stroke="#a95f75" stroke-width="3"/><rect x="18" y="-58" width="20" height="28" fill="#9ed2df"/><circle cx="0" cy="-66" r="8" fill="#fff0b8"/></g>`;
  }
  function scene5(t){
    let s=rect(0,0,W,H,'#f8e8e7');
    s+=`<g transform="translate(${-t*16} 0)">`;
    s+=path('M-100 760Q350 600 790 720T2020 650V1080H-100Z','#bfe3b1');
    s+=path('M-80 950Q420 720 860 840T2050 730','none','stroke="#f7d9b0" stroke-width="150" stroke-linecap="round"');
    s+=path('M-80 950Q420 720 860 840T2050 730','none','stroke="#fff4dc" stroke-width="100" stroke-linecap="round" stroke-dasharray="4 30"');
    for(let i=0;i<10;i++){const x=50+i*210,y=570+(i%3)*55;s+=isoHouse(x,y,.9+(i%2)*.2,['#f4b5c4','#b9d9ef','#f5d99c','#c9b9e5'][i%4]);}
    s+=cloud(270,170,1.1,'#fff')+cloud(1330,140,.9,'#fff')+cloud(1780,260,.7,'#fff');
    for(let i=0;i<7;i++){const x=160+i*270,y=850+(i%2)*80;s+=`<g transform="translate(${x} ${y})"><ellipse cy="10" rx="35" ry="12" fill="#8db98c" opacity=".35"/><path d="M-24 0Q-28 -48 0 -48Q28 -48 24 0Z" fill="#fff0d5" stroke="#d9a5ad" stroke-width="2"/><circle cx="-8" cy="-25" r="2.5" fill="#7b5d61"/><circle cx="8" cy="-25" r="2.5" fill="#7b5d61"/></g>`;}
    s+='</g>';
    let x=arrivalX(t,860,120),y=840,dist=riderDistance(t)+(t>2.25?(Math.min(t,4)-2.25)*C.wheelC:0);
    if(t>2.25&&t<4.0){const q=(t-2.25)/1.75;x=860+Math.sin(q*TAU)*190;y=840+Math.sin(q*TAU*2)*42;}
    if(t>4)x=860+(t-4)*340;
    s+=pelicanBike(x,y,.82,{kind:'chibi',distance:dist,bob:Math.sin(t*TAU*2)*3,squash:1+Math.sin(t*TAU*2)*.025,main:'#fff9f1',shade:'#f2c7d2',beak:'#f0ad55',frame:'#e78ba6',tire:'#6b5860',rim:'#fff3df',spoke:'#c9a6ad'});
    // dango thief and chase
    if(t>1.9){
      const q=t<2.25?0:(t-2.25)/1.75, dx=t<2.25?lerp(1100,990,q):860-Math.sin(q*TAU)*190,dy=t<2.25?850:840-Math.sin(q*TAU*2)*42;
      s+=`<g transform="translate(${dx} ${dy-45})"><ellipse cy="45" rx="40" ry="12" fill="#9dbe98" opacity=".4"/><path d="M-34 30Q-40 -32 0 -32Q40 -32 34 30Z" fill="#fff2d9" stroke="#d7a6ad" stroke-width="3"/><circle cx="-11" cy="-10" r="3" fill="#71565c"/><circle cx="11" cy="-10" r="3" fill="#71565c"/><path d="M-7 4Q0 12 7 4" fill="none" stroke="#b57382" stroke-width="2"/></g>`;
      if(t>2.25&&t<3.0)s+=envelope(dx,dy-75,.6,{style:'candy',angle:Math.sin(t*10)*20,fill:'#fff5e4',stroke:'#c9969e'});
      if(t>2.35&&t<2.8)s+=text(x+90,y-225,'啊呜！',34,'#b95f78','text-anchor="middle" font-family="Microsoft YaHei" font-weight="800" transform="rotate(-8)"');
    }
    if(t>2.1&&t<3.4)s+=path(`M${x+82} ${y-240}q10 22 0 28q-10 -8 0 -28`,'#8ed7ef','stroke="#5a9db8" stroke-width="2"');
    if(t>3.65)s+=envelope(x+145,y-98,.6,{style:'candy',angle:-8,stamp:5,fill:'#fff5e4',stroke:'#c9969e'})+circle(x+150,y-106,11,'#fff5e4','stroke="#c9969e" stroke-width="2"');
    s+=titleCard(5,540,170,{mode:'map',opacity:alpha(t)});
    return s;
  }

  function scene6(t){
    let s=rect(0,0,W,H,'#160d2b');
    s+=rect(0,0,W,650,'url(#nightSky)');
    // stage architecture and moving lights
    for(let i=0;i<7;i++){const a=-1.1+i*.36,x=960+Math.sin(a)*900;s+=path(`M${x-90} 650L${960+Math.sin(a)*330} 130L${960+Math.sin(a)*330+80} 130L${x+90} 650Z`,i%2?'#5e226c':'#253c78','opacity=".24"');}
    s+=path('M180 610L260 180H1660L1740 610Z','#24123e','stroke="#fa55bb" stroke-width="5"')+path('M300 570L350 240H1570L1620 570Z','#120b25','stroke="#6de8ff" stroke-width="3"');
    for(let i=0;i<16;i++){const x=260+i*94,y=90+(i%3)*26;s+=circle(x,y,10,i%2?'#fa55bb':'#6de8ff','filter="url(#glow)"');}
    // crowd and lightsticks
    for(let i=0;i<34;i++){
      const x=70+i*54,y=680+(i%3)*25, col=t>3.15?'#ffd84f':(i%3?'#fa55bb':'#6de8ff');
      s+=circle(x,y-45,16,'#1b1530')+path(`M${x-22} ${y+35}Q${x} ${y-22} ${x+22} ${y+35}Z`,'#211837')+line(x+16,y-10,x+30,y-100,col,7,'stroke-linecap="round" filter="url(#glow)"');
    }
    // perspective rhythm lanes
    const vx=960,vy=360;
    for(let i=-4;i<=4;i++)s+=path(`M${vx+i*32} ${vy}L${vx+i*220} 940`,'none',i%2?'#6de8ff':'#fa55bb',i===0?5:2,'opacity=".5"');
    for(let j=0;j<7;j++){const q=C.fract(j/7+t*.18),y=lerp(vy,940,q),half=lerp(40,520,q);s+=line(vx-half,y,vx+half,y,'#9b79cf',2,`opacity="${.15+q*.35}"`);}
    // falling notes hit the judgment line on pedal beats
    for(let i=0;i<12;i++){
      const q=C.fract(i/6+t*.5),y=lerp(vy,880,q),x=vx+((i%5)-2)*125*(q*.8+.2);
      s+=circle(x,y,13+q*6,i%2?'#6de8ff':'#fa55bb',`stroke="#fff" stroke-width="2" filter="url(#glow)" opacity="${.35+q*.65}"`);
    }
    s+=path('M400 885H1520','none','stroke="#fff" stroke-width="6" filter="url(#glow)"')+text(960,925,'JUDGMENT LINE',14,'#b9a8df','text-anchor="middle" font-family="monospace" letter-spacing="5"');
    // idol at center stage
    s+=`<g transform="translate(960 460)"><path d="M-65 110Q-70 -60 0 -75Q70 -60 65 110Z" fill="#f45fbd" stroke="#ffd8f2" stroke-width="3"/><circle cy="-112" r="35" fill="#f4cfbe"/><path d="M-36 -120Q-42 -170 0 -170Q43 -170 37 -118L20 -145L-18 -145Z" fill="#594274"/><path d="M-18 110V175M18 110V175" stroke="#f4cfbe" stroke-width="13"/><path d="M45 -45L110 -15" stroke="#f4cfbe" stroke-width="11" stroke-linecap="round"/><rect x="106" y="-28" width="12" height="35" rx="6" fill="#333"/></g>`;
    const bx=960+(t>4?(t-4)*80:0),by=840;
    s+=pelicanBike(bx,by,.82,{kind:'idol',distance:riderDistance(t),main:'#fff1f8',shade:'#f45fbd',beak:'#ffc95c',frame:'#6de8ff',tire:'#231535',rim:'#ffd8f2',spoke:'#fa55bb',basket:'#6de8ff',glow:'#fa55bb'});
    // perfect chain
    const combo=t<2?0:t<3.65?Math.floor((t-2)*32):118;
    if(t>2&&t<3.7){
      for(let k=0;k<Math.min(5,Math.floor((t-2)*4));k++)s+=text(1260,430-k*64,'PERFECT',36,k%2?'#6de8ff':'#ffd84f','text-anchor="middle" font-family="Impact,Arial Black" font-style="italic" stroke="#4b1650" stroke-width="2" paint-order="stroke" transform="rotate(-5)"');
      s+=text(1710,210,String(combo).padStart(3,'0'),82,'#fff','text-anchor="end" font-family="Impact,Arial Black" font-style="italic"')+text(1710,245,'COMBO',20,'#fa55bb','text-anchor="end" font-family="monospace" letter-spacing="5"');
    }
    if(t>3.0&&t<4.5)s+=envelope(1130,535,.85,{style:'idol',angle:8,stamp:t>3.55?6:null,fill:'#fff0fa',stroke:'#d94ba9'});
    if(t>3.25&&t<4.3)s+=`<g transform="translate(1240 330)"><rect width="500" height="72" rx="16" fill="#fff" opacity=".94"/><path d="M30 72L48 96L68 72" fill="#fff"/>${text(250,45,'地址：画风的尽头。',24,'#6e3268','text-anchor="middle" font-weight="700"')}</g>`;
    if(t>3.85&&t<4.35)s+=text(1300,600,'MISS',72,'#ff4c64','text-anchor="middle" font-family="Impact,Arial Black" font-style="italic" stroke="#2a102a" stroke-width="4" paint-order="stroke" transform="rotate(-9)"');
    if(t>4.35)s+=text(1410,620,'继续骑。',24,'#bda9dd','text-anchor="middle" font-family="Microsoft YaHei"');
    s+=titleCard(6,510,150,{mode:'hud',opacity:alpha(t)});
    return s;
  }

  function scene7(t){
    let s=rect(0,0,W,H,'#0c0c0c');
    // bouncing rubber-hose city inside 4:3 frame
    const jf=Math.floor(t*12),jx=(hash(jf+3)-.5)*3,jy=(hash(jf+9)-.5)*3;
    s+=`<g clip-path="url(#oldFilmClip)"><g transform="translate(${jx} ${jy})">${rect(250,80,1420,920,'#d9d5ca')}`;
    const bounce=Math.sin(t*TAU)*12;
    s+=`<g transform="translate(0 ${bounce})">`;
    s+=path('M250 800H1670V1000H250Z','#b7b2a7');
    for(let i=0;i<9;i++){
      const x=180+i*210,y=470-(i%3)*55;
      s+=rect(x,y,165,310,i%2?'#ddd8cc':'#c4bfb4','stroke="#222" stroke-width="5"')+path(`M${x-15} ${y}L${x+82} ${y-70}L${x+180} ${y}Z`,'#333','stroke="#111" stroke-width="5"')+rect(x+35,y+55,45,80,'#eee9dc','stroke="#222" stroke-width="4"')+rect(x+100,y+55,40,80,'#eee9dc','stroke="#222" stroke-width="4"');
    }
    for(let i=0;i<5;i++){const x=330+i*290;s+=path(`M${x} 810Q${x+18} 650 ${x} 510`,'none','stroke="#2d2d2d" stroke-width="14"')+circle(x+18,500,38,'#333')+path(`M${x-18} 520H${x+54}L${x+45} 565H${x-9}Z`,'#eee8da','stroke="#222" stroke-width="4"');}
    s+='</g>';
    let bx=arrivalX(t,670,150),dist=riderDistance(t);
    if(t>2&&t<3.15){bx=670+Math.sin((t-2)*8)*70;dist+=(t-2)*C.wheelC;}
    else if(t>=3.15){const cq=clamp((t-3.15)/.65);bx=lerp(670,1200,ease(cq))+(t>4?(t-4)*320:0);dist+=(1.15+Math.min(t,3.8)-3.15)*C.wheelC;}
    const squash=1+Math.sin(dist/52*2)*.08;
    s+=`<g transform="translate(0 825) scale(1 ${squash}) translate(0 -825)">${pelicanBike(bx,825,1,{kind:'hose',distance:dist,main:'#eee9dc',shade:'#eee9dc',beak:'#d8d2c4',frame:'#2c2c2c',tire:'#171717',rim:'#eee9dc',spoke:'#555',basket:'#8a8478'})}</g>`;
    // rival postman cat
    if(t>1.55&&t<4.35){
      let cx=t<2?lerp(200,900,clamp((t-1.55)/.45)):900+Math.sin((t-2)*8)*70,cy=805;
      if(t>3.15){const q=clamp((t-3.15)/.7);cx=900+q*550;cy=805-q*q*520;}
      s+=`<g transform="translate(${cx} ${cy}) rotate(${t>3.15?(t-3.15)*260:0})"><path d="M-45 0Q-65 -80 -15 -100Q30 -110 45 -60" fill="none" stroke="#1b1b1b" stroke-width="13" stroke-linecap="round"/><circle cx="10" cy="-120" r="40" fill="#1b1b1b"/><path d="M-20 -145L-25 -195L8 -165M30 -165L60 -195L55 -140" fill="#1b1b1b"/><ellipse cx="0" cy="-108" rx="24" ry="18" fill="#eee9dc"/><circle cx="-12" cy="-116" r="5" fill="#111"/><circle cx="12" cy="-116" r="5" fill="#111"/><path d="M-7 -100L7 -100L0 -92Z" fill="#111"/><rect x="-90" y="-75" width="80" height="70" rx="12" fill="#6f6f6f" stroke="#111" stroke-width="5"/><path d="M-90 -75H-10" stroke="#eee9dc" stroke-width="5"/></g>`;
    }
    // letters explode after the cat's bag bounces
    if(t>3.05){
      for(let i=0;i<22;i++){
        const q=clamp((t-3.05)/1.1),x=1020+Math.cos(hash(i)*TAU)*q*(180+hash(i+3)*430),y=650-Math.sin(q*Math.PI)*(220+hash(i+8)*320)+q*q*330;
        s+=envelope(x,y,.22+(i%3)*.05,{angle:t*130+i*31,fill:'#f1ecdf',stroke:'#222'});
      }
    }
    if(t>3.25&&t<4.5)s+=rect(650,250,620,150,'#e9e4d8','stroke="#111" stroke-width="7" transform="rotate(-3 960 325)"')+rect(668,268,584,114,'none','stroke="#111" stroke-width="3" transform="rotate(-3 960 325)"')+text(960,345,'好家伙！',68,'#111','text-anchor="middle" font-family="SimSun,serif" font-weight="700" transform="rotate(-3)"');
    if(t>3.7)s+=envelope(1275,690,.7,{style:'intertitle',angle:14,stamp:7,fill:'#f1ecdf',stroke:'#222'});
    // film scratches, dust, jitter
    for(let i=0;i<13;i++){const x=260+hash(i+Math.floor(t*12))*1420,y=80+hash(i+22)*920;s+=line(x,y,x+hash(i+4)*8-4,y+30+hash(i+8)*90,'#fff',1.2,'opacity=".28"');}
    for(let i=0;i<9;i++)s+=circle(270+hash(i+Math.floor(t*8))*1400,90+hash(i+18)*900,1+hash(i)*2,'#111','opacity=".55"');
    s+='</g></g>';
    // iris mask
    const iris=t<.45?1-ease(t/.45):t>5.55?ease((t-5.55)/.45):0;
    if(iris>0){const r=lerp(20,760,iris);s+=`<mask id="iris"><rect width="1920" height="1080" fill="white"/><circle cx="960" cy="540" r="${r}" fill="black"/></mask><rect width="1920" height="1080" fill="#0b0b0b" mask="url(#iris)"/>`;}
    s+=rect(0,0,W,80,'#0b0b0b')+rect(0,1000,W,80,'#0b0b0b');
    for(let i=0;i<18;i++)s+=rect(15+i*112,20,60,38,'#0b0b0b','stroke="#393939" stroke-width="2"')+rect(15+i*112,1022,60,38,'#0b0b0b','stroke="#393939" stroke-width="2"');
    s+=titleCard(7,960,160,{mode:'film',opacity:alpha(t)});
    s+=text(960,1050,'A RUBBER-HOSE PICTURE · 1930',12,'#777','text-anchor="middle" font-family="monospace" letter-spacing="4"');
    return s;
  }

  function scene8(t){
    let s=rect(0,0,W,H,'#0a0d10');
    s+=`<g clip-path="url(#filmClip)">${rect(0,70,W,940,'url(#animeSky)')}`;
    s+=circle(1490,230,86,'#fff8d2','opacity=".85" filter="url(#glow)"');
    for(let i=0;i<8;i++){const x=100+i*270,y=220+(i%3)*95;s+=cloud(x,y,.8+(i%2)*.4,'#fff',.82);}
    s+=path('M0 620Q300 510 620 590T1250 560T1920 600V1010H0Z','#698f83')+path('M0 730Q430 610 860 700T1920 670V1010H0Z','#456d61');
    // detailed neighborhood
    for(let i=0;i<9;i++){const x=-30+i*235,y=635-(i%3)*35;s+=rect(x,y,185,220,'#d8d3c6','stroke="#8d958f" stroke-width="2"')+path(`M${x-12} ${y}L${x+92} ${y-55}L${x+198} ${y}Z`,'#6f7977')+rect(x+25,y+40,52,68,'#8eb7c5')+rect(x+108,y+40,48,68,'#9fc3cd')+line(x+170,y+20,x+170,y+220,'#747f7c',3);}
    // power lines and poles
    for(let i=0;i<5;i++){const x=100+i*430;s+=line(x,160,x,800,'#4b5758',8)+line(x-55,220,x+65,220,'#4b5758',6)+line(x-45,260,x+55,260,'#4b5758',4);}
    s+=path('M0 240Q420 340 860 250T1920 260M0 300Q440 390 900 310T1920 320','none','stroke="#394648" stroke-width="2.5"');
    // crossing barriers
    s+=rect(0,790,W,220,'#777f7d')+path('M0 875H1920','none','stroke="#eee8cf" stroke-width="7" stroke-dasharray="55 35"');
    for(let i=0;i<6;i++){const x=80+i*370;s+=rect(x,710,22,150,'#e7e5dc','stroke="#6d7470" stroke-width="3"')+rect(x-3,810,150,18,'#eeeae0','stroke="#b64237" stroke-width="3"');}
    // signal lights
    s+=rect(1780,520,24,250,'#424b4b')+rect(1755,470,74,110,'#222b2c','rx="10"')+circle(1792,500,20,t>1.8&&t<3.7?'#e54c43':'#7a2d2b','filter="url(#glow)"')+circle(1792,550,20,'#314f43');
    const bx=t<2?arrivalX(t,560,80):t<3.7?560:t<4.3?lerp(560,740,ease((t-3.7)/.6)):740+(t-4.3)*330;
    const jump=t>3.05&&t<3.9?Math.sin(clamp((t-3.05)/.85)*Math.PI)*115:0;
    s+=pelicanBike(bx,875-jump,.92,{kind:'anime',distance:riderDistance(t),main:'#f7f5eb',shade:'#cfdae0',beak:'#e9a24b',frame:'#3f788f',tire:'#202a2d',rim:'#dce7e8',spoke:'#a8bcc1',basket:'#9b7c57'});
    // train sweeps through foreground
    if(t>2.25&&t<3.55){
      const q=clamp((t-2.25)/1.3),tx=lerp(-1900,2100,ease(q));
      s+=`<g transform="translate(${tx} 0)" filter="url(#blur4)"><rect x="0" y="650" width="1750" height="300" rx="35" fill="#d9e4e3" stroke="#55777c" stroke-width="5"/><rect x="0" y="695" width="1750" height="45" fill="#3f8ba3"/>${[45,275,505,735,965,1195,1425].map(x=>rect(x,765,165,110,'#203f51','stroke="#a9d4df" stroke-width="4" rx="8"')).join('')}<rect x="0" y="920" width="1750" height="30" fill="#38494d"/></g>`;
    }
    // wind lifts the letter, then the pelican catches it
    if(t>2.55&&t<4.2){
      const q=clamp((t-2.55)/1.65),ex=lerp(700,900,ease(q)),ey=760-Math.sin(q*Math.PI)*330;
      s+=envelope(ex,ey,.85,{angle:Math.sin(q*TAU*2)*32,stamp:t>4.0?8:null,fill:'#fbf3df',stroke:'#8b7357'});
      if(t<3.65){for(let i=0;i<7;i++)s+=path(`M${ex-50-i*20} ${ey+20+i*8}q-50 20 -95 0`,'none','stroke="#eaf8ff" stroke-width="2" opacity=".4"');}
    }
    // emotional lens flare and wind streaks
    s+=circle(1490,230,190,'url(#lampGlow)','opacity=".35"')+path('M1420 230H1790M1490 160V300','none','stroke="#fff7d2" stroke-width="2" opacity=".4"');
    if(t>2.55&&t<3.6)for(let i=0;i<12;i++){const y=320+i*45;s+=path(`M${80+i*40} ${y}q200 -30 430 0`,'none','stroke="#fff" stroke-width="2" opacity=".22"');}
    s+='</g>';
    s+=rect(0,0,W,70,'#07090b')+rect(0,1010,W,70,'#07090b');
    s+=titleCard(8,960,145,{mode:'cinema',opacity:alpha(t)});
    return s;
  }

  function scene9(t){
    let s=rect(0,0,W,H,'#cdbb96');
    s+=rect(0,0,W,H,'url(#woodgrain)','opacity=".6"');
    // newspaper columns
    s+=rect(55,45,1810,130,'#d8c7a5','stroke="#4c4132" stroke-width="4"')+text(960,125,'THE OCCULT CHRONICLE',70,'#342c22','text-anchor="middle" font-family="Georgia,SimSun,serif" font-weight="700" letter-spacing="6"');
    s+=line(55,190,1865,190,'#4c4132',3)+text(60,220,'VOL. XXII   ·   TUESDAY, DECEMBER 1   ·   PRICE ONE MYSTERY',14,'#5f503b','font-family="monospace" letter-spacing="2"')+text(1860,220,'EST. 1893',14,'#5f503b','text-anchor="end" font-family="monospace"');
    const cols=[70,510,950,1390];
    for(let i=0;i<3;i++)s+=line(cols[i+1]-20,245,cols[i+1]-20,1035,'#6d5b43',2);
    // headline types itself line by line
    const head1='神秘信使',head2='穿越画风';
    s+=text(80,305,head1.slice(0,Math.floor(clamp((t-.2)/.65)*head1.length)),61,'#2e271e','font-family="SimSun,serif" font-weight="900"');
    s+=text(80,372,head2.slice(0,Math.floor(clamp((t-.7)/.65)*head2.length)),61,'#2e271e','font-family="SimSun,serif" font-weight="900"');
    s+=text(82,410,'ASTRAL COURIER CROSSES TWENTY-TWO WORLDS',15,'#7d3f31','font-family="monospace" font-weight="700" letter-spacing="1"');
    // column copy made of real text lines
    const copy=['昨夜，本报记者目睹一位','不具名信使骑自行车穿过','城市。其车轮无链而转，','车筐中藏有一封未启之信。','','占星学会表示，此现象与','火星逆行及第廿二种画法','恰好同时发生。','','目击者称，他并未减速，','只在每处风景前停留片刻。'];
    copy.forEach((l,i)=>{if(l)s+=text(80,460+i*25,l,17,'#4c4132','font-family="SimSun,serif" letter-spacing="1"');});
    // photo frame and development
    s+=rect(535,260,365,340,'#3e3529','stroke="#6b5a43" stroke-width="4"')+rect(550,275,335,310,'#a49170');
    const dev=ease(clamp((t-1.9)/1.3));
    s+=`<g opacity="${dev}"><rect x="550" y="275" width="335" height="310" fill="#b6a17d"/><path d="M550 500L630 420L700 475L790 365L885 460V585H550Z" fill="#6c614e"/><circle cx="810" cy="345" r="38" fill="#d2c29f" opacity=".6"/>${pelicanBike(720,550,.48,{kind:'occult',distance:riderDistance(t),main:'#bca987',shade:'#887859',beak:'#9c865d',frame:'#574b39',tire:'#393126',rim:'#c9b995',spoke:'#77684e',basket:'#6d5b40'})}<rect x="550" y="275" width="335" height="310" fill="url(#dots)" opacity=".13"/></g>`;
    if(dev<1)s+=rect(550,275,335,310,'#6f6049',`opacity="${1-dev}"`)+path(`M550 ${275+(1-dev)*310}H885`,'none','stroke="#d9c9a8" stroke-width="4"');
    s+=text(720,630,'图 / 本报银版照相室',13,'#5d4d38','text-anchor="middle" font-family="SimSun,serif"');
    // astrology column
    s+=text(545,690,'今日星象',30,'#382e23','font-family="SimSun,serif" font-weight="700"');
    s+=`<g transform="translate(720 840)" fill="none" stroke="#65523a"><circle r="115" stroke-width="2"/><circle r="82" stroke-width="1" stroke-dasharray="3 5"/><path d="M0 -125V125M-125 0H125M-88 -88L88 88M88 -88L-88 88" stroke-width="1"/>${star(0,0,54,'none','stroke="#65523a" stroke-width="2"')}<circle r="13" stroke-width="2"/></g>`;
    for(let i=0;i<12;i++){const a=i*TAU/12;s+=text(720+Math.cos(a)*137,847+Math.sin(a)*137,['♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓'][i],15,'#65523a','text-anchor="middle"');}
    // astrologer's hand emerges from the column
    if(t>2.3){const q=ease(clamp((t-2.3)/.7));s+=`<g transform="translate(${lerp(1380,1120,q)} 730) rotate(-18)"><path d="M100 160L20 20Q-8 -20 12 -38L70 -75Q88 -85 100 -68L145 5L185 -28Q202 -43 214 -27L232 -4Q244 12 226 29L172 80L250 190Z" fill="#c4ac84" stroke="#5d4b37" stroke-width="3"/><path d="M78 -55L110 12M127 -35L153 22M170 -10L188 23" stroke="#8e7658" stroke-width="2"/></g>`;}
    // right column classified and rider
    s+=text(1420,290,'奇 人 奇 事',29,'#382e23','font-family="SimSun,serif" font-weight="700"');
    const ad=['寻  人','寻找昨夜出现的自行车手。','奖品：一张没有终点的车票。','联系人：北区天文台。'];
    ad.forEach((l,i)=>s+=text(1420,345+i*33,l,17,'#4c4132','font-family="SimSun,serif"'));
    const bx=t<2?arrivalX(t,1170,820):1170+(t>4?(t-4)*340:0);
    s+=pelicanBike(bx,920,.62,{kind:'occult',distance:riderDistance(t),main:'#bca987',shade:'#887859',beak:'#9c865d',frame:'#574b39',tire:'#393126',rim:'#c9b995',spoke:'#77684e',basket:'#6d5b40'});
    if(t>2.55&&t<4.8)s+=envelope(1110,650,1.0,{style:'news',angle:-7,stamp:t>3.35?9:null,fill:'#d9c7a3',stroke:'#6d573d'});
    if(t>3.2)s+=stampIcon(9,1110,650,1.0,-12,true);
    s+=titleCard(9,1090,160,{mode:'news',opacity:alpha(t)});
    return s;
  }

  function scene10(t){
    let s=rect(0,0,W,H,'#252a28');
    // high-angle industrial floor
    s+=path('M0 0H1920V1080H0Z','#343a37')+path('M0 280L1920 80M0 650L1920 410M300 0L0 650M1250 0L900 1080','none','stroke="#555d57" stroke-width="3" opacity=".5"');
    for(let i=0;i<8;i++){const x=80+i*250,y=210+(i%3)*150;s+=`<g transform="translate(${x} ${y})"><path d="M-70 0L0 -55L140 -5L70 50Z" fill="#4b524e" stroke="#171b19" stroke-width="4"/><path d="M-70 0V130L70 180V50M70 50L140 -5V80" fill="#3d4440" stroke="#171b19" stroke-width="4"/><circle cx="20" cy="10" r="25" fill="#222825" stroke="#e6bd32" stroke-width="4"/><path d="M20 -15V10L38 20" stroke="#e6bd32" stroke-width="4" fill="none"/></g>`;}
    // pipes and steel structure
    for(let i=0;i<5;i++){const y=110+i*58;s+=path(`M-40 ${y}H${380+i*90}Q${440+i*90} ${y} ${440+i*90} ${y+90}V1080`,'none','stroke="#767a6e" stroke-width="18"')+path(`M-40 ${y}H${380+i*90}Q${440+i*90} ${y} ${440+i*90} ${y+90}V1080`,'none','stroke="#3b413d" stroke-width="10"');}
    for(let i=0;i<4;i++)s+=path(`M${1400+i*120} 0V1080M${1400+i*120} 250H1920`,'none','stroke="#1c211f" stroke-width="20"')+path(`M${1400+i*120} 0V1080`,'none','stroke="#6d4c36" stroke-width="5" opacity=".7"');
    // hazard zones
    s+=path('M730 420L1320 280L1620 810L1000 980Z','#b29427','opacity=".14"')+path('M760 470L1280 345L1560 780L1020 930Z','none','stroke="#e6bd32" stroke-width="5" stroke-dasharray="25 14"');
    s+=rect(90,80,410,58,'url(#hazard)')+text(115,119,'ZONE 07 / 设备巡检',22,'#f1eee4','font-family="monospace" font-weight="700"');
    // security gate
    s+=`<g transform="translate(1080 360)"><rect x="-45" y="0" width="90" height="430" fill="#1b201e" stroke="#8b9187" stroke-width="4"/><rect x="45" y="0" width="90" height="430" fill="#1b201e" stroke="#8b9187" stroke-width="4"/><path d="M45 65H135M45 365H135" stroke="#e6bd32" stroke-width="12"/><circle cx="90" cy="40" r="24" fill="${t>2&&t<3.65?'#e24835':'#7fce6a'}" filter="url(#glow)"/><text x="90" y="475" text-anchor="middle" fill="#d7d8ce" font-family="monospace" font-size="22">SEC-04</text></g>`;
    const armored=t>3.65,bx=arrivalX(t,720,120)+(t>4?(t-4)*300:0);
    s+=pelicanBike(bx,830,.82,{kind:armored?'armor':'soft',distance:riderDistance(t),main:armored?'#5a6260':'#eeeae0',shade:armored?'#333b39':'#c9cdc5',beak:'#d6aa36',frame:armored?'#e6bd32':'#7d8780',tire:'#171b19',rim:'#b9beb4',spoke:'#6c746d',basket:'#5e6660'});
    // scanning table and robotic arm
    s+=path('M1290 620L1570 565L1670 650L1390 715Z','#555e58','stroke="#161b18" stroke-width="5"')+rect(1370,535,210,110,'#18231f','stroke="#8cebc4" stroke-width="3"');
    if(t>1.8&&t<4.3){
      const q=ease(clamp((t-1.8)/.8)),ex=lerp(870,1480,q),ey=lerp(700,590,q);
      s+=path(`M1650 220Q${ex+130} 280 ${ex+40} ${ey-20}`,'none','stroke="#d0a83c" stroke-width="28" stroke-linecap="round"')+path(`M1650 220Q${ex+130} 280 ${ex+40} ${ey-20}`,'none','stroke="#59615a" stroke-width="16" stroke-linecap="round"')+circle(ex+40,ey-20,20,'#1a201d','stroke="#e6bd32" stroke-width="5"');
      s+=envelope(ex,ey,.9,{style:'barcode',angle:-6,stamp:t>3.2?10:null,fill:'#e9e4d4',stroke:'#555e55'});
      if(t>2.55&&t<3.65){const scan=clamp((t-2.55)/1.1);s+=rect(1350,555,250,70,'#70f5cf',`opacity="${.12+Math.sin(t*20)*.05}"`)+line(1350,555+scan*70,1600,555+scan*70,'#8ffff0',4,'filter="url(#glow)"');s+=`<g opacity="${scan}">${pelicanBody({kind:'line',main:'none',shade:'none',beak:'none',ink:'#8ffff0'})}</g>`;}
    }
    // equipment mounts on departure
    if(t>3.65){const q=clamp((t-3.65)/.4);s+=`<g opacity="${q}" transform="translate(${bx+82} ${830-230})"><rect x="-23" y="-30" width="46" height="34" rx="8" fill="#e6bd32" stroke="#171b19" stroke-width="3"/><rect x="-15" y="-18" width="30" height="12" fill="#79e8f0"/></g><path d="M${bx+20} 745h80" stroke="#e6bd32" stroke-width="8" opacity="${q}"/>`;}
    // monitor overlays
    s+=rect(1370,110,430,190,'#111815','stroke="#7b847a" stroke-width="2"')+text(1395,145,'EQUIPMENT / LIVE',15,'#8cebc4','font-family="monospace" letter-spacing="2"');
    for(let i=0;i<4;i++)s+=rect(1395,170+i*25,300-(i*43),8,i===3?'#e6bd32':'#6b9f86')+text(1710,178+i*25,['42','67','81','99'][i],12,'#b8c6ba','font-family="monospace"');
    s+=`<g transform="translate(80 840)"><rect width="300" height="140" fill="#151a17" stroke="#687067" stroke-width="2"/><text x="20" y="35" fill="#e6bd32" font-family="monospace" font-size="16">SCAN REPORT</text><text x="20" y="70" fill="#d7ded3" font-family="monospace" font-size="14">OBJECT: LETTER</text><text x="20" y="98" fill="#d7ded3" font-family="monospace" font-size="14">CONTENT: PELICAN × 1</text><text x="20" y="125" fill="#8cebc4" font-family="monospace" font-size="14">STATUS: PASSED</text></g>`;
    s+=titleCard(10,520,145,{mode:'industrial',opacity:alpha(t)});
    return s;
  }

  function scene11(t){
    let s=rect(0,0,W,H,'#0c4d88')+rect(0,0,W,H,'url(#blueprintGrid)');
    s+=rect(45,45,1830,990,'none','stroke="#c9ecff" stroke-width="3"')+rect(60,60,1800,960,'none','stroke="#c9ecff" stroke-width="1"');
    // orthographic views in first bar
    if(t<2.35){
      const a=clamp(t/.5)*clamp((2.35-t)/.35);
      s+=`<g opacity="${a}" stroke="#d9f3ff" fill="none" stroke-width="2">`;
      s+=text(260,130,'三视图 / ORTHOGRAPHIC',23,'#d9f3ff','stroke="none" font-family="monospace" letter-spacing="3"');
      for(let k=0;k<3;k++){
        const x=230+k*520;
        s+=line(x,210,x,690,'#d9f3ff',1.5)+line(x-180,430,x+180,430,'#d9f3ff',1.5,'stroke-dasharray="10 6 2 6"');
        s+=`<g transform="translate(${x} 570) scale(${k===1?.72:.62})">${pelicanBike(0,0,1,{kind:'line',distance:0,basket:false,ink:'#d9f3ff',frame:'#d9f3ff',tire:'#d9f3ff',rim:'#d9f3ff',spoke:'#d9f3ff'})}</g>`;
        s+=text(x,740,['侧视图 / SIDE','正视图 / FRONT','俯视图 / TOP'][k],18,'#d9f3ff','stroke="none" text-anchor="middle" font-family="monospace"');
        s+=line(x-160,780,x+160,780,'#d9f3ff',1.5)+path(`M${x-160} 770v20M${x+160} 770v20`,'none','stroke="#d9f3ff" stroke-width="2"')+text(x,810,k===1?'H = 1.00':'L = 1.42',17,'#d9f3ff','stroke="none" text-anchor="middle" font-family="monospace"');
      }
      s+='</g>';
    }
    // exploded parts drift into alignment
    if(t>1.35&&t<3.4){
      const q=ease(clamp((t-1.35)/1.1));
      s+=`<g transform="translate(1490 500)" stroke="#d9f3ff" fill="none" stroke-width="2"><circle cx="${lerp(-120,0,q)}" cy="80" r="48"/><circle cx="${lerp(160,0,q)}" cy="80" r="48"/><path d="M${lerp(-260,0,q)} 20L70 -40L${lerp(260,0,q)} 20" stroke-dasharray="6 5"/><text x="0" y="-120" stroke="none" fill="#d9f3ff" font-size="20" font-family="monospace">EXPLODED / A-01</text></g>`;
    }
    // technical rider travels along a dimension line
    const bx=t<2?arrivalX(t,700,-260):700+(t>4?(t-4)*390:0);
    s+=line(0,760,1920,760,'#d9f3ff',2,'stroke-dasharray="18 7 3 7"')+line(0,825,1920,825,'#d9f3ff',1,'opacity=".6"');
    for(let i=0;i<13;i++)s+=line(i*160,748,i*160,772,'#d9f3ff',2);
    s+=pelicanBike(bx,760,.78,{kind:'line',distance:riderDistance(t),basket:false,ink:'#d9f3ff',frame:'#d9f3ff',tire:'#d9f3ff',rim:'#d9f3ff',spoke:'#d9f3ff'});
    // numbered callouts follow the moving bicycle
    const callouts=[[35,-95,'01 车铃'],[75,-220,'02 鹈鹕'],[150,55,'03 车轮 Ø 104']];
    callouts.forEach((c,k)=>{const x=bx+c[0]*.78,y=760+c[1]*.78;s+=circle(x,y,13,'#0c4d88','stroke="#d9f3ff" stroke-width="2"')+text(x,y+5,String(k+1),13,'#d9f3ff','text-anchor="middle" font-family="monospace"')+line(x,y,bx+40,y-90,'#d9f3ff',1.5)+text(x+20,y-12,c[2],16,'#d9f3ff','font-family="monospace"');});
    // drafting instruments
    if(t>1.85&&t<3.6){
      const q=ease(clamp((t-1.85)/.7));
      s+=`<g transform="translate(${lerp(1800,1180,q)} ${lerp(170,340,q)}) rotate(-18)"><path d="M0 0L-18 230L18 230Z" fill="#b9dff5" fill-opacity=".18" stroke="#e9f8ff" stroke-width="3"/><circle cy="0" r="10" fill="#0c4d88" stroke="#e9f8ff" stroke-width="3"/><path d="M-18 230H18" stroke="#e9f8ff" stroke-width="5"/></g>`;
      s+=`<g transform="translate(350 260) rotate(${lerp(-30,4,q)})"><path d="M0 0H520V45H0Z" fill="#b9dff5" fill-opacity=".12" stroke="#e9f8ff" stroke-width="3"/><path d="M60 0V45M120 0V45M180 0V45M240 0V45M300 0V45M360 0V45M420 0V45M480 0V45" stroke="#e9f8ff" stroke-width="1"/></g>`;
      s+=text(1100,260,'数量 1',20,'#d9f3ff','font-family="monospace" transform="rotate(5 1100 260)"');
    }
    // parts list types itself
    s+=rect(1250,855,570,160,'#0b467c','stroke="#d9f3ff" stroke-width="2"')+text(1270,888,'零件表 / PARTS LIST',18,'#d9f3ff','font-family="monospace" font-weight="700"');
    const rows=['A-01  车架','A-02  链条','A-03  车铃','A-04  信','A-05  鹈鹕，数量 1，材料：不详'];
    rows.forEach((r,i)=>{if(t>2.0+i*.23)s+=text(1270,918+i*22,r,15,'#d9f3ff','font-family="monospace"');});
    if(t>3.25)s+=text(1765,998,'?',44,'#ffdc77','font-family="monospace" font-weight="700" transform="rotate(-12)"');
    if(t>3.4)s+=envelope(bx+140,650,.55,{style:'blueprint',angle:-5,stamp:11,fill:'#0c4d88',stroke:'#d9f3ff'});
    s+=titleCard(11,540,140,{mode:'blueprint',opacity:alpha(t)});
    s+=text(60,1030,'DWG. PELICAN-22   ·   SCALE 1:1   ·   MATERIAL: UNKNOWN',13,'#b8e6ff','font-family="monospace" letter-spacing="2"');
    return s;
  }

  function scene12(t){
    let s=rect(0,0,W,H,'#d8d0bd');
    s+=rect(410,0,1100,1080,'#eee8d7')+rect(410,0,18,1080,'#a88b58')+rect(1492,0,18,1080,'#a88b58')+rect(410,0,1100,20,'#4b4b40')+rect(410,1060,1100,20,'#4b4b40');
    s+=rect(430,20,1060,1040,'url(#woodgrain)','opacity=".08"');
    const pan=lerp(-120,90,ease(clamp(t/5.8)));
    s+=`<g transform="translate(0 ${pan})" filter="url(#inkBleed)">`;
    // distant mountains in graded ink
    s+=path('M430 360Q550 180 700 290Q820 100 980 260Q1100 140 1240 300Q1370 160 1510 340V580H430Z','#7b8378','opacity=".18"');
    s+=path('M430 470Q600 250 760 380Q920 210 1090 390Q1270 260 1510 460V650H430Z','#5b655b','opacity=".28"');
    s+=path('M430 600Q620 390 800 500Q980 350 1160 520Q1340 380 1510 580V760H430Z','#39463e','opacity=".55"');
    // mist bands
    s+=ellipse(940,510,520,58,'#f2eddf','opacity=".85" filter="url(#blur12)"')+ellipse(1060,590,430,45,'#f2eddf','opacity=".8" filter="url(#blur12)"');
    // mountain path, bridge and stream
    s+=path('M560 1080Q740 860 820 700Q920 590 1200 520','none','stroke="#b7ae97" stroke-width="38" stroke-linecap="round"')+path('M560 1080Q740 860 820 700Q920 590 1200 520','none','stroke="#6f7568" stroke-width="3" stroke-dasharray="3 18"');
    s+=path('M430 800Q650 730 840 790T1510 760V1080H430Z','#aab8ad','opacity=".25"');
    s+=path('M760 785Q950 710 1140 790','none','stroke="#4b554b" stroke-width="16"')+path('M785 790Q780 730 830 720Q890 710 880 785M890 785Q890 720 950 720Q1010 725 995 790M1000 790Q1005 730 1060 730Q1110 740 1090 790','none','stroke="#4b554b" stroke-width="7"');
    // bamboo
    for(let i=0;i<12;i++){const x=470+(i%4)*35,y=760+Math.floor(i/4)*85;s+=line(x,y,x+18,y-230,'#3c4b3e',4)+path(`M${x+10} ${y-150}q-55 -35 -75 -5q40 20 75 5M${x+14} ${y-110}q55 -40 80 -5q-45 20 -80 5`,'#465846','opacity=".8"');}
    // pavilion and scholar
    s+=`<g transform="translate(1190 590)"><path d="M-120 0Q0 -110 120 0Z" fill="#343d34"/><path d="M-100 0H100M-80 0V120M80 0V120" stroke="#3a4338" stroke-width="9"/><rect x="-48" y="40" width="96" height="55" fill="#9a8b6d" stroke="#4d4b3d" stroke-width="3"/><circle cx="0" cy="-18" r="20" fill="#c7b99a" stroke="#4a493c" stroke-width="2"/><path d="M-28 42Q0 -18 28 42Z" fill="#697568"/><path d="M20 20L80 -5" stroke="#4a493c" stroke-width="4"/></g>`;
    // tiny rider on the mountain path
    const bx=t<2?arrivalX(t,760,600):760+(t>4?(t-4)*260:0),by=825-pan;
    s+=pelicanBike(bx,by,.43,{kind:'ink',distance:riderDistance(t),main:'#202823',shade:'#202823',beak:'#eee8d9',frame:'#252c26',tire:'#252c26',rim:'#eee8d9',spoke:'#596257',basket:'#5f5847'});
    s+='</g>';
    // letter exchange happens in screen space
    if(t>1.9&&t<4.4){
      const q=ease(clamp((t-1.9)/.7)),ex=lerp(bx+55,1110,q),ey=lerp(705-pan,660,q);
      s+=envelope(ex,ey,.7,{style:'ink',angle:-8,stamp:t>3.35?12:null,fill:'#e7dcc2',stroke:'#6c624e'});
      s+=path(`M${ex-35} ${ey+20}q-40 15 -65 2`,'none','stroke="#4c5146" stroke-width="3"');
    }
    if(t>3.35)s+=stampIcon(12,1110,660,.72,-8,true)+text(1120,635,'一程山水，一程画。',17,'#4b5147','font-family="SimSun,serif"');
    // scholar discovers the pelican already in his painting
    if(t>3.75)s+=`<g transform="translate(1260 760) rotate(-5)"><rect x="-110" y="-70" width="220" height="140" fill="#eee8d7" stroke="#6b624f" stroke-width="3"/><path d="M-100 45Q-50 -30 10 5T100 -20V60H-100Z" fill="#6d7968" opacity=".55"/><path d="M-70 40Q-20 10 40 35" fill="none" stroke="#8b826b" stroke-width="8"/>${pelicanBike(10,32,.23,{kind:'ink',distance:0,basket:false,main:'#252c26',shade:'#252c26',beak:'#e7dcc2',frame:'#252c26',tire:'#252c26',rim:'#e7dcc2',spoke:'#252c26'})}</g>`;
    s+=titleCard(12,320,500,{mode:'scroll',opacity:alpha(t)});
    s+=text(1710,1020,'墨分五色 · 信留一朱',16,'#6b6556','text-anchor="end" font-family="SimSun,serif" letter-spacing="4"');
    return s;
  }

  function scene13(t){
    let s=rect(0,0,W,H,'#e7d8b8')+rect(0,0,W,H,'url(#woodgrain)','opacity=".6"');
    s+=rect(28,28,1864,1024,'none','stroke="#263d55" stroke-width="7"');
    // Fuji and coastal sky
    s+=rect(45,45,1830,500,'#c7d9d6');
    s+=path('M680 545L1080 150L1470 545Z','#5d83a0','stroke="#263d55" stroke-width="4"')+path('M945 280L1080 150L1215 280L1160 265L1110 295L1060 260L1010 280Z','#f1ead7','stroke="#263d55" stroke-width="3"');
    s+=path('M45 545Q400 500 720 550T1830 520V650H45Z','#2c668c');
    // great wave, claws freeze at the high point
    const wave=lerp(.82,1,ease(clamp((t-1.2)/1.2)));
    s+=`<g transform="translate(1420 710) scale(${wave})"><path d="M-330 160Q-310 -240 80 -280Q270 -290 340 -80Q210 -160 90 -100Q-30 -30 -120 170Z" fill="#285d87" stroke="#17344c" stroke-width="7"/><path d="M-260 130Q-220 -170 80 -225Q220 -240 285 -90" fill="none" stroke="#e9e4d1" stroke-width="18"/><path d="M-150 160Q-130 -100 70 -160Q160 -180 220 -105" fill="none" stroke="#8fc1cf" stroke-width="11"/><path d="M90 -100Q20 -190 20 -280Q75 -245 88 -190Q105 -255 150 -275Q135 -210 145 -165Q190 -220 235 -210Q200 -160 190 -125" fill="#f0e9d7" stroke="#17344c" stroke-width="5"/><path d="M-280 170Q-100 90 100 145T350 80V250H-330Z" fill="#1d4f76" stroke="#17344c" stroke-width="6"/></g>`;
    // Tokaido road and runners move right to left
    s+=path('M45 850Q600 690 1875 760V1000H45Z','#d6bf8e')+path('M45 900Q600 740 1875 810','none','stroke="#f0e2c2" stroke-width="12"');
    for(let i=0;i<8;i++){const x=100+i*245,y=755+(i%2)*35;s+=rect(x,y,14,150,'#6b5439')+circle(x+7,y-12,38,'#e6b6b5','stroke="#6b5439" stroke-width="3"');}
    const bx=t<2?arrivalX(t,1120,1630):1120-(t>4?(t-4)*360:0);
    s+=pelicanBike(bx,860,.82,{kind:'ukiyo',distance:riderDistance(t),flip:true,main:'#2d6594',shade:'#86aebe',beak:'#d7a04e',frame:'#9b4438',tire:'#1d3343',rim:'#e7d9b9',spoke:'#426179',basket:'#9a6d42'});
    // rival courier with letter box
    const rx=bx+185+(t>2&&t<3.2?Math.sin(t*10)*16:0);
    s+=`<g transform="translate(${rx} 850)"><circle cy="-155" r="24" fill="#d8b18b" stroke="#243746" stroke-width="3"/><path d="M-28 -165Q0 -205 30 -164L18 -145H-16Z" fill="#2b3942"/><path d="M-30 -120L30 -120L45 0H-45Z" fill="#466b7b" stroke="#243746" stroke-width="3"/><path d="M-25 -105L-70 -40M25 -105L75 -55" stroke="#d8b18b" stroke-width="10" stroke-linecap="round"/><rect x="-72" y="-105" width="48" height="66" fill="#9b573e" stroke="#243746" stroke-width="4"/><path d="M-72 -105H-24M-60 -105V-40" stroke="#e5c997" stroke-width="3"/></g>`;
    if(t>2.15&&t<4.6)s+=envelope(1080,620,.85,{style:'ukiyo',angle:7,stamp:t>3.5?13:null,fill:'#e9d9b5',stroke:'#3b5264'});
    if(t>3.5)s+=stampIcon(13,1080,620,.85,8,true);
    s+=titleCard(13,530,150,{mode:'woodblock',opacity:alpha(t)});
    s+=text(1810,1010,'東海道・膝栗毛',24,'#2a4052','text-anchor="end" font-family="SimSun,serif" letter-spacing="5"');
    return s;
  }

  function scene14(t){
    let s=rect(0,0,W,H,'#b9a68e');
    // open paper box, layered depth
    s+=rect(120,70,1680,940,'#7d6754','stroke="#5e4c3e" stroke-width="8"')+rect(150,100,1620,880,'#d9c9b3');
    const shift=lerp(-45,45,ease(t/6));
    s+=`<g transform="translate(${shift} 0)">`;
    s+=path('M150 790Q400 640 700 750T1770 690V980H150Z','#889a76');
    s+=path('M150 890Q480 720 820 850T1770 780V980H150Z','#5f795f');
    // back paper layer: moon, trees, house
    s+=circle(1390,270,115,'#efe1bd','stroke="#d0b993" stroke-width="3"')+path('M250 700L390 360L530 700Z','#6d8468')+path('M230 700L350 430L470 700Z','#4f6a55')+path('M1580 740L1700 420L1820 740Z','#5c755f');
    s+=`<g transform="translate(1010 670)"><path d="M-110 0V-130L0 -210L110 -130V0Z" fill="#b66c6e" stroke="#8b5054" stroke-width="3"/><path d="M-130 -125L0 -235L130 -125Z" fill="#7e4c55"/><rect x="-25" y="-80" width="50" height="80" fill="#6b4c45"/><rect x="-78" y="-100" width="38" height="42" fill="#e8c77e"/></g>`;
    // middle paper layer
    s+=path('M150 860Q430 700 720 820T1250 790T1770 840V980H150Z','#3e5d4b');
    for(let i=0;i<9;i++){const x=230+i*180,y=820+(i%3)*35;s+=path(`M${x} ${y}v-90`,'none','stroke="#2f493c" stroke-width="8"')+ellipse(x+20,y-110,48,18,i%2?'#6f8b68':'#819972','transform="rotate(-25)"')+ellipse(x-20,y-80,45,16,'#59765b','transform="rotate(25)"');}
    // mushrooms in front
    for(let i=0;i<7;i++){const x=250+i*235,y=920;s+=rect(x-7,y-50,14,50,'#e8dcc3')+path(`M${x-35} ${y-45}Q${x} ${y-100} ${x+35} ${y-45}Z`,i%2?'#cf7776':'#d99a7e');}
    s+='</g>';
    // thin white paper pelican between layers
    const bx=arrivalX(t,800,280)+(t>4?(t-4)*330:0);
    s+=ellipse(bx+70,922,160,18,'#243a2c','opacity=".18" filter="url(#blur4)"');
    s+=pelicanBike(bx,910,.82,{kind:'paper',distance:riderDistance(t),main:'#f7f2e8',shade:'#fffdf7',beak:'#e7d3ac',frame:'#d5c7b1',tire:'#f7f2e8',rim:'#c7b8a3',spoke:'#d5c7b1',basket:'#e5d8c2'});
    // paper fox steals and ducks into a deeper layer
    if(t>1.95){
      const q=clamp((t-1.95)/1.6),fx=lerp(1160,1510,ease(q)),fy=lerp(800,680,ease(q));
      s+=`<g transform="translate(${fx} ${fy})"><path d="M-70 50Q-95 -40 -20 -70L15 -35Q60 -70 92 -20L70 60Z" fill="#c96f58" stroke="#8f4c43" stroke-width="3"/><path d="M-45 -55L-70 -120L-15 -85M35 -80L85 -120L75 -45" fill="#c96f58" stroke="#8f4c43" stroke-width="3"/><path d="M-40 -50L10 -15L55 -50L35 45H-20Z" fill="#f0dcc3"/><circle cx="-13" cy="-45" r="4" fill="#3c352f"/><circle cx="35" cy="-45" r="4" fill="#3c352f"/><path d="M10 -15L23 -15L17 -4Z" fill="#3c352f"/></g>`;
      if(t>2.25&&t<3.15)s+=envelope(fx,fy+60,.6,{style:'paper',angle:15,fill:'#f3e7d1',stroke:'#a99075'});
    }
    // wind flips the paper rider: blank back, then it flips home
    if(t>2.8&&t<3.85){
      const q=clamp((t-2.8)/1.05),sx=Math.abs(Math.cos(q*Math.PI*3)),blank=Math.cos(q*Math.PI*3)<0;
      s+=`<g transform="translate(${bx+70} 780) scale(${sx} 1) translate(${-bx-70} -780)">${pelicanBike(bx,910,.82,{kind:blank?'paper':'paper',distance:riderDistance(t),main:blank?'#fffdf7':'#f7f2e8',shade:blank?'#fffdf7':'#fffdf7',beak:blank?'#fffdf7':'#e7d3ac',frame:blank?'#fffdf7':'#d5c7b1',tire:blank?'#fffdf7':'#f7f2e8',rim:blank?'#fffdf7':'#c7b8a3',spoke:blank?'#fffdf7':'#d5c7b1',basket:blank?'#fffdf7':'#e5d8c2',opacity:blank?.35:1})}</g>`;
      if(blank)s+=text(bx+75,725,'（背面）',20,'#8f7f6c','text-anchor="middle" font-family="SimSun,serif"');
    }
    if(t>3.7)s+=envelope(1010,720,.72,{style:'paper',angle:-7,stamp:14,fill:'#f3e7d1',stroke:'#a99075'})+path('M1045 700q18 12 0 26q-18 -14 0 -26','none','stroke="#a99075" stroke-width="2"');
    s+=titleCard(14,520,160,{mode:'paper',opacity:alpha(t)});
    s+=text(1650,1010,'纸有正反，信有去处。',18,'#6d5948','text-anchor="end" font-family="SimSun,serif" letter-spacing="3"');
    return s;
  }

  function brush(x,y,w,h,c,rot=0,opacity=1){return `<path d="M${x} ${y}q${w*.5} ${-h} ${w} 0" fill="none" stroke="${c}" stroke-width="${h}" stroke-linecap="round" opacity="${opacity}" transform="rotate(${rot} ${x} ${y})"/>`;}
  function scene15(t){
    let s=rect(0,0,W,H,'#4c4035');
    // canvas and easel recede as the camera enters the painting
    const zoom=lerp(.72,1,ease(clamp(t/1.7))),ox=lerp(330,0,clamp(t/1.7));
    s+=`<g transform="translate(${ox} 0) scale(${zoom}) translate(${W*(1-1/zoom)/2} 0)">`;
    s+=rect(0,0,W,H,'#9bb28a');
    // sky and river
    s+=rect(0,0,W,620,'#b7c9bb')+circle(1510,170,90,'#f2dfa0','opacity=".55"');
    s+=path('M0 600Q420 520 820 620T1920 560V1080H0Z','#77976e');
    s+=path('M860 1080Q960 760 1230 620Q1450 520 1920 580V1080Z','#6f9fa7');
    // arch bridge
    s+=path('M950 680Q1240 380 1580 680','none','stroke="#c5b994" stroke-width="75"')+path('M950 680Q1240 380 1580 680','none','stroke="#7d8c76" stroke-width="6"');
    for(let i=0;i<12;i++){const q=i/11,x=950+q*630,y=680-Math.sin(q*Math.PI)*260;s+=line(x,y-30,x,y-95,'#7b866d',5);}
    // thousands of short impressionist strokes
    const cols=['#d8cf8d','#88a875','#5f856d','#a6bd91','#6f98a0','#c3b2c7','#e0c477','#839b68'];
    for(let i=0;i<420;i++){
      const x=hash(i)*W,y=hash(i+500)*H,w=12+hash(i+20)*42,h=4+hash(i+40)*13;
      let c=cols[i%cols.length];
      if(y>620&&x>850)c=['#6e9ba3','#87b1b5','#b6cfcb','#547f8c'][i%4];
      s+=brush(x,y,w,h,c,hash(i+80)*180-90,.35+hash(i+10)*.5);
    }
    // sunlight dapples
    for(let i=0;i<55;i++){const x=hash(i+90)*1500,y=hash(i+190)*700;s+=circle(x,y,6+hash(i)*18,'#fff1ac','opacity=".12" filter="url(#blur4)"');}
    // painter at near bank
    s+=`<g transform="translate(280 790)"><path d="M-55 150V20Q0 -40 55 20V150Z" fill="#586b68"/><circle cy="-45" r="32" fill="#d5b398"/><path d="M-35 -50Q-20 -95 15 -80Q50 -70 35 -35L15 -60Z" fill="#6a5144"/><path d="M40 10L120 -30" stroke="#d5b398" stroke-width="14" stroke-linecap="round"/><path d="M-45 150L-80 290M45 150L80 290" stroke="#414f4d" stroke-width="22"/><path d="M-90 -10L160 -40L190 180L-60 210Z" fill="#d7c39a" stroke="#6f5b40" stroke-width="7"/><path d="M-70 10L160 -20L175 120L-45 150Z" fill="#91a88d"/><path d="M70 5l50 90M20 15l30 80" stroke="#c7b06e" stroke-width="12" opacity=".8"/></g>`;
    // pelican recedes toward the bridge
    const q=clamp(t/5.8),bx=lerp(520,1320,ease(q)),by=lerp(910,670,ease(q)),sc=lerp(.9,.5,ease(q));
    s+=pelicanBike(bx,by,sc,{kind:'brush',distance:t*C.wheelC,main:'#91a47c',shade:'#c7b680',beak:'#d9ac62',frame:'#6e7b64',tire:'#53695f',rim:'#b9b58c',spoke:'#80917a',basket:'#9e825b',opacity:.9});
    // reflection reacts half a beat late
    const rq=clamp((t-.25)/5.8),rx=lerp(520,1320,ease(rq)),ry=lerp(925,690,ease(rq));
    s+=`<g transform="translate(0 ${ry*1.32}) scale(1 -.32)" opacity=".22" filter="url(#blur4)">${pelicanBike(rx,ry,sc*.9,{kind:'brush',distance:Math.max(0,t-.25)*C.wheelC,main:'#6d8c87',shade:'#a9a579',beak:'#c19d66',frame:'#5b756f',tire:'#4f6864',rim:'#a5b09a',spoke:'#718d82',basket:false})}</g>`;
    // the rider paints a letter into the painter's canvas
    if(t>2.35&&t<4.4)s+=envelope(190,790,.55,{style:'painting',angle:-8,stamp:t>3.8?15:null,fill:'#eadfc4',stroke:'#7d745a'})+path(`M170 815Q140 850 120 800`,'none','stroke="#d3a44e" stroke-width="5" stroke-linecap="round"');
    s+='</g>';
    // canvas edge at the beginning
    if(t<1.7){const a=1-clamp(t/1.7);s+=rect(0,0,W,H,'#4c4035',`opacity="${a*.92}"`)+rect(80,60,1760,960,'none',`stroke="#b99961" stroke-width="28" opacity="${a}"`);}
    s+=titleCard(15,520,145,{mode:'frame',opacity:alpha(t)});
    return s;
  }

  function scene16(t){
    let s=rect(0,0,W,H,'#f2ead8');
    const black='#151515',red='#e73535',blue='#2f78c5',yellow='#ffe12c';
    // panel grid
    s+=rect(35,35,1850,1010,'none',`stroke="${black}" stroke-width="9"`);
    s+=`<defs><clipPath id="popA"><rect x="55" y="55" width="850" height="450"/></clipPath><clipPath id="popB"><rect x="925" y="55" width="940" height="450"/></clipPath><clipPath id="popC"><rect x="55" y="525" width="560" height="500"/></clipPath><clipPath id="popD"><rect x="635" y="525" width="1230" height="500"/></clipPath></defs>`;
    // panel A: bell close-up
    s+=`<g clip-path="url(#popA)">${rect(55,55,850,450,yellow)}${path('M70 480L740 70H900L300 505Z',red)}${circle(430,290,130,'none',`stroke="${black}" stroke-width="18"`)}${path('M350 260Q430 120 520 260V350H350Z','#f6f0df',`stroke="${black}" stroke-width="12"`)}${circle(435,382,20,black)}${text(680,130,'叮！',90,black,'font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" transform="rotate(10)"')}</g>`;
    // panel B: rider mid-shot
    s+=`<g clip-path="url(#popB)">${rect(925,55,940,450,blue)}${path('M925 390L1865 230V505H925Z','#f5eedc')}${path('M925 430L1865 270','none',`stroke="${black}" stroke-width="8" stroke-dasharray="25 15"`)}${pelicanBike(1300,390,.85,{kind:'comic',distance:riderDistance(t),main:'#fff7de',shade:'#e8b84d',beak:'#f2a23b',frame:red,tire:black,rim:'#fff',spoke:black,basket:yellow})}${text(1745,145,'等等！',64,yellow,'font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" stroke="black" stroke-width="5" paint-order="stroke" transform="rotate(-5)"')}</g>`;
    // panel C: speech
    s+=`<g clip-path="url(#popC)">${rect(55,525,560,500,red)}${ellipse(335,770,205,150,'#fff6df',`stroke="${black}" stroke-width="8"`)}${path('M260 870L210 980L360 890Z','#fff6df',`stroke="${black}" stroke-width="8"`)}${text(335,755,'那是我的信吗？',34,black,'text-anchor="middle" font-family="Microsoft YaHei" font-weight="900"')}${text(335,815,'MY LETTER?',20,red,'text-anchor="middle" font-family="Impact" letter-spacing="2"')}</g>`;
    // panel D: big POW and four-color replication
    s+=`<g clip-path="url(#popD)">${rect(635,525,1230,500,yellow)}`;
    if(t<3.15){
      s+=path('M635 1025L1865 525V1025Z',red)+pelicanBike(1180,910,1,{kind:'comic',distance:riderDistance(t),main:'#fff7de',shade:'#e8b84d',beak:'#f2a23b',frame:blue,tire:black,rim:'#fff',spoke:black,basket:red});
      if(t>2.0){const sc=lerp(.5,1,easeOut(clamp((t-2)/.3)));s+=`<g transform="translate(1450 700) scale(${sc}) rotate(-9)">${star(0,0,190,yellow,`stroke="${black}" stroke-width="10"`)}${text(0,35,'叮！',120,red,'text-anchor="middle" font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" stroke="black" stroke-width="4" paint-order="stroke"')}</g>`;}
    } else {
      const cols=[yellow,red,blue,'#f4efe2'];
      for(let k=0;k<4;k++){
        const x=645+(k%2)*610,y=535+Math.floor(k/2)*245;
        s+=rect(x,y,600,235,cols[k],`stroke="${black}" stroke-width="7"`);
        const p=clamp((t-3.15)/1.0),ex=lerp(k%2?1700:650,k%2?1250:680,p),ey=610+Math.floor(k/2)*245+Math.sin(t*5+k)*18;
        s+=pelicanBike(x+300+(k%2?-80:80),y+190,.48,{kind:'comic',flip:k===3,distance:riderDistance(t),main:k===1?'#ffdc55':'#fff7de',shade:k===2?'#79b5ea':'#e8b84d',beak:'#f2a23b',frame:k===1?blue:red,tire:black,rim:'#fff',spoke:black,basket:false});
        s+=envelope(ex,ey,.45,{style:'comic',angle:t*50+k*20,stamp:t>4.15?16:null,fill:'#fff4d6',stroke:black});
      }
    }
    s+='</g>';
    if(t>4.1)s+=stampIcon(16,1600,850,1.0,-8,true);
    s+=titleCard(16,540,130,{mode:'comic',opacity:alpha(t)});
    return s;
  }

  function scene17(t){
    let s=rect(0,0,W,H,'#292624')+rect(0,0,W,H,'url(#brick)');
    // shutter and underpass
    s+=rect(90,120,780,610,'#555550','stroke="#1b1c1b" stroke-width="8"');
    for(let i=0;i<17;i++)s+=line(95,130+i*35,865,130+i*35,'#383a37',4);
    s+=path('M1030 0H1920V790H1250Q1080 500 1030 0Z','#171a19');
    // layered tags and stickers
    s+=text(220,350,'FREE',150,'#ff5bbd','font-family="Impact,Arial Black" font-weight="900" stroke="#1a1c1b" stroke-width="12" paint-order="stroke" transform="skewX(-10)"');
    s+=text(280,490,'STYLE',130,'#62e6b1','font-family="Impact,Arial Black" font-weight="900" stroke="#1a1c1b" stroke-width="10" paint-order="stroke" transform="skewX(-8)"');
    s+=text(1120,220,'NO',110,'#f6d94f','font-family="Impact,Arial Black" font-weight="900" transform="rotate(-6)"')+text(1260,320,'WALL',110,'#f6d94f','font-family="Impact,Arial Black" font-weight="900" transform="rotate(-6)"');
    s+=path('M1120 380Q1300 210 1480 420T1770 300','none','stroke="#62e6b1" stroke-width="17" stroke-linecap="round"')+path('M1120 410Q1300 240 1480 450T1770 330','none','stroke="#ff5bbd" stroke-width="5" stroke-linecap="round"');
    for(let i=0;i<14;i++){const x=120+i*130,y=560+(i%3)*110;s+=rect(x,y,70,70,i%2?'#e6d7b4':'#f2b85d',`stroke="#181a19" stroke-width="3" transform="rotate(${i*13-30} ${x} ${y})"`)+text(x+35,y+44,['22','GO','!!','P'][i%4],22,'#1c1e1d','text-anchor="middle" font-family="Impact" font-weight="900"');}
    // spray overspray dots
    for(let i=0;i<90;i++){const x=hash(i)*W,y=hash(i+100)*H;s+=circle(x,y,1+hash(i+8)*3,i%2?'#62e6b1':'#ff5bbd','opacity=".25"');}
    // camera pans along wall
    const pan=lerp(-100,80,ease(t/6));
    s+=`<g transform="translate(${pan} 0)">`;
    const bx=arrivalX(t,700,120)+(t>4?(t-4)*340:0);
    s+=ellipse(bx+70,920,170,20,'#111','opacity=".35" filter="url(#blur4)"');
    s+=pelicanBike(bx,900,.9,{kind:'spray',distance:riderDistance(t),main:'#202625',shade:'#2d4940',beak:'#f1a547',frame:'#62e6b1',tire:'#111615',rim:'#62e6b1',spoke:'#ff5bbd',basket:'#303c37',glow:'#62e6b1'});
    // graffiti character comes alive and chases
    if(t>1.75){const q=clamp((t-1.75)/.7),cx=lerp(1450,bx+260,q),cy=780;s+=`<g transform="translate(${cx} ${cy})"><path d="M-45 120L-20 0L30 0L60 120M-15 0L-55 75M25 0L70 55" fill="none" stroke="#151918" stroke-width="18" stroke-linecap="round"/><path d="M-60 0Q0 -70 60 0L35 110H-35Z" fill="#ff5bbd" stroke="#151918" stroke-width="6"/><circle cy="-55" r="48" fill="#62e6b1" stroke="#151918" stroke-width="6"/><path d="M-30 -70L-20 -105L0 -78M15 -80L40 -110L45 -60" fill="#62e6b1" stroke="#151918" stroke-width="5"/><circle cx="-15" cy="-58" r="6" fill="#151918"/><circle cx="18" cy="-58" r="6" fill="#151918"/><path d="M-15 -30Q0 -15 20 -32" fill="none" stroke="#151918" stroke-width="5"/><rect x="58" y="-10" width="34" height="75" rx="8" fill="#e8e3d4" stroke="#151918" stroke-width="4"/><path d="M70 0H80" stroke="#ff5bbd" stroke-width="8"/></g>`;}
    if(t>2.2&&t<4.5)s+=envelope(bx+150,780,.7,{style:'tag',angle:-12,stamp:t>3.1?17:null,fill:'#e9e1cf',stroke:'#1d211f'});
    if(t>3.0)s+=stampIcon(17,bx+150,780,.65,-12,true);
    // pelican sprays its own name, the final arrow points back at itself
    if(t>2.7){const q=clamp((t-2.7)/1.45);s+=`<g opacity="${q}"><path d="M960 600Q1110 530 1240 610T1510 580" fill="none" stroke="#62e6b1" stroke-width="24" stroke-linecap="round" stroke-dasharray="${q*700} 700"/><text x="1235" y="570" fill="#62e6b1" font-family="Impact,Arial Black" font-weight="900" stroke="#171a19" stroke-width="6" paint-order="stroke" transform="skewX(-8)">PELICAN</text><path d="M1560 620Q1660 690 1500 830M1500 830l55 -15 -8 55" fill="none" stroke="#ff5bbd" stroke-width="13" stroke-linecap="round" stroke-dasharray="${q*260} 260"/></g>`;}
    s+='</g>';
    s+=titleCard(17,530,150,{mode:'graffiti',opacity:alpha(t)});
    s+=text(1810,1020,'WALLS ARE LETTERS WAITING TO BE READ.',14,'#b8afa2','text-anchor="end" font-family="monospace" letter-spacing="2"');
    return s;
  }

  function scene18(t){
    let s=rect(0,0,W,H,'#101b2c');
    s+=`<g shape-rendering="crispEdges">`;
    // parallax 16-bit backgrounds
    const scroll=riderDistance(t)*.18;
    s+=rect(0,0,W,760,'#182e49');
    for(let i=0;i<20;i++){const x=C.fract(i*.17-scroll*.0004)*W-80,y=120+(i%4)*80;s+=rect(x,y,80,80,'#244b62')+rect(x+16,y+16,48,48,'#396c7e');}
    for(let i=0;i<14;i++){const x=C.fract(i*.21-scroll*.0007)*W-120,y=410+(i%3)*50;s+=path(`M${x} 500V${y}h30v-30h30v30h30v-60h30v60h30v-30h30v200H${x}Z`,'#1c594f');}
    s+=rect(0,690,W,390,'#6d4e3b');
    for(let i=0;i<40;i++){const x=C.fract(i*.13-scroll*.001)*W;s+=rect(x,720,54,26,'#8f6c4c')+rect(x,780,54,26,'#5c4337');}
    // platforms and pits
    const gap=620;
    s+=rect(0,850,gap,230,'#8a5c3f')+rect(1230,850,690,230,'#8a5c3f');
    s+=rect(0,835,gap,25,'#b1d477')+rect(1230,835,690,25,'#b1d477');
    for(let i=0;i<12;i++){s+=rect(40+i*160,865,80,24,i%3===0?'#e5c15a':'#9a6b49');}
    // coins
    for(let i=0;i<8;i++){const x=250+i*140,y=690-Math.sin(i*.7)*70;s+=rect(x,y,24,32,'#ffdc55','stroke="#a56d2b" stroke-width="4"')+rect(x+7,y+7,10,18,'#fff1a0');}
    // brick block
    s+=rect(1410,580,110,110,'#c27a45','stroke="#5d392c" stroke-width="6"')+line(1410,635,1520,635,'#5d392c',5)+line(1465,580,1465,690,'#5d392c',5);
    // HUD
    s+=rect(45,40,530,92,'#0b1423','stroke="#79e06e" stroke-width="4"')+text(70,82,'SCORE 002200',26,'#eaf7dd','font-family="monospace" font-weight="700"')+text(70,116,'WORLD  19 / 22',18,'#79e06e','font-family="monospace"');
    s+=rect(1535,40,340,92,'#0b1423','stroke="#79e06e" stroke-width="4"')+text(1560,82,'LIVES',18,'#79e06e','font-family="monospace"')+[0,1,2].map(i=>pelicanBike(1605+i*70,118,.13,{kind:'pixel',distance:0,basket:false,main:'#f2efe1',shade:'#8fd3e8',beak:'#ffc857',frame:'#79e06e',tire:'#0b1423',rim:'#f2efe1',spoke:'#79e06e'})).join('');
    // rider jumps the pit during the event
    let bx=arrivalX(t,500,80),by=850;
    if(t>=2&&t<3.35){const q=clamp((t-2)/1.35);bx=lerp(500,1420,q);by=850-Math.sin(q*Math.PI)*270;}
    else if(t>=3.35)bx=1420;
    if(t>4)bx+=(t-4)*280;
    s+=pelicanBike(bx,by,.72,{kind:'pixel',distance:riderDistance(t),main:'#f2efe1',shade:'#8fd3e8',beak:'#ffc857',frame:'#79e06e',tire:'#111827',rim:'#f2efe1',spoke:'#79e06e',basket:'#b87945'});
    // pixel monster steals the letter
    if(t>1.75&&t<3.0){const q=clamp((t-1.75)/.7),mx=lerp(900,1120,q),my=810;s+=`<g transform="translate(${mx} ${my})"><rect x="-40" y="-50" width="80" height="50" fill="#a96bd1" stroke="#251b38" stroke-width="5"/><rect x="-28" y="-72" width="56" height="30" fill="#a96bd1"/><rect x="-18" y="-60" width="12" height="14" fill="#fff"/><rect x="8" y="-60" width="12" height="14" fill="#fff"/><rect x="-10" y="-38" width="20" height="8" fill="#251b38"/><rect x="-30" y="0" width="18" height="15" fill="#251b38"/><rect x="12" y="0" width="18" height="15" fill="#251b38"/></g>`;if(t<2.35)s+=envelope(mx,my-92,.38,{style:'pixel',angle:0,fill:'#f3e4bd',stroke:'#5d392c'});}
    if(t>2.85&&t<3.2){const q=clamp((t-2.85)/.35);s+=`<g transform="translate(1120 810) scale(1 ${lerp(1,.18,q)})"><rect x="-40" y="-50" width="80" height="50" fill="#a96bd1" stroke="#251b38" stroke-width="5"/></g>`;}
    if(t>2.95&&t<3.8){const q=clamp((t-2.95)/.85),ex=lerp(1120,1465,q),ey=700-Math.sin(q*Math.PI)*240;s+=envelope(ex,ey,.5,{style:'pixel',angle:q*360,stamp:t>3.75?18:null,fill:'#f3e4bd',stroke:'#5d392c'});}
    if(t>3.25&&t<4.1){const q=clamp((t-3.25)/.85);s+=rect(1410,580-Math.sin(q*Math.PI)*90,110,110,'#c27a45','stroke="#5d392c" stroke-width="6"');}
    if(t>3.8)s+=text(960,260,'1UP',100,'#ffdc55','text-anchor="middle" font-family="monospace" font-weight="900" stroke="#7a3c25" stroke-width="8" paint-order="stroke" transform="rotate(-4)"');
    if(t>4.15)s+=stampIcon(18,1660,610,.8,-4,true);
    s+='</g>';
    s+=titleCard(18,520,145,{mode:'pixel',opacity:alpha(t)});
    return s;
  }

  function scene19(t){
    let s=rect(0,0,W,H,'#070812');
    // camera dives from high above
    const dive=lerp(1.35,1,easeOut(clamp(t/1.5))),dy=lerp(-90,0,easeOut(clamp(t/1.5)));
    s+=`<g transform="translate(960 540) scale(${dive}) translate(-960 ${-540+dy})">`;
    s+=rect(0,0,W,650,'#0c0b1d');
    // neon skyline
    for(let i=0;i<16;i++){
      const x=-40+i*130,h=180+hash(i)*340,w=80+hash(i+5)*45;
      s+=rect(x,650-h,w,h,i%2?'#101226':'#15132b','stroke="#262646" stroke-width="2"');
      for(let j=0;j<Math.floor(h/42);j++)for(let k=0;k<3;k++){if(hash(i*31+j*7+k)>.42)s+=rect(x+10+k*24,660-h+j*38,10,15,i%3?'#25f4ee':'#ff3faf','opacity=".45"');}
    }
    // elevated rail
    s+=path('M-50 290L1970 170','none','stroke:#252743" stroke-width="38"')+path('M-50 270L1970 150','none','stroke="#25f4ee" stroke-width="3" opacity=".7"');
    // holographic signs
    s+=rect(130,340,330,150,'#11172b','stroke="#ff3faf" stroke-width="3"')+text(295,405,'NIGHT',46,'#ff3faf','text-anchor="middle" font-family="monospace" font-weight="700" filter="url(#glow)"')+text(295,455,'CITY / 24H',22,'#25f4ee','text-anchor="middle" font-family="monospace" letter-spacing="3"');
    s+=rect(1510,300,280,190,'#11172b','stroke="#25f4ee" stroke-width="3"')+text(1650,380,'夢',70,'#25f4ee','text-anchor="middle" font-family="SimSun,serif" filter="url(#glow)"')+text(1650,435,'DREAM.exe',20,'#ff3faf','text-anchor="middle" font-family="monospace"');
    // street and reflections
    s+=rect(0,650,W,430,'url(#cyberGround)')+path('M0 650H1920','none','stroke="#25f4ee" stroke-width="3" opacity=".5"');
    for(let i=0;i<18;i++){const x=hash(i)*W,y=680+hash(i+20)*360;s+=rect(x,y,50+hash(i)*150,3,i%2?'#ff3faf':'#25f4ee','opacity=".2" filter="url(#glow)"');}
    const approach=clamp(t/1.8),bx=960+(t>4?(t-4)*300:0),by=lerp(720,900,approach),sc=lerp(.35,.9,approach);
    // mirrored rider in puddle
    s+=`<g transform="translate(0 ${by*1.45}) scale(1 -.45)" opacity=".22" filter="url(#blur4)">${pelicanBike(bx,by,sc,{kind:'neon',distance:riderDistance(t),main:'#111426',shade:'#202a45',beak:'#ff4fa3',frame:'#25f4ee',tire:'#090c18',rim:'#25f4ee',spoke:'#ff3faf',basket:'#162239',glow:'#25f4ee'})}</g>`;
    s+=pelicanBike(bx,by,sc,{kind:'neon',distance:riderDistance(t),main:'#111426',shade:'#202a45',beak:'#ff4fa3',frame:'#25f4ee',tire:'#090c18',rim:'#25f4ee',spoke:'#ff3faf',basket:'#162239',glow:'#25f4ee'});
    // patrol drone
    if(t>1.75&&t<4.8){const q=ease(clamp((t-1.75)/.5)),dx=lerp(1480,bx+260,q),dy=350;s+=`<g transform="translate(${dx} ${dy})"><ellipse rx="90" ry="28" fill="#151a2b" stroke="#25f4ee" stroke-width="3"/><ellipse cy="20" rx="45" ry="18" fill="#0c1020" stroke="#ff3faf" stroke-width="3"/><circle cy="30" r="9" fill="${t>4?'#74ff9c':'#ff3f5f'}" filter="url(#glow)"/><path d="M-75 -5L-115 -35M75 -5L115 -35" stroke="#25f4ee" stroke-width="4"/><ellipse cx="-120" cy="-38" rx="35" ry="5" fill="none" stroke="#25f4ee" stroke-width="3"/><ellipse cx="120" cy="-38" rx="35" ry="5" fill="none" stroke="#25f4ee" stroke-width="3"/><path d="M-20 40L-45 95H45L20 40" fill="#25f4ee" opacity=".08"/></g>`;}
    // address scan
    if(t>2.2&&t<3.1){const q=clamp((t-2.2)/.9);s+=path(`M${bx+80} ${by-220}L${bx+260} ${by-160}L${bx+160} ${by-110}Z`,'#25f4ee',`opacity=".12" stroke="#25f4ee" stroke-width="2"`)+envelope(bx+150,by-160,.55,{style:'hologram',angle:-5,fill:'#182239',stroke:'#25f4ee'});s+=rect(1180,480,430,95,'#0a0d1a','stroke="#ff3f5f" stroke-width="2"')+text(1205,516,'ADDRESS SCAN',14,'#25f4ee','font-family="monospace" letter-spacing="2"')+text(1205,555,t>2.8?'地址不存在 / NOT FOUND':'正在解析地址…',24,'#ff3f5f','font-family="monospace" font-weight="700"');}
    // giant billboard changes to the pelican's live image
    if(t>2.9){
      const q=clamp((t-2.9)/.35);
      s+=`<g opacity="${q}"><rect x="650" y="150" width="650" height="350" fill="#0b1022" stroke="#ff3faf" stroke-width="4"/><path d="M665 480H985" stroke="#25f4ee" stroke-width="2" stroke-dasharray="5 7"/><text y="135" x="975" text-anchor="end" fill="#25f4ee" font-family="monospace" font-size="18" letter-spacing="3">LIVE / 你正在观看</text>${pelicanBike(925,470,.9,{kind:'neon',distance:riderDistance(t),main:'#111426',shade:'#202a45',beak:'#ff4fa3',frame:'#25f4ee',tire:'#090c18',rim:'#25f4ee',spoke:'#ff3faf',basket:'#162239',glow:'#25f4ee'})}${rect(665,165,620,320,'url(#scanlinesLight)')}</g>`;
      if(t>3.25)s+=text(975,540,'看，是它。',24,'#f5f1ff','text-anchor="end" font-family="Microsoft YaHei"');
    }
    if(t>4.0)s+=rect(1180,480,430,95,'#0a0d1a','stroke="#74ff9c" stroke-width="2"')+text(1205,516,'ADDRESS SCAN',14,'#25f4ee','font-family="monospace" letter-spacing="2"')+text(1205,555,'已授权 / AUTHORIZED',24,'#74ff9c','font-family="monospace" font-weight="700"');
    if(t>4.1)s+=envelope(bx+150,by-160,.55,{angle:-5,stamp:19,fill:'#182239',stroke:'#25f4ee'});
    // rain overlay
    s+=rect(0,0,W,H,'url(#rain)');
    s+='</g>';
    s+=titleCard(19,520,145,{mode:'cyber',opacity:alpha(t)});
    return s;
  }

  function scene20(t){
    const freeze=t>3.15&&t<4.45,bustNod=freeze?Math.sin((t-3.15)*18)*7:0;
    let s=rect(0,0,W,H,'#35254f')+rect(0,0,W,H,'url(#vaporSky)');
    s+=circle(1420,260,150,'url(#sunset)','opacity=".9"');
    // retro desktop
    s+=rect(0,0,W,H,'#5b3f76','opacity=".22"');
    const gridOff=(riderDistance(t)*.08)%90;
    for(let i=-12;i<=12;i++)s+=line(960+i*34,540,960+i*240,1080,'#73e6e1',1.5,'opacity=".55"');
    for(let i=0;i<11;i++){const q=C.fract(i/11+gridOff/900),y=540+q*q*540;s+=line(0,y,W,y,'#73e6e1',1.5,`opacity="${.2+q*.5}"`);}
    // low poly palms and marble bust
    function palm(x,y,sc){return `<g transform="translate(${x} ${y}) scale(${sc})"><path d="M0 0Q30 -160 5 -300" stroke="#302345" stroke-width="18" fill="none"/><path d="M5 -300Q-100 -370 -170 -290Q-80 -310 5 -300M5 -300Q100 -390 180 -300Q90 -325 5 -300M5 -300Q-30 -420 -90 -410Q-20 -380 5 -300M5 -300Q80 -410 145 -390Q70 -360 5 -300" fill="#493064" stroke="#302345" stroke-width="4"/></g>`;}
    s+=palm(180,830,1)+palm(1740,810,.9);
    s+=`<g transform="translate(1560 660) rotate(${bustNod} 0 120)"><rect x="-110" y="120" width="220" height="80" fill="#cfc5dc"/><path d="M-55 120V50Q-80 -20 -45 -65L-30 -130Q0 -165 35 -130L55 -65Q80 -15 55 50V120Z" fill="url(#marble)" stroke="#f7efff" stroke-width="2"/><path d="M-28 -105Q0 -90 30 -108M-20 -78H-5M18 -78H32M-8 -48Q4 -38 17 -49" fill="none" stroke="#878198" stroke-width="3"/><path d="M-30 -125Q-70 -170 -35 -190Q-5 -205 5 -170Q25 -205 55 -178Q80 -145 35 -125" fill="#d7d0e2"/></g>`;
    // main desktop window with rider inside
    const tt=freeze?3.15+Math.sin((t-3.15)*18)*.05:t;
    const bx=650+(t>4?(t-4)*260:0);
    const windowRider=(t<2.6||t>4.5)?pelicanBike(bx-100,620,.78,{kind:'wire',distance:riderDistance(tt),main:'url(#marble)',shade:'#d9d2e2',beak:'#d9b077',frame:'#f7efff',tire:'#6d5c86',rim:'#fff0ff',spoke:'#8ce7e4',basket:'#c4b4d8',glow:'#73e6e1'}):'';
    s+=`<g transform="translate(100 90)"><rect width="1130" height="700" rx="12" fill="#d8c8e8" stroke="#fff0ff" stroke-width="4" filter="url(#softShadow)"/><rect width="1130" height="42" rx="12" fill="#5b3f76"/><circle cx="24" cy="21" r="6" fill="#f5a5df"/><circle cx="44" cy="21" r="6" fill="#f5a5df"/><text x="565" y="28" text-anchor="middle" fill="#fff0ff" font-family="monospace" font-size="15">RIDE.EXE — 二十二种画法</text><rect x="12" y="54" width="1106" height="634" fill="#39266b"/><circle cx="850" cy="200" r="100" fill="url(#sunset)"/><path d="M12 480H1118V688H12Z" fill="#5a3e83"/><path d="M565 300L12 688M565 300L1118 688M565 300V688" stroke="#73e6e1" stroke-width="2"/>${windowRider}</g>`;
    // letter file icon and mouse drag into trash
    if(t>1.8&&t<3.3){const q=ease(clamp((t-1.8)/1.1)),fx=lerp(1020,1660,q),fy=lerp(350,820,q);s+=`<g transform="translate(${fx} ${fy}) rotate(${q*8})">${envelope(0,0,1,{style:'file',w:105,h:125,fill:'#f4eafa',stroke:'#5b3f76',label:'LETTER.TXT'})}</g>`;s+=`<g transform="translate(${fx+30} ${fy+30})"><path d="M0 0V55L10 42L18 58L27 53L19 38H35Z" fill="#fff" stroke="#5b3f76" stroke-width="3"/></g>`;}
    // trash window
    s+=`<g transform="translate(1490 740)"><rect width="310" height="230" rx="10" fill="#d8c8e8" stroke="#fff0ff" stroke-width="4"/><rect width="310" height="35" rx="10" fill="#5b3f76"/><text x="155" y="24" text-anchor="middle" fill="#fff" font-family="monospace" font-size="13">RECYCLE BIN</text><path d="M105 70H205L195 190H115Z" fill="#b8a8ce" stroke="#5b3f76" stroke-width="3"/><path d="M90 70H220M135 55H180" stroke="#5b3f76" stroke-width="7"/><path d="M140 95L150 165M160 95V165M180 95L170 165" stroke="#7c6896" stroke-width="3"/></g>`;
    // pelican rides out of its window to rescue the file
    if(t>2.6&&t<4.5){const q=ease(clamp((t-2.6)/1.1)),rx=lerp(650,1550,q),ry=lerp(710,850,q);s+=pelicanBike(rx,ry,.55,{kind:'wire',distance:riderDistance(t),main:'url(#marble)',shade:'#d9d2e2',beak:'#d9b077',frame:'#f7efff',tire:'#6d5c86',rim:'#fff0ff',spoke:'#8ce7e4',basket:false});if(t>3.35)s+=envelope(rx+85,ry-65,.45,{angle:-8,fill:'#f4eafa',stroke:'#5b3f76'});}
    // tape stutter overlays
    if(freeze){const k=Math.floor((t-3.15)*12)%4;s+=rect(0,0,W,H,'#fff','opacity=".07"')+rect(0,180+k*130,W,18,'#25f4ee','opacity=".25"')+rect(0,450-k*90,W,10,'#ff3faf','opacity=".25"')+text(960,1000,'◀◀  TAPE STUTTER  ▶▶',20,'#fff0ff','text-anchor="middle" font-family="monospace" letter-spacing="6"');}
    // sent dialog
    if(t>4.35){const q=clamp((t-4.35)/.3);s+=`<g transform="translate(960 410) scale(${q})"><rect x="-290" y="-100" width="580" height="200" rx="12" fill="#d8c8e8" stroke="#fff0ff" stroke-width="4" filter="url(#softShadow)"/><rect x="-290" y="-100" width="580" height="40" rx="12" fill="#5b3f76"/><text x="0" y="-72" text-anchor="middle" fill="#fff" font-family="monospace" font-size="15">MAIL.EXE</text><circle cx="-220" cy="10" r="30" fill="#74d7a1"/><path d="M-237 10l15 15 30 -35" fill="none" stroke="#fff" stroke-width="6"/><text x="-165" y="5" fill="#4a3261" font-family="Microsoft YaHei" font-size="28" font-weight="700">邮件已发送</text><text x="-165" y="45" fill="#7d568f" font-family="monospace" font-size="16">TO: 你 / DELIVERED</text></g>`;}
    s+=titleCard(20,520,140,{mode:'vapor',opacity:alpha(t)});
    return s;
  }

  function scene21(t){
    let s=rect(0,0,W,H,'#090a12');
    const tick=Math.floor(t*12),jump=Math.sin(t*17)*8;
    s+=`<g transform="translate(${jump} 0)" filter="url(#rgbGlitch)">`;
    // broken video frame
    s+=rect(55,55,1810,970,'#151525','stroke="#34344b" stroke-width="3"');
    for(let i=0;i<18;i++){const y=80+i*52;s+=rect(70,y,1780,48,i%3?'#11121e':'#19182a');}
    // corrupted city blocks
    for(let i=0;i<26;i++){const x=C.fract(hash(i)-t*.02)*W,y=250+hash(i+20)*520,w=30+hash(i+7)*180,h=20+hash(i+12)*90;s+=rect(x,y,w,h,['#25f4ee','#ff3d8d','#f2e94e','#7257ff'][i%4],`opacity="${.12+hash(i)*.28}"`);}
    // rider jumps between fragments
    let bx=arrivalX(t,700,-180);
    if(t>2.35&&t<3.2)bx=1120+Math.floor((t-2.35)*10)*65;
    if(t>=3.2)bx=1660+(t-3.2)*240;
    const by=820-Math.abs(Math.sin(t*6))*30;
    s+=pelicanBike(bx,by,.85,{kind:'glitch',distance:riderDistance(t),main:'#202033',shade:'#35334f',beak:'#ffb14d',frame:'#ff3d8d',tire:'#0b0c16',rim:'#25f4ee',spoke:'#ff3d8d',basket:'#24243a',glow:'#ff3d8d'});
    // the envelope address corrupts, then characters return one by one
    if(t>1.5&&t<4.6){
      const ex=bx+145,ey=by-145;
      s+=envelope(ex,ey,.78,{style:'glitch',angle:Math.sin(t*20)*4,stamp:t>4.2?21:null,fill:'#ddd9eb',stroke:'#ff3d8d'});
      const addr='画风的尽头';
      for(let i=0;i<5;i++){
        const fixed=t>2.95+i*.18,ch=fixed?addr[i]:['#','@','?','0','/'][i];
        s+=text(ex-38+i*19,ey+26,ch,14,fixed?'#3c3550':'#ff3d8d','font-family="monospace" font-weight="700"');
      }
    }
    // horizontal tearing strips
    for(let k=0;k<7;k++){
      const y=180+k*115+Math.sin(t*9+k)*18,h=8+hash(k+tick)*30;
      s+=rect(k%2?0:40,y,1840,h,k%2?'#25f4ee':'#ff3d8d','opacity=".28"');
      s+=rect(k%2?200:0,y+45,1700,4,'#fff','opacity=".35"');
    }
    // fatal error dialog
    if(t>2.2&&t<4.2){
      const q=t<2.45?lerp(.3,1,easeOut((t-2.2)/.25)):t>3.8?1-clamp((t-3.8)/.4):1;
      s+=`<g transform="translate(1120 400) scale(${q})"><rect x="-360" y="-150" width="720" height="300" fill="#d9d9e2" stroke="#fff" stroke-width="3"/><rect x="-360" y="-150" width="720" height="45" fill="#ff3d8d"/><text x="-335" y="-120" fill="#fff" font-family="monospace" font-size="17">VIDEO_PLAYER / FATAL ERROR</text><text x="355" y="-120" text-anchor="end" fill="#fff" font-family="monospace" font-size="22">×</text><path d="M-310 -65l55 55 55 -55 55 55 55 -55" fill="none" stroke="#ff3d8d" stroke-width="10"/><text x="0" y="45" text-anchor="middle" fill="#242333" font-family="Microsoft YaHei" font-size="38" font-weight="700">信件无法投递</text><text x="0" y="90" text-anchor="middle" fill="#6e687b" font-family="monospace" font-size="18">ERR_LETTER_NOT_DELIVERABLE</text><rect x="-90" y="112" width="180" height="36" fill="#bcb9c9" stroke="#777184"/><text x="0" y="137" text-anchor="middle" fill="#3d3949" font-family="monospace" font-size="15">RETRY</text></g>`;
    }
    // player UI fragments
    s+=rect(90,930,380,60,'#1b1b2b','stroke="#ff3d8d" stroke-width="2"')+rect(110,955,90,8,'#ff3d8d')+rect(220,955,220,8,'#34344b');
    s+=text(1760,970,'00:22 / ??::??',18,'#ff3d8d','text-anchor="end" font-family="monospace"');
    // code rain and compression blocks
    for(let i=0;i<18;i++){const x=80+i*105,y=100+((tick*37+i*71)%650);s+=text(x,y,['0','1','X','#'][i%4],13,i%2?'#25f4ee':'#ff3d8d','font-family="monospace" opacity=".35"');}
    s+='</g>';
    if(t>4.15)s+=stampIcon(21,bx+145,by-145,.85,-9,true);
    s+=titleCard(21,520,140,{mode:'error',opacity:alpha(t)});
    return s;
  }

  const sceneFns=[scene0,scene1,scene2,scene3,scene4,scene5,scene6,scene7,scene8,scene9,scene10,scene11,scene12,scene13,scene14,scene15,scene16,scene17,scene18,scene19,scene20,scene21];
  function renderScene(globalT){
    globalT=clamp(globalT,0,C.DURATION);
    let content,idx=-1,opts={};
    if(globalT<C.INTRO){content=sceneIntro(globalT);}
    else if(globalT>=C.OUTRO){content=sceneOutro(globalT-C.OUTRO);opts={noTransition:true,grainOpacity:.16};}
    else {idx=Math.floor((globalT-C.INTRO)/C.WORLD_LEN);content=sceneFns[idx](globalT-C.INTRO-idx*C.WORLD_LEN);opts={idx,grainOpacity:[.22,.12,.1,.08,.08,.08,.15,.32,.12,.3,.18,.1,.12,.18,.16,.2,.18,.25,.05,.18,.14,.32][idx]};}
    return C.DEFS+C.globalFinish(content,globalT,opts);
  }
  window.FilmScenes={renderScene,sceneFns};
})();
