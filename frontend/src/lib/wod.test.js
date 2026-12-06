// DRIVEN club programming, the WOD rules (lib/wod.js): formats, results typed and written, the
// leaderboard order, benchmark PRs, and the loads of a strength row.
import { describe, it, expect } from 'vitest'
import {
  mmss, parseTime, formatLine, scoreText, rankScores, isBest, rowLine, loadAt, liftSets, resultFrom,
  weekOf, addDays, editable, blankDay, defaultScoreFor,
} from './wod.js'

const s = (name, level, result, at = 0) => ({ who: { name }, level, result, at })

describe('time', () => {
  it('writes and reads minutes and seconds', () => {
    expect(mmss(290)).toBe('4:50')
    expect(mmss(59)).toBe('0:59')
    expect(mmss(3723)).toBe('1:02:03')
    expect(parseTime('4:50')).toBe(290)
    expect(parseTime('4.50')).toBe(290)
    expect(parseTime('1:02:03')).toBe(3723)
    expect(parseTime('290')).toBe(290)
    for (const bad of ['', '4:75', 'abc', '0:00', '1:2:3:4']) expect(parseTime(bad), bad).toBeNull()
  })
})

describe('how a WOD reads', () => {
  it('names the format and its clock', () => {
    expect(formatLine({ format: 'fortime', min: 12 })).toBe('For Time · 12 min cap')
    expect(formatLine({ format: 'fortime' })).toBe('For Time')
    expect(formatLine({ format: 'amrap', min: 15 })).toBe('AMRAP 15 min')
    expect(formatLine({ format: 'emom', min: 12 })).toBe('EMOM 12 min')
    expect(formatLine({ format: 'emom', min: 20, every: 120 })).toBe('Every 2:00 for 20 min')
    expect(formatLine({ format: 'tabata', work: 20, rest: 10, rounds: 8 })).toBe('Tabata 8 × 20 s on, 10 s off')
    expect(formatLine({ format: 'intervals', work: 180, rest: 60, rounds: 5 })).toBe('Intervals 5 × 3:00 on, 1:00 off')
  })
  it('says when it is done in pairs or teams', () => {
    expect(formatLine({ format: 'amrap', min: 20, team: 2 })).toBe('AMRAP 20 min · In pairs')
    expect(formatLine({ format: 'fortime', team: 3 })).toBe('For Time · Teams of 3')
  })
  it('suggests how a new WOD of a format is scored', () => {
    expect(['fortime', 'amrap', 'emom', 'tabata', 'other'].map(defaultScoreFor)).toEqual(['time', 'rounds', 'completed', 'reps', 'none'])
  })
})

describe('results', () => {
  it('reads the log sheet by score type', () => {
    expect(resultFrom('time', { time: '4:50' })).toEqual({ sec: 290 })
    expect(resultFrom('time', { time: 'soon' })).toBeNull()
    expect(resultFrom('time', { capped: true, reps: '81' })).toEqual({ capped: true, reps: 81 })
    expect(resultFrom('rounds', { rounds: '7', reps: '12' })).toEqual({ rounds: 7, reps: 12 })
    expect(resultFrom('rounds', { rounds: '', reps: '' })).toBeNull()
    expect(resultFrom('load', { kg: '102,5' })).toEqual({ kg: 102.5 })
    // The load of each set: the best is the result, a missed set is a 0, a set left empty is not one.
    expect(resultFrom('load', { sets: ['100', '102,5', '105', '0', ''] })).toEqual({ kg: 105, sets: [100, 102.5, 105, 0] })
    expect(resultFrom('load', { sets: ['', '0'] })).toBeNull()
    expect(resultFrom('reps', { reps: '0' })).toBeNull()
    expect(resultFrom('none', {})).toEqual({ done: true })
  })
  it('reads every other way a coach can ask for a result', () => {
    expect(resultFrom('completed', { rounds: '14' })).toEqual({ rounds: 14 })
    expect(resultFrom('completed', { rounds: '0' })).toBeNull()
    expect(resultFrom('cal', { cal: '63' })).toEqual({ cal: 63 })
    expect(resultFrom('dist', { m: '2150' })).toEqual({ m: 2150 })
    expect(resultFrom('dist', { m: '' })).toBeNull()
    expect(resultFrom('hold', { time: '1:35' })).toEqual({ sec: 95 })
    expect(resultFrom('points', { pts: '87,5' })).toEqual({ pts: 87.5 })
  })
  it('turns a weight into a percent of the athlete’s own 1RM, or takes the percent without one', () => {
    expect(resultFrom('pct', { kg: '105' }, { oneRM: 128 })).toEqual({ pct: 82, kg: 105 })
    expect(resultFrom('pct', { kg: '100' }, { oneRM: 120 })).toEqual({ pct: 83.3, kg: 100 })
    expect(resultFrom('pct', { pct: '85' })).toEqual({ pct: 85 })
    expect(resultFrom('pct', { kg: '105' })).toBeNull()
  })
  it('writes them out', () => {
    expect(scoreText({ sec: 290 }, 'time')).toBe('4:50')
    expect(scoreText({ capped: true, reps: 81 }, 'time')).toBe('Capped · 81 reps')
    expect(scoreText({ rounds: 7, reps: 12 }, 'rounds')).toBe('7 + 12')
    expect(scoreText({ rounds: 7, reps: 0 }, 'rounds')).toBe('7 rounds')
    expect(scoreText({ kg: 102.5 }, 'load')).toBe('102.5 kg')
    expect(scoreText({ reps: 40 }, 'reps')).toBe('40 reps')
    expect(scoreText({ done: true }, 'none')).toBe('Done')
    expect(scoreText({ rounds: 1, reps: 0 }, 'rounds')).toBe('1 round')
    expect(scoreText({ rounds: 14 }, 'completed')).toBe('14 rounds')
    expect(scoreText({ reps: 1 }, 'reps')).toBe('1 rep')
    expect(scoreText({ pct: 82, kg: 105 }, 'pct')).toBe('82% · 105 kg')
    expect(scoreText({ pct: 85 }, 'pct')).toBe('85%')
    expect(scoreText({ cal: 63 }, 'cal')).toBe('63 cal')
    expect(scoreText({ m: 2150 }, 'dist')).toBe('2150 m')
    expect(scoreText({ sec: 95 }, 'hold')).toBe('1:35')
    expect(scoreText({ pts: 87.5 }, 'points')).toBe('87.5 pts')
  })
})

describe('the leaderboard', () => {
  it('puts every Rx+ above every Rx, above Int and Sc, then the fastest, then the capped by reps', () => {
    const order = rankScores([
      s('Sc fast', 'sc', { sec: 200 }),
      s('Rx capped 90', 'rx', { capped: true, reps: 90 }),
      s('Rx slow', 'rx', { sec: 540 }),
      s('Rx fast', 'rx', { sec: 300 }),
      s('Rx capped 60', 'rx', { capped: true, reps: 60 }),
      s('Rx+ slow', 'rxplus', { sec: 590 }),
      s('Int', 'int', { sec: 250 }),
    ], 'time')
    expect(order.map(x => x.who.name)).toEqual(['Rx+ slow', 'Rx fast', 'Rx slow', 'Rx capped 90', 'Rx capped 60', 'Int', 'Sc fast'])
    expect(order.map(x => x.rank)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
  it('ranks rounds, load and reps by the most, and ties share a place', () => {
    const r = rankScores([s('A', 'rx', { rounds: 7, reps: 12 }), s('B', 'rx', { rounds: 8, reps: 0 }), s('C', 'rx', { rounds: 7, reps: 12 })], 'rounds')
    expect(r.map(x => [x.who.name, x.rank])).toEqual([['B', 1], ['A', 2], ['C', 2]])
    expect(rankScores([s('A', 'rx', { kg: 100 }), s('B', 'rx', { kg: 110 })], 'load').map(x => x.who.name)).toEqual(['B', 'A'])
    expect(rankScores([s('A', 'rx', { reps: 100 }), s('B', 'rx', { reps: 120 })], 'reps').map(x => x.who.name)).toEqual(['B', 'A'])
  })
  it('ranks a hold by the longest, and the rest of the types by the most', () => {
    const order = (type, a, b) => rankScores([s('A', 'rx', a), s('B', 'rx', b)], type).map(x => x.who.name).join('')
    expect(order('hold', { sec: 60 }, { sec: 95 })).toBe('BA')
    expect(order('completed', { rounds: 9 }, { rounds: 12 })).toBe('BA')
    expect(order('pct', { pct: 90 }, { pct: 82 })).toBe('AB')
    expect(order('cal', { cal: 50 }, { cal: 63 })).toBe('BA')
    expect(order('dist', { m: 2200 }, { m: 2150 })).toBe('AB')
    expect(order('points', { pts: 70 }, { pts: 87.5 })).toBe('BA')
    // A lift has no level: only the weight counts.
    expect(rankScores([{ who: { name: 'A' }, result: { kg: 100 } }, { who: { name: 'B' }, result: { kg: 140 } }], 'load').map(x => [x.who.name, x.rank])).toEqual([['B', 1], ['A', 2]])
  })
  it('lists who did an unscored WOD, first in first', () => {
    const r = rankScores([s('Late', 'rx', { done: true }, 20), s('Early', 'sc', { done: true }, 10), s('Mid', 'rx', { done: true }, 15)], 'none')
    expect(r.map(x => x.who.name)).toEqual(['Mid', 'Late', 'Early'])
  })
  it('calls a benchmark PR only when it beats every earlier try', () => {
    const before = [{ level: 'rx', result: { sec: 320 } }, { level: 'sc', result: { sec: 200 } }]
    expect(isBest({ level: 'rx', result: { sec: 300 } }, before, 'time')).toBe(true)
    expect(isBest({ level: 'rx', result: { sec: 330 } }, before, 'time')).toBe(false)
    expect(isBest({ level: 'int', result: { sec: 100 } }, before, 'time')).toBe(false)
    expect(isBest({ level: 'rx', result: { sec: 300 } }, [], 'time')).toBe(false)
  })
})

describe('strength at a percentage of your 1RM', () => {
  it('writes a row and works out its load to the plates', () => {
    expect(rowLine({ sets: 5, reps: 3, pct: 80 })).toBe('5 × 3 @ 80%')
    expect(rowLine({ sets: 3, reps: 5 })).toBe('3 × 5')
    expect(loadAt(80, 127)).toBe(102.5)
    expect(loadAt(72.5, 100, 1)).toBe(73)
    expect(loadAt(80, null)).toBeNull()
    expect(loadAt(null, 100)).toBeNull()
  })
  it('turns a lift into the sets of a workout', () => {
    const lift = { ex: '0043', rows: [{ sets: 2, reps: 3, pct: 80 }, { sets: 1, reps: 1, pct: 90 }] }
    expect(liftSets(lift, 120)).toEqual([{ w: 95, r: 3 }, { w: 95, r: 3 }, { w: 107.5, r: 1 }])
    expect(liftSets(lift, null)).toEqual([{ w: 0, r: 3 }, { w: 0, r: 3 }, { w: 0, r: 1 }])
  })
})

describe('days', () => {
  it('finds the week around a day, from Monday or Sunday', () => {
    expect(weekOf('2026-12-05')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
    expect(weekOf('2026-12-05', 0)[0]).toBe('2026-11-29')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('fills a stored day out for the editor without touching it', () => {
    const day = { warmup: 'Jog', wod: { format: 'amrap', score: 'rounds', min: 15, levels: { rx: 'Burpees' } } }
    const e = editable(day)
    expect(e.wod.levels).toEqual({ rxplus: '', rx: 'Burpees', int: '', sc: '' })
    expect(e.strength.lifts).toEqual([])
    expect(e.published).toBe(true)
    expect(editable({ strength: { lifts: [{ id: 'lsq', ex: '0043', rows: [] }, { ex: '0025', rows: [] }] } }).strength.lifts.map(l => l.id)).toEqual(['lsq', expect.stringMatching(/^l[0-9a-f]{8}$/)])
    expect(day.wod.levels).toEqual({ rx: 'Burpees' })
    expect(editable(null)).toEqual(blankDay())
    // Gymnastics as its own piece, the strength format, and a recovery day as a switch with its line.
    const g = editable({ skill: { format: 'emom', every: 120, levels: { rx: 'C2B' } }, strength: { format: 'build', min: 15, lifts: [] }, recovery: { text: 'Zone 2' } })
    expect(g.skill).toMatchObject({ format: 'emom', every: 120, levels: { rxplus: '', rx: 'C2B', int: '', sc: '' } })
    expect(g.strength).toMatchObject({ format: 'build', min: 15, rest: null })
    expect(g.recovery).toEqual({ on: true, text: 'Zone 2' })
    expect(editable({ recovery: {} }).recovery).toEqual({ on: true, text: '' })
    expect(editable({ warmup: 'Jog' }).recovery).toEqual({ on: false, text: '' })
  })
})
