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
  SlidersHorizontal,
  KeyRound,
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
import { AppLanguage, tr, trThink } from '../i18n';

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
  settings,
  bgTheme,
  soundEnabled,
  onClose,
  onSave,
  onDelete,
}: {
  existing?: AgentProfile | null;
  settings?: AppSettings;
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

  const [accountModels, setAccountModels] = useState<{ id: string; label?: string; isDefault?: boolean }[]>([]);
  const [accountModelsSource, setAccountModelsSource] = useState('');
  const [accountModelsLoading, setAccountModelsLoading] = useState(false);
  const [accountModelsError, setAccountModelsError] = useState('');

  const loadAccountModels = async (
    targetEngine: AgentEngineType,
    opts?: { forceRefresh?: boolean; autoPickIfMissing?: boolean; customBase?: string; customKey?: string }
  ) => {
    if (targetEngine === 'dshCli') {
      setAccountModels([]);
      setAccountModelsSource('');
      setAccountModelsError('');
      return;
    }
    const useBase = opts?.customBase ?? baseUrl;
    const useKey = opts?.customKey ?? apiKey;
    if ((targetEngine === 'dshOpenCode' || targetEngine === 'customApi') && !useKey.trim()) {
      setAccountModels([]);
      setAccountModelsSource('');
      setAccountModelsError('填写 API Key 后可自动同步该账号可用模型');
      return;
    }
    setAccountModelsLoading(true);
    setAccountModelsError('');
    try {
      const res = await window.teaparty.fetchEngineModels({
        engineType: targetEngine,
        settings,
        baseUrl: useBase,
        apiKey: useKey,
        forceRefresh: Boolean(opts?.forceRefresh),
      });
      if (res?.ok && Array.isArray(res.models) && res.models.length > 0) {
        setAccountModels(res.models);
        setAccountModelsSource(res.source || '');
        setRemoteModels(res.models.map((m) => m.id));
        if (opts?.autoPickIfMissing) {
          const def = res.models.find((m) => m.isDefault) || res.models[0];
          if (def?.id) setModelName(def.id);
        }
      } else {
        setAccountModels([]);
        setAccountModelsSource('');
        setAccountModelsError(res?.error || '');
      }
    } catch {
      setAccountModels([]);
      setAccountModelsSource('');
      setAccountModelsError('同步账号可用模型失败');
    } finally {
      setAccountModelsLoading(false);
    }
  };

  useEffect(() => {
    loadAccountModels(engineType, {
      forceRefresh: false,
      autoPickIfMissing: isNew || engineType !== existing?.engineType,
    });
  }, [engineType]);

  const accent = argbToHex(accentColorValue);
  const displayModels: { id: string; label?: string; isDefault?: boolean }[] =
    accountModels.length > 0
      ? accountModels
      : Array.from(new Set([...ENGINE_META[engineType].models, ...remoteModels])).map((id) => ({ id }));
  const presets = displayModels.map((m) => m.id);

  const handleFetchModels = async () => {
    setFetching(true);
    setFetchMsg('拉取中...');
    const res = await window.teaparty.fetchApiModels(baseUrl, apiKey);
    setFetching(false);
    if (res.models?.length) {
      setRemoteModels(res.models);
      setAccountModels(res.models.map((id) => ({ id, label: id })));
      setAccountModelsSource(engineType === 'dshOpenCode' ? 'OpenCode GO 账号' : 'API /models');
      setAccountModelsError('');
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
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">模型 ID（支持手填任意模型）</span>
                {accountModels.length > 0 && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
                    ✓ {accountModelsSource || '已登录账号'}可用 · {accountModels.length} 个
                  </span>
                )}
                {accountModelsLoading && (
                  <span className="text-[10px] text-cyan-300">正在同步账号可用模型...</span>
                )}
              </div>
              {engineType !== 'dshCli' && (
                <button
                  type="button"
                  disabled={accountModelsLoading}
                  onClick={() => loadAccountModels(engineType, { forceRefresh: true })}
                  className="flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 disabled:opacity-50 cursor-pointer"
                  title="重新从当前已登录账号拉取可用模型"
                >
                  <RefreshCw size={11} className={accountModelsLoading ? 'animate-spin' : ''} />
                  <span>刷新账号模型</span>
                </button>
              )}
            </div>
            <input
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 focus:border-cyan-400 outline-none text-sm"
            />
            {!accountModelsLoading && accountModels.length === 0 && accountModelsError && (
              <div className="text-[11px] text-amber-300/85 mt-1.5">
                {accountModelsError}（当前展示默认预设）
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 mt-2 max-h-32 overflow-y-auto pr-0.5">
              {displayModels.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModelName(m.id)}
                  title={m.label && m.label !== m.id ? `${m.label} (${m.id})` : m.id}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer transition ${
                    modelName === m.id
                      ? 'bg-cyan-400/20 border-cyan-400 text-white font-medium'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {m.id}
                  {m.isDefault ? ' ★' : ''}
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
  initialTab,
  onOpenOnboarding,
  onClose,
  onSave,
}: {
  settings: AppSettings;
  initialTab?: 'general' | 'workflow' | 'accounts' | 'appearance' | 'plugins' | 'about';
  onOpenOnboarding?: () => void;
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
    interjectMode: 'queue',
    githubRepo: GITHUB_REPO,
    mcpServers: [],
    skillDirs: ['~/.dsh/skills', '~/.gemini/config/skills', '~/.yijie_teaparty/skills', '~/.claude/skills'],
    disabledSkillIds: [],
    ...settings,
  });
  const [tab, setTab] = useState<'general' | 'workflow' | 'accounts' | 'appearance' | 'plugins' | 'about'>(
    initialTab || 'general'
  );
  const [checking, setChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [engineStatus, setEngineStatus] = useState<{
    antigravity: { installed: boolean; version: string; loggedIn: boolean };
    codex: { installed: boolean; version: string; loggedIn: boolean };
    claudeCode: { installed: boolean; version: string; loggedIn: boolean };
    dsh: { installed: boolean; version: string; profilesCount: number };
  } | null>(null);
  const [checkingEngines, setCheckingEngines] = useState(false);
  const [installingEngine, setInstallingEngine] = useState<'antigravity' | 'codex' | 'claudeCode' | null>(null);
  const [engineActionMsg, setEngineActionMsg] = useState('');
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
  const [acpStatus, setAcpStatus] = useState<{
    antigravity: { running: boolean; sessions: number; activeTurns: number };
    codex: { running: boolean; sessions: number; activeTurns: number };
  } | null>(null);
  const lang = form.language || 'zh-CN';

  const refreshEnginesStatus = async () => {
    setCheckingEngines(true);
    try {
      const [res, acp] = await Promise.all([
        window.teaparty.checkEnginesStatus?.(form),
        window.teaparty.getAcpStatus?.(),
      ]);
      if (res) setEngineStatus(res);
      if (acp) setAcpStatus(acp);
    } finally {
      setCheckingEngines(false);
    }
  };

  useEffect(() => {
    if (tab === 'accounts') {
      refreshEnginesStatus();
    }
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
    { id: 'accounts' as const, label: tr(lang, 'tabAccounts'), icon: KeyRound },
    { id: 'workflow' as const, label: tr(lang, 'tabWorkflow'), icon: SlidersHorizontal },
    { id: 'appearance' as const, label: tr(lang, 'tabAppearance'), icon: Palette },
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
      <div className="liquid-glass rounded-2xl w-[780px] h-[590px] flex flex-col overflow-hidden">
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
              </>
            )}

            {tab === 'workflow' && (
              <>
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

                <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-2.5">
                  <div>
                    <div className="text-xs font-semibold text-white">{tr(lang, 'interjectModeTitle')}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{tr(lang, 'interjectModeDesc')}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setForm({ ...form, interjectMode: 'queue' })}
                      className={`p-2.5 rounded-xl text-left border cursor-pointer transition ${
                        (form.interjectMode || 'queue') === 'queue'
                          ? 'bg-cyan-400/20 border-cyan-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{tr(lang, 'interjectQueue')}</div>
                      <div className="text-[10.5px] text-slate-400 mt-0.5">{tr(lang, 'interjectQueueDesc')}</div>
                    </button>
                    <button
                      onClick={() => setForm({ ...form, interjectMode: 'interrupt' })}
                      className={`p-2.5 rounded-xl text-left border cursor-pointer transition ${
                        form.interjectMode === 'interrupt'
                          ? 'bg-amber-400/20 border-amber-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{tr(lang, 'interjectInterrupt')}</div>
                      <div className="text-[10.5px] text-slate-400 mt-0.5">{tr(lang, 'interjectInterruptDesc')}</div>
                    </button>
                  </div>
                </div>

                {/* 防误触发 @队友 与 工作区安全沙盒边界 */}
                <div className="p-3.5 rounded-xl bg-black/25 border border-white/10 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-white">普通聊天模式允许 AI 顺口 @队友 触发接话</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        默认关闭：防止只 @某一位 AI 闲聊时，因她顺口提到 @其他队友 而额外消耗额度（自由茶话/接力互审不受影响）
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(form.allowNormalChatAutoMention)}
                      onChange={(e) => setForm({ ...form, allowNormalChatAutoMention: e.target.checked })}
                      className="w-4 h-4 accent-cyan-400 shrink-0"
                    />
                  </label>
                  <div className="border-t border-white/10 pt-3">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-white">允许内置文件工具跨出绑定工作区访问</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          默认关闭（推荐）：严格将本地读写工具限制在当前绑定的工作区目录内，防止路径穿越误改外部文件
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(form.allowCrossWorkspaceAccess)}
                        onChange={(e) => setForm({ ...form, allowCrossWorkspaceAccess: e.target.checked })}
                        className="w-4 h-4 accent-amber-400 shrink-0"
                      />
                    </label>
                  </div>
                </div>

                {/* Git Worktree 并发隔离 & 自动构建/测试验收命令 */}
                <div className="p-3.5 rounded-xl bg-black/25 border border-emerald-400/25 space-y-3">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-xs font-semibold text-emerald-300">🌿 并行开发自动启用 Git Worktree 隔离（防同文件冲突）</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        主控分工同时派出 ≥2 位 AI 修改 Git 工作区代码时，自动分配独立临时分支与目录，完工后自动检测冲突、合并并生成「一键回滚」快照
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.enableGitWorktreeIsolation ?? true}
                      onChange={(e) => setForm({ ...form, enableGitWorktreeIsolation: e.target.checked })}
                      className="w-4 h-4 accent-emerald-400 shrink-0"
                    />
                  </label>

                  <div className="border-t border-white/10 pt-3">
                    <div className="text-xs font-semibold text-white">✅ 自动构建 / 测试验收命令（可选）</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 mb-2">
                      留空则跳过；填写后（如 `npm run build`、`npx tsc --noEmit`、`pytest`），主控分工交付前会自动在工作区执行并将结果反馈给队长验收
                    </div>
                    <input
                      value={form.autoVerifyCommand || ''}
                      onChange={(e) => setForm({ ...form, autoVerifyCommand: e.target.value })}
                      placeholder="例如：npm run build 或 npx tsc --noEmit（留空不启用）"
                      className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/15 focus:border-emerald-400 outline-none text-xs font-mono"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3 mt-2.5">
                      <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.strictVerifyGate ?? true}
                          onChange={(e) => setForm({ ...form, strictVerifyGate: e.target.checked })}
                          className="w-3.5 h-3.5 accent-emerald-400"
                        />
                        <span>🚫 严格门禁：验收命令失败时强制阻止交付（不依赖队长口头判断）</span>
                      </label>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                        <span>超时上限</span>
                        <input
                          type="number"
                          min={30}
                          max={1800}
                          step={30}
                          value={form.autoVerifyTimeoutSec ?? 180}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              autoVerifyTimeoutSec: Math.max(30, Math.min(1800, Number(e.target.value) || 180)),
                            })
                          }
                          className="w-18 px-2 py-1 rounded-lg bg-black/40 border border-white/15 text-xs text-center font-mono outline-none focus:border-emerald-400"
                        />
                        <span className="text-slate-400">秒</span>
                      </div>
                    </div>
                  </div>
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

            {tab === 'accounts' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-cyan-300">官方订阅会员一键接入中心（免 API Key）</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      自动检测本机官方运行时，一键安装并唤起浏览器完成官方授权，直接复用会员额度
                    </div>
                  </div>
                  <button
                    disabled={checkingEngines}
                    onClick={refreshEnginesStatus}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/15 text-xs text-slate-200 hover:bg-white/10 cursor-pointer shrink-0"
                  >
                    <RefreshCw size={13} className={checkingEngines ? 'animate-spin' : ''} />
                    <span>{checkingEngines ? '检测中...' : '刷新状态'}</span>
                  </button>
                </div>

                {engineActionMsg && (
                  <div className="p-2.5 rounded-xl bg-cyan-400/15 border border-cyan-400/40 text-xs text-cyan-200">
                    {engineActionMsg}
                  </div>
                )}

                {/* 0. 引擎通信协议开关：ACP 常驻会话 vs 传统单次 CLI */}
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-cyan-500/10 via-black/25 to-violet-500/10 border border-cyan-400/25 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>⚡ Antigravity / Codex 引擎通信协议</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        ACP 常驻会话支持真正的「逐条可视化审批」、零冷启动与增量上下文省额度；异常时自动无缝回退 CLI
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await window.teaparty.resetAcpSessions?.();
                        const st = await window.teaparty.getAcpStatus?.();
                        if (st) setAcpStatus(st);
                        setEngineActionMsg('已释放全部 ACP / App-Server 常驻进程与会话缓存。');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] text-slate-300 cursor-pointer shrink-0"
                      title="立即关闭常驻后台进程并清空会话缓存"
                    >
                      释放常驻内存
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, engineTransportMode: 'acp' })}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                        (form.engineTransportMode || 'acp') === 'acp'
                          ? 'bg-cyan-400/20 border-cyan-400/70 text-white'
                          : 'bg-black/25 border-white/10 text-slate-400 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">🛡️ ACP 常驻会话（推荐）</div>
                      <div className="text-[10px] opacity-80 mt-0.5">
                        Antigravity 用 agy acp · Codex 用 app-server · 单例复用 + 空闲 10 分钟自动休眠
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, engineTransportMode: 'cli' })}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                        form.engineTransportMode === 'cli'
                          ? 'bg-amber-400/20 border-amber-400/70 text-white'
                          : 'bg-black/25 border-white/10 text-slate-400 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">💻 传统单次 CLI（兼容兜底）</div>
                      <div className="text-[10px] opacity-80 mt-0.5">
                        每次发言单独运行 agy -p / codex exec，用完即退出、零常驻内存
                      </div>
                    </button>
                  </div>

                  {acpStatus && (form.engineTransportMode || 'acp') === 'acp' && (
                    <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[10px] text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            acpStatus.antigravity.running ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                        Antigravity ACP：{acpStatus.antigravity.running ? `常驻中（${acpStatus.antigravity.sessions} 会话）` : '已休眠'}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            acpStatus.codex.running ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                        Codex App-Server：{acpStatus.codex.running ? `常驻中（${acpStatus.codex.sessions} 会话）` : '已休眠'}
                      </span>
                    </div>
                  )}
                </div>

                {/* 1. Antigravity 官方会员卡片 */}
                <div className="p-3.5 rounded-2xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          engineStatus?.antigravity.loggedIn
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                            : engineStatus?.antigravity.installed
                              ? 'bg-amber-400'
                              : 'bg-slate-500'
                        }`}
                      />
                      <span className="text-sm font-bold text-white">Antigravity 官方会员</span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-white/5 text-slate-300 font-mono">
                        {engineStatus?.antigravity.loggedIn
                          ? '✅ 已登录就绪'
                          : engineStatus?.antigravity.installed
                            ? '已安装 · 待登录'
                            : '未安装 CLI'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      {engineStatus?.antigravity.version || '支持 Gemini 4 / Claude Opus & Sonnet 官方会员免 Key 直连'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!engineStatus?.antigravity.installed ? (
                      <button
                        disabled={installingEngine !== null}
                        onClick={async () => {
                          setInstallingEngine('antigravity');
                          setEngineActionMsg('正在后台安装 Antigravity 官方 CLI，请稍候...');
                          const res = await window.teaparty.installEngine('antigravity');
                          setInstallingEngine(null);
                          setEngineActionMsg(res.message || (res.ok ? '安装成功' : '安装失败'));
                          refreshEnginesStatus();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer hover:opacity-90"
                      >
                        {installingEngine === 'antigravity' ? '安装中...' : '⚡ 一键安装'}
                      </button>
                    ) : (
                      <button
                        onClick={async () => {
                          setEngineActionMsg('已打开 Antigravity 官方登录引导，请在浏览器完成授权后点击右上角「刷新状态」。');
                          await window.teaparty.loginEngine('antigravity', form);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-cyan-400/20 border border-cyan-400/50 text-cyan-200 font-semibold text-xs cursor-pointer hover:bg-cyan-400/30"
                      >
                        🔐 {engineStatus.antigravity.loggedIn ? '重新登录 / 切号' : '登录官方账号'}
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Codex / ChatGPT 官方会员卡片 */}
                <div className="p-3.5 rounded-2xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          engineStatus?.codex.loggedIn
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                            : engineStatus?.codex.installed
                              ? 'bg-amber-400'
                              : 'bg-slate-500'
                        }`}
                      />
                      <span className="text-sm font-bold text-white">Codex / ChatGPT 官方会员</span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-white/5 text-slate-300 font-mono">
                        {engineStatus?.codex.loggedIn
                          ? '✅ 已登录就绪'
                          : engineStatus?.codex.installed
                            ? '已安装 · 待登录'
                            : '未安装 CLI'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      {engineStatus?.codex.version || '支持 ChatGPT Plus / Pro 订阅会员免 API Key 直连与实时联网'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!engineStatus?.codex.installed ? (
                      <button
                        disabled={installingEngine !== null}
                        onClick={async () => {
                          setInstallingEngine('codex');
                          setEngineActionMsg('正在后台安装 Codex 官方 CLI (@openai/codex)，请稍候...');
                          const res = await window.teaparty.installEngine('codex');
                          setInstallingEngine(null);
                          setEngineActionMsg(res.message || (res.ok ? '安装成功' : '安装失败'));
                          refreshEnginesStatus();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer hover:opacity-90"
                      >
                        {installingEngine === 'codex' ? '安装中...' : '⚡ 一键安装'}
                      </button>
                    ) : (
                      <button
                        onClick={async () => {
                          setEngineActionMsg('已启动 Codex 官方浏览器登录，请授权完成后点击右上角「刷新状态」。');
                          await window.teaparty.loginEngine('codex', form);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-400/20 border border-emerald-400/50 text-emerald-200 font-semibold text-xs cursor-pointer hover:bg-emerald-400/30"
                      >
                        🔐 {engineStatus.codex.loggedIn ? '重新登录 / 切号' : '登录 ChatGPT 账号'}
                      </button>
                    )}
                  </div>
                </div>

                {/* 3. Claude Code 官方会员卡片 */}
                <div className="p-3.5 rounded-2xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          engineStatus?.claudeCode?.loggedIn
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                            : engineStatus?.claudeCode?.installed
                              ? 'bg-amber-400'
                              : 'bg-slate-500'
                        }`}
                      />
                      <span className="text-sm font-bold text-white">Claude Code 官方会员</span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-white/5 text-slate-300 font-mono">
                        {engineStatus?.claudeCode?.loggedIn
                          ? '✅ 已登录就绪'
                          : engineStatus?.claudeCode?.installed
                            ? '已安装 · 待登录'
                            : '未安装 CLI'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      {engineStatus?.claudeCode?.version || '支持 Claude Pro / Max 订阅会员免 API Key 直连'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!engineStatus?.claudeCode?.installed ? (
                      <button
                        disabled={installingEngine !== null}
                        onClick={async () => {
                          setInstallingEngine('claudeCode');
                          setEngineActionMsg('正在后台安装 Claude Code CLI (@anthropic-ai/claude-code)，请稍候...');
                          const res = await window.teaparty.installEngine('claudeCode');
                          setInstallingEngine(null);
                          setEngineActionMsg(res.message || (res.ok ? '安装成功' : '安装失败'));
                          refreshEnginesStatus();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer hover:opacity-90"
                      >
                        {installingEngine === 'claudeCode' ? '安装中...' : '⚡ 一键安装'}
                      </button>
                    ) : (
                      <button
                        onClick={async () => {
                          setEngineActionMsg('已启动 Claude Code 官方浏览器登录，请授权完成后点击右上角「刷新状态」。');
                          await window.teaparty.loginEngine('claudeCode', form);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-amber-400/20 border border-amber-400/50 text-amber-200 font-semibold text-xs cursor-pointer hover:bg-amber-400/30"
                      >
                        🔐 {engineStatus.claudeCode.loggedIn ? '重新登录 / 切号' : '登录 Claude 账号'}
                      </button>
                    )}
                  </div>
                </div>

                {/* 4. DeepSeek Harness (DSH) 状态卡片 */}
                <div className="p-3.5 rounded-2xl bg-black/25 border border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          engineStatus?.dsh.installed ? 'bg-violet-400 shadow-[0_0_8px_#a78bfa]' : 'bg-slate-500'
                        }`}
                      />
                      <span className="text-sm font-bold text-white">DeepSeek Harness (dsh)</span>
                      <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-white/5 text-slate-300 font-mono">
                        {engineStatus?.dsh.installed
                          ? `✅ 已发现 ${engineStatus.dsh.profilesCount} 个 Profile`
                          : '未检测到本机 dsh'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1 truncate">
                      {engineStatus?.dsh.version || '安装后可直接桥接本机 DSH Profile 及已装插件进群协作'}
                    </div>
                  </div>
                </div>

                {/* 折叠高级 CLI 路径配置（平时隐藏不杂乱） */}
                <details className="rounded-xl bg-black/20 border border-white/10 p-3">
                  <summary className="text-xs text-slate-300 font-semibold cursor-pointer select-none">
                    高级：自定义 CLI 可执行文件路径（一般留默认即可）
                  </summary>
                  <div className="space-y-2.5 pt-3">
                    <label className="block text-xs text-slate-400">
                      Antigravity CLI (agy) 路径
                      <input
                        value={form.agyPath}
                        onChange={(e) => setForm({ ...form, agyPath: e.target.value })}
                        placeholder="agy"
                        className="mt-1 w-full px-3 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white outline-none"
                      />
                    </label>
                    <label className="block text-xs text-slate-400">
                      Codex CLI 路径
                      <input
                        value={form.codexPath}
                        onChange={(e) => setForm({ ...form, codexPath: e.target.value })}
                        placeholder="codex"
                        className="mt-1 w-full px-3 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white outline-none"
                      />
                    </label>
                    <label className="block text-xs text-slate-400">
                      Claude Code CLI 路径
                      <input
                        value={form.claudePath || 'claude'}
                        onChange={(e) => setForm({ ...form, claudePath: e.target.value })}
                        placeholder="claude"
                        className="mt-1 w-full px-3 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white outline-none"
                      />
                    </label>
                    <label className="block text-xs text-slate-400">
                      DSH CLI 路径
                      <input
                        value={form.dshPath}
                        onChange={(e) => setForm({ ...form, dshPath: e.target.value })}
                        placeholder="dsh"
                        className="mt-1 w-full px-3 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white outline-none"
                      />
                    </label>
                    <label className="block text-xs text-slate-400">
                      ADB 路径（安卓控制）
                      <input
                        value={form.adbPath}
                        onChange={(e) => setForm({ ...form, adbPath: e.target.value })}
                        placeholder="adb"
                        className="mt-1 w-full px-3 py-1.5 rounded-lg bg-black/35 border border-white/15 text-xs text-white outline-none"
                      />
                    </label>
                  </div>
                </details>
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
                  {onOpenOnboarding && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenOnboarding();
                      }}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-500/20 border border-violet-400/45 text-violet-200 text-xs hover:bg-violet-500/30 cursor-pointer"
                    >
                      <BookOpen size={14} /> 查看新手教程
                    </button>
                  )}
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

export function OnboardingModal({
  onClose,
  onOpenAccounts,
  onSummonFirstAi,
}: {
  onClose: () => void;
  onOpenAccounts: () => void;
  onSummonFirstAi: () => void;
}) {
  const [step, setStep] = useState(0);

  const steps = [
    {
      badge: 'STEP 1 / 3 · 账号与引擎接入',
      title: '欢迎来到《异界茶话会》✨',
      desc: '把你手里的官方会员 AI 与第三方 API 汇聚到同一个液态玻璃群聊中协同工作。',
      cards: [
        {
          title: '🔐 官方订阅会员免 API Key 直连',
          detail: '支持 Antigravity、Codex (ChatGPT Plus/Pro)、Claude Code (Claude Pro/Max) —— 在设置里点一下「一键安装 / 登录官方账号」即可直接复用会员额度。',
        },
        {
          title: '🔑 OpenCode GO & 任意 OpenAI 兼容 API',
          detail: '也支持 DeepSeek 官方、中转站、Ollama 或 OpenCode GO，填入 API Key 即可获得联网搜索、本地工具与 MCP 插件能力。',
        },
      ],
      actionLabel: '前往「账号与引擎」登录',
      onAction: () => {
        onClose();
        onOpenAccounts();
      },
    },
    {
      badge: 'STEP 2 / 3 · 召唤你的 AI 伙伴',
      title: '自由组建你的专属 AI 小队',
      desc: '首次安装默认保持控制舱干净空白，你可以随心定制每一位 AI 的名字、头像、性格与技能权限。',
      cards: [
        {
          title: '✨ 点击「召唤 AI」创建角色',
          detail: '在左下角点「召唤 AI」（或右侧控制舱右上角 + 号），选择底层引擎、模型、思考强度与专属霓虹配色，保存后会自动加入当前群聊。',
        },
        {
          title: '🛡️ 三级执行安全策略',
          detail: '推荐「危险操作审批」：读文件、联网搜索自动放行，写文件或执行命令会先弹审批横幅由你确认。',
        },
      ],
      actionLabel: '立即召唤第一位 AI',
      onAction: () => {
        onClose();
        onSummonFirstAi();
      },
    },
    {
      badge: 'STEP 3 / 3 · 高效协作与插件生态',
      title: '4 种群聊模式 × 插件 × 万能预览舱',
      desc: '既可以像朋友一样吹水查天气，也可以像研发团队一样拆解任务、自动修复 Bug 到验收通过。',
      cards: [
        {
          title: '🎭 右键左侧群组切换模式 + 🐠 金鱼独立审稿',
          detail: '支持普通聊天 / 自由茶话 / 主控分工 / 接力互审；顶部开启「🐠 金鱼审稿」可屏蔽群聊偏见独立查错。',
        },
        {
          title: '⚡ 斜杠指令 /、万能内置预览 & MCP 插件',
          detail: '输入框敲 / 呼出快捷命令（/compact 压缩记忆、/export 导出纪要）；点击 HTML、图片或代码文件即可在右侧实时预览；设置中支持一键导入常用 MCP 插件。',
        },
      ],
      actionLabel: '开始异界茶话会',
      onAction: onClose,
    },
  ];

  const cur = steps[step];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="liquid-glass rounded-3xl w-[580px] p-6 space-y-5 border-cyan-400/40 shadow-[0_0_50px_rgba(0,240,255,0.18)]">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-full bg-cyan-400/15 border border-cyan-400/40 text-cyan-300">
            {cur.badge}
          </span>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer" title="跳过引导">
            <X size={18} />
          </button>
        </div>

        <div>
          <h2 className="text-xl font-bold text-white">{cur.title}</h2>
          <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{cur.desc}</p>
        </div>

        <div className="space-y-2.5">
          {cur.cards.map((c) => (
            <div key={c.title} className="p-3.5 rounded-2xl bg-black/30 border border-white/10 space-y-1">
              <div className="text-xs font-bold text-cyan-200">{c.title}</div>
              <div className="text-[11.5px] text-slate-300 leading-relaxed">{c.detail}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <div className="flex items-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setStep(idx)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === step ? 'w-7 bg-cyan-400' : 'w-2 bg-white/20 hover:bg-white/40'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                onClick={() => setStep((s) => s - 1)}
                className="px-3.5 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
              >
                上一步
              </button>
            )}
            <button
              onClick={cur.onAction}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/10 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/20 cursor-pointer"
            >
              {cur.actionLabel}
            </button>
            {step < steps.length - 1 && (
              <button
                onClick={() => setStep((s) => s + 1)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-cyan-400 to-violet-500 text-slate-950 cursor-pointer hover:opacity-90"
              >
                下一步 →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AgentProfileModal({
  agent,
  settings,
  language,
  onClose,
  onEdit,
  onMention,
}: {
  agent: AgentProfile;
  settings?: AppSettings;
  language: AppLanguage;
  onClose: () => void;
  onEdit: () => void;
  onMention?: () => void;
}) {
  const accent = argbToHex(agent.accentColorValue);
  const [quota, setQuota] = useState<{
    hasQuota: boolean;
    planLabel?: string;
    items?: { id: string; label: string; remainingPct: number; usedPct?: number; resetText?: string; color: string }[];
    error?: string;
    officialUrl?: string;
  } | null>(null);
  const [loadingQuota, setLoadingQuota] = useState(false);

  const loadQuota = async () => {
    if (!['antigravity', 'codex', 'claudeCode', 'dshOpenCode'].includes(agent.engineType)) {
      setQuota({ hasQuota: false });
      return;
    }
    setLoadingQuota(true);
    try {
      const q = await window.teaparty.getAgentQuota?.(agent, settings);
      if (q) setQuota(q);
    } finally {
      setLoadingQuota(false);
    }
  };

  useEffect(() => {
    loadQuota();
  }, [agent.id, agent.engineType, agent.modelName]);

  const policyLabel =
    agent.permissionPolicy === 'readOnly'
      ? language === 'en-US'
        ? 'Read Only'
        : language === 'ja-JP'
          ? '読み取り専用'
          : '只读观察'
      : agent.permissionPolicy === 'autoRun'
        ? language === 'en-US'
          ? 'Full Auto'
          : language === 'ja-JP'
            ? '全自動'
            : '全自动托管'
        : language === 'en-US'
          ? 'Ask on Write'
          : language === 'ja-JP'
            ? '危険操作承認'
            : '危险操作审批';

  const enabledSkills = [
    agent.skills?.fileSystem !== false && (language === 'en-US' ? 'Files' : '文件读写'),
    agent.skills?.terminal !== false && (language === 'en-US' ? 'Terminal' : '终端指令'),
    agent.skills?.codeSearch !== false && (language === 'en-US' ? 'Code Search' : '代码搜索'),
    agent.skills?.webFetch !== false && (language === 'en-US' ? 'Web Search' : '联网搜索'),
    agent.skills?.gitTools !== false && 'Git',
    agent.skills?.browser !== false && (language === 'en-US' ? 'Browser' : '浏览器'),
    agent.skills?.desktopControl !== false && (language === 'en-US' ? 'Desktop' : '电脑控制'),
    agent.skills?.adb !== false && 'ADB',
    agent.skills?.mcpPlugins !== false && 'MCP',
    agent.skills?.localSkills !== false && 'SKILL.md',
  ].filter(Boolean) as string[];

  const cycleLabel = (c: '5h' | 'week' | 'month') =>
    c === '5h' ? tr(language, 'quota5h') : c === 'week' ? tr(language, 'quotaWeek') : tr(language, 'quotaMonth');

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        className="liquid-glass rounded-3xl w-[540px] max-h-[86vh] flex flex-col overflow-hidden"
        style={{ borderColor: `${accent}66`, boxShadow: `0 0 42px ${accent}25` }}
      >
        {/* 顶部名片头 */}
        <div
          className="p-5 border-b border-white/10 flex items-center gap-4"
          style={{ background: `linear-gradient(135deg, ${accent}24 0%, transparent 65%)` }}
        >
          <LocalAvatar agent={agent} size={64} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-white truncate">{agent.name}</h3>
              <span
                style={{ borderColor: `${accent}66`, color: accent, background: `${accent}1a` }}
                className="text-[10.5px] px-2 py-0.5 rounded-full border font-mono shrink-0"
              >
                {ENGINE_META[agent.engineType].shortTag}
              </span>
            </div>
            <div className="text-xs text-slate-300 mt-0.5 truncate">{agent.roleTitle}</div>
            <div className="text-[11px] text-slate-400 font-mono mt-1 truncate">
              {ENGINE_META[agent.engineType].label} · {agent.modelName}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white cursor-pointer self-start">
            <X size={18} />
          </button>
        </div>

        {/* 主体信息 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-xl bg-black/25 border border-white/10">
              <div className="text-[10.5px] text-slate-400">{tr(language, 'profileModel')}</div>
              <div className="text-xs font-bold text-white font-mono truncate mt-0.5" title={agent.modelName}>
                {agent.modelName}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-black/25 border border-white/10">
              <div className="text-[10.5px] text-slate-400">{tr(language, 'profileThinking')}</div>
              <div className="text-xs font-bold text-cyan-300 mt-0.5">{trThink(language, agent.thinkingStrength)}</div>
            </div>
            <div className="p-2.5 rounded-xl bg-black/25 border border-white/10">
              <div className="text-[10.5px] text-slate-400">{tr(language, 'profilePolicy')}</div>
              <div className="text-xs font-bold text-emerald-300 mt-0.5">{policyLabel}</div>
            </div>
          </div>

          {/* 仅针对有额度限制的 4 大订阅引擎展示官方实时剩余额度 */}
          {(['antigravity', 'codex', 'claudeCode', 'dshOpenCode'].includes(agent.engineType)) && (
            <div className="p-3.5 rounded-2xl bg-black/25 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold text-cyan-300">⚡ {tr(language, 'quotaTitle')}</span>
                  {quota?.planLabel && (
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-white/5 text-slate-300 font-mono truncate">
                      {quota.planLabel}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    disabled={loadingQuota}
                    onClick={loadQuota}
                    className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-cyan-300 cursor-pointer"
                  >
                    <RefreshCw size={11} className={loadingQuota ? 'animate-spin' : ''} />
                    <span>{loadingQuota ? '...' : '刷新'}</span>
                  </button>
                  {quota?.officialUrl && (
                    <button
                      onClick={() => window.teaparty.openPath(quota.officialUrl!)}
                      className="flex items-center gap-1 text-[11px] text-cyan-300 hover:underline cursor-pointer"
                    >
                      <ExternalLink size={11} /> {tr(language, 'quotaOpenOfficial')}
                    </button>
                  )}
                </div>
              </div>

              {loadingQuota && !quota?.items?.length ? (
                <div className="py-3 text-center text-xs text-slate-400">正在拉取官方实时额度...</div>
              ) : quota?.items && quota.items.length > 0 ? (
                <div className="space-y-2">
                  {quota.items.map((it) => (
                    <div key={it.id} className="p-2.5 rounded-xl bg-black/30 border border-white/10 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200">{it.label}</span>
                        <span
                          className="font-mono font-bold"
                          style={{ color: it.remainingPct <= 15 ? '#fb7185' : it.color }}
                        >
                          {it.remainingPct}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          style={{
                            width: `${it.remainingPct}%`,
                            background: it.remainingPct <= 15 ? '#fb7185' : it.color,
                          }}
                          className="h-full rounded-full transition-all"
                        />
                      </div>
                      {it.resetText && (
                        <div className="text-[10.5px] text-slate-400 text-right font-mono">{it.resetText}</div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  {quota?.error || tr(language, 'quotaOfficialHint')}
                </div>
              )}
            </div>
          )}

          {/* 已启用技能 */}
          <div>
            <div className="text-xs text-slate-400 mb-1.5">{tr(language, 'profileSkills')}</div>
            <div className="flex flex-wrap gap-1.5">
              {enabledSkills.map((sk) => (
                <span
                  key={sk}
                  className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-[11px] text-slate-200"
                >
                  {sk}
                </span>
              ))}
            </div>
          </div>

          {/* 人设提示词 */}
          {agent.systemPrompt && (
            <div>
              <div className="text-xs text-slate-400 mb-1">{tr(language, 'profilePrompt')}</div>
              <div className="p-3 rounded-xl bg-black/25 border border-white/10 text-xs text-slate-300 leading-relaxed whitespace-pre-wrap max-h-28 overflow-y-auto">
                {agent.systemPrompt}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-white/10 bg-black/20">
          {onMention && (
            <button
              onClick={() => {
                onMention();
                onClose();
              }}
              className="px-3.5 py-2 rounded-xl bg-white/5 border border-white/15 text-xs text-cyan-200 hover:bg-white/10 cursor-pointer"
            >
              {tr(language, 'profileMentionBtn')}
            </button>
          )}
          <button
            onClick={() => {
              onClose();
              onEdit();
            }}
            style={{ background: accent }}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 cursor-pointer hover:opacity-90"
          >
            {tr(language, 'profileEditBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProjectMemoryModal({
  workspacePath,
  onClose,
  onDistillMemory,
}: {
  workspacePath: string;
  onClose: () => void;
  onDistillMemory?: (currentMemory: string) => Promise<string>;
}) {
  const [content, setContent] = useState('');
  const [filePath, setFilePath] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [distilling, setDistilling] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setLoading(true);
    window.teaparty
      .readWorkspaceMemory(workspacePath)
      .then((res) => {
        if (res) {
          setContent(res.content || '');
          setFilePath(res.filePath || '');
        }
      })
      .finally(() => setLoading(false));
  }, [workspacePath]);

  const handleSave = async () => {
    setSaving(true);
    setMsg('');
    const res = await window.teaparty.saveWorkspaceMemory(workspacePath, content);
    setSaving(false);
    if (res?.ok) {
      setMsg('✓ 已保存至 .yijie/MEMORY.md，全员 AI 下轮发言即自动生效');
    } else {
      setMsg(`保存失败：${res?.error || '未知错误'}`);
    }
  };

  const handleDistill = async () => {
    if (!onDistillMemory || distilling) return;
    setDistilling(true);
    setMsg('正在由 AI 提炼本群近期架构决策、接口约定与踩坑记录...');
    try {
      const refined = await onDistillMemory(content);
      if (refined && refined.trim()) {
        setContent(refined.trim());
        setMsg('✨ 已完成语义提炼并更新到下方编辑框，确认无误后点击「保存项目记忆」即可生效');
      } else {
        setMsg('未提炼出新的有效记忆内容（请确认群内已有对话与可用 AI）');
      }
    } catch (e: any) {
      setMsg(`提炼失败：${e?.message || '未知错误'}`);
    } finally {
      setDistilling(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[640px] max-h-[85vh] flex flex-col p-5 border border-violet-400/40">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div>
            <div className="font-bold text-base text-white">🧠 持久化项目记忆 (.yijie/MEMORY.md)</div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[520px]" title={filePath || workspacePath}>
              {filePath || `${workspacePath}\\.yijie\\MEMORY.md`}
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="py-3 flex-1 flex flex-col gap-2 min-h-0">
          <div className="text-xs text-slate-300 leading-relaxed">
            写在这里的技术栈、目录规范、核心架构决策会随工作区持久化保存；**清空聊天或新建群绑定此工作区时，所有 AI 都会自动读取这份记忆**，告别重复交代背景。
          </div>
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-10">正在读取项目记忆...</div>
          ) : (
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={13}
              placeholder={`# 项目背景与架构约定\n- 技术栈：\n- 核心目录说明：\n- 编码与命名规范：\n- 重要历史决策与踩坑记录：`}
              className="w-full flex-1 px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/15 focus:border-violet-400 outline-none text-xs leading-relaxed font-mono resize-none"
            />
          )}
          {msg && <div className="text-xs text-emerald-300">{msg}</div>}
        </div>

        <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
          {onDistillMemory ? (
            <button
              disabled={distilling || loading || saving}
              onClick={handleDistill}
              title="让 AI 自动把本群近期讨论的架构决策、接口规范与踩坑记录语义浓缩进项目记忆"
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50 cursor-pointer"
            >
              {distilling ? '✨ AI 语义提炼中...' : '✨ AI 一键提炼群聊记忆'}
            </button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer">
              关闭
            </button>
            <button
              disabled={saving || loading || distilling}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-violet-400 text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? '保存中...' : '保存项目记忆'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
