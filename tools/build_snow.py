"""Adapt Blender Studio Snow v4.2 (v4 download) to Ally's browser character.
Snow Rig (CC) Blender Foundation | studio.blender.org — CC BY 4.0.
The original facial sculpt/topology and skin detail are retained. Clothing,
fitted baseball cap and short hair,
portable shading, export skeleton, Blink bake and gameplay clips are adapted.
Source: https://studio.blender.org/characters/snow/v4/
Run: Blender --background --python tools/build_snow.py
"""
import bpy,bmesh,os,sys,math,json,numpy as np
from mathutils import Vector,Matrix,Quaternion
from math import pi,sin,cos
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE=os.path.join(ROOT,'tools/.cache/snow'); SOURCE=os.path.join(CACHE,'Snow/snow_v4.2.blend')
TEX=os.path.join(CACHE,'Snow/textures');OUT=os.environ.get('ALLY_CHARACTER_OUT',os.path.join(ROOT,'public/assets/models/valet.glb'))
bpy.ops.wm.open_mainfile(filepath=SOURCE,use_scripts=False)
scene=bpy.context.scene; sourceRig=bpy.data.objects['RIG-Snow'];meta=bpy.data.objects['META-Snow']
# Transform source's -Y-facing authoring space to the game's -Z-facing glTF space.
S=2.5/1.858; T=Matrix.Diagonal((S,S,S,1))@Matrix.Rotation(pi,4,'Z')
for o in bpy.data.objects:
 if o.type=='MESH':
  for m in o.modifiers:
   if m.type=='SUBSURF':m.levels=1;m.render_levels=1
# Close fingers slightly to read as relaxed gloved hands rather than a T-pose fan.
for p in sourceRig.pose.bones:
 if p.name.startswith('FK-Finger_'):
  p.rotation_mode='XYZ';p.rotation_euler.x=.16 if 'Thumb' in p.name else .32
for side,sign in [('L',-1),('R',1)]:
 p=sourceRig.pose.bones['ACT-Lips_Corner.'+side];p.location.x=sign*.006;p.location.y=.020
 sourceRig.pose.bones['MSTR-Eyelid_Upper.'+side].location.y=-.004
sourceRig.update_tag();bpy.context.view_layer.update()
keep=['body','head','eyebrows','eyes','eye_dots','gums_lower','gums_upper','teeth_lower','teeth_upper','tongue','shirt','pants','shoes_base','shoes_bottom','shoes_parts']
exports=[];saved={}; srcMeshes={}; weights={};matCache={};images={}
def lin(v):return v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4
def material(name,hex,rough=.6,metal=0):
 m=bpy.data.materials.new(name);m.use_nodes=True;h=hex.strip('#');c=[lin(int(h[i:i+2],16)/255) for i in [0,2,4]]
 b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;m.diffuse_color=(*c,1);return m
def image(file,size=1024):
 key=(file,size)
 if key not in images:
  im=bpy.data.images.load(os.path.join(TEX,file),check_existing=False)
  w,h=im.size;f=min(1,size/max(w,h));im.scale(round(w*f),round(h*f))
  if file.startswith('skin_diffuse'):
   # Match head/ears to exposed forearms while retaining the artist's painted variation.
   arr=np.array(im.pixels[:],dtype=np.float32).reshape(-1,4);mask=(arr[:,0]>.025)&(arr[:,0]>arr[:,1]*1.03)&(arr[:,3]>.5)
   if np.any(mask):
    lum=arr[:,:3]@np.array([.2126,.7152,.0722]);med=np.median(lum[mask]);target=np.array([int('b88864'[i:i+2],16)/255 for i in (0,2,4)])*.82
    factor=np.power(np.maximum(lum,0)/max(med,.001),.8);arr[:,:3]=np.clip(factor[:,None]*target[None,:],0,1);im.pixels.foreach_set(arr.ravel())
  im.pack();images[key]=im
 return images[key]
def pbr(name,base,normal=None,rough=.6,tint=(1,1,1),tile=1001):
 key=(name,tile)
 if key in matCache:return matCache[key]
 m=material('Snow '+name+(str(tile) if tile!=1001 else ''),'#ffffff',rough);ns=m.node_tree.nodes;ls=m.node_tree.links;b=ns.get('Principled BSDF')
 tx=ns.new('ShaderNodeTexImage');tx.image=image(base,2048 if name.startswith('skin') and tile==1001 else 1024);ls.new(tx.outputs['Color'],b.inputs['Base Color'])
 if tint!=(1,1,1):
  mix=ns.new('ShaderNodeMixRGB');mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;mix.inputs[2].default_value=(*tint,1);ls.new(tx.outputs['Color'],mix.inputs[1]);ls.new(mix.outputs[0],b.inputs['Base Color'])
 if normal:
  tx=ns.new('ShaderNodeTexImage');tx.image=image(normal);tx.image.colorspace_settings.name='Non-Color';nm=ns.new('ShaderNodeNormalMap');nm.inputs['Strength'].default_value=.5;ls.new(tx.outputs['Color'],nm.inputs['Color']);ls.new(nm.outputs['Normal'],b.inputs['Normal'])
 if name.startswith('skin'):b.inputs['Subsurface Weight'].default_value=.06
 matCache[key]=m;return m
yellow=material('Ally fluorescent yellow safety vest','#e4ec32',.78)
reflect=material('Silver reflective safety tape','#d9e2dc',.32,.3)
edge=material('Charcoal bound vest edge','#252b24',.8)
glove=material('Protective charcoal work gloves','#343a32',.83)
shirtmat=pbr('charcoal uniform shirt','shirt_diffuse.png','shirt_normal.png',.83)
pantsmat=pbr('work trousers','pants_diffuse.png','pants_normal.png',.84)
shoemat=material('charcoal closed work shoes','#30352f',.74)
hairmat=material('Snow dark sculpted hair','#30281f',.64)
eyemat=pbr('eyes','eyes_diffuse.png',None,.22)
white=material('ivory teeth','#f5eee0',.37);gum=material('warm mouth','#713e3b',.65)
# Portable skinning maps consolidate film rig twist segments into game bones.
def mapgroup(n):
 if not n.startswith('DEF-'):return None
 side='L' if n.endswith('.L') else 'R'
 if 'UpperArm' in n:return 'upper_arm_'+side
 if 'Forearm' in n:return 'forearm_'+side
 if 'Wrist' in n or 'Finger' in n or 'Palm' in n:return 'hand_'+side
 if 'Thigh' in n:return 'thigh_'+side
 if 'Knee' in n:return 'shin_'+side
 if 'Foot' in n or 'Toes' in n:return 'foot_'+side
 if 'Head' in n:return 'head'
 if 'Neck' in n:return 'neck'
 if 'Chest' in n or 'RibCage' in n:return 'spine'
 if 'Spine' in n or 'Hip' in n:return 'hips'
 return None

def evalmesh(o):
 e=o.evaluated_get(bpy.context.evaluated_depsgraph_get());return bpy.data.meshes.new_from_object(e,preserve_all_data_layers=True,depsgraph=bpy.context.evaluated_depsgraph_get())
# Capture a real Blink expression through Snow's eyelid control rig.
head=bpy.data.objects['GEO-snow-head'];basis=evalmesh(head)
for side in ['L','R']:
 sourceRig.pose.bones['MSTR-Eyelid_Upper.'+side].location.y=-.029
 sourceRig.pose.bones['MSTR-Eyelid_Lower.'+side].location.y=.004
sourceRig.update_tag();bpy.context.view_layer.update();blink=evalmesh(head)
blinkpoints=[v.co.copy() for v in blink.vertices]
for side in ['L','R']:
 sourceRig.pose.bones['MSTR-Eyelid_Upper.'+side].location.y=-.004
 sourceRig.pose.bones['MSTR-Eyelid_Lower.'+side].location.y=0
sourceRig.update_tag();bpy.context.view_layer.update()
for part in keep:
 o=bpy.data.objects['GEO-snow-'+part]; me=evalmesh(o);obj=bpy.data.objects.new('Snow_'+part,me);bpy.context.collection.objects.link(obj)
 srcMeshes[part]=obj
 # Collect interpolated source weights before clearing its film vertex groups.
 groups={g.index:mapgroup(g.name) for g in o.vertex_groups}; ws=[]
 for v in me.vertices:
  d={}
  for g in v.groups:
   n=groups.get(g.group)
   if n:d[n]=d.get(n,0)+g.weight
  if part in ['eyes','eye_dots','eyebrows','hair_base','gums_lower','gums_upper','teeth_lower','teeth_upper','tongue']:d={'head':1}
  if part.startswith('shoes'):d={'foot_'+('L' if v.co.x>0 else 'R'):1}
  if not d:
   d={'head':1} if part=='head' else {'spine':1} if part=='shirt' else {'hips':1}
  total=sum(d.values());ws.append({k:v/total for k,v in d.items()})
 weights[obj.name]=ws
 # Replace arbitrary film node graphs with real-time PBR material slots.
 original=[s.material.name if s.material else '' for s in o.material_slots]; me.materials.clear()
 if part in ['head','body']:
  uv=me.uv_layers.active;slots={}
  for poly in me.polygons:
   mid=sum(uv.data[i].uv.x for i in poly.loop_indices)/len(poly.loop_indices) if uv else 0
   tile=1001+math.floor(mid);tile=max(1001,min(1003,tile))
   orig=original[poly.material_index] if poly.material_index<len(original) else 'snow.skin'
   key=(tile,orig)
   if key not in slots:
    # Lip variation is retained as an explicit color factor in the portable surface.
    tint=(1,.78,.77) if 'lip' in orig else (.85,.72,.65) if 'darker' in orig else (1,1,1)
    mat=pbr('skin '+orig,'skin_diffuse.%s.png'%tile,None,.57,tint,tile)
    slots[key]=len(me.materials);me.materials.append(mat)
   poly.material_index=slots[key]
   if uv:
    for i in poly.loop_indices:uv.data[i].uv.x-=tile-1001
  if part=='body':
   armSkin=material('warm skin forearms','#b88864',.62)
   skinIndex=len(me.materials);me.materials.append(armSkin)
   for poly in me.polygons:poly.material_index=skinIndex
   mi=len(me.materials);me.materials.append(glove)
   for poly in me.polygons:
    if all(abs(me.vertices[i].co.x)>.638 for i in poly.vertices):poly.material_index=mi
 elif part=='shirt':me.materials.append(shirtmat)
 elif part=='pants':me.materials.append(pantsmat)
 elif part.startswith('shoes'):me.materials.append(shoemat)
 elif part in ['hair_base','eyebrows']:me.materials.append(hairmat)
 elif part=='eyes':me.materials.append(eyemat)
 elif part in ['teeth_upper','teeth_lower','eye_dots']:me.materials.append(white)
 else:me.materials.append(gum)
 if part not in ['head','body']:
  for poly in me.polygons:poly.material_index=0
 for poly in me.polygons:poly.use_smooth=True
 if part=='shirt':
  for v in me.vertices:v.co-=v.normal*.004
 if part=='pants':
  # Retarget broad anatomical cross-sections to a continuous straight-leg
  # trouser envelope. The artist's local seams/folds survive the radial map,
  # while knee pinching and separate calf/thigh bulges are removed.
  source_profile=np.array([
   [.10,.0825,.0085,.0535,.0655],[.15,.0845,.0155,.0485,.0565],
   [.20,.083,.021,.048,.050],[.25,.0875,.021,.0455,.053],
   [.30,.0865,.0225,.0545,.0585],[.35,.086,.0215,.060,.0635],
   [.40,.086,.0155,.058,.0615],[.45,.0845,-.001,.0515,.063],
   [.50,.077,-.0085,.052,.0665],[.55,.077,-.013,.055,.071],
   [.60,.0785,-.0155,.0635,.0785],[.65,.079,-.016,.067,.084],
   [.70,.0795,-.016,.0705,.089],[.75,.0785,-.016,.0725,.092]])
  for v in me.vertices:
   x,y,z=v.co;side=1 if x>=0 else -1
   blend=max(0,min(1,(.81-z)/.13));blend=blend*blend*(3-2*blend)
   cx,cy,rx,ry=[np.interp(z,source_profile[:,0],source_profile[:,k]) for k in range(1,5)]
   t=max(0,min(1,(z-.10)/.60))
   target_cx=.083-.003*t;target_cy=.012-.028*t
   target_rx=.064+.007*t;target_ry=.074+.014*t
   nx=(abs(x)-cx)/rx;ny=(y-cy)/ry
   xx=side*(target_cx+nx*target_rx);yy=target_cy+ny*target_ry
   v.co.x=x*(1-blend)+xx*blend;v.co.y=y*(1-blend)+yy*blend
   if z<.68:v.co.x=side*max(abs(v.co.x),.012)
   # A small cuff break stacks over the shoe without a flared bootcut hem.
   ankle=math.exp(-((z-.12)/.055)**2)*blend
   angle=math.atan2(ny,nx)
   v.co.x+=side*.0025*ankle*cos(angle)*sin(3*angle)
   v.co.y+=.003*ankle*sin(angle)*cos(3*angle)
  # The original fitted jeans have a deep circumferential knee pinch.
  # Ease inward dents locally to the trouser envelope, leaving raised wrinkles.
  for v in me.vertices:
   x,y,z=v.co;side=1 if x>=0 else -1
   ease=.85*math.exp(-((z-.475)/.060)**2)
   t=max(0,min(1,(z-.10)/.60));cx=.083-.003*t;cy=.012-.028*t
   rx=.064+.007*t;ry=.074+.014*t
   nx=(abs(x)-cx)/rx;ny=(y-cy)/ry;rho=math.sqrt(nx*nx+ny*ny)
   if .1<rho<.995:
    ratio=(rho+ease*(.995-rho))/rho
    v.co.x=side*(cx+nx*rx*ratio);v.co.y=cy+ny*ry*ratio
  # Ease the fitted-jeans rise into a modest hanging work-trouser saddle.
  # Broad, smooth falloffs preserve waist anchoring and the straight leg below.
  for v in me.vertices:
   x,y,z=v.co
   center=math.exp(-(x/.096)**2)
   saddle=math.exp(-((z-.795)/.085)**2)
   v.co.z-=.041*center*saddle
   # Fabric bridges the front fly and seat instead of tracing body contours.
   face=max(0,min(1,(abs(y)-.020)/.045))
   fullness=.008 if y<0 else .011
   v.co.y+=(-1 if y<0 else 1)*fullness*center*saddle*face
   # Keep the suspended crotch supported by the pelvis as thighs separate.
   anchor=.42*math.exp(-(x/.065)**4)*math.exp(-((z-.800)/.070)**2)
   if anchor>.001:
    w=ws[v.index];w={bone:value*(1-anchor) for bone,value in w.items()}
    w['hips']=w.get('hips',0)+anchor;ws[v.index]=w
  me.update()
 if part=='head' and len(blinkpoints)==len(me.vertices):
  obj.shape_key_add(name='Basis');key=obj.shape_key_add(name='Blink');key.value=0
  for v,co in zip(key.data,blinkpoints):v.co=co
 exports.append(obj)
# A short softly textured crop replaces Snow's braided hair/topknot.
# The fitted scalp remains visible below the baseball cap at sides and nape.
# Snow's hair is separate connected islands. Retain only the authored scalp
# island (which closes the open head) and remove every braid/topknot island.
mesh=evalmesh(bpy.data.objects['GEO-snow-hair_base']);bm=bmesh.new();bm.from_mesh(mesh)
remaining=set(bm.verts);islands=[]
while remaining:
 seed=remaining.pop();group={seed};stack=[seed]
 while stack:
  for e in stack.pop().link_edges:
   for v in e.verts:
    if v in remaining:remaining.remove(v);group.add(v);stack.append(v)
 islands.append(group)
scalp=max(islands,key=lambda group:max(v.co.x for v in group)-min(v.co.x for v in group))
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v not in scalp],context='VERTS')
bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);bm.free();mesh.update()
mesh.materials.clear();mesh.materials.append(hairmat)
for v in mesh.vertices:v.co+=v.normal*.0015
cap=bpy.data.objects.new('Ally_short_textured_crop',mesh);bpy.context.collection.objects.link(cap)
for p in mesh.polygons:p.use_smooth=True;p.material_index=0
weights[cap.name]=[{'head':1} for v in mesh.vertices];exports.append(cap)
# A tailored six-panel baseball cap covers the crop; a dark green visor edge
# gives the black uniform cap a restrained Ally accent. All pieces follow head.
capmat=material('Ally black cap woven fabric','#202620',.86)
seammat=material('Ally cap raised sewn seams','#363d35',.89)
greenmat=material('Ally green visor edge','#75b936',.68)
def headmesh(name,vs,fs,mat):
 data=bpy.data.meshes.new(name);data.from_pydata(vs,[],fs);data.update()
 bm=bmesh.new();bm.from_mesh(data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(data);bm.free()
 o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);data.materials.append(mat)
 for p in data.polygons:p.use_smooth=True
 weights[name]=[{'head':1} for v in vs];exports.append(o);return o
def crownpoint(q,theta,extra=0):
 r=sin(q*pi/2);base=1.680+.017*cos(theta)
 return Vector(((.117+extra)*r*sin(theta),-.015-(.146+extra)*r*cos(theta),base+(1.812-base)*cos(q*pi/2)+extra))
vs=[];fs=[];rings=24;around=96
for i in range(rings+1):
 for j in range(around):vs.append(crownpoint(max(.001,i/rings),j*2*pi/around))
for i in range(rings):
 for j in range(around):fs.append((i*around+j,i*around+(j+1)%around,(i+1)*around+(j+1)%around,(i+1)*around+j))
fs.append(tuple(reversed(range(around))))
headmesh('Ally_six_panel_cap',vs,fs,capmat)
def headtube(name,points,radius,mat):
 vs=[];fs=[];n=8
 for i,p in enumerate(points):
  p=Vector(p);t=Vector(points[min(i+1,len(points)-1)])-Vector(points[max(0,i-1)]);t.normalize()
  u=t.cross(Vector((0,0,1)))
  if u.length<.001:u=t.cross(Vector((0,1,0)))
  u.normalize();v=t.cross(u).normalized()
  for j in range(n):vs.append(p+radius*(u*cos(j*2*pi/n)+v*sin(j*2*pi/n)))
 for i in range(len(points)-1):
  for j in range(n):fs.append((i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j))
 fs.append(tuple(reversed(range(n))));fs.append(tuple((len(points)-1)*n+j for j in range(n)))
 return headmesh(name,vs,fs,mat)
# Double-stitched panel joins are shallow raised fabric, not contrasting stripes.
for k in range(6):headtube('Cap panel seam '+str(k),[crownpoint(.04+i*.96/28,k*pi/3,.0007) for i in range(29)],.00065,seammat)
headtube('Cap lower binding',[crownpoint(1,j*2*pi/around,.0007) for j in range(around+1)],.0014,capmat)
# Curved visor connects continuously to the front half of the crown. Two
# surfaces and a rounded edge give it thickness visible from below.
vs=[];fs=[];n=48;m=12
for layer in range(2):
 for i in range(m+1):
  t=i/m
  for j in range(n+1):
   theta=(-1+2*j/n)*1.10;p=crownpoint(1,theta)
   p.x*=1+.15*t;p.y-=.082*t*(.58+.42*cos(theta));p.z-=.025*t+.010*t*t*cos(theta)**2
   p.z-=layer*.0035;vs.append(p)
stride=(m+1)*(n+1)
for layer in range(2):
 for i in range(m):
  for j in range(n):
   a=layer*stride+i*(n+1)+j;fs.append((a,a+1,a+n+2,a+n+1))
for j in range(n):
 a=m*(n+1)+j;fs.append((a,a+1,a+1+stride,a+stride))
for i in range(m):
 for j in [0,n]:
  a=i*(n+1)+j;b=(i+1)*(n+1)+j;fs.append((a,b,b+stride,a+stride))
headmesh('Ally curved forward visor',vs,fs,capmat)
headtube('Ally green visor piping',[Vector(vs[m*(n+1)+j])+Vector((0,0,-.001)) for j in range(n+1)],.0013,greenmat)
# Traditional covered top button, small enough to read as garment construction.
vs=[];fs=[]
for i in range(9):
 a=i*pi/8
 for j in range(24):vs.append(Vector((.008*sin(a)*cos(j*2*pi/24),-.015+.008*sin(a)*sin(j*2*pi/24),1.812+.003*cos(a))))
for i in range(8):
 for j in range(24):fs.append((i*24+j,i*24+(j+1)%24,(i+1)*24+(j+1)%24,(i+1)*24+j))
headmesh('Cap fabric covered button',vs,fs,capmat)
# Vest is cut from the professionally tailored shirt, preserving cloth folds/weights.
base=srcMeshes['shirt'];vmap={};vv=[];ff=[];vw=[]
for poly in base.data.polygons:
 coords=[base.data.vertices[i].co for i in poly.vertices];center=sum(coords,Vector())/len(coords)
 if abs(center.x)>.174 or center.z<.89:continue
 # Front placket opens around the zipper and top remains a fitted V neckline.
 # Closed placket is added below, avoiding tiny triangle holes.
 face=[]
 for i in poly.vertices:
  if i not in vmap:
   p=base.data.vertices[i];co=p.co+p.normal*.019;vmap[i]=len(vv);vv.append(co);vw.append(weights[base.name][i])
  face.append(vmap[i])
 ff.append(face)
me=bpy.data.meshes.new('Fitted high visibility vest');me.from_pydata(vv,[],ff);me.update();vest=bpy.data.objects.new('Ally_safety_vest',me);bpy.context.collection.objects.link(vest);vw=[{'spine':max(0,min(1,(p.z-.92)/.22)),'hips':1-max(0,min(1,(p.z-.92)/.22))} for p in vv];weights[vest.name]=vw;exports.append(vest)
# Relax boundary curves so sleeves/hem have a tailored continuous cut.
bm=bmesh.new();bm.from_mesh(me)
boundary=[v for v in bm.verts if any(e.is_boundary for e in v.link_edges)]
for iteration in range(14):
 new={}
 for v in boundary:
  near=[e.other_vert(v) for e in v.link_edges if e.is_boundary]
  if near:new[v]=v.co.lerp(sum((n.co for n in near),Vector())/len(near),.45)
 for v,co in new.items():v.co=co
bm.to_mesh(me);bm.free();me.update()
# Continuous projected reflective ribbon; the textile weave is subtle at grazing light.
size=512;im=bpy.data.images.new('Yellow vest reflective tape and official Ally logo',width=size*2,height=size,alpha=False);pix=[];orm=[]
# Leaf mark between the shoulder straps above the top band, wordmark beneath. The back half
# is seen from behind, so +x is the viewer's left and both parts are stamped mirrored.
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import vest_logo
cols=np.arange(size+1)/size*.4-.2;rows=.85+np.arange(size+1)/size*.62
markH=.17;markW=markH*vest_logo.aspect('mark');wordW=.18;wordH=wordW/vest_logo.aspect('wordmark')
logo=np.maximum(vest_logo.stamp('mark',cols,rows,markW/2,-markW/2,1.178,1.178+markH),vest_logo.stamp('wordmark',cols,rows,wordW/2,-wordW/2,1.118,1.118+wordH))
ink=tuple(lin(int('252b24'[i:i+2],16)/255) for i in (0,2,4))
yc=tuple(lin(int('e4ec32'[i:i+2],16)/255) for i in (0,2,4));rc=tuple(lin(int('d9e2dc'[i:i+2],16)/255) for i in (0,2,4))
for iy in range(size):
 z=.85+iy/(size-1)*.62
 for ix in range(size*2):
  x=-.2+(ix%size)/(size-1)*.4
  band=(.965<z<1.004 or 1.055<z<1.094 or (.102<abs(x)<.136 and z>1.094))
  c=rc if band else yc;weave=1-.025*(.5+.5*sin((ix+iy)*pi/2));c=[v*weave for v in c]
  if ix>=size:a=logo[iy,ix-size];c=[v*(1-a)+k*a for v,k in zip(c,ink)]
  pix.extend((*c,1));orm.extend((1,.28 if band else .78,.3 if band else 0,1))
im.colorspace_settings.name='Non-Color';im.pixels.foreach_set(pix);im.pack()
ns=yellow.node_tree.nodes;ls=yellow.node_tree.links;tx=ns.new('ShaderNodeTexImage');tx.image=im;ls.new(tx.outputs['Color'],ns.get('Principled BSDF').inputs['Base Color']);me.materials.append(yellow)
maskImage=bpy.data.images.new('Reflective ribbon surface response',width=size*2,height=size,alpha=False);maskImage.colorspace_settings.name='Non-Color';maskImage.pixels.foreach_set(orm);maskImage.pack();mt=ns.new('ShaderNodeTexImage');mt.image=maskImage;sep=ns.new('ShaderNodeSeparateColor');ls.new(mt.outputs['Color'],sep.inputs['Color']);ls.new(sep.outputs['Green'],ns.get('Principled BSDF').inputs['Roughness']);ls.new(sep.outputs['Blue'],ns.get('Principled BSDF').inputs['Metallic'])
uv=me.uv_layers.new(name='Safety tape projection')
for p in me.polygons:
 p.use_smooth=True
 for li in p.loop_indices:
  co=me.vertices[me.loops[li].vertex_index].co;uv.data[li].uv=((co.x+.2)/.8+(.5 if p.center.y>-.02 else 0),(co.z-.85)/.62)
# Narrow black border tubes are weighted to the nearest fitted vest surface.
from mathutils.kdtree import KDTree
kd=KDTree(len(vv))
for i,p in enumerate(vv):kd.insert(p,i)
kd.balance()
def addmesh(name,vs,fs,mat,ws=None):
 m=bpy.data.meshes.new(name);m.from_pydata(vs,[],fs);m.update();o=bpy.data.objects.new(name,m);bpy.context.collection.objects.link(o);m.materials.append(mat)
 for p in m.polygons:p.use_smooth=True
 weights[name]=ws or [vw[kd.find(Vector(p))[1]] for p in vs];exports.append(o);return o
# Bound seams follow the relaxed garment boundary. Each small tube shares skin weights.
def seamline(name,points,radius,mat):
 vs=[];fs=[]
 for k,p in enumerate(points):
  p=Vector(p);t=Vector(points[min(k+1,len(points)-1)])-Vector(points[max(0,k-1)])
  if t.length<1e-6:t=Vector((0,0,1))
  t.normalize();n=t.cross(Vector((0,1,0)))
  if n.length<.01:n=t.cross(Vector((1,0,0)))
  n.normalize();b=t.cross(n)
  for j in range(8):vs.append(p+radius*(n*cos(j*pi/4)+b*sin(j*pi/4)))
 for k in range(len(points)-1):
  for j in range(8):fs.append((k*8+j,k*8+(j+1)%8,(k+1)*8+(j+1)%8,(k+1)*8+j))
 return addmesh(name,vs,fs,mat)
bm=bmesh.new();bm.from_mesh(me);bm.verts.ensure_lookup_table();edges={e for e in bm.edges if e.is_boundary}
loopnum=0
while edges:
 e=edges.pop();first=e.verts[0];v=e.verts[1];path=[first.co.copy(),v.co.copy()]
 while v!=first:
  opts=[ed for ed in v.link_edges if ed in edges]
  if not opts:break
  ed=opts[0];edges.remove(ed);v=ed.other_vert(v);path.append(v.co.copy())
 if len(path)>3:seamline('Vest_bound_seam_%s'%loopnum,path,.0022,edge);loopnum+=1
bm.free()
zipper=[]
for i in range(28):
 z=.91+i/27*.38;hit,loc,norm,idx=base.ray_cast(Vector((0,-.5,z)),Vector((0,1,0)));zipper.append((0,loc.y-.030 if hit else -.145,z))
seamline('Vest_front_zipper',zipper,.0028,edge)
# Build compact source-proportioned skeleton. Each joint comes from Snow's real rig.
boneSpec=[('root',(0,0,0),(0,0,.15),None),('hips',meta.data.bones['Spine'].head_local,meta.data.bones['Spine'].tail_local,'root'),('spine',meta.data.bones['Spine'].tail_local,meta.data.bones['Neck'].head_local,'hips'),('neck',meta.data.bones['Neck'].head_local,meta.data.bones['Head'].head_local,'spine'),('head',meta.data.bones['Head'].head_local,meta.data.bones['Head'].tail_local,'neck')]
for side in ['L','R']:
 b=sourceRig.data.bones
 for dest,src,parent in [('upper_arm','FK-UpperArm','spine'),('forearm','FK-Forearm','upper_arm_'+side),('hand','FK-Wrist','forearm_'+side),('thigh','FK-Thigh','hips'),('shin','FK-Knee','thigh_'+side),('foot','FK-Foot','shin_'+side)]:
  bb=b[src+'.'+side];boneSpec.append((dest+'_'+side,bb.head_local.copy(),bb.tail_local.copy(),parent))
# Remove entire original rig and non-export objects after preserving source matrices.
for o in list(bpy.data.objects):
 if o not in exports:bpy.data.objects.remove(o,do_unlink=True)
arm=bpy.data.armatures.new('Snow Ally game skeleton');rig=bpy.data.objects.new('SnowAllyRig',arm);bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for name,h,t,parent in boneSpec:
 b=arm.edit_bones.new(name);b.head=T@Vector(h);b.tail=T@Vector(t)
 if parent:b.parent=arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
for o in exports:
 o.data.transform(T,shape_keys=True)
 o.vertex_groups.clear()
 for b in arm.bones:o.vertex_groups.new(name=b.name)
 for i,ws in enumerate(weights[o.name]):
  for n,w in ws.items():o.vertex_groups[n].add([i],w,'REPLACE')
 mod=o.modifiers.new('Portable weighted skin','ARMATURE');mod.object=rig;o.parent=rig
# Facial attribution travels with the exported asset.
rig['copyright']='Snow Rig (CC) Blender Foundation | studio.blender.org';rig['license']='https://creativecommons.org/licenses/by/4.0/';rig['adaptation']='Ally Waste safety uniform, portable materials, skin and gameplay animation'
# Compose local rotations from world-space anatomical axes to support T-pose arms.
rest={b.name:b.matrix_local.to_quaternion() for b in arm.bones}
def rot(name,rx=0,ry=0,rz=0):
 q=Quaternion((1,0,0),rx)@Quaternion((0,1,0),ry)@Quaternion((0,0,1),rz);rig.pose.bones[name].rotation_quaternion=rest[name].inverted()@q@rest[name]
def offset(name,z):
 rig.pose.bones[name].location=rest[name].inverted()@Vector((0,0,z))
scene.render.fps=30
clips=[]
def makeclip(name,frames):
 rig.animation_data_clear();a=bpy.data.actions.new(name);rig.animation_data_create();rig.animation_data.action=a
 for f in range(frames+1):
  t=f/frames;phase=t*2*pi
  for p in rig.pose.bones:p.rotation_mode='QUATERNION';p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
  moving=name in ['Jog','Run'];fast=name=='Run'
  rot('hips',-.075 if fast else -.04 if moving else 0,0,.025*sin(phase));rot('spine',-.12 if fast else -.08 if moving else .008*sin(phase),0,-.025*sin(phase));rot('head',.11 if fast else .06 if moving else 0,0,.025*sin(phase))
  for sign,side in [(-1,'L'),(1,'R')]:
   p=phase+(0 if side=='L' else pi);sw=sin(p);bend=max(0,cos(p))
   armSwing=-sw*(.70 if fast else .38) if moving else -.08
   rot('upper_arm_'+side,armSwing,sign*1.36,0)
   # Elbow hinge is source-space Z: the shoulder's T-pose rotation maps it to the sagittal bend axis.
   rot('forearm_'+side,0,0,sign*(1.12+.18*sw if fast else .85+.10*sw if moving else .18))
   rot('hand_'+side,.06)
   if moving:rot('thigh_'+side,sw*(.85 if fast else .65));rot('shin_'+side,-.12-bend*(1.30 if fast else 1.05));rot('foot_'+side,-.10-(.25 if fast else .20)*bend)
   elif name=='Jump':
    rot('thigh_'+side,.65 if side=='L' else -.1);rot('shin_'+side,-.85 if side=='L' else -1.0);rot('upper_arm_'+side,.55,sign*1.30);rot('forearm_'+side,0,0,sign*.95)
   elif name=='Slide':
    # Baseball slide, feet first: the left leg leads straight along the floor,
    # the right trails with the knee raised, the torso leans back and the arms
    # trail for balance. The clip starts in the slide (the crossfade from Run
    # is the drop) and settles over its first fifth.
    k=.96+.04*min(1,t/.2)
    rot('thigh_'+side,(1.78 if side=='L' else 1.64)*k,0,sign*.06*k);rot('shin_'+side,(0 if side=='L' else -.36)*k);rot('foot_'+side,-.3*k)
    rot('upper_arm_'+side,-.6*k,sign*(1.36-.2*k),-.12*sign*k);rot('forearm_'+side,0,0,sign*(.18+.5*k));rot('hand_'+side,.1*k)
  if name=='Slide':
    k=.96+.04*min(1,t/.2)
    offset('hips',-.86*k);rot('hips',-.24*k,0,.1*k);rot('spine',-.72*k,0,.08*k);rot('head',.3*k)
  # Measure deformed soles to place the source-proportioned stride on the floor.
  bpy.context.view_layer.update()
  dg=bpy.context.evaluated_depsgraph_get();feet=[o for o in exports if 'shoes' in o.name or (name=='Slide' and o.name=='Snow_pants')]
  lowest=min(min((o.evaluated_get(dg).matrix_world@v.co).z for v in o.evaluated_get(dg).data.vertices) for o in feet)
  if name in ['Idle','Jog','Run']:
   flight=(.05 if fast else .025)*max(0,sin(phase*2)) if moving else 0;offset('hips',.012+flight-lowest)
  elif name=='Slide' and lowest<.015:offset('hips',-.86*(.96+.04*min(1,t/.2))+.015-lowest)
  for p in rig.pose.bones:
   p.keyframe_insert(data_path='rotation_quaternion',frame=f);p.keyframe_insert(data_path='location',frame=f)
 a.use_fake_user=True;clips.append(a)
for name,dur in [('Idle',90),('Jog',24),('Run',24),('Jump',24),('Slide',24)]:makeclip(name,dur)
rig.animation_data_clear();rig.animation_data_create()
for a in clips:
 tr=rig.animation_data.nla_tracks.new();tr.name=a.name;tr.mute=True;tr.strips.new(a.name,0,a)
for p in rig.pose.bones:p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
scene.frame_set(0);bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for o in exports:o.select_set(True)
bpy.context.view_layer.objects.active=rig
for o in exports:
 if o.data.shape_keys:
  for key in o.data.shape_keys.key_blocks:key.value=0
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_nla_strips=True,export_skins=True,export_morph=True,export_apply=False,export_yup=True,export_copyright='Snow Rig (CC) Blender Foundation | studio.blender.org — CC BY 4.0; modified for Ally Waste')
print('EXPORTED',OUT,os.path.getsize(OUT))
# Save portable editable source and front/back studio views for quality review.
rig.animation_data.action=next(a for a in clips if a.name==os.environ.get('ALLY_REVIEW_CLIP','Idle'));scene.frame_set(int(os.environ.get('ALLY_REVIEW_FRAME','15')))
for o in exports:
 if o.data.shape_keys:
  for key in o.data.shape_keys.key_blocks:key.value=0
for txt in list(bpy.data.texts):bpy.data.texts.remove(txt)
world=bpy.data.worlds.new('Snow review');world.use_nodes=True;world.node_tree.nodes['Background'].inputs[0].default_value=(.18,.22,.27,1);world.node_tree.nodes['Background'].inputs[1].default_value=.4;scene.world=world
bpy.ops.mesh.primitive_plane_add(size=200);floor=bpy.context.object;floor.data.materials.append(material('review floor','#bcc4b5',.8))
for loc,power,size in [((3,4,5),500,4),((-3,1,3),250,3),((0,-3,4),450,3)]:
 bpy.ops.object.light_add(type='AREA',location=loc);o=bpy.context.object;o.data.energy=power;o.data.shape='DISK';o.data.size=size;o.rotation_euler=(Vector((0,0,1.3))-o.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(2.3,5.4,2.7));cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,1.25))-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=3.15;scene.camera=cam
scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=True;scene.render.resolution_x=900;scene.render.resolution_y=1050;scene.render.resolution_percentage=100;scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG'
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT,'tools/snow-ally.blend'))
for label,loc in ([] if os.environ.get('ALLY_SKIP_REVIEW_RENDERS')=='1' else [('front',(2.3,5.4,2.7)),('back',(-1.8,-5.6,2.7)),('side',(5.7,0,2.5))]):
 cam.location=loc;cam.rotation_euler=(Vector((0,0,1.25))-cam.location).to_track_quat('-Z','Y').to_euler();scene.render.filepath=os.path.join(CACHE,'snow-'+label+'.png');bpy.ops.render.render(write_still=True)
