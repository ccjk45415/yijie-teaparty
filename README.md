# 异界茶话会 · Yijie TeaParty

> 液态玻璃 × 赛博科技感的多智能体桌面协作客户端（Electron + React + TypeScript + Tailwind CSS）

## 核心特性

- **液态玻璃 × 赛博科技感 HUD**：支持 Windows 11 原生 Acrylic 透明材质、4 套液态主题（星穹极光 / 深渊赛博 / 樱花幻境 / 极简暗夜）、自定义壁纸、透明度与布局密度调节。
- **多智能体统一接入**：
  - **Antigravity（官方会员）**：通过本机 `agy` CLI 免 API Key 直连。
  - **Codex / GPT（官方会员）**：通过本机 `codex` CLI 复用官方会员。
  - **OpenCode GO**：默认接口 `https://opencode.ai/zen/go/v1`，自动管理 `x-opencode-session` 路由头与多模态看图。
  - **自定义 OpenAI 兼容 API**：自由配置任意 Base URL、API Key、模型名，并支持一键拉取在线 `/models` 列表。
- **4 种群组独立模式（右键群组切换）**：
  - **普通聊天**：轻松日常群聊，不触发任务拆解与自动工具执行。
  - **自由茶话**：全员自由讨论与互相 `@接话`。
  - **主控分工**：队长自动拆解任务同步至右侧战术看板，成员并行/依次执行并汇报。
  - **接力互审**：AI 回复中互相 `@队友` 自动接力与代码 Review。
- **9 大常用 Agent 技能 & 安全审批**：文件读写、终端指令、代码搜索、网页抓取、Git 版本控制、浏览器打开、电脑桌面控制、ADB 安卓控制、系统与剪贴板。
- **桌面级交互体验**：内置 HTML/小游戏实时预览舱、Ctrl+V 秒贴截图、拖拽发文件、引用回复/撤回/重生成、简体中文 / 日本語 / English 三语切换、内置 GitHub Releases 自动检查更新。

## 隐私与安全说明

- 所有 API Key、聊天记录、群组配置与自定义头像**仅保存在本机用户数据目录**，绝不上传至任何第三方服务器，仓库源码中不包含任何个人密钥或私密路径。

## 本地开发与打包

```bash
npm install
npm run dev       # 启动 Vite 前端开发服务
npm run build:win # 构建并生成 Windows NSIS 安装包 (release/Yijie-TeaParty-Setup-*.exe)
```

## License

MIT
