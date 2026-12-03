export interface ProjectWorkspace {
  directory: string;
  key: string;
  root: string;
  separator: string;
}

export interface ProjectCheckpoint {
  groupId: string;
  leaderAgentId: string;
  completedWaveCount: number;
  totalWaves: number;
  phase: 'waves' | 'verifying';
  waves: {
    dagId: string;
    dependsOn: string[];
    wave?: number;
    taskId?: string;
    title: string;
    assigneeAgentId: string;
    assigneeName: string;
  }[][];
  runLevelSnapshot?: any;
  planApproved?: boolean;
  reworkRound?: number;
}

export type ProjectRepeat = 'once' | 'daily' | 'weekly';
export type ProjectTaskStatus = 'queued' | 'running' | 'pausing' | 'paused' | 'completed' | 'failed';

export interface ProjectTaskInput {
  groupId: string;
  workspace: string;
  goal: string;
  repeat: ProjectRepeat;
  scheduledAt?: number;
}

export interface ProjectTask extends ProjectTaskInput {
  id: string;
  occurrenceId: string;
  scheduledAt: number;
  runId: string | null;
  status: ProjectTaskStatus;
  started: boolean;
  interrupted?: boolean;
  checkpoint?: ProjectCheckpoint;
  error?: string;
  lastResult?: { status: 'completed' | 'failed'; at: number; error?: string };
}

export type ProjectQueueAction = 'list' | 'create' | 'start' | 'pause' | 'pauseAll' | 'resume' | 'retry' |
  'checkpoint' | 'finish' | 'remove' | 'unavailable';

export interface ProjectQueueSnapshot {
  revision: number;
  tasks: ProjectTask[];
  task?: ProjectTask;
}

export function workspacesOverlap(a: ProjectWorkspace | null, b: ProjectWorkspace | null) {
  if (!a || !b) return false;
  const prefix = (value: string) => value.endsWith(a.separator) ? value : value + a.separator;
  return a.root === b.root || a.key === b.key ||
    a.key.startsWith(prefix(b.key)) || b.key.startsWith(prefix(a.key));
}
