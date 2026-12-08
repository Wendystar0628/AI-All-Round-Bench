import {T,V,clamp,rng,material,group,mesh,box,cyl,ball,beam,path,hoop,canvasMap,face,planeXZ} from './model.js';
const ran=rng(720163), steel=material('#4c6870',{metalness:.28,roughness:.53}),turq=material('#6c9393'),bolt=material('#879e9c',{metalness:.40,roughness:.49}),rust=material('#986a4b'),white=material('#ecebd7'),ink=material('#344e54'),band=material('#d9af65'),red=material('#d3573d');
function paintPlate(w,h,bg,fg,lines){
 return canvasMap(w,h,(c)=>{c.fillStyle=bg;c.fillRect(0,0,w,h);c.strokeStyle=fg;c.lineWidth=w*.009;c.strokeRect(w*.033,h*.05,w*.934,h*.90);
 c.textAlign='center';c.fillStyle=fg;for(const [words,y,size] of lines){c.font='600 '+size+'px "Yu Mincho","SimSun",serif';c.fillText(words,w/2,y);}
 for(let i=0;i<100;i++){c.fillStyle='rgba(224,221,191,.15)';c.fillRect(ran()*w,ran()*h,ran()*4+1,ran()*1.5+1);}});
}
function rustRun(){
 return canvasMap(190,300,(c,w,h)=>{for(let i=0;i<47;i++){
 let x=w*(.22+.54*ran()),y=h*ran()*.05,len=h*(.14+.70*ran()),width=2+ran()*11;
 let gr=c.createLinearGradient(x,y,x+width*.35,y+len);gr.addColorStop(0,'rgba(117,66,36,.25)');gr.addColorStop(.40,'rgba(162,98,55,.16)');gr.addColorStop(1,'rgba(125,91,54,0)');c.fillStyle=gr;
 c.beginPath();c.moveTo(x-width,y);c.lineTo(x+width,y);c.bezierCurveTo(x+width*.3,y+len*.30,x+width*1.3,y+len*.71,x+width*.15,y+len);c.bezierCurveTo(x-width*.90,y+len*.53,x-width*.35,y+len*.26,x-width,y);c.fill();
 }});
}
function pierRing(p,x,z,a,y,fade){
 let g=group(p,x,y,z);g.rotation.y=a;
 const stain=face(g,fade,0,-.40,.003,.46,1.05);stain.renderOrder=1;
 let plate=box(g,0,-.006,.019,.276,.235,.044,rust);box(g,0,0,.046,.212,.18,.032,steel);
 for(let x of [-.077,.077])for(let y of [-.058,.058])ball(g,x,y,.068,.019,.018,.012,bolt,0);
 let loop=hoop(g,0,-.135,.112,.131,.030,rust);loop.rotation.x=-.18;loop.scale.set(.91,1.2,1);beam(g,[0,.019,.055],[0,.012,.131],.042,steel);
}
function rescueStore(p){
 let g=group(p,10.40,1.25,-5.15);g.rotation.y=-.35;
 for(let x of [-.24,.24]){box(g,x,.215,0,.075,.43,.105,steel);box(g,x,.032,0,.195,.052,.23,bolt);}
 box(g,0,.76,0,.766,.87,.36,material('#62938d'));box(g,0,.766,.195,.69,.793,.045,material('#79aaa0'));
 box(g,0,1.229,0,.817,.069,.416,white);box(g,0,1.255,-.05,.764,.035,.18,white);
 for(let y of [.49,.95]){box(g,-.351,y,.22,.06,.111,.044,bolt);}
 box(g,.28,.77,.234,.022,.131,.036,steel);
 const sign=paintPlate(384,155,'#ece5cc','#406161',[['救 命 用 具',81,66],['L I F E S A V I N G',127,25]]);
 face(g,sign,0,.897,.221,.508,.211);
 for(let k=0;k<5;k++){box(g,0,.462+.034*k,.220,.296,.012,.014,steel);}
 // A bracket supports a proper four-banded ring and its retrieval line.
 let s=group(p,9.33,1.255,-4.95);s.rotation.y=-.30;
 box(s,0,.52,0,.086,1.03,.082,steel);box(s,0,.046,0,.28,.082,.23,bolt);
 let r=group(s,0,1.0,.058);hoop(r,0,0,0,.311,.071,red);
 for(let k=0;k<4;k++){let a=k*Math.PI/2+.20;let o=mesh(r,new T.TorusGeometry(.311,.074,8,12,.40),white);o.rotation.z=a;}
 hoop(r,0,0,-.009,.394,.014,band);
 for(let k=0;k<5;k++)hoop(s,.05,.48+.025*k,.052,.116,.014,band,'xz',20);
}
function bitumen(){
 return canvasMap(768,256,(g,w,h)=>{
 for(let i=0;i<700;i++){
 let x=ran()*w,y=ran()*h;g.fillStyle=i%3?'rgba(70,87,80,.075)':'rgba(239,230,203,.19)';g.fillRect(x,y,.5+ran()*3,.5+ran()*1.4);}
 g.lineJoin='round';g.lineCap='round';
 for(let i=0;i<3;i++){let x=ran()*w*.14,y=h*(.19+ran()*.58);g.strokeStyle='rgba(79,90,82,'+(.25-i*.04)+')';g.lineWidth=1.65-i*.28;g.beginPath();g.moveTo(x,y);
 for(let j=0;j<11+i;j++){x+=5+ran()*47;y+=(ran()-.56)*42;g.lineTo(x,y);if(j===4||j===8){g.moveTo(x,y);g.lineTo(x+6+ran()*23,y+22+ran()*25);g.moveTo(x,y);}}g.stroke();}
 });
}
export function dressPier(scene){
 const p=group(scene);p.name='Northern light maintenance landing';
 // Low sea-green rail keeps the walk clear and leaves the harbour side open for tying up.
 for(let z of [-6.33,-5.0,-3.65,-2.28,-.92]){
 let x=10.87;box(p,x,1.273,z,.173,.052,.178,steel);cyl(p,x,1.65,z,.031,.047,.754,turq,10);cyl(p,x,2.035,z,.040,.040,.060,white,10);
 for(let dx of [-.062,.062])for(let dz of [-.062,.062])cyl(p,x+dx,1.310,z+dz,.009,.014,.019,bolt,6);
 }
 for(let h of [1.62,2.016])path(p,[[10.87,h,-6.39],[10.87,h,-4.83],[10.87,h,-2.86],[10.87,h,-1.11],[10.87,h,-.85]],h>2?.024:.015,turq,8,10);
 rescueStore(p);
 const plaque=paintPlate(420,190,'#375d63','#efe5bc',[['汐 待 北 燈 台',78,44],['N O R T H   L I G H T',128,26],['明 暗 白 光　　四 秒 一 閃',162,18]]);
 let q=group(p,9.22,1.25,-1.92);q.rotation.y=-.35;
 for(let x of [-.305,.305])box(q,x,.34,0,.039,.68,.039,steel);
 let lect=group(q,0,.718,0);lect.rotation.x=-.33;box(lect,0,0,0,.84,.382,.056,ink);face(lect,plaque,0,0,.030,.82,.371);
 const fade=rustRun();
 for(const [x,z,a,y] of [[-6.881,10.95,Math.PI/2,.79],[-6.883,-1.90,Math.PI/2,.75],[-6.883,5.55,Math.PI/2,.67],[-4.36,-3.885,0,.74],[1.94,-3.887,0,.84],[7.37,-3.884,0,.69],[11.17,-.83,Math.PI/2,.65],[9.06,1.77,0,.79]])pierRing(p,x,z,a,y,fade);
 for(const [x,z,a] of [[.35,-3.884,0],[-6.881,2.35,Math.PI/2],[9.98,1.77,0]])for(let side of [-.22,.22]){
 let g=group(p,x,0,z);g.rotation.y=a;face(g,fade,side,.47,.005,.175,1.19);
 for(let y of [.94,.32,-.72]){box(g,side,y,.045,.114,.105,.07,rust);ball(g,side,y,.089,.025,.024,.014,bolt,0);}
 }
 const dirt=bitumen(),m=material('#ffffff',{map:dirt,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
 for(const [x,z,a,w,d] of [[-10.8,9.66,.42,1.8,.62],[-9.0,3.09,-.83,2.1,.66],[-8.08,-.44,.92,1.6,.74],[-1.4,-4.64,.14,2.01,.76],[8.63,-5.61,.71,1.77,.68],[9.61,-2.71,-.46,1.22,.5]]){let o=planeXZ(p,x,1.259,z,w,d,m);o.rotateZ(a);o.renderOrder=1;}
 return p;
}

