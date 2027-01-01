import { useState } from 'react';
import { Bot, Sparkles, Plus } from 'lucide-react';
import type { Project, Task } from '../types';
import { createTaskDraftFromCommand, type AITaskDraft } from './taskCommand';

interface AITaskAssistantProps {
  projects: Project[];
  onCreateTask: (task: Task) => void;
}

const localToday = () => {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
};

export default function AITaskAssistant({ projects, onCreateTask }: AITaskAssistantProps) {
  const [command, setCommand] = useState('');
  const [endpoint, setEndpoint] = useState(() => {
    try { return localStorage.getItem('lifeos-ai-gateway-url') || ''; }
    catch { return ''; }
  });
  const [draft, setDraft] = useState<AITaskDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const saveEndpoint = (value: string) => {
    setEndpoint(value);
    setDraft(null);
    try { localStorage.setItem('lifeos-ai-gateway-url', value.trim()); }
    catch { setMessage('Could not save the gateway URL in this browser.'); }
  };

  const generate = async () => {
    setBusy(true);
    setMessage('');
    setDraft(null);
    try {
      const result = await createTaskDraftFromCommand(command, localToday(), projects, endpoint);
      setDraft(result);
      setMessage('Review the draft before adding it to your task list.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not create an AI task draft.');
    } finally {
      setBusy(false);
    }
  };

  const addDraft = () => {
    if (!draft) return;
    const task: Task = {
      id: crypto.randomUUID(),
      title: draft.title,
      notes: draft.notes,
      date: draft.date,
      startTime: '10:00',
      dueTime: draft.dueTime,
      reminderMinutesBefore: 10,
      duration: draft.duration,
      priority: draft.priority,
      status: 'todo',
      project: draft.project,
      createdAt: Date.now(),
      recurrence: draft.recurrence,
      repeatEvery: 1,
      recurrenceDays: [1, 3, 5],
      fixedTime: false
    };
    onCreateTask(task);
    setCommand('');
    setDraft(null);
    setMessage('Task added. LifeOS will include it in your schedule.');
  };

  return (
    <section className="ai-assistant-panel">
      <div className="ai-assistant-heading">
        <div className="ai-assistant-icon"><Bot size={19} /></div>
        <div>
          <span className="eyebrow">GEMINI AI · NATURAL LANGUAGE</span>
          <h2>Tell LifeOS what you need to do</h2>
          <p>Describe a task naturally. Review the AI draft before saving.</p>
        </div>
      </div>
      <label className="ai-endpoint-label">Secure Gemini gateway URL
        <input value={endpoint} onChange={event => saveEndpoint(event.target.value)} placeholder="https://your-worker.workers.dev" inputMode="url" />
      </label>
      <div className="ai-command-row">
        <input value={command} onChange={event => setCommand(event.target.value)} placeholder="e.g. Tomorrow, edit the client reel for Motion Klicks, high priority, 90 minutes" onKeyDown={event => { if (event.key === 'Enter' && !busy) void generate(); }} />
        <button className="primary-button" onClick={() => void generate()} disabled={busy || !command.trim()}>
          <Sparkles size={16} /> {busy ? 'Thinking…' : 'Create draft'}
        </button>
      </div>
      {message && <p className="ai-assistant-message" role="status">{message}</p>}
      {draft && (
        <div className="ai-task-draft">
          <div><strong>{draft.title}</strong><span className={`priority ${draft.priority}`}>{draft.priority}</span></div>
          {draft.notes && <p>{draft.notes}</p>}
          <small>{draft.date} · {draft.duration} min · {draft.project}{draft.dueTime ? ` · Due ${draft.dueTime}` : ''}{draft.recurrence !== 'none' ? ` · ${draft.recurrence}` : ''}</small>
          <button className="secondary-button" onClick={addDraft}><Plus size={14} /> Add this task</button>
        </div>
      )}
      <small className="ai-privacy-note">Your Gemini API key stays in the gateway secret, not in this app. AI requires an internet connection and may use paid API quota.</small>
    </section>
  );
}
