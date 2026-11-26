import { describe, expect, it } from 'vitest'
import { isBlockedTitle } from '../../src/domain/contentFilter.js'
import { isCuratedOut } from '../../src/domain/curation.js'
import { curatedScore, dealScore } from '../../src/domain/score.js'

describe('isBlockedTitle', () => {
  it.each(['Vibrador recarregável', 'Plug anal de silicone', 'Gel lubrificante íntimo', 'Cápsulas emagrecedoras 60un'])(
    'blocks "%s"',
    (title) => expect(isBlockedTitle(title)).toBe(true)
  )

  it.each(['Canal de calha galvanizado', 'Analgésico infantil gotas', 'Fone Bluetooth JBL'])(
    'does not block "%s" (no false positives on substrings)',
    (title) => expect(isBlockedTitle(title)).toBe(false)
  )

  it('handles empty input', () => {
    expect(isBlockedTitle(undefined)).toBe(false)
    expect(isBlockedTitle('')).toBe(false)
  })
})

describe('isCuratedOut', () => {
  it('drops wholesale listings', () => {
    expect(isCuratedOut('Mouse sem fio preço de atacado')).toBe(true)
  })

  it('drops variation-price traps', () => {
    expect(isCuratedOut('Kit até 100 peças adesivo')).toBe(true)
    expect(isCuratedOut('Placas acústicas até 50 unidades')).toBe(true)
  })

  it('drops bulk kits of 21+ units', () => {
    expect(isCuratedOut('Kit 30 canecas personalizadas')).toBe(true)
  })

  it('keeps small kits', () => {
    expect(isCuratedOut('Kit 10 panos de microfibra')).toBe(false)
  })

  it('keeps bulk packs of configured consumables', () => {
    expect(isCuratedOut('Kit 40 pilhas AA alcalinas', { consumables: ['pilhas'] })).toBe(false)
    expect(isCuratedOut('Kit 40 pilhas AA alcalinas')).toBe(true)
  })

  it('keeps "até" when it is not a quantity trap', () => {
    expect(isCuratedOut('Cadeira de escritório suporta até 120kg')).toBe(false)
  })
})

describe('dealScore', () => {
  it('prefers a well-sold product over a slightly bigger discount with few sales', () => {
    expect(dealScore(66, 9019)).toBeGreaterThan(dealScore(78, 797))
  })

  it('falls back to the discount when sales are unknown', () => {
    expect(dealScore(40)).toBe(40)
    expect(dealScore(40, -1)).toBe(40)
  })
})

describe('curatedScore', () => {
  it('caps the discount so inflated "from" prices stop winning', () => {
    expect(curatedScore(90, 1000)).toBe(curatedScore(40, 1000))
  })

  it('gives official shops a tie-break bonus', () => {
    expect(curatedScore(30, 500, 'mall')).toBeGreaterThan(curatedScore(30, 500))
    expect(curatedScore(30, 500, 'star')).toBeLessThan(curatedScore(30, 500, 'mall'))
  })

  it('accepts a custom cap', () => {
    expect(curatedScore(60, undefined, undefined, 50)).toBe(50)
  })
})
