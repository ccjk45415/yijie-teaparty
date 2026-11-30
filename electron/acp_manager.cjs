const { spawn, execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const IDLE_SHUTDOWN_MS = 10 * 60 * 1000; // 空闲 10 分钟自动休眠释放内存
const MAX_CACHED_SESSIONS = 12; // 每个引擎最多缓存 12 个活跃会话（LRU 淘汰）

function killProcessTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
    } else {
      child.kill('SIGTERM');
    }
  } catch (_) {}
}

function buildIncrementalPrompt(agent, group, history, lastSyncedMsgId, extraDirective) {
  const all = Array.isArray(history) ? history : [];
  let idx = -1;
  if (lastSyncedMsgId) {
    idx = all.findIndex((m) => m.id === lastSyncedMsgId);
  }
  const deltaMsgs = idx >= 0 ? all.slice(idx + 1) : all.slice(-6);
  const lines = [];
  if (deltaMsgs.length > 0) {
    lines.push('【群聊新增消息同步（自你上次发言之后的新内容）】');
    for (const m of deltaMsgs) {
      const sender = m.senderName || (m.senderRole === 'user' ? '用户' : '队友');
      const text = String(m.content || '').trim();
      const att =
        Array.isArray(m.attachments) && m.attachments.length
          ? ` [附件: ${m.attachments.map((p) => path.basename(p)).join(', ')}]`
          : '';
      if (text || att) {
        lines.push(`${sender}: ${text}${att}`);
      }
    }
  }
  if (extraDirective && String(extraDirective).trim()) {
    lines.push('');
    lines.push(`【本轮调度指令】${String(extraDirective).trim()}`);
  }
  lines.push('');
  lines.push(`现在轮到你（${agent.name}）在群聊「${group.name || '茶话会'}」中回复，请直接给出自然、准确的回复。`);
  return lines.join('\n');
}

function buildFingerprint(agent, group, history) {
  const firstId = Array.isArray(history) && history.length ? history[0].id : 'empty';
  return [
    group.id || '',
    group.workspacePath || '',
    group.collaborationMode || '',
    group.memorySummary ? `mem:${group.memorySummary.length}` : 'nomem',
    agent.id || '',
    agent.modelName || '',
    agent.thinkingStrength || '',
    agent.permissionPolicy || '',
    firstId,
  ].join('|');
}

function mapThinkingToEffort(strength) {
  if (strength === 'off' || strength === 'low') return 'low';
  if (strength === 'medium') return 'medium';
  if (strength === 'high') return 'high';
  if (strength === 'max') return 'xhigh';
  return 'medium';
}

function isReadOnlyToolName(nameOrKind) {
  const s = String(nameOrKind || '').toLowerCase();
  return /(read|view|list|find|search|grep|glob|fetch|web|status|diff|log|inspect|get_|think)/.test(s);
}

class JsonRpcStdioClient {
  constructor(exe, args, options = {}) {
    this.exe = exe;
    this.args = args;
    this.options = options;
    this.child = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buf = '';
    this.alive = false;
    this.onNotification = options.onNotification || (() => {});
    this.onServerRequest = options.onServerRequest || (async () => ({}));
    this.onClose = options.onClose || (() => {});
  }

  start() {
    if (this.alive && this.child) return;
    this.child = spawn(this.exe, this.args, {
      shell: Boolean(this.options.shell),
      windowsHide: true,
      cwd: this.options.cwd || undefined,
    });
    this.alive = true;
    this.buf = '';

    this.child.stdout.on('data', (chunk) => {
      this.buf += chunk.toString('utf8');
      const lines = this.buf.split(/\r?\n/);
      this.buf = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (!t || !t.startsWith('{')) continue;
        let msg;
        try {
          msg = JSON.parse(t);
        } catch (_) {
          continue;
        }
        // 1. Response to our request
        if (msg.id !== undefined && msg.method === undefined) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            if (msg.error) {
              entry.reject(new Error(msg.error?.message || JSON.stringify(msg.error)));
            } else {
              entry.resolve(msg.result);
            }
          }
          continue;
        }
        // 2. Server-initiated JSON-RPC Request (e.g., permission approval)
        if (msg.id !== undefined && msg.method) {
          Promise.resolve(this.onServerRequest(msg.method, msg.params || {}))
            .then((result) => {
              this.sendRaw({ jsonrpc: '2.0', id: msg.id, result: result ?? {} });
            })
            .catch((err) => {
              this.sendRaw({
                jsonrpc: '2.0',
                id: msg.id,
                error: { code: -32000, message: String(err?.message || err) },
              });
            });
          continue;
        }
        // 3. Notification
        if (msg.method) {
          try {
            this.onNotification(msg.method, msg.params || {});
          } catch (_) {}
        }
      }
    });

    this.child.stderr.on('data', () => {
      // stderr 日志静默吸收，避免阻塞管道
    });

    const handleExit = (reason) => {
      if (!this.alive) return;
      this.alive = false;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(new Error(reason || '常驻进程已退出'));
      }
      this.pending.clear();
      this.child = null;
      this.onClose(reason);
    };

    this.child.on('error', (err) => handleExit(`进程启动失败: ${err.message}`));
    this.child.on('close', (code) => handleExit(`进程退出 (${code})`));
  }

  sendRaw(obj) {
    if (!this.alive || !this.child || !this.child.stdin || this.child.stdin.destroyed) {
      return false;
    }
    try {
      this.child.stdin.write(JSON.stringify(obj) + '\n');
      return true;
    } catch (_) {
      return false;
    }
  }

  notify(method, params = {}) {
    return this.sendRaw({ jsonrpc: '2.0', method, params });
  }

  request(method, params = {}, timeoutMs = 30000) {
    if (!this.alive || !this.child) {
      return Promise.reject(new Error('常驻进程未运行'));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer =
        timeoutMs > 0
          ? setTimeout(() => {
              this.pending.delete(id);
              reject(new Error(`RPC 请求超时: ${method}`));
            }, timeoutMs)
          : null;
      this.pending.set(id, { resolve, reject, timer });
      const ok = this.sendRaw({ jsonrpc: '2.0', id, method, params });
      if (!ok) {
        if (timer) clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error(`写入常驻进程失败: ${method}`));
      }
    });
  }

  close() {
    const c = this.child;
    this.alive = false;
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error('会话已关闭'));
    }
    this.pending.clear();
    this.child = null;
    if (c) killProcessTree(c);
  }
}

class AcpSessionManager {
  constructor({ emitEvent, pendingApprovals, composeContextPrompt, appVersion }) {
    this.emitEvent = emitEvent;
    this.pendingApprovals = pendingApprovals;
    this.composeContextPrompt = composeContextPrompt;
    this.appVersion = appVersion || '2.4.1';

    // Antigravity ACP 单例状态
    this.agyClient = null;
    this.agyInitPromise = null;
    this.agySessions = new Map(); // key -> { sessionId, fingerprint, lastSyncedMsgId, syncedCount, lastUsedAt }
    this.agyActiveTurns = new Map(); // sessionId -> { turnId, agent, group, fullText, toolMap }
    this.agyLastActiveAt = 0;

    // Codex App-Server 单例状态
    this.codexClient = null;
    this.codexInitPromise = null;
    this.codexSessions = new Map(); // key -> { threadId, fingerprint, lastSyncedMsgId, syncedCount, lastUsedAt }
    this.codexActiveTurns = new Map(); // threadId -> { turnId, agent, group, fullText, toolMap, currentTurnId, resolveTurn }
    this.codexLastActiveAt = 0;

    // 副作用 1 解决方案：每分钟巡检，空闲超 10 分钟自动休眠释放内存
    this.idleTimer = setInterval(() => this.sweepIdleProcesses(), 60 * 1000);
    if (this.idleTimer.unref) this.idleTimer.unref();
  }

  sweepIdleProcesses() {
    const now = Date.now();
    if (
      this.agyClient &&
      this.agyActiveTurns.size === 0 &&
      this.agyLastActiveAt > 0 &&
      now - this.agyLastActiveAt >= IDLE_SHUTDOWN_MS
    ) {
      this.shutdownEngine('antigravity');
    }
    if (
      this.codexClient &&
      this.codexActiveTurns.size === 0 &&
      this.codexLastActiveAt > 0 &&
      now - this.codexLastActiveAt >= IDLE_SHUTDOWN_MS
    ) {
      this.shutdownEngine('codex');
    }
  }

  shutdownEngine(engine) {
    if (engine === 'antigravity') {
      if (this.agyClient) {
        this.agyClient.close();
        this.agyClient = null;
      }
      this.agyInitPromise = null;
      this.agySessions.clear();
      this.agyActiveTurns.clear();
    } else if (engine === 'codex') {
      if (this.codexClient) {
        this.codexClient.close();
        this.codexClient = null;
      }
      this.codexInitPromise = null;
      this.codexSessions.clear();
      this.codexActiveTurns.clear();
    }
  }

  shutdownAll() {
    if (this.idleTimer) {
      clearInterval(this.idleTimer);
      this.idleTimer = null;
    }
    this.shutdownEngine('antigravity');
    this.shutdownEngine('codex');
  }

  cancelAll() {
    // 优雅取消正在运行的 ACP / AppServer 回合，无需粗暴杀进程
    if (this.agyClient && this.agyClient.alive) {
      for (const [sessionId] of this.agyActiveTurns) {
        try {
          this.agyClient.notify('session/cancel', { sessionId });
        } catch (_) {}
      }
    }
    if (this.codexClient && this.codexClient.alive) {
      for (const [threadId, ctx] of this.codexActiveTurns) {
        try {
          if (ctx.currentTurnId) {
            this.codexClient.request('turn/interrupt', { threadId, turnId: ctx.currentTurnId }, 5000).catch(() => {});
          }
        } catch (_) {}
        if (ctx.resolveTurn) {
          ctx.resolveTurn(ctx.fullText || '');
        }
      }
      this.codexActiveTurns.clear();
    }
  }

  getStatus() {
    return {
      antigravity: {
        running: Boolean(this.agyClient && this.agyClient.alive),
        sessions: this.agySessions.size,
        activeTurns: this.agyActiveTurns.size,
      },
      codex: {
        running: Boolean(this.codexClient && this.codexClient.alive),
        sessions: this.codexSessions.size,
        activeTurns: this.codexActiveTurns.size,
      },
    };
  }

  // ==================== 1. Antigravity ACP 常驻会话 ====================
  async ensureAgyClient(settings) {
    if (this.agyClient && this.agyClient.alive) return this.agyClient;
    if (this.agyInitPromise) return await this.agyInitPromise;

    const defaultAgy = path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
    const agyExe =
      settings?.agyPath && fs.existsSync(settings.agyPath)
        ? settings.agyPath
        : fs.existsSync(defaultAgy)
          ? defaultAgy
          : 'agy';

    this.agyInitPromise = (async () => {
      const client = new JsonRpcStdioClient(agyExe, ['acp', '--stdio'], {
        shell: false,
        onNotification: (method, params) => this.handleAgyNotification(method, params),
        onServerRequest: (method, params) => this.handleAgyServerRequest(method, params),
        onClose: () => {
          this.agyClient = null;
          this.agyInitPromise = null;
          this.agySessions.clear();
          this.agyActiveTurns.clear();
        },
      });
      client.start();
      await client.request(
        'initialize',
        {
          protocolVersion: 1,
          clientCapabilities: {
            fs: { readTextFile: false, writeTextFile: false },
            terminal: false,
          },
          clientInfo: { name: 'yijie-teaparty', version: this.appVersion },
        },
        15000
      );
      this.agyClient = client;
      this.agyLastActiveAt = Date.now();
      return client;
    })();

    try {
      return await this.agyInitPromise;
    } catch (err) {
      this.agyInitPromise = null;
      throw err;
    }
  }

  handleAgyNotification(method, params) {
    if (method !== 'session/update') return;
    const sessionId = params?.sessionId;
    const ctx = this.agyActiveTurns.get(sessionId);
    if (!ctx) return;

    const upd = params?.update || {};
    const kind = upd.sessionUpdate;

    if (kind === 'agent_thought_chunk') {
      const text = upd.content?.text || '';
      if (text) {
        this.emitEvent({ turnId: ctx.turnId, type: 'thought', delta: text });
      }
      return;
    }

    if (kind === 'agent_message_chunk') {
      const text = upd.content?.text || '';
      if (text) {
        ctx.fullText += text;
        this.emitEvent({ turnId: ctx.turnId, type: 'text', delta: text });
      }
      return;
    }

    if (kind === 'tool_call') {
      const id = upd.toolCallId || crypto.randomUUID();
      const title = upd.title || upd.kind || '执行技能';
      const rec = {
        id,
        toolName: String(upd.kind || 'acp_tool'),
        category: String(upd.kind || 'shell'),
        summary: `Antigravity ACP：${title}`,
        argumentsText: upd.rawInput ? JSON.stringify(upd.rawInput).slice(0, 600) : '',
        status: 'running',
      };
      ctx.toolMap.set(id, rec);
      this.emitEvent({ turnId: ctx.turnId, type: 'tool_start', record: rec });
      this.emitEvent({ turnId: ctx.turnId, type: 'status', text: `正在执行：${title}` });
      return;
    }

    if (kind === 'tool_call_update') {
      const id = upd.toolCallId;
      const rec = id ? ctx.toolMap.get(id) : null;
      if (rec) {
        const status = upd.status === 'completed' ? 'success' : upd.status === 'failed' ? 'error' : 'running';
        rec.status = status;
        if (upd.title) rec.summary = `Antigravity ACP：${upd.title}`;
        if (upd.rawOutput !== undefined) {
          rec.outputText =
            typeof upd.rawOutput === 'string'
              ? upd.rawOutput.slice(0, 1200)
              : JSON.stringify(upd.rawOutput).slice(0, 1200);
        }
        this.emitEvent({ turnId: ctx.turnId, type: 'tool_update', record: { ...rec } });
      }
    }
  }

  async handleAgyServerRequest(method, params) {
    if (method !== 'session/request_permission') return {};
    const sessionId = params?.sessionId;
    const ctx = this.agyActiveTurns.get(sessionId);
    const options = Array.isArray(params?.options) ? params.options : [];
    const allowOpt =
      options.find((o) => o.kind === 'allow_once') ||
      options.find((o) => o.kind === 'allow_always') ||
      options[0];
    const rejectOpt =
      options.find((o) => o.kind === 'reject_once') ||
      options.find((o) => o.kind === 'reject_always') ||
      options[options.length - 1];

    const pick = (opt) =>
      opt ? { outcome: { outcome: 'selected', optionId: opt.optionId } } : { outcome: { outcome: 'cancelled' } };

    if (!ctx) return pick(rejectOpt);

    const policy = ctx.agent?.permissionPolicy || 'askOnWrite';
    const isNormal = ctx.group?.collaborationMode === 'normalChat';
    const toolTitle = params?.toolCall?.title || params?.toolCall?.kind || '执行本地操作';
    const toolKind = params?.toolCall?.kind || '';
    const isReadOnlyTool = isReadOnlyToolName(toolKind) || isReadOnlyToolName(toolTitle);

    if (policy === 'autoRun' && !isNormal) {
      return pick(allowOpt);
    }
    if (policy === 'readOnly' || isNormal) {
      return pick(isReadOnlyTool ? allowOpt : rejectOpt);
    }
    // askOnWrite：读操作自动放行，写/执行操作弹茶话会顶部可视化审批横幅！
    if (isReadOnlyTool) {
      return pick(allowOpt);
    }
    const approvalId = `acp-${crypto.randomUUID().slice(0, 8)}`;
    const argsText = params?.toolCall?.rawInput
      ? JSON.stringify(params.toolCall.rawInput, null, 2).slice(0, 800)
      : '';
    this.emitEvent({
      turnId: ctx.turnId,
      type: 'approval_request',
      approval: {
        id: approvalId,
        agentName: ctx.agent.name,
        summary: `[ACP 审批] ${toolTitle}`,
        argumentsText: argsText,
      },
    });
    const approved = await new Promise((res) => this.pendingApprovals.set(approvalId, res));
    return pick(approved ? allowOpt : rejectOpt);
  }

  async evictOldSessions(map, closeFn) {
    if (map.size < MAX_CACHED_SESSIONS) return;
    let oldestKey = null;
    let oldestTime = Infinity;
    for (const [k, v] of map.entries()) {
      if ((v.lastUsedAt || 0) < oldestTime) {
        oldestTime = v.lastUsedAt || 0;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      const removed = map.get(oldestKey);
      map.delete(oldestKey);
      try {
        await closeFn(removed);
      } catch (_) {}
    }
  }

  async runAntigravityAcp({ turnId, agent, group, groupMembers, history, extraDirective, settings, goldfishReview }) {
    this.emitEvent({ turnId, type: 'status', text: '正在通过 Antigravity ACP 常驻通道连接...' });
    let client;
    try {
      client = await this.ensureAgyClient(settings);
    } catch (err) {
      return { fallback: true, reason: `ACP 启动失败: ${err.message}` };
    }

    const cwd =
      group.workspacePath && fs.existsSync(group.workspacePath) ? group.workspacePath : process.cwd();
    const sessionKey = `agy:${group.id}:${agent.id}`;
    const fingerprint = buildFingerprint(agent, group, history);
    const cached = !goldfishReview ? this.agySessions.get(sessionKey) : null;
    const canReuse =
      Boolean(cached) &&
      cached.fingerprint === fingerprint &&
      Array.isArray(history) &&
      history.length >= cached.syncedCount;

    let sessionId = '';
    let isFreshSession = false;

    try {
      if (canReuse) {
        sessionId = cached.sessionId;
        cached.lastUsedAt = Date.now();
      } else {
        if (cached && cached.sessionId) {
          this.agySessions.delete(sessionKey);
          client.request('session/close', { sessionId: cached.sessionId }, 5000).catch(() => {});
        }
        await this.evictOldSessions(this.agySessions, (old) =>
          client.request('session/close', { sessionId: old.sessionId }, 5000)
        );
        const created = await client.request('session/new', { cwd, mcpServers: [] }, 15000);
        sessionId = created?.sessionId;
        if (!sessionId) throw new Error('ACP 未返回 sessionId');
        isFreshSession = true;

        // 切换模型（如果有）
        if (agent.modelName && agent.modelName.trim()) {
          await client
            .request('session/set_model', { sessionId, modelId: agent.modelName.trim() }, 10000)
            .catch(() => {});
        }
        // 切换模式：普通聊天/只读 -> plan；全自动 -> auto；危险审批 -> default
        const isNormal = group.collaborationMode === 'normalChat';
        const modeId =
          isNormal || agent.permissionPolicy === 'readOnly'
            ? 'plan'
            : agent.permissionPolicy === 'autoRun'
              ? 'auto'
              : 'default';
        await client.request('session/set_mode', { sessionId, modeId }, 8000).catch(() => {});
      }

      const promptText = isFreshSession
        ? this.composeContextPrompt(agent, group, groupMembers, history, extraDirective, settings)
        : buildIncrementalPrompt(agent, group, history, cached?.lastSyncedMsgId, extraDirective);

      const promptBlocks = [{ type: 'text', text: promptText }];
      // 附带最新消息里的图片（ACP 原生支持 image block）
      const lastMsg = Array.isArray(history) && history.length ? history[history.length - 1] : null;
      if (lastMsg && Array.isArray(lastMsg.attachments)) {
        for (const p of lastMsg.attachments.slice(0, 4)) {
          if (/\.(png|jpg|jpeg|webp|gif)$/i.test(p) && fs.existsSync(p)) {
            try {
              const ext = path.extname(p).toLowerCase().replace('.', '');
              const mimeType = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
              promptBlocks.push({
                type: 'image',
                data: fs.readFileSync(p).toString('base64'),
                mimeType,
              });
            } catch (_) {}
          }
        }
      }

      const ctx = { turnId, agent, group, fullText: '', toolMap: new Map() };
      this.agyActiveTurns.set(sessionId, ctx);
      this.agyLastActiveAt = Date.now();
      this.emitEvent({
        turnId,
        type: 'status',
        text: isFreshSession ? 'ACP 会话已建立，正在思考...' : 'ACP 增量上下文已同步，正在思考...',
      });

      try {
        await client.request('session/prompt', { sessionId, prompt: promptBlocks }, 0);
      } finally {
        this.agyActiveTurns.delete(sessionId);
        this.agyLastActiveAt = Date.now();
      }

      if (goldfishReview) {
        client.request('session/close', { sessionId }, 5000).catch(() => {});
      } else {
        const lastId = Array.isArray(history) && history.length ? history[history.length - 1].id : '';
        this.agySessions.set(sessionKey, {
          sessionId,
          fingerprint,
          lastSyncedMsgId: lastId,
          syncedCount: Array.isArray(history) ? history.length : 0,
          lastUsedAt: Date.now(),
        });
      }

      return { fallback: false, text: ctx.fullText };
    } catch (err) {
      if (sessionId) this.agyActiveTurns.delete(sessionId);
      if (cached) this.agySessions.delete(sessionKey);
      return { fallback: true, reason: `ACP 执行异常: ${err.message}` };
    }
  }

  // ==================== 2. Codex App-Server 常驻会话 ====================
  async ensureCodexClient(settings) {
    if (this.codexClient && this.codexClient.alive) return this.codexClient;
    if (this.codexInitPromise) return await this.codexInitPromise;

    const codexExe = settings?.codexPath || 'codex';
    this.codexInitPromise = (async () => {
      const client = new JsonRpcStdioClient(codexExe, ['app-server'], {
        shell: process.platform === 'win32',
        onNotification: (method, params) => this.handleCodexNotification(method, params),
        onServerRequest: (method, params) => this.handleCodexServerRequest(method, params),
        onClose: () => {
          this.codexClient = null;
          this.codexInitPromise = null;
          this.codexSessions.clear();
          for (const [, ctx] of this.codexActiveTurns) {
            if (ctx.resolveTurn) ctx.resolveTurn(ctx.fullText || '');
          }
          this.codexActiveTurns.clear();
        },
      });
      client.start();
      await client.request(
        'initialize',
        { clientInfo: { name: 'yijie-teaparty', version: this.appVersion } },
        15000
      );
      client.notify('initialized', {});
      this.codexClient = client;
      this.codexLastActiveAt = Date.now();
      return client;
    })();

    try {
      return await this.codexInitPromise;
    } catch (err) {
      this.codexInitPromise = null;
      throw err;
    }
  }

  handleCodexNotification(method, params) {
    const threadId = params?.threadId || params?.thread?.id;
    const ctx = threadId ? this.codexActiveTurns.get(threadId) : null;
    if (!ctx) return;

    if (method === 'item/agentMessage/delta') {
      const delta = params?.delta || '';
      if (delta) {
        ctx.fullText += delta;
        this.emitEvent({ turnId: ctx.turnId, type: 'text', delta });
      }
      return;
    }

    if (method === 'item/reasoning/summaryTextDelta' || method === 'item/reasoning/textDelta') {
      const delta = params?.delta || '';
      if (delta) {
        this.emitEvent({ turnId: ctx.turnId, type: 'thought', delta });
      }
      return;
    }

    if (method === 'item/started') {
      const item = params?.item || {};
      if (item.type && item.type !== 'userMessage' && item.type !== 'agentMessage' && item.type !== 'reasoning') {
        const id = item.id || crypto.randomUUID();
        const title =
          item.type === 'commandExecution'
            ? `执行命令：${String(item.command || '').slice(0, 80)}`
            : item.type === 'fileChange'
              ? '修改工作区文件'
              : item.type === 'webSearch'
                ? `联网搜索：${String(item.query || '').slice(0, 60)}`
                : `Codex 技能：${item.type}`;
        const rec = {
          id,
          toolName: item.type,
          category: item.type === 'webSearch' ? 'web' : 'shell',
          summary: title,
          argumentsText: item.command || item.query || '',
          status: 'running',
        };
        ctx.toolMap.set(id, rec);
        this.emitEvent({ turnId: ctx.turnId, type: 'tool_start', record: rec });
        this.emitEvent({ turnId: ctx.turnId, type: 'status', text: title });
      }
      return;
    }

    if (method === 'item/completed') {
      const item = params?.item || {};
      if (item.type === 'agentMessage' && !ctx.fullText && item.text) {
        ctx.fullText = item.text;
        this.emitEvent({ turnId: ctx.turnId, type: 'text', delta: item.text });
      } else if (item.id && ctx.toolMap.has(item.id)) {
        const rec = ctx.toolMap.get(item.id);
        rec.status = item.status === 'failed' || item.status === 'declined' ? 'error' : 'success';
        if (item.aggregatedOutput || item.output) {
          rec.outputText = String(item.aggregatedOutput || item.output).slice(0, 1200);
        }
        this.emitEvent({ turnId: ctx.turnId, type: 'tool_update', record: { ...rec } });
      }
      return;
    }

    if (method === 'turn/completed' || method === 'turn/failed') {
      if (method === 'turn/failed' && params?.turn?.error?.message) {
        this.emitEvent({ turnId: ctx.turnId, type: 'error', message: params.turn.error.message });
      }
      if (ctx.resolveTurn) {
        const fn = ctx.resolveTurn;
        ctx.resolveTurn = null;
        fn(ctx.fullText);
      }
    }
  }

  async handleCodexServerRequest(method, params) {
    if (!/approval/i.test(method || '')) return {};
    const threadId = params?.threadId;
    const ctx = threadId ? this.codexActiveTurns.get(threadId) : null;
    if (!ctx) return { decision: 'decline' };

    const policy = ctx.agent?.permissionPolicy || 'askOnWrite';
    const isNormal = ctx.group?.collaborationMode === 'normalChat';
    if (policy === 'autoRun' && !isNormal) {
      return { decision: 'accept' };
    }
    if (policy === 'readOnly' || isNormal) {
      return { decision: 'decline' };
    }

    const summary =
      method.includes('command')
        ? `[Codex 审批] 执行命令：${String(params?.command || params?.parsedCmd || '').slice(0, 120)}`
        : method.includes('file')
          ? `[Codex 审批] 修改文件：${String(params?.reason || params?.path || '工作区变更').slice(0, 120)}`
          : `[Codex 审批] ${method}`;
    const approvalId = `cdx-${crypto.randomUUID().slice(0, 8)}`;
    this.emitEvent({
      turnId: ctx.turnId,
      type: 'approval_request',
      approval: {
        id: approvalId,
        agentName: ctx.agent.name,
        summary,
        argumentsText: JSON.stringify(params || {}, null, 2).slice(0, 800),
      },
    });
    const approved = await new Promise((res) => this.pendingApprovals.set(approvalId, res));
    return { decision: approved ? 'accept' : 'decline' };
  }

  async runCodexAppServer({ turnId, agent, group, groupMembers, history, extraDirective, settings, goldfishReview }) {
    this.emitEvent({ turnId, type: 'status', text: '正在通过 Codex App-Server 常驻通道连接...' });
    let client;
    try {
      client = await this.ensureCodexClient(settings);
    } catch (err) {
      return { fallback: true, reason: `Codex App-Server 启动失败: ${err.message}` };
    }

    const cwd =
      group.workspacePath && fs.existsSync(group.workspacePath) ? group.workspacePath : process.cwd();
    const isNormal = group.collaborationMode === 'normalChat';
    const sandbox =
      isNormal || agent.permissionPolicy === 'readOnly'
        ? 'read-only'
        : agent.permissionPolicy === 'autoRun'
          ? 'danger-full-access'
          : 'workspace-write';
    const approvalPolicy =
      isNormal || agent.permissionPolicy === 'autoRun' ? 'never' : 'on-request';

    const sessionKey = `cdx:${group.id}:${agent.id}`;
    const fingerprint = buildFingerprint(agent, group, history);
    const cached = !goldfishReview ? this.codexSessions.get(sessionKey) : null;
    const canReuse =
      Boolean(cached) &&
      cached.fingerprint === fingerprint &&
      Array.isArray(history) &&
      history.length >= cached.syncedCount;

    let threadId = '';
    let isFreshThread = false;

    try {
      if (canReuse) {
        threadId = cached.threadId;
        cached.lastUsedAt = Date.now();
      } else {
        if (cached) this.codexSessions.delete(sessionKey);
        await this.evictOldSessions(this.codexSessions, () => Promise.resolve());
        const startParams = {
          cwd,
          approvalPolicy,
          sandbox,
          ephemeral: true,
        };
        if (agent.modelName && agent.modelName.trim()) {
          startParams.model = agent.modelName.trim();
        }
        const created = await client.request('thread/start', startParams, 20000);
        threadId = created?.thread?.id;
        if (!threadId) throw new Error('Codex 未返回 threadId');
        isFreshThread = true;
      }

      const promptText = isFreshThread
        ? this.composeContextPrompt(agent, group, groupMembers, history, extraDirective, settings)
        : buildIncrementalPrompt(agent, group, history, cached?.lastSyncedMsgId, extraDirective);

      const ctx = {
        turnId,
        agent,
        group,
        fullText: '',
        toolMap: new Map(),
        currentTurnId: null,
        resolveTurn: null,
      };
      const donePromise = new Promise((resolve) => {
        ctx.resolveTurn = resolve;
      });
      this.codexActiveTurns.set(threadId, ctx);
      this.codexLastActiveAt = Date.now();
      this.emitEvent({
        turnId,
        type: 'status',
        text: isFreshThread ? 'Codex 常驻会话已建立，正在思考...' : 'Codex 增量上下文已同步，正在思考...',
      });

      const turnParams = {
        threadId,
        input: [{ type: 'text', text: promptText }],
        effort: mapThinkingToEffort(agent.thinkingStrength),
      };
      const turnRes = await client.request('turn/start', turnParams, 20000);
      ctx.currentTurnId = turnRes?.turn?.id || null;

      await donePromise;
      this.codexActiveTurns.delete(threadId);
      this.codexLastActiveAt = Date.now();

      if (!goldfishReview) {
        const lastId = Array.isArray(history) && history.length ? history[history.length - 1].id : '';
        this.codexSessions.set(sessionKey, {
          threadId,
          fingerprint,
          lastSyncedMsgId: lastId,
          syncedCount: Array.isArray(history) ? history.length : 0,
          lastUsedAt: Date.now(),
        });
      }

      return { fallback: false, text: ctx.fullText };
    } catch (err) {
      if (threadId) this.codexActiveTurns.delete(threadId);
      if (cached) this.codexSessions.delete(sessionKey);
      return { fallback: true, reason: `Codex App-Server 执行异常: ${err.message}` };
    }
  }
}

module.exports = { AcpSessionManager };
