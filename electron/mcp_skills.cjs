const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

function expandHome(p) {
  if (!p) return '';
  const s = String(p).trim();
  if (s === '~') return os.homedir();
  if (s.startsWith('~/') || s.startsWith('~\\')) {
    return path.join(os.homedir(), s.slice(2));
  }
  return s;
}

function sanitizeToolPart(str) {
  return String(str || 'x')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 32);
}

// ==================== 本地 SKILL.md 技能扫描 ====================
const DEFAULT_SKILL_DIRS = [
  '~/.dsh/skills',
  '~/.gemini/config/skills',
  '~/.yijie_teaparty/skills',
  '~/.claude/skills',
];

function parseSkillMarkdown(content, fallbackName) {
  let name = fallbackName;
  let description = '';
  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch) {
    const fm = fmMatch[1];
    const nameMatch = fm.match(/^name:\s*(.+)$/m);
    const descMatch = fm.match(/^description:\s*(.+)$/m);
    if (nameMatch) name = nameMatch[1].trim().replace(/^["']|["']$/g, '');
    if (descMatch) description = descMatch[1].trim().replace(/^["']|["']$/g, '');
  }
  if (!description) {
    const body = fmMatch ? content.slice(fmMatch[0].length) : content;
    const firstLine = body
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, '').trim())
      .find((l) => l.length > 4);
    description = (firstLine || '本地 Markdown 技能说明').slice(0, 140);
  }
  return { name, description };
}

const rawBuiltinDir = path.join(__dirname, 'builtin_skills');
// 打包后若位于 app.asar 内，优先映射到 app.asar.unpacked 真实磁盘路径，防止 agy/codex 等外部 CLI 读不到 SKILL.md 报红
const unpackedBuiltinDir = rawBuiltinDir.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1');
const BUILTIN_SKILLS_DIR =
  unpackedBuiltinDir !== rawBuiltinDir && fs.existsSync(unpackedBuiltinDir)
    ? unpackedBuiltinDir
    : rawBuiltinDir;

function scanLocalSkills(skillDirs) {
  const userDirs = Array.isArray(skillDirs) && skillDirs.length ? skillDirs : DEFAULT_SKILL_DIRS;
  const dirEntries = [
    { rawDir: '内置官方技能', absDir: BUILTIN_SKILLS_DIR },
    ...userDirs.map((rawDir) => ({ rawDir, absDir: expandHome(rawDir) })),
  ];
  const results = [];
  const seen = new Set();

  for (const { rawDir, absDir } of dirEntries) {
    if (!absDir || !fs.existsSync(absDir)) continue;

    let entries = [];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch (_) {
      continue;
    }

    // 根目录直接包含 SKILL.md
    const rootSkillFile = path.join(absDir, 'SKILL.md');
    if (fs.existsSync(rootSkillFile) && !seen.has(rootSkillFile)) {
      seen.add(rootSkillFile);
      try {
        const content = fs.readFileSync(rootSkillFile, 'utf8');
        const parsed = parseSkillMarkdown(content, path.basename(absDir));
        results.push({
          id: `${rawDir}::${parsed.name}`,
          name: parsed.name,
          description: parsed.description,
          filePath: rootSkillFile,
          dirPath: absDir,
          sourceDir: rawDir,
        });
      } catch (_) {}
    }

    // 子目录 <skill>/SKILL.md
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const subDir = path.join(absDir, ent.name);
      const skillFile = path.join(subDir, 'SKILL.md');
      if (!fs.existsSync(skillFile) || seen.has(skillFile)) continue;
      seen.add(skillFile);
      try {
        const content = fs.readFileSync(skillFile, 'utf8');
        const parsed = parseSkillMarkdown(content, ent.name);
        results.push({
          id: `${rawDir}::${ent.name}`,
          name: parsed.name,
          description: parsed.description,
          filePath: skillFile,
          dirPath: subDir,
          sourceDir: rawDir,
        });
      } catch (_) {}
    }
  }
  return results;
}

function listDshProfiles() {
  const profilesDir = path.join(os.homedir(), '.dsh', 'profiles');
  if (!fs.existsSync(profilesDir)) return ['headless'];
  try {
    const dirs = fs
      .readdirSync(profilesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    if (!dirs.includes('headless')) dirs.unshift('headless');
    return dirs;
  } catch (_) {
    return ['headless'];
  }
}

// ==================== 标准 MCP (Model Context Protocol) 客户端管理器 ====================
class McpServerConnection {
  constructor(config) {
    this.config = config;
    this.child = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = '';
    this.tools = [];
    this.status = 'disconnected';
    this.error = '';
    this.connectedAt = 0;
  }

  async connect(timeoutMs = 15000) {
    this.close();
    this.status = 'connecting';
    this.error = '';

    const cmd = String(this.config.command || '').trim();
    const args = Array.isArray(this.config.args) ? this.config.args.map(String) : [];
    if (!cmd) {
      this.status = 'error';
      this.error = '未配置启动命令 (command)';
      return this.getInfo();
    }

    const env = { ...process.env, ...(this.config.env || {}) };
    const isWin = process.platform === 'win32';
    const needShell = isWin && /^(npx|npm|pnpm|yarn|uvx|bunx)$/i.test(cmd);

    try {
      this.child = spawn(cmd, args, {
        env,
        shell: needShell,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (e) {
      this.status = 'error';
      this.error = `启动失败: ${e.message || e}`;
      return this.getInfo();
    }

    let stderrBuf = '';
    this.child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      if (stderrBuf.length > 2000) stderrBuf = stderrBuf.slice(-2000);
    });

    this.child.stdout.on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('{')) continue;
        try {
          const msg = JSON.parse(trimmed);
          if (msg.id != null && this.pending.has(msg.id)) {
            const { resolve, reject, timer } = this.pending.get(msg.id);
            clearTimeout(timer);
            this.pending.delete(msg.id);
            if (msg.error) {
              reject(new Error(msg.error.message || JSON.stringify(msg.error)));
            } else {
              resolve(msg.result);
            }
          }
        } catch (_) {}
      }
    });

    this.child.on('error', (err) => {
      this.status = 'error';
      this.error = err.message || String(err);
      this._rejectAll(err);
    });

    this.child.on('close', (code) => {
      if (this.status === 'connected' || this.status === 'connecting') {
        this.status = 'error';
        this.error = stderrBuf.trim() || `MCP 进程已退出 (code ${code})`;
      }
      this._rejectAll(new Error(this.error || `进程退出 (${code})`));
    });

    try {
      await this.request(
        'initialize',
        {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          clientInfo: { name: 'yijie-teaparty', version: '2.2.0' },
        },
        timeoutMs
      );
      this.notify('notifications/initialized', {});
      const listRes = await this.request('tools/list', {}, timeoutMs);
      this.tools = Array.isArray(listRes?.tools) ? listRes.tools : [];
      this.status = 'connected';
      this.connectedAt = Date.now();
    } catch (e) {
      this.status = 'error';
      this.error = e.message || stderrBuf.trim() || String(e);
      this.close(false);
    }

    return this.getInfo();
  }

  request(method, params, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      if (!this.child || !this.child.stdin || this.child.killed) {
        return reject(new Error('MCP 进程未运行'));
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`MCP 请求超时: ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
      try {
        this.child.stdin.write(payload);
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  notify(method, params) {
    if (!this.child || !this.child.stdin || this.child.killed) return;
    try {
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
    } catch (_) {}
  }

  async callTool(toolName, args, timeoutMs = 45000) {
    if (this.status !== 'connected' || !this.child || this.child.killed) {
      await this.connect(15000);
    }
    if (this.status !== 'connected') {
      throw new Error(`MCP 服务器 [${this.config.name}] 未连接: ${this.error}`);
    }
    const res = await this.request('tools/call', { name: toolName, arguments: args || {} }, timeoutMs);
    if (Array.isArray(res?.content)) {
      const texts = res.content.map((c) => {
        if (c.type === 'text') return c.text || '';
        if (c.type === 'resource') return c.resource?.text || JSON.stringify(c.resource || {});
        return JSON.stringify(c);
      });
      const out = texts.join('\n').trim();
      return res.isError ? `错误 (MCP): ${out}` : out || '(MCP 工具已执行，无文本输出)';
    }
    return JSON.stringify(res || {});
  }

  _rejectAll(err) {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
  }

  close(resetStatus = true) {
    this._rejectAll(new Error('MCP 连接已关闭'));
    if (this.child) {
      try {
        this.child.kill('SIGTERM');
      } catch (_) {}
      this.child = null;
    }
    if (resetStatus) {
      this.status = 'disconnected';
    }
  }

  getInfo() {
    return {
      id: this.config.id,
      name: this.config.name || this.config.id,
      status: this.status,
      error: this.error,
      tools: this.tools.map((t) => ({
        name: t.name,
        description: t.description || '',
      })),
    };
  }
}

class McpManager {
  constructor() {
    this.connections = new Map();
    this.toolMap = new Map(); // openaiToolName -> { serverId, serverName, originalName, schema }
  }

  async syncServers(serverConfigs = []) {
    const enabledIds = new Set();
    const statuses = [];

    for (const cfg of serverConfigs) {
      if (!cfg || !cfg.id) continue;
      if (cfg.enabled === false) {
        if (this.connections.has(cfg.id)) {
          this.connections.get(cfg.id).close();
          this.connections.delete(cfg.id);
        }
        statuses.push({ id: cfg.id, name: cfg.name || cfg.id, status: 'disabled', error: '', tools: [] });
        continue;
      }

      enabledIds.add(cfg.id);
      const existing = this.connections.get(cfg.id);
      const sigChanged =
        !existing ||
        JSON.stringify(existing.config.command) !== JSON.stringify(cfg.command) ||
        JSON.stringify(existing.config.args) !== JSON.stringify(cfg.args) ||
        JSON.stringify(existing.config.env) !== JSON.stringify(cfg.env) ||
        existing.status !== 'connected';

      if (sigChanged) {
        if (existing) existing.close();
        const conn = new McpServerConnection(cfg);
        this.connections.set(cfg.id, conn);
        const info = await conn.connect(15000);
        statuses.push(info);
      } else {
        statuses.push(existing.getInfo());
      }
    }

    // 清理已删除的服务器
    for (const [id, conn] of this.connections.entries()) {
      if (!enabledIds.has(id)) {
        conn.close();
        this.connections.delete(id);
      }
    }

    this._rebuildToolMap();
    return statuses;
  }

  getStatuses(serverConfigs = []) {
    return serverConfigs.map((cfg) => {
      if (cfg.enabled === false) {
        return { id: cfg.id, name: cfg.name || cfg.id, status: 'disabled', error: '', tools: [] };
      }
      const conn = this.connections.get(cfg.id);
      if (!conn) {
        return { id: cfg.id, name: cfg.name || cfg.id, status: 'disconnected', error: '', tools: [] };
      }
      return conn.getInfo();
    });
  }

  _rebuildToolMap() {
    this.toolMap.clear();
    for (const [serverId, conn] of this.connections.entries()) {
      if (conn.status !== 'connected') continue;
      const safeSrv = sanitizeToolPart(serverId);
      for (const t of conn.tools) {
        const safeTool = sanitizeToolPart(t.name);
        const fullName = `mcp__${safeSrv}__${safeTool}`;
        this.toolMap.set(fullName, {
          serverId,
          serverName: conn.config.name || serverId,
          originalName: t.name,
          description: t.description || `MCP 工具 ${t.name}`,
          inputSchema: t.inputSchema || { type: 'object', properties: {} },
        });
      }
    }
  }

  getOpenAiTools() {
    const out = [];
    for (const [fullName, meta] of this.toolMap.entries()) {
      out.push({
        type: 'function',
        function: {
          name: fullName,
          description: `[MCP插件:${meta.serverName}] ${meta.description}`.slice(0, 500),
          parameters: meta.inputSchema || { type: 'object', properties: {} },
        },
      });
    }
    return out;
  }

  isMcpTool(name) {
    return this.toolMap.has(name);
  }

  getToolMeta(name) {
    return this.toolMap.get(name) || null;
  }

  async executeTool(fullName, args) {
    const meta = this.toolMap.get(fullName);
    if (!meta) return `错误: 未找到 MCP 工具 ${fullName}`;
    const conn = this.connections.get(meta.serverId);
    if (!conn) return `错误: MCP 插件 ${meta.serverName} 未连接`;
    try {
      const out = await conn.callTool(meta.originalName, args);
      return String(out).slice(0, 12000);
    } catch (e) {
      return `错误 (MCP ${meta.serverName}/${meta.originalName}): ${e.message || e}`;
    }
  }

  closeAll() {
    for (const conn of this.connections.values()) {
      conn.close();
    }
    this.connections.clear();
    this.toolMap.clear();
  }
}

const mcpManager = new McpManager();

module.exports = {
  DEFAULT_SKILL_DIRS,
  expandHome,
  scanLocalSkills,
  listDshProfiles,
  mcpManager,
};
