local channel = "gdream_scores_v1"
local active
net.Receive(channel,function()
    local id, json = net.ReadUInt(32), net.ReadString()
    if not IsValid(active) or #json > 12000 then return end
    -- Keep nicknames as data even when they contain JS punctuation.
    active:QueueJavascript(string.format("window.gdreamBoardReply(%d,'%s')",id,util.Base64Encode(json,true)))
end)

return function(panel,dual)
    active = panel
    panel:AddFunction("gdream","board",function(action,id,kind,song,diff,practice,trace,cost,inputs,strict)
        if not IsValid(panel) or active ~= panel then return end
        if type(id) ~= "number" or id < 1 or id > 4294967295 then return end
        if action == 3 then
            net.Start(channel)
            net.WriteUInt(3,2)
            net.WriteUInt(0,32)
            if type(trace)=="string" and #trace>0 and #trace<256 then net.WriteString(trace) end
        elseif action == 2 then
            if type(trace) ~= "string" or #trace < 1 or #trace > 12000 then return end
            net.Start(channel)
            net.WriteUInt(2,2)
            net.WriteUInt(id,32)
            net.WriteUInt(#trace,14)
            net.WriteData(trace,#trace)
            if isnumber(inputs) and inputs>=1 and inputs<=7 and inputs==math.floor(inputs) then
                net.WriteUInt(inputs,3)
            end
        elseif action == 0 or action == 1 then
            if not isnumber(kind) or not isnumber(song) or not isnumber(diff) then return end
            net.Start(channel)
            net.WriteUInt(action,2)
            net.WriteUInt(id,32)
            net.WriteUInt(kind,2)
            net.WriteUInt(song,32)
            net.WriteUInt(diff,3)
            net.WriteBool(practice == true)
            if action==1 then
                net.WriteUInt(math.Clamp(math.floor(tonumber(cost) or 0),0,10),4)
                if strict==true then net.WriteBool(true) end
            end
        else return end
        net.SendToServer()
    end)
    panel:QueueJavascript(dual and "window.gdreamEnergyReady()" or "window.gdreamBoardReady();window.gdreamEnergyReady()")
end
