"""Pack evaluated source vertices for offline motion inspection."""
import numpy as np
from pathlib import Path
import struct
def pack(kind):
    inp=np.load('work/'+kind+'-source.npz')
    textured=kind=='hare'
    tri=inp['tri'].astype('uint16')
    clips=(['Running','Jump'] if textured else
           ['Gallop','Walk','Gallop_Jump','Attack','Eating'] if kind=='wolf' else ['Gallop'])
    with open('work/'+kind+'.bin','wb') as f:
        # Weld identical source vertices using multiple frames to disambiguate skin seams.
        src=inp[clips[0]]
        _,take,ids=np.unique(src.transpose(1,0,2).reshape(len(src[0]),-1).round(5),axis=0,return_index=True,return_inverse=True)
        tri=ids.ravel()[tri].astype('<u2')
        f.write(struct.pack('<II',len(take),len(tri)))
        f.write(tri.tobytes())
        if not textured:
            f.write(inp['color'].astype('<f4').tobytes())
        else:
            f.write(inp['uvUVMap'].astype('<f4').tobytes())
        for key in clips:
            clip=inp[key][:,take]
            # Forward is -Z in the runtime coordinate system. Reflect X as well
            # to retain the handedness of the Blender coordinate system.
            clip=clip[:,:,[0,2,1]]*np.array([-1,1,1])
            f.write(struct.pack('<I',len(clip)-1))
            sample=np.rint(clip*(1800 if textured else 7000))
            assert np.max(np.abs(sample))<=32767,kind
            f.write(sample.astype('<i2').tobytes())
        print(kind,len(take),len(tri))
for animal in ('wolf','hare','roe','fox'):
    pack(animal)

