// Shared GLSL. tNoise: tileable 64^3 RGBA (R fbm value, G inverted worley fbm, B fine value, A white)
export const NOISE = /* glsl */`
uniform highp sampler3D tNoise;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
vec4 n4(vec3 p){return textureLod(tNoise,p,0.);}
float fbm3(vec3 p){return n4(p).r*.62+n4(p*2.7+.31).r*.26+n4(p*6.9+.7).r*.12;}
`;
export const FS_VERT = /* glsl */`out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}`;

export const MEDIUM = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tCol,tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform float uSeed,uTime;
uniform float uDensity,uHeightK,uHeight0,uFar,uNoiseAmt,uNoiseScale; uniform vec3 uAmb,uMoonCol,uMoonDir; uniform int uSteps; uniform vec3 uDrift;
#define NS 4
uniform int uNS; uniform vec3 sPos[NS],sDir[NS],sCol[NS]; uniform vec2 sCos[NS]; uniform mat4 sMat[NS]; uniform int sHas[NS];
uniform sampler2D sMap0,sMap1,sMap2,sMap3;
#define NP 6
uniform int uNP; uniform vec3 pPos[NP],pCol[NP];
${NOISE}
// matches three r170 packDepthToRGBA
float unpackD(vec4 v){return dot(v,vec4(255./256.,255./65536.,255./16777216.,1./16777216.));}
float shadowAt(int i,vec3 p){
  if(sHas[i]==0)return 1.;
  vec4 c=sMat[i]*vec4(p,1.); if(c.w<=0.)return 0.; c.xyz/=c.w;
  if(any(lessThan(c.xy,vec2(0.)))||any(greaterThan(c.xy,vec2(1.)))||c.z>1.)return 1.;
  vec4 t= i==0?texture(sMap0,c.xy): i==1?texture(sMap1,c.xy): i==2?texture(sMap2,c.xy):texture(sMap3,c.xy);
  return step(c.z,unpackD(t)+.0005);
}
float hg(float c,float g){float gg=g*g;return (1.-gg)/(12.566*pow(max(1.+gg-2.*g*c,1e-3),1.5));}
void main(){
  vec3 col=texture(tCol,vUv).rgb; float d=texture(tDepth,vUv).r;
  col=min(max(col,0.),vec3(400.));
  if(uDensity<=0.){o=vec4(col,1.);return;}
  vec4 w=uInvVP*vec4(vUv*2.-1.,d*2.-1.,1.); w.xyz/=w.w;
  vec3 rd=w.xyz-uCam; float L=length(rd); rd/=L; L=min(L,uFar);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uSeed*.61803399);
  float T=1.; vec3 S=vec3(0.); float n=float(uSteps),prev=0.;
  float cm=dot(rd,uMoonDir);
  for(int k=0;k<uSteps;k++){
    float f=(float(k)+j)/n; float t=L*f*f; float dt=L*(2.*f)/n; // denser near the lens
    vec3 p=uCam+rd*t;
    float den=uDensity*exp(-max(p.y-uHeight0,0.)*uHeightK);
    if(uNoiseAmt>0.){float q=n4((p+uDrift*uTime)*uNoiseScale).r*.7+n4((p+uDrift*uTime*1.4)*uNoiseScale*3.1).r*.3; den*=mix(1.,smoothstep(.3,.72,q)*2.,uNoiseAmt);}
    vec3 li=uAmb+uMoonCol*hg(cm,.35);
    for(int i=0;i<uNP;i++){vec3 v=p-pPos[i]; li+=pCol[i]/(dot(v,v)+.3)*.08;}
    float e=exp(-den*dt); S+=T*li*(1.-e); T*=e;
  }
  // torch and flood beams: equi-angular sampling, so they stay smooth right up to the lamp
  float ext=-log(max(T,1e-4))/max(L,.01);
  for(int i=0;i<uNS;i++){
    vec3 q=sPos[i]-uCam; float dl=dot(q,rd); float D=max(length(q-rd*dl),.012); float ta=atan(-dl/D),tb=atan((L-dl)/D);
    vec3 acc=vec3(0.); const int K=12;
    for(int k=0;k<K;k++){ float u=(float(k)+fract(j+float(i)*.37))/float(K); float t=dl+D*tan(mix(ta,tb,u)); vec3 p=uCam+rd*t; vec3 vd=normalize(p-sPos[i]);
      float a=smoothstep(sCos[i].x,sCos[i].y,dot(vd,sDir[i])); if(a<=.001)continue;
      float den=uDensity*exp(-max(p.y-uHeight0,0.)*uHeightK); if(uNoiseAmt>0.)den*=mix(1.,smoothstep(.25,.75,n4((p+uDrift*uTime)*uNoiseScale*2.).r)*2.,uNoiseAmt);
      acc+=a*den*hg(-dot(rd,vd),.45)*shadowAt(i,p)*exp(-ext*t); }
    S+=min(sCol[i]*acc*(tb-ta)/D/float(K),vec3(60.));
  }
  o=vec4(col*T+S,1.);
}`;

export const CLOUDS = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tCol,tDepth; uniform mat4 uInvVP; uniform vec3 uCam; uniform float uSeed,uTime;
uniform vec2 uSlab; uniform float uCover,uDens,uScale; uniform vec3 uMoonDir,uMoonCol,uAmb; uniform vec4 bPos[4]; uniform vec3 bCol[4]; // bolts: xyz, w intensity
uniform vec3 uShipP; uniform vec4 uShipR; uniform vec3 uGlow; // hole punched by the hull
uniform float uFar; uniform vec3 uHaze; uniform float uUpper;
${NOISE}
float shipD(vec3 p){vec3 q=abs(p-uShipP)-uShipR.xyz; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float dens(vec3 p,bool fine){
  float h=(p.y-uSlab.x)/(uSlab.y-uSlab.x); if(h<0.||h>1.)return 0.;
  vec3 q=p/uScale+vec3(uTime*.004,0.,uTime*.002);
  float mass=n4(q*vec3(.23,.3,.23)).r; float b=n4(q*vec3(1.,.9,1.)).g;
  float top=.35+.65*smoothstep(.35,.7,mass);
  float d=b*.75+mass*.6-uCover-smoothstep(top*.55,top,h)*.75-smoothstep(.12,0.,h)*.4;
  if(uUpper>.5) d+=smoothstep(.0,.3,h)*.15;
  if(fine&&d>-.12&&d<.55){vec4 e=n4(q*4.3+.3); d-=(1.-e.g)*.26; d-=(1.-n4(q*13.7).r)*.12;}
  float s=shipD(p); float n=(n4(p/uShipR.w*.11+uTime*.03).r-.5); d-=smoothstep(uShipR.w,0.,s+n*uShipR.w)*.9;
  return clamp(d*2.2,0.,1.)*uDens;
}
float hg(float c,float g){float gg=g*g;return (1.-gg)/(12.566*pow(max(1.+gg-2.*g*c,1e-3),1.5));}
void main(){
  vec3 col=min(texture(tCol,vUv).rgb,vec3(400.)); float d=texture(tDepth,vUv).r;
  vec4 w=uInvVP*vec4(vUv*2.-1.,d*2.-1.,1.); w.xyz/=w.w; vec3 rd=w.xyz-uCam; float L=length(rd); rd/=L;
  if(d>=.99999)L=uFar;
  float ta=(uSlab.x-uCam.y)/rd.y,tb=(uSlab.y-uCam.y)/rd.y; float t0=max(min(ta,tb),0.),t1=min(max(ta,tb),min(L,uFar));
  float T=1.; vec3 S=vec3(0.); float tm=0.;
  if(t1>t0){
    const int N=52; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uSeed*.61803399);
    float span=min(t1-t0,uFar*.7); float ph=mix(hg(dot(rd,uMoonDir),.7),hg(dot(rd,uMoonDir),-.2),.5);
    for(int k=0;k<N;k++){
      float f=(float(k)+j)/float(N); float t=t0+span*pow(f,1.5); float dt=span*1.5*sqrt(f)/float(N);
      vec3 p=uCam+rd*t; float de=dens(p,true);
      if(de>.0005){
        float od=dens(p+uMoonDir*uScale*.05,false)*uScale*.07+dens(p+uMoonDir*uScale*.16,false)*uScale*.16;
        vec3 li=uMoonCol*(exp(-od)*ph+exp(-od*.25)*.028);
        float h=(p.y-uSlab.x)/(uSlab.y-uSlab.x); li+=uAmb*(.25+.75*h);
        for(int i=0;i<4;i++) if(bPos[i].w>0.){vec3 v=p-bPos[i].xyz; float r=length(v)/uScale; float dm=dens(p-v*.12,false)*uScale*.12; li+=bCol[i]*bPos[i].w/(1.+r*r*9.)*exp(-dm*.5)*exp(-r*.7);}
        vec3 gv=(p-uShipP-vec3(0.,-uShipR.y,0.))/uShipR.w; li+=uGlow/(1.+dot(gv,gv)*2.);
        float e=exp(-de*dt); S+=T*li*(1.-e); tm+=T*(1.-e)*t; T*=e; if(T<.01)break;
      }
    }
  }
  float dist=T<.999?tm/(1.-T):uFar; float hz=1.-exp(-dist/uFar*1.6);
  S=mix(S,uHaze*(1.-T),hz); col=mix(col,uHaze,(d>=.99999)?0.:1.-exp(-L/uFar*.9));
  o=vec4(col*T+S,1.);
}`;

export const COMPOSITE = /* glsl */`
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tAcc,tBloom,tStreak; uniform vec2 uRes,uPic; uniform float uTime,uExp,uBloom,uStreak,uVig,uGrain,uCA,uDist,uFade,uSat,uCon,uRain,uFlash; uniform vec3 uLift,uShadow,uHigh,uStreakTint; 
${NOISE}
vec3 hable(vec3 x){return ((x*(.22*x+.03)+.002)/(x*(.22*x+.3)+.06))-.0333;}
vec2 drops(vec2 uv,float t,out float m){ // refracting rain on the lens
  vec2 off=vec2(0.); m=0.;
  for(int k=0;k<2;k++){float s=k==0?7.:13.; vec2 g=uv*vec2(s*2.39,s); vec2 id=floor(g); vec2 r=h22(id+float(k)*37.);
    float life=fract(t*(.35+.3*r.x)+r.y); if(h21(id*1.7+floor(t*(.35+.3*r.x)+r.y))>.38)continue;
    vec2 c=vec2(.3+.4*r.x,.3+.4*r.y); vec2 q=fract(g)-c; q.y*=.85; float R=(.07+.16*r.y*r.x)*smoothstep(0.,.06,life)*smoothstep(1.,.55,life); float dd=length(q);
    if(dd<R){float a=1.-dd/R; off+=-q*(.9+.6*a)/s*.55; m=max(m,smoothstep(0.,.35,a));}}
  return off;}
void main(){
  float y0=(uRes.y-uPic.y)*.5; vec2 px=gl_FragCoord.xy; 
  if(px.y<y0||px.y>uRes.y-y0){o=vec4(0.,0.,0.,1.);return;}
  vec2 uv=vec2(px.x/uRes.x,(px.y-y0)/uPic.y); vec2 c=uv-.5; float asp=uPic.x/uPic.y; float r2=dot(c*vec2(1.,1./asp),c*vec2(1.,1./asp))*4.;
  vec2 u=.5+c*(1.+uDist*(r2-1.)); float m=0.; if(uRain>0.){vec2 df=drops(uv,uTime,m); u+=df*uRain;}
  vec2 ca=c*uCA*(.25+r2); vec3 col=vec3(texture(tAcc,u+ca).r,texture(tAcc,u).g,texture(tAcc,u-ca).b);
  vec3 b=texture(tBloom,u).rgb*(1./7.); col=mix(col,b,uBloom); col+=texture(tStreak,u).rgb*uStreakTint*uStreak; col+=uFlash;
  col*=uExp*(1.-uVig*smoothstep(.15,1.25,r2));
  float pre=dot(col,vec3(.25,.6,.15));
  col=hable(col*2.)/hable(vec3(11.2)); col=max(col,0.);
  float l=dot(col,vec3(.2126,.7152,.0722));
  col=mix(col*uShadow,col*uHigh,smoothstep(.02,.45,l));
  col=pow(col,vec3(1./2.2));
  l=dot(col,vec3(.2126,.7152,.0722)); col=mix(vec3(l),col,uSat); col=mix(col,col*col*(3.-2.*col),uCon); col+=uLift*(1.-col);
  float fr=floor(uTime*60.+.5); vec2 gp=px/1.25; // film grain, strongest in the mids
  float g=(h21(floor(gp)+fr*17.13)+h21(floor(gp*1.0+.5)+fr*7.77+91.)-1.); float gl=clamp(l,0.,1.);
  col+=g*uGrain*(.35+1.3*gl*(1.-gl)*2.);
  col=col*uFade; col+=(h21(px+fr*3.1)-.5)/255.;
  o=vec4(clamp(col,0.,1.),1.);
}`;
