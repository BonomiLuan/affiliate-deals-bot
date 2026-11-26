import { describe, expect, it } from 'vitest'
import { MemorySeenStore } from '../src/adapters/stores.js'
import type { Niche } from '../src/domain/types.js'
import { filterCandidates, rankDeals, runCycle, type CycleOptions, type RejectReason } from '../src/pipeline.js'
import { deal, FakePublisher, FakeSource, fixedRng, silentLogger } from './helpers.js'

const niche: Niche = {
  emoji: '🎧',
  keywords: ['fone bluetooth', 'fone sem fio', 'headset', 'earbuds'],
  requireAny: ['fone', 'headset'],
  exclude: ['capa'],
  minPrice: 40,
}

const emptyRejected = (): Record<RejectReason, number> => ({
  blocked: 0, irrelevant: 0, curated: 0, price: 0, discount: 0, 'seen-url': 0, 'seen-title': 0, similar: 0,
})

function cycle(source: FakeSource, overrides: Partial<CycleOptions> = {}) {
  const publisher = new FakePublisher()
  const store = new MemorySeenStore()
  const opts: CycleOptions = {
    source, nicheKey: 'fones', niche, store, publisher,
    maxPerCycle: 2, minDiscountPct: 10, keywordsPerCycle: 2, month: 6,
    rng: fixedRng(0), logger: silentLogger,
    ...overrides,
  }
  return { publisher, store, run: () => runCycle(opts) }
}

describe('filterCandidates', () => {
  it('counts each rejection by reason', () => {
    const rejected = emptyRejected()
    const kept = filterCandidates(
      [
        deal({ title: 'Fone JBL' }),
        deal({ title: 'Vibrador fone' }),
        deal({ title: 'Mouse gamer' }),
        deal({ title: 'Capa para fone' }),
        deal({ title: 'Fone preço de atacado' }),
        deal({ title: 'Fone barato', price: 'R$19,90' }),
        deal({ title: 'Fone sem desconto', discountPct: 5 }),
        deal({ title: 'Fone desconto desconhecido', discountPct: undefined }),
      ],
      niche,
      { month: 6, minDiscountPct: 10 },
      rejected
    )
    expect(kept.map((d) => d.title)).toEqual(['Fone JBL', 'Fone desconto desconhecido'])
    expect(rejected).toMatchObject({ blocked: 1, irrelevant: 2, curated: 1, price: 1, discount: 1 })
  })
})

describe('rankDeals', () => {
  it('orders by curated score, highest first', () => {
    const ranked = rankDeals([
      deal({ title: 'few sales', discountPct: 70, sales: 100 }),
      deal({ title: 'trusted', discountPct: 35, sales: 20000, shopTier: 'mall' }),
    ])
    expect(ranked[0].title).toBe('trusted')
  })
})

describe('runCycle', () => {
  it('posts the best deals up to the limit and remembers them', async () => {
    const deals = [
      deal({ title: 'Fone Bluetooth Sony WH-CH520', discountPct: 30, sales: 3000 }),
      deal({ title: 'Headset Redragon Zeus X', discountPct: 35, sales: 8000 }),
      deal({ title: 'Fone Lenovo LP40 Pro', discountPct: 20, sales: 500 }),
    ]
    const { publisher, store, run } = cycle(new FakeSource('shopee', deals))
    const result = await run()

    expect(result.posted.map((d) => d.title)).toEqual(['Headset Redragon Zeus X', 'Fone Bluetooth Sony WH-CH520'])
    expect(publisher.published[0].message).toContain('Headset Redragon Zeus X')
    expect(await store.hasUrl(deals[1].buyUrl)).toBe(true)
    expect(await store.recentTitles(5)).toEqual(['Fone Bluetooth Sony WH-CH520', 'Headset Redragon Zeus X'])
  })

  it('queries only `keywordsPerCycle` keywords', async () => {
    const source = new FakeSource('shopee', [])
    await cycle(source, { keywordsPerCycle: 2 }).run()
    expect(source.calls[0]).toHaveLength(2)
  })

  it('does not post the same URL or a similar title twice across cycles', async () => {
    const first = deal({ title: 'Fone Bluetooth JBL Tune 520BT Preto' })
    const source = new FakeSource('shopee', [first])
    const { publisher, store } = cycle(source)
    const opts = {
      source, nicheKey: 'fones', niche, store, publisher, maxPerCycle: 5, minDiscountPct: 0,
      keywordsPerCycle: 1, month: 6, rng: fixedRng(0), logger: silentLogger,
    }
    await runCycle(opts)

    const again = await runCycle({
      ...opts,
      source: new FakeSource('shopee', [
        first,
        deal({ title: 'Fone Bluetooth JBL Tune 520BT Preto (127V)' }),
        deal({ title: 'Fone de Ouvido Bluetooth JBL Tune 520BT Preto On-Ear Original Com Microfone' }),
      ]),
    })
    expect(again.posted).toHaveLength(0)
    expect(again.rejected).toMatchObject({ 'seen-url': 1, 'seen-title': 1, similar: 1 })
    expect(publisher.published).toHaveLength(1)
  })

  it('does not post two similar deals in the same cycle', async () => {
    const { run } = cycle(
      new FakeSource('shopee', [
        deal({ title: 'Escova Secadora Revlon One Step Preta', discountPct: 40 }),
        deal({ title: 'Escova Secadora Revlon One Step Volumizadora Preta', discountPct: 39 }),
      ]),
      { niche: { emoji: '💇', keywords: ['escova'] } }
    )
    const result = await run()
    expect(result.posted).toHaveLength(1)
    expect(result.rejected.similar).toBe(1)
  })

  it('keeps going when one publish fails, and does not mark the failed deal as seen', async () => {
    const bad = deal({ title: 'Fone Bluetooth A', discountPct: 50, sales: 10000 })
    const good = deal({ title: 'Headset Gamer B', discountPct: 20 })
    const { publisher, store, run } = cycle(new FakeSource('shopee', [bad, good]))
    publisher.failFor.add(bad.buyUrl)
    const result = await run()
    expect(result.posted.map((d) => d.title)).toEqual(['Headset Gamer B'])
    expect(await store.hasUrl(bad.buyUrl)).toBe(false)
  })

  it('propagates search errors so the scheduler can track them', async () => {
    await expect(cycle(new FakeSource('shopee', new Error('API down'))).run()).rejects.toThrow('API down')
  })
})
