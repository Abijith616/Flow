import {THREE,V,rng,clamp,lerp} from './core.js';
import {gltf} from './assets.js';
import * as SK from 'three/addons/utils/SkeletonUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
// Recolours the CC0 white sci-fi soldier into matte black tactical gear with a gloss black visor
export const VISOR={uVT:{value:0},uVisor:{value:0},uDie:{value:[9,9,9,9,9]},uEyes:{value:0},uBreath:{value:0},uBrow:{value:99},uHC:{value:V(0,0,0)}};
function armour(src){const m=src.clone();m.side=THREE.FrontSide;m.metalness=1;m.roughness=1;m.envMapIntensity=1;
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,VISOR);
   s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP2;').replace('#include <project_vertex>','#include <project_vertex>\nvWP2=(modelMatrix*vec4(transformed,1.)).xyz;');
   s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
    varying vec3 vWP2;float gCy;uniform float uVT,uVisor,uEyes,uBreath,uBrow;uniform vec3 uHC;uniform float uDie[5];
    float hv(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float nv(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hv(i),hv(i+vec2(1.,0.)),f.x),mix(hv(i+vec2(0.,1.)),hv(i+1.),f.x),f.y);}
    vec3 scene(vec3 r){ // what the visor sees: fog, trunks, torches, then eyes. x = azimuth, y = elevation
      float az=atan(r.x,r.z),el=asin(clamp(r.y,-1.,1.));vec3 c=mix(vec3(.004,.006,.007),vec3(.030,.043,.052),smoothstep(-.35,.25,el))*(1.-.75*smoothstep(.3,1.2,el));
      float tr=0.;for(int k=0;k<2;k++){float s=1.7+float(k)*1.6;float a=az*s+float(k)*3.1;float id=floor(a);float w=.08+.16*hv(vec2(id,float(k)));tr=max(tr,smoothstep(w,w-.10,abs(fract(a)-.5+.06*sin(el*9.+id)))*(1.-.22*float(k)));}c*=1.-.7*tr;
      float alive=0.;for(int i=0;i<5;i++){float t=uVT-uDie[i];float on=t<0.?1.:(t<.10?step(.5,hv(vec2(floor(t*60.),float(i)))):0.);vec2 p=vec2(-1.15+.56*float(i)+.03*sin(uVT*2.+float(i)*2.),-.03+.05*sin(float(i)*2.7)+.015*sin(uVT*3.+float(i)));vec2 q=(vec2(az,el)-p);q.x*=.55;float d=length(q);c+=on*(vec3(1.,.96,.86)*(9.*smoothstep(.055,.02,d)+.30/(1.+d*d*500.)+.16*exp(-d*4.))+vec3(.5,.6,.7)*.6*exp(-abs(q.y)*60.)*exp(-abs(q.x)*4.));alive+=on;}
      for(int i=0;i<4;i++){float s=(i==0||i==2)?-1.:1.;bool big=i<2;float o=clamp(uEyes*1.5-(big?0.:.45),0.,1.);if(o<=0.)continue;
        vec2 q=vec2(az,el)-(big?vec2(s*.60,.20):vec2(s*1.20,.56));q.x*=s;q=vec2(q.x*.94+q.y*.34,q.y*.94-q.x*.34)/(big?1.25:.6);
        float w=1.-q.x*q.x/.1296;float up=.10*w*o,lo=-.135*w*o;float lid=w>0.?(1.-smoothstep(up-.025,up,q.y))*smoothstep(lo,lo+.025,q.y):0.;
        float r=length(q);float iris=1.-smoothstep(.12,.17,r);float pw=mix(.060,.024,o);float pu=smoothstep(pw*.5,pw,abs(q.x)+q.y*q.y*1.2);
        c+=vec3(1.,.55,.10)*lid*pu*(.16+iris*1.5*(.6+.6*nv(vec2(atan(q.y,q.x)*9.,float(i)*3.+r*14.))))+vec3(.5,.22,.04)*.20*o*exp(-r*4.);}
      return c;}`)
    .replace('#include <map_fragment>',`#include <map_fragment>
     vec3 bc=diffuseColor.rgb;gCy=smoothstep(.05,.16,min(bc.g,bc.b)-bc.r);float lu=dot(bc,vec3(.3,.5,.2));
     vec3 gear=mix(vec3(.010,.011,.011),vec3(.050,.053,.048),smoothstep(.12,.8,lu))*(.75+.5*nv(vMapUv*240.));float scuff=smoothstep(.62,.8,nv(vMapUv*60.)*.6+nv(vMapUv*190.)*.4);gear=mix(gear,vec3(.11,.105,.095),scuff*.35);diffuseColor.rgb=mix(gear,vec3(.004),gCy);`)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(clamp(roughnessFactor*.6+.32,.38,.8)-scuff*.08,.07,gCy);')
    .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=mix(.22,.0,gCy);')
    .replace('#include <opaque_fragment>',`if(uVisor>0.&&gCy>.3){vec3 Vd=normalize(vWP2-cameraPosition);vec3 Nw=inverseTransformDirection(normalize(mix(normal,nonPerturbedNormal,.75)),viewMatrix);if(uBrow<50.)Nw=normalize(mix(Nw,normalize((vWP2-uHC)*vec3(1.,.8,1.)),.92));
      vec2 dq=vWP2.xy*62.;dq.y+=uVT*.35;vec2 di=floor(dq),df=fract(dq)-.5;float dr=hv(di);float dd=length(df+vec2(dr-.5,hv(di+9.)-.5)*.5);if(dr>.72){float R=.10+.16*hv(di+3.);if(dd<R)Nw=normalize(Nw+vec3((df+vec2(dr-.5,hv(di+9.)-.5)*.5)/R*.75,0.));}
      vec3 rr=reflect(Vd,Nw);rr=normalize(rr);float fr=.35+.65*pow(1.-abs(dot(Vd,Nw)),4.);outgoingLight+=scene(rr)*fr*smoothstep(.3,.85,gCy)*smoothstep(uBrow,uBrow-.022,vWP2.y)*uVisor*2.4;}\n#include <opaque_fragment>`)};
  m.customProgramCacheKey=()=>'armour';return m}
const kit=new THREE.MeshStandardMaterial({color:0x0c0d0c,roughness:.82,metalness:0}),gun=new THREE.MeshStandardMaterial({color:0x101112,roughness:.42,metalness:.75}),strap=new THREE.MeshStandardMaterial({color:0x15160f,roughness:.95});
const B=(w,h,d,r=.012)=>new RoundedBoxGeometry(w,h,d,2,Math.min(r,w*.45,h*.45,d*.45));
function add(p,geo,mat,x,y,z,rx=0,ry=0,rz=0){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=m.receiveShadow=true;p.add(m);return m}
export function rifle(){const g=new THREE.Group(); // points along +Z, grip at origin
  add(g,B(.045,.075,.34),gun,0,.03,.06);add(g,B(.05,.055,.30),gun,0,.035,.36);add(g,new THREE.CylinderGeometry(.011,.011,.14,12),gun,0,.04,.56,Math.PI/2);add(g,new THREE.CylinderGeometry(.017,.017,.07,12),gun,0,.04,.62,Math.PI/2);
  add(g,B(.036,.12,.045),gun,0,-.055,-.03,.3);add(g,B(.032,.19,.062),gun,0,-.085,.15,-.18);add(g,B(.04,.1,.20),gun,0,.005,-.24);add(g,B(.03,.03,.14),gun,0,.035,-.13);
  add(g,B(.012,.014,.5,.003),gun,0,.074,.2);add(g,B(.045,.05,.09),gun,0,.105,.06);add(g,new THREE.CylinderGeometry(.022,.022,.05,16),gun,0,.112,.12,Math.PI/2);
  for(let i=0;i<9;i++)add(g,B(.054,.006,.012,.002),gun,0,.035,.24+i*.03);
  add(g,new THREE.CylinderGeometry(.02,.017,.11,16),gun,.048,.02,.60,Math.PI/2);const lens=add(g,new THREE.CircleGeometry(.018,20),new THREE.MeshBasicMaterial({color:0}),.048,.02,.657);lens.castShadow=false;g.userData.lens=lens;return g}
let base;
export async function loadSoldier(){if(!base){base=await gltf('soldier.glb');let m;base.scene.traverse(o=>{if(o.isMesh){m??=armour(o.material);o.material=m;o.castShadow=o.receiveShadow=true;o.frustumCulled=false}});base.scene.updateMatrixWorld(true);const b=new THREE.Box3().setFromObject(base.scene);console.log('soldier box',JSON.stringify(b))}return base}
const T1=V(0,0,0),T2=V(0,0,0),T3=V(0,0,0),Q1=new THREE.Quaternion,Q2=new THREE.Quaternion,Q3=new THREE.Quaternion;
function aim(bone,child,target){bone.updateWorldMatrix(true,false);child.updateWorldMatrix(false,false);T1.setFromMatrixPosition(bone.matrixWorld);T2.setFromMatrixPosition(child.matrixWorld).sub(T1).normalize();T3.copy(target).sub(T1).normalize();Q1.setFromUnitVectors(T2,T3);bone.getWorldQuaternion(Q2);bone.parent.getWorldQuaternion(Q3).invert();bone.quaternion.copy(Q3.multiply(Q1.multiply(Q2)));bone.updateWorldMatrix(false,true)}
export class Soldier{
  constructor(o={}){this.root=SK.clone(base.scene);this.g=new THREE.Group();this.g.add(this.root);this.root.scale.multiply(V(1.07,1,1.09));this.b={};this.root.traverse(x=>{if(x.isBone)this.b[x.name]=x});this.mix=new THREE.AnimationMixer(this.root);const clip=base.animations.find(a=>/walk/i.test(a.name));this.clip=clip;this.act=this.mix.clipAction(clip);this.act.play();
    this.phase=o.phase||0;this.pitch=o.pitch??.12;this.yaw=o.yaw||0;this.fist=0;this.head=[0,0];this.g.updateMatrixWorld(true);
    // gear is attached in world space at bind pose, then follows its bone
    const at=(bone,fn)=>{const h=new THREE.Group();this.g.add(h);fn(h);this.g.updateMatrixWorld(true);this.b[bone].attach(h)};this.mix.setTime(0);this.g.updateMatrixWorld(true);
    const P=n=>V(0,0,0).setFromMatrixPosition(this.b[n].matrixWorld),ch=P('Spine'),hp=P('Hips'),hd=P('Head');
    at('Spine',h=>{add(h,B(.30,.44,.16,.04),kit,ch.x,ch.y+.02,ch.z-.21);add(h,B(.24,.15,.09,.03),kit,ch.x,ch.y-.1,ch.z-.31);add(h,B(.32,.08,.12,.03),strap,ch.x,ch.y+.27,ch.z-.20);add(h,new THREE.CylinderGeometry(.004,.003,.42,6),gun,ch.x+.13,ch.y+.42,ch.z-.24,-.1,0,-.06);
      for(let i=0;i<3;i++){add(h,B(.078,.13,.05,.012),kit,ch.x-.088+i*.088,ch.y-.13,ch.z+.165,.1);add(h,B(.08,.035,.055,.01),strap,ch.x-.088+i*.088,ch.y-.075,ch.z+.17,.1)}add(h,B(.09,.07,.04),kit,ch.x-.1,ch.y+.05,ch.z+.165);add(h,B(.05,.11,.035),gun,ch.x+.12,ch.y+.06,ch.z+.16);for(const s of[-1,1])add(h,B(.05,.34,.02,.006),strap,ch.x+s*.115,ch.y+.1,ch.z+.13,-.25)});
    at('Hips',h=>{add(h,new THREE.TorusGeometry(.165,.026,6,28),strap,hp.x,hp.y+.05,hp.z,Math.PI/2).scale.set(1,.8,1.5);for(let i=0;i<7;i++){const a=i/7*6.283+.4;add(h,B(.085,.11,.055,.014),kit,hp.x+Math.sin(a)*.185,hp.y+.01,hp.z+Math.cos(a)*.15,0,a)}});
    at('RightUpLeg',h=>{const p=P('RightUpLeg');add(h,B(.06,.2,.12,.02),kit,p.x+Math.sign(p.x||-1)*.095,p.y-.2,p.z)});
    at('Head',h=>{add(h,B(.035,.05,.10,.01),gun,hd.x+.125,hd.y+.13,hd.z+.0);add(h,B(.05,.035,.05,.01),gun,hd.x,hd.y+.275,hd.z+.06)});
    this.gun=rifle();this.g.add(this.gun);this.torchPos=V(0,0,0);this.torchDir=V(0,0,1)}
  // phaseT: walk clock. rest: 0 walking .. 1 standing
  pose(t,o={}){const d=this.clip.duration,moving=o.walk??1;const w=this.phase*d+t*(o.rate??1);if(this.clean)for(const n in this.clean)this.b[n].quaternion.copy(this.clean[n]);this.mix.setTime(((w%d)+d)%d);this.clean??={};for(const n in this.b)(this.clean[n]??=new THREE.Quaternion).copy(this.b[n].quaternion);
    const B=this.b,br=Math.sin(t*2.1+this.phase*9)*.012;
    if(moving<1){for(const n of['LeftUpLeg','RightUpLeg','LeftLeg','RightLeg','LeftFoot','RightFoot','Hips'])if(this.rest)B[n].quaternion.slerp(this.rest[n],1-moving)}
    B.Spine02.rotateX(.10+(o.crouch||0)*.25);B.Head.rotateY(this.head[0]);B.Head.rotateX(this.head[1]-.04);
    this.g.updateMatrixWorld(true);const c=V(0,0,0).setFromMatrixPosition(B.Spine.matrixWorld),q=this.g.getWorldQuaternion(new THREE.Quaternion);
    const L=(x,y,z)=>V(x,y,z).applyQuaternion(q);const bob=Math.sin(w/d*Math.PI*4)*.012*moving;
    const gp=c.clone().add(L(-.10,.0+br+bob+(o.gunY||0),.27));const dir=L(Math.sin(this.yaw)*Math.cos(this.pitch),-Math.sin(this.pitch),Math.cos(this.yaw)*Math.cos(this.pitch));
    const inv=new THREE.Matrix4().copy(this.g.matrixWorld).invert();this.gun.position.copy(gp).applyMatrix4(inv);const lk=new THREE.Matrix4().lookAt(dir,V(0,0,0),V(0,1,0));this.gun.quaternion.copy(q).invert().multiply(new THREE.Quaternion().setFromRotationMatrix(lk));this.gun.updateMatrixWorld(true);
    const rh=V(0,-.04,-.05).applyMatrix4(this.gun.matrixWorld);let lh=V(.0,-.02,.33).applyMatrix4(this.gun.matrixWorld);if(this.fist>0){const f=V(0,0,0).setFromMatrixPosition(B.LeftArm.matrixWorld).add(L(.20,.34,.12));lh.lerp(f,this.fist)}
    this.arm('Right',rh,L(-.55,-1,-.25));this.arm('Left',lh,L(.6,-1+this.fist*.5,.1));
    this.torchPos.set(.048,.02,.69).applyMatrix4(this.gun.matrixWorld);this.torchDir.copy(dir)}
  setRest(){this.mix.setTime(0);const k=['LeftUpLeg','RightUpLeg','LeftLeg','RightLeg','LeftFoot','RightFoot','Hips'];this.rest={};// a quiet stance halfway through a step
    this.mix.setTime(this.clip.duration*.0);k.forEach(n=>this.rest[n]=this.b[n].quaternion.clone());return this}
  arm(s,t,pole){const a=this.b[s+'Arm'],f=this.b[s+'ForeArm'],h=this.b[s+'Hand'];a.updateWorldMatrix(true,true);const A=V(0,0,0).setFromMatrixPosition(a.matrixWorld),F=V(0,0,0).setFromMatrixPosition(f.matrixWorld),H=V(0,0,0).setFromMatrixPosition(h.matrixWorld);const l1=A.distanceTo(F),l2=F.distanceTo(H),D=t.clone().sub(A);const d=clamp(D.length(),.05,(l1+l2)*.995);D.normalize();const x=(l1*l1-l2*l2+d*d)/(2*d),y=Math.sqrt(Math.max(0,l1*l1-x*x));const p=pole.clone().addScaledVector(D,-pole.dot(D)).normalize();const E=A.clone().addScaledVector(D,x).addScaledVector(p,y);aim(a,f,E);aim(f,h,A.clone().addScaledVector(D,d))}
  torch(i,l){this.gun.userData.lens.material.color.setRGB(26*i,25*i,22*i);if(l){l.position.copy(this.torchPos);l.target.position.copy(this.torchPos).addScaledVector(this.torchDir,10);l.updateMatrixWorld();l.target.updateMatrixWorld()}}
}
export function torchLight(I=260,shadow=true,o={}){const l=new THREE.SpotLight(new THREE.Color(1,.95,.84),I,o.range||70,o.angle||.27,.75,2);l.castShadow=shadow;if(shadow){l.shadow.mapSize.set(o.map||1024,o.map||1024);l.shadow.camera.near=.25;l.shadow.camera.far=o.range||70;l.shadow.bias=-.0006;l.shadow.normalBias=.02;l.shadow.radius=2}return l}
