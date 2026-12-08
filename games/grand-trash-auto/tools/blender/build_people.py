"""Residents: MakeHuman people (the MPFB add-on for Blender) with skin,
clothes, shoes and hair from MakeHuman's CC0 asset pack, rigged and given a
one-second looping walk. Each is written to public/assets/models/built/
person_*.glb, standing on the ground and facing the game's forward.

Needs the MPFB extension (blender --command extension install -s -e mpfb) and
the asset pack unzipped to assets-src/makehuman/pack.

Run with:  blender -b -P tools/blender/build_people.py
"""

import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

HERE = os.path.dirname(__file__)
PACK = os.path.join(HERE, "..", "..", "assets-src", "makehuman", "pack")
OUT = os.path.join(HERE, "..", "..", "public", "assets", "models", "built")
TEXTURE = 512  # pixels a side; they are only ever seen from the truck

# name: (gender, age, weight, height, skin, hair, clothes, shoes)
PEOPLE = {
    "person_a": (1.0, 0.5, 0.55, 0.6, "young_caucasian_male", "short02", "male_casualsuit02", "shoes01"),
    "person_b": (0.0, 0.5, 0.45, 0.45, "young_african_female", "ponytail01", "female_casualsuit02", "shoes02"),
    "person_c": (1.0, 0.8, 0.7, 0.5, "old_asian_male", "short04", "male_casualsuit05", "shoes03"),
    "person_d": (0.0, 0.6, 0.5, 0.5, "middleage_caucasian_female", "bob01", "female_elegantsuit01", "shoes04"),
    "person_e": (1.0, 0.55, 0.5, 0.65, "middleage_african_male", "short01", "male_worksuit01", "shoes05"),
    "person_f": (0.0, 0.45, 0.4, 0.5, "young_asian_female", "long01", "female_sportsuit01", "shoes06"),
}


def asset(kind, name, ext="mhclo"):
    return os.path.join(PACK, kind, name, f"{name}.{ext}")


def swing(arm, bone, axis, angle):
    """Turn a bone about a direction given in the armature's own space."""
    pb = arm.pose.bones[bone]
    head = pb.head.copy()
    pb.matrix = Matrix.Translation(head) @ Matrix.Rotation(angle, 4, Vector(axis)) @ Matrix.Translation(-head) @ pb.matrix
    bpy.context.view_layer.update()


def walk(arm):
    """Key a walk: arms down by the sides and swinging against the legs."""
    side_axis, forward_axis = (1, 0, 0), (0, 1, 0)
    used = ["upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r", "spine_01"]
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    frames = 24
    for f in range(frames + 1):
        p = math.tau * f / frames
        for name in used:
            arm.pose.bones[name].matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update()
        swing(arm, "spine_01", (0, 0, 1), 0.06 * math.sin(p))
        for side, sign, phase in (("l", 1, p), ("r", -1, p + math.pi)):
            # Legs: forward is -Y, so a negative turn about X carries the foot ahead.
            swing(arm, f"thigh_{side}", side_axis, -0.42 * math.sin(phase))
            swing(arm, f"calf_{side}", side_axis, 0.75 * max(0.0, math.sin(phase + 2.1)) ** 1.5)
            swing(arm, f"foot_{side}", side_axis, 0.2 * math.sin(phase))
            # Arms: down from the A-pose, then swinging against the leg on that side.
            swing(arm, f"upperarm_{side}", forward_axis, sign * 0.62)
            swing(arm, f"upperarm_{side}", side_axis, 0.38 * math.sin(phase))
            swing(arm, f"lowerarm_{side}", side_axis, -0.25 - 0.15 * math.sin(phase))
        for name in used:
            arm.pose.bones[name].keyframe_insert("rotation_quaternion", frame=f)
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, frames
    bpy.context.scene.render.fps = 24
    arm.animation_data.action.name = "walk"


def unmask(obj, mod):
    """Do what a mask modifier does, for good: drop the body's helper
    geometry and the skin hidden under clothes, so none of it is exported."""
    group = obj.vertex_groups.get(mod.vertex_group)
    if group is None:
        obj.modifiers.remove(mod)
        return
    inside = set()
    for v in obj.data.vertices:
        if any(g.group == group.index and g.weight > 0 for g in v.groups):
            inside.add(v.index)
    keep_inside = not mod.invert_vertex_group
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    doomed = [v for v in bm.verts if (v.index in inside) != keep_inside]
    bmesh.ops.delete(bm, geom=doomed, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.modifiers.remove(mod)
    print("unmasked", obj.name, group.name, len(doomed))


def person(name, gender, age, weight, height, skin, hair, clothes, shoes):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    macro = TargetService.get_default_macro_info_dict()
    macro.update(gender=gender, age=age, weight=weight, height=height)
    race = skin.split("_")[1]
    macro["race"] = {k: (1.0 if k == race else 0.0) for k in macro["race"]}
    body = HumanService.create_human(scale=0.1, macro_detail_dict=macro)
    HumanService.set_character_skin(asset("skins", skin, "mhmat"), body, skin_type="GAMEENGINE")
    arm = HumanService.add_builtin_rig(body, "game_engine")
    for kind, item in (("clothes", clothes), ("clothes", shoes), ("hair", hair)):
        HumanService.add_mhclo_asset(asset(kind, item), body, asset_type=kind.capitalize(), subdiv_levels=0, material_type="GAMEENGINE")
    HumanService.add_mhclo_asset(asset("eyes", "low-poly"), body, asset_type="Eyes", subdiv_levels=0, material_type="GAMEENGINE")
    TargetService.bake_targets(body)
    for obj in bpy.data.objects:
        for mod in list(obj.modifiers):
            if mod.type == "SUBSURF":
                obj.modifiers.remove(mod)
            elif mod.type == "MASK":
                unmask(obj, mod)
    # They are seen from a truck across the street: a fifth of the triangles
    # is plenty, and there can be two dozen of them on screen.
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        thin = obj.modifiers.new("thin", "DECIMATE")
        thin.ratio = 0.3 if "eye" in obj.name.lower() or "low-poly" in obj.name.lower() else 0.18
        with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj]):
            bpy.ops.object.modifier_move_to_index(modifier="thin", index=0)
            bpy.ops.object.modifier_apply(modifier="thin")
    for img in bpy.data.images:
        if img.size[0] > TEXTURE:
            img.scale(TEXTURE, TEXTURE)
    walk(arm)
    # MakeHuman faces -Y; the exporter then makes that the game's +Z. Turn to face the game's -Z.
    arm.rotation_euler.z = math.pi
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=True, export_animations=True, export_skins=True, export_image_format="AUTO")
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print(f"wrote {path}: about {tris} triangles before masking, {os.path.getsize(path) // 1024} KB")


for who, spec in PEOPLE.items():
    person(who, *spec)
