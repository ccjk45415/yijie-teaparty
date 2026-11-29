import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  X,
  FolderOpen,
  CloudDownload,
  Trash2,
  Eye,
  EyeOff,
  Check,
  Power,
  Minus,
  LogOut,
  Users,
  Star,
  Plus,
  Globe,
  Palette,
  Cpu,
  Info,
  RefreshCw,
  ExternalLink,
  Puzzle,
  BookOpen,
  Volume2,
} from 'lucide-react';
import { playSkinSound, playThinkingSound } from '../soundEngine';
import {
  AgentEngineType,
  AgentProfile,
  APP_VERSION,
  AppSettings,
  argbToHex,
  BgThemePreset,
  ChatGroup,
  CollaborationMode,
  ENGINE_META,
  GITHUB_REPO,
  LayoutDensity,
  LocalSkillItem,
  McpServerConfig,
  McpServerStatus,
  MODE_META,
  NEON_SWATCHES,
  PermissionPolicy,
  THINKING_OPTIONS,
  ThinkingStrength,
  UpdateCheckResult,
} from '../types';
import { AppLanguage, tr } from '../i18n';

export function LocalAvatar({
  agent,
  size = 36,
}: {
  agent: AgentProfile;
  size?: number;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const color = argbToHex(agent.accentColorValue);

  useEffect(() => {
    let alive = true;
    if (agent.avatarPath) {
      window.teaparty.readLocalImageDataUrl(agent.avatarPath).then((url) => {
        if (alive) setSrc(url);
      });
    } else {
      setSrc(null);
    }
    return () => {
      alive = false;
    };
  }, [agent.avatarPath]);

  return (
    <div
      style={{
        width: size,
        height: size,
        borderColor: color,
        boxShadow: agent.isBusy ? `0 0 16px ${color}` : `0 0 8px ${color}55`,
      }}
      className="rounded-full p-[2px] border-2 shrink-0 transition-shadow overflow-hidden bg-slate-900/90 flex items-center justify-center"
    >
      {src ? (
        <img src={src} alt={agent.name} className="w-full h-full object-cover rounded-full" />
      ) : (
        <div
          style={{
            background: `linear-gradient(135deg, ${color}55, #0b1228)`,
            fontSize: Math.round(size * 0.4),
          }}
          className="w-full h-full rounded-full flex items-center justify-center font-bold text-white select-none"
        >
          {(agent.name || 'A').trim().charAt(0).toUpperCase()}
        </div>
      )}
    </div>
  );
}

export function AgentEditorModal({
  existing,
  bgTheme,
  soundEnabled,
  onClose,
  onSave,
  onDelete,
}: {
  existing?: AgentProfile | null;
  bgTheme?: BgThemePreset;
  soundEnabled?: boolean;
  onClose: () => void;
  onSave: (profile: AgentProfile) => void;
  onDelete?: (id: string) => void;
}) {
  const isNew = !existing;
  const [name, setName] = useState(existing?.name || '');
  const [roleTitle, setRoleTitle] = useState(existing?.roleTitle || 'AI 助手');
  const [avatarPath, setAvatarPath] = useState<string | null>(existing?.avatarPath || null);
  const [accentColorValue, setAccentColorValue] = useState(existing?.accentColorValue || NEON_SWATCHES[0]);
  const [engineType, setEngineType] = useState<AgentEngineType>(existing?.engineType || 'dshOpenCode');
  const [modelName, setModelName] = useState(existing?.modelName || ENGINE_META.dshOpenCode.models[0]);
  const [thinkingStrength, setThinkingStrength] = useState<ThinkingStrength>(existing?.thinkingStrength || 'medium');
  const [baseUrl, setBaseUrl] = useState(
    existing?.baseUrl || ENGINE_META[existing?.engineType || 'dshOpenCode'].defaultBaseUrl || 'https://opencode.ai/zen/go/v1'
  );
  const [apiKey, setApiKey] = useState(existing?.apiKey || '');
  const [dshProfile, setDshProfile] = useState(existing?.dshProfile || 'headless');
  const [dshPatchPath, setDshPatchPath] = useState(existing?.dshPatchPath || '');
  const [dshProfilesList, setDshProfilesList] = useState<string[]>(['headless']);
  const [systemPrompt, setSystemPrompt] = useState(existing?.systemPrompt || '');
  const [permissionPolicy, setPermissionPolicy] = useState<PermissionPolicy>(existing?.permissionPolicy || 'askOnWrite');
  const [skills, setSkills] = useState({
    fileSystem: existing?.skills?.fileSystem ?? true,
    terminal: existing?.skills?.terminal ?? true,
    browser: existing?.skills?.browser ?? true,
    desktopControl: existing?.skills?.desktopControl ?? true,
    adb: existing?.skills?.adb ?? true,
    codeSearch: existing?.skills?.codeSearch ?? true,
    webFetch: existing?.skills?.webFetch ?? true,
    gitTools: existing?.skills?.gitTools ?? true,
    systemClipboard: existing?.skills?.systemClipboard ?? true,
    mcpPlugins: existing?.skills?.mcpPlugins ?? true,
    localSkills: existing?.skills?.localSkills ?? true,
  });

  useEffect(() => {
    if (engineType === 'dshCli') {
      window.teaparty.listDshProfiles().then((list) => {
        if (Array.isArray(list) && list.length) setDshProfilesList(list);
      });
    }
  }, [engineType]);
  const [hideKey, setHideKey] = useState(true);
  const [remoteModels, setRemoteModels] = useState<string[]>(existing?.modelPresets || []);
  const [fetchMsg, setFetchMsg] = useState('');
  const [fetching, setFetching] = useState(false);

  const accent = argbToHex(accentColorValue);
  const presets = Array.from(new Set([...ENGINE_META[engineType].models, ...remoteModels]));

  const handleFetchModels = async () => {
    setFetching(true);
    setFetchMsg('拉取中...');
    const res = await window.teaparty.fetchApiModels(baseUrl, apiKey);
    setFetching(false);
    if (res.models?.length) {
      setRemoteModels(res.models);
      setFetchMsg(`已拉取 ${res.models.length} 个模型！`);
    } else {
      setFetchMsg(`失败：${res.error || '无返回'}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="liquid-glass rounded-2xl w-[660px] max-h-[88vh] flex flex-col p-5"
        style={{ borderColor: `${accent}70`, boxShadow: `0 0 36px ${accent}28` }}
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2 font-bold text-base">
            <Sparkles size={18} style={{ color: accent }} />
            <span>{isNew ? '召唤新智能体' : `编辑智能体档案 · ${existing.name}`}</span>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-center gap-1.5">
              <button
                onClick={async () => {
                  const files = await window.teaparty.pickImages();
                  if (files.length) setAvatarPath(files[0]);
                }}
                className="cursor-pointer hover:scale-105 transition-transform"
                title="点击更换头像"
              >
                <LocalAvatar
                  agent={{
                    ...(existing || ({} as any)),
                    id: existing?.id || 'tmp',
                    name: name || 'AI',
                    avatarPath,
                    accentColorValue,
                  }}
                  size={68}
                />
              </button>
              {avatarPath && (
                <button
                  onClick={() => setAvatarPath(null)}
                  className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                >
                  清除头像
                </button>
              )}
            </div>
            <div className="flex-1 space-y-2.5">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="智能体名称（例如：基米奈 / 防御龙 / 大肥鱼）"
                className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 focus:border-cyan-400 outline-none text-sm"
              />
              <input
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="角色定位头衔"
                className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 focus:border-cyan-400 outline-none text-sm"
              />
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-2">专属霓虹主题色</div>
            <div className="flex items-center gap-2.5">
              {NEON_SWATCHES.map((hex) => {
                const c = argbToHex(hex);
                const sel = hex === accentColorValue;
                return (
                  <button
                    key={hex}
                    onClick={() => setAccentColorValue(hex)}
                    style={{ background: c, boxShadow: sel ? `0 0 12px ${c}` : 'none' }}
                    className={`w-7 h-7 rounded-full cursor-pointer border-2 ${sel ? 'border-white scale-110' : 'border-transparent'}`}
                  />
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs text-slate-400 mb-1">底层引擎 / 账号类型</div>
              <select
                value={engineType}
                onChange={(e) => {
                  const next = e.target.value as AgentEngineType;
                  setEngineType(next);
                  setModelName(ENGINE_META[next].models[0]);
                  if (ENGINE_META[next].defaultBaseUrl) {
                    setBaseUrl(ENGINE_META[next].defaultBaseUrl!);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#0c1428] border border-white/15 text-sm outline-none"
              >
                {(Object.keys(ENGINE_META) as AgentEngineType[]).map((k) => (
                  <option key={k} value={k}>
                    {ENGINE_META[k].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="text-xs text-slate-400 mb-1">执行安全策略</div>
              <select
                value={permissionPolicy}
                onChange={(e) => setPermissionPolicy(e.target.value as PermissionPolicy)}
                className="w-full px-3 py-2 rounded-xl bg-[#0c1428] border border-white/15 text-sm outline-none"
              >
                <option value="readOnly">只读观察</option>
                <option value="askOnWrite">危险操作审批</option>
                <option value="autoRun">全自动托管</option>
              </select>
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1">模型 ID（支持手填任意模型）</div>
            <input
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 focus:border-cyan-400 outline-none text-sm"
            />
            <div className="flex flex-wrap gap-1.5 mt-2 max-h-24 overflow-y-auto">
              {presets.map((m) => (
                <button
                  key={m}
                  onClick={() => setModelName(m)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition ${
                    modelName === m
                      ? 'bg-cyan-400/20 border-cyan-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5">思考强度</div>
            <div className="grid grid-cols-5 gap-2">
              {THINKING_OPTIONS.map((opt) => {
                const sel = thinkingStrength === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => {
                      setThinkingStrength(opt.value);
                      playThinkingSound(bgTheme, opt.value, soundEnabled);
                    }}
                    style={sel ? { borderColor: accent, background: `${accent}33` } : undefined}
                    className={`py-2 rounded-xl text-xs border cursor-pointer transition ${
                      sel ? 'text-white font-bold' : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {(engineType === 'dshOpenCode' || engineType === 'customApi') && (
            <div className="space-y-2.5 p-3 rounded-xl bg-black/25 border border-white/10">
              <div className="text-[11px] text-cyan-300 font-semibold">
                {engineType === 'dshOpenCode'
                  ? 'OpenCode GO 接口配置（默认 https://opencode.ai/zen/go/v1）'
                  : '自定义 OpenAI 兼容 API 地址与密钥'}
              </div>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={
                  engineType === 'dshOpenCode'
                    ? 'https://opencode.ai/zen/go/v1'
                    : 'https://your-api-endpoint.com/v1'
                }
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-xs outline-none"
              />
              <div className="flex gap-2">
                <input
                  type={hideKey ? 'password' : 'text'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="API Key（仅保存在本机）"
                  className="flex-1 px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-xs outline-none"
                />
                <button
                  onClick={() => setHideKey(!hideKey)}
                  className="px-2.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 cursor-pointer"
                >
                  {hideKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  disabled={fetching}
                  onClick={handleFetchModels}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-400/15 border border-cyan-400/40 text-cyan-300 text-xs cursor-pointer hover:bg-cyan-400/25"
                >
                  <CloudDownload size={14} />
                  <span>{fetching ? '拉取中...' : '从 API 拉取全部可用模型'}</span>
                </button>
                {fetchMsg && <span className="text-xs text-cyan-300">{fetchMsg}</span>}
              </div>
            </div>
          )}

          {engineType === 'dshCli' && (
            <div className="space-y-2.5 p-3 rounded-xl bg-black/25 border border-white/10">
              <div className="text-[11px] text-violet-300 font-semibold">
                DeepSeek Harness (dsh headless) 桥接配置 · 自动复用该 Profile 下已安装的 DSH 插件
              </div>
              <input
                value={dshProfile}
                onChange={(e) => setDshProfile(e.target.value)}
                placeholder="DSH Profile 名称（推荐 headless，或你在 ~/.dsh/profiles 里的配置名）"
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-xs outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {dshProfilesList.map((p) => (
                  <button
                    key={p}
                    onClick={() => setDshProfile(p)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition ${
                      dshProfile === p
                        ? 'bg-violet-400/25 border-violet-400 text-white font-semibold'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                value={dshPatchPath}
                onChange={(e) => setDshPatchPath(e.target.value)}
                placeholder="可选：额外 --patch 补丁 YAML 路径（留空则仅加载该 Profile）"
                className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/15 text-xs outline-none"
              />
            </div>
          )}

          <div>
            <div className="text-xs text-slate-400 mb-1.5">智能体技能与插件矩阵（内置技能 + 第三方插件）</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['fileSystem', '文件读写'],
                  ['terminal', '终端指令'],
                  ['codeSearch', '代码搜索'],
                  ['webFetch', '联网搜索与网页抓取'],
                  ['gitTools', 'Git 版本控制'],
                  ['browser', '浏览器'],
                  ['desktopControl', '电脑控制'],
                  ['adb', 'ADB 安卓'],
                  ['systemClipboard', '系统与剪贴板'],
                  ['mcpPlugins', '第三方 MCP 插件'],
                  ['localSkills', '本地 SKILL.md 技能'],
                ] as const
              ).map(([k, label]) => {
                const on = Boolean(skills[k]);
                return (
                  <button
                    key={k}
                    onClick={() => setSkills({ ...skills, [k]: !on })}
                    className={`px-3 py-1.5 rounded-xl text-xs border cursor-pointer transition ${
                      on
                        ? 'bg-emerald-400/20 border-emerald-400/60 text-emerald-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                  >
                    {on ? '✓ ' : ''}
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1">专属人设提示词 (System Prompt)</div>
            <textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 focus:border-cyan-400 outline-none text-xs leading-relaxed"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-white/10">
          {!isNew && onDelete ? (
            <button
              onClick={() => {
                onDelete(existing.id);
                onClose();
              }}
              className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 size={14} /> 移除此 AI
            </button>
          ) : (
            <div />
          )}
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer">
              取消
            </button>
            <button
              onClick={() => {
                onSave({
                  id: existing?.id || `agent-${crypto.randomUUID().slice(0, 8)}`,
                  name: name.trim() || '未命名智能体',
                  roleTitle: roleTitle.trim() || 'AI 助手',
                  avatarPath,
                  accentColorValue,
                  engineType,
                  modelName: modelName.trim() || ENGINE_META[engineType].models[0],
                  modelPresets: presets,
                  thinkingStrength,
                  systemPrompt: systemPrompt.trim(),
                  baseUrl: baseUrl.trim(),
                  apiKey: apiKey.trim(),
                  dshProfile: dshProfile.trim() || 'headless',
                  dshPatchPath: dshPatchPath.trim(),
                  skills,
                  permissionPolicy,
                });
                onClose();
              }}
              style={{ background: accent }}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold text-slate-950 cursor-pointer hover:opacity-90"
            >
              <Check size={15} /> {isNew ? '召唤入座' : '保存配置'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CreateGroupModal({
  agents,
  onClose,
  onCreate,
}: {
  agents: AgentProfile[];
  onClose: () => void;
  onCreate: (p: {
    name: string;
    description: string;
    workspacePath: string;
    memberIds: string[];
    mode: CollaborationMode;
  }) => void;
}) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [ws, setWs] = useState('');
  const [mode, setMode] = useState<CollaborationMode>('normalChat');
  const [selected, setSelected] = useState<string[]>(agents.map((a) => a.id));

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[500px] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="font-bold text-base">建立新的茶话群组</span>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="群组名称（如：摸鱼吹水群 / 全栈突击队）"
          className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-sm outline-none"
        />
        <input
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="群组简介（可选）"
          className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-sm outline-none"
        />
        <div className="flex gap-2">
          <input
            value={ws}
            onChange={(e) => setWs(e.target.value)}
            placeholder="绑定本地工作区目录"
            className="flex-1 px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-xs outline-none"
          />
          <button
            onClick={async () => {
              const d = await window.teaparty.pickDirectory();
              if (d) setWs(d);
            }}
            className="px-3 rounded-xl bg-white/10 hover:bg-white/15 text-cyan-300 cursor-pointer"
          >
            <FolderOpen size={16} />
          </button>
        </div>
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as CollaborationMode)}
          className="w-full px-3 py-2 rounded-xl bg-[#0c1428] border border-white/15 text-sm outline-none"
        >
          {(Object.keys(MODE_META) as CollaborationMode[]).map((k) => (
            <option key={k} value={k}>
              {MODE_META[k].label} · {MODE_META[k].desc}
            </option>
          ))}
        </select>
        <div>
          <div className="text-xs text-slate-400 mb-2">邀请入群的 AI</div>
          <div className="flex flex-wrap gap-2">
            {agents.map((a) => {
              const on = selected.includes(a.id);
              return (
                <button
                  key={a.id}
                  onClick={() =>
                    setSelected((prev) =>
                      on ? (prev.length > 1 ? prev.filter((id) => id !== a.id) : prev) : [...prev, a.id]
                    )
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs border cursor-pointer ${
                    on ? 'bg-cyan-400/20 border-cyan-400 text-white' : 'bg-white/5 border-white/10 text-slate-400'
                  }`}
                >
                  {a.name}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 text-xs text-slate-300 cursor-pointer">
            取消
          </button>
          <button
            onClick={() => {
              onCreate({
                name: name.trim() || '新建异界议事厅',
                description: desc.trim(),
                workspacePath: ws.trim(),
                memberIds: selected,
                mode,
              });
              onClose();
            }}
            className="px-5 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            开启群组
          </button>
        </div>
      </div>
    </div>
  );
}

export function InviteMembersModal({
  group,
  agents,
  onClose,
  onToggleMember,
  onSetLeader,
  onNewAgent,
}: {
  group: ChatGroup;
  agents: AgentProfile[];
  onClose: () => void;
  onToggleMember: (id: string) => void;
  onSetLeader: (id: string) => void;
  onNewAgent: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[480px] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 font-bold">
            <Users size={18} className="text-violet-400" />
            <span>群成员调度 · {group.name}</span>
          </div>
          <button
            onClick={() => {
              onClose();
              onNewAgent();
            }}
            className="flex items-center gap-1 text-xs text-cyan-300 hover:underline cursor-pointer"
          >
            <Plus size={14} /> 新建 AI
          </button>
        </div>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {agents.map((a) => {
            const inGroup = group.memberAgentIds.includes(a.id);
            const isLeader = group.leaderAgentId === a.id;
            return (
              <div
                key={a.id}
                className="flex items-center gap-3 p-2.5 rounded-xl bg-black/30 border border-white/10"
              >
                <LocalAvatar agent={a} size={34} />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm truncate">{a.name}</div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {ENGINE_META[a.engineType].shortTag} · {a.modelName}
                  </div>
                </div>
                {inGroup && (
                  <button
                    onClick={() => onSetLeader(a.id)}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-lg cursor-pointer ${
                      isLeader ? 'text-amber-300 bg-amber-400/15' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Star size={12} /> {isLeader ? '队长' : '设队长'}
                  </button>
                )}
                <button
                  onClick={() => onToggleMember(a.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    inGroup ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/50' : 'bg-white/5 text-slate-400'
                  }`}
                >
                  {inGroup ? '在群中' : '邀请'}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex justify-end">
          <button onClick={onClose} className="px-5 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer">
            完成
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsModal({
  settings,
  onClose,
  onSave,
}: {
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
}) {
  const [form, setForm] = useState<AppSettings>({
    language: 'zh-CN',
    bgTheme: 'aurora',
    showTechGrid: true,
    layoutDensity: 'standard',
    maxToolRounds: 20,
    orchestrateAutoRework: false,
    orchestrateMaxReworkRounds: 3,
    githubRepo: GITHUB_REPO,
    mcpServers: [],
    skillDirs: ['~/.dsh/skills', '~/.gemini/config/skills', '~/.yijie_teaparty/skills', '~/.claude/skills'],
    disabledSkillIds: [],
    ...settings,
  });
  const [tab, setTab] = useState<'general' | 'appearance' | 'engines' | 'plugins' | 'about'>('general');
  const [checking, setChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [mcpStatuses, setMcpStatuses] = useState<McpServerStatus[]>([]);
  const [syncingMcp, setSyncingMcp] = useState(false);
  const [showJsonImport, setShowJsonImport] = useState(false);
  const [mcpJsonInput, setMcpJsonInput] = useState(
    '{\n  "mcpServers": {\n    "filesystem": {\n      "command": "npx",\n      "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/Projects"]\n    }\n  }\n}'
  );
  const [mcpImportErr, setMcpImportErr] = useState('');
  const [localSkills, setLocalSkills] = useState<LocalSkillItem[]>([]);
  const [scanningSkills, setScanningSkills] = useState(false);
  const [customSkillDir, setCustomSkillDir] = useState('');
  const lang = form.language || 'zh-CN';

  useEffect(() => {
    if (tab === 'plugins') {
      window.teaparty.getMcpStatuses(form.mcpServers || []).then((st) => {
        if (Array.isArray(st)) setMcpStatuses(st);
      });
      setScanningSkills(true);
      window.teaparty.scanLocalSkills(form.skillDirs).then((list) => {
        setLocalSkills(Array.isArray(list) ? list : []);
        setScanningSkills(false);
      });
    }
  }, [tab]);

  const handleSyncMcp = async (targetServers?: McpServerConfig[]) => {
    setSyncingMcp(true);
    const list = targetServers ?? form.mcpServers ?? [];
    const st = await window.teaparty.syncMcpServers(list);
    setMcpStatuses(Array.isArray(st) ? st : []);
    setSyncingMcp(false);
  };

  const handleImportMcpJson = () => {
    setMcpImportErr('');
    try {
      const parsed = JSON.parse(mcpJsonInput);
      const map = parsed?.mcpServers && typeof parsed.mcpServers === 'object' ? parsed.mcpServers : parsed;
      const incoming: McpServerConfig[] = [];
      for (const [key, val] of Object.entries(map || {})) {
        const cfg = val as any;
        if (!cfg || typeof cfg !== 'object' || !cfg.command) continue;
        incoming.push({
          id: key,
          name: cfg.name || key,
          enabled: cfg.disabled === true ? false : true,
          command: String(cfg.command),
          args: Array.isArray(cfg.args) ? cfg.args.map(String) : [],
          env: cfg.env && typeof cfg.env === 'object' ? cfg.env : undefined,
        });
      }
      if (!incoming.length) {
        setMcpImportErr('未识别到包含 command 字段的 MCP 服务器配置');
        return;
      }
      const merged = [...(form.mcpServers || [])];
      for (const item of incoming) {
        const idx = merged.findIndex((x) => x.id === item.id);
        if (idx >= 0) merged[idx] = item;
        else merged.push(item);
      }
      setForm({ ...form, mcpServers: merged });
      setShowJsonImport(false);
      handleSyncMcp(merged);
    } catch (e: any) {
      setMcpImportErr(`JSON 格式错误：${e?.message || e}`);
    }
  };

  const handleScanSkills = async (dirs?: string[]) => {
    setScanningSkills(true);
    const list = await window.teaparty.scanLocalSkills(dirs ?? form.skillDirs);
    setLocalSkills(Array.isArray(list) ? list : []);
    setScanningSkills(false);
  };

  const handleCheckUpdate = async () => {
    setChecking(true);
    const res = await window.teaparty.checkUpdate(form.githubRepo || GITHUB_REPO);
    setUpdateInfo(res);
    setChecking(false);
  };

  const tabs = [
    { id: 'general' as const, label: tr(lang, 'tabGeneral'), icon: Globe },
    { id: 'appearance' as const, label: tr(lang, 'tabAppearance'), icon: Palette },
    { id: 'engines' as const, label: tr(lang, 'tabEngines'), icon: Cpu },
    { id: 'plugins' as const, label: tr(lang, 'tabPlugins'), icon: Puzzle },
    { id: 'about' as const, label: tr(lang, 'tabAbout'), icon: Info },
  ];

  const bgThemes: { id: BgThemePreset; name: string; desc: string; preview: string }[] = [
    { id: 'aurora', name: '🌌 星穹极光', desc: '水晶风铃 · 青紫流体', preview: 'from-cyan-500/45 via-slate-900 to-violet-600/45' },
    { id: 'daylight', name: '☀️ 晨曦白昼', desc: '清脆水滴 · 浅色玻璃', preview: 'from-sky-300/80 via-blue-100 to-violet-200/80 text-slate-900' },
    { id: 'teahouse', name: '🍵 暖灯茶馆', desc: '温润陶瓷 · 琥珀暖金', preview: 'from-amber-600/45 via-stone-900 to-orange-950/80' },
    { id: 'sakura', name: '🌸 樱花幻境', desc: '日式铃音 · 粉紫霞光', preview: 'from-pink-400/45 via-indigo-950 to-amber-400/30' },
    { id: 'cyber', name: '⚡ 深渊赛博', desc: '合成脉冲 · 霓虹品红', preview: 'from-pink-500/45 via-purple-950 to-cyan-500/45' },
    { id: 'obsidian', name: '🖤 极简曜石', desc: '静音微触 · 纯粹暗灰', preview: 'from-slate-700 via-slate-950 to-black' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[720px] h-[540px] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <span className="font-bold text-base">
            {tr(lang, 'appName')} · {tr(lang, 'settingsTitle')}
          </span>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* 左侧分类导航 */}
          <div className="w-44 border-r border-white/10 p-3 space-y-1 bg-black/20 shrink-0">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium cursor-pointer transition ${
                    active
                      ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/45'
                      : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon size={15} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* 右侧设置内容区 */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {tab === 'general' && (
              <>
                <div>
                  <div className="text-xs text-slate-400 mb-2">{tr(lang, 'languageLabel')}</div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        ['zh-CN', '简体中文'],
                        ['ja-JP', '日本語'],
                        ['en-US', 'English'],
                      ] as const
                    ).map(([code, title]) => {
                      const sel = (form.language || 'zh-CN') === code;
                      return (
                        <button
                          key={code}
                          onClick={() => setForm({ ...form, language: code })}
                          className={`py-2.5 rounded-xl text-xs border cursor-pointer transition ${
                            sel
                              ? 'bg-cyan-400/20 border-cyan-400 text-white font-bold'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {title}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="block text-xs text-slate-400">
                  {tr(lang, 'userNameLabel')}
                  <input
                    value={form.userName}
                    onChange={(e) => setForm({ ...form, userName: e.target.value })}
                    className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/15 focus:border-cyan-400 text-sm text-white outline-none"
                  />
                </label>

                <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-white">{tr(lang, 'maxToolRoundsTitle')}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {tr(lang, 'maxToolRoundsDesc')}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={form.maxToolRounds ?? 20}
                      onChange={(e) => {
                        const v = parseInt(e.target.value, 10);
                        setForm({ ...form, maxToolRounds: Number.isNaN(v) || v < 0 ? 0 : v });
                      }}
                      className="w-24 px-3 py-1.5 rounded-lg bg-black/45 border border-white/15 focus:border-cyan-400 text-sm font-mono text-cyan-200 text-center outline-none shrink-0"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { v: 10, label: '10 次' },
                      { v: 20, label: '20 次（默认）' },
                      { v: 50, label: '50 次' },
                      { v: 100, label: '100 次' },
                      { v: 0, label: '0（无限）' },
                    ].map((opt) => {
                      const active = (form.maxToolRounds ?? 20) === opt.v;
                      return (
                        <button
                          key={opt.v}
                          onClick={() => setForm({ ...form, maxToolRounds: opt.v })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition ${
                            active
                              ? 'bg-cyan-400/20 border-cyan-400 text-white font-bold'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2.5">
                  <div>
                    <div className="text-xs font-semibold text-white">{tr(lang, 'autoReworkTitle')}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {tr(lang, 'autoReworkDesc')}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setForm({ ...form, orchestrateAutoRework: false })}
                      className={`p-2.5 rounded-xl text-left border cursor-pointer transition ${
                        !form.orchestrateAutoRework
                          ? 'bg-cyan-400/20 border-cyan-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{tr(lang, 'reworkManual')}</div>
                      <div className="text-[10.5px] text-slate-400 mt-0.5">{tr(lang, 'reworkManualDesc')}</div>
                    </button>
                    <button
                      onClick={() => setForm({ ...form, orchestrateAutoRework: true })}
                      className={`p-2.5 rounded-xl text-left border cursor-pointer transition ${
                        form.orchestrateAutoRework
                          ? 'bg-emerald-400/20 border-emerald-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{tr(lang, 'reworkAuto')}</div>
                      <div className="text-[10.5px] text-slate-400 mt-0.5">{tr(lang, 'reworkAutoDesc')}</div>
                    </button>
                  </div>
                  {form.orchestrateAutoRework && (
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-emerald-300">{tr(lang, 'reworkMaxTitle')}</div>
                          <div className="text-[10.5px] text-slate-400">{tr(lang, 'reworkMaxDesc')}</div>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={form.orchestrateMaxReworkRounds ?? 3}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            setForm({ ...form, orchestrateMaxReworkRounds: Number.isNaN(v) || v < 0 ? 0 : v });
                          }}
                          className="w-20 px-2.5 py-1 rounded-lg bg-black/45 border border-white/15 focus:border-emerald-400 text-xs font-mono text-emerald-200 text-center outline-none shrink-0"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { v: 2, label: '2 轮' },
                          { v: 3, label: '3 轮（默认）' },
                          { v: 5, label: '5 轮' },
                          { v: 10, label: '10 轮' },
                          { v: 0, label: '0（无限）' },
                        ].map((opt) => {
                          const active = (form.orchestrateMaxReworkRounds ?? 3) === opt.v;
                          return (
                            <button
                              key={opt.v}
                              onClick={() => setForm({ ...form, orchestrateMaxReworkRounds: opt.v })}
                              className={`px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition ${
                                active
                                  ? 'bg-emerald-400/20 border-emerald-400 text-white font-bold'
                                  : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/30'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'appearance' && (
              <>
                <div>
                  <div className="text-xs text-slate-400 mb-2">{tr(lang, 'bgThemeLabel')}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {bgThemes.map((bt) => {
                      const sel = (form.bgTheme || 'aurora') === bt.id && !form.customBgPath;
                      const isLightCard = bt.id === 'daylight';
                      return (
                        <button
                          key={bt.id}
                          onClick={() => {
                            setForm({ ...form, bgTheme: bt.id, customBgPath: null });
                            playSkinSound(bt.id, 'themeSwitch', form.soundEnabled !== false);
                          }}
                          className={`p-2.5 rounded-xl border text-left cursor-pointer transition bg-gradient-to-br ${bt.preview} ${
                            sel ? 'border-cyan-400 ring-1 ring-cyan-400/70 scale-[1.01]' : 'border-white/15 hover:border-white/40'
                          }`}
                        >
                          <div className={`text-xs font-bold ${isLightCard ? '!text-slate-900' : 'text-white'}`}>
                            {bt.name}
                          </div>
                          <div className={`text-[10px] mt-0.5 ${isLightCard ? '!text-slate-600' : 'text-slate-300/80'}`}>
                            {bt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">{tr(lang, 'customBgLabel')}</div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {form.customBgPath || tr(lang, 'noCustomBg')}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={async () => {
                        const imgs = await window.teaparty.pickImages();
                        if (imgs.length) setForm({ ...form, customBgPath: imgs[0] });
                      }}
                      className="px-3 py-1.5 rounded-lg bg-cyan-400/20 border border-cyan-400/45 text-cyan-200 text-xs cursor-pointer"
                    >
                      {tr(lang, 'pickBg')}
                    </button>
                    {form.customBgPath && (
                      <button
                        onClick={() => setForm({ ...form, customBgPath: null })}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 text-slate-300 text-xs cursor-pointer"
                      >
                        {tr(lang, 'clearBg')}
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                    <span>{tr(lang, 'opacityLabel')}</span>
                    <span className="text-cyan-300 font-mono">{Math.round((form.glassOpacity ?? 0.78) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={0.92}
                    step={0.01}
                    value={form.glassOpacity ?? 0.65}
                    onChange={(e) => setForm({ ...form, glassOpacity: parseFloat(e.target.value) })}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/25 border border-white/10 cursor-pointer">
                    <span className="text-xs text-slate-200">{tr(lang, 'showGridLabel')}</span>
                    <input
                      type="checkbox"
                      checked={form.showTechGrid !== false}
                      onChange={(e) => setForm({ ...form, showTechGrid: e.target.checked })}
                      className="accent-cyan-400 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-xl bg-black/25 border border-white/10 cursor-pointer">
                    <span className="text-xs text-slate-200">{tr(lang, 'ambientMotionLabel')}</span>
                    <input
                      type="checkbox"
                      checked={form.ambientMotion !== false}
                      onChange={(e) => setForm({ ...form, ambientMotion: e.target.checked })}
                      className="accent-cyan-400 w-4 h-4"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between p-3 rounded-xl bg-black/25 border border-white/10">
                  <label className="flex items-center gap-2.5 cursor-pointer flex-1">
                    <input
                      type="checkbox"
                      checked={form.soundEnabled !== false}
                      onChange={(e) => setForm({ ...form, soundEnabled: e.target.checked })}
                      className="accent-cyan-400 w-4 h-4"
                    />
                    <div>
                      <div className="text-xs text-slate-200 font-semibold">{tr(lang, 'soundEnabledTitle')}</div>
                      <div className="text-[10.5px] text-slate-400">{tr(lang, 'soundEnabledDesc')}</div>
                    </div>
                  </label>
                  <button
                    onClick={() => playSkinSound(form.bgTheme || 'aurora', 'themeSwitch', true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-400/15 border border-cyan-400/40 text-cyan-200 text-[11px] hover:bg-cyan-400/25 cursor-pointer shrink-0"
                  >
                    <Volume2 size={13} /> {tr(lang, 'testSoundBtn')}
                  </button>
                </div>

                <div>
                  <div className="text-xs text-slate-400 mb-2">{tr(lang, 'layoutDensityLabel')}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['compact', tr(lang, 'densityCompact')],
                        ['standard', tr(lang, 'densityStandard')],
                        ['spacious', tr(lang, 'densitySpacious')],
                      ] as [LayoutDensity, string][]
                    ).map(([d, label]) => {
                      const sel = (form.layoutDensity || 'standard') === d;
                      return (
                        <button
                          key={d}
                          onClick={() => setForm({ ...form, layoutDensity: d })}
                          className={`py-2 rounded-xl text-xs border cursor-pointer ${
                            sel ? 'bg-cyan-400/20 border-cyan-400 text-white font-bold' : 'bg-white/5 border-white/10 text-slate-400'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {tab === 'engines' && (
              <div className="space-y-3">
                <label className="block text-xs text-slate-400">
                  Antigravity CLI (agy) 路径
                  <input
                    value={form.agyPath}
                    onChange={(e) => setForm({ ...form, agyPath: e.target.value })}
                    placeholder="agy"
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-xs text-white outline-none"
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Codex CLI 路径
                  <input
                    value={form.codexPath}
                    onChange={(e) => setForm({ ...form, codexPath: e.target.value })}
                    placeholder="codex"
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-xs text-white outline-none"
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  DSH CLI 路径
                  <input
                    value={form.dshPath}
                    onChange={(e) => setForm({ ...form, dshPath: e.target.value })}
                    placeholder="dsh"
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-xs text-white outline-none"
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  ADB 路径（安卓控制）
                  <input
                    value={form.adbPath}
                    onChange={(e) => setForm({ ...form, adbPath: e.target.value })}
                    placeholder="adb"
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-xs text-white outline-none"
                  />
                </label>
              </div>
            )}

            {tab === 'plugins' && (
              <div className="space-y-5">
                {/* 1. 标准 MCP 第三方插件 */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                        <Puzzle size={14} /> 标准 MCP 第三方插件 (Model Context Protocol)
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        兼容 Cursor / Claude / Antigravity / DSH 的 mcpServers JSON 格式，接入后 OpenCode GO 与自定义 API 全员可用
                      </div>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        onClick={() => setShowJsonImport(!showJsonImport)}
                        className="px-2.5 py-1.5 rounded-lg bg-cyan-400/20 border border-cyan-400/45 text-cyan-200 text-[11px] font-semibold cursor-pointer hover:bg-cyan-400/30"
                      >
                        + 导入 JSON
                      </button>
                      <button
                        disabled={syncingMcp}
                        onClick={() => handleSyncMcp()}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/15 text-slate-200 text-[11px] cursor-pointer hover:bg-white/10"
                      >
                        <RefreshCw size={12} className={syncingMcp ? 'animate-spin' : ''} />
                        {syncingMcp ? '连接中...' : '测试连接'}
                      </button>
                    </div>
                  </div>

                  {showJsonImport && (
                    <div className="p-3 rounded-xl bg-black/40 border border-cyan-400/35 space-y-2">
                      <textarea
                        value={mcpJsonInput}
                        onChange={(e) => setMcpJsonInput(e.target.value)}
                        rows={6}
                        className="w-full p-2.5 rounded-lg bg-black/50 border border-white/15 text-[11px] font-mono text-cyan-100 outline-none"
                      />
                      {mcpImportErr && <div className="text-[11px] text-rose-400">{mcpImportErr}</div>}
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setShowJsonImport(false)}
                          className="px-3 py-1 rounded-lg text-[11px] text-slate-400 cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          onClick={handleImportMcpJson}
                          className="px-3.5 py-1 rounded-lg bg-cyan-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                        >
                          导入并连接测试
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 常用 MCP 插件一键预设模板库 */}
                  <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                    <div className="text-[11px] text-slate-300 font-semibold">✨ 常用 MCP 插件一键预设（点选自动填入模板）</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          {
                            label: 'Chrome DevTools',
                            desc: '前端调试：读控制台报错、DOM 与性能',
                            json: {
                              mcpServers: {
                                'chrome-devtools': {
                                  command: 'npx',
                                  args: ['-y', 'chrome-devtools-mcp@latest'],
                                },
                              },
                            },
                          },
                          {
                            label: 'Playwright 浏览器',
                            desc: '自动操控浏览器打开网页、点击与截图验证',
                            json: {
                              mcpServers: {
                                playwright: {
                                  command: 'npx',
                                  args: ['-y', '@playwright/mcp@latest'],
                                },
                              },
                            },
                          },
                          {
                            label: 'Filesystem 文件系统',
                            desc: '跨目录安全读写指定文件夹',
                            json: {
                              mcpServers: {
                                filesystem: {
                                  command: 'npx',
                                  args: ['-y', '@modelcontextprotocol/server-filesystem', 'D:/Projects'],
                                },
                              },
                            },
                          },
                          {
                            label: 'Fetch 网页抓取',
                            desc: '高质量抓取任意网页转 Markdown（需 uvx）',
                            json: {
                              mcpServers: {
                                fetch: {
                                  command: 'uvx',
                                  args: ['mcp-server-fetch'],
                                },
                              },
                            },
                          },
                          {
                            label: 'GitHub 仓库',
                            desc: '读写 Issue、PR 与仓库代码（需填 Token）',
                            json: {
                              mcpServers: {
                                github: {
                                  command: 'npx',
                                  args: ['-y', '@modelcontextprotocol/server-github'],
                                  env: { GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_请替换为你的Token' },
                                },
                              },
                            },
                          },
                          {
                            label: 'MCP Toolbox (数据库)',
                            desc: '安全查询数据库（配合危险操作审批）',
                            json: {
                              mcpServers: {
                                'mcp-toolbox': {
                                  command: 'toolbox',
                                  args: ['--tools-file', 'tools.yaml', '--stdio'],
                                },
                              },
                            },
                          },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.label}
                          title={preset.desc}
                          onClick={() => {
                            setMcpJsonInput(JSON.stringify(preset.json, null, 2));
                            setShowJsonImport(true);
                            setMcpImportErr('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-cyan-400/10 border border-cyan-400/30 text-[11px] text-cyan-200 hover:bg-cyan-400/20 cursor-pointer transition"
                        >
                          + {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(form.mcpServers || []).length === 0 ? (
                    <div className="p-3 rounded-xl bg-black/25 border border-white/10 text-[11px] text-slate-400">
                      暂未配置第三方 MCP 插件。点击右上角「+ 导入 JSON」即可粘贴标准 mcpServers 配置。
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(form.mcpServers || []).map((srv) => {
                        const st = mcpStatuses.find((x) => x.id === srv.id);
                        const isConn = st?.status === 'connected';
                        const isErr = st?.status === 'error';
                        return (
                          <div key={srv.id} className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    !srv.enabled
                                      ? 'bg-slate-500'
                                      : isConn
                                        ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                                        : isErr
                                          ? 'bg-rose-400'
                                          : 'bg-amber-400'
                                  }`}
                                />
                                <span className="text-xs font-bold text-white truncate">{srv.name}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 font-mono truncate">
                                  {srv.command} {(srv.args || []).join(' ')}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <input
                                  type="checkbox"
                                  checked={srv.enabled !== false}
                                  onChange={(e) => {
                                    const next = (form.mcpServers || []).map((x) =>
                                      x.id === srv.id ? { ...x, enabled: e.target.checked } : x
                                    );
                                    setForm({ ...form, mcpServers: next });
                                  }}
                                  className="accent-cyan-400 cursor-pointer"
                                />
                                <button
                                  onClick={() => {
                                    const next = (form.mcpServers || []).filter((x) => x.id !== srv.id);
                                    setForm({ ...form, mcpServers: next });
                                  }}
                                  className="text-rose-400 hover:text-rose-300 cursor-pointer"
                                  title="删除插件"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                            {isErr && <div className="text-[11px] text-rose-300 break-all">连接失败：{st?.error}</div>}
                            {isConn && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                <span className="text-[10px] text-emerald-300 mr-1">
                                  已发现 {st.tools.length} 个工具：
                                </span>
                                {st.tools.slice(0, 10).map((t) => (
                                  <span
                                    key={t.name}
                                    title={t.description}
                                    className="px-1.5 py-0.5 rounded bg-emerald-400/15 border border-emerald-400/30 text-[10px] text-emerald-200 font-mono"
                                  >
                                    {t.name}
                                  </span>
                                ))}
                                {st.tools.length > 10 && (
                                  <span className="text-[10px] text-slate-400">+{st.tools.length - 10} 更多</span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 2. 本地 SKILL.md 技能目录自动挂载 */}
                <div className="space-y-2.5 pt-3 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-violet-300 flex items-center gap-1.5">
                        <BookOpen size={14} /> 本地 SKILL.md 技能目录（自动复用 DSH / Antigravity / Claude 技能）
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        已扫描到 <span className="text-violet-300 font-bold">{localSkills.length}</span> 个本地技能包，AI 对话时可按需读取执行
                      </div>
                    </div>
                    <button
                      disabled={scanningSkills}
                      onClick={() => handleScanSkills()}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/15 text-slate-200 text-[11px] cursor-pointer hover:bg-white/10 shrink-0"
                    >
                      <RefreshCw size={12} className={scanningSkills ? 'animate-spin' : ''} /> 重新扫描
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {['~/.dsh/skills', '~/.gemini/config/skills', '~/.yijie_teaparty/skills', '~/.claude/skills'].map(
                      (dir) => {
                        const dirs = form.skillDirs || [];
                        const active = dirs.includes(dir);
                        return (
                          <button
                            key={dir}
                            onClick={() => {
                              const next = active ? dirs.filter((d) => d !== dir) : [...dirs, dir];
                              setForm({ ...form, skillDirs: next });
                              handleScanSkills(next);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer transition ${
                              active
                                ? 'bg-violet-400/20 border-violet-400/60 text-violet-200'
                                : 'bg-white/5 border-white/10 text-slate-400'
                            }`}
                          >
                            {active ? '✓ ' : '+ '}
                            {dir}
                          </button>
                        );
                      }
                    )}
                  </div>

                  <div className="flex gap-2">
                    <input
                      value={customSkillDir}
                      onChange={(e) => setCustomSkillDir(e.target.value)}
                      placeholder="添加自定义技能目录路径..."
                      className="flex-1 px-3 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white outline-none"
                    />
                    <button
                      onClick={async () => {
                        const picked = customSkillDir.trim() || (await window.teaparty.pickDirectory());
                        if (!picked) return;
                        const dirs = Array.from(new Set([...(form.skillDirs || []), picked]));
                        setForm({ ...form, skillDirs: dirs });
                        setCustomSkillDir('');
                        handleScanSkills(dirs);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-violet-400/20 border border-violet-400/45 text-violet-200 text-xs cursor-pointer"
                    >
                      添加目录
                    </button>
                  </div>

                  {localSkills.length > 0 && (
                    <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                      {localSkills.map((sk) => {
                        const disabled = (form.disabledSkillIds || []).includes(sk.id);
                        return (
                          <label
                            key={sk.id}
                            className="flex items-start gap-2.5 p-2 rounded-xl bg-black/25 border border-white/10 cursor-pointer hover:border-white/20"
                          >
                            <input
                              type="checkbox"
                              checked={!disabled}
                              onChange={(e) => {
                                const cur = new Set(form.disabledSkillIds || []);
                                if (e.target.checked) cur.delete(sk.id);
                                else cur.add(sk.id);
                                setForm({ ...form, disabledSkillIds: Array.from(cur) });
                              }}
                              className="mt-0.5 accent-violet-400"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-white truncate">{sk.name}</span>
                                <span className="text-[10px] text-slate-400 font-mono truncate">{sk.sourceDir}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">{sk.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === 'about' && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-gradient-to-br from-cyan-500/15 via-slate-900/60 to-violet-500/15 border border-cyan-400/30 flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-500 flex items-center justify-center shrink-0">
                    <Sparkles size={24} className="text-slate-950" />
                  </div>
                  <div>
                    <div className="font-bold text-base text-white">{tr(lang, 'appName')}</div>
                    <div className="text-xs text-cyan-300 font-mono mt-0.5">Version v{APP_VERSION} · MIT Open Source</div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      Electron + React + TypeScript 液态玻璃多智能体协作桌面客户端
                    </div>
                  </div>
                </div>

                <label className="block text-xs text-slate-400">
                  GitHub 开源仓库（用于检查新版本）
                  <input
                    value={form.githubRepo || GITHUB_REPO}
                    onChange={(e) => setForm({ ...form, githubRepo: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 text-xs text-white outline-none font-mono"
                  />
                </label>

                <div className="flex items-center gap-3">
                  <button
                    disabled={checking}
                    onClick={handleCheckUpdate}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-400/20 border border-cyan-400/50 text-cyan-200 text-xs font-semibold hover:bg-cyan-400/30 cursor-pointer"
                  >
                    <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
                    <span>{checking ? tr(lang, 'checkingUpdate') : tr(lang, 'checkUpdate')}</span>
                  </button>
                  <button
                    onClick={() => window.teaparty.openPath(`https://github.com/${form.githubRepo || GITHUB_REPO}`)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 border border-white/15 text-slate-200 text-xs hover:bg-white/10 cursor-pointer"
                  >
                    <ExternalLink size={14} /> GitHub 仓库
                  </button>
                </div>

                {updateInfo && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                      updateInfo.hasUpdate
                        ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                        : 'bg-black/30 border-white/15 text-slate-300'
                    }`}
                  >
                    {updateInfo.hasUpdate ? (
                      <>
                        <div className="font-bold">
                          🎉 {tr(lang, 'newVersionFound')}：v{updateInfo.latestVersion}
                        </div>
                        {updateInfo.releaseNotes && (
                          <div className="text-[11px] text-slate-300 whitespace-pre-wrap">{updateInfo.releaseNotes}</div>
                        )}
                        {updateInfo.releaseUrl && (
                          <button
                            onClick={() => window.teaparty.openPath(updateInfo.releaseUrl!)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                          >
                            {tr(lang, 'downloadUpdate')}
                          </button>
                        )}
                      </>
                    ) : updateInfo.error ? (
                      <div className="text-amber-300">检查结果：{updateInfo.error}</div>
                    ) : (
                      <div className="text-cyan-300">✓ {tr(lang, 'upToDate')}（v{APP_VERSION}）</div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 px-5 py-3 border-t border-white/10 bg-black/20">
          <button onClick={onClose} className="px-4 py-2 text-xs text-slate-300 cursor-pointer">
            {tr(lang, 'cancel')}
          </button>
          <button
            onClick={() => {
              onSave(form);
              onClose();
            }}
            className="px-5 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            {tr(lang, 'save')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CloseChoiceModal({
  onCancel,
  onMinimize,
  onExit,
}: {
  onCancel: () => void;
  onMinimize: () => void;
  onExit: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[390px] p-5 space-y-4">
        <div className="flex items-center gap-2 font-bold text-base">
          <Power size={18} className="text-cyan-400" />
          <span>关闭异界茶话会</span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          请选择要将客户端最小化到任务栏，还是直接退出程序？
        </p>
        <div className="flex justify-end gap-2">
          <button onClick={onCancel} className="px-3.5 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer">
            取消
          </button>
          <button
            onClick={onMinimize}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs border border-cyan-400/50 text-cyan-300 hover:bg-cyan-400/15 cursor-pointer"
          >
            <Minus size={14} /> 最小化
          </button>
          <button
            onClick={onExit}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs bg-rose-500 text-white font-bold hover:bg-rose-400 cursor-pointer"
          >
            <LogOut size={14} /> 直接退出
          </button>
        </div>
      </div>
    </div>
  );
}

export function UpdateAvailableModal({
  info,
  onLater,
  onUpdate,
}: {
  info: UpdateCheckResult;
  onLater: () => void;
  onUpdate: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[440px] p-5 space-y-4 border-emerald-400/50">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-400/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
            <Sparkles size={18} />
          </div>
          <div>
            <div className="font-bold text-base text-white">发现新版本 v{info.latestVersion}</div>
            <div className="text-[11px] text-slate-400">当前版本 v{APP_VERSION} · 是否立即前往下载更新？</div>
          </div>
        </div>
        {info.releaseNotes && (
          <div className="p-3 rounded-xl bg-black/35 border border-white/10 text-xs text-slate-300 max-h-40 overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {info.releaseNotes}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button
            onClick={onLater}
            className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
          >
            暂不更新
          </button>
          <button
            onClick={onUpdate}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs bg-emerald-400 text-slate-950 font-bold hover:bg-emerald-300 cursor-pointer"
          >
            <ExternalLink size={14} /> 立即前往更新
          </button>
        </div>
      </div>
    </div>
  );
}
