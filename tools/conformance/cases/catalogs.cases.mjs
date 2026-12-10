// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Catalogs and limits that every implementation must copy exactly: IDs, labels, limits and versions.
import { loadModel } from '../lib.mjs';

const dump = (model, names) => ({
  model, zones: ['UTC'], load: () => loadModel(model),
  cases: [{ id: 'catalog', covers: names, run: m => Object.fromEntries(names.map(n => [n, m[n]])) }]
});
export default [
  dump('OnboardingFlow', ['INTERVIEW_STEPS']),
  dump('OnboardingProfile', ['DIFFICULTIES', 'RHYTHMS', 'NEED_EXAMPLES', 'PersonalAnswers']),
  dump('Persona', ['MAX_PERSONA_STYLES', 'PERSONA_STYLES']),
  dump('ReminderTopics', ['REMINDER_TOPICS']),
  dump('RecommendationIntro', ['RECOMMENDATION_INTRO_VERSION', 'PULSE_CONSENT_SUMMARY', 'PULSE_CONSENT_DETAIL']),
  dump('RecommendationEvaluation', ['DECISION_VERSION', 'EVALUATION_INFERENCES', 'EVALUATION_TOOLS', 'EVALUATION_INPUT_BYTES', 'DAY_PLAN_INPUT_BYTES', 'EVALUATION_OUTPUT_TOKENS',
    'EVALUATION_DURATION_MS', 'CANDIDATE_VALIDITY_MS', 'CANDIDATE_REASON_CHARS', 'CLOCK_TOLERANCE_MS']),
  { ...dump('RecommendationIcons', ['RECOMMENDATION_ICONS', 'RECOMMENDATION_ICON_GUIDE']),
    cases: [{ id: 'catalog', covers: ['RECOMMENDATION_ICONS', 'RECOMMENDATION_ICON_GUIDE', 'recommendationIcon'], run: m => ({ icons: m.RECOMMENDATION_ICONS, guide: m.RECOMMENDATION_ICON_GUIDE,
      map: [...m.RECOMMENDATION_ICONS, 'BOOK', '', undefined, 'rocket', 'coffee '].map(v => [v ?? null, m.recommendationIcon(v)]) }) }] }
];
