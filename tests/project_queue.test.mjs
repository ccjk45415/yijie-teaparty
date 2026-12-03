import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import queueModule from '../electron/project_queue.cjs';

const { createProjectQueue } = queueModule;

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'yijie-queue-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'queue.json');
  let now = new Date(2026, 11, 4, 9, 15).getTime();
  const open = () => createProjectQueue(file, () => now).update;
  const update = open();
  const add = (input = {}) => update('create', {
    groupId: 'team-a', workspace: directory, goal: 'Run project checks', ...input,
  }).task;
  return { directory, file, update, add, open, time: () => now, setTime: (value) => { now = value; } };
}

test('scheduled goals and checkpoints survive restart, with manual resume for interrupted runs', (t) => {
  const { update, add, open, setTime, time } = fixture(t);
  const first = add();
  const second = add({ groupId: 'team-b', scheduledAt: time() + 5000 });
  const firstRun = update('start', { id: first.id }).task;
  assert.equal(update('start', { id: second.id }).task, undefined);
  const checkpoint = { phase: 'waves', completedWaveCount: 1, totalWaves: 2 };
  update('checkpoint', { id: first.id, runId: firstRun.runId, checkpoint });

  const reopened = open();
  const interrupted = reopened('list').tasks[0];
  assert.equal(interrupted.status, 'paused');
  assert.equal(interrupted.interrupted, true);
  assert.equal(interrupted.goal, 'Run project checks');
  assert.deepEqual(interrupted.checkpoint, checkpoint);
  assert.equal(reopened('list').tasks[1].status, 'queued');
  reopened('resume', { id: first.id });
  const resumed = reopened('start', { id: first.id }).task;
  assert.equal(resumed.occurrenceId, first.occurrenceId);
  assert.notEqual(resumed.runId, firstRun.runId);
  assert.equal(reopened('finish', { id: first.id, runId: firstRun.runId, outcome: 'completed' }).task, undefined);

  setTime(second.scheduledAt);
  const nextRun = reopened('start', { id: second.id }).task;
  assert.equal(nextRun.status, 'running');
  assert.equal(reopened('list').tasks[0].status, 'running');
});

test('pause drains only the selected task, protects its checkpoint, and leaves other tasks running', (t) => {
  const { update, add } = fixture(t);
  const first = update('start', { id: add().id }).task;
  const second = update('start', { id: add({ groupId: 'team-b' }).id }).task;
  assert.equal(update('pause', { id: first.id }).task.status, 'pausing');
  assert.equal(update('resume', { id: first.id }).task, undefined);
  assert.equal(update('remove', { id: first.id }).tasks.length, 2);
  const checkpoint = { phase: 'verifying', completedWaveCount: 2, totalWaves: 2 };
  update('checkpoint', { id: first.id, runId: first.runId, checkpoint });
  const paused = update('finish', { id: first.id, runId: first.runId, outcome: 'paused' }).task;
  assert.equal(paused.status, 'paused');
  assert.deepEqual(paused.checkpoint, checkpoint);
  assert.equal(update('list').tasks[1].status, 'running');
  const future = add();
  const all = update('pauseAll').tasks;
  assert.equal(all.find((task) => task.id === second.id).status, 'pausing');
  assert.equal(all.find((task) => task.id === future.id).status, 'paused');
});

test('recurring jobs catch up once and keep their original local time and recurrence', (t) => {
  const { update, add, time, setTime, file } = fixture(t);
  for (const repeat of ['daily', 'weekly']) {
    const scheduledAt = time() + 60 * 60 * 1000;
    const task = add({ repeat, scheduledAt });
    setTime(scheduledAt + 17 * 86400000);
    const run = update('start', { id: task.id }).task;
    const result = update('finish', { id: task.id, runId: run.runId, outcome: 'completed' }).task;
    assert.equal(result.status, 'queued');
    assert.equal(result.lastResult.status, 'completed');
    assert.equal(result.started, false);
    assert.notEqual(result.occurrenceId, task.occurrenceId);
    assert.ok(result.scheduledAt > time());
    assert.equal(new Date(result.scheduledAt).getHours(), new Date(scheduledAt).getHours());
    assert.equal(new Date(result.scheduledAt).getMinutes(), 15);
    if (repeat === 'weekly') assert.equal(new Date(result.scheduledAt).getDay(), new Date(scheduledAt).getDay());
  }
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).tasks.length, 2);
  assert.throws(() => add({ goal: '   ' }), /任务目标/);
  assert.throws(() => add({ scheduledAt: time() - 1 }), /运行时间/);
});
