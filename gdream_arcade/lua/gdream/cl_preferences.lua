-- Client-only preferences. The page cannot choose a filename or another player.
local root="gdream/settings"
local limit=16384
local ranges={volume={0,100},menuVolume={0,100},sfx={0,100},offset={-3000,3000},travel={.4,4}}
local function valid(raw)
    if type(raw)~="string" or #raw>limit then return false end
    local ok,t=pcall(util.JSONToTable,raw)
    if not ok or type(t)~="table" or type(t.keys)~="table" or #t.keys~=7
        or type(t.windows)~="table" or #t.windows~=5 then return false end
    local seen={}
    for i=1,7 do
        local key=t.keys[i]
        if type(key)~="string" or #key>48 or not key:match("^[%w_]+$") or seen[key] then return false end
        seen[key]=true
    end
    local previous=0
    for i=1,5 do
        local n=t.windows[i]
        if type(n)~="number" or n~=math.floor(n) or n<=previous or n>500 then return false end
        previous=n
    end
    for k,bounds in pairs(ranges) do
        local n=t[k]
        if type(n)~="number" or n~=n or n<bounds[1] or n>bounds[2] then return false end
    end
    for _,k in ipairs({"post","audio","chart"}) do if type(t[k])~="string" then return false end end
    return (t.control=="keyboard" or t.control=="mouse" or t.control=="touch")
        and (t.source=="official" or t.source=="post" or t.source=="custom")
        and (t.flick=="tap" or t.flick=="shift")
        and (t.adjacent==nil or type(t.adjacent)=="boolean")
        and type(t.sfxEnabled)=="boolean" and type(t.infiniteLife)=="boolean"
end

local function read(path)
    local size=file.Size(path,"DATA")
    if not size or size<=0 or size>limit then return end
    local raw=file.Read(path,"DATA")
    if valid(raw) then return raw end
end

return function(page)
    local ply=LocalPlayer()
    local id=IsValid(ply) and ply:SteamID64()
    local path,backup,raw
    if type(id)=="string" and id:match("^%d+$") and id~="0" then
        local stem=root.."/"..id
        path,backup=stem..".json",stem.."_previous.json"
        raw=read(path) or read(backup)
    end
    -- Supply saved data before app.js starts, without interpolating JS or HTML.
    local encoded=raw and util.Base64Encode(raw,true) or ""
    page=page:gsub("<head>",'<head data-gdream-prefs="'..encoded..'">',1)
    local function save(value)
        if not path or not valid(value) then return false end
        file.CreateDir("gdream")
        file.CreateDir(root)
        local old=read(path)
        if old==value then return true end
        if old then
            file.Write(backup,old)
            if read(backup)~=old then return false end
        end
        file.Write(path,value)
        return read(path)==value
    end
    local function bind(panel)
        panel:AddFunction("gdream","savePrefs",function(value)
            if not IsValid(panel) then return end
            local ok,saved=pcall(save,value)
            if not ok or not saved then
                panel:QueueJavascript("window.gdreamPrefsFailed&&window.gdreamPrefsFailed()")
            end
        end)
        panel:QueueJavascript("window.gdreamPrefsReady&&window.gdreamPrefsReady()")
    end
    return page,bind
end

