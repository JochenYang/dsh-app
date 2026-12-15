# 内核线 0.3.0-rc.1 → 0.3.0-rc.2：换线执行记录

- Status: done（**2026-12-14 已发布：runtime-0.3.0-rc.2 + 外壳 v0.21.2**，见 §8）
- Plan date: 2026-12-14
- 上游：`dsh-v0.3.0-rc.2`（2026-12-14T08:36Z，GitHub 预发）；npm `next` 于当日随后追平 rc.2，`latest` 仍是 0.3.0-rc.1
- 流程判据：[`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)

> **预检**：`npm run check:preflight -- --npm 0.3.0-rc.2` → **0 blocker / 0 ADAPT / 12 note**，
> payload：20 个消费包、30 个文件变化（`dsh-session-projection`、`dsh-tools`、
> `dsh-client-ui-settings` 等）；`--dir scratch\upstream\rc2`（检出）与成对
> `--dir rc2 --baseline-dir rc1` 同样 0 blocker，declarations 对比无形状变化 `[实测]`。
> 检出模式首跑在 `peers` 项崩于上游的 `workspace:~` 规格（exit 2），已修（见 §3 K1）后复跑 0 blocker。

## 1 上游这一版相对 rc.1 动了什么 `[实测]`

rc.1 → rc.2 共 68 个提交。tag 间文件差 4112 个，但绝大部分是文档 churn（`.agents/notes`
归档、README 行号清理、i18n 同步）；`packages/` 里大头是 `computer-use`（561）与
`experimental`（158）的目录搬家。消费面（我们直接依赖的 35 个包）的发布包 diff 只有
30 个文件：`dsh-session-projection`、`dsh-tools`、`dsh-client-ui-settings`、`dsh-client-ui-chat`
等，逐文件核对后源码变化全是注释（`[实测]`：已装 rc.1 树与 `--npm` 下载的 rc.2 发布包
`diff -rq`，再过滤注释行后无代码行变化）。

有行为含义的条目只有上游发布说明里的四条：

| 条目 | 判定 | 依据 |
|---|---|---|
| 电脑操作（Computer Use）进内置：web-app bundle 新增 `cua.patch.yml`，`ui-cua` 默认 `enabled=false`，运行时组按 `cuaEnabled` 过滤原生行（win/mac 加载、Linux 行禁用）；`dsh-cua` 的 `Config.enabled` 默认 false | **归上游**（默认关，不改 overlay）；真机核「行已在、默认关、无激活失败」 | `packages/bundle/web-app/cua.patch.yml`；`packages/computer-use/cua/src/index.ts:612`（`enabled …default(false)`）、`runtime-group.ts:30` |
| 旧 profile 残留 `agents` 配置不再启动失败 | **归上游**；我们的 profile 从未选过实验 bundle `dsh-cua-bundle`，`migrateCuaBundle` 对我们的用户是 no-op（未选中且依赖里没有该包时原样返回） | `packages/boot/app-boot/src/migrate-cua.ts` 提前返回分支 |
| 会话面板展开行为修复（手动展开不再被 10 项预算二次折叠） | **归上游**；我们仓内无会话面板内部引用（`src/` 与插件源码 grep 零命中） | `packages/client/ui-session-panel/src/client/SessionPanel.tsx` |
| cua-mcp 官方 profile 模板（`dsh --profile cua-mcp`） | **无关**：CLI 模板，不进桌面 profile 的装配路径；模板随 `dsh-official-bundles` 包分发，不自动套用 | `packages/computer-use/cua-mcp/` |
| 插件页新增 `plugins.item.control` 座位与 `openItem` 动作（加法式） | **归上游**；我们不注册该座位（grep 零命中），`check:slots` trials 仍过 | `packages/client/ui-plugin-manager/src/client/index.ts`、`slot-contract.ts` |

未命中的面（负面证据）：`apps/desktop-host` 仅 `package.json` 版本变化——`starting` →
`desktop-auth` 握手协议未动；办公套件仍 0.2.5（预检 `office-kit` 项）；`engines` 仍
`^24.22.3 || >=26.13.1`（预检 `engines` 项，CI 的 24.22.3 满足）；无新增 peer（预检 `peers` 项）；
overlay 的 7 patched / 20 inserted 行在 rc.2 bundle（225 行）里目标仍在、无撞名（预检 `overlay` 项）。

## 2 适配动作

- 21 份 manifest 的共享内核规格 `^0.3.0-rc.1` → `^0.3.0-rc.2`（根 + 20 插件，462 处，
  文本替换保格式；与 rc.1 轮同一形态）。无插件源码改动、无插件版本抬升：版本计数门禁
  （`test/plugin-version-bump.test.mjs`）只看 `src/` 等发货面，manifest 规格变化不在其内，
  且采纳键含 `dshVersion`，新内核目录名本身就变，无「发不出去」问题。
- `scripts/kernel-preflight.mjs`：`specReaches` 对不可判定规格（`workspace:~` 等非 semver
  范围）返回 `'undecidable'`，由 `checkPeers` 计数并报 note（K1）。
- changeset 片段 `changesets/kernel-0.3.0-rc.2.md`（`shell: none`、插件清单为空）：
  `plugins/*/package.json` 改动按门禁要求同 commit 声明；壳源码无行为变化故 `none`，
  但按清单仍需根版本 bump + changelog + tag 才能把新内核送到用户。
- 依赖重装照 rc.1 轮的既定办法：增量安装 ERESOLVE（旧 lock 把 rc.1 的精确 peer 钉住），
  删 `package-lock.json` + `node_modules` 全新安装。-rc.2 的 npm 发布是滚动的，
  本机默认镜像（npmmirror）当日仍缺 `dsh-client-ui-conversation@0.3.0-rc.2`
  （重试 7 次、约 10 分钟未追平），遂改用官方 registry 安装——已提交 lock 的
  resolved URL 本来就是 `registry.npmjs.org`（rc.1 lock 实测），与既定惯例一致。

## 3 执行时发现的

| # | 发现 | 修法 |
|---|---|---|
| K1 | 预检 `--dir` 模式对上游检出必崩：monorepo 内部规格是 pnpm 的 `workspace:~`，`semver.minVersion` 对它抛 `Invalid comparator`，整个预检 exit 2——即「上游刚打 tag 还没装」这个 `--dir` 存在的理由场景不可用 | `specReaches` 改三态：非 semver 规格返回 `'undecidable'`，`checkPeers` 计数并报 note、摘要不再宣称已覆盖，有回归测试锁定（`test/kernel-preflight.test.mjs`）；`--npm` 与安装线两模式下不可判定数为 0、行为不变 `[实测]` |

## 4 门禁 `[实测 2026-12-14]`

| 门 | 结果 |
|---|---|
| `npm run typecheck`（外壳） | exit 0 |
| `check:graph` | exit 0（`20 plugins, followed line ^0.3.0-rc.2`，no violations） |
| 20 个插件 install/build/typecheck/test + `plugin-gates` 四道门 | 20/20 五腿全绿（codegraph 测试带 `DSH_APP_CODEGRAPH_GRAMMARS` 本地拉取的 14 份语法走 CI 同款路径） |
| `npm test`（根） | **799 项 / 798 过 / 0 失败 / 1 跳过**（与 rc.1 轮持平；跳过项是需真实控制台的既有项） |
| `check:slots` / `check:suites:gate` / `check:touchpoints:gate` / `check:primitives` | 全部 exit 0 |
| `check:preflight --line-policy=exact`（安装线） | **0 blocker / 12 note** |
| `check:surface` | exit 0（报告形态，无门禁断言） |
| 新 lockfile 解析面 | 根 lock 内全部 `@deepseek-ai/dsh*` 条目均 0.3.0-rc.2，0 条偏线；根 lock 无 office-kit 条目（LibreOffice kit 是载荷版本，仍 0.2.5） |

未跑的门与缺口：`probe-office-menu`（触发条件是动了 office 菜单面，本轮未动，见 §5）；
`check:plugins` 的真实 home 形态由 §5 的 dev 启动覆盖（隔离 home），不另跑套件内 profile 的拒绝形态。

## 5 真机 `[实测 2026-12-14]`

本机打了一份 win32-x64 产物（本机 Node 26.13.1，满足 `^24.22.3 || >=26.13.1`；CI 产物用 24.22.3）：

```
runtime-dist/dsh-runtime-win32-x64-0.3.0-rc.2.tgz         sha512 见 .sha512 sidecar
runtime-dist/office-payload-win32-x64-0.3.0-rc.2.tgz      74.9 MB, version 0.2.5, engine win32-x64
manifest: dshVersion 0.3.0-rc.2, suiteVersion c9a281d9（与 rc.1 相同：无人抬版本时的预期值）
tar 内含 runtime/app/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js（§4 专属检查）
```

| 检查 | 结果 |
|---|---|
| `npm run verify -- --tgz …rc.2.tgz` | **all checks passed**（65 项 ok）；日志无 `cua` / `did not activate` / 加载失败字样 |
| `probe-routes.cjs --kernel <树>`（Electron 内） | **PASS（32 checks）**，与 rc.1 轮持平：路由载体与服务端栅栏契约未变，W14 决策依据仍成立 |
| `probe-workbench.cjs --kernel <树>` | **PASS（53 checks）**，含 A6「kernel log carries no failure signal and no rejected row」——cua 行在 win32 默认配置下加载不被拒绝 |
| `probe-launch-folder.mjs --kernel <树>` | **PASS（22 checks）** |
| 隔离 `DSH_HOME`（复用 rc.1 轮的 `scratch/rc1-home`）的 `npm run dev` + `DSH_APP_DEV_KERNEL=<rc2 树>` | `local kernel: dsh 0.3.0-rc.2+suite c9a281d9`、`web transport (host package 0.3.0-rc.2)`、`dsh host ready (web transport)`；无 `did not activate` / 加载失败行；状态线同为 0.3.0 故无 client-state reset 行（符合「状态属于写它的线」） |

CUA 的判定（按 §6.3 口径）：**已加载，开启路径未验证**。证据链：发布包
`dsh-web-app/cua.patch.yml` 带 `ui-cua` + `cua-runtime` 行、运行时树含
`dsh-cua`/`dsh-cua-windows` 等包、上述三次启动均无拒绝行；默认关由上游
`Config.enabled` 的 `default(false)` 与 runtime-group 的 `cuaEnabled` 过滤保证
（`packages/computer-use/cua/src/index.ts:612`、`runtime-group.ts:30`）。在插件页
打开开关的交互路径未在本轮驱动用户窗口验证——那是 opt-in 功能面，归后续真机点查。
`probe-office-menu` 本轮未跑：其触发面（office 菜单/图标/注册）未动，技能名单由预检
`skill-office` 项守。

## 6 发布影响

- 无插件抬版本 → `suiteVersion` 不变；采纳键随 `dshVersion` 变为 `0.3.0-rc.2+<suiteVersion>`，
  已装用户经内核通道或外壳更新拿到新内核时整目录重解包，套件层随行重建。
- 办公载荷不变（kit 0.2.5、`0.2.5-py3.12.14`），不触发载荷重下。
- 发布仍是 runtime 先行、外壳随后（见 rc.1 记录 §8 的实测流程）；外壳走 patch（0.21.2）。

## 7 产品层决定（业主可推翻）

- **CUA 接受上游默认（opt-in）**：`ui-cua` 行随 web-app bundle 进桌面，默认关；
  用户在插件页开启后才加载原生 provider（Windows/macOS，Linux 行禁用）。
  桌面端不另行禁用该行（与 D2 禁 `remote-connection` 的区别：那行在载体之外再注册认证
  provider 且桌面无设置行；CUA 有显式开关、默认不加载原生行，开启的后果由用户当场决定）。
  若真机发现行加载本身有副作用（激活失败、设置页异常），回退为 overlay 禁用该行并记在此。
- **审查后续项（本轮不顺手做）**：① CUA 开启路径真机点查——开关 → 权限 → 一次
  getState/截图 → 关闭后原生 helper 退出与 `dsh-cua-windows.log` 的内容/位置；
  ② 运行时依赖 `tar ^6.2.1` 命中 critical（GHSA-23hp-3jrh-7fpw，guard 审计实测）：
  现有纵深防御是解压前 sha512 + `tar-entry.ts` 的越根拒绝，升 8.x 需与 filter 契约
  同轮验证，另起一轮；③ changeset 门禁只查片段存在、不与 `plugins:` 清单对账
  （pre-existing），后续在门禁侧补对账。

## 8 发布记录 `[实测 2026-12-14]`

提交：`c49b879` 换线（含 changeset 片段）、`cfdb40c` 版本与 changelog；
`main` 与 `v0.21.2` 已推送，推送后的 CI 49263121217 全绿。两轮独立审查
（reviewer APPROVE_WITH_COMMENTS、guard PASS-WITH-FINDINGS）P2 全关后放行。

- **runtime 先发**（run 49263966240，workflow_dispatch）：首 attempt 的
  macOS arm64 cell 在整 15 分钟处被 runner 侧 cancelled（无失败步骤，随后
  `gh run rerun --failed` 的 attempt 2 单独补跑成功；runtime 上传为 `--clobber`，
  重跑安全）。六 cell + `mirror-runtime` 全绿，`app` 按设计 skipped。
  六份 manifest 均 `dshVersion 0.3.0-rc.2`、`suiteVersion c9a281d9`；
  win32-x64 sidecar 与 manifest `integrity` 一致；六份
  `office-payload-<cell>-0.3.0-rc.2.tgz`（win/mac `0.2.5-py3.12.14`、
  linux `0.2.5` + `linux-<arch>-glibc`）齐；release 保持 prerelease。
- **外壳随后**（tag `v0.21.2` → run 49271306405）：四 app cell 全绿，runtime
  按设计跳过；每 cell 日志打印 `bundled kernel: dsh-runtime-<cell>-0.3.0-rc.2.tgz`
  且 manifest 目标匹配。draft 21 资产；`gen-release-notes.mjs v0.21.2` 双语
  notes 以 `--notes-file` 发布。
- **ModelScope 镜像**：发布触发 run 49272869844 一次 `OK`（21 文件、
  `releases/latest/` 17 个 0.21.1 旧文件清掉），无回填。
- 仍开放：CUA 开启路径真机点查（§7 ①）、`tar` major 升级（§7 ②）。

## 9 发布后热修（2026-12-15）：供应商管理点开详情白屏

- **症状**（业主报告）：供应商管理里点开任一 provider，整个设置页变白。
- **复现**（rc.2 运行时 + CDP 驱动真实窗口）：点卡片后 console：
  `slot entry crashed in 'settings.section': Error: cannot get property "remote.models" without inject`
  （`plugins/plugin-client-ui/src/client/models-advanced/provider-detail.tsx:196`
  的 `api.models.catalog()`）。内核卸载整个 slot entry → 设置页整块消失。
- **根因**：0.3.0-rc.1 换线把实时模型目录从 `session.modelCatalog` 改到 `models.catalog`，
  调用点（provider-detail 与 store 的类型）改了，但 `plugins/plugin-client-ui/src/client.ts`
  的 `export const inject` 仍写 `'remote.session'` 而缺 `'remote.models'`。`typecheck`
  看不见（`ctx.remote` 是合并接口，属性都在）、`check:slots` 看不见（注册解析成功）、
  `verify`/探针看不见（不驱动这个交互），rc.1/rc.2 两轮真机都只验了启动与其它面。
- **修法**：`client.ts` inject 把 `'remote.session'` 换 `'remote.models'`（`remote.session` 在本插件已无调用点）；
  注释说明「未声明命名空间的拒绝落在整个 slot entry 上」。
- **验证**：`plugin-client-ui` build + typecheck + test 过；重启 dev 窗口复走同一路径，
  详情页渲染正常（`amaRoot: true`，返回供应商 / 目录内覆盖 / 高级配置 / 保存更改 可见），
  console 无异常；未修改的 `remote.session` 插件（plugin-effort、plugin-rewind）逐一核对仍在使用，不动。
- **门禁补齐**：新增 `scripts/check-remote-injects.mjs`（`npm run check:remote-injects`，
  已接入 ci.yml `gate` 作业、commands/testing/kernel-line-regression 文档）、契约测试
  `test/remote-injects.test.mjs`（5 项，含把 inject 改回旧值必红的变异与空树 exit 2）；
  变异实测：改回 `remote.session` → exit 1 点名 `api.models.catalog`，还原 → exit 0（13 reads 全声明）。
- **发布含义**：`plugin-client-ui` 0.6.9 → 0.7.0（0.6.9 的末位 9 进位，计数器规则），
  changeset `fix-provider-detail-blank.md`（`shell: none`、`plugin-client-ui`）；
  suiteVersion 将随版本变化，需新 runtime + 外壳 0.21.3 才能送达已装用户（附件仍待授权后发）。
- **已发布（同日）**：提交 `71881c7` 热修、`025b1fb` 版本与 changelog，`main` 与 `v0.21.3` 已推送，
  推送后 CI 49456992466 全绿。runtime-only run 49457633809 六 cell + mirror-runtime 全绿；
  六份 manifest 均 `dshVersion 0.3.0-rc.2`、`suiteVersion f57f7917`；win32-x64 tarball 内
  `plugin-client-ui` 读到 `0.7.0`。外壳 run 49461545840 四 app cell 全绿（runtime 按设计跳过），
  每 cell 打印 `bundled kernel: dsh-runtime-<cell>-0.3.0-rc.2.tgz` 且目标匹配；draft 21 资产，
  `gen-release-notes.mjs v0.21.3` 双语 notes 以 `--notes-file` 发布。ModelScope 镜像 run
  49462719616 一次 `OK`（21 文件、`releases/latest/` 17 个 0.21.2 旧文件清掉）。

## 10 发布后热修（2026-12-15）：撤回图标消失

- **症状**（业主报告）：用户消息下方悬停时的撤回图标不见了，消息本身正常。
- **根因**：0.3.0-rc.1 给 `UserMessageNodeView` 增加了第二个子插槽
  `conversation.chat.user-actions`，并让渲染器在每条用户消息上调用
  `renderSlot('conversation.chat.user-actions', …)`（0.2.2-rc.5 只有 `renderSlotChain`）。
  rewind 的包装注册（`priority: -1`，shadow 掉内核的 `user`/`steering` 条目）通过
  `inject` 只提供了 `renderSlotChain`，没有 `renderSlot` → 第一条用户气泡渲染时抛
  `TypeError: renderSlot is not a function` → 插槽错误边界把包装条目撤下，回落到内核自带
  渲染器：气泡还在，图标没了。同一处也影响 `steering` 包装（内核自己的 steering 注册
  两个 child renderer 都注入为 null，正是为此）。
- **修法**：`plugins/plugin-rewind/src/client.ts` 两个包装注册的 `inject` 都补
  `renderSlot: () => null`（与内核 steering 注册的写法一致）；注释更新为双 child 渲染器。
- **验证**（真实窗口，独立 Electron 探针连 rc.2 运行时 + 隔离 home + 合成用户消息会话）：
  变异版（旧 inject）复现 `slot entry crashed in 'conversation.chat.node': TypeError:
  renderSlot is not a function`、`icons: 0`；修复版 `icons: 1`、console 无错误。
  `plugin-rewind` 226 项测试（225 过、1 跳过）+ 四道 artifact 门；根 `npm test` 805 项
  （804 过、1 跳过）；`check:slots` / `check:remote-injects` / `check:graph` /
  `check:suites:gate` / `check:primitives` 全过。
- **门禁**：`plugins/plugin-rewind/tests/message-action.test.ts` 新增 source rule
  （两个包装注册的 inject 必须同时含 `renderSlotChain` 与 `renderSlot`）。
- **发布含义**：`plugin-rewind` 0.2.5 → 0.2.6，changeset `fix-rewind-icon.md`
  （`shell: none`、`plugin-rewind`）；suiteVersion 将随版本变化，需新 runtime + 外壳
  0.21.4 才能送达已装用户。
- **已发布（同日）**：提交 `a193a5a` 热修、`b5bf93e` 版本与 changelog，`main` 与 `v0.21.4` 已推送；
  推送后 CI 49544866054 全绿。runtime-only run 49545724358 六 cell + mirror-runtime 全绿，
  六份 manifest 均 `dshVersion 0.3.0-rc.2`、`suiteVersion ca6a272b`，win32-x64 tarball 内
  `plugin-rewind` 读到 `0.2.6`。外壳 run 49555978020 四 app cell 全绿（runtime 按设计跳过），
  每 cell 打印 `bundled kernel: dsh-runtime-<cell>-0.3.0-rc.2.tgz` 且目标匹配；draft 21 资产，
  `gen-release-notes.mjs v0.21.4` 双语 notes 以 `--notes-file` 发布。ModelScope 镜像 run
  49558422446 一次 `OK`（21 文件、`releases/latest/` 17 个 0.21.3 旧文件清掉）。
