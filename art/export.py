"""blender -b -t 3 -P art/export.py [ -- <animal>... ] — produce editable rig and compact runtime mesh."""
import bpy
import struct
import sys
import numpy as np
from pathlib import Path
from mathutils import Vector

def trans(p):
    return Vector((p[0],-p[2],p[1]))
bpy.ops.wm.read_factory_settings(use_empty=True)
names = ('Pelvis Lumbar Thorax Neck Skull Jaw Ear.L Ear.R TailBase TailMid TailTip '
         'Scapula.L Humerus.L Radius.L Carpus.L Forepaw.L Scapula.R Humerus.R Radius.R Carpus.R Forepaw.R '
         'Femur.L Tibia.L Tarsus.L Hindpaw.L Femur.R Tibia.R Tarsus.R Hindpaw.R').split()
animals=['wolf','hare','roe','boar','fox','opossum']
# `-- <animal> ...` rebuilds only those runtime meshes and leaves Animals.blend as it is.
chosen=set(sys.argv[sys.argv.index('--')+1:]) if '--' in sys.argv else None
for name in [animal+suffix for suffix in ('-low','') for animal in animals]:
    if chosen and name.split('-')[0] not in chosen:continue
    species=name.split('-')[0]
    data = np.load('work/'+name+'.npz')
    verts,tri,uv,joints,weights,ids=[data[k] for k in ('v','f','uv','joints','weights','bones')]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([trans(v) for v in verts],[],tri.tolist())
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    # Diffuse tiny isosurface seams while keeping shoulder, toe and muzzle contours.
    mod=obj.modifiers.new("Finish",'SMOOTH')
    mod.iterations=1 if name.endswith('-low') else 3
    mod.factor=.46
    bpy.ops.object.modifier_apply(modifier=mod.name)
    mesh=obj.data
    for p in mesh.polygons: p.use_smooth=True
    layer=mesh.uv_layers.new()
    layer.data.foreach_set('uv',np.ascontiguousarray(uv[tri.ravel()].ravel(),dtype=np.float32))
    mat=bpy.data.materials.new(name.title()+' winter coat')
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF')
    tex=mat.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image=bpy.data.images.load(str(Path('assets/'+('pelt' if species=='wolf' else species)+'.webp').resolve()))
    tex.image.pack()
    tex.location=(-440,200)
    bs.inputs['Roughness'].default_value=.92
    mat.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
    mesh.materials.append(mat)
    armature=bpy.data.armatures.new(name+'Skeleton')
    rig=bpy.data.objects.new(armature.name,armature)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig
    bpy.ops.object.mode_set(mode='EDIT')
    for i,joint in enumerate(joints):
        bone=armature.edit_bones.new(names[i])
        bone.head=trans(joint[1:])
        if joint[0]>=0: bone.parent=armature.edit_bones[names[int(joint[0])]]
        if i+1<len(names) and joints[i+1,0]==i:
            bone.tail=trans(joints[i+1,1:])
        elif i in (6,7):
            bone.tail=bone.head+Vector((0,.01,.101))
        else:
            bone.tail=bone.head+Vector((0,-.183 if i==10 else .05,-.015))
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.modifiers.new("Skin",'ARMATURE').object=rig
    obj.parent=rig
    rig.location.x=animals.index(species)*.85
    if name.endswith('-low'):
        rig.location.x+=5
    groups=[obj.vertex_groups.new(name=n) for n in names]
    for i,row in enumerate(ids):
        for c,key in enumerate(row):
            if weights[i,c]>.001:groups[key].add([i],float(weights[i,c]),'REPLACE')
    # Baked smoothed geometry in engine space. UV and skin data are normalized.
    xyz=np.empty(len(verts)*3,dtype='f')
    mesh.vertices.foreach_get("co",xyz)
    xyz=xyz.reshape(-1,3)[:,[0,2,1]]
    xyz[:,2]*=-1
    with open('assets/'+name+'.skin','wb') as out:
        out.write(struct.pack('<III',len(verts),tri.size,len(joints)))
        out.write(joints.astype('<f4').tobytes())
        out.write(xyz.astype('<f4').tobytes())
        out.write(np.rint(np.clip(uv,0,1)*65535).astype('<u2').tobytes())
        out.write(ids.astype('u1').tobytes())
        out.write(np.rint(weights*255).astype('u1').tobytes())
        out.write(tri.astype('<u2').tobytes())
if chosen is None:bpy.ops.wm.save_as_mainfile(filepath=str(Path('art/Animals.blend').resolve()),compress=True)
