// Lightweight health tracking per deal source.
//
// Goal: notice when a source "dies silently" — stops finding deals or starts failing —
// without anyone reading logs. State is in memory: alerts are about degradation that is
// happening now, not long-term history, so resetting on restart is fine.

export const EMPTY_THRESHOLD = 3 // consecutive empty cycles before alerting
export const ERROR_THRESHOLD = 2 // consecutive failures before alerting
export const RE_ALERT_MS = 6 * 60 * 60 * 1000 // do not re-alert the same source before this

export type SourceHealth = {
  lastRunAt: number | null
  lastDealAt: number | null
  consecutiveEmpty: number
  consecutiveError: number
  lastError: string | null
  lastAlertAt: number | null
}

export type RunResult = { deals: number } | { error: string }

export class HealthTracker {
  private readonly state = new Map<string, SourceHealth>()

  private get(source: string): SourceHealth {
    let h = this.state.get(source)
    if (!h) {
      h = { lastRunAt: null, lastDealAt: null, consecutiveEmpty: 0, consecutiveError: 0, lastError: null, lastAlertAt: null }
      this.state.set(source, h)
    }
    return h
  }

  private canAlert(h: SourceHealth, now: number): boolean {
    return h.lastAlertAt === null || now - h.lastAlertAt > RE_ALERT_MS
  }

  /** Records one cycle. Returns an alert text when the source crosses a threshold, otherwise null. */
  record(source: string, result: RunResult, now: number = Date.now()): string | null {
    const h = this.get(source)
    h.lastRunAt = now

    if ('error' in result) {
      h.consecutiveError += 1
      h.consecutiveEmpty = 0
      h.lastError = result.error
      if (h.consecutiveError >= ERROR_THRESHOLD && this.canAlert(h, now)) {
        h.lastAlertAt = now
        return `🛑 Source "${source}" failed ${h.consecutiveError}x in a row.\nLast error: ${result.error}`
      }
      return null
    }

    h.consecutiveError = 0
    h.lastError = null
    if (result.deals > 0) {
      h.lastDealAt = now
      h.consecutiveEmpty = 0
      h.lastAlertAt = null // recovered: re-arm the alert for the next degradation
      return null
    }

    h.consecutiveEmpty += 1
    if (h.consecutiveEmpty >= EMPTY_THRESHOLD && this.canAlert(h, now)) {
      h.lastAlertAt = now
      return `⚠️ Source "${source}" found no deals for ${h.consecutiveEmpty} cycles in a row.`
    }
    return null
  }

  snapshot(source: string): SourceHealth | undefined {
    const h = this.state.get(source)
    return h ? { ...h } : undefined
  }
}
