import type { AppLanguage } from './i18n';

export const APP_VERSION = '2.3.1';
export const GITHUB_REPO = 'ccjk45415/yijie-teaparty';

export type AgentEngineType = 'antigravity' | 'codex' | 'dshOpenCode' | 'customApi' | 'dshCli';
export type ThinkingStrength = 'minimal' | 'low' | 'medium' | 'high' | 'max';
export type CollaborationMode = 'normalChat' | 'freeChat' | 'orchestrated' | 'relay';
export type PermissionPolicy = 'readOnly' | 'askOnWrite' | 'autoRun';
export type BgThemePreset = 'aurora' | 'daylight' | 'teahouse' | 'sakura' | 'cyber' | 'obsidian';
export type LayoutDensity = 'compact' | 'standard' | 'spacious';

export const ENGINE_META: Record<
  AgentEngineType,
  { label: string; shortTag: string; defaultBaseUrl?: string; models: string[] }
> = {
  antigravity: {
    label: 'Antigravity (官方会员)',
    shortTag: 'AGY',
    models: [
      'gemini-4-neon-high',
      'gemini-4-neon-xhigh',
      'gemini-4-neon-medium',
      'gemini-4-neon-low',
      'gemini-4-carbon-high',
      'gemini-4-carbon-medium',
      'gemini-4-argon-high',
      'gemini-4-hydrogen-high',
      'gemini-4-hydrogen-xhigh',
      'gemini-3.8-flash-high',
      'gemini-3.8-flash-medium',
      'gemini-3.8-flash-low',
      'claude-opus-5-5-high',
      'claude-opus-5-5-medium',
      'claude-sonnet-5-5-high',
      'claude-sonnet-5-5-medium',
      'gemini-pro-orchestrator-neon',
      'gpt-oss-120b-medium',
    ],
  },
  codex: {
    label: 'Codex / GPT (官方会员)',
    shortTag: 'CODEX',
    models: [
      'gpt-6.2-sol',
      'gpt-6.2-astra',
      'gpt-6.1-terra',
      'gpt-6.1-sol',
      'gpt-6-astra',
      'gpt-6-sol',
      'gpt-6-luna',
      'gpt-5.6-sol',
      'gpt-5.6-terra',
      'gpt-5.6-luna',
      'gpt-5.4',
      'gpt-5.3-codex',
      'gpt-reserve',
      'codex-auto-review',
      'o3',
    ],
  },
  dshOpenCode: {
    label: 'OpenCode GO',
    shortTag: 'OpenCode',
    defaultBaseUrl: 'https://opencode.ai/zen/go/v1',
    models: [
      'deepseek-v4-pro',
      'deepseek-v4.1-flash',
      'deepseek-reasoner',
      'deepseek-chat',
      'deepseek-v3',
      'kimi-k3',
      'kimi-k3.1-pro',
      'kimi-k2.7-code',
      'glm-5.3',
      'glm-5.3-flash',
      'minimax-m3',
      'minimax-m3.1-flash',
      'qwen3-coder-plus',
    ],
  },
  customApi: {
    label: '自定义 OpenAI 兼容 API',
    shortTag: 'CUSTOM',
    defaultBaseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o', 'deepseek-chat', 'deepseek-reasoner', 'claude-3-7-sonnet', 'qwen-max'],
  },
  dshCli: {
    label: 'DSH 本机 CLI 桥接',
    shortTag: 'DSH·CLI',
    models: ['dsh-default', 'deepseek-v4-pro', 'deepseek-v4.1-flash', 'deepseek-reasoner', 'kimi-k3', 'glm-5.3'],
  },
};

export const THINKING_OPTIONS: { value: ThinkingStrength; label: string }[] = [
  { value: 'minimal', label: '关闭' },
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
  { value: 'max', label: '超高' },
];

export const MODE_META: Record<CollaborationMode, { label: string; desc: string }> = {
  normalChat: { label: '普通聊天', desc: '轻松日常群聊，不拆任务、不自动跑工具' },
  freeChat: { label: '自由茶话', desc: '支持 @点名 或全员自由发言与技能协作' },
  orchestrated: { label: '主控分工', desc: '队长拆解任务 → 分派成员执行 → 汇总汇报' },
  relay: { label: '接力互审', desc: '成员回复中可 @队友 触发协作接力与互审' },
};

export const NEON_SWATCHES = [
  0xff00f0ff,
  0xff10f5a0,
  0xffa855f7,
  0xffec4899,
  0xff3b82f6,
  0xfff59e0b,
  0xffff4d6d,
  0xff22d3ee,
];

export function argbToHex(v: number): string {
  const rgb = (v >>> 0) & 0xffffff;
  return '#' + rgb.toString(16).padStart(6, '0');
}

export interface SkillFlags {
  fileSystem: boolean;
  terminal: boolean;
  browser: boolean;
  desktopControl: boolean;
  adb: boolean;
  codeSearch?: boolean;
  webFetch?: boolean;
  gitTools?: boolean;
  systemClipboard?: boolean;
  mcpPlugins?: boolean;
  localSkills?: boolean;
}

export interface McpServerConfig {
  id: string;
  name: string;
  enabled: boolean;
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export interface McpServerStatus {
  id: string;
  name: string;
  status: 'connected' | 'connecting' | 'disconnected' | 'disabled' | 'error';
  error?: string;
  tools: { name: string; description: string }[];
}

export interface LocalSkillItem {
  id: string;
  name: string;
  description: string;
  filePath: string;
  dirPath: string;
  sourceDir: string;
}

export interface AgentProfile {
  id: string;
  name: string;
  roleTitle: string;
  avatarPath?: string | null;
  accentColorValue: number;
  engineType: AgentEngineType;
  modelName: string;
  modelPresets: string[];
  thinkingStrength: ThinkingStrength;
  systemPrompt: string;
  baseUrl: string;
  apiKey: string;
  dshProfile: string;
  dshPatchPath?: string;
  skills: SkillFlags;
  permissionPolicy: PermissionPolicy;
  isBusy?: boolean;
  statusText?: string;
}

export interface ToolRecord {
  id: string;
  toolName: string;
  category: string;
  summary: string;
  argumentsText?: string;
  outputText?: string;
  status: 'pendingApproval' | 'running' | 'success' | 'error' | 'rejected';
}

export interface ChatMessage {
  id: string;
  groupId: string;
  senderType: 'user' | 'agent' | 'system';
  senderId: string;
  senderName: string;
  content: string;
  thoughtProcess?: string;
  modelUsed?: string;
  thinkingUsed?: ThinkingStrength;
  toolRecords?: ToolRecord[];
  liveStatus?: string;
  startedAt?: number;
  durationSec?: number;
  isStreaming?: boolean;
  isError?: boolean;
  timestamp: string;
  replyToSender?: string | null;
  replyToSnippet?: string | null;
  attachmentPaths?: string[];
}

export interface TaskCardItem {
  id: string;
  title: string;
  assigneeAgentId: string;
  assigneeName: string;
  status: 'todo' | 'inProgress' | 'review' | 'done' | 'blocked';
  summary?: string;
}

export interface ChatGroup {
  id: string;
  name: string;
  description: string;
  workspacePath: string;
  collaborationMode: CollaborationMode;
  goldfishReview?: boolean;
  leaderAgentId: string;
  memberAgentIds: string[];
  maxAutoTurns: number;
  createdAt: string;
}

export interface AppSettings {
  language?: AppLanguage;
  bgTheme?: BgThemePreset;
  customBgPath?: string | null;
  showTechGrid?: boolean;
  ambientMotion?: boolean;
  soundEnabled?: boolean;
  layoutDensity?: LayoutDensity;
  ultraLiquidGlass: boolean;
  glassOpacity: number;
  adbPath: string;
  pythonPath: string;
  agyPath: string;
  codexPath: string;
  dshPath: string;
  userName: string;
  maxToolRounds?: number;
  orchestrateAutoRework?: boolean;
  orchestrateMaxReworkRounds?: number;
  githubRepo?: string;
  lastUpdateCheckAt?: number;
  mcpServers?: McpServerConfig[];
  skillDirs?: string[];
  disabledSkillIds?: string[];
}

export interface AppStateData {
  agents: AgentProfile[];
  groups: ChatGroup[];
  messagesByGroup: Record<string, ChatMessage[]>;
  tasksByGroup: Record<string, TaskCardItem[]>;
  settings: AppSettings;
}

export interface PendingApproval {
  id: string;
  agentName: string;
  summary: string;
  argumentsText: string;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  latestVersion?: string;
  releaseUrl?: string;
  releaseNotes?: string;
  error?: string;
}

export function createSeedState(): AppStateData {
  const now = new Date().toISOString();
  const defaultSkills: SkillFlags = {
    fileSystem: true,
    terminal: true,
    browser: true,
    desktopControl: true,
    adb: true,
    codeSearch: true,
    webFetch: true,
    gitTools: true,
    systemClipboard: true,
    mcpPlugins: true,
    localSkills: true,
  };
  const agy: AgentProfile = {
    id: 'agent-agy',
    name: 'Antigravity',
    roleTitle: '架构与全栈规划',
    accentColorValue: 0xff00f0ff,
    engineType: 'antigravity',
    modelName: 'gemini-4-neon-medium',
    modelPresets: ENGINE_META.antigravity.models,
    thinkingStrength: 'medium',
    systemPrompt: '你是 Antigravity，擅长全局架构设计、任务拆解与跨工具协同。',
    baseUrl: '',
    apiKey: '',
    dshProfile: 'desktop',
    skills: { ...defaultSkills },
    permissionPolicy: 'askOnWrite',
  };
  const codex: AgentProfile = {
    id: 'agent-codex',
    name: 'Codex',
    roleTitle: '工程实现与代码执行',
    accentColorValue: 0xff10f5a0,
    engineType: 'codex',
    modelName: 'gpt-6.1-terra',
    modelPresets: ENGINE_META.codex.models,
    thinkingStrength: 'medium',
    systemPrompt: '你是 Codex，擅长高质量代码编写、排查 Bug 与命令执行。',
    baseUrl: '',
    apiKey: '',
    dshProfile: 'desktop',
    skills: { ...defaultSkills },
    permissionPolicy: 'askOnWrite',
  };
  const dsh: AgentProfile = {
    id: 'agent-dsh',
    name: 'OpenCode GO',
    roleTitle: '深度推理与代码审查',
    accentColorValue: 0xffa855f7,
    engineType: 'dshOpenCode',
    modelName: 'deepseek-v4.1-flash',
    modelPresets: ENGINE_META.dshOpenCode.models,
    thinkingStrength: 'medium',
    systemPrompt: '你是深度推理与审查参谋，擅长逻辑拆解、创意脑暴与代码审查。',
    baseUrl: 'https://opencode.ai/zen/go/v1',
    apiKey: '',
    dshProfile: 'desktop',
    skills: { ...defaultSkills },
    permissionPolicy: 'askOnWrite',
  };
  const g: ChatGroup = {
    id: 'group-core',
    name: '核心协作群',
    description: 'Antigravity × Codex × OpenCode GO 联合协作主场',
    workspacePath: '',
    collaborationMode: 'normalChat',
    leaderAgentId: agy.id,
    memberAgentIds: [agy.id, codex.id, dsh.id],
    maxAutoTurns: 6,
    createdAt: now,
  };
  return {
    agents: [agy, codex, dsh],
    groups: [g],
    messagesByGroup: {
      [g.id]: [
        {
          id: 'msg-welcome',
          groupId: g.id,
          senderType: 'system',
          senderId: 'system',
          senderName: '茶话会中枢',
          content:
            '✨ 欢迎来到 **《异界茶话会》v2.1（Electron 液态玻璃开源版）**！\n\n- 支持 **Antigravity、Codex、OpenCode GO、任意自定义 OpenAI API** 多智能体同台协作。\n- 右键左侧群组可单独切换 **普通聊天 / 自由茶话 / 主控分工 / 接力互审**。',
          timestamp: now,
        },
      ],
    },
    tasksByGroup: { [g.id]: [] },
    settings: {
      language: 'zh-CN',
      bgTheme: 'aurora',
      customBgPath: null,
      showTechGrid: true,
      ambientMotion: true,
      soundEnabled: true,
      layoutDensity: 'standard',
      ultraLiquidGlass: true,
      glassOpacity: 0.78,
      adbPath: 'adb',
      pythonPath: 'python',
      agyPath: 'agy',
      codexPath: 'codex',
      dshPath: 'dsh',
      userName: '用户',
      maxToolRounds: 20,
      orchestrateAutoRework: false,
      orchestrateMaxReworkRounds: 3,
      githubRepo: GITHUB_REPO,
      mcpServers: [],
      skillDirs: ['~/.dsh/skills', '~/.gemini/config/skills', '~/.yijie_teaparty/skills', '~/.claude/skills'],
      disabledSkillIds: [],
    },
  };
}

declare global {
  interface Window {
    teaparty: {
      minimize: () => Promise<void>;
      toggleMaximize: () => Promise<void>;
      isMaximized: () => Promise<boolean>;
      onMaximizedChange: (cb: (val: boolean) => void) => () => void;
      closeApp: () => Promise<void>;
      loadState: () => Promise<AppStateData | null>;
      saveState: (data: AppStateData) => Promise<boolean>;
      pickDirectory: () => Promise<string | null>;
      pickImages: () => Promise<string[]>;
      pickFiles: () => Promise<string[]>;
      grabClipboardImage: () => Promise<string[]>;
      openPath: (target: string) => Promise<void>;
      revealInFolder: (target: string) => Promise<void>;
      readLocalImageDataUrl: (filePath: string) => Promise<string | null>;
      fetchApiModels: (baseUrl: string, apiKey: string) => Promise<{ models?: string[]; error?: string }>;
      checkUpdate: (repo?: string) => Promise<UpdateCheckResult>;
      getAppVersion: () => Promise<string>;
      syncMcpServers: (servers: McpServerConfig[]) => Promise<McpServerStatus[]>;
      getMcpStatuses: (servers: McpServerConfig[]) => Promise<McpServerStatus[]>;
      scanLocalSkills: (dirs?: string[]) => Promise<LocalSkillItem[]>;
      listDshProfiles: () => Promise<string[]>;
      runAgentTurn: (payload: any) => Promise<string>;
      cancelAllAgents: () => Promise<boolean>;
      resolveToolApproval: (id: string, approved: boolean) => Promise<boolean>;
      onAgentEvent: (cb: (ev: any) => void) => () => void;
    };
  }
}
