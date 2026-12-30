"""Build a pair of articulated animals, in the coordinates of the coat references.

The solids are lofts through measured elliptical cross-sections, smoothly fused
into one skin. Dimensions in plate units, origin at top left, Z toward the right
flank. Run from the repository root before art/export.py.
"""
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from skimage.measure import marching_cubes
import fast_simplification as fs

out = Path("work")
out.mkdir(exist_ok=True)
step = 4
grid = (np.arange(-20,1568,step,dtype='f'),np.arange(-20,1040,step,dtype='f'),np.arange(-268,270,step,dtype='f'))
X,Y,Z = np.meshgrid(*grid, indexing='ij',sparse=True)
Z = np.abs(Z)
def clamp(a):
    return np.clip(a,0,1)
def mix(a,b,t):
    return a*(1-t)+b*t
def smooth(a,b,x):
    t = clamp((x-a)/(b-a))
    return t*t*(3-2*t)
def smin(a,b,r):
    return np.minimum(a,b)-np.maximum(r-np.abs(a-b),0)**2/(4*r)

# In each section the columns are station, upper edge, lower edge, radius in
# depth and optionally distance to the sagittal plane, for bilateral features.
def loft(table, vertical=False, coords=None):
    if coords is None:
        x,y,z = X,Y,Z
    else:
        x,y,z = coords
    if vertical:
        x,y = y,x
    t = np.array(table,dtype='f')
    first,last = t[0,0],t[-1,0]
    vals = PchipInterpolator(t[:,0],t[:,1:])(np.clip(x,first,last)).astype('f')
    lo,hi,r=vals[...,0],vals[...,1],vals[...,2]
    off=vals[...,3] if t.shape[1]>4 else 0
    ry = (hi-lo)*.5
    d=(np.sqrt(((y-(hi+lo)*.5)/ry)**2+((z-off)/r)**2)-1)*np.minimum(ry,r)
    return np.maximum(d,np.maximum(first-x,x-last))

def sphere(x,y,z,a,b,c):
    return (np.sqrt(((X-x)/a)**2+((Y-y)/b)**2+((Z-z)/c)**2)-1)*min(a,b,c)

wolfBody = [
 (21,278,289,6),(32,267,301,25),(56,248,316,44),(87,223,323,52),(106,205,317,54),
 (118,158,314,58),(154,104,311,76),(206,80,368,99),(266,62,427,119),
 (325,72,456,134),(399,120,501,146),(461,147,551,139),(529,165,579,146),
 (600,190,595,148),(700,208,596,140),(812,228,580,119),(918,226,546,110),
 (996,220,519,120),(1063,219,523,142),(1140,234,510,130),(1203,253,470,97),
 (1242,280,395,59),(1254,328,357,14)]
wolfFore = [
 (279,488,525,15,91),(367,444,580,61,97),(458,439,622,76,103),(550,473,606,62,98),
 (628,489,587,48,92),(720,490,559,38,86),(807,488,554,34,81),(854,489,543,32,80),
 (906,478,531,30,78),(952,459,522,38,78),(973,454,514,40,78),(993,444,496,28,78)]
wolfHind = [
 (274,1032,1145,37,77),(349,991,1211,75,92),(455,996,1241,83,98),(536,1031,1237,83,98),
 (619,1081,1244,66,100),(704,1172,1291,49,98),(778,1257,1332,37,94),
 (799,1274,1343,36,93),(840,1284,1341,29,92),(902,1281,1336,29,91),
 (953,1265,1327,33,90),(987,1261,1311,32,90)]
wolfTail = [
 (253,1112,1191,31),(334,1138,1303,66),(423,1208,1361,77),(513,1256,1416,86),
 (615,1304,1463,91),(711,1351,1493,76),(775,1397,1491,51),(836,1445,1470,14),(854,1455,1461,3)]
wolfEar = [(15,214,224,5,89),(23,208,235,14,88),(47,203,251,24,83),
 (78,209,272,32,76),(103,212,282,37,71),(143,221,287,34,67),(182,225,279,26,63)]
hareBody = [(77,403,429,33),(106,368,466,67),(154,310,473,87),(201,274,469,119),(277,255,577,142),
 (339,263,634,142),(409,365,687,130),(521,367,710,154),(763,348,727,194),
 (928,328,709,179),(1112,314,720,195),(1240,373,711,164),(1326,459,682,114),(1364,530,648,48),(1375,580,611,20)]
hareFore = [(481,457,532,46,87),(588,451,595,72,100),(672,469,572,52,111),
 (767,477,562,48,107),(859,475,545,41,98),(940,456,527,34,96),(995,445,507,34,95)]
hareHind = [(364,1000,1177,47,120),(457,936,1240,103,116),(587,930,1231,121,133),
 (718,1012,1228,91,144),(793,1136,1274,62,142),(846,1182,1296,56,141),
 (885,1146,1284,59,141),(944,1065,1228,66,141),(980,1001,1157,47,141)]
hareTail=[(1250,605,685,36),(1337,604,698,54),(1397,600,678,43),(1437,630,659,16),(1447,642,650,6)]
hareEar=[(18,355,369,8,105),(57,319,373,26,102),(115,290,368,38,96),(196,273,350,34,85),
 (266,270,331,28,71),(324,267,327,25,66)]

def animal(hare,light=False):
    name = 'hare' if hare else 'wolf'
    print('Lofting',name,flush=True)
    body,fore,hind,tail,ear = (hareBody,hareFore,hareHind,hareTail,hareEar) if hare else (wolfBody,wolfFore,wolfHind,wolfTail,wolfEar)
    d = loft(body)
    if not hare:
        # maxilla, mandible, nose bridge and orbital ridges
        d = smin(d,sphere(101,293,0,54,30,50),9)
        d = smin(d,sphere(149,164,50,37,18,21),12)
        d = np.maximum(d,-sphere(152,188,78,16,13,12))
        d = smin(d,sphere(243,261,81,62,65,41),36)
        d = smin(d,sphere(466,368,88,102,128,64),55)
    else:
        # A pair of rounded whisker pads, with a cleft beneath the nose.
        d = smin(d,sphere(122,435,35,41,37,43),17)
        d = np.maximum(d,-sphere(200,329,127,30,24,23))
    d = smin(d,loft(ear,True),20)
    if not hare:
        d = np.maximum(d,-sphere(202,79,79,24,48,20))
    # Intersecting surfaces at the root of the brush and the upper leg let
    # the haunch slide under the flank. A union here bridges thin air between
    # the driver's tail and an advancing stifle, pulling triangles into spikes.
    shell=d
    brush=loft(tail,not hare)
    d=np.minimum(loft(fore,True),loft(hind,True))
    for u,z in ([(431,95),(1012,141)] if hare else [(460,78),(1280,90)]):
        if hare:
            d=smin(d,sphere(u+31,966,z,75,38,56),17)
        else:
            d=smin(d,sphere(u+12,968,z,48,32,46),9)
        for i in [-1.5,-.5,.5,1.5]:
            d=smin(d,sphere(u-33+abs(i)*7,979,z+i*21,51 if hare else 31,21,14),4)
    d=np.maximum(d,Y-1000)
    nv=0
    vs=[];ts=[];layers=[]
    for layer,(volume,fraction) in enumerate([(shell,.42),(brush,.095),(d,.485)]):
        v,f,_,_=marching_cubes(volume,0,spacing=(step,)*3,allow_degenerate=False)
        v+=np.array([-20,-20,-268])
        count=(2220 if hare else 6060) if light else (17400 if hare else 40100)
        v,f = fs.simplify(v.astype('d'),f.astype('i'),target_count=int(count*fraction),agg=8 if light else 5)
        vs.append(v)
        ts.append(f+nv)
        layers.extend([layer]*len(v))
        nv+=len(v)
    v=np.concatenate(vs);f=np.concatenate(ts)
    layer=np.array(layers)

    print('Reduced triangles',f.shape,flush=True)
    # Skin weights follow anatomy rather than nearest bone position.
    x,y,z = v.T
    zabs = np.abs(z)
    curves = x,y,zabs
    tailw = (layer==1).astype(float)
    fw = ((layer==2)&(x<800)).astype(float)
    hw = ((layer==2)&(x>=800)).astype(float)
    # The upper ends sit inside the barrel. Keep the lower two joints free.
    if hare:
        hw *= smooth(387,548,y)
        fw *= smooth(490,605,y)
    else:
        hw *= smooth(287,486,y)
        fw *= smooth(303,431,y)
    ew = smooth(25,-25,loft(ear,True,curves)-loft(body,False,curves))
    if hare:
        ew = np.maximum(ew,smooth(302,238,y)*(x<440))
    else:
        ew *= smooth(168,89,y)

    ew *= layer==0
    pawF = 95 if hare else 78
    pawH = 141 if hare else 90
    n=len(x)
    w=np.zeros((n,29))
    # Smooth body falloffs and leg partitions.
    rem=np.ones(n)
    def take(index,amount):
        nonlocal rem
        part=rem*clamp(amount)
        w[:,index]+=part
        rem-=part
    for side in range(2):
        take(6+side,ew*((z>0)==side))
    branch=rem.copy()
    take(10, tailw*smooth(500,727,y) if not hare else tailw)
    w[:,9]=(branch*tailw-w[:,10])*smooth(333,518,y)
    w[:,8]=(branch*tailw-w[:,10])-w[:,9]
    rem=branch*(1-tailw)
    for side in range(2):
        sf=(z>0)==side
        u=11+side*5
        a=rem*fw*sf
        w[:,u+4]=a*smooth(917,968,y)
        w[:,u+3]=(a-w[:,u+4])*smooth(772,875,y)
        w[:,u+2]=(a-w[:,u+3:u+5].sum(1))*smooth(568 if hare else 500,707 if hare else 600,y)
        w[:,u+1]=(a-w[:,u+2:u+5].sum(1))*smooth(490 if hare else 340,580 if hare else 455,y)
        w[:,u]=a-w[:,u+1:u+5].sum(1)
        rem-=a
        u=21+side*4
        a=rem*hw*sf
        w[:,u+3]=a*(smooth(896,970,y)*smooth(1196,1024,x) if hare else smooth(915,971,y))
        w[:,u+2]=(a-w[:,u+3])*smooth(789 if hare else 728,891 if hare else 838,y)
        w[:,u+1]=(a-w[:,u+2:u+4].sum(1))*smooth(565 if hare else 487,753 if hare else 654,y)
        w[:,u]=a-w[:,u+1:u+4].sum(1)
        rem-=a
    if not hare:
        take(5,smooth(319-.20*x,327-.2*x,y)*smooth(191,127,x))
    take(4,smooth(399 if hare else 344,285 if hare else 216,x))
    take(3,smooth(510 if hare else 505,366 if hare else 324,x))
    take(2,smooth(830,584,x))
    take(1,smooth(1070,828,x))
    take(0,1)
    idx=np.argsort(-w,1)[:,:4]
    w=np.take_along_axis(w,idx,axis=1).clip(0,1)
    w/=w.sum(1,keepdims=True)
    # Allow texture wrapping over the rounded back, so the centerline
    # never picks up pixels outside the coat.
    u=x.copy()
    b=y.copy()
    if not hare:
        u+=smooth(827,951,x)*smooth(1330,1241,x)*smooth(674,864,y)*1.5
        b+=smooth(394,55,y)*smooth(292,425,x)*smooth(83,0,zabs)*19
        b-=smooth(967,1000,y)*6
        u+=smooth(1344,1478,x)*smooth(776,880,y)*(-4)
    else:
        b+=smooth(483,207,y)*smooth(314,480,x)*smooth(140,0,zabs)*16
        b-=smooth(969,1000,y)*4
    uv = np.stack((u/1536,1-b/1024),1)
    scale,ox=(.00046,800) if hare else (.001055,810)
    verts=(np.stack((z,1000-y,x-ox),1)*scale)
    a0,a1,a2=verts[f].transpose(1,0,2)
    vol=(a0*np.cross(a1,a2)).sum()
    if vol<0: f=f[:,::-1]
    # Articulated pivots and parent indices. The engine solves their absolute
    # matrices each step, the hierarchy is retained for rig editing in Blender.
    if hare:
        joints=[(-1,1120,520,0),(0,826,539,0),(1,558,526,0),(2,413,462,0),(3,331,386,0),
                (4,205,431,0),(4,311,265,-75),(4,311,265,75),(0,1270,656,0),(8,1301,650,0),(9,1342,645,0)]
    else:
        joints=[(-1,1118,383,0),(0,831,359,0),(1,557,352,0),(2,441,296,0),(3,248,211,0),
                (4,172,278,0),(4,244,117,-69),(4,244,117,69),(0,1166,303,0),(8,1319,436,0),(9,1393,605,0)]
    for i,sgn in enumerate((-1,1)):
        j=11+i*5
        if hare:
            joints.extend([(2,547,440,sgn*99),(j,476,565,sgn*99),(j+1,539,695,sgn*105),(j+2,500,852,sgn*98),(j+3,487,970,sgn*95)])
        else:
            joints.extend([(2,569,252,sgn*91),(j,471,427,sgn*99),(j+1,564,557,sgn*97),(j+2,515,830,sgn*81),(j+3,480,959,sgn*pawF)])
    for i,sgn in enumerate((-1,1)):
        j=21+i*4
        if hare:
            joints.extend([(0,1101,477,sgn*113),(j,1010,673,sgn*145),(j+1,1245,863,sgn*142),(j+2,1061,969,sgn*pawH)])
        else:
            joints.extend([(0,1130,383,sgn*88),(j,1065,576,sgn*105),(j+1,1312,788,sgn*93),(j+2,1295,959,sgn*pawH)])
    joints=np.asarray([[p,z*scale,(1000-y)*scale,(x-ox)*scale] for p,x,y,z in joints])
    np.savez(out/(name+('-low' if light else '')+'.npz'),v=verts.astype('f'),f=f.astype('i'),uv=uv,weights=w,bones=idx,joints=joints)

if __name__=='__main__':
    animal(False)
    animal(True)
    animal(False,True)
    animal(True,True)
