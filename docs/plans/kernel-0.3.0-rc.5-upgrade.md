# 内核线 0.3.0-rc.4 → 0.3.0-rc.5：换线执行记录

- Status: done（**2026-12-27 随 v0.21.7 发布：runtime-0.4.0-rc.1 + 外壳 v0.21.7**；本线在 rc.1 换线时一并折叠进 v0.21.7，见 kernel-0.4.0-rc.1-upgrade.md §7）
- Plan date: 2026-12-23
- 上游：`dsh-v0.3.0-rc.5`（GitHub 预发，`42235f12`）
- 流程判据：[`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)

> **预检**：`npm run check:preflight -- --npm 0.3.0-rc.5`
> → **0 blocker / 0 ADAPT / 12 note**；`declarations` 0 项形状变化、`slots` 12 个注册 / 90 声明、
> `overlay` 7 patched / 20 inserted / 225 行、`services` 21/52 判定（目标声明 32 个服务）、
> `deps` 0 错位、`office-kit` 0.2.5、无新增 peer、`payload` 仅 `dsh-client-ui-sidebar` 1 个文件（版本行）`[实测]`。
> 装线后补跑 `npm run check:preflight -- --line-policy=exact` → **0 blocker / 12 note**。

## 1 上游这一版相对 rc.4 动了什么 `[实测]`

`dsh-v0.3.0-rc.4..dsh-v0.3.0-rc.5` 共 472 个文件变化：450 个是各包 `package.json` 的版本号行，
其余 22 个为非 manifest 文件（3 个源文件、6 个 README 及 i18n、5 个测试/夹具、1 个 e2e、2 个新增快照
夹具等）。实质源码改动三处，全部在本仓不消费的包里（`package.json` 与 20 份插件 manifest 对
`tool-pwsh` / `ui-tool` / `webworker-runtime` 的引用 grep 为零）：

| 条目 | 判定 | 依据 |
|---|---|---|
| PowerShell 工具执行时接受省略 `description`（schema 仍 required，执行/回放接受缺省；`parameters.required` 改为只在返回值上声明） | **归上游**；本仓无 `tool-pwsh` 消费点 | `packages/shell/tool-pwsh/src/index.ts`（`description?: string`、`args.description?.trim().length === 0`、`return { ...tool, parameters: { ...tool.parameters, required: ['description', 'command'] } }`） |
| 终端卡片模型：`isSpilledShellCall` 更名为 `isStatuslessShellCall`，新增超时转后台标记 `PROMOTED_MARKER`；一次性 `bash`/`pwsh` 识别不再限定 `bash`；工具视图 `bash-sample.tsx` 换用新名字 | **归上游**；本仓无 `ui-tool` 消费点 | `packages/client/ui-tool/src/client/tool/models/terminal-card-model.ts`、`.../toolviews/bash-sample.tsx` |
| `apps/web` 的 `preview-boot.e2e.ts` 与 `webworker-runtime` 的 vfs 夹具/README、`snapshots/session/pwsh-omitted-description` 夹具 | **无关**：上游自己的 e2e、夹具与文档 | `git diff --name-status`（22 个非 manifest 文件） |

未命中的面（负面证据）：`apps/desktop-host` 仅版本行（握手协议未动）；cordis/schemastery 钉版不变
（仍 4.2.1 / 3.20.1，本轮无 peer blocker）；`computer-use/*` 未动（CUA 默认启用状态与 rc.4 相同）；
本仓 25 份根 + 20 份插件 manifest 中的所有 `@deepseek-ai/dsh*` 规格都需从 `^0.3.0-rc.4` 改为
`^0.3.0-rc.5`（462 处）。

## 2 适配动作

- 21 份 manifest：`^0.3.0-rc.4` → `^0.3.0-rc.5`（462 处，仅 dsh 规格；无 cordis/schemastery 变化）；
  清根 `node_modules` + `package-lock.json` 后全新 `npm install` 重生成根 lock（rc.4 记录 K2：旧 lock 钉着
  上一线精确 peer，`--package-lock-only` 会 ERESOLVE）；20 个插件按 `--legacy-peer-deps` 逐一清装。
- changeset `changesets/kernel-0.3.0-rc.5.md`（`shell: none`、插件清单为空）。
- **零插件源码改动、零插件版本抬升**（采纳键随 `dshVersion` 变，suiteVersion 不变 `ca6a272b`）。

## 3 执行时发现的

| # | 发现 | 修法 |
|---|---|---|
| K1 | 根全新安装只漂了 2 个非内核包：`electron 44.13.2 → 44.13.3`（同小版本补丁）与 `node-abi 4.43.0 → 4.45.0`（`@electron/rebuild` 的依赖，仅出现在打包开发链，不进运行时；`sax` 保持 rc.4 后的 `1.8.1` 未动，故 rc.4 的更新发现检查不重复触发） | 接受，不钉回；无运行时行为风险 |
| K2 | 本机 shell 环境带 `ELECTRON_RUN_AS_NODE=1`：以 `electron.exe` 直接跑 `probe-launch-folder.mjs`（纯 Node 脚本、无 `app.quit()`）时脚本打印 `RESULT: PASS (22 checks)` 后 Electron 进程不退出，看起来像探针卡死 | `ELECTRON_RUN_AS_NODE=1` 下 Electron 模块退化成 Node，`require('electron')` 拿不到 API（`probe-routes` 首次运行报 `app is undefined`、`whenReady` 未定义）；需 `env -u ELECTRON_RUN_AS_NODE` 才能作为 Electron 跑；而纯 Node 探针（`probe-launch-folder.mjs`）直接 `node` 跑。修正后 `probe-routes` PASS 32、`probe-launch-folder` PASS 22、`probe-workbench` PASS 53 `[实测]` |

## 4 门禁 `[实测 2026-12-23]`

| 门 | 结果 |
|---|---|
| `npm run typecheck`（外壳） | exit 0 |
| `npm run build` | exit 0 |
| `check:graph` | exit 0（`20 plugins, followed line ^0.3.0-rc.5`，no violations） |
| 20 个插件 install/build/typecheck/test + `plugin-gates` | 20/20 五腿全绿 |
| `npm test`（根） | 805 项 / 804 过 / 0 失败 / 1 跳过（与 rc.4 轮持平） |
| `check:slots` / `check:suites:gate` / `check:touchpoints:gate` / `check:primitives` / `check:remote-injects` | 全部 exit 0 |
| `check:surface -- --used-only` | exit 0 |
| `check:preflight --line-policy=exact`（安装线） | **0 blocker / 12 note** |
| `check:preflight -- --npm 0.3.0-rc.5` | **0 blocker / 12 note**；payload 仅 `dsh-client-ui-sidebar` 1 个文件（版本行） |
| lock 解析面 | dsh 条目全部 0.3.0-rc.5（53 个）；`cordis 4.2.1`、`schemastery 3.20.1`（本轮未变） |
| 两处版本解析（根 + 插件树） | 均 0.3.0-rc.5（`dsh-app-boot`、`plugin-archives` 的 `dsh-client-connection`） |

## 5 真机 `[实测 2026-12-23]`

本机打了一份 win32-x64 产物：

```
runtime-dist/dsh-runtime-win32-x64-0.3.0-rc.5.tgz       139.9 MB，24589 文件，sha512 9ad22df9…8d03837
runtime-dist/office-payload-win32-x64-0.3.0-rc.5.tgz    74.9 MB, version 0.2.5, engine win32-x64
manifest: dshVersion 0.3.0-rc.5, suiteVersion ca6a272b（与 rc.4 相同：无人抬版本时的预期值）
```

| 检查 | 结果 |
|---|---|
| `npm run verify -- --tgz …rc.5.tgz` | **all checks passed**（65 项 ok） |
| `probe-routes.cjs --tgz …rc.5.tgz` | **PASS（32 checks）** |
| `probe-workbench.cjs --tgz …rc.5.tgz` | **PASS（53 checks）** |
| `probe-launch-folder.mjs --kernel scratch/rt-rc5/runtime` | **PASS（22 checks）** |
| 隔离 `DSH_HOME=scratch/rc5-home` 的 `electron . --remote-debugging-port=9222` + `DSH_APP_DEV_KERNEL=scratch/rt-rc5/runtime` + `DSH_APP_DEV=1` | `local kernel: dsh 0.3.0-rc.5+suite ca6a272b`、`web transport (host package 0.3.0-rc.5)`、`dsh host ready (web transport)`；界面 CDP 读数：根节点 1 个子节点、`data-slot-error` 0、console 无报错（`scratch/rc5-gates/dev-health.log`） |
| rc.5 两处用户可见改动（`tool-pwsh` 省略 `description`、超时转后台通用输出） | 均在发布包 `dsh-tool-pwsh` / `dsh-client-ui-tool` 内；本仓不消费这两个包，**未由本仓端到端驱动**，判定为归上游（上游自带 `tools.spec.ts` / `integration.spec.ts` / `preview-boot.e2e.ts` 覆盖） |

日志落盘：`scratch/rc5-gates/`（`verify-tgz.log`、`probe-routes.log`、`probe-workbench.log`、
`probe-launch-folder.log`、`dev-boot.log`、`dev-health.log`、`plugin-gates.log`、`build-runtime.log`）与
`scratch/rc5-*.log`（静态门禁、根测试、typecheck/build）。

## 6 发布影响

- 无插件抬版本 → `suiteVersion` 不变（`ca6a272b`）；采纳键随 `dshVersion` 变为 `0.3.0-rc.5+<suiteVersion>`。
- 办公载荷不变（kit 0.2.5）。
- 用户可见变化：PowerShell 工具在模型省略 `description` 时也能执行；前台命令超时转为后台任务后，
  界面显示「命令已转后台、暂无退出码」的通用输出而非伪造退出状态（两者均为上游内核包行为，随线生效）。
- 发布：本线记录提交为 `8f17711`；其后随 0.4.0-rc.1 换线以 runtime-0.4.0-rc.1 + 外壳 v0.21.7 发布（详见 `kernel-0.4.0-rc.1-upgrade.md` §7）。

## 7 后续项（本轮不顺手做）

- 沿用 rc.4 §7 的三项未关闭项（更新发现检查落成测试、`build-runtime` 镜像校验回退的注释与行为、
  macOS/Linux 端到端下载）。
- 本机 shell 的 `ELECTRON_RUN_AS_NODE=1` 会让 Electron 探针退化为 Node 运行（K2）——属于环境现象，
  未改任何脚本；下次在本机跑 Electron 探针前先 `env -u ELECTRON_RUN_AS_NODE`。
