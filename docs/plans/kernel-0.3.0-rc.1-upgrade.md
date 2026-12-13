# 内核线 0.2.2-rc.5 → 0.3.0-rc.1：换线执行记录

- Status: done（**2026-12-13 已发布：runtime-0.3.0-rc.1 + 外壳 v0.21.1**，见 §8）
- Plan date: 2026-12-12（真机与审查收尾 2026-12-13）
- 上游：`dist-tags.next = 0.3.0-rc.1`（2026-12-12T14:07Z），`latest` 仍是 0.2.2-rc.5
- 设计依据：[`kernel-0.3.0-alpha.1-preflight.md`](kernel-0.3.0-alpha.1-preflight.md)（C1–C18；该文件已标 superseded）
- 流程判据：[`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)

> **预检**：`npm run check:preflight -- --npm 0.3.0-rc.1`（适配前）→ **8 blocker / 2 ADAPT / 20 note**，
> 与 alpha.4 同一组（cordis 范围落到 `~4.2.0`）；适配后同一命令 → **0 blocker / 0 ADAPT / 12 note**，
> 已安装线 `--line-policy=exact` 同样 0 blocker `[实测]`。

## 1 上游这一版相对 alpha.1 动了什么 `[实测]`

alpha.1 → rc.1 只差 21 个提交、693 个文件（+3342 / −3647）：vendor 家族落到稳定版
（cordis 4.2.0、schemastery 3.20.0、cosmokit 1.10.0），`dsh-client-ui-rewind` 整包删除
（预适配的 D10「若上游默认挂载再评估」随之作废），其余是 CUA / app-cast / session-panel 的调整，
本仓 0 引用。**但两处预检看不见的版本动了**，见 §3 的 K1、K2。

## 2 适配动作

| 项 | 动作 | 结果 |
|---|---|---|
| C7 换线本体 | 21 个 manifest 的 462 处内核 spec `^0.2.2-rc.5` → `^0.3.0-rc.1`；cordis peer `^4.2.0` / dev `4.2.0`；schemastery `^3.20.0` / `3.20.0` | `[实测]` `kernel-line --resolve` → `0.3.0-rc.1` |
| C7 安装 | 根：**删 `package-lock.json` 与 `node_modules` 后 `npm install`**；插件 20 个：删 `node_modules` 与 lockfile 后 `npm install --legacy-peer-deps` | `[实测]` 20/20 ok。保留旧 lock 时根安装 `ERESOLVE`（见 §4） |
| C1 宿主握手 | 子进程报 `starting` → 外壳生成 `randomBytes(32).toString('base64url')`，回 `desktop-auth`，该 secret 即 cookie `dsh-desktop-session=<secret>`；`authenticateHostWeb` 保留为旧线回滚路径 | `[实测]` `host-web` 11/11、`host-arg-shape` 全过（夹具改为新协议并断言 secret 不进日志） |
| C2 `rankByName` | `plugin-ppt` 改用内核 `TextSearchIndex`（`@deepseek-ai/dsh-util-text-search`，每次查询对 3 行建索引）；`plugins/build-lib.mjs` 新增 `inline` 选项把该包**打进 client 半**（它不在浏览器模块表里） | `[实测]` 构建产物不再 `require` 该包，类在 bundle 内 |
| C3 office 单技能 | `/` 菜单 4 行 → 3 行（`office` / `dsh-pdf` / `dsh-ppt`，新词条 `menu.office.*`）；ppt/pdf 技能正文改指 `office`；`stageOfficeSkills`、`OFFICE_SKILL_NAMES`、`officeSkillsCheckout` 整体删除，`split-runtime-layers` 的 `META_ENTRIES` 去掉 `runtime/runtime` | `[实测]` 插件套件与探针夹具同步；ppt 套件改读已安装包的 `assets/` 作为「内核实际装了什么」 |
| C4 pypdf | 主运行时锁补 `pypdf 6.21.4`（通用 wheel 一条） | `[实测]` 与上游锁逐项一致 |
| C5 Creator 技能 | `cordis_inspect_list` / `_query` → 单个 `cordis_inspect`（含 `{ query: { … } }` 写法） | `[实测]` workbench 套件 |
| C6 日面板间距 | `plugin-todo` 日面板 body 的 `margin-top: 0` 重述为 (0,3,0)，压过内核晚注入的 `.header + .body` | `[静态]` 真机目视见 §5 |
| C9 Node 下限 | `ci.yml` ×2、`release.yml` ×3 → `24.22.3`；`AGENTS.md` §2 同步 | `[实测]` 文本替换 |
| C10 React 19 | `react` / `react-dom` → `^19.3.1`，`@types/react` → `~19.3.2`，`@types/react-dom` → `~19.3.0` | `[实测]` 20 个插件 typecheck 全过；套件内无 React-18-only 用法 |
| C11 `/client` | 89 个文件 127 处 `dsh-client-ui-slots` / `-primitives` 根 specifier → `/client`；15 条「source rule」测试正则同步 | `[实测]` codemod 后 0 处根 specifier 残留 |
| C13 归档标题 | `cachedSnapshot` → `ctx.sessionProjections.getProjectionsFromCache(header, ['title'], { acceptLowerFormatVersion: true })`；rewind 三处测试的 `Session.create` → 新夹具 `tests/session-fixture.ts` | `[实测]` archives / rewind 套件 |
| C14 reveal | `ctx.sessionController.openWorkspacePath` → `ctx.desktopFiles.open({ path, action: 'reveal' })` | `[实测]` brand 套件 |
| C15 模型目录 | `api.session.modelCatalog()` → `api.models.catalog()` | `[实测]` client-ui 套件 |
| C16 搜索提示上限 | `exec.parent` → `exec.parent?.token`（0.3.0 起 `parent` 是 `{ token, host }`） | `[实测]` codegraph 套件 |
| C17 新 peer | 8 个插件加 `dsh-session-data`、`plugin-client-ui` 加 `dsh-agent-default-model`、`plugin-rewind` 加 `dsh-session-store`、`plugin-archives` 加 `dsh-session-projection`（均 devDependencies） | `[实测]` 预检 `peers` 0 新增 / 0 越界 |
| C18 行为面 | 不改代码：type gate 未报 `ChatNodeViewProps` 增量；archives 的 emit 为 fire-and-return | `[实测]` 20 个插件 typecheck |

## 3 预适配没写到、执行时发现的五处

| # | 发现 | 处理 |
|---|---|---|
| K1 | **`DESKTOP_OFFICE_KIT_VERSION` 必须从 0.2.3 抬到 0.2.5。** 预适配 §4.4 写「kit 仍精确钉 0.2.3、不走两步顺序」只对 alpha.1 成立：alpha.3 已到 0.2.4、0.3.0 到 0.2.5。构建用 `overrides` 把 kit **强制**成这个常量，不改就会让为 0.2.5 构建的 office 提供方跑在 0.2.3 的引擎上，而它在首次使用时才解析 kit，类型门禁与启动都不报 | `scripts/kernel-line.mjs` → `0.2.5`；预检新增第 9 项 `office-kit`（常量 vs 目标 `dsh-office-kit` 的依赖），配单测 |
| K2 | **主运行时锁里的 Node 也是 Node。** C9 只提了 workflow；`scripts/primary-runtime-lock.json` 自带一份 Node（24.21.0），内核下限已是 `^24.22.3` | 抬到 24.22.3，四个目标的 sha256 取自 nodejs.org 的 `SHASUMS256.txt`（win-arm64 上游锁没有这一项，按官方校验和补） |
| K3 | **swarm 用的是 `prepareContinuable` 的「存在性」。** 预适配 §4.6 判「swarm 只消费 provider，签名未变」漏了两处能力判断；0.3.0 把它换成了声明式标志 | `provider?.prepareContinuable !== undefined` → `provider?.continuable === true`（两处 + 三个测试夹具） |
| K4 | **两个「导出还在不在」的门禁对 `/client` 导入失明。** `scripts/lib/kernel-exports.mjs` 只读包根，而 0.3.0 起三个 client 包的根是只导出 `apply` 的 Host 入口：`plugin-kernel-imports` 把它们全记成「未安装、不判」，`kernel-surface` 报该包「导出 1 个名字、0 个在用」 | 助手改为子路径感知（`splitKernelSpec`、`exportsOf(dir, subpath)`、`exportsAcross`，声明文件跟 `export * from`）；现在判 30 个运行期名字、全部在 |
| K5 | **`ctx.tools.schemas()` 已被移除，`plugin-archives` 的 `/search` 每次 500。** 只有真机 smoke 看得见：调用点在结构切片后面（本地 `ToolsLike` + `ctx.get('tools') as`），grep 名字与类型门禁都不报；预适配 §4.5 的「`schemas` 0 命中」因此是错的 | `ToolsLike.get(name)`（注册表 0.3.0 的公开解析）替代，可用性探测单独 `try`（根未加载时答 false，不把搜索变成 500）；补 `/search` 单测——此前该路由没有正向用例 |
| K6 | **`webServer` 路由的栅栏从「路由属主」移到了服务端。** 同一条 prefix 路由，0.2.2-rc.5 上无 cookie / 异源都拿到 200 正文；0.3.0-rc.1 上答 401 / 403（探针 S5b 实测）。这是上游硬化，但它推翻了 W14 决策的依据 | 决策**重做并保留**（套件路由仍走 Connection 载体，理由改为「carrier 是每种组合都保证存在的接缝」）；W14 note 记在 `workbench-hub.md`，探针 S5b 改写为守当前契约 |
| K7 | **工作台的卡片框在 0.3.0 上整片消失。** 0.3.0 的 list 槽在 outlet 锚点与卡片之间多了一层每行锚点（`data-slot-item`，同样 `display:contents`），而卡片框的规则只认 `[data-slot] > *`，于是框落在那一层无盒子的锚点上被丢弃——探针 A3b 实测卡片 padding/border/radius/background 全为 0 | 规则改成两条臂（旧的 `> *:not([data-slot-item])` + 新的 `> [data-slot-item] > *`），回滚到 0.2.x 仍生效；hover 与 reduced-motion 同步 |
| K8 | **kit 0.2.5 的 Linux 引擎改了名。** 0.2.3 的 Linux 只有共享的 `libreoffice-kit-wasm`；0.2.5 换成 `libreoffice-kit-linux-<arch>-glibc`，不再发 wasm。构建按 `<platform>-<arch>` 推名字，于是 Linux 回落到 `wasm` 并在载荷装配时报「no libreoffice-kit-wasm engine was installed」——CI 的 Linux cell 首轮因此红 | 引擎名改为问 kit 自己的 `optionalDependencies`（linux 依次试 `<native>` / `-glibc` / `-musl` / `wasm`），没有引擎可发的目标在装配前就拒绝并点名；对真实 0.2.5 manifest 实测四个目标各选中正确引擎 |

发布首轮还让**版本计数器门禁**抓到一处本该抓到的事：`/client` codemod 改了 `plugin-usage` / `plugin-rewind` / `plugin-effort` 的 client 源码而版本未动，
门禁（`test/plugin-version-bump.test.mjs`）按「改代码必须同 commit 抬版本」拒绝——三个各加一位（`0.3.4` / `0.2.5` / `0.2.9`），
changeset 的插件清单同步扩到 12 个。**`suiteVersion` 因此从 `2cbea8fb` 变为 `c9a281d9`**（下文 §5/§6 已按新值记）。

另有两处是依赖自身漂移、被这次重装暴露的，与内核无关但一并修在源头：

- `fflate@0.8.4`（2026-12-07 发布，在 `^0.8.2` 范围内）在**普查阶段**就拒绝「中央目录谎报大小」的包，
  不再走到本仓的 `zip.sizeMismatch`。拒绝本身更早了；presets 的两条测试改为接受两种拒绝码。
- 预检「one line」测试把 `0.2.2-rc.1` / `0.2.2-rc.99` 写死，换线后两者都在线下方。改为按跟随线推导。

### 3.1 审查后的修正（安全面，2026-12-13）
握手改的是认证边界，按根 `AGENTS.md` §7 走了一轮安全专项审查。结论：**握手本身通过**（无 P0/P1——secret 用
CSPRNG 生成、每子进程一次、`child.send` 失败拒绝启动、cookie 只发往子进程自己的 loopback origin）。
四条待处理项已逐条回代码核对并修：

| 级别 | 问题 | 修复 |
|---|---|---|
| P2 | `scripts/probe-routes.cjs:731` 把活的 `dsh-desktop-session=<43 字符 secret>` 打进 stdout，而探针自己的 `redact()` 只认 `token=` 与 `dsh-auth-*` —— 同批文档正写着「secret 不会出现在日志行」 | `redact()` 增加该 cookie 名；用探针会打印的四种形状实测两代 cookie 都脱敏、普通行不动 |
| P3 | `starting` 分支把 IPC 错误的 `error.message` 拼进用户可见的失败文案；上游桌面应用明确丢弃 IPC 错误 | 文案改固定句，原始原因经 `redact()` 进日志 |
| P3 | `src/main/redact.ts` 不认 `dsh-desktop-session=`（旧线 `dsh-auth-*` 同样不认，既有缺口） | 加两条规则 + `test/log-redaction.test.mjs` 三个断言 |
| P3 | `stop()` 不清 `desktopAuthSecret`（只有 `resetAttempt()` 清）；同实例再启动会带着旧 secret 构造 cookie | `stop()` 一并置 `undefined` |

同一轮补了那份审查指出的测试缺口：**旧线回滚路径原先没有外壳级覆盖**。`host-arg-shape` 的 web 夹具新增
`FAKE_WEB_CREDENTIAL=legacy` 模式（不发 `starting`、报带 token 的 URL、303 换 cookie），新用例断言外壳走
token 交换、cookie 只来自交换、token 不进日志。复验：`host-arg-shape` 24/24；根套件 799 项 / 0 失败。

整体代码审查（同日，另一路只读）结论 `APPROVE_WITH_COMMENTS`、无阻塞项。两条 P2 与若干 P3 已逐条核对并修：

- **归档标题没有任何测试**（P2）→ `routes.test.ts` 的 scenario 增加 `projections` 注入，新用例断言读面的
  **入参**（`['title']` + `acceptLowerFormatVersion: true`）与标题真的出现在 `/list`；另留「无 seam → 空标题、
  仍是 200」的对照。`plugin-archives` 套件 162 项。
- **`check:preflight` 的 `engines` 在已安装树上读到 vendor 桩的下限**（P2）→ 候选限定为 `@deepseek-ai/dsh*`
  （排除 vendor/平台包）。现在已安装线如实提示「目标的 `dsh` 不声明 engines」，而 `--npm` 模式读出真实的
  `^24.22.3 || >=26.13.1`——修复前它报 `>=22.19.0`，永远看不见 CI 的 Node 太低。
- **`plugin-archives` 新增的 `dsh-session-projection` 是死依赖**（P3）→ 补 `import type {} from …`（本仓的
  Context 合并惯例），未来改名会变成类型错误。
- **`start()` 不保证可重入**（P3）→ 开头清一次 `desktopAuthSecret`（`stop()` 已清，这是契约补齐）。
- **预检测试的 older/newer 在稳定 `X.Y.0` 线自相等**（P3）→ 稳定线步 patch，patch 为 0 时溢出到上一 minor。
- **ppt 的 bundle 断言过拟合 esbuild 输出**（P3）→ 改为标识符级；真规则仍由安装在宿主的 `TextSearchIndex` 实跑。
- `session-fixture` 的 peer 数注释改正；`slot-registrations` 的两个**测试夹具**保留根 specifier（它们验的是扫描器
  也接受旧写法，与源码形态无关）。

真机首启还暴露了**三个探针自身的缺陷**（产品无碍，均已修）：`probe-office-menu` / `probe-workbench` 的
`--kernel` 模式读的是探针自己的解包槽而不是解析到的树（任何 `--kernel` 运行都会拒绝真实内核）；
`probe-workbench` 的「另一行」选择器会点到每行的取消固定按钮（两代内核都有这个控件，选择器一直脆）；
它的空态断言要求「注册表为空」，而 `plugin-todo` 无条件注册卡片——**该断言在两条线上都不可能成立**
（0.2.2-rc.5 的 todo 0.1.3 同样注册），已改为断言可达事实：被抑制的卡片消失、另一个域的卡片仍在、
有注册项时不画空态。

## 4 门禁 `[实测]`

| 门 | 结果 |
|---|---|
| `npm run typecheck`（外壳） | exit 0 |
| 20 个插件 typecheck | 20/20（`plugin-brand` 无 typecheck 脚本，`tsc --noEmit` 直跑 exit 0） |
| 20 个插件 `build` + `test` + `plugin-gates` 四道门 | 20/20 / 20/20 / 20/20 |
| `npm test`（根） | 首轮 798 项（797 过、1 跳）；§3.1 与审查修正后复跑 **799 项 / 798 过 / 0 失败 / 1 跳过**（需真实控制台的 `DSH_APP_TERMINAL_REAL_SPAWN`，与本轮无关） |
| `check:slots` / `check:graph` / `check:touchpoints:gate` / `check:primitives` | 全部 exit 0 |
| `check:suites:gate` / `check:suites` / `check:surface` | 全部 exit 0 |
| `check:preflight --line-policy=exact` | **0 blocker / 12 note**（修 `engines` 后该 note 如实报「目标的 `dsh` 不声明 engines」） |
| `check:preflight -- --npm 0.3.0-rc.1` | **0 blocker / 12 note**（`engines` 读到真实下限 `^24.22.3 || >=26.13.1`，`office-kit 0.2.5` 一致） |
| `plugin-version-bump` + `changeset-gate` 根测试 | 24/24 |

根安装的一个坑：**换线必须删根 lockfile**。保留旧 lock 时 `npm install` 先试图调和两棵树，
在旧线的 `dsh-api-settings-controller@0.2.2-rc.5` 与新 `cordis@^4.2.0` 之间报 `ERESOLVE`，
一个包都不会重新解析。已写进 `docs/agents/build-and-release.md` §3。

## 5 真机 `[实测 2026-12-13]`

本机没有 0.3.0-rc.1 的运行时，先 `node scripts/build-runtime.mjs win32 x64` 打了一份
（打进去的是本机 Node 26.13.1，满足 `^24.22.3 || >=26.13.1`；CI 产物是 24.22.3）：

```
runtime-dist/dsh-runtime-win32-x64-0.3.0-rc.1.tgz   138.7 MB, 24536 files, sha512 1bdbb756…
runtime-dist/office-payload-win32-x64-0.3.0-rc.1.tgz  74.9 MB, version 0.2.5, sha512 7aef8ede…
manifest: dshVersion 0.3.0-rc.1, suiteVersion 2cbea8fb（K8 修好、三个插件抬版本后为 c9a281d9，本机未再重打；发布以 CI 产物为准）
```

| 检查 | 结果 |
|---|---|
| `npm run verify -- --runtime <解包树>`（真实内核 + 包内套件，61 项） | **all checks passed**。首轮在这条命令上抓到 K5（归档 `/search` 500），修后重跑全过 |
| `probe-routes.cjs --kernel <树>` | **PASS（32 checks）**：A1 走的是新凭据路径（`dsh-desktop-session`）、S5b 记为服务端栅栏（K6） |
| `probe-office-menu.cjs --kernel <树>` | **PASS（29 checks）**：三行 Office 菜单、`/office` 单一 token、相邻与顺序 |
| `probe-workbench.cjs --kernel <树>` | **PASS（53 checks）**：卡片框落在卡片上（K7）、A5/A5b 的离开与返回、B 系列会话入口 |
| `probe-launch-folder.mjs --kernel <树>` | **PASS（22 checks）**：`ctx.workspaces` / `ctx.uiWorkspace` 两个接缝仍在（探针此前在 rc.5 上因只认双引号而误报，已修） |
| 隔离 `DSH_HOME` 的 `npm run dev` | 进入主界面：`kernel line moved 0.2.2 → 0.3.0; the window's stored client state was reset`、`web transport ready at …`、无 `did not activate` / 加载失败 / 异常行；profile 与 suite layer 在隔离 home 内自建 |

所有“会不会坏”的结论到这一步都有真机证据；发布与提交已在同日完成，见 §8。

## 6 发布影响

- 行为变化的 12 个插件已各加一位版本（`changesets/kernel-0.3.0-rc.1.md` 列全）：
  archives 0.2.8、brand 0.2.9、client-ui 0.6.9、codegraph 0.3.4、pdf 0.3.2、ppt 0.4.2、
  swarm 0.9.8、todo 0.1.5、workbench 0.1.3；发布首轮后 usage 0.3.4、rewind 0.2.5、effort 0.2.9 补入
  （`/client` codemod 改了它们的 client 源码）。`suiteVersion = c9a281d9`。
- **办公载荷版本随 kit 变为 `0.2.5-py3.12.14`**（K1）：新运行时要求它，而载荷资产随 runtime
  发布一起上传——所以「先发 runtime、后发外壳」这次不是惯例而是硬前提；顺序本身没变。
- 已装用户的载荷身份不含 wheel 集与 Node（`officePayloadVersion` 只看 kit 与 Python 版本），
  所以**已经装过 `0.2.5-py3.12.14` 的机器不会因补 pypdf / 抬 Node 而重下**——这与 0.2.3 时
  同一个已知缺口（预适配 §2.4），这次不扩大。
- 本机自建的产物（`sha512 1bdbb756…`，Node 26.13.1）只用于验证，**不发布**；发布由 CI 在
  24.22.3 上重打。

## 7 产品层决定（按预适配 §5 的建议落定，业主可推翻）

- **D2 已落：overlay 禁用 `remote-connection` 行。** 上游 rc.1 的 web-app bundle 仍带这一行且无守卫：
  它在壳自己的凭据之外再注册一个认证 provider（配对浏览器得到 30 天 cookie 与 **owner** 权限的 peer，
  宿主多出匿名配对路由），而它的 client 半在桌面上不显示任何设置行。要重新启用是一个产品决定，
  删掉那一行即可，UI 仍然不会出现。
- D8（等 RC 再换线）：rc.1 已在 `next` 上，满足。D9（保留 `deepseek-chat-import` 默认行）、
  D10（上游 `client-ui-rewind`）：后者在 rc.1 已整包删除，D10 作废。D3 / D5 / D6 / D7 保留上游默认。
- C12「profile 镜像改路径行」**不做**：核对后，本仓的镜像（`mirrorRuntimeIntoProfile`）搬的是**包**，
  给 frames 线的宿主解析用，不写任何 loader 行；bundle 行的包解析顺序变化对它没有影响。
  `process-rules.md` 的「镜像拥有 PACKAGES」一条仍然成立，不改。

## 8 发布记录 `[实测 2026-12-13]`

提交：`5bd5c45` 换线、`2f4e635` 引擎选择、`6963e28` 执行记录、`c301fcc` 版本与 changelog；
`main` 与 `v0.21.1` 已推送，推送后的 CI 49058695436 全绿。

- **runtime 先发**（run 49059809067，workflow_dispatch）：六 cell + mirror-runtime 全绿，
  `app` 作业按设计 skipped。六份 `manifest-<cell>.json` 全部 `dshVersion 0.3.0-rc.1`、
  `suiteVersion c9a281d9`；win32-x64 的 sidecar 与 manifest `integrity` 一致；tarball 内 20 个
  `@dsh-app` 插件版本与 §6 清单逐一对上；六份 `office-payload-<cell>-0.3.0-rc.1.tgz`
  （win/mac `0.2.5-py3.12.14`、linux `0.2.5`，引擎 `linux-<arch>-glibc`）与 `.sha512`、`.json` 齐；
  release 保持 prerelease。
- **外壳随后**（tag `v0.21.1` → run 49062116948）：`prepare-release`、`resolve`、四个 `app` cell 全绿，
  runtime 六 cell 与 runtime mirror 按「完整 runtime 已存在」跳过；四个 cell 的日志各自打印
  `bundled kernel: dsh-runtime-<cell>-0.3.0-rc.1.tgz` 且 `bundled manifest matches the packaged target`。
  draft 21 个资产；`gen-release-notes.mjs v0.21.1` 生成双语 notes 后以 `--notes-file` 发布。
- **ModelScope 镜像**：发布触发的首次 run 49062998490 在下载资产阶段被 GitHub CDN 的
  `stream error: PROTOCOL_ERROR` 打断（瞬时故障，与内容无关）；按清单回填
  `gh workflow run publish-mirror.yml -f tag=v0.21.1`，run 49063138289 `OK`：21 个文件镜像成功、
  `releases/latest/` 清掉 17 个 0.21.0 旧文件、`releases/archive/0.19.2/` 按保留策略删除。

