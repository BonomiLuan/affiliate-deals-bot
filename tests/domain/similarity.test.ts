import { describe, expect, it } from 'vitest'
import { isSameProduct, productTokens, variantFreeTitle } from '../../src/domain/similarity.js'

describe('variantFreeTitle', () => {
  it('removes voltage so 127V and 220V listings share a key', () => {
    expect(variantFreeTitle('Air Fryer Mondial 4L (127V)')).toBe(variantFreeTitle('Air Fryer Mondial 4L 220V'))
    expect(variantFreeTitle('Secador Bivolt Taiff')).toBe('secador taiff')
  })
})

describe('productTokens', () => {
  it('drops stopwords, short loose numbers and stems plurals', () => {
    expect([...productTokens('Kit de 2 Fones Bluetooth')]).toEqual(['fone', 'bluetooth'])
  })
})

describe('isSameProduct', () => {
  it('detects the same product with a slightly different title', () => {
    expect(isSameProduct('Escova Secadora Revlon One Step (127V)', 'Escova Secadora Revlon One Step 220V')).toBe(true)
  })

  it('detects a "decorated" title from another marketplace', () => {
    expect(
      isSameProduct(
        'Fone Bluetooth JBL Tune 520BT Preto',
        'Fone de Ouvido Bluetooth JBL Tune 520BT Preto On-Ear Original Envio Imediato Com Microfone'
      )
    ).toBe(true)
  })

  it('keeps two different generic products apart', () => {
    expect(isSameProduct('Toalha de Banho Gigante', 'Toalha de Banho Gigante Felpuda Listrada Algodão Macia')).toBe(false)
  })

  it('never matches empty titles', () => {
    expect(isSameProduct('', 'Fone JBL')).toBe(false)
  })
})
