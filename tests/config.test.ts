import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ConfigError, loadConfig, parseNicheFile } from '../src/config.js'

describe('loadConfig', () => {
  it('has sensible defaults and no sources without credentials', () => {
    const c = loadConfig({})
    expect(c.timeZone).toBe('America/Sao_Paulo')
    expect(c.operatingHours).toEqual({ start: 7, end: 23 })
    expect(c.shopee).toBeUndefined()
    expect(c.schedule.shopee.enabled).toBe(false)
  })

  it('enables a source when its credentials are present, unless explicitly disabled', () => {
    const env = { SHOPEE_APP_ID: 'a', SHOPEE_SECRET: 'b' }
    expect(loadConfig(env).schedule.shopee.enabled).toBe(true)
    expect(loadConfig({ ...env, SHOPEE_ENABLED: 'false' }).schedule.shopee.enabled).toBe(false)
  })

  it('requires all three Amazon variables', () => {
    expect(loadConfig({ AMAZON_CREDENTIAL_ID: 'a', AMAZON_CREDENTIAL_SECRET: 'b' }).amazon).toBeUndefined()
  })

  it('parses comma-separated lists', () => {
    expect(loadConfig({ CONSUMABLE_TERMS: ' pilhas, ,lampadas ' }).consumables).toEqual(['pilhas', 'lampadas'])
  })

  it.each([
    [{ SHOPEE_MAX_PER_CYCLE: 'abc', SHOPEE_APP_ID: 'a', SHOPEE_SECRET: 'b' }, 'SHOPEE_MAX_PER_CYCLE'],
    [{ MIN_DISCOUNT_PERCENT: '150' }, 'MIN_DISCOUNT_PERCENT'],
    [{ OPERATING_HOURS_START: '22', OPERATING_HOURS_END: '8' }, 'OPERATING_HOURS_END'],
    [{ TIMEZONE: 'Mars/Olympus' }, 'TIMEZONE'],
  ])('rejects invalid values with a readable message (%o)', (env, key) => {
    expect(() => loadConfig(env)).toThrow(ConfigError)
    expect(() => loadConfig(env)).toThrow(key)
  })
})

describe('parseNicheFile', () => {
  it('accepts the example file shipped with the repo', () => {
    const niches = parseNicheFile(readFileSync('keywords.example.json', 'utf8'))
    expect(Object.keys(niches).length).toBeGreaterThan(0)
  })

  it.each([
    ['not json', 'invalid JSON'],
    ['{}', '"niches"'],
    ['{"niches":{}}', 'no niches'],
    ['{"niches":{"a":{"emoji":"x","keywords":[]}}}', 'keywords'],
    ['{"niches":{"a":{"keywords":["k"]}}}', 'emoji'],
    ['{"niches":{"a":{"emoji":"x","keywords":["k"],"weight":-1}}}', 'weight'],
    ['{"niches":{"a":{"emoji":"x","keywords":["k"],"seasonal":[{"months":[13]}]}}}', 'seasonal'],
  ])('rejects %s', (raw, message) => {
    expect(() => parseNicheFile(raw)).toThrow(message)
  })
})
