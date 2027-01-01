
export type TaskStatus = 'todo' | 'doing' | 'done';

export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface Task {
  id: string;
  title: string;
  notes: string;
  date: string;
  startTime: string;
  dueTime?: string;
  reminderMinutesBefore?: number;
  duration: number;
  priority: Priority;
  status: TaskStatus;
  project: string;
  createdAt: number;
  recurrence?: 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';
  repeatEvery?: number;
  recurrenceDays?: number[];
  nextOccurrenceCreated?: boolean;
  fixedTime?: boolean;
  actualStartedAt?: number;
  actualFinishedAt?: number;
  actualDurationMinutes?: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  deadline: string;
  status: 'active' | 'completed' | 'paused';
}

export interface UserSettings {
  wakeTime: string;
  sleepTime: string;
  language: string;
  dailyWorkHours: number;
}
