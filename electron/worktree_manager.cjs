const { execFile, spawn } = require('child_process');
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

function killProcessTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
    } else {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch (_) {
        process.kill(pid, 'SIGKILL');
      }
    }
  } catch (_) {}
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
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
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

function isTestFilePath(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/').toLowerCase();
  return (
    /(^|\/)(tests?|__tests__|specs?)\//.test(norm) ||
    /\.(test|spec)\.[a-z0-9]+$/.test(norm) ||
    /(^|\/)test_[^/]+\.[a-z0-9]+$/.test(norm)
  );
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
 * 事务级无损快照：
 * 1) 读取真实索引的 stagedTreeSha，保留原本已暂存（staged）与未暂存（unstaged）的区别；
 * 2) 使用临时 GIT_INDEX_FILE 捕获包含所有已跟踪修改与未跟踪文件的完整 treeSha；
 * 3) 全程不改动当前工作区与真实索引，并持久化至 .yijie/last_snapshot.json。
 */
async function createRollbackSnapshot(workspace, summary = '') {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) return { ok: false, error: info.reason };

  ensureExcludePattern(info.gitDir, '.yijie/');

  let treeSha = '';
  let stagedTreeSha = '';
  let snapshotCommitSha = '';
  if (info.dirty) {
    // 捕获当前真实暂存区树对象（用于回滚时精确恢复 staged 状态）
    const stagedRes = await runGit(info.repoRoot, ['write-tree']);
    if (stagedRes.ok && stagedRes.stdout) {
      stagedTreeSha = stagedRes.stdout;
    }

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
    stagedTreeSha,
    snapshotCommitSha,
    summary,
    createdAt: new Date().toISOString(),
  };
  const saved = saveSnapshotMetadata(info.repoRoot, snapshot);
  if (!saved.ok) {
    snapshot.persistWarning = `快照元数据持久化失败：${saved.error}`;
  }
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

  // 2. 清理合并后引入的新未跟踪文件（不带 -x，天然保留 .gitignore 忽略的构建产物与依赖，同时保护 .yijie/）
  const clean = await runGit(repoRoot, ['clean', '-fd', '-e', '.yijie/']);
  if (!clean.ok) {
    return { ok: false, error: `清理多余未跟踪文件失败：${clean.stderr || clean.stdout}` };
  }

  // 3. 若快照前存在未提交改动，精确还原工作区文件与原本的 staged/unstaged/untracked 三态
  if (snap.treeSha) {
    const readTree = await runGit(repoRoot, ['read-tree', snap.treeSha]);
    if (!readTree.ok) {
      return { ok: false, error: `读取快照树对象失败：${readTree.stderr || readTree.stdout}` };
    }
    const checkout = await runGit(repoRoot, ['checkout-index', '-a', '-f']);
    if (!checkout.ok) {
      return { ok: false, error: `还原快照工作区文件失败：${checkout.stderr || checkout.stdout}` };
    }
    if (snap.stagedTreeSha) {
      const restoreStage = await runGit(repoRoot, ['read-tree', snap.stagedTreeSha]);
      if (!restoreStage.ok) {
        return { ok: false, error: `还原暂存区状态失败：${restoreStage.stderr || restoreStage.stdout}` };
      }
    } else {
      const unstage = await runGit(repoRoot, ['reset', '--mixed', snap.headSha]);
      if (!unstage.ok) {
        return { ok: false, error: `恢复暂存区状态失败：${unstage.stderr || unstage.stdout}` };
      }
    }
  } else if (snap.stashSha) {
    const apply = await runGit(repoRoot, ['stash', 'apply', snap.stashSha]);
    if (!apply.ok) {
      return {
        ok: false,
        error: `HEAD 已回到 ${snap.headSha.slice(0, 7)}，但恢复暂存快照失败：${apply.stderr || apply.stdout}`,
      };
    }
  }

  clearLastRollbackSnapshot(repoRoot);
  return { ok: true, message: `已完整无损回滚至快照 ${snap.headSha.slice(0, 7)}（含暂存态与未跟踪文件）` };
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
    return { ok: true, merged: [], conflictedFiles: [], modifiedTestFiles: [], summary: '' };
  }
  const repoRoot = worktrees[0].repoRoot || workspace;
  const changedEntries = [];

  for (const wt of worktrees) {
    if (!fs.existsSync(wt.worktreePath)) continue;

    // 1. 严格检查 git status / add / commit：任何一步失败立即中止合并并保留 Worktree 现场，绝不清理丢代码！
    const st = await runGit(wt.worktreePath, ['status', '--porcelain', '-uall']);
    if (!st.ok) {
      return {
        ok: false,
        hasConflict: false,
        preservedWorktrees: true,
        conflictedFiles: [],
        modifiedTestFiles: [],
        details: [`检查 ${wt.agentName} 工作区状态失败（已保留现场）：${st.stderr || st.stdout}`, `保留目录：${wt.worktreePath}`],
        worktrees,
        summary: `检查 ${wt.agentName} 的 Git 状态失败，已中止合并并完整保留临时分支与目录以防成果丢失。`,
      };
    }

    if (st.stdout) {
      const addRes = await runGit(wt.worktreePath, ['add', '-A']);
      if (!addRes.ok) {
        return {
          ok: false,
          hasConflict: false,
          preservedWorktrees: true,
          conflictedFiles: [],
          modifiedTestFiles: [],
          details: [`暂存 ${wt.agentName} 改动失败（已保留现场）：${addRes.stderr || addRes.stdout}`, `保留目录：${wt.worktreePath}`],
          worktrees,
          summary: `git add 失败，已停止自动清理并完整保留 ${wt.agentName} 的开发成果。`,
        };
      }
      const diffCached = await runGit(wt.worktreePath, ['diff', '--cached', '--name-only']);
      if (!diffCached.ok) {
        return {
          ok: false,
          hasConflict: false,
          preservedWorktrees: true,
          conflictedFiles: [],
          modifiedTestFiles: [],
          details: [`读取 ${wt.agentName} 暂存列表失败（已保留现场）：${diffCached.stderr || diffCached.stdout}`, `保留目录：${wt.worktreePath}`],
          worktrees,
          summary: `读取暂存变更失败，已停止自动清理并完整保留 ${wt.agentName} 的开发成果。`,
        };
      }
      if (diffCached.stdout) {
        const commitRes = await runGit(wt.worktreePath, [
          '-c', 'user.name=Yijie-TeaParty',
          '-c', 'user.email=yijie@local',
          'commit', '-m', `yijie-parallel(${wt.agentName}): auto-isolated work`,
        ]);
        if (!commitRes.ok) {
          return {
            ok: false,
            hasConflict: false,
            preservedWorktrees: true,
            conflictedFiles: [],
            modifiedTestFiles: [],
            details: [
              `${wt.agentName} 自动提交失败（已保留现场，绝不丢失代码）：${commitRes.stderr || commitRes.stdout}`,
              `保留目录：${wt.worktreePath}（分支：${wt.branchName}）`,
            ],
            worktrees,
            summary: `${wt.agentName} 的 Git 自动提交失败，已中止合并并完整保留 Worktree 现场供人工处理。`,
          };
        }
      }
    }

    // 2. 无论 AI 是否自行 git commit，统一通过 baseSha..branchName 统计真实提交与改动文件
    const baseRef = wt.baseSha || 'HEAD';
    const countRes = await runGit(repoRoot, ['rev-list', '--count', `${baseRef}..${wt.branchName}`]);
    if (!countRes.ok) {
      return {
        ok: false,
        hasConflict: false,
        preservedWorktrees: true,
        conflictedFiles: [],
        modifiedTestFiles: [],
        details: [`统计 ${wt.agentName} 分支提交失败（已保留现场）：${countRes.stderr || countRes.stdout}`],
        worktrees,
        summary: `读取 ${wt.agentName} 分支提交记录失败，已中止合并并保留 Worktree 现场。`,
      };
    }
    const commitCount = Number(countRes.stdout || '0') || 0;
    if (commitCount <= 0) continue;

    const diffNames = await runGit(repoRoot, ['diff', '--name-only', `${baseRef}..${wt.branchName}`]);
    if (!diffNames.ok) {
      return {
        ok: false,
        hasConflict: false,
        preservedWorktrees: true,
        conflictedFiles: [],
        modifiedTestFiles: [],
        details: [`统计 ${wt.agentName} 改动文件失败（已保留现场）：${diffNames.stderr || diffNames.stdout}`],
        worktrees,
        summary: `读取 ${wt.agentName} 改动文件列表失败，已中止合并并保留 Worktree 现场。`,
      };
    }
    const files = diffNames.stdout
      ? diffNames.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
      : [];
    if (!files.length) continue;

    changedEntries.push({ ...wt, files, commitCount });
  }

  if (!changedEntries.length) {
    await cleanupWorktrees(repoRoot, worktrees);
    return { ok: true, merged: [], conflictedFiles: [], modifiedTestFiles: [], summary: '并行子任务未产生新的代码文件变更' };
  }

  // 3. 同文件并发冲突预检 + 测试文件改动审计
  const fileOwners = new Map();
  const conflictedFiles = [];
  const modifiedTestSet = new Set();
  for (const entry of changedEntries) {
    for (const f of entry.files) {
      if (isTestFilePath(f)) modifiedTestSet.add(`${f} (${entry.agentName})`);
      const owners = fileOwners.get(f) || [];
      owners.push(entry.agentName);
      fileOwners.set(f, owners);
      if (owners.length === 2) conflictedFiles.push(f);
    }
  }
  const modifiedTestFiles = Array.from(modifiedTestSet);

  if (conflictedFiles.length > 0) {
    return {
      ok: false,
      hasConflict: true,
      preservedWorktrees: true,
      conflictedFiles,
      modifiedTestFiles,
      details: conflictedFiles.map((f) => `${f}（${(fileOwners.get(f) || []).join(' vs ')}）`),
      worktrees: changedEntries,
      summary: `检测到 ${conflictedFiles.length} 个文件被多个 AI 并发修改，已阻止自动覆盖合并并保留各自分支！`,
    };
  }

  // 4. 合并前创建事务级无损持久化回滚快照
  const snapshot = await createRollbackSnapshot(repoRoot, '并行合并前自动快照');
  if (!snapshot.ok) {
    return {
      ok: false,
      hasConflict: false,
      preservedWorktrees: true,
      conflictedFiles: [],
      modifiedTestFiles,
      details: [snapshot.error || '创建回滚快照失败'],
      worktrees: changedEntries,
      summary: `合并前创建回滚快照失败，已中止合并并保留 Worktree 现场：${snapshot.error || ''}`,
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
      const rbRes = await rollbackWorkspace(repoRoot, snapshot);
      const rbNote = rbRes.ok
        ? '主工作区已通过事务快照完整回滚保护。'
        : `⚠️ 自动回滚时遇到异常（${rbRes.error}），请手动检查主工作区！`;
      return {
        ok: false,
        hasConflict: true,
        preservedWorktrees: true,
        rollbackOk: rbRes.ok,
        conflictedFiles: entry.files,
        modifiedTestFiles,
        details: [
          `合并 ${entry.agentName} 分支 (${entry.branchName}) 时发生 Git 冲突：${mRes.stderr || mRes.stdout}`,
          rbNote,
        ],
        worktrees: changedEntries,
        summary: `合并 ${entry.agentName} 的改动时触发冲突。${rbNote}`,
      };
    }
    merged.push({ agentName: entry.agentName, files: entry.files, commitCount: entry.commitCount });
  }

  // 5. 全部合并成功后才清理临时 Worktree 与临时分支，并将摘要写回持久化快照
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
    modifiedTestFiles,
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

/**
 * 执行自动构建 / 测试验收命令：
 * 使用 spawn + 超时主动 taskkill /T /F 杀整棵进程树，避免 Windows 上残留子进程锁文件。
 */
function runVerifyCommand(workspace, command, timeoutSec = 180) {
  return new Promise((resolve) => {
    const cmd = String(command || '').trim();
    if (!cmd) return resolve({ ok: true, skipped: true, output: '' });
    if (!workspace || !fs.existsSync(workspace)) {
      return resolve({ ok: false, exitCode: 1, output: '错误：未绑定有效的工作区目录' });
    }
    const clampedSec = Math.max(5, Math.min(1800, Number(timeoutSec) || 180));
    const timeoutMs = clampedSec * 1000;
    const startAt = Date.now();

    let settled = false;
    let timedOut = false;
    let stdoutBuf = '';
    let stderrBuf = '';

    const child = spawn('powershell', ['-NoProfile', '-Command', cmd], {
      cwd: workspace,
      windowsHide: true,
      detached: process.platform !== 'win32',
    });

    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const durationMs = Date.now() - startAt;
      const combined = [stdoutBuf.trim(), stderrBuf.trim()].filter(Boolean).join('\n');
      const timeoutNote = timedOut ? `\n[命令执行超过 ${clampedSec} 秒上限，已强制清理整个进程树]` : '';
      resolve({
        ok: !timedOut && code === 0,
        timedOut,
        timeoutSec: clampedSec,
        exitCode: timedOut ? 124 : Number(code ?? 1),
        durationMs,
        output: ((combined || '(无输出)') + timeoutNote).slice(-6000),
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid);
      setTimeout(() => finish(124), 400);
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      if (stdoutBuf.length > 200000) stdoutBuf = stdoutBuf.slice(-100000);
    });
    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      if (stderrBuf.length > 200000) stderrBuf = stderrBuf.slice(-100000);
    });
    child.on('error', (err) => {
      stderrBuf += `\n${err?.message || err}`;
      finish(1);
    });
    child.on('close', (code) => {
      finish(code);
    });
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
  isTestFilePath,
};
