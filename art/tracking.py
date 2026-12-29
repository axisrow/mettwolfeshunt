"""Fit sparse sagittal observations to cyclic motion.

The field marks are hand-digitised from decoded frames, in each crop's pixels.
BADJA positions are from the authors' dense annotations of the beach sequence.
No source images are embedded in the resulting game. Only joint estimates are
used. See reference/README.md for camera and species limitations.
"""
import json
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d

DATA=Path(__file__).parent/'reference'
marks=json.loads((DATA/'landmarks.json').read_text())
strides=json.loads((DATA.parent.parent/'src/strides.json').read_text())
canter=json.loads((DATA/'canter.json').read_text())

def track(animal,item):
    m=marks[animal]
    column=m['points'].index(item)
    return np.array([a[column] for a in m['frames']],float)

def smooth(a,sigma=1.5):
    return gaussian_filter1d(a,sigma=sigma,axis=0,mode='wrap')

def loop(a,phase):
    return CubicSpline(np.linspace(0,1,len(a)+1),np.concatenate([a,a[:1]]),
                       bc_type='periodic')(phase%1)

def central(x):
    return x-x.mean(axis=0)

def normalize(x):
    v=central(x)
    return v/np.maximum(np.ptp(x,axis=0),.00001)

def edit(a,phase):
    # The initial and final poses of a film shot are seldom identical.
    # Close its derivative as well as its position.
    return loop(np.concatenate([.5*(a[:1]+a[-1:]),a[1:-1]]),phase)

def tempo(keys,source,t):
    return PchipInterpolator(keys,source)(t)

def body(t,gait):
    """Return displacement in metres, angles in degrees. Positive raises the nose."""
    f=np.zeros((len(t),11))
    if gait=='trot':
        a=track('trot','hip')
        b=track('trot','withers')
        h=track('trot','eye')
        z=track('trot','groundY')
        def steady(v):
            # Two diagonals in phase opposition. Average both observations.
            return smooth(.5*(loop(v,t+.119)+loop(v,t+.619)),3)
        y=normalize(steady(z-a[:,1]))*.024-.024
        tilt=normalize(steady(a[:,1]-b[:,1]))*1.6
        f[:,:3]=np.stack([tilt-1.6,.65*tilt-1.3,tilt*.3-.5],1)
        f[:,3]=normalize(steady(b[:,1]-h[:,1]))*2.7-12
        f[:,4]=f[:,3]*.4
        f[:,5]=f[:,4]-.94
        f[:,6:8]=(f[:,4]+6)[:,None]
        return y,f
    if gait in ['gallop','fox']:
        a=track('wolf','hip')
        b=track('wolf','withers')
        h=track('wolf','eye')
        floor=track('wolf','groundY')
        # Match the repeating near forepaw load, hind gather and push. The
        # animal comes towards the camera, so do not use projected body length.
        frames=track('wolf','frame').copy()
        frames[6:]-=2.15  # hold frame in the presentation edit
        length=frames[-1]
        phase=tempo([0,.124,.32,.49,.66,.85,1],[0,4.2,12.8,20.0,28.2,34.2,length],t)
        def resample(obs):
            v=obs.copy()
            v[0]=v[-1]=.5*(v[0]+v[-1])
            return smooth(CubicSpline(frames,v,bc_type='periodic')(phase),2.75)
        hip=normalize(resample(floor-a[:,1]))
        pitch=normalize(resample(a[:,1]-b[:,1]))
        eye=normalize(resample(b[:,1]-h[:,1]))
        mul=1 if gait=='gallop' else .51
        y=(hip*.089-.029)*mul
        # The lumbar arch peaks as the haunches sweep forward. Keep an
        # independent head channel to reduce the up/down motion of the gaze.
        f[:,0]=pitch*15+np.cos((t-.285)*2*np.pi)*6.0-1.85
        f[:,1]=pitch*11-np.cos((t-.285)*2*np.pi)*7.3-2.85
        f[:,2]=pitch*13-1
        f[:,3]=-22+eye*7-pitch*8
        f[:,4]=-8+eye*5-pitch*6
        f[:,5]=f[:,4]-6
        f[:,6:8]=(f[:,4]+25)[:,None]
        if gait=='fox':
            f[:,3]-=8
            f[:,4]-=3
            f[:,6:8]-=6
        return y,f
    if gait=='bound':
        a=track('rabbit','hip')
        b=track('rabbit','shoulder')
        h=track('rabbit','eye')
        e=track('rabbit','earTip')
        index=tempo([0,.14,.36,.492,.588,.79,.91,1],
                    [4.3,6.65,8.17,9.3,12.8,18.,20.,25.3],t)%21
        def obs(d):return smooth(loop(d,index/21),3.7)
        pitch=normalize(obs(a[:,1]-b[:,1]))
        y=normalize(obs(-a[:,1]))*.074-.009
        # The rabbit is seen from above. Its recorded inclination includes the
        # varying effect of perspective. Preserve the timing, remove that bias.
        f[:,0]=pitch*27+np.cos((t-.71)*2*np.pi)*12
        f[:,1]=pitch*24-np.cos((t-.71)*2*np.pi)*12-1.2
        f[:,2]=pitch*14-3
        f[:,3]=normalize(obs(b[:,1]-h[:,1]))*8.5-18.-pitch*8
        f[:,4]=normalize(obs(b[:,1]-h[:,1]))*5.4-5.-pitch*7
        f[:,5]=f[:,4]
        swept=normalize(obs(np.arctan2(h[:,0]-e[:,0],h[:,1]-e[:,1])))
        f[:,6]=swept*21.5+59.
        f[:,7]=np.roll(f[:,6],1)+1.4
        f[:,8:11]=f[:,0,None]*.85
        return y,f
    raise KeyError(gait)

def canine(id):
    """Average two observed passes. Occluded points have zero weight."""
    j=canter['indices']
    rows=np.array([[p if p else [np.nan,np.nan] for p in row] for row in canter['frames']])
    def coord(i):
        s=rows[:,j.index(i)]
        good=~np.isnan(s[:,0])
        return np.stack([np.interp(np.arange(len(s)),np.where(good)[0],r[good]) for r in s.T],1)
    center=coord(15)*.5+coord(25)*.5
    k=[10,14,20,24][id]
    paw=coord(k)
    heel=coord(k-1)
    u=0 if id<2 else 1
    # Planted intervals for the consistently visible legs in the side passes.
    cuts=[[(7,13,33),(33,39,57)],[(12,19,37),(37,44,61)],
          [(0,7,25),(25,32,45)],[(0,3,21),(21,28,48)]][id]
    # The annotator swaps sides near the first switch of leading forelimb.
    if id==0:
        paw[28:]=coord(14)[28:]
        heel[28:]=coord(13)[28:]
    if id==1:
        paw[28:]=coord(10)[28:]
        heel[28:]=coord(9)[28:]
    v=np.linspace(0,1,45)
    samples=[]
    for start,leave,land in cuts:
        floor=np.mean(paw[start:leave+1,1])
        mid=center[:,0]
        toe=paw-heel
        coords=np.stack([paw[:,0]-mid,paw[:,1]-floor,np.arctan2(toe[:,0],-toe[:,1])],1)
        samples.append(PchipInterpolator(np.arange(leave,land+1),coords[leave:land+1])(leave+(land-leave)*v))
    return np.mean(samples,axis=0)

def swing(leg,gait,v):
    """Flying part of the observed leg, from loaded departure to next contact.
    xy units normalized to the measured travel of this segment, orientation
    of the distal link in radians. A leading leg is not a delayed trailing leg
    when measured in the body frame. Preserve a little of this difference.
    """
    fore=leg<2
    if gait in ['gallop','fox']:
        left=0 if fore else 2
        profiles=[canine(left),canine(left+1)]
        data=profiles[leg%2]*.18+sum(profiles)*.41
        x,y,q=data.T
        # Follow the separate timings of the wolf forelegs through recovery.
        # Only vertical motion can be used robustly when the wolf turns.
        samples=np.linspace(0,1,len(y))
        if fore:
            a=track('wolf','foreA');b=track('wolf','foreB')
            floor=track('wolf','groundY')
            rise=(np.maximum(0,(floor-a[:,1]))+np.maximum(0,(floor-b[:,1])))*.5
            vscale=tempo([0,.11,.44,.72,1],[4.,5.2,8.4,10.45,12.],samples)
            lift=normalize(PchipInterpolator(np.arange(len(rise)),rise)(vscale))
            lift=(lift-lift.min())
            y=.62*(y-y.min())+.38*lift*np.ptp(y)
    elif gait=='trot':
        a=track('trot','fore' if fore else 'hind')
        r=track('trot','wrist' if fore else 'hock')
        mid=(track('trot','hip')+track('trot','withers'))*.5
        z=track('trot','groundY')
        s=np.linspace(7.5 if fore else 6.85,18,42)/len(a)
        x=loop(a[:,0]-mid[:,0],s)
        y=loop(z-a[:,1],s)
        q=loop(np.arctan2(a[:,0]-r[:,0],a[:,1]-r[:,1]),s)
    elif gait=='bound':
        a=track('rabbit','fore' if fore else 'hind')
        r=track('rabbit','hock')
        hip=track('rabbit','hip')
        mid=(hip+track('rabbit','shoulder'))*.5
        grid=np.linspace(0,1,45)
        if fore:
            # One jump from rest. Bring the forelimbs through folded, then
            # use the photographed deployment, contact and loading.
            s=tempo([0,.32,.54,.79,1],[20,23,25.9,27.75,30.5],grid)
        else:
            s=tempo([0,.12,.43,.65,.82,1],[5.,7.1,10.7,14.4,16.3,18.55],grid)
        x=loop(mid[:,0]-a[:,0],s/len(mid))
        y=loop(mid[:,1]-a[:,1],s/len(mid))
        q=loop(np.arctan2(r[:,0]-a[:,0],a[:,1]-r[:,1]),s/len(mid))
    else:
        raise KeyError(gait)
    def interp(data):
        return PchipInterpolator(np.linspace(0,1,len(x)),gaussian_filter1d(data,1.8,mode='nearest'))(v)
    x,y,q=[gaussian_filter1d(d,1.35,mode='nearest') for d in (x,y,q)]
    return interp((x-x.min())/np.ptp(x)),interp((y-y.min())/np.ptp(y)),interp(q)
