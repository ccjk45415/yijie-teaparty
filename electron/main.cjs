const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Menu, Notification, safeStorage, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { pathToFileURL } = require('url');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const { DEFAULT_SKILL_DIRS, expandHome, scanLocalSkills, listDshProfiles, mcpManager } = require('./mcp_skills.cjs');
const { AcpSessionManager } = require('./acp_manager.cjs');
const worktreeManager = require('./worktree_manager.cjs');
const securityGuard = require('./security_guard.cjs');
const { createUsageLedgerService } = require('./usage_ledger.cjs');
const { createProjectQueue } = require('./project_queue.cjs');
const usageLedger = createUsageLedgerService(() => app.getPath('userData'));

const authorizedPreviewRoots = new Set();
const authorizedPreviewFiles = new Set();

function registerAuthorizedRoot(dirPath) {
  try {
    if (dirPath && typeof dirPath === 'string' && fs.existsSync(dirPath)) {
      authorizedPreviewRoots.add(securityGuard.resolveRealPathSafe(dirPath));
    }
  } catch (_) {}
}

function registerAuthorizedFile(filePath) {
  try {
    if (filePath && typeof filePath === 'string' && fs.existsSync(filePath)) {
      authorizedPreviewFiles.add(securityGuard.resolveRealPathSafe(filePath));
    }
  } catch (_) {}
}

function syncAuthorizedRootsFromState(state) {
  if (!state || typeof state !== 'object') return;
  authorizedPreviewRoots.clear();
  if (Array.isArray(state.groups)) {
    for (const g of state.groups) {
      if (g && typeof g.workspacePath === 'string' && g.workspacePath.trim()) {
        registerAuthorizedRoot(g.workspacePath.trim());
      }
    }
  }
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'teaparty-local',
    privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false, stream: true },
  },
]);

const SECRET_PREFIX = 'enc:v1:';

function encryptSecret(plain) {
  const s = String(plain || '');
  if (!s || s.startsWith(SECRET_PREFIX)) return s;
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return SECRET_PREFIX + safeStorage.encryptString(s).toString('base64');
    }
    console.warn('[security] safeStorage 加密不可用，API Key 未能以系统 DPAPI 密文落盘');
  } catch (e) {
    console.warn('[security] safeStorage 加密异常：', e?.message || e);
  }
  return s;
}

function decryptSecret(val) {
  const s = String(val || '');
  if (!s || !s.startsWith(SECRET_PREFIX)) return s;
  try {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(s.slice(SECRET_PREFIX.length), 'base64'));
    }
  } catch (_) {}
  return '';
}

function encryptStateForDisk(data) {
  if (!data || typeof data !== 'object') return data;
  const clone = JSON.parse(JSON.stringify(data));
  if (Array.isArray(clone.agents)) {
    for (const ag of clone.agents) {
      if (ag && typeof ag.apiKey === 'string' && ag.apiKey.trim()) {
        ag.apiKey = encryptSecret(ag.apiKey);
      }
    }
  }
  return clone;
}

function decryptStateFromDisk(data) {
  let migratedPlain = false;
  if (data && Array.isArray(data.agents)) {
    for (const ag of data.agents) {
      if (ag && typeof ag.apiKey === 'string' && ag.apiKey.trim()) {
        if (ag.apiKey.startsWith(SECRET_PREFIX)) {
          ag.apiKey = decryptSecret(ag.apiKey);
        } else if (safeStorage && safeStorage.isEncryptionAvailable()) {
          migratedPlain = true;
        }
      }
    }
  }
  return { data, migratedPlain };
}

let mainWindow = null;
let projectQueue;
function getProjectQueue() {
  projectQueue ||= createProjectQueue(path.join(app.getPath('userData'), 'project_queue.json'));
  return projectQueue;
}

function recoverProjectQueue() {
  if (!projectQueue) return;
  cancelAllRunning();
  try {
    projectQueue.recover();
  } catch (error) {
    console.error('project queue recovery failed:', error);
  }
}
const activeChildren = new Set();
const activeAbortControllers = new Set();
const pendingApprovals = new Map();
const pendingUserQuestions = new Map();
let acpManager = null;

function getAcpManager() {
  if (!acpManager) {
    acpManager = new AcpSessionManager({
      emitEvent,
      pendingApprovals,
      composeContextPrompt,
      appVersion: app.getVersion(),
    });
  }
  return acpManager;
}

function getDataFile() {
  const dir = path.join(app.getPath('userData'));
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'yijie_teaparty_v2_state.json');
}

function loadUsageLedger() {
  return usageLedger.loadUsageLedger();
}

function recordUsageEvent(engineType, agentId, modelName, tokensIn = 0, tokensOut = 0, rateLimitInfo = null) {
  return usageLedger.recordUsageEvent(engineType, agentId, modelName, tokensIn, tokensOut, rateLimitInfo);
}

function formatCountdown(isoOrSec) {
  if (!isoOrSec) return '';
  const ts = typeof isoOrSec === 'number' ? (isoOrSec > 1e12 ? isoOrSec : isoOrSec * 1000) : Date.parse(isoOrSec);
  if (!ts || Number.isNaN(ts) || ts < 946684800000) return '';
  const diff = ts - Date.now();
  if (diff <= 0) return '即将刷新';
  const mins = Math.floor(diff / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  if (days > 0) return `${days}天 ${hours}小时后刷新`;
  if (hours > 0) return `${hours}小时 ${remMins}分钟后刷新`;
  return `${Math.max(1, remMins)}分钟后刷新`;
}

async function fetchAntigravityOfficialQuota(agent, settings) {
  const defaultAgy = path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
  const agyExe =
    settings?.agyPath && fs.existsSync(settings.agyPath)
      ? settings.agyPath
      : fs.existsSync(defaultAgy)
        ? defaultAgy
        : 'agy';

  return new Promise((resolve) => {
    execFile(
      agyExe,
      ['--output-format', 'json', '--print', '/usage'],
      { timeout: 12000, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          return resolve({ hasQuota: true, error: '无法从 agy CLI 获取实时额度（请确认已登录）', officialUrl: 'https://antigravity.google/' });
        }
        try {
          const parsed = JSON.parse(String(stdout).trim());
          const groups = parsed?.command?.data?.groups || [];
          const is3p = /claude|gpt/i.test(agent?.modelName || '');
          const picked =
            groups.find((g) => (is3p ? /claude|gpt/i.test(g.name) : /gemini/i.test(g.name))) || groups[0];
          const buckets = picked?.buckets || [];
          const items = buckets.map((b) => {
            const pct = Math.max(0, Math.min(100, Math.round((Number(b.remaining_fraction) || 0) * 100)));
            return {
              id: b.id || b.window,
              label: b.window === '5h' ? '每 5 小时剩余额度' : b.window === 'weekly' ? '每周剩余额度' : b.name,
              remainingPct: pct,
              resetText: formatCountdown(b.reset_time),
              color: b.window === '5h' ? '#00f0ff' : '#a855f7',
            };
          });
          resolve({
            hasQuota: true,
            planLabel: picked?.name || 'Antigravity',
            items,
            officialUrl: 'https://antigravity.google/',
          });
        } catch (e) {
          resolve({ hasQuota: true, error: '解析 Antigravity 额度数据失败', officialUrl: 'https://antigravity.google/' });
        }
      }
    );
  });
}

async function fetchCodexOfficialQuota(settings) {
  const codexExe = settings?.codexPath || 'codex';
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    let child;
    try {
      child = spawn(codexExe, ['app-server'], { shell: process.platform === 'win32', windowsHide: true });
    } catch (e) {
      return finish({ hasQuota: true, error: '无法启动 codex app-server', officialUrl: 'https://chatgpt.com/codex/settings/usage' });
    }
    const timer = setTimeout(() => {
      try { child.kill(); } catch (_) {}
      finish({ hasQuota: true, error: '获取 Codex 官方额度超时', officialUrl: 'https://chatgpt.com/codex/settings/usage' });
    }, 8000);

    let buf = '';
    const send = (obj) => {
      try { child.stdin.write(JSON.stringify(obj) + '\n'); } catch (_) {}
    };
    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const l of lines) {
        if (!l.trim() || !l.trim().startsWith('{')) continue;
        try {
          const msg = JSON.parse(l);
          if (msg.id === 1) {
            send({ jsonrpc: '2.0', method: 'initialized', params: {} });
            send({ jsonrpc: '2.0', id: 2, method: 'account/rateLimits/read', params: {} });
          } else if (msg.id === 2) {
            clearTimeout(timer);
            try { child.kill(); } catch (_) {}
            const rl = msg?.result?.rateLimits;
            if (!rl) {
              return finish({ hasQuota: true, error: '未获取到 Codex 套餐额度', officialUrl: 'https://chatgpt.com/codex/settings/usage' });
            }
            const items = [];
            if (rl.primary) {
              const rem = Math.max(0, Math.min(100, Math.round(100 - (Number(rl.primary.usedPercent) || 0))));
              items.push({
                id: 'codex-5h',
                label: '每 5 小时剩余额度',
                remainingPct: rem,
                resetText: formatCountdown(rl.primary.resetsAt),
                color: '#00f0ff',
              });
            }
            if (rl.secondary) {
              const rem = Math.max(0, Math.min(100, Math.round(100 - (Number(rl.secondary.usedPercent) || 0))));
              items.push({
                id: 'codex-week',
                label: '每周剩余额度',
                remainingPct: rem,
                resetText: formatCountdown(rl.secondary.resetsAt),
                color: '#a855f7',
              });
            }
            const plan = rl.planType ? `ChatGPT ${String(rl.planType).toUpperCase()}` : 'Codex';
            finish({
              hasQuota: true,
              planLabel: plan,
              items,
              officialUrl: 'https://chatgpt.com/codex/settings/usage',
            });
          }
        } catch (_) {}
      }
    });
    child.on('error', () => {
      clearTimeout(timer);
      finish({ hasQuota: true, error: '无法调用 codex CLI', officialUrl: 'https://chatgpt.com/codex/settings/usage' });
    });
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'yijie-teaparty', version: '2.4.0' } } });
  });
}

async function fetchOpenCodeGoOfficialQuota(agent) {
  const apiKey = String(agent?.apiKey || '').trim();
  if (!apiKey) {
    return { hasQuota: true, error: '尚未填写 OpenCode GO API Key', officialUrl: 'https://opencode.ai/zen' };
  }
  const base = String(agent?.baseUrl || 'https://opencode.ai/zen/go/v1').trim().replace(/\/+$/, '');
  const candidates = Array.from(
    new Set([
      `${base.replace(/\/chat\/completions$/, '')}/usage`,
      'https://opencode.ai/zen/go/v1/usage',
      'https://opencode.ai/inference/go/v1/usage',
    ])
  );
  for (const url of candidates) {
    try {
      const resp = await fetch(url, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      });
      if (!resp.ok) continue;
      const json = await resp.json();
      const d = json?.usage || json?.data?.usage || json?.data || json;
      if (d && (d.rolling || d.weekly || d.monthly)) {
        const items = [];
        if (d.rolling) {
          const used = Number(d.rolling.percent) || 0;
          items.push({
            id: 'oc-5h',
            label: '每 5 小时剩余额度',
            remainingPct: Math.max(0, Math.min(100, Math.round(100 - used))),
            usedPct: Math.round(used),
            resetText: formatCountdown(d.rolling.resetsAt),
            color: '#00f0ff',
          });
        }
        if (d.weekly) {
          const used = Number(d.weekly.percent) || 0;
          items.push({
            id: 'oc-week',
            label: '每周剩余额度',
            remainingPct: Math.max(0, Math.min(100, Math.round(100 - used))),
            usedPct: Math.round(used),
            resetText: formatCountdown(d.weekly.resetsAt),
            color: '#a855f7',
          });
        }
        if (d.monthly) {
          const used = Number(d.monthly.percent) || 0;
          items.push({
            id: 'oc-month',
            label: '每月剩余额度',
            remainingPct: Math.max(0, Math.min(100, Math.round(100 - used))),
            usedPct: Math.round(used),
            resetText: formatCountdown(d.monthly.resetsAt),
            color: '#10f5a0',
          });
        }
        return {
          hasQuota: true,
          planLabel: 'OpenCode GO',
          items,
          officialUrl: 'https://opencode.ai/zen',
        };
      }
    } catch (_) {}
  }
  return { hasQuota: true, error: '未能从 OpenCode GO 接口拉取到实时额度', officialUrl: 'https://opencode.ai/zen' };
}

async function computeQuotaSnapshot(agent, settings) {
  const engineType = agent?.engineType;
  if (engineType === 'antigravity') return await fetchAntigravityOfficialQuota(agent, settings);
  if (engineType === 'codex') return await fetchCodexOfficialQuota(settings);
  if (engineType === 'dshOpenCode') return await fetchOpenCodeGoOfficialQuota(agent);
  if (engineType === 'claudeCode') {
    return {
      hasQuota: true,
      planLabel: 'Claude Code',
      items: [],
      error: '请点击右上角直达 Claude 官网查看实时 5 小时 / 周额度',
      officialUrl: 'https://claude.ai/settings/usage',
    };
  }
  return { hasQuota: false };
}

function getLegacyFlutterStateFile() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'com.yijie', 'yijie_teaparty', 'yijie_teaparty_state.json');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 880,
    minWidth: 1060,
    minHeight: 680,
    frame: false,
    transparent: false,
    backgroundColor: '#060a16',
    hasShadow: true,
    roundedCorners: true,
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    title: '异界茶话会',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('render-process-gone', recoverProjectQueue);
  mainWindow.webContents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) recoverProjectQueue();
  });

  mainWindow.webContents.on('will-navigate', (ev, url) => {
    const devUrlCheck = process.env.VITE_DEV_SERVER_URL;
    const isAllowedLocal =
      url.startsWith('file://') ||
      url.startsWith('teaparty-local://') ||
      (devUrlCheck && url.startsWith(devUrlCheck));
    if (!isAllowedLocal) {
      ev.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('context-menu', (_ev, params) => {
    if (params.isEditable) {
      Menu.buildFromTemplate([
        { label: '撤销', role: 'undo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut', enabled: Boolean(params.selectionText) },
        { label: '复制', role: 'copy', enabled: Boolean(params.selectionText) },
        { label: '粘贴', role: 'paste' },
        { type: 'separator' },
        { label: '全选', role: 'selectAll' },
      ]).popup({ window: mainWindow });
    } else if (params.selectionText && params.selectionText.trim()) {
      Menu.buildFromTemplate([
        { label: '复制选中文字', role: 'copy' },
      ]).popup({ window: mainWindow });
    }
  });

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('win:maximized', true);
    }
  });
  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('win:maximized', false);
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.whenReady().then(() => {
  protocol.handle('teaparty-local', (req) => {
    try {
      const u = new URL(req.url);
      let filePath = decodeURIComponent(u.pathname || '');
      if (process.platform === 'win32') {
        filePath = filePath.replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\');
      }
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('File Not Found', { status: 404 });
      }
      const allowed = securityGuard.isAuthorizedPreviewFile(
        filePath,
        Array.from(authorizedPreviewRoots),
        Array.from(authorizedPreviewFiles)
      );
      if (!allowed) {
        return new Response('Forbidden: 仅允许预览已授权工作区内的文件', { status: 403 });
      }
      return net.fetch(pathToFileURL(securityGuard.resolveRealPathSafe(filePath)).toString());
    } catch (e) {
      return new Response(String(e?.message || 'Bad Request'), { status: 400 });
    }
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  cancelAllRunning();
  mcpManager.closeAll();
  if (process.platform !== 'darwin') app.quit();
});

function emitEvent(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:event', payload);
  }
}

function cancelAllRunning() {
  if (acpManager) {
    try {
      acpManager.cancelAll();
    } catch (_) {}
  }
  for (const child of activeChildren) {
    try {
      child.kill('SIGTERM');
    } catch (_) {}
  }
  activeChildren.clear();
  for (const ac of activeAbortControllers) {
    try {
      ac.abort();
    } catch (_) {}
  }
  activeAbortControllers.clear();
  for (const [, resolve] of pendingApprovals) {
    resolve(false);
  }
  pendingApprovals.clear();
  for (const [, resolve] of pendingUserQuestions) {
    try {
      resolve({ cancelled: true, answer: '' });
    } catch (_) {}
  }
  pendingUserQuestions.clear();
}

app.on('before-quit', () => {
  cancelAllRunning();
  if (acpManager) acpManager.shutdownAll();
  mcpManager.closeAll();
});

// ==================== 窗口与文件 IPC ====================
ipcMain.handle('win:minimize', () => mainWindow?.minimize());
ipcMain.handle('win:toggleMaximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.handle('win:isMaximized', () => Boolean(mainWindow?.isMaximized()));
ipcMain.handle('win:close', () => {
  cancelAllRunning();
  if (acpManager) acpManager.shutdownAll();
  mcpManager.closeAll();
  app.quit();
});

ipcMain.handle('state:load', async () => {
  try {
    const v2 = getDataFile();
    if (fs.existsSync(v2)) {
      const raw = JSON.parse(fs.readFileSync(v2, 'utf8'));
      const { data, migratedPlain } = decryptStateFromDisk(raw);
      syncAuthorizedRootsFromState(data);
      if (migratedPlain) {
        try {
          const tmp = v2 + '.tmp';
          fs.writeFileSync(tmp, JSON.stringify(encryptStateForDisk(data), null, 2), 'utf8');
          fs.renameSync(tmp, v2);
        } catch (_) {}
      }
      return data;
    }
    const legacy = getLegacyFlutterStateFile();
    if (fs.existsSync(legacy)) {
      const migrated = JSON.parse(fs.readFileSync(legacy, 'utf8'));
      const { data } = decryptStateFromDisk(migrated);
      syncAuthorizedRootsFromState(data);
      fs.writeFileSync(v2, JSON.stringify(encryptStateForDisk(data), null, 2), 'utf8');
      return data;
    }
  } catch (e) {
    console.error('load state failed:', e);
  }
  return null;
});

ipcMain.handle('state:save', async (_ev, data) => {
  try {
    syncAuthorizedRootsFromState(data);
    const v2 = getDataFile();
    const tmp = v2 + '.tmp';
    const secured = encryptStateForDisk(data);
    fs.writeFileSync(tmp, JSON.stringify(secured, null, 2), 'utf8');
    fs.renameSync(tmp, v2);
    return true;
  } catch (e) {
    console.error('save state failed:', e);
    return false;
  }
});

ipcMain.handle('queue:workspace', (_event, workspace) => worktreeManager.resolveProjectWorkspace(workspace));
ipcMain.handle('queue:update', async (_event, action, input) => {
  if (action === 'create') {
    const workspace = await worktreeManager.resolveProjectWorkspace(input?.workspace);
    if (!workspace) throw new Error('工作区目录不存在');
    input = { ...input, workspace: workspace.directory };
  }
  return getProjectQueue().update(action, input);
});

ipcMain.handle('dialog:pickDirectory', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
  });
  if (!res.canceled && res.filePaths[0]) {
    registerAuthorizedRoot(res.filePaths[0]);
    return res.filePaths[0];
  }
  return null;
});

ipcMain.handle('dialog:pickImages', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
  });
  if (!res.canceled) {
    for (const p of res.filePaths) registerAuthorizedFile(p);
    return res.filePaths;
  }
  return [];
});

ipcMain.handle('dialog:pickFiles', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('clipboard:grabImage', async () => {
  try {
    const img = clipboard.readImage();
    if (!img.isEmpty()) {
      const outDir = path.join(os.homedir(), '.yijie_teaparty', 'uploads');
      fs.mkdirSync(outDir, { recursive: true });
      const filePath = path.join(outDir, `clip_${Date.now()}.png`);
      fs.writeFileSync(filePath, img.toPNG());
      return [filePath];
    }
  } catch (_) {}
  return [];
});

function normalizeLocalTargetPath(target) {
  let clean = String(target || '').trim();
  if (/^file:\/\//i.test(clean)) {
    clean = clean.replace(/^file:\/\/(?:localhost)?/i, '');
  }
  try {
    clean = decodeURIComponent(clean);
  } catch (_) {}
  clean = clean.replace(/#[^#]*$/, '').replace(/(?<=[\\/][^\\/:]+):\d+(?::\d+)?$/, '');
  if (process.platform === 'win32') {
    clean = clean.replace(/^\/+([A-Za-z]:)/, '$1').replace(/\//g, '\\');
  }
  return clean;
}

ipcMain.handle('shell:openPath', async (_ev, target) => {
  if (!target) return;
  const raw = String(target).trim();
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    await shell.openExternal(raw);
    return;
  }
  const clean = normalizeLocalTargetPath(raw);
  if (fs.existsSync(clean)) {
    await shell.openPath(clean);
  }
});

ipcMain.handle('shell:reveal', async (_ev, target) => {
  if (!target) return;
  const clean = normalizeLocalTargetPath(target);
  if (fs.existsSync(clean)) {
    shell.showItemInFolder(clean);
    return;
  }
  // 文件不存在时逐级向上寻找最近的已存在父目录打开，避免“点击没反应”
  let cur = path.dirname(clean);
  for (let i = 0; i < 6; i++) {
    if (cur && fs.existsSync(cur)) {
      await shell.openPath(cur);
      return;
    }
    const next = path.dirname(cur);
    if (!next || next === cur) break;
    cur = next;
  }
});

ipcMain.handle('fs:readImageDataUrl', async (_ev, filePath) => {
  try {
    const clean = normalizeLocalTargetPath(filePath);
    if (!clean || !fs.existsSync(clean)) return null;
    const ext = path.extname(clean).toLowerCase();
    const mime =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : ext === '.gif'
            ? 'image/gif'
            : ext === '.svg'
              ? 'image/svg+xml'
              : 'image/png';
    const b64 = fs.readFileSync(clean).toString('base64');
    return `data:${mime};base64,${b64}`;
  } catch (_) {
    return null;
  }
});

ipcMain.handle('fs:readTextPreview', async (_ev, filePath) => {
  try {
    if (!filePath) return { error: '路径为空' };
    const clean = normalizeLocalTargetPath(filePath);
    if (!fs.existsSync(clean)) return { error: `文件不存在：${clean}` };
    const stat = fs.statSync(clean);
    if (stat.isDirectory()) return { error: '这是一个文件夹，请点击「打开目录」查看' };
    const maxBytes = 512 * 1024;
    const truncated = stat.size > maxBytes;
    const buf = Buffer.alloc(Math.min(stat.size, maxBytes));
    const fd = fs.openSync(clean, 'r');
    fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    return {
      content: buf.toString('utf8'),
      size: stat.size,
      truncated,
      ext: path.extname(clean).toLowerCase(),
    };
  } catch (e) {
    return { error: String(e?.message || e) };
  }
});

ipcMain.handle('fs:exportMarkdown', async (_ev, { defaultName, content }) => {
  try {
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `${defaultName || '茶话会纪要'}.md`,
      filters: [{ name: 'Markdown 文档', extensions: ['md'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.writeFileSync(res.filePath, String(content || ''), 'utf8');
    return { filePath: res.filePath };
  } catch (e) {
    return { error: String(e?.message || e) };
  }
});

ipcMain.handle('app:notify', (_ev, { title, body }) => {
  try {
    if (!mainWindow || mainWindow.isFocused()) return false;
    if (Notification.isSupported()) {
      const n = new Notification({
        title: String(title || '异界茶话会'),
        body: String(body || ''),
        icon: path.join(__dirname, '..', 'build', 'icon.ico'),
      });
      n.on('click', () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      });
      n.show();
      return true;
    }
  } catch (_) {}
  return false;
});

ipcMain.handle('api:fetchModels', async (_ev, { baseUrl, apiKey }) => {
  try {
    const base = String(baseUrl || '').trim().replace(/\/+$/, '');
    const url = base.endsWith('/models') ? base : `${base}/models`;
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${String(apiKey || '').trim()}` },
    });
    if (!resp.ok) return { error: `HTTP ${resp.status}` };
    const data = await resp.json();
    const arr = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
    const models = arr.map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean);
    return { models };
  } catch (e) {
    return { error: String(e) };
  }
});

const engineModelsCache = new Map();

ipcMain.handle('engine:fetchModels', async (_ev, { engineType, settings, baseUrl, apiKey, forceRefresh }) => {
  const cacheKey = `${engineType}:${baseUrl || ''}:${apiKey ? apiKey.slice(-6) : ''}`;
  const cached = engineModelsCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.ts < 120000) {
    return cached.result;
  }

  const saveCache = (result) => {
    if (result?.ok && result.models?.length) {
      engineModelsCache.set(cacheKey, { ts: Date.now(), result });
    }
    return result;
  };

  if (engineType === 'antigravity') {
    const defaultAgy = path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
    const agyExe =
      settings?.agyPath && fs.existsSync(settings.agyPath)
        ? settings.agyPath
        : fs.existsSync(defaultAgy)
          ? defaultAgy
          : 'agy';
    return await new Promise((resolve) => {
      execFile(agyExe, ['models'], { timeout: 15000, windowsHide: true }, (err, stdout, stderr) => {
        if (err && !stdout) {
          return resolve({ ok: false, models: [], error: '未检测到 Antigravity 登录状态，请先在设置中登录' });
        }
        const models = [];
        const seen = new Set();
        for (const rawLine of String(stdout || '').split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line || /^fetching/i.test(line)) continue;
          const parts = line.split('\t');
          const id = (parts[0] || '').trim();
          const label = (parts[1] || id).trim();
          if (!id || /\s/.test(id) || seen.has(id)) continue;
          seen.add(id);
          models.push({ id, label });
        }
        if (models.length) {
          return resolve(saveCache({ ok: true, models, source: 'Antigravity 官方账号' }));
        }
        resolve({
          ok: false,
          models: [],
          error: String(stderr || '').trim() || '未能获取到可用模型，请确认 Antigravity 账号已登录',
        });
      });
    });
  }

  if (engineType === 'codex') {
    const codexExe = settings?.codexPath || 'codex';
    return await new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      let child;
      try {
        child = spawn(codexExe, ['app-server'], { shell: process.platform === 'win32', windowsHide: true });
      } catch (_) {
        return finish({ ok: false, models: [], error: '未检测到 Codex CLI，请先在设置中安装并登录' });
      }
      const timer = setTimeout(() => {
        try { child.kill(); } catch (_) {}
        finish({ ok: false, models: [], error: '拉取 Codex 可用模型超时' });
      }, 10000);

      let buf = '';
      child.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.id === 1) {
              child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} }) + '\n');
              child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'model/list', params: {} }) + '\n');
            } else if (msg.id === 2) {
              clearTimeout(timer);
              try { child.kill(); } catch (_) {}
              const arr = Array.isArray(msg?.result?.data) ? msg.result.data : [];
              const models = arr
                .filter((x) => x && !x.hidden)
                .map((x) => ({
                  id: String(x.id || x.model || '').trim(),
                  label: String(x.displayName || x.id || x.model || '').trim(),
                  isDefault: Boolean(x.isDefault),
                }))
                .filter((x) => x.id);
              if (models.length) {
                return finish(saveCache({ ok: true, models, source: 'Codex 官方账号' }));
              }
              return finish({ ok: false, models: [], error: '当前 Codex 账号未返回可用模型，请确认已登录' });
            }
          } catch (_) {}
        }
      });
      child.on('error', () => {
        clearTimeout(timer);
        finish({ ok: false, models: [], error: '未检测到 Codex CLI' });
      });
      child.on('close', () => {
        clearTimeout(timer);
        finish({ ok: false, models: [], error: 'Codex 进程提前退出，请确认已登录' });
      });
      try {
        child.stdin.write(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { clientInfo: { name: 'yijie-teaparty', version: app.getVersion() } },
          }) + '\n'
        );
      } catch (_) {
        clearTimeout(timer);
        finish({ ok: false, models: [], error: '无法与 Codex 通信' });
      }
    });
  }

  if (engineType === 'claudeCode') {
    const claudeExe = settings?.claudePath || 'claude';
    const ver = await checkCmdVersion(claudeExe, ['--version']);
    if (!ver.installed) {
      return { ok: false, models: [], error: '未检测到 Claude Code CLI，请先在设置中安装并登录' };
    }
    const models = [
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6', isDefault: false },
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', isDefault: true },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', isDefault: false },
      { id: 'opus', label: 'Opus (最新别名)', isDefault: false },
      { id: 'sonnet', label: 'Sonnet (最新别名)', isDefault: false },
      { id: 'haiku', label: 'Haiku (最新别名)', isDefault: false },
    ];
    return saveCache({ ok: true, models, source: 'Claude Code CLI' });
  }

  if (engineType === 'dshOpenCode' || engineType === 'customApi') {
    const key = String(apiKey || '').trim();
    const base = String(baseUrl || (engineType === 'dshOpenCode' ? 'https://opencode.ai/zen/go/v1' : '')).trim().replace(/\/+$/, '');
    if (!base) return { ok: false, models: [], error: '请先填写接口地址' };
    if (!key) return { ok: false, models: [], error: '请先填写 API Key 以同步可用模型' };
    try {
      const url = base.endsWith('/models') ? base : `${base}/models`;
      const resp = await fetch(url, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      });
      if (!resp.ok) return { ok: false, models: [], error: `HTTP ${resp.status}` };
      const data = await resp.json();
      const arr = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      const models = arr
        .map((x) => {
          const id = typeof x === 'string' ? x : x?.id;
          return id ? { id: String(id), label: String(x?.name || id) } : null;
        })
        .filter(Boolean);
      if (models.length) {
        return saveCache({
          ok: true,
          models,
          source: engineType === 'dshOpenCode' ? 'OpenCode GO 账号' : 'API /models',
        });
      }
      return { ok: false, models: [], error: '接口未返回模型列表' };
    } catch (e) {
      return { ok: false, models: [], error: String(e?.message || e) };
    }
  }

  return { ok: false, models: [], error: '' };
});

ipcMain.handle('app:getVersion', () => app.getVersion());

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

ipcMain.handle('app:checkUpdate', async (_ev, repo) => {
  try {
    const targetRepo = String(repo || 'ccjk45415/yijie-teaparty').trim();
    const resp = await fetch(`https://api.github.com/repos/${targetRepo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Yijie-TeaParty-Client' },
    });
    if (!resp.ok) {
      return { hasUpdate: false, error: `HTTP ${resp.status}（尚未发布或仓库地址未配置）` };
    }
    const json = await resp.json();
    const latest = String(json.tag_name || json.name || '').replace(/^v/i, '');
    const current = app.getVersion();
    const hasUpdate = latest ? compareSemver(latest, current) > 0 : false;
    return {
      hasUpdate,
      latestVersion: latest || current,
      releaseUrl: json.html_url || `https://github.com/${targetRepo}/releases`,
      releaseNotes: String(json.body || '').slice(0, 600),
    };
  } catch (e) {
    return { hasUpdate: false, error: String(e?.message || e) };
  }
});

ipcMain.handle('agent:cancelAll', () => {
  cancelAllRunning();
  return true;
});

ipcMain.handle('agent:resolveApproval', (_ev, { id, approved }) => {
  const resolve = pendingApprovals.get(id);
  if (resolve) {
    pendingApprovals.delete(id);
    resolve(Boolean(approved));
  }
  return true;
});

ipcMain.handle('agent:resolveUserQuestion', (_ev, { id, answer, cancelled }) => {
  const resolve = pendingUserQuestions.get(id);
  if (resolve) {
    pendingUserQuestions.delete(id);
    resolve({ answer: String(answer || ''), cancelled: Boolean(cancelled) });
  }
  return true;
});

// ==================== MCP / 本地 Skills / DSH Profiles IPC ====================
ipcMain.handle('mcp:sync', async (_ev, servers) => {
  return await mcpManager.syncServers(Array.isArray(servers) ? servers : []);
});

ipcMain.handle('mcp:statuses', (_ev, servers) => {
  return mcpManager.getStatuses(Array.isArray(servers) ? servers : []);
});

ipcMain.handle('skills:scan', (_ev, dirs) => {
  return scanLocalSkills(dirs);
});

ipcMain.handle('dsh:listProfiles', () => {
  return listDshProfiles();
});

ipcMain.handle('agent:getQuota', async (_ev, { agent, settings }) => {
  return await computeQuotaSnapshot(agent, settings);
});

ipcMain.handle('acp:status', () => {
  return getAcpManager().getStatus();
});

ipcMain.handle('acp:reset', () => {
  if (acpManager) acpManager.shutdownAll();
  acpManager = null;
  return { ok: true };
});

ipcMain.handle('workspace:readMemory', (_ev, workspace) => {
  const filePath = getWorkspaceMemoryPath(workspace);
  if (!filePath) return { ok: false, content: '', filePath: '' };
  return { ok: true, content: readWorkspaceMemoryText(workspace), filePath };
});

ipcMain.handle('workspace:saveMemory', (_ev, { workspace, content }) => {
  try {
    const filePath = getWorkspaceMemoryPath(workspace);
    if (!filePath) return { ok: false, error: '当前群组尚未绑定有效的本地工作区目录' };
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, String(content || ''), 'utf8');
    return { ok: true, filePath };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
});

// ==================== Git Worktree 并发隔离、回滚与自动验收 IPC ====================
ipcMain.handle('worktree:inspect', async (_ev, workspace) => {
  return await worktreeManager.inspectGitWorkspace(workspace);
});

ipcMain.handle('worktree:createParallel', async (_ev, { workspace, agents }) => {
  return await worktreeManager.createParallelWorktrees(workspace, agents || []);
});

ipcMain.handle('worktree:finalizeAndMerge', async (_ev, { workspace, worktrees, opts }) => {
  return await worktreeManager.finalizeAndMergeWorktrees(workspace, worktrees || [], opts || {});
});

ipcMain.handle('worktree:cleanup', async (_ev, { workspace, worktrees }) => {
  return await worktreeManager.cleanupWorktrees(workspace, worktrees || []);
});

ipcMain.handle('worktree:preserveOrCleanup', async (_ev, { workspace, worktrees }) => {
  return await worktreeManager.preserveOrCleanupWorktrees(workspace, worktrees || []);
});

ipcMain.handle('worktree:checkpointWave', async (_ev, { workspace, label }) => {
  return await worktreeManager.checkpointWorkspaceWave(workspace, label);
});

ipcMain.handle('worktree:createSnapshot', async (_ev, { workspace, summary, opts }) => {
  return await worktreeManager.createRollbackSnapshot(workspace, summary || '', opts || {});
});

ipcMain.handle('worktree:listSnapshots', async (_ev, workspace) => {
  return await worktreeManager.listRollbackSnapshots(workspace);
});

ipcMain.handle('worktree:unpinSnapshot', async (_ev, { workspace, snapshotId }) => {
  return await worktreeManager.unpinRollbackSnapshot(workspace, snapshotId);
});

ipcMain.handle('worktree:getGitDiff', async (_ev, { workspace, baseSha }) => {
  return await worktreeManager.getWorkspaceGitDiff(workspace, baseSha || '');
});

ipcMain.handle('usage:getStats', async () => {
  return usageLedger.getUsageStatsSummary();
});

ipcMain.handle('dag:saveRunState', async (_ev, { workspace, state }) => {
  return worktreeManager.saveDagRunState(workspace, state);
});

ipcMain.handle('dag:loadRunState', async (_ev, workspace) => {
  return worktreeManager.loadDagRunState(workspace);
});

ipcMain.handle('dag:clearRunState', async (_ev, workspace) => {
  return worktreeManager.clearDagRunState(workspace);
});

ipcMain.handle('worktree:rollback', async (_ev, { workspace, snapshot }) => {
  return await worktreeManager.rollbackWorkspace(workspace, snapshot);
});

ipcMain.handle('worktree:loadLastSnapshot', async (_ev, workspace) => {
  return await worktreeManager.loadLastRollbackSnapshot(workspace);
});

ipcMain.handle('worktree:clearLastSnapshot', async (_ev, workspace) => {
  return worktreeManager.clearLastRollbackSnapshot(workspace);
});

ipcMain.handle('workspace:runVerify', async (_ev, { workspace, command, timeoutSec }) => {
  return await worktreeManager.runVerifyCommand(workspace, command, timeoutSec);
});

// ==================== 官方账号一键检测 / 安装 / 登录 IPC ====================
function checkCmdVersion(exe, args = ['--version']) {
  return new Promise((resolve) => {
    execFile(exe, args, { timeout: 6000, shell: process.platform === 'win32', windowsHide: true }, (err, stdout, stderr) => {
      if (err) return resolve({ installed: false, version: '' });
      const txt = String(stdout || stderr || '').trim().split(/\r?\n/)[0] || '';
      resolve({ installed: true, version: txt.slice(0, 60) });
    });
  });
}

ipcMain.handle('auth:checkEngines', async (_ev, settings) => {
  const defaultAgy = path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
  const agyExe =
    settings?.agyPath && fs.existsSync(settings.agyPath)
      ? settings.agyPath
      : fs.existsSync(defaultAgy)
        ? defaultAgy
        : 'agy';
  const codexExe = settings?.codexPath || 'codex';
  const claudeExe = settings?.claudePath || 'claude';
  const dshExe = settings?.dshPath || 'dsh';

  const [agyVer, codexVer, claudeVer, dshVer] = await Promise.all([
    checkCmdVersion(agyExe, ['--version']),
    checkCmdVersion(codexExe, ['--version']),
    checkCmdVersion(claudeExe, ['--version']),
    checkCmdVersion(dshExe, ['--version']),
  ]);

  // 检测登录态（纯本地状态文件存在性检测，不读取或暴露任何凭证内容）
  const agyLoggedIn =
    agyVer.installed &&
    (fs.existsSync(path.join(os.homedir(), '.gemini', 'antigravity')) ||
      fs.existsSync(path.join(os.homedir(), 'AppData', 'Roaming', 'Antigravity')) ||
      fs.existsSync(path.join(os.homedir(), '.config', 'agy')));

  const codexLoggedIn =
    codexVer.installed &&
    (fs.existsSync(path.join(os.homedir(), '.codex', 'auth.json')) ||
      fs.existsSync(path.join(os.homedir(), '.codex', 'config.toml')));

  const claudeLoggedIn =
    claudeVer.installed &&
    (fs.existsSync(path.join(os.homedir(), '.claude.json')) ||
      fs.existsSync(path.join(os.homedir(), '.claude', '.credentials.json')) ||
      fs.existsSync(path.join(os.homedir(), '.claude', 'settings.json')));

  return {
    antigravity: {
      installed: agyVer.installed,
      version: agyVer.version,
      loggedIn: agyLoggedIn,
    },
    codex: {
      installed: codexVer.installed,
      version: codexVer.version,
      loggedIn: codexLoggedIn,
    },
    claudeCode: {
      installed: claudeVer.installed,
      version: claudeVer.version,
      loggedIn: claudeLoggedIn,
    },
    dsh: {
      installed: dshVer.installed,
      version: dshVer.version,
      profilesCount: listDshProfiles().length,
    },
  };
});

ipcMain.handle('auth:installEngine', (_ev, engine) => {
  return new Promise((resolve) => {
    let cmd = '';
    if (engine === 'antigravity') {
      cmd = 'irm https://antigravity.google/cli/install.ps1 | iex';
    } else if (engine === 'codex') {
      cmd = 'npm install -g @openai/codex';
    } else if (engine === 'claudeCode') {
      cmd = 'npm install -g @anthropic-ai/claude-code';
    } else {
      return resolve({ ok: false, message: '暂不支持自动安装该引擎' });
    }
    execFile(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd],
      { timeout: 180000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, message: (stderr || stdout || err.message || '安装失败').slice(0, 500) });
        } else {
          resolve({ ok: true, message: '安装完成！请点击「登录官方账号」完成浏览器授权。' });
        }
      }
    );
  });
});

ipcMain.handle('auth:loginEngine', (_ev, { engine, settings }) => {
  try {
    const defaultAgy = path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
    const agyExe =
      settings?.agyPath && fs.existsSync(settings.agyPath)
        ? settings.agyPath
        : fs.existsSync(defaultAgy)
          ? defaultAgy
          : 'agy';
    const codexExe = settings?.codexPath || 'codex';
    const claudeExe = settings?.claudePath || 'claude';

    let psCmd = '';
    if (engine === 'antigravity') {
      psCmd = `Write-Host '正在启动 Antigravity 官方账号登录（将自动打开浏览器）...' -ForegroundColor Cyan; & "${agyExe}"; Write-Host '授权完成后可关闭此窗口，回到《异界茶话会》点击刷新状态即可。' -ForegroundColor Green`;
    } else if (engine === 'codex') {
      psCmd = `Write-Host '正在启动 ChatGPT / Codex 官方账号登录（将自动打开浏览器）...' -ForegroundColor Green; & "${codexExe}" login; Write-Host '授权完成后可关闭此窗口，回到《异界茶话会》点击刷新状态即可。' -ForegroundColor Cyan`;
    } else if (engine === 'claudeCode') {
      psCmd = `Write-Host '正在启动 Claude Code 官方账号登录（将自动打开浏览器授权 Claude Pro/Max）...' -ForegroundColor Magenta; & "${claudeExe}"; Write-Host '授权完成后可关闭此窗口，回到《异界茶话会》点击刷新状态即可。' -ForegroundColor Green`;
    } else {
      return { ok: false, message: '未知引擎' };
    }

    spawn('powershell', ['-NoProfile', '-NoExit', '-Command', psCmd], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    }).unref();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: String(e?.message || e) };
  }
});

// ==================== 技能工具定义与执行 ====================
function isImagePath(fp) {
  const ext = path.extname(String(fp || '')).toLowerCase();
  return ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'].includes(ext);
}

function buildOpenAiTools(skills = {}) {
  const tools = [
    {
      type: 'function',
      function: {
        name: 'ask_user',
        description:
          '当你在执行任务途中遇到需要用户拍板决策、补充缺失信息（如方案二选一、手机断开了请重连、测试账号、是否重启线上服务）时调用此工具。系统会原地暂停并向用户弹出提问卡片，等待用户回答后立刻把答案返回给你继续执行。',
        parameters: {
          type: 'object',
          properties: {
            question: { type: 'string', description: '向用户提出的具体清晰的问题' },
            options: {
              type: 'array',
              items: { type: 'string' },
              description: '可选的快捷选项列表（最多 5 个，用户也可自行输入其他回答）',
            },
            placeholder: { type: 'string', description: '自由输入框的占位提示文字（可选）' },
          },
          required: ['question'],
        },
      },
    },
  ];
  if (skills.fileSystem !== false) {
    tools.push(
      {
        type: 'function',
        function: {
          name: 'fs_list_dir',
          description: '列出指定目录下的文件与子目录',
          parameters: {
            type: 'object',
            properties: { path: { type: 'string', description: '目录路径，留空则为工作区根目录' } },
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'fs_read_file',
          description: '读取本地文本文件内容',
          parameters: {
            type: 'object',
            properties: { path: { type: 'string', description: '文件路径' } },
            required: ['path'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'fs_view_image',
          description:
            '以多模态视觉方式直接查看本地图片、ADB 手机游戏截图或桌面截图（支持 PNG/JPG/WEBP/GIF/BMP）。当你截了手机屏幕或需要识别按钮坐标、界面布局与报错画面时，请调用此工具看图。',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string', description: '本地图片路径' },
              focus: { type: 'string', description: '你想重点观察的画面目标（可选，例如：查找开始按钮坐标）' },
            },
            required: ['path'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'fs_write_file',
          description: '创建或覆盖写入本地文本文件',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string', description: '文件路径' },
              content: { type: 'string', description: '完整文件内容' },
            },
            required: ['path', 'content'],
          },
        },
      }
    );
  }
  if (skills.terminal !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'run_shell_command',
        description: '在工作区执行 Windows PowerShell 命令',
        parameters: {
          type: 'object',
          properties: { command: { type: 'string', description: 'PowerShell 命令' } },
          required: ['command'],
        },
      },
    });
  }
  if (skills.browser !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'browser_open',
        description: '在系统默认浏览器打开网址',
        parameters: {
          type: 'object',
          properties: { url: { type: 'string' } },
          required: ['url'],
        },
      },
    });
  }
  if (skills.adb !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'adb_command',
        description: '通过 ADB 控制安卓设备',
        parameters: {
          type: 'object',
          properties: { args: { type: 'string', description: '例如 devices 或 shell getprop ro.product.model' } },
          required: ['args'],
        },
      },
    });
  }
  if (skills.codeSearch !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'fs_grep_search',
        description: '在工作区中按关键词快速搜索代码与文本内容，返回匹配的文件路径和行号',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '要搜索的关键词或正则' },
            subdir: { type: 'string', description: '可选子目录' },
          },
          required: ['query'],
        },
      },
    });
  }
  if (skills.webFetch !== false) {
    tools.push(
      {
        type: 'function',
        function: {
          name: 'web_search',
          description: '实时联网搜索互联网最新信息、新闻、资料与技术文档，返回搜索结果标题、摘要与链接',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: '搜索关键词' },
            },
            required: ['query'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'web_fetch',
          description: '抓取指定网页的纯文本内容（可用于阅读 web_search 返回的链接正文）',
          parameters: {
            type: 'object',
            properties: { url: { type: 'string', description: '完整 http/https 网址' } },
            required: ['url'],
          },
        },
      }
    );
  }
  if (skills.gitTools !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'git_status_diff',
        description: '查看工作区的 Git 状态、分支、最近提交或代码 Diff',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['status', 'diff', 'log'], description: 'status / diff / log' },
          },
          required: ['action'],
        },
      },
    });
  }
  if (skills.systemClipboard !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'system_clipboard_tool',
        description: '读取本机系统硬件/时间信息，或读取/写入剪贴板文本',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['system_info', 'read_clipboard', 'write_clipboard'] },
            text: { type: 'string', description: '当 action=write_clipboard 时要写入的文本' },
          },
          required: ['action'],
        },
      },
    });
  }
  if (skills.localSkills !== false) {
    tools.push({
      type: 'function',
      function: {
        name: 'read_local_skill',
        description: '读取已挂载的本地 SKILL.md 技能完整使用说明（传入技能名称或文件路径）',
        parameters: {
          type: 'object',
          properties: {
            skill: { type: 'string', description: '技能名称（如 brainstorming）或完整 SKILL.md 路径' },
          },
          required: ['skill'],
        },
      },
    });
  }
  if (skills.mcpPlugins !== false) {
    tools.push(...mcpManager.getOpenAiTools());
  }
  return tools;
}

function isSystemSensitivePath(targetPath) {
  return securityGuard.isSystemSensitivePath(targetPath);
}

function resolveWorkspacePath(raw, workspace, opts = {}) {
  return securityGuard.resolveWorkspacePath(raw, workspace, opts);
}

function getWorkspaceMemoryPath(workspace) {
  if (!workspace || !fs.existsSync(workspace)) return null;
  return path.join(path.resolve(workspace), '.yijie', 'MEMORY.md');
}

function readWorkspaceMemoryText(workspace) {
  try {
    const p = getWorkspaceMemoryPath(workspace);
    if (p && fs.existsSync(p)) {
      return fs.readFileSync(p, 'utf8').trim().slice(0, 8000);
    }
  } catch (_) {}
  return '';
}

function isWriteTool(name) {
  if (mcpManager.isMcpTool(name)) {
    const meta = mcpManager.getToolMeta(name);
    const orig = String(meta?.originalName || '').toLowerCase();
    if (/^(get|list|read|search|query|fetch|find|describe|inspect|show|check)[_-]?/.test(orig)) {
      return false;
    }
    return true;
  }
  return ![
    'fs_list_dir',
    'fs_read_file',
    'fs_view_image',
    'ask_user',
    'fs_grep_search',
    'web_search',
    'web_fetch',
    'git_status_diff',
    'system_clipboard_tool',
    'read_local_skill',
  ].includes(name);
}

function summarizeTool(name, args = {}) {
  if (mcpManager.isMcpTool(name)) {
    const meta = mcpManager.getToolMeta(name);
    return `MCP 插件 [${meta?.serverName || 'MCP'}]：${meta?.originalName || name}`;
  }
  switch (name) {
    case 'read_local_skill':
      return `读取本地技能：${args.skill || ''}`;
    case 'fs_list_dir':
      return `浏览目录：${args.path || '(工作区)'}`;
    case 'fs_read_file':
      return `读取文件：${args.path}`;
    case 'fs_write_file':
      return `写入文件：${args.path}`;
    case 'fs_grep_search':
      return `搜索代码：${args.query}`;
    case 'web_search':
      return `联网搜索：${args.query}`;
    case 'web_fetch':
      return `抓取网页：${args.url}`;
    case 'git_status_diff':
      return `Git ${args.action || 'status'}`;
    case 'system_clipboard_tool':
      return `系统/剪贴板：${args.action}`;
    case 'run_shell_command':
      return `执行命令：${args.command}`;
    case 'browser_open':
      return `打开网页：${args.url}`;
    case 'adb_command':
      return `ADB：adb ${args.args}`;
    default:
      return `调用技能：${name}`;
  }
}

function executeLocalTool(name, args, workspace, settings) {
  return new Promise((resolve) => {
    try {
      if (mcpManager.isMcpTool(name)) {
        mcpManager.executeTool(name, args).then(resolve).catch((e) => resolve(`MCP 执行异常：${e.message || e}`));
        return;
      }
      if (name === 'read_local_skill') {
        const query = String(args.skill || '').trim();
        if (!query) return resolve('错误：请提供技能名称或路径');
        const all = scanLocalSkills(settings?.skillDirs || DEFAULT_SKILL_DIRS);
        const disabled = new Set(settings?.disabledSkillIds || []);
        const hit = all.find(
          (s) =>
            !disabled.has(s.id) &&
            (s.name.toLowerCase() === query.toLowerCase() ||
              path.resolve(s.filePath).toLowerCase() === path.resolve(query).toLowerCase() ||
              s.name.toLowerCase().includes(query.toLowerCase()))
        );
        if (!hit) return resolve(`安全沙盒提示：未在已挂载的白名单技能目录中找到「${query}」`);
        return resolve(`# 本地技能：${hit.name}\n路径：${hit.filePath}\n\n${fs.readFileSync(hit.filePath, 'utf8').slice(0, 16000)}`);
      }
      if (name === 'fs_list_dir') {
        const target = resolveWorkspacePath(args.path, workspace, {
          allowCrossWorkspace: Boolean(settings?.allowCrossWorkspaceAccess),
        });
        if (!fs.existsSync(target)) return resolve(`错误：目录不存在 (${target})`);
        const entries = fs.readdirSync(target, { withFileTypes: true }).slice(0, 120);
        const lines = entries.map((e) => `${e.isDirectory() ? '[DIR] ' : '[FILE]'} ${e.name}`).sort();
        return resolve(`目录 ${target} (${lines.length} 项):\n${lines.join('\n')}`);
      }
      if (name === 'fs_read_file') {
        const target = resolveWorkspacePath(args.path, workspace, {
          allowCrossWorkspace: Boolean(settings?.allowCrossWorkspaceAccess),
        });
        if (!fs.existsSync(target)) return resolve(`错误：文件不存在 (${target})`);
        const text = fs.readFileSync(target, 'utf8');
        return resolve(text.length > 16000 ? `${text.slice(0, 16000)}\n...[已截断]` : text);
      }
      if (name === 'fs_write_file') {
        const target = resolveWorkspacePath(args.path, workspace, {
          forWrite: true,
          allowCrossWorkspace: Boolean(settings?.allowCrossWorkspaceAccess),
        });
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, String(args.content ?? ''), 'utf8');
        return resolve(`已成功写入文件：${target}`);
      }
      if (name === 'browser_open') {
        shell.openExternal(String(args.url || ''));
        return resolve(`已在浏览器打开：${args.url}`);
      }
      if (name === 'run_shell_command') {
        const wd = workspace && fs.existsSync(workspace) ? workspace : process.cwd();
        execFile(
          'powershell',
          ['-NoProfile', '-Command', String(args.command || '')],
          { cwd: wd, timeout: 60000, maxBuffer: 4 * 1024 * 1024 },
          (err, stdout, stderr) => {
            const out = [stdout?.trim(), stderr?.trim() ? `[STDERR]\n${stderr.trim()}` : ''].filter(Boolean).join('\n');
            resolve(`退出码: ${err ? err.code || 1 : 0}\n${(out || '(无输出)').slice(0, 8000)}`);
          }
        );
        return;
      }
      if (name === 'adb_command') {
        const adbExe = settings?.adbPath || 'adb';
        execFile(
          'powershell',
          ['-NoProfile', '-Command', `& "${adbExe}" ${args.args || 'devices'}`],
          { timeout: 30000 },
          (err, stdout, stderr) => {
            resolve(`ADB 退出码: ${err ? err.code || 1 : 0}\n${(stdout || '') + (stderr || '')}`);
          }
        );
        return;
      }
      if (name === 'fs_grep_search') {
        const root = resolveWorkspacePath(args.subdir || '', workspace);
        const query = String(args.query || '');
        if (!query || !fs.existsSync(root)) return resolve('错误：搜索词为空或目录不存在');
        const hits = [];
        const walk = (dir, depth = 0) => {
          if (depth > 4 || hits.length >= 60) return;
          let items = [];
          try {
            items = fs.readdirSync(dir, { withFileTypes: true });
          } catch (_) {
            return;
          }
          for (const it of items) {
            if (hits.length >= 60) break;
            if (['node_modules', '.git', 'dist', 'build', 'release'].includes(it.name)) continue;
            const full = path.join(dir, it.name);
            if (it.isDirectory()) {
              walk(full, depth + 1);
            } else {
              try {
                const st = fs.statSync(full);
                if (st.size > 512 * 1024) continue;
                const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
                for (let i = 0; i < lines.length && hits.length < 60; i++) {
                  if (lines[i].toLowerCase().includes(query.toLowerCase())) {
                    hits.push(`${full}:${i + 1}: ${lines[i].trim().slice(0, 140)}`);
                  }
                }
              } catch (_) {}
            }
          }
        };
        walk(root);
        return resolve(hits.length ? `找到 ${hits.length} 处匹配：\n${hits.join('\n')}` : '未找到匹配内容。');
      }
      if (name === 'web_search') {
        const q = String(args.query || '').trim();
        if (!q) return resolve('错误：搜索关键词为空');
        const ua =
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
        const parseBing = (html) => {
          const results = [];
          const blockRe = /<li class="b_algo"[\s\S]*?<\/li>/gi;
          for (const m of html.matchAll(blockRe)) {
            if (results.length >= 8) break;
            const block = m[0];
            const linkMatch = block.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
            if (!linkMatch) continue;
            const url = linkMatch[1].replace(/&amp;/g, '&');
            const title = linkMatch[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
            const descMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
            const desc = descMatch ? descMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
            if (title) {
              results.push(`${results.length + 1}. ${title}\n   链接: ${url}${desc ? `\n   摘要: ${desc}` : ''}`);
            }
          }
          return results;
        };
        const parseDdg = (html) => {
          const results = [];
          const linkRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
          const snipRe = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
          const links = [...html.matchAll(linkRe)];
          const snips = [...html.matchAll(snipRe)];
          for (let i = 0; i < Math.min(links.length, 8); i++) {
            const url = links[i][1].replace(/&amp;/g, '&');
            const title = links[i][2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
            const desc = snips[i] ? snips[i][1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
            if (title) {
              results.push(`${results.length + 1}. ${title}\n   链接: ${url}${desc ? `\n   摘要: ${desc}` : ''}`);
            }
          }
          return results;
        };

        (async () => {
          try {
            const bingUrl = `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=zh-CN`;
            const r1 = await fetch(bingUrl, { headers: { 'User-Agent': ua, 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' } });
            const h1 = await r1.text();
            let results = parseBing(h1);
            if (!results.length) {
              const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
              const r2 = await fetch(ddgUrl, { headers: { 'User-Agent': ua, 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' } });
              const h2 = await r2.text();
              results = parseDdg(h2);
            }
            if (results.length) {
              resolve(`联网搜索「${q}」结果（当前时间 ${new Date().toLocaleString('zh-CN')}）：\n\n${results.join('\n\n')}`);
            } else {
              resolve(`未解析到「${q}」的搜索条目，可换个关键词或直接 web_fetch 目标网页。`);
            }
          } catch (e) {
            resolve(`联网搜索失败：${e.message || e}`);
          }
        })();
        return;
      }
      if (name === 'web_fetch') {
        const url = String(args.url || '').trim();
        fetch(url, { headers: { 'User-Agent': 'Yijie-TeaParty-Agent/2.1' } })
          .then((r) => r.text())
          .then((html) => {
            const plain = html
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            resolve(plain.slice(0, 8000) || '(页面无文本内容)');
          })
          .catch((e) => resolve(`抓取网页失败：${e.message || e}`));
        return;
      }
      if (name === 'git_status_diff') {
        const wd = workspace && fs.existsSync(workspace) ? workspace : process.cwd();
        const act = args.action || 'status';
        const gitArgs = act === 'diff' ? ['diff', '--stat'] : act === 'log' ? ['log', '-n', '10', '--oneline'] : ['status', '-sb'];
        execFile('git', gitArgs, { cwd: wd, timeout: 15000 }, (err, stdout, stderr) => {
          resolve((stdout || stderr || (err ? err.message : '(无输出)')).slice(0, 8000));
        });
        return;
      }
      if (name === 'system_clipboard_tool') {
        const act = args.action || 'system_info';
        if (act === 'read_clipboard') {
          return resolve(`剪贴板文本：\n${clipboard.readText() || '(空)'}`);
        }
        if (act === 'write_clipboard') {
          clipboard.writeText(String(args.text || ''));
          return resolve('已写入剪贴板。');
        }
        return resolve(
          `操作系统: ${os.platform()} ${os.release()} (${os.arch()})\n` +
            `CPU: ${os.cpus()[0]?.model || 'Unknown'} (${os.cpus().length} 核)\n` +
            `内存: ${Math.round(os.freemem() / 1024 / 1024 / 1024)}GB 可用 / ${Math.round(os.totalmem() / 1024 / 1024 / 1024)}GB 总计\n` +
            `当前时间: ${new Date().toLocaleString()}`
        );
      }
      resolve(`未知技能：${name}`);
    } catch (e) {
      resolve(`技能执行异常：${e.message || e}`);
    }
  });
}

// ==================== 身份与上下文组装 ====================
function buildIdentityHeader(agent, group, groupMembers, settings) {
  const userName = settings?.userName || '用户';
  const others = (groupMembers || [])
    .filter((m) => m.id !== agent.id)
    .map((m) => `${m.name}（${m.roleTitle}）`)
    .join('、');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });
  return (
    `【重要身份锚定】你在本群的唯一名字是「${agent.name}」（角色：${agent.roleTitle}）。\n` +
    `无论下方旧人设里写过什么默认代号，现在「${agent.name}」就是你自己！群里任何人提到「${agent.name}」或 @${agent.name} 都是在说你自己，请用第一人称「我」自然回应，绝不要把自己当成别人。\n` +
    `【本群成员】人类用户：${userName}（请直接称呼对方为「${userName}」或「你」）；你的 AI 队友：${others || '无'}。\n` +
    `【群聊名称】${group.name}（模式：${group.collaborationMode}）\n` +
    `【当前本地实时时间】${nowStr}${tz ? ` (${tz})` : ''}\n` +
    `${group.memorySummary ? `【本群早期对话压缩记忆摘要】\n${group.memorySummary}\n` : ''}` +
    `【命名规范】编写程序、起项目名/游戏名/文件名时，请严格贴合用户需求本身的主题与常规命名，切勿把聊天软件名或角色头衔里的词汇混入项目或代码中。`
  );
}

function buildMountedSkillsPrompt(agent, settings) {
  if (agent?.skills?.localSkills === false) return '';
  const all = scanLocalSkills(settings?.skillDirs || DEFAULT_SKILL_DIRS);
  const disabled = new Set(settings?.disabledSkillIds || []);
  const active = all.filter((s) => !disabled.has(s.id)).slice(0, 40);
  if (!active.length) return '';
  const list = active.map((s) => `- ${s.name}: ${s.description} (${s.filePath})`).join('\n');
  return `\n【已挂载本地 SKILL.md 技能包（共 ${active.length} 项，需要时可调用 read_local_skill 或读取对应路径）】\n${list}`;
}

function composeContextPrompt(agent, group, groupMembers, history, extraDirective, settings) {
  const recent = (history || []).slice(-24);
  const lines = [buildIdentityHeader(agent, group, groupMembers, settings)];
  if (group.workspacePath) {
    lines.push(`【绑定工作区】${group.workspacePath}`);
    const projectMem = readWorkspaceMemoryText(group.workspacePath);
    if (projectMem) {
      lines.push(`【工作区持久化项目记忆 (.yijie/MEMORY.md)】\n${projectMem}`);
    }
  }
  if (agent.systemPrompt) lines.push(`【人设与风格补充】${agent.systemPrompt}`);
  const skillsHint = buildMountedSkillsPrompt(agent, settings);
  if (skillsHint) lines.push(skillsHint);
  if (extraDirective) lines.push(`【本轮指令】${extraDirective}`);
  lines.push('\n--- 近期群聊记录 ---');
  for (const m of recent) {
    if (m.senderType === 'system') continue;
    const tag =
      m.senderType === 'user'
        ? `${settings?.userName || '用户'}(人类)`
        : m.senderId === agent.id
          ? `${agent.name}(你自己)`
          : m.senderName;
    const att =
      Array.isArray(m.attachmentPaths) && m.attachmentPaths.length
        ? `\n  [附带本地文件: ${m.attachmentPaths.join(' , ')}]`
        : '';
    lines.push(`[${tag}]: ${m.content}${att}`);
  }
  lines.push('--- 记录结束 ---');
  const lastMsg = recent.filter((m) => m.senderType !== 'system').slice(-1)[0];
  if (lastMsg) {
    const lastWho = lastMsg.senderType === 'user' ? settings?.userName || '用户' : lastMsg.senderName;
    lines.push(`\n【最新一条消息（来自 ${lastWho}）】${lastMsg.content}`);
    lines.push(`请以「${agent.name}」自己的第一人称身份，优先直接针对上面这条最新消息，使用简体中文回复群聊。`);
  } else {
    lines.push(`\n请以「${agent.name}」自己的第一人称身份，使用简体中文直接回复群聊。`);
  }
  return lines.join('\n');
}

function effortFromStrength(s) {
  switch (s) {
    case 'minimal':
      return 'low';
    case 'low':
      return 'low';
    case 'medium':
      return 'medium';
    case 'high':
      return 'high';
    case 'max':
      return 'xhigh';
    default:
      return 'medium';
  }
}

function normalizeAgyModel(raw, strength) {
  const m = String(raw || '').trim();
  const eff = effortFromStrength(strength);
  if (['gemini-4-neon', 'gemini-3-pro', 'gemini-3.1-pro', 'gemini-2.5-pro'].includes(m)) {
    return `gemini-4-neon-${eff}`;
  }
  if (['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].includes(m)) {
    return `gemini-3.8-flash-${eff === 'xhigh' ? 'high' : eff}`;
  }
  if (m.startsWith('claude-opus') && !/(low|medium|high)$/.test(m)) {
    return `claude-opus-5-5-${eff === 'xhigh' ? 'high' : eff}`;
  }
  if (m.startsWith('claude-sonnet') && !/(low|medium|high)$/.test(m)) {
    return `claude-sonnet-5-5-${eff === 'xhigh' ? 'high' : eff}`;
  }
  if (m === 'gpt-oss-120b') return 'gpt-oss-120b-medium';
  return m || 'gemini-4-neon-medium';
}

function applyGoldfishContext(history, agentId) {
  const nonSys = (history || []).filter((m) => m && m.senderType !== 'system');
  const lastUser = [...nonSys].reverse().find((m) => m.senderType === 'user');
  const lastDeliverable = [...nonSys]
    .reverse()
    .find((m) => m.senderType === 'agent' && m.senderId !== agentId && String(m.content || '').trim().length > 0);
  const filtered = [];
  if (lastUser) filtered.push(lastUser);
  if (lastDeliverable && lastDeliverable.id !== lastUser?.id) filtered.push(lastDeliverable);
  return filtered.length ? filtered : nonSys.slice(-2);
}

// ==================== 三大引擎统一执行入口 ====================
ipcMain.handle('agent:runTurn', async (_ev, payload) => {
  const { turnId, agent, group, groupMembers, history, extraDirective, settings, goldfishReview } = payload;
  const engine = agent.engineType;
  const effectiveHistory = goldfishReview ? applyGoldfishContext(history, agent.id) : history;
  const effectiveDirective = goldfishReview
    ? `${extraDirective || ''}\n【🐠 金鱼独立审稿模式已开启】系统已刻意屏蔽此前全部群聊讨论历史，以杜绝思维惯性与回声室盲区！你现在只看到「用户的原始需求」与「队友提交的最终交付物」。请保持彻底独立、客观、严苛的审稿视角，按 P0/P1/P2 指出逻辑漏洞、边界 Bug、安全隐患或设计缺陷，并给出明确结论（通过 / 建议微调 / 需返工）。`
    : extraDirective;

  try {
    let out = '';
    const useAcp = (settings?.engineTransportMode || 'acp') === 'acp';
    if (engine === 'antigravity') {
      if (useAcp) {
        const res = await getAcpManager().runAntigravityAcp({
          turnId,
          agent,
          group,
          groupMembers,
          history: effectiveHistory,
          extraDirective: effectiveDirective,
          settings,
          goldfishReview: Boolean(goldfishReview),
        });
        if (!res.fallback) {
          out = res.text || '';
        } else {
          emitEvent({ turnId, type: 'status', text: 'ACP 通道不可用，已自动切换至传统 CLI 继续执行...' });
          out = await runAntigravityCli(turnId, agent, group, groupMembers, effectiveHistory, effectiveDirective, settings);
        }
      } else {
        out = await runAntigravityCli(turnId, agent, group, groupMembers, effectiveHistory, effectiveDirective, settings);
      }
    } else if (engine === 'codex') {
      if (useAcp) {
        const res = await getAcpManager().runCodexAppServer({
          turnId,
          agent,
          group,
          groupMembers,
          history: effectiveHistory,
          extraDirective: effectiveDirective,
          settings,
          goldfishReview: Boolean(goldfishReview),
        });
        if (!res.fallback) {
          out = res.text || '';
        } else {
          emitEvent({ turnId, type: 'status', text: 'Codex 常驻通道不可用，已自动切换至传统 CLI 继续执行...' });
          out = await runCodexCli(turnId, agent, group, groupMembers, effectiveHistory, effectiveDirective, settings);
        }
      } else {
        out = await runCodexCli(turnId, agent, group, groupMembers, effectiveHistory, effectiveDirective, settings);
      }
    } else if (engine === 'claudeCode') {
      out = await runClaudeCodeCli(turnId, agent, group, groupMembers, effectiveHistory, effectiveDirective, settings);
    } else if (engine === 'dshOpenCode' || engine === 'customApi') {
      out = await runOpenAiCompatible(turnId, agent, group, groupMembers, effectiveHistory, effectiveDirective, settings);
    } else if (engine === 'dshCli') {
      out = await runDshCli(turnId, agent, group, groupMembers, effectiveHistory, effectiveDirective, settings);
    } else {
      emitEvent({ turnId, type: 'error', message: `未知引擎类型: ${engine}` });
      return '';
    }
    const approxTokens = Math.max(100, Math.round((String(out || '').length || 120) * 1.3));
    recordUsageEvent(engine, agent.id, agent.modelName, Math.round(approxTokens * 0.6), approxTokens);
    return out;
  } catch (e) {
    emitEvent({ turnId, type: 'error', message: String(e?.message || e) });
    return '';
  } finally {
    emitEvent({ turnId, type: 'done' });
  }
});

function summarizeAgyTool(toolName, params = {}) {
  const n = String(toolName || 'tool');
  const p = params && typeof params === 'object' ? params : {};
  switch (n) {
    case 'search_web':
      return `联网搜索：${p.query || p.Query || ''}`;
    case 'read_url_content':
      return `抓取网页：${p.Url || p.url || ''}`;
    case 'read_file':
    case 'view_file':
      return `读取文件：${p.Path || p.AbsolutePath || p.path || ''}`;
    case 'list_dir':
      return `浏览目录：${p.DirectoryPath || p.path || ''}`;
    case 'find_by_name':
      return `查找文件：${p.Pattern || p.SearchDirectory || ''}`;
    case 'grep_search':
      return `搜索代码：${p.Query || p.query || ''}`;
    case 'run_command':
      return `执行命令：${p.CommandLine || p.command || ''}`;
    case 'write_to_file':
    case 'write_file':
    case 'replace_file_content':
    case 'multi_replace_file_content':
    case 'edit_file':
      return `编辑文件：${p.TargetFile || p.Path || p.path || ''}`;
    case 'call_mcp_tool':
      return `MCP 插件 [${p.ServerName || 'MCP'}]：${p.ToolName || ''}`;
    case 'browser_subagent':
    case 'open_browser_url':
      return `浏览器操作：${p.Url || p.TaskName || p.url || n}`;
    default:
      return `Antigravity 技能：${n}`;
  }
}

// 1. Antigravity CLI (官方会员免 Key)
function runAntigravityCli(turnId, agent, group, groupMembers, history, extraDirective, settings, retryCount = 0) {
  return new Promise((resolve) => {
    emitEvent({
      turnId,
      type: 'status',
      text: retryCount === 0 ? '正在连接 Antigravity 官方会员 (agy)...' : '只读模式已拦截命令工具，正在切换纯回答模式重试...',
    });
    const isReadOnlyMode = group.collaborationMode === 'normalChat' || agent.permissionPolicy === 'readOnly';
    const agyDirective = isReadOnlyMode
      ? `${extraDirective || ''}\n【系统执行约束】当前为只读/普通聊天模式，严禁调用 run_command / write_to_file / replace_file_content 等需要终端或写权限的工具（在无头模式下会被系统拒绝导致无回复）；只可调用 read_file / list_dir / search_web / read_url_content 等只读与联网工具，然后直接用简体中文回复。${retryCount > 0 ? '刚才你尝试调用了被禁用的命令工具导致中断，请这次绝对不要再调用任何命令工具，直接用文字回答用户问题！' : ''}`
      : extraDirective;
    const prompt = composeContextPrompt(agent, group, groupMembers, history, agyDirective, settings);
    const defaultAgy = path.join(os.homedir(), 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
    const agyExe =
      settings?.agyPath && fs.existsSync(settings.agyPath)
        ? settings.agyPath
        : fs.existsSync(defaultAgy)
          ? defaultAgy
          : 'agy';
    const modelId = normalizeAgyModel(agent.modelName, agent.thinkingStrength);
    const eff = effortFromStrength(agent.thinkingStrength);

    const lastUser = [...(history || [])].reverse().find((m) => m.senderType === 'user');
    const attachDirs = [
      ...new Set(
        (lastUser?.attachmentPaths || [])
          .filter((fp) => fs.existsSync(fp))
          .map((fp) => path.dirname(fp))
      ),
    ];
    const skillAccessDirs =
      agent.skills?.localSkills !== false
        ? (settings?.skillDirs || DEFAULT_SKILL_DIRS).map(expandHome).filter((d) => d && fs.existsSync(d))
        : [];

    const args = [
      '--output-format',
      'stream-json',
      '--model',
      modelId,
      '--effort',
      eff,
    ];
    const allowedDirs = new Set();
    if (group.workspacePath && fs.existsSync(group.workspacePath)) {
      allowedDirs.add(group.workspacePath);
    }
    for (const d of attachDirs) allowedDirs.add(d);
    for (const d of skillAccessDirs) allowedDirs.add(d);
    for (const d of allowedDirs) args.push('--add-dir', d);

    if (isReadOnlyMode) {
      args.push('--mode', 'plan');
    } else {
      // agy --print 为非交互式无头模式，无法弹窗审批；工作群非只读时放行工具避免被 headless 自动拒绝对话中断
      args.push('--dangerously-skip-permissions');
    }
    args.push('--print', prompt);

    const child = spawn(agyExe, args, {
      cwd: group.workspacePath && fs.existsSync(group.workspacePath) ? group.workspacePath : undefined,
      windowsHide: true,
    });
    activeChildren.add(child);

    let fullText = '';
    let gotDelta = false;
    let hadError = false;
    let buf = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (!t) continue;
        try {
          const obj = JSON.parse(t);
          if (obj.event === 'step_update' && obj.step_update) {
            const su = obj.step_update;
            const td = su.thought_delta || su.thinking_delta || '';
            if (td) emitEvent({ turnId, type: 'thought', delta: td });
            if (su.text_delta) {
              gotDelta = true;
              fullText += su.text_delta;
              emitEvent({ turnId, type: 'text', delta: su.text_delta });
            }
            const st = su.step_type || '';
            if (st && !['user_input', 'agent_response', 'thinking'].includes(st)) {
              const info = su.tool_info && typeof su.tool_info === 'object' ? su.tool_info : {};
              const realToolName = su.tool_name || info.name || st;
              const params = info.parameters || info.args || {};
              const outputText =
                typeof info.output === 'string'
                  ? info.output
                  : info.output != null
                    ? JSON.stringify(info.output, null, 2)
                    : typeof su.error === 'string'
                      ? su.error
                      : '';
              const isErr = su.state === 'ERROR' || su.state === 'FAILED' || Boolean(su.error || info.error);
              const cat =
                realToolName === 'search_web' || realToolName === 'read_url_content'
                  ? 'browser'
                  : /file|dir|grep|find/i.test(realToolName)
                    ? 'fs'
                    : 'shell';
              const rec = {
                id: `agy-${su.step_index ?? crypto.randomUUID()}`,
                toolName: realToolName,
                category: cat,
                summary: summarizeAgyTool(realToolName, params),
                argumentsText: Object.keys(params).length ? JSON.stringify(params, null, 2) : '',
                outputText: outputText.slice(0, 8000),
                status: isErr ? 'error' : su.state === 'DONE' ? 'success' : 'running',
              };
              emitEvent({ turnId, type: su.state === 'DONE' || isErr ? 'tool_update' : 'tool_start', record: rec });
            }
          } else if (obj.event === 'result' && obj.result) {
            if (!fullText.trim() && obj.result.response) {
              gotDelta = true;
              fullText = obj.result.response;
              emitEvent({ turnId, type: 'text', delta: fullText });
            }
            if (obj.result.status && obj.result.status !== 'SUCCESS' && !fullText.trim()) {
              hadError = true;
              emitEvent({
                turnId,
                type: 'error',
                message: `Antigravity 未完成回复 (${obj.result.status})：${obj.result.error || obj.result.message || '可能是当前安全策略阻止了某项工具调用，可在右侧将策略切换为「全自动托管」后重试。'}`,
              });
            }
          } else if (obj.event === 'error') {
            hadError = true;
            emitEvent({ turnId, type: 'error', message: obj.message || t });
          }
        } catch (_) {}
      }
    });

    child.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    child.on('error', (err) => {
      activeChildren.delete(child);
      hadError = true;
      emitEvent({ turnId, type: 'error', message: `无法调用 Antigravity CLI：${err.message}` });
      resolve(fullText);
    });
    child.on('close', (code) => {
      activeChildren.delete(child);
      if (!fullText.trim() && !hadError) {
        const cleanErr = stderr
          .split(/\r?\n/)
          .filter((l) => l.trim() && !l.includes('has no effect'))
          .join('\n')
          .trim();
        if (retryCount === 0 && /headless mode cannot prompt|auto-denied|no output produced/i.test(cleanErr)) {
          runAntigravityCli(turnId, agent, group, groupMembers, history, extraDirective, settings, 1).then(resolve);
          return;
        }
        if (code !== 0 && cleanErr) {
          emitEvent({ turnId, type: 'error', message: `Antigravity CLI 退出 (${code})：${cleanErr}` });
        } else if (cleanErr) {
          emitEvent({ turnId, type: 'text', delta: `（Antigravity 返回空正文，诊断信息：${cleanErr.slice(0, 400)}）` });
        } else {
          emitEvent({
            turnId,
            type: 'text',
            delta: '（Antigravity 执行完工具后未输出文字回复；如工具涉及终端/写操作，建议右键群组切到【自由茶话】后重试。）',
          });
        }
      }
      resolve(fullText);
    });
  });
}

// 2. Codex CLI (GPT 官方会员)
function runCodexCli(turnId, agent, group, groupMembers, history, extraDirective, settings) {
  return new Promise((resolve) => {
    emitEvent({ turnId, type: 'status', text: '正在连接 Codex 官方会员运行时...' });
    const prompt = composeContextPrompt(agent, group, groupMembers, history, extraDirective, settings);
    const exe = settings?.codexPath || 'codex';
    const isNormal = group.collaborationMode === 'normalChat';
    const sandbox = isNormal
      ? 'read-only'
      : agent.permissionPolicy === 'readOnly'
        ? 'read-only'
        : agent.permissionPolicy === 'autoRun'
          ? 'danger-full-access'
          : 'workspace-write';

    const lastUser = [...(history || [])].reverse().find((m) => m.senderType === 'user');
    const imgs = (lastUser?.attachmentPaths || []).filter((fp) => isImagePath(fp) && fs.existsSync(fp));

    const args = [];
    if (agent.skills?.webFetch !== false) {
      args.push('--search');
    }
    args.push(
      'exec',
      '--json',
      '--skip-git-repo-check',
      '-m',
      agent.modelName,
      '-c',
      `model_reasoning_effort="${effortFromStrength(agent.thinkingStrength)}"`,
      '-s',
      sandbox
    );
    for (const img of imgs) args.push('-i', img);
    if (group.workspacePath && fs.existsSync(group.workspacePath)) {
      args.push('-C', group.workspacePath);
    }
    args.push('-');

    const child = spawn(exe, args, { windowsHide: true });
    activeChildren.add(child);
    child.stdin.write(prompt);
    child.stdin.end();

    let fullText = '';
    let buf = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (!t) continue;
        try {
          const obj = JSON.parse(t);
          if ((obj.type === 'item.completed' || obj.type === 'item.updated') && obj.item) {
            const it = obj.item;
            if (it.type === 'reasoning' && it.text && obj.type === 'item.completed') {
              emitEvent({ turnId, type: 'thought', delta: `${it.text}\n` });
            } else if (it.type === 'agent_message' && it.text && obj.type === 'item.completed') {
              fullText += it.text;
              emitEvent({ turnId, type: 'text', delta: it.text });
            } else if (it.type === 'web_search') {
              const rec = {
                id: it.id || crypto.randomUUID(),
                toolName: 'codex_web_search',
                category: 'browser',
                summary: `Codex 联网搜索：${it.query || it.action?.query || ''}`,
                argumentsText: JSON.stringify(it.action || { query: it.query }, null, 2),
                outputText: it.result || '',
                status: obj.type === 'item.completed' ? 'success' : 'running',
              };
              emitEvent({ turnId, type: obj.type === 'item.completed' ? 'tool_update' : 'tool_start', record: rec });
            } else if (it.type === 'command_execution') {
              const rec = {
                id: it.id || crypto.randomUUID(),
                toolName: 'codex_shell',
                category: 'shell',
                summary: `Codex 终端：${it.command || ''}`,
                argumentsText: it.command || '',
                outputText: it.aggregated_output || '',
                status: obj.type === 'item.completed' ? 'success' : 'running',
              };
              emitEvent({ turnId, type: obj.type === 'item.completed' ? 'tool_update' : 'tool_start', record: rec });
            } else if (it.type === 'file_change') {
              emitEvent({
                turnId,
                type: 'tool_start',
                record: {
                  id: it.id || crypto.randomUUID(),
                  toolName: 'codex_file',
                  category: 'fs',
                  summary: 'Codex 文件变更',
                  outputText: JSON.stringify(it.changes || it),
                  status: 'success',
                },
              });
            }
          } else if (obj.type === 'error' || obj.type === 'turn.failed') {
            emitEvent({ turnId, type: 'error', message: obj.message || obj.error?.message || t });
          }
        } catch (_) {}
      }
    });

    child.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    child.on('error', (err) => {
      activeChildren.delete(child);
      emitEvent({ turnId, type: 'error', message: `无法调用 Codex CLI：${err.message}` });
      resolve(fullText);
    });
    child.on('close', (code) => {
      activeChildren.delete(child);
      if (code !== 0 && !fullText && stderr.trim()) {
        emitEvent({ turnId, type: 'error', message: `Codex 退出 (${code})：${stderr.trim()}` });
      }
      resolve(fullText);
    });
  });
}

// 3. DSH / OpenCode GO (OpenAI 兼容 API + x-opencode-session + 20 轮工具闭环)
async function runOpenAiCompatible(turnId, agent, group, groupMembers, history, extraDirective, settings) {
  if (!String(agent.apiKey || '').trim()) {
    emitEvent({
      turnId,
      type: 'error',
      message: `尚未配置「${agent.name}」的 OpenCode GO / API Key，请点击右侧调参图标填写。`,
    });
    return '';
  }

  const ac = new AbortController();
  activeAbortControllers.add(ac);

  try {
    const base = String(agent.baseUrl || '').trim().replace(/\/+$/, '');
    const endpoint = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    const identityHeader = buildIdentityHeader(agent, group, groupMembers, settings);
    const skillsHint = buildMountedSkillsPrompt(agent, settings);

    if (agent.skills?.mcpPlugins !== false && Array.isArray(settings?.mcpServers) && settings.mcpServers.some((s) => s.enabled !== false)) {
      const currentStatuses = mcpManager.getStatuses(settings.mcpServers);
      const needSync = currentStatuses.some((st) => st.status === 'disconnected');
      if (needSync) {
        emitEvent({ turnId, type: 'status', text: '正在连接已启用的 MCP 第三方插件...' });
        await mcpManager.syncServers(settings.mcpServers);
      }
    }

    const messages = [
      {
        role: 'system',
        content:
          `${identityHeader}\n` +
          `【人设与风格补充】${agent.systemPrompt || ''}\n` +
          `${skillsHint ? `${skillsHint}\n` : ''}` +
          `${group.workspacePath ? `绑定工作区：${group.workspacePath}。\n` : ''}` +
          `${extraDirective ? `本轮指令：${extraDirective}\n` : ''}` +
          `请始终以「${agent.name}」本人的第一人称身份使用简体中文回复。`,
      },
    ];

    const recent = (history || []).slice(-20);
    for (const m of recent) {
      if (m.senderType === 'system') continue;
      if (m.senderId === agent.id) {
        messages.push({ role: 'assistant', content: m.content });
      } else {
        const who = m.senderType === 'user' ? settings?.userName || '用户' : m.senderName;
        const atts = Array.isArray(m.attachmentPaths) ? m.attachmentPaths : [];
        const imgs = atts.filter((fp) => isImagePath(fp) && fs.existsSync(fp));
        const others = atts.filter((fp) => !isImagePath(fp));
        const textPart =
          `[${who}]: ${m.content}` +
          (others.length ? `\n[附带本地文件: ${others.join(', ')}]` : '') +
          (imgs.length ? `\n[附带图片路径: ${imgs.join(', ')}]` : '');

        if (imgs.length) {
          const parts = [{ type: 'text', text: textPart }];
          for (const imgPath of imgs.slice(0, 4)) {
            try {
              const stat = fs.statSync(imgPath);
              if (stat.size <= 6 * 1024 * 1024) {
                const ext = path.extname(imgPath).toLowerCase();
                const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
                parts.push({
                  type: 'image_url',
                  image_url: { url: `data:${mime};base64,${fs.readFileSync(imgPath).toString('base64')}` },
                });
              }
            } catch (_) {}
          }
          messages.push({ role: 'user', content: parts });
        } else {
          messages.push({ role: 'user', content: textPart });
        }
      }
    }

    const tools =
      group.collaborationMode === 'normalChat'
        ? buildOpenAiTools({
            fileSystem: false,
            terminal: false,
            browser: false,
            desktopControl: false,
            adb: false,
            codeSearch: false,
            gitTools: false,
            systemClipboard: agent.skills?.systemClipboard !== false,
            webFetch: agent.skills?.webFetch !== false,
            localSkills: agent.skills?.localSkills !== false,
            mcpPlugins: agent.skills?.mcpPlugins !== false,
          })
        : buildOpenAiTools(agent.skills);
    const sessionId = `ses_${group.id}_${agent.id}`;
    let fullText = '';

    const rawMaxRounds = Number(settings?.maxToolRounds);
    const isUnlimited = Number.isFinite(rawMaxRounds) && rawMaxRounds === 0;
    const maxRounds = Number.isFinite(rawMaxRounds) && rawMaxRounds > 0 ? Math.floor(rawMaxRounds) : 20;
    for (let round = 0; isUnlimited || round < maxRounds; round++) {
      if (ac.signal.aborted) break;
      const isFinalWrapUp = !isUnlimited && maxRounds > 1 && round === maxRounds - 1;
      emitEvent({
        turnId,
        type: 'status',
        text:
          round === 0
            ? '正在连接 OpenCode GO / API...'
            : isFinalWrapUp
              ? '正在整理最终执行汇报...'
              : isUnlimited
                ? `正在执行任务并推理 (第 ${round + 1} 步 · 无限)...`
                : `正在执行任务并推理 (第 ${round + 1}/${maxRounds} 步)...`,
      });

      if (isFinalWrapUp) {
        messages.push({
          role: 'user',
          content: `请停止调用工具，直接用简体中文向${settings?.userName || '用户'}和队友清晰汇报你已完成的工作、生成的文件路径和结论。`,
        });
      }

      const body = {
        model: agent.modelName,
        messages,
        stream: true,
        ...(tools.length && !isFinalWrapUp ? { tools } : {}),
        ...(agent.thinkingStrength !== 'minimal' ? { reasoning_effort: effortFromStrength(agent.thinkingStrength) } : {}),
      };

      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${String(agent.apiKey).trim()}`,
      };
      if (agent.engineType === 'dshOpenCode' || endpoint.toLowerCase().includes('opencode')) {
        headers['x-opencode-session'] = sessionId;
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: ac.signal,
      });

      if (!resp.ok) {
        const errText = await resp.text();
        emitEvent({ turnId, type: 'error', message: `API 请求失败 (HTTP ${resp.status})：${errText}` });
        return fullText;
      }

      // 捕获官方 API 返回的真实限额响应头（若服务端提供）
      try {
        const rl = {};
        for (const [k, v] of resp.headers.entries()) {
          if (/ratelimit|quota|opencode.*(limit|remain|reset)/i.test(k)) {
            rl[k] = v;
          }
        }
        if (Object.keys(rl).length > 0) {
          recordUsageEvent(agent.engineType, agent.id, agent.modelName, 0, 0, rl);
        }
      } catch (_) {}

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let sseBuf = '';
      let roundContent = '';
      const pendingCalls = new Map();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuf += decoder.decode(value, { stream: true });
        const lines = sseBuf.split(/\r?\n/);
        sseBuf = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const obj = JSON.parse(raw);
            const delta = obj?.choices?.[0]?.delta;
            if (!delta) continue;
            const reasoning = delta.reasoning_content || delta.reasoning;
            if (reasoning) emitEvent({ turnId, type: 'thought', delta: reasoning });
            if (delta.content) {
              roundContent += delta.content;
              fullText += delta.content;
              emitEvent({ turnId, type: 'text', delta: delta.content });
            }
            if (Array.isArray(delta.tool_calls)) {
              for (const tc of delta.tool_calls) {
                const idx = tc.index ?? 0;
                if (!pendingCalls.has(idx)) {
                  pendingCalls.set(idx, { id: tc.id || crypto.randomUUID(), name: '', arguments: '' });
                }
                const slot = pendingCalls.get(idx);
                if (tc.id) slot.id = tc.id;
                if (tc.function?.name) slot.name += tc.function.name;
                if (tc.function?.arguments) slot.arguments += tc.function.arguments;
              }
            }
          } catch (_) {}
        }
      }

      if (pendingCalls.size === 0 || ac.signal.aborted) break;

      const ordered = [...pendingCalls.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      messages.push({
        role: 'assistant',
        content: roundContent || null,
        tool_calls: ordered.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: c.arguments },
        })),
      });

      const pendingVisionParts = [];
      for (const call of ordered) {
        let parsed = {};
        try {
          parsed = JSON.parse(call.arguments || '{}');
        } catch (_) {}
        const summary = summarizeTool(call.name, parsed);
        const needWrite = isWriteTool(call.name);
        const rec = {
          id: call.id,
          toolName: call.name,
          category: call.name.startsWith('fs_') ? 'fs' : call.name === 'adb_command' ? 'adb' : call.name === 'browser_open' ? 'browser' : 'shell',
          summary,
          argumentsText: call.arguments,
          outputText: '',
          status: 'pendingApproval',
        };
        emitEvent({ turnId, type: 'tool_start', record: rec });

        let output = '';
        if (call.name === 'ask_user') {
          const questionId = crypto.randomUUID();
          const qText = String(parsed.question || '需要你的确认与指示').trim();
          const qOpts = Array.isArray(parsed.options)
            ? parsed.options.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 5)
            : [];
          rec.status = 'running';
          rec.summary = `等待用户回答：${qText.slice(0, 60)}`;
          emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
          emitEvent({
            turnId,
            type: 'user_question',
            question: {
              id: questionId,
              agentName: agent.name,
              question: qText,
              options: qOpts,
              placeholder: String(parsed.placeholder || ''),
            },
          });
          const ansObj = await new Promise((res) => pendingUserQuestions.set(questionId, res));
          if (ansObj?.cancelled) {
            rec.status = 'rejected';
            rec.outputText = '用户取消/跳过了本次提问。';
            emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
            output = '用户未作答（已跳过本次提问），请自行决定安全保守方案或暂停等待指示。';
          } else {
            const ansText = String(ansObj?.answer || '').trim() || '（用户确认继续）';
            rec.status = 'success';
            rec.outputText = `用户回答：${ansText}`;
            emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
            output = `用户已回答：${ansText}`;
          }
        } else if (call.name === 'fs_view_image') {
          rec.status = 'running';
          emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
          try {
            const rawImgPath = normalizeLocalTargetPath(parsed.path || '');
            const allowCross = Boolean(settings?.allowCrossWorkspaceAccess);
            const target = resolveWorkspacePath(rawImgPath, group.workspacePath, { allowCrossWorkspace: allowCross });
            if (!fs.existsSync(target)) {
              throw new Error(`图片文件不存在：${target}`);
            }
            const stat = fs.statSync(target);
            if (!stat.isFile()) {
              throw new Error(`目标不是文件：${target}`);
            }
            if (stat.size > 8 * 1024 * 1024) {
              throw new Error(`图片过大（${(stat.size / 1024 / 1024).toFixed(1)}MB），超过 8MB 限制，请先压缩再查看`);
            }
            const ext = path.extname(target).toLowerCase();
            const mimeMap = {
              '.png': 'image/png',
              '.jpg': 'image/jpeg',
              '.jpeg': 'image/jpeg',
              '.webp': 'image/webp',
              '.gif': 'image/gif',
              '.bmp': 'image/bmp',
            };
            const mime = mimeMap[ext];
            if (!mime) {
              throw new Error(`不支持的图片格式：${ext || '未知'}`);
            }
            const b64 = fs.readFileSync(target).toString('base64');
            pendingVisionParts.push({
              type: 'text',
              text: `[视觉画面注入] 图片路径：${target}${parsed.focus ? `（重点观察：${parsed.focus}）` : ''}`,
            });
            pendingVisionParts.push({
              type: 'image_url',
              image_url: { url: `data:${mime};base64,${b64}` },
            });
            output = `已成功加载图片 ${target}（${Math.round(stat.size / 1024)}KB），画面将在本轮工具结果之后注入你的视觉上下文，请直接观察并分析画面内容。`;
            rec.status = 'success';
            rec.outputText = output;
          } catch (imgErr) {
            output = `错误：${imgErr?.message || imgErr}`;
            rec.status = 'error';
            rec.outputText = output;
          }
          emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
        } else if (needWrite && agent.permissionPolicy === 'readOnly') {
          rec.status = 'rejected';
          rec.outputText = '当前策略为只读观察，已阻止写入/执行操作。';
          emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
          output = rec.outputText;
        } else {
          let allowed = true;
          if (needWrite && agent.permissionPolicy === 'askOnWrite') {
            const approvalId = crypto.randomUUID();
            emitEvent({
              turnId,
              type: 'approval_request',
              approval: {
                id: approvalId,
                agentName: agent.name,
                summary,
                argumentsText: call.arguments,
              },
            });
            allowed = await new Promise((res) => pendingApprovals.set(approvalId, res));
          }
          if (!allowed) {
            rec.status = 'rejected';
            rec.outputText = '用户已拒绝本次操作。';
            emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
            output = '用户拒绝了该操作。';
          } else {
            rec.status = 'running';
            emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
            output = await executeLocalTool(call.name, parsed, group.workspacePath, settings);
            rec.status = output.startsWith('错误') ? 'error' : 'success';
            rec.outputText = output;
            emitEvent({ turnId, type: 'tool_update', record: { ...rec } });
          }
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: output });
      }
      if (pendingVisionParts.length > 0) {
        messages.push({
          role: 'user',
          content: [
            {
              type: 'text',
              text: '以下是你刚才通过 fs_view_image 工具请求的本地/手机截图画面，请直接运用你的多模态视觉能力观察并继续完成任务：',
            },
            ...pendingVisionParts,
          ],
        });
      }
    }
    return fullText;
  } catch (e) {
    if (!ac.signal.aborted) {
      emitEvent({ turnId, type: 'error', message: `OpenCode GO / API 异常：${e.message || e}` });
    }
    return '';
  } finally {
    activeAbortControllers.delete(ac);
  }
}

// 5. Claude Code CLI (Claude Pro / Max 官方会员直连)
function runClaudeCodeCli(turnId, agent, group, groupMembers, history, extraDirective, settings) {
  return new Promise((resolve) => {
    emitEvent({ turnId, type: 'status', text: '正在连接 Claude Code 官方会员运行时...' });
    const prompt = composeContextPrompt(agent, group, groupMembers, history, extraDirective, settings);
    const exe = settings?.claudePath || 'claude';
    const isReadOnly = group.collaborationMode === 'normalChat' || agent.permissionPolicy === 'readOnly';

    const args = ['-p', '--output-format', 'stream-json', '--verbose'];
    if (agent.modelName && agent.modelName.trim()) {
      args.push('--model', agent.modelName.trim());
    }
    if (isReadOnly) {
      args.push('--permission-mode', 'plan');
    } else {
      args.push('--permission-mode', 'bypassPermissions');
    }

    const child = spawn(exe, args, {
      cwd: group.workspacePath && fs.existsSync(group.workspacePath) ? group.workspacePath : undefined,
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    activeChildren.add(child);
    child.stdin.write(prompt);
    child.stdin.end();

    let fullText = '';
    let buf = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (!t || !t.startsWith('{')) continue;
        try {
          const obj = JSON.parse(t);
          if (obj.type === 'assistant' && Array.isArray(obj.message?.content)) {
            for (const part of obj.message.content) {
              if (part.type === 'thinking' && part.thinking) {
                emitEvent({ turnId, type: 'thought', delta: `${part.thinking}\n` });
              } else if (part.type === 'text' && part.text) {
                fullText += part.text;
                emitEvent({ turnId, type: 'text', delta: part.text });
              } else if (part.type === 'tool_use') {
                const name = part.name || 'claude_tool';
                const inp = part.input || {};
                const summary =
                  name === 'WebSearch'
                    ? `Claude 联网搜索：${inp.query || ''}`
                    : name === 'WebFetch'
                      ? `Claude 抓取网页：${inp.url || ''}`
                      : name === 'Read'
                        ? `读取文件：${inp.file_path || ''}`
                        : name === 'Bash'
                          ? `执行命令：${inp.command || ''}`
                          : name === 'Edit' || name === 'Write'
                            ? `编辑文件：${inp.file_path || ''}`
                            : `Claude 技能：${name}`;
                emitEvent({
                  turnId,
                  type: 'tool_start',
                  record: {
                    id: part.id || crypto.randomUUID(),
                    toolName: name,
                    category: /Web/i.test(name) ? 'browser' : /Read|Edit|Write|Glob|Grep/i.test(name) ? 'fs' : 'shell',
                    summary,
                    argumentsText: JSON.stringify(inp, null, 2),
                    status: 'success',
                  },
                });
              }
            }
          } else if (obj.type === 'result') {
            if (!fullText.trim() && typeof obj.result === 'string' && obj.result.trim()) {
              fullText = obj.result;
              emitEvent({ turnId, type: 'text', delta: fullText });
            }
            if (obj.is_error && obj.result) {
              emitEvent({ turnId, type: 'error', message: `Claude Code 错误：${obj.result}` });
            }
          }
        } catch (_) {}
      }
    });

    child.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    child.on('error', (err) => {
      activeChildren.delete(child);
      emitEvent({ turnId, type: 'error', message: `无法调用 Claude Code CLI：${err.message}` });
      resolve(fullText);
    });
    child.on('close', (code) => {
      activeChildren.delete(child);
      if (code !== 0 && !fullText.trim() && stderr.trim()) {
        emitEvent({ turnId, type: 'error', message: `Claude Code 退出 (${code})：${stderr.trim().slice(0, 600)}` });
      }
      resolve(fullText);
    });
  });
}

// 4. 本机 DeepSeek Harness (dsh headless) CLI 桥接
function runDshCli(turnId, agent, group, groupMembers, history, extraDirective, settings) {
  return new Promise((resolve) => {
    const profile = String(agent.dshProfile || 'headless').trim() || 'headless';
    emitEvent({ turnId, type: 'status', text: `正在连接本机 DeepSeek Harness (profile: ${profile})...` });
    const prompt = composeContextPrompt(agent, group, groupMembers, history, extraDirective, settings);
    const exe = settings?.dshPath || 'dsh';
    const cliArgs = ['--profile', profile];
    if (agent.dshPatchPath && String(agent.dshPatchPath).trim()) {
      cliArgs.push('--patch', String(agent.dshPatchPath).trim());
    }
    cliArgs.push('--json', '-');

    const child = spawn(exe, cliArgs, {
      cwd: group.workspacePath && fs.existsSync(group.workspacePath) ? group.workspacePath : undefined,
      shell: process.platform === 'win32',
      windowsHide: true,
    });
    activeChildren.add(child);
    child.stdin.write(prompt);
    child.stdin.end();

    let fullText = '';
    let buf = '';
    let stderr = '';

    const handleLine = (line) => {
      const t = line.trim();
      if (!t) return;
      if (t.startsWith('{') && t.endsWith('}')) {
        try {
          const obj = JSON.parse(t);
          const thought = obj.reasoning || obj.thinking || obj.thought_delta || obj.delta?.reasoning;
          if (thought) emitEvent({ turnId, type: 'thought', delta: String(thought) });

          const deltaText =
            obj.text_delta ||
            obj.delta?.content ||
            obj.delta?.text ||
            (obj.type === 'text' && typeof obj.text === 'string' ? obj.text : '') ||
            (obj.type === 'assistant_message' && typeof obj.content === 'string' ? obj.content : '') ||
            (obj.type === 'final' && typeof obj.message === 'string' ? obj.message : '') ||
            (typeof obj.result === 'string' ? obj.result : '');

          if (deltaText) {
            fullText += deltaText;
            emitEvent({ turnId, type: 'text', delta: deltaText });
            return;
          }

          if (obj.tool || obj.tool_name || obj.type === 'tool_call' || obj.type === 'tool_start') {
            const tName = obj.tool_name || obj.tool?.name || obj.name || 'dsh_tool';
            emitEvent({
              turnId,
              type: 'tool_start',
              record: {
                id: obj.id || crypto.randomUUID(),
                toolName: tName,
                category: 'shell',
                summary: `DSH 插件/技能：${tName}`,
                argumentsText: obj.arguments ? JSON.stringify(obj.arguments) : '',
                status: 'running',
              },
            });
            return;
          }
          if (obj.type === 'error' || obj.error) {
            emitEvent({ turnId, type: 'error', message: obj.message || obj.error?.message || String(obj.error) });
            return;
          }
          return;
        } catch (_) {}
      }
      fullText += `${line}\n`;
      emitEvent({ turnId, type: 'text', delta: `${line}\n` });
    };

    child.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const l of lines) handleLine(l);
    });
    child.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    child.on('error', (err) => {
      activeChildren.delete(child);
      emitEvent({ turnId, type: 'error', message: `无法调用 DSH CLI：${err.message}` });
      resolve(fullText);
    });
    child.on('close', (code) => {
      if (buf.trim()) handleLine(buf);
      activeChildren.delete(child);
      if (code !== 0 && !fullText && stderr.trim()) {
        emitEvent({ turnId, type: 'error', message: `DSH 退出 (${code})：${stderr.trim().slice(0, 800)}` });
      }
      resolve(fullText);
    });
  });
}
