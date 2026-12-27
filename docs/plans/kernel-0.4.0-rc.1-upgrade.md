# 内核线 0.3.0-rc.5 → 0.4.0-rc.1：换线执行记录

- Status: done（**2026-12-27 已发布：runtime-0.4.0-rc.1 + 外壳 v0.21.7**，见 §7）
- Plan date: 2026-12-27
- 上游：`dsh-v0.4.0-rc.1`（tag `a27af8b2`，2026-12-23 21:11 +0800 之后的 next 线）
- 前序预适配：[\`kernel-0.4.0-alpha.1-preflight.md\`](kernel-0.4.0-alpha.1-preflight.md)（superseded）
- 流程判据：[\`../agents/kernel-line-regression.md\`](../agents/kernel-line-regression.md)

> **预检**：`npm run check:preflight -- --npm 0.4.0-rc.1`
> → **2 blocker / 3 ADAPT / 14 note**（首次运行出现过一次 registry 瞬时 fetch 失败把 `dsh-atomic-write` 误报为未发布，复跑后恢复为 2 blocker）。
> blocker 两条：`dsh-api-settings-controller → dsh-auxiliary-model` 新 peer 无人安装；`cordis ~4.3.0 ← dsh-agent` 范围无交集。
> ADAPT 三条：`dsh-client-ui-primitives/client · Button`（仅引号字面量差异）、`dsh-client-ui-settings/client · SettingsDescribeFace`（`ensure(options?: { refresh?: boolean })`，现有零参调用兼容）、`dsh-subagent · SubagentResult`（移除 `structured?: unknown`，本仓无读写）。
> 装线后 `--line-policy=exact` → **0 blocker / 12 note**。

## 0 事实基线 `[实测]`

- dist-tags：`{ alpha: 0.4.0-alpha.3, latest: 0.3.0-rc.5, next: 0.4.0-rc.1 }`；本轮跟 `next` 的正式候选 0.4.0-rc.1。
- 上游 rc.5 → rc.1：`git diff --shortstat` = **6825 files changed, +208330 / −130783**；相对 alpha.1 的增量与 17 篇新指南（alpha.1→rc.1）已读并逐条对照本仓（见 §3）。
- 本轮前 alpha.1 预适配的结论大部分成立；alpha.2/alpha.3/rc.1 带来新的边界：cordis 服务键冒号、`workspace/session-stop` 变 `{ sessionIds }`、`WorkspaceFileScope` 变 `roots` + 绝对路径、`conversation-scroll-marks`、`dsh-llm/types` 声明、`ui-commands` 重新导出 `dsh-client-commands` 类型、`client-connection` 浏览器半新增 `Context.connection` 增强。

## 1 适配动作

- 21 份 manifest：`@deepseek-ai/dsh*` 规格 `^0.3.0-rc.5` → `^0.4.0-rc.1`（462 处）；cordis 家族 `^4.2.1`（21 处，根 dev + 20 插件 peer）→ `~4.3.0`，精确 dev `4.2.1`（20 处）→ `4.3.0`；清根 `node_modules` + `package-lock.json` 重装（54 个 dsh 条目全部 0.4.0-rc.1；`cordis 4.3.0`、`schemastery 3.21.0`、`auxiliary-model 0.4.0-rc.1`；非内核仅 `node-abi` 等随锁重解析）；20 个插件逐一 `--legacy-peer-deps` 重装。
- 新 peer：`@deepseek-ai/dsh-auxiliary-model` 加进根 `package.json` 与 `plugins/plugin-client-ui/package.json` 的 `devDependencies`（`^0.4.0-rc.1`）。
- **cordis 关联服务键 `.` → `:`**（`remote.llm/settings/credentials/models/session/commands`）：`plugin-client-ui/src/client.ts` 的 inject、`plugin-effort/src/client/index.tsx`、`plugin-rewind/src/client.ts` 及 `tests/inject.test.ts`；`scripts/check-remote-injects.mjs` 的声明解析同时接受 `remote:` 与旧 `remote.` 形式；`test/remote-injects.test.mjs` 的变异样例改冒号键。
- **`workspace/session-stop` 载荷**：`plugin-archives/src/index.ts` 由 `{ sessionId }` 改为 `{ sessionIds: [id] }`（rc.1 `SessionStopRequest`）。
- **`conversation-scroll-marks`**：`plugin-sidebar` 的 Git 视图移除 `data-conversation-composer-overlay` 属性，按上游指南把 `.dshAsbGit` 根改为 `z-index:1; flex:1 1 0; min-height:0; margin-block:1px calc(-1 * var(--dsh-composer-height,152px)); overflow:hidden`。
- **`explicit-hostid-workspace-files`**：`plugin-pdf` 的 `officeKit.render` 调用改为 `{ sessionId, roots: [{ host: { kind: 'local' }, rootDir: workspace.root }] }` 与绝对源路径（`existingWorkspaceFile` 返回值）；e2e mock 与断言同步（路径用 `fs/promises.realpath`，与实现同 API）。
- **`llm-type-map-declarations`**：`declare module '@deepseek-ai/dsh-llm'` → `'@deepseek-ai/dsh-llm/types'`（`plugin-codegraph/src/index.ts`、`plugin-hooks/src/native.ts`、`plugin-rewind/src/cut.ts`、`plugin-swarm/src/index.ts`）。
- **`client-commands` 类型重导出**：`plugin-rewind` 的 `ui-commands/client` 在 rc.1 重新导出 `@deepseek-ai/dsh-client-commands/client` 的类型，补该包为 devDependency；内核 web-app bundle 已含 `client-commands` 行，无需 overlay。
- **`plugin-client-ui` 类型工程拆分**：rc.1 的 `dsh-client-connection/client` 新声明 `Context.connection: ConnectionHandle`（浏览器句柄，无 `fetch`），与宿主 `HostConnectionHandle` 在单 tsconfig 下合并冲突；拆成 `tsconfig.host.json`（src/index.ts、src/probe.ts）与 `tsconfig.client.json`（src/client.ts、src/client/**、src/probe-wire.ts），typecheck 依次跑两者。
- overlay `plugins/dsh-app.patch.yml`：保留 `session-query-sqlite` 的 `openAt: first-search` 覆盖（归档 `/search` 仍读 `ctx.sessionQuery`），补注释说明 rc.1 侧栏搜索已由上游 `session-search-sqlite` / `ctx.sessionSearch` 承担。
- 插件版本抬升（9 个）：`plugin-archives 0.2.8→0.2.9`、`plugin-client-ui 0.7.0→0.7.1`、`plugin-codegraph 0.3.4→0.3.5`、`plugin-effort 0.2.9→0.3.0`、`plugin-hooks 0.3.0→0.3.1`、`plugin-pdf 0.3.2→0.3.3`、`plugin-rewind 0.2.6→0.2.7`、`plugin-sidebar 0.3.8→0.3.9`、`plugin-swarm 0.9.8→0.9.9` → `suiteVersion ca6a272b → 5c57f5f9`。
- changeset：`changesets/kernel-0.4.0-rc.1.md`（`shell: none`，plugins 列出上述 9 个）。

## 2 已查未变 / 无需改动（负面证据）

- alpha.1 预适配列出的 ADAPT 两条（`ensure()`、`SubagentResult.structured`）复核仍兼容；`Button` 仅字面量引号 diff。
- alpha.2/rc.1 新指南逐条对照：`agent-loop-create`（0 处 `agentLoop`）、`cordis-std-timer`（无 `ctx.timer`/`inject ['timer']`）、`cua-helper-build`、`forge-service-domains`、`ptc-remove-execution-mode`、`session-search-remote-stream`、`session-search-service`（无 `openAt` 之外的改动；overlay 保留原因见 §1）、`subagent-fork-step`、`team-menu-default`、`transcript-width-variables`（`--dsh-composer-card-max-width` 仅用于 composer 胶囊，不在消息列）、`conversation-scroll-marks`（codegraph 的 `[data-conversation-scroll]` 选择器仍命中滚动容器）、`input-trigger`（本仓用 `ctx.inject(['inputTriggers'])`，rc.1 web-app bundle 的 `input-trigger` 行继续提供该服务，类型为本地结构切片）、`compaction-pressure-trigger` / `compaction-summary-output-room`（overlay 无 compaction 配置）、`workspace-session-stop-session-ids`（仅 plugin-archives 一处，已改）。
- 删除的 8 个上游包（`dsh-agent-tool-presentation`、`dsh-workflow*`、`dsh-tool-workflow/ralph/exec-host` 等）在本仓 0 引用；`workflow`/`ralph` 0 处。
- 预检：exports 0 blocker、services 0 缺失、deps 0 错位、slots 12 注册全有声明、overlay 7 patched / 20 inserted 全有目标、office-kit 0.2.5、skill-office 1、engines 24.22.3 不变。

## 3 门禁 `[实测 2026-12-27]`

| 门 | 结果 |
|---|---|
| `npm run typecheck`（外壳） | exit 0 |
| `npm run build` | exit 0 |
| `check:graph` | exit 0（`20 plugins, followed line ^0.4.0-rc.1`） |
| 20 个插件 install/build/typecheck/test + 四道 `plugin-gates` | **20/20 全绿**（typecheck 修 3 处：client-ui、pdf、rewind；pdf e2e 路径期望修正后 119/119） |
| `npm test`（根） | 805 项 / 804 过 / 0 失败 / 1 跳过（与 rc.5 持平） |
| `check:slots` / `check:suites:gate` / `check:touchpoints:gate` / `check:primitives` / `check:remote-injects` | 全部 exit 0 |
| `check:preflight --line-policy=exact` | **0 blocker / 12 note** |
| `check:preflight -- --npm 0.4.0-rc.1` | **0 blocker / 3 ADAPT / 14 note**（预检阶段；2 blocker 已在适配中清零） |

## 4 真机 `[实测 2026-12-27]`

本机 win32-x64 产物（本机 Node 26.13.1；CI 产物用 24.22.3）：

```
runtime-dist/dsh-runtime-win32-x64-0.4.0-rc.1.tgz      140.7 MB，24949 文件，sha512 0daa9fdd…1979d203
runtime-dist/office-payload-win32-x64-0.4.0-rc.1.tgz  74.9 MB, version 0.2.5, engine win32-x64, sha512 efe3d0f5…2f68ee
runtime/manifest.json: dshVersion 0.4.0-rc.1, suiteVersion 5c57f5f9, channel beta, node 26.13.1, platform win32/x64
```

| 检查 | 结果 |
|---|---|
| `npm run verify -- --tgz …rc.1.tgz` | **all checks passed**（65 项 ok） |
| `probe-routes.cjs --kernel scratch/rt-rc1/runtime` | **PASS（32 checks）** |
| `probe-workbench.cjs --kernel scratch/rt-rc1/runtime` | **PASS（53 checks）** |
| `probe-launch-folder.mjs --kernel scratch/rt-rc1/runtime` | **PASS（22 checks）** |
| 隔离 `DSH_HOME=scratch/rc1-home` 的 `electron . --remote-debugging-port=9222` + `DSH_APP_DEV_KERNEL=scratch/rt-rc1/runtime` + `DSH_APP_DEV=1`（`env -u ELECTRON_RUN_AS_NODE`） | `local kernel: dsh 0.4.0-rc.1+suite 5c57f5f9`、`window kernel line moved 0.3.0 → 0.4.0; the window's stored client state was reset`、`web transport (host package 0.4.0-rc.1)`、`dsh host ready (web transport)`；CDP 读数（`scratch/rc1-gates/dev-health.log`）：根节点 1 个子节点、`data-slot-error` 0、console 无报错 |

日志落盘：`scratch/rc1-gates/`（`typecheck.log`、`build.log`、`verify-tgz.log`、`probe-routes.log`、`probe-workbench.log`、`probe-launch-folder.log`、`dev-boot.log`、`dev-health.log`、`plugin-gates3.log`、`root-test-final.log`、`final-*.log`、`build-runtime.log`）与 `scratch/rc5-gates/preflight-0.4.0-rc.1.log`。

## 5 发布影响

- `suiteVersion 5c57f5f9`（9 个插件抬版本），采纳键 `0.4.0-rc.1+5c57f5f9`。
- 用户可见：内核跟到 0.4.0-rc.1（辅助模型、workspace 多目录、pi-ai 1.11、CUA 键盘鼠标/默认系统输入、侧栏 CodeMirror 预览等上游功能随之到来）；本轮自身修复了新内核上 cordis 关联键、归档停止事件、Git 视图浮层、PDF 转换授权范围、命令面板类型与模型菜单注入键的兼容。
- 已提交并发布（见 §7）：`74d1543` 换线、`47c6524` v0.21.7 发布。

## 6 已知未做 / 风险

- 未在本轮（0.4.0-rc.1）上真机验证 macOS/Linux 端到端更新；本机只有 win32-x64 产物。
- alpha.1 预适配文档 §4 中的风险项在 rc.1 上部分仍待观察：workspace/schedule 存储 v3 单向迁移后的回滚策略、`.credentials.yaml` 无效时启动硬失败的恢复界面、plugin-effort 的模型菜单 DOM 记号在真机菜单的视觉核验（探针未覆盖，本轮未跑 `probe-effort-hover`/CDP 菜单）、plugin-rewind 新 compaction checkpoint 格式的边界用例（本轮插件测试全绿，但未单独驱动新 checkpoint 夹具）。
- `plugin-pdf` e2e 路径断言用 `fs/promises.realpath` 对齐实现；Windows 短路径名（`ADMINI~1`）在旧断言上曾红过一次（K1）。

## 7 发布记录 `[实测 2026-12-27]`

提交：`74d1543` 换线（含 changeset 片段）、`47c6524` 版本与 changelog；`main` 与 `v0.21.7` 已推送。
换线提交的 CI run 52052307718 全绿（typecheck+plugins+tests 3m30s、suite smoke probe 3m59s），
随后才 dispatch runtime；发布提交的 main CI run 52054963697 同样全绿。

- **runtime 先发**（run 52052887881，workflow_dispatch on main，19m2s）：resolve 25s；六个 runtime cell 全绿
  （ubuntu-arm 4m45s、ubuntu-x64 5m31s、macos-arm64 12m33s、windows-arm64 15m56s、macos-x64 18m2s、
  windows-x64 18m8s），`mirror runtime to ModelScope` 11s 成功；`prepare-release`/app 按设计 skipped。
  `runtime-0.4.0-rc.1` release：`draft=false`、`prerelease=true`、78 资产；六份 manifest 均
  `dshVersion 0.4.0-rc.1`、`suiteVersion 5c57f5f9`、`node 24.22.3`；六份 office 载荷（tgz + sha512 + json）齐。
- **外壳随后**（tag `v0.21.7` → run 52054969958）：resolve 31s、prepare-release 6s、四 app cell 全绿
  （ubuntu-arm 1m10s、ubuntu-x64 2m0s、windows-x64 3m30s、macos-x64 5m34s）；runtime cell 与 runtime 镜像按设计
  skipped（复用了已发布的 runtime-0.4.0-rc.1）。draft 21 资产；`node scripts/gen-release-notes.mjs v0.21.7`
  生成双语 notes 后以 `gh release edit v0.21.7 --draft=false --notes-file release-notes.md` 发布；
  `v0.21.7` 已是 Latest、非 prerelease、21 资产、notes 非空。
- **ModelScope 镜像**：发布触发的 publish-mirror run 52055678181 一次成功（modelscope mirror 1m7s）；runtime 的
  publish-mirror run 52054807380 成功。
- 仍开放：§6 三项真机风险（macOS/Linux 端到端、store v3 回滚策略、凭据启动失败恢复与模型菜单真机视觉核验）。

