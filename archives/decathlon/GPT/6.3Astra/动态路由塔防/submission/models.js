import {shade,T,V,group,box,cyl,ring,gem,rod,glass,glow,shadow,pi,tau,neon,blue,red,gold,ink,metal,white,mint} from './art.js'
export const colors=['#56baff','#ffbf47','#61ebff','#52f4ff','#b28aff','#3affac','#63ffde','#faaf55','#88faca']
const lit=c=>'!'+c
function cross(g,c,y,z){
 box(g,lit(c),0,y,z,.34,.11,.07);box(g,lit(c),0,y,z,.11,.34,.071)
}
export function model(scene,v){
 let {k,level:l,branch:b}=v,tower=!!v.c,boss=!tower&&k>=6,fly=!tower&&k==4
 let root=group(scene),base=group(root),body=group(base),arms=[],rotors=[],legs=[],segments=[],head=group(body)
 let color=tower?colors[k]:[red,'#ff6a30','#ff4980','#ec44fa','#ff7188','#ffcf45',red,'#dc66ff',red][k]
 let C=lit(color),shell=tower?'#bedbef':'#8b193e',dark=tower?ink:'#340f30',alt=tower?'#1768ae':'#db2450',W=lit(white)
 shadow(root,0,.017,0,boss?2.55:1.43)
 let shield=gem(base,glass(tower?neon:blue,.19),0,tower?.52:.42,0,boss?1.05:.566,boss?1.28:.68,1)
 let guard=ring(base,lit(tower?neon:blue),0,.34,0,boss?1:.54,.017,12)
 let lock=group(base), joints=[], missiles=[],sockets=[],sentries=[],vanes=[]
 const badge=group(base),payload=group(base)
 if(!tower){
 for(let j=0;j<2;j++)ring(badge,'!#ffb350',0,.17+j*.33,0,.467,.023,6)
 for(let j=0;j<6;j++)box(badge,'!#ffb350',Math.sin(j*pi/3)*.467,.42,Math.cos(j*pi/3)*.467,.031,.68,.031)
 }
 if(tower){
 for(let j=0;j<3;j++)ring(lock,'!#ec70ff',0,.2+j*.3,0,.56,.026,6)
 glow(lock,'#de32ff',0,.68,0,1.79)
 let foot=group(base)
 cyl(foot,ink,0,.083,0,.476,.156,8);cyl(foot,C,0,.17,0,.413,.05,8)
 cyl(foot,metal,0,.223,0,.41,.088,8,.89)
 for(let s of [-1,1]){
 box(foot,shell,s*.319,.199,0,.147,.195,.39,.038)
 if(l==2)for(let h of [-1,1]){
 let part=group(foot,s*.31,.327,h*.25)
 box(part,alt,0,0,0,.17,.42,.174,.03);box(part,'!'+gold,0,.218,0,.153,.05,.153)
 }}
 if(k==0){
 for(let j of [-1,0,1]){
 let piece=group(body,j*.31,.64,0);piece.rotation.y=j*.24;joints.push(piece)
 box(piece,alt,0,0,0,.31,.87,.42,.05);box(piece,shell,0,.04,.209,.276,.74,.105,.036)
 for(let h of [-1,1])box(piece,C,0,h*.24,.269,.235,.048,.02)
 box(piece,C,0,.45,0,.23,.042,.33)
 }
 box(body,dark,0,.69,.293,.28,.263,.058,.03).rotation.z=pi/4
 gem(body,C,0,.69,.349,.12,.143)
 if(l==2)for(let s of [-1,1])box(body,shell,s*.28,1.12,0,.15,.28,.16).rotation.z=s*.3
 }
 if(k==1){
 cyl(body,'#d77021',0,.49,0,.344,.51,6)
 for(let j=0;j<3;j++)cyl(body,C,0,.31+.18*j,0,.37,.071,6)
 cyl(body,shell,0,.793,0,.417,.098,6);cyl(body,ink,0,.854,0,.31,.071,6)
 let o=group(body,0,1.15,0);rotors.push(o)
 if(b==2){gem(o,C,0,0,0,.245,.276);for(let s of [-1,1])box(o,'!'+red,s*.229,0,0,.082,.42,.09).rotation.z=-s*.37}
 else{box(o,C,0,0,0,.302,.302,.302,.028).rotation.z=pi/4;if(b)ring(o,W,0,.02,0,.365,.027,6)}
 glow(o,gold,0,0,0,.98)
 }
 if(k==2||k==6){
 for(let s of [-1,1]){
 box(body,k==2?shell:metal,s*.33,.666,0,.262,.97,.51,.04)
 box(body,dark,s*.33,.686,.264,.156,.669,.031)
 box(body,C,s*.33,.74,.291,.069,.487,.037)
 box(body,C,s*.33,1.17,0,.212,.058,.407)
 }
 for(let j=0;j<5;j++)joints.push(box(body,'!'+red,0,.367+.156*j,0,.55,.048,.065))
 for(let s of [-1,1]){
 box(body,ink,s*.326,.82,0,.165,.37,.56,.026)
 for(let j=0;j<3;j++)box(body,C,s*.328,.713+j*.097,.29,.119,.038,.022)
 }
 box(body,glass(red),0,.667,0,.51,.8,.14);glow(body,red,0,.71,0,1.29)
 if(k==6){let iso=group(body,0,1.27,0);rotors.push(iso);ring(iso,C,0,0,0,.41,.04,6);gem(iso,W,0,.045,0,.163,.249)}
 if(l==2)cross(body,mint,1,.3)
 }
 if(k==3){
 cyl(body,alt,0,.447,0,.252,.36,8)
 head.position.y=.77
 box(head,shell,0,0,0,.57,.448,.616,.094)
 box(head,ink,0,.04,.309,.396,.244,.133,.048)
 box(head,C,0,.072,.394,.31,.064,.023)
 for(let s of [-1,1]){
 let barrel=group(head);joints.push(barrel)
 for(let h of [-1,1]){
 box(barrel,ink,s*.307,.067,.304+h*.161,.192,.303,.056,.013)
 box(barrel,C,s*.307,.225,.315+h*.161,.119,.012,.041)
 }
 box(barrel,alt,s*.295,.05,.24,.162,.267,.95,.036)
 box(barrel,b==2?'!#b896ff':C,s*.294,.192,.25,.079,.023,.77)
 box(barrel,ink,s*.292,.058,.71,.183,.223,.183,.03)
 box(barrel,C,s*.292,.06,.813,.116,.118,.021)
 if(b==2)ring(barrel,'!#bf99ff',s*.29,.07,.568,.188,.037,8).rotation.x=0
 }
 if(b==2){for(let s of [-1,1])box(head,'!#cdbaff',s*.363,.07,.154,.045,.131,.8).rotation.z=s*.4}
 if(b==1){box(head,dark,0,.184,.541,.171,.148,1.12);box(head,'!'+gold,0,.271,.541,.079,.042,1.13)}
 box(head,ink,0,.24,0,.234,.079,.269);box(head,C,0,.288,.03,.125,.028,.146)
 }
 if(k==4){
 cyl(body,shell,0,.37,0,.36,.25,8,.73)
 cyl(body,dark,0,.519,0,.317,.121,8)
 let rotor=group(body,0,.886,0);rotors.push(rotor)
 gem(rotor,C,0,0,0,.231,.32);glow(rotor,color,0,.06,0,1.41)
 for(let j=0;j<(l==2?3:2);j++)ring(rotor,j==0?W:C,0,0,0,.389+j*.038,.031,8).rotation.set(.72+j,1.2*j,.2)
 for(let s of [-1,1]){
 let mount=group(body,s*.343,.635,0);joints.push(mount)
 box(mount,shell,0,0,0,.145,.48,.197,.03)
 box(mount,C,0,.245,0,.099,.048,.146)
 mount.rotation.z=-s*.3
 }
 }
 if(k==5){
 cyl(body,'#15866f',0,.548,0,.247,.588,8)
 for(let j=0;j<3;j++)ring(body,C,0,.38+j*.17,0,.27,.025,8)
 box(body,shell,0,.941,0,.729,.676,.407,.112)
 for(let s of [-1,1])for(let j=0;j<3;j++)box(body,'#108f79',s*.366,.86+j*.092,0,.019,.048,.19)
 box(body,'#10396a',0,.949,.208,.493,.501,.047,.05);cross(body,mint,.953,.252)
 box(body,C,0,1.29,0,.435,.05,.241)
 let o=group(body,0,.627,0);rotors.push(o)
 for(let s of [-1,1]){box(o,shell,s*.445,0,0,.189,.244,.231,.035);box(o,C,s*.446,-.151,0,.142,.079,.146)}
 }
 }else{
 let packet=group(base)
 if(k==2){
 box(packet,'#7a96c6',0,.369,0,.557,.569,.573,.063)
 box(packet,W,0,.37,.292,.361,.118,.028)
 box(packet,'!'+blue,0,.67,0,.427,.023,.397)
 body.userData.packet=packet
 }
 if(k==0){
 for(let j=0;j<4;j++){
 let o=group(body,0,.324,.291-j*.207);segments.push(o)
 box(o,j==0?dark:shell,0,0,0,.48-.066*j,.401-j*.055,.24,.06)
 box(o,j==0?C:alt,0,.192-.026*j,0,.303-j*.041,.047,.153)
 if(j==0)box(o,C,0,0,.126,.406,.119,.038)
 for(let s of [-1,1]){
 let limb=group(o,s*(.203-j*.032),0,0);legs.push(limb)
 box(limb,C,s*.053,-.107,0,.067,.254,.079).rotation.z=s*.39
 }}}
 if(k==1){
 box(body,dark,0,.428,0,.76,.626,.673,.112)
 for(let s of [-1,1]){
 box(body,alt,s*.324,.532,.017,.227,.473,.66,.046)
 for(let j=0;j<3;j++)box(body,C,s*.377,.355+.102*j,-.331,.155,.045,.032)
 let arm=group(body,s*.359,.39,.24);arms.push(arm)
 box(arm,ink,0,.23,.177,.241,.049,.301)
 for(let j=-1;j<=1;j++)box(arm,C,j*.066,.263,.188,.024,.013,.207)
 box(arm,shell,0,0,.169,.291,.455,.423,.069);box(arm,C,0,0,.403,.243,.339,.062)
 cyl(body,ink,s*.31,.174,0,.174,.62,8).rotation.x=pi/2
 }
 for(let j=-1;j<2;j++)box(body,C,j*.118,.758,.025,.069,.046,.35)
 }
 if(k==2||k==3){
 gem(body,k==2?alt:'#781680',0,.541,0,.41,.57)
 box(body,dark,0,.586,.19,.449,.338,.31,.056)
 for(let s of [-1,1]){
 let limb=group(body,s*.278,.433,0);arms.push(limb)
 gem(limb,C,s*.077,.16,0,.117,.393).rotation.z=-s*.43
 if(k==3){
 let plate=group(limb,s*.118,-.134,.054)
 box(plate,'#591451',0,0,0,.136,.398,.205,.049)
 for(let j=-1;j<2;j++)box(plate,C,0,j*.085,.118,.115,.024,.019)
 gem(limb,'!#f681fc',0,-.336,.208,.073,.118)
 }
 if(k==2)gem(body,alt,s*.135,.925,.091,.117,.262).rotation.z=-s*.31
 else ring(body,C,0,.79,-.055,.376,.026,6).rotation.x=.3
 }}
 if(k==4){
 gem(body,alt,0,0,0,.297,.258)
 for(let s of [-1,1]){
 let wing=group(body,s*.18,.016,0);arms.push(wing)
 box(wing,shell,s*.239,0,-.081,.55,.11,.249,.041).rotation.y=s*.53
 box(wing,C,s*.476,0,-.151,.09,.128,.46,.022)
 glow(wing,red,s*.46,0,-.42,.63)
 let jet=group(wing,s*.467,.027,-.423);missiles.push(jet)
 cyl(jet,ink,0,0,.091,.082,.236,8).rotation.x=pi/2
 gem(jet,C,0,0,-.044,.058,.164).rotation.x=pi/2
 box(wing,'!#ffa47b',s*.238,.068,-.081,.29,.027,.049).rotation.y=s*.53
 
 }}
 if(k==5){
 cyl(body,'#8b341c',0,.481,0,.379,.614,6,.76)
 for(let j=0;j<3;j++)ring(body,C,0,.314+j*.226,0,.38,.037,6)
 gem(body,C,0,.877,0,.18,.24)
 let spin=group(body,0,.67,0);rotors.push(spin)
 for(let j=0;j<3;j++){
 let panel=group(spin);panel.rotation.y=j*tau/3
 box(panel,'#c25513',0,0,.358,.205,.285,.095,.035)
 box(panel,C,0,.012,.416,.088,.147,.021)
 }
 }
 if(boss){
 let o=group(body,0,.9,0);rotors.push(o)
 gem(body,dark,0,.814,0,.795,.947,1);gem(body,alt,0,.9,.357,.558,.732)
 ring(body,C,0,.941,.697,.381,.055,8).rotation.x=0
 gem(body,W,0,.941,.774,.179,.218)
 if(k==6)for(let j=0;j<8;j++){
 let limb=group(body);limb.rotation.y=j*pi/4
 let claw=group(limb,.432,.755,0);legs.push(claw)
 rod(claw,alt,V(0,0,0),V(.51,.29,0),.122);rod(claw,shell,V(.51,.29,0),V(.746,-.61,0),.097)
 gem(claw,C,.51,.29,0,.154)
 }else if(k==7){
 for(let j=0;j<3;j++)ring(o,j==1?W:C,0,0,0,.894+j*.15,.044,6).rotation.set(.557+j,.784*j,0)
 for(let j=0;j<6;j++)gem(o,C,Math.sin(j*pi/3)*1.22,0,Math.cos(j*pi/3)*1.22,.159,.411)
 }else{
 for(let s of [-1,1]){
 let wing=group(body,s*.4,.97,0);arms.push(wing)
 for(let j=0;j<5;j++){
 let feather=group(wing,s*(.277+j*.154),.025+j*.135,-.05*j)
 vanes.push({feather,j,s})
 gem(feather,'!#ff9b85',0,.71-j*.055,.124,.028,.146).rotation.z=-s*.382
 gem(feather,j%2?alt:dark,0,0,0,.232,.971-j*.071).rotation.z=-s*.382
 gem(feather,C,0,.025,.152,.082,.74-j*.084).rotation.z=-s*.382
 }}
 }
 for(let s of [-1,1]){
 if(s>0)ring(body,C,0,.941,-.64,.391,.04,8).rotation.x=0
 gem(body,C,s*.256,.966,-.615,.109,.34).rotation.z=-s*.37
 }
 let crown=group(body,0,1.49,0);body.userData.crown=crown
 for(let j=-2;j<=2;j++)gem(crown,C,j*.197,.177,0,.111,.427-Math.abs(j)*.052).rotation.z=-j*.21
 glow(body,color,0,1,.726,2.6)
 }else if(k!=0)for(let s of [-1,1])box(body,W,s*.107,fly?.04:k==1?.517:.61,fly?.215:.355,.149,.077,.052).rotation.z=s*.21
 glow(body,color,0,fly?.05:.448,.339,.846,.74)
 }
 if(tower&&l==2){
 if(k==5){let r=group(body,0,1.41,0);rotors.push(r);ring(r,C,0,0,0,.37,.032,8);for(let s of [-1,1])gem(r,W,s*.36,.02,0,.064,.136)}
 if(k==2){box(body,shell,0,1.29,0,.91,.171,.385,.062);box(body,C,0,1.39,0,.587,.044,.165)}
 if(k==4){cyl(body,alt,0,.298,0,.439,.184,6);ring(body,C,0,1.18,0,.54,.026,6)}
 }
 if(!tower&&boss&&k==8){
 for(let s of [-1,1]){
 let bracer=group(body,s*.493,.916,-.417)
 box(bracer,alt,0,0,0,.196,.907,.279,.061).rotation.z=-s*.42
 for(let h of [-1,0,1])box(bracer,C,0,.216*h,-.195,.38,.055,.037).rotation.z=s*.43
 }
 ring(body,C,0,1.73,0,.613,.035,6)
 }
 let aura=group(base)
 if(boss){
 for(let j=0;j<2;j++){
 let col=k==7?'#bc59ff':red
 ring(aura,lit(col),0,.187+j*.146,0,1.09+j*.121,.03,12)
 for(let n=0;n<6;n++)gem(aura,lit(col),Math.sin(n*pi/3)*1.19,.26+j*.4,Math.cos(n*pi/3)*1.19,.056,.137)
 }}
 if(boss&&k==6){
 for(let j=0;j<5;j++){
 let o=group(base);sentries.push(o)
 gem(o,ink,0,0,0,.192,.224,1);ring(o,C,0,0,0,.194,.025,6)
 gem(o,W,0,0,.147,.061,.086)
 }
 }else if(boss&&k==7){
 for(let j=0;j<3;j++)sockets.push(ring(base,'!#c169ff',0,.103,0,1,.013,52))
 }else if(boss&&k==8){
 for(let j=0;j<8;j++){
 let o=group(body);o.rotation.y=j*pi/4
 let armor=group(o,0,.659,.626)
 box(armor,'#4f173b',0,0,0,.354,.668,.141,.061)
 for(let t=0;t<3;t++)box(armor,t==1?C:alt,0,.087*t-.089,.083,.263,.032,.016)
 armor.rotation.x=.38;sockets.push(armor)
 }
 }
 let flare=glow(body,tower?color:red,0,boss?.89:.55,0,1.67,1)
 shade(root)
 const h=tower&&v.c.type=='pad'?.28:.07
 return {root,update(time){
 let t=time+(v.id||v.x)*1.353,f=Math.max(0,v.fire)/.3,q=Math.max(0,v.hit)/.21
 flare.visible=q>.41;root.position.set(v.x+(v.ox||0),h,v.z+(v.oz||0));base.position.y=fly?1.61+.118*Math.sin(4*t):0
 shield.visible=guard.visible=v.shield>0;guard.position.y=.48+Math.sin(t*3)*.238;lock.visible=v.enc>0;lock.rotation.y=t
 if(tower){
 base.scale.setScalar(Math.min(1,v.age*5+.72))
 if(k==0)joints.forEach((o,j)=>{o.rotation.y=(j-1)*(.24-.48*f);o.position.z=Math.sin(pi*f)*.166})
 if(k==2||k==6)joints.forEach((o,j)=>{o.position.y=.367+.156*j+.037*Math.sin(t*5+j*.84);o.scale.y=.032+.029*(.5+.5*Math.sin(t*6-j))})
 if(k==3)joints.forEach((o,j)=>{o.position.z=-.17*f*(.8+.2*Math.cos(t*7+j*pi))})
 if(k==4)joints.forEach((o,j)=>o.rotation.z=(1-2*j)*(.28+f*.641))
 head.rotation.y=v.face??v.angle
 if(k==3)head.rotation.x=-.128+(v.aim?.k==4?-.23:.22)*f
 body.position.z=-f*.092;body.rotation.x=q*.17;body.position.y=Math.sin(t*3)*.019
 }else{
 body.rotation.y=v.face||0
 base.scale.setScalar(v.size??1)
 badge.visible=v.trap>0;badge.rotation.y=t*1.453
 missiles.forEach((o,j)=>o.scale.z=1+.24*Math.sin(t*21+j))
 if(boss){
 let charging=v.warning?1-v.warning.left/2.6:0
 if(k==6)sentries.forEach((o,j)=>{
 let a=j*tau/5+t*1.49,rad=v.phase?1.18:.79
 o.position.set(Math.sin(a)*rad,1.33+.16*Math.cos(a*3)+charging*.52,Math.cos(a)*rad)
 o.rotation.y=a;o.scale.setScalar(v.phase?1:.71)
 })
 if(k==7)sockets.forEach((o,j)=>{o.visible=!!v.phase;o.scale.setScalar(.54+((t*.63+j/3)%1)*3.46)})
 if(k==8){
 sockets.forEach(o=>{o.visible=!!v.phase;o.position.z=.626+.098*charging})
 vanes.forEach(({feather:o,j,s})=>{
 let open=v.phase==0?.49:v.phase==1?.78:1.13
 o.position.x=s*(.241+j*.161)*open
 o.rotation.x=-.45+.2*v.phase+.097*Math.cos(t*4+j*.67)
 o.rotation.z=-s*(charging*.36+.091*Math.cos(t*4+j*.67))
 })
 }
 }
 body.position.y=.052*Math.sin(t*5);body.position.z=f*.104;body.rotation.x=f*.31-q*.31
 if(k==2){body.visible=!v.hidden;body.userData.packet.visible=!!v.hidden;body.userData.packet.rotation.y=t}
 if(boss){aura.visible=v.phase>0;aura.rotation.y=t*(1+v.phase);body.userData.crown.visible=v.phase>0;body.userData.crown.position.y=(v.phase==2?1.748:1.49)+Math.sin(t*6)*.051;body.scale.setScalar(1+v.phase*.108)}
 segments.forEach((o,j)=>{o.position.x=.071*Math.sin(t*9-j);o.position.y=.334+Math.sin(t*12-j)*.065})
 arms.forEach((o,j)=>{o.rotation.z=(j?1:-1)*Math.sin(t*(fly?11:5))*(boss?.21:.43);o.position.z=(k==1?.14:0)+(k==1?.41:.26)*f})
 legs.forEach((o,j)=>{o.rotation.x=Math.sin(t*13+j*2)*.56;if(boss)o.rotation.z=.16*Math.sin(t*8+j*1.7)+.319*f})
 }
 rotors.forEach(o=>{o.rotation.y=t*(boss?1.2:2.17)+f*.938;o.rotation.z=.18*Math.sin(t*3.2);if(tower&&k==4)o.position.y=.886+.204*f+.056*Math.sin(t*4)})
 }}
}
