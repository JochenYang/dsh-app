---
shell: none
plugins:
---

内核跟随 0.4.0-rc.2：macOS/Linux 上 `write` 与 `apply_patch` 新建的文本文件改为 0644 权限（受 umask 限制）；回合末尾的分支操作只在回合被中断时禁用；对话正文与右栏不再继承窗口控件的左侧留白，右栏分栏的收起动画修正。
Kernel follows 0.4.0-rc.2: text files `write` and `apply_patch` create on macOS/Linux now request 0644 (subject to the umask); the per-turn branch action is disabled only for interrupted turns; the transcript body and the right sidebar no longer inherit the window-control inset, and the split right-sidebar slide is fixed.
