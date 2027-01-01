import type { Task } from './types';
import { buildDailySchedule, type ScheduleSettings } from './scheduler';

const priorityWeight = { urgent: 40, high: 30, medium: 20, low: 10 } as const;

function dateDistance(from: string, to: string): number {
  const start = new Date(from + 'T12:00:00').getTime();
  const end = new Date(to + 'T12:00:00').getTime();
  return Number.isFinite(start) && Number.isFinite(end) ? Math.round((end - start) / 86400000) : 999;
}

export interface DailyPlan {
  scheduled: ReturnType<typeof buildDailySchedule>['scheduled'];
  overflow: Task[];
  conflicts: Task[];
  focusTask: Task | null;
  estimatedMinutes: number;
  availableMinutes: number;
  utilization: number;
  suggestions: string[];
}

/** Deterministic planning assistant: prioritises urgency, protects fixed commitments and exposes capacity limits. */
export function buildDailyPlan(tasks: Task[], date: string, settings: ScheduleSettings): DailyPlan {
  const pending = tasks.filter(task => task.date === date && task.status !== 'done');
  const ranked = pending.slice().sort((a, b) => {
    const score = (task: Task) => {
      const days = task.dueTime ? dateDistance(date, task.date) : 999;
      const dueBonus = task.dueTime ? 12 : 0;
      const overdueBonus = task.date < date ? 50 : 0;
      const doingBonus = task.status === 'doing' ? 5 : 0;
      return priorityWeight[task.priority] + dueBonus + overdueBonus + doingBonus;
    };
    return score(b) - score(a) || a.createdAt - b.createdAt;
  });
  const schedule = buildDailySchedule(ranked, date, settings);
  const estimatedMinutes = pending.reduce((sum, task) => sum + Math.max(5, Math.round(task.duration || 30)), 0);
  const utilization = schedule.availableMinutes ? Math.min(100, Math.round(estimatedMinutes / schedule.availableMinutes * 100)) : 0;
  const suggestions: string[] = [];
  if (schedule.invalidWindow) suggestions.push('Set a valid wake-up and sleep window before planning.');
  if (schedule.conflicts.length) suggestions.push('Resolve fixed-time conflicts before starting flexible work.');
  if (schedule.overflow.length) suggestions.push('Move overflow tasks to another day or reduce their duration; today is over capacity.');
  if (utilization > 85 && !schedule.overflow.length) suggestions.push('Your day is nearly full. Keep a buffer for unexpected work.');
  if (!pending.length) suggestions.push('No pending tasks. Use this time for a goal milestone or recovery.');
  if (pending.some(task => task.priority === 'urgent')) suggestions.push('Start with urgent work, then protect one uninterrupted deep-work block.');
  if (!suggestions.length) suggestions.push('Capacity looks manageable. Follow the timeline and take the planned breaks.');
  return {
    scheduled: schedule.scheduled,
    overflow: schedule.overflow,
    conflicts: schedule.conflicts,
    focusTask: ranked[0] ?? null,
    estimatedMinutes,
    availableMinutes: schedule.availableMinutes,
    utilization,
    suggestions
  };
}


export interface WeeklyPlanSummary {
  totalPending: number;
  totalMinutes: number;
  busiestDate: string | null;
  days: Array<{ date: string; count: number; minutes: number }>;
}

/** Seven-day forward workload view for lightweight weekly planning. */
export function buildWeeklyPlanSummary(tasks: Task[], startDate: string): WeeklyPlanSummary {
  const start = new Date(startDate + 'T12:00:00');
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    const pending = tasks.filter(task => task.date === key && task.status !== 'done');
    return { date: key, count: pending.length, minutes: pending.reduce((sum, task) => sum + Math.max(5, Math.round(task.duration || 30)), 0) };
  });
  const busiest = days.reduce((best, day) => day.minutes > (best?.minutes ?? 0) ? day : best, null as typeof days[number] | null);
  return {
    totalPending: days.reduce((sum, day) => sum + day.count, 0),
    totalMinutes: days.reduce((sum, day) => sum + day.minutes, 0),
    busiestDate: busiest && busiest.minutes > 0 ? busiest.date : null,
    days
  };
}
