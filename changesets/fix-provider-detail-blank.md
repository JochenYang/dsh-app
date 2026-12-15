---
shell: none
plugins: plugin-client-ui
---

供应商管理：点开任一 provider 不再让设置页整页变白——打开详情时读取实时模型目录的命名空间已随 0.3.0 内核线从 `session` 迁到 `models`，插件注入声明没跟上，内核因此卸载了整个设置区。
Provider management: opening a provider no longer blanks the whole settings page — the live model catalog read by the detail page moved from the `session` namespace to `models` with the 0.3.0 kernel line, and the plugin's inject declaration had not followed, so the kernel unmounted the whole settings section.
