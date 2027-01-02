---
shell: none
plugins:
---

发版流程：内核 runtime 的平台无关工作（套件插件构建与门禁、desktop host 打包）改为每次发布只做一次，各平台 cell 直接取用；分层拆分挪到 Linux runner；runtime 产物内容不变。同版本重切时先撤下旧的分层索引再替换整包，撤不下来就停止该平台的上传；外壳安装包只在 runtime 已证明可复用或本次构建全部成功时发布；本地运行 `--pack-host` 只清理它自己产出的 host 包，目录里有其它 tarball 时拒绝而不删除。
Release pipeline: the runtime's platform-independent work (building and gating the suite plugins, packing the desktop host) now runs once per release and every platform cell takes the result; the layer split moves to Linux runners. The runtime artifact's contents are unchanged. A re-cut takes the old layer index down before it replaces the tarball and stops that platform's upload when the index cannot be proven gone; installers publish only when the runtime was proven reusable or this run's build fully succeeded; `--pack-host`, run by hand, cleans only the host tarballs it wrote and refuses a directory holding any other tarball instead of deleting it.
