import { describe, it, expect } from 'vitest';
import './setup.js';

const P = globalThis.Priority;
const S = globalThis.Storage;
const Store = globalThis.Store;
const Utils = globalThis.Utils;

describe('custom recurrence engine (v2.5.4)', () => {
  it('Storage normalizes custom recurrence: unit + weekdays, clamped interval', () => {
    const t = S.normalizeTask({ title: 'X', recurrence: { type: 'custom', interval: 3, unit: 'week', weekdays: [1, 3, 1] } });
    expect(t.recurrence).toEqual({ type: 'custom', interval: 3, unit: 'week', weekdays: [1, 3] });
    const t2 = S.normalizeTask({ title: 'X', recurrence: { type: 'custom', interval: 99, unit: 'nope' } });
    expect(t2.recurrence).toEqual({ type: 'custom', interval: 52, unit: 'week', weekdays: [] });
    const t3 = S.normalizeTask({ title: 'X', recurrence: { type: 'daily', interval: 2 } });
    expect(t3.recurrence).toEqual({ type: 'daily', interval: 2 });
    expect(S.RECURRENCE_TYPES).toContain('custom');
  });

  it('every N days matches only on the Nth day', () => {
    const r = { type: 'custom', interval: 3, unit: 'day', weekdays: [] };
    expect(P.recurrenceMatches(r, '2026-01-01', '2026-01-01')).toBe(true);
    expect(P.recurrenceMatches(r, '2026-01-01', '2026-01-04')).toBe(true);
    expect(P.recurrenceMatches(r, '2026-01-01', '2026-01-07')).toBe(true);
    expect(P.recurrenceMatches(r, '2026-01-01', '2026-01-03')).toBe(false);
    expect(P.recurrenceMatches(r, '2026-01-01', '2025-12-31')).toBe(false);
  });

  it('every N weeks on picked weekdays matches the chosen days of every Nth week', () => {
    // 2026-01-05 is a Monday. Every 2 weeks on Mon and Wed.
    const r = { type: 'custom', interval: 2, unit: 'week', weekdays: [1, 3] };
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-07')).toBe(true);  // Wed, same week
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-12')).toBe(false); // Mon, off week
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-14')).toBe(false); // Wed, off week
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-19')).toBe(true);  // Mon, 2nd week
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-21')).toBe(true);  // Wed, 2nd week
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-20')).toBe(false); // Tue
  });

  it('every N weeks with no weekdays repeats on the same weekday', () => {
    const r = { type: 'custom', interval: 2, unit: 'week', weekdays: [] };
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-19')).toBe(true);  // +14d, same dow
    expect(P.recurrenceMatches(r, '2026-01-05', '2026-01-12')).toBe(false); // +7d
  });

  it('every N months matches the same day of the month', () => {
    const r = { type: 'custom', interval: 3, unit: 'month', weekdays: [] };
    expect(P.recurrenceMatches(r, '2026-01-10', '2026-04-10')).toBe(true);
    expect(P.recurrenceMatches(r, '2026-01-10', '2026-02-10')).toBe(false);
    expect(P.recurrenceMatches(r, '2026-01-10', '2026-04-11')).toBe(false);
  });

  it('legacy presets still behave exactly as before', () => {
    expect(P.recurrenceMatches({ type: 'weekly', interval: 1 }, '2026-01-05', '2026-01-12')).toBe(true);
    expect(P.recurrenceMatches({ type: 'biweekly', interval: 1 }, '2026-01-05', '2026-01-12')).toBe(false);
    expect(P.recurrenceMatches({ type: 'daily', interval: 2 }, '2026-01-01', '2026-01-03')).toBe(true);
    expect(P.eventOccursOn({ date: '2026-01-05', recurrence: { type: 'weekly', interval: 1 } }, '2026-01-12')).toBe(true);
  });

  it('labels custom repeats readably', () => {
    expect(P.recurrenceLabel({ recurrence: { type: 'custom', interval: 3, unit: 'week', weekdays: [1, 3] } }))
      .toContain('every 3 weeks on Mon, Wed');
    expect(P.recurrenceLabel({ recurrence: { type: 'custom', interval: 2, unit: 'day', weekdays: [] } }))
      .toContain('every 2 days');
    expect(P.recurrenceLabel({ recurrence: { type: 'custom', interval: 1, unit: 'month', weekdays: [] } }))
      .toContain('every month');
  });

  it('recurring tasks spawn on the next custom occurrence', () => {
    const base = S.emptyState();
    base.tasks.push(S.normalizeTask({
      title: 'Chore',
      dueDate: '2026-01-05',
      status: 'not-started',
      recurrence: { type: 'custom', interval: 2, unit: 'week', weekdays: [6] } // every 2 weeks on Sat
    }));
    Store.replaceState(base);
    Store.setTaskStatus(Store.get().tasks[0].id, 'completed');
    const spawned = Store.get().tasks.find(t => t.id !== Store.get().tasks[0].id && t.title === 'Chore');
    expect(spawned).toBeTruthy();
    // 2026-01-05 (Mon): Sat Jan 10 is week 0 (same week) -> occurs; next spawn after completing Jan 10 task
    // is Sat Jan 24 (week 2). From Jan 5 anchor: Jan 10 has weekDiff 0, occurs.
    expect(spawned.dueDate).toBe('2026-01-10');
    expect(spawned.status).toBe('not-started');
  });
});
