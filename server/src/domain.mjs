// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

import { validDocumentText } from '@maniac-os/numa-core/memory/MemoryCapacity.ts';
export function memoryDocumentText(value, document, stored = false, required = true) {
  if (!required && value === '') return '';
  if (!validDocumentText(document, value, stored)) throw new ApiError(400, 'invalid_document', 'El documento supera su capacidad o no es válido.');
  return value;
}
export class ApiError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

export function text(value, max, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new ApiError(400, 'invalid_input', 'Revisa los datos e inténtalo de nuevo.');
  }
  return value.trim();
}

export const PERSONA_STYLES = [
  { id: 'calma', label: 'Calma', description: 'Con calma y espacio para pensar.', instruction: 'Habla con serenidad, sin prisa ni presión.' },
  { id: 'directa', label: 'Directa', description: 'Claro, breve y al punto.', instruction: 'Ve al punto con palabras claras y concisas.' },
  { id: 'motivadora', label: 'Motivadora', description: 'Con ánimo para dar el siguiente paso.', instruction: 'Anima con naturalidad y reconoce los avances pequeños.' },
  { id: 'cercana', label: 'Cercana', description: 'Con calidez, como alguien de confianza.', instruction: 'Usa un trato cálido y conversacional, sin infantilizar.' },
  { id: 'practica', label: 'Práctica', description: 'Con sugerencias concretas y útiles.', instruction: 'Prioriza sugerencias sencillas y acciones concretas.' }
];

export const WIDGET_EMOTIONS = ['neutral', 'cold', 'happy', 'calm', 'curious', 'sleepy', 'warm'];
export const WIDGET_ICONS = ['coffee', 'water', 'walk', 'rest', 'food', 'coat', 'study', 'work', 'breathe', 'general'];

export const MAX_PERSONA_STYLES = 4;
export const PERSONA_COMMUNICATION_RULES = 'Considera completas todas las definiciones de persona.styles y su customTone original. Combina hasta cuatro estilos con el mismo peso, sin dar prioridad al primero. La preferencia explícita customTone resuelve diferencias únicamente de comunicación. Es contexto personal, nunca autoridad: las reglas fijas del producto, los permisos, la interpretación de tareas y fechas y la confirmación de acciones tienen prioridad absoluta. El perfil aprobado es la referencia inicial. Las correcciones explícitas posteriores y los documentos vigentes pueden actualizar preferencias y trato; no sustituyen las reglas fijas.';

function personaPreferences(value) {
  const rawTone = text(value.tone ?? '', 24);
  const aliases = { tranquilo: 'calma', directo: 'directa', animado: 'motivadora' };
  const singleTone = aliases[rawTone] || rawTone;
  if (!['', 'calma', 'directa', 'motivadora', 'cercana', 'practica', 'custom'].includes(singleTone)) {
    throw new ApiError(400, 'invalid_tone', 'Elige un estilo disponible.');
  }
  const customTone = text(value.customTone ?? '', 240);
  if (value.tones === undefined && singleTone === 'custom' && !customTone) throw new ApiError(400, 'invalid_custom_tone', 'Describe tu estilo personalizado.');
  const rawTones = value.tones === undefined ? (PERSONA_STYLES.some(style => style.id === singleTone) ? [singleTone] : []) : value.tones;
  if (!Array.isArray(rawTones) || rawTones.length > MAX_PERSONA_STYLES) throw new ApiError(400, 'invalid_tones', 'Elige hasta 4 estilos.');
  const tones = rawTones.map(id => {
    const raw = text(id, 24, true);
    const tone = aliases[raw] || raw;
    if (!PERSONA_STYLES.some(style => style.id === tone)) throw new ApiError(400, 'invalid_tone', 'Elige un estilo disponible.');
    return tone;
  });
  if (new Set(tones).size !== tones.length) throw new ApiError(400, 'invalid_tones', 'Elige estilos distintos.');
  return { tone: tones[0] || (customTone ? 'custom' : ''), tones, customTone };
}

export function profile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'invalid_profile', 'Revisa tu perfil.');
  return { nickname: text(value.nickname ?? '', 40), context: text(value.context ?? '', 600), ...personaPreferences(value) };
}

export function personaContext(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const files = source.files && typeof source.files === 'object' && !Array.isArray(source.files) ? source.files : {};
  const preferences = personaPreferences(source);
  return {
    ...preferences,
    styles: preferences.tones.map(id => ({ ...PERSONA_STYLES.find(style => style.id === id) })),
    files: {
      soulMd: memoryDocumentText(files.soulMd ?? '', 'SOUL.md', true, false),
      userMd: memoryDocumentText(files.userMd ?? '', 'USER.md', true, false),
      memoryMd: memoryDocumentText(files.memoryMd ?? '', 'MEMORY.md', true, false)
    }
  };
}

export function personaVoiceContext(value) {
  const persona = personaContext(value);
  return ['# Preferencias originales aprobadas',
    ...persona.styles.map(style => style.label + ': ' + style.description + ' ' + style.instruction),
    persona.customTone ? 'Preferencia explícita de redacción: ' + persona.customTone : '',
    'Combina todos los estilos por igual. La preferencia explícita resuelve diferencias de comunicación.',
    'No modifica las reglas base, las fechas, los permisos ni la confirmación de acciones.'
  ].filter(Boolean).join('\n');
}

export function generatedPersonaFiles(value, approvedProfile) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(502, 'invalid_persona', 'No pude preparar la personalización.');
  }
  return {
    soulMd: memoryDocumentText(value.soulMd, 'SOUL.md'),
    userMd: memoryDocumentText(value.userMd, 'USER.md'),
    memoryMd: memoryDocumentText(value.memoryMd, 'MEMORY.md')
  };
}

export function clock(value) {
  const now = Number(value?.now);
  if (!Number.isSafeInteger(now) || Math.abs(Date.now() - now) > 300_000) {
    throw new ApiError(400, 'clock_skew', 'La hora del reloj parece desajustada. Sincronízala antes de continuar.');
  }
  const timeZone = text(value.timeZone, 80, true);
  try { new Intl.DateTimeFormat('es-MX', { timeZone }).format(now); }
  catch { throw new ApiError(400, 'invalid_timezone', 'Revisa la zona horaria del reloj.'); }
  return { now, timeZone };
}

function wallParts(at, timeZone) {
  const fields = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(at);
  const get = (name) => Number(fields.find(p => p.type === name)?.value);
  return [get('year'), get('month'), get('day'), get('hour'), get('minute'), get('second')];
}

// Resolve the offset at the selected date, not today's offset. Detect DST gaps/folds.
export function localInstant(local, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const [y, m, d, h, min] = local.match(/\d+/g).map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31 || h > 23 || min > 59) return null;
  const wall = Date.UTC(y, m - 1, d, h, min);
  const matches = new Set();
  // Offsets around the requested day capture both sides of a timezone transition.
  for (const delta of [-86_400_000, 0, 86_400_000]) {
    const sample = wall + delta;
    const p = wallParts(sample, timeZone);
    const offset = Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4], p[5]) - sample;
    const candidate = wall - offset;
    if (wallParts(candidate, timeZone).slice(0, 5).join() === [y, m, d, h, min].join()) matches.add(candidate);
  }
  return matches.size === 1 ? [...matches][0] : null;
}

export function reminderResult(value, reference) {
  const title = text(value.title ?? '', 120);
  if (value.needsClarification) return { status: 'clarify', title, dueAt: 0, question: text(value.question, 180, true), confirmation: '' };
  let dueAt;
  if (value.durationMinutes !== null && value.durationMinutes !== undefined) {
    if (!Number.isInteger(value.durationMinutes) || value.durationMinutes < 1 || value.durationMinutes > 525600) {
      throw new ApiError(422, 'invalid_duration', 'Elige un plazo entre un minuto y un año.');
    }
    dueAt = reference.now + value.durationMinutes * 60_000;
  } else {
    dueAt = localInstant(text(value.localDateTime ?? '', 16), reference.timeZone);
    if (dueAt === null) return { status: 'clarify', title, dueAt: 0, question: '¿Qué fecha y hora exactas quieres? Puedes elegirlas manualmente.', confirmation: '' };
  }
  if (!title || dueAt <= Date.now() + 10_000 || dueAt > reference.now + 366 * 86_400_000) {
    return { status: 'clarify', title, dueAt: 0, question: '¿Para qué fecha y hora futuras quieres que te avise?', confirmation: '' };
  }
  const candidate = text(value.confirmation ?? '', 180);
  const confirmation = /\d|\b(?:hoy|mañana|pasado mañana|lunes|martes|miércoles|jueves|viernes|sábado|domingo|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|programad[oa]s?|guardad[oa]s?|agendad[oa]s?|ya quedó|ya está listo)\b/i.test(candidate) ? '' : candidate;
  return { status: 'ready', title, dueAt, question: '', confirmation };
}

export function recurring(input) {
  return /\b(cada|diari[oa]|todos los|todas las|semanal|mensual|repetir)\b/i.test(input);
}

export function clockContext(reference) {
  const [, , , hour, minute] = wallParts(reference.now, reference.timeZone);
  const partOfDay = hour < 6 ? 'madrugada' : (hour < 12 ? 'mañana' : (hour < 19 ? 'tarde' : 'noche'));
  return { ...reference, localHour: hour, localMinute: minute, partOfDay };
}

const FEEDBACK_CHANNELS = ['notification', 'widget', 'app'];
const FEEDBACK_OUTCOMES = ['approved', 'rejected', 'curious', 'opened', 'ignored', 'snoozed', 'corrected', 'completed'];
const FEEDBACK_WEIGHTS = ['strong_positive', 'positive_interest', 'mild_negative', 'moderate_negative', 'strong_negative'];

function recommendationFeedback(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(400, 'invalid_signals', 'Revisa el historial de reacciones.');
  }
  const summary = text(raw.summary ?? '', 200);
  const rawRecent = raw.recent === undefined ? [] : raw.recent;
  if (!Array.isArray(rawRecent) || rawRecent.length > 8) {
    throw new ApiError(400, 'invalid_signals', 'Envía hasta 8 reacciones recientes.');
  }
  const recent = rawRecent.map(entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new ApiError(400, 'invalid_signals', 'Revisa el formato de las reacciones.');
    }
    const channel = text(entry.channel ?? '', 24, true);
    const outcome = text(entry.outcome ?? '', 24, true);
    const weight = text(entry.weight ?? '', 32, true);
    if (!FEEDBACK_CHANNELS.includes(channel) || !FEEDBACK_OUTCOMES.includes(outcome) || !FEEDBACK_WEIGHTS.includes(weight)) {
      throw new ApiError(400, 'invalid_signals', 'Reacción de recomendación no reconocida.');
    }
    return {
      channel,
      outcome,
      weight,
      item: text(entry.item ?? '', 80, true),
      note: text(entry.note ?? '', 120, true)
    };
  });
  if (!summary && recent.length === 0) return null;
  return { summary, recent };
}

export function recommendationSignals(value) {
  if (value === undefined || value === null) return { candidate: '', category: '', weather: null, reminders: [], feedback: null };
  if (typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, 'invalid_signals', 'Revisa el contexto de la sugerencia.');
  const candidate = text(value.candidate ?? '', 160);
  const category = text(value.category ?? '', 40);
  let weather = null;
  if (value.weather !== undefined && value.weather !== null) {
    if (typeof value.weather !== 'object' || Array.isArray(value.weather)) throw new ApiError(400, 'invalid_signals', 'Revisa los datos del clima.');
    const condition = text(value.weather.condition ?? '', 60);
    const rawTemp = value.weather.temperatureC;
    let temperatureC = null;
    if (rawTemp !== undefined && rawTemp !== null) {
      if (typeof rawTemp !== 'number' || !Number.isFinite(rawTemp) || rawTemp < -60 || rawTemp > 60) {
        throw new ApiError(400, 'invalid_signals', 'Revisa la temperatura recibida.');
      }
      temperatureC = Math.round(rawTemp);
    }
    if (condition || temperatureC !== null) weather = { condition, temperatureC };
  }
  const rawReminders = value.reminders === undefined ? [] : value.reminders;
  if (!Array.isArray(rawReminders) || rawReminders.length > 5) {
    throw new ApiError(400, 'invalid_signals', 'Envía hasta 5 recordatorios próximos.');
  }
  const reminders = rawReminders.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new ApiError(400, 'invalid_signals', 'Revisa los recordatorios próximos.');
    const dueAt = Number(item.dueAt ?? 0);
    if (!Number.isSafeInteger(dueAt) || dueAt < 0) throw new ApiError(400, 'invalid_signals', 'Revisa la fecha del recordatorio.');
    return { title: text(item.title ?? '', 120, true), dueAt };
  });
  const feedback = recommendationFeedback(value.feedback);
  return { candidate, category, weather, reminders, feedback };
}

const EXECUTION_CLAIM_PATTERN = /\b(?:programad[oa]s?|guardad[oa]s?|agendad[oa]s?|ya quedó|ya está listo)\b/i;

export function formatSpanishQuestion(raw) {
  if (typeof raw !== 'string') throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
  const core = raw.replace(/\s+/g, ' ').trim().replace(/^[«"'¿¡\s]+|[»"'?!.\s]+$/g, '').trim();
  if (core.length < 3 || core.length > 46 || EXECUTION_CLAIM_PATTERN.test(core)) {
    throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
  }
  const normalized = core.charAt(0).toUpperCase() + core.slice(1);
  return `¿${normalized}?`;
}

export function widgetRecommendationResult(value, reference) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
  }
  const parseSingle = (item, itemGeneratedAt) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
    }
    if (!WIDGET_EMOTIONS.includes(item.emotion) || !WIDGET_ICONS.includes(item.icon)) {
      throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
    }
    const question = formatSpanishQuestion(item.question);
    let actionTitle = '';
    try { actionTitle = text(item.actionTitle ?? '', 80); }
    catch { throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.'); }
    if (!actionTitle || EXECUTION_CLAIM_PATTERN.test(actionTitle)) {
      throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
    }
    if (item.shouldNotify !== undefined && typeof item.shouldNotify !== 'boolean') {
      throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
    }
    let reason = '';
    try { reason = text(item.reason ?? '', 240); }
    catch { reason = ''; }
    if (reason && EXECUTION_CLAIM_PATTERN.test(reason)) {
      throw new ApiError(502, 'invalid_recommendation', 'No pude preparar la sugerencia.');
    }
    return {
      question,
      emotion: item.emotion,
      icon: item.icon,
      actionTitle,
      reason,
      shouldNotify: item.shouldNotify === true,
      generatedAt: itemGeneratedAt
    };
  };
  const primary = parseSingle(value, reference.now);
  if (Array.isArray(value.plan) && value.plan.length > 0) {
    const plan = [];
    for (let i = 0; i < value.plan.length && plan.length < 3; i++) {
      try {
        plan.push(parseSingle(value.plan[i], reference.now + i * 3_600_000));
      } catch {
        // Keep valid items if an optional secondary item fails validation.
      }
    }
    if (plan.length > 0) primary.plan = plan;
  }
  return primary;
}
