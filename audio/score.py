#!/usr/bin/env python3
"""LANDFALL score and sound design. Everything is synthesised here; no samples.
Buses: MUSIC (score), SFX (world sound), SUB (one low-end event at a time). Outputs stereo and 5.1 with an LFE channel."""
import os, numpy as np
from scipy import signal as sg
from scipy.io import wavfile
SR=48000; D=30.0; N=int(SR*D); HERE=os.path.dirname(os.path.abspath(__file__)); rs=np.random.RandomState(4)
t_=lambda d:np.arange(int(SR*d))/SR
def env(n,pts):
    x=np.linspace(0,1,n); a=np.array(pts,float); return np.interp(x,a[:,0],a[:,1])
def bp(x,lo,hi,o=2):
    lo=max(lo,5); return sg.sosfilt(sg.butter(o,[lo,hi],'bandpass',fs=SR,output='sos'),x)
def lp(x,f,o=2): return sg.sosfilt(sg.butter(o,f,'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return sg.sosfilt(sg.butter(o,f,'high',fs=SR,output='sos'),x)
def noise(d): return rs.randn(int(SR*d))
def sweeplp(x,fc,q=.7):
    """time-varying lowpass: crossfades a bank of static filters"""
    F=np.geomspace(60,14000,18); B=[lp(x,f) for f in F]; p=np.interp(np.log(np.clip(fc,F[0],F[-1])),np.log(F),np.arange(len(F))); i=np.minimum(p.astype(int),len(F)-2); f=p-i; B=np.array(B); k=np.arange(len(x)); return B[i,k]*(1-f)+B[i+1,k]*f
def nz(x,p=1.): m=np.max(np.abs(x)); return x/m*p if m>0 else x
class Bus:
    def __init__(s): s.x=np.zeros((2,N+SR*8))
    def add(s,x,at,g=1.,pan=0.):
        x=np.atleast_2d(x); L=np.vstack([x[0]*np.cos((pan+1)*np.pi/4),x[0]*np.sin((pan+1)*np.pi/4)])*1.0 if x.shape[0]==1 else x
        i=int(round(at*SR)); 
        if i<0: L=L[:,-i:]; i=0
        n=min(L.shape[1],s.x.shape[1]-i); s.x[:,i:i+n]+=L[:,:n]*g
M,F,S,DRY=Bus(),Bus(),Bus(),Bus()   # DRY: close sounds with little reverb
# ---------- instruments ----------
def braam(root=36.7,d=3.4,bright=2600,grit=2.4,growl=0.,seed=0):
    """detuned brass stack through saturation, with a filter that snarls open then closes"""
    r=np.random.RandomState(seed); t=t_(d); out=[]
    for ch in range(2):
        y=np.zeros_like(t)
        for mult,a in ((1,.9),(1.5,.35),(2,1.),(3,.42),(4,.55),(6,.18)):
            for k in range(5):
                f=root*mult*2**((r.randn()*9)/1200); drift=1+.0025*np.sin(2*np.pi*(r.rand()*.7+.2)*t+r.rand()*6)-.012*np.exp(-t*14)
                y+=a*sg.sawtooth(2*np.pi*np.cumsum(f*drift)/SR+r.rand()*6.28)/5
        if growl: y*=1+growl*(.5*np.sin(2*np.pi*(21+6*np.sin(t*5))*t)+.5*lp(r.randn(len(t)),40)*8)
        e=np.minimum(t/.035,1)*np.where(t<d*.42,1,np.exp(-(t-d*.42)*2.1/d*2.2)); fc=180+bright*np.exp(-((t-.16)/.22)**2)+bright*.75*np.exp(-t*.9)
        y=np.tanh(y*grit*(.5+.5*e)); y=sweeplp(y,fc)*e; y+=.8*bp(np.tanh(y*3),250,1800)*e+.45*bp(np.tanh(y*5),1500,4500)*e*np.exp(-t*1.6); out.append(y)
    x=np.array(out); x=hp(x,55); return x/np.max(np.abs(x))
def subhit(f0=60,f1=28,d=2.2,drop=.22,drive=1.3):
    t=t_(d); f=f1+(f0-f1)*np.exp(-t/drop); y=np.sin(2*np.pi*np.cumsum(f)/SR); e=np.minimum(t/.004,1)*np.exp(-t*3.2/d); return np.tanh(y*e*drive)/np.tanh(drive)*np.minimum(1,(d-t)/.08)
def upper(f0=60,f1=28,d=.9):  # 80-200 Hz layer so hits survive on small speakers
    t=t_(d); f=(f1+(f0-f1)*np.exp(-t/.12))*3; y=np.tanh(2.5*np.sin(2*np.pi*np.cumsum(f)/SR))*np.exp(-t*6); return bp(y,75,260)
def thud(d=1.2,lo=60,hi=900,k=7): t=t_(d); return nz(bp(noise(d),lo,hi)*np.exp(-t*k)*np.minimum(t/.002,1))
def tone(f,d,a=.6,r=1.2,voices=5,cents=8,seed=1):
    q=np.random.RandomState(seed); t=t_(d); o=[]
    for ch in range(2): o.append(sum(sg.sawtooth(2*np.pi*f*2**(q.randn()*cents/1200)*t+q.rand()*6) for _ in range(voices))/voices)
    e=np.minimum(t/a,1)*np.minimum((d-t)/r,1); return np.array(o)*np.clip(e,0,1)
def rev(x,d=3.2,pre=.018,dark=3800,seed=2):
    q=np.random.RandomState(seed); t=t_(d); o=[]
    for ch in range(2):
        ir=q.randn(len(t))*np.exp(-t*6.9/d); ir=lp(ir,dark)*.6+lp(ir,900)*.8; ir=hp(ir,90); ir=np.concatenate([np.zeros(int(pre*SR)),ir]); ir/=np.sqrt(np.sum(ir**2)); o.append(sg.fftconvolve(x[ch],ir)[:x.shape[1]])
    return np.array(o)
def riser(d,lo=200,hi=6000): t=t_(d); k=t/d; x=sweeplp(noise(d),lo*(hi/lo)**k); return hp(x,120)*k**2.4
def metal(f,d,k=3,seed=0):
    q=np.random.RandomState(seed); t=t_(d); return nz(sum(np.sin(2*np.pi*f*m*(1+q.randn()*.004)*t+q.rand()*6)*np.exp(-t*k*(1+.35*i))/(1+i*.4) for i,m in enumerate((1,1.51,2.33,2.91,4.07,5.43,6.8))))
def whoosh(d,peak=.6,lo=150,hi=2500): t=t_(d)/d; e=np.where(t<peak,(t/peak)**2.5,np.exp(-(t-peak)*9)); return sweeplp(noise(d),lo+(hi-lo)*e)*e
def click(f=2400,k=260): t=t_(.06); return (np.sin(2*np.pi*f*t)*.6+rs.randn(len(t))*.5)*np.exp(-t*k)
# ========== ACT 1 (0-10) ==========
# orbit + hull: score only
t=t_(5.4); dr=tone(36.7,5.4,2.4,.9,7,9,3)+.6*tone(55.,5.4,2.8,.9,5,10,4); sw=np.interp(t,[0,1.5,2.6,3,5.4],[140,220,420,260,200]); M.add(np.array([sweeplp(c,sw) for c in dr]),0,.42)
hi=tone(587.3,3.1,1.8,.25,5,14,5)+tone(622.3,3.1,2.3,.25,5,14,6); M.add(lp(hi,2600),0,.035)          # uneasy high strings
r=riser(1.9); M.add(r,1.1,.16); M.add(np.sin(2*np.pi*73.4*t_(3))*env(3*SR,[(0,0),(.7,.5),(1,1)]),0,.05)
S.add(np.sin(2*np.pi*36.7*t_(3.0))*env(3*SR,[(0,0),(.35,.12),(.9,.8),(.985,.9),(1,0)]),0,.62)
M.add(braam(36.7,3.0,3600,2.6,0,1),3.0,1.15); S.add(subhit(58,36.7,2.0,.10),3.0,.92); M.add(upper(58,36.7),3.0,.4)
for k,b in enumerate((3.5,4.0,4.5,4.75)): M.add(thud(.7,50,420,10),b,.20+.03*k)
# entry: the first world sound; thin, then full
d=5.3; t=t_(d); g=env(len(t),[(0,0),(.10,.05),(.28,.32),(.47,1),(.5,.62),(.9,.5),(1,0)]); fc=np.interp(t,[0,1,2.4,2.6,5.3],[90,240,2600,1400,900])
for ch,p in ((0,-1),(1,1)):
    ro=sweeplp(noise(d),fc)*g*(1+.35*lp(noise(d),14)*6); F.add(np.tanh(ro*1.4),5.0,.36,p*.8)
cr=bp(noise(2.5),900,5200)*(np.abs(lp(noise(2.5),30))*9)**2; F.add(cr*env(len(cr),[(0,0),(.4,.15),(1,1)]),5.0,.05)
M.add(tone(73.4,2.4,.8,.2,6,12,8)*np.linspace(.2,1,int(2.4*SR)),5.1,.10); M.add(riser(1.2,300,7000),6.3,.14)
ru=lp(noise(2.55),62,4); S.add(nz(ru)*env(len(ru),[(0,0),(.3,.15),(.94,1),(1,0)]),5.0,.66)
# storm
w=bp(noise(5.6),180,900)*(.7+.3*np.sin(2*np.pi*.4*t_(5.6))); F.add(w*env(len(w),[(0,1),(.4,1),(1,.2)]),7.5,.05,-.3)
def thunder(d,near=1.):
    t=t_(d); y=sweeplp(noise(d),90+3200*near*np.exp(-t*6)+260*np.exp(-t*.9)); return nz(y*(np.exp(-t*1.5)*(1+.9*np.abs(lp(noise(d),7))*9)))
F.add(thunder(2.6,.45),7.74,.26,-.6); F.add(thunder(2.8,1.),8.52,.42,.5); F.add(thunder(3.,.9),9.5,.40,.0)
M.add(braam(32.7,2.7,4200,3.0,0,7),9.08,1.35); S.add(subhit(56,32.7,1.45,.12),9.08,.95); M.add(upper(60,33),9.08,.45)
# ========== ACT 2 (10-19) ==========
d=4.6; t=t_(d); fc=np.interp(t,[0,2.4,2.7,4.6],[500,1700,900,120]); g=np.interp(t,[0,.3,2.3,2.6,3.4,4.6],[.35,.8,1,.7,.22,0]); whine=np.sin(2*np.pi*np.cumsum(np.interp(t,[0,2.6,4.6],[410,300,60]))/SR)
for p,s in ((-.8,1),(.8,2)): F.add(np.tanh(sweeplp(noise(d),fc)*g*1.5+.05*whine*g),10.0,.36,p)
en=lp(noise(2.5),52,4); S.add(nz(en)*env(len(en),[(0,.3),(.5,.75),(.94,.6),(1,0)]),10.0,.50)
for a in (10.5,10.9,11.25,11.5,11.8,12.05,12.3): # branches
    for j in range(6): F.add(bp(noise(.12),700,5200)*np.exp(-t_(.12)*55),a+rs.rand()*.12,.20*rs.rand()+.06,rs.rand()*1.6-.8)
gust=bp(noise(3.2),300,3800)*env(int(3.2*SR),[(0,.1),(.5,1),(.8,.8),(1,0)]); F.add(gust,10.0,.10,.3)
S.add(subhit(60,28,2.3,.26,1.7),12.6,1.12); F.add(thud(2.2,40,1400,3.4),12.6,1.25); M.add(upper(64,28,1.1),12.6,.55); F.add(metal(61,2.6,1.9,3),12.62,.5); F.add(metal(93,1.8,2.6,5),12.75,.12,.4)
# ramp
F.add(hp(noise(.9),2200)*env(int(.9*SR),[(0,0),(.05,1),(.5,.4),(1,0)]),12.98,.09,-.3); F.add(metal(142,.6,7,8)*.5,13.02,.18); F.add(thud(.9,55,1300,8),13.42,.55); F.add(metal(88,1.5,3,9),13.42,.22); S.add(subhit(70,40,.55,.05),13.42,.6)
def boot(g=1,wet=.5,p=0,at=0,b=DRY):
    b.add(thud(.22,70,520,26),at,.26*g,p); b.add(bp(noise(.16),900,4200)*np.exp(-t_(.16)*30)*np.minimum(t_(.16)/.012,1),at+.012,.07*wet*g,p)
for k in range(3):
    for q in range(4): boot(.75,.3,q*.3-.45,13.66+k*.44+rs.rand()*.022)
# gear cuts on the beat
DRY.add(click(3100),14.60,.5,.2); DRY.add(click(1900),14.655,.4,.2); M.add(thud(.6,60,500,10),14.5,.3); F.add(whoosh(.35,.8),14.70,.10)
def breath(d,inn=True):
    t=t_(d)/d; e=np.sin(np.pi*np.clip(t,0,1))**1.4; x=bp(noise(d),380 if inn else 260,2300 if inn else 1500)*e; return nz(x+.5*bp(x,700,1100))
DRY.add(breath(.42),15.03,.13); M.add(thud(.6,60,500,10),15.0,.3); F.add(whoosh(.3,.8),15.24,.10)
M.add(thud(.6,60,500,10),15.5,.34); boot(1.7,1.9,0,15.67); S.add(subhit(64,42,.5,.05),15.67,.55)
# search: jungle bed, radio, breath, heartbeat
def insects(d,seed):
    q=np.random.RandomState(seed); t=t_(d); y=np.zeros_like(t)
    for f,rate,duty,a in ((4300,17,.5,.5),(5150,23,.4,.35),(3650,3.1,.35,.45),(6400,41,.5,.18),(2850,1.7,.18,.35)): y+=a*np.sin(2*np.pi*f*(1+.002*np.sin(t*3))*t+q.rand()*6)*(((t*rate+q.rand())%1)<duty)*(.6+.4*np.sin(2*np.pi*(.2+q.rand()*.3)*t+q.rand()*6))
    return lp(y,7500)
bed=5.24; fa=lambda n:env(n,[(0,0),(.08,1),(.9985,1),(1,0)])
for p,s in ((-.9,1),(.9,2)): x=insects(bed,s); F.add(x*fa(len(x)),15.95,.030,p)
drip=np.zeros(int(9*SR))
for _ in range(210):
    i=rs.randint(0,len(drip)-3000); f=900+rs.rand()*2600; q=np.arange(1800)/SR; drip[i:i+1800]+=np.sin(2*np.pi*f*(1+q*9)*q)*np.exp(-q*110)*rs.rand()**2
rain=hp(noise(10.7),1400)*.5+bp(noise(10.7),400,1500)*.3; rg=env(len(rain),[(0,0),(.05,1),(.47,1),(.62,.8),(.985,.65),(1,0)])
for p in (-.7,.7): F.add(rain*rg,15.85,.016,p)
F.add(drip,15.9,.05,-.2)
for at,p in ((16.35,.4),(17.9,-.4),(18.75,.3)):
    DRY.add(bp(noise(.13),900,3000)*env(int(.13*SR),[(0,1),(.9,.7),(1,0)]),at,.07,p); DRY.add(click(1750,120),at+.13,.16,p)
for at,i in ((16.1,1),(17.0,0),(18.0,1),(18.9,0),(19.7,1)): DRY.add(breath(.72 if i else .9,bool(i)),at,.075)
for k in range(7): boot(.62,1.2,(-1)**k*.35,16.12+k*.44); boot(.4,1.2,(-1)**k*-.6,16.31+k*.44)
for b in (16.0,17.0,18.0): S.add(subhit(52,43,.42,.05),b,.52); S.add(subhit(50,41,.36,.05),b+.24,.36); M.add(upper(52,43,.4),b,.16)
M.add(lp(tone(73.4,5.2,2.,.4,5,14,12)+tone(77.8,5.2,3.,.4,5,14,13),500),16.0,.055)
# ========== ACT 3 (19-30) ==========
S.add(subhit(44,31,1.15,.12,1.5),20.3,.95); M.add(upper(48,31,.8),20.3,.36); F.add(thud(1.4,38,420,5),20.3,.75)
DRY.add(breath(.35),21.12,.11)                                          # one held breath; insects already dead
d=2.5; t=t_(d); f=np.interp(t,[0,d],[25,45]); up=np.sin(2*np.pi*np.cumsum(f)/SR)*env(len(t),[(0,0),(.25,.35),(.95,1),(1,0)]); S.add(up,22.5,.85)
M.add(np.tanh(3*np.sin(2*np.pi*np.cumsum(f*3)/SR))*env(len(t),[(0,0),(.4,.2),(.97,1),(1,0)]),22.5,.075)
for k in range(46): # wood: stick-slip creaks speeding up, then roots snapping
    at=23.25+1.65*(k/46)**.8; q=t_(.09); F.add(np.sin(2*np.pi*(150+rs.rand()*230)*q*(1+q*2))*np.exp(-q*48)+.4*bp(noise(.09),400,2500)*np.exp(-q*60),at,.10+.10*rs.rand(),rs.rand()*.8-.4)
for at in (23.66,23.9,24.12,24.4,24.62): F.add(bp(noise(.25),200,3600)*np.exp(-t_(.25)*24),at,.42,rs.rand()-.5)
F.add(thunder(2.,.8),24.14,.30,.3); M.add(riser(1.6,150,5000),23.4,.16); M.add(lp(tone(587.3,2.45,1.6,.05,6,30,21)+tone(622.3,2.45,1.7,.05,6,30,22)+tone(659.3,2.45,1.9,.05,6,30,23),3500),22.55,.055)
for a,k in ((25.10,0),(25.28,1),(25.46,2),(25.62,3),(25.78,4)): DRY.add(click(900,90),a,.32,.5-k*.25); F.add(thud(.35,60,380,16),a,.46,.5-k*.25); S.add(subhit(66,46,.17,.03),a,.42)
DRY.add(breath(.4),25.3,.12)
M.add(braam(27.5,1.9,5200,4.0,.75,17),25.9,2.1); S.add(subhit(60,28,.62,.10,1.8),25.9,1.12); M.add(upper(62,28,.7),25.9,.55)
t=t_(.66); q=sum(sg.sawtooth(2*np.pi*f*t*(1-.12*t)) for f in (41,43.7,62)); gr=np.tanh(q*(1+1.4*np.sign(np.sin(2*np.pi*23*t))*.5)*1.5); gr=bp(gr,90,850)*env(len(t),[(0,0),(.3,1),(1,.9)]); F.add(nz(gr),25.86,.75)
# title
ti=lp(tone(36.7,3.,.7,1.4,7,8,30),260)+.3*lp(tone(110,3.,1.2,1.4,5,12,31),700); M.add(ti,27.0,.20); S.add(np.sin(2*np.pi*36.7*t_(2.1))*env(int(2.1*SR),[(0,0),(.4,.5),(.9,.35),(1,0)]),27.0,.42)
for p in (-.7,.7): F.add(rain[:int(2.6*SR)]*env(int(2.6*SR),[(0,0),(.2,1),(.85,1),(.87,0),(1,0)]),27.0,.014,p)
S.add(subhit(55,25,.80,.16,1.9),29.2,1.15); F.add(thud(.8,40,1100,6),29.2,1.4); M.add(upper(60,26,.7),29.2,.6); F.add(metal(70,.7,6,33),29.21,.12)
# ---------- mix ----------
mus=M.x[:,:N+SR]; fx=F.x[:,:N+SR]; dry=DRY.x[:,:N+SR]; sub=S.x.sum(0)[:N+SR]/np.sqrt(2)
mr=rev(mus,3.8); fr=rev(fx,2.8,seed=5); dr=rev(dry,1.1,.008,3000,9)
sub=sg.sosfiltfilt(sg.butter(2,90,'low',fs=SR,output='sos'),sub); sub=hp(sub,20,3)
# sub ducks the low mids around each hit so the hit reads clean
e=np.sqrt(np.maximum(lp(sub**2,8),0)); duck=1/(1+1.1*np.clip(e,0,1))
music=(hp(mus,48)+.34*mr)*duck; world=(hp(fx,42)+.24*fr)*(.35+.65*duck); close=dry+.12*dr
T=np.arange(N+SR)/SR; mute=np.ones_like(T)
def gate(a,b,fo=.012,fi=.004): 
    global mute; mute*=1-np.clip((T-a)/fo,0,1)*np.clip((b-T)/fi,0,1)
gate(26.5,27.0)                                   # total silence
sil=np.where((T>21.2)&(T<22.5),.0,1.); fade=np.interp(T,[0,.25,29.55,29.97,30],[0,1,1,0,0]); act=np.interp(T,[21.0,21.12,22.4,22.55],[1,.10,.10,1])   # the freeze
music*=mute*fade*act; world*=mute*fade*np.interp(T,[21.18,21.22,22.4,22.55],[1,.22,.22,1]); close*=mute*fade; sub=sub*mute*fade*sil
space=(T<5.0); assert np.max(np.abs(F.x[:,:int(4.99*SR)]))==0 and np.max(np.abs(DRY.x[:,:int(4.99*SR)]))==0, 'object sound in space'
def limit(x,ceil=.89):
    pk=np.max(np.abs(x),0); w=int(.004*SR); from scipy.ndimage import maximum_filter1d,uniform_filter1d
    g=np.minimum(1,ceil/np.maximum(maximum_filter1d(pk,2*w+1),1e-9)); g=uniform_filter1d(g,w); 
    from scipy.ndimage import minimum_filter1d; g=np.minimum(g,uniform_filter1d(minimum_filter1d(g,int(.05*SR)),int(.05*SR))); return np.clip(x*g,-ceil,ceil)
def lufs(x):
    y=sg.lfilter([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,.73248077421585],x,axis=-1); y=sg.lfilter([1,-2,1],[1,-1.99004745483398,.99007225036621],y,axis=-1)
    b=int(.4*SR); P=np.array([np.sum(np.mean(y[:,i:i+b]**2,1)) for i in range(0,y.shape[1]-b,b//4)]); L=-.691+10*np.log10(P+1e-12); P=P[L>-70]; r=-.691+10*np.log10(P.mean())-10; P=P[-.691+10*np.log10(P)>r]; return -.691+10*np.log10(P.mean())
full=music+world+close; st=(full+sub*.60)[:,:N]; g=10**((-14.5-lufs(st))/20); st=limit(st*g); 
assert np.isfinite(st).all(), "bad samples"
wavfile.write(HERE+'/stereo.wav',SR,(st.T*32767).astype(np.int16))
# 5.1: L R C LFE Ls Rs. Close sounds sit in the centre, reverb and rain in the rears, bass in the LFE
cen=close.mean(0)*1.2+.25*music.mean(0); L=music*.9+world*.9+.25*close; rear=(.30*mr*mute*fade*act+.34*fr*mute*fade+.18*world); s51=np.vstack([L[0],L[1],cen,sub*.95,rear[0],rear[1]])[:,:N]*g*.9
s51[[0,1,2,4,5]]=limit(s51[[0,1,2,4,5]]); s51[3]=limit(s51[3:4])[0]; wavfile.write(HERE+'/surround.wav',SR,(s51.T*32767).astype(np.int16))
def band(x,a,b,lo,hi): y=sg.sosfiltfilt(sg.butter(3,[lo,hi],'bandpass',fs=SR,output='sos'),x.mean(0) if x.ndim>1 else x); y=y[int(a*SR):int(b*SR)]; return 20*np.log10(np.sqrt(np.mean(y**2))+1e-9)
R=[f'stereo loudness {lufs(st):.1f} LUFS, peak {20*np.log10(np.max(np.abs(st))):.1f} dBFS']
for n,a,b in (('orbit drone',1.8,3),('braam 1',3,3.6),('entry',6.6,7.5),('braam 2',9.08,9.7),('touchdown',12.6,13.1),('search',16,19),('footstep 1',20.3,20.8),('freeze',21.4,22.4),('leg lifts',24,25),('braam 3',25.9,26.5),('black',26.55,26.98),('footstep 2',29.2,29.6)): R.append(f'{n:12s} {a:5.2f}-{b:5.2f}s  sub 20-60Hz {band(st,a,b,20,60):6.1f} dB   80-250Hz {band(st,a,b,80,250):6.1f} dB   1-6kHz {band(st,a,b,1000,6000):6.1f} dB')
open(HERE+'/report.txt','w').write('\n'.join(R)+'\n'); print('\n'.join(R))
