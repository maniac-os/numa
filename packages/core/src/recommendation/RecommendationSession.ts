// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Foreground coordination only. No capture, timer or model here. The pacing (last attempt, cache and
// hourly count) is exported so the app can keep it across restarts: a new process must not start over.
// Evaluations follow meaningful context changes, not sensor noise.
export const RENEW_MIN_GAP_MS: number = 60000;
// Same as the longest card life: without a relevant change, nothing is re-evaluated before expiry.
export const CACHE_LIMIT_MS: number = 3600000;
// Every build uses the same automatic pace. An automatic pass needs new relevant data
// (automaticTrigger) and respects this budget.
export const AUTOMATIC_PER_HOUR: number = 2;
export const AUTOMATIC_MIN_GAP_MS: number = 1200000;
// A reopening from a dead process renews only when the last automatic pass is at least this old.
export const COLD_START_AFTER_MS: number = 3600000;
// What the last automatic pass knew: date, ~500 m cell and granted sources. Coarse on purpose:
// the time of day, responses, reminders or memory maintenance are not new data for new ideas.
export interface DataPrint { day: string; cell: string; permissions: string; }
export interface TriggerInput { coldStart: boolean; usefulCards: number; lastAutomaticAt: number; now: number; }
function granted(value: string): boolean[] { try { const list = JSON.parse(value) as boolean[]; return Array.isArray(list) ? list : []; } catch (_) { return []; } }
// Why an automatic pass may run now, or '' when nothing relevant changed.
export function automaticTrigger(previous: DataPrint | null, current: DataPrint, input: TriggerInput): string {
  if (!previous) return 'first';
  if (current.day !== previous.day) return 'day';
  if (current.cell !== 'null' && current.cell !== previous.cell) return 'location';
  const before = granted(previous.permissions);
  if (granted(current.permissions).some((value, index) => value === true && before[index] !== true)) return 'permissions';
  if (input.usefulCards === 0) return 'no_cards';
  if (input.coldStart && input.now - input.lastAutomaticAt >= COLD_START_AFTER_MS) return 'cold_start';
  return '';
}
function validPrint(value: DataPrint | null | undefined): boolean {
  return !!value && typeof value.day === 'string' && value.day.length <= 40 && typeof value.cell === 'string' && value.cell.length <= 60 &&
    typeof value.permissions === 'string' && value.permissions.length <= 200;
}
// After a failed evaluation, automatic retries wait this long; «Nuevas» can still renew earlier.
export const FAILURE_BACKOFF_MS: number = 600000;

export class RecommendationSession {
  private epoch: number = 0;
  private active: number = 0;
  private attemptedAt: number = 0;
  private cachedKey: string = '';
  private cachedUntil: number = 0;
  private automatic: number[] = [];
  private print: DataPrint | null = null;
  // explicit: the person asked to renew. force: guided first entry (bypasses the
  // renewal gap and the hourly budget guard, never an evaluation already running).
  begin(key: string, now: number, explicit: boolean, force: boolean = false, automaticPerHour: number = AUTOMATIC_PER_HOUR): number {
    if (this.active) return 0;
    if (!force && now >= this.attemptedAt && now - this.attemptedAt < RENEW_MIN_GAP_MS) return 0;
    if (!force && !explicit && !this.automaticAllowed(now, automaticPerHour)) return 0;
    if (!force && !explicit) this.automatic.push(now);
    this.active = ++this.epoch; this.attemptedAt = now;
    return this.active;
  }
  // Automatic budget shared by Recomendaciones and the widget: a minimum gap and an hourly cap.
  automaticAllowed(now: number, perHour: number = AUTOMATIC_PER_HOUR): boolean {
    this.automatic = this.automatic.filter(at => at <= now && now - at < 3600000);
    const last = this.automatic.length ? this.automatic[this.automatic.length - 1] : 0;
    return this.automatic.length < perHour && (!last || now - last >= AUTOMATIC_MIN_GAP_MS);
  }
  noteAutomatic(now: number): void { this.automatic.push(now); }
  // «¿Qué le cambio?» asks for new ideas right away: the next search skips the one-minute gap.
  allowImmediate(): void { this.attemptedAt = 0; }
  lastAutomaticAt(): number { return this.automatic.length ? this.automatic[this.automatic.length - 1] : 0; }
  dataPrint(): DataPrint | null { return this.print; }
  // The data a pass (automatic or «Nuevas») used: later entries renew only when it changes.
  remember(print: DataPrint): void { this.print = print; }
  current(id: number): boolean { return id > 0 && id === this.active && id === this.epoch; }
  finish(id: number, key: string, now: number, until: number): void {
    if (!this.current(id)) return;
    this.cachedKey = key; this.cachedUntil = Math.min(now + CACHE_LIMIT_MS, until); this.active = 0;
  }
  cancel(): void { this.epoch++; this.active = 0; }
  pacing(): SessionPacing {
    return { attemptedAt: this.attemptedAt, cachedKey: this.cachedKey, cachedUntil: this.cachedUntil, automatic: this.automatic.slice(),
      ...(this.print ? { print: this.print } : {}) };
  }
  // Restores what a previous process recorded. Anything malformed or dated in the future is dropped,
  // and the cache is never trusted beyond its normal limit.
  restore(saved: SessionPacing | null | undefined, now: number): void {
    if (!saved || this.active) return;
    const time = (value: number): boolean => Number.isSafeInteger(value) && value > 0 && value <= now;
    if (time(saved.attemptedAt)) this.attemptedAt = saved.attemptedAt;
    if (typeof saved.cachedKey === 'string' && saved.cachedKey.length <= 400 && Number.isSafeInteger(saved.cachedUntil) && saved.cachedUntil > now) {
      this.cachedKey = saved.cachedKey; this.cachedUntil = Math.min(saved.cachedUntil, now + CACHE_LIMIT_MS);
    }
    // The last pass is kept even beyond the hourly window: a cold start compares against it.
    if (Array.isArray(saved.automatic)) this.automatic = saved.automatic.filter(at => time(at) && now - at < 86400000).slice(-6);
    if (validPrint(saved.print)) this.print = saved.print as DataPrint;
  }
}
export interface SessionPacing { attemptedAt: number; cachedKey: string; cachedUntil: number; automatic: number[]; print?: DataPrint; }
// What the app keeps on disk: the session pacing, the last widget suggestion request and a server limit in force.
export interface StoredPacing { session: SessionPacing; widgetAt: number; limitUntil: number; limitMessage: string; }
export function parseStoredPacing(raw: string, now: number): StoredPacing | null {
  if (!raw || raw.length > 2000) return null;
  try {
    const value = JSON.parse(raw) as StoredPacing;
    if (!value || typeof value !== 'object' || !value.session || typeof value.session !== 'object') return null;
    const widgetAt = Number.isSafeInteger(value.widgetAt) && value.widgetAt > 0 && value.widgetAt <= now ? value.widgetAt : 0;
    const limited = Number.isSafeInteger(value.limitUntil) && value.limitUntil > now && value.limitUntil <= now + 86400000 && typeof value.limitMessage === 'string';
    return { session: value.session, widgetAt, limitUntil: limited ? value.limitUntil : 0, limitMessage: limited ? value.limitMessage.slice(0, 120) : '' };
  } catch (_) { return null; }
}

// Coarse context for the cache key: preference periods instead of clock hours, and a
// ~500 m cell instead of raw coordinates/accuracy that jitter between fixes.
export function suggestionPeriod(date: Date): string {
  const hour = date.getHours();
  return date.toDateString() + ':' + (hour < 6 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : hour < 22 ? 'evening' : 'night');
}
export function locationCell(latitude: number, longitude: number): number[] {
  return [Math.round(latitude * 200), Math.round(longitude * 200)];
}
