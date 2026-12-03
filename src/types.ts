import type { AppLanguage } from './i18n';

export const APP_VERSION = '3.1.0';
export const GITHUB_REPO = 'ccjk45415/yijie-teaparty';

export type AgentEngineType = 'antigravity' | 'codex' | 'claudeCode' | 'dshOpenCode' | 'customApi' | 'dshCli';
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
  claudeCode: {
    label: 'Claude Code (官方会员)',
    shortTag: 'CLAUDE',
    models: [
      'claude-sonnet-4-6',
      'claude-opus-4-6',
      'claude-sonnet-4-5',
      'claude-opus-4-5',
      'claude-haiku-4-5',
      'sonnet',
      'opus',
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
  dagId?: string;
  dependsOn?: string[];
  wave?: number;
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
  memorySummary?: string;
  memoryCompressedCount?: number;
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
  claudePath?: string;
  dshPath: string;
  userName: string;
  onboardingDone?: boolean;
  maxToolRounds?: number;
  orchestrateAutoRework?: boolean;
  orchestrateMaxReworkRounds?: number;
  interjectMode?: 'queue' | 'interrupt';
  engineTransportMode?: 'acp' | 'cli';
  allowCrossWorkspaceAccess?: boolean;
  allowNormalChatAutoMention?: boolean;
  enableGitWorktreeIsolation?: boolean;
  autoVerifyCommand?: string;
  autoVerifyTimeoutSec?: number;
  strictVerifyGate?: boolean;
  confirmDagPlanBeforeRun?: boolean;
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

export interface PendingUserQuestion {
  id: string;
  agentName: string;
  question: string;
  options: string[];
  placeholder?: string;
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
  const g: ChatGroup = {
    id: 'group-core',
    name: '核心协作群',
    description: '多智能体协作主场 · 支持 Antigravity / Codex / Claude Code / OpenCode GO / 自定义 API',
    workspacePath: '',
    collaborationMode: 'normalChat',
    leaderAgentId: '',
    memberAgentIds: [],
    maxAutoTurns: 6,
    createdAt: now,
  };
  return {
    agents: [],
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
            '✨ 欢迎来到 **《异界茶话会》**！\n\n1. 点击左下角 **齿轮设置 →「账号与引擎」**，一键安装并登录你的 **Antigravity / Codex / Claude Code** 官方会员账号；\n2. 点击左下角 **「召唤 AI」**（或右侧控制舱 `+` 号），创建你的第一位 AI 伙伴并配置头像、引擎与人设；\n3. 创建完成后，即可在群里自由聊天、协作写代码、联网搜索或使用 MCP 插件与本地技能！',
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
      claudePath: 'claude',
      dshPath: 'dsh',
      userName: '用户',
      onboardingDone: false,
      maxToolRounds: 20,
      orchestrateAutoRework: false,
      orchestrateMaxReworkRounds: 3,
      interjectMode: 'queue',
      engineTransportMode: 'acp',
      enableGitWorktreeIsolation: true,
      autoVerifyCommand: '',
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
      readTextPreview: (
        filePath: string
      ) => Promise<{ content?: string; size?: number; truncated?: boolean; ext?: string; error?: string }>;
      exportMarkdown: (defaultName: string, content: string) => Promise<{ filePath?: string; canceled?: boolean; error?: string }>;
      sendNotification: (title: string, body: string) => Promise<boolean>;
      fetchApiModels: (baseUrl: string, apiKey: string) => Promise<{ models?: string[]; error?: string }>;
      fetchEngineModels: (payload: {
        engineType: AgentEngineType;
        settings?: AppSettings;
        baseUrl?: string;
        apiKey?: string;
        forceRefresh?: boolean;
      }) => Promise<{
        ok: boolean;
        models: { id: string; label?: string; isDefault?: boolean }[];
        source?: string;
        error?: string;
      }>;
      checkUpdate: (repo?: string) => Promise<UpdateCheckResult>;
      getAppVersion: () => Promise<string>;
      syncMcpServers: (servers: McpServerConfig[]) => Promise<McpServerStatus[]>;
      getMcpStatuses: (servers: McpServerConfig[]) => Promise<McpServerStatus[]>;
      scanLocalSkills: (dirs?: string[]) => Promise<LocalSkillItem[]>;
      listDshProfiles: () => Promise<string[]>;
      checkEnginesStatus: (settings?: AppSettings) => Promise<{
        antigravity: { installed: boolean; version: string; loggedIn: boolean };
        codex: { installed: boolean; version: string; loggedIn: boolean };
        claudeCode: { installed: boolean; version: string; loggedIn: boolean };
        dsh: { installed: boolean; version: string; profilesCount: number };
      }>;
      installEngine: (engine: 'antigravity' | 'codex' | 'claudeCode') => Promise<{ ok: boolean; message?: string }>;
      loginEngine: (engine: 'antigravity' | 'codex' | 'claudeCode', settings?: AppSettings) => Promise<{ ok: boolean; message?: string }>;
      getAgentQuota: (agent: AgentProfile, settings?: AppSettings) => Promise<{
        hasQuota: boolean;
        planLabel?: string;
        items?: { id: string; label: string; remainingPct: number; usedPct?: number; resetText?: string; color: string }[];
        error?: string;
        officialUrl?: string;
      }>;
      getAcpStatus: () => Promise<{
        antigravity: { running: boolean; sessions: number; activeTurns: number };
        codex: { running: boolean; sessions: number; activeTurns: number };
      }>;
      resetAcpSessions: () => Promise<{ ok: boolean }>;
      readWorkspaceMemory: (workspace: string) => Promise<{ ok: boolean; content: string; filePath: string }>;
      saveWorkspaceMemory: (workspace: string, content: string) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
      inspectGitWorkspace: (workspace: string) => Promise<{
        isGit: boolean;
        repoRoot?: string;
        headSha?: string;
        branch?: string;
        dirty?: boolean;
        reason?: string;
      }>;
      createParallelWorktrees: (
        workspace: string,
        agents: { id: string; name: string }[]
      ) => Promise<{
        ok: boolean;
        skipped?: boolean;
        reason?: string;
        repoRoot?: string;
        worktrees: {
          agentId: string;
          agentName: string;
          worktreePath: string;
          branchName: string;
          repoRoot: string;
          baseDir: string;
        }[];
      }>;
      finalizeAndMergeWorktrees: (
        workspace: string,
        worktrees: any[],
        opts?: { preserveRunSnapshot?: boolean }
      ) => Promise<{
        ok: boolean;
        hasConflict?: boolean;
        preservedWorktrees?: boolean;
        rollbackOk?: boolean;
        conflictedFiles?: string[];
        modifiedTestFiles?: string[];
        details?: string[];
        merged?: { agentName: string; files: string[] }[];
        snapshot?: {
          id: string;
          gitRef?: string;
          repoRoot: string;
          headSha: string;
          branch: string;
          treeSha?: string;
          stagedTreeSha?: string;
          stashSha?: string;
          summary?: string;
          createdAt: string;
        } | null;
        summary?: string;
      }>;
      cleanupWorktrees: (workspace: string, worktrees: any[]) => Promise<{ ok: boolean }>;
      preserveOrCleanupWorktrees: (
        workspace: string,
        worktrees: any[]
      ) => Promise<{
        ok: boolean;
        preserved: { agentName: string; worktreePath: string; branchName: string }[];
        cleaned: string[];
      }>;
      checkpointWorkspaceWave: (
        workspace: string,
        label?: string
      ) => Promise<{
        ok: boolean;
        skipped?: boolean;
        committed?: boolean;
        headSha?: string;
        files: string[];
        modifiedTestFiles: string[];
        error?: string;
      }>;
      createRollbackSnapshot: (
        workspace: string,
        summary?: string,
        opts?: { pinned?: boolean; updateLatest?: boolean; maxKeep?: number }
      ) => Promise<{
        ok: boolean;
        id?: string;
        gitRef?: string;
        pinned?: boolean;
        repoRoot?: string;
        headSha?: string;
        branch?: string;
        summary?: string;
        error?: string;
      }>;
      listRollbackSnapshots: (workspace: string) => Promise<any[]>;
      unpinRollbackSnapshot: (workspace: string, snapshotId?: string) => Promise<{ ok: boolean; changed?: boolean; error?: string }>;
      getWorkspaceGitDiff: (
        workspace: string,
        baseSha?: string
      ) => Promise<{
        ok: boolean;
        error?: string;
        modeLabel?: string;
        summary?: string;
        files: { file: string; additions: number; deletions: number; patch: string; isNew?: boolean; truncated?: boolean }[];
      }>;
      getUsageStats: () => Promise<{
        today: {
          totalCalls: number;
          totalTokensIn: number;
          totalTokensOut: number;
          byModel: { engineType: string; modelName: string; calls: number; tokensIn: number; tokensOut: number; lastTs: number }[];
        };
        week: {
          totalCalls: number;
          totalTokensIn: number;
          totalTokensOut: number;
          byModel: { engineType: string; modelName: string; calls: number; tokensIn: number; tokensOut: number; lastTs: number }[];
        };
        totalRecorded: number;
      }>;
      saveDagRunState: (workspace: string, state: any) => Promise<{ ok: boolean; error?: string }>;
      loadDagRunState: (workspace: string) => Promise<{
        groupId: string;
        leaderAgentId: string;
        phase?: 'waves' | 'verifying';
        completedWaveCount: number;
        totalWaves: number;
        waves: {
          dagId: string;
          dependsOn: string[];
          wave: number;
          title: string;
          assigneeAgentId: string;
          assigneeName: string;
        }[][];
        runLevelSnapshot?: any;
        updatedAt?: string;
      } | null>;
      clearDagRunState: (workspace: string) => Promise<{ ok: boolean; error?: string }>;
      rollbackWorkspace: (workspace: string, snapshot: any) => Promise<{ ok: boolean; message?: string; error?: string }>;
      loadLastRollbackSnapshot: (workspace: string) => Promise<{
        id: string;
        repoRoot: string;
        headSha: string;
        branch: string;
        treeSha?: string;
        stashSha?: string;
        summary?: string;
        createdAt: string;
      } | null>;
      clearLastRollbackSnapshot: (workspace: string) => Promise<{ ok: boolean; error?: string }>;
      runVerifyCommand: (
        workspace: string,
        command: string,
        timeoutSec?: number
      ) => Promise<{ ok: boolean; skipped?: boolean; timedOut?: boolean; timeoutSec?: number; exitCode?: number; durationMs?: number; output: string }>;
      updateProjectQueue: (
        action: import('./projectQueue').ProjectQueueAction,
        input?: Partial<import('./projectQueue').ProjectTaskInput> & {
          id?: string;
          runId?: string;
          outcome?: 'paused' | 'completed' | 'failed';
          checkpoint?: import('./projectQueue').ProjectCheckpoint;
          error?: string;
        }
      ) => Promise<import('./projectQueue').ProjectQueueSnapshot>;
      resolveProjectWorkspace: (workspace: string) => Promise<import('./projectQueue').ProjectWorkspace | null>;
      runAgentTurn: (payload: any) => Promise<string>;
      cancelAllAgents: () => Promise<boolean>;
      resolveToolApproval: (id: string, approved: boolean) => Promise<boolean>;
      resolveUserQuestion: (id: string, answer: string, cancelled?: boolean) => Promise<boolean>;
      onAgentEvent: (cb: (ev: any) => void) => () => void;
    };
  }
}
