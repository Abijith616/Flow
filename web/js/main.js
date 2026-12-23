import {Film} from './core.js';import {SHOTS,shotAt} from './shots.js';
const q=new URLSearchParams(location.search),W=+q.get('w')||1920,H=+q.get('h')||1080;const cv=document.getElementById('c');cv.width=W;cv.height=H;
let film,cur=null,live=null;
window.boot=()=>{film=new Film(cv,W,H);const g=film.r.getContext(),d=g.getExtension('WEBGL_debug_renderer_info');return d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):'?'};
window.renderFrame=async(f,N)=>{const T=f/60,s=shotAt(T);if(cur!==s){live=null;film.r.renderLists.dispose();live=await s.init(film);live.dur=s.dur;cur=s}
  const t0=performance.now();film.frame(live,T-s.start,T,Math.max(1,Math.round(N*(s.N||1))));const g=film.r.getContext();g.finish();const e=g.getError();
  const b=await new Promise(r=>cv.toBlob(r,'image/png'));await fetch('/frame?f='+f,{method:'POST',body:b});return{shot:s.id,ms:Math.round(performance.now()-t0),tris:film.r.info.render.triangles,err:e}};
window.READY=true;
