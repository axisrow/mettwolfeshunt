"""One portable glTF 2.0 file per animal. Run in Blender 4.3 with -- <animal>."""
import bpy
import sys
import json
from pathlib import Path

animal=sys.argv[-1]
prefix={'wolf':'Волк','hare':'Заяц','roe':'Косуля','boar':'Кабан','fox':'Лисица','opossum':'Опоссум'}[animal]
rig=bpy.data.objects[animal+'Skeleton']
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
rig.location=(0,0,0)
for obj in rig.children:
    obj.select_set(True)
# Actions are filtered in memory. Do not write to the source BLEND.
for act in list(bpy.data.actions):
    if not act.name.startswith(prefix+' · '):
        bpy.data.actions.remove(act,do_unlink=True)
bpy.context.scene.frame_set(1)
bpy.context.view_layer.update()
path=Path('art/'+animal.title()+'.glb').resolve()
bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,export_format='GLB',
    export_image_format='AUTO',export_animations=True,export_force_sampling=True,
    # Preserve the small corrections on the planted forepaws in the sniff action.
    export_optimize_animation_size=False,
    export_animation_mode='ACTIONS',export_anim_single_armature=True,
    export_anim_slide_to_zero=True,export_frame_range=False,export_nla_strips=False,
    export_rest_position_armature=True,export_lights=False,export_cameras=False)
with path.open('rb') as f:
    f.seek(12)
    length=int.from_bytes(f.read(4),'little')
    assert f.read(4)==b'JSON'
    meta=json.loads(f.read(length))
    actions=meta['animations']
    assert len(actions)==(7 if animal=='wolf' else 3),[a['name'] for a in actions]
    assert all(a['name'].startswith(prefix+' · ') for a in actions)
    print(path.name,len(actions),'actions ·',len(meta['skins']),'skin(s) ·',meta['images'])
    for a in actions:
        durations=[meta['accessors'][s['input']]['max'][0] for s in a['samplers']]
        print(a['name'],round(max(durations),3),'s')
