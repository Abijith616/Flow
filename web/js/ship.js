import {THREE,rng,V,clamp} from './core.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// The mothership. Local units: metres. Bow points to -Z. ~1600 long, 900 wide.
const OUT=[[0,-800],[90,-770],[170,-560],[210,-520],[230,-300],[330,-240],[420,-40],[450,120],[440,300],[360,340],[350,520],[250,560],[230,720],[110,760],[80,700],[0,700]];
function outline(sx,sz,oz=0){const s=new THREE.Shape(),P=[...OUT.map(([x,z])=>[x*sx,z*sz+oz]),...OUT.slice(1,-1).reverse().map(([x,z])=>[-x*sx,z*sz+oz])];P.forEach(([x,z],i)=>i?s.lineTo(x,z):s.moveTo(x,z));s.closePath();return s}
function slab(sx,sz,oz,y,h,b=8){const g=new THREE.ExtrudeGeometry(outline(sx,sz,oz),{depth:h-b*2,bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:1,steps:1});g.rotateX(Math.PI/2);g.translate(0,y+h-b,0);return g}
function inside(x,z,sx,sz,oz){x=Math.abs(x)/sx;z=(z-oz)/sz;let c=false;const P=[...OUT,...OUT.slice(1,-1).reverse().map(([a,b])=>[-a,b])];for(let i=0,j=P.length-1;i<P.length;j=i++){const[a,b]=P[i],[d,e]=P[j];if((b>z)!==(e>z)&&x<(d-a)*(z-b)/(e-b)+a)c=!c}return c}
export function hullMaterial(o={}){
  const m=new THREE.MeshStandardMaterial({color:o.color??0x2b2f34,metalness:.55,roughness:.52,envMapIntensity:o.env??.6});
  m.userData.u={uWin:{value:o.win??1},uHeat:{value:0},uHeatDir:{value:V(0,-1,-.4).normalize()},uT:{value:0},uFill:{value:V(0,0,0)}};
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,m.userData.u);
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vOP;varying vec3 vON;').replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 op=vec4(transformed,1.);vec3 on=normal;
      #ifdef USE_INSTANCING
        op=instanceMatrix*op;on=normalize(mat3(instanceMatrix)*normal);
      #endif
      vOP=op.xyz;vON=on;`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vOP;varying vec3 vON;uniform float uWin,uHeat,uT;uniform vec3 uHeatDir,uFill;
      float H(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 panel(vec2 p,float s){ // hash, seam, sub-id
        vec2 g=p/s;float row=floor(g.y);g.x+=H(vec2(row,3.))*7.;float w=mix(1.,3.,step(.6,H(vec2(row,floor(g.x/3.)))));vec2 id=vec2(floor(g.x/w),row);vec2 f=vec2(fract(g.x/w)*w,fract(g.y));
        float e=min(min(f.x,w-f.x),min(f.y,1.-f.y))*s;return vec3(H(id+s),e,H(id*1.7+9.));}`)
     .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      vec3 an=abs(vON);vec2 q=an.y>.6?vOP.xz:(an.x>an.z?vOP.zy:vOP.xy);
      vec3 p1=panel(q,34.),p2=panel(q+11.,9.),p3=panel(q+3.,2.6);float fw=length(fwidth(q));
      float s1=1.-smoothstep(.25,.7+fw,p1.y),s2=(1.-smoothstep(.06,.22+fw,p2.y))*smoothstep(5.,1.,fw),s3=(1.-smoothstep(.02,.07+fw,p3.y))*smoothstep(1.5,.3,fw);
      float tone=mix(.55,1.35,p1.x)*mix(.72,1.2,p2.x)*mix(1.,mix(.85,1.12,p3.x),smoothstep(2.,.4,fw));
      float seam=max(max(s1*.75,s2*.6),s3*.4);float streak=mix(.75,1.1,H(vec2(floor(q.x*.7),1.)));
      diffuseColor.rgb*=tone*(1.-seam)*streak;roughnessFactor=clamp(roughnessFactor*mix(.7,1.35,p2.z)+seam*.3,.18,1.);`)
     .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance+=diffuseColor.rgb*uFill*(.35+.65*clamp(-vON.y,0.,1.));
      if(an.y<.6&&uWin>0.){vec2 g=vec2(q.x/2.1,q.y/4.2);vec2 id=floor(g);vec2 f=fract(g);float band=step(.62,H(vec2(id.y,floor(q.x/70.))));float on=step(.45,H(id))*band;
        float a=smoothstep(.2,.3,f.x)*smoothstep(.8,.7,f.x)*smoothstep(.35,.42,f.y)*smoothstep(.72,.65,f.y);a=mix(a,.10,smoothstep(.4,1.6,fw/2.));
        totalEmissiveRadiance+=mix(vec3(1.,.72,.42),vec3(.65,.85,1.),step(.8,H(id+5.)))*on*a*uWin*mix(.4,1.6,H(id+2.));}
      if(uHeat>0.){float h=pow(clamp(dot(vON,uHeatDir)*.6+.45,0.,1.),2.2);float n=H(floor(q/9.))*.3+.7*sin(q.x*.05+q.y*.03+uT*9.)*.15;h*=uHeat*(1.+n)*mix(1.2,.20,smoothstep(-800.,420.,vOP.z));totalEmissiveRadiance+=vec3(3.4,.62,.07)*h*h+vec3(2.6,1.5,.7)*pow(h,7.);}`)};
  return m}
export function buildShip(o={}){
  const r=rng(11),g=new THREE.Group(),mat=hullMaterial(o);
  // [sx,sz,offsetZ,y,h]
  const T=[[1,1,0,-34,68],[.9,.93,10,30,26],[.74,.8,40,54,24],[.5,.62,90,76,30],[.3,.42,170,104,34],[.16,.22,260,136,46],[.93,.95,5,-58,28],[.8,.84,20,-80,26],[.6,.66,30,-104,28],[.36,.4,30,-122,22]];
  const parts=T.map(t=>slab(...t));
  parts.forEach(p=>p.deleteAttribute('uv'));
  const hull=new THREE.Mesh(mergeGeometries(parts),mat);hull.castShadow=hull.receiveShadow=true;g.add(hull);
  // greebles
  const n=o.greeble??16000,box=new THREE.BoxGeometry(1,1,1),im=new THREE.InstancedMesh(box,mat,n),M=new THREE.Matrix4,Q=new THREE.Quaternion;let k=0;
  while(k<n){const li=Math.floor(r()*T.length),[sx,sz,oz,y,h]=T[li],x=(r()*2-1)*450*sx,z=(r()*2-1)*800*sz+oz;if(!inside(x,z,sx*.97,sz*.97,oz))continue;
    const up=li<6;const next=T[li+1];if(li!==5&&li!==9&&next&&inside(x,z,next[0],next[1],next[2]))continue;if(li===0&&r()<.5)continue;
    const cl=Math.pow(r(),4),w=3+cl*42*r(),d=3+cl*60*r(),hh=1.5+Math.pow(r(),3)*16*(.4+cl);
    const yy=up?y+h+hh*.35:y-hh*.35;const sxn=Math.round(x/3)*3;
    M.compose(V(sxn,yy,z),Q,V(r()<.3?1.2:w,r()<.06?hh*3.5:hh,d));im.setMatrixAt(k++,M);if(k<n&&Math.abs(x)>8){M.setPosition(-sxn,yy,z);im.setMatrixAt(k++,M)}}
  im.castShadow=im.receiveShadow=true;im.frustumCulled=false;g.add(im);
  // belly engines: four great rings + core
  const eng=new THREE.Group(),glow=[];const EM=[[0,-330,70],[-190,60,86],[190,60,86],[0,400,96]];
  for(const[x,z,R]of EM){const ring=new THREE.Mesh(new THREE.TorusGeometry(R,R*.13,10,64),mat);ring.rotation.x=Math.PI/2;ring.position.set(x,-132,z);ring.castShadow=true;eng.add(ring);
    const r2=new THREE.Mesh(new THREE.CylinderGeometry(R*1.02,R*1.25,46,64,1,true),mat);r2.position.set(x,-112,z);eng.add(r2);
    const gm=new THREE.ShaderMaterial({uniforms:{p:{value:1},t:{value:0},c:{value:new THREE.Color(.55,.8,1.3)}},vertexShader:'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;uniform float p,t;uniform vec3 c;void main(){float r=length(v),a=atan(v.y,v.x);float vane=.35+.65*smoothstep(.15,.4,abs(sin(a*18.)));float ring=smoothstep(.05,.0,abs(r-.72))*2.+smoothstep(.09,0.,abs(r-.42))*1.3+smoothstep(.26,0.,r)*3.;float f=.85+.15*sin(t*47.+r*30.);gl_FragColor=vec4(c*p*f*((1.-r)*.9*vane+ring),1.);}'});
    const disc=new THREE.Mesh(new THREE.CircleGeometry(R*.96,48),gm);disc.rotation.x=Math.PI/2;disc.position.set(x,-128,z);eng.add(disc);glow.push(gm)}
  g.add(eng);
  // running lights
  const lg=new THREE.SphereGeometry(2.6,8,6),lm=new THREE.MeshBasicMaterial({color:new THREE.Color(9,1.1,.6)}),lw=new THREE.MeshBasicMaterial({color:new THREE.Color(7,8,10)});
  OUT.forEach(([x,z],i)=>{if(i%2)for(const s of[-1,1]){const l=new THREE.Mesh(lg,i%4==1?lm:lw);l.position.set(x*s*1.01,-6,z*1.005);g.add(l)}});
  g.userData={mat,glow,engines:EM,red:lm,white:lw};
  return g}
export const engine=(ship,p,t)=>ship.userData.glow.forEach((m,i)=>{m.uniforms.p.value=p*(.94+.06*Math.sin(t*31+i*2));m.uniforms.t.value=t});
