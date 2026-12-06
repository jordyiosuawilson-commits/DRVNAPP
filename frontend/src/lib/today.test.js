// DRIVEN Today view rules (lib/today.js): the block and week, the cards of a day, their chips and
// clock lines, the text at your level, and how much of the day is logged.
import { describe, it, expect } from 'vitest'
import { blockWeek, blockLine, pieceChip, strengthChip, pieceMeta, strengthMeta, levelsOf, dayLevels, levelText, linesOf, cardsOf, loggedOf, progressOf, sessionMinutes } from './today.js'

describe('blocks of four weeks', () => {
  it('counts blocks and weeks from the start, the fourth week a deload', () => {
    expect(blockWeek('2026-11-02', '2026-11-02')).toEqual({ block: 1, week: 1, deload: false })
    expect(blockWeek('2026-11-02', '2026-11-08')).toEqual({ block: 1, week: 1, deload: false })
    expect(blockWeek('2026-11-02', '2026-11-09')).toEqual({ block: 1, week: 2, deload: false })
    expect(blockWeek('2026-11-02', '2026-11-23')).toEqual({ block: 1, week: 4, deload: true })
    expect(blockWeek('2026-11-02', '2026-11-30')).toEqual({ block: 2, week: 1, deload: false })
    // Across the change to winter time and a year.
    expect(blockWeek('2026-03-23', '2027-01-04')).toEqual({ block: 11, week: 2, deload: false })
  })
  it('says nothing before the start or without one', () => {
    expect(blockWeek(null, '2026-11-02')).toBeNull()
    expect(blockWeek('2026-11-02', '2026-11-01')).toBeNull()
  })
  it('reads as a line', () => {
    expect(blockLine({ block: 2, week: 3, deload: false })).toBe('Block 2 · Week 3')
    expect(blockLine({ block: 2, week: 4, deload: true })).toBe('Block 2 · Week 4 · Deload')
    expect(blockLine(null)).toBe('')
  })
})

describe('the chip and the clock of a piece', () => {
  it('names the format, every minute or two', () => {
    expect(pieceChip({ format: 'amrap' })).toBe('AMRAP')
    expect(pieceChip({ format: 'emom' })).toBe('EMOM')
    expect(pieceChip({ format: 'emom', every: 120 })).toBe('E2MOM')
    expect(pieceChip({ format: 'emom', every: 90 })).toBe('Every 1:30')
    expect(pieceChip({ format: 'fortime' })).toBe('For Time')
    expect(pieceChip({ format: 'chipper' })).toBe('Chipper')
    expect(pieceChip({ format: 'onoff' })).toBe('On/Off')
    expect(strengthChip({ lifts: [] })).toBe('Sets × Reps')
    expect(strengthChip({ format: 'build' })).toBe('Build to heavy')
    expect(strengthChip({ format: 'emom', every: 120 })).toBe('E2MOM')
  })
  it('shows the cap, the length, work and rest, and the team', () => {
    expect(pieceMeta({ format: 'fortime', min: 12 })).toEqual(['Cap 12:00'])
    expect(pieceMeta({ format: 'chipper', min: 25, team: 2 })).toEqual(['Cap 25:00', 'In pairs'])
    expect(pieceMeta({ format: 'amrap', min: 16 })).toEqual(['16 min'])
    expect(pieceMeta({ format: 'emom', min: 20, every: 120 })).toEqual(['20 min', '10 rounds'])
    expect(pieceMeta({ format: 'tabata' })).toEqual(['20 s on', '10 s off', '× 8'])
    expect(pieceMeta({ format: 'onoff', work: 180, rest: 60, rounds: 4 })).toEqual(['3:00 on', '1:00 off', '× 4'])
    expect(pieceMeta({ format: 'intervals', work: 30, rest: 0, rounds: 10 })).toEqual(['30 s on', 'No rest', '× 10'])
    expect(pieceMeta({ format: 'other', team: 3 })).toEqual(['Teams of 3'])
    expect(strengthMeta({ format: 'build', min: 15, rest: 120 })).toEqual(['15 min', 'Rest 2:00'])
    expect(strengthMeta({ format: 'emom', min: 10, every: 120 })).toEqual(['10 min', '5 rounds'])
  })
})

describe('scaling', () => {
  const wod = { levels: { rx: '15 WB 9/6 kg, 12 T2B', int: '15 WB 6/4 kg, 12 hanging knee raises', sc: '10 WB 4 kg, 10 sit-ups' } }
  it('offers the levels the day is written at', () => {
    expect(levelsOf(wod)).toEqual(['rx', 'int', 'sc'])
    expect(levelsOf({})).toEqual(['rx'])
    expect(dayLevels({ skill: { levels: { rxplus: 'Ring MU', rx: 'C2B' } }, wod })).toEqual(['rxplus', 'rx', 'int', 'sc'])
    expect(dayLevels({ warmup: 'Jog' })).toEqual([])
  })
  it('shows your level, or the nearest one written and says so', () => {
    expect(levelText(wod, 'int')).toEqual({ text: wod.levels.int, level: 'int', fallback: false })
    expect(levelText({ levels: { rx: 'Fran' } }, 'sc')).toEqual({ text: 'Fran', level: 'rx', fallback: true })
    expect(levelText(wod, 'rxplus').level).toBe('rx')
    expect(levelText({ levels: { rx: 'a', sc: 'c' } }, 'int').level).toBe('sc')
  })
  it('keeps every line as written', () => {
    expect(linesOf(' 21-15-9\n\nThrusters 43/30 kg\r\nC2B  \n')).toEqual(['21-15-9', 'Thrusters 43/30 kg', 'C2B'])
    expect(linesOf(null)).toEqual([])
  })
})

describe('the cards of a day, and what is logged', () => {
  const day = {
    title: 'Heavy lower + engine', warmup: 'Row 500 m',
    strength: { lifts: [{ id: 'l1', name: 'Back squat', rows: [{ sets: 5, reps: 3, pct: 80 }] }, { id: 'l2', name: 'RDL', rows: [{ sets: 3, reps: 8 }] }] },
    skill: { format: 'emom', min: 10, levels: { rx: '5 strict pull-ups' } },
    wod: { format: 'amrap', min: 16, levels: { rx: '10 T2B' } },
    accessory: '3 × 12 GHD sit-ups',
  }
  it('stacks them in order, only those there are', () => {
    expect(cardsOf(day).map(c => c.key)).toEqual(['warmup', 'strength', 'skill', 'wod', 'acc'])
    expect(cardsOf({ wod: day.wod }).map(c => c.label)).toEqual(['Metcon'])
    expect(cardsOf({ recovery: { text: 'Zone 2 run 30-45 min' } })).toEqual([{ key: 'recovery', label: 'Recovery' }])
    expect(cardsOf({ recovery: {} })[0].label).toBe('Rest day')
    expect(cardsOf(null)).toEqual([])
  })
  it('counts a card when your result is in, strength when every lift has one', () => {
    const data = { lifts: { l1: [{ mine: true }], l2: [{ mine: false }] }, skill: [{ mine: true }], scores: [], done: { acc: { done: true }, day: null } }
    expect(loggedOf(day, data)).toEqual({ strength: false, skill: true, wod: false, acc: true })
    expect(progressOf(day, data)).toEqual({ done: 2, total: 4, complete: false })
    const all = { ...data, lifts: { l1: [{ mine: true }], l2: [{ mine: true }] }, scores: [{ mine: true }], done: { acc: {}, day: { rpe: 7 } } }
    expect(progressOf(day, all)).toEqual({ done: 4, total: 4, complete: true })
    expect(progressOf(day, null)).toEqual({ done: 0, total: 4, complete: false })
    expect(progressOf({ recovery: {} }, null)).toEqual({ done: 0, total: 0, complete: false })
  })
  it('guesses how long the session is', () => {
    expect(sessionMinutes(day)).toBe(12 + 15 + 10 + 16 + 10)
    expect(sessionMinutes({ wod: { format: 'tabata', work: 20, rest: 10, rounds: 8 } })).toBe(4)
    expect(sessionMinutes({ recovery: {} })).toBeNull()
  })
})
