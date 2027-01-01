import type { Task } from './types';

export interface ReminderDecision {
  key: string;
  overdue: boolean;
  body: string;
}

export function getReminderDecision(task: Task, currentDate: string, currentMinutes: number): ReminderDecision | null {
  if (!task.dueTime || task.date !== currentDate || task.status === 'done') return null;
  const match = /^(\\d{2}):(\\d{2})$/.exec(task.dueTime);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  const dueMinutes = hours * 60 + minutes;
  const lead = Math.max(0, Math.min(1440, task.reminderMinutesBefore ?? 10));
  if (currentMinutes < dueMinutes - lead) return null;
  const overdue = currentMinutes >= dueMinutes;
  const key = `lifeos-reminder-${task.id}-${task.date}-${task.dueTime}-${lead}`;
  return {
    key,
    overdue,
    body: overdue ? `${task.title} was due at ${task.dueTime}.` : `${task.title} is due at ${task.dueTime}.`
  };
}
