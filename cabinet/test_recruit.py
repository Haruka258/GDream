"""Real Lua handlers, disposable SQLite. No files in the game directory are touched."""
from mock_gmod import db,g,lua
import json,sys,sqlite3,tempfile,os
from pathlib import Path
import mock_gmod

def unpack(t):
    if not hasattr(t,'items'): return t
    if len(t): return [unpack(t[i]) for i in range(1,len(t)+1)]
    return {k:unpack(v) for k,v in t.items()}

g.encode=lambda t:json.dumps(unpack(t),ensure_ascii=False,separators=(',',':'))
pooldir=Path(os.environ.get("GDREAM_POOLS","fixtures"))
def fetch_pool(url):
    if '/charts/' in url: return g.test_chart
    if len(sys.argv)==1 and url.endswith('/1762.json'):
        details={str(i):dict(rarityIndex=i,weight=1) for i in range(2,6)}
        rates={str(i):dict(rate=25,weightTotal=1) for i in range(2,6)}
        return json.dumps(dict(details=[details]*4,rates=[rates]*4,gachaName=['Test']*4))
    src=pooldir/('gacha_'+url.split('/')[-1])
    return src.read_text(encoding='utf8') if src.is_file() else None
g.fetch_pool=fetch_pool
lua.execute("""
util.TableToJSON=encode
timer={Simple=function(t,fn) timeout=fn end}
function http.Fetch(url,done,fail)
    local body=fetch_pool(url)
    if body then done(body,#body,{},200) else fail() end
end
function util.Base64Encode(raw) response=raw return 'abcd' end
table.Copy=function(t) local r={} for k,v in pairs(t) do r[k]=v end return r end
concommand={Add=function(k,f) config=f end}
function ErrorNoHalt(err) problem=err end
announcements=0
function PrintMessage(_,msg) lastMessage=msg; announcements=announcements+1 end
function restart()
    ledger=include('gdream/sv_scores.lua')
    scoreReceiver=receiver
    include('gdream/sv_recruit.lua')(ledger)
    server=receiver
    local bind=include('gdream/cl_recruit.lua')
    client=receiver
    bind(panel)
    who=player(13)
    ledger.enter(who,cab)
end
function scores(... )
    message={...}
    local n=table.remove(message,1)
    clock=clock+35
    local previous=client
    client=function() response=message[2] end
    scoreReceiver(n,who)
    client=previous
    return response
end
function request(raw)
    clock=clock+1
    message={} response=nil
    send(1,raw)
    return response
end
restart()
""")
def req(op,**kw):
    raw=g.request(json.dumps(dict(op=op,**kw)))
    assert raw, g.problem
    return json.loads(raw)
def credits(n):
    db.execute('INSERT OR REPLACE INTO gdream_wallet_v1 VALUES(?,?,?,?)',(g.who.SteamID64(),10,n,g.wall))

if '--pools' in sys.argv:
    from check_pools import check
    check(req,credits,db,lua,g,pooldir)
    sys.exit()

if '--stdio' in sys.argv:
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stdin.reconfigure(encoding='utf-8')
    credits(3000)
    for line in sys.stdin:
        print(g.request(line.strip()),flush=True)
    sys.exit()

g.fetch_pool=lambda url: None
credits(4000)
s=req("view")
assert s['error']=='network' and 'bd' not in s
assert req('roll',count=1,gacha=1762,rev=0,version=0)['error']=='stale'
assert req('state')['wallet']['stars']==4000
g.fetch_pool=fetch_pool
g.clock+=6
s=req("view")
assert s['version']==1 and s['bd']['count']==4
bad=s['rules']
for key,value in [("ten",10.5),("p5",3.123),("p4",90),("single",0),("pity",-1),("extra",2)]:
    assert req("save",version=1,rules={**bad,key:value})['error']=='invalid'
g.config(None,None,lua.table_from(['p5','3.25','single','2.5']))
assert req("view")['version']==1
rules=dict(bad,native=0,p3=0,p4=0,p5=0,floor=4,pity=12,exchange=1)
assert req("save",rules=rules,version=1)['version']==2
assert req("roll",gacha=1762,count=10,rev=0,version=1)['error']=='stale'
assert req("roll",gacha=1,count=10,rev=0,version=2)['error']=='stale'
assert req("roll",gacha=1762,count=1.5,rev=0,version=2)['error']=='invalid'
s=req("roll",gacha=1762,count=10,rev=0,version=2,price=0,steam='fake',stars=10000)
assert s['wallet']['stars']==3100 and s['account']['bdMisses']==10
assert [i['star'] for i in s['receipt']['items']]==[2]*9+[4]
assert s['account']['tickets']==8
assert req('roll',gacha=1762,count=10,rev=0,version=2)['error']=='stale'
s=req('exchange',card=5,gacha=1762,rev=1,version=2)
assert s['account']['bdMisses']==10 and s['receipt']['vouchers']==-1
assert req('exchange',card=5,gacha=1762,rev=2,version=2)['error']=='invalid'
db.execute("CREATE TRIGGER fail BEFORE INSERT ON gdream_draw_log_v1 BEGIN SELECT RAISE(ABORT,'forced failure'); END")
assert req('roll',gacha=1762,count=1,rev=2,version=2)['error']=='db'
assert 'forced failure' in g.problem
db.execute("DROP TRIGGER fail")
assert req('view')['account']==s['account'] and req('view')['wallet']['stars']==3100
req('roll',gacha=1762,count=1,rev=2,version=2)
s=req('roll',gacha=1762,count=1,rev=3,version=2)
assert s['account']['bdMisses']==0 and s['receipt']['items'][0]['star']==5 and g.announcements==1
assert "O'Neil <玩家> 1" in g.lastMessage and "「" in g.lastMessage
assert "#"+str(s['receipt']['items'][0]['id']) not in g.lastMessage
assert s['wallet']['stars']==2900
g.restart()
assert req("view")['account']==s['account'] and req("view")['rules']==rules
assert req("history",before=5)['history'][0]['rev']==4
assert req("history",before=3)['history'][0]['rev']==2
lua.execute('who=player(1)')
assert req("view")['error']=='cabinet'
lua.execute('ledger.enter(who,cab)')
assert req("save",version=2,rules=rules)['error']=='admin'
assert req("view")['account']['rev']==0 and req("view")['wallet']['stars']==0
assert not req("history",before=5)['history']
g.restart()
assert json.loads(g.scores(76,1,99,1,1,0,False,2))['started']
paid=json.loads(g.scores(48+56*8,2,99,56,'0'*56))
assert paid['mine']['rank']==1 and paid['wallet']['stars']==2920
with tempfile.TemporaryDirectory() as tmp:
    path=tmp+'/server.db'
    disk=sqlite3.connect(path)
    db.backup(disk)
    disk.close()
    db.close()
    mock_gmod.db=sqlite3.connect(path,isolation_level=None)
    mock_gmod.db.row_factory=sqlite3.Row
    g.restart()
    assert req('view')['account']==s['account'] and req('view')['wallet']['stars']==2920
    assert req('history',before=5)['history'][0]==s['receipt']
    assert json.loads(g.scores(72,0,100,1,1,0,False))['mine']['score']==1000000
    for i in range(5,21):
        receipt={'rev':i}
        if i%2: receipt['gacha']=1762
        mock_gmod.db.execute("INSERT INTO gdream_draw_log_v1 VALUES(?,?,?)",(g.who.SteamID64(),i,json.dumps(receipt)))
    logs=req('history',before=21)
    assert logs['more'] and [r['rev'] for r in logs['history']]==list(range(19,4,-2))
    assert len(req('history',before=5)['history'])==4
    lua.execute('who=player(13); ledger.enter(who,cab)')
    defaults=req("view")['rules']
    assert defaults['announceTemplate']=="[GDream] {玩家} 招募到了 ★★★★★ {卡名}"
    custom=dict(defaults,announceTemplate="★ {玩家} · {区服} / {卡池} · {数量}名 {卡名} · {星石}★")
    changed=req('save',version=2,rules=custom)
    assert changed['version']==3 and changed['rules']['announceTemplate']==custom['announceTemplate']
    assert req('save',version=3,rules=dict(custom,announceTemplate="坏字段 {玩家ID}"))['error']=='invalid'
    assert req('save',version=3,rules=dict(custom,announceTemplate="换行\n字段"))['error']=='invalid'
    assert req('save',version=3,rules=dict(custom,announceTemplate="字"*97))['error']=='invalid'
    mock_gmod.db.close()
print('PASS: reopen server database, recover leaderboard, stars, draw log and album')
print('PASS: decimal precision, ACL, pool/price changes, replay, floor, pity, voucher exchange, rollback, persistence, Steam isolation')
