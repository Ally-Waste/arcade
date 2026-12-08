"""Shared helpers for the Blender asset scripts.

Everything is built from axis-aligned boxes and a few hand-made meshes,
grouped by material name. The game swaps each named material for its own
(textured, lit at night) version, so no images are exported from here.
UVs are world metres, so a tiling texture lands at real-world scale.

Run with:  blender -b -P tools/blender/build_buildings.py
"""

import math
import random

import bmesh  # noqa: F401
import bpy

# Blender is Z-up. Buildings run along Y, with the street face at -X.


class Kit:
    def __init__(self, seed=1):
        self.rnd = random.Random(seed)
        self.parts = {}  # material name -> (verts, faces, uvs per face)
        self.normals = {}  # material name -> a normal per vertex, where the shape sets its own

    def _part(self, mat):
        return self.parts.setdefault(mat, ([], [], []))

    def box(self, mat, x0, x1, y0, y1, z0, z1):
        """A box between two corners."""
        verts, faces, uvs = self._part(mat)
        n = len(verts)
        verts += [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        quads = [
            ((0, 3, 2, 1), "z"), ((4, 5, 6, 7), "z"),  # bottom, top
            ((0, 1, 5, 4), "y"), ((2, 3, 7, 6), "y"),  # -y, +y
            ((1, 2, 6, 5), "x"), ((3, 0, 4, 7), "x"),  # +x, -x
        ]
        for idx, axis in quads:
            faces.append(tuple(n + i for i in idx))
            uvs.append([self._uv(verts[n + i], axis) for i in idx])

    def quad(self, mat, a, b, c, d, axis="z"):
        verts, faces, uvs = self._part(mat)
        n = len(verts)
        verts += [a, b, c, d]
        faces.append((n, n + 1, n + 2, n + 3))
        uvs.append([self._uv(v, axis) for v in (a, b, c, d)])

    def tri(self, mat, a, b, c, axis="x"):
        verts, faces, uvs = self._part(mat)
        n = len(verts)
        verts += [a, b, c]
        faces.append((n, n + 1, n + 2))
        uvs.append([self._uv(v, axis) for v in (a, b, c)])


    def prism(self, mat, pts, x0, x1):
        """A side profile of (y, z) points, anticlockwise seen from +x,
        pushed through from x0 to x1."""
        verts, faces, uvs = self._part(mat)
        n, m = len(verts), len(pts)
        verts += [(x1, y, z) for y, z in pts] + [(x0, y, z) for y, z in pts]
        faces.append(tuple(n + i for i in range(m)))
        uvs.append([(y, z) for y, z in pts])
        faces.append(tuple(n + m + i for i in reversed(range(m))))
        uvs.append([(y, z) for y, z in reversed(pts)])
        for i in range(m):
            j = (i + 1) % m
            faces.append((n + i, n + m + i, n + m + j, n + j))
            uvs.append([(x1, 0), (x0, 0), (x0, 1), (x1, 1)])

    def lathe(self, mat, profile, segs=28, centre=(0, 0, 0)):
        """Spin a profile of (x, radius) points round the x axis."""
        verts, faces, uvs = self._part(mat)
        n, m = len(verts), len(profile)
        cx, cy, cz = centre
        for x, r in profile:
            for j in range(segs):
                a = 2 * math.pi * j / segs
                verts.append((cx + x, cy + r * math.cos(a), cz + r * math.sin(a)))
        for i in range(m - 1):
            for j in range(segs):
                k = (j + 1) % segs
                faces.append((n + i * segs + j, n + i * segs + k, n + (i + 1) * segs + k, n + (i + 1) * segs + j))
                uvs.append([(j / segs, i / m), (k / segs, i / m), (k / segs, (i + 1) / m), (j / segs, (i + 1) / m)])

    def raw(self, mat, points, face_uvs, normals=None):
        """One face from its own points, with its own UVs and normals."""
        verts, faces, uvs = self._part(mat)
        n = len(verts)
        verts += points
        faces.append(tuple(range(n, n + len(points))))
        uvs.append(face_uvs)
        if normals:
            self.normals.setdefault(mat, []).extend(normals)

    @staticmethod
    def _uv(v, axis):
        x, y, z = v
        return (y, z) if axis == "x" else (x, z) if axis == "y" else (x, y)

    def export(self, path, bevel=None, smooth=()):
        """Write one mesh per material to a GLB and clear the scene. `bevel`
        rounds the hard edges of the named materials by that many metres;
        `smooth` shades the named materials as curved surfaces."""
        bevel = bevel or {}
        bpy.ops.wm.read_factory_settings(use_empty=True)
        for name, (verts, faces, uvs) in self.parts.items():
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(verts, [], faces)
            layer = mesh.uv_layers.new(name="UVMap")
            i = 0
            for face_uvs in uvs:
                for uv in face_uvs:
                    layer.data[i].uv = uv
                    i += 1
            mesh.materials.append(bpy.data.materials.new(name))
            mesh.update()
            obj = bpy.data.objects.new(name, mesh)
            bpy.context.scene.collection.objects.link(obj)
            if name in bevel:
                mod = obj.modifiers.new("bevel", "BEVEL")
                mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel[name], 2, "ANGLE", math.radians(40)
                rounded = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
                obj.modifiers.clear()
                obj.data = mesh = rounded
            if name in bevel or name in smooth:
                for p in mesh.polygons:
                    p.use_smooth = True
                mesh.set_sharp_from_angle(angle=math.radians(40))
            if name in self.normals:
                for p in mesh.polygons:
                    p.use_smooth = True
                mesh.normals_split_custom_set_from_vertices(self.normals[name])
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_apply=True, export_materials="EXPORT")
        tris = sum(len(f) - 2 for _, faces, _ in self.parts.values() for f in faces)
        print(f"wrote {path}: {len(self.parts)} materials, {tris} triangles")
