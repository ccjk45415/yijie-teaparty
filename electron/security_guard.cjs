const path = require('path');
const fs = require('fs');

/**
 * 解析真实物理路径（穿透符号链接 / Windows 目录联接 Junction）。
 * 若目标路径尚不存在（如准备新建的文件），则向上回溯至最近的已存在祖先目录求 realpath，
 * 再拼接剩余相对段，彻底防止通过 symlink / junction 越权逃逸工作区。
 */
function resolveRealPathSafe(targetPath) {
  const abs = path.resolve(String(targetPath || ''));
  try {
    return fs.realpathSync(abs);
  } catch (_) {
    const suffixParts = [];
    let cur = abs;
    while (true) {
      const parent = path.dirname(cur);
      if (parent === cur) {
        return abs;
      }
      suffixParts.unshift(path.basename(cur));
      cur = parent;
      if (fs.existsSync(cur)) {
        try {
          const realAncestor = fs.realpathSync(cur);
          return path.join(realAncestor, ...suffixParts);
        } catch (_) {
          return abs;
        }
      }
    }
  }
}

function normalizeForCompare(p) {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * 判断 targetPath（穿透符号链接后的真实路径）是否严格位于 rootDir 之内。
 */
function isPathInsideDir(targetPath, rootDir) {
  if (!targetPath || !rootDir) return false;
  const realRoot = normalizeForCompare(resolveRealPathSafe(rootDir));
  const realTarget = normalizeForCompare(resolveRealPathSafe(targetPath));
  const rel = path.relative(realRoot, realTarget);
  if (!rel) return true;
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isSystemSensitivePath(targetPath) {
  const realNorm = normalizeForCompare(resolveRealPathSafe(targetPath));
  if (process.platform === 'win32') {
    return (
      realNorm === 'c:\\' ||
      realNorm.startsWith('c:\\windows\\') ||
      realNorm === 'c:\\windows' ||
      realNorm.startsWith('c:\\program files\\') ||
      realNorm === 'c:\\program files' ||
      realNorm.startsWith('c:\\program files (x86)\\') ||
      realNorm === 'c:\\program files (x86)' ||
      realNorm.startsWith('c:\\programdata\\') ||
      realNorm === 'c:\\programdata'
    );
  }
  return (
    realNorm === '/' ||
    realNorm.startsWith('/etc/') ||
    realNorm === '/etc' ||
    realNorm.startsWith('/usr/') ||
    realNorm === '/usr' ||
    realNorm.startsWith('/bin/') ||
    realNorm === '/bin' ||
    realNorm.startsWith('/sbin/') ||
    realNorm === '/sbin' ||
    realNorm.startsWith('/system/') ||
    realNorm === '/system'
  );
}

/**
 * 工作区安全路径解析器（含符号链接 / 目录联接逃逸拦截）。
 * 若显式传入了非空 workspace 但该目录不存在，直接拦截报错，绝不静默退回 process.cwd()。
 */
function resolveWorkspacePath(raw, workspace, opts = {}) {
  const wsStr = typeof workspace === 'string' ? workspace.trim() : '';
  if (wsStr && !fs.existsSync(wsStr)) {
    throw new Error(`安全沙盒已拦截：绑定的工作区目录不存在 (${wsStr})`);
  }
  const hasWs = Boolean(wsStr);
  const base = hasWs ? path.resolve(wsStr) : process.cwd();
  const target =
    !raw || !String(raw).trim()
      ? base
      : path.isAbsolute(raw)
        ? path.resolve(raw)
        : path.resolve(base, raw);

  const realTarget = resolveRealPathSafe(target);
  if (opts.forWrite && isSystemSensitivePath(realTarget)) {
    throw new Error(`安全沙盒已拦截：禁止向系统敏感目录写入 (${target})`);
  }
  if (hasWs && !opts.allowCrossWorkspace) {
    if (!isPathInsideDir(realTarget, base)) {
      throw new Error(`安全沙盒已拦截：禁止越权访问工作区之外的路径或符号链接目标 (${target})`);
    }
  }
  return realTarget;
}

/**
 * 校验 teaparty-local:// 自定义协议请求的本地文件是否位于已授权的工作区或明确白名单路径内。
 */
function isAuthorizedPreviewFile(filePath, allowedRoots = [], allowedFiles = []) {
  if (!filePath || typeof filePath !== 'string') return false;
  if (!fs.existsSync(filePath)) return false;

  let realTarget;
  try {
    realTarget = fs.realpathSync(filePath);
  } catch (_) {
    return false;
  }

  // 禁止通过预览协议访问系统敏感目录
  if (isSystemSensitivePath(realTarget)) return false;

  const targetCmp = normalizeForCompare(realTarget);
  for (const f of allowedFiles || []) {
    if (!f || !fs.existsSync(f)) continue;
    try {
      if (normalizeForCompare(fs.realpathSync(f)) === targetCmp) {
        return true;
      }
    } catch (_) {}
  }

  for (const root of allowedRoots || []) {
    if (!root || !fs.existsSync(root)) continue;
    if (isPathInsideDir(realTarget, root)) {
      return true;
    }
  }

  return false;
}

module.exports = {
  resolveRealPathSafe,
  isPathInsideDir,
  isSystemSensitivePath,
  resolveWorkspacePath,
  isAuthorizedPreviewFile,
};
