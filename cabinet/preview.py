"""Render an orthographic mesh proof with numpy and Pillow."""
from model import *
import sys
dual='--duo' in sys.argv
if dual:duo()
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
W,H=1400,1560
yy,xx=np.mgrid[0:H,0:W]
bg=np.clip(1-((xx-W*.5)/900)**2-((yy-H*.42)/1100)**2,0,1)
rgb=np.array([13,13,29])+bg[:,:,None]*np.array([45,36,63])
rgb*=1-.78*np.exp(-((xx-710)/435)**2-((yy-1380)/93)**2)[:,:,None]
zbuf=np.full((H,W),-1e9)
theta=.24 if dual else .47
phi=.21
u=np.array([cos(theta),0,-sin(theta)])
v=np.array([-sin(theta)*sin(phi),cos(phi),-cos(theta)*sin(phi)])
view=np.cross(u,v)
scale=13 if dual else 17.7
proj=np.array([u*scale,v*(-scale),view]).T
light=np.array([-.3,.65,.7])
for m,triangles in mesh.items():
    col=np.array(list(bytes.fromhex(palette[m])))
    for n,*points in triangles:
        if np.dot(n,view)<.0001:continue
        pts=(np.array(points)-[0,36,1])@proj+[700,778,0]
        x,y=np.maximum(np.floor(pts[:,:2].min(axis=0)).astype(int),0)
        X,Y=np.minimum(np.ceil(pts[:,:2].max(axis=0)).astype(int)+1,[W,H])
        if x>=X or y>=Y:continue
        a,b,c=pts
        dx,dy,dz=b-a;ex,ey,ez=c-a
        det=dx*ey-dy*ex
        if abs(det)<1e-7:continue
        ry,rx=np.ogrid[y:Y,x:X]
        rx=rx-a[0];ry=ry-a[1]
        i=(rx*ey-ry*ex)/det;j=(ry*dx-rx*dy)/det
        dist=a[2]+i*dz+j*ez
        mask=(i>=-1e-6)&(j>=-1e-6)&(i+j<=1.000001)&(dist>zbuf[y:Y,x:X])
        zbuf[y:Y,x:X][mask]=dist[mask]
        shade=.63+.43*np.dot(n,light)
        if m in glow:shade=.85+.15*np.dot(n,view)
        rgb[y:Y,x:X][mask]=col*shade
im=Image.fromarray(np.clip(rgb,0,255).astype('uint8'))
if dual: im.resize((840,684),Image.Resampling.LANCZOS,box=(0,210,1400,1350)).save(root/'duo.png')
else: im.resize((700,780),Image.Resampling.LANCZOS).save(root/'preview.png')
icons=root.parent/'gdream_arcade/materials/entities'
icons.mkdir(exist_ok=True,parents=True)
im.resize((256,256),Image.Resampling.LANCZOS,box=(0,60,1400,1460)).save(icons/('gdream_duo.png' if dual else 'gdream_cabinet.png'))
