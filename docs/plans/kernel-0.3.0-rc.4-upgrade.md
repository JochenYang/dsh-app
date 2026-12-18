# 内核线 0.3.0-rc.3 → 0.3.0-rc.4：换线执行记录

- Status: done（**2026-12-18 已发布：runtime-0.3.0-rc.4 + 外壳 v0.21.6**，见 §8）
- Plan date: 2026-12-17
- 上游：`dsh-v0.3.0-rc.4`（2026-12-17T11:51Z，GitHub 预发）；npm 逐包滚动发布，主包最后到（见 K1）
- 流程判据：[`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)

> **预检**：`npm run check:preflight -- --dir scratch/upstream/rc4 --baseline-dir scratch/upstream/rc3`
> → **0 blocker / 0 ADAPT / 13 note**（`--dir` 模式下 2 条 peer 范围因 `workspace:` 不可判定是预期，
> 见 rc.2 记录 K1）；`declarations` 0 项形状变化、`slots` 12 个注册 / 164 声明、`overlay` 7 patched /
> 20 inserted / 225 行、`services` 32/52 判定、`deps` 0 错位、`office-kit` 0.2.5、无新增 peer `[实测]`。
> registry 发布完整后补跑 `--npm 0.3.0-rc.4` → **0 blocker / 12 note**，payload 仅
> `dsh-client-ui-sidebar` 1 个文件（版本行）`[实测]`。

## 1 上游这一版相对 rc.3 动了什么 `[实测]`

`dsh-v0.3.0-rc.3..rc.4` 共 4 个提交（GitHub compare API）、462 个文件：**450 个是各包 `package.json`
的版本号行**，其余 12 个为 2 个源文件、6 个 README 及其 i18n、3 个测试、1 个快照。实质源码改动只有
两处，且都在本仓**不消费**的包里（`package.json` 与各插件 manifest 对 `dsh-tool-bash` /
`dsh-client-ui-tool` 的引用 grep 为零）。

> 两个读数的陷阱，下次别照抄：GitHub compare API 的 `files` 最多返回 300 个（它报的 300 是上限，
> 不是真实数）；本仓的上游检出是**浅克隆**，`git rev-list --count rc.3..rc.4` 只得 1，不能当提交数用。

| 条目 | 判定 | 依据 |
|---|---|---|
| Bash 工具执行时允许省略 `description`（模型 schema 仍 `required`，执行与回放接受缺省） | **归上游**；本仓无 `tool-bash` 消费点 | `packages/shell/tool-bash/src/index.ts`（`description?: string`、`args.description?.trim()`、`required: ['description', 'command']` 从 `defineTool` 参数里拆到返回值上） |
| 终端卡片模型跟随同一改动（`shellCall` 改读 `ParsedToolCall` + `ToolCallBlock`，一次性 Bash 以 `cwd` 元数据识别） | **归上游**；本仓无 `ui-tool` 消费点 | `packages/client/ui-tool/src/client/tool/models/terminal-card-model.ts` |
| 两处改动的 README 及 i18n、测试（`tool-bash` 的 `tools.spec.ts` / `integration.spec.ts`，`ui-tool` 的 `terminal-card.client.spec.tsx`）与回放夹具 `snapshots/session/bash-tool-turn/session.v4.jsonl` | **无关**：上游自己的文档与夹具 | `git diff --name-only`（12 个非 manifest 文件） |

未命中的面（负面证据）：`apps/desktop-host` 仅版本行（握手协议未动）；cordis/schemastery 钉版不变
（仍 4.2.1 / 3.20.1，本轮无 peer blocker）；CUA 默认启用的状态与 rc.3 相同（本轮未动
`computer-use/*`）。

## 2 适配动作

- 21 份 manifest：`^0.3.0-rc.3` → `^0.3.0-rc.4`（仅 dsh 规格；无 cordis/schemastery 变化）；
  重生成根 lock。
- changeset `changesets/kernel-0.3.0-rc.4.md`（`shell: none`、插件清单为空）。
- **零插件源码改动、零插件版本抬升**（采纳键随 `dshVersion` 变，suiteVersion 不变）。

## 3 执行时发现的

| # | 发现 | 修法 |
|---|---|---|
| K1 | 上游 npm 发布逐包滚动：tag 打出后约 30 分钟内 37 个消费包才全部到 rc.4（主包 `dsh` 最后到）。期间升线安装会像 rc.2 轮那样装到一半失败 | 写 `scratch/rc4-gates/wait-npm.mjs` 轮询到全部到齐再升线（实测 20:20 全到） |
| K2 | 想用 `npm install --package-lock-only` 只重解析变动规格（rc.3 轮审查员建议的小做法）以避免无关漂移，但旧 lock 钉着 rc.3 的精确 peer，直接 ERESOLVE | 该做法在换线场景不成立，回退到删 lock + node_modules 全新安装；记录在此，下次不必再试 |
| K3 | 全新安装漂了 4 个非内核依赖：`electron 44.13.0→44.13.2`、`sax 1.6.2→1.8.1`（跨小版本）、`@electron/get 5.1.0→5.1.1`、`brace-expansion 5.1.5→5.1.6`，无增删包。`sax` 在运行时只被 `builder-util-runtime/out/xml.js` 的 `parseXml` 使用，唯一的调用方是 `electron-updater` 的 `GitHubProvider.getLatestVersion()`：它请求 GitHub 的 **`releases.atom`**（不是 sparkle appcast），解析出最新条目后再读频道文件。**macOS 与 Linux 的外壳更新发现走这条路**（`src/main/updater.ts`），Windows 走自定义的 `latest.yml` 流程不经过它。根测试与 win32 真机都覆盖不到 | **先写错过一次**：第一版按 sparkle appcast（`latest-mac.xml`）验证，而那不是本应用更新器解析的文档形态——独立审查指出后作废重做。重做用 `scratch/rc4-gates/atom-check.mjs` 驱动**真实的** `GitHubProvider.getLatestVersion()`，三处网络请求替换成 2026-12-17 从本仓抓的真实数据（`releases.atom` 10 个条目、`releases/latest` 的 JSON、v0.21.5 的 `latest.yml` / `latest-mac.yml` / `latest-linux.yml`），分别以 sax 1.8.1 与 1.6.2 各跑一遍——旧版经 `Module._load` 注入真实的 `xml.js`（断言注入命中 1 次），跑的是生产解析器与更新器本身而非复制的逻辑。**24 项全过**：三个平台都发现 `v0.21.5`、安装包带 sha512 与 size、发布说明取自 Atom 条目、feed 里非 `v` 前缀的 `runtime-*` 条目不被误认、新旧 sax 的更新结果与 feed 解析逐项相同；两条反向对照也成立（最新条目的 `link` 之前截断 → `Cannot parse releases feed` 明确拒绝；`link` 之后截断 → 两版都照常发现更新、发布说明为空）。**边界**：这条路径只影响「能否发现更新」与发布说明文本——发布 `tag` 来自 `releases/latest` 的 JSON，版本号与文件清单都来自频道 YAML（`parseUpdateInfo`），两者都不经过 sax，所以 sax 漂移不可能让更新器装错包；最坏是发现失败（外壳会弹错并提供发行页回退）或说明缺失。未做 macOS/Linux 真机的端到端下载，属残余低概率风险。不回钉 |
| K4 | 本机 `build-runtime` 连续两次在下载 Node 归档时被截断（`UND_ERR_RES_CONTENT_LENGTH_MISMATCH` / `http2ErrorCode: 2`，nodejs.org 的 HTTP/2 连接），纯网络问题。改设 `NODE_DIST_MIRROR` 后构建成功，**但官方 `SHASUMS256.txt` 当时也取不到，脚本退而用镜像的校验文件比对**——这与脚本注释里「镜像无法替换内容」的设计意图不等价（那个保证只在官方校验文件可达时成立） | 事后独立闭合：跟随跳转取到镜像的 `SHASUMS256.txt`，与官方文件 `diff` **整份逐字节相同**；另从同一镜像地址下载归档，sha256 `e2edda75…` 与官方值一致。故本次本机产物的 Node 与官方字节相同。该缺口只影响本机验证产物，**发布产物由 CI 在 GitHub runner 上构建（官方校验文件直达）**，不受影响；本机产物不发布 |

## 4 门禁 `[实测 2026-12-17]`

| 门 | 结果 |
|---|---|
| `npm run typecheck`（外壳） | exit 0 |
| `check:graph` | exit 0（`20 plugins, followed line ^0.3.0-rc.4`，no violations） |
| 20 个插件 install/build/typecheck/test + `plugin-gates` | 20/20 五腿全绿 |
| `npm test`（根） | 805 项 / 804 过 / 0 失败 / 1 跳过（与 rc.3 轮持平） |
| `check:slots` / `check:suites:gate` / `check:touchpoints:gate` / `check:primitives` / `check:remote-injects` | 全部 exit 0 |
| `check:preflight --line-policy=exact`（安装线） | **0 blocker / 12 note** |
| `check:preflight -- --npm 0.3.0-rc.4` | **0 blocker / 12 note**；payload 仅 `dsh-client-ui-sidebar` 1 个文件（版本行） |
| lock 解析面 | dsh 条目全部 0.3.0-rc.4；`cordis 4.2.1`、`schemastery 3.20.1`（本轮未变） |
| macOS / Linux 更新发现（`GitHubProvider` → `releases.atom`，K3） | `atom-check.mjs` **24 项全过**（真实 feed、真实频道文件、新旧 sax 各一遍；输出在 `scratch/rc4-gates/atom-check.log`） |

## 5 真机 `[实测 2026-12-17]`

本机打了一份 win32-x64 产物（本机 Node 26.13.1，经 `NODE_DIST_MIRROR` 下载并按 K4 独立核对官方 sha256；
CI 产物用 24.22.3）：

```
runtime-dist/dsh-runtime-win32-x64-0.3.0-rc.4.tgz       146.7 MB，sha512 见 .sha512 sidecar
runtime-dist/office-payload-win32-x64-0.3.0-rc.4.tgz    74.9 MB, version 0.2.5, engine win32-x64
manifest: dshVersion 0.3.0-rc.4, suiteVersion ca6a272b（与 rc.3 相同：无人抬版本时的预期值）
```

| 检查 | 结果 |
|---|---|
| `npm run verify -- --tgz …rc.4.tgz` | **all checks passed**（65 项 ok） |
| `probe-routes.cjs --kernel <树>` | **PASS（32 checks）** |
| `probe-workbench.cjs --kernel <树>` | **PASS（53 checks）** |
| `probe-launch-folder.mjs --kernel <树>` | **PASS（22 checks）** |
| 隔离 `DSH_HOME` 的 `npm run dev` + `DSH_APP_DEV_KERNEL=<rc4 树>` | `local kernel: dsh 0.3.0-rc.4+suite ca6a272b`、`web transport (host package 0.3.0-rc.4)`、`dsh host ready`；日志无 `did not activate` / 加载失败 / 拒绝行。界面检查的输出落盘在 `scratch/rc4-gates/dev-health.log`：根节点已挂载（1 个子节点）、`data-slot-error` 0、console 无报错。（`dev-boot.log` 末尾的 `dev exit: 127` 是该次运行结束时用 `Stop-Process` 从外部结束 dev 进程留下的退出码，不是应用启动失败——启动行与界面读数均在此之前取得；第二次运行的日志没有写退出码，任务系统同样报了 127。） |
| rc.4 唯一用户可见改动（Bash `description` 可省略） | 发布包 `dsh-tool-bash/lib/index.js` 里是 `description?.trim().length === 0` 与 `description: args.description } : {}`（条件展开），rc.3 对应为 `description.trim()` 与无条件赋值——改动确实在本仓发布的运行时里。**未由本仓端到端驱动**（本仓不消费 `tool-bash`，判定为归上游，其行为由上游 `tools.spec.ts` / `integration.spec.ts` 覆盖） |
| CUA 默认启用 | 与 rc.3 相同（本轮上游未动 `computer-use/*`），不重复判定 |

## 6 发布影响

- 无插件抬版本 → `suiteVersion` 不变（`ca6a272b`）；采纳键随 `dshVersion` 变为
  `0.3.0-rc.4+<suiteVersion>`。
- 办公载荷不变（kit 0.2.5）。
- 用户可见变化只有一条：Bash 工具在模型省略 `description` 时也能直接执行（此前这类调用会被拒）。
- 发布仍是 runtime 先行、外壳随后（patch 0.21.6）。

## 7 后续项（本轮不顺手做）

- **加固（排期）**：把 K3 的更新发现检查落成一个带已提交 Atom 夹具的小测试——用已装的
  `GitHubProvider` + `parseXml` 解析夹具并断言 tag / 文件 / 说明。这样以后 lock 再漂移时 CI 会直接变红，
  不必每次换线靠人想起来重跑 gitignored 的 scratch 脚本。本轮属于「让未来的错误更早可见」，按仓规排期而非顺手加。
- **既有缺口（建议，未改）**：`scripts/build-runtime.mjs` 的注释称 `NODE_DIST_MIRROR` 永远无法替换内容，
  但它的做法是从网络取 `SHASUMS256.txt`（官方优先），官方不可达时循环会直接采用镜像的校验文件作信任根
  （K4 正是这种情形）——此时镜像同时提供归档与其校验和，「无法替换」不成立。
  `build-primary-runtime.mjs` 才是正确的模型：摘要取自仓库已提交的 `scripts/primary-runtime-lock.json`，
  镜像只提供字节；但它的注释称「与 `build-runtime.mjs` 的处理方式一致」，这句不成立。
  实测 CI 的 workflow 不设 `NODE_DIST_MIRROR`，线上构建不经此路径，所以线上不受影响。
  最小修法二选一：官方校验文件取不到就拒绝构建（更严，并修正 `build-primary-runtime` 的那句注释），
  或把两处注释都改成如实说明回退。
- **残余低概率风险**：macOS / Linux 的 electron-updater 端到端下载未在真机验证（本轮只验了发现这一步，
  且用的是真实 feed 与频道文件）。

## 8 发布记录 `[实测 2026-12-18]`

提交：`03cdfd2` 换线（含 changeset 片段）、`79354bd` 版本与 changelog；`main` 与 `v0.21.6` 已推送，
推送后的 CI 50068490480 全绿。两轮独立审查均 approve-with-comments（首轮两条 P2 已按 §3 K3 与 §1 的记录改正）。

- **runtime 先发**（run 50069418824，workflow_dispatch）：macOS arm64 cell 连续出问题——attempt 1、2
  因 GitHub 托管 runner 未分配被 cancelled（步骤数 0），attempt 3 拿到 runner 后在「Build suite plugins」
  跑了 49 分钟时 **runner 与服务器失联**（注解：`The hosted runner lost communication with the server`，
  并附该机型容量紧张的提示）。其余五个 cell 首轮即成功。业主当夜要求停止监控，次日 `gh run rerun --failed`
  的 attempt 4 立刻分到 runner，约 15 分钟跑完。六 cell + `mirror-runtime` 全绿，`app` 按设计 skipped。
  六份 manifest 均 `dshVersion 0.3.0-rc.4`、`suiteVersion ca6a272b`；六份 office 载荷齐
  （win/mac `0.2.5-py3.12.14`、linux `0.2.5` + `linux-<arch>-glibc`）；六份 runtime tgz 与 12 个 sha512
  sidecar、六份 layers、六份 suite 层；release 保持 prerelease。
- **外壳随后**（tag `v0.21.6` → run 50203784336）：四 app cell 全绿，runtime 按设计跳过；每 cell 打印
  `bundled kernel: dsh-runtime-<cell>-0.3.0-rc.4.tgz` 且 manifest 目标匹配。draft 21 资产，
  `gen-release-notes.mjs v0.21.6` 双语 notes 以 `--notes-file` 发布。
- **ModelScope 镜像**：发布触发 run 50204934538 一次 `OK`（21 文件、`releases/latest/` 17 个 0.21.5 旧文件清掉）。
- 仍开放：§7 的三项（更新发现检查落成测试、`build-runtime` 镜像校验回退的注释与行为、macOS/Linux 端到端下载）。
