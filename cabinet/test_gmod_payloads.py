from pathlib import Path
import re

root = Path(__file__).resolve().parents[1]
entity = (root / "gdream_arcade/lua/entities/gdream_cabinet.lua").read_text(encoding="utf-8")
server = entity.split("if CLIENT then", 1)[0]
required = {
    "cl_preferences.lua": "gdream/cl_preferences.lua",
    "offline.lua": "gdream/offline.lua",
    "offline_tail.lua": "gdream/offline_tail.lua",
    "recruit_page.lua": "gdream/recruit_page.lua",
    "recruit_logic.lua": "gdream/recruit_logic.lua",
    "recruit_five.lua": "gdream/recruit_five.lua",
    "cl_recruit.lua": "gdream/cl_recruit.lua",
    "cl_scores.lua": "gdream/cl_scores.lua",
    "cl_duo.lua": "gdream/cl_duo.lua",
}
for name, path in required.items():
    assert f'AddCSLuaFile("{path}")' in server, f"server does not send {name}"

chain = {
    "offline.lua": "include(\"gdream/offline_tail.lua\")",
    "recruit_page.lua": "include(\"gdream/recruit_logic.lua\")",
    "recruit_logic.lua": "include(\"gdream/recruit_five.lua\")",
}
for file, included in chain.items():
    source = (root / f"gdream_arcade/lua/gdream/{file}").read_text(encoding="utf-8")
    assert included in source, f"{file} is missing its payload include"
    size = len(source.encode("utf-8"))
    assert size < 65536, f"{file} exceeds the networked Lua chunk size: {size}"

tail=(root/"gdream_arcade/lua/gdream/offline_tail.lua").read_text(encoding="utf-8-sig")
assert tail.startswith("return [===[" ) and tail.endswith("]===]")
assert len(tail.encode("utf-8"))<65536

assert (root / "gdream_arcade/lua/gdream/recruit_logic.lua").is_file()
server=(root/"gdream_arcade/lua/gdream/sv_recruit.lua").read_text(encoding="utf-8-sig")
assert 'gsub("{([^{}]+)}"' in server and 'activeRules.announceTemplate' in server
entity=(root/"gdream_arcade/lua/entities/gdream_cabinet.lua").read_text(encoding="utf-8-sig")
assert 'path=="local/hitsounds"' in entity and 'file.Find(directory.."*","DATA","nameasc")' in entity
assert 'concommand.Add("gdream_perf"' in entity and 'gdreamPerfReport()' in entity
assert 'Normal card source:' in entity and 'Trained card source:' in entity
publisher=(root/"GMPublisher/gdream_arcade/lua/entities/gdream_cabinet.lua").read_text(encoding="utf-8-sig")
resolver=publisher.split("local function cardAsset(card,variant)",1)[1].split("local function attachLibrary",1)[0]
assert resolver.index('cards_hd/"..stem..".png') < resolver.index('cards_hd/"..stem..".jpg')
assert 'HD source PNG' in publisher
print("PASS: server distributes every client include and each Lua payload stays below 64 KiB")
