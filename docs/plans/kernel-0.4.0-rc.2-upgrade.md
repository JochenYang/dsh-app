# 内核线 0.4.0-rc.1 → 0.4.0-rc.2：换线执行记录

- Status: done（换线 2027-01-01 提交为 `110ea99`；套件与上游的收敛见 §8；均未发布）
- Plan date: 2027-01-01
- 上游：`dsh-v0.4.0-rc.2`（tag `29eacede`，2026-12-29 18:16 +0800；npm `latest` 与 `next` 同指 0.4.0-rc.2，`alpha` 为 0.4.1-alpha.2）
- 前序：[kernel-0.4.0-rc.1-upgrade.md](kernel-0.4.0-rc.1-upgrade.md)
- 流程判据：[`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)

> **预检**：`npm run check:preflight -- --npm 0.4.0-rc.2`
> → **0 blocker / 0 ADAPT / 12 note**（exit 0）。`declarations` 0 项形状变化、`slots` 12 个注册 / 目标声明 94、
> `overlay` 7 patched / 20 inserted / 目标 bundle 232 行、`services` 21/52 判定（目标声明 30 个服务）、
> `deps` 0 错位、`office-kit` 0.2.5、`peers` 0 新增 / 0 范围无交集、`engines` `^24.22.3 || >=26.13.1` 不变、
> `payload` 6 包 35 文件（`dsh-client-ui-chat` −5 ~10、`dsh-client-locale` −5、`dsh-web` −5、
> `dsh-client-ui-layout` ~4、`dsh-client-ui-sidebar` ~4、`dsh-client-ui-conversation` ~2）。
> 无 blocker，无需裁决。装线后 `--line-policy=exact` → **0 blocker / 12 note**。

## 0 事实基线 `[实测]`

- dist-tags：`{ alpha: 0.4.1-alpha.2, latest: 0.4.0-rc.2, next: 0.4.0-rc.2, stage: 0.0.0-stage.1 }`；本轮跟 `latest`。
- 上游 rc.1 → rc.2：`git diff --shortstat` = **587 files changed, +2868 / −742**。去掉 `package.json`、测试与快照后，
  源码改动只有 27 个文件，集中在 `ui-chat`（6）、`ui-sidebar` / `ui-sidebar-right` / `ui-layout`、
  `ui-conversation`（1 个 CSS）、`web`（1 个 CSS）、`util/file-operations`（1 个 `index.ts`）。
  新指南 1 篇（`v0.4.0-rc.2/new-text-file-permissions`），实现笔记新增 1 篇、更新 1 篇。
- 换线前：`^0.4.0-rc.1`（21 份 manifest，lock 解析 0.4.0-rc.1，54 个 dsh 条目），cordis 4.3.0、schemastery 3.21.0，
  suiteVersion `5c57f5f9`，office-kit 0.2.5。

### 0.1 上游这一版做了什么 `[静态]`（读自 rc.1 → rc.2 源码 diff 与指南）

| # | 包 | 改动 |
|---:|---|---|
| 1 | `util/file-operations` | POSIX 上 `write` / `apply_patch` 新建**文本**文件请求 `0644`（受 umask 限制；`writeBytes` 仍 `0600`），替换保留目标 rwx 位，移动保留源 rwx 位；Windows 不变 |
| 2 | `client/ui-chat` | turn-tail 的分支（fork）门从「closing 之后还有 tool/retry 等未渲染证据」收窄为「`turn/end` 为 `interrupted` 或没有 closing」——更多回合末尾的分支操作可用 |
| 3 | `client/ui-layout`、`ui-sidebar`、`web` | `--dsh-windows-sidebar-width` 从框架根移到**右栏列**；侧栏收起时在文档根打 `data-windows-sidebar-collapsed`，`[data-windows-menu]` 的 84px 起点改由该属性的选择器给出 |
| 4 | `client/ui-conversation` | `--dsh-frame-leading-clearance` 只给标题行使用；`.body`、`.tabs`、`.headerUtilities` 等重置为 `initial` |
| 5 | `client/ui-sidebar-right` | 面板新增 `data-sidebar-right-split`；分栏时两栏与分隔条按整个面板宽度滑动 |

## 1 适配动作

- **零代码改动**。21 份 manifest 的 `@deepseek-ai/dsh*` 规格 `^0.4.0-rc.1` → `^0.4.0-rc.2`（465 处：根 26 + 20 插件），
  `scratch/bump-rc2-line.mjs` 纯文本替换。
- cordis 家族（`~4.3.0` / 精确 `4.3.0`）与 schemastery 不动：预检 `peers` 两项均 0。
- 清根 `node_modules` + `package-lock.json` 重装（11 s），`node scripts/ensure-electron.mjs`；20 个插件逐一
  `rm -rf node_modules package-lock.json` 后 `npm install --legacy-peer-deps`（缓存已热，每个约 2 s）。
  两处版本解析均为 0.4.0-rc.2；根 lock 54 个 dsh 条目同一版本。
- **非内核漂移**（清装按范围重解析的结果，不是本轮的选择）：`electron 44.13.3 → 44.13.4`、
  `get-intrinsic 1.3.0 → 1.3.2`、`https-proxy-agent 7.0.6 → 7.0.7`、`json-schema-traverse 1.0.0 → 1.1.0`，
  新增 `async-function 1.0.0`、`async-generator-function 1.0.0`、`generator-function 2.0.1`。
  electron 的补丁位随锁进 CI 与外壳产物。
- changeset：`changesets/kernel-0.4.0-rc.2.md`（`shell: none`，plugins 为空）。
- 插件版本未抬，suiteVersion 仍 `5c57f5f9`；采纳键随 dshVersion 变为 `0.4.0-rc.2+5c57f5f9`。

## 2 已查未变 / 无需改动（负面证据）

对 §0.1 的五项逐一扫本仓的接触面（`git grep` 覆盖 `src`、`plugins`、`static`、`test`、`scripts`）`[实测]`：

| # | 上游改动 | 本仓接触面 | 判定 |
|---:|---|---|---|
| 1 | 新建文本文件 0644 | `plugins/*/src` 里 `.writeText(` / `.writeBytes(` / `ctx.fs` 0 处；套件的存储全部直接用 Node `fs` 写 `$DSH_HOME/storages/`，`plugin-rewind` 的还原也只走 `node:fs/promises`（3 处 import） | 无关 |
| 2 | turn-tail 分支门 | `plugin-rewind` 只从 `dsh-client-ui-chat/client` 导入类型（`CommandNode`、`CommandRowProps`、`ChatNodeKind`、`ChatNodeViewProps`），包装的是 `user` / `steering` 两个 key 的渲染器，不碰 turn-tail；`MessageIconActions` 的 props 形状未变（diff 只改注释） | 无关 |
| 3 | `--dsh-windows-sidebar-width` 移位、`data-windows-sidebar-collapsed`、`[data-windows-menu]` | 外壳 `src/main/window.ts` 的 `installFrameMetrics` 只写 `data-platform`、`data-windows-titlebar`、`--dsh-windows-titlebar-height`；`DESKTOP_CHROME_CSS` 不读 `--dsh-windows-sidebar-width`，页面没有 `[data-windows-menu]` 宿主 | 无关（上游 Desktop 菜单专属） |
| 4 | `--dsh-frame-leading-clearance` 收窄 | 全仓 0 处引用 | 无关 |
| 5 | `data-sidebar-right-split` | 全仓 0 处引用 `data-sidebar-right-*` | 无关 |

预检各项与门禁：`exports` 0 blocker、`services` 0 缺失、`slots` 12/12、`overlay` 7 个 override 与 20 个 insert 全有目标、
`skill-office` 1/1、`engines` 不变。

## 3 门禁 `[实测 2027-01-01]`（本机 Node 26.13.1；CI 与打包用 24.22.3）

| 门 | 结果 |
|---|---|
| `check:graph` | exit 0（`20 plugins, followed line ^0.4.0-rc.2`） |
| `check:preflight -- --line-policy=exact` | exit 0（**0 blocker / 12 note**） |
| `check:suites:gate` / `check:touchpoints:gate` / `check:primitives` / `check:remote-injects` | 全部 exit 0 |
| `npm run typecheck`（外壳） | exit 0 |
| `npm run build` | exit 0 |
| `check:slots` | exit 0 |
| 20 个插件 build + `scripts/plugin-gates.mjs`（import / type / presence / 第四道）+ 各自 test | **20/20**：build 全 0、gates 全 0（type gate 每个插件都实际检查，`0 of 1 skipped`）、test 全 0。`plugin-ppt` **首跑红 1 条**：`mode routes: an art style …` 的 `finally` 里 `rmSync` 报 `ENOTEMPTY`（断言本体已过，是 Windows 临时目录清理被占用）；同一命令重跑两次均 230/230 |
| `npm test`（根） | 805 项 / 804 过 / 0 失败 / 1 跳过（与 rc.1 持平） |

## 4 真机 `[实测 2027-01-01]`

本机 win32-x64 产物（本机 Node 26.13.1；CI 产物用 24.22.3）：

```
runtime-dist/dsh-runtime-win32-x64-0.4.0-rc.2.tgz      140.8 MB，24969 文件，sha512 252224bb…4c341
runtime-dist/office-payload-win32-x64-0.4.0-rc.2.tgz  74.9 MB, version 0.2.5, engine win32-x64, sha512 fdbc0b15…09c6
runtime/manifest.json: dshVersion 0.4.0-rc.2, suiteVersion 5c57f5f9, channel beta, platform win32/x64
```

| 检查 | 结果 |
|---|---|
| `npm run verify -- --tgz …rc.2.tgz` | **all checks passed**（65 项 ok） |
| `probe-routes.cjs --kernel scratch/rt-rc2/runtime` | **PASS（32 checks）** |
| `probe-workbench.cjs --kernel scratch/rt-rc2/runtime` | **PASS（53 checks）** |
| `probe-launch-folder.mjs --kernel scratch/rt-rc2/runtime` | **PASS（22 checks）** |
| 隔离 `DSH_HOME=scratch/rc2-home` 的 `npm start -- --remote-debugging-port=9222` + `DSH_APP_DEV=1` + `DSH_APP_DEV_KERNEL=scratch/rt-rc2/runtime`（`env -u ELECTRON_RUN_AS_NODE`） | `local kernel: dsh 0.4.0-rc.2+suite 5c57f5f9`、`web transport (host package 0.4.0-rc.2)`、`dsh host ready (web transport)`；启动日志无 `plugin tree failed` / `slot entry crashed` / `ERR_*` / `Cannot find module` / `patch: entry … not found`；CDP 读数（`scratch/rc2-gates/dev-health.log`）：`dsh-app://app/index.html`，根节点 1 个子节点，`data-slot-error` 0，侧栏（工作台 / 插件 / 代码图谱 / 自动化任务 / 插件市场）与办公胶囊（PPT / PDF）在 |

日志落盘：`scratch/rc2-gates/`（`preflight-0.4.0-rc.2.log`、`reinstall-summary.log`、`g-*.log`、`pg-*-*.log`、
`plugin-gates-summary.log`、`build-runtime.log`、`verify-tgz.log`、`probe-*.log`、`dev-boot.log`、`dev-health.log`）。

一个踩过的坑：`probe-launch-folder.mjs` 要用 **node** 跑（`commands.md` 的探针表里它没有 `electron` 标注）。
用 `electron` 跑时 22 项照样打印 PASS，但脚本只设 `process.exitCode`，Electron 主进程不会自己退出，命令会一直挂着。

## 5 发布影响

- 采纳键 `0.4.0-rc.2+5c57f5f9`；本轮无插件抬版本，也没有套件代码改动。
- 用户可见的都来自上游（§0.1）：macOS/Linux 上模型新建的文本文件对同机其他用户可读（umask 022 下）、
  更多回合末尾可用分支、macOS 侧栏收起时对话正文不再多出窗口控件留白、右栏分栏收起动画修正。

## 6 已知未做 / 风险

- **`plugin-ppt` 测试清理偶发**：`plugins/plugin-ppt/tests/mode.test.ts` 的 `done()` / `finally` 用
  `rmSync(dir, { recursive: true, force: true })`，不带 `maxRetries`；Windows 上目录被占用（杀软/索引）时报
  `ENOTEMPTY`。插件测试里同样的调用有 111 处 / 48 个文件 / 9 个插件（`plugin-ppt` 48、`plugin-pdf` 15、
  `plugin-codegraph` 14、`plugin-market` 14、`plugin-mcp` 7、`plugin-presets` 7、`plugin-todo` 3、`plugin-hooks` 2、
  `plugin-websearch` 1），都没带重试。
  与内核线无关，本轮未改（只改一处不一致、全改超出换线范围）；建议在 `plugins/test-lib.mjs` 加一个带
  `maxRetries` 的共享清理函数后统一替换。
- macOS / Linux 端到端未真机验证（本机只有 win32-x64 产物）；0644 的权限行为只在 POSIX 生效，本机无法观察。

## 7 套件与上游的重合面复核 `[静态]`（上游 rc.2 检出）

本轮另做了一次「上游已有、套件也做」的盘点，供产品裁决是否收敛套件。判据：上游包是否在默认组合
（`dsh-base` 109 行 + `dsh-web-app` 148 行 + 其 standard / ptc preset）里；不在默认组合的在「状态」列注明。
0.2.1 那轮的收敛（模型页收窄、doc/sheet 退场、市场保留）见
[`../archive/kernel-line/kernel-0.2.1-rc.1-upgrade.md`](../archive/kernel-line/kernel-0.2.1-rc.1-upgrade.md) §2、§7。

### 7.1 核心功能重合

| 套件面 | 上游等价 | 上游状态 | 我们仍独有 |
|---|---|---|---|
| `plugin-mcp` 整个插件（`mcp-manager.config.servers` 之上的设置页 CRUD + 旧 `servers.json` 一次性导入） | `dsh-client-ui-connectors`：自定义 MCP 增删改测、从其他编码工具导入、OAuth 账号 | 随安装发行，**默认关**（实验性插件里一键开）；自定义服务器是 profile 的 MCP 行 | 旧导入；上游多出测试 / 导入 / OAuth |
| `plugin-pdf` 的 `office_to_pdf` | `dsh-tool-document` 的 `document_convert`：Word / Excel / PowerPoint → pdf 等，同一 `ctx.officeKit` 引擎 | **默认开**（web-app 的 standard / ptc preset 挂载，加载 `office` 技能后可用） | 我们直接写到目标路径；上游返回临时文件让模型用 shell 复制 |
| `plugin-websearch` 的「切换搜索来源」 | `dsh-client-ui-settings-web-search`：插件页的搜索 / 获取提供方下拉框，列出插件注册的提供方 | **默认开**（0.2.2-alpha.2 起） | 引擎链排序、每引擎多密钥轮换、链路回退 |
| `plugin-market` | 插件页（安装 / 启停 / 卸载 / 升级、按包名安装；HMR 下 `already-installed` 拒绝同名）+ 可选 Discover（`plugin-market-bundle`：浏览索引、`plugin_market` 工具） | 插件页**默认开**；Discover 默认关 | 技能目录浏览与 `market_search`、一次性安装令牌、Git / 本地副本拒绝规则。[边界文档](plugin-market-boundary.md)的三条退役判据里，「能装技能（按包名）」与「拒绝同名替换（HMR 下）」上游现已满足，只剩「一次性意图」 |
| `plugin-client-ui` 模型高级设置的「手动增删模型行」 | Models 设置页：提供商增删改、编辑模型列表、自定义 pi-ai 路由、凭据 | **默认开** | `modelOverrides`、compat 开关、推理等级 + compat 自动填充、models.dev 导入、端点探测（上游页 0 处） |

### 7.2 部分重合（同一需求的两条路径）

| 套件面 | 上游等价 | 上游状态 | 差异 |
|---|---|---|---|
| `plugin-todo` 的截止 / 重复提醒 | `schedule` + `ui-schedule` + `tool-schedule`：自动化任务页，RFC 5545 重复任务投递到会话 | 默认开 | 上游把提醒作为 follow-up 消息投进会话；我们是任务看板 + 界面通知 + 系统通知 |
| `plugin-todo` 的四个工具 | `tool-todo`（`todo_write`，会话内待办） | 默认开 | 目的不同，但模型同时看到两套待办工具 |
| `plugin-rewind` 的 `conversationOnly` | 会话 fork（消息行分支动作、`tool-subagent-fork`、`ui-sidechat`） | 默认开 | fork 另起新会话，rewind 原地替换可见面；**文件回退上游没有**（`workspace-changes` / `ui-deliverables` 只对比不还原） |
| `plugin-swarm` | `tool-subagent`（同一消息并行起多个子智能体，上限 8 可配）+ Agent Teams | 默认开（`agent-team-profile` bundle 已退役，改为 web 组合直挂） | 上游有并行原语，无列表批处理、逐项重试、容量背压、`run_code` 内脱离 |
| `plugin-workbench` 的 Creator 行 | `ui-entry-customization`（三处「更多」菜单的插件浏览与创造草稿）+ `creation-recommendations`（回答末尾的创建卡片） | 默认开 | 都起 `cordis` 预设；我们的只是把产物落成工作台卡片 |
| `plugin-sidebar` 的更改列表 | `workspace-changes` + `ui-deliverables`：每轮改动文件卡片 + 对比 | 默认开 | 上游无暂存 / 提交 UI（`packages/client` 0 处 git add / commit），提交流程独有 |
| `plugin-ppt` 的 `/` 菜单办公组 | `ui-skill`（`/` 建议列出 `office` 技能） | 默认开 | 我们是三行别名，指向同一技能 |

### 7.3 无重合（已核）

`plugin-memory`（上游无记忆包；可选的 `session-search` 只是让模型搜历史会话）、`plugin-image`（无图像生成）、
`plugin-codegraph`（`dsh-tool-lsp` 不在任何默认 / 可选 bundle 里）、`plugin-hooks`（`dsh-hooks-claude-code` /
`dsh-hooks-codex` 包在、无 bundle 挂载、无设置页）、`plugin-presets`（上游有预设编辑器，无可分享的导出 / 导入与配置备份）、
`plugin-usage`（`session-stats` / `ui-trajectory` 是单会话统计）、`plugin-effort`、`plugin-brand`（`open-in-folder` /
`pick-directory` 已走内核 seam）、`plugin-client-ui` 的主题 / 诊断 / 鲸鱼背景。

### 7.4 顺带发现

`docs/agents/delegation-division.md` 写的 Agent Teams 属主 `@deepseek-ai/dsh-experimental-agent-team-profile`
已被上游列入 `RETIRED_BUNDLES`（`packages/util/official-bundles/src/bundles.ts`），现为 `dsh-base` / `dsh-web-app` 直挂；
文档该行过时（§8 已改）。`docs/plans/plugin-market-boundary.md` 的退役判据同批复核：判据 1 与 3 的后半已成立，
判据 2（一次性安装意图）仍无——市场保留，该文档已加复核注。

## 8 套件与上游的收敛（2026-01-01 执行）`[实测]`

产品决定（2026-01-01）：§7.1 里「可直接退」三项与「可换」一项本轮执行；「建议留」各项保持原样。

### 8.1 改了什么

| 项 | 改动 | 代价 / 行为变化 |
|---|---|---|
| A `office_to_pdf` | 工具、只为它存在的四个 helper、`dsh-office-kit` 依赖、两条 e2e 一并退掉；`pdfDefaultSectionText` 与 `dsh-pdf` 技能改为指路内核的 `document_convert`（`format: pdf`） | 内核工具由 `office` 技能启用——没加载过该技能的会话要先加载一次才能调用；上游工具接受 `doc/docx/odt/xls/xlsx/ods/ppt/pptx/odp → pdf`，是我们工具的超集；输出是临时文件，由模型用 shell 复制 |
| B 网络搜索切换 | 客户端来源卡从单选按钮改为只读状态列表（`<ul>`），「当前」取宿主报的实时值；删掉确认框、`provider.switchFailed` 码与相关词典键；宿主删掉 `applyProviderChoice`、激活时的写回与 `keepRegistered`；`buildView` 的 `activeProvider` 变为 `string \| null`（未固定来源时报 null，页面显示「自动选择」） | 删掉的激活写回原本会在下次启动把用户在上游「网页搜索与获取设置」页做的选择改回去；内核 `web` 行的两个字段都是 volatile，切换不换服务实例，注册不需要重挂（`packages/web/web/src/index.ts`） |
| C 模型增删行 | `provider-detail.tsx` 模型模式删掉「添加模型」按钮（含空态按钮）与每行「删除」；空态文案指向官方「模型」页 | 官方「模型」页有「添加模型」与行删除，`自定义模型 API` 可建中转 / 自部署路由并「获取可用模型」；本页保留「拉取模型」与「从 models.dev 添加」，仍可往路由里加模型 |
| D `plugin-mcp` | 客户端半、路由、状态模块与其测试删除；插件瘦成**宿主侧一次性迁移器**（`src/rows.ts`）；overlay 新增 `client-ui-connectors` 行（与上游自己的 bundle patch 同一行） | 设置栏第 12 行退役（编号保留不复用）；冒烟脚本删 MCP 链路探针，改断言连接器页的客户端包在启动图里 |

### 8.2 迁移器怎么工作 `[实测：单测 34/34 + 真机四轮启动]`

每次启动在 `configEditor` 与 `pluginManager` 都就绪后运行（`ctx.inject`），做完即空转：

1. 读 `mcp-manager` 行的 **profile 覆盖**里的 `servers`（只搬 profile 写的；bundle / 部署层贡献的不动，只记一行日志）。
2. 原条目先写进 `storages/dsh-app-plugin-mcp/row-migration.json`（0600，临时文件 + rename），再逐条：从 `servers` 删（`editor.edit`）→ `editor.insert` 行 `mcp-server-<name>`（上游连接器页同一命名）。
3. 内核拒绝该行（行启动失败）→ 把条目原样写回 `servers`，名字记入 `failed`，以后不再尝试（否则每次启动都在卸载 / 重挂一台正常工作的服务器），但**每次启动都告警**（没有任何页面能看到 `servers` 条目了）。
4. 条目原本是停用的 → 行插入后立刻通过 `pluginManager.setPluginEnabled` 关掉，**用 `listPlugins()` 报的完整条目 id**，并再读一次列表核验；没关掉的名字记入 `switchOff`，每次启动重试直到关掉。
5. 状态文件里的 `entries` 用来对账：上次启动在两次写入之间被打断（条目既不在 `servers` 也没有行）→ 写回 `servers` 后本轮再搬；行已落地只欠关掉 → 本轮只补关。
6. 干净结束时状态文件里不留任何条目正文，全空则删除。
7. **home 层配置了 `mcp-manager` 行时整体不搬**（`$DSH_HOME/cordis.patch.yml` 里出现该行即算，含注释掉的）。内核的配置编辑器写入的是
   「配置了这一行的最高层」，home 层有它时 `editor.edit` 改的就是所有 profile 共享的那个文件——删条目会让别的 profile 丢服务器，
   而行只落在当前 profile。这些服务器原地照常运行，日志说明原因。
8. `mcp-manager` 行写不进去（`servers` 里有一条非法条目时整行都不 ACTIVE，编辑器拒绝写它）→ 只中断本批：不记入 `failed`、
   不留 pending，后面未尝试的条目原样留在 `servers`，修好那一行后下次启动照常搬。行 id 被占同样不记 `failed`（检查在任何写入之前，
   重试零成本）。单飞锁：`ctx.inject` 在注入服务重建时会重跑回调，重入的调用并入进行中的那一次。

**代价（已写进 changeset）**：行没有 `enabled` 字段，停用的服务器在迁移时会被**启动一次、随即关掉**——内核自带的连接器页插入行也是同一条路径。

### 8.3 安全审查与修复 `[实测]`

`guard` 的结论与处置（全部修复后真机复验）：

| 级别 | 发现 | 修复 |
|---|---|---|
| high | `setPluginEnabled` 传的是裸行 id；它对未知 id 不抛错、只返回 `application: 'failed'`，**停用的服务器迁移后一直运行**（真机复现：`offone` 行无 `disabled`，机器上有 2 个夹具服务器进程） | 用 `listPlugins()` 的 `entryId`（`include:mcp-server-<name>`）；读返回值并再读列表核验；失败记入 `switchOff` 每次启动重试。修复后真机：该行带 `disabled: true`，进程数 1 |
| medium | 状态文件无 mode（POSIX 0644），失败时无限期留着明文 token | 写入 `mode 0o600`、目录 `0o700`；条目回写成功即从文件移除正文，只有「既不在 `servers` 也没有行」时才留 |
| medium | 两次写入之间崩溃：条目从生效配置消失，状态文件被遗弃，下次启动静默 | 启动时用 `entries` 对账（见 §8.2 第 5 条）；真机预置「被中断」的状态后启动，`ghost` 被写回、搬成行并关掉 |
| medium | 被拒条目只在该次启动告警一次，之后用户看不到 | 每次启动一条告警，带名字、原因与处置办法 |
| low | 状态文件不校验 `version`，解析失败后会被覆盖；名字可伪造日志行 | 校验 `version === 1`；不可用文件改名 `.unusable-<ts>` 保存；日志里的名字 `JSON.stringify` |

未修、已记录：套件插件的 logger 行在桌面端从不落盘（`docs/agents/known-gaps.md`），所以上面这些告警目前用户看不到——这是既有的外壳侧缺口，需要单独一轮。

`reviewer`（独立正确性审查，三项都在真实内核上跑出）的结论与处置：

| 级别 | 发现 | 修复 | 真机复验 |
|---|---|---|---|
| P0 | `configuration().override` 不等于「profile 层」：home patch 覆盖 `mcp-manager.config` 时它是 home 层的 map，迁移会把共享的 `$DSH_HOME/cordis.patch.yml` 清空、行只插进当前 profile，别的 profile 丢服务器 | §8.2 第 7 条：home 层含该行即整体不搬 | 隔离 home 放一个含 `mcp-manager` 行的 home patch + 三条预置条目启动：两个 patch 文件 sha256 不变、无状态文件、无写入 |
| P1 | 删除条目的 `editor.edit` 在 `try` 之外：manager 行非 ACTIVE 时第一条就抛错中断整批，健康的条目一个不迁，也不记 `failed`，每次启动原地卡死 | §8.2 第 8 条：写不进只中断本批，不记黑名单 | 单测（`a manager row that cannot be written`） |
| P1 | 无互斥：`ctx.inject` 回调在注入服务重建时重跑，两个迁移并发时后者把前者在飞的条目当成「被中断」写回 `servers`，同一服务器同时占行和 `servers` | 单飞锁 | 单测（`two starts at once`） |
| P2 | 测试假内核与真内核的两处偏差（`override` 固定来自 profile；`edit` 永不拒绝删除）正好掩盖上面两条 P1；行 id 冲突进永久 `failed` | 假内核补 `homePatch` / `refuseRemove` / `insertDelayMs` 三种形态；冲突不记 `failed`；新增 7 条 | — |
| P3 | `store.ts` 死代码、`ARCHITECTURE.md` 两处 `office_to_pdf`、冒烟脚本残留注释与措辞 | 已清 | — |

### 8.4 门禁与真机 `[实测 2027-01-01]`

| 门 | 结果 |
|---|---|
| 20 个插件 build + `plugin-gates` + test | 20/20；`plugin-mcp` 41/41、`plugin-pdf` 118/118、`plugin-websearch` 232/232、`plugin-client-ui` 47/47 |
| 根 `typecheck` / `build` / `check:graph` / `check:suites:gate` / `check:touchpoints:gate` / `check:primitives` / `check:remote-injects` / `check:slots` | 全部 exit 0（`check:slots` 30 处注册全有声明） |
| `check:preflight --line-policy=exact` | 0 blocker / 12 note |
| `npm test` | 805 项 / 804 过 / 0 失败 / 1 跳过；`test/kernel-preflight.test.mjs` 的服务取样从 `officeKit` 换成 `sessions`（前者随 `office_to_pdf` 退了） |
| 基线 | 删除审计 110 → 109、类型逃逸棘轮 `plugin-mcp` 1 → 0、primitives 基线去掉 `mcp-section.tsx` |
| runtime（win32-x64，本机 Node 26.13.1） | `dsh-runtime-win32-x64-0.4.0-rc.2.tgz` 140.7 MB / 24968 文件，sha512 `01ceaf65…2f639`，suiteVersion `0e15ddf2` |
| `verify --tgz` | all checks passed（55 项；含新增的 `client: combo bundles include the kernel Connectors page`） |
| `probe-routes` / `probe-workbench` / `probe-launch-folder` | PASS 32 / 53 / 22 |
| dev 窗口（隔离 `DSH_HOME`，预置 3 条 `config.servers`，其中 1 条停用） | 三条全部迁成行、`servers: {}`、状态文件删除；停用的那条行上带内核写的 `disabled: true`；再次启动不重搬；CDP：设置栏无 MCP 行、`data-slot-error` 0；网络搜索页来源列表 `<ul>` 3 项 / 0 单选按钮；插件页出现「连接器」分区并列出迁移后的服务器 |

### 8.5 版本与遗留

- 抬版本：`plugin-pdf 0.3.4`、`plugin-websearch 0.3.4`、`plugin-client-ui 0.7.2`、`plugin-mcp 0.3.5`；`plugin-hooks 0.3.2`、
  `plugin-image 0.1.2` 只改了指向已退役代码的注释（`plugin-version-bump` 测试要求），行为不变、不进 changeset。
  changeset：`changesets/suite-upstream-convergence.md`。
- **既有缺口**：套件插件的 logger 行不落盘（§8.3 末）。
- 硬化建议：插件测试里 111 处 `rmSync(…, { recursive: true, force: true })` 都没带 `maxRetries`，Windows 上偶发
  `ENOTEMPTY`（本轮 `plugin-ppt` 首跑红过一次）；建议在 `plugins/test-lib.mjs` 加一个带重试的共享清理后统一替换。
- macOS / Linux 未真机验证；0644 与 0600 的权限行为只在 POSIX 生效，本机观察不到。
