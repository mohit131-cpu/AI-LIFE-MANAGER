import type { Project, Task } from './types';

export interface LifeOSBackup {
  app: 'LifeOS';
  version: number;
  exportedAt?: string;
  tasks: Task[];
  projects: Project[];
  goals?: unknown[];
  settings?: Record<string, unknown>;
}

export function parseLifeOSBackup(raw: string): LifeOSBackup {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Backup file is not valid JSON.'); }
  if (!value || typeof value !== 'object') throw new Error('This is not a valid LifeOS backup.');
  const data = value as Record<string, unknown>;
  if (data.app !== 'LifeOS' || !Array.isArray(data.tasks) || !Array.isArray(data.projects)) {
    throw new Error('This is not a valid LifeOS backup.');
  }
  const validTask = (item: unknown): item is Task => {
    if (!item || typeof item !== 'object') return false;
    const task = item as Record<string, unknown>;
    return typeof task.id === 'string' && typeof task.title === 'string' &&
      typeof task.date === 'string' && typeof task.startTime === 'string' &&
      typeof task.duration === 'number' && Number.isFinite(task.duration) &&
      typeof task.status === 'string' && ['todo', 'doing', 'done'].includes(task.status) &&
      typeof task.priority === 'string' && ['low', 'medium', 'high', 'urgent'].includes(task.priority);
  };
  const validProject = (item: unknown): item is Project => {
    if (!item || typeof item !== 'object') return false;
    const project = item as Record<string, unknown>;
    return typeof project.id === 'string' && typeof project.name === 'string' &&
      typeof project.description === 'string' && typeof project.deadline === 'string' &&
      typeof project.status === 'string' && ['active', 'completed', 'paused'].includes(project.status);
  };
  if (!data.tasks.every(validTask) || !data.projects.every(validProject)) {
    throw new Error('Backup contains invalid task or project data.');
  }
  if (data.goals !== undefined && !Array.isArray(data.goals)) throw new Error('Backup goals data is invalid.');
  if (data.settings !== undefined && (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings))) {
    throw new Error('Backup settings data is invalid.');
  }
  return data as unknown as LifeOSBackup;
}
