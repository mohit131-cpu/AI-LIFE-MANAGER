import { describe, expect, it } from 'vitest';
import { parseLifeOSBackup } from './backup';

const validTask = { id: 't1', title: 'Task', notes: '', date: '2027-01-01', startTime: '10:00', duration: 30, priority: 'high', status: 'todo', project: 'Work', createdAt: 1 };
const validProject = { id: 'p1', name: 'Work', description: '', deadline: '', status: 'active' };

describe('parseLifeOSBackup', () => {
  it('accepts a valid LifeOS backup', () => {
    expect(parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', version: 1, tasks: [validTask], projects: [validProject] })).tasks).toHaveLength(1);
  });
  it('rejects malformed JSON and unrelated files', () => {
    expect(() => parseLifeOSBackup('{')).toThrow('not valid JSON');
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'Other', tasks: [], projects: [] }))).toThrow('valid LifeOS backup');
  });
  it('rejects malformed task and project entries', () => {
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [{}], projects: [validProject] }))).toThrow('invalid task or project');
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [validTask], projects: [{}] }))).toThrow('invalid task or project');
  });
  it('rejects malformed optional sections', () => {
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], goals: {} }))).toThrow('goals data is invalid');
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], settings: [] }))).toThrow('settings data is invalid');
  });
});
