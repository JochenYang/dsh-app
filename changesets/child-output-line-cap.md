---
shell: patch
plugins:
---

主进程不再随子进程的一行输出无限增长：超长单行在 64 KiB 处截断转发，stderr 摘要只保留自身长度的内容。
The shell no longer grows with a single line of child output: an unterminated line is forwarded in 64 KiB pieces, and the stderr tail holds only what it reports.
