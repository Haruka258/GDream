from pathlib import Path
from lupa.luajit21 import LuaRuntime
import re

root = Path(__file__).resolve().parent.parent
source = (root / "gdream_arcade/lua/entities/gdream_cabinet.lua").read_text(encoding="utf-8-sig")

# Lua patterns do not have | alternation. The previous pattern treated
# normal|after_training as literal text and never matched a real card file.
assert "normal|after_training" not in source
assert 'path:match("^local/cards/(%d+)_(normal)%.webp$")' in source
assert 'path:match("^local/cards/(%d+)_(after_training)%.webp$")' in source

lua = LuaRuntime()
match_card = lua.eval('''
function(path)
  local card,variant=path:match("^local/cards/(%d+)_(normal)%.webp$")
  if not card then card,variant=path:match("^local/cards/(%d+)_(after_training)%.webp$") end
  return card,variant
end
''')
cases = {
    "local/cards/1_normal.webp": ("1", "normal"),
    "local/cards/1_after_training.webp": ("1", "after_training"),
    "local/cards/2284_normal.webp": ("2284", "normal"),
    "local/cards/1_normal|after_training.webp": (None, None),
    "local/cards/1_other.webp": (None, None),
}
for path, expected in cases.items():
    got = match_card(path)
    assert tuple(got) == expected, (path, got, expected)

print("PASS: card art Lua route patterns")

# Exercise the production resolver against all package layouts.
start = source.index("local fiveFiles = {")
end = source.index("local function attachLibrary(panel)")
asset_helpers = source[start:end]
lua = LuaRuntime()
resolve = lua.execute('''
local file={}
file.Exists=function() return false end
''' + asset_helpers + '''
return function(card,variant,pool,fivePath,existing)
  file.Exists=function(path) return existing[path] or false end
  return cardAsset(card,variant),bannerAsset(pool),fiveAsset(fivePath)
end
''')

hd = "materials/gdream/cards_hd/2284_normal.jpg"
hd_png = "materials/gdream/cards_hd/2284_normal.png"
base = "materials/cards/2284_normal.jpg"
webp = "materials/cards/2284_normal.webp"
banner_jpg = "materials/banners/banner_gacha1762.jpg"
banner_webp = "materials/banners/banner_gacha1762.webp"
opening_png = "materials/gdream/five/opening.png"
opening_webp = "materials/gdream/five/opening.webp"
def existing(*paths):
    value = lua.table()
    for path in paths:
        value[path] = True
    return value

assert resolve("2284", "normal", "1762", "local/five/opening.webp", existing(hd_png, hd, base, webp, banner_jpg, banner_webp, opening_png, opening_webp))[0] == hd_png
assert resolve("2284", "normal", "1762", "local/five/opening.webp", existing(hd, base, webp))[0] == hd
assert resolve("2284", "normal", "1762", "local/five/opening.webp", existing(base, webp))[0] == base
assert resolve("2284", "normal", "1762", "local/five/opening.webp", existing(webp))[0] == webp
assert resolve("2284", "normal", "1762", "local/five/opening.webp", existing())[0] is None
assert resolve("2284", "other", "1762", "local/five/opening.webp", existing(hd, base, webp))[0] is None
assert resolve("x", "normal", "1762", "local/five/opening.webp", existing(hd, base, webp))[0] is None
assert resolve(None, None, "1762", "local/five/opening.webp", existing(banner_jpg, banner_webp))[1] == banner_jpg
assert resolve(None, None, "1762", "local/five/opening.webp", existing(banner_webp))[1] == banner_webp
assert resolve(None, None, None, "local/five/opening.webp", existing(opening_png))[2] == opening_png
assert resolve(None, None, None, "local/five/opening.webp", existing(opening_webp))[2] == opening_webp

publisher=(root/"gdream_arcade/lua/entities/gdream_cabinet.lua").read_text(encoding="utf-8-sig")
resolver=publisher.split("local function cardAsset(card,variant)",1)[1].split("local function attachLibrary",1)[0]
assert resolver.index('cards_hd/"..stem..".png')<resolver.index('cards_hd/"..stem..".jpg')
assert 'HD source PNG' in publisher and 'base half-size JPEG' in publisher

frontend = (root / "recruit.js").read_text(encoding="utf-8")
assert "bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg':" in frontend
assert "bytes[3]===0x47?'image/png':'image/webp'" in frontend
assert "bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47?'image/png'" in frontend
banner_frontend = (root / "banners.js").read_text(encoding="utf-8")
assert "bytes[0]===0xff&&bytes[1]===0xd8?'image/jpeg':'image/webp'" in banner_frontend
five_frontend = (root / "five.js").read_text(encoding="utf-8")
assert "bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47?'image/png'" in five_frontend
print("PASS: HD PNG > legacy HD JPEG > base JPEG > WebP resolution and image MIME detection")
print("PASS: Publisher banner JPEG and five-star PNG fallback mappings")
