import { describe, expect, it } from 'vitest';
import { getNextOccurrenceDate, toggleTaskWithRecurrence } from './taskLifecycle';
import type { Task } from './types';

const makeTask = (overrides: Partial<Task> = {}): Task => ({
  id: 'task-1',
  title: 'Test task',
  notes: '',
  date: '2027-01-01',
  startTime: '10:00',
  duration: 30,
  priority: 'medium',
  status: 'todo',
  project: 'Personal',
  createdAt: 1,
  ...overrides
});

describe('getNextOccurrenceDate', () => {
  it('calculates daily recurrence intervals', () => {
    expect(getNextOccurrenceDate(makeTask({ recurrence: 'daily', repeatEvery: 2 }))).toBe('2027-01-03');
  });

  it('calculates weekly recurrence intervals', () => {
    expect(getNextOccurrenceDate(makeTask({ recurrence: 'weekly', repeatEvery: 2 }))).toBe('2027-01-15');
  });

  it('clamps monthly recurrence to the last day of a shorter month', () => {
    expect(getNextOccurrenceDate(makeTask({ date: '2027-01-31', recurrence: 'monthly' }))).toBe('2027-02-28');
  });

  it('moves custom recurrence to the next selected weekday', () => {
    // 1 Jan 2027 is Friday; Monday is represented by 1.
    expect(getNextOccurrenceDate(makeTask({ recurrence: 'custom', recurrenceDays: [1, 3] }))).toBe('2027-01-04');
  });

  it('returns null when custom recurrence has no selected weekdays', () => {
    expect(getNextOccurrenceDate(makeTask({ recurrence: 'custom', recurrenceDays: [] }))).toBeNull();
  });

  it('returns null for non-recurring tasks', () => {
    expect(getNextOccurrenceDate(makeTask())).toBeNull();
  });

  it('returns null for an invalid task date', () => {
    expect(getNextOccurrenceDate(makeTask({ date: 'not-a-date', recurrence: 'daily' }))).toBeNull();
  });
});

describe('toggleTaskWithRecurrence', () => {
  it('completes a recurring task and creates its next occurrence', () => {
    const result = toggleTaskWithRecurrence(
      [makeTask({ recurrence: 'daily' })],
      'task-1',
      () => 'task-2',
      99
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({ id: 'task-1', status: 'done', nextOccurrenceCreated: true });
    expect(result[1]).toMatchObject({ id: 'task-2', date: '2027-01-02', status: 'todo', createdAt: 99 });
  });

  it('does not create a duplicate occurrence when a completed task is reopened and completed again', () => {
    const firstCompletion = toggleTaskWithRecurrence([makeTask({ recurrence: 'daily' })], 'task-1', () => 'task-2');
    const reopened = toggleTaskWithRecurrence(firstCompletion, 'task-1', () => 'task-3');
    const completedAgain = toggleTaskWithRecurrence(reopened, 'task-1', () => 'task-4');
    expect(completedAgain).toHaveLength(2);
    expect(completedAgain.filter(item => item.date === '2027-01-02')).toHaveLength(1);
    expect(completedAgain.find(item => item.id === 'task-1')?.status).toBe('done');
  });

  it('completes a non-recurring task without adding another task', () => {
    const result = toggleTaskWithRecurrence([makeTask()], 'task-1', () => 'task-2');
    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('done');
  });

  it('reopens a completed task without creating another occurrence', () => {
    const existing = [
      makeTask({ status: 'done', recurrence: 'daily', nextOccurrenceCreated: true }),
      makeTask({ id: 'task-2', date: '2027-01-02' })
    ];
    const result = toggleTaskWithRecurrence(existing, 'task-1', () => 'task-3');
    expect(result).toHaveLength(2);
    expect(result[0].status).toBe('todo');
    expect(result[1].id).toBe('task-2');
  });

  it('returns the same task list when the requested id does not exist', () => {
    const existing = [makeTask()];
    expect(toggleTaskWithRecurrence(existing, 'missing', () => 'task-2')).toBe(existing);
  });
});
