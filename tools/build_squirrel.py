"""Feasibility prototype: a stylized bipedal squirrel valet for Breezeway Rush.
Original to this project, built from primitives; no third-party mesh.
Mirrors build_snow.py's export contract: forward -Z, ground y=0, game bone
names, Idle/Jog/Run/Jump/Slide clips and a Blink morph.
Run: Blender --background --python tools/build_squirrel.py
"""
import bpy,bmesh,os,sys,math,numpy as np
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
  ('shin_'+side,(sign*.13,.06,.22),(sign*.12,-.01,.08),'thigh_'+side),('foot_'+side,(sign*.12,-.01,.08),(sign*.12,.22,.02),'shin_'+side)]

# The tail rises in an S behind and to the squirrel's left, so it frames the
# body instead of standing behind the spine and hiding the vest. The tip
# rounds off at head height.
TAIL=[Vector(p) for p in [(0,-.15,.36),(-.06,-.33,.32),(-.15,-.46,.44),(-.21,-.52,.62),(-.25,-.52,.80),(-.28,-.49,.96),(-.31,-.49,1.08),(-.34,-.53,1.16),(-.36,-.58,1.20)]]
def catmull(points,n):
 out=[]
 for i in range(n+1):
  u=i/n*(len(points)-1);k=min(int(u),len(points)-2);f=u-k
  p0=points[max(0,k-1)];p1=points[k];p2=points[k+1];p3=points[min(len(points)-1,k+2)]
  out.append(.5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f*f+(-p0+3*p1-3*p2+p3)*f*f*f))
 return out
tailLine=catmull(TAIL,112)
for k in range(4):bones.append(('tail_%d'%(k+1),tuple(tailLine[k*28]),tuple(tailLine[(k+1)*28]),'hips' if k==0 else 'tail_%d'%k))

# Each shell is one fused metaball volume. Every element names the bone it
# follows, so skin weights come from each element's share of the implicit field.
VIS=.575
def ell(into,c,half,bone,rot=None,stiff=2):
 # A stiffer element keeps the same visible size but a shorter reach, so it
 # blends less with its neighbours: Blender's field is stiffness*(1-d²/R²)³.
 into.append(('E' if stiff==2 else ('F',stiff),Vector(c),Vector(half),1/math.sqrt(1-(.6/stiff)**(1/3)),bone,rot))
def ball(into,c,r,bone):into.append(('B',Vector(c),Vector((1,1,1)),r/VIS,bone,None))
def chain(into,a,b,ra,rb,bone,n=4):
 a=Vector(a);b=Vector(b)
 for i in range(n+1):t=i/n;ball(into,a.lerp(b,t),mix(ra,rb,t)*.88,bone)
body=[]
HZ=1.14 # head centre height; every face feature is placed relative to it
ell(body,(0,.03,.47),(.205,.19,.235),'hips');ell(body,(0,.0,.75),(.145,.13,.16),'spine');ball(body,(0,.0,.92),.10,'neck')
# Head in the classic chipmunk shape: a round cranium, a forehead that slopes
# into a short muzzle, and cheek pouches that flare behind it and overhang the jaw.
ell(body,(0,-.015,HZ+.05),(.178,.15,.175),'head');ell(body,(0,.05,HZ+.05),(.135,.12,.10),'head')
MUZZLE=(Vector((0,.175,HZ-.06)),Vector((.08,.11,.072)));ell(body,MUZZLE[0],MUZZLE[1],'head');ball(body,(0,.16,HZ-.14),.05,'head')
CHEEKS=[]
for sign,side in [(-1,'L'),(1,'R')]:
 CHEEKS+=[(Vector((sign*.13,.075,HZ-.085)),.108)]
 ell(body,CHEEKS[-1][0],(.112,.095,.095),'head')
 ell(body,(sign*.14,.02,.29),(.125,.155,.145),'thigh_'+side)
 chain(body,(sign*.13,.05,.22),(sign*.12,-.01,.085),.058,.042,'shin_'+side,3)
 # Long flat foot with the heel under the shin. Three rounded toes, the middle one
 # biggest, are the front of the foot in the same field, splayed a little outward.
 splay=Matrix.Rotation(-sign*.2,3,'Z');heel=Vector((sign*.125,-.02,.034))
 ell(body,heel+splay@Vector((0,.09,0)),(.06,.12,.033),'foot_'+side,splay)
 for k,(w,l) in zip((-1,0,1),((.019,.04),(.023,.046),(.019,.04))):
  ell(body,heel+splay@Vector((k*.042,.245-.014*abs(k),-.002)),(w,l,.029),'foot_'+side,splay)
# Arms are separate shells so the implicit surface cannot web them to the
# torso. Shoulder balls sit on the joint and sink into the chest, under the vest.
arms=[];PALM={};CUFF={}
for sign,side in [(-1,'L'),(1,'R')]:
 A=[];sh,el,wr,pw=(mirror(v,sign) for v in (SH,EL,WR,PW))
 ball(A,sh,.056,'upper_arm_'+side);chain(A,sh,el,.047,.036,'upper_arm_'+side,4)
 ball(A,el,.037,'forearm_'+side);chain(A,el.lerp(wr,.25),wr,.041,.03,'forearm_'+side,3)
 # Paw: a flat palm, wider than thick, with four chunky fingers and a short
 # thumb fused into it in the same field, the cartoon four-finger hand. The
 # palm faces the body and the thumb points forward, so the Wave can turn it
 # to the camera. The fingers fan out from the knuckles, the middle two
 # longer, and curl a little toward the palm so the run stays relaxed.
 d=(mirror(PW,sign)+Vector((0,.01,-.05))-wr).normalized();t=Vector((0,1,0));t=(t-d*t.dot(d)).normalized();n=t.cross(d)*sign
 C=wr+d*.0526;PALM[side]=(n,d)
 # Work gloves to match the valet's. The cuff is a band across the wrist,
 # measured along the mean of the forearm and hand axes so it sits square to
 # both. A stiff ring in the field gives its top edge a step in silhouette.
 ax=((wr-el).normalized()+d).normalized();CUFF[side]=(wr,ax)
 cu=(t-ax*t.dot(ax)).normalized();ell(A,wr+ax*-.006,(.033,.033,.008),'forearm_'+side,Matrix((cu.cross(ax),cu,ax)).transposed(),4)
 ell(A,C,(.0202,.0459,.0347),'hand_'+side,Matrix((n,t,d)).transposed())
 for k in range(4):
  u=(k-1.5)/1.5;a=u*.3;f=d*cos(a)+t*sin(a);L=.0549 if abs(u)<.5 else .0459
  p=C+d*.0336+t*(u*.0347);across=f.cross(n).normalized()
  # Each phalanx is an ellipsoid along its segment, stiffer than the rest of
  # the field, so neighbouring fingers stay apart instead of webbing.
  for j in range(3):
   g=(f*cos(.65*(j+.5)/3)+n*sin(.65*(j+.5)/3)).normalized();r=mix(.0116,.0108,j/2)
   ell(A,p+g*L/6,(r,r,L*.3),'hand_'+side,Matrix((g.cross(across).normalized(),across,g)).transposed(),4);p=p+g*L/3
 td=(d*.75+t*.6+n*.3).normalized();tc=C+t*.038+d*.0045+n*.0045+td*.019;across=td.cross(n).normalized()
 ell(A,tc,(.0116,.0116,.019),'hand_'+side,Matrix((td.cross(across).normalized(),across,td)).transposed(),4)
 arms.append(A)

def shell(elems,res,voxel=None):
 mb=bpy.data.metaballs.new('field');mb.resolution=res;mb.render_resolution=res;mb.threshold=.6
 for kind,c,half,r,bone,rot in elems:
  e=mb.elements.new();e.co=c;e.radius=r;e.stiffness=kind[1] if kind[0]=='F' else 2
  if kind[0] in 'ENF':e.type='ELLIPSOID';e.size_x,e.size_y,e.size_z=half
  if rot:e.rotation=rot.to_quaternion()
  e.use_negative=kind=='N'
 o=bpy.data.objects.new('field',mb);scene.collection.objects.link(o);bpy.context.view_layer.update()
 me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(o)
 if not voxel:return me
 tmp=bpy.data.objects.new('tmp',me);scene.collection.objects.link(tmp)
 rm=tmp.modifiers.new('voxel','REMESH');rm.mode='VOXEL';rm.voxel_size=voxel;rm.use_smooth_shade=True
 bpy.context.view_layer.update();out=bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(tmp)
 return out
def field(p,elems):
 out={}
 for kind,c,half,r,bone,rot in elems:
  if kind=='N':continue
  q=rot.transposed()@(p-c) if rot else p-c
  d=Vector((q[i]/half[i] for i in range(3)))
  # Weights keep the soft reach even for stiff elements.
  if kind[0]=='F':r=1/VIS
  f=1-d.length_squared/(r*r)
  if f>0:out[bone]=out.get(bone,0)+f**6
 return out
def normalize(d,limit=4):
 items=sorted(d.items(),key=lambda kv:-kv[1])[:limit];total=sum(v for k,v in items) or 1
 items=[(k,v/total) for k,v in items if v/total>.02];total=sum(v for k,v in items)
 return {k:v/total for k,v in items}
# Eyes are placed on a quick probe of the head before the final body mesh,
# because each eye carves its own socket into the field.
probe=shell(body,.012)
bvh=BVHTree.FromPolygons([v.co for v in probe.vertices],[p.vertices for p in probe.polygons])
def hit(origin,direction):
 loc,n,i,d=bvh.ray_cast(Vector(origin),Vector(direction).normalized());return loc,n
# Tall oval eyes set close together on the front of the face. Each eye is a
# ball on its own bone, so the pupil can slide across it to look around. The
# ball sits in a socket carved to the oval; the skin wraps its edge, a brow
# ridge in the head volume rises over it, and the lids sit on the ball.
EYE_X,EYE_Z=.065,HZ+.05;ERX,ERY,ERZ=.052,.03,.085;ES=.11;BROW_Z=EYE_Z+ERZ;eyes=[]
for sign in (-1,1):
 loc,n=hit((sign*EYE_X,1,EYE_Z),(0,-1,0));fwd=(n+Vector((0,2.2,0))).normalized()
 up=(Vector((0,0,1))-fwd*fwd.z).normalized();right=fwd.cross(up)
 # The tops of the ovals lean apart a little, as hand-drawn eyes do.
 tilt=sign*.08;up,right=up*cos(tilt)+right*sin(tilt),right*cos(tilt)-up*sin(tilt)
 pole=loc-fwd*.006
 eyes.append({'P':pole-fwd*ES,'o':pole-fwd*ERY,'fwd':fwd,'up':up,'right':right,'sign':sign})
for e in eyes:
 F=Matrix((e['right'],e['fwd'],e['up'])).transposed()
 body.append(('N',e['o']+e['fwd']*(ERY-.045),Vector((ERX*.85,.1,ERZ*1.3)),1/VIS,'head',F))
 for k in range(7):
  th=mix(.15,.85,k/6)*pi
  q=e['o']+e['right']*(cos(th)*ERX*1.2)+e['up']*(sin(th)*ERZ*1.14);loc,n=hit(q+e['fwd']*.5,-e['fwd'])
  if loc:ball(body,loc-n*.012,.022-.004*abs(k-3)/3,'head')
bodyMesh=shell(body,.012,VOXEL)
bvh=BVHTree.FromPolygons([v.co for v in bodyMesh.vertices],[p.vertices for p in bodyMesh.polygons])
# Position along the arm from the wrist, toward the fingertips. The glove's
# colour edges are cut on it, so they run straight round the wrist.
def wristS(p,side):wr,ax=CUFF[side];return (p-wr).dot(ax)
CUFF_TOP,CUFF_END,EDGE=-.016,.002,.0006
# The fingers need a fine grid to stay apart, which would bloat the arms. The
# fine shell is decimated to about a fifth, weighted so the cuts fall on the
# arm and the paw keeps its detail.
def armShell(elems,side):
 tmp=bpy.data.objects.new('tmp',shell(elems,.004,.0045));scene.collection.objects.link(tmp)
 vg=tmp.vertex_groups.new(name='arm')
 # The cuff is spared most of the cuts too, so it stays round, and the ratio
 # rises to match so the forearm keeps as many vertices as before the gloves.
 for v in tmp.data.vertices:vg.add([v.index],1-max(.7*smooth(CUFF_TOP-.016,CUFF_TOP-.006,wristS(v.co,side)),sum(x for b,x in normalize(field(v.co,elems)).items() if b.startswith('hand'))),'REPLACE')
 dm=tmp.modifiers.new('decimate','DECIMATE');dm.ratio=.215;dm.vertex_group='arm'
 bpy.context.view_layer.update();out=bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()));bpy.data.objects.remove(tmp)
 # Each glove colour edge is a pair of loops cut a millimetre apart, so the
 # colour turns over within that strip however coarse the decimated wrist is.
 bm=bmesh.new();bm.from_mesh(out);wr,ax=CUFF[side]
 for s_ in (CUFF_TOP-EDGE,CUFF_TOP+EDGE,CUFF_END-EDGE,CUFF_END+EDGE):
  bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=wr+ax*s_,plane_no=ax)
 bm.to_mesh(out);bm.free();out.update()
 return out
armMeshes=[(A,armShell(A,side),side) for A,side in zip(arms,'LR')]

# Every furred surface ends up in one mesh with one material, so the runtime
# never merges it (merging drops COLOR_0) and it costs a single draw.
fur={'v':[],'f':[],'c':[],'w':[]}
def addpart(part,vs,fs,cols,ws):
 o=len(part['v']);part['v']+=[Vector(v) for v in vs];part['f']+=[tuple(i+o for i in f) for f in fs];part['c']+=cols;part['w']+=ws
# Colours are set for the game's ACES exposure: lighter chestnuts hit the
# shoulder of the curve under the sun, where red compresses and fur turns peach.
RUST=rgb('#82401c');BACK=rgb('#4e220c');STRIPE=rgb('#24120a');CREAM=rgb('#e6c79a');PAW=rgb('#4e2512');EAR=rgb('#b97a5c')
# The valet's charcoal work gloves (build_snow.py), with a cuff in the vest's yellow.
GLOVE=rgb('#343a32');CUFFC=rgb('#d6e21e')
torsoMesh=shell([e for e in body if e[4] in ('hips','spine','neck')],.02)
torsoBvh=BVHTree.FromPolygons([v.co for v in torsoMesh.vertices],[p.vertices for p in torsoMesh.polygons])
def furColour(p,n,w):
 c=mix(RUST,BACK,min(1,smooth(-.15,-.75,n.y)*.8+smooth(HZ+.10,HZ+.22,p.z)*.55))
 # A narrow stripe over the crown widens into a dark saddle down the back.
 stripe=max(smooth(.055,.02,abs(p.x))*smooth(BROW_Z+.04,BROW_Z+.10,p.z),smooth(.13,.08,abs(p.x))*smooth(-.1,-.4,n.y)*smooth(.42,.55,p.z)*smooth(1.02,.92,p.z))
 c=mix(c,STRIPE,stripe*.8)
 bib=smooth(.15,.55,n.y)*smooth(mix(.10,.16,smooth(.25,.5,p.z)),mix(.06,.11,smooth(.25,.5,p.z)),abs(p.x))*smooth(.14,.22,p.z)*smooth(1.0,.95,p.z)
 # Cream covers a mask round each eye, the muzzle, the cheek pouches and the
 # chin, each a soft ellipsoid so the patches merge without hard edges.
 front=smooth(-.2,.15,n.y)
 eye=max(smooth(1.1,.8,((p.x-e['o'].x)/(ERX*1.5))**2+((p.z-e['o'].z+.02)/(ERZ*1.15))**2) for e in eyes)*front
 mz=smooth(1.15,.85,sum(((p[i]-MUZZLE[0][i])/(MUZZLE[1][i]*1.35))**2 for i in range(3)))
 cheek=max(smooth(cr+.02,cr-.005,(p-cc).length) for cc,cr in CHEEKS)*smooth(-.5,-.15,n.y)
 c=mix(c,CREAM,max(bib,eye,mz,cheek))
 # Brown fur runs down between the eyes to the top of the muzzle.
 c=mix(c,RUST,smooth(.028,.008,abs(p.x))*smooth(EYE_Z-.06,EYE_Z-.01,p.z)*front)
 return mix(c,PAW,smooth(.45,.85,sum(w.get('foot_'+s,0) for s in 'LR'))*.6)
def gloveColour(p,n,w,side):
 s_=wristS(p,side);c=mix(furColour(p,n,w),CUFFC,smooth(CUFF_TOP-EDGE,CUFF_TOP+EDGE,s_))
 return mix(c,GLOVE,smooth(CUFF_END-EDGE,CUFF_END+EDGE,s_))
def addShell(me,elems,colour=furColour):
 ws=[normalize(field(v.co,elems)) for v in me.vertices]
 addpart(fur,[v.co for v in me.vertices],[tuple(p.vertices) for p in me.polygons],[colour(v.co,v.normal,w) for v,w in zip(me.vertices,ws)],ws)
addShell(bodyMesh,body)
for A,me,side in armMeshes:addShell(me,A,lambda p,n,w,side=side:gloveColour(p,n,w,side))

# Tail: a fluffy cartoon plume, not sculpted hair. It is its own metaball
# shell of a dozen big soft puffs strung along an S, growing from a slim root
# to a fat round puff at the tip and stepping alternately toward the inner
# and outer edge, so the fused outline carries big soft scallops that are
# never symmetric and the surface between them stays smooth. Each puff is
# flattened a little side to side and names the tail bone it follows. Two
# tones: dark chestnut outside, a cream stripe along the inner side that
# widens toward the tip.
rings=len(tailLine)-1;arc=[0]
for i in range(rings):arc.append(arc[-1]+(tailLine[i+1]-tailLine[i]).length)
L=arc[-1];TAILDARK=BACK;TAILCREAM=mix(CREAM,RUST,.12);frames=[];inner=None
for i,p in enumerate(tailLine):
 tan=(tailLine[min(i+1,rings)]-tailLine[max(i-1,0)]).normalized()
 side=Vector((1,0,0));side=(side-tan*side.dot(tan)).normalized();inn=tan.cross(side)
 if inner is None:inner=1 if inn.dot(Vector((0,.3,1)))>0 else -1
 frames.append((side,tan,inn*inner))
def tailBone(t):return 'hips' if t<.06 else 'tail_%d'%min(4,int(t*4)+1)
def puffR(t):return .058+.075*smooth(0,.5,t)+.027*smooth(.65,1,t)
tailElems=[];d=.04;k=0
while True:
 R=puffR(d/L)
 if d+R*.9>L:d=L-R*.9;R=puffR(1);last=True
 else:last=False
 i=min(rings,round(d/L*rings));side,tan,inn=frames[i];t=d/L
 c=tailLine[i]+(inn*(.28*R*(1 if k%2 else -1))+side*(.16*R*sin(1.9*k+.6)))*smooth(.08,.3,t)
 ell(tailElems,c,(R*.86,R*1.05,R*1.05),tailBone(t),Matrix((side,tan,inn)).transposed())
 if last:break
 d+=R*.92;k+=1
tailMesh=shell(tailElems,.01,.017)
def tailColour(v):
 i=min(range(rings+1),key=lambda i:(tailLine[i]-v).length_squared);side,tan,inn=frames[i]
 s_=(v-tailLine[i]).normalized().dot(inn);band=mix(.85,.3,smooth(.15,1,i/rings))
 return mix(TAILDARK,TAILCREAM,smooth(band-.2,band+.2,s_))
TAILRANGE=(len(fur['v']),len(fur['v'])+len(tailMesh.vertices))
addpart(fur,[v.co for v in tailMesh.vertices],[tuple(p.vertices) for p in tailMesh.polygons],[tailColour(v.co) for v in tailMesh.vertices],[normalize(field(v.co,tailElems)) for v in tailMesh.vertices])

def cone(base,direction,length,radius,col,tipcol,bone,seg=6,flat=1.0):
 d=Vector(direction).normalized();u=d.cross(Vector((0,0,1)));u=u if u.length>.01 else d.cross(Vector((0,1,0)));u.normalize();v=d.cross(u)
 vs=[Vector(base)+(u*cos(j*2*pi/seg)+v*sin(j*2*pi/seg)*flat)*radius for j in range(seg)]+[Vector(base)+d*length]
 fs=[(j,(j+1)%seg,seg) for j in range(seg)]+[tuple(reversed(range(seg)))]
 addpart(fur,vs,fs,[col]*seg+[tipcol],[{bone:1}]*(seg+1))
# Ears: small rounded cups set high and back on the head, pale inside.
for sign in (-1,1):
 loc,n=hit((sign*.13,-.06,2),(0,0,-1));base=loc-Vector((0,0,.02));axis=Vector((sign*.45,-.3,1)).normalized()
 lateral=Vector((1,0,0));depth=axis.cross(lateral).normalized();lateral=depth.cross(axis).normalized()
 vs=[];cols=[];seg=12;rows=8
 for i in range(rows+1):
  h=i/rows;w=.058*math.sqrt(max(0,1-h**2.2))*(1+.15*sin(h*pi));center=base+axis*(.105*h)
  for j in range(seg):
   a=j/seg*2*pi
   vs.append(center+lateral*cos(a)*w+depth*sin(a)*w*.45)
   cols.append(mix(BACK,EAR,.9*smooth(.0,.6,sin(a))*smooth(.95,.55,h)*smooth(.05,.25,h)))
 fs=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(rows) for j in range(seg)]+[tuple(reversed(range(seg))),tuple(rows*seg+j for j in range(seg))]
 addpart(fur,vs,fs,cols,[{'head':1}]*len(vs))
# A small crest of tufts on the crown between the ears, swept forward.
for k in range(3):
 x=(k-1)*.026;loc,n=hit((x,-.01-.01*abs(k-1),2),(0,0,-1))
 cone(loc-Vector((0,0,.018)),(x*4,.9,1),.07-.012*abs(k-1),.024,BACK,STRIPE,'head',8,.5)
# A shaggy cream ruff spills out of the vest neckline in a V.
for k in range(9):
 u=(k-4)/4;loc,n=hit((.05*u,1,.895-.03*u*u),(0,-1,0));cone(loc-Vector((0,.02,0)),(.45*u,1.3,-1.1),.105-.02*abs(u),.045,CREAM,CREAM,'spine',7,.45)
for k in range(5):
 u=(k-2)/2;loc,n=hit((.04*u,1,.84),(0,-1,0));cone(loc-Vector((0,.02,0)),(.35*u,1.2,-1.4),.085,.04,CREAM,CREAM,'spine',7,.45)

# Face: white eyes with big dark pupils, eyelids carrying the Blink morph, a
# round nose bulb at the front of the muzzle, a smile and two buck teeth.
parts={}
def part(name):
 parts.setdefault(name,{'v':[],'f':[],'c':[],'w':[],'blink':[]});return parts[name]
def blob(name,c,frame,radii,bone='head',rings=12,seg=20):
 right,fwd,up=frame;pp=part(name);o=len(pp['v'])
 for i in range(rings+1):
  ph=i/rings*pi
  for j in range(seg):a=j/seg*2*pi;pp['v'].append(c+right*(radii[0]*sin(ph)*cos(a))+fwd*(radii[1]*sin(ph)*sin(a))+up*(radii[2]*cos(ph)))
 pp['f']+=[(o+i*seg+j,o+i*seg+(j+1)%seg,o+(i+1)*seg+(j+1)%seg,o+(i+1)*seg+j) for i in range(rings) for j in range(seg)];pp['w']+=[{bone:1}]*((rings+1)*seg)
AXES=(Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1)))
def tube(dest,points,radius,weight,sides=8):
 o=len(dest['v'])
 for k,p in enumerate(points):
  t=points[min(k+1,len(points)-1)]-points[max(0,k-1)];t=t.normalized() if t.length>1e-6 else Vector((0,0,1))
  nn=t.cross(Vector((0,1,0)));nn=nn if nn.length>.01 else t.cross(Vector((1,0,0)));nn.normalize();b=t.cross(nn)
  for j in range(sides):dest['v'].append(p+radius*(nn*cos(j*2*pi/sides)+b*sin(j*2*pi/sides)));dest['w'].append(weight(p))
 dest['f']+=[(o+k*sides+j,o+k*sides+(j+1)%sides,o+(k+1)*sides+(j+1)%sides,o+(k+1)*sides+j) for k in range(len(points)-1) for j in range(sides)]
def cap(name,P,R,X,Y,Z,aw,ah,lift,bone,rings=6,seg=24):
 # A dome-shaped patch on the sphere of radius R about P, centred on Y and
 # spanning aw by ah radians, so it slides over the ball when P turns.
 pp=part(name);o=len(pp['v'])
 for i in range(rings+1):
  rho=i/rings
  for j in range(seg if i else 1):
   psi=j/seg*2*pi;d=(Y+X*math.tan(aw*rho*cos(psi))+Z*math.tan(ah*rho*sin(psi))).normalized()
   pp['v'].append(P+d*(R+lift*(1-.6*rho*rho)));pp['w'].append({bone:1})
 pp['f']+=[(o,o+1+(j+1)%seg,o+1+j) for j in range(seg)]
 pp['f']+=[(o+1+(i-1)*seg+j,o+1+(i-1)*seg+(j+1)%seg,o+1+i*seg+(j+1)%seg,o+1+i*seg+j) for i in range(1,rings) for j in range(seg)]
def lidShell(e,side,edge,closed,rest,shut,rows=6,cols=16):
 # One eyelid on a shell round the ball, a crescent between the socket rim
 # (tucked under the skin) and its edge on the oval. Blink moves the edge
 # to where the two lids meet; the rim stays put.
 P,fwd,up,right=e['P'],e['fwd'],e['up'],e['right'];pp=part('Squirrel_eyelids');o=len(pp['v'])
 def onBall(u,v):return (right*u+up*v+fwd*math.sqrt(max(1e-6,ES*ES-u*u-v*v))).normalized()
 for i in range(rows+1):
  for j in range(cols+1):
   th=mix(.04,pi-.04,j/cols);c,s_=cos(th),sin(th)*side
   rim=onBall(1.1*ERX*c,1.1*ERZ*s_)
   for target,store,R in ((edge,pp['v'],rest),(closed,pp['blink'],shut)):
    # The shell eases down onto the ball at the corners so its ends lie flush.
    d=rim.lerp(onBall(target[0]*ERX*c,(target[1]*sin(th)*side+target[2])*ERZ),i/rows).normalized();store.append(P+d*ES*(1+(R-1)*smooth(0,.45,sin(th))))
   q=pp['v'][-1];pp['c'].append(mix(furColour(q,(q-P).normalized(),{'head':1}),STRIPE,smooth(.4,.8,i/rows) if side>0 else 0))
 fs=[(o+i*(cols+1)+j,o+i*(cols+1)+j+1,o+(i+1)*(cols+1)+j+1,o+(i+1)*(cols+1)+j) for i in range(rows) for j in range(cols)]
 a,b,c=(pp['blink'][k] for k in fs[len(fs)//2][:3])
 if (b-a).cross(c-a).dot(a-P)<0:fs=[tuple(reversed(f)) for f in fs]
 pp['f']+=fs
 pp['w']+=[{'head':1}]*((rows+1)*(cols+1))
for e in eyes:
 P,fwd,up,right,sign=e['P'],e['fwd'],e['up'],e['right'],e['sign'];bone='eye_'+('L' if sign<0 else 'R')
 # Only the front of the ball is built, wide enough for the pupil's travel.
 cap('Squirrel_eye_whites',P,ES,right,fwd,up,.75,1.1,0,'head',14,32)
 # The pupil looks straight ahead along the game's forward axis.
 X,Y,Z=Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))
 cap('Squirrel_pupils',P,ES,X,Y,Z,.3,.43,.0035,bone)
 hl=(Y+X*math.tan(sign*.13)+Z*math.tan(.2)).normalized();hx=Z.cross(hl).normalized();hz=hl.cross(hx)
 cap('Squirrel_eye_whites',P,ES,hx,hl,hz,.085,.085,.0055,bone,3,10)
 # Upper lid: its edge follows the top of the oval, a little inside it, and
 # carries a dark lash line. Lower lid: hidden under the pouch until a blink.
 lidShell(e,1,(.9,.72,0),(.92,0,-.06),1.07,1.14)
 lidShell(e,-1,(1.0,.98,0),(.92,0,-.06),1.07,1.14)
 bones.append((bone,tuple(P),tuple(P+Vector((0,.06,0))),'head'))
loc,n=hit((0,1,HZ-.04),(0,-1,0));NOSE=loc+Vector((0,.014,.006));blob('Squirrel_nose',NOSE,AXES,(.05,.042,.042))
SMILE_Z=HZ-.112
smile=[]
for k in range(11):
 u=(k-5)/5;loc,n=hit((u*.062,1,SMILE_Z+.026*u*u+.012*u**4),(0,-1,0));smile.append(loc+n*.002)
tube(part('Squirrel_nose'),smile,.0045,lambda p:{'head':1},6)
phil=[]
for k in range(4):
 loc,n=hit((0,1,mix(NOSE.z-.032,SMILE_Z,k/3)),(0,-1,0));phil.append(loc+n*.002)
tube(part('Squirrel_nose'),phil,.004,lambda p:{'head':1},6)
loc,n=hit((0,1,SMILE_Z-.008),(0,-1,0))
for sign in (-1,1):
 pp=part('Squirrel_eye_whites');o=len(pp['v']);x0=sign*.003;x1=sign*.021;y0=loc.y-.012;y1=loc.y+.007;z0=SMILE_Z-.036;z1=SMILE_Z+.003
 vs=[Vector((x,y,z)) for x in (x0,x1) for y in (y0,y1) for z in (z0,z1)]
 fs=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
 pp['v']+=vs;pp['f']+=[tuple(k+o for k in f) for f in fs];pp['w']+=[{'head':1}]*8

# Vest: rings cast outward from the torso axis onto the egg torso, then
# pushed off the fur. Arm holes and a V neck are cut; tape bands are faces.
yellow=material('Ally fluorescent yellow safety vest','#d6e21e',.8);reflect=material('Silver reflective safety tape','#d9e2dc',.32,.3);edge=material('Charcoal bound vest edge','#252b24',.8)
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
vv=[];vmap={};ff=[];fm=[];fk=[]
for i in range(len(zs)-1):
 for j in range(around):
  if not keep(i,j):continue
  face=[]
  for key in ((i,j),(i,(j+1)%around),(i+1,(j+1)%around),(i+1,j)):
   if key not in vmap:vmap[key]=len(vv);vv.append(grid[key])
   face.append(vmap[key])
  fk.append(((i,j),(i,j+1),(i+1,j+1),(i+1,j)));ff.append(face);zm=(zs[i]+zs[i+1])/2;a=(j+.5)/around*2*pi;a=a if a<=pi else a-2*pi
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
# Back logo. UVs run along the arc around the vest from the back centre, seam at the front
# zip, so the texture covers only the panel between the back straps above the top band
# and clamps to plain yellow everywhere else. +x is the viewer's right from behind.
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import vest_logo
LOGO_W,LOGO_Z,LOGO_PX=.16,(BANDS[1][1],VT),256;MARK_H=.095;MARK_Z=LOGO_Z[0]+.022
uv=vestMesh.uv_layers.new(name='Back logo')
for p,keys in zip(vestMesh.polygons,fk):
 for li,(i,j) in zip(p.loop_indices,keys):
  g=grid[i,j%around];arc=-math.hypot(g.x,g.y)*(j/around*2*pi-pi)
  # Clamped: the texture's border is plain yellow, and shared values compress.
  uv.data[li].uv=(min(1,max(0,.5+arc/LOGO_W)),min(1,max(0,(zs[i]-LOGO_Z[0])/(LOGO_Z[1]-LOGO_Z[0]))))
markW=MARK_H*vest_logo.aspect('mark')
ink=vest_logo.stamp('mark',np.linspace(-LOGO_W/2,LOGO_W/2,LOGO_PX+1),np.linspace(*LOGO_Z,LOGO_PX+1),-markW/2,markW/2,MARK_Z,MARK_Z+MARK_H)[:,:,None]
texel=(1-ink)*np.array(rgb('#d6e21e'))+ink*np.array(rgb('#252b24'))
texel=np.where(texel<=.0031308,texel*12.92,1.055*np.power(texel,1/2.4)-.055)
logoImage=bpy.data.images.new('Ally vest back logo',LOGO_PX,LOGO_PX,alpha=False)
logoImage.pixels.foreach_set(np.concatenate([texel,np.ones_like(ink)],2).astype(np.float32).ravel());logoImage.pack()
tx=yellow.node_tree.nodes.new('ShaderNodeTexImage');tx.image=logoImage;tx.extension='EXTEND'
yellow.node_tree.links.new(tx.outputs['Color'],yellow.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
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
# The head grows about the chin as a weighted blend on the head skin weight,
# the same as scaling the head bone, so the neck stays smooth. The figure
# reference puts the head at 38% of standing height, widest at the pouches.
HK=float(os.environ.get('ALLY_SQUIRREL_HEAD','1.22'));HPIV=Vector((0,.03,.95));HDZ=-.04
def headScale(v,w):
 h=w.get('head',0)+w.get('eye_L',0)+w.get('eye_R',0);return v.lerp(HPIV+(v-HPIV)*HK+Vector((0,0,HDZ)),h) if h else v
fur['v']=[headScale(v,w) for v,w in zip(fur['v'],fur['w'])]
for pp in parts.values():
 pp['v']=[headScale(v,w) for v,w in zip(pp['v'],pp['w'])];pp['blink']=[headScale(v,{'head':1}) for v in pp['blink']]
furmat=bpy.data.materials.new('Squirrel fur');furmat.use_nodes=True;nt=furmat.node_tree;b=nt.nodes.get('Principled BSDF')
vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='Col';nt.links.new(vc.outputs['Color'],b.inputs['Base Color'])
b.inputs['Roughness'].default_value=.9
# Sheen is the fuzz term: glTF KHR_materials_sheen, a grazing lobe that frosts
# the silhouette. The exporter writes Sheen Tint as sheenColorFactor and reads
# Sheen Weight only as on or off, so the strength has to live in the tint.
SHEEN=float(os.environ.get('ALLY_SQUIRREL_SHEEN','.25'))
b.inputs['Sheen Weight'].default_value=1 if SHEEN>0 else 0;b.inputs['Sheen Roughness'].default_value=.5;b.inputs['Sheen Tint'].default_value=(SHEEN,SHEEN*.62,SHEEN*.4,1)
obj('Squirrel_fur',fur['v'],fur['f'],[furmat],fur['w'],fur['c'])
pupil=material('Squirrel glossy pupils','#0d0a09',.08);white=material('Squirrel eye whites and teeth','#f3ebdc',.3);nose=material('Squirrel nose','#1e100b',.3)
for name,mat in (('Squirrel_pupils',pupil),('Squirrel_eye_whites',white),('Squirrel_nose',nose)):
 pp=parts[name];obj(name,pp['v'],pp['f'],[mat],pp['w'])
lidmat=bpy.data.materials.new('Squirrel eyelid fur');lidmat.use_nodes=True;nt=lidmat.node_tree;b=nt.nodes.get('Principled BSDF')
vc=nt.nodes.new('ShaderNodeVertexColor');vc.layer_name='Col';nt.links.new(vc.outputs['Color'],b.inputs['Base Color']);b.inputs['Roughness'].default_value=.9
pp=parts['Squirrel_eyelids']
obj('Squirrel_eyelids',pp['v'],pp['f'],[lidmat],pp['w'],pp['c'],blink=pp['blink'])
for p,m in zip(vestMesh.polygons,fm):p.material_index=m;p.use_smooth=True
vest=bpy.data.objects.new('Squirrel_safety_vest',vestMesh);scene.collection.objects.link(vest);weights[vest.name]=[vestWeight(v) for v in vv];exports.append(vest)
obj('Squirrel_vest_binding',trim['v'],trim['f'],[edge],trim['w'])
arm=bpy.data.armatures.new('Squirrel game skeleton');rig=bpy.data.objects.new('SquirrelAllyRig',arm);scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for name,h,t,parent in bones:
 if name.startswith('eye_'):h,t=headScale(Vector(h),{'head':1}),headScale(Vector(t),{'head':1})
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
def idle(phase):
 # The chipmunk stance: leaning forward from the hips, chest out, head
 # pushed over the toes, knees soft, paws held up in front of the chest.
 rot('hips',-.26);rot('spine',-.12+.015*sin(phase));rot('head',.14+.03*sin(phase+.6),0,.05*sin(phase*.5))
 for sign,side in [(-1,'L'),(1,'R')]:
  rot('thigh_'+side,.44);rot('shin_'+side,-.32);rot('foot_'+side,.14)
  rot('upper_arm_'+side,.5+.03*sin(phase),sign*.35,0);rot('forearm_'+side,1.25+.04*sin(phase+.5),sign*.35);rot('hand_'+side,.25)
 tail((.26,0,0,0),.04,.8,.06,phase,(-.12,0,0,0))
def makeclip(name,frames):
 rig.animation_data_clear();a=bpy.data.actions.new(name);rig.animation_data_create();rig.animation_data.action=a
 for f in range(frames+1):
  t=f/frames;phase=t*2*pi
  for p in rig.pose.bones:p.rotation_mode='QUATERNION';p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
  moving=name in ['Jog','Run'];fast=name=='Run'
  if name=='Idle':idle(phase)
  elif name=='Wave':
   # From Idle's first frame the right paw rises beside the head, waves
   # three times and comes back down, so the clip blends to Idle either end.
   idle(0);up=smooth(0,.25,t)*smooth(1,.75,t);w=sin(2*pi*3*smooth(.2,.8,t))*up
   rot('upper_arm_R',mix(.5,.9,up),mix(.35,-1.4,up),0)
   rot('forearm_R',mix(1.27,1.2,up),mix(.35,-.3,up)+.35*w)
   # The paw turns its open palm to the title camera, which sits ahead, a
   # little up and to the squirrel's left, with the fingers up and a little
   # out. It wags about that line of sight and does not take the forearm's
   # swing, so the palm stays square to the viewer and the fingers read.
   bpy.context.view_layer.update();pb=rig.pose.bones['hand_R']
   M=rig.pose.bones['forearm_R'].matrix.to_quaternion()@rest['forearm_R'].inverted()
   n0,f0=PALM['R'];nt=Vector((-.2,.92,.3)).normalized();ft=Vector((.35,0,1));ft=(ft-nt*ft.dot(nt)).normalized()
   D=Matrix((nt,ft,nt.cross(ft))).transposed()@Matrix((n0,f0,n0.cross(f0)))
   q=(rest['hand_R']@pb.rotation_quaternion@rest['hand_R'].inverted()).slerp(M.inverted()@Quaternion(nt,.3*w)@D.to_quaternion(),up)
   pb.rotation_quaternion=rest['hand_R'].inverted()@q@rest['hand_R']
   rot('head',.157+.04*up,0,0);rot('neck',0,.12*up,0)
   tail((.26,0,0,0),.04,.8,.06,0,(-.12,0,0,0))
  elif moving:
   lean=-.16 if fast else -.10;rot('hips',lean,0,.03*sin(phase));rot('spine',-.22 if fast else -.14,0,-.04*sin(phase));rot('head',.26 if fast else .16,0,.03*sin(phase))
   for sign,side in [(-1,'L'),(1,'R')]:
    p=phase+(0 if side=='L' else pi);sw=sin(p);bend=max(0,cos(p))
    rot('thigh_'+side,sw*(1.0 if fast else .75)-lean-(.10 if fast else .06));rot('shin_'+side,-.12-bend*(1.45 if fast else 1.15));rot('foot_'+side,-.10-(.3 if fast else .22)*bend)
    rot('upper_arm_'+side,.25-sw*(.75 if fast else .45),0,-sign*.12);rot('forearm_'+side,1.15+.2*sw if fast else .9+.1*sw)
   # At speed the S swings out to the left and bobs, so the chase camera
   # sees the vest's back and straps beside the plume.
   tail((.05,.05,0,0),.06 if fast else .05,.8,.0,phase*2,(-.42,-.06,.04,0))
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
  if name in ['Idle','Wave','Jog','Run']:
   flight=(.05 if fast else .025)*S*max(0,sin(phase*2)) if moving else 0;offset('hips',.012+flight-low)
  elif name=='Slide':offset('hips',.015-lowest([furObj],True))
  for p in rig.pose.bones:
   p.keyframe_insert(data_path='rotation_quaternion',frame=f);p.keyframe_insert(data_path='location',frame=f)
 a.use_fake_user=True;clips.append(a)
for name,dur in [('Idle',90),('Wave',60),('Jog',24),('Run',24),('Jump',24),('Slide',24)]:makeclip(name,dur)
rig.animation_data_clear();rig.animation_data_create()
for a in clips:
 tr=rig.animation_data.nla_tracks.new();tr.name=a.name;tr.mute=True;tr.strips.new(a.name,0,a)
for p in rig.pose.bones:p.rotation_quaternion=(1,0,0,0);p.location=(0,0,0)
scene.frame_set(0);bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for o in exports:o.select_set(True)
bpy.context.view_layer.objects.active=rig;bpy.context.view_layer.update()
os.makedirs(os.path.dirname(OUT),exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',use_selection=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_nla_strips=True,export_skins=True,export_morph=True,export_apply=False,export_yup=True,export_vertex_color='MATERIAL',export_image_format='WEBP',export_image_quality=85,export_copyright='Ally Waste squirrel valet prototype, original work')
print('EXPORTED',OUT,os.path.getsize(OUT),'fur verts',len(fur['v']),'fur faces',len(fur['f']))
if os.environ.get('ALLY_SQUIRREL_BLEND'):bpy.ops.wm.save_as_mainfile(filepath=os.environ['ALLY_SQUIRREL_BLEND'])
