"""Anatomical profiles, bind points and skin weights for the additional quarry.
Dimensions are in pixels in the side elevation of the winter coat. The volume is
a real 3D surface, including separate shoulder blades, legs, ears and tail.
"""
from pathlib import Path
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification as fs
from sculpt import X,Y,Z,step,out,loft,sphere,smin,smooth,clamp

# Width at each station is a radius. The last column of bilateral tables is
# the distance from the animal's midline to the middle of that limb.
roe = dict(scale=.00107,origin=(848,1010),paw=28,
 body=[(214,228,237,10),(221,220,246,19),(239,210,254,32),(271,188,260,40),
 (306,152,265,50),(346,113,282,66),(363,103,332,70),(389,99,406,76),(415,103,449,80),
 (443,140,487,75),(468,230,518,81),(511,302,557,94),(556,319,581,110),
 (650,311,593,127),(742,319,591,128),(857,310,586,117),(942,300,573,112),
 (1058,291,557,133),(1117,302,540,121),(1172,322,522,95),(1202,342,455,64),
 (1218,368,411,21),(1220,390,395,6)],
 ear=[(16,413,420,4,103),(33,404,431,15,99),(68,393,445,23,89),(96,398,444,26,79),
      (125,397,432,22,68),(156,393,416,10,57)],
 fore=[(356,542,595,27,83),(442,507,635,65,88),(523,525,658,65,99),
       (594,556,647,46,99),(704,565,623,30,91),(746,564,614,28,90),(814,572,605,21,89),
       (901,570,605,19,88),(941,564,609,23,88),(977,551,595,23,88),(1008,546,580,22,88)],
 hind=[(309,1043,1090,25,81),(380,958,1168,80,87),(469,935,1180,87,102),
       (540,968,1166,83,104),(602,1021,1147,57,102),(670,1075,1158,44,99),
       (716,1111,1178,35,98),(790,1125,1168,23,97),(900,1120,1165,22,97),
       (943,1114,1164,25,96),(973,1101,1149,24,96),(1007,1094,1132,23,96)],
 tail=[(1136,330,410,40),(1176,345,412,39),(1215,367,427,30),(1222,386,411,15)],
 head=[(1061,391,0),(858,409,0),(615,413,0),(485,387,0),(368,215,0),(295,247,0),
       (410,118,-62),(410,118,62),(1143,381,0),(1170,390,0),(1193,395,0)],
 fh=[(602,329,88),(515,468,94),(612,566,99),(591,748,90),(570,982,88)],
 hh=[(1050,405,91),(1010,570,106),(1147,716,99),(1123,982,96)],
 eye=(336,172,64),hoof=[(567,88),(1118,96)],seams=[(364,504,435,519,535,609,720,785,940,987),
 (333,466,497,608,673,763,931,983)],face=(446,368,515,344,780,552,1040,825))
fox = dict(scale=.000607,origin=(699,955),paw=27,
 body=[(31,282,289,9),(43,272,302,23),(74,249,320,36),(109,227,320,40),(134,183,319,51),
 (160,147,320,63),(192,109,348,85),(230,95,434,95),(270,91,493,103),
 (324,130,534,110),(380,202,566,113),(459,254,580,113),(545,270,584,114),
 (664,266,586,115),(757,267,566,100),(851,263,536,100),(936,258,541,109),
 (1009,260,550,107),(1081,291,514,84),(1124,346,430,45),(1133,376,393,12)],
 ear=[(29,205,213,5,99),(53,196,232,18,96),(96,190,255,31,87),
      (146,205,267,35,76),(179,229,269,17,60)],
 fore=[(340,413,474,26,66),(415,361,514,62,81),(507,371,529,72,84),
 (586,398,512,59,86),(708,405,490,40,78),(793,406,479,32,74),(872,404,468,31,73),
 (910,391,458,36,73),(943,369,444,36,73)],
 hind=[(302,954,1027,33,79),(364,889,1061,65,91),(471,857,1063,86,99),
 (558,878,1040,76,103),(648,933,1029,54,104),(751,986,1064,37,96),
 (792,1004,1064,32,93),(884,993,1047,30,87),(917,977,1043,37,87),(946,951,1031,37,87)],
 tail=[(277,963,1037,28),(328,991,1122,57),(419,1023,1225,85),(524,1057,1300,106),
       (631,1114,1350,114),(750,1217,1428,106),(838,1301,1493,92),(916,1393,1503,53),
       (952,1450,1492,21),(966,1474,1483,5)],
 head=[(965,394,0),(707,386,0),(443,390,0),(328,322,0),(222,219,0),(151,276,0),
       (236,127,-70),(236,127,70),(1051,341,0),(1176,478,0),(1304,717,0)],
 fh=[(470,303,79),(374,457,87),(462,573,86),(444,807,74),(416,928,73)],
 hh=[(980,395,87),(932,580,100),(1031,788,93),(1004,928,87)],
 eye=(140,213,52),hoof=[(397,73),(987,87)],seams=[(346,460,376,460,527,625,748,857,887,939),
 (308,475,488,666,724,835,886,947)],face=(350,229,435,289,695,482,963,692))
boar = dict(scale=.000808,origin=(932,1001),paw=42,
 body=[(20,456,467,12),(32,449,489,33),(62,431,511,51),(93,404,501,61),
       (156,337,504,68),(210,247,516,92),(264,185,519,112),(336,131,540,123),
       (411,91,564,145),(529,68,617,171),(664,47,633,193),(762,60,650,205),
       (839,86,664,214),(948,129,681,216),(1053,137,669,201),(1144,135,640,189),
       (1253,159,637,190),(1353,207,627,167),(1421,269,536,126),(1463,332,441,71),
       (1476,366,389,12)],
 ear=[(37,390,399,4,140),(70,345,386,15,134),(103,322,368,27,125),(154,315,347,34,114),
      (199,314,375,37,104),(251,340,380,14,100)],
 fore=[(314,585,648,43,122),(419,488,699,83,127),(560,500,745,97,135),(671,542,708,75,136),
       (755,558,664,55,121),(825,559,656,47,120),(904,551,641,42,119),
       (952,533,628,49,116),(988,520,602,50,115)],
 hind=[(232,1255,1348,50,124),(328,1168,1418,92,134),(492,1118,1419,104,144),
       (617,1175,1397,92,147),(690,1223,1392,67,144),(762,1265,1391,54,140),
       (844,1273,1372,48,135),(913,1265,1364,45,129),(948,1250,1346,47,128),
       (990,1246,1320,49,128)],
 tail=[(320,1422,1443,11),(379,1450,1482,15),(471,1474,1497,12),(549,1472,1501,15),
       (590,1480,1498,9),(633,1489,1494,3)],
 head=[(1272,354,0),(950,337,0),(624,327,0),(424,310,0),(284,336,0),(168,455,0),
       (343,161,-117),(343,161,117),(1426,340,0),(1472,415,0),(1488,541,0)],
 fh=[(660,204,120),(521,473,133),(650,650,137),(601,819,120),(575,959,115)],
 hh=[(1282,382,129),(1225,647,151),(1339,784,139),(1291,959,128)],
 eye=(258,283,112),hoof=[(565,115),(1285,128)],seams=[(324,526,375,552,565,696,768,875,919,965),
 (315,546,548,707,720,841,905,972)],face=(459,321,613,408,936,656,1270,949))
# A low-slung marsupial: pointed white muzzle, black leathery ears, short
# plantigrade limbs with spread digits and a long naked tail carried behind.
# The origin sits between the hands and the splayed toes of the feet, which
# is where skin weights change from a fore limb to a hind one.
opossum = dict(scale=.00062,origin=(566,1000),paw=16,
 body=[(16,690,697,6),(34,678,712,12),(62,668,726,16),(96,658,738,21),(134,648,748,30),
  (172,640,756,38),(210,636,760,44),(246,644,764,44),(278,652,776,42),(312,654,800,50),
  (350,664,822,58),(410,656,846,64),(480,640,852,64),(550,622,848,60),(620,612,840,56),
  (680,614,818,50),(730,632,778,40),(764,658,730,20),(778,684,692,6)],
 ear=[(572,227,235,4,70),(578,214,248,9,68),(590,202,260,13,64),(608,196,266,15,60),
      (628,198,264,14,56),(646,208,254,12,52),(662,220,240,9,48)],
 fore=[(676,368,452,30,30),(724,362,436,28,32),(770,376,438,22,35),(818,398,442,16,36),
       (870,394,428,13,36),(930,382,410,12,35),(964,372,398,12,34),(982,316,386,14,32),(996,312,382,12,30)],
 hind=[(668,618,722,26,32),(716,612,716,26,36),(770,606,694,24,41),(812,600,664,21,45),
       (846,604,644,17,46),(890,622,656,14,46),(936,650,678,13,46),(966,656,694,13,45),
       (982,598,704,14,44),(996,594,700,12,42)],
 tail=[(740,640,700,30),(780,652,716,22),(860,680,728,18),(960,708,750,16),(1064,736,772,15),
       (1160,782,814,13),(1260,822,848,11),(1340,846,862,9),(1392,856,864,6),(1408,860,862,3)],
 head=[(672,716,0),(566,722,0),(440,732,0),(318,706,0),(236,682,0),(188,730,0),
       (230,640,-50),(230,640,50),(756,672,0),(1064,754,0),(1376,858,0)],
 fh=[(428,676,31),(392,742,35),(422,826,36),(376,982,33),(322,982,31)],
 hh=[(676,726,44),(618,822,46),(678,982,45),(600,982,44)],
 eye=(150,686,38),hoof=[(322,31),(600,44)],seams=[(690,740,724,752,846,884,930,976,340,306),
 (724,752,846,878,930,976,620,586)],face=(268,206,352,282,612,482,634,523))

def sculpt(name,light=False):
    a={'roe':roe,'fox':fox,'boar':boar,'opossum':opossum}[name]
    print('Lofting',name,'LOD' if light else 'full',flush=True)
    s=a['scale']
    ox,floor=a['origin']
    dark=name=='boar'
    dog=name=='fox'
    bare=name=='opossum'
    body=loft(a['body'])
    ears=loft(a['ear'],True)
    shell=smin(body,ears,20)
    ex,ey,ez=a['eye']
    shell=np.maximum(shell,-sphere(ex,ey,ez,14 if bare else 17,10 if bare else 12,9 if bare else 10))
    if dark:
        shell=smin(shell,sphere(49,477,0,29,38,53),16)
        shell=smin(shell,sphere(268,259,78,43,17,36),12)
    elif dog:
        shell=smin(shell,sphere(54,288,0,20,19,32),12)
        shell=np.maximum(shell,-sphere(191,97,88,22,44,19))
    elif not bare:
        shell=smin(shell,sphere(233,236,0,17,14,34),7)
        shell=np.maximum(shell,-sphere(392,72,91,16,36,13))
    brush=loft(a['tail'],name in ['fox','boar'])
    legs=np.minimum(loft(a['fore'],True),loft(a['hind'],True))
    # Paired hooves and dewclaws on the ungulates. Four digital pads for the fox.
    for u,z in a['hoof']:
        if bare:
            # Five splayed digits on a flat hand; an opposable hallux on the foot.
            legs=smin(legs,sphere(u+22,floor-13,z,40,14,20),9)
            for i in (-2,-1,0,1,2):
                legs=smin(legs,sphere(u-16+abs(i)*8,floor-11,z+i*11,17,11,8),4)
            if u>ox:
                legs=smin(legs,sphere(u+8,floor-10,z-22,10,8,8),4)
        elif dog:
            legs=smin(legs,sphere(u+7,floor-22,z,54,24,40),17)
            for i in [-1.5,-.5,.5,1.5]:
                legs=smin(legs,sphere(u-33+abs(i)*7,floor-17,z+i*22,29,19,13),5)
        else:
            width=23 if dark else 13
            for sign in (-1,1):
                legs=smin(legs,sphere(u-11,floor-(17 if dark else 12),z+width*sign,
                                      43 if dark else 23,23 if dark else 15,width+2),6)
                legs=smin(legs,sphere(u+(63 if dark else 37),floor-(50 if dark else 55),
                                      z+width*.93*sign,10 if dark else 6,20 if dark else 12,9),9)
    legs=np.maximum(legs,Y-floor)
    vertices=[];triangles=[];layers=[]
    count=4450 if light else (22700 if dark else 24400)
    total=0
    tf=.16 if dog else .12 if bare else .04
    for i,(volume,share) in enumerate([(shell,.5-tf*.5),(brush,tf),(legs,.5-tf*.5)]):
        v,f,_,_=marching_cubes(volume,0,spacing=(step,)*3,allow_degenerate=False)
        v+=np.array([-20,-20,-268])
        v,f=fs.simplify(v.astype('d'),f.astype('i'),target_count=int(count*share),agg=7 if light else 5)
        vertices.append(v);triangles.append(f+total)
        layers.extend([i]*len(v))
        total+=len(v)
    v=np.concatenate(vertices);f=np.concatenate(triangles);layer=np.array(layers)
    x,y,z=v.T
    weights=np.zeros((len(v),29))
    part=np.ones(len(v))
    def take(index,w):
        w=part*clamp(w)
        weights[:,index]+=w
        part[:]-=w
    uv=x,y,np.abs(z)
    ear=smooth(27,-25,loft(a['ear'],True,uv)-loft(a['body'],False,uv))*(layer==0)
    if name=='roe':
        # The eye sits just below the ear, on the rigid part of the skull.
        ear*=smooth(169,115,y)
    for i in range(2):
        take(6+i,ear*((z>0)==i))
    tail=layer==1
    if name=='roe':
        take(10,tail*smooth(1170,1210,x));take(9,tail*smooth(1140,1180,x))
    elif bare:
        # The naked tail trails almost level, so partition it by station.
        take(10,tail*smooth(a['head'][9][0]-40,a['head'][9][0]+40,x))
        take(9,tail*smooth(a['head'][8][0]+90,a['head'][8][0]+170,x))
    else:
        take(10,tail*smooth(a['head'][10][1]-60,a['head'][10][1]+55,y))
        take(9,tail*smooth(a['head'][9][1]-50,a['head'][9][1]+67,y))
    take(8,tail)
    j=11
    for i in range(2):
        f0,f1,s0,s1,e0,e1,c0,c1,p0,p1=a['seams'][0]
        fore=((z>0)==i)*(layer==2)*(x<ox)
        # Toes of a flat foot lie at the same height as the palm. Split by
        # station, and only on the foot itself.
        take(j+4,fore*smooth(p0,p1,x if bare else y)*(smooth(946,962,y) if bare else 1))
        take(j+3,fore*smooth(c0,c1,y))
        take(j+2,fore*smooth(e0,e1,y))
        take(j+1,fore*smooth(s0,s1,y))
        take(j,fore*smooth(f0,f1,y))
        j+=5
    for i in range(2):
        b0,b1,k0,k1,t0,t1,p0,p1=a['seams'][1]
        rear=((z>0)==i)*(layer==2)*(x>=ox)
        take(j+3,rear*smooth(p0,p1,x if bare else y)*(smooth(946,962,y) if bare else 1))
        take(j+2,rear*smooth(t0,t1,y))
        take(j+1,rear*smooth(k0,k1,y))
        take(j,rear*smooth(b0,b1,y))
        j+=4
    h,l,n,m,r,t,b,d=a['face']
    take(4,smooth(h,l,x));take(3,smooth(n,m,x));take(2,smooth(r,t,x));take(1,smooth(b,d,x));take(0,1)
    ids=np.argsort(-weights,1)[:,:4]
    w=np.take_along_axis(weights,ids,axis=1)
    w/=w.sum(1,keepdims=True)
    # Pull UVs at grazing incidence just inside the coat silhouette. Sample both
    # sides from the same plate to eliminate a seam across the spine.
    u=x.copy()
    b=y.copy()
    for i,table,vert in [(0,a['body'],False),(1,a['tail'],name in ['fox','boar']),(2,a['fore'],True),(3,a['hind'],True)]:
        use=((x>=ox)==(i==3))&(layer==2) if i>=2 else (layer==i)&(ear<.25)
        station=(y if vert else x)[use]
        key,lo,hi,r=np.array(table).T[:4]
        low=np.interp(station,key,lo);high=np.interp(station,key,hi)
        dim=u if vert else b
        mid=(low+high)*.5
        margin=np.minimum((high-low)*.19,7 if i!=0 else 13)
        dim[use]=np.clip(dim[use],np.minimum(mid,low+margin),np.maximum(mid,high-margin))
    u+=smooth(20,-20,np.abs(z))*4
    uv=np.stack((u/1536,1-np.minimum(floor-4,b)/1024),1)
    xyz=np.stack((z,floor-y,x-ox),1)*s
    a0,a1,a2=xyz[f].transpose(1,0,2)
    if (a0*np.cross(a1,a2)).sum()<0:f=f[:,::-1]
    points=list(a['head'])
    for key in ['fh','hh']:
        for sign in (-1,1):
            points.extend((x,y,z*sign) for x,y,z in a[key])
    parents=[-1,0,1,2,3,4,4,4,0,8,9,2,11,12,13,14,2,16,17,18,19,0,21,22,23,0,25,26,27]
    joints=np.array([[p,z*s,(floor-y)*s,(x-ox)*s] for p,(x,y,z) in zip(parents,points)])
    assert len(joints)==29 and len(points)==len(joints)
    np.savez(out/(name+('-low' if light else '')+'.npz'),v=xyz.astype('f'),f=f.astype('i'),
             uv=uv,weights=w,bones=ids,joints=joints)

if __name__=='__main__':
    for kind in ('roe','boar','fox','opossum'):
        sculpt(kind)
        sculpt(kind,True)
