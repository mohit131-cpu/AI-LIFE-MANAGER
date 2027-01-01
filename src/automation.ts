export interface AutomationPreferences {
  morningEnabled: boolean;
  morningTime: string;
  eveningEnabled: boolean;
  eveningTime: string;
}

export interface DailyRoutineReminder {
  key: string;
  title: string;
  body: string;
}

function parseTime(value: string): number | null {
  const match = /^(\\d{2}):(\\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : null;
}

/** Returns one daily check-in during its 15-minute window, with a stable once-per-day key. */
export function getDailyRoutineReminder(
  preferences: AutomationPreferences,
  currentDate: string,
  currentMinutes: number
): DailyRoutineReminder | null {
  const routines = [
    { enabled: preferences.morningEnabled, time: preferences.morningTime, id: 'morning', title: 'LifeOS · Plan your day', body: 'Review your priorities and shape today’s schedule.' },
    { enabled: preferences.eveningEnabled, time: preferences.eveningTime, id: 'evening', title: 'LifeOS · Daily review', body: 'Review completed work and reschedule anything still open.' }
  ];
  for (const routine of routines) {
    if (!routine.enabled) continue;
    const scheduled = parseTime(routine.time);
    if (scheduled === null || currentMinutes < scheduled || currentMinutes >= scheduled + 15) continue;
    return { key: `lifeos-routine-${routine.id}-${currentDate}`, title: routine.title, body: routine.body };
  }
  return null;
}
