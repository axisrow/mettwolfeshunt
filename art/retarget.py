"""Adapt Blender source motions to the winter animals. Run after capture.py.

Variables are world-space bone angles in the sagittal plane plus the position
of the pelvis. Link lengths are inherited from the game skin file and are
invariant. Fit contact patches, source articulation and smoothness together,
over the entire cycle, rather than solving each frame independently.
"""
from pathlib import Path
import numpy as np
from scipy.optimize import minimize
from scipy.interpolate import CubicSpline, PchipInterpolator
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
        self.src=np.load('work/'+name+'-actions.npz')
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
        self.size=.35 if self.hare else 1
        self.vertical=.029 if self.hare else .347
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
        h=self.hare
        x=self.frame
        x.fill(0)
        if h:
            self.select('Running')
            at=t*len(self.raw)
            pitch=self.rel('Hips','Spine.001')
            pelvis=self.b('BackUpLeg_L')[:,1]
            x[:,30]=((curve(pelvis,at)-7.51)*self.vertical-.014)/self.size
            x[:,0]=D*curve(pitch,at)*1.12
            x[:,1]=D*curve(self.rel('Spine','Spine.001'),at)*1.1
            x[:,2]=x[:,1]*.45
            x[:,3]=D*curve(self.rel('Neck','Head'),at)*.84
            x[:,4]=D*(curve(self.rel('Head'),at)*.75-8)
            x[:,5]=x[:,4]
            for i,side in enumerate('LR'):
                x[:,6+i]=D*(curve(self.rel('Ear_'+side),at)*.92-3)
            x[:,8:11]=x[:,0,None]*.85
            return
        gallop=gait=='gallop'
        self.select('Gallop' if gallop else 'Walk')
        at=t*len(self.raw)
        pitch=self.rel('Back','Torso3')
        pelvis=(self.b('BackLeg.L')[:,1]+self.b('BackLeg.R')[:,1])/2
        y=(pelvis-pelvis.mean())*self.vertical
        x[:,30]=curve(y,at)*(.93 if gallop else 1.26)-(.024 if gallop else .008)
        x[:,0]=D*curve(self.rel('Back','Torso2'),at)
        x[:,1]=D*curve(self.rel('Torso','Torso3'),at)
        x[:,2]=D*curve(self.rel('Torso2','Neck1'),at)*.85
        x[:,3]=D*(curve(self.rel('Neck1','Head'),at)*.62-(21 if gallop else 9))
        x[:,4]=D*(curve(self.rel('Head'),at)*.47-(5 if gallop else 3))
        x[:,5]=x[:,4]-.11
        x[:,6:8]=(x[:,4]+(.51 if gallop else .18))[:,None]
        for j,k in enumerate(['Tail3','Tail5','Tail7']):
            w=curve(self.rel(k),at)
            w-=w.mean()
            x[:,8+j]=D*(np.clip(w,-40,40)*[.5,.4,.32][j]-([31,42,41] if gallop else [12,16,12])[j])
    def fit_leg(self,id,gait,start,duration,advance,center):
        h=self.hare
        p=self.legs[id]
        front=id<2
        sign=-1 if id%2==0 else 1
        side='L' if sign<0 else 'R'
        x=self.frame
        # Retime the source's support and suspension separately. Swap hind
        # leads for rotary gallop, keep diagonals paired in the trot.
        phase=(t-start)%1
        u=np.minimum(phase/duration,1)
        v=np.maximum((phase-duration)/(1-duration),0)
        if h:
            left=20 if front else 28
            span=4 if front else 10
        elif gait=='gallop':
            left=[0,5,16,13][id]
            span=[8,8,6,6][id]
            if not front:side='R' if sign<0 else 'L'
        else:
            left=[0,27,43,17][id]
            span=[25,25,26,26][id]
        at=left+u*span+v*(len(self.raw)-span)
        def B(k,tail=0):return self.b(k.replace('$',side),tail)
        def diff(k,l=None):
            return curve(self.rel(k.replace('$',side),l.replace('$',side) if l else None),at)
        if front:
            if h:
                upper=diff('FrontUpLeg_$','FrontLeg_$')
                fore=diff('FrontLeg_$','FrontPaw_$')
                foot=diff('FrontPaw_$')
                heel=B('FrontPaw_$')
            else:
                upper=diff('FrontUpperLeg.$','FrontLowerLeg.$')
                fore=diff('FrontLowerLeg.$','IKFrontLeg.$')
                foot=diff('IKFrontLeg.$','FF.$')
                heel=B('IKFrontLeg.$')
            # The source has no separate metacarpal. Articulate our longer
            # carpus between the source's radius and the tip of its paw.
            x[:,p]=D*np.clip(upper*.42,-32,23)
            x[:,p+1]=D*np.clip(upper*.78,-63,68)
            x[:,p+2]=D*np.clip(fore*.86,-61,64)
            x[:,p+3]=D*np.clip(.7*fore+.41*foot,-93,57)
            x[:,p+4]=D*np.clip(.59*foot,-73,15)
            lift=curve(heel[:,1],at)-(.35 if h else .216)
        else:
            if h:
                thigh=diff('BackUpLeg_$','BackLeg_$')
                shin=diff('BackLeg_$','BackLeg_$.001')
                tarsus=diff('BackLeg_$.001','BackPaw_$')
                foot=diff('BackPaw_$')
                heel=B('BackPaw_$')
            else:
                thigh=diff('BackLeg.$','BackUpperLeg.$')
                shin=diff('BackUpperLeg.$','BackLowerLeg.$')
                tarsus=diff('BackLowerLeg.$','IKBackLeg.$')
                foot=diff('IKBackLeg.$','FFB.$')
                heel=B('IKBackLeg.$')
            x[:,p]=D*np.clip(thigh*.86,-53,73)
            x[:,p+1]=D*np.clip(shin*.8,-60,64)
            x[:,p+2]=D*np.clip(tarsus*.83,-97,63)
            x[:,p+3]=D*np.clip(.64*foot,-93,11)
            lift=curve(heel[:,1],at)-(.44 if h else .204)
        # Ground contact in world space means constant backwards velocity
        # relative to the animal. Use the original flight trajectory between
        # take-off and landing, and allow for the different stride lengths.
        foot=self.paws[id]
        pad=self.r[foot,1]
        span=advance*duration
        f0=center+span/2
        f1=center-span/2
        z=-curve(heel[:,0],at)
        if h: scale=.024 if front else .03
        elif gait=='gallop':scale=.41 if front else .425
        else:scale=.48 if front else .34
        z=(z-(np.max(z)+np.min(z))*.5)*scale+center
        # Blend to contact-velocity tangents to avoid backward snaps on lift.
        wing=np.minimum(v,1-v)
        blend=s(0,.205,wing)
        line=np.where(v<.5,f1-advance*v*(1-duration),f0+advance*wing*(1-duration))
        target=np.where(phase<=duration,f0-advance*phase,line*(1-blend)+z*blend)
        y=pad+np.maximum(0,lift)*self.vertical
        weight=np.where(phase<=duration,1,s(.112,.0,wing))
        y=pad+(y-pad)*(1-weight)
        # Extend through the hip and hock at toe-off. A hare in a full
        # bound brings the hind feet farther aft than the smaller rabbit.
        if not front and (h or gait=='gallop'):
            push=s(.0,.245 if h else .17,v)*s(.635 if h else .445,.39 if h else .245,v)
            target=target*(1-push)+(-.42 if h else -.946)*push
            y=y*(1-push)+(.088 if h else .207)*push
            for j,deg in enumerate(([-69,-86,-42,-37] if h else [-36,-69,-38,-53])):
                x[:,p+j]=x[:,p+j]*(1-push)+push*(deg-(self.phi[p+j+1] if j!=3 else 82))*D
        if front and h:
            # Keep the elbows below the shoulder in the extended flight.
            lift_f=s(.315,.462,v)*s(.884,.67,v)
            for j,deg in enumerate([45,8,66,55,60]):
                bind=self.phi[p+j+1] if j!=4 else 82
                x[:,p+j]=x[:,p+j]*(1-lift_f)+lift_f*(deg-bind)*D
        return join([target,y]),weight

    def solve(self,gait):
        h=self.hare
        if h:
            starts=[.584,.624,.858,.869]
            durations=[.105,.105,.167,.167]
            advance=1.89
            centers=[.143,.152,-.082,-.087]
        elif gait=='gallop':
            starts=[0,.123,.629,.507]
            durations=[.16,.16,.152,.152]
            advance=3.96
            centers=[.381,.425,-.303,-.266]
        else:
            starts=[0,.5,.5,0]
            durations=[.324,.324,.314,.314]
            advance=1.88
            centers=[.365,.365,-.352,-.352]
        self.body(gait)
        vals=[self.fit_leg(i,gait,starts[i],durations[i],advance,centers[i]) for i in range(4)]
        ref=gaussian_filter1d(self.frame,1.15,axis=0,mode='wrap')
        pos=np.stack([a[0] for a in vals],axis=1)
        contact=join([a[1] for a in vals])
        # Relative bend limits on scapula, elbow, carpus, toes, stifle and
        # hock. Angles are measured from a vertical line towards the muzzle.
        rules=[]
        for i,k in enumerate(self.legs):
            if i<2:
                rules.extend([(k,k+1,-115,-19),(k+1,k+2,11,101),(k+2,k+3,-64,10),
                              (k+3,k+4,3,111)])
            else:
                rules.extend([(k,k+1,-125 if h else -105,-10),(k+1,k+2,15,134 if h else 109),
                              (k+2,k+3,-28 if h else -9,122)])
        a,b,lo,hi=np.array(rules).T
        a=a.astype(int);b=b.astype(int)
        phi=self.phi[np.arange(29).clip(None,27)+1]
        phi[self.paws]=82
        low=(lo-phi[b]+phi[a])*D
        high=(hi-phi[b]+phi[a])*D
        w=np.array([5,6,6,8,7,5,4,4,5,5,5]+[1.9,.85,.85,.78,.65]*2+[.9,1,.75,.7]*2+[22,18])
        # Bound segment inclinations as well as relative joint flexion.
        cap=np.full((2,29),0.0)
        cap[0]=-175;cap[1]=175
        for k in (11,16):
            cap[:,k:k+5]=np.array([[-5,57],[-84,42],[-52,83],[-76,73],[-6,103]]).T
        for k in (21,25):
            cap[:,k:k+4]=np.array([[-72 if h else -44,92 if h else 84],
                                     [-105 if h else -97,29 if h else 14],
                                     [-76 if h else -52,98 if h else 83],[-25,102]]).T
        cap=(cap-phi)*D
        cap[0,:11]=-4;cap[1,:11]=4
        # More weight on level paws at contact and steady, natural backs.
        reg=np.broadcast_to(w,(N,31)).copy()**2
        reg[:,self.paws]+=contact**2*125
        ref[:,self.paws]*=1-contact
        W1=np.array([.78]*3+[.14]*8+[.23]*18+[4,3])**2
        W2=np.array([19]*3+[1.95]*8+[6,6,5,5,5]*2+[6]*8+[36,37])**2
        scale=self.size
        target_w=np.zeros((N,4,2))
        target_w[:,:,0]=(3.8+contact*44)**2/scale**2
        target_w[:,:,1]=(6.6+contact*83)**2/scale**2
        front=self.paws
        tip=[.055,.055,.053,.053] if h else [.066,.066,.059,.059]
        near=[-.009]*4 if h else [-.021]*4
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
            clear=np.array([.037,.037,.026,.026]) if h else np.array([.084,.084,.085,.085])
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
    wolf=Motion('wolf')
    hare=Motion('hare')
    save('trot',wolf.solve('trot'))
    save('gallop',wolf.solve('gallop'))
    save('bound',hare.solve('bound'))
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
    Path('assets/gaits.motion').write_text(json.dumps(out,separators=(',',':')))

