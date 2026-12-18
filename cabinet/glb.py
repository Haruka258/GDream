"""Write a standalone glTF binary using the same triangles as StudioMDL."""
from model import *
import sys
dual='--duo' in sys.argv
if dual:duo()
data=bytearray()
doc={'asset':{'version':'2.0','generator':'GDream'},'scenes':[{'nodes':[0]}],
     'scene':0,'nodes':[{'mesh':0,'name':'GDream'}],'meshes':[{'primitives':[]}],
     'materials':[],'bufferViews':[],'accessors':[]}
def attribute(values):
    offset=len(data)
    for v in values:data.extend(struct.pack('<3f',*v))
    idx=len(doc['bufferViews'])
    doc['bufferViews'].append(dict(buffer=0,byteOffset=offset,byteLength=len(data)-offset,target=34962))
    doc['accessors'].append(dict(bufferView=idx,componentType=5126,count=len(values),type='VEC3',
                                 min=list(map(min,zip(*values))),max=list(map(max,zip(*values)))))
    return idx
for m,faces in mesh.items():
    col=[(x/255)**2.2 for x in bytes.fromhex(palette[m])]
    mat=dict(name=m,pbrMetallicRoughness=dict(baseColorFactor=col+[1],metallicFactor=.12,roughnessFactor=.4))
    if m in glow:mat['emissiveFactor']=[x*.6 for x in col]
    doc['materials'].append(mat)
    pos=attribute([tuple(t*.0254 for t in p) for n,*tri in faces for p in tri])
    normal=attribute([n for n,*tri in faces for p in tri])
    doc['meshes'][0]['primitives'].append(dict(attributes=dict(POSITION=pos,NORMAL=normal),material=len(doc['materials'])-1))
doc['buffers']=[dict(byteLength=len(data))]
meta=json.dumps(doc).encode()
meta+=b' '*(-len(meta)%4)
(root/('gdream_duo.glb' if dual else 'gdream.glb')).write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(data),len(meta),b'JSON')+meta+struct.pack('<I4s',len(data),b'BIN\0')+data)
