"""Exercise the actual client bridge with LuaJIT, without a live GAME mount."""
from pathlib import Path
from lupa.luajit21 import LuaRuntime

root=Path(__file__).resolve().parents[1]
source=(root/'gdream_arcade/lua/entities/gdream_cabinet.lua').read_text(encoding='utf-8-sig')
bridge=source[source.index('local function allowed('):source.index('function ENT:Draw()')]
viewport=source[source.index('local cefHeight='):source.index('local function openPlayer(')]

lua=LuaRuntime()
lua.execute(r'''
local panel,assets,events,handles={}, {}, {}, 0
local tick,cost=0,0
local function SysTime() return tick end
local function IsValid(p) return p==panel and not p.invalid end
function panel:AddFunction(lib,name,fn) assert(lib=="gdream");self[name]=fn end
function panel:QueueJavascript(code) events[#events+1]=code end
local file,util,http={},{},{}
function file.Exists(path,mount) assert(mount=="GAME");return assets[path]~=nil end
function file.Size(path,mount) return assets[path] and #assets[path] or -1 end
function file.Open(path,mode,mount)
    assert(mode=="rb" and (mount=="GAME" or mount=="DATA"))
    local bytes=assets[path]
    if not bytes then return nil end
    local offset,done=0,false
    handles=handles+1
    return {
        Size=function() return #bytes end,
        Read=function(_,n)
            assert(not done and n<=24576 and n>0)
            offset=offset+n
            return bytes:sub(offset-n+1,offset)
        end,
        Close=function() assert(not done);done=true;handles=handles-1 end
    }
end
function file.Find(glob,mount)
    assert(glob=="gdream/hitsounds/*" and mount=="DATA")
    return {"bad.json","../bad.wav","tap.ogg"}
end
function file.CreateDir() end
function util.TableToJSON(t) assert(#t==1 and t[1]=="tap.ogg");return "names" end
function util.Base64Encode(raw,flat)
    assert(flat and #raw<=24576)
    tick=tick+cost
    return raw -- inert ASCII fixtures; check byte order here, real Base64 on the JS side
end
local downloads=0
function http.Fetch(url,ok,fail,headers)
    downloads=downloads+1
    if url:find("charts/") then ok("chart",5,{},200);return end
    assert(url=="https://bestdori.com/assets/jp/sound/bgm001_rip/bgm001.mp3")
    if headers.Range=="bytes=0-479999" then
        ok("clip",4,{["Content-Range"]="bytes 0-3/4000000"},206)
    elseif headers.Range=="bytes=480000-719999" then
        ok("tail",4,{["Content-Range"]="bytes 480000-480003/4000000"},206)
    elseif headers.Range=="bytes=0-1048575" then
        ok(string.rep("M",33000),33000,{["Content-Range"]="bytes 0-32999/33003"},206)
    else
        assert(headers.Range=="bytes=33000-1081575")
        ok("end",3,{["content-range"]="bytes 33000-33002/33003"},206)
    end
end
''' + bridge + r'''
local pump,stop=attachLibrary(panel)
local function take()
    local a=events
    events={}
    return a
end
local function check(id,path,expected,image)
    panel.request(id,path,image)
    local result=take()
    assert(#result==1 and result[1]==expected,result[1] or path)
end
local function packet(id,chunk,state)
    return string.format("window.gdreamReceive(%d,'%s',%d)",id,chunk,state)
end
local function direct(id,path,expected)
    check(id,path,string.format("window.gdreamAsset(%d,%q)",id,expected),true)
end
local card="local/cards/42_normal.webp"
local thumb="local/thumbs/42_normal.webp"
local large="materials/gdream/cards_hd/42_normal.png"
local small="materials/cards/42_normal.jpg"
local opening="materials/gdream/five/opening.png"
assets[large]="hd";assets[small]="thumb";assets[opening]=string.rep("o",3020075)
assets["materials/banners/banner_gacha1762.jpg"]="banner"
direct(1,card,large)
direct(2,thumb,small)
direct(3,"local/five/opening.webp",opening)
direct(4,"local/banners/banner_gacha1762.webp","materials/banners/banner_gacha1762.jpg")
assets[small]=nil
direct(5,thumb,large)
assert(handles==0)
check(6,"local/thumbs/../42_normal.webp",packet(6,"",-403),true)
check(7,"local/cards/42_bad.webp",packet(7,"",-403),true)
check(8,"local/thumbs/1234567890_normal.webp",packet(8,"",-403),true)
check(9,"local/cards/99_after_training.webp",packet(9,"",-404),true)
check(10,"local/hitsounds/1",packet(10,"",-404),true)
assert(downloads==0)
panel.request(11,"local/five/opening.webp",false)
panel.request(12,card,false)
assert(#events==0 and handles==0)
pump()
local batch=take()
assert(#batch==10 and batch[2]==packet(12,"hd",1))
local received,frames=0,1
while #batch>0 do
    assert(#batch<=10)
    for _,ev in ipairs(batch) do
        local data,flag=ev:match("^window%.gdreamReceive%(11,'(o+)',(%d)%)$")
        if data then
            received=received+#data
            assert((flag=="1")==(received==#assets[opening]))
        end
    end
    pump();batch=take()
    if #batch>0 then frames=frames+1 end
end
assert(received==3020075 and frames==13 and handles==0)
assets["sound/gdream/scout.ogg"]=string.rep("S",80000)
panel.request(13,"local/five/scout.ogg",true)
cost=.002
pump()
assert(#take()==1 and handles==1) -- one slow encode consumed the frame budget
cost=0
pump()
assert(#take()==3 and handles==0)
panel.request(14,"local/hitsounds")
pump();assert(take()[1]==packet(14,"names",1))
assets["gdream/hitsounds/tap.ogg"]="clip"
panel.request(15,"local/hitsounds/1",true)
pump();assert(take()[1]==packet(15,"clip",1))
panel.request(16,"assets/jp/sound/bgm001_rip/bgm001.mp3")
assert(downloads==1 and #events==0)
pump()
local m=take()
assert(downloads==2 and #m==3)
assert(m[1]==packet(16,string.rep("M",24576),0) and m[2]==packet(16,string.rep("M",8424),0))
assert(m[3]==packet(16,"end",1))
local mp3="assets/jp/sound/bgm001_rip/bgm001.mp3?preview="
panel.request(17,mp3.."0-479999")
pump();assert(take()[1]==packet(17,"clip",1) and downloads==3)
panel.request(18,mp3.."480000-719999")
pump();assert(take()[1]==packet(18,"tail",1) and downloads==4)
check(19,mp3.."0-1310720",packet(19,"",-416))
for i=1,48 do panel.request(20+i,card) end
check(69,card,packet(69,"",-429))
for i=1,5 do pump();assert(#take()<=10) end
panel.request(70,"local/five/opening.webp")
pump();assert(handles==1)
stop();take();pump()
assert(handles==0 and #events==0)
print("PASS: whitelisted material routing; 3,020,075-byte fallback = 13 pumps, <=10 calls; busy frame yields, FIFO, HTTP range and close")
''')

lua.execute(r'''
local cap,now=0,0
local function CreateClientConVar(name,default)
    assert(name=="gdream_cef_height" and default=="0")
    return {GetInt=function() return cap end}
end
local function SysTime() now=now+1/60;return now end
local NODOCK,FILL,MOUSE_LEFT=0,1,107
local stack=0
local owner={w=2560,h=1440}
local panel={}
local function IsValid(p) return p==panel end
local function Vector(x,y,z) return {x,y,z} end
local function Matrix()
    return {Scale=function(t,s) t.scale=s end,Translate=function(t,v) t.offset=v end}
end
local cam={}
function cam.PushModelMatrix(m) stack=stack+1;panel.transform=m end
function cam.PopModelMatrix() stack=stack-1 end
function owner:GetWide() return self.w end
function owner:GetTall() return self.h end
function owner:InvalidateLayout() self.layout=true end
function owner:CursorPos() return 2304,720 end
function owner:OnMousePressed() self.pressed=true end
function panel:SetSize(w,h) self.w=w;self.h=h end
function panel:Dock(n) self.dock=n end
function panel:SetPos(x,y) assert(x==0 and y==0) end
function panel:SetPaintedManually(active) self.manual=active end
function panel:SetMouseInputEnabled(active) self.mouse=active end
function panel:RequestFocus() self.focus=true end
function panel:QueueJavascript(code) self.code=code end
function panel:PaintManual(unclamp) assert(self.manual and unclamp);self.painted=true end
function panel:GetWide() return self.w end
function panel:GetTall() return self.h end
local controls={}
local vgui={Create=function(kind,parent)
    assert(parent==owner)
    local c={}
    controls[kind]=c
    function c:SetVisible(v) self.visible=v end
    function c:SetKeyboardInputEnabled(v) assert(not v) end
    function c:SetMouseInputEnabled(v) assert(v) end
    function c:SetText(v) self.text=v end
    function c:SetZPos(v) self.z=v end
    function c:SetSize(w,h) self.w=w;self.h=h end
    function c:SetPos(x,y) self.x=x;self.y=y end
    function c:GetWide() return self.w end
    function c:GetTall() return self.h end
    function c:CursorPos() return self.w/2,math.floor(.84*self.h) end
    function c:MouseCapture(v) self.captured=v end
    return c
end}
''' + viewport + r'''
local update,layout=attachStageInput(owner,panel,false)
local pad,pause=controls.DPanel,controls.DButton
assert(not pad.visible and not pause.visible)
update(true,false,10);assert(not pad.visible and pause.visible)
owner.w,owner.h=1200,742;layout()
assert(pad.w==1200 and pad.y==42 and pad.h==700 and pause.x==988)
update(true,true,11);assert(pad.visible and pause.visible)
pad:OnMousePressed(MOUSE_LEFT)
assert(pad.captured and panel.code:find("gdreamStageTouch(11,1,600,588,1200,700)",1,true))
pad:OnCursorMoved(726,588)
assert(panel.code:find("gdreamStageTouch(11,2,726,588,1200,700)",1,true))
pad:OnMouseReleased(MOUSE_LEFT)
assert(not pad.captured and panel.code:find("gdreamStageTouch(11,0,",1,true))
pad:OnMouseDoublePressed(MOUSE_LEFT);assert(pad.captured)
pause:DoClick();assert(panel.code:find("gdreamStagePause(11)",1,true))
update(false,false,12);assert(not pad.visible and not pad.captured and not pause.visible)
local duoUpdate=attachStageInput(owner,panel,true)
duoUpdate(true,true,13)
assert(controls.DPanel.visible and not controls.DButton.visible)
print("PASS: native touch down/drag/up/double/capture reset, resize, solo pause and duo guard")
owner.w,owner.h,panel.code=2560,1440,nil
local resize,paint,tick=attachViewport(owner,panel)
resize("keys");paint();assert(not panel.painted)
cap=720;tick(false);paint()
assert(panel.w==1318 and panel.h==720 and panel.manual and not panel.mouse and panel.focus)
assert(stack==0 and panel.painted and panel.dock==NODOCK and panel.transform.offset[2]==42)
owner:OnMousePressed(MOUSE_LEFT);assert(not panel.code)
resize("show");paint()
assert(panel.w==1280 and panel.h==720 and panel.transform.offset[2]==0)
owner:OnMousePressed(MOUSE_LEFT)
assert(panel.code:find("gdreamShowClick(2304,720,2560,1440)",1,true))
owner.w,owner.h=1920,1080;tick(true);paint()
assert(panel.w==1280 and panel.h==720 and panel.transform.scale[1]==1.5)
for i=1,300 do tick(false) end
panel.gdreamStats()
resize(nil)
assert(not panel.manual and panel.mouse and panel.dock==FILL and owner.layout)
owner:OnMousePressed(MOUSE_LEFT);assert(owner.pressed)
resize("keys");cap=0;tick(false);assert(not panel.manual and panel.mouse)
print("PASS: native default, optional scaling/resize, click mapping and native restoration (mock VGUI)")
''')
