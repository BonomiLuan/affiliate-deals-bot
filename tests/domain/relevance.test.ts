import { describe, expect, it } from 'vitest'
import { isRelevant, monthIn, resolveKeywords, resolveSchema, titleHasBrand, titleHasTerm } from '../../src/domain/relevance.js'
import type { Niche } from '../../src/domain/types.js'

const niche: Niche = {
  emoji: '🎧',
  keywords: ['fone bluetooth'],
  requireAny: ['fone', 'headset'],
  requireBrand: ['jbl', 'sony'],
  exclude: ['capa'],
}

const schema = (n: Niche = niche, month = 6) => resolveSchema(n, 'shopee', month)

describe('titleHasTerm', () => {
  it('matches whole words only', () => {
    expect(titleHasTerm('estante moderna', 'tv')).toBe(false)
    expect(titleHasTerm('painel estvx', 'tv')).toBe(false)
    expect(titleHasTerm('suporte para tv', 'tv')).toBe(true)
  })

  it('accepts regular plurals on every word of a multi-word term', () => {
    expect(titleHasTerm('fones sem fios jbl', 'fone sem fio')).toBe(true)
  })

  it('does not match an empty term', () => {
    expect(titleHasTerm('anything', '')).toBe(false)
  })

  it('treats regex characters in terms literally', () => {
    expect(titleHasTerm('cabo usb c 2.0', 'usb c 2.0')).toBe(true)
    expect(titleHasTerm('cabo usb c 2x0', 'usb c 2.0')).toBe(false)
  })
})

describe('titleHasBrand', () => {
  it('matches brand words even when the seller puts words in between', () => {
    expect(titleHasBrand('jbl fone bluetooth tune 520', 'jbl tune')).toBe(true)
  })

  it('requires every word of a multi-word brand', () => {
    expect(titleHasBrand('fone bluetooth tune 520', 'jbl tune')).toBe(false)
  })
})

describe('isRelevant', () => {
  it('accepts a title with the right type and a known brand', () => {
    expect(isRelevant('Fone de Ouvido Bluetooth JBL Tune 520BT', schema())).toBe(true)
  })

  it('ignores accents and case', () => {
    expect(isRelevant('HEADSET SÓNY com microfone', schema())).toBe(true)
  })

  it('rejects excluded terms even when everything else matches', () => {
    expect(isRelevant('Capa para fone JBL', schema())).toBe(false)
  })

  it('rejects the right type from an unknown brand', () => {
    expect(isRelevant('Fone Bluetooth Genérico X9', schema())).toBe(false)
  })

  it('rejects a known brand on the wrong product type', () => {
    expect(isRelevant('Caixa de Som JBL Go 3', schema())).toBe(false)
  })

  it('accepts anything when the niche has no rules', () => {
    expect(isRelevant('Whatever', schema({ emoji: '*', keywords: ['x'] }))).toBe(true)
  })

  it('rejects empty titles when there are rules', () => {
    expect(isRelevant('', schema())).toBe(false)
    expect(isRelevant(null, schema())).toBe(false)
  })
})

describe('resolveSchema', () => {
  const withOverride: Niche = {
    ...niche,
    shopee: { exclude: ['reembalado'], requireBrand: ['qcy'] },
  }

  it('adds the marketplace exclude to the base list', () => {
    expect(resolveSchema(withOverride, 'shopee', 6).exclude).toEqual(['capa', 'reembalado'])
  })

  it('replaces requireBrand with the marketplace override', () => {
    expect(resolveSchema(withOverride, 'shopee', 6).requireBrand).toEqual(['qcy'])
    expect(resolveSchema(withOverride, 'amazon', 6).requireBrand).toEqual(['jbl', 'sony'])
  })

  it('excludes off-season terms only outside their months', () => {
    const seasonal: Niche = { ...niche, seasonal: [{ months: [6, 7], excludeOffSeason: ['termico'] }] }
    expect(resolveSchema(seasonal, 'shopee', 7).exclude).not.toContain('termico')
    expect(resolveSchema(seasonal, 'shopee', 12).exclude).toContain('termico')
  })
})

describe('resolveKeywords', () => {
  it('uses the marketplace keywords when present', () => {
    const n: Niche = { ...niche, amazon: { keywords: ['fone sony'] } }
    expect(resolveKeywords(n, 'amazon', 6)).toEqual(['fone sony'])
    expect(resolveKeywords(n, 'shopee', 6)).toEqual(['fone bluetooth'])
  })

  it('adds in-season keywords', () => {
    const n: Niche = { ...niche, seasonal: [{ months: [1], keywords: ['volta as aulas'] }] }
    expect(resolveKeywords(n, 'shopee', 1)).toEqual(['fone bluetooth', 'volta as aulas'])
    expect(resolveKeywords(n, 'shopee', 5)).toEqual(['fone bluetooth'])
  })
})

describe('monthIn', () => {
  it('uses the audience timezone, not UTC', () => {
    // 2026-01-01 01:00 UTC is still December 31 in São Paulo (UTC-3).
    const date = new Date('2026-01-01T01:00:00Z')
    expect(monthIn('America/Sao_Paulo', date)).toBe(12)
    expect(monthIn('UTC', date)).toBe(1)
  })
})
