import {localDay} from './taskDashboard.ts';

export const dueFilters = [
 ['all', 'Semua tarikh'],
 ['overdue', 'Overdue'],
 ['today', 'Due today'],
 ['tomorrow', 'Due tomorrow'],
 ['yesterday', 'Due yesterday'],
 ['week', 'This week'],
 ['month', 'This month'],
] as const;

export type DueFilter = typeof dueFilters[number][0];

function dayOffset(date: Date, days: number) {
 const adjusted = new Date(date);
 adjusted.setUTCDate(adjusted.getUTCDate() + days);
 return adjusted.toISOString().slice(0, 10);
}

export function dueDateMatches(dueAt: string | null, filter: DueFilter, today: string) {
 if (filter === 'all') return true;
 const timestamp = dueAt ? Date.parse(dueAt) : NaN;
 if (!Number.isFinite(timestamp)) return false;
 const dueDay = localDay(timestamp);
 const calendarDay = new Date(today + 'T00:00:00Z');
 switch (filter) {
  case 'overdue': return dueDay < today;
  case 'today': return dueDay === today;
  case 'tomorrow': return dueDay === dayOffset(calendarDay, 1);
  case 'yesterday': return dueDay === dayOffset(calendarDay, -1);
  case 'week': {
   const daysSinceMonday = (calendarDay.getUTCDay() + 6) % 7;
   return dueDay >= dayOffset(calendarDay, -daysSinceMonday)
    && dueDay <= dayOffset(calendarDay, 6 - daysSinceMonday);
  }
  case 'month': return dueDay.slice(0, 7) === today.slice(0, 7);
 }
}
