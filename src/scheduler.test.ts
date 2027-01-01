import { describe, expect, it, vi, afterEach } from 'vitest';
import { buildDailySchedule } from './scheduler';
import type { Task } from './types';

const baseTask = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1',
  title: 'Test task',
  notes: '',
  date: '2099-05-20',
  startTime: '10:00',
  duration: 30,
  priority: 'medium',
  status: 'todo',
  project: 'Personal',
  createdAt: 1,
  ...overrides
});

describe('buildDailySchedule', () => {
  afterEach(() => vi.restoreAllMocks());

  it('places flexible tasks inside the configured work window', () => {
    const result = buildDailySchedule([baseTask()], '2099-05-20', {
      wakeTime: '10:00', sleepTime: '18:00', breakMinutes: 0
    });
    expect(result.scheduled).toHaveLength(1);
    expect(result.scheduled[0].scheduledStart).toBe('10:00');
    expect(result.scheduled[0].scheduledEnd).toBe('10:30');
    expect(result.overflow).toHaveLength(0);
  });

  it('schedules higher priority flexible tasks first', () => {
    const tasks = [
      baseTask({ id: 'low', priority: 'low', title: 'Low' }),
      baseTask({ id: 'urgent', priority: 'urgent', title: 'Urgent' })
    ];
    const result = buildDailySchedule(tasks, '2099-05-20', {
      wakeTime: '10:00', sleepTime: '18:00', breakMinutes: 0
    });
    expect(result.scheduled.map(task => task.id)).toEqual(['urgent', 'low']);
  });

  it('keeps fixed-time tasks and schedules flexible work around them', () => {
    const tasks = [
      baseTask({ id: 'fixed', fixedTime: true, startTime: '11:00', duration: 60 }),
      baseTask({ id: 'flex', duration: 30 })
    ];
    const result = buildDailySchedule(tasks, '2099-05-20', {
      wakeTime: '10:00', sleepTime: '15:00', breakMinutes: 0
    });
    expect(result.conflicts).toHaveLength(0);
    expect(result.scheduled.find(task => task.id === 'fixed')?.scheduledStart).toBe('11:00');
    expect(result.scheduled.find(task => task.id === 'flex')?.scheduledStart).toBe('10:00');
  });

  it('reports overlapping fixed-time tasks as conflicts', () => {
    const tasks = [
      baseTask({ id: 'fixed-a', fixedTime: true, startTime: '11:00', duration: 60 }),
      baseTask({ id: 'fixed-b', fixedTime: true, startTime: '11:30', duration: 30 })
    ];
    const result = buildDailySchedule(tasks, '2099-05-20', {
      wakeTime: '10:00', sleepTime: '15:00', breakMinutes: 0
    });
    expect(result.conflicts.map(task => task.id)).toContain('fixed-b');
  });

  it('moves tasks that do not fit into overflow', () => {
    const result = buildDailySchedule([baseTask({ duration: 120 })], '2099-05-20', {
      wakeTime: '10:00', sleepTime: '11:00', breakMinutes: 0
    });
    expect(result.overflow.map(task => task.id)).toEqual(['task-1']);
  });

  it('flags identical wake and sleep times as an invalid window', () => {
    const result = buildDailySchedule([baseTask()], '2099-05-20', {
      wakeTime: '10:00', sleepTime: '10:00', breakMinutes: 0
    });
    expect(result.invalidWindow).toBe(true);
  });

  it('supports overnight work windows', () => {
    const result = buildDailySchedule([baseTask()], '2099-05-20', {
      wakeTime: '20:00', sleepTime: '03:00', breakMinutes: 0
    });
    expect(result.invalidWindow).toBe(false);
    expect(result.scheduled[0].scheduledStart).toBe('20:00');
  });

  it('does not schedule completed tasks', () => {
    const result = buildDailySchedule([baseTask({ status: 'done' })], '2099-05-20', {
      wakeTime: '10:00', sleepTime: '18:00', breakMinutes: 0
    });
    expect(result.scheduled).toHaveLength(0);
  });
});
