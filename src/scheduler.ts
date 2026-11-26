import cron from 'node-cron'
import type { Config } from './config.js'
import { HealthTracker } from './domain/health.js'
import { weightedPick, type Rng } from './domain/random.js'
import { monthIn } from './domain/relevance.js'
import type { Marketplace, Niche } from './domain/types.js'
import { errorMessage, runCycle, type CycleResult } from './pipeline.js'
import type { DealSource, Logger, Publisher, SeenStore } from './ports.js'
import { consoleLogger } from './ports.js'

/** Hour of day (0–23) in the given timezone. */
export function hourIn(timeZone: string, date: Date = new Date()): number {
  const h = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(date)
  return Number(h)
}

/** Nobody wants deal notifications at 3 a.m. — `end` is exclusive (23 = active until 22:59). */
export function isWithinOperatingHours(hours: { start: number; end: number }, timeZone: string, date: Date = new Date()): boolean {
  const h = hourIn(timeZone, date)
  return h >= hours.start && h < hours.end
}

export function eligibleNiches(niches: Record<string, Niche>, marketplace: Marketplace): Record<string, number> {
  const weights: Record<string, number> = {}
  for (const [key, niche] of Object.entries(niches)) {
    if (niche.onlyMarketplaces && !niche.onlyMarketplaces.includes(marketplace)) continue
    weights[key] = niche.weight ?? 1
  }
  return weights
}

export type BotDeps = {
  config: Config
  niches: Record<string, Niche>
  sources: DealSource[]
  store: SeenStore
  publisher: Publisher
  logger?: Logger
  rng?: Rng
  health?: HealthTracker
}

export class DealBot {
  readonly health: HealthTracker
  private readonly log: Logger
  private readonly running = new Set<Marketplace>()

  constructor(private readonly deps: BotDeps) {
    this.health = deps.health ?? new HealthTracker()
    this.log = deps.logger ?? consoleLogger
  }

  /** Runs one cycle for a source. Never throws: failures go to the health tracker and alerts. */
  async tick(source: DealSource, now: Date = new Date()): Promise<CycleResult | null> {
    const { config, niches, store, publisher } = this.deps
    const marketplace = source.marketplace
    // A slow cycle must not overlap with the next cron tick of the same source.
    if (this.running.has(marketplace)) {
      this.log.warn(`[scheduler] ${marketplace}: previous cycle still running, skipping`)
      return null
    }
    const weights = eligibleNiches(niches, marketplace)
    if (!Object.keys(weights).length) return null

    this.running.add(marketplace)
    try {
      const nicheKey = weightedPick(weights, this.deps.rng)
      const result = await runCycle({
        source,
        nicheKey,
        niche: niches[nicheKey],
        store,
        publisher,
        maxPerCycle: config.schedule[marketplace].maxPerCycle,
        minDiscountPct: config.minDiscountPct,
        keywordsPerCycle: config.keywordsPerCycle,
        month: monthIn(config.timeZone, now),
        communityUrl: config.communityUrl,
        consumables: config.consumables,
        rng: this.deps.rng,
        logger: this.log,
      })
      await this.report(marketplace, { deals: result.posted.length }, now)
      return result
    } catch (err) {
      this.log.error(`[scheduler] ${marketplace} cycle failed: ${errorMessage(err)}`)
      await this.report(marketplace, { error: errorMessage(err) }, now)
      return null
    } finally {
      this.running.delete(marketplace)
    }
  }

  private async report(marketplace: Marketplace, result: { deals: number } | { error: string }, now: Date): Promise<void> {
    const alert = this.health.record(marketplace, result, now.getTime())
    if (!alert) return
    this.log.warn(`[health] ${alert}`)
    try {
      await this.deps.publisher.alert?.(alert)
    } catch (err) {
      this.log.error(`[health] could not send alert: ${errorMessage(err)}`)
    }
  }

  /** Registers one cron job per enabled source. Returns a stop function. */
  start(): () => void {
    const { config } = this.deps
    const tasks = this.deps.sources
      .filter((s) => config.schedule[s.marketplace].enabled)
      .map((source) => {
        const every = config.schedule[source.marketplace].intervalMinutes
        const expr = every < 60 ? `*/${every} * * * *` : `0 */${Math.max(1, Math.round(every / 60))} * * *`
        this.log.info(`[scheduler] ${source.marketplace}: every ${every} min (${expr}), ${config.operatingHours.start}h–${config.operatingHours.end}h ${config.timeZone}`)
        return cron.schedule(
          expr,
          () => {
            if (!isWithinOperatingHours(config.operatingHours, config.timeZone)) return
            void this.tick(source)
          },
          { timezone: config.timeZone }
        )
      })
    return () => tasks.forEach((t) => t.stop())
  }
}
