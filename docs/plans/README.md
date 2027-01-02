# Plan index

`plans/` holds the plans that are open or freshly finished. **A plan's status lives only in its own
`- Status:` header** — this table is an index and carries no status column; the status vocabulary is in
[`../README.md`](../README.md).

| Plan | Subject |
|---|---|
| [archive-delete-hardening.md](archive-delete-hardening.md) | 归档删除：可撤销、无残留、Windows 可靠 |
| [codegraph-development-freshness.md](codegraph-development-freshness.md) | CodeGraph 开发期新鲜度与模型输出的真实性 |
| [codegraph-retrieval-upgrade.md](codegraph-retrieval-upgrade.md) | CodeGraph 检索升级：源码切片、分段召回、走查范围 |
| [codegraph-understanding-and-cost.md](codegraph-understanding-and-cost.md) | CodeGraph：少读文件也能读懂项目——概览稳态、签名与摘要、请求预取、影响面 |
| [codegraph-answer-sufficiency.md](codegraph-answer-sufficiency.md) | CodeGraph：答案要够用——调用点行文本、陈旧性点名、常驻上下文度量 |
| [codegraph-synthesized-edges.md](codegraph-synthesized-edges.md) | CodeGraph：合成边——IPC 通道、事件、路由的两半接进图里 |
| [kernel-0.2.1-pre-adaptation.md](kernel-0.2.1-pre-adaptation.md) | 0.2.1 预适配：alpha.3 变更映射与可先行项（superseded） |
| [kernel-0.2.2-alpha.2-preflight.md](kernel-0.2.2-alpha.2-preflight.md) | 0.2.2 预适配结论；rc.1 已在 §9 执行完毕，执行记录在归档（superseded） |
| [kernel-0.2.2-rc.2-upgrade.md](kernel-0.2.2-rc.2-upgrade.md) | 0.2.2-rc.2 换线：办公服务改名、技能名单 7→4、新内核 peer |
| [kernel-0.2.2-rc.3-upgrade.md](kernel-0.2.2-rc.3-upgrade.md) | 0.2.2-rc.3 跟随：侧边栏 HOC 座位、引擎私有依赖漏裁 |
| [kernel-0.2.2-rc.4-upgrade.md](kernel-0.2.2-rc.4-upgrade.md) | 0.2.2-rc.4 补丁跟随：两个客户端包的内部改动，无适配 |
| [kernel-0.2.2-rc.5-upgrade.md](kernel-0.2.2-rc.5-upgrade.md) | 0.2.2-rc.5 补丁跟随：dsh-web 等内部改动，无适配 |
| [kernel-0.4.0-alpha.1-preflight.md](kernel-0.4.0-alpha.1-preflight.md) | 0.4.0-alpha.1 预适配：辅助模型/workspace 多目录/pi-ai 1.11/会话存储 v3 等；2 blocker（新 peer、cordis 范围）+ 2 ADAPT，零代码改动（superseded，已在 rc.1 上执行） |
| [kernel-0.4.0-rc.1-upgrade.md](kernel-0.4.0-rc.1-upgrade.md) | 0.3.0-rc.5 → 0.4.0-rc.1 换线：cordis 冒号服务键、session-stop 载荷、WorkspaceFileScope roots、dsh-llm/types、ui-commands 类型与 client-ui 类型工程拆分；9 插件抬版本 |
| [kernel-0.4.0-rc.2-upgrade.md](kernel-0.4.0-rc.2-upgrade.md) | 0.4.0-rc.1 → 0.4.0-rc.2 跟随：POSIX 新建文本文件 0644、turn-tail 分支门、窗口控件留白收窄，均不碰套件接触面，零代码适配；§7 套件与上游的重合面复核，§8 收敛执行（退 office_to_pdf / 搜索来源切换 / 模型增删行，MCP 页换成内核连接器页 + 一次性迁移器） |
| [kernel-0.3.0-alpha.1-preflight.md](kernel-0.3.0-alpha.1-preflight.md) | 0.3.0 预适配：私有宿主握手、单一 office 技能、共享搜索过滤器；alpha.2 增量（Node 24.22.3 下限、cordis 4.2 预发布）；alpha.3 增量（React 19、`/client` 动态包、bundle 行包解析）；alpha.4 增量（session 数据层拆分、projection cache 读面删除、三条新 peer）；0.3.0-alpha.1 增量（exec-host 改名、`desktopFiles`/`models` Remote、`exec.parent` 变对象）（superseded，已在 rc.1 上执行） |
| [kernel-0.3.0-rc.1-upgrade.md](kernel-0.3.0-rc.1-upgrade.md) | 0.2.2-rc.5 → 0.3.0-rc.1 换线：壳层下发启动凭据、办公技能并为一个、会话数据层与三处 Remote/字段改名；执行时另发现 kit 钉版 0.2.5、主运行时 Node、swarm 能力标志与两处导出门禁失明 |
| [kernel-0.3.0-rc.2-upgrade.md](kernel-0.3.0-rc.2-upgrade.md) | 0.3.0-rc.1 → 0.3.0-rc.2 跟随：消费包仅注释 diff；Computer Use 进内置默认关（归上游）；预检 --dir 对 workspace 规格崩溃已修 |
| [kernel-0.3.0-rc.3-upgrade.md](kernel-0.3.0-rc.3-upgrade.md) | 0.3.0-rc.2 → 0.3.0-rc.3 跟随：cordis 4.2.1 / schemastery 3.20.1、dsh 规格 ^0.3.0-rc.3；CUA 默认启用（跟随上游，已真机核） |
| [kernel-0.3.0-rc.4-upgrade.md](kernel-0.3.0-rc.4-upgrade.md) | 0.3.0-rc.3 → 0.3.0-rc.4 跟随：仅 Bash 工具 `description` 可省略，两处源改动均在本仓不消费的包里，零代码适配 |
| [kernel-0.3.0-rc.5-upgrade.md](kernel-0.3.0-rc.5-upgrade.md) | 0.3.0-rc.4 → 0.3.0-rc.5 跟随：PowerShell 省略 `description` 与超时转后台的通用输出，改动均在本仓不消费的包里，零代码适配 |
| [memory-ability-upgrade.md](memory-ability-upgrade.md) | 记忆能力增强：每轮可见的卡片正文、召回回退、整理器诊断与删除保护 |
| [office-slash-entry.md](office-slash-entry.md) | Office 套件的 `/` 入口 |
| [plugin-codegraph.md](plugin-codegraph.md) | plugin-codegraph：图谱、三个阶段与三个模型工具 |
| [plugin-market-boundary.md](plugin-market-boundary.md) | 插件市场与上游 Discover 的边界与退役判据（决策记录） |
| [rewind-undo-parity.md](rewind-undo-parity.md) | rewind 撤回语义：压缩边界、availability、参与者注册表 |
| [startup-visual-refinement.md](startup-visual-refinement.md) | 启动页视觉打磨 |
| [suite-review-backlog.md](suite-review-backlog.md) | 套件审查 backlog（19 插件），按伤害程度排序 |
| [workbench-creator-entry.md](workbench-creator-entry.md) | 工作台的创造模式入口 |
| [workbench-hub.md](workbench-hub.md) | 工作台容器与它的两个座位 |
| [workbench-todo-upgrade.md](workbench-todo-upgrade.md) | 待办板升级：截止时间、清单、子任务、智能视图 |

A finished plan is not deleted: it records why the current shape was chosen. What the code does now is
`../ARCHITECTURE.md` and the domain document under `../agents/`.
