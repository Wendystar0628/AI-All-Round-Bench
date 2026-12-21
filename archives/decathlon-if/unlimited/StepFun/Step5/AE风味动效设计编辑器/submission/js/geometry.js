(function(global){
'use strict';
const G={};
const EPS=1e-7;
G.tri=(positions,normals,regions,a,b,c,n,region=0)=>{positions.push(...a,...b,...c);normals.push(...n,...n,...n);regions.push(region,region,region)};
G.quad=(positions,normals,regions,a,b,c,d,region=0)=>{const n=M.Vec.norm(M.Vec.cross(M.Vec.sub(b,a),M.Vec.sub(c,a)));G.tri(positions,normals,regions,a,b,c,n,region);G.tri(positions,normals,regions,a,c,d,n,region)};

function rdpOpen(points,tol){if(points.length<=2)return points.slice();const first=points[0],last=points[points.length-1];let max=-1,idx=0;const dx=last[0]-first[0],dy=last[1]-first[1],l2=dx*dx+dy*dy;for(let i=1;i<points.length-1;i++){const p=points[i];let d;if(l2<EPS)d=Math.hypot(p[0]-first[0],p[1]-first[1]);else{const t=M.clamp(((p[0]-first[0])*dx+(p[1]-first[1])*dy)/l2,0,1);d=Math.hypot(p[0]-first[0]-t*dx,p[1]-first[1]-t*dy)}if(d>max){max=d;idx=i}}if(max<=tol)return [first,last];return rdpOpen(points.slice(0,idx+1),tol).slice(0,-1).concat(rdpOpen(points.slice(idx),tol))}
G.simplifyClosed=(points,tol=.8)=>{if(points.length<7)return points;let a=0,b=0,max=-1;for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){const d=(points[i][0]-points[j][0])**2+(points[i][1]-points[j][1])**2;if(d>max){max=d;a=i;b=j}}const p1=points.slice(a,b+1),p2=points.slice(b).concat(points.slice(0,a+1));const r1=rdpOpen(p1,tol),r2=rdpOpen(p2,tol);return r1.slice(0,-1).concat(r2.slice(0,-1))};

G.traceMask=(data,w,h,opts={})=>{
  const step=opts.step||2,tol=opts.tolerance||1.15,threshold=opts.threshold===undefined?110:opts.threshold;
  const sw=Math.floor(w/step),sh=Math.floor(h/step),segments=[];
  const filled=(x,y)=>{if(x<0||y<0||x>=w||y>=h)return false;return data[(y*w+x)*4+3]>=threshold};
  const cell=(x,y)=>x>=0&&y>=0&&x<sw&&y<sh&&filled(x*step,y*step);
  for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
    if(!cell(x,y))continue;const x0=x*step,y0=y*step,x1=x0+step,y1=y0+step;
    if(!cell(x,y-1))segments.push([[x0,y0],[x1,y0]]);
    if(!cell(x+1,y))segments.push([[x1,y0],[x1,y1]]);
    if(!cell(x,y+1))segments.push([[x1,y1],[x0,y1]]);
    if(!cell(x-1,y))segments.push([[x0,y1],[x0,y0]]);
  }
  const key=p=>`${Math.round(p[0]*1000)},${Math.round(p[1]*1000)}`;
  const outgoing=new Map();segments.forEach((s,i)=>{const k=key(s[0]);if(!outgoing.has(k))outgoing.set(k,[]);outgoing.get(k).push(i)});
  const used=new Uint8Array(segments.length),loops=[];
  for(let i=0;i<segments.length;i++){if(used[i])continue;used[i]=1;const loop=[segments[i][0],segments[i][1]];let current=segments[i][1],guard=0;while(key(current)!==key(loop[0])&&guard++<segments.length+4){const candidates=(outgoing.get(key(current))||[]).filter(j=>!used[j]);if(!candidates.length)break;const next=candidates[0],s=segments[next];used[next]=1;current=s[1];loop.push(current)}if(loop.length>7&&key(loop[loop.length-1])===key(loop[0]))loop.pop();if(loop.length<5)continue;const simple=G.simplifyClosed(loop,tol);if(simple.length>=4&&Math.abs(M.polyArea(simple))>2)loops.push(simple)}
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step)if(filled(x,y)){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
  if(!isFinite(minX)){minX=0;maxX=w;minY=0;maxY=h}
  const height=opts.height||3.8,scale=height/(maxY-minY||h),cx=(minX+maxX)/2,cy=(minY+maxY)/2;
  const normalized=loops.map(loop=>loop.map(p=>[(p[0]-cx)*scale,-(p[1]-cy)*scale]));
  const classified=G.classifyContours(normalized);
  return {loops:classified,bounds:{minX:(minX-cx)*scale,maxX:(maxX-cx)*scale,minY:-(maxY-cy)*scale,maxY:-(minY-cy)*scale},width:(maxX-minX)*scale,height};
};

G.classifyContours=(input)=>{
  const loops=input.map((p,i)=>({p:p.slice(),i,a:Math.abs(M.polyArea(p))})).filter(o=>o.p.length>=3&&o.a>.001).sort((a,b)=>b.a-a.a);
  const result=[];
  for(const loop of loops){let depth=0,parent=-1;for(let j=0;j<result.length;j++){const out=result[j];if(out.depth%2===0&&M.pointInPoly(loop.p[0],out.p)){depth=out.depth+1;parent=j}}const wantPositive=depth%2===0;let p=loop.p.slice();if((M.polyArea(p)>0)!==wantPositive)p.reverse();result.push({p,depth,parent,area:loop.a})}
  return result.map(o=>o.p);
};

function segmentIntersection(a,b,c,d){const r=M.Vec.sub(b,a),s=M.Vec.sub(d,c),den=r[0]*s[1]-r[1]*s[0];if(Math.abs(den)<EPS)return null;const t=((c[0]-a[0])*s[1]-(c[1]-a[1])*s[0])/den,u=((c[0]-a[0])*r[1]-(c[1]-a[1])*r[0])/den;if(t>=-EPS&&t<=1+EPS&&u>=-EPS&&u<=1+EPS)return [a[0]+t*r[0],a[1]+t*r[1]];return null}
function bridgeHole(outer,hole){
  if(M.polyArea(outer)<0)outer=outer.slice().reverse();if(M.polyArea(hole)>0)hole=hole.slice().reverse();
  let hi=0;for(let i=1;i<hole.length;i++)if(hole[i][0]>hole[hi][0]||(hole[i][0]===hole[hi][0]&&hole[i][1]>hole[hi][1]))hi=i;
  const H=hole[hi];let best=null,bestD=Infinity;
  for(let i=0;i<outer.length;i++){const a=outer[i],b=outer[(i+1)%outer.length];if((a[1]>H[1])!==(b[1]>H[1])){const x=a[0]+(H[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]);if(x>H[0]+EPS&&x-H[0]<bestD){bestD=x-H[0];best={i,x}}}}
  let O,idx;
  if(best){const a=outer[best.i],b=outer[(best.i+1)%outer.length],t=(best.x-a[0])/(b[0]-a[0]||EPS);O=[best.x,H[1]];idx=best.i+1;outer=outer.slice();outer.splice(idx,0,O)}
  else{idx=0;let bd=Infinity;for(let i=0;i<outer.length;i++){const d=M.Vec.dist(H,outer[i]);if(d<bd){bd=d;idx=i}}O=outer[idx]}
  const rotated=hole.slice(hi).concat(hole.slice(0,hi));
  return outer.slice(0,idx+1).concat(rotated,[H,O],outer.slice(idx+1));
}
function pointInTri(p,a,b,c){const d1=(p[0]-b[0])*(a[1]-b[1])-(a[0]-b[0])*(p[1]-b[1]);const d2=(p[0]-c[0])*(b[1]-c[1])-(b[0]-c[0])*(p[1]-c[1]);const d3=(p[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(p[1]-a[1]);const neg=(d1<0)||(d2<0)||(d3<0),pos=(d1>0)||(d2>0)||(d3>0);return !(neg&&pos)}
G.triangulate=(loops)=>{
  if(!loops||!loops.length)return [];
  const contours=G.classifyContours(loops),outers=contours.filter((p,i)=>{let depth=0;for(let j=0;j<i;j++)if(M.pointInPoly(p[0],contours[j]))depth++;return depth%2===0});
  const triangles=[];
  for(const outer of outers){let poly=outer.slice();if(M.polyArea(poly)<0)poly.reverse();const cx=M.polyCentroid(poly)[0],cy=M.polyCentroid(poly)[1];const holes=contours.filter(h=>h!==outer&&M.pointInPoly(h[0],outer)&&!contours.some(o=>o!==outer&&o!==h&&M.pointInPoly(h[0],o)&&M.pointInPoly(o[0],outer)));holes.sort((a,b)=>Math.abs(M.polyArea(b))-Math.abs(M.polyArea(a)));for(const h of holes)poly=bridgeHole(poly,h);
    let ids=poly.map((_,i)=>i),guard=0;
    while(ids.length>3&&guard++<poly.length*poly.length+20){let ear=-1;for(let k=0;k<ids.length;k++){const ia=ids[(k+ids.length-1)%ids.length],ib=ids[k],ic=ids[(k+1)%ids.length];const a=poly[ia],b=poly[ib],c=poly[ic];const cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(cross<=EPS)continue;let contains=false;for(const id of ids){if(id===ia||id===ib||id===ic)continue;const p=poly[id];if(pointInTri(p,a,b,c)&&Math.abs((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))>EPS){contains=true;break}}if(!contains){ear=k;triangles.push([a,b,c]);break}}if(ear<0){let bestK=0,best=Infinity;for(let k=0;k<ids.length;k++){const a=poly[ids[(k+ids.length-1)%ids.length]],b=poly[ids[k]],c=poly[ids[(k+1)%ids.length]];const ar=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));if(ar<best){best=ar;bestK=k}}ids.splice(bestK,1)}else ids.splice(ear,1)}
    if(ids.length===3){const a=poly[ids[0]],b=poly[ids[1]],c=poly[ids[2]];if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>EPS)triangles.push([a,b,c])}
  }
  return triangles;
};

G.regionFor=(p,bounds)=>{const h=bounds.maxY-bounds.minY||1,w=bounds.maxX-bounds.minX||1;const ny=(p[1]-bounds.minY)/h,nx=(p[0]-bounds.minX)/w-.5;if(ny>.62)return nx<0?0:1;if(Math.abs(nx)<.105)return 2;return nx<0?3:4};
G.extrude=(loops,depth=.5,bevel=.05)=>{
  const positions=[],normals=[],regions=[],tris=G.triangulate(loops);
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const loop of loops)for(const p of loop){minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);minY=Math.min(minY,p[1]);maxY=Math.max(maxY,p[1])}const bounds={minX,minY,maxX,maxY};
  for(const t of tris){const c=[(t[0][0]+t[1][0]+t[2][0])/3,(t[0][1]+t[1][1]+t[2][1])/3],r=G.regionFor(c,bounds);G.tri(positions,normals,regions,[t[0][0],t[0][1],depth/2],[t[1][0],t[1][1],depth/2],[t[2][0],t[2][1],depth/2],[0,0,1],r);G.tri(positions,normals,regions,[t[2][0],t[2][1],-depth/2],[t[1][0],t[1][1],-depth/2],[t[0][0],t[0][1],-depth/2],[0,0,-1],r)}
  bevel=Math.min(bevel,depth*.35);
  for(const src of loops){let loop=src.slice();if(M.polyArea(loop)<0)loop.reverse();const cen=M.polyCentroid(loop);const rings=[{z:-depth/2,s:1-bevel/(Math.max(maxX-minX,maxY-minY)||1)},{z:-depth/2+bevel,s:1},{z:depth/2-bevel,s:1},{z:depth/2,s:1-bevel/(Math.max(maxX-minX,maxY-minY)||1)}];for(let k=0;k<rings.length-1;k++)for(let i=0;i<loop.length;i++){const j=(i+1)%loop.length,a0=loop[i],b0=loop[j],r0=rings[k],r1=rings[k+1];const p=(v,s)=>[cen[0]+(v[0]-cen[0])*s,cen[1]+(v[1]-cen[1])*s];const a=[...p(a0,r0.s),r0.z],b=[...p(b0,r0.s),r0.z],c=[...p(b0,r1.s),r1.z],d=[...p(a0,r1.s),r1.z];const reg=G.regionFor([(a0[0]+b0[0])/2,(a0[1]+b0[1])/2],bounds);G.quad(positions,normals,regions,a,b,c,d,reg)}}
  return {positions:new Float32Array(positions),normals:new Float32Array(normals),regions:new Float32Array(regions),loops,bounds,kind:'extrude',depth};
};

G.glyphContours=(text,opts={})=>{
  const fontSize=Math.max(8,opts.fontSize||420),lineHeight=fontSize*Math.max(.5,(opts.lineHeight||110)/100),tracking=opts.tracking||0,weight=opts.weight||900;
  const families={'Microsoft YaHei / SimHei':'"Microsoft YaHei", "SimHei", "Noto Sans CJK SC", sans-serif','SimSun / 宋体':'"SimSun", "Songti SC", serif','KaiTi / 楷体':'"KaiTi", "STKaiti", serif','Arial / 拉丁':'Arial, "Segoe UI", sans-serif'};
  const family=families[opts.font]||opts.font||'"Microsoft YaHei", "SimHei", "Noto Sans CJK SC", sans-serif';
  const lines=String(text||'火').split('\n'),canvas=document.createElement('canvas');let ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.font=`${weight} ${fontSize}px ${family}`;
  const widths=lines.map(line=>[...line].reduce((sum,ch)=>sum+ctx.measureText(ch).width,0)+Math.max(0,[...line].length-1)*tracking);
  const pad=Math.ceil(fontSize*.3),maxWidth=Math.max(1,...widths),ascent=ctx.measureText('国Ag').actualBoundingBoxAscent||fontSize*.86,descent=ctx.measureText('国Ag').actualBoundingBoxDescent||fontSize*.14,blockHeight=ascent+descent+(lines.length-1)*lineHeight;
  canvas.width=Math.max(4,Math.ceil(maxWidth+pad*2));canvas.height=Math.max(4,Math.ceil(blockHeight+pad*2));ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#fff';ctx.font=`${weight} ${fontSize}px ${family}`;ctx.textBaseline='alphabetic';
  lines.forEach((line,i)=>{const chars=[...line],w=widths[i];let x=(canvas.width-w)/2;if(opts.align==='left')x=pad;else if(opts.align==='right')x=canvas.width-pad-w;const y=(canvas.height-blockHeight)/2+ascent+i*lineHeight;for(const ch of chars){ctx.fillText(ch,x,y);x+=ctx.measureText(ch).width+tracking}});
  const img=ctx.getImageData(0,0,canvas.width,canvas.height),step=Math.max(2,Math.ceil(Math.max(canvas.width,canvas.height)/520)),height=(opts.height||3.8)*fontSize/420;
  return G.traceMask(img.data,canvas.width,canvas.height,{height,step,tolerance:1.15*step});
};

G.samplePath=(path,closed=true,steps=14)=>{const pts=path?.points||path||[];if(!pts.length)return[];if(pts.every(Array.isArray))return pts.map(p=>[p[0],p[1]]);const out=[];const count=closed?pts.length:pts.length-1;for(let i=0;i<count;i++){const aa=pts[i],bb=pts[(i+1)%pts.length],a=Array.isArray(aa)?{p:aa}:aa,b=Array.isArray(bb)?{p:bb}:bb,p0=a.p||a,p3=b.p||b,p1=a.out||p0,p2=b.in||p3;for(let j=0;j<steps;j++)out.push(M.bezier(p0,p1,p2,p3,j/steps).slice(0,2))}if(!closed){const p=pts[pts.length-1];out.push((Array.isArray(p)?p:p.p).slice(0,2))}else if(out.length)out.push(out[0].slice());return out};
G.rasterContours=(paths,opts={})=>{
  const size=opts.size||320,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';
  const draw=(path)=>{const pts=G.samplePath(path,path?.closed!==false);ctx.beginPath();if(!pts||pts.length<2)return;ctx.moveTo((pts[0][0]+.5)*size,(.5-pts[0][1])*size);for(let i=1;i<pts.length;i++)ctx.lineTo((pts[i][0]+.5)*size,(.5-pts[i][1])*size);if(path?.closed!==false)ctx.closePath();ctx.fill()};
  if(!opts.operation||opts.operation==='union'){for(const p of paths)draw(p)}else{draw(paths[0]);ctx.globalCompositeOperation=opts.operation==='difference'?'destination-out':'source-in';for(let i=1;i<paths.length;i++)draw(paths[i])}
  return G.traceMask(ctx.getImageData(0,0,size,size).data,size,size,{height:opts.height||3.2,step:1,tolerance:.55});
};

G.box=(sx=1,sy=1,sz=1)=>{const p=[],n=[],r=[],x=sx/2,y=sy/2,z=sz/2;const v=[[-x,-y,-z],[x,-y,-z],[x,y,-z],[-x,y,-z],[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]];const faces=[[[0,3,2,1],[0,0,-1]],[[4,5,6,7],[0,0,1]],[[0,4,7,3],[-1,0,0]],[[1,2,6,5],[1,0,0]],[[3,7,6,2],[0,1,0]],[[0,1,5,4],[0,-1,0]]];for(const [ids,no]of faces)G.quad(p,n,r,v[ids[0]],v[ids[1]],v[ids[2]],v[ids[3]]);for(let i=0;i<n.length;i++)n[i]=noSafe(n,i);function noSafe(arr,i){return arr[i]}return {positions:new Float32Array(p),normals:new Float32Array(n),regions:new Float32Array(r),kind:'box'}};
G.cylinder=(radius=1,height=2,segments=40,radiusTop=radius)=>{const p=[],n=[],r=[];for(let i=0;i<segments;i++){const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),y0=-height/2,y1=height/2;const v0=[ca*radius,y0,sa*radius],v1=[cb*radius,y0,sb*radius],v2=[cb*radiusTop,y1,sb*radiusTop],v3=[ca*radiusTop,y1,sa*radiusTop];const normal=M.Vec.norm([ca+cb,0,sa+sb]);G.quad(p,n,r,v0,v1,v2,v3);const nb=M.Vec.norm([ca+cb,(radius-radiusTop)/height,sa+sb]);G.tri(p,n,r,[0,y0,0],v1,v0,[0,-1,0]);G.tri(p,n,r,[0,y1,0],v3,v2,[0,1,0]);n[n.length-12]=nb[0];n[n.length-11]=nb[1];n[n.length-12]=nb[2]}return {positions:new Float32Array(p),normals:new Float32Array(n),regions:new Float32Array(r),kind:'cylinder'}};
G.sphere=(radius=1,segments=32,rings=18)=>{const p=[],n=[],r=[];const pt=(i,j)=>{const a=i/segments*Math.PI*2,b=j/rings*Math.PI;return [radius*Math.sin(b)*Math.cos(a),radius*Math.cos(b),radius*Math.sin(b)*Math.sin(a)]};for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){const a=pt(i,j),b=pt(i+1,j),c=pt(i+1,j+1),d=pt(i,j+1);const na=M.Vec.norm(a),nb=M.Vec.norm(b),nc=M.Vec.norm(c),nd=M.Vec.norm(d);p.push(...a,...b,...c,...a,...c,...d);n.push(...na,...nb,...nc,...na,...nc,...nd);r.push(0,0,0,0,0,0)}return {positions:new Float32Array(p),normals:new Float32Array(n),regions:new Float32Array(r),kind:'sphere'}};
G.torus=(radius=2,tube=.08,radial=96,tubular=8)=>{const p=[],n=[],r=[];const pt=(i,j)=>{const a=i/radial*Math.PI*2,b=j/tubular*Math.PI*2,R=radius+tube*Math.cos(b);return [[R*Math.cos(a),R*Math.sin(a),tube*Math.sin(b)],[Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b)]]};for(let i=0;i<radial;i++)for(let j=0;j<tubular;j++){const [a,na]=pt(i,j),[b,nb]=pt(i+1,j),[c,nc]=pt(i+1,j+1),[d,nd]=pt(i,j+1);p.push(...a,...b,...c,...a,...c,...d);n.push(...na,...nb,...nc,...na,...nc,...nd);r.push(0,0,0,0,0,0)}return {positions:new Float32Array(p),normals:new Float32Array(n),regions:new Float32Array(r),kind:'torus'}};
G.plane=(sx=20,sy=20,horizontal=true)=>{const p=[],n=[],r=[];if(horizontal){G.quad(p,n,r,[-sx/2,0,-sy/2],[-sx/2,0,sy/2],[sx/2,0,sy/2],[sx/2,0,-sy/2])}else G.quad(p,n,r,[-sx/2,-sy/2,0],[sx/2,-sy/2,0],[sx/2,sy/2,0],[-sx/2,sy/2,0]);return {positions:new Float32Array(p),normals:new Float32Array(n),regions:new Float32Array(r),kind:'plane'}};
G.combine=(geometries)=>{let positions=[],normals=[],regions=[],alphas=[];const hasAlpha=geometries.some(g=>g.alphas);for(const g of geometries){positions.push(...g.positions);normals.push(...g.normals);regions.push(...g.regions);if(hasAlpha)for(let i=0;i<g.positions.length/3;i++)alphas.push(g.alphas?.[i]??1)}const out={positions:new Float32Array(positions),normals:new Float32Array(normals),regions:new Float32Array(regions),kind:'combined'};if(hasAlpha)out.alphas=new Float32Array(alphas);return out};
G.recomputeNormals=g=>{const n=new Float32Array(g.positions.length);for(let i=0;i<g.positions.length;i+=9){const a=[g.positions[i],g.positions[i+1],g.positions[i+2]],b=[g.positions[i+3],g.positions[i+4],g.positions[i+5]],c=[g.positions[i+6],g.positions[i+7],g.positions[i+8]],no=M.Vec.norm(M.Vec.cross(M.Vec.sub(b,a),M.Vec.sub(c,a)));for(let k=0;k<3;k++){n[i+k*3]=no[0];n[i+k*3+1]=no[1];n[i+k*3+2]=no[2]}}g.normals=n;return g};
G.deform=(base,fn)=>{const g={positions:new Float32Array(base.positions.length),normals:new Float32Array(base.normals),regions:base.regions,loops:base.loops,bounds:base.bounds,kind:base.kind,alphas:new Float32Array(base.positions.length/3)};for(let i=0;i<base.positions.length;i+=3){const vi=i/3,p=[base.positions[i],base.positions[i+1],base.positions[i+2]],q=fn(p,vi);g.positions[i]=q[0];g.positions[i+1]=q[1];g.positions[i+2]=q[2];g.alphas[vi]=q[3]??base.alphas?.[vi]??1}return G.recomputeNormals(g)};
G.pathSlice=(points,start=0,end=1)=>{if(!points||points.length<2)return points||[];const lens=[0];for(let i=1;i<points.length;i++)lens.push(lens[i-1]+M.Vec.dist(points[i-1],points[i]));const total=lens[lens.length-1]||1,lo=M.clamp(start,0,1)*total,hi=M.clamp(end,0,1)*total,out=[];const at=d=>{let i=1;while(i<lens.length-1&&lens[i]<d)i++;const u=(d-lens[i-1])/(lens[i]-lens[i-1]||1);return M.Vec.mix(points[i-1],points[i],u)};out.push(at(lo));for(let i=1;i<points.length-1;i++)if(lens[i]>lo&&lens[i]<hi)out.push(points[i]);out.push(at(hi));return out};
G.tubePath=(points,radius=.1,progress=1,region=0)=>{
  const positions=[],normals=[],regions=[];if(!points||points.length<2||progress<=0)return{positions:new Float32Array(),normals:new Float32Array(),regions:new Float32Array(),kind:'tube'};
  const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+M.Vec.dist(points[i-1],points[i]));const total=lengths[lengths.length-1],limit=total*M.clamp(progress,0,1),samples=Math.max(2,Math.ceil(36*progress)),sides=7,rings=[];
  for(let i=0;i<=samples;i++){const d=limit*i/samples;let seg=0;while(seg<points.length-2&&lengths[seg+1]<d)seg++;const u=(d-lengths[seg])/(lengths[seg+1]-lengths[seg]||1),p=M.Vec.mix(points[seg],points[seg+1],u),prev=points[Math.max(0,seg-1)],next=points[Math.min(points.length-1,seg+2)],tan=M.Vec.norm(M.Vec.sub(next,prev)),side=M.Vec.norm([-tan[1],tan[0],0]),t=d/total,r=radius*(.35+.65*Math.pow(Math.sin(Math.PI*M.clamp(t,0,1)),.35));const ring=[];for(let j=0;j<sides;j++){const a=j/sides*Math.PI*2,no=M.Vec.add(M.Vec.mul(side,Math.cos(a)),[0,0,Math.sin(a)]);ring.push({p:M.Vec.add(p,M.Vec.mul(no,r)),n:no})}rings.push(ring)}
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){const k=(j+1)%sides,a=rings[i][j],b=rings[i][k],c=rings[i+1][k],d=rings[i+1][j];G.quad(positions,normals,regions,a.p,b.p,c.p,d.p,region);const n0=normals.length-18;normals[n0]=a.n[0];normals[n0+1]=a.n[1];normals[n0+2]=a.n[2];normals[n0+3]=b.n[0];normals[n0+4]=b.n[1];normals[n0+5]=b.n[2];normals[n0+6]=b.n[0];normals[n0+7]=b.n[1];normals[n0+8]=b.n[2];normals[n0+9]=a.n[0];normals[n0+10]=a.n[1];normals[n0+11]=a.n[2];normals[n0+12]=a.n[0];normals[n0+13]=a.n[1];normals[n0+14]=a.n[2];normals[n0+15]=c.n[0];normals[n0+16]=c.n[1];normals[n0+17]=c.n[2]}
  return{positions:new Float32Array(positions),normals:new Float32Array(normals),regions:new Float32Array(regions),kind:'tube'};
};
G.raycast=(geom,origin,dir,model)=>{const inv=M.Mat.invert(model),o=M.Mat.transformPoint(inv,origin),d=M.Mat.transformPoint(inv,[origin[0]+dir[0],origin[1]+dir[1],origin[2]+dir[2]]);const dd=M.Vec.sub(d,o);let best=Infinity,hit=null;const p=geom.positions;for(let i=0;i<p.length;i+=9){const a=[p[i],p[i+1],p[i+2]],b=[p[i+3],p[i+4],p[i+5]],c=[p[i+6],p[i+7],p[i+8]],e1=M.Vec.sub(b,a),e2=M.Vec.sub(c,a),h=M.Vec.cross(dd,e2),det=M.Vec.dot(e1,h);if(Math.abs(det)<1e-7)continue;const f=1/det,s=M.Vec.sub(o,a),u=f*M.Vec.dot(s,h);if(u<0||u>1)continue;const q=M.Vec.cross(s,e1),v=f*M.Vec.dot(dd,q);if(v<0||u+v>1)continue;const t=f*M.Vec.dot(e2,q);if(t>0&&t<best){best=t;hit={point:M.Vec.add(origin,M.Vec.mul(dir,t)),distance:t,normal:M.Vec.norm(M.Vec.cross(e1,e2)),triangle:i/9}}}return hit};
global.G=G;
})(window);
