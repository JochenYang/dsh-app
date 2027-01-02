# 内核线升级的开发回归

> 本文是**流程**文档：跟随的内核线变动时，从静态扫描到真机回归的完整动作、判据与记录规则。
> 单次升线的调研结论与执行台账写在 `docs/kernel-<版本>-*.md`，本文不重复那些数字。
>
> **证据标记**：`[实测]` = 命令真跑过、有可复现输出；`[静态]` = 源码或配置阅读；`[待验证]` = 推断，未经执行。
> 任何条目标记为未验证时，不得据此下"已适配"的结论。

## 0 三条前提 `[静态]`

1. **只跟一条内核线。** 根 `package.json` 的 `@deepseek-ai/dsh*` 规格是唯一真源
   （`scripts/kernel-line.mjs`），19 个插件的 peer/dev 随它一起动。因此本项目**不采用**
   跨宿主世代的运行时兜底链（旧名字 → 新变体）：那会让"名字没了"这类断裂永远不报，
   把唯一真源变成两个。兼容性靠同步升级，不靠运行时分支。
2. **编译绿不等于运行绿。** 类型门看不见三类断裂：内核停止导出的具名导出（编译期是
   `undefined` 形状）、loader 组合层的行 id 漂移、以及客户端注册面在渲染时才抛。
   本项目的多数真实故障属于后两类。
3. **回归的目的不是重复编译器的工作**，而是覆盖编译器看不见的面。每加一条门禁，先问它
   能看见什么别的门禁看不见的东西；答不上来的断言不加。

---

## 1 升线前：预检 → 七类接触面扫描

### 1.0 预检脚本（升线的第一步，不是选做）

拿到目标版本后，**先跑预检，再动任何代码**。`npm run check:preflight` 把「目标线会对我们做什么」
编成十二项检查一次跑完；它替代的是过去每轮临时写在 `scratch/` 里的那几个脚本
（`resolve.mjs` / `diff.mjs` / `decl-diff.mjs` / `shapes.mjs`）。

三步固定动作 `[实测]`：

1. **跑**。上游刚打 tag、还没装的时候用检出，已经发布的时候用发布版（后者能给出声明级 diff
   与 payload 影响面）：

```sh
npm run check:preflight -- --dir <目标 tag 的检出>      # 离线，不下载
npm run check:preflight -- --npm <目标版本>             # 下载 + 校验 sha512
```

2. **清零 blocker**。blocker 不为 0 时不进入第 2 节：每一条要么在这一轮解决，要么写成
   「已知并接受」进台账（§7.2），写清为什么可以带着它升线。`ADAPT` 行逐条读，读完再决定
   要不要改代码；`note` 只在它解释了一个判断时才保留。
3. **落到记录里**。把命令、结果计数（blocker / ADAPT / note）和每一条 blocker 的裁决写进
   本轮记录的 `预检` 字段（§7.1）——没有这一栏的升线记录，下次没人知道该不该信它的结论。

已经升过线想复算当时会不会被发现，用基线参数按原本方向重跑：`--baseline-dir` / `--baseline-npm`
把比较的另一侧换成旧线（两侧要同类）。rc.2 那一轮的复算结果在
[`../archive/kernel-line/kernel-0.2.2-rc.2-upgrade.md`](../archive/kernel-line/kernel-0.2.2-rc.2-upgrade.md) §15。

退出码是判据：`0` 无 blocker、`1` 有 blocker、`2` 参数或输入错误；`--json` 给机器读。**它看不见的**：某个包新增
职责这类架构位移、以及渲染与运行期行为——前者只能读变更说明，后者进第 5、6 节。

**CI 里也跑一份**（`gate` job，排在逐插件安装之后，见 `docs/agents/testing.md`）。这个事实改变两件事：

- 升线不再是发现问题的唯一时机：某个插件被单独重装成脏拷贝、或者内核包停止导出我们 import 的符号，
  当个 PR 就会红。
- 反过来，它在 CI 里跑的是默认 `floor` 策略：**低于**跟随线的拷贝一律拦，**高于**它的只报 note。
  所以上游发版那天，PR 上会出现「N 个包已经领先跟随线」的 note——那不是失败，是提示该做本节的
  第 1–3 步了。想在发版前确认完全没有混线，在本地用 `--line-policy=exact` 跑一次。

| 检查 | 问的问题 | 能看见的断裂 |
|---|---|---|
| `line` | 我们消费的每个包是否落在同一个版本；**低于**跟随线的拷贝一律 blocker，**高于**它的是「该 bump 了」的 note（`--line-policy=exact` 下升为 blocker） | 脏拷贝静默赢得解析、上游发版后插件树按 `^` 先行 |
| `published` | 目标线是否还发布这些包 | 改名（`dsh-office-to-pdf` → `dsh-office-kit`） |
| `engines` | 目标的 `engines.node` 下限 vs CI 的 Node，按**范围**判（CI 的 `24.9` 是一条小版本线，`24` 是整个大版本） | 打包进运行时的 Node 低于内核要求；2026-11-23 前只比大版本，`0.2.3-alpha.2` 把下限从 `>=24.9` 抬到 `^24.22.3` 时读成「没问题」 |
| `exports` | 我们 import 的每个具名导出是否还在 | 内核删掉具名导出（编译期是 `undefined`） |
| `declarations` | 同一符号的签名是否变了 | 返回类型/必填字段增减（`SubagentActivation` 多了必填 `name`）；纯新增可选成员降为 note |
| `slots` | 注册的每个 slot id 是否还有声明 | 座位退役 → 静默无操作 |
| `services` | `ctx.<id>` 用到的宿主服务是否还在 | 服务改名（`officeToPdf` → `officeKit`） |
| `overlay` | overlay 改的每一行是否还有目标；insert id 是否撞行 | 补丁成为静默空操作 / 重复挂载 |
| `skill-office` | 两处技能名单 vs 包自带名单 | 7 → 4 那次（构建与启动各拒一次） |
| `deps` | 目标精确钉住的传递依赖，本地是否是那个版本 | `zod` 4.4.3 → 4.6.6（投影的 `ZodType` 缺方法） |
| `peers` | 目标**新增**的 peer，本仓 manifest 是否声明了；以及对 cordis 一家（`NON_LINE`）**已声明**的 peer，本仓的 spec 与目标要求的范围是否有交集（预发布范围按其最低版本判：`^4.1.0` 够不到 `~4.2.0-alpha.1`） | `--legacy-peer-deps` 不装 peer → 打包期 "Could not resolve"；范围判空 → 类型门禁按 4.1.0 查、内核跑 4.2.0（2026-11-23 前只比名字） |
| `payload` | 哪些包真的变了、变了多少文件（需 `--npm`） | 决定先看哪里 |

**实测**（2026-11-12，0.2.2-rc.1 → rc.2，用换线前的仓库快照当被测树，两侧都是检出）：
5 个 blocker 命中当轮手工查出的 4 处代码级断裂——`dsh-office-to-pdf` 不再发布、服务
`officeToPdf` 消失、`skill-office` 两处名单各差 3 个、`dsh-llm` 新增 peer `dsh-error`；
外加 5 条声明变化（其中 `SubagentActivation` 新增**必填** `name` 即 `startActivation`
那处改动，另 3 条纯新增可选成员降为 note）。**漏检两类**，都在上面表里无从查起：
`zod` 的传递版本错位（本轮 `deps` 补上，同一轮重跑已能看到 `zod 4.4.3 ← dsh-agent`）、
以及「某个包获得了新职责」这类架构位移（rc.2 的 `mcp-manager` 接管 servers 配置）——
后者没有任何符号消失，只能靠读变更说明。渲染结果与运行期行为同理，仍然只能进真机。

### 1.1 七类接触面扫描

预检扫的是**目标线的声明与清单**；这一节扫的是**我们自己的代码里从哪些角度接触内核**，
两者不互相覆盖。

升线前先做一遍**只读**扫描，得到一张"这次变动可能打到我们哪里"的表。扫描不证明兼容，
它的价值是保证该问的角度都问过，而不是每次靠人重新想一遍从哪些角度问。

| # | 接触面 | 我们仓库里的对应面 | 扫描特征 |
|---:|---|---|---|
| 1 | 组合层补丁行 | `plugins/dsh-app.patch.yml`（唯一的 overlay） | `patch\.yml`、`patchedDependencies` |
| 2 | 会话事件与持久事件 | 插件 host 半的事件监听、会话投影 | `SessionEvent`、`session/event`、`ctx\.on\(`、`subscribe\(` |
| 3 | 服务探测与 Remote | `inject` 列表、`ctx.get(...)`、`ctx.remote.*` | `inject`、`ctx\.get\(`、`ctx\.remote`、`@Remote` |
| 4 | 宿主目录直读写 | profile 镜像、办公载荷、日志目录 | `DSH_HOME`、`\.dsh[/\\]`、`profiles[/\\]`、`homedir\(` |
| 5 | 客户端注册面与工具注册 | 各插件 `src/client/*`、`ctx.tools.register` | `ctx\.slots\.`、`__ModuleLoader__`、`ctx\.tools\.register` |
| 6 | 自定义 HTTP / DOM / CSS 通道 | `ctx.connection.fetch.register` 路由、注入样式 | `connection\.fetch\.register`、`createServer\(`、`MutationObserver`、`data-plugin-css` |
| 7 | 子进程与输出解析 | 插件里 spawn 的外部命令、runtime 构建 | `node:child_process`、`spawn\(`、`execFile`、`execFileSync` |

**执行方式** `[实测]`：跑 `npm run check:touchpoints`。模式表在 `scripts/touchpoint-patterns.json`，
扫描器在 `scripts/check-touchpoints.mjs`，输出按类列出命中位置，分三类优先级排序：
`plugins/` 与 `src/`（升线真正会打到的地方）在前，`scripts/` 与 `test/` 在后。当前扫 738 个
文件，七类全部有命中。

命令的两种形态：

```sh
npm run check:touchpoints         # 报告，永远 exit 0
npm run check:touchpoints:gate    # 额外断言：每一类都还有命中
```

`--check` 断言的**不是**“没命中就是好”，而是“模式表没跟代码脱节”：某一类命中为 0 时
报错，因为那说明模式失效了，而不是那个面没被用到。这是扫描器能对自己证明的**唯一**一件事，
其余判断仍然留给人 `[实测]`（清空任一类的模式即 exit 1）。

**边界**：扫描是启发式的。零命中只说明“当前特征没扫到”，不说明解耦良好；依赖与配置要另外
核对，构建、真实挂载与功能冒烟仍然必做。扫描排除 `node_modules`、`dist`、`lib`、`.test-dist`
与生成产物，也不扫 Markdown——散文里提到一个接触面不等于代码里有这个接触面。

两个已修正的假阳性源 `[实测]`，改模式表时别退回去：
- **锁文件与模式表自身不入报告。** 插件本地的 `package-lock.json` 是 gitignore 的安装残留；
  模式表会**匹配到自己**（它的条目就是要找的正则本身），不排除就会把扫描器当代码报出来。
- **YAML 的整行注释同样要剥离。** `scripts/lib/strip-comments.mjs` 只懂 JS 的 `//` 与 `/* */`；
  overlay 主要是解释行的散文，不额外处理 YAML 时实测 38 处 yml 命中里有 10 处是注释。

---

## 2 机器可查的断言

### 2.1 具名导出是否还在（已有）

`test/plugin-kernel-imports.test.mjs` 检查套件在运行期从 `@deepseek-ai/*` 导入的每个具名
导出，在**已安装的这条线**里是否真的导出。它解析仓库自己的 `node_modules`，不需要内核树、
不需要网络，属于快 CI 门。

它防的是：`import { IconX } from '…/primitives'` 类型检查通过，运行时是 `undefined`，
客户端整块渲染成 `Element type is invalid`。这是本项目**已经发生过**的故障形态。

### 2.2 注册面（已有）

**往未声明的 slot 注册会抛；往已退役的 slot 注册是静默无操作**——不报错、不渲染、没有日志。
两者都不在编译期，但**可以从已安装的这条线静态判定**：内核把座位声明在 `SlotMap` 接口里，
声明随包一起发布。

```sh
npm run check:slots
```

`scripts/check-slot-registrations.mjs` 把两边的声明取并集后逐个判定我们客户端半的每一次
`ctx.slots.inject` / `ctx.slots.register`。当前 14 次注册全部解析成功 `[实测]`。

三个设计点 `[实测]`，改这个检查器时不要丢：

- **声明必须在 `interface SlotMap { … }` 块**内才算声明。同一个 id 也会出现在
  `children: { … }` 表和若干 `ctx.slots.*(…)` 调用里；只查“文件提没提 SlotMap”会让检查
  变成不可证伪——实测删掉声明后它仍然报通过。块内匹配要数括号，不能用懒惰正则（懒惰的
  会在第一个条目的 `}` 就停）。
- **我们自己的插件声明的座位也算。** `plugin-client-ui` 在自己的 `declare module` 里声明
  `settings.dsh-app-maintenance.tab`，`plugin-presets` 注册进去；只读已安装包会把这两处
  误报为未声明。
### 2.2.1 一个真实的判定边界：声明是跨 tree 的并集

检查器把**根作用域与每个插件本地 `node_modules`** 里的 `SlotMap` 取并集。后果有两个方向，
两个都实测过 `[实测]`：

- **偏宽的一面**：插件本地可能留着另一个包的旧副本。只把根那份改掉，座位仍然被解析
  （`plugin-archives/node_modules/@deepseek-ai/dsh-client-ui-settings` 里还有一份），检查器
  会报通过——这不是假阴性，而是“那个副本还能提供服务”的**正确**结论。
- **真正退役时会报**：把**每一份**副本里的座位都改名后，检查器 exit 1 并逐处指名：
  `[slots] settings.section is registered at plugins/plugin-archives/src/client.ts:123 but no
  SlotMap … declares it`；把名字改回去即 exit 0。

因此一个座位“消失”的判据是**所有副本都不再声明它**，而不是根里没有。写回归记录时
要按这个口径写。

#### 2.2.2 “未安装”与“已退役”不能是同一个答案 `[实测]`

座位的**声明包可能只装在插件自己的 `node_modules` 里**。实测：`sidebar.footer.action`
由 `@deepseek-ai/dsh-client-ui-sidebar` 声明，而该包只存在于 `plugins/plugin-market`
本地，根作用域没有。

后果：在一棵“根依赖已装、插件本地未装”的树（正是 CI `gate` 作业在跑单测那一刻的状态）
上，声明根本不在磁盘上，检查器把该座位报成**未声明**——而那个树上什么都没坏。

所以注册方所在插件没有本地 `node_modules` 时，该注册进 **`unjudged`** 列表：检查器
既不判它通过也不判它断裂，并在人类可读输出里逐条列出、附上补齐命令。两者混为一谈会
把假阳性变成习惯，习惯之后真退役就没人看了。

这也是它必须放在 **CI 的 per-plugin 安装之后**的原因（`ci.yml` 的 `gate` 作业里紧跟
`Plugin unit tests`）——放前面就只能报一堆 `unjudged`，什么也没验。

客户端注册 id 必须等于包名，否则插件静默掉出启动图。本项目的注册 id 由
`plugins/build-lib.mjs` 的 `clientBanner(id)` 从包名注入 `__ModuleLoader__.load({ id, … })`，
结构上写不错，因此这一条不需要独立门禁——但改 `build-lib.mjs` 时它是回归面。

`plugins/plugin-sidebar/src/client/views.tsx` 用的是 `ctx.slots.inject(name, () => ctx.slots.register(...))`
惯用法，这是当前线要求的写法，改动时不要退回裸 `register`。

### 2.2.3 Remote 命名空间的注入声明（已有）

`ctx.remote.<ns>` 受 Cordis 的 `inject` 门控：客户端插件读了未在自身 `inject` 里声明的命名空间，
调用当场抛 `cannot get property "remote.<ns>" without inject`，内核随即卸载**整个 slot entry**——
症状是设置页整块变白而启动日志干净，`typecheck`、`check:slots`、`verify` 全绿。
0.3.0-rc.1 换线时把实时模型目录从 `session.modelCatalog` 改名成 `models.catalog`，调用点改了而
`plugin-client-ui` 的 `inject` 仍写着 `remote.session`，2026-12-15 在 v0.21.2 上实测为
`slot entry crashed in 'settings.section'`。

```sh
npm run check:remote-injects
```

`scripts/check-remote-injects.mjs` 读每个插件客户端半（`src/client.ts` + `src/client/**`）里的
`remote.<ns>` / `ctx.remote.<ns>` / `api.<ns>.<method>(` 访问，与该插件 `inject` 声明的
`remote.<ns>` 比对；局部 `const remote = ctx.remote.<ns>` 绑定与 `inject` 声明自身不计。
契约测试在 `test/remote-injects.test.mjs`（改回旧 inject 必红）。

### 2.2.4 被包装的内核渲染器新增子插槽（实测）

用 `priority: -1` 的 shadow 注册包装内核的 keyed 渲染器时（本仓只有 `plugin-rewind` 包装
`conversation.chat.node` 的 `user` / `steering` 两个 key），包装条目不能重新声明内核注册已经
声明的子插槽——注册表会报 `slot … already declared`。内核渲染器每多调用一个子插槽渲染器
（`renderSlotChain` / `renderSlot`），包装条目的 `inject` 就必须多提供一个同名渲染器。
0.3.0-rc.1 给 `UserMessageNodeView` 加了 `conversation.chat.user-actions` 子插槽并在每条用户
消息上调用 `renderSlot`；rewind 只注入了 `renderSlotChain`，第一条用户气泡就抛
`TypeError: renderSlot is not a function`，插槽错误边界撤下包装条目、回落到内核自带渲染器：
**消息在、撤回图标没了**（2026-12-15 在 v0.21.3 上实测；声明的回归规则在
`plugins/plugin-rewind/tests/message-action.test.ts`）。换线后应检查被包装渲染器的调用面：
`rg "renderSlot(Chain)?\(" <内核 chat 包>`，同时留意包装注册的 `inject` 返回对象。

### 2.3 新增面是否该用（已有）

2.1 只查“我导入的名字还在吗”，看不见另一半：**这条线新增了什么是我们本该用的**。

```sh
npm run check:surface              # 全部包
npm run check:surface -- --used-only   # 只看我们耦合的包
```

`scripts/kernel-surface.mjs` 报告已安装线的导出面，并把我们与它的耦合分成**三类**——这个
区分不是修饰，是结论：

| 边 | 写法 | 升线时意味着什么 |
|---|---|---|
| RUNTIME | `import { x } from 'pkg'` | 真正的运行期依赖；名字没了就是 2.1 防的那种断裂 |
| TYPE | `import type { T } from 'pkg'` | 构建时抹除；名字没了要等到下一次类型检查 |
| AUGMENT | `import type {} from 'pkg'` | Cordis 的 `declare module` 增强惯用法；**不建立运行期边**，但包消失了增强会静默丢失 |

当前实测 `[实测]`：63 个包、861 个导出名、11 个 RUNTIME / 7 个 TYPE / 11 个 AUGMENT 耦合。

**这不是工作清单。** 未使用的导出绝大多数是**正确未使用**：内核自己的组合、以及我们不发的
部署形态（headless、SDK、SSH、各类 provider）。报告把“我们耦合的包”与“没耦合的包”分开，
判断留给人——这正是它是报告而不是门禁的原因。

两个已修正的缺陷 `[实测]`，改这个报告时别退回去：

- **只枚举根作用域会漏包。** `@deepseek-ai/dsh-client-ui-primitives`（14 个插件）与
  `@deepseek-ai/dsh-web` 只存在于**插件本地** `node_modules`，根枚举根本列不出它们。
- **`import type {}` 必须判为 AUGMENT，不是 TYPE。** 它同时满足“带 type 关键字”与“不命名
  任何成员”，先测 type 会把实测 101 处全归进 TYPE 并报出 0 个增强耦合。

---

## 3 自动门禁

**全部裸跑，不走管道**：`… | tail && git commit` 会按管道的退出码提交。

```sh
npm run typecheck
npm run build
npm test
npm run check:graph
npm run check:preflight
npm run verify -- --tgz runtime-dist/dsh-runtime-<platform>-<arch>-<版本>.tgz
npm run check:plugins -- --kernel <新 runtime.tgz> --home <真实 DSH_HOME>
```

每一条**证明什么、看不见什么** `[静态]`（判定口径来自各门禁的实际断言，见 `scripts/` 与 `test/`）：

| 门禁 | 证明 | 看不见 |
|---|---|---|
| `typecheck` | 形状与签名在编译期自洽 | 运行期被删的具名导出；overlay 行是否还有目标 |
| `npm test` | 根套件与 `plugin-kernel-imports` 等静态断言 | 真实内核组合、渲染期 |
| `check:graph` | 五处套件名单一致、core 包是 peer 不是 dependency、peer 范围没漂 | 运行期行为 |
| `verify --tgz` | 真内核起得来；每个插件的设置路由 200；客户端 bundle 非空；MCP 挂载链路通 | **不驱动浏览器**：`slot entry crashed` 恰恰在路由 200 且 bundle 非空时发生 |
| `check:plugins` | 用给定内核对 `--home` 指定的 `DSH_HOME`（真实 profile）短启动，扫启动输出的失败信号。不带 `--home` 时套件 profile 起不来，脚本在解包前直接拒绝 | 它的失败规则收窄为 `ERR_*` / `Cannot find module` / `duplicate …` / `failed to load\|start` / 缩进堆栈行——**不含** `patch: entry … not found` 这类文案，所以它"通过"不能替代对启动日志的显式检索 |
| `check:slots` | 客户端半注册的每个座位在跟随线上仍然存在（**已在 CI 里**，见 §2.2.2） | 组件真的渲染了吗；注册方插件未安装时该注册进 `unjudged` 而不是判定 |
| `check:preflight` | 跟随线上的十二项（§1.0）：混线、包还在不在发布、我们 import 的具名导出、声明形状、slot 与服务 id、overlay 行、技能名单、传递依赖、peer、发布版的载荷差异。**已在 CI 里**（`gate` job，排在逐插件安装之后；默认 `floor` 策略，低于跟随线的拷贝才拦） | 架构位移（某个包新增职责）；渲染与运行期；`--npm` 才有声明级 diff 与载荷差异；`overlay`/`skill-office` 在只有 `node_modules` 的树里直接 skip |

因此第 3 节的结论必须与第 6 节的渲染面判定合起来看，缺一条就不算覆盖。

本轮交付时这六条的实际结果 `[实测]`：`typecheck` exit 0、`check:graph` `ok — no violations`、
`npm test` 531 用例 / 530 pass / 1 skipped / 0 fail、`check:slots` exit 0；`verify --tgz` 与
`check:plugins` 需一份 runtime 产物或真实 `DSH_HOME`，本轮未跑。（`check:preflight` 那一行是
后补的：rc.2 那一轮还没有它，对那次换线的复算见
[`../archive/kernel-line/kernel-0.2.2-rc.2-upgrade.md`](../archive/kernel-line/kernel-0.2.2-rc.2-upgrade.md) §15。）

---

## 4 换线专属检查

只在**换线**（major/minor 变动或预发布通道切换）时执行。下表六项均为 `[静态]`：判据来自
源码与构建脚本，本轮未换线因此**未实跑**，写回归记录时按 `[待验证]` 处理。

| 项 | 检查方式 |
|---|---|
| 私有宿主包被正确构建进 runtime | `tar -tzf <runtime>.tgz \| grep dsh-desktop-host`，应含 `lib/index.js`。该包从不发布，由 `scripts/build-runtime.mjs` 从检出构建 |
| 办公技能随包分发（不再随 runtime 暂存） | `0.3.0` 起内核只带**一个** `office` 技能（`@deepseek-ai/dsh-skill-office` 包内 `assets/office/`）；`runtime/office-skills` 的暂存、名单与 meta 层条目已随线拆除。要核的是**菜单里那一个内核技能名**：`npm run check:preflight` 的 `skill-office` 一行把 `plugin-ppt` 的 `/` 菜单与目标线比对，插件套件另读已安装包的 `assets/` |
| 宿主传输分支未被切换 | 真机日志确认 `web transport`；出现 frames 分支说明走到了另一条协议路径 |
| 客户端存储按线清理 | 换线后 `src/main/client-state.ts` 应报 `cleared`（客户端状态属于写它的那条线） |
| overlay 行 id 是否还有目标 | 组合树里逐行确认；行 id 会在 bundle 层之间移动，override 因此可能失去目标 |
| 插件本地 `node_modules` 已随线 | 见第 8 节第 2 条——插件本地不跟着升就是版本偏斜 |
| **内核 peer 差集为空** | 见第 8 节第 4 条：0.2.2 起内核包把兄弟包声明成 peer，而本仓按 `--legacy-peer-deps` 安装不装 peer。取目标线里我们 devDepend 的内核包，读它们的 `peerDependencies`，与插件树里实际存在的包求差集；非空就是建包/运行期的 `Could not resolve` 或 `ERR_MODULE_NOT_FOUND`，**类型检查看不见** |
| **类型门禁真跑过** | 19 个插件的 `npm run build` 是 esbuild，**不做类型检查**。换线后必须跑 `plugin-gates` 的 type gate：0.2.2-rc.1 的 `ProjectionHandle` 改动就只被它发现，否则会以「运行期 throw」出现在用户那里 |

---

## 5 真机回归

升级本身要跑的是“能不能起来、机制还在不在”这几条；界面侧的逐项确认另立任务。

M1–M5 的判据是 `[静态]`（来自已完成的升线记录与构建脚本）；本轮**未跑**，因为本轮没有换线。

| 编号 | 步骤 | 预期 | 为什么这条重要 |
|---|---|---|---|
| M1 | 新 runtime 启动到主界面 | `host ready (web transport)`；无 `plugin tree failed to load` | 基本可用性 |
| M2 | 改一个设置 → 重启 | 值仍在，且仍是生效行 | 验证 `suite-layer` 在新线上仍成立 |
| M3 | 定时任务可用 | 工具在；会话头部有日程目录 | 相关行在 bundle 层之间移动过（见第 4 节） |
| M4 | 市场禁用/启用一个插件 | 块内若有内核设置行不被连带删除 | 验证 R7 修复在新线上仍成立 |
| M5 | 办公组件（诊断页的办公组件行；0.4.0-rc.2 起 `office_to_pdf` 已退役，转换走内核的 `document_convert`——由 `office` 技能启用） | 载荷可识别；不报"未声明办公组件"；加载 `office` 技能后 `document_convert` 可用 | `argv[4]` 的 office 契约是最脆的跨进程契约 |

M1 用**隔离的 `DSH_HOME`** 跑；M2 用同一 home 做二次启动，确认 patch 文件字节前后一致。

---

## 6 渲染面与交互面：盲区的准确边界

第 3 节的自动门禁到“路由 200 + bundle 非空”为止，**没有一条驱动浏览器**。探针
（`scripts/probe-*.cjs|mjs`）**不在 `npm test`、也不在 `npm run verify` 里**。

### 6.1 已封闭的一半：注册面

客户端插件的渲染级故障里，**可静态判定的那一半已经进了门禁** `[实测]`——就是第 2.2 节的
`npm run check:slots`。它覆盖的两种形态（未声明的 slot 抛、已退役的 slot 静默无操作）正是
“表面静默消失”类故障的根因，而它们不需要浏览器就能判定，因为内核把座位声明在随包发布的
`SlotMap` 里。

### 6.2 仍未封闭的一半：组件真的渲染了吗

`check:slots` 能证明**注册解析得到**，不能证明**组件渲染成功**。剩下的故障面是：

- 组件引用了一个被删除的具名导出 → 已由 2.1 覆盖（名字存在性），但“名字存在却形状变了”
  仍要渲染才能发现；
- 组件自身抛错 → 内核的错误边界会卸载**整个 slot 条目**，控制台只有一行压缩记录。

要覆盖这一半必须真实浏览器。**当时这条路径不可用** `[实测]`：在 Electron 内用
`process.execPath` 起内核子进程拿到的是 electron.exe 而不是 Node，内核根本起不来（日志只
填满 Electron 自己的 GPU 缓存错误）；本仓库的规则明确写了内核子进程必须用真正的 Node。
已有的手动探针（如 `probe-settings-nav.cjs`）靠 `pnpm dsh web` + 已构建的检出启动，需要一份
构建完成的 harness 检出。

本轮曾写过一个按此判据的探针，因上述原因无法验证，**已删除而非交付**——一个没跑过的
脚本不能当作覆盖。

**这条路径现在有了可用形态** `[实测]`：`scripts/probe-workbench.cjs` 自己解包 `runtime-dist/`
里的 runtime 产物、用产物自带的 `runtime/node/`（不是 `process.execPath`）起内核子进程，再用
`BrowserWindow` 加载内核打印的 `dsh web:` 地址跑 DOM 断言，**不需要构建好的 harness 检出**。
它按 §6.4 重跑。两件踩过的事写在这里，别重犯：

- 内核自己的首次运行弹窗（`预览版说明`）在启动后几秒才挂载，它开着的期间**整页 `inert`**，
  容器里任何控件都拿不到焦点（实测报出 `back.closest('[inert]')` 为真）。用固定 sleep 去
  等它是撞运气；探针的做法是每次加载装一个 MutationObserver，弹窗一出现就点掉。
- 容器的页面在打开域视图时会 focus 自己的页面元素（`page.tsx` 的 `useEffect`），所以
  `back.focus()` 可能输掉这一下；探针重试到焦点落住为止。

覆盖范围是**该探针实际断言过的插件**（`plugin-workbench`），不等于每插件判定表。

因此本轮的结论是**明确降级** `[实测]`，而不是假装覆盖：

| 问题 | 判定方式 | 状态 |
|---|---|---|
| 注册的座位是否还存在 | `npm run check:slots` | 已自动化 |
| 具名导出是否还存在 | `test/plugin-kernel-imports.test.mjs` | 已自动化 |
| 客户端 bundle 是否被服务 | `npm run verify` | 已自动化 |
| 组件是否真的渲染 | 真实浏览器探针 `scripts/probe-workbench.cjs` | 该探针断言过的插件**已覆盖** `[实测]`（49 项断言、exit 0）；其余插件仍未覆盖 `[待验证]` |

### 6.3 判定纪律

拿到浏览器环境后，三条同时成立才算一个插件“工作”：

1. **客户端 bundle 被服务** + **样式标签存在** + **`slot entry crashed` 计数为零**。任一条
   单独成立都不算——前两条成立而第三条不成立，正是已发生过的故障形态
   （`src/main/client-state.ts:9` 记录了 `slot entry crashed in 'sidebar.workspaces'` 导致整块
   会话列表丢失；那条注释没有说明当时的门禁状态，因此这里只主张故障形态，不主张门禁当时是绿的）。
2. **交互触发的界面在静态巡检里看不见**。只有粘贴、文件操作、焦点事件之后才出现的界面，
   空闲巡检下什么都不显示；这类面必须模拟触发，或在判定里明确写“已加载，交互路径未验证”，
   **不得**写成通过。
3. **每个插件给一个判定**，不是一个总的“全绿”：`工作` / `已修` / `已加载但交互路径未验证` /
   `断裂`，并附覆盖的内核版本与证据（哪条断言在哪里通过）。

样式标签的真实机制（写探针时别猜）：`0.2.3` 之前内核的 `claimStyles(id)` 给每个插件物化时
注入的 `<style>` 打上 `data-plugin="<包名>"`（`dsh-client-modules/lib/client.js`）；
**`0.2.3` 起内核不再标记、也不再移除插件自建的 `<style>`**（`data-plugin-css` 从未被内核使用，
本仓只有 `plugin-rewind` 自己打标自己查，不受影响）。更要紧的是**注入时机**变了：内核模块 CSS
改在 `uiRenderer.mount()` 时追加到 head 末尾，晚于各插件的 `adoptStyles()`，所以**等特异性的
覆盖从「插件胜」变成「内核胜」**——插件样式里对内核类名的覆盖，特异性必须高出一档
（先例：`plugin-todo` 日面板的 `.header + .body` 间距）。

### 6.4 探针与自动门禁的同步要求

- `scripts/probe-effort-hover.cjs` 守 `plugin-effort` 的轨道视觉：改动该插件的样式表、轨道几何或刻度规则之后必须重跑。
  它不启内核（这两个行为都是纯客户端代码），而是用 esbuild 把 `src/client/styles.ts` 打成 Node 模块、拿
  `adoptStyles` 对着 stub document 跑一遍捕获**真实注入的那份 CSS**，再交给 Chromium 量计算样式与
  `getBoundingClientRect`：指针悬停的刻度放大后回落、相邻刻度不动、计算出的 `transition-property` 是
  `transform` 而非 `all`、`prefers-reduced-motion` 下标记仍出现但没有过渡。**不能拿 `lib/client.js` 的文本切一段当 CSS
  用**：那是浏览器模块，模板里的 `${…}` 留给 loader 解析，切出来根本不是 CSS（实测：每个刻度宽度 0px）；
- `scripts/probe-drag.cjs` 镜像 `src/main/window.ts` 的 `DESKTOP_CHROME_CSS`，
  `test/desktop-chrome-css.test.mjs` 会读它；
- `scripts/probe-workbench.cjs` 守 `plugin-workbench` 容器：改动该插件的座位、页面或侧边栏行之后，
  以及升线之后，必须重跑。它自己解包 `runtime-dist/` 里的 runtime 产物、用产物自带的 `node/`
  起内核子进程（不是 `process.execPath`），把容器与它的走查领域插件从**工作树**链进被启动
  profile 的两个 `@dsh-app` scope；两半的 `lib/` 缺失或比 `src` 旧时直接拒绝并给出构建命令
  （走查插件在 `scripts/fixtures/probe-workbench`，构建：
  `node scripts/fixtures/probe-workbench/build.mjs`）；
- `scripts/probe-routes.cjs` 守**路由载体**（内核侧行为）：Connection 载体 exact-only（S3）、`Range` 透传
  （S4）与流式不缓冲（S4b）、宿主 `webServer` 的 `kind: 'prefix'` 服务深层子路径（S3），以及栅栏对照 ——
  S5a：`/api` 无 cookie → 401、异源 `Origin` → 403；S5b：同一条 prefix 路由两者都 200。段标与断言标号
  就是这里写的 S1…S5（输出里按同一个标号找）。**升线之后必须重跑**：它量的四条会随内核线变动，任一条
  变了都会推翻 W14 的路由决策（`docs/plans/workbench-hub.md` 的 W14 条目与收尾项）。S5b 是单向检查：
  上游哪天给 `webServer` 路由加上鉴权属于纯硬化，会让 S5b 变红，那是重做 W14 决策的信号，**不是**放宽
  这条检查的理由。它启的是**真机 desktop-host 形态**（`webShapeArgs` 那组位置参数、**无 `--patch`**、
  URL 从 `ready` 消息拿、cookie 用 shell 自己的 `authenticateHostWeb` 换），两个 fixture 在
  `scripts/fixtures/probe-routes` 与 `scripts/fixtures/probe-wsinject`，构建：
  `node scripts/fixtures/probe-routes/build.mjs` 与 `node scripts/fixtures/probe-wsinject/build.mjs`
  （缺失或比 `src` 旧时直接拒绝）；它还要 shell 自己的 `dist/main/`（先跑 `npm run build`），以及
  `plugins/` 里**每个名册包**的 `lib/` —— 名册取自 shell 的 `SUITE_PLUGIN_DIRS`，缺失或比 `src` 旧同样
  直接拒绝，并在报错里给出该包的构建命令（`plugin-brand` 走 `tsc`，没有 `build.mjs`）。**端口不再是固定的**：
  0.2.1 起 `dsh-desktop-host` 传 `--port 0`，A2/S2 比对的是 `ready` URL 里的端口，不再有 19387 这个常量；
  办公载荷的契约也换成了 `<skill>/SKILL.md`（0.2.1 七项，0.2.2-rc.2 起四项）；`assertRuntimeTree` 的技能断言在 rc.2 这轮被**移除**（技能改由内核包的 `assets/` 提供），不是改成四项；
- 探针运行在 Electron 内，**每个 `spawn` 必须传 `windowsHide: true`**，否则每起一个控制台
  子进程都会在用户桌面上弹窗。
- **升线后要复跑的两个 CDP 探针**：`scripts/probe-whale.mjs`（首页两层装饰各自画了什么——上游在 rc.2 新增了
  `conversation.hero.frame` 的占位者）与 `scripts/probe-settings-rail.mjs`（设置栏的行、字形与合并区）。它们不启内核，
  而是连到 `--remote-debugging-port=9222` 的运行窗口：桌面文档是 `dsh-app://app`，只存在于应用自己的进程里。
  共用助手是已入库的 `scripts/lib/cdp.mjs`。
- `probe-settings-nav.cjs` 的「设置入口」有两个形状：直连按钮（`aria-haspopup="dialog"`，仅当
  `settings.launcher` 座位空着）与**账号菜单里的设置项**（0.2.1 起 `ui-settings-account` 占了那个座位，
  `aria-haspopup="menu"`）。只找直连按钮的版本在这一行上每次都会红在“设置对话框没渲染出 navList”。
---

## 7 记录与判定规则

### 7.1 每条记录带固定字段

升线时把每条发现写成固定字段，而不是散文：**类型**（破坏/行为/能力/修复）、**接触面**
（第 1 节七类之一）、**症状**、**修法**、**验证方式**、**来源**（tag、commit、文件:行）。
字段化的唯一价值是**可检索**：下一次升线能机器筛出"哪些条目会打到我们"，而不是重读全文。

记录头部另有一个**必填**字段，不属于单条发现、而是属于这一轮：

> `预检`：命令、目标形态（检出 / 发布版 / 版本号）、结果计数（blocker / ADAPT / note），
> 以及每一条 blocker 的裁决（本轮解决 / 已知并接受及其理由）。

只写「预检无 blocker」不算填过：下一轮要能从这个字段看出当轮有没有跑、跑的是哪个目标、
被放过的 blocker 是什么、为什么可以放过。§1.0 的三步动作以它收尾。

### 7.2 负面证据要写下来

"查过了、没有"和"没查"在记录里必须可区分。未命中的接触面、确认未变动的面（会话格式版本、
`engines`、客户端 manifest 形状等）都要写进同一张表并注明判定依据。否则下一次升线会把
同样的地方重查一遍。

### 7.3 判定口径统一为四类

对每个上游条目给出且只给一个判定：**已有等价**（我们仓库里已有同样效果）、**归上游**
（随线升级到位，不需要我们写代码）、**值得移植**（上游做在外壳侧、我们没有）、**无关**。
每个判定附 `文件:行` 依据。

### 7.4 结论只在证据允许的范围内

`[实测]` 与 `[静态]` 分开标注；推断标 `[待验证]` 并给出最短验证路径。一条“通过”只覆盖它
实际跑过的面——`verify` 通过不等于渲染正常，`check:plugins` 通过不等于 overlay 行还有目标。
无标记的断言不得当作已验证。

---

## 8 常见误判

每条都在本项目真实发生过。除第 12 条（`[静态]`，源码与换行符约定）外均为 `[实测]`，遇到时
先看这里。

1. **编译绿 ≠ 运行绿。** 具名导出被删后类型检查通过、运行时 `undefined`。见 2.1。
2. **插件有自己的 `node_modules`，必须一起升。** 只改根 `package.json` 时，插件的 `tsc`
   仍报 0 error——那测的是**旧线**。验收要同时看两处：
   ```sh
   node -e "console.log(require('./node_modules/@deepseek-ai/dsh-app-boot/package.json').version)"
   node -e "console.log(require('./plugins/plugin-archives/node_modules/@deepseek-ai/dsh-client-connection/package.json').version)"
   ```
   两处都必须是新线，否则是编译期看不见的版本偏斜。
3. **`^0.1.7-alpha.2` 这类旧规格不接受新的预发布版本**（`semver.satisfies('0.2.0-rc.1', '^0.1.7-alpha.2', {includePrerelease:true})` 为 `false`），所以插件的 peer **与** dev 都要改。
4. **改 spec 保留旧 lockfile 会 ERESOLVE。** 换线必须先清根与全部插件的 `node_modules` +
   lockfile，再按"根 → 插件（`--legacy-peer-deps` 只在插件目录用）"的顺序重装。
5. **换线后第一次 `npm test` 可能红在 electron 上，不是回归。** 重装后 `electron/dist` 还没
   解出来，而 node 测试运行器**并发**跑那几个文件，多个进程各自触发 `install.js` 在同一目录
   互相踩踏（`failed to create …\electron\dist\locales\*.pak: 拒绝访问`）。补齐 `dist/` 后单独
   重跑即绿——换线后要么先手动补 `dist/`，要么不要并发起跑。
6. **行 id 会移动。** 某些行会在 bundle 层之间搬家（从一个 bundle 移入可选 bundle），
   overlay 的 override 因此失去目标、静默 no-op；这种情况下要改用 insert，并在注释里写清
   为什么不能用 override。
7. **`--dump-config` 不能证明插件仍挂载。** 它在被拒的行上仍照常打印，只有整包被拒时才
   掉出 dump。要断言启动 stderr 里没有对应的拒绝行。
8. **`patch: entry … not found` 不在 `check:plugins` 的失败规则里**，它"通过"时仍要显式检索
   启动日志。
9. **环境现象不是回归。** 代理注入、镜像延迟、`node_modules` 残留都会制造看起来像回归的
   症状。先把它们排除，再改代码。
10. **本会话的 `PATH` 里带着内核自带的 `pnpm\bin`，会让 `test/host-arg-shape.test.mjs` 红。**
    那个用例断言子进程 PATH 里不含 `\pnpm\`，而 `DshHost` 以 `{...process.env}` 起子进程，
    测试读回的环境自然带着这一段。`[实测]`：把 PATH 里含 `pnpm` 的段清掉后同一个文件
    22 pass / 0 fail，整套 515 pass——**与代码改动无关**。在开发会话里跑全量测试前先清：

    ```powershell
    $env:PATH = ($env:PATH -split ';' | Where-Object { $_ -notmatch 'pnpm' }) -join ';'
    ```
11. **在 Electron 里用 `process.execPath` 起内核子进程会得到 electron.exe。** 日志会填满
    Electron 自己的 GPU 缓存错误，内核永远不就绪（`Unable to move the cache: 拒绝访问`）。
    内核子进程必须用真正的 Node，runtime 树自带的那份就在 `runtime/node/`。
12. **换行符是 CRLF。** 写会匹配源码的正则（变异脚本、校验器）时，基于 `\n` 的模式会静默
    不匹配。本仓库已有两个实例因此报错。
13. **`--legacy-peer-deps` 不装 peer，而内核包越来越多地把兄弟包声明成 peer。** 0.2.2-rc.1 起
    `dsh-session` / `dsh-tools` 运行时 `import "@deepseek-ai/dsh-scope"`，`dsh-subagent` 还 import
    `dsh-attachment` / `dsh-util-time`，三者都只在 `peerDependencies` 里。`[实测]`：插件测试把内核包
    一起 esbuild 打包，于是 9 个插件的套件在建包阶段报 `Could not resolve`，`plugin-pdf` 的 e2e 在
    运行期报 `ERR_MODULE_NOT_FOUND`。修法是在需要它的插件 `devDependencies` 里显式声明；换线前按
    第 4 节的 peer 差集先查一遍。
14. **`npm run build` 全绿不代表类型对。** 19 个插件里 18 个 build 是 esbuild，**不做类型检查**。
    0.2.2-rc.1 的 `register` 返回值从 disposer 换成 `ProjectionHandle`，只被 `plugin-gates` 的
    type gate 抓到；跳过 type gate 的话，这个错误会以运行期 throw 的形式出现在用户那里。

---

## 9 升线清单

清单汇总上述各节的动作；每一项的证据标记跟着它引用的那一节，本身不另标。以下 `[ ]` 是模板，
每次升线复一份到 `docs/kernel-<版本>-*.md` 并逐项填结果。

升线前：

- [ ] **预检**（§1.0）：对目标线跑 `npm run check:preflight -- --npm <目标版本>`（或
      `--dir <目标 tag 的检出>`）；blocker 清零，或逐条写进台账并给出裁决
- [ ] 预检结果写进本轮记录的 `预检` 字段（§7.1）：命令、目标形态、三项计数、blocker 裁决
- [ ] 第 1.1 节七类接触面扫描：`npm run check:touchpoints`，命中与未命中都进表
- [ ] 注册面：`npm run check:slots`
- [ ] 导出面报告：`npm run check:surface -- --used-only`，看新增面里有没有该用的
- [ ] 第 2.1 节具名导出断言在**目标线**上通过
- [ ] 目标线的组合树里，overlay 的每一行都还有目标（第 4 节）

升线中：

- [ ] 根 + 16 插件 spec 同改；清 `node_modules`/lockfile；根 → 插件顺序重装
- [ ] 两处版本解析都落到新线（第 8 节第 2 条）
- [ ] `npm run runtime:build`，产物版本与 spec 一致
- [ ] 重建后 `check:graph` 报的是新线

升线后：

- [ ] 第 3 节自动门禁裸跑全过
- [ ] 第 4 节换线专属检查逐项过
- [ ] 第 5 节 M1–M5
- [ ] 第 6 节渲染面：探针跑一遍（`scripts/probe-workbench.cjs` 与 `scripts/probe-routes.cjs` 都自带 runtime 产物与内核子进程，不需要检出，见 §6.4），按三条纪律出**每插件**判定表；路由载体那几条（`probe-routes.cjs` 输出里的 S1–S5 段）按它的 `RESULT` 行记账
- [ ] 第 7 节记录成文，含负面证据
- [ ] 改动落在 `changesets/` 片段里

---

## 相关文档

| 文档 | 用途 |
|---|---|
| [`build-and-release.md`](build-and-release.md) | runtime 产物、办公载荷、bundled kernel 的构建与发布 |
| [`profile-supply-chain.md`](profile-supply-chain.md) | 换线后**用户机器上**的 profile 供应链（`profiles:audit` / `prune` / `peers`） |
| [`troubleshooting.md`](troubleshooting.md) | 超时、错误码、日志行的定位 |
| [`release-checklist.md`](release-checklist.md) | 发版清单 |
| `docs/kernel-<版本>-*.md` | 单次升线的调研结论、执行台账与实测数字 |
| 根 `AGENTS.md` §3、§5 | 命令入口与流程铁律 |
