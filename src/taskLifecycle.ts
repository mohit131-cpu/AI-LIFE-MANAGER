import type { Task } from './types';

const formatLocalDate = (date: Date) => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0')
].join('-');

export function getNextOccurrenceDate(task: Task): string | null {
  const frequency = task.recurrence || 'none';
  if (frequency === 'none') return null;

  const nextDate = new Date(task.date + 'T12:00:00');
  if (!Number.isFinite(nextDate.getTime())) return null;

  const interval = Math.max(1, Math.min(365, Math.floor(task.repeatEvery || 1)));

  if (frequency === 'daily') {
    nextDate.setDate(nextDate.getDate() + interval);
  } else if (frequency === 'weekly') {
    nextDate.setDate(nextDate.getDate() + 7 * interval);
  } else if (frequency === 'monthly') {
    const day = nextDate.getDate();
    nextDate.setDate(1);
    nextDate.setMonth(nextDate.getMonth() + interval);
    const lastDay = new Date(nextDate.getFullYear(), nextDate.getMonth() + 1, 0).getDate();
    nextDate.setDate(Math.min(day, lastDay));
  } else if (frequency === 'custom') {
    const allowed = [...new Set((task.recurrenceDays || []).filter(day => Number.isInteger(day) && day >= 1 && day <= 7))];
    if (!allowed.length) return null;
    for (let i = 0; i < 7; i += 1) {
      nextDate.setDate(nextDate.getDate() + 1);
      const weekday = nextDate.getDay() === 0 ? 7 : nextDate.getDay();
      if (allowed.includes(weekday)) return formatLocalDate(nextDate);
    }
    return null;
  }

  return formatLocalDate(nextDate);
}

export function toggleTaskWithRecurrence(
  tasks: Task[],
  taskId: string,
  createId: () => string,
  createdAt = Date.now()
): Task[] {
  const current = tasks.find(task => task.id === taskId);
  if (!current) return tasks;

  if (current.status === 'done') {
    return tasks.map(task => task.id === taskId ? { ...task, status: 'todo' } : task);
  }

  const completed: Task = { ...current, status: 'done' };
  const nextDate = current.nextOccurrenceCreated ? null : getNextOccurrenceDate(current);
  if (!nextDate) {
    return tasks.map(task => task.id === taskId ? completed : task);
  }

  const nextTask: Task = {
    ...current,
    id: createId(),
    date: nextDate,
    status: 'todo',
    createdAt,
    nextOccurrenceCreated: false
  };

  return [
    ...tasks.map(task => task.id === taskId ? { ...completed, nextOccurrenceCreated: true } : task),
    nextTask
  ];
}


export function carryForwardOverdueTasks(tasks: Task[], runDate: string): Task[] {
  let changed = false;
  const next = tasks.map(task => {
    const recurring = task.recurrence && task.recurrence !== 'none';
    if (task.date >= runDate || task.status === 'done' || recurring) return task;

    changed = true;
    const carryNote = `[Carried forward from ${task.date}]`;
    const notes = (task.notes || '').includes(carryNote)
      ? (task.notes || '')
      : [task.notes, carryNote].filter(Boolean).join('\\n');

    return { ...task, date: runDate, notes };
  });
  return changed ? next : tasks;
}
