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
  const match = /^(\\d{2}):(\\d{2})$/.exec(time || '');
  if (!match) return NaN;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : NaN;
};

const toClock = (minutes: number) => {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
};

const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 } as const;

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
  const invalidWindow = !Number.isFinite(start) || !Number.isFinite(end) || start === end;
  if (!invalidWindow && end < start) end += 1440;
  const safeStart = Number.isFinite(start) ? start : toMinutes(DEFAULT_WAKE_TIME);
  const safeEnd = invalidWindow ? safeStart : end;

  const now = new Date();
  const localToday = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const scheduleStart = date === localToday ? Math.max(safeStart, currentMinutes) : safeStart;
  const pending = tasks.filter(task => task.date === date && task.status !== 'done');

  const fixed = pending
    .filter(task => task.fixedTime)
    .map(task => ({ task, start: toMinutes(task.startTime), duration: Math.max(5, Math.round(task.duration || 30)) }))
    .sort((a, b) => a.start - b.start);
  const flexible = pending
    .filter(task => !task.fixedTime)
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority] || a.createdAt - b.createdAt);

  const scheduled: ScheduledTask[] = [];
  const overflow: Task[] = [];
  const conflicts: Task[] = [];
  const validFixed: Array<{ start: number; end: number }> = [];

  for (const item of fixed) {
    const slotStart = item.start;
    const slotEnd = slotStart + item.duration;
    if (!Number.isFinite(slotStart) || slotStart < safeStart || slotEnd > safeEnd || slotStart < scheduleStart ||
        validFixed.some(slot => slotStart < slot.end && slotEnd > slot.start)) {
      conflicts.push(item.task);
      continue;
    }
    validFixed.push({ start: slotStart, end: slotEnd });
    scheduled.push({ ...item.task, scheduledStart: toClock(slotStart), scheduledEnd: toClock(slotEnd), overflow: false });
  }

  const breakMinutes = Math.max(0, Math.min(120, Number(settings.breakMinutes) || 0));
  let cursor = scheduleStart;
  for (const task of flexible) {
    const duration = Math.max(5, Math.round(task.duration || 30));
    let candidate = cursor + (scheduled.length ? breakMinutes : 0);
    const occupied = validFixed.slice().sort((a, b) => a.start - b.start);
    let moved = true;
    while (moved) {
      moved = false;
      for (const slot of occupied) {
        if (candidate < slot.end && candidate + duration > slot.start) {
          candidate = slot.end + breakMinutes;
          moved = true;
          break;
        }
      }
    }
    if (candidate + duration > safeEnd) {
      overflow.push(task);
      continue;
    }
    scheduled.push({ ...task, scheduledStart: toClock(candidate), scheduledEnd: toClock(candidate + duration), overflow: false });
    cursor = candidate + duration;
  }

  scheduled.sort((a, b) => toMinutes(a.scheduledStart) - toMinutes(b.scheduledStart));
  return {
    scheduled,
    overflow,
    conflicts,
    invalidWindow,
    availableMinutes: Math.max(0, safeEnd - scheduleStart),
    startMinutes: scheduleStart,
    endMinutes: safeEnd
  };
}
