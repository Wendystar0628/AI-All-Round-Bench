/* A Pelican, Twenty-Two Ways — deterministic SVG film engine */
(() => {
  'use strict';
  const W = 1920, H = 1080, FPS = 60;
  const DURATION = 149, INTRO = 5, WORLD_LEN = 6, OUTRO = 137;
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const fract = x => x - Math.floor(x);
  const hash = n => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const f = (n, d = 1) => Number(n).toFixed(d);
  const px = n => f(n, 2);
  const pt = (x, y) => `${px(x)},${px(y)}`;
  const pts = a => a.map(p => pt(p[0], p[1])).join(' ');
  const rgba = (hex, a) => {
    const h = hex.replace('#','');
    const v = h.length === 3 ? h.split('').map(c => c+c).join('') : h;
    return `rgba(${parseInt(v.slice(0,2),16)},${parseInt(v.slice(2,4),16)},${parseInt(v.slice(4,6),16)},${a})`;
  };
  const wheelR = 52, wheelC = TAU * wheelR, rideSpeed = wheelC;

  const WORLDS = [
    {cn:'红黑拼贴风', en:'Red-Black Collage', color:'#e6352b', stamp:'急件'},
    {cn:'星际列车风', en:'Interstellar Railway', color:'#d9ad55', stamp:'星孔'},
    {cn:'奇幻冒险金饰风', en:'Fantasy Adventure', color:'#e0ad3d', stamp:'火漆'},
    {cn:'清爽蓝白校园风', en:'Bright Campus', color:'#54aee8', stamp:'访客'},
    {cn:'Galgame 美术风', en:'Galgame Art', color:'#ef9db5', stamp:'樱花'},
    {cn:'萌系 Q 版', en:'Chibi', color:'#f2a6bb', stamp:'糖果'},
    {cn:'偶像音游风', en:'Idol Rhythm Game', color:'#fa55bb', stamp:'PERFECT'},
    {cn:'1930 年代黑白橡皮管卡通', en:'Rubber Hose Cartoon', color:'#ddd6c8', stamp:'默片'},
    {cn:'现代数码动画', en:'Modern Digital Anime', color:'#64bfff', stamp:'车站'},
    {cn:'复古神秘学印刷风', en:'Retro Occult Print', color:'#8d6d43', stamp:'星盘'},
    {cn:'工业机能风', en:'Industrial Tech', color:'#e7bb32', stamp:'已检'},
    {cn:'蓝图工程绘图', en:'Blueprint', color:'#9edcff', stamp:'审核'},
    {cn:'水墨国风', en:'Chinese Ink Painting', color:'#292b29', stamp:'朱印'},
    {cn:'浮世绘', en:'Ukiyo-e', color:'#255b91', stamp:'驿印'},
    {cn:'剪纸艺术', en:'Paper Cut', color:'#d87376', stamp:'窗花'},
    {cn:'印象派', en:'Impressionism', color:'#73a76e', stamp:'签名'},
    {cn:'波普艺术', en:'Pop Art', color:'#ffd527', stamp:'POW!'},
    {cn:'街头涂鸦', en:'Graffiti', color:'#61e6b1', stamp:'喷漆'},
    {cn:'像素艺术', en:'Pixel Art', color:'#74e06d', stamp:'CLEAR'},
    {cn:'赛博朋克', en:'Cyberpunk', color:'#25f4ee', stamp:'二维码'},
    {cn:'蒸汽波', en:'Vaporwave', color:'#fa8ee8', stamp:'已发送'},
    {cn:'故障艺术', en:'Glitch Art', color:'#ff3d8d', stamp:'ERROR'}
  ];

  const DEFS = `
  <defs>
    <filter id="softShadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="12" stdDeviation="16" flood-color="#000" flood-opacity=".25"/></filter>
    <filter id="paperShadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="8" dy="14" stdDeviation="0" flood-color="#000" flood-opacity=".22"/></filter>
    <filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="neonGlow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4" result="b1"/><feGaussianBlur stdDeviation="14" result="b2"/><feMerge><feMergeNode in="b2"/><feMergeNode in="b1"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="blur4"><feGaussianBlur stdDeviation="4"/></filter>
    <filter id="blur12"><feGaussianBlur stdDeviation="12"/></filter>
    <filter id="blur26"><feGaussianBlur stdDeviation="26"/></filter>
    <filter id="inkBleed" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".018 .09" numOctaves="2" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G"/></filter>
    <filter id="roughPaper" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" seed="12" result="n"/><feColorMatrix in="n" type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .11"/></feComponentTransfer><feBlend in="SourceGraphic" mode="multiply"/></filter>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".78" numOctaves="2" seed="4" result="n"/><feColorMatrix in="n" type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 .14"/></feComponentTransfer></filter>
    <filter id="halftone" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="1" seed="8" result="n"/><feColorMatrix in="n" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 5 -2"/></filter>
    <filter id="rgbGlitch" x="-10%" y="-10%" width="120%" height="120%"><feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 .04 0 0 0 0 0 0 0 0 0 .03 0 0 0 1 0" result="rgb"/><feOffset in="rgb" dx="5" dy="0"/><feBlend in="SourceGraphic" in2="rgb" mode="screen"/></filter>
    <pattern id="grid20" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#d7efff" stroke-opacity=".15" stroke-width="1"/><circle cx="0" cy="0" r="1.5" fill="#d7efff" fill-opacity=".4"/></pattern>
    <pattern id="blueprintGrid" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="#c7ecff" stroke-opacity=".28" stroke-width="1"/><path d="M40 0V80M0 40H80" fill="none" stroke="#c7ecff" stroke-opacity=".1" stroke-width="1"/></pattern>
    <pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2.3" fill="#151515"/></pattern>
    <pattern id="dotsLight" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.7" fill="#fff" fill-opacity=".24"/></pattern>
    <pattern id="halftoneHeavy" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="3.7" fill="#151515"/></pattern>
    <pattern id="scanlines" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 1H6" stroke="#000" stroke-opacity=".28" stroke-width="2"/></pattern>
    <pattern id="scanlinesLight" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 1H5" stroke="#fff" stroke-opacity=".11" stroke-width="1"/></pattern>
    <pattern id="woodgrain" width="180" height="70" patternUnits="userSpaceOnUse"><path d="M0 8 Q40 0 80 10 T180 7 M0 26 Q55 38 100 25 T180 30 M0 48 Q40 40 90 53 T180 47 M0 65 Q60 55 120 68 T180 62" fill="none" stroke="#6e492d" stroke-opacity=".16" stroke-width="2"/></pattern>
    <pattern id="hazard" width="48" height="24" patternUnits="userSpaceOnUse" patternTransform="skewX(-28)"><rect width="24" height="24" fill="#e9bd2e"/><rect x="24" width="24" height="24" fill="#1c1d1c"/></pattern>
    <pattern id="barcode" width="8" height="60" patternUnits="userSpaceOnUse"><rect width="2" height="60"/><rect x="4" width="4" height="60"/></pattern>
    <pattern id="rain" width="90" height="150" patternUnits="userSpaceOnUse" patternTransform="skewX(-14)"><path d="M20 0L4 72M68 55L48 142" stroke="#c6f7ff" stroke-opacity=".28" stroke-width="2"/></pattern>
    <pattern id="brick" width="180" height="90" patternUnits="userSpaceOnUse"><rect width="180" height="90" fill="#463d39"/><path d="M0 0H180M0 45H180M90 0V45M0 45V90M180 45V90" stroke="#211e1d" stroke-width="6"/><path d="M4 5H176M4 50H176" stroke="#6a5a50" stroke-opacity=".35" stroke-width="2"/></pattern>
    <pattern id="confetti" width="160" height="160" patternUnits="userSpaceOnUse"><path d="M12 25l9 4-5 9z" fill="#e75165"/><circle cx="110" cy="34" r="5" fill="#4ba6d9"/><path d="M75 104l11-8 3 13z" fill="#f2c84b"/><circle cx="145" cy="130" r="4" fill="#8d74c7"/></pattern>
    <linearGradient id="nightSky" x2="0" y2="1"><stop stop-color="#070b1d"/><stop offset=".55" stop-color="#17213b"/><stop offset="1" stop-color="#3c294a"/></linearGradient>
    <linearGradient id="campusSky" x2="0" y2="1"><stop stop-color="#5ab8f2"/><stop offset=".6" stop-color="#b9e8ff"/><stop offset="1" stop-color="#f8fcff"/></linearGradient>
    <linearGradient id="animeSky" x2="0" y2="1"><stop stop-color="#187fd2"/><stop offset=".48" stop-color="#78c6f5"/><stop offset="1" stop-color="#e7f7ff"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff0a8"/><stop offset=".25" stop-color="#c7922f"/><stop offset=".52" stop-color="#ffe58b"/><stop offset=".78" stop-color="#9a6719"/><stop offset="1" stop-color="#f6d56f"/></linearGradient>
    <linearGradient id="paper" x2=".7" y2="1"><stop stop-color="#fbf7ee"/><stop offset="1" stop-color="#e8deca"/></linearGradient>
    <linearGradient id="cyberGround" x2="0" y2="1"><stop stop-color="#151329"/><stop offset="1" stop-color="#070710"/></linearGradient>
    <linearGradient id="vaporSky" x2="0" y2="1"><stop stop-color="#39266b"/><stop offset=".4" stop-color="#bd66b8"/><stop offset=".7" stop-color="#f4a1c7"/><stop offset="1" stop-color="#72dfe0"/></linearGradient>
    <linearGradient id="marble" x2="1" y2="1"><stop stop-color="#fffaf2"/><stop offset=".4" stop-color="#d8d4df"/><stop offset=".48" stop-color="#8c88a4"/><stop offset=".53" stop-color="#f4eef8"/><stop offset="1" stop-color="#aaa5bc"/></linearGradient>
    <linearGradient id="animeRim" x2="1" y2="0"><stop stop-color="#fff7d7" stop-opacity=".2"/><stop offset=".7" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#b6ecff"/></linearGradient>
    <radialGradient id="sunset"><stop stop-color="#fff4b0"/><stop offset=".35" stop-color="#f4aa79"/><stop offset="1" stop-color="#ba6189"/></radialGradient>
    <radialGradient id="lampGlow"><stop stop-color="#fff5b0" stop-opacity=".9"/><stop offset=".25" stop-color="#ffd66c" stop-opacity=".35"/><stop offset="1" stop-color="#ffd66c" stop-opacity="0"/></radialGradient>
    <clipPath id="filmClip"><rect width="1920" height="1080"/></clipPath>
    <clipPath id="oldFilmClip"><rect x="250" y="80" width="1420" height="920" rx="28"/></clipPath>
  </defs>`;

  function svgOpen(extra = '') { return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" ${extra}>`; }
  function text(x, y, str, size = 32, fill = '#fff', extra = '') {
    return `<text x="${px(x)}" y="${px(y)}" font-size="${size}" fill="${fill}" ${extra}>${esc(str)}</text>`;
  }
  function line(x1,y1,x2,y2,stroke,width=2,extra='') { return `<path d="M${pt(x1,y1)}L${pt(x2,y2)}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extra}/>`; }
  function circle(x,y,r,fill,extra='') { return `<circle cx="${px(x)}" cy="${px(y)}" r="${px(r)}" fill="${fill}" ${extra}/>`; }
  function rect(x,y,w,h,fill,extra='') { return `<rect x="${px(x)}" y="${px(y)}" width="${px(w)}" height="${px(h)}" fill="${fill}" ${extra}/>`; }
  function ellipse(x,y,rx,ry,fill,extra='') { return `<ellipse cx="${px(x)}" cy="${px(y)}" rx="${px(rx)}" ry="${px(ry)}" fill="${fill}" ${extra}/>`; }
  function path(d,fill='none',extra='') { return `<path d="${d}" fill="${fill}" ${extra}/>`; }

  function star(x,y,r,fill,extra='') {
    const p=[]; for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?r*.43:r;p.push(pt(x+Math.cos(a)*rr,y+Math.sin(a)*rr));}
    return `<polygon points="${p.join(' ')}" fill="${fill}" ${extra}/>`;
  }
  function cloud(x,y,s,fill='#fff',opacity=.8) {
    return `<g transform="translate(${px(x)} ${px(y)}) scale(${s})" fill="${fill}" opacity="${opacity}"><ellipse cx="0" cy="0" rx="90" ry="35"/><ellipse cx="-55" cy="-18" rx="50" ry="34"/><ellipse cx="20" cy="-32" rx="62" ry="45"/><ellipse cx="76" cy="-7" rx="47" ry="29"/></g>`;
  }
  function riderDistance(t) {
    if (t < 2) return Math.max(0,t) * rideSpeed;
    if (t < 4) return 2 * rideSpeed;
    return (2 + t - 4) * rideSpeed;
  }
  function arrivalX(t, endX, startX = -340) { return t < 2 ? lerp(startX, endX, clamp(t/2)) : endX; }

  function wheel(cx,cy,r,angle,opt={}) {
    const tire=opt.tire||'#191817', rim=opt.rim||'#ddd8cb', spoke=opt.spoke||'#9d978b', width=opt.width||8;
    let s=`<g transform="translate(${pt(cx,cy)})"><circle r="${r}" fill="none" stroke="${tire}" stroke-width="${width}"/>`;
    if(opt.glow) s+=`<circle r="${r-2}" fill="none" stroke="${opt.glow}" stroke-width="3" filter="url(#neonGlow)"/>`;
    s+=`<circle r="${r-width*.65}" fill="none" stroke="${rim}" stroke-width="${width*.28}"/>`;
    s+=`<g transform="rotate(${px(angle*180/Math.PI)})" stroke="${spoke}" stroke-width="${opt.spokeWidth||1.5}" opacity=".9">`;
    for(let i=0;i<10;i++){const a=i*TAU/10;s+=line(0,0,Math.cos(a)*(r-width),Math.sin(a)*(r-width),spoke,opt.spokeWidth||1.5);}
    s+=`</g>${circle(0,0,Math.max(3,r*.09),rim)}</g>`;
    return s;
  }

  function bikeFrame(opt={}) {
    const c=opt.frame||'#b43b30', dark=opt.dark||'#24211d', metal=opt.metal||'#d7d0c1', w=opt.lineWidth||8;
    let s='';
    s+=line(0,0,70,-3,c,w,'stroke-linecap="round"');
    s+=line(70,-3,54,-78,c,w,'stroke-linecap="round"');
    s+=line(54,-78,0,0,c,w,'stroke-linecap="round"');
    s+=line(54,-78,125,-78,c,w,'stroke-linecap="round"');
    s+=line(70,-3,125,-78,c,w,'stroke-linecap="round"');
    s+=line(125,-78,150,0,c,w,'stroke-linecap="round"');
    s+=path('M125 -78 L119 -104 L145 -111', 'none', `stroke="${metal}" stroke-width="${w*.7}" fill="none" stroke-linecap="round"`);
    s+=path('M44 -82 Q58 -94 78 -83', 'none', `stroke="${dark}" stroke-width="10" stroke-linecap="round"`);
    s+=circle(70,-3,15,dark);
    s+=`<g transform="translate(70 -3) rotate(${px((opt.pedal||0)*180/Math.PI)})">${line(-20,0,20,0,metal,4)}${rect(23,-3,16,6,dark,'rx="2"')}${rect(-39,-3,16,6,dark,'rx="2"')}</g>`;
    s+=path('M0 -3 Q35 -14 70 -3', 'none', `stroke="${dark}" stroke-width="2" opacity=".65"`);
    if(opt.basket!==false) s+=`<path d="M132 -118 L184 -118 L176 -76 L141 -76 Z" fill="${opt.basket||'#b78a52'}" stroke="${dark}" stroke-width="3"/><path d="M138 -113H179M142 -103H178M144 -92H176M149 -82H174" stroke="${dark}" stroke-width="2" opacity=".55"/>`;
    return s;
  }

  function pelicanBody(opt={}) {
    const kind=opt.kind||'simple', main=opt.main||'#f5f0e6', shade=opt.shade||'#d8d0bf', ink=opt.ink||'#26231f', beak=opt.beak||'#e9a33d';
    const bob = opt.bob || 0, squash = opt.squash || 1;
    const headX = kind==='chibi'?96:98, headY = kind==='chibi'?-177:-189;
    let s=`<g transform="translate(0 ${px(bob)}) translate(60 -108) scale(1 ${squash}) translate(-60 108)">`;
    if(kind==='pixel') {
      const P=(x,y,w,h,c)=>rect(x,y,w,h,c);
      s+=P(27,-141,50,46,main)+P(36,-158,34,20,main)+P(77,-174,38,34,main)+P(109,-165,51,18,beak)+P(109,-147,36,10,'#f5c85b')+P(92,-164,7,7,ink)+P(19,-117,17,31,shade)+P(37,-95,56,12,main)+P(56,-83,12,20,beak)+P(79,-83,12,20,beak);
      return s+'</g>';
    }
    if(kind==='ink') {
      s+=path('M19 -86 C9 -116 23 -141 50 -146 C57 -166 69 -185 88 -191 C106 -197 122 -186 120 -173 L164 -167 L119 -151 C108 -126 100 -100 80 -81 C58 -63 32 -65 19 -86 Z','#222825','stroke="#222825" stroke-width="7" stroke-linejoin="round" filter="url(#inkBleed)"');
      s+=path('M119 -173 L167 -167 L126 -155 Z','#eee8d9','stroke="#222825" stroke-width="3"');
      s+=path('M40 -120 Q63 -91 77 -104 Q64 -74 34 -89 Z','#0f1513','opacity=".65"');
      s+=circle(105,-181,3.5,'#f7f2e7');
      return s+'</g>';
    }
    if(kind==='sharp') {
      s+=path('M5 -76 L24 -121 L19 -153 L54 -169 L75 -200 L114 -197 L139 -176 L198 -166 L137 -151 L119 -115 L88 -69 L42 -62 Z',main,'stroke="#111" stroke-width="4" stroke-linejoin="round"');
      s+=path('M119 -178 L190 -167 L133 -155 Z','#e6352b');
      s+=path('M32 -113 L75 -91 L91 -111 L49 -137 Z','#e6352b');
      s+=circle(105,-183,5,'#e6352b');
      return s+'</g>';
    }
    if(kind==='brush') {
      const cols=['#6c9a68','#89ad75','#c2c77f','#e4c88e','#7a9db2','#b68bb2'];
      for(let i=0;i<11;i++){const x=24+hash(i+9)*64,y=-146+hash(i+31)*57;s+=ellipse(x,y,20+hash(i)*14,9+hash(i+2)*7,cols[i%cols.length],`opacity=".62" transform="rotate(${hash(i+3)*80-40} ${px(x)} ${px(y)})"`);}
      s+=ellipse(headX,headY,24,21,'#c9b28e','opacity=".75"');
      s+=path('M112 -193 L167 -180 L118 -169 Z','#e0b15e','opacity=".8"');
      s+=path('M30 -117 Q61 -92 81 -105','none','stroke="#5e765d" stroke-width="10" stroke-linecap="round" opacity=".6"');
      return s+'</g>';
    }
    // shared cartoon anatomy; each treatment changes geometry, line and palette
    let bodyFill=main, bodyStroke=ink, sw=kind==='line'?4:(kind==='comic'?7:3.2);
    if(kind==='gold'){bodyFill='#111522';bodyStroke='#e7bc60';sw=2.5;}
    if(kind==='armor'){bodyFill='#5a6260';bodyStroke='#171b1a';sw=4;}
    if(kind==='paper'){bodyFill='#f7f2e8';bodyStroke='#b7aa96';sw=2;}
    if(kind==='neon'){bodyFill='#111426';bodyStroke='#36f5ef';sw=3;}
    if(kind==='wire'){bodyFill='url(#marble)';bodyStroke='#f8f1ff';sw=2.2;}
    if(kind==='occult'){bodyFill='#bca987';bodyStroke='#3c3327';sw=2.5;}
    if(kind==='ukiyo'){bodyFill='#2d6594';bodyStroke='#182b3e';sw=3;}
    if(kind==='glitch'){bodyFill='#202033';bodyStroke='#ff3d8d';sw=2;}
    s+=`<g ${kind==='glitch'?'filter="url(#rgbGlitch)"':''}>`;
    s+=ellipse(56,-108,kind==='chibi'?43:48,kind==='chibi'?39:43,bodyFill,`stroke="${bodyStroke}" stroke-width="${sw}"`);
    s+=path(`M69 -131 C64 -154 74 -174 ${headX} -181 C${headX+16} -187 ${headX+24} -171 ${headX+17} -158 C107 -138 103 -104 82 -83`, 'none', `stroke="${bodyStroke}" stroke-width="${kind==='chibi'?31:22}" stroke-linecap="round"`);
    s+=path(`M69 -131 C64 -154 74 -174 ${headX} -181 C${headX+16} -187 ${headX+24} -171 ${headX+17} -158 C107 -138 103 -104 82 -83`, 'none', `stroke="${bodyFill}" stroke-width="${kind==='chibi'?25:16}" stroke-linecap="round"`);
    s+=ellipse(headX,headY,kind==='chibi'?35:25,kind==='chibi'?33:23,bodyFill,`stroke="${bodyStroke}" stroke-width="${sw}"`);
    // long bill and pouch
    const bx=kind==='chibi'?117:120, by=kind==='chibi'?-181:-190;
    s+=path(`M${bx} ${by} L${bx+77} ${by+13} Q${bx+51} ${by+40} ${bx+8} ${by+24} Z`,beak,`stroke="${bodyStroke}" stroke-width="${sw*.7}" stroke-linejoin="round"`);
    s+=path(`M${bx+6} ${by+21} Q${bx+49} ${by+44} ${bx+67} ${by+16}`, 'none', `stroke="${kind==='neon'?'#ff4fa3':shade}" stroke-width="${kind==='chibi'?5:3}" opacity=".75"`);
    // eye
    s+=circle(headX+10,headY-5,kind==='chibi'?7:4.2,kind==='hose'?'#fff':ink);
    if(kind==='hose') s+=path(`M${headX+5} ${headY-13} L${headX+17} ${headY-2} L${headX+5} ${headY+1} Z`,'#111');
    else if(kind!=='line') s+=circle(headX+11,headY-6,1.5,'#fff');
    // wing
    let wing='M27 -123 Q53 -141 75 -117 Q58 -88 32 -91 Q18 -103 27 -123 Z';
    if(kind==='armor') wing='M20 -126 L49 -139 L82 -119 L70 -88 L29 -88 L15 -105 Z';
    if(kind==='paper') wing='M23 -121 L49 -133 L78 -113 L69 -87 L31 -87 Z';
    if(kind==='sharp') wing='M24 -117 L67 -94 L83 -111 L42 -135 Z';
    s+=path(wing,kind==='paper'?'#fffdf7':shade,`stroke="${bodyStroke}" stroke-width="${sw*.8}" stroke-linejoin="round"`);
    if(kind==='comic') s+=`<path d="${wing}" fill="url(#halftoneHeavy)" opacity=".55"/>`;
    if(kind==='anime'){s+=path('M30 -119 Q50 -132 70 -115','none','stroke="#fff" stroke-width="3" opacity=".65"');s+=path('M38 -102 Q54 -111 66 -101','none','stroke="#9bb5c0" stroke-width="2"/>');}
    if(kind==='ukiyo'){s+=path('M33 -115l16 12m0-18 16 13m0-15 11 10','none','stroke="#d7e5dc" stroke-width="2" opacity=".7"');}
    if(kind==='gold'){s+=path('M32 -119 Q50 -129 69 -113','none','stroke="#e7bc60" stroke-width="2" opacity=".8"');}
    if(kind==='armor'){s+=path('M21 -126 L39 -137 L53 -129 L36 -116 Z','#e8c33b',`stroke="${bodyStroke}" stroke-width="2"`);}
    // adventurer cape
    if(kind==='cape') s+=path('M34 -140 Q1 -126 -10 -85 Q16 -96 39 -107 Z','#c84d3f','stroke="#66352d" stroke-width="3"');
    // idol costume
    if(kind==='idol') {s+=path('M24 -139 L45 -150 L65 -137 L74 -105 L48 -95 L20 -108 Z','#f45fbd','stroke="#5a184b" stroke-width="3"');s+=path('M30 -138l18 27 18-29','none','stroke="#ffe66d" stroke-width="5"');s+=path('M99 -211l-8-18 18 9 12-15 3 23','#ffdc55','stroke="#9f6d1b" stroke-width="2"');}
    // halo
    if(kind==='soft') s+=ellipse(headX,headY-38,31,8,'none','stroke="#8fdcff" stroke-width="5" opacity=".8"');
    // helmet/goggles industrial
    if(kind==='armor'){s+=path(`M${headX-25} ${headY-6} Q${headX} ${headY-40} ${headX+29} ${headY-5} L${headX+18} ${headY+9} L${headX-16} ${headY+9} Z`,'#e4bd31','stroke="#171b1a" stroke-width="4"');s+=rect(headX-7,headY-12,35,15,'#76e9ef','stroke="#171b1a" stroke-width="3" rx="4"');}
    if(kind==='neon'){s+=path(`M${headX-20} ${headY-14} Q${headX+5} ${headY-26} ${headX+24} ${headY-10} L${headX+17} ${headY+4} L${headX-12} ${headY+3} Z`,'#13243a','stroke="#ff3faf" stroke-width="3"');}
    if(kind==='wire'){s+=path('M30 -122 L50 -99 L74 -117 M50 -99 L54 -84 M88 -165 L106 -179 L121 -173','none','stroke="#fff" stroke-width="1.2" opacity=".8"');}
    s+='</g></g>';
    return s;
  }

  function pelicanBike(x,y,s,opt={}) {
    const kind=opt.kind||'simple', d=opt.distance??riderDistance(0), angle=d/wheelR, pedal=angle;
    const tire=opt.tire||'#1d1c1a', rim=opt.rim||'#d7d1c4', frame=opt.frame||'#b74335', ink=opt.ink||'#24211d';
    let g=`<g transform="translate(${px(x)} ${px(y)}) scale(${opt.flip?-s:s} ${s})" style="--rider-line:${opt.ink||'#27251f'}" ${opt.opacity!=null?`opacity="${opt.opacity}"`:''} ${opt.extra||''}>`;
    if(kind==='line') {
      g+=`<g fill="none" stroke="var(--rider-line,#27251f)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">`;
      g+=circle(0,0,52,'none',`stroke="var(--rider-line,#27251f)" stroke-width="4"`)+circle(150,0,52,'none',`stroke="var(--rider-line,#27251f)" stroke-width="4"`);
      g+=path('M0 0L70 -3L54 -78L0 0M54 -78L125 -78L70 -3L150 0L125 -78M125 -78L119 -104L145 -111','none','stroke="var(--rider-line,#27251f)" stroke-width="4"');
      g+=ellipse(56,-108,48,43,'none',`stroke="var(--rider-line,#27251f)" stroke-width="4"`);
      g+=path('M69 -131C64 -154 74 -174 98 -181C114 -187 122 -174 115 -158L192 -166L120 -151C103 -118 93 -91 82 -83','none','stroke="var(--rider-line,#27251f)" stroke-width="4"');
      g+=path('M28 -121Q52 -140 75 -116Q57 -90 32 -92','none','stroke="var(--rider-line,#27251f)" stroke-width="3"');
      g+=`</g>`;
      return g+'</g>';
    }
    if(kind==='ink'){
      g+=`<g fill="none" stroke="#252c26" stroke-linecap="round" filter="url(#inkBleed)"><path d="M-52 0a52 52 0 1 1 104 0a52 52 0 1 1 -104 0" stroke-width="5"/><path d="M98 0a52 52 0 1 1 104 0a52 52 0 1 1 -104 0" stroke-width="5"/><circle cx="0" cy="0" r="4" fill="#252c26"/><circle cx="150" cy="0" r="4" fill="#252c26"/></g>`;
    } else {
      g+=wheel(0,0,52,angle,{tire,rim,spoke:opt.spoke,glow:opt.glow});
      g+=wheel(150,0,52,angle,{tire,rim,spoke:opt.spoke,glow:opt.glow});
    }
    g+=bikeFrame({frame,metal:rim,dark:tire,basket:opt.basket,pedal,lineWidth:opt.frameWidth});
    if(opt.basket!==false&&opt.mail!==false&&kind!=='line'){
      const mf=opt.mailFill||(kind==='paper'?'#fffdf7':'#f3ead7'),ms=opt.mailStroke||(kind==='neon'?'#25f4ee':kind==='glitch'?'#ff3d8d':tire);
      if(kind==='pixel'){g+=rect(145,-111,28,18,mf)+rect(148,-108,22,12,'none',`stroke="${ms}" stroke-width="2"`);}
      else {g+=rect(145,-111,28,18,mf,`stroke="${ms}" stroke-width="1.5"`)+path('M145 -111L159 -101L173 -111','none',`stroke="${ms}" stroke-width="1.2"`);}
      if(d>2.5*wheelR*TAU)g+=rect(163,-108,7,7,opt.frame,`stroke="${ms}" stroke-width="1"`);
      if(kind==='glitch')g+=rect(149,-109,28,18,'none','stroke="#25f4ee" stroke-width="1" opacity=".7"');
    }
    // legs reach the rotating pedals
    const legColor=kind==='hose'?'#f4f0e6':(kind==='armor'?'#333b39':(opt.beak||beakColor(kind)));
    const pa=pedal, foot1=[70+Math.cos(pa)*23,-3+Math.sin(pa)*23], foot2=[70-Math.cos(pa)*23,-3-Math.sin(pa)*23];
    if(kind==='chibi') {
      g+=path('M50 -81 Q42 -58 51 -43','none',`stroke="${legColor}" stroke-width="11" stroke-linecap="round"`);
      g+=path('M69 -82 Q78 -58 68 -43','none',`stroke="${legColor}" stroke-width="11" stroke-linecap="round"`);
      g+=ellipse(54,-40,12,6,legColor)+ellipse(65,-40,12,6,legColor);
    } else if(kind==='hose') {
      g+=path(`M51 -80 Q35 -40 ${foot2[0]} ${foot2[1]}`, 'none', `stroke="${legColor}" stroke-width="9" stroke-linecap="round"`);
      g+=path(`M69 -82 Q94 -47 ${foot1[0]} ${foot1[1]}`, 'none', `stroke="${legColor}" stroke-width="9" stroke-linecap="round"`);
      g+=ellipse(foot1[0]+6,foot1[1],15,8,'#fff',`stroke="#111" stroke-width="2"`)+ellipse(foot2[0]+6,foot2[1],15,8,'#fff',`stroke="#111" stroke-width="2"`);
    } else if(kind==='pixel') {
      g+=rect(48,-81,9,27,legColor)+rect(67,-81,9,27,legColor)+rect(foot1[0]-4,foot1[1]-3,18,6,legColor)+rect(foot2[0]-4,foot2[1]-3,18,6,legColor);
    } else {
      g+=path(`M50 -81 Q39 -43 ${foot2[0]} ${foot2[1]}`, 'none', `stroke="${legColor}" stroke-width="${kind==='chibi'?10:7}" stroke-linecap="round"`);
      g+=path(`M69 -82 Q91 -46 ${foot1[0]} ${foot1[1]}`, 'none', `stroke="${legColor}" stroke-width="${kind==='chibi'?10:7}" stroke-linecap="round"`);
      g+=path(`M${foot1[0]-2} ${foot1[1]} q15 2 22 8`, 'none', `stroke="${legColor}" stroke-width="7" stroke-linecap="round"`);
      g+=path(`M${foot2[0]-2} ${foot2[1]} q15 2 22 8`, 'none', `stroke="${legColor}" stroke-width="7" stroke-linecap="round"`);
    }
    // wing/feather hand reaches handlebar for most styles
    if(!['sharp','ink','paper','hose','pixel'].includes(kind)) g+=path('M74 -119 Q104 -120 132 -104','none',`stroke="${kind==='neon'?'#36f5ef':(kind==='armor'?'#333b39':'#d8d0bf')}" stroke-width="7" stroke-linecap="round"`);
    g+=pelicanBody({kind,main:opt.main,shade:opt.shade,ink,beak:opt.beak,bob:opt.bob,squash:opt.squash});
    if(opt.lamp) g+=circle(148,-121,42,'url(#lampGlow)')+rect(142,-128,13,18,'#ffe28a','stroke="#70501b" stroke-width="2" rx="3"');
    if(kind==='spray') {
      for(let i=0;i<9;i++){const a=hash(i+kind.length)*TAU,r=80+hash(i+7)*55;g+=circle(70+Math.cos(a)*r,-105+Math.sin(a)*r,2+hash(i+3)*4,i%2?'#5ff0c2':'#ff5bbd',`opacity=".75"`);}
    }
    if(kind==='glitch') {
      g+=`<g opacity=".45" transform="translate(-9 3)">${pelicanBody({kind:'simple',main:'#ff2255',shade:'#ff2255',beak:'#33ffff',ink:'#33ffff'})}</g>`;
    }
    g+='</g>';
    return g;
  }
  function beakColor(kind){return kind==='neon'?'#ff4fa3':kind==='armor'?'#d6aa36':'#e6a13d';}

  function fancyEnvelope(opt,fill,stroke,w,h){
    const seal=(x=w*.28,y=-h*.18,s=.3,r=-7)=>opt.stamp!=null?stampIcon(opt.stamp,x,y,s,r,true):'';
    switch(opt.style){
      case 'folded':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2.5" rx="2"`)+path(`M${-w/2} ${-h/2}L0 5L${w/2} ${-h/2}M${-w/2} ${h/2}L-15 9M${w/2} ${h/2}L15 9`,'none',`stroke="${stroke}" stroke-width="2" opacity=".8"`)+path(`M8 ${-h/2+2}L${w/2-2} ${-h/2+2}L${w/2-2} 4Z`,'#ddd3c0',`stroke="${stroke}" stroke-width="1.5"`)+line(-39,17,-5,17,stroke,2)+seal(-25,-16,.32,-8);
      case 'scroll':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2"`)+rect(-w/2-7,-h/2,14,h,stroke)+rect(w/2-7,-h/2,14,h,stroke)+line(-w/2+12,0,w/2-12,0,stroke,1,'stroke-dasharray="3 4"')+text(-w/2+18,-5,'信',22,stroke,'font-family="SimSun,serif" font-weight="700"')+line(-w/2+18,14,w/2-20,14,stroke,2)+seal();
      case 'pass':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2.5" rx="12"`)+circle(-w/2+15,-h/2+15,5,'none',`stroke="${stroke}" stroke-width="2"`)+text(-w/2+12,-3,'VISITOR',11,stroke,'font-family="monospace" font-weight="700"')+text(-w/2+12,19,'访客通行',17,stroke,'font-weight="700"')+seal(w*.28,-h*.12,.34,-6);
      case 'heart':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2.5" rx="8"`)+path(`M${-w/2} ${-h/2}L0 4L${w/2} ${-h/2}M${-w/2} ${h/2}L-12 8M${w/2} ${h/2}L12 8`,'none',`stroke="${stroke}" stroke-width="2"`)+path('M22 20C-2 6 -5 -12 9 -12C16 -12 22 -6 22 -1C22 -6 28 -12 35 -12C49 -12 46 6 22 20Z','#f4a6c1','stroke="#fff" stroke-width="2"')+seal(-26,-17,.3,-8);
      case 'candy':return path(`M${-w/2} ${-h/2}L${-w/2-20} ${-h/2-12}L${-w/2-17} ${h/2+12}L${-w/2} ${h/2}H${w/2}L${w/2+20} ${h/2+12}L${w/2+17} ${-h/2-12}L${w/2} ${-h/2}Z`,fill,`stroke="${stroke}" stroke-width="2.5"`)+path(`M${-w/2-12} ${-h/2+5}L${-w/2+2} 0L${-w/2-12} ${h/2-5}M${w/2+12} ${-h/2+5}L${w/2-2} 0L${w/2+12} ${h/2-5}`,'none',`stroke="${stroke}" stroke-width="2"`)+text(0,7,'SWEET POST',13,stroke,'text-anchor="middle" font-family="monospace" font-weight="700"')+seal(27,-16,.3,-8);
      case 'idol':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="3" rx="5"`)+rect(-w/2+7,-h/2+7,w-14,h-14,'none',`stroke="${stroke}" stroke-width="1.5" stroke-dasharray="4 3"`)+star(-w/2+22,0,13,'#ffdc55','stroke="#d94ba9" stroke-width="2"')+text(4,-3,'LIVE MAIL',15,stroke,'text-anchor="middle" font-family="monospace" font-weight="700"')+text(4,17,'ADMIT ONE',10,stroke,'text-anchor="middle" font-family="monospace"')+seal(w*.29,-h*.18,.3,-8);
      case 'intertitle':return rect(-w/2,-h/2,w,h,'#efe8d8','stroke="#181818" stroke-width="5"')+rect(-w/2+9,-h/2+9,w-18,h-18,'none','stroke="#181818" stroke-width="2"')+text(0,8,'LETTER',25,'#181818','text-anchor="middle" font-family="Georgia,serif" font-weight="700" letter-spacing="3"')+seal(w*.3,-h*.2,.3,-6);
      case 'news':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2"`)+text(-w/2+8,-h/2+17,'THE POST',10,stroke,'font-family="Georgia,serif" font-weight="700"')+line(-w/2+8,-h/2+23,w/2-8,-h/2+23,stroke,1)+text(-w/2+8,2,'LETTER',20,stroke,'font-family="Impact,Arial Black" font-weight="900"')+line(-w/2+8,10,w/2-8,10,stroke,1)+line(0,-h/2+28,0,h/2-7,stroke,1)+seal(w*.27,-h*.1,.3,-7);
      case 'barcode':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2"`)+rect(-w/2+7,-h/2+7,45,h-14,'url(#barcode)')+text(w/2-8,-h/2+19,'CARGO',10,stroke,'text-anchor="end" font-family="monospace" font-weight="700"')+text(w/2-8,5,'LETTER',15,stroke,'text-anchor="end" font-family="monospace" font-weight="700"')+text(w/2-8,23,'P-022',11,stroke,'text-anchor="end" font-family="monospace"')+seal(15,-12,.3,-4);
      case 'blueprint':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2"`)+rect(-w/2+6,-h/2+6,w-12,h-12,'none',`stroke="${stroke}" stroke-width="1"`)+text(-w/2+12,-h/2+20,'DWG. LETTER-22',10,stroke,'font-family="monospace"')+text(0,7,'LETTER',19,stroke,'text-anchor="middle" font-family="monospace" font-weight="700" letter-spacing="2"')+text(w/2-10,h/2-9,'SCALE 1:1',8,stroke,'text-anchor="end" font-family="monospace"')+seal(w*.28,-h*.18,.3,-5);
      case 'ink':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="1.5"`)+path(`M${-w/2+10} ${-h/2+12}Q0 ${-h/2+3} ${w/2-10} ${-h/2+14}`,'none',`stroke="${stroke}" stroke-width="3" opacity=".55"`)+text(-w/2+14,5,'信',24,stroke,'font-family="SimSun,serif" font-weight="700"')+line(-w/2+14,17,w/2-18,17,stroke,1.5)+seal(w*.28,-h*.18,.3,-6);
      case 'ukiyo':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="3"`)+path(`M${-w/2+6} ${h/2-13}Q${-w/2+25} ${-h/2+3} ${-w/2+44} ${h/2-13}T${-w/2+82} ${h/2-13}T${-w/2+120} ${h/2-13}`,'none',`stroke="${stroke}" stroke-width="3" opacity=".6"`)+text(0,-2,'郵',26,stroke,'text-anchor="middle" font-family="SimSun,serif" font-weight="700"')+text(0,20,'TOKAI POST',9,stroke,'text-anchor="middle" font-family="monospace"')+seal(w*.3,-h*.16,.3,-5);
      case 'paper':return path(`M${-w/2} ${-h/2}H${w/2}V${h/2-8}L${w/2-10} ${h/2}H${-w/2+8}L${-w/2} ${h/2-7}Z`,fill,`stroke="${stroke}" stroke-width="2"`)+path(`M${-w/2} ${-h/2}L0 5L${w/2} ${-h/2}M${-w/2} ${h/2-7}L-12 8M${w/2} ${h/2-8}L12 8`,'none',`stroke="${stroke}" stroke-width="1.5"`)+seal(w*.28,-h*.18,.3,-7);
      case 'painting':{let z=rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="5"`);const pc=['#7fa36e','#d6b85f','#7d9fa6','#c38eaa'];for(let k=0;k<9;k++){const x=-w/2+12+(k%3)*(w-24)/3,y=-h/2+14+Math.floor(k/3)*(h-28)/3;z+=path(`M${x} ${y}q12 -8 25 0`,'none',`stroke="${pc[k%4]}" stroke-width="7" stroke-linecap="round" opacity=".75" transform="rotate(${k*19} ${x} ${y})"`);}return z+seal(w*.28,-h*.18,.3,-7);}
      case 'comic':return rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="5"`)+path(`M${-w/2} ${-h/2}L0 4L${w/2} ${-h/2}M${-w/2} ${h/2}L-12 8M${w/2} ${h/2}L12 8`,'none',`stroke="${stroke}" stroke-width="3"`)+star(w*.24,-h*.12,20,'#ffe12c',`stroke="${stroke}" stroke-width="3"`)+seal(-w*.27,-h*.16,.3,-8);
      case 'tag':return path(`M${-w/2} ${-h/2+8}L${-w/2+12} ${-h/2}H${w/2-8}L${w/2} ${-h/2+10}V${h/2-6}L${w/2-10} ${h/2}H${-w/2+7}L${-w/2} ${h/2-9}Z`,fill,`stroke="${stroke}" stroke-width="3"`)+text(0,7,'PELICAN',18,stroke,'text-anchor="middle" font-family="Impact,Arial Black" font-weight="900" transform="skewX(-8)"')+circle(w/2-5,-h/2+5,4,stroke)+seal(w*.27,-h*.15,.3,-9);
      case 'pixel':return `<g shape-rendering="crispEdges">${rect(-w/2,-h/2,w,h,fill)}${rect(-w/2+4,-h/2+4,w-8,h-8,'none',`stroke="${stroke}" stroke-width="4"`)}${path(`M${-w/2+4} ${-h/2+4}L0 4L${w/2-4} ${-h/2+4}`,'none',`stroke="${stroke}" stroke-width="4"`)}${text(0,20,'ITEM',14,stroke,'text-anchor="middle" font-family="monospace" font-weight="700"')}</g>`+seal(w*.28,-h*.18,.3,-4);
      case 'hologram':return path(`M${-w/2} ${-h/2}H5L${w/2} -12V${h/2}H${-w/2}Z`,'#111a2b',`stroke="${stroke}" stroke-width="2.5"`)+path('M5 -36V-12H56','none',`stroke="${stroke}" stroke-width="2"`)+text(-w/2+12,17,'MAIL.exe',12,stroke,'font-family="monospace" font-weight="700"')+rect(-w/2+8,-h/2+8,w-16,h-16,'url(#scanlinesLight)')+seal(w*.27,-h*.16,.3,-6);
      case 'glitch':return rect(-w/2+5,-h/2,w,h,'#ff3d8d','opacity=".55"')+rect(-w/2-4,-h/2+3,w,h,'#25f4ee','opacity=".5"')+rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2"`)+path(`M${-w/2} ${-h/2}L0 4L${w/2} ${-h/2}M${-w/2} ${h/2}L-12 8M${w/2} ${h/2}L12 8`,'none',`stroke="${stroke}" stroke-width="2"`)+rect(-w/2+8,-4,w-16,7,'#25f4ee','opacity=".7"')+rect(-w/2+14,12,w-28,4,'#ff3d8d','opacity=".7"')+seal(w*.28,-h*.18,.3,-8);
      default:return '';
    }
  }

  function envelope(x,y,s,opt={}) {
    const fill=opt.fill||'#f5eddb', stroke=opt.stroke||'#7c6d57', angle=opt.angle||0, w=opt.w||112, h=opt.h||72;
    let g=`<g transform="translate(${px(x)} ${px(y)}) rotate(${angle}) scale(${s})" ${opt.extra||''}>`;
    const fancy=fancyEnvelope(opt,fill,stroke,w,h);
    if(fancy) {
      g+=fancy;
    } else if(opt.style==='ticket') {
      g+=rect(-w/2,-h/2,w,h,opt.fill||'#e8c46b',`stroke="${stroke}" stroke-width="2" rx="4"`);
      g+=line(-w/2+8,0,w/2-8,0,stroke,1.5,'stroke-dasharray="4 5"');
      g+=text(-w/2+9,-5,'终点站',10,stroke,'font-family="monospace"')+text(-w/2+9,15,'下一种画法',13,stroke,'font-weight="700"');
      g+=rect(w/2-29,-h/2+5,22,h-10,'none',`stroke="${stroke}" stroke-width="1.5" stroke-dasharray="2 3"`);
    } else if(opt.style==='file') {
      g+=path(`M${-w/2} ${-h/2} H5 L${w/2} -12 V${h/2} H${-w/2} Z`,fill,`stroke="${stroke}" stroke-width="2"`);
      g+=path('M5 -36 V-12 H56', 'none', `stroke="${stroke}" stroke-width="2"`)+text(-w/2+13,18,opt.label||'LETTER.TXT',13,stroke,'font-family="monospace" font-weight="700"');
    } else if(opt.style==='clipping') {
      g+=rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2"`)+rect(-w/2+7,-h/2+7,w-14,h-14,'none',`stroke="${stroke}" stroke-width="1" stroke-dasharray="3 3"`)+text(0,8,'PRESS',22,stroke,'text-anchor="middle" font-family="Impact,Arial Black" letter-spacing="2"');
      if(opt.stamp!=null)g+=stampIcon(opt.stamp,w*.27,-h*.18,.34,-8,true);
    } else {
      g+=rect(-w/2,-h/2,w,h,fill,`stroke="${stroke}" stroke-width="2.5" rx="${opt.rx||2}"`);
      g+=path(`M${-w/2} ${-h/2} L0 5 L${w/2} ${-h/2} M${-w/2} ${h/2} L-15 9 M${w/2} ${h/2} L15 9`,'none',`stroke="${stroke}" stroke-width="2" opacity=".8"`);
      if(opt.stamp!=null) g+=stampIcon(opt.stamp,30,-18,.38,opt.stampAngle||-8,true);
      else g+=rect(22,-27,25,29,opt.stampFill||'#c75042','opacity=".85"')+circle(34,-13,7,'none','stroke="#f5e6c8" stroke-width="1.5"');
      g+=line(-39,17,-5,17,stroke,2)+line(-39,25,-17,25,stroke,2);
    }
    g+='</g>'; return g;
  }

  function stampIcon(i,x,y,s=1,rot=0,full=false) {
    const c=WORLDS[i].color;
    let g=`<g transform="translate(${px(x)} ${px(y)}) rotate(${rot}) scale(${s})">`;
    switch(i){
      case 0:g+=rect(-42,-25,84,50,'none',`stroke="#d82d27" stroke-width="7" stroke-dasharray="5 3"`)+text(0,10,'急件',28,'#d82d27','text-anchor="middle" font-family="Arial Black,Microsoft YaHei" font-weight="900"');break;
      case 1:g+=star(0,0,34,'none',`stroke="#d7ad55" stroke-width="6"`)+circle(0,0,9,'#111a2c','stroke="#d7ad55" stroke-width="3"');break;
      case 2:g+=circle(0,0,28,'#a83d32','stroke="#d7aa43" stroke-width="5"')+path('M-13 8L0 -17L14 8L0 2Z','#e4bb58')+text(0,23,'EXPRESS',8,'#f1d58a','text-anchor="middle" font-family="serif" letter-spacing="1"');break;
      case 3:g+=rect(-37,-25,74,50,'none',`stroke="#63baf1" stroke-width="5" rx="11"`)+text(0,8,'访客',24,'#63baf1','text-anchor="middle" font-weight="700"');break;
      case 4:g+=path('M0 29C-48 2 -34 -30 -11 -22C-4 -20 0 -13 0 -9C0 -13 5 -20 12 -22C35 -30 48 2 0 29Z','#f4a6c1','stroke="#fff0f6" stroke-width="3"')+text(0,7,'LOVE',10,'#b84670','text-anchor="middle" font-weight="700"');break;
      case 5:g+=path('M-34 -8Q-28 -35 0 -34Q29 -35 35 -8L18 20H-18Z','#f3a8c4','stroke="#fff1dc" stroke-width="4"')+path('M-32 -5L-50 -17L-43 3M32 -5L50 -17L43 3','#f3a8c4','stroke="#fff1dc" stroke-width="3"')+circle(-10,-8,3,'#9d5b78')+circle(10,-8,3,'#9d5b78');break;
      case 6:g+=star(0,0,35,'#ffdc55','stroke="#ff4fbd" stroke-width="3"')+text(0,6,'P',19,'#b51f78','text-anchor="middle" font-family="Arial Black" font-weight="900"');break;
      case 7:g+=rect(-43,-28,86,56,'#efe8d8','stroke="#181818" stroke-width="5"')+rect(-36,-21,72,42,'none','stroke="#181818" stroke-width="2"')+text(0,8,'好家伙！',19,'#181818','text-anchor="middle" font-family="SimSun,serif" font-weight="700"');break;
      case 8:g+=circle(0,0,31,'#f4efe5','stroke="#467f9e" stroke-width="3"')+circle(0,0,25,'none','stroke="#467f9e" stroke-width="1"')+text(0,-4,'海街',13,'#335e76','text-anchor="middle" font-weight="700"')+text(0,13,'12.01',10,'#335e76','text-anchor="middle" font-family="monospace"');break;
      case 9:g+=circle(0,0,34,'none','stroke="#65513a" stroke-width="3"')+circle(0,0,25,'none','stroke="#65513a" stroke-width="1" stroke-dasharray="2 3"')+path('M0 -26L7 -7L27 0L7 7L0 26L-7 7L-27 0L-7 -7Z','none','stroke="#65513a" stroke-width="2"')+circle(0,0,6,'none','stroke="#65513a" stroke-width="2"');break;
      case 10:g+=rect(-44,-22,88,44,'#f1ead7','stroke="#202321" stroke-width="2"')+rect(-35,-12,44,24,'url(#barcode)')+text(10,5,'已检',16,'#202321','font-weight="700"');break;
      case 11:g+=rect(-42,-24,84,48,'none','stroke="#bfe9ff" stroke-width="3"')+text(0,-3,'APPROVED',12,'#d9f3ff','text-anchor="middle" font-family="monospace" letter-spacing="1"')+text(0,15,'审 核',17,'#d9f3ff','text-anchor="middle" font-weight="700"');break;
      case 12:g+=rect(-27,-27,54,54,'#b83d31','stroke="#8c2a23" stroke-width="2"')+text(0,9,'达',29,'#f2ddbd','text-anchor="middle" font-family="SimSun,serif" font-weight="700"');break;
      case 13:g+=rect(-36,-25,72,50,'#efe2c4','stroke="#294a69" stroke-width="4"')+text(0,-2,'驛',23,'#294a69','text-anchor="middle" font-family="SimSun,serif" font-weight="700"')+text(0,16,'CHECK',8,'#294a69','text-anchor="middle" font-family="monospace"');break;
      case 14:g+=path('M0 -35L10 -13L34 -24L22 -3L39 10L14 12L15 36L0 19L-16 36L-14 12L-39 10L-22 -3L-34 -24L-10 -13Z','#f0e5d0','stroke="#c8676b" stroke-width="3"')+circle(0,0,7,'#d87376');break;
      case 15:g+=path('M-43 10Q-20 -25 5 2T42 -8','none','stroke="#486b47" stroke-width="6" stroke-linecap="round"')+path('M-30 16Q-8 -8 17 10','none','stroke="#d6a54b" stroke-width="4" stroke-linecap="round"')+text(0,30,'M.',12,'#486b47','text-anchor="middle" font-family="cursive" font-style="italic"');break;
      case 16:g+=star(0,0,41,'#ffe12c','stroke="#191919" stroke-width="4"')+text(0,8,'POW!',20,'#e73535','text-anchor="middle" font-family="Impact,Arial Black" font-weight="900" transform="rotate(-8)"');break;
      case 17:g+=path('M-42 9L-26 -24L-4 -8L20 -30L40 4L14 21L-8 7L-25 26Z','#62e6b1','stroke="#18201e" stroke-width="3"')+path('M-27 15Q2 -12 30 9','none','stroke="#ff5bbd" stroke-width="4"');break;
      case 18:g+=rect(-45,-20,90,40,'#18231c','stroke="#75e06d" stroke-width="3"')+text(0,7,'STAGE CLEAR',15,'#75e06d','text-anchor="middle" font-family="monospace" font-weight="700"');break;
      case 19:{const cells=[[-30,-30],[-10,-30],[10,-30],[30,-30],[-30,-10],[-10,-10],[10,-10],[30,-10],[-30,10],[-10,10],[10,10],[30,10],[-30,30],[-10,30],[10,30],[30,30]];g+=cells.map((p,k)=>rect(p[0]-9,p[1]-9,18,18,(k%3===0||k===6||k===9)?'#25f4ee':'#101622')).join('')+rect(-8,-8,16,16,'#ff3faf');break;}
      case 20:g+=rect(-48,-27,96,54,'#d8c8e8','stroke="#5b3f76" stroke-width="3"')+rect(-43,-22,86,13,'#5b3f76"')+circle(-34,-15,3,'#f5a5df')+circle(-23,-15,3,'#f5a5df')+text(0,8,'邮件已发送',16,'#4a3261','text-anchor="middle" font-weight="700"');break;
      case 21:g+=path('M-29 -29H29V29H-29Z','none','stroke="#ff3d8d" stroke-width="5"')+path('M-17 -15L17 15M17 -15L-17 15','none','stroke="#25f4ee" stroke-width="6"')+text(0,47,'ERR_404',11,'#ff3d8d','text-anchor="middle" font-family="monospace"');break;
    }
    return g+'</g>';
  }

  function titleCard(i,x,y,opt={}) {
    const w=WORLDS[i], col=opt.color||w.color, a=opt.opacity==null?1:opt.opacity, rot=opt.rotate||0;
    const cnSize=opt.cnSize||58, enSize=opt.enSize||18;
    let s=`<g transform="translate(${px(x)} ${px(y)}) rotate(${rot})" opacity="${a}" font-family="Microsoft YaHei,Noto Sans SC,sans-serif">`;
    if(opt.mode==='poster') {
      s+=rect(-285,-92,570,174,'#f1eadc',`stroke="#171717" stroke-width="6" transform="rotate(-2)"`)+text(-255,-20,w.cn,76,'#161616','font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" letter-spacing="4"')+text(-250,35,w.en.toUpperCase(),23,'#d62e27','font-family="Arial Black" font-weight="900" letter-spacing="2"')+text(250,56,`0${i+1}`,31,'#d62e27','text-anchor="end" font-family="Impact"');
    } else if(opt.mode==='ticket') {
      s+=rect(-245,-67,490,134,'#f2e4bd',`stroke="${col}" stroke-width="3" rx="5"`)+line(-150,-60,-150,60,col,2,'stroke-dasharray="5 5"')+text(-220,-13,'STATION',13,col,'font-family="monospace" letter-spacing="3"')+text(-220,27,w.cn,38,'#182238','font-weight="700"')+text(-127,52,w.en.toUpperCase(),12,col,'font-family="monospace"');
    } else if(opt.mode==='fantasy') {
      s+=path('M-300 -75H300L275 72H-275Z','#173d57','stroke="url(#gold)" stroke-width="7"')+path('M-285 -59H285L263 56H-263Z','none','stroke="#d8b864" stroke-width="2"')+text(0,5,w.cn,62,'#fff0b3','text-anchor="middle" font-family="SimSun,serif" font-weight="700" letter-spacing="8"')+text(0,39,w.en.toUpperCase(),16,'#d8b864','text-anchor="middle" font-family="Georgia,serif" letter-spacing="4"')+star(-253,0,13,'#d8b864')+star(253,0,13,'#d8b864');
    } else if(opt.mode==='window') {
      s+=rect(-280,-80,560,160,'#f6fbff',`stroke="#c6ddeb" stroke-width="2" rx="18"`)+path('M-280 -80H280Q298 -80 298 -62V-36H-298V-62Q-298 -80 -280 -80Z','#d9eefb')+circle(-272,-57,6,'#ee8d83')+circle(-253,-57,6,'#e7c56b')+circle(-234,-57,6,'#83c995')+text(0,13,w.cn,48,'#2d6f98','text-anchor="middle" font-weight="700"')+text(0,47,w.en.toUpperCase(),16,'#74a6c1','text-anchor="middle" font-family="monospace" letter-spacing="2"');
    } else if(opt.mode==='gal') {
      s+=rect(-250,-53,500,106,'#f9e9f1',`stroke="#fff" stroke-width="3" rx="12" opacity=".92"`)+rect(-250,-53,7,106,'#d8749e')+text(0,7,w.cn,43,'#7e3e61','text-anchor="middle" font-family="SimSun,serif" font-weight="700"')+text(0,35,w.en.toUpperCase(),14,'#b47798','text-anchor="middle" font-family="monospace" letter-spacing="3"');
    } else if(opt.mode==='map') {
      s+=path('M-250 -60Q-150 -88 -60 -62T80 -65T250 -55L238 55Q120 80 20 55T-240 60Z','#fff4dc','stroke="#c47c8e" stroke-width="4"')+text(-213,-8,w.cn,46,'#a35470','font-weight="800"')+text(-211,29,w.en.toUpperCase(),16,'#b98a99','font-family="monospace"')+circle(208,-1,25,'none','stroke="#e7a0b6" stroke-width="3"')+path('M208 -20V8M193 -6H223','none','stroke="#e7a0b6" stroke-width="3"');
    } else if(opt.mode==='hud') {
      s+=path('M-280 -70H205L280 0L205 70H-280L-245 0Z','#201331','stroke="#fa55bb" stroke-width="4"')+path('M-262 -53H197L249 0L197 53H-262Z','none','stroke="#6de8ff" stroke-width="2"')+text(-232,-4,w.cn,49,'#fff','font-weight="900" font-style="italic"')+text(-229,32,w.en.toUpperCase(),17,'#6de8ff','font-family="monospace" letter-spacing="2"')+text(236,9,`0${i+1}`,34,'#fa55bb','text-anchor="middle" font-family="Impact"');
    } else if(opt.mode==='film') {
      s+=rect(-255,-70,510,140,'#e7e1d4','stroke="#151515" stroke-width="6"')+rect(-243,-58,486,116,'none','stroke="#151515" stroke-width="2"')+text(0,-2,w.cn,46,'#151515','text-anchor="middle" font-family="SimSun,serif" font-weight="700"')+text(0,34,w.en.toUpperCase(),15,'#151515','text-anchor="middle" font-family="Georgia,serif" letter-spacing="3"');
    } else if(opt.mode==='cinema') {
      s+=rect(-330,-66,660,132,'#0e1820','opacity=".72"')+text(0,4,w.cn,48,'#f5fbff','text-anchor="middle" font-weight="300" letter-spacing="12"')+text(0,40,w.en.toUpperCase(),16,'#bce7ff','text-anchor="middle" font-family="monospace" letter-spacing="5"');
    } else if(opt.mode==='news') {
      s+=rect(-290,-78,580,156,'#d8c8a6','stroke="#453a2b" stroke-width="3"')+line(-276,-43,276,-43,'#453a2b',2)+text(-273,-9,'THE OCCULT CHRONICLE',13,'#453a2b','font-family="Georgia,serif" letter-spacing="2"')+text(0,36,w.cn,49,'#30291f','text-anchor="middle" font-family="SimSun,serif" font-weight="700"')+text(0,62,w.en.toUpperCase(),12,'#6d5a42','text-anchor="middle" font-family="monospace"');
    } else if(opt.mode==='industrial') {
      s+=path('M-280 -62H200L280 0L200 62H-280L-245 0Z','#1d2220','stroke="#e6bd32" stroke-width="4"')+rect(-255,-42,10,84,'#e6bd32')+text(-223,-4,w.cn,46,'#f0eee6','font-weight="800"')+text(-220,31,w.en.toUpperCase(),15,'#e6bd32','font-family="monospace" letter-spacing="2"');
    } else if(opt.mode==='blueprint') {
      s+=rect(-280,-69,560,138,'#0d4f89','stroke="#d8f2ff" stroke-width="3"')+line(-280,-35,280,-35,'#d8f2ff',1.5)+text(0,12,w.cn,48,'#e7f7ff','text-anchor="middle" font-family="monospace" font-weight="700" letter-spacing="5"')+text(0,45,w.en.toUpperCase(),15,'#b8e6ff','text-anchor="middle" font-family="monospace" letter-spacing="2"');
    } else if(opt.mode==='scroll') {
      s+=rect(-82,-150,164,300,'#efe7d2','stroke="#756a51" stroke-width="2"')+rect(-82,-150,164,17,'#383b35')+rect(-82,133,164,17,'#383b35')+text(0,-40,w.cn,40,'#252a26','text-anchor="middle" font-family="SimSun,serif" font-weight="700"')+text(0,0,'画',54,'#252a26','text-anchor="middle" font-family="SimSun,serif"')+text(0,43,'法',54,'#252a26','text-anchor="middle" font-family="SimSun,serif"')+text(0,91,w.en.toUpperCase(),10,'#5b6158','text-anchor="middle" font-family="monospace" transform="rotate(90 0 91)"');
    } else if(opt.mode==='woodblock') {
      s+=rect(-310,-63,620,126,'#e9d9b8','stroke="#2b3d50" stroke-width="4"')+text(-279,7,w.cn,56,'#263b52','font-family="SimSun,serif" font-weight="700" letter-spacing="8"')+text(-275,38,w.en.toUpperCase(),15,'#a44436','font-family="monospace" letter-spacing="2"')+rect(239,-41,42,82,'#a44436')+text(260,11,'广',24,'#f0dfbd','text-anchor="middle" font-family="SimSun,serif"')+text(260,36,'重',18,'#f0dfbd','text-anchor="middle" font-family="SimSun,serif"');
    } else if(opt.mode==='paper') {
      s+=path('M-270 -62L-237 -77L250 -63L278 -42L254 64L-247 70Z','#f4e7d4','stroke="#c9b8a3" stroke-width="2"')+text(-227,-5,w.cn,48,'#b45f68','font-weight="800"')+text(-224,36,w.en.toUpperCase(),16,'#a58978','font-family="monospace"')+path('M205 -45l25 20-18 34-33-27Z','none','stroke="#d59a9c" stroke-width="3"');
    } else if(opt.mode==='frame') {
      s+=rect(-275,-73,550,146,'#d9bd83','stroke="#6e4f2c" stroke-width="9"')+rect(-259,-57,518,114,'#506f62','stroke="#f0d99c" stroke-width="3"')+text(0,5,w.cn,46,'#fff0c5','text-anchor="middle" font-family="Georgia,SimSun,serif" font-style="italic"')+text(0,37,w.en.toUpperCase(),14,'#ead9ad','text-anchor="middle" font-family="monospace" letter-spacing="3"');
    } else if(opt.mode==='comic') {
      s+=path('M-290 -68L-252 -85L272 -70L291 65L-270 82Z','#ffe12c','stroke="#151515" stroke-width="7"')+text(-250,8,w.cn,61,'#e8352e','font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" transform="rotate(-2)"')+text(-245,43,w.en.toUpperCase(),19,'#151515','font-family="Arial Black" font-weight="900" letter-spacing="1"');
    } else if(opt.mode==='graffiti') {
      s+=text(0,10,w.cn,70,'#1b1c1b','font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" stroke="#62e6b1" stroke-width="4" paint-order="stroke" transform="skewX(-8)"')+text(4,16,w.cn,70,'none','font-family="Impact,Arial Black,Microsoft YaHei" font-weight="900" stroke="#ff5bbd" stroke-width="1.5" paint-order="stroke" transform="translate(5 -3) skewX(-8)"')+text(4,51,w.en.toUpperCase(),18,'#f4eee5','font-family="monospace" letter-spacing="4"');
    } else if(opt.mode==='pixel') {
      s+=rect(-260,-62,520,124,'#111b27','stroke="#79e06e" stroke-width="5"')+text(-232,-3,w.cn,45,'#79e06e','font-family="monospace" font-weight="700"')+text(-230,36,w.en.toUpperCase(),15,'#b8f5a9','font-family="monospace"')+text(232,6,'1UP',28,'#ffdc55','text-anchor="end" font-family="monospace" font-weight="700"');
    } else if(opt.mode==='cyber') {
      s+=path('M-290 -63H180L290 0L180 63H-290Z','#0b1320','stroke="#25f4ee" stroke-width="3"')+text(-255,-2,w.cn,47,'#f5f4ff','font-weight="700" letter-spacing="4"')+text(-252,34,w.en.toUpperCase(),15,'#ff3faf','font-family="monospace" letter-spacing="3"')+rect(220,-25,40,50,'none','stroke="#ff3faf" stroke-width="2"');
    } else if(opt.mode==='vapor') {
      s+=rect(-270,-74,540,148,'#d8c8e8','stroke="#fff0ff" stroke-width="3"')+rect(-270,-74,540,25,'#5b3f76')+circle(-250,-61,4,'#f5a5df')+circle(-235,-61,4,'#f5a5df')+text(0,8,w.cn,48,'#4a3261','text-anchor="middle" font-family="Georgia,SimSun,serif" font-weight="700"')+text(0,43,w.en.toUpperCase(),15,'#7d568f','text-anchor="middle" font-family="monospace" letter-spacing="3"');
    } else if(opt.mode==='error') {
      s+=rect(-280,-66,560,132,'#10101a','stroke="#ff3d8d" stroke-width="4"')+text(-252,-15,'SYSTEM / PLAYBACK ERROR',13,'#25f4ee','font-family="monospace" letter-spacing="2"')+text(0,20,w.cn,47,'#fff','font-family="monospace" font-weight="700"')+text(0,48,w.en.toUpperCase(),14,'#ff3d8d','font-family="monospace" letter-spacing="2"');
    } else {
      s+=rect(-280,-72,560,144,'#171513','opacity=".88"')+text(0,7,w.cn,52,col,'text-anchor="middle" font-weight="800"')+text(0,43,w.en.toUpperCase(),17,col,'text-anchor="middle" font-family="monospace" letter-spacing="3"');
    }
    const maxW=opt.mode==='scroll'?135:opt.mode==='film'?470:opt.mode==='map'?370:opt.mode==='woodblock'?480:520;
    const units=[...w.cn].reduce((n,c)=>n+(c.charCodeAt(0)>255?1:.62),0);
    s=s.replace(/<text([^>]*)>([^<]*)<\/text>/g,(m,a,c)=>{
      if(c!==w.cn)return m;
      const fs=a.match(/font-size="([\d.]+)"/);if(!fs)return m;
      const size=Number(fs[1]);if(units*size<=maxW)return m;
      const ns=Math.max(16,maxW/units*.94);a=a.replace(/font-size="[\d.]+"/,`font-size="${px(ns)}"`);
      return `<text${a}>${c}</text>`;
    });
    s+='</g>'; return s;
  }

  function easterStar(globalT, idx) {
    if(globalT<1.2||globalT>145) return '';
    const local=globalT-INTRO-idx*WORLD_LEN;
    let x,y;
    if(local<0){x=lerp(230,380,globalT/5);y=210+Math.sin(globalT*2)*22;}
    else if(local>6){x=lerp(1550,1740,clamp((globalT-142)/3));y=180+Math.sin(globalT*2)*20;}
    else {x=1500+Math.sin(local*.8+idx)*180;y=150+hash(idx)*90+Math.sin(local*1.5)*24;}
    const p=.55+.45*Math.sin(globalT*4), col=idx===0?'#e6352b':idx===7?'#f4f0e6':'#ffe7a0';
    return `<g opacity="${p}">${idx===0?circle(x,y,22,'#e6352b','opacity=".16"'):idx===7?circle(x,y,22,'#fff','opacity=".12"'):circle(x,y,22,'url(#lampGlow)')}${star(x,y,10,col,'filter="url(#glow)"')}<path d="M${x-42} ${y+12}Q${x-25} ${y+30} ${x-13} ${y+13}" fill="none" stroke="${col}" stroke-width="1.5" stroke-dasharray="2 7" opacity=".5"/></g>`;
  }

  function transition(globalT) {
    const local=globalT-INTRO;
    if(local<0) return '';
    const idx=Math.floor(local/WORLD_LEN);
    if(idx>=22) return '';
    const p=(local%WORLD_LEN)/WORLD_LEN;
    if(p>.945){
      const q=(p-.945)/.055;
      const x=lerp(-700,W+700,ease(q));
      const a=rect(-430,-150,860,1380,'#efe7d8','stroke="#181614" stroke-width="5"');
      const b=rect(-410,-130,820,1340,'none','stroke="#b74436" stroke-width="3"');
      const c=text(0,540,'POST',120,'#b74436','text-anchor="middle" font-family="Impact,Arial Black" font-weight="900" letter-spacing="18" transform="rotate(-90)"');
      const d=circle(0,540,88,'none','stroke="#b74436" stroke-width="6" stroke-dasharray="8 6"');
      return `<g transform="translate(${px(x)} 0) rotate(9 960 540)">${a}${b}${c}${d}${star(0,540,45,'#b74436')}</g>`;
    }
    return '';
  }

  function globalFinish(content, globalT, opts={}) {
    let s=`<g clip-path="url(#filmClip)">${content}</g>`;
    if(opts.grain!==false) s+=`<rect width="1920" height="1080" filter="url(#grain)" opacity="${opts.grainOpacity??.24}" pointer-events="none"/>`;
    s+=easterStar(globalT,opts.idx??0);
    if(!opts.noTransition) s+=transition(globalT);
    return s;
  }

  window.FilmCore={W,H,FPS,DURATION,INTRO,WORLD_LEN,OUTRO,TAU,clamp,lerp,ease,easeOut,fract,hash,esc,f,px,pt,pts,rgba,wheelR,wheelC,rideSpeed,WORLDS,DEFS,svgOpen,text,line,circle,rect,ellipse,path,star,cloud,riderDistance,arrivalX,wheel,bikeFrame,pelicanBody,pelicanBike,envelope,stampIcon,titleCard,easterStar,transition,globalFinish};
})();
