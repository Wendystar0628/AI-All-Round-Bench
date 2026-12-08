(()=>{var Ro="169";var uu=1,sc=2,Mi=3,Bi=0,Tt=1,Gi=2;var ac=2;var ln=100;var Po=204,Lo=205;var du=0,Dd=1,Nd=2,Oi=0,Od=1,Fd=2,Bd=3,zd=4,kd=5,Vd=6,Hd=7;var pu=300,Wn=301,jn=302,Ar=303,Io=304,ha=306,Uo=1e3,Cr=1001,Do=1002,Bt=1003,Gd=1004;var ts=1005;var Lt=1006,ja=1007;var kn=1008;var Si=1009,fu=1010,mu=1011,Rr=1012,oc=1013,wi=1014,Qt=1015,vn=1016,lc=1017,cc=1018,Xn=1020,gu=35902,vu=1021,yu=1022,It=1023,xu=1024,_u=1025,Pr=1026,qn=1027,Mu=1028,hc=1029,bu=1030,uc=1031;var dc=1033,Ls=33776,Is=33777,Us=33778,Ds=33779,No=35840,Oo=35841,Fo=35842,Bo=35843,zo=36196,ko=37492,Vo=37496,Ho=37808,Go=37809,Wo=37810,jo=37811,Xo=37812,qo=37813,Yo=37814,Zo=37815,Ko=37816,Jo=37817,$o=37818,Qo=37819,el=37820,tl=37821,Ns=36492,il=36494,nl=36495,Su=36283,rl=36284,sl=36285,al=36286;var Bs=2300,ol=2301,Xa=2302,oh=2400,lh=2401,ch=2402;var zn="",ci="srgb",Wi="srgb-linear",pc="display-p3",ua="display-p3-linear",zs="linear",Ze="srgb",ks="rec709",Vs="p3";var En=7680;var wu=515;var hh=35044;var uh="300 es",Yn=2e3,Hs=2001,zi=class{addEventListener(e,t){this._listeners===void 0&&(this._listeners={});let n=this._listeners;n[e]===void 0&&(n[e]=[]),n[e].indexOf(t)===-1&&n[e].push(t)}hasEventListener(e,t){if(this._listeners===void 0)return!1;let n=this._listeners;return n[e]!==void 0&&n[e].indexOf(t)!==-1}removeEventListener(e,t){if(this._listeners===void 0)return;let n=this._listeners[e];if(n!==void 0){let r=n.indexOf(t);r!==-1&&n.splice(r,1)}}dispatchEvent(e){if(this._listeners===void 0)return;let t=this._listeners[e.type];if(t!==void 0){e.target=this;let n=t.slice(0);for(let r=0,s=n.length;r<s;r++)n[r].call(this,e);e.target=null}}},gt=["00","01","02","03","04","05","06","07","08","09","0a","0b","0c","0d","0e","0f","10","11","12","13","14","15","16","17","18","19","1a","1b","1c","1d","1e","1f","20","21","22","23","24","25","26","27","28","29","2a","2b","2c","2d","2e","2f","30","31","32","33","34","35","36","37","38","39","3a","3b","3c","3d","3e","3f","40","41","42","43","44","45","46","47","48","49","4a","4b","4c","4d","4e","4f","50","51","52","53","54","55","56","57","58","59","5a","5b","5c","5d","5e","5f","60","61","62","63","64","65","66","67","68","69","6a","6b","6c","6d","6e","6f","70","71","72","73","74","75","76","77","78","79","7a","7b","7c","7d","7e","7f","80","81","82","83","84","85","86","87","88","89","8a","8b","8c","8d","8e","8f","90","91","92","93","94","95","96","97","98","99","9a","9b","9c","9d","9e","9f","a0","a1","a2","a3","a4","a5","a6","a7","a8","a9","aa","ab","ac","ad","ae","af","b0","b1","b2","b3","b4","b5","b6","b7","b8","b9","ba","bb","bc","bd","be","bf","c0","c1","c2","c3","c4","c5","c6","c7","c8","c9","ca","cb","cc","cd","ce","cf","d0","d1","d2","d3","d4","d5","d6","d7","d8","d9","da","db","dc","dd","de","df","e0","e1","e2","e3","e4","e5","e6","e7","e8","e9","ea","eb","ec","ed","ee","ef","f0","f1","f2","f3","f4","f5","f6","f7","f8","f9","fa","fb","fc","fd","fe","ff"];var Os=Math.PI/180,ll=180/Math.PI;function nr(){let i=4294967295*Math.random()|0,e=4294967295*Math.random()|0,t=4294967295*Math.random()|0,n=4294967295*Math.random()|0;return(gt[255&i]+gt[i>>8&255]+gt[i>>16&255]+gt[i>>24&255]+"-"+gt[255&e]+gt[e>>8&255]+"-"+gt[e>>16&15|64]+gt[e>>24&255]+"-"+gt[63&t|128]+gt[t>>8&255]+"-"+gt[t>>16&255]+gt[t>>24&255]+gt[255&n]+gt[n>>8&255]+gt[n>>16&255]+gt[n>>24&255]).toLowerCase()}function ft(i,e,t){return Math.max(e,Math.min(t,i))}function Wd(i,e){return(i%e+e)%e}function qa(i,e,t){return(1-t)*i+t*e}function mr(i,e){switch(e.constructor){case Float32Array:return i;case Uint32Array:return i/4294967295;case Uint16Array:return i/65535;case Uint8Array:return i/255;case Int32Array:return Math.max(i/2147483647,-1);case Int16Array:return Math.max(i/32767,-1);case Int8Array:return Math.max(i/127,-1);default:throw new Error("Invalid component type.")}}function wt(i,e){switch(e.constructor){case Float32Array:return i;case Uint32Array:return Math.round(4294967295*i);case Uint16Array:return Math.round(65535*i);case Uint8Array:return Math.round(255*i);case Int32Array:return Math.round(2147483647*i);case Int16Array:return Math.round(32767*i);case Int8Array:return Math.round(127*i);default:throw new Error("Invalid component type.")}}var le=class i{constructor(e=0,t=0){i.prototype.isVector2=!0,this.x=e,this.y=t}get width(){return this.x}set width(e){this.x=e}get height(){return this.y}set height(e){this.y=e}set(e,t){return this.x=e,this.y=t,this}setScalar(e){return this.x=e,this.y=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y)}copy(e){return this.x=e.x,this.y=e.y,this}add(e){return this.x+=e.x,this.y+=e.y,this}addScalar(e){return this.x+=e,this.y+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this}subScalar(e){return this.x-=e,this.y-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this}multiply(e){return this.x*=e.x,this.y*=e.y,this}multiplyScalar(e){return this.x*=e,this.y*=e,this}divide(e){return this.x/=e.x,this.y/=e.y,this}divideScalar(e){return this.multiplyScalar(1/e)}applyMatrix3(e){let t=this.x,n=this.y,r=e.elements;return this.x=r[0]*t+r[3]*n+r[6],this.y=r[1]*t+r[4]*n+r[7],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(Math.max(e,Math.min(t,n)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this}negate(){return this.x=-this.x,this.y=-this.y,this}dot(e){return this.x*e.x+this.y*e.y}cross(e){return this.x*e.y-this.y*e.x}lengthSq(){return this.x*this.x+this.y*this.y}length(){return Math.sqrt(this.x*this.x+this.y*this.y)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)}normalize(){return this.divideScalar(this.length()||1)}angle(){return Math.atan2(-this.y,-this.x)+Math.PI}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let n=this.dot(e)/t;return Math.acos(ft(n,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,n=this.y-e.y;return t*t+n*n}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this}equals(e){return e.x===this.x&&e.y===this.y}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this}rotateAround(e,t){let n=Math.cos(t),r=Math.sin(t),s=this.x-e.x,a=this.y-e.y;return this.x=s*n-a*r+e.x,this.y=s*r+a*n+e.y,this}random(){return this.x=Math.random(),this.y=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y}},Le=class i{constructor(e,t,n,r,s,a,o,l,c){i.prototype.isMatrix3=!0,this.elements=[1,0,0,0,1,0,0,0,1],e!==void 0&&this.set(e,t,n,r,s,a,o,l,c)}set(e,t,n,r,s,a,o,l,c){let h=this.elements;return h[0]=e,h[1]=r,h[2]=o,h[3]=t,h[4]=s,h[5]=l,h[6]=n,h[7]=a,h[8]=c,this}identity(){return this.set(1,0,0,0,1,0,0,0,1),this}copy(e){let t=this.elements,n=e.elements;return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],this}extractBasis(e,t,n){return e.setFromMatrix3Column(this,0),t.setFromMatrix3Column(this,1),n.setFromMatrix3Column(this,2),this}setFromMatrix4(e){let t=e.elements;return this.set(t[0],t[4],t[8],t[1],t[5],t[9],t[2],t[6],t[10]),this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let n=e.elements,r=t.elements,s=this.elements,a=n[0],o=n[3],l=n[6],c=n[1],h=n[4],d=n[7],u=n[2],p=n[5],m=n[8],v=r[0],g=r[3],f=r[6],y=r[1],x=r[4],M=r[7],A=r[2],b=r[5],S=r[8];return s[0]=a*v+o*y+l*A,s[3]=a*g+o*x+l*b,s[6]=a*f+o*M+l*S,s[1]=c*v+h*y+d*A,s[4]=c*g+h*x+d*b,s[7]=c*f+h*M+d*S,s[2]=u*v+p*y+m*A,s[5]=u*g+p*x+m*b,s[8]=u*f+p*M+m*S,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[3]*=e,t[6]*=e,t[1]*=e,t[4]*=e,t[7]*=e,t[2]*=e,t[5]*=e,t[8]*=e,this}determinant(){let e=this.elements,t=e[0],n=e[1],r=e[2],s=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8];return t*a*h-t*o*c-n*s*h+n*o*l+r*s*c-r*a*l}invert(){let e=this.elements,t=e[0],n=e[1],r=e[2],s=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8],d=h*a-o*c,u=o*l-h*s,p=c*s-a*l,m=t*d+n*u+r*p;if(m===0)return this.set(0,0,0,0,0,0,0,0,0);let v=1/m;return e[0]=d*v,e[1]=(r*c-h*n)*v,e[2]=(o*n-r*a)*v,e[3]=u*v,e[4]=(h*t-r*l)*v,e[5]=(r*s-o*t)*v,e[6]=p*v,e[7]=(n*l-c*t)*v,e[8]=(a*t-n*s)*v,this}transpose(){let e,t=this.elements;return e=t[1],t[1]=t[3],t[3]=e,e=t[2],t[2]=t[6],t[6]=e,e=t[5],t[5]=t[7],t[7]=e,this}getNormalMatrix(e){return this.setFromMatrix4(e).invert().transpose()}transposeIntoArray(e){let t=this.elements;return e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8],this}setUvTransform(e,t,n,r,s,a,o){let l=Math.cos(s),c=Math.sin(s);return this.set(n*l,n*c,-n*(l*a+c*o)+a+e,-r*c,r*l,-r*(-c*a+l*o)+o+t,0,0,1),this}scale(e,t){return this.premultiply(Ya.makeScale(e,t)),this}rotate(e){return this.premultiply(Ya.makeRotation(-e)),this}translate(e,t){return this.premultiply(Ya.makeTranslation(e,t)),this}makeTranslation(e,t){return e.isVector2?this.set(1,0,e.x,0,1,e.y,0,0,1):this.set(1,0,e,0,1,t,0,0,1),this}makeRotation(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,-n,0,n,t,0,0,0,1),this}makeScale(e,t){return this.set(e,0,0,0,t,0,0,0,1),this}equals(e){let t=this.elements,n=e.elements;for(let r=0;r<9;r++)if(t[r]!==n[r])return!1;return!0}fromArray(e,t=0){for(let n=0;n<9;n++)this.elements[n]=e[n+t];return this}toArray(e=[],t=0){let n=this.elements;return e[t]=n[0],e[t+1]=n[1],e[t+2]=n[2],e[t+3]=n[3],e[t+4]=n[4],e[t+5]=n[5],e[t+6]=n[6],e[t+7]=n[7],e[t+8]=n[8],e}clone(){return new this.constructor().fromArray(this.elements)}},Ya=new Le;function Tu(i){for(let e=i.length-1;e>=0;--e)if(i[e]>=65535)return!0;return!1}function Gs(i){return document.createElementNS("http://www.w3.org/1999/xhtml",i)}function jd(){let i=Gs("canvas");return i.style.display="block",i}var dh={};function Fs(i){i in dh||(dh[i]=!0,console.warn(i))}var ph=new Le().set(.8224621,.177538,0,.0331941,.9668058,0,.0170827,.0723974,.9105199),fh=new Le().set(1.2249401,-.2249404,0,-.0420569,1.0420571,0,-.0196376,-.0786361,1.0982735),gr={[Wi]:{transfer:zs,primaries:ks,luminanceCoefficients:[.2126,.7152,.0722],toReference:i=>i,fromReference:i=>i},[ci]:{transfer:Ze,primaries:ks,luminanceCoefficients:[.2126,.7152,.0722],toReference:i=>i.convertSRGBToLinear(),fromReference:i=>i.convertLinearToSRGB()},[ua]:{transfer:zs,primaries:Vs,luminanceCoefficients:[.2289,.6917,.0793],toReference:i=>i.applyMatrix3(fh),fromReference:i=>i.applyMatrix3(ph)},[pc]:{transfer:Ze,primaries:Vs,luminanceCoefficients:[.2289,.6917,.0793],toReference:i=>i.convertSRGBToLinear().applyMatrix3(fh),fromReference:i=>i.applyMatrix3(ph).convertLinearToSRGB()}},Xd=new Set([Wi,ua]),Ge={enabled:!0,_workingColorSpace:Wi,get workingColorSpace(){return this._workingColorSpace},set workingColorSpace(i){if(!Xd.has(i))throw new Error(`Unsupported working color space, "${i}".`);this._workingColorSpace=i},convert:function(i,e,t){if(this.enabled===!1||e===t||!e||!t)return i;let n=gr[e].toReference;return(0,gr[t].fromReference)(n(i))},fromWorkingColorSpace:function(i,e){return this.convert(i,this._workingColorSpace,e)},toWorkingColorSpace:function(i,e){return this.convert(i,e,this._workingColorSpace)},getPrimaries:function(i){return gr[i].primaries},getTransfer:function(i){return i===zn?zs:gr[i].transfer},getLuminanceCoefficients:function(i,e=this._workingColorSpace){return i.fromArray(gr[e].luminanceCoefficients)}};function Hn(i){return i<.04045?.0773993808*i:Math.pow(.9478672986*i+.0521327014,2.4)}function Za(i){return i<.0031308?12.92*i:1.055*Math.pow(i,.41666)-.055}var An,cl=class{static getDataURL(e){if(/^data:/i.test(e.src)||typeof HTMLCanvasElement>"u")return e.src;let t;if(e instanceof HTMLCanvasElement)t=e;else{An===void 0&&(An=Gs("canvas")),An.width=e.width,An.height=e.height;let n=An.getContext("2d");e instanceof ImageData?n.putImageData(e,0,0):n.drawImage(e,0,0,e.width,e.height),t=An}return t.width>2048||t.height>2048?(console.warn("THREE.ImageUtils.getDataURL: Image converted to jpg for performance reasons",e),t.toDataURL("image/jpeg",.6)):t.toDataURL("image/png")}static sRGBToLinear(e){if(typeof HTMLImageElement<"u"&&e instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&e instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&e instanceof ImageBitmap){let t=Gs("canvas");t.width=e.width,t.height=e.height;let n=t.getContext("2d");n.drawImage(e,0,0,e.width,e.height);let r=n.getImageData(0,0,e.width,e.height),s=r.data;for(let a=0;a<s.length;a++)s[a]=255*Hn(s[a]/255);return n.putImageData(r,0,0),t}if(e.data){let t=e.data.slice(0);for(let n=0;n<t.length;n++)t instanceof Uint8Array||t instanceof Uint8ClampedArray?t[n]=Math.floor(255*Hn(t[n]/255)):t[n]=Hn(t[n]);return{data:t,width:e.width,height:e.height}}return console.warn("THREE.ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."),e}},qd=0,Ws=class{constructor(e=null){this.isSource=!0,Object.defineProperty(this,"id",{value:qd++}),this.uuid=nr(),this.data=e,this.dataReady=!0,this.version=0}set needsUpdate(e){e===!0&&this.version++}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.images[this.uuid]!==void 0)return e.images[this.uuid];let n={uuid:this.uuid,url:""},r=this.data;if(r!==null){let s;if(Array.isArray(r)){s=[];for(let a=0,o=r.length;a<o;a++)r[a].isDataTexture?s.push(Ka(r[a].image)):s.push(Ka(r[a]))}else s=Ka(r);n.url=s}return t||(e.images[this.uuid]=n),n}};function Ka(i){return typeof HTMLImageElement<"u"&&i instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&i instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&i instanceof ImageBitmap?cl.getDataURL(i):i.data?{data:Array.from(i.data),width:i.width,height:i.height,type:i.data.constructor.name}:(console.warn("THREE.Texture: Unable to serialize Texture."),{})}var Yd=0,Et=class i extends zi{constructor(e=i.DEFAULT_IMAGE,t=i.DEFAULT_MAPPING,n=1001,r=1001,s=1006,a=1008,o=It,l=Si,c=i.DEFAULT_ANISOTROPY,h=""){super(),this.isTexture=!0,Object.defineProperty(this,"id",{value:Yd++}),this.uuid=nr(),this.name="",this.source=new Ws(e),this.mipmaps=[],this.mapping=t,this.channel=0,this.wrapS=n,this.wrapT=r,this.magFilter=s,this.minFilter=a,this.anisotropy=c,this.format=o,this.internalFormat=null,this.type=l,this.offset=new le(0,0),this.repeat=new le(1,1),this.center=new le(0,0),this.rotation=0,this.matrixAutoUpdate=!0,this.matrix=new Le,this.generateMipmaps=!0,this.premultiplyAlpha=!1,this.flipY=!0,this.unpackAlignment=4,this.colorSpace=h,this.userData={},this.version=0,this.onUpdate=null,this.isRenderTargetTexture=!1,this.pmremVersion=0}get image(){return this.source.data}set image(e=null){this.source.data=e}updateMatrix(){this.matrix.setUvTransform(this.offset.x,this.offset.y,this.repeat.x,this.repeat.y,this.rotation,this.center.x,this.center.y)}clone(){return new this.constructor().copy(this)}copy(e){return this.name=e.name,this.source=e.source,this.mipmaps=e.mipmaps.slice(0),this.mapping=e.mapping,this.channel=e.channel,this.wrapS=e.wrapS,this.wrapT=e.wrapT,this.magFilter=e.magFilter,this.minFilter=e.minFilter,this.anisotropy=e.anisotropy,this.format=e.format,this.internalFormat=e.internalFormat,this.type=e.type,this.offset.copy(e.offset),this.repeat.copy(e.repeat),this.center.copy(e.center),this.rotation=e.rotation,this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrix.copy(e.matrix),this.generateMipmaps=e.generateMipmaps,this.premultiplyAlpha=e.premultiplyAlpha,this.flipY=e.flipY,this.unpackAlignment=e.unpackAlignment,this.colorSpace=e.colorSpace,this.userData=JSON.parse(JSON.stringify(e.userData)),this.needsUpdate=!0,this}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.textures[this.uuid]!==void 0)return e.textures[this.uuid];let n={metadata:{version:4.6,type:"Texture",generator:"Texture.toJSON"},uuid:this.uuid,name:this.name,image:this.source.toJSON(e).uuid,mapping:this.mapping,channel:this.channel,repeat:[this.repeat.x,this.repeat.y],offset:[this.offset.x,this.offset.y],center:[this.center.x,this.center.y],rotation:this.rotation,wrap:[this.wrapS,this.wrapT],format:this.format,internalFormat:this.internalFormat,type:this.type,colorSpace:this.colorSpace,minFilter:this.minFilter,magFilter:this.magFilter,anisotropy:this.anisotropy,flipY:this.flipY,generateMipmaps:this.generateMipmaps,premultiplyAlpha:this.premultiplyAlpha,unpackAlignment:this.unpackAlignment};return Object.keys(this.userData).length>0&&(n.userData=this.userData),t||(e.textures[this.uuid]=n),n}dispose(){this.dispatchEvent({type:"dispose"})}transformUv(e){if(this.mapping!==pu)return e;if(e.applyMatrix3(this.matrix),e.x<0||e.x>1)switch(this.wrapS){case Uo:e.x=e.x-Math.floor(e.x);break;case Cr:e.x=e.x<0?0:1;break;case Do:Math.abs(Math.floor(e.x)%2)===1?e.x=Math.ceil(e.x)-e.x:e.x=e.x-Math.floor(e.x)}if(e.y<0||e.y>1)switch(this.wrapT){case Uo:e.y=e.y-Math.floor(e.y);break;case Cr:e.y=e.y<0?0:1;break;case Do:Math.abs(Math.floor(e.y)%2)===1?e.y=Math.ceil(e.y)-e.y:e.y=e.y-Math.floor(e.y)}return this.flipY&&(e.y=1-e.y),e}set needsUpdate(e){e===!0&&(this.version++,this.source.needsUpdate=!0)}set needsPMREMUpdate(e){e===!0&&this.pmremVersion++}};Et.DEFAULT_IMAGE=null,Et.DEFAULT_MAPPING=pu,Et.DEFAULT_ANISOTROPY=1;var He=class i{constructor(e=0,t=0,n=0,r=1){i.prototype.isVector4=!0,this.x=e,this.y=t,this.z=n,this.w=r}get width(){return this.z}set width(e){this.z=e}get height(){return this.w}set height(e){this.w=e}set(e,t,n,r){return this.x=e,this.y=t,this.z=n,this.w=r,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this.w=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setW(e){return this.w=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;case 3:this.w=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;case 3:return this.w;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z,this.w)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this.w=e.w!==void 0?e.w:1,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this.w+=e.w,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this.w+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this.w=e.w+t.w,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this.w+=e.w*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this.w-=e.w,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this.w-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this.w=e.w-t.w,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this.w*=e.w,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this.w*=e,this}applyMatrix4(e){let t=this.x,n=this.y,r=this.z,s=this.w,a=e.elements;return this.x=a[0]*t+a[4]*n+a[8]*r+a[12]*s,this.y=a[1]*t+a[5]*n+a[9]*r+a[13]*s,this.z=a[2]*t+a[6]*n+a[10]*r+a[14]*s,this.w=a[3]*t+a[7]*n+a[11]*r+a[15]*s,this}divideScalar(e){return this.multiplyScalar(1/e)}setAxisAngleFromQuaternion(e){this.w=2*Math.acos(e.w);let t=Math.sqrt(1-e.w*e.w);return t<1e-4?(this.x=1,this.y=0,this.z=0):(this.x=e.x/t,this.y=e.y/t,this.z=e.z/t),this}setAxisAngleFromRotationMatrix(e){let t,n,r,s,l=e.elements,c=l[0],h=l[4],d=l[8],u=l[1],p=l[5],m=l[9],v=l[2],g=l[6],f=l[10];if(Math.abs(h-u)<.01&&Math.abs(d-v)<.01&&Math.abs(m-g)<.01){if(Math.abs(h+u)<.1&&Math.abs(d+v)<.1&&Math.abs(m+g)<.1&&Math.abs(c+p+f-3)<.1)return this.set(1,0,0,0),this;t=Math.PI;let x=(c+1)/2,M=(p+1)/2,A=(f+1)/2,b=(h+u)/4,S=(d+v)/4,E=(m+g)/4;return x>M&&x>A?x<.01?(n=0,r=.707106781,s=.707106781):(n=Math.sqrt(x),r=b/n,s=S/n):M>A?M<.01?(n=.707106781,r=0,s=.707106781):(r=Math.sqrt(M),n=b/r,s=E/r):A<.01?(n=.707106781,r=.707106781,s=0):(s=Math.sqrt(A),n=S/s,r=E/s),this.set(n,r,s,t),this}let y=Math.sqrt((g-m)*(g-m)+(d-v)*(d-v)+(u-h)*(u-h));return Math.abs(y)<.001&&(y=1),this.x=(g-m)/y,this.y=(d-v)/y,this.z=(u-h)/y,this.w=Math.acos((c+p+f-1)/2),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this.w=t[15],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this.w=Math.min(this.w,e.w),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this.w=Math.max(this.w,e.w),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this.z=Math.max(e.z,Math.min(t.z,this.z)),this.w=Math.max(e.w,Math.min(t.w,this.w)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this.z=Math.max(e,Math.min(t,this.z)),this.w=Math.max(e,Math.min(t,this.w)),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(Math.max(e,Math.min(t,n)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this.w=Math.floor(this.w),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this.w=Math.ceil(this.w),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this.w=Math.round(this.w),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this.w=Math.trunc(this.w),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this.w=-this.w,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z+this.w*e.w}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)+Math.abs(this.w)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this.w+=(e.w-this.w)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this.z=e.z+(t.z-e.z)*n,this.w=e.w+(t.w-e.w)*n,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z&&e.w===this.w}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this.w=e[t+3],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e[t+3]=this.w,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this.w=e.getW(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this.w=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z,yield this.w}},hl=class extends zi{constructor(e=1,t=1,n={}){super(),this.isRenderTarget=!0,this.width=e,this.height=t,this.depth=1,this.scissor=new He(0,0,e,t),this.scissorTest=!1,this.viewport=new He(0,0,e,t);let r={width:e,height:t,depth:1};n=Object.assign({generateMipmaps:!1,internalFormat:null,minFilter:Lt,depthBuffer:!0,stencilBuffer:!1,resolveDepthBuffer:!0,resolveStencilBuffer:!0,depthTexture:null,samples:0,count:1},n);let s=new Et(r,n.mapping,n.wrapS,n.wrapT,n.magFilter,n.minFilter,n.format,n.type,n.anisotropy,n.colorSpace);s.flipY=!1,s.generateMipmaps=n.generateMipmaps,s.internalFormat=n.internalFormat,this.textures=[];let a=n.count;for(let o=0;o<a;o++)this.textures[o]=s.clone(),this.textures[o].isRenderTargetTexture=!0;this.depthBuffer=n.depthBuffer,this.stencilBuffer=n.stencilBuffer,this.resolveDepthBuffer=n.resolveDepthBuffer,this.resolveStencilBuffer=n.resolveStencilBuffer,this.depthTexture=n.depthTexture,this.samples=n.samples}get texture(){return this.textures[0]}set texture(e){this.textures[0]=e}setSize(e,t,n=1){if(this.width!==e||this.height!==t||this.depth!==n){this.width=e,this.height=t,this.depth=n;for(let r=0,s=this.textures.length;r<s;r++)this.textures[r].image.width=e,this.textures[r].image.height=t,this.textures[r].image.depth=n;this.dispose()}this.viewport.set(0,0,e,t),this.scissor.set(0,0,e,t)}clone(){return new this.constructor().copy(this)}copy(e){this.width=e.width,this.height=e.height,this.depth=e.depth,this.scissor.copy(e.scissor),this.scissorTest=e.scissorTest,this.viewport.copy(e.viewport),this.textures.length=0;for(let n=0,r=e.textures.length;n<r;n++)this.textures[n]=e.textures[n].clone(),this.textures[n].isRenderTargetTexture=!0;let t=Object.assign({},e.texture.image);return this.texture.source=new Ws(t),this.depthBuffer=e.depthBuffer,this.stencilBuffer=e.stencilBuffer,this.resolveDepthBuffer=e.resolveDepthBuffer,this.resolveStencilBuffer=e.resolveStencilBuffer,e.depthTexture!==null&&(this.depthTexture=e.depthTexture.clone()),this.samples=e.samples,this}dispose(){this.dispatchEvent({type:"dispose"})}},ti=class extends hl{constructor(e=1,t=1,n={}){super(e,t,n),this.isWebGLRenderTarget=!0}},js=class extends Et{constructor(e=null,t=1,n=1,r=1){super(null),this.isDataArrayTexture=!0,this.image={data:e,width:t,height:n,depth:r},this.magFilter=Bt,this.minFilter=Bt,this.wrapR=Cr,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1,this.layerUpdates=new Set}addLayerUpdate(e){this.layerUpdates.add(e)}clearLayerUpdates(){this.layerUpdates.clear()}};var ul=class extends Et{constructor(e=null,t=1,n=1,r=1){super(null),this.isData3DTexture=!0,this.image={data:e,width:t,height:n,depth:r},this.magFilter=Bt,this.minFilter=Bt,this.wrapR=Cr,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}};var kt=class{constructor(e=0,t=0,n=0,r=1){this.isQuaternion=!0,this._x=e,this._y=t,this._z=n,this._w=r}static slerpFlat(e,t,n,r,s,a,o){let l=n[r+0],c=n[r+1],h=n[r+2],d=n[r+3],u=s[a+0],p=s[a+1],m=s[a+2],v=s[a+3];if(o===0)return e[t+0]=l,e[t+1]=c,e[t+2]=h,void(e[t+3]=d);if(o===1)return e[t+0]=u,e[t+1]=p,e[t+2]=m,void(e[t+3]=v);if(d!==v||l!==u||c!==p||h!==m){let g=1-o,f=l*u+c*p+h*m+d*v,y=f>=0?1:-1,x=1-f*f;if(x>Number.EPSILON){let A=Math.sqrt(x),b=Math.atan2(A,f*y);g=Math.sin(g*b)/A,o=Math.sin(o*b)/A}let M=o*y;if(l=l*g+u*M,c=c*g+p*M,h=h*g+m*M,d=d*g+v*M,g===1-o){let A=1/Math.sqrt(l*l+c*c+h*h+d*d);l*=A,c*=A,h*=A,d*=A}}e[t]=l,e[t+1]=c,e[t+2]=h,e[t+3]=d}static multiplyQuaternionsFlat(e,t,n,r,s,a){let o=n[r],l=n[r+1],c=n[r+2],h=n[r+3],d=s[a],u=s[a+1],p=s[a+2],m=s[a+3];return e[t]=o*m+h*d+l*p-c*u,e[t+1]=l*m+h*u+c*d-o*p,e[t+2]=c*m+h*p+o*u-l*d,e[t+3]=h*m-o*d-l*u-c*p,e}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get w(){return this._w}set w(e){this._w=e,this._onChangeCallback()}set(e,t,n,r){return this._x=e,this._y=t,this._z=n,this._w=r,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._w)}copy(e){return this._x=e.x,this._y=e.y,this._z=e.z,this._w=e.w,this._onChangeCallback(),this}setFromEuler(e,t=!0){let n=e._x,r=e._y,s=e._z,a=e._order,o=Math.cos,l=Math.sin,c=o(n/2),h=o(r/2),d=o(s/2),u=l(n/2),p=l(r/2),m=l(s/2);switch(a){case"XYZ":this._x=u*h*d+c*p*m,this._y=c*p*d-u*h*m,this._z=c*h*m+u*p*d,this._w=c*h*d-u*p*m;break;case"YXZ":this._x=u*h*d+c*p*m,this._y=c*p*d-u*h*m,this._z=c*h*m-u*p*d,this._w=c*h*d+u*p*m;break;case"ZXY":this._x=u*h*d-c*p*m,this._y=c*p*d+u*h*m,this._z=c*h*m+u*p*d,this._w=c*h*d-u*p*m;break;case"ZYX":this._x=u*h*d-c*p*m,this._y=c*p*d+u*h*m,this._z=c*h*m-u*p*d,this._w=c*h*d+u*p*m;break;case"YZX":this._x=u*h*d+c*p*m,this._y=c*p*d+u*h*m,this._z=c*h*m-u*p*d,this._w=c*h*d-u*p*m;break;case"XZY":this._x=u*h*d-c*p*m,this._y=c*p*d-u*h*m,this._z=c*h*m+u*p*d,this._w=c*h*d+u*p*m;break;default:console.warn("THREE.Quaternion: .setFromEuler() encountered an unknown order: "+a)}return t===!0&&this._onChangeCallback(),this}setFromAxisAngle(e,t){let n=t/2,r=Math.sin(n);return this._x=e.x*r,this._y=e.y*r,this._z=e.z*r,this._w=Math.cos(n),this._onChangeCallback(),this}setFromRotationMatrix(e){let t=e.elements,n=t[0],r=t[4],s=t[8],a=t[1],o=t[5],l=t[9],c=t[2],h=t[6],d=t[10],u=n+o+d;if(u>0){let p=.5/Math.sqrt(u+1);this._w=.25/p,this._x=(h-l)*p,this._y=(s-c)*p,this._z=(a-r)*p}else if(n>o&&n>d){let p=2*Math.sqrt(1+n-o-d);this._w=(h-l)/p,this._x=.25*p,this._y=(r+a)/p,this._z=(s+c)/p}else if(o>d){let p=2*Math.sqrt(1+o-n-d);this._w=(s-c)/p,this._x=(r+a)/p,this._y=.25*p,this._z=(l+h)/p}else{let p=2*Math.sqrt(1+d-n-o);this._w=(a-r)/p,this._x=(s+c)/p,this._y=(l+h)/p,this._z=.25*p}return this._onChangeCallback(),this}setFromUnitVectors(e,t){let n=e.dot(t)+1;return n<Number.EPSILON?(n=0,Math.abs(e.x)>Math.abs(e.z)?(this._x=-e.y,this._y=e.x,this._z=0,this._w=n):(this._x=0,this._y=-e.z,this._z=e.y,this._w=n)):(this._x=e.y*t.z-e.z*t.y,this._y=e.z*t.x-e.x*t.z,this._z=e.x*t.y-e.y*t.x,this._w=n),this.normalize()}angleTo(e){return 2*Math.acos(Math.abs(ft(this.dot(e),-1,1)))}rotateTowards(e,t){let n=this.angleTo(e);if(n===0)return this;let r=Math.min(1,t/n);return this.slerp(e,r),this}identity(){return this.set(0,0,0,1)}invert(){return this.conjugate()}conjugate(){return this._x*=-1,this._y*=-1,this._z*=-1,this._onChangeCallback(),this}dot(e){return this._x*e._x+this._y*e._y+this._z*e._z+this._w*e._w}lengthSq(){return this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w}length(){return Math.sqrt(this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w)}normalize(){let e=this.length();return e===0?(this._x=0,this._y=0,this._z=0,this._w=1):(e=1/e,this._x=this._x*e,this._y=this._y*e,this._z=this._z*e,this._w=this._w*e),this._onChangeCallback(),this}multiply(e){return this.multiplyQuaternions(this,e)}premultiply(e){return this.multiplyQuaternions(e,this)}multiplyQuaternions(e,t){let n=e._x,r=e._y,s=e._z,a=e._w,o=t._x,l=t._y,c=t._z,h=t._w;return this._x=n*h+a*o+r*c-s*l,this._y=r*h+a*l+s*o-n*c,this._z=s*h+a*c+n*l-r*o,this._w=a*h-n*o-r*l-s*c,this._onChangeCallback(),this}slerp(e,t){if(t===0)return this;if(t===1)return this.copy(e);let n=this._x,r=this._y,s=this._z,a=this._w,o=a*e._w+n*e._x+r*e._y+s*e._z;if(o<0?(this._w=-e._w,this._x=-e._x,this._y=-e._y,this._z=-e._z,o=-o):this.copy(e),o>=1)return this._w=a,this._x=n,this._y=r,this._z=s,this;let l=1-o*o;if(l<=Number.EPSILON){let p=1-t;return this._w=p*a+t*this._w,this._x=p*n+t*this._x,this._y=p*r+t*this._y,this._z=p*s+t*this._z,this.normalize(),this}let c=Math.sqrt(l),h=Math.atan2(c,o),d=Math.sin((1-t)*h)/c,u=Math.sin(t*h)/c;return this._w=a*d+this._w*u,this._x=n*d+this._x*u,this._y=r*d+this._y*u,this._z=s*d+this._z*u,this._onChangeCallback(),this}slerpQuaternions(e,t,n){return this.copy(e).slerp(t,n)}random(){let e=2*Math.PI*Math.random(),t=2*Math.PI*Math.random(),n=Math.random(),r=Math.sqrt(1-n),s=Math.sqrt(n);return this.set(r*Math.sin(e),r*Math.cos(e),s*Math.sin(t),s*Math.cos(t))}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._w===this._w}fromArray(e,t=0){return this._x=e[t],this._y=e[t+1],this._z=e[t+2],this._w=e[t+3],this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._w,e}fromBufferAttribute(e,t){return this._x=e.getX(t),this._y=e.getY(t),this._z=e.getZ(t),this._w=e.getW(t),this._onChangeCallback(),this}toJSON(){return this.toArray()}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._w}},L=class i{constructor(e=0,t=0,n=0){i.prototype.isVector3=!0,this.x=e,this.y=t,this.z=n}set(e,t,n){return n===void 0&&(n=this.z),this.x=e,this.y=t,this.z=n,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this}multiplyVectors(e,t){return this.x=e.x*t.x,this.y=e.y*t.y,this.z=e.z*t.z,this}applyEuler(e){return this.applyQuaternion(mh.setFromEuler(e))}applyAxisAngle(e,t){return this.applyQuaternion(mh.setFromAxisAngle(e,t))}applyMatrix3(e){let t=this.x,n=this.y,r=this.z,s=e.elements;return this.x=s[0]*t+s[3]*n+s[6]*r,this.y=s[1]*t+s[4]*n+s[7]*r,this.z=s[2]*t+s[5]*n+s[8]*r,this}applyNormalMatrix(e){return this.applyMatrix3(e).normalize()}applyMatrix4(e){let t=this.x,n=this.y,r=this.z,s=e.elements,a=1/(s[3]*t+s[7]*n+s[11]*r+s[15]);return this.x=(s[0]*t+s[4]*n+s[8]*r+s[12])*a,this.y=(s[1]*t+s[5]*n+s[9]*r+s[13])*a,this.z=(s[2]*t+s[6]*n+s[10]*r+s[14])*a,this}applyQuaternion(e){let t=this.x,n=this.y,r=this.z,s=e.x,a=e.y,o=e.z,l=e.w,c=2*(a*r-o*n),h=2*(o*t-s*r),d=2*(s*n-a*t);return this.x=t+l*c+a*d-o*h,this.y=n+l*h+o*c-s*d,this.z=r+l*d+s*h-a*c,this}project(e){return this.applyMatrix4(e.matrixWorldInverse).applyMatrix4(e.projectionMatrix)}unproject(e){return this.applyMatrix4(e.projectionMatrixInverse).applyMatrix4(e.matrixWorld)}transformDirection(e){let t=this.x,n=this.y,r=this.z,s=e.elements;return this.x=s[0]*t+s[4]*n+s[8]*r,this.y=s[1]*t+s[5]*n+s[9]*r,this.z=s[2]*t+s[6]*n+s[10]*r,this.normalize()}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this}divideScalar(e){return this.multiplyScalar(1/e)}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this.z=Math.max(e.z,Math.min(t.z,this.z)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this.z=Math.max(e,Math.min(t,this.z)),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(Math.max(e,Math.min(t,n)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this.z=e.z+(t.z-e.z)*n,this}cross(e){return this.crossVectors(this,e)}crossVectors(e,t){let n=e.x,r=e.y,s=e.z,a=t.x,o=t.y,l=t.z;return this.x=r*l-s*o,this.y=s*a-n*l,this.z=n*o-r*a,this}projectOnVector(e){let t=e.lengthSq();if(t===0)return this.set(0,0,0);let n=e.dot(this)/t;return this.copy(e).multiplyScalar(n)}projectOnPlane(e){return Ja.copy(this).projectOnVector(e),this.sub(Ja)}reflect(e){return this.sub(Ja.copy(e).multiplyScalar(2*this.dot(e)))}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let n=this.dot(e)/t;return Math.acos(ft(n,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,n=this.y-e.y,r=this.z-e.z;return t*t+n*n+r*r}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)+Math.abs(this.z-e.z)}setFromSpherical(e){return this.setFromSphericalCoords(e.radius,e.phi,e.theta)}setFromSphericalCoords(e,t,n){let r=Math.sin(t)*e;return this.x=r*Math.sin(n),this.y=Math.cos(t)*e,this.z=r*Math.cos(n),this}setFromCylindrical(e){return this.setFromCylindricalCoords(e.radius,e.theta,e.y)}setFromCylindricalCoords(e,t,n){return this.x=e*Math.sin(t),this.y=n,this.z=e*Math.cos(t),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this}setFromMatrixScale(e){let t=this.setFromMatrixColumn(e,0).length(),n=this.setFromMatrixColumn(e,1).length(),r=this.setFromMatrixColumn(e,2).length();return this.x=t,this.y=n,this.z=r,this}setFromMatrixColumn(e,t){return this.fromArray(e.elements,4*t)}setFromMatrix3Column(e,t){return this.fromArray(e.elements,3*t)}setFromEuler(e){return this.x=e._x,this.y=e._y,this.z=e._z,this}setFromColor(e){return this.x=e.r,this.y=e.g,this.z=e.b,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this}randomDirection(){let e=Math.random()*Math.PI*2,t=2*Math.random()-1,n=Math.sqrt(1-t*t);return this.x=n*Math.cos(e),this.y=t,this.z=n*Math.sin(e),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z}},Ja=new L,mh=new kt,Vt=class{constructor(e=new L(1/0,1/0,1/0),t=new L(-1/0,-1/0,-1/0)){this.isBox3=!0,this.min=e,this.max=t}set(e,t){return this.min.copy(e),this.max.copy(t),this}setFromArray(e){this.makeEmpty();for(let t=0,n=e.length;t<n;t+=3)this.expandByPoint(Kt.fromArray(e,t));return this}setFromBufferAttribute(e){this.makeEmpty();for(let t=0,n=e.count;t<n;t++)this.expandByPoint(Kt.fromBufferAttribute(e,t));return this}setFromPoints(e){this.makeEmpty();for(let t=0,n=e.length;t<n;t++)this.expandByPoint(e[t]);return this}setFromCenterAndSize(e,t){let n=Kt.copy(t).multiplyScalar(.5);return this.min.copy(e).sub(n),this.max.copy(e).add(n),this}setFromObject(e,t=!1){return this.makeEmpty(),this.expandByObject(e,t)}clone(){return new this.constructor().copy(this)}copy(e){return this.min.copy(e.min),this.max.copy(e.max),this}makeEmpty(){return this.min.x=this.min.y=this.min.z=1/0,this.max.x=this.max.y=this.max.z=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z}getCenter(e){return this.isEmpty()?e.set(0,0,0):e.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(e){return this.isEmpty()?e.set(0,0,0):e.subVectors(this.max,this.min)}expandByPoint(e){return this.min.min(e),this.max.max(e),this}expandByVector(e){return this.min.sub(e),this.max.add(e),this}expandByScalar(e){return this.min.addScalar(-e),this.max.addScalar(e),this}expandByObject(e,t=!1){e.updateWorldMatrix(!1,!1);let n=e.geometry;if(n!==void 0){let s=n.getAttribute("position");if(t===!0&&s!==void 0&&e.isInstancedMesh!==!0)for(let a=0,o=s.count;a<o;a++)e.isMesh===!0?e.getVertexPosition(a,Kt):Kt.fromBufferAttribute(s,a),Kt.applyMatrix4(e.matrixWorld),this.expandByPoint(Kt);else e.boundingBox!==void 0?(e.boundingBox===null&&e.computeBoundingBox(),is.copy(e.boundingBox)):(n.boundingBox===null&&n.computeBoundingBox(),is.copy(n.boundingBox)),is.applyMatrix4(e.matrixWorld),this.union(is)}let r=e.children;for(let s=0,a=r.length;s<a;s++)this.expandByObject(r[s],t);return this}containsPoint(e){return e.x>=this.min.x&&e.x<=this.max.x&&e.y>=this.min.y&&e.y<=this.max.y&&e.z>=this.min.z&&e.z<=this.max.z}containsBox(e){return this.min.x<=e.min.x&&e.max.x<=this.max.x&&this.min.y<=e.min.y&&e.max.y<=this.max.y&&this.min.z<=e.min.z&&e.max.z<=this.max.z}getParameter(e,t){return t.set((e.x-this.min.x)/(this.max.x-this.min.x),(e.y-this.min.y)/(this.max.y-this.min.y),(e.z-this.min.z)/(this.max.z-this.min.z))}intersectsBox(e){return e.max.x>=this.min.x&&e.min.x<=this.max.x&&e.max.y>=this.min.y&&e.min.y<=this.max.y&&e.max.z>=this.min.z&&e.min.z<=this.max.z}intersectsSphere(e){return this.clampPoint(e.center,Kt),Kt.distanceToSquared(e.center)<=e.radius*e.radius}intersectsPlane(e){let t,n;return e.normal.x>0?(t=e.normal.x*this.min.x,n=e.normal.x*this.max.x):(t=e.normal.x*this.max.x,n=e.normal.x*this.min.x),e.normal.y>0?(t+=e.normal.y*this.min.y,n+=e.normal.y*this.max.y):(t+=e.normal.y*this.max.y,n+=e.normal.y*this.min.y),e.normal.z>0?(t+=e.normal.z*this.min.z,n+=e.normal.z*this.max.z):(t+=e.normal.z*this.max.z,n+=e.normal.z*this.min.z),t<=-e.constant&&n>=-e.constant}intersectsTriangle(e){if(this.isEmpty())return!1;this.getCenter(vr),ns.subVectors(this.max,vr),Cn.subVectors(e.a,vr),Rn.subVectors(e.b,vr),Pn.subVectors(e.c,vr),Pi.subVectors(Rn,Cn),Li.subVectors(Pn,Rn),en.subVectors(Cn,Pn);let t=[0,-Pi.z,Pi.y,0,-Li.z,Li.y,0,-en.z,en.y,Pi.z,0,-Pi.x,Li.z,0,-Li.x,en.z,0,-en.x,-Pi.y,Pi.x,0,-Li.y,Li.x,0,-en.y,en.x,0];return!!$a(t,Cn,Rn,Pn,ns)&&(t=[1,0,0,0,1,0,0,0,1],!!$a(t,Cn,Rn,Pn,ns)&&(rs.crossVectors(Pi,Li),t=[rs.x,rs.y,rs.z],$a(t,Cn,Rn,Pn,ns)))}clampPoint(e,t){return t.copy(e).clamp(this.min,this.max)}distanceToPoint(e){return this.clampPoint(e,Kt).distanceTo(e)}getBoundingSphere(e){return this.isEmpty()?e.makeEmpty():(this.getCenter(e.center),e.radius=.5*this.getSize(Kt).length()),e}intersect(e){return this.min.max(e.min),this.max.min(e.max),this.isEmpty()&&this.makeEmpty(),this}union(e){return this.min.min(e.min),this.max.max(e.max),this}applyMatrix4(e){return this.isEmpty()||(gi[0].set(this.min.x,this.min.y,this.min.z).applyMatrix4(e),gi[1].set(this.min.x,this.min.y,this.max.z).applyMatrix4(e),gi[2].set(this.min.x,this.max.y,this.min.z).applyMatrix4(e),gi[3].set(this.min.x,this.max.y,this.max.z).applyMatrix4(e),gi[4].set(this.max.x,this.min.y,this.min.z).applyMatrix4(e),gi[5].set(this.max.x,this.min.y,this.max.z).applyMatrix4(e),gi[6].set(this.max.x,this.max.y,this.min.z).applyMatrix4(e),gi[7].set(this.max.x,this.max.y,this.max.z).applyMatrix4(e),this.setFromPoints(gi)),this}translate(e){return this.min.add(e),this.max.add(e),this}equals(e){return e.min.equals(this.min)&&e.max.equals(this.max)}},gi=[new L,new L,new L,new L,new L,new L,new L,new L],Kt=new L,is=new Vt,Cn=new L,Rn=new L,Pn=new L,Pi=new L,Li=new L,en=new L,vr=new L,ns=new L,rs=new L,tn=new L;function $a(i,e,t,n,r){for(let s=0,a=i.length-3;s<=a;s+=3){tn.fromArray(i,s);let o=r.x*Math.abs(tn.x)+r.y*Math.abs(tn.y)+r.z*Math.abs(tn.z),l=e.dot(tn),c=t.dot(tn),h=n.dot(tn);if(Math.max(-Math.max(l,c,h),Math.min(l,c,h))>o)return!1}return!0}var Zd=new Vt,yr=new L,Qa=new L,pi=class{constructor(e=new L,t=-1){this.isSphere=!0,this.center=e,this.radius=t}set(e,t){return this.center.copy(e),this.radius=t,this}setFromPoints(e,t){let n=this.center;t!==void 0?n.copy(t):Zd.setFromPoints(e).getCenter(n);let r=0;for(let s=0,a=e.length;s<a;s++)r=Math.max(r,n.distanceToSquared(e[s]));return this.radius=Math.sqrt(r),this}copy(e){return this.center.copy(e.center),this.radius=e.radius,this}isEmpty(){return this.radius<0}makeEmpty(){return this.center.set(0,0,0),this.radius=-1,this}containsPoint(e){return e.distanceToSquared(this.center)<=this.radius*this.radius}distanceToPoint(e){return e.distanceTo(this.center)-this.radius}intersectsSphere(e){let t=this.radius+e.radius;return e.center.distanceToSquared(this.center)<=t*t}intersectsBox(e){return e.intersectsSphere(this)}intersectsPlane(e){return Math.abs(e.distanceToPoint(this.center))<=this.radius}clampPoint(e,t){let n=this.center.distanceToSquared(e);return t.copy(e),n>this.radius*this.radius&&(t.sub(this.center).normalize(),t.multiplyScalar(this.radius).add(this.center)),t}getBoundingBox(e){return this.isEmpty()?(e.makeEmpty(),e):(e.set(this.center,this.center),e.expandByScalar(this.radius),e)}applyMatrix4(e){return this.center.applyMatrix4(e),this.radius=this.radius*e.getMaxScaleOnAxis(),this}translate(e){return this.center.add(e),this}expandByPoint(e){if(this.isEmpty())return this.center.copy(e),this.radius=0,this;yr.subVectors(e,this.center);let t=yr.lengthSq();if(t>this.radius*this.radius){let n=Math.sqrt(t),r=.5*(n-this.radius);this.center.addScaledVector(yr,r/n),this.radius+=r}return this}union(e){return e.isEmpty()?this:this.isEmpty()?(this.copy(e),this):(this.center.equals(e.center)===!0?this.radius=Math.max(this.radius,e.radius):(Qa.subVectors(e.center,this.center).setLength(e.radius),this.expandByPoint(yr.copy(e.center).add(Qa)),this.expandByPoint(yr.copy(e.center).sub(Qa))),this)}equals(e){return e.center.equals(this.center)&&e.radius===this.radius}clone(){return new this.constructor().copy(this)}},vi=new L,eo=new L,ss=new L,Ii=new L,to=new L,as=new L,io=new L,un=class{constructor(e=new L,t=new L(0,0,-1)){this.origin=e,this.direction=t}set(e,t){return this.origin.copy(e),this.direction.copy(t),this}copy(e){return this.origin.copy(e.origin),this.direction.copy(e.direction),this}at(e,t){return t.copy(this.origin).addScaledVector(this.direction,e)}lookAt(e){return this.direction.copy(e).sub(this.origin).normalize(),this}recast(e){return this.origin.copy(this.at(e,vi)),this}closestPointToPoint(e,t){t.subVectors(e,this.origin);let n=t.dot(this.direction);return n<0?t.copy(this.origin):t.copy(this.origin).addScaledVector(this.direction,n)}distanceToPoint(e){return Math.sqrt(this.distanceSqToPoint(e))}distanceSqToPoint(e){let t=vi.subVectors(e,this.origin).dot(this.direction);return t<0?this.origin.distanceToSquared(e):(vi.copy(this.origin).addScaledVector(this.direction,t),vi.distanceToSquared(e))}distanceSqToSegment(e,t,n,r){eo.copy(e).add(t).multiplyScalar(.5),ss.copy(t).sub(e).normalize(),Ii.copy(this.origin).sub(eo);let s=.5*e.distanceTo(t),a=-this.direction.dot(ss),o=Ii.dot(this.direction),l=-Ii.dot(ss),c=Ii.lengthSq(),h=Math.abs(1-a*a),d,u,p,m;if(h>0)if(d=a*l-o,u=a*o-l,m=s*h,d>=0)if(u>=-m)if(u<=m){let v=1/h;d*=v,u*=v,p=d*(d+a*u+2*o)+u*(a*d+u+2*l)+c}else u=s,d=Math.max(0,-(a*u+o)),p=-d*d+u*(u+2*l)+c;else u=-s,d=Math.max(0,-(a*u+o)),p=-d*d+u*(u+2*l)+c;else u<=-m?(d=Math.max(0,-(-a*s+o)),u=d>0?-s:Math.min(Math.max(-s,-l),s),p=-d*d+u*(u+2*l)+c):u<=m?(d=0,u=Math.min(Math.max(-s,-l),s),p=u*(u+2*l)+c):(d=Math.max(0,-(a*s+o)),u=d>0?s:Math.min(Math.max(-s,-l),s),p=-d*d+u*(u+2*l)+c);else u=a>0?-s:s,d=Math.max(0,-(a*u+o)),p=-d*d+u*(u+2*l)+c;return n&&n.copy(this.origin).addScaledVector(this.direction,d),r&&r.copy(eo).addScaledVector(ss,u),p}intersectSphere(e,t){vi.subVectors(e.center,this.origin);let n=vi.dot(this.direction),r=vi.dot(vi)-n*n,s=e.radius*e.radius;if(r>s)return null;let a=Math.sqrt(s-r),o=n-a,l=n+a;return l<0?null:o<0?this.at(l,t):this.at(o,t)}intersectsSphere(e){return this.distanceSqToPoint(e.center)<=e.radius*e.radius}distanceToPlane(e){let t=e.normal.dot(this.direction);if(t===0)return e.distanceToPoint(this.origin)===0?0:null;let n=-(this.origin.dot(e.normal)+e.constant)/t;return n>=0?n:null}intersectPlane(e,t){let n=this.distanceToPlane(e);return n===null?null:this.at(n,t)}intersectsPlane(e){let t=e.distanceToPoint(this.origin);return t===0?!0:e.normal.dot(this.direction)*t<0}intersectBox(e,t){let n,r,s,a,o,l,c=1/this.direction.x,h=1/this.direction.y,d=1/this.direction.z,u=this.origin;return c>=0?(n=(e.min.x-u.x)*c,r=(e.max.x-u.x)*c):(n=(e.max.x-u.x)*c,r=(e.min.x-u.x)*c),h>=0?(s=(e.min.y-u.y)*h,a=(e.max.y-u.y)*h):(s=(e.max.y-u.y)*h,a=(e.min.y-u.y)*h),n>a||s>r?null:((s>n||isNaN(n))&&(n=s),(a<r||isNaN(r))&&(r=a),d>=0?(o=(e.min.z-u.z)*d,l=(e.max.z-u.z)*d):(o=(e.max.z-u.z)*d,l=(e.min.z-u.z)*d),n>l||o>r?null:((o>n||n!=n)&&(n=o),(l<r||r!=r)&&(r=l),r<0?null:this.at(n>=0?n:r,t)))}intersectsBox(e){return this.intersectBox(e,vi)!==null}intersectTriangle(e,t,n,r,s){to.subVectors(t,e),as.subVectors(n,e),io.crossVectors(to,as);let a,o=this.direction.dot(io);if(o>0){if(r)return null;a=1}else{if(!(o<0))return null;a=-1,o=-o}Ii.subVectors(this.origin,e);let l=a*this.direction.dot(as.crossVectors(Ii,as));if(l<0)return null;let c=a*this.direction.dot(to.cross(Ii));if(c<0||l+c>o)return null;let h=-a*Ii.dot(io);return h<0?null:this.at(h/o,s)}applyMatrix4(e){return this.origin.applyMatrix4(e),this.direction.transformDirection(e),this}equals(e){return e.origin.equals(this.origin)&&e.direction.equals(this.direction)}clone(){return new this.constructor().copy(this)}},fe=class i{constructor(e,t,n,r,s,a,o,l,c,h,d,u,p,m,v,g){i.prototype.isMatrix4=!0,this.elements=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],e!==void 0&&this.set(e,t,n,r,s,a,o,l,c,h,d,u,p,m,v,g)}set(e,t,n,r,s,a,o,l,c,h,d,u,p,m,v,g){let f=this.elements;return f[0]=e,f[4]=t,f[8]=n,f[12]=r,f[1]=s,f[5]=a,f[9]=o,f[13]=l,f[2]=c,f[6]=h,f[10]=d,f[14]=u,f[3]=p,f[7]=m,f[11]=v,f[15]=g,this}identity(){return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1),this}clone(){return new i().fromArray(this.elements)}copy(e){let t=this.elements,n=e.elements;return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],t[9]=n[9],t[10]=n[10],t[11]=n[11],t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15],this}copyPosition(e){let t=this.elements,n=e.elements;return t[12]=n[12],t[13]=n[13],t[14]=n[14],this}setFromMatrix3(e){let t=e.elements;return this.set(t[0],t[3],t[6],0,t[1],t[4],t[7],0,t[2],t[5],t[8],0,0,0,0,1),this}extractBasis(e,t,n){return e.setFromMatrixColumn(this,0),t.setFromMatrixColumn(this,1),n.setFromMatrixColumn(this,2),this}makeBasis(e,t,n){return this.set(e.x,t.x,n.x,0,e.y,t.y,n.y,0,e.z,t.z,n.z,0,0,0,0,1),this}extractRotation(e){let t=this.elements,n=e.elements,r=1/Ln.setFromMatrixColumn(e,0).length(),s=1/Ln.setFromMatrixColumn(e,1).length(),a=1/Ln.setFromMatrixColumn(e,2).length();return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t[3]=0,t[4]=n[4]*s,t[5]=n[5]*s,t[6]=n[6]*s,t[7]=0,t[8]=n[8]*a,t[9]=n[9]*a,t[10]=n[10]*a,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromEuler(e){let t=this.elements,n=e.x,r=e.y,s=e.z,a=Math.cos(n),o=Math.sin(n),l=Math.cos(r),c=Math.sin(r),h=Math.cos(s),d=Math.sin(s);if(e.order==="XYZ"){let u=a*h,p=a*d,m=o*h,v=o*d;t[0]=l*h,t[4]=-l*d,t[8]=c,t[1]=p+m*c,t[5]=u-v*c,t[9]=-o*l,t[2]=v-u*c,t[6]=m+p*c,t[10]=a*l}else if(e.order==="YXZ"){let u=l*h,p=l*d,m=c*h,v=c*d;t[0]=u+v*o,t[4]=m*o-p,t[8]=a*c,t[1]=a*d,t[5]=a*h,t[9]=-o,t[2]=p*o-m,t[6]=v+u*o,t[10]=a*l}else if(e.order==="ZXY"){let u=l*h,p=l*d,m=c*h,v=c*d;t[0]=u-v*o,t[4]=-a*d,t[8]=m+p*o,t[1]=p+m*o,t[5]=a*h,t[9]=v-u*o,t[2]=-a*c,t[6]=o,t[10]=a*l}else if(e.order==="ZYX"){let u=a*h,p=a*d,m=o*h,v=o*d;t[0]=l*h,t[4]=m*c-p,t[8]=u*c+v,t[1]=l*d,t[5]=v*c+u,t[9]=p*c-m,t[2]=-c,t[6]=o*l,t[10]=a*l}else if(e.order==="YZX"){let u=a*l,p=a*c,m=o*l,v=o*c;t[0]=l*h,t[4]=v-u*d,t[8]=m*d+p,t[1]=d,t[5]=a*h,t[9]=-o*h,t[2]=-c*h,t[6]=p*d+m,t[10]=u-v*d}else if(e.order==="XZY"){let u=a*l,p=a*c,m=o*l,v=o*c;t[0]=l*h,t[4]=-d,t[8]=c*h,t[1]=u*d+v,t[5]=a*h,t[9]=p*d-m,t[2]=m*d-p,t[6]=o*h,t[10]=v*d+u}return t[3]=0,t[7]=0,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromQuaternion(e){return this.compose(Kd,e,Jd)}lookAt(e,t,n){let r=this.elements;return Rt.subVectors(e,t),Rt.lengthSq()===0&&(Rt.z=1),Rt.normalize(),Ui.crossVectors(n,Rt),Ui.lengthSq()===0&&(Math.abs(n.z)===1?Rt.x+=1e-4:Rt.z+=1e-4,Rt.normalize(),Ui.crossVectors(n,Rt)),Ui.normalize(),os.crossVectors(Rt,Ui),r[0]=Ui.x,r[4]=os.x,r[8]=Rt.x,r[1]=Ui.y,r[5]=os.y,r[9]=Rt.y,r[2]=Ui.z,r[6]=os.z,r[10]=Rt.z,this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let n=e.elements,r=t.elements,s=this.elements,a=n[0],o=n[4],l=n[8],c=n[12],h=n[1],d=n[5],u=n[9],p=n[13],m=n[2],v=n[6],g=n[10],f=n[14],y=n[3],x=n[7],M=n[11],A=n[15],b=r[0],S=r[4],E=r[8],_=r[12],T=r[1],w=r[5],C=r[9],I=r[13],D=r[2],z=r[6],j=r[10],ee=r[14],$=r[3],W=r[7],ie=r[11],G=r[15];return s[0]=a*b+o*T+l*D+c*$,s[4]=a*S+o*w+l*z+c*W,s[8]=a*E+o*C+l*j+c*ie,s[12]=a*_+o*I+l*ee+c*G,s[1]=h*b+d*T+u*D+p*$,s[5]=h*S+d*w+u*z+p*W,s[9]=h*E+d*C+u*j+p*ie,s[13]=h*_+d*I+u*ee+p*G,s[2]=m*b+v*T+g*D+f*$,s[6]=m*S+v*w+g*z+f*W,s[10]=m*E+v*C+g*j+f*ie,s[14]=m*_+v*I+g*ee+f*G,s[3]=y*b+x*T+M*D+A*$,s[7]=y*S+x*w+M*z+A*W,s[11]=y*E+x*C+M*j+A*ie,s[15]=y*_+x*I+M*ee+A*G,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[4]*=e,t[8]*=e,t[12]*=e,t[1]*=e,t[5]*=e,t[9]*=e,t[13]*=e,t[2]*=e,t[6]*=e,t[10]*=e,t[14]*=e,t[3]*=e,t[7]*=e,t[11]*=e,t[15]*=e,this}determinant(){let e=this.elements,t=e[0],n=e[4],r=e[8],s=e[12],a=e[1],o=e[5],l=e[9],c=e[13],h=e[2],d=e[6],u=e[10],p=e[14];return e[3]*(+s*l*d-r*c*d-s*o*u+n*c*u+r*o*p-n*l*p)+e[7]*(+t*l*p-t*c*u+s*a*u-r*a*p+r*c*h-s*l*h)+e[11]*(+t*c*d-t*o*p-s*a*d+n*a*p+s*o*h-n*c*h)+e[15]*(-r*o*h-t*l*d+t*o*u+r*a*d-n*a*u+n*l*h)}transpose(){let e=this.elements,t;return t=e[1],e[1]=e[4],e[4]=t,t=e[2],e[2]=e[8],e[8]=t,t=e[6],e[6]=e[9],e[9]=t,t=e[3],e[3]=e[12],e[12]=t,t=e[7],e[7]=e[13],e[13]=t,t=e[11],e[11]=e[14],e[14]=t,this}setPosition(e,t,n){let r=this.elements;return e.isVector3?(r[12]=e.x,r[13]=e.y,r[14]=e.z):(r[12]=e,r[13]=t,r[14]=n),this}invert(){let e=this.elements,t=e[0],n=e[1],r=e[2],s=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8],d=e[9],u=e[10],p=e[11],m=e[12],v=e[13],g=e[14],f=e[15],y=d*g*c-v*u*c+v*l*p-o*g*p-d*l*f+o*u*f,x=m*u*c-h*g*c-m*l*p+a*g*p+h*l*f-a*u*f,M=h*v*c-m*d*c+m*o*p-a*v*p-h*o*f+a*d*f,A=m*d*l-h*v*l-m*o*u+a*v*u+h*o*g-a*d*g,b=t*y+n*x+r*M+s*A;if(b===0)return this.set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);let S=1/b;return e[0]=y*S,e[1]=(v*u*s-d*g*s-v*r*p+n*g*p+d*r*f-n*u*f)*S,e[2]=(o*g*s-v*l*s+v*r*c-n*g*c-o*r*f+n*l*f)*S,e[3]=(d*l*s-o*u*s-d*r*c+n*u*c+o*r*p-n*l*p)*S,e[4]=x*S,e[5]=(h*g*s-m*u*s+m*r*p-t*g*p-h*r*f+t*u*f)*S,e[6]=(m*l*s-a*g*s-m*r*c+t*g*c+a*r*f-t*l*f)*S,e[7]=(a*u*s-h*l*s+h*r*c-t*u*c-a*r*p+t*l*p)*S,e[8]=M*S,e[9]=(m*d*s-h*v*s-m*n*p+t*v*p+h*n*f-t*d*f)*S,e[10]=(a*v*s-m*o*s+m*n*c-t*v*c-a*n*f+t*o*f)*S,e[11]=(h*o*s-a*d*s-h*n*c+t*d*c+a*n*p-t*o*p)*S,e[12]=A*S,e[13]=(h*v*r-m*d*r+m*n*u-t*v*u-h*n*g+t*d*g)*S,e[14]=(m*o*r-a*v*r-m*n*l+t*v*l+a*n*g-t*o*g)*S,e[15]=(a*d*r-h*o*r+h*n*l-t*d*l-a*n*u+t*o*u)*S,this}scale(e){let t=this.elements,n=e.x,r=e.y,s=e.z;return t[0]*=n,t[4]*=r,t[8]*=s,t[1]*=n,t[5]*=r,t[9]*=s,t[2]*=n,t[6]*=r,t[10]*=s,t[3]*=n,t[7]*=r,t[11]*=s,this}getMaxScaleOnAxis(){let e=this.elements,t=e[0]*e[0]+e[1]*e[1]+e[2]*e[2],n=e[4]*e[4]+e[5]*e[5]+e[6]*e[6],r=e[8]*e[8]+e[9]*e[9]+e[10]*e[10];return Math.sqrt(Math.max(t,n,r))}makeTranslation(e,t,n){return e.isVector3?this.set(1,0,0,e.x,0,1,0,e.y,0,0,1,e.z,0,0,0,1):this.set(1,0,0,e,0,1,0,t,0,0,1,n,0,0,0,1),this}makeRotationX(e){let t=Math.cos(e),n=Math.sin(e);return this.set(1,0,0,0,0,t,-n,0,0,n,t,0,0,0,0,1),this}makeRotationY(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,0,n,0,0,1,0,0,-n,0,t,0,0,0,0,1),this}makeRotationZ(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,-n,0,0,n,t,0,0,0,0,1,0,0,0,0,1),this}makeRotationAxis(e,t){let n=Math.cos(t),r=Math.sin(t),s=1-n,a=e.x,o=e.y,l=e.z,c=s*a,h=s*o;return this.set(c*a+n,c*o-r*l,c*l+r*o,0,c*o+r*l,h*o+n,h*l-r*a,0,c*l-r*o,h*l+r*a,s*l*l+n,0,0,0,0,1),this}makeScale(e,t,n){return this.set(e,0,0,0,0,t,0,0,0,0,n,0,0,0,0,1),this}makeShear(e,t,n,r,s,a){return this.set(1,n,s,0,e,1,a,0,t,r,1,0,0,0,0,1),this}compose(e,t,n){let r=this.elements,s=t._x,a=t._y,o=t._z,l=t._w,c=s+s,h=a+a,d=o+o,u=s*c,p=s*h,m=s*d,v=a*h,g=a*d,f=o*d,y=l*c,x=l*h,M=l*d,A=n.x,b=n.y,S=n.z;return r[0]=(1-(v+f))*A,r[1]=(p+M)*A,r[2]=(m-x)*A,r[3]=0,r[4]=(p-M)*b,r[5]=(1-(u+f))*b,r[6]=(g+y)*b,r[7]=0,r[8]=(m+x)*S,r[9]=(g-y)*S,r[10]=(1-(u+v))*S,r[11]=0,r[12]=e.x,r[13]=e.y,r[14]=e.z,r[15]=1,this}decompose(e,t,n){let r=this.elements,s=Ln.set(r[0],r[1],r[2]).length(),a=Ln.set(r[4],r[5],r[6]).length(),o=Ln.set(r[8],r[9],r[10]).length();this.determinant()<0&&(s=-s),e.x=r[12],e.y=r[13],e.z=r[14],Jt.copy(this);let l=1/s,c=1/a,h=1/o;return Jt.elements[0]*=l,Jt.elements[1]*=l,Jt.elements[2]*=l,Jt.elements[4]*=c,Jt.elements[5]*=c,Jt.elements[6]*=c,Jt.elements[8]*=h,Jt.elements[9]*=h,Jt.elements[10]*=h,t.setFromRotationMatrix(Jt),n.x=s,n.y=a,n.z=o,this}makePerspective(e,t,n,r,s,a,o=2e3){let l=this.elements,c=2*s/(t-e),h=2*s/(n-r),d=(t+e)/(t-e),u=(n+r)/(n-r),p,m;if(o===Yn)p=-(a+s)/(a-s),m=-2*a*s/(a-s);else{if(o!==Hs)throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: "+o);p=-a/(a-s),m=-a*s/(a-s)}return l[0]=c,l[4]=0,l[8]=d,l[12]=0,l[1]=0,l[5]=h,l[9]=u,l[13]=0,l[2]=0,l[6]=0,l[10]=p,l[14]=m,l[3]=0,l[7]=0,l[11]=-1,l[15]=0,this}makeOrthographic(e,t,n,r,s,a,o=2e3){let l=this.elements,c=1/(t-e),h=1/(n-r),d=1/(a-s),u=(t+e)*c,p=(n+r)*h,m,v;if(o===Yn)m=(a+s)*d,v=-2*d;else{if(o!==Hs)throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: "+o);m=s*d,v=-1*d}return l[0]=2*c,l[4]=0,l[8]=0,l[12]=-u,l[1]=0,l[5]=2*h,l[9]=0,l[13]=-p,l[2]=0,l[6]=0,l[10]=v,l[14]=-m,l[3]=0,l[7]=0,l[11]=0,l[15]=1,this}equals(e){let t=this.elements,n=e.elements;for(let r=0;r<16;r++)if(t[r]!==n[r])return!1;return!0}fromArray(e,t=0){for(let n=0;n<16;n++)this.elements[n]=e[n+t];return this}toArray(e=[],t=0){let n=this.elements;return e[t]=n[0],e[t+1]=n[1],e[t+2]=n[2],e[t+3]=n[3],e[t+4]=n[4],e[t+5]=n[5],e[t+6]=n[6],e[t+7]=n[7],e[t+8]=n[8],e[t+9]=n[9],e[t+10]=n[10],e[t+11]=n[11],e[t+12]=n[12],e[t+13]=n[13],e[t+14]=n[14],e[t+15]=n[15],e}},Ln=new L,Jt=new fe,Kd=new L(0,0,0),Jd=new L(1,1,1),Ui=new L,os=new L,Rt=new L,gh=new fe,vh=new kt,Ht=class i{constructor(e=0,t=0,n=0,r=i.DEFAULT_ORDER){this.isEuler=!0,this._x=e,this._y=t,this._z=n,this._order=r}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get order(){return this._order}set order(e){this._order=e,this._onChangeCallback()}set(e,t,n,r=this._order){return this._x=e,this._y=t,this._z=n,this._order=r,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._order)}copy(e){return this._x=e._x,this._y=e._y,this._z=e._z,this._order=e._order,this._onChangeCallback(),this}setFromRotationMatrix(e,t=this._order,n=!0){let r=e.elements,s=r[0],a=r[4],o=r[8],l=r[1],c=r[5],h=r[9],d=r[2],u=r[6],p=r[10];switch(t){case"XYZ":this._y=Math.asin(ft(o,-1,1)),Math.abs(o)<.9999999?(this._x=Math.atan2(-h,p),this._z=Math.atan2(-a,s)):(this._x=Math.atan2(u,c),this._z=0);break;case"YXZ":this._x=Math.asin(-ft(h,-1,1)),Math.abs(h)<.9999999?(this._y=Math.atan2(o,p),this._z=Math.atan2(l,c)):(this._y=Math.atan2(-d,s),this._z=0);break;case"ZXY":this._x=Math.asin(ft(u,-1,1)),Math.abs(u)<.9999999?(this._y=Math.atan2(-d,p),this._z=Math.atan2(-a,c)):(this._y=0,this._z=Math.atan2(l,s));break;case"ZYX":this._y=Math.asin(-ft(d,-1,1)),Math.abs(d)<.9999999?(this._x=Math.atan2(u,p),this._z=Math.atan2(l,s)):(this._x=0,this._z=Math.atan2(-a,c));break;case"YZX":this._z=Math.asin(ft(l,-1,1)),Math.abs(l)<.9999999?(this._x=Math.atan2(-h,c),this._y=Math.atan2(-d,s)):(this._x=0,this._y=Math.atan2(o,p));break;case"XZY":this._z=Math.asin(-ft(a,-1,1)),Math.abs(a)<.9999999?(this._x=Math.atan2(u,c),this._y=Math.atan2(o,s)):(this._x=Math.atan2(-h,p),this._y=0);break;default:console.warn("THREE.Euler: .setFromRotationMatrix() encountered an unknown order: "+t)}return this._order=t,n===!0&&this._onChangeCallback(),this}setFromQuaternion(e,t,n){return gh.makeRotationFromQuaternion(e),this.setFromRotationMatrix(gh,t,n)}setFromVector3(e,t=this._order){return this.set(e.x,e.y,e.z,t)}reorder(e){return vh.setFromEuler(this),this.setFromQuaternion(vh,e)}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._order===this._order}fromArray(e){return this._x=e[0],this._y=e[1],this._z=e[2],e[3]!==void 0&&(this._order=e[3]),this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._order,e}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._order}};Ht.DEFAULT_ORDER="XYZ";var Lr=class{constructor(){this.mask=1}set(e){this.mask=(1<<e|0)>>>0}enable(e){this.mask|=1<<e|0}enableAll(){this.mask=-1}toggle(e){this.mask^=1<<e|0}disable(e){this.mask&=~(1<<e|0)}disableAll(){this.mask=0}test(e){return(this.mask&e.mask)!=0}isEnabled(e){return(this.mask&(1<<e|0))!=0}},$d=0,yh=new L,In=new kt,yi=new fe,ls=new L,xr=new L,Qd=new L,ep=new kt,xh=new L(1,0,0),_h=new L(0,1,0),Mh=new L(0,0,1),bh={type:"added"},tp={type:"removed"},Un={type:"childadded",child:null},no={type:"childremoved",child:null},xt=class i extends zi{constructor(){super(),this.isObject3D=!0,Object.defineProperty(this,"id",{value:$d++}),this.uuid=nr(),this.name="",this.type="Object3D",this.parent=null,this.children=[],this.up=i.DEFAULT_UP.clone();let e=new L,t=new Ht,n=new kt,r=new L(1,1,1);t._onChange(function(){n.setFromEuler(t,!1)}),n._onChange(function(){t.setFromQuaternion(n,void 0,!1)}),Object.defineProperties(this,{position:{configurable:!0,enumerable:!0,value:e},rotation:{configurable:!0,enumerable:!0,value:t},quaternion:{configurable:!0,enumerable:!0,value:n},scale:{configurable:!0,enumerable:!0,value:r},modelViewMatrix:{value:new fe},normalMatrix:{value:new Le}}),this.matrix=new fe,this.matrixWorld=new fe,this.matrixAutoUpdate=i.DEFAULT_MATRIX_AUTO_UPDATE,this.matrixWorldAutoUpdate=i.DEFAULT_MATRIX_WORLD_AUTO_UPDATE,this.matrixWorldNeedsUpdate=!1,this.layers=new Lr,this.visible=!0,this.castShadow=!1,this.receiveShadow=!1,this.frustumCulled=!0,this.renderOrder=0,this.animations=[],this.userData={}}onBeforeShadow(){}onAfterShadow(){}onBeforeRender(){}onAfterRender(){}applyMatrix4(e){this.matrixAutoUpdate&&this.updateMatrix(),this.matrix.premultiply(e),this.matrix.decompose(this.position,this.quaternion,this.scale)}applyQuaternion(e){return this.quaternion.premultiply(e),this}setRotationFromAxisAngle(e,t){this.quaternion.setFromAxisAngle(e,t)}setRotationFromEuler(e){this.quaternion.setFromEuler(e,!0)}setRotationFromMatrix(e){this.quaternion.setFromRotationMatrix(e)}setRotationFromQuaternion(e){this.quaternion.copy(e)}rotateOnAxis(e,t){return In.setFromAxisAngle(e,t),this.quaternion.multiply(In),this}rotateOnWorldAxis(e,t){return In.setFromAxisAngle(e,t),this.quaternion.premultiply(In),this}rotateX(e){return this.rotateOnAxis(xh,e)}rotateY(e){return this.rotateOnAxis(_h,e)}rotateZ(e){return this.rotateOnAxis(Mh,e)}translateOnAxis(e,t){return yh.copy(e).applyQuaternion(this.quaternion),this.position.add(yh.multiplyScalar(t)),this}translateX(e){return this.translateOnAxis(xh,e)}translateY(e){return this.translateOnAxis(_h,e)}translateZ(e){return this.translateOnAxis(Mh,e)}localToWorld(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(this.matrixWorld)}worldToLocal(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(yi.copy(this.matrixWorld).invert())}lookAt(e,t,n){e.isVector3?ls.copy(e):ls.set(e,t,n);let r=this.parent;this.updateWorldMatrix(!0,!1),xr.setFromMatrixPosition(this.matrixWorld),this.isCamera||this.isLight?yi.lookAt(xr,ls,this.up):yi.lookAt(ls,xr,this.up),this.quaternion.setFromRotationMatrix(yi),r&&(yi.extractRotation(r.matrixWorld),In.setFromRotationMatrix(yi),this.quaternion.premultiply(In.invert()))}add(e){if(arguments.length>1){for(let t=0;t<arguments.length;t++)this.add(arguments[t]);return this}return e===this?(console.error("THREE.Object3D.add: object can't be added as a child of itself.",e),this):(e&&e.isObject3D?(e.removeFromParent(),e.parent=this,this.children.push(e),e.dispatchEvent(bh),Un.child=e,this.dispatchEvent(Un),Un.child=null):console.error("THREE.Object3D.add: object not an instance of THREE.Object3D.",e),this)}remove(e){if(arguments.length>1){for(let n=0;n<arguments.length;n++)this.remove(arguments[n]);return this}let t=this.children.indexOf(e);return t!==-1&&(e.parent=null,this.children.splice(t,1),e.dispatchEvent(tp),no.child=e,this.dispatchEvent(no),no.child=null),this}removeFromParent(){let e=this.parent;return e!==null&&e.remove(this),this}clear(){return this.remove(...this.children)}attach(e){return this.updateWorldMatrix(!0,!1),yi.copy(this.matrixWorld).invert(),e.parent!==null&&(e.parent.updateWorldMatrix(!0,!1),yi.multiply(e.parent.matrixWorld)),e.applyMatrix4(yi),e.removeFromParent(),e.parent=this,this.children.push(e),e.updateWorldMatrix(!1,!0),e.dispatchEvent(bh),Un.child=e,this.dispatchEvent(Un),Un.child=null,this}getObjectById(e){return this.getObjectByProperty("id",e)}getObjectByName(e){return this.getObjectByProperty("name",e)}getObjectByProperty(e,t){if(this[e]===t)return this;for(let n=0,r=this.children.length;n<r;n++){let s=this.children[n].getObjectByProperty(e,t);if(s!==void 0)return s}}getObjectsByProperty(e,t,n=[]){this[e]===t&&n.push(this);let r=this.children;for(let s=0,a=r.length;s<a;s++)r[s].getObjectsByProperty(e,t,n);return n}getWorldPosition(e){return this.updateWorldMatrix(!0,!1),e.setFromMatrixPosition(this.matrixWorld)}getWorldQuaternion(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(xr,e,Qd),e}getWorldScale(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(xr,ep,e),e}getWorldDirection(e){this.updateWorldMatrix(!0,!1);let t=this.matrixWorld.elements;return e.set(t[8],t[9],t[10]).normalize()}raycast(){}traverse(e){e(this);let t=this.children;for(let n=0,r=t.length;n<r;n++)t[n].traverse(e)}traverseVisible(e){if(this.visible===!1)return;e(this);let t=this.children;for(let n=0,r=t.length;n<r;n++)t[n].traverseVisible(e)}traverseAncestors(e){let t=this.parent;t!==null&&(e(t),t.traverseAncestors(e))}updateMatrix(){this.matrix.compose(this.position,this.quaternion,this.scale),this.matrixWorldNeedsUpdate=!0}updateMatrixWorld(e){this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||e)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,e=!0);let t=this.children;for(let n=0,r=t.length;n<r;n++)t[n].updateMatrixWorld(e)}updateWorldMatrix(e,t){let n=this.parent;if(e===!0&&n!==null&&n.updateWorldMatrix(!0,!1),this.matrixAutoUpdate&&this.updateMatrix(),this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),t===!0){let r=this.children;for(let s=0,a=r.length;s<a;s++)r[s].updateWorldMatrix(!1,!0)}}toJSON(e){let t=e===void 0||typeof e=="string",n={};t&&(e={geometries:{},materials:{},textures:{},images:{},shapes:{},skeletons:{},animations:{},nodes:{}},n.metadata={version:4.6,type:"Object",generator:"Object3D.toJSON"});let r={};function s(o,l){return o[l.uuid]===void 0&&(o[l.uuid]=l.toJSON(e)),l.uuid}if(r.uuid=this.uuid,r.type=this.type,this.name!==""&&(r.name=this.name),this.castShadow===!0&&(r.castShadow=!0),this.receiveShadow===!0&&(r.receiveShadow=!0),this.visible===!1&&(r.visible=!1),this.frustumCulled===!1&&(r.frustumCulled=!1),this.renderOrder!==0&&(r.renderOrder=this.renderOrder),Object.keys(this.userData).length>0&&(r.userData=this.userData),r.layers=this.layers.mask,r.matrix=this.matrix.toArray(),r.up=this.up.toArray(),this.matrixAutoUpdate===!1&&(r.matrixAutoUpdate=!1),this.isInstancedMesh&&(r.type="InstancedMesh",r.count=this.count,r.instanceMatrix=this.instanceMatrix.toJSON(),this.instanceColor!==null&&(r.instanceColor=this.instanceColor.toJSON())),this.isBatchedMesh&&(r.type="BatchedMesh",r.perObjectFrustumCulled=this.perObjectFrustumCulled,r.sortObjects=this.sortObjects,r.drawRanges=this._drawRanges,r.reservedRanges=this._reservedRanges,r.visibility=this._visibility,r.active=this._active,r.bounds=this._bounds.map(o=>({boxInitialized:o.boxInitialized,boxMin:o.box.min.toArray(),boxMax:o.box.max.toArray(),sphereInitialized:o.sphereInitialized,sphereRadius:o.sphere.radius,sphereCenter:o.sphere.center.toArray()})),r.maxInstanceCount=this._maxInstanceCount,r.maxVertexCount=this._maxVertexCount,r.maxIndexCount=this._maxIndexCount,r.geometryInitialized=this._geometryInitialized,r.geometryCount=this._geometryCount,r.matricesTexture=this._matricesTexture.toJSON(e),this._colorsTexture!==null&&(r.colorsTexture=this._colorsTexture.toJSON(e)),this.boundingSphere!==null&&(r.boundingSphere={center:r.boundingSphere.center.toArray(),radius:r.boundingSphere.radius}),this.boundingBox!==null&&(r.boundingBox={min:r.boundingBox.min.toArray(),max:r.boundingBox.max.toArray()})),this.isScene)this.background&&(this.background.isColor?r.background=this.background.toJSON():this.background.isTexture&&(r.background=this.background.toJSON(e).uuid)),this.environment&&this.environment.isTexture&&this.environment.isRenderTargetTexture!==!0&&(r.environment=this.environment.toJSON(e).uuid);else if(this.isMesh||this.isLine||this.isPoints){r.geometry=s(e.geometries,this.geometry);let o=this.geometry.parameters;if(o!==void 0&&o.shapes!==void 0){let l=o.shapes;if(Array.isArray(l))for(let c=0,h=l.length;c<h;c++){let d=l[c];s(e.shapes,d)}else s(e.shapes,l)}}if(this.isSkinnedMesh&&(r.bindMode=this.bindMode,r.bindMatrix=this.bindMatrix.toArray(),this.skeleton!==void 0&&(s(e.skeletons,this.skeleton),r.skeleton=this.skeleton.uuid)),this.material!==void 0)if(Array.isArray(this.material)){let o=[];for(let l=0,c=this.material.length;l<c;l++)o.push(s(e.materials,this.material[l]));r.material=o}else r.material=s(e.materials,this.material);if(this.children.length>0){r.children=[];for(let o=0;o<this.children.length;o++)r.children.push(this.children[o].toJSON(e).object)}if(this.animations.length>0){r.animations=[];for(let o=0;o<this.animations.length;o++){let l=this.animations[o];r.animations.push(s(e.animations,l))}}if(t){let o=a(e.geometries),l=a(e.materials),c=a(e.textures),h=a(e.images),d=a(e.shapes),u=a(e.skeletons),p=a(e.animations),m=a(e.nodes);o.length>0&&(n.geometries=o),l.length>0&&(n.materials=l),c.length>0&&(n.textures=c),h.length>0&&(n.images=h),d.length>0&&(n.shapes=d),u.length>0&&(n.skeletons=u),p.length>0&&(n.animations=p),m.length>0&&(n.nodes=m)}return n.object=r,n;function a(o){let l=[];for(let c in o){let h=o[c];delete h.metadata,l.push(h)}return l}}clone(e){return new this.constructor().copy(this,e)}copy(e,t=!0){if(this.name=e.name,this.up.copy(e.up),this.position.copy(e.position),this.rotation.order=e.rotation.order,this.quaternion.copy(e.quaternion),this.scale.copy(e.scale),this.matrix.copy(e.matrix),this.matrixWorld.copy(e.matrixWorld),this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrixWorldAutoUpdate=e.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=e.matrixWorldNeedsUpdate,this.layers.mask=e.layers.mask,this.visible=e.visible,this.castShadow=e.castShadow,this.receiveShadow=e.receiveShadow,this.frustumCulled=e.frustumCulled,this.renderOrder=e.renderOrder,this.animations=e.animations.slice(),this.userData=JSON.parse(JSON.stringify(e.userData)),t===!0)for(let n=0;n<e.children.length;n++){let r=e.children[n];this.add(r.clone())}return this}};xt.DEFAULT_UP=new L(0,1,0),xt.DEFAULT_MATRIX_AUTO_UPDATE=!0,xt.DEFAULT_MATRIX_WORLD_AUTO_UPDATE=!0;var $t=new L,xi=new L,ro=new L,_i=new L,Dn=new L,Nn=new L,Sh=new L,so=new L,ao=new L,oo=new L,lo=new He,co=new He,ho=new He,ui=class i{constructor(e=new L,t=new L,n=new L){this.a=e,this.b=t,this.c=n}static getNormal(e,t,n,r){r.subVectors(n,t),$t.subVectors(e,t),r.cross($t);let s=r.lengthSq();return s>0?r.multiplyScalar(1/Math.sqrt(s)):r.set(0,0,0)}static getBarycoord(e,t,n,r,s){$t.subVectors(r,t),xi.subVectors(n,t),ro.subVectors(e,t);let a=$t.dot($t),o=$t.dot(xi),l=$t.dot(ro),c=xi.dot(xi),h=xi.dot(ro),d=a*c-o*o;if(d===0)return s.set(0,0,0),null;let u=1/d,p=(c*l-o*h)*u,m=(a*h-o*l)*u;return s.set(1-p-m,m,p)}static containsPoint(e,t,n,r){return this.getBarycoord(e,t,n,r,_i)!==null&&_i.x>=0&&_i.y>=0&&_i.x+_i.y<=1}static getInterpolation(e,t,n,r,s,a,o,l){return this.getBarycoord(e,t,n,r,_i)===null?(l.x=0,l.y=0,"z"in l&&(l.z=0),"w"in l&&(l.w=0),null):(l.setScalar(0),l.addScaledVector(s,_i.x),l.addScaledVector(a,_i.y),l.addScaledVector(o,_i.z),l)}static getInterpolatedAttribute(e,t,n,r,s,a){return lo.setScalar(0),co.setScalar(0),ho.setScalar(0),lo.fromBufferAttribute(e,t),co.fromBufferAttribute(e,n),ho.fromBufferAttribute(e,r),a.setScalar(0),a.addScaledVector(lo,s.x),a.addScaledVector(co,s.y),a.addScaledVector(ho,s.z),a}static isFrontFacing(e,t,n,r){return $t.subVectors(n,t),xi.subVectors(e,t),$t.cross(xi).dot(r)<0}set(e,t,n){return this.a.copy(e),this.b.copy(t),this.c.copy(n),this}setFromPointsAndIndices(e,t,n,r){return this.a.copy(e[t]),this.b.copy(e[n]),this.c.copy(e[r]),this}setFromAttributeAndIndices(e,t,n,r){return this.a.fromBufferAttribute(e,t),this.b.fromBufferAttribute(e,n),this.c.fromBufferAttribute(e,r),this}clone(){return new this.constructor().copy(this)}copy(e){return this.a.copy(e.a),this.b.copy(e.b),this.c.copy(e.c),this}getArea(){return $t.subVectors(this.c,this.b),xi.subVectors(this.a,this.b),.5*$t.cross(xi).length()}getMidpoint(e){return e.addVectors(this.a,this.b).add(this.c).multiplyScalar(1/3)}getNormal(e){return i.getNormal(this.a,this.b,this.c,e)}getPlane(e){return e.setFromCoplanarPoints(this.a,this.b,this.c)}getBarycoord(e,t){return i.getBarycoord(e,this.a,this.b,this.c,t)}getInterpolation(e,t,n,r,s){return i.getInterpolation(e,this.a,this.b,this.c,t,n,r,s)}containsPoint(e){return i.containsPoint(e,this.a,this.b,this.c)}isFrontFacing(e){return i.isFrontFacing(this.a,this.b,this.c,e)}intersectsBox(e){return e.intersectsTriangle(this)}closestPointToPoint(e,t){let n=this.a,r=this.b,s=this.c,a,o;Dn.subVectors(r,n),Nn.subVectors(s,n),so.subVectors(e,n);let l=Dn.dot(so),c=Nn.dot(so);if(l<=0&&c<=0)return t.copy(n);ao.subVectors(e,r);let h=Dn.dot(ao),d=Nn.dot(ao);if(h>=0&&d<=h)return t.copy(r);let u=l*d-h*c;if(u<=0&&l>=0&&h<=0)return a=l/(l-h),t.copy(n).addScaledVector(Dn,a);oo.subVectors(e,s);let p=Dn.dot(oo),m=Nn.dot(oo);if(m>=0&&p<=m)return t.copy(s);let v=p*c-l*m;if(v<=0&&c>=0&&m<=0)return o=c/(c-m),t.copy(n).addScaledVector(Nn,o);let g=h*m-p*d;if(g<=0&&d-h>=0&&p-m>=0)return Sh.subVectors(s,r),o=(d-h)/(d-h+(p-m)),t.copy(r).addScaledVector(Sh,o);let f=1/(g+v+u);return a=v*f,o=u*f,t.copy(n).addScaledVector(Dn,a).addScaledVector(Nn,o)}equals(e){return e.a.equals(this.a)&&e.b.equals(this.b)&&e.c.equals(this.c)}},Eu={aliceblue:15792383,antiquewhite:16444375,aqua:65535,aquamarine:8388564,azure:15794175,beige:16119260,bisque:16770244,black:0,blanchedalmond:16772045,blue:255,blueviolet:9055202,brown:10824234,burlywood:14596231,cadetblue:6266528,chartreuse:8388352,chocolate:13789470,coral:16744272,cornflowerblue:6591981,cornsilk:16775388,crimson:14423100,cyan:65535,darkblue:139,darkcyan:35723,darkgoldenrod:12092939,darkgray:11119017,darkgreen:25600,darkgrey:11119017,darkkhaki:12433259,darkmagenta:9109643,darkolivegreen:5597999,darkorange:16747520,darkorchid:10040012,darkred:9109504,darksalmon:15308410,darkseagreen:9419919,darkslateblue:4734347,darkslategray:3100495,darkslategrey:3100495,darkturquoise:52945,darkviolet:9699539,deeppink:16716947,deepskyblue:49151,dimgray:6908265,dimgrey:6908265,dodgerblue:2003199,firebrick:11674146,floralwhite:16775920,forestgreen:2263842,fuchsia:16711935,gainsboro:14474460,ghostwhite:16316671,gold:16766720,goldenrod:14329120,gray:8421504,green:32768,greenyellow:11403055,grey:8421504,honeydew:15794160,hotpink:16738740,indianred:13458524,indigo:4915330,ivory:16777200,khaki:15787660,lavender:15132410,lavenderblush:16773365,lawngreen:8190976,lemonchiffon:16775885,lightblue:11393254,lightcoral:15761536,lightcyan:14745599,lightgoldenrodyellow:16448210,lightgray:13882323,lightgreen:9498256,lightgrey:13882323,lightpink:16758465,lightsalmon:16752762,lightseagreen:2142890,lightskyblue:8900346,lightslategray:7833753,lightslategrey:7833753,lightsteelblue:11584734,lightyellow:16777184,lime:65280,limegreen:3329330,linen:16445670,magenta:16711935,maroon:8388608,mediumaquamarine:6737322,mediumblue:205,mediumorchid:12211667,mediumpurple:9662683,mediumseagreen:3978097,mediumslateblue:8087790,mediumspringgreen:64154,mediumturquoise:4772300,mediumvioletred:13047173,midnightblue:1644912,mintcream:16121850,mistyrose:16770273,moccasin:16770229,navajowhite:16768685,navy:128,oldlace:16643558,olive:8421376,olivedrab:7048739,orange:16753920,orangered:16729344,orchid:14315734,palegoldenrod:15657130,palegreen:10025880,paleturquoise:11529966,palevioletred:14381203,papayawhip:16773077,peachpuff:16767673,peru:13468991,pink:16761035,plum:14524637,powderblue:11591910,purple:8388736,rebeccapurple:6697881,red:16711680,rosybrown:12357519,royalblue:4286945,saddlebrown:9127187,salmon:16416882,sandybrown:16032864,seagreen:3050327,seashell:16774638,sienna:10506797,silver:12632256,skyblue:8900331,slateblue:6970061,slategray:7372944,slategrey:7372944,snow:16775930,springgreen:65407,steelblue:4620980,tan:13808780,teal:32896,thistle:14204888,tomato:16737095,turquoise:4251856,violet:15631086,wheat:16113331,white:16777215,whitesmoke:16119285,yellow:16776960,yellowgreen:10145074},Di={h:0,s:0,l:0},cs={h:0,s:0,l:0};function uo(i,e,t){return t<0&&(t+=1),t>1&&(t-=1),t<1/6?i+6*(e-i)*t:t<.5?e:t<2/3?i+6*(e-i)*(2/3-t):i}var we=class{constructor(e,t,n){return this.isColor=!0,this.r=1,this.g=1,this.b=1,this.set(e,t,n)}set(e,t,n){if(t===void 0&&n===void 0){let r=e;r&&r.isColor?this.copy(r):typeof r=="number"?this.setHex(r):typeof r=="string"&&this.setStyle(r)}else this.setRGB(e,t,n);return this}setScalar(e){return this.r=e,this.g=e,this.b=e,this}setHex(e,t=ci){return e=Math.floor(e),this.r=(e>>16&255)/255,this.g=(e>>8&255)/255,this.b=(255&e)/255,Ge.toWorkingColorSpace(this,t),this}setRGB(e,t,n,r=Ge.workingColorSpace){return this.r=e,this.g=t,this.b=n,Ge.toWorkingColorSpace(this,r),this}setHSL(e,t,n,r=Ge.workingColorSpace){if(e=Wd(e,1),t=ft(t,0,1),n=ft(n,0,1),t===0)this.r=this.g=this.b=n;else{let s=n<=.5?n*(1+t):n+t-n*t,a=2*n-s;this.r=uo(a,s,e+1/3),this.g=uo(a,s,e),this.b=uo(a,s,e-1/3)}return Ge.toWorkingColorSpace(this,r),this}setStyle(e,t=ci){function n(s){s!==void 0&&parseFloat(s)<1&&console.warn("THREE.Color: Alpha component of "+e+" will be ignored.")}let r;if(r=/^(\w+)\(([^\)]*)\)/.exec(e)){let s,a=r[1],o=r[2];switch(a){case"rgb":case"rgba":if(s=/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(s[4]),this.setRGB(Math.min(255,parseInt(s[1],10))/255,Math.min(255,parseInt(s[2],10))/255,Math.min(255,parseInt(s[3],10))/255,t);if(s=/^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(s[4]),this.setRGB(Math.min(100,parseInt(s[1],10))/100,Math.min(100,parseInt(s[2],10))/100,Math.min(100,parseInt(s[3],10))/100,t);break;case"hsl":case"hsla":if(s=/^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(s[4]),this.setHSL(parseFloat(s[1])/360,parseFloat(s[2])/100,parseFloat(s[3])/100,t);break;default:console.warn("THREE.Color: Unknown color model "+e)}}else if(r=/^\#([A-Fa-f\d]+)$/.exec(e)){let s=r[1],a=s.length;if(a===3)return this.setRGB(parseInt(s.charAt(0),16)/15,parseInt(s.charAt(1),16)/15,parseInt(s.charAt(2),16)/15,t);if(a===6)return this.setHex(parseInt(s,16),t);console.warn("THREE.Color: Invalid hex color "+e)}else if(e&&e.length>0)return this.setColorName(e,t);return this}setColorName(e,t=ci){let n=Eu[e.toLowerCase()];return n!==void 0?this.setHex(n,t):console.warn("THREE.Color: Unknown color "+e),this}clone(){return new this.constructor(this.r,this.g,this.b)}copy(e){return this.r=e.r,this.g=e.g,this.b=e.b,this}copySRGBToLinear(e){return this.r=Hn(e.r),this.g=Hn(e.g),this.b=Hn(e.b),this}copyLinearToSRGB(e){return this.r=Za(e.r),this.g=Za(e.g),this.b=Za(e.b),this}convertSRGBToLinear(){return this.copySRGBToLinear(this),this}convertLinearToSRGB(){return this.copyLinearToSRGB(this),this}getHex(e=ci){return Ge.fromWorkingColorSpace(vt.copy(this),e),65536*Math.round(ft(255*vt.r,0,255))+256*Math.round(ft(255*vt.g,0,255))+Math.round(ft(255*vt.b,0,255))}getHexString(e=ci){return("000000"+this.getHex(e).toString(16)).slice(-6)}getHSL(e,t=Ge.workingColorSpace){Ge.fromWorkingColorSpace(vt.copy(this),t);let n=vt.r,r=vt.g,s=vt.b,a=Math.max(n,r,s),o=Math.min(n,r,s),l,c,h=(o+a)/2;if(o===a)l=0,c=0;else{let d=a-o;switch(c=h<=.5?d/(a+o):d/(2-a-o),a){case n:l=(r-s)/d+(r<s?6:0);break;case r:l=(s-n)/d+2;break;case s:l=(n-r)/d+4}l/=6}return e.h=l,e.s=c,e.l=h,e}getRGB(e,t=Ge.workingColorSpace){return Ge.fromWorkingColorSpace(vt.copy(this),t),e.r=vt.r,e.g=vt.g,e.b=vt.b,e}getStyle(e=ci){Ge.fromWorkingColorSpace(vt.copy(this),e);let t=vt.r,n=vt.g,r=vt.b;return e!==ci?`color(${e} ${t.toFixed(3)} ${n.toFixed(3)} ${r.toFixed(3)})`:`rgb(${Math.round(255*t)},${Math.round(255*n)},${Math.round(255*r)})`}offsetHSL(e,t,n){return this.getHSL(Di),this.setHSL(Di.h+e,Di.s+t,Di.l+n)}add(e){return this.r+=e.r,this.g+=e.g,this.b+=e.b,this}addColors(e,t){return this.r=e.r+t.r,this.g=e.g+t.g,this.b=e.b+t.b,this}addScalar(e){return this.r+=e,this.g+=e,this.b+=e,this}sub(e){return this.r=Math.max(0,this.r-e.r),this.g=Math.max(0,this.g-e.g),this.b=Math.max(0,this.b-e.b),this}multiply(e){return this.r*=e.r,this.g*=e.g,this.b*=e.b,this}multiplyScalar(e){return this.r*=e,this.g*=e,this.b*=e,this}lerp(e,t){return this.r+=(e.r-this.r)*t,this.g+=(e.g-this.g)*t,this.b+=(e.b-this.b)*t,this}lerpColors(e,t,n){return this.r=e.r+(t.r-e.r)*n,this.g=e.g+(t.g-e.g)*n,this.b=e.b+(t.b-e.b)*n,this}lerpHSL(e,t){this.getHSL(Di),e.getHSL(cs);let n=qa(Di.h,cs.h,t),r=qa(Di.s,cs.s,t),s=qa(Di.l,cs.l,t);return this.setHSL(n,r,s),this}setFromVector3(e){return this.r=e.x,this.g=e.y,this.b=e.z,this}applyMatrix3(e){let t=this.r,n=this.g,r=this.b,s=e.elements;return this.r=s[0]*t+s[3]*n+s[6]*r,this.g=s[1]*t+s[4]*n+s[7]*r,this.b=s[2]*t+s[5]*n+s[8]*r,this}equals(e){return e.r===this.r&&e.g===this.g&&e.b===this.b}fromArray(e,t=0){return this.r=e[t],this.g=e[t+1],this.b=e[t+2],this}toArray(e=[],t=0){return e[t]=this.r,e[t+1]=this.g,e[t+2]=this.b,e}fromBufferAttribute(e,t){return this.r=e.getX(t),this.g=e.getY(t),this.b=e.getZ(t),this}toJSON(){return this.getHex()}*[Symbol.iterator](){yield this.r,yield this.g,yield this.b}},vt=new we;we.NAMES=Eu;var ip=0,ki=class extends zi{constructor(){super(),this.isMaterial=!0,Object.defineProperty(this,"id",{value:ip++}),this.uuid=nr(),this.name="",this.type="Material",this.blending=1,this.side=Bi,this.vertexColors=!1,this.opacity=1,this.transparent=!1,this.alphaHash=!1,this.blendSrc=Po,this.blendDst=Lo,this.blendEquation=ln,this.blendSrcAlpha=null,this.blendDstAlpha=null,this.blendEquationAlpha=null,this.blendColor=new we(0,0,0),this.blendAlpha=0,this.depthFunc=3,this.depthTest=!0,this.depthWrite=!0,this.stencilWriteMask=255,this.stencilFunc=519,this.stencilRef=0,this.stencilFuncMask=255,this.stencilFail=En,this.stencilZFail=En,this.stencilZPass=En,this.stencilWrite=!1,this.clippingPlanes=null,this.clipIntersection=!1,this.clipShadows=!1,this.shadowSide=null,this.colorWrite=!0,this.precision=null,this.polygonOffset=!1,this.polygonOffsetFactor=0,this.polygonOffsetUnits=0,this.dithering=!1,this.alphaToCoverage=!1,this.premultipliedAlpha=!1,this.forceSinglePass=!1,this.visible=!0,this.toneMapped=!0,this.userData={},this.version=0,this._alphaTest=0}get alphaTest(){return this._alphaTest}set alphaTest(e){this._alphaTest>0!=e>0&&this.version++,this._alphaTest=e}onBeforeRender(){}onBeforeCompile(){}customProgramCacheKey(){return this.onBeforeCompile.toString()}setValues(e){if(e!==void 0)for(let t in e){let n=e[t];if(n===void 0){console.warn(`THREE.Material: parameter '${t}' has value of undefined.`);continue}let r=this[t];r!==void 0?r&&r.isColor?r.set(n):r&&r.isVector3&&n&&n.isVector3?r.copy(n):this[t]=n:console.warn(`THREE.Material: '${t}' is not a property of THREE.${this.type}.`)}}toJSON(e){let t=e===void 0||typeof e=="string";t&&(e={textures:{},images:{}});let n={metadata:{version:4.6,type:"Material",generator:"Material.toJSON"}};function r(s){let a=[];for(let o in s){let l=s[o];delete l.metadata,a.push(l)}return a}if(n.uuid=this.uuid,n.type=this.type,this.name!==""&&(n.name=this.name),this.color&&this.color.isColor&&(n.color=this.color.getHex()),this.roughness!==void 0&&(n.roughness=this.roughness),this.metalness!==void 0&&(n.metalness=this.metalness),this.sheen!==void 0&&(n.sheen=this.sheen),this.sheenColor&&this.sheenColor.isColor&&(n.sheenColor=this.sheenColor.getHex()),this.sheenRoughness!==void 0&&(n.sheenRoughness=this.sheenRoughness),this.emissive&&this.emissive.isColor&&(n.emissive=this.emissive.getHex()),this.emissiveIntensity!==void 0&&this.emissiveIntensity!==1&&(n.emissiveIntensity=this.emissiveIntensity),this.specular&&this.specular.isColor&&(n.specular=this.specular.getHex()),this.specularIntensity!==void 0&&(n.specularIntensity=this.specularIntensity),this.specularColor&&this.specularColor.isColor&&(n.specularColor=this.specularColor.getHex()),this.shininess!==void 0&&(n.shininess=this.shininess),this.clearcoat!==void 0&&(n.clearcoat=this.clearcoat),this.clearcoatRoughness!==void 0&&(n.clearcoatRoughness=this.clearcoatRoughness),this.clearcoatMap&&this.clearcoatMap.isTexture&&(n.clearcoatMap=this.clearcoatMap.toJSON(e).uuid),this.clearcoatRoughnessMap&&this.clearcoatRoughnessMap.isTexture&&(n.clearcoatRoughnessMap=this.clearcoatRoughnessMap.toJSON(e).uuid),this.clearcoatNormalMap&&this.clearcoatNormalMap.isTexture&&(n.clearcoatNormalMap=this.clearcoatNormalMap.toJSON(e).uuid,n.clearcoatNormalScale=this.clearcoatNormalScale.toArray()),this.dispersion!==void 0&&(n.dispersion=this.dispersion),this.iridescence!==void 0&&(n.iridescence=this.iridescence),this.iridescenceIOR!==void 0&&(n.iridescenceIOR=this.iridescenceIOR),this.iridescenceThicknessRange!==void 0&&(n.iridescenceThicknessRange=this.iridescenceThicknessRange),this.iridescenceMap&&this.iridescenceMap.isTexture&&(n.iridescenceMap=this.iridescenceMap.toJSON(e).uuid),this.iridescenceThicknessMap&&this.iridescenceThicknessMap.isTexture&&(n.iridescenceThicknessMap=this.iridescenceThicknessMap.toJSON(e).uuid),this.anisotropy!==void 0&&(n.anisotropy=this.anisotropy),this.anisotropyRotation!==void 0&&(n.anisotropyRotation=this.anisotropyRotation),this.anisotropyMap&&this.anisotropyMap.isTexture&&(n.anisotropyMap=this.anisotropyMap.toJSON(e).uuid),this.map&&this.map.isTexture&&(n.map=this.map.toJSON(e).uuid),this.matcap&&this.matcap.isTexture&&(n.matcap=this.matcap.toJSON(e).uuid),this.alphaMap&&this.alphaMap.isTexture&&(n.alphaMap=this.alphaMap.toJSON(e).uuid),this.lightMap&&this.lightMap.isTexture&&(n.lightMap=this.lightMap.toJSON(e).uuid,n.lightMapIntensity=this.lightMapIntensity),this.aoMap&&this.aoMap.isTexture&&(n.aoMap=this.aoMap.toJSON(e).uuid,n.aoMapIntensity=this.aoMapIntensity),this.bumpMap&&this.bumpMap.isTexture&&(n.bumpMap=this.bumpMap.toJSON(e).uuid,n.bumpScale=this.bumpScale),this.normalMap&&this.normalMap.isTexture&&(n.normalMap=this.normalMap.toJSON(e).uuid,n.normalMapType=this.normalMapType,n.normalScale=this.normalScale.toArray()),this.displacementMap&&this.displacementMap.isTexture&&(n.displacementMap=this.displacementMap.toJSON(e).uuid,n.displacementScale=this.displacementScale,n.displacementBias=this.displacementBias),this.roughnessMap&&this.roughnessMap.isTexture&&(n.roughnessMap=this.roughnessMap.toJSON(e).uuid),this.metalnessMap&&this.metalnessMap.isTexture&&(n.metalnessMap=this.metalnessMap.toJSON(e).uuid),this.emissiveMap&&this.emissiveMap.isTexture&&(n.emissiveMap=this.emissiveMap.toJSON(e).uuid),this.specularMap&&this.specularMap.isTexture&&(n.specularMap=this.specularMap.toJSON(e).uuid),this.specularIntensityMap&&this.specularIntensityMap.isTexture&&(n.specularIntensityMap=this.specularIntensityMap.toJSON(e).uuid),this.specularColorMap&&this.specularColorMap.isTexture&&(n.specularColorMap=this.specularColorMap.toJSON(e).uuid),this.envMap&&this.envMap.isTexture&&(n.envMap=this.envMap.toJSON(e).uuid,this.combine!==void 0&&(n.combine=this.combine)),this.envMapRotation!==void 0&&(n.envMapRotation=this.envMapRotation.toArray()),this.envMapIntensity!==void 0&&(n.envMapIntensity=this.envMapIntensity),this.reflectivity!==void 0&&(n.reflectivity=this.reflectivity),this.refractionRatio!==void 0&&(n.refractionRatio=this.refractionRatio),this.gradientMap&&this.gradientMap.isTexture&&(n.gradientMap=this.gradientMap.toJSON(e).uuid),this.transmission!==void 0&&(n.transmission=this.transmission),this.transmissionMap&&this.transmissionMap.isTexture&&(n.transmissionMap=this.transmissionMap.toJSON(e).uuid),this.thickness!==void 0&&(n.thickness=this.thickness),this.thicknessMap&&this.thicknessMap.isTexture&&(n.thicknessMap=this.thicknessMap.toJSON(e).uuid),this.attenuationDistance!==void 0&&this.attenuationDistance!==1/0&&(n.attenuationDistance=this.attenuationDistance),this.attenuationColor!==void 0&&(n.attenuationColor=this.attenuationColor.getHex()),this.size!==void 0&&(n.size=this.size),this.shadowSide!==null&&(n.shadowSide=this.shadowSide),this.sizeAttenuation!==void 0&&(n.sizeAttenuation=this.sizeAttenuation),this.blending!==1&&(n.blending=this.blending),this.side!==Bi&&(n.side=this.side),this.vertexColors===!0&&(n.vertexColors=!0),this.opacity<1&&(n.opacity=this.opacity),this.transparent===!0&&(n.transparent=!0),this.blendSrc!==Po&&(n.blendSrc=this.blendSrc),this.blendDst!==Lo&&(n.blendDst=this.blendDst),this.blendEquation!==ln&&(n.blendEquation=this.blendEquation),this.blendSrcAlpha!==null&&(n.blendSrcAlpha=this.blendSrcAlpha),this.blendDstAlpha!==null&&(n.blendDstAlpha=this.blendDstAlpha),this.blendEquationAlpha!==null&&(n.blendEquationAlpha=this.blendEquationAlpha),this.blendColor&&this.blendColor.isColor&&(n.blendColor=this.blendColor.getHex()),this.blendAlpha!==0&&(n.blendAlpha=this.blendAlpha),this.depthFunc!==3&&(n.depthFunc=this.depthFunc),this.depthTest===!1&&(n.depthTest=this.depthTest),this.depthWrite===!1&&(n.depthWrite=this.depthWrite),this.colorWrite===!1&&(n.colorWrite=this.colorWrite),this.stencilWriteMask!==255&&(n.stencilWriteMask=this.stencilWriteMask),this.stencilFunc!==519&&(n.stencilFunc=this.stencilFunc),this.stencilRef!==0&&(n.stencilRef=this.stencilRef),this.stencilFuncMask!==255&&(n.stencilFuncMask=this.stencilFuncMask),this.stencilFail!==En&&(n.stencilFail=this.stencilFail),this.stencilZFail!==En&&(n.stencilZFail=this.stencilZFail),this.stencilZPass!==En&&(n.stencilZPass=this.stencilZPass),this.stencilWrite===!0&&(n.stencilWrite=this.stencilWrite),this.rotation!==void 0&&this.rotation!==0&&(n.rotation=this.rotation),this.polygonOffset===!0&&(n.polygonOffset=!0),this.polygonOffsetFactor!==0&&(n.polygonOffsetFactor=this.polygonOffsetFactor),this.polygonOffsetUnits!==0&&(n.polygonOffsetUnits=this.polygonOffsetUnits),this.linewidth!==void 0&&this.linewidth!==1&&(n.linewidth=this.linewidth),this.dashSize!==void 0&&(n.dashSize=this.dashSize),this.gapSize!==void 0&&(n.gapSize=this.gapSize),this.scale!==void 0&&(n.scale=this.scale),this.dithering===!0&&(n.dithering=!0),this.alphaTest>0&&(n.alphaTest=this.alphaTest),this.alphaHash===!0&&(n.alphaHash=!0),this.alphaToCoverage===!0&&(n.alphaToCoverage=!0),this.premultipliedAlpha===!0&&(n.premultipliedAlpha=!0),this.forceSinglePass===!0&&(n.forceSinglePass=!0),this.wireframe===!0&&(n.wireframe=!0),this.wireframeLinewidth>1&&(n.wireframeLinewidth=this.wireframeLinewidth),this.wireframeLinecap!=="round"&&(n.wireframeLinecap=this.wireframeLinecap),this.wireframeLinejoin!=="round"&&(n.wireframeLinejoin=this.wireframeLinejoin),this.flatShading===!0&&(n.flatShading=!0),this.visible===!1&&(n.visible=!1),this.toneMapped===!1&&(n.toneMapped=!1),this.fog===!1&&(n.fog=!1),Object.keys(this.userData).length>0&&(n.userData=this.userData),t){let s=r(e.textures),a=r(e.images);s.length>0&&(n.textures=s),a.length>0&&(n.images=a)}return n}clone(){return new this.constructor().copy(this)}copy(e){this.name=e.name,this.blending=e.blending,this.side=e.side,this.vertexColors=e.vertexColors,this.opacity=e.opacity,this.transparent=e.transparent,this.blendSrc=e.blendSrc,this.blendDst=e.blendDst,this.blendEquation=e.blendEquation,this.blendSrcAlpha=e.blendSrcAlpha,this.blendDstAlpha=e.blendDstAlpha,this.blendEquationAlpha=e.blendEquationAlpha,this.blendColor.copy(e.blendColor),this.blendAlpha=e.blendAlpha,this.depthFunc=e.depthFunc,this.depthTest=e.depthTest,this.depthWrite=e.depthWrite,this.stencilWriteMask=e.stencilWriteMask,this.stencilFunc=e.stencilFunc,this.stencilRef=e.stencilRef,this.stencilFuncMask=e.stencilFuncMask,this.stencilFail=e.stencilFail,this.stencilZFail=e.stencilZFail,this.stencilZPass=e.stencilZPass,this.stencilWrite=e.stencilWrite;let t=e.clippingPlanes,n=null;if(t!==null){let r=t.length;n=new Array(r);for(let s=0;s!==r;++s)n[s]=t[s].clone()}return this.clippingPlanes=n,this.clipIntersection=e.clipIntersection,this.clipShadows=e.clipShadows,this.shadowSide=e.shadowSide,this.colorWrite=e.colorWrite,this.precision=e.precision,this.polygonOffset=e.polygonOffset,this.polygonOffsetFactor=e.polygonOffsetFactor,this.polygonOffsetUnits=e.polygonOffsetUnits,this.dithering=e.dithering,this.alphaTest=e.alphaTest,this.alphaHash=e.alphaHash,this.alphaToCoverage=e.alphaToCoverage,this.premultipliedAlpha=e.premultipliedAlpha,this.forceSinglePass=e.forceSinglePass,this.visible=e.visible,this.toneMapped=e.toneMapped,this.userData=JSON.parse(JSON.stringify(e.userData)),this}dispose(){this.dispatchEvent({type:"dispose"})}set needsUpdate(e){e===!0&&this.version++}onBuild(){console.warn("Material: onBuild() has been removed.")}},fi=class extends ki{constructor(e){super(),this.isMeshBasicMaterial=!0,this.type="MeshBasicMaterial",this.color=new we(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new Ht,this.combine=du,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.fog=e.fog,this}},wm=np();function np(){let i=new ArrayBuffer(4),e=new Float32Array(i),t=new Uint32Array(i),n=new Uint32Array(512),r=new Uint32Array(512);for(let l=0;l<256;++l){let c=l-127;c<-27?(n[l]=0,n[256|l]=32768,r[l]=24,r[256|l]=24):c<-14?(n[l]=1024>>-c-14,n[256|l]=1024>>-c-14|32768,r[l]=-c-1,r[256|l]=-c-1):c<=15?(n[l]=c+15<<10,n[256|l]=c+15<<10|32768,r[l]=13,r[256|l]=13):c<128?(n[l]=31744,n[256|l]=64512,r[l]=24,r[256|l]=24):(n[l]=31744,n[256|l]=64512,r[l]=13,r[256|l]=13)}let s=new Uint32Array(2048),a=new Uint32Array(64),o=new Uint32Array(64);for(let l=1;l<1024;++l){let c=l<<13,h=0;for(;!(8388608&c);)c<<=1,h-=8388608;c&=-8388609,h+=947912704,s[l]=c|h}for(let l=1024;l<2048;++l)s[l]=939524096+(l-1024<<13);for(let l=1;l<31;++l)a[l]=l<<23;a[31]=1199570944,a[32]=2147483648;for(let l=33;l<63;++l)a[l]=2147483648+(l-32<<23);a[63]=3347054592;for(let l=1;l<64;++l)l!==32&&(o[l]=1024);return{floatView:e,uint32View:t,baseTable:n,shiftTable:r,mantissaTable:s,exponentTable:a,offsetTable:o}}var st=new L,hs=new le,zt=class{constructor(e,t,n=!1){if(Array.isArray(e))throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");this.isBufferAttribute=!0,this.name="",this.array=e,this.itemSize=t,this.count=e!==void 0?e.length/t:0,this.normalized=n,this.usage=hh,this.updateRanges=[],this.gpuType=Qt,this.version=0}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.name=e.name,this.array=new e.array.constructor(e.array),this.itemSize=e.itemSize,this.count=e.count,this.normalized=e.normalized,this.usage=e.usage,this.gpuType=e.gpuType,this}copyAt(e,t,n){e*=this.itemSize,n*=t.itemSize;for(let r=0,s=this.itemSize;r<s;r++)this.array[e+r]=t.array[n+r];return this}copyArray(e){return this.array.set(e),this}applyMatrix3(e){if(this.itemSize===2)for(let t=0,n=this.count;t<n;t++)hs.fromBufferAttribute(this,t),hs.applyMatrix3(e),this.setXY(t,hs.x,hs.y);else if(this.itemSize===3)for(let t=0,n=this.count;t<n;t++)st.fromBufferAttribute(this,t),st.applyMatrix3(e),this.setXYZ(t,st.x,st.y,st.z);return this}applyMatrix4(e){for(let t=0,n=this.count;t<n;t++)st.fromBufferAttribute(this,t),st.applyMatrix4(e),this.setXYZ(t,st.x,st.y,st.z);return this}applyNormalMatrix(e){for(let t=0,n=this.count;t<n;t++)st.fromBufferAttribute(this,t),st.applyNormalMatrix(e),this.setXYZ(t,st.x,st.y,st.z);return this}transformDirection(e){for(let t=0,n=this.count;t<n;t++)st.fromBufferAttribute(this,t),st.transformDirection(e),this.setXYZ(t,st.x,st.y,st.z);return this}set(e,t=0){return this.array.set(e,t),this}getComponent(e,t){let n=this.array[e*this.itemSize+t];return this.normalized&&(n=mr(n,this.array)),n}setComponent(e,t,n){return this.normalized&&(n=wt(n,this.array)),this.array[e*this.itemSize+t]=n,this}getX(e){let t=this.array[e*this.itemSize];return this.normalized&&(t=mr(t,this.array)),t}setX(e,t){return this.normalized&&(t=wt(t,this.array)),this.array[e*this.itemSize]=t,this}getY(e){let t=this.array[e*this.itemSize+1];return this.normalized&&(t=mr(t,this.array)),t}setY(e,t){return this.normalized&&(t=wt(t,this.array)),this.array[e*this.itemSize+1]=t,this}getZ(e){let t=this.array[e*this.itemSize+2];return this.normalized&&(t=mr(t,this.array)),t}setZ(e,t){return this.normalized&&(t=wt(t,this.array)),this.array[e*this.itemSize+2]=t,this}getW(e){let t=this.array[e*this.itemSize+3];return this.normalized&&(t=mr(t,this.array)),t}setW(e,t){return this.normalized&&(t=wt(t,this.array)),this.array[e*this.itemSize+3]=t,this}setXY(e,t,n){return e*=this.itemSize,this.normalized&&(t=wt(t,this.array),n=wt(n,this.array)),this.array[e+0]=t,this.array[e+1]=n,this}setXYZ(e,t,n,r){return e*=this.itemSize,this.normalized&&(t=wt(t,this.array),n=wt(n,this.array),r=wt(r,this.array)),this.array[e+0]=t,this.array[e+1]=n,this.array[e+2]=r,this}setXYZW(e,t,n,r,s){return e*=this.itemSize,this.normalized&&(t=wt(t,this.array),n=wt(n,this.array),r=wt(r,this.array),s=wt(s,this.array)),this.array[e+0]=t,this.array[e+1]=n,this.array[e+2]=r,this.array[e+3]=s,this}onUpload(e){return this.onUploadCallback=e,this}clone(){return new this.constructor(this.array,this.itemSize).copy(this)}toJSON(){let e={itemSize:this.itemSize,type:this.array.constructor.name,array:Array.from(this.array),normalized:this.normalized};return this.name!==""&&(e.name=this.name),this.usage!==hh&&(e.usage=this.usage),e}};var Xs=class extends zt{constructor(e,t,n){super(new Uint16Array(e),t,n)}};var qs=class extends zt{constructor(e,t,n){super(new Uint32Array(e),t,n)}};var xe=class extends zt{constructor(e,t,n){super(new Float32Array(e),t,n)}},rp=0,Ft=new fe,po=new xt,On=new L,Pt=new Vt,_r=new Vt,dt=new L,Xe=class i extends zi{constructor(){super(),this.isBufferGeometry=!0,Object.defineProperty(this,"id",{value:rp++}),this.uuid=nr(),this.name="",this.type="BufferGeometry",this.index=null,this.attributes={},this.morphAttributes={},this.morphTargetsRelative=!1,this.groups=[],this.boundingBox=null,this.boundingSphere=null,this.drawRange={start:0,count:1/0},this.userData={}}getIndex(){return this.index}setIndex(e){return Array.isArray(e)?this.index=new(Tu(e)?qs:Xs)(e,1):this.index=e,this}getAttribute(e){return this.attributes[e]}setAttribute(e,t){return this.attributes[e]=t,this}deleteAttribute(e){return delete this.attributes[e],this}hasAttribute(e){return this.attributes[e]!==void 0}addGroup(e,t,n=0){this.groups.push({start:e,count:t,materialIndex:n})}clearGroups(){this.groups=[]}setDrawRange(e,t){this.drawRange.start=e,this.drawRange.count=t}applyMatrix4(e){let t=this.attributes.position;t!==void 0&&(t.applyMatrix4(e),t.needsUpdate=!0);let n=this.attributes.normal;if(n!==void 0){let s=new Le().getNormalMatrix(e);n.applyNormalMatrix(s),n.needsUpdate=!0}let r=this.attributes.tangent;return r!==void 0&&(r.transformDirection(e),r.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this}applyQuaternion(e){return Ft.makeRotationFromQuaternion(e),this.applyMatrix4(Ft),this}rotateX(e){return Ft.makeRotationX(e),this.applyMatrix4(Ft),this}rotateY(e){return Ft.makeRotationY(e),this.applyMatrix4(Ft),this}rotateZ(e){return Ft.makeRotationZ(e),this.applyMatrix4(Ft),this}translate(e,t,n){return Ft.makeTranslation(e,t,n),this.applyMatrix4(Ft),this}scale(e,t,n){return Ft.makeScale(e,t,n),this.applyMatrix4(Ft),this}lookAt(e){return po.lookAt(e),po.updateMatrix(),this.applyMatrix4(po.matrix),this}center(){return this.computeBoundingBox(),this.boundingBox.getCenter(On).negate(),this.translate(On.x,On.y,On.z),this}setFromPoints(e){let t=[];for(let n=0,r=e.length;n<r;n++){let s=e[n];t.push(s.x,s.y,s.z||0)}return this.setAttribute("position",new xe(t,3)),this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new Vt);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute)return console.error("THREE.BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.",this),void this.boundingBox.set(new L(-1/0,-1/0,-1/0),new L(1/0,1/0,1/0));if(e!==void 0){if(this.boundingBox.setFromBufferAttribute(e),t)for(let n=0,r=t.length;n<r;n++){let s=t[n];Pt.setFromBufferAttribute(s),this.morphTargetsRelative?(dt.addVectors(this.boundingBox.min,Pt.min),this.boundingBox.expandByPoint(dt),dt.addVectors(this.boundingBox.max,Pt.max),this.boundingBox.expandByPoint(dt)):(this.boundingBox.expandByPoint(Pt.min),this.boundingBox.expandByPoint(Pt.max))}}else this.boundingBox.makeEmpty();(isNaN(this.boundingBox.min.x)||isNaN(this.boundingBox.min.y)||isNaN(this.boundingBox.min.z))&&console.error('THREE.BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.',this)}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new pi);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute)return console.error("THREE.BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.",this),void this.boundingSphere.set(new L,1/0);if(e){let n=this.boundingSphere.center;if(Pt.setFromBufferAttribute(e),t)for(let s=0,a=t.length;s<a;s++){let o=t[s];_r.setFromBufferAttribute(o),this.morphTargetsRelative?(dt.addVectors(Pt.min,_r.min),Pt.expandByPoint(dt),dt.addVectors(Pt.max,_r.max),Pt.expandByPoint(dt)):(Pt.expandByPoint(_r.min),Pt.expandByPoint(_r.max))}Pt.getCenter(n);let r=0;for(let s=0,a=e.count;s<a;s++)dt.fromBufferAttribute(e,s),r=Math.max(r,n.distanceToSquared(dt));if(t)for(let s=0,a=t.length;s<a;s++){let o=t[s],l=this.morphTargetsRelative;for(let c=0,h=o.count;c<h;c++)dt.fromBufferAttribute(o,c),l&&(On.fromBufferAttribute(e,c),dt.add(On)),r=Math.max(r,n.distanceToSquared(dt))}this.boundingSphere.radius=Math.sqrt(r),isNaN(this.boundingSphere.radius)&&console.error('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.',this)}}computeTangents(){let e=this.index,t=this.attributes;if(e===null||t.position===void 0||t.normal===void 0||t.uv===void 0)return void console.error("THREE.BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");let n=t.position,r=t.normal,s=t.uv;this.hasAttribute("tangent")===!1&&this.setAttribute("tangent",new zt(new Float32Array(4*n.count),4));let a=this.getAttribute("tangent"),o=[],l=[];for(let E=0;E<n.count;E++)o[E]=new L,l[E]=new L;let c=new L,h=new L,d=new L,u=new le,p=new le,m=new le,v=new L,g=new L;function f(E,_,T){c.fromBufferAttribute(n,E),h.fromBufferAttribute(n,_),d.fromBufferAttribute(n,T),u.fromBufferAttribute(s,E),p.fromBufferAttribute(s,_),m.fromBufferAttribute(s,T),h.sub(c),d.sub(c),p.sub(u),m.sub(u);let w=1/(p.x*m.y-m.x*p.y);isFinite(w)&&(v.copy(h).multiplyScalar(m.y).addScaledVector(d,-p.y).multiplyScalar(w),g.copy(d).multiplyScalar(p.x).addScaledVector(h,-m.x).multiplyScalar(w),o[E].add(v),o[_].add(v),o[T].add(v),l[E].add(g),l[_].add(g),l[T].add(g))}let y=this.groups;y.length===0&&(y=[{start:0,count:e.count}]);for(let E=0,_=y.length;E<_;++E){let T=y[E],w=T.start;for(let C=w,I=w+T.count;C<I;C+=3)f(e.getX(C+0),e.getX(C+1),e.getX(C+2))}let x=new L,M=new L,A=new L,b=new L;function S(E){A.fromBufferAttribute(r,E),b.copy(A);let _=o[E];x.copy(_),x.sub(A.multiplyScalar(A.dot(_))).normalize(),M.crossVectors(b,_);let T=M.dot(l[E])<0?-1:1;a.setXYZW(E,x.x,x.y,x.z,T)}for(let E=0,_=y.length;E<_;++E){let T=y[E],w=T.start;for(let C=w,I=w+T.count;C<I;C+=3)S(e.getX(C+0)),S(e.getX(C+1)),S(e.getX(C+2))}}computeVertexNormals(){let e=this.index,t=this.getAttribute("position");if(t!==void 0){let n=this.getAttribute("normal");if(n===void 0)n=new zt(new Float32Array(3*t.count),3),this.setAttribute("normal",n);else for(let u=0,p=n.count;u<p;u++)n.setXYZ(u,0,0,0);let r=new L,s=new L,a=new L,o=new L,l=new L,c=new L,h=new L,d=new L;if(e)for(let u=0,p=e.count;u<p;u+=3){let m=e.getX(u+0),v=e.getX(u+1),g=e.getX(u+2);r.fromBufferAttribute(t,m),s.fromBufferAttribute(t,v),a.fromBufferAttribute(t,g),h.subVectors(a,s),d.subVectors(r,s),h.cross(d),o.fromBufferAttribute(n,m),l.fromBufferAttribute(n,v),c.fromBufferAttribute(n,g),o.add(h),l.add(h),c.add(h),n.setXYZ(m,o.x,o.y,o.z),n.setXYZ(v,l.x,l.y,l.z),n.setXYZ(g,c.x,c.y,c.z)}else for(let u=0,p=t.count;u<p;u+=3)r.fromBufferAttribute(t,u+0),s.fromBufferAttribute(t,u+1),a.fromBufferAttribute(t,u+2),h.subVectors(a,s),d.subVectors(r,s),h.cross(d),n.setXYZ(u+0,h.x,h.y,h.z),n.setXYZ(u+1,h.x,h.y,h.z),n.setXYZ(u+2,h.x,h.y,h.z);this.normalizeNormals(),n.needsUpdate=!0}}normalizeNormals(){let e=this.attributes.normal;for(let t=0,n=e.count;t<n;t++)dt.fromBufferAttribute(e,t),dt.normalize(),e.setXYZ(t,dt.x,dt.y,dt.z)}toNonIndexed(){function e(o,l){let c=o.array,h=o.itemSize,d=o.normalized,u=new c.constructor(l.length*h),p=0,m=0;for(let v=0,g=l.length;v<g;v++){p=o.isInterleavedBufferAttribute?l[v]*o.data.stride+o.offset:l[v]*h;for(let f=0;f<h;f++)u[m++]=c[p++]}return new zt(u,h,d)}if(this.index===null)return console.warn("THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."),this;let t=new i,n=this.index.array,r=this.attributes;for(let o in r){let l=e(r[o],n);t.setAttribute(o,l)}let s=this.morphAttributes;for(let o in s){let l=[],c=s[o];for(let h=0,d=c.length;h<d;h++){let u=e(c[h],n);l.push(u)}t.morphAttributes[o]=l}t.morphTargetsRelative=this.morphTargetsRelative;let a=this.groups;for(let o=0,l=a.length;o<l;o++){let c=a[o];t.addGroup(c.start,c.count,c.materialIndex)}return t}toJSON(){let e={metadata:{version:4.6,type:"BufferGeometry",generator:"BufferGeometry.toJSON"}};if(e.uuid=this.uuid,e.type=this.type,this.name!==""&&(e.name=this.name),Object.keys(this.userData).length>0&&(e.userData=this.userData),this.parameters!==void 0){let l=this.parameters;for(let c in l)l[c]!==void 0&&(e[c]=l[c]);return e}e.data={attributes:{}};let t=this.index;t!==null&&(e.data.index={type:t.array.constructor.name,array:Array.prototype.slice.call(t.array)});let n=this.attributes;for(let l in n){let c=n[l];e.data.attributes[l]=c.toJSON(e.data)}let r={},s=!1;for(let l in this.morphAttributes){let c=this.morphAttributes[l],h=[];for(let d=0,u=c.length;d<u;d++){let p=c[d];h.push(p.toJSON(e.data))}h.length>0&&(r[l]=h,s=!0)}s&&(e.data.morphAttributes=r,e.data.morphTargetsRelative=this.morphTargetsRelative);let a=this.groups;a.length>0&&(e.data.groups=JSON.parse(JSON.stringify(a)));let o=this.boundingSphere;return o!==null&&(e.data.boundingSphere={center:o.center.toArray(),radius:o.radius}),e}clone(){return new this.constructor().copy(this)}copy(e){this.index=null,this.attributes={},this.morphAttributes={},this.groups=[],this.boundingBox=null,this.boundingSphere=null;let t={};this.name=e.name;let n=e.index;n!==null&&this.setIndex(n.clone(t));let r=e.attributes;for(let c in r){let h=r[c];this.setAttribute(c,h.clone(t))}let s=e.morphAttributes;for(let c in s){let h=[],d=s[c];for(let u=0,p=d.length;u<p;u++)h.push(d[u].clone(t));this.morphAttributes[c]=h}this.morphTargetsRelative=e.morphTargetsRelative;let a=e.groups;for(let c=0,h=a.length;c<h;c++){let d=a[c];this.addGroup(d.start,d.count,d.materialIndex)}let o=e.boundingBox;o!==null&&(this.boundingBox=o.clone());let l=e.boundingSphere;return l!==null&&(this.boundingSphere=l.clone()),this.drawRange.start=e.drawRange.start,this.drawRange.count=e.drawRange.count,this.userData=e.userData,this}dispose(){this.dispatchEvent({type:"dispose"})}},wh=new fe,nn=new un,us=new pi,Th=new L,ds=new L,ps=new L,fs=new L,fo=new L,ms=new L,Eh=new L,gs=new L,it=class extends xt{constructor(e=new Xe,t=new fi){super(),this.isMesh=!0,this.type="Mesh",this.geometry=e,this.material=t,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),e.morphTargetInfluences!==void 0&&(this.morphTargetInfluences=e.morphTargetInfluences.slice()),e.morphTargetDictionary!==void 0&&(this.morphTargetDictionary=Object.assign({},e.morphTargetDictionary)),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}updateMorphTargets(){let e=this.geometry.morphAttributes,t=Object.keys(e);if(t.length>0){let n=e[t[0]];if(n!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,s=n.length;r<s;r++){let a=n[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[a]=r}}}}getVertexPosition(e,t){let n=this.geometry,r=n.attributes.position,s=n.morphAttributes.position,a=n.morphTargetsRelative;t.fromBufferAttribute(r,e);let o=this.morphTargetInfluences;if(s&&o){ms.set(0,0,0);for(let l=0,c=s.length;l<c;l++){let h=o[l],d=s[l];h!==0&&(fo.fromBufferAttribute(d,e),a?ms.addScaledVector(fo,h):ms.addScaledVector(fo.sub(t),h))}t.add(ms)}return t}raycast(e,t){let n=this.geometry,r=this.material,s=this.matrixWorld;if(r!==void 0){if(n.boundingSphere===null&&n.computeBoundingSphere(),us.copy(n.boundingSphere),us.applyMatrix4(s),nn.copy(e.ray).recast(e.near),us.containsPoint(nn.origin)===!1&&(nn.intersectSphere(us,Th)===null||nn.origin.distanceToSquared(Th)>(e.far-e.near)**2))return;wh.copy(s).invert(),nn.copy(e.ray).applyMatrix4(wh),n.boundingBox!==null&&nn.intersectsBox(n.boundingBox)===!1||this._computeIntersections(e,t,nn)}}_computeIntersections(e,t,n){let r,s=this.geometry,a=this.material,o=s.index,l=s.attributes.position,c=s.attributes.uv,h=s.attributes.uv1,d=s.attributes.normal,u=s.groups,p=s.drawRange;if(o!==null)if(Array.isArray(a))for(let m=0,v=u.length;m<v;m++){let g=u[m],f=a[g.materialIndex];for(let y=Math.max(g.start,p.start),x=Math.min(o.count,Math.min(g.start+g.count,p.start+p.count));y<x;y+=3)r=vs(this,f,e,n,c,h,d,o.getX(y),o.getX(y+1),o.getX(y+2)),r&&(r.faceIndex=Math.floor(y/3),r.face.materialIndex=g.materialIndex,t.push(r))}else for(let m=Math.max(0,p.start),v=Math.min(o.count,p.start+p.count);m<v;m+=3)r=vs(this,a,e,n,c,h,d,o.getX(m),o.getX(m+1),o.getX(m+2)),r&&(r.faceIndex=Math.floor(m/3),t.push(r));else if(l!==void 0)if(Array.isArray(a))for(let m=0,v=u.length;m<v;m++){let g=u[m],f=a[g.materialIndex];for(let y=Math.max(g.start,p.start),x=Math.min(l.count,Math.min(g.start+g.count,p.start+p.count));y<x;y+=3)r=vs(this,f,e,n,c,h,d,y,y+1,y+2),r&&(r.faceIndex=Math.floor(y/3),r.face.materialIndex=g.materialIndex,t.push(r))}else for(let m=Math.max(0,p.start),v=Math.min(l.count,p.start+p.count);m<v;m+=3)r=vs(this,a,e,n,c,h,d,m,m+1,m+2),r&&(r.faceIndex=Math.floor(m/3),t.push(r))}};function vs(i,e,t,n,r,s,a,o,l,c){i.getVertexPosition(o,ds),i.getVertexPosition(l,ps),i.getVertexPosition(c,fs);let h=function(d,u,p,m,v,g,f,y){let x;if(x=u.side===Tt?m.intersectTriangle(f,g,v,!0,y):m.intersectTriangle(v,g,f,u.side===Bi,y),x===null)return null;gs.copy(y),gs.applyMatrix4(d.matrixWorld);let M=p.ray.origin.distanceTo(gs);return M<p.near||M>p.far?null:{distance:M,point:gs.clone(),object:d}}(i,e,t,n,ds,ps,fs,Eh);if(h){let d=new L;ui.getBarycoord(Eh,ds,ps,fs,d),r&&(h.uv=ui.getInterpolatedAttribute(r,o,l,c,d,new le)),s&&(h.uv1=ui.getInterpolatedAttribute(s,o,l,c,d,new le)),a&&(h.normal=ui.getInterpolatedAttribute(a,o,l,c,d,new L),h.normal.dot(n.direction)>0&&h.normal.multiplyScalar(-1));let u={a:o,b:l,c,normal:new L,materialIndex:0};ui.getNormal(ds,ps,fs,u.normal),h.face=u,h.barycoord=d}return h}var Vi=class i extends Xe{constructor(e=1,t=1,n=1,r=1,s=1,a=1){super(),this.type="BoxGeometry",this.parameters={width:e,height:t,depth:n,widthSegments:r,heightSegments:s,depthSegments:a};let o=this;r=Math.floor(r),s=Math.floor(s),a=Math.floor(a);let l=[],c=[],h=[],d=[],u=0,p=0;function m(v,g,f,y,x,M,A,b,S,E,_){let T=M/S,w=A/E,C=M/2,I=A/2,D=b/2,z=S+1,j=E+1,ee=0,$=0,W=new L;for(let ie=0;ie<j;ie++){let G=ie*w-I;for(let Z=0;Z<z;Z++){let te=Z*T-C;W[v]=te*y,W[g]=G*x,W[f]=D,c.push(W.x,W.y,W.z),W[v]=0,W[g]=0,W[f]=b>0?1:-1,h.push(W.x,W.y,W.z),d.push(Z/S),d.push(1-ie/E),ee+=1}}for(let ie=0;ie<E;ie++)for(let G=0;G<S;G++){let Z=u+G+z*ie,te=u+G+z*(ie+1),oe=u+(G+1)+z*(ie+1),N=u+(G+1)+z*ie;l.push(Z,te,N),l.push(te,oe,N),$+=6}o.addGroup(p,$,_),p+=$,u+=ee}m("z","y","x",-1,-1,n,t,e,a,s,0),m("z","y","x",1,-1,n,t,-e,a,s,1),m("x","z","y",1,1,e,n,t,r,a,2),m("x","z","y",1,-1,e,n,-t,r,a,3),m("x","y","z",1,-1,e,t,n,r,s,4),m("x","y","z",-1,-1,e,t,-n,r,s,5),this.setIndex(l),this.setAttribute("position",new xe(c,3)),this.setAttribute("normal",new xe(h,3)),this.setAttribute("uv",new xe(d,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.width,e.height,e.depth,e.widthSegments,e.heightSegments,e.depthSegments)}};function Zn(i){let e={};for(let t in i){e[t]={};for(let n in i[t]){let r=i[t][n];r&&(r.isColor||r.isMatrix3||r.isMatrix4||r.isVector2||r.isVector3||r.isVector4||r.isTexture||r.isQuaternion)?r.isRenderTargetTexture?(console.warn("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."),e[t][n]=null):e[t][n]=r.clone():Array.isArray(r)?e[t][n]=r.slice():e[t][n]=r}}return e}function _t(i){let e={};for(let t=0;t<i.length;t++){let n=Zn(i[t]);for(let r in n)e[r]=n[r]}return e}function Au(i){let e=i.getRenderTarget();return e===null?i.outputColorSpace:e.isXRRenderTarget===!0?e.texture.colorSpace:Ge.workingColorSpace}var sp={clone:Zn,merge:_t},Mt=class extends ki{constructor(e){super(),this.isShaderMaterial=!0,this.type="ShaderMaterial",this.defines={},this.uniforms={},this.uniformsGroups=[],this.vertexShader=`void main() {
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,this.fragmentShader=`void main() {
	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );
}`,this.linewidth=1,this.wireframe=!1,this.wireframeLinewidth=1,this.fog=!1,this.lights=!1,this.clipping=!1,this.forceSinglePass=!0,this.extensions={clipCullDistance:!1,multiDraw:!1},this.defaultAttributeValues={color:[1,1,1],uv:[0,0],uv1:[0,0]},this.index0AttributeName=void 0,this.uniformsNeedUpdate=!1,this.glslVersion=null,e!==void 0&&this.setValues(e)}copy(e){return super.copy(e),this.fragmentShader=e.fragmentShader,this.vertexShader=e.vertexShader,this.uniforms=Zn(e.uniforms),this.uniformsGroups=function(t){let n=[];for(let r=0;r<t.length;r++)n.push(t[r].clone());return n}(e.uniformsGroups),this.defines=Object.assign({},e.defines),this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.fog=e.fog,this.lights=e.lights,this.clipping=e.clipping,this.extensions=Object.assign({},e.extensions),this.glslVersion=e.glslVersion,this}toJSON(e){let t=super.toJSON(e);t.glslVersion=this.glslVersion,t.uniforms={};for(let r in this.uniforms){let s=this.uniforms[r].value;s&&s.isTexture?t.uniforms[r]={type:"t",value:s.toJSON(e).uuid}:s&&s.isColor?t.uniforms[r]={type:"c",value:s.getHex()}:s&&s.isVector2?t.uniforms[r]={type:"v2",value:s.toArray()}:s&&s.isVector3?t.uniforms[r]={type:"v3",value:s.toArray()}:s&&s.isVector4?t.uniforms[r]={type:"v4",value:s.toArray()}:s&&s.isMatrix3?t.uniforms[r]={type:"m3",value:s.toArray()}:s&&s.isMatrix4?t.uniforms[r]={type:"m4",value:s.toArray()}:t.uniforms[r]={value:s}}Object.keys(this.defines).length>0&&(t.defines=this.defines),t.vertexShader=this.vertexShader,t.fragmentShader=this.fragmentShader,t.lights=this.lights,t.clipping=this.clipping;let n={};for(let r in this.extensions)this.extensions[r]===!0&&(n[r]=!0);return Object.keys(n).length>0&&(t.extensions=n),t}},dn=class extends xt{constructor(){super(),this.isCamera=!0,this.type="Camera",this.matrixWorldInverse=new fe,this.projectionMatrix=new fe,this.projectionMatrixInverse=new fe,this.coordinateSystem=Yn}copy(e,t){return super.copy(e,t),this.matrixWorldInverse.copy(e.matrixWorldInverse),this.projectionMatrix.copy(e.projectionMatrix),this.projectionMatrixInverse.copy(e.projectionMatrixInverse),this.coordinateSystem=e.coordinateSystem,this}getWorldDirection(e){return super.getWorldDirection(e).negate()}updateMatrixWorld(e){super.updateMatrixWorld(e),this.matrixWorldInverse.copy(this.matrixWorld).invert()}updateWorldMatrix(e,t){super.updateWorldMatrix(e,t),this.matrixWorldInverse.copy(this.matrixWorld).invert()}clone(){return new this.constructor().copy(this)}},Ni=new L,Ah=new le,Ch=new le,yt=class extends dn{constructor(e=50,t=1,n=.1,r=2e3){super(),this.isPerspectiveCamera=!0,this.type="PerspectiveCamera",this.fov=e,this.zoom=1,this.near=n,this.far=r,this.focus=10,this.aspect=t,this.view=null,this.filmGauge=35,this.filmOffset=0,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.fov=e.fov,this.zoom=e.zoom,this.near=e.near,this.far=e.far,this.focus=e.focus,this.aspect=e.aspect,this.view=e.view===null?null:Object.assign({},e.view),this.filmGauge=e.filmGauge,this.filmOffset=e.filmOffset,this}setFocalLength(e){let t=.5*this.getFilmHeight()/e;this.fov=2*ll*Math.atan(t),this.updateProjectionMatrix()}getFocalLength(){let e=Math.tan(.5*Os*this.fov);return .5*this.getFilmHeight()/e}getEffectiveFOV(){return 2*ll*Math.atan(Math.tan(.5*Os*this.fov)/this.zoom)}getFilmWidth(){return this.filmGauge*Math.min(this.aspect,1)}getFilmHeight(){return this.filmGauge/Math.max(this.aspect,1)}getViewBounds(e,t,n){Ni.set(-1,-1,.5).applyMatrix4(this.projectionMatrixInverse),t.set(Ni.x,Ni.y).multiplyScalar(-e/Ni.z),Ni.set(1,1,.5).applyMatrix4(this.projectionMatrixInverse),n.set(Ni.x,Ni.y).multiplyScalar(-e/Ni.z)}getViewSize(e,t){return this.getViewBounds(e,Ah,Ch),t.subVectors(Ch,Ah)}setViewOffset(e,t,n,r,s,a){this.aspect=e/t,this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=n,this.view.offsetY=r,this.view.width=s,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=this.near,t=e*Math.tan(.5*Os*this.fov)/this.zoom,n=2*t,r=this.aspect*n,s=-.5*r,a=this.view;if(this.view!==null&&this.view.enabled){let l=a.fullWidth,c=a.fullHeight;s+=a.offsetX*r/l,t-=a.offsetY*n/c,r*=a.width/l,n*=a.height/c}let o=this.filmOffset;o!==0&&(s+=e*o/this.getFilmWidth()),this.projectionMatrix.makePerspective(s,s+r,t,t-n,e,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.fov=this.fov,t.object.zoom=this.zoom,t.object.near=this.near,t.object.far=this.far,t.object.focus=this.focus,t.object.aspect=this.aspect,this.view!==null&&(t.object.view=Object.assign({},this.view)),t.object.filmGauge=this.filmGauge,t.object.filmOffset=this.filmOffset,t}},Fn=-90,dl=class extends xt{constructor(e,t,n){super(),this.type="CubeCamera",this.renderTarget=n,this.coordinateSystem=null,this.activeMipmapLevel=0;let r=new yt(Fn,1,e,t);r.layers=this.layers,this.add(r);let s=new yt(Fn,1,e,t);s.layers=this.layers,this.add(s);let a=new yt(Fn,1,e,t);a.layers=this.layers,this.add(a);let o=new yt(Fn,1,e,t);o.layers=this.layers,this.add(o);let l=new yt(Fn,1,e,t);l.layers=this.layers,this.add(l);let c=new yt(Fn,1,e,t);c.layers=this.layers,this.add(c)}updateCoordinateSystem(){let e=this.coordinateSystem,t=this.children.concat(),[n,r,s,a,o,l]=t;for(let c of t)this.remove(c);if(e===Yn)n.up.set(0,1,0),n.lookAt(1,0,0),r.up.set(0,1,0),r.lookAt(-1,0,0),s.up.set(0,0,-1),s.lookAt(0,1,0),a.up.set(0,0,1),a.lookAt(0,-1,0),o.up.set(0,1,0),o.lookAt(0,0,1),l.up.set(0,1,0),l.lookAt(0,0,-1);else{if(e!==Hs)throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: "+e);n.up.set(0,-1,0),n.lookAt(-1,0,0),r.up.set(0,-1,0),r.lookAt(1,0,0),s.up.set(0,0,1),s.lookAt(0,1,0),a.up.set(0,0,-1),a.lookAt(0,-1,0),o.up.set(0,-1,0),o.lookAt(0,0,1),l.up.set(0,-1,0),l.lookAt(0,0,-1)}for(let c of t)this.add(c),c.updateMatrixWorld()}update(e,t){this.parent===null&&this.updateMatrixWorld();let{renderTarget:n,activeMipmapLevel:r}=this;this.coordinateSystem!==e.coordinateSystem&&(this.coordinateSystem=e.coordinateSystem,this.updateCoordinateSystem());let[s,a,o,l,c,h]=this.children,d=e.getRenderTarget(),u=e.getActiveCubeFace(),p=e.getActiveMipmapLevel(),m=e.xr.enabled;e.xr.enabled=!1;let v=n.texture.generateMipmaps;n.texture.generateMipmaps=!1,e.setRenderTarget(n,0,r),e.render(t,s),e.setRenderTarget(n,1,r),e.render(t,a),e.setRenderTarget(n,2,r),e.render(t,o),e.setRenderTarget(n,3,r),e.render(t,l),e.setRenderTarget(n,4,r),e.render(t,c),n.texture.generateMipmaps=v,e.setRenderTarget(n,5,r),e.render(t,h),e.setRenderTarget(d,u,p),e.xr.enabled=m,n.texture.needsPMREMUpdate=!0}},Ys=class extends Et{constructor(e,t,n,r,s,a,o,l,c,h){super(e=e!==void 0?e:[],t=t!==void 0?t:Wn,n,r,s,a,o,l,c,h),this.isCubeTexture=!0,this.flipY=!1}get images(){return this.image}set images(e){this.image=e}},pl=class extends ti{constructor(e=1,t={}){super(e,e,t),this.isWebGLCubeRenderTarget=!0;let n={width:e,height:e,depth:1},r=[n,n,n,n,n,n];this.texture=new Ys(r,t.mapping,t.wrapS,t.wrapT,t.magFilter,t.minFilter,t.format,t.type,t.anisotropy,t.colorSpace),this.texture.isRenderTargetTexture=!0,this.texture.generateMipmaps=t.generateMipmaps!==void 0&&t.generateMipmaps,this.texture.minFilter=t.minFilter!==void 0?t.minFilter:Lt}fromEquirectangularTexture(e,t){this.texture.type=t.type,this.texture.colorSpace=t.colorSpace,this.texture.generateMipmaps=t.generateMipmaps,this.texture.minFilter=t.minFilter,this.texture.magFilter=t.magFilter;let n={uniforms:{tEquirect:{value:null}},vertexShader:`

				varying vec3 vWorldDirection;

				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {

					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );

				}

				void main() {

					vWorldDirection = transformDirection( position, modelMatrix );

					#include <begin_vertex>
					#include <project_vertex>

				}
			`,fragmentShader:`

				uniform sampler2D tEquirect;

				varying vec3 vWorldDirection;

				#include <common>

				void main() {

					vec3 direction = normalize( vWorldDirection );

					vec2 sampleUV = equirectUv( direction );

					gl_FragColor = texture2D( tEquirect, sampleUV );

				}
			`},r=new Vi(5,5,5),s=new Mt({name:"CubemapFromEquirect",uniforms:Zn(n.uniforms),vertexShader:n.vertexShader,fragmentShader:n.fragmentShader,side:Tt,blending:0});s.uniforms.tEquirect.value=t;let a=new it(r,s),o=t.minFilter;return t.minFilter===kn&&(t.minFilter=Lt),new dl(1,10,this).update(e,a),t.minFilter=o,a.geometry.dispose(),a.material.dispose(),this}clear(e,t,n,r){let s=e.getRenderTarget();for(let a=0;a<6;a++)e.setRenderTarget(this,a),e.clear(t,n,r);e.setRenderTarget(s)}},mo=new L,ap=new L,op=new Le,bi=class{constructor(e=new L(1,0,0),t=0){this.isPlane=!0,this.normal=e,this.constant=t}set(e,t){return this.normal.copy(e),this.constant=t,this}setComponents(e,t,n,r){return this.normal.set(e,t,n),this.constant=r,this}setFromNormalAndCoplanarPoint(e,t){return this.normal.copy(e),this.constant=-t.dot(this.normal),this}setFromCoplanarPoints(e,t,n){let r=mo.subVectors(n,t).cross(ap.subVectors(e,t)).normalize();return this.setFromNormalAndCoplanarPoint(r,e),this}copy(e){return this.normal.copy(e.normal),this.constant=e.constant,this}normalize(){let e=1/this.normal.length();return this.normal.multiplyScalar(e),this.constant*=e,this}negate(){return this.constant*=-1,this.normal.negate(),this}distanceToPoint(e){return this.normal.dot(e)+this.constant}distanceToSphere(e){return this.distanceToPoint(e.center)-e.radius}projectPoint(e,t){return t.copy(e).addScaledVector(this.normal,-this.distanceToPoint(e))}intersectLine(e,t){let n=e.delta(mo),r=this.normal.dot(n);if(r===0)return this.distanceToPoint(e.start)===0?t.copy(e.start):null;let s=-(e.start.dot(this.normal)+this.constant)/r;return s<0||s>1?null:t.copy(e.start).addScaledVector(n,s)}intersectsLine(e){let t=this.distanceToPoint(e.start),n=this.distanceToPoint(e.end);return t<0&&n>0||n<0&&t>0}intersectsBox(e){return e.intersectsPlane(this)}intersectsSphere(e){return e.intersectsPlane(this)}coplanarPoint(e){return e.copy(this.normal).multiplyScalar(-this.constant)}applyMatrix4(e,t){let n=t||op.getNormalMatrix(e),r=this.coplanarPoint(mo).applyMatrix4(e),s=this.normal.applyMatrix3(n).normalize();return this.constant=-r.dot(s),this}translate(e){return this.constant-=e.dot(this.normal),this}equals(e){return e.normal.equals(this.normal)&&e.constant===this.constant}clone(){return new this.constructor().copy(this)}},rn=new pi,ys=new L,Kn=class{constructor(e=new bi,t=new bi,n=new bi,r=new bi,s=new bi,a=new bi){this.planes=[e,t,n,r,s,a]}set(e,t,n,r,s,a){let o=this.planes;return o[0].copy(e),o[1].copy(t),o[2].copy(n),o[3].copy(r),o[4].copy(s),o[5].copy(a),this}copy(e){let t=this.planes;for(let n=0;n<6;n++)t[n].copy(e.planes[n]);return this}setFromProjectionMatrix(e,t=2e3){let n=this.planes,r=e.elements,s=r[0],a=r[1],o=r[2],l=r[3],c=r[4],h=r[5],d=r[6],u=r[7],p=r[8],m=r[9],v=r[10],g=r[11],f=r[12],y=r[13],x=r[14],M=r[15];if(n[0].setComponents(l-s,u-c,g-p,M-f).normalize(),n[1].setComponents(l+s,u+c,g+p,M+f).normalize(),n[2].setComponents(l+a,u+h,g+m,M+y).normalize(),n[3].setComponents(l-a,u-h,g-m,M-y).normalize(),n[4].setComponents(l-o,u-d,g-v,M-x).normalize(),t===Yn)n[5].setComponents(l+o,u+d,g+v,M+x).normalize();else{if(t!==Hs)throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: "+t);n[5].setComponents(o,d,v,x).normalize()}return this}intersectsObject(e){if(e.boundingSphere!==void 0)e.boundingSphere===null&&e.computeBoundingSphere(),rn.copy(e.boundingSphere).applyMatrix4(e.matrixWorld);else{let t=e.geometry;t.boundingSphere===null&&t.computeBoundingSphere(),rn.copy(t.boundingSphere).applyMatrix4(e.matrixWorld)}return this.intersectsSphere(rn)}intersectsSprite(e){return rn.center.set(0,0,0),rn.radius=.7071067811865476,rn.applyMatrix4(e.matrixWorld),this.intersectsSphere(rn)}intersectsSphere(e){let t=this.planes,n=e.center,r=-e.radius;for(let s=0;s<6;s++)if(t[s].distanceToPoint(n)<r)return!1;return!0}intersectsBox(e){let t=this.planes;for(let n=0;n<6;n++){let r=t[n];if(ys.x=r.normal.x>0?e.max.x:e.min.x,ys.y=r.normal.y>0?e.max.y:e.min.y,ys.z=r.normal.z>0?e.max.z:e.min.z,r.distanceToPoint(ys)<0)return!1}return!0}containsPoint(e){let t=this.planes;for(let n=0;n<6;n++)if(t[n].distanceToPoint(e)<0)return!1;return!0}clone(){return new this.constructor().copy(this)}};function Cu(){let i=null,e=!1,t=null,n=null;function r(s,a){t(s,a),n=i.requestAnimationFrame(r)}return{start:function(){e!==!0&&t!==null&&(n=i.requestAnimationFrame(r),e=!0)},stop:function(){i.cancelAnimationFrame(n),e=!1},setAnimationLoop:function(s){t=s},setContext:function(s){i=s}}}function lp(i){let e=new WeakMap;return{get:function(t){return t.isInterleavedBufferAttribute&&(t=t.data),e.get(t)},remove:function(t){t.isInterleavedBufferAttribute&&(t=t.data);let n=e.get(t);n&&(i.deleteBuffer(n.buffer),e.delete(t))},update:function(t,n){if(t.isInterleavedBufferAttribute&&(t=t.data),t.isGLBufferAttribute){let s=e.get(t);return void((!s||s.version<t.version)&&e.set(t,{buffer:t.buffer,type:t.type,bytesPerElement:t.elementSize,version:t.version}))}let r=e.get(t);if(r===void 0)e.set(t,function(s,a){let o=s.array,l=s.usage,c=o.byteLength,h=i.createBuffer(),d;if(i.bindBuffer(a,h),i.bufferData(a,o,l),s.onUploadCallback(),o instanceof Float32Array)d=i.FLOAT;else if(o instanceof Uint16Array)d=s.isFloat16BufferAttribute?i.HALF_FLOAT:i.UNSIGNED_SHORT;else if(o instanceof Int16Array)d=i.SHORT;else if(o instanceof Uint32Array)d=i.UNSIGNED_INT;else if(o instanceof Int32Array)d=i.INT;else if(o instanceof Int8Array)d=i.BYTE;else if(o instanceof Uint8Array)d=i.UNSIGNED_BYTE;else{if(!(o instanceof Uint8ClampedArray))throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: "+o);d=i.UNSIGNED_BYTE}return{buffer:h,type:d,bytesPerElement:o.BYTES_PER_ELEMENT,version:s.version,size:c}}(t,n));else if(r.version<t.version){if(r.size!==t.array.byteLength)throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");(function(s,a,o){let l=a.array,c=a.updateRanges;if(i.bindBuffer(o,s),c.length===0)i.bufferSubData(o,0,l);else{c.sort((d,u)=>d.start-u.start);let h=0;for(let d=1;d<c.length;d++){let u=c[h],p=c[d];p.start<=u.start+u.count+1?u.count=Math.max(u.count,p.start+p.count-u.start):(++h,c[h]=p)}c.length=h+1;for(let d=0,u=c.length;d<u;d++){let p=c[d];i.bufferSubData(o,p.start*l.BYTES_PER_ELEMENT,l,p.start,p.count)}a.clearUpdateRanges()}a.onUploadCallback()})(r.buffer,t,n),r.version=t.version}}}}var ii=class i extends Xe{constructor(e=1,t=1,n=1,r=1){super(),this.type="PlaneGeometry",this.parameters={width:e,height:t,widthSegments:n,heightSegments:r};let s=e/2,a=t/2,o=Math.floor(n),l=Math.floor(r),c=o+1,h=l+1,d=e/o,u=t/l,p=[],m=[],v=[],g=[];for(let f=0;f<h;f++){let y=f*u-a;for(let x=0;x<c;x++){let M=x*d-s;m.push(M,-y,0),v.push(0,0,1),g.push(x/o),g.push(1-f/l)}}for(let f=0;f<l;f++)for(let y=0;y<o;y++){let x=y+c*f,M=y+c*(f+1),A=y+1+c*(f+1),b=y+1+c*f;p.push(x,M,b),p.push(M,A,b)}this.setIndex(p),this.setAttribute("position",new xe(m,3)),this.setAttribute("normal",new xe(v,3)),this.setAttribute("uv",new xe(g,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.width,e.height,e.widthSegments,e.heightSegments)}},Ie={alphahash_fragment:`#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`,alphahash_pars_fragment:`#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`,alphamap_fragment:`#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`,alphamap_pars_fragment:`#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,alphatest_fragment:`#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`,alphatest_pars_fragment:`#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`,aomap_fragment:`#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	reflectedLight.indirectDiffuse *= ambientOcclusion;
	#if defined( USE_CLEARCOAT ) 
		clearcoatSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_SHEEN ) 
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
	#endif
#endif`,aomap_pars_fragment:`#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`,batching_pars_vertex:`#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec3 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 ).rgb;
	}
#endif`,batching_vertex:`#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`,begin_vertex:`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`,beginnormal_vertex:`vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,bsdfs:`float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`,iridescence_fragment:`#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`,bumpmap_pars_fragment:`#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`,clipping_planes_fragment:`#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`,clipping_planes_pars_fragment:`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`,clipping_planes_pars_vertex:`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`,clipping_planes_vertex:`#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`,color_fragment:`#if defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#elif defined( USE_COLOR )
	diffuseColor.rgb *= vColor;
#endif`,color_pars_fragment:`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR )
	varying vec3 vColor;
#endif`,color_pars_vertex:`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec3 vColor;
#endif`,color_vertex:`#if defined( USE_COLOR_ALPHA )
	vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
	vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.xyz *= instanceColor.xyz;
#endif
#ifdef USE_BATCHING_COLOR
	vec3 batchingColor = getBatchingColor( getIndirectIndex( gl_DrawID ) );
	vColor.xyz *= batchingColor.xyz;
#endif`,common:`#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
vec3 inverseTransformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( vec4( dir, 0.0 ) * matrix ).xyz );
}
mat3 transposeMat3( const in mat3 m ) {
	mat3 tmp;
	tmp[ 0 ] = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x );
	tmp[ 1 ] = vec3( m[ 0 ].y, m[ 1 ].y, m[ 2 ].y );
	tmp[ 2 ] = vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z );
	return tmp;
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`,cube_uv_reflection_fragment:`#ifdef ENVMAP_TYPE_CUBE_UV
	#define cubeUV_minMipLevel 4.0
	#define cubeUV_minTileSize 16.0
	float getFace( vec3 direction ) {
		vec3 absDirection = abs( direction );
		float face = - 1.0;
		if ( absDirection.x > absDirection.z ) {
			if ( absDirection.x > absDirection.y )
				face = direction.x > 0.0 ? 0.0 : 3.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		} else {
			if ( absDirection.z > absDirection.y )
				face = direction.z > 0.0 ? 2.0 : 5.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		}
		return face;
	}
	vec2 getUV( vec3 direction, float face ) {
		vec2 uv;
		if ( face == 0.0 ) {
			uv = vec2( direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 1.0 ) {
			uv = vec2( - direction.x, - direction.z ) / abs( direction.y );
		} else if ( face == 2.0 ) {
			uv = vec2( - direction.x, direction.y ) / abs( direction.z );
		} else if ( face == 3.0 ) {
			uv = vec2( - direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 4.0 ) {
			uv = vec2( - direction.x, direction.z ) / abs( direction.y );
		} else {
			uv = vec2( direction.x, direction.y ) / abs( direction.z );
		}
		return 0.5 * ( uv + 1.0 );
	}
	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
		float face = getFace( direction );
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		mipInt = max( mipInt, cubeUV_minMipLevel );
		float faceSize = exp2( mipInt );
		highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;
		if ( face > 2.0 ) {
			uv.y += faceSize;
			face -= 3.0;
		}
		uv.x += face * faceSize;
		uv.x += filterInt * 3.0 * cubeUV_minTileSize;
		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
		uv.x *= CUBEUV_TEXEL_WIDTH;
		uv.y *= CUBEUV_TEXEL_HEIGHT;
		#ifdef texture2DGradEXT
			return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;
		#else
			return texture2D( envMap, uv ).rgb;
		#endif
	}
	#define cubeUV_r0 1.0
	#define cubeUV_m0 - 2.0
	#define cubeUV_r1 0.8
	#define cubeUV_m1 - 1.0
	#define cubeUV_r4 0.4
	#define cubeUV_m4 2.0
	#define cubeUV_r5 0.305
	#define cubeUV_m5 3.0
	#define cubeUV_r6 0.21
	#define cubeUV_m6 4.0
	float roughnessToMip( float roughness ) {
		float mip = 0.0;
		if ( roughness >= cubeUV_r1 ) {
			mip = ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0;
		} else if ( roughness >= cubeUV_r4 ) {
			mip = ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1;
		} else if ( roughness >= cubeUV_r5 ) {
			mip = ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4;
		} else if ( roughness >= cubeUV_r6 ) {
			mip = ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5;
		} else {
			mip = - 2.0 * log2( 1.16 * roughness );		}
		return mip;
	}
	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {
		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );
		float mipF = fract( mip );
		float mipInt = floor( mip );
		vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );
		if ( mipF == 0.0 ) {
			return vec4( color0, 1.0 );
		} else {
			vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );
			return vec4( mix( color0, color1, mipF ), 1.0 );
		}
	}
#endif`,defaultnormal_vertex:`vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
	#ifdef FLIP_SIDED
		transformedTangent = - transformedTangent;
	#endif
#endif`,displacementmap_pars_vertex:`#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`,displacementmap_vertex:`#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,emissivemap_fragment:`#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`,emissivemap_pars_fragment:`#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`,colorspace_fragment:"gl_FragColor = linearToOutputTexel( gl_FragColor );",colorspace_pars_fragment:`
const mat3 LINEAR_SRGB_TO_LINEAR_DISPLAY_P3 = mat3(
	vec3( 0.8224621, 0.177538, 0.0 ),
	vec3( 0.0331941, 0.9668058, 0.0 ),
	vec3( 0.0170827, 0.0723974, 0.9105199 )
);
const mat3 LINEAR_DISPLAY_P3_TO_LINEAR_SRGB = mat3(
	vec3( 1.2249401, - 0.2249404, 0.0 ),
	vec3( - 0.0420569, 1.0420571, 0.0 ),
	vec3( - 0.0196376, - 0.0786361, 1.0982735 )
);
vec4 LinearSRGBToLinearDisplayP3( in vec4 value ) {
	return vec4( value.rgb * LINEAR_SRGB_TO_LINEAR_DISPLAY_P3, value.a );
}
vec4 LinearDisplayP3ToLinearSRGB( in vec4 value ) {
	return vec4( value.rgb * LINEAR_DISPLAY_P3_TO_LINEAR_SRGB, value.a );
}
vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`,envmap_fragment:`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * vec3( flipEnvMap * reflectVec.x, reflectVec.yz ) );
	#else
		vec4 envColor = vec4( 0.0 );
	#endif
	#ifdef ENVMAP_BLENDING_MULTIPLY
		outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_MIX )
		outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_ADD )
		outgoingLight += envColor.xyz * specularStrength * reflectivity;
	#endif
#endif`,envmap_common_pars_fragment:`#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform float flipEnvMap;
	uniform mat3 envMapRotation;
	#ifdef ENVMAP_TYPE_CUBE
		uniform samplerCube envMap;
	#else
		uniform sampler2D envMap;
	#endif
	
#endif`,envmap_pars_fragment:`#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`,envmap_pars_vertex:`#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		
		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`,envmap_physical_pars_fragment:`#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, roughness * roughness) );
			reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
#endif`,envmap_vertex:`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`,fog_vertex:`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`,fog_pars_vertex:`#ifdef USE_FOG
	varying float vFogDepth;
#endif`,fog_fragment:`#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`,fog_pars_fragment:`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`,gradientmap_pars_fragment:`#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( texture2D( gradientMap, coord ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`,lightmap_pars_fragment:`#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`,lights_lambert_fragment:`LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`,lights_lambert_pars_fragment:`varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`,lights_pars_begin:`uniform bool receiveShadow;
uniform vec3 ambientLightColor;
#if defined( USE_LIGHT_PROBES )
	uniform vec3 lightProbe[ 9 ];
#endif
vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {
	float x = normal.x, y = normal.y, z = normal.z;
	vec3 result = shCoefficients[ 0 ] * 0.886227;
	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;
	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;
	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;
	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;
	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;
	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );
	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;
	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );
	return result;
}
vec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {
	vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );
	return irradiance;
}
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
#endif`,lights_toon_fragment:`ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`,lights_toon_pars_fragment:`varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`,lights_phong_fragment:`BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`,lights_phong_pars_fragment:`varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`,lights_physical_fragment:`PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb * ( 1.0 - metalnessFactor );
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = mix( min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = mix( vec3( 0.04 ), diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.07, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`,lights_physical_pars_fragment:`struct PhysicalMaterial {
	vec3 diffuseColor;
	float roughness;
	vec3 specularColor;
	float specularF90;
	float dispersion;
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		float v = 0.5 / ( gv + gl );
		return saturate(v);
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = material.clearcoatRoughness;
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColor;
	float f90 = material.specularF90;
	float roughness = material.roughness;
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float V = V_GGX_SmithCorrelated_Anisotropic( material.alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( material.alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transposeMat3( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float a = roughness < 0.25 ? -339.2 * r2 + 161.4 * roughness - 25.9 : -8.48 * r2 + 14.3 * roughness - 9.95;
	float b = roughness < 0.25 ? 44.0 * r2 - 23.7 * roughness + 3.26 : 1.97 * r2 - 3.27 * roughness + 0.72;
	float DG = exp( a * dotNV + b ) + ( roughness < 0.25 ? 0.0 : 0.1 * ( roughness - 0.25 ) );
	return saturate( DG * RECIPROCAL_PI );
}
vec2 DFGApprox( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	const vec4 c0 = vec4( - 1, - 0.0275, - 0.572, 0.022 );
	const vec4 c1 = vec4( 1, 0.0425, 1.04, - 0.04 );
	vec4 r = roughness * c0 + c1;
	float a004 = min( r.x * r.x, exp2( - 9.28 * dotNV ) ) * r.x + r.y;
	vec2 fab = vec2( - 1.04, 1.04 ) * a004 + r.zw;
	return fab;
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = texture2D( ltc_1, uv );
		vec4 t2 = texture2D( ltc_2, uv );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColor * t2.x + ( vec3( 1.0 ) - material.specularColor ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
	#endif
	vec3 singleScattering = vec3( 0.0 );
	vec3 multiScattering = vec3( 0.0 );
	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.iridescence, material.iridescenceFresnel, material.roughness, singleScattering, multiScattering );
	#else
		computeMultiscattering( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, singleScattering, multiScattering );
	#endif
	vec3 totalScattering = singleScattering + multiScattering;
	vec3 diffuse = material.diffuseColor * ( 1.0 - max( max( totalScattering.r, totalScattering.g ), totalScattering.b ) );
	reflectedLight.indirectSpecular += radiance * singleScattering;
	reflectedLight.indirectSpecular += multiScattering * cosineWeightedIrradiance;
	reflectedLight.indirectDiffuse += diffuse * cosineWeightedIrradiance;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}`,lights_fragment_begin:`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		material.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );
	}
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif`,lights_fragment_maps:`#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
		iblIrradiance += getIBLIrradiance( geometryNormal );
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,lights_fragment_end:`#if defined( RE_IndirectDiffuse )
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`,logdepthbuf_fragment:`#if defined( USE_LOGDEPTHBUF )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`,logdepthbuf_pars_fragment:`#if defined( USE_LOGDEPTHBUF )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,logdepthbuf_pars_vertex:`#ifdef USE_LOGDEPTHBUF
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,logdepthbuf_vertex:`#ifdef USE_LOGDEPTHBUF
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`,map_fragment:`#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = vec4( mix( pow( sampledDiffuseColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), sampledDiffuseColor.rgb * 0.0773993808, vec3( lessThanEqual( sampledDiffuseColor.rgb, vec3( 0.04045 ) ) ) ), sampledDiffuseColor.w );
	
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`,map_pars_fragment:`#ifdef USE_MAP
	uniform sampler2D map;
#endif`,map_particle_fragment:`#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`,map_particle_pars_fragment:`#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,metalnessmap_fragment:`float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`,metalnessmap_pars_fragment:`#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`,morphinstance_vertex:`#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`,morphcolor_vertex:`#if defined( USE_MORPHCOLORS )
	vColor *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`,morphnormal_vertex:`#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,morphtarget_pars_vertex:`#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`,morphtarget_vertex:`#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,normal_fragment_begin:`float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`,normal_fragment_maps:`#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,normal_pars_fragment:`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,normal_pars_vertex:`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,normal_vertex:`#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
	#endif
#endif`,normalmap_pars_fragment:`#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`,clearcoat_normal_fragment_begin:`#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`,clearcoat_normal_fragment_maps:`#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`,clearcoat_pars_fragment:`#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`,iridescence_pars_fragment:`#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`,opaque_fragment:`#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,packing:`vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return depth * ( near - far ) - near;
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return ( near * far ) / ( ( far - near ) * depth - far );
}`,premultiplied_alpha_fragment:`#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`,project_vertex:`vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,dithering_fragment:`#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`,dithering_pars_fragment:`#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`,roughnessmap_fragment:`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`,roughnessmap_pars_fragment:`#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`,shadowmap_pars_fragment:`#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform sampler2D pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	float texture2DCompare( sampler2D depths, vec2 uv, float compare ) {
		return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );
	}
	vec2 texture2DDistribution( sampler2D shadow, vec2 uv ) {
		return unpackRGBATo2Half( texture2D( shadow, uv ) );
	}
	float VSMShadow (sampler2D shadow, vec2 uv, float compare ){
		float occlusion = 1.0;
		vec2 distribution = texture2DDistribution( shadow, uv );
		float hard_shadow = step( compare , distribution.x );
		if (hard_shadow != 1.0 ) {
			float distance = compare - distribution.x ;
			float variance = max( 0.00000, distribution.y * distribution.y );
			float softness_probability = variance / (variance + distance * distance );			softness_probability = clamp( ( softness_probability - 0.3 ) / ( 0.95 - 0.3 ), 0.0, 1.0 );			occlusion = clamp( max( hard_shadow, softness_probability ), 0.0, 1.0 );
		}
		return occlusion;
	}
	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		float shadow = 1.0;
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
		bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
		if ( frustumTest ) {
		#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx0 = - texelSize.x * shadowRadius;
			float dy0 = - texelSize.y * shadowRadius;
			float dx1 = + texelSize.x * shadowRadius;
			float dy1 = + texelSize.y * shadowRadius;
			float dx2 = dx0 / 2.0;
			float dy2 = dy0 / 2.0;
			float dx3 = dx1 / 2.0;
			float dy3 = dy1 / 2.0;
			shadow = (
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z )
			) * ( 1.0 / 17.0 );
		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx = texelSize.x;
			float dy = texelSize.y;
			vec2 uv = shadowCoord.xy;
			vec2 f = fract( uv * shadowMapSize + 0.5 );
			uv -= f * texelSize;
			shadow = (
				texture2DCompare( shadowMap, uv, shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, 0.0 ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 0.0 ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, dy ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 0.0, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( texture2DCompare( shadowMap, uv + vec2( dx, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( dx, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( mix( texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ),
						  f.x ),
					 mix( texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 2.0 * dy ), shadowCoord.z ),
						  f.x ),
					 f.y )
			) * ( 1.0 / 9.0 );
		#elif defined( SHADOWMAP_TYPE_VSM )
			shadow = VSMShadow( shadowMap, shadowCoord.xy, shadowCoord.z );
		#else
			shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );
		#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	vec2 cubeToUV( vec3 v, float texelSizeY ) {
		vec3 absV = abs( v );
		float scaleToCube = 1.0 / max( absV.x, max( absV.y, absV.z ) );
		absV *= scaleToCube;
		v *= scaleToCube * ( 1.0 - 2.0 * texelSizeY );
		vec2 planar = v.xy;
		float almostATexel = 1.5 * texelSizeY;
		float almostOne = 1.0 - almostATexel;
		if ( absV.z >= almostOne ) {
			if ( v.z > 0.0 )
				planar.x = 4.0 - v.x;
		} else if ( absV.x >= almostOne ) {
			float signX = sign( v.x );
			planar.x = v.z * signX + 2.0 * signX;
		} else if ( absV.y >= almostOne ) {
			float signY = sign( v.y );
			planar.x = v.x + 2.0 * signY + 2.0;
			planar.y = v.z * signY - 2.0;
		}
		return vec2( 0.125, 0.25 ) * planar + vec2( 0.375, 0.75 );
	}
	float getPointShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		
		float lightToPositionLength = length( lightToPosition );
		if ( lightToPositionLength - shadowCameraFar <= 0.0 && lightToPositionLength - shadowCameraNear >= 0.0 ) {
			float dp = ( lightToPositionLength - shadowCameraNear ) / ( shadowCameraFar - shadowCameraNear );			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );
			#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_PCF_SOFT ) || defined( SHADOWMAP_TYPE_VSM )
				vec2 offset = vec2( - 1, 1 ) * shadowRadius * texelSize.y;
				shadow = (
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxx, texelSize.y ), dp )
				) * ( 1.0 / 9.0 );
			#else
				shadow = texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp );
			#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
#endif`,shadowmap_pars_vertex:`#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`,shadowmap_vertex:`#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	vec3 shadowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`,shadowmask_pars_fragment:`float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`,skinbase_vertex:`#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`,skinning_pars_vertex:`#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,skinning_vertex:`#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`,skinnormal_vertex:`#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`,specularmap_fragment:`float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`,specularmap_pars_fragment:`#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`,tonemapping_fragment:`#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`,tonemapping_pars_fragment:`#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`,transmission_fragment:`#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = inverseTransformDirection( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`,transmission_pars_fragment:`#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
		
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
		
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		
		#else
		
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`,uv_pars_fragment:`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,uv_pars_vertex:`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,uv_vertex:`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`,worldpos_vertex:`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`,background_vert:`varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`,background_frag:`uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,backgroundCube_vert:`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,backgroundCube_frag:`#ifdef ENVMAP_TYPE_CUBE
	uniform samplerCube envMap;
#elif defined( ENVMAP_TYPE_CUBE_UV )
	uniform sampler2D envMap;
#endif
uniform float flipEnvMap;
uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <cube_uv_reflection_fragment>
void main() {
	#ifdef ENVMAP_TYPE_CUBE
		vec4 texColor = textureCube( envMap, backgroundRotation * vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ) );
	#elif defined( ENVMAP_TYPE_CUBE_UV )
		vec4 texColor = textureCubeUV( envMap, backgroundRotation * vWorldDirection, backgroundBlurriness );
	#else
		vec4 texColor = vec4( 0.0, 0.0, 0.0, 1.0 );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,cube_vert:`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,cube_frag:`uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,depth_vert:`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`,depth_frag:`#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	float fragCoordZ = 0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5;
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`,distanceRGBA_vert:`#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`,distanceRGBA_frag:`#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main () {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = packDepthToRGBA( dist );
}`,equirect_vert:`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`,equirect_frag:`uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,linedashed_vert:`uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,linedashed_frag:`uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,meshbasic_vert:`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`,meshbasic_frag:`uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshlambert_vert:`#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,meshlambert_frag:`#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshmatcap_vert:`#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`,meshmatcap_frag:`#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshnormal_vert:`#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`,meshnormal_frag:`#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <packing>
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( packNormalToRGB( normal ), diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`,meshphong_vert:`#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,meshphong_frag:`#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshphysical_vert:`#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`,meshphysical_frag:`#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
		float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );
		outgoingLight = outgoingLight * sheenEnergyComp + sheenSpecularDirect + sheenSpecularIndirect;
	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,meshtoon_vert:`#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,meshtoon_frag:`#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,points_vert:`uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`,points_frag:`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,shadow_vert:`#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,shadow_frag:`uniform vec3 color;
uniform float opacity;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,sprite_vert:`uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,sprite_frag:`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`},ue={common:{diffuse:{value:new we(16777215)},opacity:{value:1},map:{value:null},mapTransform:{value:new Le},alphaMap:{value:null},alphaMapTransform:{value:new Le},alphaTest:{value:0}},specularmap:{specularMap:{value:null},specularMapTransform:{value:new Le}},envmap:{envMap:{value:null},envMapRotation:{value:new Le},flipEnvMap:{value:-1},reflectivity:{value:1},ior:{value:1.5},refractionRatio:{value:.98}},aomap:{aoMap:{value:null},aoMapIntensity:{value:1},aoMapTransform:{value:new Le}},lightmap:{lightMap:{value:null},lightMapIntensity:{value:1},lightMapTransform:{value:new Le}},bumpmap:{bumpMap:{value:null},bumpMapTransform:{value:new Le},bumpScale:{value:1}},normalmap:{normalMap:{value:null},normalMapTransform:{value:new Le},normalScale:{value:new le(1,1)}},displacementmap:{displacementMap:{value:null},displacementMapTransform:{value:new Le},displacementScale:{value:1},displacementBias:{value:0}},emissivemap:{emissiveMap:{value:null},emissiveMapTransform:{value:new Le}},metalnessmap:{metalnessMap:{value:null},metalnessMapTransform:{value:new Le}},roughnessmap:{roughnessMap:{value:null},roughnessMapTransform:{value:new Le}},gradientmap:{gradientMap:{value:null}},fog:{fogDensity:{value:25e-5},fogNear:{value:1},fogFar:{value:2e3},fogColor:{value:new we(16777215)}},lights:{ambientLightColor:{value:[]},lightProbe:{value:[]},directionalLights:{value:[],properties:{direction:{},color:{}}},directionalLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},directionalShadowMap:{value:[]},directionalShadowMatrix:{value:[]},spotLights:{value:[],properties:{color:{},position:{},direction:{},distance:{},coneCos:{},penumbraCos:{},decay:{}}},spotLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},spotLightMap:{value:[]},spotShadowMap:{value:[]},spotLightMatrix:{value:[]},pointLights:{value:[],properties:{color:{},position:{},decay:{},distance:{}}},pointLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{},shadowCameraNear:{},shadowCameraFar:{}}},pointShadowMap:{value:[]},pointShadowMatrix:{value:[]},hemisphereLights:{value:[],properties:{direction:{},skyColor:{},groundColor:{}}},rectAreaLights:{value:[],properties:{color:{},position:{},width:{},height:{}}},ltc_1:{value:null},ltc_2:{value:null}},points:{diffuse:{value:new we(16777215)},opacity:{value:1},size:{value:1},scale:{value:1},map:{value:null},alphaMap:{value:null},alphaMapTransform:{value:new Le},alphaTest:{value:0},uvTransform:{value:new Le}},sprite:{diffuse:{value:new we(16777215)},opacity:{value:1},center:{value:new le(.5,.5)},rotation:{value:0},map:{value:null},mapTransform:{value:new Le},alphaMap:{value:null},alphaMapTransform:{value:new Le},alphaTest:{value:0}}},hi={basic:{uniforms:_t([ue.common,ue.specularmap,ue.envmap,ue.aomap,ue.lightmap,ue.fog]),vertexShader:Ie.meshbasic_vert,fragmentShader:Ie.meshbasic_frag},lambert:{uniforms:_t([ue.common,ue.specularmap,ue.envmap,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.fog,ue.lights,{emissive:{value:new we(0)}}]),vertexShader:Ie.meshlambert_vert,fragmentShader:Ie.meshlambert_frag},phong:{uniforms:_t([ue.common,ue.specularmap,ue.envmap,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.fog,ue.lights,{emissive:{value:new we(0)},specular:{value:new we(1118481)},shininess:{value:30}}]),vertexShader:Ie.meshphong_vert,fragmentShader:Ie.meshphong_frag},standard:{uniforms:_t([ue.common,ue.envmap,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.roughnessmap,ue.metalnessmap,ue.fog,ue.lights,{emissive:{value:new we(0)},roughness:{value:1},metalness:{value:0},envMapIntensity:{value:1}}]),vertexShader:Ie.meshphysical_vert,fragmentShader:Ie.meshphysical_frag},toon:{uniforms:_t([ue.common,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.gradientmap,ue.fog,ue.lights,{emissive:{value:new we(0)}}]),vertexShader:Ie.meshtoon_vert,fragmentShader:Ie.meshtoon_frag},matcap:{uniforms:_t([ue.common,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.fog,{matcap:{value:null}}]),vertexShader:Ie.meshmatcap_vert,fragmentShader:Ie.meshmatcap_frag},points:{uniforms:_t([ue.points,ue.fog]),vertexShader:Ie.points_vert,fragmentShader:Ie.points_frag},dashed:{uniforms:_t([ue.common,ue.fog,{scale:{value:1},dashSize:{value:1},totalSize:{value:2}}]),vertexShader:Ie.linedashed_vert,fragmentShader:Ie.linedashed_frag},depth:{uniforms:_t([ue.common,ue.displacementmap]),vertexShader:Ie.depth_vert,fragmentShader:Ie.depth_frag},normal:{uniforms:_t([ue.common,ue.bumpmap,ue.normalmap,ue.displacementmap,{opacity:{value:1}}]),vertexShader:Ie.meshnormal_vert,fragmentShader:Ie.meshnormal_frag},sprite:{uniforms:_t([ue.sprite,ue.fog]),vertexShader:Ie.sprite_vert,fragmentShader:Ie.sprite_frag},background:{uniforms:{uvTransform:{value:new Le},t2D:{value:null},backgroundIntensity:{value:1}},vertexShader:Ie.background_vert,fragmentShader:Ie.background_frag},backgroundCube:{uniforms:{envMap:{value:null},flipEnvMap:{value:-1},backgroundBlurriness:{value:0},backgroundIntensity:{value:1},backgroundRotation:{value:new Le}},vertexShader:Ie.backgroundCube_vert,fragmentShader:Ie.backgroundCube_frag},cube:{uniforms:{tCube:{value:null},tFlip:{value:-1},opacity:{value:1}},vertexShader:Ie.cube_vert,fragmentShader:Ie.cube_frag},equirect:{uniforms:{tEquirect:{value:null}},vertexShader:Ie.equirect_vert,fragmentShader:Ie.equirect_frag},distanceRGBA:{uniforms:_t([ue.common,ue.displacementmap,{referencePosition:{value:new L},nearDistance:{value:1},farDistance:{value:1e3}}]),vertexShader:Ie.distanceRGBA_vert,fragmentShader:Ie.distanceRGBA_frag},shadow:{uniforms:_t([ue.lights,ue.fog,{color:{value:new we(0)},opacity:{value:1}}]),vertexShader:Ie.shadow_vert,fragmentShader:Ie.shadow_frag}};hi.physical={uniforms:_t([hi.standard.uniforms,{clearcoat:{value:0},clearcoatMap:{value:null},clearcoatMapTransform:{value:new Le},clearcoatNormalMap:{value:null},clearcoatNormalMapTransform:{value:new Le},clearcoatNormalScale:{value:new le(1,1)},clearcoatRoughness:{value:0},clearcoatRoughnessMap:{value:null},clearcoatRoughnessMapTransform:{value:new Le},dispersion:{value:0},iridescence:{value:0},iridescenceMap:{value:null},iridescenceMapTransform:{value:new Le},iridescenceIOR:{value:1.3},iridescenceThicknessMinimum:{value:100},iridescenceThicknessMaximum:{value:400},iridescenceThicknessMap:{value:null},iridescenceThicknessMapTransform:{value:new Le},sheen:{value:0},sheenColor:{value:new we(0)},sheenColorMap:{value:null},sheenColorMapTransform:{value:new Le},sheenRoughness:{value:1},sheenRoughnessMap:{value:null},sheenRoughnessMapTransform:{value:new Le},transmission:{value:0},transmissionMap:{value:null},transmissionMapTransform:{value:new Le},transmissionSamplerSize:{value:new le},transmissionSamplerMap:{value:null},thickness:{value:0},thicknessMap:{value:null},thicknessMapTransform:{value:new Le},attenuationDistance:{value:0},attenuationColor:{value:new we(0)},specularColor:{value:new we(1,1,1)},specularColorMap:{value:null},specularColorMapTransform:{value:new Le},specularIntensity:{value:1},specularIntensityMap:{value:null},specularIntensityMapTransform:{value:new Le},anisotropyVector:{value:new le},anisotropyMap:{value:null},anisotropyMapTransform:{value:new Le}}]),vertexShader:Ie.meshphysical_vert,fragmentShader:Ie.meshphysical_frag};var xs={r:0,b:0,g:0},sn=new Ht,cp=new fe;function hp(i,e,t,n,r,s,a){let o=new we(0),l,c,h=s===!0?0:1,d=null,u=0,p=null;function m(g){let f=g.isScene===!0?g.background:null;return f&&f.isTexture&&(f=(g.backgroundBlurriness>0?t:e).get(f)),f}function v(g,f){g.getRGB(xs,Au(i)),n.buffers.color.setClear(xs.r,xs.g,xs.b,f,a)}return{getClearColor:function(){return o},setClearColor:function(g,f=1){o.set(g),h=f,v(o,h)},getClearAlpha:function(){return h},setClearAlpha:function(g){h=g,v(o,h)},render:function(g){let f=!1,y=m(g);y===null?v(o,h):y&&y.isColor&&(v(y,1),f=!0);let x=i.xr.getEnvironmentBlendMode();x==="additive"?n.buffers.color.setClear(0,0,0,1,a):x==="alpha-blend"&&n.buffers.color.setClear(0,0,0,0,a),(i.autoClear||f)&&(n.buffers.depth.setTest(!0),n.buffers.depth.setMask(!0),n.buffers.color.setMask(!0),i.clear(i.autoClearColor,i.autoClearDepth,i.autoClearStencil))},addToRenderList:function(g,f){let y=m(f);y&&(y.isCubeTexture||y.mapping===ha)?(c===void 0&&(c=new it(new Vi(1,1,1),new Mt({name:"BackgroundCubeMaterial",uniforms:Zn(hi.backgroundCube.uniforms),vertexShader:hi.backgroundCube.vertexShader,fragmentShader:hi.backgroundCube.fragmentShader,side:Tt,depthTest:!1,depthWrite:!1,fog:!1})),c.geometry.deleteAttribute("normal"),c.geometry.deleteAttribute("uv"),c.onBeforeRender=function(x,M,A){this.matrixWorld.copyPosition(A.matrixWorld)},Object.defineProperty(c.material,"envMap",{get:function(){return this.uniforms.envMap.value}}),r.update(c)),sn.copy(f.backgroundRotation),sn.x*=-1,sn.y*=-1,sn.z*=-1,y.isCubeTexture&&y.isRenderTargetTexture===!1&&(sn.y*=-1,sn.z*=-1),c.material.uniforms.envMap.value=y,c.material.uniforms.flipEnvMap.value=y.isCubeTexture&&y.isRenderTargetTexture===!1?-1:1,c.material.uniforms.backgroundBlurriness.value=f.backgroundBlurriness,c.material.uniforms.backgroundIntensity.value=f.backgroundIntensity,c.material.uniforms.backgroundRotation.value.setFromMatrix4(cp.makeRotationFromEuler(sn)),c.material.toneMapped=Ge.getTransfer(y.colorSpace)!==Ze,d===y&&u===y.version&&p===i.toneMapping||(c.material.needsUpdate=!0,d=y,u=y.version,p=i.toneMapping),c.layers.enableAll(),g.unshift(c,c.geometry,c.material,0,0,null)):y&&y.isTexture&&(l===void 0&&(l=new it(new ii(2,2),new Mt({name:"BackgroundMaterial",uniforms:Zn(hi.background.uniforms),vertexShader:hi.background.vertexShader,fragmentShader:hi.background.fragmentShader,side:Bi,depthTest:!1,depthWrite:!1,fog:!1})),l.geometry.deleteAttribute("normal"),Object.defineProperty(l.material,"map",{get:function(){return this.uniforms.t2D.value}}),r.update(l)),l.material.uniforms.t2D.value=y,l.material.uniforms.backgroundIntensity.value=f.backgroundIntensity,l.material.toneMapped=Ge.getTransfer(y.colorSpace)!==Ze,y.matrixAutoUpdate===!0&&y.updateMatrix(),l.material.uniforms.uvTransform.value.copy(y.matrix),d===y&&u===y.version&&p===i.toneMapping||(l.material.needsUpdate=!0,d=y,u=y.version,p=i.toneMapping),l.layers.enableAll(),g.unshift(l,l.geometry,l.material,0,0,null))}}}function up(i,e){let t=i.getParameter(i.MAX_VERTEX_ATTRIBS),n={},r=c(null),s=r,a=!1;function o(f){return i.bindVertexArray(f)}function l(f){return i.deleteVertexArray(f)}function c(f){let y=[],x=[],M=[];for(let A=0;A<t;A++)y[A]=0,x[A]=0,M[A]=0;return{geometry:null,program:null,wireframe:!1,newAttributes:y,enabledAttributes:x,attributeDivisors:M,object:f,attributes:{},index:null}}function h(){let f=s.newAttributes;for(let y=0,x=f.length;y<x;y++)f[y]=0}function d(f){u(f,0)}function u(f,y){let x=s.newAttributes,M=s.enabledAttributes,A=s.attributeDivisors;x[f]=1,M[f]===0&&(i.enableVertexAttribArray(f),M[f]=1),A[f]!==y&&(i.vertexAttribDivisor(f,y),A[f]=y)}function p(){let f=s.newAttributes,y=s.enabledAttributes;for(let x=0,M=y.length;x<M;x++)y[x]!==f[x]&&(i.disableVertexAttribArray(x),y[x]=0)}function m(f,y,x,M,A,b,S){S===!0?i.vertexAttribIPointer(f,y,x,A,b):i.vertexAttribPointer(f,y,x,M,A,b)}function v(){g(),a=!0,s!==r&&(s=r,o(s.object))}function g(){r.geometry=null,r.program=null,r.wireframe=!1}return{setup:function(f,y,x,M,A){let b=!1,S=function(E,_,T){let w=T.wireframe===!0,C=n[E.id];C===void 0&&(C={},n[E.id]=C);let I=C[_.id];I===void 0&&(I={},C[_.id]=I);let D=I[w];return D===void 0&&(D=c(i.createVertexArray()),I[w]=D),D}(M,x,y);s!==S&&(s=S,o(s.object)),b=function(E,_,T,w){let C=s.attributes,I=_.attributes,D=0,z=T.getAttributes();for(let j in z)if(z[j].location>=0){let ee=C[j],$=I[j];if($===void 0&&(j==="instanceMatrix"&&E.instanceMatrix&&($=E.instanceMatrix),j==="instanceColor"&&E.instanceColor&&($=E.instanceColor)),ee===void 0||ee.attribute!==$||$&&ee.data!==$.data)return!0;D++}return s.attributesNum!==D||s.index!==w}(f,M,x,A),b&&function(E,_,T,w){let C={},I=_.attributes,D=0,z=T.getAttributes();for(let j in z)if(z[j].location>=0){let ee=I[j];ee===void 0&&(j==="instanceMatrix"&&E.instanceMatrix&&(ee=E.instanceMatrix),j==="instanceColor"&&E.instanceColor&&(ee=E.instanceColor));let $={};$.attribute=ee,ee&&ee.data&&($.data=ee.data),C[j]=$,D++}s.attributes=C,s.attributesNum=D,s.index=w}(f,M,x,A),A!==null&&e.update(A,i.ELEMENT_ARRAY_BUFFER),(b||a)&&(a=!1,function(E,_,T,w){h();let C=w.attributes,I=T.getAttributes(),D=_.defaultAttributeValues;for(let z in I){let j=I[z];if(j.location>=0){let ee=C[z];if(ee===void 0&&(z==="instanceMatrix"&&E.instanceMatrix&&(ee=E.instanceMatrix),z==="instanceColor"&&E.instanceColor&&(ee=E.instanceColor)),ee!==void 0){let $=ee.normalized,W=ee.itemSize,ie=e.get(ee);if(ie===void 0)continue;let G=ie.buffer,Z=ie.type,te=ie.bytesPerElement,oe=Z===i.INT||Z===i.UNSIGNED_INT||ee.gpuType===oc;if(ee.isInterleavedBufferAttribute){let N=ee.data,R=N.stride,B=ee.offset;if(N.isInstancedInterleavedBuffer){for(let Y=0;Y<j.locationSize;Y++)u(j.location+Y,N.meshPerAttribute);E.isInstancedMesh!==!0&&w._maxInstanceCount===void 0&&(w._maxInstanceCount=N.meshPerAttribute*N.count)}else for(let Y=0;Y<j.locationSize;Y++)d(j.location+Y);i.bindBuffer(i.ARRAY_BUFFER,G);for(let Y=0;Y<j.locationSize;Y++)m(j.location+Y,W/j.locationSize,Z,$,R*te,(B+W/j.locationSize*Y)*te,oe)}else{if(ee.isInstancedBufferAttribute){for(let N=0;N<j.locationSize;N++)u(j.location+N,ee.meshPerAttribute);E.isInstancedMesh!==!0&&w._maxInstanceCount===void 0&&(w._maxInstanceCount=ee.meshPerAttribute*ee.count)}else for(let N=0;N<j.locationSize;N++)d(j.location+N);i.bindBuffer(i.ARRAY_BUFFER,G);for(let N=0;N<j.locationSize;N++)m(j.location+N,W/j.locationSize,Z,$,W*te,W/j.locationSize*N*te,oe)}}else if(D!==void 0){let $=D[z];if($!==void 0)switch($.length){case 2:i.vertexAttrib2fv(j.location,$);break;case 3:i.vertexAttrib3fv(j.location,$);break;case 4:i.vertexAttrib4fv(j.location,$);break;default:i.vertexAttrib1fv(j.location,$)}}}}p()}(f,y,x,M),A!==null&&i.bindBuffer(i.ELEMENT_ARRAY_BUFFER,e.get(A).buffer))},reset:v,resetDefaultState:g,dispose:function(){v();for(let f in n){let y=n[f];for(let x in y){let M=y[x];for(let A in M)l(M[A].object),delete M[A];delete y[x]}delete n[f]}},releaseStatesOfGeometry:function(f){if(n[f.id]===void 0)return;let y=n[f.id];for(let x in y){let M=y[x];for(let A in M)l(M[A].object),delete M[A];delete y[x]}delete n[f.id]},releaseStatesOfProgram:function(f){for(let y in n){let x=n[y];if(x[f.id]===void 0)continue;let M=x[f.id];for(let A in M)l(M[A].object),delete M[A];delete x[f.id]}},initAttributes:h,enableAttribute:d,disableUnusedAttributes:p}}function dp(i,e,t){let n;function r(s,a,o){o!==0&&(i.drawArraysInstanced(n,s,a,o),t.update(a,n,o))}this.setMode=function(s){n=s},this.render=function(s,a){i.drawArrays(n,s,a),t.update(a,n,1)},this.renderInstances=r,this.renderMultiDraw=function(s,a,o){if(o===0)return;e.get("WEBGL_multi_draw").multiDrawArraysWEBGL(n,s,0,a,0,o);let l=0;for(let c=0;c<o;c++)l+=a[c];t.update(l,n,1)},this.renderMultiDrawInstances=function(s,a,o,l){if(o===0)return;let c=e.get("WEBGL_multi_draw");if(c===null)for(let h=0;h<s.length;h++)r(s[h],a[h],l[h]);else{c.multiDrawArraysInstancedWEBGL(n,s,0,a,0,l,0,o);let h=0;for(let d=0;d<o;d++)h+=a[d];for(let d=0;d<l.length;d++)t.update(h,n,l[d])}}}function pp(i,e,t,n){let r;function s(u){if(u==="highp"){if(i.getShaderPrecisionFormat(i.VERTEX_SHADER,i.HIGH_FLOAT).precision>0&&i.getShaderPrecisionFormat(i.FRAGMENT_SHADER,i.HIGH_FLOAT).precision>0)return"highp";u="mediump"}return u==="mediump"&&i.getShaderPrecisionFormat(i.VERTEX_SHADER,i.MEDIUM_FLOAT).precision>0&&i.getShaderPrecisionFormat(i.FRAGMENT_SHADER,i.MEDIUM_FLOAT).precision>0?"mediump":"lowp"}let a=t.precision!==void 0?t.precision:"highp",o=s(a);o!==a&&(console.warn("THREE.WebGLRenderer:",a,"not supported, using",o,"instead."),a=o);let l=t.logarithmicDepthBuffer===!0,c=t.reverseDepthBuffer===!0&&e.has("EXT_clip_control");if(c===!0){let u=e.get("EXT_clip_control");u.clipControlEXT(u.LOWER_LEFT_EXT,u.ZERO_TO_ONE_EXT)}let h=i.getParameter(i.MAX_TEXTURE_IMAGE_UNITS),d=i.getParameter(i.MAX_VERTEX_TEXTURE_IMAGE_UNITS);return{isWebGL2:!0,getMaxAnisotropy:function(){if(r!==void 0)return r;if(e.has("EXT_texture_filter_anisotropic")===!0){let u=e.get("EXT_texture_filter_anisotropic");r=i.getParameter(u.MAX_TEXTURE_MAX_ANISOTROPY_EXT)}else r=0;return r},getMaxPrecision:s,textureFormatReadable:function(u){return u===It||n.convert(u)===i.getParameter(i.IMPLEMENTATION_COLOR_READ_FORMAT)},textureTypeReadable:function(u){let p=u===vn&&(e.has("EXT_color_buffer_half_float")||e.has("EXT_color_buffer_float"));return!(u!==Si&&n.convert(u)!==i.getParameter(i.IMPLEMENTATION_COLOR_READ_TYPE)&&u!==Qt&&!p)},precision:a,logarithmicDepthBuffer:l,reverseDepthBuffer:c,maxTextures:h,maxVertexTextures:d,maxTextureSize:i.getParameter(i.MAX_TEXTURE_SIZE),maxCubemapSize:i.getParameter(i.MAX_CUBE_MAP_TEXTURE_SIZE),maxAttributes:i.getParameter(i.MAX_VERTEX_ATTRIBS),maxVertexUniforms:i.getParameter(i.MAX_VERTEX_UNIFORM_VECTORS),maxVaryings:i.getParameter(i.MAX_VARYING_VECTORS),maxFragmentUniforms:i.getParameter(i.MAX_FRAGMENT_UNIFORM_VECTORS),vertexTextures:d>0,maxSamples:i.getParameter(i.MAX_SAMPLES)}}function fp(i){let e=this,t=null,n=0,r=!1,s=!1,a=new bi,o=new Le,l={value:null,needsUpdate:!1};function c(h,d,u,p){let m=h!==null?h.length:0,v=null;if(m!==0){if(v=l.value,p!==!0||v===null){let g=u+4*m,f=d.matrixWorldInverse;o.getNormalMatrix(f),(v===null||v.length<g)&&(v=new Float32Array(g));for(let y=0,x=u;y!==m;++y,x+=4)a.copy(h[y]).applyMatrix4(f,o),a.normal.toArray(v,x),v[x+3]=a.constant}l.value=v,l.needsUpdate=!0}return e.numPlanes=m,e.numIntersection=0,v}this.uniform=l,this.numPlanes=0,this.numIntersection=0,this.init=function(h,d){let u=h.length!==0||d||n!==0||r;return r=d,n=h.length,u},this.beginShadows=function(){s=!0,c(null)},this.endShadows=function(){s=!1},this.setGlobalState=function(h,d){t=c(h,d,0)},this.setState=function(h,d,u){let p=h.clippingPlanes,m=h.clipIntersection,v=h.clipShadows,g=i.get(h);if(!r||p===null||p.length===0||s&&!v)s?c(null):function(){l.value!==t&&(l.value=t,l.needsUpdate=n>0),e.numPlanes=n,e.numIntersection=0}();else{let f=s?0:n,y=4*f,x=g.clippingState||null;l.value=x,x=c(p,d,y,u);for(let M=0;M!==y;++M)x[M]=t[M];g.clippingState=x,this.numIntersection=m?this.numPlanes:0,this.numPlanes+=f}}}function mp(i){let e=new WeakMap;function t(r,s){return s===Ar?r.mapping=Wn:s===Io&&(r.mapping=jn),r}function n(r){let s=r.target;s.removeEventListener("dispose",n);let a=e.get(s);a!==void 0&&(e.delete(s),a.dispose())}return{get:function(r){if(r&&r.isTexture){let s=r.mapping;if(s===Ar||s===Io){if(e.has(r))return t(e.get(r).texture,r.mapping);{let a=r.image;if(a&&a.height>0){let o=new pl(a.height);return o.fromEquirectangularTexture(i,r),e.set(r,o),r.addEventListener("dispose",n),t(o.texture,r.mapping)}return null}}}return r},dispose:function(){e=new WeakMap}}}var Jn=class extends dn{constructor(e=-1,t=1,n=1,r=-1,s=.1,a=2e3){super(),this.isOrthographicCamera=!0,this.type="OrthographicCamera",this.zoom=1,this.view=null,this.left=e,this.right=t,this.top=n,this.bottom=r,this.near=s,this.far=a,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.left=e.left,this.right=e.right,this.top=e.top,this.bottom=e.bottom,this.near=e.near,this.far=e.far,this.zoom=e.zoom,this.view=e.view===null?null:Object.assign({},e.view),this}setViewOffset(e,t,n,r,s,a){this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=n,this.view.offsetY=r,this.view.width=s,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=(this.right-this.left)/(2*this.zoom),t=(this.top-this.bottom)/(2*this.zoom),n=(this.right+this.left)/2,r=(this.top+this.bottom)/2,s=n-e,a=n+e,o=r+t,l=r-t;if(this.view!==null&&this.view.enabled){let c=(this.right-this.left)/this.view.fullWidth/this.zoom,h=(this.top-this.bottom)/this.view.fullHeight/this.zoom;s+=c*this.view.offsetX,a=s+c*this.view.width,o-=h*this.view.offsetY,l=o-h*this.view.height}this.projectionMatrix.makeOrthographic(s,a,o,l,this.near,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.zoom=this.zoom,t.object.left=this.left,t.object.right=this.right,t.object.top=this.top,t.object.bottom=this.bottom,t.object.near=this.near,t.object.far=this.far,this.view!==null&&(t.object.view=Object.assign({},this.view)),t}},Rh=[.125,.215,.35,.446,.526,.582],Mr=20,go=new Jn,Ph=new we,vo=null,yo=0,xo=0,_o=!1,on=(1+Math.sqrt(5))/2,Bn=1/on,Lh=[new L(-on,Bn,0),new L(on,Bn,0),new L(-Bn,0,on),new L(Bn,0,on),new L(0,on,-Bn),new L(0,on,Bn),new L(-1,1,-1),new L(1,1,-1),new L(-1,1,1),new L(1,1,1)],$n=class{constructor(e){this._renderer=e,this._pingPongRenderTarget=null,this._lodMax=0,this._cubeSize=0,this._lodPlanes=[],this._sizeLods=[],this._sigmas=[],this._blurMaterial=null,this._cubemapMaterial=null,this._equirectMaterial=null,this._compileMaterial(this._blurMaterial)}fromScene(e,t=0,n=.1,r=100){vo=this._renderer.getRenderTarget(),yo=this._renderer.getActiveCubeFace(),xo=this._renderer.getActiveMipmapLevel(),_o=this._renderer.xr.enabled,this._renderer.xr.enabled=!1,this._setSize(256);let s=this._allocateTargets();return s.depthBuffer=!0,this._sceneToCubeUV(e,n,r,s),t>0&&this._blur(s,0,0,t),this._applyPMREM(s),this._cleanup(s),s}fromEquirectangular(e,t=null){return this._fromTexture(e,t)}fromCubemap(e,t=null){return this._fromTexture(e,t)}compileCubemapShader(){this._cubemapMaterial===null&&(this._cubemapMaterial=Dh(),this._compileMaterial(this._cubemapMaterial))}compileEquirectangularShader(){this._equirectMaterial===null&&(this._equirectMaterial=Uh(),this._compileMaterial(this._equirectMaterial))}dispose(){this._dispose(),this._cubemapMaterial!==null&&this._cubemapMaterial.dispose(),this._equirectMaterial!==null&&this._equirectMaterial.dispose()}_setSize(e){this._lodMax=Math.floor(Math.log2(e)),this._cubeSize=Math.pow(2,this._lodMax)}_dispose(){this._blurMaterial!==null&&this._blurMaterial.dispose(),this._pingPongRenderTarget!==null&&this._pingPongRenderTarget.dispose();for(let e=0;e<this._lodPlanes.length;e++)this._lodPlanes[e].dispose()}_cleanup(e){this._renderer.setRenderTarget(vo,yo,xo),this._renderer.xr.enabled=_o,e.scissorTest=!1,_s(e,0,0,e.width,e.height)}_fromTexture(e,t){e.mapping===Wn||e.mapping===jn?this._setSize(e.image.length===0?16:e.image[0].width||e.image[0].image.width):this._setSize(e.image.width/4),vo=this._renderer.getRenderTarget(),yo=this._renderer.getActiveCubeFace(),xo=this._renderer.getActiveMipmapLevel(),_o=this._renderer.xr.enabled,this._renderer.xr.enabled=!1;let n=t||this._allocateTargets();return this._textureToCubeUV(e,n),this._applyPMREM(n),this._cleanup(n),n}_allocateTargets(){let e=3*Math.max(this._cubeSize,112),t=4*this._cubeSize,n={magFilter:Lt,minFilter:Lt,generateMipmaps:!1,type:vn,format:It,colorSpace:Wi,depthBuffer:!1},r=Ih(e,t,n);if(this._pingPongRenderTarget===null||this._pingPongRenderTarget.width!==e||this._pingPongRenderTarget.height!==t){this._pingPongRenderTarget!==null&&this._dispose(),this._pingPongRenderTarget=Ih(e,t,n);let{_lodMax:s}=this;({sizeLods:this._sizeLods,lodPlanes:this._lodPlanes,sigmas:this._sigmas}=function(a){let o=[],l=[],c=[],h=a,d=a-4+1+Rh.length;for(let u=0;u<d;u++){let p=Math.pow(2,h);l.push(p);let m=1/p;u>a-4?m=Rh[u-a+4-1]:u===0&&(m=0),c.push(m);let v=1/(p-2),g=-v,f=1+v,y=[g,g,f,g,f,f,g,g,f,f,g,f],x=6,M=6,A=3,b=2,S=1,E=new Float32Array(A*M*x),_=new Float32Array(b*M*x),T=new Float32Array(S*M*x);for(let C=0;C<x;C++){let I=C%3*2/3-1,D=C>2?0:-1,z=[I,D,0,I+2/3,D,0,I+2/3,D+1,0,I,D,0,I+2/3,D+1,0,I,D+1,0];E.set(z,A*M*C),_.set(y,b*M*C);let j=[C,C,C,C,C,C];T.set(j,S*M*C)}let w=new Xe;w.setAttribute("position",new zt(E,A)),w.setAttribute("uv",new zt(_,b)),w.setAttribute("faceIndex",new zt(T,S)),o.push(w),h>4&&h--}return{lodPlanes:o,sizeLods:l,sigmas:c}}(s)),this._blurMaterial=function(a,o,l){let c=new Float32Array(Mr),h=new L(0,1,0);return new Mt({name:"SphericalGaussianBlur",defines:{n:Mr,CUBEUV_TEXEL_WIDTH:1/o,CUBEUV_TEXEL_HEIGHT:1/l,CUBEUV_MAX_MIP:`${a}.0`},uniforms:{envMap:{value:null},samples:{value:1},weights:{value:c},latitudinal:{value:!1},dTheta:{value:0},mipInt:{value:0},poleAxis:{value:h}},vertexShader:fc(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;
			uniform int samples;
			uniform float weights[ n ];
			uniform bool latitudinal;
			uniform float dTheta;
			uniform float mipInt;
			uniform vec3 poleAxis;

			#define ENVMAP_TYPE_CUBE_UV
			#include <cube_uv_reflection_fragment>

			vec3 getSample( float theta, vec3 axis ) {

				float cosTheta = cos( theta );
				// Rodrigues' axis-angle rotation
				vec3 sampleDirection = vOutputDirection * cosTheta
					+ cross( axis, vOutputDirection ) * sin( theta )
					+ axis * dot( axis, vOutputDirection ) * ( 1.0 - cosTheta );

				return bilinearCubeUV( envMap, sampleDirection, mipInt );

			}

			void main() {

				vec3 axis = latitudinal ? poleAxis : cross( poleAxis, vOutputDirection );

				if ( all( equal( axis, vec3( 0.0 ) ) ) ) {

					axis = vec3( vOutputDirection.z, 0.0, - vOutputDirection.x );

				}

				axis = normalize( axis );

				gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
				gl_FragColor.rgb += weights[ 0 ] * getSample( 0.0, axis );

				for ( int i = 1; i < n; i++ ) {

					if ( i >= samples ) {

						break;

					}

					float theta = dTheta * float( i );
					gl_FragColor.rgb += weights[ i ] * getSample( -1.0 * theta, axis );
					gl_FragColor.rgb += weights[ i ] * getSample( theta, axis );

				}

			}
		`,blending:0,depthTest:!1,depthWrite:!1})}(s,e,t)}return r}_compileMaterial(e){let t=new it(this._lodPlanes[0],e);this._renderer.compile(t,go)}_sceneToCubeUV(e,t,n,r){let s=new yt(90,1,t,n),a=[1,-1,1,1,1,1],o=[1,1,1,-1,-1,-1],l=this._renderer,c=l.autoClear,h=l.toneMapping;l.getClearColor(Ph),l.toneMapping=Oi,l.autoClear=!1;let d=new fi({name:"PMREM.Background",side:Tt,depthWrite:!1,depthTest:!1}),u=new it(new Vi,d),p=!1,m=e.background;m?m.isColor&&(d.color.copy(m),e.background=null,p=!0):(d.color.copy(Ph),p=!0);for(let v=0;v<6;v++){let g=v%3;g===0?(s.up.set(0,a[v],0),s.lookAt(o[v],0,0)):g===1?(s.up.set(0,0,a[v]),s.lookAt(0,o[v],0)):(s.up.set(0,a[v],0),s.lookAt(0,0,o[v]));let f=this._cubeSize;_s(r,g*f,v>2?f:0,f,f),l.setRenderTarget(r),p&&l.render(u,s),l.render(e,s)}u.geometry.dispose(),u.material.dispose(),l.toneMapping=h,l.autoClear=c,e.background=m}_textureToCubeUV(e,t){let n=this._renderer,r=e.mapping===Wn||e.mapping===jn;r?(this._cubemapMaterial===null&&(this._cubemapMaterial=Dh()),this._cubemapMaterial.uniforms.flipEnvMap.value=e.isRenderTargetTexture===!1?-1:1):this._equirectMaterial===null&&(this._equirectMaterial=Uh());let s=r?this._cubemapMaterial:this._equirectMaterial,a=new it(this._lodPlanes[0],s);s.uniforms.envMap.value=e;let o=this._cubeSize;_s(t,0,0,3*o,2*o),n.setRenderTarget(t),n.render(a,go)}_applyPMREM(e){let t=this._renderer,n=t.autoClear;t.autoClear=!1;let r=this._lodPlanes.length;for(let s=1;s<r;s++){let a=Math.sqrt(this._sigmas[s]*this._sigmas[s]-this._sigmas[s-1]*this._sigmas[s-1]),o=Lh[(r-s-1)%Lh.length];this._blur(e,s-1,s,a,o)}t.autoClear=n}_blur(e,t,n,r,s){let a=this._pingPongRenderTarget;this._halfBlur(e,a,t,n,r,"latitudinal",s),this._halfBlur(a,e,n,n,r,"longitudinal",s)}_halfBlur(e,t,n,r,s,a,o){let l=this._renderer,c=this._blurMaterial;a!=="latitudinal"&&a!=="longitudinal"&&console.error("blur direction must be either latitudinal or longitudinal!");let h=new it(this._lodPlanes[r],c),d=c.uniforms,u=this._sizeLods[n]-1,p=isFinite(s)?Math.PI/(2*u):2*Math.PI/39,m=s/p,v=isFinite(s)?1+Math.floor(3*m):Mr;v>Mr&&console.warn(`sigmaRadians, ${s}, is too large and will clip, as it requested ${v} samples when the maximum is set to 20`);let g=[],f=0;for(let M=0;M<Mr;++M){let A=M/m,b=Math.exp(-A*A/2);g.push(b),M===0?f+=b:M<v&&(f+=2*b)}for(let M=0;M<g.length;M++)g[M]=g[M]/f;d.envMap.value=e.texture,d.samples.value=v,d.weights.value=g,d.latitudinal.value=a==="latitudinal",o&&(d.poleAxis.value=o);let{_lodMax:y}=this;d.dTheta.value=p,d.mipInt.value=y-n;let x=this._sizeLods[r];_s(t,3*x*(r>y-4?r-y+4:0),4*(this._cubeSize-x),3*x,2*x),l.setRenderTarget(t),l.render(h,go)}};function Ih(i,e,t){let n=new ti(i,e,t);return n.texture.mapping=ha,n.texture.name="PMREM.cubeUv",n.scissorTest=!0,n}function _s(i,e,t,n,r){i.viewport.set(e,t,n,r),i.scissor.set(e,t,n,r)}function Uh(){return new Mt({name:"EquirectangularToCubeUV",uniforms:{envMap:{value:null}},vertexShader:fc(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;

			#include <common>

			void main() {

				vec3 outputDirection = normalize( vOutputDirection );
				vec2 uv = equirectUv( outputDirection );

				gl_FragColor = vec4( texture2D ( envMap, uv ).rgb, 1.0 );

			}
		`,blending:0,depthTest:!1,depthWrite:!1})}function Dh(){return new Mt({name:"CubemapToCubeUV",uniforms:{envMap:{value:null},flipEnvMap:{value:-1}},vertexShader:fc(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			uniform float flipEnvMap;

			varying vec3 vOutputDirection;

			uniform samplerCube envMap;

			void main() {

				gl_FragColor = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) );

			}
		`,blending:0,depthTest:!1,depthWrite:!1})}function fc(){return`

		precision mediump float;
		precision mediump int;

		attribute float faceIndex;

		varying vec3 vOutputDirection;

		// RH coordinate system; PMREM face-indexing convention
		vec3 getDirection( vec2 uv, float face ) {

			uv = 2.0 * uv - 1.0;

			vec3 direction = vec3( uv, 1.0 );

			if ( face == 0.0 ) {

				direction = direction.zyx; // ( 1, v, u ) pos x

			} else if ( face == 1.0 ) {

				direction = direction.xzy;
				direction.xz *= -1.0; // ( -u, 1, -v ) pos y

			} else if ( face == 2.0 ) {

				direction.x *= -1.0; // ( -u, v, 1 ) pos z

			} else if ( face == 3.0 ) {

				direction = direction.zyx;
				direction.xz *= -1.0; // ( -1, v, -u ) neg x

			} else if ( face == 4.0 ) {

				direction = direction.xzy;
				direction.xy *= -1.0; // ( -u, -1, v ) neg y

			} else if ( face == 5.0 ) {

				direction.z *= -1.0; // ( u, v, -1 ) neg z

			}

			return direction;

		}

		void main() {

			vOutputDirection = getDirection( uv, faceIndex );
			gl_Position = vec4( position, 1.0 );

		}
	`}function gp(i){let e=new WeakMap,t=null;function n(r){let s=r.target;s.removeEventListener("dispose",n);let a=e.get(s);a!==void 0&&(e.delete(s),a.dispose())}return{get:function(r){if(r&&r.isTexture){let s=r.mapping,a=s===Ar||s===Io,o=s===Wn||s===jn;if(a||o){let l=e.get(r),c=l!==void 0?l.texture.pmremVersion:0;if(r.isRenderTargetTexture&&r.pmremVersion!==c)return t===null&&(t=new $n(i)),l=a?t.fromEquirectangular(r,l):t.fromCubemap(r,l),l.texture.pmremVersion=r.pmremVersion,e.set(r,l),l.texture;if(l!==void 0)return l.texture;{let h=r.image;return a&&h&&h.height>0||o&&h&&function(d){let u=0,p=6;for(let m=0;m<p;m++)d[m]!==void 0&&u++;return u===p}(h)?(t===null&&(t=new $n(i)),l=a?t.fromEquirectangular(r):t.fromCubemap(r),l.texture.pmremVersion=r.pmremVersion,e.set(r,l),r.addEventListener("dispose",n),l.texture):null}}}return r},dispose:function(){e=new WeakMap,t!==null&&(t.dispose(),t=null)}}}function vp(i){let e={};function t(n){if(e[n]!==void 0)return e[n];let r;switch(n){case"WEBGL_depth_texture":r=i.getExtension("WEBGL_depth_texture")||i.getExtension("MOZ_WEBGL_depth_texture")||i.getExtension("WEBKIT_WEBGL_depth_texture");break;case"EXT_texture_filter_anisotropic":r=i.getExtension("EXT_texture_filter_anisotropic")||i.getExtension("MOZ_EXT_texture_filter_anisotropic")||i.getExtension("WEBKIT_EXT_texture_filter_anisotropic");break;case"WEBGL_compressed_texture_s3tc":r=i.getExtension("WEBGL_compressed_texture_s3tc")||i.getExtension("MOZ_WEBGL_compressed_texture_s3tc")||i.getExtension("WEBKIT_WEBGL_compressed_texture_s3tc");break;case"WEBGL_compressed_texture_pvrtc":r=i.getExtension("WEBGL_compressed_texture_pvrtc")||i.getExtension("WEBKIT_WEBGL_compressed_texture_pvrtc");break;default:r=i.getExtension(n)}return e[n]=r,r}return{has:function(n){return t(n)!==null},init:function(){t("EXT_color_buffer_float"),t("WEBGL_clip_cull_distance"),t("OES_texture_float_linear"),t("EXT_color_buffer_half_float"),t("WEBGL_multisampled_render_to_texture"),t("WEBGL_render_shared_exponent")},get:function(n){let r=t(n);return r===null&&Fs("THREE.WebGLRenderer: "+n+" extension not supported."),r}}}function yp(i,e,t,n){let r={},s=new WeakMap;function a(l){let c=l.target;c.index!==null&&e.remove(c.index);for(let d in c.attributes)e.remove(c.attributes[d]);for(let d in c.morphAttributes){let u=c.morphAttributes[d];for(let p=0,m=u.length;p<m;p++)e.remove(u[p])}c.removeEventListener("dispose",a),delete r[c.id];let h=s.get(c);h&&(e.remove(h),s.delete(c)),n.releaseStatesOfGeometry(c),c.isInstancedBufferGeometry===!0&&delete c._maxInstanceCount,t.memory.geometries--}function o(l){let c=[],h=l.index,d=l.attributes.position,u=0;if(h!==null){let v=h.array;u=h.version;for(let g=0,f=v.length;g<f;g+=3){let y=v[g+0],x=v[g+1],M=v[g+2];c.push(y,x,x,M,M,y)}}else{if(d===void 0)return;{let v=d.array;u=d.version;for(let g=0,f=v.length/3-1;g<f;g+=3){let y=g+0,x=g+1,M=g+2;c.push(y,x,x,M,M,y)}}}let p=new(Tu(c)?qs:Xs)(c,1);p.version=u;let m=s.get(l);m&&e.remove(m),s.set(l,p)}return{get:function(l,c){return r[c.id]===!0||(c.addEventListener("dispose",a),r[c.id]=!0,t.memory.geometries++),c},update:function(l){let c=l.attributes;for(let d in c)e.update(c[d],i.ARRAY_BUFFER);let h=l.morphAttributes;for(let d in h){let u=h[d];for(let p=0,m=u.length;p<m;p++)e.update(u[p],i.ARRAY_BUFFER)}},getWireframeAttribute:function(l){let c=s.get(l);if(c){let h=l.index;h!==null&&c.version<h.version&&o(l)}else o(l);return s.get(l)}}}function xp(i,e,t){let n,r,s;function a(o,l,c){c!==0&&(i.drawElementsInstanced(n,l,r,o*s,c),t.update(l,n,c))}this.setMode=function(o){n=o},this.setIndex=function(o){r=o.type,s=o.bytesPerElement},this.render=function(o,l){i.drawElements(n,l,r,o*s),t.update(l,n,1)},this.renderInstances=a,this.renderMultiDraw=function(o,l,c){if(c===0)return;e.get("WEBGL_multi_draw").multiDrawElementsWEBGL(n,l,0,r,o,0,c);let h=0;for(let d=0;d<c;d++)h+=l[d];t.update(h,n,1)},this.renderMultiDrawInstances=function(o,l,c,h){if(c===0)return;let d=e.get("WEBGL_multi_draw");if(d===null)for(let u=0;u<o.length;u++)a(o[u]/s,l[u],h[u]);else{d.multiDrawElementsInstancedWEBGL(n,l,0,r,o,0,h,0,c);let u=0;for(let p=0;p<c;p++)u+=l[p];for(let p=0;p<h.length;p++)t.update(u,n,h[p])}}}function _p(i){let e={frame:0,calls:0,triangles:0,points:0,lines:0};return{memory:{geometries:0,textures:0},render:e,programs:null,autoReset:!0,reset:function(){e.calls=0,e.triangles=0,e.points=0,e.lines=0},update:function(t,n,r){switch(e.calls++,n){case i.TRIANGLES:e.triangles+=r*(t/3);break;case i.LINES:e.lines+=r*(t/2);break;case i.LINE_STRIP:e.lines+=r*(t-1);break;case i.LINE_LOOP:e.lines+=r*t;break;case i.POINTS:e.points+=r*t;break;default:console.error("THREE.WebGLInfo: Unknown draw mode:",n)}}}}function Mp(i,e,t){let n=new WeakMap,r=new He;return{update:function(s,a,o){let l=s.morphTargetInfluences,c=a.morphAttributes.position||a.morphAttributes.normal||a.morphAttributes.color,h=c!==void 0?c.length:0,d=n.get(a);if(d===void 0||d.count!==h){let E=function(){b.dispose(),n.delete(a),a.removeEventListener("dispose",E)};d!==void 0&&d.texture.dispose();let u=a.morphAttributes.position!==void 0,p=a.morphAttributes.normal!==void 0,m=a.morphAttributes.color!==void 0,v=a.morphAttributes.position||[],g=a.morphAttributes.normal||[],f=a.morphAttributes.color||[],y=0;u===!0&&(y=1),p===!0&&(y=2),m===!0&&(y=3);let x=a.attributes.position.count*y,M=1;x>e.maxTextureSize&&(M=Math.ceil(x/e.maxTextureSize),x=e.maxTextureSize);let A=new Float32Array(x*M*4*h),b=new js(A,x,M,h);b.type=Qt,b.needsUpdate=!0;let S=4*y;for(let _=0;_<h;_++){let T=v[_],w=g[_],C=f[_],I=x*M*4*_;for(let D=0;D<T.count;D++){let z=D*S;u===!0&&(r.fromBufferAttribute(T,D),A[I+z+0]=r.x,A[I+z+1]=r.y,A[I+z+2]=r.z,A[I+z+3]=0),p===!0&&(r.fromBufferAttribute(w,D),A[I+z+4]=r.x,A[I+z+5]=r.y,A[I+z+6]=r.z,A[I+z+7]=0),m===!0&&(r.fromBufferAttribute(C,D),A[I+z+8]=r.x,A[I+z+9]=r.y,A[I+z+10]=r.z,A[I+z+11]=C.itemSize===4?r.w:1)}}d={count:h,texture:b,size:new le(x,M)},n.set(a,d),a.addEventListener("dispose",E)}if(s.isInstancedMesh===!0&&s.morphTexture!==null)o.getUniforms().setValue(i,"morphTexture",s.morphTexture,t);else{let u=0;for(let m=0;m<l.length;m++)u+=l[m];let p=a.morphTargetsRelative?1:1-u;o.getUniforms().setValue(i,"morphTargetBaseInfluence",p),o.getUniforms().setValue(i,"morphTargetInfluences",l)}o.getUniforms().setValue(i,"morphTargetsTexture",d.texture,t),o.getUniforms().setValue(i,"morphTargetsTextureSize",d.size)}}}function bp(i,e,t,n){let r=new WeakMap;function s(a){let o=a.target;o.removeEventListener("dispose",s),t.remove(o.instanceMatrix),o.instanceColor!==null&&t.remove(o.instanceColor)}return{update:function(a){let o=n.render.frame,l=a.geometry,c=e.get(a,l);if(r.get(c)!==o&&(e.update(c),r.set(c,o)),a.isInstancedMesh&&(a.hasEventListener("dispose",s)===!1&&a.addEventListener("dispose",s),r.get(a)!==o&&(t.update(a.instanceMatrix,i.ARRAY_BUFFER),a.instanceColor!==null&&t.update(a.instanceColor,i.ARRAY_BUFFER),r.set(a,o))),a.isSkinnedMesh){let h=a.skeleton;r.get(h)!==o&&(h.update(),r.set(h,o))}return c},dispose:function(){r=new WeakMap}}}var Qn=class extends Et{constructor(e,t,n,r,s,a,o,l,c,h=1026){if(h!==Pr&&h!==qn)throw new Error("DepthTexture format must be either THREE.DepthFormat or THREE.DepthStencilFormat");n===void 0&&h===Pr&&(n=wi),n===void 0&&h===qn&&(n=Xn),super(null,r,s,a,o,l,h,n,c),this.isDepthTexture=!0,this.image={width:e,height:t},this.magFilter=o!==void 0?o:Bt,this.minFilter=l!==void 0?l:Bt,this.flipY=!1,this.generateMipmaps=!1,this.compareFunction=null}copy(e){return super.copy(e),this.compareFunction=e.compareFunction,this}toJSON(e){let t=super.toJSON(e);return this.compareFunction!==null&&(t.compareFunction=this.compareFunction),t}},Ru=new Et,Nh=new Qn(1,1),Pu=new js,Lu=new ul,Iu=new Ys,Oh=[],Fh=[],Bh=new Float32Array(16),zh=new Float32Array(9),kh=new Float32Array(4);function rr(i,e,t){let n=i[0];if(n<=0||n>0)return i;let r=e*t,s=Oh[r];if(s===void 0&&(s=new Float32Array(r),Oh[r]=s),e!==0){n.toArray(s,0);for(let a=1,o=0;a!==e;++a)o+=t,i[a].toArray(s,o)}return s}function at(i,e){if(i.length!==e.length)return!1;for(let t=0,n=i.length;t<n;t++)if(i[t]!==e[t])return!1;return!0}function ot(i,e){for(let t=0,n=e.length;t<n;t++)i[t]=e[t]}function da(i,e){let t=Fh[e];t===void 0&&(t=new Int32Array(e),Fh[e]=t);for(let n=0;n!==e;++n)t[n]=i.allocateTextureUnit();return t}function Sp(i,e){let t=this.cache;t[0]!==e&&(i.uniform1f(this.addr,e),t[0]=e)}function wp(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y||(i.uniform2f(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(at(t,e))return;i.uniform2fv(this.addr,e),ot(t,e)}}function Tp(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z||(i.uniform3f(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else if(e.r!==void 0)t[0]===e.r&&t[1]===e.g&&t[2]===e.b||(i.uniform3f(this.addr,e.r,e.g,e.b),t[0]=e.r,t[1]=e.g,t[2]=e.b);else{if(at(t,e))return;i.uniform3fv(this.addr,e),ot(t,e)}}function Ep(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z&&t[3]===e.w||(i.uniform4f(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(at(t,e))return;i.uniform4fv(this.addr,e),ot(t,e)}}function Ap(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(at(t,e))return;i.uniformMatrix2fv(this.addr,!1,e),ot(t,e)}else{if(at(t,n))return;kh.set(n),i.uniformMatrix2fv(this.addr,!1,kh),ot(t,n)}}function Cp(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(at(t,e))return;i.uniformMatrix3fv(this.addr,!1,e),ot(t,e)}else{if(at(t,n))return;zh.set(n),i.uniformMatrix3fv(this.addr,!1,zh),ot(t,n)}}function Rp(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(at(t,e))return;i.uniformMatrix4fv(this.addr,!1,e),ot(t,e)}else{if(at(t,n))return;Bh.set(n),i.uniformMatrix4fv(this.addr,!1,Bh),ot(t,n)}}function Pp(i,e){let t=this.cache;t[0]!==e&&(i.uniform1i(this.addr,e),t[0]=e)}function Lp(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y||(i.uniform2i(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(at(t,e))return;i.uniform2iv(this.addr,e),ot(t,e)}}function Ip(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z||(i.uniform3i(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(at(t,e))return;i.uniform3iv(this.addr,e),ot(t,e)}}function Up(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z&&t[3]===e.w||(i.uniform4i(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(at(t,e))return;i.uniform4iv(this.addr,e),ot(t,e)}}function Dp(i,e){let t=this.cache;t[0]!==e&&(i.uniform1ui(this.addr,e),t[0]=e)}function Np(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y||(i.uniform2ui(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(at(t,e))return;i.uniform2uiv(this.addr,e),ot(t,e)}}function Op(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z||(i.uniform3ui(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(at(t,e))return;i.uniform3uiv(this.addr,e),ot(t,e)}}function Fp(i,e){let t=this.cache;if(e.x!==void 0)t[0]===e.x&&t[1]===e.y&&t[2]===e.z&&t[3]===e.w||(i.uniform4ui(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(at(t,e))return;i.uniform4uiv(this.addr,e),ot(t,e)}}function Bp(i,e,t){let n=this.cache,r=t.allocateTextureUnit(),s;n[0]!==r&&(i.uniform1i(this.addr,r),n[0]=r),this.type===i.SAMPLER_2D_SHADOW?(Nh.compareFunction=wu,s=Nh):s=Ru,t.setTexture2D(e||s,r)}function zp(i,e,t){let n=this.cache,r=t.allocateTextureUnit();n[0]!==r&&(i.uniform1i(this.addr,r),n[0]=r),t.setTexture3D(e||Lu,r)}function kp(i,e,t){let n=this.cache,r=t.allocateTextureUnit();n[0]!==r&&(i.uniform1i(this.addr,r),n[0]=r),t.setTextureCube(e||Iu,r)}function Vp(i,e,t){let n=this.cache,r=t.allocateTextureUnit();n[0]!==r&&(i.uniform1i(this.addr,r),n[0]=r),t.setTexture2DArray(e||Pu,r)}function Hp(i,e){i.uniform1fv(this.addr,e)}function Gp(i,e){let t=rr(e,this.size,2);i.uniform2fv(this.addr,t)}function Wp(i,e){let t=rr(e,this.size,3);i.uniform3fv(this.addr,t)}function jp(i,e){let t=rr(e,this.size,4);i.uniform4fv(this.addr,t)}function Xp(i,e){let t=rr(e,this.size,4);i.uniformMatrix2fv(this.addr,!1,t)}function qp(i,e){let t=rr(e,this.size,9);i.uniformMatrix3fv(this.addr,!1,t)}function Yp(i,e){let t=rr(e,this.size,16);i.uniformMatrix4fv(this.addr,!1,t)}function Zp(i,e){i.uniform1iv(this.addr,e)}function Kp(i,e){i.uniform2iv(this.addr,e)}function Jp(i,e){i.uniform3iv(this.addr,e)}function $p(i,e){i.uniform4iv(this.addr,e)}function Qp(i,e){i.uniform1uiv(this.addr,e)}function ef(i,e){i.uniform2uiv(this.addr,e)}function tf(i,e){i.uniform3uiv(this.addr,e)}function nf(i,e){i.uniform4uiv(this.addr,e)}function rf(i,e,t){let n=this.cache,r=e.length,s=da(t,r);at(n,s)||(i.uniform1iv(this.addr,s),ot(n,s));for(let a=0;a!==r;++a)t.setTexture2D(e[a]||Ru,s[a])}function sf(i,e,t){let n=this.cache,r=e.length,s=da(t,r);at(n,s)||(i.uniform1iv(this.addr,s),ot(n,s));for(let a=0;a!==r;++a)t.setTexture3D(e[a]||Lu,s[a])}function af(i,e,t){let n=this.cache,r=e.length,s=da(t,r);at(n,s)||(i.uniform1iv(this.addr,s),ot(n,s));for(let a=0;a!==r;++a)t.setTextureCube(e[a]||Iu,s[a])}function of(i,e,t){let n=this.cache,r=e.length,s=da(t,r);at(n,s)||(i.uniform1iv(this.addr,s),ot(n,s));for(let a=0;a!==r;++a)t.setTexture2DArray(e[a]||Pu,s[a])}var fl=class{constructor(e,t,n){this.id=e,this.addr=n,this.cache=[],this.type=t.type,this.setValue=function(r){switch(r){case 5126:return Sp;case 35664:return wp;case 35665:return Tp;case 35666:return Ep;case 35674:return Ap;case 35675:return Cp;case 35676:return Rp;case 5124:case 35670:return Pp;case 35667:case 35671:return Lp;case 35668:case 35672:return Ip;case 35669:case 35673:return Up;case 5125:return Dp;case 36294:return Np;case 36295:return Op;case 36296:return Fp;case 35678:case 36198:case 36298:case 36306:case 35682:return Bp;case 35679:case 36299:case 36307:return zp;case 35680:case 36300:case 36308:case 36293:return kp;case 36289:case 36303:case 36311:case 36292:return Vp}}(t.type)}},ml=class{constructor(e,t,n){this.id=e,this.addr=n,this.cache=[],this.type=t.type,this.size=t.size,this.setValue=function(r){switch(r){case 5126:return Hp;case 35664:return Gp;case 35665:return Wp;case 35666:return jp;case 35674:return Xp;case 35675:return qp;case 35676:return Yp;case 5124:case 35670:return Zp;case 35667:case 35671:return Kp;case 35668:case 35672:return Jp;case 35669:case 35673:return $p;case 5125:return Qp;case 36294:return ef;case 36295:return tf;case 36296:return nf;case 35678:case 36198:case 36298:case 36306:case 35682:return rf;case 35679:case 36299:case 36307:return sf;case 35680:case 36300:case 36308:case 36293:return af;case 36289:case 36303:case 36311:case 36292:return of}}(t.type)}},gl=class{constructor(e){this.id=e,this.seq=[],this.map={}}setValue(e,t,n){let r=this.seq;for(let s=0,a=r.length;s!==a;++s){let o=r[s];o.setValue(e,t[o.id],n)}}},Mo=/(\w+)(\])?(\[|\.)?/g;function Vh(i,e){i.seq.push(e),i.map[e.id]=e}function lf(i,e,t){let n=i.name,r=n.length;for(Mo.lastIndex=0;;){let s=Mo.exec(n),a=Mo.lastIndex,o=s[1],l=s[2]==="]",c=s[3];if(l&&(o|=0),c===void 0||c==="["&&a+2===r){Vh(t,c===void 0?new fl(o,i,e):new ml(o,i,e));break}{let h=t.map[o];h===void 0&&(h=new gl(o),Vh(t,h)),t=h}}}var Gn=class{constructor(e,t){this.seq=[],this.map={};let n=e.getProgramParameter(t,e.ACTIVE_UNIFORMS);for(let r=0;r<n;++r){let s=e.getActiveUniform(t,r);lf(s,e.getUniformLocation(t,s.name),this)}}setValue(e,t,n,r){let s=this.map[t];s!==void 0&&s.setValue(e,n,r)}setOptional(e,t,n){let r=t[n];r!==void 0&&this.setValue(e,n,r)}static upload(e,t,n,r){for(let s=0,a=t.length;s!==a;++s){let o=t[s],l=n[o.id];l.needsUpdate!==!1&&o.setValue(e,l.value,r)}}static seqWithValue(e,t){let n=[];for(let r=0,s=e.length;r!==s;++r){let a=e[r];a.id in t&&n.push(a)}return n}};function Hh(i,e,t){let n=i.createShader(e);return i.shaderSource(n,t),i.compileShader(n),n}var cf=37297,hf=0;function Gh(i,e,t){let n=i.getShaderParameter(e,i.COMPILE_STATUS),r=i.getShaderInfoLog(e).trim();if(n&&r==="")return"";let s=/ERROR: 0:(\d+)/.exec(r);if(s){let a=parseInt(s[1]);return t.toUpperCase()+`

`+r+`

`+function(o,l){let c=o.split(`
`),h=[],d=Math.max(l-6,0),u=Math.min(l+6,c.length);for(let p=d;p<u;p++){let m=p+1;h.push(`${m===l?">":" "} ${m}: ${c[p]}`)}return h.join(`
`)}(i.getShaderSource(e),a)}return r}function uf(i,e){let t=function(n){let r=Ge.getPrimaries(Ge.workingColorSpace),s=Ge.getPrimaries(n),a;switch(r===s?a="":r===Vs&&s===ks?a="LinearDisplayP3ToLinearSRGB":r===ks&&s===Vs&&(a="LinearSRGBToLinearDisplayP3"),n){case Wi:case ua:return[a,"LinearTransferOETF"];case ci:case pc:return[a,"sRGBTransferOETF"];default:return console.warn("THREE.WebGLProgram: Unsupported color space:",n),[a,"LinearTransferOETF"]}}(e);return`vec4 ${i}( vec4 value ) { return ${t[0]}( ${t[1]}( value ) ); }`}function df(i,e){let t;switch(e){case Od:t="Linear";break;case Fd:t="Reinhard";break;case Bd:t="Cineon";break;case zd:t="ACESFilmic";break;case Vd:t="AgX";break;case Hd:t="Neutral";break;case kd:t="Custom";break;default:console.warn("THREE.WebGLProgram: Unsupported toneMapping:",e),t="Linear"}return"vec3 "+i+"( vec3 color ) { return "+t+"ToneMapping( color ); }"}var Ms=new L;function pf(){return Ge.getLuminanceCoefficients(Ms),["float luminance( const in vec3 rgb ) {",`	const vec3 weights = vec3( ${Ms.x.toFixed(4)}, ${Ms.y.toFixed(4)}, ${Ms.z.toFixed(4)} );`,"	return dot( weights, rgb );","}"].join(`
`)}function br(i){return i!==""}function Wh(i,e){let t=e.numSpotLightShadows+e.numSpotLightMaps-e.numSpotLightShadowsWithMaps;return i.replace(/NUM_DIR_LIGHTS/g,e.numDirLights).replace(/NUM_SPOT_LIGHTS/g,e.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g,e.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g,t).replace(/NUM_RECT_AREA_LIGHTS/g,e.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g,e.numPointLights).replace(/NUM_HEMI_LIGHTS/g,e.numHemiLights).replace(/NUM_DIR_LIGHT_SHADOWS/g,e.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g,e.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g,e.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g,e.numPointLightShadows)}function jh(i,e){return i.replace(/NUM_CLIPPING_PLANES/g,e.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g,e.numClippingPlanes-e.numClipIntersection)}var ff=/^[ \t]*#include +<([\w\d./]+)>/gm;function vl(i){return i.replace(ff,gf)}var mf=new Map;function gf(i,e){let t=Ie[e];if(t===void 0){let n=mf.get(e);if(n===void 0)throw new Error("Can not resolve #include <"+e+">");t=Ie[n],console.warn('THREE.WebGLRenderer: Shader chunk "%s" has been deprecated. Use "%s" instead.',e,n)}return vl(t)}var vf=/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;function Xh(i){return i.replace(vf,yf)}function yf(i,e,t,n){let r="";for(let s=parseInt(e);s<parseInt(t);s++)r+=n.replace(/\[\s*i\s*\]/g,"[ "+s+" ]").replace(/UNROLLED_LOOP_INDEX/g,s);return r}function qh(i){let e=`precision ${i.precision} float;
	precision ${i.precision} int;
	precision ${i.precision} sampler2D;
	precision ${i.precision} samplerCube;
	precision ${i.precision} sampler3D;
	precision ${i.precision} sampler2DArray;
	precision ${i.precision} sampler2DShadow;
	precision ${i.precision} samplerCubeShadow;
	precision ${i.precision} sampler2DArrayShadow;
	precision ${i.precision} isampler2D;
	precision ${i.precision} isampler3D;
	precision ${i.precision} isamplerCube;
	precision ${i.precision} isampler2DArray;
	precision ${i.precision} usampler2D;
	precision ${i.precision} usampler3D;
	precision ${i.precision} usamplerCube;
	precision ${i.precision} usampler2DArray;
	`;return i.precision==="highp"?e+=`
#define HIGH_PRECISION`:i.precision==="mediump"?e+=`
#define MEDIUM_PRECISION`:i.precision==="lowp"&&(e+=`
#define LOW_PRECISION`),e}function xf(i,e,t,n){let r=i.getContext(),s=t.defines,a=t.vertexShader,o=t.fragmentShader,l=function(w){let C="SHADOWMAP_TYPE_BASIC";return w.shadowMapType===uu?C="SHADOWMAP_TYPE_PCF":w.shadowMapType===sc?C="SHADOWMAP_TYPE_PCF_SOFT":w.shadowMapType===Mi&&(C="SHADOWMAP_TYPE_VSM"),C}(t),c=function(w){let C="ENVMAP_TYPE_CUBE";if(w.envMap)switch(w.envMapMode){case Wn:case jn:C="ENVMAP_TYPE_CUBE";break;case ha:C="ENVMAP_TYPE_CUBE_UV"}return C}(t),h=function(w){let C="ENVMAP_MODE_REFLECTION";return w.envMap&&w.envMapMode===jn&&(C="ENVMAP_MODE_REFRACTION"),C}(t),d=function(w){let C="ENVMAP_BLENDING_NONE";if(w.envMap)switch(w.combine){case du:C="ENVMAP_BLENDING_MULTIPLY";break;case Dd:C="ENVMAP_BLENDING_MIX";break;case Nd:C="ENVMAP_BLENDING_ADD"}return C}(t),u=function(w){let C=w.envMapCubeUVHeight;if(C===null)return null;let I=Math.log2(C)-2,D=1/C;return{texelWidth:1/(3*Math.max(Math.pow(2,I),112)),texelHeight:D,maxMip:I}}(t),p=function(w){return[w.extensionClipCullDistance?"#extension GL_ANGLE_clip_cull_distance : require":"",w.extensionMultiDraw?"#extension GL_ANGLE_multi_draw : require":""].filter(br).join(`
`)}(t),m=function(w){let C=[];for(let I in w){let D=w[I];D!==!1&&C.push("#define "+I+" "+D)}return C.join(`
`)}(s),v=r.createProgram(),g,f,y=t.glslVersion?"#version "+t.glslVersion+`
`:"";t.isRawShaderMaterial?(g=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m].filter(br).join(`
`),g.length>0&&(g+=`
`),f=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m].filter(br).join(`
`),f.length>0&&(f+=`
`)):(g=[qh(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m,t.extensionClipCullDistance?"#define USE_CLIP_DISTANCE":"",t.batching?"#define USE_BATCHING":"",t.batchingColor?"#define USE_BATCHING_COLOR":"",t.instancing?"#define USE_INSTANCING":"",t.instancingColor?"#define USE_INSTANCING_COLOR":"",t.instancingMorph?"#define USE_INSTANCING_MORPH":"",t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.map?"#define USE_MAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+h:"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.displacementMap?"#define USE_DISPLACEMENTMAP":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.mapUv?"#define MAP_UV "+t.mapUv:"",t.alphaMapUv?"#define ALPHAMAP_UV "+t.alphaMapUv:"",t.lightMapUv?"#define LIGHTMAP_UV "+t.lightMapUv:"",t.aoMapUv?"#define AOMAP_UV "+t.aoMapUv:"",t.emissiveMapUv?"#define EMISSIVEMAP_UV "+t.emissiveMapUv:"",t.bumpMapUv?"#define BUMPMAP_UV "+t.bumpMapUv:"",t.normalMapUv?"#define NORMALMAP_UV "+t.normalMapUv:"",t.displacementMapUv?"#define DISPLACEMENTMAP_UV "+t.displacementMapUv:"",t.metalnessMapUv?"#define METALNESSMAP_UV "+t.metalnessMapUv:"",t.roughnessMapUv?"#define ROUGHNESSMAP_UV "+t.roughnessMapUv:"",t.anisotropyMapUv?"#define ANISOTROPYMAP_UV "+t.anisotropyMapUv:"",t.clearcoatMapUv?"#define CLEARCOATMAP_UV "+t.clearcoatMapUv:"",t.clearcoatNormalMapUv?"#define CLEARCOAT_NORMALMAP_UV "+t.clearcoatNormalMapUv:"",t.clearcoatRoughnessMapUv?"#define CLEARCOAT_ROUGHNESSMAP_UV "+t.clearcoatRoughnessMapUv:"",t.iridescenceMapUv?"#define IRIDESCENCEMAP_UV "+t.iridescenceMapUv:"",t.iridescenceThicknessMapUv?"#define IRIDESCENCE_THICKNESSMAP_UV "+t.iridescenceThicknessMapUv:"",t.sheenColorMapUv?"#define SHEEN_COLORMAP_UV "+t.sheenColorMapUv:"",t.sheenRoughnessMapUv?"#define SHEEN_ROUGHNESSMAP_UV "+t.sheenRoughnessMapUv:"",t.specularMapUv?"#define SPECULARMAP_UV "+t.specularMapUv:"",t.specularColorMapUv?"#define SPECULAR_COLORMAP_UV "+t.specularColorMapUv:"",t.specularIntensityMapUv?"#define SPECULAR_INTENSITYMAP_UV "+t.specularIntensityMapUv:"",t.transmissionMapUv?"#define TRANSMISSIONMAP_UV "+t.transmissionMapUv:"",t.thicknessMapUv?"#define THICKNESSMAP_UV "+t.thicknessMapUv:"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.flatShading?"#define FLAT_SHADED":"",t.skinning?"#define USE_SKINNING":"",t.morphTargets?"#define USE_MORPHTARGETS":"",t.morphNormals&&t.flatShading===!1?"#define USE_MORPHNORMALS":"",t.morphColors?"#define USE_MORPHCOLORS":"",t.morphTargetsCount>0?"#define MORPHTARGETS_TEXTURE_STRIDE "+t.morphTextureStride:"",t.morphTargetsCount>0?"#define MORPHTARGETS_COUNT "+t.morphTargetsCount:"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.sizeAttenuation?"#define USE_SIZEATTENUATION":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",t.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 modelMatrix;","uniform mat4 modelViewMatrix;","uniform mat4 projectionMatrix;","uniform mat4 viewMatrix;","uniform mat3 normalMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;","#ifdef USE_INSTANCING","	attribute mat4 instanceMatrix;","#endif","#ifdef USE_INSTANCING_COLOR","	attribute vec3 instanceColor;","#endif","#ifdef USE_INSTANCING_MORPH","	uniform sampler2D morphTexture;","#endif","attribute vec3 position;","attribute vec3 normal;","attribute vec2 uv;","#ifdef USE_UV1","	attribute vec2 uv1;","#endif","#ifdef USE_UV2","	attribute vec2 uv2;","#endif","#ifdef USE_UV3","	attribute vec2 uv3;","#endif","#ifdef USE_TANGENT","	attribute vec4 tangent;","#endif","#if defined( USE_COLOR_ALPHA )","	attribute vec4 color;","#elif defined( USE_COLOR )","	attribute vec3 color;","#endif","#ifdef USE_SKINNING","	attribute vec4 skinIndex;","	attribute vec4 skinWeight;","#endif",`
`].filter(br).join(`
`),f=[qh(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m,t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.alphaToCoverage?"#define ALPHA_TO_COVERAGE":"",t.map?"#define USE_MAP":"",t.matcap?"#define USE_MATCAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+c:"",t.envMap?"#define "+h:"",t.envMap?"#define "+d:"",u?"#define CUBEUV_TEXEL_WIDTH "+u.texelWidth:"",u?"#define CUBEUV_TEXEL_HEIGHT "+u.texelHeight:"",u?"#define CUBEUV_MAX_MIP "+u.maxMip+".0":"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoat?"#define USE_CLEARCOAT":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.dispersion?"#define USE_DISPERSION":"",t.iridescence?"#define USE_IRIDESCENCE":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaTest?"#define USE_ALPHATEST":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.sheen?"#define USE_SHEEN":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors||t.instancingColor||t.batchingColor?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.gradientMap?"#define USE_GRADIENTMAP":"",t.flatShading?"#define FLAT_SHADED":"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.premultipliedAlpha?"#define PREMULTIPLIED_ALPHA":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.decodeVideoTexture?"#define DECODE_VIDEO_TEXTURE":"",t.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",t.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 viewMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;",t.toneMapping!==Oi?"#define TONE_MAPPING":"",t.toneMapping!==Oi?Ie.tonemapping_pars_fragment:"",t.toneMapping!==Oi?df("toneMapping",t.toneMapping):"",t.dithering?"#define DITHERING":"",t.opaque?"#define OPAQUE":"",Ie.colorspace_pars_fragment,uf("linearToOutputTexel",t.outputColorSpace),pf(),t.useDepthPacking?"#define DEPTH_PACKING "+t.depthPacking:"",`
`].filter(br).join(`
`)),a=vl(a),a=Wh(a,t),a=jh(a,t),o=vl(o),o=Wh(o,t),o=jh(o,t),a=Xh(a),o=Xh(o),t.isRawShaderMaterial!==!0&&(y=`#version 300 es
`,g=[p,"#define attribute in","#define varying out","#define texture2D texture"].join(`
`)+`
`+g,f=["#define varying in",t.glslVersion===uh?"":"layout(location = 0) out highp vec4 pc_fragColor;",t.glslVersion===uh?"":"#define gl_FragColor pc_fragColor","#define gl_FragDepthEXT gl_FragDepth","#define texture2D texture","#define textureCube texture","#define texture2DProj textureProj","#define texture2DLodEXT textureLod","#define texture2DProjLodEXT textureProjLod","#define textureCubeLodEXT textureLod","#define texture2DGradEXT textureGrad","#define texture2DProjGradEXT textureProjGrad","#define textureCubeGradEXT textureGrad"].join(`
`)+`
`+f);let x=y+g+a,M=y+f+o,A=Hh(r,r.VERTEX_SHADER,x),b=Hh(r,r.FRAGMENT_SHADER,M);function S(w){if(i.debug.checkShaderErrors){let C=r.getProgramInfoLog(v).trim(),I=r.getShaderInfoLog(A).trim(),D=r.getShaderInfoLog(b).trim(),z=!0,j=!0;if(r.getProgramParameter(v,r.LINK_STATUS)===!1)if(z=!1,typeof i.debug.onShaderError=="function")i.debug.onShaderError(r,v,A,b);else{let ee=Gh(r,A,"vertex"),$=Gh(r,b,"fragment");console.error("THREE.WebGLProgram: Shader Error "+r.getError()+" - VALIDATE_STATUS "+r.getProgramParameter(v,r.VALIDATE_STATUS)+`

Material Name: `+w.name+`
Material Type: `+w.type+`

Program Info Log: `+C+`
`+ee+`
`+$)}else C!==""?console.warn("THREE.WebGLProgram: Program Info Log:",C):I!==""&&D!==""||(j=!1);j&&(w.diagnostics={runnable:z,programLog:C,vertexShader:{log:I,prefix:g},fragmentShader:{log:D,prefix:f}})}r.deleteShader(A),r.deleteShader(b),E=new Gn(r,v),_=function(C,I){let D={},z=C.getProgramParameter(I,C.ACTIVE_ATTRIBUTES);for(let j=0;j<z;j++){let ee=C.getActiveAttrib(I,j),$=ee.name,W=1;ee.type===C.FLOAT_MAT2&&(W=2),ee.type===C.FLOAT_MAT3&&(W=3),ee.type===C.FLOAT_MAT4&&(W=4),D[$]={type:ee.type,location:C.getAttribLocation(I,$),locationSize:W}}return D}(r,v)}let E,_;r.attachShader(v,A),r.attachShader(v,b),t.index0AttributeName!==void 0?r.bindAttribLocation(v,0,t.index0AttributeName):t.morphTargets===!0&&r.bindAttribLocation(v,0,"position"),r.linkProgram(v),this.getUniforms=function(){return E===void 0&&S(this),E},this.getAttributes=function(){return _===void 0&&S(this),_};let T=t.rendererExtensionParallelShaderCompile===!1;return this.isReady=function(){return T===!1&&(T=r.getProgramParameter(v,cf)),T},this.destroy=function(){n.releaseStatesOfProgram(this),r.deleteProgram(v),this.program=void 0},this.type=t.shaderType,this.name=t.shaderName,this.id=hf++,this.cacheKey=e,this.usedTimes=1,this.program=v,this.vertexShader=A,this.fragmentShader=b,this}var _f=0,yl=class{constructor(){this.shaderCache=new Map,this.materialCache=new Map}update(e){let t=e.vertexShader,n=e.fragmentShader,r=this._getShaderStage(t),s=this._getShaderStage(n),a=this._getShaderCacheForMaterial(e);return a.has(r)===!1&&(a.add(r),r.usedTimes++),a.has(s)===!1&&(a.add(s),s.usedTimes++),this}remove(e){let t=this.materialCache.get(e);for(let n of t)n.usedTimes--,n.usedTimes===0&&this.shaderCache.delete(n.code);return this.materialCache.delete(e),this}getVertexShaderID(e){return this._getShaderStage(e.vertexShader).id}getFragmentShaderID(e){return this._getShaderStage(e.fragmentShader).id}dispose(){this.shaderCache.clear(),this.materialCache.clear()}_getShaderCacheForMaterial(e){let t=this.materialCache,n=t.get(e);return n===void 0&&(n=new Set,t.set(e,n)),n}_getShaderStage(e){let t=this.shaderCache,n=t.get(e);return n===void 0&&(n=new xl(e),t.set(e,n)),n}},xl=class{constructor(e){this.id=_f++,this.code=e,this.usedTimes=0}};function Mf(i,e,t,n,r,s,a){let o=new Lr,l=new yl,c=new Set,h=[],d=r.logarithmicDepthBuffer,u=r.reverseDepthBuffer,p=r.vertexTextures,m=r.precision,v={MeshDepthMaterial:"depth",MeshDistanceMaterial:"distanceRGBA",MeshNormalMaterial:"normal",MeshBasicMaterial:"basic",MeshLambertMaterial:"lambert",MeshPhongMaterial:"phong",MeshToonMaterial:"toon",MeshStandardMaterial:"physical",MeshPhysicalMaterial:"physical",MeshMatcapMaterial:"matcap",LineBasicMaterial:"basic",LineDashedMaterial:"dashed",PointsMaterial:"points",ShadowMaterial:"shadow",SpriteMaterial:"sprite"};function g(f){return c.add(f),f===0?"uv":`uv${f}`}return{getParameters:function(f,y,x,M,A){let b=M.fog,S=A.geometry,E=f.isMeshStandardMaterial?M.environment:null,_=(f.isMeshStandardMaterial?t:e).get(f.envMap||E),T=_&&_.mapping===ha?_.image.height:null,w=v[f.type];f.precision!==null&&(m=r.getMaxPrecision(f.precision),m!==f.precision&&console.warn("THREE.WebGLProgram.getParameters:",f.precision,"not supported, using",m,"instead."));let C=S.morphAttributes.position||S.morphAttributes.normal||S.morphAttributes.color,I=C!==void 0?C.length:0,D,z,j,ee,$=0;if(S.morphAttributes.position!==void 0&&($=1),S.morphAttributes.normal!==void 0&&($=2),S.morphAttributes.color!==void 0&&($=3),w){let pr=hi[w];D=pr.vertexShader,z=pr.fragmentShader}else D=f.vertexShader,z=f.fragmentShader,l.update(f),j=l.getVertexShaderID(f),ee=l.getFragmentShaderID(f);let W=i.getRenderTarget(),ie=A.isInstancedMesh===!0,G=A.isBatchedMesh===!0,Z=!!f.map,te=!!f.matcap,oe=!!_,N=!!f.aoMap,R=!!f.lightMap,B=!!f.bumpMap,Y=!!f.normalMap,F=!!f.displacementMap,k=!!f.emissiveMap,P=!!f.metalnessMap,H=!!f.roughnessMap,V=f.anisotropy>0,ne=f.clearcoat>0,q=f.dispersion>0,re=f.iridescence>0,ce=f.sheen>0,se=f.transmission>0,de=V&&!!f.anisotropyMap,me=ne&&!!f.clearcoatMap,ge=ne&&!!f.clearcoatNormalMap,Ce=ne&&!!f.clearcoatRoughnessMap,Ne=re&&!!f.iridescenceMap,De=re&&!!f.iridescenceThicknessMap,_e=ce&&!!f.sheenColorMap,ze=ce&&!!f.sheenRoughnessMap,We=!!f.specularMap,$e=!!f.specularColorMap,ye=!!f.specularIntensityMap,Oe=se&&!!f.transmissionMap,je=se&&!!f.thicknessMap,Jr=!!f.gradientMap,Tn=!!f.alphaMap,Ct=f.alphaTest>0,mi=!!f.alphaHash,Zi=!!f.extensions,X=Oi;f.toneMapped&&(W!==null&&W.isXRRenderTarget!==!0||(X=i.toneMapping));let Ki={shaderID:w,shaderType:f.type,shaderName:f.name,vertexShader:D,fragmentShader:z,defines:f.defines,customVertexShaderID:j,customFragmentShaderID:ee,isRawShaderMaterial:f.isRawShaderMaterial===!0,glslVersion:f.glslVersion,precision:m,batching:G,batchingColor:G&&A._colorsTexture!==null,instancing:ie,instancingColor:ie&&A.instanceColor!==null,instancingMorph:ie&&A.morphTexture!==null,supportsVertexTextures:p,outputColorSpace:W===null?i.outputColorSpace:W.isXRRenderTarget===!0?W.texture.colorSpace:Wi,alphaToCoverage:!!f.alphaToCoverage,map:Z,matcap:te,envMap:oe,envMapMode:oe&&_.mapping,envMapCubeUVHeight:T,aoMap:N,lightMap:R,bumpMap:B,normalMap:Y,displacementMap:p&&F,emissiveMap:k,normalMapObjectSpace:Y&&f.normalMapType===1,normalMapTangentSpace:Y&&f.normalMapType===0,metalnessMap:P,roughnessMap:H,anisotropy:V,anisotropyMap:de,clearcoat:ne,clearcoatMap:me,clearcoatNormalMap:ge,clearcoatRoughnessMap:Ce,dispersion:q,iridescence:re,iridescenceMap:Ne,iridescenceThicknessMap:De,sheen:ce,sheenColorMap:_e,sheenRoughnessMap:ze,specularMap:We,specularColorMap:$e,specularIntensityMap:ye,transmission:se,transmissionMap:Oe,thicknessMap:je,gradientMap:Jr,opaque:f.transparent===!1&&f.blending===1&&f.alphaToCoverage===!1,alphaMap:Tn,alphaTest:Ct,alphaHash:mi,combine:f.combine,mapUv:Z&&g(f.map.channel),aoMapUv:N&&g(f.aoMap.channel),lightMapUv:R&&g(f.lightMap.channel),bumpMapUv:B&&g(f.bumpMap.channel),normalMapUv:Y&&g(f.normalMap.channel),displacementMapUv:F&&g(f.displacementMap.channel),emissiveMapUv:k&&g(f.emissiveMap.channel),metalnessMapUv:P&&g(f.metalnessMap.channel),roughnessMapUv:H&&g(f.roughnessMap.channel),anisotropyMapUv:de&&g(f.anisotropyMap.channel),clearcoatMapUv:me&&g(f.clearcoatMap.channel),clearcoatNormalMapUv:ge&&g(f.clearcoatNormalMap.channel),clearcoatRoughnessMapUv:Ce&&g(f.clearcoatRoughnessMap.channel),iridescenceMapUv:Ne&&g(f.iridescenceMap.channel),iridescenceThicknessMapUv:De&&g(f.iridescenceThicknessMap.channel),sheenColorMapUv:_e&&g(f.sheenColorMap.channel),sheenRoughnessMapUv:ze&&g(f.sheenRoughnessMap.channel),specularMapUv:We&&g(f.specularMap.channel),specularColorMapUv:$e&&g(f.specularColorMap.channel),specularIntensityMapUv:ye&&g(f.specularIntensityMap.channel),transmissionMapUv:Oe&&g(f.transmissionMap.channel),thicknessMapUv:je&&g(f.thicknessMap.channel),alphaMapUv:Tn&&g(f.alphaMap.channel),vertexTangents:!!S.attributes.tangent&&(Y||V),vertexColors:f.vertexColors,vertexAlphas:f.vertexColors===!0&&!!S.attributes.color&&S.attributes.color.itemSize===4,pointsUvs:A.isPoints===!0&&!!S.attributes.uv&&(Z||Tn),fog:!!b,useFog:f.fog===!0,fogExp2:!!b&&b.isFogExp2,flatShading:f.flatShading===!0,sizeAttenuation:f.sizeAttenuation===!0,logarithmicDepthBuffer:d,reverseDepthBuffer:u,skinning:A.isSkinnedMesh===!0,morphTargets:S.morphAttributes.position!==void 0,morphNormals:S.morphAttributes.normal!==void 0,morphColors:S.morphAttributes.color!==void 0,morphTargetsCount:I,morphTextureStride:$,numDirLights:y.directional.length,numPointLights:y.point.length,numSpotLights:y.spot.length,numSpotLightMaps:y.spotLightMap.length,numRectAreaLights:y.rectArea.length,numHemiLights:y.hemi.length,numDirLightShadows:y.directionalShadowMap.length,numPointLightShadows:y.pointShadowMap.length,numSpotLightShadows:y.spotShadowMap.length,numSpotLightShadowsWithMaps:y.numSpotLightShadowsWithMaps,numLightProbes:y.numLightProbes,numClippingPlanes:a.numPlanes,numClipIntersection:a.numIntersection,dithering:f.dithering,shadowMapEnabled:i.shadowMap.enabled&&x.length>0,shadowMapType:i.shadowMap.type,toneMapping:X,decodeVideoTexture:Z&&f.map.isVideoTexture===!0&&Ge.getTransfer(f.map.colorSpace)===Ze,premultipliedAlpha:f.premultipliedAlpha,doubleSided:f.side===2,flipSided:f.side===Tt,useDepthPacking:f.depthPacking>=0,depthPacking:f.depthPacking||0,index0AttributeName:f.index0AttributeName,extensionClipCullDistance:Zi&&f.extensions.clipCullDistance===!0&&n.has("WEBGL_clip_cull_distance"),extensionMultiDraw:(Zi&&f.extensions.multiDraw===!0||G)&&n.has("WEBGL_multi_draw"),rendererExtensionParallelShaderCompile:n.has("KHR_parallel_shader_compile"),customProgramCacheKey:f.customProgramCacheKey()};return Ki.vertexUv1s=c.has(1),Ki.vertexUv2s=c.has(2),Ki.vertexUv3s=c.has(3),c.clear(),Ki},getProgramCacheKey:function(f){let y=[];if(f.shaderID?y.push(f.shaderID):(y.push(f.customVertexShaderID),y.push(f.customFragmentShaderID)),f.defines!==void 0)for(let x in f.defines)y.push(x),y.push(f.defines[x]);return f.isRawShaderMaterial===!1&&(function(x,M){x.push(M.precision),x.push(M.outputColorSpace),x.push(M.envMapMode),x.push(M.envMapCubeUVHeight),x.push(M.mapUv),x.push(M.alphaMapUv),x.push(M.lightMapUv),x.push(M.aoMapUv),x.push(M.bumpMapUv),x.push(M.normalMapUv),x.push(M.displacementMapUv),x.push(M.emissiveMapUv),x.push(M.metalnessMapUv),x.push(M.roughnessMapUv),x.push(M.anisotropyMapUv),x.push(M.clearcoatMapUv),x.push(M.clearcoatNormalMapUv),x.push(M.clearcoatRoughnessMapUv),x.push(M.iridescenceMapUv),x.push(M.iridescenceThicknessMapUv),x.push(M.sheenColorMapUv),x.push(M.sheenRoughnessMapUv),x.push(M.specularMapUv),x.push(M.specularColorMapUv),x.push(M.specularIntensityMapUv),x.push(M.transmissionMapUv),x.push(M.thicknessMapUv),x.push(M.combine),x.push(M.fogExp2),x.push(M.sizeAttenuation),x.push(M.morphTargetsCount),x.push(M.morphAttributeCount),x.push(M.numDirLights),x.push(M.numPointLights),x.push(M.numSpotLights),x.push(M.numSpotLightMaps),x.push(M.numHemiLights),x.push(M.numRectAreaLights),x.push(M.numDirLightShadows),x.push(M.numPointLightShadows),x.push(M.numSpotLightShadows),x.push(M.numSpotLightShadowsWithMaps),x.push(M.numLightProbes),x.push(M.shadowMapType),x.push(M.toneMapping),x.push(M.numClippingPlanes),x.push(M.numClipIntersection),x.push(M.depthPacking)}(y,f),function(x,M){o.disableAll(),M.supportsVertexTextures&&o.enable(0),M.instancing&&o.enable(1),M.instancingColor&&o.enable(2),M.instancingMorph&&o.enable(3),M.matcap&&o.enable(4),M.envMap&&o.enable(5),M.normalMapObjectSpace&&o.enable(6),M.normalMapTangentSpace&&o.enable(7),M.clearcoat&&o.enable(8),M.iridescence&&o.enable(9),M.alphaTest&&o.enable(10),M.vertexColors&&o.enable(11),M.vertexAlphas&&o.enable(12),M.vertexUv1s&&o.enable(13),M.vertexUv2s&&o.enable(14),M.vertexUv3s&&o.enable(15),M.vertexTangents&&o.enable(16),M.anisotropy&&o.enable(17),M.alphaHash&&o.enable(18),M.batching&&o.enable(19),M.dispersion&&o.enable(20),M.batchingColor&&o.enable(21),x.push(o.mask),o.disableAll(),M.fog&&o.enable(0),M.useFog&&o.enable(1),M.flatShading&&o.enable(2),M.logarithmicDepthBuffer&&o.enable(3),M.reverseDepthBuffer&&o.enable(4),M.skinning&&o.enable(5),M.morphTargets&&o.enable(6),M.morphNormals&&o.enable(7),M.morphColors&&o.enable(8),M.premultipliedAlpha&&o.enable(9),M.shadowMapEnabled&&o.enable(10),M.doubleSided&&o.enable(11),M.flipSided&&o.enable(12),M.useDepthPacking&&o.enable(13),M.dithering&&o.enable(14),M.transmission&&o.enable(15),M.sheen&&o.enable(16),M.opaque&&o.enable(17),M.pointsUvs&&o.enable(18),M.decodeVideoTexture&&o.enable(19),M.alphaToCoverage&&o.enable(20),x.push(o.mask)}(y,f),y.push(i.outputColorSpace)),y.push(f.customProgramCacheKey),y.join()},getUniforms:function(f){let y=v[f.type],x;if(y){let M=hi[y];x=sp.clone(M.uniforms)}else x=f.uniforms;return x},acquireProgram:function(f,y){let x;for(let M=0,A=h.length;M<A;M++){let b=h[M];if(b.cacheKey===y){x=b,++x.usedTimes;break}}return x===void 0&&(x=new xf(i,y,f,s),h.push(x)),x},releaseProgram:function(f){if(--f.usedTimes==0){let y=h.indexOf(f);h[y]=h[h.length-1],h.pop(),f.destroy()}},releaseShaderCache:function(f){l.remove(f)},programs:h,dispose:function(){l.dispose()}}}function bf(){let i=new WeakMap;return{has:function(e){return i.has(e)},get:function(e){let t=i.get(e);return t===void 0&&(t={},i.set(e,t)),t},remove:function(e){i.delete(e)},update:function(e,t,n){i.get(e)[t]=n},dispose:function(){i=new WeakMap}}}function Sf(i,e){return i.groupOrder!==e.groupOrder?i.groupOrder-e.groupOrder:i.renderOrder!==e.renderOrder?i.renderOrder-e.renderOrder:i.material.id!==e.material.id?i.material.id-e.material.id:i.z!==e.z?i.z-e.z:i.id-e.id}function Yh(i,e){return i.groupOrder!==e.groupOrder?i.groupOrder-e.groupOrder:i.renderOrder!==e.renderOrder?i.renderOrder-e.renderOrder:i.z!==e.z?e.z-i.z:i.id-e.id}function Zh(){let i=[],e=0,t=[],n=[],r=[];function s(a,o,l,c,h,d){let u=i[e];return u===void 0?(u={id:a.id,object:a,geometry:o,material:l,groupOrder:c,renderOrder:a.renderOrder,z:h,group:d},i[e]=u):(u.id=a.id,u.object=a,u.geometry=o,u.material=l,u.groupOrder=c,u.renderOrder=a.renderOrder,u.z=h,u.group=d),e++,u}return{opaque:t,transmissive:n,transparent:r,init:function(){e=0,t.length=0,n.length=0,r.length=0},push:function(a,o,l,c,h,d){let u=s(a,o,l,c,h,d);l.transmission>0?n.push(u):l.transparent===!0?r.push(u):t.push(u)},unshift:function(a,o,l,c,h,d){let u=s(a,o,l,c,h,d);l.transmission>0?n.unshift(u):l.transparent===!0?r.unshift(u):t.unshift(u)},finish:function(){for(let a=e,o=i.length;a<o;a++){let l=i[a];if(l.id===null)break;l.id=null,l.object=null,l.geometry=null,l.material=null,l.group=null}},sort:function(a,o){t.length>1&&t.sort(a||Sf),n.length>1&&n.sort(o||Yh),r.length>1&&r.sort(o||Yh)}}}function wf(){let i=new WeakMap;return{get:function(e,t){let n=i.get(e),r;return n===void 0?(r=new Zh,i.set(e,[r])):t>=n.length?(r=new Zh,n.push(r)):r=n[t],r},dispose:function(){i=new WeakMap}}}function Tf(){let i={};return{get:function(e){if(i[e.id]!==void 0)return i[e.id];let t;switch(e.type){case"DirectionalLight":t={direction:new L,color:new we};break;case"SpotLight":t={position:new L,direction:new L,color:new we,distance:0,coneCos:0,penumbraCos:0,decay:0};break;case"PointLight":t={position:new L,color:new we,distance:0,decay:0};break;case"HemisphereLight":t={direction:new L,skyColor:new we,groundColor:new we};break;case"RectAreaLight":t={color:new we,position:new L,halfWidth:new L,halfHeight:new L}}return i[e.id]=t,t}}}var Ef=0;function Af(i,e){return(e.castShadow?2:0)-(i.castShadow?2:0)+(e.map?1:0)-(i.map?1:0)}function Cf(i){let e=new Tf,t=function(){let o={};return{get:function(l){if(o[l.id]!==void 0)return o[l.id];let c;switch(l.type){case"DirectionalLight":case"SpotLight":c={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new le};break;case"PointLight":c={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new le,shadowCameraNear:1,shadowCameraFar:1e3}}return o[l.id]=c,c}}}(),n={version:0,hash:{directionalLength:-1,pointLength:-1,spotLength:-1,rectAreaLength:-1,hemiLength:-1,numDirectionalShadows:-1,numPointShadows:-1,numSpotShadows:-1,numSpotMaps:-1,numLightProbes:-1},ambient:[0,0,0],probe:[],directional:[],directionalShadow:[],directionalShadowMap:[],directionalShadowMatrix:[],spot:[],spotLightMap:[],spotShadow:[],spotShadowMap:[],spotLightMatrix:[],rectArea:[],rectAreaLTC1:null,rectAreaLTC2:null,point:[],pointShadow:[],pointShadowMap:[],pointShadowMatrix:[],hemi:[],numSpotLightShadowsWithMaps:0,numLightProbes:0};for(let o=0;o<9;o++)n.probe.push(new L);let r=new L,s=new fe,a=new fe;return{setup:function(o){let l=0,c=0,h=0;for(let S=0;S<9;S++)n.probe[S].set(0,0,0);let d=0,u=0,p=0,m=0,v=0,g=0,f=0,y=0,x=0,M=0,A=0;o.sort(Af);for(let S=0,E=o.length;S<E;S++){let _=o[S],T=_.color,w=_.intensity,C=_.distance,I=_.shadow&&_.shadow.map?_.shadow.map.texture:null;if(_.isAmbientLight)l+=T.r*w,c+=T.g*w,h+=T.b*w;else if(_.isLightProbe){for(let D=0;D<9;D++)n.probe[D].addScaledVector(_.sh.coefficients[D],w);A++}else if(_.isDirectionalLight){let D=e.get(_);if(D.color.copy(_.color).multiplyScalar(_.intensity),_.castShadow){let z=_.shadow,j=t.get(_);j.shadowIntensity=z.intensity,j.shadowBias=z.bias,j.shadowNormalBias=z.normalBias,j.shadowRadius=z.radius,j.shadowMapSize=z.mapSize,n.directionalShadow[d]=j,n.directionalShadowMap[d]=I,n.directionalShadowMatrix[d]=_.shadow.matrix,g++}n.directional[d]=D,d++}else if(_.isSpotLight){let D=e.get(_);D.position.setFromMatrixPosition(_.matrixWorld),D.color.copy(T).multiplyScalar(w),D.distance=C,D.coneCos=Math.cos(_.angle),D.penumbraCos=Math.cos(_.angle*(1-_.penumbra)),D.decay=_.decay,n.spot[p]=D;let z=_.shadow;if(_.map&&(n.spotLightMap[x]=_.map,x++,z.updateMatrices(_),_.castShadow&&M++),n.spotLightMatrix[p]=z.matrix,_.castShadow){let j=t.get(_);j.shadowIntensity=z.intensity,j.shadowBias=z.bias,j.shadowNormalBias=z.normalBias,j.shadowRadius=z.radius,j.shadowMapSize=z.mapSize,n.spotShadow[p]=j,n.spotShadowMap[p]=I,y++}p++}else if(_.isRectAreaLight){let D=e.get(_);D.color.copy(T).multiplyScalar(w),D.halfWidth.set(.5*_.width,0,0),D.halfHeight.set(0,.5*_.height,0),n.rectArea[m]=D,m++}else if(_.isPointLight){let D=e.get(_);if(D.color.copy(_.color).multiplyScalar(_.intensity),D.distance=_.distance,D.decay=_.decay,_.castShadow){let z=_.shadow,j=t.get(_);j.shadowIntensity=z.intensity,j.shadowBias=z.bias,j.shadowNormalBias=z.normalBias,j.shadowRadius=z.radius,j.shadowMapSize=z.mapSize,j.shadowCameraNear=z.camera.near,j.shadowCameraFar=z.camera.far,n.pointShadow[u]=j,n.pointShadowMap[u]=I,n.pointShadowMatrix[u]=_.shadow.matrix,f++}n.point[u]=D,u++}else if(_.isHemisphereLight){let D=e.get(_);D.skyColor.copy(_.color).multiplyScalar(w),D.groundColor.copy(_.groundColor).multiplyScalar(w),n.hemi[v]=D,v++}}m>0&&(i.has("OES_texture_float_linear")===!0?(n.rectAreaLTC1=ue.LTC_FLOAT_1,n.rectAreaLTC2=ue.LTC_FLOAT_2):(n.rectAreaLTC1=ue.LTC_HALF_1,n.rectAreaLTC2=ue.LTC_HALF_2)),n.ambient[0]=l,n.ambient[1]=c,n.ambient[2]=h;let b=n.hash;b.directionalLength===d&&b.pointLength===u&&b.spotLength===p&&b.rectAreaLength===m&&b.hemiLength===v&&b.numDirectionalShadows===g&&b.numPointShadows===f&&b.numSpotShadows===y&&b.numSpotMaps===x&&b.numLightProbes===A||(n.directional.length=d,n.spot.length=p,n.rectArea.length=m,n.point.length=u,n.hemi.length=v,n.directionalShadow.length=g,n.directionalShadowMap.length=g,n.pointShadow.length=f,n.pointShadowMap.length=f,n.spotShadow.length=y,n.spotShadowMap.length=y,n.directionalShadowMatrix.length=g,n.pointShadowMatrix.length=f,n.spotLightMatrix.length=y+x-M,n.spotLightMap.length=x,n.numSpotLightShadowsWithMaps=M,n.numLightProbes=A,b.directionalLength=d,b.pointLength=u,b.spotLength=p,b.rectAreaLength=m,b.hemiLength=v,b.numDirectionalShadows=g,b.numPointShadows=f,b.numSpotShadows=y,b.numSpotMaps=x,b.numLightProbes=A,n.version=Ef++)},setupView:function(o,l){let c=0,h=0,d=0,u=0,p=0,m=l.matrixWorldInverse;for(let v=0,g=o.length;v<g;v++){let f=o[v];if(f.isDirectionalLight){let y=n.directional[c];y.direction.setFromMatrixPosition(f.matrixWorld),r.setFromMatrixPosition(f.target.matrixWorld),y.direction.sub(r),y.direction.transformDirection(m),c++}else if(f.isSpotLight){let y=n.spot[d];y.position.setFromMatrixPosition(f.matrixWorld),y.position.applyMatrix4(m),y.direction.setFromMatrixPosition(f.matrixWorld),r.setFromMatrixPosition(f.target.matrixWorld),y.direction.sub(r),y.direction.transformDirection(m),d++}else if(f.isRectAreaLight){let y=n.rectArea[u];y.position.setFromMatrixPosition(f.matrixWorld),y.position.applyMatrix4(m),a.identity(),s.copy(f.matrixWorld),s.premultiply(m),a.extractRotation(s),y.halfWidth.set(.5*f.width,0,0),y.halfHeight.set(0,.5*f.height,0),y.halfWidth.applyMatrix4(a),y.halfHeight.applyMatrix4(a),u++}else if(f.isPointLight){let y=n.point[h];y.position.setFromMatrixPosition(f.matrixWorld),y.position.applyMatrix4(m),h++}else if(f.isHemisphereLight){let y=n.hemi[p];y.direction.setFromMatrixPosition(f.matrixWorld),y.direction.transformDirection(m),p++}}},state:n}}function Kh(i){let e=new Cf(i),t=[],n=[],r={lightsArray:t,shadowsArray:n,camera:null,lights:e,transmissionRenderTarget:{}};return{init:function(s){r.camera=s,t.length=0,n.length=0},state:r,setupLights:function(){e.setup(t)},setupLightsView:function(s){e.setupView(t,s)},pushLight:function(s){t.push(s)},pushShadow:function(s){n.push(s)}}}function Rf(i){let e=new WeakMap;return{get:function(t,n=0){let r=e.get(t),s;return r===void 0?(s=new Kh(i),e.set(t,[s])):n>=r.length?(s=new Kh(i),r.push(s)):s=r[n],s},dispose:function(){e=new WeakMap}}}var _l=class extends ki{constructor(e){super(),this.isMeshDepthMaterial=!0,this.type="MeshDepthMaterial",this.depthPacking=3200,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.wireframe=!1,this.wireframeLinewidth=1,this.setValues(e)}copy(e){return super.copy(e),this.depthPacking=e.depthPacking,this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this}},Ml=class extends ki{constructor(e){super(),this.isMeshDistanceMaterial=!0,this.type="MeshDistanceMaterial",this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.setValues(e)}copy(e){return super.copy(e),this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this}};function Pf(i,e,t){let n=new Kn,r=new le,s=new le,a=new He,o=new _l({depthPacking:3201}),l=new Ml,c={},h=t.maxTextureSize,d={[Bi]:Tt,[Tt]:Bi,2:2},u=new Mt({defines:{VSM_SAMPLES:8},uniforms:{shadow_pass:{value:null},resolution:{value:new le},radius:{value:4}},vertexShader:`void main() {
	gl_Position = vec4( position, 1.0 );
}`,fragmentShader:`uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
#include <packing>
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = unpackRGBATo2Half( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ) );
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = unpackRGBAToDepth( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ) );
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( squared_mean - mean * mean );
	gl_FragColor = pack2HalfToRGBA( vec2( mean, std_dev ) );
}`}),p=u.clone();p.defines.HORIZONTAL_PASS=1;let m=new Xe;m.setAttribute("position",new zt(new Float32Array([-1,-1,.5,3,-1,.5,-1,3,.5]),3));let v=new it(m,u),g=this;this.enabled=!1,this.autoUpdate=!0,this.needsUpdate=!1,this.type=uu;let f=this.type;function y(b,S){let E=e.update(v);u.defines.VSM_SAMPLES!==b.blurSamples&&(u.defines.VSM_SAMPLES=b.blurSamples,p.defines.VSM_SAMPLES=b.blurSamples,u.needsUpdate=!0,p.needsUpdate=!0),b.mapPass===null&&(b.mapPass=new ti(r.x,r.y)),u.uniforms.shadow_pass.value=b.map.texture,u.uniforms.resolution.value=b.mapSize,u.uniforms.radius.value=b.radius,i.setRenderTarget(b.mapPass),i.clear(),i.renderBufferDirect(S,null,E,u,v,null),p.uniforms.shadow_pass.value=b.mapPass.texture,p.uniforms.resolution.value=b.mapSize,p.uniforms.radius.value=b.radius,i.setRenderTarget(b.map),i.clear(),i.renderBufferDirect(S,null,E,p,v,null)}function x(b,S,E,_){let T=null,w=E.isPointLight===!0?b.customDistanceMaterial:b.customDepthMaterial;if(w!==void 0)T=w;else if(T=E.isPointLight===!0?l:o,i.localClippingEnabled&&S.clipShadows===!0&&Array.isArray(S.clippingPlanes)&&S.clippingPlanes.length!==0||S.displacementMap&&S.displacementScale!==0||S.alphaMap&&S.alphaTest>0||S.map&&S.alphaTest>0){let C=T.uuid,I=S.uuid,D=c[C];D===void 0&&(D={},c[C]=D);let z=D[I];z===void 0&&(z=T.clone(),D[I]=z,S.addEventListener("dispose",A)),T=z}return T.visible=S.visible,T.wireframe=S.wireframe,T.side=_===Mi?S.shadowSide!==null?S.shadowSide:S.side:S.shadowSide!==null?S.shadowSide:d[S.side],T.alphaMap=S.alphaMap,T.alphaTest=S.alphaTest,T.map=S.map,T.clipShadows=S.clipShadows,T.clippingPlanes=S.clippingPlanes,T.clipIntersection=S.clipIntersection,T.displacementMap=S.displacementMap,T.displacementScale=S.displacementScale,T.displacementBias=S.displacementBias,T.wireframeLinewidth=S.wireframeLinewidth,T.linewidth=S.linewidth,E.isPointLight===!0&&T.isMeshDistanceMaterial===!0&&(i.properties.get(T).light=E),T}function M(b,S,E,_,T){if(b.visible===!1)return;if(b.layers.test(S.layers)&&(b.isMesh||b.isLine||b.isPoints)&&(b.castShadow||b.receiveShadow&&T===Mi)&&(!b.frustumCulled||n.intersectsObject(b))){b.modelViewMatrix.multiplyMatrices(E.matrixWorldInverse,b.matrixWorld);let C=e.update(b),I=b.material;if(Array.isArray(I)){let D=C.groups;for(let z=0,j=D.length;z<j;z++){let ee=D[z],$=I[ee.materialIndex];if($&&$.visible){let W=x(b,$,_,T);b.onBeforeShadow(i,b,S,E,C,W,ee),i.renderBufferDirect(E,null,C,W,b,ee),b.onAfterShadow(i,b,S,E,C,W,ee)}}}else if(I.visible){let D=x(b,I,_,T);b.onBeforeShadow(i,b,S,E,C,D,null),i.renderBufferDirect(E,null,C,D,b,null),b.onAfterShadow(i,b,S,E,C,D,null)}}let w=b.children;for(let C=0,I=w.length;C<I;C++)M(w[C],S,E,_,T)}function A(b){b.target.removeEventListener("dispose",A);for(let S in c){let E=c[S],_=b.target.uuid;_ in E&&(E[_].dispose(),delete E[_])}}this.render=function(b,S,E){if(g.enabled===!1||g.autoUpdate===!1&&g.needsUpdate===!1||b.length===0)return;let _=i.getRenderTarget(),T=i.getActiveCubeFace(),w=i.getActiveMipmapLevel(),C=i.state;C.setBlending(0),C.buffers.color.setClear(1,1,1,1),C.buffers.depth.setTest(!0),C.setScissorTest(!1);let I=f!==Mi&&this.type===Mi,D=f===Mi&&this.type!==Mi;for(let z=0,j=b.length;z<j;z++){let ee=b[z],$=ee.shadow;if($===void 0){console.warn("THREE.WebGLShadowMap:",ee,"has no shadow.");continue}if($.autoUpdate===!1&&$.needsUpdate===!1)continue;r.copy($.mapSize);let W=$.getFrameExtents();if(r.multiply(W),s.copy($.mapSize),(r.x>h||r.y>h)&&(r.x>h&&(s.x=Math.floor(h/W.x),r.x=s.x*W.x,$.mapSize.x=s.x),r.y>h&&(s.y=Math.floor(h/W.y),r.y=s.y*W.y,$.mapSize.y=s.y)),$.map===null||I===!0||D===!0){let G=this.type!==Mi?{minFilter:Bt,magFilter:Bt}:{};$.map!==null&&$.map.dispose(),$.map=new ti(r.x,r.y,G),$.map.texture.name=ee.name+".shadowMap",$.camera.updateProjectionMatrix()}i.setRenderTarget($.map),i.clear();let ie=$.getViewportCount();for(let G=0;G<ie;G++){let Z=$.getViewport(G);a.set(s.x*Z.x,s.y*Z.y,s.x*Z.z,s.y*Z.w),C.viewport(a),$.updateMatrices(ee,G),n=$.getFrustum(),M(S,E,$.camera,ee,this.type)}$.isPointLightShadow!==!0&&this.type===Mi&&y($,E),$.needsUpdate=!1}f=this.type,g.needsUpdate=!1,i.setRenderTarget(_,T,w)}}var Lf={0:1,2:6,4:7,3:5,1:0,6:2,7:4,5:3};function If(i){let e=new function(){let P=!1,H=new He,V=null,ne=new He(0,0,0,0);return{setMask:function(q){V===q||P||(i.colorMask(q,q,q,q),V=q)},setLocked:function(q){P=q},setClear:function(q,re,ce,se,de){de===!0&&(q*=se,re*=se,ce*=se),H.set(q,re,ce,se),ne.equals(H)===!1&&(i.clearColor(q,re,ce,se),ne.copy(H))},reset:function(){P=!1,V=null,ne.set(-1,0,0,0)}}},t=new function(){let P=!1,H=!1,V=null,ne=null,q=null;return{setReversed:function(re){H=re},setTest:function(re){re?te(i.DEPTH_TEST):oe(i.DEPTH_TEST)},setMask:function(re){V===re||P||(i.depthMask(re),V=re)},setFunc:function(re){if(H&&(re=Lf[re]),ne!==re){switch(re){case 0:i.depthFunc(i.NEVER);break;case 1:i.depthFunc(i.ALWAYS);break;case 2:i.depthFunc(i.LESS);break;case 3:default:i.depthFunc(i.LEQUAL);break;case 4:i.depthFunc(i.EQUAL);break;case 5:i.depthFunc(i.GEQUAL);break;case 6:i.depthFunc(i.GREATER);break;case 7:i.depthFunc(i.NOTEQUAL)}ne=re}},setLocked:function(re){P=re},setClear:function(re){q!==re&&(i.clearDepth(re),q=re)},reset:function(){P=!1,V=null,ne=null,q=null}}},n=new function(){let P=!1,H=null,V=null,ne=null,q=null,re=null,ce=null,se=null,de=null;return{setTest:function(me){P||(me?te(i.STENCIL_TEST):oe(i.STENCIL_TEST))},setMask:function(me){H===me||P||(i.stencilMask(me),H=me)},setFunc:function(me,ge,Ce){V===me&&ne===ge&&q===Ce||(i.stencilFunc(me,ge,Ce),V=me,ne=ge,q=Ce)},setOp:function(me,ge,Ce){re===me&&ce===ge&&se===Ce||(i.stencilOp(me,ge,Ce),re=me,ce=ge,se=Ce)},setLocked:function(me){P=me},setClear:function(me){de!==me&&(i.clearStencil(me),de=me)},reset:function(){P=!1,H=null,V=null,ne=null,q=null,re=null,ce=null,se=null,de=null}}},r=new WeakMap,s=new WeakMap,a={},o={},l=new WeakMap,c=[],h=null,d=!1,u=null,p=null,m=null,v=null,g=null,f=null,y=null,x=new we(0,0,0),M=0,A=!1,b=null,S=null,E=null,_=null,T=null,w=i.getParameter(i.MAX_COMBINED_TEXTURE_IMAGE_UNITS),C=!1,I=0,D=i.getParameter(i.VERSION);D.indexOf("WebGL")!==-1?(I=parseFloat(/^WebGL (\d)/.exec(D)[1]),C=I>=1):D.indexOf("OpenGL ES")!==-1&&(I=parseFloat(/^OpenGL ES (\d)/.exec(D)[1]),C=I>=2);let z=null,j={},ee=i.getParameter(i.SCISSOR_BOX),$=i.getParameter(i.VIEWPORT),W=new He().fromArray(ee),ie=new He().fromArray($);function G(P,H,V,ne){let q=new Uint8Array(4),re=i.createTexture();i.bindTexture(P,re),i.texParameteri(P,i.TEXTURE_MIN_FILTER,i.NEAREST),i.texParameteri(P,i.TEXTURE_MAG_FILTER,i.NEAREST);for(let ce=0;ce<V;ce++)P===i.TEXTURE_3D||P===i.TEXTURE_2D_ARRAY?i.texImage3D(H,0,i.RGBA,1,1,ne,0,i.RGBA,i.UNSIGNED_BYTE,q):i.texImage2D(H+ce,0,i.RGBA,1,1,0,i.RGBA,i.UNSIGNED_BYTE,q);return re}let Z={};function te(P){a[P]!==!0&&(i.enable(P),a[P]=!0)}function oe(P){a[P]!==!1&&(i.disable(P),a[P]=!1)}Z[i.TEXTURE_2D]=G(i.TEXTURE_2D,i.TEXTURE_2D,1),Z[i.TEXTURE_CUBE_MAP]=G(i.TEXTURE_CUBE_MAP,i.TEXTURE_CUBE_MAP_POSITIVE_X,6),Z[i.TEXTURE_2D_ARRAY]=G(i.TEXTURE_2D_ARRAY,i.TEXTURE_2D_ARRAY,1,1),Z[i.TEXTURE_3D]=G(i.TEXTURE_3D,i.TEXTURE_3D,1,1),e.setClear(0,0,0,1),t.setClear(1),n.setClear(0),te(i.DEPTH_TEST),t.setFunc(3),Y(!1),F(1),te(i.CULL_FACE),B(0);let N={[ln]:i.FUNC_ADD,101:i.FUNC_SUBTRACT,102:i.FUNC_REVERSE_SUBTRACT};N[103]=i.MIN,N[104]=i.MAX;let R={200:i.ZERO,201:i.ONE,202:i.SRC_COLOR,[Po]:i.SRC_ALPHA,210:i.SRC_ALPHA_SATURATE,208:i.DST_COLOR,206:i.DST_ALPHA,203:i.ONE_MINUS_SRC_COLOR,[Lo]:i.ONE_MINUS_SRC_ALPHA,209:i.ONE_MINUS_DST_COLOR,207:i.ONE_MINUS_DST_ALPHA,211:i.CONSTANT_COLOR,212:i.ONE_MINUS_CONSTANT_COLOR,213:i.CONSTANT_ALPHA,214:i.ONE_MINUS_CONSTANT_ALPHA};function B(P,H,V,ne,q,re,ce,se,de,me){if(P!==0){if(d===!1&&(te(i.BLEND),d=!0),P===5)q=q||H,re=re||V,ce=ce||ne,H===p&&q===g||(i.blendEquationSeparate(N[H],N[q]),p=H,g=q),V===m&&ne===v&&re===f&&ce===y||(i.blendFuncSeparate(R[V],R[ne],R[re],R[ce]),m=V,v=ne,f=re,y=ce),se.equals(x)!==!1&&de===M||(i.blendColor(se.r,se.g,se.b,de),x.copy(se),M=de),u=P,A=!1;else if(P!==u||me!==A){if(p===ln&&g===ln||(i.blendEquation(i.FUNC_ADD),p=ln,g=ln),me)switch(P){case 1:i.blendFuncSeparate(i.ONE,i.ONE_MINUS_SRC_ALPHA,i.ONE,i.ONE_MINUS_SRC_ALPHA);break;case 2:i.blendFunc(i.ONE,i.ONE);break;case 3:i.blendFuncSeparate(i.ZERO,i.ONE_MINUS_SRC_COLOR,i.ZERO,i.ONE);break;case 4:i.blendFuncSeparate(i.ZERO,i.SRC_COLOR,i.ZERO,i.SRC_ALPHA);break;default:console.error("THREE.WebGLState: Invalid blending: ",P)}else switch(P){case 1:i.blendFuncSeparate(i.SRC_ALPHA,i.ONE_MINUS_SRC_ALPHA,i.ONE,i.ONE_MINUS_SRC_ALPHA);break;case 2:i.blendFunc(i.SRC_ALPHA,i.ONE);break;case 3:i.blendFuncSeparate(i.ZERO,i.ONE_MINUS_SRC_COLOR,i.ZERO,i.ONE);break;case 4:i.blendFunc(i.ZERO,i.SRC_COLOR);break;default:console.error("THREE.WebGLState: Invalid blending: ",P)}m=null,v=null,f=null,y=null,x.set(0,0,0),M=0,u=P,A=me}}else d===!0&&(oe(i.BLEND),d=!1)}function Y(P){b!==P&&(P?i.frontFace(i.CW):i.frontFace(i.CCW),b=P)}function F(P){P!==0?(te(i.CULL_FACE),P!==S&&(P===1?i.cullFace(i.BACK):P===2?i.cullFace(i.FRONT):i.cullFace(i.FRONT_AND_BACK))):oe(i.CULL_FACE),S=P}function k(P,H,V){P?(te(i.POLYGON_OFFSET_FILL),_===H&&T===V||(i.polygonOffset(H,V),_=H,T=V)):oe(i.POLYGON_OFFSET_FILL)}return{buffers:{color:e,depth:t,stencil:n},enable:te,disable:oe,bindFramebuffer:function(P,H){return o[P]!==H&&(i.bindFramebuffer(P,H),o[P]=H,P===i.DRAW_FRAMEBUFFER&&(o[i.FRAMEBUFFER]=H),P===i.FRAMEBUFFER&&(o[i.DRAW_FRAMEBUFFER]=H),!0)},drawBuffers:function(P,H){let V=c,ne=!1;if(P){V=l.get(H),V===void 0&&(V=[],l.set(H,V));let q=P.textures;if(V.length!==q.length||V[0]!==i.COLOR_ATTACHMENT0){for(let re=0,ce=q.length;re<ce;re++)V[re]=i.COLOR_ATTACHMENT0+re;V.length=q.length,ne=!0}}else V[0]!==i.BACK&&(V[0]=i.BACK,ne=!0);ne&&i.drawBuffers(V)},useProgram:function(P){return h!==P&&(i.useProgram(P),h=P,!0)},setBlending:B,setMaterial:function(P,H){P.side===2?oe(i.CULL_FACE):te(i.CULL_FACE);let V=P.side===Tt;H&&(V=!V),Y(V),P.blending===1&&P.transparent===!1?B(0):B(P.blending,P.blendEquation,P.blendSrc,P.blendDst,P.blendEquationAlpha,P.blendSrcAlpha,P.blendDstAlpha,P.blendColor,P.blendAlpha,P.premultipliedAlpha),t.setFunc(P.depthFunc),t.setTest(P.depthTest),t.setMask(P.depthWrite),e.setMask(P.colorWrite);let ne=P.stencilWrite;n.setTest(ne),ne&&(n.setMask(P.stencilWriteMask),n.setFunc(P.stencilFunc,P.stencilRef,P.stencilFuncMask),n.setOp(P.stencilFail,P.stencilZFail,P.stencilZPass)),k(P.polygonOffset,P.polygonOffsetFactor,P.polygonOffsetUnits),P.alphaToCoverage===!0?te(i.SAMPLE_ALPHA_TO_COVERAGE):oe(i.SAMPLE_ALPHA_TO_COVERAGE)},setFlipSided:Y,setCullFace:F,setLineWidth:function(P){P!==E&&(C&&i.lineWidth(P),E=P)},setPolygonOffset:k,setScissorTest:function(P){P?te(i.SCISSOR_TEST):oe(i.SCISSOR_TEST)},activeTexture:function(P){P===void 0&&(P=i.TEXTURE0+w-1),z!==P&&(i.activeTexture(P),z=P)},bindTexture:function(P,H,V){V===void 0&&(V=z===null?i.TEXTURE0+w-1:z);let ne=j[V];ne===void 0&&(ne={type:void 0,texture:void 0},j[V]=ne),ne.type===P&&ne.texture===H||(z!==V&&(i.activeTexture(V),z=V),i.bindTexture(P,H||Z[P]),ne.type=P,ne.texture=H)},unbindTexture:function(){let P=j[z];P!==void 0&&P.type!==void 0&&(i.bindTexture(P.type,null),P.type=void 0,P.texture=void 0)},compressedTexImage2D:function(){try{i.compressedTexImage2D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},compressedTexImage3D:function(){try{i.compressedTexImage3D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},texImage2D:function(){try{i.texImage2D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},texImage3D:function(){try{i.texImage3D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},updateUBOMapping:function(P,H){let V=s.get(H);V===void 0&&(V=new WeakMap,s.set(H,V));let ne=V.get(P);ne===void 0&&(ne=i.getUniformBlockIndex(H,P.name),V.set(P,ne))},uniformBlockBinding:function(P,H){let V=s.get(H).get(P);r.get(H)!==V&&(i.uniformBlockBinding(H,V,P.__bindingPointIndex),r.set(H,V))},texStorage2D:function(){try{i.texStorage2D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},texStorage3D:function(){try{i.texStorage3D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},texSubImage2D:function(){try{i.texSubImage2D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},texSubImage3D:function(){try{i.texSubImage3D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},compressedTexSubImage2D:function(){try{i.compressedTexSubImage2D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},compressedTexSubImage3D:function(){try{i.compressedTexSubImage3D.apply(i,arguments)}catch(P){console.error("THREE.WebGLState:",P)}},scissor:function(P){W.equals(P)===!1&&(i.scissor(P.x,P.y,P.z,P.w),W.copy(P))},viewport:function(P){ie.equals(P)===!1&&(i.viewport(P.x,P.y,P.z,P.w),ie.copy(P))},reset:function(){i.disable(i.BLEND),i.disable(i.CULL_FACE),i.disable(i.DEPTH_TEST),i.disable(i.POLYGON_OFFSET_FILL),i.disable(i.SCISSOR_TEST),i.disable(i.STENCIL_TEST),i.disable(i.SAMPLE_ALPHA_TO_COVERAGE),i.blendEquation(i.FUNC_ADD),i.blendFunc(i.ONE,i.ZERO),i.blendFuncSeparate(i.ONE,i.ZERO,i.ONE,i.ZERO),i.blendColor(0,0,0,0),i.colorMask(!0,!0,!0,!0),i.clearColor(0,0,0,0),i.depthMask(!0),i.depthFunc(i.LESS),i.clearDepth(1),i.stencilMask(4294967295),i.stencilFunc(i.ALWAYS,0,4294967295),i.stencilOp(i.KEEP,i.KEEP,i.KEEP),i.clearStencil(0),i.cullFace(i.BACK),i.frontFace(i.CCW),i.polygonOffset(0,0),i.activeTexture(i.TEXTURE0),i.bindFramebuffer(i.FRAMEBUFFER,null),i.bindFramebuffer(i.DRAW_FRAMEBUFFER,null),i.bindFramebuffer(i.READ_FRAMEBUFFER,null),i.useProgram(null),i.lineWidth(1),i.scissor(0,0,i.canvas.width,i.canvas.height),i.viewport(0,0,i.canvas.width,i.canvas.height),a={},z=null,j={},o={},l=new WeakMap,c=[],h=null,d=!1,u=null,p=null,m=null,v=null,g=null,f=null,y=null,x=new we(0,0,0),M=0,A=!1,b=null,S=null,E=null,_=null,T=null,W.set(0,0,i.canvas.width,i.canvas.height),ie.set(0,0,i.canvas.width,i.canvas.height),e.reset(),t.reset(),n.reset()}}}function Jh(i,e,t,n){let r=function(s){switch(s){case Si:case fu:return{byteLength:1,components:1};case Rr:case mu:case vn:return{byteLength:2,components:1};case lc:case cc:return{byteLength:2,components:4};case wi:case oc:case Qt:return{byteLength:4,components:1};case gu:return{byteLength:4,components:3}}throw new Error(`Unknown texture type ${s}.`)}(n);switch(t){case vu:case xu:return i*e;case _u:return i*e*2;case Mu:case hc:return i*e/r.components*r.byteLength;case bu:case uc:return i*e*2/r.components*r.byteLength;case yu:return i*e*3/r.components*r.byteLength;case It:case dc:return i*e*4/r.components*r.byteLength;case Ls:case Is:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*8;case Us:case Ds:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case Oo:case Bo:return Math.max(i,16)*Math.max(e,8)/4;case No:case Fo:return Math.max(i,8)*Math.max(e,8)/2;case zo:case ko:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*8;case Vo:case Ho:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case Go:return Math.floor((i+4)/5)*Math.floor((e+3)/4)*16;case Wo:return Math.floor((i+4)/5)*Math.floor((e+4)/5)*16;case jo:return Math.floor((i+5)/6)*Math.floor((e+4)/5)*16;case Xo:return Math.floor((i+5)/6)*Math.floor((e+5)/6)*16;case qo:return Math.floor((i+7)/8)*Math.floor((e+4)/5)*16;case Yo:return Math.floor((i+7)/8)*Math.floor((e+5)/6)*16;case Zo:return Math.floor((i+7)/8)*Math.floor((e+7)/8)*16;case Ko:return Math.floor((i+9)/10)*Math.floor((e+4)/5)*16;case Jo:return Math.floor((i+9)/10)*Math.floor((e+5)/6)*16;case $o:return Math.floor((i+9)/10)*Math.floor((e+7)/8)*16;case Qo:return Math.floor((i+9)/10)*Math.floor((e+9)/10)*16;case el:return Math.floor((i+11)/12)*Math.floor((e+9)/10)*16;case tl:return Math.floor((i+11)/12)*Math.floor((e+11)/12)*16;case Ns:case il:case nl:return Math.ceil(i/4)*Math.ceil(e/4)*16;case Su:case rl:return Math.ceil(i/4)*Math.ceil(e/4)*8;case sl:case al:return Math.ceil(i/4)*Math.ceil(e/4)*16}throw new Error(`Unable to determine texture byte length for ${t} format.`)}function Uf(i,e,t,n,r,s,a){let o=e.has("WEBGL_multisampled_render_to_texture")?e.get("WEBGL_multisampled_render_to_texture"):null,l=typeof navigator<"u"&&/OculusBrowser/g.test(navigator.userAgent),c=new le,h=new WeakMap,d,u=new WeakMap,p=!1;try{p=typeof OffscreenCanvas<"u"&&new OffscreenCanvas(1,1).getContext("2d")!==null}catch{}function m(N,R){return p?new OffscreenCanvas(N,R):Gs("canvas")}function v(N,R,B){let Y=1,F=oe(N);if((F.width>B||F.height>B)&&(Y=B/Math.max(F.width,F.height)),Y<1){if(typeof HTMLImageElement<"u"&&N instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&N instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&N instanceof ImageBitmap||typeof VideoFrame<"u"&&N instanceof VideoFrame){let k=Math.floor(Y*F.width),P=Math.floor(Y*F.height);d===void 0&&(d=m(k,P));let H=R?m(k,P):d;return H.width=k,H.height=P,H.getContext("2d").drawImage(N,0,0,k,P),console.warn("THREE.WebGLRenderer: Texture has been resized from ("+F.width+"x"+F.height+") to ("+k+"x"+P+")."),H}return"data"in N&&console.warn("THREE.WebGLRenderer: Image in DataTexture is too big ("+F.width+"x"+F.height+")."),N}return N}function g(N){return N.generateMipmaps&&N.minFilter!==Bt&&N.minFilter!==Lt}function f(N){i.generateMipmap(N)}function y(N,R,B,Y,F=!1){if(N!==null){if(i[N]!==void 0)return i[N];console.warn("THREE.WebGLRenderer: Attempt to use non-existing WebGL internal format '"+N+"'")}let k=R;if(R===i.RED&&(B===i.FLOAT&&(k=i.R32F),B===i.HALF_FLOAT&&(k=i.R16F),B===i.UNSIGNED_BYTE&&(k=i.R8)),R===i.RED_INTEGER&&(B===i.UNSIGNED_BYTE&&(k=i.R8UI),B===i.UNSIGNED_SHORT&&(k=i.R16UI),B===i.UNSIGNED_INT&&(k=i.R32UI),B===i.BYTE&&(k=i.R8I),B===i.SHORT&&(k=i.R16I),B===i.INT&&(k=i.R32I)),R===i.RG&&(B===i.FLOAT&&(k=i.RG32F),B===i.HALF_FLOAT&&(k=i.RG16F),B===i.UNSIGNED_BYTE&&(k=i.RG8)),R===i.RG_INTEGER&&(B===i.UNSIGNED_BYTE&&(k=i.RG8UI),B===i.UNSIGNED_SHORT&&(k=i.RG16UI),B===i.UNSIGNED_INT&&(k=i.RG32UI),B===i.BYTE&&(k=i.RG8I),B===i.SHORT&&(k=i.RG16I),B===i.INT&&(k=i.RG32I)),R===i.RGB_INTEGER&&(B===i.UNSIGNED_BYTE&&(k=i.RGB8UI),B===i.UNSIGNED_SHORT&&(k=i.RGB16UI),B===i.UNSIGNED_INT&&(k=i.RGB32UI),B===i.BYTE&&(k=i.RGB8I),B===i.SHORT&&(k=i.RGB16I),B===i.INT&&(k=i.RGB32I)),R===i.RGBA_INTEGER&&(B===i.UNSIGNED_BYTE&&(k=i.RGBA8UI),B===i.UNSIGNED_SHORT&&(k=i.RGBA16UI),B===i.UNSIGNED_INT&&(k=i.RGBA32UI),B===i.BYTE&&(k=i.RGBA8I),B===i.SHORT&&(k=i.RGBA16I),B===i.INT&&(k=i.RGBA32I)),R===i.RGB&&B===i.UNSIGNED_INT_5_9_9_9_REV&&(k=i.RGB9_E5),R===i.RGBA){let P=F?zs:Ge.getTransfer(Y);B===i.FLOAT&&(k=i.RGBA32F),B===i.HALF_FLOAT&&(k=i.RGBA16F),B===i.UNSIGNED_BYTE&&(k=P===Ze?i.SRGB8_ALPHA8:i.RGBA8),B===i.UNSIGNED_SHORT_4_4_4_4&&(k=i.RGBA4),B===i.UNSIGNED_SHORT_5_5_5_1&&(k=i.RGB5_A1)}return k!==i.R16F&&k!==i.R32F&&k!==i.RG16F&&k!==i.RG32F&&k!==i.RGBA16F&&k!==i.RGBA32F||e.get("EXT_color_buffer_float"),k}function x(N,R){let B;return N?R===null||R===wi||R===Xn?B=i.DEPTH24_STENCIL8:R===Qt?B=i.DEPTH32F_STENCIL8:R===Rr&&(B=i.DEPTH24_STENCIL8,console.warn("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")):R===null||R===wi||R===Xn?B=i.DEPTH_COMPONENT24:R===Qt?B=i.DEPTH_COMPONENT32F:R===Rr&&(B=i.DEPTH_COMPONENT16),B}function M(N,R){return g(N)===!0||N.isFramebufferTexture&&N.minFilter!==Bt&&N.minFilter!==Lt?Math.log2(Math.max(R.width,R.height))+1:N.mipmaps!==void 0&&N.mipmaps.length>0?N.mipmaps.length:N.isCompressedTexture&&Array.isArray(N.image)?R.mipmaps.length:1}function A(N){let R=N.target;R.removeEventListener("dispose",A),function(B){let Y=n.get(B);if(Y.__webglInit===void 0)return;let F=B.source,k=u.get(F);if(k){let P=k[Y.__cacheKey];P.usedTimes--,P.usedTimes===0&&S(B),Object.keys(k).length===0&&u.delete(F)}n.remove(B)}(R),R.isVideoTexture&&h.delete(R)}function b(N){let R=N.target;R.removeEventListener("dispose",b),function(B){let Y=n.get(B);if(B.depthTexture&&B.depthTexture.dispose(),B.isWebGLCubeRenderTarget)for(let k=0;k<6;k++){if(Array.isArray(Y.__webglFramebuffer[k]))for(let P=0;P<Y.__webglFramebuffer[k].length;P++)i.deleteFramebuffer(Y.__webglFramebuffer[k][P]);else i.deleteFramebuffer(Y.__webglFramebuffer[k]);Y.__webglDepthbuffer&&i.deleteRenderbuffer(Y.__webglDepthbuffer[k])}else{if(Array.isArray(Y.__webglFramebuffer))for(let k=0;k<Y.__webglFramebuffer.length;k++)i.deleteFramebuffer(Y.__webglFramebuffer[k]);else i.deleteFramebuffer(Y.__webglFramebuffer);if(Y.__webglDepthbuffer&&i.deleteRenderbuffer(Y.__webglDepthbuffer),Y.__webglMultisampledFramebuffer&&i.deleteFramebuffer(Y.__webglMultisampledFramebuffer),Y.__webglColorRenderbuffer)for(let k=0;k<Y.__webglColorRenderbuffer.length;k++)Y.__webglColorRenderbuffer[k]&&i.deleteRenderbuffer(Y.__webglColorRenderbuffer[k]);Y.__webglDepthRenderbuffer&&i.deleteRenderbuffer(Y.__webglDepthRenderbuffer)}let F=B.textures;for(let k=0,P=F.length;k<P;k++){let H=n.get(F[k]);H.__webglTexture&&(i.deleteTexture(H.__webglTexture),a.memory.textures--),n.remove(F[k])}n.remove(B)}(R)}function S(N){let R=n.get(N);i.deleteTexture(R.__webglTexture);let B=N.source;delete u.get(B)[R.__cacheKey],a.memory.textures--}let E=0;function _(N,R){let B=n.get(N);if(N.isVideoTexture&&function(Y){let F=a.render.frame;h.get(Y)!==F&&(h.set(Y,F),Y.update())}(N),N.isRenderTargetTexture===!1&&N.version>0&&B.__version!==N.version){let Y=N.image;if(Y===null)console.warn("THREE.WebGLRenderer: Texture marked for update but no image data found.");else{if(Y.complete!==!1)return void z(B,N,R);console.warn("THREE.WebGLRenderer: Texture marked for update but image is incomplete")}}t.bindTexture(i.TEXTURE_2D,B.__webglTexture,i.TEXTURE0+R)}let T={[Uo]:i.REPEAT,[Cr]:i.CLAMP_TO_EDGE,[Do]:i.MIRRORED_REPEAT},w={[Bt]:i.NEAREST,[Gd]:i.NEAREST_MIPMAP_NEAREST,[ts]:i.NEAREST_MIPMAP_LINEAR,[Lt]:i.LINEAR,[ja]:i.LINEAR_MIPMAP_NEAREST,[kn]:i.LINEAR_MIPMAP_LINEAR},C={512:i.NEVER,519:i.ALWAYS,513:i.LESS,[wu]:i.LEQUAL,514:i.EQUAL,518:i.GEQUAL,516:i.GREATER,517:i.NOTEQUAL};function I(N,R){if(R.type!==Qt||e.has("OES_texture_float_linear")!==!1||R.magFilter!==Lt&&R.magFilter!==ja&&R.magFilter!==ts&&R.magFilter!==kn&&R.minFilter!==Lt&&R.minFilter!==ja&&R.minFilter!==ts&&R.minFilter!==kn||console.warn("THREE.WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device."),i.texParameteri(N,i.TEXTURE_WRAP_S,T[R.wrapS]),i.texParameteri(N,i.TEXTURE_WRAP_T,T[R.wrapT]),N!==i.TEXTURE_3D&&N!==i.TEXTURE_2D_ARRAY||i.texParameteri(N,i.TEXTURE_WRAP_R,T[R.wrapR]),i.texParameteri(N,i.TEXTURE_MAG_FILTER,w[R.magFilter]),i.texParameteri(N,i.TEXTURE_MIN_FILTER,w[R.minFilter]),R.compareFunction&&(i.texParameteri(N,i.TEXTURE_COMPARE_MODE,i.COMPARE_REF_TO_TEXTURE),i.texParameteri(N,i.TEXTURE_COMPARE_FUNC,C[R.compareFunction])),e.has("EXT_texture_filter_anisotropic")===!0){if(R.magFilter===Bt||R.minFilter!==ts&&R.minFilter!==kn||R.type===Qt&&e.has("OES_texture_float_linear")===!1)return;if(R.anisotropy>1||n.get(R).__currentAnisotropy){let B=e.get("EXT_texture_filter_anisotropic");i.texParameterf(N,B.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(R.anisotropy,r.getMaxAnisotropy())),n.get(R).__currentAnisotropy=R.anisotropy}}}function D(N,R){let B=!1;N.__webglInit===void 0&&(N.__webglInit=!0,R.addEventListener("dispose",A));let Y=R.source,F=u.get(Y);F===void 0&&(F={},u.set(Y,F));let k=function(P){let H=[];return H.push(P.wrapS),H.push(P.wrapT),H.push(P.wrapR||0),H.push(P.magFilter),H.push(P.minFilter),H.push(P.anisotropy),H.push(P.internalFormat),H.push(P.format),H.push(P.type),H.push(P.generateMipmaps),H.push(P.premultiplyAlpha),H.push(P.flipY),H.push(P.unpackAlignment),H.push(P.colorSpace),H.join()}(R);if(k!==N.__cacheKey){F[k]===void 0&&(F[k]={texture:i.createTexture(),usedTimes:0},a.memory.textures++,B=!0),F[k].usedTimes++;let P=F[N.__cacheKey];P!==void 0&&(F[N.__cacheKey].usedTimes--,P.usedTimes===0&&S(R)),N.__cacheKey=k,N.__webglTexture=F[k].texture}return B}function z(N,R,B){let Y=i.TEXTURE_2D;(R.isDataArrayTexture||R.isCompressedArrayTexture)&&(Y=i.TEXTURE_2D_ARRAY),R.isData3DTexture&&(Y=i.TEXTURE_3D);let F=D(N,R),k=R.source;t.bindTexture(Y,N.__webglTexture,i.TEXTURE0+B);let P=n.get(k);if(k.version!==P.__version||F===!0){t.activeTexture(i.TEXTURE0+B);let H=Ge.getPrimaries(Ge.workingColorSpace),V=R.colorSpace===zn?null:Ge.getPrimaries(R.colorSpace),ne=R.colorSpace===zn||H===V?i.NONE:i.BROWSER_DEFAULT_WEBGL;i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,R.flipY),i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,R.premultiplyAlpha),i.pixelStorei(i.UNPACK_ALIGNMENT,R.unpackAlignment),i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,ne);let q=v(R.image,!1,r.maxTextureSize);q=te(R,q);let re=s.convert(R.format,R.colorSpace),ce=s.convert(R.type),se,de=y(R.internalFormat,re,ce,R.colorSpace,R.isVideoTexture);I(Y,R);let me=R.mipmaps,ge=R.isVideoTexture!==!0,Ce=P.__version===void 0||F===!0,Ne=k.dataReady,De=M(R,q);if(R.isDepthTexture)de=x(R.format===qn,R.type),Ce&&(ge?t.texStorage2D(i.TEXTURE_2D,1,de,q.width,q.height):t.texImage2D(i.TEXTURE_2D,0,de,q.width,q.height,0,re,ce,null));else if(R.isDataTexture)if(me.length>0){ge&&Ce&&t.texStorage2D(i.TEXTURE_2D,De,de,me[0].width,me[0].height);for(let _e=0,ze=me.length;_e<ze;_e++)se=me[_e],ge?Ne&&t.texSubImage2D(i.TEXTURE_2D,_e,0,0,se.width,se.height,re,ce,se.data):t.texImage2D(i.TEXTURE_2D,_e,de,se.width,se.height,0,re,ce,se.data);R.generateMipmaps=!1}else ge?(Ce&&t.texStorage2D(i.TEXTURE_2D,De,de,q.width,q.height),Ne&&t.texSubImage2D(i.TEXTURE_2D,0,0,0,q.width,q.height,re,ce,q.data)):t.texImage2D(i.TEXTURE_2D,0,de,q.width,q.height,0,re,ce,q.data);else if(R.isCompressedTexture)if(R.isCompressedArrayTexture){ge&&Ce&&t.texStorage3D(i.TEXTURE_2D_ARRAY,De,de,me[0].width,me[0].height,q.depth);for(let _e=0,ze=me.length;_e<ze;_e++)if(se=me[_e],R.format!==It)if(re!==null)if(ge){if(Ne)if(R.layerUpdates.size>0){let We=Jh(se.width,se.height,R.format,R.type);for(let $e of R.layerUpdates){let ye=se.data.subarray($e*We/se.data.BYTES_PER_ELEMENT,($e+1)*We/se.data.BYTES_PER_ELEMENT);t.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY,_e,0,0,$e,se.width,se.height,1,re,ye,0,0)}R.clearLayerUpdates()}else t.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY,_e,0,0,0,se.width,se.height,q.depth,re,se.data,0,0)}else t.compressedTexImage3D(i.TEXTURE_2D_ARRAY,_e,de,se.width,se.height,q.depth,0,se.data,0,0);else console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");else ge?Ne&&t.texSubImage3D(i.TEXTURE_2D_ARRAY,_e,0,0,0,se.width,se.height,q.depth,re,ce,se.data):t.texImage3D(i.TEXTURE_2D_ARRAY,_e,de,se.width,se.height,q.depth,0,re,ce,se.data)}else{ge&&Ce&&t.texStorage2D(i.TEXTURE_2D,De,de,me[0].width,me[0].height);for(let _e=0,ze=me.length;_e<ze;_e++)se=me[_e],R.format!==It?re!==null?ge?Ne&&t.compressedTexSubImage2D(i.TEXTURE_2D,_e,0,0,se.width,se.height,re,se.data):t.compressedTexImage2D(i.TEXTURE_2D,_e,de,se.width,se.height,0,se.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()"):ge?Ne&&t.texSubImage2D(i.TEXTURE_2D,_e,0,0,se.width,se.height,re,ce,se.data):t.texImage2D(i.TEXTURE_2D,_e,de,se.width,se.height,0,re,ce,se.data)}else if(R.isDataArrayTexture)if(ge){if(Ce&&t.texStorage3D(i.TEXTURE_2D_ARRAY,De,de,q.width,q.height,q.depth),Ne)if(R.layerUpdates.size>0){let _e=Jh(q.width,q.height,R.format,R.type);for(let ze of R.layerUpdates){let We=q.data.subarray(ze*_e/q.data.BYTES_PER_ELEMENT,(ze+1)*_e/q.data.BYTES_PER_ELEMENT);t.texSubImage3D(i.TEXTURE_2D_ARRAY,0,0,0,ze,q.width,q.height,1,re,ce,We)}R.clearLayerUpdates()}else t.texSubImage3D(i.TEXTURE_2D_ARRAY,0,0,0,0,q.width,q.height,q.depth,re,ce,q.data)}else t.texImage3D(i.TEXTURE_2D_ARRAY,0,de,q.width,q.height,q.depth,0,re,ce,q.data);else if(R.isData3DTexture)ge?(Ce&&t.texStorage3D(i.TEXTURE_3D,De,de,q.width,q.height,q.depth),Ne&&t.texSubImage3D(i.TEXTURE_3D,0,0,0,0,q.width,q.height,q.depth,re,ce,q.data)):t.texImage3D(i.TEXTURE_3D,0,de,q.width,q.height,q.depth,0,re,ce,q.data);else if(R.isFramebufferTexture){if(Ce)if(ge)t.texStorage2D(i.TEXTURE_2D,De,de,q.width,q.height);else{let _e=q.width,ze=q.height;for(let We=0;We<De;We++)t.texImage2D(i.TEXTURE_2D,We,de,_e,ze,0,re,ce,null),_e>>=1,ze>>=1}}else if(me.length>0){if(ge&&Ce){let _e=oe(me[0]);t.texStorage2D(i.TEXTURE_2D,De,de,_e.width,_e.height)}for(let _e=0,ze=me.length;_e<ze;_e++)se=me[_e],ge?Ne&&t.texSubImage2D(i.TEXTURE_2D,_e,0,0,re,ce,se):t.texImage2D(i.TEXTURE_2D,_e,de,re,ce,se);R.generateMipmaps=!1}else if(ge){if(Ce){let _e=oe(q);t.texStorage2D(i.TEXTURE_2D,De,de,_e.width,_e.height)}Ne&&t.texSubImage2D(i.TEXTURE_2D,0,0,0,re,ce,q)}else t.texImage2D(i.TEXTURE_2D,0,de,re,ce,q);g(R)&&f(Y),P.__version=k.version,R.onUpdate&&R.onUpdate(R)}N.__version=R.version}function j(N,R,B,Y,F,k){let P=s.convert(B.format,B.colorSpace),H=s.convert(B.type),V=y(B.internalFormat,P,H,B.colorSpace);if(!n.get(R).__hasExternalTextures){let ne=Math.max(1,R.width>>k),q=Math.max(1,R.height>>k);F===i.TEXTURE_3D||F===i.TEXTURE_2D_ARRAY?t.texImage3D(F,k,V,ne,q,R.depth,0,P,H,null):t.texImage2D(F,k,V,ne,q,0,P,H,null)}t.bindFramebuffer(i.FRAMEBUFFER,N),Z(R)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,Y,F,n.get(B).__webglTexture,0,G(R)):(F===i.TEXTURE_2D||F>=i.TEXTURE_CUBE_MAP_POSITIVE_X&&F<=i.TEXTURE_CUBE_MAP_NEGATIVE_Z)&&i.framebufferTexture2D(i.FRAMEBUFFER,Y,F,n.get(B).__webglTexture,k),t.bindFramebuffer(i.FRAMEBUFFER,null)}function ee(N,R,B){if(i.bindRenderbuffer(i.RENDERBUFFER,N),R.depthBuffer){let Y=R.depthTexture,F=Y&&Y.isDepthTexture?Y.type:null,k=x(R.stencilBuffer,F),P=R.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,H=G(R);Z(R)?o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER,H,k,R.width,R.height):B?i.renderbufferStorageMultisample(i.RENDERBUFFER,H,k,R.width,R.height):i.renderbufferStorage(i.RENDERBUFFER,k,R.width,R.height),i.framebufferRenderbuffer(i.FRAMEBUFFER,P,i.RENDERBUFFER,N)}else{let Y=R.textures;for(let F=0;F<Y.length;F++){let k=Y[F],P=s.convert(k.format,k.colorSpace),H=s.convert(k.type),V=y(k.internalFormat,P,H,k.colorSpace),ne=G(R);B&&Z(R)===!1?i.renderbufferStorageMultisample(i.RENDERBUFFER,ne,V,R.width,R.height):Z(R)?o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER,ne,V,R.width,R.height):i.renderbufferStorage(i.RENDERBUFFER,V,R.width,R.height)}}i.bindRenderbuffer(i.RENDERBUFFER,null)}function $(N){let R=n.get(N),B=N.isWebGLCubeRenderTarget===!0;if(R.__boundDepthTexture!==N.depthTexture){let Y=N.depthTexture;if(R.__depthDisposeCallback&&R.__depthDisposeCallback(),Y){let F=()=>{delete R.__boundDepthTexture,delete R.__depthDisposeCallback,Y.removeEventListener("dispose",F)};Y.addEventListener("dispose",F),R.__depthDisposeCallback=F}R.__boundDepthTexture=Y}if(N.depthTexture&&!R.__autoAllocateDepthBuffer){if(B)throw new Error("target.depthTexture not supported in Cube render targets");(function(Y,F){if(F&&F.isWebGLCubeRenderTarget)throw new Error("Depth Texture with cube render targets is not supported");if(t.bindFramebuffer(i.FRAMEBUFFER,Y),!F.depthTexture||!F.depthTexture.isDepthTexture)throw new Error("renderTarget.depthTexture must be an instance of THREE.DepthTexture");n.get(F.depthTexture).__webglTexture&&F.depthTexture.image.width===F.width&&F.depthTexture.image.height===F.height||(F.depthTexture.image.width=F.width,F.depthTexture.image.height=F.height,F.depthTexture.needsUpdate=!0),_(F.depthTexture,0);let k=n.get(F.depthTexture).__webglTexture,P=G(F);if(F.depthTexture.format===Pr)Z(F)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,i.DEPTH_ATTACHMENT,i.TEXTURE_2D,k,0,P):i.framebufferTexture2D(i.FRAMEBUFFER,i.DEPTH_ATTACHMENT,i.TEXTURE_2D,k,0);else{if(F.depthTexture.format!==qn)throw new Error("Unknown depthTexture format");Z(F)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,i.DEPTH_STENCIL_ATTACHMENT,i.TEXTURE_2D,k,0,P):i.framebufferTexture2D(i.FRAMEBUFFER,i.DEPTH_STENCIL_ATTACHMENT,i.TEXTURE_2D,k,0)}})(R.__webglFramebuffer,N)}else if(B){R.__webglDepthbuffer=[];for(let Y=0;Y<6;Y++)if(t.bindFramebuffer(i.FRAMEBUFFER,R.__webglFramebuffer[Y]),R.__webglDepthbuffer[Y]===void 0)R.__webglDepthbuffer[Y]=i.createRenderbuffer(),ee(R.__webglDepthbuffer[Y],N,!1);else{let F=N.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,k=R.__webglDepthbuffer[Y];i.bindRenderbuffer(i.RENDERBUFFER,k),i.framebufferRenderbuffer(i.FRAMEBUFFER,F,i.RENDERBUFFER,k)}}else if(t.bindFramebuffer(i.FRAMEBUFFER,R.__webglFramebuffer),R.__webglDepthbuffer===void 0)R.__webglDepthbuffer=i.createRenderbuffer(),ee(R.__webglDepthbuffer,N,!1);else{let Y=N.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,F=R.__webglDepthbuffer;i.bindRenderbuffer(i.RENDERBUFFER,F),i.framebufferRenderbuffer(i.FRAMEBUFFER,Y,i.RENDERBUFFER,F)}t.bindFramebuffer(i.FRAMEBUFFER,null)}let W=[],ie=[];function G(N){return Math.min(r.maxSamples,N.samples)}function Z(N){let R=n.get(N);return N.samples>0&&e.has("WEBGL_multisampled_render_to_texture")===!0&&R.__useRenderToTexture!==!1}function te(N,R){let B=N.colorSpace,Y=N.format,F=N.type;return N.isCompressedTexture===!0||N.isVideoTexture===!0||B!==Wi&&B!==zn&&(Ge.getTransfer(B)===Ze?Y===It&&F===Si||console.warn("THREE.WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType."):console.error("THREE.WebGLTextures: Unsupported texture color space:",B)),R}function oe(N){return typeof HTMLImageElement<"u"&&N instanceof HTMLImageElement?(c.width=N.naturalWidth||N.width,c.height=N.naturalHeight||N.height):typeof VideoFrame<"u"&&N instanceof VideoFrame?(c.width=N.displayWidth,c.height=N.displayHeight):(c.width=N.width,c.height=N.height),c}this.allocateTextureUnit=function(){let N=E;return N>=r.maxTextures&&console.warn("THREE.WebGLTextures: Trying to use "+N+" texture units while this GPU supports only "+r.maxTextures),E+=1,N},this.resetTextureUnits=function(){E=0},this.setTexture2D=_,this.setTexture2DArray=function(N,R){let B=n.get(N);N.version>0&&B.__version!==N.version?z(B,N,R):t.bindTexture(i.TEXTURE_2D_ARRAY,B.__webglTexture,i.TEXTURE0+R)},this.setTexture3D=function(N,R){let B=n.get(N);N.version>0&&B.__version!==N.version?z(B,N,R):t.bindTexture(i.TEXTURE_3D,B.__webglTexture,i.TEXTURE0+R)},this.setTextureCube=function(N,R){let B=n.get(N);N.version>0&&B.__version!==N.version?function(Y,F,k){if(F.image.length!==6)return;let P=D(Y,F),H=F.source;t.bindTexture(i.TEXTURE_CUBE_MAP,Y.__webglTexture,i.TEXTURE0+k);let V=n.get(H);if(H.version!==V.__version||P===!0){t.activeTexture(i.TEXTURE0+k);let ne=Ge.getPrimaries(Ge.workingColorSpace),q=F.colorSpace===zn?null:Ge.getPrimaries(F.colorSpace),re=F.colorSpace===zn||ne===q?i.NONE:i.BROWSER_DEFAULT_WEBGL;i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,F.flipY),i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,F.premultiplyAlpha),i.pixelStorei(i.UNPACK_ALIGNMENT,F.unpackAlignment),i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,re);let ce=F.isCompressedTexture||F.image[0].isCompressedTexture,se=F.image[0]&&F.image[0].isDataTexture,de=[];for(let ye=0;ye<6;ye++)de[ye]=ce||se?se?F.image[ye].image:F.image[ye]:v(F.image[ye],!0,r.maxCubemapSize),de[ye]=te(F,de[ye]);let me=de[0],ge=s.convert(F.format,F.colorSpace),Ce=s.convert(F.type),Ne=y(F.internalFormat,ge,Ce,F.colorSpace),De=F.isVideoTexture!==!0,_e=V.__version===void 0||P===!0,ze=H.dataReady,We,$e=M(F,me);if(I(i.TEXTURE_CUBE_MAP,F),ce){De&&_e&&t.texStorage2D(i.TEXTURE_CUBE_MAP,$e,Ne,me.width,me.height);for(let ye=0;ye<6;ye++){We=de[ye].mipmaps;for(let Oe=0;Oe<We.length;Oe++){let je=We[Oe];F.format!==It?ge!==null?De?ze&&t.compressedTexSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe,0,0,je.width,je.height,ge,je.data):t.compressedTexImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe,Ne,je.width,je.height,0,je.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()"):De?ze&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe,0,0,je.width,je.height,ge,Ce,je.data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe,Ne,je.width,je.height,0,ge,Ce,je.data)}}}else{if(We=F.mipmaps,De&&_e){We.length>0&&$e++;let ye=oe(de[0]);t.texStorage2D(i.TEXTURE_CUBE_MAP,$e,Ne,ye.width,ye.height)}for(let ye=0;ye<6;ye++)if(se){De?ze&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,0,0,0,de[ye].width,de[ye].height,ge,Ce,de[ye].data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,0,Ne,de[ye].width,de[ye].height,0,ge,Ce,de[ye].data);for(let Oe=0;Oe<We.length;Oe++){let je=We[Oe].image[ye].image;De?ze&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe+1,0,0,je.width,je.height,ge,Ce,je.data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe+1,Ne,je.width,je.height,0,ge,Ce,je.data)}}else{De?ze&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,0,0,0,ge,Ce,de[ye]):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,0,Ne,ge,Ce,de[ye]);for(let Oe=0;Oe<We.length;Oe++){let je=We[Oe];De?ze&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe+1,0,0,ge,Ce,je.image[ye]):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ye,Oe+1,Ne,ge,Ce,je.image[ye])}}}g(F)&&f(i.TEXTURE_CUBE_MAP),V.__version=H.version,F.onUpdate&&F.onUpdate(F)}Y.__version=F.version}(B,N,R):t.bindTexture(i.TEXTURE_CUBE_MAP,B.__webglTexture,i.TEXTURE0+R)},this.rebindTextures=function(N,R,B){let Y=n.get(N);R!==void 0&&j(Y.__webglFramebuffer,N,N.texture,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,0),B!==void 0&&$(N)},this.setupRenderTarget=function(N){let R=N.texture,B=n.get(N),Y=n.get(R);N.addEventListener("dispose",b);let F=N.textures,k=N.isWebGLCubeRenderTarget===!0,P=F.length>1;if(P||(Y.__webglTexture===void 0&&(Y.__webglTexture=i.createTexture()),Y.__version=R.version,a.memory.textures++),k){B.__webglFramebuffer=[];for(let H=0;H<6;H++)if(R.mipmaps&&R.mipmaps.length>0){B.__webglFramebuffer[H]=[];for(let V=0;V<R.mipmaps.length;V++)B.__webglFramebuffer[H][V]=i.createFramebuffer()}else B.__webglFramebuffer[H]=i.createFramebuffer()}else{if(R.mipmaps&&R.mipmaps.length>0){B.__webglFramebuffer=[];for(let H=0;H<R.mipmaps.length;H++)B.__webglFramebuffer[H]=i.createFramebuffer()}else B.__webglFramebuffer=i.createFramebuffer();if(P)for(let H=0,V=F.length;H<V;H++){let ne=n.get(F[H]);ne.__webglTexture===void 0&&(ne.__webglTexture=i.createTexture(),a.memory.textures++)}if(N.samples>0&&Z(N)===!1){B.__webglMultisampledFramebuffer=i.createFramebuffer(),B.__webglColorRenderbuffer=[],t.bindFramebuffer(i.FRAMEBUFFER,B.__webglMultisampledFramebuffer);for(let H=0;H<F.length;H++){let V=F[H];B.__webglColorRenderbuffer[H]=i.createRenderbuffer(),i.bindRenderbuffer(i.RENDERBUFFER,B.__webglColorRenderbuffer[H]);let ne=s.convert(V.format,V.colorSpace),q=s.convert(V.type),re=y(V.internalFormat,ne,q,V.colorSpace,N.isXRRenderTarget===!0),ce=G(N);i.renderbufferStorageMultisample(i.RENDERBUFFER,ce,re,N.width,N.height),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+H,i.RENDERBUFFER,B.__webglColorRenderbuffer[H])}i.bindRenderbuffer(i.RENDERBUFFER,null),N.depthBuffer&&(B.__webglDepthRenderbuffer=i.createRenderbuffer(),ee(B.__webglDepthRenderbuffer,N,!0)),t.bindFramebuffer(i.FRAMEBUFFER,null)}}if(k){t.bindTexture(i.TEXTURE_CUBE_MAP,Y.__webglTexture),I(i.TEXTURE_CUBE_MAP,R);for(let H=0;H<6;H++)if(R.mipmaps&&R.mipmaps.length>0)for(let V=0;V<R.mipmaps.length;V++)j(B.__webglFramebuffer[H][V],N,R,i.COLOR_ATTACHMENT0,i.TEXTURE_CUBE_MAP_POSITIVE_X+H,V);else j(B.__webglFramebuffer[H],N,R,i.COLOR_ATTACHMENT0,i.TEXTURE_CUBE_MAP_POSITIVE_X+H,0);g(R)&&f(i.TEXTURE_CUBE_MAP),t.unbindTexture()}else if(P){for(let H=0,V=F.length;H<V;H++){let ne=F[H],q=n.get(ne);t.bindTexture(i.TEXTURE_2D,q.__webglTexture),I(i.TEXTURE_2D,ne),j(B.__webglFramebuffer,N,ne,i.COLOR_ATTACHMENT0+H,i.TEXTURE_2D,0),g(ne)&&f(i.TEXTURE_2D)}t.unbindTexture()}else{let H=i.TEXTURE_2D;if((N.isWebGL3DRenderTarget||N.isWebGLArrayRenderTarget)&&(H=N.isWebGL3DRenderTarget?i.TEXTURE_3D:i.TEXTURE_2D_ARRAY),t.bindTexture(H,Y.__webglTexture),I(H,R),R.mipmaps&&R.mipmaps.length>0)for(let V=0;V<R.mipmaps.length;V++)j(B.__webglFramebuffer[V],N,R,i.COLOR_ATTACHMENT0,H,V);else j(B.__webglFramebuffer,N,R,i.COLOR_ATTACHMENT0,H,0);g(R)&&f(H),t.unbindTexture()}N.depthBuffer&&$(N)},this.updateRenderTargetMipmap=function(N){let R=N.textures;for(let B=0,Y=R.length;B<Y;B++){let F=R[B];if(g(F)){let k=N.isWebGLCubeRenderTarget?i.TEXTURE_CUBE_MAP:i.TEXTURE_2D,P=n.get(F).__webglTexture;t.bindTexture(k,P),f(k),t.unbindTexture()}}},this.updateMultisampleRenderTarget=function(N){if(N.samples>0){if(Z(N)===!1){let R=N.textures,B=N.width,Y=N.height,F=i.COLOR_BUFFER_BIT,k=N.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,P=n.get(N),H=R.length>1;if(H)for(let V=0;V<R.length;V++)t.bindFramebuffer(i.FRAMEBUFFER,P.__webglMultisampledFramebuffer),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+V,i.RENDERBUFFER,null),t.bindFramebuffer(i.FRAMEBUFFER,P.__webglFramebuffer),i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0+V,i.TEXTURE_2D,null,0);t.bindFramebuffer(i.READ_FRAMEBUFFER,P.__webglMultisampledFramebuffer),t.bindFramebuffer(i.DRAW_FRAMEBUFFER,P.__webglFramebuffer);for(let V=0;V<R.length;V++){if(N.resolveDepthBuffer&&(N.depthBuffer&&(F|=i.DEPTH_BUFFER_BIT),N.stencilBuffer&&N.resolveStencilBuffer&&(F|=i.STENCIL_BUFFER_BIT)),H){i.framebufferRenderbuffer(i.READ_FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.RENDERBUFFER,P.__webglColorRenderbuffer[V]);let ne=n.get(R[V]).__webglTexture;i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,ne,0)}i.blitFramebuffer(0,0,B,Y,0,0,B,Y,F,i.NEAREST),l===!0&&(W.length=0,ie.length=0,W.push(i.COLOR_ATTACHMENT0+V),N.depthBuffer&&N.resolveDepthBuffer===!1&&(W.push(k),ie.push(k),i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER,ie)),i.invalidateFramebuffer(i.READ_FRAMEBUFFER,W))}if(t.bindFramebuffer(i.READ_FRAMEBUFFER,null),t.bindFramebuffer(i.DRAW_FRAMEBUFFER,null),H)for(let V=0;V<R.length;V++){t.bindFramebuffer(i.FRAMEBUFFER,P.__webglMultisampledFramebuffer),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+V,i.RENDERBUFFER,P.__webglColorRenderbuffer[V]);let ne=n.get(R[V]).__webglTexture;t.bindFramebuffer(i.FRAMEBUFFER,P.__webglFramebuffer),i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0+V,i.TEXTURE_2D,ne,0)}t.bindFramebuffer(i.DRAW_FRAMEBUFFER,P.__webglMultisampledFramebuffer)}else if(N.depthBuffer&&N.resolveDepthBuffer===!1&&l){let R=N.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT;i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER,[R])}}},this.setupDepthRenderbuffer=$,this.setupFrameBufferTexture=j,this.useMultisampledRTT=Z}function Df(i,e){return{convert:function(t,n=""){let r,s=Ge.getTransfer(n);if(t===Si)return i.UNSIGNED_BYTE;if(t===lc)return i.UNSIGNED_SHORT_4_4_4_4;if(t===cc)return i.UNSIGNED_SHORT_5_5_5_1;if(t===gu)return i.UNSIGNED_INT_5_9_9_9_REV;if(t===fu)return i.BYTE;if(t===mu)return i.SHORT;if(t===Rr)return i.UNSIGNED_SHORT;if(t===oc)return i.INT;if(t===wi)return i.UNSIGNED_INT;if(t===Qt)return i.FLOAT;if(t===vn)return i.HALF_FLOAT;if(t===vu)return i.ALPHA;if(t===yu)return i.RGB;if(t===It)return i.RGBA;if(t===xu)return i.LUMINANCE;if(t===_u)return i.LUMINANCE_ALPHA;if(t===Pr)return i.DEPTH_COMPONENT;if(t===qn)return i.DEPTH_STENCIL;if(t===Mu)return i.RED;if(t===hc)return i.RED_INTEGER;if(t===bu)return i.RG;if(t===uc)return i.RG_INTEGER;if(t===dc)return i.RGBA_INTEGER;if(t===Ls||t===Is||t===Us||t===Ds)if(s===Ze){if(r=e.get("WEBGL_compressed_texture_s3tc_srgb"),r===null)return null;if(t===Ls)return r.COMPRESSED_SRGB_S3TC_DXT1_EXT;if(t===Is)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;if(t===Us)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;if(t===Ds)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT}else{if(r=e.get("WEBGL_compressed_texture_s3tc"),r===null)return null;if(t===Ls)return r.COMPRESSED_RGB_S3TC_DXT1_EXT;if(t===Is)return r.COMPRESSED_RGBA_S3TC_DXT1_EXT;if(t===Us)return r.COMPRESSED_RGBA_S3TC_DXT3_EXT;if(t===Ds)return r.COMPRESSED_RGBA_S3TC_DXT5_EXT}if(t===No||t===Oo||t===Fo||t===Bo){if(r=e.get("WEBGL_compressed_texture_pvrtc"),r===null)return null;if(t===No)return r.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;if(t===Oo)return r.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;if(t===Fo)return r.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;if(t===Bo)return r.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG}if(t===zo||t===ko||t===Vo){if(r=e.get("WEBGL_compressed_texture_etc"),r===null)return null;if(t===zo||t===ko)return s===Ze?r.COMPRESSED_SRGB8_ETC2:r.COMPRESSED_RGB8_ETC2;if(t===Vo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC:r.COMPRESSED_RGBA8_ETC2_EAC}if(t===Ho||t===Go||t===Wo||t===jo||t===Xo||t===qo||t===Yo||t===Zo||t===Ko||t===Jo||t===$o||t===Qo||t===el||t===tl){if(r=e.get("WEBGL_compressed_texture_astc"),r===null)return null;if(t===Ho)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR:r.COMPRESSED_RGBA_ASTC_4x4_KHR;if(t===Go)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR:r.COMPRESSED_RGBA_ASTC_5x4_KHR;if(t===Wo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR:r.COMPRESSED_RGBA_ASTC_5x5_KHR;if(t===jo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR:r.COMPRESSED_RGBA_ASTC_6x5_KHR;if(t===Xo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR:r.COMPRESSED_RGBA_ASTC_6x6_KHR;if(t===qo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR:r.COMPRESSED_RGBA_ASTC_8x5_KHR;if(t===Yo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR:r.COMPRESSED_RGBA_ASTC_8x6_KHR;if(t===Zo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR:r.COMPRESSED_RGBA_ASTC_8x8_KHR;if(t===Ko)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR:r.COMPRESSED_RGBA_ASTC_10x5_KHR;if(t===Jo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR:r.COMPRESSED_RGBA_ASTC_10x6_KHR;if(t===$o)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR:r.COMPRESSED_RGBA_ASTC_10x8_KHR;if(t===Qo)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR:r.COMPRESSED_RGBA_ASTC_10x10_KHR;if(t===el)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR:r.COMPRESSED_RGBA_ASTC_12x10_KHR;if(t===tl)return s===Ze?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR:r.COMPRESSED_RGBA_ASTC_12x12_KHR}if(t===Ns||t===il||t===nl){if(r=e.get("EXT_texture_compression_bptc"),r===null)return null;if(t===Ns)return s===Ze?r.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:r.COMPRESSED_RGBA_BPTC_UNORM_EXT;if(t===il)return r.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;if(t===nl)return r.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT}if(t===Su||t===rl||t===sl||t===al){if(r=e.get("EXT_texture_compression_rgtc"),r===null)return null;if(t===Ns)return r.COMPRESSED_RED_RGTC1_EXT;if(t===rl)return r.COMPRESSED_SIGNED_RED_RGTC1_EXT;if(t===sl)return r.COMPRESSED_RED_GREEN_RGTC2_EXT;if(t===al)return r.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT}return t===Xn?i.UNSIGNED_INT_24_8:i[t]!==void 0?i[t]:null}}}var bl=class extends yt{constructor(e=[]){super(),this.isArrayCamera=!0,this.cameras=e}},di=class extends xt{constructor(){super(),this.isGroup=!0,this.type="Group"}},Nf={type:"move"},wr=class{constructor(){this._targetRay=null,this._grip=null,this._hand=null}getHandSpace(){return this._hand===null&&(this._hand=new di,this._hand.matrixAutoUpdate=!1,this._hand.visible=!1,this._hand.joints={},this._hand.inputState={pinching:!1}),this._hand}getTargetRaySpace(){return this._targetRay===null&&(this._targetRay=new di,this._targetRay.matrixAutoUpdate=!1,this._targetRay.visible=!1,this._targetRay.hasLinearVelocity=!1,this._targetRay.linearVelocity=new L,this._targetRay.hasAngularVelocity=!1,this._targetRay.angularVelocity=new L),this._targetRay}getGripSpace(){return this._grip===null&&(this._grip=new di,this._grip.matrixAutoUpdate=!1,this._grip.visible=!1,this._grip.hasLinearVelocity=!1,this._grip.linearVelocity=new L,this._grip.hasAngularVelocity=!1,this._grip.angularVelocity=new L),this._grip}dispatchEvent(e){return this._targetRay!==null&&this._targetRay.dispatchEvent(e),this._grip!==null&&this._grip.dispatchEvent(e),this._hand!==null&&this._hand.dispatchEvent(e),this}connect(e){if(e&&e.hand){let t=this._hand;if(t)for(let n of e.hand.values())this._getHandJoint(t,n)}return this.dispatchEvent({type:"connected",data:e}),this}disconnect(e){return this.dispatchEvent({type:"disconnected",data:e}),this._targetRay!==null&&(this._targetRay.visible=!1),this._grip!==null&&(this._grip.visible=!1),this._hand!==null&&(this._hand.visible=!1),this}update(e,t,n){let r=null,s=null,a=null,o=this._targetRay,l=this._grip,c=this._hand;if(e&&t.session.visibilityState!=="visible-blurred"){if(c&&e.hand){a=!0;for(let v of e.hand.values()){let g=t.getJointPose(v,n),f=this._getHandJoint(c,v);g!==null&&(f.matrix.fromArray(g.transform.matrix),f.matrix.decompose(f.position,f.rotation,f.scale),f.matrixWorldNeedsUpdate=!0,f.jointRadius=g.radius),f.visible=g!==null}let h=c.joints["index-finger-tip"],d=c.joints["thumb-tip"],u=h.position.distanceTo(d.position),p=.02,m=.005;c.inputState.pinching&&u>p+m?(c.inputState.pinching=!1,this.dispatchEvent({type:"pinchend",handedness:e.handedness,target:this})):!c.inputState.pinching&&u<=p-m&&(c.inputState.pinching=!0,this.dispatchEvent({type:"pinchstart",handedness:e.handedness,target:this}))}else l!==null&&e.gripSpace&&(s=t.getPose(e.gripSpace,n),s!==null&&(l.matrix.fromArray(s.transform.matrix),l.matrix.decompose(l.position,l.rotation,l.scale),l.matrixWorldNeedsUpdate=!0,s.linearVelocity?(l.hasLinearVelocity=!0,l.linearVelocity.copy(s.linearVelocity)):l.hasLinearVelocity=!1,s.angularVelocity?(l.hasAngularVelocity=!0,l.angularVelocity.copy(s.angularVelocity)):l.hasAngularVelocity=!1));o!==null&&(r=t.getPose(e.targetRaySpace,n),r===null&&s!==null&&(r=s),r!==null&&(o.matrix.fromArray(r.transform.matrix),o.matrix.decompose(o.position,o.rotation,o.scale),o.matrixWorldNeedsUpdate=!0,r.linearVelocity?(o.hasLinearVelocity=!0,o.linearVelocity.copy(r.linearVelocity)):o.hasLinearVelocity=!1,r.angularVelocity?(o.hasAngularVelocity=!0,o.angularVelocity.copy(r.angularVelocity)):o.hasAngularVelocity=!1,this.dispatchEvent(Nf)))}return o!==null&&(o.visible=r!==null),l!==null&&(l.visible=s!==null),c!==null&&(c.visible=a!==null),this}_getHandJoint(e,t){if(e.joints[t.jointName]===void 0){let n=new di;n.matrixAutoUpdate=!1,n.visible=!1,e.joints[t.jointName]=n,e.add(n)}return e.joints[t.jointName]}},Sl=class{constructor(){this.texture=null,this.mesh=null,this.depthNear=0,this.depthFar=0}init(e,t,n){if(this.texture===null){let r=new Et;e.properties.get(r).__webglTexture=t.texture,t.depthNear==n.depthNear&&t.depthFar==n.depthFar||(this.depthNear=t.depthNear,this.depthFar=t.depthFar),this.texture=r}}getMesh(e){if(this.texture!==null&&this.mesh===null){let t=e.cameras[0].viewport,n=new Mt({vertexShader:`
void main() {

	gl_Position = vec4( position, 1.0 );

}`,fragmentShader:`
uniform sampler2DArray depthColor;
uniform float depthWidth;
uniform float depthHeight;

void main() {

	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );

	if ( coord.x >= 1.0 ) {

		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;

	} else {

		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;

	}

}`,uniforms:{depthColor:{value:this.texture},depthWidth:{value:t.z},depthHeight:{value:t.w}}});this.mesh=new it(new ii(20,20),n)}return this.mesh}reset(){this.texture=null,this.mesh=null}getDepthTexture(){return this.texture}},wl=class extends zi{constructor(e,t){super();let n=this,r=null,s=1,a=null,o="local-floor",l=1,c=null,h=null,d=null,u=null,p=null,m=null,v=new Sl,g=t.getContextAttributes(),f=null,y=null,x=[],M=[],A=new le,b=null,S=new yt;S.layers.enable(1),S.viewport=new He;let E=new yt;E.layers.enable(2),E.viewport=new He;let _=[S,E],T=new bl;T.layers.enable(1),T.layers.enable(2);let w=null,C=null;function I(G){let Z=M.indexOf(G.inputSource);if(Z===-1)return;let te=x[Z];te!==void 0&&(te.update(G.inputSource,G.frame,c||a),te.dispatchEvent({type:G.type,data:G.inputSource}))}function D(){r.removeEventListener("select",I),r.removeEventListener("selectstart",I),r.removeEventListener("selectend",I),r.removeEventListener("squeeze",I),r.removeEventListener("squeezestart",I),r.removeEventListener("squeezeend",I),r.removeEventListener("end",D),r.removeEventListener("inputsourceschange",z);for(let G=0;G<x.length;G++){let Z=M[G];Z!==null&&(M[G]=null,x[G].disconnect(Z))}w=null,C=null,v.reset(),e.setRenderTarget(f),p=null,u=null,d=null,r=null,y=null,ie.stop(),n.isPresenting=!1,e.setPixelRatio(b),e.setSize(A.width,A.height,!1),n.dispatchEvent({type:"sessionend"})}function z(G){for(let Z=0;Z<G.removed.length;Z++){let te=G.removed[Z],oe=M.indexOf(te);oe>=0&&(M[oe]=null,x[oe].disconnect(te))}for(let Z=0;Z<G.added.length;Z++){let te=G.added[Z],oe=M.indexOf(te);if(oe===-1){for(let R=0;R<x.length;R++){if(R>=M.length){M.push(te),oe=R;break}if(M[R]===null){M[R]=te,oe=R;break}}if(oe===-1)break}let N=x[oe];N&&N.connect(te)}}this.cameraAutoUpdate=!0,this.enabled=!1,this.isPresenting=!1,this.getController=function(G){let Z=x[G];return Z===void 0&&(Z=new wr,x[G]=Z),Z.getTargetRaySpace()},this.getControllerGrip=function(G){let Z=x[G];return Z===void 0&&(Z=new wr,x[G]=Z),Z.getGripSpace()},this.getHand=function(G){let Z=x[G];return Z===void 0&&(Z=new wr,x[G]=Z),Z.getHandSpace()},this.setFramebufferScaleFactor=function(G){s=G,n.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change framebuffer scale while presenting.")},this.setReferenceSpaceType=function(G){o=G,n.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change reference space type while presenting.")},this.getReferenceSpace=function(){return c||a},this.setReferenceSpace=function(G){c=G},this.getBaseLayer=function(){return u!==null?u:p},this.getBinding=function(){return d},this.getFrame=function(){return m},this.getSession=function(){return r},this.setSession=async function(G){if(r=G,r!==null){if(f=e.getRenderTarget(),r.addEventListener("select",I),r.addEventListener("selectstart",I),r.addEventListener("selectend",I),r.addEventListener("squeeze",I),r.addEventListener("squeezestart",I),r.addEventListener("squeezeend",I),r.addEventListener("end",D),r.addEventListener("inputsourceschange",z),g.xrCompatible!==!0&&await t.makeXRCompatible(),b=e.getPixelRatio(),e.getSize(A),r.renderState.layers===void 0){let Z={antialias:g.antialias,alpha:!0,depth:g.depth,stencil:g.stencil,framebufferScaleFactor:s};p=new XRWebGLLayer(r,t,Z),r.updateRenderState({baseLayer:p}),e.setPixelRatio(1),e.setSize(p.framebufferWidth,p.framebufferHeight,!1),y=new ti(p.framebufferWidth,p.framebufferHeight,{format:It,type:Si,colorSpace:e.outputColorSpace,stencilBuffer:g.stencil})}else{let Z=null,te=null,oe=null;g.depth&&(oe=g.stencil?t.DEPTH24_STENCIL8:t.DEPTH_COMPONENT24,Z=g.stencil?qn:Pr,te=g.stencil?Xn:wi);let N={colorFormat:t.RGBA8,depthFormat:oe,scaleFactor:s};d=new XRWebGLBinding(r,t),u=d.createProjectionLayer(N),r.updateRenderState({layers:[u]}),e.setPixelRatio(1),e.setSize(u.textureWidth,u.textureHeight,!1),y=new ti(u.textureWidth,u.textureHeight,{format:It,type:Si,depthTexture:new Qn(u.textureWidth,u.textureHeight,te,void 0,void 0,void 0,void 0,void 0,void 0,Z),stencilBuffer:g.stencil,colorSpace:e.outputColorSpace,samples:g.antialias?4:0,resolveDepthBuffer:u.ignoreDepthValues===!1})}y.isXRRenderTarget=!0,this.setFoveation(l),c=null,a=await r.requestReferenceSpace(o),ie.setContext(r),ie.start(),n.isPresenting=!0,n.dispatchEvent({type:"sessionstart"})}},this.getEnvironmentBlendMode=function(){if(r!==null)return r.environmentBlendMode},this.getDepthTexture=function(){return v.getDepthTexture()};let j=new L,ee=new L;function $(G,Z){Z===null?G.matrixWorld.copy(G.matrix):G.matrixWorld.multiplyMatrices(Z.matrixWorld,G.matrix),G.matrixWorldInverse.copy(G.matrixWorld).invert()}this.updateCamera=function(G){if(r===null)return;let Z=G.near,te=G.far;v.texture!==null&&(v.depthNear>0&&(Z=v.depthNear),v.depthFar>0&&(te=v.depthFar)),T.near=E.near=S.near=Z,T.far=E.far=S.far=te,w===T.near&&C===T.far||(r.updateRenderState({depthNear:T.near,depthFar:T.far}),w=T.near,C=T.far);let oe=G.parent,N=T.cameras;$(T,oe);for(let R=0;R<N.length;R++)$(N[R],oe);N.length===2?function(R,B,Y){j.setFromMatrixPosition(B.matrixWorld),ee.setFromMatrixPosition(Y.matrixWorld);let F=j.distanceTo(ee),k=B.projectionMatrix.elements,P=Y.projectionMatrix.elements,H=k[14]/(k[10]-1),V=k[14]/(k[10]+1),ne=(k[9]+1)/k[5],q=(k[9]-1)/k[5],re=(k[8]-1)/k[0],ce=(P[8]+1)/P[0],se=H*re,de=H*ce,me=F/(-re+ce),ge=me*-re;if(B.matrixWorld.decompose(R.position,R.quaternion,R.scale),R.translateX(ge),R.translateZ(me),R.matrixWorld.compose(R.position,R.quaternion,R.scale),R.matrixWorldInverse.copy(R.matrixWorld).invert(),k[10]===-1)R.projectionMatrix.copy(B.projectionMatrix),R.projectionMatrixInverse.copy(B.projectionMatrixInverse);else{let Ce=H+me,Ne=V+me,De=se-ge,_e=de+(F-ge),ze=ne*V/Ne*Ce,We=q*V/Ne*Ce;R.projectionMatrix.makePerspective(De,_e,ze,We,Ce,Ne),R.projectionMatrixInverse.copy(R.projectionMatrix).invert()}}(T,S,E):T.projectionMatrix.copy(S.projectionMatrix),function(R,B,Y){Y===null?R.matrix.copy(B.matrixWorld):(R.matrix.copy(Y.matrixWorld),R.matrix.invert(),R.matrix.multiply(B.matrixWorld)),R.matrix.decompose(R.position,R.quaternion,R.scale),R.updateMatrixWorld(!0),R.projectionMatrix.copy(B.projectionMatrix),R.projectionMatrixInverse.copy(B.projectionMatrixInverse),R.isPerspectiveCamera&&(R.fov=2*ll*Math.atan(1/R.projectionMatrix.elements[5]),R.zoom=1)}(G,T,oe)},this.getCamera=function(){return T},this.getFoveation=function(){if(u!==null||p!==null)return l},this.setFoveation=function(G){l=G,u!==null&&(u.fixedFoveation=G),p!==null&&p.fixedFoveation!==void 0&&(p.fixedFoveation=G)},this.hasDepthSensing=function(){return v.texture!==null},this.getDepthSensingMesh=function(){return v.getMesh(T)};let W=null,ie=new Cu;ie.setAnimationLoop(function(G,Z){if(h=Z.getViewerPose(c||a),m=Z,h!==null){let te=h.views;p!==null&&(e.setRenderTargetFramebuffer(y,p.framebuffer),e.setRenderTarget(y));let oe=!1;te.length!==T.cameras.length&&(T.cameras.length=0,oe=!0);for(let R=0;R<te.length;R++){let B=te[R],Y=null;if(p!==null)Y=p.getViewport(B);else{let k=d.getViewSubImage(u,B);Y=k.viewport,R===0&&(e.setRenderTargetTextures(y,k.colorTexture,u.ignoreDepthValues?void 0:k.depthStencilTexture),e.setRenderTarget(y))}let F=_[R];F===void 0&&(F=new yt,F.layers.enable(R),F.viewport=new He,_[R]=F),F.matrix.fromArray(B.transform.matrix),F.matrix.decompose(F.position,F.quaternion,F.scale),F.projectionMatrix.fromArray(B.projectionMatrix),F.projectionMatrixInverse.copy(F.projectionMatrix).invert(),F.viewport.set(Y.x,Y.y,Y.width,Y.height),R===0&&(T.matrix.copy(F.matrix),T.matrix.decompose(T.position,T.quaternion,T.scale)),oe===!0&&T.cameras.push(F)}let N=r.enabledFeatures;if(N&&N.includes("depth-sensing")){let R=d.getDepthInformation(te[0]);R&&R.isValid&&R.texture&&v.init(e,R,r.renderState)}}for(let te=0;te<x.length;te++){let oe=M[te],N=x[te];oe!==null&&N!==void 0&&N.update(oe,Z,c||a)}W&&W(G,Z),Z.detectedPlanes&&n.dispatchEvent({type:"planesdetected",data:Z}),m=null}),this.setAnimationLoop=function(G){W=G},this.dispose=function(){}}},an=new Ht,Of=new fe;function Ff(i,e){function t(r,s){r.matrixAutoUpdate===!0&&r.updateMatrix(),s.value.copy(r.matrix)}function n(r,s){r.opacity.value=s.opacity,s.color&&r.diffuse.value.copy(s.color),s.emissive&&r.emissive.value.copy(s.emissive).multiplyScalar(s.emissiveIntensity),s.map&&(r.map.value=s.map,t(s.map,r.mapTransform)),s.alphaMap&&(r.alphaMap.value=s.alphaMap,t(s.alphaMap,r.alphaMapTransform)),s.bumpMap&&(r.bumpMap.value=s.bumpMap,t(s.bumpMap,r.bumpMapTransform),r.bumpScale.value=s.bumpScale,s.side===Tt&&(r.bumpScale.value*=-1)),s.normalMap&&(r.normalMap.value=s.normalMap,t(s.normalMap,r.normalMapTransform),r.normalScale.value.copy(s.normalScale),s.side===Tt&&r.normalScale.value.negate()),s.displacementMap&&(r.displacementMap.value=s.displacementMap,t(s.displacementMap,r.displacementMapTransform),r.displacementScale.value=s.displacementScale,r.displacementBias.value=s.displacementBias),s.emissiveMap&&(r.emissiveMap.value=s.emissiveMap,t(s.emissiveMap,r.emissiveMapTransform)),s.specularMap&&(r.specularMap.value=s.specularMap,t(s.specularMap,r.specularMapTransform)),s.alphaTest>0&&(r.alphaTest.value=s.alphaTest);let a=e.get(s),o=a.envMap,l=a.envMapRotation;o&&(r.envMap.value=o,an.copy(l),an.x*=-1,an.y*=-1,an.z*=-1,o.isCubeTexture&&o.isRenderTargetTexture===!1&&(an.y*=-1,an.z*=-1),r.envMapRotation.value.setFromMatrix4(Of.makeRotationFromEuler(an)),r.flipEnvMap.value=o.isCubeTexture&&o.isRenderTargetTexture===!1?-1:1,r.reflectivity.value=s.reflectivity,r.ior.value=s.ior,r.refractionRatio.value=s.refractionRatio),s.lightMap&&(r.lightMap.value=s.lightMap,r.lightMapIntensity.value=s.lightMapIntensity,t(s.lightMap,r.lightMapTransform)),s.aoMap&&(r.aoMap.value=s.aoMap,r.aoMapIntensity.value=s.aoMapIntensity,t(s.aoMap,r.aoMapTransform))}return{refreshFogUniforms:function(r,s){s.color.getRGB(r.fogColor.value,Au(i)),s.isFog?(r.fogNear.value=s.near,r.fogFar.value=s.far):s.isFogExp2&&(r.fogDensity.value=s.density)},refreshMaterialUniforms:function(r,s,a,o,l){s.isMeshBasicMaterial||s.isMeshLambertMaterial?n(r,s):s.isMeshToonMaterial?(n(r,s),function(c,h){h.gradientMap&&(c.gradientMap.value=h.gradientMap)}(r,s)):s.isMeshPhongMaterial?(n(r,s),function(c,h){c.specular.value.copy(h.specular),c.shininess.value=Math.max(h.shininess,1e-4)}(r,s)):s.isMeshStandardMaterial?(n(r,s),function(c,h){c.metalness.value=h.metalness,h.metalnessMap&&(c.metalnessMap.value=h.metalnessMap,t(h.metalnessMap,c.metalnessMapTransform)),c.roughness.value=h.roughness,h.roughnessMap&&(c.roughnessMap.value=h.roughnessMap,t(h.roughnessMap,c.roughnessMapTransform)),h.envMap&&(c.envMapIntensity.value=h.envMapIntensity)}(r,s),s.isMeshPhysicalMaterial&&function(c,h,d){c.ior.value=h.ior,h.sheen>0&&(c.sheenColor.value.copy(h.sheenColor).multiplyScalar(h.sheen),c.sheenRoughness.value=h.sheenRoughness,h.sheenColorMap&&(c.sheenColorMap.value=h.sheenColorMap,t(h.sheenColorMap,c.sheenColorMapTransform)),h.sheenRoughnessMap&&(c.sheenRoughnessMap.value=h.sheenRoughnessMap,t(h.sheenRoughnessMap,c.sheenRoughnessMapTransform))),h.clearcoat>0&&(c.clearcoat.value=h.clearcoat,c.clearcoatRoughness.value=h.clearcoatRoughness,h.clearcoatMap&&(c.clearcoatMap.value=h.clearcoatMap,t(h.clearcoatMap,c.clearcoatMapTransform)),h.clearcoatRoughnessMap&&(c.clearcoatRoughnessMap.value=h.clearcoatRoughnessMap,t(h.clearcoatRoughnessMap,c.clearcoatRoughnessMapTransform)),h.clearcoatNormalMap&&(c.clearcoatNormalMap.value=h.clearcoatNormalMap,t(h.clearcoatNormalMap,c.clearcoatNormalMapTransform),c.clearcoatNormalScale.value.copy(h.clearcoatNormalScale),h.side===Tt&&c.clearcoatNormalScale.value.negate())),h.dispersion>0&&(c.dispersion.value=h.dispersion),h.iridescence>0&&(c.iridescence.value=h.iridescence,c.iridescenceIOR.value=h.iridescenceIOR,c.iridescenceThicknessMinimum.value=h.iridescenceThicknessRange[0],c.iridescenceThicknessMaximum.value=h.iridescenceThicknessRange[1],h.iridescenceMap&&(c.iridescenceMap.value=h.iridescenceMap,t(h.iridescenceMap,c.iridescenceMapTransform)),h.iridescenceThicknessMap&&(c.iridescenceThicknessMap.value=h.iridescenceThicknessMap,t(h.iridescenceThicknessMap,c.iridescenceThicknessMapTransform))),h.transmission>0&&(c.transmission.value=h.transmission,c.transmissionSamplerMap.value=d.texture,c.transmissionSamplerSize.value.set(d.width,d.height),h.transmissionMap&&(c.transmissionMap.value=h.transmissionMap,t(h.transmissionMap,c.transmissionMapTransform)),c.thickness.value=h.thickness,h.thicknessMap&&(c.thicknessMap.value=h.thicknessMap,t(h.thicknessMap,c.thicknessMapTransform)),c.attenuationDistance.value=h.attenuationDistance,c.attenuationColor.value.copy(h.attenuationColor)),h.anisotropy>0&&(c.anisotropyVector.value.set(h.anisotropy*Math.cos(h.anisotropyRotation),h.anisotropy*Math.sin(h.anisotropyRotation)),h.anisotropyMap&&(c.anisotropyMap.value=h.anisotropyMap,t(h.anisotropyMap,c.anisotropyMapTransform))),c.specularIntensity.value=h.specularIntensity,c.specularColor.value.copy(h.specularColor),h.specularColorMap&&(c.specularColorMap.value=h.specularColorMap,t(h.specularColorMap,c.specularColorMapTransform)),h.specularIntensityMap&&(c.specularIntensityMap.value=h.specularIntensityMap,t(h.specularIntensityMap,c.specularIntensityMapTransform))}(r,s,l)):s.isMeshMatcapMaterial?(n(r,s),function(c,h){h.matcap&&(c.matcap.value=h.matcap)}(r,s)):s.isMeshDepthMaterial?n(r,s):s.isMeshDistanceMaterial?(n(r,s),function(c,h){let d=e.get(h).light;c.referencePosition.value.setFromMatrixPosition(d.matrixWorld),c.nearDistance.value=d.shadow.camera.near,c.farDistance.value=d.shadow.camera.far}(r,s)):s.isMeshNormalMaterial?n(r,s):s.isLineBasicMaterial?(function(c,h){c.diffuse.value.copy(h.color),c.opacity.value=h.opacity,h.map&&(c.map.value=h.map,t(h.map,c.mapTransform))}(r,s),s.isLineDashedMaterial&&function(c,h){c.dashSize.value=h.dashSize,c.totalSize.value=h.dashSize+h.gapSize,c.scale.value=h.scale}(r,s)):s.isPointsMaterial?function(c,h,d,u){c.diffuse.value.copy(h.color),c.opacity.value=h.opacity,c.size.value=h.size*d,c.scale.value=.5*u,h.map&&(c.map.value=h.map,t(h.map,c.uvTransform)),h.alphaMap&&(c.alphaMap.value=h.alphaMap,t(h.alphaMap,c.alphaMapTransform)),h.alphaTest>0&&(c.alphaTest.value=h.alphaTest)}(r,s,a,o):s.isSpriteMaterial?function(c,h){c.diffuse.value.copy(h.color),c.opacity.value=h.opacity,c.rotation.value=h.rotation,h.map&&(c.map.value=h.map,t(h.map,c.mapTransform)),h.alphaMap&&(c.alphaMap.value=h.alphaMap,t(h.alphaMap,c.alphaMapTransform)),h.alphaTest>0&&(c.alphaTest.value=h.alphaTest)}(r,s):s.isShadowMaterial?(r.color.value.copy(s.color),r.opacity.value=s.opacity):s.isShaderMaterial&&(s.uniformsNeedUpdate=!1)}}}function Bf(i,e,t,n){let r={},s={},a=[],o=i.getParameter(i.MAX_UNIFORM_BUFFER_BINDINGS);function l(d,u,p,m){let v=d.value,g=u+"_"+p;if(m[g]===void 0)return m[g]=typeof v=="number"||typeof v=="boolean"?v:v.clone(),!0;{let f=m[g];if(typeof v=="number"||typeof v=="boolean"){if(f!==v)return m[g]=v,!0}else if(f.equals(v)===!1)return f.copy(v),!0}return!1}function c(d){let u={boundary:0,storage:0};return typeof d=="number"||typeof d=="boolean"?(u.boundary=4,u.storage=4):d.isVector2?(u.boundary=8,u.storage=8):d.isVector3||d.isColor?(u.boundary=16,u.storage=12):d.isVector4?(u.boundary=16,u.storage=16):d.isMatrix3?(u.boundary=48,u.storage=48):d.isMatrix4?(u.boundary=64,u.storage=64):d.isTexture?console.warn("THREE.WebGLRenderer: Texture samplers can not be part of an uniforms group."):console.warn("THREE.WebGLRenderer: Unsupported uniform value type.",d),u}function h(d){let u=d.target;u.removeEventListener("dispose",h);let p=a.indexOf(u.__bindingPointIndex);a.splice(p,1),i.deleteBuffer(r[u.id]),delete r[u.id],delete s[u.id]}return{bind:function(d,u){let p=u.program;n.uniformBlockBinding(d,p)},update:function(d,u){let p=r[d.id];p===void 0&&(function(g){let f=g.uniforms,y=0,x=16;for(let A=0,b=f.length;A<b;A++){let S=Array.isArray(f[A])?f[A]:[f[A]];for(let E=0,_=S.length;E<_;E++){let T=S[E],w=Array.isArray(T.value)?T.value:[T.value];for(let C=0,I=w.length;C<I;C++){let D=c(w[C]),z=y%x,j=z%D.boundary,ee=z+j;y+=j,ee!==0&&x-ee<D.storage&&(y+=x-ee),T.__data=new Float32Array(D.storage/Float32Array.BYTES_PER_ELEMENT),T.__offset=y,y+=D.storage}}}let M=y%x;M>0&&(y+=x-M),g.__size=y,g.__cache={}}(d),p=function(g){let f=function(){for(let A=0;A<o;A++)if(a.indexOf(A)===-1)return a.push(A),A;return console.error("THREE.WebGLRenderer: Maximum number of simultaneously usable uniforms groups reached."),0}();g.__bindingPointIndex=f;let y=i.createBuffer(),x=g.__size,M=g.usage;return i.bindBuffer(i.UNIFORM_BUFFER,y),i.bufferData(i.UNIFORM_BUFFER,x,M),i.bindBuffer(i.UNIFORM_BUFFER,null),i.bindBufferBase(i.UNIFORM_BUFFER,f,y),y}(d),r[d.id]=p,d.addEventListener("dispose",h));let m=u.program;n.updateUBOMapping(d,m);let v=e.render.frame;s[d.id]!==v&&(function(g){let f=r[g.id],y=g.uniforms,x=g.__cache;i.bindBuffer(i.UNIFORM_BUFFER,f);for(let M=0,A=y.length;M<A;M++){let b=Array.isArray(y[M])?y[M]:[y[M]];for(let S=0,E=b.length;S<E;S++){let _=b[S];if(l(_,M,S,x)===!0){let T=_.__offset,w=Array.isArray(_.value)?_.value:[_.value],C=0;for(let I=0;I<w.length;I++){let D=w[I],z=c(D);typeof D=="number"||typeof D=="boolean"?(_.__data[0]=D,i.bufferSubData(i.UNIFORM_BUFFER,T+C,_.__data)):D.isMatrix3?(_.__data[0]=D.elements[0],_.__data[1]=D.elements[1],_.__data[2]=D.elements[2],_.__data[3]=0,_.__data[4]=D.elements[3],_.__data[5]=D.elements[4],_.__data[6]=D.elements[5],_.__data[7]=0,_.__data[8]=D.elements[6],_.__data[9]=D.elements[7],_.__data[10]=D.elements[8],_.__data[11]=0):(D.toArray(_.__data,C),C+=z.storage/Float32Array.BYTES_PER_ELEMENT)}i.bufferSubData(i.UNIFORM_BUFFER,T,_.__data)}}}i.bindBuffer(i.UNIFORM_BUFFER,null)}(d),s[d.id]=v)},dispose:function(){for(let d in r)i.deleteBuffer(r[d]);a=[],r={},s={}}}}var Zs=class{constructor(e={}){let{canvas:t=jd(),context:n=null,depth:r=!0,stencil:s=!1,alpha:a=!1,antialias:o=!1,premultipliedAlpha:l=!0,preserveDrawingBuffer:c=!1,powerPreference:h="default",failIfMajorPerformanceCaveat:d=!1}=e,u;if(this.isWebGLRenderer=!0,n!==null){if(typeof WebGLRenderingContext<"u"&&n instanceof WebGLRenderingContext)throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");u=n.getContextAttributes().alpha}else u=a;let p=new Uint32Array(4),m=new Int32Array(4),v=null,g=null,f=[],y=[];this.domElement=t,this.debug={checkShaderErrors:!0,onShaderError:null},this.autoClear=!0,this.autoClearColor=!0,this.autoClearDepth=!0,this.autoClearStencil=!0,this.sortObjects=!0,this.clippingPlanes=[],this.localClippingEnabled=!1,this._outputColorSpace=ci,this.toneMapping=Oi,this.toneMappingExposure=1;let x=this,M=!1,A=0,b=0,S=null,E=-1,_=null,T=new He,w=new He,C=null,I=new we(0),D=0,z=t.width,j=t.height,ee=1,$=null,W=null,ie=new He(0,0,z,j),G=new He(0,0,z,j),Z=!1,te=new Kn,oe=!1,N=!1,R=new fe,B=new fe,Y=new L,F=new He,k={background:null,fog:null,environment:null,overrideMaterial:null,isScene:!0},P=!1;function H(){return S===null?ee:1}let V,ne,q,re,ce,se,de,me,ge,Ce,Ne,De,_e,ze,We,$e,ye,Oe,je,Jr,Tn,Ct,mi,Zi,X=n;function Ki(U,K){return t.getContext(U,K)}try{let U={alpha:!0,depth:r,stencil:s,antialias:o,premultipliedAlpha:l,preserveDrawingBuffer:c,powerPreference:h,failIfMajorPerformanceCaveat:d};if("setAttribute"in t&&t.setAttribute("data-engine",`three.js r${Ro}`),t.addEventListener("webglcontextlost",jc,!1),t.addEventListener("webglcontextrestored",Xc,!1),t.addEventListener("webglcontextcreationerror",qc,!1),X===null){let K="webgl2";if(X=Ki(K,U),X===null)throw Ki(K)?new Error("Error creating WebGL context with your selected attributes."):new Error("Error creating WebGL context.")}}catch(U){throw console.error("THREE.WebGLRenderer: "+U.message),U}function pr(){V=new vp(X),V.init(),Ct=new Df(X,V),ne=new pp(X,V,e,Ct),q=new If(X),ne.reverseDepthBuffer&&q.buffers.depth.setReversed(!0),re=new _p(X),ce=new bf,se=new Uf(X,V,q,ce,ne,Ct,re),de=new mp(x),me=new gp(x),ge=new lp(X),mi=new up(X,ge),Ce=new yp(X,ge,re,mi),Ne=new bp(X,Ce,ge,re),je=new Mp(X,ne,se),$e=new fp(ce),De=new Mf(x,de,me,V,ne,mi,$e),_e=new Ff(x,ce),ze=new wf,We=new Rf(V),Oe=new hp(x,de,me,q,Ne,u,l),ye=new Pf(x,Ne,ne),Zi=new Bf(X,re,ne,q),Jr=new dp(X,V,re),Tn=new xp(X,V,re),re.programs=De.programs,x.capabilities=ne,x.extensions=V,x.properties=ce,x.renderLists=ze,x.shadowMap=ye,x.state=q,x.info=re}pr();let ht=new wl(x,X);function jc(U){U.preventDefault(),console.log("THREE.WebGLRenderer: Context Lost."),M=!0}function Xc(){console.log("THREE.WebGLRenderer: Context Restored."),M=!1;let U=re.autoReset,K=ye.enabled,Q=ye.autoUpdate,ae=ye.needsUpdate,J=ye.type;pr(),re.autoReset=U,ye.enabled=K,ye.autoUpdate=Q,ye.needsUpdate=ae,ye.type=J}function qc(U){console.error("THREE.WebGLRenderer: A WebGL context could not be created. Reason: ",U.statusMessage)}function Yc(U){let K=U.target;K.removeEventListener("dispose",Yc),function(Q){(function(ae){let J=ce.get(ae).programs;J!==void 0&&(J.forEach(function(he){De.releaseProgram(he)}),ae.isShaderMaterial&&De.releaseShaderCache(ae))})(Q),ce.remove(Q)}(K)}function Zc(U,K,Q){U.transparent===!0&&U.side===2&&U.forceSinglePass===!1?(U.side=Tt,U.needsUpdate=!0,Qr(U,K,Q),U.side=Bi,U.needsUpdate=!0,Qr(U,K,Q),U.side=2):Qr(U,K,Q)}this.xr=ht,this.getContext=function(){return X},this.getContextAttributes=function(){return X.getContextAttributes()},this.forceContextLoss=function(){let U=V.get("WEBGL_lose_context");U&&U.loseContext()},this.forceContextRestore=function(){let U=V.get("WEBGL_lose_context");U&&U.restoreContext()},this.getPixelRatio=function(){return ee},this.setPixelRatio=function(U){U!==void 0&&(ee=U,this.setSize(z,j,!1))},this.getSize=function(U){return U.set(z,j)},this.setSize=function(U,K,Q=!0){ht.isPresenting?console.warn("THREE.WebGLRenderer: Can't change size while VR device is presenting."):(z=U,j=K,t.width=Math.floor(U*ee),t.height=Math.floor(K*ee),Q===!0&&(t.style.width=U+"px",t.style.height=K+"px"),this.setViewport(0,0,U,K))},this.getDrawingBufferSize=function(U){return U.set(z*ee,j*ee).floor()},this.setDrawingBufferSize=function(U,K,Q){z=U,j=K,ee=Q,t.width=Math.floor(U*Q),t.height=Math.floor(K*Q),this.setViewport(0,0,U,K)},this.getCurrentViewport=function(U){return U.copy(T)},this.getViewport=function(U){return U.copy(ie)},this.setViewport=function(U,K,Q,ae){U.isVector4?ie.set(U.x,U.y,U.z,U.w):ie.set(U,K,Q,ae),q.viewport(T.copy(ie).multiplyScalar(ee).round())},this.getScissor=function(U){return U.copy(G)},this.setScissor=function(U,K,Q,ae){U.isVector4?G.set(U.x,U.y,U.z,U.w):G.set(U,K,Q,ae),q.scissor(w.copy(G).multiplyScalar(ee).round())},this.getScissorTest=function(){return Z},this.setScissorTest=function(U){q.setScissorTest(Z=U)},this.setOpaqueSort=function(U){$=U},this.setTransparentSort=function(U){W=U},this.getClearColor=function(U){return U.copy(Oe.getClearColor())},this.setClearColor=function(){Oe.setClearColor.apply(Oe,arguments)},this.getClearAlpha=function(){return Oe.getClearAlpha()},this.setClearAlpha=function(){Oe.setClearAlpha.apply(Oe,arguments)},this.clear=function(U=!0,K=!0,Q=!0){let ae=0;if(U){let J=!1;if(S!==null){let he=S.texture.format;J=he===dc||he===uc||he===hc}if(J){let he=S.texture.type,pe=he===Si||he===wi||he===Rr||he===Xn||he===lc||he===cc,ve=Oe.getClearColor(),Se=Oe.getClearAlpha(),Re=ve.r,Ae=ve.g,Ee=ve.b;pe?(p[0]=Re,p[1]=Ae,p[2]=Ee,p[3]=Se,X.clearBufferuiv(X.COLOR,0,p)):(m[0]=Re,m[1]=Ae,m[2]=Ee,m[3]=Se,X.clearBufferiv(X.COLOR,0,m))}else ae|=X.COLOR_BUFFER_BIT}K&&(ae|=X.DEPTH_BUFFER_BIT,X.clearDepth(this.capabilities.reverseDepthBuffer?0:1)),Q&&(ae|=X.STENCIL_BUFFER_BIT,this.state.buffers.stencil.setMask(4294967295)),X.clear(ae)},this.clearColor=function(){this.clear(!0,!1,!1)},this.clearDepth=function(){this.clear(!1,!0,!1)},this.clearStencil=function(){this.clear(!1,!1,!0)},this.dispose=function(){t.removeEventListener("webglcontextlost",jc,!1),t.removeEventListener("webglcontextrestored",Xc,!1),t.removeEventListener("webglcontextcreationerror",qc,!1),ze.dispose(),We.dispose(),ce.dispose(),de.dispose(),me.dispose(),Ne.dispose(),mi.dispose(),Zi.dispose(),De.dispose(),ht.dispose(),ht.removeEventListener("sessionstart",Kc),ht.removeEventListener("sessionend",Jc),Ji.stop()},this.renderBufferDirect=function(U,K,Q,ae,J,he){K===null&&(K=k);let pe=J.isMesh&&J.matrixWorld.determinant()<0,ve=function(Ve,et,pt,Ue,Pe){et.isScene!==!0&&(et=k),se.resetTextureUnits();let qt=et.fog,Td=Ue.isMeshStandardMaterial?et.environment:null,Ed=S===null?x.outputColorSpace:S.isXRRenderTarget===!0?S.texture.colorSpace:Wi,es=(Ue.isMeshStandardMaterial?me:de).get(Ue.envMap||Td),Ad=Ue.vertexColors===!0&&!!pt.attributes.color&&pt.attributes.color.itemSize===4,Cd=!!pt.attributes.tangent&&(!!Ue.normalMap||Ue.anisotropy>0),Rd=!!pt.morphAttributes.position,Pd=!!pt.morphAttributes.normal,Ld=!!pt.morphAttributes.color,nh=Oi;Ue.toneMapped&&(S!==null&&S.isXRRenderTarget!==!0||(nh=x.toneMapping));let rh=pt.morphAttributes.position||pt.morphAttributes.normal||pt.morphAttributes.color,Id=rh!==void 0?rh.length:0,Fe=ce.get(Ue),Ud=g.state.lights;if(oe===!0&&(N===!0||Ve!==_)){let Ot=Ve===_&&Ue.id===E;$e.setState(Ue,Ve,Ot)}let Yt=!1;Ue.version===Fe.__version?Fe.needsLights&&Fe.lightsStateVersion!==Ud.state.version||Fe.outputColorSpace!==Ed||Pe.isBatchedMesh&&Fe.batching===!1?Yt=!0:Pe.isBatchedMesh||Fe.batching!==!0?Pe.isBatchedMesh&&Fe.batchingColor===!0&&Pe.colorTexture===null||Pe.isBatchedMesh&&Fe.batchingColor===!1&&Pe.colorTexture!==null||Pe.isInstancedMesh&&Fe.instancing===!1?Yt=!0:Pe.isInstancedMesh||Fe.instancing!==!0?Pe.isSkinnedMesh&&Fe.skinning===!1?Yt=!0:Pe.isSkinnedMesh||Fe.skinning!==!0?Pe.isInstancedMesh&&Fe.instancingColor===!0&&Pe.instanceColor===null||Pe.isInstancedMesh&&Fe.instancingColor===!1&&Pe.instanceColor!==null||Pe.isInstancedMesh&&Fe.instancingMorph===!0&&Pe.morphTexture===null||Pe.isInstancedMesh&&Fe.instancingMorph===!1&&Pe.morphTexture!==null||Fe.envMap!==es||Ue.fog===!0&&Fe.fog!==qt?Yt=!0:Fe.numClippingPlanes===void 0||Fe.numClippingPlanes===$e.numPlanes&&Fe.numIntersection===$e.numIntersection?(Fe.vertexAlphas!==Ad||Fe.vertexTangents!==Cd||Fe.morphTargets!==Rd||Fe.morphNormals!==Pd||Fe.morphColors!==Ld||Fe.toneMapping!==nh||Fe.morphTargetsCount!==Id)&&(Yt=!0):Yt=!0:Yt=!0:Yt=!0:Yt=!0:(Yt=!0,Fe.__version=Ue.version);let $i=Fe.currentProgram;Yt===!0&&($i=Qr(Ue,et,Pe));let sh=!1,fr=!1,Ga=!1,rt=$i.getUniforms(),Ri=Fe.uniforms;if(q.useProgram($i.program)&&(sh=!0,fr=!0,Ga=!0),Ue.id!==E&&(E=Ue.id,fr=!0),sh||_!==Ve){ne.reverseDepthBuffer?(R.copy(Ve.projectionMatrix),function(Qi){let Ke=Qi.elements;Ke[2]=.5*Ke[2]+.5*Ke[3],Ke[6]=.5*Ke[6]+.5*Ke[7],Ke[10]=.5*Ke[10]+.5*Ke[11],Ke[14]=.5*Ke[14]+.5*Ke[15]}(R),function(Qi){let Ke=Qi.elements;Ke[11]===-1?(Ke[10]=-Ke[10]-1,Ke[14]=-Ke[14]):(Ke[10]=-Ke[10],Ke[14]=1-Ke[14])}(R),rt.setValue(X,"projectionMatrix",R)):rt.setValue(X,"projectionMatrix",Ve.projectionMatrix),rt.setValue(X,"viewMatrix",Ve.matrixWorldInverse);let Ot=rt.map.cameraPosition;Ot!==void 0&&Ot.setValue(X,Y.setFromMatrixPosition(Ve.matrixWorld)),ne.logarithmicDepthBuffer&&rt.setValue(X,"logDepthBufFC",2/(Math.log(Ve.far+1)/Math.LN2)),(Ue.isMeshPhongMaterial||Ue.isMeshToonMaterial||Ue.isMeshLambertMaterial||Ue.isMeshBasicMaterial||Ue.isMeshStandardMaterial||Ue.isShaderMaterial)&&rt.setValue(X,"isOrthographic",Ve.isOrthographicCamera===!0),_!==Ve&&(_=Ve,fr=!0,Ga=!0)}if(Pe.isSkinnedMesh){rt.setOptional(X,Pe,"bindMatrix"),rt.setOptional(X,Pe,"bindMatrixInverse");let Ot=Pe.skeleton;Ot&&(Ot.boneTexture===null&&Ot.computeBoneTexture(),rt.setValue(X,"boneTexture",Ot.boneTexture,se))}Pe.isBatchedMesh&&(rt.setOptional(X,Pe,"batchingTexture"),rt.setValue(X,"batchingTexture",Pe._matricesTexture,se),rt.setOptional(X,Pe,"batchingIdTexture"),rt.setValue(X,"batchingIdTexture",Pe._indirectTexture,se),rt.setOptional(X,Pe,"batchingColorTexture"),Pe._colorsTexture!==null&&rt.setValue(X,"batchingColorTexture",Pe._colorsTexture,se));let Wa=pt.morphAttributes;Wa.position===void 0&&Wa.normal===void 0&&Wa.color===void 0||je.update(Pe,pt,$i),(fr||Fe.receiveShadow!==Pe.receiveShadow)&&(Fe.receiveShadow=Pe.receiveShadow,rt.setValue(X,"receiveShadow",Pe.receiveShadow)),Ue.isMeshGouraudMaterial&&Ue.envMap!==null&&(Ri.envMap.value=es,Ri.flipEnvMap.value=es.isCubeTexture&&es.isRenderTargetTexture===!1?-1:1),Ue.isMeshStandardMaterial&&Ue.envMap===null&&et.environment!==null&&(Ri.envMapIntensity.value=et.environmentIntensity),fr&&(rt.setValue(X,"toneMappingExposure",x.toneMappingExposure),Fe.needsLights&&(Zt=Ga,(li=Ri).ambientLightColor.needsUpdate=Zt,li.lightProbe.needsUpdate=Zt,li.directionalLights.needsUpdate=Zt,li.directionalLightShadows.needsUpdate=Zt,li.pointLights.needsUpdate=Zt,li.pointLightShadows.needsUpdate=Zt,li.spotLights.needsUpdate=Zt,li.spotLightShadows.needsUpdate=Zt,li.rectAreaLights.needsUpdate=Zt,li.hemisphereLights.needsUpdate=Zt),qt&&Ue.fog===!0&&_e.refreshFogUniforms(Ri,qt),_e.refreshMaterialUniforms(Ri,Ue,ee,j,g.state.transmissionRenderTarget[Ve.id]),Gn.upload(X,th(Fe),Ri,se));var li,Zt;if(Ue.isShaderMaterial&&Ue.uniformsNeedUpdate===!0&&(Gn.upload(X,th(Fe),Ri,se),Ue.uniformsNeedUpdate=!1),Ue.isSpriteMaterial&&rt.setValue(X,"center",Pe.center),rt.setValue(X,"modelViewMatrix",Pe.modelViewMatrix),rt.setValue(X,"normalMatrix",Pe.normalMatrix),rt.setValue(X,"modelMatrix",Pe.matrixWorld),Ue.isShaderMaterial||Ue.isRawShaderMaterial){let Ot=Ue.uniformsGroups;for(let Qi=0,Ke=Ot.length;Qi<Ke;Qi++){let ah=Ot[Qi];Zi.update(ah,$i),Zi.bind(ah,$i)}}return $i}(U,K,Q,ae,J);q.setMaterial(ae,pe);let Se=Q.index,Re=1;if(ae.wireframe===!0){if(Se=Ce.getWireframeAttribute(Q),Se===void 0)return;Re=2}let Ae=Q.drawRange,Ee=Q.attributes.position,ke=Ae.start*Re,nt=(Ae.start+Ae.count)*Re;he!==null&&(ke=Math.max(ke,he.start*Re),nt=Math.min(nt,(he.start+he.count)*Re)),Se!==null?(ke=Math.max(ke,0),nt=Math.min(nt,Se.count)):Ee!=null&&(ke=Math.max(ke,0),nt=Math.min(nt,Ee.count));let Qe=nt-ke;if(Qe<0||Qe===1/0)return;let ut;mi.setup(J,ae,ve,Q,Se);let Ye=Jr;if(Se!==null&&(ut=ge.get(Se),Ye=Tn,Ye.setIndex(ut)),J.isMesh)ae.wireframe===!0?(q.setLineWidth(ae.wireframeLinewidth*H()),Ye.setMode(X.LINES)):Ye.setMode(X.TRIANGLES);else if(J.isLine){let Ve=ae.linewidth;Ve===void 0&&(Ve=1),q.setLineWidth(Ve*H()),J.isLineSegments?Ye.setMode(X.LINES):J.isLineLoop?Ye.setMode(X.LINE_LOOP):Ye.setMode(X.LINE_STRIP)}else J.isPoints?Ye.setMode(X.POINTS):J.isSprite&&Ye.setMode(X.TRIANGLES);if(J.isBatchedMesh)if(J._multiDrawInstances!==null)Ye.renderMultiDrawInstances(J._multiDrawStarts,J._multiDrawCounts,J._multiDrawCount,J._multiDrawInstances);else if(V.get("WEBGL_multi_draw"))Ye.renderMultiDraw(J._multiDrawStarts,J._multiDrawCounts,J._multiDrawCount);else{let Ve=J._multiDrawStarts,et=J._multiDrawCounts,pt=J._multiDrawCount,Ue=Se?ge.get(Se).bytesPerElement:1,Pe=ce.get(ae).currentProgram.getUniforms();for(let qt=0;qt<pt;qt++)Pe.setValue(X,"_gl_DrawID",qt),Ye.render(Ve[qt]/Ue,et[qt])}else if(J.isInstancedMesh)Ye.renderInstances(ke,Qe,J.count);else if(Q.isInstancedBufferGeometry){let Ve=Q._maxInstanceCount!==void 0?Q._maxInstanceCount:1/0,et=Math.min(Q.instanceCount,Ve);Ye.renderInstances(ke,Qe,et)}else Ye.render(ke,Qe)},this.compile=function(U,K,Q=null){Q===null&&(Q=U),g=We.get(Q),g.init(K),y.push(g),Q.traverseVisible(function(J){J.isLight&&J.layers.test(K.layers)&&(g.pushLight(J),J.castShadow&&g.pushShadow(J))}),U!==Q&&U.traverseVisible(function(J){J.isLight&&J.layers.test(K.layers)&&(g.pushLight(J),J.castShadow&&g.pushShadow(J))}),g.setupLights();let ae=new Set;return U.traverse(function(J){if(!(J.isMesh||J.isPoints||J.isLine||J.isSprite))return;let he=J.material;if(he)if(Array.isArray(he))for(let pe=0;pe<he.length;pe++){let ve=he[pe];Zc(ve,Q,J),ae.add(ve)}else Zc(he,Q,J),ae.add(he)}),y.pop(),g=null,ae},this.compileAsync=function(U,K,Q=null){let ae=this.compile(U,K,Q);return new Promise(J=>{function he(){ae.forEach(function(pe){ce.get(pe).currentProgram.isReady()&&ae.delete(pe)}),ae.size!==0?setTimeout(he,10):J(U)}V.get("KHR_parallel_shader_compile")!==null?he():setTimeout(he,10)})};let Va=null;function Kc(){Ji.stop()}function Jc(){Ji.start()}let Ji=new Cu;function Ha(U,K,Q,ae){if(U.visible===!1)return;if(U.layers.test(K.layers)){if(U.isGroup)Q=U.renderOrder;else if(U.isLOD)U.autoUpdate===!0&&U.update(K);else if(U.isLight)g.pushLight(U),U.castShadow&&g.pushShadow(U);else if(U.isSprite){if(!U.frustumCulled||te.intersectsSprite(U)){ae&&F.setFromMatrixPosition(U.matrixWorld).applyMatrix4(B);let he=Ne.update(U),pe=U.material;pe.visible&&v.push(U,he,pe,Q,F.z,null)}}else if((U.isMesh||U.isLine||U.isPoints)&&(!U.frustumCulled||te.intersectsObject(U))){let he=Ne.update(U),pe=U.material;if(ae&&(U.boundingSphere!==void 0?(U.boundingSphere===null&&U.computeBoundingSphere(),F.copy(U.boundingSphere.center)):(he.boundingSphere===null&&he.computeBoundingSphere(),F.copy(he.boundingSphere.center)),F.applyMatrix4(U.matrixWorld).applyMatrix4(B)),Array.isArray(pe)){let ve=he.groups;for(let Se=0,Re=ve.length;Se<Re;Se++){let Ae=ve[Se],Ee=pe[Ae.materialIndex];Ee&&Ee.visible&&v.push(U,he,Ee,Q,F.z,Ae)}}else pe.visible&&v.push(U,he,pe,Q,F.z,null)}}let J=U.children;for(let he=0,pe=J.length;he<pe;he++)Ha(J[he],K,Q,ae)}function $c(U,K,Q,ae){let J=U.opaque,he=U.transmissive,pe=U.transparent;g.setupLightsView(Q),oe===!0&&$e.setGlobalState(x.clippingPlanes,Q),ae&&q.viewport(T.copy(ae)),J.length>0&&$r(J,K,Q),he.length>0&&$r(he,K,Q),pe.length>0&&$r(pe,K,Q),q.buffers.depth.setTest(!0),q.buffers.depth.setMask(!0),q.buffers.color.setMask(!0),q.setPolygonOffset(!1)}function Qc(U,K,Q,ae){if((Q.isScene===!0?Q.overrideMaterial:null)!==null)return;g.state.transmissionRenderTarget[ae.id]===void 0&&(g.state.transmissionRenderTarget[ae.id]=new ti(1,1,{generateMipmaps:!0,type:V.has("EXT_color_buffer_half_float")||V.has("EXT_color_buffer_float")?vn:Si,minFilter:kn,samples:4,stencilBuffer:s,resolveDepthBuffer:!1,resolveStencilBuffer:!1,colorSpace:Ge.workingColorSpace}));let J=g.state.transmissionRenderTarget[ae.id],he=ae.viewport||T;J.setSize(he.z,he.w);let pe=x.getRenderTarget();x.setRenderTarget(J),x.getClearColor(I),D=x.getClearAlpha(),D<1&&x.setClearColor(16777215,.5),x.clear(),P&&Oe.render(Q);let ve=x.toneMapping;x.toneMapping=Oi;let Se=ae.viewport;if(ae.viewport!==void 0&&(ae.viewport=void 0),g.setupLightsView(ae),oe===!0&&$e.setGlobalState(x.clippingPlanes,ae),$r(U,Q,ae),se.updateMultisampleRenderTarget(J),se.updateRenderTargetMipmap(J),V.has("WEBGL_multisampled_render_to_texture")===!1){let Re=!1;for(let Ae=0,Ee=K.length;Ae<Ee;Ae++){let ke=K[Ae],nt=ke.object,Qe=ke.geometry,ut=ke.material,Ye=ke.group;if(ut.side===2&&nt.layers.test(ae.layers)){let Ve=ut.side;ut.side=Tt,ut.needsUpdate=!0,eh(nt,Q,ae,Qe,ut,Ye),ut.side=Ve,ut.needsUpdate=!0,Re=!0}}Re===!0&&(se.updateMultisampleRenderTarget(J),se.updateRenderTargetMipmap(J))}x.setRenderTarget(pe),x.setClearColor(I,D),Se!==void 0&&(ae.viewport=Se),x.toneMapping=ve}function $r(U,K,Q){let ae=K.isScene===!0?K.overrideMaterial:null;for(let J=0,he=U.length;J<he;J++){let pe=U[J],ve=pe.object,Se=pe.geometry,Re=ae===null?pe.material:ae,Ae=pe.group;ve.layers.test(Q.layers)&&eh(ve,K,Q,Se,Re,Ae)}}function eh(U,K,Q,ae,J,he){U.onBeforeRender(x,K,Q,ae,J,he),U.modelViewMatrix.multiplyMatrices(Q.matrixWorldInverse,U.matrixWorld),U.normalMatrix.getNormalMatrix(U.modelViewMatrix),J.onBeforeRender(x,K,Q,ae,U,he),J.transparent===!0&&J.side===2&&J.forceSinglePass===!1?(J.side=Tt,J.needsUpdate=!0,x.renderBufferDirect(Q,K,ae,J,U,he),J.side=Bi,J.needsUpdate=!0,x.renderBufferDirect(Q,K,ae,J,U,he),J.side=2):x.renderBufferDirect(Q,K,ae,J,U,he),U.onAfterRender(x,K,Q,ae,J,he)}function Qr(U,K,Q){K.isScene!==!0&&(K=k);let ae=ce.get(U),J=g.state.lights,he=g.state.shadowsArray,pe=J.state.version,ve=De.getParameters(U,J.state,he,K,Q),Se=De.getProgramCacheKey(ve),Re=ae.programs;ae.environment=U.isMeshStandardMaterial?K.environment:null,ae.fog=K.fog,ae.envMap=(U.isMeshStandardMaterial?me:de).get(U.envMap||ae.environment),ae.envMapRotation=ae.environment!==null&&U.envMap===null?K.environmentRotation:U.envMapRotation,Re===void 0&&(U.addEventListener("dispose",Yc),Re=new Map,ae.programs=Re);let Ae=Re.get(Se);if(Ae!==void 0){if(ae.currentProgram===Ae&&ae.lightsStateVersion===pe)return ih(U,ve),Ae}else ve.uniforms=De.getUniforms(U),U.onBeforeCompile(ve,x),Ae=De.acquireProgram(ve,Se),Re.set(Se,Ae),ae.uniforms=ve.uniforms;let Ee=ae.uniforms;return(U.isShaderMaterial||U.isRawShaderMaterial)&&U.clipping!==!0||(Ee.clippingPlanes=$e.uniform),ih(U,ve),ae.needsLights=function(ke){return ke.isMeshLambertMaterial||ke.isMeshToonMaterial||ke.isMeshPhongMaterial||ke.isMeshStandardMaterial||ke.isShadowMaterial||ke.isShaderMaterial&&ke.lights===!0}(U),ae.lightsStateVersion=pe,ae.needsLights&&(Ee.ambientLightColor.value=J.state.ambient,Ee.lightProbe.value=J.state.probe,Ee.directionalLights.value=J.state.directional,Ee.directionalLightShadows.value=J.state.directionalShadow,Ee.spotLights.value=J.state.spot,Ee.spotLightShadows.value=J.state.spotShadow,Ee.rectAreaLights.value=J.state.rectArea,Ee.ltc_1.value=J.state.rectAreaLTC1,Ee.ltc_2.value=J.state.rectAreaLTC2,Ee.pointLights.value=J.state.point,Ee.pointLightShadows.value=J.state.pointShadow,Ee.hemisphereLights.value=J.state.hemi,Ee.directionalShadowMap.value=J.state.directionalShadowMap,Ee.directionalShadowMatrix.value=J.state.directionalShadowMatrix,Ee.spotShadowMap.value=J.state.spotShadowMap,Ee.spotLightMatrix.value=J.state.spotLightMatrix,Ee.spotLightMap.value=J.state.spotLightMap,Ee.pointShadowMap.value=J.state.pointShadowMap,Ee.pointShadowMatrix.value=J.state.pointShadowMatrix),ae.currentProgram=Ae,ae.uniformsList=null,Ae}function th(U){if(U.uniformsList===null){let K=U.currentProgram.getUniforms();U.uniformsList=Gn.seqWithValue(K.seq,U.uniforms)}return U.uniformsList}function ih(U,K){let Q=ce.get(U);Q.outputColorSpace=K.outputColorSpace,Q.batching=K.batching,Q.batchingColor=K.batchingColor,Q.instancing=K.instancing,Q.instancingColor=K.instancingColor,Q.instancingMorph=K.instancingMorph,Q.skinning=K.skinning,Q.morphTargets=K.morphTargets,Q.morphNormals=K.morphNormals,Q.morphColors=K.morphColors,Q.morphTargetsCount=K.morphTargetsCount,Q.numClippingPlanes=K.numClippingPlanes,Q.numIntersection=K.numClipIntersection,Q.vertexAlphas=K.vertexAlphas,Q.vertexTangents=K.vertexTangents,Q.toneMapping=K.toneMapping}Ji.setAnimationLoop(function(U){Va&&Va(U)}),typeof self<"u"&&Ji.setContext(self),this.setAnimationLoop=function(U){Va=U,ht.setAnimationLoop(U),U===null?Ji.stop():Ji.start()},ht.addEventListener("sessionstart",Kc),ht.addEventListener("sessionend",Jc),this.render=function(U,K){if(K!==void 0&&K.isCamera!==!0)return void console.error("THREE.WebGLRenderer.render: camera is not an instance of THREE.Camera.");if(M===!0)return;if(U.matrixWorldAutoUpdate===!0&&U.updateMatrixWorld(),K.parent===null&&K.matrixWorldAutoUpdate===!0&&K.updateMatrixWorld(),ht.enabled===!0&&ht.isPresenting===!0&&(ht.cameraAutoUpdate===!0&&ht.updateCamera(K),K=ht.getCamera()),U.isScene===!0&&U.onBeforeRender(x,U,K,S),g=We.get(U,y.length),g.init(K),y.push(g),B.multiplyMatrices(K.projectionMatrix,K.matrixWorldInverse),te.setFromProjectionMatrix(B),N=this.localClippingEnabled,oe=$e.init(this.clippingPlanes,N),v=ze.get(U,f.length),v.init(),f.push(v),ht.enabled===!0&&ht.isPresenting===!0){let he=x.xr.getDepthSensingMesh();he!==null&&Ha(he,K,-1/0,x.sortObjects)}Ha(U,K,0,x.sortObjects),v.finish(),x.sortObjects===!0&&v.sort($,W),P=ht.enabled===!1||ht.isPresenting===!1||ht.hasDepthSensing()===!1,P&&Oe.addToRenderList(v,U),this.info.render.frame++,oe===!0&&$e.beginShadows();let Q=g.state.shadowsArray;ye.render(Q,U,K),oe===!0&&$e.endShadows(),this.info.autoReset===!0&&this.info.reset();let ae=v.opaque,J=v.transmissive;if(g.setupLights(),K.isArrayCamera){let he=K.cameras;if(J.length>0)for(let pe=0,ve=he.length;pe<ve;pe++)Qc(ae,J,U,he[pe]);P&&Oe.render(U);for(let pe=0,ve=he.length;pe<ve;pe++){let Se=he[pe];$c(v,U,Se,Se.viewport)}}else J.length>0&&Qc(ae,J,U,K),P&&Oe.render(U),$c(v,U,K);S!==null&&(se.updateMultisampleRenderTarget(S),se.updateRenderTargetMipmap(S)),U.isScene===!0&&U.onAfterRender(x,U,K),mi.resetDefaultState(),E=-1,_=null,y.pop(),y.length>0?(g=y[y.length-1],oe===!0&&$e.setGlobalState(x.clippingPlanes,g.state.camera)):g=null,f.pop(),v=f.length>0?f[f.length-1]:null},this.getActiveCubeFace=function(){return A},this.getActiveMipmapLevel=function(){return b},this.getRenderTarget=function(){return S},this.setRenderTargetTextures=function(U,K,Q){ce.get(U.texture).__webglTexture=K,ce.get(U.depthTexture).__webglTexture=Q;let ae=ce.get(U);ae.__hasExternalTextures=!0,ae.__autoAllocateDepthBuffer=Q===void 0,ae.__autoAllocateDepthBuffer||V.has("WEBGL_multisampled_render_to_texture")===!0&&(console.warn("THREE.WebGLRenderer: Render-to-texture extension was disabled because an external texture was provided"),ae.__useRenderToTexture=!1)},this.setRenderTargetFramebuffer=function(U,K){let Q=ce.get(U);Q.__webglFramebuffer=K,Q.__useDefaultFramebuffer=K===void 0},this.setRenderTarget=function(U,K=0,Q=0){S=U,A=K,b=Q;let ae=!0,J=null,he=!1,pe=!1;if(U){let ve=ce.get(U);if(ve.__useDefaultFramebuffer!==void 0)q.bindFramebuffer(X.FRAMEBUFFER,null),ae=!1;else if(ve.__webglFramebuffer===void 0)se.setupRenderTarget(U);else if(ve.__hasExternalTextures)se.rebindTextures(U,ce.get(U.texture).__webglTexture,ce.get(U.depthTexture).__webglTexture);else if(U.depthBuffer){let Ae=U.depthTexture;if(ve.__boundDepthTexture!==Ae){if(Ae!==null&&ce.has(Ae)&&(U.width!==Ae.image.width||U.height!==Ae.image.height))throw new Error("WebGLRenderTarget: Attached DepthTexture is initialized to the incorrect size.");se.setupDepthRenderbuffer(U)}}let Se=U.texture;(Se.isData3DTexture||Se.isDataArrayTexture||Se.isCompressedArrayTexture)&&(pe=!0);let Re=ce.get(U).__webglFramebuffer;U.isWebGLCubeRenderTarget?(J=Array.isArray(Re[K])?Re[K][Q]:Re[K],he=!0):J=U.samples>0&&se.useMultisampledRTT(U)===!1?ce.get(U).__webglMultisampledFramebuffer:Array.isArray(Re)?Re[Q]:Re,T.copy(U.viewport),w.copy(U.scissor),C=U.scissorTest}else T.copy(ie).multiplyScalar(ee).floor(),w.copy(G).multiplyScalar(ee).floor(),C=Z;if(q.bindFramebuffer(X.FRAMEBUFFER,J)&&ae&&q.drawBuffers(U,J),q.viewport(T),q.scissor(w),q.setScissorTest(C),he){let ve=ce.get(U.texture);X.framebufferTexture2D(X.FRAMEBUFFER,X.COLOR_ATTACHMENT0,X.TEXTURE_CUBE_MAP_POSITIVE_X+K,ve.__webglTexture,Q)}else if(pe){let ve=ce.get(U.texture),Se=K||0;X.framebufferTextureLayer(X.FRAMEBUFFER,X.COLOR_ATTACHMENT0,ve.__webglTexture,Q||0,Se)}E=-1},this.readRenderTargetPixels=function(U,K,Q,ae,J,he,pe){if(!U||!U.isWebGLRenderTarget)return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let ve=ce.get(U).__webglFramebuffer;if(U.isWebGLCubeRenderTarget&&pe!==void 0&&(ve=ve[pe]),ve){q.bindFramebuffer(X.FRAMEBUFFER,ve);try{let Se=U.texture,Re=Se.format,Ae=Se.type;if(!ne.textureFormatReadable(Re))return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");if(!ne.textureTypeReadable(Ae))return void console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");K>=0&&K<=U.width-ae&&Q>=0&&Q<=U.height-J&&X.readPixels(K,Q,ae,J,Ct.convert(Re),Ct.convert(Ae),he)}finally{let Se=S!==null?ce.get(S).__webglFramebuffer:null;q.bindFramebuffer(X.FRAMEBUFFER,Se)}}},this.readRenderTargetPixelsAsync=async function(U,K,Q,ae,J,he,pe){if(!U||!U.isWebGLRenderTarget)throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let ve=ce.get(U).__webglFramebuffer;if(U.isWebGLCubeRenderTarget&&pe!==void 0&&(ve=ve[pe]),ve){let Se=U.texture,Re=Se.format,Ae=Se.type;if(!ne.textureFormatReadable(Re))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");if(!ne.textureTypeReadable(Ae))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");if(K>=0&&K<=U.width-ae&&Q>=0&&Q<=U.height-J){q.bindFramebuffer(X.FRAMEBUFFER,ve);let Ee=X.createBuffer();X.bindBuffer(X.PIXEL_PACK_BUFFER,Ee),X.bufferData(X.PIXEL_PACK_BUFFER,he.byteLength,X.STREAM_READ),X.readPixels(K,Q,ae,J,Ct.convert(Re),Ct.convert(Ae),0);let ke=S!==null?ce.get(S).__webglFramebuffer:null;q.bindFramebuffer(X.FRAMEBUFFER,ke);let nt=X.fenceSync(X.SYNC_GPU_COMMANDS_COMPLETE,0);return X.flush(),await function(Qe,ut,Ye){return new Promise(function(Ve,et){setTimeout(function pt(){switch(Qe.clientWaitSync(ut,Qe.SYNC_FLUSH_COMMANDS_BIT,0)){case Qe.WAIT_FAILED:et();break;case Qe.TIMEOUT_EXPIRED:setTimeout(pt,Ye);break;default:Ve()}},Ye)})}(X,nt,4),X.bindBuffer(X.PIXEL_PACK_BUFFER,Ee),X.getBufferSubData(X.PIXEL_PACK_BUFFER,0,he),X.deleteBuffer(Ee),X.deleteSync(nt),he}throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.")}},this.copyFramebufferToTexture=function(U,K=null,Q=0){U.isTexture!==!0&&(Fs("WebGLRenderer: copyFramebufferToTexture function signature has changed."),K=arguments[0]||null,U=arguments[1]);let ae=Math.pow(2,-Q),J=Math.floor(U.image.width*ae),he=Math.floor(U.image.height*ae),pe=K!==null?K.x:0,ve=K!==null?K.y:0;se.setTexture2D(U,0),X.copyTexSubImage2D(X.TEXTURE_2D,Q,0,0,pe,ve,J,he),q.unbindTexture()},this.copyTextureToTexture=function(U,K,Q=null,ae=null,J=0){let he,pe,ve,Se,Re,Ae;U.isTexture!==!0&&(Fs("WebGLRenderer: copyTextureToTexture function signature has changed."),ae=arguments[0]||null,U=arguments[1],K=arguments[2],J=arguments[3]||0,Q=null),Q!==null?(he=Q.max.x-Q.min.x,pe=Q.max.y-Q.min.y,ve=Q.min.x,Se=Q.min.y):(he=U.image.width,pe=U.image.height,ve=0,Se=0),ae!==null?(Re=ae.x,Ae=ae.y):(Re=0,Ae=0);let Ee=Ct.convert(K.format),ke=Ct.convert(K.type);se.setTexture2D(K,0),X.pixelStorei(X.UNPACK_FLIP_Y_WEBGL,K.flipY),X.pixelStorei(X.UNPACK_PREMULTIPLY_ALPHA_WEBGL,K.premultiplyAlpha),X.pixelStorei(X.UNPACK_ALIGNMENT,K.unpackAlignment);let nt=X.getParameter(X.UNPACK_ROW_LENGTH),Qe=X.getParameter(X.UNPACK_IMAGE_HEIGHT),ut=X.getParameter(X.UNPACK_SKIP_PIXELS),Ye=X.getParameter(X.UNPACK_SKIP_ROWS),Ve=X.getParameter(X.UNPACK_SKIP_IMAGES),et=U.isCompressedTexture?U.mipmaps[J]:U.image;X.pixelStorei(X.UNPACK_ROW_LENGTH,et.width),X.pixelStorei(X.UNPACK_IMAGE_HEIGHT,et.height),X.pixelStorei(X.UNPACK_SKIP_PIXELS,ve),X.pixelStorei(X.UNPACK_SKIP_ROWS,Se),U.isDataTexture?X.texSubImage2D(X.TEXTURE_2D,J,Re,Ae,he,pe,Ee,ke,et.data):U.isCompressedTexture?X.compressedTexSubImage2D(X.TEXTURE_2D,J,Re,Ae,et.width,et.height,Ee,et.data):X.texSubImage2D(X.TEXTURE_2D,J,Re,Ae,he,pe,Ee,ke,et),X.pixelStorei(X.UNPACK_ROW_LENGTH,nt),X.pixelStorei(X.UNPACK_IMAGE_HEIGHT,Qe),X.pixelStorei(X.UNPACK_SKIP_PIXELS,ut),X.pixelStorei(X.UNPACK_SKIP_ROWS,Ye),X.pixelStorei(X.UNPACK_SKIP_IMAGES,Ve),J===0&&K.generateMipmaps&&X.generateMipmap(X.TEXTURE_2D),q.unbindTexture()},this.copyTextureToTexture3D=function(U,K,Q=null,ae=null,J=0){let he,pe,ve,Se,Re,Ae,Ee,ke,nt;U.isTexture!==!0&&(Fs("WebGLRenderer: copyTextureToTexture3D function signature has changed."),Q=arguments[0]||null,ae=arguments[1]||null,U=arguments[2],K=arguments[3],J=arguments[4]||0);let Qe=U.isCompressedTexture?U.mipmaps[J]:U.image;Q!==null?(he=Q.max.x-Q.min.x,pe=Q.max.y-Q.min.y,ve=Q.max.z-Q.min.z,Se=Q.min.x,Re=Q.min.y,Ae=Q.min.z):(he=Qe.width,pe=Qe.height,ve=Qe.depth,Se=0,Re=0,Ae=0),ae!==null?(Ee=ae.x,ke=ae.y,nt=ae.z):(Ee=0,ke=0,nt=0);let ut=Ct.convert(K.format),Ye=Ct.convert(K.type),Ve;if(K.isData3DTexture)se.setTexture3D(K,0),Ve=X.TEXTURE_3D;else{if(!K.isDataArrayTexture&&!K.isCompressedArrayTexture)return void console.warn("THREE.WebGLRenderer.copyTextureToTexture3D: only supports THREE.DataTexture3D and THREE.DataTexture2DArray.");se.setTexture2DArray(K,0),Ve=X.TEXTURE_2D_ARRAY}X.pixelStorei(X.UNPACK_FLIP_Y_WEBGL,K.flipY),X.pixelStorei(X.UNPACK_PREMULTIPLY_ALPHA_WEBGL,K.premultiplyAlpha),X.pixelStorei(X.UNPACK_ALIGNMENT,K.unpackAlignment);let et=X.getParameter(X.UNPACK_ROW_LENGTH),pt=X.getParameter(X.UNPACK_IMAGE_HEIGHT),Ue=X.getParameter(X.UNPACK_SKIP_PIXELS),Pe=X.getParameter(X.UNPACK_SKIP_ROWS),qt=X.getParameter(X.UNPACK_SKIP_IMAGES);X.pixelStorei(X.UNPACK_ROW_LENGTH,Qe.width),X.pixelStorei(X.UNPACK_IMAGE_HEIGHT,Qe.height),X.pixelStorei(X.UNPACK_SKIP_PIXELS,Se),X.pixelStorei(X.UNPACK_SKIP_ROWS,Re),X.pixelStorei(X.UNPACK_SKIP_IMAGES,Ae),U.isDataTexture||U.isData3DTexture?X.texSubImage3D(Ve,J,Ee,ke,nt,he,pe,ve,ut,Ye,Qe.data):K.isCompressedArrayTexture?X.compressedTexSubImage3D(Ve,J,Ee,ke,nt,he,pe,ve,ut,Qe.data):X.texSubImage3D(Ve,J,Ee,ke,nt,he,pe,ve,ut,Ye,Qe),X.pixelStorei(X.UNPACK_ROW_LENGTH,et),X.pixelStorei(X.UNPACK_IMAGE_HEIGHT,pt),X.pixelStorei(X.UNPACK_SKIP_PIXELS,Ue),X.pixelStorei(X.UNPACK_SKIP_ROWS,Pe),X.pixelStorei(X.UNPACK_SKIP_IMAGES,qt),J===0&&K.generateMipmaps&&X.generateMipmap(Ve),q.unbindTexture()},this.initRenderTarget=function(U){ce.get(U).__webglFramebuffer===void 0&&se.setupRenderTarget(U)},this.initTexture=function(U){U.isCubeTexture?se.setTextureCube(U,0):U.isData3DTexture?se.setTexture3D(U,0):U.isDataArrayTexture||U.isCompressedArrayTexture?se.setTexture2DArray(U,0):se.setTexture2D(U,0),q.unbindTexture()},this.resetState=function(){A=0,b=0,S=null,q.reset(),mi.reset()},typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}get coordinateSystem(){return Yn}get outputColorSpace(){return this._outputColorSpace}set outputColorSpace(e){this._outputColorSpace=e;let t=this.getContext();t.drawingBufferColorSpace=e===pc?"display-p3":"srgb",t.unpackColorSpace=Ge.workingColorSpace===ua?"display-p3":"srgb"}};var Ir=class extends xt{constructor(){super(),this.isScene=!0,this.type="Scene",this.background=null,this.environment=null,this.fog=null,this.backgroundBlurriness=0,this.backgroundIntensity=1,this.backgroundRotation=new Ht,this.environmentIntensity=1,this.environmentRotation=new Ht,this.overrideMaterial=null,typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}copy(e,t){return super.copy(e,t),e.background!==null&&(this.background=e.background.clone()),e.environment!==null&&(this.environment=e.environment.clone()),e.fog!==null&&(this.fog=e.fog.clone()),this.backgroundBlurriness=e.backgroundBlurriness,this.backgroundIntensity=e.backgroundIntensity,this.backgroundRotation.copy(e.backgroundRotation),this.environmentIntensity=e.environmentIntensity,this.environmentRotation.copy(e.environmentRotation),e.overrideMaterial!==null&&(this.overrideMaterial=e.overrideMaterial.clone()),this.matrixAutoUpdate=e.matrixAutoUpdate,this}toJSON(e){let t=super.toJSON(e);return this.fog!==null&&(t.object.fog=this.fog.toJSON()),this.backgroundBlurriness>0&&(t.object.backgroundBlurriness=this.backgroundBlurriness),this.backgroundIntensity!==1&&(t.object.backgroundIntensity=this.backgroundIntensity),t.object.backgroundRotation=this.backgroundRotation.toArray(),this.environmentIntensity!==1&&(t.object.environmentIntensity=this.environmentIntensity),t.object.environmentRotation=this.environmentRotation.toArray(),t}};var Tm=new L;var Em=new L,Am=new L,Cm=new L,Rm=new le,Pm=new le,Lm=new fe,Im=new L,Um=new L,Dm=new L,Nm=new le,Om=new le,Fm=new le;var Bm=new L,zm=new L;var km=new L,Vm=new He,Hm=new He,Gm=new L,Wm=new fe,jm=new L,Xm=new pi,qm=new fe,Ym=new un;var Ks=class extends Et{constructor(e=null,t=1,n=1,r,s,a,o,l,c=1003,h=1003,d,u){super(null,a,o,l,c,h,r,s,d,u),this.isDataTexture=!0,this.image={data:e,width:t,height:n},this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}},Zm=new fe,Km=new fe;var Jm=new fe,$m=new fe;var Qm=new Vt,eg=new fe,tg=new it,ig=new pi;var Tl=class{constructor(){this.index=0,this.pool=[],this.list=[]}push(e,t,n){let r=this.pool,s=this.list;this.index>=r.length&&r.push({start:-1,count:-1,z:-1,index:-1});let a=r[this.index];s.push(a),this.index++,a.start=e.start,a.count=e.count,a.z=t,a.index=n}reset(){this.list.length=0,this.index=0}},ng=new fe,rg=new fe,sg=new fe,ag=new we(1,1,1),og=new fe,lg=new Kn,cg=new Vt,hg=new pi,ug=new L,dg=new L,pg=new L,fg=new Tl,mg=new it;var gg=new L,vg=new L,yg=new fe,xg=new un,_g=new pi,Mg=new L,bg=new L;var Sg=new L,wg=new L;var El=class extends ki{constructor(e){super(),this.isPointsMaterial=!0,this.type="PointsMaterial",this.color=new we(16777215),this.map=null,this.alphaMap=null,this.size=1,this.sizeAttenuation=!0,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.alphaMap=e.alphaMap,this.size=e.size,this.sizeAttenuation=e.sizeAttenuation,this.fog=e.fog,this}},$h=new fe,Al=new un,bs=new pi,Ss=new L,Js=class extends xt{constructor(e=new Xe,t=new El){super(),this.isPoints=!0,this.type="Points",this.geometry=e,this.material=t,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}raycast(e,t){let n=this.geometry,r=this.matrixWorld,s=e.params.Points.threshold,a=n.drawRange;if(n.boundingSphere===null&&n.computeBoundingSphere(),bs.copy(n.boundingSphere),bs.applyMatrix4(r),bs.radius+=s,e.ray.intersectsSphere(bs)===!1)return;$h.copy(r).invert(),Al.copy(e.ray).applyMatrix4($h);let o=s/((this.scale.x+this.scale.y+this.scale.z)/3),l=o*o,c=n.index,h=n.attributes.position;if(c!==null)for(let d=Math.max(0,a.start),u=Math.min(c.count,a.start+a.count);d<u;d++){let p=c.getX(d);Ss.fromBufferAttribute(h,p),Qh(Ss,p,l,r,e,t,this)}else for(let d=Math.max(0,a.start),u=Math.min(h.count,a.start+a.count);d<u;d++)Ss.fromBufferAttribute(h,d),Qh(Ss,d,l,r,e,t,this)}updateMorphTargets(){let e=this.geometry.morphAttributes,t=Object.keys(e);if(t.length>0){let n=e[t[0]];if(n!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,s=n.length;r<s;r++){let a=n[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[a]=r}}}}};function Qh(i,e,t,n,r,s,a){let o=Al.distanceSqToPoint(i);if(o<t){let l=new L;Al.closestPointToPoint(i,l),l.applyMatrix4(n);let c=r.ray.origin.distanceTo(l);if(c<r.near||c>r.far)return;s.push({distance:c,distanceToRay:Math.sqrt(o),point:l,index:e,face:null,faceIndex:null,barycoord:null,object:a})}}var er=class extends Et{constructor(e,t,n,r,s,a,o,l,c){super(e,t,n,r,s,a,o,l,c),this.isCanvasTexture=!0,this.needsUpdate=!0}},Gt=class{constructor(){this.type="Curve",this.arcLengthDivisions=200}getPoint(){return console.warn("THREE.Curve: .getPoint() not implemented."),null}getPointAt(e,t){let n=this.getUtoTmapping(e);return this.getPoint(n,t)}getPoints(e=5){let t=[];for(let n=0;n<=e;n++)t.push(this.getPoint(n/e));return t}getSpacedPoints(e=5){let t=[];for(let n=0;n<=e;n++)t.push(this.getPointAt(n/e));return t}getLength(){let e=this.getLengths();return e[e.length-1]}getLengths(e=this.arcLengthDivisions){if(this.cacheArcLengths&&this.cacheArcLengths.length===e+1&&!this.needsUpdate)return this.cacheArcLengths;this.needsUpdate=!1;let t=[],n,r=this.getPoint(0),s=0;t.push(0);for(let a=1;a<=e;a++)n=this.getPoint(a/e),s+=n.distanceTo(r),t.push(s),r=n;return this.cacheArcLengths=t,t}updateArcLengths(){this.needsUpdate=!0,this.getLengths()}getUtoTmapping(e,t){let n=this.getLengths(),r=0,s=n.length,a;a=t||e*n[s-1];let o,l=0,c=s-1;for(;l<=c;)if(r=Math.floor(l+(c-l)/2),o=n[r]-a,o<0)l=r+1;else{if(!(o>0)){c=r;break}c=r-1}if(r=c,n[r]===a)return r/(s-1);let h=n[r];return(r+(a-h)/(n[r+1]-h))/(s-1)}getTangent(e,t){let r=e-1e-4,s=e+1e-4;r<0&&(r=0),s>1&&(s=1);let a=this.getPoint(r),o=this.getPoint(s),l=t||(a.isVector2?new le:new L);return l.copy(o).sub(a).normalize(),l}getTangentAt(e,t){let n=this.getUtoTmapping(e);return this.getTangent(n,t)}computeFrenetFrames(e,t){let n=new L,r=[],s=[],a=[],o=new L,l=new fe;for(let p=0;p<=e;p++){let m=p/e;r[p]=this.getTangentAt(m,new L)}s[0]=new L,a[0]=new L;let c=Number.MAX_VALUE,h=Math.abs(r[0].x),d=Math.abs(r[0].y),u=Math.abs(r[0].z);h<=c&&(c=h,n.set(1,0,0)),d<=c&&(c=d,n.set(0,1,0)),u<=c&&n.set(0,0,1),o.crossVectors(r[0],n).normalize(),s[0].crossVectors(r[0],o),a[0].crossVectors(r[0],s[0]);for(let p=1;p<=e;p++){if(s[p]=s[p-1].clone(),a[p]=a[p-1].clone(),o.crossVectors(r[p-1],r[p]),o.length()>Number.EPSILON){o.normalize();let m=Math.acos(ft(r[p-1].dot(r[p]),-1,1));s[p].applyMatrix4(l.makeRotationAxis(o,m))}a[p].crossVectors(r[p],s[p])}if(t===!0){let p=Math.acos(ft(s[0].dot(s[e]),-1,1));p/=e,r[0].dot(o.crossVectors(s[0],s[e]))>0&&(p=-p);for(let m=1;m<=e;m++)s[m].applyMatrix4(l.makeRotationAxis(r[m],p*m)),a[m].crossVectors(r[m],s[m])}return{tangents:r,normals:s,binormals:a}}clone(){return new this.constructor().copy(this)}copy(e){return this.arcLengthDivisions=e.arcLengthDivisions,this}toJSON(){let e={metadata:{version:4.6,type:"Curve",generator:"Curve.toJSON"}};return e.arcLengthDivisions=this.arcLengthDivisions,e.type=this.type,e}fromJSON(e){return this.arcLengthDivisions=e.arcLengthDivisions,this}},Ur=class extends Gt{constructor(e=0,t=0,n=1,r=1,s=0,a=2*Math.PI,o=!1,l=0){super(),this.isEllipseCurve=!0,this.type="EllipseCurve",this.aX=e,this.aY=t,this.xRadius=n,this.yRadius=r,this.aStartAngle=s,this.aEndAngle=a,this.aClockwise=o,this.aRotation=l}getPoint(e,t=new le){let n=t,r=2*Math.PI,s=this.aEndAngle-this.aStartAngle,a=Math.abs(s)<Number.EPSILON;for(;s<0;)s+=r;for(;s>r;)s-=r;s<Number.EPSILON&&(s=a?0:r),this.aClockwise!==!0||a||(s===r?s=-r:s-=r);let o=this.aStartAngle+e*s,l=this.aX+this.xRadius*Math.cos(o),c=this.aY+this.yRadius*Math.sin(o);if(this.aRotation!==0){let h=Math.cos(this.aRotation),d=Math.sin(this.aRotation),u=l-this.aX,p=c-this.aY;l=u*h-p*d+this.aX,c=u*d+p*h+this.aY}return n.set(l,c)}copy(e){return super.copy(e),this.aX=e.aX,this.aY=e.aY,this.xRadius=e.xRadius,this.yRadius=e.yRadius,this.aStartAngle=e.aStartAngle,this.aEndAngle=e.aEndAngle,this.aClockwise=e.aClockwise,this.aRotation=e.aRotation,this}toJSON(){let e=super.toJSON();return e.aX=this.aX,e.aY=this.aY,e.xRadius=this.xRadius,e.yRadius=this.yRadius,e.aStartAngle=this.aStartAngle,e.aEndAngle=this.aEndAngle,e.aClockwise=this.aClockwise,e.aRotation=this.aRotation,e}fromJSON(e){return super.fromJSON(e),this.aX=e.aX,this.aY=e.aY,this.xRadius=e.xRadius,this.yRadius=e.yRadius,this.aStartAngle=e.aStartAngle,this.aEndAngle=e.aEndAngle,this.aClockwise=e.aClockwise,this.aRotation=e.aRotation,this}},Cl=class extends Ur{constructor(e,t,n,r,s,a){super(e,t,n,n,r,s,a),this.isArcCurve=!0,this.type="ArcCurve"}};function mc(){let i=0,e=0,t=0,n=0;function r(s,a,o,l){i=s,e=o,t=-3*s+3*a-2*o-l,n=2*s-2*a+o+l}return{initCatmullRom:function(s,a,o,l,c){r(a,o,c*(o-s),c*(l-a))},initNonuniformCatmullRom:function(s,a,o,l,c,h,d){let u=(a-s)/c-(o-s)/(c+h)+(o-a)/h,p=(o-a)/h-(l-a)/(h+d)+(l-o)/d;u*=h,p*=h,r(a,o,u,p)},calc:function(s){let a=s*s;return i+e*s+t*a+n*(a*s)}}}var ws=new L,bo=new mc,So=new mc,wo=new mc,Rl=class extends Gt{constructor(e=[],t=!1,n="centripetal",r=.5){super(),this.isCatmullRomCurve3=!0,this.type="CatmullRomCurve3",this.points=e,this.closed=t,this.curveType=n,this.tension=r}getPoint(e,t=new L){let n=t,r=this.points,s=r.length,a=(s-(this.closed?0:1))*e,o,l,c=Math.floor(a),h=a-c;this.closed?c+=c>0?0:(Math.floor(Math.abs(c)/s)+1)*s:h===0&&c===s-1&&(c=s-2,h=1),this.closed||c>0?o=r[(c-1)%s]:(ws.subVectors(r[0],r[1]).add(r[0]),o=ws);let d=r[c%s],u=r[(c+1)%s];if(this.closed||c+2<s?l=r[(c+2)%s]:(ws.subVectors(r[s-1],r[s-2]).add(r[s-1]),l=ws),this.curveType==="centripetal"||this.curveType==="chordal"){let p=this.curveType==="chordal"?.5:.25,m=Math.pow(o.distanceToSquared(d),p),v=Math.pow(d.distanceToSquared(u),p),g=Math.pow(u.distanceToSquared(l),p);v<1e-4&&(v=1),m<1e-4&&(m=v),g<1e-4&&(g=v),bo.initNonuniformCatmullRom(o.x,d.x,u.x,l.x,m,v,g),So.initNonuniformCatmullRom(o.y,d.y,u.y,l.y,m,v,g),wo.initNonuniformCatmullRom(o.z,d.z,u.z,l.z,m,v,g)}else this.curveType==="catmullrom"&&(bo.initCatmullRom(o.x,d.x,u.x,l.x,this.tension),So.initCatmullRom(o.y,d.y,u.y,l.y,this.tension),wo.initCatmullRom(o.z,d.z,u.z,l.z,this.tension));return n.set(bo.calc(h),So.calc(h),wo.calc(h)),n}copy(e){super.copy(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let r=e.points[t];this.points.push(r.clone())}return this.closed=e.closed,this.curveType=e.curveType,this.tension=e.tension,this}toJSON(){let e=super.toJSON();e.points=[];for(let t=0,n=this.points.length;t<n;t++){let r=this.points[t];e.points.push(r.toArray())}return e.closed=this.closed,e.curveType=this.curveType,e.tension=this.tension,e}fromJSON(e){super.fromJSON(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let r=e.points[t];this.points.push(new L().fromArray(r))}return this.closed=e.closed,this.curveType=e.curveType,this.tension=e.tension,this}};function eu(i,e,t,n,r){let s=.5*(n-e),a=.5*(r-t),o=i*i;return(2*t-2*n+s+a)*(i*o)+(-3*t+3*n-2*s-a)*o+s*i+t}function Tr(i,e,t,n){return function(r,s){let a=1-r;return a*a*s}(i,e)+function(r,s){return 2*(1-r)*r*s}(i,t)+function(r,s){return r*r*s}(i,n)}function Er(i,e,t,n,r){return function(s,a){let o=1-s;return o*o*o*a}(i,e)+function(s,a){let o=1-s;return 3*o*o*s*a}(i,t)+function(s,a){return 3*(1-s)*s*s*a}(i,n)+function(s,a){return s*s*s*a}(i,r)}var $s=class extends Gt{constructor(e=new le,t=new le,n=new le,r=new le){super(),this.isCubicBezierCurve=!0,this.type="CubicBezierCurve",this.v0=e,this.v1=t,this.v2=n,this.v3=r}getPoint(e,t=new le){let n=t,r=this.v0,s=this.v1,a=this.v2,o=this.v3;return n.set(Er(e,r.x,s.x,a.x,o.x),Er(e,r.y,s.y,a.y,o.y)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this.v3.copy(e.v3),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e.v3=this.v3.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this.v3.fromArray(e.v3),this}},Pl=class extends Gt{constructor(e=new L,t=new L,n=new L,r=new L){super(),this.isCubicBezierCurve3=!0,this.type="CubicBezierCurve3",this.v0=e,this.v1=t,this.v2=n,this.v3=r}getPoint(e,t=new L){let n=t,r=this.v0,s=this.v1,a=this.v2,o=this.v3;return n.set(Er(e,r.x,s.x,a.x,o.x),Er(e,r.y,s.y,a.y,o.y),Er(e,r.z,s.z,a.z,o.z)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this.v3.copy(e.v3),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e.v3=this.v3.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this.v3.fromArray(e.v3),this}},Qs=class extends Gt{constructor(e=new le,t=new le){super(),this.isLineCurve=!0,this.type="LineCurve",this.v1=e,this.v2=t}getPoint(e,t=new le){let n=t;return e===1?n.copy(this.v2):(n.copy(this.v2).sub(this.v1),n.multiplyScalar(e).add(this.v1)),n}getPointAt(e,t){return this.getPoint(e,t)}getTangent(e,t=new le){return t.subVectors(this.v2,this.v1).normalize()}getTangentAt(e,t){return this.getTangent(e,t)}copy(e){return super.copy(e),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},Ll=class extends Gt{constructor(e=new L,t=new L){super(),this.isLineCurve3=!0,this.type="LineCurve3",this.v1=e,this.v2=t}getPoint(e,t=new L){let n=t;return e===1?n.copy(this.v2):(n.copy(this.v2).sub(this.v1),n.multiplyScalar(e).add(this.v1)),n}getPointAt(e,t){return this.getPoint(e,t)}getTangent(e,t=new L){return t.subVectors(this.v2,this.v1).normalize()}getTangentAt(e,t){return this.getTangent(e,t)}copy(e){return super.copy(e),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},ea=class extends Gt{constructor(e=new le,t=new le,n=new le){super(),this.isQuadraticBezierCurve=!0,this.type="QuadraticBezierCurve",this.v0=e,this.v1=t,this.v2=n}getPoint(e,t=new le){let n=t,r=this.v0,s=this.v1,a=this.v2;return n.set(Tr(e,r.x,s.x,a.x),Tr(e,r.y,s.y,a.y)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},ta=class extends Gt{constructor(e=new L,t=new L,n=new L){super(),this.isQuadraticBezierCurve3=!0,this.type="QuadraticBezierCurve3",this.v0=e,this.v1=t,this.v2=n}getPoint(e,t=new L){let n=t,r=this.v0,s=this.v1,a=this.v2;return n.set(Tr(e,r.x,s.x,a.x),Tr(e,r.y,s.y,a.y),Tr(e,r.z,s.z,a.z)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},ia=class extends Gt{constructor(e=[]){super(),this.isSplineCurve=!0,this.type="SplineCurve",this.points=e}getPoint(e,t=new le){let n=t,r=this.points,s=(r.length-1)*e,a=Math.floor(s),o=s-a,l=r[a===0?a:a-1],c=r[a],h=r[a>r.length-2?r.length-1:a+1],d=r[a>r.length-3?r.length-1:a+2];return n.set(eu(o,l.x,c.x,h.x,d.x),eu(o,l.y,c.y,h.y,d.y)),n}copy(e){super.copy(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let r=e.points[t];this.points.push(r.clone())}return this}toJSON(){let e=super.toJSON();e.points=[];for(let t=0,n=this.points.length;t<n;t++){let r=this.points[t];e.points.push(r.toArray())}return e}fromJSON(e){super.fromJSON(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let r=e.points[t];this.points.push(new le().fromArray(r))}return this}},na=Object.freeze({__proto__:null,ArcCurve:Cl,CatmullRomCurve3:Rl,CubicBezierCurve:$s,CubicBezierCurve3:Pl,EllipseCurve:Ur,LineCurve:Qs,LineCurve3:Ll,QuadraticBezierCurve:ea,QuadraticBezierCurve3:ta,SplineCurve:ia}),Il=class extends Gt{constructor(){super(),this.type="CurvePath",this.curves=[],this.autoClose=!1}add(e){this.curves.push(e)}closePath(){let e=this.curves[0].getPoint(0),t=this.curves[this.curves.length-1].getPoint(1);if(!e.equals(t)){let n=e.isVector2===!0?"LineCurve":"LineCurve3";this.curves.push(new na[n](t,e))}return this}getPoint(e,t){let n=e*this.getLength(),r=this.getCurveLengths(),s=0;for(;s<r.length;){if(r[s]>=n){let a=r[s]-n,o=this.curves[s],l=o.getLength(),c=l===0?0:1-a/l;return o.getPointAt(c,t)}s++}return null}getLength(){let e=this.getCurveLengths();return e[e.length-1]}updateArcLengths(){this.needsUpdate=!0,this.cacheLengths=null,this.getCurveLengths()}getCurveLengths(){if(this.cacheLengths&&this.cacheLengths.length===this.curves.length)return this.cacheLengths;let e=[],t=0;for(let n=0,r=this.curves.length;n<r;n++)t+=this.curves[n].getLength(),e.push(t);return this.cacheLengths=e,e}getSpacedPoints(e=40){let t=[];for(let n=0;n<=e;n++)t.push(this.getPoint(n/e));return this.autoClose&&t.push(t[0]),t}getPoints(e=12){let t=[],n;for(let r=0,s=this.curves;r<s.length;r++){let a=s[r],o=a.isEllipseCurve?2*e:a.isLineCurve||a.isLineCurve3?1:a.isSplineCurve?e*a.points.length:e,l=a.getPoints(o);for(let c=0;c<l.length;c++){let h=l[c];n&&n.equals(h)||(t.push(h),n=h)}}return this.autoClose&&t.length>1&&!t[t.length-1].equals(t[0])&&t.push(t[0]),t}copy(e){super.copy(e),this.curves=[];for(let t=0,n=e.curves.length;t<n;t++){let r=e.curves[t];this.curves.push(r.clone())}return this.autoClose=e.autoClose,this}toJSON(){let e=super.toJSON();e.autoClose=this.autoClose,e.curves=[];for(let t=0,n=this.curves.length;t<n;t++){let r=this.curves[t];e.curves.push(r.toJSON())}return e}fromJSON(e){super.fromJSON(e),this.autoClose=e.autoClose,this.curves=[];for(let t=0,n=e.curves.length;t<n;t++){let r=e.curves[t];this.curves.push(new na[r.type]().fromJSON(r))}return this}},pn=class extends Il{constructor(e){super(),this.type="Path",this.currentPoint=new le,e&&this.setFromPoints(e)}setFromPoints(e){this.moveTo(e[0].x,e[0].y);for(let t=1,n=e.length;t<n;t++)this.lineTo(e[t].x,e[t].y);return this}moveTo(e,t){return this.currentPoint.set(e,t),this}lineTo(e,t){let n=new Qs(this.currentPoint.clone(),new le(e,t));return this.curves.push(n),this.currentPoint.set(e,t),this}quadraticCurveTo(e,t,n,r){let s=new ea(this.currentPoint.clone(),new le(e,t),new le(n,r));return this.curves.push(s),this.currentPoint.set(n,r),this}bezierCurveTo(e,t,n,r,s,a){let o=new $s(this.currentPoint.clone(),new le(e,t),new le(n,r),new le(s,a));return this.curves.push(o),this.currentPoint.set(s,a),this}splineThru(e){let t=[this.currentPoint.clone()].concat(e),n=new ia(t);return this.curves.push(n),this.currentPoint.copy(e[e.length-1]),this}arc(e,t,n,r,s,a){let o=this.currentPoint.x,l=this.currentPoint.y;return this.absarc(e+o,t+l,n,r,s,a),this}absarc(e,t,n,r,s,a){return this.absellipse(e,t,n,n,r,s,a),this}ellipse(e,t,n,r,s,a,o,l){let c=this.currentPoint.x,h=this.currentPoint.y;return this.absellipse(e+c,t+h,n,r,s,a,o,l),this}absellipse(e,t,n,r,s,a,o,l){let c=new Ur(e,t,n,r,s,a,o,l);if(this.curves.length>0){let d=c.getPoint(0);d.equals(this.currentPoint)||this.lineTo(d.x,d.y)}this.curves.push(c);let h=c.getPoint(1);return this.currentPoint.copy(h),this}copy(e){return super.copy(e),this.currentPoint.copy(e.currentPoint),this}toJSON(){let e=super.toJSON();return e.currentPoint=this.currentPoint.toArray(),e}fromJSON(e){return super.fromJSON(e),this.currentPoint.fromArray(e.currentPoint),this}},ra=class i extends Xe{constructor(e=[new le(0,-.5),new le(.5,0),new le(0,.5)],t=12,n=0,r=2*Math.PI){super(),this.type="LatheGeometry",this.parameters={points:e,segments:t,phiStart:n,phiLength:r},t=Math.floor(t),r=ft(r,0,2*Math.PI);let s=[],a=[],o=[],l=[],c=[],h=1/t,d=new L,u=new le,p=new L,m=new L,v=new L,g=0,f=0;for(let y=0;y<=e.length-1;y++)switch(y){case 0:g=e[y+1].x-e[y].x,f=e[y+1].y-e[y].y,p.x=1*f,p.y=-g,p.z=0*f,v.copy(p),p.normalize(),l.push(p.x,p.y,p.z);break;case e.length-1:l.push(v.x,v.y,v.z);break;default:g=e[y+1].x-e[y].x,f=e[y+1].y-e[y].y,p.x=1*f,p.y=-g,p.z=0*f,m.copy(p),p.x+=v.x,p.y+=v.y,p.z+=v.z,p.normalize(),l.push(p.x,p.y,p.z),v.copy(m)}for(let y=0;y<=t;y++){let x=n+y*h*r,M=Math.sin(x),A=Math.cos(x);for(let b=0;b<=e.length-1;b++){d.x=e[b].x*M,d.y=e[b].y,d.z=e[b].x*A,a.push(d.x,d.y,d.z),u.x=y/t,u.y=b/(e.length-1),o.push(u.x,u.y);let S=l[3*b+0]*M,E=l[3*b+1],_=l[3*b+0]*A;c.push(S,E,_)}}for(let y=0;y<t;y++)for(let x=0;x<e.length-1;x++){let M=x+y*e.length,A=M,b=M+e.length,S=M+e.length+1,E=M+1;s.push(A,b,E),s.push(S,E,b)}this.setIndex(s),this.setAttribute("position",new xe(a,3)),this.setAttribute("uv",new xe(o,2)),this.setAttribute("normal",new xe(c,3))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.points,e.segments,e.phiStart,e.phiLength)}},Ul=class i extends ra{constructor(e=1,t=1,n=4,r=8){let s=new pn;s.absarc(0,-t/2,e,1.5*Math.PI,0),s.absarc(0,t/2,e,0,.5*Math.PI),super(s.getPoints(n),r),this.type="CapsuleGeometry",this.parameters={radius:e,length:t,capSegments:n,radialSegments:r}}static fromJSON(e){return new i(e.radius,e.length,e.capSegments,e.radialSegments)}},Dr=class i extends Xe{constructor(e=1,t=32,n=0,r=2*Math.PI){super(),this.type="CircleGeometry",this.parameters={radius:e,segments:t,thetaStart:n,thetaLength:r},t=Math.max(3,t);let s=[],a=[],o=[],l=[],c=new L,h=new le;a.push(0,0,0),o.push(0,0,1),l.push(.5,.5);for(let d=0,u=3;d<=t;d++,u+=3){let p=n+d/t*r;c.x=e*Math.cos(p),c.y=e*Math.sin(p),a.push(c.x,c.y,c.z),o.push(0,0,1),h.x=(a[u]/e+1)/2,h.y=(a[u+1]/e+1)/2,l.push(h.x,h.y)}for(let d=1;d<=t;d++)s.push(d,d+1,0);this.setIndex(s),this.setAttribute("position",new xe(a,3)),this.setAttribute("normal",new xe(o,3)),this.setAttribute("uv",new xe(l,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.segments,e.thetaStart,e.thetaLength)}},tr=class i extends Xe{constructor(e=1,t=1,n=1,r=32,s=1,a=!1,o=0,l=2*Math.PI){super(),this.type="CylinderGeometry",this.parameters={radiusTop:e,radiusBottom:t,height:n,radialSegments:r,heightSegments:s,openEnded:a,thetaStart:o,thetaLength:l};let c=this;r=Math.floor(r),s=Math.floor(s);let h=[],d=[],u=[],p=[],m=0,v=[],g=n/2,f=0;function y(x){let M=m,A=new le,b=new L,S=0,E=x===!0?e:t,_=x===!0?1:-1;for(let w=1;w<=r;w++)d.push(0,g*_,0),u.push(0,_,0),p.push(.5,.5),m++;let T=m;for(let w=0;w<=r;w++){let C=w/r*l+o,I=Math.cos(C),D=Math.sin(C);b.x=E*D,b.y=g*_,b.z=E*I,d.push(b.x,b.y,b.z),u.push(0,_,0),A.x=.5*I+.5,A.y=.5*D*_+.5,p.push(A.x,A.y),m++}for(let w=0;w<r;w++){let C=M+w,I=T+w;x===!0?h.push(I,I+1,C):h.push(I+1,I,C),S+=3}c.addGroup(f,S,x===!0?1:2),f+=S}(function(){let x=new L,M=new L,A=0,b=(t-e)/n;for(let S=0;S<=s;S++){let E=[],_=S/s,T=_*(t-e)+e;for(let w=0;w<=r;w++){let C=w/r,I=C*l+o,D=Math.sin(I),z=Math.cos(I);M.x=T*D,M.y=-_*n+g,M.z=T*z,d.push(M.x,M.y,M.z),x.set(D,b,z).normalize(),u.push(x.x,x.y,x.z),p.push(C,1-_),E.push(m++)}v.push(E)}for(let S=0;S<r;S++)for(let E=0;E<s;E++){let _=v[E][S],T=v[E+1][S],w=v[E+1][S+1],C=v[E][S+1];e>0&&(h.push(_,T,C),A+=3),t>0&&(h.push(T,w,C),A+=3)}c.addGroup(f,A,0),f+=A})(),a===!1&&(e>0&&y(!0),t>0&&y(!1)),this.setIndex(h),this.setAttribute("position",new xe(d,3)),this.setAttribute("normal",new xe(u,3)),this.setAttribute("uv",new xe(p,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radiusTop,e.radiusBottom,e.height,e.radialSegments,e.heightSegments,e.openEnded,e.thetaStart,e.thetaLength)}},Dl=class i extends tr{constructor(e=1,t=1,n=32,r=1,s=!1,a=0,o=2*Math.PI){super(0,e,t,n,r,s,a,o),this.type="ConeGeometry",this.parameters={radius:e,height:t,radialSegments:n,heightSegments:r,openEnded:s,thetaStart:a,thetaLength:o}}static fromJSON(e){return new i(e.radius,e.height,e.radialSegments,e.heightSegments,e.openEnded,e.thetaStart,e.thetaLength)}},fn=class i extends Xe{constructor(e=[],t=[],n=1,r=0){super(),this.type="PolyhedronGeometry",this.parameters={vertices:e,indices:t,radius:n,detail:r};let s=[],a=[];function o(u,p,m,v){let g=v+1,f=[];for(let y=0;y<=g;y++){f[y]=[];let x=u.clone().lerp(m,y/g),M=p.clone().lerp(m,y/g),A=g-y;for(let b=0;b<=A;b++)f[y][b]=b===0&&y===g?x:x.clone().lerp(M,b/A)}for(let y=0;y<g;y++)for(let x=0;x<2*(g-y)-1;x++){let M=Math.floor(x/2);x%2==0?(l(f[y][M+1]),l(f[y+1][M]),l(f[y][M])):(l(f[y][M+1]),l(f[y+1][M+1]),l(f[y+1][M]))}}function l(u){s.push(u.x,u.y,u.z)}function c(u,p){let m=3*u;p.x=e[m+0],p.y=e[m+1],p.z=e[m+2]}function h(u,p,m,v){v<0&&u.x===1&&(a[p]=u.x-1),m.x===0&&m.z===0&&(a[p]=v/2/Math.PI+.5)}function d(u){return Math.atan2(u.z,-u.x)}(function(u){let p=new L,m=new L,v=new L;for(let g=0;g<t.length;g+=3)c(t[g+0],p),c(t[g+1],m),c(t[g+2],v),o(p,m,v,u)})(r),function(u){let p=new L;for(let m=0;m<s.length;m+=3)p.x=s[m+0],p.y=s[m+1],p.z=s[m+2],p.normalize().multiplyScalar(u),s[m+0]=p.x,s[m+1]=p.y,s[m+2]=p.z}(n),function(){let u=new L;for(let m=0;m<s.length;m+=3){u.x=s[m+0],u.y=s[m+1],u.z=s[m+2];let v=d(u)/2/Math.PI+.5,g=(p=u,Math.atan2(-p.y,Math.sqrt(p.x*p.x+p.z*p.z))/Math.PI+.5);a.push(v,1-g)}var p;(function(){let m=new L,v=new L,g=new L,f=new L,y=new le,x=new le,M=new le;for(let A=0,b=0;A<s.length;A+=9,b+=6){m.set(s[A+0],s[A+1],s[A+2]),v.set(s[A+3],s[A+4],s[A+5]),g.set(s[A+6],s[A+7],s[A+8]),y.set(a[b+0],a[b+1]),x.set(a[b+2],a[b+3]),M.set(a[b+4],a[b+5]),f.copy(m).add(v).add(g).divideScalar(3);let S=d(f);h(y,b+0,m,S),h(x,b+2,v,S),h(M,b+4,g,S)}})(),function(){for(let m=0;m<a.length;m+=6){let v=a[m+0],g=a[m+2],f=a[m+4],y=Math.max(v,g,f),x=Math.min(v,g,f);y>.9&&x<.1&&(v<.2&&(a[m+0]+=1),g<.2&&(a[m+2]+=1),f<.2&&(a[m+4]+=1))}}()}(),this.setAttribute("position",new xe(s,3)),this.setAttribute("normal",new xe(s.slice(),3)),this.setAttribute("uv",new xe(a,2)),r===0?this.computeVertexNormals():this.normalizeNormals()}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.vertices,e.indices,e.radius,e.details)}},Nl=class i extends fn{constructor(e=1,t=0){let n=(1+Math.sqrt(5))/2,r=1/n;super([-1,-1,-1,-1,-1,1,-1,1,-1,-1,1,1,1,-1,-1,1,-1,1,1,1,-1,1,1,1,0,-r,-n,0,-r,n,0,r,-n,0,r,n,-r,-n,0,-r,n,0,r,-n,0,r,n,0,-n,0,-r,n,0,-r,-n,0,r,n,0,r],[3,11,7,3,7,15,3,15,13,7,19,17,7,17,6,7,6,15,17,4,8,17,8,10,17,10,6,8,0,16,8,16,2,8,2,10,0,12,1,0,1,18,0,18,16,6,10,2,6,2,13,6,13,15,2,16,18,2,18,3,2,3,13,18,1,9,18,9,11,18,11,3,4,14,12,4,12,0,4,0,8,11,9,5,11,5,19,11,19,7,19,5,14,19,14,4,19,4,17,1,12,14,1,14,5,1,5,9],e,t),this.type="DodecahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},Ts=new L,Es=new L,To=new L,As=new ui,Ol=class extends Xe{constructor(e=null,t=1){if(super(),this.type="EdgesGeometry",this.parameters={geometry:e,thresholdAngle:t},e!==null){let r=Math.pow(10,4),s=Math.cos(Os*t),a=e.getIndex(),o=e.getAttribute("position"),l=a?a.count:o.count,c=[0,0,0],h=["a","b","c"],d=new Array(3),u={},p=[];for(let m=0;m<l;m+=3){a?(c[0]=a.getX(m),c[1]=a.getX(m+1),c[2]=a.getX(m+2)):(c[0]=m,c[1]=m+1,c[2]=m+2);let{a:v,b:g,c:f}=As;if(v.fromBufferAttribute(o,c[0]),g.fromBufferAttribute(o,c[1]),f.fromBufferAttribute(o,c[2]),As.getNormal(To),d[0]=`${Math.round(v.x*r)},${Math.round(v.y*r)},${Math.round(v.z*r)}`,d[1]=`${Math.round(g.x*r)},${Math.round(g.y*r)},${Math.round(g.z*r)}`,d[2]=`${Math.round(f.x*r)},${Math.round(f.y*r)},${Math.round(f.z*r)}`,d[0]!==d[1]&&d[1]!==d[2]&&d[2]!==d[0])for(let y=0;y<3;y++){let x=(y+1)%3,M=d[y],A=d[x],b=As[h[y]],S=As[h[x]],E=`${M}_${A}`,_=`${A}_${M}`;_ in u&&u[_]?(To.dot(u[_].normal)<=s&&(p.push(b.x,b.y,b.z),p.push(S.x,S.y,S.z)),u[_]=null):E in u||(u[E]={index0:c[y],index1:c[x],normal:To.clone()})}}for(let m in u)if(u[m]){let{index0:v,index1:g}=u[m];Ts.fromBufferAttribute(o,v),Es.fromBufferAttribute(o,g),p.push(Ts.x,Ts.y,Ts.z),p.push(Es.x,Es.y,Es.z)}this.setAttribute("position",new xe(p,3))}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}},Hi=class extends pn{constructor(e){super(e),this.uuid=nr(),this.type="Shape",this.holes=[]}getPointsHoles(e){let t=[];for(let n=0,r=this.holes.length;n<r;n++)t[n]=this.holes[n].getPoints(e);return t}extractPoints(e){return{shape:this.getPoints(e),holes:this.getPointsHoles(e)}}copy(e){super.copy(e),this.holes=[];for(let t=0,n=e.holes.length;t<n;t++){let r=e.holes[t];this.holes.push(r.clone())}return this}toJSON(){let e=super.toJSON();e.uuid=this.uuid,e.holes=[];for(let t=0,n=this.holes.length;t<n;t++){let r=this.holes[t];e.holes.push(r.toJSON())}return e}fromJSON(e){super.fromJSON(e),this.uuid=e.uuid,this.holes=[];for(let t=0,n=e.holes.length;t<n;t++){let r=e.holes[t];this.holes.push(new pn().fromJSON(r))}return this}},zf=function(i,e,t=2){let n=e&&e.length,r=n?e[0]*t:i.length,s=tu(i,0,r,t,!0),a=[];if(!s||s.next===s.prev)return a;let o,l,c,h,d,u,p;if(n&&(s=function(m,v,g,f){let y=[],x,M,A,b,S;for(x=0,M=v.length;x<M;x++)A=v[x]*f,b=x<M-1?v[x+1]*f:m.length,S=tu(m,A,b,f,!1),S===S.next&&(S.steiner=!0),y.push(qf(S));for(y.sort(Wf),x=0;x<y.length;x++)g=jf(y[x],g);return g}(i,e,s,t)),i.length>80*t){o=c=i[0],l=h=i[1];for(let m=t;m<r;m+=t)d=i[m],u=i[m+1],d<o&&(o=d),u<l&&(l=u),d>c&&(c=d),u>h&&(h=u);p=Math.max(c-o,h-l),p=p!==0?32767/p:0}return Nr(s,a,t,o,l,p,0),a};function tu(i,e,t,n,r){let s,a;if(r===function(o,l,c,h){let d=0;for(let u=l,p=c-h;u<c;u+=h)d+=(o[p]-o[u])*(o[u+1]+o[p+1]),p=u;return d}(i,e,t,n)>0)for(s=e;s<t;s+=n)a=iu(s,i[s],i[s+1],a);else for(s=t-n;s>=e;s-=n)a=iu(s,i[s],i[s+1],a);return a&&pa(a,a.next)&&(Fr(a),a=a.next),a}function mn(i,e){if(!i)return i;e||(e=i);let t,n=i;do if(t=!1,n.steiner||!pa(n,n.next)&&tt(n.prev,n,n.next)!==0)n=n.next;else{if(Fr(n),n=e=n.prev,n===n.next)break;t=!0}while(t||n!==e);return e}function Nr(i,e,t,n,r,s,a){if(!i)return;!a&&s&&function(h,d,u,p){let m=h;do m.z===0&&(m.z=Fl(m.x,m.y,d,u,p)),m.prevZ=m.prev,m.nextZ=m.next,m=m.next;while(m!==h);m.prevZ.nextZ=null,m.prevZ=null,function(v){let g,f,y,x,M,A,b,S,E=1;do{for(f=v,v=null,M=null,A=0;f;){for(A++,y=f,b=0,g=0;g<E&&(b++,y=y.nextZ,y);g++);for(S=E;b>0||S>0&&y;)b!==0&&(S===0||!y||f.z<=y.z)?(x=f,f=f.nextZ,b--):(x=y,y=y.nextZ,S--),M?M.nextZ=x:v=x,x.prevZ=M,M=x;f=y}M.nextZ=null,E*=2}while(A>1)}(m)}(i,n,r,s);let o,l,c=i;for(;i.prev!==i.next;)if(o=i.prev,l=i.next,s?Vf(i,n,r,s):kf(i))e.push(o.i/t|0),e.push(i.i/t|0),e.push(l.i/t|0),Fr(i),i=l.next,c=l.next;else if((i=l)===c){a?a===1?Nr(i=Hf(mn(i),e,t),e,t,n,r,s,2):a===2&&Gf(i,e,t,n,r,s):Nr(mn(i),e,t,n,r,s,1);break}}function kf(i){let e=i.prev,t=i,n=i.next;if(tt(e,t,n)>=0)return!1;let r=e.x,s=t.x,a=n.x,o=e.y,l=t.y,c=n.y,h=r<s?r<a?r:a:s<a?s:a,d=o<l?o<c?o:c:l<c?l:c,u=r>s?r>a?r:a:s>a?s:a,p=o>l?o>c?o:c:l>c?l:c,m=n.next;for(;m!==e;){if(m.x>=h&&m.x<=u&&m.y>=d&&m.y<=p&&Vn(r,o,s,l,a,c,m.x,m.y)&&tt(m.prev,m,m.next)>=0)return!1;m=m.next}return!0}function Vf(i,e,t,n){let r=i.prev,s=i,a=i.next;if(tt(r,s,a)>=0)return!1;let o=r.x,l=s.x,c=a.x,h=r.y,d=s.y,u=a.y,p=o<l?o<c?o:c:l<c?l:c,m=h<d?h<u?h:u:d<u?d:u,v=o>l?o>c?o:c:l>c?l:c,g=h>d?h>u?h:u:d>u?d:u,f=Fl(p,m,e,t,n),y=Fl(v,g,e,t,n),x=i.prevZ,M=i.nextZ;for(;x&&x.z>=f&&M&&M.z<=y;){if(x.x>=p&&x.x<=v&&x.y>=m&&x.y<=g&&x!==r&&x!==a&&Vn(o,h,l,d,c,u,x.x,x.y)&&tt(x.prev,x,x.next)>=0||(x=x.prevZ,M.x>=p&&M.x<=v&&M.y>=m&&M.y<=g&&M!==r&&M!==a&&Vn(o,h,l,d,c,u,M.x,M.y)&&tt(M.prev,M,M.next)>=0))return!1;M=M.nextZ}for(;x&&x.z>=f;){if(x.x>=p&&x.x<=v&&x.y>=m&&x.y<=g&&x!==r&&x!==a&&Vn(o,h,l,d,c,u,x.x,x.y)&&tt(x.prev,x,x.next)>=0)return!1;x=x.prevZ}for(;M&&M.z<=y;){if(M.x>=p&&M.x<=v&&M.y>=m&&M.y<=g&&M!==r&&M!==a&&Vn(o,h,l,d,c,u,M.x,M.y)&&tt(M.prev,M,M.next)>=0)return!1;M=M.nextZ}return!0}function Hf(i,e,t){let n=i;do{let r=n.prev,s=n.next.next;!pa(r,s)&&Uu(r,n,n.next,s)&&Or(r,s)&&Or(s,r)&&(e.push(r.i/t|0),e.push(n.i/t|0),e.push(s.i/t|0),Fr(n),Fr(n.next),n=i=s),n=n.next}while(n!==i);return mn(n)}function Gf(i,e,t,n,r,s){let a=i;do{let o=a.next.next;for(;o!==a.prev;){if(a.i!==o.i&&Yf(a,o)){let l=Du(a,o);return a=mn(a,a.next),l=mn(l,l.next),Nr(a,e,t,n,r,s,0),void Nr(l,e,t,n,r,s,0)}o=o.next}a=a.next}while(a!==i)}function Wf(i,e){return i.x-e.x}function jf(i,e){let t=function(r,s){let a,o=s,l=-1/0,c=r.x,h=r.y;do{if(h<=o.y&&h>=o.next.y&&o.next.y!==o.y){let g=o.x+(h-o.y)*(o.next.x-o.x)/(o.next.y-o.y);if(g<=c&&g>l&&(l=g,a=o.x<o.next.x?o:o.next,g===c))return a}o=o.next}while(o!==s);if(!a)return null;let d=a,u=a.x,p=a.y,m,v=1/0;o=a;do c>=o.x&&o.x>=u&&c!==o.x&&Vn(h<p?c:l,h,u,p,h<p?l:c,h,o.x,o.y)&&(m=Math.abs(h-o.y)/(c-o.x),Or(o,r)&&(m<v||m===v&&(o.x>a.x||o.x===a.x&&Xf(a,o)))&&(a=o,v=m)),o=o.next;while(o!==d);return a}(i,e);if(!t)return e;let n=Du(t,i);return mn(n,n.next),mn(t,t.next)}function Xf(i,e){return tt(i.prev,i,e.prev)<0&&tt(e.next,i,i.next)<0}function Fl(i,e,t,n,r){return(i=1431655765&((i=858993459&((i=252645135&((i=16711935&((i=(i-t)*r|0)|i<<8))|i<<4))|i<<2))|i<<1))|(e=1431655765&((e=858993459&((e=252645135&((e=16711935&((e=(e-n)*r|0)|e<<8))|e<<4))|e<<2))|e<<1))<<1}function qf(i){let e=i,t=i;do(e.x<t.x||e.x===t.x&&e.y<t.y)&&(t=e),e=e.next;while(e!==i);return t}function Vn(i,e,t,n,r,s,a,o){return(r-a)*(e-o)>=(i-a)*(s-o)&&(i-a)*(n-o)>=(t-a)*(e-o)&&(t-a)*(s-o)>=(r-a)*(n-o)}function Yf(i,e){return i.next.i!==e.i&&i.prev.i!==e.i&&!function(t,n){let r=t;do{if(r.i!==t.i&&r.next.i!==t.i&&r.i!==n.i&&r.next.i!==n.i&&Uu(r,r.next,t,n))return!0;r=r.next}while(r!==t);return!1}(i,e)&&(Or(i,e)&&Or(e,i)&&function(t,n){let r=t,s=!1,a=(t.x+n.x)/2,o=(t.y+n.y)/2;do r.y>o!=r.next.y>o&&r.next.y!==r.y&&a<(r.next.x-r.x)*(o-r.y)/(r.next.y-r.y)+r.x&&(s=!s),r=r.next;while(r!==t);return s}(i,e)&&(tt(i.prev,i,e.prev)||tt(i,e.prev,e))||pa(i,e)&&tt(i.prev,i,i.next)>0&&tt(e.prev,e,e.next)>0)}function tt(i,e,t){return(e.y-i.y)*(t.x-e.x)-(e.x-i.x)*(t.y-e.y)}function pa(i,e){return i.x===e.x&&i.y===e.y}function Uu(i,e,t,n){let r=Rs(tt(i,e,t)),s=Rs(tt(i,e,n)),a=Rs(tt(t,n,i)),o=Rs(tt(t,n,e));return r!==s&&a!==o||!(r!==0||!Cs(i,t,e))||!(s!==0||!Cs(i,n,e))||!(a!==0||!Cs(t,i,n))||!(o!==0||!Cs(t,e,n))}function Cs(i,e,t){return e.x<=Math.max(i.x,t.x)&&e.x>=Math.min(i.x,t.x)&&e.y<=Math.max(i.y,t.y)&&e.y>=Math.min(i.y,t.y)}function Rs(i){return i>0?1:i<0?-1:0}function Or(i,e){return tt(i.prev,i,i.next)<0?tt(i,e,i.next)>=0&&tt(i,i.prev,e)>=0:tt(i,e,i.prev)<0||tt(i,i.next,e)<0}function Du(i,e){let t=new Bl(i.i,i.x,i.y),n=new Bl(e.i,e.x,e.y),r=i.next,s=e.prev;return i.next=e,e.prev=i,t.next=r,r.prev=t,n.next=t,t.prev=n,s.next=n,n.prev=s,n}function iu(i,e,t,n){let r=new Bl(i,e,t);return n?(r.next=n.next,r.prev=n,n.next.prev=r,n.next=r):(r.prev=r,r.next=r),r}function Fr(i){i.next.prev=i.prev,i.prev.next=i.next,i.prevZ&&(i.prevZ.nextZ=i.nextZ),i.nextZ&&(i.nextZ.prevZ=i.prevZ)}function Bl(i,e,t){this.i=i,this.x=e,this.y=t,this.prev=null,this.next=null,this.z=0,this.prevZ=null,this.nextZ=null,this.steiner=!1}var Fi=class i{static area(e){let t=e.length,n=0;for(let r=t-1,s=0;s<t;r=s++)n+=e[r].x*e[s].y-e[s].x*e[r].y;return .5*n}static isClockWise(e){return i.area(e)<0}static triangulateShape(e,t){let n=[],r=[],s=[];nu(e),ru(n,e);let a=e.length;t.forEach(nu);for(let l=0;l<t.length;l++)r.push(a),a+=t[l].length,ru(n,t[l]);let o=zf(n,r);for(let l=0;l<o.length;l+=3)s.push(o.slice(l,l+3));return s}};function nu(i){let e=i.length;e>2&&i[e-1].equals(i[0])&&i.pop()}function ru(i,e){for(let t=0;t<e.length;t++)i.push(e[t].x),i.push(e[t].y)}var gn=class i extends Xe{constructor(e=new Hi([new le(.5,.5),new le(-.5,.5),new le(-.5,-.5),new le(.5,-.5)]),t={}){super(),this.type="ExtrudeGeometry",this.parameters={shapes:e,options:t},e=Array.isArray(e)?e:[e];let n=this,r=[],s=[];for(let o=0,l=e.length;o<l;o++)a(e[o]);function a(o){let l=[],c=t.curveSegments!==void 0?t.curveSegments:12,h=t.steps!==void 0?t.steps:1,d=t.depth!==void 0?t.depth:1,u=t.bevelEnabled===void 0||t.bevelEnabled,p=t.bevelThickness!==void 0?t.bevelThickness:.2,m=t.bevelSize!==void 0?t.bevelSize:p-.1,v=t.bevelOffset!==void 0?t.bevelOffset:0,g=t.bevelSegments!==void 0?t.bevelSegments:3,f=t.extrudePath,y=t.UVGenerator!==void 0?t.UVGenerator:Zf,x,M,A,b,S,E=!1;f&&(x=f.getSpacedPoints(h),E=!0,u=!1,M=f.computeFrenetFrames(h,!1),A=new L,b=new L,S=new L),u||(g=0,p=0,m=0,v=0);let _=o.extractPoints(c),T=_.shape,w=_.holes;if(!Fi.isClockWise(T)){T=T.reverse();for(let F=0,k=w.length;F<k;F++){let P=w[F];Fi.isClockWise(P)&&(w[F]=P.reverse())}}let C=Fi.triangulateShape(T,w),I=T;for(let F=0,k=w.length;F<k;F++){let P=w[F];T=T.concat(P)}function D(F,k,P){return k||console.error("THREE.ExtrudeGeometry: vec does not exist"),F.clone().addScaledVector(k,P)}let z=T.length,j=C.length;function ee(F,k,P){let H,V,ne,q=F.x-k.x,re=F.y-k.y,ce=P.x-F.x,se=P.y-F.y,de=q*q+re*re,me=q*se-re*ce;if(Math.abs(me)>Number.EPSILON){let ge=Math.sqrt(de),Ce=Math.sqrt(ce*ce+se*se),Ne=k.x-re/ge,De=k.y+q/ge,_e=((P.x-se/Ce-Ne)*se-(P.y+ce/Ce-De)*ce)/(q*se-re*ce);H=Ne+q*_e-F.x,V=De+re*_e-F.y;let ze=H*H+V*V;if(ze<=2)return new le(H,V);ne=Math.sqrt(ze/2)}else{let ge=!1;q>Number.EPSILON?ce>Number.EPSILON&&(ge=!0):q<-Number.EPSILON?ce<-Number.EPSILON&&(ge=!0):Math.sign(re)===Math.sign(se)&&(ge=!0),ge?(H=-re,V=q,ne=Math.sqrt(de)):(H=q,V=re,ne=Math.sqrt(de/2))}return new le(H/ne,V/ne)}let $=[];for(let F=0,k=I.length,P=k-1,H=F+1;F<k;F++,P++,H++)P===k&&(P=0),H===k&&(H=0),$[F]=ee(I[F],I[P],I[H]);let W=[],ie,G=$.concat();for(let F=0,k=w.length;F<k;F++){let P=w[F];ie=[];for(let H=0,V=P.length,ne=V-1,q=H+1;H<V;H++,ne++,q++)ne===V&&(ne=0),q===V&&(q=0),ie[H]=ee(P[H],P[ne],P[q]);W.push(ie),G=G.concat(ie)}for(let F=0;F<g;F++){let k=F/g,P=p*Math.cos(k*Math.PI/2),H=m*Math.sin(k*Math.PI/2)+v;for(let V=0,ne=I.length;V<ne;V++){let q=D(I[V],$[V],H);oe(q.x,q.y,-P)}for(let V=0,ne=w.length;V<ne;V++){let q=w[V];ie=W[V];for(let re=0,ce=q.length;re<ce;re++){let se=D(q[re],ie[re],H);oe(se.x,se.y,-P)}}}let Z=m+v;for(let F=0;F<z;F++){let k=u?D(T[F],G[F],Z):T[F];E?(b.copy(M.normals[0]).multiplyScalar(k.x),A.copy(M.binormals[0]).multiplyScalar(k.y),S.copy(x[0]).add(b).add(A),oe(S.x,S.y,S.z)):oe(k.x,k.y,0)}for(let F=1;F<=h;F++)for(let k=0;k<z;k++){let P=u?D(T[k],G[k],Z):T[k];E?(b.copy(M.normals[F]).multiplyScalar(P.x),A.copy(M.binormals[F]).multiplyScalar(P.y),S.copy(x[F]).add(b).add(A),oe(S.x,S.y,S.z)):oe(P.x,P.y,d/h*F)}for(let F=g-1;F>=0;F--){let k=F/g,P=p*Math.cos(k*Math.PI/2),H=m*Math.sin(k*Math.PI/2)+v;for(let V=0,ne=I.length;V<ne;V++){let q=D(I[V],$[V],H);oe(q.x,q.y,d+P)}for(let V=0,ne=w.length;V<ne;V++){let q=w[V];ie=W[V];for(let re=0,ce=q.length;re<ce;re++){let se=D(q[re],ie[re],H);E?oe(se.x,se.y+x[h-1].y,x[h-1].x+P):oe(se.x,se.y,d+P)}}}function te(F,k){let P=F.length;for(;--P>=0;){let H=P,V=P-1;V<0&&(V=F.length-1);for(let ne=0,q=h+2*g;ne<q;ne++){let re=z*ne,ce=z*(ne+1);R(k+H+re,k+V+re,k+V+ce,k+H+ce)}}}function oe(F,k,P){l.push(F),l.push(k),l.push(P)}function N(F,k,P){B(F),B(k),B(P);let H=r.length/3,V=y.generateTopUV(n,r,H-3,H-2,H-1);Y(V[0]),Y(V[1]),Y(V[2])}function R(F,k,P,H){B(F),B(k),B(H),B(k),B(P),B(H);let V=r.length/3,ne=y.generateSideWallUV(n,r,V-6,V-3,V-2,V-1);Y(ne[0]),Y(ne[1]),Y(ne[3]),Y(ne[1]),Y(ne[2]),Y(ne[3])}function B(F){r.push(l[3*F+0]),r.push(l[3*F+1]),r.push(l[3*F+2])}function Y(F){s.push(F.x),s.push(F.y)}(function(){let F=r.length/3;if(u){let k=0,P=z*k;for(let H=0;H<j;H++){let V=C[H];N(V[2]+P,V[1]+P,V[0]+P)}k=h+2*g,P=z*k;for(let H=0;H<j;H++){let V=C[H];N(V[0]+P,V[1]+P,V[2]+P)}}else{for(let k=0;k<j;k++){let P=C[k];N(P[2],P[1],P[0])}for(let k=0;k<j;k++){let P=C[k];N(P[0]+z*h,P[1]+z*h,P[2]+z*h)}}n.addGroup(F,r.length/3-F,0)})(),function(){let F=r.length/3,k=0;te(I,k),k+=I.length;for(let P=0,H=w.length;P<H;P++){let V=w[P];te(V,k),k+=V.length}n.addGroup(F,r.length/3-F,1)}()}this.setAttribute("position",new xe(r,3)),this.setAttribute("uv",new xe(s,2)),this.computeVertexNormals()}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON();return function(t,n,r){if(r.shapes=[],Array.isArray(t))for(let s=0,a=t.length;s<a;s++){let o=t[s];r.shapes.push(o.uuid)}else r.shapes.push(t.uuid);return r.options=Object.assign({},n),n.extrudePath!==void 0&&(r.options.extrudePath=n.extrudePath.toJSON()),r}(this.parameters.shapes,this.parameters.options,e)}static fromJSON(e,t){let n=[];for(let s=0,a=e.shapes.length;s<a;s++){let o=t[e.shapes[s]];n.push(o)}let r=e.options.extrudePath;return r!==void 0&&(e.options.extrudePath=new na[r.type]().fromJSON(r)),new i(n,e.options)}},Zf={generateTopUV:function(i,e,t,n,r){let s=e[3*t],a=e[3*t+1],o=e[3*n],l=e[3*n+1],c=e[3*r],h=e[3*r+1];return[new le(s,a),new le(o,l),new le(c,h)]},generateSideWallUV:function(i,e,t,n,r,s){let a=e[3*t],o=e[3*t+1],l=e[3*t+2],c=e[3*n],h=e[3*n+1],d=e[3*n+2],u=e[3*r],p=e[3*r+1],m=e[3*r+2],v=e[3*s],g=e[3*s+1],f=e[3*s+2];return Math.abs(o-h)<Math.abs(a-c)?[new le(a,1-l),new le(c,1-d),new le(u,1-m),new le(v,1-f)]:[new le(o,1-l),new le(h,1-d),new le(p,1-m),new le(g,1-f)]}},zl=class i extends fn{constructor(e=1,t=0){let n=(1+Math.sqrt(5))/2;super([-1,n,0,1,n,0,-1,-n,0,1,-n,0,0,-1,n,0,1,n,0,-1,-n,0,1,-n,n,0,-1,n,0,1,-n,0,-1,-n,0,1],[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1],e,t),this.type="IcosahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},kl=class i extends fn{constructor(e=1,t=0){super([1,0,0,-1,0,0,0,1,0,0,-1,0,0,0,1,0,0,-1],[0,2,4,0,4,3,0,3,5,0,5,2,1,2,5,1,5,3,1,3,4,1,4,2],e,t),this.type="OctahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},Br=class i extends Xe{constructor(e=.5,t=1,n=32,r=1,s=0,a=2*Math.PI){super(),this.type="RingGeometry",this.parameters={innerRadius:e,outerRadius:t,thetaSegments:n,phiSegments:r,thetaStart:s,thetaLength:a},n=Math.max(3,n);let o=[],l=[],c=[],h=[],d=e,u=(t-e)/(r=Math.max(1,r)),p=new L,m=new le;for(let v=0;v<=r;v++){for(let g=0;g<=n;g++){let f=s+g/n*a;p.x=d*Math.cos(f),p.y=d*Math.sin(f),l.push(p.x,p.y,p.z),c.push(0,0,1),m.x=(p.x/t+1)/2,m.y=(p.y/t+1)/2,h.push(m.x,m.y)}d+=u}for(let v=0;v<r;v++){let g=v*(n+1);for(let f=0;f<n;f++){let y=f+g,x=y,M=y+n+1,A=y+n+2,b=y+1;o.push(x,M,b),o.push(M,A,b)}}this.setIndex(o),this.setAttribute("position",new xe(l,3)),this.setAttribute("normal",new xe(c,3)),this.setAttribute("uv",new xe(h,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.innerRadius,e.outerRadius,e.thetaSegments,e.phiSegments,e.thetaStart,e.thetaLength)}},zr=class i extends Xe{constructor(e=new Hi([new le(0,.5),new le(-.5,-.5),new le(.5,-.5)]),t=12){super(),this.type="ShapeGeometry",this.parameters={shapes:e,curveSegments:t};let n=[],r=[],s=[],a=[],o=0,l=0;if(Array.isArray(e)===!1)c(e);else for(let h=0;h<e.length;h++)c(e[h]),this.addGroup(o,l,h),o+=l,l=0;function c(h){let d=r.length/3,u=h.extractPoints(t),p=u.shape,m=u.holes;Fi.isClockWise(p)===!1&&(p=p.reverse());for(let g=0,f=m.length;g<f;g++){let y=m[g];Fi.isClockWise(y)===!0&&(m[g]=y.reverse())}let v=Fi.triangulateShape(p,m);for(let g=0,f=m.length;g<f;g++){let y=m[g];p=p.concat(y)}for(let g=0,f=p.length;g<f;g++){let y=p[g];r.push(y.x,y.y,0),s.push(0,0,1),a.push(y.x,y.y)}for(let g=0,f=v.length;g<f;g++){let y=v[g],x=y[0]+d,M=y[1]+d,A=y[2]+d;n.push(x,M,A),l+=3}}this.setIndex(n),this.setAttribute("position",new xe(r,3)),this.setAttribute("normal",new xe(s,3)),this.setAttribute("uv",new xe(a,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON();return function(t,n){if(n.shapes=[],Array.isArray(t))for(let r=0,s=t.length;r<s;r++){let a=t[r];n.shapes.push(a.uuid)}else n.shapes.push(t.uuid);return n}(this.parameters.shapes,e)}static fromJSON(e,t){let n=[];for(let r=0,s=e.shapes.length;r<s;r++){let a=t[e.shapes[r]];n.push(a)}return new i(n,e.curveSegments)}},Vl=class i extends Xe{constructor(e=1,t=32,n=16,r=0,s=2*Math.PI,a=0,o=Math.PI){super(),this.type="SphereGeometry",this.parameters={radius:e,widthSegments:t,heightSegments:n,phiStart:r,phiLength:s,thetaStart:a,thetaLength:o},t=Math.max(3,Math.floor(t)),n=Math.max(2,Math.floor(n));let l=Math.min(a+o,Math.PI),c=0,h=[],d=new L,u=new L,p=[],m=[],v=[],g=[];for(let f=0;f<=n;f++){let y=[],x=f/n,M=0;f===0&&a===0?M=.5/t:f===n&&l===Math.PI&&(M=-.5/t);for(let A=0;A<=t;A++){let b=A/t;d.x=-e*Math.cos(r+b*s)*Math.sin(a+x*o),d.y=e*Math.cos(a+x*o),d.z=e*Math.sin(r+b*s)*Math.sin(a+x*o),m.push(d.x,d.y,d.z),u.copy(d).normalize(),v.push(u.x,u.y,u.z),g.push(b+M,1-x),y.push(c++)}h.push(y)}for(let f=0;f<n;f++)for(let y=0;y<t;y++){let x=h[f][y+1],M=h[f][y],A=h[f+1][y],b=h[f+1][y+1];(f!==0||a>0)&&p.push(x,M,b),(f!==n-1||l<Math.PI)&&p.push(M,A,b)}this.setIndex(p),this.setAttribute("position",new xe(m,3)),this.setAttribute("normal",new xe(v,3)),this.setAttribute("uv",new xe(g,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.widthSegments,e.heightSegments,e.phiStart,e.phiLength,e.thetaStart,e.thetaLength)}},Hl=class i extends fn{constructor(e=1,t=0){super([1,1,1,-1,-1,1,-1,1,-1,1,-1,-1],[2,1,0,0,3,2,1,3,0,2,3,1],e,t),this.type="TetrahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},Gl=class i extends Xe{constructor(e=1,t=.4,n=12,r=48,s=2*Math.PI){super(),this.type="TorusGeometry",this.parameters={radius:e,tube:t,radialSegments:n,tubularSegments:r,arc:s},n=Math.floor(n),r=Math.floor(r);let a=[],o=[],l=[],c=[],h=new L,d=new L,u=new L;for(let p=0;p<=n;p++)for(let m=0;m<=r;m++){let v=m/r*s,g=p/n*Math.PI*2;d.x=(e+t*Math.cos(g))*Math.cos(v),d.y=(e+t*Math.cos(g))*Math.sin(v),d.z=t*Math.sin(g),o.push(d.x,d.y,d.z),h.x=e*Math.cos(v),h.y=e*Math.sin(v),u.subVectors(d,h).normalize(),l.push(u.x,u.y,u.z),c.push(m/r),c.push(p/n)}for(let p=1;p<=n;p++)for(let m=1;m<=r;m++){let v=(r+1)*p+m-1,g=(r+1)*(p-1)+m-1,f=(r+1)*(p-1)+m,y=(r+1)*p+m;a.push(v,g,y),a.push(g,f,y)}this.setIndex(a),this.setAttribute("position",new xe(o,3)),this.setAttribute("normal",new xe(l,3)),this.setAttribute("uv",new xe(c,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.tube,e.radialSegments,e.tubularSegments,e.arc)}},Wl=class i extends Xe{constructor(e=1,t=.4,n=64,r=8,s=2,a=3){super(),this.type="TorusKnotGeometry",this.parameters={radius:e,tube:t,tubularSegments:n,radialSegments:r,p:s,q:a},n=Math.floor(n),r=Math.floor(r);let o=[],l=[],c=[],h=[],d=new L,u=new L,p=new L,m=new L,v=new L,g=new L,f=new L;for(let x=0;x<=n;++x){let M=x/n*s*Math.PI*2;y(M,s,a,e,p),y(M+.01,s,a,e,m),g.subVectors(m,p),f.addVectors(m,p),v.crossVectors(g,f),f.crossVectors(v,g),v.normalize(),f.normalize();for(let A=0;A<=r;++A){let b=A/r*Math.PI*2,S=-t*Math.cos(b),E=t*Math.sin(b);d.x=p.x+(S*f.x+E*v.x),d.y=p.y+(S*f.y+E*v.y),d.z=p.z+(S*f.z+E*v.z),l.push(d.x,d.y,d.z),u.subVectors(d,p).normalize(),c.push(u.x,u.y,u.z),h.push(x/n),h.push(A/r)}}for(let x=1;x<=n;x++)for(let M=1;M<=r;M++){let A=(r+1)*(x-1)+(M-1),b=(r+1)*x+(M-1),S=(r+1)*x+M,E=(r+1)*(x-1)+M;o.push(A,b,E),o.push(b,S,E)}function y(x,M,A,b,S){let E=Math.cos(x),_=Math.sin(x),T=A/M*x,w=Math.cos(T);S.x=b*(2+w)*.5*E,S.y=b*(2+w)*_*.5,S.z=b*Math.sin(T)*.5}this.setIndex(o),this.setAttribute("position",new xe(l,3)),this.setAttribute("normal",new xe(c,3)),this.setAttribute("uv",new xe(h,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.tube,e.tubularSegments,e.radialSegments,e.p,e.q)}},jl=class i extends Xe{constructor(e=new ta(new L(-1,-1,0),new L(-1,1,0),new L(1,1,0)),t=64,n=1,r=8,s=!1){super(),this.type="TubeGeometry",this.parameters={path:e,tubularSegments:t,radius:n,radialSegments:r,closed:s};let a=e.computeFrenetFrames(t,s);this.tangents=a.tangents,this.normals=a.normals,this.binormals=a.binormals;let o=new L,l=new L,c=new le,h=new L,d=[],u=[],p=[],m=[];function v(g){h=e.getPointAt(g/t,h);let f=a.normals[g],y=a.binormals[g];for(let x=0;x<=r;x++){let M=x/r*Math.PI*2,A=Math.sin(M),b=-Math.cos(M);l.x=b*f.x+A*y.x,l.y=b*f.y+A*y.y,l.z=b*f.z+A*y.z,l.normalize(),u.push(l.x,l.y,l.z),o.x=h.x+n*l.x,o.y=h.y+n*l.y,o.z=h.z+n*l.z,d.push(o.x,o.y,o.z)}}(function(){for(let g=0;g<t;g++)v(g);v(s===!1?t:0),function(){for(let g=0;g<=t;g++)for(let f=0;f<=r;f++)c.x=g/t,c.y=f/r,p.push(c.x,c.y)}(),function(){for(let g=1;g<=t;g++)for(let f=1;f<=r;f++){let y=(r+1)*(g-1)+(f-1),x=(r+1)*g+(f-1),M=(r+1)*g+f,A=(r+1)*(g-1)+f;m.push(y,x,A),m.push(x,M,A)}}()})(),this.setIndex(m),this.setAttribute("position",new xe(d,3)),this.setAttribute("normal",new xe(u,3)),this.setAttribute("uv",new xe(p,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON();return e.path=this.parameters.path.toJSON(),e}static fromJSON(e){return new i(new na[e.path.type]().fromJSON(e.path),e.tubularSegments,e.radius,e.radialSegments,e.closed)}},Xl=class extends Xe{constructor(e=null){if(super(),this.type="WireframeGeometry",this.parameters={geometry:e},e!==null){let t=[],n=new Set,r=new L,s=new L;if(e.index!==null){let a=e.attributes.position,o=e.index,l=e.groups;l.length===0&&(l=[{start:0,count:o.count,materialIndex:0}]);for(let c=0,h=l.length;c<h;++c){let d=l[c],u=d.start;for(let p=u,m=u+d.count;p<m;p+=3)for(let v=0;v<3;v++){let g=o.getX(p+v),f=o.getX(p+(v+1)%3);r.fromBufferAttribute(a,g),s.fromBufferAttribute(a,f),su(r,s,n)===!0&&(t.push(r.x,r.y,r.z),t.push(s.x,s.y,s.z))}}}else{let a=e.attributes.position;for(let o=0,l=a.count/3;o<l;o++)for(let c=0;c<3;c++){let h=3*o+c,d=3*o+(c+1)%3;r.fromBufferAttribute(a,h),s.fromBufferAttribute(a,d),su(r,s,n)===!0&&(t.push(r.x,r.y,r.z),t.push(s.x,s.y,s.z))}}this.setAttribute("position",new xe(t,3))}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}};function su(i,e,t){let n=`${i.x},${i.y},${i.z}-${e.x},${e.y},${e.z}`,r=`${e.x},${e.y},${e.z}-${i.x},${i.y},${i.z}`;return t.has(n)!==!0&&t.has(r)!==!0&&(t.add(n),t.add(r),!0)}var Tg=Object.freeze({__proto__:null,BoxGeometry:Vi,CapsuleGeometry:Ul,CircleGeometry:Dr,ConeGeometry:Dl,CylinderGeometry:tr,DodecahedronGeometry:Nl,EdgesGeometry:Ol,ExtrudeGeometry:gn,IcosahedronGeometry:zl,LatheGeometry:ra,OctahedronGeometry:kl,PlaneGeometry:ii,PolyhedronGeometry:fn,RingGeometry:Br,ShapeGeometry:zr,SphereGeometry:Vl,TetrahedronGeometry:Hl,TorusGeometry:Gl,TorusKnotGeometry:Wl,TubeGeometry:jl,WireframeGeometry:Xl});var kr=class extends ki{constructor(e){super(),this.isMeshStandardMaterial=!0,this.defines={STANDARD:""},this.type="MeshStandardMaterial",this.color=new we(16777215),this.roughness=1,this.metalness=0,this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new we(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=0,this.normalScale=new le(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.roughnessMap=null,this.metalnessMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new Ht,this.envMapIntensity=1,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.defines={STANDARD:""},this.color.copy(e.color),this.roughness=e.roughness,this.metalness=e.metalness,this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.roughnessMap=e.roughnessMap,this.metalnessMap=e.metalnessMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.envMapIntensity=e.envMapIntensity,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}};function Ps(i,e,t){return!i||!t&&i.constructor===e?i:typeof e.BYTES_PER_ELEMENT=="number"?new e(i):Array.prototype.slice.call(i)}function Kf(i){return ArrayBuffer.isView(i)&&!(i instanceof DataView)}var ir=class{constructor(e,t,n,r){this.parameterPositions=e,this._cachedIndex=0,this.resultBuffer=r!==void 0?r:new t.constructor(n),this.sampleValues=t,this.valueSize=n,this.settings=null,this.DefaultSettings_={}}evaluate(e){let t=this.parameterPositions,n=this._cachedIndex,r=t[n],s=t[n-1];t:{e:{let a;i:{n:if(!(e<r)){for(let o=n+2;;){if(r===void 0){if(e<s)break n;return n=t.length,this._cachedIndex=n,this.copySampleValue_(n-1)}if(n===o)break;if(s=r,r=t[++n],e<r)break e}a=t.length;break i}if(e>=s)break t;{let o=t[1];e<o&&(n=2,s=o);for(let l=n-2;;){if(s===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(n===l)break;if(r=s,s=t[--n-1],e>=s)break e}a=n,n=0}}for(;n<a;){let o=n+a>>>1;e<t[o]?a=o:n=o+1}if(r=t[n],s=t[n-1],s===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(r===void 0)return n=t.length,this._cachedIndex=n,this.copySampleValue_(n-1)}this._cachedIndex=n,this.intervalChanged_(n,s,r)}return this.interpolate_(n,s,e,r)}getSettings_(){return this.settings||this.DefaultSettings_}copySampleValue_(e){let t=this.resultBuffer,n=this.sampleValues,r=this.valueSize,s=e*r;for(let a=0;a!==r;++a)t[a]=n[s+a];return t}interpolate_(){throw new Error("call to abstract method")}intervalChanged_(){}},ql=class extends ir{constructor(e,t,n,r){super(e,t,n,r),this._weightPrev=-0,this._offsetPrev=-0,this._weightNext=-0,this._offsetNext=-0,this.DefaultSettings_={endingStart:oh,endingEnd:oh}}intervalChanged_(e,t,n){let r=this.parameterPositions,s=e-2,a=e+1,o=r[s],l=r[a];if(o===void 0)switch(this.getSettings_().endingStart){case lh:s=e,o=2*t-n;break;case ch:s=r.length-2,o=t+r[s]-r[s+1];break;default:s=e,o=n}if(l===void 0)switch(this.getSettings_().endingEnd){case lh:a=e,l=2*n-t;break;case ch:a=1,l=n+r[1]-r[0];break;default:a=e-1,l=t}let c=.5*(n-t),h=this.valueSize;this._weightPrev=c/(t-o),this._weightNext=c/(l-n),this._offsetPrev=s*h,this._offsetNext=a*h}interpolate_(e,t,n,r){let s=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=e*o,c=l-o,h=this._offsetPrev,d=this._offsetNext,u=this._weightPrev,p=this._weightNext,m=(n-t)/(r-t),v=m*m,g=v*m,f=-u*g+2*u*v-u*m,y=(1+u)*g+(-1.5-2*u)*v+(-.5+u)*m+1,x=(-1-p)*g+(1.5+p)*v+.5*m,M=p*g-p*v;for(let A=0;A!==o;++A)s[A]=f*a[h+A]+y*a[c+A]+x*a[l+A]+M*a[d+A];return s}},Yl=class extends ir{constructor(e,t,n,r){super(e,t,n,r)}interpolate_(e,t,n,r){let s=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=e*o,c=l-o,h=(n-t)/(r-t),d=1-h;for(let u=0;u!==o;++u)s[u]=a[c+u]*d+a[l+u]*h;return s}},Zl=class extends ir{constructor(e,t,n,r){super(e,t,n,r)}interpolate_(e){return this.copySampleValue_(e-1)}},ei=class{constructor(e,t,n,r){if(e===void 0)throw new Error("THREE.KeyframeTrack: track name is undefined");if(t===void 0||t.length===0)throw new Error("THREE.KeyframeTrack: no keyframes in track named "+e);this.name=e,this.times=Ps(t,this.TimeBufferType),this.values=Ps(n,this.ValueBufferType),this.setInterpolation(r||this.DefaultInterpolation)}static toJSON(e){let t=e.constructor,n;if(t.toJSON!==this.toJSON)n=t.toJSON(e);else{n={name:e.name,times:Ps(e.times,Array),values:Ps(e.values,Array)};let r=e.getInterpolation();r!==e.DefaultInterpolation&&(n.interpolation=r)}return n.type=e.ValueTypeName,n}InterpolantFactoryMethodDiscrete(e){return new Zl(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodLinear(e){return new Yl(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodSmooth(e){return new ql(this.times,this.values,this.getValueSize(),e)}setInterpolation(e){let t;switch(e){case Bs:t=this.InterpolantFactoryMethodDiscrete;break;case ol:t=this.InterpolantFactoryMethodLinear;break;case Xa:t=this.InterpolantFactoryMethodSmooth}if(t===void 0){let n="unsupported interpolation for "+this.ValueTypeName+" keyframe track named "+this.name;if(this.createInterpolant===void 0){if(e===this.DefaultInterpolation)throw new Error(n);this.setInterpolation(this.DefaultInterpolation)}return console.warn("THREE.KeyframeTrack:",n),this}return this.createInterpolant=t,this}getInterpolation(){switch(this.createInterpolant){case this.InterpolantFactoryMethodDiscrete:return Bs;case this.InterpolantFactoryMethodLinear:return ol;case this.InterpolantFactoryMethodSmooth:return Xa}}getValueSize(){return this.values.length/this.times.length}shift(e){if(e!==0){let t=this.times;for(let n=0,r=t.length;n!==r;++n)t[n]+=e}return this}scale(e){if(e!==1){let t=this.times;for(let n=0,r=t.length;n!==r;++n)t[n]*=e}return this}trim(e,t){let n=this.times,r=n.length,s=0,a=r-1;for(;s!==r&&n[s]<e;)++s;for(;a!==-1&&n[a]>t;)--a;if(++a,s!==0||a!==r){s>=a&&(a=Math.max(a,1),s=a-1);let o=this.getValueSize();this.times=n.slice(s,a),this.values=this.values.slice(s*o,a*o)}return this}validate(){let e=!0,t=this.getValueSize();t-Math.floor(t)!=0&&(console.error("THREE.KeyframeTrack: Invalid value size in track.",this),e=!1);let n=this.times,r=this.values,s=n.length;s===0&&(console.error("THREE.KeyframeTrack: Track is empty.",this),e=!1);let a=null;for(let o=0;o!==s;o++){let l=n[o];if(typeof l=="number"&&isNaN(l)){console.error("THREE.KeyframeTrack: Time is not a valid number.",this,o,l),e=!1;break}if(a!==null&&a>l){console.error("THREE.KeyframeTrack: Out of order keys.",this,o,l,a),e=!1;break}a=l}if(r!==void 0&&Kf(r))for(let o=0,l=r.length;o!==l;++o){let c=r[o];if(isNaN(c)){console.error("THREE.KeyframeTrack: Value is not a valid number.",this,o,c),e=!1;break}}return e}optimize(){let e=this.times.slice(),t=this.values.slice(),n=this.getValueSize(),r=this.getInterpolation()===Xa,s=e.length-1,a=1;for(let o=1;o<s;++o){let l=!1,c=e[o];if(c!==e[o+1]&&(o!==1||c!==e[0]))if(r)l=!0;else{let h=o*n,d=h-n,u=h+n;for(let p=0;p!==n;++p){let m=t[h+p];if(m!==t[d+p]||m!==t[u+p]){l=!0;break}}}if(l){if(o!==a){e[a]=e[o];let h=o*n,d=a*n;for(let u=0;u!==n;++u)t[d+u]=t[h+u]}++a}}if(s>0){e[a]=e[s];for(let o=s*n,l=a*n,c=0;c!==n;++c)t[l+c]=t[o+c];++a}return a!==e.length?(this.times=e.slice(0,a),this.values=t.slice(0,a*n)):(this.times=e,this.values=t),this}clone(){let e=this.times.slice(),t=this.values.slice(),n=new this.constructor(this.name,e,t);return n.createInterpolant=this.createInterpolant,n}};ei.prototype.TimeBufferType=Float32Array,ei.prototype.ValueBufferType=Float32Array,ei.prototype.DefaultInterpolation=ol;var cn=class extends ei{constructor(e,t,n){super(e,t,n)}};cn.prototype.ValueTypeName="bool",cn.prototype.ValueBufferType=Array,cn.prototype.DefaultInterpolation=Bs,cn.prototype.InterpolantFactoryMethodLinear=void 0,cn.prototype.InterpolantFactoryMethodSmooth=void 0;var Kl=class extends ei{};Kl.prototype.ValueTypeName="color";var Jl=class extends ei{};Jl.prototype.ValueTypeName="number";var $l=class extends ir{constructor(e,t,n,r){super(e,t,n,r)}interpolate_(e,t,n,r){let s=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=(n-t)/(r-t),c=e*o;for(let h=c+o;c!==h;c+=4)kt.slerpFlat(s,0,a,c-o,a,c,l);return s}},sa=class extends ei{InterpolantFactoryMethodLinear(e){return new $l(this.times,this.values,this.getValueSize(),e)}};sa.prototype.ValueTypeName="quaternion",sa.prototype.InterpolantFactoryMethodSmooth=void 0;var hn=class extends ei{constructor(e,t,n){super(e,t,n)}};hn.prototype.ValueTypeName="string",hn.prototype.ValueBufferType=Array,hn.prototype.DefaultInterpolation=Bs,hn.prototype.InterpolantFactoryMethodLinear=void 0,hn.prototype.InterpolantFactoryMethodSmooth=void 0;var Ql=class extends ei{};Ql.prototype.ValueTypeName="vector";var ec=class{constructor(e,t,n){let r=this,s,a=!1,o=0,l=0,c=[];this.onStart=void 0,this.onLoad=e,this.onProgress=t,this.onError=n,this.itemStart=function(h){l++,a===!1&&r.onStart!==void 0&&r.onStart(h,o,l),a=!0},this.itemEnd=function(h){o++,r.onProgress!==void 0&&r.onProgress(h,o,l),o===l&&(a=!1,r.onLoad!==void 0&&r.onLoad())},this.itemError=function(h){r.onError!==void 0&&r.onError(h)},this.resolveURL=function(h){return s?s(h):h},this.setURLModifier=function(h){return s=h,this},this.addHandler=function(h,d){return c.push(h,d),this},this.removeHandler=function(h){let d=c.indexOf(h);return d!==-1&&c.splice(d,2),this},this.getHandler=function(h){for(let d=0,u=c.length;d<u;d+=2){let p=c[d],m=c[d+1];if(p.global&&(p.lastIndex=0),p.test(h))return m}return null}}},Jf=new ec,tc=class{constructor(e){this.manager=e!==void 0?e:Jf,this.crossOrigin="anonymous",this.withCredentials=!1,this.path="",this.resourcePath="",this.requestHeader={}}load(){}loadAsync(e,t){let n=this;return new Promise(function(r,s){n.load(e,r,t,s)})}parse(){}setCrossOrigin(e){return this.crossOrigin=e,this}setWithCredentials(e){return this.withCredentials=e,this}setPath(e){return this.path=e,this}setResourcePath(e){return this.resourcePath=e,this}setRequestHeader(e){return this.requestHeader=e,this}};tc.DEFAULT_MATERIAL_NAME="__DEFAULT";var Vr=class extends xt{constructor(e,t=1){super(),this.isLight=!0,this.type="Light",this.color=new we(e),this.intensity=t}dispose(){}copy(e,t){return super.copy(e,t),this.color.copy(e.color),this.intensity=e.intensity,this}toJSON(e){let t=super.toJSON(e);return t.object.color=this.color.getHex(),t.object.intensity=this.intensity,this.groundColor!==void 0&&(t.object.groundColor=this.groundColor.getHex()),this.distance!==void 0&&(t.object.distance=this.distance),this.angle!==void 0&&(t.object.angle=this.angle),this.decay!==void 0&&(t.object.decay=this.decay),this.penumbra!==void 0&&(t.object.penumbra=this.penumbra),this.shadow!==void 0&&(t.object.shadow=this.shadow.toJSON()),this.target!==void 0&&(t.object.target=this.target.uuid),t}},aa=class extends Vr{constructor(e,t,n){super(e,n),this.isHemisphereLight=!0,this.type="HemisphereLight",this.position.copy(xt.DEFAULT_UP),this.updateMatrix(),this.groundColor=new we(t)}copy(e,t){return super.copy(e,t),this.groundColor.copy(e.groundColor),this}},Eo=new fe,au=new L,ou=new L,oa=class{constructor(e){this.camera=e,this.intensity=1,this.bias=0,this.normalBias=0,this.radius=1,this.blurSamples=8,this.mapSize=new le(512,512),this.map=null,this.mapPass=null,this.matrix=new fe,this.autoUpdate=!0,this.needsUpdate=!1,this._frustum=new Kn,this._frameExtents=new le(1,1),this._viewportCount=1,this._viewports=[new He(0,0,1,1)]}getViewportCount(){return this._viewportCount}getFrustum(){return this._frustum}updateMatrices(e){let t=this.camera,n=this.matrix;au.setFromMatrixPosition(e.matrixWorld),t.position.copy(au),ou.setFromMatrixPosition(e.target.matrixWorld),t.lookAt(ou),t.updateMatrixWorld(),Eo.multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse),this._frustum.setFromProjectionMatrix(Eo),n.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),n.multiply(Eo)}getViewport(e){return this._viewports[e]}getFrameExtents(){return this._frameExtents}dispose(){this.map&&this.map.dispose(),this.mapPass&&this.mapPass.dispose()}copy(e){return this.camera=e.camera.clone(),this.intensity=e.intensity,this.bias=e.bias,this.radius=e.radius,this.mapSize.copy(e.mapSize),this}clone(){return new this.constructor().copy(this)}toJSON(){let e={};return this.intensity!==1&&(e.intensity=this.intensity),this.bias!==0&&(e.bias=this.bias),this.normalBias!==0&&(e.normalBias=this.normalBias),this.radius!==1&&(e.radius=this.radius),this.mapSize.x===512&&this.mapSize.y===512||(e.mapSize=this.mapSize.toArray()),e.camera=this.camera.toJSON(!1).object,delete e.camera.matrix,e}};var lu=new fe,Sr=new L,Ao=new L,ic=class extends oa{constructor(){super(new yt(90,1,.5,500)),this.isPointLightShadow=!0,this._frameExtents=new le(4,2),this._viewportCount=6,this._viewports=[new He(2,1,1,1),new He(0,1,1,1),new He(3,1,1,1),new He(1,1,1,1),new He(3,0,1,1),new He(1,0,1,1)],this._cubeDirections=[new L(1,0,0),new L(-1,0,0),new L(0,0,1),new L(0,0,-1),new L(0,1,0),new L(0,-1,0)],this._cubeUps=[new L(0,1,0),new L(0,1,0),new L(0,1,0),new L(0,1,0),new L(0,0,1),new L(0,0,-1)]}updateMatrices(e,t=0){let n=this.camera,r=this.matrix,s=e.distance||n.far;s!==n.far&&(n.far=s,n.updateProjectionMatrix()),Sr.setFromMatrixPosition(e.matrixWorld),n.position.copy(Sr),Ao.copy(n.position),Ao.add(this._cubeDirections[t]),n.up.copy(this._cubeUps[t]),n.lookAt(Ao),n.updateMatrixWorld(),r.makeTranslation(-Sr.x,-Sr.y,-Sr.z),lu.multiplyMatrices(n.projectionMatrix,n.matrixWorldInverse),this._frustum.setFromProjectionMatrix(lu)}},la=class extends Vr{constructor(e,t,n=0,r=2){super(e,t),this.isPointLight=!0,this.type="PointLight",this.distance=n,this.decay=r,this.shadow=new ic}get power(){return 4*this.intensity*Math.PI}set power(e){this.intensity=e/(4*Math.PI)}dispose(){this.shadow.dispose()}copy(e,t){return super.copy(e,t),this.distance=e.distance,this.decay=e.decay,this.shadow=e.shadow.clone(),this}},nc=class extends oa{constructor(){super(new Jn(-5,5,5,-5,.5,500)),this.isDirectionalLightShadow=!0}},ca=class extends Vr{constructor(e,t){super(e,t),this.isDirectionalLight=!0,this.type="DirectionalLight",this.position.copy(xt.DEFAULT_UP),this.updateMatrix(),this.target=new xt,this.shadow=new nc}dispose(){this.shadow.dispose()}copy(e){return super.copy(e),this.target=e.target.clone(),this.shadow=e.shadow.clone(),this}};var Eg=new fe,Ag=new fe,Cg=new fe;var Rg=new L,Pg=new kt,Lg=new L,Ig=new L;var Ug=new L,Dg=new kt,Ng=new L,Og=new L;var gc="\\[\\]\\.:\\/",$f=new RegExp("["+gc+"]","g"),Co="[^"+gc+"]",Qf="[^"+gc.replace("\\.","")+"]",em=new RegExp("^"+/((?:WC+[\/:])*)/.source.replace("WC",Co)+/(WCOD+)?/.source.replace("WCOD",Qf)+/(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC",Co)+/\.(WC+)(?:\[(.+)\])?/.source.replace("WC",Co)+"$"),tm=["material","materials","bones","map"],Je=class i{constructor(e,t,n){this.path=t,this.parsedPath=n||i.parseTrackName(t),this.node=i.findNode(e,this.parsedPath.nodeName),this.rootNode=e,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}static create(e,t,n){return e&&e.isAnimationObjectGroup?new i.Composite(e,t,n):new i(e,t,n)}static sanitizeNodeName(e){return e.replace(/\s/g,"_").replace($f,"")}static parseTrackName(e){let t=em.exec(e);if(t===null)throw new Error("PropertyBinding: Cannot parse trackName: "+e);let n={nodeName:t[2],objectName:t[3],objectIndex:t[4],propertyName:t[5],propertyIndex:t[6]},r=n.nodeName&&n.nodeName.lastIndexOf(".");if(r!==void 0&&r!==-1){let s=n.nodeName.substring(r+1);tm.indexOf(s)!==-1&&(n.nodeName=n.nodeName.substring(0,r),n.objectName=s)}if(n.propertyName===null||n.propertyName.length===0)throw new Error("PropertyBinding: can not parse propertyName from trackName: "+e);return n}static findNode(e,t){if(t===void 0||t===""||t==="."||t===-1||t===e.name||t===e.uuid)return e;if(e.skeleton){let n=e.skeleton.getBoneByName(t);if(n!==void 0)return n}if(e.children){let n=function(s){for(let a=0;a<s.length;a++){let o=s[a];if(o.name===t||o.uuid===t)return o;let l=n(o.children);if(l)return l}return null},r=n(e.children);if(r)return r}return null}_getValue_unavailable(){}_setValue_unavailable(){}_getValue_direct(e,t){e[t]=this.targetObject[this.propertyName]}_getValue_array(e,t){let n=this.resolvedProperty;for(let r=0,s=n.length;r!==s;++r)e[t++]=n[r]}_getValue_arrayElement(e,t){e[t]=this.resolvedProperty[this.propertyIndex]}_getValue_toArray(e,t){this.resolvedProperty.toArray(e,t)}_setValue_direct(e,t){this.targetObject[this.propertyName]=e[t]}_setValue_direct_setNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.needsUpdate=!0}_setValue_direct_setMatrixWorldNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_array(e,t){let n=this.resolvedProperty;for(let r=0,s=n.length;r!==s;++r)n[r]=e[t++]}_setValue_array_setNeedsUpdate(e,t){let n=this.resolvedProperty;for(let r=0,s=n.length;r!==s;++r)n[r]=e[t++];this.targetObject.needsUpdate=!0}_setValue_array_setMatrixWorldNeedsUpdate(e,t){let n=this.resolvedProperty;for(let r=0,s=n.length;r!==s;++r)n[r]=e[t++];this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_arrayElement(e,t){this.resolvedProperty[this.propertyIndex]=e[t]}_setValue_arrayElement_setNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.needsUpdate=!0}_setValue_arrayElement_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_fromArray(e,t){this.resolvedProperty.fromArray(e,t)}_setValue_fromArray_setNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.needsUpdate=!0}_setValue_fromArray_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.matrixWorldNeedsUpdate=!0}_getValue_unbound(e,t){this.bind(),this.getValue(e,t)}_setValue_unbound(e,t){this.bind(),this.setValue(e,t)}bind(){let e=this.node,t=this.parsedPath,n=t.objectName,r=t.propertyName,s=t.propertyIndex;if(e||(e=i.findNode(this.rootNode,t.nodeName),this.node=e),this.getValue=this._getValue_unavailable,this.setValue=this._setValue_unavailable,!e)return void console.warn("THREE.PropertyBinding: No target node found for track: "+this.path+".");if(n){let c=t.objectIndex;switch(n){case"materials":if(!e.material)return void console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.",this);if(!e.material.materials)return void console.error("THREE.PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.",this);e=e.material.materials;break;case"bones":if(!e.skeleton)return void console.error("THREE.PropertyBinding: Can not bind to bones as node does not have a skeleton.",this);e=e.skeleton.bones;for(let h=0;h<e.length;h++)if(e[h].name===c){c=h;break}break;case"map":if("map"in e){e=e.map;break}if(!e.material)return void console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.",this);if(!e.material.map)return void console.error("THREE.PropertyBinding: Can not bind to material.map as node.material does not have a map.",this);e=e.material.map;break;default:if(e[n]===void 0)return void console.error("THREE.PropertyBinding: Can not bind to objectName of node undefined.",this);e=e[n]}if(c!==void 0){if(e[c]===void 0)return void console.error("THREE.PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.",this,e);e=e[c]}}let a=e[r];if(a===void 0){let c=t.nodeName;return void console.error("THREE.PropertyBinding: Trying to update property for track: "+c+"."+r+" but it wasn't found.",e)}let o=this.Versioning.None;this.targetObject=e,e.needsUpdate!==void 0?o=this.Versioning.NeedsUpdate:e.matrixWorldNeedsUpdate!==void 0&&(o=this.Versioning.MatrixWorldNeedsUpdate);let l=this.BindingType.Direct;if(s!==void 0){if(r==="morphTargetInfluences"){if(!e.geometry)return void console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.",this);if(!e.geometry.morphAttributes)return void console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.",this);e.morphTargetDictionary[s]!==void 0&&(s=e.morphTargetDictionary[s])}l=this.BindingType.ArrayElement,this.resolvedProperty=a,this.propertyIndex=s}else a.fromArray!==void 0&&a.toArray!==void 0?(l=this.BindingType.HasFromToArray,this.resolvedProperty=a):Array.isArray(a)?(l=this.BindingType.EntireArray,this.resolvedProperty=a):this.propertyName=r;this.getValue=this.GetterByBindingType[l],this.setValue=this.SetterByBindingTypeAndVersioning[l][o]}unbind(){this.node=null,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}};Je.Composite=class{constructor(i,e,t){let n=t||Je.parseTrackName(e);this._targetGroup=i,this._bindings=i.subscribe_(e,n)}getValue(i,e){this.bind();let t=this._targetGroup.nCachedObjects_,n=this._bindings[t];n!==void 0&&n.getValue(i,e)}setValue(i,e){let t=this._bindings;for(let n=this._targetGroup.nCachedObjects_,r=t.length;n!==r;++n)t[n].setValue(i,e)}bind(){let i=this._bindings;for(let e=this._targetGroup.nCachedObjects_,t=i.length;e!==t;++e)i[e].bind()}unbind(){let i=this._bindings;for(let e=this._targetGroup.nCachedObjects_,t=i.length;e!==t;++e)i[e].unbind()}},Je.prototype.BindingType={Direct:0,EntireArray:1,ArrayElement:2,HasFromToArray:3},Je.prototype.Versioning={None:0,NeedsUpdate:1,MatrixWorldNeedsUpdate:2},Je.prototype.GetterByBindingType=[Je.prototype._getValue_direct,Je.prototype._getValue_array,Je.prototype._getValue_arrayElement,Je.prototype._getValue_toArray],Je.prototype.SetterByBindingTypeAndVersioning=[[Je.prototype._setValue_direct,Je.prototype._setValue_direct_setNeedsUpdate,Je.prototype._setValue_direct_setMatrixWorldNeedsUpdate],[Je.prototype._setValue_array,Je.prototype._setValue_array_setNeedsUpdate,Je.prototype._setValue_array_setMatrixWorldNeedsUpdate],[Je.prototype._setValue_arrayElement,Je.prototype._setValue_arrayElement_setNeedsUpdate,Je.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate],[Je.prototype._setValue_fromArray,Je.prototype._setValue_fromArray_setNeedsUpdate,Je.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate]];var Fg=new Float32Array(1);var cu=new fe,Hr=class{constructor(e,t,n=0,r=1/0){this.ray=new un(e,t),this.near=n,this.far=r,this.camera=null,this.layers=new Lr,this.params={Mesh:{},Line:{threshold:1},LOD:{},Points:{threshold:1},Sprite:{}}}set(e,t){this.ray.set(e,t)}setFromCamera(e,t){t.isPerspectiveCamera?(this.ray.origin.setFromMatrixPosition(t.matrixWorld),this.ray.direction.set(e.x,e.y,.5).unproject(t).sub(this.ray.origin).normalize(),this.camera=t):t.isOrthographicCamera?(this.ray.origin.set(e.x,e.y,(t.near+t.far)/(t.near-t.far)).unproject(t),this.ray.direction.set(0,0,-1).transformDirection(t.matrixWorld),this.camera=t):console.error("THREE.Raycaster: Unsupported camera type: "+t.type)}setFromXRController(e){return cu.identity().extractRotation(e.matrixWorld),this.ray.origin.setFromMatrixPosition(e.matrixWorld),this.ray.direction.set(0,0,-1).applyMatrix4(cu),this}intersectObject(e,t=!0,n=[]){return rc(e,this,n,t),n.sort(hu),n}intersectObjects(e,t=!0,n=[]){for(let r=0,s=e.length;r<s;r++)rc(e[r],this,n,t);return n.sort(hu),n}};function hu(i,e){return i.distance-e.distance}function rc(i,e,t,n){let r=!0;if(i.layers.test(e.layers)&&i.raycast(e,t)===!1&&(r=!1),r===!0&&n===!0){let s=i.children;for(let a=0,o=s.length;a<o;a++)rc(s[a],e,t,!0)}}var Bg=new le;var zg=new L,kg=new L;var Vg=new L;var Hg=new L,Gg=new fe,Wg=new fe;var jg=new L,Xg=new we,qg=new we;var Yg=new L,Zg=new L,Kg=new L;var Jg=new L,$g=new dn;var Qg=new Vt;var e0=new L;typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register",{detail:{revision:Ro}})),typeof window<"u"&&(window.__THREE__?console.warn("WARNING: Multiple instances of Three.js being imported."):window.__THREE__=Ro);var Nu={"-":i=>-i,"+":i=>+i,"!":i=>!i},im={"+":(i,e)=>i+e,"-":(i,e)=>i-e,"*":(i,e)=>i*e,"/":(i,e)=>i/e,"%":(i,e)=>i%e,"**":(i,e)=>i**e,">":(i,e)=>i>e,"<":(i,e)=>i<e,">=":(i,e)=>i>=e,"<=":(i,e)=>i<=e,"==":(i,e)=>i==e,"!=":(i,e)=>i!=e,"===":(i,e)=>i===e,"!==":(i,e)=>i!==e,"&&":(i,e)=>i&&e,"||":(i,e)=>i||e},vc={"||":1,"&&":2,"==":3,"!=":3,"===":3,"!==":3,">":4,"<":4,">=":4,"<=":4,"+":5,"-":5,"*":6,"/":6,"%":6,"**":7},nm=Object.fromEntries(Object.getOwnPropertyNames(Math).filter(i=>i!=="random").map(i=>[i,Math[i]]));function Ou(i,e){if(i==null)throw Error("\u65E0\u6CD5\u8BFB\u53D6\u7A7A\u5F15\u7528");if(["__proto__","prototype","constructor","caller","callee","arguments","toString","valueOf"].includes(String(e))||typeof i=="function")throw Error("\u4E0D\u652F\u6301\u7684\u5C5E\u6027 "+e);if(Array.isArray(i)&&!(String(e).match(/^\d+$/)||["x","y","z","length","valueAtTime"].includes(e)))throw Error("\u672A\u77E5\u5411\u91CF\u5C5E\u6027 "+e);let t=i[e];if(t===void 0)throw Error("\u672A\u77E5\u5C5E\u6027 "+e);return t}function Fu(i){let e=i.trim().replace(/;$/,""),t=0,n=[],r=/\s*(?:(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([A-Za-z_$][A-Za-z_$\d]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(===|!==|\*\*|&&|\|\||==|!=|<=|>=|[+\-*/%<>()\[\],.!?:]))/gy;for(;t<e.length;){r.lastIndex=t;let d=r.exec(e);if(!d)throw Error("\u8868\u8FBE\u5F0F\u8BED\u6CD5\u9519\u8BEF\uFF0C\u4F4D\u7F6E "+(t+1));t=r.lastIndex,n.push(d[1]?{n:+d[1]}:d[2]?{id:d[2]}:d[3]?{str:d[3].slice(1,-1).replace(/\\(["'\\])/g,"$1")}:d[4])}t=0;let s=()=>n[t],a=d=>{if(s()!==d)throw Error("\u7F3A\u5C11 "+d);t++};function o(d){let u=[];if(s()!==d)for(u.push(c(0));s()===",";)t++,u.push(c(0));return a(d),u}function l(){let d=n[t++],u;if(d in Nu&&typeof d=="string"){let p=l();u=m=>Nu[d](p(m))}else if(d==="(")u=c(0),a(")");else if(d==="["){let p=o("]");u=m=>p.map(v=>v(m))}else if(d&&typeof d=="object")"n"in d?u=()=>d.n:"str"in d?u=()=>d.str:u=p=>{if(!Object.hasOwn(p,d.id))throw Error("\u672A\u77E5\u6807\u8BC6 "+d.id);return p[d.id]};else throw Error("\u9700\u8981\u6570\u503C\u6216\u5C5E\u6027");for(;;){let p=u;if(s()==="."){t++;let m=n[t++]?.id;if(!m)throw Error("\u7F3A\u5C11\u5C5E\u6027\u540D");u=v=>Ou(p(v),m)}else if(s()==="["){t++;let m=c(0);a("]"),u=v=>Ou(p(v),m(v))}else if(s()==="("){t++;let m=o(")");u=v=>{let g=p(v);if(typeof g!="function")throw Error("\u8BE5\u503C\u4E0D\u53EF\u8C03\u7528");return g(...m.map(f=>f(v)))}}else break}return u}function c(d){let u=l();for(;typeof s()=="string"&&(vc[s()]||0)>=d&&vc[s()];){let p=n[t++],m=u,v=c(vc[p]+(p==="**"?0:1));u=g=>im[p](m(g),v(g))}if(d===0&&s()==="?"){t++;let p=u,m=c(0);a(":");let v=c(0);u=g=>p(g)?m(g):v(g)}return u}let h=c(0);if(t!==n.length)throw Error("\u8868\u8FBE\u5F0F\u672B\u5C3E\u5B58\u5728\u591A\u4F59\u5185\u5BB9");return(d,u,p,m,v,g,f,y,x,M,A,b)=>h({time:d,value:u,wiggle:p,loopOut:m,linear:v,ease:g,thisComp:f,thisLayer:y,transform:x,valueAtTime:M,sin:A,cos:b,Math:nm,true:!0,false:!1})}var be=(i,e=0,t=1)=>Math.min(t,Math.max(e,i)),ni=(i,e,t)=>i+(e-i)*t,lt=()=>Math.random().toString(36).slice(2,10),qe=i=>JSON.parse(JSON.stringify(i)),yn={text:"\u6587\u5B57",solid:"\u4E09\u7EF4\u51E0\u4F55",shape:"\u5F62\u72B6",null:"\u7A7A\u5BF9\u8C61",adjust:"\u8C03\u6574",comp:"\u9884\u5408\u6210",camera:"\u6444\u50CF\u673A",light:"\u706F\u5149",particles:"\u7C92\u5B50",audio:"\u97F3\u8272",field:"\u7A7A\u95F4\u573A"},xc={text:"#eb8c62",solid:"#f1a15d",shape:"#8ecaa4",null:"#b299db",adjust:"#e2c475",comp:"#eac373",camera:"#7bb3dd",light:"#e3cf88",particles:"#d592b8",audio:"#73b7ac",field:"#ad93d5"},rm={x:0,y:0,z:0,ax:0,ay:0,az:0,sx:100,sy:100,sz:100,rx:0,ry:0,rz:0,opacity:100,width:180,height:150,depth:30,bevel:3,metal:.8,rough:.36,heat:0,size:230,tracking:0,leading:1.12,trim:100,stroke:0,count:3,offset:70,bend:0,twist:0,pinX:0,pinY:0,pinAngle:0,pinScale:100,strength:10,radius:160,frequency:1,rate:20,speed:150,life:1.3,gravity:290,drag:.35,seed:17,emitX:0,emitY:0,emitRadius:60,trailWidth:1.15,trail:.1,particleSize:2.3,bounce:.5,friction:.26,forceX:0,forceY:0,rangeStart:0,rangeEnd:100,rangeOffset:0,softness:0,charY:0,charR:0,charS:100,charO:100,targetX:0,targetY:0,targetZ:0,fov:32,focus:900,aperture:0,power:2,volume:.24,pitch:66,beat:.48,remap:0,blur:0,glow:0,shadow:0,hue:0,saturation:100,brightness:100,feather:0};function mt(i,e,t={}){let n={id:lt(),type:i,name:e||yn[i],visible:!0,locked:!1,start:0,end:15,parent:"",color:xc[i],fill:"#f18d52",strokeColor:"#ffe6bf",trailColor:"#fd9442",hitColor:"#b85d31",blend:"normal",keys:{},expr:{},nodes:[],masks:[],fx:[],ops:[],pins:[],shape:"rect",text:"\u706B",font:"\u523B\u94F8\u4F53",align:"center",unit:"char",cast:!0,receive:!0,...t,props:{...rm,...t.props}};for(let r of["fill","strokeColor","trailColor","hitColor"])for(let[s,a]of[..."RGB"].entries())n.props[r+a]??=parseInt(n[r].slice(1+s*2,3+s*2),16);return n}function Ut(i,e,t,n){return"#"+[..."RGB"].map(r=>Math.round(be(Me(i,e,t+r,n),0,255)).toString(16).padStart(2,"0")).join("")}function ma(i="\u5408\u6210 01",e=15){return{id:lt(),name:i,w:1280,h:720,fps:30,duration:e,ws:0,we:e,bg:"#171a1d",transparent:!1,motion:!1,shutter:180,phase:-90,layers:[]}}function _c(){let i=ma();return{version:1,name:"\u672A\u547D\u540D\u5DE5\u7A0B",active:i.id,comps:[i]}}function Ai(i,e,t="bezier"){return{id:lt(),t:i,v:e,in:t,out:t,h1:.333,h2:.667,v1:0,v2:1}}function Ei(i,e,t){return i.keys[e]=t.map(([n,r,s])=>Ai(n,r,s)),i}function Wt(i,e,t,n){let r=i.keys[e];if(!r){i.props[e]=n;return}let s=r.find(a=>Math.abs(a.t-t)<5e-4);s?s.v=n:r.push(Ai(t,n)),r.sort((a,o)=>a.t-o.t)}var fa=(i,e,t,n,r)=>{let s=1-r;return s*s*s*i+3*s*s*r*e+3*s*r*r*t+r*r*r*n};function sm(i,e,t){if(i.out==="hold"||e.in==="hold")return 0;if(i.out==="linear"&&e.in==="linear")return t;let n=i.out==="linear"?1/3:i.h1??.333,r=e.in==="linear"?2/3:e.h2??.667,s=i.out==="linear"?1/3:i.v1??0,a=e.in==="linear"?2/3:e.v2??1,o=0,l=1;for(let c=0;c<14;c++){let h=(o+l)/2;fa(0,n,r,1,h)<t?o=h:l=h}return fa(0,s,a,1,(o+l)/2)}function yc(i,e,t){let n=i.keys[e];if(!n?.length)return i.props[e]??0;let r=n.findIndex(l=>l.t>t);if(r===0)return n[0].v;if(r<0)return n.at(-1).v;let s=n[r-1],a=n[r],o=sm(s,a,(t-s.t)/(a.t-s.t));if((e==="x"||e==="y")&&(s.spatial||a.spatial)){let l=e==="x"?"y":"x",c=i.keys[l]?.find(y=>Math.abs(y.t-s.t)<.001)?.v??i.props[l],h=i.keys[l]?.find(y=>Math.abs(y.t-a.t)<.001)?.v??i.props[l],d=e==="x"?0:1,u=1-d,p=y=>[fa(s.v,s.v+(s.sout?.[d]||0),a.v+(a.sin?.[d]||0),a.v,y),fa(c,c+(s.sout?.[u]||0),h+(a.sin?.[u]||0),h,y)],m=[0],v=p(0);for(let y=1;y<=48;y++){let x=p(y/48);m.push(m[y-1]+Math.hypot(x[0]-v[0],x[1]-v[1])),v=x}let g=o*m[48],f=m.findIndex(y=>y>=g);return f<=0?s.v:p((f-1+(g-m[f-1])/(m[f]-m[f-1]||1))/48)[0]}return ni(s.v,a.v,o)}var Bu=new Map,Gr=new Map;function Me(i,e,t,n,r=[]){if(!e)return 0;let s=yc(e,t,n),a=e.expr[t];if(!a)return s;let o=e.id+"."+t;try{if(r.includes(o))throw Error("\u5FAA\u73AF\u5F15\u7528 \xB7 "+e.name);if(r.length>40)throw Error("\u5F15\u7528\u5C42\u7EA7\u8FC7\u6DF1");let l=[...r,o],c=(A,b,S)=>Me(i,A,b,S,l),h={rotation:"rz",opacity:"opacity",xPosition:"x",yPosition:"y",zPosition:"z",rotationX:"rx",rotationY:"ry",rotationZ:"rz"},d={position:["x","y","z"],scale:["sx","sy","sz"],anchorPoint:["ax","ay","az"]},u=A=>{if(!A)throw Error("\u627E\u4E0D\u5230\u5F15\u7528\u7684\u56FE\u5C42");let b=new Proxy({},{get(S,E){let _=h[E]||E,T=d[E],w=D=>T?T.map(z=>c(A,z,D)):c(A,_,D);if(!T&&!(_ in A.props))throw Error("\u672A\u77E5\u5C5E\u6027 "+String(E));let C=w(n);if(T)return C=C.map((D,z)=>{let j=new Number(D);return j.valueAtTime=ee=>c(A,T[z],ee),j}),C.valueAtTime=w,[C.x,C.y,C.z]=C,C;let I=new Number(C);return I.valueAtTime=w,I}});return new Proxy({transform:b},{get:(S,E)=>E==="transform"?b:b[E]})},p={layer:A=>u(i.layers.find((b,S)=>b.name===A||S+1===A))},m=u(e),v=Bu.get(a);v||(v=Fu(a),Bu.set(a,v));let M=Number(v(n,s,(A,b)=>{let S=n*A,E=Math.floor(S),_=S-E,T=w=>{let C=Math.sin(w*91.45+e.props.seed*4.3)*43758.54;return 2*(C-Math.floor(C))-1};return s+b*ni(T(E),T(E+1),_*_*(3-2*_))},A=>{let b=e.keys[t];if(!b?.length)return s;let S=b[0].t,E=b.at(-1).t,_=E-S;if(n<=E||_<=0)return s;let T=(n-S)/_,w=T%1;return yc(e,t,S+_*(A==="pingpong"&&Math.floor(T)%2?1-w:w))},(A,b,S,E,_)=>ni(E,_,be((A-b)/(S-b||1))),(A,b,S,E,_)=>{let T=be((A-b)/(S-b||1));return ni(E,_,T*T*(3-2*T))},p,m,m.transform,A=>yc(e,t,A),Math.sin,Math.cos,Math));if(!isFinite(M))throw Error("\u8868\u8FBE\u5F0F\u7ED3\u679C\u4E0D\u662F\u6709\u9650\u6570");return Gr.delete(o),M}catch(l){if(Gr.set(o,l.message),r.length)throw l;return s}}function ji(i,e,t=20,n=30){let r={id:lt(),kind:e,x:t,y:n,params:{},inputs:{}};return i.nodes.push(r),r}function ga(i,e){let t=n=>n.type==="camera"&&n.visible&&n.start<=e;return i.layers.find(n=>t(n)&&e<n.end)||i.layers.find(n=>t(n)&&e===n.end)}function Wr(){let i=ma("\u953B\u5B57 \xB7 \u4E3B\u5408\u6210"),e={version:1,name:"\u953B\u5B57",active:i.id,comps:[i]};i.bg="#191c20";let t=mt("text","\u5B57\u5F62\u6BCD\u7248",{text:"\u706B",visible:!1,fill:"#ff9d40",props:{size:345}}),n=mt("solid","\u70BD\u94C1\u5B57\u5757",{source:t.id,fill:"#686361",temper:!0,props:{z:5,depth:27,bevel:3.1,heat:.8,rough:.34,metal:.86}}),r=ji(n,"source",20,48),s=ji(n,"deform",200,48),a=ji(n,"extrude",380,48),o=ji(n,"output",560,48);r.source=t.id,s.inputs.geo=r.id,a.inputs.geo=s.id,o.inputs.geo=a.id,Ei(n,"trim",[[0,14],[2.7,100]]),Ei(n,"depth",[[0,2],[2.7,3],[5.6,34],[7.8,34],[8.04,25],[8.8,29],[9.86,29],[10.04,23],[11.3,25]]),Ei(n,"heat",[[0,.72],[3,.56],[6.8,1],[7.9,.85],[8.04,1.35],[9.7,.77],[10.04,1.22],[11.4,.64],[14.2,0]]),Ei(n,"bend",[[0,0],[7.87,0],[8.04,12],[8.65,3],[9.85,3],[10.04,16],[11.1,7]]),Ei(n,"rough",[[0,.42],[8,.3],[14.3,.23]]);let l=mt("solid","\u8680\u523B\u5E95\u7EB9",{source:t.id,fill:"#603b29",props:{z:4.7,depth:.48,bevel:.12,rough:.56,metal:.55}}),c=mt("solid","\u953B\u9020\u6A21\u53F0",{primitive:"anvil",fill:"#242a2d",props:{z:-22,width:370,height:340,depth:40,bevel:8,rough:.28,metal:.92}}),h=mt("solid","\u51B2\u538B\u9524\u5934",{primitive:"hammer",fill:"#565c63",start:6.62,end:10.84,props:{width:146,height:120,depth:75,z:430,x:21,y:11,bevel:6}});Ei(h,"z",[[6.62,510],[7.39,190],[7.66,228],[8.015,32,"linear"],[8.18,42],[8.74,205],[9.48,200],[9.72,255],[10.015,28,"linear"],[10.19,40],[10.84,510]]);let d=mt("particles","\u98DE\u6E85\u706B\u661F",{source:n.id,collider:c.id,colliders:[n.id],region:!0,fill:"#ffad53",props:{rate:20,speed:190,life:1.45,seed:41,trail:.085,particleSize:1.7,gravity:340}});Ei(d,"rate",[[0,5],[3.2,8],[7.92,15],[8.02,480],[8.16,95],[9.75,12],[10.02,540],[10.17,110],[11.5,8],[13,0]]);let u=mt("field","\u70ED\u6D41\u6270\u52A8",{fieldType:"vortex",props:{x:70,y:15,z:60,strength:12,radius:230}});n.field=u.id,d.field=u.id;let p=mt("light","\u7089\u53E3\u4E3B\u5149",{lightType:"point",fill:"#ffaf6c",props:{x:-260,y:90,z:300,power:4.4}}),m=mt("light","\u51B7\u5149\u8F6E\u5ED3",{lightType:"sun",fill:"#bacbdb",props:{x:260,y:180,z:400,power:1.65}});function v(S,E,_,T,w,C=_){let I=_.map((j,ee)=>j-E[ee]),D=Math.hypot(...I),z=I.reduce((j,ee,$)=>j+ee*(C[$]-E[$])/D,0);return{time:S,x:E[0],y:E[1],z:E[2],targetX:_[0],targetY:_[1],targetZ:_[2],fov:T,aperture:w,focus:z}}function g(S,E,_,T){let w=mt("camera",S,{start:E,end:_});for(let C of["x","y","z","targetX","targetY","targetZ","fov","aperture","focus"])w.props[C]=T[0][C],Ei(w,C,T.map(I=>[I.time,I[C]]));return w}let f=S=>[Me(i,h,"x",S),Me(i,h,"y",S),Me(i,h,"z",S)-9],y=[18,8,30],x=[g("01 \xB7 \u4FEF\u62CD\u7B14\u753B",0,3,[v(0,[-18,-146,710],[0,0,4],37.5,.36),v(2.82,[21,-169,639],[0,0,5],36.5,.48)]),g("02 \xB7 \u63A0\u8FC7\u5B57\u5757\u4FA7\u58C1",3,6.6,[v(3,[-255,-509,246],[-10,-5,12],43,1.45,[-75,-107,10]),v(4.34,[-215,-475,263],[-6,-4,19],40,1.25,[-32,-37,26]),v(6.6,[-87,-451,307],[3,-5,24],39.4,.92,[5,0,33])]),g("03 \xB7 \u9524\u5934\u4E0E\u843D\u70B9",6.6,11.35,[v(6.6,[300,-646,447],[0,0,93],43.5,.67,y),v(7.53,[251,-565,418],[11,0,82],41.5,1.38,f(7.53)),v(7.95,[195,-506,416],[10,0,27],38.4,.68,y),v(8.08,[200,-515,424],[9,2,20],39,.6,y),v(8.29,[197,-509,418],[10,0,25],38.3,.78,y),v(9.59,[156,-500,414],[13,3,50],38.7,1.1,f(9.59)),v(9.97,[132,-469,404],[12,2,24],37.1,.7,y),v(10.1,[136,-479,410],[12,3,19],37.8,.63,y),v(10.85,[128,-490,429],[7,0,24],38.5,.82,y),v(11.35,[115,-500,438],[3,0,23],39,.87,y)]),g("04 \xB7 \u51B7\u5374\u5B9A\u578B",11.35,15,[v(11.35,[-150,-438,370],[-8,-10,19],38.5,1.88,[-88,-95,29]),v(12.1,[-104,-447,440],[-4,-5,20],37.5,1.26,[0,0,26]),v(13.48,[-21,-500,561],[0,0,15],37.5,.75,[0,0,26]),v(14.28,[0,-516,600],[0,0,13],38,.56,[0,0,26])])],M=mt("solid","\u8F66\u95F4\u5730\u576A",{primitive:"floor",fill:"#14171a",props:{width:4200,height:4200,z:-83,rough:.65,metal:.43}}),A=mt("audio","\u7089\u819B \xB7 \u97F3\u8F68",{tone:"forge",events:[8.02,10.02],props:{volume:.23,pitch:55,beat:.6}});Ei(A,"volume",[[0,.12],[5,.2],[8,.32],[10.1,.32],[13,.14],[14.8,.025]]);let b=mt("light","\u7089\u706B\u53CD\u7167",{lightType:"point",noShadow:!0,fill:"#ff4e12",props:{x:-128,y:-116,z:62,power:1.4}});return b.expr.power='thisComp.layer("\u70BD\u94C1\u5B57\u5757").transform.heat * 1.5',i.titleCard="FOUNDRY  /  TYPE STUDY",i.chapters=[{t:0,name:"\u7B14\u753B\u521D\u751F",en:"INSCRIPTION"},{t:3,name:"\u94F8\u9020\u6210\u5F62",en:"EXTRUSION"},{t:6.6,name:"\u70BD\u94C1\u953B\u6253",en:"FORGING"},{t:11.35,name:"\u51B7\u5374\u5B9A\u578B",en:"TEMPERING"}],i.layers=[n,d,h,t,c,l,A,...x,p,m,b,u,M],e}var zu=i=>i.comps.find(e=>e.id===i.active)||i.comps[0];function Mc(i,e=30){let t=Math.round(i*e),n=Math.floor(t/e);return[Math.floor(n/3600),Math.floor(n/60)%60,n%60,t%e].map(r=>String(r).padStart(2,"0")).join(":")}var bc=Math.PI/180;function ku(i,e,t){let n=s=>Me(i,e,s,t),r=new fe().compose(new L(n("x"),n("y"),n("z")),new kt().setFromEuler(new Ht(n("rx")*bc,n("ry")*bc,n("rz")*bc,"XYZ")),new L(n("sx")/100,n("sy")/100,n("sz")/100));return r.multiply(new fe().makeTranslation(-n("ax"),-n("ay"),-n("az"))),e.basis?new fe().fromArray(e.basis).multiply(r):r}function Be(i,e,t,n=[]){if(!e||n.includes(e.id))return new fe;let r=i.layers.find(s=>s.id===e.parent);return Be(i,r,t,[...n,e.id]).multiply(ku(i,e,t))}function Sc(i,e,t){let n=e.filter(Boolean).map(r=>i.layers.find(s=>s.id===r)).filter(r=>r&&r.visible).map(r=>({mode:r.fieldType,center:new L().setFromMatrixPosition(Be(i,r,t)),r:Math.max(.001,Me(i,r,"radius",t)*Be(i,r,t).getMaxScaleOnAxis()),power:Me(i,r,"strength",t)}));return(r,s,a)=>{let o=0,l=0,c=0;for(let h of n){let d=r-h.center.x,u=s-h.center.y,p=a-h.center.z,m=Math.hypot(d,u,p)||.001,v=be(1-m/h.r)**2*h.power;h.mode==="noise"?(o+=v*Math.sin(s*.023+t),l+=v*Math.cos(a*.04+r*.012),c+=v*Math.sin(r*.02+t)):h.mode==="vortex"?(o-=v*u/m,l+=v*d/m,c+=v*.12):(o+=v*d/m,l+=v*u/m,c+=v*p/m)}return[o,l,c]}}function va(i,e,t,n){let r=g=>Me(i,e,g,t),s=Math.max(1,n.depth),a=n.twist*Math.PI/(180*s),o=n.bend,l=r("x"),c=r("y"),h=r("z"),d=[n.field,...e.fields||[]].filter(Boolean),u=Be(i,e,t),p=u.clone().invert(),m=d.length?Sc(i,d,t):null,v=(e.pins||[]).map(g=>{let f=r(g.id+"r")*Math.PI/180;return{...g,tx:r(g.id+"x"),ty:r(g.id+"y"),cos:Math.cos(f),sin:Math.sin(f),s:r(g.id+"s")/100}});return(g,f,y)=>{let x=a*y,M=g*Math.cos(x)-f*Math.sin(x),A=g*Math.sin(x)+f*Math.cos(x),b=y-o*Math.exp(-((g-18)**2+(f-8)**2)/8300);if(m){let S=new L(g,f,y).applyMatrix4(u),E=m(S.x,S.y,S.z);S.addScaledVector(new L(...E),.16).applyMatrix4(p),M+=S.x-g,A+=S.y-f,b+=S.z-y}for(let S of v){let E=g-S.x,_=f-S.y,T=Math.exp(-(E*E+_*_)/(S.radius*S.radius));M+=(S.tx+S.s*(S.cos*E-S.sin*_)-E)*T,A+=(S.ty+S.s*(S.sin*E+S.cos*_)-_)*T}return[M,A,b]}}function Vu(i,e){let t=i.attributes.position,n=i.attributes.normal,r=i.attributes.uv,s=[],a=[],o=[],l=d=>[t.getX(d),t.getY(d),t.getZ(d),n.getX(d),n.getY(d),n.getZ(d),r.getX(d),r.getY(d)],c=(d,u)=>(d[0]-u[0])**2+(d[1]-u[1])**2+(d[2]-u[2])**2;function h(d,u,p,m){let v=c(d,u),g=c(u,p),f=c(p,d),y=Math.max(v,g,f);if(m<9&&y>e*e){g===y?[d,u,p]=[u,p,d]:f===y&&([d,u,p]=[p,d,u]);let x=d.map((M,A)=>(M+u[A])/2);h(d,x,p,m+1),h(x,u,p,m+1);return}for(let x of[d,u,p])s.push(x[0],x[1],x[2]),a.push(x[3],x[4],x[5]),o.push(x[6],x[7])}for(let d=0;d<t.count;d+=3)h(l(d),l(d+1),l(d+2),0);return i.clearGroups(),i.setAttribute("position",new xe(s,3)),i.setAttribute("normal",new xe(a,3)),i.setAttribute("uv",new xe(o,2)),i}function wc(i){let e=[],t="";function n(s,a,o={}){let l=s.find(c=>c.kind==="output")||s.find(c=>c.kind==="group"&&c.children?.some(h=>h.kind==="output"))||s.at(-1);for(let c of s){let h={...c,id:a+c.id,rawId:c.id,inputs:{...Object.fromEntries(Object.entries(c.inputs||{}).map(([d,u])=>[d,a+u])),...o[c.id]}};if(h.kind==="group"){let d={};for(let u of h.exposed||[])(d[u.node]??={})[u.port]=h.inputs[u.key];n(h.children||[],h.id+"/",d),h.kind="pass",h.inputs={geo:h.id+"/"+h.outId}}e.push(h)}return l?a+l.id:""}return t=n(i.nodes||[],""),{map:new Map(e.map(s=>[s.id,s])),root:t}}function xn(i,e,t,n=wc(e)){let r={depth:Me(i,e,"depth",t),bevel:Me(i,e,"bevel",t),field:e.field,bend:Me(i,e,"bend",t),twist:Me(i,e,"twist",t),color:Ut(i,e,"fill",t),extrude:!e.nodes.length},s=new Set;if(!n.root)return r;let a=!1;function o(l){let c=n.map.get(l);if(!(!c||s.has(l))){s.add(l);for(let h of Object.values(c.inputs))o(h);if(c.kind==="extrude"){r.extrude=!0;let h=n.map.get(c.inputs.amount);h&&(r.depth=Me(i,e,"node_"+h.rawId,t))}if(c.kind==="deform"){a=!0;let h=n.map.get(c.inputs.field);h&&(r.field=h.source)}if(c.kind==="output"){let h=n.map.get(c.inputs.color);h&&(r.color=h.params.color||e.fill)}}}return o(n.root),e.nodes.some(l=>l.kind==="deform")&&!a&&(r.field="",r.bend=r.twist=0),r}function jr(i,e,t,n,r,s){let a="node_"+t.rawId+"_"+n;return a in e.props?Me(i,e,a,r):t.params[n]??s}var qr=window.polygonClipping,ya=new Map,Ec=new WeakMap;function Wu(){ya.clear()}var _n=i=>i.length&&(i[0][0]===i.at(-1)[0]&&i[0][1]===i.at(-1)[1]?i:[...i,i[0]]),xa=(i,e,t=0,n=0)=>[[_n([[-i/2+t,-e/2+n],[i/2+t,-e/2+n],[i/2+t,e/2+n],[-i/2+t,e/2+n]])]],Tc=(i,e)=>[[_n(Array.from({length:72},(t,n)=>[Math.cos(n*Math.PI/36)*i/2,Math.sin(n*Math.PI/36)*e/2]))]],am=i=>{let e=i.match(/[MLQCZ]|[-.\d]+/g),t=0,n=[],r=[0,0],s=()=>[+e[t++],+e[t++]];for(;t<e.length;){let a=e[t++];if(a==="M"||a==="L")r=s(),n.push(r);else if(a==="Q"){let o=s(),l=s(),c=r;for(let h=1;h<=10;h++){let d=h/10,u=1-d;n.push([0,1].map(p=>u*u*c[p]+2*u*d*o[p]+d*d*l[p]))}r=l}else if(a==="Z")break}return[_n(n)]},om=["M -40 26 Q -26 22 -21 8 Q -20 2 -26 -3 L -33 -6 Q -34 9 -41 21 Z","M 29 34 L 43 24 Q 34 12 16 3 L 12 6 Q 23 20 29 34 Z","M -2 48 L 12 44 Q 11 22 7 8 Q 3 -16 -9 -29 Q -21 -42 -47 -48 L -49 -44 Q -23 -28 -14 -10 Q -2 13 -2 48 Z","M 4 15 Q 10 -3 21 -16 Q 32 -29 49 -34 L 47 -38 L 34 -47 Q 22 -39 11 -26 Q 3 -14 -2 2 Z"].map(am);function Ac(i,e=.65){if(i.length<4)return i;let t=i[0],n=i.at(-1),r=n[0]-t[0],s=n[1]-t[1],a=r*r+s*s,o=0,l=0;for(let c=1;c<i.length-1;c++){let h=be(((i[c][0]-t[0])*r+(i[c][1]-t[1])*s)/(a||1)),d=Math.hypot(i[c][0]-t[0]-r*h,i[c][1]-t[1]-s*h);d>l&&(l=d,o=c)}return l<=e?[t,n]:[...Ac(i.slice(0,o+1),e).slice(0,-1),...Ac(i.slice(o),e)]}function lm(i,e){let t=e+i;if(ya.has(t))return ya.get(t);e!=="\u5B8B\u4F53"&&!document.fonts.check('760 124px "Noto Sans SC Variable"',i)&&document.fonts.load('760 124px "Noto Sans SC Variable"',i).catch(()=>{});let n=document.createElement("canvas");n.width=n.height=168;let r=n.getContext("2d",{willReadFrequently:!0});r.fillStyle="#fff",r.font="760 124px "+(e==="\u5B8B\u4F53"?'"SimSun",serif':'"Noto Sans SC Variable","Microsoft YaHei",sans-serif'),r.textAlign="center",r.textBaseline="middle",r.fillText(i,84,86);let s=r.getImageData(0,0,168,168).data,a=169,o=new Map,l=(v,g)=>v>=0&&g>=0&&v<168&&g<168&&s[(168*g+v)*4+3]>128,c=(v,g)=>{o.has(v)||o.set(v,[]),o.get(v).push(g)};for(let v=1;v<167;v++)for(let g=1;g<167;g++)if(l(g,v)){let f=v*a+g;l(g,v-1)||c(f,f+1),l(g+1,v)||c(f+1,f+1+a),l(g,v+1)||c(f+1+a,f+a),l(g-1,v)||c(f+a,f)}let h=[],d=[];for(;o.size;){let v=o.keys().next().value,g=v,f=[];do{f.push([g%a-84,84-Math.floor(g/a)]);let x=o.get(g);if(!x)break;let M=x.pop();x.length||o.delete(g),g=M}while(v!==g&&f.length<1e4);if(f.length<5)continue;f=Ac(_n(f)),(f.reduce((x,M,A)=>{let b=f[(A+1)%f.length];return x+M[0]*b[1]-M[1]*b[0]},0)<0?h:d).push([f])}let u=(v,g)=>{let f=!1;for(let y=0,x=v.length-1;y<v.length;x=y++){let M=v[y],A=v[x];M[1]>g[1]!=A[1]>g[1]&&g[0]<(A[0]-M[0])*(g[1]-M[1])/(A[1]-M[1])+M[0]&&(f=!f)}return f},p=v=>Math.abs(v.reduce((g,f,y)=>{let x=v[(y+1)%v.length];return g+f[0]*x[1]-x[0]*f[1]},0));h.sort((v,g)=>p(v[0])-p(g[0]));for(let[v]of d){let g=h.find(([f])=>u(f,v[0]));g&&g.push(v)}let m=h;return m=m.map(v=>v.map(g=>g.map(([f,y])=>[f/124*100,y/124*100]))),ya.set(t,m),m}var Xr=(i,e)=>i.map(t=>t.map(n=>n.map(e)));function Hu(i,e,t,n){let r=p=>Me(i,e,p,t),s=e.text.split(`
`),a=r("size"),o=r("tracking"),l=[...e.text.replace(/\n/g,"")],c=0,h=[],d=l.length,u=[];Ec.set(e,u);for(let p=0;p<s.length;p++){let m=[...s[p]],v=a+o,g=m.length*v-o,f=s[p].split(/\s+/),y=0;for(let x=0;x<m.length;x++,c++){let M=m[x],A=M==="\u706B"&&e.font==="\u523B\u94F8\u4F53"?om:lm(M,e.font),b=(e.unit==="line"?(p+.5)/s.length:e.unit==="word"?(y+.5)/f.length:(c+.5)/d)*100-r("rangeOffset");M===" "&&y++;let S=r("rangeStart"),E=r("rangeEnd"),_=r("softness"),T=b<S||b>E?0:_?be(Math.min(b-S,E-b)/_):1,w=r("charR")*T*Math.PI/180,C=ni(1,r("charS")/100,T),I=(e.align==="left"?0:e.align==="right"?-g:-g/2)+a/2+x*v,D=((s.length-1)/2-p)*a*r("leading")+r("charY")*T,z=ni(1,be(r("charO")/100),T);if(u.push({x:I,y:D,a:z}),!(z<.001))for(let j=0;j<A.length;j++){let ee=[A[j]],$=be((n/100*d-c)*A.length-j);if(!($<=0)){if($<.999){let W=ee[0][0].map(te=>te[1]),ie=Math.min(...W),G=Math.max(...W),Z=ni(G,ie,$);ee=qr.intersection(ee,xa(300,200,0,Z+100))}h.push(...Xr(ee,([W,ie])=>[I+(W*Math.cos(w)-ie*Math.sin(w))*a/100*C,D+(W*Math.sin(w)+ie*Math.cos(w))*a/100*C]))}}}}return h.length?qr.union(...h):[]}function sr(i,e=!0){if(!i?.length)return[];let t=[[...i[0]].slice(0,2)],n=i.length;for(let r=1;r<=(e?n:n-1);r++){let s=i[r-1],a=i[r%n],o=s[4]||s[5]||a[2]||a[3],l=o?18:1;for(let c=1;c<=l;c++){let h=c/l,d=1-h;t.push([0,1].map(u=>d*d*d*s[u]+3*d*d*h*(s[u]+(s[u+4]||0))+3*d*h*h*(a[u]+(a[u+2]||0))+h*h*h*a[u]))}}return t}function cm(i,e){let t=[],n=0;for(let a=1;a<i.length;a++){let o=i[a-1],l=i[a],c=Math.hypot(l[0]-o[0],l[1]-o[1]);t.push(c),n+=c}let r=e*n,s=[i[0]];for(let a=0;a<t.length;a++){let o=i[a],l=i[a+1];if(r>=t[a])s.push(l),r-=t[a];else{s.push([ni(o[0],l[0],r/(t[a]||1)),ni(o[1],l[1],r/(t[a]||1))]);break}}return s}function At(i,e){let t=i.pathKeys;if(!t?.length)return i.paths||[];let n=t.findIndex(o=>o.t>e);if(n===0)return t[0].paths;if(n<0)return t.at(-1).paths;let r=t[n-1],s=t[n],a=(e-r.t)/(s.t-r.t);return r.paths.map((o,l)=>o.map((c,h)=>c.map((d,u)=>ni(d,s.paths[l]?.[h]?.[u]??d,a))))}function Gu(i){let e=s=>Math.abs(s.reduce((a,o,l)=>{let c=s[(l+1)%s.length];return a+o[0]*c[1]-c[0]*o[1]},0)),t=(s,a)=>{let o=!1;for(let l=0,c=s.length-1;l<s.length;c=l++){let h=s[l],d=s[c];h[1]>a[1]!=d[1]>a[1]&&a[0]<(d[0]-h[0])*(a[1]-h[1])/(d[1]-h[1])+h[0]&&(o=!o)}return o},n=i.map(_n).filter(s=>s.length>=4).map(s=>({r:s,area:e(s),depth:0})).sort((s,a)=>a.area-s.area),r=[];return n.forEach((s,a)=>{let o=n.slice(0,a).reverse().find(l=>t(l.r,s.r[0]));s.depth=o?o.depth+1:0,s.depth%2?(o.poly.push(s.r),s.poly=o.poly):(s.poly=[s.r],r.push(s.poly))}),r}function Cc(i,e){let t=[];for(let n=1;n<i.length;n++){let r=i[n-1],s=i[n],a=s[0]-r[0],o=s[1]-r[1],l=Math.hypot(a,o)||1,c=-o/l*e/2,h=a/l*e/2;t.push([[_n([[r[0]+c,r[1]+h],[s[0]+c,s[1]+h],[s[0]-c,s[1]-h],[r[0]-c,r[1]-h]])]])}return t.length?qr.union(...t):[]}function ri(i,e,t,n=[],r){if(!e||n.includes(e.id))return[];let s=p=>Me(i,e,p,t),a=s("width"),o=s("height"),l=r??s("trim"),c=[...n,e.id],h=p=>i.layers.find(m=>m.id===p),d=p=>{let m=h(p?.source||e.source);return m?ri(i,m,t,c,l):e.type==="text"?Hu(i,e,t,l):e.shape==="ellipse"?Tc(a,o):e.shape==="path"&&e.paths?.length?Gu(At(e,t).map(v=>sr(v,e.closed!==!1))):xa(a,o)},u;if(e.nodes?.length){let g=function(f){if(!f||m.has(f.id))return[];if(v.has(f.id))return v.get(f.id);m.add(f.id);let y=A=>g(p.map.get(f.inputs[A])),x=f.kind==="source"?d(f):f.kind==="rect"?xa(f.params.width||a,f.params.height||o):f.kind==="ellipse"?Tc(f.params.width||a,f.params.height||o):y("geo"),M=()=>{let A=p.map.get(f.inputs.amount);return A?Me(i,e,"node_"+A.rawId,t):jr(i,e,f,"amount",t,s("offset"))};if(f.kind==="repeat"){let A=x;x=[];for(let b=0;b<Math.min(64,Math.max(1,jr(i,e,f,"count",t,s("count"))));b++)x.push(...Xr(A,([S,E])=>[S+M()*b,E]))}if(f.kind==="transform"){let A=p.map.get(f.inputs.vec),b=A?jr(i,e,A,"x",t,0):M(),S=A?jr(i,e,A,"y",t,0):f.params.y||0;x=Xr(x,([E,_])=>[E+b,_+S])}if(["union","difference","intersection"].includes(f.kind)){let A=y("b");x.length&&A.length&&(x=qr[f.kind](x,A))}return m.delete(f.id),v.set(f.id,x),x},p=wc(e),m=new Set,v=new Map;u=g(p.map.get(p.root))}else if(e.type==="text")u=Hu(i,e,t,l);else if(e.source)u=d();else if(e.shape==="ellipse")u=Tc(a,o);else if(e.shape==="path"){let p=At(e,t).map(m=>sr(m,e.closed!==!1));u=p.length?e.closed===!1?p.flatMap(m=>Cc(m,Math.max(1,s("stroke")))):Gu(p):[]}else u=xa(a,o);for(let p of e.ops||[]){if(p.kind==="trim"&&(u=u.map(m=>m.map(v=>_n(cm(v,be(s("trim")/100)))))),p.kind==="repeat"){let m=u;u=[];for(let v=0;v<Math.min(75,Math.max(1,s("count")));v++)u.push(...Xr(m,([g,f])=>[g+v*s("offset"),f]))}if(["union","difference","intersection"].includes(p.kind)){let m=h(p.source);if(m){let v=Be(i,e,t).invert().multiply(Be(i,m,t)),g=Xr(ri(i,m,t,c),([f,y])=>{let x=new L(f,y,0).applyMatrix4(v);return[x.x,x.y]});u=qr[p.kind](u,g)}}}return u}function Rc(i){let e=[];for(let t of i){if(!t[0]||t[0].length<4)continue;let n=new Hi(t[0].map(r=>new le(...r)));n.holes=t.slice(1).filter(r=>r.length>=4).map(r=>new pn(r.map(s=>new le(...s)))),e.push(n)}return e}function _a(i,e,t){let n=g=>Me(i,e,g,t),r=ri(i,e,t),s=Rc(r);if(!s.length)return new Xe;let a=xn(i,e,t),o=e.type==="solid"&&a.extrude?Math.max(.02,a.depth):.08,l=e.type==="solid"?be(n("bevel"),0,Math.min(o*.45,12)):0,c=new gn(s,{depth:o,bevelEnabled:l>.01,bevelThickness:l,bevelSize:l,bevelSegments:3,steps:2,curveSegments:8}),h=[],d=(g,f=[])=>{if(!g||f.includes(g.id))return;d(i.layers.find(x=>x.id===g.source),[...f,g.id]);let y=g===e?a:xn(i,g,t);(y.field||y.bend||y.twist||g.pins?.length||g.fields?.length)&&h.push(va(i,g,t,y))};d(e);let u=h.length>0;u&&Vu(c,48);let p=i.layers.find(g=>g.id===e.source),m=Ec.get(e)||Ec.get(p);if(m?.some(g=>g.a<.999)){let g=c.attributes.position,f=[];for(let y=0;y<g.count;y++){let x=g.getX(y),M=g.getY(y),A=m.reduce((b,S)=>(x-S.x)**2+(M-S.y)**2<(x-b.x)**2+(M-b.y)**2?S:b);f.push(1,1,1,A.a)}c.setAttribute("color",new xe(f,4))}let v=c.attributes.position;if(u){let g=(y,x,M)=>h.reduce((A,b)=>b(...A),[y,x,M]),f=new Map;for(let y=0;y<v.count;y++){let x=v.getX(y),M=v.getY(y),A=v.getZ(y),b=x+","+M+","+A,S=f.get(b);S||(S=g(x,M,A),f.set(b,S)),v.setXYZ(y,...S)}c.computeVertexNormals()}return c.computeBoundingBox(),c}function Pc(i){let e=Math.sin(i*127.1+311.7)*43758.5453123;return e-Math.floor(e)}var ar=(i,e=.85,t=.32)=>new kr({color:i,metalness:e,roughness:t});function Ci(i,e,t,n=4,r=9){let s=i/2,a=e/2,o=Math.min(r,s/2,a/2),l=new Hi([[-s+o,-a],[s-o,-a],[s,-a+o],[s,a-o],[s-o,a],[-s+o,a],[-s,a-o],[-s,-a+o]].map(c=>new le(...c)));return new gn(l,{depth:t,bevelEnabled:n>0,bevelThickness:n,bevelSize:n,bevelSegments:2,steps:1})}function bt(i,e,t,n=0,r=0,s=0){let a=new it(e,t);return a.position.set(n,r,s),a.castShadow=a.receiveShadow=!0,i.add(a),a}function Mn(i,e,t,n,r,s=0,a=0,o=0){return bt(i,new Vi(e,t,n),r,s,a,o)}function ju(i,e,t,n,r,s,a,o=40){return bt(i,new Br(e,t,o),n,r,s,a)}function hm(i,e,t,n,r,s){let[a,o,l]=s;ju(i,r*1.08,r*1.45,a,e,t,n),ju(i,r*1.3,r*1.47,l,e,t,n+.1);let c=new tr(r,r,2,16);c.rotateX(Math.PI/2),bt(i,c,o,e,t,n+1);let h=new Dr(r*.5,6);h.rotateZ(.32),bt(i,h,a,e,t,n+2.05)}function Xu(i,e,t,n,r,s,a,o=!1){let l=document.createElement("canvas");l.width=512,l.height=96;let c=l.getContext("2d");c.fillStyle="#adb1ab",c.font="bold 50px Consolas, monospace",c.textBaseline="middle",c.textAlign="center",c.fillText(e,256,48);let h=new er(l),d=new fi({map:h,transparent:!0,depthWrite:!1,opacity:.72}),u=bt(i,new ii(s,a),d,t,n,r);u.castShadow=!1,o&&(u.rotation.x=Math.PI/2)}function Ma(i,e){let t=new di,n=e("width"),r=e("height"),s=e("depth"),a=i.fill,o=Lc(i),l=ar("#23272a",.8,.43),c=ar("#707578",.88,.26),h=ar("#686b69",.87,.33),d=ar("#14181a",.5,.6),u=ar("#b27440",.8,.38);if(i.primitive==="floor"){let v=bt(t,new ii(n,r),o);return v.castShadow=!1,t}if(i.primitive==="hammer"){bt(t,Ci(n,r,s,4,8),o),bt(t,Ci(n*.88,r*.88,10,3,4),c,0,0,-9),bt(t,Ci(n+2,r+2,5,1),l,0,0,s*.8),bt(t,Ci(n*.65,r*.65,260,4),l,0,0,s+1);for(let v=-2;v<=2;v++)Mn(t,7,1.5,17,u,v*20,-r/2-4,s*.49).rotation.y=-.45;return t}let p=s*.52;bt(t,Ci(n,r,s*.55,4.5,13),o),bt(t,Ci(n+8,r+8,8,2,15),c,0,0,-11),bt(t,Ci(n+1,r+1,13,2,11),l,0,0,-27),bt(t,Ci(n+25,r+25,14,4,18),o,0,0,-45);let m=ar("#854228",.78,.43);for(let v of[-1,1])Mn(t,n*.8,1.5,1.65,m,0,v*(r/2+1),-17.6);for(let v of[-1,1])for(let g of[-1,1])bt(t,Ci(54,48,13,2,6),l,v*(n*.5-22),g*(r*.5-18),-58),hm(t,v*(n*.5-17),g*(r*.5-17),s*.55+4.6,6.3,[d,c,h]);for(let v of[-1,1]){Mn(t,n*.64,.8,.25,l,0,v*(r/2-8),s*.55+4.65);for(let g=-17;g<=17;g++){let f=g%5===0?5.8:2.7;Mn(t,.55,f,.2,h,g*n*.021,v*(r/2-10-f/2),s*.55+4.75)}}for(let v of[-1,1]){Mn(t,1,r*.69,.25,l,v*(n/2-9),0,s*.55+4.75);for(let g of[-.28,.28])Mn(t,4,24,8,c,v*(n/2+4.4),g*r,-21)}for(let v of[-1,1])for(let g=0;g<7;g++)Mn(t,3,.8,6,u,v*(n/2-35)+g*1.6,-r/2-4.6,7).rotation.y=-.45;return Xu(t,"FT / 04",-n*.26,-r/2-4.8,9,44,8,!0),Xu(t,"F O U N D R Y",n*.19,-r/2-4.8,9,72,8,!0),t}function Lc(i){let e={heat:{value:0},base:{value:new we(i.fill)},floor:{value:i.primitive==="floor"?1:0},forge:{value:i.type==="solid"?1:0}},t=new kr({color:i.fill,metalness:i.props.metal,roughness:i.props.rough,side:Gi});return t.userData.u=e,t.onBeforeCompile=n=>{Object.assign(n.uniforms,e),n.vertexShader=`varying vec3 forgePos;varying vec3 forgeNorm;
`+n.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
forgePos=position;forgeNorm=normal;`),n.fragmentShader=`varying vec3 forgePos;varying vec3 forgeNorm;uniform float heat;uniform float floor;uniform float forge;float hashf(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float noiseF(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hashf(i),hashf(i+vec2(1,0)),u.x),mix(hashf(i+vec2(0,1)),hashf(i+1.),u.x),u.y);}
`.replaceAll("uniform float floor;","uniform float groundMode;")+n.fragmentShader,n.uniforms.groundMode=e.floor,n.fragmentShader=n.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
vec2 fp=forgePos.xy+.36*forgePos.z;
float n=noiseF(fp*.15)*.48+noiseF(fp*.8)*.34+noiseF(fp*2.2)*.18;
float sc=pow(noiseF(vec2(fp.x*.035,fp.y*2.+fp.x*.38)),8.);
diffuseColor.rgb*=.75+n*.42-sc*.42;
if(forge>.5){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.037,.009)*(.4+n),clamp(heat,0.,1.)*.8);}
if(groundMode>.5){vec2 gr=abs(fract(fp/85.+.5)-.5)/max(fwidth(fp/85.),vec2(.002));float line=1.-clamp(min(gr.x,gr.y),0.,1.);diffuseColor.rgb*=.94-line*.31;}`),n.fragmentShader=n.fragmentShader.replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
if(forge>.5){float edge=1.-abs(normalize(forgeNorm).z);float fire=max(0.,heat)*(.54+n*.73+.13*noiseF(fp*.039));float scaleOx=smoothstep(.26,.69,n);vec3 hot=mix(vec3(.82,.025,.0015),vec3(1.,.225,.011),clamp((fire-.69)*1.56+edge*.84,0.,1.));totalEmissiveRadiance+=hot*pow(fire,1.65)*(.83+scaleOx*.45+edge*1.45);}`)},t}function qu(i){let e=384,t=192,n=new Float32Array(e*t*4);for(let o=0;o<t;o++)for(let l=0;l<e;l++){let c=l/e,h=o/t,d=(g,f,y,x)=>Math.exp(-Math.pow(Math.abs((c-g)/y),6)-Math.pow(Math.abs((h-f)/x),6)),u=d(.21,.66,.083,.14)*3.8+d(.75,.79,.042,.2)*3.3,p=d(.48,.52,.13,.04)*2.4,m=d(.92,.65,.018,.21)*4,v=(o*e+l)*4;n[v]=.16+u*.81+p+m,n[v+1]=.18+u*.91+p*.51+m,n[v+2]=.2+u+p*.23+m,n[v+3]=1}let r=new Ks(n,e,t,It,Qt);r.mapping=Ar,r.needsUpdate=!0;let s=new $n(i),a=s.fromEquirectangular(r);return s.dispose(),r.dispose(),a.texture}var Xi=new Map,Ic=new Map;function Ku(){for(let i of Xi.values())i.g?.dispose();Xi.clear(),Ic.clear()}function um(i,e,t){let n=Ma(e,a=>Me(i,e,a,t)),r=[];n.updateMatrixWorld(),n.traverse(a=>{if(!a.geometry||a.material?.map)return;let o=a.geometry,l=o.attributes.position,c=o.index;for(let h=0;h<(c?.count||l.count);h++){let d=new L().fromBufferAttribute(l,c?c.getX(h):h).applyMatrix4(a.matrixWorld);r.push(d.x,d.y,d.z)}}),n.traverse(a=>{a.geometry?.dispose(),a.material?.map?.dispose(),a.material?.dispose()});let s=new Xe;return s.setAttribute("position",new xe(r,3)),s}function Uc(i,e,t){if(!e)return null;let n=e.field||e.pins?.length||["depth","bevel","trim","bend","twist","width","height","size"].some(d=>e.keys[d]||e.expr[d]);if(!n&&e.source){let d=i.layers.find(u=>u.id===e.source);n=d&&(Object.keys(d.keys).length||Object.keys(d.expr).length||d.field||d.pathKeys?.length)}let r=e.id+":"+(n?Math.floor(t*24):0);if(Xi.has(r))return Xi.get(r);let s=e.primitive?um(i,e,t):_a(i,e,Math.floor(t*24)/24),a=s.attributes.position;if(!a?.count)return null;let o=[],l=0,c=new Map;for(let d=0;d+2<a.count;d+=3){let u=new L().fromBufferAttribute(a,d),p=new L().fromBufferAttribute(a,d+1),m=new L().fromBufferAttribute(a,d+2),v=p.clone().sub(u).cross(m.clone().sub(u)),g=v.length()*.5;if(g<1e-5)continue;v.normalize();let f={a:u,b:p,d:m,n:v,area:g,index:o.length};{let y=Math.floor(Math.min(u.x,p.x,m.x)/32),x=Math.floor(Math.max(u.x,p.x,m.x)/32),M=Math.floor(Math.min(u.y,p.y,m.y)/32),A=Math.floor(Math.max(u.y,p.y,m.y)/32);for(let b=y;b<=x;b++)for(let S=M;S<=A;S++){let E=b+","+S;c.has(E)||c.set(E,[]),c.get(E).push(f)}}l+=g,f.cum=l,o.push(f)}s.dispose();let h={tris:o,sum:l,grid:c};return Xi.set(r,h),Xi.size>75&&Xi.delete(Xi.keys().next().value),h}function dm(i,e,t,n,r,s,a,o){let l=Uc(i,e,t);if(!l)return null;let c=n.clone().applyMatrix4(a),h=r.clone().applyMatrix4(o.clone().invert()),d=c.clone().sub(h),u=new Set,p=null,m=2;for(let v=Math.floor(Math.min(c.x,h.x)/32);v<=Math.floor(Math.max(c.x,h.x)/32);v++)for(let g=Math.floor(Math.min(c.y,h.y)/32);g<=Math.floor(Math.max(c.y,h.y)/32);g++)for(let f of l.grid.get(v+","+g)||[])u.add(f);for(let v of u){let{a:g,b:f,d:y,n:x}=v,M=x.dot(d);if(M>=-1e-6)continue;let A=x.dot(g.clone().sub(h))/M;if(A<-.025||A>1.001||A>=m)continue;let b=h.clone().addScaledVector(d,A),S=ui.getBarycoord(b,g,f,y,new L);if(!S||Math.min(S.x,S.y,S.z)<-1e-4)continue;m=A;let E=x.clone().applyMatrix3(new Le().getNormalMatrix(s)).normalize(),_=b.clone().applyMatrix4(s),T=b.clone().applyMatrix4(o);if(!e.primitive&&(e.field||Object.keys(e.keys).length)){let w=Uc(i,e,Math.max(0,t-ct)),C=w?.tris[v.index];C&&w.tris.length===l.tris.length&&(T=C.a.clone().multiplyScalar(S.x).addScaledVector(C.b,S.y).addScaledVector(C.d,S.z).applyMatrix4(o))}p={point:_.clone().addScaledVector(E,.25),normal:E,velocity:_.sub(T).divideScalar(ct)}}return p}function Yu(i,e){if(!i?.tris.length)return[new L,new L(0,0,1)];let t=e()*i.sum,n=0,r=i.tris.length-1;for(;n<r;){let l=n+r>>1;i.tris[l].cum<t?n=l+1:r=l}let s=i.tris[n],a=Math.sqrt(e()),o=e();return[s.a.clone().multiplyScalar(1-a).addScaledVector(s.b,a*(1-o)).addScaledVector(s.d,a*o),s.n.clone()]}function pm(i,e,t,n,r){if(!n.edges){let o=xn(i,e,t),l=va(i,e,t,o),c=e.type==="solid"?o.depth:0,h=e.shape==="path"&&e.closed===!1?At(e,t).map(u=>sr(u,!1)):ri(i,e,t).flatMap(u=>u),d=0;n.edges=[];for(let u of h)for(let p=1;p<u.length;p++){let m=new L(...l(u[p-1][0],u[p-1][1],c)),v=new L(...l(u[p][0],u[p][1],c));d+=m.distanceTo(v),n.edges.push({a:m,b:v,total:d})}n.edgeLength=d}let s=r()*n.edgeLength,a=n.edges.find(o=>o.total>=s);return a?a.a.clone().lerp(a.b,r()):new L}var ct=1/30;function Zu(i,e,t){let n=Math.floor(t/ct+1e-5),r=Math.max(.04,Me(i,e,"life",t)),s=Math.max(0,Math.floor((t-r*1.5-.12)/ct)),a=Ic.get(e.id);(!a||n<a.step||n-a.step>n-s+2)&&(a={step:s-1,items:[],old:new Map},Ic.set(e.id,a));let o=i.layers.find(c=>c.id===e.source),l=i.layers.find(c=>c.id===e.collider);for(let c=a.step+1;c<=n;c++){let h=c*ct,d=b=>Me(i,e,b,h),u=Math.max(0,d("rate")),p=d("seed"),m=Math.floor(u*ct)+(Pc(c*31+p)<u*ct%1?1:0),v=Be(i,e,h),g=o?v.clone().multiply(Be(i,o,h)):v,f=Math.max(0,h-ct),y=Be(i,e,f).multiply(o?Be(i,o,f):new fe),x=i.layers.filter(b=>b===l||(e.colliders||[]).includes(b.id)).map(b=>[b,Be(i,b,h)]).map(([b,S])=>[b,S,S.clone().invert(),Be(i,b,Math.max(0,h-ct))]);if(h>=e.start&&h<=e.end&&m){let b=o&&e.emitter!=="point"?Uc(i,o,h):null;for(let S=0;S<Math.min(180,m);S++){let E=c*101+S*767+p*103,_=()=>Pc(++E),[T,w]=Yu(b,_);if(b&&e.region){let j=d("emitX"),ee=d("emitY"),$=Math.max(2,d("emitRadius"));for(let W=0;W<9&&Math.hypot(T.x-j,T.y-ee)>$;W++)[T,w]=Yu(b,_)}e.emitter==="curve"&&b&&(T=pm(i,o,h,b,_));let C=T.clone().applyMatrix4(g).sub(T.clone().applyMatrix4(y)).divideScalar(ct);T.applyMatrix4(g),w.applyMatrix3(new Le().getNormalMatrix(g)).normalize();let I=_()*Math.PI*2,D=d("speed")*(.4+_()*1.05),z=new L(Math.cos(I)*D,Math.sin(I)*D,(.33+_()*1.05)*D).addScaledVector(w,D*.28).add(C);a.items.push({p:T,vel:z,age:0,life:d("life")*(.65+_()*.55),history:[T.clone()],size:d("particleSize")*(.55+_()*.8),heat:_(),hit:!1})}}let M=Sc(i,[e.field,...e.fields||[]],h),A=[];for(let b of a.items){if(b.age+=ct,b.age>b.life)continue;let S=b.p.clone(),E=M(b.p.x,b.p.y,b.p.z);b.vel.multiplyScalar(Math.exp(-d("drag")*ct)),b.vel.x+=(d("forceX")+E[0])*ct,b.vel.y+=(d("forceY")+E[1])*ct,b.vel.z+=(E[2]-d("gravity"))*ct,b.p.addScaledVector(b.vel,ct);for(let[_,T,w,C]of x){let I=dm(i,_,h,b.p,S,T,w,C);if(!I)continue;b.p.copy(I.point);let D=I.velocity,z=b.vel.clone().sub(D),j=z.dot(I.normal);j<0&&(z.addScaledVector(I.normal,-j).multiplyScalar(1-be(d("friction"))).addScaledVector(I.normal,-j*d("bounce")),b.vel.copy(z.add(D)),!b.hit&&e.secondary&&A.push({...b,p:b.p.clone(),vel:b.vel.clone().multiplyScalar(.63),age:0,life:.36,history:[b.p.clone()],hit:!0,size:b.size*.6}),b.hit=!0,e.hitLife&&(b.life=Math.min(b.life,b.age+.26)));break}b.history.push(b.p.clone()),b.history.length>Math.max(2,Math.ceil(d("trail")/ct)+1)&&b.history.shift()}a.items=a.items.filter(b=>b.age<b.life).concat(A),a.step=c}return a.items}function Ju(i,e,t){let n=[...Zu(i,e,t)];for(let x of e.emitters||[]){let M=x.id,A={...e,id:e.id+"-"+M,source:x.source,emitter:x.type,props:{...e.props,rate:e.props[M+"rate"]??e.props.rate,speed:e.props[M+"speed"]??e.props.speed,seed:e.props.seed+(x.seed||1)},keys:{...e.keys},expr:{...e.expr}};for(let b of["rate","speed"])A.keys[b]=e.keys[M+b],A.expr[b]=e.expr[M+b];n.push(...Zu(i,A,t))}let r=[],s=[],a=[],o=[],l=[],c=[],h=[],d=new we(Ut(i,e,"trailColor",t)),u=new we(Ut(i,e,"fill",t)),p=new we("#fff3c9"),m=new we(Ut(i,e,"hitColor",t));for(let x of n){let M=t-Math.floor(t/ct+1e-5)*ct,A=x.p.clone().addScaledVector(x.vel,M),b=(x.age+M)/x.life,S=new we().copy(x.hit?m:u).lerp(p,(1-b)*(.55+x.heat*.45)).multiplyScalar((1-b*b)*2.2);r.push(...A.toArray()),s.push(...S.toArray()),a.push(Math.max(.1,x.size*(1-b*.7)));let E=x.history.concat(A),_=Me(i,e,"trailWidth",t)*(1-b*.7);if(Me(i,e,"trail",t)>0)for(let T=1;T<E.length;T++){let w=E[T-1],C=E[T];if(!(w.distanceToSquared(C)<1e-5))for(let[I,D]of[[0,-1],[0,1],[1,-1],[1,-1],[0,1],[1,1]]){let z=(T-1+I)/(E.length-1);o.push(...(I?C:w).toArray()),l.push(...(I?w:C).toArray()),c.push((I?-1:1)*D*_*(.15+.85*z)),h.push(...S.clone().lerp(d,.24).multiplyScalar(z*.83).toArray())}}}let v=new di,g=new Xe;g.setAttribute("position",new xe(r,3)),g.setAttribute("color",new xe(s,3)),g.setAttribute("size",new xe(a,1));let f=new Mt({vertexColors:!0,transparent:!0,depthWrite:!1,blending:ac,uniforms:{px:{value:650}},vertexShader:"attribute float size; varying vec3 vCol;uniform float px;void main(){vCol=color;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(size*px/max(40.,-p.z)*2.,1.,18.);}",fragmentShader:"varying vec3 vCol;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;gl_FragColor=vec4(vCol,(1.-r*r));}"});v.add(new Js(g,f));let y=new Xe;return y.setAttribute("position",new xe(o,3)),y.setAttribute("color",new xe(h,3)),y.setAttribute("other",new xe(l,3)),y.setAttribute("thickness",new xe(c,1)),v.add(new it(y,new Mt({vertexColors:!0,transparent:!0,depthWrite:!1,side:Gi,blending:ac,vertexShader:"attribute vec3 other;attribute float thickness;varying vec3 c;void main(){vec4 p=modelViewMatrix*vec4(position,1.),q=modelViewMatrix*vec4(other,1.);vec2 d=q.xy-p.xy;vec2 side=vec2(-d.y,d.x)/max(length(d),.0001);p.xy+=side*thickness*.5;c=color;gl_Position=projectionMatrix*p;}",fragmentShader:"varying vec3 c;void main(){gl_FragColor=vec4(c,1.);}"}))),v}var fm="varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}",mm=`varying vec2 uv0;uniform sampler2D a;uniform sampler2D b;uniform sampler2D dm;uniform vec2 px;uniform vec2 dir;uniform int mode;uniform int blend;uniform float amt;uniform vec3 hsb;uniform vec3 bg;uniform vec4 lens;uniform float opacity;
vec3 tone(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec4 blur9(sampler2D s,vec2 uv,vec2 delta){vec4 sum=texture2D(s,uv)*.227027;sum+=(texture2D(s,uv+delta*1.384615)+texture2D(s,uv-delta*1.384615))*.316216;sum+=(texture2D(s,uv+delta*3.230769)+texture2D(s,uv-delta*3.230769))*.07027;return sum;}
void main(){vec2 uv=uv0;vec4 A=texture2D(a,uv),B=texture2D(b,uv);vec4 res=A;
if(mode==0){vec3 col=A.rgb/max(A.a,.00001);if(lens.w>0.){float d=texture2D(dm,uv).x;float depth=lens.x*lens.y/(lens.y-d*(lens.y-lens.x));float r=clamp(abs(depth-lens.z)/max(depth,1.)*lens.w,0.,7.);vec4 disc=A*2.;for(int j=0;j<12;j++){float n=float(j)+.5;vec2 p=vec2(cos(n*2.39996),sin(n*2.39996))*sqrt(n/12.);disc+=texture2D(a,uv+p*r*px);}col=disc.rgb/max(disc.a,.00001);}float vg=1.-.19*pow(length((uv-.5)*1.3),1.7);col=tone(col*vg*1.06);col=mix(12.92*col,1.055*pow(col,vec3(1./2.4))-.055,step(.0031308,col));res=vec4(col*A.a,A.a);}
if(mode==1){float aa=A.a,ba=B.a*opacity;vec3 x=A.rgb/max(aa,.0001),y=B.rgb/max(B.a,.0001);vec3 z=y;if(blend==1)z=x+y;if(blend==2)z=x+y-x*y;if(blend==3)z=x*y;if(blend==4)z=mix(2.*x*y,1.-2.*(1.-x)*(1.-y),step(.5,x));res=vec4((1.-ba)*A.rgb+(1.-aa)*y*ba+aa*ba*z,aa+ba-aa*ba);}
if(mode==2)res=blur9(a,uv,dir*px);
if(mode==3){float factor=clamp(B.a*amt,0.,1.);res=vec4(A.rgb+B.rgb*amt,clamp(A.a+factor*(1.-A.a),0.,1.));}
if(mode==4){float k=texture2D(b,uv+vec2(-5.,8.)*px).a*.7;res=vec4(A.rgb,A.a+(1.-A.a)*k);}
if(mode==5){float an=hsb.x;vec3 k=vec3(.57735);vec3 rgb=A.rgb*cos(an)+cross(k,A.rgb)*sin(an)+k*dot(k,A.rgb)*(1.-cos(an));res=vec4(mix(vec3(dot(rgb,vec3(.2126,.7152,.0722))),rgb,hsb.y)*hsb.z,A.a);}
if(mode==6){float k=blend>=2?dot(B.rgb,vec3(.2126,.7152,.0722)):B.a;if(blend==1||blend==3)k=1.-k;res=A*k;}
if(mode==9)res=mix(A,B,texture2D(dm,uv).a*opacity);if(mode==7)res=mix(A,B,amt);if(mode==8)res=vec4(bg*amt,amt);
gl_FragColor=res;}`;function ba(i){i?.traverse(e=>{e.geometry?.dispose(),e.shadow?.dispose?.();for(let t of Array.isArray(e.material)?e.material:[e.material])t&&!t.userData.shared&&(t.map?.isCanvasTexture&&t.map.dispose(),t.dispose())})}var gm=i=>["normal","add","screen","multiply","overlay"].indexOf(i),Sa=class{constructor(e){this.canvas=e,this.r=new Zs({canvas:e,antialias:!0,alpha:!0,premultipliedAlpha:!0,preserveDrawingBuffer:!0,powerPreference:"high-performance"}),this.r.shadowMap.enabled=!0,this.r.shadowMap.type=sc,this.r.setClearColor(0,0),this.env=qu(this.r),this.engines=new Map,this.targets=[],this.tmp=0,this.postScene=new Ir,this.postCam=new dn,this.shader=new Mt({vertexShader:fm,fragmentShader:mm,depthTest:!1,depthWrite:!1,uniforms:Object.fromEntries(["a","b","dm","px","dir","mode","blend","amt","hsb","bg","lens","opacity"].map(t=>[t,{value:null}]))}),this.postScene.add(new it(new ii(2,2),this.shader)),this.zoom=1,this.res=1,this.current=null}invalidate(){for(let e of this.engines.values())for(let t of e.objects.values())ba(t);this.engines.clear(),Ku()}size(e,t){if(e=Math.max(2,Math.round(e)),t=Math.max(2,Math.round(t)),!(this.w===e&&this.h===t)){this.w=e,this.h=t,this.r.setSize(e,t,!1);for(let n of this.targets)n.dispose();this.targets=[]}}target(e=!1){let t=this.tmp++,n=this.targets[t];return(!n||!!n.depthTexture!==e)&&(n?.dispose(),n=new ti(this.w,this.h,{type:vn,minFilter:Lt,magFilter:Lt,depthBuffer:e,samples:e?Math.min(this.r.capabilities.maxSamples,4):0}),e&&(n.depthTexture=new Qn(this.w,this.h,wi)),this.targets[t]=n),n}post(e,t,n,r={},s){let a=s===null?null:s||this.target(),o=this.shader.uniforms,l={a:t?.texture||t||null,b:n?.texture||n||null,dm:null,mode:e,blend:0,amt:1,opacity:1,px:new le(1/this.w,1/this.h),dir:new le,hsb:new L(0,1,1),bg:new L,lens:new He};for(let[c,h]of Object.entries({...l,...r}))o[c].value=h;return this.r.setRenderTarget(a),this.r.render(this.postScene,this.postCam),a}engine(e){if(this.engines.has(e.id))return this.engines.get(e.id);let t=new Ir;t.environment=this.env,t.environmentIntensity=.92;let n=new aa(15789802,3422273,1.2);n.layers.enableAll(),t.add(n);let r={scene:t,objects:new Map,camera:null};return this.engines.set(e.id,r),r}camera(e,t){let n=ga(e,t),r;if(n){let s=c=>Me(e,n,c,t);r=new yt(be(s("fov"),5,130),e.w/e.h,2,15e3),r.up.set(0,0,1),r.position.setFromMatrixPosition(Be(e,n,t));let a=e.layers.find(c=>c.id===n.parent),o=a?Be(e,a,t):new fe;n.basis&&o.multiply(new fe().fromArray(n.basis)),r.up.transformDirection(o),r.lookAt(new L(s("targetX"),s("targetY"),s("targetZ")).applyMatrix4(o));let l=Math.PI/180;r.rotateX(s("rx")*l),r.rotateY(s("ry")*l),r.rotateZ(s("rz")*l),r.userData.lens=new He(r.near,r.far,s("focus"),s("aperture")*16)}else r=new Jn(-e.w/2,e.w/2,e.h/2,-e.h/2,.1,2e4),r.position.z=6e3,r.userData.lens=new He;return r.updateMatrixWorld(),r}update(e,t,n,r,s){let a=r.objects.get(t.id),o=c=>Me(e,t,c,n),l=a;if(t.type==="particles"){a&&(r.scene.remove(a),ba(a)),l=Ju(e,t,n);for(let c of l.children)c.material.uniforms?.px&&(c.material.uniforms.px.value=this.h*1.6)}else if(t.type==="light")l||(l=t.lightType==="point"?new la:new ca,l.castShadow=!t.noShadow,l.shadow.mapSize.set(1024,1024),l.shadow.bias=-3e-4,l.shadow.normalBias=.65,l.shadow.camera.near=4,l.shadow.camera.far=3500,l.isPointLight||Object.assign(l.shadow.camera,{left:-350,right:350,top:350,bottom:-350}),l.shadow.camera.updateProjectionMatrix()),l.color.set(Ut(e,t,"fill",n)),l.intensity=o("power")*(l.isPointLight?65e3:1);else if(t.type==="comp"){let c=this.project.comps.find(u=>u.id===t.ref);if(!c||s.includes(c.id))return;let h=t.remapping?o("remap"):n-t.start,d=this.paint(c,be(h,0,c.duration),[...s,c.id]);l||(l=new it(new ii(c.w,c.h),new fi({transparent:!0,side:Gi}))),l.userData.compTarget=d,l.material.map=d.texture,l.material.opacity=be(o("opacity")/100),l.material.depthWrite=!1,l.material.onBeforeCompile=u=>{u.fragmentShader=u.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
diffuseColor.rgb/=max(.00001,texture2D(map,vMapUv).a);`)},l.material.needsUpdate=!0}else if(["text","shape","solid"].includes(t.type)){let c=t.primitive?[o("width"),o("height"),o("depth")].join():t.field||t.pins?.length||Object.keys(t.keys).some(d=>!["x","y","z","rx","ry","rz","sx","sy","sz","heat","metal","rough","opacity"].includes(d))||Object.keys(t.expr).some(d=>!["x","y","z","rz","heat","opacity"].includes(d))||this.hasDependencyAnimation(e,t)?n:0;if(!l||l.userData.key!==c){if(t.primitive)l&&(r.scene.remove(l),ba(l)),l=Ma(t,o);else{let d=_a(e,t,n);l?(l.geometry.dispose(),l.geometry=d):l=new it(d,t.type==="solid"||t.threeD?Lc(t):new fi({color:t.fill,side:Gi}));for(let u of l.children.slice())l.remove(u),ba(u);if(o("stroke")>0&&t.closed!==!1){let u=ri(e,t,n).flatMap(m=>m.flatMap(v=>Cc(v,o("stroke")))),p=new it(new zr(Rc(u)),new fi({color:Ut(e,t,"strokeColor",n),side:Gi}));p.position.z=(t.type==="solid"?o("depth")+o("bevel"):.1)+.1,l.add(p)}}l.userData.key=c}let h=xn(e,t,n);l.traverse(d=>{if(!d.material)return;let u=d.material;u.userData.u&&(u.userData.u.heat.value=o("heat"),u.color.set(h.color),u.roughness=be(o("rough"),.035,1),u.metalness=be(o("metal"))),u.isMeshBasicMaterial&&!u.map&&d===l&&u.color.set(t.closed===!1?Ut(e,t,"strokeColor",n):h.color);let p=be(o("opacity")/100),m=!!d.geometry?.attributes.color;(u.userData.u||u.isMeshBasicMaterial)&&u.vertexColors!==m&&(u.vertexColors=m,u.needsUpdate=!0),u.map||(u.transparent=p<.999||m,u.opacity=p,u.depthWrite=p>=.99&&!m),d.castShadow=t.cast,d.receiveShadow=t.receive})}else return;if((l!==a||!l.parent)&&r.scene.add(l),r.objects.set(t.id,l),l.userData.layer=t.id,l.userData.pickParent=t.pickParent,l.visible=!0,t.type!=="particles"){if(l.matrixAutoUpdate=!1,l.matrix.copy(Be(e,t,n)),t.screenSpace&&t.type==="comp"){let c=r.camera,h=c.isPerspectiveCamera?c.position.length():6e3,d=c.isPerspectiveCamera?2*h*Math.tan(c.fov*Math.PI/360)/e.h:1,u=c.matrixWorld.clone().multiply(new fe().makeTranslation(0,0,-h)).multiply(new fe().makeScale(d,d,d));l.matrix.premultiply(u)}l.matrixWorldNeedsUpdate=!0}return l}hasDependencyAnimation(e,t,n=[]){return n.includes(t.id)?!1:[t.source,...t.ops.map(s=>s.source),...t.nodes.map(s=>s.source),...t.fields||[]].filter(Boolean).some(s=>{let a=e.layers.find(o=>o.id===s);return a&&(Object.keys(a.keys).length||Object.keys(a.expr).length||a.pathKeys?.length||this.hasDependencyAnimation(e,a,[...n,t.id]))})}blur(e,t){let n=this.post(2,e,null,{dir:new le(t,0)});return this.post(2,n,null,{dir:new le(0,t)})}effects(e,t,n,r){let s=a=>Me(e,t,a,n);for(let a of t.fx)a==="blur"&&(r=this.blur(r,s("blur")*.45)),a==="glow"&&(r=this.post(3,r,this.blur(r,4+s("glow")*.15),{amt:s("glow")*.025})),a==="shadow"&&(r=this.post(4,r,this.blur(r,s("shadow")*.45))),a==="hsl"&&(r=this.post(5,r,null,{hsb:new L(s("hue")*Math.PI/180,s("saturation")/100,s("brightness")/100)}));return r}mask(e,t,n,r,s){let a=Be(e,t,n);for(let o of t.masks){let l=this.maskCanvas||(this.maskCanvas=document.createElement("canvas"));l.width=this.w,l.height=this.h;let c=l.getContext("2d"),h=Me(e,t,o.id+"x",n),d=Me(e,t,o.id+"y",n),u=Me(e,t,o.id+"w",n)||160,p=Me(e,t,o.id+"h",n)||120,m=o.type==="path"?sr(At({paths:[o.points],pathKeys:o.pathKeys},n)[0]||[],!0):o.type==="ellipse"?Array.from({length:60},(g,f)=>[u/2*Math.cos(f*Math.PI/30),p/2*Math.sin(f*Math.PI/30)]):[[-u/2,-p/2],[u/2,-p/2],[u/2,p/2],[-u/2,p/2]];c.fillStyle="white",c.filter="blur("+Math.max(0,Me(e,t,o.id+"f",n))*this.h/e.h+"px)",c.beginPath(),m.forEach(([g,f],y)=>{let x=new L(g+h,f+d,0).applyMatrix4(a).project(r);c[y?"lineTo":"moveTo"]((x.x+1)*this.w/2,(1-x.y)*this.h/2)}),c.closePath(),c.fill();let v=new er(l);s=this.post(6,s,v,{blend:o.invert?1:0}),v.dispose()}return s}flatten(e,t){let n=e.layers.filter(s=>s.type==="comp"&&s.collapse&&s.visible&&!s.remapping&&!s.start&&s.end>=t&&!s.fx.length&&!s.masks.length&&!s.matte&&s.blend==="normal"&&Me(e,s,"opacity",t)===100&&Be(e,s,t).equals(new fe)&&e.layers.filter(a=>a.ref===s.ref).length===1);if(!n.length)return e;let r=e.layers.slice();for(let s of n){let a=this.project.comps.find(h=>h.id===s.ref);if(!a||a.w!==e.w||a.h!==e.h)continue;let o=a.layers.filter(h=>!h.helper),l=new Set(o.map(h=>h.id));if(r.some(h=>l.has(h.id)&&!h.proxy))continue;r=r.filter(h=>!l.has(h.id));let c=r.indexOf(s);r.splice(c,1,...o.map(h=>({...h,pickParent:s.id})));for(let h of a.layers.filter(d=>d.helper))r.some(d=>d.id===h.id)||r.push({...h,visible:!1})}return{...e,layers:r}}paint(e,t,n=[e.id],r=null){e=this.flatten(e,t);let s=this.engine(e),a=this.camera(e,t);s.camera=a,s.scene.background=null;let o=e.layers.filter(g=>g.visible&&t>=g.start&&t<g.end+1e-6);for(let g of s.objects.values())g.visible=!1;let l=r!==null?a.matrixWorld.clone().multiply(this.camera(e,r).matrixWorldInverse):null;for(let g of o){let f=this.update(e,g,r!==null&&!g.motion?r:t,s,n);l&&f&&!g.motion&&!f.isLight&&(f.matrixAutoUpdate=!1,g.type==="particles"&&f.matrix.identity(),f.matrix.premultiply(l),f.matrixWorldNeedsUpdate=!0)}let c=g=>{for(let[y,x]of g.entries())s.objects.get(x.id)?.traverse(A=>{A.renderOrder=y});for(let[y,x]of s.objects)x.isLight||(x.visible=g.some(M=>M.id===y));let f=this.target(!0);return this.r.setRenderTarget(f),this.r.setClearColor(0,0),this.r.clear(),this.r.render(s.scene,a),f},h=o.filter(g=>["text","shape","solid","particles","comp","adjust"].includes(g.type)),d=new we(e.bg),u=this.post(8,null,null,{bg:new L(d.r,d.g,d.b),amt:e.transparent?0:1}),p=[],m=null,v=()=>{if(!p.length)return;let g=c(p);m=g.depthTexture,u=this.post(1,u,g),p=[]};for(let g of h.slice().reverse()){if(g.type==="adjust"){v();let b=this.effects(e,g,t,u);if(g.masks.length){let S=this.mask(e,g,t,a,this.post(8,null,null,{bg:new L(1,1,1),amt:1}));u=this.post(9,u,b,{dm:S.texture,opacity:Me(e,g,"opacity",t)/100})}else u=this.post(7,u,b,{amt:Me(e,g,"opacity",t)/100});continue}if(!(["text","shape"].includes(g.type)&&!g.threeD)&&!g.screenSpace&&!g.masks.length&&!g.fx.length&&!g.matte&&g.blend==="normal"){p.push(g);continue}v();let y=s.objects.get(g.id),x=g.screenSpace&&this.project.comps.find(b=>b.id===g.ref),A=x&&x.w===e.w&&x.h===e.h&&Be(e,g,t).equals(new fe)&&Me(e,g,"opacity",t)===100?y.userData.compTarget:c([g]);if(A=this.mask(e,g,t,a,A),g.matte){let b=e.layers.find(S=>S.id===g.matte);b&&(this.update(e,b,t,s,n),A=this.post(6,A,c([b]),{blend:["alpha","invAlpha","luma","invLuma"].indexOf(g.matteMode)}))}A=this.effects(e,g,t,A),u=this.post(1,u,A,{blend:gm(g.blend)})}v();for(let[g,f]of s.objects)f.visible=o.some(y=>y.id===g);return u.userData={depth:m,lens:a.userData.lens},u}draw(e,t,n){this.project=e,this.tmp=0;let r=this.paint(t,n),s=r.userData.lens,a=r.userData.depth;if(t.motion&&t.layers.some(o=>o.motion)){for(let o=0;o<5;o++){let l=be(n+(t.phase/360+t.shutter/360*o/4)/t.fps,0,t.duration),c=this.paint(t,l,[t.id],n);r=o===0?c:this.post(7,r,c,{amt:1/(o+1)})}this.engine(t).camera=this.camera(t,n)}this.post(0,r,null,{dm:a,lens:s},null),this.current={p:e,c:t,t:n}}projectPoint(e,t,n,r=[0,0,0]){let s=this.engine(e).camera||this.camera(e,n),a=new L(...r);return t&&a.applyMatrix4(Be(e,t,n)),a.project(s),[(a.x+1)/2,(1-a.y)/2,a.z]}screenLocal(e,t,n,r,s,a=0){let o=this.engine(e).camera||this.camera(e,n),l=new Hr;l.setFromCamera(new le(r*2-1,1-s*2),o);let c=t?Be(e,t,n):new fe,h=c.clone().invert(),d=l.ray.clone().applyMatrix4(h),u=(a-d.origin.z)/d.direction.z;return d.at(u,new L).toArray()}pick(e,t,n,r){let s=this.engine(e),a=new Hr;a.setFromCamera(new le(n*2-1,1-r*2),s.camera);let o=[...s.objects.values()].filter(l=>l.visible&&!l.isLight&&e.layers.some(c=>c.id===(l.userData.pickParent||l.userData.layer)&&!c.locked&&c.type!=="particles"));for(let l of a.intersectObjects(o,!0)){let c=l.object;for(;c&&!c.userData.layer;)c=c.parent;if(c){let h=c.userData.pickParent||c.userData.layer,d=e.layers.find(m=>m.id===h);if(!d||Me(e,d,"opacity",t)<.1||l.object.material?.opacity<.001)continue;let u=l.point.clone().applyMatrix4(Be(e,d,t).invert()),p=!0;for(let m of d.masks){let v=u.x-Me(e,d,m.id+"x",t),g=u.y-Me(e,d,m.id+"y",t),f=Me(e,d,m.id+"w",t)||160,y=Me(e,d,m.id+"h",t)||120,x=m.type==="ellipse"?(v/(f/2))**2+(g/(y/2))**2<=1:Math.abs(v)<=f/2&&Math.abs(g)<=y/2;if(m.type==="path"){x=!1;let M=At({paths:[m.points],pathKeys:m.pathKeys},t)[0];for(let A=0,b=M.length-1;A<M.length;b=A++){let S=M[A],E=M[b];S[1]>g!=E[1]>g&&v<(E[0]-S[0])*(g-S[1])/(E[1]-S[1])+S[0]&&(x=!x)}}x===!!m.invert&&(p=!1)}if(p)return h}}return null}};var $u=[0,23,48,77,119,153,176,197,217,246,281,307,314,322,342,374,407,451,510,570,650,730,805,855,890],wa=[28,135,330,530,930,1600,3200,6100,10400,18600],Qu=[17.9725,15.0617,16.7292,11.564,8.9872,5.5673,4.1924,3.5252,2.1994],ed=[[0,0,0,0,0,0,0,0,0],[2e-4,8e-4,3e-4,.0016,.0014,.0014,.0014,9e-4,1e-4],[.0042,.0175,.0155,0,.012,.0127,.0131,0,.0018],[.0018,.0146,.0132,.0279,.043,.0418,.0307,0,.0059],[.0021,.0203,.0235,.0321,.0255,.0338,.0288,.0135,.0039],[.0102,.0293,.065,.1233,0,.0873,.016,.0258,0],[.0155,.0289,.0552,.2033,0,.0922,.0362,.0224,.0038],[.034,.0524,.1036,.0547,.1134,.0581,.052,.0195,.0104],[.0693,0,.1227,.0494,.0516,.0552,.0415,.0226,.0045],[0,.2287,0,.1151,0,.0551,.031,.0208,0],[.1055,.2935,0,.1167,0,.0439,.0423,.0209,0],[.1391,.2558,0,0,.0692,.0695,.0563,.0387,0],[.1365,.3514,0,0,.0329,.0876,.0769,.0479,.007],[.116,.1691,.0331,.0429,0,.2416,.1183,.1657,.0416],[.1102,.1266,.0662,.0831,0,.1907,.124,.1566,.0209],[.1287,.1561,0,.0868,0,.1692,.1168,.0721,.0436],[.1132,.0994,.0815,.0429,.0529,.0556,.175,0,.0245],[.1371,.0474,.0471,.0576,.0312,0,0,.0475,0],[.0567,.0601,.0362,.0177,.0299,0,.0469,.012,.0082],[.0273,.0372,.0236,0,.008,0,0,.0206,0],[.0043,.0253,.0075,.0091,0,.0063,.0077,.0087,0],[.0022,.0161,0,.0021,.0028,.0012,.0028,.0037,0],[.0026,.0023,9e-4,8e-4,0,.005,0,0,3e-4],[5e-4,0,0,1e-4,0,0,0,0,0],[0,0,0,0,0,0,0,0,0]],td=[313,322,337,360,390,430,485,555,635,730,825,890],id=[322,337,374,455,595,740],nd=[[[1184,1189,1184,1175,1178,1181],[0,.0779,.0744,.0494,.014,.0256,.0531,.02,.0104,.0034,.0012,0]],[[1436,1447,1447,1450,1468,1444],[0,.0599,.106,.1192,.0877,.0589,.0387,.0147,.0014,3e-4,1e-4,0]],[[2068,2121,2083,2098,2071,2074],[0,.2023,.1341,.0851,.108,.0673,.0642,.0194,9e-4,.001,1e-4,0]],[[2285,2320,2338,2344,2341,2364],[0,.0196,.036,0,.0257,.0381,.0794,.0355,.0033,2e-4,0,0]],[[2654,2637,2646,2613,2607,2613],[0,.0536,.086,.0759,.0637,.0482,.0399,.0288,.0076,.0016,.0041,0]],[[3211,3146,3170,3144,3108,3193],[0,.0072,.0765,.04,.081,.0241,.0165,.0199,.0075,0,1e-4,0]],[[3375,3363,3275,3322,3325,3287],[0,.0635,.0401,.0215,.0107,.0336,.0376,.0115,.0072,.0018,1e-4,0]],[[4465,4512,4544,4538,4535,4535],[0,.1002,.1233,.1047,.2517,.1872,.0739,.0487,.0106,.0018,5e-4,0]],[[6674,6375,6463,6524,6562,6562],[0,.054,.042,.0255,.0344,.0428,.0251,.0125,.0031,.0013,2e-4,0]]];var Dc=.317,cr=48e3,lr=Math.PI*2;function or(i,e){let t=0;return n=>{for(;t+1<i.length&&n>=i[t+1];)t++;if(n<=i[0]||t===i.length-1)return e[t];let r=(n-i[t])/(i[t+1]-i[t]);return e[t]+r*(e[t+1]-e[t])}}function vm(i){return()=>(i^=i<<13,i^=i>>>17,i^=i<<5,((i>>>0)/2147483648-1)*Math.sqrt(3))}function Ta(i,e){let t=lr*i/cr,n=Math.cos(t),r=Math.sin(t)/Math.sqrt(2),s=1+r,a=(e?1+n:1-n)/(2*s),o=(e?-2:2)*a,l=-2*n/s,c=(1-r)/s,h=0,d=0;return u=>{let p=a*u+h;return h=o*u-l*p+d,d=a*u-c*p,p}}function rd(i,e,t){let n=vm(t),r=Ta(i,!0),s=Ta(i,!0),a=Ta(e,!1),o=Ta(e,!1);return()=>o(a(s(r(n()))))}function sd(i){return Math.abs(i)<.65?i:Math.sign(i)*(.65+.33*Math.tanh((Math.abs(i)-.65)/.33))}var Ea;function ym(){if(Ea)return Ea;let i=Math.round(.8892*cr),e=new Float32Array(i),t=new Float32Array(i),n=or([0,180,220,270,320,380,500,700,890],[.022,.025,.12,.23,.305,.46,.55,.49,.45]),r=or([0,185,245,310,370,500,890],[0,0,.097,.018,-.012,.02,0]),s=wa.slice(0,-1).map((c,h)=>({mid:rd(c,wa[h+1],80575167+h*37541),side:rd(c,wa[h+1],109764549+h*86297),level:or($u,ed.map(d=>d[h])),gain:Qu[h]})),a=nd.map(([c,h],d)=>({pitch:or(id,c),gain:or(td,h),phase:d*.381966%1*lr,side:d%2?-1:1})),o=or([0,210,242,280,315,360,450,520,610,720,890],[290,290,190,255,211,170,230,301,271,205,190]),l=0;for(let c=0;c<i;c++){let h=c/cr,d=h*1e3,u=n(d),p=r(d),m=0,v=0;l+=lr*o(d)/cr,s.forEach((y,x)=>{let M=y.level(d);x===1&&(m+=Math.sin(l)*M*.77,M*=.84),m+=y.mid()*M*y.gain,v+=y.side()*M*y.gain});for(let y of a){y.phase+=lr*y.pitch(d)/cr;let x=y.gain(d);m+=x*Math.sin(y.phase),v+=y.side*x*Math.cos(y.phase)}let g=h-Dc;if(g>=0&&g<.014){let y=(1-Math.exp(-g/18e-5))*Math.exp(-g/.0032);m+=y*(.22*Math.sin(lr*4470*g)+.13*Math.sin(lr*6520*g))}let f=1/Math.sqrt(1+u*u);e[c]=Math.round(sd((m+u*v)*f*(1-p))*32767)/32768,t[c]=Math.round(sd((m-u*v)*f*(1+p))*32767)/32768}return Ea=[e,t],Ea}function ad(i){let e=ym(),t=i.createBuffer(2,e[0].length,cr);return e.forEach((n,r)=>t.copyToChannel(n,r)),t}var Aa=class{constructor(){this.active=[],this.muted=!1,this.until=0}async start(e){this.ctx||(this.ctx=new AudioContext),await this.ctx.resume(),this.ironBuffer||(this.ironBuffer=ad(this.ctx)),this.seek(e)}seek(e){this.stop(),this.until=e-1e-4,this.justSought=!0}stop(){for(let e of this.active)try{e.stop()}catch{}this.active=[]}tone(e,t,n,r,s,a){if(!(s>0))return;let o=this.ctx,l=o.createOscillator(),c=o.createGain();l.type=r,l.frequency.setValueAtTime(Math.max(20,n),e),a&&l.frequency.exponentialRampToValueAtTime(Math.max(20,a),e+t),c.gain.setValueAtTime(1e-4,e),c.gain.exponentialRampToValueAtTime(Math.max(11e-5,s),e+.012),c.gain.exponentialRampToValueAtTime(1e-4,e+t),l.connect(c).connect(o.destination),l.start(e),l.stop(e+t+.02),this.active.push(l),l.onended=()=>{l.disconnect(),c.disconnect(),this.active=this.active.filter(h=>h!==l)}}ironHit(e,t,n,r){if(t<=0)return;let s=this.ctx.createBufferSource(),a=this.ctx.createGain();s.buffer=this.ironBuffer,a.gain.value=t,s.connect(a).connect(this.ctx.destination),this.active.push(s),s.onended=()=>{s.disconnect(),a.disconnect(),this.active=this.active.filter(o=>o!==s)},s.start(e,n,r)}tick(e,t){if(!this.ctx||this.muted)return;(t<this.until-.23||t>this.until+.4)&&this.seek(t);let n=t+.11;for(let r of e.layers.filter(s=>s.visible&&s.type==="audio")){let s=h=>Me(e,r,h,t),a=Math.max(.09,s("beat")),o=be(s("volume")),l=s("pitch"),c=(h,d,u,p,m,v)=>{h>=r.start&&h<r.end&&h>=this.until&&h<n&&this.tone(this.ctx.currentTime+Math.max(0,h-t),d,u,p,m*o,v)};for(let h=Math.floor(this.until/a);h<=Math.ceil(n/a);h++){if(h<0)continue;let d=h*a,u=[0,7,3,10,0,5,3,7],p=l*2**(u[h%8]/12);c(d,.46,p,r.tone==="saw"?"sawtooth":"sine",.37),h%2===0&&c(d+.024,.35,p*4,"triangle",.07)}for(let h of r.events||[]){if(r.tone==="forge"){if(h>=r.start&&h<r.end){let d=h-Dc,u=Math.max(r.start,d),p=Math.min(r.end,d+this.ironBuffer.duration);if((u>=this.until||this.justSought&&t<p)&&u<n&&t<p){let v=Math.max(t,u);this.ironHit(this.ctx.currentTime+v-t,be(Me(e,r,"volume",h))*1.55,v-d,p-v)}}continue}for(let[d,u,p]of[[1,.38,.7],[2.38,.23,.21],[4.15,.18,.15],[7.7,.1,.12]])c(h,u,210*d,"sine",p,125*d);c(h,.22,95,"triangle",.7,29)}}this.justSought=!1,this.until=n}};var xm={folder:"M2 6h7l2 2h11v12H2z",library:"M3 4h5v16H3z M11 4v16 M15 6l4-1 3 14-4 1z",plus:"M12 4v16 M4 12h16",minus:"M4 12h16",more:"M4 12h1 M11.5 12h1 M19 12h1",chevronR:"m9 5 7 7-7 7",down:"m5 9 7 7 7-7",monitor:"M2 4h20v13H2z M9 21h6 M12 17v4",expand:"M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6",grid:"M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18",guides:"M3 8V3h5 M16 3h5v5 M21 16v5h-5 M8 21H3v-5 M9 12h6 M12 9v6",pointer:"m5 3 14 10-7 1-3 7z",move:"M12 2v20 M2 12h20 m-13-7 3-3 3 3 m4 4 3 3-3 3 m-10 4 3 3 3-3 M5 9l-3 3 3 3",rotate:"M4 11a8 8 0 1 1 2 7 M3 5v7h7",scale:"M3 12V3h9 M3 3l8 8 M10 14v7h11V10h-7",anchor:"M12 3v18 M3 12h18 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",pen:"m3 21 3-11 11-7 4 4-7 11z M3 21l8-8 M11 11h2v2h-2z",pin:"m7 3 11 5-3 2-2 6-3-1-4 6 2-8-3-1 4-5z",keyboard:"M2 5h20v14H2z M5 9h1 m3 0h1 m3 0h1 m3 0h1 M6 14h2 m2 0h7",camera:"M2 6h13v12H2z m13 4 7-4v12l-7-4",play:"m7 4 12 8-12 8z",pause:"M7 5h3v14H7z M14 5h3v14h-3z",prev:"m15 6-7 6 7 6 M5 6v12",next:"m9 6 7 6-7 6 M19 6v12",loop:"m17 3 4 4-4 4 M3 12V9a2 2 0 0 1 2-2h15 M7 21l-4-4 4-4 M21 12v3a2 2 0 0 1-2 2H4",download:"M12 3v11 m-5-5 5 5 5-5 M3 15v6h18v-6",sliders:"M3 6h7 m4 0h7 M3 12h11 m4 0h3 M3 18h2 m4 0h12 M10 3v6 M14 9v6 M6 15v6",text:"M3 5h18 M12 5v15 M8 20h8 M3 5v3 M21 5v3",solid:"m12 2 9 5v10l-9 5-9-5V7z M3 7l9 5 9-5 M12 12v10",shape:"M4 4h16v16H4z",particles:"m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7z M18 16l1 3 3 1-3 1-1 2-1-2-2-1 2-1z",light:"M8 14a6 6 0 1 1 8 0l-1 3H9z M9 20h6 M12 1v1 M2 8h2 M20 8h2",audio:"M9 17V5l11-2v12 M9 8l11-2 M9 17c0 4-7 5-7 2s7-5 7-2 M20 15c0 4-7 5-7 2s7-5 7-2",comp:"M3 4h18v16H3z M3 8h18 M7 4l3 4 M14 4l3 4",null:"M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M9 12h6 M12 9v6",adjust:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 3v18",field:"M12 12c0-4 7-4 7 1 0 7-13 7-13-2 0-11 18-10 18 2 M3 17c-3-5-1-11 2-14",timeline:"M3 4v16h19 M6 7h11 M10 12h11 M6 17h7",curve:"M3 3v17h18 M5 16C13 16 9 7 20 5",nodes:"M2 8h6v6H2z M16 2h6v6h-6z M16 16h6v6h-6z M8 11h4V5h4 M12 11v8h4",magnet:"M4 4v10a8 8 0 0 0 16 0V4h-5v10a3 3 0 0 1-6 0V4z M4 9h5 M15 9h5",clock:"M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 9v5l3 2 M9 2h6 M12 2v3",eye:"M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",lock:"M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4",open:"M5 10h14v11H5z M8 10V6a4 4 0 0 1 7-3",volume:"M3 9h4l5-5v16l-5-5H3z M16 8c3 2 3 6 0 8 M19 5c5 4 5 10 0 14",mute:"M3 9h4l5-5v16l-5-5H3z M16 9l6 6 M22 9l-6 6",diamond:"m12 3 9 9-9 9-9-9z",layers:"m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5",file:"M5 2h9l5 5v15H5z M14 2v6h5",settings:"M4 6h16 M7 12h10 M9 18h6",link:"m9 15 6-6 M7 13l-2 2a3 3 0 0 0 4 4l4-4 M11 9l4-4a3 3 0 0 1 4 4l-2 2",check:"m4 12 5 5L20 6",help:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9 9c0-5 9-3 5 1l-2 2v2 M12 17h.1",ellipse:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",undo:"m8 4-6 5 6 5 M3 9h11a6 6 0 0 1 0 12",redo:"m16 4 6 5-6 5 M21 9H10a6 6 0 0 0 0 12",trash:"M4 6h16 M8 6V3h8v3 M6 6l1 15h10l1-15",mesh:"M3 19 11 3l10 16z M3 19l10-5 8 5 M11 3l2 11",bolt:"m14 2-11 12h8l-1 8 11-13h-8z",soundwave:"M3 10v4 M7 6v12 M12 2v20 M17 7v10 M21 10v4"};document.querySelector("#symbols").innerHTML=Object.entries(xm).map(([i,e])=>'<symbol id="i-'+i+'" viewBox="0 0 24 24"><path d="'+e+'"/></symbol>').join("");var Dt=i=>'<svg class="ic" aria-hidden="true"><use href="#i-'+i+'"></use></svg>';document.querySelectorAll("[data-i]").forEach(i=>i.innerHTML=Dt(i.dataset.i));var si={x:"\u4F4D\u7F6E X",y:"\u4F4D\u7F6E Y",z:"\u4F4D\u7F6E Z",ax:"\u951A\u70B9 X",ay:"\u951A\u70B9 Y",az:"\u951A\u70B9 Z",sx:"\u7F29\u653E X",sy:"\u7F29\u653E Y",sz:"\u7F29\u653E Z",rx:"\u65CB\u8F6C X",ry:"\u65CB\u8F6C Y",rz:"\u65CB\u8F6C Z",opacity:"\u4E0D\u900F\u660E\u5EA6",depth:"\u6324\u51FA\u6DF1\u5EA6",bevel:"\u5012\u89D2\u534A\u5F84",heat:"\u70ED\u8F90\u5C04",metal:"\u91D1\u5C5E\u5EA6",rough:"\u7C97\u7CD9\u5EA6",width:"\u5BBD\u5EA6",height:"\u9AD8\u5EA6",size:"\u5B57\u53F7",tracking:"\u5B57\u8DDD",leading:"\u884C\u8DDD\u500D\u7387",trim:"\u8DEF\u5F84\u8FDB\u5EA6",stroke:"\u63CF\u8FB9\u5BBD\u5EA6",count:"\u91CD\u590D\u6570\u91CF",offset:"\u526F\u672C\u95F4\u8DDD",bend:"\u5F2F\u66F2\u91CF",twist:"\u626D\u8F6C\u89D2\u5EA6",radius:"\u573A\u534A\u5F84",strength:"\u573A\u5F3A",frequency:"\u9891\u7387",rate:"\u53D1\u5C04\u901F\u7387",speed:"\u521D\u901F\u5EA6",life:"\u7C92\u5B50\u5BFF\u547D",gravity:"\u91CD\u529B",drag:"\u7A7A\u6C14\u963B\u529B",seed:"\u968F\u673A\u79CD\u5B50",trail:"\u62D6\u5C3E\u65F6\u957F",emitX:"\u533A\u57DF\u4E2D\u5FC3 X",emitY:"\u533A\u57DF\u4E2D\u5FC3 Y",emitRadius:"\u91C7\u6837\u534A\u5F84",trailWidth:"\u62D6\u5C3E\u5BBD\u5EA6",particleSize:"\u7C92\u5B50\u5927\u5C0F",bounce:"\u53CD\u5F39\u7CFB\u6570",friction:"\u8868\u9762\u6469\u64E6",forceX:"\u65B9\u5411\u529B X",forceY:"\u65B9\u5411\u529B Y",rangeStart:"\u8303\u56F4\u8D77\u70B9",rangeEnd:"\u8303\u56F4\u7EC8\u70B9",rangeOffset:"\u9009\u62E9\u5668\u504F\u79FB",softness:"\u8F6F\u8FB9",charY:"\u5B57\u7B26\u4F4D\u79FB",charR:"\u5B57\u7B26\u65CB\u8F6C",charS:"\u5B57\u7B26\u7F29\u653E",charO:"\u5B57\u7B26\u900F\u660E\u5EA6",targetX:"\u76EE\u6807 X",targetY:"\u76EE\u6807 Y",targetZ:"\u76EE\u6807 Z",fov:"\u89C6\u89D2",focus:"\u5BF9\u7126\u8DDD\u79BB",aperture:"\u5149\u5708",power:"\u5149\u7167\u5F3A\u5EA6",volume:"\u97F3\u91CF",pitch:"\u57FA\u51C6\u97F3\u9AD8",beat:"\u8282\u62CD\u95F4\u9694",remap:"\u6E90\u65F6\u95F4",blur:"\u6A21\u7CCA\u534A\u5F84",glow:"\u53D1\u5149\u5F3A\u5EA6",shadow:"\u9634\u5F71\u6A21\u7CCA",hue:"\u8272\u76F8",saturation:"\u9971\u548C\u5EA6",brightness:"\u4EAE\u5EA6"};function od(i){let{$:e,esc:t,ic:n}=i,r=e("#insBody"),s={},a="",o="",l=(E,_,T,w=!0,C="")=>'<details class="group" data-group="'+E+'" '+(s[E]??w?"open":"")+"><summary>"+_+"<span>"+C+"</span></summary>"+T+"</details>",c=(E,_,T="")=>{let w=i.l;return'<div class="prop"><button class="clockbtn '+(w.keys[E]?"on":"")+'" data-clock="'+E+'" title="\u542F\u7528 / \u79FB\u9664\u5173\u952E\u5E27">'+n("clock")+'</button><label data-scrub="'+E+'" title="\u6A2A\u5411\u62D6\u52A8\u8C03\u503C">'+t(_||si[E]||E)+'</label><span class="numfield"><input aria-label="'+t(_||si[E]||E)+'" data-num="'+E+'" type="text" inputmode="decimal" value="'+x(i.v(w,E))+'">'+(T?"<small>"+T+"</small>":"")+'</span><button class="exprbtn '+(w.expr[E]?"on":"")+'" data-expr="'+E+'" title="\u7F16\u8F91\u8868\u8FBE\u5F0F">\u0192x</button></div>'+(o===E?'<textarea class="exprArea" data-expression="'+E+'" placeholder="\u4F8B\u5982 value + sin(time * 2) * 10">'+t(w.expr[E]||"")+'</textarea><div class="insnote">\u5931\u7126\u6216 Ctrl + Enter \u5E94\u7528\u8868\u8FBE\u5F0F</div>':"")+(Gr.has(w.id+"."+E)?'<div class="err">'+t(Gr.get(w.id+"."+E))+"</div>":"")},h=(...E)=>E.map(_=>c(_)).join(""),d=(E,_)=>'<div class="prop"><label>'+E+"</label>"+_+"</div>",u=(E,_)=>E.map(T=>{let[w,C]=Array.isArray(T)?T:[T,T];return'<option value="'+t(w)+'" '+(String(w)===String(_)?"selected":"")+">"+t(C)+"</option>"}).join(""),p=(E,_,T)=>d(E,'<select data-sel="'+_+'">'+u(T,i.l[_]??"")+"</select>"),m=(E,_)=>d(E,'<input class="check" type="checkbox" data-check="'+_+'" '+(i.l[_]?"checked":"")+">"),v=(E,_)=>d(E,'<span class="mono" style="font-size:9px;color:#aaa">'+t(Ut(i.c,i.l,_,i.t)).toUpperCase()+'</span><input style="width:35px" type="color" data-color="'+_+'" value="'+t(Ut(i.c,i.l,_,i.t))+'"><button title="\u989C\u8272\u901A\u9053\u4E0E\u5173\u952E\u5E27" class="exprbtn" data-channels="'+_+'">\u22EF</button>')+(s["channels"+_]?[..."RGB"].map(T=>c(_+T,E+" "+T)).join(""):""),g=(E,_)=>'<button class="proplink" data-cmd="'+_+'">'+E+"</button>",f=(E=()=>!0)=>[["","\u65E0"],...i.c.layers.filter(_=>_!==i.l&&E(_)).map(_=>[_.id,_.name])],y=()=>f(E=>["solid","shape","text"].includes(E.type));function x(E){return Number.isFinite(E)?String(+E.toFixed(2)):"0"}function M(){let E=i.l,_=(T,w)=>'<div class="vecrow"><label>'+T+"</label><div>"+w.map((C,I)=>'<span class="veccell"><button class="vclock '+(E.keys[C]?"on":"")+'" data-clock="'+C+'" title="'+si[C]+' \xB7 \u52A8\u753B">'+["X","Y","Z"][I]+'</button><input data-num="'+C+'" aria-label="'+si[C]+'" title="'+si[C]+'" value="'+x(i.v(E,C))+'"></span>').join("")+"</div></div>";return l("transform","\u53D8\u6362",_("\u4F4D\u7F6E",["x","y","z"])+_("\u65CB\u8F6C",["rx","ry","rz"])+_("\u7F29\u653E",["sx","sy","sz"])+c("opacity",null,"%")+p("\u7236\u7EA7","parent",f())+g("\u951A\u70B9\u4E0E\u8868\u8FBE\u5F0F","transformMore"),!0,"TRANSFORM")+(s.extra?l("extra","\u72EC\u7ACB\u53D8\u6362\u901A\u9053",h("ax","ay","az","x","y","z","rx","ry","rz","sx","sy","sz")):"")}function A(E){let _={blur:"\u9AD8\u65AF\u6A21\u7CCA",glow:"\u53D1\u5149",shadow:"\u6295\u5F71",hsl:"\u8272\u76F8 / \u9971\u548C\u5EA6 / \u4EAE\u5EA6"};return l("blend","\u5408\u6210\u65B9\u5F0F",p("\u6DF7\u5408\u6A21\u5F0F","blend",[["normal","\u6B63\u5E38"],["add","\u76F8\u52A0"],["screen","\u6EE4\u8272"],["multiply","\u6B63\u7247\u53E0\u5E95"],["overlay","\u53E0\u52A0"]])+p("\u8F68\u9053\u906E\u7F69","matte",f())+p("\u906E\u7F69\u901A\u9053","matteMode",[["alpha","Alpha"],["invAlpha","\u53CD\u8F6C Alpha"],["luma","\u4EAE\u5EA6"],["invLuma","\u53CD\u8F6C\u4EAE\u5EA6"]])+m("\u56FE\u5C42\u8FD0\u52A8\u6A21\u7CCA","motion"))+l("fx","\u6548\u679C\u5806\u6808",E.fx.map((T,w)=>'<div class="stackrow"><b>'+_[T]+"</b>"+g("\u2191","fxup:"+w)+g("\xD7","fxdel:"+w)+"</div>"+(T==="hsl"?h("hue","saturation","brightness"):h(T))).join("")+g("\uFF0B \u6DFB\u52A0\u6548\u679C","fxadd"))+l("masks","\u8499\u7248",E.masks.map((T,w)=>'<div class="stackrow"><b>\u8499\u7248 '+(w+1)+"</b>"+g(T.invert?"\u5DF2\u53CD\u8F6C":"\u53CD\u8F6C","minv:"+w)+g("\xD7","mdel:"+w)+"</div>"+c(T.id+"x","\u4E2D\u5FC3 X")+c(T.id+"y","\u4E2D\u5FC3 Y")+(T.type==="path"?g("\u7F16\u8F91\u8DEF\u5F84","mpath:"+w)+g("\u8BB0\u5F55\u8DEF\u5F84\u5E27","mkey:"+w):c(T.id+"w","\u5BBD\u5EA6")+c(T.id+"h","\u9AD8\u5EA6"))+c(T.id+"f","\u7FBD\u5316")).join("")+g("\uFF0B \u6DFB\u52A0\u8499\u7248","maskadd"))}function b(E){let _="",T=E.type;return["solid","shape","text"].includes(T)&&(T==="solid"&&(_+=l("geometry","\u5B9E\u4F53\u51E0\u4F55",p("\u51E0\u4F55\u7C7B\u578B","primitive",[["","\u8F6E\u5ED3\u6324\u51FA"],["anvil","\u953B\u9020\u6A21\u53F0"],["hammer","\u51B2\u538B\u9524\u5934"],["floor","\u5730\u576A\u5E73\u9762"]])+(E.primitive?h("width","height")+(E.primitive==="floor"?"":h("depth")):p("\u751F\u6210\u6E90","source",y())+(E.source?"":h("width","height"))+h("depth","bevel","trim")+g("\u7F16\u8F91\u8282\u70B9\u56FE","nodes")+(E.source?g("\u5B9A\u4F4D\u6E90\u5BF9\u8C61","goSource"):"")),!0,"GEOMETRY")),T==="text"&&(_+=l("type","\u6587\u5B57\u5185\u5BB9",'<div class="prop"><textarea data-text="text" rows="2">'+t(E.text)+"</textarea></div>"+m("\u4E09\u7EF4\u5E73\u9762","threeD")+p("\u5B57\u4F53","font",["\u523B\u94F8\u4F53","\u9ED1\u4F53","\u5B8B\u4F53"])+'<div class="insnote">\u523B\u94F8\u4F53\u5185\u7F6E\u300C\u706B\u300D\u5B57\u3002\u9ED1\u4F53\u4F7F\u7528\u968F\u5DE5\u7A0B\u63D0\u4F9B\u7684\u601D\u6E90\u9ED1\u4F53\uFF0C\u652F\u6301\u7B80\u4F53\u4E2D\u6587\u4E0E\u62C9\u4E01\u5B57\u6BCD\u3002</div>'+h("size","leading","tracking")+p("\u6BB5\u843D\u5BF9\u9F50","align",[["left","\u5DE6\u5BF9\u9F50"],["center","\u5C45\u4E2D"],["right","\u53F3\u5BF9\u9F50"]])+g("\u521B\u5EFA\u6324\u51FA\u5B9E\u4F53","extrude")+g("\u6587\u5B57\u8F6C\u8DEF\u5F84","toPath"))+l("animator","\u6587\u5B57\u52A8\u753B\u5668",p("\u9009\u62E9\u5355\u4F4D","unit",[["char","\u5B57\u7B26"],["word","\u8BCD"],["line","\u884C"]])+h("rangeStart","rangeEnd","rangeOffset","softness","charY","charR","charS","charO"),!1)),T==="shape"&&(_+=l("shape","\u77E2\u91CF\u8F6E\u5ED3",m("\u4E09\u7EF4\u5E73\u9762","threeD")+p("\u5F62\u72B6","shape",[["rect","\u77E9\u5F62"],["ellipse","\u692D\u5706"],["path","\u8D1D\u585E\u5C14\u8DEF\u5F84"]])+h("width","height","stroke")+v("\u63CF\u8FB9\u8272","strokeColor")+(E.shape==="path"?m("\u95ED\u5408\u8DEF\u5F84","closed")+g("\u6DFB\u52A0\u8F6E\u5ED3","path")+g("\u8BB0\u5F55\u5F62\u72B6\u5173\u952E\u5E27","morph"):"")+g("\u521B\u5EFA\u6324\u51FA\u5B9E\u4F53","extrude"))),_+=l("material","\u8868\u9762\u6750\u8D28",v("\u57FA\u7840\u8272","fill")+h("metal","rough","heat")+m("\u6295\u5C04\u9634\u5F71","cast")+m("\u63A5\u6536\u9634\u5F71","receive"),!0,"MATERIAL"),_+=l("deform","\u573A\u4E0E\u53D8\u5F62",p("\u7A7A\u95F4\u573A","field",f(w=>w.type==="field"))+g("\u53E0\u52A0\u7A7A\u95F4\u573A","mixField")+h("bend","twist")+g("\uFF0B \u653E\u7F6E\u56FE\u9489","pin")+E.pins.map((w,C)=>'<div class="insnote">\u56FE\u9489 '+(C+1)+"</div>"+c(w.id+"x","\u4F4D\u79FB X")+c(w.id+"y","\u4F4D\u79FB Y")+c(w.id+"r","\u65CB\u8F6C\u89D2\u5EA6")+c(w.id+"s","\u7F29\u653E %")).join(""),!1),_+=l("ops","\u5F62\u72B6\u64CD\u4F5C",E.ops.map((w,C)=>'<div class="stackrow">'+{trim:"\u4FEE\u526A\u8DEF\u5F84",repeat:"\u91CD\u590D\u5668",union:"\u5E76\u96C6",difference:"\u5DEE\u96C6",intersection:"\u4EA4\u96C6"}[w.kind]+g("\u2191","opup:"+C)+g("\xD7","opdel:"+C)+"</div>"+(w.kind==="trim"?h("trim"):w.kind==="repeat"?h("count","offset"):"")).join("")+g("\uFF0B \u6DFB\u52A0\u64CD\u4F5C","opadd"),!1)),T==="particles"&&(_+=l("emitter","\u7C92\u5B50\u53D1\u5C04",p("\u53D1\u5C04\u7C7B\u578B","emitter",[["surface","\u51E0\u4F55\u8868\u9762"],["curve","\u51E0\u4F55\u8FB9\u7EBF"],["point","\u70B9"]])+p("\u53D1\u5C04\u6E90","source",y())+v("\u7C92\u5B50\u989C\u8272","fill")+v("\u62D6\u5C3E\u989C\u8272","trailColor")+v("\u78B0\u649E\u989C\u8272","hitColor")+h("rate","speed","life","seed","particleSize","trail","trailWidth")+m("\u9650\u5236\u53D1\u5C04\u533A\u57DF","region")+(E.region?h("emitX","emitY","emitRadius"):"")+(E.emitters||[]).map((w,C)=>'<div class="stackrow"><b>\u9644\u52A0\u53D1\u5C04\u5668 '+(C+1)+"</b>"+g("\xD7","edel:"+C)+'</div><div class="insnote">'+t(i.c.layers.find(I=>I.id===w.source)?.name||"\u70B9\u53D1\u5C04")+"</div>"+c(w.id+"rate","\u53D1\u5C04\u901F\u7387")+c(w.id+"speed","\u521D\u901F\u5EA6")).join("")+g("\uFF0B \u6DFB\u52A0\u53D1\u5C04\u5668","emitterAdd"))+l("force","\u529B\u4E0E\u78B0\u649E",p("\u7A7A\u95F4\u573A","field",f(w=>w.type==="field"))+g("\u53E0\u52A0\u7A7A\u95F4\u573A","mixField")+p("\u78B0\u649E\u7269","collider",y())+h("gravity","drag","forceX","forceY","bounce","friction")+m("\u78B0\u649E\u6B21\u7EA7\u53D1\u5C04","secondary")+m("\u78B0\u649E\u7F29\u77ED\u5BFF\u547D","hitLife"))),T==="camera"&&(_+=l("lens","\u6444\u50CF\u673A\u955C\u5934",h("targetX","targetY","targetZ","fov","focus","aperture"))),T==="field"&&(_+=l("field","\u7A7A\u95F4\u573A",p("\u573A\u7C7B\u578B","fieldType",[["radial","\u8DDD\u79BB\u8870\u51CF"],["vortex","\u65CB\u6DA1"],["noise","\u566A\u58F0"]])+h("radius","strength"))),T==="light"&&(_+=l("light","\u706F\u5149",p("\u7C7B\u578B","lightType",[["point","\u70B9\u5149\u6E90"],["sun","\u5E73\u884C\u5149"]])+v("\u5149\u8272","fill")+h("power"))),T==="audio"&&(_+=l("tone","\u5185\u7F6E\u5408\u6210\u5668",p("\u97F3\u8272","tone",[["forge","\u7089\u819B\u4E0E\u94A2\u9E23"],["sine","\u6B63\u5F26\u949F\u97F3"],["saw","\u952F\u9F7F\u4F4E\u97F3"]])+h("volume","pitch","beat")+g("\u5728\u5F53\u524D\u65F6\u95F4\u6DFB\u52A0\u91CD\u97F3","hit"))),T==="comp"&&(_+=l("composition","\u65F6\u95F4\u91CD\u6620\u5C04",p("\u6E90\u5408\u6210","ref",i.p.comps.filter(w=>w!==i.c).map(w=>[w.id,w.name]))+m("\u542F\u7528\u91CD\u6620\u5C04","remapping")+m("\u8FDE\u7EED\u6805\u683C\u5316","collapse")+h("remap")+g("\u6253\u5F00\u6E90\u5408\u6210","goComp"))),T==="adjust"&&(_+=A(E)),_+l("timing","\u56FE\u5C42\u65F6\u95F4",d("\u5165\u70B9\uFF08\u79D2\uFF09",'<input type="text" data-fixed="start" value="'+E.start+'">')+d("\u51FA\u70B9\uFF08\u79D2\uFF09",'<input type="text" data-fixed="end" value="'+E.end+'">')+m("\u8FD0\u52A8\u6A21\u7CCA","motion"),!1)}i.inspector=()=>{let E=i.l;if(a!==E?.id&&(o="",a=E?.id),!E){r.innerHTML='<div class="empty">'+n("sliders")+"<p>\u9009\u62E9\u56FE\u5C42\u4EE5\u7F16\u8F91\u5C5E\u6027</p>"+g("\u5408\u6210\u8BBE\u7F6E","compSettings")+"</div>";return}let _='<div class="selTitle"><span class="bigico" style="color:'+E.color+'">'+n(E.type)+"</span><div><b>"+t(E.name)+"</b><small>"+yn[E.type]+"\u56FE\u5C42"+(E.locked?" \xB7 \u5DF2\u9501\u5B9A":"")+'</small></div><span class="tag">'+(i.selected.length>1?"\xD7"+i.selected.length:E.type==="solid"?"3D":String(i.c.layers.indexOf(E)+1).padStart(2,"0"))+"</span></div>";r.innerHTML=_+(i.ins==="fx"?A(E):M()+b(E));for(let T of r.querySelectorAll("details"))T.ontoggle=()=>s[T.dataset.group]=T.open;for(let T of r.querySelectorAll("input,textarea,select"))T.disabled=E.locked},i.insUpdate=()=>{let E=i.l;if(E)for(let _ of r.querySelectorAll("[data-num]"))document.activeElement!==_&&(_.value=x(i.v(E,_.dataset.num)))},r.onchange=E=>{let _=i.l,T=E.target.dataset,w=E.target;if(!(!_||_.locked)){if(T.num){let C=Number(w.value);isFinite(C)&&i.edit(()=>i.propChange(_,T.num,C));return}if(T.expression){i.edit(()=>{_.expr[T.expression]=w.value.trim(),i.prop=T.expression});return}i.edit(()=>{if(T.sel==="parent")i.reparent(_,w.value);else if(T.sel){if(_[T.sel]=w.value,T.sel==="matte"&&w.value){let C=i.c.layers.find(I=>I.id===w.value);C&&(C.visible=!1)}if(T.sel==="source"){let C=_.nodes.find(I=>I.kind==="source");C&&(C.source=w.value)}T.sel==="shape"&&w.value==="path"&&!_.paths&&(_.paths=[],i.changeTool("pen"))}if(T.check&&(_[T.check]=w.checked,T.check==="remapping"&&w.checked&&!_.keys.remap)){let C=i.p.comps.find(D=>D.id===_.ref),I=C?.duration||i.c.duration;_.keys.remap=[Ai(_.start,0,"linear"),Ai(_.end,Math.min(I,_.end-_.start),"linear")]}T.text&&(_[T.text]=w.value),T.color&&(_[T.color]=w.value,[..."RGB"].forEach((C,I)=>Wt(_,T.color+C,i.t,parseInt(w.value.slice(1+I*2,3+I*2),16)))),T.fixed&&(_[T.fixed]=be(+w.value||0,0,i.c.duration))})}},r.onkeydown=E=>{E.key==="Enter"&&E.target.dataset.num&&E.target.blur(),E.ctrlKey&&E.key==="Enter"&&E.target.tagName==="TEXTAREA"&&E.target.blur()},r.oncontextmenu=E=>{let _=E.target.closest("[data-num],[data-clock],[data-scrub]");if(_){E.preventDefault();let T=_.dataset.num||_.dataset.clock||_.dataset.scrub;i.popup(E.clientX,E.clientY,[["\u7F16\u8F91\u8868\u8FBE\u5F0F",()=>S(T)],["\u67E5\u770B\u503C\u66F2\u7EBF",()=>{i.prop=T,i.chooseTab("curve")}],["\u6DFB\u52A0\u5173\u952E\u5E27",()=>i.edit(()=>{let w=i.l;w.keys[T]||(w.keys[T]=[]),Wt(w,T,i.t,i.v(w,T))})]])}};function S(E){let _=i.l;i.dialog((si[E]||E)+" \xB7 \u8868\u8FBE\u5F0F",'<textarea name="expr" placeholder="value + wiggle(2, 8)">'+t(_.expr[E]||"")+'</textarea><p class="insnote">\u652F\u6301 time\u3001value\u3001wiggle\u3001loopOut\u3001linear\u3001ease \u4E0E valueAtTime\u3002\u5F15\u7528\u793A\u4F8B\uFF1AthisComp.layer("\u63A7\u5236\u5668").transform.rotation</p>',T=>i.edit(()=>{_.expr[E]=T.expr.trim(),i.prop=E}))}r.onclick=E=>{let _=E.target.closest("button");if(!_)return;let T=_.dataset,w=i.l,C=_.getBoundingClientRect();if(T.cmd==="compSettings"){i.act("compSettings");return}if(!w||w.locked)return;if(T.channels){let W="channels"+T.channels;s[W]=!s[W],i.inspector();return}if(T.clock){let W=T.clock;i.edit(()=>{let ie=i.v(w,W);w.keys[W]?(delete w.keys[W],w.props[W]=ie):w.keys[W]=[Ai(i.t,ie)],i.prop=W});return}if(T.expr){S(T.expr);return}let[I,D]=(T.cmd||"").split(":"),z=+D,j=W=>i.popup(C.left,C.bottom,W),ee=W=>{z>0&&([W[z],W[z-1]]=[W[z-1],W[z]])};({transformMore:()=>{s.extra=!s.extra,i.inspector()},nodes:()=>i.chooseTab("nodes"),goSource:()=>i.select(w.source),extrude:()=>i.add("solid"),goComp:()=>{i.p.active=w.ref,i.selected=[],i.t=0,i.refresh(!0)},toPath:()=>i.edit(()=>{let W=ri(i.c,w,i.t);w.paths=W.flatMap(ie=>ie.map(G=>G.slice(0,-1).map(Z=>[...Z,0,0,0,0]))),w.type="shape",w.shape="path",w.closed=!0,w.nodes=[],w.source="",w.ops=[],w.color=xc.shape,i.guide=!0}),pin:()=>{i.changeTool("pin"),i.notify("\u5728\u753B\u5E03\u4E0A\u70B9\u51FB\u51E0\u4F55\u4EE5\u653E\u7F6E\u56FE\u9489")},path:()=>{i.startPath?.(w),i.changeTool("pen")},morph:()=>i.edit(()=>{let W=w.pathKeys||(w.pathKeys=[]),ie=W.find(G=>Math.abs(G.t-i.t)<.001);ie?ie.paths=qe(w.paths):W.push({t:i.t,paths:qe(w.paths)}),W.sort((G,Z)=>G.t-Z.t)}),edel:()=>i.edit(()=>w.emitters.splice(z,1)),emitterAdd:()=>j(y().map(([W,ie])=>[W?ie:"\u70B9\u53D1\u5C04\u5668",()=>i.edit(()=>{let G={id:lt(),source:W,type:W?"surface":"point",seed:1+(w.emitters?.length||0)*137};(w.emitters??=[]).push(G),w.props[G.id+"rate"]=20,w.props[G.id+"speed"]=140})])),mixField:()=>j(f(W=>W.type==="field").slice(1).map(([W,ie])=>[ie,()=>i.edit(()=>{w.fields??=[],w.fields.includes(W)?w.fields=w.fields.filter(G=>G!==W):w.fields.push(W)})])),hit:()=>i.edit(()=>{(w.events??=[]).push(i.t)}),fxadd:()=>j([["blur","\u9AD8\u65AF\u6A21\u7CCA",5],["glow","\u53D1\u5149",18],["shadow","\u6295\u5F71",8],["hsl","\u8272\u76F8 / \u9971\u548C\u5EA6 / \u4EAE\u5EA6",0]].map(([W,ie,G])=>[ie,()=>i.edit(()=>{w.fx.includes(W)||w.fx.push(W),G&&Wt(w,W,i.t,G)})])),fxup:()=>i.edit(()=>ee(w.fx)),fxdel:()=>i.edit(()=>w.fx.splice(z,1)),minv:()=>i.edit(()=>w.masks[z].invert=!w.masks[z].invert),mdel:()=>i.edit(()=>w.masks.splice(z,1)),mpath:()=>i.editMask?.(w.masks[z]),mkey:()=>i.edit(()=>{let W=w.masks[z],ie=W.pathKeys??=[],G=ie.find(Z=>Math.abs(Z.t-i.t)<.001);G?G.paths=[qe(W.points)]:ie.push({t:i.t,paths:[qe(W.points)]}),ie.sort((Z,te)=>Z.t-te.t)}),maskadd:()=>j([["rect","\u77E9\u5F62"],["ellipse","\u692D\u5706"],["path","\u81EA\u7531\u8DEF\u5F84"]].map(([W,ie])=>[ie,()=>i.edit(()=>{let G={id:lt(),type:W,invert:!1,points:[[-80,-60],[80,-60],[80,60],[-80,60]]};w.masks.push(G),Object.assign(w.props,{[G.id+"w"]:160,[G.id+"h"]:120,[G.id+"x"]:0,[G.id+"y"]:0,[G.id+"f"]:0}),W==="path"&&i.editMask?.(G)})])),opup:()=>i.edit(()=>ee(w.ops)),opdel:()=>i.edit(()=>w.ops.splice(z,1)),opadd:()=>j([["trim","\u4FEE\u526A\u8DEF\u5F84"],["repeat","\u91CD\u590D\u5668"],["union","\u5E03\u5C14\u5E76\u96C6"],["difference","\u5E03\u5C14\u5DEE\u96C6"],["intersection","\u5E03\u5C14\u4EA4\u96C6"]].map(([W,ie])=>[ie,()=>{["trim","repeat"].includes(W)?i.edit(()=>w.ops.push({kind:W})):j(y().slice(1).map(([G,Z])=>[Z,()=>i.edit(()=>{w.ops.push({kind:W,source:G});let te=i.c.layers.find(oe=>oe.id===G);te&&(te.visible=!1)})]))}]))})[I]?.()},r.addEventListener("pointerdown",E=>{let _=E.target.closest("[data-scrub]");if(!_||!i.l||i.l.locked)return;let T=_.dataset.scrub,w=E.clientX,C=i.v(i.l,T);i.begin(),_.setPointerCapture(E.pointerId),_.onpointermove=I=>{i.propChange(i.l,T,C+(I.clientX-w)*(I.shiftKey?.1:1)),i.preview.invalidate(),i.draw()},_.onpointerup=()=>{_.onpointermove=_.onpointerup=null,i.refresh(!0)}})}var Yr={source:["\u6E90\u51E0\u4F55","geo",[]],rect:["\u77E9\u5F62","geo",[]],ellipse:["\u692D\u5706","geo",[]],transform:["\u53D8\u6362\u51E0\u4F55","geo",["geo","amount","vec"]],repeat:["\u6CBF\u7EBF\u5206\u5E03","geo",["geo","amount"]],deform:["\u573A\u53D8\u5F62","geo",["geo","field"]],extrude:["\u6324\u51FA\u5B9E\u4F53","geo",["geo","amount"]],union:["\u5E03\u5C14\u5E76\u96C6","geo",["geo","b"]],difference:["\u5E03\u5C14\u5DEE\u96C6","geo",["geo","b"]],intersection:["\u5E03\u5C14\u4EA4\u96C6","geo",["geo","b"]],scalar:["\u6807\u91CF","scalar",[]],vector:["\u5411\u91CF","vector",[]],color:["\u6750\u8D28\u8272","color",[]],field:["\u7A7A\u95F4\u573A","field",[]],output:["\u51E0\u4F55\u8F93\u51FA","geo",["geo","color"]],group:["\u8282\u70B9\u7EC4","geo",["geo"]]},ld={geo:"\u51E0\u4F55",amount:"\u6807\u91CF",vec:"\u5411\u91CF",color:"\u989C\u8272",field:"\u573A",b:"\u51E0\u4F55 B",scalar:"\u6807\u91CF",vector:"\u5411\u91CF"},_m=i=>({amount:"scalar",vec:"vector",b:"geo"})[i]||i,Ca={geo:"#9bc4ad",scalar:"#d4b276",vector:"#87adc8",color:"#c58db2",field:"#ab97c8"};function cd(i){let{$:e,ic:t,esc:n}=i,r=e("#nodeView"),s=new Set,a=null,o=null,l=null,c=[0,0];function h(){return l?.children||i.l?.nodes||[]}function d(f){return f.name||Yr[f.kind]?.[0]||f.kind}function u(f){return f.kind==="group"?(f.exposed||[]).map(y=>y.key):Yr[f.kind][2]}function p(f,y){return f.kind==="group"?(f.exposed||[]).find(x=>x.key===y)?.type||"geo":_m(y)}function m(){let f=r.querySelector(".nodeMap");if(!f)return;let y=f.querySelector("svg"),x=f.getBoundingClientRect(),M="";for(let A of h())for(let[b,S]of Object.entries(A.inputs)){let E=f.querySelector('[data-out="'+S+'"]'),_=f.querySelector('[data-in="'+A.id+":"+b+'"]');if(!E||!_)continue;let T=E.getBoundingClientRect(),w=_.getBoundingClientRect(),C=T.right-x.left,I=T.top+T.height/2-x.top,D=w.left-x.left,z=w.top+w.height/2-x.top;M+='<path d="M'+C+" "+I+" C"+(C+58)+" "+I+" "+(D-58)+" "+z+" "+D+" "+z+'" fill="none" stroke="'+Ca[p(A,b)]+'" stroke-width="1.6"/>'}y.innerHTML=M}i.nodes=()=>{o!==i.l?.id&&(s.clear(),a=null,l=null,o=i.l?.id,c=[0,0]);let f=i.l;if(!f||!["solid","shape","text"].includes(f.type)){r.innerHTML='<div class="empty">'+t("nodes")+"<p>\u9009\u62E9\u6587\u5B57\u3001\u5F62\u72B6\u6216\u4E09\u7EF4\u51E0\u4F55\u4EE5\u7F16\u8F91\u8282\u70B9</p></div>";return}let y=h(),x=Math.max(600,...y.map(S=>S.x+170)),M=Math.max(135,...y.map(S=>S.y+145)),A=y.map(S=>{let E=Yr[S.kind],_=E[1],T=u(S),w="";if(S.kind==="source"||S.kind==="field"){let C=i.c.layers.filter(I=>I!==f&&(S.kind==="field"?I.type==="field":["solid","text","shape"].includes(I.type)));w='<select data-nsource="'+S.id+'"><option value="">\u672C\u5C42\u57FA\u7840\u8F6E\u5ED3</option>'+C.map(I=>'<option value="'+I.id+'" '+(S.source===I.id?"selected":"")+">"+n(I.name)+"</option>").join("")+"</select>"}if(S.kind==="scalar"&&(w='\u6570\u503C <input data-nval="'+S.id+'" value="'+i.v(f,"node_"+S.id)+'">'),["repeat","transform"].includes(S.kind)&&(w='\u504F\u79FB <input data-param="'+S.id+':amount" value="'+(S.params.amount??i.v(f,"offset"))+'">'),S.kind==="repeat"&&(w+=' \u6570\u91CF <input data-param="'+S.id+':count" value="'+(S.params.count??i.v(f,"count"))+'">'),S.kind==="vector"&&(w=["x","y","z"].map(C=>C+' <input data-param="'+S.id+":"+C+'" value="'+(S.params[C]||0)+'">').join(" ")),S.kind==="color"&&(w='<input type="color" data-param="'+S.id+':color" value="'+(S.params.color||f.fill)+'">'),S.kind==="extrude"&&(w='\u6DF1\u5EA6 <input data-nprop="depth" value="'+i.v(f,"depth").toFixed(1)+'">'),S.kind==="deform"&&(w='\u5F2F\u66F2 <input data-nprop="bend" value="'+i.v(f,"bend").toFixed(1)+'">'),S.kind==="output"){let C=i.c.layers.filter(I=>I.source===f.id||I.collider===f.id||(I.colliders||[]).includes(f.id));w='<div class="nodeUses">'+(C.length?C.map(I=>'<button data-use="'+I.id+'">'+n(I.name)+" \xB7 "+(I.source===f.id?"\u8F93\u5165":"\u78B0\u649E")+"</button>").join(""):"\u672C\u5C42\u663E\u793A")+"</div>"}return'<div class="node '+(s.has(S.id)?"active":"")+'" data-n="'+S.id+'" style="left:'+S.x+"px;top:"+S.y+'px"><h4 style="color:'+Ca[_]+'">'+n(d(S))+'</h4><div class="ports"><div>'+T.map(C=>'<button class="port" data-in="'+S.id+":"+C+'" style="--pc:'+Ca[p(S,C)]+'">'+n(ld[C]||C)+"</button>").join("")+'</div><button class="port out '+(a===S.id?"pending":"")+'" data-out="'+S.id+'" style="--pc:'+Ca[_]+'">'+ld[_]+"</button></div>"+(w?'<div class="nparam">'+w+"</div>":"")+"</div>"}).join("");r.innerHTML='<div class="viewbar"><button data-na="add">'+t("plus")+'\u6DFB\u52A0\u8282\u70B9</button><button data-na="copy">\u590D\u5236</button><button data-na="group">\u5C01\u88C5</button><button data-na="del">\u5220\u9664</button>'+(l?'<button data-na="back">\u8FD4\u56DE\u7236\u56FE</button>':"")+'<span class="push">'+(a?"\u70B9\u51FB\u8F93\u5165\u7AEF\u53E3\u5B8C\u6210\u8FDE\u7EBF":n(l?d(l):f.name)+" \xB7 "+y.length+" \u8282\u70B9")+'</span></div><div class="nodeArea"><div class="nodeMap" style="width:'+x+"px;height:"+M+'px"><svg width="'+x+'" height="'+M+'"></svg>'+A+(y.length?"":'<div class="empty"><button class="proplink" data-na="basic">\u521B\u5EFA\u57FA\u7840\u8282\u70B9\u56FE</button></div>')+"</div></div>";let b=r.querySelector(".nodeArea");b.scrollLeft=c[0],b.scrollTop=c[1],b.onscroll=()=>c=[b.scrollLeft,b.scrollTop],m()};function v(f){let y=h(),x={id:lt(),kind:f,x:24+y.length%4*169,y:22+Math.floor(y.length/4)*134,params:{},inputs:{}};return f==="source"&&(x.source=i.l.source||""),f==="scalar"&&(i.l.props["node_"+x.id]=10),y.push(x),s=new Set([x.id]),x}function g(){let f=h(),y=f.filter(A=>s.has(A.id));if(!y.length)return;let x=y.filter(A=>f.some(b=>!s.has(b.id)&&Object.values(b.inputs).includes(A.id))||A.kind==="output"),M=x[0]||y.at(-1);if(x.length>1){i.notify("\u8BF7\u9009\u62E9\u5177\u6709\u5355\u4E00\u8F93\u51FA\u7684\u8282\u70B9\u96C6\u5408");return}i.edit(()=>{let A={id:lt(),kind:"group",name:"\u8282\u70B9\u7EC4 "+(1+f.filter(b=>b.kind==="group").length),x:y[0].x,y:y[0].y,children:qe(y),outId:M.id,params:{},inputs:{},exposed:[]};for(let b of A.children)for(let[S,E]of Object.entries(b.inputs))if(!s.has(E)){let _=S+"_"+A.exposed.length;A.exposed.push({key:_,type:p(b,S),node:b.id,port:S}),A.inputs[_]=E,delete b.inputs[S]}for(let b of f)for(let S of Object.keys(b.inputs))b.inputs[S]===M.id&&(b.inputs[S]=A.id);f.splice(0,f.length,...f.filter(b=>!s.has(b.id)),A),s=new Set([A.id])})}r.onclick=f=>{let y=f.target.closest("button");if(!y||!i.l||i.l.locked)return;let x=h(),M=y.dataset,A=y.getBoundingClientRect();if(M.use){i.select(M.use);return}if(M.na==="add"&&i.popup(A.left,A.bottom,Object.entries(Yr).filter(([b])=>b!=="group").map(([b,S])=>[S[0],()=>i.edit(()=>v(b))])),M.na==="basic"&&i.edit(()=>{let b=v("source"),S=v("extrude"),E=v("output");S.inputs.geo=b.id,E.inputs.geo=S.id}),M.na==="back"&&(l=null,s.clear(),i.nodes()),M.na==="copy"&&i.edit(()=>{let b=new Map([...s].map(E=>[E,lt()])),S=x.filter(E=>s.has(E.id)).map(E=>{let _=qe(E);_.id=b.get(E.id),_.x+=25,_.y+=44;for(let T in _.inputs)b.has(_.inputs[T])&&(_.inputs[T]=b.get(_.inputs[T]));return _});x.push(...S),s=new Set(b.values())}),M.na==="group"&&g(),M.na==="del"&&i.edit(()=>{x.splice(0,x.length,...x.filter(b=>!s.has(b.id)));for(let b of x)for(let S in b.inputs)s.has(b.inputs[S])&&delete b.inputs[S];s.clear()}),M.out&&(a=a===M.out?null:M.out,i.nodes()),M.in){let T=function(w,C=[]){return w===E||w&&!C.includes(w.id)&&Object.values(w.inputs).some(I=>T(x.find(D=>D.id===I),[...C,w.id]))},[b,S]=M.in.split(":"),E=x.find(w=>w.id===b),_=x.find(w=>w.id===a);if(!_){E.inputs[S]&&i.edit(()=>delete E.inputs[S]);return}if(_===E||Yr[_.kind][1]!==p(E,S)){i.notify("\u7AEF\u53E3\u7C7B\u578B\u4E0D\u5339\u914D");return}if(T(_)){i.notify("\u8FDE\u7EBF\u4F1A\u5F62\u6210\u5FAA\u73AF");return}i.edit(()=>{E.inputs[S]=_.id,a=null})}},r.onchange=f=>{let y=f.target.dataset,x=i.l;if(!x||x.locked)return;let M=h();i.edit(()=>{if(y.nsource){let A=M.find(b=>b.id===y.nsource);A.source=f.target.value,A.kind==="source"&&(x.source=A.source)}if(y.nval&&i.propChange(x,"node_"+y.nval,+f.target.value||0),y.nprop&&i.propChange(x,y.nprop,+f.target.value||0),y.param){let[A,b]=y.param.split(":"),S=M.find(E=>E.id===A);if(b==="color")S.params[b]=f.target.value;else{let E="node_"+S.id+"_"+b;E in x.props||(x.props[E]=S.params[b]||0),Wt(x,E,i.t,+f.target.value||0),S.params[b]=+f.target.value||0}}})},r.onpointerdown=f=>{let y=f.target.closest("h4");if(!y||f.button!==0||i.l?.locked)return;let x=y.parentElement,M=h().find(E=>E.id===x.dataset.n);f.shiftKey?s.has(M.id)?s.delete(M.id):s.add(M.id):s.has(M.id)||(s=new Set([M.id]));for(let E of r.querySelectorAll(".node"))E.classList.toggle("active",s.has(E.dataset.n));let A=f.clientX,b=f.clientY,S=h().filter(E=>s.has(E.id)).map(E=>[E,E.x,E.y]);i.begin(),y.setPointerCapture(f.pointerId),y.onpointermove=E=>{for(let[_,T,w]of S){_.x=Math.max(0,T+E.clientX-A),_.y=Math.max(0,w+E.clientY-b);let C=r.querySelector('[data-n="'+_.id+'"]');C.style.left=_.x+"px",C.style.top=_.y+"px"}m()},y.onpointerup=()=>{y.onpointermove=y.onpointerup=null}},r.ondblclick=f=>{let y=h().find(x=>x.id===f.target.closest(".node")?.dataset.n);y?.kind==="group"&&(l=y,s.clear(),a=null,i.nodes())},r.oncontextmenu=f=>{let y=f.target.closest("[data-param],[data-nval],[data-nprop]");if(y){f.preventDefault();let S=y.dataset,[E,_]=(S.param||"").split(":"),T=S.nprop||(S.nval?"node_"+S.nval:"node_"+E+"_"+_);if(_==="color")return;i.popup(f.clientX,f.clientY,[["\u6DFB\u52A0\u53C2\u6570\u5173\u952E\u5E27",()=>i.edit(()=>{T in i.l.props||(i.l.props[T]=Number(y.value)||0);let w=i.v(i.l,T);i.l.keys[T]??=[],Wt(i.l,T,i.t,w),i.prop=T})],["\u67E5\u770B\u53C2\u6570\u66F2\u7EBF",()=>{i.prop=T,i.chooseTab("curve")}]]);return}let x=f.target.closest("[data-in]");if(!x)return;f.preventDefault();let[M,A]=x.dataset.in.split(":"),b=h().find(S=>S.id===M);i.popup(f.clientX,f.clientY,[["\u65AD\u5F00\u8F93\u5165",()=>i.edit(()=>delete b.inputs[A])]])}}function hd(i){let{$:e,ic:t,esc:n}=i,r=e("#timelineView"),s=e("#graphView"),a=[],o="value",l=[0,1],c=null,h=()=>i.c.layers.flatMap(_=>Object.entries(_.keys).flatMap(([T,w])=>w.map(C=>({l:_,p:T,k:C})))),d=()=>h().filter(_=>i.keySel.has(_.k.id)),u=()=>i.c.duration/i.zoomTime,p=()=>i.timeOffset||0,m=_=>(_-p())/u()*100;function v(_){let T=r.querySelector(".ruler").getBoundingClientRect();return be(p()+(_-T.left)/T.width*u(),0,i.c.duration)}function g(_,T=!1){if(!i.snap)return be(_,0,i.c.duration);let w=Math.round(_*i.c.fps)/i.c.fps;if(T){let C=[i.t,i.c.ws,i.c.we,...h().filter(D=>!i.keySel.has(D.k.id)).map(D=>D.k.t)],I=C.find(D=>Math.abs(D-_)<u()*.0045);I!=null&&(w=I)}return be(w,0,i.c.duration)}function f(_,T,w,C=!1,I=!1){C||i.keySel.clear();let D=I?h().filter(j=>j.l===_&&Math.abs(j.k.t-w.t)<1e-4).map(j=>j.k):[w],z=C&&i.keySel.has(w.id);D.forEach(j=>z?i.keySel.delete(j.id):i.keySel.add(j.id)),i.selected=[_.id],i.prop=T,i.inspector()}function y(_){if(_.type!=="audio")return"";let T=[],w=240;for(let C=0;C<w;C++){let I=_.start+(_.end-_.start)*C/w,D=Math.max(.09,i.v(_,"beat",I)),z=i.v(_,"pitch",I),j=Math.exp(-(I%D)*9),ee=(_.events||[]).reduce((W,ie)=>W+(I>=ie?Math.exp(-(I-ie)*15):0),0),$=Math.min(4.6,(j*.55+ee)*4*Math.abs(Math.sin(I*z))+.3);T.push("M"+C+" "+(5-$).toFixed(1)+"v"+($*2).toFixed(1))}return'<svg class="wavebars" viewBox="0 0 240 10" preserveAspectRatio="none"><path d="'+T.join("")+'" stroke="currentColor" stroke-width=".7"/></svg>'}function x(_,T,w){let C=new Set;return w.map(I=>C.has(I.t)?"":(C.add(I.t),'<i class="keydot '+(i.keySel.has(I.id)?"selected":"")+'" data-k="'+I.id+'" data-p="'+n(T||"")+'" style="left:'+m(I.t)+'%" title="'+n(si[T]||_.name)+" \xB7 "+Mc(I.t,i.c.fps)+'"></i>')).join("")}i.timeline=()=>{let _=i.c,T=r.querySelector(".tracks")?.scrollTop||0;i.timeOffset=be(i.timeOffset||0,0,_.duration-u());let w=u()<=2?.25:u()<=6?1:u()<=18?2:Math.ceil(u()/10),C="";for(let D=Math.floor(p()/w)*w;D<=p()+u()+.001;D+=w/5){let z=Math.abs(D/w-Math.round(D/w))<.001;C+='<i class="tick '+(z?"major":"")+'" style="left:'+m(D)+'%">'+(z?"<span>"+Math.max(0,+D.toFixed(2))+"s</span>":"")+"</i>"}let I=_.layers.map((D,z)=>{let j=Object.values(D.keys).flat(),ee=i.expanded.has(D.id),$=i.selected.includes(D.id);return'<div class="track '+($?"sel":"")+'" data-l="'+D.id+'"><div class="tracklabel" draggable="true"><button data-eye="'+D.id+'" class="'+(D.visible?"":"off")+'" title="\u663E\u793A / \u9690\u85CF">'+t("eye")+'</button><button data-lock="'+D.id+'" class="'+(D.locked?"":"off")+'" title="\u9501\u5B9A / \u89E3\u9501">'+t(D.locked?"lock":"open")+'</button><button data-expand="'+D.id+'" title="\u5C55\u5F00\u52A8\u753B\u901A\u9053">'+t(ee?"down":"chevronR")+"</button><small>"+String(z+1).padStart(2,"0")+'</small><span class="typeico" style="color:'+D.color+'">'+t(D.type)+"</span><b>"+n(D.name)+'</b></div><div class="lane"><div class="bar" style="--tc:'+D.color+";left:"+m(D.start)+"%;width:"+(D.end-D.start)/u()*100+'%">'+y(D)+'<b class="trimhandle" data-trim="start"></b><b class="trimhandle end" data-trim="end"></b></div>'+x(D,"",j)+"</div></div>"+(ee?Object.entries(D.keys).map(([W,ie])=>'<div class="track subtrack '+($?"sel":"")+'" data-l="'+D.id+'" data-channel="'+W+'"><div class="tracklabel">'+t("clock")+" "+n(si[W]||W)+'</div><div class="lane">'+x(D,W,ie)+"</div></div>").join(""):"")}).join("");r.innerHTML='<div class="rulerline"><div class="clockread"><span class="time" title="\u70B9\u51FB\u8DF3\u8F6C\u65F6\u95F4"></span><small>'+_.fps+' FPS</small></div><div class="ruler"><div class="workarea" style="left:'+m(_.ws)+"%;width:"+(_.we-_.ws)/u()*100+'%"></div>'+C+'</div></div><div class="tracks">'+I+'</div><div class="playline"></div>'+(_.layers.length?"":'<div class="timelineEmpty">\u65F6\u95F4\u8F74\u4E3A\u7A7A</div>'),r.querySelector(".tracks").scrollTop=T,e("#timelineTools").innerHTML='<button class="icon" data-act="addMenu" title="\u6DFB\u52A0\u56FE\u5C42">'+t("plus")+'</button><button data-interp title="\u5173\u952E\u5E27\u63D2\u503C" class="icon">'+t("diamond")+'</button><button class="icon '+(i.snap?"on":"")+'" data-act="snap" title="\u5173\u952E\u5E27\u5438\u9644">'+t("magnet")+'</button><span class="sep"></span><button class="icon" data-tzoom="-1" title="\u7F29\u5C0F\u65F6\u95F4\u8F74">'+t("minus")+'</button><input id="tzoom" type="range" min="1" max="10" value="'+i.zoomTime+'" step=".25" title="\u65F6\u95F4\u8F74\u7F29\u653E"><button class="icon" data-tzoom="1" title="\u653E\u5927\u65F6\u95F4\u8F74">'+t("plus")+"</button>",i.timeUpdate()};function M(_){i.zoomTime=be(_,1,10),i.timeOffset=be(i.t-u()/2,0,i.c.duration-u()),i.timeline(),i.tab==="curve"&&i.curve()}e("#timelineTools").oninput=_=>{_.target.id==="tzoom"&&M(+_.target.value)},e("#timelineTools").onclick=_=>{let T=_.target.closest("button");T?.dataset.tzoom&&M(i.zoomTime+ +T.dataset.tzoom),T?.hasAttribute("data-interp")&&A(_.clientX,_.clientY)};function A(_,T){let w=[["\u7EBF\u6027",()=>i.interpolate("linear")],["\u7F13\u5165\u7F13\u51FA",()=>i.interpolate("bezier"),null,"F9"],["\u5B9A\u683C",()=>i.interpolate("hold")],null,...["in","out"].flatMap(C=>["linear","bezier","hold"].map((I,D)=>[(C==="in"?"\u8FDB\u5165":"\u79BB\u5F00")+" \xB7 "+["\u7EBF\u6027","\u8D1D\u585E\u5C14","\u5B9A\u683C"][D],()=>i.interpolate(I,C)])),null,["\u4F4D\u7F6E \xB7 \u66F2\u7EBF\u8DEF\u5F84",()=>b(!0)],["\u4F4D\u7F6E \xB7 \u76F4\u7EBF\u8DEF\u5F84",()=>b(!1)]];i.popup(_,T,w)}function b(_){let T=d();!T.length&&i.l&&(T=h().filter(w=>w.l===i.l&&["x","y"].includes(w.p))),i.edit(()=>{for(let{l:w,k:C}of T)for(let I of["x","y"]){w.keys[I]||(w.keys[I]=[]);let D=w.keys[I].find(z=>Math.abs(z.t-C.t)<.001);D||(D=Ai(C.t,i.v(w,I,C.t)),w.keys[I].push(D),w.keys[I].sort((z,j)=>z.t-j.t)),D.spatial=_,D.sout??=[40,30],D.sin??=[-40,-30]}i.guide=!0})}i.interpolate=(_,T)=>{let w=d();if(!w.length&&i.l&&(w=h().filter(C=>C.l===i.l&&C.p===i.prop)),!w.length){i.notify("\u8BF7\u5148\u9009\u62E9\u5173\u952E\u5E27");return}i.edit(()=>w.forEach(({k:C,l:I})=>{I.locked||((!T||T==="in")&&(C.in=_),(!T||T==="out")&&(C.out=_),_==="bezier"&&(C.v1=0,C.v2=1))}))},i.copyKeys=()=>{let _=d();if(!_.length)return;let T=Math.min(..._.map(w=>w.k.t));a=_.map(w=>({p:w.p,l:w.l.id,k:qe(w.k),offset:w.k.t-T})),i.notify("\u5DF2\u590D\u5236 "+_.length+" \u4E2A\u5173\u952E\u5E27")},i.pasteKeys=()=>{a.length&&i.edit(()=>{i.keySel.clear();let _=new Set(a.map(T=>T.l)).size===1;for(let T of a){let w=_&&i.l?i.l:i.c.layers.find(z=>z.id===T.l);if(!w||w.locked)continue;let C=be(i.t+T.offset,0,i.c.duration),I={...T.k,id:lt(),t:C},D=w.keys[T.p]??=[];w.keys[T.p]=D.filter(z=>Math.abs(z.t-C)>.001).concat(I).sort((z,j)=>z.t-j.t),i.keySel.add(I.id)}})},i.removeKeys=()=>i.edit(()=>{for(let _ of i.c.layers)if(!_.locked)for(let[T,w]of Object.entries(_.keys)){let C=i.v(_,T);_.keys[T]=w.filter(I=>!i.keySel.has(I.id)),_.keys[T].length||(delete _.keys[T],_.props[T]=C)}i.keySel.clear()}),i.jump=_=>{let T=h().filter(w=>!i.l||w.l===i.l).map(w=>w.k.t).sort((w,C)=>w-C);i.scrub(_===1?T.find(w=>w>i.t+.001)??i.c.we:T.filter(w=>w<i.t-.001).at(-1)??i.c.ws)},i.timeUpdate=()=>{let _=r.querySelector(".time");_&&(_.textContent=Mc(i.t,i.c.fps));let T=r.querySelector(".playline"),w=r.querySelector(".ruler");if(T&&w&&(T.style.left=w.offsetLeft+be(m(i.t),0,100)*w.clientWidth/100+"px",T.style.display=m(i.t)<0||m(i.t)>100?"none":""),i.tab==="curve"){let C=s.querySelector("#curveTime");if(C){let I=42+(s.clientWidth-58)*i.t/i.c.duration;C.setAttribute("x1",I),C.setAttribute("x2",I)}}};function S(_,T,w){let C=_.pointerId,I=z=>{z.pointerId===C&&T(z)},D=z=>{z.pointerId===C&&(window.removeEventListener("pointermove",I),window.removeEventListener("pointerup",D),w?.(z))};window.addEventListener("pointermove",I),window.addEventListener("pointerup",D)}r.onpointerdown=_=>{if(_.button!==0||i.exp)return;let T=_.target,w=T.closest(".track"),C=i.c.layers.find(I=>I.id===w?.dataset.l);if(T.closest(".ruler")){i.scrub(g(v(_.clientX))),S(_,I=>i.scrub(g(v(I.clientX))));return}if(T.closest(".time")){i.dialog("\u8DF3\u8F6C\u65F6\u95F4",'<label>\u65F6\u95F4\uFF08\u79D2\uFF09<input name="t" type="number" min="0" step="any" value="'+i.t.toFixed(3)+'"></label>',I=>i.scrub(+I.t));return}if(!(!C||T.closest("button"))){if(T.dataset.k){let I=h().find(G=>G.k.id===T.dataset.k);if(!I||C.locked)return;(!i.keySel.has(I.k.id)||_.shiftKey)&&f(C,I.p,I.k,_.shiftKey,!T.dataset.p);let z=d().filter(G=>!G.l.locked).map(G=>({...G,t:G.k.t})),j=v(_.clientX),ee=Math.min(...z.map(G=>G.t)),$=Math.max(...z.map(G=>G.t)),W=Math.abs(I.k.t-ee)<.001?$:ee,ie=I.k.t;i.begin(),i.timeline(),S(_,G=>{let Z=g(ie+v(G.clientX)-j,!0)-ie;for(let te of z)te.k.t=be(G.altKey&&$>ee?W+(te.t-W)*(ie+Z-W)/(ie-W||1):te.t+Z,0,i.c.duration);for(let te of z)te.l.keys[te.p].sort((oe,N)=>oe.t-N.t);i.timeline(),i.preview.invalidate(),i.draw()},()=>i.refresh(!0));return}if(T.dataset.trim){let I=T.dataset.trim;if(C.locked)return;i.begin(),S(_,D=>{let z=g(v(D.clientX),!0);C[I]=I==="start"?Math.min(z,C.end-.001):Math.max(z,C.start+.001),i.timeline(),i.draw()},()=>i.refresh(!0));return}if(T.closest(".tracklabel")||T.closest(".bar")){let I=_.shiftKey?i.selected.includes(C.id)?i.selected.filter(D=>D!==C.id):[C.id,...i.selected]:[C.id];if(w.dataset.channel&&(i.prop=w.dataset.channel),i.select(I),T.closest(".tracklabel")&&!C.locked){let D=_.clientY,z=null;S(_,j=>{if(!(Math.abs(j.clientY-D)<5)){z=document.elementFromPoint(j.clientX,j.clientY)?.closest(".track")?.dataset.l;for(let ee of r.querySelectorAll(".track"))ee.style.borderTop=ee.dataset.l===z?"1px solid #ffa66a":""}},()=>{z&&z!==C.id?i.edit(()=>{let j=i.c.layers,ee=j.findIndex($=>$.id===z);j.splice(ee,0,j.splice(j.indexOf(C),1)[0])}):i.timeline()})}return}if(T.closest(".lane")){let I=r.getBoundingClientRect(),D=_.clientX,z=_.clientY,j=document.createElement("div");j.className="boxsel",r.append(j),_.shiftKey||i.keySel.clear();let ee=new Set(i.keySel);S(_,$=>{let W=Math.min(D,$.clientX),ie=Math.max(D,$.clientX),G=Math.min(z,$.clientY),Z=Math.max(z,$.clientY);Object.assign(j.style,{left:W-I.left+"px",top:G-I.top+"px",width:ie-W+"px",height:Z-G+"px"}),i.keySel=new Set(ee);for(let te of r.querySelectorAll(".keydot")){let oe=te.getBoundingClientRect();if(oe.x+3>=W&&oe.x+3<=ie&&oe.y+3>=G&&oe.y+3<=Z){let R=h().find(B=>B.k.id===te.dataset.k);if(R)for(let B of h().filter(Y=>Y.l===R.l&&Math.abs(Y.k.t-R.k.t)<.001&&(!te.dataset.p||Y.p===te.dataset.p)))i.keySel.add(B.k.id)}te.classList.toggle("selected",i.keySel.has(te.dataset.k))}},()=>{j.remove(),i.timeline()})}}},r.onclick=_=>{let T=_.target.closest("button"),w=T?.dataset;if(!w)return;let C=i.c.layers.find(I=>I.id===(w.eye||w.lock||w.expand));C&&(w.expand?(i.expanded.has(C.id)?i.expanded.delete(C.id):i.expanded.add(C.id),i.timeline()):i.edit(()=>w.eye?C.visible=!C.visible:C.locked=!C.locked))},r.oncontextmenu=_=>{_.preventDefault();let T=_.target.closest(".keydot");if(T){let w=h().find(C=>C.k.id===T.dataset.k);i.keySel.has(w.k.id)||f(w.l,w.p,w.k,!1,!T.dataset.p),i.timeline(),A(_.clientX,_.clientY)}else{let w=_.target.closest(".track");w&&i.select(w.dataset.l),i.popup(_.clientX,_.clientY,[["\u91CD\u547D\u540D",()=>i.act("rename")],["\u590D\u5236\u56FE\u5C42",()=>i.act("duplicate")],["\u9884\u5408\u6210\u2026",()=>i.act("precomp")],["\u5220\u9664",()=>i.act("delete")]])}},r.ondragstart=_=>{c=_.target.closest(".track")?.dataset.l,_.dataTransfer.setData("text/plain",c||"")},r.ondragover=_=>_.preventDefault(),r.ondrop=_=>{_.preventDefault();let T=_.target.closest(".track")?.dataset.l;!T||!c||T===c||(i.edit(()=>{let w=i.c.layers,C=w.findIndex(D=>D.id===c),I=w.findIndex(D=>D.id===T);C>=0&&I>=0&&w.splice(I,0,w.splice(C,1)[0])}),c=null)},r.addEventListener("wheel",_=>{_.ctrlKey?(_.preventDefault(),M(i.zoomTime+(_.deltaY<0?.5:-.5))):_.shiftKey&&i.zoomTime>1&&(_.preventDefault(),i.timeOffset=be(p()+Math.sign(_.deltaY)*u()*.08,0,i.c.duration-u()),i.timeline())},{passive:!1});function E(_,T,w){if(o==="value")return i.v(_,T,w);let C=.002,I=be(w-C,0,i.c.duration),D=be(w+C,0,i.c.duration);if(["x","y","z"].includes(T)){let z=j=>new L(...["ax","ay","az"].map(ee=>i.v(_,ee,j))).applyMatrix4(Be(i.c,_,j));return z(D).distanceTo(z(I))/(D-I)}return(i.v(_,T,D)-i.v(_,T,I))/(D-I)}i.curve=(_=!1)=>{let T=i.l;if(!T){s.innerHTML='<div class="empty">\u9009\u62E9\u4E00\u4E2A\u5E26\u5C5E\u6027\u7684\u56FE\u5C42\u4EE5\u7F16\u8F91\u66F2\u7EBF</div>';return}let w=i.prop,C=s.clientWidth||600,I=Math.max(50,s.clientHeight-31),D=42,z=C-16,j=14,ee=I-19,$=Array.from({length:181},(B,Y)=>E(T,w,i.c.duration*Y/180));if(!_){let B=Math.min(...$),Y=Math.max(...$),F=(Y-B)*.16||10;l=[B-F,Y+F]}let[W,ie]=l,G=B=>D+(z-D)*B/i.c.duration,Z=B=>ee-(ee-j)*(B-W)/(ie-W),te=$.map((B,Y)=>(Y?"L":"M")+G(Y*i.c.duration/180).toFixed(2)+" "+Z(B).toFixed(2)).join(" "),oe="";for(let B=0;B<=4;B++){let Y=j+(ee-j)*B/4;oe+='<path d="M'+D+" "+Y+"H"+z+'" stroke="#383c41"/><text x="4" y="'+(Y+3)+'">'+(ie-(ie-W)*B/4).toFixed(1)+"</text>"}for(let B=0;B<=10;B++){let Y=D+(z-D)*B/10;oe+='<path d="M'+Y+" "+j+"V"+ee+'" stroke="#2d3034"/><text x="'+(Y-3)+'" y="'+(I-4)+'">'+(i.c.duration*B/10).toFixed(1)+"</text>"}let N=T.keys[w]||[],R=N.map((B,Y)=>{let F=G(B.t),k=Z(E(T,w,B.t)),P="",H=N[Y+1];if(o==="value"&&H&&(i.keySel.has(B.id)||i.keySel.has(H.id)))for(let V of["a","b"]){let ne=V==="a",q=G(B.t+(H.t-B.t)*(ne?B.h1:H.h2)),re=Z(B.v+(H.v-B.v)*(ne?B.v1:H.v2));P+='<line x1="'+(ne?F:G(H.t))+'" y1="'+(ne?k:Z(H.v))+'" x2="'+q+'" y2="'+re+'" stroke="#d2ae90"/><circle cx="'+q+'" cy="'+re+'" r="4" fill="#dac2a9" data-h="'+B.id+'" data-side="'+V+'"/>'}if(o==="speed"&&H&&(i.keySel.has(B.id)||i.keySel.has(H.id)))for(let V of["a","b"]){let ne=B.t+(H.t-B.t)*(V==="a"?.12:.88),q=G(ne),re=Z(E(T,w,ne));P+='<circle cx="'+q+'" cy="'+re+'" r="4" fill="#cab69e" data-sh="'+B.id+'" data-side="'+V+'"/>'}return P+'<rect x="'+(F-3.5)+'" y="'+(k-3.5)+'" width="7" height="7" transform="rotate(45 '+F+" "+k+')" fill="'+(i.keySel.has(B.id)?"#fff0da":"#f3985f")+'" data-gk="'+B.id+'"/>'}).join("");s.innerHTML='<div class="viewbar"><select id="curveProp">'+Object.keys(T.props).filter(B=>si[B]||T.keys[B]||T.expr[B]).map(B=>'<option value="'+B+'" '+(B===w?"selected":"")+">"+n(si[B]||B)+"</option>").join("")+'</select><button data-mode="value" class="'+(o==="value"?"on":"")+'">\u503C\u66F2\u7EBF</button><button data-mode="speed" class="'+(o==="speed"?"on":"")+'">\u901F\u5EA6\u66F2\u7EBF</button><span class="push">'+n(T.name)+'</span><button data-gadd>\uFF0B \u5173\u952E\u5E27</button></div><svg id="curveSvg" viewBox="0 0 '+C+" "+I+'" style="font:9px Consolas,monospace;fill:#90959b">'+oe+'<path d="'+te+" L"+z+" "+ee+"H"+D+'Z" fill="#dc895111"/><path d="'+te+'" fill="none" stroke="#f39b60" stroke-width="2"/>'+R+'<line id="curveTime" x1="'+G(i.t)+'" x2="'+G(i.t)+'" y1="0" y2="'+ee+'" stroke="#fba16d" stroke-dasharray="3 3"/></svg>',s.querySelector("#curveProp").onchange=B=>{i.prop=B.target.value,i.curve()}},s.onclick=_=>{let T=_.target.closest("button");T&&(T.dataset.mode&&(o=T.dataset.mode,i.curve()),T.hasAttribute("data-gadd")&&i.l&&i.edit(()=>{let w=i.l,C=i.prop,I=w.keys[C]??=[],D=i.v(w,C);w.keys[C]=I.filter(z=>Math.abs(z.t-i.t)>.001).concat(Ai(i.t,D)).sort((z,j)=>z.t-j.t)}))},s.onpointerdown=_=>{let T=_.target.closest("svg");if(!T||!i.l)return;let w=T.getBoundingClientRect(),C=w.width-58,I=w.height-33,D=te=>be((te-w.left-42)/C)*i.c.duration,z=te=>l[0]+(w.bottom-19-te)/I*(l[1]-l[0]),j=_.target.dataset.gk||_.target.dataset.h||_.target.dataset.sh,ee=i.l.keys[i.prop]||[],$=ee.find(te=>te.id===j);if(!$){i.scrub(g(D(_.clientX))),S(_,te=>i.scrub(g(D(te.clientX))));return}if(i.l.locked)return;let W=_.target.dataset.sh,ie=_.target.dataset.h,G=_.target.dataset.side,Z=ee[ee.indexOf($)+1];i.begin(),_.shiftKey||i.keySel.clear(),i.keySel.add($.id),i.curve(!0),S(_,te=>{if(W&&Z){let oe=Z.t-$.t,N=Z.v-$.v;if(["x","y","z"].includes(i.prop)){let B=0,Y=null;for(let F=0;F<=28;F++){let k=$.t+oe*F/28,P=new L(...["ax","ay","az"].map(H=>i.v(i.l,H,k))).applyMatrix4(Be(i.c,i.l,k));Y&&(B+=P.distanceTo(Y)),Y=P}N=B}let R=z(te.clientY)*oe/(N||1);G==="a"?($.out="bezier",$.v1=R*$.h1):(Z.in="bezier",Z.v2=1-R*(1-Z.h2))}else if(ie&&Z){let oe=be((D(te.clientX)-$.t)/(Z.t-$.t||1)),N=(z(te.clientY)-$.v)/(Z.v-$.v||1);G==="a"?($.h1=oe,$.v1=N,$.out="bezier"):(Z.h2=oe,Z.v2=N,Z.in="bezier")}else $.t=g(D(te.clientX)),o==="value"&&($.v=z(te.clientY)),ee.sort((oe,N)=>oe.t-N.t);i.preview.invalidate(),i.draw(),i.curve(!0)},()=>i.refresh(!0))},cd(i)}function ud(i){let e=i.$("#handles"),t=null,n=null,r=(u,p,m,v,g="",f=!1)=>f?'<rect x="'+(u-m)+'" y="'+(p-m)+'" width="'+2*m+'" height="'+2*m+'" fill="'+v+'" stroke="#182023" stroke-width="1" '+g+"/>":'<circle cx="'+u+'" cy="'+p+'" r="'+m+'" fill="'+v+'" stroke="#192023" stroke-width="1" '+g+"/>",s=u=>{let p=e.getBoundingClientRect();return[(u.clientX-p.left)/p.width,(u.clientY-p.top)/p.height]},a=(u,p,m=0)=>i.preview.screenLocal(i.c,u,i.t,...s(p),m),o=(u,p,m)=>{let v=i.preview.projectPoint(i.c,u,p,m),g=e.getBoundingClientRect();return[v[0]*g.width,v[1]*g.height]},l=(u,p,m,v="")=>'<line x1="'+u[0]+'" y1="'+u[1]+'" x2="'+p[0]+'" y2="'+p[1]+'" stroke="'+m+'" stroke-width="1" stroke-dasharray="'+v+'"/>';function c(u,p){if(u.paths=qe(p),u.pathKeys?.length){let m=u.pathKeys.find(v=>Math.abs(v.t-i.t)<.001);m?m.paths=qe(p):u.pathKeys.push({t:i.t,paths:qe(p)}),u.pathKeys.sort((v,g)=>v.t-g.t)}}i.startPath=u=>{t={l:u.id,index:(u.paths||[]).length},n=null},i.editMask=u=>{n=u.id,i.guide=!0,i.changeTool("move"),i.notify("\u62D6\u52A8\u753B\u5E03\u4E0A\u7684\u8499\u7248\u9876\u70B9")},i.finishPath=()=>{t&&(t=null,i.changeTool("pointer"),i.refresh(!0))},i.handles=()=>{let u=i.c,p=i.l,m=e.getBoundingClientRect(),v=m.width,g=m.height,f="";if(!(v<2||!i.preview.current)){if(e.setAttribute("viewBox","0 0 "+v+" "+g),i.grid)for(let y=1;y<10;y++)f+=l([y*v/10,0],[y*v/10,g],"#ddd5","2 5")+l([0,y*g/10],[v,y*g/10],"#ddd5","2 5");if(p&&i.guide&&!i.exp){let y=o(p,i.t,[i.v(p,"ax"),i.v(p,"ay"),i.v(p,"az")]),x=i.preview.engine(u).objects.get(p.id);if(x&&["shape","text","solid","comp"].includes(p.type)){let b;if(x.geometry?.attributes.position)x.geometry.computeBoundingBox(),b=x.geometry.boundingBox;else if(x.isGroup){let S=i.v(p,"width")/2,E=i.v(p,"height")/2;b=new Vt(new L(-S,-E,0),new L(S,E,i.v(p,"depth")))}if(b&&!b.isEmpty()){let{min:S,max:E}=b,_=E.z,T=[[S.x,S.y,_],[E.x,S.y,_],[E.x,E.y,_],[S.x,E.y,_]].map(j=>o(p,i.t,j));f+='<polygon points="'+T.map(j=>j.join(",")).join(" ")+'" fill="none" stroke="#ebb186" stroke-width=".9" stroke-dasharray="5 3"/>'+T.map(j=>r(...j,2.8,"#f5b483",'data-handle="scale"',!0)).join("");let w=[(T[2][0]+T[3][0])/2,(T[2][1]+T[3][1])/2],C=w[0]-y[0],I=w[1]-y[1],D=Math.hypot(C,I)||1,z=[w[0]+C/D*16,w[1]+I/D*16];f+=l(w,z,"#f5b483")+r(...z,3.2,"#eeb185",'data-handle="rotate"')}}if(f+=l([y[0]-7,y[1]],[y[0]+7,y[1]],"#ede0cb")+l([y[0],y[1]-7],[y[0],y[1]+7],"#ede0cb")+r(...y,3,"#e49a65",'data-handle="anchor"'),p.type==="field"){let b=i.v(p,"radius"),S=Array.from({length:64},(E,_)=>o(p,i.t,[Math.cos(_*Math.PI/32)*b,Math.sin(_*Math.PI/32)*b,0]));f+='<polygon points="'+S.map(E=>E.join(",")).join(" ")+'" fill="#b399d714" stroke="#b399d7" stroke-dasharray="4 3"/>'}for(let b of u.layers.filter(S=>S.visible&&["light","camera","field"].includes(S.type))){let S=o(b,i.t,[0,0,0]);S.every(Number.isFinite)&&S[0]>0&&S[0]<v&&S[1]>0&&S[1]<g&&(f+=r(...S,4,b.color,'data-object="'+b.id+'"')+'<text x="'+(S[0]+7)+'" y="'+(S[1]-4)+'" fill="'+b.color+'">'+i.esc(b.name)+"</text>")}let M=[...new Set([...p.keys.x||[],...p.keys.y||[],...p.keys.z||[]].map(b=>b.t))].sort((b,S)=>b-S);if(M.length){let b=[],S=[i.v(p,"ax"),i.v(p,"ay"),i.v(p,"az")];for(let E=0;E<=80;E++){let _=M[0]+(M.at(-1)-M[0])*E/80;b.push(o(p,_,S))}f+='<polyline points="'+b.map(E=>E.join(",")).join(" ")+'" stroke="#e2b38b" fill="none"/>';for(let E of M){let _=o(p,E,S);f+=r(..._,4,"#eac099",'data-move-time="'+E+'"',!0);let T=p.keys.x?.find(w=>Math.abs(w.t-E)<.001);if(T?.spatial)for(let w of["sin","sout"]){let C=T[w]||[0,0],I=u.layers.find(z=>z.id===p.parent),D=o(I,E,[i.v(p,"x",E)+C[0],i.v(p,"y",E)+C[1],i.v(p,"z",E)]);f+=l(_,D,"#96b9d0")+r(...D,3,"#91bdde",'data-tangent="'+E+":"+w+'"')}}}for(let b of p.pins||[]){let S=o(p,i.t,[b.x+i.v(p,b.id+"x"),b.y+i.v(p,b.id+"y"),i.v(p,"depth")]);f+=r(...S,4,"#b9e6a9",'data-pin="'+b.id+'"')}p.shape==="path"&&At(p,i.t).forEach((b,S)=>b.forEach((E,_)=>{let T=o(p,i.t,[E[0],E[1],.1]);f+=r(...T,3.3,"#a7d8ba",'data-pt="'+S+":"+_+'"',!0);for(let w of[2,4]){if(!E[w]&&!E[w+1])continue;let C=o(p,i.t,[E[0]+E[w],E[1]+E[w+1],.1]);f+=l(T,C,"#8db3a2")+r(...C,2.7,"#adcbc0",'data-pt="'+S+":"+_+":"+w+'"')}}));let A=p.masks.find(b=>b.id===n);if(A){let b=(At({paths:[A.points],pathKeys:A.pathKeys},i.t)[0]||[]).map(S=>o(p,i.t,[S[0]+i.v(p,A.id+"x"),S[1]+i.v(p,A.id+"y"),0]));f+='<polygon points="'+b.map(S=>S.join(",")).join(" ")+'" fill="none" stroke="#b9a8e8"/>'+b.map((S,E)=>r(...S,4,"#b9a8e8",'data-maskpt="'+E+'"')).join("")}}e.innerHTML=f}};function h(u,p,m){let v=f=>p(f),g=f=>{window.removeEventListener("pointermove",v),window.removeEventListener("pointerup",g),m?.(f)};window.addEventListener("pointermove",v),window.addEventListener("pointerup",g)}function d(){i.preview.invalidate(),i.draw()}e.onpointerdown=u=>{if(u.button!==0||i.exp)return;let p=u.target.dataset,m=i.l,v=i.c,g=i.t,f=(W,ie,G,Z=i.t)=>Wt(W,ie,Z,G);if(p.object){i.select(p.object);return}if(i.tool==="pen"){if(p.pt&&t&&p.pt.split(":")[1]==="0"){i.finishPath();return}if((!t||m?.id!==t.l)&&((!m||m.type!=="shape"||m.shape!=="path")&&(m=i.add("shape",{shape:"path",paths:[],closed:!0,props:{stroke:3}}),i.tool="pen"),i.startPath(m)),m.locked)return;let W=a(m,u),ie=t.index;i.begin();let G=qe(At(m,g));G[ie]??=[],G[ie].push([W[0],W[1],0,0,0,0]);let Z=G[ie].at(-1);c(m,G),i.guide=!0,d(),h(u,te=>{let oe=a(m,te);Z[4]=oe[0]-W[0],Z[5]=oe[1]-W[1],Z[2]=-Z[4],Z[3]=-Z[5],c(m,G),d()},()=>i.refresh(!0));return}if(p.pt){let[W,ie,G]=p.pt.split(":").map(Number);if(!m||m.locked)return;i.begin();let Z=qe(At(m,g)),te=Z[W][ie];h(u,oe=>{let N=a(m,oe);G?(te[G]=N[0]-te[0],te[G+1]=N[1]-te[1]):oe.altKey?(te[4]=N[0]-te[0],te[5]=N[1]-te[1],te[2]=-te[4],te[3]=-te[5]):(te[0]=N[0],te[1]=N[1]),c(m,Z),d()},()=>i.refresh(!0));return}if(p.maskpt!=null){let W=m.masks.find(ie=>ie.id===n);if(!W||m.locked)return;i.begin(),h(u,ie=>{let G=a(m,ie);if(W.points[+p.maskpt]=[G[0]-i.v(m,W.id+"x"),G[1]-i.v(m,W.id+"y")],W.pathKeys?.length){let Z=W.pathKeys.find(te=>Math.abs(te.t-i.t)<.001);Z?Z.paths=[qe(W.points)]:(W.pathKeys.push({t:i.t,paths:[qe(W.points)]}),W.pathKeys.sort((te,oe)=>te.t-oe.t))}d()},()=>i.refresh(!0));return}if(p.pin&&m&&!m.locked){let W=m.pins.find(ie=>ie.id===p.pin);i.begin(),h(u,ie=>{let G=a(m,ie,i.v(m,"depth"));f(m,W.id+"x",G[0]-W.x),f(m,W.id+"y",G[1]-W.y),d()},()=>i.refresh(!0));return}if(p.moveTime||p.tangent){if(m.locked)return;let[W,ie]=(p.tangent||p.moveTime).split(":"),G=+W,Z=v.layers.find(te=>te.id===m.parent);i.begin(),h(u,te=>{let oe=i.preview.screenLocal(v,Z,G,...s(te),i.v(m,"z",G));if(ie){let N=oe[0]-i.v(m,"x",G),R=oe[1]-i.v(m,"y",G);for(let B of["x","y"]){let Y=m.keys[B]?.find(F=>Math.abs(F.t-G)<.001);Y&&(Y.spatial=!0,Y[ie]=[N,R])}}else f(m,"x",oe[0],G),f(m,"y",oe[1],G);d()},()=>i.refresh(!0));return}let y=i.preview.pick(v,g,...s(u)),x=p.handle||i.tool;if(!p.handle&&(x==="pointer"||!m)){if(!y){i.select([]);return}(y!==m?.id||u.shiftKey)&&(i.select(u.shiftKey?[y,...i.selected.filter(W=>W!==y)]:y),m=i.l)}if(!m||m.locked)return;if(i.guide=!0,i.handles(),x==="pin"){let W=a(m,u,i.v(m,"depth"));i.edit(()=>{let ie={id:lt(),x:W[0],y:W[1],radius:80};m.pins.push(ie);for(let[G,Z]of[["x",0],["y",0],["r",0],["s",100]])m.props[ie.id+G]=Z});return}let M=Be(v,m,g),A=v.layers.find(W=>W.id===m.parent),b=A?Be(v,A,g):new fe;m.basis&&b.multiply(new fe().fromArray(m.basis));let S=b.clone().invert(),E=new L(i.v(m,"ax"),i.v(m,"ay"),i.v(m,"az")).applyMatrix4(M),_=i.preview.screenLocal(v,null,g,...s(u),E.z),T=o(m,g,[i.v(m,"ax"),i.v(m,"ay"),i.v(m,"az")]),w=e.getBoundingClientRect(),C=w.x+T[0],I=w.y+T[1],D=Math.atan2(u.clientY-I,u.clientX-C),z=Math.max(2,Math.hypot(u.clientX-C,u.clientY-I)),j=Object.fromEntries(["x","y","z","ax","ay","az","sx","sy","sz","rz"].map(W=>[W,i.v(m,W)])),ee=a(m,u,j.az);i.begin();let $=i.selected.filter(W=>W!==m.id).map(W=>v.layers.find(ie=>ie.id===W)).filter(W=>W&&!W.locked).map(W=>[W,i.v(W,"x"),i.v(W,"y")]);h(u,W=>{let ie=i.preview.screenLocal(v,null,g,...s(W),E.z);if(x==="rotate")f(m,"rz",j.rz-(Math.atan2(W.clientY-I,W.clientX-C)-D)*180/Math.PI);else if(x==="scale"){let G=Math.hypot(W.clientX-C,W.clientY-I)/z;for(let Z of["sx","sy","sz"])f(m,Z,j[Z]*G)}else if(x==="anchor"){let G=new L(...ie).sub(new L(..._)),Z=M.clone().invert(),te=E.clone().add(G).applyMatrix4(Z);["ax","ay","az"].forEach((N,R)=>f(m,N,te.toArray()[R]));let oe=E.clone().add(G).applyMatrix4(S);["x","y","z"].forEach((N,R)=>f(m,N,oe.toArray()[R]))}else{let G=new L(..._).applyMatrix4(S),Z=new L(...ie).applyMatrix4(S).sub(G);["x","y","z"].forEach((te,oe)=>f(m,te,j[te]+Z.toArray()[oe]));for(let[te,oe,N]of $)f(te,"x",oe+Z.x),f(te,"y",N+Z.y)}d()},()=>i.refresh(!0))},e.ondblclick=()=>i.finishPath(),e.oncontextmenu=u=>{u.preventDefault();let p=i.l,m=u.target.dataset;if(m.pt&&p&&!p.locked){let[g,f]=m.pt.split(":").map(Number),y=x=>i.edit(()=>{let M=qe(At(p,i.t)),A=M[g],b=A[f],S=A[(f-1+A.length)%A.length],E=A[(f+1)%A.length];if(x==="remove")A.length>2&&A.splice(f,1);else{let _=x==="smooth"?(E[0]-S[0])/6:0,T=x==="smooth"?(E[1]-S[1])/6:0;b.splice(2,4,-_,-T,_,T)}c(p,M)});i.popup(u.clientX,u.clientY,[["\u5E73\u6ED1\u5207\u7EBF",()=>y("smooth")],["\u8F6C\u6362\u4E3A\u5C16\u89D2",()=>y("corner")],["\u79FB\u9664\u8DEF\u5F84\u8282\u70B9",()=>y("remove")]]);return}let v=p?.masks.find(g=>g.id===n);if(v&&!p.locked&&i.guide){let g=a(p,u),f=[g[0]-i.v(p,v.id+"x"),g[1]-i.v(p,v.id+"y")],y=x=>i.edit(()=>{let M=qe(At({paths:[v.points],pathKeys:v.pathKeys},i.t)[0]);if(x)M.length>3&&M.splice(+m.maskpt,1);else{let A=M.map((b,S)=>{let E=M[(S+1)%M.length],_=E[0]-b[0],T=E[1]-b[1],w=be(((f[0]-b[0])*_+(f[1]-b[1])*T)/(_*_+T*T||1));return Math.hypot(f[0]-b[0]-_*w,f[1]-b[1]-T*w)});M.splice(A.indexOf(Math.min(...A))+1,0,f)}v.points=M,v.pathKeys?.length&&(v.pathKeys=v.pathKeys.filter(A=>Math.abs(A.t-i.t)>.001).concat({t:i.t,paths:[qe(M)]}).sort((A,b)=>A.t-b.t))});i.popup(u.clientX,u.clientY,[["\u63D2\u5165\u8499\u7248\u9876\u70B9",()=>y(!1)],...m.maskpt!=null?[["\u5220\u9664\u8499\u7248\u9876\u70B9",()=>y(!0)]]:[],["\u5B8C\u6210\u8499\u7248\u7F16\u8F91",()=>{n=null,i.handles()}]]);return}i.popup(u.clientX,u.clientY,[["\u8F85\u52A9\u7EBF\u4E0E\u63A7\u5236\u67C4",()=>i.act("guides")],["\u5207\u6362\u7F51\u683C",()=>i.act("grid")],["\u5B8C\u6210\u8DEF\u5F84",()=>i.finishPath()],["\u5408\u6210\u8BBE\u7F6E\u2026",()=>i.act("compSettings")]])}}var Te=i=>document.querySelector(i),ai=i=>String(i??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;"),O={p:Wr(),t:10.97,selected:[],tab:"timeline",ins:"props",tool:"pointer",guide:!1,grid:!1,snap:!0,loop:!0,zoom:1,zoomTime:1,play:!1,poster:!0,exp:!1,prop:"depth",keySel:new Set,expanded:new Set,dirty:!1,$:Te,ic:Dt,esc:ai,get c(){return zu(this.p)},get l(){return this.c.layers.find(i=>i.id===this.selected[0])},v(i,e,t=this.t){return Me(this.c,i,e,t)},notify:qi,begin:zc,edit:Xt,refresh:oi,draw:wn,tick:Wc,scrub:Sd,popup:Da,dialog:dr,select:Fa,act:Md,add:kc,chooseTab:ur,changeTool:bn,closePopup:Ba,step:Zr,propChange:Mm,reparent:vd},jt=new Aa,hr=[],Nc=[],Ia={comp:!0,source:!1,audio:!1},St,Oc=0,Pa=0,La=0,dd;O.selected=[O.c.layers.find(i=>i.nodes.length).id];O.synth=jt;function qi(i){Te("#toast").textContent=i,Te("#toast").classList.add("show"),clearTimeout(dd),dd=setTimeout(()=>Te("#toast").classList.remove("show"),2100)}function md(){return JSON.stringify({project:O.p,selected:O.selected,time:O.t,prop:O.prop,tab:O.tab})}function zc(){if(O.exp)return;let i=md();hr.at(-1)!==i&&hr.push(i),hr.length>80&&hr.shift(),Nc.length=0,O.dirty=!0}function Xt(i){zc(),i(),oi(!0)}function Mm(i,e,t){if(!(!i||i.locked)){if(Wt(i,e,O.t,t),O.selected.includes(i.id))for(let n of O.c.layers)n!==i&&O.selected.includes(n.id)&&!n.locked&&(n.type===i.type||["x","y","z","rx","ry","rz","sx","sy","sz","opacity"].includes(e))&&Wt(n,e,O.t,t);O.prop=e}}function Fa(i){O.selected=(Array.isArray(i)?i:[i]).filter(t=>O.c.layers.some(n=>n.id===t)),O.keySel.clear();let e=O.l;e&&!(O.prop in e.props)&&(O.prop="x"),oi(!1,!1)}function Ua(i){let e=i?Nc:hr,t=i?hr:Nc;if(!e.length)return;Yi(),t.push(md());let n=JSON.parse(e.pop());O.p=n.project,O.selected=n.selected.filter(r=>O.c.layers.some(s=>s.id===r)),O.t=be(n.time,0,O.c.duration),O.prop=n.prop,O.keySel.clear(),O.dirty=!0,oi(!0),ur(n.tab),qi(i?"\u5DF2\u91CD\u505A":"\u5DF2\u64A4\u9500")}function Ba(){Te("#popup").hidden=!0}function Da(i,e,t){let n=Te("#popup");n.innerHTML=t.map((r,s)=>r?'<button data-idx="'+s+'">'+(r[2]?Dt(r[2]):"")+ai(r[0])+(r[3]?"<small>"+ai(r[3])+"</small>":"")+"</button>":"<hr>").join(""),n.hidden=!1,n.style.left=Math.min(i,innerWidth-n.offsetWidth-6)+"px",n.style.top=Math.max(4,Math.min(e,innerHeight-n.offsetHeight-5))+"px",n.onclick=r=>{let s=r.target.closest("[data-idx]");s&&(Ba(),t[+s.dataset.idx][1]())}}function dr(i,e,t,n="\u786E\u5B9A"){Yi();let r=Te("#modal");r.innerHTML='<form class="dialog"><h3>'+ai(i)+"</h3>"+e+'<div class="dlgactions"><button type="button" data-cancel>\u53D6\u6D88</button><button class="primary">'+n+"</button></div></form>",r.hidden=!1,r.querySelector("[data-cancel]").onclick=()=>r.hidden=!0,r.querySelector("form").onsubmit=s=>{s.preventDefault();let a=Object.fromEntries(new FormData(s.target));try{t(a)!==!1&&(r.hidden=!0)}catch(o){qi(o.message)}},setTimeout(()=>r.querySelector("input:not([type=checkbox]),textarea,select")?.focus(),20)}function Nt(i,e,t,n="text",r=""){return"<label>"+i+'<input name="'+e+'" type="'+n+'" value="'+ai(t)+'" '+r+"></label>"}function Na(i=!1){let e=i?ma("\u5408\u6210 "+String(O.p.comps.length+1).padStart(2,"0")):O.c;dr(i?"\u65B0\u5EFA\u5408\u6210":"\u5408\u6210\u8BBE\u7F6E",Nt("\u5408\u6210\u540D\u79F0","name",e.name)+Nt("\u5BBD\u5EA6\uFF08\u50CF\u7D20\uFF09","w",e.w,"number",'min="16" max="16000"')+Nt("\u9AD8\u5EA6\uFF08\u50CF\u7D20\uFF09","h",e.h,"number",'min="16" max="16000"')+Nt("\u5E27\u7387","fps",e.fps,"number",'min="1" max="240"')+Nt("\u65F6\u957F\uFF08\u79D2\uFF09","duration",e.duration,"number",'min=".1" step="any"')+Nt("\u5DE5\u4F5C\u533A\u8D77\u70B9","ws",e.ws,"number",'min="0" step="any"')+Nt("\u5DE5\u4F5C\u533A\u7EC8\u70B9","we",e.we,"number",'min=".1" step="any"')+Nt("\u80CC\u666F\u989C\u8272","bg",e.bg,"color")+'<label>\u900F\u660E\u80CC\u666F<input type="checkbox" name="alpha" '+(e.transparent?"checked":"")+'></label><label>\u5408\u6210\u8FD0\u52A8\u6A21\u7CCA<input type="checkbox" name="motion" '+(e.motion?"checked":"")+"></label>"+Nt("\u5FEB\u95E8\u89D2\u5EA6","shutter",e.shutter,"number")+Nt("\u5FEB\u95E8\u76F8\u4F4D","phase",e.phase,"number")+"<details><summary>\u753B\u5E45\u9898\u7B7E\u4E0E\u7AE0\u8282</summary>"+Nt("\u9898\u7B7E","titleCard",e.titleCard||"")+'<textarea name="chapters" placeholder="\u79D2\u6570 | \u7AE0\u8282 | \u82F1\u6587">'+ai((e.chapters||[]).map(t=>[t.t,t.name,t.en].join(" | ")).join(`
`))+"</textarea></details>",t=>Xt(()=>{for(let n of["w","h","fps","duration","ws","we","shutter","phase"])e[n]=+t[n];e.we=be(e.we,.01,e.duration),e.ws=be(e.ws,0,e.we-.01),e.name=t.name,e.titleCard=t.titleCard,e.chapters=t.chapters.split(/\n/).filter(Boolean).map(n=>n.split("|").map(r=>r.trim())).filter(n=>n.length>=2&&isFinite(+n[0])).map(n=>({t:+n[0],name:n[1],en:n[2]||""})).sort((n,r)=>n.t-r.t),e.bg=t.bg,e.transparent=!!t.alpha,e.motion=!!t.motion,i&&(O.p.comps.push(e),O.p.active=e.id,O.selected=[],O.t=0),O.t=be(O.t,0,e.duration)}))}function Fc(i){O.dirty?dr(i?"\u91CD\u65B0\u8F7D\u5165\u793A\u4F8B":"\u65B0\u5EFA\u7A7A\u5DE5\u7A0B","<p>\u5F53\u524D\u5DE5\u7A0B\u53EF\u901A\u8FC7\u64A4\u9500\u6062\u590D\u3002</p>",()=>Bc(i?Wr():_c(),i),"\u7EE7\u7EED"):Bc(i?Wr():_c(),i)}function Bc(i,e=!1){Yi(),zc(),O.p=i,O.poster=e,O.t=e?10.97:i.view?.time||0,O.keySel.clear(),O.selected=[(O.c.layers.find(t=>t.nodes?.length)||O.c.layers[0])?.id].filter(Boolean),i.view?.selection&&(O.selected=i.view.selection.filter(t=>O.c.layers.some(n=>n.id===t))),O.dirty=!1,O.zoomTime=1,oi(!0),ur(i.view?.tab||"timeline")}function za(){let i=document.createElement("a"),e=URL.createObjectURL(new Blob([JSON.stringify({...O.p,view:{time:O.t,selection:O.selected,tab:O.tab}},null,2)],{type:"application/json"}));i.href=e,i.download=O.p.name+".forge.json",i.click(),setTimeout(()=>URL.revokeObjectURL(e),1e3),O.dirty=!1,Sn(),qi("\u5DE5\u7A0B\u5DF2\u4FDD\u5B58")}Te("#openInput").onchange=async i=>{let e=i.target.files[0];if(e){try{let t=JSON.parse(await e.text());if(!t.comps?.length||!t.comps.every(n=>Array.isArray(n.layers)))throw Error("\u7F3A\u5C11\u5408\u6210\u6570\u636E");for(let n of t.comps)n.layers=n.layers.map(r=>mt(r.type,r.name,r));Bc(t),qi("\u5DF2\u6253\u5F00 "+t.name)}catch(t){qi("\u6253\u5F00\u5931\u8D25 \xB7 "+t.message)}i.target.value=""}};function kc(i,e={}){O.poster=!1;let t=O.c,n=mt(i,yn[i]+" "+String(1+t.layers.filter(r=>r.type===i).length).padStart(2,"0"),{end:t.duration,...e});if(i==="text"&&Object.assign(n,{text:"\u706B",props:{...n.props,size:200,heat:0,metal:.1}}),i==="shape"&&(n.props.metal=.06,n.props.rough=.8),i==="light"&&(n.lightType="point",Object.assign(n.props,{x:-180,y:100,z:350,power:3})),i==="camera"&&Object.assign(n.props,{x:0,y:-110,z:Math.round(t.h/2/Math.tan(16*Math.PI/180)),targetZ:0}),i==="particles"&&(n.source=O.l?.id||"",n.secondary=!1),i==="field"&&(n.fieldType="radial"),i==="solid"&&O.l&&["shape","text"].includes(O.l.type)){n.source=O.l.id;let r=ji(n,"source",16,28),s=ji(n,"extrude",198,28),a=ji(n,"output",380,28);r.source=n.source,s.inputs.geo=r.id,a.inputs.geo=s.id}if(i==="comp"&&!e.ref){let r=O.p.comps.filter(s=>s!==t&&!gd(s,t.id));if(!r.length){qi("\u5148\u5728\u9879\u76EE\u8D44\u6E90\u4E2D\u65B0\u5EFA\u53E6\u4E00\u4E2A\u5408\u6210");return}n.ref=r[0].id}return Xt(()=>{t.layers.unshift(n),O.selected=[n.id],O.keySel.clear(),i==="shape"&&e.shape==="path"&&(O.tool="pen")}),n}function gd(i,e,t=[]){return!i||t.includes(i.id)?!1:i.id===e||i.layers.some(n=>n.ref&&gd(O.p.comps.find(r=>r.id===n.ref),e,[...t,i.id]))}function Vc(){O.l&&Xt(()=>{let i=new Map(O.selected.map(t=>[t,lt()])),e=[];for(let t of O.c.layers){if(i.has(t.id)){let n=qe(t);n.id=i.get(t.id),n.name+=" \u526F\u672C";for(let r of Object.values(n.keys))for(let s of r)s.id=lt();for(let r of["parent","source","collider","field","matte"])i.has(n[r])&&(n[r]=i.get(n[r]));for(let r of n.nodes)i.has(r.source)&&(r.source=i.get(r.source));e.push(n)}e.push(t)}O.c.layers=e,O.selected=[...i.values()]})}function Oa(){if(O.keySel.size){O.removeKeys();return}O.selected.length&&Xt(()=>{let i=O.selected.filter(e=>!O.c.layers.find(t=>t.id===e)?.locked);for(let e of O.c.layers)i.includes(e.parent)&&vd(e,"");O.c.layers=O.c.layers.filter(e=>!i.includes(e.id)),O.selected=[]})}function vd(i,e){let t=O.c,n=t.layers.find(h=>h.id===e),r=n;for(;r;){if(r===i){qi("\u7236\u7EA7\u4E0D\u80FD\u5F62\u6210\u5FAA\u73AF");return}r=t.layers.find(h=>h.id===r.parent)}let s=Be(t,i,O.t),a=n?Be(t,n,O.t):new fe;i.parent=e;let o=i.basis;i.basis=null;let l=Be(t,i,O.t),c=a.clone().invert().multiply(l);i.basis=a.invert().multiply(s).multiply(c.invert()).toArray()}function ka(){let i=O.c,e=i.layers.filter(t=>O.selected.includes(t.id)&&!t.locked);e.length&&dr("\u9884\u5408\u6210\u6240\u9009\u56FE\u5C42",Nt("\u5408\u6210\u540D\u79F0","name","\u9884\u5408\u6210 "+String(O.p.comps.length).padStart(2,"0")),t=>Xt(()=>{let n={...qe(i),id:lt(),name:t.name,layers:[],transparent:!0},r=new Set(e.map(l=>l.id)),s=mt("comp",t.name,{ref:n.id,end:i.duration,screenSpace:!0,collapse:!0}),a=Math.min(...e.map(l=>i.layers.indexOf(l)));n.layers=i.layers.map(l=>{let c=qe(l);return c.helper=!r.has(l.id),c.helper&&!["light","camera","field"].includes(l.type)&&(c.visible=!1),c});let o=i.layers.filter(l=>!r.has(l.id));for(let l of e)if(o.some(c=>c.parent===l.id||c.source===l.id||c.field===l.id||c.collider===l.id)){let c=qe(l);c.visible=!1,c.proxy=!0,o.push(c)}o.splice(Math.min(a,o.length),0,s),i.layers=o,O.p.comps.push(n),O.selected=[s.id]}))}function pd(i){O.l&&Xt(()=>{let e=O.c.layers,t=e.indexOf(O.l),n=be(t+i,0,e.length-1);e.splice(n,0,e.splice(t,1)[0])})}function Hc(){if(!O.l)return;let i=O.l;dr("\u91CD\u547D\u540D\u56FE\u5C42",Nt("\u540D\u79F0","name",i.name),e=>Xt(()=>i.name=e.name))}function yd(){return Object.entries(yn).map(([i,e])=>[e,()=>kc(i),i])}function xd(){return[["\u91CD\u547D\u540D",Hc,"file","F2"],["\u590D\u5236\u56FE\u5C42",Vc,"layers","Ctrl D"],["\u5220\u9664\u56FE\u5C42",Oa,"trash","Del"],null,["\u4E0A\u79FB\u4E00\u5C42",()=>pd(-1)],["\u4E0B\u79FB\u4E00\u5C42",()=>pd(1)],["\u9884\u5408\u6210\u2026",ka,"comp","Ctrl \u21E7 C"],["\u5B9A\u4F4D\u6E90\u56FE\u5C42",()=>O.l?.source&&Fa(O.l.source),"link"]]}function _d(){return{\u6587\u4EF6:[["\u65B0\u5EFA\u7A7A\u5DE5\u7A0B",()=>Fc(!1),"file"],["\u6253\u5F00\u5DE5\u7A0B\u2026",()=>Te("#openInput").click(),"folder"],["\u4FDD\u5B58\u5DE5\u7A0B",za,"download","Ctrl S"],null,["\u8F7D\u5165\u953B\u5B57\u793A\u4F8B",()=>Fc(!0),"solid"]],\u7F16\u8F91:[["\u64A4\u9500",()=>Ua(!1),"undo","Ctrl Z"],["\u91CD\u505A",()=>Ua(!0),"redo","Ctrl \u21E7 Z"],null,["\u590D\u5236\u5173\u952E\u5E27",()=>O.copyKeys?.()],["\u7C98\u8D34\u5173\u952E\u5E27",()=>O.pasteKeys?.()],["\u7F13\u5165\u7F13\u51FA",()=>O.interpolate?.("bezier"),"curve","F9"]],\u56FE\u5C42:[...xd(),null,...yd()],\u5408\u6210:[["\u65B0\u5EFA\u5408\u6210\u2026",()=>Na(!0),"plus"],["\u5408\u6210\u8BBE\u7F6E\u2026",()=>Na(),"settings"],["\u9884\u5408\u6210\u2026",ka,"comp"],["\u8BBE\u7F6E\u5DE5\u4F5C\u533A\u8D77\u70B9",()=>Xt(()=>O.c.ws=Math.min(O.t,O.c.we-.01)),null,"B"],["\u8BBE\u7F6E\u5DE5\u4F5C\u533A\u7EC8\u70B9",()=>Xt(()=>O.c.we=Math.max(O.t,O.c.ws+.01)),null,"N"]]}}function bm(){dr("\u952E\u76D8\u5FEB\u6377\u952E",'<div class="helpkeys">'+[["\u64AD\u653E / \u6682\u505C","Space"],["\u9010\u5E27 / \u8DF3\u5173\u952E\u5E27","\u2190 \u2192 / J K"],["\u9009\u62E9 / \u65CB\u8F6C / \u7F29\u653E / \u951A\u70B9 / \u94A2\u7B14","V / R / S / Y / G"],["\u7F13\u5165\u7F13\u51FA","F9"],["\u590D\u5236 / \u7C98\u8D34\u5173\u952E\u5E27","Ctrl C / V"],["\u9884\u5408\u6210","Ctrl Shift C"],["\u64A4\u9500 / \u91CD\u505A","Ctrl Z / Shift Z"],["\u8BBE\u7F6E\u5DE5\u4F5C\u533A\u8D77\u6B62","B / N"],["\u591A\u9009\u56FE\u5C42 / \u5173\u952E\u5E27","Shift \u70B9\u51FB"],["\u6846\u9009\u5173\u952E\u5E27","\u5728\u8F68\u9053\u7A7A\u767D\u5904\u62D6\u52A8"],["\u62C9\u4F38\u6240\u9009\u5173\u952E\u5E27","Alt \u62D6\u52A8\u5173\u952E\u5E27"],["\u7F16\u8F91\u8DEF\u5F84\u5207\u7EBF","\u62D6\u52A8\u8DEF\u5F84\u8282\u70B9\u7684\u624B\u67C4"],["\u5B8C\u6210\u81EA\u7531\u8DEF\u5F84","\u53CC\u51FB / Enter"],["\u8282\u70B9\u63A5\u7EBF","\u4F9D\u6B21\u70B9\u51FB\u8F93\u51FA\u4E0E\u8F93\u5165\u7AEF\u53E3"],["\u65AD\u5F00\u8FDE\u63A5","\u70B9\u51FB\u5DF2\u6709\u8FDE\u63A5\u7684\u8F93\u5165\u7AEF\u53E3"],["\u8282\u70B9\u53C2\u6570\u5173\u952E\u5E27","\u53F3\u952E\u6570\u503C\u8F93\u5165\u6846"]].map(([i,e])=>"<label>"+i+"<code>"+e+"</code></label>").join("")+"</div>",()=>{},"\u5173\u95ED")}function Md(i,e){let t=e?.currentTarget?.getBoundingClientRect?.()||e?.target?.getBoundingClientRect?.()||{left:80,bottom:60};({newComp:()=>Na(!0),addMenu:()=>Da(t.left,t.bottom,yd()),layerMenu:()=>Da(t.left,t.bottom,xd()),help:bm,guides:()=>{O.guide=!O.guide,oi(!1,!1)},grid:()=>{O.grid=!O.grid,oi(!1,!1)},maximize:()=>{document.body.classList.toggle("max"),Kr()},loop:()=>{O.loop=!O.loop,Sn()},mute:()=>{jt.muted=!jt.muted,jt.stop(),Sn()},play:wd,prev:()=>Zr(-1),next:()=>Zr(1),snap:()=>{O.snap=!O.snap,O.timeline()},precomp:ka,delete:Oa,duplicate:Vc,rename:Hc,newProject:()=>Fc(!1),save:za,compSettings:()=>Na()})[i]?.()}function Sn(){let i=O.c;Te("#projectName").textContent=O.p.name,Te("#saveState").innerHTML='<b style="background:'+(O.dirty?"#d0a274":"#9cc5a8")+'"></b> '+(O.dirty?"\u5DF2\u4FEE\u6539":"\u672C\u5730\u5DE5\u7A0B"),Te("#compStats").textContent=i.w+" \xD7 "+i.h+"\u3000"+i.fps+" fps",Te("#quality").value=String(St?.res??1),Te("#guideBtn").classList.toggle("on",O.guide),Te("#gridBtn").classList.toggle("on",O.grid),Te("#toolset").innerHTML=[["pointer","\u9009\u62E9 (V)"],["move","\u5E73\u79FB"],["rotate","\u65CB\u8F6C (R)"],["scale","\u7F29\u653E (S)"],["anchor","\u951A\u70B9 (Y)"],["pen","\u8D1D\u585E\u5C14\u94A2\u7B14 (G)"],["pin","\u53D8\u5F62\u56FE\u9489"]].map(([e,t])=>'<button class="tool '+(O.tool===e?"on":"")+'" data-tool="'+e+'" title="'+t+'">'+Dt(e)+"</button>").join(""),Te("#transport").innerHTML=[["loop","\u5FAA\u73AF\u5DE5\u4F5C\u533A","loop",O.loop],["prev","\u4E0A\u4E00\u5E27","prev"],["play",O.play?"\u6682\u505C":"\u64AD\u653E",O.play?"pause":"play"],["next","\u4E0B\u4E00\u5E27","next"],["mute",jt.muted?"\u5F00\u542F\u58F0\u97F3":"\u9759\u97F3",jt.muted?"mute":"volume"]].map(([e,t,n,r])=>'<button class="icon '+(e==="play"?"play-btn":r?"on":"")+'" data-act="'+e+'" title="'+t+'">'+Dt(n)+"</button>").join(""),Te("#emptyScene").style.display=i.layers.length?"none":"block",Te("#insFootText").textContent=O.selected.length?"\u5DF2\u9009\u62E9 "+O.selected.length+" \u4E2A\u56FE\u5C42":"\u56FE\u5C42\u68C0\u67E5\u5668",Te("#status").textContent=O.exp?"\u9010\u5E27\u53D6\u6837":O.play?"\u6B63\u5728\u64AD\u653E":"\u5C31\u7EEA"}function bd(){let i=O.c,e=i.layers.find(r=>r.type==="text"),t="";if(e){let r=ri(i,e,0),s=r.flat(2);if(s.length){let a=[1/0,1/0],o=[-1/0,-1/0];for(let u of s)for(let p=0;p<2;p++)a[p]=Math.min(a[p],u[p]),o[p]=Math.max(o[p],u[p]);let[l,c]=a,h=o[0]-l,d=o[1]-c;t='<svg viewBox="'+[l-5,-c-d-5,h+10,d+10].join(" ")+'"><g transform="scale(1 -1)"><path fill-rule="evenodd" d="'+r.map(u=>u.map(p=>"M"+p.map(m=>m.join(" ")).join("L")+"Z").join("")).join("")+'"/></g></svg>'}}Te("#projectCard").innerHTML='<div class="cardglyph">'+(t||Dt("comp"))+"</div><div><small>\u5F53\u524D\u5DE5\u7A0B</small><b>"+ai(O.p.name)+"</b><span>"+i.duration.toFixed(1)+" s\u3000/\u3000"+i.fps+" fps</span></div>";let n=[["comp","\u5408\u6210",O.p.comps],["source","\u51E0\u4F55\u6E90",i.layers.filter(r=>["text","shape"].includes(r.type))],["audio","\u97F3\u8272",i.layers.filter(r=>r.type==="audio")]];Te("#resCount").textContent=String(n.reduce((r,s)=>r+s[2].length,0)).padStart(2,"0")+" \u9879",Te("#library").innerHTML=n.map(([r,s,a])=>'<button class="tree folder" data-fold="'+r+'">'+Dt(Ia[r]?"down":"chevronR")+Dt("folder")+s+"<small>"+String(a.length).padStart(2,"0")+"</small></button>"+(Ia[r]?a.map(o=>'<button class="tree child '+(o.id===i.id||O.selected.includes(o.id)?"active":"")+'" data-lib="'+o.id+'" data-kind="'+r+'"><span class="fileicon">'+Dt(o.type||"comp")+"</span>"+ai(o.name)+"</button>").join(""):"")).join("")}function ur(i){O.tab=i,Te("#timelineView").hidden=i!=="timeline",Te("#graphView").hidden=i!=="curve",Te("#nodeView").hidden=i!=="nodes",O.timeline(),i==="nodes"&&O.nodes(),i==="curve"&&O.curve(),Gc()}function Gc(){Te("#editTabs").innerHTML=[["timeline","\u65F6\u95F4\u8F74"],["curve","\u66F2\u7EBF"],["nodes","\u8282\u70B9"]].map(([i,e])=>'<button data-tab="'+i+'" class="'+(O.tab===i?"active":"")+'">'+Dt(i)+e+"</button>").join("")+'<span class="compcrumb">'+ai(O.c.name)+"</span>",Te("#inspectTabs").querySelectorAll("button").forEach(i=>i.classList.toggle("active",i.dataset.ins===O.ins))}function bn(i){O.tool=i,["pointer","pen"].includes(i)||(O.guide=!0),Sn(),O.handles()}function oi(i=!0,e=!0){i&&St?.invalidate(),bd(),Sn(),Gc(),O.inspector(),O.timeline(),O.tab==="nodes"&&O.nodes(),O.tab==="curve"&&O.curve(),e?Kr():(Wc(),O.handles())}function Kr(){if(!St)return;let i=Te("#well").getBoundingClientRect(),e=O.c,t=Math.min((i.width-16)/e.w,(i.height-14)/e.h)*O.zoom,n=Math.max(8,e.w*t),r=Math.max(8,e.h*t);Te("#frame").style.width=n+"px",Te("#frame").style.height=r+"px";let s=Math.min(window.devicePixelRatio||1,2)*St.res;St.size(n*s,r*s),wn()}function wn(){St&&(St.draw(O.p,O.c,O.t),Wc(),O.handles())}function Wc(){let i=O.t,e=O.c,t=0;for(let s of e.layers.filter(a=>a.visible&&a.type==="audio"&&i>=a.start&&i<=a.end)){let a=Math.max(.09,Me(e,s,"beat",i)),o=Me(e,s,"volume",i);t+=o*(.37*Math.exp(-(i%a)*8)+(s.events||[]).reduce((l,c)=>l+(c<=i?1.7*Math.exp(-(i-c)*14):0),0))}let n=Te("#audioMeter");n.innerHTML='<i data-i="sound">'+Dt(jt.muted?"mute":"soundwave")+'</i><b style="--level:'+Math.round(be((40+20*Math.log10(Math.max(1e-4,t)))/40)*100)+'%"></b>',Te("#cameraName span").textContent=ga(e,i)?.name||"\u6B63\u4EA4\u89C6\u56FE",Te("#frameNum").textContent="F "+String(Math.round(i*e.fps)).padStart(4,"0");let r=!!(e.titleCard||e.chapters?.length);if(Te("#filmMeta").style.display=Te("#chapter").style.display=Te("#safeCorners").style.display=r?"":"none",r){Te("#filmMeta").textContent=e.titleCard||"";let s=Math.max(0,(e.chapters||[]).findLastIndex(o=>i>=o.t)),a=e.chapters?.[s];Te("#chapter").innerHTML=a?'<span class="number">'+String(s+1).padStart(2,"0")+"</span><div><b>"+ai(a.name)+"</b><small>"+ai(a.en)+"</small></div>":""}O.timeUpdate(),O.insUpdate()}function Sd(i,e=!1){if(O.poster=!1,!Number.isFinite(i))return;let t=O.c;O.t=be(e?Math.round(i*t.fps)/t.fps:i,0,t.duration),O.play&&(Pa=O.t,La=performance.now(),jt.seek(O.t)),wn()}function Zr(i){Yi(),Sd((Math.round(O.t*O.c.fps)+i)/O.c.fps)}function Yi(){O.play=!1,cancelAnimationFrame(Oc),jt.stop(),Sn()}async function wd(){if(O.exp)return;if(O.play){Yi();return}(O.poster||O.t>=O.c.we-.005||O.t<O.c.ws)&&(O.t=O.c.ws),O.poster=!1,await jt.start(O.t).catch(()=>{}),O.play=!0,Pa=O.t,La=performance.now(),Sn();function i(e){if(!O.play||O.exp)return;let t=O.c,n=Pa+(e-La)/1e3;if(n>=t.we){if(!O.loop){O.t=t.we,wn(),Yi();return}n=t.ws+(n-t.ws)%(t.we-t.ws),Pa=n,La=e,jt.seek(n)}O.t=n,jt.tick(t,n),wn(),Oc=requestAnimationFrame(i)}Oc=requestAnimationFrame(i)}function Sm(i){if(i.target.closest("input,textarea,select,[contenteditable]")||!Te("#modal").hidden||O.exp)return;let e=i.key.toLowerCase();if(i.ctrlKey||i.metaKey){let r={z:()=>Ua(i.shiftKey),y:()=>Ua(!0),s:za,d:Vc,c:()=>i.shiftKey?ka():O.copyKeys(),v:()=>O.pasteKeys(),o:()=>Te("#openInput").click()};r[e]&&(i.preventDefault(),r[e]());return}let n={" ":wd,arrowleft:()=>Zr(-1),arrowright:()=>Zr(1),f9:()=>O.interpolate("bezier"),delete:Oa,backspace:Oa,f2:Hc,j:()=>O.jump(-1),k:()=>O.jump(1),v:()=>bn("pointer"),r:()=>bn("rotate"),s:()=>bn("scale"),y:()=>bn("anchor"),g:()=>bn("pen"),b:()=>Xt(()=>O.c.ws=Math.min(O.t,O.c.we-.01)),n:()=>Xt(()=>O.c.we=Math.max(O.t,O.c.ws+.01)),enter:()=>O.finishPath?.(),escape:()=>{Ba(),O.finishPath?.(),Fa([])}};n[e]&&(i.preventDefault(),n[e]())}Te("#menus").innerHTML=Object.keys(_d()).map(i=>'<button data-menu="'+i+'">'+i+"</button>").join("");Te("#createGrid").innerHTML=["shape","text","solid","particles","light","audio"].map(i=>'<button data-add="'+i+'">'+Dt(i)+yn[i]+"</button>").join("");Te("#saveBtn").onclick=za;document.addEventListener("pointerdown",i=>{i.target.closest("#popup, [data-menu]")||Ba()});document.addEventListener("click",i=>{let e=i.target.closest("button");if(!e)return;let t=e.dataset,n=e.getBoundingClientRect();if(t.menu){Da(n.left,n.bottom+3,_d()[t.menu]);return}t.act&&Md(t.act,{currentTarget:e}),t.add&&kc(t.add),t.fold&&(Ia[t.fold]=!Ia[t.fold],bd()),t.lib&&(t.kind==="comp"?(Yi(),O.p.active=t.lib,O.selected=[],O.t=0,oi(!0)):Fa(t.lib)),t.ins&&(O.ins=t.ins,Gc(),O.inspector()),t.tab&&ur(t.tab),t.tool&&bn(t.tool)});document.addEventListener("keydown",Sm);Te("#viewZoom").onchange=i=>{O.zoom=+i.target.value,Kr()};Te("#quality").onchange=i=>{St.res=+i.target.value,Kr()};St=new Sa(Te("#scene"));O.preview=St;od(O);hd(O);ud(O);oi(!0);new ResizeObserver(()=>Kr()).observe(Te("#well"));document.fonts.addEventListener("loadingdone",()=>{Wu(),St.invalidate(),wn()});var fd=60,Ra=null;window.videoExport={runs:["demo"],async begin(i,{fps:e=60}={}){if(i!=="demo")throw Error("\u672A\u77E5\u7247\u6BB5");return Yi(),O.exp||(Ra={p:O.p,t:O.t,sel:O.selected.slice(),tab:O.tab,guide:O.guide,zoom:O.zoom,quality:St.res,dirty:O.dirty,timeZoom:O.zoomTime,timeOffset:O.timeOffset,ins:O.ins,prop:O.prop,tool:O.tool}),O.exp=!0,fd=e,O.zoomTime=1,O.timeOffset=0,O.ins="props",O.prop="depth",O.tool="pointer",O.p=Wr(),O.t=0,O.selected=[O.c.layers.find(t=>t.nodes.length).id],O.guide=!1,O.zoom=1,St.res=1,O.keySel.clear(),ur("timeline"),await document.fonts.ready,oi(!0),await new Promise(requestAnimationFrame),{frames:15*e}},async frame(i){if(!O.exp)throw Error("\u8BF7\u5148 begin");O.t=be(i/fd,0,15),wn(),St.r.getContext().finish(),await new Promise(requestAnimationFrame)},end(){if(!Ra)return;let i=Ra;Ra=null,O.exp=!1,O.p=i.p,O.t=i.t,O.selected=i.sel,O.guide=i.guide,O.zoom=i.zoom,O.dirty=i.dirty,O.zoomTime=i.timeZoom,O.timeOffset=i.timeOffset,O.ins=i.ins,O.prop=i.prop,O.tool=i.tool,St.res=i.quality,ur(i.tab),oi(!0)}};window.foundry={get project(){return O.p},get time(){return O.t}};})();
