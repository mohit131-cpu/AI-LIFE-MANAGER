import { describe, expect, it } from 'vitest';
import type { Task } from './types';
import { createTask, deleteTask, filterTasks, finishTask, markTaskDone, startTask, updateTask } from './taskOperations';

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 't1', title: 'Edit client reel', notes: 'Add captions', date: '2027-01-01',
  startTime: '10:00', duration: 30, priority: 'medium', status: 'todo',
  project: 'Motion Klicks', createdAt: 1, ...overrides
});

describe('task operations', () => {
  it('creates tasks without mutating the existing list and rejects duplicate IDs', () => {
    const existing = [task()];
    const created = task({ id: 't2', title: 'Shoot' });
    expect(createTask(existing, created)).toEqual([created, ...existing]);
    expect(existing).toHaveLength(1);
    expect(() => createTask(existing, task())).toThrow('already exists');
  });

  it('updates only the matching task and keeps its identity stable', () => {
    const result = updateTask([task(), task({ id: 't2' })], 't1', { title: 'Updated', id: 'changed' });
    expect(result[0]).toMatchObject({ id: 't1', title: 'Updated' });
    expect(result[1].title).toBe('Edit client reel');
  });

  it('deletes only the selected task', () => {
    expect(deleteTask([task(), task({ id: 't2' })], 't1').map(item => item.id)).toEqual(['t2']);
  });

  it('starts a task and clears stale finish data', () => {
    const result = startTask([task({ status: 'done', actualFinishedAt: 20, actualDurationMinutes: 5 })], 't1', 100);
    expect(result[0]).toMatchObject({ status: 'doing', actualStartedAt: 100 });
    expect(result[0].actualFinishedAt).toBeUndefined();
    expect(result[0].actualDurationMinutes).toBeUndefined();
  });

  it('finishes a running task and records elapsed minutes', () => {
    expect(finishTask([task({ status: 'doing', actualStartedAt: 1000 })], 't1', 181000)[0])
      .toMatchObject({ status: 'done', actualFinishedAt: 181000, actualDurationMinutes: 3 });
  });

  it('marks a task done without inventing time when it was never started', () => {
    expect(markTaskDone([task()], 't1', 1000)[0])
      .toMatchObject({ status: 'done', actualFinishedAt: 1000, actualDurationMinutes: 0 });
  });

  it('filters by status, project, date and case-insensitive text across notes', () => {
    const tasks = [
      task(),
      task({ id: 't2', title: 'Podcast shoot', project: 'Client A', date: '2027-01-02', status: 'doing', notes: 'Mohit camera setup' }),
      task({ id: 't3', title: 'Design poster', project: 'Client A', date: '2027-01-02', status: 'done' })
    ];
    expect(filterTasks(tasks, { status: 'doing', project: 'Client A' }).map(item => item.id)).toEqual(['t2']);
    expect(filterTasks(tasks, { date: '2027-01-01', query: 'CAPTIONS' }).map(item => item.id)).toEqual(['t1']);
    expect(filterTasks(tasks, { query: 'mohit' }).map(item => item.id)).toEqual(['t2']);
    expect(filterTasks(tasks, { status: 'all', project: 'all', date: 'all' })).toHaveLength(3);
  });
});
