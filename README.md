# 异界茶话会 · Yijie TeaParty

> 液态玻璃 × 赛博科技感的多智能体桌面协作客户端（Electron + React + TypeScript + Tailwind CSS）

[![Version](https://img.shields.io/badge/version-v2.3.0-00f0ff?style=flat-square)](https://github.com/ccjk45415/yijie-teaparty/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-a855f7?style=flat-square)](https://github.com/ccjk45415/yijie-teaparty/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-10f5a0?style=flat-square)](./LICENSE)

让 **Antigravity（官方会员）**、**Codex / GPT（官方会员）**、**OpenCode GO**、**DeepSeek Harness (`dsh`)** 以及任意 **自定义 OpenAI 兼容 API** 的 AI 齐聚同一个液态玻璃群聊中——既可以像朋友一样轻松摸鱼吹水，也可以像专业研发小队一样自动拆解任务、分工执行、互相 Review、调用本地全能技能、第三方 **MCP 插件** 与 **`SKILL.md` 技能包** 并实时汇报！

---

## 核心特性

- **6 套沉浸式液态玻璃皮肤 × 专属 Web Audio 音效（v2.3.0 全面升级）**：采用 Windows 11 原生系统圆角与主次景深玻璃层级，内置 **星穹极光 / 晨曦白昼（浅色）/ 暖灯茶馆 / 樱花幻境 / 深渊赛博 / 极简曜石** 6 套全局联动皮肤；支持动态流体光晕背景、自定义壁纸、**每套皮肤专属交互音效**（发消息、回复完成、技能调用、切换皮肤及 5 档思考强度 `关闭 → 超高` 阶梯充能音效，均可在设置里自由开关）。
- **Antigravity 同款实时工作进度胶囊**：AI 工作时顶部实时展示当前动作、已完成步骤数与实时秒表；完成后自动将思考过程与全部搜索/工具记录收起为 1 行极简胶囊，点击随时展开查看详情。
- **五大智能体引擎统一接入 & 全员实时联网**：
  - **Antigravity（官方会员）**：通过本机 `agy` CLI 免 API Key 直连，自带官方联网搜索与全套工具链。
  - **Codex / GPT（官方会员）**：通过本机 `codex` CLI 复用官方会员，自动开启官方 `--search` 实时联网搜索。
  - **OpenCode GO**：默认接口 `https://opencode.ai/zen/go/v1`，自动注入 `x-opencode-session` 路由头、支持多模态看图与免 Key 实时联网搜索。
  - **DeepSeek Harness (`dsh headless`) 桥接**：自动识别本机 `~/.dsh/profiles`，支持指定 Profile 与 `--patch` 补丁层，把你在 DSH 里装满插件的智能体直接拉进群聊协作！
  - **自定义 OpenAI 兼容 API**：支持自由填写任意 Base URL、API Key、模型名，并可一键拉取在线 `/models` 模型列表。
- **开放插件与技能生态（v2.2.0 ~ v2.3.0）**：
  - **🐠 金鱼独立审稿模式**：顶部栏一键开启，在「接力互审」或队长验收阶段刻意屏蔽冗长群聊历史，仅基于「原始需求 + 最终产物」无偏见独立审查，彻底打破群聊盲区同质化。
  - **官方内置精选 `SKILL.md` 技能包**：开箱即内置「全栈工程流 (`engineering-workflow`)」「液态高颜值 UI 设计 (`liquid-ui-design`)」「金鱼独立审稿清单 (`goldfish-code-review`)」三套零依赖技能，并自动兼容挂载 `~/.dsh/skills`、`~/.gemini/config/skills`、`~/.claude/skills` 与自定义目录。
  - **标准 MCP 第三方插件 & 一键预设库**：支持粘贴通用 `mcpServers` JSON，并内置 **Chrome DevTools、Playwright、Filesystem、Fetch、GitHub、MCP Toolbox** 一键预设模板，接入后 OpenCode GO 与自定义 API 全员可用。
- **独立全局智能体控制舱**：右侧控制舱常驻展示你创建的全部 AI，随时切换模型与思考强度（`关闭 / 低 / 中 / 高 / 超高`），不随切换群组变动；点「邀请 AI」即可从控制舱拉入当前群聊。
- **4 种群组独立模式（右键左侧群组单独切换）**：
  - **普通聊天**：轻松日常群聊，不拆任务、不自动跑本地修改类工具，但仍可按需实时联网搜索。
  - **自由茶话**：全员自由讨论，AI 回复中互相 `@队友` 会自动触发接话互动。
  - **主控分工**：队长自动拆解任务并同步至右侧「战术分工看板」，成员依次执行并汇报，最后由队长验收汇总。
  - **接力互审**：成员回复中互相 `@队友` 自动接力执行与代码 Review。
- **9 大常用 Agent 技能 & 安全审批**：文件读写、终端指令、代码搜索、联网搜索与网页抓取、Git 版本控制、浏览器打开、电脑桌面控制、ADB 安卓控制、系统与剪贴板；支持「只读观察 / 危险操作审批 / 全自动托管」三级权限。
- **桌面级交互体验**：内置 HTML/小游戏实时预览舱、Ctrl+V 秒贴截图、拖拽发文件、图片灯箱、引用回复/撤回/重生成、简体中文 / 日本語 / English 三语切换、每日自动检查 GitHub Releases 更新并弹窗提醒。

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

### 第四步：日常使用与群聊协作技巧

| 操作场景 | 使用方法 |
| :--- | :--- |
| **切换群组模式** | **右键左侧群组卡片** → 选择 `普通聊天` / `自由茶话` / `主控分工` / `接力互审`（每个群独立生效） |
| **新建 / 重命名 / 删除群组** | 点击左上角「建立新茶话群组」；**右键群组**可重命名、管理成员或删除群组 |
| **邀请 / 踢出 AI & 设队长** | 点顶部栏「邀请 AI」从控制舱拉人；**右键顶部 AI 胶囊**可将其踢出当前群聊或设为队长 |
| **查看 AI 工作状态** | 顶部胶囊与控制舱圆点：**发光绿灯** = 正在思考/干活，**灰色圆点** = 空闲待命 |
| **发送截图 / 照片 / 文件** | 输入框按 **`Ctrl+V`** 秒贴剪贴板截图；或直接**把文件/图片拖进窗口**；也可点输入框右侧图标选择 |
| **引用回复 / 撤回 / 重生成** | **右键任意消息气泡** → 选择引用回复、复制、撤回消息、重新生成或删除 |
| **预览 AI 写的网页/小游戏** | 点击消息底部文件卡的 **▶「内置预览」** 直接在右侧分屏运行；**右键文件**可选择浏览器打开或定位目录 |
| **绑定本地工作区** | 点击顶部栏中间的文件夹路径框，选择想让 AI 们读写代码、执行命令的本地项目目录 |
| **切换语言 / 换壁纸 / 查更新** | 点击左下角 **齿轮设置图标**，可切换中/日/英三语、换 4 套液态主题或自定义壁纸、手动检查新版本 |
| **防误关保护** | 点击右上角 `X` 时会弹窗询问「最小化」或「直接退出」，防止误关打断正在执行任务的 AI |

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
