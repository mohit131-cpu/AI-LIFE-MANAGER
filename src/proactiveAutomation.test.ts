import { describe, expect, it } from 'vitest';
import { getProactiveAutomationSignals } from './proactiveAutomation';
import type { Task } from './types';

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1', title: 'Edit client reel', notes: '', date: '2027-01-01', startTime: '10:00',
  duration: 60, priority: 'high', status: 'todo', project: 'Motion Klicks', createdAt: 1000, ...overrides
});

describe('getProactiveAutomationSignals', () => {
  it('detects overdue tasks and stale in-progress work', () => {
    const signals = getProactiveAutomationSignals([
      task(), task({ id: 'task-2', status: 'doing', date: '2027-01-02', createdAt: 1000 })
    ], [], '2027-01-04', 1000 + 49 * 60 * 60 * 1000);
    expect(signals.map(signal => signal.kind)).toContain('overdue');
    expect(signals.map(signal => signal.kind)).toContain('stale');
  });
  it('flags active goals due within seven days but not completed goals', () => {
    const signals = getProactiveAutomationSignals([], [
      { id: 'g1', title: 'Launch portfolio', deadline: '2027-01-08', status: 'active' },
      { id: 'g2', title: 'Old goal', deadline: '2027-01-06', status: 'completed' }
    ], '2027-01-04');
    expect(signals.find(signal => signal.kind === 'goal-deadline')?.count).toBe(1);
  });
  it('adds weekly review on Sunday', () => {
    expect(getProactiveAutomationSignals([], [], '2027-01-03').some(signal => signal.kind === 'weekly-review')).toBe(true);
  });
  it('suggests the highest-priority unfinished task', () => {
    const signals = getProactiveAutomationSignals([
      task({ id: 'low', title: 'Low task', date: '2027-01-04', priority: 'low' }),
      task({ id: 'urgent', title: 'Urgent client export', date: '2027-01-04', priority: 'urgent' })
    ], [], '2027-01-04');
    expect(signals.find(signal => signal.kind === 'focus')?.message).toContain('Urgent client export');
  });
  it('does not create signals from completed tasks or goals', () => {
    const signals = getProactiveAutomationSignals([task({ status: 'done' })], [
      { id: 'g', title: 'Done', deadline: '2027-01-05', status: 'completed' }
    ], '2027-01-04');
    expect(signals).toHaveLength(0);
  });
});
