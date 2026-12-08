import * as THREE from './three.module.js';

// Sunlight enters the model from the same azimuth as its afternoon key light.
// Projecting every sample along that direction makes a patch on the roof, its
// passage over a mast, and the illumination at quayside parts of one moving field.
export const sunshowerField = `
uniform float showerTime;
uniform float showerCloudCover;
vec2 showerGround(vec3 p) {
  return p.xz + p.y * vec2(.62963, -.55556);
}
float showerShade(vec2 p) {
  float phase = mod(showerTime, 84.0);
  float gate = smoothstep(31.0, 35.1, phase) * (1.0 - smoothstep(47.2, 52.4, phase));
  float along = p.y + .29*p.x;
  float edge = -16.3 + (phase - 32.6)*2.45 + 1.73*sin(p.x*.246+.2) + .46*sin(p.x*.67+p.y*.084);
  float q = (along-edge)*.192;
  float wisp = exp(-q*q) * (.87 + .10*sin(p.x*.33-.8) + .03*cos(p.y*.72+p.x*.37));
  // The ordinary thin veil is deliberately much weaker than the passing cloud.
  float thin = .016 + .020*(.5+.5*sin(p.x*.21+p.y*.16-showerTime*.101));
  return clamp(thin + gate*wisp*(.48+.49*showerCloudCover),0.,1.);
}
// The transverse direction is nearly perpendicular to the sun in the
// isometric composition. The long dimension runs through, not across, the
// viewer's line of sight, so individual streaks remain clear at model scale.
vec2 showerCoordinates(vec2 p) {
  vec2 drift=vec2(.31*sin(showerTime*.071),.19*sin(showerTime*.091+.7));
  vec2 q=p-vec2(3.18,-3.32)-drift;
  return vec2(dot(q,vec2(.736,-.677)),dot(q,vec2(.677,.736)));
}
float showerAperture(vec2 p) {
  vec2 q=showerCoordinates(p);
  float x=q.x+.075*sin(q.y*.71+showerTime*.08);
  float main=(x+.04)/(.61+.076*sin(q.y*.53+.27));
  float edge=(x+1.31)/.265;
  float fine=(x-.61)/.158;
  float longBand=exp(-.063*q.y*q.y);
  return longBand*(.87*exp(-main*main)+.49*exp(-edge*edge)+.17*exp(-fine*fine));
}
float showerSunPatch(vec2 p) {
  vec2 q=showerCoordinates(p);
  float foot=exp(-q.x*q.x*.31-q.y*q.y*.029);
  vec2 roof=p-vec2(5.65,-9.12);
  float slope=dot(roof,vec2(.755,-.655))+.24*sin(roof.x*.53+showerTime*.043);
  float shoulder=exp(-.37*slope*slope-.032*dot(roof,roof));
  return clamp(.74*showerAperture(p)+foot*.54+shoulder*.58,0.,1.38);
}
`;

function lightOpaqueMaterials(scene,uniforms) {
  const materials = new Set();
  scene.traverse(o => {
    if(!o.isMesh) return;
    for(const m of Array.isArray(o.material)?o.material:[o.material])
      if(m?.isMeshStandardMaterial && !m.transparent) materials.add(m);
  });
  for(const m of materials){
    // Preserve earlier material-specific water stains, weathering, normal maps,
    // and foliage vertex deformation. The original cache key distinguishes them.
    const before=m.onBeforeCompile, cacheKey=m.customProgramCacheKey();
    m.onBeforeCompile=function(shader,renderer){
      before.call(this,shader,renderer);
      if(!shader.vertexShader.includes('#include <worldpos_vertex>') ||
         !shader.fragmentShader.includes('#include <lights_fragment_end>')) return;
      shader.uniforms.showerTime=uniforms.showerTime;
      shader.uniforms.showerCloudCover=uniforms.showerCloudCover;
      shader.vertexShader='varying vec3 vShowerPosition;\n'+shader.vertexShader.replace(
        '#include <worldpos_vertex>',`#include <worldpos_vertex>
        vec4 showerWorld = vec4(transformed,1.0);
        #ifdef USE_BATCHING
          showerWorld = batchingMatrix * showerWorld;
        #endif
        #ifdef USE_INSTANCING
          showerWorld = instanceMatrix * showerWorld;
        #endif
        vShowerPosition=(modelMatrix*showerWorld).xyz;`);
      shader.fragmentShader='varying vec3 vShowerPosition;\n'+sunshowerField+shader.fragmentShader.replace(
        '#include <lights_fragment_end>',`#include <lights_fragment_end>
        vec2 sunnyFoot = showerGround(vShowerPosition);
        float sunnyAir = smoothstep(-.5,.4,vShowerPosition.y);
        float veil = showerShade(sunnyFoot)*sunnyAir;
        float opening = showerSunPatch(sunnyFoot)*(1.-veil)*(1.-showerCloudCover*.68)*sunnyAir;
        vec3 sunlight = mix(vec3(.979,.991,1.008), vec3(.41,.54,.73), veil)
                      + opening*vec3(.61,.286,-.086);
        reflectedLight.directDiffuse *= sunlight;
        reflectedLight.directSpecular *= sunlight*(1.+opening*.47);
        // Trace a ray back up to the co-op's high glazed transom. Only the
        // gaps between its actual eight mullions paint the wet slab and tools.
        // This preserves their albedo, while the paper labels remain readable.
        vec3 roomP=vShowerPosition;
        if(roomP.x > -7.38 && roomP.x < -.87 && roomP.z > -9.50 &&
           roomP.z < -5.02 && roomP.y > 1.32 && roomP.y < 4.86){
          float rise=(-5.00-roomP.z)/.55556;
          vec2 windowHit=vec2(roomP.x-.62963*rise,roomP.y+rise);
          float openingY=smoothstep(4.41,4.55,windowHit.y)*(1.-smoothstep(4.83,4.97,windowHit.y));
          float openingX=smoothstep(-7.24,-7.03,windowHit.x)*(1.-smoothstep(-2.40,-2.15,windowHit.x));
          float paneDistance=abs(fract((windowHit.x+7.435)/.829+.5)-.5)*.829;
          float sunlit=openingX*openingY*smoothstep(.016,.081,paneDistance);
          vec3 worldN=inverseTransformDirection(normal,viewMatrix);
          float facing=max(0.,dot(worldN,normalize(vec3(-.62963,1.,.55556))));
          float passage=sunlit*(.09+.91*facing)*(1.-.79*showerCloudCover);
          reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.68,.421,.133)*passage;
        }
        `);
    };
    m.customProgramCacheKey=()=>cacheKey+'|sunshower-aperture-4';
    m.needsUpdate=true;
  }
}

function rainlitAir(scene,uniforms){
  // Sample the illuminated air using view-aligned slices. Fragments behind
  // a roof, mast or hull fail the normal scene depth test. No opaque cone,
  // camera-facing streak sprite, or screen-space overlay defines its outline.
  const layers=32,geo=new THREE.InstancedBufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  const depth=[];for(let i=0;i<layers;i++) depth.push((i+.5)/layers);
  geo.setAttribute('showerSlice',new THREE.InstancedBufferAttribute(new Float32Array(depth),1));
  geo.instanceCount=layers;
  const m=new THREE.ShaderMaterial({
    uniforms, transparent:true, depthTest:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader:`
      attribute float showerSlice;
      varying vec3 airPosition;
      varying float stepLength;
      // Projection of the beam's enclosing parallelepiped on a view axis.
      float halfExtent(vec3 axis) {
        return abs(dot(axis, vec3(-3.62,5.75,3.19))) +
               abs(dot(axis, vec3(1.64,0.,-1.51))) +
               abs(dot(axis, vec3(4.43,0.,4.82)));
      }
      void main(){
        vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
        vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        vec3 back=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
        float halfDepth=halfExtent(back);
        stepLength=2.*halfDepth/32.;
        vec3 centre=vec3(-.44,5.75,-.13);
        airPosition=centre+right*(position.x*halfExtent(right))
                          +up*(position.y*halfExtent(up))
                          +back*((showerSlice*2.-1.)*halfDepth);
        gl_Position=projectionMatrix*viewMatrix*vec4(airPosition,1.);
      }
    `,
    fragmentShader:sunshowerField+`
      uniform float showerRain, showerViewAttenuation;
      varying vec3 airPosition;
      varying float stepLength;
      float interior(vec2 d,float height){
        return (1.-smoothstep(-.06,.16,max(d.x,d.y)))*(1.-smoothstep(height-.30,height+.16,airPosition.y));
      }
      void main(){
        float h=airPosition.y;
        if(h<.045 || h>11.45) discard;
        vec2 ground=showerGround(airPosition);
        float aperture=showerAperture(ground);
        if(aperture<.013) discard;
        // More scattering in the rain below the eaves than in dry upper air.
        // Stagger the upper fade to avoid a single uniform cutoff.
        vec2 apertureUV=showerCoordinates(ground);
        float taper=1.-smoothstep(5.70,11.40+.48*sin(apertureUV.y*.78),h);
        float vertical=smoothstep(.045,.97,h)*taper;
        float shelter=max(interior(abs(airPosition.xz-vec2(3.07,-7.45))-vec2(2.65,2.),4.55),
                          interior(abs(airPosition.xz-vec2(-4.12,-7.27))-vec2(3.37,2.32),5.95));
        float rain=showerRain, veil=showerShade(ground);
        float softness=.89+.075*sin(h*.91+ground.x*.35+showerTime*.37)
                           +.045*sin(h*.38-ground.y*.70-showerTime*.22);
        float optical=stepLength*.138*aperture*vertical*softness*showerViewAttenuation*(1.-shelter)*
                      (1.-veil*.83)*(1.-showerCloudCover*.79)*(.66+.34*rain);
        optical*=smoothstep(.22,1.30,length(cameraPosition-airPosition));
        float alpha=1.-exp(-optical);
        if(alpha<.00012) discard;
        gl_FragColor=vec4(vec3(1.12,.887,.423),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  m.forceSinglePass=true;
  const o=new THREE.Mesh(geo,m);o.name='云隙里被照亮的细雨';o.castShadow=false;o.receiveShadow=false;o.frustumCulled=false;o.renderOrder=3;
  o.raycast=()=>{};scene.add(o);
}
const installed=new WeakMap();
export function buildSunshower(scene) {
  if(installed.has(scene)) return installed.get(scene);
  const uniforms={showerTime:{value:0},showerRain:{value:.66},showerViewAttenuation:{value:1},showerCloudCover:{value:0}};
  lightOpaqueMaterials(scene,uniforms);
  rainlitAir(scene,uniforms);
  function updateSunshower(t,state,cam){
    uniforms.showerTime.value=t;
    uniforms.showerRain.value=state.rain;
    uniforms.showerViewAttenuation.value=cam?.isOrthographicCamera
      ? Math.max(.46,1/Math.sqrt(Math.max(1,cam.zoom)))
      : .87;
    uniforms.showerCloudCover.value=state.cloud(.8,-2.5);
  }
  installed.set(scene,updateSunshower);
  return updateSunshower;
}

