import React from 'react';
import { Play, X, GitBranch } from 'lucide-react';
import { AppLanguage, tr } from '../../i18n';

export interface DagPlanPreviewWaveItem {
  dagId: string;
  dependsOn: string[];
  wave: number;
  title: string;
  assigneeName: string;
}

export function DagPlanApprovalModal({
  waves,
  projectName,
  lang,
  onApprove,
  onCancel,
}: {
  waves: DagPlanPreviewWaveItem[][];
  projectName?: string;
  lang?: AppLanguage;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const totalTasks = waves.reduce((s, w) => s + w.length, 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="liquid-glass rounded-2xl w-[620px] max-w-[95vw] max-h-[82vh] flex flex-col p-5 border border-cyan-400/40">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <GitBranch size={17} className="text-cyan-300" />
            <div>
              {projectName && <div className="text-[11px] text-cyan-200">{projectName}</div>}
              <div className="font-bold text-sm text-white">{tr(lang, 'dagApproveTitle')}</div>
              <div className="text-[11px] text-slate-400">
                {tr(lang, 'dagApproveSub')
                  .replace('{tasks}', String(totalTasks))
                  .replace('{waves}', String(waves.length))}
              </div>
            </div>
          </div>
          <button onClick={onCancel} className="p-1 text-slate-400 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-3 space-y-3">
          {waves.map((w, idx) => (
            <div key={idx} className="p-3 rounded-xl bg-black/30 border border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-cyan-300">
                  {tr(lang, 'dagWaveLabel').replace('{n}', String(idx + 1))}
                </span>
                {w.length > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">
                    {tr(lang, 'dagParallelBadge')}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {w.map((it) => (
                  <div key={it.dagId} className="p-2 rounded-lg bg-white/5 border border-white/5 space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/25 text-violet-200 font-mono text-[10px]">
                          {it.dagId}
                        </span>
                        <span className="font-semibold text-white truncate">@{it.assigneeName}</span>
                      </div>
                      {it.dependsOn.length > 0 && (
                        <span className="text-[10px] text-amber-300 font-mono shrink-0">
                          after: {it.dependsOn.join(', ')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-200">{it.title}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
          >
            {tr(lang, 'cancel')}
          </button>
          <button
            onClick={onApprove}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-400 text-slate-950 hover:opacity-90 cursor-pointer"
          >
            <Play size={13} />
            <span>{tr(lang, 'dagApproveBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
