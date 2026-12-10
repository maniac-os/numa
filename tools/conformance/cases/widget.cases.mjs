// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Automatic recommendation notifications and widget payloads (WidgetRecommendation).
// Zone-dependent: windows use local hours, so these run in every zone.
import { loadModel, NOW } from '../lib.mjs';

const H = 3600000;
const dayStart = () => { const d = new Date(NOW); d.setHours(0, 0, 0, 0); return d.getTime(); };
const at = (h, m = 0) => dayStart() + h * H + m * 60000;
const rec = (over = {}) => ({ id: 'rec-1', question: '¿Tomas un vaso de agua?', emotion: 'calm', icon: 'water', actionTitle: 'Tomar agua', reason: 'Llevas un rato sin pausa.', shouldNotify: true, generatedAt: at(9), ...over });

export default {
  model: 'WidgetRecommendation', zones: 'all',
  load: () => loadModel('WidgetRecommendation'),
  cases: m => {
    const queue = m.buildPreparedRecommendationBatch(rec(), at(8, 30), ['study', 'routines'], []);
    const windowsCases = [];
    for (const windows of [['morning'], ['afternoon'], ['evening'], ['morning', 'evening'], ['open'], [], ['night']])
      for (const h of [0, 7, 8, 11, 12, 17, 18, 21, 22, 23]) windowsCases.push({ windows, h, inside: m.isWithinSuggestionWindows(windows, at(h, 30)) });
    const history = (...hs) => hs.map((h, i) => ({ recommendationId: `r${i}`, question: i === 0 ? rec().question : `Otra ${i}`, sentAt: at(h) }));
    const deliver = [];
    for (const [name, windows, granted, hist, h] of [
      ['ok', ['morning', 'afternoon', 'evening'], true, [], 9], ['denied', ['morning'], false, [], 9], ['outside', ['morning'], true, [], 13],
      ['cooldown', ['morning', 'afternoon'], true, history(11.5), 12.25], ['same-window', ['morning'], true, history(8), 10],
      ['repeat-question', ['morning', 'afternoon', 'evening'], true, history(8), 19], ['third-of-day', ['morning', 'afternoon', 'evening'], true, history(8, 12).slice(0).concat([{ recommendationId: 'x', question: 'X', sentAt: at(13.5) }]), 19],
      ['yesterday', ['morning'], true, [{ recommendationId: 'y', question: rec().question, sentAt: at(-14) }], 9], ['open', ['open'], true, [], 9],
      ['not-notify', ['morning'], true, [], 9]
    ]) deliver.push({ name, h, result: m.shouldDeliverAutoNotification(name === 'not-notify' ? rec({ shouldNotify: false }) : rec(), windows, granted, hist, at(h)) });
    return [
      { id: 'constants', covers: ['RECOMMENDATION_NOTIFICATION_ID', 'RECOMMENDATION_VALIDITY_MS', 'WIDGET_MILD_IGNORE_MIN_AGE_MS', 'AUTO_NOTIFICATION_COOLDOWN_MS', 'AUTO_NOTIFICATION_MAX_PER_DAY', 'AUTO_NOTIFICATION_REPEAT_QUESTION_MS', 'NOTIFICATION_REACTION_BUTTONS', 'PREPARED_BATCH_SLOT_INTERVAL_MS', 'PREPARED_BATCH_SIZE', 'NUMA_EMOTIONS', 'RECOMMENDATION_ICONS', 'EMOTION_OPTIONS', 'CHANNEL_FEEDBACK_ACTIONS', 'PRESET_RECOMMENDATIONS'],
        run: () => ({ id: m.RECOMMENDATION_NOTIFICATION_ID, validity: m.RECOMMENDATION_VALIDITY_MS, mildIgnore: m.WIDGET_MILD_IGNORE_MIN_AGE_MS, cooldown: m.AUTO_NOTIFICATION_COOLDOWN_MS, perDay: m.AUTO_NOTIFICATION_MAX_PER_DAY, repeat: m.AUTO_NOTIFICATION_REPEAT_QUESTION_MS,
          buttons: m.NOTIFICATION_REACTION_BUTTONS, interval: m.PREPARED_BATCH_SLOT_INTERVAL_MS, batch: m.PREPARED_BATCH_SIZE, emotions: m.NUMA_EMOTIONS, icons: m.RECOMMENDATION_ICONS, emotionOptions: m.EMOTION_OPTIONS, channelActions: m.CHANNEL_FEEDBACK_ACTIONS, presets: m.PRESET_RECOMMENDATIONS }) },
      { id: 'windows.matrix', covers: ['isWithinSuggestionWindows'], run: () => windowsCases },
      { id: 'deliver.matrix', covers: ['shouldDeliverAutoNotification'], run: () => deliver },
      { id: 'batch', fn: 'buildPreparedRecommendationBatch', args: [rec(), at(8, 30), ['study', 'routines'], []] },
      { id: 'batch.avoid', fn: 'buildPreparedRecommendationBatch', args: [rec(), at(19), [], ['water', 'walk']] },
      { id: 'next-at.matrix', covers: ['nextAutoNotificationAt'], run: () => [[], history(8), history(8, 12)].flatMap(hist => [['morning'], ['afternoon', 'evening'], ['open']].flatMap(windows =>
        [7, 9, 13, 21, 23].map(h => ({ windows, sent: hist.length, h, at: queue.slots.map(slot => m.nextAutoNotificationAt(queue, slot, windows, hist, at(h))) })))) },
      { id: 'active-slot.matrix', covers: ['resolveActivePreparedSlot'], run: () => [8, 8.5, 9, 9.75, 10.6, 12, 30].map(h => ({ h, slot: m.resolveActivePreparedSlot(queue, at(h))?.slotIndex ?? null })) },
      { id: 'advance-after-reject', fn: 'advancePreparedQueueAfterReject', args: [queue, queue.slots[0].recommendation.id, at(9)] },
      { id: 'notification-spec', fn: 'buildRecommendationNotificationSpec', args: [rec()] },
      { id: 'notification-spec.long', fn: 'buildRecommendationNotificationSpec', args: [rec({ question: 'x'.repeat(300), reason: 'y'.repeat(400), actionTitle: '' })] },
      { id: 'parse-incoming.ok', fn: 'parseIncomingRecommendation', args: [{ numaRoute: 'recommendation', question: '¿Caminas?', emotion: 'happy', icon: 'walk', actionTitle: 'Caminar', reason: 'Hace buen clima', generatedAt: String(at(9)), recommendationId: 'r9', entryChannel: 'notification_curious' }, at(10)] },
      { id: 'parse-incoming.other-route', fn: 'parseIncomingRecommendation', args: [{ numaRoute: 'home' }, at(10)] },
      { id: 'parse-incoming.garbage', fn: 'parseIncomingRecommendation', args: [{ numaRoute: 'recommendation', question: '   ', emotion: 'angry', icon: 'rocket', generatedAt: 'x' }, at(10)] },
      { id: 'normalize.null', fn: 'normalizeWidgetRecommendation', args: [null, at(10)] },
      { id: 'normalize.draft', fn: 'normalizeWidgetRecommendation', args: [{ question: '  ¿Respiras   un momento ', emotion: 'CALM', icon: 'breathe', plan: [{ question: '¿Agua?' }, { question: '' }] }, at(10)] },
      { id: 'normalize.no-plan', fn: 'normalizeWidgetRecommendation', args: [{ question: '¿Agua?', plan: [{ question: '¿Más?' }] }, at(10), false] },
      { id: 'default', fn: 'defaultWidgetRecommendation', args: [at(10)] },
      { id: 'valid.matrix', covers: ['validWidgetRecommendation'], run: () => [rec(), rec({ question: '' }), rec({ emotion: 'x' }), rec({ icon: 'x' }), rec({ generatedAt: NaN }), null, undefined].map(v => m.validWidgetRecommendation(v)) },
      { id: 'binding-payload', covers: ['buildWidgetBindingPayload'], run: () => ['small', 'medium', 'large'].map(s => m.buildWidgetBindingPayload(rec({ plan: [rec({ id: 'p2', question: '¿Caminas?' })] }), s)) },
      { id: 'local-fallback.matrix', covers: ['localFallbackRecommendation'], run: () => [6, 9, 13, 16, 20, 23].map(h => m.localFallbackRecommendation(at(h), ['study'], null, [])) },
      { id: 'local-fallback.avoid', fn: 'localFallbackRecommendation', args: [at(13), ['work', 'leisure'], { candidate: 'coat', category: 'coat', weatherCondition: 'rain', temperatureC: 9 }, ['water', 'coffee']] },
      { id: 'text.matrix', covers: ['formatWidgetQuestion', 'deriveActionTitle', 'normalizeRecommendationReason'], run: () => ['', '  ¿Agua?  ', 'agua', 'Toma agua.', '¿Sales a caminar un rato por el parque cerca de tu casa antes de comer algo ligero hoy?', '\n¿Pausa?\n'].map(q => ({ q, question: m.formatWidgetQuestion(q), action: m.deriveActionTitle(q), actionFallback: m.deriveActionTitle(q, 'Otra'), reason: m.normalizeRecommendationReason(q), reasonFallback: m.normalizeRecommendationReason(undefined, 'Base') })) },
      { id: 'recommendation-id', covers: ['recommendationIdFor'], run: () => [m.recommendationIdFor('¿Agua?', 'Tomar agua', at(9), at(9)), m.recommendationIdFor('¿Agua?', 'Tomar agua', at(9), at(10)), m.recommendationIdFor('', '', 0, at(9))] },
      { id: 'emotion-icon.matrix', covers: ['isValidEmotion', 'normalizeEmotion', 'emotionLabel', 'isValidIcon', 'normalizeIcon', 'mapAgentIconToWidgetIcon', 'inferWidgetEmotion'],
        run: () => ['neutral', 'cold', 'happy', 'calm', 'curious', 'sleepy', 'warm', 'coffee', 'water', 'walk', 'rest', 'food', 'coat', 'study', 'work', 'breathe', 'general', 'CALM', '', 'x', 'place', 'weather', 'reminder', 'movement'].map(v => ({ v, validEmotion: m.isValidEmotion(v), emotion: m.normalizeEmotion(v), validIcon: m.isValidIcon(v), icon: m.normalizeIcon(v), agentIcon: m.mapAgentIconToWidgetIcon(v), inferred: m.inferWidgetEmotion(m.normalizeIcon(v), '¿Hace frío? ' + v, 'cansancio') })).concat(m.NUMA_EMOTIONS.map(e => ({ e, label: m.emotionLabel(e) }))) },
      { id: 'channels.matrix', covers: ['isChannelFeedbackAction', 'normalizeEntryChannel', 'channelFeedbackActionForEntry', 'describeChannelFeedback'],
        run: () => ['widget', 'notification_body', 'notification_curious', 'app', 'x', undefined].map(c => ({ c, entry: m.normalizeEntryChannel(c), action: m.channelFeedbackActionForEntry(m.normalizeEntryChannel(c)) })).concat(m.CHANNEL_FEEDBACK_ACTIONS.concat(['nope']).map(a => ({ a, is: m.isChannelFeedbackAction(a), describe: m.isChannelFeedbackAction(a) ? m.describeChannelFeedback(a) : null }))) },
      { id: 'feedback-entry', covers: ['buildChannelFeedbackEntry', 'recentRejectedCategories', 'buildLlmFeedbackDigest'], run: () => {
        const entries = m.CHANNEL_FEEDBACK_ACTIONS.map((a, i) => m.buildChannelFeedbackEntry(a, `r${i}`, `¿Pregunta ${i}?`, `Acción ${i}`, m.RECOMMENDATION_ICONS[i % m.RECOMMENDATION_ICONS.length], at(9) + i * 60000, i % 2 ? 'motivo' : ''));
        const store = [{ id: 's1', recommendationId: 'r1', action: 'dismissed', occurredAt: at(10), text: 'No hoy' }];
        const candidates = [{ id: 'r1', question: '¿Pregunta 1?' }];
        return { entries, rejected: m.recentRejectedCategories(entries, at(12)), digest: m.buildLlmFeedbackDigest(entries, store, candidates), empty: m.buildLlmFeedbackDigest([]) };
      } },
      { id: 'feed-candidates-batch', covers: ['buildPreparedBatchFromFeedCandidates'], run: () => m.buildPreparedBatchFromFeedCandidates([
        { id: 'c1', question: '¿Agua?', actionTitle: 'Tomar agua', reason: 'Calor', icon: 'water', status: 'new', createdAt: at(8), expiresAt: at(14), source: 'agent' },
        { id: 'c2', question: '¿Caminas?', actionTitle: 'Caminar', reason: 'Sol', icon: 'walk', status: 'new', createdAt: at(8), expiresAt: at(14), source: 'agent' }], at(8, 30), ['study'], []) }
    ];
  }
};
