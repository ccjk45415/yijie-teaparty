import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AppLanguage, tr } from '../../i18n';

export function ProjectMemoryModal({
  workspacePath,
  lang,
  onClose,
  onDistillMemory,
}: {
  workspacePath: string;
  lang?: AppLanguage;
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
      setMsg(tr(lang, 'memorySavedOk'));
    } else {
      setMsg(`${tr(lang, 'memorySaveFail')}${res?.error || ''}`);
    }
  };

  const handleDistill = async () => {
    if (!onDistillMemory || distilling) return;
    setDistilling(true);
    setMsg(tr(lang, 'memoryDistillingMsg'));
    try {
      const refined = await onDistillMemory(content);
      if (refined && refined.trim()) {
        setContent(refined.trim());
        setMsg(tr(lang, 'memoryDistillDone'));
      } else {
        setMsg(tr(lang, 'memoryDistillEmpty'));
      }
    } catch (e: any) {
      setMsg(`${tr(lang, 'memoryDistillFail')}${e?.message || ''}`);
    } finally {
      setDistilling(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[640px] max-h-[85vh] flex flex-col p-5 border border-violet-400/40">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div>
            <div className="font-bold text-base text-white">{tr(lang, 'memoryModalTitle')}</div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[520px]" title={filePath || workspacePath}>
              {filePath || `${workspacePath}\\.yijie\\MEMORY.md`}
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="py-3 flex-1 flex flex-col gap-2 min-h-0">
          <div className="text-xs text-slate-300 leading-relaxed">{tr(lang, 'memoryModalDesc')}</div>
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-10">
              {tr(lang, 'memoryLoading')}
            </div>
          ) : (
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={13}
              placeholder={tr(lang, 'memoryPlaceholder')}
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
              title={tr(lang, 'memoryDistillTip')}
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50 cursor-pointer"
            >
              {distilling ? tr(lang, 'memoryDistillingBtn') : tr(lang, 'memoryDistillBtn')}
            </button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer">
              {tr(lang, 'close')}
            </button>
            <button
              disabled={saving || loading || distilling}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-violet-400 text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {saving ? tr(lang, 'saving') : tr(lang, 'memorySaveBtn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
