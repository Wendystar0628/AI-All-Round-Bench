import {openingGullAt} from './gullFlight.js';
// A rain shower, a startled gull, a dock cat and an outgoing boat share one sixty-second clock.
// Coordinates are in harbour space. The same time selects the same photograph at every frame rate.
const mix = (a,b,f) => a + (b-a)*f;
const clamp = (u) => Math.max(0,Math.min(1,u));
const ramp = (a,b,t) => {const u=clamp((t-a)/(b-a));return u*u*(3-2*u);};
function travel(a,b,t) {
  const u=clamp((t-a)/(b-a));
  return .37*u+.63*u*u*(3-2*u);
}
function interpolateVector(out,a,b,f) {
  out.set(mix(a[0],b[0],f),mix(a[1],b[1],f),mix(a[2],b[2],f));
}
// Supported moves are short tracks and restrained changes of framing. The gull,
// cat, silver school and departure have their own blocking because the subjects move independently.
const shots=[
  // Opening. Keep the cedar roof ridge and the lower brass rim in the same frame.
  [0,5.25, [24.2,26.3,47.3],[20.4,24.2,45.5], [0,.83,.28],[-.25,.82,.18],30.8,30.0],
  // Looking back along the net while the sea breeze raises the pennants.
  [11.35,15.55, [-15.29,3.94,.31],[-14.99,3.64,.91], [-10.65,3.16,2.52],[-10.52,3.11,2.77],52.8,52.3],
  // Brief still life from the land side. The harbour is behind the school cases.
  [15.55,18.8, [-11.88,2.60,10.33],[-11.38,2.44,10.10], [-8.55,1.55,8.22],[-8.27,1.57,8.38],40,40],
  // The last ferry time, a worn bench and the tea corner occupy separate depths.
  [24.35,27.45, [1.34,2.60,-6.37],[2.51,2.46,-7.23], [3.32,2.52,-8.97],[4.22,2.47,-8.93],53,54],
  // Rain eases over the inlet. The white of the lighthouse leads up to the arc of colour.
  [27.45,30.65, [4.93,2.48,11.92],[5.48,2.62,11.33], [5.41,3.64,-7.63],[5.94,3.76,-7.58],50.4,49.5],
  // Approach the wheelhouse through the open aft entrance between the window mullions.
  [30.65,33.9, [1.21,1.59,-1.53],[2.24,1.48,-1.86], [3.99,1.11,-2.50],[4.04,1.10,-2.45],37,42],
  // A moment with the lantern as the sun slips behind a cloud.
  [38.4,41.3, [7.61,6.87,5.96],[8.05,6.77,5.12], [9.84,5.83,1.03],[9.90,5.94,.85],38,37],
  // Last postcard. A long-lens, nearly static harbour after the boat has gone by.
  [56.65,60.01, [18.63,26.37,45.12],[18.96,26.98,46.13], [-.04,.85,.32],[-.05,.91,.27],31.3,31.0]
];
function perch(t,film,focus){
  const bird=openingGullAt(t);
  const follow=ramp(.20,1.82,bird.age), pull=ramp(.52,3.84,bird.age);
  // Hold the bollard through the push-off. Pan only after the bird crosses the frame.
  const coast=ramp(2.15,4.18,bird.age);
  const previous=openingGullAt(t-.34-.44*coast), next=openingGullAt(t+.48);
  const lead=follow*(.65-.24*coast);
  focus.set(
    mix(8.49,previous.x+(next.x-bird.x)*lead+.34,follow),
    mix(1.885,previous.y+.12+.13*previous.rest,follow*.80),
    mix(-4.14,previous.z+(next.z-bird.z)*lead+.13,follow)
  );
  // A low, short pullback widens the view while the bird supplies almost all of the climb.
  film.position.set(mix(7.1,6.28,pull),mix(2.73,3.05,pull),mix(-1.22,-5.17,pull));
  film.fov=mix(32.3,34.1,pull);
  return ramp(6.78,9.42,t);
}
function catAtSlip(t,film,focus){
  const u=travel(18.8,24.35,t),step=ramp(22.9,29.3,t);
  // The first part of this move holds still with the cat; only the final beat follows its first steps.
  const az=mix(-.30,.73,u),r=mix(2.83,2.34,u);
  film.position.set(-9.36+Math.sin(az)*r+.38*step,mix(2.23,2.10,u),12.30+Math.cos(az)*r-.16*step);
  focus.set(-9.38+step*4.02,1.84+step*.05,12.23-step*.75);
  film.fov=mix(32.3,30.0,u);
  return .84+.16*u;
}
function warehouse(t,film,focus){
  // Start at ice level and lift to the fish scales and auction board in one move.
  const dolly=travel(33.9,38.4,t),lift=ramp(34.86,37.72,t);
  interpolateVector(film.position,[-6.04,2.22,-5.18],[-6.38,2.47,-5.91],dolly);
  interpolateVector(focus,[-6.59,1.64,-5.91],[-4.52,2.31,-7.96],lift);
  film.fov=mix(40.0,53,lift);
}

function shoal(t,film,focus){
  // Alongside the silver school, with the sunken anchor chain closer to the lens.
  const u=travel(41.3,47.15,t),a=1.72+.244*(t-46);
  const x=4.46+1.61*Math.cos(a),z=8.43+.89*Math.sin(a);
  const entry=1-ramp(41.60,44.18,t);
  focus.set(mix(x-.04,5.76,entry*.83),mix(-1.10,-1.53,entry),mix(z-.055,10.59,entry*.91));
  film.position.set(x+mix(.90,1.64,entry),mix(-.035,-.13,u),z+mix(2.24,3.86,entry));
  film.fov=mix(39.2,47.0,entry);
  return .20+.80*ramp(42.90,44.39,t);
}
function boatPass(t,film,focus,shipAt){
  const b=shipAt(t);
  if(t<52.25){
    // Shore-side observer at the bend. The hull crosses the frame before the camera follows it.
    const u=travel(47.15,52.25,t);
    const lag=shipAt(t-.56);
    film.position.set(mix(9.12,10.43,u),mix(2.45,3.33,u),mix(5.83,7.82,u));
    focus.set(mix(b.x,lag.x,.63),.97,mix(b.z,lag.z,.63));
    film.fov=mix(39.0,43.2,u);
  }else{
    // Over the seaward shoulder, with enough space behind the transom for the broken double wake.
    const u=travel(52.25,56.65,t),tail=shipAt(t-2.38);
    film.position.set(b.x+mix(-3.70,-4.56,u),mix(6.65,8.77,u),b.z+mix(7.43,9.15,u));
    focus.set(mix(b.x,tail.x,.83),.47,mix(b.z,tail.z,.83));
    film.fov=mix(41.4,43.4,u);
  }
}
export function poseTour(t,film,focus,fleetTourTarget){
  let near;
  if(t>=5.25&&t<11.35)near=perch(t,film,focus);
  else if(t>=18.8&&t<24.35)near=catAtSlip(t,film,focus);
  else if(t>=33.9&&t<38.4)warehouse(t,film,focus);
  else if(t>=41.3&&t<47.15)near=shoal(t,film,focus);
  else if(t>=47.15&&t<56.65)boatPass(t,film,focus,fleetTourTarget);
  else{
    const s=shots.find(q=>t>=q[0]&&t<q[1])||shots[shots.length-1];
    const f=travel(s[0],s[1],t);
    interpolateVector(film.position,s[2],s[3],f);
    interpolateVector(focus,s[4],s[5],f);
    film.fov=mix(s[6],s[7],f);
  }
  // Preserve the frame's horizontal coverage on narrower monitors; widescreen adds breathing space.
  const aspectFloor=t<5.25||t>=56.65?1.59:1.50;
  if(film.aspect<aspectFloor)film.fov=Math.atan(Math.tan(film.fov*Math.PI/360)*aspectFloor/film.aspect)*360/Math.PI;
  film.lookAt(focus);film.updateProjectionMatrix();film.updateMatrixWorld();
  return near??(1-ramp(5.5,13,film.position.distanceTo(focus)));
}

