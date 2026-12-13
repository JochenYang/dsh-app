# 内核线 0.3.0-alpha.1：预适配结论

- Status: superseded
- Superseded by: [`kernel-0.3.0-rc.1-upgrade.md`](kernel-0.3.0-rc.1-upgrade.md)（2026-12-12 在 `0.3.0-rc.1` 上执行完毕；
  该记录另列了本文没写到的四处：kit 钉版 0.2.5、主运行时锁的 Node、swarm 的 `continuable` 标志、两处导出门禁对 `/client` 失明）
- Plan date: 2026-11-22（alpha.1 基线；alpha.2 增量 2026-11-23，§0.3；alpha.3 增量 2026-11-28，§0.4；
  alpha.4 增量 2026-12-05，§0.5；0.3.0-alpha.1 增量 2026-12-11，§0.6；rc.1 增量 2026-12-12，§0.7）
- Note: 结论是 2026-12-12 对 `0.3.0-rc.1` 的实测与静态快照，**本轮不升线**（理由见 §0.2、D8）。
  换线日按 §8 执行；若届时目标已是 `0.3.0-rc.N`，先对它重跑预检——本文的载荷与声明结论只对
  0.2.3-alpha.1…alpha.4 与 0.3.0-alpha.1 负责（rc.1 的增量见 §0.7）。
- Note-2: 本文件原名 `kernel-0.2.3-alpha.1-preflight.md`。上游把 0.2.3 线停在 alpha.4，随后直接发
  `0.3.0-alpha.1`（minor 跳了一档），预适配目标随之改成 0.3.0；alpha.1–alpha.3 的历史结论保留在原段落里，
  凡被后续增量推翻的，都在对应 C 项或 §4 就地更正。

> 执行 2026-11-22，2026-12-05/12-11 续两次增量。**这不是一次升线**：上游把这些版本发在 `alpha` 通道，
> `next` 与 `latest` 仍是本仓跟随的 `0.2.2-rc.5`。本文记录「换到 0.3.0 线需要做什么」，供那一轮直接照此执行——
> 与 [`kernel-0.2.2-alpha.2-preflight.md`](kernel-0.2.2-alpha.2-preflight.md) 同一性质。流程判据在
> [`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)。
>
> **证据标记**：`[实测]` = 命令真跑过、有输出；`[静态]` = 阅读源码、已发布声明或文档；`[待验证]` = 推断，未执行。
> 版本前缀：`r5:` = `dsh-v0.2.2-rc.5`，`α:` = `dsh-v0.2.3-alpha.1`，`α2:`/`α3:`/`α4:` = 后续 alpha，
> `β:` = `dsh-v0.3.0-alpha.1`；不带前缀的路径相对本仓根。
>
> **复现材料**（gitignore）：`scratch/kernel-0.2.3-alpha.1/`、`…-alpha.2/`、`…-alpha.3/{preflight.log,guides/}`；
> 本轮新增 `scratch/kernel-0.3.0-alpha.1/`（`preflight-alpha4.log`、`preflight-030.log`、`guides/` 46 篇全文、
> `pkgs/` 里 0.3.0-alpha.1 与 rc.5 的解包对照）。上游检出 `D:\codes\deepseek-harness` 已到
> `dsh-v0.3.0-alpha.1`；alpha.1–alpha.3 的包解包在 `scratch/kernel-preflight/`。
>
> **调查方式**：预检 + 七类触点扫描 + 五路只读调查（组合树与私有宿主、host 侧 API、client 侧锚点、升级指南、
> runtime 构建与载荷），结论逐条回到源码复核；未采纳的调查结论见 §10。

> **预检**：`npm run check:preflight -- --npm 0.2.3-alpha.1` → **2 blocker / 0 ADAPT / 16 note**（exit 1）；
> `--dir D:/codes/deepseek-harness`（源码检出）→ 同 2 blocker / 14 note。blocker 裁决：两条均「已知并接受——
> 本轮不升线」，换线日分别按 §2.3、§2.2 解决。预检**看不见**的必改项——私有宿主握手、Python 集缺 `pypdf`、
> Creator 技能点名的旧工具——来自 §1 的源码与指南调查（§2.1、§2.4、§2.5）。
> **alpha.2 复跑**（2026-11-23）：**4 blocker**——原两条不变，新增 Node 下限（§2.9）与 cordis 范围（§2.7）两条；
> 后两条是预检当时看不见的，先修了预检再复跑的（§0.3）。
> **alpha.3 复跑**（2026-11-28）：4 blocker / 2 ADAPT / 17 note（§0.4）。
> **alpha.4 复跑**（2026-12-05）：**8 blocker**——新增三条「新 peer 无人安装」（§2.17）与 p-limit 钉版
> （§0.6 判为随线消解）；cordis 范围到 `~4.2.0-alpha.3`（§2.7）。
> **0.3.0-alpha.1 复跑**（2026-12-11）：8 blocker / 2 ADAPT / 20 note；blocker 与 alpha.4 同一组，
> cordis 范围到 `~4.2.0-alpha.4`。预检看不见的必改项在 §0.6 与 C13–C18。

## 0 事实基线

### 0.1 `[实测]`

```
npm dist-tags @deepseek-ai/dsh → { alpha: 0.2.3-alpha.1, latest: 0.2.2-rc.5, next: 0.2.2-rc.5 }
0.2.3-alpha.1 发布：2026-11-22T03:45:26Z；engines：node >=24.9.0（与 rc.5 相同，CI 跑 24.9）
r5..α：2343 提交（1629 非 merge）；7260 文件，+302202 / −83093
@deepseek-ai 包：379 → 403（新增 30、移除 6）；升级指南新增 55 篇、修改 2 篇
我们 import 的内核包 34 个，其中 29 个载荷有变（457 个文件）
我们具名导入 42 个符号（13 个包为运行期耦合）；alpha.1 上只丢 rankByName 一个
我们的 spec（升线前）：^0.2.2-rc.5 × 422（20 个 manifest）；锁定 0.2.2-rc.5
当前线门禁基线：check:touchpoints:gate / check:slots（30 次注册全解析）/ check:graph / check:suites:gate 全 exit 0
```

### 0.2 通道：为什么本轮不升线

- `^0.2.3-alpha.1` 经 `scripts/kernel-line.mjs` 的 `channelFromSpec` 判为 `alpha`，发版 workflow 会改从
  `alpha` dist-tag 解析，外壳的内核更新通道随之把 alpha 内核推给用户。本仓自 0.2.2 线起只跟 RC 线。
- 默认 semver 口径下 `^0.2.2-rc.5` **不接受** `0.2.3-alpha.1` 与 `0.2.3-rc.1`（预发布不跨 tuple），接受稳定版
  `0.2.3` `[实测]`。所以 rc.1 上线后不会自动漂进来，换线必须是显式动作；`assertFollowedVersion` 用
  `includePrerelease`，两种都放行——拦这种漂移的是锁文件，不是它。
- 推荐：等 `0.2.3-rc.1` 上 `next` 再换——**已采纳**（2026-11-22，等到 RC 后再升线，见 §5 D1）。上游后来把
  0.2.3 线停在 alpha.4、直接发 `0.3.0-alpha.1`，所以判据不变、目标换成 `0.3.0-rc.N`（§5 D8）。

### 0.3 alpha.2 增量（2026-11-23）`[实测]`

```
npm dist-tags @deepseek-ai/dsh → { alpha: 0.2.3-alpha.2, latest: 0.2.2-rc.5, next: 0.2.2-rc.5 }
0.2.3-alpha.2 发布：2026-11-22T09:57:12Z（alpha.1 之后 6 小时）；engines：node ^24.22.3 || >=26.13.1
α1..α2：5 提交（3 非 merge）；488 文件，+806 / −707——其中 ~400 个是各包 package.json 的版本号与 engines
非 manifest 的实质改动：0 行运行时代码；新增升级指南 1 篇（v0.2.3-alpha.1/node-24-22-3）
dsh 对 vendored 家族的钉版：@deepseek-ai/cordis ~4.1.0 → ~4.2.0-alpha.1、schemastery ~3.19.0 → ~3.20.0-alpha.1
  （cosmokit 1.10.0-alpha.1、cordis-plugin-loader/include/timer 1.2.0/1.2.0/1.3.0-alpha.1；npm dist-tag 均在 next）
预检（修了两处盲区后，§6.4）：4 blocker / 16 note——engines「CI runs 24.9」、rankByName、skill-office、
  peers「@deepseek-ai/cordis ~4.2.0-alpha.1 ← 本仓声明 ^4.1.0, 4.1.0」；当前线 --line-policy=exact 仍 0 blocker
```

alpha.2 是一次「只抬 Node 下限」的发版：上游指南原话——「打包的桌面应用和 Python SDK 的内置可执行文件自带
Node.js 24.22.3 运行时」，理由是内置 undici 的 2026-11 安全修复。对本仓多出两条必改项：**C9**（§2.9，CI 与
发版 workflow 打进运行时的 Node）与 **C7 的补充**（§2.7，cordis 一家的 spec 这次要动——alpha.1 时「不动」的
结论被 alpha.2 推翻）。其余结论（C1–C6、§3、§4、§5）建立在 alpha.1 上，alpha.2 没有触碰它们依赖的任何文件。

### 0.4 alpha.3 增量（2026-11-28）`[实测]`

```
npm dist-tags @deepseek-ai/dsh → { alpha: 0.2.3-alpha.3, latest: 0.2.2-rc.5, next: 0.2.2-rc.5 }
α2..α3：6033 文件，+249458 / −32204；engines 不变（^24.22.3 || >=26.13.1）
vendor 家族再动一档：@deepseek-ai/cordis ~4.2.0-alpha.2、schemastery ~3.20.0-alpha.2
  （cosmokit 1.10.0-alpha.2、cordis-plugin-loader/include/hmr 1.2.0-alpha.2、timer 1.3.0-alpha.2、
  codemode/im/http/fetch-file/element 各一档）
升级指南：新增 30 篇（全部回填在 v0.2.3-alpha.2/ 下）、修改 3 篇（office 与 workspace 边界两篇）
包：新增 29 个目录（experimental/environment*、im*、read-aloud*、text-to-speech*、frame-forwarding*、
  client-ui-sidechat、client-ui-office-frame-forwarding、client-ui-read-aloud、client-ui-connectors、
  shared-texture、client/ui-responsive、llm-mock 等），删除 0 个
组合：web-app 增 shared-texture / script-realm / script-realm-iframe / ui-responsive / ui-slots /
  ui-primitives / ui-dockkit 七行；`cordis-inspect-providers`（dsh-tool-cordis/host）行删除，改由 host
  runner 注册；base 增 agent-preset-registry（disabled）；tool-executor-native/-ptc 更名
  tool-registry-native/-ptc；tool-fs 的 applyPatch: false 删除（默认跟随 edit → apply_patch 默认出现）；
  base 新增 agent-preset-registry 与循环检测配置（exclude / restartCountAfter）
预检：**4 blocker / 17 note**（blocker 与 alpha.2 同四项，cordis 范围变为 ~4.2.0-alpha.2；新增 note：
  ToolDefinition.guidance 可选成员、slots 声明 89 个、组合 217 行、30 个包 / 1272 个文件载荷有变；
  client-ui-primitives 包内文件 −313 +355——包被重组为动态包）
```

alpha.3 是 0.2.3 线上**第一份真正的功能版**：不是 alpha.2 那种只抬下限的发版。对本仓新增三条必改项
（C10–C12），并把 C3、C7 各改一处。逐篇判读的 30 篇指南见 `scratch/kernel-0.2.3-alpha.3/guides/`；
「已判读、不涉及本仓」的清单在 §4.5。

### 0.5 alpha.4 增量（2026-12-05）`[实测]`

```
npm dist-tags @deepseek-ai/dsh → { alpha: 0.2.3-alpha.4, latest: 0.2.2-rc.5, next: 0.2.2-rc.5 }
0.2.3-alpha.4 发布：2026-12-05T14:21:08Z；engines 不变（^24.22.3 || >=26.13.1）
α3..α4：737 提交；4005 文件，+141102 / −30538
vendor 再动一档：cordis 4.2.0-alpha.3、schemastery 3.20.0-alpha.3、cosmokit 1.10.0-alpha.3
包：新增 18 个目录、删除 0 个——会话数据层拆分（session-data / session-store / session-data-persisted）、
  exec-host 改名的前身（client-ui-environment、tool-environment、fs-env）、ui-react、remote-config、
  session-auto-resume、IM 连接器系列（im-connector*、adapter-telegram）、bwrap、file-operations、tsc-compat
组合：base 增 session-data-persisted；web-app 增 ui-react、ui-directory-picker-browse/native
升级指南：22 篇归档在 v0.2.3-alpha.4/ 下（发布后回填，alpha.4 的 tag 树里还没有）
预检：**8 blocker / 2 ADAPT / 20 note**（新增三条「新 peer 无人安装」与 p-limit 3.1.0 一条；cordis 到 alpha.3）
```

alpha.4 的主题是**会话数据层的第一次拆分**：`@deepseek-ai/dsh-session` 从「插件 + 库」拆成纯库，`ctx.sessions`
由新包 `dsh-session-store` 提供；事件日志与状态折叠移进 `dsh-session-data`（数据层）与
`dsh-session-data-persisted`（provider）。同一批指南还删掉了 projection cache 的读面
（`cachedSnapshot` / `cachedPredecessorTitle`），把状态注册挪到 `ctx.sessionData`，
并把 `sessionActivities` 改名为 `sessionPanelActivities`。对本仓的影响集中在**三个插件**（C13、C15）与
**测试的 Session 值导入**（C13），peer 的补齐见 C17。

### 0.6 0.3.0-alpha.1 增量（2026-12-11）`[实测]`

```
npm dist-tags @deepseek-ai/dsh → { alpha: 0.3.0-alpha.1, latest: 0.2.2-rc.5, next: 0.2.2-rc.5 }
0.3.0-alpha.1 发布：2026-12-11T14:07:07Z；engines 不变
α4..β：744 提交；3763 文件，+156644 / −34699
vendor：cordis 4.2.0-alpha.4、schemastery 3.20.0-alpha.4（预检按 peer 报 ~4.2.0-alpha.4）
包改名（破坏）：@deepseek-ai/dsh-environment* → dsh-exec-host*（含 client-ui-environment → client-ui-exec-host、
  tool-environment → tool-exec-host、fs-env → fs-exec-host）；deepseek-chat-import 移到 packages/account 并退役为可选 bundle
包新增 18 个：exec-host 家族、working-directory-context、latest-reminder、device-hub、ui-device-info、app-cast、
  cua-animations、client-ui-rewind、client-ui-slot-inspector、sdk-preset、host-environment
组合：base 增 working-directory-context；web-app 增 device-hub、ui-device-info、deepseek-chat-import
升级指南：0 篇新增目录（0.3.0 的变更归档进 v0.2.3-alpha.3/-alpha.4 两个目录，共 46 篇，见 §4.6）
预检：**8 blocker / 2 ADAPT / 20 note**——blocker 与 alpha.4 同一组，cordis 范围到 ~4.2.0-alpha.4
```

0.3.0 是 **minor 跳档**，但预检的 blocker 组没有新增：它把 alpha.4 的 `environment` 改名落定，并把
`ToolDefinition.environment` 一路改名到 `host`（alpha.4 的 ADAPT 行因此从 `environment` 描述变为 `host`）。
真正的必改项来自指南与源码，不在 blocker 里：**C13**（session 数据层与 projection cache 读面）、
**C14**（`desktopFiles` 接管 brand 的 reveal）、**C15**（`models` Remote 接管 client-ui 的模型目录）、
**C16**（`exec.parent` 变成对象）、**C17**（三条新 peer 的 devDependencies 补齐）、
**C18**（cordis 事件隔离与投影发布的行为面）。已有的 C3、C7、C9、C10–C12 全部继续成立，只需按下文更新数字。

### 0.7 rc.1 增量（2026-12-12）`[实测]`

```
npm dist-tags @deepseek-ai/dsh → { alpha: 0.3.0-alpha.1, latest: 0.2.2-rc.5, next: 0.3.0-rc.1 }
0.3.0-rc.1 发布：2026-12-12T14:07:07Z；engines 不变（^24.22.3 || >=26.13.1）
α1..rc1：21 提交（含 merge）；693 文件，+3342 / −3647
vendor 落到稳定版：cordis 4.2.0、schemastery 3.20.0、cosmokit 1.10.0（预发布后缀全部去掉）
包：删除 `experimental/client-ui-rewind` 一个目录（整包退役），无新增
组合：base / web-app 的 row id 与 alpha.1 完全相同
升级指南：新增 1 篇（`v0.3.0-alpha.1/client-ui-rewind-removed`），判为无关
预检：8 blocker / 2 ADAPT / 20 note——与 alpha.4 同一组，cordis 一项从「预发布范围」变为稳定 `~4.2.0`
```

rc.1 相对 alpha.1 只是把 vendor 落到稳定版，前面那四个 blocker 一个没少也一个没多；真正执行时
多出的四处（K1 kit 0.2.5、K2 主运行时 Node、K3 swarm 标志、K4 导出门禁失明）都写在执行记录里。
`client-ui-rewind` 整包删除让 §5 的 D10 作废（无需再评估是否挂载）。

## 1 上游这一线动了什么

### 1.1 包级增删 `[实测]`

新增 30 个：`dsh-cli-account`、`dsh-client-config`、`dsh-client-remote-connection`、`dsh-client-script-realm`、
`dsh-client-script-realm-iframe`、`dsh-client-ui-connector-account`、`dsh-client-ui-session-panel`、
`dsh-client-ui-session-status`、`dsh-cua-macos`、`dsh-cua-mcp`、`dsh-cua-windows`、`dsh-deepseek-auth`、
`dsh-desktop-publisher`、`dsh-dingtalk`、`dsh-feishu`、`dsh-forge-gitlab`、`dsh-host-authentication-desktop`、
`dsh-host-authentication-token`、`dsh-linear`、`dsh-mcp-account`、`dsh-notion`、`dsh-session-persistence-sqlite`、
`dsh-tencent-docs`、`dsh-tencent-meeting`、`dsh-timeline`、`dsh-tool-session-control`、`dsh-tool-session-list`、
`dsh-upstream-skills`、`dsh-util-text-search`、`dsh-wecom`。

移除 6 个：`dsh-client-ui-settings-plugin-inventory`、`dsh-client-ui-settings-plugins`、
`dsh-experimental-cua-macos`、`dsh-experimental-ptc-runtime-python`、`dsh-personalized-recommendations`、
`dsh-tool-working-directory`。对本仓：6 个被移除的包 **0 处运行期引用**（唯一命中是
`plugins/plugin-client-ui/src/client/maintenance/section.tsx:10` 的注释）。

**α3 之后的两轮**（`[实测：git ls-tree 目录差集]`）：

- α3→α4：新增 18 个目录、删除 0——`packages/core/session-data`、`core/session-store`、`session/session-data-persisted`、
  `experimental/client-ui-environment`、`experimental/tool-environment`、`fs/fs-env`、`boot/remote-config`、
  `client/ui-react`、`experimental/session-auto-resume`、IM 系列（`im-connector{,-lark,-qq}`、`im-telegram-store`、
  `vendor/im/adapter-telegram`）、`util/bwrap`、`util/file-operations`、`scripts/tsc-compat`。
- α4→β：删除 8 个（`environment{,-local,-ssh,-ssh-config}`、`client-ui-environment`、`tool-environment`、`fs-env`、
  `experimental/deepseek-chat-import`），新增 18 个（`exec-host{,-local,-ssh,-ssh-config}`、`client-ui-exec-host`、
  `tool-exec-host`、`fs-exec-host`、`context/working-directory-context`、`context/latest-reminder`、`host/device-hub`、
  `client/ui-device-info`、`experimental/app-cast`、`experimental/cua-animations`、`experimental/client-ui-rewind`、
  `experimental/client-ui-slot-inspector`、`bundle/sdk-preset`、`telemetry/host-environment`、
  `account/deepseek-chat-import`）。
- 对本仓：`environment*` 一族与 `deepseek-chat-import` 在 `src/`/`plugins/`/`scripts/` **0 命中**
  （§4.7）；`client-ui-rewind` 存在但 **web-app bundle 不挂**，与 `plugin-rewind` 没有撞车面。

### 1.2 组合树 `[实测：git diff]`

- **base**：新增 `deepseek-auth`、`cli-account`、`upstream-skills` 三行；删除 `tool-working-directory`；既有行的
  配置键无增删。
- **web-app**：新增 `tool-session-control`（默认 `disabled`）、`mcp-account`、`authentication-token`、
  `ui-session-status`、`remote-connection`、`ui-connector-account`、`action-cards` / `client-ui-action-cards`、
  `creation-recommendations` / `client-ui-creation-recommendations`、`plugin-recommendations` /
  `client-ui-plugin-recommendations`、`ui-session-panel`；删除 `ui-settings-plugins`；
  `ui-settings-plugin-inventory` 改名 `ui-connector-account`。order 15 的设置节改由既有的 `ui-plugin-manager`
  注册（`α:packages/client/ui-plugin-manager/src/client/index.ts:176-179`）。bundle 共 211 行。
- **presets**：`standard` 新增 `tool-cordis`；`cordis` 的 `tool-skill` 增 `excludedSkills`；`ptc` 的
  `skill-filesystem` 增 `customSkillDirs`，`tool-plugin-manager.disabled` 放开为 `!ctx.get('profileContext')`。
- **本仓 overlay** `plugins/dsh-app.patch.yml`：6 条 override 的目标行都在，写入的键在目标插件的 Config 里仍
  合法；20 条 insert 是无锚点的顶层 insert，与上游新增行 **无撞名**。
- **α3→α4**：base 增 `session-data-persisted` 一行；web-app 增 `ui-react`、`ui-directory-picker-browse`、
  `ui-directory-picker-native` 三行。
- **α4→β**：base 增 `working-directory-context` 一行；web-app 增 `device-hub`、`ui-device-info`、
  `deepseek-chat-import` 三行。0.3.0-alpha.1 的 base+web-app 组合共 225 行，本仓 overlay 仍是 6 条 override
  / 20 条 insert，目标全部解析（§4.7 `[实测：预检 overlay]`）。`session` 行的 **id 不变、name 改为
  `@deepseek-ai/dsh-session-store`**——本仓 patch 不写这一行，不受影响。
- **YAML 口径变了**：组合文件改由 `yaml` 的 core schema 解析（`α:vendor/include/src/index.ts:38-62`），遇错、
  遇警告、遇未解析别名都抛；加载器新增条目选项校验。本仓出货的 17 个组合文件按同一组选项实跑全部通过
  `[实测]`（`node scratch/kernel-0.2.3-alpha.1/yaml-check.mjs`），条目只用了 `id` / `name` / `config` /
  `disabled`（布尔），不触碰新校验的任何一条。外壳在启动期生成的 profile 补丁未解析过 `[待验证]`。

### 1.3 升级指南：每次都是回填增量，目录名不可信 `[实测]`

`git diff --name-status r5 α -- docs/upgrade-guide/`：新增 55、修改 2，全部回填在 `v0.2.1-alpha.1` …
`v0.2.2-rc.5` 这些**旧目录**下（r5 的 tag 树里 `v0.2.2-rc.2/`、`v0.2.2-rc.5/` 两个目录都不存在）。抽样 r5 源码，
这些指南描述的变更当时都还不存在（`rankByName` 仍导出、`./brand` 子路径仍在、desktop-host 仍用
`connection.authenticatedUrl`）。结论：**读法是「两个 tag 之间差了哪些指南」，不是「读目标版本的目录」**。
上游没有面向插件作者的集中发布说明。

命中本仓的 5 篇，逐篇判定（口径见 `kernel-line-regression.md` §7.3）：

| 指南 | 判定 | 打到本仓哪里 |
|---|---|---|
| `rc.2/connection-page-peer` | 值得移植 + **必改** | 外壳启动握手，§2.1 |
| `rc.5/office-single-skill` | 归上游 + **必改** | 技能名单、`/` 菜单、两份技能文档，§2.3 |
| `rc.3/cordis-inspect-tool` | 归上游 + **必改** | workbench 的 Creator 技能正文，§2.5 |
| `rc.1/web-fetch-transport-error-codes` | 值得移植 | `plugin-websearch` 的传输错误码，§3.1 |
| `rc.2/client-module-metadata` | 归上游（探针与文档随线） | `claimStyles` 退场、CSS 级联次序，§2.6、§4.3 |

其余 52 篇为**无关**或**归上游**，关键词与命中数见 §4.4。

**α3/α4 两轮的 46 篇**（目录 `v0.2.3-alpha.3/` 24 篇、`v0.2.3-alpha.4/` 22 篇）全部是**发布后回填**的：
α3 的 tag 树里 `docs/upgrade-guide/` 只到 `v0.2.3-alpha.2/`，α4 的 tag 树只多一个 `v0.2.3-alpha.3/`，
两个新目录的指南都是后来补写的。读法仍是「两个 tag 之间差了什么」，不是「目标版本的目录里有什么」。
命中本仓的 13 篇与判为无关的 33 篇见 §4.6。

### 1.4 架构位移（预检看不见的那一类）`[静态]`

连接器全家（钉钉、飞书、Linear、Notion、腾讯文档/会议、企业微信、`cli-account`、`upstream-skills`）与
`mcp-account` 进驻；认证拆成 `deepseek-auth` / `authentication-token` / `authentication-desktop` 三个 provider；
`remote-connection` 让浏览器经扫码登录接入；`script-realm`（+ iframe）与 `ui-session-panel` / `ui-session-status`
改了客户端的脚本边界与会话面板；会话持久化多了一个**可选**的 SQLite provider（已发布的 profile 仍走 JSONL，
base 仍挂 `session-persistence-jsonl`）。这些没有符号消失，只能靠读——它们的产品面影响在 §5。

## 2 必改项（换线日）

每条按 `kernel-line-regression.md` §7.1 的固定字段写。**C1 是阻断**：不改则换线后应用起不来。

### 2.1 C1 私有宿主握手（阻断）

- **类型**：破坏。**接触面**：7（子进程与输出解析）。**来源**：`α:apps/desktop-host/src/index.ts:20-40,159-168`、
  `authentication.ts`、`α:packages/host/authentication-desktop/src/index.ts:22-41`；指南 `rc.2/connection-page-peer`。
- **症状**：alpha.1 的 desktop-host 在读 argv 之前先 `await` 父进程经 IPC 送来的 `{type:'desktop-auth', secret}`
  （secret 为 32 字节 base64url、43 字符，消息恰好两键，重复或格式错即认证失败）；`ready.url` 不再带 token，
  鉴权靠 cookie `dsh-desktop-session=<secret>`。外壳现状：不认识 `starting`、从不发送 `desktop-auth`
  （`src/main/desktop-host.ts:1746-1901,1970-1989`），仍用 `authenticateHostWeb(ready.url)` 要求
  `303 + set-cookie`（`src/main/desktop-host.ts:1395`、`src/main/host-web.ts:269-278`）。后果：子进程停在等凭据、
  外壳停在等 `ready`，90 s 后超时（`HOST_READY_TIMEOUT_MS`，`src/shared/constants.ts:116`）`[静态]`；
  未启动 alpha.1 实测 `[待验证]`。
- **修法**：外壳成为凭据的属有者——收到 `starting` 时生成 `randomBytes(32).toString('base64url')` 并只发一次
  （argv 回退重试的每个子进程各发一次），`ready` 后直接拼 cookie，不再换取；`isHostEvent` 接受 `starting`。
  上游参照实现：`α:apps/desktop/src/parent-authentication.ts:7,19,37`、`host-process.ts:262-272`；发端用例
  `α:apps/cli/tests/desktop-host.e2e.ts:87`。改动面：`src/main/desktop-host.ts`、`src/main/host-web.ts`
  （`authenticateHostWeb` 与 `HostWebAuthentication` 下线）、`scripts/probe-routes.cjs:66,715-718`、
  `test/host-web.test.mjs:52,72-73`、`test/host-arg-shape.test.mjs:147-163`（夹具模拟的正是旧约定）；文档
  `docs/ARCHITECTURE.md:353-375`、`docs/agents/security-invariants.md:21-24`。cookie 名是内核常量，不要自拟。
- **验证方式**：`npm run dev` 隔离 `DSH_HOME` 起到主界面（M1）；`probe-routes.cjs` 的 S1–S5；该项改的是认证
  边界，合入前走 `security-auditor` 专项审查。顺带收益：凭据不再经 HTTP 传递。

### 2.2 C2 `rankByName` 被删（预检 blocker 之一）

- **类型**：破坏。**接触面**：5（客户端注册面）。**来源**：提交 `a5bdc28238`（2026-11-13）；指南
  `rc.2/shared-search-filter`。
- **症状**：`plugins/plugin-ppt/src/client.ts:31,111` 从 `@deepseek-ai/dsh-client-ui-primitives` 运行期导入
  `rankByName` 并注入 `/` 菜单（`client/office-menu.ts:159-162,207`）；alpha.1 删除了它，替代物是新包
  `@deepseek-ai/dsh-util-text-search` 的 `TextSearchIndex`（有状态索引：列表变化时建、每次查询 `search`）。
  该包只发布了 `0.2.3-alpha.1`，r5 上不可得——所以**不能先行**。
- **坑（比换导入更要紧）**：本仓构建把所有 `@deepseek-ai/*` 设为 external（`plugins/build-lib.mjs:26-30`），
  而内核浏览器 loader 只应答「已物化的模块」，其余 `require` 直接抛 `missed the module table`
  （`α:packages/client/modules/src/client/system.ts:329-337`）。上游自己把它内联（`util-text-search` 在
  `INLINE_SAFE` 名单里，`α:packages/client/tsdown.client.ts:95-100`）。只换导入会让整个 `plugin-ppt` 的
  client 半在求值时抛错，PPT 胶囊与菜单一起消失 `[静态]`。**换线日可先行**：`@deepseek-ai/dsh-util-text-search`
  在 0.3.0-alpha.1 已发布（rc.5 上仍不可得），所以本条只能随线做。
- **修法**：`office-menu.ts` 的 `rank` 依赖换成有状态的 `search`；`client.ts` 在本地化行变化时重建索引；
  `plugins/plugin-ppt/build.mjs` 的 **client 半**把 `@deepseek-ai/dsh-util-text-search`（连同 `fuzzysort`）内联
  （分别调用导出的 `buildHost` / `buildClient`，只有后者换 external）；该包进 `devDependencies`、规格等于跟随线；
  更新 `tests/office-menu.test.ts:55-74,298-299`。排序规则随之从「有序子序列」变为「多语言模糊 + 词首锚定」，
  标签只按当前语言匹配、名字按所有语言匹配（包的 README 已知限制）。
- **验证方式**：插件 type gate；`test/plugin-kernel-imports.test.mjs`；`node scripts/probe-office-menu.cjs`；
  真机输入 `/` 与部分标签确认过滤。

### 2.3 C3 `skill-office` 四个技能并为一个（预检 blocker 之二）

- **类型**：破坏 + 行为。**接触面**：1、7。**来源**：`α:packages/skill/skill-office/src/index.ts:11`
  （`SKILL_NAMES = ['office']`）、指南 `rc.5/office-single-skill`。
- **症状**（四处，预检只看得见第一处）：
  1. `scripts/build-runtime.mjs:678-683` 的 `OFFICE_SKILL_NAMES` 仍是四项，`stageOfficeSkills`
     （`:834-855`）遇到不完整的载荷直接抛错——`runtime:build` 会拒绝构包。
  2. `plugins/plugin-ppt/src/client/office-menu.ts:72-97` 的「文档」「表格」两行指向已不存在的
     `office-docx` / `office-xlsx`（头注释自己写明：任何一侧改名都必须改到这张表，否则该行调用不到东西）。
  3. 两份技能正文让模型「改用 `office-pptx`」：`plugins/plugin-pdf/src/skill.ts:27`、
     `plugins/plugin-ppt/src/skill.ts:80,87`。
  4. 探针与测试夹具：`scripts/probe-office-menu.cjs:82`、`plugins/plugin-ppt/tests/office-menu.test.ts:99-131`、
     `test/kernel-preflight.test.mjs:139-153`。
- **修法**：
  - **构建侧整体拆除暂存，而不是把名单改成一项。** `runtime/office-skills` 自 rc.2 起无运行期读者（`src/` 0 命中；
     `smoke-package.mjs` / `smoke-suite.mjs` 不断言它），rc.2 那轮把它推迟到「下次动 runtime 分层或技能来源时」
     ——现在技能来源正要变，而换线本来就要重建并复验 runtime，并进来做边际成本为零；单独现在做则要整轮复验，
     且对已装用户零效果（`suiteVersion` 看不见它，同线重建的 runtime 是 `already-adopted`）。拆除后这一类
     blocker 永久消失。同改：`scripts/split-runtime-layers.mjs:37-65`（`META_ENTRIES` 去掉 `runtime/runtime`，
     不改则发布的 split 步骤会因 lstat 失败）、`scripts/kernel-preflight.mjs:1067-1094`（找不到名单时本就只记
     note，顺带删掉 `:1074` 已不存在的镜像路径）、两份 agent 文档（`kernel-line-regression.md:280`、
     `build-and-release.md:23-36`）与 `commands.md` 的一处。
  - **菜单两行**：`office-docx` / `office-xlsx` 两行并入一行 `office`（菜单 4 行 → 3 行）。这是产品形状的改动，
     属 §5 D4。
  - **测试的真源换位**：`office-menu.test.ts:114-131` 现在读的是我们自己的构建脚本；名单拆掉后改读已安装的
     `@deepseek-ai/dsh-skill-office` 包里的 `SKILL_NAMES`——那才是「内核实际装了什么」的权威，比读自己的脚本强。
  - 两份技能正文改指 `office`；探针夹具同步。
- **验证方式**：`npm run runtime:build`；`npm test`；`node scripts/probe-office-menu.cjs`；真机 `/office` 一次，
  下一步声明 `document_render` / `document_convert` / `document_recalculate`（alpha.3 起上面这一步的工具改名为
  `document_*`、包改为 `dsh-tool-document`；本仓自己的 `office_to_pdf` / `ppt_*` / `pdf_*` 不受影响，见 §0.4）。

### 2.4 C4 Python 集缺 `pypdf`

- **类型**：行为。**接触面**：7。**来源**：`α:scripts/primary-runtime/lock.json:157,181`；`office` 技能正文
  「Bundled Python includes `pypdf`」。
- **症状**：alpha.1 的 `office` 技能向模型声明内置 Python 含 `pypdf`，而本仓 `scripts/primary-runtime-lock.json:144`
  的 13 个包里没有。三方比对（上游 r5 / 上游 α / 本仓）后，差异**只有这一项** `[实测]`。
- **修法**：锁同步补 `pypdf 6.21.4`（纯 Python wheel，一份共享条目）。
- **已知缺口**：`officePayloadVersion` 只由 kit 版本与 Python 版本组成（`scripts/lib/office-payload.mjs:84-88`），
  不含 wheel 集；补进去后版本仍是 `0.2.3-py3.12.14`，**已装用户不会重下**，他们的内置 Python 仍然没有 pypdf。
  影响面：仅当模型按技能声明在既有 PDF 上跑 pypdf 脚本时失败（PDF 的读/改/转换本仓有自己的工具）。
  把 wheel 集摘要纳入载荷身份会触发 `DESKTOP_OFFICE_KIT_VERSION` 那种两步发布顺序，为单个包不值得；
  记为加固项（§6.3）。

### 2.5 C5 Creator 技能点名了被取代的工具

- **类型**：行为（模型可见）。**接触面**：5。**来源**：指南 `rc.3/cordis-inspect-tool`。
- **症状**：`plugins/plugin-workbench/src/skill.ts:159` 让模型用 `cordis_inspect_list` / `cordis_inspect_query`，
  `tests/skill.test.ts:253-254` 还断言旧名存在；alpha.1 用单个 `cordis_inspect` 取代二者，入参形状也变了
  （`cordis_inspect({ query: { platform, provider, method, input } })`）。
- **修法**：正文与测试改用新名与新入参。**验证方式**：workbench 套件；真机 Creator 会话各跑一次目录查询与方法查询。

### 2.6 C6 内核 CSS 的注入时机后移，等特异性覆盖翻转 `[静态]`

- **类型**：行为（渲染）。**接触面**：6。**来源**：指南 `rc.2/client-module-metadata`；`α:packages/client/web/src/boot.ts:88-101`、
  `ui-renderer/src/client/renderer.ts:68-72`。
- **症状**：内核模块 CSS 改在 `uiRenderer.mount()` 时追加到 head 末尾，晚于各插件 `adoptStyles()` 注入的
  `<style>`；r5 是模块求值即注入、静态 seed 先于所有插件。**等特异性的覆盖从「插件胜」变成「内核胜」。**
  已定位一处：`plugins/plugin-todo/src/client/styles.ts:1089-1092` 的日面板 `margin-top: 0` 对上 alpha.1 新增的
  `.header + .body{margin-top:8px}`（`α:packages/client/ui-primitives/src/Modal.module.css:141`），同为 (0,2,0)。
  外壳 `#dsh-desktop-chrome` 的覆盖特异性更高，不受影响。
- **修法**：该选择器提高特异性。16 份插件样式表对 alpha.1 内核 CSS 未穷举 `[待验证]`。
- **验证方式**：真机打开日面板看 8 px 间距；`probe-settings-rail.mjs`、`probe-whale.mjs`、`probe-drag.cjs`。

### 2.7 C7 换线本体

20 个 manifest 的 `^0.2.2-rc.5` → 目标线（**423** 处，2026-12-11 复测；`plugin-image` 进来后比 alpha.1 的
422 多一处）。清根与全部插件的 `node_modules` 与 lockfile，按根 → 插件顺序重装；两处版本解析都落到新线。

**cordis 一家这次要动**（alpha.2 推翻了 alpha.1 的「不动」结论，§0.3；alpha.3 到 `-alpha.2` 档，
alpha.4 到 `-alpha.3`，0.3.0-alpha.1 到 `-alpha.4` 档）：`β:` 的 dsh 钉 `@deepseek-ai/cordis ~4.2.0-alpha.4`、
`@deepseek-ai/schemastery ~3.20.0-alpha.4`（cosmokit 1.10.0-alpha.4），我们消费的包的 peer 随之写
`~4.2.0-alpha.4`；换线日以目标线实际钉的档为准，预检的 `peers` 一项会报出确切范围。本仓
`@deepseek-ai/cordis` 的 spec 是 `^4.1.0`（peer，×20）与 `4.1.0`（devDependencies 精确钉，×19）；
semver 只让预发布版本满足「同三元组上带预发布」的 spec，所以 `^4.1.0` 既够不到 4.2.0-alpha.4 的安装
（pnpm 的 peer 检查会报不匹配），`4.1.0` 更让类型门禁按 4.1.0 查插件而内核跑 4.2.0。
换线日两处都改为目标线的写法（`~4.2.0-alpha.4`，RC 线若钉稳定版则随之）；`@deepseek-ai/schemastery` 本仓不直接
声明，不用动。若届时 cordis 已发稳定 4.2.x，`^4.1.0` 的 peer 范围能过，但 devDependencies 的精确钉仍要跟——
以预检 `peers` 一项为准（§6.4 之后它会报）。

### 2.8 C8 文档同步

`docs/ARCHITECTURE.md:353-375`（握手）、`docs/agents/security-invariants.md:21-24`（cookie 的来源）、
`docs/agents/kernel-line-regression.md:280`（办公载荷行）与 `:373-375`（`claimStyles` 一段——alpha.1 起内核不再
标记或移除插件自建的 `<style>`，`data-plugin-css` 在 `packages/client` 下 0 命中；本仓只有 rewind 自己打标自己查，
不受影响）、`docs/agents/build-and-release.md:23-36`、`plugins/dsh-app.patch.yml` 注释里过期的行号
（`base/cordis.patch.yml:115` 现为 `:123`）。

### 2.9 C9 Node 下限：打进运行时的 Node 要跟着抬（alpha.2 新增）

- **类型**：行为（安全）。**接触面**：7（子进程）与 CI。**来源**：指南 `alpha.1/node-24-22-3`；
  `α2:package.json` 的 `engines.node`；`scripts/build-runtime.mjs:409-424`。
- **症状**：alpha.2 起 dsh 要求 `^24.22.3 || >=26.13.1`（内置 undici 的 2026-11 安全修复）。本仓运行时里的 Node
  不是钉的版本，而是**构建时正在跑的那个**（`build-runtime.mjs` 的 `nodeDist` 用 `process.version` 从 nodejs.org
  取同版本二进制）——CI 与发版 workflow 五处 `node-version: '24.9'`，注释自己写着「0.2.2 的下限是 >= 24.9，
  build-runtime 打包的是正在跑的 node」。于是换线后出货的运行时仍是 Node 24.9.0 `[实测]`：本机已装内核目录里的
  `node/node.exe --version` 就是 v24.9.0。dsh 不在启动时断言 Node 版本（`α2` 只在 `startup-diagnostics.ts:43`
  记录 `process.version`），所以应用**起得来**——这正是它危险的地方：门禁全绿，而内核跑在一个上游已不支持的
  Node 上，带着 undici 那个已修复的漏洞。
- **修法**：`.github/workflows/ci.yml:38,202` 与 `release.yml:91,281,803` 的 `node-version` 改为 `'24.22.3'`
  （钉到下限而不是 `24.x`，与现有注释的理由一致：runner 不能滑到下限之下）；`AGENTS.md` §2「Node 22+（CI 跑的）」
  同步。`npm install` 在 24.9 上会报 EBADENGINE 警告但不失败（本仓无 `engine-strict`），所以这一条**不会被任何
  现有门禁拦住**——预检的 `engines` 现在会（§6.4）。
- **验证方式**：`node scripts/build-runtime.mjs <平台> <架构>` 后在产物目录跑 `node/node.exe --version`；
  `npm run check:preflight -- --npm <目标>` 的 `engines` 一项为 note；`npm run verify -- --tgz`。

### 2.10 C10 React 19（alpha.3 新增，必须）

- **类型**：破坏（类型 + 运行期）。**接触面**：5（客户端注册面）、3（插件 manifest）。**来源**：指南
  `v0.2.3-alpha.2/react-19-client-runtime`；`α3:packages/client/web/README.zh.md`（共享模块表）。
- **症状**：Web 与 Desktop 外壳向浏览器模块表提供 **React 19.3**（原 18.3），DSH 各包按 `@types/react` 19.3
  编译，且**不再支持 React 18**。插件从共享模块表拿 React 19；插件自带的 React 18 副本创建的元素在 React 19 下
  无法渲染。TypeScript 侧：全局 `JSX` 命名空间移除、`useRef` 必须传参、回调 ref 只能返回清理函数、`FC` 返回
  `ReactNode | Promise<ReactNode>`。本仓 19 个 manifest 声明 `"react"/"react-dom": "^18.2.0"`、18 个声明
  `"@types/react": "18.3.1"`（`@types/react-dom` 同线）。0.2.3-alpha.4 起 web-app bundle 另挂了一行 `ui-react`
  （共享 React 的那份），`0.3.0-alpha.1` 的上游根 devDeps 是 `@types/react ~19.3.2`、`@types/react-dom ~19.3.0`。
  运行期上，我们的客户端半边全部经模块表拿 React（`plugins/*/build.mjs` 把 `@deepseek-ai/*` 与 react 设为
  external），所以运行时拿到的是 19——代码中任何 React-18-only 的用法会在真机白屏。
- **修法**：19 个 manifest 的 `react`/`react-dom`（peer 与 dev）与两个 `@types/*` 抬到 `~19.3.2` / `~19.3.0`
  线；`tsc` 门禁会把类型层面全部暴露；代码侧按指南列出的名单扫一遍——`ReactDOM.render`、`findDOMNode`、
  `unmountComponentAtNode`、`react-dom/test-utils`、字符串 ref、旧 context、函数组件上的 `defaultProps`
  /`propTypes`、无参 `useRef()`。`@deepseek-ai/dsh-client-test-runtime` 的 peer 变为 `react`/`react-dom`
  `^19.3.1`（本仓未依赖它，不需动）。
- **验证方式**：20 个插件 `typecheck` + `build` + `test`；`npm run dev` 起主界面；逐个注入面真机看一眼
  （工作台、待办、市场、记忆、代码图谱 tab、effort 轨道、PPT/PDF 胶囊）；`probe-*.cjs` 系列。

### 2.11 C11 三个 Client 包改为 `immediately` 动态包，推荐 `/client`（alpha.3 新增，必须）

- **类型**：行为（加载模型 + 类型解析）。**接触面**：5、6（CSS 注入次序与选择器）。**来源**：指南
  `v0.2.3-alpha.2/client-packages-dynamic-plugins`、`hoc-slot-children-outlet`、`list-item-roots`、
  `factory-content-roots`；`α3:packages/bundle/web-app/cordis.patch.yml`。
- **症状**：`dsh-client-ui-slots` / `-ui-primitives` / `-ui-dockkit` 从「静态链接的浏览器 ESM」变为
  `immediately: true` 的动态插件包；包根在 Node 中是只导出空 `apply` 的 Host 入口，
  `__$dsh_client_module_manifest` 导出消失（**本仓 0 处使用**），Web 组合必须列出三行（web-app bundle 已列）。
  上游保留了两条有测试的兼容承诺：包根 `require` 与 `/client` 返回同一组导出；包根 `types` 与 `./client`
  types 是同一份声明文件。所以现在的根 import 仍能编译、仍能加载——但推荐写法已是 `<包名>/client`，且根导出
  会逐步缩减。另外三个 DOM 结构变化会打在**注入式 CSS 的结构选择器**上：hoc 层转发的 children 多了一层
  DOM 元素、list slot 的输出落在行根内、Component Factory 用 DOM 元素包裹自身输出——直接子元素、兄弟与
  `:empty` 选择器的匹配结果随之改变。
- **修法**：把对三个包的值/类型引用改为 `<包名>/client`。本仓的引用面 `[实测：grep]`：18 个插件的 81 个客户端
  文件里 **98 处根 import**（`dsh-client-ui-slots` 53、`-primitives` 45、`-dockkit` 0）与 **19 个文件的
  22 条 `declare module '@deepseek-ai/dsh-client-ui-slots'`** 合并——两条兼容承诺让它们在 alpha.3 上仍编译、
  仍能加载，迁移是机械改名，但根导出会逐步缩减，越早改越省事。再逐个插件检查注入样式里的结构选择器
  （本仓命中：workbench 宫格的 `.dshWorkbench-grid > [data-slot] > *`、todo 的 `+` 兄弟与 `> *` 规则——前者的
  `[data-slot]` 是我们自己的锚点，后者在自有 DOM 内），真机逐个面板看一遍。
- **验证方式**：插件 typecheck/build/test；`npm run dev` 后 `window.__DSH_BOOT__.entries` 列出三个包名且
  `immediately: true`；`probe-workbench.cjs`、`probe-whale.mjs`、`probe-settings-nav.cjs`、`probe-drag.cjs`。

### 2.12 C12 bundle 行按包名加载 bundle 自己的副本（alpha.3 新增，必须核对）

- **类型**：行为（包的解析顺序）。**接触面**：7（构建与 profile 供应链）。**来源**：指南
  `v0.2.3-alpha.2/bundle-row-package-selection`。
- **症状**：bundle 插入的行（含它插入的 preset 行），当 bundle 的 `package.json` 在 `dependencies` 或
  `optionalDependencies` 下声明了该包时，加载的是**该 bundle 自己加载的那份**；profile 里安装的第二份副本
  不再替换它。要替换必须「禁用该行 + 插入一条以**路径**命名的行」——包名始终选中 bundle 的包。
- **对本仓**：套件行由 `@dsh-app/suite-layer`（bundle，`file:` 依赖声明 20 个插件）插入 → 加载的就是运行时
  里那份，符合预期。风险在**profile 镜像**（`docs/agents/profile-supply-chain.md` 的「镜像拥有 PACKAGES」）：
  若镜像以包名写行、靠 `<profile>/node_modules` 里的副本覆盖，alpha.3 之后不再生效；镜像要改成路径行，或
  确认真实 profile 的镜像行本来就是为「内核自带行」准备的、与套件行无关。
- **修法**：换线日（1）确认 suite-layer 的 19 行加载的是运行时副本（真机 `--dump-config` + 日志）；
  （2）按 `profile-supply-chain.md` 复核镜像并更新该文档；（3）`docs/agents/process-rules.md` 的
  「镜像拥有 PACKAGES」一条随之改写（它描述的是旧解析顺序）。
- **验证方式**：真机启动日志无 `disabling profile plugin row`；`profiles:audit` / `profiles:peers`；插件
  版本在进程里正确（`/status` 或插件的 settings 页显示的版本号）。

### 2.13 C13 Session 数据层重组与 projection cache 读面删除（alpha.4 新增，阻断两条调用）

- **类型**：破坏。**接触面**：1（会话记录）、5（客户端读面）、7（依赖安装）。**来源**：指南
  `v0.2.3-alpha.4/session-store-package`、`session-data-package`、`session-state-map`、
  `projection-cache-cached-snapshot-options`、`session-construction-data`；`β:` `dsh-session-projection-cache`
  与 `dsh-session-data` 的已发布声明。
- **症状**（两处在本仓代码里，其余是「不要跟着写」）：
  1. `plugins/plugin-archives/src/routes.ts:376-381` 的结构切片 `ProjectionCacheLike.cachedSnapshot` 在
     `0.3.0-alpha.1` 已不存在——`dsh-session-projection-cache` 只剩 `checkpointRowsFor` /
     `checkpointRowsForHeader` / `write`（`β:` `lib/types/index.d.ts:104,121,137`）。调用点
     `routes.ts:621` 与 `routes.ts:763` 用 `?.`，所以**不抛错、标题恒为空**：归档列表的会话名全部消失，
     而没有任何日志。`index.ts:169` 的 seam 也还叫 `sessionProjectionCache`。
  2. `plugins/plugin-rewind/tests/live-hooks.test.ts:25`、`tests/revert.test.ts:24` 从
     `@deepseek-ai/dsh-session` **值导入** `Session`；alpha.3 起这个包只导出 `type Session` 与 `SessionStore`
     接口，值必须来自 `@deepseek-ai/dsh-session-store`（指南 `session-store-package` 的迁移表）。
     生产代码是 `import type`（`src/index.ts:111`），不受影响。
  3. 我们**没有**直连 `ctx.sessionData`、`Session.create` / `fromRestore` / `SessionStore.fork` 或
     `evaluateState`（全仓 0 命中），所以 `session-construction-data` / `session-state-map` 的构造迁移不需要
     代码动作；但 `dsh-agent`、`dsh-session-projection` 的新 peer 要补齐（C17）。
  4. §4.2 曾在 alpha.1 把 `sessionProjectionCache.cachedSnapshot` 记为「签名未变」——那是 alpha.1 的事实，
     alpha.4 推翻了它；本条取代那一行。
- **修法**：
  - `plugin-archives`：seam 改为 `ctx.get('sessionProjections')`，切片改为
    `getProjectionsFromCache(header, ['title'], { acceptLowerFormatVersion: true })`（指南给了同一写法，
    并说明只有 `title` 跨格式边界可信）。两个调用点、`ProjectionCacheLike` 的名字与注释、
    `index.ts:169` 的 seam 注释一起改；`devDependencies` 加 `@deepseek-ai/dsh-session-projection`（只为
    Context 合并与类型）；测试夹具按新方法名重写（`grep cachedSnapshot plugins/plugin-archives/tests`）。
  - `plugin-rewind`：两处测试改从 `@deepseek-ai/dsh-session-store` 导入 `Session`；`devDependencies` 加该包。
  - `plugins/AGENTS.md` 的「内核包声明」一段不用改：新包按现有「dev + peer 同 spec」规则跟随线。
- **验证方式**：`plugin-archives` / `plugin-rewind` 的 typecheck + build + test；真机归档列表里有标题
  （缓存命中与冷读各一条）、rewind 的撤回/撤回确认仍工作；`npm run check:suites:gate`。

### 2.14 C14 `desktopFiles` 接管 brand 的「在文件夹中显示」（alpha.3 新增，功能静默失效）

- **类型**：破坏。**接触面**：5（宿主 seam）。**来源**：指南 `v0.2.3-alpha.3/desktop-files-remote`；
  `β:` `dsh-api-workspace-files/lib/types/desktop-files.d.ts:38-62`。
- **症状**：`plugins/plugin-brand/src/native-actions.ts:33-46` 的结构切片 `SessionOpener` 调
  `canOpenWorkspacePath` / `openWorkspacePath`，seam 在 `src/index.ts:65` 取 `ctx.get('sessionController')`。
  该能力在 alpha.3 换了命名空间与属主：`0.3.0-alpha.1` 的 `dsh-api-session-controller` 声明里已无
  `openWorkspacePath` / `workspaceDesktop`，替代者是 `ctx.desktopFiles`
  （`canOpen()` / `open(request, signal)` / `hostDesktop()` / `applications(request, signal)`）。
  旧切片在运行时判 `typeof canOpenWorkspacePath !== 'function'` → 返回 `unsupported`，所以**不崩，
  但「在文件夹中显示」永久不可用**；type gate 也不会报，因为切片是本地接口。
- **修法**：seam 改为 `ctx.get('desktopFiles')`，接口改为
  `DesktopFilesLike { canOpen(): boolean; open(request: { path: string; action?: 'reveal' }, signal: AbortSignal): Promise<{ opened: boolean }> }`；
  `revealInFileManager` 的调用不变（`action: 'reveal'` 仍是正确的语义）。注释里的上游路径
  （`native-actions.ts:8`、`routes.ts:29`）同步改；`plugin-brand` 不 import 该包，manifest 不用动。
- **验证方式**：`plugin-brand` 套件（`tests/desktop-routes.test.ts:80` 的夹具换成新方法名）+ 真机对一个
  已归档会话点「在文件夹中显示」，确认 Explorer 打开并选中。

### 2.15 C15 `models` Remote 接管 client-ui 的模型目录（alpha.3 新增，静默空表）

- **类型**：破坏。**接触面**：5。**来源**：指南 `v0.2.3-alpha.3/models-remote`；
  `β:` `dsh-api-settings-controller/lib/types/models.d.ts:21-26`。
- **症状**：`plugins/plugin-client-ui/src/client/models-advanced/store.ts:81` 的 `AdvancedModelsRemote`
  仍写 `session.modelCatalog()`，调用点在 `provider-detail.tsx:196`。alpha.3 起目录挂在 `models` 命名空间
  （`api.models.catalog()`，错误码也从 `session/provider-*` 变成 `models/provider-*`）。旧调用在宿主是
  unknown method，`void api.session.modelCatalog().then(...)` 的失败分支把页面留成「没有实时模型」——
  页面能开，覆盖列表是空的。
- **修法**：接口改成 `models: { catalog(): Promise<RemoteResult<ModelCatalog>> }`（类型从
  `@deepseek-ai/dsh-api-settings-controller/types` 取，或保持结构切片；`ModelCatalog` 的
  `groups[].models[]` 形状未变）；`provider-detail.tsx:196` 改调用；`store.ts:70` 的注释（「live model
  catalog」）保留，但把「`session` 命名空间」的旧说法改掉；测试夹具 grep `modelCatalog`。
- **验证方式**：client-ui 套件；真机模型页对一个 provider 打开「高级设置」，实时目录有行；
  `probe-settings-rail.mjs`。

### 2.16 C16 `ToolExecution.parent` 变成对象（alpha.3 新增，类型门禁直接失败）

- **类型**：破坏。**接触面**：5。**来源**：指南 `v0.2.3-alpha.3/tool-call-parent`；
  `β:` `dsh-tools/lib/types/contracts.d.ts` 的 `ToolCallParent { token, environment }`。
- **症状**：`plugins/plugin-codegraph/src/index.ts:619-621` 把 `exec.parent` 当 token 用
  （`notesUnder.get(exec.parent)` / `.set(exec.parent, …)`）。现在是对象：`ToolCallParent` 不可赋给
  `ToolExecutionToken`，type gate 报错；就算强转，对象键也不再与旧 token 相同，`MAX_NOTES_PER_CALL` 的
  计数会失效（每个子调用各算一次）。
- **修法**：`const parentToken = exec.parent?.token`，两处改用 `parentToken`；注释「keyed by `parent`」
  改为「keyed by the parent call's token」。
- **验证方式**：codegraph 的 typecheck + 套件（`tests` 里 grep `notesUnder` / `grepNotes`）；
  `node scripts/probe-codegraph.cjs`（如该探针覆盖搜索提示）。

### 2.17 C17 三条新 peer 的 devDependencies 补齐（alpha.4 新增，预检 blocker 三条）

- **类型**：依赖安装。**接触面**：7。**来源**：预检 `[peers]` 三条；`β:` `dsh-agent` /
  `dsh-session-projection` / `dsh-api-settings-controller` 的 `peerDependencies`。
- **症状**：`npm install --legacy-peer-deps`（CI 与 release 都这么装）**不装 peer**。`dsh-agent` 新声明
  `@deepseek-ai/dsh-session-data`，`dsh-session-projection` 同；`dsh-api-settings-controller` 新声明
  `@deepseek-ai/dsh-agent-default-model`。这些包在我们的插件 `devDependencies` 里被引入，它们的新 peer
  没人安装 → 类型门禁在该插件解析不到包（gate 会跳过或失败），运行时则靠宿主树兜底。
- **修法**：在下列 manifest 的 `devDependencies` 里加同线 spec（只加 dev——本仓对**非 import** 的传递 peer
  一直是这个写法，先例是 `plugin-image` 的 `dsh-agent`：dev 有、peer 无）：
  - `@deepseek-ai/dsh-session-data` → `plugin-codegraph`、`plugin-hooks`、`plugin-image`、`plugin-memory`、
    `plugin-pdf`、`plugin-ppt`、`plugin-rewind`、`plugin-swarm`（凡 devDeps 有 `dsh-agent` 的 8 个）；
  - `@deepseek-ai/dsh-agent-default-model` → `plugin-client-ui`；
  - `@deepseek-ai/dsh-session-data`（经 `dsh-session-projection`）→ `plugin-rewind`（已在其列）；
  - `@deepseek-ai/dsh-session-store` → `plugin-rewind`（C13 的测试导入）。
- **验证方式**：清根与插件的 `node_modules` 与 lockfile，按根 → 插件重装后逐插件 typecheck；
  `npm run check:suites:gate`；CI 日志末行 `0 of 20 plugins skipped`。

### 2.18 C18 cordis 事件隔离与投影发布的行为面（alpha.3/alpha.4 新增，随线确认）

- **类型**：行为。**接触面**：5。**来源**：指南 `cordis-emit-error-isolation`、
  `cordis-listener-removal-snapshot`、`session-projection-publication`、`session-projection-stopped-units`、
  `chat-node-presentation-hook`。
- **症状**：
  - `ctx.emit()` 现在跑完所有 listener，同步错误合并成 `AggregateError`，异步拒绝改为按 listener 记日志；
    不再「第一个失败就中断」。本仓的 `ctx.emit` 只有 `plugin-archives` 的 `api-session/removed`
    （`src/index.ts:182`，fire-and-return，无订阅者），行为不变；但任何「emit 会抛第一个 listener 的错误」
    的假设都失效（本仓 0 处 `try { ctx.emit }`）。
  - 在 dispatch 中被移除的 listener 不再运行（`waterfall` 跳到下一个）。本仓的 listener 全部走
    `ctx.effect` / `ctx.on` 的 disposer 生命周期，**没有**「同一条 dispatch 里移除自己」的写法 `[静态 grep]`。
  - projection 变更帧改为「每个被驱动的事件一帧 + 首次观察初值帧」，`seq` 是水位；本仓只**注册** unit
    （rewind），不订阅 `onChanged` / `onEventChanged` / `observeProjections`（0 命中）。
  - `ProjectionSnapshot` 新增 `meta` / `error`；本仓没有 `toEqual({asOfSeq, values})` 形式的快照断言（0 命中）。
  - `conversation.chat.node` 的 `ChatNodeHookContext` 增必填 `usePresentation`，`PresentationInjected` 删除；
    rewind 的 renderer 是 `(props: ChatNodeViewProps<Kind>) => ReactNode` 并原样透传给内建气泡，不构造
    hook context（`client/message-action.tsx:168`），预计只受类型增量影响；`ChatPresentationPolicy` 的
    `programCallsOpen` 只打到自建 policy 的测试 stub（0 命中）。
- **修法**：不改代码；换线日由 type gate 暴露 `ChatNodeViewProps` 的增量，出现即按指南补 props。
  行为面在真机确认：归档删除的广播不抛、rewind 锚点与撤回、聊天节点的撤回图标。
- **验证方式**：20 插件的 typecheck/build/test；真机 M1–M5 里重点走一次归档删除与 rewind。



### 3.1 `web_fetch` 的传输错误码分类

内核本地的 fetch provider 把网络失败拆成 7 个 `WEB_FETCH_*` 码（DNS、拒连、超时、证书、中断、不可达、其它）；
本仓的替代实现仍把其余传输失败折叠成 `WEB_PROVIDER_ERROR`（`plugins/plugin-websearch/src/fetch/transport.ts:348-355`）。
overlay 自称两者是 drop-in 替代，每演进一次就多一条差距。移植后诊断更具体。

### 3.2 设置页也会出现在「插件」页

alpha.1 起 `settings.section` 的条目在「插件」页上也会列出，且那里的 `close()` 只回退到上一个视图。本仓 11 处
注册里只有 `plugins/plugin-market/src/client/panel.tsx:289-332` 调用节级 `close()`，影响面小 `[待验证]`。

## 4 已查未变（负面证据）

### 4.1 预检各项 `[实测]`

`engines` 在 alpha.1 未变；**alpha.2 抬到 `^24.22.3 || >=26.13.1`**（§2.9）；`slots` 12 个注册 id 目标线全部声明（共 83 个）；`peers` 新增 4 个（`dsh-error` ×2、
`dsh-session`、`dsh-session-projection`）本仓 manifest 均已声明；`deps` 0 个错位钉版；`overlay` 6 / 19 全部仍有目标。

### 4.2 host 侧 API `[实测：已发布声明逐项 diff]`

外壳 `src/` 不导入任何 `@deepseek-ai/*`，只走 HTTP / IPC。套件用到的方法、事件与类型在 alpha.1 **签名未变**：
`ctx.subagents.*`（`startActivation` 两个重载、`sendMessage`、`interrupt`、`getProvider`、`prepareContinuable`、
`subagent/end|provider-added|provider-removed`）；`tools/pre-execute|execute|post-execute` 与 `Pre/PostToolDecision`；
`defineTool`、`ToolDefinition`、`presentCall/presentResult/presentationMeta`；`sessionProjections.register →
ProjectionHandle`、`ProjectionDefinition<K,S>`（`dsh-session-projection` 包字节一致）；`systemPrompt.section/context`；
`connection.fetch.register` 仍 exact-only、非 owner 403、Host/Origin 判定未变；`inputTriggers.registerSource`；
`officeKit.render` 与 `office_render|convert|recalculate`（`office_to_pdf` 是本仓自有工具）；`commands.register`；
`session/event` 与 `SessionEvent`；`createUserMessage/createSystemMessage`、`LlmRuntime.stream`；`dsh-web` 全部；
`workspace/session-activity|session-stop`、`fs/write-intent|edit-intent`；以及 `mcpManager.list`、`jobs.start`、
`configEditor.*`、`sessionQuery.searchSessions`、**`sessionProjectionCache.cachedSnapshot`**、
`credentials.resolve`、**`sessionController.openWorkspacePath`**、`directoryPicker`、`agentTeams`。被删的连接包符号
（`BrowserAuth`、`authorizeIndex`、`authenticatedUrl`、`cookieMaxAgeDays`）、被删的子路径
（`dsh-llm/brand`、`dsh-commands/brand`、`dsh-tools/presentation`）、`assertUsableApiKey`、`ctx.remote.mcpServers`
在本仓均 0 命中。预检 `services` 只判定 53 处里的 21 处，其余 32 处是 cordis 基类成员、Canvas 2D 的 `ctx.*`、
以及声明包不在下载集的真实服务——后者已手工逐个核过，alpha.1 均在。

**加粗的两项在 alpha.3/alpha.4 被推翻**（本节其余条目仍是 alpha.1 的事实）：`cachedSnapshot` 随 projection cache
读面一起删除（C13），`sessionController.openWorkspacePath` 移到 `desktopFiles.open`（C14）。
`ctx.subagents` 的方法签名在 0.3.0-alpha.1 逐条 diff 后**未变**（`startActivation` 两个重载、`sendMessage`、
`interrupt`、`getProvider`、`listDescendants`），`prepareContinuable` 从 provider 契约里删除但 swarm 只消费
provider、不实现它（`[实测：d.ts diff]`，§4.7）。

**行为变了但签名没变**（归上游，换线日真机确认）：

- **系统消息改为分节更新**：后续 `system/message` 事件是分节更新而非完整提示词（指南 `rc.5/system-prompt-integrations`）。
  rewind 的表面投影本就把 `system/message` 纳入节点流（`plugins/plugin-rewind/src/projection.ts:176-183`），
  锚点按 user 源筛选，预计不受影响 `[待验证]`：真机走一次 recall 与归档列表。
- `SubagentError.code` 变为联合类型；swarm 只读 `error.code`，无需改。
- `mcp-manager` 条目新增可选的 `oauth`、`toolLoading`；本仓写入键仍合法。

### 4.3 client 侧 `[实测]`

primitives 在 alpha.1 **删除的导出名只有 `rankByName`**；本仓 client 半实际 import 的另外 27 个名字都在，
16 个组件里 14 个声明逐字节相同，`Switch` / `Menu` 只有纯增量。9 个上游座位的 kind / scope / owner 未变，
挂载点只有 `settings.section` 换了渲染路径。外壳注入依赖的 56 个 CSS 变量与一组子串类名
（`_frame`、`_centerCol`、`_logoRow`、`_titleRow`、`_footerActions`、`_backdrop`、`_close`、`_header`）两线都在
（CSS Modules 类名格式从 `_<local>_<hash>` 翻为 `<hash>_<local>`，我们的子串选择器不含尾下划线，仍能匹配）。
`__ModuleLoader__.load` 的门面与「注册 id 等于包名」规则未变。**所有渲染结果均未真机验证。**

### 4.4 runtime 构建与办公载荷 `[实测]`

`@deepseek-ai/dsh-office-kit` 仍精确钉 `@deepseek-ai/libreoffice-kit@0.2.3`（`dependencies`，非 optional / peer），
所以 `DESKTOP_OFFICE_KIT_VERSION` 不动、**两步发布顺序不触发**；kit 解析方式（`import.meta.resolve` + 动态
import）与占位包需要导出的东西不变，前提成立。上游 `packageManager`（pnpm 11.28.5）、`engines`、
desktop-host 的构建配置、四个 vendored 版本（cordis 4.1.0、schemastery 3.19.0、cosmokit 1.9.0、loader 1.1.0）
均未变；`@deepseek-ai/dsh-web-frontend@0.2.3-alpha.1` 已发布。

> **更正（2026-12-12，执行时）**：本节只对 alpha.1 成立。alpha.3 起 kit 已到 `0.2.4`，`0.3.0-alpha.1` 到
> **`0.2.5`**——`DESKTOP_OFFICE_KIT_VERSION` 必须跟着抬，否则构建用 `overrides` 强制旧 kit，新内核跑在旧引擎上，
> 而它首次使用时才解析 kit，类型门禁与启动都不报。预检因此新增 `office-kit` 一项。详见
> [`kernel-0.3.0-rc.1-upgrade.md`](kernel-0.3.0-rc.1-upgrade.md) §3 K1。

**其余 52 篇指南的关键词与命中数**（`git grep`，范围 `src plugins/*/src plugins/*/tests scripts test`）：
CUA 7 篇、cordis-root、两篇 package-export-cleanup、forge 3 篇、PTC 各篇、`create_worktree`、`parentSource`、
`facets`、`inspectSession|observeSession`、`working_directory`（仅注释）、`list_agents`（仅注释）、
`summaryEventSeq`、`OarFailure|NativeError`、`useSessionStatus`、`filesApiTimeoutMs`、`launchWaitMs`、
`imageMaxBytes`（仅 locale key）、`overlayPaths`、`cookieMaxAgeDays` → **均 0 命中**。

### 4.5 alpha.3 的 30 篇指南：判读后不涉及本仓的清单 `[实测：grep + 读]`

逐篇判读（全文在 `scratch/kernel-0.2.3-alpha.3/guides/`）。「不涉及」的判据是对应表面在本仓 **0 命中**
或只命中 `node_modules`：

- `tool-registry-roots`（工具执行器改根注册表）：本仓只用 `ctx.tools.register(defineTool(...))`（28 处），
  指南中被移除的 API（`setExecutor`、`register(tool,{when})`、`resolve`、`executable`、`definitions`、
  `schemas`、`ResolvedToolSet`、`ToolActivation*`、`createRunCodeTool`、`RunCodeConfig`、`executeToolBatch`、
  `maxParallel`、`ToolExecutionSource`、`reject(name,nested)`）**0 命中**；`ToolDefinition.guidance` 是新增
  可选成员（预检 note）。`tools/pre-execute|execute|post-execute` 监听器在 codegraph / hooks / rewind 三处，
  事件载荷未变（预检 declarations 无相关发现），换线日真机复验。
  > **更正（2026-12-12，真机首启）**：`schemas` 这条「0 命中」是**错的**。`plugin-archives` 有一处
  > `options.tools.schemas()`（`routes.ts:350,1752`），被写成结构切片（本地 `ToolsLike` 接口 + `ctx.get('tools')`
  > 的 `as` 窄化），所以 grep 名字与类型门禁都看不见；首次 `verify` 的真机启动把它报成
  > `/search` 的 HTTP 500（`options.tools.schemas is not a function`）。已改用注册表自己的
  > `get(name)`，并补了 `/search` 的单测（此前该路由**没有任何正向用例**）。教训归 AGENTS §9
  > 「slices 与 `as unknown as` 绕过类型门禁」——结构切片的每一次换线都要按真机 smoke 兜底。
- `conversation-focus-kinds`：`ConversationFocus` / `accepts` / `openView` 在本仓 0 命中——两个
  `conversation.view` 注册（代码图谱 Files、侧边栏 Git）走 slot，不用 request/focus。
- `general-settings-group-slots`：`settings.general.item` 只命中 `node_modules`；本仓的设置节全部走顶层
  `settings.section`。
- `slot-class-name-props`：`contextMenu.button` 与 `conversation.hero.brand.mark` 的 `className` 在本仓 0 命中
  （品牌鲸鱼画在 `conversation.hero.frame`）。
- `theme-standard-prop` / `responsive-standard-props`：本仓不手工构造 `GlobalStandardProps`/`PropsRuntime`
  （0 命中），组件测试也不渲染 slot。
- `sqlite-event-rows`：本仓不启用 SQLite Session 存储；`session-query-sqlite` 行的 config（`path`/`openAt`）
  在 alpha.3 未变。
- `time-context-reminder`、`voice-input-cloud-default`、`cua-macos-show`、`cua-windows-partial-observations`、
  `windows-cua-identities`、`forge-local-changes-head`、`forge-review-lists-host-scope`、
  `forge-viewer-list-rows`、`sdk-cordis-inspect`、`headless-session-preset`、
  `cordis-inspect-providers-host-runner`（我们只读 `cordis_inspect` 工具，C5 已覆盖）、
  `session-panel-indicators`、`invalid-tool-arguments-code`（swarm 分类的是启动错误，不是工具参数码）、
  `desktop-channel-convergence`（上游桌面应用的升级器，不是本仓的外壳）：不涉及。
- `apply-patch-default-on`：上游 `tool-fs` 默认让 `applyPatch` 跟随 `edit`，于是 profile 默认多出 `apply_patch`
  工具。本仓 overlay 不改 `tool-fs`，属于跟随上游默认（不是必改项，写在这里以免换线后被当成漂移）。
- `workspace-changes-timeout`：`workspace-changes.timeoutMs` 30 s → 3 s，慢于 3 s 的轮次不再显示改动文件卡片。
  该卡片是上游的；本仓侧边栏 Git 面板走自己的路由，不受影响。
- `factory-content-roots` / `hoc-slot-children-outlet` / `list-item-roots`：已并入 C11 的结构选择器检查。
- `bundle-row-package-selection`：C12。
- 新增 29 个包（experimental 环境/IM/朗读/TTS/帧转发/sidechat 等）：web-app bundle 只把 `ui-responsive`、
  `script-realm`、`script-realm-iframe`、`shared-texture` 四行列进来，其余仍是按需挂载；本仓不引用，无动作。

### 4.6 α3/α4 的 46 篇指南：逐篇判读 `[实测：读全文 + grep]`

全文在 `scratch/kernel-0.3.0-alpha.1/guides/`。命中本仓 **13 篇**（12 篇有动作或核对项，1 篇只记录
「不要跟着写」），无关 **33 篇**。

| 指南 | 判定 | 打到本仓哪里 / 为什么无关 |
|---|---|---|
| `α3/session-store-package` | **必改** | C13：`dsh-session` 变纯库；rewind 测试的值导入移到 `dsh-session-store`；组合行名 `session` 不归我们 |
| `α3/session-data-package` | **必改** | C13/C17：新 `ctx.sessionData` 与两个新包；我们只补 peer，不直连 |
| `α3/session-construction-data` | 记录 | C13：旧静态工厂移除；本仓 0 命中，迁移路径写进 C13 防误写 |
| `α4/session-state-map` | **必改** | C13：状态注册进 `ctx.sessionData`、cache 读面删除；改 archives 的标题查找 |
| `α4/projection-cache-cached-snapshot-options` | **必改** | C13：`cachedPredecessorTitle` / `cachedSnapshot` 删除，替代读法给了 |
| `α3/desktop-files-remote` | **必改** | C14：brand 的 reveal 平移面 |
| `α3/models-remote` | **必改** | C15：client-ui 的模型目录命名空间 |
| `α3/tool-call-parent` | **必改** | C16：codegraph 的 `exec.parent` 当 token 用 |
| `α3/chat-node-presentation-hook` | **核对** | C18：rewind 的 chat node renderer 只透传 props；类型增量由 gate 暴露 |
| `α3/cordis-emit-error-isolation` | **核对** | C18：`ctx.emit` 聚合错误；archives 的广播是 fire-and-return |
| `α3/cordis-listener-removal-snapshot` | **核对** | C18：删除后不再 dispatch；本仓无同轮自删写法 |
| `α4/session-projection-publication` | **核对** | C18：帧语义变化；本仓不订阅帧 |
| `α4/session-projection-stopped-units` | **核对** | C18：`ProjectionSnapshot` 增 `meta`/`error`；本仓无快照断言 |
| `α3/cua-application-authorization`、`cua-macos-other-spaces`、`cua-macos-window-obscured`、`cua-system-input-default`、`macos-cua-foreground-input`、`α4/cua-macos-window-watches`、`cua-windows-user-active` | 无关 | CUA 全家；本仓 0 命中 |
| `α3/desktop-three-channels` | 无关 | 上游桌面应用的更新通道（Stable/Development/Nightly），不是本仓外壳的通道 |
| `α3/directory-picker-composition` | 无关 | 我们只读 `ctx.directoryPicker.capability()`，该面在 `β:` 未变；overlay 没钉 picker |
| `α3/environment-protocol-1`、`α4/exec-host-rename`、`exec-host-ssh-bootstrap-settings`、`exec-host-ssh-node-runtime` | 无关 | `environment*` / `exec-host*` 在本仓 0 命中；上游 base/web-app 自己换行 |
| `α3/message-feedback-live-sessions` | 无关 | 本仓 0 命中 `messageFeedback` |
| `α3/pi-ai-model-catalog`、`pi-ai-request-defaults`、`α4/pi-ai-1-9-model-catalog` | 无关（一条数据面备注） | provider 默认值与模型目录归上游；`plugin-usage` 的价表是**本仓自有数据**，模型被删时只影响它自己的展示，随线看一眼即可 |
| `α3/ptc-state-loss`、`α4/ptc-bootstrap-protocol` | 无关 | 本仓不配 `launch.bootstrapPath`，0 命中 |
| `α3/session-panel-indicator-removed`、`α4/session-panel-activities-api` | 无关 | 两代面板指示/活动 API 在本仓 0 命中 |
| `α4/agent-creation-registry`、`declarative-agent-config` | 无关 | `ctx.agentLoop` / `config.agents` 0 命中；overlay 无 `agents:` |
| `α4/subagent-continuable-provider` | 无关 | swarm 只消费 provider；`β:` 的 `startActivation` / `sendMessage` / `interrupt` / `getProvider` / `listDescendants` 签名逐条未变 |
| `α4/unrecorded-session-preset` | 无关 | `agentPresets` / `agent-preset/selected` 0 命中 |
| `α4/working-directory-context-plugin` | 无关 | base bundle 自己挂新插件；本仓不写 `working-directory` 行 |
| `α4/deepseek-chat-import-bundle-retired` | 无关 | 导入入口是 web-app 的新行；外壳没有 chat-import 代码 |
| `α3/liveshare-plugin-offer-waits-for-bundles`、`α4/app-cast-frame-rate`、`forge-tool-missing-failure`、`forge-viewer-list-queries`、`session-empty-seed`、`session-data-service-binding` | 无关 | 各自表面对应包/写法在本仓 0 命中 |

### 4.7 0.3.0-alpha.1 的负面证据 `[实测]`

- **包改名与退役**：`environment{,-local,-ssh,-ssh-config}`、`client-ui-environment`、`tool-environment`、
  `fs-env`、`deepseek-chat-import` 在 `src/`、`plugins/*/src`、`scripts/`、`test/` **0 命中**
  （`git grep` 口径同上）。本仓的 profile bundle 列表只有 `dsh-base` + `dsh-web-app`
  （`src/shared/constants.ts:30`），两者都由上游自己换行。
- **0.3.0 新增包**：`app-cast`、`cua-animations`、`device-hub`、`ui-device-info`、`latest-reminder`、
  `client-ui-rewind`、`client-ui-slot-inspector`、`sdk-preset`、`im-connector*`、`bwrap`、`file-operations`、
  `host-environment` 均 0 命中；`client-ui-rewind` 未进 web-app bundle。
- **组合与 overlay**：预检 `overlay` = 6 条 override / 20 条 insert，目标行全部解析；base+web-app 共 225 行。
  写入的配置键仍合法：`web` 的 `searchProvider`/`fetchProvider`（`β:` `dsh-web/lib/types/index.d.ts:33-35`）、
  `subagent` 的 `maxActiveSubagents`（`β:` `dsh-subagent/lib/types/index.d.ts:99-104`）、
  `session-query-sqlite` 的 `path`/`openAt`、`deepseek-account` 的 `desktopPlatform`。
- **宿主握手**：`β:` 的 `apps/desktop-host/src/index.ts:179` 仍是 `{ type:'ready', url, injections }`；
  新增的 `starting` / `platform-session` / `plugin-operation` 消息对 `isHostEvent`
  （`src/main/desktop-host.ts:2023`）是未知标签→记日志并丢弃，不致命。argv 形状未变
  （`argv[2]=runtimeDir`、`[3]=projectDir`、`[4]=primaryRuntime`、`[5]=pnpm`、`[6]=nodeBin`）。
  **认证变化仍由 C1 负责**——`β:` 的 `authentication.ts` 与 alpha.1 的实测一致，没有新协议。
- **office**：`β:` 仍是 `packages/skill/skill-office/assets/office/SKILL.md` 一个技能；C3 的四处修复不变。
- **p-limit 7.3.3**（预检 `[deps]` 一条）：`3.1.0` 来自本仓 dev 树的 `electron-builder → @electron/universal →
  dir-compare`，不是内核载荷；本仓没有任何插件 import `p-limit`。换线后 `dsh-workspace` 等包自己装 7.3.3，
  **无动作**。预检这条在本仓是小版本树噪声，记在这里以免换线日当成问题追。
- **React**：上游根 devDeps 是 `@types/react ~19.3.2`，web-app 增 `ui-react` 行（共享 React 的那一份）。
  C10 的「19.3 线」表述不变，把 `@types/react` 的目标写成 `~19.3.2` 即可。

## 5 产品层决定（属业主，换线日前定）

| # | 决定 | 建议 | 依据 |
|---|---|---|---|
| D1 | 现在跟 alpha，还是等 `0.2.3-rc.1` | **已决（2026-11-22）：等到 RC 后再升线**；线上游已改到 0.3.0，目标随之改为 `0.3.0-rc.N` | §0.2：跟 alpha 等于把 alpha 内核推给用户 |
| D2 | `remote-connection` 行禁用还是保留 | **禁用**（overlay 加一行 disable） | 宿主侧注册第三个认证 provider：30 天持久的浏览器 cookie 写入凭据库，认证通过者得到 **owner** 权限的 peer，并新增匿名 `POST /?login=qr` 与配对路由（`α:packages/client/remote-connection/src/index.ts:61-63,105-112`）。client 半遇到 `dshDesktop` 标记即返回（`…/src/client/index.ts:41`），本应用的设置栏不会出现这一行——**UI 不出现，宿主侧路由却照样挂上**。绑的是 127.0.0.1，但会在系统浏览器开出第二个绕过外壳的会话。先例：0.2.1 预适配的 W11 |
| D3 | `creation-recommendations` / `plugin-recommendations` 保留还是禁用 | **保留上游默认，换线后观察** | 前者注入 `pluginManager` 与 `subagents`，点「创建」后后台生成并安装插件；后者点「启用」即改写整个 profile，可能连带唤醒连接器。与 `plugin-market`、工作台的 Creator 入口职责相邻（见 `plugin-market-boundary.md`），但这是上游默认行为，没有证据表明它与本仓冲突 |
| D4 | `plugin-ppt` 的 `/` 菜单「文档」「表格」两行 | **合并为一行 `office`** | §2.3：两行指向的技能已不存在；模块的约束是「候选名即技能名」，两行同名会撞 |
| D5 | `cli-account` / `upstream-skills` | 保留 | 默认零动作；装了 CLI 应用类连接器后才会 spawn 厂商 CLI、从 `codeload.github.com` 下载 |
| D6 | alpha.3 新增的 `agent-preset-registry` 行（base 默认 disabled）是否启用 | **先不动** | 它是「声明式 preset 选择工具/提示词/技能、同进程多组合」的另一套机制，与 `plugin-presets` 的 `.agent-presets` 目录格式不是一回事；默认关着，换线后观察上游是否把它接到 UI 再定 |
| D7 | alpha.3 起 `apply_patch` 跟随 `edit` 默认出现 | **保留上游默认** | 本仓 overlay 不改 `tool-fs`；要否决就是 `config.applyPatch: false`，等有人明确不要它再说 |
| D8 | 目标线停在 `0.3.0-alpha.N` 还是等 `0.3.0-rc.N` | **等 RC**（与 D1 同一判据） | `0.3.0` 是 minor 跳档，携带会话数据层重组与 `exec-host` 改名；alpha 上换线等于把这一整批推给用户。`0.3.0-alpha.1` 的 blocker 组与 alpha.4 相同，没有新增「必须跟 alpha 才能修」的项 |
| D9 | web-app 新增的 `deepseek-chat-import` 行（Settings → General 的导入入口） | **保留上游默认** | 该行随 bundle 来，外壳没有 chat-import 代码；导入的会话走 `ctx.agents.resume`，与我们的 profile 无关。若导入会写出带 preset 的会话，C18 的 `unrecorded-session-preset` 已判无关 |
| D10 | 上游新增 `client-ui-rewind` 包（未挂载） | **不挂、不评估替换** | web-app bundle 不列它；本仓 `plugin-rewind` 的空间是「撤回 + 锚点」，两者不是同一功能面。若上游日后默认挂载，再按 `rewind-undo-parity.md` 评估 |

另：`tool-cordis`（standard 预设新增）会把行 id、插件名、Config 状态、`packageDir`（宿主路径）与 Config 的
JSON Schema 送进模型上下文，不返回配置值。属于 §1.1 的 (a) 类，跟随上游默认。

## 6 本轮判定与已做

### 6.1 可先行项：预适配本身零代码改动

| 候选 | 判定 | 理由 |
|---|---|---|
| C2 换 `TextSearchIndex` | 不先行 | 包只发布了目标线的版本（0.3.0-alpha.1 有，rc.5 上没有） |
| C2 自带一份排序器（vendor 旧实现） | 排除 | 与模块的设计意图冲突（「与其它分组同一规则」），alpha.1 上反而排序不一致 |
| C3 菜单与技能正文改指 `office` | 不先行 | r5 上会把模型指向错误的用法，且丢失三个格式技能的指导 |
| C3 拆 `stageOfficeSkills` | 并入换线轮 | §2.3：单独做要整轮复验，对已装用户零效果 |
| C1 宿主握手 | 不先行 | 现在改会让 r5 的宿主收不到它期待的 `303` 换取 |
| **C13 / C14 / C15 / C16** | 不先行 | 四个替代 API（`getProjectionsFromCache`、`desktopFiles`、`models.catalog`、`parent.token`）在 rc.5 上都不存在；改了会当场编译不过或运行期坏 |
| **C17** 新 peer 的 devDeps | 不先行 | 三条新 peer 指向的包只在目标线发布；现在写进 manifest，rc.5 的 `npm install` 会解析失败 |
| 已删包名的注释、`data-plugin-css` 扫描模式 | 不先行 | r5 上那些事实仍成立 |

### 6.2 已做：一个与本线无关的既有缺陷（按根 `AGENTS.md` §13「缺陷即修」）

调查中发现 `plugin-ppt` 与 `plugin-rewind` 的 6 处样式引用了**主题从未定义**的变量，且没有 fallback——
`--dsw-alias-danger-primary`（ppt ×2）、`--dsw-alias-state-warning-primary`（rewind ×3）、
`--dsw-alias-state-primary-primary`（rewind ×1）。CSS 里引用未定义的自定义属性会让整条声明在计算值阶段失效，
所以品牌输入的错误边框与错误文字、撤回确认框里「用户不能漏看的那句话」的 warn 色调、隔离区「created」标签、
图标焦点环，实际都没有上色 `[实测]`：三个名字在本仓与 34 个已下载内核包（r5、α）里 0 处定义。

修法（`plugins/plugin-ppt/src/client/styles.ts:434,438`、`plugins/plugin-rewind/src/client/styles.ts:65,155,181,275`）：
ppt 改用套件通行的 `var(--dsw-alias-state-error-primary, #dc2626)`；rewind 的样式表测试禁止任何十六进制颜色
（`tests/styles.test.ts:122-126`），故只用令牌——`--dsw-alias-state-warn-label`（主题的文字语义令牌）与
`--dsw-alias-brand-primary`（套件 8 处焦点环的写法）。版本 `plugin-ppt` 0.3.7 → 0.3.8、`plugin-rewind`
0.2.1 → 0.2.2（`suiteVersion` 由 `d08aad63` 变为 `12b9efd2`），片段 `changesets/theme-token-names.md`。

验证 `[实测]`：两插件重建成功；`plugin-ppt` 套件 216/216；`plugin-rewind` 套件 **194/194（第一次跑红过 1 项，
原因是我按别处写法加的十六进制 fallback 撞了它自己的禁令，改掉后重跑通过）**；`plugin-gates` 两插件四道门全过
（0 skip）；`plugin-version-bump` 与 `changeset-gate` 根测试通过，片段用门禁自己的解析器解析通过；
`check:graph` / `check:suites:gate` / `check:slots` / `check:touchpoints:gate` 全 exit 0；
`undefined-tokens.mjs` 在 r5 与 α 两条线上扫描 1620 处 `var()`，除一条文档注释外 0 命中。颜色未在真机目视。

### 6.3 加固排期（不做，记下设计）

1. **套件级令牌门禁。** 同类缺陷已是第二次：`plugin-codegraph/tests/styles.test.ts` 的头注释记着上一次，
   当时只给那一个插件加了测试。把 `undefined-tokens.mjs` 的逻辑搬成根测试，覆盖 20 个插件与外壳；
   令牌真源取已安装主题包（只存在于插件本地 `node_modules`，CI 树上要按 `unjudged` 处理，口径同
   `check:slots`）；要排除注释行与带 fallback 的引用。
2. **载荷身份纳入 wheel 集摘要。** §2.4 的缺口：改了 Python 包集合而已装用户不重下。会牵动两步发布顺序，
   等下一次必须动 wheel 集时一起做。
3. **既有的陈旧项**（不伤用户，换线日顺手清）：`src/main/window.ts:533` 的灯箱选择器两线都匹配不到；
   `scripts/probe-drag.cjs:150` 采集的 `data-plugin-css` 事实在 r5 上就恒为 false（无断言引用）；
   `scripts/runtime-stubs/libreoffice-kit/index.js:5-9`、`scripts/build-runtime.mjs:671-673`、
   `scripts/kernel-preflight.mjs:1074` 的过期注释。

### 6.4 已做：预检的两处盲区（2026-11-23，alpha.2 复跑时暴露）

alpha.2 的两条必改项预检当时都**读成没问题**，各因为一处实现取了捷径：

- `engines` 只比大版本（`scripts/kernel-preflight.mjs` `checkEngines`）：`>=24.9` → `^24.22.3` 大版本不变，于是
  CI 的 `24.9`「合格」。改为按范围判：CI 的 `node-version` 本身就是 semver 范围（`24` 是整个大版本、`24.9`
  是一条小版本线、`24.22.3` 是一个版本），与下限无交集即 blocker。alpha.2 上现在报 `CI runs 24.9`；当前线
  （`>=22.19.0`）仍 note。
- `peers` 只比名字（`checkPeers`）：cordis 已声明就过了，而目标的范围已是 `~4.2.0-alpha.1`。改为对 cordis 一家
  （`NON_LINE`）已声明的 peer 逐 spec 判「本仓 spec 能否被目标范围会装上的版本满足」——预发布范围按其最低版本
  判（semver 只让预发布满足同三元组上带预发布的 spec，所以 `^4.1.0` 与 `4.1.0` 都够不到 4.2.0-alpha.1），稳定
  范围按交集判（`~4.1.0` 会装最新的 4.1.x，`^4.1.5` 能过）。线上的包不在此项（归 `line`）。alpha.2 上现在报
  `@deepseek-ai/cordis ~4.2.0-alpha.1 ← 本仓声明 ^4.1.0, 4.1.0`；当前线 0 条。

两处各补单测（`test/kernel-preflight.test.mjs`，17/17）；`kernel-line-regression.md` §1 的两行同步。`semver` 是根
已有的依赖，无新增。

## 7 本机 profile 供应链前瞻 `[实测]`

`npm run profiles:peers -- --kernel 0.2.3-alpha.1`（只读，`~/.dsh`）：

- `dsh-app`：**`dsh-ops` 0.5.5 在 0.2.3 线上会被启动拒绝**——peer 上限 `>=0.2.2-rc.1 <0.2.3-0`，将来的
  `0.2.3-rc.1` 同样不满足；目标线改成 `0.3.0-rc.N` 后这条不变（`<0.2.3-0` 连 0.3.0 也排除），换线日仍按
  「等作者发布兼容版，或显式 `allow-version … --accept-risk`」处理。其余 ok；`@local/dsh-sysmon`、
  `dsh-session-header`、`dsh-thinking-translator` 为本地 / git 规格，无法判定。
- `web`：全部 ok 或无法判定；`@deepseek-ai/dsh-tool-session-query` 属内核自带集合，换线日用
  `dsh plugin --profile web update …` 跟随。

换线日按 `profile-supply-chain.md` 的固定流程走：等作者发布兼容版，或显式 `allow-version … --accept-risk`。

## 8 换线日的执行顺序

1. **前提**：目标版本（`0.3.0-rc.N`，或业主决定跟的 alpha；D8 建议等 RC）在对应 dist-tag 上全量发布；对它重跑
   `npm run check:preflight -- --npm <版本>`，与本文对照后再动代码。预检自 2026-11-23 起按范围判 `engines` 与
   cordis 一家的 `peers`（§6.4），这两条不必再靠人眼。
2. **裁决** D1–D10；D2 若禁用，overlay 加 `remote-connection` 的 disable 行。
3. **先改不依赖安装的**：C1 宿主握手（认证边界，独立安全审查）；C3 拆暂存；C4 锁同步；C5 技能正文；
   C6 选择器特异性；**C9 workflow 的 Node 下限**（`ci.yml` ×2、`release.yml` ×3 → `24.22.3`）；
   **C10 React 19 的 manifest 与代码**（`react`/`react-dom`/`@types/*` 抬到 `~19.3.2`/`~19.3.0`，扫 React-18-only
   用法）；**C11 的 `/client` 改名**（98 处 import + 19 个文件的 `declare module`）。
4. **换线**：C7（含 cordis 一家的 spec 到 `~4.2.0-alpha.4`，以预检为准）。
5. **依赖新线的代码**：C2（含 client 半内联与 devDependency）、C3 的菜单行与技能正文、探针与测试夹具
   （office-menu、probe-routes、host-arg-shape、host-web、kernel-preflight）；**C12 的镜像复核**
   （suite-layer 行加载运行时副本、profile 镜像改路径行或确认为无关）；**C13**（archives 的标题查找改
   `getProjectionsFromCache`、rewind 测试改从 `dsh-session-store` 导入 `Session`）；**C14**（brand 的 seam
   改 `desktopFiles`）；**C15**（client-ui 的 `models.catalog`）；**C16**（codegraph 的 `parent.token`）；
   **C17**（8 个插件的 `dsh-session-data`、client-ui 的 `dsh-agent-default-model`、rewind 的
   `dsh-session-store` 进 devDependencies，然后清 `node_modules`/lockfile 重装）。
6. **门禁**（全部裸跑）：`npm run typecheck` → 20 个插件 `build` + `test` + `plugin-gates` → `npm test`
   （先清 `PATH` 里含 `pnpm` 的段）→ `check:graph` / `check:suites:gate` / `check:slots` / `check:touchpoints:gate`
   → `check:preflight --line-policy=exact`。
7. **runtime**：`npm run runtime:build` 与 `npm run primary-runtime:build` → 产物目录里 `node/node.exe --version`
   必须是 `v24.22.3` 或更高（C9 的验收句）→ `verify --tgz` → `check:plugins`，
   并**显式检索启动日志**里的 `patch: entry … not found`、`invalid entry options`、`invalid config`
   （后两条是新校验的文案，不在 `check:plugins` 的失败规则里）→ 探针 `probe-routes.cjs`、`probe-workbench.cjs`、
   `probe-office-menu.cjs`、`probe-whale.mjs`、`probe-settings-rail.mjs`、`probe-settings-nav.cjs`。
8. **真机** M1–M5 + 渲染面每插件判定；重点看这些：握手起得来（C1）、设置页出现在插件页后的 `close()`、
   rewind 在系统消息分节更新下的锚点、日面板间距；alpha.3 起再加：React 19 下每个注入面都画得出来
   （C10）、动态包后 `__DSH_BOOT__.entries` 三个 immediately 包在册（C11）、宫格/列表/工厂三处结构选择器
   仍命中（C11）；**0.3.0 起再加：归档列表的会话标题非空（C13）、「在文件夹中显示」打开 Explorer（C14）、
   模型页的实时目录有行（C15）、`/` 菜单之外的搜索提示计数不受 `parent.token` 影响（C16）、
   归档删除与 rewind 在 cordis 新 emit 语义下行为不变（C18）**。
9. **发布**：changesets 与插件版本 bump；载荷资产按新内核版本上传（kit 钉版不变，不走两步顺序）。
10. **收尾**：C8 文档同步；本文改 Status 并把执行记录归档到 `docs/archive/kernel-line/`。

## 9 未验证项与风险

- **没有启动过 alpha.1 / alpha.2 / alpha.3 / alpha.4 / 0.3.0-alpha.1 内核。** 所有「会不会坏」的结论来自
  已发布声明、源码与指南；握手超时、`ready.url` 不带 cookie 时的状态码、C6 的 8 px 间距、C2 内联后的菜单
  排序，全部 `[待验证]`。Node 24.22.3 下运行时与各原生模块（office kit、pty 等）的实际行为未验——上游自家
  桌面应用就是这么出的，预期满足。React 19 下 20 个插件是否有漏网的 18-only 用法（C10，`tsc` 只能看见类型面）、
  三个 client 动态包之后模块表与注入样式的实际渲染（C11）、bundle 行解析顺序下真机 profile 到底加载哪份包
  （C12）都仍未验。
- **0.3.0 新增的未验点**：会话数据层拆分后 `dsh-session-data-persisted` 与既有 JSONL 后端的组合（上游指南说
  profile 不变，但本仓 profile 是我们自己生成的，真机要确认会话列表与续聊）；`desktopFiles` 在
  Windows/Linux 上的 reveal 行为（`hostDesktop().fileManager` 有 `explorer|finder|directory` 三种，本仓只测
  Windows）；`models.catalog()` 在「模型页」的实时目录（含 provider 凭据缺失时的错误码 `models/*`）；
  codegraph 的搜索提示计数（`parent.token`）在 PTC 与非 PTC 两条执行路径下是否都按外层调用计数；
  `client-ui-rewind` 虽未挂载，但若上游把它加进 bundle，本仓的 `conversation.chat.node` 包装会与它抢同一座位
  （C18 的 watch 项）。
- **宿主构建未跑**：`tsc -b apps/desktop-host/tsconfig.json` 在 `--filter` 安装树上跨新增的 references 是否通过，
  以及 host 把 `dsh-api-workspace-files` 打进 bundle 后的运行期闭包。
- **CI 的 pnpm 是 11.7.0**，上游检出的 `packageManager` 是 11.28.5——既有偏差，进入检出后是否自动切换未验。
- **等特异性覆盖未穷举**（§2.6），这是渲染面的固有盲区，只能真机看。
- **rewind 在分节更新下的投影**（§4.2）。
- **`dsh-deepseek-auth` 行的 Config 定义未定位到**，该无 config 行能否启动未核实；上游自家 desktop 同为
  base + web-app，预期满足。
- 预检自身的盲区未变：架构位移、渲染与运行期，以及**私有宿主的契约**——C1 这种断裂今天没有任何门禁能看见，
  `test/host-arg-shape.test.mjs` 的夹具模拟的是旧约定。C1 落地时顺手让夹具跟上目标线的握手，这条盲区才收窄。
  0.3.0-alpha.1 的握手与 alpha.1 实测一致（§4.7），所以 C1 的修法一次覆盖到 0.3.0；另外三条盲区是这次新增的：
  projection cache 的**读面删除**（C13，`?.` 把失效变成空表）、`ctx.get` 的结构切片（C14/C15，type gate 看不见
  本地接口与真服务的差异）、以及 `exec.parent` 这种**同名字段换类型**（C16，只有调到它的那一个插件会红）。

## 10 未采纳的调查结论

- 「`subagent` 行在 alpha.1 新增了 `maxDepth`（默认 1）」——**不成立**：r5 的
  `packages/subagent/subagent/src/index.ts:196` 已有同一条，默认值相同。本仓对该行的 override 行为不变。
- 「`probe-drag.cjs:150` 升线后恒为 false」——不准确：该标记在 r5 上就已不存在，是既有陈旧项（§6.3）。

---

## 相关文档

| 文档 | 用途 |
|---|---|
| [`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md) | 流程判据、门禁与盲区、升线清单 |
| [`kernel-0.2.2-alpha.2-preflight.md`](kernel-0.2.2-alpha.2-preflight.md) | 上一次针对 alpha 版本的预适配（性质相同） |
| [`kernel-0.2.2-rc.2-upgrade.md`](kernel-0.2.2-rc.2-upgrade.md) | `runtime/office-skills` 暂存的来历与推迟理由 |
| [`../agents/profile-supply-chain.md`](../agents/profile-supply-chain.md) | 换线后本机 profile 的固定流程 |
| [`plugin-market-boundary.md`](plugin-market-boundary.md) | 与上游推荐/插件页重叠时的边界判据 |
