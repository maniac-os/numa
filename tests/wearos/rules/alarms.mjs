// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { defineRule } from '../lib/engine.mjs';
import { elements } from '../lib/xml.mjs';
import { A, P, constStrings } from './_util.mjs';

const doc = 'docs/wear-os-quality-standards.md#42-alarms-reminders-and-notifications';
const EXACT = ['setExact', 'setExactAndAllowWhileIdle', 'setAlarmClock'];
const RESCHEDULE = [
  'android.intent.action.BOOT_COMPLETED',
  'android.intent.action.TIME_SET',
  'android.intent.action.TIMEZONE_CHANGED',
  'android.intent.action.MY_PACKAGE_REPLACED',
  'android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED'
];
const VOLATILE = ['currentTimeMillis', 'nanoTime', 'elapsedRealtime', 'Random', 'random', 'nextInt', 'UUID', 'randomUUID', 'Instant', 'now'];
const CHANNELS = ['reminders', 'suggestions'];

export default [
  defineRule({
    id: 'ALARM-01', area: 'ALARM', level: 'Required', doc, title: 'Exact alarms only in ReminderScheduler with fallback',
    check: ctx => {
      const files = ctx.project.shipped();
      for (const { path, file } of files) {
        if (path !== P.reminderScheduler) {
          for (const n of EXACT) for (const c of file.calls(n)) ctx.fail(path, c.line, `${n}: exact alarms belong only in ReminderScheduler.`);
        }
      }
      const r = ctx.project.kotlinFile(P.reminderScheduler);
      if (!r) return ctx.pending(`${P.reminderScheduler} does not exist yet.`);
      if (!r.calls('canScheduleExactAlarms').length) ctx.fail(P.reminderScheduler, 1, 'Check canScheduleExactAlarms() before scheduling an exact alarm.');
      if (!r.calls('setWindow').length) ctx.fail(P.reminderScheduler, 1, 'Provide a setWindow fallback when exact alarms are unavailable.');
      if (!EXACT.some(n => r.calls(n).length)) ctx.fail(P.reminderScheduler, 1, 'Schedule an exact alarm when permission is granted.');
    }
  }),
  defineRule({
    id: 'ALARM-02', area: 'ALARM', level: 'Required', doc, title: 'AlarmManager only in the two schedulers',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        if (![P.reminderScheduler, P.suggestionScheduler].includes(path)) {
          for (const tok of file.idents) {
            if (['AlarmManager', 'ALARM_SERVICE', 'AlarmManagerCompat'].includes(tok.value)) {
              ctx.fail(path, tok.line, `${tok.value}: only ReminderScheduler and SuggestionScheduler may use AlarmManager.`);
            }
          }
        }
      }
    }
  }),
  defineRule({
    id: 'ALARM-03', area: 'ALARM', level: 'Required', doc, title: 'Reschedule receiver handles boot, time, zone, update, and permission',
    check: ctx => {
      const m = ctx.project.manifest();
      if (!m) return ctx.pending('app/src/main/AndroidManifest.xml does not exist yet.');
      const receiver = elements(m, 'receiver').find(r => /RescheduleReceiver$/.test(r.attrs[A + 'name'] || ''));
      if (!receiver) return ctx.fail(ctx.project.manifestPath(), 1, 'Missing RescheduleReceiver declaration.');
      const actions = elements(receiver, 'action').map(a => a.attrs[A + 'name']);
      for (const a of RESCHEDULE) if (!actions.includes(a)) ctx.fail(ctx.project.manifestPath(), receiver.line, `RescheduleReceiver must listen for ${a}.`);
      const perms = elements(m, 'uses-permission').map(e => e.attrs[A + 'name']);
      if (!perms.includes('android.permission.RECEIVE_BOOT_COMPLETED')) ctx.fail(ctx.project.manifestPath(), 1, 'Declare RECEIVE_BOOT_COMPLETED.');
    }
  }),
  defineRule({
    id: 'ALARM-04', area: 'ALARM', level: 'Required', doc, title: 'Stable PendingIntent request codes',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const fn of ['getBroadcast', 'getActivity', 'getService', 'getForegroundService']) {
          for (const c of file.calls(fn)) {
            if (c.receiver !== 'PendingIntent') continue;
            let depth = 0, k = 0; const arg = [];
            for (const t of c.args) {
              if (['(', '[', '{'].includes(t.value)) depth++;
              if ([')', ']', '}'].includes(t.value)) depth--;
              if (depth === 0 && t.value === ',') { k++; continue; }
              if (k === 1) arg.push(t);
            }
            const bad = arg.find(t => VOLATILE.includes(t.value));
            if (bad) ctx.fail(path, c.line, `PendingIntent.${fn} requestCode depends on ${bad.value}; derive codes deterministically from record IDs.`);
          }
        }
      }
    }
  }),
  defineRule({
    id: 'NOTIF-01', area: 'NOTIF', level: 'Required', doc, title: 'Notification channels only in NotificationChannels with approved IDs',
    check: ctx => {
      const files = ctx.project.shipped();
      for (const { path, file } of files) {
        if (path !== P.channels) {
          for (const c of file.calls('NotificationChannel')) ctx.fail(path, c.line, 'NotificationChannel: create channels only in NotificationChannels.');
          for (const c of file.calls('Builder')) if (c.receiver === 'NotificationChannelCompat') ctx.fail(path, c.line, 'NotificationChannelCompat.Builder: create channels only in NotificationChannels.');
        }
      }
      const ch = ctx.project.kotlinFile(P.channels);
      if (!ch) return ctx.pending(`${P.channels} does not exist yet.`);
      const consts = constStrings(ch), ids = [];
      for (const n of ['NotificationChannel', 'Builder']) {
        for (const c of ch.calls(n)) {
          if (n === 'Builder' && c.receiver !== 'NotificationChannelCompat') continue;
          const first = c.args[0];
          const id = first?.type === 'string' ? first.value : first?.type === 'ident' ? consts.get(first.value) ?? consts.get(c.args[2]?.value) : null;
          if (id === null || id === undefined) continue;
          ids.push(id);
          if (!CHANNELS.includes(id)) ctx.fail(P.channels, c.line, `Unapproved channel ID "${id}"; use ${CHANNELS.join(' or ')}.`);
        }
      }
      for (const need of CHANNELS) if (!ids.includes(need)) ctx.fail(P.channels, 1, `Missing channel "${need}".`);
    }
  }),
  defineRule({
    id: 'NOTIF-02', area: 'NOTIF', level: 'Required', doc, title: 'notify checks permission or enabled state first',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const c of file.calls('notify')) {
          const fn = file.functions().find(f => f.body >= 0 && c.line >= f.line && c.line <= (file.tokens[f.bodyEnd]?.line || f.line));
          const before = fn ? file.bodyTokens(fn).filter(t => t.line <= c.line) : [];
          if (!before.some(t => ['areNotificationsEnabled', 'POST_NOTIFICATIONS', 'canPostNotifications'].includes(t.value))) {
            ctx.fail(path, c.line, 'notify() called without checking areNotificationsEnabled or POST_NOTIFICATIONS first.');
          }
        }
      }
    }
  }),
  defineRule({
    id: 'NOTIF-03', area: 'NOTIF', level: 'Required', doc, title: 'Suggestion notification has three actions and ? opens the app',
    check: ctx => {
      const n = ctx.project.kotlinFile(P.suggestionNotification);
      if (!n) return ctx.pending(`${P.suggestionNotification} does not exist yet.`);
      const actions = n.calls('addAction');
      if (actions.length !== 3) ctx.fail(P.suggestionNotification, 1, `Suggestion notification must have 3 actions; found ${actions.length}.`);
      const broadcasts = n.calls('getBroadcast').filter(c => c.receiver === 'PendingIntent').length;
      const activities = n.calls('getActivity').filter(c => c.receiver === 'PendingIntent').length;
      if (broadcasts < 2) ctx.fail(P.suggestionNotification, 1, 'Accept and dismiss actions must use PendingIntent.getBroadcast without launching the app.');
      if (activities < 1) ctx.fail(P.suggestionNotification, 1, 'The inspect action (?) must launch the app via PendingIntent.getActivity.');
    }
  }),
  defineRule({
    id: 'NOTIF-04', area: 'NOTIF', level: 'Required', doc, title: 'No full-screen intents or custom RemoteViews',
    check: ctx => {
      const files = ctx.project.shipped();
      if (!files.length) return ctx.pending('No shipped Kotlin code exists in wearos/ yet.');
      for (const { path, file } of files) {
        for (const tok of file.idents) {
          if (['setFullScreenIntent', 'RemoteViews', 'setCustomContentView', 'setCustomBigContentView', 'setCustomHeadsUpContentView'].includes(tok.value)) {
            ctx.fail(path, tok.line, `${tok.value}: forbidden in Wear OS notifications.`);
          }
        }
      }
    }
  })
];
