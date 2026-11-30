import React, { useEffect, useState } from 'react';
import { X, RefreshCw, FileDiff, Copy, Check } from 'lucide-react';
import { AppLanguage, tr } from '../../i18n';

interface DiffFileItem {
  file: string;
  additions: number;
  deletions: number;
  patch: string;
  isNew?: boolean;
  truncated?: boolean;
}

export function GitDiffModal({
  workspacePath,
  baseSha,
  lang,
  onClose,
}: {
  workspacePath: string;
  baseSha?: string;
  lang?: AppLanguage;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [files, setFiles] = useState<DiffFileItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const loadDiff = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await window.teaparty.getWorkspaceGitDiff(workspacePath, baseSha);
      if (!res?.ok) {
        setError(res?.error || tr(lang, 'diffLoadFailed'));
        setFiles([]);
      } else {
        setSummary(res.summary || '');
        setFiles(res.files || []);
        setSelectedIdx(0);
      }
    } catch (e: any) {
      setError(e?.message || tr(lang, 'diffLoadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDiff();
  }, [workspacePath, baseSha]);

  const currentFile = files[selectedIdx] || null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[920px] max-w-[95vw] h-[82vh] flex flex-col p-5 border border-cyan-400/35">
        <div className="flex items-center justify-between pb-3 border-b border-white/10 gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileDiff size={18} className="text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-sm text-white truncate">{tr(lang, 'diffModalTitle')}</div>
              <div className="text-[11px] text-slate-400 truncate">{summary || workspacePath}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={loadDiff}
              disabled={loading}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              <span>{tr(lang, 'refresh')}</span>
            </button>
            <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white cursor-pointer">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex gap-3 pt-3">
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              {tr(lang, 'diffLoading')}
            </div>
          ) : error ? (
            <div className="flex-1 flex items-center justify-center text-xs text-rose-300 px-6 text-center">
              {error}
            </div>
          ) : files.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              {tr(lang, 'diffEmpty')}
            </div>
          ) : (
            <>
              {/* 左侧文件清单 */}
              <div className="w-64 shrink-0 rounded-xl bg-black/30 border border-white/10 overflow-y-auto p-2 space-y-1">
                {files.map((f, idx) => {
                  const active = idx === selectedIdx;
                  return (
                    <button
                      key={f.file}
                      onClick={() => setSelectedIdx(idx)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 border border-cyan-400/45 text-white'
                          : 'hover:bg-white/5 text-slate-300 border border-transparent'
                      }`}
                    >
                      <div className="truncate font-mono text-[11px]" title={f.file}>
                        {f.file}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[10px] font-mono">
                        {f.isNew && <span className="px-1 rounded bg-emerald-500/25 text-emerald-300">NEW</span>}
                        <span className="text-emerald-400">+{f.additions}</span>
                        <span className="text-rose-400">-{f.deletions}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 右侧红绿行对比 */}
              <div className="flex-1 min-w-0 rounded-xl bg-[#0b1020] border border-white/10 flex flex-col overflow-hidden">
                {currentFile && (
                  <>
                    <div className="px-3 py-2 bg-white/5 border-b border-white/10 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                      <span className="truncate">{currentFile.file}</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(currentFile.patch || '');
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        }}
                        className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10.5px] text-slate-200 cursor-pointer shrink-0"
                      >
                        {copied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                        <span>{copied ? tr(lang, 'copied') : tr(lang, 'copy')}</span>
                      </button>
                    </div>
                    <div className="flex-1 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed select-text">
                      {(currentFile.patch || '').split(/\r?\n/).map((line, i) => {
                        let cls = 'text-slate-300';
                        if (line.startsWith('+') && !line.startsWith('+++')) {
                          cls = 'bg-emerald-500/15 text-emerald-300';
                        } else if (line.startsWith('-') && !line.startsWith('---')) {
                          cls = 'bg-rose-500/15 text-rose-300';
                        } else if (line.startsWith('@@')) {
                          cls = 'bg-cyan-500/15 text-cyan-300 font-semibold';
                        } else if (line.startsWith('diff --git') || line.startsWith('---') || line.startsWith('+++')) {
                          cls = 'text-slate-500';
                        }
                        return (
                          <div key={i} className={`px-1.5 whitespace-pre-wrap break-all ${cls}`}>
                            {line || ' '}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
