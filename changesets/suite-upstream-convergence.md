---
shell: none
plugins: plugin-pdf, plugin-websearch, plugin-client-ui, plugin-mcp
---

套件与上游收敛：MCP 服务器改由内核自带的「插件 → 连接器」页管理（该页随本版默认开启；本套件早先配置的服务器会被一次性迁过去，「MCP 服务器」设置节退役；**之前停用的服务器在迁移全程不会被启动**；共享 home 配置里的服务器、以及桌面壳尚未更新到带连接器页的版本时，都不迁、保持原样运行）；Office 文档转 PDF 改用内核的 `document_convert`（`office_to_pdf` 工具退役）；网络搜索的来源在内核的「网页搜索与获取设置」页切换，本套件的页面只显示当前来源；「供应商管理」不再手动增删模型行（在官方「模型」页进行）。
Suite convergence with upstream: MCP servers are managed on the kernel's own Plugins → Connectors page (on by default from this release; servers once configured on the suite's own page are moved there once and the MCP settings section is retired — a server that was switched off is never started during the move, and servers configured in the shared home patch, or on a desktop shell that does not carry the Connectors page yet, are left exactly where they run today); converting an Office document to PDF now uses the kernel's `document_convert` (the `office_to_pdf` tool is retired); the web search source is switched on the kernel's Web search and fetch settings page and the suite's page only reports it; the Providers section no longer adds or removes model rows by hand (the official Models page does).
