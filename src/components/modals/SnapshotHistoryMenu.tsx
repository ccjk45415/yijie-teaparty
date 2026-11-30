import React, { useEffect, useRef, useState } from 'react';
import { History, RotateCcw, ChevronDown, Pin } from 'lucide-react';
import { AppLanguage, tr } from '../../i18n';

export function SnapshotHistoryMenu({
  workspacePath,
  latestSummary,
  rollingBack,
  lang,
  onRollbackTo,
}: {
  workspacePath: string;
  latestSummary?: string;
  rollingBack: boolean;
  lang?: AppLanguage;
  onRollbackTo: (snapshot: any) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const fetchList = async () => {
    setLoading(true);
    try {
      const list = await window.teaparty.listRollbackSnapshots(workspacePath);
      setSnapshots(Array.isArray(list) ? list : []);
    } catch (_) {
      setSnapshots([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    fetchList();
    const onDocClick = (ev: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [open, workspacePath]);

  return (
    <div ref={boxRef} className="relative no-drag shrink-0">
      <button
        disabled={rollingBack}
        onClick={() => setOpen((v) => !v)}
        title={latestSummary || tr(lang, 'snapshotMenuTip')}
        className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 hover:bg-amber-500/30 text-[11px] text-amber-200 font-medium cursor-pointer disabled:opacity-50"
      >
        <History size={12} />
        <span>{rollingBack ? tr(lang, 'rollingBack') : tr(lang, 'rollbackBtn')}</span>
        <ChevronDown size={11} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-80 max-h-96 overflow-y-auto rounded-2xl liquid-glass border border-amber-400/35 shadow-2xl p-2.5 z-50 space-y-1.5">
          <div className="flex items-center justify-between px-1 pb-1.5 border-b border-white/10">
            <span className="text-[11px] font-bold text-amber-200">{tr(lang, 'snapshotHistoryTitle')}</span>
            <span className="text-[10px] text-slate-400">{snapshots.length}</span>
          </div>
          {loading ? (
            <div className="py-6 text-center text-[11px] text-slate-400">{tr(lang, 'loading')}</div>
          ) : snapshots.length === 0 ? (
            <div className="py-6 text-center text-[11px] text-slate-400">{tr(lang, 'snapshotEmpty')}</div>
          ) : (
            snapshots.map((s) => (
              <div
                key={s.id}
                className="p-2 rounded-xl bg-black/35 border border-white/10 hover:border-amber-400/40 transition space-y-1"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 text-[10.5px] font-mono text-amber-300 truncate">
                    {s.pinned && <Pin size={10} className="text-cyan-300 shrink-0" />}
                    <span>{s.headSha?.slice(0, 7)}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400">{s.createdAt ? new Date(s.createdAt).toLocaleTimeString() : ''}</span>
                  </div>
                  <button
                    disabled={rollingBack}
                    onClick={async () => {
                      setOpen(false);
                      await onRollbackTo(s);
                    }}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 text-[10.5px] text-amber-200 cursor-pointer shrink-0"
                  >
                    <RotateCcw size={10} />
                    <span>{tr(lang, 'rollbackHere')}</span>
                  </button>
                </div>
                <div className="text-[11px] text-slate-200 leading-snug break-all">
                  {s.summary || s.id}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
