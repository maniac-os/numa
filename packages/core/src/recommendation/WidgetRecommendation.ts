// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { SUGGESTION_WINDOWS } from '../profile/OnboardingProfile.ts';

export type WidgetSizeMode = 'small' | 'medium' | 'large';
export type NumaEmotion = 'neutral' | 'cold' | 'happy' | 'calm' | 'curious' | 'sleepy' | 'warm';
export type RecommendationIcon = 'coffee' | 'water' | 'walk' | 'rest' | 'food' | 'coat' | 'study' | 'work' | 'breathe' | 'general';

export type RecommendationEntryChannel = 'widget' | 'notification_body' | 'notification_curious' | 'app';

export type ChannelFeedbackAction =
  'approved_notification' |
  'rejected_notification' |
  'curious_notification' |
  'opened_notification' |
  'ignored_notification' |
  'opened_widget' |
  'ignored_widget';

export type ChannelFeedbackWeight =
  'strong_positive' |
  'positive_interest' |
  'mild_negative' |
  'moderate_negative' |
  'strong_negative';

export const NUMA_EMOTIONS: NumaEmotion[] = ['neutral', 'cold', 'happy', 'calm', 'curious', 'sleepy', 'warm'];
export const RECOMMENDATION_ICONS: RecommendationIcon[] = [
  'coffee', 'water', 'walk', 'rest', 'food', 'coat', 'study', 'work', 'breathe', 'general'
];

export const RECOMMENDATION_NOTIFICATION_ID: number = 202604;
export const RECOMMENDATION_VALIDITY_MS: number = 7200000;
export const WIDGET_MILD_IGNORE_MIN_AGE_MS: number = 900000;
export const AUTO_NOTIFICATION_COOLDOWN_MS: number = 3600000;
export const AUTO_NOTIFICATION_MAX_PER_DAY: number = 3;
export const AUTO_NOTIFICATION_REPEAT_QUESTION_MS: number = 43200000;

export interface NotificationReactionSpec {
  action: ChannelFeedbackAction;
  label: string;
  opensApp: boolean;
  requestCodeOffset: number;
}

export const NOTIFICATION_REACTION_BUTTONS: NotificationReactionSpec[] = [
  { action: 'approved_notification', label: '✓', opensApp: false, requestCodeOffset: 1 },
  { action: 'rejected_notification', label: 'X', opensApp: false, requestCodeOffset: 2 },
  { action: 'curious_notification', label: '?', opensApp: true, requestCodeOffset: 3 }
];

export interface EmotionOption {
  id: NumaEmotion;
  label: string;
}

export const EMOTION_OPTIONS: EmotionOption[] = [
  { id: 'cold', label: 'Numa con frío' },
  { id: 'calm', label: 'En calma' },
  { id: 'happy', label: 'Alegre' },
  { id: 'curious', label: 'Curiosa' },
  { id: 'sleepy', label: 'Con sueño' },
  { id: 'warm', label: 'Abrigada' },
  { id: 'neutral', label: 'Serena' }
];

export interface LlmFeedbackItemWire {
  channel: string;
  outcome: string;
  weight: string;
  item: string;
  note: string;
}

export interface LlmFeedbackDigestWire {
  summary: string;
  recent: LlmFeedbackItemWire[];
}

export interface RecommendationSignals {
  candidate: string;
  category: string;
  weatherCondition: string;
  temperatureC: number | null;
  feedback?: LlmFeedbackDigestWire | null;
}

export interface WidgetRecommendation {
  id?: string;
  question: string;
  emotion: NumaEmotion;
  icon: RecommendationIcon;
  actionTitle: string;
  reason?: string;
  shouldNotify?: boolean;
  entryChannel?: RecommendationEntryChannel;
  generatedAt: number;
  plan?: WidgetRecommendation[];
}

export interface WidgetRecommendationDraft {
  id?: string;
  question?: string;
  emotion?: string;
  icon?: string;
  actionTitle?: string;
  reason?: string;
  shouldNotify?: boolean;
  entryChannel?: string;
  generatedAt?: number;
  plan?: WidgetRecommendationDraft[];
}

export interface WidgetBindingPayload {
  recommendationId: string;
  sizeMode: WidgetSizeMode;
  question: string;
  emotion: NumaEmotion;
  icon: RecommendationIcon;
  actionTitle: string;
  reason: string;
  generatedAt: number;
}

export interface NotificationSpec {
  notificationId: number;
  recommendationId: string;
  title: string;
  text: string;
  question: string;
  emotion: NumaEmotion;
  icon: RecommendationIcon;
  actionTitle: string;
  reason: string;
  generatedAt: number;
  expiresAt: number;
  reactions: NotificationReactionSpec[];
}

export interface PreparedRecommendationSlot {
  slotIndex: number;
  scheduledAt: number;
  expiresAt: number;
  deliveredNotification: boolean;
  recommendation: WidgetRecommendation;
}

export interface PreparedRecommendationQueue {
  version: number;
  preparedAt: number;
  intervalMs: number;
  slots: PreparedRecommendationSlot[];
}

export interface AutomaticNotificationPolicy {
  allowed: boolean;
  suggestionWindows: string[];
}

export interface ChannelFeedbackEntry {
  id: string;
  recommendationId: string;
  question: string;
  actionTitle: string;
  reason?: string;
  category: string;
  channel: 'notification' | 'widget';
  action: ChannelFeedbackAction;
  outcome: string;
  weight: ChannelFeedbackWeight;
  note: string;
  occurredAt: number;
  syncedToStore: boolean;
}

export interface ActiveNotificationRecord {
  notificationId: number;
  recommendationId: string;
  question: string;
  actionTitle: string;
  reason?: string;
  category: string;
  publishedAt: number;
  expiresAt: number;
  resolved: boolean;
  resolvedAction: string;
}

export interface WidgetImpressionRecord {
  recommendationId: string;
  question: string;
  actionTitle: string;
  reason?: string;
  category: string;
  createdAt: number;
  expiresAt: number;
  seenCount: number;
  firstSeenAt: number;
  lastSeenAt: number;
  interacted: boolean;
  resolvedIgnore: boolean;
}

export interface AutoNotificationRecord {
  recommendationId: string;
  question: string;
  sentAt: number;
}

export interface StoreFeedbackLike {
  id: string;
  recommendationId: string;
  action: string;
  occurredAt: number;
  text: string;
}

export interface CandidateLookupLike {
  id: string;
  question: string;
  actionTitle: string;
}

export interface ChannelFeedbackDescriptor {
  channel: 'notification' | 'widget';
  outcome: string;
  weight: ChannelFeedbackWeight;
  note: string;
}

export interface AppFeedbackDescriptor {
  channel: string;
  outcome: string;
  weight: ChannelFeedbackWeight;
  note: string;
}

interface UnifiedFeedbackItem {
  key: string;
  occurredAt: number;
  wire: LlmFeedbackItemWire;
}

export interface RecommendationPreset {
  id: string;
  label: string;
  recommendation: WidgetRecommendation;
  signals: RecommendationSignals;
}

export const PRESET_RECOMMENDATIONS: RecommendationPreset[] = [
  {
    id: 'cold-coffee',
    label: 'Con frío · Café',
    recommendation: {
      question: '¿Vamos por un café?',
      emotion: 'cold',
      icon: 'coffee',
      actionTitle: 'Ir por un café',
      reason: 'Hace frío ahora y una bebida caliente puede reconfortarte.',
      shouldNotify: true,
      generatedAt: 0
    },
    signals: {
      candidate: 'Ir por un café caliente',
      category: 'coffee',
      weatherCondition: 'frío',
      temperatureC: 8
    }
  },
  {
    id: 'calm-water',
    label: 'En calma · Agua',
    recommendation: {
      question: '¿Tomamos un vaso de agua?',
      emotion: 'calm',
      icon: 'water',
      actionTitle: 'Tomar agua',
      reason: 'Un momento tranquilo para hidratarte sin interrumpir tu ritmo.',
      shouldNotify: false,
      generatedAt: 0
    },
    signals: {
      candidate: 'Hidratarse con un vaso de agua',
      category: 'water',
      weatherCondition: 'templado',
      temperatureC: 21
    }
  },
  {
    id: 'happy-walk',
    label: 'Alegre · Paseo',
    recommendation: {
      question: '¿Damos unos pasos?',
      emotion: 'happy',
      icon: 'walk',
      actionTitle: 'Dar una caminata breve',
      reason: 'El clima acompaña para estirar las piernas unos minutos.',
      shouldNotify: false,
      generatedAt: 0
    },
    signals: {
      candidate: 'Estirar las piernas un momento',
      category: 'walk',
      weatherCondition: 'despejado',
      temperatureC: 22
    }
  },
  {
    id: 'curious-study',
    label: 'Curiosa · Tarea',
    recommendation: {
      question: '¿Avanzamos un pendiente?',
      emotion: 'curious',
      icon: 'study',
      actionTitle: 'Avanzar un pendiente',
      reason: 'Un paso corto en tus pendientes puede darte claridad hoy.',
      shouldNotify: true,
      generatedAt: 0
    },
    signals: {
      candidate: 'Revisar el siguiente pendiente',
      category: 'study',
      weatherCondition: '',
      temperatureC: null
    }
  },
  {
    id: 'sleepy-rest',
    label: 'Sueño · Pausa',
    recommendation: {
      question: '¿Hacemos una pausa breve?',
      emotion: 'sleepy',
      icon: 'rest',
      actionTitle: 'Hacer una pausa breve',
      reason: 'Ya es tarde; bajar el ritmo unos minutos te ayudará a descansar.',
      shouldNotify: false,
      generatedAt: 0
    },
    signals: {
      candidate: 'Descansar unos minutos',
      category: 'rest',
      weatherCondition: 'noche fresca',
      temperatureC: 14
    }
  }
];

const EXECUTION_CLAIM_PATTERN: RegExp = /\b(?:programad[oa]s?|guardad[oa]s?|agendad[oa]s?|ya quedó|ya está listo)\b/i;

export const CHANNEL_FEEDBACK_ACTIONS: ChannelFeedbackAction[] = [
  'approved_notification',
  'rejected_notification',
  'curious_notification',
  'opened_notification',
  'ignored_notification',
  'opened_widget',
  'ignored_widget'
];

export function isChannelFeedbackAction(value: string): boolean {
  return CHANNEL_FEEDBACK_ACTIONS.some((item: ChannelFeedbackAction) => item === value);
}

export function isValidEmotion(value: string): boolean {
  return NUMA_EMOTIONS.some((item: NumaEmotion) => item === value);
}

export function normalizeEmotion(value: string): NumaEmotion {
  const clean = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return isValidEmotion(clean) ? (clean as NumaEmotion) : 'neutral';
}

export function emotionLabel(emotion: NumaEmotion): string {
  const found = EMOTION_OPTIONS.find((item: EmotionOption) => item.id === emotion);
  return found ? found.label : 'Serena';
}

export function isValidIcon(value: string): boolean {
  return RECOMMENDATION_ICONS.some((item: RecommendationIcon) => item === value);
}

export function normalizeIcon(value: string): RecommendationIcon {
  const clean = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return isValidIcon(clean) ? (clean as RecommendationIcon) : 'general';
}

export function formatWidgetQuestion(raw: string): string {
  if (typeof raw !== 'string') return '';
  const core = raw.replace(/\s+/g, ' ').trim().replace(/^[«"'¿¡\s]+|[»"'?!.\s]+$/g, '').trim();
  if (core.length < 3 || core.length > 46 || EXECUTION_CLAIM_PATTERN.test(core)) return '';
  const normalized = core.charAt(0).toUpperCase() + core.slice(1);
  return '¿' + normalized + '?';
}

export function deriveActionTitle(question: string, fallback: string = 'Revisar sugerencia de Numa'): string {
  const cleanFallback = typeof fallback === 'string' ? fallback.trim().slice(0, 80) : '';
  if (cleanFallback && !EXECUTION_CLAIM_PATTERN.test(cleanFallback)) return cleanFallback;
  const cleanQuestion = typeof question === 'string' ?
    question.replace(/^[«"'¿¡\s]+|[»"'?!.\s]+$/g, '').trim().slice(0, 80) : '';
  return cleanQuestion || 'Revisar sugerencia de Numa';
}

export function normalizeRecommendationReason(raw: string | undefined, fallback: string = ''): string {
  const clean = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
  if (clean && !EXECUTION_CLAIM_PATTERN.test(clean)) return clean;
  const cleanFallback = typeof fallback === 'string' ? fallback.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
  if (cleanFallback && !EXECUTION_CLAIM_PATTERN.test(cleanFallback)) return cleanFallback;
  return 'Sugerencia pensada para este momento según tu contexto y preferencias.';
}

export function recommendationIdFor(question: string, actionTitle: string, generatedAt: number, now: number = Date.now()): string {
  const at = Number.isSafeInteger(generatedAt) && generatedAt > 0 && generatedAt <= now + 60000 ? generatedAt : now;
  let hash = 2166136261;
  const seed = question.slice(0, 160) + actionTitle.slice(0, 120);
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  return 'received-' + (hash >>> 0).toString() + '-' + at.toString();
}

export function defaultWidgetRecommendation(now: number = Date.now()): WidgetRecommendation {
  const question = '¿Vamos por un café?';
  const actionTitle = 'Ir por un café';
  return {
    id: recommendationIdFor(question, actionTitle, now, now),
    question,
    emotion: 'cold',
    icon: 'coffee',
    actionTitle,
    reason: 'Una pausa breve para recargar energía a tu ritmo.',
    shouldNotify: false,
    generatedAt: now
  };
}

export function validWidgetRecommendation(value: WidgetRecommendation | null | undefined): boolean {
  if (!value) return false;
  return isValidEmotion(value.emotion) &&
    isValidIcon(value.icon) &&
    formatWidgetQuestion(value.question).length >= 5 &&
    typeof value.actionTitle === 'string' &&
    value.actionTitle.trim().length > 0 &&
    value.actionTitle.length <= 80 &&
    !EXECUTION_CLAIM_PATTERN.test(value.actionTitle) &&
    (value.reason === undefined || (typeof value.reason === 'string' && value.reason.length <= 240 && !EXECUTION_CLAIM_PATTERN.test(value.reason)));
}

export function normalizeEntryChannel(raw: string | undefined): RecommendationEntryChannel | undefined {
  if (raw === 'widget' || raw === 'notification_body' || raw === 'notification_curious' || raw === 'app') {
    return raw;
  }
  return undefined;
}

export function normalizeWidgetRecommendation(
  value: WidgetRecommendationDraft | null | undefined,
  now: number = Date.now(),
  includePlan: boolean = true
): WidgetRecommendation {
  if (!value) return defaultWidgetRecommendation(now);
  const question = formatWidgetQuestion(typeof value.question === 'string' ? value.question : '');
  if (!question) return defaultWidgetRecommendation(now);
  const emotion = normalizeEmotion(typeof value.emotion === 'string' ? value.emotion : '');
  const icon = normalizeIcon(typeof value.icon === 'string' ? value.icon : '');
  const actionTitle = deriveActionTitle(question, typeof value.actionTitle === 'string' ? value.actionTitle : '');
  const generatedAt = typeof value.generatedAt === 'number' && Number.isFinite(value.generatedAt) && value.generatedAt > 0 ?
    Math.trunc(value.generatedAt) : now;
  const id = typeof value.id === 'string' && value.id.trim().length > 0 && value.id.trim().length <= 120 ?
    value.id.trim() : recommendationIdFor(question, actionTitle, generatedAt, Math.max(now, generatedAt));
  const reason = normalizeRecommendationReason(value.reason);
  const shouldNotify = value.shouldNotify === true;
  const entryChannel = normalizeEntryChannel(value.entryChannel);
  const normalized: WidgetRecommendation = {
    id,
    question,
    emotion,
    icon,
    actionTitle,
    reason,
    shouldNotify,
    generatedAt
  };
  if (entryChannel) normalized.entryChannel = entryChannel;
  if (includePlan && Array.isArray(value.plan) && value.plan.length > 0) {
    const planItems: WidgetRecommendation[] = [];
    for (let i = 0; i < value.plan.length && planItems.length < 3; i++) {
      const draftItem = value.plan[i];
      if (draftItem && typeof draftItem.question === 'string' && formatWidgetQuestion(draftItem.question)) {
        planItems.push(normalizeWidgetRecommendation(draftItem, generatedAt + i * 3600000, false));
      }
    }
    if (planItems.length > 0) normalized.plan = planItems;
  }
  return normalized;
}

export function localFallbackRecommendation(
  now: number,
  reminderTopics: string[] = [],
  signals?: RecommendationSignals | null,
  avoidCategories: string[] = []
): WidgetRecommendation {
  const make = (question: string, emotion: NumaEmotion, icon: RecommendationIcon, actionTitle: string, reason: string, shouldNotify: boolean = false): WidgetRecommendation => ({
    id: recommendationIdFor(question, actionTitle, now, now),
    question,
    emotion,
    icon,
    actionTitle,
    reason,
    shouldNotify,
    generatedAt: now
  });

  const avoided = (cat: string): boolean => avoidCategories.some((item: string) => item === cat);

  if (signals) {
    const isCold = (signals.temperatureC !== null && signals.temperatureC <= 12) ||
      /fr[ií]o|helad|invierno/i.test(signals.weatherCondition);
    if ((isCold || signals.category === 'coffee') && !avoided('coffee')) {
      const q = formatWidgetQuestion(signals.candidate) || '¿Vamos por un café?';
      return make(
        q,
        'cold',
        'coffee',
        deriveActionTitle('¿Vamos por un café?', signals.candidate || 'Ir por un café'),
        'Hace frío en este momento; una bebida caliente puede venirte bien.',
        isCold
      );
    }
    if (signals.category && isValidIcon(signals.category) && signals.candidate && !avoided(signals.category)) {
      const icon = normalizeIcon(signals.category);
      const emotion: NumaEmotion = icon === 'rest' ? 'sleepy' : (icon === 'water' || icon === 'breathe' ? 'calm' : 'happy');
      const question = formatWidgetQuestion(signals.candidate) || '¿Damos el siguiente paso?';
      return make(question, emotion, icon, deriveActionTitle(question, signals.candidate), 'Idea preparada con tu contexto local disponible.', false);
    }
  }
  const hour = new Date(now).getHours();
  if (hour >= 6 && hour < 11 && !avoided('coffee')) {
    return make('¿Vamos por un café?', 'cold', 'coffee', 'Ir por un café', 'Una idea matutina local para empezar el día a tu ritmo.', false);
  }
  if ((hour >= 21 || hour < 6) && !avoided('rest')) {
    return make('¿Hacemos una pausa breve?', 'sleepy', 'rest', 'Hacer una pausa breve', 'Por la hora local, bajar el ritmo puede ayudarte a cerrar el día.', false);
  }
  if ((reminderTopics.includes('health') || reminderTopics.includes('selfcare')) && !avoided('water')) {
    return make('¿Tomamos un vaso de agua?', 'calm', 'water', 'Tomar un vaso de agua', 'Elegiste bienestar en tu perfil; hidratarte es un paso ligero.', false);
  }
  if (reminderTopics.includes('study') && !avoided('study')) {
    return make('¿Avanzamos un pendiente?', 'curious', 'study', 'Avanzar un pendiente', 'Elegiste estudio en tu perfil; un paso corto mantiene el ritmo.', false);
  }
  if (reminderTopics.includes('work') && !avoided('work')) {
    return make('¿Revisamos tus pendientes?', 'curious', 'work', 'Revisar pendientes', 'Elegiste trabajo en tu perfil; revisar un pendiente aclara tu tarde.', false);
  }
  if (!avoided('walk')) {
    return make('¿Damos unos pasos?', 'happy', 'walk', 'Dar una caminata breve', 'Estirar las piernas unos minutos despeja la mente sin prisa.', false);
  }
  return make('¿Respiramos un momento?', 'calm', 'breathe', 'Tomar un respiro breve', 'Un respiro tranquilo sin interrumpir lo que estás haciendo.', false);
}

export function buildWidgetBindingPayload(
  recommendation: WidgetRecommendation,
  sizeMode: WidgetSizeMode
): WidgetBindingPayload {
  const clean = normalizeWidgetRecommendation(recommendation, recommendation.generatedAt || Date.now());
  return {
    recommendationId: clean.id || recommendationIdFor(clean.question, clean.actionTitle, clean.generatedAt, clean.generatedAt),
    sizeMode,
    question: clean.question,
    emotion: clean.emotion,
    icon: clean.icon,
    actionTitle: clean.actionTitle,
    reason: clean.reason || 'Sugerencia pensada para este momento.',
    generatedAt: clean.generatedAt
  };
}

export function buildRecommendationNotificationSpec(recommendation: WidgetRecommendation): NotificationSpec {
  const now = Date.now();
  const clean = normalizeWidgetRecommendation(recommendation, recommendation.generatedAt || now);
  const recId = clean.id || recommendationIdFor(clean.question, clean.actionTitle, clean.generatedAt, Math.max(now, clean.generatedAt));
  return {
    notificationId: RECOMMENDATION_NOTIFICATION_ID,
    recommendationId: recId,
    title: clean.question,
    text: clean.actionTitle,
    question: clean.question,
    emotion: clean.emotion,
    icon: clean.icon,
    actionTitle: clean.actionTitle,
    reason: clean.reason || 'Sugerencia recibida desde un aviso de Numa.',
    generatedAt: clean.generatedAt,
    expiresAt: Math.max(now + 60000, clean.generatedAt + RECOMMENDATION_VALIDITY_MS),
    reactions: NOTIFICATION_REACTION_BUTTONS.slice()
  };
}

export interface IncomingRecommendationFields {
  numaRoute?: string;
  recommendationId?: string;
  question?: string;
  emotion?: string;
  icon?: string;
  actionTitle?: string;
  reason?: string;
  entryChannel?: string;
  generatedAt?: number;
}

export function parseIncomingRecommendation(
  fields: IncomingRecommendationFields | null | undefined,
  now: number = Date.now()
): WidgetRecommendation | null {
  if (!fields || fields.numaRoute !== 'recommendation') return null;
  const question = formatWidgetQuestion(typeof fields.question === 'string' ? fields.question : '');
  if (!question) return defaultWidgetRecommendation(now);
  const actionTitle = deriveActionTitle(question, typeof fields.actionTitle === 'string' ? fields.actionTitle : '');
  const generatedAt = typeof fields.generatedAt === 'number' && Number.isFinite(fields.generatedAt) && fields.generatedAt > 0 ?
    Math.trunc(fields.generatedAt) : now;
  const id = typeof fields.recommendationId === 'string' && fields.recommendationId.trim().length > 0 && fields.recommendationId.trim().length <= 120 ?
    fields.recommendationId.trim() : recommendationIdFor(question, actionTitle, generatedAt, Math.max(now, generatedAt));
  const entryChannel = normalizeEntryChannel(fields.entryChannel);
  const result: WidgetRecommendation = {
    id,
    question,
    emotion: normalizeEmotion(typeof fields.emotion === 'string' ? fields.emotion : 'cold'),
    icon: normalizeIcon(typeof fields.icon === 'string' ? fields.icon : 'coffee'),
    actionTitle,
    reason: normalizeRecommendationReason(fields.reason, 'Sugerencia abierta desde un widget o aviso de Numa.'),
    shouldNotify: false,
    generatedAt
  };
  if (entryChannel) result.entryChannel = entryChannel;
  return result;
}

export function channelFeedbackActionForEntry(entryChannel: RecommendationEntryChannel | undefined): ChannelFeedbackAction | null {
  if (entryChannel === 'notification_curious') return 'curious_notification';
  if (entryChannel === 'notification_body') return 'opened_notification';
  if (entryChannel === 'widget') return 'opened_widget';
  return null;
}

export function describeChannelFeedback(action: ChannelFeedbackAction): ChannelFeedbackDescriptor {
  if (action === 'approved_notification') {
    return {
      channel: 'notification',
      outcome: 'approved',
      weight: 'strong_positive',
      note: '✓ Aprobó aviso: la realizará; avisos así aportan valor'
    };
  }
  if (action === 'rejected_notification') {
    return {
      channel: 'notification',
      outcome: 'rejected',
      weight: 'strong_negative',
      note: '✕ Rechazó aviso: evitar tema/horario y no notificar igual'
    };
  }
  if (action === 'curious_notification') {
    return {
      channel: 'notification',
      outcome: 'curious',
      weight: 'positive_interest',
      note: '? Quiso saber más del aviso: tema que despierta interés'
    };
  }
  if (action === 'opened_notification') {
    return {
      channel: 'notification',
      outcome: 'opened',
      weight: 'positive_interest',
      note: 'Abrió el aviso: la sugerencia captó su interés'
    };
  }
  if (action === 'ignored_notification') {
    return {
      channel: 'notification',
      outcome: 'ignored',
      weight: 'moderate_negative',
      note: 'Ignoró aviso: moderar interrupciones aquí sin vetar tema'
    };
  }
  if (action === 'opened_widget') {
    return {
      channel: 'widget',
      outcome: 'opened',
      weight: 'positive_interest',
      note: 'Abrió widget: sugerencia atractiva en vistazo rápido'
    };
  }
  return {
    channel: 'widget',
    outcome: 'ignored',
    weight: 'mild_negative',
    note: 'Vio widget sin abrir (leve): variar idea sin penalizar tema'
  };
}

export function buildChannelFeedbackEntry(
  action: ChannelFeedbackAction,
  recommendationId: string,
  question: string,
  actionTitle: string,
  category: string,
  occurredAt: number,
  reason: string = ''
): ChannelFeedbackEntry {
  const cleanQuestion = formatWidgetQuestion(question) || question.trim().slice(0, 60) || '¿Sugerencia de Numa?';
  const cleanTitle = deriveActionTitle(cleanQuestion, actionTitle);
  const cleanCategory = normalizeIcon(category);
  const meta = describeChannelFeedback(action);
  const cleanRecId = recommendationId.trim().slice(0, 120) || recommendationIdFor(cleanQuestion, cleanTitle, occurredAt, occurredAt);
  const entry: ChannelFeedbackEntry = {
    id: 'cf-' + action + '-' + cleanRecId.slice(0, 64),
    recommendationId: cleanRecId,
    question: cleanQuestion,
    actionTitle: cleanTitle,
    category: cleanCategory,
    channel: meta.channel,
    action,
    outcome: meta.outcome,
    weight: meta.weight,
    note: (meta.note + ' («' + cleanQuestion.slice(0, 34) + '»)').slice(0, 118),
    occurredAt,
    syncedToStore: false
  };
  if (reason && reason.trim()) entry.reason = normalizeRecommendationReason(reason);
  return entry;
}

function describeAppStoreAction(action: string, text: string): AppFeedbackDescriptor {
  if (action === 'completed') {
    return { channel: 'app', outcome: 'completed', weight: 'strong_positive', note: 'Confirmó en la app que realizó la sugerencia' };
  }
  if (action === 'accepted') {
    return { channel: 'app', outcome: 'approved', weight: 'strong_positive', note: 'Marcó «Me interesa» en el detalle de la sugerencia' };
  }
  if (action === 'dismissed') {
    return { channel: 'app', outcome: 'rejected', weight: 'strong_negative', note: 'Descartó la sugerencia en la app; evitar repetirla pronto' };
  }
  if (action === 'snoozed') {
    return { channel: 'app', outcome: 'snoozed', weight: 'positive_interest', note: 'Aplazó la idea para otro momento: interesa pero no ahora' };
  }
  if (action === 'corrected') {
    const snippet = text.trim().slice(0, 42);
    return {
      channel: 'app',
      outcome: 'corrected',
      weight: 'positive_interest',
      note: ('Ajustó la idea a: ' + (snippet || 'otra versión')).slice(0, 96)
    };
  }
  return { channel: 'app', outcome: 'opened', weight: 'positive_interest', note: 'Interactuó con la sugerencia en la app' };
}

export function buildLlmFeedbackDigest(
  channelEntries: ChannelFeedbackEntry[],
  storeItems: StoreFeedbackLike[] = [],
  candidates: CandidateLookupLike[] = []
): LlmFeedbackDigestWire | null {
  const unified: UnifiedFeedbackItem[] = [];
  const seenIds = new Set<string>();

  for (const entry of channelEntries) {
    if (!entry || !entry.id || seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    const meta = describeChannelFeedback(entry.action);
    unified.push({
      key: entry.id,
      occurredAt: entry.occurredAt,
      wire: {
        channel: entry.channel,
        outcome: entry.outcome,
        weight: entry.weight,
        item: (entry.question || entry.actionTitle || entry.category).slice(0, 60),
        note: meta.note.slice(0, 96)
      }
    });
  }

  for (const item of storeItems) {
    if (!item || !item.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    if (isChannelFeedbackAction(item.action)) {
      const action = item.action as ChannelFeedbackAction;
      const meta = describeChannelFeedback(action);
      const found = candidates.find((c: CandidateLookupLike) => c.id === item.recommendationId);
      const label = found ? found.question : (item.text.match(/«([^»]+)»/)?.[1] || item.recommendationId);
      unified.push({
        key: item.id,
        occurredAt: item.occurredAt,
        wire: {
          channel: meta.channel,
          outcome: meta.outcome,
          weight: meta.weight,
          item: label.slice(0, 60),
          note: meta.note.slice(0, 96)
        }
      });
      continue;
    }
    const found = candidates.find((c: CandidateLookupLike) => c.id === item.recommendationId);
    const label = found ? found.question : (item.text.trim() || 'Sugerencia previa');
    const appMeta = describeAppStoreAction(item.action, item.text);
    unified.push({
      key: item.id,
      occurredAt: item.occurredAt,
      wire: {
        channel: appMeta.channel,
        outcome: appMeta.outcome,
        weight: appMeta.weight,
        item: label.slice(0, 60),
        note: appMeta.note.slice(0, 96)
      }
    });
  }

  if (unified.length === 0) return null;

  unified.sort((a: UnifiedFeedbackItem, b: UnifiedFeedbackItem) => b.occurredAt - a.occurredAt);
  const recent: LlmFeedbackItemWire[] = unified.slice(0, 8).map((u: UnifiedFeedbackItem): LlmFeedbackItemWire => u.wire);

  let notifPos = 0;
  let notifRej = 0;
  let notifIgn = 0;
  let widgetOpen = 0;
  let widgetIgn = 0;
  let appPos = 0;
  for (const entry of unified.slice(0, 20)) {
    const w = entry.wire;
    if (w.channel === 'notification') {
      if (w.outcome === 'approved' || w.outcome === 'curious' || w.outcome === 'opened') notifPos++;
      else if (w.outcome === 'rejected') notifRej++;
      else if (w.outcome === 'ignored') notifIgn++;
    } else if (w.channel === 'widget') {
      if (w.outcome === 'opened') widgetOpen++;
      else if (w.outcome === 'ignored') widgetIgn++;
    } else if (w.weight === 'strong_positive' || w.weight === 'positive_interest') {
      appPos++;
    }
  }

  const summary = (
    'notif: ' + notifPos.toString() + '+ / ' + notifRej.toString() + '✕ / ' + notifIgn.toString() + ' ign' +
    ' | widget: ' + widgetOpen.toString() + ' abr / ' + widgetIgn.toString() + ' ign(leve)' +
    (appPos > 0 ? ' | app: ' + appPos.toString() + '+' : '')
  ).slice(0, 180);

  return { summary, recent };
}

export function recentRejectedCategories(channelEntries: ChannelFeedbackEntry[], now: number): string[] {
  const cutoff = now - 43200000;
  const categories: string[] = [];
  for (const entry of channelEntries) {
    if (entry.action === 'rejected_notification' && entry.occurredAt >= cutoff && entry.category &&
      !categories.some((item: string) => item === entry.category)) {
      categories.push(entry.category);
    }
  }
  return categories;
}

export function isWithinSuggestionWindows(windows: string[], now: number): boolean {
  if (!Array.isArray(windows) || windows.includes('open') || !Number.isFinite(now)) return false;
  return SUGGESTION_WINDOWS.some(window => windows.includes(window.id) &&
    new Date(now).getHours() >= window.startHour && new Date(now).getHours() < window.endHour);
}

function sameLocalDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate();
}

export function shouldDeliverAutoNotification(
  recommendation: WidgetRecommendation,
  suggestionWindows: string[],
  permissionGranted: boolean,
  history: AutoNotificationRecord[],
  now: number
): boolean {
  if (recommendation.shouldNotify !== true) return false;
  if (!permissionGranted) return false;
  if (!isWithinSuggestionWindows(suggestionWindows, now)) return false;

  let sentToday = 0;
  for (const item of history) {
    if (!item || !Number.isFinite(item.sentAt)) continue;
    if (now - item.sentAt < AUTO_NOTIFICATION_COOLDOWN_MS) return false;
    if (sameLocalDay(item.sentAt, now)) {
      sentToday++;
      if (SUGGESTION_WINDOWS.some(window => isWithinSuggestionWindows([window.id], item.sentAt) &&
        isWithinSuggestionWindows([window.id], now))) return false;
    }
    if (item.question === recommendation.question && now - item.sentAt < AUTO_NOTIFICATION_REPEAT_QUESTION_MS) {
      return false;
    }
  }
  return sentToday < AUTO_NOTIFICATION_MAX_PER_DAY;
}

// Retarget only the delivery attempt; never renew the content's deadline or cross into tomorrow.
export function nextAutoNotificationAt(queue: PreparedRecommendationQueue, slot: PreparedRecommendationSlot,
  windows: string[], history: AutoNotificationRecord[], now: number): number | null {
  if (!sameLocalDay(queue.preparedAt, now) || slot.deliveredNotification || slot.recommendation.shouldNotify !== true ||
    !Number.isFinite(slot.expiresAt) || slot.expiresAt <= now || windows.includes('open')) return null;
  for (const window of SUGGESTION_WINDOWS) {
    if (!windows.includes(window.id)) continue;
    const start = new Date(now); start.setHours(window.startHour, 0, 0, 0);
    const end = new Date(now); end.setHours(window.endHour, 0, 0, 0);
    let at = Math.max(now, slot.scheduledAt, start.getTime());
    for (const item of history) {
      if (!item || !Number.isFinite(item.sentAt)) continue;
      at = Math.max(at, item.sentAt + AUTO_NOTIFICATION_COOLDOWN_MS);
      if (item.question === slot.recommendation.question) at = Math.max(at, item.sentAt + AUTO_NOTIFICATION_REPEAT_QUESTION_MS);
    }
    if (at < Math.min(end.getTime(), slot.expiresAt) && sameLocalDay(queue.preparedAt, at) &&
      shouldDeliverAutoNotification(slot.recommendation, windows, true, history, at)) return at;
  }
  return null;
}

export const PREPARED_BATCH_SLOT_INTERVAL_MS: number = 3600000;
export const PREPARED_BATCH_SIZE: number = 3;

export interface FeedCandidateBatchLike {
  id: string;
  question: string;
  actionTitle: string;
  reason?: string;
  icon?: string;
  createdAt?: number;
  expiresAt?: number;
}

export function mapAgentIconToWidgetIcon(agentIcon: string | undefined): RecommendationIcon {
  const clean = typeof agentIcon === 'string' ? agentIcon.trim().toLowerCase() : '';
  if (clean === 'coffee') return 'coffee';
  if (clean === 'water') return 'water';
  if (clean === 'walk' || clean === 'park' || clean === 'garden' || clean === 'outdoor' || clean === 'exercise' || clean === 'yoga' || clean === 'city' || clean === 'photo') return 'walk';
  if (clean === 'rest' || clean === 'home') return 'rest';
  if (clean === 'food' || clean === 'market') return 'food';
  if (clean === 'coat' || clean === 'indoor' || clean === 'shopping') return 'coat';
  if (clean === 'study' || clean === 'book' || clean === 'library' || clean === 'museum' || clean === 'art') return 'study';
  if (clean === 'work' || clean === 'task' || clean === 'plan' || clean === 'idea') return 'work';
  if (clean === 'breathe') return 'breathe';
  return 'general';
}

export function inferWidgetEmotion(icon: RecommendationIcon, question: string = '', reason: string = ''): NumaEmotion {
  const combined = (question + ' ' + reason).toLowerCase();
  if (/fr[ií]o|helad|abriga|caliente/.test(combined)) return 'cold';
  if (/descans|pausa|dormir|noche|sueño/.test(combined) || icon === 'rest') return 'sleepy';
  if (icon === 'water' || icon === 'breathe') return 'calm';
  if (icon === 'walk' || icon === 'food') return 'happy';
  if (icon === 'study' || icon === 'work') return 'curious';
  if (icon === 'coat') return 'warm';
  if (icon === 'coffee') return 'cold';
  return 'neutral';
}

export function buildPreparedRecommendationBatch(
  primary: WidgetRecommendation,
  now: number = Date.now(),
  reminderTopics: string[] = [],
  avoidCategories: string[] = [],
  intervalMs: number = PREPARED_BATCH_SLOT_INTERVAL_MS
): PreparedRecommendationQueue {
  const safeInterval = Number.isFinite(intervalMs) && intervalMs >= 1000 ? Math.trunc(intervalMs) : PREPARED_BATCH_SLOT_INTERVAL_MS;
  const cleanPrimary = normalizeWidgetRecommendation(primary, now);
  const rawItems: WidgetRecommendation[] = [];
  if (Array.isArray(primary.plan) && primary.plan.length > 0) {
    for (let i = 0; i < primary.plan.length && rawItems.length < PREPARED_BATCH_SIZE; i++) {
      rawItems.push(normalizeWidgetRecommendation(primary.plan[i], now + i * safeInterval, false));
    }
  }
  if (rawItems.length === 0) {
    rawItems.push(normalizeWidgetRecommendation(cleanPrimary, now, false));
  }

  const usedIcons: string[] = avoidCategories.slice();
  for (const item of rawItems) {
    if (!usedIcons.some((c: string) => c === item.icon)) usedIcons.push(item.icon);
  }
  while (rawItems.length < PREPARED_BATCH_SIZE) {
    const slotAt = now + rawItems.length * safeInterval;
    const fb = localFallbackRecommendation(slotAt, reminderTopics, null, usedIcons);
    rawItems.push(fb);
    if (!usedIcons.some((c: string) => c === fb.icon)) usedIcons.push(fb.icon);
  }

  const slots: PreparedRecommendationSlot[] = [];
  for (let i = 0; i < rawItems.length && i < PREPARED_BATCH_SIZE; i++) {
    const scheduledAt = now + i * safeInterval;
    const expiresAt = scheduledAt + Math.max(safeInterval, RECOMMENDATION_VALIDITY_MS);
    const rec = normalizeWidgetRecommendation({
      id: rawItems[i].id,
      question: rawItems[i].question,
      emotion: rawItems[i].emotion,
      icon: rawItems[i].icon,
      actionTitle: rawItems[i].actionTitle,
      reason: rawItems[i].reason,
      shouldNotify: rawItems[i].shouldNotify !== undefined ? rawItems[i].shouldNotify : true,
      generatedAt: scheduledAt
    }, scheduledAt, false);
    slots.push({
      slotIndex: i,
      scheduledAt,
      expiresAt,
      deliveredNotification: false,
      recommendation: rec
    });
  }

  return {
    version: 1,
    preparedAt: now,
    intervalMs: safeInterval,
    slots
  };
}

export function buildPreparedBatchFromFeedCandidates(
  candidates: FeedCandidateBatchLike[],
  now: number = Date.now(),
  reminderTopics: string[] = [],
  avoidCategories: string[] = [],
  intervalMs: number = PREPARED_BATCH_SLOT_INTERVAL_MS
): PreparedRecommendationQueue {
  const safeInterval = Number.isFinite(intervalMs) && intervalMs >= 1000 ? Math.trunc(intervalMs) : PREPARED_BATCH_SLOT_INTERVAL_MS;
  const planDrafts: WidgetRecommendationDraft[] = [];
  for (let i = 0; i < candidates.length && planDrafts.length < PREPARED_BATCH_SIZE; i++) {
    const c = candidates[i];
    if (!c) continue;
    const q = formatWidgetQuestion(c.question) || formatWidgetQuestion(c.question.slice(0, 42));
    if (!q) continue;
    const icon = mapAgentIconToWidgetIcon(c.icon);
    const emotion = inferWidgetEmotion(icon, q, c.reason || '');
    const slotAt = now + planDrafts.length * safeInterval;
    planDrafts.push({
      id: c.id,
      question: q,
      emotion,
      icon,
      actionTitle: deriveActionTitle(q, c.actionTitle),
      reason: normalizeRecommendationReason(c.reason),
      shouldNotify: true,
      generatedAt: slotAt
    });
  }
  const firstDraft: WidgetRecommendationDraft = planDrafts.length > 0 ? planDrafts[0] : defaultWidgetRecommendation(now);
  firstDraft.plan = planDrafts;
  const primary = normalizeWidgetRecommendation(firstDraft, now, true);
  const queue = buildPreparedRecommendationBatch(primary, now, reminderTopics, avoidCategories, safeInterval);
  for (const slot of queue.slots) {
    const source = candidates.find(candidate => candidate.id === slot.recommendation.id);
    if (source && Number.isFinite(source.expiresAt)) slot.expiresAt = Math.min(slot.expiresAt, source.expiresAt as number);
  }
  return queue;
}

export function resolveActivePreparedSlot(
  queue: PreparedRecommendationQueue | null | undefined,
  now: number = Date.now()
): PreparedRecommendationSlot | null {
  if (!queue || !Array.isArray(queue.slots) || queue.slots.length === 0) return null;
  let active: PreparedRecommendationSlot | null = null;
  for (let i = 0; i < queue.slots.length; i++) {
    const slot = queue.slots[i];
    if (!slot || !slot.recommendation) continue;
    if (now >= slot.scheduledAt && now < slot.expiresAt) {
      active = slot;
    }
  }
  if (active) return active;
  const first = queue.slots[0];
  if (first && now < first.expiresAt) return first;
  return null;
}

export function advancePreparedQueueAfterReject(
  queue: PreparedRecommendationQueue | null | undefined,
  rejectedId: string,
  now: number = Date.now()
): PreparedRecommendationQueue | null {
  if (!queue || !Array.isArray(queue.slots) || queue.slots.length === 0) return null;
  let rejectedIndex = -1;
  for (let i = 0; i < queue.slots.length; i++) {
    const rec = queue.slots[i].recommendation;
    if (rec && rec.id === rejectedId) {
      rejectedIndex = i;
      break;
    }
  }
  if (rejectedIndex < 0) {
    const current = resolveActivePreparedSlot(queue, now);
    if (current) rejectedIndex = current.slotIndex;
  }
  if (rejectedIndex < 0) return queue;
  const updatedSlots: PreparedRecommendationSlot[] = queue.slots.map((slot: PreparedRecommendationSlot, idx: number): PreparedRecommendationSlot => {
    if (idx === rejectedIndex) {
      return {
        slotIndex: slot.slotIndex,
        scheduledAt: slot.scheduledAt,
        expiresAt: Math.min(slot.expiresAt, now),
        deliveredNotification: true,
        recommendation: slot.recommendation
      };
    }
    if (idx === rejectedIndex + 1 && slot.scheduledAt > now && slot.expiresAt > now) {
      return {
        slotIndex: slot.slotIndex,
        scheduledAt: now,
        expiresAt: slot.expiresAt,
        deliveredNotification: slot.deliveredNotification,
        recommendation: slot.recommendation
      };
    }
    return slot;
  });
  return {
    version: queue.version,
    preparedAt: queue.preparedAt,
    intervalMs: queue.intervalMs,
    slots: updatedSlots
  };
}
