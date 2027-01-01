import { useEffect, useMemo, useState } from 'react';
import { Check, Clock3, Play, Plus, Trash2 } from 'lucide-react';
import type { Task } from './types';
import { loadOrMigrateLifeOSData, writeLifeOSData } from './storage';

const localDate = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const formatMinutes = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
const emptySettings = { wakeTime: '10:00', sleepTime: '03:00', breakMinutes: 0 };
const emptyData = { tasks: [] as Task[], projects: [], goals: [], settings: emptySettings };

function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [ready, setReady] = useState(false);
  const [title, setTitle] = useState('');
  const [taskDate, setTaskDate] = useState(localDate());
  const [reminderTime, setReminderTime] = useState('09:00');
  const [showAdd, setShowAdd] = useState(false);
  const [storageMessage, setStorageMessage] = useState('');

  useEffect(() => {
    let mounted = true;
    loadOrMigrateLifeOSData(localStorage, emptyData).then(({ data }) => {
      if (!mounted) return;
      setTasks(data.tasks);
      setReady(true);
    }).catch(() => {
      if (!mounted) return;
      setStorageMessage('Could not open local storage. Please refresh and try again.');
      setReady(true);
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    writeLifeOSData({ tasks, projects: [], goals: [], settings: emptySettings }).catch(() => {
      setStorageMessage('Could not save the latest changes on this device.');
    });
    try { localStorage.setItem('lifeos-tasks', JSON.stringify(tasks)); } catch { /* IndexedDB remains primary. */ }
  }, [tasks, ready]);

  useEffect(() => {
    if (!ready) return;
    const check = () => {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const now = new Date();
      const date = localDate(now);
      const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      tasks.forEach(task => {
        if (task.status === 'done' || task.date !== date || !task.dueTime || task.dueTime !== time) return;
        const key = `lifeos-simple-reminder-${task.id}-${task.date}-${task.dueTime}`;
        if (localStorage.getItem(key)) return;
        new Notification('Task reminder', { body: task.title, tag: key });
        localStorage.setItem(key, 'sent');
      });
    };
    check();
    const timer = window.setInterval(check, 15000);
    return () => window.clearInterval(timer);
  }, [tasks, ready]);

  const addTask = () => {
    if (!title.trim()) return;
    const task: Task = {
      id: crypto.randomUUID(), title: title.trim(), notes: '', date: taskDate,
      startTime: reminderTime, dueTime: reminderTime, reminderMinutesBefore: 0,
      duration: 0, priority: 'medium', status: 'todo', project: 'Personal',
      createdAt: Date.now()
    };
    setTasks(current => [task, ...current]);
    setTitle('');
    setTaskDate(localDate());
    setReminderTime('09:00');
    setShowAdd(false);
  };

  const startTask = (task: Task) => {
    setTasks(current => current.map(item => item.id === task.id
      ? { ...item, status: 'doing', actualStartedAt: Date.now(), actualFinishedAt: undefined, actualDurationMinutes: undefined }
      : item));
  };

  const finishTask = (task: Task) => {
    const finishedAt = Date.now();
    setTasks(current => current.map(item => {
      if (item.id !== task.id) return item;
      const startedAt = item.actualStartedAt ?? finishedAt;
      return { ...item, status: 'done', actualFinishedAt: finishedAt,
        actualDurationMinutes: Math.max(0, Math.round((finishedAt - startedAt) / 60000)) };
    }));
  };

  const deleteTask = (id: string) => {
    if (window.confirm('Delete this task?')) setTasks(current => current.filter(task => task.id !== id));
  };

  const orderedTasks = useMemo(() => [...tasks].sort((a, b) =>
    a.date.localeCompare(b.date) || (a.dueTime || '').localeCompare(b.dueTime || '') || b.createdAt - a.createdAt
  ), [tasks]);
  const todayTasks = orderedTasks.filter(task => task.date === localDate());
  const upcomingTasks = orderedTasks.filter(task => task.date > localDate());
  const completedToday = todayTasks.filter(task => task.status === 'done').length;

  const renderTask = (task: Task) => (
    <article className="simple-task" key={task.id}>
      <div className="simple-task-main">
        <div className={task.status === 'done' ? 'simple-task-title is-done' : 'simple-task-title'}>{task.title}</div>
        <div className="simple-task-meta">
          {new Date(task.date + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
          {task.dueTime ? ` · Reminder ${task.dueTime}` : ''}
          {task.actualStartedAt ? ` · Started ${new Date(task.actualStartedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}
          {task.actualFinishedAt ? ` · Finished ${new Date(task.actualFinishedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}
          {typeof task.actualDurationMinutes === 'number' ? ` · Took ${formatMinutes(task.actualDurationMinutes)}` : ''}
        </div>
      </div>
      <div className="simple-task-actions">
        {task.status === 'todo' && <button className="simple-action" onClick={() => startTask(task)}><Play size={15}/> Start</button>}
        {task.status === 'doing' && <button className="simple-action finish" onClick={() => finishTask(task)}><Check size={15}/> Finish</button>}
        {task.status === 'done' && <span className="simple-done"><Check size={15}/> Done</span>}
        <button className="simple-delete" aria-label="Delete task" onClick={() => deleteTask(task.id)}><Trash2 size={15}/></button>
      </div>
    </article>
  );

  return <main className="simple-app">
    <header className="simple-header">
      <div><span className="simple-kicker">LIFEOS</span><h1>My tasks</h1><p>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
      <button className="simple-add" onClick={() => setShowAdd(value => !value)}><Plus size={18}/> Add task</button>
    </header>

    {showAdd && <section className="simple-add-panel">
      <input autoFocus value={title} onChange={event => setTitle(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') addTask(); }} placeholder="What do you need to do?" aria-label="Task name"/>
      <label>Day<input type="date" value={taskDate} onChange={event => setTaskDate(event.target.value)}/></label>
      <label>Reminder time<input type="time" value={reminderTime} onChange={event => setReminderTime(event.target.value)}/></label>
      <div className="simple-add-actions"><button onClick={() => setShowAdd(false)} className="simple-cancel">Cancel</button><button onClick={addTask} className="simple-add" disabled={!title.trim()}>Save task</button></div>
    </section>}

    {storageMessage && <p className="simple-message">{storageMessage}</p>}
    {!ready ? <p className="simple-empty">Loading your tasks…</p> : <>
      <section className="simple-section"><div className="simple-section-heading"><h2>Today</h2><span>{completedToday}/{todayTasks.length} done</span></div>
        {todayTasks.length ? todayTasks.map(renderTask) : <p className="simple-empty">Nothing planned for today. Add a task when you're ready.</p>}
      </section>
      {orderedTasks.some(task => task.status === 'doing') && <section className="simple-section"><div className="simple-section-heading"><h2>In progress</h2></div>{orderedTasks.filter(task => task.status === 'doing').map(renderTask)}</section>}
      <section className="simple-section"><div className="simple-section-heading"><h2>Next days</h2></div>
        {upcomingTasks.length ? upcomingTasks.map(renderTask) : <p className="simple-empty">No upcoming tasks.</p>}
      </section>
      {orderedTasks.some(task => task.date < localDate() && task.status !== 'done') && <section className="simple-section"><div className="simple-section-heading"><h2>Earlier tasks</h2></div>{orderedTasks.filter(task => task.date < localDate() && task.status !== 'done').map(renderTask)}</section>}
    </>}
    <footer className="simple-footer"><Clock3 size={14}/> Start a task when you begin, then finish it to record the time taken.</footer>
  </main>;
}

export default App;
