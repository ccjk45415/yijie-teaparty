const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('teaparty', {
  // 窗口控制
  minimize: () => ipcRenderer.invoke('win:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
  isMaximized: () => ipcRenderer.invoke('win:isMaximized'),
  onMaximizedChange: (callback) => {
    const handler = (_ev, val) => callback(Boolean(val));
    ipcRenderer.on('win:maximized', handler);
    return () => ipcRenderer.removeListener('win:maximized', handler);
  },
  closeApp: () => ipcRenderer.invoke('win:close'),

  // 存档读写
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (data) => ipcRenderer.invoke('state:save', data),
  updateProjectQueue: (action, input) => ipcRenderer.invoke('queue:update', action, input),
  resolveProjectWorkspace: (workspace) => ipcRenderer.invoke('queue:workspace', workspace),

  // 文件 / 目录 / 剪贴板 / 系统打开
  pickDirectory: () => ipcRenderer.invoke('dialog:pickDirectory'),
  pickImages: () => ipcRenderer.invoke('dialog:pickImages'),
  pickFiles: () => ipcRenderer.invoke('dialog:pickFiles'),
  grabClipboardImage: () => ipcRenderer.invoke('clipboard:grabImage'),
  openPath: (target) => ipcRenderer.invoke('shell:openPath', target),
  revealInFolder: (target) => ipcRenderer.invoke('shell:reveal', target),
  readLocalImageDataUrl: (filePath) => ipcRenderer.invoke('fs:readImageDataUrl', filePath),
  readTextPreview: (filePath) => ipcRenderer.invoke('fs:readTextPreview', filePath),
  exportMarkdown: (defaultName, content) => ipcRenderer.invoke('fs:exportMarkdown', { defaultName, content }),
  sendNotification: (title, body) => ipcRenderer.invoke('app:notify', { title, body }),

  // OpenCode GO / OpenAI 兼容 API 拉取模型列表 & 官方账号实时可用模型
  fetchApiModels: (baseUrl, apiKey) => ipcRenderer.invoke('api:fetchModels', { baseUrl, apiKey }),
  fetchEngineModels: (payload) => ipcRenderer.invoke('engine:fetchModels', payload),
  checkUpdate: (repo) => ipcRenderer.invoke('app:checkUpdate', repo),
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),

  // MCP 第三方插件、本地 SKILL.md 与 DSH Profile 管理
  syncMcpServers: (servers) => ipcRenderer.invoke('mcp:sync', servers),
  getMcpStatuses: (servers) => ipcRenderer.invoke('mcp:statuses', servers),
  scanLocalSkills: (dirs) => ipcRenderer.invoke('skills:scan', dirs),
  listDshProfiles: () => ipcRenderer.invoke('dsh:listProfiles'),
  checkEnginesStatus: (settings) => ipcRenderer.invoke('auth:checkEngines', settings),
  installEngine: (engine) => ipcRenderer.invoke('auth:installEngine', engine),
  loginEngine: (engine, settings) => ipcRenderer.invoke('auth:loginEngine', { engine, settings }),
  getAgentQuota: (agent, settings) => ipcRenderer.invoke('agent:getQuota', { agent, settings }),
  getAcpStatus: () => ipcRenderer.invoke('acp:status'),
  resetAcpSessions: () => ipcRenderer.invoke('acp:reset'),
  readWorkspaceMemory: (workspace) => ipcRenderer.invoke('workspace:readMemory', workspace),
  saveWorkspaceMemory: (workspace, content) => ipcRenderer.invoke('workspace:saveMemory', { workspace, content }),
  inspectGitWorkspace: (workspace) => ipcRenderer.invoke('worktree:inspect', workspace),
  createParallelWorktrees: (workspace, agents) => ipcRenderer.invoke('worktree:createParallel', { workspace, agents }),
  finalizeAndMergeWorktrees: (workspace, worktrees, opts) =>
    ipcRenderer.invoke('worktree:finalizeAndMerge', { workspace, worktrees, opts }),
  cleanupWorktrees: (workspace, worktrees) => ipcRenderer.invoke('worktree:cleanup', { workspace, worktrees }),
  preserveOrCleanupWorktrees: (workspace, worktrees) =>
    ipcRenderer.invoke('worktree:preserveOrCleanup', { workspace, worktrees }),
  checkpointWorkspaceWave: (workspace, label) => ipcRenderer.invoke('worktree:checkpointWave', { workspace, label }),
  createRollbackSnapshot: (workspace, summary, opts) =>
    ipcRenderer.invoke('worktree:createSnapshot', { workspace, summary, opts }),
  listRollbackSnapshots: (workspace) => ipcRenderer.invoke('worktree:listSnapshots', workspace),
  unpinRollbackSnapshot: (workspace, snapshotId) =>
    ipcRenderer.invoke('worktree:unpinSnapshot', { workspace, snapshotId }),
  getWorkspaceGitDiff: (workspace, baseSha) => ipcRenderer.invoke('worktree:getGitDiff', { workspace, baseSha }),
  getUsageStats: () => ipcRenderer.invoke('usage:getStats'),
  saveDagRunState: (workspace, state) => ipcRenderer.invoke('dag:saveRunState', { workspace, state }),
  loadDagRunState: (workspace) => ipcRenderer.invoke('dag:loadRunState', workspace),
  clearDagRunState: (workspace) => ipcRenderer.invoke('dag:clearRunState', workspace),
  rollbackWorkspace: (workspace, snapshot) => ipcRenderer.invoke('worktree:rollback', { workspace, snapshot }),
  loadLastRollbackSnapshot: (workspace) => ipcRenderer.invoke('worktree:loadLastSnapshot', workspace),
  clearLastRollbackSnapshot: (workspace) => ipcRenderer.invoke('worktree:clearLastSnapshot', workspace),
  runVerifyCommand: (workspace, command, timeoutSec) =>
    ipcRenderer.invoke('workspace:runVerify', { workspace, command, timeoutSec }),

  // 运行单个智能体（流式事件通过 onAgentEvent 推送）
  runAgentTurn: (payload) => ipcRenderer.invoke('agent:runTurn', payload),
  cancelAllAgents: () => ipcRenderer.invoke('agent:cancelAll'),
  resolveToolApproval: (id, approved) => ipcRenderer.invoke('agent:resolveApproval', { id, approved }),
  resolveUserQuestion: (id, answer, cancelled = false) =>
    ipcRenderer.invoke('agent:resolveUserQuestion', { id, answer, cancelled }),

  onAgentEvent: (callback) => {
    const handler = (_ev, data) => callback(data);
    ipcRenderer.on('agent:event', handler);
    return () => ipcRenderer.removeListener('agent:event', handler);
  },
});
