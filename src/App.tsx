import React, { useEffect, useMemo, useRef, useState } from 'react';
import { parseTaskDirectives, buildDagWaves } from './utils/taskDag.mjs';
import { ProjectQueueModal, queueText } from './components/modals/ProjectQueueModal';
import { ProjectCheckpoint, ProjectQueueSnapshot, ProjectTask, ProjectWorkspace, workspacesOverlap } from './projectQueue';
import { GitDiffModal } from './components/modals/GitDiffModal';
import { SnapshotHistoryMenu } from './components/modals/SnapshotHistoryMenu';
import { DagPlanApprovalModal, DagPlanPreviewWaveItem } from './components/modals/DagPlanApprovalModal';
import { UserQuestionModal } from './components/modals/UserQuestionModal';
import {
  Sparkles,
  PlusCircle,
  Settings,
  FolderOpen,
  PanelRight,
  Minus,
  Square,
  X,
  Cpu,
  Network,
  SlidersHorizontal,
  Star,
  Globe,
  ExternalLink,
  CheckCircle2,
  Circle,
  Edit3,
  UserPlus,
  Trash2,
  ListTodo,
} from 'lucide-react';
import {
  AgentProfile,
  AppStateData,
  argbToHex,
  ChatGroup,
  ChatMessage,
  CollaborationMode,
  createSeedState,
  ENGINE_META,
  GITHUB_REPO,
  MODE_META,
  PendingApproval,
  PendingUserQuestion,
  TaskCardItem,
  THINKING_OPTIONS,
  UpdateCheckResult,
} from './types';
import { tr, trMode, trThink } from './i18n';
import { playSkinSound, playThinkingSound } from './soundEngine';
import { ChatView } from './components/ChatView';
import { FilePreviewPane } from './components/FilePreviewPane';
import {
  AgentEditorModal,
  AgentProfileModal,
  CloseChoiceModal,
  CreateGroupModal,
  InviteMembersModal,
  LocalAvatar,
  OnboardingModal,
  ProjectMemoryModal,
  SettingsModal,
  UpdateAvailableModal,
} from './components/Modals';

interface ProjectRun {
  workspace: ProjectWorkspace | null;
  cancelled: boolean;
  pauseRequested: boolean;
  task?: ProjectTask;
  approvePlan?: (approved: boolean) => void;
  finishing?: boolean;
  pendingFinish?: { outcome: 'paused' | 'completed' | 'failed'; error?: string };

}

interface ChatTurn {
  groupId: string;
  effective: string;
  replyTo?: ChatMessage | null;
  snippet: string | null;
}

export default function App() {
  const [data, setData] = useState<AppStateData | null>(null);
  const [activeGroupId, setActiveGroupId] = useState('');
  const [runningGroups, setRunningGroups] = useState<string[]>([]);
  const [showProjectQueue, setShowProjectQueue] = useState(false);
  const [queue, setQueue] = useState<ProjectQueueSnapshot>({ revision: -1, tasks: [] });
  const [queueError, setQueueError] = useState('');
  const queueRef = useRef(queue);
  const refreshQueue = useRef<() => Promise<void>>(async () => {});
  const schedulerBusy = useRef(false);
  const activeRuns = useRef(new Map<string, ProjectRun>());
  const queuedTurnsRef = useRef<ChatTurn[]>([]);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    const v = Number(localStorage.getItem('yijie_sidebar_w'));
    return Number.isFinite(v) && v >= 190 && v <= 420 ? v : 244;
  });
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(() => {
    const v = Number(localStorage.getItem('yijie_right_w'));
    return Number.isFinite(v) && v >= 260 && v <= 680 ? v : 328;
  });
  const [previewPanelWidth, setPreviewPanelWidth] = useState<number>(() => {
    const v = Number(localStorage.getItem('yijie_preview_w'));
    return Number.isFinite(v) && v >= 380 && v <= 1400 ? v : 620;
  });
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [resizingPane, setResizingPane] = useState<'left' | 'right' | null>(null);
  const [previewFilePath, setPreviewFilePath] = useState<string | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<(PendingApproval & { groupId: string })[]>([]);
  const [pendingQuestions, setPendingQuestions] = useState<(PendingUserQuestion & { groupId: string })[]>([]);

  // 弹窗状态
  const [editingAgent, setEditingAgent] = useState<AgentProfile | 'new' | null>(null);
  const [viewingProfileAgent, setViewingProfileAgent] = useState<AgentProfile | null>(null);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitTab, setSettingsInitTab] = useState<'general' | 'workflow' | 'accounts' | 'appearance' | 'plugins' | 'about'>('general');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showProjectMemory, setShowProjectMemory] = useState(false);
  const [showGitDiff, setShowGitDiff] = useState(false);
  const [dagApprovals, setDagApprovals] = useState<{
    groupId: string;
    waves: DagPlanPreviewWaveItem[][];
    resolve: (approved: boolean) => void;
  }[]>([]);
  const [lastRollbackSnapshot, setLastRollbackSnapshot] = useState<{
    groupId: string;
    workspacePath: string;
    summary: string;
    snapshot: any;
  } | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [resumableDag, setResumableDag] = useState<{
    groupId: string;
    workspacePath: string;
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
  } | null>(null);
  const [showCloseChoice, setShowCloseChoice] = useState(false);
  const [groupMenu, setGroupMenu] = useState<{ x: number; y: number; group: ChatGroup } | null>(null);
  const [renameTarget, setRenameTarget] = useState<ChatGroup | null>(null);
  const [renameText, setRenameText] = useState('');
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [updateBanner, setUpdateBanner] = useState<UpdateCheckResult | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    window.teaparty.isMaximized?.().then((v) => setIsMaximized(Boolean(v)));
    const unsub = window.teaparty.onMaximizedChange?.((v) => setIsMaximized(Boolean(v)));
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const dataRef = useRef<AppStateData | null>(null);
  dataRef.current = data;
  const activeTurnMsgMap = useRef<Record<string, { groupId: string; msgId: string; agentId: string; error?: string }>>({});

  useEffect(() => {
    const tick = () => void refreshQueue.current();
    const timer = setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);

  // 初始化加载存档（自动无缝迁移旧版 Flutter 存档）并每天自动检查一次更新
  useEffect(() => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const triggerCheck = (repo: string) => {
      window.teaparty.checkUpdate(repo).then((res) => {
        setData((prev) =>
          prev ? { ...prev, settings: { ...prev.settings, lastUpdateCheckAt: Date.now() } } : prev
        );
        if (res?.hasUpdate) {
          setUpdateBanner(res);
          setShowUpdateModal(true);
        }
      });
    };

    let dailyTimer: ReturnType<typeof setInterval> | null = null;
    window.teaparty.loadState().then((loaded) => {
      const snap = loaded && loaded.groups?.length ? loaded : createSeedState();
      // 上次退出时的流式消息保留内容，结束计时和临时忙碌状态。
      snap.agents = snap.agents.map((agent) => agent.isBusy
        ? { ...agent, isBusy: false, statusText: '待命中' }
        : agent);
      for (const [groupId, messages] of Object.entries(snap.messagesByGroup)) {
        snap.messagesByGroup[groupId] = messages.map((message) => message.isStreaming
          ? { ...message, isStreaming: false, liveStatus: '', content: message.content || '⏹️ 上次运行已中断。' }
          : message);
      }
      // 如果旧存档里还是默认占位仓库，自动同步为最新配置的开源仓库
      if (!snap.settings.githubRepo || snap.settings.githubRepo === 'yijie-teaparty/yijie-teaparty') {
        snap.settings.githubRepo = GITHUB_REPO;
      }
      setData(snap);
      setActiveGroupId(snap.groups[0].id);
      if (!snap.settings.onboardingDone && snap.agents.length === 0) {
        setShowOnboarding(true);
      }

      const repo = snap.settings.githubRepo || GITHUB_REPO;
      const lastAt = snap.settings.lastUpdateCheckAt || 0;
      if (Date.now() - lastAt >= DAY_MS) {
        triggerCheck(repo);
      }
      dailyTimer = setInterval(() => {
        const curRepo = dataRef.current?.settings?.githubRepo || GITHUB_REPO;
        triggerCheck(curRepo);
      }, DAY_MS);
    });

    return () => {
      if (dailyTimer) clearInterval(dailyTimer);
    };
  }, []);

  // 加载自定义壁纸
  useEffect(() => {
    const p = data?.settings?.customBgPath;
    if (!p) {
      setCustomBgUrl(null);
      return;
    }
    let alive = true;
    window.teaparty.readLocalImageDataUrl(p).then((url) => {
      if (alive) setCustomBgUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [data?.settings?.customBgPath]);

  // 自动防抖持久化
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(() => {
      window.teaparty.saveState(data);
    }, 350);
    return () => clearTimeout(t);
  }, [data]);

  // 监听主进程流式 Agent 事件
  useEffect(() => {
    return window.teaparty.onAgentEvent((ev) => {
      const info = activeTurnMsgMap.current[ev.turnId];
      if (!info) return;
      const { groupId, msgId, agentId } = info;

      if (ev.type === 'approval_request' && ev.approval) {
        setPendingApprovals((prev) => [...prev, { ...ev.approval, groupId }]);
        window.teaparty.sendNotification?.(
          `⚠️ ${ev.approval.agentName} 请求操作审批`,
          ev.approval.summary || '请切回《异界茶话会》批准或拒绝该操作'
        );
        return;
      }
      if (ev.type === 'user_question' && ev.question) {
        setPendingQuestions((prev) => [...prev, { ...ev.question, groupId }]);
        window.teaparty.sendNotification?.(
          `❓ ${ev.question.agentName} 向你提问`,
          String(ev.question.question || '').slice(0, 100)
        );
        return;
      }

      if (ev.type === 'error') info.error = ev.message;
      const cancelled = activeRuns.current.get(groupId)?.cancelled;
      const stillBusy = Object.values(activeTurnMsgMap.current).some((turn) => turn !== info && turn.agentId === agentId);
      setData((prev) => {
        if (!prev) return prev;
        let nextAgents = prev.agents;
        const list = prev.messagesByGroup[groupId] || [];
        if (ev.type === 'status') {
          nextAgents = prev.agents.map((a) => (a.id === agentId ? { ...a, isBusy: true, statusText: ev.text } : a));
          const updatedList = list.map((m) => (m.id === msgId ? { ...m, liveStatus: ev.text } : m));
          return { ...prev, agents: nextAgents, messagesByGroup: { ...prev.messagesByGroup, [groupId]: updatedList } };
        }
        const nextList = list.map((m) => {
          if (m.id !== msgId) return m;
          if (ev.type === 'thought') {
            return {
              ...m,
              thoughtProcess: (m.thoughtProcess || '') + (ev.delta || ''),
              liveStatus: m.toolRecords?.some((t) => t.status === 'running') ? m.liveStatus : '正在深度思考推演...',
            };
          }
          if (ev.type === 'text') {
            return { ...m, content: (m.content || '') + (ev.delta || ''), liveStatus: '正在组织回复...' };
          }
          if (ev.type === 'tool_start' && ev.record) {
            const recs = m.toolRecords || [];
            const exists = recs.some((r) => r.id === ev.record.id);
            return {
              ...m,
              toolRecords: exists ? recs.map((r) => (r.id === ev.record.id ? ev.record : r)) : [...recs, ev.record],
              liveStatus: ev.record.summary || `正在调用：${ev.record.toolName}`,
            };
          }
          if (ev.type === 'tool_update' && ev.record) {
            const recs = m.toolRecords || [];
            const exists = recs.some((r) => r.id === ev.record.id);
            return {
              ...m,
              toolRecords: exists ? recs.map((r) => (r.id === ev.record.id ? ev.record : r)) : [...recs, ev.record],
              liveStatus:
                ev.record.status === 'running'
                  ? ev.record.summary || m.liveStatus
                  : '正在整理执行结果...',
            };
          }
          if (ev.type === 'error') {
            return {
              ...m,
              isError: true,
              isStreaming: false,
              liveStatus: '',
              durationSec: m.startedAt ? Math.max(1, Math.round((Date.now() - m.startedAt) / 1000)) : m.durationSec,
              content: m.content ? `${m.content}\n\n⚠️ ${ev.message}` : ev.message,
            };
          }
          if (ev.type === 'done') {
            return {
              ...m,
              isStreaming: false,
              liveStatus: '',
              durationSec: m.startedAt ? Math.max(1, Math.round((Date.now() - m.startedAt) / 1000)) : m.durationSec,
              content: m.content || (cancelled ? '⏹️ 已手动中断本次生成。' : '（已完成操作）'),
            };
          }
          return m;
        });
        if (ev.type === 'tool_start') {
          const st = dataRef.current?.settings;
          playSkinSound(st?.bgTheme, 'toolCall', st?.soundEnabled);
        } else if (ev.type === 'done') {
          const st = dataRef.current?.settings;
          playSkinSound(st?.bgTheme, 'replyDone', st?.soundEnabled);
        }
        if (ev.type === 'done' && !stillBusy) {
          nextAgents = prev.agents.map((a) => (a.id === agentId ? { ...a, isBusy: false, statusText: '待命中' } : a));
        }
        return {
          ...prev,
          agents: nextAgents,
          messagesByGroup: { ...prev.messagesByGroup, [groupId]: nextList },
        };
      });
    });
  }, []);

  useEffect(() => {
    const close = () => setGroupMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const agentsMap = useMemo(() => {
    const m: Record<string, AgentProfile> = {};
    for (const a of data?.agents || []) m[a.id] = a;
    return m;
  }, [data?.agents]);

  const activeGroup = useMemo(() => {
    if (!data) return null;
    return data.groups.find((g) => g.id === activeGroupId) || data.groups[0] || null;
  }, [data, activeGroupId]);

  const activeMembers = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.memberAgentIds.map((id) => agentsMap[id]).filter(Boolean);
  }, [activeGroup, agentsMap]);

  // 切换群聊或重启软件后，自动从工作区 .yijie/last_snapshot.json 恢复可一键回滚的持久化快照
  useEffect(() => {
    let alive = true;
    const gId = activeGroup?.id;
    const ws = activeGroup?.workspacePath;
    if (!gId || !ws || !window.teaparty.loadLastRollbackSnapshot) return;
    window.teaparty
      .loadLastRollbackSnapshot(ws)
      .then((snap) => {
        if (!alive) return;
        if (snap && snap.headSha) {
          setLastRollbackSnapshot({
            groupId: gId,
            workspacePath: ws,
            summary: snap.summary || `合并前快照 (${snap.headSha.slice(0, 7)})`,
            snapshot: snap,
          });
        } else {
          setLastRollbackSnapshot((prev) => (prev && prev.groupId === gId ? null : prev));
        }
      })
      .catch(() => {});
    if (window.teaparty.loadDagRunState) {
      window.teaparty
        .loadDagRunState(ws)
        .then((dagState) => {
          if (!alive) return;
          if (dagState?.groupId === gId && (dagState.completedWaveCount < dagState.totalWaves || dagState.phase === 'verifying')) {
            setResumableDag({
              groupId: gId,
              workspacePath: ws,
              phase: dagState.phase || 'waves',
              completedWaveCount: dagState.completedWaveCount,
              totalWaves: dagState.totalWaves,
              waves: dagState.waves,
              runLevelSnapshot: dagState.runLevelSnapshot,
              updatedAt: dagState.updatedAt,
            });
          } else {
            setResumableDag((prev) => (prev && prev.groupId === gId ? null : prev));
          }
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [activeGroup?.id, activeGroup?.workspacePath]);

  if (!data || !activeGroup) {
    return (
      <div className="w-full h-full aurora-bg flex items-center justify-center text-cyan-300 text-sm">
        正在唤醒异界茶话会...
      </div>
    );
  }

  const isOrchestrating = runningGroups.includes(activeGroup.id);
  const pendingDagApproval = dagApprovals[0];
  const updateQueue: typeof window.teaparty.updateProjectQueue = async (action, input) => {
    const result = await window.teaparty.updateProjectQueue(action, input);
    if (result.revision > queueRef.current.revision) {
      queueRef.current = result;
      setQueue(result);
    }
    return result;
  };

  const updateGroupById = (groupId: string, fn: (g: ChatGroup) => ChatGroup) => {
    setData((prev) =>
      prev ? { ...prev, groups: prev.groups.map((g) => (g.id === groupId ? fn(g) : g)) } : prev
    );
  };

  const appendMessage = (groupId: string, msg: ChatMessage) => {
    // 同步立即更新 dataRef，防止紧随其后的 invokeSingleAgent 读到旧快照而漏掉用户最新消息
    if (dataRef.current) {
      dataRef.current = {
        ...dataRef.current,
        messagesByGroup: {
          ...dataRef.current.messagesByGroup,
          [groupId]: [...(dataRef.current.messagesByGroup[groupId] || []), msg],
        },
      };
    }
    setData((prev) =>
      prev
        ? {
            ...prev,
            messagesByGroup: {
              ...prev.messagesByGroup,
              [groupId]: [...(prev.messagesByGroup[groupId] || []), msg],
            },
          }
        : prev
    );
  };

  const upsertTask = (groupId: string, task: TaskCardItem) => {
    setData((prev) => {
      if (!prev) return prev;
      const list = prev.tasksByGroup[groupId] || [];
      const exists = list.some((t) => t.id === task.id);
      return {
        ...prev,
        tasksByGroup: {
          ...prev.tasksByGroup,
          [groupId]: exists ? list.map((t) => (t.id === task.id ? task : t)) : [...list, task],
        },
      };
    });
  };

  const extractMentioned = (text: string, pool: AgentProfile[]) => {
    const lower = text.toLowerCase();
    return pool.filter((m) => {
      const n = m.name.toLowerCase();
      return (
        lower.includes(`@${n}`) ||
        (m.id === 'agent-dsh' && lower.includes('@dsh')) ||
        (m.id === 'agent-agy' && (lower.includes('@agy') || lower.includes('@反重力')))
      );
    });
  };

  const invokeSingleAgent = async (
    agent: AgentProfile,
    group: ChatGroup,
    extraDirective: string,
    goldfishReview = false
  ) => {
    const run = activeRuns.current.get(group.id);
    if (run?.cancelled) return '';
    const latestSnap = dataRef.current!;
    const latestAgent = latestSnap.agents.find((a) => a.id === agent.id) || agent;
    const members = group.memberAgentIds
      .map((id) => latestSnap.agents.find((a) => a.id === id))
      .filter(Boolean) as AgentProfile[];
    const history = (latestSnap.messagesByGroup[group.id] || []).slice();
    if (run?.task) {
      const goalIndex = history.findIndex((message) => message.id === run.task!.occurrenceId);
      if (goalIndex >= 0) {
        // 插话会排在独立的回合。当前任务始终以保存的目标为准。
        for (let i = history.length - 1; i > goalIndex; i--) {
          if (history[i].senderType === 'user') history.splice(i, 1);
        }
      }
      extraDirective = `【当前任务目标与验收标准】
${run.task.goal}

${extraDirective}`;
    }

    const msgId = crypto.randomUUID();
    const turnId = crypto.randomUUID();
    activeTurnMsgMap.current[turnId] = { groupId: group.id, msgId, agentId: latestAgent.id };

    appendMessage(group.id, {
      id: msgId,
      groupId: group.id,
      senderType: 'agent',
      senderId: latestAgent.id,
      senderName: latestAgent.name,
      content: '',
      thoughtProcess: '',
      modelUsed: latestAgent.modelName,
      thinkingUsed: latestAgent.thinkingStrength,
      toolRecords: [],
      liveStatus: '正在唤醒智能体...',
      startedAt: Date.now(),
      isStreaming: true,
      timestamp: new Date().toISOString(),
    });

    setData((prev) =>
      prev
        ? {
            ...prev,
            agents: prev.agents.map((a) =>
              a.id === latestAgent.id ? { ...a, isBusy: true, statusText: '思考与连线中...' } : a
            ),
          }
        : prev
    );

    let reply = '';
    const turn = activeTurnMsgMap.current[turnId];
    try {
      reply = await window.teaparty.runAgentTurn({
        turnId, agent: latestAgent, group, groupMembers: members, history, extraDirective,
        settings: latestSnap.settings, goldfishReview,
      });
    } catch (error) {
      turn.error = String(error);
    } finally {
      delete activeTurnMsgMap.current[turnId];
    }
    const stillBusy = Object.values(activeTurnMsgMap.current).some((entry) => entry.agentId === latestAgent.id);
    const cancelled = run?.cancelled;
    // 兜底同步结束状态（防止 invoke 返回比 IPC 'done' 事件快一瞬间导致 isStreaming / 计时器卡住）
    setData((prev) => {
      if (!prev) return prev;
      const list = prev.messagesByGroup[group.id] || [];
      const nextList = list.map((m) =>
        m.id === msgId
          ? {
              ...m,
              isStreaming: false,
              liveStatus: '',
              durationSec:
                m.durationSec ?? (m.startedAt ? Math.max(1, Math.round((Date.now() - m.startedAt) / 1000)) : undefined),
              isError: m.isError || Boolean(turn.error),
              content: m.content || reply || turn.error || (cancelled ? '⏹️ 已手动中断本次生成。' : '（已完成操作）'),
            }
          : m
      );
      const nextAgents = prev.agents.map((a) =>
        a.id === latestAgent.id && !stillBusy ? { ...a, isBusy: false, statusText: '待命中' } : a
      );
      return {
        ...prev,
        agents: nextAgents,
        messagesByGroup: { ...prev.messagesByGroup, [group.id]: nextList },
      };
    });
    if (dataRef.current && reply) {
      const list = dataRef.current.messagesByGroup[group.id] || [];
      dataRef.current = {
        ...dataRef.current,
        messagesByGroup: {
          ...dataRef.current.messagesByGroup,
          [group.id]: list.map((m) => (m.id === msgId ? { ...m, content: reply, isStreaming: false, liveStatus: '' } : m)),
        },
      };
    }
    return turn.error && !cancelled ? `[错误] ${turn.error}` : reply;
  };

  const compactGroupMemory = (groupId: string, autoTrigger = false) => {
    const snap = dataRef.current;
    if (!snap) return;
    const list = snap.messagesByGroup[groupId] || [];
    const nonSys = list.filter((m) => m.senderType !== 'system');
    if (nonSys.length <= 10) {
      if (!autoTrigger) {
        appendMessage(groupId, {
          id: crypto.randomUUID(),
          groupId,
          senderType: 'system',
          senderId: 'system',
          senderName: '茶话会中枢',
          content: 'ℹ️ 当前群聊消息较少（不足 10 条），暂无需压缩记忆。',
          timestamp: new Date().toISOString(),
        });
      }
      return;
    }

    const keepCount = 10;
    const toArchive = nonSys.slice(0, nonSys.length - keepCount);
    const kept = nonSys.slice(-keepCount);
    const oldSummary = snap.groups.find((g) => g.id === groupId)?.memorySummary || '';

    const digestLines = toArchive.map((m) => {
      const clean = String(m.content || '')
        .replace(/```[\s\S]*?```/g, '[代码块]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
      return `- [${m.senderName}]: ${clean}`;
    });
    const newSummary = [
      oldSummary ? `${oldSummary}\n` : '',
      `【归档时段 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })} · 共 ${toArchive.length} 条】`,
      ...digestLines,
    ]
      .join('\n')
      .slice(-6000);

    const noticeMsg: ChatMessage = {
      id: crypto.randomUUID(),
      groupId,
      senderType: 'system',
      senderId: 'system',
      senderName: '茶话会中枢',
      content: `🗜️ ${autoTrigger ? '检测到长对话已接近上下文上限，已自动完成记忆压缩' : '已手动压缩本群长对话记忆'}：已将早期 **${toArchive.length} 条**记录浓缩写入本群长期记忆摘要，并保留最近 ${kept.length} 条原文细节。`,
      timestamp: new Date().toISOString(),
    };

    const nextGroups = snap.groups.map((g) =>
      g.id === groupId
        ? { ...g, memorySummary: newSummary, memoryCompressedCount: (g.memoryCompressedCount || 0) + toArchive.length }
        : g
    );
    const nextMsgs = [noticeMsg, ...kept];
    dataRef.current = {
      ...snap,
      groups: nextGroups,
      messagesByGroup: { ...snap.messagesByGroup, [groupId]: nextMsgs },
    };
    setData((prev) => prev && ({
      ...prev,
      groups: prev.groups.map((g) => g.id === groupId
        ? { ...g, memorySummary: newSummary, memoryCompressedCount: (g.memoryCompressedCount || 0) + toArchive.length }
        : g),
      messagesByGroup: {
        ...prev.messagesByGroup,
        [groupId]: [noticeMsg, ...(prev.messagesByGroup[groupId] || []).filter((m) =>
          kept.some((k) => k.id === m.id) || !list.some((old) => old.id === m.id))],
      },
    }));
  };

  const exportGroupMarkdown = async (group: ChatGroup) => {
    const list = dataRef.current?.messagesByGroup[group.id] || [];
    const lines = [
      `# ${group.name} · 异界茶话会纪要`,
      '',
      `> 导出时间：${new Date().toLocaleString('zh-CN')}`,
      group.workspacePath ? `> 工作区：\`${group.workspacePath}\`` : '',
      group.memorySummary ? `\n## 长期记忆摘要\n\n${group.memorySummary}\n` : '',
      '---',
      '',
    ];
    for (const m of list) {
      const ts = m.timestamp ? new Date(m.timestamp).toLocaleString('zh-CN') : '';
      lines.push(`### ${m.senderName}${m.modelUsed ? ` (\`${m.modelUsed}\`)` : ''} · ${ts}`);
      lines.push('');
      lines.push(m.content || '');
      lines.push('');
    }
    const res = await window.teaparty.exportMarkdown(group.name, lines.join('\n'));
    if (res?.filePath) {
      appendMessage(group.id, {
        id: crypto.randomUUID(),
        groupId: group.id,
        senderType: 'system',
        senderId: 'system',
        senderName: '茶话会中枢',
        content: `📥 已导出本群对话纪要至：${res.filePath}`,
        timestamp: new Date().toISOString(),
      });
    }
  };

  const runOrchestration = async (
    effective: string,
    group: ChatGroup,
    members: AgentProfile[],
    replyTo?: ChatMessage | null,
    snippet?: string | null,
    resumeDagState?: Partial<ProjectCheckpoint>
  ) => {
    const run = activeRuns.current.get(group.id)!;
    const shouldYield = () => run.cancelled || run.pauseRequested;
    const checkReply = (reply: string) => {
      if (run.task && !shouldYield() && (!reply.trim() || /^(❌|\[错误\]|\[调用失败\]|API\s*请求失败|Error:|错误：)/i.test(reply.trim()))) {
        throw new Error(reply.trim().slice(0, 500) || queueText(data.settings.language).noReply);
      }
    };
    const saveCheckpoint = async (checkpoint: ProjectCheckpoint) => {
      if (!run.task) return;
      const result = await updateQueue('checkpoint', { id: run.task.id, runId: run.task.runId!, checkpoint });
      if (!result.task) throw new Error(queueText(data.settings.language).runLost);
      run.task = result.task;
    };
    // 长对话快到极限时自动压缩记忆（超过 36 条或累计超过 32,000 字）
    const curMsgs = dataRef.current?.messagesByGroup[group.id] || [];
    const totalChars = curMsgs.reduce((acc, m) => acc + String(m.content || '').length, 0);
    if (curMsgs.length >= 36 || totalChars >= 32000) {
      compactGroupMemory(group.id, true);
    }
    const curSettings = dataRef.current?.settings || data.settings;
    const userName = curSettings.userName || '用户';
    try {
      const replyHint = replyTo ? `（${userName}引用了 ${replyTo.senderName} 的发言：“${snippet || ''}”）` : '';
      const mentioned = extractMentioned(effective, members);
      const isAll = effective.includes('@全体') || effective.includes('@all');
      const isNormal = group.collaborationMode === 'normalChat';
      const normalSuffix = isNormal
        ? '（当前为【普通聊天模式】：像朋友在群里一样轻松自然地聊天即可，不要拆解任务清单，不要修改本地文件或运行终端命令；但你拥有实时联网搜索 web_search 与读取当前系统时间的能力，当用户询问新闻、天气、实时资讯或让你上网查询时，请主动调用 web_search 联网搜索！）'
        : '';

      if (mentioned.length > 0 && !isAll) {
        const queue = [...mentioned];
        let hops = 0;
        const maxHops = isNormal ? 3 : Math.min(6, Math.max(2, group.maxAutoTurns || 6));
        while (queue.length && !shouldYield() && hops < maxHops) {
          const ag = queue.shift()!;
          const isFollow = hops >= mentioned.length;
          const reply = await invokeSingleAgent(
            ag,
            group,
            isFollow
              ? `刚才有队友在群里 @了你，请自然接话回应；如需收尾请不要再 @其他队友。${normalSuffix}`
              : `${userName}在群里直接 @了你，请针对${userName}的发言回应。${replyHint} ${normalSuffix}`,
            Boolean(isFollow && group.goldfishReview)
          );
          checkReply(reply);
          hops++;
          if (shouldYield() || hops >= maxHops) break;
          if (!isNormal || data.settings.allowNormalChatAutoMention) {
            const nextHits = extractMentioned(
              reply,
              members.filter((m) => m.id !== ag.id)
            );
            for (const nm of nextHits) {
              if (!queue.some((q) => q.id === nm.id)) queue.push(nm);
            }
          }
        }
      } else if (isNormal || group.collaborationMode === 'freeChat' || isAll) {
        const queue = [...members];
        let turns = 0;
        const maxTurns = isNormal ? members.length + 1 : members.length + 2;
        while (queue.length && !shouldYield() && turns < maxTurns) {
          const ag = queue.shift()!;
          const isInitial = turns < members.length;
          const reply = await invokeSingleAgent(
            ag,
            group,
            isInitial
              ? isNormal
                ? `当前为【普通聊天模式】，请像朋友一样轻松自然地回复${userName}或接队友的话，简短有趣即可。${replyHint}`
                : `这是自由讨论模式，请结合${userName}与队友的发言发表看法或行动。${replyHint}`
              : `刚才有队友在群里 @了你，请自然接话回应；如需收尾请不要再 @其他队友。${normalSuffix}`
          );
          checkReply(reply);
          turns++;
          if (shouldYield() || turns >= maxTurns) break;
          if ((!isInitial || turns === members.length) && (!isNormal || data.settings.allowNormalChatAutoMention)) {
            const nextHits = extractMentioned(
              reply,
              members.filter((m) => m.id !== ag.id)
            );
            for (const nm of nextHits) {
              if (!queue.some((q) => q.id === nm.id)) queue.push(nm);
            }
          }
        }
      } else if (group.collaborationMode === 'orchestrated') {
        if (shouldYield()) return;
        const leader = members.find((m) => m.id === group.leaderAgentId) || members[0];
        const teammates = members.filter((m) => m.id !== leader.id);
        const thinkLabel = (s: string) => THINKING_OPTIONS.find((o) => o.value === s)?.label || s;

        // 并发拉取全员实时官方剩余额度（3.5s 超时保护），供队长精打细算调度
        const quotaMap = new Map<string, string>();
        await Promise.all(
          members.map(async (m) => {
            try {
              const q = await Promise.race([
                window.teaparty.getAgentQuota(m, data.settings),
                new Promise<null>((r) => setTimeout(() => r(null), 3500)),
              ]);
              if (q?.hasQuota && Array.isArray(q.items) && q.items.length) {
                const summary = q.items
                  .map((it) => `${it.label.replace('剩余额度', '')}剩余 ${it.remainingPct}%`)
                  .join(' / ');
                const lowWarn = q.items.some((it) => it.remainingPct <= 15) ? ' ⚠️低额度保护' : '';
                quotaMap.set(m.id, `${summary}${lowWarn}`);
              }
            } catch {}
          })
        );

        const formatMemberPower = (m: AgentProfile) => {
          const qText = quotaMap.get(m.id) ? ` | 实时官方额度: ${quotaMap.get(m.id)}` : '';
          return `- @${m.name} | 引擎: ${ENGINE_META[m.engineType].shortTag} | 当前模型: ${m.modelName} | 思考强度: ${thinkLabel(m.thinkingStrength)} | 定位: ${m.roleTitle}${qText}`;
        };
        const roster = teammates.map(formatMemberPower).join('\n');
        const leaderSelfInfo = formatMemberPower(leader);
        const autoRework = Boolean(data.settings.orchestrateAutoRework);
        const rawMaxRework = Number(data.settings.orchestrateMaxReworkRounds ?? 3);
        const unlimitedRework = Number.isFinite(rawMaxRework) && rawMaxRework === 0;
        const maxRework = Number.isFinite(rawMaxRework) && rawMaxRework > 0 ? Math.floor(rawMaxRework) : 3;

        type AssignedTask = {
          ag: AgentProfile;
          taskId: string;
          dagId: string;
          dependsOn: string[];
          wave?: number;
          title: string;
        };

        const parseAssigned = (text: string) => {
          const parsed = parseTaskDirectives(text);
          const list: AssignedTask[] = [];
          for (const item of parsed) {
            const target = item.assigneeQuery.trim().toLowerCase();
            const mate = teammates.find(
              (t) => t.name.toLowerCase().includes(target) || target.includes(t.name.toLowerCase())
            );
            if (mate && item.title) {
              list.push({
                ag: mate,
                taskId: crypto.randomUUID(),
                dagId: item.dagId,
                dependsOn: item.dependsOn,
                title: item.title,
              });
            }
          }
          const dag = buildDagWaves(list);
          for (const waveItems of dag.waves) {
            for (const it of waveItems) {
              upsertTask(group.id, {
                id: it.taskId,
                dagId: it.dagId,
                dependsOn: it.dependsOn,
                wave: it.wave,
                title: it.title,
                assigneeAgentId: it.ag.id,
                assigneeName: it.ag.name,
                status: 'todo',
              });
            }
          }
          return dag;
        };

        // 整轮多波次主控任务开始前（在队长分析发言之前！），先创建锁定保护的「整轮总事务回滚点」，
        // 彻底防止队长分析需求时顺手修改文件导致无法回滚至初始状态！
        let runLevelSnapshot: any = resumeDagState?.runLevelSnapshot || null;
        if (!runLevelSnapshot && group.workspacePath && window.teaparty.createRollbackSnapshot) {
          try {
            const snap = await window.teaparty.createRollbackSnapshot(
              group.workspacePath,
              `主控分工整轮任务前总快照（${new Date().toLocaleTimeString()}）`,
              { pinned: true }
            );
            if (snap?.ok && snap.headSha) {
              runLevelSnapshot = snap;
              setLastRollbackSnapshot({
                groupId: group.id,
                workspacePath: group.workspacePath,
                summary: snap.summary || `整轮任务前总快照 (${snap.headSha.slice(0, 7)})`,
                snapshot: snap,
              });
            }
          } catch (e: any) {
            appendMessage(group.id, {
              id: crypto.randomUUID(),
              groupId: group.id,
              senderType: 'system',
              senderId: 'system',
              senderName: '茶话会中枢',
              content: `⚠️ 创建整轮事务回滚快照异常：${e?.message || '未知错误'}`,
              timestamp: new Date().toISOString(),
            });
          }
        }

        if (run.task && !resumeDagState && runLevelSnapshot) {
          await saveCheckpoint({
            groupId: group.id, leaderAgentId: leader.id, completedWaveCount: 0, totalWaves: 0,
            phase: 'waves', waves: [], runLevelSnapshot,
          });
        }
        if (shouldYield()) return;
        let leaderReply = '';
        if (!resumeDagState?.waves?.length) {
          leaderReply = await invokeSingleAgent(
            leader,
            group,
            `你是本群【主控队长】。\n` +
              `【你自己的实时配置】\n${leaderSelfInfo}\n` +
              `【可调度的队友实时战力与官方额度档案】\n${roster || '（当前群内无其他队友）'}\n\n` +
              `【智能按需分工、DAG 依赖调度与额度感知规则（务必严格遵守）】\n` +
              `1. 评估任务难度，切忌杀鸡用牛刀：\n` +
              `   - 极简问题（日常提问、简单概念、几行小改动）：你自己直接回答或解决即可，**不要输出任何 [TASK:...]**，不要打扰队友。\n` +
              `   - 中等单一任务（单个独立模块/排查/脚本）：只需派给最匹配的 **1 位** 队友，不要无意义地派给所有人。\n` +
              `   - 复杂多模块大任务：拆分成清晰子任务，**彼此独立的任务并行，有先后依赖的用 DAG 依赖声明**（例如先定架构/接口规范，再并行开发多模块，最后集成测试）。\n` +
              `2. 按「当前真实模型实力 + 思考强度 + 实时剩余额度」动态派活（而非仅看名字）：\n` +
              `   - 把最困难的架构、核心算法、复杂排错交给当前配置了更强高阶模型（且思考强度更高）的成员；\n` +
              `   - **额度保护优先**：若某高阶模型标有「⚠️低额度保护」（剩余 ≤ 15%），请将其宝贵额度留给最核心的疑难问题，常规编码、文档、辅助脚本、轻量审查优先派给额度充裕的队友！\n` +
              `3. 任务派发格式（每行一条）：\n` +
              `   - 独立并行任务：[TASK:@队友名] 具体清晰的子任务要求\n` +
              `   - 有先后依赖的分阶段 DAG 任务：[TASK:T1 @架构师] 制定接口规范，下一行 [TASK:T2 after:T1 @队友A] 开发核心模块，[TASK:T3 after:T1 @队友B] 开发界面，[TASK:T4 after:T2,T3 @队友C] 集成与联调验收\n` +
              `   （系统会自动按拓扑波次调度：同一波次内不同队友真正并发执行并自动合并回主分支，下一波基于最新主分支继续开发！）`
          );
          checkReply(leaderReply);
        }

        const isAgentReplyError = (reply: string) => {
          const t = String(reply || '').trim();
          if (!t) return true;
          return /^(❌|\[错误\]|\[调用失败\]|API\s*请求失败|Error:|错误：)/i.test(t);
        };

        const isQuotaOrRateLimitError = (reply: string) => {
          const t = String(reply || '');
          return /(rate[\s_-]?limit|too many requests|429|insufficient_quota|quota\s*(exceeded|exhausted|limit)|usage\s*limit|额度不足|额度已耗尽|额度用尽|触发限流|overloaded)/i.test(
            t
          );
        };

        const pickFailoverTeammate = (failedAg: AgentProfile, busyIds: Set<string>) => {
          const idleCandidates = teammates.filter((t) => t.id !== failedAg.id && !busyIds.has(t.id));
          const pool = idleCandidates.length ? idleCandidates : teammates.filter((t) => t.id !== failedAg.id);
          if (!pool.length) return null;
          // 优先选择本波空闲、不同引擎且未被标记低额度保护的队友
          const healthyDiffEngine = pool.find(
            (c) => c.engineType !== failedAg.engineType && !(quotaMap.get(c.id) || '').includes('低额度保护')
          );
          if (healthyDiffEngine) return healthyDiffEngine;
          const healthyAny = pool.find((c) => !(quotaMap.get(c.id) || '').includes('低额度保护'));
          return healthyAny || pool[0];
        };

        let pendingResume = resumeDagState || null;
        let reworkRound = resumeDagState?.reworkRound || 0;
        let planApproved = Boolean(resumeDagState?.planApproved);
        while (!shouldYield() && teammates.length) {
          let dag: ReturnType<typeof parseAssigned>;
          let startWaveIdx = 0;

          if (pendingResume && Array.isArray(pendingResume.waves) && pendingResume.waves.length) {
            // 真正的程序级断点恢复：直接还原剩余波次与任务状态，完全跳过队长重新规划！
            const restoredWaves: AssignedTask[][] = pendingResume.waves.map((w: any[], wIdx: number) =>
              w
                .map((raw: any) => {
                  const ag =
                    teammates.find((t) => t.id === raw.assigneeAgentId) ||
                    teammates.find((t) => t.name === raw.assigneeName) ||
                    teammates[0];
                  if (!ag) return null;
                  const tid = raw.taskId || crypto.randomUUID();
                  const alreadyDone = wIdx < (pendingResume.completedWaveCount || 0);
                  upsertTask(group.id, {
                    id: tid,
                    dagId: raw.dagId,
                    dependsOn: raw.dependsOn || [],
                    wave: raw.wave || wIdx + 1,
                    title: raw.title,
                    assigneeAgentId: ag.id,
                    assigneeName: ag.name,
                    status: alreadyDone ? 'done' : 'todo',
                  });
                  return {
                    ag,
                    taskId: tid,
                    dagId: raw.dagId,
                    dependsOn: raw.dependsOn || [],
                    wave: raw.wave || wIdx + 1,
                    title: raw.title,
                  };
                })
                .filter(Boolean) as AssignedTask[]
            );
            startWaveIdx = Math.max(0, Math.min(restoredWaves.length, Number(pendingResume.completedWaveCount) || 0));
            dag = {
              waves: restoredWaves as any,
              hasDependencies: restoredWaves.length > 1,
              hasCycle: false,
              invalidDependencies: [],
            };
            appendMessage(group.id, {
              id: crypto.randomUUID(),
              groupId: group.id,
              senderType: 'system',
              senderId: 'system',
              senderName: '茶话会中枢',
              content:
                startWaveIdx >= restoredWaves.length
                  ? `🔁 程序级断点恢复：全部 ${restoredWaves.length} 波次已开发完成，直接恢复「自动验收与交付」阶段…`
                  : `🔁 程序级断点恢复：跳过已完成的前 ${startWaveIdx} 波，直接从第 ${startWaveIdx + 1}/${restoredWaves.length} 波继续执行（未重复消耗队长规划）…`,
              timestamp: new Date().toISOString(),
            });
            pendingResume = null;
          } else {
            dag = parseAssigned(leaderReply);
            if (!dag.waves.length) {
              checkReply(leaderReply);
              break;
            }

            // DAG 非法依赖或循环依赖校验：先自动让队长重新规划一次；若二次校验仍失败则硬阻断中止！
            if ((dag.invalidDependencies.length > 0 || dag.hasCycle) && !run.cancelled) {
              const issueLines: string[] = [];
              if (dag.invalidDependencies.length > 0) {
                issueLines.push(
                  ...dag.invalidDependencies.map(
                    (d) =>
                      d.reason === 'self'
                        ? `- 任务 ${d.taskId} 不能依赖自身 (${d.dep})`
                        : `- 任务 ${d.taskId} 引用了不存在的前置任务编号 ${d.dep}`
                  )
                );
              }
              if (dag.hasCycle) {
                issueLines.push('- 任务依赖关系存在循环依赖（环路）');
              }
              appendMessage(group.id, {
                id: crypto.randomUUID(),
                groupId: group.id,
                senderType: 'system',
                senderId: 'system',
                senderName: '茶话会中枢',
                content: `⚠️ 检测到 DAG 任务依赖异常，正在要求队长重新规划：\n${issueLines.join('\n')}`,
                timestamp: new Date().toISOString(),
              });
              const replanReply = await invokeSingleAgent(
                leader,
                group,
                `你刚才输出的任务依赖图存在以下错误，系统已拒绝按错误依赖直接执行：\n${issueLines.join('\n')}\n请立即修正任务编号与 after: 依赖关系，重新输出完整、无环且引用有效的 [TASK:...] 清单（可选队友：\n${roster}）。`
              );
              if (shouldYield()) break;
              checkReply(replanReply);
              const replanned = parseAssigned(replanReply);
              if (!replanned.waves.length || replanned.invalidDependencies.length > 0 || replanned.hasCycle) {
                appendMessage(group.id, {
                  id: crypto.randomUUID(),
                  groupId: group.id,
                  senderType: 'system',
                  senderId: 'system',
                  senderName: '茶话会中枢',
                  content: `🚫 DAG 二次校验未通过（重排后仍存在非法依赖、循环依赖或空任务清单），程序已中止执行以防按错误依赖跑偏，请人工调整需求或指定步骤。`,
                  timestamp: new Date().toISOString(),
                });
                checkReply('');
                break;
              }
              dag = replanned;
              leaderReply = replanReply;
            }
          }

          // 持久化本轮 DAG 断点进度（原子写盘，涵盖 waves 与 verifying 阶段）
          const persistDagProgress = async (completedCount: number, phase: 'waves' | 'verifying' = 'waves') => {
            const serializedWaves = dag.waves.map((w) =>
              w.map((it) => ({
                taskId: it.taskId,
                dagId: it.dagId,
                dependsOn: it.dependsOn,
                wave: it.wave,
                title: it.title,
                assigneeAgentId: it.ag.id,
                assigneeName: it.ag.name,
              }))
            );
            const checkpoint = {
              groupId: group.id, leaderAgentId: leader.id, phase, completedWaveCount: completedCount,
              totalWaves: dag.waves.length, waves: serializedWaves, runLevelSnapshot, planApproved, reworkRound,
            };
            if (run.task) {
              await saveCheckpoint(checkpoint);
              return;
            }
            if (!group.workspacePath || !window.teaparty.saveDagRunState) return;
            await window.teaparty.saveDagRunState(group.workspacePath, checkpoint).catch(() => {});
            setResumableDag({
              groupId: group.id,
              workspacePath: group.workspacePath,
              phase,
              completedWaveCount: completedCount,
              totalWaves: dag.waves.length,
              waves: serializedWaves,
              runLevelSnapshot,
              updatedAt: new Date().toISOString(),
            });
          };
          if (startWaveIdx === 0 && (run.task || dag.waves.length > 1 || Boolean(group.workspacePath))) {
            await persistDagProgress(0, 'waves');
          }
          if (shouldYield()) break;

          // 可选「开工前先确认 DAG 计划」：用户开启后，展示清晰波次清单等待批准再开工
          if (
            startWaveIdx === 0 &&
            reworkRound === 0 &&
            !planApproved &&
            Boolean(data.settings.confirmDagPlanBeforeRun) &&
            !shouldYield()
          ) {
            const previewWaves: DagPlanPreviewWaveItem[][] = dag.waves.map((w) =>
              w.map((it) => ({
                dagId: it.dagId,
                dependsOn: it.dependsOn,
                wave: it.wave,
                title: it.title,
                assigneeName: it.ag.name,
              }))
            );
            const approved = await new Promise<boolean>((resolve) => {
              run.approvePlan = resolve;
              setDagApprovals((prev) => [...prev, { groupId: group.id, waves: previewWaves, resolve }]);
            });
            run.approvePlan = undefined;
            setDagApprovals((prev) => prev.filter((plan) => plan.groupId !== group.id));
            if (shouldYield()) break;
            if (!approved) {
              appendMessage(group.id, {
                id: crypto.randomUUID(),
                groupId: group.id,
                senderType: 'system',
                senderId: 'system',
                senderName: '茶话会中枢',
                content: '⏹️ 你已取消本次 DAG 执行计划，未触发任何队友写入操作。',
                timestamp: new Date().toISOString(),
              });
              if (run.task) {
                run.pauseRequested = true;
              } else if (group.workspacePath && window.teaparty.clearDagRunState) {
                await window.teaparty.clearDagRunState(group.workspacePath).catch(() => {});
                setResumableDag((prev) => (prev && prev.groupId === group.id ? null : prev));
              }
              break;
            }
            planApproved = true;
            if (run.task) await persistDagProgress(0, 'waves');
          }

          if (dag.waves.length > 1 || dag.hasDependencies) {
            const totalTasks = dag.waves.reduce((sum, w) => sum + w.length, 0);
            const planDesc = dag.waves
              .map(
                (w, idx) =>
                  `第 ${idx + 1} 波（${w.map((x) => `${x.dagId}:${x.ag.name}`).join('、')}${w.length > 1 ? ' · 并行' : ''}）`
              )
              .join(' → ');
            appendMessage(group.id, {
              id: crypto.randomUUID(),
              groupId: group.id,
              senderType: 'system',
              senderId: 'system',
              senderName: '茶话会中枢',
              content: `🧭 DAG 依赖调度已启动（共 ${totalTasks} 项任务，分 ${dag.waves.length} 波次）：\n${planDesc}${
                dag.hasCycle ? '\n⚠️ 重排后仍存在循环依赖，已安全破环降级为串行波次。' : ''
              }`,
              timestamp: new Date().toISOString(),
            });
          }

          let mergeReportPrompt = '';
          let waveAborted = false;
          let waveTaskFailed = false;

          for (let waveIdx = startWaveIdx; waveIdx < dag.waves.length; waveIdx++) {
            if (shouldYield()) break;
            const waveItems = dag.waves[waveIdx];
            const waveLabel = dag.waves.length > 1 ? `第 ${waveIdx + 1}/${dag.waves.length} 波` : '';

            if (dag.waves.length > 1) {
              appendMessage(group.id, {
                id: crypto.randomUUID(),
                groupId: group.id,
                senderType: 'system',
                senderId: 'system',
                senderName: '茶话会中枢',
                content: `🚀 开始执行 ${waveLabel}：${waveItems
                  .map((it) => `${it.dagId}(@${it.ag.name}${it.dependsOn.length ? `, 依赖 ${it.dependsOn.join(',')}` : ''})`)
                  .join(' · ')}`,
                timestamp: new Date().toISOString(),
              });
            }

            // 按目标队员分组：同一波次内不同队员并发执行，同一队员的多个子任务顺序执行
            const byAgent = new Map<string, typeof waveItems>();
            for (const item of waveItems) {
              if (!byAgent.has(item.ag.id)) byAgent.set(item.ag.id, []);
              byAgent.get(item.ag.id)!.push(item);
            }
            const busyAgentIdsInWave = new Set<string>(byAgent.keys());

            // 统一 Git Worktree 隔离（单 AI 与多 AI 波次均走独立隔离分支，彻底杜绝误提交用户主工作区私人文件与波次断层）；
            // 若 Worktree 隔离创建失败，多 AI 自动降级为安全串行执行！
            let activeWorktrees: any[] = [];
            const wtByAgent = new Map<string, any>();
            let fallbackSerial = false;
            const wantWorktree =
              byAgent.size >= 1 &&
              Boolean(group.workspacePath) &&
              (data.settings.enableGitWorktreeIsolation ?? true);
            if (wantWorktree) {
              const parallelAgents = Array.from(byAgent.values()).map((items) => ({
                id: items[0].ag.id,
                name: items[0].ag.name,
              }));
              try {
                const wtRes = await window.teaparty.createParallelWorktrees(group.workspacePath, parallelAgents);
                if (wtRes?.ok && wtRes.worktrees?.length) {
                  activeWorktrees = wtRes.worktrees;
                  for (const w of wtRes.worktrees) wtByAgent.set(w.agentId, w);
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `🌿 ${waveLabel ? `[${waveLabel}] ` : ''}已为 ${wtRes.worktrees.length} 位并行成员分配独立 Git Worktree 隔离分支，各自独立开发互不覆写。`,
                    timestamp: new Date().toISOString(),
                  });
                } else {
                  fallbackSerial = true;
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `⚠️ ${waveLabel ? `[${waveLabel}] ` : ''}Git Worktree 隔离未就绪（${wtRes?.reason || '创建隔离分支失败'}），已自动切换为安全串行执行，防止多 AI 同时修改同一目录造成文件覆盖。`,
                    timestamp: new Date().toISOString(),
                  });
                }
              } catch (e: any) {
                fallbackSerial = true;
                appendMessage(group.id, {
                  id: crypto.randomUUID(),
                  groupId: group.id,
                  senderType: 'system',
                  senderId: 'system',
                  senderName: '茶话会中枢',
                  content: `⚠️ ${waveLabel ? `[${waveLabel}] ` : ''}Git Worktree 隔离异常（${e?.message || '未知错误'}），已自动切换为安全串行执行以保护工作区。`,
                  timestamp: new Date().toISOString(),
                });
              }
            }

            let thisWaveFailedCount = 0;
            const runAgentItems = async (items: typeof waveItems) => {
              const wt = wtByAgent.get(items[0].ag.id);
              const targetGroup = wt ? { ...group, workspacePath: wt.worktreePath } : group;
              for (const item of items) {
                if (run.cancelled) break;
                upsertTask(group.id, {
                  id: item.taskId,
                  dagId: item.dagId,
                  dependsOn: item.dependsOn,
                  wave: item.wave,
                  title: item.title,
                  assigneeAgentId: item.ag.id,
                  assigneeName: item.ag.name,
                  status: 'inProgress',
                });
                const depNote = item.dependsOn.length
                  ? `（前置依赖任务 ${item.dependsOn.join('、')} 已完成并合入当前工作区，请基于最新代码继续开发。）`
                  : '';
                let replyText = '';
                let taskErrored = false;
                let finalAssignee = item.ag;
                const taskPromptText = `队长 ${leader.name} 分配给你子任务 [${item.dagId}]：【${item.title}】。${depNote}${
                  wt
                    ? `（已为你分配专属 Git Worktree 隔离目录：${wt.worktreePath}，请直接在此目录内完成改动，完工后系统会自动检测冲突并合并回主分支。）`
                    : fallbackSerial
                      ? '（当前因未启用 Git Worktree 隔离已自动切换为安全串行模式，请专注完成你的子任务并汇报结果。）'
                      : byAgent.size > 1
                        ? '（当前为多成员并行协作，请专注负责你自己的子任务，避免修改其他队友负责的无关文件。）'
                        : ''
                }请充分使用技能完成并在群里汇报成果和文件路径。`;
                try {
                  replyText = await invokeSingleAgent(item.ag, targetGroup, taskPromptText);
                  if (!run.cancelled && isAgentReplyError(replyText)) {
                    taskErrored = true;
                  }
                } catch (err: any) {
                  replyText = String(err?.message || '');
                  taskErrored = true;
                }

                // 仅当回复本身确认为错误（而非正常回复里顺口提到 429）且命中限流/额度特征时，触发自动故障转移
                if (taskErrored && !run.cancelled && isQuotaOrRateLimitError(replyText)) {
                  const backup = pickFailoverTeammate(item.ag, busyAgentIdsInWave);
                  if (backup) {
                    busyAgentIdsInWave.add(backup.id);
                    appendMessage(group.id, {
                      id: crypto.randomUUID(),
                      groupId: group.id,
                      senderType: 'system',
                      senderId: 'system',
                      senderName: '茶话会中枢',
                      content: `🔀 检测到 @${item.ag.name} 触发额度/限流异常，已自动故障转移给本波空闲成员 @${backup.name}（${backup.modelName}）接力执行 [${item.dagId}]…`,
                      timestamp: new Date().toISOString(),
                    });
                    finalAssignee = backup;
                    upsertTask(group.id, {
                      id: item.taskId,
                      dagId: item.dagId,
                      dependsOn: item.dependsOn,
                      wave: item.wave,
                      title: item.title,
                      assigneeAgentId: backup.id,
                      assigneeName: `${backup.name} (接力)`,
                      status: 'inProgress',
                    });
                    try {
                      const failoverReply = await invokeSingleAgent(
                        backup,
                        targetGroup,
                        `【额度故障转移接力】原成员 @${item.ag.name} 触发额度/限流限制，现由你接力完成子任务 [${item.dagId}]：\n${taskPromptText}`
                      );
                      if (!run.cancelled && !isAgentReplyError(failoverReply)) {
                        taskErrored = false;
                      }
                    } catch (_) {
                      taskErrored = true;
                    }
                  }
                }

                if (taskErrored) thisWaveFailedCount++;
                upsertTask(group.id, {
                  id: item.taskId,
                  dagId: item.dagId,
                  dependsOn: item.dependsOn,
                  wave: item.wave,
                  title: item.title,
                  assigneeAgentId: finalAssignee.id,
                  assigneeName: finalAssignee.name,
                  status: run.cancelled || taskErrored ? 'blocked' : 'done',
                });
              }
            };

            if (fallbackSerial) {
              for (const items of byAgent.values()) {
                if (run.cancelled) break;
                await runAgentItems(items);
              }
            } else {
              await Promise.all(Array.from(byAgent.values()).map((items) => runAgentItems(items)));
            }

            // 停止 = 暂停，绝不销毁成果：只清理无改动的空 Worktree，保留所有已有代码改动的现场！
            if (run.cancelled) {
              if (activeWorktrees.length && group.workspacePath) {
                try {
                  const pRes = await window.teaparty.preserveOrCleanupWorktrees(group.workspacePath, activeWorktrees);
                  if (pRes?.preserved?.length) {
                    const list = pRes.preserved
                      .map((p) => `- ${p.agentName}：\`${p.worktreePath}\`（分支 \`${p.branchName}\`）`)
                      .join('\n');
                    appendMessage(group.id, {
                      id: crypto.randomUUID(),
                      groupId: group.id,
                      senderType: 'system',
                      senderId: 'system',
                      senderName: '茶话会中枢',
                      content: `⏸️ 任务已停止，以下已完成部分开发的 Worktree 现场已完整保留（未销毁）：\n${list}`,
                      timestamp: new Date().toISOString(),
                    });
                  }
                } catch (e: any) {
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `⚠️ 停止任务时检查 Worktree 状态异常（已保留所有现场目录）：${e?.message || '未知错误'}`,
                    timestamp: new Date().toISOString(),
                  });
                }
              }
              break;
            }

            // 本波并行 Worktree 冲突检测、测试文件改动审计 & 事务级合并
            if (activeWorktrees.length && group.workspacePath) {
              try {
                const mergeRes = await window.teaparty.finalizeAndMergeWorktrees(group.workspacePath, activeWorktrees, {
                  preserveRunSnapshot: Boolean(runLevelSnapshot),
                });
                if (mergeRes?.modifiedTestFiles?.length) {
                  const testList = mergeRes.modifiedTestFiles.join('、');
                  mergeReportPrompt += `\n【⚠️ 测试文件变更提醒】检测到 AI 修改了测试相关文件：${testList}。请在验收时重点核查是否存在删改测试用例以绕过验收的行为！`;
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `⚠️ 测试文件变更提醒：检测到以下测试文件被修改（${testList}），验收时请重点审查！`,
                    timestamp: new Date().toISOString(),
                  });
                }

                if (!mergeRes?.ok) {
                  const detailText = (mergeRes?.details || []).join('\n');
                  mergeReportPrompt += `\n【⚠️ ${waveLabel ? `${waveLabel} ` : ''}Git Worktree 合并中止告警】\n${mergeRes?.summary || '合并未完成'}\n详情：\n${detailText}\n请你在验收中明确指出原因并给出修复方案（临时分支与现场已完整保留）。`;
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `⚠️ ${waveLabel ? `[${waveLabel}] ` : ''}${mergeRes?.summary || '合并中止'}\n${detailText}`,
                    timestamp: new Date().toISOString(),
                  });
                  waveAborted = true;
                  break;
                } else if (mergeRes?.summary) {
                  mergeReportPrompt += `\n【🌿 ${waveLabel ? `${waveLabel} ` : ''}Git Worktree 合并报告】${mergeRes.summary}`;
                  if (!runLevelSnapshot && mergeRes.snapshot) {
                    setLastRollbackSnapshot({
                      groupId: group.id,
                      workspacePath: group.workspacePath,
                      summary: mergeRes.summary,
                      snapshot: mergeRes.snapshot,
                    });
                  }
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `🛡️ ${waveLabel ? `[${waveLabel}] ` : ''}${mergeRes.summary}`,
                    timestamp: new Date().toISOString(),
                  });
                }
              } catch (e: any) {
                waveAborted = true;
                const errMsg = e?.message || '合并 IPC 调用异常';
                mergeReportPrompt += `\n【❌ ${waveLabel ? `${waveLabel} ` : ''}Git Worktree 合并异常】${errMsg}（程序已强制中止后续波次并拦截交付）`;
                appendMessage(group.id, {
                  id: crypto.randomUUID(),
                  groupId: group.id,
                  senderType: 'system',
                  senderId: 'system',
                  senderName: '茶话会中枢',
                  content: `❌ ${waveLabel ? `[${waveLabel}] ` : ''}Git Worktree 合并异常：${errMsg}`,
                  timestamp: new Date().toISOString(),
                });
                break;
              }
            } else if (group.workspacePath && waveIdx < dag.waves.length - 1) {
              // 关键闭环：单 AI 波次 / 串行波次结束后若有后续依赖波次，自动做阶段检查点提交，
              // 确保下一波并行拉取 Worktree 时 100% 看到上一波的新代码，彻底消除数据断层！
              try {
                const cpRes = await window.teaparty.checkpointWorkspaceWave(
                  group.workspacePath,
                  waveLabel || `wave-${waveIdx + 1}`
                );
                if (!cpRes?.ok) {
                  waveAborted = true;
                  mergeReportPrompt += `\n【❌ ${waveLabel} 阶段检查点提交失败】${cpRes?.error || '未知错误'}（已保留工作区并中止后续波次）`;
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `❌ ${waveLabel} 阶段提交失败：${cpRes?.error || '未知错误'}，已中止后续波次以防数据断层。`,
                    timestamp: new Date().toISOString(),
                  });
                  break;
                }
                if (cpRes.modifiedTestFiles?.length) {
                  const testList = cpRes.modifiedTestFiles.join('、');
                  mergeReportPrompt += `\n【⚠️ 测试文件变更提醒】${waveLabel} 修改了测试文件：${testList}。`;
                }
                if (cpRes.committed) {
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `📌 ${waveLabel} 已提交阶段检查点（${cpRes.files.length} 个文件），下一波次将直接基于最新代码继续开发。`,
                    timestamp: new Date().toISOString(),
                  });
                }
              } catch (e: any) {
                waveAborted = true;
                appendMessage(group.id, {
                  id: crypto.randomUUID(),
                  groupId: group.id,
                  senderType: 'system',
                  senderId: 'system',
                  senderName: '茶话会中枢',
                  content: `❌ ${waveLabel} 阶段检查点异常：${e?.message || '未知错误'}，已中止后续波次。`,
                  timestamp: new Date().toISOString(),
                });
                break;
              }
            }

            if (thisWaveFailedCount > 0) {
              waveTaskFailed = true;
              mergeReportPrompt += `\n【❌ ${waveLabel || '本波'}存在 ${thisWaveFailedCount} 项子任务执行失败/无有效输出】已阻止解锁后续依赖波次，请排查失败原因！`;
              if (waveIdx < dag.waves.length - 1) {
                appendMessage(group.id, {
                  id: crypto.randomUUID(),
                  groupId: group.id,
                  senderType: 'system',
                  senderId: 'system',
                  senderName: '茶话会中枢',
                  content: `🚫 ${waveLabel} 存在 ${thisWaveFailedCount} 项失败任务，已阻止解锁后续依赖波次！`,
                  timestamp: new Date().toISOString(),
                });
                break;
              }
            }

            // 本波全部成功落盘后推进持久化断点进度
            if (!waveAborted && thisWaveFailedCount === 0) {
              await persistDagProgress(waveIdx + 1, waveIdx + 1 >= dag.waves.length ? 'verifying' : 'waves');
            }
          }

          if (shouldYield()) break;
          if (waveAborted && dag.waves.length > 1) {
            appendMessage(group.id, {
              id: crypto.randomUUID(),
              groupId: group.id,
              senderType: 'system',
              senderId: 'system',
              senderName: '茶话会中枢',
              content: `⏹️ 因前置波次合并冲突或 Git 提交异常，已自动中止后续依赖波次并保留现场，交由队长审查处理。`,
              timestamp: new Date().toISOString(),
            });
          }

          // 自动构建 / 测试验收命令闭环（支持自定义超时、消除空 catch 与统一程序级硬门禁）
          let verifyReportPrompt = '';
          let verifyFailed = false;
          let verifyErrTail = '';
          const verifyCmd = String(data.settings.autoVerifyCommand || '').trim();
          const verifyTimeoutSec = data.settings.autoVerifyTimeoutSec ?? 180;
          const strictVerifyGate = data.settings.strictVerifyGate ?? true;
          if (verifyCmd && group.workspacePath && !run.cancelled) {
            try {
              const vRes = await window.teaparty.runVerifyCommand(group.workspacePath, verifyCmd, verifyTimeoutSec);
              if (!vRes?.skipped) {
                const sec = vRes.durationMs ? `${(vRes.durationMs / 1000).toFixed(1)}s` : '';
                if (vRes.ok) {
                  verifyReportPrompt = `\n【✅ 自动验收命令通过】\`${verifyCmd}\` (${sec})`;
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `✅ 自动验收通过：\`${verifyCmd}\`（耗时 ${sec}）`,
                    timestamp: new Date().toISOString(),
                  });
                } else {
                  verifyFailed = true;
                  verifyErrTail = String(vRes.output || '').slice(-1500);
                  verifyReportPrompt = `\n【❌ 自动验收命令失败】\`${verifyCmd}\` (退出码 ${vRes.exitCode}${vRes.timedOut ? '，执行超时' : ''})\n报错输出：\n\`\`\`\n${verifyErrTail}\n\`\`\`\n${
                    strictVerifyGate
                      ? '【程序级严格门禁已开启】自动验收未通过前禁止交付！请务必排查报错并输出修复任务（[TASK:@队友名] ...）。'
                      : '请务必根据上述真实报错决定是否打回返工修复！'
                  }`;
                  appendMessage(group.id, {
                    id: crypto.randomUUID(),
                    groupId: group.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: `❌ 自动验收失败：\`${verifyCmd}\`（退出码 ${vRes.exitCode}${vRes.timedOut ? '，已超时' : ''}，耗时 ${sec}）`,
                    timestamp: new Date().toISOString(),
                  });
                }
              }
            } catch (e: any) {
              verifyFailed = true;
              verifyErrTail = String(e?.message || '自动验收 IPC 执行异常');
              verifyReportPrompt = `\n【❌ 自动验收调用异常】${verifyErrTail}（无法确认验收成功，严格门禁禁止放行！）`;
              appendMessage(group.id, {
                id: crypto.randomUUID(),
                groupId: group.id,
                senderType: 'system',
                senderId: 'system',
                senderName: '茶话会中枢',
                content: `❌ 自动验收调用异常：${verifyErrTail}`,
                timestamp: new Date().toISOString(),
              });
            }
          }

          if (shouldYield()) break;
          const reviewReply = await invokeSingleAgent(
            leader,
            group,
            (autoRework
              ? `队友已全部汇报完成，请你作为队长验收并总结交付给${userName}。若验收发现严重 Bug 需返工，请明确写出「需返工」并附上修复与复测任务（[TASK:@队友名] 任务内容）；若已达标请明确写出「验收通过」。`
              : `队友已全部汇报完成，请你作为队长验收并做最终总结交付给${userName}。`) +
              mergeReportPrompt +
              verifyReportPrompt,
            Boolean(group.goldfishReview)
          );

          if (run.cancelled) break;

          const hasExplicitTasks = /\[TASK:[^\]]*@[^\]]+\]/i.test(reviewReply);
          const saysRework = /需返工|打回|暂不交付|未通过/.test(reviewReply) && !/验收通过|已通过验收/.test(reviewReply);
          const reviewErrored = isAgentReplyError(reviewReply);
          // 统一门禁原则：无法确认成功（验收失败 / 合并冲突或异常 / 子任务失败 / 队长验收本身报错），绝不允许宣告交付！
          const hardBlockedByVerify = strictVerifyGate && (verifyFailed || waveAborted || waveTaskFailed || reviewErrored);

          const clearCompletedDagState = async () => {
            if (!run.task && group.workspacePath && window.teaparty.clearDagRunState) {
              await window.teaparty.clearDagRunState(group.workspacePath).catch(() => {});
              setResumableDag((prev) => (prev && prev.groupId === group.id ? null : prev));
            }
            // 交付完成后解除整轮总快照的 pinned 锁定，使其回归常规 12 条上限淘汰，防止长期磁盘堆积
            if (!run.task && runLevelSnapshot?.id && group.workspacePath && window.teaparty.unpinRollbackSnapshot) {
              await window.teaparty.unpinRollbackSnapshot(group.workspacePath, runLevelSnapshot.id).catch(() => {});
            }
          };

          if (!autoRework) {
            if (hardBlockedByVerify || (run.task && (waveTaskFailed || waveAborted || reviewErrored || saysRework || verifyFailed))) {
              const reasons = [
                verifyFailed ? `验收命令 \`${verifyCmd}\` 未通过` : '',
                waveAborted ? 'Worktree 合并/阶段提交失败' : '',
                waveTaskFailed ? '存在失败子任务' : '',
                reviewErrored ? '队长未返回有效验收结果' : '',
              ]
                .filter(Boolean)
                .join('、');
              appendMessage(group.id, {
                id: crypto.randomUUID(),
                groupId: group.id,
                senderType: 'system',
                senderId: 'system',
                senderName: '茶话会中枢',
                content: `🚫 严格门禁已拦截交付（原因：${reasons}）。请修复报错、开启自动返工，或点击顶部「一键回滚」撤销整轮修改。`,
                timestamp: new Date().toISOString(),
              });
              if (run.task && !shouldYield()) throw new Error(reasons || queueText(data.settings.language).verifyFailed);
            } else if (!shouldYield()) {
              await clearCompletedDagState();
            }
            break;
          }

          if (shouldYield()) break;
          if (!hasExplicitTasks && !saysRework && !hardBlockedByVerify) {
            if (run.task && (waveTaskFailed || waveAborted || verifyFailed)) throw new Error(queueText(data.settings.language).verifyFailed);
            checkReply(reviewReply);
            await clearCompletedDagState();
            break;
          }

          reworkRound++;
          if (!unlimitedRework && reworkRound > maxRework) {
            appendMessage(group.id, {
              id: crypto.randomUUID(),
              groupId: group.id,
              senderType: 'system',
              senderId: 'system',
              senderName: '茶话会中枢',
              content: hardBlockedByVerify
                ? `🚫 已达到自动返工上限（${maxRework} 轮），但自动验收命令 \`${verifyCmd}\` 仍未通过，程序已强制阻止交付！请人工排查或点击「一键回滚」。`
                : `⏹️ 已达到自动返工防循环上限（${maxRework} 轮），流程已暂停等待${userName}指示。`,
              timestamp: new Date().toISOString(),
            });
            if (run.task) throw new Error(queueText(data.settings.language).verifyFailed);
            break;
          }

          appendMessage(group.id, {
            id: crypto.randomUUID(),
            groupId: group.id,
            senderType: 'system',
            senderId: 'system',
            senderName: '茶话会中枢',
            content: hardBlockedByVerify && !hasExplicitTasks && !saysRework
              ? `🚫 严格门禁拦截：自动验收命令未通过，程序已拒绝放行并强制进入第 ${reworkRound}${unlimitedRework ? '' : `/${maxRework}`} 轮修复闭环…`
              : `🔄 队长验收判定需返工，自动进入第 ${reworkRound}${unlimitedRework ? '' : `/${maxRework}`} 轮修复与复测闭环…`,
            timestamp: new Date().toISOString(),
          });

          if (hasExplicitTasks) {
            leaderReply = reviewReply;
          } else {
            // 队长只说了需返工（或被严格门禁强制打回）但没直接分派 [TASK]，让队长立即动手修复并指派队友复测
            leaderReply = await invokeSingleAgent(
              leader,
              group,
              `【全自动返工第 ${reworkRound} 轮】${
                hardBlockedByVerify
                  ? `自动验收命令 \`${verifyCmd}\` 执行失败，程序已强制阻止交付。\n报错片段：\n\`\`\`\n${verifyErrTail}\n\`\`\`\n`
                  : ''
              }请立即动手修复上述问题，改完后务必用 [TASK:@队友名] 派发复测任务给：\n${roster}`
            );
          }
        }
      } else if (group.collaborationMode === 'relay') {
        let cur = members.find((m) => m.id === group.leaderAgentId) || members[0];
        const maxT = group.maxAutoTurns || 6;
        for (let i = 0; i < maxT && !shouldYield(); i++) {
          const others = members.filter((m) => m.id !== cur.id);
          const reply = await invokeSingleAgent(
            cur,
            group,
            `当前为【接力互审模式】（第 ${i + 1}/${maxT} 轮）。如需队友接力或 Review 请在末尾 @对方（可选：${others.map((o) => '@' + o.name).join('、')}）；若已圆满完成请直接收尾。`,
            Boolean(i > 0 && group.goldfishReview)
          );
          checkReply(reply);
          const next = extractMentioned(reply, others)[0];
          if (!next) break;
          cur = next;
        }
      }
    } finally {
      if (!run.task && !shouldYield()) {
        window.teaparty.sendNotification?.(
          `✨ ${group.name} 已完成回复`,
          '本轮智能体协作已汇报完毕，点击查看详情'
        );
      }
    }
  };

  const canRun = (groupId: string, workspace: ProjectWorkspace | null) =>
    !activeRuns.current.has(groupId) &&
    [...activeRuns.current.values()].every((run) => !workspacesOverlap(run.workspace, workspace));

  const endRun = (groupId: string) => {
    activeRuns.current.delete(groupId);
    setRunningGroups([...activeRuns.current.keys()]);
  };

  const startRun = (groupId: string, workspace: ProjectWorkspace | null) => {
    if (!canRun(groupId, workspace)) return null;
    const run: ProjectRun = { workspace, cancelled: false, pauseRequested: false };
    activeRuns.current.set(groupId, run);
    setRunningGroups([...activeRuns.current.keys()]);
    return run;
  };

  const membersOf = (group: ChatGroup) => {
    const agents = dataRef.current?.agents || [];
    return group.memberAgentIds.map((id) => agents.find((agent) => agent.id === id)).filter(Boolean) as AgentProfile[];
  };

  const runExclusive = async (group: ChatGroup, work: () => Promise<void>) => {
    const workspace = await window.teaparty.resolveProjectWorkspace(group.workspacePath);
    if (!startRun(group.id, workspace)) return;
    try {
      await work();
    } finally {
      endRun(group.id);
      void refreshQueue.current();
    }
  };

  const finishProjectTask = async (groupId: string, run: ProjectRun) => {
    if (run.finishing) return;
    run.finishing = true;
    const task = run.task!;
    try {
      const result = await updateQueue('finish', { id: task.id, runId: task.runId!, ...run.pendingFinish! });
      endRun(groupId);
      if (result.task && run.pendingFinish?.outcome === 'completed') {
        const snapshotId = task.checkpoint?.runLevelSnapshot?.id;
        if (snapshotId) await window.teaparty.unpinRollbackSnapshot(task.workspace, snapshotId).catch(console.error);
        window.teaparty.sendNotification?.(queueText(dataRef.current?.settings.language).completed, task.goal.slice(0, 100));
      }
    } finally {
      run.finishing = false;
    }
  };

  const runProjectTask = async (task: ProjectTask, group: ChatGroup, run: ProjectRun) => {
    const isPaused = () => run.pauseRequested || run.cancelled;
    try {
      const result = await updateQueue('start', { id: task.id });
      if (!result.task) {
        endRun(group.id);
        return;
      }
      run.task = result.task;
      const status = queueRef.current.tasks.find((item) => item.id === task.id)?.status;
      if (status === 'pausing') run.pauseRequested = true;
      if (!isPaused()) {
        const messages = dataRef.current?.messagesByGroup[group.id] || [];
        if (!messages.some((message) => message.id === task.occurrenceId)) {
          const goal = {
            id: task.occurrenceId, groupId: group.id, senderType: 'user' as const, senderId: 'user',
            senderName: dataRef.current?.settings.userName || '用户',
            content: task.goal, timestamp: new Date().toISOString(),
          };
          appendMessage(group.id, goal);
        }
        await runOrchestration(task.goal, group, membersOf(group), null, null, run.task.checkpoint);
      }
      run.pendingFinish = { outcome: isPaused() ? 'paused' : 'completed' };
    } catch (error) {
      if (!run.task) {
        endRun(group.id);
        throw error;
      }
      run.pendingFinish = { outcome: isPaused() ? 'paused' : 'failed', error: error instanceof Error ? error.message : String(error) };
    }
    await finishProjectTask(group.id, run);
  };

  refreshQueue.current = async () => {
    if (schedulerBusy.current) return;
    schedulerBusy.current = true;
    const labels = queueText(dataRef.current?.settings.language);
    try {
      for (const [groupId, run] of activeRuns.current) {
        if (run.pendingFinish) await finishProjectTask(groupId, run);
      }
      await updateQueue('list');

      const findGroup = (id: string) => dataRef.current?.groups.find((group) => group.id === id);
      const paths = new Map<string, Promise<ProjectWorkspace | null>>();
      const resolveWorkspace = (directory: string) => {
        if (!paths.has(directory)) paths.set(directory, window.teaparty.resolveProjectWorkspace(directory));
        return paths.get(directory)!;
      };
      for (const turn of [...queuedTurnsRef.current]) {
        const group = findGroup(turn.groupId);
        if (!group || !membersOf(group).length || !queuedTurnsRef.current.includes(turn)) {
          queuedTurnsRef.current = queuedTurnsRef.current.filter((entry) => entry !== turn);
          continue;
        }
        if (activeRuns.current.has(group.id)) continue;
        const workspace = await resolveWorkspace(group.workspacePath);
        if (!queuedTurnsRef.current.includes(turn) || findGroup(group.id)?.workspacePath !== group.workspacePath) continue;
        if (!startRun(group.id, workspace)) continue;
        queuedTurnsRef.current = queuedTurnsRef.current.filter((entry) => entry !== turn);
        void runOrchestration(turn.effective, group, membersOf(group), turn.replyTo, turn.snippet)
          .catch((error) => setQueueError(String(error)))
          .finally(() => {
            endRun(group.id);
            void refreshQueue.current();
          });
      }

      const tasks = queueRef.current.tasks;
      const due = tasks.filter((task) => task.status === 'queued' && task.scheduledAt <= Date.now())
        .sort((a, b) => Number(b.started) - Number(a.started) || a.scheduledAt - b.scheduledAt);
      for (const task of due) {
        if (activeRuns.current.has(task.groupId)) continue;
        const group = findGroup(task.groupId);
        const workspace = group && await resolveWorkspace(group.workspacePath);
        const saved = workspace && await resolveWorkspace(task.workspace);
        if (!group || !workspace || !saved || workspace.key !== saved.key || !membersOf(group).length) {
          await updateQueue('unavailable', { id: task.id, error: labels.unavailable });
          continue;
        }
        if (findGroup(group.id)?.workspacePath !== group.workspacePath) continue;
        // 已暂停的断点保留优先权，避免后续计划改变待续作的项目。
        const paused = queueRef.current.tasks.filter((other) => other.id !== task.id && other.started && (
          other.status === 'paused' || (other.status === 'failed' && other.checkpoint?.totalWaves)
        ));
        const blocked = (await Promise.all(paused.map(async (other) =>
          workspacesOverlap(workspace, await resolveWorkspace(other.workspace))
        ))).some(Boolean);
        if (blocked) continue;
        const run = startRun(group.id, workspace);
        if (run) {
          void runProjectTask(task, group, run).catch((error) => setQueueError(String(error)));
        }
      }
    } catch (error) {
      setQueueError(String(error));
    } finally {
      schedulerBusy.current = false;
    }
  };

  const handleSend = async (rawText: string, attachments: string[], replyTo?: ChatMessage | null) => {
    if (!activeMembers.length) return;
    const groupId = activeGroup.id;
    const effective = rawText.trim() || `请查看我发送的 ${attachments.length} 个附件。`;
    const snippet = replyTo ? replyTo.content.replace(/\n/g, ' ').slice(0, 60) : null;
    const existingRun = activeRuns.current.get(groupId);
    const interrupt = existingRun && !existingRun.task && data.settings.interjectMode === 'interrupt';
    if (interrupt) {
      existingRun.pauseRequested = true;
      existingRun.approvePlan?.(false);
      queuedTurnsRef.current = queuedTurnsRef.current.filter((turn) => turn.groupId !== groupId);
    }
    appendMessage(groupId, {
      id: crypto.randomUUID(), groupId, senderType: 'user', senderId: 'user',
      senderName: data.settings.userName || '用户', content: effective, attachmentPaths: attachments,
      replyToSender: replyTo?.senderName || null, replyToSnippet: snippet, timestamp: new Date().toISOString(),
    });
    playSkinSound(data.settings.bgTheme, 'send', data.settings.soundEnabled);
    queuedTurnsRef.current.push({ effective, groupId, replyTo, snippet });
    await refreshQueue.current();
  };

  const handleStopAll = () => {
    for (const run of activeRuns.current.values()) {
      run.cancelled = true;
      run.approvePlan?.(false);
    }
    queuedTurnsRef.current = [];
    void updateQueue('pauseAll').catch((error) => setQueueError(String(error)));
    void window.teaparty.cancelAllAgents();
    setPendingApprovals([]);
    setPendingQuestions([]);
  };

  const activeTasks = data.tasksByGroup[activeGroup.id] || [];
  const lang = data.settings.language || 'zh-CN';
  const density = data.settings.layoutDensity || 'standard';
  const bgThemeClass = `bg-theme-${data.settings.bgTheme || 'aurora'}`;
  const defaultSidebarW = density === 'compact' ? 220 : density === 'spacious' ? 272 : 244;
  const defaultRightW = density === 'compact' ? 288 : density === 'spacious' ? 348 : 318;
  const effectiveRightW = previewFilePath
    ? previewExpanded
      ? Math.max(560, Math.round(window.innerWidth * 0.7))
      : Math.min(previewPanelWidth, Math.max(420, Math.round(window.innerWidth * 0.78)))
    : Math.min(rightPanelWidth, Math.max(300, Math.round(window.innerWidth * 0.5)));

  const startPaneResize = (side: 'left' | 'right', e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const initW = side === 'left' ? sidebarWidth : previewFilePath ? effectiveRightW : rightPanelWidth;
    if (side === 'right' && previewFilePath && previewExpanded) {
      setPreviewExpanded(false);
    }
    setResizingPane(side);
    const onMove = (mv: MouseEvent) => {
      const dx = mv.clientX - startX;
      if (side === 'left') {
        const next = Math.max(190, Math.min(420, Math.round(initW + dx)));
        setSidebarWidth(next);
        localStorage.setItem('yijie_sidebar_w', String(next));
      } else if (previewFilePath) {
        const maxW = Math.max(480, Math.round(window.innerWidth * 0.78));
        const next = Math.max(380, Math.min(maxW, Math.round(initW - dx)));
        setPreviewPanelWidth(next);
        localStorage.setItem('yijie_preview_w', String(next));
      } else {
        const maxW = Math.max(360, Math.round(window.innerWidth * 0.5));
        const next = Math.max(260, Math.min(maxW, Math.round(initW - dx)));
        setRightPanelWidth(next);
        localStorage.setItem('yijie_right_w', String(next));
      }
    };
    const onUp = () => {
      setResizingPane(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      data-theme={data.settings.bgTheme || 'aurora'}
      style={{ backgroundColor: 'var(--root-base)' }}
      className="w-full h-full relative overflow-hidden"
    >
      {customBgUrl ? (
        <>
          <img src={customBgUrl} alt="bg" className="absolute inset-0 w-full h-full object-cover" />
          <div
            style={{
              background:
                data.settings.bgTheme === 'daylight'
                  ? `rgba(240, 246, 255, ${data.settings.glassOpacity ?? 0.58})`
                  : `rgba(6, 10, 22, ${data.settings.glassOpacity ?? 0.65})`,
            }}
            className="absolute inset-0"
          />
        </>
      ) : (
        <div className={`absolute inset-0 ${bgThemeClass}`} />
      )}
      {data.settings.ambientMotion !== false && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="liquid-orb-1 absolute -top-24 -left-24 w-[460px] h-[460px] rounded-full blur-3xl opacity-85" />
          <div className="liquid-orb-2 absolute top-1/4 -right-28 w-[420px] h-[420px] rounded-full blur-3xl opacity-80" />
          <div className="liquid-orb-3 absolute -bottom-28 left-1/3 w-[440px] h-[440px] rounded-full blur-3xl opacity-75" />
        </div>
      )}
      {data.settings.showTechGrid !== false && (
        <div className="absolute inset-0 tech-grid pointer-events-none" />
      )}
      <div className="relative z-10 w-full h-full p-3 flex flex-col gap-2.5">
        {/* 顶部悬浮能量标题栏 */}
        <header className="liquid-glass rounded-2xl px-3.5 py-2 flex items-center gap-3 drag-region">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-cyan-400 to-violet-500 flex items-center justify-center shadow-lg shadow-cyan-500/30">
              <Sparkles size={16} className="text-slate-950" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wider leading-tight">{tr(lang, 'appName')}</div>
              <div className="text-[8.5px] tracking-[0.18em] text-cyan-300">{tr(lang, 'subtitle')}</div>
            </div>
          </div>

          {updateBanner?.hasUpdate && (
            <button
              onClick={() => updateBanner.releaseUrl && window.teaparty.openPath(updateBanner.releaseUrl)}
              className="no-drag px-2.5 py-1 rounded-full bg-emerald-400/20 border border-emerald-400/60 text-emerald-200 text-[11px] font-bold animate-pulse cursor-pointer shrink-0"
            >
              🎉 {tr(lang, 'newVersionFound')} v{updateBanner.latestVersion}
            </button>
          )}

          <div
            title={`${MODE_META[activeGroup.collaborationMode].desc}（右键左侧群组切换模式）`}
            className="no-drag flex items-center gap-2 px-3 py-1 rounded-xl bg-cyan-400/12 border border-cyan-400/35 text-xs font-semibold shrink-0"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
            <span>
              {activeGroup.name} · {trMode(lang, activeGroup.collaborationMode)}
            </span>
          </div>

          <button
            onClick={() =>
              updateGroupById(activeGroup.id, (g) => ({ ...g, goldfishReview: !g.goldfishReview }))
            }
            title={tr(lang, 'goldfishTip')}
            className={`no-drag flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-semibold border cursor-pointer shrink-0 transition ${
              activeGroup.goldfishReview
                ? 'bg-amber-400/20 border-amber-400/60 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.22)]'
                : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/25 hover:text-slate-200'
            }`}
          >
            <span>🐠</span>
            <span>{activeGroup.goldfishReview ? tr(lang, 'goldfishOn') : tr(lang, 'goldfishOff')}</span>
          </button>

          <button
            disabled={isOrchestrating}
            onClick={async () => {
              const dir = await window.teaparty.pickDirectory();
              if (dir && !activeRuns.current.has(activeGroup.id)) updateGroupById(activeGroup.id, (g) => ({ ...g, workspacePath: dir }));
            }}
            className="no-drag flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 hover:border-cyan-400/40 text-xs text-slate-300 cursor-pointer"
          >
            <FolderOpen size={14} className="text-emerald-400 shrink-0" />
            <span className="truncate">{activeGroup.workspacePath || tr(lang, 'bindWorkspace')}</span>
          </button>

          <button
            onClick={() => { setQueueError(''); setShowProjectQueue(true); void refreshQueue.current(); }}
            className="no-drag flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-cyan-400/15 border border-cyan-400/40 text-[11px] font-semibold text-cyan-100 cursor-pointer shrink-0"
          >
            <ListTodo size={14} />
            {queueText(lang).title}
            {queue.tasks.some((task) => task.runId) && <span className="tabular-nums">{queue.tasks.filter((task) => task.runId).length}</span>}
          </button>

          {activeGroup.workspacePath && (
            <button
              onClick={() => setShowProjectMemory(true)}
              title={tr(lang, 'memoryBtnTip')}
              className="no-drag flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-500/15 border border-violet-400/35 hover:bg-violet-500/25 text-[11px] text-violet-200 cursor-pointer shrink-0"
            >
              <span>{tr(lang, 'memoryBtn')}</span>
            </button>
          )}

          {activeGroup.workspacePath && (
            <button
              onClick={() => setShowGitDiff(true)}
              title={tr(lang, 'diffBtnTip')}
              className="no-drag flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 hover:bg-emerald-500/25 text-[11px] text-emerald-200 cursor-pointer shrink-0"
            >
              <span>{tr(lang, 'diffBtn')}</span>
            </button>
          )}

          {resumableDag && resumableDag.groupId === activeGroup.id && !isOrchestrating && (
            <div className="no-drag flex items-center gap-1 px-2 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/50 text-[11px] text-cyan-100 shrink-0">
              <button
                onClick={() => {
                  void runExclusive(activeGroup, () => runOrchestration('', activeGroup, activeMembers, null, null, resumableDag));
                }}
                title={
                  resumableDag.phase === 'verifying'
                    ? '上次 DAG 任务全部波次已完工，点击直接恢复「自动验收与交付」阶段'
                    : `上次 DAG 任务已完成 ${resumableDag.completedWaveCount}/${resumableDag.totalWaves} 波，点击程序级直接从第 ${resumableDag.completedWaveCount + 1} 波续作`
                }
                className="hover:text-white font-medium cursor-pointer"
              >
                {resumableDag.phase === 'verifying'
                  ? '🔁 恢复验收'
                  : `🔁 断点续作 (${resumableDag.completedWaveCount}/${resumableDag.totalWaves})`}
              </button>
              <button
                onClick={async () => {
                  await window.teaparty.clearDagRunState?.(resumableDag.workspacePath);
                  setResumableDag(null);
                }}
                title="忽略并清除此断点"
                className="ml-0.5 text-cyan-300/70 hover:text-white cursor-pointer"
              >
                ×
              </button>
            </div>
          )}

          {activeGroup.workspacePath && lastRollbackSnapshot && lastRollbackSnapshot.groupId === activeGroup.id && (
            <SnapshotHistoryMenu
              workspacePath={activeGroup.workspacePath}
              latestSummary={lastRollbackSnapshot.summary}
              rollingBack={rollingBack}
              lang={lang}
              onRollbackTo={async (snap) => {
                setRollingBack(true);
                try {
                  const res = await window.teaparty.rollbackWorkspace(activeGroup.workspacePath, snap);
                  appendMessage(activeGroup.id, {
                    id: crypto.randomUUID(),
                    groupId: activeGroup.id,
                    senderType: 'system',
                    senderId: 'system',
                    senderName: '茶话会中枢',
                    content: res?.ok ? `↩️ ${res.message}` : `❌ 回滚失败：${res?.error || '未知错误'}`,
                    timestamp: new Date().toISOString(),
                  });
                } finally {
                  setRollingBack(false);
                }
              }}
            />
          )}

          <div className="no-drag flex items-center gap-1 shrink-0">
            <button
              onClick={() => setShowRightPanel((v) => !v)}
              title="展开/收起右侧控制舱"
              className="p-1.5 rounded-lg text-cyan-300 hover:bg-white/10 cursor-pointer"
            >
              <PanelRight size={16} />
            </button>
            <button
              onClick={() => window.teaparty.minimize()}
              className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <Minus size={15} />
            </button>
            <button
              onClick={() => window.teaparty.toggleMaximize()}
              className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <Square size={13} />
            </button>
            <button
              onClick={() => setShowCloseChoice(true)}
              className="p-1.5 rounded-lg text-slate-300 hover:bg-rose-500/80 hover:text-white cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        </header>

        {/* 三栏主体（支持鼠标自由拖拽调整宽度） */}
        <div className={`flex-1 flex gap-1 min-h-0 ${resizingPane ? 'select-none' : ''}`}>
          {/* 左栏：星轨群组导航（轻透退后景深） */}
          <aside
            style={{ width: `${sidebarWidth}px` }}
            className="liquid-glass-sidebar rounded-2xl p-3 flex flex-col gap-3 shrink-0"
          >
            <button
              onClick={() => setShowCreateGroup(true)}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-cyan-400/15 border border-cyan-400/45 text-cyan-300 font-bold text-xs hover:bg-cyan-400/25 cursor-pointer transition"
            >
              <PlusCircle size={16} /> {tr(lang, 'newGroup')}
            </button>

            <div className="text-[11px] tracking-widest text-slate-500 px-1">{tr(lang, 'groupChannelTip')}</div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
              {data.groups.map((g) => {
                const sel = g.id === activeGroup.id;
                const gMembers = g.memberAgentIds.map((id) => agentsMap[id]).filter(Boolean);
                return (
                  <div
                    key={g.id}
                    onClick={() => {
                      setActiveGroupId(g.id);
                      playSkinSound(data.settings.bgTheme, 'click', data.settings.soundEnabled);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setGroupMenu({ x: e.clientX, y: e.clientY, group: g });
                    }}
                    className={`p-2.5 rounded-xl border cursor-pointer transition ${
                      sel
                        ? 'bg-gradient-to-r from-cyan-400/20 to-violet-500/15 border-cyan-400/60'
                        : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <span className="min-w-0 truncate">{g.name}</span>
                      {runningGroups.includes(g.id) && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" title={queueText(lang).running} />}
                      {pendingApprovals.some((approval) => approval.groupId === g.id) && <span className="text-amber-300">⚠</span>}
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <div className="flex -space-x-1.5">
                        {gMembers.slice(0, 4).map((m) => (
                          <LocalAvatar key={m.id} agent={m} size={22} />
                        ))}
                      </div>
                      <span className="text-[10.5px] text-slate-400">{trMode(lang, g.collaborationMode)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-white/10 flex gap-2">
              <button
                onClick={() => setEditingAgent('new')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border border-violet-400/40 text-violet-300 text-xs hover:bg-violet-400/15 cursor-pointer"
              >
                <Sparkles size={14} /> {tr(lang, 'summonAi')}
              </button>
              <button
                onClick={() => setShowSettings(true)}
                className="p-2 rounded-xl border border-cyan-400/35 text-cyan-300 hover:bg-cyan-400/15 cursor-pointer"
              >
                <Settings size={16} />
              </button>
            </div>
          </aside>

          {/* 左/中可拖拽分割条（双击还原默认宽度） */}
          <div
            onMouseDown={(e) => startPaneResize('left', e)}
            onDoubleClick={() => {
              setSidebarWidth(defaultSidebarW);
              localStorage.setItem('yijie_sidebar_w', String(defaultSidebarW));
            }}
            title="左右拖拽调整左侧栏宽度（双击恢复默认）"
            className={`w-1.5 shrink-0 cursor-col-resize rounded-full transition-colors my-2 ${
              resizingPane === 'left' ? 'bg-cyan-400/70' : 'hover:bg-cyan-400/45 bg-transparent'
            }`}
          />

          {/* 中栏：作战对话画布 */}
          <ChatView
            group={activeGroup}
            members={activeMembers}
            agentsMap={agentsMap}
            messages={data.messagesByGroup[activeGroup.id] || []}
            language={lang}
            layoutDensity={density}
            isOrchestrating={isOrchestrating}
            pendingApprovals={pendingApprovals.filter((approval) => approval.groupId === activeGroup.id)}
            onSend={handleSend}
            onStopAll={handleStopAll}
            onInviteClick={() => setShowInvite(true)}
            onClearMessages={() =>
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      messagesByGroup: {
                        ...prev.messagesByGroup,
                        [activeGroup.id]: [
                          {
                            id: crypto.randomUUID(),
                            groupId: activeGroup.id,
                            senderType: 'system',
                            senderId: 'system',
                            senderName: '茶话会中枢',
                            content: '🧹 已清空本群对话记录。',
                            timestamp: new Date().toISOString(),
                          },
                        ],
                      },
                      tasksByGroup: { ...prev.tasksByGroup, [activeGroup.id]: [] },
                    }
                  : prev
              )
            }
            onEditAgent={(a) => setEditingAgent(a)}
            onKickMember={(agentId) =>
              updateGroupById(activeGroup.id, (g) => {
                if (g.memberAgentIds.length <= 1) return g;
                const mem = g.memberAgentIds.filter((id) => id !== agentId);
                return {
                  ...g,
                  memberAgentIds: mem,
                  leaderAgentId: mem.includes(g.leaderAgentId) ? g.leaderAgentId : mem[0],
                };
              })
            }
            onSetLeader={(agentId) =>
              updateGroupById(activeGroup.id, (g) => ({ ...g, leaderAgentId: agentId }))
            }
            onResolveApproval={(id, approved) => {
              window.teaparty.resolveToolApproval(id, approved);
              setPendingApprovals((prev) => prev.filter((p) => p.id !== id));
            }}
            onRecall={(msg) => {
              setData((prev) => {
                if (!prev) return prev;
                const list = (prev.messagesByGroup[activeGroup.id] || []).map((m) =>
                  m.id === msg.id
                    ? {
                        id: crypto.randomUUID(),
                        groupId: activeGroup.id,
                        senderType: 'system' as const,
                        senderId: 'system',
                        senderName: '茶话会中枢',
                        content: `⏪ **${msg.senderName}** 撤回了一条消息`,
                        timestamp: new Date().toISOString(),
                      }
                    : m
                );
                return { ...prev, messagesByGroup: { ...prev.messagesByGroup, [activeGroup.id]: list } };
              });
              return msg.content;
            }}
            onDeleteMsg={(msgId) =>
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      messagesByGroup: {
                        ...prev.messagesByGroup,
                        [activeGroup.id]: (prev.messagesByGroup[activeGroup.id] || []).filter((m) => m.id !== msgId),
                      },
                    }
                  : prev
              )
            }
            onRegenerate={async (msgId) => {
              const target = (data.messagesByGroup[activeGroup.id] || []).find((m) => m.id === msgId);
              if (!target) return;
              const ag = agentsMap[target.senderId];
              if (!ag) return;
              await runExclusive(activeGroup, async () => {
                setData((prev) => prev && ({
                  ...prev,
                  messagesByGroup: {
                    ...prev.messagesByGroup,
                    [activeGroup.id]: (prev.messagesByGroup[activeGroup.id] || []).filter((m) => m.id !== msgId),
                  },
                }));
                const uName = data.settings.userName || '用户';
                await invokeSingleAgent(ag, activeGroup, `${uName}请求你重新生成刚才的回复，请给出更优质的回答。`);
              });
            }}
            onPreviewFile={(fp) => {
              setPreviewFilePath(fp);
              setShowRightPanel(true);
            }}
            onCompactMemory={() => compactGroupMemory(activeGroup.id, false)}
            onExportMarkdown={() => exportGroupMarkdown(activeGroup)}
            onToggleGoldfish={() =>
              updateGroupById(activeGroup.id, (g) => ({ ...g, goldfishReview: !g.goldfishReview }))
            }
            onViewProfile={(a) => setViewingProfileAgent(a)}
          />

          {/* 右栏：万能内置文件预览舱（HTML / 图片 / 代码文本 / 脚本）OR 战术协作控制舱 */}
          {showRightPanel && (
            <>
              {/* 中/右可拖拽分割条（双击还原默认宽度） */}
              <div
                onMouseDown={(e) => startPaneResize('right', e)}
                onDoubleClick={() => {
                  if (previewFilePath) {
                    setPreviewExpanded(false);
                    setPreviewPanelWidth(620);
                    localStorage.setItem('yijie_preview_w', '620');
                  } else {
                    setRightPanelWidth(defaultRightW);
                    localStorage.setItem('yijie_right_w', String(defaultRightW));
                  }
                }}
                title="左右拖拽调整右侧预览/控制舱宽度（双击恢复默认）"
                className={`w-1.5 shrink-0 cursor-col-resize rounded-full transition-colors my-2 ${
                  resizingPane === 'right' ? 'bg-cyan-400/70' : 'hover:bg-cyan-400/45 bg-transparent'
                }`}
              />
              <aside
                style={{ width: `${effectiveRightW}px` }}
                className="flex flex-col gap-2.5 shrink-0"
              >
                {previewFilePath ? (
                  <FilePreviewPane
                    filePath={previewFilePath}
                    titleLabel={tr(lang, 'livePreviewTitle')}
                    lang={lang}
                    isExpanded={previewExpanded}
                    isResizing={resizingPane !== null}
                    onToggleExpand={() => setPreviewExpanded((v) => !v)}
                    onSendRuntimeErrors={(fp, errs) => {
                      handleSend(
                        `我在内置预览舱运行 \`${fp}\` 时捕获到以下 ${errs.length} 条运行报错，请立即排查并修复：\n\`\`\`\n${errs.join('\n')}\n\`\`\``,
                        []
                      );
                    }}
                    onClose={() => {
                      setPreviewExpanded(false);
                      setPreviewFilePath(null);
                    }}
                  />
                ) : (
                <>
                  {/* 上：战术分工看板 */}
                  <div className="liquid-glass-sidebar rounded-2xl p-3.5 h-[36%] flex flex-col">
                    <div className="flex items-center justify-between pb-2 border-b border-white/10">
                      <div className="flex items-center gap-2 text-xs font-bold">
                        <Network size={15} className="text-violet-400" />
                        <span>{tr(lang, 'taskBoard')}</span>
                      </div>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300">
                        {activeTasks.length} {tr(lang, 'itemsCount')}
                      </span>
                    </div>
                    <div className="flex-1 overflow-y-auto pt-2 space-y-2">
                      {activeTasks.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 leading-relaxed whitespace-pre-line">
                          {tr(lang, 'taskEmpty')}
                        </div>
                      ) : (
                        activeTasks.map((t) => (
                          <div key={t.id} className="p-2.5 rounded-xl bg-black/30 border border-white/10 space-y-1">
                            <div className="flex items-center justify-between gap-1.5 text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {t.dagId && (
                                  <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-[10px] shrink-0">
                                    {t.dagId}
                                  </span>
                                )}
                                <span className="font-bold text-cyan-300 truncate">{t.assigneeName}</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {t.wave && t.wave > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px]">
                                    W{t.wave}
                                  </span>
                                )}
                                <span className="text-slate-400">{t.status}</span>
                              </div>
                            </div>
                            <div className="text-xs text-slate-200">{t.title}</div>
                            {t.dependsOn && t.dependsOn.length > 0 && (
                              <div className="text-[10px] text-amber-300/90 font-mono">
                                ↳ 依赖：{t.dependsOn.join(', ')}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* 下：智能体核心控制舱 */}
                  <div className="liquid-glass-sidebar rounded-2xl p-3.5 flex-1 flex flex-col min-h-0">
                    <div className="flex items-center justify-between pb-2 border-b border-white/10">
                      <div className="flex items-center gap-2 text-xs font-bold">
                        <Cpu size={15} className="text-cyan-400" />
                        <span>{tr(lang, 'agentControl')}</span>
                      </div>
                      <button
                        onClick={() => setEditingAgent('new')}
                        className="text-cyan-300 hover:text-white cursor-pointer"
                      >
                        <PlusCircle size={16} />
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto pt-2.5 space-y-2.5 pr-0.5">
                      {data.agents.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center px-3 py-6 gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-cyan-400/15 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
                            <Sparkles size={20} />
                          </div>
                          <div className="text-xs font-bold text-slate-200">控制舱暂无 AI 伙伴</div>
                          <div className="text-[11px] text-slate-400 leading-relaxed">
                            先去「账号与引擎」一键登录官方会员，或直接召唤第一位 AI 开始聊天！
                          </div>
                          <div className="flex flex-col w-full gap-1.5">
                            <button
                              onClick={() => setEditingAgent('new')}
                              className="w-full py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-violet-500 text-slate-950 font-bold text-xs cursor-pointer hover:opacity-90"
                            >
                              ✨ 召唤第一位 AI
                            </button>
                            <button
                              onClick={() => setShowOnboarding(true)}
                              className="w-full py-1.5 rounded-xl bg-white/5 border border-white/15 text-slate-300 text-[11px] hover:bg-white/10 cursor-pointer"
                            >
                              📖 查看新手引导教程
                            </button>
                          </div>
                        </div>
                      ) : data.agents.map((a) => {
                        const c = argbToHex(a.accentColorValue);
                        const inActiveGroup = activeGroup.memberAgentIds.includes(a.id);
                        const isLeader = inActiveGroup && activeGroup.leaderAgentId === a.id;
                        const modelList = Array.from(
                          new Set([a.modelName, ...(a.modelPresets || []), ...ENGINE_META[a.engineType].models])
                        );
                        return (
                          <div
                            key={a.id}
                            style={{ borderColor: `${c}${a.isBusy ? 'aa' : inActiveGroup ? '44' : '22'}` }}
                            className="p-2.5 rounded-xl bg-black/30 border space-y-2"
                          >
                            <div className="flex items-center gap-2.5">
                              <LocalAvatar agent={a} size={32} />
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 font-bold text-xs truncate">
                                  <span className="truncate">{a.name}</span>
                                  {isLeader && <Star size={12} className="text-amber-400 fill-amber-400 shrink-0" />}
                                  <span
                                    style={
                                      a.isBusy
                                        ? { background: '#10f5a0', boxShadow: '0 0 6px #10f5a0' }
                                        : { background: '#64748b' }
                                    }
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${a.isBusy ? 'animate-pulse' : 'opacity-70'}`}
                                  />
                                </div>
                                <div className="text-[10.5px] text-slate-400 truncate">
                                  {ENGINE_META[a.engineType].shortTag} · {a.isBusy ? (a.statusText || tr(lang, 'statusWorking')) : tr(lang, 'statusIdle')}
                                </div>
                              </div>
                              <button
                                onClick={() => setEditingAgent(a)}
                                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                              >
                                <SlidersHorizontal size={14} />
                              </button>
                            </div>

                            <select
                              value={a.modelName}
                              onChange={(e) =>
                                setData((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        agents: prev.agents.map((x) =>
                                          x.id === a.id ? { ...x, modelName: e.target.value } : x
                                        ),
                                      }
                                    : prev
                                )
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0c1428] border border-white/15 text-[11.5px] outline-none"
                            >
                              {modelList.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>

                            <div className="grid grid-cols-5 gap-1">
                              {THINKING_OPTIONS.map((opt) => {
                                const sel = a.thinkingStrength === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    onClick={() => {
                                      playThinkingSound(data.settings.bgTheme, opt.value, data.settings.soundEnabled);
                                      setData((prev) =>
                                        prev
                                          ? {
                                              ...prev,
                                              agents: prev.agents.map((x) =>
                                                x.id === a.id ? { ...x, thinkingStrength: opt.value } : x
                                              ),
                                            }
                                          : prev
                                      );
                                    }}
                                    style={sel ? { borderColor: c, background: `${c}35` } : undefined}
                                    className={`py-1 rounded-lg text-[10.5px] border cursor-pointer transition ${
                                      sel ? 'text-white font-bold' : 'bg-white/5 border-transparent text-slate-400'
                                    }`}
                                  >
                                    {trThink(lang, opt.value)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </aside>
            </>
          )}
        </div>
      </div>

      {/* 左侧群组右键菜单（独立切换 4 种模式 + 重命名 + 邀请 + 删除） */}
      {groupMenu && (
        <div
          style={{ left: groupMenu.x, top: Math.min(groupMenu.y, window.innerHeight - 310) }}
          className="fixed z-50 liquid-glass rounded-xl p-1.5 w-48 text-xs space-y-0.5"
        >
          <div className="px-2.5 py-1 text-[10.5px] font-bold text-slate-400">{tr(lang, 'switchModeHeader')}</div>
          {(Object.keys(MODE_META) as CollaborationMode[]).map((m) => {
            const on = groupMenu.group.collaborationMode === m;
            return (
              <button
                key={m}
                onClick={() => updateGroupById(groupMenu.group.id, (g) => ({ ...g, collaborationMode: m }))}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer ${
                  on ? 'text-cyan-300 font-bold' : 'text-slate-200'
                }`}
              >
                {on ? <CheckCircle2 size={14} /> : <Circle size={14} className="text-slate-500" />}
                <span>{trMode(lang, m)}</span>
              </button>
            );
          })}
          <div className="my-1 border-t border-white/10" />
          <button
            onClick={() => {
              setRenameTarget(groupMenu.group);
              setRenameText(groupMenu.group.name);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <Edit3 size={14} className="text-cyan-300" /> {tr(lang, 'renameGroup')}
          </button>
          <button
            onClick={() => {
              setActiveGroupId(groupMenu.group.id);
              setShowInvite(true);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <UserPlus size={14} className="text-violet-300" /> {tr(lang, 'manageMembers')}
          </button>
          <div className="my-1 border-t border-white/10" />
          <button
            disabled={data.groups.length <= 1 || runningGroups.includes(groupMenu.group.id)}
            onClick={() => {
              if (data.groups.length <= 1 || activeRuns.current.has(groupMenu.group.id)) return;
              const nextGroups = data.groups.filter((x) => x.id !== groupMenu.group.id);
              setData((prev) => {
                if (!prev) return prev;
                const msgs = { ...prev.messagesByGroup };
                delete msgs[groupMenu.group.id];
                const tasks = { ...prev.tasksByGroup };
                delete tasks[groupMenu.group.id];
                return { ...prev, groups: nextGroups, messagesByGroup: msgs, tasksByGroup: tasks };
              });
              if (activeGroupId === groupMenu.group.id) setActiveGroupId(nextGroups[0].id);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400 disabled:text-slate-500 cursor-pointer"
          >
            <Trash2 size={14} /> {data.groups.length > 1 ? '删除群组' : '删除（至少保留1个）'}
          </button>
        </div>
      )}

      {/* 重命名弹窗 */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="liquid-glass rounded-2xl w-96 p-5 space-y-4">
            <div className="font-bold text-sm">重命名群组</div>
            <input
              autoFocus
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && renameText.trim()) {
                  updateGroupById(renameTarget.id, (g) => ({ ...g, name: renameText.trim() }));
                  setRenameTarget(null);
                }
              }}
              className="w-full px-3 py-2 rounded-xl bg-black/35 border border-cyan-400/40 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setRenameTarget(null)} className="px-3 py-1.5 text-xs text-slate-300 cursor-pointer">
                取消
              </button>
              <button
                onClick={() => {
                  if (renameText.trim()) updateGroupById(renameTarget.id, (g) => ({ ...g, name: renameText.trim() }));
                  setRenameTarget(null);
                }}
                className="px-4 py-1.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 各类弹窗 */}
      {showProjectQueue && (
        <ProjectQueueModal
          lang={lang}
          groups={data.groups}
          activeGroupId={activeGroup.id}
          tasks={queue.tasks}
          error={queueError}
          onClose={() => setShowProjectQueue(false)}
          onOpenGroup={(groupId) => { setActiveGroupId(groupId); setShowProjectQueue(false); }}
          onChange={async (action, input) => {
            setQueueError('');
            if (action === 'create' && !await window.teaparty.saveState(dataRef.current!)) {
              throw new Error(queueText(lang).saveFailed);
            }
            const result = await updateQueue(action, input);
            if (action === 'pause' && result.task?.status === 'pausing') {
              const run = activeRuns.current.get(result.task.groupId);
              if (run?.task?.id === result.task.id) {
                run.pauseRequested = true;
                run.approvePlan?.(false);
              }
            }
            void refreshQueue.current();
            return result;
          }}
        />
      )}
      {editingAgent && (
        <AgentEditorModal
          existing={editingAgent === 'new' ? null : editingAgent}
          settings={data.settings}
          bgTheme={data.settings.bgTheme}
          soundEnabled={data.settings.soundEnabled}
          onClose={() => setEditingAgent(null)}
          onSave={(profile) => {
            setData((prev) => {
              if (!prev) return prev;
              const exists = prev.agents.some((a) => a.id === profile.id);
              const agents = exists
                ? prev.agents.map((a) => (a.id === profile.id ? profile : a))
                : [...prev.agents, profile];
              const groups = exists
                ? prev.groups
                : prev.groups.map((g) =>
                    g.id === activeGroup.id
                      ? {
                          ...g,
                          memberAgentIds: [...g.memberAgentIds, profile.id],
                          leaderAgentId: g.leaderAgentId || profile.id,
                        }
                      : g
                  );
              return { ...prev, agents, groups };
            });
          }}
          onDelete={(id) => {
            setData((prev) => {
              if (!prev) return prev;
              const agents = prev.agents.filter((a) => a.id !== id);
              const groups = prev.groups.map((g) => {
                const mem = g.memberAgentIds.filter((x) => x !== id);
                return {
                  ...g,
                  memberAgentIds: mem,
                  leaderAgentId: mem.includes(g.leaderAgentId) ? g.leaderAgentId : mem[0] || '',
                };
              });
              return { ...prev, agents, groups };
            });
          }}
        />
      )}

      {showCreateGroup && (
        <CreateGroupModal
          agents={data.agents}
          onClose={() => setShowCreateGroup(false)}
          onCreate={({ name, description, workspacePath, memberIds, mode }) => {
            const id = `group-${crypto.randomUUID().slice(0, 8)}`;
            const g: ChatGroup = {
              id,
              name,
              description,
              workspacePath,
              collaborationMode: mode,
              leaderAgentId: memberIds[0] || data.agents[0].id,
              memberAgentIds: memberIds,
              maxAutoTurns: 6,
              createdAt: new Date().toISOString(),
            };
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    groups: [...prev.groups, g],
                    messagesByGroup: {
                      ...prev.messagesByGroup,
                      [id]: [
                        {
                          id: crypto.randomUUID(),
                          groupId: id,
                          senderType: 'system',
                          senderId: 'system',
                          senderName: '茶话会中枢',
                          content: `✨ 群组 **${name}** 已建立，已邀请 ${memberIds.length} 位智能体入座。`,
                          timestamp: new Date().toISOString(),
                        },
                      ],
                    },
                    tasksByGroup: { ...prev.tasksByGroup, [id]: [] },
                  }
                : prev
            );
            setActiveGroupId(id);
          }}
        />
      )}

      {showInvite && (
        <InviteMembersModal
          group={activeGroup}
          agents={data.agents}
          onClose={() => setShowInvite(false)}
          onToggleMember={(id) =>
            updateGroupById(activeGroup.id, (g) => {
              const has = g.memberAgentIds.includes(id);
              const mem = has
                ? g.memberAgentIds.length > 1
                  ? g.memberAgentIds.filter((x) => x !== id)
                  : g.memberAgentIds
                : [...g.memberAgentIds, id];
              return {
                ...g,
                memberAgentIds: mem,
                leaderAgentId: mem.includes(g.leaderAgentId) ? g.leaderAgentId : mem[0],
              };
            })
          }
          onSetLeader={(id) => updateGroupById(activeGroup.id, (g) => ({ ...g, leaderAgentId: id }))}
          onNewAgent={() => setEditingAgent('new')}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={data.settings}
          initialTab={settingsInitTab}
          onOpenOnboarding={() => setShowOnboarding(true)}
          onClose={() => {
            setShowSettings(false);
            setSettingsInitTab('general');
          }}
          onSave={(next) => setData((prev) => (prev ? { ...prev, settings: next } : prev))}
        />
      )}

      {viewingProfileAgent && (
        <AgentProfileModal
          agent={agentsMap[viewingProfileAgent.id] || viewingProfileAgent}
          settings={data.settings}
          language={lang}
          onClose={() => setViewingProfileAgent(null)}
          onEdit={() => setEditingAgent(agentsMap[viewingProfileAgent.id] || viewingProfileAgent)}
        />
      )}

      {showOnboarding && (
        <OnboardingModal
          onClose={() => {
            setShowOnboarding(false);
            setData((prev) => (prev ? { ...prev, settings: { ...prev.settings, onboardingDone: true } } : prev));
          }}
          onOpenAccounts={() => {
            setSettingsInitTab('accounts');
            setShowSettings(true);
          }}
          onSummonFirstAi={() => setEditingAgent('new')}
        />
      )}

      {showProjectMemory && activeGroup.workspacePath && (
        <ProjectMemoryModal
          workspacePath={activeGroup.workspacePath}
          lang={lang}
          onClose={() => setShowProjectMemory(false)}
          onDistillMemory={async (currentMemory) => {
            const members = activeGroup.memberAgentIds
              .map((id) => agentsMap[id])
              .filter(Boolean);
            const helper =
              members.find((m) => m.id === activeGroup.leaderAgentId) ||
              members[0] ||
              data.agents[0];
            if (!helper) throw new Error('当前没有可用的 AI 成员来执行提炼');
            const recentMsgs = (data.messagesByGroup[activeGroup.id] || [])
              .filter((m) => m.senderType !== 'system' && m.content?.trim())
              .slice(-30)
              .map((m) => `[${m.senderName}]: ${m.content.replace(/```[\s\S]*?```/g, '[代码块]').slice(0, 500)}`)
              .join('\n');
            if (!recentMsgs.trim()) throw new Error('当前群聊尚无可供提炼的对话记录');
            const turnId = `distill-${crypto.randomUUID()}`;
            const res = await window.teaparty.runAgentTurn({
              turnId,
              agent: { ...helper, permissionPolicy: 'readOnly' },
              group: activeGroup,
              settings: data.settings,
              allMembers: members,
              history: [],
              goldfishReview: true,
              extraInstruction:
                `你是项目知识库整理专家。请将下方「现有项目记忆」与「近期群聊记录」进行语义融合与去重提炼，直接输出一份清晰、精炼的 Markdown 文档（不要输出多余客套话，不要调用工具）。\n` +
                `必须保留以下结构（可按需增减）：\n` +
                `# 项目背景与目标\n## 技术栈与核心目录\n## 关键架构决策与接口约定\n## 已踩坑点与避坑纪律\n## 当前进度与待办\n\n` +
                `【现有项目记忆】\n${currentMemory || '（暂无）'}\n\n【近期群聊记录】\n${recentMsgs}`,
            });
            return String(res || '').trim();
          }}
        />
      )}

      {showGitDiff && activeGroup.workspacePath && (
        <GitDiffModal
          workspacePath={activeGroup.workspacePath}
          baseSha={lastRollbackSnapshot?.groupId === activeGroup.id ? lastRollbackSnapshot.snapshot?.headSha : ''}
          lang={lang}
          onClose={() => setShowGitDiff(false)}
        />
      )}

      {pendingDagApproval && (
        <DagPlanApprovalModal
          key={pendingDagApproval.groupId}
          projectName={data.groups.find((group) => group.id === pendingDagApproval.groupId)?.name}
          waves={pendingDagApproval.waves}
          lang={lang}
          onApprove={() => pendingDagApproval.resolve(true)}
          onCancel={() => pendingDagApproval.resolve(false)}
        />
      )}

      {!pendingDagApproval && pendingQuestions.length > 0 && (
        <UserQuestionModal
          key={pendingQuestions[0].id}
          projectName={data.groups.find((group) => group.id === pendingQuestions[0].groupId)?.name}
          question={pendingQuestions[0]}
          lang={lang}
          onSubmit={(answer) => {
            const cur = pendingQuestions[0];
            window.teaparty.resolveUserQuestion?.(cur.id, answer, false);
            setPendingQuestions((prev) => prev.slice(1));
          }}
          onCancel={() => {
            const cur = pendingQuestions[0];
            window.teaparty.resolveUserQuestion?.(cur.id, '', true);
            setPendingQuestions((prev) => prev.slice(1));
          }}
        />
      )}

      {showCloseChoice && (
        <CloseChoiceModal
          onCancel={() => setShowCloseChoice(false)}
          onMinimize={() => {
            setShowCloseChoice(false);
            window.teaparty.minimize();
          }}
          onExit={() => {
            setShowCloseChoice(false);
            window.teaparty.closeApp();
          }}
        />
      )}

      {showUpdateModal && updateBanner?.hasUpdate && (
        <UpdateAvailableModal
          info={updateBanner}
          onLater={() => setShowUpdateModal(false)}
          onUpdate={() => {
            setShowUpdateModal(false);
            if (updateBanner.releaseUrl) window.teaparty.openPath(updateBanner.releaseUrl);
          }}
        />
      )}
    </div>
  );
}
