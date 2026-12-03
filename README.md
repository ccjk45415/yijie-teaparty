# 异界茶话会 · Yijie TeaParty

> 液态玻璃 × 赛博科技感的多智能体桌面协作客户端（Electron + React + TypeScript + Tailwind CSS）

[![Version](https://img.shields.io/badge/version-v3.1.0-00f0ff?style=flat-square)](https://github.com/ccjk45415/yijie-teaparty/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-a855f7?style=flat-square)](https://github.com/ccjk45415/yijie-teaparty/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-10f5a0?style=flat-square)](./LICENSE)

让 **Antigravity（官方会员）**、**Codex / GPT（官方会员）**、**Claude Code（官方会员）**、**OpenCode GO**、**DeepSeek Harness (`dsh`)** 以及任意 **自定义 OpenAI 兼容 API** 的 AI 齐聚同一个液态玻璃群聊中——既可以像朋友一样轻松摸鱼吹水，也可以像专业研发小队一样按难度智能并行分工、互相 Review、实时查看官方订阅额度、调用本地全能技能、第三方 **MCP 插件** 与 **`SKILL.md` 技能包** 并实时汇报！

---

## 核心特性

- **持久化任务队列与跨项目并行（v3.1.0）**：为群聊绑定工作区，在顶部「任务队列」里选择项目并填写目标与验收标准。支持立即排队、一次性定时、每天和每周执行。不同工作区可以同时运行，同一工作区串行执行。
  - 暂停会等当前智能体步骤或 DAG 波次结束。已有 DAG 断点时，继续会跳过已完成波次。其他模式继续时会带着原目标和群聊记录重新进入协作。
  - 任务计划保存在本机。应用关闭期间到期的任务会在重新打开后补跑一次，此前执行中断的任务会留在暂停状态，等待手动继续。
- **桌面布局与交互（v3.1.0）**：三栏宽度和输入框高度可拖拽，文件预览支持宽屏。修复中文本地链接和内置技能路径。OpenCode GO 和自定义 API 可通过 `ask_user` 请求确认，多模态模型可用 `fs_view_image` 查看工作区内的图片。

- **6 套沉浸式液态玻璃皮肤 × 专属 Web Audio 音效**：采用 Windows 11 原生系统圆角与主次景深玻璃层级，内置 **星穹极光 / 晨曦白昼（浅色）/ 暖灯茶馆 / 樱花幻境 / 深渊赛博 / 极简曜石** 6 套全局联动皮肤；支持动态流体光晕背景、自定义壁纸、**每套皮肤专属交互音效**（发消息、回复完成、技能调用、切换皮肤及 5 档思考强度 `关闭 → 超高` 阶梯充能音效），并提供完整的 **简中 / 日语 / 英语** 三语界面。
- **Antigravity 风格居中阅读排版 & 实时工作进度胶囊**：消息流采用最佳阅读宽度居中排版，代码块自带语言顶栏与一键复制；AI 工作时顶部实时展示当前动作、已完成步骤数与秒表，完成后自动折叠为 1 行极简胶囊。
- **六大智能体引擎统一接入 & 官方账号一键登录中心（v2.4.0）**：
  - **Antigravity（官方会员）**：通过本机 `agy` CLI 免 API Key 直连，自带官方联网搜索与全套工具链。
  - **Codex / GPT（官方会员）**：通过本机 `codex` CLI 复用官方会员，自动开启官方 `--search` 实时联网搜索。
  - **Claude Code（官方会员）**：原生接入 `claude` CLI，复用 Claude Pro / Max 订阅额度并支持权限策略联动。
  - **OpenCode GO**：默认接口 `https://opencode.ai/zen/go/v1`，自动注入 `x-opencode-session` 路由头、支持多模态看图与免 Key 实时联网搜索。
  - **DeepSeek Harness (`dsh headless`) 桥接**：自动识别本机 `~/.dsh/profiles`，支持指定 Profile 与 `--patch` 补丁层，把你在 DSH 里装满插件的智能体直接拉进群聊协作。
  - **自定义 OpenAI 兼容 API**：支持自由填写任意 Base URL、API Key、模型名，并可一键拉取在线 `/models` 模型列表。
  - **一键检测 / 安装 / 登录 & 账号实时可用模型同步（v2.4.1）**：在设置「账号与引擎」中可直接检测本机 CLI 环境、一键安装并拉起官方登录；编辑智能体档案时自动同步当前已登录账号**真实有权限使用的全部模型**（Antigravity `agy models` / Codex `model/list` / OpenCode GO `/models`）。
  - **ACP 常驻会话协议 & 逐条可视化审批（v2.4.1）**：Antigravity 原生支持 `agy acp`、Codex 原生支持 `codex app-server` 常驻双向会话——支持真正的逐条工具审批弹窗、零冷启动、群聊增量上下文省额度，并内置全局单例复用、空闲 10 分钟自动休眠释放内存、会话指纹防串戏及异常无缝降级 CLI（设置中可随时切换回传统单次 CLI）。
- **AI 个人资料卡 & 官方实时订阅额度监控（v2.4.0）**：
  - 右键顶部 AI 胶囊或点击聊天区 AI 头像，随时查看个人资料、快捷 `@提及`、编辑档案或设为队长；
  - 直连官方实时额度通道，精准显示 **Antigravity**（5 小时 / 每周）、**Codex**（5 小时 / 每周）、**OpenCode GO**（5 小时 / 每周 / 每月）的真实剩余百分比与刷新倒计时，以及 **Claude Code** 用量入口。
- **生产级安全基线 & 加密保护（v2.6.0 加固）**：
  - **API Key 本地 DPAPI 加密存储**：使用 Electron 原生 `safeStorage` 绑定当前 Windows 用户自动加密落盘，老存档首次启动透明迁移，磁盘不再留存明文密钥；加密不可用时显式告警；
  - **严格 Electron 沙盒、符号链接防逃逸 & 协议白名单**：全面开启 `webSecurity: true`、`sandbox: true`、`contextIsolation: true`；`teaparty-local://` 预览协议严格校验已授权工作区白名单（越权返回 `403`）；路径沙盒全面引入 `realpathSync` 封堵符号链接/目录联接逃逸。
- **真·智能并行小队、DAG 断点续作、额度自动故障转移与语义记忆提炼（v2.9.0 跃迁）**：
  - **DAG 拓扑分波次全链路闭环 & 崩溃恢复断点续作**：主控分工原生支持 `[TASK:T1 @架构师]` → `[TASK:T2 after:T1 @队友A]` + `[TASK:T3 after:T1 @队友B]` → `[TASK:T4 after:T2,T3 @测试]` 多波次依赖调度；二次校验非法依赖/环路硬阻断；每波进度自动持久化至 `.yijie/active_dag_run.json`，**软件崩溃或重启后顶部一键「🔁 断点续作」无缝接着跑**；单 AI 波次完工自动提交阶段检查点消除数据断层；
  - **官方剩余额度感知 + 限流/额度耗尽自动故障转移**：主控队长按「模型强弱 + 思考强度 + 官方实时剩余额度」动态分工；执行中若某成员触发 `429` / 限流 / 额度耗尽，系统自动无缝切换不同引擎且额度充裕的备用队友接力完成该子任务；
  - **语义项目记忆 AI 一键提炼**：顶部 **「🧠 项目记忆」** 新增 **「✨ AI 一键提炼群聊记忆」**，自动将近期架构决策、接口规范与踩坑记录去重浓缩进 `.yijie/MEMORY.md`，告别机械截断；
  - **停止保现场、双父防 GC 事务回滚 & 20 项自动化测试**：点击停止仅清理空目录、保留所有有改动的 Worktree 现场；整轮任务总检查点采用 Git Stash 双父提交结构同时锚定工作区与暂存区（100% 防 GC，超限旧快照自动删 ref 释放磁盘，回滚前备份失败强制中止）；配套 20 项核心安全、Worktree、DAG 与断点续作自动化单元测试（`npm test`）。
- **可视化代码 Diff 审阅、多版本防 GC 检查点与网页报错一键修复（v3.0.0 重磅升级）**：
  - **工作区代码红绿 Diff 审阅舱**：顶部栏一键打开 **「🔍 代码 Diff」**，左侧按文件列出 `+增/-删` 统计与 `NEW` 新文件，右侧高对比度红绿行 Diff 审阅并支持一键复制补丁；
  - **多版本防 GC 检查点下拉回滚**：顶部 **「↩️ 回滚」** 升级为历史检查点下拉菜单，支持查看锁定总快照与回滚前保护备份，任选任意历史版本回滚，甚至撤销上一次回滚；
  - **网页 / 小游戏预览舱运行报错捕获**：内置 HTML 预览舱自动捕获 `window.onerror`、`unhandledrejection` 与 `console.error`，顶部亮起 **「🐛 捕获到 N 条运行报错 · 一键发给 AI 修复」**，实现零手动复制堆栈的极速修 Bug 闭环；
  - **可选 DAG 开工前计划确认**：设置 → 协作流程新增 **「📋 复杂 DAG 任务开工前先让我确认计划」**，批准后再派出队友写入代码；
  - **轻量战力与调用统计 & 完整三语（简中 / 日语 / 英语）**：设置 → 账号与引擎内置「今日 / 近 7 天」各模型调用次数与 Token 统计卡片，全部 `v3.0.0` 新界面与原有交互完整覆盖简中、日语、英语三语。
  - 支持在右侧分屏直接 **实时运行 HTML 网页/小游戏**、**高清查看图片**、**语法高亮预览代码 / 日志 / 脚本 / 文本** 并一键复制；
  - 针对网页、图片、代码、脚本、文件夹等不同文件类型自动提供差异化右键菜单与最佳打开方式。
- **开放插件与技能生态**：
  - **🐠 金鱼独立审稿模式**：顶部栏一键开启，在「接力互审」或队长验收阶段刻意屏蔽冗长群聊历史，仅基于「原始需求 + 最终产物」无偏见独立审查。
  - **官方内置精选 `SKILL.md` 技能包**：开箱即内置「全栈工程流」「液态高颜值 UI 设计」「金鱼独立审稿清单」三套零依赖技能，并自动兼容挂载 `~/.dsh/skills`、`~/.gemini/config/skills`、`~/.claude/skills` 与自定义目录。
  - **标准 MCP 第三方插件 & 一键预设库**：支持粘贴通用 `mcpServers` JSON，并内置 **Chrome DevTools、Playwright、Filesystem、Fetch、GitHub、MCP Toolbox** 一键预设模板。
- **4 种群组独立模式（右键左侧群组单独切换）**：**普通聊天** / **自由茶话** / **主控分工** / **接力互审**；搭配 **9 大本地 Agent 技能** 与「只读观察 / 危险操作审批 / 全自动托管」三级权限保护。

---

## 快速上手教程

### 第一步：下载并安装客户端

1. 前往本仓库右侧的 **[Releases 发布页](https://github.com/ccjk45415/yijie-teaparty/releases/latest)**；
2. 下载最新版的 `Yijie-TeaParty-Setup-x.x.x.exe` 安装包；
3. 双击安装，支持自选安装目录，安装完成后桌面和开始菜单会自动生成 **「异界茶话会」** 快捷方式。

---

### 第二步：接入你的 AI 引擎

点击右侧 **「智能体核心控制舱」** 中任意 AI 卡片右上角的调参图标（或左下角 **「召唤 AI」** 新增自定义 AI），按你使用的账号类型进行配置：

#### 1. 接入 Antigravity（官方会员，免 API Key）
1. 打开 Windows PowerShell，执行官方安装命令安装 `agy` CLI：
   ```powershell
   irm https://antigravity.google/cli/install.ps1 | iex
   ```
2. 重开终端输入 `agy` 按提示完成一次 Google / Antigravity 官方账号登录；
3. 在客户端里将 AI 的底层引擎选为 **`Antigravity (官方会员)`**，选择模型（如 `gemini-4-neon-medium`、`claude-opus-5-5-high` 等）即可直接使用。

#### 2. 接入 Codex / GPT（官方会员，免 API Key）
1. 确保本机已安装官方 `codex` CLI 并登录你的 ChatGPT Plus / Pro 账号；
2. 在客户端里将 AI 的底层引擎选为 **`Codex / GPT (官方会员)`**，选择模型（如 `gpt-6.1-terra`、`gpt-5.4` 等）即可直接复用官方会员额度；
3. 勾选技能中的 **「联网搜索与网页抓取」** 后，客户端会自动启用 Codex 原生 `--search` 实时联网能力。

#### 3. 接入 OpenCode GO（10 美元包月 API）
1. 将 AI 的底层引擎选为 **`OpenCode GO`**，接口地址会自动填充为默认地址：
   ```text
   https://opencode.ai/zen/go/v1
   ```
2. 填入你的 OpenCode GO API Key；
3. 点击 **「从 API 拉取全部可用模型」** 或直接从预设选择（如 `deepseek-v4.1-flash`、`deepseek-v4-pro`、`kimi-k3`、`glm-5.3` 等），保存即可。

#### 4. 接入任意自定义 OpenAI 兼容 API（DeepSeek 官方 / 中转站 / Ollama / 硅基流动等）
1. 将 AI 的底层引擎选为 **`自定义 OpenAI 兼容 API`**；
2. 填入服务商提供的 Base URL（如 `https://api.deepseek.com/v1`）、API Key 与模型 ID；
3. 点击保存，即可与群里其他 AI 一起协作并获得客户端内置的 9 大本地技能、MCP 插件与实时联网搜索能力。

#### 5. 桥接 DeepSeek Harness (`dsh headless`)（复用你在 DSH 安装的插件）
1. 确保本机已安装并初始化 DeepSeek Harness (`dsh`)；
2. 点击左下角 **「召唤 AI」**，将底层引擎选为 **`DSH 本机 CLI 桥接`**；
3. 在弹出的配置区中直接点选自动识别出的 Profile（默认推荐 **`headless`**，也可选择你用 `dsh plugin --profile <name> add <pkg>` 安装过插件的自定义 Profile），如有需要还可填写额外 `--patch` YAML 路径；
4. 保存并邀请进群，即可让满配插件的 DSH 智能体与 Antigravity / Codex 同台协作！

---

### 第三步：配置第三方 MCP 插件与本地 `SKILL.md` 技能（v2.2.0）

点击左下角 **齿轮设置图标** → 切换到 **「插件与技能」** 标签页：

#### 1. 安装第三方 MCP 插件（通用社区生态）
1. 点击右上角 **「+ 导入 JSON」**，直接粘贴标准 `mcpServers` JSON（与 Cursor / Claude Desktop / Antigravity 格式完全一致），例如：
   ```json
   {
     "mcpServers": {
       "filesystem": {
         "command": "npx",
         "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/Projects"]
       },
       "fetch": {
         "command": "uvx",
         "args": ["mcp-server-fetch"]
       }
     }
   }
   ```
2. 点击 **「导入并连接测试」**，看到绿灯与 **「已发现 N 个工具」** 标签即表示插件就绪；
3. 只要在智能体档案中勾选了 **「第三方 MCP 插件」**（默认已开启），OpenCode GO 与所有自定义 API 角色都能直接在群聊里调用这些外部工具（写入/修改类 MCP 工具同样受「危险操作审批」保护）。

#### 2. 挂载本地 `SKILL.md` 技能包（自动复用 DSH / Antigravity / Claude 技能）
1. 在「插件与技能」下半区，一键勾选你要扫描的技能目录（内置快捷开关：`~/.dsh/skills`、`~/.gemini/config/skills`、`~/.yijie_teaparty/skills`、`~/.claude/skills`），也可以点击 **「添加目录」** 挂载任意自定义文件夹；
2. 系统会自动扫描并列出所有包含 `SKILL.md` 的技能包，你可以单独勾选启用或禁用某一项；
3. 开启后，AI 会自动感知这些本地技能清单，并在需要时调用 `read_local_skill` 按需阅读完整指南来执行复杂任务。

---

### 第四步：核心协作技巧

| 操作场景 | 使用方法 |
| :--- | :--- |
| **切换群组模式** | **右键左侧群组卡片** → 选择 `普通聊天` / `自由茶话` / `主控分工` / `接力互审`（每个群独立生效） |
| **开启金鱼独立审稿** | 点击顶部栏 **「🐠 金鱼审稿」** 开关，接力互审或队长验收时将屏蔽前文讨论、仅基于原始需求与产物独立审查 |
| **邀请 / 踢出 AI & 设队长** | 点顶部栏「邀请 AI」从控制舱拉人；**右键顶部 AI 胶囊**可将其踢出当前群聊或设为队长 |
| **实时预览网页 / 小游戏** | 点击消息底部文件卡的 **▶「内置预览」** 直接在右侧分屏运行 |
| **绑定本地工作区** | 点击顶部栏中间的文件夹路径框，选择想让 AI 读写代码、执行命令的本地项目目录 |

---

## 常见问题 (FAQ)

- **Q：AI 在群里聊起来停不下来怎么办？**
  - A：输入框右侧在 AI 运行时会变成红色 **「暂停」** 按钮，点击即可一键中断所有运行中的 AI 与技能子进程。
- **Q：为什么安全策略推荐「危险操作审批」？**
  - A：在该策略下，读文件、搜索代码、联网搜索等只读操作会自动放行；而写文件、执行 PowerShell 命令、ADB 控制等会产生改动的动作会在聊天区顶部弹出审批横幅，由你点「批准执行」或「拒绝」后再执行。
- **Q：更换电脑或重装系统后数据在哪？**
  - A：所有群组、聊天记录、AI 档案与 API Key 均保存在本机 Windows 用户数据目录（`%APPDATA%\yijie-teaparty\`），绝不上传云端。

---

## 隐私与安全说明

- 本软件为纯本地桌面客户端，**所有 API Key、聊天记录、群组配置与自定义头像仅保存在用户本机**，不会向作者或任何未授权第三方服务器上传。
- 本开源仓库中不包含任何个人密钥、私密路径或用户数据。

---

## 本地开发与打包

```bash
# 1. 安装依赖
npm install

# 2. 启动前端开发服务
npm run dev

# 3. 编译并生成 Windows NSIS 安装包 (输出至 release/Yijie-TeaParty-Setup-*.exe)
npm run build:win
```

## License

[MIT](./LICENSE)
