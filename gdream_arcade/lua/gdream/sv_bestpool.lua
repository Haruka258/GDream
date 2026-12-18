-- Only the server reads draw weights. Store a normalized regional snapshot
-- alongside the rules so a broken upstream cannot change a live pool.
local function int(n,lo,hi)
    return type(n)=="number" and n==math.floor(n) and n>=lo and n<=hi
end
local function parse(json,r)
    local raw=util.JSONToTable(json,true)
    local slot=r.region+1
    local details,rates=raw.details[slot],raw.rates[slot]
    assert(type(details)=="table" and type(rates)=="table")
    local name=raw.gachaName[slot] or raw.gachaName[1] or "Bestdori"
    assert(type(name)=="string" and #name<=512)
    local snap={id=r.gacha,region=r.region,name=name,entries={},rates={}}
    local sums={0,0,0,0}
    local seen={}
    for key,item in pairs(details) do
        local id,s,w=tonumber(key),item.rarityIndex,item.weight
        assert(int(id,1,9999999) and not seen[id] and int(s,2,5) and int(w,0,100000000))
        seen[id]=true
        if w>0 then
            sums[s-1]=sums[s-1]+w
            table.insert(snap.entries,{id,s,w,item.pickup==true and 1 or 0})
        end
    end
    assert(#snap.entries>0 and #snap.entries<=10000)
    local total=0
    for i=1,4 do
        local row=rates[i+1] or rates[tostring(i+1)]
        local rate=row and row.rate or 0
        assert(type(rate)=="number" and rate>=0 and rate<=100)
        assert((row and row.weightTotal or 0)==sums[i] and (rate==0 or sums[i]>0))
        snap.rates[i]=rate
        total=total+rate
    end
    assert(math.abs(total-100)<.000001)
    table.sort(snap.entries,function(a,b)
        if a[2]~=b[2] then return a[2]>b[2] end
        if a[4]~=b[4] then return a[4]>b[4] end
        return a[1]<b[1]
    end)
    return snap
end

local function build(snap,r)
    assert(snap and snap.id==r.gacha and snap.region==r.region)
    local rates=r.native==1 and snap.rates or
        {math.floor((100-r.p5-r.p4-r.p3)*100+.5)/100,r.p3,r.p4,r.p5}
    local buckets={{},{},{},{}}
    local sums={0,0,0,0}
    local up,highest=0,0
    local index={}
    for _,x in ipairs(snap.entries) do
        local i=x[2]-1
        local w=x[3]*(x[4]==1 and r.up or 100)
        if x[4]==1 then up=up+1 end
        sums[i]=sums[i]+w
        local card={id=x[1],star=x[2],up=x[4]==1,weight=w}
        table.insert(buckets[i],card)
        index[x[1]]=card
        highest=math.max(highest,x[2])
    end
    for i=1,4 do if rates[i]>0 and sums[i]==0 then return nil,"missing" end end
    if r.floor>highest then return nil,"missing" end
    local meta={name=snap.name,rates=rates,up=up,count=#snap.entries,five=sums[4]>0}
    local function pick(min)
        local sum,first=0,nil
        for i=min-1,4 do
            if sums[i]>0 and not first then first=i end
            sum=sum+rates[i]
        end
        local p=math.random()*sum
        local tier=first
        for i=4,min-1,-1 do
            p=p-rates[i]
            if p<0 then tier=i break end
        end
        local target=math.random()*sums[tier]
        for _,card in ipairs(buckets[tier]) do
            target=target-card.weight
            if target<0 then return card end
        end
        error("Invalid draw weight")
    end
    return {meta=meta,pick=pick,index=index,entries=snap.entries,sums=sums}
end

local busy=false
local function fetch(r,done)
    if busy then return done(nil,"busy") end
    busy=true
    local finished=false
    local function finish(snap,err)
        if finished then return end
        finished,busy=true,false
        done(snap,err)
    end
    timer.Simple(25,function() finish(nil,"network") end)
    http.Fetch("https://bestdori.com/api/gacha/"..r.gacha..".json",function(body,_,headers,status)
        if finished then return end
        if status~=200 or #body>4194304 then return finish(nil,"network") end
        local ok,snap=pcall(parse,body,r)
        if not ok then return finish(nil,"unsupported") end
        finish(snap)
    end,function() finish(nil,"network") end)
end

-- Keep the full collection on the server. Only a page of owned cards or
-- the current pool (including base per-card odds) is sent with a request.
local function page(best,pool,req)
    if not int(req.page,1,1000000) or not int(req.star,0,5) then return end
    local list={}
    local function add(id,s)
        if req.star~=0 and req.star~=s then return end
        local owned=best["b"..id]
        local card=pool and pool.index[id]
        local item={id=id,star=s,n=owned and owned[2] or 0}
        if card then
            item.up=card.up
            item.chance=pool.meta.rates[s-1]*card.weight/pool.sums[s-1]
        end
        list[#list+1]=item
    end
    if req.current==true then
        if pool then for _,x in ipairs(pool.entries) do add(x[1],x[2]) end end
    else
        for k,v in pairs(best) do add(tonumber(k:sub(2)),v[1]) end
        table.sort(list,function(a,b) return a.id>b.id end)
    end
    local items={}
    for i=(req.page-1)*24+1,math.min(#list,req.page*24) do items[#items+1]=list[i] end
    return {items=items,count=#list}
end
return {fetch=fetch,build=build,page=page}
