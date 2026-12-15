---
shell: none
plugins: plugin-rewind
---

撤回插件：用户消息下方悬停时显示的撤回图标恢复——0.3.0 内核给消息气泡加了第二个子插槽，包装层的注入声明没跟上，组件一渲染就崩溃并被插槽系统撤下，消息还在但图标消失。
Rewind plugin: the recall icon under a user message is back — the 0.3.0 kernel gave the message bubble a second child slot and the wrapper's inject declaration had not followed, so the component threw on first render and was retired by the slot system, leaving the messages but no icon.
