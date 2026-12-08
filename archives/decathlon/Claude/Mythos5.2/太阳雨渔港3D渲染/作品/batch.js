import * as T from './three.module.js';
// Bake fixed parts in local space. Transparent surfaces retain their own sort order.
export function batch(root){
 root.updateWorldMatrix(true,true);const inv=root.matrixWorld.clone().invert(), buckets=new Map();
 root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material)||o.material.transparent||!o.geometry.attributes.normal||o.geometry.attributes.sway)return;
 let m=o.material,key=m.uuid;
 if(!m.map&&!m.vertexColors&&m.onBeforeCompile===T.Material.prototype.onBeforeCompile&&m.isMeshStandardMaterial)key=[m.color.getHex(),m.roughness,m.metalness,m.emissive.getHex(),m.emissiveIntensity,m.flatShading,m.side].join('/');
 key+='/'+Number(o.castShadow)+'/'+Number(o.receiveShadow);
 if(!buckets.has(key))buckets.set(key,{mat:m,cast:o.castShadow,receive:o.receiveShadow,items:[]});
 buckets.get(key).items.push(o);
 });
 for(const g of buckets.values()){
 if(g.items.length<2)continue;
 let pos=[],nor=[],uv=[],col=[],idx=[],count=0,mat=new T.Matrix4(),nm=new T.Matrix3(),v=new T.Vector3();
 for(const o of g.items){
 let geom=o.geometry,a=geom.attributes,vert=a.position.count;mat.multiplyMatrices(inv,o.matrixWorld);nm.getNormalMatrix(mat);
 for(let j=0;j<vert;j++){v.fromBufferAttribute(a.position,j).applyMatrix4(mat);pos.push(v.x,v.y,v.z);v.fromBufferAttribute(a.normal,j).applyNormalMatrix(nm);nor.push(v.x,v.y,v.z);if(a.uv)uv.push(a.uv.getX(j),a.uv.getY(j));else uv.push(0,0);if(a.color)col.push(a.color.getX(j),a.color.getY(j),a.color.getZ(j));}
 if(geom.index){for(let j=0;j<geom.index.count;j++)idx.push(count+geom.index.getX(j));}else{for(let j=0;j<vert;j++)idx.push(count+j);}
 count+=vert;o.removeFromParent();}
 let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new T.Float32BufferAttribute(nor,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));if(col.length===count*3)geo.setAttribute('color',new T.Float32BufferAttribute(col,3));geo.setIndex(idx);geo.computeBoundingSphere();let obj=new T.Mesh(geo,g.mat);obj.castShadow=g.cast;obj.receiveShadow=g.receive;root.add(obj);
 }
}

