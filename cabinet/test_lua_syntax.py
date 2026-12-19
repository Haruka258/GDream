"""Compile every addon Lua file with LuaJIT without executing GMod globals."""
from pathlib import Path
from lupa.luajit21 import LuaRuntime

ROOT = Path(__file__).resolve().parents[1]
lua = LuaRuntime(unpack_returned_tuples=True)
compile_lua = lua.eval("loadstring")
files = sorted((ROOT / "gdream_arcade/lua").rglob("*.lua"))
for path in files:
    result = compile_lua(path.read_text(encoding="utf-8-sig"), "@" + path.as_posix())
    if isinstance(result, tuple):
        result, error = result
    else:
        error = None
    assert result is not None, (path, error)
print(f"PASS: LuaJIT compiled {len(files)} addon Lua files")
