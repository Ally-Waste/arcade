"""Original Ally valet. Authored surfaces, armature, and animation -> portable GLB.
Run with Blender --background --python tools/build_valet.py.
Coordinates in modeling helpers are X / up Y / forward -Z (game space).
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector
from math import sin, cos, pi, exp
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public/assets/models/valet.glb')
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)

def V(p): return Vector((p[0], -p[2], p[1]))
def M(name, hex, rough=.6, metal=0):
    h=hex.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    c=[v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4 for v in c]
    m=bpy.data.materials.new(name); m.diffuse_color=(*c,1); m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=(*c,1)
    bs.inputs['Roughness'].default_value=rough; bs.inputs['Metallic'].default_value=metal
    return m
skin=M('warm skin', '#ce9671', .52); skin.node_tree.nodes.get('Principled BSDF').inputs['Subsurface Weight'].default_value=.08
lip=M('warm lips','#a76856',.57); ear=M('ear interior','#b77a5e',.65)
green=M('Ally technical twill','#78ac42',.72); greenDark=M('bound seams','#45682c',.8)
shirt=M('charcoal undershirt','#28302b',.85); pants=M('workwear canvas','#28332d',.85)
seam=M('canvas seams','#4b574a',.8); hair=M('dark walnut hair','#382921',.73)
reflect=M('silver reflective ribbon','#d8dec7',.34,.12)
sole=M('warm rubber sole','#c2bfa7',.86); rubber=M('soft black rubber','#202820',.75)
glove=M('glove fabric','#bcc9a2',.82); grip=M('glove grip','#43513a',.88)
white=M('eye ivory','#fff5e1',.29); iris=M('hazel iris','#68482b',.27)
pupil=M('pupil','#111b15',.16); glint=M('eye catchlight','#ffffff',.12)
metal=M('aged nickel hardware','#999e85',.3,.65)
objects=[]; rigid={}; bindtype={}; eyelids=[]

def finish(o,name,mat,bone=None,kind=None):
    o.name=name; o.data.materials.clear(); o.data.materials.append(mat)
    for f in o.data.polygons:f.use_smooth=True
    objects.append(o)
    if bone:rigid[o.name]=bone
    if kind:bindtype[o.name]=kind
    return o

def mesh(name,verts,faces,mat,bone=None,kind=None,sub=0):
    data=bpy.data.meshes.new(name); data.from_pydata([V(p) for p in verts],[],faces);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o)
    if sub:
        mod=o.modifiers.new('tailored subdivision','SUBSURF');mod.levels=sub
        bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(o,name,mat,bone,kind)

def ell(name,c,s,mat,bone=None,kind=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=20,location=V(c))
    o=bpy.context.object;o.scale=(s[0],s[2],s[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,name,mat,bone,kind)

def path(name,points,r,mat,bone=None,kind=None):
    c=bpy.data.curves.new(name,'CURVE');c.dimensions='3D';c.resolution_u=5;c.bevel_depth=r;c.bevel_resolution=2
    spl=c.splines.new('BEZIER');spl.bezier_points.add(len(points)-1)
    for p,co in zip(spl.bezier_points,points):p.co=V(co);p.handle_left_type='AUTO';p.handle_right_type='AUTO'
    o=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.convert(target='MESH');o.select_set(False)
    return finish(o,name,mat,bone,kind)

def loft(name,rings,mat,bone=None,kind=None,n=48,sub=2,fold=0):
    # Ring = (height, x center, z center, x radius, z radius).
    verts=[]
    for k,(y,x,z,rx,rz) in enumerate(rings):
        for j in range(n):
            a=2*pi*j/n
            wrinkle=fold*(sin(a*7+y*33)+.4*sin(a*13-y*21))*sin(pi*k/(len(rings)-1))**2
            verts.append((x+(rx+wrinkle)*cos(a),y,z+(rz+wrinkle*.6)*sin(a)))
    faces=[]
    for k in range(len(rings)-1):
        for j in range(n):faces.append((k*n+j,k*n+(j+1)%n,(k+1)*n+(j+1)%n,(k+1)*n+j))
    faces.append(tuple(reversed(range(n))));faces.append(tuple((len(rings)-1)*n+j for j in range(n)))
    return mesh(name,verts,faces,mat,bone,kind,sub)

def union(name,parts,mat,kind,voxel=.013):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:o.select_set(True);objects.remove(o);rigid.pop(o.name,None);bindtype.pop(o.name,None)
    bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();o=bpy.context.object
    rem=o.modifiers.new('organic continuous surface','REMESH');rem.mode='VOXEL';rem.voxel_size=voxel;rem.use_smooth_shade=True
    bpy.ops.object.modifier_apply(modifier=rem.name)
    sm=o.modifiers.new('relax surface','SMOOTH');sm.factor=.7;sm.iterations=5;bpy.ops.object.modifier_apply(modifier=sm.name)
    dec=o.modifiers.new('preserve silhouette','DECIMATE');dec.ratio=.65;bpy.ops.object.modifier_apply(modifier=dec.name)
    return finish(o,name,mat,kind=kind)

# A relaxed chest and tapered waist, with cloth fullness and integrated sleeves.
body=loft('jacket chest',[(1.01,0,.01,.22,.155),(1.025,0,.005,.26,.18),(1.08,0,0,.275,.19),(1.22,0,0,.27,.19),(1.39,0,0,.30,.205),(1.57,0,0,.34,.205),(1.65,0,0,.32,.19),(1.73,0,0,.20,.15),(1.75,0,0,.12,.1)],green,kind='upper',fold=.003)
sleeves=[]
for s in [-1,1]:
    sleeves.append(loft('sleeve',[(1.34,s*.49,0,.105,.12),(1.36,s*.49,0,.125,.135),(1.47,s*.445,0,.125,.132),(1.59,s*.36,0,.145,.143),(1.64,s*.30,0,.13,.135)],green,kind='upper',fold=.004))
union('continuous tailored jacket',[body,*sleeves],green,'upper')
# Neck above open placket, covered edge with shaped collar.
ell('neck',(0,1.79,0),(.105,.15,.105),skin,'neck')
loft('ribbed shirt collar',[(1.71,0,0,.125,.11),(1.745,0,0,.145,.12),(1.78,0,0,.11,.09)],shirt,'spine',sub=2)
for s in [-1,1]:
    mesh('folded collar',[(s*.025,1.74,-.13),(s*.13,1.76,-.11),(s*.23,1.65,-.16),(s*.11,1.61,-.217)],[(0,1,2,3)],greenDark,'spine',sub=2)
    # Ribbons conform to jacket surface instead of sitting on square plates.
    verts=[]
    for y in [1.08,1.14,1.28,1.42,1.56,1.64]:
        for dx in [-.022,.022]:
            x=s*.19+dx; rz=.19 if y<1.3 else .205; rx=.275 if y<1.3 else .34
            verts.append((x,y,-rz*math.sqrt(max(.1,1-(x/rx)**2))-.006))
    mesh('front reflector',verts,[(2*k,2*k+1,2*k+3,2*k+2) for k in range(5)],reflect,kind='upper',sub=1)
    verts=[]
    for y in [1.12,1.28,1.48,1.63]:
        for dx in [-.022,.022]:
            x=s*.19+dx;verts.append((x,y,.205*math.sqrt(max(.1,1-(x/.34)**2))+.005))
    mesh('back reflector',verts,[(2*k,2*k+1,2*k+3,2*k+2) for k in range(3)],reflect,kind='upper',sub=1)
    # Dimensional patch pockets with round corners, top hem, and stitching.
    pocket=loft('chest pocket',[(1.35,s*.13,-.174,.065,.024),(1.36,s*.13,-.18,.079,.025),(1.45,s*.13,-.184,.078,.024),(1.46,s*.13,-.181,.074,.018)],greenDark,'spine',n=32,sub=2)
    path('pocket seam',[(s*.06,1.45,-.21),(s*.13,1.446,-.215),(s*.20,1.45,-.196)],.003,green,'spine')
    for yy in [1.07,1.11]:
        path('stitched sleeve cuff',[(s*.39,1.36,-.06),(s*.48,1.34,-.138),(s*.59,1.35,-.04)],.004,greenDark,kind='upper')
# Waistband wraps completely around the deforming torso.
loft('reflective waist band',[(1.12,0,0,.28,.197),(1.17,0,0,.28,.197)],reflect,kind='upper',sub=1)
path('zipper',[(0,1.04,-.192),(0,1.32,-.203),(0,1.59,-.21),(0,1.73,-.135)],.009,greenDark,'spine')
path('zipper teeth',[(0,1.055,-.202),(0,1.32,-.214),(0,1.59,-.221)],.003,metal,'spine')
for y in [1.08+i*.018 for i in range(27)]:
    path('zip tooth',[(-.006,y,-.215),(.006,y,-.215)],.002,metal,'spine')
ell('zip pull',(0,1.59,-.23),(.014,.027,.009),metal,'spine')
# Pants: two continuous tapering legs and a single relaxed hip surface.
hip=ell('hip volume',(0,.99,.025),(.27,.18,.185),pants,kind='lower')
legs=[]
for s in [-1,1]:
    legs.append(loft('trouser leg',[(.17,s*.175,.015,.10,.09),(.19,s*.175,.015,.118,.105),(.28,s*.18,.025,.12,.11),(.40,s*.18,.018,.115,.12),(.53,s*.175,-.005,.13,.125),(.65,s*.17,.01,.14,.14),(.84,s*.155,.02,.157,.16),(1.04,s*.13,.025,.16,.155)],pants,kind='lower',fold=.006))
union('continuous canvas trousers',[hip,*legs],pants,'lower',.011)
for s in [-1,1]:
    path('outer leg double stitch',[(s*.285,.22,.02),(s*.303,.43,.02),(s*.31,.65,.02),(s*.306,.84,.02),(s*.26,1.04,.02)],.0028,seam,kind='lower')
    path('knee seam',[(s*.175-.09,.53,-.098),(s*.175,.505,-.133),(s*.175+.09,.53,-.098)],.003,seam,kind='lower')
    # Rounded organic boots: wide toe, fitted ankle, beveled rubber tread.
    foot=f'foot_{"L" if s<0 else "R"}'
    ell('boot leather',(s*.175,.138,-.066),(.137,.13,.205),rubber,foot)
    ell('soft toe cap',(s*.175,.112,-.17),(.139,.09,.13),rubber,foot)
    ell('rubber sole',(s*.175,.055,-.075),(.148,.044,.227),sole,foot)
    path('boot welt',[(s*.175-.13,.079,-.16),(s*.175-.08,.077,-.28),(s*.175+.08,.077,-.28),(s*.175+.13,.079,-.16)],.006,rubber,foot)
    for y,z in [(.221,-.08),(.205,-.115),(.18,-.15)]:
        path('woven boot lace',[(s*.175-.055,y,z),(s*.175,y+.008,z-.014),(s*.175+.055,y,z)],.005,sole,foot)
    path('boot heel loop',[(s*.175-.025,.225,.07),(s*.175,.275,.09),(s*.175+.025,.225,.07)],.008,greenDark,foot)
# Rounded forearms and individually shaped gloved fingers.
for s in [-1,1]:
    side='L' if s<0 else 'R'
    loft('exposed forearm',[(.96,s*.565,-.012,.061,.068),(1.04,s*.55,0,.075,.081),(1.17,s*.525,0,.09,.085),(1.35,s*.49,0,.10,.10)],skin,kind='arm_'+side,n=40,sub=2)
    loft('glove cuff',[(.945,s*.57,-.015,.076,.078),(.998,s*.56,-.01,.078,.08)],grip,'hand_'+side,sub=1)
    ell('gloved palm',(s*.575,.903,-.022),(.075,.089,.052),glove,'hand_'+side)
    ell('glove palm pad',(s*.575,.895,-.069),(.057,.06,.013),grip,'hand_'+side)
    for j in range(4):
        xx=s*(.521+j*.033)
        path('curled glove finger',[(xx,.884,-.023),(xx,.828,-.035),(xx,.815,-.066),(xx,.849,-.086)],.017,glove,'hand_'+side)
        path('finger stitch',[(xx-.012,.845,-.051),(xx,.842,-.055),(xx+.012,.845,-.051)],.0018,grip,'hand_'+side)
    path('opposable thumb',[(s*.515,.936,-.025),(s*.492,.89,-.075),(s*.513,.865,-.088)],.023,glove,'hand_'+side)

# Face is a deformed continuous surface: jaw, cheek pads, orbital region, and nose.
verts=[];faces=[];N=72;R=48
for k in range(R+1):
    phi=pi*k/R; y=cos(phi); ring=sin(phi)
    for j in range(N):
        a=2*pi*j/N; xx=ring*cos(a); zz=ring*sin(a)
        width=.285*(1+.06*exp(-((y+.15)/.35)**2)-.18*max(0,-y)**2)
        x=xx*width; yy=2.085+y*.345; z=zz*.263
        front=max(0,-sin(a))**12
        nose=.074*exp(-((x/.075)**2+((yy-2.055)/.13)**2))+.056*exp(-((x/.067)**2+((yy-2.025)/.047)**2))
        cheeks=.018*(exp(-((x-.158)/.075)**2)+exp(-((x+.158)/.075)**2))*exp(-((yy-2.006)/.08)**2)
        muzzle=.026*exp(-((x/.14)**2+((yy-1.937)/.08)**2))
        brow=.018*exp(-((yy-2.20)/.04)**2)
        z-=front*(nose+cheeks+muzzle+brow)
        verts.append((x,yy,z))
for k in range(R):
    for j in range(N):faces.append((k*N+j,k*N+(j+1)%N,(k+1)*N+(j+1)%N,(k+1)*N+j))
headSurface=mesh('sculpted face',verts,faces,skin,'head',sub=1)
nose=ell('nose volume',(0,2.046,-.315),(.055,.071,.075),skin,'head')
# Voxel union avoids visible primitive intersections around the nose and cheeks.
headSurface=union('sculpted face',[headSurface,nose],skin,'head',.006)
rigid[headSurface.name]='head'

for s in [-1,1]:
    ell('ear',(s*.275,2.075,.008),(.064,.094,.045),skin,'head')
    ell('ear concha',(s*.311,2.077,-.017),(.023,.056,.017),ear,'head')
    path('ear helix',[(s*.31,2.028,-.02),(s*.329,2.084,-.025),(s*.305,2.133,-.02)],.009,skin,'head')
    # Almond eyes: a small exposed sclera, lids wrapping their edges.
    ex=s*.122;ey=2.143;ez=-.237
    ell('sclera',(ex,ey,ez),(.078,.051,.036),white,'head')
    ell('iris',(ex+s*.003,ey-.004,ez-.039),(.031,.035,.009),iris,'head')
    ell('pupil',(ex+s*.003,ey-.004,ez-.047),(.017,.024,.005),pupil,'head')
    ell('catchlight',(ex-.012,ey+.014,ez-.052),(.008,.010,.004),glint,'head')
    upper=[];lower=[]
    for j in range(13):
        a=pi*j/12;xx=ex+.079*cos(a)
        upper.append((xx,ey+.047*sin(a),ez-.016-.018*sin(a)))
        lower.append((xx,ey-.043*sin(a),ez-.016-.019*sin(a)))
    # Thin skin lid, with a closure morph wrapping over the spherical sclera.
    lidverts=[];lidfaces=[];closed=[]
    for row in range(5):
        blend=row/4
        for j in range(25):
            a=pi*j/24
            x=ex+.080*cos(a)
            top=ey+.073*sin(a)+.004
            bottom=ey+.046*sin(a)
            yy=bottom*(1-blend)+top*blend
            zz=ez-.027-.018*sin(a)*(1-blend)
            lidverts.append((x,yy,zz))
            closed.append((x,(ey-.046*sin(a))*(1-blend)+top*blend,zz-.009*(1-blend)))
    for row in range(4):
        for j in range(24):lidfaces.append((row*25+j,row*25+j+1,(row+1)*25+j+1,(row+1)*25+j))
    lid=mesh('eyelid_'+('L' if s<0 else 'R'),lidverts,lidfaces,skin,'head')
    lid.shape_key_add(name='Basis');blink=lid.shape_key_add(name='Blink')
    for v,p in zip(blink.data,closed):v.co=V(p)
    eyelids.append(lid)

    path('lower eyelid',lower,.0065,skin,'head')

    path('expressive eyebrow',[(ex-s*.076,2.228,-.224),(ex-s*.025,2.248,-.248),(ex+s*.048,2.234,-.233),(ex+s*.077,2.212,-.211)],.014,hair,'head')
    ell('nostril',(s*.036,2.005,-.355),(.014,.008,.009),ear,'head')
# Warm asymmetric smile, shaped lower lip and chin rather than painted line.
path('smile crease',[(-.105,1.951,-.242),(-.062,1.932,-.269),(0,1.923,-.283),(.069,1.938,-.267),(.103,1.962,-.244)],.007,lip,'head')
path('lower lip',[(-.055,1.918,-.271),(0,1.912,-.279),(.06,1.929,-.269)],.008,skin,'head')
# Hair shell follows head, short curls around sides with swept forelock.
ell('hair nape',(0,2.22,.102),(.272,.205,.176),hair,'head')
for s in [-1,1]:
    for k in range(5):
        ell('sculpted hair lock',(s*(.233-k*.008),2.145+k*.035,-.025-k*.031),(.041,.057,.034),hair,'head')
for k in range(4):
    path('swept forelock',[(-.22+k*.025,2.287,-.12),(-.16+k*.045,2.33,-.21),(-.06+k*.044,2.315,-.238)],.021,hair,'head')
# Baseball cap: domed panels and curved bill with bound edge.
verts=[];faces=[];N=64;R=16
for k in range(R+1):
    a=(pi/2)*k/R
    for j in range(N):
        b=2*pi*j/N;verts.append((.296*sin(a)*cos(b),2.318+.173*cos(a),.273*sin(a)*sin(b)+.025))
for k in range(R):
    for j in range(N):faces.append((k*N+j,k*N+(j+1)%N,(k+1)*N+(j+1)%N,(k+1)*N+j))
mesh('cap crown',verts,faces,green,'head',sub=1)
for a in [0,pi/3,2*pi/3,pi,4*pi/3,5*pi/3]:
    path('cap seam',[(.297*sin(b)*cos(a),2.319+.174*cos(b),.274*sin(b)*sin(a)+.025) for b in [i*pi/24 for i in range(13)]],.0028,greenDark,'head')
loft('cap binding',[(2.314,0,.025,.298,.275),(2.334,0,.025,.299,.276)],greenDark,'head',sub=1)
verts=[];faces=[]
for k in range(7):
    t=k/6
    for j in range(25):
        a=-pi/2+pi*j/24;x=sin(a)*(.261+t*.015);z=-.12-cos(a)*(.15+t*.19)
        verts.append((x,2.318-.026*t-.035*(x/.276)**2,z))
for k in range(6):
    for j in range(24):faces.append((k*25+j,k*25+j+1,(k+1)*25+j+1,(k+1)*25+j))
bill=mesh('sculpted curved cap bill',verts,faces,green,'head',sub=2)
sol=bill.modifiers.new('fabric thickness','SOLIDIFY');sol.thickness=.012;bpy.context.view_layer.objects.active=bill;bpy.ops.object.modifier_apply(modifier=sol.name)
path('bill edge',[verts[6*25+j] for j in range(25)],.006,greenDark,'head')
ell('cap button',(0,2.491,.025),(.023,.012,.023),greenDark,'head')
# Utility pouch is cloth-shaped and weighted to hips; no rigid cuboid limbs.
loft('utility pouch',[(.76,.31,.075,.057,.05),(.78,.31,.075,.082,.07),(.96,.31,.075,.08,.07),(1.02,.31,.075,.066,.058)],shirt,'hips',sub=2)
path('pouch flap',[(.245,.965,.134),(.31,.955,.15),(.375,.965,.134)],.008,greenDark,'hips')
ell('radio dial',(.31,1.055,.07),(.018,.026,.018),rubber,'hips')
path('radio aerial',[(.337,1.035,.078),(.35,1.18,.078)],.007,rubber,'hips')

# Text meshes remain sharp at every scale and do not require external images.
def text(name,body,loc,size,mat,bone,back=False):
    c=bpy.data.curves.new(name,'FONT');c.body=body;c.align_x='CENTER';c.size=size;c.extrude=.0006;c.bevel_depth=.0003
    o=bpy.data.objects.new(name,c);bpy.context.collection.objects.link(o);o.location=V(loc)
    o.rotation_euler=(pi/2,0,pi if not back else 0)
    # Text local +Y maps up; front faces +Y Blender (game -Z).
    if not back:o.rotation_euler=(pi/2,0,pi);o.scale.x=-1
    bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.convert(target='MESH');o.select_set(False)
    finish(o,name,mat,bone)
text('back brand','ALLY',(0,1.49,.212),.105,reflect,'spine',True)
text('back brand subline','W A S T E',(0,1.435,.213),.031,reflect,'spine',True)
# Front cap emblem is a stylized leaf and circular seam.
path('cap emblem',[(-.045,2.37,-.246),(-.02,2.407,-.237),(.033,2.418,-.23),(.015,2.379,-.247),(-.045,2.37,-.246)],.006,reflect,'head')

# A reusable fine twill normal texture. Clothing reads as cloth under grazing light.
N=128;image=bpy.data.images.new('woven twill normal',width=N,height=N,alpha=False)
pixels=[]
for y in range(N):
    for x in range(N):
        nx=.12*sin(x*2*pi/8)+.04*sin((x+y)*2*pi/16)
        ny=.12*sin(y*2*pi/8)-.04*sin((x+y)*2*pi/16)
        nz=math.sqrt(max(0,1-nx*nx-ny*ny));pixels.extend((.5+nx*.5,.5+ny*.5,.5+nz*.5,1))
image.pixels.foreach_set(pixels);image.colorspace_settings.name='Non-Color';image.pack()
for material in [green,greenDark,pants,shirt,glove]:
    nodes=material.node_tree.nodes;bs=nodes.get('Principled BSDF')
    tex=nodes.new('ShaderNodeTexImage');tex.image=image;normal=nodes.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.32
    material.node_tree.links.new(tex.outputs['Color'],normal.inputs['Color']);material.node_tree.links.new(normal.outputs['Normal'],bs.inputs['Normal'])
for o in objects:
    if o.data.materials[0] not in [green,greenDark,pants,shirt,glove]:continue
    uv=o.data.uv_layers.active or o.data.uv_layers.new(name='Tailored UV')
    for face in o.data.polygons:
        for index in face.loop_indices:
            p=o.matrix_world@o.data.vertices[o.data.loops[index].vertex_index].co
            uv.data[index].uv=(p.x*4,p.z*4)

# Recalculate consistent outward normals after surface authoring.
for o in objects:
    bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(o.data);bm.free()
# Soft warm cheek coloration is baked as vertex color, preserved in glTF.
for o in objects:
    if o.data.materials[0]!=skin or o in eyelids:continue
    colors=o.data.color_attributes.new(name='SkinTint',type='FLOAT_COLOR',domain='CORNER')
    for face in o.data.polygons:
        for i in face.loop_indices:
            p=o.matrix_world@o.data.vertices[o.data.loops[i].vertex_index].co
            warmth=exp(-((abs(p.x)-.16)/.072)**2-((p.z-2.01)/.065)**2)*max(0,min(1,(p.y-.12)*8))
            colors.data[i].color=(1,1-warmth*.13,1-warmth*.16,1)

# Build the skinning skeleton. All continuous surfaces receive blended weights.
armdata=bpy.data.armatures.new('Valet skeleton');rig=bpy.data.objects.new('ValetRig',armdata);bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
bones={}
def bone(name,head,tail,parent=None):
    b=armdata.edit_bones.new(name);b.head=V(head);b.tail=V(tail)
    if parent:b.parent=bones[parent]
    bones[name]=b
bone('root',(0,0,0),(0,.2,0));bone('hips',(0,.99,0),(0,1.14,0),'root');bone('spine',(0,1.14,0),(0,1.64,0),'hips')
bone('neck',(0,1.64,0),(0,1.85,0),'spine');bone('head',(0,1.85,0),(0,2.29,0),'neck')
for s in [-1,1]:
    side='L' if s<0 else 'R'
    bone('upper_arm_'+side,(s*.31,1.62,0),(s*.51,1.24,0),'spine')
    bone('forearm_'+side,(s*.51,1.24,0),(s*.566,.978,-.01),'upper_arm_'+side)
    bone('hand_'+side,(s*.566,.978,-.01),(s*.576,.86,-.04),'forearm_'+side)
    bone('thigh_'+side,(s*.16,.97,0),(s*.175,.53,0),'hips')
    bone('shin_'+side,(s*.175,.53,0),(s*.175,.18,0),'thigh_'+side)
    bone('foot_'+side,(s*.175,.18,0),(s*.175,.10,-.20),'shin_'+side)
bpy.ops.object.mode_set(mode='OBJECT')
def weights(p,kind):
    x,y,z=p;side='L' if x<0 else 'R'
    if kind=='upper':
        arm=max(0,min(1,(abs(x)-.245)/.10))
        if y<1.25:arm=0
        if arm>0:return {'spine':1-arm,'upper_arm_'+side:arm}
        t=max(0,min(1,(y-1.04)/.25));return {'hips':1-t,'spine':t}
    if kind=='lower':
        t=max(0,min(1,(y-.83)/.16))
        if y>.83:return {'hips':t,'thigh_'+side:1-t}
        t=max(0,min(1,(y-.43)/.20));return {'thigh_'+side:t,'shin_'+side:1-t}
    if kind and kind.startswith('arm_'):
        side=kind[-1];t=max(0,min(1,(y-1.18)/.16));return {'upper_arm_'+side:t,'forearm_'+side:1-t}
    return {'hips':1}
for o in objects:
    for b in armdata.bones:o.vertex_groups.new(name=b.name)
    for v in o.data.vertices:
        p=o.matrix_world@v.co;p=(p.x,p.z,-p.y)
        ws={rigid[o.name]:1} if o.name in rigid else weights(p,bindtype.get(o.name))
        for name,w in ws.items():
            if w>.0001:o.vertex_groups[name].add([v.index],w,'REPLACE')
    mod=o.modifiers.new('smooth skeletal deformation','ARMATURE');mod.object=rig;o.parent=rig
# Merge by material while preserving vertex weights: detailed assets, bounded draw calls.
by_mat={}
for o in objects:
    if o not in eyelids:by_mat.setdefault(o.data.materials[0].name,[]).append(o)
for name,parts in by_mat.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:o.select_set(True)
    bpy.context.view_layer.objects.active=parts[0];bpy.ops.object.join();parts[0].name='Valet_'+name.replace(' ','_')

# Native clips: weighted legs bend at knees; upper body counter-rotates.
# Downward limb bones rotate toward the front on positive X; knees bend negative.
scene=bpy.context.scene;scene.render.fps=30
for p in rig.pose.bones:p.rotation_mode='XYZ'
def pose(name,frame,rot=(0,0,0),loc=None):
    p=rig.pose.bones[name];p.rotation_euler=rot;p.keyframe_insert(data_path='rotation_euler',frame=frame)
    p.location=loc or (0,0,0);p.keyframe_insert(data_path='location',frame=frame)
def clip(name,length,fn):
    rig.animation_data_clear();action=bpy.data.actions.new(name);rig.animation_data_create();rig.animation_data.action=action
    for f in range(length+1):
        for b in rig.pose.bones:pose(b.name,f)
        fn(f/length,f)
        if name in ['Run','Idle']:
            scene.frame_set(f);bpy.context.view_layer.update()
            soleObject=next(o for o in rig.children if o.type=='MESH' and o.name=='Valet_warm_rubber_sole')
            evaluated=soleObject.evaluated_get(bpy.context.evaluated_depsgraph_get());surface=evaluated.to_mesh()
            lowest=min((evaluated.matrix_world@v.co).z for v in surface.vertices)
            evaluated.to_mesh_clear()
            # A short flight phase remains in the run. Otherwise one sole plants.
            lift=.035*max(0,sin(f/length*pi*4)) if name=='Run' else 0
            rig.pose.bones['hips'].location.y += .012+lift-lowest
            rig.pose.bones['hips'].keyframe_insert(data_path='location',frame=f)
    track=rig.animation_data.nla_tracks.new();track.name=name;strip=track.strips.new(name,0,action);track.mute=True
    action.use_fake_user=True
    return action

def idle(t,f):
    a=t*2*pi
    pose('hips',f,(0,0,.025*sin(a)),(0,.008*sin(a),0))
    pose('spine',f,(.015*sin(a),.025*sin(a*.5),-.018*sin(a)))
    pose('head',f,(-.025,.04*sin(a),.018*sin(a)))
    for s,side in [(-1,'L'),(1,'R')]:
        pose('upper_arm_'+side,f,(-.07,.02,s*.035))
        pose('forearm_'+side,f,(.22,0,0))
def run(t,f):
    a=t*2*pi;s=sin(a)
    pose('hips',f,(-.05,.065*s,.025*s),(0,.026*(1-cos(a*2)),0))
    pose('spine',f,(-.10,-.1*s,-.018*s));pose('head',f,(.085,0,.035*s))
    for sign,side in [(1,'L'),(-1,'R')]:
        swing=sin(a+(0 if sign==1 else pi));bend=max(0,-cos(a+(0 if sign==1 else pi)))
        pose('thigh_'+side,f,(swing*.65,0,0))
        pose('shin_'+side,f,(-.12-bend*1.13,0,0))
        pose('foot_'+side,f,(-.1-.24*bend,0,0))
        pose('upper_arm_'+side,f,(-swing*.48,0,-sign*.06))
        pose('forearm_'+side,f,(.82+.15*swing,0,0))
        pose('hand_'+side,f,(.08,0,sign*.06))
def jump(t,f):
    pose('hips',f,(.08,0,0));pose('spine',f,(-.10,0,0));pose('head',f,(.08,0,0))
    for s,side in [(-1,'L'),(1,'R')]:
        pose('thigh_'+side,f,(.8 if s<0 else -.2,0,0));pose('shin_'+side,f,(-.95 if s<0 else -1.2,0,0))
        pose('upper_arm_'+side,f,(.6,0,s*.22));pose('forearm_'+side,f,(.9,0,0))
def slide(t,f):
    pose('hips',f,(0,0,0),(0,-.68,0));pose('spine',f,(1.,0,0));pose('head',f,(-.5,0,0))
    for s,side in [(-1,'L'),(1,'R')]:
        pose('thigh_'+side,f,(1.5,0,s*.035));pose('shin_'+side,f,(-.1,0,0))
        pose('upper_arm_'+side,f,(-.4,0,s*.2));pose('forearm_'+side,f,(.6,0,0))
clips=[clip('Idle',90,idle),clip('Run',24,run),clip('Jump',24,jump),clip('Slide',24,slide)]
# Export actions independently, not a baked timeline containing all states.
rig.animation_data_clear();scene.frame_set(0)
for p in rig.pose.bones:p.rotation_euler=(0,0,0);p.location=(0,0,0)
# Attach actions to NLA tracks so the exporter reliably finds each clip.
rig.animation_data_create()
for action in clips:
    track=rig.animation_data.nla_tracks.new();track.name=action.name;track.mute=True;track.strips.new(action.name,0,action)
os.makedirs(os.path.dirname(OUT),exist_ok=True)
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for o in rig.children:o.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_nla_strips=True,export_skins=True,export_morph=True,export_apply=False,export_yup=True)
print('EXPORTED',OUT)
# Studio turntable still for asset review, separate from runtime delivery.
for track in rig.animation_data.nla_tracks:track.mute=True
rig.animation_data.action=clips[0];scene.frame_set(0)
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.005));floor=bpy.context.object;floor.data.materials.append(M('studio floor','#bac7b0',.85))
world=bpy.data.worlds.new('Studio');world.use_nodes=True;world.node_tree.nodes.get('Background').inputs[0].default_value=(.22,.26,.3,1);world.node_tree.nodes.get('Background').inputs[1].default_value=.4;scene.world=world
for loc,power,size in [((3,4,5),450,4),((-3,2,3),250,3),((0,-3,4),500,3)]:
    bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(Vector((0,0,1.3))-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(3.1,6.2,2.7));cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,1.25))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=3.1;scene.camera=cam
scene.render.engine='CYCLES';scene.cycles.samples=48;scene.cycles.use_denoising=True;scene.render.resolution_x=900;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG';scene.render.filepath=os.path.join(ROOT,'tools/valet-review.png')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT,'tools/valet.blend'))
bpy.ops.render.render(write_still=True)
