
import type { Task } from './types';

export const DEFAULT_WAKE_TIME = '10:00';
export const DEFAULT_SLEEP_TIME = '03:00';
export const DEFAULT_BREAK_MINUTES = 15;

export interface ScheduleSettings {
  wakeTime: string;
  sleepTime: string;
  breakMinutes: number;
}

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

export function buildDailySchedule(
  tasks: Task[],
  date: string,
  settings: ScheduleSettings = {
    wakeTime: DEFAULT_WAKE_TIME,
    sleepTime: DEFAULT_SLEEP_TIME,
    breakMinutes: DEFAULT_BREAK_MINUTES
  }
) {
  const start = toMinutes(settings.wakeTime);
  let end = toMinutes(settings.sleepTime);

  if (end <= start) end += 1440;

  const now = new Date();
  const localToday = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('-');
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const scheduleStart = date === localToday
    ? Math.max(start, currentMinutes)
    : start;

  const pending = tasks
    .filter(task => task.date === date && task.status !== 'done')
    .slice()
    .sort((a, b) =>
      priorityRank[a.priority] - priorityRank[b.priority] ||
      a.createdAt - b.createdAt
    );

  let cursor = scheduleStart;
  const scheduled: ScheduledTask[] = [];
  const overflow: Task[] = [];

  for (const task of pending) {
    const duration = Math.max(5, Math.round(task.duration || 30));
    const breakBefore = scheduled.length > 0
      ? Math.max(0, settings.breakMinutes)
      : 0;

    if (cursor + breakBefore + duration > end) {
      overflow.push(task);
      continue;
    }

    cursor += breakBefore;

    scheduled.push({
      ...task,
      scheduledStart: toClock(cursor),
      scheduledEnd: toClock(cursor + duration),
      overflow: false
    });

    cursor += duration;
  }

  return {
    scheduled,
    overflow,
    availableMinutes: Math.max(0, end - scheduleStart),
    startMinutes: scheduleStart,
    endMinutes: end
  };
}
