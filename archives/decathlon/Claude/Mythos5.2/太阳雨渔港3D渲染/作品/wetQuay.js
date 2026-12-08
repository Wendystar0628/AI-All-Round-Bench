import * as T from './three.module.js';

// Both the concrete film and the deeper depressions reflect at the same tidal-quay datum.
const level=1.255;
const target=new T.WebGLRenderTarget(480,320,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true});
const perspective=new T.PerspectiveCamera(),orthographic=new T.OrthographicCamera();
const direction=new T.Vector3(),up=new T.Vector3(),rotation=new T.Matrix4(),oldColor=new T.Color();
const plane=new T.Plane(new T.Vector3(0,1,0),-level-.015),localPlane=new T.Plane(),clip=new T.Vector4(),corner=new T.Vector4();
const previousView=new T.Matrix4(),previousProjection=new T.Matrix4();
let lastTime=-Infinity,lastCamera=null;
export const wetUniforms={
  wetMirror:{value:null},wetPV:{value:new T.Matrix4()},wetTexel:{value:new T.Vector2(1/480,1/320)},
  wetTime:{value:0},wetReady:{value:0},wetAmount:{value:.73}
};
export function reflectWetQuay(scene,renderer,camera,t,exporting=false){
  wetUniforms.wetTime.value=t;
  if(camera.position.y<=level+.025){wetUniforms.wetReady.value=0;lastCamera=null;return;}
  camera.updateMatrixWorld();
  const width=renderer.domElement.width,height=renderer.domElement.height;
  const scale=Math.min(.53,712/width,488/height);
  const w=Math.max(48,Math.round(width*scale)),h=Math.max(32,Math.round(height*scale));
  const resized=target.width!==w||target.height!==h;
  const sameCamera=lastCamera===camera&&previousView.equals(camera.matrixWorld)&&previousProjection.equals(camera.projectionMatrix);
  if(!exporting&&!resized&&sameCamera&&t>=lastTime&&t-lastTime<.12)return;
  if(resized)target.setSize(w,h);
  wetUniforms.wetTexel.value.set(1/w,1/h);
  const reflected=camera.isPerspectiveCamera?perspective:orthographic;
  reflected.copy(camera,false);reflected.position.y=level*2-camera.position.y;
  camera.getWorldDirection(direction);direction.y*=-1;direction.add(reflected.position);
  rotation.extractRotation(camera.matrixWorld);up.set(0,1,0).applyMatrix4(rotation);up.y*=-1;
  reflected.up.copy(up);reflected.lookAt(direction);reflected.updateMatrixWorld();
  // Oblique near clipping discards everything below the apron even in custom shaders.
  localPlane.copy(plane).applyMatrix4(reflected.matrixWorldInverse);
  clip.set(localPlane.normal.x,localPlane.normal.y,localPlane.normal.z,localPlane.constant);
  corner.set(Math.sign(clip.x)||1,Math.sign(clip.y)||1,1,1).applyMatrix4(reflected.projectionMatrixInverse);
  clip.multiplyScalar(2/clip.dot(corner));
  const m=reflected.projectionMatrix.elements;
  m[2]=clip.x-m[3];m[6]=clip.y-m[7];m[10]=clip.z-m[11];m[14]=clip.w-m[15];
  reflected.projectionMatrixInverse.copy(reflected.projectionMatrix).invert();
  wetUniforms.wetPV.value.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse);
  const previous=renderer.getRenderTarget(),shadowUpdate=renderer.shadowMap.autoUpdate,alpha=renderer.getClearAlpha(),background=scene.background;
  renderer.getClearColor(oldColor);
  const hidden=[];
  for(const item of scene.children){
    if(item.visible&&(item.name==='Littoral water'||item.name==='Through the sea glass'||item.name==='Ground shadow'||item.isPoints)){
      item.visible=false;hidden.push(item);
    }
  }
  wetUniforms.wetMirror.value=null;wetUniforms.wetReady.value=0;
  try{
    scene.background=null;renderer.shadowMap.autoUpdate=exporting && shadowUpdate;
    renderer.setRenderTarget(target);renderer.setClearColor(0,0);
    renderer.state.buffers.depth.setMask(true);renderer.state.buffers.color.setMask(true);
    renderer.clear();renderer.render(scene,reflected);
  }finally{
    renderer.setRenderTarget(previous);renderer.setClearColor(oldColor,alpha);renderer.shadowMap.autoUpdate=shadowUpdate;scene.background=background;
    for(const item of hidden)item.visible=true;
  }
  wetUniforms.wetMirror.value=target.texture;wetUniforms.wetReady.value=1;
  lastTime=t;lastCamera=camera;previousView.copy(camera.matrixWorld);previousProjection.copy(camera.projectionMatrix);
}

// A capillary wave changes the reflected image's direction at its crest. The envelope
// dies before reaching its cell boundary, so there is no visible grid in the rain.
export const wetReflectionGLSL=`
 uniform sampler2D wetMirror;uniform mat4 wetPV;uniform vec2 wetTexel;uniform float wetReady,wetTime,wetAmount;
 float wetHash(vec2 p){return fract(sin(dot(p,vec2(32.21,75.31)))*17543.41);}
 vec3 wetDrop(vec2 p,float offset){
   vec2 id=floor(p),fp=fract(p);float phase=wetHash(id+offset),rate=.57+.44*wetHash(id+3.5);
   float cycle=wetTime*rate+phase*8.;float turn=floor(cycle);
   vec2 c=vec2(wetHash(id+turn+11.),wetHash(id+turn+22.))*.30+.35;
   vec2 v=fp-c;float r=length(v),age=fract(cycle),rad=.011+.31*age;
   float width=max(.012,min(.065,fwidth(r)*.94));
   float crest=exp(-pow((r-rad)/width,2.))-.59*exp(-pow((r-rad*.76)/width,2.));
   crest*=smoothstep(.016,.13,age)*(1.-smoothstep(.39,.98,age));
   crest*=smoothstep(.025,.22,wetAmount-.55*wetHash(id+turn+.71));
   return vec3(v/max(r,.006)*crest,crest);
 }
 vec3 wetRain(vec2 p){
   return wetDrop(p*1.14,1.)+.57*wetDrop(p*.83+vec2(3.23,-.47),7.2);
 }
 vec3 wetImage(vec3 world,vec2 ripple,float blur){
   vec4 projected=wetPV*vec4(world.x,1.255,world.z,1.);
   vec2 uv=projected.xy/max(.01,projected.w)*.5+.5;
   float glancing=1.-abs(normalize(cameraPosition-world).y);
   float skyBand=clamp(.5+.57*uv.y,0.,1.);
   vec3 sky=mix(vec3(.315,.396,.415),vec3(.58,.66,.62),skyBand);
   float fleck=sin(world.x*8.+world.z*4.+wetTime*.71)*sin(world.z*9.-wetTime*.61);
   uv+=wetTexel*(ripple*(2.8+6.4*glancing)+vec2(fleck*.43,fleck*.27));
   if(wetReady<.5||projected.w<0.||any(lessThan(uv,vec2(.002)))||any(greaterThan(uv,vec2(.998))))return sky;
   vec2 dx=wetTexel*blur;
   vec4 s=texture2D(wetMirror,uv)*.48;
   s+=texture2D(wetMirror,uv+dx*vec2(1.,.46))*.19+texture2D(wetMirror,uv-dx*vec2(1.,.46))*.19;
   s+=texture2D(wetMirror,uv+dx*vec2(-.55,.9))*.07+texture2D(wetMirror,uv-dx*vec2(-.55,.9))*.07;
   vec3 reflected=sky*(1.-s.a)+s.rgb;
   float l=dot(reflected,vec3(.22,.67,.11));
   reflected*=min(1.,(.64+.095*max(0.,l-.65))/max(.001,l));
   return mix(reflected,vec3(dot(reflected,vec3(.24,.65,.11))),.14);
 }
`;

