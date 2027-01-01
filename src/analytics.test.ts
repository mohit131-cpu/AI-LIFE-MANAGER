import { describe, expect, it } from 'vitest';
import { analyzeLife } from './analytics';
import type { Task } from './types';

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 't1', title: 'Task', notes: '', date: '2027-01-01', startTime: '10:00',
  duration: 60, priority: 'medium', status: 'todo', project: 'Personal', createdAt: 1, ...overrides
});

describe('analyzeLife', () => {
  it('calculates daily, weekly and monthly completion metrics', () => {
    const result = analyzeLife([
      task({ id: 'done', status: 'done' }),
      task({ id: 'pending', date: '2026-12-30' }),
      task({ id: 'older', date: '2026-11-01', status: 'done' })
    ], [], '2027-01-01');
    expect(result.todayScore).toBe(100);
    expect(result.weekly.total).toBe(2);
    expect(result.weekly.completed).toBe(1);
    expect(result.monthly.total).toBe(2);
    expect(result.weekly.plannedHours).toBe(1);
  });

  it('builds a seven-day trend and identifies the strongest execution day', () => {
    const result = analyzeLife([
      task({ id: 'a', date: '2026-12-31', status: 'done' }),
      task({ id: 'b', date: '2027-01-01' })
    ], [], '2027-01-01');
    expect(result.dailyTrend).toHaveLength(7);
    expect(result.bestDay).toBe('2026-12-31');
  });

  it('tracks goal progress and surfaces weak areas', () => {
    const result = analyzeLife([task({ date: '2026-12-20' })], [
      { id: 'g', title: 'Build habit', current: 2, target: 10, status: 'active' }
    ], '2027-01-01');
    expect(result.goals[0].progress).toBe(20);
    expect(result.weakAreas.some(item => item.includes('overdue'))).toBe(true);
    expect(result.weakAreas.some(item => item.includes('goal'))).toBe(true);
  });

  it('handles empty data without NaN or division errors', () => {
    const result = analyzeLife([], [], '2027-01-01');
    expect(result.todayScore).toBe(0);
    expect(result.weekly.completionRate).toBe(0);
    expect(result.monthly.plannedHours).toBe(0);
    expect(result.bestDay).toBeNull();
  });
});
