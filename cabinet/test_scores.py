"""Exercise scores and stamina against SQLite."""
from mock_gmod import folder,g,lua,db
db.execute('CREATE TABLE gdream_best_v1 (board TEXT, steam TEXT, nickname TEXT, score INTEGER, combo INTEGER, achieved INTEGER, PRIMARY KEY(board,steam))')
db.execute("INSERT INTO gdream_best_v1 VALUES('legacy','42','old',950000,45,123)")

server_source=(folder/'sv_scores.lua').read_text(encoding='utf8')
def reload_server():
    g.ledger = lua.execute(server_source)
    g.enter = g.ledger.enter
    g.server = g.receiver

reload_server()
assert tuple(db.execute("SELECT score,input_mask,strict_lanes FROM gdream_best_v1 WHERE board='legacy'").fetchone())==(950000,0,0)
attach=lua.execute((folder/'cl_scores.lua').read_text(encoding='utf8'))
g.client=g.receiver
attach(g.panel)
lua.execute("""
local users={}
function selectPlayer(i)
    users[i]=users[i] or player(i)
    who=users[i]
    enter(who,cab)
end
local seq=0
function submit(trace, practice, seconds, kind, song, diff,cost,inputs,strict)
    clock=clock+2
    seq=seq+1
    send(1,seq,kind or 1,song or 1,diff or 0,practice,'',cost,0,strict)
    assert(response.started)
    clock=clock+seconds
    send(2,seq,0,0,0,false,trace,0,inputs)
    return response
end
function lookup(diff,practice)
    clock=clock+1
    send(0,999,1,1,diff,practice,'')
    return response
end
selectPlayer(1)
send(1,500,0,0,0,false,'',0)
assert(response.error=='invalid')
assert(submit(string.rep('0',56),false,1).error=='invalid')
assert(submit('000',false,35).error=='invalid')
assert(submit(string.rep('4',56),false,35).error=='invalid')
assert(submit(string.rep('4',56),true,35).mine.score==0)
assert(not lookup(0,false).mine)
assert(lookup(0,true).mine.input_mask==0)
local top=submit(string.rep('0',56),false,35,1,1,0,0,1,true)
assert(top.mine.strict_lanes==1 and tonumber(top.rows[1].strict_lanes)==1)
assert(top.mine.input_mask==1 and tonumber(top.rows[1].input_mask)==1)
assert(top.mine.rank==1 and top.mine.score==1000000 and top.mine.combo==56)
assert(not submit(string.rep('1',56),false,35,1,1,0,0,2).improved)
assert(lookup(0,false).mine.input_mask==1 and lookup(0,false).mine.strict_lanes==1)
for _,mask in ipairs({2,3,4,5,6,7}) do
    local trace=string.rep('1',8-mask)..string.rep('0',48+mask)
    local out=submit(trace,true,35,1,1,0,0,mask)
    assert(out.improved and out.mine.input_mask==mask and tonumber(lookup(0,true).rows[1].input_mask)==mask)
end
clock=clock+2
send(2,seq,0,0,0,false,string.rep('0',56))
assert(response.error=='session')
assert(not lookup(1,false).mine)
for i=2,12 do
    selectPlayer(i)
    local my=submit(string.rep('1',i)..string.rep('0',56-i),false,35)
    assert(my.mine.rank==i and my.mine.combo==56)
end
assert(#lookup(0,false).rows==10)
assert(lookup(0,false).rows[1].nickname=="O'Neil <玩家> 1")
if fixture then
    assert(submit(string.rep('0',459),false,10,1,1,3).error=='invalid')
    assert(submit(string.rep('0',459),false,125,1,1,3).mine.score==1000000)
end
function balance()
    clock=clock+2
    send(3,1,0,0,0,false,'')
    return response.wallet
end
selectPlayer(13)
assert(balance().energy==10)
local perfect=string.rep("0",56)
assert(submit(perfect,false,1,1,1,0,3).error=='invalid')
assert(balance().stars==0)
assert(submit(string.rep("4",56),true,35,1,1,0,2).wallet.reason=='miss')
local first=submit(perfect,false,35,1,1,0,3).wallet
assert(first.spent==3 and first.stars==30 and first.energy==7)
clock=clock+2
send(2,seq,0,0,0,false,perfect)
assert(response.error=='session' and balance().stars==30)
wall=wall+1799
assert(balance().energy==7 and balance().wait==1)
wall=wall+2
assert(balance().energy==8 and balance().wait==1799)
assert(submit(perfect,false,35,1,1,0,3).wallet.energy==5)
assert(submit(perfect,true,35,1,1,0,3).wallet.energy==2)
assert(submit(perfect,true,35,1,1,0,3).wallet.reason=='low')
assert(balance().energy==2 and balance().stars==90)
local run=ledger.prepare({song=1,diff=0})
clock=clock+34
assert(ledger.settle(who,run,55,1,123).reason=="chart")
assert(ledger.settle(who,run,56,1,123).stars==100)
selectPlayer(14)
assert(ledger.settle(who,run,56,3,987).stars==30)
selectPlayer(13)
assert(balance().stars==100 and balance().energy==1)
wall=wall+86400
assert(balance().energy==10 and balance().wait==0)
assert(submit(perfect,false,35,1,1,0,1).wallet.wait==1800)
""")
reload_server()
g.selectPlayer(13)
assert g.balance().stars==110 and g.balance().energy==9
g.selectPlayer(12)
assert g.lookup(0,False).mine.rank==13  # player 13 also posted a perfect run
lua.execute("""
local settings='{"cap":20,"minutes":1,"rate":25,"min_accuracy":90,"max_cost":5}'
function configure(raw)
    clock=clock+2
    send(3,1,0,0,0,false,raw)
    return response
end
assert(not configure(settings).saved)
assert(balance().rate==10 and not balance().admin)
selectPlayer(13)
assert(not configure(settings:gsub('25','99999')).saved)
for key,value in pairs({cap=10.5,minutes=1.5,rate=2.9,max_cost=0.5,min_accuracy=95.5}) do
    local raw=settings:gsub('"'..key..'":%d+','"'..key..'":'..value)
    assert(configure(raw).saved==false)
end
assert(balance().rate==10 and balance().minutes==30)
assert(configure(settings:gsub('25','2.0')).saved and balance().rate==2)
assert(configure('{"cap":10,"minutes":30,"rate":10,"min_accuracy":0,"max_cost":3}').saved)
for _,v in ipairs({0.5,1.5,2.9}) do
    for _,key in ipairs({'cap','minutes','rate','max_cost','min_accuracy'}) do
        vars['gdream_energy_'..key].value=v
    end
    local w=balance()
    print('ConVar mock',v,'cap',w.cap,'minutes',w.minutes,'rate',w.rate,'max_cost',w.max_cost,'min_accuracy',w.min_accuracy)
    assert(w.minutes==math.max(1,math.floor(v)) and w.max_cost==math.floor(v))
end
assert(configure('{"cap":10,"minutes":30,"rate":10,"min_accuracy":0,"max_cost":3}').saved)
assert(balance().cap==10)
local run=ledger.prepare({song=1,diff=0})
assert(configure(settings).saved)
clock=clock+35
local old=ledger.settle(who,run,56,2,800000)
assert(old.earned==20 and old.rate==25)
assert(submit(string.rep('1',56),false,35,1,1,0,1).wallet.reason=='minimum')
assert(submit(string.rep('0',56),false,35,1,1,0,6).wallet.reason=='limit')
local paid=submit(string.rep('0',56),false,35,1,1,0,5).wallet
assert(paid.earned==125 and paid.stars==255 and paid.energy==2)
wall=wall+60
assert(balance().energy==3)
vars.gdream_energy_rate:SetInt(13)
vars.gdream_leaderboard:SetInt(0)
assert(submit(string.rep('0',56),false,35,1,1,0,1).wallet.earned==13)
""")
print('PASS: SQLite, ranking, regeneration, replay, payouts, admin rights, limits and mid-song changes')
