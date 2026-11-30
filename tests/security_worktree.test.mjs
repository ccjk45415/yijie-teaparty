import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const worktreeManager = require('../electron/worktree_manager.cjs');
const securityGuard = require('../electron/security_guard.cjs');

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
