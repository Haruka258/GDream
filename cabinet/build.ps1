param([Parameter(Mandatory=$true)][string]$GameRoot)
$ErrorActionPreference='Stop'
python "$PSScriptRoot/model.py"
if ($LASTEXITCODE) { throw 'Mesh generation failed' }
$stage = Join-Path $PSScriptRoot 'build'
@"
"GameInfo"
{
 game "GDream"
 FileSystem
 {
  SteamAppId 4000
  SearchPaths
  {
   game+mod+mod_write+default_write_path |gameinfo_path|.
   game "$GameRoot/garrysmod"
   game "$GameRoot/sourceengine"
  }
 }
}
"@ | Set-Content -Encoding ascii -Path "$stage/gameinfo.txt"
& "$GameRoot\bin\studiomdl.exe" -nop4 -game "$stage" "$PSScriptRoot\cabinet.qc"
if ($LASTEXITCODE) { throw 'StudioMDL failed' }
$dest = Join-Path $PSScriptRoot '../gdream_arcade/models/gdream'
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item -Path "$stage/models/gdream/cabinet.*" -Destination $dest -Force
& "$GameRoot\bin\studiomdl.exe" -nop4 -game "$stage" "$PSScriptRoot\duo.qc"
if ($LASTEXITCODE) { throw 'Duo StudioMDL failed' }
Copy-Item -Path "$stage/models/gdream/duo.*" -Destination $dest -Force
python "$PSScriptRoot/bundle.py"
if ($LASTEXITCODE) { throw 'DHTML bundle failed' }
python "$PSScriptRoot/glb.py"
if ($LASTEXITCODE) { throw 'GLB export failed' }
python "$PSScriptRoot/glb.py" --duo
if ($LASTEXITCODE) { throw 'Duo GLB export failed' }
