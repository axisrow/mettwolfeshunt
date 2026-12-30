"""Paint blood on snow: a fresh and a clotted pool in one atlas.

The left tile is blood that has just left the body, the right tile the same
pool once it has clotted. The game grows a pool by scaling one quad, lands
drops on the same two tiles and smears them over the wolf's muzzle and the
bite on the prey's neck. Both tiles share one shore, so the colour can move
from one to the other on a spot that never changes shape.
Run from the repository root: python3 art/blood.py
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, zoom

rng=np.random.default_rng(6117)
# Colour under a fully transparent pixel. It only matters while a mip level
# or a linear filter blends the thin serum into the snow.
GROUND=np.array((176,140,124),dtype='f')

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def value(n,cells):
    """Smooth value noise on an n×n tile, drawn from a small random grid."""
    return zoom(rng.standard_normal((cells,cells)),n/cells,order=3)[:n,:n]

def unit(noise):
    return noise/np.std(noise)

# Centres and radii in tile units. Several drops ran together into one pool.
LOBES=[(0,0,.272),(.164,-.079,.138),(-.155,.114,.119),(.034,.194,.092),(-.066,-.164,.074)]
# Colours are sRGB. Snow in this game is lit to white, so the liquid is
# painted much darker than it has to look on screen.
LOOK={False:dict(core=(122,6,11),rim=(76,2,6),soak=(96,8,12),crumb=(11,5,4),crust=0.,
                 fringe=(170,132,120),width=.05,alpha=.3),
      True: dict(core=(66,4,8),rim=(38,2,5),soak=(72,7,10),crumb=(5,2,2),crust=.32,
                 fringe=(188,158,104),width=.09,alpha=.42)}

def tile(S,clot,fine=True):
    """One pool at tile resolution S as straight RGBA in 0…255."""
    look=LOOK[clot]
    y,x=np.mgrid[0:S,0:S].astype('f')
    u=(x+.5)/S-.5
    v=(y+.5)/S-.5
    # Height of the liquid: one in the middle of a lobe, zero on the shore.
    h=np.full((S,S),-9.)
    for cx,cy,r in LOBES:
        drop=1-np.hypot(u-cx,v-cy)/r
        h=np.logaddexp(14*h,14*drop)/14
    # An irregular shore. The wanderings die out away from the waterline, so
    # they fray its edge without throwing islands into the dry snow.
    coarse=.2*value(S,6)+.085*value(S,19)+(0.028*value(S,71) if fine else 0.)
    h+=coarse*smooth(-.17,-.03,h)
    body=smooth(0,.03,h)
    rim=(1-smooth(.02,.26,h))*body
    depth=smooth(.3,.85,h)
    # Thickness changes slowly. Where the blood is deep and thin, snow grains
    # show through it in patches.
    mottle=unit(value(S,9)+.5*value(S,27))
    patch=unit(value(S,11))
    # Thin rivulets that ran out from the deepest part. The last column of
    # the ring repeats the first, so it closes without a seam.
    theta=np.arctan2(v,u)
    reach=np.clip(np.hypot(u,v),0,.5)
    rivulets=rng.standard_normal((12,161))
    rivulets[:,-1]=rivulets[:,0]
    streak=map_coordinates(rivulets,np.array([reach/.5*11,(theta/(2*np.pi)+.5)*160]),order=1,mode='nearest')
    col=np.array(look['core'],dtype='f')*(1-rim)[...,None]+np.array(look['rim'],dtype='f')*rim[...,None]
    col*=(1+.07*mottle*(1-.6*rim)-.06*rim*streak)[...,None]
    col=col*(1-.6*depth)[...,None]+np.array(look['soak'],dtype='f')*(.6*depth)[...,None]
    if fine:
        crumb=np.maximum(0,unit(value(S,S//5)))**2
        col+=crumb[...,None]*np.maximum(0,patch)[...,None]*depth[...,None]*np.array(look['crumb'])*1.6
    if look['crust']:
        # A clotted pool dries into a cracked skin.
        crack=(1-smooth(0,.045,np.abs(value(S,23))))*smooth(.15,.55,h)
        col*=1-look['crust']*crack[...,None]
    # Serum, separated from the clot, wets the snow in patches beyond the
    # shore. It is a stain in the snow, not an outline around the pool.
    width=look['width']*(1+.6*value(S,7))
    wet=np.exp(-(np.maximum(0,-h)/width)**2)*smooth(-.25,.7,value(S,13))
    serum=np.array(look['fringe'],dtype='f')
    alpha=body+(1-body)*wet*look['alpha']
    col=col*body[...,None]+serum*(1-body)[...,None]
    col=np.where((alpha>.004)[...,None],col,GROUND)
    return np.dstack([np.clip(col,0,255),alpha*255]).astype('uint8')

# Both sizes are painted at their own resolution: equal detail relative to
# the pool, and no per-pixel grain for the encoder to chase.
base=np.concatenate([tile(256,False,False),tile(256,True,False)],axis=1)
hd=np.concatenate([tile(1024,False),tile(1024,True)],axis=1)
Image.fromarray(base,'RGBA').save('assets/blood.webp',quality=80,method=6,exact=True)
Image.fromarray(hd,'RGBA').save('assets/blood-hd.webp',quality=80,method=6,exact=True)
for name in ('assets/blood.webp','assets/blood-hd.webp'):
    print(name,Path(name).stat().st_size,'bytes')
