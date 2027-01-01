
import { useEffect, useMemo, useState } from 'react';
import {
  Activity, CalendarDays, CheckCircle2, Circle,
  Clock3, LayoutDashboard, Plus, Search, Settings,
  Sparkles, Target, Trash2, FolderKanban, X
} from 'lucide-react';

import type { Task, Priority, Project } from './types';
import {
  buildDailySchedule,
  DEFAULT_WAKE_TIME,
  DEFAULT_SLEEP_TIME,
  DEFAULT_BREAK_MINUTES
} from './scheduler';

const today = () => new Date().toLocaleDateString('en-CA');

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
  const [projectFormOpen, setProjectFormOpen] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectDeadline, setProjectDeadline] = useState('');
  const [projectStatus, setProjectStatus] = useState<Project['status']>('active');

  const [active, setActive] = useState('Overview');
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [project, setProject] = useState('Personal');
  const [priority, setPriority] = useState<Priority>('medium');
  const [duration, setDuration] = useState(30);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    localStorage.setItem('lifeos-tasks', JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    localStorage.setItem('lifeos-settings', JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem('lifeos-projects', JSON.stringify(projects));
  }, [projects]);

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

  const filteredTasks = useMemo(() => {
    return tasks.filter(task => {
      const matchesSearch = task.title
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchesPage =
        active !== 'Today' || task.date === today();

      return matchesSearch && matchesPage;
    });
  }, [tasks, search, active]);

  const addTask = () => {
    if (!title.trim() || duration < 5) return;

    const newTask: Task = {
      id: crypto.randomUUID(),
      title: title.trim(),
      notes: '',
      date: today(),
      startTime: settings.wakeTime,
      duration,
      priority,
      status: 'todo',
      project,
      createdAt: Date.now()
    };

    setTasks(prev => [newTask, ...prev]);
    setTitle('');
    setProject('Personal');
    setPriority('medium');
    setDuration(30);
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

          {active !== 'Settings' && (
            <button
              className="primary-button"
              onClick={() => setShowForm(true)}
            >
              <Plus size={17} /> Add task
            </button>
          )}
        </header>

        {active === 'Projects' ? (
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
              <strong>Your routine</strong>
              <p>
                Wake up: {settings.wakeTime} · Sleep: {settings.sleepTime}
              </p>
              <p>
                Break between scheduled tasks: {settings.breakMinutes} minutes
              </p>
              <span>Settings save automatically on this device.</span>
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

              {dailySchedule.overflow.length > 0 && (
                <div className="overflow-notice">
                  <strong>Not scheduled ({dailySchedule.overflow.length})</strong>
                  {dailySchedule.overflow.map(task => (
                    <p key={task.id}>
                      {task.title} · {task.duration} min
                    </p>
                  ))}
                </div>
              )}

              <p className="schedule-note">
                Priority-based suggested schedule with {settings.breakMinutes}-minute breaks.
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
                <h2>Create a task</h2>
                <button
                  className="delete-button"
                  onClick={() => setShowForm(false)}
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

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
