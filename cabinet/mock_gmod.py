"""Developer integration check. Requires lupa, uses real SQLite and a loopback net shim."""
import sqlite3
import json
import sys
from pathlib import Path
from lupa.luajit21 import LuaRuntime

lua = LuaRuntime()
g = lua.globals()
folder = Path(__file__).resolve().parents[1]/'gdream_arcade/lua/gdream'
db = sqlite3.connect(':memory:', isolation_level=None)
db.row_factory = sqlite3.Row

def query(statement):
    rows = [dict((k,str(v)) for k,v in dict(r).items()) for r in db.execute(statement)]
    return lua.table_from(rows, recursive=True) if rows else None

g.query = query
g.quote = lambda value: "'" + value.replace("'", "''") + "'"
g.decode = lambda body,*args: lua.table_from(json.loads(body), recursive=True)
g.include = lambda path: lua.execute((folder.parent/path).read_text(encoding='utf8'))
g.test_chart=json.dumps([dict(type='BPM',beat=0,bpm=120)]+[dict(type='Single',beat=i,lane=i%7) for i in range(56)])
g.fixture = Path(sys.argv[1]).read_text(encoding='utf8') if len(sys.argv)>1 and not sys.argv[1].startswith('--') else None
lua.execute("""
local function noop() end
local function identity(v) return v end
sql={Query=query,SQLStr=quote}
util={AddNetworkString=noop,TableToJSON=identity,Base64Encode=function() return 'abcd' end,JSONToTable=decode}
hook={Add=noop}
http={Fetch=function(url,done)
    local data=url:find('expert.json',1,true) and fixture or test_chart
    done(data,#data,{},200)
end}
utf8={force=identity}
clock=0
wall=100000
os.time=function() return wall end
math.Clamp=function(n,lo,hi) return math.max(lo,math.min(n,hi)) end
function SysTime() return clock end
vars={}
function CreateConVar(name,initial)
    if not vars[name] then
        vars[name]={value=tonumber(initial),GetBool=function(t) return t.value~=0 end,
            GetInt=function(t) return math.floor(t.value) end,SetInt=function(t,n) t.value=n end}
    end
    return vars[name]
end
function IsValid(v) return v~=nil end
function isnumber(v) return type(v)=='number' end
cab={WorldSpaceCenter=noop}
function player(i)
    return {SteamID64=function() return '765611980000000'..i end,
        Nick=function() return "O'Neil <玩家> "..i end, Alive=function() return true end,
        IsSuperAdmin=function() return i==13 end, IsListenServerHost=function() return false end,
        IsBot=function() return false end, EyePos=function() return {DistToSqr=function() return 20 end} end}
end
local function read() return table.remove(message,1) end
local function write(x,n) bits=bits+n; table.insert(message,x) end
net={
  Receive=function(_,f) receiver=f end,
  Start=function() bits=0;message={} end,
  WriteUInt=write,WriteBool=function(b) write(b,1) end,
  WriteData=function(s,n) write(s,n*8) end,
  ReadUInt=read,ReadBool=read,ReadData=read,ReadString=read,
  WriteString=function(s)
    if type(s)=="string" then write(s,8*(#s+1)) else response=s;write(s,0) end
  end,
  SendToServer=function() server(bits,who) end,
  Send=function(p) assert(p==who);client() end
}
panel={QueueJavascript=noop,AddFunction=function(_,lib,fn,f) send=f end}
""")
