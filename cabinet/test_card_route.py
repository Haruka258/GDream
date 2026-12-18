from pathlib import Path
from lupa.luajit21 import LuaRuntime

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
