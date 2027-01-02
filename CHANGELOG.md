# Changelog

DSH APP 的版本变更记录。每个版本只记录相对**上一发布版**的增量变更（不含历史全量），
与 GitHub Release 的 release notes 保持一致。发布流程见 `docs/agents/build-and-release.md`。

发布时把 `[Unreleased]` 改为具体版本号（如 `[v0.1.7]`），然后运行
`node scripts/gen-release-notes.mjs v0.1.7` 生成双语 notes。

双语条目对齐维护：`### 中文` / `### English` 子节条目一一对应、顺序一致，新条目加在列表顶部。

## [v0.21.8] - 2027-01-02

### 中文
- 套件与上游收敛：MCP 服务器改由内核自带的「插件 → 连接器」页管理（该页随本版默认开启；本套件早先配置的服务器会在启动时一次性迁过去，「MCP 服务器」设置节退役；**之前停用的服务器在迁移全程不会被启动**；共享 home 配置里的服务器、以及桌面壳尚未更新到带连接器页的版本时，都不迁、保持原样运行）；Office 文档转 PDF 改用内核的 `document_convert`（`office_to_pdf` 工具退役）；网络搜索的来源在内核的「网页搜索与获取设置」页切换，本套件的页面只显示当前来源；「供应商管理」不再手动增删模型行（在官方「模型」页进行）。
- 内核跟随 0.4.0-rc.2：macOS/Linux 上 `write` 与 `apply_patch` 新建的文本文件改为 0644 权限（受 umask 限制）；回合末尾的分支操作只在回合被中断时禁用；对话正文与右栏不再继承窗口控件的左侧留白，右栏分栏的收起动画修正。
- 发版流程：内核 runtime 的平台无关工作（套件插件构建与门禁、desktop host 打包）改为每次发布只做一次，各平台 cell 直接取用；分层拆分挪到 Linux runner；runtime 产物内容不变。同版本重切时先撤下旧的分层索引再替换整包，撤不下来就停止该平台的上传；外壳安装包只在 runtime 已证明可复用或本次构建全部成功时发布；本地运行 `--pack-host` 只清理它自己产出的 host 包，目录里有其它 tarball 时拒绝而不删除。

### English
- Suite convergence with upstream: MCP servers are managed on the kernel's own Plugins → Connectors page (on by default from this release; servers once configured on the suite's own page are moved there once, at startup, and the MCP settings section is retired — a server that was switched off is never started during the move, and servers configured in the shared home patch, or on a desktop shell that does not carry the Connectors page yet, are left exactly where they run today); converting an Office document to PDF now uses the kernel's `document_convert` (the `office_to_pdf` tool is retired); the web search source is switched on the kernel's Web search and fetch settings page and the suite's page only reports it; the Providers section no longer adds or removes model rows by hand (the official Models page does).
- Kernel follows 0.4.0-rc.2: text files `write` and `apply_patch` create on macOS/Linux now request 0644 (subject to the umask); the per-turn branch action is disabled only for interrupted turns; the transcript body and the right sidebar no longer inherit the window-control inset, and the split right-sidebar slide is fixed.
- Release pipeline: the runtime's platform-independent work (building and gating the suite plugins, packing the desktop host) now runs once per release and every platform cell takes the result; the layer split moves to Linux runners. The runtime artifact's contents are unchanged. A re-cut takes the old layer index down before it replaces the tarball and stops that platform's upload when the index cannot be proven gone; installers publish only when the runtime was proven reusable or this run's build fully succeeded; `--pack-host`, run by hand, cleans only the host tarballs it wrote and refuses a directory holding any other tarball instead of deleting it.

## [v0.21.7] - 2026-12-27

### 中文
- 内核跟随 0.3.0-rc.5：PowerShell 工具执行时支持省略 `description`，超时转后台的前台命令结果显示为通用输出而非推断退出码。
- 内核跟随 0.4.0-rc.1：归档删除的停止事件、侧边栏 Git 视图覆盖层、PDF 转换的文件授权范围、模型菜单与命令面板的注入键、LLM 类型声明路径与测试名单已适配新内核。

### English
- Kernel follows 0.3.0-rc.5: the PowerShell tool accepts an omitted `description`, and a foreground command moved to a background job after its timeout shows generic output instead of an inferred exit status.
- Kernel follows 0.4.0-rc.1: the archive stop event, the sidebar Git view overlay, the PDF conversion file scope, the model menu and command panel inject keys, the LLM type declaration path and the test roster are adapted to the new kernel.

## [v0.21.6] - 2026-12-18

### 中文
- 内核跟随 0.3.0-rc.4：Bash 工具执行时支持省略 `description` 参数直接运行命令。

### English
- Kernel follows 0.3.0-rc.4: the Bash tool runs a command directly when `description` is omitted at execution time.

## [v0.21.5] - 2026-12-16

### 中文
- 内核跟随 0.3.0-rc.3：自动电脑操作（Computer Use）默认启用（可在插件页关闭，带首次使用提示与逐应用审批）；聊天模式的工具集与 CUA 投屏/指针等上游修复随行。

### English
- Kernel follows 0.3.0-rc.3: Computer Use is enabled by default (togglable from the Plugins page, with a first-use notice and per-app approval); the chat-mode tool-set and CUA screen-cast/pointer fixes ship with it.

## [v0.21.4] - 2026-12-15

### 中文
- 撤回插件：用户消息下方悬停时显示的撤回图标恢复——0.3.0 内核给消息气泡加了第二个子插槽，包装层的注入声明没跟上，组件一渲染就崩溃并被插槽系统撤下，消息还在但图标消失。

### English
- Rewind plugin: the recall icon under a user message is back — the 0.3.0 kernel gave the message bubble a second child slot and the wrapper's inject declaration had not followed, so the component threw on first render and was retired by the slot system, leaving the messages but no icon.

## [v0.21.3] - 2026-12-15

### 中文
- 供应商管理：点开任一 provider 不再让设置页整页变白——打开详情时读取实时模型目录的命名空间已随 0.3.0 内核线从 `session` 迁到 `models`，插件注入声明没跟上，内核因此卸载了整个设置区。

### English
- Provider management: opening a provider no longer blanks the whole settings page — the live model catalog read by the detail page moved from the `session` namespace to `models` with the 0.3.0 kernel line, and the plugin's inject declaration had not followed, so the kernel unmounted the whole settings section.

## [v0.21.2] - 2026-12-14

### 中文
- 内核跟随 0.3.0-rc.2：新增的「电脑操作」（Computer Use）默认关闭，按需开启（Windows/macOS 提供，Linux 不提供）；会话面板展开行为修复；旧 profile 里残留的 agents 配置不再导致启动失败。

### English
- Kernel follows 0.3.0-rc.2: the new Computer Use ships off by default and is opt-in (available on Windows/macOS, not on Linux); the session panel's expansion behaviour is fixed; a leftover agents configuration in an old profile no longer fails startup.

## [v0.21.1] - 2026-12-13

### 中文
- 主进程不再随子进程的一行输出无限增长：超长单行在 64 KiB 处截断转发，stderr 摘要只保留自身长度的内容。
- 内核换到 0.3.0-rc.1：启动时由外壳向内核下发登录凭据；`/` 菜单的办公组随内核技能合并为「Office 文档 / PDF 文档 / 演示文稿」三行；办公转换载荷随内核升级到 LibreOffice 套件 0.2.5；归档列表的会话标题、模型页的实时目录、「在文件夹中显示」、待办日面板间距与 swarm 的续跑在新内核上恢复工作。
- 套件插件：设置页请求体不是合法 JSON 时只返回固定错误码，不再把请求原文带进错误提示；Hooks、MCP、预设包、联网搜索的确认对话框改用宿主原语（警示图标、遮罩模糊），默认焦点落在取消按钮。

### English
- The shell no longer grows with a single line of child output: an unterminated line is forwarded in 64 KiB pieces, and the stderr tail holds only what it reports.
- Kernel moved to 0.3.0-rc.1: the shell now hands the kernel its sign-in credential at startup; the Office group in the `/` menu follows the kernel's merged skill as three rows (Office documents / PDF documents / Presentations); the office-conversion payload moves to LibreOffice kit 0.2.5 with the kernel; session titles in the archive list, the models page's live catalog, reveal in file manager, the to-do day panel spacing and swarm resume work again on the new kernel.
- Suite plugins: a malformed settings request now answers a fixed error code instead of echoing the request body; the Hooks, MCP, Presets and Web-search confirmations compose the host's Modal (warning icon, blurred mask) and Button, with the initial focus on Cancel.

## [v0.21.0] - 2026-11-29

### 中文
- 新增独立的图像生成插件：可保存多份配置（各自的端点、模型、写只密钥与请求模板）并指定默认，同时服务演示文稿与日常任务；设置区用官方设置表单原语；演示文稿插件改为调用它，关于行回到末位。
- 演示文稿新增第二轴「艺术风格」：五套 image-first 画风（二次元赛璐璐、电影感摄影、3D 黏土、编辑拼贴、蓝图暗色），各自带净板提示词、风格 DNA 与配色；模板决定版式，风格决定净板画风，品牌色/配色仍可覆盖文字配色。模板面板新增「艺术风格」分类与五张示意卡（选中自动带出推荐版式），网格下方保留风格行用于混搭；系统提示词逐字下发净板提示词，渲染回退也使用风格配色。
- 撤回插件：预览里放得下的一侧现在整段显示，纯追加或纯删除不再把短的一侧裁到只剩尾部；回合标记改在工具运行之前落下，并行派发的第二个工具不会再重拍快照。

### English
- New standalone image-generation plugin: multiple named profiles (each with its own endpoint, model, write-only key and request template) plus one default serve decks and everyday tasks; the settings page uses the official settings primitives; the presentation plugin consumes it, and the About row returns to the end of the rail.
- Presentations gain a second axis, art style: five image-first directions (anime cel, cinematic still, 3D clay, editorial collage, blueprint dark), each with a plate prompt, style DNA and palette. The template owns the layout; the style owns the artwork, while a brand colour or colourway still overrides the text palette. The panel gains an Art styles tab with five specimen cards (a pick also brings its suggested layout), the style row below the grid stays for mixing, the system prompt carries the plate prompt verbatim, and the render fallback uses the style palette.
- Rewind plugin: a preview side that fits is now shown whole, so a pure append or deletion no longer cuts the shorter side down to its tail; the turn is marked before a tool runs, so a second tool dispatched in parallel no longer re-takes the snapshot.

## [v0.20.0] - 2026-11-26

### 中文
- 市场插件：目录条目上限从 5000 提高到 16,000（合并上限 24,000），超出每源或合并上限时不再静默丢弃——此前主目录源约四分之一的条目被悄悄截掉，面板与模型搜索都找不到；现在宿主日志、缓存与模型搜索都会说明目录不完整。缓存文件上限随之提高到 32 MB，满额缓存不再被当作损坏文件整体忽略；某个目录源读不到时，模型搜索把该源列为失败而不是答「没有」；`market_search` 遇到过期目录改为在后台刷新并落盘（此前每次搜索都重新下载目录），最多等待 5 秒后先用旧快照作答，刷新失败时如实说明失败并记为失败而不是「正在刷新」。
- 撤回插件：`/rewind plan` 的文件预览加入每侧文本、总文本与行数上限（500 行、每侧 64 KB、共 4 MB），超大载荷不再写进会话日志（此前 2000 个变更文件的预览约 180 MB）；确认对话框对被截断、未预览与未列出的文件如实标注。
- 撤回插件：工作区快照的读取与哈希阶段受 `maxWalkMs` 与取消信号约束（此前到期后仍会把剩余文件读完），快照后的存储收集改为每小时至多一次（此前每次快照后都全库扫描一遍）。
- 撤回插件：回合内一旦有工具跑过就不再重拍快照，还原目标始终是回合开始时的树（此前在快照不完整的大仓库上会拍到回合中途的状态）；大仓库上不再每个工具调用都遍历一次。
- Git 面板：大文件 diff（如 lockfile、打包产物）不再因 4 MiB 读取上限报错，改为读取后按既有长度截断；输出确实超限时给出明确、可行动的提示，不再回显 diff 片段。
- 用量统计插件：日志尺寸未变的会话不再每轮解压重读（此前定时扫描（默认每 5 分钟）与每次启动都会把所有会话日志读一遍），定时扫描的 CPU 开销大幅下降；实时事件跨过未折算的历史时不再推进水位，缺口交给回填补齐，不再永久少计。

### English
- Market plugin: the per-source entry cap rises from 5,000 to 16,000 (24,000 merged), and a directory that hits either cap is no longer clipped silently — about a quarter of the primary source's rows used to disappear from both the panel and the model's searches; the host log, the cache and `market_search` now say when the catalog is incomplete. The cache file cap rises to 32 MB so a full-size cache is no longer discarded as corruption; a catalog source that cannot be read is reported as a failure instead of as "no match"; and `market_search` refreshes an expired catalog in the background and persists it (every search used to download the directory again), answering from the old snapshot after at most 5 seconds — a refresh that fails says so and is reported as a failure rather than as "refreshing".
- Rewind plugin: `/rewind plan` file previews cap per-side text, total text and row count (500 rows, 64 KB per side, 4 MB in all), so an oversized payload never enters the session log (a 2,000-file change used to make a 180 MB preview); the confirmation dialog labels what was truncated, not previewed or left unlisted.
- Rewind plugin: the workspace snapshot's read-and-hash phase now honours `maxWalkMs` and cancellation (it used to keep reading the remaining files after the deadline), and the store collection that follows a snapshot runs at most once an hour instead of a whole-store scan every time.
- Rewind plugin: a turn's workspace snapshot is never re-taken once a tool of that turn has run, so a recall restores the tree as it stood at the turn's start (on a large repository whose snapshot never completes it used to capture a mid-turn state), and a tool call there no longer pays a walk.
- Git panel: large-file diffs (lockfiles, build output) no longer fail on the 4 MiB read ceiling and are truncated at the existing limit instead; a truly oversized read now answers an actionable message instead of echoing a diff fragment.
- Usage plugin: session logs whose size did not change are no longer decompressed on every rescan (the periodic scan, every 5 minutes by default, and every start used to read all of them), cutting the scan's CPU cost; a live event that jumps past unfolded history no longer advances the watermark, so the backfill fills that gap instead of the usage being under-counted for good.

## [v0.19.9] - 2026-11-23

### 中文
- 代码图谱插件：`codegraph_impact` 的每一行引用现在带上调用点那一行（行首是调用方名字），目标声明不超过 40 行时随答案带上源码，被引用的文件若在索引后改过会标出；答案过期时在第一行点名哪些被引用的文件变了；回放脚本新增会话末尾常驻上下文的度量。
- 代码图谱插件：从项目之外的模块（Node 内建模块、`node_modules` 里装的第三方包）导入的名字不再被误连到项目里的同名声明——此前测试框架的 `describe`/`expect` 会让一个同名项目函数变成「最常引用」的符号；「最常引用」排行改为按源码文件（不含测试）的引用数排序并标注；升级后首次打开各项目会重建一次图谱。
- 代码图谱插件：把运行时才连起来的两半接进图里——Electron 的 `ipcMain.handle(通道)` 与 `ipcRenderer.invoke(通道)`、同一总线上的 `.on(事件)` 与 `.emit(事件)`、`app.get('/路径')` 与 `fetch('/路径')`——两边写法一致的键即为配对；`codegraph_impact` 的这类引用行带 `⇢ ipc|event|route` 标记与一次图例，说明它是按惯例合成的边而非解析出的事实；内联处理器与路由成为可查询的声明。
- 代码图谱插件：项目概览按量级计数、入口行不带行号并加一行顶层目录分布，同一会话 5 分钟内不因编辑重发；文件大纲与检索行带签名，列表默认不超过约 1,200 token 并在首行说明细度与裁剪；请求里点名了已索引文件或唯一声明的标识符时，在模型做计划前附上一份不超过 1,700 字符的声明摘要；`codegraph_impact` 的引用行标出被 import 收窄的（✓）、列出引用它的测试文件，并可用 `depth` 展开到 3 层调用方；检索一个全项目只声明一次的标识符后（含 `run_code` 里的检索），在结果后附一句声明位置；按生成文件跳过的文件数随每条工具答案报告；平均行长 ≥500 的文件按生成文件跳过；设置页新增「开关」块列出三个环境变量开关及当前状态，`/status` 报告每个项目的计数。记忆插件：会话日志解码库上移到仓库 `scripts/lib/`，与图谱插件共用（无行为变化）。
- 记忆插件：每轮带入更多卡片正文（按新旧取用、取消分类配额），正文上限提到 500 字，召回未命中会自动回退；删除前撤销副本写不出时不再丢卡，后台整理失败可诊断并退避，设置页新增工具调用计数、注入量与坏目录提示。
- 内存插件：Linux 上错误文本里的路径脱漏一处尾巴（存储根目录的同级路径 `<root>ory\x.md` 只替换了前半段），会话日志读取在 Node 24 与 26 上都按帧读取，损坏的尾帧不再丢掉整个文件；Windows 运行时的 Node 解包不再依赖 runner 镜像上已失效的 Expand-Archive。
- 记忆插件：当请求与某张未注入正文的卡片共享足够多的专有名词时，该卡正文会作为运行时上下文附在本轮（系统提示前缀不动，最多两张）；本机若装有 ZCode 且它为同一目录存有记忆索引，该索引以只读块带入提示（目录不存在则什么都不发生）；设置页的注入量面板显示这两项。
- 预设与待办插件：配置备份在本机没有凭据库时，导出结果会注明「本备份不含凭据库，导入到其他机器后需重新填写 API 密钥」；导入不含凭据库的备份时，结果会注明「本机的 API 密钥未改动」。待办提醒在窗口最小化、隐藏到托盘或被完全遮挡时同时发出系统通知（经桌面壳的 notify 动作，只写「有 N 条待办到期」，不带任务内容），此前这种状态下提醒完全看不到。
- 演示与撤回插件：品牌输入的错误色、撤回对话框的警告色与图标焦点环此前因主题变量名写错而不生效，现已改用主题实际定义的令牌。

### English
- Code graph plugin: every reference row of `codegraph_impact` now carries the line of the call, led by the caller's name; the target's declaration rides along while it is 40 lines or fewer, and a cited file changed since the index is marked; a stale answer names the cited files that moved, on its first line; the replay script measures the context resident at a session's end.
- Code graph plugin: a name imported from a module outside the project (a Node built-in, a package installed under `node_modules`) is no longer linked to an unrelated same-named project declaration — a test framework's `describe`/`expect` used to make a project function of that name the "most referenced" symbol; the "most referenced" list is now ranked and labelled by references from source files (tests excluded); each project's graph is rebuilt once on first open after the upgrade.
- Code graph plugin: joins the two halves a parse cannot see — Electron's `ipcMain.handle(channel)` with `ipcRenderer.invoke(channel)`, `.on(event)` with `.emit(event)` on the same bus, `app.get('/path')` with `fetch('/path')` — on a key both sides spell the same way; such reference rows in `codegraph_impact` carry a `⇢ ipc|event|route` mark and a one-time legend saying they are synthesized from a convention rather than parsed; inline handlers and routes become queryable declarations.
- Code graph plugin: the project overview counts by magnitude, drops line numbers from entry rows, adds a top-level layout line and no longer re-sends itself within five minutes of an edit in a session; file outlines and find rows carry signatures, a list stays within about 1,200 tokens and its first line states the detail level and any cut; a request that names an indexed file or a uniquely declared identifier gets a declaration summary of at most 1,700 characters before the model plans; `codegraph_impact` marks import-narrowed references (✓), lists the test files that reference the symbol and takes `depth` to expand callers to three levels; a search for an identifier declared exactly once — inside `run_code` too — is followed by where it is declared; every tool answer reports how many files were skipped as generated output; files whose average line is 500 characters or more are skipped as generated; the settings page gains a switches block naming the three environment switches with their state, and `/status` reports per-project counters. Memory plugin: the session-log decoder moved to the repository's `scripts/lib/` and is shared with the graph plugin (no behaviour change).
- Memory plugin: more card bodies ride into each turn (taken newest-first, no per-category quotas), the body cap rises to 500 characters, and a recall miss falls back on its own; a deletion whose undo copy cannot be written keeps the card, the background curator diagnoses and backs off its failures, and the settings page gains tool-call counts, injection figures and a notice for unreadable directories.
- Memory plugin: on Linux the error-text scrubber no longer leaves the tail of a path next to the store root (`<root>ory\x.md` lost only its front), and the session-log reader reads frame by frame on Node 24 and 26 alike, so a torn tail no longer costs the whole file; the Windows runtime build extracts Node without Expand-Archive, which the runner image no longer serves.
- Memory plugin: when a request shares enough specific terms with a stored card whose body is not in the prompt, that body is attached to the step as runtime context (the cached prompt prefix stays untouched; two cards at most); when ZCode is installed and keeps a memory index for the same workspace, that index rides the prompt as a read-only block (nothing happens without it); the settings page's injection panel shows both.
- Presets and todo plugins: when this machine has no credential store, the configuration-backup export now says the archive carries none and that the API keys must be entered again after importing it elsewhere; importing a backup without a credential store now says this machine's own keys were left untouched. A todo reminder now also raises a system notification while the window is minimised, hidden to the tray or fully covered (through the desktop shell's notify action, carrying only how many reminders are due, never a task's text), the states in which it previously could not be seen at all.
- PPT and rewind plugins: the brand-input error colour, the rewind warning tones and the icon focus ring were inert because their theme variable names were misspelled; they now use the tokens the theme defines.

## [v0.19.8] - 2026-11-19

### 中文
- 跟随内核线 0.2.2-rc.5：上游改动集中在 dsh-web、dsh-api-remotes 与 dsh-client-ui-sidebar 的内部实现，无声明、座位、服务或 peer 变化，未采纳新面。

### English
- Follow the 0.2.2-rc.5 kernel line: changes stay inside dsh-web, dsh-api-remotes and dsh-client-ui-sidebar; no declarations, seats, services or peers changed, and nothing new was adopted.

## [v0.19.7] - 2026-11-18

### 中文
- 标题栏拖拽区不再吞掉弹窗按钮：模型编辑、模型导入与更新日志弹窗标记为 no-drag，关闭按钮可以点击。
- 跟随内核线 0.2.2-rc.4：上游只改了两个客户端包的内部实现（dsh-llm、dsh-client-ui-sidebar），无声明、座位、服务或 peer 变化，未采纳新面。

### English
- The title drag strip no longer swallows dialog clicks: the model editor, model import and changelog dialogs are marked no-drag, so their close buttons work.
- Follow the 0.2.2-rc.4 kernel line: only internal changes in two client packages (dsh-llm, dsh-client-ui-sidebar); no declarations, seats, services or peers changed, and nothing new was adopted.

## [v0.19.6] - 2026-11-17

### 中文
- 修复更新安装：不再用已安装的同一个可执行文件显示进度（它锁住旧文件，安装器退出 0 却不替换）；倒计时卡片位于标题拖拽区导致按钮点不动的问题一并修好。

### English
- Fix the update install: the progress helper no longer runs from the installed executable (it held the old binaries open, so the installer exited 0 without replacing anything); the countdown card's buttons now work inside the title drag region.

## [v0.19.5] - 2026-11-17

### 中文
- 关于页新增「更新日志」：安装包自带最近几个版本的说明，离线可看；更新提示里的「查看更新内容」改为应用内弹窗；关于页补上带图标的 GitHub 仓库入口。
- 供应商配置的推理等级：切换等级后右侧字段跟随新等级，等级行按 low → medium → high 的规范顺序排列。
- 更新完成提示里的「查看更新内容」现在可以点击：同色调提示切换控件时会重建卡片，不再沿用上一张不可点击的卡片。

### English
- The About page gains a changelog: the last few releases ship with the app and read offline; the notice's entry now opens that sheet in-app, and the About page gains a GitHub repository link with its mark.
- Provider reasoning levels: changing the level now updates its wire field, and rows follow the canonical low → medium → high order.
- The post-update notice's "what changed" link is clickable again: a same-tone toast that gains a control now rebuilds its card instead of reusing a non-interactive one.

## [v0.19.4] - 2026-11-17

### 中文
- 应用更新改为无点击安装：下载完成后给出 10 秒倒计时（可取消，也可立即安装），随后静默安装并自动重启，安装期间显示我们自己的进度窗口（跟随深/浅主题），不再显示安装向导，也不再重复询问「立即安装」；装完自动重启，提示新版本并附更新说明入口，回滚同样如此。选择稍后的安装包保留 7 天，下次启动或手动检查时直接进入安装倒计时并复用已校验的字节，不再重新下载。

### English
- App updates now install without a single click: a 10-second countdown after the download (cancel it, or start right away), then installs silently and restarts on its own, with our own progress window (following the app theme) instead of a setup wizard — no pages to click and no second "install now" prompt. The new version announces itself with a link to its notes (a rollback names itself too). A deferred installer is kept for seven days: the next startup or manual check goes straight to the countdown and reuses the verified bytes instead of downloading again.

## [v0.19.3] - 2026-11-17

### 中文
- 窗口隐藏到托盘期间，账户页（用量 / 充值）的独立渲染进程会被释放；再次显示窗口时自动恢复同一页面，页面偏好保留。托盘常驻不再为一个看不见的页面占一份渲染进程。
- 发布版移除默认应用菜单与开发者工具入口：`Ctrl+Shift+I` 不再打开 DevTools，菜单里的刷新快捷键与 Exit 一并去掉（退出仍走关闭窗口时的托盘 / 退出选择）。开发运行保持原样。
- 启动页深色基底改为与内核默认一致的黑色，鲸鱼光晕减弱，深色主题下不再发蓝。
- 新会话页交还官方动态鲸鱼，不再叠加我们的品牌鲸鱼；启动页中央换成官方像素鲸鱼动画。并行子代理的 one-shot 结果补上 childId，便于定位与续跑。

### English
- While the window is hidden to the tray, the account page's (usage / top-up) own renderer is released; showing the window again restores the same page with its preferences. A tray-resident app no longer keeps a renderer for a surface nobody can see.
- Release builds drop the default application menu and the DevTools entry: Ctrl+Shift+I no longer opens DevTools, and the menu's reload accelerator and Exit item go with it (quitting still goes through the close-window choice). Dev runs are unchanged.
- The splash dark base now matches the kernel's own black and the whale halo is softer, so the dark theme no longer reads blue.
- The new-session page hands its whale back to upstream instead of stacking our brand whale on top, and the splash center now uses the official pixel whale animation. One-shot swarm results carry the childId, so they can be located and resumed.

## [v0.19.2] - 2026-11-16

### 中文
- 托盘右键菜单收拢为日常操作：顶层只留「打开 / 打开终端 / 重启服务 / 退出」，安全模式、恢复用户配置、回滚应用移入「故障排查与恢复」子菜单。恢复与回滚两行只在真的可执行时出现（有验证过的配置快照、有回滚目标），不再是点了只回一句话的死行；两条「检查更新」行移除——关于页的按钮与自动检查已经覆盖，菜单标签也不再挤版本号（就绪时 tooltip 本来就有）。回滚文案改为「回滚应用到上一版本」，与内核回滚、配置恢复区分开。
- 关于页的「已开始 / 已打开 / 已复制」提示改为 4 秒后自动消失，不再常驻到切换页面；失败与不支持提示仍留在屏幕上，直到下一次操作替换它。关于页文案也不再声称这几项与托盘菜单相同。

### English
- The tray menu now keeps the daily actions on the top level (open / open terminal / restart server / quit) and moves safe mode, configuration restore and app rollback into a "Troubleshoot & recover" submenu. The restore and rollback rows appear only while they can actually act (a verified configuration checkpoint, a rollback target), so neither is a row whose only outcome is a sentence; the two update-check rows are gone — the About page's buttons and the automatic checks already cover them, and the menu label no longer carries the version (the ready-state tooltip already does). The rollback copy now names its object, so it cannot be read as a kernel rollback or a configuration restore.
- About page success notices (started / opened / copied) now clear themselves after 4s instead of staying until you leave the page; failure and unsupported notices still stay on screen until the next attempt replaces them. The page copy no longer claims those actions match the tray menu.

## [v0.19.1] - 2026-11-13

### 中文
- 跟随内核线 0.2.2-rc.3。这一版上游只有新增：侧边栏「新建会话」行多了一个可装饰的座位（HOC），图标集多了上传图标；我们逐一核过声明、座位、服务 id、overlay 行、技能名单与 peer，没有一处需要改代码，也没有采纳这两个新面（当前没有场景）。
- 运行时打包修正：引擎包 `libreoffice-kit` 的私有依赖（`fflate`）会嵌在它自己的 `node_modules` 下，旧的排除规则只看最后一段路径，于是漏下 12 个文件、在裁剪后的自检上直接失败。现在只要在引擎自己的 `node_modules` 之下，都随引擎一起移出运行时、进入按需下载的载荷。

### English
- Follow the 0.2.2-rc.3 kernel line. Upstream only added here: the sidebar's New-session row gained a decoratable HOC seat and the icon set gained upload icons; declarations, slot ids, service ids, overlay rows, the office skill list and peers were each checked and none needed a code change, and neither addition is adopted (no use case yet).
- Runtime packaging fix: the engine package `libreoffice-kit` nests its private dependency (`fflate`) under its own `node_modules`, and the exclusion rule read only the last path segment — 12 files stayed behind and the post-trim assertion failed the build. Anything under the engine's own `node_modules` now leaves the runtime with it and travels in the on-demand payload.

## [v0.19.0] - 2026-11-12

### 中文
- 跟随内核线 0.2.2-rc.2。三处真断裂：办公提供方 `dsh-office-to-pdf` 改名 `dsh-office-kit` 且服务 id 从 `officeToPdf` 变成 `officeKit`（`plugin-pdf`，否则转换工具永远报"没有可用的转换服务"）；`startActivation` 去掉了 `request` 包装（`plugin-swarm` 两处调用点摊平）；`dsh-session-projection` 现在依赖 zod 4.6.6 而 `plugin-rewind` 钉在 4.4.3，投影的 `ZodType` 缺 `validate`/`validateAsync`。另有两类配套改动：`dsh-llm`/`dsh-attachment` 把 `dsh-error` 声明成新 peer，按本仓 `--legacy-peer-deps` 的约定补进 6 个 manifest；`skill-office` 的技能从 7 项减到 4 项，构建期与启动期的两份名单、以及两份测试夹具一起收敛。
- MCP 归内核管理器：`@deepseek-ai/dsh-mcp-manager` 现在一个服务器挂一个 client，按行的 `config.servers` reconcile，所以我们的 plugin-mcp 不再自带 `servers.json`、也不再动态挂载——页面保留，存储改成那行的配置（经内核 config editor 写入），状态读 `ctx.mcpManager`，旧文件一次性导入后改名留档（旧文件的全局开关映射成逐条关闭，升级不会把你关掉的舰队挂起来）。另外两处跟官方：swarm 的批次结果带上内核给的子代理名字（报告与 `list_agents` 一致），我们的 web 搜索与抓取 provider 补上 `title` / `description`（否则内核那个页面只能显示 id）。
- 补齐两轮审查发现的问题：MCP 设置页清空某个字段（环境变量、参数、超时）会真的删掉它，而不再把旧值悄悄留着继续发给子进程；掩码值在写入时按当时的条目解析，别的写者刚换掉的凭据不会被旧值覆盖；读不到 `mcp-manager` 行配置时报错而不是显示空舰队；旧 `servers.json` 在行里已齐备时也会被移走，删掉的服务器不会被下次启动复活；`primary-runtime` 叶子上不是本壳写的目录改为拒绝而不是删除。swarm 的子代理名字能穿过重试车道，单发路径不再把 undefined 写进工具值。
- 办公载荷的启动路径只做它在 0.2.2-rc.2 还剩的那件事：回答内核子进程的 primary-runtime 路径。技能由内核包自带的 `assets/` 提供，于是外壳不再把四个技能目录复制到用户数据目录、也不再在启动时校验它们；同时删掉旧线为了「子进程每次启动都 statSync 解释器」而物化 Node 的那段逻辑（那份前提随 `desktop-office` 一起消失），并顺手清掉旧布局留在叶子上、含解释器却没有 `runtime.json` 的死目录。
- 办公 payload 升到内核 0.2.2-rc.2 的引擎：kit 0.1.2 → 0.2.3。换线后提供方改名，让 kit 的加载期垫片不再被打进运行树（构建报 `no @deepseek-ai/dsh-office-to-pdf in the tree; no kit shim needed`），转换能力会静默变成 unavailable；垫片已改指新包名并重新打入。payload 的 pnpm 组装现在与运行树共用一份构建脚本白名单——kit 0.2.3 新增 `koffi`，缺白名单会让 payload 构建直接失败。另：首页的两层鲸鱼实测只有我们在画（上游那张画布空闲时透明、点击才播），因此**不否决**官方品牌行；`dsh-tool-session-query` 那段注释改成实测到的事实。
- 办公转换在真机上真正跑通了两件事：经 `office_to_pdf` 工具的成功返回（此前只验到「用载荷里的真 kit 直接调」——经工具走的是垫片，而 0.2.2-rc.2 的 kit 从消费方解析到的入口锚定引擎，于是恒报 unavailable；垫片现在把引擎解析显式指向载荷的 `node_modules`）；带 Python 集的载荷也验到 `load_workspace_dependencies` 返回内置 python，导入 docx/pptx/openpyxl 成功。另修 smoke 套件的一处断言：MCP 条目的挂载现在是内核管理器的异步 reconcile，导入后单次读状态会拿到 `starting`，改成与 create 路径一致的轮询。
- 发版前那一轮独立审查的阻塞项全部关掉：把 `$ENV:` 这个本行已不解析的旧引用语法从占位符与文档里去掉，并给旧的 `$ENV:` 值补回真正的警告（卡片不再在鉴权失败时显示已挂载）；只读守卫与四条写路由一样返回编码错误，不再从处理器里抛裸 500；卡片开关改成一字段路由，不再用页面加载时的快照整条回写；`primary-runtime` 的链接改成先建暂存链接再换入，一次被拒绝的 junction 不会再毁掉可用的旧链接；两个 CDP 探针的助手入库，新克隆里也能跑；构建期垫片门槛改成问「树里还有谁在解析 kit」，provider 再改名会直接构建失败而不是静默丢能力。
- 补齐覆盖：`probe-whale` 改成 CDP 驱动运行中的窗口（旧版要一个 http URL，而桌面文档是 `dsh-app://app`、宿主 token 又被日志脱敏，因此它一直跑不了），量的是两张 canvas 实际绘了多少像素；新增 `probe-settings-rail.mjs`，在没有已构建 harness 检出的机器上也能判设置栏（行数、每行一个字形、维护区一行）。`plugin-mcp` 的 P2 一并收尾：状态每页只读一次、删掉无人使用的导出、内核留着收尾记录的条目单独报告、编辑表单不再允许改服务器名；`plugin-swarm` 的 schema 测试改为校验编译后的 schema 并覆盖三种返回形态。
- 供应商管理主页改成一行两张卡片：同一屏能看全已配置的供应商，目录区不再被挤到页面下半截；窄设置面板下自动回到单列，卡片里的名字过长时省略而不是换行。
- 网络搜索：AnySearch / Exa / Parallel 可各自配置多个自己的 API Key（每个密钥一个可删除标签），额度用尽时自动换下一个并退回匿名调用。
- 把 provider 的展示名与说明挪进插件自己的字典：它们是要在内核页面上显示的文案，而 `check:graph` 不允许 Han 字符出现在 `src` 的字典文件之外。

### English
- Follow the 0.2.2-rc.2 kernel line. Three real breaks: the Office provider moved from `dsh-office-to-pdf` to `dsh-office-kit` and its service id from `officeToPdf` to `officeKit` (`plugin-pdf`, otherwise the conversion tool can only report that no service is available); `startActivation` dropped its `request` wrapper (`plugin-swarm`, two call sites flattened); and `dsh-session-projection` now depends on zod 4.6.6 while `plugin-rewind` pinned 4.4.3, leaving the projection's `ZodType` without `validate`/`validateAsync`. Two supporting changes: `dsh-llm` and `dsh-attachment` declare `dsh-error` as a new peer, so six manifests now list it under this repo's `--legacy-peer-deps` rule, and `skill-office` shrank from seven skills to four, which moves both name lists (build and boot) and both test fixtures.
- MCP moves to the kernel manager: `@deepseek-ai/dsh-mcp-manager` mounts one client per configured server and reconciles the row's `config.servers`, so plugin-mcp keeps its page but drops its own `servers.json` and its dynamic mounting — the row's config is the store (written through the kernel config editor), status comes from `ctx.mcpManager`, and the old file is imported once and renamed aside (its retired global switch becomes per-entry `enabled: false`, so an upgrade never mounts a fleet you had turned off). Two more follow-the-official changes: swarm's batch results carry the child's kernel-assigned name, so a report and `list_agents` agree, and our web search and fetch providers now declare `title` / `description` for the kernel's own provider picker.
- Closes what two review rounds found: clearing a field in the MCP page (env, args, timeout) now really removes it instead of silently keeping the old value and still handing it to the child; a mask sentinel is resolved against the entry as it is at write time, so a credential another writer just rotated is not overwritten with the stale one; an unreadable `mcp-manager` row reports an error instead of an empty fleet; the legacy `servers.json` is retired even when the row already holds every key, so a deleted server is not resurrected on the next start; and a `primary-runtime` leaf directory this shell did not write is refused rather than deleted. Swarm's child name survives the retry lane, and the one-shot path no longer puts an undefined name into the tool value.
- The office payload's boot path now does the one thing 0.2.2-rc.2 still asks of it: answer the kernel child's primary-runtime path. The skills come from the kernel package's own `assets/`, so the shell no longer copies the four skill directories into the user data directory or validates them at start, the interpreter materialization goes with the `desktop-office` precondition it served, and a dead pre-0.2.2 tree left at the leaf (interpreter, no `runtime.json`) is cleaned up instead of being kept forever.
- Office payload moves to the engine of the 0.2.2-rc.2 line: kit 0.1.2 → 0.2.3. The provider's rename made the kit loader shim stop being staged — the build logged `no @deepseek-ai/dsh-office-to-pdf in the tree; no kit shim needed`, which would have left conversion silently unavailable; the shim now points at the new package and is staged again. The payload's pnpm assembly also shares one build-script allowlist with the runtime tree, since kit 0.2.3 adds `koffi` and a missing entry fails the payload build outright. Measured on a real window, only our layer paints at rest — the official canvas is transparent until a blank click plays its animation — so the official brand row is deliberately NOT disabled; the `dsh-tool-session-query` note now states what was measured.
- The office path is now proven through the tool itself: `office_to_pdf` answered `status: exported` with 18303 bytes. Previously only the payload's own kit had been tried, and the tool goes through the shim instead — 0.2.2-rc.2's kit anchors engine resolution at the entry the consumer resolved, so the shim (in the runtime tree, engine in the payload) could only answer unavailable; the shim now points `resolveEnginePackage` at the payload's `node_modules`. The Python-carrying payload was verified too: `load_workspace_dependencies` returned the bundled interpreter and importing docx/pptx/openpyxl succeeded. One smoke assertion also changed: an MCP entry's mount is now the kernel manager's asynchronous reconcile, so the import check polls like the create path instead of reading once and catching `starting`.
- Every blocking finding from the pre-release review is closed: the `$ENV:` syntax this line no longer resolves is gone from the placeholders and the docs, and a stored `$ENV:` value now raises a real warning (the card stops claiming "mounted" while auth fails); the read-only guard answers a coded error like the four write routes instead of throwing a bare 500 out of the handler; the card's switch is a one-field route instead of a full replace from the page-load snapshot; the `primary-runtime` link is staged beside the leaf before the old one is touched, so a refused junction no longer destroys a working link; the two CDP probes import a committed helper and run from a fresh clone; and the build's kit-shim gate asks who in the tree resolves the kit, so the next provider rename fails the build instead of silently losing the capability.
- Coverage closes out: `probe-whale` now drives the running window over CDP — the old version needed an http URL, while the desktop document is `dsh-app://app` and the host token is redacted in logs, so it could never run — and it measures how many pixels each canvas actually paints. A new `probe-settings-rail.mjs` judges the rail on a machine without a built harness checkout (row count, one glyph per row, one merged maintenance row). `plugin-mcp`'s P2s are done too: one fleet read per page, the unused exports removed, a retained cleanup record reported as such, and the edit form no longer offers a rename; `plugin-swarm`'s schema test now validates the compiled schema across all three response shapes.
- The provider page now lays its cards out two per row: configured providers fit on one screen and the catalog section no longer starts below the fold. A narrow settings pane falls back to a single column, and a long provider name ellipsizes inside its card instead of wrapping.
- Web search: AnySearch / Exa / Parallel each accept several of your own API keys (one removable chip per key), switching to the next one and falling back to anonymous when a quota is spent.
- Moves the provider title and description into the plugin's own dictionary: they are copy the kernel's page renders, and `check:graph` refuses Han characters outside a dictionary file under `src`.

## [v0.18.8] - 2026-11-09

### 中文
- 记忆插件：跨项目移动卡片前校验目标目录能解析回工作区，同一张卡的并发移动串行执行，失败时把目标端的正文与 pin 一起还原；卡片读取区分「不存在」与「读不到」，读不到的卡不再被当成新建覆盖，也不再被报告为删除成功。
- 记忆插件：`/status` 与设置页显示注入实测——每轮被预算丢掉的卡片数、被索引上限截掉的行数，以及会腐烂的引用（版本号/路径/sha/行号）与陈旧卡计数。
- 索引与卡片集合在启动时和刷新状态页时对账：幽灵话题、重复行、格式错误行不再被注入每个会话，漂移会被重建并记入事件。
- 卡片支持可选 `domain` 字段（缺省按主题键推导），索引按域分组排序，`memory_save` 回报同域的卡片数与摘要。
- 记忆召回改短语 + 词位 AND 匹配，并按别名表扩展：内置 `pwsh`/`powershell`、`pptd`/`幻灯片`、`workspace`/`工作区`/`工作目录`、`热重载`/`hot-reload`/`hmr`，可在记忆根目录的 `aliases.json` 增量追加；别名只用于读取，删除路径不受影响。
- 新增只读健康脚本 `plugins/plugin-memory/scripts/memory-health.mjs`：一次打印每个项目的卡数、注入量、丢卡数、索引溢出与腐烂引用计数，支持 `--snapshot` 冻结与 `--json`。

### English
- Memory plugin: a cross-project card move now validates that the destination resolves back to a workspace, serialises concurrent moves of one card, and restores the target's text and pin when it fails; a card read separates "absent" from "unreadable", so a card that cannot be read is never overwritten as new nor reported as deleted.
- Memory plugin: `/status` and the settings section now show what injection actually costs — the cards each budget drops, the index lines the ceiling cuts, plus counts of decay-prone references (versions, paths, shas, line numbers) and stale cards.
- The index is reconciled against the cards at boot and whenever the status is read: ghost topics, duplicated lines and malformed rows stop riding every session, and a drifted index is rebuilt and recorded as an event.
- A card may declare an optional `domain` (derived from its topic key when absent); the index groups by domain, and `memory_save` reports the domain's card count and summaries.
- Recall matches a phrase or all words of a query, and expands through an alias table: `pwsh`/`powershell`, `pptd`/`幻灯片`, `workspace`/`工作区`/`工作目录`, `热重载`/`hot-reload`/`hmr` ship by default, and `<memory root>/aliases.json` adds more. Aliases apply to reading only; deletion is unaffected.
- A read-only health script, `plugins/plugin-memory/scripts/memory-health.mjs`, prints each project's cards, injection volume, dropped cards, index overflow and decay-prone reference counts, with `--snapshot` and `--json`.

## [v0.18.7] - 2026-11-08

### 中文
- 供应商管理页（原「模型高级设置」）重做：改为 供应商列表 → 模板选择 → 创建 → 单个供应商卡片页；模型清单（或目录覆盖）与高级配置共用一次保存，返回列表前确认未保存改动，卡片内可重命名、删除供应商、设置或清除 API Key。
- 列表按「已配置 / 未配置」分段，已配置的供应商可置顶（顺序持久化）；切换设置页时内容区自动回到顶部。
- 新建供应商可从 218 个 models.dev 模板（或自定义端点）预填；供应商行显示随包的 188 个品牌 logo（新增 google / microsoft / aws / antgroup）。
- 每个模型行可测连通性：新增 host 探针路由发送真实最小请求，密钥不出主机、拒绝跨源重定向、20 秒超时，失败按错误码本地化。

### English
- Provider manager (formerly "Advanced models") reworked: the page is now a provider list → template picker → create → per-provider card; the model list (or catalog overrides) and the advanced configuration share one save, leaving the list asks before discarding a draft, and the card can rename/delete the provider and set or clear its API Key.
- The list is split into configured and unconfigured providers, configured rows can be pinned to the top (order persisted), and switching settings sections returns the pane to the top.
- A new provider can be prefilled from 218 models.dev templates (or a hand-typed endpoint); rows show the 188 bundled brand logos (google / microsoft / aws / antgroup added).
- Each model row can run a connectivity test: a new host probe route sends the real minimal request without the key leaving the host, refuses cross-origin redirects and times out at 20 s; failures are localized by code.

## [v0.18.6] - 2026-11-07

### 中文
- 并行子代理：在 run_code 程序内发起的批次改为交给后台任务执行，程序超时不再连带中止子代理，结果照常回传。

### English
- Swarm plugin: a batch started inside a run_code program now runs as a host background job, so the program's deadline no longer kills the batch with its subagents and the report still comes back.

## [v0.18.5] - 2026-11-06

### 中文
- 用量统计页新增自定义导航图标、当年年份底纹和更大的方形热力格，并重做趋势图样式；颜色随主题变化。

### English
- Usage statistics adds a custom navigation icon, current-year watermark, larger square heatmap cells, and a theme-aware redesigned trend chart.

## [v0.18.4] - 2026-11-06

### 中文
- 推理等级滑块：换档不再瞬移。位置改由弹簧驱动（约 150ms 收敛，带轻微回弹），拖动、点击和方向键都是连续位移，不再一格一跳。整条轨道铺上由确定性哈希生成的星空栅格——每一档都有，最低档也有一小片在闪，越往右越密，滑块之前的区域比之后亮，所以低档不再是「什么都不动」。最顶档把它们推成一次爆发：加色混合的粒子从滑块边缘向外扩散、滑块放大并带上同色光晕、底色加深而不是变淡（浅色主题下变淡等于把轨道往白色卡片里兑，整条发白）。顶档按档位列表的最后一档判定，不是按位置阈值，所以六档模型不会把倒数第二档当成顶档；单档模型不触发。原先那排从右往左匀速平移的方块去掉了，它读起来像传送带而不是星空。开启「减少动态效果」时不跑动画循环，只画一帧静态星野，位置直接落位。

### English
- Effort slider: changing level no longer teleports. The position is driven by a spring (~150ms settle, slight overshoot), so a drag, a click and the arrow keys are all continuous movement instead of a one-notch jump. The whole track carries a starfield lattice derived from a deterministic hash — every level has one, the lowest included (a handful of squares still twinkle there), denser toward the right, brighter before the knob than after it, so the bottom of the scale is no longer a dead bar. The top level pushes all of it into a burst: additively blended sparks fly out of the knob's rim, the knob swells with a halo of the level's own colour, and the bar deepens instead of fading (in the light theme a fade mixes the track toward the white card and the whole thing reads as washed out). The top level is decided by the level LIST's last entry rather than by a position threshold, so a six-level model does not treat its second-to-last level as the top one, and a single-level model never bursts. The old row of squares sweeping right to left is gone — it read as a conveyor rather than as a sky. Under reduced motion no animation loop runs: one static frame of the same starfield is painted and the position lands directly.

## [v0.18.3] - 2026-11-05

### 中文
- 代码图谱：新增 Kotlin、Swift、Dart、Scala、Elixir、Lua、Zig、R、Julia、Haskell、Objective-C、Groovy 十二门（六门随包、六门按需下载），以及 Terraform/HCL、Vue / Svelte / Astro 组件与 SQL / Prisma / GraphQL：组件读取其代码块（`<script>` 或 Astro 的 `---` frontmatter），SQL 识别 `CREATE TABLE/VIEW/FUNCTION` 及表间引用，Prisma 与 GraphQL 识别 model/type/enum 等块及其字段类型引用。`codegraph_context` 直接返回声明所在行的源码（带行号，可照着改），不再只给位置；检索支持按名称分词命中（`ruler` 能搜到 `diffRulerMarks`）与 `kind:` / `path:` / `lang:` / `name:` 过滤；索引会按 `.gitignore` 跳过文件、识别生成文件，并在设置页分别报告被忽略与生成的文件数；`codegraph_find` 的每一行都直接给出可复制的声明 id，同一个名字在类型、模型与迁移里各有一份声明时，不必再靠搜索挑一个来问影响面。`new Widget()` 这类构造调用现在计入引用（此前只有函数/方法调用算，导致最常用的类被报成「0 处引用」）。Scala、Elixir、Zig、Julia、Haskell、Groovy 六门改为按需下载（随内核发布提供、下载后校验哈希），安装包因此小了约 13MB；其余常用语言（含 Kotlin、Swift、Dart、Objective-C、Lua、R）仍随包提供。三件工具不再要求 web 侧的连接服务，因此没有窗口的会话（headless / TUI）里也能用。
- 跟随内核线 0.2.2-rc.1。三十八个内核包逐个解包比对：34 个有改动、4 个逐字节相同，改动面主要是六种新语言的界面文案；我们 import 的 23 个包里 0 个符号丢失、15 个声明有变。真正的适配只有一处源码——`plugin-rewind` 的会话投影：`ProjectionDefinition` 改成两个泛型（折状态类型不再查表），`SessionProjectionStateMap` 已被删除，`register` 的返回值从 disposer 变成 `ProjectionHandle`（用它的 `dispose()` 收尾）。另有一处测试把 primitives 的 peer 版本写死在旧线上，改成读根 manifest 的当前线。还有一类新的依赖面：内核包开始把兄弟包声明成 peer（`dsh-scope`、`dsh-attachment`、`dsh-util-time`），而本仓按 `--legacy-peer-deps` 安装不装 peer，没有显式声明的插件会在建包或运行期找不到它们；已在这 12 个插件的 devDependencies 里补齐。CI 的 Node 从 22 提到 24.9（0.2.2 的 engines 下限，且构包会把运行中的 node 打进产物）。
- 设置栏图标：内核把默认图标移进了图标格子，我们的规则随之改为按类名隐藏，八个插件的副本一起修正，不再出现两个图标。
- 演示文稿：skill 里多了一节设计系统——两个版式族怎么选、配色纪律（单 accent、面积上限、按「文字是否压在色上」判对比度）、数据大字报、图片取景、讲稿写进备注页、中文文案要求，以及导出前十条自检清单。新增品牌色换算：给一个 `#RRGGBB`，在 OKLCH 里换算成模板的六个颜色槽（背景/正文/accent/表面/次要/muted），用 WCAG 对比度做门禁（正文 ≥ 7:1、accent ≥ 3:1、次要与页脚 ≥ 4.5:1），任何被调整的地方都逐条报出；换算结果直接给出可粘贴的 `theme.colors` 块，模型不再自己算颜色。颜色与版式解耦：模板面板底部多一行「配色」，提供「模板自带」与十套命名配色（六套杂志风、四套瑞士风，含一套深色），带三格色卡预览；旁边可直接填品牌色（格式不对时按钮禁用并提示）。只换颜色、不换版式。模型也可用新工具 `ppt_set_colours` 把用户口头给的品牌色或选中的配色记到本会话；模式开着但还没定颜色时，skill 要求先问一次「有没有品牌色」。品牌色与配色都随会话的 PPT 模式保存，切换模板不会清掉；**关掉胶囊不丢配色**（关的是模式，不是这份 deck 的颜色），再开回来还在；PPT 模式没开时先给品牌色也会被记下，开模式即生效；「常规主题」（未选模板）同样带着这套配色。渲染也认这两个值：清单没写 `theme` 时按「品牌色 > 配色库 > 模板自带」补上，所以模型漏写也不会掉色（写了则以清单为准）。
- 撤回：确认后立即返回，不再等待快照库的全库清理（清理改为后台合并执行）；插话消息首次渲染时不再报错。
- Git 面板：状态列表的顺序改成与 VS Code 一致——「暂存的更改」在上、「更改」在下。原因很直接：暂存区才是提交按钮作用的那一半，读者先看它；原来把工作区放在上面，暂存之后那一块读起来像是「已经提交过了」。两个分区各自带数量标题，且只在有内容时出现（空分区不再显示「（0）」这种空标题）。「还原全部」跟着「更改」走。
- 待办提醒：错过的提醒现在会被明确标注，并且能看出还积压了几条。之前的行为是「只要时间过了就一直等着」（没有过期窗口，程序关着也不影响，第二天启动照样会提醒），但提醒卡片只印一个 `09:00`——第二天 11:30 才看到时，它读起来像是刚刚准点响的；现在跨天会印完整日期（`2026-11-04 09:30`），标题改成「错过的提醒」，右上角还会说「还有 N 条」。积压按提醒时间从早到晚排队，最早的那条先响；用户点了完成、推迟或关闭才算处理掉。

### English
- Code graph: Kotlin, Swift, Dart, Scala, Elixir, Lua, Zig, R, Julia, Haskell, Objective-C and Groovy are now indexed (their grammars ship inside the plugin), as are Terraform/HCL, Vue, Svelte and Astro components and SQL, Prisma and GraphQL schemas (a component's `<script>` block and SQL's `CREATE TABLE/VIEW/FUNCTION` objects, plus which tables each file references); `codegraph_context` now returns the declaration's own source, line-numbered and ready to edit, instead of only its location; search matches a name's word parts (`ruler` finds `diffRulerMarks`) and accepts `kind:` / `path:` / `lang:` / `name:` filters; indexing honours `.gitignore`, recognises generated files, and reports the ignored and generated counts separately in settings; every `codegraph_find` row prints the declaration id to hand straight to `codegraph_impact`, so a name that is declared once per notation needs no search to disambiguate. A constructor call (`new Widget()`) now counts as a reference — it did not, which made the most-used class in a repository answer "0 call sites". Scala, Elixir, Zig, Julia, Haskell and Groovy download on request instead (shipped beside the kernel release, hash-verified), which takes ~13 MB out of the installer; every other common language — Kotlin, Swift, Dart, Objective-C, Lua, R included — still ships inside the plugin. The three tools no longer require the web-side connection service, so a session with no window (headless / TUI) can use them.
- Follow the 0.2.2-rc.1 kernel line. Unpacking all kernel packages: 34 changed, 4 byte-identical, and the bulk of the delta is six new UI locales. Of the 23 packages we import, no symbol disappeared and 15 declarations changed. Exactly one source adaptation was needed — `plugin-rewind`'s session projection: `ProjectionDefinition` now takes two generics (the fold's state is no longer looked up in a map), `SessionProjectionStateMap` is gone, and `register` answers a `ProjectionHandle` instead of a disposer, so teardown goes through its own `dispose()`. One test had pinned the primitives peer version to the old line and now reads the followed line from the root manifest. A new dependency shape also appeared: kernel packages declare their siblings as peers (`dsh-scope`, `dsh-attachment`, `dsh-util-time`), and this repo installs with `--legacy-peer-deps`, which installs no peers — so a plugin that reaches that code fails at bundle or load time unless it declares them; twelve plugins now do. CI's Node moves from 22 to 24.9, the engines floor of this line and the version the runtime build packs into the artifact. One build blocker came with the move: the lockfile reader matched kernel packages by path prefix, so npm's new nested copies of the vendored packages counted as a second kernel version and refused every runtime build — it now matches the package name, in the one place both the CLI and the test read.
- Settings rail: the kernel moved its default glyph into an icon cell, so the hiding rule now targets that cell; all eight copies are fixed and no row shows two icons.
- Presentations: the skill gains a design-system section — how to choose between the two layout families, palette discipline (one accent, an area ceiling, contrast judged by whether text sits ON the colour), data slides, image framing, speaker notes in the notes field, Chinese copy rules, and a ten-item pre-export checklist. Brand-colour derivation is new: given one `#RRGGBB`, it produces the template's six colour slots (background / text / accent / surface / secondary / muted) in OKLCH and gates them on WCAG ratios (body ≥ 7:1, accent ≥ 3:1, supporting text ≥ 4.5:1), reporting every adjustment it had to make, and hands the model a pasteable `theme.colors` block instead of colour maths. Colour is now decoupled from layout: the template panel grows a 配色 row offering the template's own colours and ten named colourways (six magazine, four Swiss, one dark) with a three-pane swatch, plus a brand-colour field that disables the apply button while the value is malformed — colours change without touching the page geometry. A new `ppt_set_colours` tool records a brand colour or colourway the user states in conversation, and the skill asks once for a brand colour when the mode is on and no colours are set. Both values are stored with the session's PPT mode and survive switching templates; turning the capsule OFF keeps them (the switch turns the mode off, not the deck's colours), and a brand colour stated while the mode is still off is recorded and takes effect the moment the switch goes on. Rendering honours them as well: a manifest that writes no `theme` takes the session's colours (brand over colourway over the template's own), so a model that omits the block cannot silently drop the user's colour choice — a manifest that writes its own `theme` still wins.
- Recall: the confirmation returns at once instead of waiting for a whole-store snapshot cleanup, which now runs in the background and coalesces; a steering row no longer errors on its first render.
- Git panel: the status list now reads top-down the way VS Code orders it — 暂存的更改 (staged) above 更改 (changes). The staged half is what the commit button acts on, so it is what the reader is deciding about; the old order put the working tree first, which read as "already committed" once something was staged. Each section carries its own count and appears only when it has rows (no more "（0）" heading over an empty section), and the 还原全部 control stays with 更改.
- Todo reminders: a missed reminder is now labelled as one, and the backlog behind it is visible. The behaviour was already "wait indefinitely" — there is no expiry window, so a reminder whose time passed while the app was closed still rings on the next start — but the notice printed a bare `09:00`, which read as an on-time ring when seen at 11:30 the next morning. A reminder from another day now prints its full date (`2026-11-04 09:30`), the title says 错过的提醒 (missed reminder), and the header adds "N more waiting". The queue is ordered oldest first, and a reminder stays armed until the user marks it done, snoozes it or dismisses it.

## [v0.18.2] - 2026-11-03

### 中文
- 归档插件：删除改为先进回收站，回收站支持多选批量还原与彻底删除、删除时可选「先停止运行中的会话」；新增保留策略（7/15/30/90 天或永久、启动清理、立即清理与用量统计）与每次删除/还原/彻底删除/策略变更的审计日志；读不出的策略文件按「永久保留、不自动清理」处理。
- 待办板：任务可以设截止日期、清单、优先级、子任务与重复规则，页面加了今天/逾期/即将/已完成/全部视图、清单侧栏与批量操作，卡片显示逾期数与今日数；模型侧新增 `todo_update`，`todo_add` 可写新字段，`todo_list` 可按清单与截止区间过滤。
- 更新流程：确认弹窗前不再留下「正在检查」卡片，点「立即更新」立刻显示下载状态，换源时回到不定状态而不是留着上一个源的百分比。
- 工作台插件：侧栏面板列表的「更多」菜单新增「在工作台里新建插件」，用来进入创造模式并带上工作台专用的开场提示（按界面语言取字典文案）；宿主半边把座位契约装成 `dsh-app-workbench-card` 技能，产出的插件据此注册进卡片与页面两个座位。技能正文自带完整的座位声明与 owner props 名单，并写明打包挂载归 `cordis-plugin-development`、数据落在 `$DSH_HOME/storages/<plugin-name>/`、宿主路由走会话连接，因此不指向任何仓库路径，在任意工作区里都够用。

### English
- Archive plugin: a deletion now moves the session into the trash first, the trash supports batch restore and batch purge plus a "stop running sessions first" option, and the page gains a retention policy (7/15/30/90 days or for ever, startup sweep, sweep-now and usage) plus an audit log with one line per delete/restore/purge/settings action; a settings file that cannot be read means "keep for ever, sweep nothing" rather than a 30-day policy nobody chose.
- Todo board: tasks now carry a deadline, list, priority, steps and a repeat rule; the page gains today/overdue/upcoming/done/all views, a list rail and batch actions, and the card shows today's and overdue counts. The model gets a `todo_update` tool, `todo_add` can write the new fields, and `todo_list` filters by list and deadline window.
- Updater: the "checking" card no longer stacks under the confirm dialog, the download state appears as soon as the button is pressed, and a source change goes back to indeterminate instead of keeping the previous source's percentage.
- Workbench plugin: the sidebar panel list's More menu gains "Create a plugin in the workbench", which opens Creator mode with a workbench-specific prompt taken from the dictionary in the active language; the host half now installs the seat-contract skill `dsh-app-workbench-card`, so the plugin it produces registers into both of the container's card seats. The skill body carries the declaration and the owner-prop list itself and says where everything else lives (packaging is the `cordis-plugin-development` skill, data goes to `$DSH_HOME/storages/<plugin-name>/`, host routes ride the session connection), with no repository path in it — so it works from any workspace.

## [v0.18.1] - 2026-11-02

### 中文
- 关于页「操作」的三个按钮改为并排：它们同级、没有先后，竖排读起来像步骤清单。
- 代码图概览里的计数改成量级（`~360 files`、`~5.8k symbols`），一次普通编辑不再改动这段文本，因此不再触发内核重发整份运行时上下文快照。
- 工作台待办：卡片改为标题、今日大数字、进度环与本周条；页面换成卡片式月历——日期大字居中、任务压底、今天整格浅绿、相邻月份灰显，配手绘日历插图；周视图按周一在前，年图附完成摘要；点日历某天弹窗为那天写待办，悬停显示当天事项；提醒在任意界面弹出（应用内），删除待办会回退那天的「新增」；返回工作台改为小按钮并修好其在窗口拖动带上点不动的问题。
- Git 面板 diff 预览：右侧变更标尺现在与代码行严格对齐。此前它作为滚动容器的兄弟节点按**视口高度**铺开、且不随内容滚动，色块被压缩且静止，长 diff 里指的位置和实际改动完全对不上。
- 模型设置里点一次「添加」就会立刻出现一行自定义请求头（此前第一下没有反应、要点第二次），「恢复默认」也不再让输入框留着旧值；长对话流式输出时设置页侧栏不再逐字重排，鲸鱼背景也不再每 250 毫秒重建一次填色表。
- 代码图谱的概览把符号数改用「约 360 个文件、约 5.8k 个符号」这样的量级，不再让每轮索引都改动计数；装上一个语言语法后会立刻重建该语言的索引，不再等到下次重启；删除某个项目的图谱后，图谱页会告诉你去设置里重建或在该项目里打开一个会话，而不是一直转圈。
- 插件市场打开时先显示上次的目录、在后台更新，不再等 6 小时后的第一次加载转圈三五秒；刷新失败会在面板上说明原因而不是只说「正在更新」；技能包下载有了大小上限；某个源暂时挂掉时保留它原有的条目并在下次重试，不再整源消失 6 小时；模型侧安装需要构建的包被拦下后，面板的「允许构建并重试」也能用上。
- 往记忆卡里粘贴密钥会被拒绝保存，不再把明文密钥写进每次会话都会注入的文件；导出文档或配置到已存在的文件前会先要求确认，`pdf_edit` 也不再允许把结果写回源文件；PPT 与 PDF 的内置技能不再覆盖用户从市场装的同名技能。
- 回滚（rewind）不再在超时后继续改写磁盘，被裁掉的撤销副本会让「已恢复」改报部分覆盖；用量统计在日志格式升级那一次不再把同一条消息数两遍；hook 条目要么整条生效、要么整条不生效，不会再出现「界面说没挂上、实际已经在拦」；子代理批量任务遇到网络瞬断会重试而不是整批按失败收尾；Git 面板在 macOS 从 Finder 启动时也能找到 git；删除归档会话前会核对目录名。

### English
- The About page's three maintenance actions now sit side by side: they are peers with no order between them, and a column read as a list of steps.
- The code-graph overview now states its counts as magnitudes (`~360 files`, `~5.8k symbols`), so an ordinary edit no longer changes the text and no longer makes the kernel re-append the whole runtime-context snapshot.
- The workbench todo board: a title, today's figure, a progress ring and a week strip on the card; the page becomes a card calendar — large centred dates, tasks along the bottom, today washed in green, neighbouring days muted — with a hand-drawn calendar illustration; the week runs Monday first, the year map carries a summary, pressing a day opens a dialog to write for it, hovering one lists its tasks; a reminder now rings on any surface in the app, deleting a task takes it back off that day's added count, and the back control is a small button again — one that can actually be clicked, since the previous link sat inside the window-drag strip.
- Git panel diff preview: the change ruler now lines up with the code rows. It used to be a sibling of the scroll container, so it spanned the VIEWPORT height and stood still while the diff scrolled — the marks were compressed into the visible area and pointed at lines that were not there.
- Adding a custom header row in the model settings now appears on the first click, restore-default no longer leaves the old value in the box, and a long streaming answer no longer makes the settings rail re-lay-out per character or the whale rebuild its colour table four times a second.
- The graph overview reports its counts in magnitudes ("~360 files, ~5.8k symbols") so a re-index no longer churns the snapshot; installing a language grammar re-indexes that language immediately instead of waiting for a restart; and a project whose graph was deleted now says where to rebuild it instead of spinning.
- The market shows the previous catalog immediately and refreshes behind it, so the first open after six hours no longer sits on a spinner; a failed refresh says why instead of claiming it is updating; skill downloads are size-capped; a source that is briefly down keeps its rows and is retried on the next open; and "allow the build and retry" now works for packages the model tried to install.
- Secrets pasted into a memory card are refused instead of being written to a file that is re-injected into every session; exporting a document or a backup onto an existing file asks first, and pdf_edit no longer accepts its own source as the output; the built-in PPT and PDF skills no longer overwrite a same-named skill the user installed from the market.
- Rewinding no longer keeps writing files after its deadline, and a trimmed undo copy makes the recall report partial coverage instead of full; usage statistics no longer count one message twice across a log-format upgrade; a hook entry is either fully mounted or not at all, never "reported off while blocking"; a batch of subagents retries a dropped connection instead of failing the whole batch; the Git panel finds git under a Finder launch on macOS; and deleting an archived session checks the directory name first.

## [v0.18.0] - 2026-10-30

### 中文
- 跟随内核线 0.2.1-rc.5：三十八个内核包逐个解包比对，三十五个与 rc.4 逐字节相同，改动只在 client-ui-chat 的思考内容展示（新增 `rawText`、`text` 改为展示用文本，我们不注册该槽）与 client-modules、client-ui-sidebar 各一行的构建戳，因此这一步只是依赖换线，没有源码适配。

### English
- Follow the 0.2.1-rc.5 kernel line: unpacking all thirty-eight kernel packages, thirty-five are byte-identical to rc.4 and the only edits are client-ui-chat's reasoning display (a new `rawText`, `text` now display-ready — a slot this suite does not register) plus one build stamp each in client-modules and client-ui-sidebar, so this step is a dependency move with no source adaptation.

## [v0.17.9] - 2026-10-28

### 中文
- 跟随内核线 0.2.1-rc.4：三十八个内核包逐个解包比对，三十五个与 rc.3 逐字节相同，只有 client-modules、client-ui-conversation、client-ui-sidebar 三个的 `lib/` 有改动，都不触及本仓使用的工具、提示词与会话接口，因此这一步只是依赖换线，没有源码适配。
- 构建：`kernel-line.mjs --resolve` 与其他构建入口现在共用同一个内核版本解析规则（先读 `package-lock.json`），发版文档同步说明「只改套件时内核不随 npm `next` 漂移」。
- 插件市场默认目录源换成 jsDelivr 上的 format-1 索引（`dsh-plugin-catalog/index.json`，约 610 KB 压缩传输），一次请求即可打开面板；原来走腾讯镜像的 metadata + tarball 两跳退为可手动添加的源，仍是完整目录。新增该索引格式的解析与契约测试。
- 套件工具描述瘦身：`swarm` 的参数说明不再重述代码自己会报的错（组合规则、重复条目、provider 能力），`codegraph_find` 的匹配与「稍后再问」说明交给参数说明和结果里的 note；行为与 schema 未变，只减字。

### English
- Follow the 0.2.1-rc.4 kernel line: unpacking all thirty-eight kernel packages, thirty-five are byte-identical to rc.3 and only client-modules, client-ui-conversation and client-ui-sidebar carry `lib/` edits — none touching the tool, prompt or session interfaces this repository uses, so this step is a dependency move with no source adaptation.
- Build: `kernel-line.mjs --resolve` and the other build entry points now share one kernel-version rule (the committed `package-lock.json` first), and the release docs state that a suite-only release keeps the pinned kernel instead of following npm `next`.
- Market catalog now opens from the format-1 index on jsDelivr (`dsh-plugin-catalog/index.json`, ~610 KB compressed) in a single request; the Tencent-mirror metadata + tarball transport is no longer a preset source but stays addable and remains the complete directory. Adds the parser and contract coverage for the index format.
- Suite tool descriptions trimmed: `swarm`'s parameter prose no longer restates what the code already throws (composition rules, duplicate entries, provider capabilities), and `codegraph_find` leaves matching and "ask again in a moment" to its parameter description and the result's own note; behaviour and schemas unchanged, words removed only.

## [v0.17.8] - 2026-10-26

### 中文
- 代码图：未提交的开发修改在任意工具结果后被增量索引，索引期间的新修改会补跑一次；概览与三个工具的文本不再夸大完整性与关系语义。
- 启动页优化品牌与进度信息层级、点阵鲸鱼清晰度及小窗口步骤布局，同时保留启动、暂停和失败恢复行为。
- 构建：运行时构建改从仓库提交的 `package-lock.json` 取内核版本，不再跟随 npm `next`；并为套件插件声明的每个内核 peer 写入精确版本覆盖，避免范围 peer 把更新的内核拉进同一棵树。
- 构建：克隆上游源码时，分支不存在会回退到同名 git tag，两者都缺失时给出可操作的错误，而不是让六个平台都死在 clone 上。

### English
- Code graph: uncommitted edits are indexed incrementally after any tool result, a change made during a pass buys a compensating one, and the overview and tool text no longer overstate completeness or relation semantics.
- Startup: refine brand and progress hierarchy, whale clarity, and small-window steps while preserving boot, pause, and failure recovery.
- Build: the runtime build takes the kernel version from the committed `package-lock.json` instead of following npm `next`, and pins every kernel peer the suite declares, so a range peer can no longer pull a newer kernel into the same tree.
- Build: cloning the upstream source falls back to a same-named git tag when the branch is missing, and fails with an actionable message when neither ref exists instead of dying in `git clone` on all six platforms.

## [v0.17.7] - 2026-10-26

### 中文
- 代码图谱：设置页侧栏改用图谱专用字形（三节点连边），不再与其它未映射行共用默认齿轮。
- Git 面板：图片文件（svg/png/jpg/gif/webp/bmp/ico/avif）在预览区直接显示画面并可点击放大，不再显示一行 "Binary files … differ"；仓库位于子目录时，文件列表与差异读取不再错位或显示为空；图谱里的“返回图谱”改为标准按钮并去掉箭头。
- 网络搜索：启动程序后再打开或关闭代理软件时，抓取不再报“resolves to a non-public IP address”，解析结果一变就立即重新判定并改走加密 DNS。

### English
- Code graph: the settings rail now paints the graph's own three-node glyph instead of sharing the default gear with every section the shell does not map.
- Git panel: image files (svg/png/jpg/gif/webp/bmp/ico/avif) now render in the preview pane with click-to-zoom instead of a lone "Binary files … differ" line, a repository opened from a subdirectory no longer lists files against one base and reads diffs against another, and the graph's back link is a real button without the arrow glyph.
- Web search: starting or stopping proxy software after launch no longer breaks fetching with "resolves to a non-public IP address" — a changed answer now re-runs the resolver verdict on the spot instead of waiting out its 10-minute window.

## [v0.17.6] - 2026-10-26

### 中文
- 修复记忆卡里出现双花括号就整个模型无法使用：注入记忆内容的那段提示词此前会被当成变量模板解析，卡片里只要写了任何模板语法（例如微信小程序的 `bindXXX="{{KEY}}"`），每次组装提示词都会报错，新建与恢复会话都一样。该段现在明确声明不做变量替换，卡片原文按原样进入上下文。

### English
- Fix a memory card containing double braces making the model unusable: the section that injects saved memory was parsed as a variable template, so a card quoting any template syntax (a WeChat mini-program `bindXXX="{{KEY}}"`, for example) failed every prompt assembly — new session and resumed alike. That section now declares itself exempt from variable substitution, so card text reaches the context verbatim.

## [v0.17.5] - 2026-10-25

### 中文
- 修复代码图谱无法生成：树解析库此前以运行时查找的方式加载，而运行时不会安装插件的依赖，于是每次索引都报「找不到 web-tree-sitter」。现在改为在打包时并入插件自身，安装后不再依赖任何外部模块。

### English
- Fix the code graph failing to build: the parser library was loaded by a runtime lookup, but the runtime never installs a plugin's dependencies, so every index attempt reported "cannot find web-tree-sitter". It is now bundled into the plugin itself, so an installed copy needs no external module.

## [v0.17.4] - 2026-10-24

### 中文
- `npm run dev` 启动前会重建所有源码已改动的套件插件，不再让开发运行悄悄加载上一次的构建产物。此前 `npm start` 只编译 `src/`，而插件是通过自己的 `lib/` 加载的，改了插件源码却没重建时，运行的是旧包。
- Git 面板的变更标尺不再把两段改动之间的未改动行算进色块长度。原来相距不足 4 行的两段改动会合并成一个色块，把中间的空白也涂成「已改动」——一段三行的修改看起来和一大段一样长。现在每段连续改动各画一个色块，中间的空白如实留空。
- Git 页现在占满整个面板并隐藏对话输入框，目录行和「还原全部」都带还原操作，不用再逐个文件点。撤回确认框的文件列表有了高度上限与滚动，此前改动文件多时会把确认按钮挤出屏幕。
- 跟随内核线 0.2.1-rc.3：七十个内核包比对下来六十五个只改了版本号，五个有真实改动（新增 entry-customization 装配行、agent-preset 的返回类型、遥测字段与一处草稿初始化选项），逐一核对后没有一处打到本仓代码，因此这一步只是依赖换线，没有源码适配。
- 新增代码图谱插件（首次随包发布）：每个项目建一份独立的图库，用 tree-sitter 解析源码里的文件、符号与它们之间的调用、继承、实现、类型引用和文档引用关系，存在内核自己的 SQLite 里，随代码改动增量更新。它给模型三个工具——查一个符号在哪儿、改一处会波及哪些地方、读一个符号的上下文与解释它的文档，另加一个可选的项目概览在会话开始时注入，让模型先知道项目的骨架再决定读哪些文件，而不是逐个打开试探。八种常用语言的语法随插件发布，其余在设置页按需下载；索引分阶段让出事件循环，大仓库不会卡住界面；查询结果被截断时会明说，不会把 40 条当成全部。侧边栏和会话页各有一页可视化：一页列出所有建过图的项目与各自的新鲜度，另一页把当前项目的文件与引用画成图；回到一个项目就自动开始建图，设置页可以单独删除某个项目的图谱来释放磁盘。
- 设置页把「代码图谱」排到「维护设置」与「关于 DSH-APP」之前，于是最后三行读作：代码图谱 → 维护设置 → 关于。
- 关闭窗口时的渲染进程报错不再刷满日志：注入脚本前会确认窗口的渲染帧仍可响应，而不再只看窗口对象是否已销毁。此前每次关窗都会打印一条 `Render frame was disposed before WebFrameMain could be accessed`，对话框与遮罩同步都受影响。
- 套件提示词去重：并行子代理把「什么时候用」留在会话段、「怎么用」全部交给工具描述，记忆卡的生命周期规则由工具描述与会话段共用同一份文本，市场安装的两条规则同理，代码图谱三个工具的说明与启动概览也各自收紧——实测每轮少约 1900 个字符的系统提示词。

### English
- `npm run dev` now rebuilds every suite plugin whose sources changed before it launches, instead of letting a dev run quietly load the previous bundle. `npm start` only compiled `src/`, while a plugin loads through its own `lib/`, so an un-rebuilt plugin ran the old package.
- The Git panel's change ruler no longer counts the unchanged lines between two edits into a mark's length. Two runs closer than four lines used to merge into one mark, painting the gap as changed, so a three-line edit looked as long as a whole block; each contiguous run now gets its own mark and the gaps stay empty.
- The Git page now takes the whole pane and hides the chat composer, and both directory rows and a "restore all" control carry a restore action, so a tree no longer takes one click per file. The recall dialog's file list is bounded and scrolls; before, a change touching many files pushed the confirm button off screen.
- Follow the 0.2.1-rc.3 kernel line: comparing all seventy kernel packages, sixty-five changed only their version while five carried real edits (a new entry-customization composition row, an agent-preset return type, telemetry fields and one draft-initialization option) — none of them reach this repository's code, so this step is a dependency move with no source adaptation.
- New code graph plugin (first shipped release): one library per project, parsed with tree-sitter into files, symbols and the calls, inheritance, implementations, type references and documentation references between them, stored in the kernel's own SQLite and updated incrementally as code changes. It gives the model three tools — find where a symbol lives, see what a change would reach, and read a symbol's context along with the documents that explain it — plus an optional project overview injected at session start, so the model knows the project's shape before deciding which files to open instead of probing one at a time. Eight common grammars ship with the plugin and the rest download on demand from settings; indexing yields the event loop in stages so a large repository does not freeze the window; a cut-down answer says so rather than passing 40 rows off as the whole list. Two visual surfaces accompany it: one page in the sidebar lists every project that has a graph with its freshness, another draws the current project's files and their references; entering a project starts indexing on its own, and settings can delete one project's graph to reclaim disk.
- The settings rail now orders 代码图谱 before 维护设置 and 关于 DSH-APP, so the last three rows read: code graph, maintenance, about.
- Closing a window no longer fills the log with renderer errors: an injected script now checks that the window's render frame can still answer instead of only that the window object exists. Every close used to print `Render frame was disposed before WebFrameMain could be accessed`, from both the themed dialog and the overlay sync.
- Suite prompts deduplicated: the swarm section keeps only "when to use" and leaves "how" to the tool description, the memory card lifecycle rules are one shared string referenced by both the guidelines and the save tool, the marketplace's two install rules likewise, and the code graph's three tool descriptions and startup overview were each tightened — measured, about 1,900 fewer system-prompt characters per turn.

## [v0.17.3] - 2026-10-22

### 中文
- 会话归档新增「恢复」：每个会话和每个项目分组都有自己的恢复按钮，把会话移出归档集，重新出现在列表里。恢复只移除归档记录、不碰日志文件，所以没有确认框——随时可以再归档回去。
- Git 面板的变更标尺改为严格按变更行数占全文的比例绘制。原来 2px / 0.6% 的下限会让一行的改动看起来和一大段一样长，长文件里所有色块长得都一样，反而看不出哪里改得多。点击热区改用伪元素外扩，细小的色块仍然可点。
- 并行子代理与智能体团队现在共用一套委派规范：批量子代理的提示词移出人格区、紧跟在团队策略之后渲染，并明确把有序、需要中途审核的交接交给团队工具。启用团队能力时额外追加一段触发条件说明——有先后依赖的工作归团队，互相独立的铺开归批量。
- 新增两个验证工具：`probe-diff-ruler.cjs` 测量色块的真实绘制比例，`probe-swarm-team-prompt.mjs` / `probe-team-section-mount.mjs` 在真实内核上验证两段提示词能同时组装并按预期顺序渲染。

### English
- Session archives gain Restore: every session and every project group has its own button, which drops the session from the archive set so it lists again. Restoring removes the archive record and never touches the log, so it carries no confirm dialog — archiving again undoes it.
- The Git panel's change ruler now draws each mark at the true fraction of changed lines. The old 2px / 0.6% floor made a one-line change look as long as a whole block, so on a long file every mark looked alike and the ruler stopped showing where the bulk of a change sat. The click target moved to a pseudo-element overhang, so small marks stay clickable.
- Batch subagents and Agent Teams now share one delegation policy: the batch prompt section moves out of the persona band to render right after the Team policy, and hands ordered, reviewed work to the Team tools. A trigger section is added when Agent Teams is present — work with dependencies belongs to the Team, independent fan-out to the batch.
- Adds two verification tools: `probe-diff-ruler.cjs` measures a mark's true painted proportion, and `probe-swarm-team-prompt.mjs` / `probe-team-section-mount.mjs` verify on a real kernel that both prompt sections assemble together in the intended order.

## [v0.17.2] - 2026-10-22

### 中文
- 内置用量 / 充值页现在会带客户端身份请求头（版本、语言、时区偏移、桌面平台标识）。之前只注入部署头，平台始终把桌面端当成普通网页；时区与语言按每次请求采样，页面开着的过程中切语言或遇到夏令时都能跟上。
- 该页的存储改为按账号复用：同一账号重开后是同一份存储，不同账号绝不共用。因此「知道了」横幅、时区选择、时间维度这些页面偏好不再每次打开都被重置。
- 补上退出侧的凭证清理。存储变成持久化之后，会话 cookie 会落在磁盘上，而原来只有更新安装前才清理，正常退出、托盘退出和四处重启都绕过去了。现在退出、重启与两条安装路径都会先等待清理完成，再移交进程。
- 修掉两个会随持久化放大的老问题：下载拦截监听器原来每次打开都注册一遍，同一份持久存储上会一直累积；嵌入视图的导航判定改用了非废弃的事件对象，否则 Electron 移除旧参数后会静默地永不关闭视图。
- 嵌入页的凭据校验补上主框架身份比较：同源子框架的 URL 与主框架完全一样，只比 URL 挡不住它。

### English
- The embedded usage / top-up page now carries the client-identity headers (version, language, UTC offset, desktop platform). Only deployment headers used to be injected, so Platform always saw the desktop app as an ordinary web page; the offset and language are sampled per request, so a language switch or a DST change while the page is open still reports the truth.
- That page's storage is now keyed to the account: the same account reopens the same storage, and two accounts never share one. Page preferences — the "知道了" banner, the timezone choice, the date range — therefore survive reopening instead of resetting every time.
- Adds the credential cleanup on the exit side. Once the storage is persistent the session cookie lands on disk, and cleanup used to run only before an update install, so an ordinary quit, a tray quit and all four restart paths went past it. Quitting, restarting and both install paths now await the cleanup before the process is handed over.
- Fixes two older problems that persistence would have amplified: the download refusal was registered once per open and accumulated forever on a reused persistent session, and the embedded view's navigation check now reads the non-deprecated event object — with the old positional arguments removed, the view would have silently never closed.
- The credential check for that page gains a main-frame identity comparison: a same-origin subframe has exactly the main frame's URL, so comparing URLs alone could not refuse it.

## [v0.17.1] - 2026-10-21

### 中文
- Git 面板的树形改为按真实目录层级嵌套：原来只按第一个路径段分组，`apps/api/src/modules/agent/tools/` 下的文件全挤在一个 `apps/` 下面、每行还重复着长路径；现在逐段建树，行只显示自己的文件名。只有子目录、没有自己文件的链会压缩成一行（`apps/api/src/modules/agent`），深层路径不会退化成一列单子行。
- 右栏原来会出现两条纵向滚动条：右栏容器和 diff 的 `<pre>` 各能滚一次。现在纵向滚动只归 diff 体一个元素，`<pre>` 改用 `overflow-y: clip`——写成 `visible` 不行，CSS 规定另一个轴是 `auto` 时它会被算成 `auto`，那正是第二条滚动条的来源。
- diff 右侧新增变更标尺：按行号比例画出红绿块，点击即跳到对应位置。相邻的同类变更行合并成一段；成对的删除/新增保持两块不同颜色，否则看不出哪行是删的。
- 新增 `scripts/probe-git-panel.cjs`：造一个带深层路径、兄弟目录和多 hunk 大 diff 的仓库，起真实内核与窗口，断言这三件静态检查看不到的事。

### English
- The Git panel's tree now nests by real directory level. It used to group by the first path segment only, so every file under `apps/api/src/modules/agent/tools/` sat in one `apps/` bucket and each row repeated its long path; the tree is now built segment by segment and a row shows only its own file name. A chain of directories that hold no files of their own compacts into one row (`apps/api/src/modules/agent`), so a deep path never degrades into a column of single-child rows.
- The right pane used to show two vertical scrollbars: the pane itself and the diff's `<pre>` could each scroll. The vertical scroll now belongs to one element, the diff body, and the `<pre>` uses `overflow-y: clip` — `visible` does not work there, because CSS computes it to `auto` when the other axis scrolls, which is exactly what produced the second bar.
- The diff gains a change ruler beside it: red and green blocks placed by line fraction, and clicking one jumps there. Adjacent same-kind changes merge into one mark; a paired deletion/addition keeps two colours, or the reader cannot tell which line was removed.
- Adds `scripts/probe-git-panel.cjs`: it builds a repository with a deep path, a sibling directory and a many-hunk diff, boots a real kernel and window, and asserts the three facts no static check can see.

## [v0.17.0] - 2026-10-21

### 中文
- 撤回新增「只撤回对话」：消息撤回而文件保持不动。可以从确认框里的范围开关选，也可以输入 `/rewind conversation <n>`。这类撤回保留该轮的备份与快照——文件没被改过，那些数据是它们唯一还能还原的依据，删掉就再也撤不回来了。
- 只撤回对话的预览按同一个范围作答（`/rewind plan conversation <n>`），清单不会列出不会被改动的文件。修掉一个只在这种范围下出现的缺陷：预览按序号取消息时把动词逐个列举，新动词漏在名单外，序号落成 0，明明能撤回的消息被答成「无法撤回」。
- 工作区快照改为在每轮**开始时**采集，不再等到本轮第一个写文件的工具。原来那个时机在用户手工改过文件之后，撤回会把那些改动当成这一轮做的、一并还原掉；现在撤回还原的是**发这条消息那一刻**的目录状态。快照失败时会释放占位，让后面的工具门禁仍能补拍。

### English
- Recall gains a messages-only scope that leaves every file untouched: pick it with the scope control in the confirmation dialog, or type `/rewind conversation <n>`. That scope KEEPS the range's backups and snapshots — no file was touched, so those are the only record that could ever restore them, and dropping them would make those changes unrecoverable.
- The messages-only preview answers for that same scope (`/rewind plan conversation <n>`), so the list never names a file it will not touch. Fixes a defect reachable only in that scope: the preview verbs were enumerated by hand when the ordinal was extracted, the new one was missing from that list, its ordinal fell to 0, and a perfectly recallable message was answered as "cannot recall".
- The workspace snapshot is now taken when a turn OPENS, not at the turn's first writing tool. That earlier moment came after the user may have edited files by hand, so a recall treated those edits as the range's own work and undid them; a recall now returns the directory to the state it had when the message was SENT. A failed snapshot releases its claim, so the tool gate can still take one later in the turn.

## [v0.16.9] - 2026-10-20

### 中文
- 修掉推理档位提示与实际不符：气泡写着「左右方向键可切换档位」，但键盘监听只挂在细条滑块上，用户点胶囊后焦点在官方推理等级行，按方向键没有任何反应。现在两个位置共用同一张按键表，整行都能用；细条本身在行内部，所以行上的监听会跳过来自细条的事件，避免一次按键走两档。
- 输入框打 `/` 时出现「办公」分组：四行（文档 / PDF 文档 / 演示文稿 / 电子表格）带格式图标与一行能力说明，落在内核「指令」之后、「技能」之前。点一行会落一个 chip，其提交形态就是对应技能的 `/name` 手势——菜单里显示的别名与真正可用的写法是同一个字符串，所以照菜单手打也能用。分组只插入引用、不认领回车，打字仍归内核技能源管。
- PDF 工具新增 `pdf_edit`：改已有 PDF 的页面与元数据——保留指定页、删页（两者互斥）、旋转 90/180/270、追加其它 PDF、改标题作者主题关键词。页码从 0 开始，源文件不会被修改，结果写到新路径。它改不了页面内的文字、不做 OCR、不填表单、不签名；这些需求要如实说明做不到，不要用重排或截图冒充。

### English
- Fix a hint that promised what it did not do: the bubble beside the reasoning track said arrow keys change the level, but the listener was on the thin track alone — a user who clicked the capsule had focus on the official effort row, and the keys went nowhere. Both positions now share one key table, so the whole row works; the track sits INSIDE that row, so the row's listener skips events coming from the track and one press still moves one step.
- Typing `/` now offers an 办公 group: four rows (documents / PDF / presentations / spreadsheets) with a format glyph and a one-line capability note, placed after the kernel's commands and before its skills. Picking a row inserts a chip whose submitted form is that skill's `/name` gesture — the dimmed alias the menu shows is the same string that works, so typing it by hand behaves identically. The group only inserts a reference and claims no Enter, so a typed token stays the kernel skill source's business.
- PDF tools gain `pdf_edit`, which changes the PAGES and metadata of an existing PDF: keep a selection of pages, delete pages (the two are mutually exclusive), rotate by 90/180/270, append other PDFs, and set title/author/subject/keywords. Page indexes are zero-based, the source file is never modified, and the result goes to a new path. It cannot rewrite the text inside a page, does not do OCR, and does not fill forms, sign or redact — those must be reported as out of reach rather than faked with a re-layout or a screenshot.

## [v0.16.8] - 2026-10-20

### 中文
- 推理等级的轨道改用内核自己的 Tooltip 显示按键提示，不再用浏览器原生 `title`（后者由系统绘制、延迟和字体都不受主题控制，和这张卡片其他部分放在一起像是浏览器残留）。同时给每个刻度加了指针反馈：指针悬停到某一档时，该刻度会放大到 2.2 倍并高亮——放大用 `transform` 而不是改宽高：不必为每个指针采样做一次排版，而且放大以刻度自身圆心为原点（改宽高会保留左上角、让圆点偏移半个增量）；过渡只挂在 `transform` 上，所以档位变化（刻度的颜色）仍然即时，不会跟着淡入淡出。悬停只是一个独立的 `data-hover` 状态，不写任何值；系统开启「减少动态效果」时标记仍然出现，只是不再有过渡。
- 修复 PPT 技能正文里三个不存在的工具名（`ppt_write` / `ppt_check` / `ppt_render` 改为实际注册的 `pptd_write_file` / `pptd_check` / `pptd_render`），并退役已删除插件留下的死技能目录：Word/Excel 生成交给内核官方技能后 `plugin-doc` / `plugin-sheet` 已移除，但它们写在 `$DSH_HOME/skills/` 的 `dsh-word` / `dsh-sheet` 没人清理，其正文第一步就调用已不存在的 `doc_write`。退役按正文判定——只有目录里的 SKILL.md 提到这些已消失的工具名时才删（这也意味着正文不含这些名字的旧 `dsh-app-ppt` 目录现在会被保留，而不是像以前那样按名字删除）；同名但正文不提这些名字的技能（例如从插件市场装来的）会原样保留，被保留的目录与原因写进启动日志。两个胶囊的互斥清理名单同步收缩到仍在的两个技能，但清理规则仍认旧 token，草稿里遗留的引用照样会被清掉。

### English
- The reasoning-effort track now shows its keys hint through the kernel's own Tooltip instead of the browser's native `title` — the latter is drawn by the OS, with its own delay and type that cannot follow the theme, and beside the rest of this card it read as a browser artefact. Every tick also gains pointer feedback: the level under the pointer grows to 2.2x and takes the theme's primary label colour, so the level a click would select is visible before the click. The growth is a `transform`, never a size change: no layout pass runs per pointer sample, and the growth stays centred on the tick (a width change would keep the box's top-left corner and shift the circle by half the growth). The transition is on `transform` alone, so a level change (a tick's colour) stays instant instead of fading with it. The hover is its own `data-hover` state and writes no value, and with reduced motion enabled the mark still appears — it just gets there without a transition.
- Fix three tool names the PPT skill text named but which exist nowhere (`ppt_write` / `ppt_check` / `ppt_render` now read the registered `pptd_write_file` / `pptd_check` / `pptd_render`), and retire the dead skill directories left by removed plugins: after Word/Excel generation moved to the kernel's own Office skills, `plugin-doc` / `plugin-sheet` were deleted but the `dsh-word` / `dsh-sheet` they wrote under `$DSH_HOME/skills/` stayed behind, opening their workflow with a `doc_write` call that no longer exists. The retirement is judged by the skill BODY: a directory is removed only when its own SKILL.md names one of those vanished tools (which also means an old `dsh-app-ppt` directory whose text does not is now kept, where it used to be deleted by name), so a same-named skill that does not — including one installed from the market — is left exactly as it is, and every kept directory is reported with its reason in the start log. Both capsules' mutual-exclusion list shrinks to the two skills that remain, while the cleanup pattern still recognises the old tokens, so a stale reference in a draft is still cleared.

## [v0.16.7] - 2026-10-17

### 中文
- 撤回与侧栏 Git 的两处报错文案改准：撤回请求没能送达内核时（会话引用已释放、连接中断）不再显示「缺少必要的内核能力」，而是说明请求没送达并带上内核原话；侧栏 Git 在非仓库目录里不再把 git 的 stderr 包进「Git 操作失败」，而是直接说明该目录不是 Git 仓库，并且不再顺带发起同一次注定失败的历史读取。
- 修复套件层被包管理器删掉后整套插件消失：profile 里跑一次 pnpm（插件页安装/卸载、`dsh plugin …`）会把 `node_modules/@dsh-app/suite-layer` 当多余目录清掉，而套件所有补丁行只走这一个 bundle，于是设置栏整排消失、插件页报「未安装」，直到重启应用才恢复。现在应用运行期间会盯着这个目录，被删就在一秒内重建（连同 profile 清单里的 bundle 声明），下一次组合即可读到。

### English
- Two error messages now say what happened. A recall request that never reached the kernel (a released session reference, a dropped connection) reports that it never arrived and carries the kernel's own message, instead of claiming a kernel capability is missing. The sidebar's Git tab reports a folder that is not a repository as that state — not as "Git failed" with git's stderr wrapped inside — and no longer issues the doomed history read that followed.
- Fix the suite disappearing after a package manager prunes it: one pnpm run in the profile (`dsh plugin … install|remove`, the plugin manager's own page) removes `node_modules/@dsh-app/suite-layer` as an extraneous directory — and the suite's rows travel only through that bundle, so the whole settings rail vanished and the plugin page reported it as "not installed" until the app restarted. A keeper now watches that directory while the app runs and rebuilds it within a second (manifest entry included), so the next composition finds it.

## [v0.16.6] - 2026-10-17

### 中文
- 跟随内核 0.2.1-rc.1：并行子代理改走统一的激活接口（tool_filter 换成 agent_preset）；办公载荷按内核自己的七个技能目录校验，旧的 check_office.py 标记已不存在。
- 跟随内核 0.2.1-rc.2：所有 @deepseek-ai/dsh* 规格升到该版本，代码无需改动（子代理、会话槽位、压缩检查点均未变）。
- Office 收敛：Word / Excel 生成交给官方 Office 技能，套件只保留模板化 PPT 与 PDF 读写；模型高级设置收窄到官方页表达不了的字段（目录覆盖、compat 开关、带兼容自动填充的推理等级）。
- 消息撤回现在会说明压缩边界：可撤回列表止于最近一次压缩，更早的消息撤回不了，`/rewind` 的列表、越界提示、选择器和确认框都会点明；撤回后的文件回退改成第一个「参与者」，其他套件插件可以通过新服务 `dsh-app-rewind-participants` 在撤回后对账自己的状态，某个参与者失败只记日志、不影响撤回和其他参与者。
- 订正套件注入通道的说明：web 线上套件行由 bundle 层承载，shell 不再写 profile 自己的补丁层（只有 frames 线保留旧写法）。
- 网络搜索设置页认识内核 0.2.1-rc.2 新增的 DeepSeek Search API 提供方：单独的名称，并与旧的官方提供方一样显示计费提示。
- 网络搜索设置页在官方 DeepSeek 提供方那张卡片上写明计费：2026-11-01 00:00（北京时间）起按 5 元 / 千次计费，此前免费。
- 网络搜索设置页改为按内核注册表列出搜索来源：0.2.1 新增的 DeepSeek Search API 有自己的卡片，某个来源被 patch 层禁用时会说明原因而不是从列表消失，「使用中」以 ctx.web 实际配置的来源为准。在这里切换会写进 profile 自己的补丁层并在每次启动时重新应用，所以选择能保留；每次读取都取当前 ctx.web 实例，切换后页面立即反映真实来源。两条 DeepSeek 路线现在各有名称、说明与计费文案：模型检索按 token 计费、没有按次单价，只有 Search API 才有 2026-11-01 起的 5 元 / 千次价格。
- 工作台插件接入套件：侧边栏顶部新增「工作台」入口，排在「插件」之上；点进去是一个容器页，领域工作台注册一张卡片即可出现，卡片既能打开自己的页面，也能把某个目录作为工作区打开并回到会话。

### English
- Kernel 0.2.1-rc.1: swarm delegates through the unified activation seam (agent_preset replaces tool_filter); the office payload is validated by its seven skill directories, now that check_office.py is gone.
- Follow dsh 0.2.1-rc.2: every @deepseek-ai/dsh* spec moves to that version; no code change was needed (subagent, session slots and the compaction checkpoint are unchanged).
- Office narrowed: Word / Excel generation moves to the official Office skills, leaving template-driven PPT and PDF authoring in the suite; the advanced-models page keeps only what the official page cannot express (catalog overrides, compat switches, reasoning with compat auto-fill).
- Message recall now states the compaction boundary: the recallable list stops at the most recent compaction and older messages cannot be recalled, which the `/rewind` listing, its out-of-range answer, the picker and the confirmation dialog all say; the file revert is now the first participant, another suite plugin reconciles its own state after a recall through the new `dsh-app-rewind-participants` service, and a participant that fails is only logged — the recall and the other participants are unaffected.
- Correct the description of the suite's injection channel: on the web line the suite rows ride a bundle layer, and the shell no longer writes the profile's own patch file — only the frames line still does.
- The web-search settings page knows kernel 0.2.1-rc.2's new DeepSeek Search API provider: its own label, and the same billing note the older official provider carries.
- The web-search settings page now states the official DeepSeek provider's billing on its card: free until 2026-11-01 00:00 Beijing time, then CNY 5 per 1000 calls.
- The web-search settings page now lists sources from the kernel's registry: 0.2.1's DeepSeek Search API gets its own card, a source whose loader row is disabled says why instead of vanishing, and "in use" follows the id ctx.web is actually configured with. A switch made here is written into the profile's own patch layer and re-applied at every start, so the choice survives a restart; every read takes the current ctx.web instance, so the page reflects the source that actually answers. The two DeepSeek routes now carry separate names, hints and price lines: model retrieval bills by token with no per-call price, and only the Search API has the 2026-11-01 CNY 5 / 1000-call price.
- Workbench plugin joins the suite: a Workbench entry at the top of the sidebar, above Plugins, opening a container page that domain workbenches appear in by registering a card. A card can open its own page, or open a folder as a workspace and return to the conversation.

## [v0.16.5] - 2026-10-14

### 中文
- 消息撤回现在也能还原 **shell 命令改动的文件**：新增有界的工作区快照，在每回合第一个可能写文件的工具之前取（`tools/pre-execute` 门，取完才放行），撤回时按「本段起点」的状态还原；写入工具（`write`/`edit`/`str_replace_editor`）仍走原有的精确 before-image，两份来源按路径合并。快照按内容寻址存在 `$DSH_HOME/storages/dsh-app-plugin-rewind/{trees,blobs}`，未变的文件每回合只多一个 hash、不多占字节。
- 撤回的覆盖面变成可见的判定：`coverage`（`full`/`partial`/`none`）随结果与确认框返回，本段运行过 shell 类工具而没有快照时给出 `none` 与工具名——此前这种「看不到改了什么」的情况会报成一次干净的成功（实测那次撤回返回 `{"restored":6,"removed":8,"unrestorable":[]}`，而同一段里 27 条 shell 调用刚改写了精灵图与 `dist/`）。
- 修复三处会让还原做错事或做不全的缺陷：还原目标按**会话**隔离（此前同一内核进程里另一个会话的同号回合会污染还原，把文件还原成别的会话的版本）；同一路径在一段里被写多次时按**写入顺序**取首图（此前按异步读取的完成顺序，可能取到较晚的那张，等于这一段的一次改动没撤销却报成功）；before-image 全程按**字节**处理（此前按 utf8 读写，还原 PNG 这类二进制会把文件弄坏）。
- 快照自身的安全边界：不完整的扫描**永不**判定「本段新建」（那会把已存在的文件移出工作区）；看到但读不到、过大或链接的文件单独记录，变化时按无法还原上报；还原前校验快照字节与清单里的 hash 一致；存储按每会话回合数、清单年龄与总体积三重上限回收。

### English
- Message recall now puts back **files a shell command changed** too: a bounded workspace snapshot is taken before a turn's first writing tool (the `tools/pre-execute` gate, awaited before the tool runs), and a recall restores the state the range began in; the write tools (`write`/`edit`/`str_replace_editor`) keep their exact before-images and the two sources are merged by path. The snapshot is content-addressed under `$DSH_HOME/storages/dsh-app-plugin-rewind/{trees,blobs}`, so an unchanged file costs one hash per turn and no extra bytes.
- A recall's coverage is now a visible verdict: `coverage` (`full`/`partial`/`none`) rides the result and the confirmation dialog, and a range that ran a shell-style tool with no snapshot reports `none` plus the tool names — this used to be a clean success for a range whose changes the plugin could not even name (measured: that recall answered `{"restored":6,"removed":8,"unrestorable":[]}` while 27 shell calls in the same range had just rewritten a sprite sheet and a `dist/` tree).
- Three defects that made a restore do the wrong thing or only part of it are fixed: restore targets are scoped per **session** (another session's same-numbered turn used to contaminate a restore and put a file back to a different session's version); several writes to one path in one range take the before-image of the **earliest write** (the order the async reads finished in used to decide, so a later image could win — one change in the range was never undone while the report said it succeeded); and before-images are handled as **bytes** throughout (the old utf8 read/write corrupted a binary file such as a PNG).
- The snapshot's own safety boundaries: an incomplete walk **never** decides that a file was created (that moves an existing file out of the workspace); a file the walk saw but could not read, was too large, or was a link is recorded separately and reported as unrestorable when it changes; restored bytes are verified against the hash their manifest names; and the store is trimmed by per-session turn count, manifest age and total size.

## [v0.16.4] - 2026-10-13

### 中文
- 启动失败事件改为只记录派生字段（错误类别与错误码），同一口径也用在被包裹操作的失败行、内核更新检查失败与更新安装失败上，不再把可能含 feed URL、命令行、路径或凭据的原始错误消息写进用户会外发的 `dsh-events.jsonl`；作为 detail 值传入的 Error 改记 `[error]` 标记，原始文本仍进本机 `dsh-kernel.log`（经 `redact()`）与失败提示卡。
- 新增插件静态 import 门禁：插件 `src/**` 里 import 的包必须出现在自己的依赖字段中，`@deepseek-ai/*` 的运行时 import 必须是 peerDependency。
- 三个插件把运行时由内核提供的包声明为 peerDependency，并同步补进 devDependencies（`@deepseek-ai/schemastery`、`@deepseek-ai/dsh-home-paths`、`@deepseek-ai/dsh-session`、`@deepseek-ai/dsh-llm`），新增的静态 import 门禁不再拒绝它们。
- 插件市场：npm 目录源的 registry 元数据与 tarball 两条读取补上字节上限（超限即失败并给出本地化文案，读取在越过上限的当下停止）；`/install-intent` 签发按 profile 加令牌桶限流（突发 8 次、每秒回填 1 次），安装确认的过期改由单调时钟判定，系统时间回拨不再延长有效期；插件导入的 `@deepseek-ai/schemastery` 补声明为 peerDependency，并同步补进 devDependencies。
- 构建输入：11 个插件的 `devDependencies` 补上 `@deepseek-ai/dsh-client-ui-primitives`（与既有 3 个插件同 spec），使 CI 的 `--legacy-peer-deps` 树上也能解析到它，从而让插件类型门禁在全部 18 个插件上真正生效。不改变任何插件的行为、不 bump 版本、不改依赖范围。

### English
- A failed boot records derived fields only (error class and code), and the same rule now covers a wrapped operation's failure line, a kernel update check and a shell installer spawn: no raw message — which can hold a feed URL, a command line, a path or a credential — reaches the shareable `dsh-events.jsonl`. An Error passed as a detail value is the marker `[error]`, and the text still reaches the local `dsh-kernel.log` (through `redact()`) and the failure card.
- Added a static import gate: every package a plugin's `src/**` imports must be declared in its own dependency fields, and a runtime `@deepseek-ai/*` import must be a peerDependency.
- Three plugins now declare the kernel-provided packages they import as peerDependencies, with the matching devDependency so the type check keeps resolving (`@deepseek-ai/schemastery`, `@deepseek-ai/dsh-home-paths`, `@deepseek-ai/dsh-session`, `@deepseek-ai/dsh-llm`).
- Market plugin: the npm catalog source's registry-metadata and tarball reads are now byte-capped (past the cap they fail with localized copy, and the read stops where the cap is crossed); `/install-intent` issuance is rate-fenced per profile (burst 8, refill 1/s), and an install confirmation's expiry is decided on a monotonic clock, so a wall clock set back no longer extends it; the `@deepseek-ai/schemastery` import is now declared as a peerDependency, with the matching devDependency.
- Build input: eleven plugins now declare `@deepseek-ai/dsh-client-ui-primitives` in their own `devDependencies` (the spec the three plugins that already did use), so it resolves on CI's `--legacy-peer-deps` tree and the plugin type gate runs for all eighteen. No plugin behaviour, version or range changes.

## [v0.16.3] - 2026-10-13

### 中文
- 新增配置级检查点与恢复入口：每次健康启动（宿主就绪且窗口已交接到真实界面）后，把激活 profile 的 `package.json`、`cordis.patch.yml`、`pnpm-lock.yaml` 与 `$DSH_HOME/cordis.patch.yml` 逐字节复制到 `<userData>/dsh-app-config-checkpoints/` 下的一代检查点（每文件 1 MB、每代 2 MB 上限，保留 3 代、整体上限 6 MB），启动失败时失败对话框多出「恢复上一次可用配置」一项（托盘也有一项）；恢复只写清单里的四个文件、写入前把被覆盖的文件另存为 `.bak-before-restore-<时间戳>`、不删任何文件、不跑任何命令，恢复后重启应用，`node_modules` 不在恢复范围内（由既有的 `profile-heal` 在下次启动时对齐已安装树）。安全模式下不写检查点，且永不自动恢复。
- 推理等级胶囊不再随形态改变盒子：轨道下方的说明行恒常挂载（没有话说时是一行空行，高度有下限），容器自身不再把内容的宽度算进固有尺寸——真机实测，同一张卡片在「跟随服务默认」与已指定档位之间曾是 334.5px → 248px、高 138px → 118px，整个卡片连同轨道在指针没动的情况下横向位移 87px、纵向 20px；另有一处拖动映射的修正：一次手势内的指针位置统一按手势开始时的轨道盒子换算，档位不会再在指针没动时改判。英文那条「跟随默认」的说明缩短到一行放得下。
- 推理等级胶囊的动效：拖动跨档时轨道里的方块不再瞬移（扫过速度在拖动与写入在途期间冻结，等档位真正被会话采用才变化一次），方块不再凭空出现／消失而是淡入淡出（不可见的方块保留原位、保留相位并暂停动画），填充前沿多了一道随能量淡入的推进辉光，能量进入上三分之一时方块带 1.5px 的上下微幅漂移（系统开启「减少动态效果」时整层马赛克照旧不出现）。
- 推理等级那一行改成胶囊：轨道成为该行的第二行（不再是行下面的兄弟块），行右侧的等级名称与胶囊描边都取当前档位的颜色——名称按 WCAG 文字下限做最小幅度提升，提升基准含该行自身的 hover 底色，两种主题、全 range 实测 ≥4.5:1；描边是同一颜色的 85%（浅色）/75%（深色）透明度，合成后 ≥3:1；写进官方行的内联样式（含每次绘制重写的描边）在卸载时逐个还原，行已被官方卸载后还原同样安全；容器不再接收指针事件（轨道自己接管其范围），落空处按官方原本行为穿透到那一行；轨道吞掉"按下再松开"之后浏览器补发的那个 click，松手不会再弹开官方的等级列表。
- composer 胶囊里的推理等级文字改成本档位的颜色并加粗：与弹出菜单里同一个等级的名字取同一个颜色（同一个 ramp、同一次读取，两处不会各算一套），比内核原本的 caption 灰更实；档位变化、深浅主题切换、会话切换时同步更新，该会话没有档位时还原成内核自己的颜色与字重；深色主题下该文字所在的输入卡片比菜单卡片更浅，等级色的对比度下限基准因此改到这张卡片上重算（全 range 最深一档的名称色由 `#AE92FF` 调整为 `#B297FF`，两张实测表同步更新，四个表面扩为六个 —— 含 composer 卡片及其 hover —— 实测仍 ≥4.5:1）；标记属性只在官方那个 span 上写一次，卸载时连同颜色一起还原。
- 托盘「打开终端（dsh 命令行）」现在经由**系统默认终端应用**打开：Windows 上用 `start` 新建控制台（默认终端是 Windows Terminal 时会作为新标签/新窗口出现），不再由本进程直接启动——那条路径下交互式 shell 的 stdin 是 NUL，读到 EOF 立刻退出，窗口从头到尾不会出现而托盘仍报告成功。控制台一律是 `cmd.exe`，用户偏好的 shell（`SHELL` → `ComSpec` → PowerShell → cmd）改由批处理最后一行接手（PowerShell 以 `-NoLogo -NoExit` 进入），拿不到就停在 cmd 提示符；`cmd.exe` 解析不到时明确报错，不再静默换成别的程序。终端环境不变：`PATH` 最前面是本机的私有 shim 目录（`dsh`/`node`），`pnpm` 指向当前运行时的内置版本，并带上这个应用真正启动的 `DSH_HOME` 与 `DSH_APP_PROFILE`——市场里装/卸/升级失败后要手工改 `cordis.patch.yml` 时，可以直接在该终端里跑 `dsh plugin --profile dsh-app add <包名>`（`--profile` 是内核 `plugin` 子命令的必填项，CLI 不读 `DSH_APP_PROFILE`）；`chcp 65001` 保留，路径含中文不乱码。不改系统 `PATH`、不写用户的 shell 配置、不动内核源码。本机还没有可用内核（`kernelCliPath()` 为空，或它指的文件不在）时，这一项**置灰**（`enabled: false`），不再让人点进一句"本机还没有可用的内核"；置灰与"点了会不会成功"走同一个判据（`kernelCliUsable()`），菜单在每次重建时重算，内核激活后即恢复可点。其余失败（写不进 shim、没有可用控制台、解析不到 Node）仍照旧弹出提示。
- 插件市场目录源的公开契约补到外部作者可用：schema 的安装命令语法改由解析器自己的 npm/git 目标语法拼出（原先手工写的 `^dsh plugin .+ add \S+$` 既放行 `add !!!` 之类的空目标，又拒绝真实商店发布的一行），展示类字段接受真实源实际发布的 `null`（version/downloads 等），`$id` 换成可解析的真实 URL 并随包发布 `docs/`。字段漂移守卫由按函数名做文本匹配改为对 `src/` 全目录做 TypeScript AST 扫描，未实现关键字的校验改为对整份 schema 静态全量检查，文档表新增 Type/Required 两列与 schema 双向比对；随包新增真实源节选 fixture（schema 与解析器逐条对齐）。
- 插件市场：安装改为一次性意图令牌——面板只提交目录条目的标识，宿主从自己的目录快照里取出包名、版本、来源与目标 profile 并签发一次性 token，`POST /install` 只提交该 token（请求体里的包名、版本、force、仓库键、git 目标一律被忽略，因此精确版本钉选与任意 git 目标这两项权限被移除；目录源列表仍可由渲染进程修改，这一层不在本次收紧范围内）；令牌用过即废（重放被拒），过期、profile 或数据目录变化都被拒并给出稳定文案，弹窗停留超过有效期时确认会自动重签一次同一目录条目而不是直接失败，模型面 `market_install_plugin` 走同一签发与同一校验；`POST /allow-build` 改为只接受宿主自己记录过、且 pnpm 报告过构建脚本被拦截的安装尝试里的包名，未尝试过的包名不再能写进 profile 的白名单。
- 插件市场：目录源的目标地址按宿主同款策略判定（解析结果与 npm 源的 dist.tarball 在内），内网、回环、链路本地与云 metadata 地址被拒；重定向不再直接跟随（镜像的一跳 302 重新判定地址后放行）；请求失败详情不再渲染到面板。例外：假 IP 段 198.18.0.0/15 仍放行，IPv4-compatible 写法 [::7f00:1] 不判定（本平台连不到）。
- 打包链与 PR 门禁上新增三条插件门禁：每个插件在构建与打包前先跑自己的 `npm run typecheck`（esbuild 不做类型检查，客户端半边引用到已删除的导出，原本只有在用户拖动时才在渲染进程抛 `ReferenceError`），再校验构建产物按插件自己的声明确实存在且非空（`files` 里指向 `lib` 的条目加上 `main`/`exports` 落在 `lib/` 下的入口；npm 对缺失的 `files` 目录是静默略过，构建什么都不写时全线绿灯），最后拒绝 `lib/` 比该插件任何输入都旧的产物（`lib/` 被 gitignore，dev 跑的和打包读的可能是两个时刻的产物）；三处执行点执行 `scripts/lib/plugin-gates.mjs` 里的同一份判定：`scripts/build-runtime.mjs` 自己的 per-plugin 构建循环（构建完立刻校验产物）与 `packPlugin`（打包前校验陈旧）、发布流程的预构建循环、以及 `ci.yml` 的 `gate` 作业（干净检出上陈旧那一半按构造通过）——所以本地 `runtime:build` 在构建后就会拒绝没有产物的插件。类型门禁有前提：它要求插件自己声明的 peer 能解析，而两条工作流用的 `npm install --legacy-peer-deps` 只装 dependencies 与 devDependencies、一个 peer 都不装——因此**一个 import 了某个包的插件必须把该包也写进自己的 `devDependencies`**：本次把 `@deepseek-ai/dsh-client-ui-primitives`（14 个插件 import 它）按既有三个插件（client-ui、market、rewind）用过的同一写法 `^0.2.0-rc.2` 补进那 11 个插件的 `devDependencies`（与 `peerDependencies` 同 spec，不动版本号），于是在**装了 devDependencies 的 CI 树上三条判定对全部 18 个插件都生效**（此前 11 个会跳过，实测 18/18 运行、0 跳过）；跳过机制保留并在每次运行末尾打一行计数（当前为 `0 of 18`），缺失集从各插件自己的 `peerDependencies` 读出，`@types/<包名>` 也算可解析（本机 15 个插件的 `react` 就只靠 `@types/react`）——万一将来出现谁都没装的 peer，它是**响亮地跳过**某几个插件而不是为「安装里根本没有的 import」停掉发版（GitHub run 38377277084）。产物存在性与陈旧这两条不依赖 peer，照旧生效；干净检出上没有任何 `lib/`，所以陈旧那一半在 CI 上是按构造通过。
- 启动页那行状态文字只在消息本身变化时才淡入淡出：解压进度这类同一行内的计数更新改为原地重写，不再每次重放 100ms 淡出（那次淡出短于它自身的 200ms 过渡，整行长期停在半透明状态，即用户看到的闪烁）；待写入的旧文案会被新消息取消，文案立即生效、不再滞后一个节拍。
- 启动页页脚那句温暖话现在从十句里每次启动随机取一句：原有的「首先您要健康，其次才是其次」与「想要的太多，需要的不多」，另加「慢一点，路才看得见」「不必赢过谁，走完自己的路就好」「把今天过好，明天自会接上」「真正的自由，是能说不」「心里有数，就不必声张」「与其追赶时间，不如把此刻做完」「够用，就是富足」「允许自己休息，也是一种努力」；同一次启动内不再变化，起几次才可能换到别的句子（十句集中在外壳的一处常量，以后加句仍只改这一行）。
- 日志目录新增结构化事件文件 `dsh-events.jsonl`：每行一个 JSON 事件（启动/退出、内核子进程的启动与退出码、宿主就绪、内核更新检查与安装、安装/回滚的开始与结束及耗时），带单次启动的关联 id 与单调序号，按 2 MiB 与跨 UTC 天轮转、保留 4 代（总量上限 10 MB）；值一律先经 `redact()` 擦除并截断到 2000 字符，`redact()` 新增 URL userinfo 规则（`scheme://user:pass@host` 只留 `[redacted]@`），`shell.update.mirror` 改记来源标签而非原始 URL，`host.start.failed` 只记派生字段（how/code/signal/attempt），内核子进程 stderr 尾巴与提示词、响应正文一样不进这个文件。

### English
- Configuration checkpoints and a restore entry: after every healthy start (host ready and the window handed to the live UI) the booted profile's `package.json`, `cordis.patch.yml`, `pnpm-lock.yaml` and `$DSH_HOME/cordis.patch.yml` are copied byte for byte into one generation under `<userData>/dsh-app-config-checkpoints/` (1 MB per file, 2 MB per generation, three generations kept, a 6 MB family ceiling), and a failed start now offers "Restore the last working configuration" on the failure card and in the tray; a restore writes only the four listed files, saves everything it replaces as `.bak-before-restore-<stamp>` first, deletes nothing, runs no command, relaunches the app afterwards, and leaves `node_modules` to the existing `profile-heal` step at the next start. Safe-mode runs never capture a checkpoint, and nothing is ever restored without the user asking.
- The Effort capsule no longer changes its box with its shape: the note line under the track is always mounted (an empty line when there is nothing to say, with a height floor), and the container no longer counts its contents' width towards its own intrinsic size — measured on the running app, one card was 334.5px → 248px wide and 138px → 118px tall between "following the provider default" and a pinned level, moving the whole card and the track 87px sideways and 20px down under a pointer that never moved; a second fix maps every pointer sample of one gesture through the box the gesture started on, so the level can no longer be re-decided while the pointer stands still. The English "following the default" sentence was shortened to fit one line.
- Effort capsule motion: the tiles no longer teleport when a drag crosses a level (the sweep's timing is frozen while a gesture or its write is in flight, and changes once when the level is actually adopted), tiles fade in and out instead of appearing and vanishing mid-track (an unlit tile keeps its place, its phase, and pauses), the fill's leading edge gains a bloom that fades in with energy, and above the top third of the energy range the tiles drift 1.5px vertically — with the whole mosaic still removed under `prefers-reduced-motion`.
- The Effort row is now a capsule: the track is that row's second line rather than a sibling block beneath it, and both the level name beside it and the capsule's edge take the current level's own colour — the name lifted by the least amount that clears the WCAG text floor, computed against the row's own hover background as well, measured ≥4.5:1 across the whole range in both themes; the edge the same colour at 85% (light) / 75% (dark) alpha, measured ≥3:1 once composited; every inline style written to the official row — including the edge, rewritten on each paint — is restored one by one on unmount, safely even after the row itself has been replaced; the container no longer receives pointer events (the track takes its own area back), so a pointer that misses the track passes through to the row, which is the row's own behaviour; and the track swallows the `click` the browser fires after a press-and-release, so letting go of the knob no longer opens the official level list.
- The reasoning-level text in the composer capsule now takes its level's own colour and a heavier weight: the same level colour the popup menu's capsule shows (one ramp, one reading, so the two surfaces can never compute different answers), instead of the kernel's pale caption tone; it follows a level change, a theme switch and a session switch, and falls back to the kernel's own colour and weight when that session has no level on the scale; because the composer's card is lighter than the menu's in the dark theme, the contrast basis moved to that card and the darkest level's name colour was recomputed (`#AE92FF` → `#B297FF`), with both measured tables updated — four surfaces becoming six, the composer's card and its hover among them — still measured ≥4.5:1; the mark is written once on the official span and is removed, with the colour, on dispose.
- The tray's "Open terminal (dsh CLI)" now opens through the **system default terminal application**: on Windows the console is created by `start` (with Windows Terminal as the default application it appears as a new tab or window), instead of being spawned by this process — that path gave the interactive shell NUL for stdin, which reads as EOF and exits at once, so no window ever appeared while the tray still reported success. The console is always `cmd.exe`, and the user's shell preference (`SHELL` → `ComSpec` → PowerShell → cmd) is now the batch file's last line (`-NoLogo -NoExit` for PowerShell), ending at the cmd prompt when nothing resolves; a `cmd.exe` that cannot be resolved is a reported failure rather than a quiet substitute. Everything the terminal carries is unchanged: this machine's private shim directory first on `PATH` (`dsh`/`node`), `pnpm` pointed at the running runtime's bundled copy, and the `DSH_HOME`/`DSH_APP_PROFILE` this app actually booted — so when a market install, removal or upgrade fails and the advice is to edit the profile's `cordis.patch.yml` by hand, `dsh plugin --profile dsh-app add <package>` can simply be typed there (`--profile` is a required option of the kernel's `plugin` subcommand; the CLI does not read `DSH_APP_PROFILE`). `chcp 65001` is kept, so paths with non-ASCII characters are not mangled. The system `PATH` is untouched, no shell configuration file is written, and no kernel source is modified. When this machine has no usable kernel yet (an empty `kernelCliPath()`, or a path whose file is not there) the item is now **greyed out** (`enabled: false`) instead of being clickable and answering with a "no usable kernel yet" notice; being greyed and "would the click have worked" are the same predicate (`kernelCliUsable()`), recomputed on every menu rebuild, so the item becomes clickable again as soon as a kernel is active. The other failures (an unwritable shim, no console, no resolvable Node) keep their notice.
- Market plugin: the catalog-source contract is now usable by an outside author — the install-command grammar is derived from the parser's own npm/git target grammars instead of hand-written (the old `^dsh plugin .+ add \S+$` both admitted a targetless `add !!!` and refused a line the live store publishes), the display fields accept the `null` the real sources publish (version/downloads and friends), and `$id` is a resolvable URL with `docs/` shipped in the package. Field drift is now guarded by a TypeScript AST scan over the whole `src/` tree rather than text matching over a function list, unimplemented schema keywords are audited statically over the entire schema rather than only where an instance walks, and the doc tables gained Type/Required columns compared both ways with the schema; unedited excerpts of the live sources ship as fixtures so the schema is asserted against bytes this project did not author.
- Market plugin: installs now travel as a one-shot intent token — the panel submits only a catalog row's id, the host reads the package, version, source and target profile out of its own catalog snapshot and mints the token, and `POST /install` submits that token alone (a package name, version, force flag, repo key or git target in the body is ignored, which removes exactly two powers: exact-version pinning and an arbitrary git target — the catalog source list stays renderer-editable and is outside this tightening); a token is spent on first use (replays refused), expiry and a profile or data-directory change are refused with stable copy, a confirmation confirmed after its TTL now re-mints once for the same row instead of failing, and the model-facing `market_install_plugin` rides the same issuance and the same checks; `POST /allow-build` now accepts only package names from a blocked build-script install the host itself recorded and pnpm itself reported, so a name it never attempted can no longer be written into the profile's whitelist.
- Market plugin: a catalog source's destination is judged before the request by the host's own address policy (resolved answers and the npm source's dist.tarball included), refusing private, loopback, link-local and cloud-metadata addresses; redirects are no longer followed blindly (a mirror's one 302 is followed only after its address is judged); a failed catalog request no longer renders the upstream response text. Exceptions: the fake-IP block 198.18.0.0/15 stays allowed, and the IPv4-compatible spelling [::7f00:1] is not classified (it connects nowhere on this platform).
- Three checks now stand on every path that builds or packs a suite plugin, all decided once in `scripts/lib/plugin-gates.mjs`: each plugin runs its own `npm run typecheck` before it is built (esbuild does not type check, so a client half calling an export that was removed failed only in the renderer, on the user's first drag); the build's declared outputs must exist and be non-empty (the `files` entries naming `lib`, plus `main` and the `exports` targets under `lib/` — npm omits a missing `files` directory from the tarball silently, so a build that writes nothing used to be green everywhere); and a `lib/` older than any file that feeds it is refused rather than packed (`lib/` is gitignored, so the tree a developer runs and the tree a pack reads can come from two different moments). All three call sites — `scripts/build-runtime.mjs` (which runs every check itself: types and outputs in its per-plugin loop, freshness before it packs), the release workflow's pre-build loop, and `ci.yml`'s `gate` job — run the same verdicts, so a local `runtime:build` refuses a plugin whose build produced nothing. The type gate has a PRECONDITION: the plugin's own declared peers must resolve, and `npm install --legacy-peer-deps` — what both workflows run — installs dependencies and devDependencies but NO peer. A plugin that imports such a package must therefore declare it in its own `devDependencies` as well: this release adds `@deepseek-ai/dsh-client-ui-primitives` (imported by fourteen plugins) to the eleven that lacked it, with the same `^0.2.0-rc.2` spec the other three already used and no version bumps, so on a CI tree all three checks now run for every plugin (measured: 18 of 18 ran it, 0 skipped, where eleven used to skip). The skip mechanism stays, per plugin and naming the packages, with one count at the end of every run (`0 of 18` today), the set read from each plugin's own `peerDependencies` and a `@types/<name>` package counting as resolvable — so a peer nobody installs skips those plugins loudly instead of failing a release over an import that was never installed (GitHub run 38377277084). Neither artifact check depends on a peer and both keep running; the freshness check still passes by construction on a clean checkout, where no `lib/` exists yet.
- The splash status line fades only when the message itself changes: count updates inside one line (extraction progress) are rewritten in place instead of replaying the 100ms fade — a fade shorter than its own 200ms transition, which left the line stuck mid-fade, the reported blink — and a pending write is cancelled by a newer message, so the text lands immediately instead of a tick late.
- The wish line at the foot of the splash is now one of ten, drawn at random once per app start: the two it already had ("Stay healthy first. Everything else comes second.", "We want so much more than we need.") plus eight new ones ("Slow down, and the road appears.", "You need not outrun anyone — just finish your road.", "Live today well, and tomorrow follows.", "Real freedom is being able to say no.", "Knowing your own measure, you need not announce it.", "Rather than chase time, finish this moment.", "Enough is abundance.", "Resting is also a kind of effort."). It does not change while that start runs, only across starts, and the ten live in one shell constant, so adding a wish is still one line.
- The log directory now carries `dsh-events.jsonl`: one JSON event per line (startup and quit, the kernel child's start and exit code, host readiness, kernel update checks and installs, each install or rollback with its result and duration), tagged with a per-start correlation id and a monotonic sequence, rotated at 2 MiB and on a UTC day change with four generations kept (a 10 MB ceiling); every value passes the existing `redact()`, which gained a URL-userinfo rule (`scheme://user:pass@host` keeps only `[redacted]@`) and stays capped at 2000 characters, `shell.update.mirror` records a source label instead of the raw URL, and `host.start.failed` records derived fields only (how/code/signal/attempt) — so the child's stderr tail can no more land in the file than prompts or response bodies can.

## [v0.16.2] - 2026-10-12

### 中文
- 推理等级滑条：拖动时跨过档位节点即写入，官方菜单「推理等级」那一行的值跟着变（此前只在松手时写，整段拖动都显示旧档位）；同一时刻只允许一笔写入在途，拖动期间到达的节点由那一笔的响应收尾时补发，快速横扫与来回抖动各只写 2 笔而非每跨一格一笔；补上 `remote` / `remote.session` 的服务声明，修掉某些会话首次渲染时轨道不出现并抛 `cannot get property "remote.session" without inject`。

### English
- Reasoning-effort track: a level is now written as the pointer crosses into its band, so the official Effort row follows the drag (it used to be written only on release, leaving that row on the old level for the whole gesture); at most one write is in flight and crossings that arrive meanwhile are coalesced into the next one, so a fast sweep and a back-and-forth jitter cost 2 writes each rather than one per crossing. It also declares the `remote` / `remote.session` services, fixing a session whose first render threw `cannot get property "remote.session" without inject` and showed no track.

## [v0.16.1] - 2026-10-12

### 中文
- 新增推理等级滑条：在官方模型菜单的「推理等级」那一行下方直接拖动即可切换档位，档位按当前模型自己公布的 id 解析（换模型或换服务商不会错位），只有一个档位的模型显示为满格；配色改为 DeepSeek 品牌蓝系渐变，最高档有方块马赛克扫过。
- 桌面端：图片预览的关闭按钮此前落在原生窗口按钮的区域内、显示不全，现在压到标题栏下方；全屏时保持原样。
- 插件市场：默认目录源去掉 GitHub Pages 源（国内无代理时 5 MB 要 6-8 秒、公开代理拒绝该域名，缓存过期后打开市场就在等它），只留 npm 镜像包目录与社区源；单个目录源失败不再让列表静默缩水——失败源用自己上次的缓存行参与渲染，失败原因仍会提示，下一次打开仍会重试该源；卡片头像改直连 GitHub 头像域，不再绕行 github.com 跳转（无代理时该跳转连接超时 10-21 秒，是头像加载慢的原因），加载失败仍回退首字母色块。
- 插件市场：目录里未发布 npm 包的 GitHub 仓库源码插件（实测 1774 条）现在可以直接安装——目标按白名单校验为 `github:owner/repo` 后原样交给内核 CLI，具体提交由 pnpm 解析并记录进本 profile 的 lockfile；安装确认弹窗说明来源是仓库源码而非 npm registry，卡片新增「GitHub 源码」徽章，安装后卡片通过仓库身份与已安装视图对上并显示「Git 安装」。npm 安装路径行为不变，模型面安装工具仍只装 npm 包（对这类条目如实报告不可安装）。
- 模型高级设置页重做：新增「高级参数」卡片，把此前全应用都没有入口的路由级字段（凭据变量名与解析状态、推理档与思考预算、重试策略、请求超时、默认上下文/输出上限/输入模态、缓存保留、流式传输、图片请求预算、自定义请求头）收进一张分组折叠的卡，字段级报错、只写改动的键、冲突自动带新版本重试并保留输入；原来三张各自保存的路由卡随之删除，覆盖模式补上「添加覆盖」入口（候选来自实时模型目录）；整页交互控件（按钮/输入框/复选框）与两个对话框改用内核 UI primitive。
- 插件图标改为新的「回退卡片」造型：圆角卡片配回退箭头与循环线，配色改用品牌蓝与浅青。
- 侧边栏 Git 页签新增「树形 / 列表」查看切换：树形按顶层目录分组、可折叠（分组标题已写出目录名，组内行只显示相对路径，不再每行重复目录前缀）；列表把每个文件排成一行并显示完整路径，适合已知路径时直接找。切换只改变呈现方式，不改变行内容、操作按钮与点击查看差异的行为。
- 启动页：去掉鲸鱼背后那层固定 320px 的光圈（它比鲸鱼窄、又比鲸鱼高，两侧的尾鳍与左弧一定跨到光圈外），鲸鱼改为按自身墨迹包围盒居中——改前偏左 1 格、偏上 1.5 格，另有一个固定 6px 的下推；指针推散手感、配色与帧率与会话页统一（30fps 相位累加，改前实际只有 20fps）。

### English
- New reasoning-effort slider: drag the track injected under the official model menu's effort row to switch levels; a position resolves from the current model's own level ids (so a model or provider switch cannot misplace it), a single-level model reads as full, and the colours are a DeepSeek brand-blue ramp with a square mosaic sweep at the top levels.
- Desktop: the image preview's close control no longer lands in the native window-button zone; it clears the caption band, and fullscreen is unchanged.
- Market plugin: the default catalog sources drop the GitHub Pages origin (5 MB in 6-8 s on a proxyless mainland link, refused by public proxies — an expired open waited on it), keeping the npm-mirror package catalog and the community store; a failed source no longer silently shrinks the list — it lends its cached rows to the panel while its failure is still reported, and the next open retries it; card avatars load straight from GitHub's avatar host instead of the github.com redirect (whose first hop timed out in 10-21 s without a proxy — the slow-avatar report), with the letter-block fallback unchanged.
- Market plugin: catalog entries that publish no npm package (1774 rows measured) can now be installed from their GitHub repository source — the target is whitelist-validated as `github:owner/repo` and handed to the kernel CLI unchanged, with pnpm resolving the commit and recording it in this profile's lockfile. The confirm dialog states the source is repository code rather than an npm release, cards gain a "GitHub source" badge, and an installed git plugin matches its card through the repository identity. The npm install path is unchanged, and the model-facing install tool still installs npm packages only (it reports these rows as not installable).
- Advanced Models is reworked: a new "Advanced parameters" card gathers the route-level fields that previously had no editing surface anywhere (the credential variable and whether it resolves, the reasoning effort and thinking budgets, retry policy, request timeouts, default context/output limits and input modalities, cache retention, streaming transport, image request budgets, custom headers) into one collapsible, grouped card — validated in place, writing only the keys the user changed, and keeping the draft across a conflict while retrying with a fresh revision. The three cards that each saved on their own are gone, the override mode gains an "add an override" entry fed by the live model catalog, and the page's controls (buttons, inputs, checkboxes) plus both dialogs now compose the kernel's UI primitives.
- The plugin icon is redrawn as a "recall card": a rounded card carrying a back arrow and a loop, in the brand blue and a light cyan.
- Sidebar Git tab gains a Tree / List view toggle: the tree groups by top-level directory with collapsible headers and labels each row relative to its group (the header already names the directory, so rows stop repeating it); the list puts every file on one row with its full path, which is what you want when you already know the path. The toggle changes presentation only — same rows, same actions, same click-to-diff behaviour.
- Startup page: the fixed 320px halo behind the whale is gone (narrower than the whale and taller than it, so the fluke and the left arc always crossed it), and the mosaic is centred on its own ink box — it had sat 1 cell left and 1.5 cells above the canvas centre, plus a fixed 6px nudge. The pointer push, the palette and the frame rate now match the session page (30fps behind a phase accumulator; the old gate measured 20fps).

## [v0.16.0] - 2026-10-09

### 中文
- 新增消息撤回（`/rewind`）：会话回退到某条已发送消息之前，该消息及其之后的内容退出模型上下文并从对话里隐藏，原文回到输入框可改后重发；该段之后**由写入工具（`write` / `edit` / `str_replace_editor`）改动过的文件**同时恢复原状，shell 命令的改动会逐个列出并标注无法恢复。入口是用户消息下方悬停可见的图标与 `/rewind` 命令（留空弹可撤回消息列表），点图标先弹逐文件确认框（含前后对比与无法恢复的数量），确认后才执行；被移走的内容留在 `$DSH_HOME/storages/dsh-app-plugin-rewind/quarantine/`，由维护设置新增的第三个页签「撤回隔离区」按项删除。
- 启动页重做：去掉开机视频与声音开关，改为自带品牌标记的独立页面——鲸鱼马赛克（取自会话页）在主题底色上入场，背景只保留一层呼吸光晕。启动进度条改为**单一变量驱动**：填充用裁剪而非改宽度（渐变几何不再漂移，前沿颜色不随进度变化），前沿辉光跟随同一个变量（不再有跨出轨道的光带），阶段刻度落回轨道内且按位置点亮，数值按浮点指数缓动推进而不再按整数百分比跳；窗口底色改为跟随主题（浅色机器不再先闪一帧深色）。主窗口交接前把「打开界面」这一步走完再交，进度条能读到 100%。

### English
- Add message recall (`/rewind`): cut the conversation back to before a message you already sent, so it and everything after it leave the model's context and disappear from the transcript, and its text returns to the composer to edit and re-send; the files that range then changed through a write tool (`write` / `edit` / `str_replace_editor`) are put back, while a shell command's writes are listed one by one as unrestorable. The entry points are a hover icon under each user message and the `/rewind` command (bare = a picker), the icon confirming per file first (with a before/after comparison and a count of what cannot be restored), and the recall runs only once that is confirmed; what a recall displaces stays in `$DSH_HOME/storages/dsh-app-plugin-rewind/quarantine/`, discarded per item from the third tab of Maintenance.
- Reworked the startup page: the opening video and its sound toggle are gone, replaced by a self-contained page carrying its own brand mark — the whale mosaic (taken from the session page) assembles over the theme background, which keeps one breathing halo only. The boot rail is now driven by ONE variable: the fill is clipped rather than resized (so the gradient's geometry never drifts and the leading edge keeps its colour), the bloom follows that same variable (no streak can leave the track), the stage ticks sit inside it and light by position, and the value eases as a float instead of stepping by whole percent; the window background follows the theme, so a light-theme machine no longer flashes the dark colour first. The handoff to the main window now completes the "opening the interface" step before it happens, so the rail can read 100%.

## [v0.15.1] - 2026-10-06

### 中文
- 市场插件：移除「旧 profile 还有 N 个插件未安装」的迁移提示与一键迁移入口，忽略后不再反复提醒；新增 market_search 让用户问「有没有能做 X 的 skill / 插件」时按真实目录回答，并新增 market_install_skill / market_install_plugin / market_uninstall_skill，用户选定后可由对话直接安装——与面板点击走同一套执行器与同一条串行队列；插件安装只装未装过的名字，同名已装（含本地/Git 开发副本）一律拒绝并说明，替换仍由面板在确认后执行；修复 skill 关键词搜索：SkillHub 已不接受 sortBy=relevance（返回 400），改用 score 后关键词搜索恢复出结果。

### English
- Market plugin: removed the "N plugins from the previous profile are not installed here" migration prompt and its install-all entry, so dismissing it no longer comes back; added market_search so "is there a skill/plugin for X" is answered from the real catalogs, plus market_install_skill / market_install_plugin / market_uninstall_skill so a chosen item installs straight from the conversation — over the same executors and the same serialized queue the panel's click uses; a plugin install only ever adds an uninstalled name, refusing a name that is already installed (a local/Git development copy included) and saying so, while replacement stays the panel's own confirmed action; fixed skill keyword search — SkillHub no longer accepts sortBy=relevance (it answers HTTP 400), so the query now sends score and keyword search returns results again.

## [v0.15.0] - 2026-10-05

### 中文
- 插件市场：修复卡片 tooltip 悬停后出现在离锚点很远的位置，以及技能标题的气泡延迟。抽屉的入场动画让 `.dshMkt-drawerOn` 停在恒等矩阵、且 `will-change: transform` 常驻——CSS 规定带 transform 的祖先会成为内部所有 `position: fixed` 后代的包含块，于是 kernel Tooltip 的视口坐标被塞进抽屉的坐标系解释，气泡永远错位（实测悬停不同卡片都亮在同一错点）。打开态改为 `transform: none` 并去掉 `will-change`（不透明的 opacity 不构成包含块，入场动画保留）；技能标题的气泡延迟从 500ms 改回默认即显（它是「这是什么」的说明，不是防扫过的工具栏按钮）。同时补上「已安装技能」节标题的样式——`dshMkt-sectionTitle` 自技能页签落地（8e4f703）起只存在于 JSX、样式表从未定义，一直靠浏览器默认 h3 渲染。

### English
- Market plugin: fixes card tooltips landing far from the anchor they describe, and the delayed bubble on skill names. The drawer's entrance animation left `.dshMkt-drawerOn` at an identity matrix with `will-change: transform` permanently set — CSS makes any transformed ancestor the containing block for all `position: fixed` descendants, so the kernel Tooltip's viewport coordinates were reinterpreted in the drawer's box and every bubble lit the same wrong spot (measured: different anchors, one wrong position). The open state now ends at `transform: none` without `will-change` (opacity alone creates no containing block, so the arrival animation survives), and the skill-name bubble drops its 500 ms delay for the immediate default (it is a "what is this" reveal, not a toolbar sweep). Also styles the installed-skills heading — `dshMkt-sectionTitle` existed in the JSX only since 8e4f703 and was never defined in the stylesheet, rendering as a browser-default h3.

## [v0.14.9] - 2026-10-04

### 中文
- 插件市场：卡片头像改为作者的真实 GitHub 头像（由仓库地址推导，加载失败回退首字母色块），并恢复网格改版时丢失的作者名一行——头像与作者名从此一一对应；修复「会话区页面」的启动竞态（打开面板时矩形尚未量出，关闭守卫抢先触发导致按钮看似无反应），现在只有页面已显示后锚点消失才收起。
- 插件市场：目录卡片改为响应式多列网格（桌面约 3-4 列，窄窗自动降为单列），一屏可见数量约为原来的三倍。卡片头部新增作者头像色块（同一作者颜色恒定）与作者名，描述压缩为三行截断；卡片底部改为「分类/版本徽章居左、★ stars 居右」的固定底行，视觉对齐主流应用市场。
- 插件市场：修复分类筛选高亮的「首帧抑制」不可靠——原实现用 requestAnimationFrame 翻回标记，而窗口失焦或后台时浏览器会节流帧回调，标记便一直停在抑制态（实测连续 30 次采样共 4.35 秒都未恢复）。改为写入 DOM 并强制一次重排，不再依赖帧时钟：实测首次挂载 0 个转场（无入场动画）、后续切换仍有 2 个 160ms 滑动转场、无焦点窗口下标记立即为 false。同时把技能名上的原生 title= 换成内核 Tooltip（该约定在 0314be5 已确立），删掉详情接口里从未赋值的 homepage 死字段。
- 插件市场：目录打开不再整包重下。主源（约 5 MB）此前每次缓存过期都无条件全量下载，是国内网络下「打开市场很慢」的主因——现在下载会携带上次响应的 ETag/Last-Modified 做协商，源未变化时 304 直接复用本地缓存（实测 5.17 MB / 8.1 秒 → 0 字节 / 0.33 秒），并在缓存过期后仍先渲染已有数据。请求恢复 gzip 压缩协商（传输约降 4 倍），针对「代理剥掉 content-encoding 头」的旧故障改为字节层 gzip 魔数探测解压，不再误报「目录源损坏」。
- 插件市场改为「会话区页面」形态：入口仍在侧边栏底部，点开后页面**精确覆盖会话区域**（侧边栏保持可见），窗口缩放、内容滚动时实时跟随；会话关闭或进入无会话界面时页面自动收起，Esc 也可关闭。数据与安装链路不变。
- 插件市场：面板从右侧滑入的 460px 窄抽屉改为整页形态（淡入 + 轻微上浮入场），头部/页签/内容在宽窗口下限宽居中，关闭按钮移入面板头部；目录里名字是仓库路径的示例条目不再伪装成插件标题（有真实 npm 名的改用 npm 名显示，两者皆无的直接不展示）；作者头像色块缩小为安静的圆形标识。
- 插件市场：技能卡片的名字现在可以点开详情卡片（简介全文、下载量/收藏/版本数、子分类标签、更新时间、作者页面，并可就地安装或卸载）；已安装技能卡片补上技能自身的简介，体积信息移到与插件卡片一致的底行，不再是一行孤立的灰字。修复详情接口把返回体当成列表信封解析导致的「answered code undefined」报错，以及配套的 host 构建缺失 ESM require 桥接导致插件整体加载失败（「按钮都不见了」）。补上此前完全没有 hover 反馈的基础按钮、主按钮、危险按钮与页签；分类筛选选中已选项时不再重新请求，切换页签时高亮不再播放入场动画。
- 插件市场新增「技能」页签：接入公开技能目录（服务端搜索、分类筛选、分页），技能以 zip 下载后安装到 `$DSH_HOME/skills`（逐条目路径校验 + 暂存目录原子替换，缺 SKILL.md 即拒装），支持已装列表（文件数/体积）与卸载；安装后提示内核下次扫描时发现。分类标签与全部界面文案走双语词典；zip 解压错误改为英文诊断。
- 桌面端界面提示统一到内核自带的 Tooltip 组件：12 个套件插件里 61 处原生 `title=` 属性全部替换（图标按钮、徽章说明、截断路径全显、危险操作提示、办公胶囊提示），悬停气泡从系统延迟约 1 秒的灰框变为即显的品牌样式（按钮 500ms 延迟防扫过误触、截断文本 0ms 即显、路径类限宽 640px）；所有按钮保留 `aria-label`，气泡按需 portal 到 body 避免被弹层裁剪；其余 8 处 `title=` 经核实是确认弹窗组件的标题属性，不是原生提示，未动。
- 办公套件：修复胶囊条样式丢失后不会恢复。四个办公插件的样式表原先只在 apply() 时注入一次，之后没有任何代码对它的生死负责；实测一台活动安装上四个 `<style>` 标签全部消失，输入框旁那条就退化成裸 div——`display: block`、四枚竖排、宽度只剩 48px、与卡片间的 8px 间距也没了，而 apply() 不会再次运行，于是永远是裸的。现在每轮对账都会重新断言自己的样式表，掉了会自己长回来。
- 插件预设包：清掉一个从未使用的 peer 依赖声明（`@deepseek-ai/dsh-client-ui-primitives`，0314be5 引入时多写的一行——该插件的源码从未引用 Tooltip 组件），纯声明修正，无行为变化。

### English
- Plugin market: card avatars are now the author's real GitHub picture (derived from the repo URL, falling back to a letter mark on load error), and the author row lost in the grid rewrite is restored — avatar and byline always name the same author; the conversation-area page no longer closes itself during its first measurement frame (the race that made the footer button look dead), collapsing only when the anchor disappears after the page was shown.
- Plugin market: catalog cards move to a responsive multi-column grid (about 3-4 columns on desktop, collapsing to one on narrow windows) — roughly 3x more cards per screen. Card heads gain a deterministic-colour avatar block and the author name, descriptions clamp to three lines, and the card bottom is now a fixed footer with badges left and ★ stars right, matching mainstream marketplaces.
- Market plugin: the category highlight's first-placement suppression was frame-dependent — it flipped the flag back inside a requestAnimationFrame, and a background or unfocused window throttles those callbacks, so the flag stayed on (measured: 30 samples over 4.35 s, never cleared). The placement and the flag are now written straight to the DOM with one forced reflow, so the behaviour no longer rides the frame clock: measured, the first mount shows 0 transitions (no entrance motion), a later selection still shows the two 160 ms indicator transitions, and in an unfocused window the flag reads false immediately. The skill name's native title= became the kernel Tooltip (the suite's convention since 0314be5), and the detail interface lost a homepage field that was never assigned.
- Plugin market: opening the catalog no longer re-downloads the whole thing. The primary source (~5 MB) was fetched unconditionally whenever the cache expired — the main cause of slow opens on mainland links. Downloads now carry the previous response's ETag/Last-Modified; an unchanged source answers 304 and the local cache is reused (measured 5.17 MB / 8.1 s → 0 bytes / 0.33 s), and an expired cache still renders its rows. gzip negotiation is back (roughly 4x less transfer), and the old "proxy strips content-encoding" failure is answered with a byte-level gzip magic probe instead of reporting the source as broken.
- The plugin market becomes a conversation-area page: the entry stays in the sidebar foot, and opening it covers exactly the conversation column (the sidebar remains visible), tracking window resizes and scrolls live; closing a session or leaving the conversation collapses the page automatically, and Escape closes too. Data and install flows are unchanged.
- Plugin market: the panel opens as a full-surface page (fade + slight rise) instead of a 460px drawer sliding from the right, with head/tabs/content capped and centered on wide windows and the close control in the panel header; catalog entries whose source name is a repository path no longer pose as plugin titles (renamed to their npm name where one exists, dropped otherwise), and author avatar blocks shrink to a quiet round mark.
- Market plugin: a skill card's name now opens a detail card (full description, download/star/version counts, sub-category labels, last update, author page, plus install or uninstall in place); installed-skill cards gained the skill's own description, with the size line moved onto the same footer row the plugin cards use instead of standing alone as a grey line. Fixed the detail endpoint being parsed as the list envelope ("answered code undefined"), and the host build's missing ESM require handoff that made the whole plugin fail to load (the reported "all the buttons are gone"). Added the hover feedback the base, primary and danger buttons and the tabs never had; selecting the already-selected category no longer refetches, and the filter highlight no longer plays an entrance animation when switching tabs.
- The plugin market gains a Skills tab: the public skills catalog is in (server-side search, category chips, paging), skills install as zips into `$DSH_HOME/skills` (per-entry path checks + staged atomic replace, missing SKILL.md refused), with an installed list (file count/size) and uninstall; the hint after install is that the kernel discovers it on its next scan. Category labels and every string ride the bilingual dictionaries, and zip extraction errors are English diagnostics.
- Desktop tooltips are unified onto the kernel's own Tooltip component: 61 native `title=` attributes across 12 suite plugins are replaced (icon buttons, badge explanations, truncated-path reveals, destructive-action hints, office capsule hints) — the system grey bubble with its ~1s delay becomes the instant brand-styled bubble (500ms delay on buttons to survive a sweep, 0ms for text reveals, path bubbles capped at 640px); buttons keep their `aria-label` and bubbles portal to the body where a clipping ancestor would hide them; the remaining 8 `title=` attributes are confirmed dialog-title props of the confirm component, not native tooltips, and stay.
- Office suite: the capsule bar's stylesheet now self-heals. The four office plugins injected theirs once from apply(), after which nothing owned its lifetime; measured on a live install, all four `<style>` tags had gone and the bar rendered as a bare div — `display: block`, four stacked hosts, a width of 48px, and no 8px gap to the card — and since apply() never ran again it stayed that way. Every reconcile pass now re-asserts its own stylesheet, so a dropped tag grows back on the next frame.
- Plugin presets: drops a peer-dependency declaration that was never used (`@deepseek-ai/dsh-client-ui-primitives`, a stray line from 0314be5 — the plugin's source never references the Tooltip component); a manifest-only correction with no behaviour change.

## [v0.14.8] - 2026-10-02

### 中文
- 设置页新增「关于 DSH-APP」一行（order 26，本套件最后一行）：这里回答「这台机器上装的是什么」——外壳版本、内核版本与它所在的通道、Electron 与 Node 版本、平台，以及数据目录与日志目录（可复制数据目录路径、一键打开日志目录）。三个操作（检查应用更新、检查内核更新、重启服务）**与托盘右键菜单调的是同一个函数**，两处入口不会各自漂移；开发运行、或没有接更新器的构建会直接说明，而不是给一个点了必然失败的按钮。
- 外壳：**内核目录被磁盘清理工具按名字删掉文件时不再「看起来完整」**——启动前核对制品自带的文件清单（`runtime/app/runtime-files.json`），缺文件即按损坏安装处理（本机实测比此前多发现 10 个被删文件），且不再退回同样损坏的上一版内核，改为直接重新展开安装包内的内核。无法判定的情形（清单缺失或损坏、路径过长）一律放行，避免把完好安装锁死。
- 并行子代理：**内核的子代理槽位上限不再让条目直接失败**。撞到上限的条目改为缩池并重新排队，重试预算只留给真正的传输失败——此前一次拒绝就是一个永久失败项，而批次仍以同样的宽度继续压上去；`subagent` 行的 `maxActiveSubagents` 抬到 16，swarm 并发对齐到 12，余下 4 个槽位留给模型自己的委派（池按根代理计，两条路径此前在抢同样 8 个槽位）。
- 外壳：**更新包下载完、但用户选择「稍后」或因还有任务在跑而放弃安装时会被删除**。此前这两条路径直接返回，而待安装记录只在真正安装时才写入，于是没有任何代码再认领这个文件——一次推迟就在系统临时目录里留下约 200 MB 的安装包。

### English
- Settings gains an "About DSH-APP" row (order 26, the last one of the suite): it answers what this machine has installed — the shell version, the kernel version and its channel, the Electron and Node versions, the platform, and the data and log directories (copy the data path, open the logs in one click). Its three actions (check app updates, check kernel updates, restart the service) **call the same function the tray menu does**, so the two entry points cannot drift; a dev run, or a build with no updater wired, says so instead of offering a button that can only fail.
- Shell: **a kernel directory whose files a disk cleaner removed by name no longer passes as complete** — the start checks the artifact's own file inventory (`runtime/app/runtime-files.json`) and treats a missing file as a broken install (10 deleted files it previously missed), and it no longer rolls back into an equally damaged previous kernel, going straight to re-extracting the bundled one. Anything it cannot judge (no inventory, a corrupt one, an over-long path) is allowed through, so a healthy install is never locked out.
- Swarm: **the kernel's live-child limit no longer fails items outright**. An item that hits the ceiling now shrinks the pool and re-queues, leaving the retry budget to genuine transport failures — one rejection used to become a permanently failed item while the batch kept launching at the same width. The `subagent` row's `maxActiveSubagents` rises to 16, with swarm's ceiling aligned to 12, leaving four slots for the model's own delegations (the pool is keyed per root agent, so the two paths were competing for the same eight slots).
- Shell: **a downloaded update package is deleted when the user picks "later", or abandons the install because work is still in flight**. Both paths used to return, and the pending-install record is written on the install path only, so nothing ever claimed the file again — one deferral left a ~200 MB installer in the system temp directory.

## [v0.14.7] - 2026-10-01

### 中文
- 网页搜索插件：**开 TUN/虚拟网卡时 `web_fetch` 不再必然失败**。宿主自己的抓取实现用系统解析、并对解析结果做公网校验，而 TUN 客户端把所有域名解析成 `198.18.0.0/15`，于是请求在发出前就被拒（`WEB_BLOCKED_URL`）。现在 `web_fetch` 由套件自己的 provider 承接：保留宿主原有的 URL 策略、同源重定向、字节与字符上限、字符集解码和全部错误码，只换地址来源——有代理时走代理（不在本地解析），网络干净时仍用系统解析（行为零变化），探到投毒时改走 DoH 加密解析。代理路由同步对齐内核策略（loopback 与非法 scheme 一律直连，NO_PROXY 支持端口与 `*.` 前缀）。
- 网页搜索插件：**修掉一个公网校验的绕过**。地址判定换用宿主同款 `ipaddr.js` 复刻其谓词；此前手写的前缀表认不出 IPv4-mapped IPv6 等写法，`http://[::ffff:7f00:1]/` 这类 URL 会被放行并直连本机回环服务（浏览器把 `::ffff:127.0.0.1` 规范成这种十六进制形态，所以这不是理论构造）。6to4、Teredo、NAT64 包装的回环地址与 TEST-NET 等保留段也一并不再放行，与宿主判定完全一致。
- 网页搜索插件：设置页「端到端自检」现在给的是**证据而不是断言**：新增「抓取网络」一行（说明下一次 `web_fetch` 会走哪条解析路径，按下按钮即重新判定，不再复用最长十分钟的旧结论）与「抓取探测」一行（经 `ctx.web` 真抓一次网页，报告状态码、字节数与耗时，失败则带错误码）。

### English
- Web search plugin: **`web_fetch` no longer fails outright on a TUN/fake-IP network**. The host's own fetch provider resolves through the system resolver and validates the answer, while a TUN client resolves every hostname into `198.18.0.0/15` — so the request is refused before a packet moves (`WEB_BLOCKED_URL`). `web_fetch` is now served by the suite's own provider: the host's URL policy, same-origin redirects, byte and char caps, charset decoding and the whole error taxonomy are kept, and only the address source changes — an injected proxy wins (nothing resolved locally), a clean network keeps the system resolver with zero behaviour change, and a poisoned one moves to DNS-over-HTTPS. Proxy routing was aligned with the kernel's policy (loopback and rejected schemes stay direct, NO_PROXY honours ports and a `*.` prefix).
- Web search plugin: **a public-address check bypass is closed**. Address classification now reproduces the host's own predicate through the same library it uses (`ipaddr.js`); the hand-written prefix table could not recognise IPv4-mapped IPv6 and similar spellings, so a URL like `http://[::ffff:7f00:1]/` was allowed through and reached a loopback service — and browsers normalise `::ffff:127.0.0.1` into exactly that hex form, so this was not a theoretical construction. 6to4, Teredo and NAT64-wrapped loopback addresses and reserved blocks such as TEST-NET are refused too, matching the host exactly.
- Web search plugin: the settings page's end-to-end self-check now reports **evidence instead of an assertion**: a "fetch network" line (which resolution path the next `web_fetch` will take, re-judged on every press rather than reusing a verdict up to ten minutes old) and a "fetch probe" line (one real fetch through `ctx.web`, with status code, byte count and latency, or a coded failure).

## [v0.14.6] - 2026-09-30

### 中文
- 应用内更新不再把新版本装到默认位置：此前安装器会先删掉记录安装路径的注册表项，再按该键去读路径，读到空值便回落到 `C:\Program Files`——你装在别的盘上时，更新就静默换了地方。现在只清掉用于调用旧卸载器的那个键，记录路径的键保留，旧目录仍按它给的路径删除。
- 办公组件：内核只要求套件本身时，磁盘上「同一套件 + Python 集」的产物直接算满足要求，不再提示更新；诊断页的「已安装」判定改按 shell 的结论，而不是版本字符串是否相等。
- 鲸鱼背景在 v0.14.5 之后消失：外壳开始发布 `data-windows-titlebar`（标题栏适配要用），于是内核标题栏布局的两条规则生效——frame 与中列各自被刷成不透明底色。鲸鱼画布在最底层（`z-index: -1`），被整片盖住。现在鲸鱼的样式表按同等优先级把这两处底色改为透明；实测量：标记打开时，隐藏画布对页面像素的影响从 0 个恢复到 2485 个（与关闭标记时完全一致），两种主题下的底色与原先相同。

### English
- An in-app update no longer installs into the default location: the installer used to delete the registry entry that records the install path before reading it, so it read an empty value and fell back to `C:\Program Files` — an install on another drive silently moved. Only the entry that summons the previous uninstaller is cleared now, the path entry is kept, and the old directory is still removed by the path it holds.
- Office components: a payload carrying the kit plus its Python set now serves a kernel that requires the kit alone, so the row stops offering an update whose only possible outcome was the same payload again, and the diagnostics page reads "installed" from the shell's verdict instead of comparing version strings.
- The whale background disappeared after v0.14.5: publishing `data-windows-titlebar` (which the caption adaptation needs) activated two kernel rules that fill the frame and the center column opaquely, and the canvas paints in the lowest layer, so it was buried whole. The whale's own stylesheet now makes both fills transparent at matching specificity; measured, with the marker on, hiding the canvas went from changing 0 page pixels to the same 2485 it changes with the marker off, and the base colour is unchanged in both themes.

## [v0.14.5] - 2026-09-30

### 中文
- 家层里带 config 的设置行不再让应用永远改不动：内核组装顺序是「bundle 层 → profile 补丁 → 家层（`$DSH_HOME/cordis.patch.yml`）→ 命令行 overlay」，家层排在后面就会把应用写进 profile 补丁的值压住，配置编辑器因此在写入前直接拒绝（`overridden by a home patch`）。现在启动就绪后检测这类行，经你确认把它移入本 profile——值按原字节保留，两个文件都先备份，其它 profile 回落到各自默认值；无需重启即可在设置里修改。
- 跟随内核线到 0.2.0-rc.2：根 23 个 `@deepseek-ai/dsh-*` spec 与 16 个插件的 peer/dev 一起升到 `^0.2.0-rc.2`，并按换线规程清空根与全部插件的 `node_modules`/lockfile 重装（保留旧 lockfile 会 ERESOLVE 失败）；运行时按新线重建，全部门禁与真机检查重跑。
- 内核运行时构建会在开始前清掉本机 `runtime-dist/` 里**同一目标平台**的旧版本产物（旧 runtime 与旧 office payload 及其 sha512 附属文件），只保留本次要构建的版本。此前每次换线都会留下约 400 MB 再也读不回来的文件（三个线累积到 1.9 GB）。
- 启动页的留白带不再是黑条：片子保持**完整放下**（不裁切），同一条片子在背后铺一层放大模糊的底衬把窗口填满，并重调两层遮罩——顶部 36px 保持足够深度让原生窗口按钮的浅色符号可读，中段随即淡出，底部只压 dock 文字那一段。实测：顶部留白带走片上颜色（左暗墙到右亮窗，采样跨度 70），控件条亮度 30/53 仍可读。
- 标题栏配色在所有状态下都与页面主题一致：启动即是正确颜色（不再等主题变化才纠正）、打开自己的对话框或插件市场时同样跟随，深色下不再出现右上角发黑的一块。此前启动时采样早于主题写入、标题栏底带被内容层盖住、对话框遮罩写死黑色且铺满视口，三者叠加成了这几个现象。
- 打开「添加插件」这类对话框时，右上角窗口按钮所在的标题栏不再被遮罩压成深色，颜色继续跟随页面主题（浅色页面白色标题栏、深色页面深色标题栏）。原因是内核的模态遮罩靠 `--dsh-frame-chrome-top` 避开标题栏，而外壳从未发布该变量，遮罩因此盖住了标题栏。
- 应用更新在替换进程前先问内核有没有任务在跑：宿主自己的 `quit-inspection` / `update-tasks` 回答（正在生成、跑工具、子智能体、排队消息、后台作业都算），有任务时先警告再让用户决定；宿主答不上来一律按「有任务」处理。此前是直接启动安装向导并退出，会把正在进行的对话静默切断。

### English
- A home-layer row that carries a config no longer blocks the app for ever: the kernel composes `bundle layers → profile patch → home layer ($DSH_HOME/cordis.patch.yml) → command-line overlays`, so a row in the home layer shadows what the app writes into the profile patch and the configuration editor refuses the write before touching anything (`overridden by a home patch`). The shell now detects those rows once the app is up and, with your confirmation, moves them into this profile — the value is kept byte for byte, both files are backed up first, other profiles fall back to their own defaults, and the setting becomes editable without a restart.
- The kernel line is followed to 0.2.0-rc.2: the root's 23 `@deepseek-ai/dsh-*` specs and the 16 plugins' peer/dev ranges move to `^0.2.0-rc.2` together, with the documented clean reinstall (keeping the old lockfile ERESOLVEs), and the runtime is rebuilt on the new line with every gate and the real-machine checks re-run.
- The kernel runtime build now retires this machine's `runtime-dist/` artifacts of OTHER versions for the same target cell before it starts (the old runtime, the old office payload and their sha512 sidecars), keeping only the version being built. Each kernel-line bump used to leave ~400 MB nothing could ever read back again (1.9 GB after three lines).
- The splash's letterbox bands are no longer black bars: the film still fits WHOLE (never cropped), the same clip runs blurred and filling behind it, and the two scrims are retuned — depth kept over the 36px control strip so its light symbols stay readable, a fade immediately under it, and a floor only where the dock's text sits. Measured: the top band carries the film's own colours (dark wall to bright window, a 70-level spread across the samples), and the strip stays at luma 30/53.
- The title bar matches the page theme in every state: it is correct from the first paint instead of only after a theme change, it follows when a dialog or the plugin market is open, and the dark block at its right end is gone. Three causes stacked up: sampling ran before the theme was written, the band was painted over by the content column, and the dialog scrim was a hardcoded black spanning the whole viewport.
- Opening a dialog such as "add plugin" no longer darkens the title bar that holds the window buttons: the strip keeps following the page theme (white on a light page, dark on a dark one). The kernel's modal mask reserves the caption through `--dsh-frame-chrome-top`, which the shell never published, so the scrim painted over the title bar.
- The app update now asks the kernel whether work is in flight before it replaces the process: the host's own `quit-inspection` / `update-tasks` answers it (generating, running a tool, subagents, queued messages and background jobs all count), the user is warned and decides when there is work, and an unanswerable host always reads as "work in flight". It used to spawn the installer and quit outright, cutting a running conversation in half.

## [v0.14.4] - 2026-09-29

### 中文
- **跟随内核线到 0.2.0-rc.1**：24 个 `@deepseek-ai/dsh-*` 依赖与 16 个插件的 peer/dev 范围必须一起升（插件各自解析自己的 `node_modules`，只改根 spec 会让它们继续编译在旧线上、而运行时加载的是新线），锁文件整体重建。上游列出的 8 处破坏性变动没有一处打到我们的代码，我们依赖的 12 个运行期 API 全部存活；运行时按新线重建，真机启动到 `host ready`，内核写入的设置跨重启存活且仍是生效行。
- **外壳不再重建 profile 的 `cordis.patch.yml`**（数据丢失修复）：0.1.7 起内核把用户设置写在这个文件里，而每次启动的重建会把它们冲掉——全新 profile 上外观、首启声明、搜索 provider、账号身份四项全丢。套件的行改由 profile 自己声明的 bundle 层承载，内核成为该文件唯一的写者，启动时顺带清掉 patch 里残留的套件 insert 块。插件市场同时修正：块内与内核设置行同 id 时，启用不再连带删掉用户的设置行，禁用也不再静默不生效。
- **启动页改成循环播放的开场片**：进度条、五个步骤轨与文案重做成叠在片子上的一栏（有总长时显示百分比，无总长时走柔光扫动而不是冻住），新增声音开关——默认静音（还没有任何用户手势时，带声自动播放本就必被拒），点一下即开声；失败卡改为居中对话框，仍跟随系统主题。片子 2048×1152 / 10.1s，放在 `static/media/` 随外壳打进 asar，打包门禁改为放行该子目录并断言片子在场。
- **启动页两处收尾**：原生窗口控件条在片子上改为**透明**（页面不再在控件区声明不透明底色，外壳侧保留 alpha——它此前被刷成一条不透明近黑），片子改为**完整放下**而不是裁切填满（默认窗口尺寸下 `cover` 会左右各裁约 70px，裁掉的正是 logo 的左边缘）。
- **日程页在 0.2.0 上不再丢**：这一行改为随套件插入（不再改写上游的禁用行——0.2.0 的 web bundle 已不携带该行，改写没有目标），此前每次启动会打两条 `patch: entry "ui-schedule" not found`，而日程页与提醒目录静默缺失。定时任务的工具调用与到点投递已真机实测通过。
- **启动时顺手摘掉套件已失效的残留行**：老外壳写的「启用」行（如 `- id: ui-schedule` + `disabled: false`）在 0.2.0 上没有可改写目标，安全模式（套件层为空）下会重新打出 `patch: entry … not found`。只摘同时满足三个条件的行——id 由当前 overlay 以 insert 声明、没有 config、状态与层里那行一致——带配置的行与用户自己关掉的行一律保留，迁移前照旧留 `.pre-suite-layer-*` 备份。
- **插件市场把「放开一次发布冷静期」放进命令本身**：这个 profile 的锁文件按常态就钉着冷却期内的版本（套件与跟随的内核线当天发布、用户刚装过的插件也是），而 pnpm 在每条命令前校验锁文件，所以装卸此前都要先失败一次才成功；现在一次就成，profile 自己的策略与其余运行都照旧，也不写回任何文件。
- **上游那两条「仅桌面端」的产品遥测行不再显示为「启动失败」**：桌面宿主把 profile 报成 `desktop`，于是上游自己的禁用判据在我们这儿不成立、该行照常加载并因缺 `DSH_CLIENT_VERSION` 校验失败；套件层现在把它们显式关掉——本客户端默认不把使用事件上报到 DeepSeek 的采集端点，安全模式下也一样。

### English
- **The kernel line is followed to 0.2.0-rc.1**: the 24 `@deepseek-ai/dsh-*` specs and the 16 plugins' peer/dev ranges have to move together (a plugin resolves its own `node_modules`, so changing the root specs alone would leave them compiling against the old line while the runtime loads the new one), with the lockfile rebuilt from scratch. None of the eight breaking changes upstream listed reaches this code and all 12 runtime APIs we depend on survive; the runtime is rebuilt on the new line, a real start reaches `host ready`, and a kernel-written setting survives the next start as the row in effect.
- **The shell no longer regenerates the profile's `cordis.patch.yml`** (a data-loss fix): since 0.1.7 the kernel stores user settings in that file and the per-start rewrite dropped them — a fresh profile lost appearance, the first-run notice, the search provider and the account identity. The suite's rows now travel in a bundle layer the profile names, the kernel is that file's only writer, and each start clears any suite insert blocks left in the patch. The plugin market also stops confusing the kernel's settings row with its own disable row: enabling no longer deletes the user's setting, and disabling no longer silently does nothing.
- **The splash now plays the opening film on loop**: the progress bar, the five-step rail and the copy are redesigned as one dock over it (a real ratio shows a percentage; without a total the bar sweeps instead of freezing) plus a sound toggle — muted by default, because an unmuted autoplay is refused outright before any user gesture, and one click is that gesture. The failure card is a centred dialog and still follows the system theme. The film is 2048x1152 / 10.1s, lives in `static/media/` inside the asar with the shell, and the packaging gate admits that subdirectory and asserts the film is present.
- **Two follow-ups on the splash**: the native window-control strip is transparent over the film now (the page declares no opaque colour under those controls and the shell keeps the alpha — it used to be painted a near-black opaque bar), and the film FITS instead of filling by cropping (at the default window size `cover` cut ~70px off each side, which is the wordmark's own left edge).
- **The schedule page no longer drops on 0.2.0**: the row is inserted by the suite instead of overriding upstream's disabled row — 0.2.0's web bundle no longer ships one, so the override had no target, every start logged two `patch: entry "ui-schedule" not found` lines, and the schedule page and its reminder catalog were silently absent. The tool call and the delivery of a due reminder were verified end to end on a real machine.
- **Startup now also drops the suite's spent rows from the profile patch**: an enable flip an older shell wrote (`- id: ui-schedule` + `disabled: false`) has no target on 0.2.0 and re-logs `patch: entry … not found` in safe mode, where the suite layer is written empty. Only rows meeting all three conditions go — the id is one the current overlay INSERTs, the row carries no config, and its state matches the layer's own — while rows carrying settings and rows a user switched off are kept as they are, with the same `.pre-suite-layer-*` backup as the rest of the migration.
- **The market now carries the one-shot release-age lift on the command itself**: this profile's lockfile routinely pins versions inside pnpm's cooldown window (the suite and the followed kernel line publish same-day, as does every plugin just installed) and pnpm verifies the lockfile before every command, so install and uninstall used to fail once before succeeding; they now succeed first time, with the profile's own policy and every other run untouched and nothing written back.
- **The upstream desktop-only product-telemetry pair no longer shows up as a failed plugin**: the desktop host reports the profile as `desktop`, so upstream's own guard does not hold here and the row loaded only to fail its config validation for the missing `DSH_CLIENT_VERSION`. The suite layer now switches both rows off — this client does not report usage events to DeepSeek's collector by default, safe mode included.

## [v0.14.3] - 2026-09-27

### 中文
- 内核子进程重启的原因现在写进 `dsh-kernel.log`，不再只发给一个打包版不存在的控制台。
- 钉住内核自带的办公转换组件版本，让重建后的内核不会要求一个尚未发布的办公组件版本、导致用户点「更新」必然失败。
- 诊断页的办公组件行现在显示已安装的版本，并把「有新版本可更新」与「从未安装」分开，不再把已有引擎的机器报成未安装。

### English
- The kernel child's restart reason now reaches `dsh-kernel.log` instead of a console a packaged build does not have.
- Pin the office conversion kit the kernel ships, so a rebuilt kernel cannot demand an office-payload version no release carries — which made every "update" a user could click fail.
- The diagnostics office-components row now shows the installed version and tells an available update apart from a first install, instead of reporting a machine that already holds an engine as "not installed".

## [v0.14.2] - 2026-09-25

### 中文
- 安装与更新不再弹「DSH APP 无法关闭」：旧版卸载器在 `--updated` 下必定失败退出（实测四组隔离场景，与文件数量无关），安装器重试五次后弹框。现在安装器在调用旧卸载器前先移除其注册表项与旧目录，旧卸载器不会被运行；新卸载器的删除逻辑也改为直接删除，从根源上不再触发该失败。

### English
- Installs and updates no longer raise "DSH APP cannot be closed": the previous version's uninstaller always fails under `--updated` (four isolated scenarios, independent of file count), and the installer retried five times before showing that dialog. The installer now removes the old registry entries and directory before that uninstaller would be invoked, so it never runs; the new uninstaller's delete logic also removes in place, so the failure cannot recur.

## [v0.14.1] - 2026-09-25

### 中文
- 智能体团队浮窗不再透明：皮肤伪元素过去被设置对话框的拖拽条规则（`[class*="_panel"]::before`，把整块面板改成 20px 拖拽区）劫持，规则收窄到 `data-shortcut-modal="settings"` 后恢复；玻璃填充同时改为近不透明，补上本壳不渲染 backdrop-filter 的缺口。
- 窗口控件条不再吞掉原生按钮的鼠标：标题行拖拽区过去盖住最小化/最大化/关闭，右侧打出 no-drag 洞后按钮的提示与点击恢复（悬停高亮由系统绘制，缺失是已知上限）。

### English
- The Team panel is no longer see-through: its skin pseudo-element was hijacked by the settings dialog's drag-strip rule, now scoped to `data-shortcut-modal="settings"`; the glass fill is near-opaque as well, covering this shell's unrendered backdrop-filter.
- The window-control strip no longer swallows the native buttons' mouse: the title-row drag region used to cover minimize/maximize/close, and a no-drag hole over the strip restores their tooltips and clicks (the hover highlight is system-drawn; its absence is a known ceiling).

## [v0.14.0] - 2026-09-25

### 中文
- **Windows 安装器不再把共享目录里的其他软件当成自己**：应用运行检测过去匹配“可执行路径以安装目录开头”的所有进程，安装目录选到共享目录（如 `Program Files` 根目录）时会把其他软件当成要关闭的进程，反复弹“DSH APP 无法关闭”（实测命中 8 个有道词典进程）。现在只精确匹配 `$INSTDIR\DSH APP.exe`，共享目录里的邻居不受影响。
- **修复装在其他盘时覆盖更新被“无法卸载旧版本”拦死**：更新路径上旧版卸载器会先把安装文件逐个搬进 TEMP 目录再删除，而 NSIS 的重命名不能跨盘——装在 D 盘、TEMP 在 C 盘时第一个文件就失败，卸载器退出码 2，安装器重试 5 次后以 `Failed to uninstall old application files` 终止（应用内更新从非系统盘安装必现）。安装器现在带兜底：旧卸载器失败或无法启动时，自己用逐文件删除（不受盘符限制）清掉旧安装并继续安装。用户数据（`~/.dsh`、应用 userData）全程不在删除范围。

### English
- **The Windows installer no longer mistakes other software in a shared directory for itself**: the app-running check matched every process whose executable path starts with `$INSTDIR`, so installing into a shared directory (a Program Files root) found unrelated software and looped on "DSH APP cannot be closed" (measured: eight dictionary processes). It now matches exactly `$INSTDIR\DSH APP.exe`, so a neighbour in a shared directory is never disturbed.
- **Updates from another drive no longer die on "Failed to uninstall old application files"**: on the update path the previous version's uninstaller moves every installed file into TEMP before deleting, and NSIS's rename cannot cross volumes — an install on D: with TEMP on C: failed on the first file, the uninstaller exited 2, and the installer gave up after five retries (every in-app update from a non-system drive). The installer now falls back to removing the previous install itself (a per-file delete, volume-agnostic) when the old uninstaller fails or cannot be launched. User data (`~/.dsh`, the app's userData) is never in scope.

## [v0.13.9] - 2026-09-25

### 中文
- **Windows 安装器在安装阶段预解包内置内核，首启不再付解包代价**：安装器的 `customInstall` 钩子用系统 `tar.exe` 把 `resources/kernel/kernel.tgz` 解到 `resources/kernel-staged/`，首启直接搬树激活（同盘重命名、跨盘复制）。实测同一棵 rc.2 运行时：内核安装从 **18.2 秒降到 0.3 秒**。tarball 的 sha512 在碰暂存树之前照验，暂存树缺失、半截或 manifest 不符全部回退到应用自己解包——预解包失败只是首启慢一点，不是装不上。仅 Windows（其他平台安装器没有 NSIS 钩子）。
- **配置备份补上迁移真正需要的两块，密钥携带从“拒绝”改为“告知”**：备份现在包含 home 层补丁（`~/.dsh/cordis.patch.yml`，用户手写提供商路由的家）和 dsh 凭据库（`.credentials.yaml`，API 密钥明文）——此前两者都不在包内，换机器等于重填所有钥匙。两块都按精确归档路径准入，凭据库覆盖前自动留副本。内容扫描不再拒导：命中改为收集 `{文件, 规则}` 警告，随导出响应经 `x-dsh-backup-warnings` 头返回，客户端提示“ZIP 内含明文密钥，只在本机保管或先加密再传输”；凭据库即使内容不命中任何规则也必定告警。恢复与覆盖确认的文案同步补上凭据库，冲突列表里 `credentials.yaml` 显示为「凭据库（API 密钥）」。
- **窗口适配跟上 rc.2 的新表面**：`window.open` 子窗过去只继承标题栏叠加、不继承注入 CSS 与颜色同步（自动化任务弹窗的按钮压在原生窗口按钮下）；右侧边栏顶部的分栏/全屏/收起按钮与调度目录页眉的「新建」按钮都已推离原生按钮带。新增 `scripts/probe-chrome-surfaces.cjs` 用真内核逐元素测量这类几何。
- **鲸鱼背景只在会话面显示**：插件页等非会话面上，鲸鱼曾以欢迎态位置悬停（`pollState` 把“没有 data-phase”当成新会话面）。现在非会话面收起画布，回到会话面恢复；phase 查询限定在中心列内，设置页签与输入框自带的 `data-phase` 不再误判。

### English
- **The Windows installer pre-extracts the bundled kernel at install time, so the first launch pays no extraction**: the installer's `customInstall` hook unpacks `resources/kernel/kernel.tgz` into `resources/kernel-staged/` with the system `tar.exe`, and the first launch adopts the staged tree directly (a rename on one volume, a copy across volumes). Measured on the same rc.2 runtime: the kernel install went from **18.2 s to 0.3 s**. The tarball's sha512 is still verified before the stage is touched, and a missing, half-written or mismatching stage falls back to the app's own extraction — a failed pre-extraction is a slower first launch, never a broken install. Windows only (the other platforms' installers have no NSIS hook).
- **The config backup now carries the two things a migration actually needs, and key material moved from "refused" to "disclosed"**: the backup includes the home patch layer (`~/.dsh/cordis.patch.yml`, where users hand-write provider routes) and dsh's credential store (`.credentials.yaml`, API keys in plaintext) — both were absent before, so a new machine meant re-entering every key. Both are exact-path members, and the store is sidecarred before an overwrite. The content scan no longer refuses the export: hits are collected as `{file, rule}` warnings that ride the answer in an `x-dsh-backup-warnings` header, which the client turns into "the zip holds plaintext keys — keep it local or encrypt it"; the store is reported even when its content matches no rule. Restore and overwrite copy now names the store, and the conflict list shows `credentials.yaml` as "the credential store (API keys)".
- **The window chrome caught up with rc.2's new surfaces**: a `window.open` child inherited the title-bar overlay but never the injected CSS or the color sync (the automation-task popup's buttons sat under the native controls); the right dock sidebar's split/fullscreen/collapse buttons and the schedule catalog's create button now clear the native strip. `scripts/probe-chrome-surfaces.cjs` measures this geometry element by element against a real kernel.
- **The whale background shows on conversation surfaces only**: on foreign pages (plugins, settings) it hovered at the welcome position, because `pollState` read "no data-phase element" as the new-session state. It now parks on foreign surfaces and returns with the conversation; the phase query is scoped to the center column, so the settings tabs' and the composer's own `data-phase` no longer pose as one.

## [v0.13.8] - 2026-09-24

### 中文
- **内核跟进 0.1.7-rc.2**：23 个 `@deepseek-ai/dsh-*` 依赖升到 `^0.1.7-rc.2`，锁文件整体重建（旧锁钉死 rc.1 的传递闭包，只改 spec 会 ERESOLVE）。rc.2 的 web-app bundle 自己带了 `schedule` 行（`disabled: true`），与 overlay 的 insert 行在组合树里同时存在——**实测这不是 duplicate loader entry 失败**：所有层的 patch 在同一次 `applyEntryPatches` 调用里应用，树内条目按 id 取**最后一行**，我们 append 在最后。`--dump-config` 显示两行且无跳过警告；带该 insert 行的真实 profile 启动 rc.2 健康就绪。**保留 insert 而不改成行覆盖**：行覆盖在**没有**该行的内核上是空操作，而 rc.2 启动失败后的回滚目标是 rc.1——被跳过的行只留一行日志，schedule 静默消失。
- **内核字节链改为镜像优先**（ModelScope → 官方 → 公共代理），与外壳安装包链一致。理由是这次下载的**进程归属**：它发生在外壳里、用的是裸 `fetch`，既看不到为 `web_fetch` 注入内核子进程的代理环境，也会被 TUN 客户端在网络层拦走——挂不挂代理都一样。旧顺序下每次内核更新都要先等一次缓慢或失败的 GitHub 尝试，才轮到国内可达的镜像。**元数据链不动**（官方优先、fail-closed，镜像只在官方网络不可达时补），每个候选仍按官方 sidecar 的 sha512 校验，镜像 serve 别的内容只会验证失败后落到下一个源。文档、注释与 11 处钉顺序的测试同步更新。
- **更新后窗口自动到前台**：NSIS 重拉的进程带 `--updated`，外壳在文档就绪后显式 `focus()`——此前更新完新窗口可能留在用户当时看的窗口后面。
- **rc.2 的 office kit 0.1.1 复验：外壳侧无需改动**。host 依赖升到 `^0.1.1`，但它只用 `import.meta.resolve` 推 `lib/cli.js` 路径、交给 skill-office 做存在性检查，不校验版本；垫片停在 0.1.0 照旧满足（入口按 payload 内 kit 自己的 manifest 解析，与版本解耦；runtime 自带 Node v24.18.0，满足 kit 的 `>=22.19.0`）。载荷的内容版本在 rc.1 → rc.2 之间**保持 0.1.1-py3.12.14 不变**（kit 0.1.1 + python 3.12.14 + 引擎，按发布流程的格暂格构建），所以已下载过该载荷的用户**不会**被要求重装；只有停在旧 0.1.0 载荷的用户需要下一次——这正是按内容版本寻址的设计目的（真机转换待启动确认时一并验）。

### English
- **The kernel line is followed to 0.1.7-rc.2**: the 23 `@deepseek-ai/dsh-*` specs move to `^0.1.7-rc.2` with the lockfile rebuilt (the old lock pinned rc.1's transitive closure, so editing specs alone ERESOLVEs). rc.2's web-app bundle now ships its own `schedule` row (`disabled: true`), so the composed tree carries it twice alongside the overlay's insert — **measured, that is NOT a duplicate-loader-entry failure**: every layer's patches are applied in ONE `applyEntryPatches` call, entries are keyed by id within a tree and the LAST row wins, and ours is appended last (`--dump-config` shows both rows with no skipped-patch warning; a real-profile boot with the insert row came up healthy on rc.2). **The insert is kept rather than a row override** because an override no-ops on a kernel WITHOUT the row: after a failed rc.2 boot the rollback target is rc.1, where a skipped row would drop schedule silently with only a log line.
- **The kernel byte chain is mirror-first now** (ModelScope → official → public proxies), the same order the installer chain uses. The reason is WHO downloads: the shell process, over a bare `fetch` — it never sees the proxy environment injected into the kernel child for `web_fetch`, and a TUN client routes the shell's own connections at the network layer, proxy or not. Under the old order every kernel update waited out a slow or failing GitHub attempt before reaching the host a mainland user can actually reach. **The metadata chain is unchanged** (official-first, fail-closed, mirrors only when the official host is unreachable at the network level), and every candidate is still gated by the official sidecar's sha512, so a mirror serving different content fails verification and falls through. Docs, comments and the 11 order-pinning tests move with it.
- **The window comes to the front after an update**: a launch the NSIS installer started carries `--updated`, and the shell focuses the window explicitly once the document is in place — previously the new window could sit behind whatever the user was looking at.
- **rc.2's office kit 0.1.1 checked: no shell-side change needed**: the host's dependency rose to `^0.1.1`, but it only resolves `lib/cli.js` with `import.meta.resolve` and hands the path to skill-office for an existence check — no version validation. The shim stays at 0.1.0 and still satisfies it (its entry is resolved through the payload kit's own manifest, so it is version-agnostic; the runtime carries Node v24.18.0, meeting the kit's `>=22.19.0`). The payload's CONTENT version is unchanged from rc.1 to rc.2 — **0.1.1-py3.12.14** (kit 0.1.1 + python 3.12.14 + engine, staged per cell the way the release workflow does it) — so a user who already downloaded it is **not** asked again; only one still on the older 0.1.0 payload downloads once. That reuse is the whole point of addressing the payload by content (a real conversion is to be exercised during the launch confirmation).

## [v0.13.7] - 2026-09-24

### 中文
- **账号会话改为外壳持有，两个独立的启动事件不再有先后要求**。内核发布账号会话的时机（实测：**早于** host 自己的 `ready`）与外壳创建内嵌视图的时机是两个互不相关的事件。此前会话**只存在视图里**、用 `platformView?.setSession(...)` 应用——视图还没建时那次发布就被**静默丢弃**，症状是内嵌用量/充值页报「无账号会话」，只有真人登录一次才会暴露。上一版把视图的创建提前到 `server.start()` 之前，那只是**把顺序调对**：谁动了启动流程就会再犯。现在会话记录在外壳状态里、视图创建时自己取，**谁先谁后都不会丢**。
- **补上这类缺陷的自动化守卫**：新增两条结构性断言（与主题那条同一思路——"状态归谁所有"是返回值看不出来的不变量）：① 会话必须存在外壳状态、且视图创建时**先取会话再装 IPC**（页面在无会话的视图上打开就是这次要防的失败）；② **把原缺陷写成禁止的形状**——`platformView?.setSession(session)` 单独出现即失败，将来谁改回去测试先红。**这是上一版遗留的测试缺口，现已关闭。**
- **发布文档补两条这一版换来的教训**（`docs/agents/release-checklist.md`，决定 bump 什么之前先读）：① 行为变了但版本没 bump = **什么都没发**——v0.13.6 实测：四个插件改了可见行为却没动版本，采纳指纹停在 `7b7e969e`，外壳会判定"已采纳"而不解包新内核，用户看到旧 UI **且无任何报错**；② 外壳 tag **覆盖不到** runtime 里的代码——"修好重发外壳"不是插件改动的交付路径。同时给发布前核对加了必查项：每格 manifest 的 suiteVersion 必须是刚构建的那个（混合集合没有任何红灯），以及**从产物里把插件版本读出来**（漏 bump 某个插件只有这一步能发现）。

### English
- **The account session is shell state now, so two independent startup events no longer have an order requirement.** When the kernel publishes that session (measured: **before** the host's own `ready`) and when the shell creates the embedded view are unrelated events. The session used to live ONLY on the view and was applied with `platformView?.setSession(...)` — so a publication arriving while the view did not exist was **silently dropped**, and the embedded usage/top-up page then failed with "no account session", which only a real sign-in could surface. The previous release moved the view's creation ahead of `server.start()`, but that merely made the order correct: the next person to touch the startup flow would reintroduce it. The session is now recorded in shell state and read back by the view at creation, so **either order works**.
- **An automated guard for that class of defect**: two structural assertions (the same approach as the theme one — "who owns the state" is an invariant no return value shows). ① The session must live in shell state, and the view must be given it **before** the IPC surface is installed (opening a page against a session-less view is exactly the failure this guards). ② **The original defect is written down as a forbidden shape** — a bare `platformView?.setSession(session)` fails the test, so a future edit that reintroduces it goes red. **This closes the test gap the previous release left open.**
- **The release document gained the two lessons this release paid for** (`docs/agents/release-checklist.md`; read before deciding what to bump): ① a behaviour change with no version bump ships **nothing** — measured on v0.13.6, where four plugins changed visibly without a version change, the adoption key stayed `7b7e969e`, the shell judged the kernel "already adopted" and unpacked nothing, and the user saw the old UI **with no error anywhere**; ② a shell tag **cannot** cover code that ships inside the runtime, so "fix it and re-release the shell" is not a delivery path for a plugin change. The pre-publish checklist also gained two mandatory checks: every cell's manifest must carry the suite version just built (a mixed set turns nothing red), and **the plugin versions must be read out of the artifact** (a forgotten bump is visible only there).

## [v0.13.6] - 2026-09-24

### 中文
- **账号与余额页可用，并且能在应用内打开「查询用量」「充值」**。这块能力一直在内核里（`dsh-base` 已挂载 `authorization` / `deepseek-account` / `credentials`），缺的只是一个开关：内核的账号界面第一行就是 `if (!('dshDesktop' in globalThis)) return`，而本壳**没有 preload**，于是账号设置页、登录对话框、余额卡、头像菜单**全部静默不注册**，且不报任何错。现在主窗口带一个 preload，暴露**恰好两个**东西：一个冻结的 `window.dshDesktop` 标记，和 `window.dshPlatform`（open/setBounds/close 三个操作，全部由主进程校验「本窗口主框架 + app 文档」后才响应）。**令牌不经过这个桥**：主进程持有账号会话，内嵌页自己的 preload 通过同步通道取，app preload 里另有断言禁止它碰凭证通道。内嵌用量/充值页跑在**独立非持久分区**里：拒绝一切权限、禁止下载、只对 Platform origin 注入部署头、重定向后剥离、跨源导航拦截、`window.open` 走系统浏览器。**实测**：真机登录成功、账号菜单显示头像与「退出登录」、点充值在应用内加载 `platform.deepseek.com/top_up`（标题「DeepSeek 开放平台」）
- **修掉内嵌页「操作未完成，请重试」的两个缺陷**（都是首次实现里的真错）。① 帧校验用了 `new URL(frameUrl).origin`，而**自定义 scheme 没有 registrable origin**——实测 `new URL('dsh-app://app/index.html').origin` 就是字符串 `"null"`，于是每一次请求都被自己的校验拒掉（日志 `rejected sender`）。改为按 **scheme + host** 比较（上游 `assertDesktopSender` 的同一做法），抽成纯函数并补了正反两组断言，其中一条**把回归本身钉成事实**。② 内核发布的账号会话**先于** host 的 `ready` 到达，而视图是在 `server.start()` **之后**创建的，`platformView?.setSession(...)` 把它**静默丢弃**（日志 `no account session`）。改为在 `server.start()` **之前**创建视图
- **内嵌页跟随应用主题**：实测两种做法，只有一种有效——URL 上的 `?theme=light|dark` 对用量/充值页**无效**（那是登录页的参数：`?theme=light` 在深色系统偏好下页面照样 `rgb(21,21,23)`），页面实际跟随 `prefers-color-scheme`。所以改为打开视图前把 `nativeTheme.themeSource` 设成应用解析出的主题、关闭时**恢复原值**（该开关是进程级的，不能永久改）。主题值来自与启动画面同一条链路，所以「浅色 / 深色 / 跟随系统」都正确。**顺带修掉一个更早的缺陷**：那条链路原本**只在启动时算一次**，`currentTheme` 此后永不更新——这正是「切成深色后内嵌页仍是浅色」的原因；现在每次问都重新解析（读 profile patch 的三个小文件）。**真机双向验证**：深色偏好下 `prefersDark:true / rgb(21,21,23)`，运行中改成浅色后重新打开 `prefersDark:false / rgb(255,255,255)`，无需重启
- **设置导航调整**：「用量统计」从「维护」里的一个页签**提为独立行**（order 21）——留在维护的是系统级页面（预设包、诊断，回答"这套装是否健康"），而用量是用户自己的数据视图，藏在页签后难以发现（实测在侧栏找它找不到）；且它与「账号与余额」相邻才读得通（账号页是服务端余额，用量页是本地日志折算）。「维护」**改名为「维护设置」**（与「通用设置」同族，四字）并**移到套件最后**（order 22 → 24，会话记忆/归档各前移一位到 22/23）：它此前夹在两个数据视图中间，读起来是「数据 → 系统 → 数据」的来回跳；设置里的「维护」本就该是最后一项。**真机确认**侧栏为 `… Agent 预设 → 用量统计 → 会话记忆 → 会话归档 → 维护设置 → 手机连接`

### English
- **The account section works, and 查询用量 / 充值 open INSIDE the app.** The capability was always in the kernel (`dsh-base` mounts `authorization` / `deepseek-account` / `credentials`); what was missing was one switch. The kernel's account UI opens with `if (!('dshDesktop' in globalThis)) return`, and this shell had **no preload** — so the account settings page, the sign-in dialog, the balance card and the avatar menu were **silently never registered**, with no error anywhere. The main window now carries a preload exposing **exactly two** things: a frozen `window.dshDesktop` marker, and `window.dshPlatform` (open / setBounds / close, each answered by the main process only for this window's top frame on the app document). **No credential crosses that bridge**: the main process holds the account session and the embedded page's own preload fetches it over a synchronous channel; the app preload has assertions forbidding it from touching the credential channel. The embedded usage / top-up page runs in its **own non-persistent partition**: every permission is refused, downloads are off, deployment headers are injected only for the Platform origin and stripped after a redirect, off-origin navigation is prevented, and `window.open` goes to the system browser. **Measured**: real sign-in worked, the account menu shows the avatar and 退出登录, and 充值 loaded `platform.deepseek.com/top_up` inside the app (title 「DeepSeek 开放平台」)
- **Fix two real defects behind the embedded page's "操作未完成，请重试"**. ① The frame check compared `new URL(frameUrl).origin`, but a **custom scheme has no registrable origin** — measured, `new URL('dsh-app://app/index.html').origin` is the string `"null"`, so every request was refused by its own guard (log: `rejected sender`). It now compares **scheme + host** (the same thing upstream's `assertDesktopSender` does), extracted into a pure function with both directions asserted — one test pins the regression itself as a fact. ② The kernel publishes its account session **before** the host's `ready`, while the view was created **after** `server.start()`, so `platformView?.setSession(...)` **dropped it silently** (log: `no account session`). The view is now created **before** `server.start()`
- **The embedded page follows the app's theme**: of two candidate approaches, only one works — measured, a `?theme=light|dark` parameter does **nothing** for the usage / top-up pages (that is the LOGIN page's lever: `?theme=light` under a dark OS preference still painted `rgb(21,21,23)`), while the page does follow `prefers-color-scheme`. So the fix sets `nativeTheme.themeSource` to the app's resolved mode before the view opens, and **restores the previous value on close** (the setting is process-wide, so it must not be changed for good). The value comes from the same chain the splash uses, so 浅色 / 深色 / 跟随系统 all resolve correctly. **An older defect fell out of this**: that chain was computed **once at startup** and `currentTheme` never changed afterwards — which is exactly why switching to dark left the embedded page light. It is now re-resolved on every call (three small files in the profile patch). **Verified both ways on a real app**: under the dark preference `prefersDark:true / rgb(21,21,23)`; after changing to light at runtime and reopening, `prefersDark:false / rgb(255,255,255)` — no restart
- **Settings navigation moved**: 用量统计 went from a tab inside 维护 to **its own rail row** (order 21) — what stays in 维护 are the system-level pages (preset packages, diagnostics: "is this install healthy?"), while usage is the user's own data view and was hard to find behind a tab (measured: a search for it in the rail came up empty), and it only reads correctly next to 账号与余额 (that page shows the server's balance, this one the local logs). 维护 was **renamed 维护设置** (the 通用设置 family, four characters) and **moved to the end of the suite band** (order 22 → 24, with session memory/archives moving up to 22/23): it used to sit between two data views, so the rail read "data → system → data", and upkeep belongs last in a settings list. **Confirmed on a real app**: `… Agent 预设 → 用量统计 → 会话记忆 → 会话归档 → 维护设置 → 手机连接`

## [v0.13.5] - 2026-09-24

### 中文
- **主进程的兜底错误处理：不再弹原生错误框，并且不再无迹可查**。用户报的「点立即更新后弹出一个带红叉的『A JavaScript error occurred in the main process』」在 Electron 44.4.5 上实测确认了机制：**未捕获异常**（`uncaughtException`）会弹那个框、而且进程**继续运行**；**未处理的 rejection 不弹框**。两者在打包版里都**完全不可见**（没有控制台），所以那个弹框无法追到任何一行——这也是这次排查只能推断的原因。现在两类错误都装上了兜底：写进 `dsh-kernel.log`（含完整栈），并标注是 `TRANSPORT`（网络/传输类，如 undici 的 `TypeError: terminated`、`ECONNRESET`、`TimeoutError`）还是 `DEFECT`。**进程在两种情况下都保持运行**——退出会是一个新的失败模式（Electron 自己的行为就是继续跑），而这类失败的可恢复路径（下载链换源）只在进程活着时才有效。日志轮转同时抽成 `log-file.ts` 并补了测试（保留一代、两次轮转不撞 Windows 的改名限制）

### English
- **Last-resort error handling in the main process: no more native error box, and no more invisible failures.** The reported "clicked Update now and got a red-X 'A JavaScript error occurred in the main process' box" was measured on Electron 44.4.5: an **uncaughtException** raises that box and the process **keeps running**, while an **unhandled rejection raises no box at all** — and in a packaged build neither is observable, because there is no console. That is why the box could not be traced to a line. Both listeners are now installed: every escaped error is written to `dsh-kernel.log` with its full stack, labelled `TRANSPORT` (a network condition such as undici's `TypeError: terminated`, `ECONNRESET`, `TimeoutError`) or `DEFECT`. **The process stays up in both cases** — exiting would be a new failure mode (Electron's own behaviour is to continue), and the recovery path for the interesting case, the download chains moving to their next source, only works while the process lives. The log rotation moved to `log-file.ts` with tests (one generation kept; a second rotation does not hit Windows' rename-onto-existing limit)

## [v0.13.4] - 2026-09-24

### 中文
- **修复「开代理时每个 provider 都取不到模型」的真正根因，并撤回上一版的错误处置**：0.1.6 线两个能力都正常、0.1.7 线一开代理模型列表就全坏，差别只在**运行时装的 `undici` 版本**——0.1.6 是 **8.10.2**，0.1.7 是 **8.11.0**。两版之间**只差一行**（`lib/dispatcher/dispatcher1-wrapper.js` 的 `dispatch`）：8.10.2 是 `if (opts.allowH2 !== false)`，一律把请求降级到 HTTP/1.1；8.11.0 改成 `if (opts.upgrade && opts.allowH2 !== false)`，只对 WebSocket 降级。内核为了让裸 `fetch` 也能走代理，会把自家 undici 的这层兼容包装装到 Node 内建 `fetch` 读的全局槽上；于是普通 GET 在 8.11.0 下走 HTTP/2、交给 v1 处理器，**响应头全丢、body 未解码**——`llm-pi-ai` 的模型探测正是用裸 `fetch`，所以只有模型列表坏（内核自己的 `web_fetch` 用自家 undici 的 `fetch`，一直没事）。**实测**：同一棵 rc.1 运行时、同一个 Node、只换 undici 目录 → 8.11.0 是 `392B / 0 头 / 非 JSON`，8.10.2 是 `2172B / 16 头 / JSON`。**修法**：把 `undici` 钉在 8.10.2，钉在运行时组装那一层（`scripts/build-runtime.mjs` 的安装输入 `overrides`），随 runtime 分发到所有平台。**上一版那条「fake-IP 网络不注入代理」的规则已整体删除**——那是在错误根因下做的取舍，它拿 `web_fetch` 换模型列表，而两者本来可以同时成立
- **同时恢复：代理注入照旧，两个能力都在**（默认启动、代理开着、无任何环境变量覆盖，实测）：模型列表 `ok:true`、**27 个模型**；`web_fetch` 经真 provider 类走代理取回 `https://example.com/` → `200 / 15B`、`https://cn.bing.com/` → `200 / 15B`（路由日志 `proxied via http://127.0.0.1:7897`）。`DSH_APP_PROXY_INJECT=off` 保留为逃生口（不注入），但不再是默认路径的一部分

### English
- **Fix the real cause of "every provider fails to list its models while a proxy is up", and withdraw the previous release's wrong remedy**: both capabilities worked on the 0.1.6 line and every model list broke on 0.1.7 as soon as a proxy was present, and the whole difference was the **`undici` version the runtime carried** — **8.10.2** on 0.1.6, **8.11.0** on 0.1.7. Between those two releases **exactly one line** changed (`lib/dispatcher/dispatcher1-wrapper.js`, `dispatch`): 8.10.2 read `if (opts.allowH2 !== false)` and downgraded every request to HTTP/1.1, while 8.11.0 reads `if (opts.upgrade && opts.allowH2 !== false)` and downgrades WebSocket upgrades only. So that a bare `fetch` also goes through the proxy, the kernel installs its own undici's compatibility wrapper onto the global slot Node's BUILT-IN `fetch` reads — and under 8.11.0 an ordinary GET is then dispatched over HTTP/2 into a v1 handler, which **drops every response header and the body decoding**. `llm-pi-ai`'s model discovery calls bare `fetch`, which is why only the model list broke (the kernel's own `web_fetch` uses its own undici's `fetch` and was never affected). **Measured**: one rc.1 runtime tree, one Node, only the undici directory swapped — 8.11.0 gave `392 B / 0 headers / not JSON`, 8.10.2 gave `2172 B / 16 headers / JSON`. **The fix** pins `undici` to 8.10.2 at the runtime-assembly layer (the install input's `overrides` in `scripts/build-runtime.mjs`), so it travels with the runtime to every platform. **The previous release's "a fake-IP network gets no proxy" rule is deleted outright** — it was a trade made under the wrong root cause, buying the model list with `web_fetch`, when the two can both hold
- **Both capabilities are back, with injection unchanged** (default launch, proxy up, no environment override; measured): the model list answers `ok:true` with **27 models**, and `web_fetch` through the real provider class over the proxy returns `https://example.com/` → `200 / 15 B` and `https://cn.bing.com/` → `200 / 15 B` (route log: `proxied via http://127.0.0.1:7897`). `DSH_APP_PROXY_INJECT=off` stays as the opt-out, no longer part of the default path

## [v0.13.3] - 2026-09-24

### 中文
- **修复「设置写入一律被拒」的根因：数据目录的两种拼写让内核把同一个模块加载了两份**（症状：内测声明点确认永远失败、切换预设报错、模型商列表消失、高级配置拉不到模型）。0.1.7 起外壳要把数据目录改名为品牌拼写 `DSH APP`，判据却是 `existsSync(旧名) && !existsSync(新名)`——在 Windows 与默认 macOS 卷上这两个名字**是同一个目录**，于是改名从未发生：磁盘上一直是 `DSH App`，而外壳交给内核子进程的是字面量 `DSH APP`。Node 的 ESM 缓存按 URL 字符串认模块，`@deepseek-ai/dsh-app-boot` 因此被实例化**两次**（探针实测：`…/DSH%20APP/kernel/…` 与 `…/DSH%20App/kernel/…` 各一次）；而该包用一个模块级 WeakMap 记住「哪个 Context 挂上了根 Include」，挂载写进实例 A、配置编辑器查的是实例 B，查不到就抛 `profile reload requires the root Include entry`。现在名字对齐交给新的 `src/main/user-data.ts`：不是品牌拼写就两步改名（只改大小写的改名必须分两步），改不动就**采用磁盘上的拼写**并把后果写在日志里。**实测**：目录改名后重启同一个安装版，模块加载从 2 次变 1 次、每次 reconcile 的 `has` 从 false 变 true，同一个写入 RPC 从 `settings/rejected` 变 `ok:true`；真机复验模型页列出 **45 条 provider 路由**（含 7 条「手写」路由），首屏不再弹内测声明
- **被旧判据注释掉的行现在会自己回来**：上一版修好的是误判本身，而那只防将来——文件里已经躺着的死文本仍被逐字带下去（实测：同一行被注释、手工恢复、又被仍在运行的旧构建注释掉，来回两次）。现在外壳在过滤之前先读 `NOT LOADED` 标记后的块，解除注释后**再判一次**：只有块里每个名字都能解析、且解除后的文本仍然读得出是行（`- ` 起首、缩进续行或空行）才留下。后一条不是洁癖——标记无法区分「被注释的代码」与「用户写在行内第一列的注释」，直接删掉 `# ` 会把散文塞进城加器等待 YAML 的位置；段落边界也按两种真实情况收住：下一个 `NOT LOADED` 标记（两行死文本相邻时各判各的），以及文件自己的 `# @@dsh-app-rows:` 标记（它紧跟每一段最后一条死行，当成代码就会把 `@@dsh-app-rows:home` 塞进行里）。根测试 395 项 / 394 通过 / 0 失败 / 1 跳过（新增 9 项），并有一条会真写文件的组合测试盯住整条路径
- **修复「每个 provider 都取不到模型」**（主人报的）：真应用里问任何一条已配置的路由都回 `llm/model-discovery-rejected … did not answer with JSON`——一句话的含义是「**2XX 但 body 不是 JSON**」，不是 401、也不是网络不通（端点本身用同一个 key 直连与走代理都是 `200 / 2104B / 合法 JSON`，宿主也确实解析出了凭据：本地回显服务器抓到 `authorization: Bearer …(len 55)`，同一调用回 `ok:true` + 两个模型）。**根因在上游的代理支持与 Node 内建 `fetch` 的配对**：内核为了让裸 `fetch` 也走代理，把自家 `undici@8.11.0` 的 dispatcher 装进全局槽，而那份 undici 在 import 时会给 Node 内建 `fetch` 读的旧符号装一层兼容包装——内建 `fetch` 读到的响应**头全丢、body 不解压**（运行时自带 Node 22.23.2 与换成 Node 24.18.0 表现完全一致；同一进程里改用该包自己的 `fetch` 就一切正常：200 / 2080B / 14 头 / JSON）。诱因是外壳注入的代理环境变量，而这台机器是 **TUN/fake-IP**（`cpa.geluman.cn → 198.18.1.134`、本机 `198.18.0.1`）：对它来说代理 URL 只买到 `web_fetch` 的地址校验（内核在解析结果落在保留段时，**只有看得见代理才跳过校验**），代价却是模型列表。所以新增规则：**占位地址的网络不注入代理**（`decideProxyOffer`，含双向逃生口 `DSH_APP_PROXY_INJECT=on|off`；用户显式导出的代理环境仍然优先），日志写明原因与代价。**默认启动真跑复验**：同一个 RPC 从 `ok:false` 变 `ok:true`、回 **26 个模型**。**已知代价**：这台机器的 `web_fetch` 回到被地址校验拒绝的状态（注入功能存在之前就是这样），要那边的能力就用变量换回来；两者在当前内核线上不能同时成立——上游报告已写进回归文档 §12.13.4

### English
- **Fix the cause of "every settings write is refused": two spellings of the data directory made the kernel load one module twice** (symptoms: the first-run notice could never be acknowledged, switching an agent preset reported an error, the provider list disappeared, and the advanced model configuration could not fetch models). Since 0.1.7 the shell renames its data directory to the brand spelling `DSH APP`, but the test was `existsSync(old) && !existsSync(new)` — and on Windows and default macOS volumes **those are the same directory**, so the rename never happened: the disk kept `DSH App` while the shell handed the kernel child the literal `DSH APP`. Node's ESM cache keys modules by URL string, so `@deepseek-ai/dsh-app-boot` was instantiated **twice** (measured with a probe: once under `…/DSH%20APP/kernel/…`, once under `…/DSH%20App/kernel/…`), and that package keeps a module-level WeakMap of which Context booted the root Include: the mount wrote into instance A, the configuration editor asked instance B, found nothing and threw `profile reload requires the root Include entry`. One spelling is now decided by the new `src/main/user-data.ts`: a directory that is not already the brand spelling is renamed in two steps (a case-only rename needs two), and when the rename cannot be made the **on-disk spelling is adopted** with the consequence written to the log. **Measured**: after the rename and a restart of the same installed build, module loads went from two to one, every reconcile's `has` from false to true, and the same write RPC from `settings/rejected` to `ok:true`; on a real boot the models page lists **45 provider routes** (seven of them hand-written) and the first-run notice does not appear
- **Rows an older build commented out now come back on their own**: the previous release fixed the misjudgement itself, which only prevents new comments — the dead text already in the file travelled forward verbatim on every start (measured: the same row was commented, restored by hand, and commented again by the still-installed old build, twice). The shell now reads the block behind a `NOT LOADED` marker before filtering and **judges it again** after un-commenting: it is kept only when every name in it resolves and what comes out still reads as loader rows (`- ` at column zero, an indented continuation, or blank). That second rule is not fussiness — the marker cannot tell commented code from a comment the user wrote in the row's first column, and stripping `# ` would put bare prose where the loader expects YAML. Two boundaries are taken from real files: the next `NOT LOADED` marker (two dead rows side by side are judged one at a time) and the file's own `# @@dsh-app-rows:` markers (one follows the last dead row of every section, and taking it for code puts `@@dsh-app-rows:home` inside a row). Root suite 395 tests / 394 pass / 0 fail / 1 skipped (nine new), with a composition test that writes a real file guarding the whole path
- **Fix "not one provider can fetch its models"** (reported): in the real app, interrogating any configured route answered `llm/model-discovery-rejected … did not answer with JSON` — and that sentence means "**2xx, but the body is not JSON**", not a 401 and not an unreachable host (the endpoint answers `200 / 2104 B / valid JSON` with the same key direct and through the proxy, and the host does resolve the credential: a local echo server received `authorization: Bearer …(len 55)` and the same call returned `ok:true` with two models). **The cause is upstream's proxy support meeting Node's built-in `fetch`**: so that a bare `fetch` also goes through the proxy, the kernel installs its own `undici@8.11.0` dispatcher into the global slot, and at import that undici wraps the legacy symbol Node's built-in `fetch` reads — whose responses then arrive with **every header gone and the body undecompressed** (identical on the runtime's Node 22.23.2 and on Node 24.18.0; in the same process the package's own `fetch` is fine: 200 / 2080 B / 14 headers / JSON). What triggers it is the proxy environment the shell injects, and this machine is **TUN/fake-IP** (`cpa.geluman.cn → 198.18.1.134`, its own address `198.18.0.1`): there the URL buys only `web_fetch`'s address validation (which the kernel skips only when a proxy is visible) and costs the model list. Hence the new rule: **a machine that answers with placeholder addresses is offered no proxy** (`decideProxyOffer`, with `DSH_APP_PROXY_INJECT=on|off` as the two-way escape hatch; a proxy the user exported themselves still wins), and the log line states both the reason and the cost. **Verified on a default launch**: the same RPC went from `ok:false` to `ok:true` with **26 models**. **Known cost**: on that machine `web_fetch` returns to being refused by address validation, exactly as it was before the injection feature existed — flip it back with the variable if you prefer; the two cannot both hold on this kernel line, and the upstream report is in the regression document §12.13.4

## [v0.13.2] - 2026-09-23

### 中文
- **诊断页的组合静态检查现在区分「谁的行」**：原来只有「我们的 / 其他」两档，而 0.1.7 的预设迁移把用户自己的预设写成了一行 `@deepseek-ai/dsh-agent-preset`——按模块前缀归属，它会混进「其他」，让人怀疑是自己装的插件出了问题。现在分三档：**我们的行 / 我们迁移的预设行 / 其他**，徽章与摘要给出三者的条数（实测：`我们的行没有问题（另有 12 条在别的行上）`，其中 1 条标着「我们迁移的预设」）。另外记一笔事实：内核自带的四个预设行在任何 profile（含全新 profile）上都会报同一条 `unrecognized Loader tree carrier`——那是内核静态检查只认原生 `cordis:group`/`cordis:include` 载体所致，不是损坏
- **内核线跟到 0.1.7-rc.1**（跟随 spec 现为 `^0.1.7-rc.1`；`latest` 这个 tag 仍停在 0.1.5-rc.3，跟这条线必须走 `next`）。相对 alpha.2 是 156 个 commit，**已导入的 API 面零破坏**：约 250 条内核 import 逐条比对，无一改名或改签名，有真实改动的五个包（`ui-primitives`、`ui-conversation`、`api/remotes`、`ui-theme`、`office-to-pdf`）相对我们的使用点都是纯增量。**要改的在 Office**：rc.1 的桌面宿主在启动时从宿主包的 manifest 推出 `lib/cli.js`，连同 `<primaryRuntime>/dependencies/node/bin/node` 一起交给 `skill-office`，后者逐个 `statSync`，缺一个就抛错——而这个抛错发生在宿主自己的 `main()` 里，**宿主进程直接退出、应用起不来**。我们两处都对不上：垫片目录没有 `lib/cli.js`；载荷未安装时叶子是空的，而 Linux 格本来就不产 Python 集，等于永久起不来。修法是垫片补 `lib/cli.js`（转发到载荷里真实的 kit CLI，载荷缺失时给出可操作拒绝），叶子在没有 Python 集时改为承载运行时自带的 Node（硬链，跨卷回退为复制），并同步 `stageOfficeKitShim` 的必需文件断言（原来只断言 `package.json` 与 `index.js`）。载荷要按 kit **0.1.0** 重建，内容版本随组装树里真实 kit 的版本从 `0.0.1` 变 `0.1.0`，代码不用改。**插件 manifest 的 dsh 范围刻意不动**——`^0.1.7-alpha.2` 覆盖整条 0.1.7 线，而 `^0.1.7-rc.1` 不匹配 alpha.2，内核回滚时门禁会把 16 行全部就地禁用
- **修复 runtime 构建在 npm 12 上必然失败**：`npm pack --json` 从 npm 12 起返回以包名为键的**对象**，不再是数组，而 `packDesktopHost` 按 `packed[0].filename` 读，于是报「npm pack produced no file name for @deepseek-ai/dsh-desktop-host」——这句话完全没提真正的原因。现在两种形状都接受。CI 用 Node 22 自带的 npm 10，所以这个缺陷只在本地较新的 npm 上暴露
- **插件市场给每一行标注归属**：套件插件标「套件」（由桌面壳管理），其余一律标「第三方」并写明"由社区作者维护：本套件只负责把它装进/移出 profile"。这条不是装饰——第三方插件的客户端半边若是针对别的内核线构建的，会渲染成错误卡（`dshmarket` 就是），没有这个标注时看起来像我们的问题
- **运行时随包 pnpm：插件的安装/更新不再依赖你机器上装过 pnpm**。内核所有的包操作都是子进程，而「CLI 那条路」是按**名字**（`pnpm`）从 `PATH` 上找的——所以在一台没装 pnpm 的机器上，插件管理页、内核自带的插件页、以及启动时的 profile 修复**全部**会在 spawn 那一步失败（实测：有 pnpm 时 `dsh plugin … add` 正常装好，没有时是 cmd 的「不是内部或外部命令」）。现在运行时自带**锁定版本**的 pnpm 11.7.0（与构建 runtime、写 profile lockfile 的版本同一个；来源与校验沿用办公组件那份 pin：npmmirror 优先、sha512 校验），外壳把它接到两处：**子进程 `PATH` 的最前面**（CLI 按名字找得到，且优先于用户自己的版本），以及**桌面宿主的包管理器参数位**（内核自带的插件页走这条）。**实测**：把 `PATH` 里所有 pnpm 目录删掉后——同一个 `dsh plugin … add` 不带随包 shim 时失败、带上就装好（`Done in 614ms using pnpm v11.7.0`）；在**真应用**里从插件市场装 `dsh-better-edit` 返回 `installed: true, 0.8.2`、pnpm 输出 `Packages: +17 … Done in 2s`。层划分同步更新（`runtime/pnpm` 与 `runtime/node` 同层，内容寻址，重新组装逐字节校验通过）
- **修复一行 scoped id 让整个 profile patch 解析失败**（市场托管禁用块）：插件市场把条目 id 写进 patch 的托管块时，若 id 以 `@` 开头（例如 `@deepseek-ai/dsh-tool-session-query`）就直接裸写——而 `@` 在 YAML 里是**保留字符、不能起一个普通标量**。后果不是"读歪了"，是**整份 `cordis.patch.yml` 解析不了**（`bad indentation of a mapping entry`），内核子进程当场退出，**装好的应用与 dev 两套都起不来**，直到手工给那一行加上引号。现在这种 id 一律加引号写入（读取端本来就剥引号，所以开关仍认得自己那行），市场版本 `0.2.0 → 0.2.1`，并补了一条测试钉住引号、`disabledIdsOf` 往返与删除路径
- **开发版启动：装的内核与仓库跟随线不一致时拒绝启动**：原来只打一行警告然后照起，而实测的后果是**两道内核线互相污染同一个 profile**——旧内核启动时把自己的包投影进 profile（`node_modules/@scope/*` → `.dsh-module-fallback`），此后跟随新线的每次启动都会加载**那批旧包**（`settings … this.load is not a function`、`configForms` 缺失、7 条客户端条目 pending）。现在会读出已装内核声明的版本，与仓库跟随线不一致就停下，并把两条线号与两条出路（先构建一份 runtime，或用 `DSH_APP_DEV_KERNEL=<dir>` 指定）都写出来；同线安装仍照常回退
- **内核线跟到 0.1.7-alpha.2**（同线的补丁位；跟随 spec 现为 `^0.1.7-alpha.2`，17 个 manifest / 351 处同时改）。这一版把 vendor 包抬到同一次发布的版本（cordis **4.0.4**、schemastery **3.18.4**、loader 1.0.5、group 1.0.4、include 1.0.9、timer 1.1.6、cosmokit 1.8.5…）。**两处行为要你知道**：① 内核子进程现在对**任何未捕获的 rejection / 异常**一律失败退出（`fail-loud`），插件里一次异步抛错不会再被吞掉；② 「首次安装插件且未配置源」会先去找最优可访问的 npm 源（仍可手动选源与私有源）。**我们这侧无需改代码**——根测试 373/0、16 个插件 1226/0、`check:graph` 干净。待跟的项目与复验清单见该版本的适配记录（本文件的相邻条目）
- **修复本地代理让两个搜索引擎必然报错**（用户报的：Parallel 报"no parsable JSON-RPC frame"、Bing 报"HTTP 302"）：**根因不是我们的适配**，是那台机器上的本地代理把响应头整包抹掉（实测 `headers: []`），于是两件事必然坏——**压缩体没有 `content-encoding` 就没人能解**（Parallel 直连 50,347 字节合法 JSON-RPC，走代理变成 10,817 字节 gzip），**重定向的 `Location` 没了就没人能跟**（Bing 对中文市场回 `302 → cn.bing.com`，直连 200、十个结果块）。修法两处：所有引擎请求都要求不压缩（`accept-encoding: identity`，与调用方自己的头**合并而不是覆盖**），以及 Bing 在"跟不下去的 3xx"时重试它自己指过的那台主机（`cn.bing.com`，中文市场）。真机复验：应用里探测从 "Parallel 失败 / Bing 失败" 变成 **Parallel 5 条 / 6886 ms、Bing 5 条 / 455 ms**
- **修复注册表请求同样被"会抹掉响应头"的代理弄坏（这次是镜像回退真的没生效）**：上一版只把取目录那处改成不压缩，而**注册表的两处请求没改**——于是 npmjs 不可用时，版本解析走到镜像那一跳也会拿到一堆没被解开的压缩字节，`JSON.parse` 失败，界面说"暂时取不到最新版本"。**实测对照**：同一个镜像地址，默认请求回来是 8,738 字节的 gzip（响应头为空），加 `accept-encoding: identity` 同一请求回来是 22,000 字节的合法 JSON。现在两条注册表请求都带上这个头。造条件用的是"只拦 npmjs、其余照常"的本地代理：**修之前** `/update` 回 `update.latestUnknown`，**修之后**回 `update.upToDate`（版本经镜像解析成功）
- **修复插件市场的目录源在"会抹掉响应头"的代理后面必然失败**：市场取目录时默认允许压缩，而实测本机的本地代理返回的响应**一个头都没有**（`headers: []`）——压缩后的字节还在，但说明它压缩的 `content-encoding` 没了，于是谁也没法解压，`JSON.parse` 直接失败。用户看到的是「**目录源返回了无法解析的 JSON**」，也就是**把传输问题说成了你配的源坏了**。现在取目录时显式要求不压缩（`accept-encoding: identity`）：同一个坏路径下，一个源从 1,036,056 字节的压缩垃圾变成 3,918,492 字节、4183 条的合法 JSON，另一个变成 95,330 字节的合法 JSON。真机复验：市场刷新从"两个源全失败、缓存停在 2 天前"变成 **4253 个插件、0 个失败、缓存更新到当下**。代价是带宽（这两个源压缩前约 1 MB 与 4 MB，仍远低于 8 MB 上限），而忽略这个头的源行为不变
- **启动画面现在跟随你的主题设置**：外壳里负责解析持久化偏好的那个函数**写对了、但从来没有被调用**——于是启动画面与窗口底色一直只看系统偏好（实测：偏好是深色时，启动画面仍是 `data-theme="light"`、底色纯白）。补上那次调用后，启动画面从第一帧（550ms 采样）就是深色。新增一条**结构性断言**盯住"这个函数必须被调用"这一类，因为**没有返回值的接线是单元测试看不见的**——而这个函数此前在 11 条单测里一直是绿的
- **修复上一次误判留下的两处损坏**：① 被外壳注释掉的**两行自定义模型配置已恢复**——后果比看起来重：模型页空白、输入框因「当前模型不可用」被禁用、用量统计显示为空，三件事是**同一个根因**，恢复后一起好了（真机核对：模型菜单回到 `DeepSeek-V4.1-Flash`、模型页列出 11 个提供商、用量页回到 2219 次请求 / 611.19M tokens）；② 目录形态预设迁移成注册行时**漏写了显示名字段**——这个包的字段表是 `id`/`plugins`（必填）加 `name`/`description`/`order`（显示），原来只写了 `id` 与 `description`，于是「自进化模式」在选择器里退回显示目录名 `rsi-dev`；读取一直都在，是渲染时漏掉了，所以补的是**迁移渲染**那一处，并加了两条测试（有名字要带上、名字等于 id 时不写冗余字段）。**本机真机复验**：选择器显示「自进化模式」，触发菜单的「技能」分区里 7 个技能一个不缺
- **修复外壳误把「本来能加载」的行注释掉**：外壳每次启动会检查 profile 里每一行的包能不能解析，解析不到就注释掉它（防止「条目未激活」让整个界面打不开）。但它查的是共享回退位那**两处目录**，而内核宿主读的是**安装闭包表**——那份目录只是这张表的**镜像、会滞后**；它还把**子路径按目录拼**（任何 `包/子路径` 都必然失败）、把**嵌套组合里的名字**（某份预设内部有 35 个）也当成顶层条目来判。实测后果：用户自己的「自进化模式」预设被**整行**注释掉，两行自定义模型配置也被注释掉。三处现在都改对了（多查"安装闭包"这处权威位置、子路径按**包根**判、只判一行**自己的**条目），真机复验跳过数 **3 → 0**。**注意：新判据只防将来，不会自动解除已经被注释的行**——本机受影响的那两行已按同一判断手工恢复（见本列表第一条）
- **插件在插件管理页显示自己的名字与图标**：16 个套件插件现在各自声明多语言标题、描述与图标（`locale/<语言>.json` 加 `package.json` 的 `icon`），插件管理页不再显示 `@dsh-app/plugin-…` 这样的包名。**漏掉 `exports["./locale/*.json"]` 会静默退回包名、不报任何错**，所以新增一条门禁盯住四件事：`en.json` 在、`exports` 与 `files` 两行在、每个语言文件的标题与描述非空、图标存在且合法
- **诊断页新增「组合静态检查」**：让内核在**不启动 profile** 的前提下组合一遍配置，报出它没能静态校验的条目，并把每条诊断**归因到具体哪一行**——「我们的行」与「别人的行」分开计数，因为内核自带的四个预设在一份**全新 profile** 上就会报出同样的内容，只给一个错误数会让人去查错地方
- **四个文档插件的交付步骤改为登记成品**：导出成功后，若当前会话提供 `present` 工具，就用它把成品登记为本次交付——**没登记过的文件不会出现在会话的交付卡片里**（提示是条件式的：裸预设没有这个工具）
- **目录形态的旧预设会自动迁移**：0.1.7 不再从 `.agent-presets/<名字>/` 读预设，这样写的预设会凭空消失。启动时会把它们声明成新机制要求的那一行，**追加到用户自己的那一层**（`$DSH_HOME/cordis.patch.yml`），并把唯一依赖相对路径的那行改成绝对路径；`!!js` 表达式**逐字保留**（整块缩进嵌入，不是解析后重新序列化——后者会丢掉标签、把 `disabled` 变成恒真的字符串），旧文件改名留存、**绝不删除**
- **子代理与用量统计的配置改由内核保存**（`plugin-swarm` / `plugin-usage`）：可调旋钮改成声明式配置字段，改完**立即生效、重启仍在**，不再依赖各自目录下的 `config.json`（旧文件首次启动时导入并改名留存）。写回时**总是带上全部可调字段**——那一行会整行替换 overlay 的行，漏字段会让没碰过的旋钮掉回默认值
- **内核线更新到上游 0.1.7-alpha.1**。这一线改了几件我们必须跟的事：宿主新增 `platform-session` 消息（外壳过去把**任何**不认识的 IPC 当成非法并杀掉子进程，现在只记 tag 后忽略）；用户设置从 `$DSH_HOME/settings.yaml` 搬进 profile 的 `cordis.patch.yml`（该文件由外壳每次启动重建，所以外壳现在用一个尾部标记把内核写的行原样保留，并给旧文件留了安全回退）；客户端设置服务改名 `settingsScope` → `configForms`；会话日志升级到 V4（旧内核不会列出新格式的会话）；Office 转换结果从 base64 字符串改为字节；宿主 argv 去掉了 profile 解析模式那一段（我们继续发的 `link` 会被当成包管理器脚本，宿主侧包操作全坏）
- **套件移除快速文件搜索插件**（`plugin-fff`）：上游默认预设已内置 `glob`/`grep`（ripgrep），宿主层再注册一套会让模型同时看到五个搜索工具；而它的运行时依赖是第三方**原生 addon**，按平台分发、随包构建，属于没必要的脆弱面。工具由上游承接，`fffind`/`ffgrep`/`fff-glob` 下线；五处名册与构建脚本同步，套件由 17 个插件变为 16
- **开发版启动改为跟随本地 runtime**：`npm run dev` 不再探测并直接跑 `../deepseek-harness` 源码树（源码没构建就会启动上一版产物——本机实测检出落后三次构建、还带着 0.1.6 的符号）。选择顺序是：`DSH_APP_DEV_KERNEL` 指定的树 → `DSH_APP_DEV_RUNTIME` 指名的实时源码 → **本仓自己构建、且声明着跟随线的 runtime 树**（`scratch/<名字>/runtime`，按 manifest 判、不是按目录猜）→ 已安装的运行时（**只在同线时才回退**，见本列表第二条）
- **会话数据的三道防护**：内核回滚前先扫一遍 `$DSH_HOME/sessions` 里有没有新格式（V4）世代，有就把提示从"已回滚"换成"这些会话暂时不会出现在列表里、文件仍在磁盘上、请先不要清理"；归档删除的前置条件改用内核自己的活动 seam（`workspace/session-activity`，与 `archiveSession` 同一套判定，替掉了我们自造的 mid-turn 猜测，且判不出来时按"可能有活在跑"处理）；`/prune` 的最终判据落到文件系统——"这个内核列不出来"不等于"日志没了"，否则回滚之后会把用户的归档记录清掉
- **若干静默失效的修复**：首屏主题读的文件已被内核改名（窗口会退回系统默认，现在按行序问三处地址）；用量统计的水位在日志迁移后会永久少算（现在按日志格式做见证，格式变化时先删该会话旧行再重折，避免把少算换成多算）；配置备份漏掉改名后的设置文件；插件市场只连 npmjs（现在 npmjs 连不上时回退 npmmirror，且"连不上"与"没有这个包"分开判定）；websearch 的引擎会计遇并发多查询会被覆盖（改为按 query 记账）
- **归档管理改用公开 API**：`/prune` 过去要伸进 workspace registry 的私有写链才能移除一个归档记录，0.1.7 提供了 `unarchiveSession`——顺带消掉"内核加字段、我们整体重写时丢字段"这类未来缺陷
- **修复用量统计页面滚动卡顿**：热力图 53 周共 371 个格子各画一道内嵌细边，滚动设置面板时滚容器每帧都要把它们重新光栅化一遍（实测：帧间隔 p95 27.8ms，空闲时 6.9ms，每次滚动掉 7 帧）。现在把网格提升为独立的合成层，滚动只是移动一张缓存纹理（实测 p95 13.9ms、掉帧 0）。布局不受影响：在 556/520/460/400/300px 五个面板宽度下，网格宽度、格子尺寸、缩放模板与溢出回退行为与改动前逐项一致
- **清理一次性探针**：删除 19 个只服务过一次调查、且已无任何引用的探针（9 个 `probe-advanced-*`，以及 `probe-close-dialog`、`probe-fff`、`probe-heatmap`、`probe-retry-card`、`probe-shell-update`、`probe-startup-window`、`probe-usage`、`probe-websearch`）。保留 7 个仍有活引用、删掉会弄红其它东西的：`probe-drag`（被 `desktop-chrome-css` 测试读取）、`probe-launch-folder`（被递归删除守卫测试审计，也是内核线升级后的步骤）、`probe-settings-nav`（改设置分区后的步骤）、`probe-mirror`（README 的连通性自检）、`probe-in-frame-dialog` 与 `probe-update-card`（各自模块的 JSDoc 指明由它们执行）、`probe-whale`（`whale-background` 的诊断接口专为它暴露）

### English
- **The diagnostics page now says WHICH side each composition finding is on**: it used to offer two buckets (ours / others), and the 0.1.7 preset migration writes a user preset as an `@deepseek-ai/dsh-agent-preset` row — attribution by module prefix filed that under "others", leaving the reader to wonder whether a plugin they installed was at fault. Three buckets now: **our rows / a preset row this app migrated / others**, with the counts in both the badge and the summary (measured: `No findings on our rows (12 elsewhere)`, one of them labelled "our migrated preset"). Recorded alongside: the kernel's own four preset rows report the same `unrecognized Loader tree carrier` on ANY profile, a fresh one included — its static checker accepts only the native `cordis:group`/`cordis:include` carriers, so this is not damage
- **Kernel line moved to 0.1.7-rc.1** (the followed spec is now `^0.1.7-rc.1`; the `latest` tag still sits at 0.1.5-rc.3, so following this line must go through `next`). That is 156 commits past alpha.2 with **no break in the imported API surface**: about 250 kernel imports were compared one by one and none was renamed or re-signed, and the five packages with real changes (`ui-primitives`, `ui-conversation`, `api/remotes`, `ui-theme`, `office-to-pdf`) are additive at every point we use. **The work is in Office**: the rc.1 desktop host derives `lib/cli.js` from its own package manifest at boot and hands that, together with `<primaryRuntime>/dependencies/node/bin/node`, to `skill-office`, which `statSync`s each of them — and that throw happens inside the host's own `main()`, so **the host process exits and the app never comes up**. We missed both halves: the shim directory carried no `lib/cli.js`, and the leaf was empty whenever no payload was installed (Linux cells stage no Python set at all, so they would never have started). The fix adds `lib/cli.js` to the shim (forwarding to the real kit CLI inside the payload, with an actionable refusal while it is absent), has the leaf carry the runtime's own Node when there is no Python set (hard-linked, copied when the volumes differ), and extends `stageOfficeKitShim`'s required-file assertion, which only knew `package.json` and `index.js`. The payload must be rebuilt against kit **0.1.0** — its content version follows the real kit in the assembled tree from `0.0.1` to `0.1.0`, so no code changes for that. **The plugins' dsh ranges are deliberately left alone**: `^0.1.7-alpha.2` spans the whole 0.1.7 line, while `^0.1.7-rc.1` does not match alpha.2, so a kernel rollback would have the compatibility gate disable all sixteen rows
- **Fix the runtime build failing on npm 12**: since npm 12, `npm pack --json` answers an object keyed by package name rather than an array, and `packDesktopHost` read `packed[0].filename` — so it reported "npm pack produced no file name for @deepseek-ai/dsh-desktop-host", a message that says nothing about the cause. Both shapes are accepted now. CI runs npm 10 with Node 22, which is why the defect only surfaced on a newer local npm
- **The plugin market now labels every row with its owner**: suite plugins read 套件 (`Suite` — managed by the desktop shell) and every other row reads 第三方 (`Third-party`) with a note that its author maintains it and the suite only installs or removes it. That is not decoration — a third-party plugin whose client half was built against another kernel line renders as an error card (`dshmarket` is one), and without the badge that reads as ours
- **The runtime now ships pnpm, so installing or updating a plugin no longer needs one on your machine**: every package operation the kernel performs is a child process, and the CLI path resolves the command by NAME (`pnpm`) through `PATH` — so on a machine without pnpm the plugin manager page, the kernel's own plugin page and the boot-time profile repair all fail at the spawn (measured: `dsh plugin … add` installs when a pnpm is present and answers cmd's "not recognized" without one). The runtime carries a **pinned** pnpm 11.7.0 — the same version that assembles the runtime and writes the profile lockfiles, obtained and verified through the pin the office payload already uses (npmmirror first, sha512 checked) — and the shell wires it in twice: at the **front of the child's `PATH`** (so the CLI resolves it by name, ahead of any user install) and in the **desktop host's package-manager argument slots** (what the kernel's own plugin page uses). **Measured**: with every pnpm directory removed from `PATH`, the same `dsh plugin … add` failed without the bundled shim and installed with it (`Done in 614ms using pnpm v11.7.0`); in the real app the market installed `dsh-better-edit` and answered `installed: true, 0.8.2` with pnpm reporting `Packages: +17 … Done in 2s`. The layer split follows (`runtime/pnpm` rides with `runtime/node`, content-addressed, and the re-assembly check reproduces the tree byte for byte)
- **Fix one scoped id making the whole profile patch unparsable** (the market's managed-disable block): when the plugin market wrote an entry id into the patch's managed block, an id starting with `@` (for instance `@deepseek-ai/dsh-tool-session-query`) went in bare — and `@` is a **reserved indicator in YAML, which may not start a plain scalar**. The consequence was not a misread row but an **unparsable `cordis.patch.yml`** (`bad indentation of a mapping entry`), which killed the kernel child outright: **neither the installed app nor a dev run would start** until that one line was quoted by hand. Such ids are now quoted on write (the reader already strips quotes, so a toggle still recognises its own row), the market moves `0.2.0 → 0.2.1`, and a test pins the quoting, the `disabledIdsOf` round trip and the removal path
- **Dev launch refuses an installed kernel from another line**: the launcher used to warn and boot anyway, and the measured consequence was **two kernel lines polluting one profile** — the older kernel projects its own packages into the profile at boot (`node_modules/@scope/*` → `.dsh-module-fallback`), and every later boot of the followed line loads **that older batch** (`settings … this.load is not a function`, `configForms` absent, seven client entries pending). It now reads the version the installed kernel declares and stops when it differs from the line this repository follows, naming both line numbers and both ways forward (build a runtime, or point `DSH_APP_DEV_KERNEL=<dir>` at one); a same-line install still falls back as before
- **Kernel line moved to 0.1.7-alpha.2** (a patch-level move inside the same line; the followed spec is now `^0.1.7-alpha.2`, 17 manifests / 351 specifiers at once). That release lifts the vendor packages to its own versions (cordis **4.0.4**, schemastery **3.18.4**, loader 1.0.5, group 1.0.4, include 1.0.9, timer 1.1.6, cosmokit 1.8.5 …). **Two behaviour changes worth knowing**: ① the kernel child now fails loudly (`exit(1)`) on ANY uncaught rejection or exception, so an async throw inside a plugin is no longer swallowed; ② "first plugin install with no source configured" now looks for the best reachable npm source first (manual and private sources stay). **Nothing on our side needed a code change** — root suite 373/0, sixteen plugins 1226/0, `check:graph` clean. What remains to follow, and the verification list, are in that version's own adaptation entries in this file
- **Fix two search engines that always failed behind a local proxy** (reported: Parallel said "no parsable JSON-RPC frame", Bing said "HTTP 302"): the cause is **not** our adaptation, it is the local proxy on that machine returning responses with **no headers at all** (measured: `headers: []`), which breaks two things by construction — **a compressed body with no `content-encoding` cannot be decoded** (the Parallel endpoint answered 50,347 bytes of valid JSON-RPC directly and 10,817 bytes of gzip through that path), and **a redirect with no `Location` cannot be followed** (Bing answers the zh market with `302 → cn.bing.com`; direct it is 200 with ten result blocks). Two fixes: every engine request now asks for an uncompressed body (`accept-encoding: identity`, **merged with** the caller's headers rather than replacing them), and Bing retries the host it named itself (`cn.bing.com` for the zh market) when it cannot follow a 3xx. Measured in the app: the engine probe went from "Parallel failed / Bing failed" to **Parallel 5 results / 6886 ms and Bing 5 results / 455 ms**
- **Fix the registry requests broken by the same header-stripping proxy (the mirror fallback was not really working)**: the previous change asked for an uncompressed body on the catalog path only, and left the **two registry requests** untouched — so with npmjs unreachable, the version resolution reached the mirror and still got compressed bytes nothing could decode, `JSON.parse` failed, and the panel said the latest version could not be fetched. **Measured**: the same mirror URL answered 8,738 bytes of gzip with an empty header set by default, and 22,000 bytes of valid JSON with `accept-encoding: identity`. Both registry requests now carry the header. The condition was built with a local proxy that refuses only npmjs: **before** the fix `/update` answered `update.latestUnknown`, **after** it answers `update.upToDate` (the version resolved through the mirror)
- **Fix the plugin market's catalog sources failing behind any proxy that strips response headers**: the catalog fetch advertised compression by default, and the local proxy measured here answers with **no headers at all** (`headers: []`) — the compressed bytes arrive, the `content-encoding` that explains them does not, so nothing can decode them and `JSON.parse` fails outright. What the user sees is "**the catalog source returned unparsable JSON**", i.e. **a transport problem reported as their source list being broken**. The fetch now asks for `accept-encoding: identity`: down the same broken path one source went from 1,036,056 bytes of gzip to 3,918,492 bytes / 4183 valid entries, and the other to 95,330 bytes of valid JSON. Measured on a real boot: the market's refresh went from "both sources failed, cache stuck at two days old" to **4253 plugins, 0 failures, cache updated to now**. The cost is bandwidth (those sources are ~1 MB and ~4 MB uncompressed, well under the 8 MB cap), and a source that ignores the header behaves exactly as before
- **The startup page follows your theme setting now**: the function that resolves the persisted preference was written correctly and **never called** — so the splash and the window chrome only ever followed the OS preference (measured: with a `dark` preference the splash still painted `data-theme="light"` on white). With the call in place the splash is dark from its first frame (550ms sample). A **structural assertion** now guards this class of defect, because **wiring with no return value is invisible to unit tests** — and that function had been green under eleven of them
- **Repair the two kinds of damage the earlier misjudgement left behind**: ① the **two commented-out custom model-configuration rows are restored** — the consequence was heavier than it looked: an empty model page, a composer disabled by "the current model is unavailable", and a usage page showing no records, all three from ONE root cause and all three cured by the restore (measured on a real boot: the model menu is back to `DeepSeek-V4.1-Flash`, the model page lists 11 providers, and usage is back to 2219 requests / 611.19M tokens); ② migrating a directory-shaped preset into a registration row **dropped its display-name field** — that package's field table is `id`/`plugins` (required) plus `name`/`description`/`order` (display), and only `id` and `description` were written, so "自进化模式" fell back to the directory id `rsi-dev` in the chooser. The value was always read; the renderer dropped it. The fix is that one renderer, with two tests (a name travels through; a name equal to the id is not written twice). **Verified on a real boot**: the chooser shows 自进化模式, and the trigger menu's skills section carries all seven of the preset's skills
- **Fix the shell commenting out rows that COULD load**: at startup the shell checks whether each row's package resolves and comments out the ones that do not, so an "entry did not activate" cannot leave the window unusable. But it checked the two MIRROR directories under `$DSH_HOME/profiles/node_modules`, while the kernel host resolves through the **installation closure table** — that directory is a copy of the table and lags behind it. It also built a SUBPATH's path out of the whole specifier (so any `pkg/sub` failed by construction) and judged names inside NESTED compositions (35 of them in one preset) as if they were top-level entries. Measured consequence: the user's own "self-evolving" preset was commented out **entirely**, as were two custom model-configuration rows. All three are fixed (the closure is consulted as the authoritative position, a subpath is judged by its package root, and only a row's OWN entries are judged), and a real boot shows the skip count go from three to zero. **Note: the new rule only prevents this going forward — rows already commented out are not restored automatically**; the two this machine had were restored on the same judgement by hand (see the first entry above)
- **Plugins name themselves in the plugin manager**: all sixteen suite plugins now declare a localized title, description and icon (`locale/<language>.json` plus `icon` in `package.json`), so the plugin manager shows a real name instead of `@dsh-app/plugin-…`. **Omitting `exports["./locale/*.json"]` falls back to the package name with no error at all**, so a new gate guards the four things that matter: `en.json` present, the `exports` and `files` rows present, a non-empty title and description in every language file, and an icon that exists and is legal
- **The diagnostics page gains a static composition check**: it has the kernel compose the profile WITHOUT starting it and report every entry it could not type-check, **attributing each finding to the row it points at** — "our rows" and "everybody else's" are counted separately, because the kernel's own four presets report the same findings on a brand-new profile and a bare error count sends a reader hunting in the wrong place
- **The four document plugins register their deliverable**: after a successful export, the model declares the artifact with `present` when the session provides that tool — a file that was never declared never reaches the session's delivery card (the instruction is conditional: the bare preset does not mount it)
- **Directory-shaped presets migrate themselves**: 0.1.7 no longer reads presets from `.agent-presets/<name>/`, so a preset written that way disappears. At startup it is now declared as the row the new mechanism wants, appended to **the user's own layer** (`$DSH_HOME/cordis.patch.yml`), with the one relative path rewritten to an absolute one; `!!js` expressions travel **verbatim** (the composition is embedded by indenting its text, not parsed and re-serialized — the latter drops the tag and turns `disabled` into a truthy string), and the old file is renamed aside, **never deleted**
- **Subagent and usage configuration move to the kernel** (`plugin-swarm` / `plugin-usage`): the tunable knobs are declarative config fields now, so a change applies immediately and survives a restart, with no per-plugin `config.json` (an existing file is imported on first start and renamed aside). Every write carries **all** editable fields — that row replaces the overlay's row wholesale, so a missing field would drop an untouched knob back to its default
- **Kernel line moved to upstream 0.1.7-alpha.1**. That line changed several things we had to follow: the host sends a new `platform-session` message (the shell used to treat ANY unknown IPC as invalid and kill the child — it now logs the tag and ignores it); user settings moved from `$DSH_HOME/settings.yaml` into the profile's `cordis.patch.yml`, a file the shell rebuilds on every start (it now keeps what the kernel wrote behind an explicit tail marker, with a safe fallback for older files); the client settings service was renamed `settingsScope` → `configForms`; the session log is V4 (an older kernel does not list a newer log at all); Office conversion results arrive as bytes instead of a base64 string; and the host's argv dropped the profile-resolution mode (the `link` we kept sending was read as a package-manager script, breaking every in-app package operation)
- **The suite drops its fast file-search plugin** (`plugin-fff`): the default upstream preset already mounts `glob`/`grep` (ripgrep), and a second set registered on the host plane left the model looking at five search tools; its runtime dependency was a third-party NATIVE addon, shipped per platform and built into the artifact — a fragile surface with nothing to show for it. Upstream keeps the capability; `fffind`/`ffgrep`/`fff-glob` are gone, the five roster places and the build scripts follow, and the suite goes from seventeen plugins to sixteen
- **Dev startup now follows a local runtime**: `npm run dev` no longer probes and runs `../deepseek-harness` straight from source (an unbuilt checkout boots the PREVIOUS build — measured on this machine: three builds behind HEAD, still carrying 0.1.6 symbols). The order is: the tree named by `DSH_APP_DEV_KERNEL`, then the live sources named by `DSH_APP_DEV_RUNTIME`, then **a runtime THIS repository built that declares the followed line** (`scratch/<name>/runtime`, decided by its manifest rather than by guessing at directories), and only then the installed runtime — **which it falls back to only on the same line** (see the second entry of this list)
- **Three guards for session data**: before a kernel rollback the shell now scans `$DSH_HOME/sessions` for newer-format (V4) generations and, when it finds any, replaces "rolled back" with "those sessions will not appear in the list for now; their files are still on disk, so please do not clean up yet"; the archive-delete fence now asks the kernel's own activity seam (`workspace/session-activity`, the same one `archiveSession` refuses on) instead of our mid-turn guess, and treats "cannot tell" as "work may be running"; and `/prune` lets the filesystem have the last word — "this kernel cannot list it" is not "the log is gone", or a rollback would delete the user's archive records
- **Several silent failures fixed**: the splash read a settings file the kernel had renamed (the window fell back to the OS default; it now asks three addresses in the order the lines introduced them); the usage statistics' watermark under-counted forever after a log migration (a log-format witness now drops it, and that session's rows are removed before the log is folded again — otherwise the under-count would have become a double-count); the config backup missed the renamed settings file; the plugin market only ever talked to npmjs (npmjs → npmmirror now, with "unreachable" kept distinct from "no such package"); and the websearch chain accounting was overwritten by concurrent queries (keyed by query now)
- **The archive manager uses the public API**: `/prune` used to reach into the workspace registry's private write chain to remove a record; 0.1.7 publishes `unarchiveSession` — which also retires a whole class of future defects where a field the kernel adds is dropped by our whole-state rewrite
- **Fix the usage page's scroll hitch**: the heatmap's 53 weeks are 371 cells, each painting an inset hairline, so scrolling the settings pane made the scroller re-rasterize all of them every frame (measured: p95 frame gap 27.8ms against 6.9ms idle, 7 dropped frames per scroll). The grid now has its own compositor layer, so the same scroll moves a cached texture (measured p95 13.9ms, 0 dropped frames). Layout is unaffected: at 556/520/460/400/300px panel widths the grid width, cell size, fit template and overflow fallback are identical to before
- **Delete the one-off probes**: 19 probes that served a single investigation and hold no live reference are gone (the nine `probe-advanced-*` files, plus `probe-close-dialog`, `probe-fff`, `probe-heatmap`, `probe-retry-card`, `probe-shell-update`, `probe-startup-window`, `probe-usage` and `probe-websearch`). The seven with a live caller stay, since deleting them would break something else: `probe-drag` (read by the `desktop-chrome-css` test), `probe-launch-folder` (audited by the recursive-delete guard test, and the post-kernel-bump step), `probe-settings-nav` (the settings-section step), `probe-mirror` (the README connectivity check), `probe-in-frame-dialog` and `probe-update-card` (named by their modules' JSDoc), and `probe-whale` (owns the diagnostics `whale-background` exposes)

## [v0.13.1] - 2026-09-21

### 中文
- **设置页收敛为一个「维护」分区**：用量统计、预设包、诊断三个页面此前各占一行导航，现在合并为同一个分区下的三个页签（顺序不变：用量 → 预设包 → 诊断）。页签沿用内核自己「内置插件」分区的做法——切换过的页签保持挂载，所以已加载的数据与滚动位置不会丢；只启用其中一个插件时，它直接渲染为页面本身，不画多余的页签条
- **用量热力图改为整年视图**：窗口从半年扩到 53 周，并新增三档粒度——**每日 / 每周 / 累计**（每周档整列显示该周合计，累计档按阅读顺序显示累计量，三档共用同一张网格，切换时形状不变）；补齐两个锚点数字（活跃天数、单日最高及其日期）与窗口合计，月份标签移到网格下方，行序改为周一为首；格子宽度随面板实测缩放（先让格间距让路，再压格子尺寸），窄窗口不再把最新的周挤到看不见的滚动区外
- **修复用量记账的三处缺陷**：① 历史回填整条是死代码——它按 `entry.id` 读会话列表，而上游返回的是包装结构（id 在 `entry.header.id`），于是每次扫描都是 `inspected 0`，**全新安装看不到任何历史用量**；② 落盘失败会**静默丢行**——待写行在写盘前就被清空、水位却已提升，之后既不会重试也不会被回填重读，用量统计从此永久偏低；现在写成功才清缓冲、行落盘才写水位；③ **fork 会话重复计数**——子会话的日志物理包含父会话的前缀，回填会把它按子会话再记一遍，现按内核声明的 `inheritedEventCount` 跳过继承段
- **修复跨夏令时的日桶错位**：按天分桶此前用固定 86 400 000 毫秒步进，在有夏令时的时区会让窗口起点偏移一小时（实测：回拨那天起点变成 01:00 而非 00:00），该日首小时的用量被整个丢弃，且卡片总数与柱状/热力图之和不再相等。现在改为日历步进（`setDate`/`setHours`），并补上回归测试
- 另外：插件版本号的补丁位改为**单位数进位**（`0.8.9` → `0.9.0`，不再堆叠 `0.8.10`），规则写进 `plugins/AGENTS.md` 与发布文档；设置导航探针补上中文模式的判定门槛与正确的运行路径
- **会话记忆改为「模型主动保存 + 只整理已有卡片」**：移除全局作用域（它的卡片会被注入到每个项目的会话里，而多数模型并不会去写它；旧卡片与归档在启动时迁入 `projects/legacy-global/`，可看可删），也不再从会话里自动抽取记忆——保存由模型在任务收尾时用 `memory_save` 主动完成，后台只保留整理通道（合并近似主题、清理重复与流水账）。设置页的项目记忆新增**「整理」按钮**：跳过卡数下限、指纹、冷却与空转退避（点击本身就是授权），但保留总开关、单飞与全部落盘守卫；结果按八种状态回报（已整理 x 条 / 没有需要改动的 / 提案被拒 / 已有整理在进行 / 需要打开中的会话借模型路由 等），不再把「提案全被拒」说成「不需要改动」

### English
- The settings panel collapses into one **Maintenance** section: usage statistics, preset packages and diagnostics each held a nav row of their own and are now three tabs of one section (same order: usage → presets → diagnostics). The tabs follow the kernel's own built-in-plugins pattern — a visited tab stays mounted, so loaded data and scroll position survive a switch, and a single remaining contribution renders as the page itself with no strip to choose from
- The usage heatmap becomes a full-year view: the window grows from 26 to 53 weeks and gains three granularities — **daily / weekly / cumulative** (weekly shows each week's total across its column, cumulative shows the running total in reading order, and all three share one grid so switching never changes its shape); it now carries the two anchoring numbers (active days, busiest day with its date) and the window total, month tags move under the grid, rows read Monday-first, and the cell size scales to the measured panel (the gap gives way first, then the cells), so a narrow window no longer pushes the newest weeks behind an unannounced scrollbar
- Three usage-accounting defects are fixed: (1) the historical backfill was dead code — it read the session list as `entry.id` while upstream returns a wrapper whose id lives on `entry.header.id`, so every scan reported `inspected 0` and **a fresh install saw no history at all**; (2) a failed flush **silently dropped rows** — the pending batch was cleared before the write while the watermark had already advanced, so neither a retry nor the backfill would ever reproduce them and the totals stayed permanently low; rows are now cleared only after the write lands and the watermark only after its rows are on disk; (3) **forked sessions double-counted** their parent's usage, because a fork's log physically contains the parent's prefix — the inherited cut the kernel declares (`inheritedEventCount`) is now skipped
- Day bucketing no longer drifts across a DST transition: it stepped by a fixed 86 400 000 ms, which in a DST zone shifted the window's start by an hour (measured: on the fall-back day the start became 01:00 instead of 00:00), dropping that day's first hour of usage and leaving the card totals unequal to the sum of the bars and heatmap cells. It now steps through the calendar (`setDate`/`setHours`), with regression tests
- Also: a plugin's patch field is now a **single digit** (`0.8.9` → `0.9.0`, never `0.8.10`), written into `plugins/AGENTS.md` and the release doc; the settings-nav probe gained its missing zh-CN gate and the correct run path
- **Cross-session memory now saves on the model's own initiative and only tidies what exists**: the global scope is gone (its cards were injected into every project's sessions while few models ever wrote to it; the old cards and their archive migrate into `projects/legacy-global/` at boot, visible and deletable), and nothing extracts memory from a conversation any more — the model saves what it judges durable through `memory_save` before a task ends, and the background pass only consolidates cards that already exist (merging near-duplicates, clearing duplicates and work logs). The project memory rows gained a **Curate button**: it bypasses the card threshold, the fingerprint, the cooldown and the stall back-off (the click is the ask) while keeping the master toggle, single flight and every apply-time guard, and it reports eight coded outcomes (curated N cards / nothing needed changing / proposals refused / a pass is already running / needs an open session to borrow a model route) instead of calling a refused pass "nothing to change"

## [v0.13.0] - 2026-09-20

### 中文
- **内核安装不再可能被静默降级**：从镜像链装上的运行时会先核对自己声明的版本是否与所请求的一致——官方源不可达、元数据由第三方代理回退提供时，代理也无法拿一个自洽的旧版本包顶替；解压同时拒绝指向解压目录之外的链接目标（含 Windows 盘符相对形态）
- **外壳的更新检查改为官方优先**：版本这一事实来源先读官方仓库，镜像退为回退（几百兆的安装包下载仍是镜像优先，且每个候选都要通过元数据里的 sha512）
- **日志脱敏补齐四类没有键名的凭据形态**（`Bearer` 令牌、JWT、`sk-` 前缀、`Set-Cookie`），内核与宿主子进程的输出在落盘与诊断页显示之前都会经过
- **窗口导航围栏收紧**：只放行应用自身来源与启动页文件，其余本地文件一律交给系统打开；`window.open` 打开的应用内子窗口现在同样带上围栏
- **代理自动探测更严格**：只有端口后面的监听者真的会以 HTTP 应答时才注入代理环境——以前任意占用 7897/7890 的本地进程都会被当成代理接收内核的出站流量
- **构建与发布的验证补洞**：CI 现在会跑运行时产物的文件级检查（PPT 模板、PDF 字体这类资源此前从不被验证）；darwin 与 win32-x64 的发布单元会在打包前用宿主自己的代码实际执行一次办公相关的 Python 集（darwin 的两套此前从未运行过就发出去了；win32-arm64 是跨架构构建——宿主会拒绝非本机架构的树，那一套仍无法在 runner 上自检）
- 另外：办公载荷安装改为「先让位、再替换」，替换失败不再丢掉已装好的引擎；套件新增两条静态检查（磁盘上未登记进名册的插件、字典之外的界面文案）；plugin-fff 补上了此前缺失的测试

### English
- A kernel installed through the mirror chain can no longer be silently downgraded: the runtime
  must declare the version that was requested — when the official host is unreachable and a
  third-party proxy answers with the metadata, that proxy cannot substitute a self-consistent
  older build either; extraction now also refuses link targets that point outside the extraction
  root (including Windows drive-relative forms)
- The shell update check reads its metadata official-first: the version is taken from the release
  owner's own copy, with the mirror as fallback (the several-hundred-MB installer download is
  still mirror-first, every candidate gated by the sha512 that metadata carried)
- Log redaction now covers four credential shapes that carry no key name (`Bearer` tokens, JWTs,
  `sk-` prefixes, `Set-Cookie`), applied to child output before it reaches the log file or the
  diagnostics page
- The window's navigation fence is tightened: only the app's own origin and its startup page pass,
  every other local file is handed to the OS, and in-app child windows opened with `window.open`
  now carry the same fence
- Proxy detection is stricter: the proxy environment is injected only when the listener on the
  port actually answers as HTTP — previously any process squatting on 7897/7890 was adopted as a
  proxy and received the kernel's outbound traffic
- Verification gaps in build and release are closed: CI now runs the artifact-level checks on the
  runtime (PPT templates, PDF fonts — this class was never executed before), and the darwin and
  win32-x64 release cells execute the office Python set with the host's own code before packing it
  (the darwin sets had never been run anywhere; win32-arm64 is cross-built and the host refuses a
  tree for another arch, so that one still cannot be self-checked on the runner)
- Also: the office payload installs by moving the old copy aside first, so a failed swap no longer
  loses the working engine; the suite gained two static checks (a plugin on disk that no roster
  carries, UI copy outside the dictionaries); plugin-fff gained the test suite it was missing

## [v0.12.9] - 2026-09-20

### 中文
- **修复「升级后打不开」的一条主因**：内核为「没有补丁」写出的空补丁（`[]`）被我们当成一段内容拼进了档案补丁，而 YAML 读到它就把文档结束掉——整个补丁文件解析失败，新旧内核都起不来、回滚也无效；又因为「内容不变就不重写」，坏文件会一直留着，安全模式也救不了（它只丢套件行）。现在这类空段被识别为空并就地写明原因，**升级后首次启动即自动修复**。同类的另外三种形态一并修掉：CRLF 补丁读不出行、引号里含空格的路径读不出行、以及档案迁移只搬补丁文本不搬它引用的文件（本地插件因此在迁移后丢失）
- **启动前校验两处前提**：复用已安装的内核前会确认它仍带着启动必需的宿主包（残缺的内核树以前会被当成好的用，回滚因此失效）；办公载荷物化后会校验目标（半拷贝或被杀软清掉以前是永久打不开，重装与回滚都治不好）
- **失败时说得清、也能一键修**：若失败来自常驻配置 `$DSH_HOME/cordis.patch.yml` 里某一行指向当前档案没有的包，卡片会直接列出**文件、行号、那一行**，并给出「安装缺失的包并重启」按钮——**不改动你自己的配置**，只把缺的包装进当前档案；装包与插件市场走同一条命令行，并遵守同样的冷却期政策
- 另外：启动页加载不出来时窗口也会显示（以前是完全没有任何界面）；插件市场里停用的插件不再被下一次启动撤销；内核镜像清理不再删掉同一次启动刚链接好的套件

### English
- Fixed a main cause of "it will not open after updating": the empty patch the kernel writes
  for "no patch" (`[]`) was concatenated into our profile patch as if it were rows, and YAML ends
  the document there — so the whole patch file failed to parse, neither kernel line could start
  (rollback included), and because the generator only writes when the content changed, the broken
  file stayed broken: safe mode did not help either, since it only drops the suite rows. Such a
  section is now read as empty with the reason written in its place, and an affected machine
  **heals on its first start after the update**. Three siblings of the same class went with it: a
  CRLF patch yielding no rows, a quoted path containing a space yielding no rows, and a profile
  migration that carried the patch text but not the files it names (so local plugins were lost)
- Two startup preconditions are now verified: an installed kernel tree is checked for the host
  package a start needs (an incomplete tree used to be reused, which made rollback a dead end), and
  the office payload is checked where it was materialized (a half copy or a cleaned-up one used to
  be permanent, since neither a reinstall nor a rollback clears that directory)
- A failure caused by the home layer is now named and fixable: when a row in
  `$DSH_HOME/cordis.patch.yml` points at a package this profile does not have, the card lists the
  file, the line and the row, and offers "install the missing packages and restart" — which
  **changes nothing in your own configuration** and only installs what those rows ask for, through
  the same command line the plugin market uses and under the same release-age policy
- Also: the window appears even when the startup page cannot be loaded (there used to be no
  interface at all), a plugin disabled in the market is no longer re-enabled by the next start, and
  dropping a kernel mirror no longer removes the suite links the same start has just made

## [v0.12.8] - 2026-09-19

### 中文
- **记忆模块加固**：整理流程不再对「本次没有真正读过正文」的卡片提出合并或删除——索引是整份传的，键叫得出来而正文被输入上限截掉，删掉就等于内容无声消失；现在编辑只能引用这一轮真正读到的卡片，并被一个轮转锚点带着走过被省略的尾部，容量受限的记忆库会被逐段覆盖，而不是永远跳过同一批。每次移除都先在该作用域留下 `archive/` 副本，两条后台整理通道的进度游标改为「写入成功才推进」，读不全的库不再把自己记成已整理，模型路由缺失时保留增量而不是判掉没人看过的新内容
- **设置页的记忆面板补齐了「删除」这条路**：归档面板现在列出**所有作用域**的副本（此前只查全局），于是删掉一条项目记忆时看到的 `已删除的记忆（0）` 是假象——副本其实躺在项目目录里；现在能逐条恢复、永久删除，也能清空全局记忆，手动删除与后台整理也分成了两条独立记录
- **新增窗口尺寸记忆**：首次启动按 1440×900 开窗并受工作区约束；之后记住上次的尺寸与位置（最大化状态一并记住），显示器拔掉后不会再把窗口开到屏幕外
- **配置备份的覆盖面扩大**：现在连同 `settings.yaml`（provider、模型清单、默认模型、主题、语言、权限）、`AGENTS.md`、`hooks/` 下的脚本一起导出与导入。密钥本体始终不在包内（存在凭据库），覆盖前 `settings.yaml` 与补丁层会自动留一份 `.bak-import-` 副本；用新版导出的备份在旧版应用上会被整包拒绝，跨机迁移时先把目标机升到同版本

### English
- Memory hardening: the curation pass no longer proposes merge or delete for a card whose body it never
  actually read — the index travels whole, so a key was nameable while its text had been dropped by the
  input cap, and removing it lost content silently. Edits now cite only the cards this pass read, a
  rotation anchor walks the omitted tail so a capped store gets covered piece by piece instead of skipping
  the same cards forever, and every removal leaves an `archive/` copy in its own scope first. Both
  background passes now advance their progress cursor only once the writes land, a store that could not be
  read whole no longer records itself as reviewed, and a missing model route keeps its delta instead of
  retiring material nobody ever judged
- The settings page's memory panel now has the deletion path it was missing: the archive list covers EVERY
  scope (it used to read the global one only, which is why deleting a project memory showed
  `已删除的记忆（0）` while the copy sat in the project directory). Entries can be restored one by one,
  deleted for good, or the global memory cleared wholesale, and a manual deletion is now a separate record
  from a background curation
- New: the window remembers its size. A first run opens at 1440×900 clamped to the work area; after that
  the last size and position are restored (a maximized window comes back maximized), and unplugging a
  monitor can no longer place the window off-screen
- The configuration backup now covers far more: `settings.yaml` (providers, model list, default model,
  theme, locale, permissions), `AGENTS.md`, and the scripts under `hooks/` travel with it. Key material is
  still never in the package (it lives in the credential store), overwriting `settings.yaml` or the patch
  layer first leaves a `.bak-import-` copy, and a backup exported by this version is refused whole by an
  older one — upgrade the target machine first when migrating

## [v0.12.7] - 2026-09-19

### 中文
- 修复「手动安装的新版本不会进入回滚记录」：版本历史原先只有应用内更新这一条写入路径（应用内更新会先写一份待安装记录，下次启动读到它才登记版本号），而手动下载安装包不会写那份记录——于是 0.12.6 手动装上后，历史仍停在 0.12.5，而托盘的「回滚到上一版」是按「历史倒数第二条」算的，实测它会把你退到 **0.12.4** 而不是 0.12.5。现在每次启动都会把「正在运行的版本」与历史对齐（纯函数判定，开发运行跳过）：当前版本会被移到末尾（重装/降级再升级不会留下两条同版本记录、把倒数第二条挤偏），列表仍保持 5 条上限，无法安全拼进安装包文件名的版本号一律不登记。这条修复对任何安装途径都生效——这正是上一版需要手动下载安装包时的痛点
- 顺带说明为什么会有这个缺口：手动安装不写待安装记录，恰恰是它「不残留、不会误删」的原因，两者是同一处设计的两面

### English
- Fixed a hand-installed version never reaching the rollback history: the only writer was the in-app update
  path (an in-app update stages a pending-install record, and the next boot reads it to register the
  version), while downloading and running the installer by hand writes no such record — so after 0.12.6
  was installed manually the history still ended at 0.12.5, and the tray's "roll back to the previous
  version" reads the SECOND-TO-LAST entry: measured, it would have taken the user to **0.12.4** instead of
  0.12.5. Every boot now reconciles the running version with the history (a pure rule, skipped for
  development runs): the current version moves to the end (a reinstall or a downgrade-then-upgrade must not
  leave two entries of one version and shift the second-to-last off the real previous release), the list
  stays capped at five, and a version that cannot be spliced into an installer filename is refused. The fix
  covers every install route — which is exactly the situation the previous release created when it could
  only be installed by hand
- Worth knowing why the gap existed: a hand install writing no pending-install record is precisely what
  makes it leave no residue and delete nothing it should not — two sides of one design

## [v0.12.6] - 2026-09-19

### 中文
- 修复安装办公组件（带 Python 集的那份载荷）后**应用再也起不来**：宿主只用 `argv[4]` 一个参数同时决定两件事——办公技能的资源根取 `dirname(argv[4])/office-skills`，而 `load_workspace_dependencies` 装的是 `argv[4]` 指向的那棵树。上一版为了让工具找到 Python 集，把参数直接指进载荷内部的 `primary-runtime`，资源根因此被算到 `<载荷>/office-skills`——那是任何产物都不带的目录，办公技能插件在启动时硬校验 `scripts/check_office.py` 并抛错（`ENOENT … check_office.py`），失败卡片只显示一句路径。现在参数**永远**是外壳数据目录下的固定叶子 `<dataDir>/dsh-app-office/primary-runtime`，载荷里的 Python 集**链接**到那里（Windows 用 junction，零拷贝）：资源根仍是 `<dataDir>/dsh-app-office/office-skills`（外壳本来就物化在那），而工具通过同一个叶子读到 `runtime.json`。载荷换版本时链接跟着换，内核不声明 Python 集时链接被移除，不留悬空指向已回收的载荷目录。上一版只验证了「载荷能装、工具能答」，没验证「装了载荷之后宿主能不能启动」——现在假宿主与真宿主一样校验那个资源根，两条回归测试覆盖这次的形状，把修复改回旧写法会立刻变红

### English
- Fixed the application refusing to start at all once the office component (the payload carrying the Python
  set) was installed: the host spends ONE argument on two jobs — the office skills' asset root is
  `dirname(argv[4])/office-skills`, while `load_workspace_dependencies` installs the tree `argv[4]` names.
  The previous release pointed that argument into the payload's own `primary-runtime` so the tool could find
  the Python set, which moved the asset root to `<payload>/office-skills` — a directory no artifact carries —
  and the office skill plugin's boot check on `scripts/check_office.py` threw (`ENOENT … check_office.py`),
  surfacing as a failure card whose only detail was a path. The argument is now ALWAYS the fixed leaf under
  the shell's data directory (`<dataDir>/dsh-app-office/primary-runtime`) and the payload's Python set is
  LINKED there (a junction on Windows, so nothing is copied): the asset root stays
  `<dataDir>/dsh-app-office/office-skills` (where the shell already materializes it) and the tool reads its
  `runtime.json` through that same leaf. The link follows a new payload version and is removed when a kernel
  declares no Python set, so nothing dangles into a pruned payload directory. The previous release verified
  that the payload installs and the tool answers, but never that the host still BOOTS with one — the fake
  host now enforces the same asset-root check the real one does, and two regression tests cover the shape
  that broke; reverting the fix turns both red

## [v0.12.5] - 2026-09-19

### 中文
- 修复「插件改动根本没送达用户」：suite 版本号是十七个插件**版本号**的哈希，而它决定内核目录名（`dsh-<内核版本>+suite-<哈希>`），外壳按目录名安装内核——于是插件代码改了但版本号没动时，哈希不变、目录名不变，已安装的用户永远保留旧插件，而本地每一道门禁都是绿的。实测：`office_to_pdf` 发布后用户测试时跑的仍是旧插件（会话里完全没有该工具），市面上另有插件市场的 SVG 转圈、会话记忆与预设包的安全删除、以及 fff 的构建脚本三处修复同样压在这里面。现在这五个插件的版本号已各自提升（market 0.1.5、memory 0.8.4、pdf 0.1.7、presets 0.1.4、fff 0.1.1），suite 哈希随之变化，内核会被重新安装、改动真正送达；并新增一条测试：自上一个发布标签以来任何插件改了代码却没提升版本号就报错
- 发布链路三处修复：①运行时复用判定只看 suite 版本，载荷换了内容也会被「复用」而跳过整个 runtime 矩阵（本次就是这样漏掉新载荷的）——现在逐格比对载荷声明的 Python 集；②Windows 构建机上没有 `unzip`、PowerShell 又拒绝解压没有 `.zip` 后缀的文件（下载缓存按摘要命名），两个 windows 格因此直接失败——改为用 .NET 的 ZipFile 解压；③重建后的分层产物名字带内容摘要，`--clobber` 清不掉旧名字，残留会让镜像守卫判定「有资产不被任何索引引用」而拒绝整份运行时——现在每个格会清掉自己平台上不再被索引引用的分片

### English
- Fixed plugin changes never reaching users at all: the suite version is a hash of the seventeen plugins'
  VERSION numbers, and it names the kernel directory (`dsh-<kernel>+suite-<hash>`) the shell installs by —
  so a plugin whose code changed without a version bump leaves the hash (and the directory name) alone,
  the existing installation is never replaced, and every local gate stays green. Measured: after
  `office_to_pdf` shipped, a user's test still ran the OLD plugin (the session contains no trace of the
  tool), and three more fixes sat in the same blind spot — the market's SVG busy ring, the memory and
  preset packages' link-safe deletes, and plugin-fff's build script. The five plugins now carry bumped
  versions (market 0.1.5, memory 0.8.4, pdf 0.1.7, presets 0.1.4, fff 0.1.1), so the hash changes, the
  kernel is reinstalled and the changes actually arrive; a new test fails whenever a plugin's code
  changed since the last release tag without a version bump
- Three release-pipeline fixes: (1) the runtime reuse rule compared only the suite version, so a payload
  whose contents changed was "reused" and the whole runtime matrix was skipped — which is how this
  release's first attempt shipped the old payload; it now compares each cell's declared Python set,
  (2) Windows runners have no `unzip` and their PowerShell refuses an archive whose path lacks the
  `.zip` extension (the download cache names files by digest), which failed both windows cells — zips
  now expand through .NET's ZipFile, (3) rebuilt layer assets carry new content-digested names that
  `--clobber` cannot remove, and the leftovers made the mirror's completeness guard refuse the entire
  runtime — each cell now prunes its own platform's unreferenced layer assets

## [v0.12.4] - 2026-09-19

### 中文
- 办公组件的载荷补上「primary runtime」这一半（独立 Python 3.12.14 + Node 24.21.0 + pnpm 11.7.0，含 numpy/pandas/python-docx/python-pptx/openpyxl/Pillow/lxml/XlsxWriter 共 13 个发行包）与 LibreOffice 引擎同装同卸：此前该产物只有引擎，宿主自带的 `load_workspace_dependencies` 工具每次调用都在 `…/dsh-app-office/primary-runtime/runtime.json` 上报 ENOENT——模型因此拿不到这套离线依赖，只能去翻用户机器上的 Python。现在每个非 Linux 格由 `scripts/build-primary-runtime.mjs` 按摘要锁定的输入（`scripts/primary-runtime-lock.json`）产出这套运行时并打进载荷，`scripts/smoke-primary-runtime.mjs` 用宿主自己的 `primary-runtime.ts` 验证（安装、五条路径、解释器导入、Node/pnpm 版本、以及该工具真的答得上）。代价是载荷产物从 118.5 MB 涨到 210.9 MB——只有下载办公组件的用户付一次，内核产物本身仍是 80.8 MB 不变；Linux 格不产这套（宿主 `readPrimaryRuntime` 只接受 win32/darwin 清单，Linux 上该工具按上游设计不可用）。载荷校验同时收紧：manifest 声明了 Python 集就必须真的带 `primary-runtime/runtime.json`，否则整份产物在安装时被拒绝——否则又是「装上了但工具照样报错」的静默缺口
- 修复「当前内核未声明办公组件」（开发运行用本地 checkout、旧内核）时 `office_to_pdf` 的错误文案：这类内核根本没有可下载的引擎，之前它却把用户指向「设置 → 诊断 → 办公组件」的下载按钮（那里只会回「无需下载」）；现在按内核是否真的声明了办公组件分成两句，各自指向可行的下一步
- 新增 `office_to_pdf` 工具：把工作区里已有的 Office 文档（.doc/.docx/.xls/.xlsx/.ppt/.pptx）**原样转成 PDF**，走本应用自带的 LibreOffice 引擎（该引擎的按需下载与预览共用），用户机器上不需要装 Office 或 WPS。此前模型要完成这类请求只能自己去翻本机能力——实测它先用 PowerShell 找系统 LibreOffice（没装），再退回 WPS 的 COM 自动化（`Presentations.SaveAs`），结果依赖用户装了什么软件、可能弹出窗口、换台机器复现不出来；现在工具是确定的，页数/页面尺寸/配色/图表保留、文字可选，并如实回报 `missingFonts`（文档声明但本机没有的字体族）。转换失败按引擎原因给可操作中文：引擎未安装时直接指向「设置 → 诊断 → 办公组件」的下载；源文件与输出路径沿用既有工具的工作区纪律（越界、扩展名不符、源文件不存在都在写盘前拒绝），写盘走临时文件 + 重命名
- 修复下载类提示条（内核分层下载、更新下载）里的转圈图标画成了**圆角方块**：宿主的设计系统在 `body` 上设了 `corner-shape: superellipse(1.5)`，于是所有 `border-radius:50%` 都被画成超椭圆——宿主自己的 spinner 都各自显式写 `corner-shape:round` 抵消，我们注入的这份漏了。现在 spinner 与成功/失败徽章都显式声明 `corner-shape:round`（同一处公共样式，两个形状一起修正），并加了断言锁死；顺手修好了同一个探针里早就红着的一条内核更新卡按钮断言（它在读早已改成设计令牌的颜色）

### English
- The office payload now carries the "primary runtime" half (independent Python 3.12.14, Node
  24.21.0 and pnpm 11.7.0 with 13 locked distributions — numpy, pandas, python-docx, python-pptx,
  openpyxl, Pillow, lxml, XlsxWriter) alongside the LibreOffice engine: until now that artifact held
  the engine only, so the host's own `load_workspace_dependencies` tool failed every call with ENOENT
  on `…/dsh-app-office/primary-runtime/runtime.json` — the model could not reach the offline
  dependencies and went hunting for the machine's Python instead. Every non-Linux cell now builds that
  runtime from digest-pinned inputs (`scripts/primary-runtime-lock.json`) via
  `scripts/build-primary-runtime.mjs`, and `scripts/smoke-primary-runtime.mjs` proves a staged tree
  against the host's own `primary-runtime.ts` (install, all five paths, interpreter imports, Node and
  pnpm versions, and the tool actually answering). It takes the payload artifact from 118.5 MB to
  210.9 MB — paid once, only by users who download the office component; the kernel artifact itself
  stays at 80.8 MB. Linux cells ship no such set: the host's `readPrimaryRuntime` accepts only
  win32/darwin manifests, so that tool is unavailable there by upstream design. The payload check is
  tightened with it: a manifest that declares a Python set must actually carry
  `primary-runtime/runtime.json`, or the whole artifact is refused at install — otherwise the same
  silent gap comes back wearing a green install
- Fixed `office_to_pdf`'s error wording on a kernel that declares no office component (development
  runs boot the local checkout, older kernels declare nothing): there is no engine to download at all,
  yet the message sent the user to the 设置 → 诊断 → 办公组件 download button, which answers "nothing to
  download". It now splits into two sentences whose next step is real in each case

- Added the `office_to_pdf` tool: converts an Office document already in the workspace
  (.doc/.docx/.xls/.xlsx/.ppt/.pptx) to PDF as-is through the application's own LibreOffice engine
  (the same on-demand download the preview uses), so the user's machine needs no Office or WPS. Until
  now the model had to improvise: measured, it first looked for a system LibreOffice (absent), then fell
  back to WPS through COM automation (`Presentations.SaveAs`) — a result that depends on what the user
  happens to have installed, can raise windows, and is not reproducible on another machine. The tool is
  deterministic, keeps page count, page size, colours and charts with selectable text, and reports
  `missingFonts` (families the document declares that this machine cannot supply). Failures are worded
  per engine reason: a missing engine points straight at the 设置 → 诊断 → 办公组件 download. Source and
  output paths keep the existing tools' workspace discipline (escapes, wrong extensions and absent
  sources are all refused before anything is written), and the PDF lands through a temp file + rename
- Fixed the spinner in the download toasts (kernel layer download, update download) rendering as a
  ROUNDED SQUARE: the host's design system sets `corner-shape: superellipse(1.5)` on `body`, so every
  `border-radius:50%` paints as a superellipse — the host's own spinners each declare
  `corner-shape:round` to opt out and the card we inject had not. The spinner and the success/error
  badge (one shared style) now say so explicitly, with an assertion pinning it; the same probe's
  long-failing kernel-update-card button assertion (still reading a colour that had moved to design
  tokens) is fixed alongside

## [v0.12.3] - 2026-09-18

### 中文
- 修复 0.12.1 起所有桌面动作失效（打开日志目录、另存为、办公组件…都回「桌面功能拒绝了这次请求」）：0.1.6-alpha.2 那次新增的「客户端流握手认证」又注册了一个会话请求钩子，而 Electron **每个会话只保留最后一个 `onBeforeSendHeaders` 监听器**（在 44.4.1 上实测：被前一个过滤器命中的请求，两个钩子的头都没写），于是它把整套桌面动作的盖章钩子顶掉了；现在两类钩子合成**一个**监听器、按 URL 分派（`installSessionHeaderRules`），并补了测试锁死「只能有一个监听器」这一性质

### English
- Fixed every desktop action failing since 0.12.1 (open-logs, save-as, the office row all answered
  "desktop refused this request"): the stream-handshake auth added with 0.1.6-alpha.2 registered a
  SECOND session request hook, and Electron keeps only the LAST `onBeforeSendHeaders` listener per
  session (measured on 44.4.1: a request matched by the first filter arrived with neither hook's
  headers) — so it silently disabled the stamp hook every desktop action depends on. Both jobs are
  now rules behind one install (`installSessionHeaderRules`), with a test pinning that property

## [v0.12.2] - 2026-09-18

### 中文
- 修复跨内核线切换仍可能删掉自己装的插件：上一次的修复只在 profile 自己的 lockfile 读得到时才对（lockfile 被重写或读不到就会误删），而标记本身只是「当时打算拥有什么」的记录，不是证据；现在移除任何一个名字之前都先要**被当初镜像的那棵运行时树见证**——名字必须真的在那棵树的 `node_modules` 里，标记记录的那棵树已经不在时一律不动，两种情况都记一行 `[suite-profile] left <name> in the profile: …`。宁可留下残留：残留的内核包只在「标记已证明确实镜像过」这一种情况下遮蔽当前线的同名包，而被删掉的用户包谁都恢复不了
- 新增启动前的 profile 自愈：profile 清单里声明了依赖但依赖没装上时，宿主会直接拒绝启动（`cannot resolve profile bundle "@deepseek-ai/dsh-toolkit"`），而失败卡片提供的动作（回退、重试）都会再次启动同一个 profile——手动 `pnpm install` 也不管用，实测它会回一句「Already up to date」而包还是缺的（pnpm 自己的状态文件与 lockfile 一致，只有删掉 `node_modules` 重装才行）。现在启动前会读 profile 清单里的 `dependencies`，发现缺失就用**内核 CLI**（与插件市场同一条调用路径：`node <dsh bin.js> plugin --profile <p> install --config.minimumReleaseAge=0`，cwd 为 profile）跑一次修复，并复用内核 CLI 的解析结果（`DSH_APP_DSH_BIN`）而不是另找一套；运行的 `DSH_HOME` 显式钉在该 profile 所属的 home 上（CLI 是按 `$DSH_HOME/profiles/<name>` 解析 `--profile` 的，不是按 cwd，继承来的 home 会把修复指向另一个 profile 并回一句「Already up to date」）；运行有 180 秒上限、输出经脱敏后才进日志、失败只记一行、不阻断启动——宿主仍照旧报自己的原因。退出码为 0 也不算成功，装完会再读一次树；全部依赖都在时这一步不发任何进程、也不记日志

### English
- Fixed the cross-line switch still being able to delete the market's packages: the previous fix only held while the profile's own lockfile could be read (a rewritten or unreadable one meant a blind delete), and the marker is a record of what a mirror INTENDED to own, not evidence. A name may now only be removed when the runtime tree the marker recorded WITNESSES the mirror having written it — the name has to be in that tree's own `node_modules`, and a marker whose tree is gone removes nothing — with a `[suite-profile] left <name> in the profile: …` line for each name either way. Residue is the deliberate direction of the error: a leftover kernel package shadows this line's copy only in the case the marker already proves a mirror happened, while a deleted user package cannot be recovered
- Added a repair step in front of every host start: a profile whose manifest declares a dependency that is not installed makes the host refuse to boot (`cannot resolve profile bundle "@deepseek-ai/dsh-toolkit"`), and the failure card's actions (rollback, retry) all boot the same profile again — while a hand-run `pnpm install` did not help either (measured: it answered "Already up to date" with the packages still missing, because pnpm's own state files agreed with the lockfile). The step reads the profile's `dependencies` and, when any is missing, restores them through the KERNEL CLI — the same invocation the in-app market installs through (`node <dsh bin.js> plugin --profile <p> install --config.minimumReleaseAge=0`, cwd = the profile), reusing the kernel CLI's resolution (`DSH_APP_DSH_BIN`) rather than inventing another. `DSH_HOME` is pinned explicitly to the home that profile lives under: the CLI resolves `--profile` as `$DSH_HOME/profiles/<name>` and not from its cwd, so an inherited home would aim the repair at a different profile and report "Already up to date" about that one. Bounded at 180 seconds, output redacted before it reaches the log, and a failure only logged: the host start still reports its own reason, exactly as before. A zero exit is not taken as proof — the tree is read again afterwards. When every declared dependency is installed the step spawns nothing and logs nothing

## [v0.12.1] - 2026-09-18

### 中文
- 办公文档转换引擎不再打进内核运行时，改为按需下载一份：运行时只是「内核 + 套件」，LibreOffice 引擎（`@deepseek-ai/libreoffice-kit` 加它按平台发布的 `…-kit-<platform>-<arch>` 引擎包，解包 334.5 MB）改由第二个产物 `office-payload-<platform>-<arch>-<dshVersion>.tgz` 携带，与运行时产物同一次发布、同一套解析规则（官方 host 优先、mirrors 只做传输、sha512 校验）。win32-x64 运行时因此从 197.2 MiB 降到 80.8 MiB（解包 568.3 → 243.2 MiB，文件数 13,888 → 11,833），payload 产物 118.5 MiB；内核更新不再重复搬运这 100 多 MiB，而真正需要转换文档的用户只下载一次。运行时的 `app/node_modules/@deepseek-ai/libreoffice-kit` 位置改放一个几百字节的加载垫片（`scripts/runtime-stubs/libreoffice-kit`）：办公转换插件是**模块顶层静态 import** 这个包名，直接删包会让它整个加载失败（表现为插件树激活失败，而不是「引擎没装」），垫片在调用时才从已安装的载荷目录（内核子进程启动时注入的 `DSH_APP_OFFICE_PAYLOAD`）加载真正的 kit，未安装时以 `unavailable` 类别抛出可操作的中文提示（指向「设置 → 诊断 → 办公组件」的下载按钮）；载荷可在内核运行期间安装，装完立刻生效、无需重启
- 「诊断」设置页新增「办公组件」一行：显示当前内核需要的载荷版本、是否已安装、下载进度（边下边显示百分比）、失败原因与重试/取消按钮。安装落在 `<userData>/dsh-app-office/payload/<payloadVersion>/`，只在「显示已安装」与「重新下载」之间做出区分，校验通过后一次性 rename 生效，失败绝不动上一份可用安装；旧的载荷版本在新版本验证通过后回收。目录名用的是载荷**内容版本**（kit 版本，携带 Python 集时再加 Python 版本），不是内核版本——这正是内核更新或回滚不必重新下载的原因；而发布资产名带内核版本，因为运行时发布的每一项资产都按内核版本寻址（镜像侧的完整性检查也这么读）。载荷不随启动自动下载，也不改 profile 或运行时树
- 六格运行时产物现在各自多带一份 payload 产物（tgz + `.sha512` + 平台后缀的 `office-payload-<cell>.json`），发布流程的完整性检查把它列为必需项：缺了它该平台就没有任何可用的办公转换引擎，而运行时装好之后一切正常，不会有别的地方报红。payload 由构建用独立的 pnpm 工程安装依赖闭包，并用 `supportedArchitectures` 指明目标平台，因此交叉目标那一格（windows x64 跑者构建 win32-arm64）拿到的是**它自己的**引擎，而不是构建机自己的；目标引擎缺失直接让该格构建失败，不发布空载荷
- 内核通道不再写死 `stable`，首启安装也不再只顾随包内核：通道默认取本构建里那颗内核自己的 `channel`（打包版读 `resources/kernel/manifest.json`，仓库与开发运行读 `bundled-kernel/manifest.json`），`DSH_APP_CHANNEL` 仍然覆盖；首启安装与更新提示按 semver 在「通道当前解析到的版本」与「随包内核版本」之间取新者——随包的那颗更新就直接装包内的（不下载），通道的更新就走原有下载流程，解析到的版本还没发布运行时产物时回落到随包内核，更新提示也会把「比通道更新」的随包内核列成可安装项。此前两者分歧时会为了更旧的版本下载，而包里更新的那颗被跳过；通道的新版本产物未发布时，更新提示也只回一句「安装包尚未发布」
- 运行时产物只带目标平台用得上的 payload：上游桌面端打包用的那套排除规则被移进构建（`selectOfficeEngine` 按 kit 自己的声明选引擎 + 逐文件排除），win32-x64 产物因此少 12,716 个文件（解包 106.6 MB）：源码映射 41.1 MB、类型声明 37.9 MB、其它平台的 node-pty prebuild 与调试符号 21.7 MB、domino 测试夹具 5.8 MB、构建缓存与包管理器元数据等；产物从 216.1 MiB 降到 197.2 MiB（解包 674.8 → 568.3 MiB），逐文件清单按实际发布的树生成。目标平台自己的 LibreOffice 引擎照旧保留——本机办公转换要用它，别的平台的引擎本来也不会装到这台机器上
- 支持上游 0.1.6-alpha.2 起的宿主契约：那条线不再经由父子进程之间的字节管道提供界面与接口，改为自己监听回环端口并回报一个带一次性令牌的地址，外壳先把这个令牌换成 cookie，再用它转发窗口的全部请求（令牌只用于换 cookie，不落日志）；那条线的客户端还会**自己开一条 WebSocket 直连宿主**拉流，所以外壳另外把传输地址作为一条 index 注入写进文档、并在会话层为 `ws://127.0.0.1/*` 的握手补上宿主 cookie 与它接受的 origin（非本窗口、非本应用的握手直接取消）。旧线（0.1.5-rc.2、0.1.6-alpha.1）的管道传输一个字节没动，开发模式直接跑上游 master 检出因此重新可启动；代价是这条线会打开一个本机端口（旧线「不监听任何端口」的性质不适用于它），且宿主要求的 office 载荷由构建侧写进运行时：取自打包宿主的同一检出，落在 `<内核目录>/runtime/office-skills`，随内容寻址的 meta 层发布（开发模式仍旧取检出里的资源）
- 修复跨内核线切换会删掉自己装的插件：运行时镜像的回收按顶层目录名执行，而 `@deepseek-ai` 是内核与插件市场共用的 scope，市场装的 `@deepseek-ai/dsh-toolkit` 跟着内核包一起被删，profile 清单里仍声明着它，宿主随即拒绝启动；现在所有权记到包一级，scope 目录要等最后一个包离开才移除，旧版标记里的 scope 名按「当初镜像的那棵树」收窄
- 修复旧线残留的内核包遮蔽当前线的包：收窄若按「当前运行的树」取名单，上一线多出来的包会留在 profile 里，宿主会从 profile 组合出旧线的 `dsh-typert-loader`，终端相关插件因此激活失败；现在按标记记录的镜像来源收窄，残留一并清掉
- 修复两条内核线共用一个窗口时，后一条线跑完会让前一条线的会话列表整块空掉：界面把视图状态存在窗口存储里，0.1.6 线删掉的字段 rc 线仍在读，`Object.entries(undefined)` 让左侧会话列表崩溃（会话本身都还在磁盘上）；窗口现在记住写下状态的线，切到另一条线时重置窗口存储，代价只是视图状态
- 修复 0.12.0 起的市场装卸失败：pnpm 11 的发布冷静期会在每条命令前先校验 lockfile，清单里钉着 24 小时内发布的版本时，装和卸都会被拦下；上一版写的「把被拒版本写进白名单」实测清不掉这道校验（pnpm 11.7.0），现在改成运行那一次临时放开策略（`--config.minimumReleaseAge=0`）后重试一次，profile 与其余运行照旧受冷静期保护
- 插件市场的忙碌指示圈改回与文字同高，并改用 SVG 弧绘制（描边更细、缺口更小）：此前用 16px 的边框圆环，在这个尺寸下看着像缺了一块的「C」，也把按钮行撑高了
- 修复新内核下应用起不来（`duplicate loader entry id`）：品牌层每次启动会把 home 层（你自己写的 MCP / 搜索等行）抄进 profile 的 patch 文件，而 0.1.6 线内核自身的组合器**也会把 home 层当一层加载**，同一行于是出现两次、判定重复，整棵插件树拒绝加载（表现为启动失败并回退）。现在在这条线上不再抄写 home 行，profile 的 patch 里只留一段说明；rc 线与开发模式保持原样（那里宿主只读这一个文件）
- 内核线更新到上游 0.1.6-alpha.2：随包运行时改由该线组装，并把新宿主启动时必需的 office 载荷（`runtime/office-skills`，含 `scripts/check_office.py`）一并打进运行时产物——此前只有开发模式有它，正式运行时会在宿主的启动检查处失败

### English
- The office conversion engine is no longer shipped inside the kernel runtime: it is downloaded on demand instead. The runtime carries the kernel and the suite, while the LibreOffice engine (`@deepseek-ai/libreoffice-kit` plus the per-platform `…-kit-<platform>-<arch>` package, 334.5 MB unpacked) travels in a second artifact, `office-payload-<platform>-<arch>-<dshVersion>.tgz`, published with the same release and resolved through the same rules (official host first, mirrors as transport only, sha512 verified). The win32-x64 runtime drops from 197.2 MiB to 80.8 MiB (unpacked 568.3 → 243.2 MiB, 13,888 → 11,833 files) and the payload artifact is 118.5 MiB — kernel updates no longer move that 100+ MiB, and a user who does convert documents downloads it once. The specifier `app/node_modules/@deepseek-ai/libreoffice-kit` now holds a few-hundred-byte loader shim (`scripts/runtime-stubs/libreoffice-kit`): the conversion provider imports that name STATICALLY at module scope, so simply removing the package makes it fail to LOAD (which reads as a plugin-tree fault, not as a missing engine). The shim loads the real kit out of the installed payload (`DSH_APP_OFFICE_PAYLOAD`, injected into the kernel child at spawn) at call time, and rejects with the kit's own `unavailable` category plus an actionable Chinese sentence pointing at the Settings → 诊断 → 办公组件 download button while the payload is absent. A payload installed while the kernel runs takes effect immediately — no restart
- The 诊断 settings page gained an "Office components" row: it shows the payload version this kernel needs, whether it is installed, live download progress, the classified failure reason, and retry/cancel buttons. The install lands in `<userData>/dsh-app-office/payload/<payloadVersion>/`, becomes visible only through one atomic rename after the sha512 and the inner manifest were verified, never touches a working install when it fails, and the previous version is reclaimed once the new one verifies. The directory is named for the payload's CONTENT version (kit version, plus the Python version when a Python set is carried) rather than the kernel version — that is what makes a kernel update or a rollback reuse what is already on disk — while the release ASSET name carries the dsh version, because every asset of a runtime release is version-addressed (the mirror's completeness check reads it that way). Nothing downloads automatically
- Each of the six runtime cells now publishes its own payload artifact (the tgz, its `.sha512`, and a platform-suffixed `office-payload-<cell>.json`), and the release completeness check requires all three: without them that platform has no engine at all, while the runtime itself installs and boots perfectly, so nothing else would turn red. The payload's dependency closure comes from its own pnpm project, with `supportedArchitectures` naming the target, so a cross-target cell (win32-arm64 built on a windows x64 runner) gets ITS engine instead of the build host's; a payload without the target's engine fails that cell rather than shipping an empty one
- The kernel line is no longer hardcoded to `stable`, and a first run no longer installs whatever bundle it happens to ship: the channel defaults to the bundled kernel's own `channel` (`resources/kernel/manifest.json` when packaged, the repo's `bundled-kernel/manifest.json` in a repo or dev run) with `DSH_APP_CHANNEL` still overriding it, and both the first-run install and the update offer now take the NEWER of the channel-resolved version and the bundled version — a newer bundle installs from disk with no download, a newer channel version keeps the existing download flow, and a resolved version whose runtime artifact is not published yet falls back to the bundle instead of stopping at "artifact pending". Until now the two could disagree and the shell downloaded an older kernel while a newer one sat in its own resources, and an unpublished artifact left the update prompt with nothing to offer
- The runtime artifact now carries only the payload its target platform can use: the exclusion rules upstream's desktop packaging applies are ported into the build (`selectOfficeEngine`, driven by the kit's own declaration, plus the per-file rules), which takes 12,716 files (106.6 MB unpacked) out of the win32-x64 artifact — source maps 41.1 MB, type declarations 37.9 MB, other platforms' node-pty prebuilds and debug symbols 21.7 MB, domino test fixtures 5.8 MB, build caches and package-manager metadata — shrinking it from 216.1 MiB to 197.2 MiB (674.8 → 568.3 MiB unpacked), with the per-file inventory generated from the tree that actually ships. The target's own LibreOffice engine stays: that is the one office conversion loads on that platform, while the other platforms' engines are not installed on this machine to begin with
- Support for the host contract of upstream 0.1.6-alpha.2 and later: that line no longer exports the UI and the API routes over the child's byte pipes — it binds its own loopback port and reports a URL carrying a one-shot token, which the shell trades for a cookie and then uses to forward every request the window makes (the token is used for that exchange only and never logged). That line's client also opens its OWN WebSocket stream straight to the child, so the shell writes the transport address into the boot document as an index row and, at the session, attaches the child's cookie and an accepted `origin` to every `ws://127.0.0.1/*` handshake from the main window (any other handshake is cancelled). The older lines (`0.1.5-rc.2`, `0.1.6-alpha.1`) keep their pipe transport byte for byte, so the dev checkout can run upstream master again; the price is that this line opens a local port — the old line's "no port is bound" property does not apply to it — and the office payload that line asks for is now staged into the runtime by the build — read from the same checkout the host is packed from, laid down at `<kernelDir>/runtime/office-skills` and carried by the content-addressed meta layer (dev reads the checkout's own assets)
- Fixed the cross-line switch deleting the market's own packages: the runtime mirror was reclaimed by top-level directory name, and `@deepseek-ai` is shared between the kernel and the in-app market — so `@deepseek-ai/dsh-toolkit`, still declared as a bundle in the profile manifest, was deleted along with the kernel packages and the host refused to boot. Ownership is now recorded per package, a scope directory goes away only with its last package, and a bare scope in an older marker is narrowed against the tree it mirrored
- Fixed a previous line's leftover kernel packages shadowing this line's: narrowing against the tree running NOW keeps every package the old line had and this one does not, so the host composed the old line's `dsh-typert-loader` out of the profile and the terminal plugins failed to activate. The narrowing now follows the runtime recorded in the marker, leftovers included
- Fixed the release build's session list going blank after the other kernel line had run: the UI persists its view state in the window's own storage, and a field the 0.1.6 line drops is one the rc line still reads with `Object.entries` — the left session list crashed with every session still on disk. The window now remembers which line wrote the state and resets that storage when the line changes; the cost is the window's view state and nothing else
- Fixed installs and uninstalls failing in the market since 0.12.0: pnpm 11's release-age cooldown checks the lockfile before EVERY command, so a profile pinning a version published inside 24 hours is blocked for both. Recording the rejected versions in the exclusion list (what 0.12.0 did) does not clear that check — measured on pnpm 11.7.0 — so the command now runs once more with the policy lifted for that run (`--config.minimumReleaseAge=0`), leaving the profile and every other run under the cooldown
- The market's busy ring is back to the label's own size (12 px) and drawn as an SVG arc with round caps instead of a bordered box: the 16 px border ring read as a letter "C" and made the button line taller
- Fixed the app failing to start on the new kernel (`duplicate loader entry id`): the brand seam copies the home layer
  (the MCP / search rows you write yourself) into the profile's patch file on every start, and the 0.1.6 kernel's own
  composer loads that home layer as a layer TOO — the same row then reaches the loader twice and the whole plugin
  tree is refused (the boot fails and rolls back). The patch no longer repeats those rows on this line; the frames
  line and a dev checkout keep the copy, whose host reads only that file
- Kernel line moved to upstream 0.1.6-alpha.2: the bundled runtime is assembled from that line, and the office payload
  the new host requires at boot (`runtime/office-skills`, `scripts/check_office.py` included) now ships inside the
  runtime artifact — until now only a dev checkout had it, and a released runtime failed the host's own start check

## [v0.12.0] - 2026-09-17

### 中文
- 界面改由内核自带的 desktop host 提供：窗口不再从本机 HTTP 端口加载，页面与接口都走父子进程之间的字节管道，应用从此不监听任何端口——本机上任何进程都再也连不上这个界面；启动、崩溃恢复与内核切换的路径一并改到这条通道，启动失败提示里的「端口被占用」也随之消失
- 两条内核线都能启动：宿主包版本不同，子进程的启动参数形状不同，profile 的处理也不同——rc 线把运行树镜像成 profile 里的「已安装树」（首次启动会多花十几秒，之后按标记跳过，中断过的镜像下次自动重做），alpha 线保持原样
- 桌面能力改由界面直接调主进程：打开日志目录 / 通知 / 另存为 走应用自己 origin 上的一个 POST 动作端点（每个请求由主进程盖章，只有主 frame 能通过），旧的「回环 HTTP + token」本地小服务整个退休；诊断页的「桌面功能」恢复可用
- 17 个套件插件全部迁到新传输：宿主端路由改挂在 `/api/plugins/dsh-app/<插件名>/…`（只收 GET/HEAD/POST），客户端只换前缀，页面行为不变；每个插件补了 patch 版本号，套件版本随之变动
- 修复诊断页所有读取失败：页面跑的还是迁移前的旧客户端包，桌面功能、日志目录、日志尾与诊断包导出全都读不出来；换成新的客户端包后四项都正常
- 修复开着代理时抓取与搜索报「非公网地址」：改为直接启动宿主后，内核的代理策略不再有人装载，TUN/fake-IP 环境下被解析成 198.18.x.x 的域名一律被当成非公网地址拒绝；现在子进程的环境里带代理时就先把策略装上（装不上只影响代理，启动照旧）
- 修复市场卸载插件撞上发布冷静期而失败：pnpm 11 默认对 24 小时内发布的版本不放行，而卸载这条路径没有 pnpm 自带的宽限处理，清单里钉了新版本的插件就卸不掉；现在把被拒的版本写进 profile 的白名单后重试一次，其余包仍受冷静期保护
- 修复市场装/卸报「未能定位内核命令行工具」：市场要靠内核 CLI 装删插件，而它按自身位置和进程入口去猜，在工作区开发时（插件在应用仓库、CLI 在另一个检出）猜不到；现在外壳把当前内核 CLI 的绝对路径直接交给它
- 修复启动卡在 Failed to load plugins：上游实验包 Agent Teams 的客户端半在它自己的版本里激活不了，而一个客户端插件失败会让整页被判废（不是警告），窗口除了这句错误什么都到不了；这个 loader 行现在被显式禁用，等上游重发后按注释恢复（删掉该行，或在 `$DSH_HOME/cordis.patch.yml` 里写 `disabled: false`）
- 已知限制：打开日志目录 / 通知 / 另存为 只在应用界面里可用——宿主的 HTTP 客户端是一个 Node 子进程，解析不了 `dsh-app://` 这个协议，命令行里调不到这三个动作
- 套件改用自有 profile：内核改为以 `--profile dsh-app` 启动，你在终端里的 `dsh` / `dsh web` 继续用 `web`，两边的插件世界互不干扰。首次运行后台建好新 profile 并把你手写的 patch 层（禁用行、MCP 行）带过去；第三方插件不搬，改在应用内的插件市场里重装——市场里会直接出现「旧 profile 还有 N 个插件未安装 / 全部安装」的入口，一键按原规格装到当前 profile（npm 区间、本地 tarball、GitHub、https 包都支持）。旧 profile 一个字节不动，随时可回去。会话、设置、凭据、workspace 与插件 storages 都与 profile 无关，不受影响；生效的 profile 通过 `DSH_APP_PROFILE` 传给内核，市场与预设总是装到应用真正读取的那个
- 首启不再像卡死：新增本地启动页（品牌标 + 版本号 + 五步进度 + 下载可暂停/继续 + 失败卡三动作「重试 / 打开日志目录 / 退出」，失败文案按原因分层：摘要不符只建议更换网络，不给「稍后重试」这种错建议）。窗口用与主界面一致的自定义边框，深/浅色跟随界面「外观」设置，底部一句话：首先您要健康，其次才是其次
- 内核更新改为分层下载：运行时拆成 node / vendor / dsh / suite 等层并逐层校验与缓存，dsh 升级只需下载变化的那几层（约 10 MB，而不是 100 MB 以上）；层缓存未命中或任何一层失败会自动回退到整包，装不上这种情况不会发生
- 内核运行时改用 pnpm 组装：依赖树不再由 npm 的扁平化决定，构建可复现（锁定 overrides、关闭 pnpm 的发布冷静期），并产出逐文件清单
- 桌面能力：启动文件夹直达：把文件夹拖到应用图标（或 `dsh-app.exe D:\某个项目`）即把该文件夹开成工作区并开会话；应用已在运行时第二次启动只聚焦现有窗口、复用空白会话，不会开第二个窗口
- 设置页新增「诊断」：桌面功能状态、内核日志尾部、一键打开日志目录，以及导出纯文本诊断包（不含密钥与会话内容，且按界面语言生成）
- 界面语言全量中英双语：外壳（启动页、托盘、对话框、更新提示）与全部套件插件页跟随系统语言，也可用 `DSH_APP_LOCALE` 强制；网络搜索等页面的英文界面不再残留中文（宿主只回状态码，文案由界面渲染）
- 设置导航更好用：列表可在小窗口滚动（此前最后四项够不着）、顺序按语义分带（模型 → 集成 → 生态 → 子代理 → 系统 → 会话数据）、「诊断」有了专属图标，不再是通用齿轮
- 深色主题两处可读性缺陷：关闭弹窗与更新提示卡的主按钮此前是白字白底（深色下看不见），改用与主界面一致的成对颜色令牌
- 工程护栏：新增打包产物冒烟（asar 关键条目 / 静态资源 / 内置内核三件套）、插件依赖图静态校验，CI 覆盖全部插件测试套件
- Windows 应用更新维持原样：差分下载实测只省约 44%，换取的是每台机器常驻一个完整安装包与更复杂的下载链，权衡后放弃
- 文档：README 中英各加「下载与安装」章节（Windows SmartScreen / macOS Sequoia「仍要打开」一步到位），并补齐内核分层、诊断页、启动页的说明
- 并行子代理：设置页左侧导航从通用齿轮图标换为「一拖三」调度节点的专属图标（沿用网络搜索、会话记忆等插件的导航图标约定），不影响设置项本身
- 会话记忆重构为「按主题的记忆」：存储从每个作用域一个按日期追加的条目文件，改为一个主题一个纯文本 .md 文件加自动维护的索引；同一主题再次记录会覆盖更新而不是越攒越多，纠正旧记忆一步到位（原来要「先遗忘再保存」两步）。旧记忆启动时自动迁移，原文件保留为 memory.legacy.md 归档，固定的条目跨迁移保留。新写入带重复防护：换个名字重述同一件事会被拦下并指到已有记忆；每次写入后做一次零成本整理（精确重复合并、可疑重叠记录留档），后台策展改为按主题合并/删除/重写，超过 30 个主题或 16KB 时收到带具体数字的强制瘦身指令。设置页改为按主题列出记忆、可展开正文、按名称固定或删除，分类标签中文化
- 会话记忆接口变化（仅影响自己写自动化调用的人）：memory_save 新增必填的主题名与索引摘要参数，memory_recall 支持按主题名精确读取单条，memory_forget 优先按主题名删除
- 网络搜索：默认引擎顺序改为 **AnySearch → Bing → Parallel → Exa → SearXNG**，依据是 4 个可用引擎在 5 类查询上的完整实测（延迟与命中质量都测）。中文长查询下 Bing 会退化成百度百科/知乎旅游攻略这类泛化结果，而 AnySearch、Exa、Parallel 都能命中 weather.com.cn、nmc.cn 等权威源；Parallel 在同为托管端点的两者中速度（1958ms vs 3070ms）与命中率都优于 Exa，因此排在 Exa 之前。免费无密钥引擎仍排在计量端点之前，让计量额度只在免费引擎失败时才动用
- 代理看门狗：注入的代理中途消失时（例如关掉梯子），自动重启 dsh 服务并重新探测，改用直连模式继续工作，无需手动操作托盘菜单。只对本 shell 自己注入的代理生效，用户自己导出的代理变量不受干预
- 代理自适应：启动时自动探测本机代理端口（Clash/mihomo 等），只在确认有代理在监听时才注入代理变量。TUN/fake-IP 模式下 `web_fetch` 因此能正常工作（走代理分支跳过地址校验），而关掉代理时也不会因为指向已关闭的端口把搜索、抓取、直连全部拖挂
- 网络搜索：SearXNG 默认排到最后，未配置实例时不再进入尝试列表并显示「未配置实例」。实测公共实例已普遍关闭 JSON API（返回 HTML 或反爬页），预置清单或空跑只会浪费一次往返并污染回退说明——自建实例请在设置页填入地址
- 网络搜索：新增端到端自检（走真实 `ctx.web.search`），显示当前生效的搜索来源、实际引擎、缓存命中，以及回退链的真实说明
- 网络搜索：「搜索来源」改为两张状态卡，各自显示真实可用性（可用/不可用/未知）及不可用原因——内核未挂载上游 provider、或缺少 DeepSeek Key，都在切换前被告知，而不是切换后才失败
- 网络搜索管理（新插件 `plugin-websearch`）：把原先手写在 `~/.dsh/cordis.patch.yml` 里的 exa / parallel 两个 MCP 轮询配置收进「设置 → 网络搜索」页面，统一管理引擎顺序、启停、密钥与回退策略。底层不是新工具，而是注册一个 `ctx.web` 搜索 provider（`dsh-app`），因此模型看到的仍是内核自带的 `web_search`，schema、引用与结果渲染全部沿用上游。内置 5 个引擎（AnySearch、Bing、Parallel、Exa、SearXNG），首选失败或返回空结果时自动回退到下一个并在结果顶部注明实际生效的引擎；支持「固定顺序」与「轮询」两种策略
- 网络搜索管理：移除 DuckDuckGo 两个引擎（中国大陆需代理，且限流严重，等于给每次搜索加一个必然失败项），改以 AnySearch 补位——匿名 JSON API、无需密钥、结构化返回，实测中国大陆直连可用
- 网络搜索管理：引擎密钥支持字面值或 `$ENV:变量名` 引用，读取时一律脱敏为 `••••••`；配置存于 `$DSH_HOME/storages/dsh-app-plugin-websearch/config.json`，写入为原子替换
- 网络搜索管理：`- id: web` 覆盖行必须同时写 `searchProvider` 与 `fetchProvider`——patch 语义是整行替换 config，只写前者会导致 `web-fetch-http` 被重新注册，并使整棵插件树因重复条目而启动失败

### English
- The UI is served by the kernel's own desktop host: the window no longer loads from a local HTTP port — the page and its API travel as framed bytes over the two processes' pipes, so the app listens on nothing (no other process on the machine can reach this UI again). Boot, crash recovery and kernel switching all moved onto that channel, and "the port is already in use" is gone from the startup failure messages
- Both kernel lines boot: the child's argv shape follows the host package's version, and so does the profile anchor — the shipped rc line mirrors the runtime into the profile as an installed tree (its first boot spends a dozen-odd seconds on it, later boots skip it by marker, and an interrupted mirror is redone), while the alpha line keeps the seeded profile
- Desktop actions are the UI calling the main process directly: open the log directory / notify / save-as are POSTs to an action endpoint on the app's own origin (the shell stamps every request, and only the top frame passes), so the old loopback-plus-token local server retired entirely; the diagnostics page's 桌面功能 reads available again
- All 17 suite plugins moved onto the new transport: host routes register under `/api/plugins/dsh-app/<plugin>/...` (GET/HEAD/POST only) and the client halves only swap their prefix, so page behaviour is unchanged; every plugin took a patch bump, which moves the suite version with it
- Fixed the diagnostics page, where every read failed: the page was still running the pre-migration client bundle, so the desktop-feature status, the log directory, the log tail and the diagnostics export were all unreachable; with the new client bundle all four work
- Fixed "not a public address" from fetch and search while a proxy is on: spawning the host directly left the kernel's outbound proxy policy uninstalled, so under TUN/fake-IP every name resolved into 198.18.x.x and was refused as non-public; a child whose environment carries a proxy now gets that policy installed first (when it cannot be installed, only the proxy is affected and the boot proceeds as before)
- Fixed market uninstalls dying on pnpm's release-age cooldown: pnpm 11 withholds a version published inside 24 hours, and the remove path wires none of pnpm's own grace handling, so a plugin whose manifest pinned a fresh version could not be uninstalled at all; the rejected versions are now recorded in the profile's exclusion list and the command retried once, with every other package still under the cooldown
- Fixed the market's "could not locate the kernel CLI" on install and uninstall: the market drives the kernel CLI for both and guessed its location from its own path and the process entry script, which finds nothing in a dev workspace (the plugins live in this repo, the CLI in another checkout); the shell now hands it the absolute path of the active kernel's CLI
- Fixed a boot stuck on "Failed to load plugins": the upstream experimental Agent Teams package cannot activate its client half against the loader shipped in the same version, and one failing client plugin rejects the whole page (it is not a warning), leaving the window with nothing but that line; the row is now explicitly disabled, with a note on how to restore it once upstream republishes (drop the row, or write `disabled: false` in `$DSH_HOME/cordis.patch.yml`)
- Known limitation: open the log directory / notify / save-as work only inside the app's UI — the host's own HTTP client is a Node child process, which cannot resolve the `dsh-app://` scheme, so the three actions are unreachable from the command line
- The suite now boots its own profile: the kernel runs `--profile dsh-app`, while your own `dsh` / `dsh web` runs keep `web` — the two plugin worlds no longer touch each other. On first run the shell creates that profile in the background and carries your hand-written patch layer over (disables, MCP rows); third-party packages are not carried — the in-app market grows a "N plugins from the previous profile are not installed here / install all" entry that reinstalls them into the current profile at their declared specs (npm ranges, local tarballs, GitHub and https packages included). The old profile is untouched, so you can always go back. Sessions, settings, credentials, workspaces and plugin storages are profile-independent and unaffected; the profile in force is exported as `DSH_APP_PROFILE`, so the market and presets install into the profile the app actually reads
- First launch no longer looks like a hang: a local splash window (brand mark + version + five-step progress + a pausable download + a failure card with 重试 / 打开日志目录 / 退出, whose wording is layered by cause — a checksum mismatch only ever suggests changing networks, never "retry later"). It wears the same custom chrome as the main window, follows the 外观 setting for light/dark, and carries one fixed line at its foot: 首先您要健康，其次才是其次
- Kernel updates are now layered: the runtime is split into node / vendor / dsh / suite layers, each verified and cached independently, so a dsh bump downloads only the layers that changed (about 10 MB instead of 100 MB+). Any miss or failure falls back to the single tarball, so an update can never fail for being clever
- The kernel runtime is assembled with pnpm: the dependency tree no longer depends on npm's flattening, the build is reproducible (pinned overrides, pnpm's release cooldown disabled), and every file lands in a manifest
- Desktop: launch a folder straight into a workspace: drop a folder on the app icon (or run `dsh-app.exe D:\some-project`) and it opens as a workspace with a session. Launching again while the app is running only focuses the existing window and reuses the blank session — never a second window
- New 诊断 settings page: desktop-feature status, the kernel log tail, a button that opens the log directory, and a plain-text diagnostics package export (no keys, no session content, written in the UI's language)
- The whole UI is bilingual: the shell (splash, tray, dialogs, update prompts) and every suite plugin page follow the system language, overridable with `DSH_APP_LOCALE`; English pages such as Web search no longer show Chinese (the host sends status codes, the page renders the copy)
- The settings rail is usable: the list scrolls in a short window (its last four rows used to be unreachable), the order is grouped by intent (model → integrations → ecosystem → subagents → system → session data), and 诊断 has its own glyph instead of the generic gear
- Two dark-theme readability defects: the close dialog's and the update card's primary buttons were white-on-white (invisible in dark mode); both now use the main UI's paired colour tokens
- Engineering guards: a packaged-artifact smoke test (asar entries / static assets / bundled kernel), a static plugin-dependency-graph check, and CI coverage for every plugin test suite
- Windows app updates stay as they were: measured differential download saved only about 44%, at the cost of a resident full installer on every machine and a more complex download chain, so it was dropped
- Docs: README (both languages) gained a Download & install section (Windows SmartScreen / macOS Sequoia "Open Anyway" in one pass), plus notes on kernel layers, the diagnostics page and the splash
- Parallel subagents: the settings-page nav icon changes from the generic gear to a dedicated one-orchestrator-three-workers glyph (same convention as the search and memory sections); the settings themselves are unchanged
- Memory rebuilt around topics: storage moves from one date-stamped append-only file per scope to one plain-text .md file per topic plus a host-maintained index; saving the same topic again rewrites it instead of piling up, and correcting a memory is one step (no more forget-then-save). Existing memories migrate automatically at boot (the old file is kept as memory.legacy.md, pins survive the migration). New writes are duplicate-guarded: restating a fact under a fresh name is rejected with a pointer to the card that covers it; every write triggers a free maintenance pass (exact-duplicate merge, overlap suspects logged), and the background curator now merges/deletes/rewrites by topic with a mandatory shrink directive (with concrete numbers) past 30 topics or 16KB. The settings page lists memories by topic with expandable bodies, pin/delete by name, and localized category labels
- Memory tool contract change (only affects hand-written automation): memory_save gains required topic and summary parameters, memory_recall reads one card by exact topic, and memory_forget matches topic names first
- Web search: the default engine order is now **AnySearch → Bing → Parallel → Exa → SearXNG**, grounded in a full head-to-head of all four working engines across five query shapes (latency and hit quality both measured). On long Chinese queries Bing degrades into generic results (Baidu Baike, Zhihu travel guides) while AnySearch, Exa and Parallel all hit authoritative sources (weather.com.cn, nmc.cn); among the two hosted endpoints Parallel beats Exa on both speed (1958ms vs 3070ms) and relevance, so it now precedes it. The keyless engines still precede the metered ones, so quota is only spent when the free engines fail
- Proxy watchdog: when an injected proxy disappears mid-session (the user closes their VPN), the shell restarts the dsh server, re-detects, and continues without a proxy — no tray-menu trip required. It only acts on a proxy this shell injected; a proxy the user exported themselves is left alone
- Adaptive proxy: the shell probes for a local proxy (Clash/mihomo and friends) at boot and injects the proxy variables only when one is actually listening. Under TUN/fake-IP mode this makes `web_fetch` work (the proxied branch skips address validation), while a closed proxy no longer drags down search, fetch and direct requests by pointing them at a dead port
- Web search: SearXNG now sorts last, is dropped from the attempt list when no instance is configured, and reports an explicit 未配置实例 state. Public instances have largely disabled the JSON API (they answer HTML or an anti-bot page), so a preset list or a blind attempt only spends a round-trip and pollutes the fallback note; point it at a self-hosted instance in the settings page
- Web search: a new end-to-end self-check drives the real `ctx.web.search` and reports the active provider, the engine that actually answered, cache hits, and the chain's own fallback note
- Web search: 搜索来源 became two status cards, each showing its real availability (ready / unavailable / unknown) with the reason when unusable — an unmounted upstream provider or a missing DeepSeek key is surfaced before the switch, not after it fails
- Web search manager (new `plugin-websearch`): the hand-written exa / parallel MCP rotation previously living in `~/.dsh/cordis.patch.yml` is now managed from a 设置 → 网络搜索 settings page covering engine order, enablement, keys and fallback strategy. The mechanism is not a new tool but a `ctx.web` search provider (`dsh-app`), so the model still sees the kernel's own `web_search` — schema, citations and result rendering all stay upstream. Five built-in engines (AnySearch, Bing, Parallel, Exa, SearXNG) fall through automatically when a preferred one fails or returns nothing, with a note naming the engine that actually answered; both fixed-order and rotating strategies are supported
- Web search manager: dropped the two DuckDuckGo engines (proxy-only from mainland China and aggressively rate-limited, so they added a guaranteed failure to every chain) and added AnySearch in their place — an anonymous keyless JSON API with structured results, verified reachable directly from the mainland
- Web search manager: engine keys accept literal values or `$ENV:NAME` references and are always masked to `••••••` on read; config lives in `$DSH_HOME/storages/dsh-app-plugin-websearch/config.json` and is written atomically
- Web search manager: the `- id: web` override row must name BOTH `searchProvider` and `fetchProvider` — patch semantics replace the whole config object, so naming only the former re-registers `web-fetch-http` and fails the entire plugin tree on a duplicate entry

## [v0.11.9] - 2026-09-14

### 中文
- 打包修复：套件插件的运行时资源此前从未随运行时产物分发——构建只拷贝了 `package.json` 与 `lib/`，于是 PPT 的模板库与 PDF 的内嵌中文字体在安装包里根本不存在（模板面板打开是空的、中文 PDF 会缺字体）。现在按各插件自己声明的 `files` 契约拷贝资源目录，构建日志逐插件打印所拷贝的条目与体积；同时补齐了从未随包分发的 `cordis.patch.yml`。冒烟检查补上防漏断言：模板数量、每套模板的封面预览、PDF 字体可读，以及直接解包核对资源目录——把资源从产物里删掉后冒烟会红，旧故障形态无法再溜过去
- 会话记忆：收紧写入门槛——单条上限 500→200 字符，超长直接拒绝并要求改写成一行事实；提炼 prompt 增加正反示例（工作日志、协议字段表、逐文件改动清单为反例，协作偏好、无人记录的坑为正例），比纯规则更有效
- 会话记忆：三条写路径（工具保存、后台提炼、策展合并）机械剥离 commit id——只匹配独立的 7-12 位字母数字混合十六进制串，纯数字（计数/时间戳）与目录名后缀不受影响
- 会话记忆：超长对话的提炼摘录从「保头丢尾」改为「保尾 + 短头」——决策、结论与用户纠正几乎总在对话尾部，旧截断恰好丢掉最有价值的部分
- 会话记忆：memory_recall 新增 query 关键词过滤，返回命中行与文件真实条数，过滤视图不再被误当作全量；常驻注入的指引块瘦身约三分之一
- 会话记忆：会话中途的 memory_save 不再压制整段增量——改为记录保存点事件序号，后台提炼只跳过保存点之前的内容，之后的对话照常获得第二意见
- 会话记忆：策展新增超预算收缩——超过 30 条或 6KB 的文件收到带具体数字的强制瘦身指令，非固定条目「存疑即删」；收缩后仍超标的文件保持待策展（下一轮继续），空转一轮则记账防止烧循环，失控长大的文件会被逐步压回可用范围

### English
- Packaging fix: suite plugins' runtime assets were never shipped with the runtime artifact — the build copied only `package.json` and `lib/`, so the PPT template library and the PDF bundled CJK font simply did not exist inside the installer (the template panel opened empty and Chinese PDFs missed their font). Asset directories are now copied from each plugin's own `files` contract, the build log prints every copied entry with its size, and `cordis.patch.yml` — also never shipped before — now travels with the plugin. The smoke suite gained anti-regression assertions: template count, a cover preview for every template, PDF font readability, and a direct unpack check of the runtime artifact; deleting the assets from the artifact makes smoke fail, so the old failure shape can no longer slip through
- Memory: tighter write gates — one entry is capped at 200 chars (was 500) and oversized input is rejected with a request to rewrite it as one lean fact; the distill prompt now carries accepted/rejected examples (work logs, protocol field maps and file-by-file change lists rejected; collaboration preferences and undocumented pitfalls accepted), which beats rules alone
- Memory: commit ids are stripped on every write path (tool save, background distill, curator merge) — only a standalone 7-12 char mixed letter/digit hex run matches, so pure-digit counts, timestamps and directory-slug suffixes pass through
- Memory: the distill excerpt of an oversized delta now keeps the newest tail plus a short head prefix — decisions, outcomes and user corrections live at the END of a delta, exactly what the old head-keep cut dropped
- Memory: memory_recall gains a query keyword filter returning the matched rows and the file's true entry count, so a filtered view is never mistaken for the whole file; the always-injected guidelines block is a third leaner
- Memory: a mid-session memory_save no longer suppresses the whole delta — it records the save point as an event seq, the background pass skips only the pre-save span, and later conversation still gets its second opinion
- Memory: the curator now shrinks over-budget files — beyond 30 entries or 6KB it receives a mandatory shrink directive with the concrete numbers and a "when in doubt, delete" rule for non-pinned rows; a file still over after shrinking stays due (the next sweep continues the diet) while a no-op pass records itself to avoid a burn loop, so grown files converge back to a usable size

## [v0.11.8] - 2026-09-13

### 中文
- 应用内更新支持国内镜像：检查更新与下载安装包优先走 ModelScope 镜像（大陆网络无需代理），失败时自动回退到 GitHub 与既有的加速前缀；即使更新元数据能取到、但安装包下载被墙，也会自动改走镜像完成下载（校验值与 GitHub 同源，完整性不受影响）
- 更新下载单源超时从 10 分钟收敛到 3 分钟（四路候选最坏约 12 分钟而不是 40 分钟），失败时的提示里给出镜像手动下载地址
- 发布镜像通道改用官方 SDK 上传（其提交自带重试与指数退避），并对镜像作业做串行化，修复此前偶发的"平台拒绝提交"；版本索引改为合并式重建并自校验，避免读改写竞态
- 更新相关入口的版本号校验收紧，拒绝可疑路径形式

### English
- In-app updates now use a China-reachable mirror: both the update metadata and the installer download try the ModelScope mirror first and fall back to GitHub and the existing accelerator prefixes; if the metadata resolves but the installer download is blocked, the mirror is still tried last, so the update completes through it (integrity is unchanged because the checksums come from the same release)
- The per-source download timeout drops from 10 minutes to 3 minutes (four candidates now worst-case around 12 minutes instead of 40), and failure dialogs point at the mirror's manual download page
- The release mirror uploads through the official SDK (whose commit step retries with exponential backoff) and the job is serialized, fixing the intermittent platform-side commit rejection; the version index is rebuilt by merging and self-checking instead of read-modify-write
- Version guards on the update entry points are tighter and reject suspicious path forms

## [v0.11.7] - 2026-09-13

### 中文
- 插件市场（新）：侧边栏设置上方的入口改为右侧抽屉（无遮罩、左缘把手收起，不再与窗口按钮打架）；内置两个目录源（含国内可达源），支持中文分类、作者搜索、卡片信息与"仅源码"标注；**按仓库地址识别插件身份**——本地 tgz 或 Git 安装的插件不再被同名包静默覆盖，覆盖必须显式确认；安装遇到 pnpm 构建脚本拦截时可一键"放行并重试"；已安装页显示版本与"有更新"，支持单个与批量更新；首屏改为两段式（已安装列表读本地事实立即显示，联网更新信息异步补上），目录走磁盘缓存与内置离线快照，断网也有内容可浏览
- 办公套件（新，四个格式）：PPT、Word、Excel、PDF 四个模式全部使用本地引擎渲染（不经服务端、离线可用）；输入框下方四个胶囊入口，点击即进入会话级模式并自动在输入框携带对应技能引用；四个模式互斥，切换时即时替换；PPT 提供 30 个模板（含从开源结构版式导入的新几何族）、原生可编辑图表，以及"模板风格/自由创作"两种通道；PDF 可把工作区里的 PDF 读成材料，也能生成带页码的报告
- 办公套件排版规范：四格式共用一套设计标准——中文文档首行缩进 2 字符、两端对齐、标点避头尾；表格统一为极简水平线、数字右对齐且同列小数位一致、千分位、负数括号、比率按百分比、合计行强调、三套可选配色谱；渲染前强制校验（结构、容量、规范），不合格直接拒绝导出并给出逐条修复指引
- 预设与备份（新）：`.dshpreset` 预设包导出/导入（对名称与路径做围栏）；配置备份导出/导入——自动排除凭据文件、扫描密钥内容、按实际解压体积防 zip 炸弹、恢复失败自动还原
- 更新与恢复（新）：可"跳过此版本"，可回滚到上一版本；新增安全模式（托盘一键进入，只加载官方内核，用于排查插件问题）；启动失败时按类别给出诊断（插件树冲突／端口占用／模块缺失）并可一键转入安全模式
- 发布与构建：新增 ModelScope 镜像通道（正式发布后自动执行，失败不阻塞主发布，结果写入 CI 摘要；修复了上传凭据外泄，以及一处导致该通道从未真正跑通的缺陷）；新增内核升级前的插件兼容性 dry-run（`npm run check:plugins`）；修复运行时构建的包脚本白名单，以及探针脚本在含空格路径下的问题

### English
- Plugin market (new): the entry above Settings opens a right-edge drawer (no scrim, a handle on its left edge to collapse it, no overlap with the native window buttons); two built-in catalog sources (including one reachable from mainland China), with Chinese categories, author search, card details and a "source-only" marker; **plugin identity is now the repository address** — a locally installed tgz or Git plugin is never silently replaced by a same-named package, and replacing it requires an explicit confirmation; blocked pnpm build scripts can be approved and retried in one click; the installed tab shows versions and available updates, with single and batch updates; the first paint is two-phase (the installed list renders immediately from local facts, update information follows asynchronously) and the catalog is served from a disk cache plus a bundled offline snapshot, so it stays browsable without network
- Office suite (new, four formats): PPT, Word, Excel and PDF all render through local engines (no server round-trip, usable offline); four capsules below the composer enter a session-scoped mode and seed the matching skill reference into the input; the four modes are mutually exclusive and switch instantly; PPT ships 30 templates (including a new geometry family imported from open-source structural layouts), native editable charts, and both a template-styled and a free-form authoring channel; PDF can read workspace PDFs as material and produce paginated reports
- Office suite typography: one shared design standard across the four formats — Chinese documents get a 2-character first-line indent, justified paragraphs and forbidden line-break punctuation rules; tables use minimal horizontal rules, right-aligned numbers with consistent decimals per column, thousands separators, parenthesised negatives, percentages for ratio columns, emphasised total rows and three selectable palettes; rendering is gated on validation (structure, capacity, conventions) so a failing project is refused with per-item repair guidance
- Presets and backup (new): `.dshpreset` export/import with name and path fencing; configuration backup export/import that excludes credential files, scans for secret content, verifies actual inflated size against zip bombs, and rolls back a failed restore
- Updates and recovery (new): skip a version, roll back to the previous one; a Safe Mode (one tray click, official kernel only) for diagnosing plugin problems; startup failures now classify into plugin-tree conflicts, port conflicts and missing modules, with a one-click switch into Safe Mode
- Release and build: a new ModelScope mirror channel (runs after the release is published, never blocks the main release, and reports into the CI summary; fixed a credential leak on upload and a defect that had prevented the channel from ever completing); a pre-upgrade plugin compatibility dry-run (`npm run check:plugins`); fixed the runtime build's package-script allowlist and probe scripts on paths containing spaces

## [v0.11.6] - 2026-09-11

### 中文
- 修复窗口空闲时空烧约 10% CPU：标题栏取色同步靠一个「颜色不变就不 resolve」的 Promise 让同步循环安静阻塞，但页面脚本里还留了一条"颜色已知就直接 resolve"的短路，于是每次调用都立刻返回，主进程与渲染进程之间每秒来回 5000–8000 次 `executeJavaScript`——窗口开着什么都不做也要占约 4% 主进程 + 5% 渲染进程（GPU 反而是 0，正是 IPC 空转而非绘制开销的破绽），风扇和续航都跟着受影响；去掉短路后回到 0%

### English
- Fixed the ~10% CPU burnt while the window sits idle: the title-bar colour sync parks its loop on a promise that resolves only when the colour changes, but the page script also short-circuited once a colour was already known — so every call returned at once and the main process ping-ponged `executeJavaScript` with the renderer 5000-8000 times a second. An idle window cost ~4% of the main process and ~5% of the renderer (with the GPU flat at 0, the giveaway that this was IPC spin and not painting), and the fan and battery life followed. Removing the short-circuit brings it back to 0%

## [v0.11.5] - 2026-09-11

### 中文
- 会话记忆：后台提炼的空转与漏跑一起修——主 agent 在本轮已主动写过记忆时直接让位，新增内容不足 4000 字符时不再调用模型（最近 16 次调用里 7 次返回 0 条，空耗 2.4 万 tokens）；静默窗口内重复触发改为重排定时器，不再吞掉那一段内容
- 会话记忆：设置页的单条删除也要确认了，弹窗把该条原文引回来（超长截断），标题区分「删除该条记忆」与「删除已固定的条目」——此前只有"清空全局"和"删项目"有确认，逐条删除点一下就没了，而全局列表里放着的正是你亲手固定过的条目
- 会话记忆：修复注入预算下固定条目被整条丢弃——超预算的 pin 现在截断注入，一个长 pin 不再独吞预算、把它后面的 pin 全饿死
- 会话记忆：写入范围不再由模型决定——提炼 prompt 与 JSON 契约都不再提供 scope 字段，只按会话工作目录判定，唯一能写项目记忆的后台通道再也不会被内容诱导去写全局文件
- 会话记忆：提炼读到的既有记忆封顶 12000 字符（取最新），超长文件不再把 prompt 撑爆
- 会话记忆：策展（curator）不得再动固定的条目——引用 pinned 行的编辑一律拒绝
- 会话记忆：后台直连调用加 180 秒超时（与调用方取消区分开）；模型把引用的原文排在结论 JSON 前面时也能正确取出结论
- 会话记忆：精确匹配改为 Unicode 感知——纯假名、西里尔文、带音标拉丁文的条目此前会被规范化成空串，导致删除与去重误伤
- 会话记忆：设置页文案澄清全局与项目各自的写入来源（全局只能由 AI 主动保存或手写，项目由后台提炼补记）

### English
- Memory: the background distiller's wasted runs and missed runs are fixed together — it stands down when the agent already saved this turn, and it never calls the model when a session's new content is under 4000 characters (7 of the last 16 runs returned 0 entries, ~24k tokens burnt); a trigger landing inside the quiet window is rescheduled instead of swallowed, so that content no longer waits for a later window
- Memory: single-row deletes in the settings page confirm too now, through the same dialog that quotes the row back (truncated when long), with the heading separating "delete this row" from "delete a pinned row" — previously only clearing the global file and deleting a whole project asked, while one click dropped a row for good, and the global list is exactly where the rows you pinned by hand live
- Memory: fixed pinned rows being dropped outright once the injection budget ran out — an over-budget pin is clipped into the budget instead, so one long pin can no longer swallow the budget and starve the pins behind it
- Memory: the write scope is no longer the model's choice — neither the distill prompt nor its JSON contract offers a scope field any more; it follows the session's working directory, so the one background channel that writes project memory can no longer be talked into writing the global file
- Memory: the existing memory a distill reads is capped at 12000 characters (newest first), so an oversized file can no longer blow up the prompt
- Memory: the curator may no longer touch a pinned row — any edit citing one is rejected
- Memory: the background direct call now times out at 180s (kept distinct from a caller abort), and a conclusion still parses when the model puts a quoted excerpt ahead of its JSON
- Memory: exact matching is Unicode-aware — kana-only, Cyrillic and accented-Latin rows used to normalize to an empty string, which made deletion and dedupe hit the wrong entries
- Memory: settings copy spells out where each store is written from (the global file only via the agent's own saves or by hand, project files via the background distill)

## [v0.11.4] - 2026-09-10

### 中文
- 修复 Windows 上内核激活后 `current.json` 写不完整：写入器的目录 fsync 在 Windows 必然失败（EPERM）且会向上抛出，而抛点在 rename 之后——文件已更新、函数却报失败，导致激活后写入的字段（已采纳标识 `bundledStamp` 等）从未落盘，于是每次启动都重新解压一次内核、`cleanup` 还会删掉刚激活的目录；目录 fsync 改为尽力而为
- 记忆策展（curator）改为直连模型调用：此前它仍起只读子代理，而那个子代理没有任何工具（`toolFilter: allow []`），等于为一次 JSON 回答付整套会话生命周期的钱，单次 7k–47k tokens；现与提炼共用直连通道，成本降一个数量级，宿主侧校验（逐字引用、去重、编辑上限）完全不变
- 记忆插件彻底移除子代理通道：提炼的 `distillBackend` 开关、`ctx.subagents` 依赖与 `@deepseek-ai/dsh-subagent` 声明一并删除——少依赖一个内核 API 就少一处「类型全绿、运行时炸」的漂移面
- 策展规则新增「删除工作日志式条目」：只报告"这次做了什么"的条目（完成清单、逐文件改动清单、任务摘要）会被清掉，而不是越积越多
- 策展开始记入 LLM 审计（来源 `curate`），设置页终于能看到它的开销

### English
- Fixed `current.json` being written incompletely on Windows: the writer's directory fsync always fails there (EPERM) and throws, and it throws AFTER the rename — so the file was updated while the call reported failure, and every field written after that point (the adopted-bundle `bundledStamp` among them) never landed. The result was a full runtime re-extraction on every start and a `cleanup` that deleted the directory it had just activated. The directory fsync is best effort now
- The memory curator now calls the model directly. It was the last background path spawning a read-only subagent, and that child declared no tools at all (`toolFilter: allow []`) — a whole session lifecycle paid for one JSON answer, 7k–47k tokens per run. It shares the distiller's direct channel now, an order of magnitude cheaper, with host-side validation (verbatim citations, dedupe, edit cap) unchanged
- The subagent channel is gone from the memory plugin entirely: the distiller's `distillBackend` switch, the `ctx.subagents` inject and the `@deepseek-ai/dsh-subagent` dependency are removed — one fewer consumed kernel API is one less place for silent type-green/runtime-throw drift
- The curator's rules gained a work-log clause: entries that merely report what a session did (completion lists, file-by-file change lists, task summaries) are deleted instead of accumulating
- Curate runs are audited at last (`source: 'curate'`), so the settings page can show the curator's cost

## [v0.11.3] - 2026-09-10

### 中文
- 修复内核更新后应用内跳转被丢给系统浏览器：窗口的导航守卫在创建时记下服务 origin，而内核更新会重启服务、换到新端口，守卫仍拿旧 origin 把站内链接判成外部链接；现在每次重载窗口前都会刷新
- 修复启动期一次崩溃被计两次：子进程在启动窗口内退出时，rejected 的 `start()` 与 `onExit` 会各驱动一次恢复流程，导致跳过退避重试直接回滚或退出；现在只上报一次
- 首装失败现在会弹出对话框说明原因（此前只有托盘 tooltip，无窗口时用户什么都看不到）；未安装内核时手动「检查内核更新」会直接安装，而不是提示"内核已是最新版本"
- 更新通道不再跨线回退：registry 缺少该通道对应的 dist-tag 时，不再退而取 rc/alpha 版本并当作正式版更新提供
- 修复 Session 导出完成提示重复弹出：下载监听挂在共享 session 上，窗口重建后会叠加，一次下载弹两次（且可能打到已销毁的窗口）
- 内核更新检查改为互斥（定时与手动不再并发探测）；归档接口的围栏失败改为立即返回 403，不再让连接空等

### English
- Fixed in-app navigation being handed to the system browser after a kernel update: the window's navigation guard captured the server origin at creation, but a kernel update restarts the server on a new port and the guard kept the old origin, so in-app links were classified as external; it is now retargeted before every window reload
- Fixed a startup crash being counted twice: when the child exited during startup, both the rejected `start()` and `onExit` drove the recovery path, skipping the backoff retry and jumping straight to rollback or exit; it is reported once now
- A first-run install failure now raises a dialog explaining it (previously only a tray tooltip, invisible with no window); a manual kernel check with nothing installed installs instead of reporting "内核已是最新版本"
- The update channel no longer falls back across lines: a registry lacking the channel's dist-tag no longer substitutes an rc/alpha version and offers it as a stable update
- Fixed duplicate Session-export toasts: the download listener lives on the shared session and stacked when a window was rebuilt, firing twice per download and possibly at a destroyed window
- Kernel update checks are serialized (timer and tray no longer probe concurrently); archive routes answer a fenced request with an immediate 403 instead of holding the connection

## [v0.11.2] - 2026-09-10

### 中文
- 安全：mcp / hooks / memory / swarm / usage 五个插件的设置接口补齐 loopback 围栏——此前只校验 Origin 与 Host 同源，而 DNS rebinding 下两者都指向攻击者域名因而通过；其中 mcp 的「新建服务器」可借这条路径执行任意 stdio 命令
- 内核线不再有两份：跟随哪条线由 `package.json` 的 `@deepseek-ai/dsh*` 依赖决定（`scripts/kernel-line.mjs` 推导 dist-tag 并断言版本满足该依赖），v0.11.1 那种「alpha 内核 + rc 代码 + CI 全绿」的错配从本版起会直接构建失败
- 复用已发布的内核产物更严格：`runtime-<版本>` 只有在 6 个平台齐全且套件版本与当前树一致时才复用，套件有变必重建
- 内核采纳改按身份判断：`current.json` 记录已采纳的 bundled 运行时标识，不再把用户在线更新过的内核降级回内置版本
- 修复内核安装成功后误报「安装失败」并触发联网重装：解压完成后清理 staging 失败（Windows 文件锁）会把已成功的激活当成失败上报；现清理改为尽力而为，失败时先重读磁盘状态再决定
- 内核日志落盘到 `<logs>/dsh-kernel.log`：此前只走 stdout，在打包后的 Windows 应用里不可见，这类问题完全无法取证
- 修复发版流水线在「复用已发布内核」时产出空 release：app 任务缺少 `!cancelled()`，runtime 被跳过时 GitHub 会连带跳过全部 app 任务

### English
- Security: the settings APIs of mcp / hooks / memory / swarm / usage now require a loopback Host — they compared Origin against Host only, which DNS rebinding satisfies because both carry the attacker's domain; mcp's "create server" could execute an arbitrary stdio command through that path
- The kernel line no longer exists in two copies: which line a build follows comes from the `@deepseek-ai/dsh*` dependencies in `package.json` (`scripts/kernel-line.mjs` derives the dist-tag and asserts the version satisfies them), so the v0.11.1 mismatch of an alpha kernel beside rc code — with CI green — now fails the build outright
- Reuse of a published runtime is stricter: `runtime-<version>` is reused only when all six cells are present AND that release's suite version matches this tree's; a suite change always rebuilds
- Adopting the bundled kernel is now identity-based: `current.json` records which bundle was adopted, so a kernel the user updated online is never downgraded back to the installer's
- Fixed a successful kernel install being reported as "安装失败" and followed by a pointless network reinstall: a staging-cleanup failure after activation (a Windows file lock) surfaced as an install failure; cleanup is now best effort and the first-run path re-reads the on-disk state before deciding
- Kernel diagnostics now land in `<logs>/dsh-kernel.log`; they previously went only to stdout, invisible in a packaged Windows app, which left this class of failure with no evidence at all
- Fixed the release pipeline producing an empty release on the "reuse published kernel" path: the app job lacked `!cancelled()`, so GitHub skipped every app job whenever the runtime matrix was skipped

## [v0.11.1] - 2026-09-10

### 中文
- 会话归档：删除恢复为物理删除——v0.11.0 因上游移除私有 `locate()` 而降级成"只删归档记录"，归档会话删掉又回到列表；现改走 rc 线公开的 `resolveCurrentLog` 真正删除日志目录。同时删除不再移除归档记录：该记录是客户端的可见性栅栏，移除它会立刻广播"取消归档"，而浏览器仍握着旧列表快照，已删除的会话会短暂弹回会话列表（刷新才消失）；保留的记录由面板「清理」回收
- 会话归档：修复迁移前格式的老会话永远删不掉、一直提示"日志已不存在"——上游 `resolveCurrentLog` 只对当前格式的日志作答，旧会话能列出却解析不出路径；现补一条按后端目录布局定位会话目录的回退，并在删除前校验目录名与会话日志文件
- 会话记忆：提炼提示词加入否定清单，不再把工作日志、commit 号、"已完成"汇报、逐文件改动清单写进长期记忆（实测一段混合会话中三条流水账被拒、耐久偏好正常保存）；`memory_save` 直存此前不会触发后台策展，现已接上；修复存量 `- [分类] 日期 日期 内容` 双日期行

### English
- Session archives: deletion is physical again — v0.11.0 had degraded it to dropping the archive record after upstream removed the private `locate()`, so a deleted archive came back to the list; it now uses the rc line's public `resolveCurrentLog` to remove the log directory. Deletion also stops touching the archive set: that set is the client's visibility fence, and removing a record broadcasts "unarchived" while the browser still holds a stale list snapshot, briefly popping the deleted session back into the sidebar until a reload; the kept record is reclaimed by the panel's 清理 action
- Session archives: fixed pre-migration sessions that could never be deleted and always reported "日志已不存在" — upstream `resolveCurrentLog` answers only for logs in the current format, so an old session listed but resolved to no path; /delete now falls back to locating the session directory by the backend's own layout, validating the directory name and the presence of session log files before removing anything
- Memory plugin: the distill prompt gained an explicit NEVER list, keeping work logs, commit ids, "already done" reports and file-by-file change lists out of long-term memory (a mixed transcript had three work-log lines rejected while the durable preference saved); direct `memory_save` calls now fire the background curator; legacy `- [category] date date content` rows are repaired

## [v0.11.0] - 2026-09-10

### 中文
- 内核跟进 dsh 0.1.5-rc.1：依赖全线对齐；归档删除改为逻辑删除（上游移除物理删除 API，记录移除后由上游生命周期回收文件）；用量回填改用 `open/read` 新 API；修复 Linux/macOS 内核 node 路径（`node/bin/node` → `node/node`，否则非 Windows 全新安装无法启动）
- 侧边栏文件管理退役：上游 sidebar 已原生支持文件管理，删除自带文件树（约 650 行）避免冗余；Git 页保留
- 记忆直调修复：子调用丢失 `this` 导致每次提炼抛错（审计 5 连错、0 token），现已绑定并补回归测试；食用审计验证单次提炼约 11k tokens
- 全仓冗余清理与加固（88 文件）：死代码删除、错误 fail-closed、日志脱敏、完整性校验加强、构建脚本收敛；发布流程改用 `needs.runtime.result` 判定产物来源

### English
- Kernel follows dsh 0.1.5-rc.1: all deps aligned; archive deletion is now logical (upstream removed physical deletion APIs — records drop, files reclaimed by upstream lifecycle); usage backfill uses the new `open/read` API; fixed the kernel node path on Linux/macOS (`node/bin/node` → `node/node`, fresh installs otherwise fail to boot)
- Sidebar file manager retired: upstream ships file management natively, so the built-in file tree (~650 lines) is removed; the Git tab stays
- Memory direct-channel fix: the detached stream call lost `this` and every distill threw (5 audit errors, 0 tokens); now bound with a regression test; audit shows ~11k tokens per distill
- Repo-wide redundancy cleanup and hardening (88 files): dead code removal, fail-closed errors, log redaction, stronger integrity checks, converged build scripts; release flow now keys artifact source on `needs.runtime.result`

## [v0.10.0] - 2026-09-10

### 中文
- 记忆插件：后台提炼改走直接模型调用——此前每个静默窗口起一个只读子代理（完整会话生命周期，token 开销大）；现默认一次 `ctx.llm.stream` 直调加宿主侧 JSON 解析，同样的提炼质量、约一个数量级的 token 消耗；保留子代理通道为可配置回退（`distillBackend`）
- 记忆插件：修复提炼/策展合并时条目内容带 `- [分类] 日期` 前缀导致落盘双前缀的问题——宿主侧强制剥离，提示词明确禁止，并一次性清洗存量坏数据
- 记忆插件：后台 LLM 消耗可观测——每次提炼/策展调用记 tokens/耗时/状态到 `llm-audit.json`（新增 `/llm-audit` 路由），设置页「最近提炼」显示通道与 token 消耗
- 模型高级设置页：provider 支持自定义请求头——每个 provider 可配多组 HTTP 请求头（如 OpenCode Go 要求的 `x-opencode-session`），与适配器解析规则一致校验，冲突时提示重载

### English
- Memory plugin: background distill now calls the model directly — each quiet window previously spawned a read-only subagent (full session lifecycle, heavy token cost); now a single `ctx.llm.stream` call plus host-side JSON parsing delivers the same quality at roughly an order of magnitude fewer tokens; the subagent channel stays as a configurable fallback (`distillBackend`)
- Memory plugin: fixed distill/curate merges persisting double-prefixed lines (`- [category] date` echoed into content) — the host strips the prefix, the prompt bans it, and legacy bad rows are repaired once on boot
- Memory plugin: background LLM cost is now observable — every distill/curate call logs tokens/duration/status to `llm-audit.json` (new `/llm-audit` route), and the settings "recent distills" list shows the channel and token spend
- Advanced Models page: per-provider custom request headers — each provider route accepts HTTP header pairs (e.g. the `x-opencode-session` OpenCode Go requires), validated against the same rules as the adapter resolver, with reload prompting on conflict

## [v0.9.9] - 2026-09-09

### 中文
- 修复会话页顶部右侧按钮被窗口控制按钮遮挡：alpha.1 新增的最右侧角落按钮（侧边栏展开）贴着标题栏右边缘，正好压在原生最小化 / 最大化 / 关闭按钮之下，文件管理图标与相邻工具按钮点不到；现将角落按钮整体左移让出控制条，同行工具按钮随之让位，空出的区域仍可拖动窗口

### English
- Fixed session-page top-right buttons hidden under the window controls: the far-right corner button added in alpha.1 (sidebar expand) sits flush against the header edge, right beneath the native minimize / maximize / close buttons, leaving the file-manager icon and neighboring utility buttons unclickable; the corner is now shifted left of the control strip with the row's utilities following, and the vacated zone stays draggable

## [v0.9.8] - 2026-09-09

### 中文
- 修复卡在损坏 alpha.1 内核的用户无法自动恢复：v0.9.7 内置的是 rc.1 内核，启动漂移检查不处理版本回退，已装坏版 alpha.1 的用户收不到修复；本版内置完整的 alpha.1 内核（10 个套件插件齐全），启动时自动重新激活，无需手动删除内核目录
- 修复打包脚本遗漏 MCP 管理器与 Hooks 桥（上一版代码已修，本版起实际生效）：运行时产物现包含全部 10 个套件插件；五处插件名单已锁定同步
- 打包通道跟随 alpha 线（0.1.5-alpha.1），未来发版自动打包最新 alpha 内核

### English
- Fixed users stuck on the broken alpha.1 kernel never auto-recovering: v0.9.7 bundled an rc.1 kernel and the boot drift check does not handle version downgrades, so users already on the broken alpha.1 got no fix; this version bundles the complete alpha.1 kernel (all ten suite plugins) and re-activates it automatically on boot, no manual kernel-directory deletion needed
- Fixed the packaging script omitting the MCP manager and hooks bridge (code fixed in the previous version, effective from this one): runtime artifacts now contain all ten suite plugins; the five plugin-list sites are pinned in sync
- Packaging channel follows the alpha line (0.1.5-alpha.1); future releases automatically bundle the newest alpha kernel

## [v0.9.7] - 2026-09-09

### 中文
- 修复设置页自有插件项全部消失：打包脚本的插件名单漏掉了新增的 MCP 管理器与 Hooks 桥，overlay 引用了运行时里不存在的包，插件组合失败后所有套件页面（含侧边栏文件/Git 视图）静默缺失；名单已补齐并与 overlay、桌面壳、冒烟探针、CI 预构建五处锁定同步。已在坏内核上的用户更新到本版后会自动重新激活完整内核，无需手动操作

### English
- Fixed all suite plugin sections disappearing from settings: the packaging script's plugin list missed the newly added MCP manager and hooks bridge while the loader overlay already inserted them, so plugin composition failed and every suite page (including the sidebar file/Git views) silently went missing; the list is now complete and pinned in sync across the five list sites (build script, overlay, desktop shell, smoke probe, CI pre-build loop). Users already on the broken kernel will automatically re-activate the complete kernel after updating to this version, no manual steps needed

## [v0.9.6] - 2026-09-09

### 中文
- 内核更新支持多线自选：检查更新时同时查询正式版 / 候选版 / 测试版三条线，有新版本的线各自成为一个可安装选项（如 rc 用户看到更新的 alpha），后台常驻卡片与托盘手动检查弹窗都可逐线选择；每个选项发布前都经过安装包可用性探测，不会给出装不了的选项
- 新增 MCP 服务器管理器：设置页可直接添加、管理 MCP 服务器（表单 / JSON 双模式编辑、批量 JSON 导入、显示名自动生成），服务器启用后动态挂载、工具数量实时可见
- 新增外部 Hooks 桥：设置页可管理 Claude Code / Codex 兼容的 hooks.json 桥接，也支持免配置文件、手写规则的 DSH 原生格式（工具执行前拦截、执行后阻断反馈、智能体步骤前阻断或注入上下文、会话开始时注入）；确认框统一走应用内弹窗样式
- 新增会话提醒：通过套件 overlay 启用上游日程服务，会话内可创建定时提醒，到期自动跟进一条消息
- 新增归档会话全文搜索：设置页搜索框按关键词检索历史会话（标题 / 时间 / 工作目录 / 内容摘要），无结果时给出明确提示
- 修复长期运行后应用白屏：dsh 每次启动服务生成新的随机认证 Cookie，Electron 持久会话不断累积，Cookie 头超过 16KB 上限后服务端返回 431——现每次加载窗口前清理过期认证 Cookie，用户已确认白屏消失

### English
- Kernel updates now offer every line for the user to pick: each check queries the stable / beta / alpha lines together, and any line carrying something newer becomes its own installable option (e.g. an rc user sees a newer alpha); both the persistent background card and the manual tray-check dialog list per-line choices. Every option passes an artifact-availability probe first, so uninstallable options are never shown
- New MCP server manager: add and manage MCP servers from settings (form / JSON dual-mode editing, bulk JSON import, auto-generated display names); enabled servers mount dynamically with live tool counts
- New external hooks bridge: manage Claude Code / Codex compatible hooks.json bridges from settings, plus a DSH-native rule format with no config file required (pre-execution deny, post-execution block with feedback, pre-step block or context injection, session-start injection); confirmations use the in-app dialog style throughout
- New session reminders: the upstream schedule service is enabled through the suite overlay — create timed reminders inside a session and get an automatic follow-up message when due
- New archived-session full-text search: the settings search box finds past sessions by keyword (title / time / working directory / content snippet) with a clear hint when nothing matches
- Fixed the app white-screening after long use: dsh mints a fresh random auth cookie on every server start and Electron's persistent session accumulated them until the Cookie header exceeded the 16KB limit and the server answered 431 — stale auth cookies are now cleared before each window load, and the fix is user-confirmed

## [v0.9.5] - 2026-09-06

### 中文
- 优化后台记忆策展的触发频率与成本：策展清扫新增 10 分钟冷却窗口（冷却期内的多次触发合并为一次尾延清扫），并新增按文件内容 hash 的变更检测——自上次策展完成后没有任何写入的记忆文件直接跳过。此前活跃会话每 60 秒提炼落库一次就会把所有达标项目库全量重扫一遍，未变化的文件每轮白耗约 1.7 万 token
- 修正 README 中蒸馏静默时长的文档漂移（写的是 5 分钟，实际 60 秒）

### English
- Optimized background memory curation frequency and cost: sweeps now respect a 10-minute cooldown (requests inside the window coalesce into one trailing sweep) and a per-file content-hash change check — memory files untouched since their last completed pass are skipped entirely. Previously an active session saving entries every 60-second quiet window re-ran full curation over every above-threshold project file, burning ~17K tokens per unchanged file each round
- Fixed a README drift on the distill quiet window (said 5 minutes, actually 60 seconds)

## [v0.9.4] - 2026-09-06

### 中文
- 修复 swarm 并行批次全员误报失败：编排器在子代理结算后读取会话统计（失败详情、token 用量）时访问了未声明的 `agents` 服务，内核依赖注入抛 `cannot get property "agents" without inject`，把每个实际已完成的子代理都记为失败——成果本身保留在子会话中未丢失；已补服务声明，并把该统计读取改为降级安全（读取失败只损失统计与失败详情，不再影响结算结果）
- 后台记忆维护子代理（提炼/策展）标签统一加 `memory-maint:` 前缀：策展器会清扫所有项目的记忆库、与触发会话所属项目无关，前缀避免这类代理被误认为当前会话自身的工作

### English
- Fixed swarm batches reporting every item as failed: after children settled, the orchestrator read session metrics (failure detail, token usage) through the undeclared `agents` service, so the kernel DI threw `cannot get property "agents" without inject` and marked every actually-completed child as failed — the completed work itself stayed intact in the child sessions; the service is now declared, and the metrics read degrades safely (a failed read only loses metrics and failure detail, never the outcome)
- Background memory maintenance subagents (distiller/curator) now carry a unified `memory-maint:` label prefix: the curator sweeps every project's memory file regardless of which session triggered it, and the prefix keeps these agents from being mistaken for the current session's own work

## [v0.9.3] - 2026-09-06

### 中文
- 修复 Windows 应用更新点击「立即安装」后安装向导不出现：v0.9.1 移除 cmd 包装时保留了 windowsHide 标志，该标志会被 Windows 应用到 GUI 进程的首个窗口——安装进程在后台隐身运行，用户看不到任何界面；已移除该标志，并为安装进程启动失败补充日志

### English
- Fixed the Windows update flow showing no installer wizard after clicking "Install now": v0.9.1 dropped the cmd wrapper but kept the windowsHide flag, which Windows applies to a GUI process's first window — the installer ran invisibly in the background and the user saw nothing; the flag is removed and a spawn-failure log line was added

## [v0.9.2] - 2026-09-05

### 中文
- 修复后台记忆提炼与策展器静默失效：dsh 0.1.2-alpha.4 删除了 `Session.events` 读取器（改为 `snapshotEvents()`），提炼器读取旧属性拿到 undefined 后抛错、被 fail-soft 静默吞掉——自升级 alpha.4 起后台提炼从未真正运行（主动记忆 memory_save 不受影响）；改用 `snapshotEvents()` 后已实测恢复（含提炼活动记录的会话短 id 显示修复）
- 修复 swarm 子代理的失败诊断与 token 统计失效：同一根因导致失败原因读取静默降级、续跑 watermark 计算抛错
- 修复归档会话删除被全部拦截：同一根因导致「进行中」判定恒真，所有归档会话被误判为不可删除

### English
- Fixed the background memory distiller and curator silently never running: dsh 0.1.2-alpha.4 removed the `Session.events` getter in favor of `snapshotEvents()`, so the distiller read `undefined`, threw, and had the failure swallowed by its fail-soft path — no background distill ran since the alpha.4 upgrade (proactive `memory_save` was unaffected); it now reads via `snapshotEvents()` and is verified running end-to-end (the distill activity's short session id fix included)
- Fixed swarm child failure diagnostics and token accounting: the same root cause silently degraded failure-reason reads and threw on resume-watermark computation
- Fixed archived sessions being undeletable: the same root cause made the mid-turn check always true, fencing every archived session from deletion

## [v0.9.1] - 2026-09-05

### 中文
- 修复：Windows 应用更新点击「立即安装」时不再闪烁黑色终端窗口——安装向导改为直接启动（此前经 cmd.exe 包装，detached 控制台窗口无法完全隐藏）；安装结果改为下次启动时按版本号确认，取消或失败会提示重试，安装包残留自动清理

### English
- Fix: clicking "Install now" for a Windows app update no longer flashes a console window — the installer wizard is spawned directly (the detached cmd.exe wrapper could not be fully hidden); install completion is now confirmed by version comparison on the next boot, with a retry prompt on cancel/failure and automatic cleanup of the leftover installer

## [v0.9.0] - 2026-09-05

### 中文
- 并行子代理（swarm）失败分级：子任务失败按错误码分为传输/内容/结构三类——只有限流、断流、超时等传输类失败会压低批次并发并进入自动重试；任务本身做不到（拒绝、超长）或调用不合法的失败不再拖垮整批吞吐；配额耗尽只降速不空重试，批次全失败时按失败类型给出可执行的下一步建议
- swarm 拆分质量：新增 `shared_context`（公共背景写一次、注入每个子代理）、`dry_run`（只校验并预览每个子代理的完整指令，不真正执行）、拆分质量提示（过短/过粗的子任务随结果返回改进建议）；系统提示补充好/坏拆分范例
- swarm 批次 token 预算：`token_budget` 参数或配置项达到预算后停止启动新子任务（在途任务正常完成），未启动项标记中止并保留 childId 可随时恢复；结果新增每项耗时、失败分类、错误码、token 用量与批次总耗时/总用量
- swarm 自适应调度升级：未显式指定并发时，池子在持续稳定完成后可探测性爬过配置上限（最高 64），探针失败会记住本批次的实际上界不再反复撞墙；显式指定 `max_concurrency` 时严格钉死；出厂默认起始并发 6→8、上限 8→16、启动间隔 2s→1s
- swarm 设置页：设置页新增「并行子代理」区块——启用开关、自适应开关与全部调度参数可视化编辑，保存后下一次调用即时生效（仅启用/禁用需重启）；用户配置独立落盘，不再被应用更新覆盖
- swarm 修复：自动重试此前从未真正等待重试轮次（结算监听会把子代理上一轮的旧结果重复交付），修复后重试正确等待新一轮完成；调度卡片新增耗时、token 用量与失败分类显示

### English
- Swarm failure classification: item failures are classified as transport/content/structural from the child session's error code — only transient transport failures (rate limit, disconnects, timeouts) throttle the batch pool and qualify for auto-retry; task-level refusals or unsound calls no longer drag down the whole batch's throughput; quota exhaustion throttles without pointless retries, and a fully failed batch now suggests the actionable next step per failure class
- Swarm split quality: new `shared_context` (write shared background once, injected into every child), `dry_run` (validate and preview each child's full prompt without running anything), and split-quality hints (stub or vague items return improvement suggestions with the result); the system prompt gains good/bad split examples
- Swarm batch token budget: once the `token_budget` argument or config value is spent, the batch stops launching new work (in-flight children settle normally), and unstarted items report aborted with their childId preserved for later resume; results now carry per-item duration, failure class, error code, token usage, plus batch totals
- Swarm adaptive scheduling upgrade: unpinned batches may probe past the configured concurrency ceiling (up to 64) on sustained clean completions, and a probe failure ratchets the exploration bound down so the batch stops rediscovering the same wall; an explicit `max_concurrency` pins the pool strictly; shipped defaults move to 8 initial / 16 ceiling concurrency and a 1s launch stagger
- Swarm settings page: a new 并行子代理 settings section edits the enable toggle, adaptive toggle, and every scheduling knob visually — saved values apply to the next swarm call with no restart (only enable/disable needs one); user configuration persists in its own file, no longer overwritten by app updates
- Swarm fixes: auto-retry never actually waited for the retry epoch (the settlement watcher re-delivered the child's previous terminal result) — retries now correctly await the new epoch; the batch card additionally shows duration, token usage, and failure classes

## [v0.8.1] - 2026-09-03

### 中文
- 会话归档修复：归档管理器在内核 rc 线上不再报"读取归档会话失败"（适配投影缓存 `cachedSnapshot` 必传的 inheritedEventCount 参数），日志完好的归档会话不再被误判为"无日志记录"（兼容 alpha/rc 两代内核 `list()` 的不同返回形状，删除与清理路径同步修复）

### English
- Session archives fix: the archive manager no longer fails with "failed to read archived sessions" on the rc kernel line (adapting to the projection cache `cachedSnapshot`'s required inheritedEventCount argument), and archived sessions with intact logs are no longer misclassified as stale "no-log records" (normalizing the different `list()` entry shapes across the alpha/rc kernel lines; delete and prune paths fixed alike)

## [v0.8.0] - 2026-09-03

### 中文
- 快速文件搜索（plugin-fff）：新增 `fffind` / `ffgrep` / `fff-glob` 三个工具——基于 FFF 原生搜索引擎（Rust C 引擎，平台二进制随内核运行时分发），支持模糊文件/目录路径搜索、文件内容检索与 glob 匹配，性能数倍于常用 glob 实现；索引按会话工作区隔离复用，搜索结果只返回工作区内的相对路径，不越权读取工作区之外
- 插件套件扩展为 8 个插件：plugin-fff 的运行时依赖（FFF 原生绑定）随内核运行时安装，内核/套件更新照常解耦；新增探针脚本 `probe-fff.mjs` 覆盖三个工具的成功路径与错误分支

### English
- Fast file search (plugin-fff): new `fffind` / `ffgrep` / `fff-glob` tools — built on the FFF native search engine (Rust C library, platform binaries shipped with the kernel runtime), covering fuzzy file/directory path search, content grep and glob matching, an order of magnitude faster than typical glob implementations; per-workspace shared indexes, and results are only ever relative paths inside the session's workspace — nothing outside is read
- Plugin suite grows to 8 plugins: plugin-fff's runtime dependency (the FFF native binding) installs with the kernel runtime, keeping kernel/suite updates decoupled as usual; a new probe script `probe-fff.mjs` covers all three tools' happy paths and error branches

## [v0.7.9] - 2026-09-03

### 中文
- 并行子代理（swarm）：新增 `tool_filter` 参数——批量任务可为每个子代理限定工具集（如只读批量仅保留读/搜索工具），批量分析、审阅、查找不再有子代理误写文件的风险；不指定时维持原行为（全工具集），恢复（resume）的子代理沿用其创建时的工具集
- 插件套件工程：7 个插件的 `@deepseek-ai/*` 开发依赖与内核 rc 线对齐，移除四个插件陈旧的独立 node_modules/lockfile（其 alpha.3 双实例导致插件 typecheck 长期报错）；swarm 适配内核 rc.1 的 subagent API（`followup` → `sendMessage`，会话事件读取改为结构化切片）——全部插件 typecheck 与 build 全绿

### English
- Swarm: new `tool_filter` parameter — scope every child's tool set per batch (e.g. keep only read/search tools for read-only batches), so analysis/review/lookup batches no longer risk a child writing files the parent never audits; omitting it keeps the previous full-tool behavior, and resumed children keep the tool set they were created with
- Plugin suite engineering: all 7 plugins' `@deepseek-ai/*` devDependencies are aligned with the kernel rc line, and the four plugins' stale standalone node_modules/lockfiles were removed (their alpha.3 dual instances had kept plugin typecheck red); swarm was migrated to the rc.1 subagent API (`followup` → `sendMessage`, session event log read via a structural slice) — every plugin now typechecks and builds green

## [v0.7.8] - 2026-09-03

### 中文
- 内核升级至 dsh 0.1.2-rc.1：上游 0.1.2 版本线已从 alpha 推进到 rc 阶段（发布在 npm `next` 通道）；CI 打包通道同步从 alpha 切到 beta（next），未来发版自动跟随 rc 线最新版本
- 内核更新检查不再被钉在旧预发布线上：预发布内核（alpha/rc）现在跨 alpha/next/latest 三个通道查询并跟随最高版本，上游换线（如 alpha → rc）后用户能自动跟上，不再受困于已停更的旧线；稳定版内核行为不变（仍只跟随正式版通道）

### English
- Kernel upgraded to dsh 0.1.2-rc.1: the upstream 0.1.2 line has moved from alpha to rc (published on the npm `next` tag); the CI packaging channel switches from alpha to beta (next) so future releases automatically follow the newest rc build
- Kernel update checks no longer strand users on a stale prerelease line: prerelease kernels (alpha/rc) now query all three dist-tags (alpha/next/latest) and follow the highest version, so users automatically keep up when upstream moves a line forward (e.g. alpha → rc); stable kernels are unchanged (still follow the formal-release tag only)

## [v0.7.7] - 2026-09-03

### 中文
- 记忆插件（会话记忆）：注入策略升级为「每分类保留最新 + 固定优先」——全局/项目记忆不再整文件尾部截断，五类条目按配额各保其最新 N 条，单类不会挤占其他类别；固定条目在任何预算下都注入
- 记忆插件：新增条目「固定」——设置页固定（📌）的条目始终随会话注入、不受注入预算截断影响；全局与各项目拥有独立固定集；新增条目级删除（精确内容匹配，不误伤仅含相同片段的其他条目）
- 记忆插件：新增后台整理器（curator）——后台提炼保存条目后自动合并近义条目、清理过时条目、修正分类，记忆文件不再单向膨胀；整理提案由只读子代理提出、宿主逐条验证后原子落盘
- 记忆插件：设置页条目列表可折叠——全局默认显示最近 5 条、可展开查看全部；项目记忆可展开逐条明细并逐条固定/删除
- 记忆插件修复：无工作目录的会话也能沉淀全局偏好（此前被直接跳过）；后台提炼去重从「子串误杀」改为内容精确匹配（如已有「用 pnpm 跑 typecheck」不再吞掉「用 pnpm」）；设置页跨源请求由挂起改为 403 明确拒绝；整理器单轮编辑上限在两个阶段都生效
- 记忆插件工程：新增 25 个单测（`npm test`），覆盖注入选择、固定、蒸馏去重与整理器编辑验证；插件套件 README/AGENTS 插件清单与论坛帖记忆描述同步修正

### English
- Memory plugin: injection upgraded to "newest-per-category + pinned-first" — the global/project files are no longer tail-truncated wholesale; each of the five categories keeps its newest quota so one category cannot crowd out another; pinned entries inject under any budget
- Memory plugin: entry pinning — a pinned (📌) entry is always injected, immune to the injection budget; the global file and each project have independent pin sets; plus per-entry delete (exact-content, never hits rows that merely share a phrase)
- Memory plugin: new background curator — after the distiller saves entries, it merges near-duplicates, prunes stale entries and re-categorizes, so a memory file no longer grows monotonically; a read-only subagent proposes edits and the host validates each before an atomic rewrite
- Memory plugin: foldable entry lists in settings — global shows the newest 5 by default with an expand-all toggle; projects expand into per-entry rows with pin/delete
- Memory plugin fixes: sessions without a workspace now distill global preferences too (previously skipped); distill dedupe is exact-content instead of substring ("用 pnpm" no longer gets eaten by a stored "用 pnpm 跑 typecheck"); cross-origin settings requests answer 403 instead of hanging; the curator's per-run edit cap applies in both stages
- Memory plugin engineering: 25 unit tests shipped (`npm test`) covering injection selection, pinning, distill dedupe and curator edit validation; plugin-suite README/AGENTS plugin lists and the forum post's memory description are synced

## [v0.7.6] - 2026-09-02

### 中文
- 升级内置内核至 dsh 0.1.2-alpha.4：shell 依赖、内核运行时与插件套件全部对齐 alpha 通道最新版（内核更新与 shell 更新保持解耦，alpha.4 运行时产物随本版本重新构建发布）
- 记忆插件（会话记忆）：后台提炼静默窗口统一为 1 分钟——代码早已生效，设置页 3 处「5 分钟」文案此前未同步，本次对齐（开关提示、副文案、最近提炼说明）
- 记忆插件：设置页「最近提炼」记录改为折叠展示——默认显示最近 5 条，超出显示「查看全部（N 条）」可一键展开/收起
- 记忆插件：修复「最近提炼」记录中来源会话全部显示为「session-」的问题——短 id 此前截取的是会话 ID 的词缀而非 UUID 段，现显示真实 UUID 前 8 位（如 49ce2455），跨记录可区分；后台提炼子代理的工作流标签同步修复

### English
- Upgraded the bundled kernel to dsh 0.1.2-alpha.4: the shell deps, kernel runtime and the plugin suite now all align with the latest alpha channel (kernel updates stay decoupled from shell updates; the alpha.4 runtime artifacts are rebuilt and republished with this release)
- Memory plugin (cross-session memory): the background-distill quiet window is now uniformly 1 minute — the code was already live, but three spots of the settings copy still said "5 minutes" and are now in sync (toggle notice, hint, and the "最近提炼" note)
- Memory plugin: the "最近提炼" (recent distill) list in settings now folds — 5 rows show by default and a "查看全部（N 条）" button expands/collapses beyond that
- Memory plugin: fixed the "最近提炼" rows all showing "session-" as the source session — the short id previously sliced the session-id prefix instead of the UUID segment; rows now show the first 8 hex of the real UUID (e.g. 49ce2455) and are distinguishable; the background-distill subagent's workflow label is fixed the same way

## [v0.7.5] - 2026-09-01

### 中文
- 修复内核重复解压导致的启动卡顿：启动时的内置内核漂移检查用 tarball 哈希比较，而同一版本内核的 tarball 无法跨构建字节复现（文件时间戳/顺序不同）——两次构建的同一版本哈希不同，检查每启动都判定「内容漂移」并重新解压约 1 万个小文件，启动出现分钟的等待与重复「解压完成」。现改为比较语义标识 `(dshVersion, suiteVersion)`（运行时与内置 manifest 均携带，suiteVersion 是 suite 内容的稳定指纹）：同版本直接启动不再解压，suite 真实变化或 dsh 版本升级仍会重新激活

### English
- Fixed the startup stall from repeated kernel extraction: the boot-time bundled drift check compared tarball sha512s, but a packaged runtime tarball is not byte-reproducible across builds (file mtimes/order differ) — two builds of the same version hash differently, so the check judged every boot as content drift and re-extracted ~10k small files, causing minutes of startup and a repeated "解压完成". It now compares the semantic identity `(dshVersion, suiteVersion)` (carried by both the runtime and bundled manifest; suiteVersion is the stable suite-content fingerprint): a same-version install boots without extraction, while a genuinely changed suite or a newer dsh still re-activates

## [v0.7.4] - 2026-09-01

### 中文
- 修复插件设置卡片无法点击：桌面 chrome 的拖拽区规则把官方插件卡头部（header 按钮）也标成了窗口拖动区，真实鼠标点击被原生拖拽吞掉——现在 header 按钮自身退出拖拽区，空白区域仍可拖动窗口
- 插件套件遗留适配修复：模型高级设置页补上 `remote.llm`/`remote.settings` 注入声明（Cordis 拒绝未声明的嵌套服务访问，此前页面报「加载失败」）；热力图格子的原生 title 移除，只保留主题化自定义 tooltip；新会话页鲸鱼背景的 hero 定位匹配 alpha.3 的 DIV 输入框（此前选择器只认 textarea，鲸鱼偏左）
- 关闭窗口改为三次选择弹窗：最小化到托盘 / 退出程序 / 取消——退出不再是静默动作，默认最小化到托盘（Enter），Esc 取消
- 确认与通知弹窗全部主题化：关闭、内核更新可用、应用更新流程、各失败与状态提示统一走注入式弹窗（颜色取自官方 `--dsw-alias-*` 主题令牌，浅色/深色自动适配）；页面不可用（未加载/崩溃）时回退系统原生框，保证任何情况都有消息
- 品牌插件链接加入所有权护栅：`$DSH_HOME/profiles/node_modules/@dsh-app` 下与用户安装的真实包同名时会跳过而非删除，避免误删用户数据

### English
- Fixed the plugin settings cards not opening: the desktop chrome drag-region rule also marked official plugin card headers (button headers) as window drag regions, so real mouse clicks were swallowed by the native drag handling — header buttons now opt out of the drag region while blank header areas still drag the window
- Remaining suite adaptation fixes: the Advanced Models page declares `remote.llm`/`remote.settings` in its inject (Cordis refuses undeclared nested service access, which previously failed the page load); the usage heatmap drops the native title and keeps only the themed custom tooltip; the whale hero layout matches the alpha.3 DIV input bar (the old selector only matched a textarea, leaving the whale off-center)
- Closing the window now prompts a three-way choice: minimize to tray / quit / cancel — quitting is no longer a silent act; the default is minimize to tray (Enter), Esc cancels
- All confirmation and notice dialogs are themed: close, kernel update available, app update flow, and every failure/status notice go through the injected dialog (colors from the official `--dsw-alias-*` theme tokens, light/dark auto-adaptive); when the page is unavailable (not loaded or crashed) it falls back to the native box so a message is always shown
- Suite plugin links now carry an ownership fence: a real package a user installed under `$DSH_HOME/profiles/node_modules/@dsh-app` is skipped rather than deleted instead of being silently removed

## [v0.7.3] - 2026-09-01

### 中文
- 内核升级至 dsh 0.1.2-alpha.3，新增 alpha 内核更新通道（`DSH_APP_CHANNEL=alpha` 解析 npm `alpha` dist-tag）；预发布版本自动按版本类型走对应通道（alpha→alpha，rc→beta）
- 插件套件完整适配 alpha.3：上游移除了 dsh-client-runtime 并重构 client 运行时，7 个插件全部迁移到新的 Cordis Context/ctx.remote/dsh-client-store 体系；模型高级设置页改用官方 joinProviderDirectory 目录（host 模型目录上游已删除，hand-declared 路由整表编辑保持不变）
- 修复服务器健康检查误判：dsh web 以 303 + Set-Cookie + Location 交换会话 cookie，健康轮询此前因无 cookie jar 落到裸 `/` 拿到 401，90 秒超时后误杀健康服务——现在手动完成 token→cookie 交换后再探测
- 移除品牌 minimap：上游官方 turn rail（全历史分页、点击跳转）已覆盖同功能，683 行组件与配套探针脚本一并退役

### English
- Kernel updated to dsh 0.1.2-alpha.3, with a new alpha kernel update channel (`DSH_APP_CHANNEL=alpha` resolves the npm `alpha` dist-tag); prerelease builds now auto-select their matching channel (alpha→alpha, rc→beta)
- The plugin suite is fully adapted to alpha.3: upstream removed dsh-client-runtime and rebuilt the client runtime, so all seven plugins now use the Cordis Context / ctx.remote / dsh-client-store system; the Advanced Models page joins the configurable-provider directory like the official page (the host model catalog was removed upstream; hand-declared route full-table editing is unchanged)
- Fixed the server health check misfiring: dsh web exchanges the session cookie via 303 + Set-Cookie + Location, and the probe (no cookie jar) previously followed the redirect onto the naked `/`, got 401, and killed a healthy server after a 90-second timeout — it now completes the token→cookie exchange before probing
- Retired the brand minimap: the upstream turn rail (full-history paging, click-to-jump) covers the same feature, so the 683-line component and its probe script are removed

## [v0.7.2] - 2026-08-28

### 中文
- 修复 Git 页与文件页的深色主题适配：提交/确认按钮文字不再隐形（近白底白字 → 成对前景令牌）；图谱弹窗、还原确认框、分支菜单及其遮罩、投影统一为中性黑色系（不再泛蓝灰）；diff 增删行、状态提示与文件树选中行颜色随主题令牌自动适配
- 修复链接跳转：`127.0.0.1:<其他端口>`（如本地开发服务器）等非 dsh 服务的链接不再在应用窗口内打开，一律改用系统默认浏览器打开

### English
- Dark-theme fixes for the Git and file views: commit/confirm buttons no longer render invisible text (near-white on near-white → paired foreground token); the graph modal, restore confirm, branch menu, their mask and shadows now use the neutral black palette (no more blue-grey cast); diff add/del lines, status notices and the file-tree selected row follow the theme tokens
- Link handling fix: off-origin links such as `127.0.0.1:<other port>` (e.g. a local dev server) no longer load inside the app window; they open in the system default browser

## [v0.7.1] - 2026-08-28

### 中文
- 修复内核崩溃重启循环：回滚/捆绑重装成功不再重置重启计数——配置类崩溃（如损坏的补丁层）能存活恢复时会反复弹退出提示，现在只有真正就绪的服务会重置计数，恢复动作不再触发循环；捆绑重装每次启动只尝试一次，放弃时对话框指向安装目录的日志文件夹
- 修复高级设置页主按钮在暗色主题下显示为空白块：文字颜色硬编码 `#fff` 与近白背景令牌冲突；改用成对前景令牌 `--dsw-alias-label-primary-foreground`（浅色 #fff / 深色墨色），与原生主按钮同一配方
- 模型高级设置页：声明推理强度自动填充兼容开关（`supportsDeveloperRole` false + `maxTokensField`）——私有网关被误识别为 OpenAI 会把系统提示切到 developer 角色，多数网关以 400 拒绝；填充仅做增量，已有键与用户显式设置均保留

### English
- Fixed the kernel crash restart loop: rollback and bundled reinstall no longer reset the restart counter — a config-driven crash that survives recovery (e.g. a broken patch layer) previously looped forever, re-showing the exit toast every few seconds; only a genuinely ready server resets the counter now, the bundled reinstall runs at most once per app run, and the give-up dialog points at the install-dir logs folder
- Fixed the Advanced Models page primary button rendering as a blank block in the dark theme: the text color was hardcoded `#fff` against a near-white background token; it now uses the paired foreground token `--dsw-alias-label-primary-foreground` (light #fff / dark ink), the same recipe as the native primary button
- Advanced Models page: declaring a reasoning level now auto-fills the compat switches (`supportsDeveloperRole` false + `maxTokensField`) — pi-ai treats an unidentified private gateway as OpenAI itself, switching the system prompt to the developer role, which most gateways reject with a 400; the fill is additive only and never overwrites existing keys or explicit user values

## [v0.7.0] - 2026-08-26

### 中文
- 新增跨会话记忆（plugin-memory）：`memory_save`/`memory_recall`/`memory_forget` 工具 + 系统提示注入全局/项目记忆文件（预算内最新优先）；设置页开关；后台蒸馏器在会话静默 5 分钟后经只读子代理回填要点（进度轨迹、定时器可安全关闭）
- 新增品牌鲸鱼背景：空闲静态帧、悬停时指针散开（指针离开即暂停渲染循环，滚动不卡顿）；主题感知对比度（亮色增强可读性、暗色低透明度水印）；悬停悬浮于输入框上方、活跃时放大并居中于会话列
- 用量余额缓存：5 分钟 TTL + single-flight 并发合并；挂载时静默刷新、点击余额卡强制重查；修复刷新循环卡在加载态的问题
- 归档删除修复：此前打开过的归档会话被误判为活跃而无法删除；删除围栏改为只拦有进行中轮次/start 的会话（与上游分叉边界一致），store 中缺席的会话视为可删除
- 归档管理增强：项目分组可折叠（键盘支持）；过期归档自动清理；通知区改为中性背景 + 错误边框，主题对比度更好
- 侧边栏 Git 面板健壮性：选中文件时列表与滚动位置保持稳定（底部条目不再被压缩）；同步操作解析默认远端、无远端时给出中文提示，pull 无上游时按 git 提示显式 fetch 远端/分支，输出限界、无变更时显示「已是最新」

### English
- New cross-session memory (plugin-memory): `memory_save`/`memory_recall`/`memory_forget` tools plus system-prompt injection of global/per-project memory files (newest first under budgets); settings-page toggles; a background distiller backfills quiet sessions after 5 minutes through a read-only subagent (progress traces, shutdown-safe timers)
- New brand whale background: static frame at idle, hover-only pointer scatter (the render loop parks when the pointer leaves — no scroll jank); theme-aware contrast (light boost for legibility, dark low-alpha watermark); hovers above the composer, active phase enlarges and centers on the conversation column
- Usage balance caching: 5-minute TTL with single-flight coalescing; silent refresh on mount, forced re-query on card click; fixes a refresh loop that stuck in the loading state
- Archive deletion fix: previously-opened archived sessions were judged live and undeletable; the deletion fence now skips only sessions with an open turn/start (the same test the upstream fork boundary uses), and sessions absent from the store are treated as deletable
- Archive manager enhancements: project groups are collapsible (keyboard support); stale archive ids are pruned; notices use a neutral background with an error border for better theme contrast
- Sidebar Git panel robustness: the file list keeps its identity and scroll position on selection (bottom entries no longer squeezed); sync operations resolve a default remote with zh-CN errors when none exists, pull without an upstream fetches remote/branch explicitly like git hints, and bounded output reports 「已是最新」 when idle

## [v0.6.0] - 2026-08-26

### 中文
- 新增 usage 插件：设置页新增余额卡、每日使用热度图与趋势图——统计官方 deepseek providers 的消耗，按闲时/高峰双档计价（CNY）；余额经 host 侧代理查询官方接口，API 密钥不离开主机（走 dsh 凭证服务）
- 新增 archives 插件：会话归档管理——按项目工作目录分组展示已归档的非活跃会话，可折叠面板、两次确认删除并展示跳过原因；兼容归档集后端 locate() 返回未定义的情况
- 内核启动提速与可重现运行包：运行包可重现化（时间戳归一），启动时内容校验一致即跳过重新解压；解压过程按文件计数报告进度；套件内容变化自动落入新版本目录，回滚仍可用
- 设置页头部恢复原生轴线：拖拽带收窄至 20px、标题行本身可拖拽，关闭/打开设置按钮回到原生位置并与导航标题同轴
- usage 导航图标与原生设置图标对齐：齿轮替换为 16 网格柱状图字形（CSS mask），跟随色彩与导航激活态，亮暗主题下均按原生尺寸渲染

### English
- New usage plugin: a balance card, daily heatmap and trend chart in the settings page — usage is metered for official deepseek providers in CNY with idle/peak dual-tier pricing; the balance is fetched through a host-side proxy of the official API and the key never leaves the host (dsh credential store)
- New archives plugin: session archive management — archived non-live sessions are grouped by project cwd with collapsible panels, two-step delete confirm and skip reasons; persistence backends whose locate() returns undefined are tolerated
- Faster kernel boot with reproducible runtime packs: tarballs are reproducible (normalized timestamps), so boot skips re-extraction when the content hash matches; extraction reports file-count progress; suite content changes land in a fresh versioned dir while rollback stays available
- Settings header restored to the native axis: the drag strip narrows to 20px and the header row itself drags, so the close/open-config buttons sit at their native position on the same axis as the nav title
- Usage nav icon aligned with native settings icons: the gear becomes a 16-grid bar-chart glyph via CSS mask, following the current color and nav active state at native size in both light and dark themes

## [v0.5.0] - 2026-08-25

### 中文
- 新增 plugin-swarm：自适应批量子代理编排——独立子任务并行派发给可继续的子代理，自适应并发门控（失败收缩、连续成功增长）、保留会话的逐项自动重试、按子代理标识恢复
- 模型高级设置页与 provider 配置对齐：新增 dsh provider 模型发现与目录感知的模型编辑（保护目录外模型、保留合法 provider 路由组合）；原生设置栏下方预留空间，不再与页面头部重叠
- 模型页新增 provider 重试策略卡片：模式、最大重试、初始/最大延迟、抖动比均可选（留空回落到 dsh 默认值）；跨字段中文校验（含初始延迟 ≤ 最大延迟的隐含规则）；恢复默认即取消该键；摘要行显示生效策略，保存独立于模型列表编辑器，互不覆盖
- 应用更新卡片进度动画修复：同进度阶段的状态更新改为原位补丁（消息 + 进度条宽度），不再重建卡片导致加载图标旋转重启；进度条在确定性/非确定性阶段切换时按需创建/移除；淡出窗口内的新状态会取消待移除；更新器进度回调增加节流
- 对话 minimap 流式期间悬停保持：流式增量替换聊天快照时，悬停状态按跟踪键序列对齐（中心随新序列重映射），不再因流式更新而拆掉悬停预览
- 导出文件完成后对话框自动关闭并提示保存路径；失败时保持打开并说明原因
- dev 模式手动检查应用更新：只读探测更新通道（官方/镜像链）并在对话框报告结论；dev 构建仍禁用安装

### English
- New plugin-swarm: adaptive batch subagent orchestration — independent subtasks fan out to parallel continuable children with an adaptive concurrency gate (shrinks on failure, grows on clean streaks), per-item auto-retry on preserved sessions, and resume by child id
- Advanced Models page now aligns with provider configuration: dsh provider model discovery and catalog-aware model editing (off-catalog models guarded, valid provider route combinations preserved); reserved space below the native settings chrome so the page header no longer overlaps
- Provider retry policy card in the Advanced Models page: mode, max retries, initial/max delay and jitter ratio are all optional (blank fields fall back to the harness defaults); cross-field Chinese validation including the implied initialDelayMs ≤ maxDelayMs rule; revert-to-default unsets the key; the summary line shows the effective policy and saving is independent from the model-list editor so the two never clobber each other
- App update-card progress animation fix: same-phase status updates now patch message and bar width in place instead of rebuilding the card, which restarted the loader icon's rotation; the bar is created/removed on phase changes between determinate and indeterminate; a status arriving inside the fade window cancels the pending removal; the updater progress callback is throttled
- Conversation minimap hover survives streaming: when stream increments replace the chat snapshot, hover is remapped against the tracked-key sequence instead of being torn down
- Export dialog auto-closes on save and toasts the saved path; on failure it stays open with a reason
- On dev builds the manual app-update check now runs a read-only probe through the official/mirror chain and reports the verdict in a dialog (install stays disabled)

## [v0.4.0] - 2026-08-23

### 中文
- Git 页全面增强：会话级仓库隔离（host 按会话反查工作目录，拒绝伪造 session/路径穿越）、index/worktree 混合状态显示（如 MM）、重命名/复制路径、未跟踪文件 diff、全部暂存/取消暂存、大 diff 与大文件列表体量保护、还原文件确认弹窗、请求代际保护（旧响应不覆盖当前会话）、分离头提示、键盘与触摸操作；变化行操作区固定宽度，悬停不再布局抖动
- 文件页 Markdown 预览支持本地图片：相对路径图片（README 徽章等）自动经内置文件接口渲染，不再 404；目录树展开/收缩命中更可靠（三角与整行点击一致）
- 对话 minimap 交互升级：默认全部短线，悬停启用中心放大与邻近渐变（160ms 顺滑缓动），移出恢复；滚动事件逐帧合并、滚动停止后再测量，长会话快速滚动不掉帧；鼠标经过刻度间隙预览不再闪断，悬停期间布局冻结

### English
- Git page overhauls: session-scoped repo isolation (host resolves cwd from the session, rejecting forged sessions/path traversal), split index/worktree states (MM etc.), rename/copy paths, untracked diffs, stage-all / unstage-all, size guards for large diffs and lists, restore confirmation, request-generation guards (stale responses never overwrite the current session), detached-head hint, keyboard and touch support; row action areas are fixed-width so hover no longer jitters layout
- The file page's Markdown preview now renders local images: relative paths (README badges etc.) are served through the built-in file endpoint instead of 404ing; directory expansion/collapse hit areas are reliable (chevron and row clicks agree)
- Conversation minimap interaction upgrade: all short bars by default, hover enables center growth with neighbor taper (160ms smooth easing), release restores; scroll events coalesce per frame and measurement waits for scrolling to settle, so long chats scroll without frame drops; hover preview no longer blinks across tick gaps and layout freezes while hovering

## [v0.3.2] - 2026-08-23

### 中文
- 应用更新改为可视安装向导：下载完成后关闭当前应用并打开安装向导（与首次安装相同），安装进度全程可见；完成后自动启动应用，安装包自动删除

### English
- App updates now run the visible NSIS install wizard: after download the app quits and the same installer flow as a first-time install opens, so progress is fully visible; the app relaunches on completion and the installer file is deleted afterwards

## [v0.3.1] - 2026-08-23

### 中文
- 修复升级安装后品牌插件全部失效的问题：新版本内置运行时内容变化（如新增插件套件）但内核目录同名时会被直接复用，新内容从未生效；现在启动时会检测内置运行时内容变化并自动重新激活（此前内置安装仅首次启动触发）
- 应用静默更新：安装包下载完成后自动删除，不再残留于系统临时目录

### English
- Fixed all brand plugins disappearing after an upgrade: a new bundled runtime whose content changed under the same kernel version was never applied because the same-named kernel dir was reused verbatim; the shell now detects bundled content drift on boot and re-activates it (previously the bundled install ran only on first launch)
- Silent app updates now delete the downloaded installer automatically, no longer leaving it in the system temp directory

## [v0.3.0] - 2026-08-23

### 中文
- 新增会话侧边栏（会话页「文件」「Git」两个原生视图）：文件页浏览工作区目录树并预览文本与图片；Git 页按目录分组展示变更、双行号统一 diff 预览、暂存/还原/提交、仓库文件列表，以及居中 Git 图谱——点击提交查看完整正文与文件统计
- 文件页 Markdown 预览：`.md` 文件按 GFM + HTML 渲染（标题、表格、任务列表、徽章对齐），HTML 经安全过滤（脚本与事件属性剥离）
- 新增模型高级设置页：为 llm-pi-ai 模型提供模型级编辑器与整表管理（推理强度、输入模态、兼容性开关），支持目录外模型的伴生路由迁移，models.dev 数据源表单预填
- models.dev 表单预填增加 gh-proxy 镜像回退：直连失败时自动尝试镜像，国内网络也可加载模型目录
- 对话 minimap 优化：刻度条加高、间距加大，悬停高亮跟随鼠标，仅「对话」页面显示，超长会话自动压缩间距

### English
- New conversation sidebar with two native views: the 文件 page browses the workspace tree and previews text and images; the Git page groups changes by directory, previews unified diffs with dual line numbers, stages/restores/commits, lists tracked files, and shows a centered graph modal — click a commit for its full message and file stat
- Markdown preview in the file page: `.md` files render as GFM + HTML (headings, tables, task lists, badge alignment) with a sanitize pass that strips scripts and event handlers
- New advanced models settings page: model-level editors and whole-list management for llm-pi-ai models (reasoning effort, input modalities, compatibility switches), companion-route migration for off-catalog models, and models.dev feed prefill
- The models.dev prefill now falls back to a gh-proxy mirror when the direct feed is unreachable, so the catalog loads on mainland networks too
- Conversation minimap polish: taller bars with wider spacing, hover highlight follows the cursor, rendered only on the 对话 view, and pitch compresses on long chats

## [v0.2.0] - 2026-08-22

### 中文
- 修复内核更新期间服务重启可能中断下载的问题：升级过程中的清理不再触碰正在写入的下载缓存（staging），更新不会再因「找不到文件」而失败

### English
- Fixed kernel updates being interrupted by a server restart: cleanup no longer touches the in-flight download staging directory, so updates no longer fail with a missing-file error

## [v0.1.9] - 2026-08-21

### 中文
- 内置内核更新至当前最新版 dsh 0.1.1-rc.2，全新安装即激活最新内核，无需再联网更新
- 修复内核在线更新必然失败的问题：运行时产物改挂专属 `runtime-<内核版本>` 发布标签，构建未指定内核版本时自动解析 npm dist-tag，产物与注册表对齐；产物尚未发布时提示「安装包尚未发布」而非报错
- 内核更新与应用更新新增窗口内进度卡片（下载百分比/阶段状态/成功与错误提示），后台自动检查更新不再弹出模态框，改为非打扰式提示
- Windows 应用更新改走镜像链路：检测 latest.yml 按系统架构选包，官方直链优先、gh-proxy.com 镜像回退，sha512 校验后静默安装并退出应用
- 托盘与应用通知中内核更新的后台检查不再打断使用

### English
- Bundled kernel updated to the latest dsh 0.1.1-rc.2: a fresh install activates the newest kernel directly, with no online update needed
- Fixed kernel online updates always failing: runtime artifacts now attach to dedicated `runtime-<kernel-version>` release tags, and an unspecified kernel version resolves the npm dist-tag at build time so artifacts match the registry; when artifacts are not yet published the app shows「安装包尚未发布」instead of an error
- Kernel and app updates now show an in-window progress card (download percentage / phase status / success and error notices); background update checks no longer pop modal dialogs, using a non-intrusive notice instead
- Windows app updates now use a mirror chain: detect latest.yml, pick the installer for the system arch, official URL first with gh-proxy.com mirror fallback, verify sha512, then silently install and quit the app
- Background kernel checks no longer interrupt the user with dialogs

## [v0.1.8] - 2026-08-21

### 中文
- 移除启动时的内核初始化过渡窗口，内核安装/修复改为后台静默执行；内核就绪时启动不再弹窗闪屏，直接进入主界面

### English
- Removed the launch transition window; kernel install/repair now runs silently in the background, so a healthy kernel starts straight into the app with no flashing window

## [v0.1.7] - 2026-08-20

### 中文
- 对话页新增 minimap：会话左侧固定节点导航栏，每条用户消息一个节点，悬停预览、点击跳转，当前阅读位置高亮
- 修复开发模式可能误删内置内核目录的问题，dev 模式不再触碰生产内核安装
- 开发模式不再弹出内核安装过渡窗口，新增 `npm run dev` 跨平台一键启动（自动定位本地 harness 内核源码）
- 内核在线下载源默认指向本仓库，全新安装无需额外配置即可获取内核
- 插件依赖与文档统一对齐 dsh 0.1.0-rc.8

### English
- New conversation minimap: a fixed node rail on the left of the chat view, one node per user/steering/context message, hover preview, click to jump, reading position highlighted
- Fixed dev mode wiping the bundled kernel directory — dev boots no longer touch the production kernel install
- Dev mode no longer shows the kernel-setup transition window; added `npm run dev` cross-platform launcher that auto-locates the local harness checkout
- Online kernel downloads now default to this repo's release artifacts, so fresh installs resolve a kernel without extra env config
- Plugin dependencies and docs aligned to dsh 0.1.0-rc.8

## [v0.1.6] - 2026-08-20

### 中文
- 品牌名称统一为 DSH APP（窗口标题、托盘、安装器与文档）；用户数据目录固定到 DSH APP 并自动迁移旧目录，已安装内核与设置无缝保留
- 启动提速：内核加载期间立即显示启动过渡窗口，感知启动明显更快；精简内核加载路径、健康检查轮询更灵敏
- 发布流程文档化（AGENTS.md §10），新增增量中英双语 release notes 生成器，此后版本说明只展示相对上一版的变更

### English
- Unified the brand to DSH APP everywhere (window, tray, installer, docs); user data directory is pinned to DSH APP with a one-time migration, so existing kernels and settings carry over seamlessly
- Faster perceived startup: a launch transition window now appears while the kernel boots; simplified the kernel load path and made health checks more responsive
- Documented the release workflow (AGENTS.md §10) and added a generator for incremental bilingual release notes — future notes show only what changed since the previous version
