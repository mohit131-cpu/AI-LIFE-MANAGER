
import type { Task } from './types';

export const DEFAULT_WAKE_TIME = '10:00';
export const DEFAULT_SLEEP_TIME = '03:00';
export const BREAK_MINUTES = 15;

const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

const toClock = (minutes: number) => {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
};

const priorityRank = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3
} as const;

export interface ScheduledTask extends Task {
  scheduledStart: string;
  scheduledEnd: string;
  overflow: boolean;
}

export function buildDailySchedule(tasks: Task[], date: string) {
  const start = toMinutes(DEFAULT_WAKE_TIME);
  const end = toMinutes(DEFAULT_SLEEP_TIME) + 1440;

  const pending = tasks
    .filter(task => task.date === date && task.status !== 'done')
    .slice()
    .sort((a, b) =>
      priorityRank[a.priority] - priorityRank[b.priority] ||
      a.createdAt - b.createdAt
    );

  let cursor = start;
  const scheduled: ScheduledTask[] = [];
  const overflow: Task[] = [];

  for (const task of pending) {
    const duration = Math.max(5, Math.round(task.duration || 30));
    const breakBefore = scheduled.length > 0 ? BREAK_MINUTES : 0;

    if (cursor + breakBefore + duration > end) {
      overflow.push(task);
      continue;
    }

    cursor += breakBefore;

    const taskStart = cursor;
    const taskEnd = cursor + duration;

    scheduled.push({
      ...task,
      scheduledStart: toClock(taskStart),
      scheduledEnd: toClock(taskEnd),
      overflow: false
    });

    cursor = taskEnd;
  }

  return {
    scheduled,
    overflow,
    availableMinutes: end - start
  };
}
