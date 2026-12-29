"""Bake editable Blender 4.3 actions, after running node tools/poses.mjs.

blender -b --disable-autoexec -t 2 art/Animals.blend --python-exit-code 1 -P art/bake.py
The game stores absolute orientations and builds FK from the rest vectors.
Only pelvis location and local quaternion keys are needed in Blender.
"""
import json
from pathlib import Path
import bpy
from mathutils import Vector, Quaternion, Matrix

scene=bpy.context.scene
payload=json.loads(Path('work/pose-keys.json').read_text())
scene.render.fps=payload['fps']
base=Matrix(((1,0,0),(0,0,-1),(0,1,0)))
names=('Pelvis Lumbar Thorax Neck Skull Jaw Ear.L Ear.R TailBase TailMid TailTip '
       'Scapula.L Humerus.L Radius.L Carpus.L Forepaw.L Scapula.R Humerus.R Radius.R Carpus.R Forepaw.R '
       'Femur.L Tibia.L Tarsus.L Hindpaw.L Femur.R Tibia.R Tarsus.R Hindpaw.R').split()

def face_mesh(rig,face):
    # Add the eyes and muzzle details, with rigid head weights.
    for j,d in enumerate(face):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10)
        obj=bpy.context.object
        obj.name=rig.name+' detail '+str(j+1)
        p=base@Vector(d['offset'])
        x,y,z=d['scale']
        for v in obj.data.vertices:
            v.co=Vector((v.co.x*x,v.co.y*z,v.co.z*y))+p
        for f in obj.data.polygons:
            f.use_smooth=True
        mat=bpy.data.materials.new(obj.name)
        mat.use_nodes=True
        mat.diffuse_color=(*d['color'],1.)
        shader=mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value=mat.diffuse_color
        shader.inputs['Roughness'].default_value=.29
        obj.data.materials.append(mat)
        obj.parent=rig
        obj.vertex_groups.new(name='Skull').add(list(range(len(obj.data.vertices))),1.,'REPLACE')
        obj.modifiers.new('Follow head','ARMATURE').object=rig

def bake(rig,motion):
    act=bpy.data.actions.new(motion['name'])
    act.use_fake_user=True
    rig.animation_data.action=act
    bones=[rig.pose.bones[n] for n in names]
    parent=[names.index(p.parent.name) if p.parent else -1 for p in bones]
    rest=[p.bone.matrix_local.copy() for p in bones]
    inv=[b.inverted_safe()@(rest[i] if i>=0 else Matrix.Identity(4)) for i,b in zip(parent,rest)]
    keys=motion['keys']
    values=[[] for _ in bones]
    places=[]
    for key in keys:
        world=[]
        for j,(x,y,z,qx,qy,qz,qw) in enumerate(key['points']):
            q=Quaternion((qw,qx,qy,qz))
            transform=(base@q.to_matrix()@base.transposed()@rest[j].to_3x3()).to_4x4()
            transform.translation=base@Vector((x,y,z))
            pr=parent[j]
            local=inv[j]@(world[pr].inverted_safe()@transform if pr>=0 else transform)
            world.append(transform)
            rotation=local.to_quaternion().normalized()
            if values[j]:
                rotation.make_compatible(values[j][-1])
            values[j].append(rotation)
            if j==0:
                places.append(local.translation)
            else:
                assert local.translation.length < 1e-5, (bones[j].name,local.translation)
    def curves(b,prop,entries):
        for i in range(len(entries[0])):
            coords=[]
            for key,entry in zip(keys,entries):
                coords.extend([key['frame'],entry[i]])
            fc=act.fcurves.new(data_path=b.path_from_id(prop),index=i,action_group=b.name)
            fc.keyframe_points.add(len(entries))
            fc.keyframe_points.foreach_set('co',coords)
            for k in fc.keyframe_points:
                k.interpolation='LINEAR'
            if motion['loop']:
                fc.modifiers.new('CYCLES')
            fc.update()
    curves(bones[0],'location',places)
    for b,entries in zip(bones,values):
        b.rotation_mode='QUATERNION'
        curves(b,'rotation_quaternion',entries)
    if motion['loop']:
        act.use_frame_range=True
        act.frame_start=1
        act.frame_end=motion['count']+1
        act.use_cyclic=True
    # Compare Blender's evaluation for representative frames, including
    # subframes, against the runtime before saving the action.
    worst=0
    orientation=0
    for i in sorted({0,1,len(keys)//4,len(keys)//2,3*len(keys)//4,len(keys)-1}):
        f=keys[i]['frame']
        scene.frame_set(int(f),subframe=f-int(f))
        bpy.context.view_layer.update()
        for j,b in enumerate(bones):
            x,y,z,qx,qy,qz,qw=keys[i]['points'][j]
            delta=b.head-base@Vector((x,y,z))
            worst=max(worst,delta.length)
            target=base@Quaternion((qw,qx,qy,qz)).to_matrix()@base.transposed()@rest[j].to_3x3()
            orientation=max(orientation,max(v.length for v in (b.matrix.to_3x3()-target).row))
    print(act.name,len(keys),'keys, max error',round(worst*1000,5),'mm ·',round(orientation,7))
    assert worst<.00002 and orientation<.00002,act.name
    return act

for obj in list(scene.objects):
    if '-low' in obj.name:
        obj.hide_viewport=True
        obj.hide_render=True
for animal,data in payload['actors'].items():
    rig=scene.objects[animal+'Skeleton']
    rig.animation_data_create()
    rig.data.display_type='STICK'
    rig.show_in_front=False
    actions=[bake(rig,m) for m in data['motions']]
    rig.animation_data.action=actions[0]
    rig.location.x=0
    rig.location.y={'wolf':-2.84,'hare':-1.22,'roe':.21,'boar':1.88,'fox':3.42}[animal]
    face_mesh(rig,data['face'])
scene.frame_start=1
scene.frame_end=260
scene.frame_set(4)
bpy.ops.object.select_all(action='DESELECT')
wolf=scene.objects['wolfSkeleton']
bpy.context.view_layer.objects.active=wolf
wolf.select_set(True)
# Show the five subjects at their relative size, looking to screen right.
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.overlay.show_overlays=False
            space.shading.type='SOLID'
            space.shading.color_type='TEXTURE'
            region=space.region_3d
            region.view_distance=6.9
            region.view_location=(0,0,.49)
            region.view_rotation=(Vector((0,0,.49))-Vector((4.,-.54,1.05))).to_track_quat('-Z','Y')
            region.view_perspective='ORTHO'
text=bpy.data.texts.new('О движениях')
text.write("""Matt Wolfe's AI Animal Channel  /  Игровые движения
https://www.youtube.com/@mreflow
Нажмите пробел для просмотра. В сцене 60 кадров в секунду.
Выберите нужный скелет в Outliner. Откройте Dope Sheet → Action Editor
и выберите действие с соответствующим названием животного. Для показа костей включите
Overlays (Shift + Alt + Z) и In Front в свойствах скелета. Движения записаны на месте.
«Разворот» повторяет нажатие стрелки вниз. Волк переступает и поворачивается на 180°.
Галоп, рысь и бег всех четырёх видов добычи зациклены. Остальные фазы проигрываются один раз.
Снег, наклоны на поворотах, отдельные волоски и моргание добавляет игровой движок.
Исходные движения CC0, видео и разметка BADJA перечислены в art/reference/README.md.
""")
bpy.ops.wm.save_as_mainfile(filepath=str(Path('art/Animals-Motion.blend').resolve()),compress=True)
