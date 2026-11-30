import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { parseTaskDirectives, buildDagWaves } from '../src/utils/taskDag.mjs';

const require = createRequire(import.meta.url);
const worktreeManager = require('../electron/worktree_manager.cjs');
const securityGuard = require('../electron/security_guard.cjs');
const { createUsageLedgerService } = require('../electron/usage_ledger.cjs');

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}

function makeTempGitRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-test-repo-'));
  git(dir, ['init']);
  git(dir, ['config', 'user.name', 'TestUser']);
  git(dir, ['config', 'user.email', 'test@local']);
  fs.writeFileSync(path.join(dir, 'README.md'), '# Init\n', 'utf8');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-m', 'initial commit']);
  return dir;
}

test('Worktree: AI 自行 git commit 后成果绝不丢失且可与未提交队友正常合并', async () => {
  const repo = makeTempGitRepo();
  try {
    const wtRes = await worktreeManager.createParallelWorktrees(repo, [
      { id: 'ag1', name: '成员A' },
      { id: 'ag2', name: '成员B' },
    ]);
    assert.equal(wtRes.ok, true);
    assert.equal(wtRes.worktrees.length, 2);

    const [wtA, wtB] = wtRes.worktrees;
    // 成员 A 写完代码后自己 git commit（工作区变干净）
    fs.writeFileSync(path.join(wtA.worktreePath, 'feature_a.txt'), 'from A self-commit', 'utf8');
    git(wtA.worktreePath, ['add', '-A']);
    git(wtA.worktreePath, ['commit', '-m', 'A self commit']);
    assert.equal(git(wtA.worktreePath, ['status', '--porcelain']), '');

    // 成员 B 写完代码未提交
    fs.writeFileSync(path.join(wtB.worktreePath, 'feature_b.txt'), 'from B uncommitted', 'utf8');

    const mergeRes = await worktreeManager.finalizeAndMergeWorktrees(repo, wtRes.worktrees);
    assert.equal(mergeRes.ok, true);
    assert.equal(mergeRes.hasConflict, false);
    assert.equal(mergeRes.merged.length, 2);

    assert.equal(fs.readFileSync(path.join(repo, 'feature_a.txt'), 'utf8'), 'from A self-commit');
    assert.equal(fs.readFileSync(path.join(repo, 'feature_b.txt'), 'utf8'), 'from B uncommitted');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('Worktree: 多 AI 修改同一文件时触发冲突预检并阻止覆写', async () => {
  const repo = makeTempGitRepo();
  try {
    const wtRes = await worktreeManager.createParallelWorktrees(repo, [
      { id: 'ag1', name: '成员A' },
      { id: 'ag2', name: '成员B' },
    ]);
    assert.equal(wtRes.ok, true);
    const [wtA, wtB] = wtRes.worktrees;

    fs.writeFileSync(path.join(wtA.worktreePath, 'README.md'), '# Changed by A\n', 'utf8');
    fs.writeFileSync(path.join(wtB.worktreePath, 'README.md'), '# Changed by B\n', 'utf8');

    const mergeRes = await worktreeManager.finalizeAndMergeWorktrees(repo, wtRes.worktrees);
    assert.equal(mergeRes.ok, false);
    assert.equal(mergeRes.hasConflict, true);
    assert.ok(mergeRes.conflictedFiles.includes('README.md'));
    assert.equal(fs.readFileSync(path.join(repo, 'README.md'), 'utf8'), '# Init\n');

    await worktreeManager.cleanupWorktrees(repo, wtRes.worktrees);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('无损持久化回滚: 完整保留合并前的未跟踪文件与本地修改，且支持跨重启恢复', async () => {
  const repo = makeTempGitRepo();
  try {
    // 合并前：修改已跟踪文件 + 新建未跟踪文件 + 写入 .yijie/MEMORY.md
    fs.writeFileSync(path.join(repo, 'README.md'), '# Local Dirty Edit\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'untracked_draft.txt'), 'keep me safe!', 'utf8');
    fs.mkdirSync(path.join(repo, '.yijie'), { recursive: true });
    fs.writeFileSync(path.join(repo, '.yijie', 'MEMORY.md'), '# Project Memory\n', 'utf8');

    const wtRes = await worktreeManager.createParallelWorktrees(repo, [
      { id: 'ag1', name: '成员A' },
      { id: 'ag2', name: '成员B' },
    ]);
    assert.equal(wtRes.ok, true);
    fs.writeFileSync(path.join(wtRes.worktrees[0].worktreePath, 'new_from_ai.txt'), 'ai output', 'utf8');

    const mergeRes = await worktreeManager.finalizeAndMergeWorktrees(repo, wtRes.worktrees);
    assert.equal(mergeRes.ok, true);
    assert.equal(fs.existsSync(path.join(repo, 'new_from_ai.txt')), true);

    // 模拟软件重启：仅从磁盘重新加载持久化快照
    const reloadedSnap = await worktreeManager.loadLastRollbackSnapshot(repo);
    assert.ok(reloadedSnap);
    assert.ok(reloadedSnap.headSha);
    assert.ok(reloadedSnap.treeSha);

    // 执行无损回滚
    const rbRes = await worktreeManager.rollbackWorkspace(repo, reloadedSnap);
    assert.equal(rbRes.ok, true, rbRes.error);

    // 验证合并引入的文件已被撤销，而合并前的本地修改、未跟踪文件与 .yijie/MEMORY.md 全部完好无损！
    assert.equal(fs.existsSync(path.join(repo, 'new_from_ai.txt')), false);
    assert.equal(fs.readFileSync(path.join(repo, 'README.md'), 'utf8').replace(/\r\n/g, '\n'), '# Local Dirty Edit\n');
    assert.equal(fs.readFileSync(path.join(repo, 'untracked_draft.txt'), 'utf8'), 'keep me safe!');
    assert.equal(
      fs.readFileSync(path.join(repo, '.yijie', 'MEMORY.md'), 'utf8').replace(/\r\n/g, '\n'),
      '# Project Memory\n'
    );

    // 回滚后持久化快照应已清空
    const afterSnap = await worktreeManager.loadLastRollbackSnapshot(repo);
    assert.equal(afterSnap, null);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('Worktree: 非 Git 目录返回 skipped=true 供上层降级串行', async () => {
  const nonGitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-nongit-'));
  try {
    const res = await worktreeManager.createParallelWorktrees(nonGitDir, [
      { id: 'ag1', name: 'A' },
      { id: 'ag2', name: 'B' },
    ]);
    assert.equal(res.ok, false);
    assert.equal(res.skipped, true);
    assert.ok(res.reason);
  } finally {
    fs.rmSync(nonGitDir, { recursive: true, force: true });
  }
});

test('安全沙盒: 拦截 ../ 越权、符号链接/目录联接逃逸以及未授权 teaparty-local 预览路径', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-sandbox-'));
  const ws = path.join(root, 'workspace');
  const outside = path.join(root, 'outside_secret');
  fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(outside, { recursive: true });
  const wsFile = path.join(ws, 'index.html');
  const secretFile = path.join(outside, 'secret.txt');
  fs.writeFileSync(wsFile, '<h1>ok</h1>', 'utf8');
  fs.writeFileSync(secretFile, 'top-secret', 'utf8');

  try {
    // 1. 合法工作区内路径放行
    assert.equal(
      securityGuard.resolveWorkspacePath('index.html', ws).toLowerCase(),
      fs.realpathSync(wsFile).toLowerCase()
    );

    // 2. ../ 越权拦截
    assert.throws(() => securityGuard.resolveWorkspacePath('../outside_secret/secret.txt', ws), /安全沙盒已拦截/);

    // 3. 目录联接 (junction) / 符号链接逃逸拦截
    const linkDir = path.join(ws, 'escape_link');
    fs.symlinkSync(outside, linkDir, process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(
      () => securityGuard.resolveWorkspacePath(path.join('escape_link', 'secret.txt'), ws),
      /安全沙盒已拦截/
    );
    // 指向不存在文件的逃逸也必须被拦截
    assert.throws(
      () => securityGuard.resolveWorkspacePath(path.join('escape_link', 'new_evil.txt'), ws, { forWrite: true }),
      /安全沙盒已拦截/
    );

    // 4. teaparty-local:// 预览协议白名单校验
    assert.equal(securityGuard.isAuthorizedPreviewFile(wsFile, [ws], []), true);
    assert.equal(securityGuard.isAuthorizedPreviewFile(secretFile, [ws], []), false);
    assert.equal(securityGuard.isAuthorizedPreviewFile(path.join(linkDir, 'secret.txt'), [ws], []), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('自动验收命令: 正确识别成功与失败退出码', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-verify-'));
  try {
    const passRes = await worktreeManager.runVerifyCommand(dir, 'Write-Output "VERIFY_OK"', 30);
    assert.equal(passRes.ok, true);
    assert.match(passRes.output, /VERIFY_OK/);

    const failRes = await worktreeManager.runVerifyCommand(dir, 'Write-Error "VERIFY_FAIL"; exit 2', 30);
    assert.equal(failRes.ok, false);
    assert.notEqual(failRes.exitCode, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Worktree: git commit 失败时中止合并并完整保留现场绝不清理成果', async () => {
  const repo = makeTempGitRepo();
  try {
    // 注入一个必败的 pre-commit hook 模拟提交失败
    const hookPath = path.join(repo, '.git', 'hooks', 'pre-commit');
    fs.writeFileSync(hookPath, '#!/bin/sh\necho "hook rejected"\nexit 1\n', { mode: 0o755 });

    const wtRes = await worktreeManager.createParallelWorktrees(repo, [
      { id: 'ag1', name: '成员A' },
      { id: 'ag2', name: '成员B' },
    ]);
    assert.equal(wtRes.ok, true);
    const [wtA] = wtRes.worktrees;
    const savedFile = path.join(wtA.worktreePath, 'precious_work.txt');
    fs.writeFileSync(savedFile, 'do not lose this!', 'utf8');

    const mergeRes = await worktreeManager.finalizeAndMergeWorktrees(repo, wtRes.worktrees);
    assert.equal(mergeRes.ok, false);
    assert.equal(mergeRes.preservedWorktrees, true);
    // 关键验证：临时 Worktree 与里面的代码文件必须完好保留，绝未被删除！
    assert.equal(fs.existsSync(savedFile), true);
    assert.equal(fs.readFileSync(savedFile, 'utf8'), 'do not lose this!');

    await worktreeManager.cleanupWorktrees(repo, wtRes.worktrees);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('事务级回滚: 完整还原 staged / unstaged / untracked 三态', async () => {
  const repo = makeTempGitRepo();
  try {
    fs.writeFileSync(path.join(repo, 'staged.txt'), 'v1', 'utf8');
    fs.writeFileSync(path.join(repo, 'unstaged.txt'), 'v1', 'utf8');
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'base files']);

    // 制造三态：1) staged 修改  2) unstaged 修改  3) untracked 新文件
    fs.writeFileSync(path.join(repo, 'staged.txt'), 'v2-staged', 'utf8');
    git(repo, ['add', 'staged.txt']);
    fs.writeFileSync(path.join(repo, 'unstaged.txt'), 'v2-unstaged', 'utf8');
    fs.writeFileSync(path.join(repo, 'brand_new.txt'), 'untracked-data', 'utf8');

    const snap = await worktreeManager.createRollbackSnapshot(repo, '三态快照');
    assert.equal(snap.ok, true);
    assert.ok(snap.stagedTreeSha);
    assert.ok(snap.treeSha);

    // 破坏工作区
    fs.writeFileSync(path.join(repo, 'extra_ai.txt'), 'temp', 'utf8');
    fs.writeFileSync(path.join(repo, 'staged.txt'), 'corrupted', 'utf8');

    const rbRes = await worktreeManager.rollbackWorkspace(repo, snap);
    assert.equal(rbRes.ok, true, rbRes.error);

    const statusLines = git(repo, ['status', '--porcelain', '-uall']).split(/\r?\n/).filter(Boolean);
    assert.ok(statusLines.some((l) => l.startsWith('M ') && l.endsWith('staged.txt')), `应保留 staged 状态: ${statusLines}`);
    assert.ok(statusLines.some((l) => l.startsWith(' M') && l.endsWith('unstaged.txt')), `应保留 unstaged 状态: ${statusLines}`);
    assert.ok(statusLines.some((l) => l.startsWith('??') && l.endsWith('brand_new.txt')), `应保留 untracked 状态: ${statusLines}`);
    assert.equal(fs.existsSync(path.join(repo, 'extra_ai.txt')), false);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('安全沙盒: 绑定的 workspace 目录不存在时直接报错，不退回 process.cwd()', () => {
  const nonExistWs = path.join(os.tmpdir(), `yijie-nonexist-${Date.now()}`);
  assert.throws(
    () => securityGuard.resolveWorkspacePath('package.json', nonExistWs),
    /绑定的工作区目录不存在/
  );
});

test('Worktree: 合并时自动审计并报告被修改的测试文件', async () => {
  const repo = makeTempGitRepo();
  try {
    const wtRes = await worktreeManager.createParallelWorktrees(repo, [
      { id: 'ag1', name: '成员A' },
      { id: 'ag2', name: '成员B' },
    ]);
    assert.equal(wtRes.ok, true);
    fs.mkdirSync(path.join(wtRes.worktrees[0].worktreePath, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(wtRes.worktrees[0].worktreePath, 'tests', 'core.test.mjs'), '// edited', 'utf8');

    const mergeRes = await worktreeManager.finalizeAndMergeWorktrees(repo, wtRes.worktrees);
    assert.equal(mergeRes.ok, true);
    assert.equal(mergeRes.modifiedTestFiles.length, 1);
    assert.match(mergeRes.modifiedTestFiles[0], /tests\/core\.test\.mjs/);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DAG 调度器: 兼容旧格式、支持多依赖分波次拓扑排序及环检测破环', () => {
  // 1. 标准 3 波次菱形 DAG：T1 -> (T2, T3 并行) -> T4
  const reply = [
    '[TASK:T1 @架构师] 制定接口规范',
    '[TASK:T2 after:T1 @战斗开发] 开发战斗系统',
    '[TASK:T3 after:T1 @界面开发] 开发游戏界面',
    '[TASK:T4 after:T2,T3 @测试] 集成与自动测试',
  ].join('\n');
  const parsed = parseTaskDirectives(reply);
  assert.equal(parsed.length, 4);
  assert.deepEqual(parsed[3].dependsOn, ['T2', 'T3']);

  const dag = buildDagWaves(parsed);
  assert.equal(dag.hasDependencies, true);
  assert.equal(dag.hasCycle, false);
  assert.equal(dag.waves.length, 3);
  assert.deepEqual(dag.waves[0].map((x) => x.dagId), ['T1']);
  assert.deepEqual(dag.waves[1].map((x) => x.dagId), ['T2', 'T3']);
  assert.deepEqual(dag.waves[2].map((x) => x.dagId), ['T4']);

  // 2. 向后兼容旧格式 [TASK:@队友名]
  const legacy = parseTaskDirectives('[TASK:@成员A] 写接口\n[TASK:@成员B] 写页面');
  const legacyDag = buildDagWaves(legacy);
  assert.equal(legacyDag.waves.length, 1);
  assert.equal(legacyDag.waves[0].length, 2);

  // 3. 循环依赖安全破环，不死循环
  const cyclic = parseTaskDirectives('[TASK:T1 after:T2 @A] 任务1\n[TASK:T2 after:T1 @B] 任务2');
  const cyclicDag = buildDagWaves(cyclic);
  assert.equal(cyclicDag.hasCycle, true);
  assert.equal(cyclicDag.waves.length, 2);
});

test('DAG 全链路: 单 AI 波次阶段提交后，下一波并行 Worktree 100% 看到新框架代码', async () => {
  const repo = makeTempGitRepo();
  try {
    // Wave 1（单 AI）：直接在主工作区写入框架文件，未手动 commit
    fs.writeFileSync(path.join(repo, 'core_framework.js'), 'export const VERSION = 1;\n', 'utf8');
    const cpRes = await worktreeManager.checkpointWorkspaceWave(repo, 'wave-1');
    assert.equal(cpRes.ok, true);
    assert.equal(cpRes.committed, true);
    assert.ok(cpRes.files.includes('core_framework.js'));

    // Wave 2（双 AI 并行）：拉取 Worktree，两个 AI 都必须能直接看到 Wave 1 的 core_framework.js！
    const wtRes = await worktreeManager.createParallelWorktrees(repo, [
      { id: 'ag1', name: '成员A' },
      { id: 'ag2', name: '成员B' },
    ]);
    assert.equal(wtRes.ok, true);
    for (const wt of wtRes.worktrees) {
      const f = path.join(wt.worktreePath, 'core_framework.js');
      assert.equal(fs.existsSync(f), true, `${wt.agentName} 应能看到 Wave 1 的新框架代码`);
      assert.match(fs.readFileSync(f, 'utf8'), /VERSION = 1/);
    }

    await worktreeManager.cleanupWorktrees(repo, wtRes.worktrees);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('停止保现场: preserveOrCleanupWorktrees 保留有改动的 Worktree，仅清理空 Worktree', async () => {
  const repo = makeTempGitRepo();
  try {
    const wtRes = await worktreeManager.createParallelWorktrees(repo, [
      { id: 'ag1', name: '有产出的A' },
      { id: 'ag2', name: '未动工的B' },
    ]);
    assert.equal(wtRes.ok, true);
    const [wtA, wtB] = wtRes.worktrees;

    // A 写了半小时代码，B 还没动文件
    const aFile = path.join(wtA.worktreePath, 'half_done.ts');
    fs.writeFileSync(aFile, 'export const work = true;', 'utf8');

    const pRes = await worktreeManager.preserveOrCleanupWorktrees(repo, wtRes.worktrees);
    assert.equal(pRes.ok, true);
    assert.equal(pRes.preserved.length, 1);
    assert.equal(pRes.preserved[0].agentName, '有产出的A');
    assert.equal(pRes.cleaned.length, 1);
    assert.equal(pRes.cleaned[0], '未动工的B');

    // 验证 A 的成果完好保留，B 的空目录已清理
    assert.equal(fs.existsSync(aFile), true);
    assert.equal(fs.existsSync(wtB.worktreePath), false);

    await worktreeManager.cleanupWorktrees(repo, [wtA]);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('多版本防 GC 事务快照: 锚定 git ref、回滚前自动备份且精准保持已删除文件为删除态', async () => {
  const repo = makeTempGitRepo();
  try {
    fs.writeFileSync(path.join(repo, 'to_be_deleted.txt'), 'old', 'utf8');
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'add deletable']);

    // 在快照前删除一个已跟踪文件
    fs.unlinkSync(path.join(repo, 'to_be_deleted.txt'));
    const snap = await worktreeManager.createRollbackSnapshot(repo, '含删除态的总快照');
    assert.equal(snap.ok, true);
    assert.ok(snap.gitRef.startsWith('refs/yijie/snapshots/'));

    // 验证 Git ref 已真实锚定防 GC
    const refSha = git(repo, ['rev-parse', snap.gitRef]);
    assert.ok(refSha.length >= 7);

    // 模拟后续合并又写回了新文件与用户新文件
    fs.writeFileSync(path.join(repo, 'to_be_deleted.txt'), 'resurrected', 'utf8');
    fs.writeFileSync(path.join(repo, 'user_after_snap.txt'), 'user wrote later', 'utf8');

    const rbRes = await worktreeManager.rollbackWorkspace(repo, snap);
    assert.equal(rbRes.ok, true, rbRes.error);
    assert.ok(rbRes.backupSnapshotId, '回滚前应自动生成保护备份快照');

    // 关键验证：原本在快照前被删除的跟踪文件，回滚后必须仍然处于已删除状态！
    assert.equal(fs.existsSync(path.join(repo, 'to_be_deleted.txt')), false);
    assert.equal(fs.existsSync(path.join(repo, 'user_after_snap.txt')), false);

    // 多版本快照列表应同时包含总快照与回滚前保护备份
    const history = await worktreeManager.listRollbackSnapshots(repo);
    assert.ok(history.length >= 2);
    assert.ok(history.some((s) => s.id === rbRes.backupSnapshotId));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DAG 校验: 显式报告引用不存在任务编号与自依赖，不再静默丢弃', () => {
  const parsed = parseTaskDirectives(
    '[TASK:T1 after:T1 @A] 自依赖任务\n[TASK:T2 after:T99 @B] 悬空依赖任务'
  );
  const dag = buildDagWaves(parsed);
  assert.equal(dag.invalidDependencies.length, 2);
  assert.ok(dag.invalidDependencies.some((d) => d.taskId === 'T1' && d.reason === 'self'));
  assert.ok(dag.invalidDependencies.some((d) => d.taskId === 'T2' && d.dep === 'T99' && d.reason === 'missing'));
});

test('自动验收命令: 超时时主动清理进程树并返回 timedOut=true', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-timeout-'));
  try {
    const res = await worktreeManager.runVerifyCommand(dir, 'Start-Sleep -Seconds 15', 1);
    assert.equal(res.ok, false);
    assert.equal(res.timedOut, true);
    assert.equal(res.exitCode, 124);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('防 GC 双父提交: 单一 git ref 同时锚定工作区 treeSha 与暂存区 stagedTreeSha', async () => {
  const repo = makeTempGitRepo();
  try {
    fs.writeFileSync(path.join(repo, 'staged.txt'), 'staged-content', 'utf8');
    git(repo, ['add', 'staged.txt']);
    fs.writeFileSync(path.join(repo, 'untracked.txt'), 'untracked-content', 'utf8');

    const snap = await worktreeManager.createRollbackSnapshot(repo, '双父锚定测试');
    assert.equal(snap.ok, true);
    assert.ok(snap.snapshotCommitSha);
    assert.ok(snap.stagedTreeSha);
    assert.ok(snap.treeSha);

    // 验证 snapshotCommitSha 确实是双父提交（HEAD + stagedCommit）
    const parents = git(repo, ['rev-list', '--parents', '-n', '1', snap.snapshotCommitSha]).split(/\s+/);
    assert.equal(parents.length, 3, `应包含 commit + 2 个父提交，实际: ${parents.join(' ')}`);

    // 验证从 gitRef 出发同时可达 treeSha 与 stagedTreeSha，彻底防 Git GC
    const reachable = git(repo, ['rev-list', '--objects', snap.gitRef]);
    assert.ok(reachable.includes(snap.treeSha), 'gitRef 必须可达 treeSha');
    assert.ok(reachable.includes(snap.stagedTreeSha), 'gitRef 必须可达 stagedTreeSha');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('快照磁盘清理: 超过保留上限时自动淘汰并删除旧快照 Git ref', async () => {
  const repo = makeTempGitRepo();
  try {
    const s1 = await worktreeManager.createRollbackSnapshot(repo, 'snap-1', { maxKeep: 2 });
    const s2 = await worktreeManager.createRollbackSnapshot(repo, 'snap-2', { maxKeep: 2 });
    const s3 = await worktreeManager.createRollbackSnapshot(repo, 'snap-3', { maxKeep: 2 });
    assert.equal(s1.ok && s2.ok && s3.ok, true);

    const refs = git(repo, ['for-each-ref', '--format=%(refname)', 'refs/yijie/snapshots/']).split(/\r?\n/).filter(Boolean);
    assert.equal(refs.includes(s1.gitRef), false, '最旧的 s1 gitRef 应已被自动删除');
    assert.equal(refs.includes(s2.gitRef), true);
    assert.equal(refs.includes(s3.gitRef), true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('安全底线: 回滚前自动备份失败时立即中止回滚，绝不破坏当前工作区', async () => {
  const repo = makeTempGitRepo();
  try {
    const snap = await worktreeManager.createRollbackSnapshot(repo, '基准快照');
    assert.equal(snap.ok, true);

    // 模拟当前工作区有用户新改动
    fs.writeFileSync(path.join(repo, 'README.md'), '# User Important Work\n', 'utf8');

    // 用同名目录占位 snapshots.json，人为触发备份元数据写盘失败
    const histFp = path.join(repo, '.yijie', 'snapshots.json');
    fs.unlinkSync(histFp);
    fs.mkdirSync(histFp);

    const rbRes = await worktreeManager.rollbackWorkspace(repo, snap);
    assert.equal(rbRes.ok, false);
    assert.match(rbRes.error, /备份失败/);
    // 关键断言：工作区丝毫未被 reset --hard 破坏！
    assert.equal(fs.readFileSync(path.join(repo, 'README.md'), 'utf8'), '# User Important Work\n');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DAG 断点续作: 持久化保存、读取与清理运行状态', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-dag-state-'));
  try {
    const saveRes = worktreeManager.saveDagRunState(ws, {
      groupId: 'g1',
      leaderAgentId: 'ag-leader',
      completedWaveCount: 1,
      totalWaves: 3,
      waves: [
        [{ dagId: 'T1', dependsOn: [], wave: 1, title: '架构', assigneeAgentId: 'a1', assigneeName: '架构师' }],
        [{ dagId: 'T2', dependsOn: ['T1'], wave: 2, title: '核心', assigneeAgentId: 'a2', assigneeName: '成员A' }],
        [{ dagId: 'T3', dependsOn: ['T2'], wave: 3, title: '测试', assigneeAgentId: 'a3', assigneeName: '测试' }],
      ],
    });
    assert.equal(saveRes.ok, true);

    const loaded = worktreeManager.loadDagRunState(ws);
    assert.ok(loaded);
    assert.equal(loaded.completedWaveCount, 1);
    assert.equal(loaded.totalWaves, 3);
    assert.equal(loaded.waves.length, 3);

    worktreeManager.clearDagRunState(ws);
    assert.equal(worktreeManager.loadDagRunState(ws), null);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test('锁定快照保护: pinned=true 的整轮总快照绝不被旧快照淘汰误删', async () => {
  const repo = makeTempGitRepo();
  try {
    const pinnedSnap = await worktreeManager.createRollbackSnapshot(repo, '整轮总快照', {
      pinned: true,
      maxKeep: 2,
    });
    assert.equal(pinnedSnap.ok, true);
    assert.equal(pinnedSnap.pinned, true);

    // 连续创建 3 个普通波次快照，触发淘汰逻辑
    await worktreeManager.createRollbackSnapshot(repo, 'wave-1', { maxKeep: 2, updateLatest: false });
    await worktreeManager.createRollbackSnapshot(repo, 'wave-2', { maxKeep: 2, updateLatest: false });
    await worktreeManager.createRollbackSnapshot(repo, 'wave-3', { maxKeep: 2, updateLatest: false });

    const refs = git(repo, ['for-each-ref', '--format=%(refname)', 'refs/yijie/snapshots/'])
      .split(/\r?\n/)
      .filter(Boolean);
    assert.equal(refs.includes(pinnedSnap.gitRef), true, 'pinned 总快照的 gitRef 绝不能被淘汰删除');

    const history = await worktreeManager.listRollbackSnapshots(repo);
    assert.ok(history.some((s) => s.id === pinnedSnap.id), 'pinned 总快照必须保留在历史列表中');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('单 AI 统一 Worktree: 绝不误提交用户主工作区里的私人未跟踪文件', async () => {
  const repo = makeTempGitRepo();
  try {
    // 用户主工作区放着自己未提交的私人配置文件
    const privateFile = path.join(repo, 'my_private_draft.env');
    fs.writeFileSync(privateFile, 'LOCAL_SECRET=12345\n', 'utf8');

    // 单 AI 波次同样走独立 Worktree
    const wtRes = await worktreeManager.createParallelWorktrees(repo, [{ id: 'ag1', name: '架构师' }]);
    assert.equal(wtRes.ok, true);
    fs.writeFileSync(path.join(wtRes.worktrees[0].worktreePath, 'arch.ts'), 'export interface Core {}', 'utf8');

    const mergeRes = await worktreeManager.finalizeAndMergeWorktrees(repo, wtRes.worktrees);
    assert.equal(mergeRes.ok, true);

    // 验证架构文件已合入主干，而用户私人文件依然保持未跟踪（绝未被提交进 Git 历史）！
    assert.equal(fs.existsSync(path.join(repo, 'arch.ts')), true);
    assert.equal(fs.existsSync(privateFile), true);
    const tracked = git(repo, ['ls-files']);
    assert.equal(tracked.includes('my_private_draft.env'), false, '私人文件绝不能被提交进 Git 历史');
    assert.equal(tracked.includes('arch.ts'), true);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('DAG 断点原子写盘: 支持 verifying 阶段且无 .tmp 残留文件', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-atomic-dag-'));
  try {
    const res = worktreeManager.saveDagRunState(ws, {
      groupId: 'g1',
      leaderAgentId: 'leader',
      phase: 'verifying',
      completedWaveCount: 2,
      totalWaves: 2,
      waves: [
        [{ dagId: 'T1', dependsOn: [], wave: 1, title: 'A', assigneeAgentId: 'a1', assigneeName: 'A' }],
        [{ dagId: 'T2', dependsOn: ['T1'], wave: 2, title: 'B', assigneeAgentId: 'a2', assigneeName: 'B' }],
      ],
    });
    assert.equal(res.ok, true);
    assert.equal(fs.existsSync(path.join(ws, '.yijie', 'active_dag_run.json.tmp')), false);
    const loaded = worktreeManager.loadDagRunState(ws);
    assert.equal(loaded.phase, 'verifying');
    assert.equal(loaded.completedWaveCount, 2);
  } finally {
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

test('快照解锁: unpinRollbackSnapshot 解除锁定后允许回归常规淘汰', async () => {
  const repo = makeTempGitRepo();
  try {
    const pSnap = await worktreeManager.createRollbackSnapshot(repo, 'pinned-root', { pinned: true, maxKeep: 2 });
    assert.equal(pSnap.ok, true);
    const unpinRes = await worktreeManager.unpinRollbackSnapshot(repo, pSnap.id);
    assert.equal(unpinRes.ok, true);
    assert.equal(unpinRes.changed, true);

    await worktreeManager.createRollbackSnapshot(repo, 'n1', { maxKeep: 2 });
    await worktreeManager.createRollbackSnapshot(repo, 'n2', { maxKeep: 2 });

    const refs = git(repo, ['for-each-ref', '--format=%(refname)', 'refs/yijie/snapshots/'])
      .split(/\r?\n/)
      .filter(Boolean);
    assert.equal(refs.includes(pSnap.gitRef), false, '解锁后超限的旧总快照应被正常淘汰');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('代码 Diff 审阅: getWorkspaceGitDiff 返回修改文件与新增文件补丁', async () => {
  const repo = makeTempGitRepo();
  try {
    fs.writeFileSync(path.join(repo, 'README.md'), '# Init\nAdded Line\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'brand_new.js'), 'console.log("hi");\n', 'utf8');

    const diff = await worktreeManager.getWorkspaceGitDiff(repo);
    assert.equal(diff.ok, true);
    assert.equal(diff.files.length, 2);
    const readmeDiff = diff.files.find((f) => f.file === 'README.md');
    const newDiff = diff.files.find((f) => f.file === 'brand_new.js');
    assert.ok(readmeDiff && readmeDiff.patch.includes('+Added Line'));
    assert.ok(newDiff && newDiff.isNew && newDiff.patch.includes('+console.log("hi");'));
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('战力与用量统计: usage_ledger 准确聚合今日与近 7 天各模型调用次数与 Token', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yijie-usage-'));
  try {
    const svc = createUsageLedgerService(() => dir);
    svc.recordUsageEvent('antigravity', 'a1', 'gemini-4-neon-high', 1200, 800);
    svc.recordUsageEvent('antigravity', 'a1', 'gemini-4-neon-high', 1000, 500);
    svc.recordUsageEvent('codex', 'a2', 'gpt-6.2-sol', 900, 400);

    const stats = svc.getUsageStatsSummary();
    assert.equal(stats.today.totalCalls, 3);
    assert.equal(stats.today.totalTokensIn, 3100);
    assert.equal(stats.today.totalTokensOut, 1700);
    assert.equal(stats.today.byModel[0].modelName, 'gemini-4-neon-high');
    assert.equal(stats.today.byModel[0].calls, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


