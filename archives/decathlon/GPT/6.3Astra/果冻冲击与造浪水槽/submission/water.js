const nx=96,ny=48,nz=28,N=nx*ny*nz,step=1/90
const bubbleSlots=4096, extra=bubbleSlots*32, ballsBytes=48*64
let gpu,initializing
export function setup(){
 return initializing??=createSolver()
}
async function createSolver(){
 if(gpu)return gpu
 const adapter=await navigator.gpu.requestAdapter()
 const dev=await adapter.requestDevice()
 const mod=dev.createShaderModule({code:await(await fetch(new URL('water.wgsl',import.meta.url),{cache:'no-cache'})).text()})
 const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type=='error')
 if(errors.length)throw new Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'))
 const initial=[]
 for(let i=6;i<nx*2;i++)for(let z=0;z<nz*2;z++){
   let x=i*.5+.25
   for(let y=.25;y<18;y+=.5)if(y>=bed(x))initial.push(x,y,z*.5+.25,0,0,0,0,0)
 }
 const num=initial.length/8,bytes=num*16
 const U=GPUBufferUsage,layout=dev.createBindGroupLayout({entries:Array.from({length:8},(_,binding)=>({binding,visibility:GPUShaderStage.COMPUTE,buffer:binding==7?{type:'uniform',hasDynamicOffset:true}:{type:'storage'}}))})
 const pipelineLayout=dev.createPipelineLayout({bindGroupLayouts:[layout]})
 const buffers=[bytes*2,N*32,N*48,N*4,N*4,ballsBytes,bytes*2+extra,256*60].map((size,i)=>dev.createBuffer({size,usage:U.COPY_DST|U.COPY_SRC|(i==7?U.UNIFORM:U.STORAGE)}))
 const read=dev.createBuffer({size:bytes*2+extra+ballsBytes*2,usage:U.MAP_READ|U.COPY_DST})
 const group=dev.createBindGroup({layout,entries:buffers.map((buffer,binding)=>({binding,resource:{buffer,size:binding==7?48:buffer.size}}))})
 const pipes={}
 await Promise.all(['deposit','normalizeGrid','divergence','relaxA','relaxB','project','advect','bodies','entrain'].map(async entryPoint=>pipes[entryPoint]=await dev.createComputePipelineAsync({layout:pipelineLayout,compute:{module:mod,entryPoint}})))
 return gpu={num,bytes,dev,buffers,read,pipes,initial:new Float32Array(initial),group}
}
function bed(x){return Math.min(10,Math.max(0,(x-55)*.37))}
export class Water{
 constructor(params,sound){
   this.params=params;this.sound=sound
   this.lastFoam=-2;this.lastWall=-2;this.foam=0;this.wall=0
   this.balls=[];this.count=0;this.t=0;this.wave=false;this.phase=0;this.piston=3;this.still=0
   const {buffers,dev,num,initial}=gpu
   dev.queue.writeBuffer(buffers[0],0,initial)
   const e=dev.createCommandEncoder()
   e.clearBuffer(buffers[6],num*32,extra)
   e.clearBuffer(buffers[3]);e.clearBuffer(buffers[4]);dev.queue.submit([e.finish()])
   this.bubbles=new Float32Array(bubbleSlots*4)
   this.bubbleHistory=new Float32Array(bubbleSlots*4)
   this.bubbleView=new Float32Array(bubbleSlots*4)
   this.points=new Float32Array(num*4)
   this.previous=new Float32Array(num*4)
   this.sampled=new Float32Array(num*4)
   for(let i=0;i<num;i++){
     this.points[4*i]=(initial[i*8]-48)/8;this.points[4*i+1]=initial[i*8+1]/8;this.points[4*i+2]=(initial[i*8+2]-14)/8
   }
 }
 release(){
   if(this.count>=60)return
   const data=[]
   for(let row=0;row<3;row++)for(let i=0;i<5;i++){
      let kind=(row+i*2)%3
      let x=15+14.8*i+row*1.75+(Math.floor(this.count/15)%2)*5,z=5+9*row
      let y=26+(2-row)*4+kind*2+Math.floor(this.count/30)*6
      this.balls.push({x:x/8-6,y:y/8,z:z/8-1.75,kind,vx:0,vy:-1.4,vz:0,dip:0,spin:0,impact:0,r:.255})
      data.push(x,y,z,kind,0,-1.4,0,0,0,0,this.count++,0)
   }
   gpu.dev.queue.writeBuffer(gpu.buffers[5],(this.count-15)*48,new Float32Array(data))
 }
 // Presentation samples never go back into either solver.
 sample(alpha){
   if(!this.prevBalls||alpha>=1)return this
   const p=this.previous,q=this.points,a=this.sampled
   for(let i=0;i<q.length;i+=4){
     a[i]=p[i]+(q[i]-p[i])*alpha
     a[i+1]=p[i+1]+(q[i+1]-p[i+1])*alpha
     a[i+2]=p[i+2]+(q[i+2]-p[i+2])*alpha
     a[i+3]=p[i+3]>=1.5||q[i+3]>=1.5?(alpha<.5?p[i+3]:q[i+3]):p[i+3]+(q[i+3]-p[i+3])*alpha
   }
   let mix=(x,y)=>x+(y-x)*alpha
   let b=this.prevBalls
   const balls=this.balls.map((v,i)=>{
     let k=i*12
     if(k>=b.length)return v
     return {...v,x:mix(b[k]/8-6,v.x),y:mix(b[k+1]/8,v.y),z:mix(b[k+2]/8-1.75,v.z),
        spin:mix(b[k+8],v.spin),impact:mix(b[k+9],v.impact)}
   })
   for(let i=0;i<this.count*256;i+=4){
     const v=this.bubbles,h=this.bubbleHistory,r=this.bubbleView
     let f=h[i+3]<=0?1:alpha
     for(let j=i;j<i+3;j++)r[j]=h[j]+(v[j]-h[j])*f
     r[i+3]=mix(h[i+3],v[i+3])
   }
   return {points:a,bubbles:this.bubbleView,balls,t:this.t-(1-alpha)*step,piston:mix(this.previousPiston,this.piston)}
 }
 async advance(n,script){
  const {dev,buffers,pipes,read,group,bytes,num}=gpu
  if(n<=0)return
  const ballCount=this.count
  do{
   const e=dev.createCommandEncoder(),batch=Math.min(n,60)
   const uniforms=new Float32Array(64*batch)
   for(let j=0;j<batch;j++){
     if(script)script(this)
     if(n===j+1){
        e.copyBufferToBuffer(buffers[5],0,read,bytes*2+extra+ballsBytes,ballsBytes)
        this.previousPiston=this.piston
     }
     this.t+=step
     let {amp,freq,density}=this.params
     let old=this.piston
     if(this.wave){
       this.still=0;this.phase+=step*freq
       let u=this.phase%1
       let portion=Math.max(.32,amp*freq*.31)
       let stroke=u<portion?u/portion:(1-u)/(1-portion)
       const goal=3+amp*8*(.5-.5*Math.cos(stroke*Math.PI))
       this.piston=old+Math.max(-.54,Math.min(.70,goal-old))
       if(u<=step*freq)this.sound('wave',amp*5)
     }else{
       this.phase=0;this.piston=Math.max(3,old-step*10);this.still+=step
     }
     uniforms.set([this.piston,(this.piston-old)/8/step,step,this.wave?.999:this.still>1?.984:.997,...density,0,0,0,this.t,amp],j*64)
     new Uint32Array(uniforms.buffer,j*256+32,2).set([this.count,num])
     e.clearBuffer(buffers[1])
     let pass=e.beginComputePass()
     pass.setBindGroup(0,group,[j*256])
     function dispatch(name,size=N){pass.setPipeline(pipes[name]);pass.dispatchWorkgroups(Math.ceil(size/128))}
     dispatch('deposit',num);dispatch('normalizeGrid');dispatch('divergence')
     for(let k=0;k<14;k++){dispatch('relaxA');dispatch('relaxB')}
     dispatch('project');dispatch('advect',num);dispatch('bodies',1);if(this.count)dispatch('entrain',this.count*64)
     pass.end()
   }
   if(batch)dev.queue.writeBuffer(buffers[7],0,uniforms)
   n-=batch
   if(n<=0){
     e.copyBufferToBuffer(buffers[6],0,read,0,bytes*2+extra)
     e.copyBufferToBuffer(buffers[5],0,read,bytes*2+extra,ballsBytes)
   }
   dev.queue.submit([e.finish()])
   if(n<=0){
    await read.mapAsync(GPUMapMode.READ)
    const a=new Float32Array(read.getMappedRange())
    this.points.set(a.subarray(0,num*4))
    this.previous.set(a.subarray(num*4,num*8))
    const off=num*8+extra/4
    this.bubbles.set(a.subarray(num*8,num*8+bubbleSlots*4))
    this.bubbleHistory.set(a.subarray(num*8+bubbleSlots*4,off))
    this.prevBalls=a.slice(off+64*12,off+64*12+ballCount*12)
    for(let i=0;i<ballCount;i++){
      const [x,y,z,kind,vx,vy,vz,dip,spin,impact]=a.subarray(off+i*12,off+i*12+10)
      if(impact>1&&impact>(this.balls[i]?.impact||0))this.sound('splash',impact)
      let contact=a[off+i*12+11]
      if(contact>.62&&contact>(this.balls[i].contact||0))this.sound('bead',Math.min(7,contact*2))
      this.balls[i]={x:x/8-6,y:y/8,z:z/8-1.75,kind,vx,vy,vz,dip,spin,impact,contact,r:.255}
    }
    read.unmap()
    // Crest aeration and run-up on the right pane control two separate
    // sound envelopes. No wall impact is assumed from piston timing.
    let foam=0,wall=0
    for(let i=0;i<this.points.length;i+=16){
      if(this.points[i+1]>2.35&&this.points[i+3]>.1)foam++
      if(this.points[i+1]>3.4&&this.points[i]>5.2)wall++
    }
    if(foam>330&&foam>this.foam&&this.t-this.lastFoam>1.6){
      this.sound('surf',Math.min(8,foam*.012));this.lastFoam=this.t
    }
    if(wall>36&&wall>this.wall&&this.t-this.lastWall>1.15){
      this.sound('wall',Math.min(8,3+wall*.024+this.params.amp));this.lastWall=this.t
    }
    this.foam=foam;this.wall=wall
   }
  }while(n>0)
 }
}
