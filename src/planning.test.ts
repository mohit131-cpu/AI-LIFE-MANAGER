import { describe, expect, it } from 'vitest';
import { buildDailyPlan, buildWeeklyPlanSummary } from './planning';
import type { Task } from './types';

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 'a', title: 'Task A', notes: '', date: '2099-05-20', startTime: '10:00',
  duration: 60, priority: 'medium', status: 'todo', project: 'Personal', createdAt: 1,
  ...overrides
});

describe('buildDailyPlan', () => {
  const settings = { wakeTime: '10:00', sleepTime: '18:00', breakMinutes: 10 };
  it('selects the highest-priority pending task as the focus task', () => {
    const plan = buildDailyPlan([task(), task({ id: 'urgent', priority: 'urgent' })], '2099-05-20', settings);
    expect(plan.focusTask?.id).toBe('urgent');
  });
  it('excludes completed tasks from the plan', () => {
    const plan = buildDailyPlan([task({ status: 'done' })], '2099-05-20', settings);
    expect(plan.focusTask).toBeNull();
    expect(plan.estimatedMinutes).toBe(0);
  });
  it('reports overflow when estimated work exceeds the available window', () => {
    const plan = buildDailyPlan([task({ duration: 600 })], '2099-05-20', { wakeTime: '10:00', sleepTime: '11:00', breakMinutes: 0 });
    expect(plan.overflow).toHaveLength(1);
    expect(plan.suggestions.join(' ')).toContain('over capacity');
  });
  it('reports invalid work windows', () => {
    const plan = buildDailyPlan([task()], '2099-05-20', { wakeTime: '10:00', sleepTime: '10:00', breakMinutes: 0 });
    expect(plan.suggestions.join(' ')).toContain('valid wake-up and sleep window');
  });
  it('calculates workload utilization', () => {
    const plan = buildDailyPlan([task({ duration: 120 })], '2099-05-20', { wakeTime: '10:00', sleepTime: '14:00', breakMinutes: 0 });
    expect(plan.utilization).toBe(50);
  });
});

describe('buildWeeklyPlanSummary', () => {
  it('summarises pending workload across the next seven days', () => {
    const summary = buildWeeklyPlanSummary([
      task({ id: 'today', date: '2099-05-20', duration: 60 }),
      task({ id: 'tomorrow', date: '2099-05-21', duration: 120 }),
      task({ id: 'done', date: '2099-05-21', duration: 90, status: 'done' })
    ], '2099-05-20');
    expect(summary.totalPending).toBe(2);
    expect(summary.totalMinutes).toBe(180);
    expect(summary.busiestDate).toBe('2099-05-21');
  });
});
