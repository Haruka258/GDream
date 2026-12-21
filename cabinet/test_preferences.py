"""Actual preferences Lua with a temporary DATA mount, never the user's saves."""
import sys,json,base64,tempfile
from pathlib import Path
from lupa.luajit21 import LuaRuntime
src=Path(__file__).resolve().parents[1]/'gdream_arcade/lua/gdream/cl_preferences.lua'
def init(root,account):
    lua=LuaRuntime(unpack_returned_tuples=True)
    g=lua.globals()
    g.account=account
    g.parse=lambda data:lua.table_from(json.loads(data),recursive=True)
    g.encode=lambda data,_:base64.b64encode(data.encode()).decode()
    g.mkdir=lambda p:(root/p).mkdir(exist_ok=True)
    g.size=lambda p,_:(root/p).stat().st_size if (root/p).is_file() else -1
    g.read=lambda p,_:(root/p).read_text(encoding='utf8')
    g.write=lambda p,s:(root/p).write_text(s,encoding='utf8')
    lua.execute("""
      util={JSONToTable=parse,Base64Encode=encode}
      file={Size=size,Read=read,Write=write,CreateDir=mkdir}
      function IsValid(p) return true end
      function LocalPlayer() return {SteamID64=function()return account end} end
      panel={AddFunction=function(_,lib,name,fn)assert(lib=='gdream');save=fn end,
             QueueJavascript=function(_,code)last=code end}
    """)
    html,bind=lua.execute(src.read_text(encoding='utf8'))('<html><head></head></html>')
    bind(g.panel)
    assert 'gdreamPrefsReady' in g.last
    return html,g
raw=sys.stdin.read()
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    a='76561198000000001'
    html,g=init(root,a)
    assert 'data-gdream-prefs=""' in html
    g.save(raw)
    path=root/'gdream/settings'/f'{a}.json'
    assert path.read_text(encoding='utf8')==raw
    saved,g=init(root,a)
    assert base64.b64encode(raw.encode()).decode() in saved
    assert init(root,'76561198000000002')[0]==html
    for bad in ['{','{}','x'*16385,json.dumps(dict(json.loads(raw),keys=['KeyD']*7))]:
        g.save(bad)
        assert 'gdreamPrefsFailed' in g.last and path.read_text(encoding='utf8')==raw
    g.save(json.dumps(dict(json.loads(raw),volume=1)))
    path.write_text('{broken')
    assert init(root,a)[0]==saved
    print(saved)

