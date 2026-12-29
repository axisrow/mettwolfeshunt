"""Sample the original CC0 rigs in Blender 4.3. Never execute embedded scripts.

blender --disable-autoexec -b -t 2 -P art/capture.py -- wolf
blender -b --disable-autoexec -t 2 art/reference/Dammer-Rabbit.blend -P art/capture.py -- hare
"""
from pathlib import Path
import bpy
import sys
import numpy as np
from mathutils import Vector

name=sys.argv[-1]
work=Path('work')
work.mkdir(exist_ok=True)
wolf=name!='hare'
animal={'roe':'Deer','fox':'Fox','wolf':'Wolf','hare':'Rabbit'}[name]
if wolf:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(Path('art/reference/Quaternius-'+animal+'.glb').resolve()),bone_heuristic='BLENDER')
scene=bpy.context.scene
arm=next(o for o in scene.objects if o.type=='ARMATURE')
body=scene.objects[animal]
def clip_name(a):
    return a.name.split('|')[1].removesuffix('_AnimalArmature') if wolf else a.name
actions={clip_name(a):a for a in bpy.data.actions}
selected=['Walk','Gallop','Gallop_Jump','Idle','Idle_2','Idle_2_HeadLow','Attack','Eating'] if wolf else ['Basic','Running','Jump','Guarding','Sitting.000']
if name in ('fox','roe'):
    selected=['Walk','Gallop','Idle','Eating']
# Capture poses in Blender world coordinates. Use matrix columns for the
# orientation of terminal bones. Blender's tail heuristic for glTF is different.
bones=arm.pose.bones
anim=arm.animation_data
def skeleton():
    return np.array([[(arm.matrix_world@b.head)[:],(arm.matrix_world@b.tail)[:],
                      ((arm.matrix_world@b.matrix).to_3x3().col[0].normalized())[:],
                      ((arm.matrix_world@b.matrix).to_3x3().col[2].normalized())[:]] for b in bones],dtype='f')
def geometry():
    g=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    v=np.empty(len(g.data.vertices)*3,dtype='f')
    g.data.vertices.foreach_get('co',v)
    return (v.reshape(-1,3) @ np.array(g.matrix_world.to_3x3()).T+np.array(g.matrix_world.translation)).astype('f')
data={'names':list(bones.keys())}
mesh=body.data
mesh.calc_loop_triangles()
model={'tri':np.array([t.vertices[:] for t in mesh.loop_triangles],'<u2')}
if wolf:
    model['color']=np.array([body.material_slots[t.material_index].material.diffuse_color[:3] for t in mesh.loop_triangles],dtype='f')
else:
    src=bpy.data.images['rabbot-skinn']
    src.filepath_raw=str((work/'rabbit.png').resolve())
    src.file_format='PNG'
    src.save()
    for uv_layer in mesh.uv_layers:
        model['uv'+uv_layer.name]=np.array([[uv_layer.data[i].uv[:] for i in t.loops] for t in mesh.loop_triangles],dtype='f')
    print('UV',mesh.uv_layers.active.name)
arm.data.pose_position='REST'
bpy.context.view_layer.update()
data['rest']=skeleton()
arm.data.pose_position='POSE'
for key in selected:
    a=actions[key]
    anim.action=None
    for b in bones:
        b.matrix_basis.identity()
    anim.action=a
    pose=[]
    verts=[]
    length=int(a.frame_range[1])
    for step in range(length*2+1):
        scene.frame_set(step//2,subframe=.5*(step%2))
        bpy.context.view_layer.update()
        pose.append(skeleton())
        if key in ['Gallop','Walk','Running','Jump','Attack','Gallop_Jump','Eating']:
            verts.append(geometry())
    data[key]=np.array(pose)
    if verts:
        model[key]=np.array(verts)
        print(name,key,len(verts),model[key].min(axis=(0,1)).round(2),model[key].max(axis=(0,1)).round(2))
np.savez(work/(name+'-actions.npz'),**data)
np.savez(work/(name+'-source.npz'),**model)

