import React, { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import hljs from 'highlight.js';
import {
  Send,
  StopCircle,
  UserPlus,
  Trash2,
  Camera,
  Image as ImageIcon,
  Paperclip,
  X,
  Reply,
  Copy,
  RefreshCw,
  Undo2,
  FolderOpen,
  Globe,
  Play,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Terminal,
  FileCode2,
  Star,
  Search,
  Archive,
  Download,
  ExternalLink,
  Eye,
} from 'lucide-react';
import { classifyFile } from './FilePreviewPane';

function normalizeLocalHref(raw: string): string {
  let clean = String(raw || '').trim();
  if (/^file:\/\//i.test(clean)) {
    clean = clean.replace(/^file:\/\/(?:localhost)?/i, '');
  }
  try {
    clean = decodeURIComponent(clean);
  } catch (_) {}
  clean = clean.replace(/#[^#]*$/, '').replace(/(?<=[\\/][^\\/:]+):\d+(?::\d+)?$/, '');
  if (/^\/+[A-Za-z]:[\\/]/.test(clean)) {
    clean = clean.replace(/^\/+/, '');
  }
  if (/^[A-Za-z]:[\\/]/.test(clean)) {
    clean = clean.replace(/\//g, '\\');
  }
  return clean;
}
import {
  AgentProfile,
  argbToHex,
  ChatGroup,
  ChatMessage,
  LayoutDensity,
  PendingApproval,
  THINKING_OPTIONS,
} from '../types';
import { AppLanguage, tr } from '../i18n';
import { LocalAvatar } from './Modals';

marked.setOptions({
  breaks: true,
  gfm: true,
});

function isImageFile(fp: string) {
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(fp || '');
}

function baseName(fp: string) {
  return String(fp || '').split(/[\\/]/).pop() || fp;
}

function extractFilesFromMessage(msg: ChatMessage): string[] {
  const map = new Map<string, string>();
  const addPath = (raw: string) => {
    const norm = String(raw || '')
      .replace(/\\\\/g, '\\')
      .replace(/\//g, '\\')
      .replace(/[.,;:，。；："\}\]]+$/, '')
      .trim();
    if (norm.length > 3 && /^[A-Za-z]:\\/.test(norm)) {
      const key = norm.toLowerCase();
      if (!map.has(key)) map.set(key, norm);
    }
  };
  for (const a of msg.attachmentPaths || []) {
    if (!isImageFile(a)) addPath(a);
  }
  const content = msg.content || '';
  const fileUriRe = /file:\/\/\/[^\s)\]>"]+/g;
  for (const m of content.matchAll(fileUriRe)) {
    let s = m[0].slice(8);
    try {
      s = decodeURIComponent(s);
    } catch (_) {}
    s = s.replace(/#L\d+(-L\d+)?$/, '');
    addPath(s);
  }
  const winRe = /[A-Za-z]:\\[^\s)\]`"<>|*?]+/g;
  for (const m of content.matchAll(winRe)) {
    addPath(m[0]);
  }
  for (const t of msg.toolRecords || []) {
    const raw = `${t.summary || ''} ${t.argumentsText || ''}`;
    for (const m of raw.matchAll(winRe)) {
      const cleaned = m[0].replace(/\\\\/g, '\\').replace(/[.,;:，。；："\}\]]+$/, '');
      if (cleaned.length > 3 && /\.[a-zA-Z0-9]{1,6}$/.test(cleaned)) addPath(cleaned);
    }
  }
  return Array.from(map.values());
}

function LocalImageThumb({
  filePath,
  className,
  onClick,
}: {
  filePath: string;
  className?: string;
  onClick?: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    window.teaparty.readLocalImageDataUrl(filePath).then((u) => {
      if (alive) setSrc(u);
    });
    return () => {
      alive = false;
    };
  }, [filePath]);

  if (!src) return null;
  return (
    <img
      src={src}
      alt={baseName(filePath)}
      onClick={onClick}
      className={`${className || ''} cursor-pointer`}
    />
  );
}

function MarkdownBlock({
  content,
  onOpenLink,
}: {
  content: string;
  onOpenLink: (href: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => {
    try {
      return marked.parse(content || '') as string;
    } catch (_) {
      return content || '';
    }
  }, [content]);

  useEffect(() => {
    if (!ref.current) return;
    ref.current.querySelectorAll('pre').forEach((pre) => {
      const code = pre.querySelector('code');
      if (!code) return;
      try {
        hljs.highlightElement(code as HTMLElement);
      } catch (_) {}
      if (!pre.querySelector('.code-header')) {
        const cls = code.className || '';
        const langMatch = cls.match(/language-([a-zA-Z0-9_+-]+)/);
        const langName = langMatch ? langMatch[1] : 'code';
        const header = document.createElement('div');
        header.className = 'code-header';
        const title = document.createElement('span');
        title.textContent = langName;
        const btn = document.createElement('button');
        btn.className = 'code-copy-btn';
        btn.textContent = '复制代码';
        btn.onclick = (ev) => {
          ev.stopPropagation();
          navigator.clipboard.writeText(code.textContent || '');
          btn.textContent = '✓ 已复制';
          setTimeout(() => {
            btn.textContent = '复制代码';
          }, 1500);
        };
        header.appendChild(title);
        header.appendChild(btn);
        pre.insertBefore(header, code);
      }
    });
  }, [html]);

  return (
    <div
      ref={ref}
      className="md-body select-text"
      onClick={(e) => {
        const a = (e.target as HTMLElement).closest('a');
        if (a) {
          e.preventDefault();
          const href = a.getAttribute('href');
          if (href) onOpenLink(href);
        }
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function ChatView({
  group,
  members,
  agentsMap,
  messages,
  language,
  layoutDensity,
  isOrchestrating,
  pendingApprovals,
  onSend,
  onStopAll,
  onInviteClick,
  onClearMessages,
  onEditAgent,
  onKickMember,
  onSetLeader,
  onResolveApproval,
  onRecall,
  onDeleteMsg,
  onRegenerate,
  onPreviewFile,
  onCompactMemory,
  onExportMarkdown,
  onToggleGoldfish,
  onViewProfile,
}: {
  group: ChatGroup;
  members: AgentProfile[];
  agentsMap: Record<string, AgentProfile>;
  messages: ChatMessage[];
  language: AppLanguage;
  layoutDensity: LayoutDensity;
  isOrchestrating: boolean;
  pendingApprovals: PendingApproval[];
  onSend: (text: string, attachments: string[], replyTo?: ChatMessage | null) => void;
  onStopAll: () => void;
  onInviteClick: () => void;
  onClearMessages: () => void;
  onEditAgent: (a: AgentProfile) => void;
  onKickMember: (agentId: string) => void;
  onSetLeader: (agentId: string) => void;
  onResolveApproval: (id: string, approved: boolean) => void;
  onRecall: (msg: ChatMessage) => string;
  onDeleteMsg: (msgId: string) => void;
  onRegenerate: (msgId: string) => void;
  onPreviewFile: (filePath: string) => void;
  onCompactMemory: () => void;
  onExportMarkdown: () => void;
  onToggleGoldfish: () => void;
  onViewProfile: (a: AgentProfile) => void;
}) {
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<string[]>([]);
  const [replyTarget, setReplyTarget] = useState<ChatMessage | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; msg: ChatMessage; selectedText?: string } | null>(null);
  const [fileCtxMenu, setFileCtxMenu] = useState<{ x: number; y: number; filePath: string } | null>(null);
  const [memberCtxMenu, setMemberCtxMenu] = useState<{ x: number; y: number; agent: AgentProfile } | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [expandedActivity, setExpandedActivity] = useState<Record<string, boolean>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [showJumpBottom, setShowJumpBottom] = useState(false);
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [manualInputHeight, setManualInputHeight] = useState<number | null>(() => {
    const raw = localStorage.getItem('yijie_composer_h');
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n >= 64 && n <= 440 ? n : null;
  });
  const [resizingInput, setResizingInput] = useState(false);
  const autoStickBottomRef = useRef(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // 未手动拖拽固定高度时，随输入内容自动弹性增高（68px ~ 220px）
  useEffect(() => {
    const el = inputRef.current;
    if (!el || manualInputHeight !== null) return;
    el.style.height = 'auto';
    const next = Math.max(68, Math.min(220, el.scrollHeight));
    el.style.height = `${next}px`;
  }, [input, manualInputHeight]);

  const startInputResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const initH = manualInputHeight ?? (inputRef.current?.offsetHeight || 72);
    setResizingInput(true);
    const onMove = (mv: MouseEvent) => {
      const dy = startY - mv.clientY;
      const next = Math.max(64, Math.min(440, Math.round(initH + dy)));
      setManualInputHeight(next);
      localStorage.setItem('yijie_composer_h', String(next));
    };
    const onUp = () => {
      setResizingInput(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Ctrl+F 打开群聊搜索
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearchBar(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.key === 'Escape' && showSearchBar) {
        setShowSearchBar(false);
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSearchBar]);

  const slashCommands = [
    { cmd: '/compact', desc: '压缩本群长对话记忆，生成精华摘要省 Token', run: () => onCompactMemory() },
    { cmd: '/goldfish', desc: '一键开关「🐠 金鱼独立审稿模式」', run: () => onToggleGoldfish() },
    { cmd: '/search', desc: '搜索本群历史聊天记录 (Ctrl+F)', run: () => { setShowSearchBar(true); setTimeout(() => searchInputRef.current?.focus(), 40); } },
    { cmd: '/export', desc: '导出本群完整对话为 Markdown 纪要 (.md)', run: () => onExportMarkdown() },
    { cmd: '/clear', desc: '清空当前群组聊天记录', run: () => onClearMessages() },
    { cmd: '/stop', desc: '立即中断所有运行中的 AI 与任务队列', run: () => onStopAll() },
  ];
  const showSlashMenu = input.startsWith('/') && !input.includes(' ') && !input.includes('\n');
  const filteredSlash = showSlashMenu
    ? slashCommands.filter((c) => c.cmd.startsWith(input.toLowerCase()))
    : [];

  const hasStreaming = messages.some((m) => m.isStreaming);
  useEffect(() => {
    if (!hasStreaming) return;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasStreaming]);

  // 切换群组时默认滚到最底；流式输出时仅当用户本来就在底部才自动跟随，绝不强行打断向上翻阅
  useEffect(() => {
    autoStickBottomRef.current = true;
    setShowJumpBottom(false);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [group.id]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (autoStickBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, messages[messages.length - 1]?.content?.length]);

  const handleMessagesScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distFromBottom <= 80;
    autoStickBottomRef.current = nearBottom;
    setShowJumpBottom(!nearBottom);
  };

  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (!el) return;
    autoStickBottomRef.current = true;
    setShowJumpBottom(false);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  useEffect(() => {
    const close = () => {
      setCtxMenu(null);
      setFileCtxMenu(null);
      setMemberCtxMenu(null);
    };
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const insertMention = (name: string) => {
    setInput((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${name} `);
    inputRef.current?.focus();
  };

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed && pendingAttachments.length === 0) return;
    if (trimmed.startsWith('/') && pendingAttachments.length === 0) {
      const hit = slashCommands.find((c) => c.cmd === trimmed.toLowerCase());
      if (hit) {
        setInput('');
        hit.run();
        return;
      }
    }
    onSend(input, pendingAttachments, replyTarget);
    setInput('');
    setPendingAttachments([]);
    setReplyTarget(null);
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const imgs = await window.teaparty.grabClipboardImage();
    if (imgs.length) {
      e.preventDefault();
      setPendingAttachments((prev) => Array.from(new Set([...prev, ...imgs])));
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const paths: string[] = [];
    for (const f of Array.from(e.dataTransfer.files || [])) {
      const p = (f as any).path;
      if (p) paths.push(p);
    }
    if (paths.length) {
      setPendingAttachments((prev) => Array.from(new Set([...prev, ...paths])));
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 h-full gap-2.5"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      {/* 顶部当前群聊成员栏（工作中亮绿灯，空闲显示灰灯，右键可踢出群聊） */}
      <div className="liquid-glass rounded-2xl px-3.5 py-2 flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {members.map((m) => {
            const c = argbToHex(m.accentColorValue);
            const isLeader = group.leaderAgentId === m.id;
            return (
              <button
                key={m.id}
                onClick={() => insertMention(m.name)}
                onDoubleClick={() => onEditAgent(m)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCtxMenu(null);
                  setFileCtxMenu(null);
                  setMemberCtxMenu({ x: e.clientX, y: e.clientY, agent: m });
                }}
                title={`单击 @${m.name} · 右键踢出/设队长 · 双击编辑档案\n当前状态：${m.isBusy ? (m.statusText || '工作中') : '空闲'}`}
                style={{
                  borderColor: `${c}${m.isBusy ? 'cc' : '44'}`,
                  background: `${c}${m.isBusy ? '26' : '12'}`,
                }}
                className="flex items-center gap-2 px-2.5 py-1 rounded-full border shrink-0 cursor-pointer hover:brightness-125 transition"
              >
                <LocalAvatar agent={m} size={22} />
                <span className="text-xs font-semibold text-white">{m.name}</span>
                {isLeader && <Star size={12} className="text-amber-400 fill-amber-400" />}
                <span
                  style={
                    m.isBusy
                      ? { background: '#10f5a0', boxShadow: '0 0 8px #10f5a0' }
                      : { background: '#64748b' }
                  }
                  className={`w-2 h-2 rounded-full transition-colors ${m.isBusy ? 'animate-pulse' : 'opacity-70'}`}
                />
              </button>
            );
          })}
        </div>
        <button
          onClick={onInviteClick}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-cyan-400/35 text-cyan-300 text-xs hover:bg-cyan-400/15 cursor-pointer shrink-0"
        >
          <UserPlus size={14} /> {tr(language, 'inviteAi')}
        </button>
        <button
          onClick={() => {
            setShowSearchBar((v) => !v);
            setTimeout(() => searchInputRef.current?.focus(), 40);
          }}
          title={tr(language, 'searchTip')}
          className={`p-1.5 rounded-xl hover:bg-white/5 cursor-pointer ${showSearchBar ? 'text-cyan-300 bg-cyan-400/15' : 'text-slate-400 hover:text-cyan-300'}`}
        >
          <Search size={15} />
        </button>
        <button
          onClick={onCompactMemory}
          title={tr(language, 'compactTip')}
          className="p-1.5 rounded-xl text-slate-400 hover:text-violet-300 hover:bg-white/5 cursor-pointer"
        >
          <Archive size={15} />
        </button>
        <button
          onClick={onExportMarkdown}
          title={tr(language, 'exportTip')}
          className="p-1.5 rounded-xl text-slate-400 hover:text-emerald-300 hover:bg-white/5 cursor-pointer"
        >
          <Download size={15} />
        </button>
        <button
          onClick={onClearMessages}
          title={tr(language, 'clearTip')}
          className="p-1.5 rounded-xl text-slate-400 hover:text-rose-300 hover:bg-white/5 cursor-pointer"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {/* Ctrl+F 群内实时搜索条 */}
      {showSearchBar && (
        <div className="liquid-glass rounded-xl px-3 py-1.5 flex items-center gap-2 border-cyan-400/40">
          <Search size={14} className="text-cyan-300 shrink-0" />
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr(language, 'searchPlaceholder')}
            className="flex-1 bg-transparent outline-none text-xs text-white placeholder:text-slate-400"
          />
          {searchQuery && (
            <span className="text-[11px] text-cyan-300 font-mono shrink-0">
              {messages.filter((m) => (m.content || '').toLowerCase().includes(searchQuery.toLowerCase())).length} {tr(language, 'searchMatches')}
            </span>
          )}
          <button
            onClick={() => {
              setShowSearchBar(false);
              setSearchQuery('');
            }}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 待审批技能横幅 */}
      {pendingApprovals.length > 0 && (
        <div className="liquid-glass rounded-2xl px-4 py-2.5 border-amber-400/60 flex items-center gap-3">
          <ShieldAlert size={20} className="text-amber-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold text-amber-200 truncate">
              {pendingApprovals[0].agentName} 请求执行技能：{pendingApprovals[0].summary}
            </div>
            {pendingApprovals[0].argumentsText && (
              <div className="text-[11px] text-slate-400 truncate font-mono">
                {pendingApprovals[0].argumentsText}
              </div>
            )}
          </div>
          <button
            onClick={() => onResolveApproval(pendingApprovals[0].id, false)}
            className="px-3 py-1.5 rounded-lg text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
          >
            拒绝
          </button>
          <button
            onClick={() => onResolveApproval(pendingApprovals[0].id, true)}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-400 text-slate-950 cursor-pointer"
          >
            批准执行
          </button>
        </div>
      )}

      {/* 消息主画布（Antigravity 风格居中最佳阅读流 + 智能吸底） */}
      <div className="flex-1 min-h-0 relative">
        <div
          ref={scrollRef}
          onScroll={handleMessagesScroll}
          className="h-full overflow-y-auto px-3 py-2"
        >
        <div className="max-w-[980px] mx-auto w-full space-y-4">
        {(searchQuery.trim()
          ? messages.filter((m) => (m.content || '').toLowerCase().includes(searchQuery.trim().toLowerCase()))
          : messages
        ).map((msg) => {
          if (msg.senderType === 'system') {
            return (
              <div key={msg.id} className="flex justify-center">
                <div className="liquid-glass-subtle rounded-2xl px-4 py-2.5 max-w-2xl text-xs border-cyan-400/20">
                  <MarkdownBlock
                    content={msg.content}
                    onOpenLink={(href) => window.teaparty.openPath(href)}
                  />
                </div>
              </div>
            );
          }

          const isUser = msg.senderType === 'user';
          const agent = !isUser ? agentsMap[msg.senderId] : undefined;
          const accent = isUser ? '#00f0ff' : agent ? argbToHex(agent.accentColorValue) : '#a855f7';
          const detectedFiles = extractFilesFromMessage(msg);
          const imgAttachments = (msg.attachmentPaths || []).filter(isImageFile);
          const thoughtOpen = expandedThoughts[msg.id] ?? Boolean(msg.isStreaming);
          const thinkingLabel = THINKING_OPTIONS.find((o) => o.value === msg.thinkingUsed)?.label;

          return (
            <div
              key={msg.id}
              className={`flex items-start gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && agent && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setCtxMenu(null);
                    setFileCtxMenu(null);
                    setMemberCtxMenu({ x: e.clientX, y: e.clientY, agent });
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setCtxMenu(null);
                    setFileCtxMenu(null);
                    setMemberCtxMenu({ x: e.clientX, y: e.clientY, agent });
                  }}
                  title={tr(language, 'profileView')}
                  className="cursor-pointer hover:scale-105 transition-transform shrink-0"
                >
                  <LocalAvatar agent={agent} size={36} />
                </button>
              )}
              <div className={`${isUser ? 'max-w-[76%]' : 'max-w-[94%] flex-1'} min-w-0 flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-2 mb-1 px-1">
                  <span style={{ color: accent }} className="text-xs font-bold">
                    {msg.senderName}
                  </span>
                  {!isUser && msg.modelUsed && (
                    <span
                      style={{ color: accent, borderColor: `${accent}44`, background: `${accent}18` }}
                      className="text-[10px] px-1.5 py-0.5 rounded-md border"
                    >
                      {msg.modelUsed}
                    </span>
                  )}
                  {!isUser && thinkingLabel && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-violet-500/15 border border-violet-400/35 text-violet-300">
                      思考:{thinkingLabel}
                    </span>
                  )}
                  {msg.isStreaming && (
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                  )}
                </div>

                <div
                  onContextMenu={(e) => {
                    e.preventDefault();
                    // 如果右键点在文件链接 <a> 上，则弹出专属文件菜单；否则只弹出普通消息菜单
                    const anchor = (e.target as HTMLElement).closest('a');
                    const href = anchor?.getAttribute('href') || '';
                    if (href && (/^file:\/\//i.test(href) || /^[A-Za-z]:[\\/]/.test(href))) {
                      const clean = normalizeLocalHref(href);
                      setCtxMenu(null);
                      setFileCtxMenu({ x: e.clientX, y: e.clientY, filePath: clean });
                      return;
                    }
                    setFileCtxMenu(null);
                    const selectedText = window.getSelection()?.toString() || '';
                    setCtxMenu({ x: e.clientX, y: e.clientY, msg, selectedText });
                  }}
                  style={{
                    borderColor: msg.isError ? '#ff4d6d88' : `${accent}${msg.isStreaming ? 'aa' : '42'}`,
                    backgroundImage: isUser
                      ? 'linear-gradient(145deg, rgba(14, 72, 138, 0.42), rgba(8, 32, 68, 0.56))'
                      : `linear-gradient(135deg, ${accent}18 0%, transparent 46%)`,
                    boxShadow: msg.isStreaming
                      ? `0 0 24px ${accent}34, inset 0 1px 0 ${accent}44`
                      : `0 8px 24px rgba(0, 0, 0, 0.22), inset 0 1px 0 ${accent}24`,
                  }}
                  className={`liquid-glass rounded-2xl transition-shadow ${layoutDensity === 'compact' ? 'px-3 py-2 space-y-1.5' : layoutDensity === 'spacious' ? 'px-5 py-4 space-y-3' : 'px-4 py-3 space-y-2.5'}`}
                >
                  {/* 引用摘录 */}
                  {msg.replyToSender && msg.replyToSnippet && (
                    <div
                      style={{ borderLeftColor: accent }}
                      className="pl-2.5 py-1 rounded-r-lg bg-black/30 border-l-2 text-[11px] text-slate-300"
                    >
                      回复 {msg.replyToSender}：{msg.replyToSnippet}
                    </div>
                  )}

                  {/* Antigravity 同款：实时工作进度条 + 默认收起的思考与技能折叠胶囊 */}
                  {(() => {
                    const hasThought = Boolean(msg.thoughtProcess && msg.thoughtProcess.trim());
                    const tools = msg.toolRecords || [];
                    const hasTools = tools.length > 0;
                    const showActivityBar = msg.isStreaming || hasThought || hasTools;
                    if (!showActivityBar) return null;

                    const activityOpen = Boolean(expandedActivity[msg.id]);
                    const elapsed = msg.isStreaming
                      ? msg.startedAt
                        ? Math.max(1, Math.round((nowTick - msg.startedAt) / 1000))
                        : 1
                      : msg.durationSec;

                    const doneCount = tools.filter((t) => t.status === 'success').length;
                    const toolKinds = Array.from(
                      new Set(
                        tools.map((t) => {
                          const s = t.summary || t.toolName || '';
                          const head = s.split(/[：:]/)[0].trim();
                          return head || t.toolName;
                        })
                      )
                    ).slice(0, 3);

                    const headerSummary = msg.isStreaming
                      ? msg.liveStatus || '正在思考与执行任务...'
                      : [
                          hasThought ? '已深度思考' : '',
                          hasTools
                            ? `执行 ${tools.length} 项技能${toolKinds.length ? `（${toolKinds.join('、')}${tools.length > 3 ? '…' : ''}）` : ''}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ');

                    return (
                      <div className="rounded-xl bg-black/25 border border-white/10 overflow-hidden">
                        <button
                          onClick={() =>
                            setExpandedActivity((prev) => ({ ...prev, [msg.id]: !activityOpen }))
                          }
                          className="w-full flex items-center gap-2 px-3 py-1.5 text-[11.5px] cursor-pointer hover:bg-white/5 transition"
                        >
                          {msg.isStreaming ? (
                            <span
                              style={{ background: accent, boxShadow: `0 0 8px ${accent}` }}
                              className="w-2 h-2 rounded-full animate-pulse shrink-0"
                            />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-emerald-400/80 shrink-0" />
                          )}
                          <span className="flex-1 text-left truncate text-slate-300 font-medium">
                            {headerSummary}
                          </span>
                          {hasTools && (
                            <span className="text-[10.5px] px-1.5 py-0.5 rounded-md bg-white/5 text-slate-400 font-mono shrink-0">
                              {doneCount}/{tools.length} steps
                            </span>
                          )}
                          {elapsed != null && (
                            <span className="text-[10.5px] text-slate-400 font-mono shrink-0">
                              {msg.isStreaming ? `已工作 ${elapsed}s` : `${elapsed}s`}
                            </span>
                          )}
                          {activityOpen ? (
                            <ChevronUp size={13} className="text-slate-400 shrink-0" />
                          ) : (
                            <ChevronDown size={13} className="text-slate-400 shrink-0" />
                          )}
                        </button>

                        {activityOpen && (
                          <div className="px-2.5 pb-2.5 pt-1.5 space-y-2 border-t border-white/10">
                            {hasThought && (
                              <div className="rounded-lg bg-black/30 border border-white/10 overflow-hidden">
                                <button
                                  onClick={() =>
                                    setExpandedThoughts((prev) => ({ ...prev, [msg.id]: !thoughtOpen }))
                                  }
                                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] text-cyan-300 cursor-pointer hover:bg-white/5"
                                >
                                  <span>{msg.isStreaming ? '✦ 思考推演详情' : '✦ 思考过程（点击展开全文）'}</span>
                                  {thoughtOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                </button>
                                {thoughtOpen && (
                                  <div className="px-2.5 pb-2 text-[11.5px] text-slate-400 whitespace-pre-wrap leading-relaxed select-text max-h-56 overflow-y-auto">
                                    {msg.thoughtProcess!.trim()}
                                  </div>
                                )}
                              </div>
                            )}

                            {hasTools && (
                              <div className="space-y-1">
                                {tools.map((t) => {
                                  const open = Boolean(expandedTools[t.id]);
                                  const dotColor =
                                    t.status === 'success'
                                      ? 'bg-emerald-400'
                                      : t.status === 'running'
                                        ? 'bg-cyan-400 animate-pulse'
                                        : t.status === 'pendingApproval'
                                          ? 'bg-amber-400 animate-pulse'
                                          : 'bg-rose-400';
                                  const textColor =
                                    t.status === 'success'
                                      ? 'text-emerald-300'
                                      : t.status === 'running'
                                        ? 'text-cyan-300'
                                        : t.status === 'pendingApproval'
                                          ? 'text-amber-300'
                                          : 'text-rose-300';
                                  return (
                                    <div key={t.id} className="rounded-lg bg-black/30 border border-white/10 overflow-hidden">
                                      <button
                                        onClick={() =>
                                          setExpandedTools((prev) => ({ ...prev, [t.id]: !open }))
                                        }
                                        className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[11px] cursor-pointer hover:bg-white/5"
                                      >
                                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                                        <Terminal size={12} className={`${textColor} shrink-0`} />
                                        <span className={`flex-1 text-left truncate font-medium ${textColor}`}>
                                          {t.summary}
                                        </span>
                                        {(t.argumentsText || t.outputText) &&
                                          (open ? (
                                            <ChevronUp size={12} className="text-slate-400 shrink-0" />
                                          ) : (
                                            <ChevronDown size={12} className="text-slate-400 shrink-0" />
                                          ))}
                                      </button>
                                      {open && (t.argumentsText || t.outputText) && (
                                        <div className="px-2.5 pb-2 text-[11px] font-mono text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto border-t border-white/10 pt-1.5 select-text">
                                          {t.argumentsText && (
                                            <div className="text-slate-400 mb-1">参数: {t.argumentsText}</div>
                                          )}
                                          {t.outputText}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* 正文 Markdown */}
                  {msg.content ? (
                    <MarkdownBlock
                      content={msg.content}
                      onOpenLink={(href) => {
                        if (href.startsWith('http://') || href.startsWith('https://')) {
                          window.teaparty.openPath(href);
                          return;
                        }
                        const clean = normalizeLocalHref(href);
                        const k = classifyFile(clean);
                        if (k === 'html' || k === 'image' || k === 'textCode' || k === 'script') {
                          onPreviewFile(clean);
                        } else {
                          window.teaparty.revealInFolder(clean);
                        }
                      }}
                    />
                  ) : msg.isStreaming ? (
                    <div className="text-xs text-slate-400">正在生成回复...</div>
                  ) : null}

                  {/* 图片附件缩略图 */}
                  {imgAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {imgAttachments.map((fp) => (
                        <LocalImageThumb
                          key={fp}
                          filePath={fp}
                          className="w-48 h-32 object-cover rounded-xl border border-white/20 hover:scale-[1.02] transition"
                          onClick={() => setLightboxImg(fp)}
                        />
                      ))}
                    </div>
                  )}

                  {/* 检测到的本地文件快捷操作条（按文件类型智能区分预览与打开方式） */}
                  {detectedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {detectedFiles.slice(0, 6).map((fp) => {
                        const kind = classifyFile(fp);
                        return (
                          <div
                            key={fp}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setCtxMenu(null);
                              setFileCtxMenu({ x: e.clientX, y: e.clientY, filePath: fp });
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/40 border border-cyan-400/30 text-xs"
                          >
                            {kind === 'image' ? (
                              <ImageIcon size={13} className="text-emerald-300 shrink-0" />
                            ) : (
                              <FileCode2 size={13} className="text-cyan-300 shrink-0" />
                            )}
                            <span className="max-w-[160px] truncate font-medium" title={fp}>
                              {baseName(fp)}
                            </span>
                            {(kind === 'html' || kind === 'image' || kind === 'textCode' || kind === 'script') && (
                              <button
                                onClick={() => onPreviewFile(fp)}
                                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/25 text-violet-200 hover:bg-violet-500/40 text-[11px] cursor-pointer"
                              >
                                {kind === 'html' ? <Play size={11} /> : <Eye size={11} />}
                                {tr(language, 'ctxPreviewHtml')}
                              </button>
                            )}
                            {kind === 'html' && (
                              <button
                                onClick={() => window.teaparty.openPath(fp)}
                                className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-400/20 text-cyan-200 hover:bg-cyan-400/35 text-[11px] cursor-pointer"
                              >
                                <Globe size={11} /> {tr(language, 'btnOpen')}
                              </button>
                            )}
                            <button
                              onClick={() => window.teaparty.revealInFolder(fp)}
                              className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-400/20 text-emerald-200 hover:bg-emerald-400/35 text-[11px] cursor-pointer"
                            >
                              <FolderOpen size={11} /> {tr(language, 'btnFolder')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        </div>
        </div>
        {showJumpBottom && (
          <button
            onClick={jumpToBottom}
            className="absolute bottom-3 right-4 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full liquid-glass text-xs font-semibold text-cyan-300 hover:brightness-110 cursor-pointer shadow-lg transition"
          >
            <ChevronDown size={14} />
            <span>{tr(language, 'backToBottom')}</span>
          </button>
        )}
      </div>

      {/* 底部悬浮液态玻璃输入舱（含 Antigravity 同款 / 斜杠快捷指令面板） */}
      <div className="relative">
        {filteredSlash.length > 0 && (
          <div className="absolute bottom-full left-0 mb-2 w-80 liquid-glass rounded-2xl p-1.5 space-y-0.5 z-40 shadow-2xl">
            <div className="px-2.5 py-1 text-[10.5px] text-slate-400 font-semibold border-b border-white/10">
              ⚡ 快捷斜杠指令（按 Enter 或点击执行）
            </div>
            {filteredSlash.map((item) => (
              <button
                key={item.cmd}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setInput('');
                  item.run();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-left cursor-pointer"
              >
                <span className="text-xs font-mono font-bold text-cyan-300">{item.cmd}</span>
                <span className="text-[11px] text-slate-400 truncate">{item.desc}</span>
              </button>
            ))}
          </div>
        )}
        <div className={`liquid-glass rounded-2xl px-3.5 pb-2.5 pt-1 space-y-2 ${resizingInput ? 'select-none ring-1 ring-cyan-400/50' : ''}`}>
        {/* 顶部上下拖拽把手：按住向上拉高聊天输入框，双击恢复自动高度 */}
        <div
          onMouseDown={startInputResize}
          onDoubleClick={() => {
            setManualInputHeight(null);
            localStorage.removeItem('yijie_composer_h');
          }}
          title="上下拖拽调整输入框高度（双击恢复自动随内容增高）"
          className="h-2.5 -mx-2 flex items-center justify-center cursor-row-resize group"
        >
          <div
            className={`w-12 h-1 rounded-full transition-colors ${
              resizingInput ? 'bg-cyan-400' : 'bg-white/20 group-hover:bg-cyan-400/80'
            }`}
          />
        </div>
        {replyTarget && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-cyan-400/12 border-l-2 border-cyan-400 text-xs text-slate-300">
            <Reply size={14} className="text-cyan-300 shrink-0" />
            <span className="flex-1 truncate">
              回复 {replyTarget.senderName}：{replyTarget.content.replace(/\n/g, ' ')}
            </span>
            <button onClick={() => setReplyTarget(null)} className="text-slate-400 hover:text-white cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {pendingAttachments.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {pendingAttachments.map((fp, i) => (
              <div key={fp} className="relative shrink-0">
                {isImageFile(fp) ? (
                  <LocalImageThumb
                    filePath={fp}
                    className="w-14 h-14 object-cover rounded-xl border border-cyan-400/50"
                  />
                ) : (
                  <div className="h-14 px-3 rounded-xl bg-black/40 border border-cyan-400/40 flex items-center gap-1.5 text-xs">
                    <Paperclip size={14} className="text-cyan-300" />
                    <span className="max-w-[120px] truncate">{baseName(fp)}</span>
                  </div>
                )}
                <button
                  onClick={() => setPendingAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              onClick={() => insertMention('全体')}
              className="px-2.5 py-0.5 rounded-full text-[11px] bg-cyan-400/15 border border-cyan-400/35 text-cyan-300 cursor-pointer hover:bg-cyan-400/25"
            >
              @全体
            </button>
            {members.map((m) => {
              const c = argbToHex(m.accentColorValue);
              return (
                <button
                  key={m.id}
                  onClick={() => insertMention(m.name)}
                  style={{ color: c, borderColor: `${c}44`, background: `${c}15` }}
                  className="px-2.5 py-0.5 rounded-full text-[11px] border cursor-pointer hover:brightness-125"
                >
                  @{m.name}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={async () => {
                const imgs = await window.teaparty.grabClipboardImage();
                if (imgs.length) setPendingAttachments((prev) => Array.from(new Set([...prev, ...imgs])));
              }}
              title="粘贴剪贴板截图（也可直接 Ctrl+V）"
              className="p-1.5 rounded-lg text-cyan-300 hover:bg-white/10 cursor-pointer"
            >
              <Camera size={16} />
            </button>
            <button
              onClick={async () => {
                const imgs = await window.teaparty.pickImages();
                if (imgs.length) setPendingAttachments((prev) => Array.from(new Set([...prev, ...imgs])));
              }}
              title="发送照片 / 图片"
              className="p-1.5 rounded-lg text-emerald-300 hover:bg-white/10 cursor-pointer"
            >
              <ImageIcon size={16} />
            </button>
            <button
              onClick={async () => {
                const files = await window.teaparty.pickFiles();
                if (files.length) setPendingAttachments((prev) => Array.from(new Set([...prev, ...files])));
              }}
              title="发送本地文件（也可直接拖拽进窗口）"
              className="p-1.5 rounded-lg text-violet-300 hover:bg-white/10 cursor-pointer"
            >
              <Paperclip size={16} />
            </button>
          </div>
        </div>

        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            rows={3}
            style={manualInputHeight !== null ? { height: `${manualInputHeight}px` } : { minHeight: '68px', maxHeight: '220px' }}
            placeholder={tr(language, 'inputPlaceholder')}
            className="flex-1 bg-transparent resize-none outline-none text-sm text-white placeholder:text-slate-500 leading-relaxed overflow-y-auto"
          />
          {isOrchestrating ? (
            <button
              onClick={onStopAll}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-500 text-white text-xs font-bold cursor-pointer hover:bg-rose-400"
            >
              <StopCircle size={15} /> {tr(language, 'pause')}
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-violet-500 text-slate-950 text-xs font-bold cursor-pointer hover:opacity-90 shadow-lg shadow-cyan-500/25"
            >
              <Send size={14} /> {tr(language, 'send')}
            </button>
          )}
        </div>
        </div>
      </div>

      {/* 普通消息右键菜单（支持精准复制选中文字 + 消息快捷操作） */}
      {ctxMenu && (
        <div
          style={{ left: Math.min(ctxMenu.x, window.innerWidth - 210), top: Math.min(ctxMenu.y, window.innerHeight - 270) }}
          className="fixed z-50 liquid-glass rounded-xl p-1.5 w-44 space-y-0.5 text-xs"
        >
          {ctxMenu.selectedText && ctxMenu.selectedText.trim() && (
            <>
              <button
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => navigator.clipboard.writeText(ctxMenu.selectedText!)}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-cyan-400/15 hover:bg-cyan-400/25 text-cyan-300 font-semibold cursor-pointer"
              >
                <Copy size={14} /> {tr(language, 'copySelected')}
              </button>
              <div className="my-1 border-t border-white/10" />
            </>
          )}
          <button
            onClick={() => {
              setReplyTarget(ctxMenu.msg);
              if (ctxMenu.msg.senderType === 'agent') insertMention(ctxMenu.msg.senderName);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <Reply size={14} className="text-cyan-300" /> {tr(language, 'ctxReply')}
          </button>
          <button
            onClick={() => navigator.clipboard.writeText(ctxMenu.msg.content)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <Copy size={14} className="text-slate-300" />{' '}
            {ctxMenu.selectedText && ctxMenu.selectedText.trim() ? tr(language, 'copyFullMsg') : tr(language, 'ctxCopy')}
          </button>
          {ctxMenu.msg.senderType === 'agent' && (
            <button
              onClick={() => onRegenerate(ctxMenu.msg.id)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-emerald-300 cursor-pointer"
            >
              <RefreshCw size={14} /> {tr(language, 'ctxRegen')}
            </button>
          )}
          <div className="my-1 border-t border-white/10" />
          <button
            onClick={() => {
              const recalled = onRecall(ctxMenu.msg);
              if (ctxMenu.msg.senderType === 'user' && !input) setInput(recalled);
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-amber-300 cursor-pointer"
          >
            <Undo2 size={14} /> {tr(language, 'ctxRecall')}
          </button>
          <button
            onClick={() => onDeleteMsg(ctxMenu.msg.id)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-rose-400 cursor-pointer"
          >
            <Trash2 size={14} /> {tr(language, 'ctxDelete')}
          </button>
        </div>
      )}

      {/* 专属文件右键菜单（按文件类型智能差异化：HTML/图片/代码文本/脚本/二进制） */}
      {fileCtxMenu && (() => {
        const kind = classifyFile(fileCtxMenu.filePath);
        return (
          <div
            style={{ left: Math.min(fileCtxMenu.x, window.innerWidth - 230), top: Math.min(fileCtxMenu.y, window.innerHeight - 210) }}
            className="fixed z-50 liquid-glass rounded-xl p-1.5 w-56 space-y-0.5 text-xs"
          >
            <div className="px-2.5 py-1 text-[10.5px] text-slate-400 truncate border-b border-white/10 mb-1">
              {baseName(fileCtxMenu.filePath)}
            </div>
            {kind === 'html' && (
              <>
                <button
                  onClick={() => onPreviewFile(fileCtxMenu.filePath)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-violet-300 font-semibold cursor-pointer"
                >
                  <Play size={14} /> 内置运行预览
                </button>
                <button
                  onClick={() => window.teaparty.openPath(fileCtxMenu.filePath)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-cyan-300 cursor-pointer"
                >
                  <Globe size={14} /> 用外部浏览器打开
                </button>
              </>
            )}
            {kind === 'image' && (
              <>
                <button
                  onClick={() => onPreviewFile(fileCtxMenu.filePath)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-violet-300 font-semibold cursor-pointer"
                >
                  <Eye size={14} /> 客户端内预览图片
                </button>
                <button
                  onClick={() => window.teaparty.openPath(fileCtxMenu.filePath)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-cyan-300 cursor-pointer"
                >
                  <ExternalLink size={14} /> 用系统看图程序打开
                </button>
              </>
            )}
            {(kind === 'textCode' || kind === 'script') && (
              <>
                <button
                  onClick={() => onPreviewFile(fileCtxMenu.filePath)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-violet-300 font-semibold cursor-pointer"
                >
                  <Eye size={14} /> {kind === 'script' ? '客户端内查看脚本内容' : '客户端内查看代码/文本'}
                </button>
                <button
                  onClick={() => window.teaparty.openPath(fileCtxMenu.filePath)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-cyan-300 cursor-pointer"
                >
                  <ExternalLink size={14} /> {kind === 'script' ? '用系统默认程序打开/运行' : '用系统默认程序打开'}
                </button>
              </>
            )}
            <button
              onClick={() => window.teaparty.revealInFolder(fileCtxMenu.filePath)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-emerald-300 cursor-pointer"
            >
              <FolderOpen size={14} /> {tr(language, 'ctxOpenFolder')}
            </button>
            <button
              onClick={() => navigator.clipboard.writeText(fileCtxMenu.filePath)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
            >
              <Copy size={14} /> {tr(language, 'ctxCopyPath')}
            </button>
          </div>
        );
      })()}

      {/* 顶部群成员胶囊 & 聊天头像快捷功能菜单（含个人资料与额度） */}
      {memberCtxMenu && (
        <div
          style={{
            left: Math.min(memberCtxMenu.x, window.innerWidth - 210),
            top: Math.min(memberCtxMenu.y, window.innerHeight - 240),
          }}
          className="fixed z-50 liquid-glass rounded-xl p-1.5 w-48 space-y-0.5 text-xs"
        >
          <div className="px-2.5 py-1 text-[10.5px] text-slate-400 truncate border-b border-white/10 mb-1">
            {memberCtxMenu.agent.name}
          </div>
          <button
            onClick={() => onViewProfile(memberCtxMenu.agent)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-cyan-400/10 hover:bg-cyan-400/20 text-cyan-300 font-semibold cursor-pointer"
          >
            <Eye size={14} /> {tr(language, 'profileView')}
          </button>
          <button
            onClick={() => insertMention(memberCtxMenu.agent.name)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-cyan-300 cursor-pointer"
          >
            <Reply size={14} /> @{memberCtxMenu.agent.name} {tr(language, 'memberMention')}
          </button>
          <button
            onClick={() => onSetLeader(memberCtxMenu.agent.id)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-amber-300 cursor-pointer"
          >
            <Star size={14} /> {tr(language, 'memberSetLeader')}
          </button>
          <button
            onClick={() => onEditAgent(memberCtxMenu.agent)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-slate-200 cursor-pointer"
          >
            <FileCode2 size={14} /> {tr(language, 'memberEdit')}
          </button>
          <div className="my-1 border-t border-white/10" />
          <button
            disabled={members.length <= 1}
            onClick={() => onKickMember(memberCtxMenu.agent.id)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/20 text-rose-400 disabled:text-slate-500 cursor-pointer"
          >
            <Trash2 size={14} /> {members.length > 1 ? tr(language, 'memberKick') : tr(language, 'memberKeepOne')}
          </button>
        </div>
      )}

      {/* 图片灯箱预览 */}
      {lightboxImg && (
        <div
          onClick={() => setLightboxImg(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-8 cursor-zoom-out"
        >
          <LocalImageThumb filePath={lightboxImg} className="max-w-full max-h-full rounded-2xl shadow-2xl" />
        </div>
      )}
    </div>
  );
}
