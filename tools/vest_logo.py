"""Stamps the vest logo masks from tools/vest-logo.mjs into texture texels.
Shared by the character builds; runs inside Blender's Python."""
import bpy,os,numpy as np
DIR=os.path.join(os.path.dirname(os.path.abspath(__file__)),'.cache/vest-logo')
masks={}
def mask(name):
 if name not in masks:
  im=bpy.data.images.load(os.path.join(DIR,name+'.png'),check_existing=False);w,h=im.size
  masks[name]=np.array(im.pixels[:],dtype=np.float32).reshape(h,w,4)[:,:,3];bpy.data.images.remove(im)
 return masks[name]
def aspect(name):h,w=mask(name).shape;return w/h
def share(edges,start,end,n):
 # Fraction of each texel (between consecutive edges) covered by each of n mask pixels laid from start to end.
 m=start+(end-start)*np.arange(n+1)/n;m0=np.minimum(m[:-1],m[1:]);m1=np.maximum(m[:-1],m[1:])
 t0=np.minimum(edges[:-1],edges[1:])[:,None];t1=np.maximum(edges[:-1],edges[1:])[:,None]
 return np.clip(np.minimum(t1,m1)-np.maximum(t0,m0),0,None)/(t1-t0)
def stamp(name,cols,rows,left,right,bottom,top):
 """Area-averaged coverage (rows-1, cols-1) for texel edges cols/rows in surface units.
 The mask's left edge lands at `left` and its bottom at `bottom`; left>right mirrors it."""
 a=mask(name);return share(rows,bottom,top,a.shape[0])@a@share(cols,left,right,a.shape[1]).T
