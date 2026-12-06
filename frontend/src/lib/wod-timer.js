// DRIVEN: the WOD clock (views/WodTimer.jsx), pure. What a clock counts for each format, where it
// is a given number of milliseconds after the start, and which sounds fall between two moments.
//
//   For Time    counts up, to the time cap when there is one.
//   AMRAP       counts down from its length.
//   EMOM        a new round every `every` seconds (60 by default) for its length.
//   Tabata      work / rest × rounds, 20 s on, 10 s off, 8 times unless the coach set it otherwise.
//   Intervals   work / rest × rounds as written; On/Off the same.
//   Chipper     counts up, like For Time.
//   Other       a stopwatch.
//
// Every clock starts with a 10 second "get ready": milliseconds below zero. No final rest after the
// last round of Tabata or intervals: the clock stops when the work does. The time is always worked
// out from when the clock started, never counted tick by tick, so a phone that was asleep for a
// minute wakes up exactly where the clock is.

export const PREP_MS = 10000
export const CLOCK_FORMATS = ['fortime', 'amrap', 'emom', 'tabata', 'intervals', 'chipper', 'onoff', 'other']

const pos = (v, def) => (Number(v) > 0 ? Number(v) : def)

/**
 * The clock a WOD runs on: { format, mode: 'up' | 'down' | 'steps', cap?, total?, steps?, rounds? }.
 * Lengths are in seconds; `steps` is [{ k: 'work' | 'rest', len, round }].
 */
export function clockOf(w = {}) {
  const format = CLOCK_FORMATS.includes(w?.format) ? w.format : 'other'
  switch (format) {
    case 'fortime':
    case 'chipper': return { format, mode: 'up', cap: w.min > 0 ? Math.round(w.min * 60) : null }
    case 'amrap': return { format, mode: 'down', total: Math.round(pos(w.min, 12) * 60) }
    case 'emom': {
      const every = Math.round(pos(w.every, 60))
      const rounds = Math.max(1, w.min > 0 ? Math.floor((w.min * 60) / every) : 10)
      return { format, mode: 'steps', rounds, steps: Array.from({ length: rounds }, (_, i) => ({ k: 'work', len: every, round: i + 1 })) }
    }
    case 'tabata':
    case 'intervals':
    case 'onoff': {
      const tab = format === 'tabata'
      const work = Math.round(pos(w.work, tab ? 20 : 60))
      const rest = w.rest != null && Number(w.rest) >= 0 ? Math.round(Number(w.rest)) : tab ? 10 : 0
      const rounds = Math.round(pos(w.rounds, tab ? 8 : 5))
      const steps = []
      for (let i = 1; i <= rounds; i++) {
        steps.push({ k: 'work', len: work, round: i })
        if (rest > 0 && i < rounds) steps.push({ k: 'rest', len: rest, round: i })
      }
      return { format, mode: 'steps', rounds, steps }
    }
    default: return { format: 'other', mode: 'up', cap: null }
  }
}

/** How long the clock runs, in seconds; null for one that counts up without a cap. */
export function clockLength(c) {
  if (c.mode === 'up') return c.cap || null
  if (c.mode === 'down') return c.total
  return c.steps.reduce((a, s) => a + s.len, 0)
}

/**
 * Where the clock is `ms` after the start (below zero: getting ready).
 * { phase: 'prep' | 'work' | 'rest' | 'done', shown (the seconds on the big clock), round?,
 *   rounds?, progress (0 to 1 through the phase, or null), next? (the step after this one),
 *   capped? }
 */
export function clockAt(c, ms) {
  if (ms < 0) return { phase: 'prep', shown: Math.ceil(-ms / 1000), progress: 1 - -ms / PREP_MS }
  if (c.mode === 'up') {
    if (c.cap && ms >= c.cap * 1000) return { phase: 'done', shown: c.cap, progress: 1, capped: true }
    return { phase: 'work', shown: Math.floor(ms / 1000), progress: c.cap ? ms / (c.cap * 1000) : null }
  }
  if (c.mode === 'down') {
    const total = c.total * 1000
    if (ms >= total) return { phase: 'done', shown: 0, progress: 1 }
    return { phase: 'work', shown: Math.ceil((total - ms) / 1000), progress: ms / total }
  }
  let t0 = 0
  for (let i = 0; i < c.steps.length; i++) {
    const st = c.steps[i], end = t0 + st.len * 1000
    if (ms < end) {
      return { phase: st.k, shown: Math.ceil((end - ms) / 1000), round: st.round, rounds: c.rounds, step: i, progress: (ms - t0) / (st.len * 1000), next: c.steps[i + 1] || null }
    }
    t0 = end
  }
  return { phase: 'done', shown: 0, round: c.rounds, rounds: c.rounds, progress: 1 }
}

/**
 * The moments the clock makes a sound: 3, 2, 1 before the start and before every change, 'go'
 * when work starts, 'rest' when rest does, 'done' at the end (the cap, for a For Time). [{ at, cue }]
 */
export function cuesOf(c) {
  const out = []
  const countIn = (at, from) => { for (const s of [3, 2, 1]) if (at - s * 1000 > from) out.push({ at: at - s * 1000, cue: 'tick' }) }
  countIn(0, -PREP_MS - 1)
  out.push({ at: 0, cue: 'go' })
  const len = clockLength(c)
  if (c.mode === 'steps') {
    let t0 = 0
    c.steps.forEach((st, i) => {
      if (i > 0) { countIn(t0, t0 - c.steps[i - 1].len * 1000); out.push({ at: t0, cue: st.k === 'rest' ? 'rest' : 'go' }) }
      t0 += st.len * 1000
    })
    countIn(t0, t0 - c.steps[c.steps.length - 1].len * 1000)
    out.push({ at: t0, cue: 'done' })
  } else if (len) {
    countIn(len * 1000, 0)
    out.push({ at: len * 1000, cue: 'done' })
  }
  return out
}

/** The sounds between two moments of the clock: after `from`, up to and with `to`. */
export function cuesBetween(c, from, to) {
  return cuesOf(c).filter(x => x.at > from && x.at <= to).map(x => x.cue)
}

/**
 * Rounds completed when the clock stopped `ms` after the start: every round of an EMOM, Tabata or
 * intervals that was over, all of them once it ran out.
 */
export function roundsDone(c, ms) {
  if (c.mode !== 'steps') return 0
  const at = clockAt(c, ms)
  if (at.phase === 'done') return c.rounds
  if (at.phase === 'prep') return 0
  // A round is done when its work is: in a rest, the round it follows counts.
  return at.phase === 'rest' ? at.round : at.round - 1
}

/** What the clock hands to the result: { time } or { capped } (For Time), { rounds } or nothing. */
export function resultOfClock(c, ms, { rounds = 0, stopped = false } = {}) {
  if (c.mode === 'up') {
    if (c.cap && ms >= c.cap * 1000) return { capped: true }
    const sec = Math.max(1, Math.floor(ms / 1000))
    const m = Math.floor(sec / 60), s = sec % 60, h = Math.floor(m / 60)
    return { time: h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}` }
  }
  if (c.mode === 'down') return rounds > 0 ? { rounds: String(rounds) } : {}
  const done = stopped ? roundsDone(c, ms) : c.rounds
  return done > 0 ? { rounds: String(done) } : {}
}
