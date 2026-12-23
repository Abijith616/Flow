import {THREE,rng,V,lerp,clamp} from './core.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
const gl=new GLTFLoader(),tl=new THREE.TextureLoader();const cache={};
export const gltf=p=>cache[p]??=gl.loadAsync('assets/'+p);
export const tex=(p,srgb,rep)=>cache[p+rep]??=tl.loadAsync('assets/'+p).then(t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;if(rep)t.repeat.set(rep,rep);return t});
export async function pbr(n,rep,o={}){const[a,b,c]=await Promise.all([tex(`tex/${n}_diff.jpg`,true,rep),tex(`tex/${n}_nor.jpg`,false,rep),tex(`tex/${n}_arm.jpg`,false,rep)]);return new THREE.MeshStandardMaterial({map:a,normalMap:b,roughnessMap:c,...o})}
// dim forest environment for reflections and fill
export function envMap(film,o={}){const s=new THREE.Scene();const m=new THREE.ShaderMaterial({side:THREE.BackSide,uniforms:{a:{value:V(...(o.top||[.05,.075,.11]))},b:{value:V(...(o.mid||[.09,.12,.15]))},c:{value:V(...(o.low||[.006,.008,.008]))}},vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 d;uniform vec3 a,b,c;float h(float p){return fract(sin(p*91.7)*4371.5);}void main(){vec3 n=normalize(d);float an=atan(n.z,n.x)*6.;float tr=smoothstep(.25,.4,abs(fract(an)-.5+.2*h(floor(an))));vec3 k=mix(b,a,smoothstep(0.,.7,n.y))*mix(.35,1.,tr);k=mix(c,k,smoothstep(-.12,.06,n.y));k+=vec3(.5,.62,.75)*pow(max(dot(n,normalize(vec3(-.4,.55,-.7))),0.),40.)*1.5;gl_FragColor=vec4(k,1.);}'});
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10,32,16),m));const p=new THREE.PMREMGenerator(film.r);const t=p.fromScene(s,.02).texture;p.dispose();return t}
// wind + engine blast bending, shared by every plant
export const WIND={uTime:{value:0},uWind:{value:.25},uBlast:{value:0},uBP:{value:V(0,0,-100)}};
export function bend(m,stiff=1){const k={value:stiff};const f=s=>{Object.assign(s.uniforms,WIND,{uStiff:k});
  s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
   uniform float uTime,uWind,uBlast,uStiff;uniform vec3 uBP;
   vec3 bendW(vec3 w){float h=max(w.y,0.);float k=min(h*h*.0016+h*.012,1.6)*uStiff;float ph=w.x*.13+w.z*.17;
    vec3 o=vec3(sin(uTime*1.3+ph)+.4*sin(uTime*3.1+ph*2.3),0.,cos(uTime*1.1+ph))*uWind*k*.35;
    vec2 d=w.xz-uBP.xz;float r=length(d);float g=uBlast*(.75+.25*sin(uTime*17.+ph*5.)+.2*sin(uTime*31.+ph*9.))*exp(-r*.0035);
    o.xz+=d/max(r,1.)*g*k*3.2;o.y-=g*g*k*.9;return o;}`)
   .replace('#include <project_vertex>',`vec4 mvPosition=vec4(transformed,1.);
    #ifdef USE_INSTANCING
     mvPosition=instanceMatrix*mvPosition;
    #endif
    mvPosition=modelMatrix*mvPosition;mvPosition.xyz+=bendW(mvPosition.xyz);mvPosition=viewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;`)
   .replace('#include <worldpos_vertex>',`#if defined(USE_ENVMAP)||defined(DISTANCE)||defined(USE_SHADOWMAP)||defined(USE_TRANSMISSION)||NUM_SPOT_LIGHT_COORDS>0
    vec4 worldPosition=vec4(transformed,1.);
    #ifdef USE_INSTANCING
     worldPosition=instanceMatrix*worldPosition;
    #endif
    worldPosition=modelMatrix*worldPosition;worldPosition.xyz+=bendW(worldPosition.xyz);
    #endif`)};m.onBeforeCompile=f;m.customProgramCacheKey=()=>'bend';return m}
export const bendDepth=()=>bend(new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}));

// ---------- forest ----------
const hsh=(x,z)=>{const s=Math.sin(x*127.1+z*311.7)*43758.5453;return s-Math.floor(s)};
const vn=(x,z)=>{const i=Math.floor(x),j=Math.floor(z);let u=x-i,v=z-j;u=u*u*(3-2*u);v=v*v*(3-2*v);return lerp(lerp(hsh(i,j),hsh(i+1,j),u),lerp(hsh(i,j+1),hsh(i+1,j+1),u),v)};
export const ground=(x,z)=>(vn(x*.045,z*.045)-.5)*1.5+(vn(x*.21,z*.21)-.5)*.4+(vn(x*.9,z*.9)-.5)*.08;
export function trunkGeo(o){ // tapering, twisted trunk with buttress roots and knots
  const{h=22,r=.45,flare=2.4,seed=1,seg=22,rows=26,knee=0,lean=.5}=o,R=rng(seed),n=3+Math.floor(R()*4),ph=R()*7,g=new THREE.CylinderGeometry(1,1,h,seg,rows,true);g.translate(0,h/2,0);const p=g.attributes.position,uv=g.attributes.uv,c=V(0,0,0);
  for(let i=0;i<p.count;i++){c.fromBufferAttribute(p,i);const y=c.y/h,a=Math.atan2(c.z,c.x);let k=r*(1-y*(o.tip??.62));const f=Math.exp(-c.y/(r*2.6));
    k*=1+f*(flare-1)*(.35+.65*Math.pow(Math.abs(Math.cos(a*n*.5+ph+y*2)),1.6));k*=1+.10*Math.sin(a*3+c.y*.9+ph)+.07*Math.sin(a*7-c.y*1.7)+.05*Math.sin(c.y*2.9+a*2);
    if(knee)k*=1+.42*Math.exp(-Math.pow((c.y-knee)/(r*1.1),2))*(.8+.2*Math.sin(a*5));
    p.setXYZ(i,Math.cos(a)*k+Math.sin(y*2.2+ph)*lean*y*2,c.y,Math.sin(a)*k+Math.cos(y*1.7+ph)*lean*y*2);uv.setXY(i,uv.getX(i)*Math.max(1,Math.round(r*3)),c.y/ (r*6.28/Math.max(1,Math.round(r*3))))}
  g.computeVertexNormals();return g}
function leafCluster(seed,n=34){const R=rng(seed),P=[],N=[],I=[],C=[];const q=new THREE.Quaternion,e=new THREE.Euler,v=V(0,0,0);
  for(let i=0;i<n;i++){const a=R()*6.283,rad=Math.sqrt(R())*1.15,y=(R()-.5)*.9,L=.32+R()*.34,W=L*.3;e.set((R()-.3)*1.3,a+R(),(R()-.5)*.9);q.setFromEuler(e);const b=P.length/3,sh=.55+R()*.6;
    [[0,0,0],[W,.05,L*.45],[0,-.03,L],[-W,.05,L*.45]].forEach(([x,Y,z])=>{v.set(x,Y,z).applyQuaternion(q);P.push(v.x+Math.cos(a)*rad,v.y+y,v.z+Math.sin(a)*rad);C.push(sh,sh,sh)});v.set(0,1,0).applyQuaternion(q);for(let k=0;k<4;k++)N.push(v.x*.6,v.y*.6+.4,v.z*.6);I.push(b,b+1,b+2,b,b+2,b+3)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));g.setAttribute('color',new THREE.Float32BufferAttribute(C,3));g.setIndex(I);return g}
async function plantMeshes(id){const g=await gltf(`models/${id}/${id}.gltf`),out=[];g.scene.updateMatrixWorld(true);
  g.scene.children.forEach(c=>{const box=new THREE.Box3().setFromObject(c),o=box.getCenter(V(0,0,0));const parts=[];c.traverse(m=>{if(m.isMesh){const q=m.geometry.clone().applyMatrix4(m.matrixWorld);q.translate(-o.x,-box.min.y,-o.z);parts.push([q,m.material])}});if(parts.length)out.push({parts,size:box.getSize(V(0,0,0))})});return out}
export async function buildForest(o={}){
  const g=new THREE.Group(),R=rng(o.seed||3),S=o.size||70,keep=o.keep||(()=>false);const hgt=o.ground||ground;
  // ground
  const N=o.gridN||200,gg=new THREE.PlaneGeometry(S*2.4,S*2.4,N,N);gg.rotateX(-Math.PI/2);const gp=gg.attributes.position;const cx=o.cx||0,cz=o.cz||0;for(let i=0;i<gp.count;i++){const x=gp.getX(i)+cx,z=gp.getZ(i)+cz;gp.setXYZ(i,x,hgt(x,z),z)}gg.computeVertexNormals();
  const gm=await pbr('brown_mud_leaves_01',S*2.4/3.2,{color:o.groundColor??0x8f9488,envMapIntensity:.7});gm.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nfloat wet=smoothstep(.42,.6,sin(vMapUv.x*1.9+sin(vMapUv.y*1.3)*1.7)*.25+.5);roughnessFactor*=mix(.8,.32,wet);diffuseColor.rgb*=mix(1.,.55,wet);')};
  const gr=new THREE.Mesh(gg,gm);gr.receiveShadow=true;g.add(gr);
  // trees
  const bark=bend(await pbr('bark_brown_02',1,{color:0x8b8f84,envMapIntensity:.5}));const M=new THREE.Matrix4,Q=new THREE.Quaternion,E=new THREE.Euler,c=V(0,0,0);
  const vars=[1,2,3,4].map(i=>trunkGeo({seed:i*13,h:24+i*3,r:.36+.1*i,flare:2.6+.3*i,lean:.35+.25*i}));const spots=[];const nt=o.trees||170;let guard=0;
  while(spots.length<nt&&guard++<9000){const a=R()*6.283,d=Math.sqrt(R())*S,x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d;if(keep(x,z,1.2))continue;if(spots.some(s=>(s.x-x)**2+(s.z-z)**2<(o.gap||9)))continue;spots.push({x,z,s:.7+R()*.75,v:Math.floor(R()*4),r:R()*6.28})}
  (o.extraTrees||[]).forEach(t=>spots.push(t));
  const inst=(geo,mat,list,shadow=true)=>{const im=new THREE.InstancedMesh(geo,mat,list.length);list.forEach((m,i)=>im.setMatrixAt(i,m));im.castShadow=shadow;im.receiveShadow=true;im.frustumCulled=false;im.customDepthMaterial=bendDepth();g.add(im);return im};
  vars.forEach((v,i)=>{const l=spots.filter(s=>s.v===i).map(s=>new THREE.Matrix4().compose(V(s.x,hgt(s.x,s.z)-.25,s.z),Q.clone().setFromEuler(E.set((s.r%1-.5)*.1,s.r,(s.r%.7-.35)*.14)),V(s.s,s.s,s.s)));if(l.length)inst(v,bark,l)});
  // crowns + low branches
  const lm=bend(new THREE.MeshStandardMaterial({color:o.leafColor??0x1d2a16,roughness:.62,side:THREE.DoubleSide,vertexColors:true,envMapIntensity:.6}));
  const cl=[[],[],[]];spots.forEach(s=>{const H=(24+(s.v+1)*3)*s.s,n=o.crown??16;for(let i=0;i<n;i++){const f=.52+.5*R(),a=R()*6.283,d=(1.2+3.6*R())*s.s*(1.15-Math.abs(f-.75));const k=(1.5+1.9*R())*s.s;cl[i%3].push(new THREE.Matrix4().compose(V(s.x+Math.cos(a)*d,H*f+hgt(s.x,s.z),s.z+Math.sin(a)*d),new THREE.Quaternion().setFromEuler(E.set((R()-.5)*.8,a,(R()-.5)*.8)),V(k,k*.8,k)))}});
  cl.forEach((l,i)=>l.length&&inst(leafCluster(20+i),lm,l,o.crownShadow??true));
  // vines
  const vg=(()=>{const L=[];for(let k=0;k<3;k++){const pts=[];const a=k*2.1;for(let i=0;i<=12;i++){const t=i/12;pts.push(V(Math.sin(t*5+a)*.18+Math.cos(a)*k*.2,-t*9,Math.cos(t*4+a)*.18+Math.sin(a)*k*.2))}const t=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),18,.022+.012*k,5);L.push(t)}return mergeGeometries(L)})();
  const vl=[];for(let i=0;i<(o.vines??90);i++){const s=spots[Math.floor(R()*spots.length)],a=R()*6.283,d=.8+R()*2.4,x=s.x+Math.cos(a)*d,z=s.z+Math.sin(a)*d;if(keep(x,z,.2))continue;const k=.7+R()*.7;vl.push(new THREE.Matrix4().compose(V(x,8.5*k+R()*5,z),new THREE.Quaternion().setFromEuler(E.set(0,a,0)),V(1,k,1)))}
  if(vl.length)inst(vg,bark,vl);
  // understory from scanned plants
  const PL=o.plants||[['fern_02',150,1.5,2.8],['calathea_orbifolia_01',60,1.4,2.4],['shrub_02',16,.8,1.4],['nettle_plant',26,1,1.9],['anthurium_botany_01',50,1.5,2.6],['shrub_03',50,1.2,2.4],['weed_plant_02',60,1.4,2.6]];const dens=o.understory??1;
  for(const[id,n,a,b]of PL){const vs=await plantMeshes(id);const lists=vs.map(()=>[]);for(let i=0;i<n*dens;i++){const an=R()*6.283,d=Math.pow(R(),.62)*(o.plantR||34),x=(o.px??cx)+Math.cos(an)*d,z=(o.pz??cz)+Math.sin(an)*d;if(keep(x,z,.35))continue;const s=a+(b-a)*R();lists[Math.floor(R()*vs.length)].push(new THREE.Matrix4().compose(V(x,hgt(x,z)-.03,z),new THREE.Quaternion().setFromEuler(E.set((R()-.5)*.3,R()*6.28,(R()-.5)*.3)),V(s,s,s)))}
    vs.forEach((v,i)=>{if(!lists[i].length)return;for(const[q,m]of v.parts){const mm=bend(m.clone(),1.6);mm.side=THREE.DoubleSide;mm.color.multiplyScalar(o.plantTint??.62);mm.envMapIntensity=.6;inst(q,mm,lists[i])}})}
  for(const[id,n,a,b]of o.props||[['rock_moss_set_01',26,.5,1.3],['tree_stump_01',5,.8,1.3],['dry_branches_medium_01',26,1,2],['root_cluster_01',4,.6,1],['dead_tree_trunk_02',5,.8,1.5]]){const vs=await plantMeshes(id);const lists=vs.map(()=>[]);for(let i=0;i<n;i++){const an=R()*6.283,d=Math.pow(R(),.6)*(o.plantR||34),x=(o.px??cx)+Math.cos(an)*d,z=(o.pz??cz)+Math.sin(an)*d;if(keep(x,z,1))continue;const s=a+(b-a)*R();lists[Math.floor(R()*vs.length)].push(new THREE.Matrix4().compose(V(x,hgt(x,z)-.08,z),new THREE.Quaternion().setFromEuler(E.set(0,R()*6.28,0)),V(s,s,s)))}
    vs.forEach((v,i)=>{if(!lists[i].length)return;for(const[q,m]of v.parts){m.envMapIntensity=.6;const im=new THREE.InstancedMesh(q,m,lists[i].length);lists[i].forEach((x,k)=>im.setMatrixAt(k,x));im.castShadow=im.receiveShadow=true;im.frustumCulled=false;g.add(im)}})}
  g.userData={spots,bark,ground:gr,groundMat:gm,hgt};return g}
// falling rain: thin instanced streaks in a box that follows the camera
export function rain(n=2600,box=[26,16,26],o={}){const R=rng(5),q=new THREE.PlaneGeometry(o.w||.006,o.l||.42),g=new THREE.InstancedBufferGeometry();g.index=q.index;g.attributes.position=q.attributes.position;const d=new Float32Array(n*4);for(let i=0;i<d.length;i++)d[i]=R();g.setAttribute('d',new THREE.InstancedBufferAttribute(d,4));g.instanceCount=n;
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,uniforms:{t:{value:0},b:{value:V(...box)},c:{value:V(0,0,0)},col:{value:new THREE.Color(.05,.06,.075)},wind:{value:o.wind||.08},lp:{value:V(0,-999,0)},lc:{value:V(0,0,0)}},
   vertexShader:'attribute vec4 d;uniform float t,wind;uniform vec3 b,c,lp;varying float a;varying float L;void main(){vec3 p=d.xyz*b;p.y-=t*(9.+3.*d.w);p.x+=t*wind*9.;p=mod(p-c+b*.5,b)-b*.5+c;vec3 f=cameraPosition-p;vec3 s=normalize(vec3(f.z,0.,-f.x));vec3 w=p+s*position.x*(1.+.02*length(f))+vec3(-wind*position.y,position.y,0.);float r=length(f);a=smoothstep(.5,2.,r)*smoothstep(b.x*.5,b.x*.3,r);vec3 q=p-lp;L=1./(1.+dot(q,q)*.12);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
   fragmentShader:'uniform vec3 col,lc;varying float a,L;void main(){gl_FragColor=vec4(col*a+lc*L*a,1.);}'});const k=new THREE.Mesh(g,m);k.frustumCulled=false;return k}
// deterministic debris: leaves, splinters and mist flung outward from a point
export function debris(n,o={}){const R=rng(o.seed||9),L=new THREE.BufferGeometry();const s=o.s||.09;L.setAttribute('position',new THREE.Float32BufferAttribute([0,0,-s,s*.45,0,0,0,0,s,-s*.45,0,0],3));L.setIndex([0,1,2,0,2,3]);L.computeVertexNormals();
  const im=new THREE.InstancedMesh(L,new THREE.MeshStandardMaterial({color:o.color||0x2a2f1a,side:THREE.DoubleSide,roughness:.8}),n);im.frustumCulled=false;const D=Array.from({length:n},()=>[R(),R(),R(),R(),R(),R()]),M=new THREE.Matrix4,Q=new THREE.Quaternion,E=new THREE.Euler,p=V(0,0,0),sc=V(1,1,1);
  im.userData.set=f=>{D.forEach((d,i)=>{const k=f(d,p,i);E.set(d[3]*20+k*9*(d[4]-.5),d[4]*20+k*7,d[5]*20+k*8*(d[3]-.5));const z=.5+d[5]*1.4;M.compose(p,Q.setFromEuler(E),sc.set(z,z,z));im.setMatrixAt(i,M)});im.instanceMatrix.needsUpdate=true};return im}
