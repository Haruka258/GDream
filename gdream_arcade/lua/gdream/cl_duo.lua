local channel="gdream_duo_v1"
local active
local function send(op,rev,data)
    net.Start(channel)
    net.WriteString(op)
    net.WriteUInt(rev,32)
    net.WriteUInt(#data,16)
    if #data>0 then net.WriteData(data,#data) end
    net.SendToServer()
end
net.Receive(channel,function()
    local packet=net.ReadString()
    if not IsValid(active) then return end
    local state=util.JSONToTable(packet)
    if not state then return end
    if state.phase=="close" then active:GetParent():Close() return end
    local delay=state.start and (state.start-CurTime()) or 0
    active:QueueJavascript(string.format("window.gdreamDuo('%s',%f)",util.Base64Encode(packet,true),delay))
end)

local function bind(panel)
    active=panel
    panel:AddFunction("gdream","duo",function(op,rev,data)
        if active~=panel or not IsValid(panel) then return end
        if not isstring(data) or #data>36000 or not isnumber(rev) then return end
        if op=="offer" or op=="ready" or op=="finish" or op=="reset" or op=="pulse" then send(op,rev,data) end
    end)
    send("hello",0,"")
end
local function leave(panel)
    if active==panel or not IsValid(active) then
        active=nil
        send("leave",0,"")
    end
end
return {bind=bind,leave=leave}
