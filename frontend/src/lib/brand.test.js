// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FEATURES, featureOn } from './brand.js'
import { visibleStatsLinks } from './page-layout.js'
import { reminderKeys } from '../components/CheckinReminder.jsx'

const S = { modules: {}, measurementEnabled: null, customMeasurements: [] }

describe('DRIVEN features', () => {
  afterEach(() => { FEATURES.measurements = true })

  it('ships with body measurements off', () => {
    // test-setup.js switched it on for the suite, so read the file's own default.
    const src = readFileSync(resolve(process.cwd(), 'src/lib/brand.js'), 'utf8')
    expect(src).toMatch(/^\s*measurements: false,$/m)
    expect(FEATURES.measurements).toBe(true) // the suite's override
  })

  it('drops measurements from the Stats links and the reminders when off', () => {
    FEATURES.measurements = false
    expect(featureOn('measurements')).toBe(false)
    expect(visibleStatsLinks(S).map(l => l.id)).not.toContain('measurements')
    expect(visibleStatsLinks(S).map(l => l.id)).toContain('photos')
    const keys = reminderKeys(S)
    expect(keys).toContain('weight')
    expect(keys).toContain('photos')
    expect(keys.some(k => k !== 'weight' && k !== 'photos')).toBe(false)
  })

  it('keeps them when on', () => {
    FEATURES.measurements = true
    expect(visibleStatsLinks(S).map(l => l.id)).toContain('measurements')
    expect(reminderKeys(S).length).toBeGreaterThan(2)
  })
})
