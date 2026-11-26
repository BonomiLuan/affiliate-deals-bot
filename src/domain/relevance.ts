// Relevance filter.
//
// Marketplace search is ranked by popularity, not by match: a search for "wireless
// earbuds" happily returns phone cases if they sell well and have a big discount, and
// those float to the top. So every title is checked against the niche schema:
//
//   exclude       → any match rejects the product
//   requireAny    → title must contain at least one term (right product TYPE)
//   requireBrand  → AND title must contain a known brand (filters no-name sellers)
//
// Matching runs on normalized text with word boundaries, so "rn" does not match
// inside "modern". Regular plurals (+s) are accepted on every word of a multi-word
// term, because Portuguese inflects all of them ("fone sem fio" → "fones sem fios").

import { escapeRegExp, normalize } from './text.js'
import type { Marketplace, Niche } from './types.js'

export type ResolvedSchema = {
  requireAny: string[]
  requireBrand: string[]
  exclude: string[]
}

/** Current month (1–12) in the given timezone — the audience's season, not the server's. */
export function monthIn(timeZone: string, date: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone, month: 'numeric' }).format(date))
}

/** Merges the base niche schema with the marketplace override and the seasonal rules. */
export function resolveSchema(niche: Niche, marketplace: Marketplace, month: number): ResolvedSchema {
  const override = niche[marketplace]
  const offSeason = (niche.seasonal ?? [])
    .filter((s) => !s.months.includes(month))
    .flatMap((s) => s.excludeOffSeason ?? [])
  return {
    requireAny: override?.requireAny ?? niche.requireAny ?? [],
    requireBrand: override?.requireBrand ?? niche.requireBrand ?? [],
    exclude: [...(niche.exclude ?? []), ...(override?.exclude ?? []), ...offSeason],
  }
}

/** Search terms for a marketplace: override keywords replace the base; in-season keywords are added. */
export function resolveKeywords(niche: Niche, marketplace: Marketplace, month: number): string[] {
  const base = niche[marketplace]?.keywords ?? niche.keywords
  const inSeason = (niche.seasonal ?? []).filter((s) => s.months.includes(month)).flatMap((s) => s.keywords ?? [])
  return [...base, ...inSeason]
}

export function titleHasTerm(normalizedTitle: string, normalizedTerm: string): boolean {
  if (!normalizedTerm) return false
  const pattern = normalizedTerm.split(/\s+/).map((word) => `${escapeRegExp(word)}s?`).join('\\s+')
  return new RegExp(`\\b${pattern}\\b`).test(normalizedTitle)
}

/**
 * Brands are matched word by word, in any order: sellers often stuff words in the
 * middle of a brand name ("JBL Fone Bluetooth Tune" for the brand "JBL Tune").
 */
export function titleHasBrand(normalizedTitle: string, normalizedBrand: string): boolean {
  if (titleHasTerm(normalizedTitle, normalizedBrand)) return true
  const words = normalizedBrand.split(/\s+/)
  return words.length > 1 && words.every((word) => titleHasTerm(normalizedTitle, word))
}

export function isRelevant(title: string | undefined | null, schema: ResolvedSchema): boolean {
  const { requireAny, requireBrand, exclude } = schema
  if (!requireAny.length && !requireBrand.length && !exclude.length) return true
  if (!title) return false

  const t = normalize(title)
  if (exclude.some((term) => titleHasTerm(t, normalize(term)))) return false
  if (requireAny.length && !requireAny.some((term) => titleHasTerm(t, normalize(term)))) return false
  if (requireBrand.length && !requireBrand.some((brand) => titleHasBrand(t, normalize(brand)))) return false
  return true
}
