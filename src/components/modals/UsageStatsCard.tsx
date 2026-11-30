import React, { useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import { AppLanguage, tr } from '../../i18n';

export function UsageStatsCard({ lang }: { lang?: AppLanguage }) {
  const [range, setRange] = useState<'today' | 'week'>('today');
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await window.teaparty.getUsageStats?.();
      setStats(res || null);
    } catch (_) {
      setStats(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const bucket = stats ? stats[range] : null;
  const maxCalls = Math.max(1, ...(bucket?.byModel || []).map((m: any) => m.calls || 0));

  return (
    <div className="p-3.5 rounded-xl bg-black/25 border border-cyan-400/25 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
          <BarChart3 size={14} />
          <span>{tr(lang, 'usageStatsTitle')}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setRange('today')}
            className={`px-2 py-0.5 rounded-lg text-[11px] cursor-pointer ${
              range === 'today' ? 'bg-cyan-400 text-slate-950 font-bold' : 'bg-white/5 text-slate-300'
            }`}
          >
            {tr(lang, 'usageToday')}
          </button>
          <button
            onClick={() => setRange('week')}
            className={`px-2 py-0.5 rounded-lg text-[11px] cursor-pointer ${
              range === 'week' ? 'bg-cyan-400 text-slate-950 font-bold' : 'bg-white/5 text-slate-300'
            }`}
          >
            {tr(lang, 'usageWeek')}
          </button>
          <button
            onClick={load}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
            title={tr(lang, 'refresh')}
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-[11px] text-slate-400 py-3 text-center">{tr(lang, 'loading')}</div>
      ) : !bucket || bucket.totalCalls === 0 ? (
        <div className="text-[11px] text-slate-400 py-3 text-center">{tr(lang, 'usageEmpty')}</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2 rounded-lg bg-white/5">
              <div className="text-[10px] text-slate-400">{tr(lang, 'usageCalls')}</div>
              <div className="text-sm font-bold text-white font-mono">{bucket.totalCalls}</div>
            </div>
            <div className="p-2 rounded-lg bg-white/5">
              <div className="text-[10px] text-slate-400">{tr(lang, 'usageTokensIn')}</div>
              <div className="text-sm font-bold text-cyan-300 font-mono">
                {bucket.totalTokensIn > 1000 ? `${(bucket.totalTokensIn / 1000).toFixed(1)}k` : bucket.totalTokensIn}
              </div>
            </div>
            <div className="p-2 rounded-lg bg-white/5">
              <div className="text-[10px] text-slate-400">{tr(lang, 'usageTokensOut')}</div>
              <div className="text-sm font-bold text-emerald-300 font-mono">
                {bucket.totalTokensOut > 1000 ? `${(bucket.totalTokensOut / 1000).toFixed(1)}k` : bucket.totalTokensOut}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {bucket.byModel.slice(0, 8).map((m: any) => {
              const pct = Math.max(8, Math.round((m.calls / maxCalls) * 100));
              return (
                <div key={`${m.engineType}-${m.modelName}`} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate text-slate-200 font-mono">
                      [{m.engineType}] {m.modelName}
                    </span>
                    <span className="text-cyan-300 font-mono shrink-0 ml-2">
                      {m.calls} {tr(lang, 'usageTimesUnit')}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
