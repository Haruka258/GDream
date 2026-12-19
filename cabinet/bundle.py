"""Embed the web player and GMod transport in a client Lua file for DHTML."""
from pathlib import Path
import re,json
project=Path(__file__).resolve().parents[1]
def read(name):return (project/name).read_text(encoding='utf-8-sig')
page=read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+'</style>')
page,tail=page.split('<link rel="stylesheet" href="recruit.css">')
extra='<style>'+read('recruit.css')+'</style>'+tail
def inline(html):
    def script(m):
        text=read(m[1])
        text=re.sub(r'(?m)^\s*//[^\n]*\n','',text)
        text=re.sub(r'\n{2,}','\n',text)
        return '<script>'+text+'</script>'
    result=re.sub(r'<script src="([\w.-]+)"></script>',script,html)
    assert '<script src=' not in result, 'Unresolved local script'
    return result
page=inline(page)
extra,five=extra.split('<script src="five.js"></script>')
extra=extra.replace('<script src="samples.js"></script>','')
extra,logic=extra.split('<script src="recruit.js"></script>')
extra=inline(extra)
logic='<script>'+read('recruit.js')+'</script>'+inline(logic)
five=five.replace('<script src="samples.js"></script>','')
five='<script>'+read('five.js')+'</script><script>'+read('samples.js')+'</script>'+inline(five)
assert ']===]' not in five and len(five.encode())<64000
page=page.replace('<script>', '<script>'+read('cabinet/bridge.js')+'</script><script>',1)
page=re.sub(r'(?m)^[ \t]+','',page)
assert ']===]' not in page, 'offline page contains a Lua long-string terminator'
page_bytes=page.encode('utf-8')
if len(page_bytes)>48000:
    cut=page_bytes.rfind(b'\n',0,48000)
    assert cut>0, 'could not split the offline HTML on a UTF-8 line boundary'
    first,tail=page_bytes[:cut+1].decode('utf-8'),page_bytes[cut+1:].decode('utf-8')
else:first,tail=page,''
assert len(first.encode())+256<65536 and len(tail.encode())+128<65536
target=project/'gdream_arcade/lua/gdream/offline.lua'
target.parent.mkdir(exist_ok=True,parents=True)
assert ']===]' not in extra and len(extra.encode())<64000
tail_include=' .. include("gdream/offline_tail.lua")' if tail else ''
target.write_text('return [===['+first+']===]'+tail_include+' .. include("gdream/recruit_page.lua")',encoding='utf8',newline='\n')
if tail:target.with_name('offline_tail.lua').write_text('return [===['+tail+']===]',encoding='utf8',newline='\n')
target.with_name('recruit_page.lua').write_text('return [===['+extra+']===] .. include("gdream/recruit_logic.lua")',encoding='utf8',newline='\n')
target.with_name('recruit_logic.lua').write_text('return [===['+logic+']===] .. include("gdream/recruit_five.lua")',encoding='utf8',newline='\n')
target.with_name('recruit_five.lua').write_text('return [===['+five+']===]',encoding='utf8',newline='\n')
spec=read('recruit.js').split('const recruitSpec=',1)[1].split(';',1)[0]
json.loads(spec)
target.with_name('recruit_spec.lua').write_text('return util.JSONToTable([===['+spec+']===])',encoding='utf8',newline='\n')
print('GDream bundle',len(first.encode()),'+',len(tail.encode()),'+',len(extra.encode()),'+',len(five.encode()),'bytes')
