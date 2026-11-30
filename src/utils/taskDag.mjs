/**
 * DAG 任务指令解析与拓扑分波次调度器
 * 支持语法：
 *   - 旧格式（全兼容）：[TASK:@队友名] 任务描述
 *   - DAG 格式：[TASK:T1 @队友名] 任务描述
 *   - DAG 依赖格式：[TASK:T2 after:T1 @队友名] 任务描述
 *   - 多依赖格式：[TASK:T4 after:T2,T3 @队友名] 任务描述（亦兼容 depends: / 依赖: 与中文逗号、顿号）
 */

export function parseTaskDirectives(text) {
  const src = String(text || '');
  const tasks = [];
  const lineRe = /\[TASK:([^\]]+)\]\s*(.+)/gi;
  let match;
  let seq = 1;

  while ((match = lineRe.exec(src)) !== null) {
    const header = String(match[1] || '').trim();
    const title = String(match[2] || '').trim();
    if (!header || !title) continue;

    // 从 header 中提取 @队友名（支持含空格/中文/符号的名称，取 @ 之后到结尾或下一个指令段前）
    const atIdx = header.indexOf('@');
    if (atIdx < 0) continue;

    const beforeAt = header.slice(0, atIdx).trim();
    const afterAt = header.slice(atIdx + 1).trim();

    // 支持两种顺序：[TASK:T2 after:T1 @成员A] 或 [TASK:@成员A after:T1]
    let assigneeQuery = afterAt;
    let depRaw = '';
    let dagId = '';

    // 1. 先检查 @ 后面是否附带了 after:/depends:/依赖:
    const afterDepMatch = afterAt.match(/^(.*?)\s+(?:after|depends|dep|依赖)[:：]\s*([A-Za-z0-9_,\-、，\s]+)$/i);
    if (afterDepMatch) {
      assigneeQuery = afterDepMatch[1].trim();
      depRaw = afterDepMatch[2].trim();
    }

    // 2. 再解析 @ 前面的编号与依赖
    if (beforeAt) {
      const depInBefore = beforeAt.match(/(?:after|depends|dep|依赖)[:：]\s*([A-Za-z0-9_,\-、，]+)/i);
      if (depInBefore) {
        depRaw = depInBefore[1].trim();
      }
      const idSource = beforeAt.replace(/(?:after|depends|dep|依赖)[:：]\s*[A-Za-z0-9_,\-、，]+/gi, '').trim();
      const idToken = idSource.split(/\s+/).filter(Boolean)[0];
      if (idToken && /^[A-Za-z0-9_-]{1,24}$/.test(idToken)) {
        dagId = idToken.toUpperCase();
      }
    }

    if (!assigneeQuery) continue;
    if (!dagId) dagId = `T${seq}`;
    seq++;

    const dependsOn = depRaw
      ? depRaw
          .split(/[,，、\s]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      : [];

    tasks.push({
      dagId,
      assigneeQuery,
      dependsOn,
      title,
    });
  }

  // 避免重复 dagId
  const seen = new Set();
  for (const t of tasks) {
    let candidate = t.dagId;
    let n = 2;
    while (seen.has(candidate)) {
      candidate = `${t.dagId}_${n++}`;
    }
    t.dagId = candidate;
    seen.add(candidate);
  }

  return tasks;
}

/**
 * 将带依赖的任务列表按拓扑层级划分为有序波次（Wave 1, Wave 2, ...）。
 * 同一波次内任务彼此无依赖，可安全并行（配合 Git Worktree 隔离）；
 * 若检测到循环依赖，自动破环降级为安全串行波次，并标记 hasCycle=true。
 */
export function buildDagWaves(items) {
  if (!Array.isArray(items) || !items.length) {
    return { waves: [], hasDependencies: false, hasCycle: false, invalidDependencies: [] };
  }

  const byId = new Map();
  for (let i = 0; i < items.length; i++) {
    const id = String(items[i].dagId || `T${i + 1}`).toUpperCase();
    byId.set(id, { ...items[i], dagId: id, _order: i });
  }

  let hasDependencies = false;
  const invalidDependencies = [];
  const remaining = new Map();
  for (const [id, item] of byId.entries()) {
    const validDeps = [];
    const seenDeps = new Set();
    for (const rawDep of item.dependsOn || []) {
      const d = String(rawDep || '').trim().toUpperCase();
      if (!d || seenDeps.has(d)) continue;
      seenDeps.add(d);
      if (d === id) {
        invalidDependencies.push({ taskId: id, dep: d, reason: 'self' });
      } else if (!byId.has(d)) {
        invalidDependencies.push({ taskId: id, dep: d, reason: 'missing' });
      } else {
        validDeps.push(d);
      }
    }
    if (validDeps.length > 0) hasDependencies = true;
    remaining.set(id, { ...item, dependsOn: validDeps });
  }

  const waves = [];
  const completed = new Set();
  let hasCycle = false;

  while (remaining.size > 0) {
    const ready = [];
    for (const item of remaining.values()) {
      if (item.dependsOn.every((d) => completed.has(d))) {
        ready.push(item);
      }
    }

    if (ready.length === 0) {
      // 存在循环依赖：按原始顺序取第一个节点破环，降级为串行波次
      hasCycle = true;
      const first = Array.from(remaining.values()).sort((a, b) => a._order - b._order)[0];
      ready.push(first);
    } else {
      ready.sort((a, b) => a._order - b._order);
    }

    const waveNum = waves.length + 1;
    waves.push(
      ready.map(({ _order, ...rest }) => ({
        ...rest,
        wave: waveNum,
      }))
    );
    for (const item of ready) {
      completed.add(item.dagId);
      remaining.delete(item.dagId);
    }
  }

  return { waves, hasDependencies, hasCycle, invalidDependencies };
}
