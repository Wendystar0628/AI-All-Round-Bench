import {T,V,sides,PI,sin,cos,pow,max,min,abs,sqrt,floor,round,clamp,mix,smooth,rand,scene,camera,group,uniform,shader,quadVS,U,build,clone,white,ice,steel,black,ink,blue,red,gold,cyan,hot,warm,ruby,violet,add,fx,pass,light,resetLights,draw,resize} from './engine.js'
import {glow,ray,aqua,fire} from './space.js'
export const fleet=group(),flag=group(fleet),escorts=[],shuttles=[],guns=[],jets=[],gallery=group(flag)
// Layered keels swept through a sequence of cross sections [station, center, half-width, half-height, elevation].
function shell(b,sections,color,step=6,sign=1,trim=false){
 for(let i=1;i<sections.length;i++){
 let a=sections[i-1],d=sections[i],n=Math.ceil((d[0]-a[0])/step)
 for(let j=0;j<n;j++){
 let [z,x,w,h,y]=a.map((u,l)=>mix(u,d[l],(j+.5)/n))
 let lo=round(mix(a[0],d[0],j/n)),hi=round(mix(a[0],d[0],(j+1)/n))
 z=(lo+hi)/2;x*=sign;w=round(w);h=round(h);let dep=hi-lo
 let c=min(floor(h*.52),floor(w*.44),12)
 b(x,y,z,2*w,2*(h-c),dep,color)
 if(c)for(let k=0;k<c;k+=2)b(x,y,z,2*(w-k-1),2*(h-c+min(k+2,c)),dep,color)
 if(trim){
 b(x+sign*w,y-1,z,2,3,dep,ink)
 if(j%6<5)b(x+sign*(w+1),y-1,z,1,1,dep,cyan)
 }
 }
 }
}
function vents(b,x,y,z,w,n,sign=1){
 b(x,y,z,w,3,n*4+3,black)
 for(let i=0;i<n;i++)b(x,y+sign*2,z+4*i-2*n+2,w-2,2,2,i===0?warm:steel)
}
function windows(b,x,y,z,n,h,sign){
 b(x,y,z,3,h+4,n*5+4,black)
 for(let j=0;j<h;j+=4)for(let i=0;i<n;i++)if(rand()>.25)b(x+sign*2,y+j-h/2+1,z+5*i-n*2.5+2,1,1,rand()*3+1,rand()<.36?warm:cyan)
}
function fin(b,x,y,z,h,sign=1){
 b(x,y+sign*h*.2,z,7,h*.4,11,ink);b(x,y+h*sign*.52,z,3,h*.76,5,ice)
 b(x,y+h*.88*sign,z,1,h*.25,1,steel);b(x,y+h*sign,z,2,1,2,ruby)
}
// Hollow stepped collars. The lit throat sits behind all the lips.
function collar(b,x,y,z,w,h,wall,depth,c){
 const bevel=min(floor(h*.42),floor(w*.31))
 for(let j=0;j<h;j++){
 let half=w-max(0,j+1-h+bevel),gap=j>=h-wall?0:max(0,half-wall)
 for(let s of sides){
 if(!gap)b(x,y+s*(j+.5),z,2*half,1,depth,c)
 else for(let l of sides)b(x+l*(gap+half)/2,y+s*(j+.5),z,half-gap,1,depth,c)
 }
 }
}
function turbine(b,x,y,z,r,parent){
 let big=r>=20,H=round(r*.69),Z=z+round(r*.35),step=max(1,round(r*.13)),rim=max(1,round(r*.13))
 b(x,y,z,2*r,2*H,max(2,round(r*.74)),ink)
 collar(b,x,y,z,r+rim*2,H+rim*2,rim*3,step*4,blue)
 for(let j=0;j<5;j++){
 let w=r+rim*(j===0?2:j===1?1:j===2?0:1)
 collar(b,x,y,Z+j*step,w,H+(w-r),w-r+rim+1,step,[steel,ink,black,ice,blue][j])
 }
 let lip=Z+step*4
 collar(b,x,y,Z,r,H,rim,2,cyan)
 collar(b,x,y,Z+step*2,r-rim,H-rim,1,1,cyan)
 b(x,y,Z,r*1.54,H*1.47,2,[0x207bd9,1.91])
 b(x,y,Z+2,r*1.28,H*.74,2,[0x78f3ff,3.45])
 if(big){
 for(let j=-3;j<=3;j++){
 b(x+rim*j,y,Z+4,1,H*.83,2,[0x247bc8,1.9])
 b(x+rim*j,y,Z+5,1,H*.33,1,hot)
 }
 }
 for(let s of sides){
 b(x+r*s,y,lip,rim*2,H,step*3,black)
 b(x+r*s,y,lip+step*1.6,rim,H*.68,1,cyan)
 if(big){
 for(let k=-2;k<=2;k++){
 b(x+k*rim*2,y+s*(H+rim),Z+step*2,rim,2*rim,6*step,k===0?red:steel)
 b(x+k*rim*2,y+s*(H+rim),lip+step,rim,rim,2,k===0?warm:ice)
 b(x+k*rim*2,y+s*H*.53,Z+2,2,rim,4,hot)
 }
 for(let j=-1;j<=1;j++)b(x+s*(r+rim),y+j*rim*2,Z+step,rim,2,step*4,ice)
 }
 }
 let p=V(x,y,lip+2),o=ray(parent,aqua,5),g=glow(parent,[x,y,lip+step],r*2.45,aqua,1,.3)
 jets.push({p,o,g,r,parent})
}
build(flag,b=>{
 function cut(x,y,z,w,h,d,c){if(z>-40&&z<106){b(x,(-34+y-h/2)/2,z,w,-34-y+h/2,d,c);b(x,(24+y+h/2)/2,z,w,y+h/2-24,d,c)}else b(x,y,z,w,h,d,c)}
 shell(cut,[[-405,0,47,34,3],[-312,0,74,51,0],[-144,0,103,65,0],[75,0,115,74,0],[263,0,136,79,0],[428,0,115,64,0],[492,0,97,55,0]],ink,8)
 // Keel and underbelly
 shell(b,[[-381,0,19,7,-28],[-210,0,43,21,-51],[-22,0,72,29,-63],[162,0,84,35,-70],[334,0,60,29,-72],[460,0,33,15,-50]],blue,6)
 for(let z=-260;z<394;z+=29){
 let y=-92-17*cos((z-161)/194)
 b(0,y,z,53,7,23,steel);b(0,y-4,z,15,3,22,black);b(0,y-6,z,4,1,19,cyan)
 }
 for(let s of sides){
 // Split skegs at the prow
 shell(b,[[-560,48,10,9,10],[-498,58,21,21,7],[-347,67,31,36,1],[-175,81,40,44,0],[-60,97,28,39,0]],blue,4,s,true)
 shell(b,[[-564,47,7,5,19],[-495,57,20,10,26],[-398,65,25,13,29],[-357,66,24,13,34]],white,3,s)
 shell(b,[[-351,66,26,12,36],[-271,71,32,16,43],[-117,88,29,17,53],[-90,91,13,11,53]],ice,4,s)
 shell(b,[[-551,49,10,5,0],[-422,58,20,10,-20],[-308,69,31,13,-32],[-197,84,31,12,-39]],ice,4,s)
 for(let j=0;j<11;j++){
 let z=-493+j*29,x=(78+j*4)*s
 b(x,8,z,6,8,24,black);b(x+3*s,9,z,2,2,19,j%4?cyan:warm)
 b(x-s*2,-9,z,7,11,4,steel)
 }
 for(let j=0;j<5;j++)b(s*(52+j*2),37+j,-490+j*8,12,2,8,red)
 for(let j=0;j<4;j++)b(s*69,50,-387+6*j,26,3,3,j===3?gold:ink)
 // Nested cheek plates and recessed service bands at each prow
 for(let j=0;j<6;j++){
 let z=-362+j*49,x=98+j*4
 b(s*x,19,z,8,17,46,black)
 b(s*(x+4),19,z,3,14,41,ink)
 for(let k=0;k<7;k++){
 b(s*(x+6),16,z-17+5*k,1,2,3,(j+k)%4?steel:warm)
 b(s*(x+6),20,z-17+5*k,1,1,3,(j*k)%3?ice:cyan)
 }
 b(s*(x+6),25,z,3,3,45,steel)
 b(s*(x+7),27,z+3,2,2,32,ice)
 b(s*(x+6),-17,z,5,20,39,ink)
 b(s*(x+9),-21,z,4,5,31,steel)
 for(let k of sides){
 b(s*(x+8),-12,z+k*17,4,21,4,blue)
 b(s*(x+10),-13,z+k*17,3,10,2,ice)
 }
 b(s*(x+9),-15,z,2,3,21,black)
 b(s*(x+10),-15,z,2,1,15,j%2?cyan:warm)
 }
 for(let j=0;j<4;j++){
 let z=-329+j*61,x=91+j*5,y=39+j*5
 shell(b,[[z,x,4,4,y],[z+11,x+2,9,9,y],[z+55,x+6,10,9,y+4]],j===2?red:white,4,s)
 b(s*(x+13),y+1,z+32,4,9,35,j===2?red:ice)
 b(s*(x+16),y,z+30,2,4,16,ink)
 b(s*(x+17),y,z+29,1,2,9,j===2?warm:blue)
 b(s*(x+6),y+13,z+38,4,2,17,j===2?ice:steel)
 }
 for(let j=0;j<3;j++){
 let z=-446+j*31
 b(s*(61+j*3),42+j*3,z,18,4,26,ice)
 b(s*(61+j*3),45+j*3,z,9,2,21,ink)
 for(let i=-2;i<3;i++)b(s*(61+j*3),47+j*3,z+i*4,8,2,2,steel)
 }
 for(let j=0;j<9;j++){
 let x=s*(42+j*2),z=-549+j*10
 b(x,23+j*2,z,4,3,9,ink)
 b(x,25+j*2,z,2,1,7,j%3?gold:warm)
 }
 // shoulder plates with stepped flanges
 for(let j=0;j<5;j++){
 let z=-155+j*111,x=88+10*j,h=54+7*j
 shell(b,[[z,x,16,6,h-8],[z+33,x+4,25,12,h],[z+106,x+10,26,13,h+3]],j===3?red:white,5,s)
 for(let i=0;i<7;i++)b(s*(x+20+i),h-10,z+23+11*i,18,13,5,steel)
 b(s*(x+11),h+15,z+74,3,2,54,j===2?red:blue)
 vents(b,s*(x+4),h+17,z+86,14,5)
 shell(b,[[z,x-20,14,5,-h],[z+39,x-16,24,9,-h-7],[z+101,x-8,28,11,-h-7]],ice,6,s)
 }
 // Broad recessed launch gallery at midships
 build(gallery,b=>{
 b(s*22,-5,34,6,72,157,black)
 for(let k=0;k<4;k++){
 let x=32+22*k
 for(let l of sides){
 b(s*x,-5+l*27,34,23,5,152,blue);b(s*x,-5+l*24,34,3,1,131,k%2?cyan:steel)
 b(s*x,-5,34+l*66,23,56,6,ink)
 b(s*x,-5,34+l*63,7,49,6,steel);b(s*x,-5,34+l*60,4,19,1,warm)
 }
 for(let i=0;i<4;i++)b(s*x,17,-12+31*i,7,4,15,black)
 }
 for(let j=0;j<6;j++){b(s*29,-5,-15+j*19,5,43,9,blue);b(s*32,-5,-15+j*19,3,30,2,cyan)}
 for(let j=0;j<3;j++){let o=boat(gallery);o.rotation.y=-s*PI/2;o.position.set(s*69,-17,3+32*j)}
 })
 for(let j=0;j<4;j++){
 let x=s*(125+9*j)
 for(let l of sides){
 b(x,-5+l*(27+3*j),34,10,8,159,j%2?steel:ink)
 b(x,-5+l*(23+3*j),34,8,1,145,j%2?ink:cyan)
 b(x,-5,34+l*(68+3*j),10,64+j*4,9,j%2?white:blue)
 }
 }
 for(let j=0;j<7;j++){
 b(s*134,15,-22+18*j,31,7,5,steel);b(s*142,11,-22+18*j,5,1,3,warm)
 b(s*139,-27,-22+18*j,25,2,2,cyan)
 }
 for(let l of sides){
 b(s*135,-5+l*25,34,47,3,112,ink)
 b(s*135,-5+l*23,34,44,1,40,blue)
 b(s*136,-26,34+l*20,45,1,1,cyan)
 b(s*137,-5,34+l*57,44,51,3,ink)
 for(let k=0;k<4;k++)b(s*(121+k*9),-5,34+l*55,2,31,2,k===0?cyan:steel)
 }
 for(let l of sides){
 b(135*s,-5+l*45,33,52,12,178,ice);b(156*s,-5+l*44,33,14,9,160,white)
 b(s*161,-5+l*44,31,6,4,68,red)
 }
 for(let l of sides){
 for(let j=-3;j<=3;j++){
 let z=33+j*22
 b(s*152,-5+l*52,z,17,6,19,blue)
 b(s*161,-5+l*52,z,6,7,14,j===0?red:ice)
 b(s*164,-5+l*52,z,2,4,7,black)
 b(s*165,-5+l*52,z,1,2,4,j%2?warm:ice)
 }
 for(let j=-1;j<=1;j++){
 b(s*155,-5+j*19,34+82*l,18,17,7,steel)
 b(s*165,-5+j*19,34+82*l,3,12,4,j===0?red:white)
 b(s*166,-5+j*19,34+82*l,2,5,2,warm)
 }
 }
 // Split ventral trusses, layered outriggers and lower observation galleries.
 for(let j=0;j<11;j++){
 let z=134+j*25,h=-83-11*cos((z-180)/150)
 for(let k=0;k<6;k++){
 let x=78+k*9,y=h+8*k
 b(s*x,y,z,14,18,10,k===2?ink:steel)
 b(s*(x+6),y-7,z,6,6,11,k===2?gold:ice)
 }
 b(s*102,h+27,z+11,39,8,11,ink)
 b(s*119,h+18,z+11,11,14,10,blue)
 b(s*125,h+18,z+11,2,4,6,j%3?cyan:warm)
 b(s*159,-29,z,56,9,13,steel)
 b(s*159,-35,z,33,3,7,j%4?black:red)
 }
 for(let j=0;j<4;j++){
 let z=172+j*60
 b(s*208,-51,z,30,10,52,blue)
 b(s*214,-56,z,25,6,44,ink)
 for(let k=-2;k<=2;k++){
 b(s*219,-60,z+7*k,15,3,4,k===0?gold:steel)
 b(s*205,-60,z+7*k,6,3,2,k%2?cyan:ice)
 }
 b(s*229,-36,z,9,20,53,blue)
 b(s*234,-35,z,3,12,49,ink)
 for(let k=0;k<8;k++)b(s*236,-32,z-20+5*k,1,2,k%2?2:4,k%3?cyan:warm)
 }
 // aft shoulders, separated outriggers and radiator slots
 shell(b,[[82,120,26,21,2],[166,162,51,53,4],[248,197,39,57,6],[411,201,37,46,5],[477,201,29,36,4]],ink,6,s,true)
 shell(b,[[67,154,6,4,27],[156,197,26,17,36],[305,208,36,21,42],[384,207,35,18,38]],white,4,s)
 shell(b,[[391,206,35,17,37],[455,204,30,14,30],[477,201,25,9,30]],red,4,s)
 shell(b,[[108,148,9,8,-32],[196,193,27,17,-40],[294,206,36,20,-39],[441,203,33,11,-31]],ice,5,s)
 for(let j=0;j<10;j++){
 let z=180+24*j
 b(s*153,4,z,64,52,13,blue);b(s*154,33,z,61,7,7,j%3?steel:gold)
 b(s*(231+min(9,j*3)),14,z,8,15,17,steel)
 b(s*(236+min(9,j*3)),14,z,3,4,12,j%4?ink:warm)
 b(s*198,62,z,5,3,19,blue)
 }
 vents(b,s*215,64,266,22,12)
 for(let j=0;j<4;j++)windows(b,s*236,-14,231+52*j,9,11,s)
 for(let j=0;j<9;j++)windows(b,s*(106+min(j*5,32)),30,-166+64*j,10,12,s)
 // terraced citadel
 for(let j=0;j<4;j++){
 let z=7+j*86
 b(s*46,81+j*5,z,31,16,81,steel)
 b(s*46,91+j*5,z+5,29,5,70,white)
 vents(b,s*47,94+j*5,z+9,21,9)
 }
 for(let i=0;i<4;i++)fin(b,s*(26+i*6),121-i*7,236+i*14,55-i*7)
 fin(b,s*55,-88,258,48,-1)
 turbine(b,s*199,5,475,28,flag)
 turbine(b,s*69,0,493,24,flag)
 for(let j of sides)turbine(b,s*73,j*37,482,12,flag)
 }
 for(let j=0;j<10;j++)b(0,63+j*3,-225+j*27,65,10,22,j%3?blue:ice)
 shell(b,[[-93,0,18,5,75],[127,0,46,22,87],[301,0,46,25,90],[458,0,18,12,60]],ice,5)
 for(let j=0;j<5;j++){
 let z=145+j*16,w=96-j*12
 b(0,108+j*9,z+57,w,9,130-j*14,j%2?ink:white)
 b(0,111+j*9,z-8+j*7,w-8,3,3,cyan)
 }
 for(let j of sides)fin(b,j*12,149,258,j===1?67:42)
 for(let i=0;i<6;i++)b(0,133,176+i*7,21,3,4,steel)
 turbine(b,0,0,500,37,flag)
 for(let s of sides){
 for(let j=0;j<6;j++){
 let x=s*(10+j*13)
 b(x,54,474,11,12,39,blue)
 b(x,58,480,8,12,26,j%3?ice:steel)
 b(x,59,495,7,6,5,ink)
 b(x,59,498,4,2,1,cyan)
 b(x,59,449,8,6,13,steel)
 }
 for(let j=0;j<5;j++){
 let z=380+20*j
 b(s*119,18,z,15,55,14,steel)
 b(s*128,16,z,6,45,6,ice)
 b(s*126,28,z,8,6,14,red)
 b(s*137,16,z,22,17,6,blue)
 b(s*141,16,z,19,9,8,black)
 b(s*143,20,z,15,2,5,warm)
 }
 for(let j=0;j<9;j++){
 b(s*32,83-j*2,327+j*13,11,5,9,steel);b(s*33,86-j*2,327+j*13,6,1,5,cyan)
 }
 }
 for(let s of sides){
 for(let j=0;j<5;j++){
 let z=430+j*14
 b(s*41,64,z,28,11,12,steel);b(s*41,71,z,25,5,8,j===3?gold:ice)
 b(s*41,74,z,17,2,4,ink)
 }
 for(let j=0;j<6;j++){
 let z=397+j*17
 b(s*101,-9,z,19,61,13,blue)
 b(s*110,-7,z,9,47,9,steel)
 b(s*116,-8,z,3,33,5,j%4?ink:red)
 b(s*117,-10,z,2,17,2,j%4?cyan:warm)
 }
 for(let j=0;j<4;j++){
 b(s*(52+14*j),-54,482,12,15,26,steel)
 b(s*(52+14*j),-54,497,8,7,6,ink)
 b(s*(52+14*j),-54,501,6,2,1,warm)
 }
 }
 // axial beam cradle
 shell(b,[[-493,0,26,22,9],[-365,0,38,35,11],[-245,0,45,51,9]],black,5)
 for(let j=0;j<10;j++){
 let z=-486+j*21
 for(let s of sides){
 b(s*(26+j),12,z,8,39+j*3,16,j%3?steel:ice)
 b(s*19,33+j*2,z,8,10,17,ice)
 b(s*11,34+j*2,z,4,3,16,[0x37eaff,20+j])
 b(s*11,32+j*2,z,7,3,19,blue)
 b(s*6,32+j*2,z,3,4,20,ink)
 b(s*5,34+j*2,z,1,2,15,steel)
 b(s*8,34+j*2,z+8,4,3,2,black)
 b(s*22,38+j*2,z,2,1,12,steel)
 b(s*22,39+j*2,z+3,2,1,2,j%3?ink:gold)
 b(s*2,32+j*2,z,3,2,18,blue)
 for(let k=-1;k<=1;k++)b(s*2,33+j*2,z+k*5,4,1,2,k===1&&j%3===0?warm:ink)
 b(s*13,-14-j*2,z,6,4,17,gold)
 }
 }
 b(0,9,-494,50,40,3,ink)
 for(let i=0;i<5;i++){
 let w=25-i
 collar(b,0,9,-496-3*i,w,w-4,8-i,3,[steel,cyan,black,ice,blue][i])
 }
 b(0,9,-496,25,15,2,cyan);b(0,9,-498,20,9,2,hot)
 for(let s of sides)for(let i=0;i<5;i++){
 b(s*23,1+i*4,-503,6,3,13,ink)
 b(s*23,1+i*4,-510,4,2,1,i===2?warm:ice)
 }
})
export function turret(parent,x,y,z,small=false){
 let o=group(parent,x,y,z)
 build(o,b=>{
 if(small){
 b(0,1,0,14,3,14,black);b(0,4,0,12,4,10,steel);b(0,7,1,9,4,9,ice)
 for(let s of sides)for(let j=0;j<2;j++){
 b(s*3,6+j*3,-9,2,2,14,ink);b(s*3,6+j*3,-16,2,2,1,warm)
 }
 b(0,9,0,4,1,7,red);b(0,6,-6,4,3,7,blue);b(0,8,-6,2,1,6,steel)
 }else{
 b(0,0,0,37,10,39,ink);b(0,7,0,31,6,32,steel);b(0,11,0,27,3,31,black)
 b(0,16,1,23,11,31,blue);b(0,23,4,15,4,28,white)
 for(let s of sides){
 b(s*14,17,2,8,13,31,ice);b(s*15,24,4,5,2,19,red)
 b(s*8,17,-27,9,9,39,ink);b(s*8,18,-43,7,7,21,steel)
 b(s*19,17,5,3,11,22,blue)
 b(s*21,17,5,2,7,13,black)
 for(let k=-1;k<=1;k++)b(s*22,17,5+k*4,1,5,2,k===1?warm:steel)
 b(s*13,24,-12,7,3,5,white);b(s*12,24,13,9,3,4,ink)
 b(s*14,17,-16,6,9,7,steel);b(s*14,17,-21,4,5,4,ink)
 for(let k=0;k<3;k++){
 b(s*8,17,-19-6*k,11,10,3,blue)
 b(s*8,23,-19-6*k,7,1,3,ice)
 }
 b(s*8,18,-49,9,9,4,ink);b(s*8,18,-51,8,8,2,ice)
 b(s*8,24,-32,3,1,28,cyan);b(s*8,18,-54,7,7,3,black);b(s*8,18,-56,5,4,1,cyan)
 }
 }
 })
 return o
}
for(let s of sides)for(let [x,y,z] of [[70,58,-278],[92,70,-94],[107,78,32],[128,86,142],[210,65,214],[210,65,348]])guns.push(turret(flag,x*s,y,z))
export function boat(parent){
 return build(parent,b=>{
 shell(b,[[-17,0,1,1,0],[-6,0,3,2,0],[8,0,4,3,0],[13,0,3,2,0]],white,2)
 b(0,2,-2,4,3,9,ink);b(0,4,-3,3,1,4,cyan);b(0,2,-7,3,1,3,steel)
 for(let s of sides){
 for(let i=0;i<5;i++)b((4+i)*s,-1,i*3-4,3,2,11,i===4?red:ice)
 b(s*6,0,8,4,4,11,ink);b(s*6,0,14,3,2,1,hot);b(s*7,2,10,2,4,5,red)
 }
 b(0,0,13,4,2,2,cyan)
 b(0,2,9,5,2,7,blue);b(0,4,9,3,1,5,red)
 for(let s of sides){
 b(s*3,2,2,1,1,11,steel)
 b(s*5,2,6,2,1,4,ice)
 b(s*7,4,10,1,2,3,gold)
 b(s*8,-1,1,1,1,6,ink)
 b(s*7,-2,7,2,1,6,red)
 b(s*2,1,-8,1,1,5,red)
 }
 })
}
for(let i=0;i<11;i++){
 let o=group(flag);boat(o)
 for(let s of sides)ray(o,aqua,1).set(V(s*6,0,14),V(s*6,0,36),3.4,1.3)
 shuttles.push(o)
}


function escort(x,y,z,vanguard){
 let o=group(fleet,x,y,z),R={o,vanguard,pos:o.position.clone(),id:escorts.length,barrels:[],ports:[],covers:[]}
 escorts.push(R)
 build(o,b=>{
 if(!vanguard){
 shell(b,[[-85,0,9,7,1],[-42,0,23,15,0],[21,0,33,22,0],[77,0,20,15,1]],blue,4)
 shell(b,[[-62,0,6,3,12],[0,0,17,7,18],[44,0,20,8,18],[74,0,13,5,13]],ice,4)
 b(0,25,22,17,9,41,ink);b(0,31,27,11,4,25,white);b(0,29,0,12,2,2,cyan);fin(b,0,32,32,16)
 turbine(b,0,0,75,12,o)
 for(let s of sides){
 shell(b,[[-93,11,4,4,1],[-57,18,8,9,2],[5,23,11,15,0],[46,26,10,13,0]],white,3,s,true)
 shell(b,[[-42,26,4,6,0],[11,40,15,16,0],[57,45,12,14,1],[76,43,9,11,1]],ink,4,s)
 shell(b,[[-40,27,4,2,6],[7,44,12,5,12],[40,47,11,7,11],[63,44,11,5,9]],white,3,s)
 shell(b,[[-32,25,6,3,-8],[20,43,13,6,-13],[66,44,9,4,-10]],ice,4,s)
 for(let k=0;k<4;k++){
 b(s*(19+k),12+k,-51+k*5,13,3,4,k===1?red:ice)
 b(s*49,15,44+k*5,11,6,3,k===1?gold:steel)
 b(s*20,16,6+k*9,9,5,6,blue)
 }
 b(s*43,18,17,20,3,9,red);b(s*55,0,30,6,10,43,steel);windows(b,58*s,0,31,7,5,s)
 for(let j=0;j<4;j++)b(s*32,0,25+j*12,13,19,7,steel)
 turbine(b,43*s,1,72,8,o)
 R.barrels.push(turret(o,s*25,14,-25,true),turret(o,s*44,18,38,true))
 }
 }else{
 shell(b,[[-106,0,4,3,0],[-57,0,11,7,0],[21,0,17,13,1],[91,0,9,8,0]],ink,4)
 shell(b,[[-102,0,4,2,4],[-26,0,11,4,9],[45,0,13,4,14],[81,0,7,3,11]],white,4)
 b(0,17,27,8,5,34,blue);b(0,20,28,6,2,22,red)
 for(let s of sides){
 shell(b,[[-84,6,2,3,-2],[0,14,6,6,-4],[80,11,6,6,-4]],ice,4,s,true)
 shell(b,[[-42,12,5,3,1],[27,40,22,6,0],[60,52,14,4,0],[76,57,9,3,0]],steel,3,s)
 for(let j=0;j<11;j++){
 b(s*(17+j*4),6,1+j*6,6,4,33,j===7?red:ice)
 b(s*(18+j*4),-5,3+j*6,6,4,22,white)
 }
 b(s*44,6,13,31,13,63,ink)
 b(s*44,2,11,33,5,68,white)
 for(let j=0;j<4;j++){
 let x=s*(32+j*8),z=-19+j*4
 b(x,11,z+29,7,8,43,black)
 for(let l of sides){
 b(x+3*l,12,z+5,1,7,14,steel)
 b(x+3*l,14,z+2,1,1,8,cyan)
 }
 b(x,9,z+4,6,1,16,blue)
 b(x,12,z+7,5,5,2,ink);b(x,12,z+6,3,3,1,warm)
 let cap=build(o,b=>{
 b(0,0,0,4,2,21,j===3?red:white)
 b(0,1,2,2,1,6,gold)
 b(0,0,-10,5,2,2,steel)
 },x,16,z+9)
 R.covers.push({cap,z:z+9})
 b(x,16,z+28,5,2,18,j===3?red:ice);b(x,13,z+43,7,7,9,steel);b(x,16,z+43,3,2,6,ink);b(x,18,z+43,1,1,3,warm)
 R.ports.push(V(x,12,z+1))
 }
 for(let j=0;j<5;j++)b(s*56,10,38+j*5,7,4,3,j%2?ice:steel)
 b(s*62,4,32,6,10,69,red);b(s*65,4,30,1,2,54,cyan)
 turbine(b,s*13,0,84,7,o)
 }
 }
 })
 return R
}
for(let s of sides){
 for(let [x,y,z] of [[338,54,200],[365,-117,-232],[292,134,563],[480,-92,643],[621,102,416],[420,13,942],[704,-184,864],[840,183,1115],[537,-254,1372],[197,-149,857]])escort(s*x,y*(s>0?1:.8),z+s*34,false)
 for(let [x,y,z] of [[392,299,-504],[521,-58,-739],[782,132,-425],[933,-192,-182],[1175,67,193],[660,-220,-1060],[1182,318,-662],[1370,-217,822]])escort(s*x,y,z+s*48,true)
}
let shieldGeo=new T.SphereGeometry(1,86,48)
function bubble(o,dim,delay){
 let m=shader(`
 varying vec3 v,n,eye;
 void main(){v=position;n=normalMatrix*normal;vec4 p=modelViewMatrix*vec4(position,1.);eye=-p.xyz;gl_Position=projectionMatrix*p;}`,`
 varying vec3 v,n,eye;uniform float age,time;
 void main(){
 float rim=1.-abs(dot(normalize(n),normalize(eye)));
 float wave=v.z+1.-age*1.14;
 float a=atan(v.y,v.x);
 float grid=cos(28.*a+v.z*4.);
 float phase=v.z*33.-time*3.+.7*sin(a*12.+time);
 float ripple=pow(.5+.5*cos(phase),12.);
 float arc=exp(-abs(wave)*18.);
 float line=smoothstep(.988,1.,grid);
 float b=.005+.42*pow(rim,3.)+.78*pow(rim,14.)+.073*ripple+.046*line+1.28*arc;
 float rib=abs(fract(v.z*5.5-time*.48+.06*sin(12.*a))-.5);
 float stripe=1.-smoothstep(.012,.021+min(.1,fwidth(rib)),rib);
 b+=.096*stripe*smoothstep(-.1,.8,cos(8.*a+time*.72))+pow(rim,3.)*.18*sin(v.z*14.-time*3.);
 b*=1.-smoothstep(0.,.18,wave);
 b*=1.-smoothstep(10.,14.,age);
 gl_FragColor=vec4(b*mix(vec3(.05,.42,1.),vec3(.1,1.,1.5),arc+rim*.42),1.);
 }`,{age:uniform(0),time:U.time},add)
 let q=fx(o,shieldGeo,m)
 return t=>{
 let age=t-delay
 q.visible=age>0&&age<15
 m.uniforms.age.value=age
 q.scale.set(...dim).multiplyScalar(.71+.29*smooth(0,1.82,age))
 }
}
let shields=[bubble(flag,[343,252,700],68.06),...escorts.map(({o,id,vanguard,pos})=>bubble(o,vanguard?[87,44,139]:[76,58,126],68.26+(pos.z+1000)*.00116+(id%4)*.14))]
export function move(t){
 gallery.visible=t<16||t>=27
 for(let g of guns)g.rotation.set(0,0,0)
 let time=t<10?t+80:t,open=smooth(45.3,52,t)-smooth(68,78,t),boost=smooth(72.5,76.6,time)-smooth(79,84,time)
 U.boost.value=boost;U.shield.value=smooth(67.8,69.5,time)-smooth(78,83,time)
 shields.forEach(f=>f(time))
 for(let {o,id,pos,barrels,covers} of escorts){
 covers.forEach(({cap,z},i)=>cap.position.z=z+(id===29?18*(smooth(61.52+i*.225,61.84+i*.225,t)-smooth(64.26,65.6,t)):0))
 let a=t*PI/20+id*41.72
 o.position.copy(pos)
 o.position.x*=1+open*.18
 o.position.y+=sin(a)*12+open*pos.y*.21
 o.position.z+=cos(2*a)*19+boost*sin(id)*54+119*(smooth(71.4,74.65,time)-smooth(74.65+pos.z*.0008,77.65+pos.z*.0008,time))
 o.rotation.set(.018*cos(a),.022*sin(a),.032*sin(a*2))
 let slew=smooth(54,58,t)-smooth(61.3,65,t)
 barrels.forEach(g=>{g.rotation.y=-.24*Math.sign(pos.x)*slew;g.rotation.x=.08*slew})
 }
 jets.forEach(({p,o,r,g,parent},i)=>{
 let k=(.85+.095*sin(PI*t*2+i)+.045*sin(i+t*PI*4)),f=(smooth(73.9+parent.position.z*.0011,76.8+parent.position.z*.0011,time)-smooth(79,84,time))*(1+.14*sin(i))
 o.set(p,p.clone().add(V(0,0,r*(5.55+f*11.2)*k)),r*(1.16+.31*f),.72+.56*f)
 g.k.value=(.37+.48*f)*k
 })
 for(let i=0;i<shuttles.length;i++){
 let leg=t>=68||t<5?time-68:t>=46?t-46:t>=16?t-16:t-5
 let o=shuttles[i],a=leg*54+i*51
 if(i<6){
 o.position.set(132+i*17+sin(a*.008)*17,136+i*5+cos(a*.012)*18-73*smooth(460,780,a),568-a)
 o.rotation.set(.032*sin(a*.02),.08*cos(a*.011),.23*sin(a*.013))
 if(i<2&&t>=5&&t<16){
 let d=t-5
 o.position.set(180+86*(1-smooth(0,2.55,d))+i*(26*smooth(.24,1.05,d)-6),58+i*21+sin(d*2+i)*14,242-128*d+i*57)
 o.rotation.set(.08*cos(d*2+i),.23*(1-smooth(.5,2.55,d)),-.34*sin(1.63*d+i))
 }
 }else{
 let d=leg*51+(i-6)*106+36
 let back=i%2===0
 if(back)d=1120-d
 let ang=smooth(95,270,d)*PI/2
 o.position.set(69+min(230,d*.82),back?-14:-20,back?53+max(0,d-146)*.78:8-max(0,d-146)*.78)
 o.rotation.set(0,back?PI/2+ang:-PI/2+ang,.25*sin(ang*2))
 o.visible=d>0&&d<1190
 if(t>=16&&t<27)o.visible=false
 }
 }
 fleet.updateMatrixWorld()
}

// Luminous ejecta from the layered engine throats.
function exhaust(){
 let g=new T.BufferGeometry(),p=[],a=[]
 for(let {p:v,r,parent} of jets)if(parent===flag){
 for(let j=0;j<r*6;j++){
 p.push(v.x,v.y,v.z);a.push(j*2.399,r,(j*.3873)%1,(j*.7517)%1)
 }
 }
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('info',new T.Float32BufferAttribute(a,4))
 let m=shader(`
 attribute vec4 info;
 varying vec3 c;
 uniform float boost,time;
 void main(){
 float t=fract(info.z+time*(.81+.73*info.w));
 float rad=info.y*(.62+t*info.w*.87);
 vec3 offset=vec3(rad*cos(info.x),.71*rad*sin(info.x),info.y*(.26+t*(4.+boost*9.6)));
 vec4 p=modelViewMatrix*vec4(position+offset,1.);
 gl_Position=projectionMatrix*p;
 gl_PointSize=clamp(1980./(-p.z),1.1,5.);
 c=vec3(.14,.72,1.1)*(1.-t)*(1.1+boost*2.)*(.17+info.w);
 }`,`varying vec3 c;void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(c*exp(-dot(q,q)*10.),1.);}`,U,add)
 let o=new T.Points(g,m);o.frustumCulled=false;o.layers.set(1);flag.add(o)
}
exhaust()
