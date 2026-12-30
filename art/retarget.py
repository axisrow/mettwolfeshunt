"""Adapt Blender source motions to the winter animals. Run after capture.py.

Variables are world-space bone angles in the sagittal plane plus the position
of the pelvis. Link lengths are inherited from the game skin file and are
invariant. Fit contact patches, source articulation and smoothness together,
over the entire cycle, rather than solving each frame independently.
"""
from pathlib import Path
import json
import sys
import numpy as np
from scipy.optimize import minimize
from scipy.interpolate import CubicSpline, PchipInterpolator
try:
    from . import tracking
except ImportError:
    import tracking
from scipy.ndimage import gaussian_filter1d
import json

D=np.pi/180
N=64
t=np.arange(N)/N
out={}
def curve(a,x,loop=True):
    if loop:
        return CubicSpline(np.arange(len(a)+1),np.r_[a,a[:1]],bc_type='periodic')(x%len(a))
    return CubicSpline(np.arange(len(a)),a)(np.clip(x,0,len(a)-1))
def join(a):return np.stack(a,axis=-1)
def rot(v):
    x,y=v.T
    return np.unwrap(np.arctan2(-x,-y))/D
def d(a):return (a+180)%360-180
def s(a,b,x):
    v=np.clip((x-a)/(b-a),0,1)
    return v*v*(3-2*v)
def stretch(times,from_,span):
    return from_+times*span
class Motion:
    def __init__(self,name):
        self.name=name
        self.hare=name=='hare'
        # The boar and the opossum have calculated cycles, not filmed sources.
        self.bare=name=='opossum'
        self.src=np.load('work/'+name+'-actions.npz') if name not in ('boar','opossum') else None
        path='assets/'+name+'.skin'
        rest=np.fromfile(path,dtype='<f4',count=29*4,offset=12).reshape(-1,4).astype(float)
        self.parent=rest[:,0].astype(int)
        self.r=rest[:,[3,2]]*[-1,1]
        self.dv=self.r-self.r[self.parent]
        self.dv[0]=0
        self.lengths=np.linalg.norm(self.dv,axis=1)
        self.phi=np.arctan2(self.dv[:,0],-self.dv[:,1])/D
        self.frame=np.zeros((N,31))
        self.legs=[11,16,21,25]
        self.paws=[15,20,24,28]
        self.size={'wolf':1.,'hare':.35,'roe':.96,'boar':.80,'fox':.513,'opossum':.40}[name]

    def select(self,name):
        self.raw=self.src[name].astype(float)
        # Quaternius GLB has no repeated closing frame. Dammer has an
        # identical last key. Preserve the transition from the last to first.
        if self.hare and len(self.raw)>1:self.raw=self.raw[:-1]
        if name in ['Walk','Gallop']:
            self.raw=np.concatenate([self.raw,(.5*self.raw[-1:]+.5*self.raw[:1])])
        self.clip=name
    def b(self,key,tail=0,raw=None):
        data=self.raw if raw is None else raw
        return data[:,list(self.src['names']).index(key),tail,1:]
    def rel(self,n1,n2=None):
        def fn(data):
            a=self.b(n1,0,data)
            b=self.b(n2,0,data) if n2 else self.b(n1,1,data)
            return rot(b-a)
        result=fn(self.raw)-fn(self.src['rest'][None,...])
        return result-round(result[0]/360)*360
    def xy(self,x):
        pos=np.zeros((N,29,2))
        pos[:,0]=self.r[0]+x[:,29:]*self.size
        ca=np.cos(x[:,:29])
        sa=np.sin(x[:,:29])
        # Each joint is affected only by the orientation of its parent.
        dp=self.dv[None,:,:]
        c=ca[:,self.parent]
        u=sa[:,self.parent]
        dv=np.stack([dp[:,:,0]*c-dp[:,:,1]*u,dp[:,:,0]*u+dp[:,:,1]*c],axis=-1)
        for j in range(1,29):
            pos[:,j]=pos[:,self.parent[j]]+dv[:,j]
        return pos,dv
    def body(self,gait):
        """Apply the subject's measured motion first. Adapt the articulated
        body to the slope of the spine and each species' range of movement."""
        x=self.frame
        x.fill(0)
        if gait=='opossum':
            # A low plantigrade scurry: the hind pair pushes almost together
            # and the fore pair follows. Head and long tail stay level.
            u=np.cos(2*np.pi*(t-.07));v=np.sin(2*np.pi*(t-.07))
            x[:,30]=(-.014+.012*u)/self.size
            for j,angle in enumerate([3.4*u-.4,3.6*u-.5,2.8*u-.2,3.2*v,2.4*v,2.4*v,1.4,1.4]):
                x[:,j]=D*angle
            for j in range(3):x[:,8+j]=D*(-7-2.4*np.sin(2*np.pi*(t-j*.07)))
            return
        if gait=='boar':
            # Stockier animal with less flexion and more of a rolling canter.
            u=np.cos(2*np.pi*(t-.135))
            v=np.sin(2*np.pi*(t-.14))
            x[:,30]=(-.027+.026*u-.011*np.cos(4*np.pi*(t-.12)))/self.size
            for j,angle in enumerate([-3.8*u-.5,-4*u-1,-3*u,-4*v-7,1.-4*v,1.-4*v,14.-3*v,16.-4*v]):
                x[:,j]=D*angle
            for j in range(3):x[:,8+j]=D*(-18-14*np.sin(2*np.pi*(t-j*.053)))
            return
        self.select('Running' if self.hare else 'Walk' if gait=='trot' else 'Gallop')
        at=t*len(self.raw)
        if gait=='roe':
            at=(at+20)%len(self.raw)
            pitch=self.rel('Back','Torso3')
            height=(self.b('BackLeg.L')[:,1]+self.b('BackLeg.R')[:,1])/2
            x[:,30]=(tracking.normalize(curve(height,at))*.105-.012)/self.size
            x[:,0]=D*curve(self.rel('Back','Torso2'),at)*.72
            x[:,1]=D*curve(self.rel('Torso','Torso3'),at)*.8
            x[:,2]=D*curve(self.rel('Torso2','Neck1'),at)*.74
            x[:,3]=D*(curve(self.rel('Neck1','Head'),at)*.5-15)
            x[:,4]=D*(curve(self.rel('Head'),at)*.4-5)
            x[:,5]=x[:,4]
            x[:,6:8]=(x[:,4]+.52)[:,None]
            x[:,8:11]=x[:,0:1]-.08
            return
        y,f=tracking.body(t,gait)
        x[:,30]=y/self.size
        x[:,:11]=f*D
        if self.hare:
            # One photographed hop is retimed into a continuous half-bound.
            # Extend the dorsum in the long flight, round it in collected flight.
            x[:,30]+=np.cos((t-.255)*np.pi*2)*.012/self.size
            x[:,0]+=D*curve(self.rel('Hips','Spine.001'),at)*.17
            x[:,1]+=D*curve(self.rel('Spine','Spine.001'),at)*.12
            for i,side in enumerate('LR'):
                x[:,6+i]+=D*tracking.central(curve(self.rel('Ear_'+side),at))*.21
            return
        for j,k in enumerate(['Tail3','Tail5','Tail7']):
            w=tracking.central(curve(self.rel(k),at))
            base=[-14,-22,-19] if gait=='trot' else [-29,-40,-41]
            if gait=='fox':base=[-27,-27,-25]
            x[:,8+j]=D*(np.clip(w,-34,34)*[.43,.37,.31][j]+base[j])
    def fit_leg(self,id,gait,start,duration,advance,f0):
        """All paired contacts share one biomechanical profile per limb type.
        The film supplies the path and the distal orientation during recovery.
        Source rigs and joint limits disambiguate foreshortened joints."""
        h=self.hare
        bare=self.bare
        p=self.legs[id]
        front=id<2
        foot=self.paws[id]
        pad=self.r[foot,1]
        x=self.frame
        phase=(t-start)%1
        u=np.minimum(phase/duration,1)
        v=np.maximum((phase-duration)/(1-duration),0)
        f1=f0-advance*duration
        size=self.size
        # Reference flexion at contact, mid stance, unweighting, swing and
        # pre-strike. Columns are inclinations of segments from plumb and toe
        # inclination from horizontal. Constants are in degrees.
        if front:
            if gait=='trot':
                profile=[[42,12,39,34,0],[27,-32,23,21,0],[10,-58,-4,-1,0],
                         [10,-64,-10,-20,-25],[13,-60,12,-28,-48],
                         [17,-48,32,1,-29],[28,-27,46,31,-16],[39,3,44,41,0]]
                rear,reach,high=-.082,.071,.091
            elif h:
                profile=[[41,6,45,36,0],[25,-41,24,17,0],[7,-64,-17,-21,0],
                         [6,-70,-19,-44,-43],[12,-70,-4,-46,-60],
                         [26,-45,27,-16,-41],[42,-4,63,46,-12],[49,23,64,59,1]]
                rear,reach,high=-.075,.062,.105
            elif gait=='boar':
                profile=[[42,-12,44,37,0],[29,-41,19,14,0],[7,-58,-11,-11,0],
                         [6,-69,-15,-29,-29],[5,-67,6,-36,-52],
                         [21,-42,33,12,-31],[32,-19,42,30,-15],[42,-4,54,46,4]]
                rear,reach,high=-.077,.091,.121
            elif gait=='roe':
                profile=[[41,9,38,33,0],[27,-33,24,15,0],[10,-60,-5,-12,0],
                         [8,-68,-20,-43,-35],[8,-71,26,-32,-53],
                         [22,-53,43,-17,-54],[32,-28,53,6,-17],[45,13,51,43,3]]
                rear,reach,high=-.134,.129,.256
            elif bare:
                # A flat hand: the palm rolls from the toes to the heel and
                # lifts heel-first. The last column stays near the horizon.
                profile=[[46,10,55,74,10],[30,-14,22,90,0],[14,-48,-10,96,-14],[8,-56,-18,84,-24],
                         [20,-40,26,62,-26],[36,-12,56,56,-16],[46,6,60,64,-4],[48,12,54,72,8]]
                rear,reach,high=-.17,.20,.17
            else:
                profile=[[44,9,43,37,0],[27,-32,25,25,0],[11,-66,-13,-10,0],
                         [4,-74,-22,-48,-46],[6,-74,-5,-63,-72],
                         [20,-56,30,-15,-42],[35,-24,57,38,-13],[45,18,60,54,0]]
                rear,reach,high=-.148,.169,.176
        else:
            if gait=='trot':
                profile=[[49,-12,32,0],[28,-40,8,0],[2,-64,-13,0],
                         [-3,-65,-25,-33],[14,-64,-9,-41],
                         [38,-58,17,-37],[54,-38,37,-25],[60,-15,43,-6]]
                rear,reach,high=-.085,.06,.114
            elif h:
                profile=[[79,-18,65,0],[35,-65,43,0],[-37,-89,-14,-13],
                         [-62,-89,-41,-85],[-63,-83,-49,-96],
                         [-45,-92,-33,-87],[47,-85,41,-47],[81,9,79,-4]]
                rear,reach,high=-.122,.048,.125
            elif gait=='boar':
                profile=[[36,-18,27,0],[24,-41,13,0],[-2,-60,-16,0],
                         [-12,-61,-23,-36],[-11,-68,-30,-57],
                         [11,-66,-7,-45],[38,-42,18,-23],[52,-9,45,-8]]
                rear,reach,high=-.087,.077,.118
            elif gait=='roe':
                profile=[[45,-18,26,0],[23,-46,5,0],[-1,-57,-16,0],
                         [-19,-68,-40,-39],[-29,-66,-37,-59],
                         [4,-69,-27,-69],[40,-55,16,-42],[68,-19,43,-13]]
                rear,reach,high=-.275,.137,.205
            elif bare:
                # A long sole hinges on the toes at the end of stance.
                profile=[[52,6,80,10],[34,-18,90,0],[8,-46,116,-26],[2,-54,122,-32],
                         [30,4,96,-26],[48,6,76,-12],[52,4,74,-2],[54,8,78,8]]
                rear,reach,high=-.20,.16,.15
            else:
                profile=[[51,-8,29,0],[25,-36,3,0],[-12,-60,-25,0],
                         [-29,-68,-38,-54],[-34,-68,-41,-70],
                         [-11,-78,-17,-59],[31,-67,25,-36],[66,-10,58,-11]]
                rear,reach,high=-.258,.125,.211
        # A periodised cubic avoids plateaus from clamping a joint angle.
        steps=[0,.5,1,1.12,1.255,1.456,1.665,1.846,2]
        vals=np.asarray(profile+[profile[0]],float)
        key=CubicSpline(steps,vals,bc_type='periodic')(u+v)
        bind=self.phi[p+1:foot+1]
        key[:,:-1]-=bind
        blend=s(.005,.15,v)*s(1,.875,v)
        if gait in ['roe','fox','gallop','trot','bound']:
            side='L' if id%2==0 else 'R'
            if h:
                src_start,span=(20,4) if front else (28,10)
                chain=(['FrontUpLeg_$','FrontLeg_$','FrontPaw_$'] if front else
                       ['BackUpLeg_$','BackLeg_$','BackLeg_$.001','BackPaw_$'])
            else:
                if gait=='roe':
                    src_start,span=[22,19,14,11][id],[5,5,6,6][id]
                elif gait=='trot':
                    src_start,span=[0,27,43,17][id],[25,25,26,26][id]
                else:
                    src_start,span=[0,5,14,16][id],[8,8,6,6][id]
                chain=(['FrontUpperLeg.$','FrontLowerLeg.$','IKFrontLeg.$'] if front else
                       ['BackLeg.$','BackUpperLeg.$','BackLowerLeg.$','IKBackLeg.$'])
            at=src_start+u*span+v*(len(self.raw)-span)
            ratio=blend*(.39 if gait=='roe' else .17 if h else .13)
            for i in range(len(chain)-1):
                k=i+int(front)
                rot=curve(self.rel(chain[i].replace('$',side),chain[i+1].replace('$',side)),at)
                key[:,k]+=np.clip(rot-key[:,k],-36,36)*ratio
        if gait in ['roe','boar'] or bare:
            swing_x=.5-.5*np.cos(np.clip((v-.14)/.7,0,1)*np.pi)
            swing_y=np.maximum(0,np.sin(v*np.pi))**1.45
        else:
            sx,sy,q=tracking.swing(id,gait,v)
            # Pull the pads aft before protraction. Tune the time in the air
            # independently from the contact speed. A hare holds its hind feet
            # swept back until the forefeet land.
            a,b=(.135,.865) if front else (.19,.88)
            if gait=='trot':a,b=.11,.88
            if h and not front:a,b=.36,.896
            ease=.5-.5*np.cos(np.clip((v-a)/(b-a),0,1)*np.pi)
            swing_x=sx*.71+ease*.29
            swing_y=sy*.65+.35*np.sin(v*np.pi)
            if h:
                swing_y=(.32*sy+.68*np.sin(v*np.pi)**1.35) if front else (.6*sy+.4*np.sin(v*np.pi)**1.5)
            if not (h and front):
                # Correct the ankle with the measured direction of the wrist
                # or hock into the toe. Limit the effect of ambiguous feet.
                key[:,-2]+=np.clip(q/D-key[:,-2]-bind[-1],-37,37)*blend*.46
        x[:,p:foot+1]=key*D
        lo=f1+rear*(size if not h else 1.)
        hi=f0+reach*(size if not h else 1.)
        arc=lo+(hi-lo)*swing_x
        # Hermite blend into constant ground velocity and a rounded toe-off.
        width=.17 if h else .155
        turn=advance*(1-duration)
        out=f1-turn*v/(1+v*turn/(f1-lo))
        ins=f0+turn*(1-v)/(1+(1-v)*turn/(hi-f0))
        arc=out+(arc-out)*s(0,width,v)
        arc=ins+(arc-ins)*s(1,1-width,v)
        target=np.where(phase<=duration,f0-advance*phase,arc)
        weight=np.where(phase<=duration,1,s(.057,0,np.minimum(v,1-v)))
        height=high*(size if not h else 1)
        y=pad+height*swing_y*s(0,.154,v)*s(1,.85,v)
        return join([target,y]),weight
    def solve(self,gait):
        h=self.hare
        bare=self.bare
        spec=tracking.strides[gait]
        starts=spec['strike']
        durations=spec['stance']
        advance=spec['stride']
        self.body(gait)
        vals=[self.fit_leg(i,gait,starts[i],durations[i],advance,spec['touch'][i]) for i in range(4)]
        ref=gaussian_filter1d(self.frame,1.45,axis=0,mode='wrap')
        pos=np.stack([a[0] for a in vals],axis=1)
        contact=join([a[1] for a in vals])
        # Exact diagonal symmetry in trot and simultaneous hind thrust during
        # the bound. Keep the two staggered contacts of a rotary gallop.
        mirror=np.r_[0:11,16:21,11:16,25:29,21:25,29:31]
        if gait=='trot':
            ref=(ref+np.roll(ref[:,mirror],N//2,axis=0))*.5
        if h:
            ref[:,21:25]=ref[:,25:29]=.5*(ref[:,21:25]+ref[:,25:29])

        # Relative bend limits on scapula, elbow, carpus, toes, stifle and
        # hock. Angles are measured from a vertical line towards the muzzle.
        rules=[]
        for i,k in enumerate(self.legs):
            if i<2:
                # Plantigrade feet fold their palm or sole instead of a pastern.
                rules.extend([(k,k+1,-115,-19),(k+1,k+2,11,101),
                              (k+2,k+3,-10,112) if bare else (k+2,k+3,-64,10),
                              (k+3,k+4,-30,32) if bare else (k+3,k+4,3,111)])
            else:
                rules.extend([(k,k+1,-125 if h else -105,-10),(k+1,k+2,15,134 if h else 109),
                              (k+2,k+3,-72,28) if bare else (k+2,k+3,-28 if h else -9,122)])
        a,b,lo,hi=np.array(rules).T
        a=a.astype(int);b=b.astype(int)
        phi=self.phi[np.arange(29).clip(None,27)+1]
        phi[self.paws]=90 if bare else 82
        low=(lo-phi[b]+phi[a])*D
        high=(hi-phi[b]+phi[a])*D
        w=np.array([8,8,8,10,9,6,4,4,5,5,5]+[2.15,1.26,1.1,1.18,.92]*2+[1.4,1.5,1.2,1.1]*2+[35,28])
        # Bound segment inclinations as well as relative joint flexion.
        cap=np.full((2,29),0.0)
        cap[0]=-175;cap[1]=175
        for k in (11,16):
            cap[:,k:k+5]=(np.array([[-22,57],[-84,42],[-52,83],[45,102],[-35,20]]) if bare else
                np.array([[-5,57],[-84,42],[-52,83],[-76,73],[-6,103]])).T
        for k in (21,25):
            cap[:,k:k+4]=(np.array([[-44,92],[-97,29],[62,132],[-40,20]]) if bare else
                np.array([[-72 if h else -44,92 if h else 84],[-105 if h else -97,29 if h else 14],
                          [-76 if h else -52,98 if h else 83],[-25,102]])).T
        cap=(cap-phi)*D
        cap[0,:11]=-4;cap[1,:11]=4
        # More weight on level paws at contact and steady, natural backs.
        reg=np.broadcast_to(w,(N,31)).copy()**2
        reg[:,self.paws]+=contact**2*125
        ref[:,self.paws]*=1-contact
        W1=np.array([.78]*3+[.14]*8+[.23]*18+[4,3])**2
        W2=np.array([38]*3+[12]*8+[10,10,11,11,11]*2+[11]*8+[77,96])**2
        scale=self.size
        target_w=np.zeros((N,4,2))
        target_w[:,:,0]=(7.5+contact*63)**2/scale**2
        target_w[:,:,1]=(10.2+contact*101)**2/scale**2
        front=self.paws
        tip=[.049,.049,.048,.048] if h else np.ones(4)*(.014 if bare else (.04 if gait=='roe' else .066)*scale)
        near=[-.009]*4 if h else np.ones(4)*(-.012 if bare else -.021*scale)
        def energy(q):
            x=q.reshape(N,31)
            r=x-ref
            E=(r*r*reg).sum()
            g=r*reg
            d1=x-np.roll(x,1,axis=0)
            q1=W1*d1
            g+=q1-np.roll(q1,-1,axis=0)
            E+=(d1*q1).sum()
            d2=d1-np.roll(d1,-1,axis=0)
            q2=W2*d2
            g+=q2*2-np.roll(q2,1,axis=0)-np.roll(q2,-1,axis=0)
            E+=(d2*q2).sum()
            dif=x[:,b]-x[:,a]
            e=dif-np.clip(dif,low,high)
            coeff=336
            g[:,b]+=e*coeff
            g[:,a]-=e*coeff
            E+=(e*e*coeff).sum()
            diff=x[:,:29]-np.clip(x[:,:29],cap[0],cap[1])
            E+=(diff*diff*75).sum()
            g[:,:29]+=diff*75
            P,V=self.xy(x)
            root=P[:,front]
            dev=root-pos
            dp=np.zeros_like(P)
            dp[:,front]=dev*target_w
            E+=(dev**2*target_w).sum()
            pad=self.r[front,1]-.004*scale
            angle=x[:,front]
            sa,ca=np.sin(angle),np.cos(angle)
            for toe in [tip,near]:
                dy=sa*toe-ca*pad
                e=np.minimum(root[:,:,1]+dy-.001*scale,0)
                c=4800/(scale*scale)
                E+=(e**2*c).sum()
                dp[:,front,1]+=e*c
                g[:,front]+=e*c*(ca*toe+sa*pad)
            # Check that the calcaneus never digs below the surface.
            rails=[14,19,23,27]
            clear=np.array([.037,.037,.026,.026]) if h else np.array([.005]*4 if bare else [.084,.084,.085,.085])*scale
            hock=np.minimum(P[:,rails,1]-clear,0)
            E+=(hock*hock*2500/scale**2).sum()
            dp[:,rails,1]+=hock*2500/scale**2
            # Pull back the 2D contact gradients through forward kinematics.
            for j in range(28,0,-1):
                parent=self.parent[j]
                g[:,parent]+=V[:,j,0]*dp[:,j,1]-V[:,j,1]*dp[:,j,0]
                dp[:,parent]+=dp[:,j]
            g[:,29:]+=dp[:,0]*scale
            return E,2*g.ravel()
        # Scaling the variables improves L-BFGS convergence for small paws.
        mult=np.array([.3,.4,.7]+[1]*8+[.6,.6,.7,.9,1.2]*2+[.55,.7,.8,1.2]*2+[.19,.18])
        def objective(q):
            E,g=energy((q.reshape(N,31)*mult).ravel())
            return E,(g.reshape(N,31)*mult).ravel()
        res=minimize(objective,(ref/mult).ravel(),jac=True,method='L-BFGS-B',
                     options={'maxiter':500,'ftol':.000000016,'maxcor':12})
        x=res.x.reshape(N,31)*mult
        if gait=='trot':x=(x+np.roll(x[:,mirror],N//2,axis=0))*.5
        if h:x[:,21:25]=x[:,25:29]=(x[:,21:25]+x[:,25:29])*.5
        world,V=self.xy(x)
        dev=np.abs(world[:,self.paws]-pos)[contact>.96]
        print(gait,'cost',round(res.fun,2),'n',res.nit,'plant error mm',np.round(dev.max(axis=0)*1000,1),'mean',np.round(dev.mean(axis=0)*1000,2))
        print('pelvis Y',world[:,0,1].min().round(3),world[:,0,1].max().round(3))
        print('range',np.round(np.stack((x.min(0),x.max(0)),1)[[0,1,2,11,12,13,14,15,21,22,23,24]]/D,0).T.astype(int))
        x[:,29:]*=scale
        return x
    def stationary(self,gait):
        # Rest contacts for feeding and crouching are anchored to the ground
        # while the shoulders descend. No scaling, world-space translations
        # only at the root. Preserve the distal angle of each paw.
        h=self.hare
        pose=np.zeros(31)
        if h:
            high=gait=='listen'
            pitch=(36 if high else 23)
            pose[:5]=[pitch,pitch*.68,5,12 if high else 1,9 if high else -8]
            pose[6:8]=[-5 if high else 27]*2
            pose[8:11]=pitch
            pose[30]=(-.117 if high else -.092)/self.size
            for i in [11,16]:
                pose[i:i+4]=[6,-19,-2,0]
            for i in [21,25]:
                pose[i:i+3]=[38,-9,21]
            foot=np.array([.146,.146,-.054,-.054])
        else:
            pose[:5]=[-6,-14,-32,-86,-50]
            pose[5]=-56
            pose[6:8]=-39
            pose[8:11]=[4,6,7]
            pose[30]=-.02
            for k in [11,16]:
                pose[k:k+4]=[-1,-12,32,14]
            for k in [21,25]:
                pose[k:k+3]=[5,-3,6]
            foot=np.array([.455,.405,-.485,-.521])
        pose[:29]*=D
        g=np.full(31,1.)
        g[:11]=2.4
        g[29:]=14
        g[self.paws]=20
        g[[14,19,23,27]]=1.9
        from scipy.optimize import least_squares
        def residual(q):
            a=self.r.copy()
            a[0]+=q[29:]*self.size
            for j in range(1,29):
                i=self.parent[j]
                u,v=self.dv[j]
                s,c=np.sin(q[i]),np.cos(q[i])
                a[j]=a[i]+[c*u-s*v,s*u+c*v]
            tips=a[self.paws]
            dp=(tips-np.stack((foot,self.r[self.paws,1]),axis=1))*310/self.size
            limits=[]
            for j in [11,16,21,25]:
                front=j<20
                k=j+1 if front else j
                bend=q[k+1]-q[k]+D*(self.phi[k+2]-self.phi[k+1])
                limits.extend([np.maximum(0,(bend if front else -bend)-(134 if h else 114)*D)*38,
                               np.maximum(0,abs(q[k+2]-q[k+1])-(51 if front else 42)*D)*24])
            if not h:
                # The lowest point of the muzzle rests on the captured hare.
                u,v=.207,-.078
                c,s=np.cos(q[4]),np.sin(q[4])
                muzzle=a[4]+[c*u-s*v,s*u+c*v]
                limits.extend([(muzzle[1]-.12)*42,(muzzle[0]-.67)*19])
            return np.r_[(q-pose)*g,dp.ravel(),limits]
        sol=least_squares(residual,pose,ftol=1e-8)
        return sol.x

    def gesture(self,name,count):
        self.select(name)
        x=np.zeros((count,31))
        at=np.linspace(0,len(self.raw)-1,count)
        def channel(i,k,k2=None,scale=1):
            x[:,i]=curve(self.rel(k,k2),at,False)*D*scale
        if self.hare:
            channel(0,'Hips','Spine.001',.61)
            channel(1,'Spine','Spine.001',.53)
            channel(2,'Neck','Head',.27)
            channel(3,'Neck','Head',.67)
            channel(4,'Head',scale=.64)
            for i,side in enumerate('LR'):
                channel(6+i,'Ear_'+side,scale=.77)
        else:
            channel(0,'Back','Torso2',.69)
            channel(1,'Torso','Torso3',.69)
            channel(2,'Torso3','Neck1',.58)
            channel(3,'Neck1','Head',1.0)
            channel(4,'Head',scale=1.0)
            for i in [8,9,10]:
                channel(i,'Tail'+str(i*2-13),scale=.22)
            for i,side in enumerate('LR'):
                channel(12+i*5,'FrontUpperLeg.'+side,'FrontLowerLeg.'+side,.64)
                channel(13+i*5,'FrontLowerLeg.'+side,'IKFrontLeg.'+side,.71)
                channel(14+i*5,'IKFrontLeg.'+side,'FF.'+side,.57)
                channel(21+i*4,'BackLeg.'+side,'BackUpperLeg.'+side,.69)
                channel(22+i*4,'BackUpperLeg.'+side,'BackLowerLeg.'+side,.74)
                channel(23+i*4,'BackLowerLeg.'+side,'IKBackLeg.'+side,.66)
        return x
def save(k,v):
    out[k]=np.round(v,5).tolist()
if __name__=='__main__':
    path=Path('assets/gaits.motion')
    if len(sys.argv)>1:
        # A calculated cycle needs no filmed capture. Recompute that one
        # gait and merge it, leaving every other entry of the file as it is.
        kind=sys.argv[1]
        save(kind,Motion(kind).solve(kind))
        path.write_text(json.dumps({**json.loads(path.read_text()),**out},separators=(',',':')))
        sys.exit()
    wolf=Motion('wolf')
    hare=Motion('hare')
    save('trot',wolf.solve('trot'))
    save('gallop',wolf.solve('gallop'))
    save('bound',hare.solve('bound'))
    for species in ('roe','boar','fox'):
        creature=Motion(species)
        save(species,creature.solve(species))
    opossum=Motion('opossum')
    save('opossum',opossum.solve('opossum'))
    for clip,label,n in [('Idle','rest',36),('Idle_2_HeadLow','sniff',62),('Eating','eat',61),('Attack','strike',33),('Gallop_Jump','vault',45)]:
        save(label,wolf.gesture(clip,n))
    for key in ['listen','sit','feed']:
        rig=wolf if key=='feed' else hare
        base=rig.stationary(key)
        base[29:]*=rig.size
        print(key, np.round(base[:29]/D,1),base[29:])
        save(key+'Pose',base[None])
    save('listen',hare.gesture('Guarding',73))
    save('sit',hare.gesture('Sitting.000',88))
    path.write_text(json.dumps(out,separators=(',',':')))

