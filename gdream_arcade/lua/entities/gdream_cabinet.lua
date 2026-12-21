if SERVER then
    AddCSLuaFile()
    AddCSLuaFile("gdream/offline.lua")
    AddCSLuaFile("gdream/offline_tail.lua")
    AddCSLuaFile("gdream/recruit_page.lua")
    AddCSLuaFile("gdream/recruit_logic.lua")
    AddCSLuaFile("gdream/recruit_five.lua")
    AddCSLuaFile("gdream/cl_recruit.lua")
    AddCSLuaFile("gdream/cl_scores.lua")
    AddCSLuaFile("gdream/cl_preferences.lua")
    AddCSLuaFile("gdream/cl_duo.lua")
    if not game.SinglePlayer() then
        for _,ext in ipairs({"mdl","vvd","phy","dx80.vtx","dx90.vtx"}) do
            resource.AddSingleFile("models/gdream/cabinet." .. ext)
            resource.AddSingleFile("models/gdream/duo." .. ext)
        end
        for _,name in ipairs(file.Find("materials/models/gdream/gdream_*.vmt","GAME")) do
            resource.AddSingleFile("materials/models/gdream/" .. name)
        end
        resource.AddSingleFile("materials/entities/gdream_cabinet.png")
        resource.AddSingleFile("materials/entities/gdream_duo.png")
    end
end

ENT.Type = "anim"
ENT.Base = "base_gmodentity"
ENT.PrintName = "GDream"
ENT.Category = "GDream"
ENT.Spawnable = true
ENT.RenderGroup = RENDERGROUP_OPAQUE
local channel = "gdream_arcade_open"

if SERVER then
    util.AddNetworkString(channel)
    local ledger = include("gdream/sv_scores.lua")
    include("gdream/sv_recruit.lua")(ledger)
    local duet = include("gdream/sv_duo.lua")
    function ENT:SpawnFunction(ply, trace, className)
        if not trace.Hit then return end
        local machine = ents.Create(className)
        if not IsValid(machine) then return end
        local pos = trace.HitPos + trace.HitNormal * 2
        machine:SetPos(pos)
        -- StudioMDL rotates the control deck to local +Y.
        machine:SetAngles(Angle(0, (ply:GetPos() - pos):Angle().y - 90, 0))
        machine:Spawn()
        machine:Activate()
        return machine
    end

    function ENT:Initialize()
        self:SetModel(self.Duo and "models/gdream/duo.mdl" or "models/gdream/cabinet.mdl")
        self:PhysicsInit(SOLID_VPHYSICS)
        self:SetMoveType(MOVETYPE_VPHYSICS)
        self:SetSolid(SOLID_VPHYSICS)
        self:SetUseType(SIMPLE_USE)
        local phys = self:GetPhysicsObject()
        if IsValid(phys) then phys:EnableMotion(false) end
    end

    function ENT:Use(ply)
        if not IsValid(ply) or not ply:IsPlayer() then return end
        if self:WorldSpaceCenter():DistToSqr(ply:EyePos()) > 128 * 128 then return end
        if self.Duo then
            local x = self:WorldToLocal(ply:GetEyeTrace().HitPos).x
            if not duet.join(ply,self,x>=0 and 1 or 2,ledger) then return end
        else
            if duet.busy(ply) then return end
        end
        ledger.enter(ply,self)
        net.Start(channel)
        net.WriteEntity(self)
        net.Send(ply)
    end
    return
end

local frame
local perfPanel
local playerPage = include("gdream/offline.lua")
local preferences = include("gdream/cl_preferences.lua")
local attachScores = include("gdream/cl_scores.lua")
local attachRecruit = include("gdream/cl_recruit.lua")
local attachDuo = include("gdream/cl_duo.lua")
-- GMod's DHTML drops Space and symbol keys before DOM keydown/keyup. Poll the
-- engine key state and replay the transitions with the DOM codes the page uses.
local polledKeys = {
    [KEY_SPACE] = "Space",
    [KEY_COMMA] = "Comma",
    [KEY_PERIOD] = "Period",
    [KEY_SLASH] = "Slash",
    [KEY_SEMICOLON] = "Semicolon",
    [KEY_APOSTROPHE] = "Quote",
    [KEY_LBRACKET] = "BracketLeft",
    [KEY_RBRACKET] = "BracketRight",
    [KEY_BACKSLASH] = "Backslash",
    [KEY_MINUS] = "Minus",
    [KEY_EQUAL] = "Equal",
    [KEY_BACKQUOTE] = "Backquote",
    [KEY_PAD_DIVIDE] = "NumpadDivide",
    [KEY_PAD_MULTIPLY] = "NumpadMultiply",
    [KEY_PAD_MINUS] = "NumpadSubtract",
    [KEY_PAD_PLUS] = "NumpadAdd",
    [KEY_PAD_ENTER] = "NumpadEnter",
    [KEY_PAD_DECIMAL] = "NumpadDecimal",
}
local function allowed(path)
    if type(path) ~= "string" or #path > 160 then return false end
    if path == "api/songs/all.5.json" or path == "api/bands/all.1.json" then return true end
    if path=="api/gacha/all.3.json" or path=="api/cards/all.3.json" or path=="api/characters/main.2.json" then return true end
    local detail=path:match("^api/cards/([1-9]%d*)%.json$")
    if detail then return #detail<=7 end
    local gacha=path:match("^api/gacha/([1-9]%d*)%.json$")
    if gacha then return #gacha<=7 end
    local diff = path:match("^api/charts/%d+/([a-z]+)%.json$")
    if diff then return diff == "easy" or diff == "normal" or diff == "hard" or diff == "expert" or diff == "special" end
    if path:match("^api/post/details%?id=%d+$") then return true end
    local hash = path:match("^api/upload/file/(%x+)$")
    if hash then return #hash == 40 end
    local dir, track = path:match("^assets/jp/sound/bgm(%d+)_rip/bgm(%d+)%.mp3$")
    return dir ~= nil and dir == track
end

-- Only the local client fetches song data. No binary payload crosses the game server.
local fiveFiles = {
    ["local/five/opening.webp"]={"materials/gdream/five/opening.webp","materials/gdream/five/opening.png"},
    ["local/five/badge.png"]={"materials/gdream/five/badge.png"},
    ["local/five/spark.png"]={"materials/gdream/five/spark.png"},
    ["local/five/shine.png"]={"materials/gdream/five/shine.png"},
    ["local/five/select.mp3"]={"sound/gdream/select.mp3"},
    ["local/five/pool.mp3"]={"sound/gdream/pool.mp3"},
    ["local/five/result.mp3"]={"sound/gdream/result.mp3"},
    ["local/five/scout.ogg"]={"sound/gdream/scout.ogg"},
    ["local/five/five.ogg"]={"sound/gdream/five.ogg"},
}
local function gameAsset(candidates)
    if type(candidates)~="table" then return nil end
    for _,asset in ipairs(candidates) do
        if file.Exists(asset,"GAME") then return asset end
    end
    return nil
end
local function fiveAsset(path)
    return gameAsset(fiveFiles[path])
end
local function bannerAsset(pool)
    if type(pool)~="string" or not pool:match("^[1-9]%d*$") or #pool>7 then return nil end
    return gameAsset({
        "materials/banners/banner_gacha"..pool..".jpg",
        "materials/banners/banner_gacha"..pool..".webp",
    })
end
-- The optional HD addon overlays source PNGs under materials/gdream/cards_hd.
-- Legacy HD JPEG and the standalone/full ZIP's WebP remain compatible fallbacks.
local function cardAsset(card,variant)
    if type(card)~="string" or not card:match("^%d+$") then return nil end
    if variant~="normal" and variant~="after_training" then return nil end
    local stem=card.."_"..variant
    return gameAsset({
        "materials/gdream/cards_hd/"..stem..".png",
        "materials/gdream/cards_hd/"..stem..".jpg",
        "materials/cards/"..stem..".jpg",
        "materials/cards/"..stem..".webp",
    })
end
local function cardAssetTier(asset)
    if not asset then return "MISSING" end
    if asset:find("materials/gdream/cards_hd/",1,true) then
        return asset:sub(-4)==".png" and "HD source PNG" or "HD full-size JPEG"
    end
    if asset:find("materials/cards/",1,true) then
        return asset:sub(-4)==".jpg" and "base half-size JPEG" or "base WebP"
    end
    return "unknown"
end
local function attachLibrary(panel)
    local sampleNames={}
    -- DHTML:QueueJavascript can call RunJavascript synchronously. Bound both
    -- IPC calls and main-thread work, including files mounted from a GMA.
    local jobs,closed={},false
    local chunkSize=24576
    local function enqueue(job)
        if closed or not IsValid(panel) then return end
        if #jobs>=48 then job.send("",-429) return end
        jobs[#jobs+1]=job
    end
    local function stop()
        closed=true
        for _,job in ipairs(jobs) do if job.handle then job.handle:Close() end end
        jobs={}
    end
    local function pump()
        if #jobs==0 then return end
        if not IsValid(panel) then stop() return end
        local deadline=SysTime()+.00125
        for count=1,10 do
            local job=table.remove(jobs,1)
            if not job then break end
            if job.path and not job.handle then
                job.handle=file.Open(job.path,"rb",job.mount)
                job.left=job.handle and job.handle:Size() or -1
            end
            local errorCode
            if job.left<0 then errorCode=-404
            elseif job.left>24*1024*1024 then errorCode=-413
            elseif job.left>0 then
                local n=math.min(job.left,chunkSize)
                local data
                if job.handle then data=job.handle:Read(n)
                else data=job.data:sub(#job.data-job.left+1,#job.data-job.left+n) end
                if not data or #data~=n then errorCode=-500
                else
                    job.left=job.left-n
                    job.send(util.Base64Encode(data,true),job.left==0 and not job.nextPart and 1 or 0)
                end
            else
                job.send("",1)
            end
            if errorCode or job.left==0 then
                if job.handle then job.handle:Close() end
                if errorCode then job.send("",errorCode)
                elseif job.nextPart then job.nextPart() end
            else
                jobs[#jobs+1]=job
            end
            if SysTime()>=deadline then break end
        end
    end
    panel:AddFunction("gdream", "request", function(id, path, wantImage)
        if closed or not IsValid(panel) then return end
        if type(id) ~= "number" or id < 1 or id > 10000000 or id ~= math.floor(id) then return end
        local function send(chunk, state)
            if closed or not IsValid(panel) then return end
            panel:QueueJavascript(string.format("window.gdreamReceive(%d,'%s',%d)", id, chunk, state))
        end
        if type(path) ~= "string" then send("", -403) return end
        local function deliver(data,nextPart)
            if not data then send("",-404) return end
            enqueue({data=data,left=#data,send=send,nextPart=nextPart})
        end
        -- Only expose numbered entries from this client's own hitsound directory.
        local directory="gdream/hitsounds/"
        if path=="local/hitsounds" then
            file.CreateDir("gdream/hitsounds")
            sampleNames={}
            local files=file.Find(directory.."*","DATA","nameasc")
            for _,name in ipairs(files or {}) do
                local ext=name:lower():match("%.([a-z0-9]+)$")
                if (ext=="wav" or ext=="ogg" or ext=="mp3") and not name:find("[/\\:%c]") then
                    sampleNames[#sampleNames+1]=name
                    if #sampleNames>=256 then break end
                end
            end
            return deliver(#sampleNames==0 and "[]" or util.TableToJSON(sampleNames))
        end
        local index=path:match("^local/hitsounds/([1-9]%d?%d?)$")
        if index then
            local name=sampleNames[tonumber(index)]
            if not name then send("",-404) return end
            local size=file.Size(directory..name,"DATA")
            if not size or size<=0 or size>4194304 then send("",-413) return end
            return enqueue({path=directory..name,mount="DATA",send=send})
        end
        -- Lua patterns have no alternation; match the two suffixes separately.
        local card,variant=path:match("^local/cards/(%d+)_(normal)%.webp$")
        if not card then card,variant=path:match("^local/cards/(%d+)_(after_training)%.webp$") end
        local small,smallVariant=path:match("^local/thumbs/(%d+)_(normal)%.webp$")
        if not small then small,smallVariant=path:match("^local/thumbs/(%d+)_(after_training)%.webp$") end
        local asset=fiveAsset(path)
        local pool=path:match("^local/banners/banner_gacha([1-9]%d*)%.webp$")
        if pool and #pool<=7 then
            asset=bannerAsset(pool)
            if not asset or file.Size(asset,"GAME")>4194304 then send("",-404) return end
        end
        local speech=path:match("^local/voice/([1-9]%d*)$")
        if speech and #speech<=7 then
            local base="sound/gdream/voice/"..speech
            for _,ext in ipairs({".ogg",".mp3",".wav"}) do
                if file.Exists(base..ext,"GAME") then asset=base..ext break end
            end
            if not asset or file.Size(asset,"GAME")>2097152 then send("",-404) return end
        end
        if card then
            if #card>9 then send("",-403) return end
            asset=cardAsset(card,variant)
            if not asset then send("",-404) return end
        end
        if small then
            if #small>9 then send("",-403) return end
            local base="materials/cards/"..small.."_"..smallVariant
            asset=gameAsset({base..".jpg",base..".webp"}) or cardAsset(small,smallVariant)
            if not asset then send("",-404) return end
        end
        if asset then
            if wantImage==true and asset:sub(1,10)=="materials/" then
                -- Every candidate above is built from constants and decimal IDs.
                panel:QueueJavascript(string.format("window.gdreamAsset(%d,%q)",id,asset))
                return
            end
            return enqueue({path=asset,mount="GAME",send=send})
        end
        -- Only numbered official MP3s may use bounded audition ranges.
        local song, firstByte, lastByte = path:match("^(assets/jp/sound/bgm%d+_rip/bgm%d+%.mp3)%?preview=(%d+)%-(%d+)$")
        if song then
            firstByte,lastByte=tonumber(firstByte),tonumber(lastByte)
            if firstByte>lastByte or lastByte>=1310720 then send("",-416) return end
            path=song
        end
        if not allowed(path) then send("", -403) return end
        local url = "https://bestdori.com/" .. path
        local media = path:match("^assets/") or path:match("^api/upload/")
        local limit = 24 * 1024 * 1024
        local function download(offset)
            if closed or not IsValid(panel) then return end
            local headers = {}
            if media then headers.Range = "bytes=" .. offset .. "-" .. (lastByte or offset + 1048575) end
            http.Fetch(url, function(body, size, responseHeaders, code)
                if closed or not IsValid(panel) then return end
                if code ~= 200 and code ~= 206 then send("", -code) return end
                if size == 0 or offset + size > limit then send("", -413) return end
                local more = false
                if code == 206 then
                    local range = ""
                    for key, value in pairs(responseHeaders) do
                        if string.lower(key) == "content-range" then range = value end
                    end
                    local first, last, total = range:match("bytes (%d+)%-(%d+)/(%d+)")
                    if tonumber(first) ~= offset or tonumber(last) ~= offset + size - 1
                        or not total or tonumber(total) > limit or tonumber(total) < offset + size then
                        send("", -416) return
                    end
                    more = not song and offset + size < tonumber(total)
                elseif offset > 0 then
                    send("", -416) return
                end
                if song and size>lastByte-offset+1 then body=body:sub(1,lastByte-offset+1) end
                deliver(body,more and function() download(offset + size) end or nil)
            end, function() send("", -503) end, headers)
        end
        download(firstByte or 0)
    end)
    return pump,stop
end
function ENT:Draw()
    self:DrawModel()
    local ply = LocalPlayer()
    if ply:GetEyeTrace().Entity ~= self or ply:EyePos():DistToSqr(self:WorldSpaceCenter()) > 128 * 128 then return end
    local side = self:WorldToLocal(ply:GetEyeTrace().HitPos).x >= 0 and 1 or 2
    local pos = self:LocalToWorld(Vector(self.Duo and (side==1 and 24 or -24) or 0, 8, 47))
    local angle = self:GetAngles()
    angle:RotateAroundAxis(angle:Up(), 180)
    angle:RotateAroundAxis(angle:Forward(), 90)
    cam.Start3D2D(pos, angle, 0.055)
        draw.RoundedBox(8, -110, -20, 220, 40, Color(14, 14, 32, 240))
        local prompt = self.Duo and (self:GetNWBool("seat"..side) and "BUSY" or "P"..side) or "PLAY"
        draw.SimpleText("[ " .. string.upper(input.LookupBinding("+use") or "E") .. " ]   "..prompt, "DermaLarge", 0, 0, Color(195,255,77), TEXT_ALIGN_CENTER, TEXT_ALIGN_CENTER)
    cam.End3D2D()
end

-- Optional physical DHTML size cap. A smaller canvas alone does not reduce
-- the size of the OSR texture passed back to Source. Never change the player's
-- video settings, throttle input, or hide DHTML (hidden panels stop Think).
local cefHeight=CreateClientConVar("gdream_cef_height","0",true,false,
    "0: native DHTML; 540-2160: cap the keyboard playfield and reveal viewport height.",0,2160)

local function attachViewport(owner,panel)
    local mode,transform,cap,failed
    local previousPress=owner.OnMousePressed
    local function resize(nextMode)
        mode=nextMode
        cap=cefHeight:GetInt()
        local top=mode=="show" and 0 or 42
        local width,height=owner:GetWide(),owner:GetTall()-top
        local target=math.max(540,cap)
        if failed or not mode or cap==0 or height<=target then
            if transform then
                transform=nil
                panel:SetPaintedManually(false)
                panel:SetMouseInputEnabled(true)
                panel:Dock(FILL)
                owner:InvalidateLayout(true)
                panel:RequestFocus()
            end
            return
        end
        local scaled=math.max(1,math.floor(width*target/height+.5))
        panel:Dock(NODOCK)
        panel:SetPos(0,0)
        panel:SetSize(scaled,target)
        panel:SetMouseInputEnabled(false)
        panel:SetPaintedManually(true)
        transform=Matrix()
        transform:Translate(Vector(0,top,0))
        transform:Scale(Vector(width/scaled,height/target,1))
        panel:RequestFocus()
    end
    owner.OnMousePressed=function(self,key)
        if not transform then return previousPress(self,key) end
        -- Only a show has clickable targets in scaled mode; the viewer,
        -- pause dialog, results, settings and mouse gameplay stay native.
        if mode~="show" or key~=MOUSE_LEFT or not IsValid(panel) then return end
        local x,y=self:CursorPos()
        panel:RequestFocus()
        panel:QueueJavascript(string.format(
            "window.gdreamShowClick&&window.gdreamShowClick(%d,%d,%d,%d)",x,y,self:GetWide(),self:GetTall()))
    end
    local function paint()
        if not transform or not IsValid(panel) then return end
        cam.PushModelMatrix(transform)
        local ok,err=pcall(panel.PaintManual,panel,true)
        cam.PopModelMatrix()
        if not ok then
            failed=true
            resize(nil)
            print("[GDream] Restored native DHTML: "..tostring(err))
        end
    end
    local samples,cursor,last={},1,nil
    local function tick(changed)
        if mode and (changed or cap~=cefHeight:GetInt()) then resize(mode) end
        local now=SysTime()
        if last then
            samples[cursor]=(now-last)*1000
            cursor=cursor%240+1
        end
        last=now
    end
    panel.gdreamStats=function()
        if #samples==0 then return end
        local sorted,elapsed,slow={},0,0
        for i,t in ipairs(samples) do
            sorted[i]=t
            elapsed=elapsed+t
            if t>25 then slow=slow+1 end
        end
        table.sort(sorted)
        print(string.format("[GDream perf] VGUI n=%d avg=%.1fms p95=%.1fms >25ms=%d DHTML=%dx%d screen=%dx%d scaled=%s",
            #samples,elapsed/#samples,sorted[math.ceil(#samples*.95)],slow,
            panel:GetWide(),panel:GetTall(),owner:GetWide(),owner:GetTall(),tostring(transform~=nil)))
    end
    return resize,paint,tick
end

-- In touch mode take the emulated left button before DHTML focus/click
-- handling. Only this playfield has a capture layer, never a menu or dialog.
local function attachStageInput(owner,panel,dual)
    local pad=vgui.Create("DPanel",owner)
    pad:SetVisible(false)
    pad:SetKeyboardInputEnabled(false)
    pad:SetMouseInputEnabled(true)
    pad:SetZPos(10)
    pad.Paint=function() end
    local pause=vgui.Create("DButton",owner)
    pause:SetSize(96,34)
    pause:SetText("Ⅱ  暂停")
    pause:SetKeyboardInputEnabled(false)
    pause:SetVisible(false)
    local id,enabled,held,lastX,lastY
    local presses,releases=0,0
    panel.gdreamTouchStats=function()
        print(string.format("[GDream input] VGUI presses=%d releases=%d active=%s",presses,releases,tostring(enabled==true)))
    end
    local function layout()
        pad:SetPos(0,42)
        pad:SetSize(owner:GetWide(),owner:GetTall()-42)
        pause:SetPos(owner:GetWide()-212,4)
    end
    layout()
    local function send(phase,x,y)
        if not IsValid(panel) then return end
        lastX,lastY=x,y
        panel:QueueJavascript(string.format(
            "window.gdreamStageTouch&&window.gdreamStageTouch(%d,%d,%d,%d,%d,%d)",
            id,phase,x,y,pad:GetWide(),pad:GetTall()))
    end
    function pad:OnMousePressed(key)
        if not enabled or held or key~=MOUSE_LEFT then return end
        presses=presses+1
        held=true
        self:MouseCapture(true)
        send(1,self:CursorPos())
    end
    pad.OnMouseDoublePressed=pad.OnMousePressed
    function pad:OnCursorMoved(x,y)
        if held and (x~=lastX or y~=lastY) then send(2,x,y) end
    end
    function pad:OnMouseReleased(key)
        if not held or key~=MOUSE_LEFT then return end
        releases=releases+1
        held=false
        self:MouseCapture(false)
        send(0,self:CursorPos())
    end
    function pause:DoClick()
        if not dual and id and IsValid(panel) then
            panel:QueueJavascript(string.format("window.gdreamStagePause&&window.gdreamStagePause(%d)",id))
        end
    end
    local function update(active,touch,serial)
        if type(serial)~="number" or serial<1 or serial>2147483647 or serial~=math.floor(serial) then return end
        if held then held=false;pad:MouseCapture(false) end
        id=serial
        enabled=active==true and touch==true
        pad:SetVisible(enabled)
        pause:SetVisible(active==true and not dual)
    end
    return update,layout
end

local function openPlayer(cabinet, diagnostic)
    if IsValid(frame) then
        if not diagnostic and cabinet.Duo then attachDuo.leave(nil) end
        if diagnostic then print("[GDream] Close the player with F8 and run gdream_check again.") end
        return
    end
    frame = vgui.Create("DFrame")
    frame:SetSize(ScrW(), ScrH())
    frame:Center()
    frame:SetTitle("")
    frame:SetDraggable(false)
    frame:ShowCloseButton(false)
    frame:DockPadding(0, 42, 0, 0)
    frame:MakePopup()
    local paintViewport
    frame.Paint = function(_, w, h)
        surface.SetDrawColor(14,14,28)
        surface.DrawRect(0,0,w,h)
        draw.SimpleText("GDream", "DermaDefaultBold", 14,21,Color(195,255,77),TEXT_ALIGN_LEFT,TEXT_ALIGN_CENTER)
        paintViewport()
    end
    local browser = vgui.Create("DHTML",frame)
    browser:Dock(FILL)
    browser:SetAllowLua(false)
    browser:SetKeyboardInputEnabled(true)
    local resizeViewport,tickViewport
    resizeViewport,paintViewport,tickViewport=attachViewport(frame,browser)
    local bridgeReady,keyDown,closeButton,pump,stop
    local dual = not diagnostic and cabinet.Duo
    local updateStage,layoutStage=attachStageInput(frame,browser,dual)
    if dual then
        frame.OnRemove = function() attachDuo.leave(browser) end
    end
    local html,bindPrefs=playerPage,nil
    if not diagnostic then html,bindPrefs=preferences(playerPage) end
    browser.OnDocumentReady = function(panel)
        if bindPrefs then bindPrefs(panel) end
        bridgeReady = true
        perfPanel=panel
        if stop then stop() end
        pump,stop=attachLibrary(panel)
        panel:AddFunction("gdream","perf",function(raw)
            if type(raw)=="string" and #raw<=2048 then print("[GDream perf] "..raw) end
        end)
        -- Only the local reveal/viewer can borrow the title strip. F8 still works.
        panel:AddFunction("gdream", "stage", function(keys,active,touch,serial)
            if type(keys)~="boolean" or not IsValid(panel) then return end
            resizeViewport(keys and "keys" or nil)
            updateStage(active,touch,serial)
        end)
        panel:AddFunction("gdream", "immersive", function(active,show)
            if type(active) ~= "boolean" or not IsValid(panel) or not IsValid(closeButton) then return end
            local owner = panel:GetParent()
            if not IsValid(owner) then return end
            closeButton:SetVisible(not active)
            owner:DockPadding(0, active and 0 or 42, 0, 0)
            resizeViewport(active and show==true and "show" or nil)
            owner:InvalidateLayout(true)
        end)
        if not diagnostic then
            attachScores(panel,dual)
            attachRecruit(panel)
            if dual then attachDuo.bind(panel) end
            return
        end
        print("[GDream] DHTML ready")
        panel:AddFunction("gdream", "result", function(name, ok, count)
            if name ~= "WebAudio" and name ~= "Chart" and name ~= "Catalog" then return end
            print("[GDream] " .. name .. (ok and " OK " or " FAIL ") .. tostring(tonumber(count) or ""))
        end)
        panel:QueueJavascript([[
          (function(){
            try {
              var Audio=window.OfflineAudioContext||window.webkitOfflineAudioContext;
              var sample=new StrikeSounds(new Audio(1,4800,48000)).clips.tap;
              gdream.result("WebAudio",sample.duration>0,sample.length);
            } catch(e){gdream.result("WebAudio",false,0)}
            try {
              var test=parseChart([{type:"BPM",beat:0,bpm:120},{type:"Single",beat:1,lane:0}]);
              gdream.result("Chart",test.notes.length>0,test.notes.length);
            } catch(e){gdream.result("Chart",false,0)}
            var attempts=0;
            var check=setInterval(function(){
              var count=typeof songs==="undefined"?0:songs.filter(function(s){return typeof s.id==="number"&&s.id>0}).length;
              if(count || ++attempts>=130){
                clearInterval(check);
                gdream.result("Catalog",count>0,count);
              }
            },500);
          })();
        ]])
    end
    local previousOnRemove=frame.OnRemove
    frame.OnRemove=function(self)
        if stop then stop() end
        if perfPanel==browser then perfPanel=nil end
        if previousOnRemove then previousOnRemove(self) end
    end
    browser:SetHTML(html)
    browser:RequestFocus()
    local function button(x,w,title,action)
        local btn=vgui.Create("DButton",frame)
        btn:SetPos(x,6)
        btn:SetSize(w,30)
        btn:SetText(title)
        btn.DoClick=action
        return btn
    end
    closeButton = button(ScrW()-108,100,"关闭  F8",function() frame:Close() end)
    frame.Think=function(self)
        if (not diagnostic and (not IsValid(cabinet) or not LocalPlayer():Alive())) or input.IsKeyDown(KEY_F8) then
            self:Close()
            return
        end
        if not bridgeReady or not IsValid(browser) then return end
        local changed=self:GetWide()~=ScrW() or self:GetTall()~=ScrH()
        if changed then
            self:SetSize(ScrW(),ScrH())
            self:Center()
            closeButton:SetPos(ScrW()-108,6)
            layoutStage()
        end
        tickViewport(changed)
        if not keyDown then
            keyDown={}
            for key in pairs(polledKeys) do keyDown[key]=input.IsKeyDown(key) end
            return
        end
        local shift=input.IsKeyDown(KEY_LSHIFT) or input.IsKeyDown(KEY_RSHIFT)
        for key,code in pairs(polledKeys) do
            local down=input.IsKeyDown(key)
            if down~=keyDown[key] then
                keyDown[key]=down
                browser:QueueJavascript(string.format(
                    "window.gdreamKey&&window.gdreamKey('%s',%s,%s)",
                    code,down and "true" or "false",shift and "true" or "false"))
            end
        end
        if pump then pump() end
    end
end

concommand.Add("gdream_perf",function()
    if not IsValid(perfPanel) then
        print("[GDream perf] Open the player and start a song first.")
        return
    end
    if perfPanel.gdreamTouchStats then perfPanel.gdreamTouchStats() end
    if perfPanel.gdreamStats then perfPanel.gdreamStats() end
    perfPanel:QueueJavascript("window.gdreamPerfReport&&window.gdreamPerfReport()")
end)

net.Receive(channel, function()
    local cabinet = net.ReadEntity()
    if IsValid(cabinet) then openPlayer(cabinet, false) end
end)

concommand.Add("gdream_check", function()
    local model = "models/gdream/cabinet.mdl"
    print("[GDream] Model " .. (util.IsValidModel(model) and "OK" or "FAIL"))
    print("[GDream] Entity " .. (scripted_ents.GetStored("gdream_cabinet") and "OK" or "FAIL"))
    print("[GDream] Ranking channel " .. (util.NetworkStringToID("gdream_scores_v1") ~= 0 and "OK" or "FAIL"))
    local normalArt=cardAsset("1","normal")
    local trainedArt=cardAsset("3","after_training")
    local art=normalArt and trainedArt
    print("[GDream] Card art " .. (art and "OK" or "FAIL"))
    print("[GDream] Normal card source: "..cardAssetTier(normalArt).." "..tostring(normalArt or "MISSING")..
        " ("..tostring(normalArt and file.Size(normalArt,"GAME") or 0).." bytes)")
    print("[GDream] Trained card source: "..cardAssetTier(trainedArt).." "..tostring(trainedArt or "MISSING")..
        " ("..tostring(trainedArt and file.Size(trainedArt,"GAME") or 0).." bytes)")
    local cardData=normalArt and file.Read(normalArt,"GAME")
    print("[GDream] Card read " .. (cardData and #cardData or "FAIL"))
    local banner=bannerAsset("1762")
    print("[GDream] Pool banner " .. (banner and "OK" or "FAIL"))
    local opening=fiveAsset("local/five/opening.webp")
    print("[GDream] Five-star frames " .. (opening and "OK" or "FAIL"))
    openPlayer(nil, true)
end)
