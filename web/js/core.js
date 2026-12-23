import * as THREE from 'three';
import {NOISE,FS_VERT,MEDIUM,CLOUDS,COMPOSITE} from './glsl.js';
export {THREE};
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), lerp=(a,b,t)=>a+(b-a)*t;
export const ss=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
export const seg=(a,b,x)=>clamp((x-a)/(b-a));
export function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const hash1=n=>{const x=Math.sin(n*127.1)*43758.5453;return x-Math.floor(x)};
export function noise1(x,s=0){const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);return lerp(hash1(i+s*57.3),hash1(i+1+s*57.3),u)*2-1}
export const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const halton=(i,b)=>{let f=1,r=0;while(i>0){f/=b;r+=f*(i%b);i=Math.floor(i/b)}return r};

export function makeNoise(){ // tileable 3D noise, deterministic
  const N=64,r=rng(7),d=new Uint8Array(N*N*N*4);
  const lat=n=>{const a=new Float32Array(n*n*n);for(let i=0;i<a.length;i++)a[i]=r();return(x,y,z)=>{ // x,y,z in 0..1
    x*=n;y*=n;z*=n;const i=x|0,j=y|0,k=z|0;let u=x-i,v=y-j,w=z-k;u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w);
    const g=(a1,b1,c1)=>a[((a1%n)*n+(b1%n))*n+(c1%n)],i1=i+1,j1=j+1,k1=k+1;
    const L=(p,q,t)=>p+(q-p)*t;return L(L(L(g(i,j,k),g(i1,j,k),u),L(g(i,j1,k),g(i1,j1,k),u),v),L(L(g(i,j,k1),g(i1,j,k1),u),L(g(i,j1,k1),g(i1,j1,k1),u),v),w)}};
  const wor=n=>{const p=new Float32Array(n*n*n*3);for(let i=0;i<p.length;i++)p[i]=r();return(x,y,z)=>{x*=n;y*=n;z*=n;const i=x|0,j=y|0,k=z|0;let m=9;
    for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(let c=-1;c<2;c++){const q=(((i+a+n)%n*n+(j+b+n)%n)*n+(k+c+n)%n)*3;const X=i+a+p[q]-x,Y=j+b+p[q+1]-y,Z=k+c+p[q+2]-z,s=X*X+Y*Y+Z*Z;if(s<m)m=s}return 1-Math.min(1,Math.sqrt(m))}};
  const a=lat(4),b=lat(8),c=lat(16),e=lat(32),w1=wor(4),w2=wor(8),w3=wor(16);let o=0;
  for(let k=0;k<N;k++)for(let j=0;j<N;j++)for(let i=0;i<N;i++){const x=i/N,y=j/N,z=k/N;
    d[o++]=255*clamp((a(x,y,z)*.5+b(x,y,z)*.27+c(x,y,z)*.15+e(x,y,z)*.08-.5)*1.7+.5);
    d[o++]=255*clamp(w1(x,y,z)*.6+w2(x,y,z)*.28+w3(x,y,z)*.12);d[o++]=255*e(x,y,z);d[o++]=255*r()}
  const t=new THREE.Data3DTexture(d,N,N,N);t.format=THREE.RGBAFormat;t.minFilter=t.magFilter=THREE.LinearFilter;t.wrapS=t.wrapT=t.wrapR=THREE.RepeatWrapping;t.needsUpdate=true;return t}

const tri=new THREE.BufferGeometry();tri.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));tri.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,2,0,0,2],2));
export const fsTri=tri;
class Pass{constructor(frag,uniforms,opt={}){this.m=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:'precision highp float;in vec3 position;in vec2 uv;'+FS_VERT,fragmentShader:frag,uniforms,depthTest:false,depthWrite:false,...opt});
  this.s=new THREE.Scene();const q=new THREE.Mesh(tri,this.m);q.frustumCulled=false;this.s.add(q);this.c=new THREE.Camera()}
  get u(){return this.m.uniforms} draw(r,t){r.setRenderTarget(t);r.render(this.s,this.c)}}
const U=v=>({value:v});

export const GRADE={exp:1,bloom:.10,streak:.10,vig:.45,grain:.036,ca:.0022,dist:.035,sat:1.05,con:.35,rain:0,flash:0,lift:[.004,.006,.009],shadow:[.88,1.0,1.1],high:[1.03,1,.95],streakTint:[.35,.6,1.0]};

export class Film{
  constructor(canvas,W,H){
    this.W=W;this.H=H;this.PH=Math.round(W/2.39/2)*2;
    const r=this.r=new THREE.WebGLRenderer({canvas,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    r.setPixelRatio(1);r.setSize(W,H,false);r.toneMapping=THREE.NoToneMapping;r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;r.autoClear=true;r.info.autoReset=false;
    r.getContext().getExtension('EXT_float_blend');r.getContext().getExtension('OES_texture_float_linear');this.noise=makeNoise();
    const rt=(w,h,o={})=>new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,generateMipmaps:false,...o});
    this.rtS=rt(W,this.PH,{depthBuffer:true});this.rtS.depthTexture=new THREE.DepthTexture(W,this.PH,THREE.UnsignedIntType);
    this.rtM=rt(W,this.PH);this.rtA=rt(W,this.PH,{type:THREE.FloatType,minFilter:THREE.LinearFilter});
    const N=U(this.noise);
    const mapU={};for(let i=0;i<4;i++)mapU['sMap'+i]=U(null);
    const arr=(n,f)=>U(Array.from({length:n},f));
    this.medium=new Pass(MEDIUM,{tNoise:N,tCol:U(this.rtS.texture),tDepth:U(this.rtS.depthTexture),uInvVP:U(new THREE.Matrix4),uCam:U(V(0,0,0)),uSeed:U(0),uTime:U(0),uDensity:U(0),uHeightK:U(0),uHeight0:U(0),uFar:U(200),uNoiseAmt:U(0),uNoiseScale:U(.02),uAmb:U(V(0,0,0)),uMoonCol:U(V(0,0,0)),uMoonDir:U(V(0,1,0)),uSteps:U(14),uDrift:U(V(.6,.1,.2)),uNS:U(0),sPos:arr(4,()=>V(0,0,0)),sDir:arr(4,()=>V(0,0,1)),sCol:arr(4,()=>V(0,0,0)),sCos:arr(4,()=>new THREE.Vector2),sMat:arr(4,()=>new THREE.Matrix4),sHas:U([0,0,0,0]),uNP:U(0),pPos:arr(6,()=>V(0,0,0)),pCol:arr(6,()=>V(0,0,0)),...mapU});
    this.clouds=new Pass(CLOUDS,{tNoise:N,tCol:U(this.rtS.texture),tDepth:U(this.rtS.depthTexture),uInvVP:this.medium.u.uInvVP,uCam:this.medium.u.uCam,uSeed:this.medium.u.uSeed,uTime:this.medium.u.uTime,uSlab:U(new THREE.Vector2(0,1)),uCover:U(.6),uDens:U(.01),uScale:U(1000),uMoonDir:U(V(0,1,0)),uMoonCol:U(V(1,1,1)),uAmb:U(V(0,0,0)),bPos:arr(4,()=>new THREE.Vector4),bCol:arr(4,()=>V(1,1,1)),uShipP:U(V(0,1e6,0)),uShipR:U(new THREE.Vector4(1,1,1,100)),uGlow:U(V(0,0,0)),uFar:U(20000),uHaze:U(V(0,0,0)),uUpper:U(0)});
    const P='precision highp float;in vec2 vUv;out vec4 o;uniform sampler2D t;';
    this.add=new Pass(P+'uniform float w;void main(){o=vec4(max(texture(t,vUv).rgb,0.)*w,1.);}',{t:U(this.rtM.texture),w:U(1)},{blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendEquation:THREE.AddEquation,transparent:true});
    this.down=new Pass(P+'uniform vec2 px;void main(){vec3 c=texture(t,vUv).rgb*.25;for(int i=0;i<4;i++){vec2 d=vec2(i<2?-1.:1.,(i&1)==0?-1.:1.);c+=texture(t,vUv+d*px).rgb*.125+texture(t,vUv+d*px*vec2(2.,i<2?0.:0.)).rgb*.03125+texture(t,vUv+d*px*vec2(0.,2.)).rgb*.03125;}o=vec4(min(c,vec3(200.)),1.);}',{t:U(null),px:U(new THREE.Vector2)});
    this.up=new Pass(P+'uniform vec2 px;uniform float w;void main(){vec3 c=texture(t,vUv).rgb*4.;for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){if(i==0&&j==0)continue;c+=texture(t,vUv+vec2(i,j)*px).rgb*((i==0||j==0)?2.:1.);}o=vec4(c/16.*w,1.);}',{t:U(null),px:U(new THREE.Vector2),w:U(1)},{blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,transparent:true});
    this.streakP=new Pass(P+'uniform vec2 px;uniform float th;void main(){vec3 c=vec3(0.);float s=0.;for(int i=-7;i<=7;i++){float w=exp(-float(i*i)/18.);vec3 q=texture(t,vUv+vec2(float(i)*px.x,0.)).rgb;c+=min(max(q-th,0.),vec3(30.))*w;s+=w;}o=vec4(c/s,1.);}',{t:U(null),px:U(new THREE.Vector2),th:U(0)});
    this.mips=[];let w=W>>1,h=this.PH>>1;for(let i=0;i<7&&h>4;i++){this.mips.push(rt(w,h));w>>=1;h>>=1}
    this.st=[rt(W>>2,this.PH>>3),rt(W>>2,this.PH>>3)];
    const g=GRADE;this.comp=new Pass(COMPOSITE,{tNoise:N,tAcc:U(this.rtA.texture),tBloom:U(this.mips[0].texture),tStreak:U(this.st[1].texture),uRes:U(new THREE.Vector2(W,H)),uPic:U(new THREE.Vector2(W,this.PH)),uTime:U(0),uExp:U(1),uBloom:U(0),uStreak:U(0),uVig:U(0),uGrain:U(0),uCA:U(0),uDist:U(0),uFade:U(1),uSat:U(1),uCon:U(0),uRain:U(0),uFlash:U(0),uLift:U(V(0,0,0)),uShadow:U(V(1,1,1)),uHigh:U(V(1,1,1)),uStreakTint:U(V(1,1,1))});
    this.cam=new THREE.PerspectiveCamera(35,W/this.PH,.05,4000);
  }
  // Render one finished frame from N jittered sub-frames: motion blur + lens blur + anti-aliasing
  frame(shot,t,T,N,shutter=.8/60){
    const r=this.r,cam=this.cam,W=this.W,PH=this.PH;r.info.reset();
    r.setRenderTarget(this.rtA);r.setClearColor(0,0);r.clear();
    let st=null;
    for(let s=0;s<N;s++){
      const i=s+1+Math.round(T*60)%64*0, u=(s+.5)/N, ts=clamp(t+(u-.5)*shutter,0,shot.dur);
      cam.up.set(0,1,0);cam.near=.05;cam.far=4000;cam.fov=35;
      st=shot.update(ts,cam,this)||{};
      cam.aspect=W/PH;cam.updateProjectionMatrix();cam.updateMatrixWorld();
      const e=cam.projectionMatrix.elements;
      const ap=st.aperture||0,F=st.focus||10;
      if(ap>0){const a=s*2.39996+T*7,rr=Math.sqrt((s+.5)/N)*ap,dx=Math.cos(a)*rr*.75,dy=Math.sin(a)*rr;
        const m=cam.matrixWorld.elements;cam.position.x+=m[0]*dx+m[4]*dy;cam.position.y+=m[1]*dx+m[5]*dy;cam.position.z+=m[2]*dx+m[6]*dy;cam.updateMatrixWorld();e[8]-=e[0]*dx/F;e[9]-=e[5]*dy/F}
      e[8]+=(halton(i,2)-.5)*2/W;e[9]+=(halton(i,3)-.5)*2/PH;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      r.shadowMap.autoUpdate=false;r.shadowMap.needsUpdate=s===0;r.setRenderTarget(this.rtS);r.setClearColor(0,1);r.clear();r.render(shot.scene,cam);
      const M=this.medium.u;M.uInvVP.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).invert();M.uCam.value.copy(cam.position);M.uSeed.value=s+(Math.round(T*60)%97)*13;M.uTime.value=ts;
      if(st.clouds){const C=this.clouds.u;for(const k in st.clouds){const v=st.clouds[k];if(Array.isArray(v)&&Array.isArray(C[k].value))v.forEach((q,n)=>C[k].value[n].set(...q));else if(Array.isArray(v))C[k].value.set(...v);else C[k].value=v}this.clouds.draw(r,this.rtM)}
      else{this.setMedium(st.fog);this.medium.draw(r,this.rtM)}
      this.add.u.w.value=1/N;r.autoClear=false;this.add.draw(r,this.rtA);r.autoClear=true;
    }
    this.finish(st,T);
  }
  setMedium(f={}){const M=this.medium.u;M.uDensity.value=f.density||0;M.uHeightK.value=f.k??.05;M.uHeight0.value=f.y0??0;M.uFar.value=f.far??150;M.uNoiseAmt.value=f.noise??.6;M.uNoiseScale.value=f.nscale??.03;M.uAmb.value.set(...(f.amb||[0,0,0]));M.uMoonCol.value.set(...(f.moon||[0,0,0]));if(f.moonDir)M.uMoonDir.value.copy(f.moonDir).normalize();M.uSteps.value=f.steps||14;
    const S=(f.spots||[]).filter(l=>l.intensity>0).slice(0,4);M.uNS.value=S.length;
    S.forEach((l,i)=>{const p=M.sPos.value[i].setFromMatrixPosition(l.matrixWorld),q=V(0,0,0).setFromMatrixPosition(l.target.matrixWorld);M.sDir.value[i].copy(q).sub(p).normalize();M.sCol.value[i].set(l.color.r,l.color.g,l.color.b).multiplyScalar(l.intensity*(f.beam??1));M.sCos.value[i].set(Math.cos(l.angle),Math.cos(l.angle*(1-l.penumbra)));
      const has=l.castShadow&&l.shadow.map;M.sHas.value[i]=has?1:0;if(has){M['sMap'+i].value=l.shadow.map.texture;M.sMat.value[i].copy(l.shadow.matrix)}else M['sMap'+i].value=null});
    const Q=f.points||[];M.uNP.value=Math.min(6,Q.length);Q.slice(0,6).forEach((p,i)=>{M.pPos.value[i].copy(p.pos);M.pCol.value[i].set(...p.col)})}
  finish(st,T){
    const r=this.r,g={...GRADE,...(st.grade||{})},m=this.mips;let src=this.rtA;
    for(const d of m){this.down.u.t.value=src.texture;this.down.u.px.value.set(1/src.width,1/src.height);this.down.draw(r,d);src=d}
    this.streakP.u.t.value=m[2].texture;this.streakP.u.th.value=(g.streakTh??3)/g.exp;this.streakP.u.px.value.set(3/m[2].width,0);this.streakP.draw(r,this.st[0]);
    this.streakP.u.th.value=0;for(const k of [7,16,5]){this.streakP.u.t.value=this.st[0].texture;this.streakP.u.px.value.set(k/m[2].width,0);this.streakP.draw(r,this.st[1]);this.st.reverse()}this.st.reverse();
    r.autoClear=false;for(let i=m.length-1;i>0;i--){this.up.u.t.value=m[i].texture;this.up.u.px.value.set(1/m[i].width,1/m[i].height);this.up.u.w.value=1;this.up.draw(r,m[i-1])}r.autoClear=true;
    const c=this.comp.u;c.tStreak.value=this.st[1].texture;c.uTime.value=T;c.uExp.value=g.exp;c.uBloom.value=g.bloom;c.uStreak.value=g.streak;c.uVig.value=g.vig;c.uGrain.value=g.grain;c.uCA.value=g.ca;c.uDist.value=g.dist;c.uFade.value=st.fade??1;c.uSat.value=g.sat;c.uCon.value=g.con;c.uRain.value=g.rain;c.uFlash.value=g.flash;c.uLift.value.set(...g.lift);c.uShadow.value.set(...g.shadow);c.uHigh.value.set(...g.high);c.uStreakTint.value.set(...g.streakTint);
    // bloom pyramid sums its levels; normalise
    this.comp.m.uniforms.uBloom.value=g.bloom;this.norm=1/m.length;this.comp.draw(r,null)}
}
