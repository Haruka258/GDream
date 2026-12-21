-- One server-local SQLite database. No client-supplied player ID, name or score.
local channel = "gdream_scores_v1"
local wallet = include("gdream/sv_energy.lua")
util.AddNetworkString(channel)
local function query(statement)
    local result = sql.Query(statement)
    if result == false then
        ErrorNoHalt("[GDream] " .. sql.LastError() .. "\n")
        return false
    end
    return result or {}
end

local enabled = CreateConVar("gdream_leaderboard", "1", FCVAR_ARCHIVE, "Enable GDream server scores")
local ready = query([[CREATE TABLE IF NOT EXISTS gdream_best_v1 (
    board TEXT NOT NULL, steam TEXT NOT NULL, nickname TEXT NOT NULL,
    score INTEGER NOT NULL, combo INTEGER NOT NULL, achieved INTEGER NOT NULL,
    input_mask INTEGER NOT NULL DEFAULT 0,
    strict_lanes INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(board,steam)
)]]) and query([[CREATE INDEX IF NOT EXISTS gdream_order_v1 ON gdream_best_v1
    (board,score DESC,combo DESC,achieved,steam)]])
-- Existing personal bests predate device reporting. Never infer a keyboard.
if ready then
    local columns=query("PRAGMA table_info(gdream_best_v1)")
    local found,strict=false,false
    for _,col in ipairs(columns or {}) do
        if col.name=="input_mask" then found=true end
        if col.name=="strict_lanes" then strict=true end
    end
    ready=columns and (found or query("ALTER TABLE gdream_best_v1 ADD COLUMN input_mask INTEGER NOT NULL DEFAULT 0"))
    if ready and not strict then ready=query("ALTER TABLE gdream_best_v1 ADD COLUMN strict_lanes INTEGER NOT NULL DEFAULT 0") end
end
local function respond(ply, id, payload)
    if not IsValid(ply) then return end
    net.Start(channel)
    net.WriteUInt(id, 32)
    net.WriteString(util.TableToJSON(payload))
    net.Send(ply)
end

local function board(ply, id, name, result, receipt)
    local key, steam = sql.SQLStr(name), sql.SQLStr(ply:SteamID64())
    local where = " FROM gdream_best_v1 WHERE board=" .. key
    local own = where .. " AND steam=" .. steam
    local function failed() respond(ply,id,{error="db",wallet=receipt}) end
    local personal = query("SELECT score,combo,achieved,input_mask,strict_lanes" .. own)
    if not personal then return failed() end
    local best = personal[1]
    local improved = false
    if result and (not best or result.score > tonumber(best.score) or
        (result.score == tonumber(best.score) and result.combo > tonumber(best.combo))) then
        result.achieved = os.time()
        local clean = utf8.force(ply:Nick():sub(1,128)):gsub("%c", " ")
        local nick = sql.SQLStr(clean)
        if not query(string.format("INSERT OR REPLACE INTO gdream_best_v1 (board,steam,nickname,score,combo,achieved,input_mask,strict_lanes) VALUES(%s,%s,%s,%d,%d,%d,%d,%d)",
            key,steam,nick,result.score,result.combo,result.achieved,result.input_mask,result.strict_lanes)) then return failed() end
        best, improved = result, true
    end
    local rows = query("SELECT nickname,score,combo,input_mask,strict_lanes,(steam=" .. steam .. ") AS mine" .. where ..
        " ORDER BY score DESC,combo DESC,achieved ASC,steam ASC LIMIT 10")
    if not rows then return failed() end
    local response = {rows=rows, improved=improved,wallet=receipt}
    if best then
        local higher = string.format([[ AND (score>%d OR (score=%d AND (combo>%d OR
          (combo=%d AND (achieved<%d OR (achieved=%d AND steam<%s))))))]],
          best.score,best.score,best.combo,best.combo,best.achieved,best.achieved,steam)
        local rank = query("SELECT COUNT(*)+1 AS place" .. where .. higher)
        if not rank then return failed() end
        response.mine = {rank=tonumber(rank[1].place),score=tonumber(best.score),combo=tonumber(best.combo),input_mask=tonumber(best.input_mask),strict_lanes=tonumber(best.strict_lanes)}
    end
    respond(ply,id,response)
end

-- Derive note count and playable span independently from the server's chart.
local function measure(events)
    local bpms, count, first, last = {},0,math.huge,-math.huge
    local function note(n)
        if n.hidden then return end
        first, last = math.min(first,n.beat), math.max(last,n.beat)
        count = count + 1
    end
    for _,event in ipairs(events) do
        if event.type == "BPM" then
            if event.bpm <= 0 then return end
            bpms[#bpms+1] = event
        elseif event.type == "Single" or event.type == "Directional" then
            note(event)
        elseif event.type == "Slide" or event.type == "Long" then
            for _,n in ipairs(event.connections) do note(n) end
        end
    end
    if count < 1 or count > 12000 or #bpms == 0 then return end
    table.sort(bpms,function(a,b) return a.beat < b.beat end)
    local cursor, bpm, elapsed = first, bpms[1].bpm, 0
    for _,change in ipairs(bpms) do
        if change.beat > last then break end
        if change.beat > cursor then
            elapsed = elapsed + (change.beat-cursor)*60/bpm
            cursor = change.beat
        end
        bpm = change.bpm
    end
    return {count=count, seconds=elapsed+(last-cursor)*60/bpm}
end

local diffs = {"easy","normal","hard","expert","special"}
local cache, fetching, nextCleanup = {}, {}, 0
local function loadChart(run)
    local key = run.chart
    if SysTime() >= nextCleanup then
        nextCleanup = SysTime()+300
        for k,v in pairs(cache) do if v.expires <= SysTime() then cache[k]=nil end end
        for k,v in pairs(fetching) do if v <= SysTime() then fetching[k]=nil end end
    end
    if cache[key] and cache[key].expires > SysTime() then return cache[key] end
    if fetching[key] and fetching[key] > SysTime() then return end
    fetching[key] = SysTime()+60
    local path = run.kind == 1 and ("charts/"..run.song.."/"..diffs[run.diff+1]..".json")
        or ("post/details?id="..run.song)
    http.Fetch("https://bestdori.com/api/"..path,function(body,size,headers,code)
        if code ~= 200 or size > 4194304 then return end
        local data = util.JSONToTable(body)
        if not data then return end
        if run.kind == 2 then
            if not data.post or tonumber(data.post.diff) ~= run.diff then return end
            data = data.post.chart
        end
        local ok, info = pcall(measure,data)
        if ok and info then
            info.expires = SysTime()+3600
            cache[key], fetching[key] = info, nil
        end
    end)
end

local points, health = {10,8,5,2,0}, {5,2,0,-50,-100}
local function score(trace, practice)
    local sum, hp, combo, maximum = 0,1000,0,0
    for i=1,#trace do
        local g = trace:byte(i)-47
        if not points[g] then return end
        sum = sum + points[g]
        combo = g <= 3 and combo+1 or 0
        maximum = math.max(maximum,combo)
        hp = math.min(1000,hp+health[g])
        if not practice and hp <= 0 then return end
    end
    return {score=math.floor(sum*100000/#trace+.5),combo=maximum}
end

local players = {}
hook.Add("PlayerDisconnected","GDreamScoresCleanup",function(ply) players[ply]=nil end)
local function near(ply, cabinet)
    return IsValid(cabinet) and ply:Alive() and ply:EyePos():DistToSqr(cabinet:WorldSpaceCenter()) <= 160*160
end

net.Receive(channel,function(bits,ply)
    if bits < 34 or bits > 96100 then return end
    local action,id = net.ReadUInt(2),net.ReadUInt(32)
    local state, now = players[ply],SysTime()
    if not state then return end
    local function fail(reason) respond(ply,id,{error=reason}) end
    if now < (state[action] or 0) then
        if now >= (state.nextWarning or 0) then
            state.nextWarning = now+.1
            return fail("busy")
        end
        return
    end
    state[action] = now + (action == 1 and .5 or .1)
    if not near(ply,state.cabinet) then return fail("cabinet") end
    if action==3 and bits<=2082 then
        local saved
        if bits>34 then saved=wallet.change(ply,net.ReadString()) end
        return respond(ply,0,{wallet=wallet.balance(ply),saved=saved})
    end
    if state.cabinet.Duo then return end
    if action==0 and not enabled:GetBool() then return fail("disabled") end
    if action==0 and not ready then return fail("db") end
    if action == 2 then
        local run = state.run
        if not run or run.id ~= id or bits < 48 then return fail("session") end
        state.run = nil
        local count = net.ReadUInt(14)
        local info = run.info or cache[run.chart]
        if not info then return fail("chart") end
        local extra=bits-(48+count*8)
        if count ~= info.count or (extra~=0 and extra~=3) or now-run.start < info.seconds-.5
            or now-run.start > 3600 then return fail("invalid") end
        local trace = net.ReadData(count)
        local result = trace and score(trace,run.practice)
        if not result then return fail("invalid") end
        -- Optional descriptive metadata only; scoring and payout ignore it.
        result.strict_lanes=run.strict_lanes
        result.input_mask=extra==3 and net.ReadUInt(3) or 0
        local receipt=wallet.balance(ply,run.cost,result.score,run.rules)
        if not enabled:GetBool() or not ready then
            return respond(ply,id,{error=not ready and "db" or "disabled",wallet=receipt})
        end
        return board(ply,id,run.board,result,receipt)
    end
    if action > 1 or (bits ~= 72 and bits ~= 76 and not (action==1 and bits==77)) then return end
    local kind, song, diff, practice = net.ReadUInt(2),net.ReadUInt(32),net.ReadUInt(3),net.ReadBool()
    if kind < 1 or kind > 2 or diff > 4 or song == 0 then return fail("invalid") end
    local chart = kind..":"..song..":"..diff
    local name = chart..(practice and ":practice" or ":standard")
    if action == 0 then return board(ply,id,name) end
    local steam = ply:SteamID64()
    if not steam or not steam:match("^%d+$") or steam=="0" or ply:IsBot() then return fail("identity") end
    local run = {kind=kind,song=song,diff=diff,practice=practice,chart=chart,board=name,id=id,start=now}
    run.cost=bits>=76 and net.ReadUInt(4) or 0
    run.strict_lanes=bits==77 and net.ReadBool() and 1 or 0
    run.rules=wallet.rules()
    state.run = run
    run.info = loadChart(run)
    respond(ply,id,{started=true})
end)

local function enter(ply,cabinet)
    local state = players[ply] or {}
    if state.cabinet ~= cabinet then state.run = nil end
    state.cabinet = cabinet
    players[ply] = state
end

local function prepare(track)
    local kind=1
    local run={kind=kind,song=track.song,diff=track.diff,chart=kind..":"..track.song..":"..track.diff,start=SysTime()}
    run.rules=wallet.rules()
    run.info=loadChart(run)
    return run
end

local function settle(ply,run,count,cost,points)
    local info=run.info or cache[run.chart]
    local valid=info and info.count==count and SysTime()-run.start>=info.seconds-.5
    return wallet.balance(ply,cost,valid and points or nil,run.rules)
end
return {enter=enter,prepare=prepare,settle=settle,wallet=wallet,
    nearby=function(p) return players[p] and near(p,players[p].cabinet) end}
