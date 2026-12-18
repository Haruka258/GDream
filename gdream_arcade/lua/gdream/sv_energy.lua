-- Only these five integer ConVars are editable from the cabinet.
local fields = {
    cap={10,1,1000,"Maximum stored stamina"},
    minutes={30,1,1440,"Minutes per stamina point"},
    rate={10,1,10000,"Stars per stamina point"},
    max_cost={3,0,10,"Maximum spend per song (0 disables spending)"},
    min_accuracy={0,0,100,"Minimum accuracy percent to earn stars"}
}
for key,f in pairs(fields) do
    f.cv=CreateConVar("gdream_energy_"..key,tostring(f[1]),FCVAR_ARCHIVE,f[4],f[2],f[3])
end
local function rules()
    local result={}
    for key,f in pairs(fields) do result[key]=math.Clamp(f.cv:GetInt(),f[2],f[3]) end
    return result
end
local function admin(ply)
    return ply:IsSuperAdmin() or ply:IsListenServerHost()
end
local function change(ply,raw)
    if not admin(ply) then return false end
    local values=util.JSONToTable(raw)
    if type(values)~="table" then return false end
    for key,f in pairs(fields) do
        local n=values[key]
        if type(n)~="number" or n~=math.floor(n) or n<f[2] or n>f[3] then return false end
    end
    for key,f in pairs(fields) do f.cv:SetInt(values[key]) end
    return true
end
local ready = sql.Query([[CREATE TABLE IF NOT EXISTS gdream_wallet_v1 (
    steam TEXT PRIMARY KEY,
    energy INTEGER NOT NULL CHECK(energy>=0),
    stars INTEGER NOT NULL CHECK(stars>=0),
    anchor INTEGER NOT NULL
)]]) ~= false

-- The caller consumes the round ID before settlement. Both balances change
-- in one statement, synchronously on the server, never from a balance packet.
local function balance(ply, cost, score, locked)
    local current=rules()
    local config=locked or current
    local cap, interval, rate = config.cap, config.minutes*60, config.rate
    local steam = ply:SteamID64()
    if not steam or not steam:match("^%d+$") or steam=="0" or ply:IsBot() then return {error="identity"} end
    if not ready then return {error="db"} end
    local id = sql.SQLStr(steam)
    local rows = sql.Query("SELECT energy,stars,anchor FROM gdream_wallet_v1 WHERE steam="..id)
    if rows == false then return {error="db"} end
    local row = rows and rows[1]
    local now = os.time()
    local energy, stars, anchor = cap, 0, now
    if row then
        stars = tonumber(row.stars)
        anchor = math.min(now, tonumber(row.anchor))
        local ticks = math.floor((now-anchor)/interval)
        local previous=tonumber(row.energy)
        energy = math.max(previous,math.min(cap,previous+ticks))
        anchor = energy>=cap and now or anchor+ticks*interval
    end
    local spent, reason = 0, nil
    if cost and cost>0 then
        if cost>config.max_cost or cost~=math.floor(cost) then reason="limit"
        elseif not score then reason="chart"
        elseif score<=0 then reason="miss"
        elseif score<config.min_accuracy*10000 then reason="minimum"
        elseif energy<cost then reason="low"
        else spent=cost end
    end
    energy, stars = energy-spent, stars+spent*rate
    if spent>0 then
        local statement=string.format("INSERT OR REPLACE INTO gdream_wallet_v1(steam,energy,stars,anchor) VALUES(%s,%d,%d,%d)",
            id,energy,stars,anchor)
        if sql.Query(statement)==false then return {error="db"} end
    end
    if locked then
        local snapshot=balance(ply)
        snapshot.spent,snapshot.earned,snapshot.reason=spent,spent*rate,reason
        snapshot.threshold=config.min_accuracy
        return snapshot
    end
    current.energy,current.stars,current.interval=energy,stars,interval
    current.wait=energy>=cap and 0 or anchor+interval-now
    current.admin=admin(ply)
    return current
end
return {rules=rules,change=change,balance=balance}
