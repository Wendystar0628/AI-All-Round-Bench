/* ヒバナ -Reloaded- / deterministic motion-graphics engine
   All geometry, light, particles and typography are generated here.
   Only the supplied transparent PNG illustrations are drawn as image assets. */
(function(){
  const W=1920,H=1080,DURATION=95.06;
  const C={ink:'#07090c',black:'#000000',charcoal:'#151a20',steel:'#3b4650',gray:'#78858f',paper:'#e8eef1',white:'#ffffff',red:'#f20d2f',darkRed:'#5a0716',cyan:'#63e7ff',blue:'#173b59',pink:'#ff7fae'};
  const FONT='"Yu Gothic","Hiragino Kaku Gothic ProN","Noto Sans JP","Meiryo",sans-serif';
  const MONO='"SFMono-Regular",Consolas,"Liberation Mono",monospace';
  const bbox={
    D01:[96,54,1325,1768],D03:[334,251,1650,1420],D06:[375,0,1747,1616],D09:[12,55,1372,1768],D10:[12,55,1372,1768],
    G01:[98,142,1213,1821],G02:[0,53,1403,1688],G07:[0,74,1536,1768],M01:[96,54,1325,1768],M05:[26,62,1721,1572],
    M07:[28,0,1747,1616],M08:[18,101,1184,1793],M10:[51,51,1316,1840],M11:[0,70,1536,1768],M18:[0,305,1768,1536],
    M21:[92,55,1443,1768],M22:[12,55,1372,1768],M23:[33,27,1506,1688],N02:[89,103,1831,1670],Q01:[31,30,1719,1536],
    Q02:[31,30,1719,1536],R01:[0,70,1768,1541],R02:[0,70,1768,1562],R03:[0,0,1768,1616],R04:[0,0,1768,1616],
    S01:[8,21,1733,1616],S02:[8,0,1766,1616],S03:[29,0,1764,1616],S04:[8,0,1766,1616],S05:[8,0,1758,1616],
    S06:[8,0,1756,1616],S07:[8,0,1768,1616],T03:[35,4,1688,1232],V01:[30,204,1401,1768],V02:[30,204,1401,1768],
    X01:[18,101,1184,1793],P02:[222,222,1319,1330],P03:[350,396,1211,1175],P04:[350,396,1211,1175],
    P05:[338,385,1221,1185],P06:[168,164,1397,1362],P10:[350,396,1211,1175],P11:[350,396,1211,1175]
  };
  const lyrics=[
    [16.44,'コンコン　優しくノックして'],[18.74,'乗り込め　ココロの奪還戦'],[21.18,'妄想ばかりが　フラッシュして'],
    [23.85,'加速するパルス　答えはどこだろう'],[26.16,'さあさあ弱音はミュートして'],[28.30,'くだらないことで躊躇して'],
    [30.79,'冗談ばかりね？あっはっは'],[33.50,'壊せない壁が　キスを迫るでしょう'],[36.28,'嗚呼、厭'],
    [37.10,'「そんなわけないや」'],[38.63,'嗚呼、厭'],[39.44,'「わかってくれるでしょ」'],[41.07,'その頭を撃ち抜いて'],
    [45.50,'終わんない愛を抱いていたくないの'],[48.16,'もっとちゃんと不安にしてよ'],[50.18,'いないいないばぁで演じて欲しいの'],
    [52.91,'もっとちゃんと応えてよ'],[54.83,'nanana'],[57.45,'“未完成”だって何度でも言うんだ'],[59.81,'nanana'],
    [62.18,'NOを空振った愛の中で'],[64.73,'不甲斐ない　愛を愛したくないの'],[67.35,'もっとちゃんと痛くしてよ'],
    [69.46,'笑えないくらいが　きっと楽しいの'],[72.14,'もっとちゃんと溶かしてよ'],[74.03,'nanana'],
    [76.62,'“未完成”だって何度でも言うんだ'],[78.90,'nanana'],[81.45,'NOを空振った愛の中で'],[83.65,'nanana'],
    [86.27,'“未完成”だって何度でも言うんだ'],[88.49,'nanana'],[91.06,'NOを空振った愛の中で']
  ];
  const scenes=[];
  let noiseTile=null;
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const lerp=(a,b,t)=>a+(b-a)*t;
  const ease=t=>{t=clamp(t);return t*t*(3-2*t)};
  const out=t=>1-Math.pow(1-clamp(t),3);
  const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453123;return x-Math.floor(x)};
  const TAU=Math.PI*2;

  function makeNoise(){
    const c=document.createElement('canvas');c.width=c.height=256;
    const x=c.getContext('2d'),im=x.createImageData(256,256);
    let s=9137;
    for(let i=0;i<im.data.length;i+=4){s=(s*1664525+1013904223)>>>0;const v=s>>>24;im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255}
    x.putImageData(im,0,0);noiseTile=c;
  }

  class G{
    constructor(ctx){this.ctx=ctx;this.t=0}
    save(){this.ctx.save();return this}
    restore(){this.ctx.restore();return this}
    reset(){const c=this.ctx;c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.filter='none';c.shadowBlur=0;c.shadowColor='transparent';c.clearRect(0,0,W,H);return this}
    fill(color){this.ctx.fillStyle=color;this.ctx.fillRect(0,0,W,H);return this}
    rect(x,y,w,h,fill,stroke,lw=1){const c=this.ctx;if(fill){c.fillStyle=fill;c.fillRect(x,y,w,h)}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.strokeRect(x,y,w,h)}return this}
    gradientRect(x,y,w,h,stops,vertical=true){const c=this.ctx;const gr=c.createLinearGradient(x,y,vertical?x:x+w,vertical?y+h:y);for(const s of stops)gr.addColorStop(s[0],s[1]);c.fillStyle=gr;c.fillRect(x,y,w,h);return this}
    radial(cx,cy,r,stops){const c=this.ctx;const gr=c.createRadialGradient(cx,cy,0,cx,cy,r);for(const s of stops)gr.addColorStop(s[0],s[1]);c.fillStyle=gr;c.fillRect(cx-r,cy-r,r*2,r*2);return this}
    line(points,color=C.paper,width=1,alpha=1,dash=[]){const c=this.ctx;c.save();c.globalAlpha*=alpha;c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.beginPath();points.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.stroke();c.restore();return this}
    poly(points,fill,stroke,lw=1,alpha=1){const c=this.ctx;c.save();c.globalAlpha*=alpha;c.beginPath();points.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}c.restore();return this}
    circle(x,y,r,fill,stroke,lw=1,alpha=1){const c=this.ctx;c.save();c.globalAlpha*=alpha;c.beginPath();c.arc(x,y,r,0,TAU);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}c.restore();return this}
    ring(x,y,r,color,width=1,alpha=1){return this.circle(x,y,r,null,color,width,alpha)}
    ellipse(x,y,rx,ry,fill,stroke,lw=1,alpha=1){const c=this.ctx;c.save();c.globalAlpha*=alpha;c.beginPath();c.ellipse(x,y,rx,ry,0,0,TAU);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}c.restore();return this}
    measure(text,size,weight=300,spacing=0,family=FONT){const c=this.ctx;c.save();c.font=`${weight} ${size}px ${family}`;const a=[...String(text)];let w=a.reduce((s,ch)=>s+c.measureText(ch).width,0)+Math.max(0,a.length-1)*spacing;c.restore();return w}
    text(text,x,y,size=40,color=C.paper,o={}){
      const c=this.ctx;const weight=o.weight??300,spacing=o.spacing??0,family=o.family??FONT,align=o.align??'left',baseline=o.baseline??'alphabetic',alpha=o.alpha??1;
      c.save();c.globalAlpha*=alpha;c.font=`${o.italic?'italic ':''}${weight} ${size}px ${family}`;c.textBaseline=baseline;c.fillStyle=color;c.shadowColor=o.shadow??'transparent';c.shadowBlur=o.shadowBlur??0;
      const lines=String(text).split('\n');const lh=o.lineHeight??size*1.25;
      lines.forEach((line,li)=>{
        const chars=[...line];const widths=chars.map(ch=>c.measureText(ch).width);const total=widths.reduce((a,b)=>a+b,0)+Math.max(0,chars.length-1)*spacing;
        let sx=x;if(align==='center')sx-=total/2;else if(align==='right')sx-=total;
        const yy=y+li*lh;
        chars.forEach((ch,i)=>{if(o.stroke){c.strokeStyle=o.stroke;c.lineWidth=o.strokeWidth??1;c.strokeText(ch,sx,yy)}else c.fillText(ch,sx,yy);sx+=widths[i]+spacing});
      });
      c.restore();return this;
    }
    verticalText(text,x,y,size=36,color=C.paper,o={}){const c=this.ctx;const step=o.step??size*1.25;c.save();c.globalAlpha*=o.alpha??1;c.font=`${o.weight??300} ${size}px ${o.family??FONT}`;c.textAlign=o.align??'left';c.textBaseline='top';c.fillStyle=color;[...text].forEach((ch,i)=>c.fillText(ch,x,y+i*step));c.restore();return this}
    boxText(text,x,y,o={}){
      const c=this.ctx,chars=[...String(text)],size=o.size??30,cell=o.cell??size*1.42,gap=o.gap??8,vertical=!!o.vertical;
      const progress=clamp(o.progress??1),shown=progress*chars.length,color=o.color??C.paper,border=o.border??'rgba(210,225,233,.58)',fill=o.fill??'rgba(5,8,11,.18)';
      const totalW=vertical?cell:(chars.length*cell+Math.max(0,chars.length-1)*gap),totalH=vertical?(chars.length*cell+Math.max(0,chars.length-1)*gap):cell;
      let ox=x;if(!vertical){if(o.align==='center')ox-=totalW/2;else if(o.align==='right')ox-=totalW}
      c.save();c.font=`${o.weight??300} ${size}px ${o.family??FONT}`;c.textAlign='center';c.textBaseline='middle';
      chars.forEach((ch,i)=>{
        const a=clamp(shown-i);if(a<=0)return;
        const bx=ox+(vertical?0:i*(cell+gap)),by=y+(vertical?i*(cell+gap):0);
        c.globalAlpha=a*(o.alpha??1);if(fill){c.fillStyle=fill;c.fillRect(bx,by,cell,cell)}
        c.strokeStyle=border;c.lineWidth=o.borderWidth??1;c.strokeRect(bx+.5,by+.5,cell-1,cell-1);
        c.fillStyle=color;c.fillText(ch,bx+cell/2,by+cell/2+size*.04,cell*.82);
      });
      c.restore();return {w:totalW,h:totalH}
    }
    micro(text,x,y,o={}){return this.text(text,x,y,o.size??12,o.color??'#81909a',{family:MONO,weight:400,spacing:o.spacing??2,align:o.align??'left',alpha:o.alpha??1,baseline:o.baseline??'alphabetic'})}
    crosshair(x,y,r=20,color=C.cyan,alpha=1){this.line([[x-r,y],[x+r,y]],color,1,alpha);this.line([[x,y-r],[x,y+r]],color,1,alpha);this.ring(x,y,r*.42,color,1,alpha);return this}
    cornerMarks(x,y,w,h,color=C.paper,alpha=1,l=22,lw=1){const p=[[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]];for(const a of p)this.line([[a[0]+a[2]*l,a[1]],[a[0],a[1]],[a[0],a[1]+a[3]*l]],color,lw,alpha);return this}
    blueprintGrid(x=0,y=0,w=W,h=H,o={}){
      const step=o.step??60,major=o.major??5,color=o.color??'rgba(99,231,255,.13)',majorColor=o.majorColor??'rgba(99,231,255,.24)';
      for(let i=0;i<=w/step;i++){const xx=x+i*step;this.line([[xx,y],[xx,y+h]],i%major===0?majorColor:color,i%major===0?1.1:.65,o.alpha??1)}
      for(let j=0;j<=h/step;j++){const yy=y+j*step;this.line([[x,yy],[x+w,yy]],j%major===0?majorColor:color,j%major===0?1.1:.65,o.alpha??1)}
      if(o.crosses!==false){for(let i=1;i<w/step;i+=2)for(let j=1;j<h/step;j+=2){const xx=x+i*step,yy=y+j*step;this.line([[xx-3,yy],[xx+3,yy]],color,.7,o.alpha??1);this.line([[xx,yy-3],[xx,yy+3]],color,.7,o.alpha??1)}}
      return this;
    }
    vignette(strength=.55,color='#000000'){const c=this.ctx;const gr=c.createRadialGradient(W/2,H/2,H*.2,W/2,H/2,H*.78);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(.62,`rgba(0,0,0,${strength*.18})`);gr.addColorStop(1,`rgba(0,0,0,${strength})`);c.save();c.fillStyle=gr;c.fillRect(0,0,W,H);c.restore();return this}
    grain(alpha=.045){if(!noiseTile)makeNoise();const c=this.ctx;c.save();c.globalAlpha=alpha;c.globalCompositeOperation='soft-light';const p=c.createPattern(noiseTile,'repeat');c.fillStyle=p;c.fillRect(0,0,W,H);c.restore();return this}
    scanlines(alpha=.12,spacing=5,color='#000000'){const c=this.ctx;c.save();c.globalAlpha=alpha;c.fillStyle=color;for(let y=0;y<H;y+=spacing)c.fillRect(0,y,W,1);c.restore();return this}
    letterbox(top=78,bottom=78,left=0,right=0,color='#000'){this.rect(0,0,W,top,color);this.rect(0,H-bottom,W,bottom,color);if(left)this.rect(0,0,left,H,color);if(right)this.rect(W-right,0,right,H,color);return this}
    asset(id,x,y,w,h,o={}){
      const im=MV.assets[id],c=this.ctx;if(!im||!im.complete||!im.naturalWidth)return this;
      const b=o.source??bbox[id]??[0,0,im.naturalWidth,im.naturalHeight];const sw=b[2]-b[0],sh=b[3]-b[1];
      let dw=w,dh=h,dx=x,dy=y;const mode=o.mode??'contain';
      const anchor=o.anchor??'center';let ax=.5,ay=.5;
      if(Array.isArray(anchor)){ax=anchor[0]??.5;ay=anchor[1]??.5}
      else if(anchor==='bottom'){ax=.5;ay=1}
      else if(anchor==='top'){ax=.5;ay=0}
      else if(anchor==='left'){ax=0;ay=.5}
      else if(anchor==='right'){ax=1;ay=.5}
      if(mode==='contain'){const s=Math.min(w/sw,h/sh);dw=sw*s;dh=sh*s;dx=x+(w-dw)*ax;dy=y+(h-dh)*ay}
      else if(mode==='cover'){const s=Math.max(w/sw,h/sh);dw=sw*s;dh=sh*s;dx=x+(w-dw)*ax;dy=y+(h-dh)*ay}
      const rot=o.rotation??0,cx=dx+dw/2,cy=dy+dh/2;
      c.save();c.globalAlpha*=o.alpha??1;c.filter=o.filter??'none';if(o.shadow){c.shadowColor=o.shadow;c.shadowBlur=o.shadowBlur??24}
      c.translate(cx,cy);if(o.flip)c.scale(-1,1);if(rot)c.rotate(rot);c.drawImage(im,b[0],b[1],sw,sh,-dw/2,-dh/2,dw,dh);c.restore();return this
    }
    silhouette(id,x,y,w,h,o={}){return this.asset(id,x,y,w,h,{...o,filter:o.filter??'brightness(0.06) saturate(0) contrast(1.2)'})}
    glowLine(points,color=C.white,width=3,blur=18,alpha=1){const c=this.ctx;c.save();c.globalAlpha*=alpha;c.shadowColor=color;c.shadowBlur=blur;c.strokeStyle=color;c.lineWidth=width;c.beginPath();points.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.stroke();c.restore();return this}
    lightBeam(x1,y1,x2,y2,width,color=C.white,alpha=.3){const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len;this.poly([[x1+nx*width,y1+ny*width],[x2+nx*width*.12,y2+ny*width*.12],[x2-nx*width*.12,y2-ny*width*.12],[x1-nx*width,y1-ny*width]],color,null,0,alpha);return this}
    ripple(x,y,r,color=C.cyan,width=2,alpha=1){this.ring(x,y,r,color,width,alpha);if(r>20)this.ring(x,y,r*.94,color,width*.42,alpha*.45);return this}
    cracks(cx,cy,r,count=18,progress=1,o={}){
      const color=o.color??C.paper,width=o.width??2,seed=o.seed??1,branches=o.branches??2;
      for(let i=0;i<count;i++){
        const a=(i/count)*TAU+(hash(seed+i)-.5)*.18;let px=cx+Math.cos(a)*r*.06,py=cy+Math.sin(a)*r*.06;const pts=[[px,py]];const steps=7;
        for(let j=1;j<=steps;j++){const rr=r*(.06+.94*j/steps)*clamp(progress*1.18);const aa=a+(hash(seed+i*17+j)-.5)*.09;px=cx+Math.cos(aa)*rr;py=cy+Math.sin(aa)*rr;pts.push([px,py]);if(branches&&j===4){const ba=aa+(hash(seed+i*31+j)>.5?1:-1)*(.35+hash(seed+i*7)*.35);this.line([[px,py],[px+Math.cos(ba)*r*.16,py+Math.sin(ba)*r*.16]],color,width*.65,o.alpha??.8)}}
        this.line(pts,color,width*(.65+hash(seed+i*3)*.7),o.alpha??.9);
      }
      return this
    }
    shards(cx,cy,r,count=28,progress=1,o={}){
      const p=clamp(progress),colors=o.colors??['#0a0d11','#111820','#1b2630'];
      for(let i=0;i<count;i++){
        const a=hash(i*5.17+(o.seed??1))*TAU,dist=r*(.12+.95*p)*(.35+hash(i*7.3+2)*.9),s=(12+hash(i*11.7+4)*54)*(o.scale??1);
        const x=cx+Math.cos(a)*dist,y=cy+Math.sin(a)*dist,rot=a+this.t*(o.spin??.18)*(hash(i+8)-.5);
        const pts=[[-s*.6,-s*.25],[s*.15,-s*.55],[s*.65,s*.08],[s*.2,s*.55],[-s*.45,s*.35]].map(q=>[x+q[0]*Math.cos(rot)-q[1]*Math.sin(rot),y+q[0]*Math.sin(rot)+q[1]*Math.cos(rot)]);
        this.poly(pts,colors[i%colors.length],o.stroke??'rgba(190,220,235,.48)',o.lineWidth??1.2,o.alpha??1);
        if(i%4===0)this.line([pts[0],pts[2]],o.highlight??'rgba(255,255,255,.6)',1,o.alpha??.7);
      }
      return this
    }
    sparks(cx,cy,count=40,radius=260,o={}){
      const p=clamp(o.progress??1),color=o.color??C.white;
      for(let i=0;i<count;i++){const a=hash(i*9.7+(o.seed??1))*TAU,d=radius*(.15+.85*p)*(.25+hash(i*3.1+5)*.95),len=4+hash(i*6.2+2)*22;const x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d;this.line([[x,y],[x+Math.cos(a)*len,y+Math.sin(a)*len]],i%5===0?(o.accent??C.red):color,o.width??1.5,(o.alpha??.9)*(.3+hash(i+2)*.7))}
      return this
    }
    heartPath(cx,cy,s){const c=this.ctx;c.beginPath();c.moveTo(cx,cy+s*.78);c.bezierCurveTo(cx-s*1.25,cy+s*.05,cx-s*.72,cy-s*.78,cx,cy-s*.28);c.bezierCurveTo(cx+s*.72,cy-s*.78,cx+s*1.25,cy+s*.05,cx,cy+s*.78);c.closePath();return this}
    iris(cx,cy,outer,inner,o={}){
      const c=this.ctx,rot=o.rotation??0,n=o.blades??9,step=TAU/n,R=outer,r=Math.max(0,inner);
      c.save();c.translate(cx,cy);c.rotate(rot);
      const metal=c.createLinearGradient(-R,-R,R,R);metal.addColorStop(0,'#59636b');metal.addColorStop(.22,'#1c2329');metal.addColorStop(.52,'#3c464e');metal.addColorStop(.78,'#11161a');metal.addColorStop(1,'#4b555d');
      for(let i=0;i<n;i++){
        const a=i*step,b=(i+1)*step;c.beginPath();c.moveTo(Math.cos(a+.04)*r,Math.sin(a+.04)*r);c.lineTo(Math.cos(a+step*.92)*r,Math.sin(a+step*.92)*r);c.lineTo(Math.cos(b+step*.62)*R,Math.sin(b+step*.62)*R);c.lineTo(Math.cos(a+step*.12)*R,Math.sin(a+step*.12)*R);c.closePath();c.fillStyle=metal;c.fill();c.strokeStyle=i%2?'rgba(210,225,235,.18)':'rgba(0,0,0,.6)';c.lineWidth=2;c.stroke();
        c.beginPath();c.moveTo(Math.cos(a+step*.16)*r*1.04,Math.sin(a+step*.16)*r*1.04);c.lineTo(Math.cos(a+step*.78)*R*.94,Math.sin(a+step*.78)*R*.94);c.strokeStyle='rgba(255,255,255,.12)';c.lineWidth=1;c.stroke();
      }
      c.beginPath();c.arc(0,0,R*.97,0,TAU);c.strokeStyle='#89949b';c.lineWidth=10;c.stroke();c.beginPath();c.arc(0,0,R*.885,0,TAU);c.strokeStyle='#0b0e11';c.lineWidth=18;c.stroke();
      for(let i=0;i<72;i++){const a=i/72*TAU;const r0=R*(i%6===0?.81:.845);this.line([[Math.cos(a)*r0,Math.sin(a)*r0],[Math.cos(a)*R*.875,Math.sin(a)*R*.875]],i%6===0?'#c8d1d6':'#65717a',i%6===0?2:1,.85)}
      for(let i=0;i<9;i++){const a=i/9*TAU+.2,x=Math.cos(a)*R*.93,y=Math.sin(a)*R*.93;c.save();c.translate(x,y);c.rotate(a);c.fillStyle='#11161a';c.fillRect(-8,-8,16,16);c.strokeStyle='#8c989f';c.lineWidth=1;c.strokeRect(-8,-8,16,16);c.restore()}
      if(r>2){c.beginPath();c.arc(0,0,r,0,TAU);c.strokeStyle=o.hot?C.red:'rgba(225,245,255,.8)';c.lineWidth=o.hot?5:2;c.shadowColor=o.hot?C.red:C.cyan;c.shadowBlur=o.hot?28:10;c.stroke()}
      c.restore();return this
    }
    corridor(o={}){
      const c=this.ctx,zoom=clamp(o.zoom??.25),bright=o.bright??.55,shift=o.shift??0,white=!!o.white,dark=!!o.dark;
      const vx=W/2+shift,vy=470,doorW=lerp(300,730,zoom),doorH=doorW*1.05,doorBottom=930,doorTop=doorBottom-doorH,dl=vx-doorW/2,dr=vx+doorW/2;
      const base=dark?'#05070a':white?'#11151a':'#11171d';
      this.gradientRect(0,0,W,H,[[0,dark?'#020305':'#0b1015'],[1,base]]);
      // architectural shell
      this.poly([[0,0],[W,0],[dr,doorTop],[dl,doorTop]],dark?'#06080b':'#1b232a');
      this.poly([[0,H],[W,H],[dr,doorBottom],[dl,doorBottom]],dark?'#05070a':'#202a31');
      this.poly([[0,0],[dl,doorTop],[dl,doorBottom],[0,H]],dark?'#070a0e':'#273139');
      this.poly([[W,0],[dr,doorTop],[dr,doorBottom],[W,H]],dark?'#06090c':'#1b242b');
      // perspective seams
      for(const p of [[0,0],[W,0],[0,H],[W,H]])this.line([p,[vx,vy]],'rgba(160,190,205,.12)',1);
      for(let i=0;i<9;i++){
        const d=(i+1)/10,p=d*d,l=lerp(-180,dl,p),r=lerp(W+180,dr,p),top=lerp(-100,doorTop,p),bot=lerp(H+120,doorBottom,p);
        this.line([[l,top],[l,bot]],'rgba(170,195,208,.15)',i%3===0?3:1.3);
        this.line([[r,top],[r,bot]],'rgba(170,195,208,.13)',i%3===0?3:1.3);
        this.line([[l,top],[r,top]],'rgba(170,195,208,.08)',1);
        if(i%2===0){this.line([[l,lerp(top,bot,.18)],[r,lerp(top,bot,.18)]],'rgba(10,14,18,.6)',5);this.line([[l,lerp(top,bot,.18)+5],[r,lerp(top,bot,.18)+5]],'rgba(180,205,218,.12)',1)}
      }
      // floor plates and reflections
      for(let i=0;i<8;i++){const d=(i+1)/9,p=d*d,y=lerp(H+40,doorBottom,p),l=lerp(-100,dl,p),r=lerp(W+100,dr,p);this.line([[l,y],[r,y]],'rgba(150,180,195,.1)',1)}
      this.ellipse(vx,doorBottom+12,doorW*.42,doorH*.035,dark?'rgba(0,0,0,.65)':'rgba(0,0,0,.48)');
      if(o.pink>0){this.radial(vx,doorTop-20,doorW*.7,[[0,`rgba(255,105,155,${.24*o.pink})`],[1,'rgba(255,80,130,0)']]);this.poly([[vx-doorW*.18,doorBottom],[vx+doorW*.18,doorBottom],[vx+doorW*.4,doorTop],[vx-doorW*.4,doorTop]],`rgba(255,90,145,${.05*o.pink})`)}
      // ceiling hard lights
      for(let i=0;i<6;i++){const d=(i+1)/7,p=d*d,y=lerp(70,doorTop,p),ww=lerp(270,36,p),hh=lerp(15,3,p);let a=bright*(.55+.45*Math.sin(i*2.1+this.t*1.7));if(o.flicker)a*=o.flicker;this.rect(vx-ww/2,y,ww,hh,`rgba(220,242,250,${clamp(a)*.9})`);this.lightBeam(vx-ww/2,y+hh,vx-ww*.7,doorBottom,ww*.35,`rgba(190,230,245,${clamp(a)*.045})`)}
      // door body
      const dg=c.createLinearGradient(dl,doorTop,dr,doorBottom);
      if(white){dg.addColorStop(0,'#ffffff');dg.addColorStop(.55,'#f7fbff');dg.addColorStop(1,'#c8d5df')}
      else if(dark){dg.addColorStop(0,'#151b21');dg.addColorStop(.5,'#0c1116');dg.addColorStop(1,'#070a0e')}
      else{dg.addColorStop(0,'#66727b');dg.addColorStop(.18,'#3d4851');dg.addColorStop(.62,'#273139');dg.addColorStop(1,'#161d23')}
      this.rect(dl,doorTop,doorW,doorH,dg,'rgba(205,225,235,.28)',2);
      for(let i=0;i<34;i++){const yy=doorTop+i*doorH/34;this.line([[dl+2,yy],[dr-2,yy]],white?'rgba(120,145,160,.08)':'rgba(220,235,242,.035)',1)}
      this.rect(dl+8,doorTop+8,doorW-16,doorH-16,null,white?'rgba(70,90,105,.28)':'rgba(210,230,240,.15)',1);
      // observation window
      const wx=vx-doorW*.29,wy=doorTop+doorH*.16,ww=doorW*.58,wh=doorH*.27;
      if(white){this.rect(wx,wy,ww,wh,'#ffffff','rgba(90,110,125,.4)',3);this.glowLine([[wx,wy],[wx+ww,wy],[wx+ww,wy+wh]],'#ffffff',5,30,.9)}
      else{
        this.gradientRect(wx,wy,ww,wh,[[0,'#111a21'],[.55,'#05090d'],[1,'#0c141a']]);
        this.rect(wx,wy,ww,wh,null,'#7d8c96',7);this.rect(wx+8,wy+8,ww-16,wh-16,null,'rgba(220,240,250,.22)',1);
        for(let i=1;i<4;i++){this.line([[wx+ww*i/4,wy+8],[wx+ww*i/4,wy+wh-8]],'rgba(150,185,205,.07)',1);this.line([[wx+8,wy+wh*i/4],[wx+ww-8,wy+wh*i/4]],'rgba(150,185,205,.06)',1)}
        this.poly([[wx+12,wy+12],[wx+ww*.44,wy+12],[wx+ww*.16,wy+wh-12],[wx+12,wy+wh-12]],'rgba(220,242,250,.11)');
        this.poly([[wx+ww*.58,wy+12],[wx+ww*.76,wy+12],[wx+ww*.4,wy+wh-12],[wx+ww*.24,wy+wh-12]],'rgba(220,242,250,.06)');
      }
      // lintel, lock and keyhole
      this.rect(dl-16,doorTop-18,doorW+32,18,white?'#eef5fa':'#2d373f','rgba(210,230,240,.28)',1);
      this.rect(dl-10,doorTop-11,doorW+20,3,white?'#ffffff':`rgba(190,235,250,${bright*.8})`);
      if(!white){
        const lx=dr-doorW*.11,ly=doorTop+doorH*.5;this.rect(lx-doorW*.075,ly,doorW*.15,doorH*.075,'#141b21','#72808a',2);this.rect(lx-doorW*.035,ly+doorH*.079,doorW*.07,doorH*.025,'#202a32','#5e6d77',1);
        this.circle(lx,ly+doorH*.125,doorW*.025,'#05080a','#7b8b95',2);this.poly([[lx-doorW*.013,ly+doorH*.14],[lx+doorW*.013,ly+doorH*.14],[lx+doorW*.021,ly+doorH*.17],[lx-doorW*.021,ly+doorH*.17]],'#05080a','#53626c',1);
        if(o.key!==false)this.circle(lx,ly+doorH*.125,doorW*.034,null,`rgba(255,110,145,${o.pink??0})`,2);
      }
      if(o.lock&&!white){this.circle(vx,doorTop-9,5,C.red);this.radial(vx,doorTop-9,28,[[0,'rgba(242,13,47,.45)'],[1,'rgba(242,13,47,0)']])}
      // heart above door
      if(o.heart){
        const hs=doorW*(o.heartSize??.15),hy=doorTop-doorH*.055;
        if(o.heart==='P03'){this.radial(vx,hy,hs*1.9,[[0,`rgba(255,105,160,${.32*bright})`],[.35,`rgba(255,70,135,${.12*bright})`],[1,'rgba(255,70,135,0)']]);this.asset('P03',vx-hs/2,hy-hs/2,hs,hs,{filter:'saturate(1.15) brightness(1.08)'})}
        else{this.asset(o.heart,vx-hs/2,hy-hs/2,hs,hs,{filter:white?'brightness(.28) saturate(.4)':'saturate(.35) brightness(.7)'});if(o.ember)this.circle(vx+hs*.08,hy+hs*.02,2.3,'#8f0b20');this.radial(vx+hs*.08,hy+hs*.02,15,[[0,'rgba(180,10,35,.35)'],[1,'rgba(180,10,35,0)']])}
      }
      // figure
      if(o.person){
        const ph=doorH*(o.personScale??.72),pw=ph*(id=>id==='M08'||id==='X01'?.69:id==='N02'?1:.72)(o.person);
        const filter=white?'brightness(.07) saturate(0) contrast(1.3)':dark?'brightness(.28) saturate(.45)':'brightness(.62) saturate(.72) contrast(1.08)';
        if(!white)this.ellipse(vx,doorBottom+5,pw*.42,ph*.025,'rgba(0,0,0,.55)');
        this.asset(o.person,vx-pw/2,doorBottom-ph,pw,ph,{filter,anchor:'bottom'});
        if(white){this.glowLine([[vx-pw*.18,doorBottom-ph*.98],[vx-pw*.12,doorBottom-ph*.88],[vx,doorBottom-ph*.84],[vx+pw*.14,doorBottom-ph*.9],[vx+pw*.2,doorBottom-ph*.98]],'rgba(255,255,255,.8)',2,16,.7)}
      }
      if(white){
        this.radial(vx,doorTop+doorH*.45,doorW*1.3,[[0,'rgba(255,255,255,.58)'],[.38,'rgba(255,255,255,.18)'],[1,'rgba(255,255,255,0)']]);
        this.lightBeam(dl,doorTop+20,0,0,doorW*.24,'rgba(255,255,255,.09)');this.lightBeam(dr,doorTop+20,W,0,doorW*.24,'rgba(255,255,255,.09)');
        this.rect(vx-doorW*.48,doorTop+doorH*.48,doorW*.96,10,'rgba(255,255,255,.82)');
      }
      if(dark){this.rect(dl-3,doorBottom-2,doorW+6,3,'rgba(105,10,28,.7)');this.poly([[vx-doorW*.16,doorBottom+3],[vx+doorW*.16,doorBottom+3],[vx+doorW*.25,doorBottom+26],[vx-doorW*.25,doorBottom+26]],'rgba(105,8,25,.13)')}
      this.vignette(white?.22:dark?.68:.5);return this
    }
    clipRect(x,y,w,h,fn){const c=this.ctx;c.save();c.beginPath();c.rect(x,y,w,h);c.clip();fn();c.restore();return this}
    transform(x,y,scale,rot,fn){const c=this.ctx;c.save();c.translate(x,y);c.rotate(rot);c.scale(scale,scale);fn();c.restore();return this}
  }

  window.MV={
    W,H,DURATION,C,FONT,MONO,bbox,lyrics,assets:{},scenes,
    clamp,lerp,ease,out,hash,TAU,
    addScene(id,start,end,draw){scenes.push({id,start,end,draw});scenes.sort((a,b)=>a.start-b.start);return this},
    findScene(t){return scenes.find(s=>t>=s.start&&t<s.end)||scenes[scenes.length-1]},
    graphics(ctx){return new G(ctx)},
    render(ctx,t){const g=new G(ctx);g.t=t;g.reset();const s=this.findScene(t);if(s)s.draw(g,t,t-s.start,s.end-s.start);return s},
    lyricAt(t){let line=null;for(const l of lyrics)if(t>=l[0])line=l;else break;return line},
    ready:false
  };
})();
