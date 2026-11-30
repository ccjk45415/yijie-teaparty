const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

function runGit(cwd, args, timeout = 30000, extraEnv = null) {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      {
        cwd,
        timeout,
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
        env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
      },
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

function getSnapshotFilePath(repoRoot) {
  return path.join(repoRoot, '.yijie', 'last_snapshot.json');
}

function saveSnapshotMetadata(repoRoot, snapshot) {
  try {
    const fp = getSnapshotFilePath(repoRoot);
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, JSON.stringify(snapshot, null, 2), 'utf8');
  } catch (_) {}
}

function clearLastRollbackSnapshot(workspace) {
  try {
    if (!workspace) return { ok: true };
    const fp = getSnapshotFilePath(path.resolve(workspace));
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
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
  const status = await runGit(workspace, ['status', '--porcelain', '-uall']);
  return {
    isGit: true,
    repoRoot: path.resolve(top.stdout),
    gitDir: gitDir.ok ? path.resolve(workspace, gitDir.stdout) : path.join(path.resolve(top.stdout), '.git'),
    headSha: head.stdout,
    branch: branch.stdout || 'HEAD',
    dirty: Boolean(status.stdout),
  };
}

/**
 * 使用临时 GIT_INDEX_FILE 捕获完整工作区快照（包含已跟踪修改、暂存修改以及所有未跟踪文件），
 * 全程不修改当前工作区与真实索引，彻底解决 git stash create 遗漏未跟踪文件的问题。
 */
async function createRollbackSnapshot(workspace, summary = '') {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) return { ok: false, error: info.reason };

  ensureExcludePattern(info.gitDir, '.yijie/');

  let treeSha = '';
  let snapshotCommitSha = '';
  if (info.dirty) {
    const tmpIndex = path.join(os.tmpdir(), `yijie-idx-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`);
    try {
      const realIndex = path.join(info.gitDir, 'index');
      if (fs.existsSync(realIndex)) {
        fs.copyFileSync(realIndex, tmpIndex);
      }
      const addRes = await runGit(info.repoRoot, ['add', '-A'], 30000, { GIT_INDEX_FILE: tmpIndex });
      if (!addRes.ok) {
        return { ok: false, error: `创建快照索引失败：${addRes.stderr || addRes.stdout}` };
      }
      const treeRes = await runGit(info.repoRoot, ['write-tree'], 30000, { GIT_INDEX_FILE: tmpIndex });
      if (!treeRes.ok || !treeRes.stdout) {
        return { ok: false, error: `写入快照树对象失败：${treeRes.stderr || treeRes.stdout}` };
      }
      treeSha = treeRes.stdout;
      const commitRes = await runGit(
        info.repoRoot,
        ['commit-tree', treeSha, '-p', info.headSha, '-m', 'yijie-rollback-snapshot'],
        30000
      );
      if (commitRes.ok && commitRes.stdout) {
        snapshotCommitSha = commitRes.stdout;
      }
    } finally {
      try {
        if (fs.existsSync(tmpIndex)) fs.unlinkSync(tmpIndex);
      } catch (_) {}
    }
  }

  const snapshot = {
    ok: true,
    id: `snap-${crypto.randomUUID().slice(0, 8)}`,
    repoRoot: info.repoRoot,
    headSha: info.headSha,
    branch: info.branch,
    dirty: info.dirty,
    treeSha,
    snapshotCommitSha,
    summary,
    createdAt: new Date().toISOString(),
  };
  saveSnapshotMetadata(info.repoRoot, snapshot);
  return snapshot;
}

async function loadLastRollbackSnapshot(workspace) {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) return null;
  const fp = getSnapshotFilePath(info.repoRoot);
  if (!fs.existsSync(fp)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (!parsed || !parsed.headSha) return null;
    const validHead = await runGit(info.repoRoot, ['cat-file', '-e', `${parsed.headSha}^{commit}`]);
    if (!validHead.ok) return null;
    if (parsed.treeSha) {
      const validTree = await runGit(info.repoRoot, ['cat-file', '-e', `${parsed.treeSha}^{tree}`]);
      if (!validTree.ok) return null;
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

async function rollbackWorkspace(workspace, snapshot) {
  let snap = snapshot;
  if (!snap || !snap.headSha) {
    snap = await loadLastRollbackSnapshot(workspace);
  }
  const repoRoot = snap?.repoRoot || workspace;
  if (!repoRoot || !snap?.headSha) {
    return { ok: false, error: '未找到有效的回滚快照信息' };
  }

  // 1. 重置 HEAD 与已跟踪文件
  const reset = await runGit(repoRoot, ['reset', '--hard', snap.headSha]);
  if (!reset.ok) {
    return { ok: false, error: `回滚 HEAD 失败：${reset.stderr || reset.stdout}` };
  }

  // 2. 清理合并后引入的新未跟踪文件（保护 .yijie/ 记忆与元数据）
  const clean = await runGit(repoRoot, ['clean', '-fd', '-e', '.yijie/']);
  if (!clean.ok) {
    return { ok: false, error: `清理多余未跟踪文件失败：${clean.stderr || clean.stdout}` };
  }

  // 3. 若快照前工作区存在未提交改动（含未跟踪文件），完整还原并严格校验每一步返回值
  if (snap.treeSha) {
    const readTree = await runGit(repoRoot, ['read-tree', snap.treeSha]);
    if (!readTree.ok) {
      return { ok: false, error: `读取快照树对象失败：${readTree.stderr || readTree.stdout}` };
    }
    const checkout = await runGit(repoRoot, ['checkout-index', '-a', '-f']);
    if (!checkout.ok) {
      return { ok: false, error: `还原快照工作区文件失败：${checkout.stderr || checkout.stdout}` };
    }
    const unstage = await runGit(repoRoot, ['reset', '--mixed', snap.headSha]);
    if (!unstage.ok) {
      return { ok: false, error: `恢复暂存区状态失败：${unstage.stderr || unstage.stdout}` };
    }
  } else if (snap.stashSha) {
    // 兼容旧版本快照格式，严格检查 stash apply 返回值
    const apply = await runGit(repoRoot, ['stash', 'apply', snap.stashSha]);
    if (!apply.ok) {
      return {
        ok: false,
        error: `HEAD 已回到 ${snap.headSha.slice(0, 7)}，但恢复暂存快照失败：${apply.stderr || apply.stdout}`,
      };
    }
  }

  clearLastRollbackSnapshot(repoRoot);
  return { ok: true, message: `已完整无损回滚至快照 ${snap.headSha.slice(0, 7)}（含未跟踪文件状态）` };
}

async function createParallelWorktrees(workspace, agents) {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) {
    return { ok: false, skipped: true, reason: info.reason, worktrees: [] };
  }
  ensureExcludePattern(info.gitDir, '.yijie/');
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
    const res = await runGit(info.repoRoot, ['worktree', 'add', '-b', branchName, wtDir, info.headSha]);
    if (!res.ok) {
      await cleanupWorktrees(info.repoRoot, created);
      return { ok: false, skipped: true, reason: `创建 Worktree 失败: ${res.stderr}`, worktrees: [] };
    }
    created.push({
      agentId: ag.id,
      agentName: ag.name,
      worktreePath: wtDir,
      branchName,
      baseSha: info.headSha,
      repoRoot: info.repoRoot,
      baseDir,
    });
  }
  return { ok: true, skipped: false, repoRoot: info.repoRoot, baseSha: info.headSha, worktrees: created };
}

async function finalizeAndMergeWorktrees(workspace, worktrees) {
  if (!Array.isArray(worktrees) || !worktrees.length) {
    return { ok: true, merged: [], conflictedFiles: [], summary: '' };
  }
  const repoRoot = worktrees[0].repoRoot || workspace;
  const changedEntries = [];

  for (const wt of worktrees) {
    if (!fs.existsSync(wt.worktreePath)) continue;

    // 1. 先检查是否有未提交改动，若有则自动暂存并提交
    const st = await runGit(wt.worktreePath, ['status', '--porcelain', '-uall']);
    if (st.stdout) {
      await runGit(wt.worktreePath, ['add', '-A']);
      const diffCached = await runGit(wt.worktreePath, ['diff', '--cached', '--name-only']);
      if (diffCached.stdout) {
        await runGit(wt.worktreePath, [
          '-c', 'user.name=Yijie-TeaParty',
          '-c', 'user.email=yijie@local',
          'commit', '-m', `yijie-parallel(${wt.agentName}): auto-isolated work`,
        ]);
      }
    }

    // 2. 关键：无论 AI 是否自行 git commit，都通过 baseSha..branchName 统计真实提交与改动文件，绝不漏掉成果！
    const baseRef = wt.baseSha || 'HEAD';
    const countRes = await runGit(repoRoot, ['rev-list', '--count', `${baseRef}..${wt.branchName}`]);
    const commitCount = Number(countRes.stdout || '0') || 0;
    if (commitCount <= 0) continue;

    const diffNames = await runGit(repoRoot, ['diff', '--name-only', `${baseRef}..${wt.branchName}`]);
    const files = diffNames.stdout
      ? diffNames.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
      : [];
    if (!files.length) continue;

    changedEntries.push({ ...wt, files, commitCount });
  }

  if (!changedEntries.length) {
    await cleanupWorktrees(repoRoot, worktrees);
    return { ok: true, merged: [], conflictedFiles: [], summary: '并行子任务未产生新的代码文件变更' };
  }

  // 3. 同文件并发冲突预检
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
    return {
      ok: false,
      hasConflict: true,
      conflictedFiles,
      details: conflictedFiles.map((f) => `${f}（${(fileOwners.get(f) || []).join(' vs ')}）`),
      worktrees: changedEntries,
      summary: `检测到 ${conflictedFiles.length} 个文件被多个 AI 并发修改，已阻止自动覆盖合并！`,
    };
  }

  // 4. 合并前创建无损持久化回滚快照（包含未跟踪文件）
  const snapshot = await createRollbackSnapshot(repoRoot, '并行合并前自动快照');
  if (!snapshot.ok) {
    return {
      ok: false,
      hasConflict: false,
      conflictedFiles: [],
      details: [snapshot.error || '创建回滚快照失败'],
      worktrees: changedEntries,
      summary: `合并前创建回滚快照失败，已中止合并以保护主工作区：${snapshot.error || ''}`,
    };
  }

  const merged = [];
  for (const entry of changedEntries) {
    const mRes = await runGit(repoRoot, [
      '-c', 'user.name=Yijie-TeaParty',
      '-c', 'user.email=yijie@local',
      'merge', '--no-ff', '--no-edit', entry.branchName,
    ]);
    if (!mRes.ok) {
      await runGit(repoRoot, ['merge', '--abort']);
      await rollbackWorkspace(repoRoot, snapshot);
      return {
        ok: false,
        hasConflict: true,
        conflictedFiles: entry.files,
        details: [`合并 ${entry.agentName} 分支 (${entry.branchName}) 时发生 Git 冲突：${mRes.stderr || mRes.stdout}`],
        worktrees: changedEntries,
        summary: `合并 ${entry.agentName} 的改动时触发冲突，主工作区已完整回滚保护。`,
      };
    }
    merged.push({ agentName: entry.agentName, files: entry.files, commitCount: entry.commitCount });
  }

  // 5. 清理临时 Worktree 与临时分支，并把合并摘要写回持久化快照
  await cleanupWorktrees(repoRoot, worktrees);
  const totalFiles = merged.reduce((sum, m) => sum + m.files.length, 0);
  const summary = `已无冲突合并 ${merged.length} 位 AI 的并行成果（共 ${totalFiles} 个文件），已生成可跨重启的一键回滚快照。`;
  snapshot.summary = summary;
  saveSnapshotMetadata(repoRoot, snapshot);

  return {
    ok: true,
    hasConflict: false,
    merged,
    conflictedFiles: [],
    snapshot,
    summary,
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

function runVerifyCommand(workspace, command, timeoutSec = 180) {
  return new Promise((resolve) => {
    const cmd = String(command || '').trim();
    if (!cmd) return resolve({ ok: true, skipped: true, output: '' });
    if (!workspace || !fs.existsSync(workspace)) {
      return resolve({ ok: false, exitCode: 1, output: '错误：未绑定有效的工作区目录' });
    }
    const clampedSec = Math.max(30, Math.min(1800, Number(timeoutSec) || 180));
    const timeoutMs = clampedSec * 1000;
    const startAt = Date.now();
    execFile(
      'powershell',
      ['-NoProfile', '-Command', cmd],
      { cwd: workspace, timeout: timeoutMs, windowsHide: true, maxBuffer: 6 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const durationMs = Date.now() - startAt;
        const timedOut = Boolean(err && (err.killed || err.signal === 'SIGTERM'));
        const combined = [String(stdout || '').trim(), String(stderr || '').trim()].filter(Boolean).join('\n');
        const timeoutNote = timedOut ? `\n[命令执行超过 ${clampedSec} 秒上限已自动中止]` : '';
        resolve({
          ok: !err,
          timedOut,
          timeoutSec: clampedSec,
          exitCode: err ? err.code || (timedOut ? 124 : 1) : 0,
          durationMs,
          output: ((combined || '(无输出)') + timeoutNote).slice(-6000),
        });
      }
    );
  });
}

module.exports = {
  inspectGitWorkspace,
  createRollbackSnapshot,
  loadLastRollbackSnapshot,
  clearLastRollbackSnapshot,
  rollbackWorkspace,
  createParallelWorktrees,
  finalizeAndMergeWorktrees,
  cleanupWorktrees,
  runVerifyCommand,
};
