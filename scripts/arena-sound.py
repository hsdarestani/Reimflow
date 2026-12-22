"""Render short mono cues and a four-beat loop at 96 BPM."""
import math,random,wave,array,pathlib
rng=random.Random(12)
rate=24000
def render(name,length,events):
    a=[0.0]*int(rate*length)
    for start,freq,dur,gain in events:
        k=int(rate*start)
        for i in range(min(len(a)-k,int(rate*dur))):
            t=i/rate
            tone=math.sin(2*math.pi*(freq*t+(3*(1-math.exp(-45*t)) if freq<100 else 0))) if freq else rng.uniform(-1,1)
            a[k+i]+=tone*gain*min(1,i/40)*math.exp(-6*t/dur)
    with wave.open('assets/arena/'+name+'.wav','wb') as w:
        w.setparams((1,2,rate,0,'NONE','NONE'))
        w.writeframes(array.array('h',(int(math.tanh(v)*28000) for v in a)).tobytes())
for name,notes in dict(opening=[65,196,294],pick=[659],tick=[880],miss=[196,147],reveal=[98,392,494,587],win=[65,392,523,659,784],lock=[0,82,164],flip=[0,440],bell=[784,1046],bot=[494,740,494],clash=[65,0,98]).items():
    render(name,.095*len(notes)+.32,[(i*.095,n,.12 if not n else .34,.65) for i,n in enumerate(notes)])
render('beat',2.5,[(i*.3125,0,.09,.19) for i in range(8)]+[(i*.3125,55,.41,.92) for i in (0,3,4,7)]+[(i*.625,0,.25,.58) for i in (1,3)]+[(i*.625,185,.24,.42) for i in (1,3)])
