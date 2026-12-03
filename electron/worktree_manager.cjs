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
  return new Promise((resolve) => {
    if (!pid) return resolve();
    try {
      if (process.platform === 'win32') {
        execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }, () => {
          setTimeout(resolve, 150);
        });
      } else {
        try {
          process.kill(-pid, 'SIGKILL');
        } catch (_) {
          try { process.kill(pid, 'SIGKILL'); } catch (__) {}
        }
        setTimeout(resolve, 100);
      }
    } catch (_) {
      resolve();
    }
  });
}

async function resolveProjectWorkspace(workspace) {
  if (!workspace) return null;
  try {
    const directory = fs.realpathSync.native(workspace);
    if (!fs.statSync(directory).isDirectory()) return null;
    const git = await runGit(directory, ['rev-parse', '--show-toplevel'], 4000);
    const root = git.ok && git.stdout ? fs.realpathSync.native(git.stdout) : directory;
    const key = (value) => process.platform === 'win32' ? value.toLowerCase() : value;
    return { directory, key: key(directory), root: key(root), separator: path.sep };
  } catch (_) {
    return null;
  }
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

function getSnapshotHistoryPath(repoRoot) {
  return path.join(repoRoot, '.yijie', 'snapshots.json');
}

function readSnapshotHistoryRaw(repoRoot) {
  try {
    const fp = getSnapshotHistoryPath(repoRoot);
    if (!fs.existsSync(fp)) return [];
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function getDagRunStatePath(workspace) {
  return path.join(path.resolve(workspace), '.yijie', 'active_dag_run.json');
}

function saveDagRunState(workspace, state) {
  try {
    if (!workspace || !fs.existsSync(workspace)) return { ok: false, error: '工作区目录不存在' };
    const fp = getDagRunStatePath(workspace);
    const tmp = fp + '.tmp';
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    // 原子写入：先写临时文件再 rename，防止写入中途崩溃损坏断点 JSON
    fs.writeFileSync(tmp, JSON.stringify({ ...state, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
    fs.renameSync(tmp, fp);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

function loadDagRunState(workspace) {
  try {
    if (!workspace || !fs.existsSync(workspace)) return null;
    const fp = getDagRunStatePath(workspace);
    if (!fs.existsSync(fp)) return null;
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (!parsed || !Array.isArray(parsed.waves) || !parsed.waves.length) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function clearDagRunState(workspace) {
  try {
    if (!workspace) return { ok: true };
    const fp = getDagRunStatePath(workspace);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

async function saveSnapshotMetadata(repoRoot, snapshot, opts = {}) {
  try {
    const lastFp = getSnapshotFilePath(repoRoot);
    const histFp = getSnapshotHistoryPath(repoRoot);
    fs.mkdirSync(path.dirname(lastFp), { recursive: true });

    const maxKeep = Math.max(2, Number(opts.maxKeep) || 12);
    const history = readSnapshotHistoryRaw(repoRoot).filter((s) => s && s.id !== snapshot.id);
    history.unshift(snapshot);

    // 锁定保护：pinned=true 的整轮总快照永不被自动淘汰误删
    const pinnedItems = history.filter((s) => Boolean(s.pinned));
    const normalItems = history.filter((s) => !s.pinned);
    const keptNormal = normalItems.slice(0, Math.max(1, maxKeep - pinnedItems.length));
    const evicted = normalItems.slice(Math.max(1, maxKeep - pinnedItems.length));
    const trimmed = [...pinnedItems, ...keptNormal].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );

    const histTmp = histFp + '.tmp';
    fs.writeFileSync(histTmp, JSON.stringify(trimmed, null, 2), 'utf8');
    fs.renameSync(histTmp, histFp);

    if (opts.updateLatest !== false) {
      const lastTmp = lastFp + '.tmp';
      fs.writeFileSync(lastTmp, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(lastTmp, lastFp);
    }

    // 同步清理被淘汰的普通旧快照 Git ref，彻底防止长期开发导致磁盘无限膨胀
    for (const old of evicted) {
      if (old && !old.pinned && old.gitRef && String(old.gitRef).startsWith('refs/yijie/snapshots/')) {
        await runGit(repoRoot, ['update-ref', '-d', old.gitRef]);
      }
    }

    return { ok: true, evictedCount: evicted.length };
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
 * 事务级多版本无损快照（带 Git ref 防 GC 锚定）：
 * 1) 读取真实索引 stagedTreeSha，保留原本已暂存（staged）与未暂存（unstaged）区别；
 * 2) 使用临时 GIT_INDEX_FILE 捕获含已跟踪修改、删除及未跟踪文件的完整 treeSha；
 * 3) 用 git update-ref refs/yijie/snapshots/<id> 锚定对象防止被 git gc 回收；
 * 4) 严格检查元数据落盘，失败直接返回 ok:false，绝不静默忽略。
 */
async function createRollbackSnapshot(workspace, summary = '', opts = {}) {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) return { ok: false, error: info.reason };

  ensureExcludePattern(info.gitDir, '.yijie/');

  const snapId = `snap-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`;
  let treeSha = '';
  let stagedTreeSha = '';
  let snapshotCommitSha = '';
  if (info.dirty) {
    const stagedRes = await runGit(info.repoRoot, ['write-tree']);
    if (!stagedRes.ok || !stagedRes.stdout) {
      return { ok: false, error: `读取当前暂存区失败：${stagedRes.stderr || stagedRes.stdout}` };
    }
    stagedTreeSha = stagedRes.stdout;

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
      // 采用标准 Git Stash 双父提交结构：-p headSha -p stagedCommitSha
      // 使单一 refs/yijie/snapshots/<id> 同时锚定工作区 treeSha 与暂存区 stagedTreeSha，100% 防 GC！
      let commitArgs = ['commit-tree', treeSha, '-p', info.headSha];
      if (stagedTreeSha) {
        const stagedCommitRes = await runGit(
          info.repoRoot,
          ['commit-tree', stagedTreeSha, '-p', info.headSha, '-m', `yijie-staged-index(${snapId})`],
          30000
        );
        if (!stagedCommitRes.ok || !stagedCommitRes.stdout) {
          return { ok: false, error: `创建暂存区锚定提交失败：${stagedCommitRes.stderr || stagedCommitRes.stdout}` };
        }
        commitArgs.push('-p', stagedCommitRes.stdout);
      }
      commitArgs.push('-m', `yijie-rollback-snapshot(${snapId})`);
      const commitRes = await runGit(info.repoRoot, commitArgs, 30000);
      if (!commitRes.ok || !commitRes.stdout) {
        return { ok: false, error: `创建快照提交对象失败：${commitRes.stderr || commitRes.stdout}` };
      }
      snapshotCommitSha = commitRes.stdout;
    } finally {
      try {
        if (fs.existsSync(tmpIndex)) fs.unlinkSync(tmpIndex);
      } catch (_) {}
    }
  }

  // 通过 refs/yijie/snapshots/<id> 持久化锚定对象，彻底防止 Git GC 回收
  const gitRef = `refs/yijie/snapshots/${snapId}`;
  const refTarget = snapshotCommitSha || info.headSha;
  const refRes = await runGit(info.repoRoot, ['update-ref', gitRef, refTarget]);
  if (!refRes.ok) {
    return { ok: false, error: `锚定快照 Git 引用失败：${refRes.stderr || refRes.stdout}` };
  }

  const snapshot = {
    ok: true,
    id: snapId,
    gitRef,
    pinned: Boolean(opts.pinned),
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

  const saved = await saveSnapshotMetadata(info.repoRoot, snapshot, opts);
  if (!saved.ok) {
    return { ok: false, error: `持久化快照元数据失败：${saved.error}` };
  }
  return snapshot;
}

async function listRollbackSnapshots(workspace) {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) return [];
  const list = readSnapshotHistoryRaw(info.repoRoot);
  const valid = [];
  for (const s of list) {
    if (!s || !s.headSha) continue;
    const okHead = await runGit(info.repoRoot, ['cat-file', '-e', `${s.headSha}^{commit}`]);
    if (!okHead.ok) continue;
    if (s.treeSha) {
      const okTree = await runGit(info.repoRoot, ['cat-file', '-e', `${s.treeSha}^{tree}`]);
      if (!okTree.ok) continue;
    }
    valid.push(s);
  }
  return valid;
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

/**
 * 事务级回滚：
 * 1) 回滚前先自动对当前状态打一份 pre-rollback 保护快照（防止误删快照之后用户新增的文件）；
 * 2) 使用 git reset --hard + git clean -fd -e .yijie/ 清理多余文件；
 * 3) 使用 git read-tree --reset -u <treeSha> 精准还原（含原本已删除的跟踪文件也保持删除态！）；
 * 4) 恢复原本的 stagedTreeSha 暂存态。
 */
async function rollbackWorkspace(workspace, snapshot, opts = {}) {
  let snap = snapshot;
  if (!snap || !snap.headSha) {
    snap = await loadLastRollbackSnapshot(workspace);
  }
  const repoRoot = snap?.repoRoot || workspace;
  if (!repoRoot || !snap?.headSha) {
    return { ok: false, error: '未找到有效的回滚快照信息' };
  }

  let preRollbackBackup = null;
  if (opts.backupBeforeRollback !== false) {
    const bk = await createRollbackSnapshot(repoRoot, `回滚前自动保护备份 (目标 ${snap.id})`, { updateLatest: false });
    if (!bk.ok) {
      // 安全底线：回滚前备份失败立即中止回滚，绝不强行 reset --hard 破坏当前工作区！
      return {
        ok: false,
        error: `回滚前自动保护备份失败，已中止回滚以保护当前工作区：${bk.error || '未知错误'}`,
      };
    }
    preRollbackBackup = bk;
  }

  // 1. 重置 HEAD 与已跟踪文件
  const reset = await runGit(repoRoot, ['reset', '--hard', snap.headSha]);
  if (!reset.ok) {
    return { ok: false, error: `回滚 HEAD 失败：${reset.stderr || reset.stdout}` };
  }

  // 2. 清理快照之后引入的新未跟踪文件（不带 -x，天然保留 .gitignore 忽略的依赖与构建产物，同时保护 .yijie/）
  const clean = await runGit(repoRoot, ['clean', '-fd', '-e', '.yijie/']);
  if (!clean.ok) {
    return { ok: false, error: `清理多余未跟踪文件失败：${clean.stderr || clean.stdout}` };
  }

  // 3. 精确还原快照工作区（read-tree --reset -u 会精准删除在快照中已删除的跟踪文件！）
  if (snap.treeSha) {
    const applyTree = await runGit(repoRoot, ['read-tree', '--reset', '-u', snap.treeSha]);
    if (!applyTree.ok) {
      return { ok: false, error: `还原快照工作区树失败：${applyTree.stderr || applyTree.stdout}` };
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
  return {
    ok: true,
    backupSnapshotId: preRollbackBackup?.id || '',
    message: `已完整无损回滚至快照 ${snap.headSha.slice(0, 7)}（含暂存态、删除态与未跟踪文件${
      preRollbackBackup ? `；回滚前状态已自动备份为 ${preRollbackBackup.id}` : ''
    }）`,
  };
}

/**
 * DAG 单智能体波次 / 串行波次阶段性提交：
 * 确保上一波在主工作区产生的新代码进入 Git HEAD，使下一波并行拉取 Worktree 时 100% 看到最新框架代码！
 */
async function checkpointWorkspaceWave(workspace, label = 'dag-wave') {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) {
    return { ok: true, skipped: true, reason: info.reason, files: [], modifiedTestFiles: [] };
  }
  ensureExcludePattern(info.gitDir, '.yijie/');

  const st = await runGit(info.repoRoot, ['status', '--porcelain', '-uall']);
  if (!st.ok) {
    return { ok: false, error: `检查波次工作区状态失败：${st.stderr || st.stdout}`, files: [], modifiedTestFiles: [] };
  }
  if (!st.stdout) {
    return { ok: true, skipped: false, committed: false, files: [], modifiedTestFiles: [], headSha: info.headSha };
  }

  const addRes = await runGit(info.repoRoot, ['add', '-A']);
  if (!addRes.ok) {
    return { ok: false, error: `阶段暂存失败（已保留工作区）：${addRes.stderr || addRes.stdout}`, files: [], modifiedTestFiles: [] };
  }
  const diffCached = await runGit(info.repoRoot, ['diff', '--cached', '--name-only']);
  if (!diffCached.ok) {
    return { ok: false, error: `读取阶段变更列表失败：${diffCached.stderr || diffCached.stdout}`, files: [], modifiedTestFiles: [] };
  }
  const files = diffCached.stdout
    ? diffCached.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    : [];
  if (!files.length) {
    return { ok: true, skipped: false, committed: false, files: [], modifiedTestFiles: [], headSha: info.headSha };
  }

  const commitRes = await runGit(info.repoRoot, [
    '-c', 'user.name=Yijie-TeaParty',
    '-c', 'user.email=yijie@local',
    'commit', '-m', `yijie-dag(${label}): wave checkpoint`,
  ]);
  if (!commitRes.ok) {
    return {
      ok: false,
      error: `阶段检查点提交失败（已保留所有改动，未丢失）：${commitRes.stderr || commitRes.stdout}`,
      files,
      modifiedTestFiles: files.filter(isTestFilePath),
    };
  }
  const newHead = await runGit(info.repoRoot, ['rev-parse', 'HEAD']);
  return {
    ok: true,
    skipped: false,
    committed: true,
    headSha: newHead.stdout || info.headSha,
    files,
    modifiedTestFiles: files.filter(isTestFilePath),
  };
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

/**
 * 取消/停止任务时的安全处置：
 * 「停止 = 暂停，绝不销毁成果」——只清理完全没有任何改动的空 Worktree，
 * 凡是已有未提交修改或已提交记录的 Worktree 完整保留目录与分支！
 */
async function preserveOrCleanupWorktrees(workspace, worktrees) {
  if (!Array.isArray(worktrees) || !worktrees.length) {
    return { ok: true, preserved: [], cleaned: [] };
  }
  const repoRoot = worktrees[0]?.repoRoot || workspace;
  const preserved = [];
  const toClean = [];

  for (const wt of worktrees) {
    if (!wt.worktreePath || !fs.existsSync(wt.worktreePath)) {
      toClean.push(wt);
      continue;
    }
    const st = await runGit(wt.worktreePath, ['status', '--porcelain', '-uall']);
    const baseRef = wt.baseSha || 'HEAD';
    const cnt = await runGit(repoRoot, ['rev-list', '--count', `${baseRef}..${wt.branchName}`]);
    const hasChanges = !st.ok || Boolean(st.stdout) || (cnt.ok && Number(cnt.stdout || '0') > 0);
    if (hasChanges) {
      preserved.push({
        agentName: wt.agentName,
        worktreePath: wt.worktreePath,
        branchName: wt.branchName,
      });
    } else {
      toClean.push(wt);
    }
  }

  if (toClean.length) {
    // 若同一 baseDir 下仍有被保留的 worktree，不删除整个 baseDir
    const preservedBaseDirs = new Set(
      worktrees.filter((w) => preserved.some((p) => p.worktreePath === w.worktreePath)).map((w) => w.baseDir)
    );
    const cleanPayload = toClean.map((w) => (preservedBaseDirs.has(w.baseDir) ? { ...w, baseDir: '' } : w));
    await cleanupWorktrees(repoRoot, cleanPayload);
  }

  return {
    ok: true,
    preserved,
    cleaned: toClean.map((w) => w.agentName),
  };
}

async function finalizeAndMergeWorktrees(workspace, worktrees, opts = {}) {
  if (!Array.isArray(worktrees) || !worktrees.length) {
    return { ok: true, merged: [], conflictedFiles: [], modifiedTestFiles: [], summary: '' };
  }
  const repoRoot = worktrees[0].repoRoot || workspace;
  const changedEntries = [];

  for (const wt of worktrees) {
    if (!fs.existsSync(wt.worktreePath)) continue;

    // 1. 严格检查 git status / add / commit：任何一步失败立即中止合并并保留 Worktree 现场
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

  // 4. 合并前创建波次级事务快照（如果外层已经创建整轮总快照，不覆盖 last_snapshot.json）
  const snapshot = await createRollbackSnapshot(repoRoot, '并行合并前自动快照', {
    updateLatest: !opts.preserveRunSnapshot,
  });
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
      const rbRes = await rollbackWorkspace(repoRoot, snapshot, { backupBeforeRollback: false });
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

  // 5. 全部合并成功后才清理临时 Worktree 与临时分支
  await cleanupWorktrees(repoRoot, worktrees);
  const totalFiles = merged.reduce((sum, m) => sum + m.files.length, 0);
  const summary = `已无冲突合并 ${merged.length} 位 AI 的并行成果（共 ${totalFiles} 个文件），已记录多版本事务检查点。`;
  snapshot.summary = summary;
  await saveSnapshotMetadata(repoRoot, snapshot, { updateLatest: !opts.preserveRunSnapshot });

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
    const clampedSec = Math.max(1, Math.min(1800, Number(timeoutSec) || 180));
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
      killProcessTree(child.pid).then(() => finish(124));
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

async function unpinRollbackSnapshot(workspace, snapshotId) {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) return { ok: false, error: info.reason };
  try {
    const histFp = getSnapshotHistoryPath(info.repoRoot);
    const history = readSnapshotHistoryRaw(info.repoRoot);
    let changed = false;
    for (const s of history) {
      if (s && s.pinned && (!snapshotId || s.id === snapshotId)) {
        s.pinned = false;
        changed = true;
      }
    }
    if (changed) {
      const tmp = histFp + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(history, null, 2), 'utf8');
      fs.renameSync(tmp, histFp);
    }
    return { ok: true, changed };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

/**
 * 获取工作区 Git Diff（支持相对 baseSha 或当前未提交 + 最近一次合并提交的红绿行对比）。
 */
async function getWorkspaceGitDiff(workspace, baseSha = '') {
  const info = await inspectGitWorkspace(workspace);
  if (!info.isGit) {
    return { ok: false, error: info.reason, files: [], summary: '' };
  }
  const repoRoot = info.repoRoot;
  let modeLabel = '';
  let diffArgs = ['diff', '--unified=3'];
  let numstatArgs = ['diff', '--numstat'];

  if (baseSha) {
    const valid = await runGit(repoRoot, ['cat-file', '-e', `${baseSha}^{commit}`]);
    if (valid.ok) {
      diffArgs = ['diff', '--unified=3', baseSha];
      numstatArgs = ['diff', '--numstat', baseSha];
      modeLabel = `相对快照 ${baseSha.slice(0, 7)} 的全部变更`;
    }
  }

  if (!modeLabel) {
    if (info.dirty) {
      diffArgs = ['diff', '--unified=3', 'HEAD'];
      numstatArgs = ['diff', '--numstat', 'HEAD'];
      modeLabel = '当前工作区未提交变更';
    } else {
      const hasPrev = await runGit(repoRoot, ['rev-parse', '--verify', 'HEAD~1']);
      if (hasPrev.ok) {
        diffArgs = ['diff', '--unified=3', 'HEAD~1', 'HEAD'];
        numstatArgs = ['diff', '--numstat', 'HEAD~1', 'HEAD'];
        modeLabel = '最近一次提交/合并变更 (HEAD~1..HEAD)';
      } else {
        modeLabel = '当前工作区暂无代码变更';
        return { ok: true, modeLabel, files: [], untracked: [], summary: modeLabel };
      }
    }
  }

  const statRes = await runGit(repoRoot, numstatArgs);
  const files = [];
  if (statRes.ok && statRes.stdout) {
    for (const line of statRes.stdout.split(/\r?\n/)) {
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const additions = parts[0] === '-' ? 0 : Number(parts[0]) || 0;
      const deletions = parts[1] === '-' ? 0 : Number(parts[1]) || 0;
      const file = parts.slice(2).join('\t').trim();
      if (!file) continue;
      const fDiff = await runGit(repoRoot, [...diffArgs, '--', file]);
      files.push({
        file,
        additions,
        deletions,
        patch: (fDiff.stdout || '').slice(0, 65536),
        truncated: (fDiff.stdout || '').length > 65536,
      });
    }
  }

  // 附带未跟踪新文件预览（仅在非 HEAD~1 模式）
  const untracked = [];
  if (info.dirty) {
    const st = await runGit(repoRoot, ['status', '--porcelain', '-uall']);
    if (st.ok && st.stdout) {
      for (const l of st.stdout.split(/\r?\n/)) {
        if (!l.startsWith('?? ')) continue;
        const rel = l.slice(3).trim();
        if (!rel || rel.startsWith('.yijie/')) continue;
        const abs = path.join(repoRoot, rel);
        let preview = '';
        try {
          const stat = fs.statSync(abs);
          if (stat.isFile() && stat.size <= 65536) {
            preview = fs
              .readFileSync(abs, 'utf8')
              .split(/\r?\n/)
              .map((row) => `+${row}`)
              .join('\n');
          }
        } catch (_) {}
        untracked.push({
          file: rel,
          additions: preview ? preview.split('\n').length : 0,
          deletions: 0,
          patch: preview || '+(新文件 / 二进制或超过 64KB)',
          isNew: true,
        });
      }
    }
  }

  const allFiles = [...files, ...untracked];
  const totalAdd = allFiles.reduce((s, f) => s + f.additions, 0);
  const totalDel = allFiles.reduce((s, f) => s + f.deletions, 0);
  return {
    ok: true,
    modeLabel,
    files: allFiles,
    summary: `${modeLabel}：共 ${allFiles.length} 个文件（+${totalAdd} / -${totalDel}）`,
  };
}

module.exports = {
  resolveProjectWorkspace,
  inspectGitWorkspace,
  createRollbackSnapshot,
  listRollbackSnapshots,
  loadLastRollbackSnapshot,
  clearLastRollbackSnapshot,
  unpinRollbackSnapshot,
  getWorkspaceGitDiff,
  rollbackWorkspace,
  saveDagRunState,
  loadDagRunState,
  clearDagRunState,
  checkpointWorkspaceWave,
  createParallelWorktrees,
  preserveOrCleanupWorktrees,
  finalizeAndMergeWorktrees,
  cleanupWorktrees,
  runVerifyCommand,
  isTestFilePath,
};
