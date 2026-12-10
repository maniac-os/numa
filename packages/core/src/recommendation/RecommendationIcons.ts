// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

// Closed icon vocabulary for recommendation cards. The model picks one key per idea and each
// client renders it with its own icon set. Shared with the server.
export const RECOMMENDATION_ICONS: string[] = ['book', 'library', 'museum', 'art', 'coffee', 'food', 'market', 'shopping', 'music', 'theater',
  'cinema', 'park', 'garden', 'walk', 'exercise', 'yoga', 'rest', 'task', 'plan', 'idea', 'photo', 'event', 'game', 'study', 'friends',
  'home', 'city', 'outdoor', 'indoor', 'gift', 'general'];
export const RECOMMENDATION_ICON_GUIDE: string = 'book=librería o lectura; library=biblioteca; museum=museo o edificio histórico; art=galería, arte o creatividad; ' +
  'coffee=café; food=comida o restaurante; market=mercado o tianguis; shopping=compras; music=concierto o música; theater=teatro o danza; cinema=cine; ' +
  'park=parque o naturaleza; garden=jardín o flores; walk=caminata o recorrido; exercise=ejercicio; yoga=yoga o estiramiento; rest=descanso o pausa; ' +
  'task=avanzar un pendiente; plan=planear el día o la semana; idea=idea o proyecto creativo; photo=fotografía o mirador; event=evento o feria; ' +
  'game=juegos; study=estudio o aprendizaje; friends=plan con otras personas; home=algo en casa; city=arquitectura o ciudad; outdoor=plan al aire libre; ' +
  'indoor=plan bajo techo; gift=regalo o detalle; general=otra idea.';
export function recommendationIcon(value: string | undefined): string {
  return value !== undefined && RECOMMENDATION_ICONS.includes(value) ? value : 'general';
}
