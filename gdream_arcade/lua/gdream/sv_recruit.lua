-- The server owns the pool, rolls, account revision and wallet. No client card
-- identifiers are accepted except for the explicit five-star voucher exchange.
local spec=include("gdream/recruit_spec.lua")
local best=include("gdream/sv_bestpool.lua")
local channel="gdream_recruit_v1"
util.AddNetworkString(channel)
local function query(statement)
    local rows=sql.Query(statement)
    if rows==false then error(sql.LastError()) end
    return rows or {}
end
local function encode(t)
    return sql.SQLStr(assert(util.TableToJSON(t)))
end
local function decode(s)
    return assert(util.JSONToTable(s))
end
local function valid(n,lo,hi,scale)
    return type(n)=="number" and n>=lo and n<=hi and math.floor(n*scale+.5)/scale==n
end
local function check(t)
    if type(t)~="table" then return false end
    for k in pairs(t) do if not spec.fields[k] then return false end end
    for k,f in pairs(spec.fields) do
        if not valid(t[k],f[2],f[3],f[5] and 100 or 1) then return false end
    end
    return t.p3+t.p4+t.p5<=100.000000001
end
local defaults={}
for k,f in pairs(spec.fields) do defaults[k]=f[1] end
local config,revision,snapshot,pool
local function loadRules()
    if config then return config,revision end
    local row=query("SELECT version,config FROM gdream_draw_rules_v1 WHERE id=1")[1]
    if not row then return defaults,0 end
    local saved=assert(util.JSONToTable(row.config,true))
    local t={}
    for k,v in pairs(defaults) do t[k]=saved[k] or v end
    assert(check(t))
    if saved.snapshot then
        local ok,built=pcall(best.build,saved.snapshot,t)
        if ok and built then snapshot,pool=saved.snapshot,built end
    end
    config,revision=t,tonumber(row.version)
    return config,revision
end
local function save(t,version,refresh,authorize,done)
    local function commit(snap,err)
        if err then return done(err) end
        if not authorize() then return done("admin") end
        local _,current=loadRules()
        if version~=current then return done("stale") end
        local nextPool,problem=best.build(snap,t)
        if not nextPool then return done(problem) end
        local stored=table.Copy(t)
        stored.snapshot=snap
        local ok=pcall(query,"INSERT OR REPLACE INTO gdream_draw_rules_v1 VALUES(1,"..(version+1)..","..encode(stored)..")")
        if not ok then return done("db") end
        config,revision,snapshot,pool=t,version+1,snap,nextPool
        done()
    end
    if refresh or not snapshot or t.gacha~=snapshot.id or t.region~=snapshot.region then
        return best.fetch(t,commit)
    end
    commit(snapshot)
end
local ready,problem=pcall(function()
    query("CREATE TABLE IF NOT EXISTS gdream_draw_rules_v1(id INTEGER PRIMARY KEY,version INTEGER,config TEXT NOT NULL)")
    query("CREATE TABLE IF NOT EXISTS gdream_album_v1(steam TEXT PRIMARY KEY,state TEXT NOT NULL)")
    query([[CREATE TABLE IF NOT EXISTS gdream_draw_log_v1(
        steam TEXT NOT NULL,rev INTEGER NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(steam,rev))]])
    loadRules()
end)
if not ready then ErrorNoHalt("[GDream] "..tostring(problem).."\n") end
local function admin(p) return p:IsSuperAdmin() or p:IsListenServerHost() end
concommand.Add("gdream_gacha_set",function(p,_,args)
    if IsValid(p) and not admin(p) then return end
    local function say(s)
        if IsValid(p) then p:PrintMessage(HUD_PRINTCONSOLE,s.."\n") else print(s) end
    end
    local t,version=loadRules()
    local nextRules=table.Copy(t)
    for i=1,#args,2 do
        local k,v=args[i],tonumber(args[i+1] or "")
        if not spec.fields[k] or not v then return say("GDream: invalid key/value: "..k) end
        nextRules[k]=v
    end
    if not check(nextRules) then return say("GDream: invalid range, precision or probability total. Nothing saved.") end
    local console=not IsValid(p)
    if #args==0 then return say("GDream "..util.TableToJSON(t)) end
    save(nextRules,version,false,function() return console or IsValid(p) and admin(p) end,function(err)
        say(err and "GDream: unchanged ("..err..")" or "GDream "..util.TableToJSON(nextRules))
    end)
end)

local function roll(a,r,req,time,collection)
    if not pool or req.gacha~=r.gacha then return nil,"stale" end
    local rec={time=time,gacha=r.gacha,region=r.region,items={},price=0,vouchers=0}
    if req.op=="exchange" then
        local id=req.card
        if r.exchange==0 then return nil,"invalid" end
        if not valid(id,1,9999999,1) or not pool.index[id] or pool.index[id].star~=5
            or collection["b"..id] then return nil,"invalid" end
        if a.tickets<r.exchange then return nil,"tickets" end
        rec.vouchers=-r.exchange
        rec.items[1]={id=id,star=5}
        a.tickets=a.tickets-r.exchange
        collection["b"..id]={5,1}
        return rec
    end
    if req.op~="roll" or req.count~=1 and req.count~=10 then return nil,"invalid" end
    rec.price=req.count==10 and r.ten or r.single
    local best=0
    for i=1,req.count do
        local min=i==10 and best<r.floor and r.floor or 2
        local misses=a.bdMisses or 0
        if pool.meta.five and r.pity>0 and misses+1>=r.pity then min=5 end
        local card=pool.pick(min)
        local id,stars,up=card.id,card.star,card.up
        if pool.meta.five then a.bdMisses=stars==5 and 0 or misses+1 end
        local key="b"..id
        local old=collection[key]
        local dup=old and r["dup"..stars]
        collection[key]={stars,(old and old[2] or 0)+1}
        best=math.max(best,stars)
        rec.items[i]={id=id,dup=dup,star=stars,up=up}
        rec.vouchers=rec.vouchers+(dup or 0)
    end
    a.tickets=a.tickets+rec.vouchers
    a.total=a.total+req.count
    return rec
end
local function transact(steam,account,rec)
    -- A failed write (including a duplicate revision) undoes the debit.
    query("SAVEPOINT gdream_pull")
    local ok,err=pcall(function()
        if rec.price>0 then
            query("UPDATE gdream_wallet_v1 SET stars=stars-"..rec.price.." WHERE steam="..steam.." AND stars>="..rec.price)
            assert(tonumber(query("SELECT changes() AS n")[1].n)==1)
        end
        query("INSERT OR REPLACE INTO gdream_album_v1 VALUES("..steam..","..encode(account)..")")
        query("INSERT INTO gdream_draw_log_v1 VALUES("..steam..","..account.rev..","..encode(rec)..")")
        query("RELEASE gdream_pull")
    end)
    if not ok then
        query("ROLLBACK TO gdream_pull")
        query("RELEASE gdream_pull")
        error(err)
    end
end
local retryAt=0
local function handle(ledger,p,req,respond)
    if not ready then return {error="db"} end
    if not ledger.nearby(p) then return {error="cabinet"} end
    local w=ledger.wallet.balance(p)
    if w.error then return {error=w.error} end
    local steam=sql.SQLStr(p:SteamID64())
    local row=query("SELECT state FROM gdream_album_v1 WHERE steam="..steam)[1]
    local a=row and assert(util.JSONToTable(row.state,true)) or {rev=0,total=0,tickets=0}
    local collection=a.best or {}
    a.best=nil
    local rules,version=loadRules()
    local time=os.time()
    local function summary()
        return {rev=a.rev,total=a.total,tickets=a.tickets,bdMisses=a.bdMisses or 0}
    end
    local out={account=summary(),wallet=w,rules=rules,version=version,bd=pool and pool.meta}
    local function fail(code) out.error=code return out end
    local function updated(err)
        if not IsValid(p) then return end
        local state=handle(ledger,p,{op="state"})
        state.error=state.error or err
        respond(state)
    end
    if req.op=="state" then return out end
    if req.op=="view" then
        if pool then return out end
        if SysTime()<retryAt then return fail("busy") end
        retryAt=SysTime()+5
        -- Bootstrap only the stored settings. Player input never selects this pool.
        save(rules,version,false,function() return true end,updated)
        return
    end
    if req.op=="collection" then
        out.collection=best.page(collection,pool,req)
        if not out.collection then return fail("invalid") end
        return out
    end
    if req.op=="history" then
        if not valid(req.before,1,2147483647,1) then return fail("invalid") end
        out.history={}
        for _,record in ipairs(query("SELECT receipt FROM gdream_draw_log_v1 WHERE steam="..steam..
            " AND instr(receipt,'\"gacha\"')>0 AND rev<"..req.before.." ORDER BY rev DESC LIMIT 9")) do
            if #out.history==8 then out.more=true break end
            table.insert(out.history,decode(record.receipt))
        end
        return out
    end
    if req.version~=version then return fail("stale") end
    if req.op=="save" then
        if not admin(p) then return fail("admin") end
        if not check(req.rules) then return fail("invalid") end
        save(req.rules,version,req.refresh==true,function()
            return IsValid(p) and admin(p) and ledger.nearby(p)
        end,updated)
        return
    end
    if not pool or req.rev~=a.rev then return fail("stale") end
    if rules.enabled==0 then return fail("disabled") end
    if req.op=="roll" and w.stars<(req.count==10 and rules.ten or rules.single) then return fail("low") end
    local rec,err=roll(a,rules,req,time,collection)
    if not rec then return fail(err) end
    a.rev=a.rev+1
    rec.rev,rec.version,rec.balance=a.rev,version,w.stars-rec.price
    if next(collection) then a.best=collection end
    transact(steam,a,rec)
    a.best=nil
    w.stars=rec.balance
    out.account=summary()
    out.receipt=rec
    if rules.announce==1 and rec.price>0 then
        local names={}
        for _,card in ipairs(rec.items) do
            if card.star==5 then table.insert(names,"Bestdori #"..card.id) end
        end
        if #names>0 then
            PrintMessage(HUD_PRINTTALK,"[GDream] "..p:Nick().." 招募到了 ★★★★★ "..table.concat(names,"、"))
        end
    end
    return out
end

return function(ledger)
    local throttle={}
    hook.Add("PlayerDisconnected","GDreamRecruitLeave",function(p) throttle[p]=nil end)
    net.Receive(channel,function(bits,p)
        if bits<40 or bits>16424 then return end
        local id=net.ReadUInt(32)
        local now=SysTime()
        local bucket=throttle[p]
        if not bucket or now-bucket.start>=1 then bucket={start=now,n=0} throttle[p]=bucket end
        bucket.n=bucket.n+1
        if bucket.n>12 then return end
        local req=util.JSONToTable(net.ReadString())
        if type(req)~="table" then return end
        local function respond(out)
            net.Start(channel)
            net.WriteUInt(id,32)
            net.WriteString(util.TableToJSON(out))
            net.Send(p)
        end
        local ok,out=pcall(handle,ledger,p,req,respond)
        if not ok then
            ErrorNoHalt("[GDream] recruit: "..tostring(out).."\n")
            out={error="db"}
        end
        if out then respond(out) end
    end)
end
