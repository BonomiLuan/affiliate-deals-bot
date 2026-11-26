import type { Deal } from '../src/domain/types.js'
import type { DealSource, Logger, Publisher } from '../src/ports.js'

export function deal(overrides: Partial<Deal> = {}): Deal {
  return {
    title: 'Fone Bluetooth JBL Tune 520BT',
    price: 'R$199,90',
    oldPrice: 'R$299,90',
    discountPct: 33,
    buyUrl: `https://example.com/p/${Math.random().toString(36).slice(2)}`,
    imageUrl: 'https://example.com/img.jpg',
    sales: 1000,
    marketplace: 'shopee',
    ...overrides,
  }
}

export class FakeSource implements DealSource {
  calls: string[][] = []
  constructor(
    readonly marketplace: 'shopee' | 'amazon',
    private readonly result: Deal[] | Error
  ) {}
  async search(keywords: string[]): Promise<Deal[]> {
    this.calls.push(keywords)
    if (this.result instanceof Error) throw this.result
    return this.result
  }
}

export class FakePublisher implements Publisher {
  published: { deal: Deal; message: string }[] = []
  alerts: string[] = []
  failFor = new Set<string>()
  async publish(deal: Deal, message: string): Promise<void> {
    if (this.failFor.has(deal.buyUrl)) throw new Error('boom')
    this.published.push({ deal, message })
  }
  async alert(text: string): Promise<void> {
    this.alerts.push(text)
  }
}

export const silentLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} }

/** Deterministic RNG: always returns the same value. */
export const fixedRng = (v = 0) => () => v
