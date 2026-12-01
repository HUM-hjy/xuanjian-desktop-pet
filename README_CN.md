# 玄鉴仙族桌宠 v3.4.2

Electron 水墨桌宠。平时只显示桌宠；右键短菜单（管理 / 打开 Grok Bot / 隐藏 / 退出）；悬停出底栏（含打开 Grok Bot）；`Win+Alt+P`（失败则 `Ctrl+Shift+P`）显示并聚焦。

管理器：
- 「打开 Grok Bot」通过 `grokbot://` 唤起本机 Grok Bot（失败则尝试启动 `%LOCALAPPDATA%\Programs\Grok Bot\Grok Bot.exe`）
- 自定义角色可「改名」；自定义造型点 ✎ / 双击可改名
- 多套衣服名字清晰；顶栏「玄」为青色；可添加角色/造型

构建：`npm run dist` → `dist/玄鉴仙族桌宠.exe` 与 zip。

桌宠身侧有一笺（同一窗口，随宠物拖动）：番茄钟（专注 / 休息分钟可改）、期限、展开后的处理器 / 内存 / 显卡 / 上下行，以及「主屏」「扩展」两印。数据写在本应用的用户目录（`tools.json`，与 `settings.json` 同处），不进安装目录。逻辑自测：`node scripts/test-tools.js`。
