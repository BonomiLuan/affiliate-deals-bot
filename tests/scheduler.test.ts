import { describe, expect, it } from 'vitest'
import { MemorySeenStore } from '../src/adapters/stores.js'
import { loadConfig } from '../src/config.js'
import { ERROR_THRESHOLD } from '../src/domain/health.js'
import type { Deal, Niche } from '../src/domain/types.js'
import { DealBot, eligibleNiches, hourIn, isWithinOperatingHours } from '../src/scheduler.js'
import type { DealSource } from '../src/ports.js'
import { deal, FakePublisher, FakeSource, fixedRng, silentLogger } from './helpers.js'

const niches: Record<string, Niche> = {
  fones: { emoji: '🎧', keywords: ['fone'], weight: 2 },
  casa: { emoji: '💡', keywords: ['echo'], onlyMarketplaces: ['amazon'] },
  off: { emoji: '⛔', keywords: ['x'], weight: 0 },
}

const config = loadConfig({ SHOPEE_APP_ID: 'a', SHOPEE_SECRET: 'b' })

function bot(sources: DealSource[], publisher = new FakePublisher()) {
  return {
    publisher,
    bot: new DealBot({ config, niches, sources, store: new MemorySeenStore(), publisher, logger: silentLogger, rng: fixedRng(0) }),
  }
}

describe('operating hours', () => {
  it('reads the hour in the configured timezone', () => {
    expect(hourIn('America/Sao_Paulo', new Date('2026-06-01T12:00:00Z'))).toBe(9)
  })

  it('treats the end hour as exclusive', () => {
    const hours = { start: 7, end: 23 }
    expect(isWithinOperatingHours(hours, 'UTC', new Date('2026-06-01T07:00:00Z'))).toBe(true)
    expect(isWithinOperatingHours(hours, 'UTC', new Date('2026-06-01T22:59:00Z'))).toBe(true)
    expect(isWithinOperatingHours(hours, 'UTC', new Date('2026-06-01T23:00:00Z'))).toBe(false)
    expect(isWithinOperatingHours(hours, 'UTC', new Date('2026-06-01T03:00:00Z'))).toBe(false)
  })
})

describe('eligibleNiches', () => {
  it('respects onlyMarketplaces and default weights', () => {
    expect(eligibleNiches(niches, 'shopee')).toEqual({ fones: 2, off: 0 })
    expect(eligibleNiches(niches, 'amazon')).toEqual({ fones: 2, casa: 1, off: 0 })
  })
})

describe('DealBot.tick', () => {
  it('runs a cycle and publishes', async () => {
    const { bot: b, publisher } = bot([])
    const result = await b.tick(new FakeSource('shopee', [deal({ title: 'Fone JBL' })]))
    expect(result?.posted).toHaveLength(1)
    expect(publisher.published).toHaveLength(1)
  })

  it('never throws on source failure and sends a health alert after repeated errors', async () => {
    const { bot: b, publisher } = bot([])
    const failing = new FakeSource('shopee', new Error('401 Unauthorized'))
    for (let i = 0; i < ERROR_THRESHOLD; i++) expect(await b.tick(failing)).toBeNull()
    expect(publisher.alerts).toHaveLength(1)
    expect(publisher.alerts[0]).toContain('401 Unauthorized')
  })

  it('skips a tick while the previous cycle of the same source is still running', async () => {
    let release!: (d: Deal[]) => void
    const slow: DealSource = { marketplace: 'shopee', search: () => new Promise((r) => (release = r)) }
    const { bot: b } = bot([])
    const first = b.tick(slow)
    expect(await b.tick(slow)).toBeNull()
    release([])
    expect(await first).not.toBeNull()
  })

  it('a failing alert channel does not break the tick', async () => {
    const publisher = new FakePublisher()
    publisher.alert = async () => { throw new Error('telegram down') }
    const { bot: b } = bot([], publisher)
    const failing = new FakeSource('shopee', new Error('x'))
    for (let i = 0; i < ERROR_THRESHOLD; i++) await expect(b.tick(failing)).resolves.toBeNull()
  })
})
