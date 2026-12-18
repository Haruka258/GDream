"""Procedural GDream cabinet. Coordinates are right, up, forward in inches."""
from math import sin,cos,pi,sqrt
from pathlib import Path
from collections import defaultdict
import json,struct
root=Path(__file__).resolve().parent
out=root/'build'
out.mkdir(exist_ok=True)
materials=root.parent/'gdream_arcade/materials/models/gdream'
materials.mkdir(parents=True,exist_ok=True)
palette=dict(ink='131429',shell='E5E6F4',edge='898CA9',body='343556',glass='10102C',
             rubber='080919',lime='C1FF49',aqua='52F6EC',rose='FF538C',violet='915AFF',
             white='F8FFFF',purple='5031A1',peach='FFB466')
glow={'lime','aqua','rose','violet','white','peach','purple','glass'}
mesh=defaultdict(list)
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def cross(a,b):
    x,y,z=a;i,j,k=b
    return (y*k-z*j,z*i-x*k,x*j-y*i)
def unit(v):
    d=sqrt(sum(x*x for x in v))
    return tuple(x/d for x in v)
def face(m,*p):
    for i in range(1,len(p)-1):
        a,b,c=p[0],p[i],p[i+1]
        normal=unit(cross(sub(b,a),sub(c,a)))
        mesh[m].append((normal,a,b,c))
def solid(m,front,back):
    face(m,*front);face(m,*back[::-1])
    for i in range(len(front)):
        face(m,front[i-1],back[i-1],back[i],front[i])
def panel(m,points,z,d):
    solid(m,[(x,y,z) for x,y in points],[(x,y,z-d) for x,y in points])
def box(m,x,y,z,w,h,d,r=0):
    a,b=w/2,h/2
    pts=[(-a,-b),(a,-b),(a,b),(-a,b)] if not r else [
        (-a+r,-b),(a-r,-b),(a,-b+r),(a,b-r),(a-r,b),(-a+r,b),(-a,b-r),(-a,-b+r)]
    panel(m,[(x+i,y+j) for i,j in pts],z,d)
def disk(m,x,y,z,r,d,n=64):
    panel(m,[(x+r*cos(i*2*pi/n),y+r*sin(i*2*pi/n)) for i in range(n)],z,d)
def arc(m,x,y,z,r,R,d,a=0,b=360,n=72):
    def section(t):
        t*=pi/180
        return [(x+s*cos(t),y+s*sin(t),k) for s,k in [(r,z),(R,z),(R,z-d),(r,z-d)]]
    prev=section(a)
    if b-a<360:face(m,*prev[::-1])
    for i in range(n):
        cur=section(a+(b-a)*(i+1)/n)
        for j in range(4):face(m,prev[j-1],prev[j],cur[j],cur[j-1])
        prev=cur
    if b-a<360:face(m,*prev)
def stripe(m,x,y,z,w,h,lean):
    panel(m,[(x,y),(x+w,y),(x+w+lean,y+h),(x+lean,y+h)],z,.06)
font={'P':'111101111100100','H':'101101111101101','A':'010101111101101','S':'111100111001111','E':'111100110100111',
      '0':'111101101101111','7':'111001010010010','L':'100100100100111','Y':'101101010010010'}
def text(s,y,z,size,m,slant=.14):
    for i,ch in enumerate(s):
        for j,val in enumerate(font[ch]):
            if val=='1':
                row=4-j//3
                x=(i*4+j%3-(len(s)*4-1)/2+row*slant)*size
                stripe(m,x,y+row*size,z,size*1.01,size*1.01,size*slant)
# Ballasted footing, layered shell and recessed kick plate
for side in (-1,1):
    for f in (-5,11):box('rubber',side*14,.55,f,4,1.1,4,.3)
box('ink',0,2,14,36,2.4,26,.7)
box('violet',0,3.35,13.6,35,.32,25.2)
box('body',0,4.3,13,34,1.65,24,.45)
box('ink',0,19,-1,33,29,10,2)
box('body',0,17,8,31,24,15,1.6)
box('rubber',0,15,8.2,25,18,.6,1.5)
box('ink',0,15,8.35,24.4,17.4,.25,1.35)
for side in (-1,1):
    box('shell',side*15.6,17,9.5,3.6,25,19.5,1)
    box('violet',side*13.55,17,9.6,.32,22,1)
    box('body',side*17.5,16,6, .3,18,12)
    for j in range(5):box('ink',side*17.7,10+j,4,.2,.4,8)
    box('aqua',side*17.72,23,5,.3,.34,10)
    disk('rubber',side*7,14,8.6,4.5,.25,36)
    arc('edge',side*7,14,8.72,3.8,4.16,.2,n=32)
    disk('body',side*7,14,8.79,2.9,.3,32)
    disk('rubber',side*7,14,8.94,1.7,.2,24)
    arc('violet',side*7,14,9,1.45,1.62,.18,n=24)
    for j in range(4):box('body',side*7,12.5+j,9.1,7,.15,.22)
for i in range(3):stripe('lime',-3.6+2.1*i,20,8.65,1.4,2.25,1.4)
# Back spine and wraparound side armor
box('ink',0,45,-4,31,48,8,3)
box('body',0,46,-10,26,39,3,2)
for side in (-1,1):
    box('shell',side*16,42,1,3.4,31,10,1.5)
    box('rose',side*17.8,42,-1,.32,24,1.5)
for j in range(8):box('rubber',0,51+j,-13,17,.42,.25)
# Circular enclosure with separated translucent-style button caps
Y=51
disk('ink',0,Y,3,21.2,11,96)
disk('shell',0,Y,5,21.65,8,96)
arc('violet',0,Y,2,21.65,21.77,1.3)
disk('body',0,Y,5.6,20.85,1,96)
arc('ink',0,Y,6,15.4,20.45,.65)
for i in range(8):
    a=45*i
    arc('edge',0,Y,6.5,16.1,20.25,.6,a-21,a+21,10)
    arc('shell',0,Y,6.93,16.3,20,.5,a-20.5,a+20.5,10)
    color=['aqua','violet','lime','violet','rose','rose','lime','aqua'][i]
    arc(color,0,Y,7.08,18.92,19.82,.24,a-19.6,a+19.6,10)
    arc('white',0,Y,7.04,16.55,16.82,.17,a-19,a+19,10)
    t=(a+22.5)*pi/180
    disk('white',18*cos(t),Y+18*sin(t),6.13,.16,.18,8)
arc('rubber',0,Y,6.74,14.7,16,.9)
arc('aqua',0,Y,6.8,14.58,14.77,.45)
disk('glass',0,Y,6.5,14.6,1,96)
# Original vector marquee in relief under the rim
for i in range(19):
    y=3.2+i*.46
    w=2*sqrt(5.1**2-(y-7.4)**2)
    box('rose' if i<10 else 'peach',0,Y+y,6.57,w,.32,.08)
for i in range(-10,11):
    h=.8+3*abs(sin(i*1.38))*(1-abs(i)*.04)
    box('purple',i*1.17,Y+2+h/2,6.61,.82,h,.08)
for i in range(7):
    x=i-3
    panel('violet',[(x*2.6-.06,Y-9),(x*2.6+.06,Y-9),(x*.8+.05,Y-3),(x*.8-.05,Y-3)],6.58,.1)
    box(['rose','aqua','lime'][i%3],x*1.8,Y-5.7+sin(i*2),6.65,1.28,.32,.11,.1)
logo=[
    ['01111','11000','11000','11011','11001','11001','01111'],
    ['11110','11001','11001','11001','11001','11001','11110'],
    ['0000','0000','1101','1110','1100','1100','1100'],
    ['00000','00000','01110','11001','11111','11000','01111'],
    ['00000','00000','01110','00011','01111','11011','01111'],
    ['0000000','0000000','1101110','1110101','1100101','1100101','1100101']]
left=-sum(len(ch[0])+1 for ch in logo)*.34
for index,ch in enumerate(logo):
    for row,line in enumerate(reversed(ch)):
        for col,bit in enumerate(line):
            if bit=='1':
                stripe('lime' if index==0 else 'white',left+.68*col+.12*row,Y-2.1+.69*row,6.86,.685,.695,.12)
    left+=(len(ch[0])+1)*.68
text('PLAY',Y-12.4,6.77,.47,'lime')
# Deck with seven raised keycaps, credit reader, service panel
box('body',0,28.1,15,36,5,24,1.5)
box('shell',0,29.3,16.4,37.4,3.7,26,1.2)
box('ink',0,29.5,16.65,34.4,2.5,.5,.6)
for i in range(7):
    x=(i-3)*4.45
    box('rubber',x,31.22,15.2,4.3,.4,7.6,.18)
    box('lime' if i==3 else 'aqua' if i%2 else 'rose',x,31.53,15.1,4,.32,7.25,.12)
    box('shell',x,31.93,14.9,3.85,.56,6.9,.21)
    box('white',x,32.25,14.7,3.5,.15,6.55)
    box('aqua' if i%2 else 'violet',x,29.5,16.72,3,.24,.14)
box('ink',0,25.25,12,13,2.9,5,.55)
box('lime',0,25.25,12.1,9,.23,.2)
for x in (-5.7,5.7):disk('edge',x,25.25,12.1,.19,.2,8)
# SMD uses Source axes and clockwise winding.
def duo():
    """Two colour-coded decks on a shared plinth with a link marquee."""
    single=dict(mesh)
    mesh.clear()
    for x,light in [(-24,'aqua'),(24,'rose')]:
        for m,faces in single.items():
            for n,*points in faces:
                tint=light if m in ('lime','aqua','rose','violet') and (
                    points[0][1]<33 or (points[0][0]**2+(points[0][1]-51)**2)>14**2) else m
                mesh[tint].append((n,*[(a+x,b,c) for a,b,c in points]))
        box('ink',x,72,2,15,5,5,1)
        box(light,x,72,2.2,14,4,.4,.8)
        for i in range(1 if x<0 else 2):
            stripe('ink',x-1.2+i*1.7,70.7,2.35,1,2.6,.8)
    box('ink',0,1.1,15,90,2.2,28,1)
    box('body',0,32,-3,20,61,9,2)
    box('ink',0,17,10,14,30,17,2)
    for side,light in [(-1,'aqua'),(1,'rose')]:
        box(light,side*5,17,10.2,.36,25,1)
        box(light,side*21,1,15.1,40,.33,.3)
        for j in range(7):
            box(light,side*1.8,9+j*2,10.3,2.8,.7,1)
    box('body',0,28,14,14,6,12,1)
    for r,z,m in [(5.8,8,'ink'),(5.3,8.2,'lime'),(4.85,8.4,'glass')]:
        panel(m,[(0,51-r),(r,51),(0,51+r),(-r,51)],z,3)
    font['V']='101101101101010'
    text('VS',49.8,8.6,.5,'white')

def smd(path,groups):
    with path.open('w') as f:
        f.write('version 1\nnodes\n0 "root" -1\nend\nskeleton\ntime 0\n0 0 0 0 0 0 0\nend\ntriangles\n')
        for m,faces in groups.items():
            for (i,j,k),a,b,c in faces:
                f.write('gdream_'+m+'\n')
                for x,y,z in (a,c,b):
                    f.write(f'0 {z:.5f} {x:.5f} {y:.5f} {k:.5f} {i:.5f} {j:.5f} 0 0\n')
        f.write('end\n')
def export():
    smd(out/'cabinet.smd',mesh)
    for name,color in palette.items():
        rgb=' '.join(str(int(color[i:i+2],16)) for i in (0,2,4))
        shader='UnlitGeneric' if name in glow else 'VertexLitGeneric'
        key='$color' if name in glow else '$color2'
        (materials/('gdream_'+name+'.vmt')).write_text(f'"{shader}"\n{{\n "$basetexture" "models/debug/debugwhite"\n "$model" "1"\n "{key}" "{{{rgb}}}"\n}}\n')
    print(sum(map(len,mesh.values())),'triangles')
if __name__=='__main__':
    export()
    duo()
    smd(out/'duo.smd',mesh)
    mesh.clear()
    box('body',0,36,14,36,72,26)
    smd(out/'collision.smd',mesh)
    mesh.clear()
    box('body',0,37,16,90,74,29)
    smd(out/'duo_collision.smd',mesh)
