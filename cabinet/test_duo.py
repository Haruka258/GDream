"""Exercise the real DUO server with two simulated GMod players under LuaJIT."""
import json, sys
from pathlib import Path
from lupa.luajit21 import LuaRuntime

lua=LuaRuntime()
g=lua.globals()
g.decode=lambda data:lua.table_from(json.loads(data),recursive=True)
lua.execute("""
now=0
local function noop() end
function IsValid(p) return type(p)=='table' and not p.invalid end
function SysTime() return now end
CurTime=SysTime
utf8={force=function(s) return s end}
hook={Add=function(k,id,fn) disconnect=fn end}
timer={Create=function(id,d,n,fn) watchdog=fn end}
util={TableToJSON=function(obj) return obj end,JSONToTable=decode,AddNetworkString=noop}
net={Receive=function(ch,fn) recv=fn end, Start=noop, WriteString=function(s) packet=s end,
    Send=function(p) p.last=packet end, ReadString=function() return action end,
    ReadUInt=function(n) return n==32 and revision or #data end, ReadData=function() return data end}
function cabinet() return {WorldSpaceCenter=noop,SetNWBool=function(self,k,v) self[k]=v end} end
function player(n) return {Nick=function() return n end,Alive=function() return true end,
    EyePos=function() return {DistToSqr=function() return 10 end} end,ChatPrint=noop} end
cab=cabinet()
p1=player('Skyline')
p2=player('玩家二')
function issue(p,op,rev,bytes)
    action=op
    data=bytes
    revision=rev
    recv((#op+1+#data)*8+48,p)
end
""")
src=Path(__file__).resolve().parents[1]/'gdream_arcade/lua/gdream'
g.duet=lua.execute((src/'sv_duo.lua').read_text(encoding='utf8'))
lua.execute("""
ledger={prepare=function(t) return t end,settle=function(p,run,count,cost,score)
    assert(run.count==count)
    return {cap=10,energy=10-cost,stars=cost*10,spent=cost,earned=cost*10,
        rate=10,max_cost=3,minutes=30,interval=1800,min_accuracy=0,wait=1800}
end}
assert(duet.join(p1,cab,1,ledger)); assert(duet.join(p2,cab,2,ledger))
""")

def unpack(t):
    if not hasattr(t,'items'): return t
    if len(t): return [unpack(t[i]) for i in range(1,len(t)+1)]
    return {k:unpack(v) for k,v in t.items()}

if '--stdio' in sys.argv:
    for line in sys.stdin:
        i,op,rev,payload,clock=json.loads(line)
        g.now=clock
        g.issue(g.p1 if i==1 else g.p2,op,rev,payload)
        print(json.dumps([unpack(g.p1.last),unpack(g.p2.last)]),flush=True)
else:
    lua.execute("""
    assert(not duet.join(player('third'),cab,1))
    assert(p1.last.side==1 and p2.last.host==1)
    local spec='{"song":1,"diff":0,"hash":123,"count":4,"ms":10000,"lead":4}'
    issue(p2,"offer",1,spec)
    assert(p1.last.phase=="lobby")
    issue(p1,"offer",1,spec)
    issue(p2,"ready",1,spec)
    assert(p1.last.start==p2.last.start and p2.last.phase=="playing")
    now=15
    issue(p1,"finish",1,"180180180180")
    issue(p1,"finish",1,"999999999999")
    issue(p2,"finish",1,"180220280999")
    local r=p1.last.result
    assert(r.a.score==1000000 and r.a.combo==4 and r.winner==1)
    assert(r.b.score==700000 and r.b.combo==3 and r.together==2 and r.sync==6250)
    issue(p2,"reset",1,"")
    issue(p1,"offer",2,spec)
    issue(p2,"ready",2,spec:gsub('123','456'))
    assert(p1.last.notice=='mismatch')
    issue(p1,"offer",3,spec)
    issue(p2,"ready",3,spec)
    now=30
    issue(p1,"finish",3,"999999999999")
    issue(p2,"finish",3,"999999999999")
    assert(p1.last.result.sync==0 and p2.last.result.winner==0)
    issue(p2,"reset",3,"")
    issue(p1,"offer",4,spec)
    now=220
    watchdog()
    assert(p1.last.notice=='timeout')
    disconnect(p1)
    assert(not cab.seat1 and p2.last.host==2)
    assert(duet.join(p1,cab,1))
    issue(p2,"offer",6,spec)
    issue(p1,"ready",6,spec)
    assert(p2.last.phase=='playing')
    issue(p1,"leave",6,"")
    assert(p2.last.notice=="left" and p2.last.phase=='lobby')
    """)
    lua.execute("""
    server=recv
    function isnumber(x) return type(x)=='number' end
    function isstring(x) return type(x)=='string' end
    function net.Start() bits=0;data="" end
    function net.WriteString(x)
        if type(x)=='table' then packet=x return end
        action=x;bits=bits+(#x+1)*8
    end
    function net.WriteUInt(x,n)
        if n==32 then revision=x else expected=x end
        bits=bits+n
    end
    function net.WriteData(x,n) assert(n==#x);data=x;bits=bits+n*8 end
    function net.SendToServer() assert(expected==#data);server(bits,p2) end
    panel={AddFunction=function(self,lib,op,f) self.action=f end}
    """)
    g.client=lua.execute((src/'cl_duo.lua').read_text(encoding='utf8'))
    lua.execute("""
    client.bind(panel)
    local spec='{"song":1,"diff":0,"hash":123,"count":12000,"ms":10000,"lead":4}'
    panel.action('offer',7,spec)
    assert(p2.last.phase=='offer')
    assert(duet.join(p1,cab,1))
    serverCurrent=recv
    recv=server
    issue(p1,'ready',7,spec)
    now=240
    panel.action('finish',7,string.rep('180',12000))
    issue(p1,'finish',7,string.rep('180',12000))
    assert(p1.last.result.sync==10000)
    client.leave(panel)
    assert(not cab.seat2)
    """)
    lua.execute("""
    now=250
    local left,right,other=player("A"),player("B"),cabinet()
    assert(duet.join(left,other,1,ledger) and duet.join(right,other,2,ledger))
    local spec='{"song":1,"diff":0,"count":10,"ms":10000,"lead":4,"hash":456,"coop":true,"charge":2,"burst":6,"stop":9,"cost":1}'
    issue(left,"offer",1,spec)
    issue(right,"ready",1,spec)
    assert(left.last.phase=="playing" and right.last.track.coop)
    now=260
    local stream='00000'..string.rep('180',7)
    issue(left,'pulse',1,'00000180500')
    issue(left,'pulse',1,stream)
    issue(left,'pulse',1,stream)
    issue(right,'pulse',1,stream)
    local m=left.last.meter
    assert(m.done==7 and m.total==1500000 and m.goal==3 and m.links==4 and m.fever)
    now=266
    local perfect=string.rep('180',10)
    issue(left,'finish',1,perfect)
    issue(right,'finish',1,perfect)
    local r=left.last.result
    assert(r.winner==0 and r.team.total==2300000 and r.team.rank=="SS")
    assert(r.team.bonus==300000 and r.team.best==10 and r.a.score==1000000)
    assert(left.last.wallet.earned==10 and right.last.wallet.earned==10)
    issue(left,'reset',1,'')
    issue(left,'offer',2,spec)
    issue(right,'ready',2,spec)
    now=282
    issue(left,'finish',2,perfect)
    issue(right,'finish',2,'180180999999'..string.rep('180',6))
    local t=right.last.result.team
    assert(not t.fever and t.total==1800000 and t.rank=="S" and t.bonus==0 and t.best==6)
    issue(left,'reset',2,'')
    issue(left,'offer',3,spec)
    issue(right,'ready',3,spec:gsub('true','false'))
    assert(left.last.notice=='mismatch')
    issue(left,'offer',4,spec:gsub('burst":6','burst":2'))
    assert(left.last.notice=='invalid')
    issue(left,'offer',5,spec)
    issue(right,'ready',5,spec)
    now=298
    issue(left,'finish',5,perfect)
    issue(right,'finish',5,'180180280281280280'..string.rep('180',4))
    assert(left.last.result.team.links==3 and left.last.result.team.fever)
    """)
    print('PASS: co-op meter, FEVER thresholds, full trace replay, payouts, mode and cue validation')
    print('PASS: seats, shared start, sync, draw, duplicate, mismatch, timeout, disconnect and rejoin')
