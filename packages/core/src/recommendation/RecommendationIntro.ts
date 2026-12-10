// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

export type RecommendationSource = 'activity' | 'location' | 'pulse';
export type SourceSupport = 'supported' | 'unsupported' | 'unknown';
export interface RecommendationAccess {
  source: RecommendationSource; support: SourceSupport; granted: boolean; activated: boolean; requested: boolean;
  // Last recorded choice: granted, requested, denied or later ('' when never asked).
  decision?: string;
}
export const RECOMMENDATION_INTRO_VERSION = 1;
export interface RecommendationIntroMove {
  scene: string; destination: 'intro' | 'home' | 'recommendations' | 'settings'; completed: boolean;
}
export function introMove(scene: string, scenes: string[], back: boolean = false, fromSettings: boolean = false): RecommendationIntroMove {
  const index = scenes.indexOf(scene);
  if (index < 0) return { scene: fromSettings ? scenes[0] || 'opening' : 'opening', destination: fromSettings && !scenes.length ? 'settings' : 'intro', completed: false };
  if (back && index === 0) return { scene: 'opening', destination: fromSettings ? 'settings' : 'home', completed: false };
  if (!back && (fromSettings || scene === 'closing') && index === scenes.length - 1) {
    return { scene, destination: fromSettings ? 'settings' : 'recommendations', completed: true };
  }
  return { scene: scenes[index + (back ? -1 : 1)] || 'opening', destination: 'intro', completed: false };
}
export function introScenes(access: RecommendationAccess[], fromSettings: boolean = false): string[] {
  const sources = access.filter(item => item.support !== 'unsupported').map(item => item.source);
  return fromSettings ? sources : ['opening'].concat(sources).concat(['closing']);
}
// Sources granted before and no longer in force (an expired «Permitir solo esta vez» or a
// revocation). Location is also lapsed while the system location services switch is off, because the
// permission alone cannot provide a position. «Ahora no» or a denial in the dialog stops the re-ask.
export function lapsedSources(access: RecommendationAccess[], locationSwitch: LocationSwitchState = 'unknown'): RecommendationSource[] {
  return access.filter(item => item.support !== 'unsupported' && item.decision === 'granted' &&
    (!item.granted || (item.source === 'location' && locationSwitch === 'disabled'))).map(item => item.source);
}
// The location scene opens in its help mode (switch guidance) when the grant is in force but services are off.
export function reaskLocationHelp(access: RecommendationAccess[], lapsed: RecommendationSource[], locationSwitch: LocationSwitchState): boolean {
  const location = access.find(item => item.source === 'location');
  return lapsed.includes('location') && !!location && location.granted && locationSwitch === 'disabled';
}
// The re-ask shows only the lapsed scenes and the closing; it never starts with 'opening'.
export function reaskScenes(lapsed: RecommendationSource[]): string[] {
  return (lapsed as string[]).concat(['closing']);
}
export function isReask(scenes: string[]): boolean { return scenes.length > 0 && scenes[0] !== 'opening'; }
export function introPhrase(scene: string): string {
  if (scene === 'activity') return 'Un plan a tu ritmo.';
  if (scene === 'location') return 'Un lugar por descubrir.';
  if (scene === 'pulse') return 'También, una pausa.';
  return scene === 'closing' ? 'Tú eliges. Yo te acompaño.' : 'Ideas que van contigo.';
}
// Pulse is health data: its scene is the express consent, whatever the state of the system permission.
// The summary keeps in view what the express act covers (the data, its purpose and that it is the user's choice);
// the rest, already in the accepted privacy notice, opens from the «i» as short paragraphs.
export const PULSE_CONSENT_SUMMARY = 'Si quieres, uso tu pulso para afinar tus ideas.';
export const PULSE_CONSENT_DETAIL = 'Tu pulso es un dato de salud y usarlo es opcional.\nLo leo sólo mientras usas Numa, nunca con fines médicos ni de diagnóstico.\nGuardo las lecturas cifradas en el reloj hasta 14 días.\nComo indicador de contexto puede enviarse al modelo de IA en Amazon Web Services, en Estados Unidos.\nAl autorizar queda un comprobante con la fecha y la versión del aviso; después el reloj te pedirá su permiso de datos de salud.\nSin tu autorización Numa funciona igual.\nPuedes retirarla en Ajustes › Dejar de usar mi pulso: dejo de leerlo y borro las lecturas.';
export function introAction(scene: string, access?: RecommendationAccess, pulseConsent: boolean = true): string {
  if (scene === 'closing') return 'Ver ideas';
  if (scene === 'pulse' && !pulseConsent) return 'Autorizo pulso';
  if (!access || access.granted) return 'Continuar';
  if (access.requested) return 'Revisar permiso';
  return scene === 'activity' ? 'Usar actividad' : scene === 'location' ? 'Usar ubicación' : 'Usar pulso';
}

export type LocationSwitchState = 'enabled' | 'disabled' | 'unknown';
export function locationHelpAction(granted: boolean, state: LocationSwitchState): string {
  if (!granted) return 'permission';
  return state === 'enabled' ? 'continue' : state === 'disabled' ? 'settings' : 'recheck';
}

// Menu names follow the device UI language, independent of Numa's Spanish copy.
export function locationSettingsHint(systemLanguage: string): string {
  const language = systemLanguage.trim().toLowerCase().replace(/_/g, '-').split('-')[0];
  if (language === 'es') return 'Privacidad y seguridad > Ubicaci\u00f3n\nActiva Servicios de ubicaci\u00f3n';
  if (language === 'en') return 'Privacy & security > Location\nActiva Location Services';
  return 'En Ajustes, busca la opci\u00f3n de ubicaci\u00f3n\ny activa el servicio.';
}
