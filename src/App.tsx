import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  TaskCardItem,
  THINKING_OPTIONS,
  UpdateCheckResult,
} from './types';
import { tr, trMode, trThink } from './i18n';
import { playSkinSound, playThinkingSound } from './soundEngine';
import { ChatView } from './components/ChatView';
import {
  AgentEditorModal,
  CloseChoiceModal,
  CreateGroupModal,
  InviteMembersModal,
  LocalAvatar,
  SettingsModal,
  UpdateAvailableModal,
} from './components/Modals';

export default function App() {
  const [data, setData] = useState<AppStateData | null>(null);
  const [activeGroupId, setActiveGroupId] = useState('');
  const [isOrchestrating, setIsOrchestrating] = useState(false);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [previewFilePath, setPreviewFilePath] = useState<string | null>(null);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApproval[]>([]);

  // 弹窗状态
  const [editingAgent, setEditingAgent] = useState<AgentProfile | 'new' | null>(null);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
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
  const cancelledRef = useRef(false);
  const activeTurnMsgMap = useRef<Record<string, { groupId: string; msgId: string; agentId: string }>>({});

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
      const snap = loaded && loaded.agents?.length && loaded.groups?.length ? loaded : createSeedState();
      // 如果旧存档里还是默认占位仓库，自动同步为最新配置的开源仓库
      if (!snap.settings.githubRepo || snap.settings.githubRepo === 'yijie-teaparty/yijie-teaparty') {
        snap.settings.githubRepo = GITHUB_REPO;
      }
      setData(snap);
      setActiveGroupId(snap.groups[0].id);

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
        setPendingApprovals((prev) => [...prev, ev.approval]);
        return;
      }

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
              content: m.content || (cancelledRef.current ? '⏹️ 已手动中断本次生成。' : '（已完成操作）'),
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
        if (ev.type === 'done') {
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

  if (!data || !activeGroup) {
    return (
      <div className="w-full h-full aurora-bg flex items-center justify-center text-cyan-300 text-sm">
        正在唤醒异界茶话会...
      </div>
    );
  }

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
    const latestSnap = dataRef.current!;
    const latestAgent = latestSnap.agents.find((a) => a.id === agent.id) || agent;
    const members = group.memberAgentIds
      .map((id) => latestSnap.agents.find((a) => a.id === id))
      .filter(Boolean) as AgentProfile[];
    const history = (latestSnap.messagesByGroup[group.id] || []).slice();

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

    const reply = await window.teaparty.runAgentTurn({
      turnId,
      agent: latestAgent,
      group,
      groupMembers: members,
      history,
      extraDirective,
      settings: latestSnap.settings,
      goldfishReview,
    });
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
              content: m.content || reply || (cancelledRef.current ? '⏹️ 已手动中断本次生成。' : '（已完成操作）'),
            }
          : m
      );
      const nextAgents = prev.agents.map((a) =>
        a.id === latestAgent.id ? { ...a, isBusy: false, statusText: '待命中' } : a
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
    delete activeTurnMsgMap.current[turnId];
    return reply || '';
  };

  const handleSend = async (rawText: string, attachments: string[], replyTo?: ChatMessage | null) => {
    const text = rawText.trim();
    const effective = text || `请查看我发送的 ${attachments.length} 个附件。`;
    const group = activeGroup;
    const members = activeMembers;
    if (!members.length) return;

    const snippet = replyTo
      ? replyTo.content.replace(/\n/g, ' ').slice(0, 60)
      : null;

    const userName = data.settings.userName || '用户';
    appendMessage(group.id, {
      id: crypto.randomUUID(),
      groupId: group.id,
      senderType: 'user',
      senderId: 'user',
      senderName: userName,
      content: effective,
      attachmentPaths: attachments,
      replyToSender: replyTo?.senderName || null,
      replyToSnippet: snippet,
      timestamp: new Date().toISOString(),
    });
    playSkinSound(data.settings.bgTheme, 'send', data.settings.soundEnabled);

    cancelledRef.current = false;
    setIsOrchestrating(true);

    try {
      const replyHint = replyTo ? `（${userName}引用了 ${replyTo.senderName} 的发言：“${snippet}”）` : '';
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
        while (queue.length && !cancelledRef.current && hops < maxHops) {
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
          hops++;
          if (cancelledRef.current || hops >= maxHops) break;
          const nextHits = extractMentioned(
            reply,
            members.filter((m) => m.id !== ag.id)
          );
          for (const nm of nextHits) {
            if (!queue.some((q) => q.id === nm.id)) queue.push(nm);
          }
        }
      } else if (isNormal || group.collaborationMode === 'freeChat' || isAll) {
        const queue = [...members];
        let turns = 0;
        const maxTurns = isNormal ? members.length + 1 : members.length + 2;
        while (queue.length && !cancelledRef.current && turns < maxTurns) {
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
          turns++;
          if (cancelledRef.current || turns >= maxTurns) break;
          if (!isInitial || turns === members.length) {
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
        const leader = members.find((m) => m.id === group.leaderAgentId) || members[0];
        const teammates = members.filter((m) => m.id !== leader.id);
        const roster = teammates.map((t) => `- @${t.name}（${t.roleTitle}）`).join('\n');
        const autoRework = Boolean(data.settings.orchestrateAutoRework);
        const rawMaxRework = Number(data.settings.orchestrateMaxReworkRounds ?? 3);
        const unlimitedRework = Number.isFinite(rawMaxRework) && rawMaxRework === 0;
        const maxRework = Number.isFinite(rawMaxRework) && rawMaxRework > 0 ? Math.floor(rawMaxRework) : 3;

        const parseAssigned = (text: string) => {
          const list: { ag: AgentProfile; taskId: string; title: string }[] = [];
          const re = /\[TASK:@([^\]]+)\]\s*(.+)/g;
          for (const m of text.matchAll(re)) {
            const target = m[1].trim().toLowerCase();
            const title = m[2].trim();
            const mate = teammates.find(
              (t) => t.name.toLowerCase().includes(target) || target.includes(t.name.toLowerCase())
            );
            if (mate && title) {
              const tid = crypto.randomUUID();
              list.push({ ag: mate, taskId: tid, title });
              upsertTask(group.id, {
                id: tid,
                title,
                assigneeAgentId: mate.id,
                assigneeName: mate.name,
                status: 'todo',
              });
            }
          }
          if (!list.length) {
            for (const mate of extractMentioned(text, teammates)) {
              const tid = crypto.randomUUID();
              list.push({ ag: mate, taskId: tid, title: `响应队长 ${leader.name} 的协同任务` });
              upsertTask(group.id, {
                id: tid,
                title: `响应队长 ${leader.name} 的协同任务`,
                assigneeAgentId: mate.id,
                assigneeName: mate.name,
                status: 'todo',
              });
            }
          }
          return list;
        };

        let leaderReply = await invokeSingleAgent(
          leader,
          group,
          `你是本群【主控队长】。请分析${userName}的需求：如需分工，请按行用 [TASK:@队友名] 任务内容 分配给：\n${roster}`
        );

        let reworkRound = 0;
        while (!cancelledRef.current && teammates.length) {
          const assigned = parseAssigned(leaderReply);
          if (!assigned.length) break;

          for (const item of assigned) {
            if (cancelledRef.current) break;
            upsertTask(group.id, {
              id: item.taskId,
              title: item.title,
              assigneeAgentId: item.ag.id,
              assigneeName: item.ag.name,
              status: 'inProgress',
            });
            await invokeSingleAgent(
              item.ag,
              group,
              `队长 ${leader.name} 分配给你子任务：【${item.title}】。请充分使用技能完成并在群里汇报成果和文件路径。`
            );
            upsertTask(group.id, {
              id: item.taskId,
              title: item.title,
              assigneeAgentId: item.ag.id,
              assigneeName: item.ag.name,
              status: cancelledRef.current ? 'blocked' : 'done',
            });
          }

          if (cancelledRef.current) break;
          const reviewReply = await invokeSingleAgent(
            leader,
            group,
            autoRework
              ? `队友已全部汇报完成，请你作为队长验收并总结交付给${userName}。若验收发现严重 Bug 需返工，请明确写出「需返工」并附上修复与复测任务（[TASK:@队友名] 任务内容）；若已达标请明确写出「验收通过」。`
              : `队友已全部汇报完成，请你作为队长验收并做最终总结交付给${userName}。`,
            Boolean(group.goldfishReview)
          );

          if (!autoRework || cancelledRef.current) break;
          const hasExplicitTasks = /\[TASK:@[^\]]+\]/.test(reviewReply);
          const saysRework = /需返工|打回|暂不交付|未通过/.test(reviewReply) && !/验收通过|已通过验收/.test(reviewReply);
          if (!hasExplicitTasks && !saysRework) break;

          reworkRound++;
          if (!unlimitedRework && reworkRound > maxRework) {
            appendMessage(group.id, {
              id: crypto.randomUUID(),
              groupId: group.id,
              senderType: 'system',
              senderId: 'system',
              senderName: '茶话会中枢',
              content: `⏹️ 已达到自动返工防循环上限（${maxRework} 轮），流程已暂停等待${userName}指示。`,
              timestamp: new Date().toISOString(),
            });
            break;
          }

          appendMessage(group.id, {
            id: crypto.randomUUID(),
            groupId: group.id,
            senderType: 'system',
            senderId: 'system',
            senderName: '茶话会中枢',
            content: `🔄 队长验收判定需返工，自动进入第 ${reworkRound}${unlimitedRework ? '' : `/${maxRework}`} 轮修复与复测闭环…`,
            timestamp: new Date().toISOString(),
          });

          if (hasExplicitTasks) {
            leaderReply = reviewReply;
          } else {
            // 队长只说了需返工但没直接分派 [TASK]，让队长立即动手修复并指派队友复测
            leaderReply = await invokeSingleAgent(
              leader,
              group,
              `【全自动返工第 ${reworkRound} 轮】请立即动手落实你刚才列出的修复项，改完后务必用 [TASK:@队友名] 派发复测任务给：\n${roster}`
            );
          }
        }
      } else if (group.collaborationMode === 'relay') {
        let cur = members.find((m) => m.id === group.leaderAgentId) || members[0];
        const maxT = group.maxAutoTurns || 6;
        for (let i = 0; i < maxT && !cancelledRef.current; i++) {
          const others = members.filter((m) => m.id !== cur.id);
          const reply = await invokeSingleAgent(
            cur,
            group,
            `当前为【接力互审模式】（第 ${i + 1}/${maxT} 轮）。如需队友接力或 Review 请在末尾 @对方（可选：${others.map((o) => '@' + o.name).join('、')}）；若已圆满完成请直接收尾。`,
            Boolean(i > 0 && group.goldfishReview)
          );
          const next = extractMentioned(reply, others)[0];
          if (!next) break;
          cur = next;
        }
      }
    } finally {
      setIsOrchestrating(false);
    }
  };

  const handleStopAll = () => {
    cancelledRef.current = true;
    window.teaparty.cancelAllAgents();
    setPendingApprovals([]);
    setIsOrchestrating(false);
    setData((prev) =>
      prev
        ? {
            ...prev,
            agents: prev.agents.map((a) => ({ ...a, isBusy: false, statusText: '已暂停' })),
          }
        : prev
    );
  };

  const activeTasks = data.tasksByGroup[activeGroup.id] || [];
  const lang = data.settings.language || 'zh-CN';
  const density = data.settings.layoutDensity || 'standard';
  const bgThemeClass = `bg-theme-${data.settings.bgTheme || 'aurora'}`;
  const sidebarW = density === 'compact' ? 'w-[220px]' : density === 'spacious' ? 'w-[272px]' : 'w-[244px]';
  const rightHudW = previewFilePath
    ? 'w-[460px]'
    : density === 'compact'
      ? 'w-[288px]'
      : density === 'spacious'
        ? 'w-[348px]'
        : 'w-[318px]';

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
            onClick={async () => {
              const dir = await window.teaparty.pickDirectory();
              if (dir) updateGroupById(activeGroup.id, (g) => ({ ...g, workspacePath: dir }));
            }}
            className="no-drag flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 hover:border-cyan-400/40 text-xs text-slate-300 cursor-pointer"
          >
            <FolderOpen size={14} className="text-emerald-400 shrink-0" />
            <span className="truncate">{activeGroup.workspacePath || tr(lang, 'bindWorkspace')}</span>
          </button>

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

        {/* 三栏主体 */}
        <div className="flex-1 flex gap-2.5 min-h-0">
          {/* 左栏：星轨群组导航（轻透退后景深） */}
          <aside className={`${sidebarW} liquid-glass-sidebar rounded-2xl p-3 flex flex-col gap-3 shrink-0 transition-all`}>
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
                    <div className="font-bold text-xs truncate text-white">{g.name}</div>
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

          {/* 中栏：作战对话画布 */}
          <ChatView
            group={activeGroup}
            members={activeMembers}
            agentsMap={agentsMap}
            messages={data.messagesByGroup[activeGroup.id] || []}
            language={lang}
            layoutDensity={density}
            isOrchestrating={isOrchestrating}
            pendingApprovals={pendingApprovals}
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
              );
              setIsOrchestrating(true);
              try {
                const uName = data.settings.userName || '用户';
                await invokeSingleAgent(ag, activeGroup, `${uName}请求你重新生成刚才的回复，请给出更优质的回答。`);
              } finally {
                setIsOrchestrating(false);
              }
            }}
            onPreviewFile={(fp) => {
              setPreviewFilePath(fp);
              setShowRightPanel(true);
            }}
          />

          {/* 右栏：内置实时预览舱 OR 战术协作控制舱 */}
          {showRightPanel && (
            <aside className={`${rightHudW} flex flex-col gap-2.5 shrink-0 transition-all`}>
              {previewFilePath ? (
                <div className="flex-1 liquid-glass rounded-2xl p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-cyan-300 truncate">
                      <Globe size={15} />
                      <span className="truncate">{tr(lang, 'livePreviewTitle')}：{previewFilePath.split(/[\\/]/).pop()}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => window.teaparty.openPath(previewFilePath)}
                        title="用外部浏览器打开"
                        className="p-1 text-slate-300 hover:text-cyan-300 cursor-pointer"
                      >
                        <ExternalLink size={14} />
                      </button>
                      <button
                        onClick={() => setPreviewFilePath(null)}
                        title="返回战术控制舱"
                        className="p-1 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                  <iframe
                    src={`file:///${previewFilePath.replace(/\\/g, '/')}`}
                    title="实时预览"
                    className="flex-1 w-full rounded-xl bg-black border border-white/10"
                  />
                </div>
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
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-cyan-300">{t.assigneeName}</span>
                              <span className="text-slate-400">{t.status}</span>
                            </div>
                            <div className="text-xs text-slate-200">{t.title}</div>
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
                      {data.agents.map((a) => {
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
            disabled={data.groups.length <= 1}
            onClick={() => {
              if (data.groups.length <= 1) return;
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
      {editingAgent && (
        <AgentEditorModal
          existing={editingAgent === 'new' ? null : editingAgent}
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
                    g.id === activeGroup.id ? { ...g, memberAgentIds: [...g.memberAgentIds, profile.id] } : g
                  );
              return { ...prev, agents, groups };
            });
          }}
          onDelete={(id) => {
            if (data.agents.length <= 1) return;
            setData((prev) => {
              if (!prev) return prev;
              const agents = prev.agents.filter((a) => a.id !== id);
              const groups = prev.groups.map((g) => {
                const mem = g.memberAgentIds.filter((x) => x !== id);
                const finalMem = mem.length ? mem : [agents[0].id];
                return {
                  ...g,
                  memberAgentIds: finalMem,
                  leaderAgentId: finalMem.includes(g.leaderAgentId) ? g.leaderAgentId : finalMem[0],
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
          onClose={() => setShowSettings(false)}
          onSave={(next) => setData((prev) => (prev ? { ...prev, settings: next } : prev))}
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
