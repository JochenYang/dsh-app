# 内核线 0.3.0-rc.2 → 0.3.0-rc.3：换线执行记录

- Status: done（**2026-12-16 已发布：runtime-0.3.0-rc.3 + 外壳 v0.21.5**，见 §8）
- Plan date: 2026-12-16
- 上游：`dsh-v0.3.0-rc.3`（2026-12-16T08:22Z，GitHub 预发）；npm `latest` 与 `next` 均已指向 0.3.0-rc.3
- 流程判据：[`../agents/kernel-line-regression.md`](../agents/kernel-line-regression.md)

> **预检**：`npm run check:preflight -- --npm 0.3.0-rc.3` → **1 blocker / 0 ADAPT / 12 note**：
> `[peers] @deepseek-ai/cordis ~4.2.1 ← @deepseek-ai/dsh-agent`（目标要求 `~4.2.1`，本仓声明 `4.2.0`）；
> payload：4 个消费包 4 个文件变化（`dsh-api-remotes`、`dsh-client-ui-sidebar`、
> `dsh-system-prompt`、`dsh-tools`）。成对 `--dir rc3 --baseline-dir rc2` → 0 blocker / 13 note
> （`--dir` 模式下 peer 范围不可判定是预期，见 rc.2 记录 K1）`[实测]`。

## 1 上游这一版相对 rc.2 动了什么 `[实测]`

`dsh-v0.3.0-rc.2..rc.3` 98 个提交、300 个文件。`packages/*/*/src` 的实质改动集中在
`computer-use/*`（cua/app-cast/cua-animations）与 `user-questions`/`cordis-host-runner` 等；
我们直接依赖的 35 个包里，只有 `dsh-api-remotes` 的 client.js 有增量（上游新增
`userQuestions/holdTimeout`、`watchTimeout` 两个流方法），其余消费包源码未变（逐包 `diff -rq`
核对 `[实测]`）。cordis 4.2.0→4.2.1、schemastery 3.20.0→3.20.1 的发布包只改版本号与子依赖
范围（`cordis-plugin-* ~1.2.1`、`cosmokit ~1.10.1`），代码无变化（npm pack 后 `diff -rq` 实测）。

| 条目 | 判定 | 依据 |
|---|---|---|
| **CUA（Computer Use）默认启用**：`ui-cua` 的 `Config.enabled` 默认 `false` → `true`；`offerSkill` 默认 `false` → `true`；新增 `approvalTimeoutMs`（默认 30s）、首次使用提示（FirstUseNotice）、`getApp` 前 `confirmFirstUse` | **跟随上游默认**（产品决定，记入 §7）；真机核 CUA 行激活、无拒绝行、首次提示/开关可用 | `packages/computer-use/cua/src/config.ts`、`src/client/mount.ts`、`src/first-use.ts` |
| CUA 投屏预览虚拟指针（app-cast/cua-animations） | **归上游** | `packages/computer-use/app-cast/src/client/*` |
| 聊天模式启用插件时带出非预期工具的工具集修复 | **归上游**；本仓无涉（`web-app/presets/chat.patch.yml` 新增原生工具白名单 `allow: [web_search, web_fetch]`） | `packages/bundle/web-app/presets/chat.patch.yml`、`packages/core/tool-registry-native/src/index.ts` |
| user-questions 超时改由远端流（`watchTimeout`/`holdTimeout`）观察 | **归上游**；本仓无任何 `user-questions` 消费点（grep 零命中） | `packages/interaction/user-questions/src/types.ts` |
| desktop-host 协议 | **未动**（`apps/desktop-host` 仅 `package.json` 版本行） | `git diff --stat` |

未命中的面（负面证据）：`engines` 仍 `^24.22.3 || >=26.13.1`（预检 `engines` 项）；办公套件仍
0.2.5（预检 `office-kit` 项）；`slots` 声明数、`overlay` 225 行目标、`skill-office` 单一
`office` 技能、`deps` 精确钉版、无新增 peer 均与 rc.2 一致（预检各 note 项）。

## 2 适配动作

- 21 份 manifest：`^0.3.0-rc.2` → `^0.3.0-rc.3`（dsh 规格）、`@deepseek-ai/cordis`
  `^4.2.0`/`4.2.0` → `^4.2.1`/`4.2.1`、`@deepseek-ai/schemastery` `^3.20.0`/`3.20.0` →
  `^3.20.1`/`3.20.1`（共 525 处文本替换，保格式）；重生成根 lock（删 lock + node_modules
  全新安装，registry.npmjs.org）。lock 内 `cordis 4.2.1`、`schemastery 3.20.1`；
  `cordis-plugin-* 1.2.1` 是子依赖（属 NON_LINE）。
- changeset `changesets/kernel-0.3.0-rc.3.md`（`shell: none`、插件清单为空，措辞含 CUA 默认启用
  与开关说明）。
- 无插件源码改动、无插件版本抬升（同 rc.2 轮理由：采纳键随 `dshVersion` 变，suiteVersion 不变）。

## 3 执行时发现的

| # | 发现 | 修法 |
|---|---|---|
| K1 | 重装依赖时 Electron 从 lock 的 44.12.2 漂到 44.13.0（`^44.4.1` 范围解析），本机无该版本缓存，`ensure-electron` 从 GitHub 下载卡住；设 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 后一次成功。重装共漂 4 个非内核小版本：electron 44.12.2→44.13.0、@types/react 19.3.3→19.3.4、brace-expansion 5.1.4→5.1.5、sax 1.6.1→1.6.2，无增删包 | 不手改 lock；按实测记录，镜像下载仅本机环境处理 |
| K2 | 升级后首次 `check:preflight --line-policy=exact` 报 215 个 blocker（插件本地 node_modules 仍是 rc.2 拷贝），跑完 20 插件重装后复跑为 **0 blocker / 12 note** | 属于逐步安装的预期中间态；记录门禁跑的顺序（先插件 install 再 exact） |

## 4 门禁 `[实测 2026-12-16]`

| 门 | 结果 |
|---|---|
| `npm run typecheck`（外壳） | exit 0 |
| `check:graph` | exit 0（`20 plugins, followed line ^0.3.0-rc.3`，no violations） |
| 20 个插件 install/build/typecheck/test + `plugin-gates` | 20/20 五腿全绿（codegraph 带本地 14 份语法走 CI 同款路径） |
| `npm test`（根） | 805 项 / 804 过 / 0 失败 / 1 跳过（与 rc.2 轮持平） |
| `check:slots` / `check:suites:gate` / `check:touchpoints:gate` / `check:primitives` / `check:remote-injects` | 全部 exit 0 |
| `check:preflight --line-policy=exact`（安装线，插件重装后） | **0 blocker / 12 note** |
| lock 解析面 | 根 lock 内 `cordis 4.2.1`、`schemastery 3.20.1`；`cordis-plugin-* 1.2.1` 为子依赖（NON_LINE）；其余 dsh 条目均 0.3.0-rc.3 |

## 5 真机 `[实测 2026-12-16]`

本机打了一份 win32-x64 产物（本机 Node 26.13.1；CI 产物用 24.22.3）：

```
runtime-dist/dsh-runtime-win32-x64-0.3.0-rc.3.tgz        sha512 见 .sha512 sidecar
runtime-dist/office-payload-win32-x64-0.3.0-rc.3.tgz     74.9 MB, version 0.2.5, engine win32-x64
manifest: dshVersion 0.3.0-rc.3, suiteVersion ca6a272b（与 rc.2 相同：无人抬版本时的预期值）
```

| 检查 | 结果 |
|---|---|
| `npm run verify -- --tgz …rc.3.tgz` | **all checks passed**（65 项 ok） |
| `probe-routes.cjs --kernel <树>` | **PASS（32 checks）** |
| `probe-workbench.cjs --kernel <树>` | **PASS（53 checks）** |
| `probe-launch-folder.mjs --kernel <树>` | **PASS（22 checks）** |
| 隔离 `DSH_HOME` 的 `npm run dev` + `DSH_APP_DEV_KERNEL=<rc3 树>` | `local kernel: dsh 0.3.0-rc.3+suite ca6a272b`、`web transport (host package 0.3.0-rc.3)`、`dsh host ready`；日志无 `did not activate` / 加载失败 / 拒绝行；主界面渲染正常 |
| CUA 默认启用（rc.3 产品变化） | 运行时含 `dsh-cua`/`dsh-cua-windows`；启动后两个 `dsh-cua-windows.exe --serve` 原生 helper 进程在跑；设置 → 插件 → 内置插件配置出现「自动电脑操作」行，页面 `crashed` 0、console 无报错 |

CUA 的判定：**已加载且默认启用**（`ui-cua` 开关默认 true，原生 helper 已启动）。
首次使用提示（`cua-first-use`）与逐应用审批的交互路径本轮未驱动用户窗口验证，归后续
真机点查（与 rc.2 §7 ① 的 CUA 启用路径清单合并）。`probe-office-menu` 同 rc.2 轮未跑
（office 菜单面未动）。

## 6 发布影响

- 无插件抬版本 → `suiteVersion` 不变（按 rc.2 轮实测值 `ca6a272b`）；采纳键随 `dshVersion`
  变为 `0.3.0-rc.3+<suiteVersion>`，已装用户经内核通道或外壳更新拿到新内核时整目录重解包。
- 办公载荷不变（kit 0.2.5），不触发载荷重下。
- **CUA 默认启用是用户可见变化**：更新后默认挂载 `cua-windows`（win）原生控制 provider 与
  `computer-use` skill；上游自带首次使用提示、逐应用审批、系统输入审批（默认开）；
  用户可在 插件页 → Computer use 关闭。渲染器可获得屏幕预览/指针动画（本壳的
  `sharedTexture` 由 desktop-host 提供，frames 通道只在有该服务时可用）。安全面按
  rc.2 guard 报告的口径：启用后的原生 helper 能力面依赖用户逐次审批。
- 发布仍是 runtime 先行、外壳随后（本次实际发布 patch 0.21.5，见 §8）。

## 7 产品层决定（业主可推翻）

- **CUA 跟随上游默认启用**：rc.3 把 `enabled` 默认改为 `true`，并在 `apply`/`installCua`
  中加了首次使用提示（`cua-first-use`，带确认按钮与倒计时）与 `approvalTimeoutMs`（30s，
  交互卡片悬停/聚焦停表）作为护栏；桌面壳不另加 overlay 关闭。用户可在 插件页 → Computer use
  关闭。若真机发现默认启用导致首启交互异常（首次提示卡死、激活失败、设置页异常），回退为
  overlay 设 `ui-cua` `config.enabled: false` 并记在此。

## 8 发布记录 `[实测 2026-12-16]`

提交：`d1713fe` 换线（含 changeset 片段）、`71fbc20` 版本与 changelog；
`main` 与 `v0.21.5` 已推送，推送后的 CI 49817628589 全绿。独立审查
（reviewer）approve-with-comments，无 P0–P2，P3 为 lock 漂移记录与账本版本预期两条备注。

- **runtime 先发**（run 49818843457，workflow_dispatch）：首 attempt 的
  macOS arm64 cell 因 GitHub 托管 runner 未分配到被 cancelled（「not acquired by
  Runner of type hosted」），`gh run rerun --failed` 的 attempt 2 补跑成功。六 cell +
  `mirror-runtime` 全绿，`app` 按设计 skipped。六份 manifest 均
  `dshVersion 0.3.0-rc.3`、`suiteVersion ca6a272b`；六份 office 载荷齐
  （win/mac `0.2.5-py3.12.14`、linux `0.2.5`）；release 保持 prerelease。
- **外壳随后**（tag `v0.21.5` → run 49830908268）：四 app cell 全绿，runtime 按设计跳过；
  每 cell 日志打印 `bundled kernel: dsh-runtime-<cell>-0.3.0-rc.3.tgz` 且 manifest 目标匹配。
  draft 21 资产；`gen-release-notes.mjs v0.21.5` 双语 notes 发布（`gh release edit` 两次
  遇网络超时，改用 REST API PATCH 带 notes 发布成功）。
- **ModelScope 镜像**：发布触发 run 49833431151 `OK`（21 文件、`releases/latest/`
  17 个 0.21.4 旧文件清掉）。
- 仍开放：CUA 首次使用提示与逐应用审批的交互路径真机点查（§5）、`tar` major 升级（rc.2 §7 ②）。
