import { describe, expect, it } from 'vitest';
import { readLegacyLifeOSData } from './storage';
import type { LifeOSData } from './storage';

const defaults: LifeOSData = {
  tasks: [], projects: [], goals: [],
  settings: { wakeTime: '10:00', sleepTime: '03:00', breakMinutes: 15 }
};
function memoryStorage(values: Record<string, string>) {
  const data = { ...values };
  return {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => { data[key] = value; }
  };
}
describe('readLegacyLifeOSData', () => {
  it('preserves valid legacy tasks, projects, goals and settings', () => {
    const task = { id: 't1', title: 'Edit', date: '2027-01-01' };
    const project = { id: 'p1', name: 'Motion Klicks' };
    const goal = { id: 'g1', title: 'Fitness' };
    const storage = memoryStorage({
      'lifeos-tasks': JSON.stringify([task]), 'lifeos-projects': JSON.stringify([project]),
      'lifeos-goals': JSON.stringify([goal]), 'lifeos-settings': JSON.stringify({ wakeTime: '11:00', sleepTime: '02:00', breakMinutes: 20 })
    });
    const result = readLegacyLifeOSData(storage, defaults);
    expect(result.tasks).toEqual([task]);
    expect(result.projects).toEqual([project]);
    expect(result.goals).toEqual([goal]);
    expect(result.settings.wakeTime).toBe('11:00');
    expect(result.settings.breakMinutes).toBe(20);
  });
  it('stops migration when a legacy section contains malformed JSON', () => {
    expect(() => readLegacyLifeOSData(memoryStorage({ 'lifeos-tasks': '{' }), defaults))
      .toThrow('lifeos-tasks');
  });
  it('stops migration when legacy storage cannot be read', () => {
    const blockedStorage = { getItem: () => { throw new Error('Storage access denied'); } };
    expect(() => readLegacyLifeOSData(blockedStorage, defaults)).toThrow('Storage access denied');
  });
  it('recovers from null settings without crashing', () => {
    const result = readLegacyLifeOSData(memoryStorage({ 'lifeos-settings': 'null' }), defaults);
    expect(result.settings).toEqual(defaults.settings);
  });
  it('clamps invalid break duration to supported range', () => {
    const result = readLegacyLifeOSData(memoryStorage({ 'lifeos-settings': JSON.stringify({ breakMinutes: 999 }) }), defaults);
    expect(result.settings.breakMinutes).toBe(120);
  });
});

describe('createSerialWriteQueue', () => {
  it('writes snapshots in call order even when a later write is faster', async () => {
    const { createSerialWriteQueue } = await import('./storage');
    const enqueue = createSerialWriteQueue<void>();
    const order: number[] = [];
    const first = enqueue(async () => {
      await new Promise(resolve => setTimeout(resolve, 15));
      order.push(1);
    });
    const second = enqueue(async () => { order.push(2); });
    await Promise.all([first, second]);
    expect(order).toEqual([1, 2]);
  });

  it('continues processing after a failed write', async () => {
    const { createSerialWriteQueue } = await import('./storage');
    const enqueue = createSerialWriteQueue<void>();
    const order: number[] = [];
    const failed = enqueue(async () => { order.push(1); throw new Error('write failed'); });
    const next = enqueue(async () => { order.push(2); });
    await expect(failed).rejects.toThrow('write failed');
    await next;
    expect(order).toEqual([1, 2]);
  });
});
