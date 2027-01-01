import type { Task, TaskStatus } from './types';

export interface TaskFilter {
  query?: string;
  status?: TaskStatus | 'all';
  project?: string | 'all';
  date?: string | 'all';
}

export function createTask(tasks: Task[], task: Task): Task[] {
  if (tasks.some(item => item.id === task.id)) throw new Error('A task with this ID already exists.');
  return [task, ...tasks];
}

export function updateTask(tasks: Task[], id: string, updates: Partial<Task>): Task[] {
  return tasks.map(task => task.id === id ? { ...task, ...updates, id: task.id } : task);
}

export function deleteTask(tasks: Task[], id: string): Task[] {
  return tasks.filter(task => task.id !== id);
}

export function startTask(tasks: Task[], id: string, startedAt = Date.now()): Task[] {
  return tasks.map(task => task.id === id
    ? { ...task, status: 'doing', actualStartedAt: startedAt, actualFinishedAt: undefined, actualDurationMinutes: undefined }
    : task);
}

export function finishTask(tasks: Task[], id: string, finishedAt = Date.now()): Task[] {
  return tasks.map(task => {
    if (task.id !== id) return task;
    const startedAt = task.actualStartedAt ?? finishedAt;
    return {
      ...task,
      status: 'done',
      actualFinishedAt: finishedAt,
      actualDurationMinutes: Math.max(0, Math.round((finishedAt - startedAt) / 60000))
    };
  });
}

export function markTaskDone(tasks: Task[], id: string, finishedAt = Date.now()): Task[] {
  return tasks.map(task => task.id === id ? {
    ...task,
    status: 'done',
    actualFinishedAt: finishedAt,
    actualDurationMinutes: task.actualStartedAt
      ? Math.max(0, Math.round((finishedAt - task.actualStartedAt) / 60000)) : 0
  } : task);
}

export function filterTasks(tasks: Task[], filters: TaskFilter): Task[] {
  const query = filters.query?.trim().toLocaleLowerCase() ?? '';
  return tasks.filter(task => {
    if (filters.status && filters.status !== 'all' && task.status !== filters.status) return false;
    if (filters.project && filters.project !== 'all' && task.project !== filters.project) return false;
    if (filters.date && filters.date !== 'all' && task.date !== filters.date) return false;
    if (query && ![task.title, task.notes, task.project].some(value => value?.toLocaleLowerCase().includes(query))) return false;
    return true;
  });
}
