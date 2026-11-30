export interface ParsedTaskDirective {
  dagId: string;
  assigneeQuery: string;
  dependsOn: string[];
  title: string;
}

export interface InvalidDependencyIssue {
  taskId: string;
  dep: string;
  reason: 'self' | 'missing';
}

export interface DagWaveResult<T extends { dagId?: string; dependsOn?: string[] }> {
  waves: (T & { dagId: string; dependsOn: string[]; wave: number })[][];
  hasDependencies: boolean;
  hasCycle: boolean;
  invalidDependencies: InvalidDependencyIssue[];
}

export function parseTaskDirectives(text: string): ParsedTaskDirective[];
export function buildDagWaves<T extends { dagId?: string; dependsOn?: string[] }>(
  items: T[]
): DagWaveResult<T>;
