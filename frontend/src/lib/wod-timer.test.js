// DRIVEN: the WOD clock rules (lib/wod-timer.js): each format's clock, where it is at a moment,
// the sounds it makes, and what it hands to the result.
import { describe, it, expect } from 'vitest'
import { clockOf, clockAt, clockLength, cuesOf, cuesBetween, roundsDone, resultOfClock, PREP_MS } from './wod-timer.js'

describe('the clock of each format', () => {
  it('counts a For Time up, to its cap', () => {
    const c = clockOf({ format: 'fortime', min: 12 })
    expect(c).toEqual({ format: 'fortime', mode: 'up', cap: 720 })
    expect(clockAt(c, 0)).toMatchObject({ phase: 'work', shown: 0 })
    expect(clockAt(c, 61999)).toMatchObject({ phase: 'work', shown: 61 })
    expect(clockAt(c, 360000).progress).toBe(0.5)
    expect(clockAt(c, 720000)).toMatchObject({ phase: 'done', shown: 720, capped: true })
    expect(clockOf({ format: 'fortime' }).cap).toBeNull()
    expect(clockAt(clockOf({ format: 'fortime' }), 3600000)).toMatchObject({ phase: 'work', shown: 3600, progress: null })
  })
  it('counts an AMRAP down', () => {
    const c = clockOf({ format: 'amrap', min: 15 })
    expect(clockAt(c, 0)).toMatchObject({ phase: 'work', shown: 900 })
    expect(clockAt(c, 1)).toMatchObject({ shown: 900 })
    expect(clockAt(c, 1000)).toMatchObject({ shown: 899 })
    expect(clockAt(c, 899500)).toMatchObject({ phase: 'work', shown: 1 })
    expect(clockAt(c, 900000)).toMatchObject({ phase: 'done', shown: 0 })
    expect(clockOf({ format: 'amrap' }).total).toBe(720)
  })
  it('starts a new EMOM round every interval', () => {
    const c = clockOf({ format: 'emom', min: 12, every: 120 })
    expect(c.rounds).toBe(6)
    expect(clockLength(c)).toBe(720)
    expect(clockAt(c, 0)).toMatchObject({ phase: 'work', round: 1, rounds: 6, shown: 120 })
    expect(clockAt(c, 125000)).toMatchObject({ phase: 'work', round: 2, shown: 115 })
    expect(clockAt(c, 720000)).toMatchObject({ phase: 'done', round: 6 })
    expect(clockOf({ format: 'emom', min: 10 }).rounds).toBe(10)
    expect(clockOf({ format: 'emom' }).steps[0].len).toBe(60)
  })
  it('runs Tabata 20 on, 10 off, 8 times, with no rest after the last round', () => {
    const c = clockOf({ format: 'tabata' })
    expect(c.steps.map(s => s.k + s.len).join(' ')).toBe('work20 rest10 work20 rest10 work20 rest10 work20 rest10 work20 rest10 work20 rest10 work20 rest10 work20')
    expect(clockLength(c)).toBe(230)
    expect(clockAt(c, 21000)).toMatchObject({ phase: 'rest', round: 1, shown: 9, next: { k: 'work', len: 20, round: 2 } })
    expect(clockAt(c, 30000)).toMatchObject({ phase: 'work', round: 2, shown: 20 })
    expect(clockAt(c, 230000).phase).toBe('done')
  })
  it('runs intervals as written, and a zero rest as none', () => {
    const c = clockOf({ format: 'intervals', work: 180, rest: 60, rounds: 5 })
    expect(clockLength(c)).toBe(5 * 180 + 4 * 60)
    expect(clockOf({ format: 'intervals', work: 30, rest: 0, rounds: 4 }).steps).toHaveLength(4)
  })
  it('is a stopwatch for anything else', () => {
    expect(clockOf({ format: 'other' })).toEqual({ format: 'other', mode: 'up', cap: null })
    expect(clockOf(undefined).mode).toBe('up')
  })
  it('gets you ready for ten seconds first', () => {
    const c = clockOf({ format: 'amrap', min: 10 })
    expect(clockAt(c, -PREP_MS)).toMatchObject({ phase: 'prep', shown: 10, progress: 0 })
    expect(clockAt(c, -2500)).toMatchObject({ phase: 'prep', shown: 3 })
    expect(clockAt(c, -1)).toMatchObject({ phase: 'prep', shown: 1 })
  })
})

describe('the sounds', () => {
  it('counts 3, 2, 1 into the start and the cap, then says go and done', () => {
    const c = clockOf({ format: 'fortime', min: 1 })
    expect(cuesOf(c)).toEqual([
      { at: -3000, cue: 'tick' }, { at: -2000, cue: 'tick' }, { at: -1000, cue: 'tick' }, { at: 0, cue: 'go' },
      { at: 57000, cue: 'tick' }, { at: 58000, cue: 'tick' }, { at: 59000, cue: 'tick' }, { at: 60000, cue: 'done' },
    ])
    expect(cuesOf(clockOf({ format: 'other' })).map(x => x.cue)).toEqual(['tick', 'tick', 'tick', 'go'])
  })
  it('says go at every EMOM round and rest at every Tabata rest', () => {
    const emom = clockOf({ format: 'emom', min: 3 })
    expect(cuesOf(emom).filter(x => x.cue !== 'tick')).toEqual([{ at: 0, cue: 'go' }, { at: 60000, cue: 'go' }, { at: 120000, cue: 'go' }, { at: 180000, cue: 'done' }])
    const tab = clockOf({ format: 'tabata', rounds: 2 })
    expect(cuesOf(tab).map(x => `${x.at / 1000}${x.cue[0]}`).join(' ')).toBe('-3t -2t -1t 0g 17t 18t 19t 20r 27t 28t 29t 30g 47t 48t 49t 50d')
  })
  it('hears only what falls between two looks at the clock', () => {
    const c = clockOf({ format: 'tabata' })
    expect(cuesBetween(c, 19500, 20100)).toEqual(['rest'])
    expect(cuesBetween(c, 20100, 20300)).toEqual([])
    expect(cuesBetween(c, -3100, -2900)).toEqual(['tick'])
    // A phone that slept through rounds hears everything it missed; the screen plays only the last.
    expect(cuesBetween(c, 0, 61000)).toContain('go')
  })
  it('does not count in to a step shorter than the count', () => {
    const c = clockOf({ format: 'intervals', work: 10, rest: 2, rounds: 2 })
    const restCues = cuesOf(c).filter(x => x.at > 10000 && x.at < 12000)
    expect(restCues.map(x => x.cue)).toEqual(['tick'])
  })
})

describe('what the clock hands to the result', () => {
  it('gives a For Time its time, or capped at the cap', () => {
    const c = clockOf({ format: 'fortime', min: 12 })
    expect(resultOfClock(c, 462400)).toEqual({ time: '7:42' })
    expect(resultOfClock(c, 720000)).toEqual({ capped: true })
    expect(resultOfClock(clockOf({ format: 'other' }), 3723000)).toEqual({ time: '1:02:03' })
  })
  it('gives an AMRAP the rounds counted on the screen', () => {
    const c = clockOf({ format: 'amrap', min: 15 })
    expect(resultOfClock(c, 900000, { rounds: 9 })).toEqual({ rounds: '9' })
    expect(resultOfClock(c, 900000)).toEqual({})
  })
  it('gives an EMOM or intervals the rounds completed, all of them when it ran out', () => {
    const c = clockOf({ format: 'emom', min: 20 })
    expect(resultOfClock(c, 1200000)).toEqual({ rounds: '20' })
    expect(roundsDone(c, 845000)).toBe(14)
    expect(resultOfClock(c, 845000, { stopped: true })).toEqual({ rounds: '14' })
    const tab = clockOf({ format: 'tabata' })
    expect(roundsDone(tab, 25000)).toBe(1)
    expect(roundsDone(tab, -5000)).toBe(0)
    expect(resultOfClock(tab, 5000, { stopped: true })).toEqual({})
  })
})
