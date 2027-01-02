---
shell: none
plugins:
---

发版流程：内核 runtime 的平台无关工作（套件插件构建与门禁、desktop host 打包）改为每次发布只做一次，各平台 cell 直接取用；分层拆分挪到 Linux runner；runtime 产物内容不变。
Release pipeline: the runtime's platform-independent work (building and gating the suite plugins, packing the desktop host) now runs once per release and every platform cell takes the result; the layer split moves to Linux runners. The runtime artifact's contents are unchanged.
