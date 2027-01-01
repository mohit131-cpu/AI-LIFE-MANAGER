import { describe, expect, it } from 'vitest';
import { buildTaskCommandPrompt, parseAITaskDraft } from './taskCommand';
import type { Project } from '../types';

const projects: Project[] = [
  { id: 'personal', name: 'Personal', description: '', deadline: '', status: 'active' },
  { id: 'work', name: 'Motion Klicks', description: '', deadline: '', status: 'active' }
];

describe('AI task command parsing', () => {
  it('builds a grounded prompt with current date and active projects', () => {
    const prompt = buildTaskCommandPrompt('Edit client reel tomorrow', '2027-01-02', projects);
    expect(prompt).toContain('Current date: 2027-01-02');
    expect(prompt).toContain('Motion Klicks');
    expect(prompt).toContain('Edit client reel tomorrow');
  });

  it('validates and normalises a valid AI task draft', () => {
    const draft = parseAITaskDraft(JSON.stringify({
      title: 'Edit client reel', notes: 'Use approved footage', date: '2027-01-03',
      duration: 45.4, priority: 'high', project: 'motion klicks', dueTime: '18:30', recurrence: 'none'
    }), '2027-01-02', projects);
    expect(draft).toEqual({
      title: 'Edit client reel', notes: 'Use approved footage', date: '2027-01-03',
      duration: 45, priority: 'high', project: 'Motion Klicks', dueTime: '18:30', recurrence: 'none'
    });
  });

  it('uses safe defaults for invalid optional fields', () => {
    const draft = parseAITaskDraft(JSON.stringify({
      title: 'Prepare storyboard', date: 'bad-date', duration: 900, priority: 'critical',
      project: 'Unknown', dueTime: '29:99', recurrence: 'hourly'
    }), '2027-01-02', projects);
    expect(draft.date).toBe('2027-01-02');
    expect(draft.duration).toBe(600);
    expect(draft.priority).toBe('medium');
    expect(draft.project).toBe('Personal');
    expect(draft.dueTime).toBeUndefined();
    expect(draft.recurrence).toBe('none');
  });

  it('rejects invalid JSON and missing task titles', () => {
    expect(() => parseAITaskDraft('not json', '2027-01-02', projects)).toThrow('invalid task draft');
    expect(() => parseAITaskDraft(JSON.stringify({ title: ' ' }), '2027-01-02', projects)).toThrow('valid task title');
  });

  it('accepts JSON fenced responses from the model', () => {
    const draft = parseAITaskDraft('```json\n{"title":"Call client"}\n```', '2027-01-02', projects);
    expect(draft.title).toBe('Call client');
  });
});
