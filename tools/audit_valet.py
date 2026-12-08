import bpy, os, math
rig=bpy.data.objects['ValetRig']
for t in rig.animation_data.nla_tracks:t.mute=True
for name in ['Idle','Run','Jump','Slide']:
    rig.animation_data.action=bpy.data.actions[name]
    bpy.context.scene.frame_set(6);bpy.context.view_layer.update();low=999;high=-999
    for o in rig.children:
        if o.type!='MESH':continue
        ev=o.evaluated_get(bpy.context.evaluated_depsgraph_get());me=ev.to_mesh()
        zs=[(ev.matrix_world@v.co).z for v in me.vertices];low=min(low,min(zs));high=max(high,max(zs));ev.to_mesh_clear()
    print('POSE_BOUNDS',name,round(low,3),round(high,3))
