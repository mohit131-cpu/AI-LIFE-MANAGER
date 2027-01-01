import type { Task } from './types';

export interface AnalyticsGoal {
  id: string;
  title: string;
  target: number;
  current: number;
  status: 'active' | 'completed';
}

export interface PeriodMetrics {
  total: number;
  completed: number;
  completionRate: number;
  plannedHours: number;
}

export interface LifeAnalytics {
  todayScore: number;
  weekly: PeriodMetrics;
  monthly: PeriodMetrics;
  dailyTrend: Array<{ date: string; total: number; completed: number; score: number }>;
  bestDay: string | null;
  goals: Array<{ id: string; title: string; progress: number }>;
  weakAreas: string[];
}

function shiftDate(date: string, amount: number): string {
  const value = new Date(date + 'T12:00:00');
  value.setDate(value.getDate() + amount);
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
}

function metrics(tasks: Task[], from: string, to: string): PeriodMetrics {
  const scoped = tasks.filter(task => task.date >= from && task.date <= to);
  const completed = scoped.filter(task => task.status === 'done');
  return {
    total: scoped.length,
    completed: completed.length,
    completionRate: scoped.length ? Math.round(completed.length / scoped.length * 100) : 0,
    plannedHours: completed.reduce((sum, task) => sum + Math.max(0, Number(task.duration) || 0), 0) / 60
  };
}

/** Analyses recorded task execution and goal progress without inventing untracked time data. */
export function analyzeLife(tasks: Task[], goals: AnalyticsGoal[], asOf: string): LifeAnalytics {
  const dailyTrend = Array.from({ length: 7 }, (_, index) => {
    const date = shiftDate(asOf, index - 6);
    const day = metrics(tasks, date, date);
    return { date, total: day.total, completed: day.completed, score: day.completionRate };
  });
  const today = dailyTrend[6];
  const weekly = metrics(tasks, shiftDate(asOf, -6), asOf);
  const monthly = metrics(tasks, shiftDate(asOf, -29), asOf);
  const best = dailyTrend.filter(day => day.total > 0).reduce((bestDay, day) => !bestDay || day.score > bestDay.score ? day : bestDay, null as typeof dailyTrend[number] | null);
  const goalProgress = goals.map(goal => ({
    id: goal.id,
    title: goal.title,
    progress: goal.target > 0 ? Math.min(100, Math.max(0, Math.round(goal.current / goal.target * 100))) : 0
  }));
  const weakAreas: string[] = [];
  const overdue = tasks.filter(task => task.date < asOf && task.status !== 'done').length;
  if (overdue) weakAreas.push(`${overdue} overdue task(s) need review or rescheduling.`);
  if (weekly.total > 0 && weekly.completionRate < 60) weakAreas.push('Weekly completion is below 60%; reduce the active workload and prioritise fewer tasks.');
  if (today.total > 0 && today.score < 50) weakAreas.push('Today is below 50% completion; choose one high-impact task to finish next.');
  if (goalProgress.some(goal => goal.progress < 25)) weakAreas.push('At least one goal is below 25% progress; define a small next milestone.');
  if (!weakAreas.length) weakAreas.push('Keep the current execution rhythm and review goals at the end of the week.');
  return {
    todayScore: today.score,
    weekly,
    monthly,
    dailyTrend,
    bestDay: best?.date ?? null,
    goals: goalProgress,
    weakAreas
  };
}
