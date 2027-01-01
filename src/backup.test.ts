import { describe, expect, it } from 'vitest';
import { parseLifeOSBackup } from './backup';

const validTask = { id: 't1', title: 'Task', notes: '', date: '2027-01-01', startTime: '10:00', duration: 30, priority: 'high', status: 'todo', project: 'Work', createdAt: 1 };
const validProject = { id: 'p1', name: 'Work', description: '', deadline: '', status: 'active' };
const validGoal = { id: 'g1', title: 'Fitness', category: 'Personal', target: 30, current: 10, unit: 'days', deadline: '2027-02-01', status: 'active', createdAt: 1 };

describe('parseLifeOSBackup', () => {
  it('accepts a valid LifeOS backup', () => {
    expect(parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', version: 1, tasks: [validTask], projects: [validProject] })).tasks).toHaveLength(1);
  });
  it('rejects malformed JSON and unrelated files', () => {
    expect(() => parseLifeOSBackup('{')).toThrow('not valid JSON');
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'Other', tasks: [], projects: [] }))).toThrow('valid LifeOS backup');
  });
  it('rejects incomplete task records before restore', () => {
    const incomplete = { id: 't2', title: 'Missing notes', date: '2027-01-01', startTime: '10:00', duration: 0, priority: 'low', status: 'todo' };
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [incomplete], projects: [validProject] })))
      .toThrow('invalid task or project');
  });
  it('rejects malformed task and project entries', () => {
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [{}], projects: [validProject] }))).toThrow('invalid task or project');
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [validTask], projects: [{}] }))).toThrow('invalid task or project');
  });
  it('accepts and preserves valid goal data with its full type', () => {
    const backup = parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], goals: [validGoal] }));
    expect(backup.goals?.[0]).toEqual(validGoal);
  });
  it('rejects malformed goal entries', () => {
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], goals: [{}] }))).toThrow('goals data is invalid');
  });
  it('rejects malformed optional sections', () => {
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], goals: {} }))).toThrow('goals data is invalid');
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], settings: [] }))).toThrow('settings data is invalid');
  });
  it('accepts valid automation preferences in a backup', () => {
    const automationPreferences = { morningEnabled: true, morningTime: '10:15', eveningEnabled: false, eveningTime: '02:30' };
    expect(parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], automationPreferences })).automationPreferences).toEqual(automationPreferences);
  });
  it('rejects invalid automation preferences', () => {
    expect(() => parseLifeOSBackup(JSON.stringify({ app: 'LifeOS', tasks: [], projects: [], automationPreferences: { morningEnabled: true, morningTime: '29:99', eveningEnabled: true, eveningTime: '02:30' } }))).toThrow('automation preferences are invalid');
  });
});
