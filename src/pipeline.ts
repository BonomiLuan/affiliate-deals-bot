// One cycle = one niche on one marketplace:
//
//   search → safety filter → relevance → curation → price/discount floors
//          → dedupe (URL, exact title, similar title) → score → publish top N → remember
//
// Every step is a pure function from src/domain except search, dedupe memory and
// publishing, which go through the ports. That is what makes the cycle testable
// end to end with fakes.

import { isBlockedTitle } from './domain/contentFilter.js'
import { isCuratedOut } from './domain/curation.js'
import { formatDealMessage, parseBrlPrice } from './domain/format.js'
import { isRelevant, resolveKeywords, resolveSchema } from './domain/relevance.js'
import { shuffle, type Rng } from './domain/random.js'
import { curatedScore } from './domain/score.js'
import { isSameProduct, variantFreeTitle } from './domain/similarity.js'
import type { Deal, Niche } from './domain/types.js'
import type { DealSource, Logger, Publisher, SeenStore } from './ports.js'
import { consoleLogger } from './ports.js'

export type CycleOptions = {
  source: DealSource
  nicheKey: string
  niche: Niche
  store: SeenStore
  publisher: Publisher
  maxPerCycle: number
  /** Deals with a known discount below this are dropped. */
  minDiscountPct: number
  /** How many keywords to query per cycle (rotated randomly) — saves API quota. */
  keywordsPerCycle: number
  month: number
  communityUrl?: string
  consumables?: string[]
  urlTtlSeconds?: number
  titleTtlSeconds?: number
  recentTitlesWindow?: number
  rng?: Rng
  logger?: Logger
}

export type RejectReason = 'blocked' | 'irrelevant' | 'curated' | 'price' | 'discount' | 'seen-url' | 'seen-title' | 'similar'

export type CycleResult = {
  fetched: number
  rejected: Record<RejectReason, number>
  posted: Deal[]
}

const DAY = 24 * 60 * 60

/** Pure filtering step, exported for tests: drops what should never be posted. */
export function filterCandidates(
  deals: Deal[],
  niche: Niche,
  opts: { month: number; minDiscountPct: number; consumables?: string[] },
  rejected: Record<RejectReason, number>
): Deal[] {
  const out: Deal[] = []
  for (const deal of deals) {
    const schema = resolveSchema(niche, deal.marketplace, opts.month)
    let reason: RejectReason | null = null
    if (isBlockedTitle(deal.title)) reason = 'blocked'
    else if (!isRelevant(deal.title, schema)) reason = 'irrelevant'
    else if (isCuratedOut(deal.title, { consumables: opts.consumables })) reason = 'curated'
    else if (niche.minPrice !== undefined && (parseBrlPrice(deal.price) ?? 0) < niche.minPrice) reason = 'price'
    else if (deal.discountPct !== undefined && deal.discountPct < opts.minDiscountPct) reason = 'discount'
    if (reason) rejected[reason]++
    else out.push(deal)
  }
  return out
}

export function rankDeals(deals: Deal[]): Deal[] {
  const score = (d: Deal) => curatedScore(d.discountPct ?? 0, d.sales, d.shopTier)
  return [...deals].sort((a, b) => score(b) - score(a))
}

export async function runCycle(opts: CycleOptions): Promise<CycleResult> {
  const log = opts.logger ?? consoleLogger
  const rng = opts.rng ?? Math.random
  const urlTtl = opts.urlTtlSeconds ?? 7 * DAY
  const titleTtl = opts.titleTtlSeconds ?? 3 * DAY
  const recentWindow = opts.recentTitlesWindow ?? 50
  const rejected: Record<RejectReason, number> = {
    blocked: 0, irrelevant: 0, curated: 0, price: 0, discount: 0, 'seen-url': 0, 'seen-title': 0, similar: 0,
  }

  const keywords = shuffle(resolveKeywords(opts.niche, opts.source.marketplace, opts.month), rng).slice(
    0,
    Math.max(1, opts.keywordsPerCycle)
  )
  // Errors from search propagate: the scheduler records them in the health tracker.
  const fetched = await opts.source.search(keywords)

  const candidates = rankDeals(filterCandidates(fetched, opts.niche, opts, rejected))
  const recent = await opts.store.recentTitles(recentWindow)
  const posted: Deal[] = []

  for (const deal of candidates) {
    if (posted.length >= opts.maxPerCycle) break
    if (await opts.store.hasUrl(deal.buyUrl)) { rejected['seen-url']++; continue }
    const titleKey = variantFreeTitle(deal.title)
    if (await opts.store.hasTitle(titleKey)) { rejected['seen-title']++; continue }
    const already = [...recent, ...posted.map((p) => p.title)]
    if (already.some((t) => isSameProduct(t, deal.title))) { rejected.similar++; continue }

    const message = formatDealMessage(deal, { emoji: opts.niche.emoji, communityUrl: opts.communityUrl, random: rng })
    try {
      await opts.publisher.publish(deal, message)
    } catch (err) {
      // Not marked as seen: it may be posted in a later cycle.
      log.error(`[pipeline] publish failed for "${deal.title.slice(0, 60)}": ${errorMessage(err)}`)
      continue
    }
    await opts.store.markUrl(deal.buyUrl, urlTtl)
    await opts.store.markTitle(titleKey, titleTtl)
    await opts.store.pushRecentTitle(deal.title, recentWindow)
    posted.push(deal)
  }

  log.info(
    `[pipeline] ${opts.source.marketplace}/${opts.nicheKey}: fetched ${fetched.length}, ` +
      `posted ${posted.length}, rejected ${JSON.stringify(rejected)}`
  )
  return { fetched: fetched.length, rejected, posted }
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
