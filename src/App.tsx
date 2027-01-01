
import { useEffect, useMemo, useState } from 'react';
import {
  Activity, CalendarDays, CheckCircle2, Circle,
  Clock3, LayoutDashboard, Plus, Search, Settings,
  Sparkles, Target, Trash2, Mic, FolderKanban
} from 'lucide-react';
import { buildDailySchedule } from './scheduler';

const today = () => new Date().toLocaleDateString('en-CA');

const initialTasks: Task[] = [
  {
    id: '1',
    title: 'Plan daily priorities',
    notes: '',
    date: today(),
    startTime: '09:00',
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
    startTime: '10:00',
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
    startTime: '11:30',
    duration: 120,
    priority: 'high',
    status: 'doing',
    project: 'Motion Klicks',
    createdAt: Date.now()
  }
];

function App() {
  const [tasks, setTasks] = useState<Task[]>(() => {
    try {
      const saved = localStorage.getItem('lifeos-tasks');
      return saved ? JSON.parse(saved) : initialTasks;
    } catch {
      return initialTasks;
    }
  });

  const [active, setActive] = useState('Overview');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [project, setProject] = useState('Personal');
  const [priority, setPriority] = useState<Priority>('medium');
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    localStorage.setItem('lifeos-tasks', JSON.stringify(tasks));
  }, [tasks]);

  const todayTasks = tasks.filter(t => t.date === today());
  const completed = tasks.filter(t => t.status === 'done').length;
  const progress = tasks.length
    ? Math.round(completed / tasks.length * 100)
    : 0;

  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      const matchesSearch =
        task.title.toLowerCase().includes(search.toLowerCase());

      const matchesPage =
        active !== 'Today' || task.date === today();

      return matchesSearch && matchesPage;
    });
  }, [tasks, search, active]);

  const addTask = () => {
    if (!title.trim()) return;

    const newTask: Task = {
      id: crypto.randomUUID(),
      title: title.trim(),
      notes: '',
      date: today(),
      startTime: '16:00',
      duration: 30,
      priority,
      status: 'todo',
      project,
      createdAt: Date.now()
    };

    setTasks(prev => [newTask, ...prev]);
    setTitle('');
    setShowForm(false);
  };

  const toggleTask = (id: string) => {
    setTasks(prev => prev.map(task =>
      task.id === id
        ? {
            ...task,
            status: task.status === 'done' ? 'todo' : 'done'
          }
        : task
    ));
  };

  const deleteTask = (id: string) => {
    setTasks(prev => prev.filter(task => task.id !== id));
  };

  const navItems = [
    { name: 'Overview', icon: LayoutDashboard },
    { name: 'Today', icon: CalendarDays },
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
          LOCAL STORAGE ACTIVE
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

          <button className="primary-button" onClick={() => setShowForm(true)}>
            <Plus size={17} /> Add task
          </button>
        </header>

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

        <section className="stats-grid">
          <div className="stat-card">
            <CalendarDays />
            <small>TODAY'S TASKS</small>
            <strong>{todayTasks.length}</strong>
          </div>

          <div className="stat-card">
            <CheckCircle2 />
            <small>COMPLETED</small>
            <strong>{completed}</strong>
          </div>

          <div className="stat-card">
            <Clock3 />
            <small>PLANNED FOCUS</small>
            <strong>
              {(todayTasks.reduce((sum, task) =>
                sum + task.duration, 0) / 60).toFixed(1)}h
            </strong>
          </div>
        </section>

        <section className="task-section">
          <div className="section-header">
            <div>
              <span className="eyebrow">EXECUTION BOARD</span>
              <h2>Tasks that matter</h2>
            </div>

            <div className="search-box">
              <Search size={16} />
              <input
                placeholder="Search tasks..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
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
                onClick={() => deleteTask(task.id)}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </section>

        {showForm && (
          <div className="modal-backdrop">
            <div className="task-modal">
              <h2>Create a task</h2>

              <input
                autoFocus
                placeholder="What needs to get done?"
                value={title}
                onChange={e => setTitle(e.target.value)}
              />

              <select
                value={project}
                onChange={e => setProject(e.target.value)}
              >
                <option>Personal</option>
                <option>Motion Klicks</option>
                <option>Client Work</option>
                <option>Fitness</option>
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

              <div className="modal-actions">
                <button onClick={() => setShowForm(false)}>Cancel</button>
                <button className="primary-button" onClick={addTask}>
                  Save task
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
