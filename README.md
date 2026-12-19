# GDream · Rhythm arcade for Garry’s Mod

> Bro，你为什么要在一个二十年前的沙盒游戏里打音游？

在沙盒里生成街机，靠近按 **E**。一个人练七轨，或者拉上朋友来一局双人。还有一个「顺手做的」招募系统，开发时间差点赶上音游本体。

[Steam 创意工坊 · 基础包](https://steamcommunity.com/sharedfiles/filedetails/?id=3858287728) · [可选高清卡面](https://steamcommunity.com/sharedfiles/filedetails/?id=3858291318) · [English](#english)

大概所有人都能看出来这东西是纯纯的AI Slop，所以我也不想演了，下方所有东西都由ChatGPT生成。

## 我想玩

订阅基础包，在沙盒模式打开 **Q → 实体 → GDream**，生成街机。按 E 进入，F8 退出。曲库和谱面需要连接 Bestdori。高清包只替换卡面，不能单独运行。

- **演奏**：支持键盘映射、鼠标模拟触控、速度和延迟调整。默认滑键允许单击。
- **双人**：两名玩家在同一台双人机上准备、同步开局、结算。
- **招募**：演奏获得星石。无五星出白票，有五星出红票，支持跳过、重播和全屏看卡。

## 本次更新

- 选歌可试听，音频就绪后可再次调整体力。菜单音乐可独立调节。
- 支持多卡池、独立保底、手动撕票和自定义五星通报。
- 优化演奏与招募渲染，修复确认框偏出屏幕。客户端控制台用 `gdream_perf` 查看性能采样。

## 我想读代码

这不是把手游客户端塞进游戏。GLua 负责街机实体、网络消息和存档，机台里的浏览器负责画面、声音和输入。

| 想知道什么 | 从哪里读 |
| --- | --- |
| 变速谱面的节拍怎么换成秒？ | [engine.js](engine.js) 的 parseChart 和 Session |
| 为什么画面掉帧不等于音乐停了？ | [stage.js](stage.js) 用 AudioContext 的时间安排演奏，画面逐帧读取时间 |
| 双人怎么一起开始？ | [duo.js](duo.js) 和 [sv_duo.lua](gdream_arcade/lua/gdream/sv_duo.lua) |
| 重播抽卡会再扣星石吗？ | [sv_recruit.lua](gdream_arcade/lua/gdream/sv_recruit.lua) 处理结算，[recruit.js](recruit.js) 用已有结果播放演出 |
| 网页怎么和游戏通信？ | [bridge.js](cabinet/bridge.js) 和 [gdream_cabinet.lua](gdream_arcade/lua/entities/gdream_cabinet.lua) |

## 本地开发

需要 Python 3.10+、curl 和 Node.js。以下命令在仓库根目录运行。

~~~sh
node test.js
python cabinet/bundle.py
python serve.py
~~~

打开 http://127.0.0.1:8765/ 预览网页。网页模式不能代替双人联机测试。修改前端后重新执行 bundle.py，将页面和招募配置嵌入 Lua。生成文件不提交。

可选的 Lua 测试需要 Python 包 lupa（含 LuaJIT 2.1），请先执行上面的打包步骤。

~~~sh
python cabinet/test_scores.py
python cabinet/test_duo.py
python cabinet/test_recruit.py
python cabinet/test_card_route.py
~~~

Windows 下生成机台模型：在 PowerShell 运行 ./cabinet/build.ps1 -GameRoot '你的 GarrysMod 安装目录'，需要游戏附带的 StudioMDL。浏览器集成测试另需 Playwright、Edge；卡池测试还需要本地素材和测试数据，未随源码分发。

**仓库范围**：这是开发源码，不是创意工坊安装包。没有打包第三方音乐、角色语音、横幅、卡面或动画资源。卡面优先读取高清 PNG，其次是高清 JPEG、基础 JPEG 和 WebP。没有这些资源时，部分界面会显示占位图或静音。

## English

Why play a rhythm game in a twenty-year-old sandbox? Because the arcade cabinet fits.

GDream is an unofficial seven-lane rhythm game built for Garry’s Mod. Press **E** at a cabinet to play solo or with a friend. GLua handles the entities, multiplayer sessions and persistence. The embedded web client handles input, animation and Web Audio timing.

For the playable build, use the Steam Workshop links above. For the engine tests, run node test.js. Run python cabinet/bundle.py to build the embedded Lua pages, or python serve.py for a local browser preview. This source snapshot excludes third-party media and Workshop-specific packaging.

## Credits

由 Haruka258 发起和测试，开发、调试和文档编写大量使用了 AI 辅助。感谢参与联机测试和提出鼠标模式建议的朋友。

Unofficial fan project. Song listings and charts are accessed through [Bestdori](https://bestdori.com/). GDream is not affiliated with Bestdori or the BanG Dream! rights holders. Third-party names and media belong to their respective owners.
