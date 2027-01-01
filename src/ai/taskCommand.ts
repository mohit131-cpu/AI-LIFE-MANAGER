import type { Priority, Project, Task } from '../types';
import { generateGeminiText } from './gemini';

export type AITaskDraft = Pick<Task, 'title' | 'notes' | 'date' | 'duration' | 'priority' | 'project' | 'dueTime' | 'recurrence'>;

const priorities: Priority[] = ['low', 'medium', 'high', 'urgent'];
const recurrences = ['none', 'daily', 'weekly', 'monthly'] as const;
const validDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(new Date(value + 'T12:00:00').getTime());
const validTime = (value: unknown): value is string => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

export function buildTaskCommandPrompt(command: string, today: string, projects: Project[]): string {
  const names = projects.filter(project => project.status === 'active').map(project => project.name);
  return [
    'Convert the user request into exactly one task draft for LifeOS.',
    'Return only a JSON object. Do not use markdown fences or add explanations.',
    'Schema: {"title":string,"notes":string,"date":"YYYY-MM-DD","duration":number,"priority":"low|medium|high|urgent","project":string,"dueTime":string|null,"recurrence":"none|daily|weekly|monthly"}.',
    'Use the supplied current date for relative dates. If no date is stated, use current date.',
    'Use duration in minutes; estimate conservatively, default 30. Do not invent a due time; use null if absent.',
    'Choose project only from this active project list; if no match, use "Personal" when available, otherwise the first listed project, otherwise "Personal".',
    'Use medium priority unless urgency is explicit. Keep notes concise and do not invent commitments.',
    `Current date: ${today}`,
    `Active projects: ${JSON.stringify(names)}`,
    `User request: ${command.trim()}`
  ].join('\n');
}

export function parseAITaskDraft(raw: string, today: string, projects: Project[]): AITaskDraft {
  let value: unknown;
  try {
    const clean = raw.trim().replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '');
    value = JSON.parse(clean);
  } catch {
    throw new Error('AI returned an invalid task draft. Please rephrase and try again.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('AI task draft must be a JSON object.');
  const item = value as Record<string, unknown>;
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  if (!title || title.length > 180) throw new Error('AI could not identify a valid task title.');
  const activeNames = projects.filter(project => project.status === 'active').map(project => project.name);
  const requestedProject = typeof item.project === 'string' ? item.project.trim() : '';
  const project = activeNames.find(name => name.toLowerCase() === requestedProject.toLowerCase())
    || (activeNames.includes('Personal') ? 'Personal' : activeNames[0] || 'Personal');
  const priority = priorities.includes(item.priority as Priority) ? item.priority as Priority : 'medium';
  const recurrence = recurrences.includes(item.recurrence as typeof recurrences[number]) ? item.recurrence as typeof recurrences[number] : 'none';
  const duration = typeof item.duration === 'number' && Number.isFinite(item.duration)
    ? Math.min(600, Math.max(5, Math.round(item.duration))) : 30;
  return {
    title,
    notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 1000) : '',
    date: validDate(item.date) ? item.date : today,
    duration,
    priority,
    project,
    dueTime: validTime(item.dueTime) ? item.dueTime : undefined,
    recurrence
  };
}

export async function createTaskDraftFromCommand(
  command: string,
  today: string,
  projects: Project[],
  endpoint: string
): Promise<AITaskDraft> {
  if (!command.trim()) throw new Error('Describe the task you want to create.');
  const prompt = buildTaskCommandPrompt(command, today, projects);
  const response = await generateGeminiText(prompt, endpoint);
  return parseAITaskDraft(response, today, projects);
}
