"""Paint the opossum's coat from its anatomical profile in wildlife.py.

The plate is the side elevation in the profile's own pixel coordinates, which is
also the planar UV chart of the skin. Every marking is drawn from the tables that
loft the body, ears, limbs and tail, so the coat cannot drift off the mesh.
Run from the repository root after art/wildlife.py: python3 art/coat.py
"""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter, map_coordinates
sys.path.insert(0,str(Path(__file__).parent))
from sculpt import smooth
from wildlife import opossum as a

W,H=1536,1024
rng=np.random.default_rng(1863)
X,Y=np.meshgrid(np.arange(W,dtype='f'),np.arange(H,dtype='f'))

def outline(table,vertical=False):
    """Approximate signed distance in pixels to a loft seen from the side."""
    t=np.array(table,dtype='f')
    s,across=(Y,X) if vertical else (X,Y)
    lo,hi,r=np.moveaxis(PchipInterpolator(t[:,0],t[:,1:4])(s),-1,0)
    ry=(hi-lo)*.5
    d=(np.abs((across-(hi+lo)*.5)/ry)-1)*ry
    return np.maximum(d,np.maximum(t[0,0]-s,s-t[-1,0]))

rag=gaussian_filter(rng.standard_normal((H,W)).astype('f'),(1.1,2.4))*2.4
def cover(d,grow=0,soft=1.4):
    return smooth(soft,-soft,d+grow+rag)
def streaks(angle,along,across):
    """Strand noise: fine across the hair, continuous along it."""
    c,s=np.cos(angle),np.sin(angle)
    u=(X*c+Y*s)%W; v=(Y*c-X*s)%H
    n=gaussian_filter(rng.standard_normal((H,W)).astype('f'),(across,along),mode='wrap')
    return np.clip(.5+.21*n/n.std(),0,1)
def tint(base,other,t):
    return base*(1-np.clip(t,0,1)[...,None])+other*np.clip(t,0,1)[...,None]
def over(img,colour,alpha):
    return img*(1-alpha[...,None])+colour*alpha[...,None]

body,ear,tail=outline(a['body']),outline(a['ear'],True),outline(a['tail'])
leg=np.minimum(outline(a['fore'],True),outline(a['hind'],True))
img=np.full((H,W,3),136,dtype='f')

# Tail: a furred root, then naked grey-pink skin with transverse scales.
t=np.array(a['tail'],dtype='f')
q=np.clip((Y-PchipInterpolator(t[:,0],(t[:,1]+t[:,2])*.5)(X))/np.maximum(4,PchipInterpolator(t[:,0],(t[:,2]-t[:,1])*.5)(X)),-1,1)
root=tint(np.array((79,74,70)),np.array((154,145,137)),streaks(np.radians(-14),7,.9))
mottle=smooth(-.35,.75,gaussian_filter(rng.standard_normal((H,W)).astype('f'),7))
skin=tint(np.array((189,138,130)),np.array((118,99,106)),mottle*.62)
rings=smooth(.45,.95,np.cos((X+Y*.35)*2*np.pi/12.6+rag))*(1-(q*.5+.5)*.5)
skin*=1-.2*rings[...,None]
skin=tint(skin,np.array((143,106,108)),smooth(1290,1405,X)*.6)*(1-.1*q)[...,None]
img=over(img,tint(root,skin,smooth(838,896,X)),cover(tail,7))

# Grizzled coat: dark underfur under long pale-tipped guard hairs.
f=streaks(np.radians(24),7.5,.85)
f=np.clip((f-.07)*1.12,0,1)
fur=tint(np.array((58,54,50)),np.array((208,205,198)),f*f*(3-2*f))
dorsal=smooth(706,598,Y)
fur=tint(fur,np.array((226,223,216)),dorsal*f)
fur=tint(fur,np.array((104,99,94)),dorsal*.3)
fur=tint(fur,np.array((186,179,168)),smooth(786,848,Y)*.56)
img=over(img,fur,cover(body,9))

# Limbs darken towards blackish shins; flat hands and feet are bare and pink.
limb=tint(np.array((63,58,55)),np.array((143,135,128)),streaks(np.radians(88),6,.8))
limb=tint(limb,np.array((74,62,61)),smooth(850,928,Y)*.45)
paw=np.array((215,156,147))*(0.86+.28*streaks(0,1.2,5))[...,None]
paw=tint(paw,np.array((124,92,94)),(1-streaks(0,9,3))*.4)
toes=np.maximum(smooth(332,316,X),smooth(612,596,X))*smooth(962,978,Y)
limb=tint(limb,tint(paw,np.array((42,36,34)),toes),smooth(918,958,Y))
img=over(img,limb,cover(leg,6))

# White face with a dark periocular patch and a shaded bridge of the snout.
face=tint(np.array((217,211,201)),np.array((244,241,234)),streaks(np.radians(6),5,.7))
face=tint(face,np.array((141,135,129)),smooth(176,226,X)*smooth(724,660,Y)*.45)
face=tint(face,np.array((138,129,122)),np.exp(-((Y-(690-(X-16)*.284))/4.2)**2)*smooth(150,60,X)*smooth(18,40,X)*.45)
img=over(img,face,smooth(276,244,X)*cover(body,9))
e=np.sqrt(((X-150)/23)**2+((Y-686)/18)**2)+rag*.02
img=over(img,np.array((23,19,18)),smooth(1.12,.78,e))
img=over(img,np.array((214,142,136)),smooth(44,30,X)*smooth(706,700,Y)*smooth(674,682,Y))

# Black leathery pinnae with a pink inner base and a thin grey rim.
pinna=np.array((27,24,25))*(0.84+.3*streaks(0,3,1.1))[...,None]
pinna=tint(pinna,np.array((185,128,124)),np.exp(-(((X-232)/17)**2+((Y-634)/19)**2)*1.6)*.5)
pinna=tint(pinna,np.array((56,50,49)),np.exp(-(ear/2.2)**2)*.42)
img=over(img,pinna,cover(ear,7,.9))

# Guard hairs combed back over the saddle.
plate=Image.fromarray(np.clip(img,0,255).astype('uint8'))
hairs=Image.new('L',(W,H))
pen=ImageDraw.Draw(hairs)
keep=np.flatnonzero((body.ravel()<0)&(X.ravel()>236)&(Y.ravel()>586)&(Y.ravel()<866))
for i in rng.choice(keep,15000):
    x,y=float(X.ravel()[i]),float(Y.ravel()[i])
    if rng.random()<.35:continue
    length=12+rng.random()*30
    dx,dy=length*np.cos(np.radians(24+rng.normal(0,9))),length*np.sin(np.radians(24+rng.normal(0,9)))
    pen.line([(x,y),(x+dx*.5,y+dy*.5*.86),(x+dx,y+dy)],fill=int(46+rng.random()*150),width=1)
tips=Image.new('RGB',(W,H),(228,225,218))
plate=Image.composite(tips,plate,hairs)
plate.save('assets/opossum.webp',quality=90,method=6)
print('assets/opossum.webp',Path('assets/opossum.webp').stat().st_size,'bytes')

# The menu portrait is the same side elevation, cut out of the plate like the
# four other cards (608 × 380 with alpha, head at the left).
cut=np.maximum.reduce([cover(body,4,1.2),cover(ear,3,1.2),cover(leg,3,1.2),cover(tail,3,1.2)])
rgba=plate.convert('RGBA')
rgba.putalpha(Image.fromarray(np.rint(255*cut).astype('uint8')))
padded=Image.new('RGBA',(W+160,H),(0,0,0,0))
padded.paste(rgba,(80,0))
padded.crop((40,H-625,1040,H)).resize((608,380),Image.Resampling.LANCZOS).save('art/portraits/opossum.webp',quality=90,method=6)
print('art/portraits/opossum.webp',Path('art/portraits/opossum.webp').stat().st_size,'bytes')
