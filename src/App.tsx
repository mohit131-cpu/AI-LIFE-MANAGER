
import { useEffect, useMemo, useState } from 'react';
import {
  Activity, CalendarDays, CheckCircle2, Circle, Pencil,
  Clock3, LayoutDashboard, Plus, Search, Settings,
  Sparkles, Target, Trash2, FolderKanban, X
} from 'lucide-react';

import type { Task, Priority, Project } from './types';
import { carryForwardOverdueTasks, toggleTaskWithRecurrence } from './taskLifecycle';
import { getReminderDecision } from './reminders';
import { parseLifeOSBackup } from './backup';
import { loadOrMigrateLifeOSData, writeLifeOSData } from './storage';
import { startVoiceCapture } from './voice';
import { buildDailyPlan, buildWeeklyPlanSummary } from './planning';
import { analyzeLife, type AnalyticsGoal } from './analytics';
import { getDailyRoutineReminder, type AutomationPreferences } from './automation';
import AITaskAssistant from './ai/AITaskAssistant';
import { HttpSyncTransport, isLifeOSData } from './syncClient';
import { createSyncSnapshot, syncLifeOS, type RemoteSnapshot } from './sync';
import { getProactiveAutomationSignals } from './proactiveAutomation';
import {
  buildDailySchedule,
  DEFAULT_WAKE_TIME,
  DEFAULT_SLEEP_TIME,
  DEFAULT_BREAK_MINUTES
} from './scheduler';

const today = () => new Date().toLocaleDateString('en-CA');

type Goal = {
  id: string;
  title: string;
  category: string;
  target: number;
  current: number;
  unit: string;
  deadline: string;
  status: 'active' | 'completed';
  createdAt: number;
};

const defaultSettings = {
  wakeTime: DEFAULT_WAKE_TIME,
  sleepTime: DEFAULT_SLEEP_TIME,
  breakMinutes: DEFAULT_BREAK_MINUTES
};

const initialTasks: Task[] = [
  {
    id: '1',
    title: 'Plan daily priorities',
    notes: '',
    date: today(),
    startTime: '10:00',
    duration: 20,
    priority: 'high',
    status: 'todo',
    project: 'Personal',
    createdAt: Date.now()
  },
  {
    id: '2',
    title: 'Review client video edits',
    notes: '',
    date: today(),
    startTime: '10:30',
    duration: 60,
    priority: 'urgent',
    status: 'todo',
    project: 'Motion Klicks',
    createdAt: Date.now()
  },
  {
    id: '3',
    title: 'Deep work editing session',
    notes: '',
    date: today(),
    startTime: '11:45',
    duration: 120,
    priority: 'high',
    status: 'doing',
    project: 'Motion Klicks',
    createdAt: Date.now()
  }
];

function App() {
  const [syncEndpoint, setSyncEndpoint] = useState(() => localStorage.getItem('lifeos-sync-endpoint') || '');
  const [syncToken, setSyncToken] = useState(() => localStorage.getItem('lifeos-sync-token') || '');
  const [syncStatus, setSyncStatus] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncConflict, setSyncConflict] = useState<RemoteSnapshot | null>(null);
  const [lastSyncedRevision, setLastSyncedRevision] = useState(() => localStorage.getItem('lifeos-sync-revision'));
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [proactiveEnabled, setProactiveEnabled] = useState(() => localStorage.getItem('lifeos-proactive-automation') !== 'false');
  const [automationPreferences, setAutomationPreferences] = useState<AutomationPreferences>(() => {
    try {
      const saved = localStorage.getItem('lifeos-automation-preferences');
      const parsed = saved ? JSON.parse(saved) : {};
      return {
        morningEnabled: parsed.morningEnabled !== false,
        morningTime: typeof parsed.morningTime === 'string' ? parsed.morningTime : '10:15',
        eveningEnabled: parsed.eveningEnabled !== false,
        eveningTime: typeof parsed.eveningTime === 'string' ? parsed.eveningTime : '02:30'
      };
    } catch {
      return { morningEnabled: true, morningTime: '10:15', eveningEnabled: true, eveningTime: '02:30' };
    }
  });

  const [tasks, setTasks] = useState<Task[]>(() => {
    try {
      const saved = localStorage.getItem('lifeos-tasks');
      return saved ? JSON.parse(saved) : initialTasks;
    } catch {
      return initialTasks;
    }
  });

  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('lifeos-settings');
      if (!saved) return defaultSettings;

      const parsed = JSON.parse(saved);

      return {
        wakeTime: parsed.wakeTime || defaultSettings.wakeTime,
        sleepTime: parsed.sleepTime || defaultSettings.sleepTime,
        breakMinutes: Number.isFinite(Number(parsed.breakMinutes))
          ? Math.min(120, Math.max(0, Number(parsed.breakMinutes)))
          : defaultSettings.breakMinutes
      };
    } catch {
      return defaultSettings;
    }
  });

  const [projects, setProjects] = useState<Project[]>(() => {
    try {
      const saved = localStorage.getItem('lifeos-projects');
      return saved ? JSON.parse(saved) : [
        { id: 'motion-klicks', name: 'Motion Klicks', description: 'Agency operations and client work', deadline: '', status: 'active' },
        { id: 'personal', name: 'Personal', description: 'Personal tasks and life admin', deadline: '', status: 'active' }
      ];
    } catch {
      return [];
    }
  });
  const [goals, setGoals] = useState<Goal[]>(() => {
    try {
      const saved = localStorage.getItem('lifeos-goals');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState('Personal');
  const [goalTarget, setGoalTarget] = useState(30);
  const [goalCurrent, setGoalCurrent] = useState(0);
  const [goalUnit, setGoalUnit] = useState('days');
  const [goalDeadline, setGoalDeadline] = useState('');

  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectDeadline, setProjectDeadline] = useState('');
  const [projectStatus, setProjectStatus] = useState<Project['status']>('active');

  const [active, setActive] = useState('Overview');
  const [calendarDate, setCalendarDate] = useState(today());
  const [calendarView, setCalendarView] = useState<'month' | 'week'>('month');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState('all');
  const [taskProjectFilter, setTaskProjectFilter] = useState('all');
  const [taskPriorityFilter, setTaskPriorityFilter] = useState('all');
  const [taskSort, setTaskSort] = useState('date');
  const [title, setTitle] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('');
  const [taskDate, setTaskDate] = useState(today());
  const [project, setProject] = useState('Personal');
  const [priority, setPriority] = useState<Priority>('medium');
  const [duration, setDuration] = useState(30);
  const [fixedTime, setFixedTime] = useState(false);
  const [fixedStartTime, setFixedStartTime] = useState('10:00');
  const [dueTime, setDueTime] = useState('');
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState(10);
  const [showForm, setShowForm] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskNotes, setTaskNotes] = useState('');
  const [recurrence, setRecurrence] = useState<Task['recurrence']>('none');
  const [repeatEvery, setRepeatEvery] = useState(1);
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([1, 3, 5]);

  // Hydrate from IndexedDB, migrating legacy localStorage data on first launch.
  useEffect(() => {
    let active = true;
    const defaults = { tasks: initialTasks, projects: [
      { id: 'motion-klicks', name: 'Motion Klicks', description: 'Agency operations and client work', deadline: '', status: 'active' as const },
      { id: 'personal', name: 'Personal', description: 'Personal tasks and life admin', deadline: '', status: 'active' as const }
    ], goals: [], settings: defaultSettings };
    loadOrMigrateLifeOSData(localStorage, defaults).then(({ data }) => {
      if (!active) return;
      setTasks(data.tasks);
      setProjects(data.projects);
      setGoals(data.goals);
      setSettings(data.settings);
      setStorageReady(true);
    }).catch(error => {
      console.error('LifeOS storage initialization failed:', error);
      if (!active) return;
      setStorageError('Local database could not be opened. Your existing browser data has been kept.');
      setStorageReady(true);
    });
    return () => { active = false; };
  }, []);

  // Persist one consistent snapshot. Keep legacy keys as a recovery/export fallback.
  useEffect(() => {
    if (!storageReady) return;
    const snapshot = { tasks, projects, goals, settings };
    try {
      localStorage.setItem('lifeos-tasks', JSON.stringify(tasks));
      localStorage.setItem('lifeos-projects', JSON.stringify(projects));
      localStorage.setItem('lifeos-goals', JSON.stringify(goals));
      localStorage.setItem('lifeos-settings', JSON.stringify(settings));
    } catch (error) {
      console.error('Legacy recovery copy could not be updated:', error);
    }
    writeLifeOSData(snapshot).catch(error => {
      console.error('LifeOS IndexedDB save failed:', error);
      setStorageError('A database save failed. Your legacy browser backup is still retained.');
    });
  }, [storageReady, tasks, projects, goals, settings]);

  useEffect(() => {
    try { localStorage.setItem('lifeos-proactive-automation', String(proactiveEnabled)); }
    catch (error) { console.error('Proactive automation preference could not be saved:', error); }
  }, [proactiveEnabled]);

  useEffect(() => {
    try { localStorage.setItem('lifeos-automation-preferences', JSON.stringify(automationPreferences)); }
    catch (error) { console.error('Automation preferences could not be saved:', error); }
  }, [automationPreferences]);

  // Daily routine notifications are local and run while LifeOS is open.
  useEffect(() => {
    const checkRoutineReminders = () => {
      if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
      const now = new Date();
      const currentDate = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      const reminder = getDailyRoutineReminder(automationPreferences, currentDate, currentMinutes);
      if (!reminder || localStorage.getItem(reminder.key)) return;
      try {
        new Notification(reminder.title, { body: reminder.body, tag: reminder.key });
        localStorage.setItem(reminder.key, 'sent');
      } catch (error) { console.error('Daily routine notification failed:', error); }
    };
    checkRoutineReminders();
    const timer = window.setInterval(checkRoutineReminders, 15000);
    return () => window.clearInterval(timer);
  }, [automationPreferences]);

  // Proactive nudges are generated locally and deduplicated once per date.
  useEffect(() => {
    const notifySignals = () => {
      if (!proactiveEnabled) return;
      if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
      const date = today();
      const signals = getProactiveAutomationSignals(tasks, goals, date);
      signals.filter(signal => signal.kind !== 'focus').forEach(signal => {
        const key = `lifeos-auto-signal-${signal.id}`;
        if (localStorage.getItem(key)) return;
        try {
          new Notification(`LifeOS · ${signal.title}`, { body: signal.message, tag: key });
          localStorage.setItem(key, 'sent');
        } catch (error) { console.error('Proactive automation notification failed:', error); }
      });
    };
    notifySignals();
    const timer = window.setInterval(notifySignals, 60000);
    return () => window.clearInterval(timer);
  }, [tasks, goals, proactiveEnabled]);

  // Browser reminders are delivered while this app is open. Missed deadlines
  // are surfaced as overdue notifications when the app is reopened.
  useEffect(() => {
    const checkReminders = () => {
      if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
      const now = new Date();
      const currentDate = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      tasks.forEach(task => {
        const decision = getReminderDecision(task, currentDate, currentMinutes);
        if (!decision || localStorage.getItem(decision.key)) return;
        try {
          new Notification(decision.overdue ? 'LifeOS · Task overdue' : 'LifeOS · Upcoming task', {
            body: decision.body,
            tag: decision.key
          });
          localStorage.setItem(decision.key, 'sent');
        } catch (error) {
          console.error('Reminder notification failed:', error);
        }
      });;
    };
    checkReminders();
    const timer = window.setInterval(checkReminders, 15000);
    return () => window.clearInterval(timer);
  }, [tasks]);

  // Carry overdue one-off tasks forward once per local calendar day.
  // Use a per-task date check so rerenders and StrictMode cannot duplicate work.
  useEffect(() => {
    if (!storageReady) return;
    const runDate = today();
    const markerKey = 'lifeos-last-overdue-carry-forward';

    try {
      if (localStorage.getItem(markerKey) === runDate) return;

      setTasks(current => carryForwardOverdueTasks(current, runDate));
      localStorage.setItem(markerKey, runDate);
    } catch (error) {
      console.error('Overdue carry-forward could not be completed:', error);
    }
  }, [storageReady]);


  const todayTasks = tasks.filter(task => task.date === today());

  const completed = todayTasks.filter(
    task => task.status === 'done'
  ).length;

  const progress = todayTasks.length
    ? Math.round((completed / todayTasks.length) * 100)
    : 0;

  const dailySchedule = useMemo(
    () => buildDailySchedule(tasks, today(), settings),
    [tasks, settings]
  );

  const dailyPlan = useMemo(
    () => buildDailyPlan(tasks, today(), settings),
    [tasks, settings]
  );

  const weeklyPlan = useMemo(
    () => buildWeeklyPlanSummary(tasks, today()),
    [tasks]
  );

  const automationSignals = useMemo(
    () => getProactiveAutomationSignals(tasks, goals, today()),
    [tasks, goals]
  );

  const filteredTasks = useMemo(() => {
    const priorityRank = { urgent: 0, high: 1, medium: 2, low: 3 };
    return tasks.filter(task => {
      const query = search.trim().toLowerCase();
      const matchesSearch = !query || [task.title, task.notes, task.project].some(value => (value || '').toLowerCase().includes(query));
      const matchesPage = active !== 'Today' || task.date === today();
      const matchesStatus = taskStatusFilter === 'all' || task.status === taskStatusFilter;
      const matchesProject = taskProjectFilter === 'all' || task.project === taskProjectFilter;
      const matchesPriority = taskPriorityFilter === 'all' || task.priority === taskPriorityFilter;
      return matchesSearch && matchesPage && matchesStatus && matchesProject && matchesPriority;
    }).slice().sort((a, b) => {
      if (taskSort === 'priority') return priorityRank[a.priority] - priorityRank[b.priority] || a.date.localeCompare(b.date);
      if (taskSort === 'duration') return b.duration - a.duration;
      if (taskSort === 'newest') return b.createdAt - a.createdAt;
      if (taskSort === 'oldest') return a.createdAt - b.createdAt;
      return a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime);
    });
  }, [tasks, search, active, taskStatusFilter, taskProjectFilter, taskPriorityFilter, taskSort]);

  const enableNotifications = async () => {
    if (!('Notification' in window)) {
      globalThis.alert('This browser does not support notifications.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') globalThis.alert('Notifications were not enabled. Allow them in your browser settings.');
  };

  const captureTaskByVoice = () => {
    const stop = startVoiceCapture(transcript => { setTitle(current => current ? current + ' ' + transcript : transcript); setVoiceStatus('Voice captured'); }, message => setVoiceStatus(message));
    if (stop) setVoiceStatus('Listening… speak your task');
  };

  const saveSyncConfig = (endpoint: string, token: string) => {
    setSyncEndpoint(endpoint);
    setSyncToken(token);
    localStorage.setItem('lifeos-sync-endpoint', endpoint);
    localStorage.setItem('lifeos-sync-token', token);
    setSyncStatus('Sync settings saved on this device.');
  };

  const runSync = async (direction: 'automatic' | 'upload' | 'download' = 'automatic') => {
    setSyncBusy(true);
    setSyncStatus('');
    try {
      const transport = new HttpSyncTransport(syncEndpoint, syncToken);
      const local = createSyncSnapshot({ tasks, projects, goals, settings }, Date.now());
      const result = await syncLifeOS(local, transport, lastSyncedRevision, direction);
      if (result.status === 'conflict') {
        setSyncConflict(result.remote);
        setSyncStatus('Conflict detected. Your local and cloud copies are both preserved. Choose which copy to keep.');
      } else if (result.status === 'downloaded' && isLifeOSData(result.snapshot.data)) {
        setTasks(result.snapshot.data.tasks);
        setProjects(result.snapshot.data.projects);
        setGoals(result.snapshot.data.goals);
        setSettings(result.snapshot.data.settings);
        setLastSyncedRevision(result.snapshot.revision);
        localStorage.setItem('lifeos-sync-revision', result.snapshot.revision);
        setSyncStatus('Cloud data downloaded. Local data will now be saved to this device.');
      } else if (result.status === 'uploaded') {
        setLastSyncedRevision(result.snapshot.revision);
        localStorage.setItem('lifeos-sync-revision', result.snapshot.revision);
        setSyncConflict(null);
        setSyncStatus('This device is now synced to the cloud.');
      } else {
        if (result.snapshot) {
          setLastSyncedRevision(result.snapshot.revision);
          localStorage.setItem('lifeos-sync-revision', result.snapshot.revision);
        }
        setSyncStatus('Your data is already up to date.');
      }
    } catch (error) {
      setSyncStatus(error instanceof Error ? error.message : 'Sync failed. Please try again.');
    } finally {
      setSyncBusy(false);
    }
  };

  const resolveSyncConflict = async (choice: 'local' | 'remote') => {
    if (!syncConflict) return;
    if (choice === 'remote') {
      if (!isLifeOSData(syncConflict.data)) { setSyncStatus('The cloud snapshot is invalid and cannot be restored.'); return; }
      setTasks(syncConflict.data.tasks);
      setProjects(syncConflict.data.projects);
      setGoals(syncConflict.data.goals);
      setSettings(syncConflict.data.settings);
      setLastSyncedRevision(syncConflict.revision);
      localStorage.setItem('lifeos-sync-revision', syncConflict.revision);
      setSyncConflict(null);
      setSyncStatus('Cloud copy selected and restored on this device.');
      return;
    }
    await runSync('upload');
  };

  const addAITask = (task: Task) => {
    setTasks(current => [task, ...current]);
  };

  const addTask = () => {
    if (!title.trim() || duration < 5 || !taskDate) return;

    if (editingTaskId) {
      setTasks(prev => prev.map(task => task.id === editingTaskId
        ? { ...task, title: title.trim(), notes: taskNotes.trim(), date: taskDate, dueTime: dueTime || undefined, reminderMinutesBefore, duration, priority, project, recurrence, repeatEvery, recurrenceDays, fixedTime, startTime: fixedTime ? fixedStartTime : settings.wakeTime }
        : task
      ));
      setEditingTaskId(null);
      setTitle('');
      setTaskNotes('');
      setDueTime('');
      setReminderMinutesBefore(10);
      setRecurrence('none');
      setRepeatEvery(1);
      setTaskDate(today());
      setProject('Personal');
      setPriority('medium');
      setDuration(30);
      setShowForm(false);
      return;
    }

    const newTask: Task = {
      id: crypto.randomUUID(),
      title: title.trim(),
      notes: taskNotes.trim(),
      date: taskDate,
      startTime: fixedTime ? fixedStartTime : settings.wakeTime,
      dueTime: dueTime || undefined,
      reminderMinutesBefore,
      duration,
      priority,
      status: 'todo',
      project,
      createdAt: Date.now(),
      recurrence,
      repeatEvery,
      recurrenceDays,
      fixedTime
    };

    setTasks(prev => [newTask, ...prev]);
    setTitle('');
    setTaskNotes('');
    setDueTime('');
    setReminderMinutesBefore(10);
    setRecurrence('none');
    setRepeatEvery(1);
    setTaskDate(today());
    setProject('Personal');
    setPriority('medium');
    setDuration(30);
    setShowForm(false);
  };

  const openTaskEditor = (task: Task) => {
    setEditingTaskId(task.id);
    setTitle(task.title);
    setTaskNotes(task.notes || '');
    setDueTime(task.dueTime || '');
    setReminderMinutesBefore(task.reminderMinutesBefore ?? 10);
    setRecurrence(task.recurrence || 'none');
    setRepeatEvery(task.repeatEvery || 1);
    setRecurrenceDays(task.recurrenceDays || [1, 3, 5]);
    setTaskDate(task.date);
    setProject(task.project);
    setPriority(task.priority);
    setDuration(task.duration);
    setFixedTime(Boolean(task.fixedTime));
    setFixedStartTime(task.startTime || settings.wakeTime);
    setShowForm(true);
  };

  const toggleTask = (id: string) => {
    setTasks(prev => toggleTaskWithRecurrence(prev, id, () => crypto.randomUUID(), Date.now()));
  };

  const deleteTask = (id: string) => {
    if (window.confirm('Delete this task?')) setTasks(prev => prev.filter(task => task.id !== id));
  };

  const exportBackup = () => {
    const backup = { app: 'LifeOS', version: 1, exportedAt: new Date().toISOString(), tasks, projects, goals, settings, automationPreferences };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lifeos-backup-${today()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importBackup = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = parseLifeOSBackup(await file.text());
      if (!window.confirm('Import this backup and replace the current data on this device?')) return;
      setTasks(parsed.tasks);
      setProjects(parsed.projects);
      setGoals(Array.isArray(parsed.goals) ? parsed.goals : []);
      if (parsed.automationPreferences) setAutomationPreferences(parsed.automationPreferences);
      if (parsed.settings && typeof parsed.settings === 'object') setSettings({
        wakeTime: parsed.settings.wakeTime || defaultSettings.wakeTime,
        sleepTime: parsed.settings.sleepTime || defaultSettings.sleepTime,
        breakMinutes: Math.min(120, Math.max(0, Number(parsed.settings.breakMinutes) || 0))
      });
      window.alert('LifeOS backup restored successfully.');
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not read this backup.');
    }
  };

  const saveGoal = () => {
    const clean = goalTitle.trim();
    if (!clean || goalTarget <= 0) return;
    setGoals(items => [...items, {
      id: crypto.randomUUID(),
      title: clean,
      category: goalCategory,
      target: goalTarget,
      current: Math.min(goalTarget, Math.max(0, goalCurrent)),
      unit: goalUnit.trim() || 'units',
      deadline: goalDeadline,
      status: goalCurrent >= goalTarget ? 'completed' : 'active',
      createdAt: Date.now()
    }]);
    setGoalTitle('');
    setGoalTarget(30);
    setGoalCurrent(0);
    setGoalDeadline('');
    setGoalFormOpen(false);
  };

  const updateGoalProgress = (id: string, value: number) => {
    setGoals(items => items.map(goal => goal.id === id
      ? { ...goal, current: Math.min(goal.target, Math.max(0, value)), status: value >= goal.target ? 'completed' : 'active' }
      : goal
    ));
  };

  const deleteGoal = (id: string) => {
    if (window.confirm('Delete this goal?')) setGoals(items => items.filter(goal => goal.id !== id));
  };

  const weekStart = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  })();
  const weeklyTasks = tasks.filter(task => {
    const d = new Date(task.date + 'T00:00:00');
    return d >= weekStart && d <= new Date();
  });
  const weeklyCompleted = weeklyTasks.filter(task => task.status === 'done').length;
  const weeklyMinutes = weeklyTasks.filter(task => task.status === 'done').reduce((sum, task) => sum + task.duration, 0);
  const completionRate = weeklyTasks.length ? Math.round(weeklyCompleted / weeklyTasks.length * 100) : 0;

  const lifeAnalytics = useMemo(
    () => analyzeLife(tasks, goals as AnalyticsGoal[], today()),
    [tasks, goals]
  );

  const selectedCalendarDate = new Date(calendarDate + 'T12:00:00');
  const monthStart = new Date(selectedCalendarDate.getFullYear(), selectedCalendarDate.getMonth(), 1);
  const calendarGridStart = new Date(monthStart);
  calendarGridStart.setDate(monthStart.getDate() - ((monthStart.getDay() + 6) % 7));
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(calendarGridStart);
    date.setDate(calendarGridStart.getDate() + index);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-');
  });
  const weekStartDate = new Date(selectedCalendarDate);
  weekStartDate.setDate(selectedCalendarDate.getDate() - ((selectedCalendarDate.getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStartDate);
    date.setDate(weekStartDate.getDate() + index);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-');
  });
  const dateTasks = tasks.filter(task => task.date === calendarDate);
  const overdueTasks = tasks.filter(task => task.date < today() && task.status !== 'done');
  const formatCalendarDate = (value: string) => new Date(value + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const moveTaskToDate = (taskId: string, targetDate: string) => {
    if (!taskId || !targetDate) return;
    setTasks(current => current.map(task => task.id === taskId ? { ...task, date: targetDate } : task));
    setDraggedTaskId(null);
  };

  const openProjectForm = (item?: Project) => {
    setEditingProjectId(item?.id ?? null);
    setProjectName(item?.name ?? '');
    setProjectDescription(item?.description ?? '');
    setProjectDeadline(item?.deadline ?? '');
    setProjectStatus(item?.status ?? 'active');
    setProjectFormOpen(true);
  };

  const saveProject = () => {
    const cleanName = projectName.trim();
    if (!cleanName) return;

    const duplicate = projects.some(p =>
      p.name.toLowerCase() === cleanName.toLowerCase() && p.id !== editingProjectId
    );
    if (duplicate) {
      window.alert('A project with this name already exists.');
      return;
    }

    if (editingProjectId) {
      const previous = projects.find(p => p.id === editingProjectId);
      setProjects(items => items.map(p => p.id === editingProjectId
        ? { ...p, name: cleanName, description: projectDescription.trim(), deadline: projectDeadline, status: projectStatus }
        : p
      ));
      if (previous && previous.name !== cleanName) {
        setTasks(items => items.map(task =>
          task.project === previous.name ? { ...task, project: cleanName } : task
        ));
      }
    } else {
      setProjects(items => [...items, {
        id: crypto.randomUUID(),
        name: cleanName,
        description: projectDescription.trim(),
        deadline: projectDeadline,
        status: projectStatus
      }]);
    }
    setProjectFormOpen(false);
  };

  const deleteProject = (item: Project) => {
    if (!window.confirm(`Delete "${item.name}"? Existing tasks will be preserved and moved to Personal.`)) return;
    setProjects(items => items.filter(p => p.id !== item.id));
    setTasks(items => items.map(task =>
      task.project === item.name ? { ...task, project: 'Personal' } : task
    ));
  };

  const navItems = [
    { name: 'Overview', icon: LayoutDashboard },
    { name: 'Today', icon: CalendarDays },
    { name: 'Calendar', icon: CalendarDays },
    { name: 'Projects', icon: FolderKanban },
    { name: 'Insights', icon: Activity },
    { name: 'Goals', icon: Target },
    { name: 'Settings', icon: Settings }
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><Sparkles /></div>
          <div>
            <strong>LifeOS</strong>
            <small>PERSONAL COMMAND CENTER</small>
          </div>
        </div>

        <p className="side-heading">WORKSPACE</p>

        {navItems.map(item => {
          const Icon = item.icon;
          return (
            <button
              key={item.name}
              className={`nav-item ${active === item.name ? 'active' : ''}`}
              onClick={() => setActive(item.name)}
            >
              <Icon size={18} />
              {item.name}
            </button>
          );
        })}

        <div className="sidebar-footer">
          <span className="online-dot" />
          INDEXEDDB LOCAL DATABASE
          <small>Your data stays on this device</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <span className="eyebrow">YOUR PERSONAL OPERATING SYSTEM</span>
            <h1>
              {active === 'Overview'
                ? 'Good day. Let’s make it count.'
                : active}
            </h1>
            <p>
              {new Date().toLocaleDateString('en-IN', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric'
              })}
            </p>
          </div>

          {active !== 'Settings' && (
            <button
              className="primary-button"
              onClick={() => setShowForm(true)}
            >
              <Plus size={17} /> Add task
            </button>
          )}
        </header>

        {storageError && <div className="schedule-alert conflict-alert" role="alert">{storageError}</div>}

        <AITaskAssistant projects={projects} onCreateTask={addAITask} />

        {active === 'Calendar' ? (
          <section className="calendar-page">
            <div className="projects-toolbar">
              <div>
                <span className="eyebrow">PLAN YOUR TIME</span>
                <h2>Calendar</h2>
                <p>Monthly overview, weekly planning and date-wise tasks.</p>
              </div>
              <button className="primary-button" onClick={() => { setTaskDate(calendarDate); setEditingTaskId(null); setTitle(''); setTaskNotes(''); setRecurrence('none'); setRepeatEvery(1); setShowForm(true); }}>
                <Plus size={17} /> Add task
              </button>
            </div>

            <div className="calendar-toolbar">
              <div className="calendar-navigation">
                <button className="secondary-button" onClick={() => {
                  const d = new Date(calendarDate + 'T12:00:00');
                  if (calendarView === 'month') d.setMonth(d.getMonth() - 1);
                  else d.setDate(d.getDate() - 7);
                  setCalendarDate([d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'));
                }}>‹</button>
                <strong>{selectedCalendarDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong>
                <button className="secondary-button" onClick={() => {
                  const d = new Date(calendarDate + 'T12:00:00');
                  if (calendarView === 'month') d.setMonth(d.getMonth() + 1);
                  else d.setDate(d.getDate() + 7);
                  setCalendarDate([d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'));
                }}>›</button>
                <button className="secondary-button" onClick={() => setCalendarDate(today())}>Today</button>
              </div>
              <div className="calendar-view-switch">
                <button className={calendarView === 'month' ? 'active' : ''} onClick={() => setCalendarView('month')}>Month</button>
                <button className={calendarView === 'week' ? 'active' : ''} onClick={() => setCalendarView('week')}>Week</button>
              </div>
            </div>

            {calendarView === 'month' ? (
              <div className="calendar-grid">
                {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => <div className="calendar-weekday" key={day}>{day}</div>)}
                {calendarDays.map(day => {
                  const count = tasks.filter(task => task.date === day).length;
                  const done = tasks.filter(task => task.date === day && task.status === 'done').length;
                  const inMonth = day.slice(0,7) === calendarDate.slice(0,7);
                  return (
                    <button key={day} className={`calendar-day ${inMonth ? '' : 'outside-month'} ${day === calendarDate ? 'selected' : ''} ${day === today() ? 'is-today' : ''} ${draggedTaskId ? 'drop-ready' : ''}`} onClick={() => setCalendarDate(day)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (draggedTaskId) moveTaskToDate(draggedTaskId, day); }}>
                      <span>{Number(day.slice(8,10))}</span>
                      {count > 0 && <small>{done}/{count} tasks</small>}
                      {tasks.filter(task => task.date === day).slice(0, 2).map(task => <span key={task.id} className="calendar-task-chip" draggable onDragStart={e => { e.stopPropagation(); setDraggedTaskId(task.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); }} onDragEnd={() => setDraggedTaskId(null)} onClick={e => { e.stopPropagation(); openTaskEditor(task); }}>{task.title}</span>)}
                      {count > 2 && <small>+{count - 2} more</small>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="week-calendar">
                {weekDays.map(day => {
                  const dayTasks = tasks.filter(task => task.date === day);
                  return (
                    <button key={day} className={`week-day-card ${day === calendarDate ? 'selected' : ''} ${day === today() ? 'is-today' : ''} ${draggedTaskId ? 'drop-ready' : ''}`} onClick={() => setCalendarDate(day)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (draggedTaskId) moveTaskToDate(draggedTaskId, day); }}>
                      <small>{new Date(day + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short' })}</small>
                      <strong>{Number(day.slice(8,10))}</strong>
                      <span>{dayTasks.length} tasks</span>
                      {dayTasks.slice(0,2).map(task => <span key={task.id} className="calendar-task-chip" draggable onDragStart={e => { e.stopPropagation(); setDraggedTaskId(task.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); }} onDragEnd={() => setDraggedTaskId(null)} onClick={e => { e.stopPropagation(); openTaskEditor(task); }}>{task.title}</span>)}
                      <span>{dayTasks.filter(task => task.status === 'done').length} done</span>
                    </button>
                  );
                })}
              </div>
            )}

            <section className="task-section calendar-date-tasks">
              <div className="section-header">
                <div><span className="eyebrow">SELECTED DATE</span><h2>{formatCalendarDate(calendarDate)} · {dateTasks.length} tasks</h2></div>
                <button className="secondary-button" onClick={() => setActive('Today')}>Open task board</button>
              </div>
              {dateTasks.length === 0 ? <div className="empty-state">No tasks scheduled for this date.</div> : dateTasks.map(task => (
                <div className="task-row" key={task.id}>
                  <button className="check-button" onClick={() => toggleTask(task.id)} aria-label="Toggle task">{task.status === 'done' ? <CheckCircle2 /> : <Circle />}</button>
                  <div className="task-info"><strong className={task.status === 'done' ? 'done' : ''}>{task.title}</strong><small>{task.project} · {task.duration} min {task.dueTime ? `· Due ${task.dueTime}` : ''} {task.recurrence && task.recurrence !== 'none' ? '· Repeats ' + task.recurrence : ''}</small></div>
                  <span className={`priority ${task.priority}`}>{task.priority}</span>
                  <button className="delete-button" onClick={() => openTaskEditor(task)} aria-label="Edit task"><Pencil size={15} /></button>
                </div>
              ))}
            </section>

            <section className="task-section">
              <div className="section-header"><div><span className="eyebrow">NEEDS ATTENTION</span><h2>Overdue tasks · {overdueTasks.length}</h2></div></div>
              {overdueTasks.length === 0 ? <div className="empty-state">You're all caught up. No overdue tasks.</div> : overdueTasks.slice(0, 20).map(task => (
                <div className="task-row" key={task.id}>
                  <div className="task-info"><strong>{task.title}</strong><small>{formatCalendarDate(task.date)} · {task.project}</small></div>
                  <button className="secondary-button" onClick={() => { setCalendarDate(today()); setTaskDate(today()); openTaskEditor(task); }}>Reschedule</button>
                </div>
              ))}
            </section>
          </section>
        ) : active === 'Goals' ? (
          <section className="goals-page">
            <div className="projects-toolbar">
              <div>
                <span className="eyebrow">SET DIRECTION · TRACK PROGRESS</span>
                <h2>Your goals</h2>
                <p>Turn bigger outcomes into measurable progress.</p>
              </div>
              <button className="primary-button" onClick={() => setGoalFormOpen(true)}><Plus size={17} /> Add goal</button>
            </div>

            <div className="project-summary-grid">
              <div className="stat-card"><Target /><small>TOTAL GOALS</small><strong>{goals.length}</strong></div>
              <div className="stat-card"><Activity /><small>IN PROGRESS</small><strong>{goals.filter(g => g.status === 'active').length}</strong></div>
              <div className="stat-card"><CheckCircle2 /><small>COMPLETED</small><strong>{goals.filter(g => g.status === 'completed').length}</strong></div>
            </div>

            {goals.length === 0 ? (
              <div className="task-section empty-state">No goals yet. Add a measurable goal to get started.</div>
            ) : (
              <div className="goals-grid">
                {goals.map(goal => {
                  const pct = Math.round(goal.current / goal.target * 100);
                  return (
                    <article className="project-card" key={goal.id}>
                      <div className="project-card-top">
                        <span className={`project-status ${goal.status}`}>{goal.status}</span>
                        <button className="delete-button" onClick={() => deleteGoal(goal.id)} aria-label="Delete goal"><Trash2 size={16} /></button>
                      </div>
                      <h3>{goal.title}</h3>
                      <p className="project-description">{goal.category}{goal.deadline ? ` · Due ${goal.deadline}` : ''}</p>
                      <div className="project-progress-label"><span>Progress</span><strong>{pct}%</strong></div>
                      <div className="project-progress-track"><span style={{ width: `${pct}%` }} /></div>
                      <div className="goal-progress-controls">
                        <span>{goal.current} / {goal.target} {goal.unit}</span>
                        <div>
                          <button className="secondary-button" onClick={() => updateGoalProgress(goal.id, goal.current - 1)} disabled={goal.current <= 0}>−</button>
                          <button className="secondary-button" onClick={() => updateGoalProgress(goal.id, goal.current + 1)} disabled={goal.current >= goal.target}>+</button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {goalFormOpen && (
              <div className="modal-backdrop">
                <div className="task-modal">
                  <div className="section-header"><h2>Create a goal</h2><button className="delete-button" onClick={() => setGoalFormOpen(false)}><X size={18} /></button></div>
                  <label className="project-form-label">Goal title</label>
                  <input value={goalTitle} onChange={e => setGoalTitle(e.target.value)} placeholder="e.g. Publish 30 videos" autoFocus />
                  <label className="project-form-label">Category</label>
                  <select value={goalCategory} onChange={e => setGoalCategory(e.target.value)}><option>Personal</option><option>Business</option><option>Health</option><option>Learning</option><option>Finance</option></select>
                  <div className="goal-form-row">
                    <label className="project-form-label">Target<input type="number" min="1" value={goalTarget} onChange={e => setGoalTarget(Number(e.target.value))} /></label>
                    <label className="project-form-label">Current<input type="number" min="0" value={goalCurrent} onChange={e => setGoalCurrent(Number(e.target.value))} /></label>
                  </div>
                  <label className="project-form-label">Unit</label>
                  <input value={goalUnit} onChange={e => setGoalUnit(e.target.value)} placeholder="days, videos, clients..." />
                  <label className="project-form-label">Deadline</label>
                  <input type="date" value={goalDeadline} onChange={e => setGoalDeadline(e.target.value)} />
                  <div className="modal-actions"><button onClick={() => setGoalFormOpen(false)}>Cancel</button><button className="primary-button" onClick={saveGoal} disabled={!goalTitle.trim() || goalTarget <= 0}>Save goal</button></div>
                </div>
              </div>
            )}
          </section>
        ) : active === 'Insights' ? (
          <section className="insights-page">
            <div className="projects-toolbar">
              <div><span className="eyebrow">LIFE ANALYSIS · PERFORMANCE REVIEW</span><h2>Your life analytics</h2><p>Daily score, weekly/monthly patterns, goal momentum and areas needing attention.</p></div>
            </div>
            <div className="project-summary-grid">
              <div className="stat-card"><Activity /><small>TODAY'S PRODUCTIVITY SCORE</small><strong>{lifeAnalytics.todayScore}/100</strong></div>
              <div className="stat-card"><CheckCircle2 /><small>7-DAY COMPLETION</small><strong>{lifeAnalytics.weekly.completionRate}%</strong></div>
              <div className="stat-card"><CalendarDays /><small>30-DAY COMPLETION</small><strong>{lifeAnalytics.monthly.completionRate}%</strong></div>
            </div>
            <div className="insights-grid">
              <section className="task-section">
                <span className="eyebrow">WEEKLY REVIEW</span><h2>Last 7 days</h2>
                <div className="insight-big-number">{lifeAnalytics.weekly.completed}<small> / {lifeAnalytics.weekly.total}</small></div>
                <div className="project-progress-track insight-track"><span style={{ width: `${lifeAnalytics.weekly.completionRate}%` }} /></div>
                <p className="schedule-note">{lifeAnalytics.weekly.plannedHours.toFixed(1)}h of completed task time (planned-duration estimate). Best day: {lifeAnalytics.bestDay ? new Date(lifeAnalytics.bestDay + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long' }) : 'Not enough data'}.</p>
              </section>
              <section className="task-section">
                <span className="eyebrow">MONTHLY REVIEW</span><h2>Last 30 days</h2>
                <div className="insight-big-number">{lifeAnalytics.monthly.completed}<small> / {lifeAnalytics.monthly.total}</small></div>
                <div className="project-progress-track insight-track"><span style={{ width: `${lifeAnalytics.monthly.completionRate}%` }} /></div>
                <p className="schedule-note">{lifeAnalytics.monthly.plannedHours.toFixed(1)}h of completed task time (planned-duration estimate).</p>
              </section>
            </div>
            <section className="task-section insights-breakdown">
              <div className="section-header"><div><span className="eyebrow">PRODUCTIVITY TREND</span><h2>Daily execution · 7 days</h2></div></div>
              <div className="analytics-trend">
                {lifeAnalytics.dailyTrend.map(day => <div className="analytics-day" key={day.date} title={`${day.completed} of ${day.total} tasks completed`}>
                  <div className="analytics-bar-track"><span style={{ height: `${day.score}%` }} /></div>
                  <strong>{day.score}%</strong><small>{new Date(day.date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short' })}</small>
                </div>)}
              </div>
            </section>
            <div className="insights-grid">
              <section className="task-section">
                <span className="eyebrow">GOAL MOMENTUM</span><h2>Goals progress</h2>
                {lifeAnalytics.goals.length ? lifeAnalytics.goals.map(goal => <div className="breakdown-row" key={goal.id}><div><span>{goal.title}</span><strong>{goal.progress}%</strong></div><div className="project-progress-track"><span style={{ width: `${goal.progress}%` }} /></div></div>) : <p className="schedule-note">Add measurable goals to track long-term progress here.</p>}
              </section>
              <section className="task-section">
                <span className="eyebrow">WEAK AREAS & NEXT ACTIONS</span><h2>What needs attention</h2>
                {lifeAnalytics.weakAreas.length ? <ul className="planning-suggestions">{lifeAnalytics.weakAreas.map(item => <li key={item}>{item}</li>)}</ul> : <p className="schedule-note">No major execution gaps detected in the available task data.</p>}
              </section>
            </div>
            <p className="schedule-note">Accuracy note: LifeOS currently estimates time from task duration. Actual time-spent tracking is not yet available, so these hours are not stopwatch measurements.</p>
          </section>
        ) : active === 'Projects' ? (
          <section className="projects-page">
            <div className="projects-toolbar">
              <div>
                <span className="eyebrow">PLAN · TRACK · COMPLETE</span>
                <h2>Your projects</h2>
                <p>Manage projects, deadlines and related tasks in one place.</p>
              </div>
              <button className="primary-button" onClick={() => openProjectForm()}>
                <Plus size={17} /> New project
              </button>
            </div>

            <div className="project-summary-grid">
              <div className="stat-card"><FolderKanban /><small>ALL PROJECTS</small><strong>{projects.length}</strong></div>
              <div className="stat-card"><Activity /><small>ACTIVE</small><strong>{projects.filter(p => p.status === 'active').length}</strong></div>
              <div className="stat-card"><CheckCircle2 /><small>COMPLETED</small><strong>{projects.filter(p => p.status === 'completed').length}</strong></div>
            </div>

            {projects.length === 0 ? (
              <div className="task-section empty-state">No projects yet. Create your first project.</div>
            ) : (
              <div className="projects-grid">
                {projects.map(item => {
                  const linked = tasks.filter(task => task.project === item.name);
                  const done = linked.filter(task => task.status === 'done').length;
                  const percent = linked.length ? Math.round(done / linked.length * 100) : 0;
                  return (
                    <article className="project-card" key={item.id}>
                      <div className="project-card-top">
                        <span className={`project-status ${item.status}`}>{item.status}</span>
                        <div className="project-actions">
                          <button className="delete-button" onClick={() => openProjectForm(item)} aria-label={`Edit ${item.name}`}><Settings size={16} /></button>
                          <button className="delete-button" onClick={() => deleteProject(item)} aria-label={`Delete ${item.name}`}><Trash2 size={16} /></button>
                        </div>
                      </div>
                      <h3>{item.name}</h3>
                      <p className="project-description">{item.description || 'No description added.'}</p>
                      {item.deadline && <p className="project-deadline"><CalendarDays size={14} /> Deadline: {new Date(item.deadline + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>}
                      <div className="project-progress-label"><span>Task progress</span><strong>{percent}%</strong></div>
                      <div className="project-progress-track"><span style={{ width: `${percent}%` }} /></div>
                      <div className="project-card-footer"><span>{done} of {linked.length} completed</span><span>{linked.length - done} remaining</span></div>
                    </article>
                  );
                })}
              </div>
            )}

            {projectFormOpen && (
              <div className="modal-backdrop">
                <div className="task-modal">
                  <div className="section-header">
                    <h2>{editingProjectId ? 'Edit project' : 'Create project'}</h2>
                    <button className="delete-button" onClick={() => setProjectFormOpen(false)} aria-label="Close"><X size={18} /></button>
                  </div>
                  <label className="project-form-label">Project name</label>
                  <input value={projectName} onChange={e => setProjectName(e.target.value)} placeholder="e.g. Motion Klicks website" autoFocus />
                  <label className="project-form-label">Description</label>
                  <input value={projectDescription} onChange={e => setProjectDescription(e.target.value)} placeholder="What is this project about?" />
                  <label className="project-form-label">Deadline</label>
                  <input type="date" value={projectDeadline} onChange={e => setProjectDeadline(e.target.value)} />
                  <label className="project-form-label">Status</label>
                  <select value={projectStatus} onChange={e => setProjectStatus(e.target.value as Project['status'])}>
                    <option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option>
                  </select>
                  <div className="modal-actions">
                    <button onClick={() => setProjectFormOpen(false)}>Cancel</button>
                    <button className="primary-button" onClick={saveProject} disabled={!projectName.trim()}>Save project</button>
                  </div>
                </div>
              </div>
            )}
          </section>
        ) : active === 'Settings' ? (
          <section className="task-section settings-section">
            <div className="section-header">
              <div>
                <span className="eyebrow">PERSONAL PREFERENCES</span>
                <h2>Your daily routine</h2>
              </div>
              <Settings size={22} />
            </div>

            <p className="schedule-note">
              Set your normal sleep and wake-up routine.
              Your suggested daily schedule will use these settings.
            </p>

            <div className="settings-grid">
              <label>
                <span>Wake-up time</span>
                <input
                  type="time"
                  value={settings.wakeTime}
                  onChange={e => setSettings(prev => ({
                    ...prev,
                    wakeTime: e.target.value
                  }))}
                />
              </label>

              <label>
                <span>Sleep time</span>
                <input
                  type="time"
                  value={settings.sleepTime}
                  onChange={e => setSettings(prev => ({
                    ...prev,
                    sleepTime: e.target.value
                  }))}
                />
              </label>

              <label>
                <span>Break between tasks (minutes)</span>
                <input
                  type="number"
                  min="0"
                  max="120"
                  value={settings.breakMinutes}
                  onChange={e => setSettings(prev => ({
                    ...prev,
                    breakMinutes: Math.min(
                      120,
                      Math.max(0, Number(e.target.value))
                    )
                  }))}
                />
              </label>
            </div>

            <div className="settings-summary">
              <strong>Task notifications</strong>
              <p>{'Notification' in window ? `Browser permission: ${Notification.permission}` : 'Notifications are not supported in this browser.'}</p>
              <button className="secondary-button" onClick={enableNotifications}>Enable browser notifications</button>
              <p>LifeOS checks reminders every 15 seconds while open. If you reopen the app after a deadline, it shows an overdue notification. Background alerts while the app is closed require a push-notification service.</p>
            </div>

            <div className="settings-summary sync-settings">
              <strong>Cross-device sync</strong>
              <p>Connect a private sync gateway to move your LifeOS data between devices. Use the same gateway URL and access token on each device.</p>
              <label>Sync gateway URL<input type="url" value={syncEndpoint} onChange={e => saveSyncConfig(e.target.value, syncToken)} placeholder="https://your-sync-worker.workers.dev" /></label>
              <label>Private sync access token<input type="password" autoComplete="new-password" value={syncToken} onChange={e => saveSyncConfig(syncEndpoint, e.target.value)} placeholder="Enter the same secret on both devices" /></label>
              <div className="sync-actions">
                <button className="secondary-button" disabled={syncBusy || !syncEndpoint || !syncToken} onClick={() => void runSync('automatic')}>{syncBusy ? 'Syncing…' : 'Sync now'}</button>
                <button className="secondary-button" disabled={syncBusy || !syncEndpoint || !syncToken} onClick={() => void runSync('download')}>Download cloud copy</button>
              </div>
              {syncStatus && <p role="status">{syncStatus}</p>}
              {syncConflict && <div className="sync-conflict"><strong>Two different versions found</strong><p>Keep the copy from this device or replace it with the cloud copy. No automatic merge is performed.</p><div className="sync-actions"><button className="secondary-button" disabled={syncBusy} onClick={() => void resolveSyncConflict('local')}>Keep this device</button><button className="secondary-button" disabled={syncBusy} onClick={() => void resolveSyncConflict('remote')}>Use cloud copy</button></div></div>}
              <small>Sync is optional. Your local database remains available. The access token is stored in this browser and grants access to your cloud snapshot; keep it private. Cloud data is not end-to-end encrypted.</small>
            </div>

            <div className="settings-summary automation-settings">
              <strong>Proactive task and goal nudges</strong>
              <p>LifeOS can surface overdue tasks, work-in-progress that has gone quiet, approaching goal deadlines and a Sunday weekly review.</p>
              <div className="automation-preference-row">
                <label><input type="checkbox" checked={proactiveEnabled} onChange={e => setProactiveEnabled(e.target.checked)} /> Enable proactive insights and notifications</label>
              </div>
              <small>Insights appear on Overview. Notifications require browser permission and LifeOS to be open.</small>
            </div>

            <div className="settings-summary automation-settings">
              <strong>Automated daily check-ins</strong>
              <p>Choose when LifeOS nudges you to plan your day and review your progress. These reminders run while the app is open.</p>
              <div className="automation-preference-row">
                <label><input type="checkbox" checked={automationPreferences.morningEnabled} onChange={e => setAutomationPreferences(prev => ({ ...prev, morningEnabled: e.target.checked }))} /> Morning planning reminder</label>
                <input aria-label="Morning reminder time" type="time" value={automationPreferences.morningTime} onChange={e => setAutomationPreferences(prev => ({ ...prev, morningTime: e.target.value }))} />
              </div>
              <div className="automation-preference-row">
                <label><input type="checkbox" checked={automationPreferences.eveningEnabled} onChange={e => setAutomationPreferences(prev => ({ ...prev, eveningEnabled: e.target.checked }))} /> Night review reminder</label>
                <input aria-label="Night review reminder time" type="time" value={automationPreferences.eveningTime} onChange={e => setAutomationPreferences(prev => ({ ...prev, eveningTime: e.target.value }))} />
              </div>
              <small>Morning: review priorities and schedule. Night: close open tasks and review the day.</small>
            </div>

            <div className="settings-summary">
              <strong>Your routine</strong>
              <p>
                Wake up: {settings.wakeTime} · Sleep: {settings.sleepTime}
              </p>
              <p>
                Break between scheduled tasks: {settings.breakMinutes} minutes
              </p>
              <span>Settings save automatically on this device.</span>
            </div>

            <div className="backup-tools">
              <div><strong>Data backup</strong><p>Export or restore your tasks, projects, goals and settings.</p></div>
              <button className="secondary-button" onClick={exportBackup}>Export backup</button>
              <label className="secondary-button import-backup-button">Import backup
                <input type="file" accept="application/json,.json" onChange={e => { void importBackup(e.target.files?.[0]); e.currentTarget.value = ''; }} />
              </label>
            </div>

            <button
              className="secondary-button"
              onClick={() => setSettings(defaultSettings)}
            >
              Reset to default
            </button>
          </section>
        ) : (
          <>
            {active === 'Overview' && (
              <>
                <section className="hero">
                  <div>
                    <span className="hero-label">
                      <Sparkles size={15} /> YOUR DAY, IN CONTROL
                    </span>
                    <h2>Focus on what<br />moves life forward.</h2>
                    <p>Capture it. Prioritise it. Get it done.</p>
                  </div>

                  <div className="progress-circle">
                    <strong>{progress}%</strong>
                    <span>COMPLETION</span>
                  </div>
                </section>

                {automationSignals.length > 0 && (
                  <section className="automation-feed">
                    <div className="section-header"><div><span className="eyebrow">PROACTIVE AUTOMATION</span><h2>LifeOS noticed</h2></div><span>{automationSignals.length} insight(s)</span></div>
                    {automationSignals.map(signal => <div className="automation-feed-item" key={signal.id}><strong>{signal.title}</strong><p>{signal.message}</p></div>)}
                  </section>
                )}

                <section className="stats-grid">
                  <div className="stat-card">
                    <CalendarDays />
                    <small>TODAY'S TASKS</small>
                    <strong>{todayTasks.length}</strong>
                  </div>

                  <div className="stat-card">
                    <CheckCircle2 />
                    <small>COMPLETED TODAY</small>
                    <strong>{completed}</strong>
                  </div>

                  <div className="stat-card">
                    <Clock3 />
                    <small>PLANNED FOCUS</small>
                    <strong>
                      {(todayTasks.reduce(
                        (sum, task) => sum + task.duration, 0
                      ) / 60).toFixed(1)}h
                    </strong>
                  </div>
                </section>
              </>
            )}

            <section className="task-section schedule-section">
              <div className="section-header">
                <div>
                  <span className="eyebrow">
                    SMART DAILY PLAN · {settings.wakeTime} — {settings.sleepTime}
                  </span>
                  <h2>Your suggested timeline</h2>
                </div>
                <span className="schedule-capacity">
                  {Math.round(dailySchedule.availableMinutes / 60)}h available
                </span>
              </div>

              <div className="planning-assistant">
                <div className="planning-assistant-heading">
                  <div>
                    <span className="eyebrow">INTELLIGENT PLANNING</span>
                    <h3>{dailyPlan.focusTask ? `Start here: ${dailyPlan.focusTask.title}` : 'Your day is clear'}</h3>
                    <p>{dailyPlan.estimatedMinutes} min planned · {dailyPlan.utilization}% of available time</p>
                  </div>
                  <span className="planning-score">{dailyPlan.utilization}% load</span>
                </div>
                <div className="project-progress-track"><span style={{ width: `${dailyPlan.utilization}%` }} /></div>
                <ul className="planning-suggestions">
                  {dailyPlan.suggestions.map((suggestion, index) => <li key={index}>{suggestion}</li>)}
                </ul>
                <div className="weekly-plan-summary">
                  <strong>Next 7 days</strong>
                  <span>{weeklyPlan.totalPending} pending tasks · {(weeklyPlan.totalMinutes / 60).toFixed(1)}h planned</span>
                  <small>{weeklyPlan.busiestDate ? `Busiest day: ${new Date(weeklyPlan.busiestDate + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}` : 'No upcoming workload yet.'}</small>
                </div>
                {dailyPlan.overflow.length > 0 && (
                  <button className="secondary-button" onClick={() => {
                    const next = new Date();
                    next.setDate(next.getDate() + 1);
                    const nextDate = [next.getFullYear(), String(next.getMonth()+1).padStart(2,'0'), String(next.getDate()).padStart(2,'0')].join('-');
                    const ids = new Set(dailyPlan.overflow.map(task => task.id));
                    setTasks(items => items.map(task => ids.has(task.id) ? { ...task, date: nextDate } : task));
                  }}>Reschedule overflow to tomorrow</button>
                )}
              </div>

              {dailySchedule.scheduled.length === 0 ? (
                <div className="empty-state">
                  Add pending tasks to generate your daily plan.
                </div>
              ) : dailySchedule.scheduled.map(task => (
                <div className="schedule-row" key={task.id}>
                  <div className="schedule-time">
                    {task.scheduledStart}
                    <span>{task.scheduledEnd}</span>
                  </div>
                  <div className="schedule-line" />
                  <div className="schedule-task">
                    <strong>{task.title}</strong>
                    <small>{task.project} · {task.duration} min</small>
                  </div>
                  <span className={`priority ${task.priority}`}>
                    {task.priority}
                  </span>
                </div>
              ))}

              {dailySchedule.conflicts.length > 0 && (
                <div className="schedule-alert conflict-alert">
                  <strong>Scheduling conflicts ({dailySchedule.conflicts.length})</strong>
                  <p>These fixed-time tasks overlap, fall outside your working window, or are already in the past.</p>
                  {dailySchedule.conflicts.map(task => (
                    <div className="schedule-alert-row" key={task.id}>
                      <span>{task.title} · {task.startTime} · {task.duration} min</span>
                      <button className="secondary-button" onClick={() => openTaskEditor(task)}>Edit time</button>
                    </div>
                  ))}
                </div>
              )}

              {dailySchedule.overflow.length > 0 && (
                <div className="schedule-alert overflow-notice">
                  <strong>Not scheduled ({dailySchedule.overflow.length})</strong>
                  <p>These tasks do not fit in the remaining working window.</p>
                  {dailySchedule.overflow.map(task => (
                    <div className="schedule-alert-row" key={task.id}>
                      <span>{task.title} · {task.duration} min</span>
                      <button className="secondary-button" onClick={() => {
                        const next = new Date();
                        next.setDate(next.getDate() + 1);
                        const nextDate = [next.getFullYear(), String(next.getMonth()+1).padStart(2,'0'), String(next.getDate()).padStart(2,'0')].join('-');
                        setTasks(items => items.map(item => item.id === task.id ? { ...item, date: nextDate } : item));
                      }}>Move to tomorrow</button>
                    </div>
                  ))}
                </div>
              )}

              {dailySchedule.invalidWindow && (
                <div className="schedule-alert conflict-alert">
                  Wake and sleep times are invalid or identical. Update them in Settings to enable scheduling.
                </div>
              )}

              <p className="schedule-note">
                Fixed-time commitments are reserved first; flexible tasks use remaining gaps with {settings.breakMinutes}-minute breaks.
                Your original saved task times are not changed.
              </p>
            </section>

            <section className="task-section">
              <div className="section-header">
                <div>
                  <span className="eyebrow">EXECUTION BOARD</span>
                  <h2>
                    {active === 'Today' ? "Today's tasks" : 'Tasks that matter'}
                  </h2>
                </div>

                <div className="task-filter-controls">
                  <div className="search-box">
                    <Search size={16} />
                    <input placeholder="Search title, notes or project..." value={search} onChange={e => setSearch(e.target.value)} />
                  </div>
                  <select aria-label="Filter tasks by status" value={taskStatusFilter} onChange={e => setTaskStatusFilter(e.target.value)}>
                    <option value="all">All statuses</option><option value="todo">To do</option><option value="doing">In progress</option><option value="done">Completed</option>
                  </select>
                  <select aria-label="Filter tasks by project" value={taskProjectFilter} onChange={e => setTaskProjectFilter(e.target.value)}>
                    <option value="all">All projects</option>{projects.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}
                  </select>
                  <select aria-label="Filter tasks by priority" value={taskPriorityFilter} onChange={e => setTaskPriorityFilter(e.target.value)}>
                    <option value="all">All priorities</option><option value="urgent">Urgent</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                  </select>
                  <select aria-label="Sort tasks" value={taskSort} onChange={e => setTaskSort(e.target.value)}>
                    <option value="date">Sort: Date</option><option value="priority">Sort: Priority</option><option value="duration">Sort: Duration</option><option value="newest">Newest first</option><option value="oldest">Oldest first</option>
                  </select>
                  <button type="button" className="secondary-button" onClick={() => { setSearch(''); setTaskStatusFilter('all'); setTaskProjectFilter('all'); setTaskPriorityFilter('all'); setTaskSort('date'); }}>Reset</button>
                </div>
              </div>

              {filteredTasks.length === 0 && (
                <div className="empty-state">
                  No tasks found. Add your first task!
                </div>
              )}

              {filteredTasks.map(task => (
                <div className="task-row" key={task.id}>
                  <button
                    className="check-button"
                    onClick={() => toggleTask(task.id)}
                    aria-label="Toggle task status"
                  >
                    {task.status === 'done'
                      ? <CheckCircle2 />
                      : <Circle />}
                  </button>

                  <div className="task-info">
                    <strong className={task.status === 'done' ? 'done' : ''}>
                      {task.title}
                    </strong>
                    <small>
                      {task.project} · {task.startTime} · {task.duration} min
                    </small>
                  </div>

                  <span className={`priority ${task.priority}`}>
                    {task.priority}
                  </span>

                  <button
                    className="delete-button"
                    onClick={() => openTaskEditor(task)}
                    aria-label="Edit task"
                  >
                    <Pencil size={15} />
                  </button>

                  <button
                    className="delete-button"
                    onClick={() => deleteTask(task.id)}
                    aria-label="Delete task"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </section>
          </>
        )}

        {showForm && (
          <div className="modal-backdrop">
            <div className="task-modal">
              <div className="section-header">
                <h2>{editingTaskId ? 'Edit task' : 'Create a task'}</h2>
                <button
                  className="delete-button"
                  onClick={() => setShowForm(false)}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="voice-task-input">
                <input autoFocus placeholder="What needs to get done?" value={title} onChange={e => setTitle(e.target.value)} />
                <button type="button" className="secondary-button voice-button" onClick={captureTaskByVoice} aria-label="Add task by voice"><Activity size={15} /> Voice</button>
              </div>
              {voiceStatus && <small className="voice-status" role="status">{voiceStatus}</small>}

              <label className="project-form-label">Notes</label>
              <textarea value={taskNotes} onChange={e => setTaskNotes(e.target.value)} placeholder="Optional details or next action" rows={3} />

              <label className="project-form-label">Repeat</label>
              <select value={recurrence || 'none'} onChange={e => setRecurrence(e.target.value as Task['recurrence'])}>
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="custom">Selected weekdays</option>
              </select>
              {recurrence === 'custom' && (
                <div className="weekday-picker">
                  {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((label, index) => {
                    const day = index + 1;
                    const checked = recurrenceDays.includes(day);
                    return <button type="button" key={day} className={checked ? 'selected' : ''} onClick={() => setRecurrenceDays(days => checked ? days.filter(value => value !== day) : [...days, day].sort())}>{label}</button>;
                  })}
                </div>
              )}
              {recurrence !== 'none' && recurrence !== 'custom' && (
                <label className="project-form-label">
                  Repeat every
                  <input type="number" min="1" max="365" value={repeatEvery} onChange={e => setRepeatEvery(Math.max(1, Math.min(365, Number(e.target.value) || 1)))} />
                  {recurrence === 'daily' ? 'day(s)' : recurrence === 'weekly' ? 'week(s)' : 'month(s)'}
                </label>
              )}

              <label className="fixed-time-toggle">
                <input type="checkbox" checked={fixedTime} onChange={e => setFixedTime(e.target.checked)} />
                Fixed-time task (reserve an exact time)
              </label>
              {fixedTime && (
                <>
                  <label className="project-form-label">Start time</label>
                  <input type="time" value={fixedStartTime} onChange={e => setFixedStartTime(e.target.value)} />
                </>
              )}

              <label className="project-form-label">Task date</label>
              <input type="date" value={taskDate} onChange={e => setTaskDate(e.target.value)} />

              <label className="project-form-label">Due time (optional)</label>
              <input type="time" value={dueTime} onChange={e => setDueTime(e.target.value)} />
              <label className="project-form-label">Remind me</label>
              <select value={reminderMinutesBefore} onChange={e => setReminderMinutesBefore(Number(e.target.value))}>
                <option value={0}>At due time</option><option value={5}>5 minutes before</option><option value={10}>10 minutes before</option><option value={15}>15 minutes before</option><option value={30}>30 minutes before</option><option value={60}>1 hour before</option>
              </select>

              <select
                value={project}
                onChange={e => setProject(e.target.value)}
              >
                {projects.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}
                {!projects.some(item => item.name === 'Personal') && <option>Personal</option>}
              </select>

              <select
                value={priority}
                onChange={e => setPriority(e.target.value as Priority)}
              >
                <option value="low">Low priority</option>
                <option value="medium">Medium priority</option>
                <option value="high">High priority</option>
                <option value="urgent">Urgent</option>
              </select>

              <input
                type="number"
                min="5"
                max="960"
                step="5"
                value={duration}
                onChange={e => setDuration(Number(e.target.value))}
                placeholder="Duration in minutes"
              />

              <div className="modal-actions">
                <button onClick={() => setShowForm(false)}>Cancel</button>
                <button
                  className="primary-button"
                  onClick={addTask}
                  disabled={!title.trim() || duration < 5}
                >
                  {editingTaskId ? 'Update task' : 'Save task'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
