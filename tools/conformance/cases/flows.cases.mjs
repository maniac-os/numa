// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Pure flow helpers: onboarding, persona, topics, reminders, intro, day plan and routines.
import { loadModel, NOW } from '../lib.mjs';

const H = 3600000;
const local = (dayOffset, h, min = 0) => { const d = new Date(NOW); d.setDate(d.getDate() + dayOffset); d.setHours(h, min, 0, 0); return d.getTime(); };
const matrix = (fn, list) => ({ id: `${fn}.matrix`, covers: [fn], run: m => list.map(args => ({ args, value: m[fn](...args) })) });
const suite = (model, zones, cases) => ({ model, zones, load: () => loadModel(model), cases });

const safe = fn => { try { return fn(); } catch (error) { return { error: error.message }; } };
const tones = ['calma', 'directo', 'animo', 'humor', 'custom', '', 'CALMA', 'nope'];
const access = (source, over = {}) => ({ source, support: 'supported', granted: false, activated: false, requested: false, ...over });

export default [
  suite('OnboardingFlow', ['UTC'], [
    matrix('nextInterviewQuestion', [[0], [1], [2], [3], [4], [5], [6], [3, true]]),
    matrix('resumeQuestion', [[0, undefined], [3, 1], [4, 2], [5, 3, 'summary'], [2, 4, 'custom']]),
    matrix('interviewPrompt', [[0], [1], [2], [3], [4], [5], [9]]),
    matrix('sanitizedHistory', [[undefined], [[]], [[{ question: 1, at: 1 }, { question: 'x' }, null]]]),
    matrix('previousReviewQuestion', [[0], [1], [2], [3], [4], [5]]),
    matrix('reviewOrigin', [['settings', true], ['settings', false], [undefined, true], ['onboarding', true]])
  ]),
  suite('Persona', ['UTC'], [
    matrix('normalizePersonaTone', tones.map(t => [t])),
    matrix('personaToneLabel', tones.map(t => [t])),
    matrix('normalizePersonaTones', [[undefined], [[], 'directo'], [['calma', 'calma', 'nope', 'humor']], [['custom']], [['calma', 'directo', 'animo', 'humor']]]),
    matrix('primaryPersonaTone', [[['calma'], ''], [[], 'Hablame claro'], [['calma', 'humor'], ''], [[], '']]),
    matrix('isPersonaToneSelected', [[['calma'], ''], [[], ' '], [[], 'x']]),
    matrix('togglePersonaStyle', [[['calma'], 'calma'], [['calma'], 'humor'], [[], 'nope']]),
    matrix('personaSelectionLabel', [[['calma'], ''], [['calma', 'humor'], ''], [[], 'Mi estilo'], [[], '']]),
    matrix('personaCombinationSummary', [[['calma'], ''], [['calma', 'humor'], 'x'], [[], 'Mi estilo'], [[], '']]),
    matrix('localConfirmationPhrase', tones.map(t => [t])),
    matrix('personaConfirmationPhrase', [[['calma'], ''], [['directo', 'humor'], ''], [[], 'Mi estilo']]),
    { id: 'files', covers: ['emptyPersonaFiles', 'validPersonaFiles', 'validStoredPersonaFiles', 'localPersonaFiles'], run: m => {
      const files = m.localPersonaFiles('Ana', 'Estudio de noche', ['calma', 'humor'], '');
      return { empty: m.emptyPersonaFiles(), files, valid: [m.validPersonaFiles(files), m.validPersonaFiles(m.emptyPersonaFiles()), m.validStoredPersonaFiles(files), m.validPersonaFiles({ ...files, soul: 'x'.repeat(20001) })] };
    } }
  ]),
  suite('ReminderTopics', ['UTC'], [
    matrix('normalizeTopics', [[undefined], [['study', 'nope', 'study', 'leisure', 'work']]]),
    matrix('toggleTopic', [[['study'], 'study'], [['study'], 'work'], [[], 'nope']]),
    matrix('topicCount', [[['study'], ''], [['study'], 'Pagar luz'], [[], '  ']]),
    matrix('topicsContext', [[['study', 'payments'], 'Pagar la luz'], [[], ''], [['leisure'], '']]),
    matrix('validTopics', [[[], ''], [['study'], ''], [[], 'x'], [['study', 'work', 'appointments', 'payments', 'routines', 'projects', 'leisure'], 'x'.repeat(300)]])
  ]),
  suite('OnboardingProfile', ['UTC'], [
    matrix('personalAnswers', [[{}], [{ currentNeed: ' Ordenar ', difficulties: ['olvidos', 'x', 'olvidos'], dayRhythm: 'noche', suggestionWindows: ['evening', 'nope', 'open'] }]]),
    matrix('toggleWindow', [[['morning'], 'morning'], [['morning'], 'open'], [['open'], 'evening'], [[], 'nope']]),
    matrix('personalLines', [[{ currentNeed: 'Ordenar', difficulties: ['olvidos'], dayRhythm: 'regular', suggestionWindows: ['morning'] }], [{}]]),
    matrix('withoutCurrentContext', [['# Usuario\n\n## Contexto actual\nalgo\n\n## Otra\nx'], ['sin secciones']]),
    { id: 'catalogs', covers: ['examplesFor', 'ideasFor', 'SUGGESTION_WINDOWS', 'WINDOWS'], run: m => ({ examples: m.examplesFor(), ideas: m.ideasFor(), windows: m.SUGGESTION_WINDOWS, options: m.WINDOWS }) }
  ]),
  suite('ReminderFlow', ['UTC'], [
    ...['reminderOrigin', 'exitStop', 'successStop'].map(fn => matrix(fn, ['home', 'recommendation', 'reminders', 'suggestions', 'x', ''].map(o => [o]))),
    matrix('scheduleBackStop', [['home', 'voice', true], ['home', 'voice', false], ['recommendation', 'voice', true], ['reminders', 'suggestion', true], ['suggestions', 'voice', true]]),
    matrix('understoodTitle', [['pagar la luz'], ['  Pagar la luz.  '], [''], ['x'.repeat(200)]])
  ]),
  suite('RecommendationIntro', ['UTC'], [
    { id: 'scenes', covers: ['introScenes', 'introMove', 'lapsedSources', 'reaskLocationHelp', 'reaskScenes', 'isReask'], run: m => {
      const all = [access('activity'), access('location'), access('pulse')];
      const granted = all.map(a => ({ ...a, granted: true, activated: true, requested: true, decision: 'granted' }));
      const lapsed = granted.map(a => a.source === 'location' ? { ...a, granted: false } : a);
      const scenes = m.introScenes(all), settings = m.introScenes(all, true);
      return { scenes, settings, moves: scenes.flatMap(s => [m.introMove(s, scenes), m.introMove(s, scenes, true), m.introMove(s, settings, false, true)]),
        lapsed: [granted, lapsed].map(a => m.lapsedSources(a)), lapsedOff: m.lapsedSources(lapsed, 'off'),
        help: ['unknown', 'on', 'off'].map(state => m.reaskLocationHelp(lapsed, m.lapsedSources(lapsed, state), state)),
        reask: m.reaskScenes(m.lapsedSources(lapsed)), isReask: [m.isReask(scenes), m.isReask(m.reaskScenes(['location'])), m.isReask([])] };
    } },
    matrix('introPhrase', ['opening', 'activity', 'location', 'location-help', 'pulse', 'closing', 'x'].map(s => [s])),
    { id: 'introAction.matrix', covers: ['introAction'], run: m => ['opening', 'activity', 'location', 'pulse', 'closing'].flatMap(s => [undefined, access(s), access(s, { granted: true }), access(s, { support: 'unsupported' })].map(a => ({ s, a, consent: [m.introAction(s, a), m.introAction(s, a, false)] }))) },
    matrix('locationHelpAction', [[true, 'on'], [false, 'off'], [false, 'unknown'], [true, 'off']]),
    matrix('locationSettingsHint', [['es'], ['es-MX'], ['en'], ['']])
  ]),
  suite('DayPlan', 'all', [
    { id: 'clock.matrix', covers: ['dayKey', 'dayHour', 'dayDateOffset', 'dayAt', 'dayCount', 'dayTime', 'dayActivityFloor', 'DAY_DISCARDED_LIMIT'], run: m => {
      const zones = ['UTC', 'America/Mexico_City', 'America/New_York', 'Asia/Kolkata'];
      const instants = [NOW, Date.UTC(2026, 2, 8, 6, 59), Date.UTC(2026, 2, 8, 7, 1), Date.UTC(2026, 10, 1, 5, 30), Date.UTC(2026, 11, 31, 23, 59), Date.UTC(2027, 0, 1, 0, 0)];
      return { limit: m.DAY_DISCARDED_LIMIT,
        keys: zones.flatMap(z => instants.map(t => ({ z, t, key: m.dayKey(t, z), hour: m.dayHour(t, z), count: m.dayCount(t, z), time: m.dayTime(t, z), floor: m.dayActivityFloor(t, m.dayKey(t, z), z) }))),
        offsets: [['2026-12-31', 1], ['2026-03-07', 1], ['2026-02-28', 1], ['2028-02-28', 1], ['2026-01-01', -1]].map(([d, n]) => m.dayDateOffset(d, n)),
        at: zones.flatMap(z => [['2026-12-06', 0, 0], ['2026-12-06', 9, 30], ['2026-03-08', 2, 30], ['2026-11-01', 1, 30], ['2026-12-06', 23, 59]].map(([d, h, mi]) => ({ z, d, h, mi, at: m.dayAt(d, z, h, mi) }))) };
    } },
    { id: 'state', covers: ['emptyDayState', 'newDayPlan', 'parseDayState', 'currentDayState', 'dayNeedsPreparation', 'dayPlanHeading', 'visibleDayPlans'], run: m => {
      const z = Intl.DateTimeFormat().resolvedOptions().timeZone, plan = m.newDayPlan('plan-1', NOW, z);
      const state = { ...m.emptyDayState(), draft: plan };
      return { empty: m.emptyDayState(), plan, heading: m.dayPlanHeading(plan, NOW), headingNull: m.dayPlanHeading(null, NOW), parsed: ['', '{', '[]', JSON.stringify(state)].map(raw => safe(() => m.parseDayState(raw))),
        current: m.currentDayState(state, NOW + 2 * 86400000, z), needs: [m.dayNeedsPreparation(m.emptyDayState(), NOW, z), m.dayNeedsPreparation(state, NOW, z)], visible: m.visibleDayPlans(state) };
    } }
  ]),
  suite('DayPlanReview', 'all', [
    { id: 'review', covers: ['dayReviewPlaces', 'dayReviewHours', 'dayReviewDate', 'dayReviewReplacement'], run: m => {
      const item = { id: 'a1', title: 'Café', startAt: local(0, 10), endAt: local(0, 11), place: { name: 'Café Centro', latitude: 19.43, longitude: -99.13 } };
      const plan = { id: 'p1', date: new Date(local(0, 12)).toISOString().slice(0, 10), activities: [item, { ...item, id: 'a2', place: undefined }] };
      return { places: [m.dayReviewPlaces(plan), m.dayReviewPlaces(null)], hours: m.dayReviewHours(item), date: [m.dayReviewDate(plan), m.dayReviewDate(null)], replacement: [m.dayReviewReplacement(plan, []), m.dayReviewReplacement(plan, [plan]), m.dayReviewReplacement(null, [])] };
    } }
  ]),
  suite('RoutineSuggestions', 'all', [
    matrix('routineKey', [['Pagar la luz'], ['Tomar la Medicina'], ['Ir al gimnasio 🙂'], ['Árbol, Ñandú y más'], ['']]),
    { id: 'moments', covers: ['formatWindow', 'suggestionDay', 'suggestionMoment'], run: m => [[0, 8, 9], [0, 11, 13], [1, 19, 20], [2, 0, 1], [6, 23, 23]]
      .map(([d, a, b]) => ({ d, a, b, window: m.formatWindow(local(d, a), local(d, b, 30)), day: m.suggestionDay(local(d, a), NOW), moment: m.suggestionMoment({ dueAt: local(d, a), windowStart: local(d, a), windowEnd: local(d, b, 30) }, NOW) })) },
    { id: 'suggest.sample', covers: ['sampleRoutine', 'suggestRoutineReminders', 'sanitizedRoutineLog'], run: m => {
      const log = m.sampleRoutine(NOW);
      return { log: m.sanitizedRoutineLog(log, NOW).length, suggestions: m.suggestRoutineReminders(log, [], [], NOW) };
    } }
  ])
];
