"""Original folded-polyethylene collectible assets. Blender 5.2, no external assets.

Build: Blender --background --python tools/build_bags.py
Export is Y-up glTF, three named prototypes at the origin. Each has its own
empty root; hide all but the chosen root after loading and clone as required.
Major folds, contents bulges, the gathered throat, knot and free plastic tails
are geometry. The subtle film grain is a generated, packed normal texture.
"""
import bpy
import math
import os
import random
from mathutils import Vector
from math import sin, cos, pi, exp

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public/assets/models')
os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def material(name, color, rough=.3):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['IOR'].default_value = 1.48
    p.inputs['Coat Weight'].default_value = .12
    p.inputs['Coat Roughness'].default_value = .33
    return m


plastic = material('Black polyethylene · stretched film', (.012, .016, .014), .34)
inner = material('Black polyethylene · folded tails', (.017, .021, .019), .35)
tie = material('Recycled green drawcord', (.20, .34, .055), .49)

# Tiny crossed wrinkles are deliberately low amplitude; silhouette is carried
# by the modeled cloth folds, not by a noisy normal map.
N = 256
image = bpy.data.images.new('polyethylene_microfold_normal', width=N, height=N, alpha=False)
pixels = []
for y in range(N):
    for x in range(N):
        u, v = x/N, y/N
        dx = .026*cos(2*pi*(11*u+7*v)) + .016*cos(2*pi*(37*u-19*v)) + .01*cos(2*pi*(67*u+43*v))
        dy = .022*cos(2*pi*(11*u+7*v)) - .014*cos(2*pi*(37*u-19*v)) + .008*cos(2*pi*(67*u+43*v))
        pixels.extend((.5+dx, .5+dy, 1., 1.))
image.pixels = pixels
image.colorspace_settings.name = 'Non-Color'
image.pack()
for m in (plastic, inner):
    nodes, links = m.node_tree.nodes, m.node_tree.links
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = image
    normal = nodes.new('ShaderNodeNormalMap')
    normal.inputs['Strength'].default_value = .42
    links.new(tex.outputs['Color'], normal.inputs['Color'])
    links.new(normal.outputs['Normal'], nodes.get('Principled BSDF').inputs['Normal'])


def mesh(name, vertices, faces, mat, parent=None, uv=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(mat)
    if parent:
        obj.parent = parent
    for p in data.polygons:
        p.use_smooth = True
    if uv:
        layer = data.uv_layers.new(name='UVMap')
        for poly in data.polygons:
            for li in poly.loop_indices:
                layer.data[li].uv = uv[data.loops[li].vertex_index]
    return obj


def smooth_profile(z, profile):
    # Catmull-Rom interpolation for soft bulges, with a precise flat base.
    for i in range(len(profile)-1):
        if profile[i][0] <= z <= profile[i+1][0]:
            p0 = profile[max(0,i-1)][1]
            p1, p2 = profile[i][1], profile[i+1][1]
            p3 = profile[min(len(profile)-1,i+2)][1]
            t = (z-profile[i][0])/(profile[i+1][0]-profile[i][0])
            return max(.008, .5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t))
    return profile[-1][1]


def tube(name, points, radius, mat, parent):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 12
    curve.bevel_resolution = 3
    curve.bevel_depth = radius
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for p, co in zip(spline.bezier_points, points):
        p.co = co
        p.handle_left_type = p.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    curve.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    obj.select_set(False)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def ribbon(name, side, seed, center, parent):
    """An actual folded strip with rolled ends, not a capsule pretending cloth."""
    verts, faces, uv = [], [], []
    along, across = 36, 12
    for i in range(along+1):
        t = i/along
        # A loose, twisting leaf of film emerging from the central knot.
        width = .012 + .046*sin(pi*t*.86)**.7
        reach = .13 if side < 0 else .17
        lift = .13 if side < 0 else .075
        cx = center[0] + side*(.008+reach*t-.015*sin(pi*t))
        cy = center[1] + .025*sin(pi*t+seed*.8)*t
        cz = center[2] + .013 + lift*sin(t*pi*.85) - .045*t
        for j in range(across+1):
            v = j/across*2-1
            theta = t*(2.1+seed*.15) + side*.5
            # Raised outer edges and a center fold catch realistic fine glints.
            crease = .012*abs(v)**2*t + .005*sin(v*pi*3+t*7)*sin(pi*t)
            verts.append((cx+crease*sin(theta), cy+v*width*cos(theta), cz+v*width*sin(theta)+crease))
            uv.append((t*2,j/across))
    for i in range(along):
        for j in range(across):
            a=i*(across+1)+j
            faces.append((a,a+1,a+across+2,a+across+1))
    obj=mesh(name,verts,faces,inner,parent,uv)
    solid=obj.modifiers.new('Film thickness', 'SOLIDIFY')
    solid.thickness=.0018
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.modifier_apply(modifier=solid.name)
    return obj


roots=[]
for variant in range(3):
    rng=random.Random(210+variant)
    parent=bpy.data.objects.new(['Bag_Tall','Bag_Full','Bag_Leaning'][variant],None)
    bpy.context.collection.objects.link(parent)
    roots.append(parent)
    phase=variant*1.83
    scale_x=[.93,1.02,.9][variant]
    scale_y=[.88,.95,.92][variant]
    height=[1.,.9,1.02][variant]
    profile=[(0,.19),(.018,.285),(.07,.355),(.19,.41),(.37,.43),(.55,.397),(.69,.34),(.80,.258),(.9,.13),(.96,.066),(1.0,.058),(1.025,.035)]
    # Uneven pressure from contents gives broad, nonperiodic asymmetry.
    bulges=[(rng.uniform(0,2*pi),rng.uniform(.17,.74),rng.uniform(.028,.075),rng.uniform(.32,.6),rng.uniform(.10,.23)) for _ in range(8)]
    folds=[(2*pi*i/13+rng.uniform(-.13,.13),rng.uniform(.022,.050),rng.uniform(-.6,.6)) for i in range(13)]
    verts,faces,uv=[],[],[]
    A,H=144,100
    for j in range(H+1):
        z=j/H*1.025
        base=smooth_profile(z,profile)
        centerx=.065*sin(z*2.7+phase)*z + (variant-1)*.04*z
        centery=.035*sin(z*4+phase)
        for i in range(A+1):
            a=i/A*2*pi
            r=base
            envelope=sin(pi*min(1,z/1.025))**.6
            for ba,bz,amp,aw,zw in bulges:
                da=math.atan2(sin(a-ba),cos(a-ba))
                r+=amp*exp(-(da/aw)**2-((z-bz)/zw)**2)*envelope
            # Long tension folds converge into the gathered neck, and soften
            # across the supported volume. Each follows a slightly bent path.
            for fa,amp,bend in folds:
                bend_angle=bend*max(0,1-z)**1.7
                da=math.atan2(sin(a-fa-bend_angle),cos(a-fa-bend_angle))
                width=.045+.025*(1-z)
                tension=.2+.8*(min(1,z/.94))**2
                r-=amp*tension*exp(-(da/width)**2)*(.35+.65*envelope)
                r+=amp*.27*tension*exp(-((da-width*1.8)/(width*1.35))**2)
            # A few broad diagonal compressed folds close to the supported base.
            bottom=exp(-((z-.15)/.15)**2)
            r+=.018*sin(28*z+3*a+phase)*bottom
            r+=.007*sin(45*z+6*a+phase)*sin(3*a+phase)**4*envelope
            r+=.0022*sin(a*37+z*18)*envelope
            zz=z*height
            if j>0:
                zz+=.009*sin(a*5+phase)*exp(-((z-.055)/.07)**2)
            verts.append((centerx+scale_x*r*cos(a),centery+scale_y*r*sin(a),max(0,zz)))
            uv.append((i/A*2,z*2))
    for j in range(H):
        for i in range(A):
            a=j*(A+1)+i
            faces.append((a,a+1,a+A+2,a+A+1))
    # Ground-contact and pinched-top caps have no inflated sphere undersides.
    faces.append(tuple(reversed(range(A))))
    faces.append(tuple(H*(A+1)+i for i in range(A)))
    body=mesh('Film_body_'+str(variant+1),verts,faces,plastic,parent,uv)
    neck=(.065*sin(2.7+phase)+(variant-1)*.04,.035*sin(4+phase),.985*height)
    # A twisted knot is a flattened, creased toroid around the gathered throat.
    kv,kf=[],[]
    K,J=56,12
    for i in range(K):
        a=i/K*2*pi
        for j in range(J):
            b=j/J*2*pi
            rad=.055+.015*cos(b)+.004*sin(a*3+b*2)
            kv.append((neck[0]+rad*cos(a),neck[1]+rad*sin(a)*.78,neck[2]+.02+.016*sin(b)+.011*sin(a*2)))
    for i in range(K):
        for j in range(J):
            kf.append((i*J+j,i*J+(j+1)%J,((i+1)%K)*J+(j+1)%J,((i+1)%K)*J+j))
    mesh('Tight_plastic_knot_'+str(variant+1),kv,kf,inner,parent)
    ribbon('Loose_tied_tail_L_'+str(variant+1),-1,variant,neck,parent)
    ribbon('Loose_tied_tail_R_'+str(variant+1),1,variant+.5,neck,parent)
    # A narrow drawcord peeks through the knot; it is not a luminous collectible.
    points=[]
    for i in range(17):
        a=i/16*2*pi
        points.append((neck[0]+.064*cos(a),neck[1]+.048*sin(a),neck[2]-.014+.006*sin(a*2)))
    tube('Drawcord_'+str(variant+1),points,.004,tie,parent)

# Join same-part geometry so each prototype needs three material draws, not a
# separate draw for every piece of film. Preserve roots for independent clones.
for root in roots:
    bpy.ops.object.select_all(action='DESELECT')
    film=[obj for obj in root.children_recursive if obj.type=='MESH' and not obj.name.startswith('Drawcord')]
    for obj in film:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=film[0]
    bpy.ops.object.join()
    film[0].name='Polyethylene_'+root.name

# Export all three trees, same origin. No scene lighting or rendering props.
bpy.ops.object.select_all(action='DESELECT')
for root in roots:
    root.select_set(True)
    for child in root.children_recursive:
        child.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'trash-bags.glb'), export_format='GLB',use_selection=True,export_yup=True,export_apply=True,export_animations=False,export_materials='EXPORT',export_extras=True)

# Studio inspection image, generated outside tracked model assets.
for i,root in enumerate(roots):
    root.location=( (i-1)*1.12, 0, 0)
bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.002))
ground=bpy.context.object
ground.name='Studio floor (not exported)'
ground.data.materials.append(material('Studio warm grey',(.16,.18,.16),.8))
world=bpy.data.worlds.new('Studio')
bpy.context.scene.world=world
world.use_nodes=True
world.node_tree.nodes.get('Background').inputs[0].default_value=(.28,.32,.30,1)
world.node_tree.nodes.get('Background').inputs[1].default_value=.45
def area(name,location,energy,color,size,target):
    data=bpy.data.lights.new(name,'AREA')
    data.energy=energy
    data.color=color
    data.shape='DISK'
    data.size=size
    obj=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    obj.location=location
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
area('Broad warm key',(-3,-4,5),650,(1,.87,.7),4,(0,0,.5))
area('Cool rim',(3,1,3),900,(.70,.83,1),3,(0,0,.5))
area('Long front strip',(0,-4,2),180,(.9,1,.9),2,(0,0,.5))
data=bpy.data.cameras.new('Review camera')
cam=bpy.data.objects.new('Review camera',data)
bpy.context.collection.objects.link(cam)
cam.location=(3.2,-6,3.2)
cam.rotation_euler=(Vector((0,0,.55))-cam.location).to_track_quat('-Z','Y').to_euler()
data.type='ORTHO'
data.ortho_scale=4.1
bpy.context.scene.camera=cam
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=48
scene.cycles.use_denoising=True
scene.render.resolution_x=1500
scene.render.resolution_y=850
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.filepath=os.path.join(ROOT,'..','trash-bags-review.png')
scene.view_settings.view_transform='AgX'
bpy.ops.render.render(write_still=True)
print('Exported three original trash bag variants:',os.path.join(OUT,'trash-bags.glb'))
