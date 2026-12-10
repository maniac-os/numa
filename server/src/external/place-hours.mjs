// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// A deliberately explicit subset of published OSM hours. Unsupported rules,
// holidays or missing time zones remain unknown, never guessed from coordinates.
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
function local(timeZone, at) {
  try {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
    const get = kind => p.find(item => item.type === kind).value;
    return { date: `${get('year')}-${get('month')}-${get('day')}`, day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
      minute: Number(get('hour')) * 60 + Number(get('minute')) };
  } catch { return null; }
}
function daySet(value) {
  if (!value) return DAYS.map((_, i) => i);
  const result = [];
  for (const group of value.split(',')) {
    const [a, b] = group.split('-').map(day => DAYS.indexOf(day));
    if (a < 0 || b === -1) return null;
    if (b === undefined) result.push(a);
    else for (let i = a, n = 0; n < 7; n++, i = (i + 1) % 7) { result.push(i); if (i === b) break; }
  }
  return result;
}
export function publishedOpening(hours, timeZone, targetAt) {
  const result = { state: 'unknown', basis: 'published_schedule_only', targetAt, timeZone: timeZone || null, reason: 'missing_or_unsupported_schedule',
    summary: 'Horario no publicado o no interpretable: confirma antes de ir.' };
  const current = typeof timeZone === 'string' && local(timeZone, targetAt);
  if (!current || typeof hours !== 'string' || !hours.trim() || hours.length > 1200) return result;
  if (hours.trim() === '24/7') return { ...result, state: 'open', reason: 'weekly_schedule', todayHours: '24 horas', summary: 'Abierto las 24 horas según su horario publicado.', always: true };
  const rules = [];
  for (const text of hours.split(';').map(value => value.trim()).filter(Boolean)) {
    const match = text.match(/^(?:(\d{4}-\d{2}-\d{2}|(?:Su|Mo|Tu|We|Th|Fr|Sa)(?:[-,](?:Su|Mo|Tu|We|Th|Fr|Sa))*)\s+)?(off|closed|(?:\d{2}:\d{2}-\d{2}:\d{2})(?:,\d{2}:\d{2}-\d{2}:\d{2})*)$/);
    if (!match) return result;
    const date = /^\d/.test(match[1] || '') ? match[1] : null, days = date ? [] : daySet(match[1]);
    if (!days) return result;
    const intervals = ['off', 'closed'].includes(match[2]) ? [] : match[2].split(',').map(range => range.split('-').map(value => {
      const [h, m] = value.split(':').map(Number); return h <= 24 && m < 60 && (h < 24 || m === 0) ? h * 60 + m : NaN;
    }));
    if (intervals.some(([start, end]) => !Number.isFinite(start) || !Number.isFinite(end) || start >= 1440 || start === end)) return result;
    rules.push({ date, days, intervals });
  }
  const matches = (rule, value) => rule.date ? rule.date === value.date : rule.days.includes(value.day);
  const yesterdayDate = new Date(Date.UTC(...current.date.split('-').map((value, i) => Number(value) - (i === 1 ? 1 : 0))) - 86400000).toISOString().slice(0, 10);
  const yesterday = { date: yesterdayDate, day: (current.day + 6) % 7 };
  const selected = value => { const exact = rules.filter(rule => rule.date === value.date); return exact.length ? exact.slice(-1) : rules.filter(rule => !rule.date && matches(rule, value)).slice(-1); };
  const todayRules = selected(current), previousRules = selected(yesterday);
  if (todayRules.some(rule => !rule.intervals.length)) return { ...result, state: 'closed', reason: 'published_closure', todayHours: 'cerrado', summary: 'Cerrado ese día según su horario publicado.' };
  const clock = minute => String(Math.floor((minute % 1440) / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
  const intervals = todayRules.flatMap(rule => rule.intervals);
  const current_ = intervals.find(([a, b]) => a < b ? current.minute >= a && current.minute < b : current.minute >= a);
  const overnight = previousRules.flatMap(rule => rule.intervals).find(([a, b]) => b < a && current.minute < b);
  const open = !!current_ || !!overnight;
  const todayHours = intervals.length ? intervals.map(([a, b]) => clock(a) + '–' + clock(b)).join(', ') : null;
  const closesAt = open ? clock((current_ || overnight)[1]) : null;
  const next = open ? null : intervals.filter(([a]) => a > current.minute).sort((x, y) => x[0] - y[0])[0];
  const opensAt = next ? clock(next[0]) : null;
  // Minutes from targetAt in the place's zone; an overnight interval closes after midnight.
  const closeMinute = open ? (current_ ? (current_[1] > current_[0] ? current_[1] : current_[1] + 1440) : overnight[1]) : null;
  const minutesUntilClose = open ? closeMinute - current.minute : null;
  const minutesUntilOpen = next ? next[0] - current.minute : null;
  const nextCloseAfterOpen = next ? (next[1] > next[0] ? next[1] : next[1] + 1440) - current.minute : null;
  const summary = open ? 'Abierto a esa hora; cierra a las ' + closesAt + ' según su horario publicado.' :
    opensAt ? 'Cerrado a esa hora; abre a las ' + opensAt + ' según su horario publicado.' : 'Cerrado a esa hora y no vuelve a abrir ese día según su horario publicado.';
  return { ...result, state: open ? 'open' : 'closed', reason: 'weekly_or_dated_schedule', todayHours, closesAt, opensAt, summary,
    minutesUntilClose, minutesUntilOpen, ...(next ? { minutesUntilCloseAfterOpen: nextCloseAfterOpen } : {}) };
}
