local channel="gdream_recruit_v1"
local active
net.Receive(channel,function()
    local id,data=net.ReadUInt(32),net.ReadString()
    if not IsValid(active) or #data>16000 then return end
    active:QueueJavascript(string.format("window.gdreamRecruitReply(%d,'%s')",id,util.Base64Encode(data,true)))
end)
return function(panel)
    active=panel
    panel:AddFunction("gdream","recruit",function(id,raw)
        if not IsValid(panel) or panel~=active or type(raw)~="string" or #raw>2048 then return end
        if type(id)~="number" or id<1 or id>4294967295 or id~=math.floor(id) then return end
        net.Start(channel)
        net.WriteUInt(id,32)
        net.WriteString(raw)
        net.SendToServer()
    end)
    panel:QueueJavascript("window.gdreamRecruitReady()")
end
