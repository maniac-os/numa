// SPDX-FileCopyrightText: 2026 The Numa Authors
// SPDX-License-Identifier: AGPL-3.0-only

export const SOUL_CHAR_LIMIT: number = 20000;
export const USER_CHAR_LIMIT: number = 1375;
export const MEMORY_CHAR_LIMIT: number = 2200;
export interface DocumentCapacity { document: string; used: number; limit: number; remaining: number; overBy: number; }
export function characterCount(value: string): number { return Array.from(value).length; }
export function documentLimit(document: string): number {
  if (document === 'SOUL.md') return SOUL_CHAR_LIMIT;
  if (document === 'USER.md') return USER_CHAR_LIMIT;
  if (document === 'MEMORY.md') return MEMORY_CHAR_LIMIT;
  return 0;
}
export function storedDocumentLimit(document: string): number {
  return document === 'USER.md' ? 1800 : documentLimit(document);
}
export function documentCapacity(document: string, text: string): DocumentCapacity {
  const used = characterCount(text), limit = documentLimit(document);
  return { document, used, limit, remaining: Math.max(0, limit - used), overBy: Math.max(0, used - limit) };
}
export function validDocumentText(document: string, value: string, stored: boolean = false): boolean {
  const limit = stored ? storedDocumentLimit(document) : documentLimit(document);
  return limit > 0 && typeof value === 'string' && !!value.trim() && characterCount(value) <= limit;
}
