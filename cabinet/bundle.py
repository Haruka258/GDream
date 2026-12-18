"""Embed the web player and GMod transport in a client Lua file for DHTML."""
from pathlib import Path
import re,json
project=Path(__file__).resolve().parents[1]
def read(name):return (project/name).read_text(encoding='utf-8-sig')
page=read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+'</style>')
page,tail=page.split('<link rel="stylesheet" href="recruit.css">')
extra='<style>'+read('recruit.css')+'</style>'+tail
def inline(html):
    result=re.sub(r'<script src="([\w.-]+)"></script>',lambda m:'<script>'+read(m[1])+'</script>',html)
    assert '<script src=' not in result, 'Unresolved local script'
    return result
page=inline(page)
extra,five=extra.split('<script src="five.js"></script>')
extra=inline(extra)
five='<script>'+read('five.js')+'</script>'+inline(five)
assert ']===]' not in five and len(five.encode())<64000
page=page.replace('<script>', '<script>'+read('cabinet/bridge.js')+'</script><script>',1)
page=re.sub(r'(?m)^[ \t]+','',page)
assert ']===]' not in page and len(page.encode())<64000
target=project/'gdream_arcade/lua/gdream/offline.lua'
target.parent.mkdir(exist_ok=True,parents=True)
assert ']===]' not in extra and len(extra.encode())<64000
target.write_text('return [===['+page+']===] .. include("gdream/recruit_page.lua")',encoding='utf8',newline='\n')
target.with_name('recruit_page.lua').write_text('return [===['+extra+']===] .. include("gdream/recruit_five.lua")',encoding='utf8',newline='\n')
target.with_name('recruit_five.lua').write_text('return [===['+five+']===]',encoding='utf8',newline='\n')
spec=read('recruit.js').split('const recruitSpec=',1)[1].split(';',1)[0]
json.loads(spec)
target.with_name('recruit_spec.lua').write_text('return util.JSONToTable([===['+spec+']===])',encoding='utf8',newline='\n')
print('GDream bundle',len(page.encode()),'+',len(extra.encode()),'+',len(five.encode()),'bytes')
