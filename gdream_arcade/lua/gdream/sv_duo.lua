-- One room per physical cabinet. Each revision accepts exactly one pair of traces.
local channel = "gdream_duo_v1"
util.AddNetworkString(channel)
local rooms, seats = {}, {}
local function send(p,data)
    if not IsValid(p) then return end
    net.Start(channel)
    net.WriteString(util.TableToJSON(data))
    net.Send(p)
end
local function nickname(p)
    return IsValid(p) and utf8.force(p:Nick():sub(1,96)) or ""
end
local function snapshot(r,notice)
    for side=1,2 do
        local p=r.players[side]
        if IsValid(p) then
            send(p,{phase=r.phase,rev=r.rev,side=side,host=r.host,
                left=nickname(r.players[1]),right=nickname(r.players[2]),
                track=r.track,start=r.start,result=r.result,notice=notice,
                wallet=r.receipts and r.receipts[side]})
        end
    end
end
local function reset(r,notice)
    r.rev=r.rev+1
    r.phase="lobby"
    r.results={}
    r.live=nil
    r.receipts,r.costs,r.run=nil,nil,nil
    r.start,r.track,r.result,r.deadline=nil,nil,nil,nil
    snapshot(r,notice)
end
local function leave(p)
    local r=seats[p]
    if not r then return end
    local side=r.players[1]==p and 1 or 2
    seats[p],r.players[side]=nil,nil
    if IsValid(r.cab) then r.cab:SetNWBool("seat"..side,false) end
    if IsValid(r.players[3-side]) then
        r.host=3-side
        reset(r,"left")
    else rooms[r.cab]=nil end
end
local function join(p,cab,side,ledger)
    if seats[p] then return false end
    local r=rooms[cab]
    if not r then
        r={cab=cab,players={},host=side,rev=1,phase="lobby",results={},ledger=ledger}
        rooms[cab]=r
    end
    if r.players[side] then
        if r.players[3-side] then p:ChatPrint("GDream · 双人机台已满") return false end
        side=3-side
    end
    seats[p],r.players[side]=r,p
    cab:SetNWBool("seat"..side,true)
    snapshot(r)
    return true
end

-- Three decimal digits per chart index. Values 000..360 encode signed ms + 180.
-- Misses use 999. Arrival order never determines which two notes are compared.
local weight={10,8,5,2,0}
local function gradeOf(n)
    local d=math.abs(n-180)
    return d<=65 and 1 or d<=105 and 2 or d<=145 and 3 or d<=180 and 4 or 5
end
local function evaluate(data,count)
    if not data or #data~=count*3 or data:find("%D") then return end
    local t,points,combo,maximum={},0,0,0
    local grades={0,0,0,0,0}
    for i=1,count do
        local n=tonumber(data:sub(i*3-2,i*3))
        if n>360 and n~=999 then return end
        local grade=gradeOf(n)
        grades[grade]=grades[grade]+1
        points=points+weight[grade]
        combo=grade<=3 and combo+1 or 0
        maximum=math.max(maximum,combo)
        t[i]=n
    end
    return {score=math.floor(points*100000/count+.5),combo=maximum,grades=grades,times=t}
end

-- Each boundary counts the notes before the marker. Live updates and the
-- final replay use this same reducer, independent of either client's FPS.
local function teamState(track)
    return {done=0,combo=0,best=0,base=0,bonus=0,links=0,
        goal=math.ceil((track.burst-track.charge)*.7)}
end
local function advance(team,t,left,right)
    local limit=math.min(#left,#right)
    for i=team.done+1,limit do
        local x,y=left[i],right[i]
        local a,b=gradeOf(x),gradeOf(y)
        local good=a<=3 and b<=3
        team.combo=good and team.combo+1 or 0
        team.best=math.max(team.best,team.combo)
        if i>t.charge and i<=t.burst and good and math.abs(x-y)<=100 then
            team.links=team.links+1
        end
        local value=weight[a]+weight[b]
        team.base=team.base+value
        if i>t.burst and i<=t.stop and team.links>=team.goal then
            team.bonus=team.bonus+value*.5
        end
    end
    team.done=limit
    local points=math.floor((team.base+team.bonus)*100000/t.count+.5)
    return {done=limit,total=points,combo=team.combo,best=team.best,
        links=team.links,goal=team.goal,fever=team.links>=team.goal,
        bonus=math.floor(team.bonus*100000/t.count+.5)}
end

local function pulse(r,side,data)
    local live=r.live
    if not live or #data<8 or #data>425 or (#data-5)%3~=0 or data:find("%D") then return end
    local offset=tonumber(data:sub(1,5))
    local list=live[side]
    if offset~=#list or offset+(#data-5)/3>r.track.count then return end
    local batch={}
    for i=6,#data,3 do
        local n=tonumber(data:sub(i,i+2))
        if n>360 and n~=999 then return end
        batch[#batch+1]=n
    end
    for _,n in ipairs(batch) do list[#list+1]=n end
    if math.min(#live[1],#live[2])<=live.team.done then return end
    local meter=advance(live.team,r.track,live[1],live[2])
    local msg={phase="meter",rev=r.rev,meter=meter}
    for _,player in ipairs(r.players) do send(player,msg) end
end

local function compare(a,b,track)
    local sum,together,count=0,0,#a.times
    for i=1,count do
        local x,y=a.times[i],b.times[i]
        if x~=999 and y~=999 then
            local delta=math.abs(x-y)
            if delta<=40 then together=together+1 end
            sum=sum+math.max(0,math.min(1,(160-delta)/120))
        end
    end
    local team
    if track.coop then
        team=advance(teamState(track),track,a.times,b.times)
        local s=team.total
        team.rank=s>=2000000 and "SS" or s>=1800000 and "S" or s>=1500000 and "A"
            or s>=1200000 and "B" or s>=900000 and "C" or "D"
    end
    a.times,b.times=nil,nil
    local winner=0
    if a.score~=b.score then winner=a.score>b.score and 1 or 2
    elseif a.combo~=b.combo then winner=a.combo>b.combo and 1 or 2 end
    return {a=a,b=b,winner=not team and winner or 0,team=team,
        sync=math.floor(sum*10000/count+.5),together=together,count=count}
end
local function integer(v,low,high)
    return type(v)=="number" and v>=low and v<=high and math.floor(v)==v
end
local function validTrack(t)
    return type(t)=="table" and integer(t.song,1,999999) and integer(t.diff,0,4)
        and (t.cost==nil or integer(t.cost,0,10))
        and integer(t.count,1,12000) and integer(t.ms,1000,1200000)
        and (t.coop==nil or t.coop==false or (t.coop==true and integer(t.charge,0,t.count-2)
            and integer(t.burst,t.charge+1,t.count-1) and integer(t.stop,t.burst+1,t.count)))
        and integer(t.hash,0,4294967295) and integer(t.lead,4,15)
end
local function closeEnough(p,r)
    return IsValid(p) and p:Alive() and IsValid(r.cab)
        and p:EyePos():DistToSqr(r.cab:WorldSpaceCenter())<=160*160
end
local function command(p,op,rev,data)
    local r=seats[p]
    if not r then return end
    if op=="leave" then return leave(p) end
    if not closeEnough(p,r) then return leave(p) end
    if op=="hello" or r.rev~=rev then return snapshot(r) end
    local side=r.players[1]==p and 1 or 2
    if op=="reset" then return reset(r,"reset") end
    if op=="offer" and side==r.host and r.phase=="lobby" then
        local t=util.JSONToTable(data)
        if not validTrack(t) then return reset(r,"invalid") end
        r.track={song=t.song,diff=t.diff,count=t.count,ms=t.ms,hash=t.hash,lead=t.lead}
        if t.coop then
            r.track.coop=true
            r.track.charge,r.track.burst,r.track.stop=t.charge,t.burst,t.stop
        end
        r.costs={[side]=t.cost or 0}
        r.phase="offer"
        r.deadline=CurTime()+180
        snapshot(r)
    elseif op=="ready" and side~=r.host and r.phase=="offer" then
        local t=util.JSONToTable(data)
        local h=r.track
        if not validTrack(t) or h.song~=t.song or h.diff~=t.diff or h.count~=t.count
            or h.ms~=t.ms or h.hash~=t.hash or (t.coop==true)~=(h.coop==true)
            or (h.coop and (h.charge~=t.charge or h.burst~=t.burst or h.stop~=t.stop))
            then return reset(r,"mismatch") end
        if h.coop then r.live={{},{},team=teamState(h)} end
        r.start=CurTime()+math.max(h.lead,t.lead)
        r.costs[side]=t.cost or 0
        if r.ledger and r.costs[1]+r.costs[2]>0 then r.run=r.ledger.prepare(h) end
        r.phase="playing"
        r.deadline=r.start+h.ms/1000+25
        snapshot(r)
    elseif op=="pulse" and r.phase=="playing" and not r.results[side] then
        pulse(r,side,data)
    elseif op=="finish" and r.phase=="playing" and not r.results[side] then
        if CurTime()<r.start+r.track.ms/1000-3.5 then return reset(r,"invalid") end
        local result=evaluate(data,r.track.count)
        if not result then return reset(r,"invalid") end
        r.results[side]=result
        if r.live then r.live[side]=result.times end
        if r.results[1] and r.results[2] then
            r.result=compare(r.results[1],r.results[2],r.track)
            r.live=nil
            r.phase="result"
            if r.run then
                r.receipts={}
                for i=1,2 do
                    local player=r.players[i]
                    if closeEnough(player,r) then
                        r.receipts[i]=r.ledger.settle(player,r.run,r.track.count,r.costs[i],r.results[i].score)
                    end
                end
            end
            r.deadline=nil
            snapshot(r)
        end
    end
end

local traffic={}
net.Receive(channel,function(bits,p)
    if not seats[p] or bits>289000 then return end
    local op=net.ReadString()
    if op=="leave" then return leave(p) end
    local now=SysTime()
    local bucket=traffic[p]
    if not bucket or now-bucket.time>=1 then
        bucket={time=now,count=0}
        traffic[p]=bucket
    end
    bucket.count=bucket.count+1
    if bucket.count>12 or (op~="finish" and bits>4096) then return end
    local rev=net.ReadUInt(32)
    local size=net.ReadUInt(16)
    if size>36000 or bits~=(#op+1+size)*8+48 then return end
    command(p,op,rev,size>0 and net.ReadData(size) or "")
end)
hook.Add("PlayerDisconnected","GDreamDuoLeave",function(p) traffic[p]=nil leave(p) end)
timer.Create("GDreamDuoWatch",1,0,function()
    for p,r in pairs(seats) do
        if not closeEnough(p,r) then send(p,{phase="close"}) leave(p) end
    end
    for _,r in pairs(rooms) do
        if r.deadline and CurTime()>r.deadline then reset(r,"timeout") end
    end
end)
return {join=join,busy=function(p) return seats[p]~=nil end}
