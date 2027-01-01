import { describe, expect, it } from 'vitest';
import { getReminderDecision } from './reminders';
import type { Task } from './types';

const task: Task = { id: 't1', title: 'Export video', notes: '', date: '2027-01-01', startTime: '10:00', dueTime: '12:00', reminderMinutesBefore: 10, duration: 30, priority: 'high', status: 'todo', project: 'Work', createdAt: 1 };

describe('getReminderDecision', () => {
  it('returns a reminder inside the configured lead window', () => {
    expect(getReminderDecision(task, '2027-01-01', 710)).toMatchObject({ overdue: false, body: 'Export video is due at 12:00.' });
  });
  it('marks a task overdue at or after its due time', () => {
    expect(getReminderDecision(task, '2027-01-01', 720)?.overdue).toBe(true);
  });
  it('does not remind for completed, other-day, or early tasks', () => {
    expect(getReminderDecision({ ...task, status: 'done' }, '2027-01-01', 720)).toBeNull();
    expect(getReminderDecision(task, '2027-01-02', 720)).toBeNull();
    expect(getReminderDecision(task, '2027-01-01', 700)).toBeNull();
  });
  it('rejects malformed due times', () => {
    expect(getReminderDecision({ ...task, dueTime: '25:99' }, '2027-01-01', 800)).toBeNull();
    expect(getReminderDecision({ ...task, dueTime: '9:00' }, '2027-01-01', 800)).toBeNull();
  });
  it('clamps reminder lead and creates a stable de-duplication key', () => {
    const decision = getReminderDecision({ ...task, reminderMinutesBefore: 5000 }, '2027-01-01', 0);
    expect(decision?.key).toBe('lifeos-reminder-t1-2027-01-01-12:00-1440');
  });
});
