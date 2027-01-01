import { describe, expect, it } from 'vitest';
import { getDailyRoutineReminder, type AutomationPreferences } from './automation';

const defaults: AutomationPreferences = {
  morningEnabled: true, morningTime: '10:15',
  eveningEnabled: true, eveningTime: '02:30'
};

describe('getDailyRoutineReminder', () => {
  it('returns the morning planning reminder inside its 15-minute window', () => {
    expect(getDailyRoutineReminder(defaults, '2027-01-02', 10 * 60 + 20)).toMatchObject({
      key: 'lifeos-routine-morning-2027-01-02',
      title: 'LifeOS · Plan your day'
    });
  });
  it('returns the night review reminder and handles times after midnight', () => {
    expect(getDailyRoutineReminder(defaults, '2027-01-02', 2 * 60 + 35)?.key).toBe('lifeos-routine-evening-2027-01-02');
  });
  it('respects disabled routines and ignores times outside the reminder window', () => {
    expect(getDailyRoutineReminder({ ...defaults, morningEnabled: false, eveningEnabled: false }, '2027-01-02', 615)).toBeNull();
    expect(getDailyRoutineReminder(defaults, '2027-01-02', 10 * 60 + 30)).toBeNull();
  });
  it('rejects malformed schedule times', () => {
    expect(getDailyRoutineReminder({ ...defaults, morningTime: '29:90' }, '2027-01-02', 615)).toBeNull();
  });
});
