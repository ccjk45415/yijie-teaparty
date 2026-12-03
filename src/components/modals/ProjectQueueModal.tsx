import React, { useState } from 'react';
import { FolderOpen, ListTodo, X } from 'lucide-react';
import type { AppLanguage } from '../../i18n';
import type { ChatGroup } from '../../types';
import type { ProjectRepeat, ProjectTask } from '../../projectQueue';

const translations = {
  'zh-CN': {
    title: '任务队列', project: '项目', goal: '任务目标与验收标准', placeholder: '说明要完成的工作，以及怎样判断达标',
    timing: '运行时间', now: '立即排队', scheduled: '定时启动', repeat: '重复', once: '仅一次', daily: '每天', weekly: '每周',
    add: '添加任务', empty: '暂无任务', bind: '请先为群聊绑定工作区并添加智能体。',
    timingHint: '按本机时间运行。应用须保持运行，重新打开后会补跑一次到期任务。',
    pause: '暂停', resume: '继续', retry: '重试', remove: '移除', open: '打开项目', close: '关闭',
    queued: '等待运行', running: '运行中', pausing: '等待当前步骤结束', paused: '已暂停', completed: '已完成', failed: '失败',
    interrupted: '上次运行中断，可手动继续。', lastResult: '上次结果', progress: '已完成波次',
    invalidTime: '请选择未来的运行时间。', unavailable: '项目、绑定工作区或智能体已变更或不可用。',
    noReply: '智能体未返回有效结果。', runLost: '任务运行记录已失效。', verifyFailed: '任务未通过验收。', saveFailed: '保存项目设置失败，请重试。',
  },
  'ja-JP': {
    title: 'タスクキュー', project: 'プロジェクト', goal: '目標と完了条件', placeholder: '作業内容と完了の判断基準を入力',
    timing: '実行時刻', now: 'すぐに実行', scheduled: '予約実行', repeat: '繰り返し', once: '一度のみ', daily: '毎日', weekly: '毎週',
    add: 'タスクを追加', empty: 'タスクがありません', bind: 'ワークスペースを紐付け、エージェントを追加してください。',
    timingHint: '端末の時刻で実行します。アプリを再起動すると、期限を過ぎたタスクを一度実行します。',
    pause: '一時停止', resume: '再開', retry: '再試行', remove: '削除', open: 'プロジェクトを開く', close: '閉じる',
    queued: '待機中', running: '実行中', pausing: '現在のステップの終了待ち', paused: '一時停止中', completed: '完了', failed: '失敗',
    interrupted: '前回の実行が中断されました。手動で再開できます。', lastResult: '前回の結果', progress: '完了済みの波',
    invalidTime: '未来の実行時刻を選んでください。', unavailable: 'プロジェクト、ワークスペース、またはエージェントが利用できません。',
    noReply: 'エージェントから有効な応答がありません。', runLost: 'タスクの実行情報が失効しました。', verifyFailed: '完了条件を満たしませんでした。', saveFailed: 'プロジェクト設定を保存できませんでした。再試行してください。',
  },
  'en-US': {
    title: 'Task queue', project: 'Project', goal: 'Goal and acceptance criteria', placeholder: 'Describe the work and how to verify it',
    timing: 'Start time', now: 'Queue now', scheduled: 'Schedule', repeat: 'Repeat', once: 'Once', daily: 'Daily', weekly: 'Weekly',
    add: 'Add task', empty: 'No tasks yet', bind: 'Bind a workspace and add an agent to a group first.',
    timingHint: 'Uses local time while the app is open. On reopening, overdue tasks run once.',
    pause: 'Pause', resume: 'Resume', retry: 'Retry', remove: 'Remove', open: 'Open project', close: 'Close',
    queued: 'Queued', running: 'Running', pausing: 'Finishing the current step', paused: 'Paused', completed: 'Completed', failed: 'Failed',
    interrupted: 'Interrupted in the previous session. Resume to continue.', lastResult: 'Last result', progress: 'Waves completed',
    invalidTime: 'Choose a start time in the future.', unavailable: 'The project, bound workspace, or agents are no longer available.',
    noReply: 'The agent returned no usable reply.', runLost: 'The task run is no longer current.', verifyFailed: 'The task did not pass verification.', saveFailed: 'Could not save the project settings. Try again.',
  },
};

export const queueText = (language?: AppLanguage) => translations[language || 'zh-CN'] || translations['zh-CN'];

const field = 'w-full rounded-xl border border-white/15 bg-slate-950/50 px-3 py-2 text-sm text-slate-100';
const actionButton = 'rounded-lg px-2 py-1 text-xs text-cyan-200 hover:bg-white/10 disabled:opacity-40';

export function ProjectQueueModal({
  lang, groups, activeGroupId, tasks, error, onClose, onOpenGroup, onChange,
}: {
  lang: AppLanguage;
  groups: ChatGroup[];
  activeGroupId: string;
  tasks: ProjectTask[];
  error: string;
  onClose: () => void;
  onOpenGroup: (groupId: string) => void;
  onChange: Window['teaparty']['updateProjectQueue'];
}) {
  const t = queueText(lang);
  const available = groups.filter((group) => group.workspacePath && group.memberAgentIds.length);
  const [groupId, setGroupId] = useState(available.find((group) => group.id === activeGroupId)?.id || available[0]?.id || '');
  const [goal, setGoal] = useState('');
  const [scheduled, setScheduled] = useState(false);
  const [time, setTime] = useState('');
  const [repeat, setRepeat] = useState<ProjectRepeat>('once');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const project = available.find((group) => group.id === groupId);
  const formatDate = (value: number) => new Date(value).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });

  const change = async (action: Parameters<typeof onChange>[0], input: Parameters<typeof onChange>[1]) => {
    setBusy(true);
    setLocalError('');
    try {
      await onChange(action, input);
      return true;
    } catch (failure) {
      setLocalError(failure instanceof Error ? failure.message : String(failure));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm">
      <section role="dialog" aria-modal="true" aria-label={t.title}
        className="liquid-glass flex max-h-[88vh] w-[880px] max-w-full flex-col rounded-2xl border border-cyan-400/35 bg-slate-950/85 text-slate-100 shadow-2xl">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <h2 className="flex items-center gap-2 text-sm font-bold"><ListTodo size={18} className="text-cyan-300" />{t.title}</h2>
          <button type="button" aria-label={t.close} onClick={onClose} className={actionButton}><X size={19} /></button>
        </header>
        <div className="grid min-h-0 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <form className="space-y-3 border-white/10 p-5 md:border-r" onSubmit={async (event) => {
            event.preventDefault();
            if (!project || !goal.trim()) return;
            const scheduledAt = scheduled ? new Date(time).getTime() : undefined;
            if (scheduled && (!Number.isFinite(scheduledAt) || scheduledAt! <= Date.now())) {
              setLocalError(t.invalidTime);
              return;
            }
            if (await change('create', {
              groupId, workspace: project.workspacePath, goal, repeat: scheduled ? repeat : 'once', scheduledAt,
            })) setGoal('');
          }}>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>{t.project}</span>
              <select className={field} value={groupId} onChange={(event) => setGroupId(event.target.value)} required>
                {!available.length && <option value="">—</option>}
                {available.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </label>
            <p className="flex items-start gap-1.5 break-all text-xs text-slate-400">
              {project && <FolderOpen size={14} className="shrink-0" />}{project?.workspacePath || t.bind}
            </p>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>{t.goal}</span>
              <textarea className={field + ' min-h-28 resize-y'} value={goal} placeholder={t.placeholder}
                maxLength={12000} required onChange={(event) => setGoal(event.target.value)} />
            </label>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>{t.timing}</span>
              <select className={field} value={scheduled ? 'scheduled' : 'now'} onChange={(event) => setScheduled(event.target.value === 'scheduled')}>
                <option value="now">{t.now}</option>
                <option value="scheduled">{t.scheduled}</option>
              </select>
            </label>
            {scheduled && (
              <div className="space-y-2">
                <input aria-label={t.timing} className={field + ' [color-scheme:dark]'} type="datetime-local" value={time}
                  required onChange={(event) => setTime(event.target.value)} />
                <label className="block space-y-1 text-xs text-slate-300">
                  <span>{t.repeat}</span>
                  <select className={field} value={repeat} onChange={(event) => setRepeat(event.target.value as ProjectRepeat)}>
                    {(['once', 'daily', 'weekly'] as const).map((option) => <option key={option} value={option}>{t[option]}</option>)}
                  </select>
                </label>
                <p className="text-xs leading-relaxed text-slate-400">{t.timingHint}</p>
              </div>
            )}
            <button type="submit" disabled={!project || !goal.trim() || busy}
              className="rounded-xl bg-cyan-300 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-200 disabled:opacity-40">{t.add}</button>
          </form>
          <div className="min-w-0 space-y-2 p-5">
            {!tasks.length && <p className="text-sm text-slate-400">{t.empty}</p>}
            {[...tasks].reverse().map((task) => {
              const group = groups.find((item) => item.id === task.groupId);
              return (
                <article key={task.id} className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="min-w-0 truncate text-xs text-cyan-200">{group?.name || task.workspace}</strong>
                    <span className="shrink-0 rounded-md border border-white/15 px-2 py-0.5 text-[11px]">{t[task.status]}</span>
                  </div>
                  <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-sm">{task.goal}</p>
                  {(task.status === 'queued' || task.status === 'paused' || task.repeat !== 'once') &&
                    <p className="text-xs text-slate-400">{formatDate(task.scheduledAt)} · {t[task.repeat]}</p>}
                  {task.checkpoint?.totalWaves > 0 &&
                    <p className="text-xs text-slate-400">{t.progress} {task.checkpoint.completedWaveCount}/{task.checkpoint.totalWaves}</p>}
                  {task.interrupted && task.status === 'paused' && <p className="text-xs text-amber-200">{t.interrupted}</p>}
                  {task.repeat !== 'once' && task.lastResult &&
                    <p className="text-xs text-slate-400">{t.lastResult} · {t[task.lastResult.status]} · {formatDate(task.lastResult.at)}</p>}
                  {(task.error || task.lastResult?.error) && <p className="break-words text-xs text-rose-300">{task.error || task.lastResult?.error}</p>}
                  <div className="flex flex-wrap gap-1">
                    {group && <button type="button" className={actionButton} onClick={() => onOpenGroup(group.id)}>{t.open}</button>}
                    {['queued', 'running', 'paused', 'failed'].includes(task.status) &&
                      <button type="button" disabled={busy} className={actionButton} onClick={() => void change(
                        task.status === 'paused' ? 'resume' : task.status === 'failed' ? 'retry' : 'pause', { id: task.id }
                      )}>{task.status === 'paused' ? t.resume : task.status === 'failed' ? t.retry : t.pause}</button>}
                    {!task.runId && <button type="button" disabled={busy} className={actionButton}
                      onClick={() => void change('remove', { id: task.id })}>{t.remove}</button>}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
        {(localError || error) && <p role="alert" className="border-t border-white/10 px-5 py-3 text-sm text-rose-300">{localError || error}</p>}
      </section>
    </div>
  );
}
