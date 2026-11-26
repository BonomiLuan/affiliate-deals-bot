import { describe, expect, it } from 'vitest'
import { formatDealMessage, formatPrice, parseBrlPrice, truncateTitle } from '../../src/domain/format.js'
import { deal } from '../helpers.js'

describe('formatPrice / parseBrlPrice', () => {
  it.each([
    [57.9, 'R$57,90'],
    ['57.9', 'R$57,90'],
    [1234.5, 'R$1.234,50'],
    [1234567.891, 'R$1.234.567,89'],
  ])('formats %s as %s', (input, expected) => {
    expect(formatPrice(input)).toBe(expected)
  })

  it('round-trips', () => {
    expect(parseBrlPrice(formatPrice(1234.56))).toBe(1234.56)
  })

  it('returns the input unchanged when it is not a number', () => {
    expect(formatPrice('Ver preço')).toBe('Ver preço')
  })

  it('rejects invalid or non-positive prices', () => {
    expect(parseBrlPrice('Ver preço')).toBeNull()
    expect(parseBrlPrice('R$0,00')).toBeNull()
  })
})

describe('truncateTitle', () => {
  it('cuts at a word boundary and adds an ellipsis', () => {
    const out = truncateTitle('palavra '.repeat(30), 20)
    expect(out).toBe('palavra palavra…')
  })

  it('keeps short titles as they are', () => {
    expect(truncateTitle('  Fone JBL  ')).toBe('Fone JBL')
  })
})

describe('formatDealMessage', () => {
  const base = deal({ title: 'Fone JBL', price: 'R$199,90', oldPrice: 'R$299,90', buyUrl: 'https://x.co/1' })

  it('contains title, prices, link and the advertising disclosure', () => {
    const msg = formatDealMessage(base, { emoji: '🎧', random: () => 0 })
    expect(msg).toContain('🎧 Fone JBL')
    expect(msg).toContain('❌ De: ~R$299,90~')
    expect(msg).toContain('✅ Por: *R$199,90*')
    expect(msg).toContain('https://x.co/1')
    expect(msg.endsWith('#Anúncio')).toBe(true)
  })

  it('only shows the coupon and community lines when there is something to show', () => {
    const plain = formatDealMessage(base, { emoji: '🎧' })
    expect(plain).not.toContain('Cupom')
    expect(plain).not.toContain('grupo')

    const full = formatDealMessage({ ...base, coupon: 'FONE10' }, { emoji: '🎧', communityUrl: 'https://t.me/x' })
    expect(full).toContain('🎟️ Cupom: FONE10')
    expect(full).toContain('https://t.me/x')
  })

  it('uses custom headlines', () => {
    expect(formatDealMessage(base, { emoji: '🎧', headlines: ['HELLO'] }).startsWith('HELLO')).toBe(true)
  })
})
