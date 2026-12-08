// A gull faces +X in model space. These stations trace one flight out over the basin
// and back to the mooring, relative to the feet at the moment the toes leave it.
// time, forward displacement, height above perch, seaward displacement
const route=[
 [0,0,0,0],[.28,.244,.190,.116],[.85,.923,.341,.448],
 [1.65,1.970,.553,1.038],[2.55,3.028,.953,1.832],
 [3.45,3.786,1.398,2.912],[4.30,4.072,1.738,4.123],
 [5.80,3.820,2.157,6.221],[8.2,2.103,2.723,9.075],
 [11.4,-1.602,2.995,11.115],[14.7,-5.197,2.684,10.193],
 [17.9,-6.298,2.209,7.185],[21.4,-5.720,1.787,4.125],
 [23.45,-4.834,1.544,2.375],[25.7,-3.216,1.133,-.259],
 [27.1,-2.516,.967,-.958],[28.25,-1.819,.771,-.883],
 [29.8,-.757,.391,-.359],[30.55,-.160,.122,-.076],[30.90,0,0,0]
];
const last=route.length-1,flightLength=route[last][0];
const slopes=route.map((station,i)=>{
 if(i===0)return [.62,.69,.295];
 if(i===last)return [.19,-.13,.0903];
 return [1,2,3].map(k=>(route[i+1][k]-route[i-1][k])/(route[i+1][0]-route[i-1][0]));
});
const clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
function ramp(a,b,x){
 const f=clamp((x-a)/(b-a),0,1);return f*f*(3-2*f);
}
// Position, speed and acceleration come from the same cubic. The tangent
// determines the beak's heading even in a random-access video export.
function segment(axis,i,u,dt){
 const p=route[i][axis+1],q=route[i+1][axis+1],m=slopes[i][axis]*dt,n=slopes[i+1][axis]*dt;
 const a=2*(p-q)+m+n,b=3*(q-p)-2*m-n;
 return {p:p+u*(m+u*(b+u*a)),v:(m+u*(2*b+3*u*a))/dt,a:(2*b+6*u*a)/(dt*dt)};
}

export const gullPerches=[
 {x:8.10,y:1.655,z:-4.27,first:7.15,period:54,scale:1,vertical:1,turn:0},
 {x:10.92,y:6.10,z:-.15,first:18.7,period:58,scale:.62,vertical:.74,turn:-1.17},
 {x:-1.30,y:.07,z:5.90,first:-13.6,period:49,scale:.66,vertical:.87,turn:1.15}
];

export function gullFlightAge(t,index,offset=0){
 const p=gullPerches[index],elapsed=(t-p.first-offset)%p.period;
 const cycle=elapsed<0?elapsed+p.period:elapsed;
 return cycle<=flightLength?cycle:cycle-p.period;
}
export function perchedGullAt(index,age){
 const perch=gullPerches[index],ca=Math.cos(perch.turn),sa=Math.sin(perch.turn);
 const baseHeading=perch.turn-Math.atan2(.295,.62);
 if(age<=0||age>=flightLength)return {x:perch.x,y:perch.y,z:perch.z,
  heading:baseHeading,rest:1,pitch:0,bank:0,flap:0,age};
 let i=0;while(i<last-1&&age>route[i+1][0])i++;
 const dt=route[i+1][0]-route[i][0],u=(age-route[i][0])/dt;
 const along=segment(0,i,u,dt),up=segment(1,i,u,dt),out=segment(2,i,u,dt);
 const speed=Math.hypot(along.v,out.v);
 const heading=perch.turn-Math.atan2(out.v,along.v);
 const yawRate=(out.v*along.a-along.v*out.a)/Math.max(.01,speed*speed);
 const aerodynamics=ramp(.16,.77,age)*(1-ramp(flightLength-.55,flightLength,age));
 const feet=ramp(flightLength-.52,flightLength,age);
 const rest=Math.max(1-ramp(0,.56,age),feet);
 const bank=clamp(-yawRate*.43,-.25,.25)*aerodynamics;
 const pitch=clamp(Math.atan2(up.v*perch.vertical,speed*perch.scale)*.64,-.20,.24)*aerodynamics;
 const flap=age<2.1?.86:.16+.44*Math.max(0,Math.sin(age*1.55+index*.75))**2;
 return {x:perch.x+perch.scale*(ca*along.p+sa*out.p),y:perch.y+perch.vertical*up.p,
  z:perch.z+perch.scale*(-sa*along.p+ca*out.p),heading,pitch,bank,flap,rest,age};
}
export function openingGullAt(t){
 return perchedGullAt(0,gullFlightAge(t,0));
}

