const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function nextOccurrence(scheduledAt, now, repeat, anchor) {
  const next = new Date(scheduledAt);
  const initial = new Date(anchor ?? scheduledAt);
  const time = [initial.getHours(), initial.getMinutes(), initial.getSeconds(), initial.getMilliseconds()];
  const interval = repeat === 'weekly' ? 7 : 1;
  do {
    next.setDate(next.getDate() + interval);
    next.setHours(...time);
  } while (next.getTime() <= now);
  return next.getTime();
}

function createProjectQueue(file, clock = Date.now) {
  let state;

  function commit(tasks) {
    const next = { revision: state.revision + 1, tasks };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(file + '.tmp', file);
    state = next;
  }

  function recover() {
    if (!state) {
      try {
        state = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (!Number.isSafeInteger(state?.revision) || !Array.isArray(state.tasks)) {
          state = undefined;
          throw new Error('任务队列存档格式无效');
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        state = { revision: 0, tasks: [] };
      }
    }
    if (state.tasks.some((task) => ['running', 'pausing'].includes(task.status))) {
      commit(state.tasks.map((task) => ['running', 'pausing'].includes(task.status)
        ? { ...task, status: 'paused', runId: null, interrupted: true }
        : task));
    }
    return state;
  }

  function update(action, input = {}) {
    if (!state) recover();
    const now = clock();
    if (action === 'list') return { ...state };
    if (action === 'create') {
      const groupId = String(input.groupId || '').trim();
      const workspace = String(input.workspace || '').trim();
      const goal = String(input.goal || '').trim();
      const repeat = input.repeat || 'once';
      const scheduledAt = input.scheduledAt ?? now;
      if (!groupId || !workspace || !goal || goal.length > 12000 ||
          !['once', 'daily', 'weekly'].includes(repeat) ||
          !Number.isSafeInteger(scheduledAt) || !Number.isFinite(new Date(scheduledAt).getTime()) ||
          (scheduledAt < now && (input.scheduledAt != null || repeat !== 'once'))) {
        throw new Error('请填写有效的项目、任务目标和运行时间');
      }
      const task = {
        id: randomUUID(), groupId, workspace, goal, repeat, scheduledAt, anchor: scheduledAt,
        status: 'queued', occurrenceId: randomUUID(), runId: null, started: false,
      };
      commit([...state.tasks, task]);
      return { ...state, task };
    }
    if (action === 'pauseAll') {
      const tasks = state.tasks.map((item) => item.status === 'queued' || item.status === 'running'
        ? { ...item, status: item.runId ? 'pausing' : 'paused' }
        : item);
      if (tasks.some((item, index) => item !== state.tasks[index])) commit(tasks);
      return { ...state };
    }

    const task = state.tasks.find((candidate) => candidate.id === input.id);
    if (!task) return { ...state };
    const active = Boolean(task.runId && task.runId === input.runId);
    let next = task;

    if (action === 'start' && task.status === 'queued' && task.scheduledAt <= now) {
      next = { ...task, status: 'running', runId: randomUUID(), started: true, interrupted: false };
    } else if (action === 'pause' && ['queued', 'running'].includes(task.status)) {
      next = { ...task, status: task.runId ? 'pausing' : 'paused' };
    } else if (action === 'resume' && task.status === 'paused') {
      next = { ...task, status: 'queued' };
    } else if (action === 'retry' && task.status === 'failed') {
      next = { ...task, status: 'queued', error: undefined };
    } else if (action === 'unavailable' && task.status === 'queued') {
      next = { ...task, status: 'failed', error: input.error };
    } else if (action === 'checkpoint' && active) {
      next = { ...task, checkpoint: input.checkpoint };
    } else if (action === 'finish' && active) {
      if (input.outcome === 'paused' || (task.status === 'pausing' && input.outcome !== 'completed')) {
        next = { ...task, status: 'paused', runId: null };
      } else if (input.outcome === 'completed' || input.outcome === 'failed') {
        const completed = input.outcome === 'completed';
        const result = { status: input.outcome, at: now, error: input.error };
        next = { ...task, status: result.status, runId: null, lastResult: result, error: input.error };
        if (task.repeat !== 'once') {
          next = {
            ...next, status: task.status === 'pausing' ? 'paused' : 'queued',
            scheduledAt: nextOccurrence(task.scheduledAt, now, task.repeat, task.anchor),
            occurrenceId: randomUUID(), started: false, checkpoint: undefined, error: undefined,
          };
        } else if (completed) {
          next = { ...next, checkpoint: undefined };
        }
      }
    } else if (action === 'remove' && !task.runId) {
      commit(state.tasks.filter((item) => item !== task));
      return { ...state };
    }

    if (next !== task) commit(state.tasks.map((item) => item === task ? next : item));
    return { ...state, task: next !== task ? next : undefined };
  }

  return { update, recover };
}

module.exports = { createProjectQueue };
