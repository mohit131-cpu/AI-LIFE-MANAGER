import type { Task } from './types';

export interface AutomationGoal {
  id: string;
  title: string;
  deadline: string;
  status: 'active' | 'completed';
}

export interface AutomationSignal {
  id: string;
  kind: 'overdue' | 'stale' | 'goal-deadline' | 'weekly-review' | 'focus';
  title: string;
  message: string;
  count?: number;
}

function shiftDate(date: string, amount: number): string {
  const value = new Date(date + 'T12:00:00');
  value.setDate(value.getDate() + amount);
  return [value.getFullYear(), String(value.getMonth() + 1).padStart(2, '0'), String(value.getDate()).padStart(2, '0')].join('-');
}

/** Deterministic nudges from user-entered tasks and goals; never edits data automatically. */
export function getProactiveAutomationSignals(
  tasks: Task[],
  goals: AutomationGoal[],
  asOf: string,
  now = Date.now()
): AutomationSignal[] {
  const signals: AutomationSignal[] = [];
  const overdue = tasks.filter(task => task.status !== 'done' && task.date < asOf);
  if (overdue.length) signals.push({
    id: `overdue-${asOf}`, kind: 'overdue', title: 'Review overdue tasks',
    message: `${overdue.length} unfinished task(s) are dated before today. Reschedule or close them.`, count: overdue.length
  });

  const stale = tasks.filter(task => task.status === 'doing' && task.createdAt > 0 && now - task.createdAt >= 48 * 60 * 60 * 1000);
  if (stale.length) signals.push({
    id: `stale-${asOf}`, kind: 'stale', title: 'Unblock work in progress',
    message: `${stale.length} task(s) have been in progress for at least 48 hours. Update their status or next action.`, count: stale.length
  });

  const upcomingGoals = goals.filter(goal => goal.status === 'active' && goal.deadline && goal.deadline >= asOf && goal.deadline <= shiftDate(asOf, 7));
  if (upcomingGoals.length) signals.push({
    id: `goals-${asOf}`, kind: 'goal-deadline', title: 'Goal deadline approaching',
    message: `${upcomingGoals.length} active goal(s) have a deadline within seven days.`, count: upcomingGoals.length
  });

  const day = new Date(asOf + 'T12:00:00').getDay();
  if (day === 0) signals.push({
    id: `weekly-review-${asOf}`, kind: 'weekly-review', title: 'Weekly review is due',
    message: 'Review completed work, unfinished tasks, goal progress and next week’s priorities.'
  });

  const todayTasks = tasks.filter(task => task.date === asOf && task.status !== 'done');
  if (todayTasks.length) {
    const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
    const focus = todayTasks.slice().sort((a, b) => rank[a.priority] - rank[b.priority] || (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59'))[0];
    signals.push({
      id: `focus-${asOf}-${focus.id}`, kind: 'focus', title: 'Suggested next focus',
      message: `Start with “${focus.title}” (${focus.priority} priority, ${focus.duration} min).`
    });
  }
  return signals;
}
