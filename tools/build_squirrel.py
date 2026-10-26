"""Feasibility prototype: a stylized bipedal squirrel valet for Breezeway Rush.
Original to this project, built from primitives; no third-party mesh.
Mirrors build_snow.py's export contract: forward -Z, ground y=0, game bone
names, Idle/Jog/Run/Jump/Slide clips and a Blink morph.
Run: Blender --background --python tools/build_squirrel.py
"""
import bpy,bmesh,os,math
from mathutils import Vector,Matrix,Quaternion
from mathutils.bvhtree import BVHTree
from math import pi,sin,cos
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT=os.environ.get('ALLY_CHARACTER_OUT',os.path.join(ROOT,'tools/.cache/squirrel-built.glb'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
# Authored at about 1.35 m to the crown, then scaled so the ear tips sit near the
# valet's 2.46 game units. Forward is +Y here, which exports as -Z.
S=float(os.environ.get('ALLY_SQUIRREL_SCALE','1.45'));T=Matrix.Diagonal((S,S,S,1))
VOXEL=float(os.environ.get('ALLY_SQUIRREL_VOXEL','.013'))
def lin(v):return v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4
def rgb(hex):h=hex.strip('#');return Vector([lin(int(h[i:i+2],16)/255) for i in (0,2,4)])
def material(name,hex,rough=.6,metal=0):
 m=bpy.data.materials.new(name);m.use_nodes=True;c=rgb(hex)
 b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=rough;b.inputs['Metallic'].default_value=metal;m.diffuse_color=(*c,1);return m
def smooth(a,b,x):t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def mix(a,b,t):return a*(1-t)+b*t

# Proportions follow the animated-short squirrel: a head about a third of the
# standing height and wider than the chest, an egg torso widest at the belly,
# no visible neck, short thick haunches, and short arms hanging clear of the body.
SH=Vector((.165,-.005,.835));EL=Vector((.245,-.03,.665));WR=Vector((.28,.03,.515));PW=Vector((.29,.05,.465))
bones=[('root',(0,0,0),(0,0,.1),None),('hips',(0,0,.40),(0,0,.60),'root'),('spine',(0,0,.60),(0,0,.88),'hips'),
 ('neck',(0,0,.88),(0,.01,.97),'spine'),('head',(0,.01,.97),(0,.03,1.36),'neck')]
def mirror(v,sign):return Vector((sign*v.x,v.y,v.z))
for sign,side in [(-1,'L'),(1,'R')]:
 bones+=[('upper_arm_'+side,mirror(SH,sign),mirror(EL,sign),'spine'),('forearm_'+side,mirror(EL,sign),mirror(WR,sign),'upper_arm_'+side),
  ('hand_'+side,mirror(WR,sign),mirror(PW,sign)+Vector((0,.01,-.05)),'forearm_'+side),('thigh_'+side,(sign*.12,0,.40),(sign*.13,.06,.22),'hips'),
  ('shin_'+side,(sign*.13,.06,.22),(sign*.12,-.01,.08),'thigh_'+side),('foot_'+side,(sign*.12,-.01,.08),(sign*.12,.15,.02),'shin_'+side)]

# The tail rises in an S behind and to the squirrel's left, so it frames the
# body instead of standing behind the spine and hiding the vest.
TAIL=[Vector(p) for p in [(0,-.15,.36),(-.05,-.33,.31),(-.15,-.47,.41),(-.24,-.53,.62),(-.30,-.50,.86),(-.33,-.46,1.07),(-.36,-.48,1.25),(-.41,-.54,1.37),(-.50,-.58,1.42),(-.61,-.60,1.36)]]
def catmull(points,n):
 out=[]
 for i in range(n+1):
  u=i/n*(len(points)-1);k=min(int(u),len(points)-2);f=u-k
  p0=points[max(0,k-1)];p1=points[k];p2=points[k+1];p3=points[min(len(points)-1,k+2)]
  out.append(.5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f*f+(-p0+3*p1-3*p2+p3)*f*f*f))
 return out
tailLine=catmull(TAIL,72)
for k in range(4):bones.append(('tail_%d'%(k+1),tuple(tailLine[k*18]),tuple(tailLine[(k+1)*18]),'hips' if k==0 else 'tail_%d'%k))

# Each shell is one fused metaball volume. Every element names the bone it
# follows, so skin weights come from each element's share of the implicit field.
VIS=.575
def ell(into,c,half,bone):into.append(('E',Vector(c),Vector(half),1/VIS,bone))
def ball(into,c,r,bone):into.append(('B',Vector(c),Vector((1,1,1)),r/VIS,bone))
def chain(into,a,b,ra,rb,bone,n=4):
 a=Vector(a);b=Vector(b)
 for i in range(n+1):t=i/n;ball(into,a.lerp(b,t),mix(ra,rb,t)*.88,bone)
body=[]
HZ=1.14 # head centre height; every face feature is placed relative to it
ell(body,(0,.03,.47),(.205,.19,.235),'hips');ell(body,(0,.0,.75),(.145,.13,.16),'spine');ball(body,(0,.0,.92),.10,'neck')
ell(body,(0,.03,HZ),(.215,.185,.19),'head');ell(body,(0,.16,HZ-.09),(.085,.075,.06),'head');ell(body,(0,.10,HZ+.12),(.13,.08,.045),'head')
for sign,side in [(-1,'L'),(1,'R')]:
 ball(body,(sign*.125,.075,HZ-.10),.105,'head');ell(body,(sign*.14,.02,.29),(.125,.155,.145),'thigh_'+side)
 chain(body,(sign*.13,.05,.22),(sign*.12,-.01,.085),.058,.042,'shin_'+side,3);ell(body,(sign*.12,.06,.035),(.055,.105,.035),'foot_'+side)
 for k in (-1,0,1):ball(body,(sign*.12+k*.034,.155-.01*abs(k),.03),.024,'foot_'+side)
# Arms are separate shells so the implicit surface cannot web them to the
# torso. Shoulder balls sit on the joint and sink into the chest, under the vest.
arms=[]
for sign,side in [(-1,'L'),(1,'R')]:
 A=[];sh,el,wr,pw=(mirror(v,sign) for v in (SH,EL,WR,PW))
 ball(A,sh,.056,'upper_arm_'+side);chain(A,sh,el,.047,.036,'upper_arm_'+side,4)
 ball(A,el,.037,'forearm_'+side);chain(A,el.lerp(wr,.25),wr,.041,.03,'forearm_'+side,3)
 ell(A,pw,(.031,.044,.048),'hand_'+side)
 for k in range(4):ball(A,pw+Vector((sign*.003,-.03+.02*k,-.048+.007*abs(k-1.5))),.018,'hand_'+side)
 arms.append(A)

def shell(elems,res,voxel=None):
 mb=bpy.data.metaballs.new('field');mb.resolution=res;mb.render_resolution=res;mb.threshold=.6
 for kind,c,half,r,bone in elems:
  e=mb.elements.new();e.co=c;e.radius=r;e.stiffness=2
  if kind=='E':e.type='ELLIPSOID';e.size_x,e.size_y,e.size_z=half
 o=bpy.data.objects.new('field',mb);scene.collection.objects.link(o);bpy.context.view_layer.update()
 me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o)
 if not voxel:return me
 tmp=bpy.data.objects.new('tmp',me);scene.collection.objects.link(tmp)
 rm=tmp.modifiers.new('voxel','REMESH');rm.mode='VOXEL';rm.voxel_size=voxel;rm.use_smooth_shade=True
 bpy.context.view_layer.update();out=bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(tmp)
 return out
def field(p,elems):
 out={}
 for kind,c,half,r,bone in elems:
  d=Vector(((p[i]-c[i])/half[i] for i in range(3)))
  f=1-d.length_squared/(r*r)
  if f>0:out[bone]=out.get(bone,0)+f**6
 return out
def normalize(d,limit=4):
 items=sorted(d.items(),key=lambda kv:-kv[1])[:limit];total=sum(v for k,v in items) or 1
 items=[(k,v/total) for k,v in items if v/total>.02];total=sum(v for k,v in items)
 return {k:v/total for k,v in items}
bodyMesh=shell(body,.012,VOXEL)
armMeshes=[(A,shell(A,.007,.0085)) for A in arms]

# Every furred surface ends up in one mesh with one material, so the runtime
# never merges it (merging drops COLOR_0) and it costs a single draw.
fur={'v':[],'f':[],'c':[],'w':[]}
def addpart(part,vs,fs,cols,ws):
 o=len(part['v']);part['v']+=[Vector(v) for v in vs];part['f']+=[tuple(i+o for i in f) for f in fs];part['c']+=cols;part['w']+=ws
RUST=rgb('#a8461a');BACK=rgb('#5e260c');CREAM=rgb('#f1dbb4');PAW=rgb('#5b2f17');EAR=rgb('#d79677');TAILC=rgb('#8f3a14');FROST=rgb('#d99a62')
bvh=BVHTree.FromPolygons([v.co for v in bodyMesh.vertices],[p.vertices for p in bodyMesh.polygons])
torsoMesh=shell([e for e in body if e[4] in ('hips','spine','neck')],.02)
torsoBvh=BVHTree.FromPolygons([v.co for v in torsoMesh.vertices],[p.vertices for p in torsoMesh.polygons])
def hit(origin,direction):
 loc,n,i,d=bvh.ray_cast(Vector(origin),Vector(direction).normalized());return loc,n
EYE_Z=HZ+.03;eyes=[]
for sign in (-1,1):
 loc,n=hit((sign*.088,1,EYE_Z),(0,-1,0));eyes.append((loc,n))
def furColour(p,n,w):
 c=mix(RUST,BACK,smooth(-.15,-.75,n.y)*.8+smooth(1.27,1.40,p.z)*.35)
 bib=smooth(.15,.55,n.y)*smooth(mix(.10,.16,smooth(.25,.5,p.z)),mix(.06,.11,smooth(.25,.5,p.z)),abs(p.x))*smooth(.14,.22,p.z)*smooth(1.0,.95,p.z)
 muzzle=smooth(-.05,.40,n.y)*smooth(1.0,.6,(p.x/.17)**2+((p.z-HZ+.10)/.075)**2)
 ring=max(smooth(.085,.066,(p-e[0]).length) for e in eyes)
 c=mix(c,CREAM,max(bib,muzzle,ring))
 return mix(c,PAW,smooth(.45,.85,sum(w.get(b+'_'+s,0) for b in ('hand','foot') for s in 'LR'))*.75)
def addShell(me,elems):
 ws=[normalize(field(v.co,elems)) for v in me.vertices]
 addpart(fur,[v.co for v in me.vertices],[tuple(p.vertices) for p in me.polygons],[furColour(v.co,v.normal,w) for v,w in zip(me.vertices,ws)],ws)
addShell(bodyMesh,body)
for A,me in armMeshes:addShell(me,A)

# Tail: a lofted volume on a parallel-transport frame. A few long, round
# helical locks give the soft stepped outline that reads as fur at 250 px.
rings=len(tailLine)-1;around=40;vs=[];cols=[];ws=[];side=Vector((1,0,0))
for i,p in enumerate(tailLine):
 t=i/rings;tan=(tailLine[min(i+1,rings)]-tailLine[max(i-1,0)]).normalized()
 side=(side-tan*side.dot(tan)).normalized();up=tan.cross(side)
 r=.055+.085*smooth(0,.32,t)-.05*smooth(.7,1,t)
 if t>.86:r*=math.sqrt(max(0,1-((t-.86)/.14)**2))
 for j in range(around):
  a=j/around*2*pi;lock=(.5+.5*sin(9*a+30*t+1.4*sin(4*a+7*t)))**1.6;tip=smooth(.02,.14,t)*smooth(1,.94,t)
  rr=r*(1+.32*lock*tip)
  vs.append(p+side*cos(a)*rr+up*sin(a)*rr+tan*(.35*r*lock*tip))
  cols.append(mix(mix(TAILC,BACK,.6*(1-lock)),FROST,lock*tip*.3))
  s=t*4-.5;k=max(0,min(3,math.floor(s)));f=max(0,min(1,s-k)) if s>0 else 0
  w={'tail_%d'%(k+1):1-f} if k<3 else {'tail_4':1}
  if k<3 and f>0:w['tail_%d'%(k+2)]=f
  if t<.08:w={'hips':1-t/.08,'tail_1':t/.08}
  ws.append(normalize(w))
fs=[]
for i in range(rings):
 for j in range(around):fs.append((i*around+j,i*around+(j+1)%around,(i+1)*around+(j+1)%around,(i+1)*around+j))
fs.append(tuple(reversed(range(around))))
TAILRANGE=(len(fur['v']),len(fur['v'])+len(vs))
addpart(fur,vs,fs,cols,ws)

def cone(base,direction,length,radius,col,tipcol,bone,seg=6,flat=1.0):
 d=Vector(direction).normalized();u=d.cross(Vector((0,0,1)));u=u if u.length>.01 else d.cross(Vector((0,1,0)));u.normalize();v=d.cross(u)
 vs=[Vector(base)+(u*cos(j*2*pi/seg)+v*sin(j*2*pi/seg)*flat)*radius for j in range(seg)]+[Vector(base)+d*length]
 fs=[(j,(j+1)%seg,seg) for j in range(seg)]+[tuple(reversed(range(seg)))]
 addpart(fur,vs,fs,[col]*seg+[tipcol],[{bone:1}]*(seg+1))
# Ears: tall flattened lofted points with a pale inner face and a long tip tuft.
for sign in (-1,1):
 loc,n=hit((sign*.11,0,2),(0,0,-1));base=loc-Vector((0,0,.025));axis=Vector((sign*.24,-.06,1)).normalized()
 lateral=Vector((1,0,0));depth=axis.cross(lateral).normalized();lateral=depth.cross(axis).normalized()
 vs=[];cols=[];seg=12;rows=8
 for i in range(rows+1):
  h=i/rows;w=.064*math.sqrt(max(0,1-h**1.6))*(1+.25*sin(h*pi));center=base+axis*(.20*h)
  for j in range(seg):
   a=j/seg*2*pi
   vs.append(center+lateral*cos(a)*w+depth*sin(a)*w*.38)
   cols.append(mix(RUST,EAR,.85*smooth(.0,.6,sin(a))*smooth(.95,.6,h)))
 fs=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(rows) for j in range(seg)]+[tuple(reversed(range(seg))),tuple(rows*seg+j for j in range(seg))]
 addpart(fur,vs,fs,cols,[{'head':1}]*len(vs))
 tip=base+axis*.17
 for k in range(9):
  spread=(k-4)*.08;d=(axis+lateral*spread+depth*.14*(k%3-1)).normalized()
  cone(tip-axis*.01,d,.14-.01*abs(k-4),.008,BACK,BACK,'head',5)
# Chest fluff spills out of the vest neckline.
for k in range(5):
 loc,n=hit((.025*(k-2),1,.875-.012*abs(k-2)),(0,-1,0));cone(loc-Vector((0,.025,0)),(.3*(k-2),1,-1.3+.15*abs(k-2)),.075-.008*abs(k-2),.03,CREAM,CREAM,'spine',6,.6)
# Small dark claws on the toes.
for sign,side in [(-1,'L'),(1,'R')]:
 for k in (-1,0,1):
  loc,n=hit((sign*.12+k*.034,1,.028),(0,-1,0));cone(loc-Vector((0,.012,0)),(k*.15,1,-.35),.03,.008,PAW,BACK,'foot_'+side,5)

# Face: glossy eyes with highlights, eyelids carrying the Blink morph, nose, smile, buck teeth.
parts={}
def part(name):
 parts.setdefault(name,{'v':[],'f':[],'c':[],'w':[],'blink':[]});return parts[name]
def sphere(name,c,radii,bone,rings=10,seg=16):
 pp=part(name);o=len(pp['v']);vs=[];fs=[]
 for i in range(rings+1):
  ph=i/rings*pi
  for j in range(seg):a=j/seg*2*pi;vs.append(Vector(c)+Vector((radii[0]*sin(ph)*cos(a),radii[1]*sin(ph)*sin(a),radii[2]*cos(ph))))
 for i in range(rings):
  for j in range(seg):fs.append((i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j))
 pp['v']+=vs;pp['f']+=[tuple(k+o for k in f) for f in fs];pp['w']+=[{bone:1}]*len(vs);pp['blink']+=vs
def tube(dest,points,radius,weight,sides=8):
 o=len(dest['v'])
 for k,p in enumerate(points):
  t=points[min(k+1,len(points)-1)]-points[max(0,k-1)];t=t.normalized() if t.length>1e-6 else Vector((0,0,1))
  nn=t.cross(Vector((0,1,0)));nn=nn if nn.length>.01 else t.cross(Vector((1,0,0)));nn.normalize();b=t.cross(nn)
  for j in range(sides):dest['v'].append(p+radius*(nn*cos(j*2*pi/sides)+b*sin(j*2*pi/sides)));dest['w'].append(weight(p))
 dest['f']+=[(o+k*sides+j,o+k*sides+(j+1)%sides,o+(k+1)*sides+(j+1)%sides,o+(k+1)*sides+j) for k in range(len(points)-1) for j in range(sides)]
ER=.058
for loc,n in eyes:
 c=loc-n*.024;sphere('Squirrel_eyes',c,(ER,ER,ER),'head')
 fwd=n.normalized();up=(Vector((0,0,1))-fwd*fwd.z).normalized();right=fwd.cross(up)
 sphere('Squirrel_eye_highlights',c+(fwd*.86+up*.38+right*.2).normalized()*ER*.98,(.012,.012,.012),'head',6,8)
 lid=part('Squirrel_eyelids');o=len(lid['v']);R=ER*1.07;rows=8;cols=18
 for i in range(rows+1):
  for j in range(cols+1):
   a=(-1+2*j/cols)*1.9
   for target,store in ((.55,lid['v']),(2.15,lid['blink'])):
    ph=i/rows*target;store.append(c+(up*cos(ph)+(fwd*cos(a)+right*sin(a))*sin(ph))*R)
 lid['f']+=[(o+i*(cols+1)+j,o+i*(cols+1)+j+1,o+(i+1)*(cols+1)+j+1,o+(i+1)*(cols+1)+j) for i in range(rows) for j in range(cols)]
 lid['w']+=[{'head':1}]*((rows+1)*(cols+1))
loc,n=hit((0,1,HZ-.06),(0,-1,0));sphere('Squirrel_nose',loc+Vector((0,.004,.004)),(.032,.022,.022),'head')
SMILE_Z=HZ-.107
smile=[]
for k in range(9):
 u=(k-4)/4;loc,n=hit((u*.05,1,SMILE_Z+.014*u*u),(0,-1,0));smile.append(loc+n*.002)
tube(part('Squirrel_nose'),smile,.0042,lambda p:{'head':1},6)
loc,n=hit((0,1,SMILE_Z-.004),(0,-1,0))
for sign in (-1,1):
 pp=part('Squirrel_teeth');o=len(pp['v']);x0=sign*.0015;x1=sign*.019;y0=loc.y-.008;y1=loc.y+.005;z0=loc.z-.034;z1=loc.z+.002
 vs=[Vector((x,y,z)) for x in (x0,x1) for y in (y0,y1) for z in (z0,z1)]
 fs=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
 pp['v']+=vs;pp['f']+=[tuple(k+o for k in f) for f in fs];pp['w']+=[{'head':1}]*8;pp['blink']+=vs

# Vest: rings cast outward from the torso axis onto the egg torso, then
# pushed off the fur. Arm holes and a V neck are cut; tape bands are faces.
yellow=material('Ally fluorescent yellow safety vest','#e4ec32',.78);reflect=material('Silver reflective safety tape','#d9e2dc',.32,.3);edge=material('Charcoal bound vest edge','#252b24',.8)
VB,VT=.50,.915;BANDS=((.565,.615),(.69,.74));ARMHOLE=.70;VNECK=.725
zs=sorted(set([round(VB+(VT-VB)*i/18,3) for i in range(19)]+[z for b in BANDS for z in b]));around=64;grid={}
for i,z in enumerate(zs):
 for j in range(around):
  a=j/around*2*pi;d=Vector((sin(a),cos(a),0));loc,n,_,_=torsoBvh.ray_cast(Vector((0,.01,z)),d)
  grid[i,j]=(loc if loc else Vector((0,0,z))+d*.2)+d*.026
def keep(i,j):
 zm=(zs[i]+zs[i+1])/2;a=(j+.5)/around*2*pi;a=a if a<=pi else a-2*pi
 if abs(sin(a))>.78 and zm>ARMHOLE and zm<VT-.035:return False
 if abs(a)<max(0,(zm-VNECK)/(VT-VNECK)*.62):return False
 return True
vv=[];vmap={};ff=[];fm=[]
for i in range(len(zs)-1):
 for j in range(around):
  if not keep(i,j):continue
  face=[]
  for key in ((i,j),(i,(j+1)%around),(i+1,(j+1)%around),(i+1,j)):
   if key not in vmap:vmap[key]=len(vv);vv.append(grid[key])
   face.append(vmap[key])
  ff.append(face);zm=(zs[i]+zs[i+1])/2;a=(j+.5)/around*2*pi;a=a if a<=pi else a-2*pi
  band=any(lo<zm<hi for lo,hi in BANDS) or (zm>BANDS[1][1] and min(abs(abs(a)-.5),abs(abs(a)-(pi-.5)))<.06)
  fm.append(1 if band else 0)
vestMesh=bpy.data.meshes.new('Squirrel safety vest');vestMesh.from_pydata(vv,[],ff);vestMesh.update()
vestMesh.materials.append(yellow);vestMesh.materials.append(reflect)
bm=bmesh.new();bm.from_mesh(vestMesh)
boundary=[v for v in bm.verts if any(e.is_boundary for e in v.link_edges)]
for iteration in range(10):
 new={}
 for v in boundary:
  near=[e.other_vert(v) for e in v.link_edges if e.is_boundary]
  if near:new[v]=v.co.lerp(sum((n.co for n in near),Vector())/len(near),.45)
 for v,co in new.items():v.co=co
bm.to_mesh(vestMesh);bm.free();vestMesh.update();vv=[v.co.copy() for v in vestMesh.vertices]
def vestWeight(p):b=max(0,min(1,(p.z-.62)/.2));return {'spine':b,'hips':1-b} if b>0 else {'hips':1}
trim={'v':[],'f':[],'w':[]}
bm=bmesh.new();bm.from_mesh(vestMesh);edges={e for e in bm.edges if e.is_boundary}
while edges:
 e=edges.pop();first=e.verts[0];v=e.verts[1];path=[first.co.copy(),v.co.copy()]
 while v!=first:
  opts=[ed for ed in v.link_edges if ed in edges]
  if not opts:break
  ed=opts[0];edges.remove(ed);v=ed.other_vert(v);path.append(v.co.copy())
 if len(path)>3:tube(trim,path,.008,vestWeight)
bm.free()
tube(trim,[grid[(i,0)]+Vector((0,.004,0)) for i,z in enumerate(zs) if z<VNECK+.01],.006,vestWeight)

# Assemble objects, skin them, and build the export skeleton.
exports=[];weights={}
def obj(name,vs,fs,mats,ws,cols=None,blink=None):
 me=bpy.data.meshes.new(name);me.from_pydata([tuple(v) for v in vs],[],[tuple(f) for f in fs]);me.update()
 for m in mats:me.materials.append(m)
 for p in me.polygons:p.use_smooth=True
 o=bpy.data.objects.new(name,me);scene.collection.objects.link(o)
 if cols:
  ca=me.color_attributes.new('Col','FLOAT_COLOR','POINT')
  for i,c in enumerate(cols):ca.data[i].color=(*c,1)
 if blink:
  o.shape_key_add(name='Basis');k=o.shape_key_add(name='Blink');k.value=0
  for d,co in zip(k.data,blink):d.co=co
 weights[o.name]=ws;exports.append(o);return o
furmat=bpy.data.materials.new('Squirrel fur');furmat.use_nodes=True;nt=furmat.node_tree;b=nt.nodes.get('Principled BSDF')
vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='Col';nt.links.new(vc.outputs['Color'],b.inputs['Base Color'])
b.inputs['Roughness'].default_value=.86
# Sheen is the fuzz term: glTF KHR_materials_sheen, a velvet-like grazing lobe.
b.inputs['Sheen Weight'].default_value=float(os.environ.get('ALLY_SQUIRREL_SHEEN','.3'));b.inputs['Sheen Roughness'].default_value=.4;b.inputs['Sheen Tint'].default_value=(1,.5,.28,1)
obj('Squirrel_fur',fur['v'],fur['f'],[furmat],fur['w'],fur['c'])
eye=material('Squirrel glossy eyes','#0d0a09',.08);shine=material('Squirrel eye highlight','#ffffff',.3);nose=material('Squirrel nose','#2a1611',.35);teeth=material('Squirrel ivory teeth','#f6efdf',.4);lid=material('Squirrel eyelid fur','#a8461a',.86)
for name,mat in (('Squirrel_eyes',eye),('Squirrel_eye_highlights',shine),('Squirrel_nose',nose),('Squirrel_teeth',teeth)):
 pp=parts[name];obj(name,pp['v'],pp['f'],[mat],pp['w'])
pp=parts['Squirrel_eyelids'];obj('Squirrel_eyelids',pp['v'],pp['f'],[lid],pp['w'],blink=pp['blink'])
for p,m in zip(vestMesh.polygons,fm):p.material_index=m;p.use_smooth=True
vest=bpy.data.objects.new('Squirrel_safety_vest',vestMesh);scene.collection.objects.link(vest);weights[vest.name]=[vestWeight(v) for v in vv];exports.append(vest)
obj('Squirrel_vest_binding',trim['v'],trim['f'],[edge],trim['w'])
arm=bpy.data.armatures.new('Squirrel game skeleton');rig=bpy.data.objects.new('SquirrelAllyRig',arm);scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for name,h,t,parent in bones:
 eb=arm.edit_bones.new(name);eb.head=T@Vector(h);eb.tail=T@Vector(t)
 if parent:eb.parent=arm.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
for o in exports:
 o.data.transform(T,shape_keys=True)
 for bb in arm.bones:o.vertex_groups.new(name=bb.name)
 for i,ws in enumerate(weights[o.name]):
  for n,w in ws.items():o.vertex_groups[n].add([i],w,'REPLACE')
 mod=o.modifiers.new('Portable weighted skin','ARMATURE');mod.object=rig;o.parent=rig
rig['license']='Original work for Ally Waste; no third-party mesh'

# Clips use build_snow.py's convention: world-axis rotations conjugated by rest.
rest={bb.name:bb.matrix_local.to_quaternion() for bb in arm.bones}
def rot(name,rx=0,ry=0,rz=0):
 q=Quaternion((1,0,0),rx)@Quaternion((0,1,0),ry)@Quaternion((0,0,1),rz);rig.pose.bones[name].rotation_quaternion=rest[name].inverted()@q@rest[name]
def offset(name,z,y=0):rig.pose.bones[name].location=rest[name].inverted()@Vector((0,y,z))
scene.render.fps=30;clips=[];furObj=bpy.data.objects['Squirrel_fur']
def lowest(objs,skipTail=False):
 bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
 return min(min((o.evaluated_get(dg).matrix_world@v.co).z for i,v in enumerate(o.evaluated_get(dg).data.vertices) if not (skipTail and o==furObj and TAILRANGE[0]<=i<TAILRANGE[1])) for o in objs)
def tail(bases,amp,lag,sway,phase,yaw=(0,0,0,0)):
 for k in range(4):rot('tail_%d'%(k+1),bases[k]+amp*sin(phase-k*lag),0,yaw[k]+sway*sin(phase*.5-k*lag))
def makeclip(name,frames):
 rig.animation_data_clear();a=bpy.data.actions.new(name);rig.animation_data_create();rig.animation_data.action=a
 for f in range(frames+1):
  t=f/frames;phase=t*2*pi
  for p in rig.pose.bones:p.rotation_mode='QUATERNION';p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
  moving=name in ['Jog','Run'];fast=name=='Run'
  if name=='Idle':
   rot('spine',.015*sin(phase));rot('head',.03*sin(phase+.6),0,.05*sin(phase*.5))
   for sign,side in [(-1,'L'),(1,'R')]:
    # Arms hang relaxed and a little forward, with a breath in the elbows.
    rot('upper_arm_'+side,.12+.02*sin(phase),0,0);rot('forearm_'+side,.25+.03*sin(phase+.5));rot('hand_'+side,.15)
   tail((0,0,0,0),.04,.8,.06,phase,(-.12,0,0,0))
  elif moving:
   rot('hips',-.10 if fast else -.06,0,.03*sin(phase));rot('spine',-.16 if fast else -.10,0,-.04*sin(phase));rot('head',.2 if fast else .12,0,.03*sin(phase))
   for sign,side in [(-1,'L'),(1,'R')]:
    p=phase+(0 if side=='L' else pi);sw=sin(p);bend=max(0,cos(p))
    rot('thigh_'+side,sw*(1.0 if fast else .75));rot('shin_'+side,-.12-bend*(1.45 if fast else 1.15));rot('foot_'+side,-.10-(.3 if fast else .22)*bend)
    rot('upper_arm_'+side,.25-sw*(.75 if fast else .45),0,-sign*.12);rot('forearm_'+side,1.15+.2*sw if fast else .9+.1*sw)
   # At speed the S swings out to the left and bobs, so the chase camera
   # sees the vest's back and straps beside the plume.
   tail((.05,.05,0,0),.06 if fast else .05,.8,.0,phase*2,(-.34,-.06,.04,0))
  elif name=='Jump':
   rot('spine',-.12);rot('head',.12)
   for sign,side in [(-1,'L'),(1,'R')]:
    rot('thigh_'+side,1.05 if side=='L' else .35);rot('shin_'+side,-1.25 if side=='L' else -1.05);rot('foot_'+side,.2)
    rot('upper_arm_'+side,1.9+.05*sin(phase),0,-sign*.45);rot('forearm_'+side,.35)
   tail((-.10,0,0,0),.12,.7,0,phase,(-.15,0,0,0))
  elif name=='Slide':
   # Feet-first baseball slide: lead leg out straight, trail leg folded under,
   # torso laid back, one paw up for balance, tail streaming along the ground.
   rot('hips',1.05);rot('spine',.45);rot('neck',-.45);rot('head',-.75+.02*sin(phase*2))
   rot('thigh_L',.45,0,.08);rot('shin_L',-.05);rot('foot_L',.4)
   rot('thigh_R',-.05,0,-.35);rot('shin_R',-1.75,0,.3);rot('foot_R',.2)
   rot('upper_arm_L',-.7,0,.6);rot('forearm_L',.3)
   rot('upper_arm_R',1.8,0,-.4);rot('forearm_R',.7)
   for k,base in enumerate((-1.15,.85,.8,.6)):rot('tail_%d'%(k+1),base+.03*sin(phase*2-k),0,.04*sin(phase*2-k*.7))
  low=lowest([furObj])
  if name in ['Idle','Jog','Run']:
   flight=(.05 if fast else .025)*S*max(0,sin(phase*2)) if moving else 0;offset('hips',.012+flight-low)
  elif name=='Slide':offset('hips',.015-lowest([furObj],True))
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
bpy.context.view_layer.objects.active=rig;bpy.context.view_layer.update()
os.makedirs(os.path.dirname(OUT),exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_nla_strips=True,export_skins=True,export_morph=True,export_apply=False,export_yup=True,export_vertex_color='MATERIAL',export_copyright='Ally Waste squirrel valet prototype, original work')
print('EXPORTED',OUT,os.path.getsize(OUT),'fur verts',len(fur['v']),'fur faces',len(fur['f']))
if os.environ.get('ALLY_SQUIRREL_BLEND'):bpy.ops.wm.save_as_mainfile(filepath=os.environ['ALLY_SQUIRREL_BLEND'])
