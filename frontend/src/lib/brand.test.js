// @vitest-environment happy-dom
import { describe, it, expect, afterEach } from 'vitest'
import { FEATURES, featureOn, DRIVEN_CHOICES } from './brand.js'
import { visibleStatsLinks } from './page-layout.js'
import { reminderKeys } from '../components/CheckinReminder.jsx'

const S = { modules: {}, measurementEnabled: null, customMeasurements: [] }

describe('DRIVEN features', () => {
  afterEach(() => { FEATURES.measurements = true })

  it('DRIVEN drops body measurements and asks the coach check-in', () => {
    expect(DRIVEN_CHOICES).toEqual({ measurements: false, coachCheckin: true })
    // The suite itself runs with openGym's answers (test-setup.js).
    expect(FEATURES).toEqual({ measurements: true, coachCheckin: false })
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
