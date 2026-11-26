import { describe, expect, it } from 'vitest'
import { EMPTY_THRESHOLD, ERROR_THRESHOLD, HealthTracker, RE_ALERT_MS } from '../../src/domain/health.js'
import { shuffle, weightedPick } from '../../src/domain/random.js'

describe('HealthTracker', () => {
  it('alerts after consecutive empty cycles, once', () => {
    const h = new HealthTracker()
    const alerts = Array.from({ length: EMPTY_THRESHOLD + 2 }, (_, i) => h.record('shopee', { deals: 0 }, i))
    expect(alerts.filter(Boolean)).toHaveLength(1)
    expect(alerts[EMPTY_THRESHOLD - 1]).toContain('no deals')
  })

  it('alerts after consecutive errors with the last error message', () => {
    const h = new HealthTracker()
    h.record('amazon', { error: 'timeout' }, 0)
    const alert = h.record('amazon', { error: '401 Unauthorized' }, 1)
    expect(ERROR_THRESHOLD).toBe(2)
    expect(alert).toContain('401 Unauthorized')
  })

  it('re-alerts after the throttle window', () => {
    const h = new HealthTracker()
    h.record('amazon', { error: 'x' }, 0)
    expect(h.record('amazon', { error: 'x' }, 1)).not.toBeNull()
    expect(h.record('amazon', { error: 'x' }, 2)).toBeNull()
    expect(h.record('amazon', { error: 'x' }, RE_ALERT_MS + 10)).not.toBeNull()
  })

  it('re-arms the alert after a recovery', () => {
    const h = new HealthTracker()
    for (let i = 0; i < EMPTY_THRESHOLD; i++) h.record('s', { deals: 0 }, i)
    h.record('s', { deals: 2 }, 10)
    expect(h.snapshot('s')).toMatchObject({ consecutiveEmpty: 0, lastAlertAt: null, lastDealAt: 10 })
    let alert: string | null = null
    for (let i = 0; i < EMPTY_THRESHOLD; i++) alert = h.record('s', { deals: 0 }, 20 + i)
    expect(alert).not.toBeNull()
  })

  it('a success resets the error streak', () => {
    const h = new HealthTracker()
    h.record('s', { error: 'x' }, 0)
    h.record('s', { deals: 1 }, 1)
    expect(h.record('s', { error: 'x' }, 2)).toBeNull()
  })
})

describe('random helpers', () => {
  it('shuffle keeps all items and does not mutate the input', () => {
    const input = [1, 2, 3, 4, 5]
    const out = shuffle(input)
    expect([...out].sort()).toEqual(input)
    expect(input).toEqual([1, 2, 3, 4, 5])
  })

  it('weightedPick respects the weights', () => {
    const weights = { a: 1, b: 3 }
    expect(weightedPick(weights, () => 0)).toBe('a')
    expect(weightedPick(weights, () => 0.3)).toBe('b')
    expect(weightedPick(weights, () => 0.999)).toBe('b')
  })

  it('weightedPick never picks a zero weight and fails when nothing is pickable', () => {
    expect(weightedPick({ a: 0, b: 1 }, () => 0)).toBe('b')
    expect(() => weightedPick({ a: 0 })).toThrow()
  })
})
