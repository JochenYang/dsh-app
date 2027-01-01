# 内核线 0.4.0-rc.1 → 0.4.0-rc.2：换线执行记录

- Status: done（2027-01-01 换线完成，门禁与真机全过；未提交、未发布）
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
文档该行过时。
