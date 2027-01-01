import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock3, Download, FolderKanban, Pencil, Play, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import type { Task } from './types';
import { loadOrMigrateLifeOSData, writeLifeOSData, type LifeOSData } from './storage';
import { carryForwardOverdueTasks } from './taskLifecycle';
import { parseLifeOSBackup } from './backup';
import { connectGoogleDrive, disconnectGoogleDrive, syncLifeOSData } from './googleDriveSync';
import { GOOGLE_CLIENT_ID } from './config';
import { createTask as addTaskRecord, deleteTask as deleteTaskRecord, filterTasks, finishTask as finishTaskRecord, markTaskDone, startTask as startTaskRecord, updateTask as updateTaskRecord } from './taskOperations';

const todayKey = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const monthKey = (date = new Date()) => todayKey(date).slice(0, 7);
const durationLabel = (minutes: number) => minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
const timeLabel = (stamp?: number) => stamp ? new Date(stamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '';
const dateLabel = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const emptyData: LifeOSData = { tasks: [], projects: [], goals: [], settings: { wakeTime: '10:00', sleepTime: '03:00', breakMinutes: 0 } };

function App() {
  const [data, setData] = useState<LifeOSData>(emptyData);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const lastCarryForwardDate = useRef(todayKey());
  const backupInput = useRef<HTMLInputElement>(null);
  const [backupMessage, setBackupMessage] = useState('');
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveMessage, setDriveMessage] = useState('Drive sync is off');
  const [refreshingDrive, setRefreshingDrive] = useState(false);
  const latestData = useRef(data);
  const applyingRemote = useRef(false);
  useEffect(() => { latestData.current = data; }, [data]);
  const [taskSearch, setTaskSearch] = useState('');
  const [taskStatus, setTaskStatus] = useState<'all' | 'todo' | 'doing' | 'done'>('all');
  const [taskProject, setTaskProject] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [project, setProject] = useState('');
  const [date, setDate] = useState(todayKey());
  const [plannedTime, setPlannedTime] = useState('');
  const [kind, setKind] = useState<'work' | 'unplanned'>('work');
  const [notes, setNotes] = useState('');
  const [month, setMonth] = useState(monthKey());
  const [now, setNow] = useState(Date.now());
  const tasks = data.tasks;

  useEffect(() => {
    let active = true;
    loadOrMigrateLifeOSData(localStorage, emptyData).then(({ data: loaded }) => {
      if (!active) return;
      const runDate = todayKey();
      const safeLoaded = { ...emptyData, ...loaded };
      const carriedTasks = carryForwardOverdueTasks(safeLoaded.tasks, runDate);
      lastCarryForwardDate.current = runDate;
      setData({ ...safeLoaded, tasks: carriedTasks });
      setReady(true);
    }).catch(() => {
      // Do not mark storage ready after a failed read: empty defaults could overwrite recoverable data.
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (ready) writeLifeOSData(data).catch(() => {
      // Preserve in-memory data if a browser storage write fails.
    });
  }, [data, ready]);

  useEffect(() => {
    if (!ready) return;
    const carryForwardIfDateChanged = () => {
      const runDate = todayKey();
      if (runDate === lastCarryForwardDate.current) return;
      lastCarryForwardDate.current = runDate;
      setData(current => ({
        ...current,
        tasks: carryForwardOverdueTasks(current.tasks, runDate)
      }));
    };
    const timer = window.setInterval(carryForwardIfDateChanged, 60_000);
    window.addEventListener('focus', carryForwardIfDateChanged);
    document.addEventListener('visibilitychange', carryForwardIfDateChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', carryForwardIfDateChanged);
      document.removeEventListener('visibilitychange', carryForwardIfDateChanged);
    };
  }, [ready]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const connectAndSyncDrive = async (silent = false) => {
    try {
      setDriveMessage('Connecting to Google Drive…');
      await connectGoogleDrive(GOOGLE_CLIENT_ID, silent);
      const savedAt = Number(localStorage.getItem('lifeos-local-updated-at') || 0);
      const localAt = savedAt;
      const result = await syncWithReconnect(data, localAt);
      if (result.direction === 'downloaded') {
        applyingRemote.current = true;
        await writeLifeOSData(result.data);
        setData(result.data);
      }
      localStorage.setItem('lifeos-local-updated-at', String(result.updatedAt || localAt));
      localStorage.setItem('lifeos-drive-auto-reconnect', 'true');
      setDriveConnected(true);
      setDriveMessage(result.direction === 'downloaded' ? 'Connected · latest data restored from Drive' : 'Connected · data synced with Drive');
    } catch (error) {
      disconnectGoogleDrive();
      setDriveConnected(false);
      setDriveMessage(silent ? 'Drive reconnect needed · tap Connect Drive once' : (error instanceof Error ? error.message : 'Google Drive connection failed'));
    }
  };

  const syncWithReconnect = async (currentData: LifeOSData, localAt: number) => {
    try {
      return await syncLifeOSData(currentData, localAt);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (!/401|403/.test(message)) throw error;
      // Google access tokens expire; silently renew using the browser's existing Google session.
      await connectGoogleDrive(GOOGLE_CLIENT_ID, true);
      return await syncLifeOSData(currentData, localAt);
    }
  };

  const refreshDriveNow = async () => {
    if (refreshingDrive) return;
    setRefreshingDrive(true);
    try {
      if (!driveConnected) {
        await connectAndSyncDrive(false);
        return;
      }
      setDriveMessage('Refreshing from Google Drive…');
      const localAt = Number(localStorage.getItem('lifeos-local-updated-at') || 0);
      const result = await syncWithReconnect(latestData.current, localAt);
      if (result.direction === 'downloaded') {
        applyingRemote.current = true;
        await writeLifeOSData(result.data);
        setData(result.data);
        setDriveMessage('Refresh complete · latest data loaded from Drive');
      } else if (result.direction === 'uploaded') {
        setDriveMessage('Refresh complete · this device’s latest changes saved to Drive');
      } else {
        setDriveMessage('Refresh complete · already up to date');
      }
      localStorage.setItem('lifeos-local-updated-at', String(result.updatedAt || localAt));
    } catch (error) {
      setDriveMessage(error instanceof Error ? error.message : 'Refresh failed · local data is safe');
    } finally {
      setRefreshingDrive(false);
    }
  };

  useEffect(() => {
    if (!ready || localStorage.getItem('lifeos-drive-auto-reconnect') !== 'true') return;
    void connectAndSyncDrive(true);
  }, [ready]);

  useEffect(() => {
    if (!ready || !driveConnected) return;
    if (applyingRemote.current) { applyingRemote.current = false; return; }
    localStorage.setItem('lifeos-local-updated-at', String(Date.now()));
  }, [data, ready, driveConnected]);

  useEffect(() => {
    if (!ready || !driveConnected) return;
    let busy = false;
    const sync = async () => {
      if (busy) return;
      busy = true;
      try {
        const localAt = Number(localStorage.getItem('lifeos-local-updated-at') || Date.now());
        const result = await syncWithReconnect(latestData.current, localAt);
        if (result.direction === 'downloaded') {
          applyingRemote.current = true;
          await writeLifeOSData(result.data);
          setData(result.data);
          setDriveMessage('Live sync · changes received from Drive');
        } else if (result.direction === 'uploaded') {
          setDriveMessage('Live sync · changes saved to Drive');
        }
        localStorage.setItem('lifeos-local-updated-at', String(result.updatedAt || localAt));
      } catch (error) {
        setDriveMessage(error instanceof Error ? error.message : 'Sync paused · local data is safe');
      } finally { busy = false; }
    };
    // Poll frequently while the app is visible; browsers throttle background tabs.
    // Sync immediately whenever the user returns to the app or network reconnects.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void sync();
    }, 3000);
    const syncOnReturn = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    window.addEventListener('focus', syncOnReturn);
    window.addEventListener('online', syncOnReturn);
    document.addEventListener('visibilitychange', syncOnReturn);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncOnReturn);
      window.removeEventListener('online', syncOnReturn);
      document.removeEventListener('visibilitychange', syncOnReturn);
    };
  }, [ready, driveConnected]);

  const exportBackup = () => {
    const backup = {
      app: 'LifeOS' as const, version: 1, exportedAt: new Date().toISOString(),
      tasks: data.tasks, projects: data.projects, goals: data.goals, settings: data.settings
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lifeos-backup-${todayKey()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setBackupMessage('Backup downloaded. Keep this file somewhere safe.');
  };

  const importBackup = async (file?: File) => {
    if (!file) return;
    try {
      const backup = parseLifeOSBackup(await file.text());
      if (!window.confirm(`Restore ${backup.tasks.length} tasks and ${backup.projects.length} projects from this backup? Current data on this device will be replaced.`)) return;
      const restored: LifeOSData = {
        tasks: backup.tasks,
        projects: backup.projects,
        goals: backup.goals ?? [],
        settings: {
          wakeTime: typeof backup.settings?.wakeTime === 'string' ? backup.settings.wakeTime : emptyData.settings.wakeTime,
          sleepTime: typeof backup.settings?.sleepTime === 'string' ? backup.settings.sleepTime : emptyData.settings.sleepTime,
          breakMinutes: typeof backup.settings?.breakMinutes === 'number' && Number.isFinite(backup.settings.breakMinutes)
            ? Math.min(120, Math.max(0, backup.settings.breakMinutes)) : emptyData.settings.breakMinutes
        }
      };
      await writeLifeOSData(restored);
      setData(restored);
      setBackupMessage(`Restore complete: ${restored.tasks.length} tasks and ${restored.projects.length} projects recovered.`);
    } catch (error) {
      setBackupMessage(error instanceof Error ? `Restore failed: ${error.message}` : 'Restore failed. The backup could not be read.');
    } finally {
      if (backupInput.current) backupInput.current.value = '';
    }
  };

  const updateTasks = (updater: (current: Task[]) => Task[]) => setData(current => ({ ...current, tasks: updater(current.tasks) }));
  const saveTask = () => {
    if (!title.trim()) return;
    if (editingTaskId) {
      updateTasks(current => updateTaskRecord(current, editingTaskId, {
        title: title.trim(), notes: notes.trim(), date, startTime: plannedTime || '00:00',
        dueTime: plannedTime || undefined, project: project.trim() || 'General', timeType: kind
      }));
      setEditingTaskId(null);
      setTitle(''); setProject(''); setNotes(''); setDate(todayKey()); setPlannedTime(''); setKind('work'); setShowForm(false);
      return;
    }
    const task: Task = {
      id: crypto.randomUUID(), title: title.trim(), notes: notes.trim(), date, startTime: plannedTime || '00:00',
      dueTime: plannedTime || undefined, duration: 0, priority: 'medium', status: 'todo',
      project: project.trim() || 'General', createdAt: Date.now(), timeType: kind
    };
    updateTasks(current => addTaskRecord(current, task));
    setTitle(''); setProject(''); setNotes(''); setDate(todayKey()); setPlannedTime(''); setKind('work'); setShowForm(false);
  };
  const editTask = (task: Task) => {
    setEditingTaskId(task.id);
    setTitle(task.title); setProject(task.project || ''); setNotes(task.notes || '');
    setDate(task.date); setPlannedTime(task.dueTime || ''); setKind(task.timeType || 'work');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const markComplete = (task: Task) => updateTasks(current => markTaskDone(current, task.id));
  const startTask = (task: Task) => updateTasks(current => startTaskRecord(current, task.id));
  const finishTask = (task: Task) => updateTasks(current => finishTaskRecord(current, task.id));
  const removeTask = (id: string) => {
    if (window.confirm('Delete this task and its time record?')) updateTasks(current => deleteTaskRecord(current, id));
  };

  const sorted = useMemo(() => [...tasks].sort((a, b) => a.date.localeCompare(b.date) || (a.dueTime || '').localeCompare(b.dueTime || '') || a.createdAt - b.createdAt), [tasks]);
  const today = todayKey();
  const visibleTasks = filterTasks(sorted, { query: taskSearch, status: taskStatus, project: taskProject });
  const todaysTasks = visibleTasks.filter(task => task.date === today);
  const upcoming = visibleTasks.filter(task => task.date > today);
  const active = visibleTasks.filter(task => task.status === 'doing');
  const monthly = tasks.filter(task => task.date.startsWith(month));
  // Work belongs to the month it was actually finished, not merely the month it was planned.
  const monthHistory = tasks.filter(task => task.status === 'done' && task.actualFinishedAt && monthKey(new Date(task.actualFinishedAt)) === month);
  const completed = monthHistory;
  const workMinutes = completed.filter(task => task.timeType !== 'unplanned').reduce((sum, task) => sum + (task.actualDurationMinutes || 0), 0);
  const unplannedMinutes = completed.filter(task => task.timeType === 'unplanned').reduce((sum, task) => sum + (task.actualDurationMinutes || 0), 0);
  const currentMonth = monthKey();
  const isCurrentOrFutureMonth = month >= currentMonth;
  const monthName = new Date(month + '-01T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  const renderTask = (task: Task) => {
    const liveMinutes = task.status === 'doing' && task.actualStartedAt ? Math.max(0, Math.floor((now - task.actualStartedAt) / 60000)) : 0;
    return <article className={`task-card ${task.status === 'done' ? 'task-done' : ''}`} key={task.id}>
      <div className="task-copy">
        <div className="task-name">{task.title}</div>
        <div className="task-meta"><span><FolderKanban size={13}/>{task.project || 'General'}</span>{task.dueTime && <span><Clock3 size={13}/>{task.dueTime} planned</span>}{task.timeType === 'unplanned' && <span className="unplanned-tag">Unplanned time</span>}</div>
        {task.notes && <p className="task-notes">{task.notes}</p>}
        {task.actualStartedAt && <div className="time-record">
          <span>Started {timeLabel(task.actualStartedAt)}</span>
          {task.actualFinishedAt && <span>Finished {timeLabel(task.actualFinishedAt)}</span>}
          <strong>{task.status === 'doing' ? `Running · ${durationLabel(liveMinutes)}` : `Took ${durationLabel(task.actualDurationMinutes || 0)}`}</strong>
        </div>}
      </div>
      <div className="task-controls">
        {task.status === 'todo' && <><button className="btn-start" onClick={() => startTask(task)}><Play size={15}/> Start</button><button className="btn-finish" onClick={() => markComplete(task)}><Check size={15}/> Mark done</button></>}
        {task.status === 'doing' && <button className="btn-finish" onClick={() => finishTask(task)}><Check size={15}/> Finish</button>}
        {task.status === 'done' && <span className="done-label"><Check size={15}/> Done</span>}
        <button className="btn-icon" aria-label="Edit task" title="Edit task" onClick={() => editTask(task)}><Pencil size={15}/></button>
        <button className="btn-icon" aria-label="Delete task" onClick={() => removeTask(task.id)}><Trash2 size={15}/></button>
      </div>
    </article>;
  };

  return <main className="app">
    <header className="topbar">
      <div className="brand"><div className="brand-mark">MK</div><div><div className="brand-name">MOTION CLICKS</div><div className="brand-sub">PROJECT MANAGER</div></div></div>
      <div className="today-date">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</div><button className="secondary mobile-refresh" onClick={() => void refreshDriveNow()} disabled={refreshingDrive}><RefreshCw size={16} className={refreshingDrive ? 'spin' : undefined}/> {refreshingDrive ? 'Refreshing…' : 'Refresh data'}</button>
    </header>

    <section className="intro"><div><div className="eyebrow">YOUR WORKDAY, CLEARLY TRACKED</div><h1>Plan it. Do it. Track it.</h1><p>Schedule your edits and shoots. Start and finish each task to keep a real record of your time.</p></div><div className="intro-actions"><button className="secondary" onClick={exportBackup}><Download size={16}/> Backup</button><button className="secondary" onClick={() => backupInput.current?.click()}><Upload size={16}/> Restore</button><button className="secondary" onClick={() => void connectAndSyncDrive(false)}>☁ {driveConnected ? 'Drive connected' : 'Connect Drive'}</button><button className="secondary" onClick={() => void refreshDriveNow()} disabled={refreshingDrive}><RefreshCw size={16} className={refreshingDrive ? 'spin' : undefined}/> {refreshingDrive ? 'Refreshing…' : 'Refresh'}</button><button className="primary" onClick={() => setShowForm(v => !v)}><Plus size={18}/> Add task</button><input ref={backupInput} type="file" accept="application/json,.json" hidden onChange={event => void importBackup(event.target.files?.[0])}/></div></section>
    {backupMessage && <div className="backup-message" role="status">{backupMessage}</div>}
    <div className="backup-message" role="status">{driveMessage}</div>

    {showForm && <section className="form-panel">
      <div className="form-heading"><h2>{editingTaskId ? 'Edit task' : 'Plan a task'}</h2><button className="btn-icon" onClick={() => { setShowForm(false); setEditingTaskId(null); }} aria-label="Close">×</button></div>
      <label>Task name<input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Edit client vlog"/></label>
      <div className="form-grid">
        <label>Project / Client<input value={project} onChange={e => setProject(e.target.value)} placeholder="e.g. Motion Klicks / Client name"/></label>
        <label>Work type<select value={kind} onChange={e => setKind(e.target.value as 'work' | 'unplanned')}><option value="work">Planned work</option><option value="unplanned">Break / unplanned time</option></select></label>
        <label>Day<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
        <label>Planned time (optional)<input type="time" value={plannedTime} onChange={e => setPlannedTime(e.target.value)}/></label>
      </div>
      <label>Notes (optional)<textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="What needs to be done?"/></label>
      <div className="form-actions"><button className="secondary" onClick={() => { setShowForm(false); setEditingTaskId(null); }}>Cancel</button><button className="primary" disabled={!title.trim()} onClick={saveTask}>{editingTaskId ? 'Save changes' : 'Save task'}</button></div>
    </section>}

    {ready && !loadError && <section className="filter-bar" aria-label="Filter tasks">
      <input aria-label="Search tasks" value={taskSearch} onChange={event => setTaskSearch(event.target.value)} placeholder="Search tasks, notes or clients…"/>
      <select aria-label="Filter by status" value={taskStatus} onChange={event => setTaskStatus(event.target.value as 'all' | 'todo' | 'doing' | 'done')}>
        <option value="all">All statuses</option><option value="todo">To do</option><option value="doing">In progress</option><option value="done">Completed</option>
      </select>
      <select aria-label="Filter by project" value={taskProject} onChange={event => setTaskProject(event.target.value)}>
        <option value="all">All projects</option>{Array.from(new Set(tasks.map(task => task.project || 'General'))).sort().map(name => <option key={name} value={name}>{name}</option>)}
      </select>
      {(taskSearch || taskStatus !== 'all' || taskProject !== 'all') && <button className="secondary" onClick={() => { setTaskSearch(''); setTaskStatus('all'); setTaskProject('all'); }}>Clear filters</button>}
    </section>}
    {loadError ? <div className="empty">LifeOS could not read saved data. Your records have not been replaced. Check browser storage availability, then reload this page. <button className="secondary" onClick={() => window.location.reload()}>Retry</button></div> : !ready ? <div className="empty">Loading your saved work…</div> : <>
      <section className="section">
        <div className="section-title"><div><div className="eyebrow">LIVE TRACKING</div><h2>In progress</h2></div><span className="count">{active.length} active</span></div>
        {active.length ? active.map(renderTask) : <div className="empty compact">Nothing running right now. Press Start when you begin a task.</div>}
      </section>
      <section className="section">
        <div className="section-title"><div><div className="eyebrow">YOUR PLAN</div><h2>Today · {dateLabel(today)}</h2></div><span className="count">{todaysTasks.filter(t => t.status === 'done').length}/{todaysTasks.length} completed</span></div>
        {todaysTasks.length ? todaysTasks.filter(t => t.status !== 'doing').map(renderTask) : <div className="empty compact">No tasks planned for today.</div>}
      </section>
      <section className="section">
        <div className="section-title"><div><div className="eyebrow">COMING UP</div><h2>Next days</h2></div><span className="count">{upcoming.length} planned</span></div>
        {upcoming.length ? upcoming.map(renderTask) : <div className="empty compact">Add tomorrow’s edits, shoots or other work whenever you plan them.</div>}
      </section>

      <section className="section monthly-section">
        <div className="section-title"><div><div className="eyebrow">YOUR WORK RECORD</div><h2>Monthly summary</h2></div><div className="month-switch"><button aria-label="Previous month" onClick={() => setMonth(current => { const d = new Date(current + '-01T12:00:00'); d.setMonth(d.getMonth() - 1); return monthKey(d); })}>‹</button><strong>{monthName}</strong><button aria-label="Next month" disabled={isCurrentOrFutureMonth} title={isCurrentOrFutureMonth ? 'Future months are not available yet' : 'Next month'} onClick={() => setMonth(current => { const d = new Date(current + '-01T12:00:00'); d.setMonth(d.getMonth() + 1); const next = monthKey(d); return next > currentMonth ? current : next; })}>›</button></div></div>
        <div className="stats">
          <div className="stat"><span>Tasks completed</span><strong>{completed.length}</strong><small>Completed during {monthName}</small></div>
          <div className="stat"><span>Focused work time</span><strong>{durationLabel(workMinutes)}</strong><small>Recorded from Start → Finish</small></div>
          <div className="stat"><span>Break / unplanned</span><strong>{durationLabel(unplannedMinutes)}</strong><small>Only time you log as unplanned</small></div>
        </div>
        <p className="summary-note">Every task keeps its planned date, project, start time, finish time and actual duration. Past months stay in your saved history.</p>
        <div className="history-list">{monthHistory.sort((a,b) => (b.actualFinishedAt || 0) - (a.actualFinishedAt || 0)).map(task => <div className="history-row" key={task.id}><div><strong>{task.title}</strong><small>{task.project} · {dateLabel(task.date)}</small></div><span>{timeLabel(task.actualStartedAt)}–{timeLabel(task.actualFinishedAt)}</span><b>{durationLabel(task.actualDurationMinutes || 0)}</b></div>)}
          {!completed.length && <div className="empty compact">No tasks were completed during this month.</div>}</div>
      </section>
    </>}
    <footer className="footer"><Clock3 size={15}/> Your task records save automatically on this device. No reminder alerts or notifications.</footer>
  </main>;
}
export default App;
