const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

function runGit(cwd, args, timeout = 30000) {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      { cwd, timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err ? err.code || 1 : 0,
          stdout: String(stdout || '').trim(),
          stderr: String(stderr || '').trim(),
        });
      }
    );
  });
}

function ensureExcludePattern(gitDir, pattern) {
  try {
    const excludeFile = path.join(gitDir, 'info', 'exclude');
    fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
    const existing = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
    if (!existing.split(/\r?\n/).some((l) => l.trim() === pattern)) {
      fs.appendFileSync(excludeFile, `${existing.endsWith('\n') || !existing ? '' : '\n'}${pattern}\n`, 'utf8');
    }
  } catch (_) {}
}

async function inspectGitWorkspace(workspace) {
  if (!workspace || !fs.existsSync(workspace)) {
    return { isGit: false, reason: '工作区目录不存在' };
  }
  const top = await runGit(workspace, ['rev-parse', '--show-toplevel']);
  if (!top.ok || !top.stdout) {
    return { isGit: false, reason: '当前工作区不是 Git 仓库' };
  }
  const head = await runGit(workspace, ['rev-parse', 'HEAD']);
  if (!head.ok || !head.stdout) {
    return { isGit: false, reason: 'Git 仓库尚无初始提交 (HEAD)' };
  }
  const branch = await runGit(workspace, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const gitDir = await runGit(workspace, ['rev-parse', '--git-dir']);
  const status = await runGit(workspace, ['status', '--porcelain']);
  return {
    isGit: true,
    repoRoot: path.resolve(top.stdout),
    gitDir: gitDir.ok ? path.resolve(workspace, gitDir.stdout) : path.join(path.resolve(top.stdout), '.git'),
    headSha: head.stdout,
    branch: branch.stdout || 'HEAD',
    dirty: Boolean(status.stdout),
  };
}

async function createRollbackSnapshot(workspace) {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) return { ok: false, error: info.reason };
  let stashSha = '';
  if (info.dirty) {
    // git stash create 生成匿名快照对象，不改动当前工作区
    const st = await runGit(info.repoRoot, ['stash', 'create', 'yijie-rollback-snapshot']);
    if (st.ok && st.stdout) stashSha = st.stdout;
  }
  return {
    ok: true,
    id: `snap-${crypto.randomUUID().slice(0, 8)}`,
    repoRoot: info.repoRoot,
    headSha: info.headSha,
    branch: info.branch,
    stashSha,
    createdAt: new Date().toISOString(),
  };
}

async function rollbackWorkspace(workspace, snapshot) {
  const repoRoot = snapshot?.repoRoot || workspace;
  if (!repoRoot || !snapshot?.headSha) {
    return { ok: false, error: '无效的回滚快照信息' };
  }
  const reset = await runGit(repoRoot, ['reset', '--hard', snapshot.headSha]);
  if (!reset.ok) {
    return { ok: false, error: `回滚失败：${reset.stderr || reset.stdout}` };
  }
  if (snapshot.stashSha) {
    await runGit(repoRoot, ['stash', 'apply', snapshot.stashSha]);
  }
  return { ok: true, message: `已无损回滚至快照 ${snapshot.headSha.slice(0, 7)}` };
}

async function createParallelWorktrees(workspace, agents) {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) {
    return { ok: false, skipped: true, reason: info.reason, worktrees: [] };
  }
  ensureExcludePattern(info.gitDir, '.yijie/worktrees/');
  const runId = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 4)}`;
  const baseDir = path.join(info.repoRoot, '.yijie', 'worktrees', runId);
  fs.mkdirSync(baseDir, { recursive: true });

  const created = [];
  for (const ag of agents) {
    const safeSlug = String(ag.id || ag.name || 'agent')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 18) || 'agent';
    const wtDir = path.join(baseDir, safeSlug);
    const branchName = `yijie-wt-${runId}-${safeSlug}`;
    const res = await runGit(info.repoRoot, ['worktree', 'add', '-b', branchName, wtDir, 'HEAD']);
    if (!res.ok) {
      // 回滚已创建的 worktrees
      await cleanupWorktrees(info.repoRoot, created);
      return { ok: false, skipped: true, reason: `创建 Worktree 失败: ${res.stderr}`, worktrees: [] };
    }
    created.push({
      agentId: ag.id,
      agentName: ag.name,
      worktreePath: wtDir,
      branchName,
      repoRoot: info.repoRoot,
      baseDir,
    });
  }
  return { ok: true, skipped: false, repoRoot: info.repoRoot, worktrees: created };
}

async function finalizeAndMergeWorktrees(workspace, worktrees) {
  if (!Array.isArray(worktrees) || !worktrees.length) {
    return { ok: true, merged: [], conflictedFiles: [], summary: '' };
  }
  const repoRoot = worktrees[0].repoRoot || workspace;
  const changedEntries = [];

  for (const wt of worktrees) {
    if (!fs.existsSync(wt.worktreePath)) continue;
    const st = await runGit(wt.worktreePath, ['status', '--porcelain']);
    if (!st.stdout) continue;

    await runGit(wt.worktreePath, ['add', '-A']);
    const diffNames = await runGit(wt.worktreePath, ['diff', '--cached', '--name-only']);
    const files = diffNames.stdout ? diffNames.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : [];
    if (!files.length) continue;

    const commitRes = await runGit(wt.worktreePath, [
      '-c', 'user.name=Yijie-TeaParty',
      '-c', 'user.email=yijie@local',
      'commit', '-m', `yijie-parallel(${wt.agentName}): auto-isolated work`,
    ]);
    if (commitRes.ok) {
      changedEntries.push({ ...wt, files });
    }
  }

  if (!changedEntries.length) {
    await cleanupWorktrees(repoRoot, worktrees);
    return { ok: true, merged: [], conflictedFiles: [], summary: '并行子任务未产生新的代码文件变更' };
  }

  // 1. 同文件并发冲突预检
  const fileOwners = new Map();
  const conflictedFiles = [];
  for (const entry of changedEntries) {
    for (const f of entry.files) {
      const owners = fileOwners.get(f) || [];
      owners.push(entry.agentName);
      fileOwners.set(f, owners);
      if (owners.length === 2) conflictedFiles.push(f);
    }
  }

  if (conflictedFiles.length > 0) {
    // 发现多 AI 修改同一文件：拒绝盲目覆盖，保留分支供人工/队长裁决
    return {
      ok: false,
      hasConflict: true,
      conflictedFiles,
      details: conflictedFiles.map((f) => `${f}（${(fileOwners.get(f) || []).join(' vs ')}）`),
      worktrees: changedEntries,
      summary: `检测到 ${conflictedFiles.length} 个文件被多个 AI 并发修改，已阻止自动覆盖合并！`,
    };
  }

  // 2. 合并前创建无损回滚快照
  const snapshot = await createRollbackSnapshot(repoRoot);
  const merged = [];
  for (const entry of changedEntries) {
    const mRes = await runGit(repoRoot, [
      '-c', 'user.name=Yijie-TeaParty',
      '-c', 'user.email=yijie@local',
      'merge', '--no-ff', '--no-edit', entry.branchName,
    ]);
    if (!mRes.ok) {
      await runGit(repoRoot, ['merge', '--abort']);
      if (snapshot.ok) await rollbackWorkspace(repoRoot, snapshot);
      return {
        ok: false,
        hasConflict: true,
        conflictedFiles: entry.files,
        details: [`合并 ${entry.agentName} 分支 (${entry.branchName}) 时发生 Git 冲突：${mRes.stderr || mRes.stdout}`],
        worktrees: changedEntries,
        summary: `合并 ${entry.agentName} 的改动时触发冲突，主工作区已自动保护回滚。`,
      };
    }
    merged.push({ agentName: entry.agentName, files: entry.files });
  }

  // 3. 清理临时 Worktree 与临时分支
  await cleanupWorktrees(repoRoot, worktrees);
  const totalFiles = merged.reduce((sum, m) => sum + m.files.length, 0);
  return {
    ok: true,
    hasConflict: false,
    merged,
    conflictedFiles: [],
    snapshot: snapshot.ok ? snapshot : null,
    summary: `已无冲突合并 ${merged.length} 位 AI 的并行成果（共 ${totalFiles} 个文件），已生成一键回滚快照。`,
  };
}

async function cleanupWorktrees(workspace, worktrees) {
  if (!Array.isArray(worktrees) || !worktrees.length) return { ok: true };
  const repoRoot = worktrees[0]?.repoRoot || workspace;
  const baseDirs = new Set();
  for (const wt of worktrees) {
    if (wt.baseDir) baseDirs.add(wt.baseDir);
    if (wt.worktreePath) {
      await runGit(repoRoot, ['worktree', 'remove', '--force', wt.worktreePath]);
    }
    if (wt.branchName) {
      await runGit(repoRoot, ['branch', '-D', wt.branchName]);
    }
  }
  await runGit(repoRoot, ['worktree', 'prune']);
  for (const d of baseDirs) {
    try {
      if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
    } catch (_) {}
  }
  return { ok: true };
}

function runVerifyCommand(workspace, command) {
  return new Promise((resolve) => {
    const cmd = String(command || '').trim();
    if (!cmd) return resolve({ ok: true, skipped: true, output: '' });
    if (!workspace || !fs.existsSync(workspace)) {
      return resolve({ ok: false, exitCode: 1, output: '错误：未绑定有效的工作区目录' });
    }
    const startAt = Date.now();
    execFile(
      'powershell',
      ['-NoProfile', '-Command', cmd],
      { cwd: workspace, timeout: 120000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const durationMs = Date.now() - startAt;
        const combined = [String(stdout || '').trim(), String(stderr || '').trim()].filter(Boolean).join('\n');
        resolve({
          ok: !err,
          exitCode: err ? err.code || 1 : 0,
          durationMs,
          output: (combined || '(无输出)').slice(-6000),
        });
      }
    );
  });
}

module.exports = {
  inspectGitWorkspace,
  createRollbackSnapshot,
  rollbackWorkspace,
  createParallelWorktrees,
  finalizeAndMergeWorktrees,
  cleanupWorktrees,
  runVerifyCommand,
};
