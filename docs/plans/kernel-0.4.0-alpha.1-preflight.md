# 内核线 0.4.0-alpha.1：预适配结论

- Status: superseded
- Superseded by: [kernel-0.4.0-rc.1-upgrade.md](kernel-0.4.0-rc.1-upgrade.md)（2026-12-27 在 0.4.0-rc.1 上执行完毕）
- Plan date: 2026-12-24
- 上游：`dsh-v0.4.0-alpha.1`（tag `e018ed8b`，2026-12-23 21:11 +0800）；npm dist-tag `alpha`
- Note: **本轮不升线**，当前仍跟 `^0.3.0-rc.5`。本文是换线日（该版本或后续 `0.4.0-rc.N`）的
  执行依据；结论来自预检、上游源码/指南 diff 与本仓 grep，**没有安装 alpha.1、没有跑编译/测试/探针**。
- 流程判据：[`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)

> **证据标记**：`[实测]` = 命令真跑过；`[静态]` = 读预检输出、上游源码或指南；`[待验证]` = 推断，换线日必须补测。

## 0 事实基线 `[实测]`

```
npm view @deepseek-ai/dsh dist-tags → { alpha: 0.4.0-alpha.1, latest: 0.3.0-rc.4, next: 0.3.0-rc.5 }
dsh-v0.4.0-alpha.1 打 tag 2026-12-23T21:11+0800（rc.5 tag 为同日 14:40:44，6.5 小时后）
本仓当前线：^0.3.0-rc.5（21 份 manifest），lock 解析 0.3.0-rc.5（53 个 dsh 条目），
  cordis 4.2.1、schemastery 3.20.1、suiteVersion ca6a272b、office-kit 0.2.5
```

**预检**：

```
npm run check:preflight -- --npm 0.4.0-alpha.1
→ 2 blocker / 2 ADAPT / 14 note（exit 1）
```

- `line`：33 个消费包解析到同一版本；35 个导入包。
- `engines`：目标 `^24.22.3 || >=26.13.1`，CI 24.22.3，**不变**。
- `slots`：本仓注册 12 个全部仍有声明；目标声明 93 个（rc.5 时 90）。
- `overlay`：7 patched / 20 inserted，目标 bundle 229 行（rc.5 时 225）；7 个 override 行都有目标，
  20 个 insert 无撞行，0 blocker。
- `skill-office`：上游 1 个 `office`，菜单点名 1 个，不变。
- `services`：52 个 `ctx.<id>` 用法中判定 21 个；目标声明的 31 个服务；0 blocker。
- `deps`：0 处精确钉版错位；`office-kit` 0.2.5；`payload`：27 个包、313 个文件有差异。
- `peers`：3 个新 peer，其中 2 个本仓已声明（见下）；1 个 peer 范围无交集（cordis，见 §2 C2）。

### 0.1 上游这一版相对 rc.5 动了什么 `[实测]`

`git diff dsh-v0.3.0-rc.5 dsh-v0.4.0-alpha.1`：非 manifest 文件 5012 个（A 612 / D 266 / M 4555，其余
rename 等）；`package.json` 之外新增 6 个包、移除 8 个包：

- **新增**：`dsh-auxiliary-model`、`dsh-client-ui-code-viewer`、`dsh-client-ui-worktree`、
  `dsh-exec-host-policy`、`dsh-progress-updates`、`dsh-session-environment`。
- **移除**：`dsh-agent-tool-presentation`、`dsh-client-ui-workflow-run`、`dsh-experimental-ralph-bundle`、
  `dsh-tool-exec-host`、`dsh-tool-ralph`、`dsh-tool-workflow`、`dsh-workflow`、`dsh-workflow-ptc`。
- **新增指南 36 篇、删除旧指南 1 篇**（相对 rc.5 tag）：11 篇目录在 `v0.4.0-alpha.1/`（agent-carrier、auxiliary-models、
  cordis-associate-colon、cordis-event-options、job-registry-detach、new-file-preview-removal、
  pi-ai-1-11-model-catalog、subagent-parent-options、workspace-client-environments、
  workspace-environment、workspace-identity-by-id）；另 25 篇由上游回填在 `v0.3.0-rc.2/`（7）、
  `v0.3.0-rc.3/`（5）、`v0.3.0-rc.4/`（13）；删除的 1 篇是旧版 `v0.2.3-alpha.4/exec-host-ssh-node-runtime`。
  36 篇新增指南与代码 diff 对过，描述的改动都落在 alpha.1 代码差集里（例：rc.5 的 base bundle 仍有
  `workflow-ptc`/`tool-workflow` 行，alpha.1 删除）。

## 1 预检 blocker 与 ADAPT 的裁决 `[实测]`

### 1.1 BLOCKER（2 条，均换线日解决，不先行）

| # | 检查 | 预检原文 | 裁决 |
|---|---|---|---|
| B1 | `peers` | `@deepseek-ai/dsh-api-settings-controller → @deepseek-ai/dsh-auxiliary-model`：newly declared peer that no manifest installs | 换线日给 `plugins/plugin-client-ui/package.json` 的 `devDependencies` 补 `@deepseek-ai/dsh-auxiliary-model`（本仓唯一在 peer/dev 中依赖 settings-controller 的插件）；根 `package.json` 的 devDependencies 也列 settings-controller，需重装时确认根是否同样需要，以复跑预检后 blocker 归零为准 |
| B2 | `peers` | `@deepseek-ai/cordis ~4.2.2-alpha.3 ← @deepseek-ai/dsh-agent`：目标要求 `~4.2.2-alpha.3`，本仓声明 `^4.2.1`、`4.2.1` | 换线日随线改：21 处 `^4.2.1`（根 dev 1 + 20 插件 peer）与 20 处 `4.2.1`（20 插件 dev）改为目标范围（以目标版本 README/`~4.2.2-alpha.3` 为准）；`schemastery` 未报错，不动 |

### 1.2 ADAPT（2 条，读后均无需改代码）

| # | 位置 | 声明变化 | 本仓影响 |
|---|---|---|---|
| A1 | `@deepseek-ai/dsh-client-ui-settings/client` `SettingsDescribeFace` | `ensure(): Promise<void>` → `ensure(options?: { refresh?: boolean }): Promise<void>` | 唯一调用 `plugins/plugin-client-ui/src/client/models-advanced/store.ts:317` 是零参 `this.describeFace.ensure()`；参数是可选的，兼容。**无需改代码**，换线日 `typecheck` 复核 |
| A2 | `@deepseek-ai/dsh-subagent` `SubagentResult` | 移除 `structured?: unknown` | `plugins/plugin-swarm/src/orchestrator.ts:44` 只导入类型，使用 `stopReason`/`output`/`diagnostic`，全仓 grep 无 `.structured` 读写、无字面量带 `structured` 字段；**无需改代码** |

## 2 换线日必改/必做项

> 本轮**不改任何代码或 manifest**：下列候选中，改 spec/安装 alpha.1 的包会立刻破坏当前 rc.5 线；
> 改 cordis 关联键冒号形式在当前 cordis 4.2.1 上不成立；其余项零改动。

### C1 换线本体（未做）

- 21 份 manifest 的 dsh 规格从 `^0.3.0-rc.5` 改为目标版本（462 处）；清根 `node_modules` +
  `package-lock.json` 重装（rc.4 记录 K2：`--package-lock-only` 在换线时 ERESOLVE），20 个插件逐一
  `--legacy-peer-deps` 重装；重生成根 lock。
- 同时抬 `@deepseek-ai/cordis` 规格（B2），schemastery 未报错不动。
- changeset：`shell: none`、插件清单为空（无插件源码改动；若后续轮改了插件则按实填）；suiteVersion 随
  plugin 版本不变则仍为 `ca6a272b`，采纳键随 `dshVersion` 变。

### C2 新 peer（B1）

- `plugins/plugin-client-ui` devDependencies 补 `@deepseek-ai/dsh-auxiliary-model`（版本随线）。
  根 `package.json` 也引用 `dsh-api-settings-controller`（dev），若根测试/bundle 解析需要一并补；
  换线日以 `npm run check:preflight -- --line-policy=exact` 0 blocker 为验收。

### C3 cordis 关联服务键 `.` → `:`（换线日改，当前不可改）`[静态]`

指南 `v0.4.0-alpha.1/cordis-associate-colon`：Cordis 关联子服务键由 `remote.<ns>` 改为 `remote:<ns>`；
`connection.authentication` → `connection:authentication`；`uiSession.sessionStatus` →
`uiSession:sessionStatus`；属性访问 `ctx.remote.<ns>` 仍用点。alpha.1 里 cordis 对 `.` 做临时静默归一化
（后续破坏版本移除），当前 rc.5 的 cordis 4.2.1 不走该规则，所以**不能提前改**。

本仓命中（grep 覆盖 `src`、`plugins/*/src`、`test`、`scripts`；`connection.authentication` 与
`uiSession.sessionStatus` 在仓内 0 处）：

| 文件:行 | 现状 | 换线日改为 |
|---|---|---|
| `plugins/plugin-client-ui/src/client.ts:99-100` | inject 列表 `'remote.llm'`、`'remote.settings'`、`'remote.credentials'`、`'remote.models'` | `remote:llm`、`remote:settings`、`remote:credentials`、`remote:models` |
| `plugins/plugin-effort/src/client/index.tsx:83`（注释 :79） | `'remote.session'` | `'remote:session'` |
| `plugins/plugin-rewind/src/client.ts:139`（注释 :133） | `'remote.commands'` | `'remote:commands'` |
| `plugins/plugin-rewind/tests/inject.test.ts:6,32` | 断言含 `'remote.commands'` | 断言改为 `'remote:commands'` |
| `test/remote-injects.test.mjs:79` | 测试用 `'remote.models'` 串替换 | 同步改为冒号键，并确认扫描规则仍匹配 `remote:`（或双形态） |

其余 `ctx.remote.<ns>` 属性读取不动；Host 侧 `ctx.get('remote.*')` 未命中。验收：换线后 `typecheck`、
`test/remote-injects.test.mjs`、`plugin-rewind/tests/inject.test.ts` 全绿，且真机设置/模型/命令面板可用。

### C4 cordis 事件选项（无改动）`[静态]`

`ctx.on()`/`ctx.once()` 第三参只接受 `EventOptions` 对象，布尔 `true` 不再作为 `prepend`。
静态扫描本仓 37 处 `ctx.on/once` 调用，3 个以上参数的 4 处都是回调签名（`(target, exec, next)` 等）
或测试桩的 `host.on(name, listener, options)`，**无一处把布尔当第三参**；换线日 typecheck 已覆盖。

### C5 辅助模型配置（auxiliary-model）`[静态]`

上游 base bundle 新增 5 行：`auxiliary-model`、`auxiliary-model-session-title`、`auxiliary-model-timeline-report`、
`auxiliary-model-translation`、`auxiliary-model-auto-review`；session 标题/Timeline 报告/翻译改为辅助模型。
迁移指南要点（仅当配置了旧键时需要）：`session-title-llm` 的 provider/model 与 `timeline-experimental` 的
`reportReasoningEffort` 移到辅助模型行；`translator`/`cot-translation` 的 `provider` 旧名
`deepseek-account`/`deepseek-official` 改 `llm`，超时/输出上限改 `llmTimeoutMs`/`llmMaxOutputTokens`。
本仓 `plugins/dsh-app.patch.yml` 未配置这些行（grep 只命中 `deepseek-account` 账号行的
`desktopPlatform` 配置，该行仍存在且 overlay 7 个 override 目标全部有效）；无仓库内配置要迁。
用户 profile 若自己写了旧键，上游 loader 会验证/报错（用户侧迁移，非本仓代码）。
`dsh-api-settings-controller` 的 `models.catalog()` 返回多出 `auxiliarySlots`/`auxiliaryAutomatic`（optional），
本仓无类型报错面，换线日 typecheck 确认。

### C6 会话持久化与 fork（无改动）`[静态]`

- `SessionPersistence` 新增两个抽象成员 `capabilities()` 与 `reserveDeletion(id, options?)`；外部子类必须实现。
  本仓无 `extends SessionPersistence`、无 `reserveDeletion/capabilities()` 实现（grep 0）；插件
  `plugin-archives`/`plugin-usage` 只用结构切片的 `list()`，该法与本次新增成员不冲突。
- `session.fork` 去掉 `origin`、只按已存储事件切；`SessionPersistence.create` 的 `parentSource` 改为
  `{ sessionId, endSeq, continuation }`；`fork(childId, { at, meta, signal })` 边界收紧。本仓源码无
  `.fork(` 调用（grep 0，仅注释/市场描述），无改动。
- 换线日回归：`plugin-archives` 归档/删除路由与 `plugin-rewind` 撤回边界用例。

### C7 Agent / Subagent 接口（无改动）`[静态]`

- 移除 `agentCarrier`、`parentAgentOptionsForDelegation`、`STRUCTURED_OUTPUT_TOOL`；`SubagentStartRequest.outputSchema`、
  `SubagentCapabilities.outputSchema`、`SubagentResult.structured` 移除；`agent/request-error` 由
  `agent/request-finish` 取代（payload `failure`→`reason`、`provider`→`config`）；`AgentFactory.start` 统一
  workspace 启动接口，`ctx.agents.register()` 仅测试用 `registerTestAgent`。
- 本仓 grep：`agentCarrier` 0、`agentEvents(` 0、`parentAgentOptionsForDelegation` 0、`outputSchema`/
  `structured_output`/`STRUCTURED_OUTPUT`/`INPUT_CLOSED` 0、`agent/request-error` 0、`agents.register` 0、
  `AgentFactory`/`createFromData`/`agents.resume` 0；`ctx.agents` 仅见 `plugin-memory/src/curator.ts:713,786`
  与 `plugin-swarm/src/orchestrator.ts:454` 的 `.get()`/`.list()`（预检声明 diff 未报变化）。
- `plugin-swarm` 仍通过 `ctx.subagents.startActivation(...)`/`activation.result`/`subagent/end` 运行，类型
  `SubagentActivation`、`SubagentRunEndInfo` 与 `SubagentResult` 非 `structured` 字段在预检无形状差分。
  换线日跑 `plugin-swarm` 套件与真实子代理批。

### C8 Job registry（无改动）`[静态]`

`@deepseek-ai/dsh-jobs` 增加抽象 `detach(id, caller?)` 与 `JobEvent` 的 `'detached'` 变体；前台 shell 调用
默认 `attached: true` 并在 `job_list` 隐藏，直到 `detach()`。本仓不依赖 `@deepseek-ai/dsh-jobs`，无
`JobRegistry` 子类、无 `JobEvent` switch；`plugin-swarm/src/background.ts:326` 只经结构切片调用
`ctx.jobs.start(spec)`。无改动；换线日核对后台批任务能从 `job_list`/`job_output` 读到并结算。

### C9 Workspace 环境 / schedule / 身份（无改动，有数据迁移风险）`[静态]`

三篇指南：`workspace-client-environments`、`workspace-environment`、`workspace-identity-by-id`。
- 本仓只经结构切片消费 workspace：`plugins/plugin-client-ui/src/client/workspace-launch.ts` 与
  `plugins/plugin-workbench/src/client/entry.ts` 调 `ctx.get('workspaces').create({ path })`（结果取
  `workspaceId`）与 `ctx.get('uiWorkspace').openWorkspace(workspaceId)`；alpha.1 的
  `IWorkspaces.create(WorkspaceCreateRequest)` 与 `UiWorkspace.openWorkspace(workspaceId, …)` 仍在（已对
  alpha.1 源码核对）。`plugin-workbench/src/client/create.ts` 走 `uiWorkspace.startSession`，也在。
- `plugins/plugin-archives/src/routes.ts` 的 `WorkspaceRegistryLike` 只用 `archivedSessionIds` 与
  `unarchiveSession`；alpha.1 的 `workspace-registry` 仍保留 `archivedSessionIds`（session-controller
  源码仍读它）与 `unarchiveSession`（`packages/workspace/workspace/src/index.ts:553`），无
  `Workspace.path`/`status()` 读取（grep `workspace.path` 0）。
- 本仓不使用 `workspace/follow`、不实现 `IWorkspaces`/`UiWorkspace`、不注册 `workspace.rename` 或
  `directoryFlow` 槽位、不注册 `conversation.session.panel.environment.row`、不使用 schedule 的
  `create.cwd`/`workspacePath`（grep `schedule`/`create.cwd` 0 处）。`plugin-workbench/tests/client-entry.test.ts:269-270`
  的 `'error:workspace/name-conflict'` 仅作为「未知错误码原样保留」测试样本，生产代码不引用该码；
  alpha.1 移除 `workspace/name-conflict` 不影响该断言（未知码照样拼进错误句），可选改名清语义。
- **数据迁移单向**：alpha.1 首次启动把 `storages/workspace.json` 与 `storages/schedule.json` 升到 v3，
  旧版本会以 `version-mismatch` 拒绝。换线日需评估内核回滚到 rc.5 的路径（`kernel/manager.ts` 回滚到
  旧 runtime 会读不了新存储）；本轮不处理。

### C10 CUA 默认值（产品决定 + 行为变化）`[静态]`

`cua-system-input-requests` 指南：macOS/Windows 上未设 `blockSystemInput` 的 profile 现在默认暴露
`useSystemInput`，首次请求仍需审批。本仓 overlay 未设 `ui-cua`/`cua-*` 行（grep 0），无代码改动。
**换线前需业主决定**：保持上游默认（首次审批），还是在 `plugins/dsh-app.patch.yml` 加
`- id: ui-cua / config: { blockSystemInput: true }`（安全姿态更保守，但要与产品体验权衡）。
`cua-normalized-coordinates`（`relative`→`normalized`）属上游工具参数，本仓无引用；`cua-system-input`
之外 CUA 无本仓配置。

### C11 桌面/凭据启动（行为变化，无代码改动）`[静态]`

`credentials` 条目现在必须启动成功；`.credentials.yaml` 无效/权限不对时 `dsh` 直接 `startup failed`
并以 1 退出（之前仅告警继续）。本仓默认 profile 走 web-app 的 `credentials` 行；换线日需真机验证
外壳的启动失败恢复界面能接住该错误（`src/main/index.ts` 启动路径），确认用户可修/重置凭据文件。

### C12 其余指南的对照结论（无改动）`[静态]`

| 指南 | 本仓对照 |
|---|---|
| `new-file-preview-removal` | 无 `newFilePreview` 配置（grep 0）；上游新 `ui-code-viewer` 行随 bundle 自带；无 Mod+F 自绑（grep 0）；无 `documentpreview` 引用 |
| `pi-ai-1-10/1-11-model-catalog` | 移除的模型 ID（gpt-5/o3/glm-4.7/…）在本仓 src/tests 0 命中；无 `modelOverrides` 硬编码数据；用户 profile 里的旧模型由上游报诊断，非本仓文件 |
| `pi-image-dimensions` | 无 `requestImageMaxDimension` 配置/引用；上游默认 2000px，截图类只受运行时行为影响 |
| `agent-testing-register` | 无 `ctx.agents.register`（grep 0） |
| `chat-session-stats` | `plugin-rewind` 只从 `dsh-client-ui-chat/client` 导入 `CommandNode`/`ChatNodeViewProps` 等类型；无 `LegacyConversationSlice`/`ChatSnapshot.legacy`/`turnTimings`/`turnEnds`/`finalNode.timing` 引用 |
| `compaction-basic-retain-keys` / `compaction-summary-output-room` | 本仓/overlay 无 `compactionRetries`/`retainRatio`/`retainTokens`/`retainTail`/`minSummaryTokens` 配置；无 `ResolvedRetention` 导入。`plugin-rewind` 的 `cut.ts:122` 依赖 `compact-checkpoint` 源类型识别压缩边界；新 checkpoint 在同一 user 消息里多 `<recent-messages>` 文本块，**换线日必须重跑 plugin-rewind 压缩边界用例**（文本块不新增节点，但需实测） |
| `session-history-events` | 无 `session/page`/`remote.session.page` 引用（grep 0）；无 `dsh-api-session-controller` 导入 |
| `session-directory-readers` | 无该包导入或 `sessionDirectory`/`effectiveSessionDirectory` 引用（grep 0） |
| `tool-registry-selector` | 无 `@deepseek-ai/dsh-agent-tool-presentation`、`tool-registry-native`/`-ptc`、`toolOrder` 引用（grep 0）；overlay 无 preset 声明改动 |
| `exec-host-policy-rename` / `exec-host-allowed-hosts` / `exec-host-workspaces` / `ssh-connect-timeout` | 无 `execHost`/`toolExecHosts`/`allowHostSwitch`/`exec-host`/SSH 配置或代码（grep 0） |
| `forge-worktree-split` | 无 `forgePanel`/`worktreePrefix`/`forgeWorktree` 引用（grep 0）；`plugin-sidebar` 仅读 git porcelain 的 `worktreeStatus`，与 worktree 服务无关 |
| `job-registry-detach` | 见 C8 |

### C13 关联改动的运行时核对项（换线日门禁/探针）`[待验证]`

- `plugin-effort` 依赖官方模型菜单 DOM 记号（`button[aria-haspopup="menu"]`、`aria-controls`、`role="menu"`/
  `role="menuitem"`、`aria-expanded`、composer card 标记）；alpha.1 改了
  `dsh-client-ui-model-selection` 的 trigger/菜单布局（`position-area`、caption/team 模式等）。静态 diff 未
  逐项核对这些记号仍全在，换线后必须重跑 `node scripts/probe-effort-hover.cjs` 并真机打开模型菜单。
- `dsh-client-modules` 的 `client/manifest.ts` 拆分到 `protocol.ts`（`DshClientManifest`/boot 类型迁移）；
  本仓无直接源码 import（仅根 `package.json:56` devDependency），但插件 manifest 的 `dsh.client` 与
  `dsh.bundle.patch` 由内核解析，换线后跑 `npm test`、`check:slots`、`probe-workbench`/`probe-routes` 看
  `suite-layer` 与客户端模块加载是否仍成立。
- `dsh-tools` 的 `ToolExecutionToken` 语义扩展（token 携带同一执行树内的临时沙箱提权；`parent.token`
  转发父级提权；`ToolExecutionInput.schema` 在受限 PTC 下可省略）。`plugin-codegraph/src/index.ts:39,328,591,621`
  以 `exec.parent?.token` 作 `WeakMap<ToolExecutionToken, number>` 的键（嵌套调用归组）；类型与用法仍合法，
  换线日需跑 plugin-codegraph 套件与真机 PTC 流程确认 token 身份粒度未变。
- `dsh-llm` 输出上限自动收敛（`fitOutputCap` 下调 `maxTokens` 并在 `finish` 回传）与新增 `traceId`；
  `dsh-system-prompt`、`dsh-client-connection`、`dsh-host-webserver` 有源码改动但预检无已用导出/声明
  阻断；换线日按标准门禁 + `probe-routes`/`probe-workbench`/`probe-launch-folder` + dev 启动健康检查全跑。
- 新包 `dsh-client-ui-code-viewer`、`dsh-client-ui-worktree`、`dsh-exec-host-policy`、`dsh-progress-updates`、
  `dsh-session-environment`、`dsh-auxiliary-model` 会进入 runtime 依赖闭包；本仓源码无引用（除 B1 的加依赖），
  换线日由 `npm run runtime:build` + `verify --tgz` 验证闭包完整。

## 3 已查未变（负面证据）`[实测/静态]`

- 预检：exports 0 blocker、services 0 缺失、deps 0 错位、slots 12/12、overlay 7/7、office-kit 0.2.5、
  skill-office 1、engines 与 CI 兼容。
- 移除的 8 个包（`dsh-agent-tool-presentation`、`dsh-client-ui-workflow-run`、`dsh-experimental-ralph-bundle`、
  `dsh-tool-exec-host`、`dsh-tool-ralph`、`dsh-tool-workflow`、`dsh-workflow`、`dsh-workflow-ptc`）在本仓
  manifest、`src/`、`plugins/*/src`、`scripts/`、`test/` 中 **0 处引用**。
- `workflow`/`ralph`/`workflowEngine` 在本仓源码 0 处（仅 `plugins/AGENTS.md`、注释与市场描述里的英文词）。
- `SessionPersistence` 子类 0 处；`session.fork`/`ctx.sessions.fork` 0 处；`emits` 无 `agent/request-error`
  监听；`outputSchema`/`structured_output`/`STRUCTURED_OUTPUT`/`INPUT_CLOSED` 0 处（仅
  `plugin-memory/tests/direct.test.ts:142` 的注释）。
- `agentCarrier`、`agentEvents(`、`parentAgentOptionsForDelegation`、`AgentFactory`、`createFromData`、
  `agents.resume`、`agents.register` 0 处。
- `newFilePreview`、`workspace/follow`、`renameWorkspace`、`workspace.rename`、`directoryFlow`、
  `session.panel.environment`、`execHost`、`toolExecHosts`、`allowHostSwitch`、`session/page`、
  `dsh-api-session-controller` 导入、`openWorkspacePath`（仅 `plugin-brand/src/native-actions.ts:13` 注释）
  均 0 处源码命中。
- `cordis` 关联键：`connection.authentication`、`uiSession.sessionStatus` 0 处；`remote.*` 命中集中在
  §C3 表列 5 个文件。
- 模型目录：1.10/1.11 移除的模型 ID 在 `src/`、`plugins/*/src`、`scripts/`、`test/` 0 命中。

## 4 未验证项与风险

- **没有安装 alpha.1**：`typecheck`、`npm test`、20 插件 `build/test/plugin-gates`、`verify --tgz`、探针与
  真机均未跑；§2 的「无需改代码」全部只到预检声明/导出级与源码 grep 级。
- **跨大版本 0.4.0**：alpha.1 是一次大幅功能线（会话环境、workspace 多目录、辅助模型、pi-ai 1.11、
  Session stats 等），大范围行为/渲染变化不在声明 diff 内；换线日按 `kernel-line-regression.md` §3–§6
  完整执行，尤其 `probe-routes`、`probe-workbench`、`probe-launch-folder`、`probe-effort-hover` 与 dev
  启动健康检查。
- **工作区/调度存储 v3 单向迁移**：一旦 alpha.1 写过 `workspace.json`/`schedule.json`，退回 rc.5 会
  `version-mismatch`；换线日需明确内核回滚策略（是否允许在 v3 后回滚）。
- **CUA 系统输入默认开启**：需要产品决定是否在 overlay 固定 `blockSystemInput: true`（§C10）。
- **plugin-rewind 压缩边界**：上游 compaction checkpoint 格式变化（`<recent-messages>` 引用块），
  换线日必须用新 checkpoint 重跑 rewind 套件。
- **plugin-effort 模型菜单选择器**：上游 `ui-model-selection` DOM/CSS 改写，换线日探针+真机验证。
- **凭据启动失败恢复路径**：`.credentials.yaml` 坏文件从告警变硬失败，换线日真机走一遍恢复界面。
- **上游新增 36 篇指南**：已全部读过并在 §C3–C12 分类（`v0.2.3-alpha.4/exec-host-ssh-node-runtime` 的
  1 篇旧指南在 alpha.1 tag 已删除、本仓也无 SSH 能力，未采纳）。

## 5 本轮产出

- 本文件（`docs/plans/kernel-0.4.0-alpha.1-preflight.md`）与 `docs/plans/README.md` 索引行；
  未改 manifest、lock、源码、changeset，未提交、未升线（工作区仅这两处未提交文档改动）。
- 预检日志：`scratch/rc5-gates/preflight-0.4.0-alpha.1.log`；上游 delta 与指南读取用
  `scratch/upstream/rc4`（已 checkout 到 `dsh-v0.4.0-alpha.1`）。
