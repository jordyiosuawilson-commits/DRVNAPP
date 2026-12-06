// DRIVEN club programming (api/club.js, views/Club.jsx): the rules of a WOD, pure. How a format
// reads, how a result is typed in and written out, how the leaderboard ranks it, and the loads a
// strength row asks of you from your own best estimated 1RM.
//
// Ranking: the scaling level first (every Rx+ above every Rx, above Int, above Sc), then the
// score. For Time: the fastest first, then everyone the cap stopped, by reps done. AMRAP: rounds,
// then reps. A longest time (a hold): the longest. Everything else (reps, rounds completed, weight,
// percent of 1RM, calories, metres, points): the most. A WOD that is not scored lists who did it,
// first in first. A lift's results have no level, so only the score counts.
import { t, tn } from './i18n.js'

export const LEVELS = ['rxplus', 'rx', 'int', 'sc']
export const LEVEL_LABEL = { rxplus: 'Rx+', rx: 'Rx', int: 'Int', sc: 'Sc' }
export const FORMATS = ['fortime', 'amrap', 'emom', 'tabata', 'intervals', 'chipper', 'onoff', 'other']
/** How strength is done (api/club.js STRENGTH_FORMATS). */
export const STRENGTH_FORMATS = ['sets', 'build', 'emom']
/** How a result is given, the coach's choice (api/club.js SCORE_TYPES, the same list). */
export const SCORE_TYPES = ['time', 'rounds', 'reps', 'completed', 'load', 'pct', 'cal', 'dist', 'hold', 'points', 'none']
/** What a strength lift can be scored by ('none' is not scoring it). */
export const LIFT_SCORES = ['none', 'load', 'pct', 'reps']
export const TEAM_MAX = 6

export const formatLabel = f => ({
  fortime: t('For Time'), amrap: 'AMRAP', emom: 'EMOM', tabata: 'Tabata', intervals: t('Intervals'), chipper: t('Chipper'), onoff: t('On/Off'), other: t('Workout'),
}[f] || t('Workout'))

export const strengthFormatLabel = f => ({ build: t('Build to heavy'), emom: 'EMOM' }[f] || t('Sets × Reps'))

export const scoreTypeLabel = s => ({
  time: t('Time (fastest wins)'), rounds: t('Rounds + reps'), reps: t('Total reps'), completed: t('Rounds or minutes completed'),
  load: t('Weight lifted'), pct: t('Percent of 1RM'), cal: t('Calories'), dist: t('Distance (m)'), hold: t('Longest time (holds)'),
  points: t('Points'), none: t('Not scored'),
}[s] || t('Not scored'))

/** What a member is asked for, said to the coach who picks the score type. */
export const scoreAsk = s => ({
  time: t('Members enter their time, or their reps if the cap stops them.'),
  rounds: t('Members enter full rounds and the extra reps.'),
  reps: t('Members enter their total reps.'),
  completed: t('Members enter how many rounds or minutes they completed, like an EMOM until they fail.'),
  load: t('Members enter the weight they lifted.'),
  pct: t('Members enter the weight, and the app works it out as a percent of their own 1RM.'),
  cal: t('Members enter their calories.'),
  dist: t('Members enter the distance in metres.'),
  hold: t('Members enter their longest time.'),
  points: t('Members enter their points.'),
  none: t('Members just mark it done.'),
}[s] || '')

/** The score type a format usually has, for a new WOD. */
export const defaultScoreFor = f => ({ fortime: 'time', chipper: 'time', amrap: 'rounds', emom: 'completed', tabata: 'reps', intervals: 'none', onoff: 'none' }[f] || 'none')

const plain = n => String(Math.round(n * 100) / 100)

/** 290 → "4:50", 3723 → "1:02:03". */
export function mmss(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/** "4:50", "4.50", "1:02:03" or plain seconds ("290") → seconds; null when it is not a time. */
export function parseTime(v) {
  const s = String(v ?? '').trim().replace(/[.,]/g, ':')
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s) > 0 ? Number(s) : null
  const parts = s.split(':')
  if (parts.length > 3 || parts.some(p => !/^\d+$/.test(p))) return null
  const [a, b, c] = parts.map(Number)
  const sec = parts.length === 3 ? a * 3600 + b * 60 + c : a * 60 + b
  if (parts.length >= 2 && Number(parts[parts.length - 1]) >= 60) return null
  return sec > 0 ? sec : null
}

const minText = m => (m >= 1 ? t('{0} min', plain(m)) : t('{0} s', plain(m * 60)))

/** "For Time · 12 min cap", "AMRAP 15 min", "Every 2:00 for 20 min", "Tabata 8 × 20 s on, 10 s off". */
export function formatLine(wod) {
  if (!wod) return ''
  const parts = []
  const name = formatLabel(wod.format)
  switch (wod.format) {
    case 'fortime':
    case 'chipper': parts.push(wod.min ? t('{0} · {1} cap', name, minText(wod.min)) : name); break
    case 'amrap': parts.push(wod.min ? `${name} ${minText(wod.min)}` : name); break
    case 'emom':
      parts.push(wod.every && wod.every !== 60
        ? (wod.min ? t('Every {0} for {1}', mmss(wod.every), minText(wod.min)) : t('Every {0}', mmss(wod.every)))
        : wod.min ? `${name} ${minText(wod.min)}` : name)
      break
    case 'tabata':
    case 'intervals':
    case 'onoff':
      parts.push(wod.work
        ? t('{0} {1} × {2} on, {3} off', name, wod.rounds || (wod.format === 'tabata' ? 8 : 1), wod.work >= 60 ? mmss(wod.work) : t('{0} s', wod.work), (wod.rest ?? 0) >= 60 ? mmss(wod.rest) : t('{0} s', wod.rest ?? 0))
        : name)
      break
    default: if (wod.min) parts.push(t('{0}, {1}', name, minText(wod.min))); else parts.push(name)
  }
  if (wod.team > 1) parts.push(wod.team === 2 ? t('In pairs') : t('Teams of {0}', wod.team))
  return parts.join(' · ')
}

/**
 * A result as it reads: "4:50", "Capped · 81 reps", "7 + 12", "14 rounds", "102.5 kg",
 * "82% · 105 kg", "40 reps", "63 cal", "2150 m", "1:35", "87.5 pts", "Done".
 */
export function scoreText(result, type, unit = 'kg') {
  if (!result) return ''
  switch (type) {
    case 'time': return result.capped ? (result.reps != null ? t('Capped · {0} reps', result.reps) : t('Capped')) : mmss(result.sec)
    case 'rounds': return result.reps ? `${result.rounds} + ${result.reps}` : tn('{0} round', '{0} rounds', result.rounds)
    case 'completed': return tn('{0} round', '{0} rounds', result.rounds)
    case 'load': return `${plain(result.kg)} ${unit}`
    case 'pct': return `${plain(result.pct)}%` + (result.kg ? ` · ${plain(result.kg)} ${unit}` : '')
    case 'reps': return tn('{0} rep', '{0} reps', result.reps)
    case 'cal': return t('{0} cal', plain(result.cal))
    case 'dist': return t('{0} m', plain(result.m))
    case 'hold': return mmss(result.sec)
    case 'points': return t('{0} pts', plain(result.pts))
    default: return t('Done')
  }
}

const levelRank = l => { const i = LEVELS.indexOf(l); return i < 0 ? 1 : i }

/** What the leaderboard sorts by, smaller first: [level, group, value]. */
export function scoreKey(s, type) {
  const r = s?.result || {}
  const lv = levelRank(s?.level)
  switch (type) {
    case 'time': return r.capped ? [lv, 1, -(r.reps || 0)] : [lv, 0, r.sec || Infinity]
    case 'rounds': return [lv, 0, -((r.rounds || 0) * 100000 + (r.reps || 0))]
    case 'completed': return [lv, 0, -(r.rounds || 0)]
    case 'load': return [lv, 0, -(r.kg || 0)]
    case 'pct': return [lv, 0, -(r.pct || 0)]
    case 'reps': return [lv, 0, -(r.reps || 0)]
    case 'cal': return [lv, 0, -(r.cal || 0)]
    case 'dist': return [lv, 0, -(r.m || 0)]
    case 'hold': return [lv, 0, -(r.sec || 0)]
    case 'points': return [lv, 0, -(r.pts || 0)]
    default: return [lv, 0, s?.at || 0]
  }
}
const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0 }

/** The day's results in leaderboard order, each with its place (ties share it): [{ ...score, rank }]. */
export function rankScores(scores, type) {
  const sorted = [...(scores || [])].sort((a, b) => cmp(scoreKey(a, type), scoreKey(b, type)) || String(a.who?.name || '').localeCompare(String(b.who?.name || '')))
  let rank = 0
  return sorted.map((s, i) => {
    if (i === 0 || type === 'none' || cmp(scoreKey(sorted[i - 1], type), scoreKey(s, type)) !== 0) rank = i + 1
    return { ...s, rank }
  })
}

/** Whether `s` beats every one of `before` (a benchmark PR). Never for a WOD that is not scored. */
export function isBest(s, before, type) {
  if (!s || type === 'none' || !before?.length) return false
  return before.every(b => cmp(scoreKey(s, type), scoreKey(b, type)) < 0)
}

/** "5 × 3 @ 80%", or "5 × 3" without a percentage. */
export const rowLine = row => `${row.sets || 1} × ${row.reps || 1}` + (row.pct ? ` @ ${plain(row.pct)}%` : '')

/** The load of `pct` % of `oneRM`, to the nearest `step` (2.5 kg by default). null without either. */
export function loadAt(pct, oneRM, step = 2.5) {
  if (!(pct > 0) || !(oneRM > 0)) return null
  const s = step > 0 ? step : 2.5
  return Math.round(Math.round((oneRM * pct / 100) / s) * s * 100) / 100
}

/**
 * A strength lift as the rows of a workout to start: every set at its load (from your 1RM, or
 * empty when there is none to work from). [{ w, r }]
 */
export function liftSets(lift, oneRM, step) {
  const out = []
  for (const row of lift?.rows || []) {
    const w = loadAt(row.pct, oneRM, step)
    for (let i = 0; i < Math.min(20, row.sets || 1); i++) out.push({ w: w ?? 0, r: row.reps || 1 })
  }
  return out
}

const count = v => { const n = Number.parseInt(v, 10); return n > 0 ? n : null }
const amount = v => { const n = Number(String(v ?? '').trim().replace(',', '.')); return n > 0 ? Math.round(n * 100) / 100 : null }

/**
 * A result from what was typed in the log sheet, or null when it says nothing. For a percent of
 * the 1RM the weight is typed and `oneRM` (the athlete's own estimate) turns it into the percent;
 * without a 1RM the percent itself is typed.
 */
export function resultFrom(type, f, { oneRM } = {}) {
  switch (type) {
    case 'time': {
      if (f.capped) { const reps = Number.parseInt(f.reps, 10); return { capped: true, ...(reps >= 0 ? { reps } : {}) } }
      const sec = parseTime(f.time)
      return sec ? { sec } : null
    }
    case 'rounds': {
      const rounds = Number.parseInt(f.rounds, 10) || 0, reps = Number.parseInt(f.reps, 10) || 0
      return rounds > 0 || reps > 0 ? { rounds, reps } : null
    }
    case 'completed': { const rounds = count(f.rounds); return rounds ? { rounds } : null }
    case 'load': {
      // The load of each set when it was typed per set (0 for a missed one): the best is the result.
      if (Array.isArray(f.sets) && f.sets.length) {
        const sets = f.sets.map(v => { const n = Number(String(v ?? '').trim().replace(',', '.')); return String(v ?? '').trim() !== '' && n >= 0 ? Math.round(n * 100) / 100 : null }).filter(n => n != null)
        const top = sets.length ? Math.max(...sets) : 0
        return top > 0 ? { kg: top, sets } : null
      }
      const kg = amount(f.kg)
      return kg ? { kg } : null
    }
    case 'pct': {
      const kg = amount(f.kg)
      if (oneRM > 0 && kg) return { pct: Math.round(kg / oneRM * 1000) / 10, kg }
      const pct = amount(f.pct)
      return pct ? { pct } : null
    }
    case 'reps': { const reps = count(f.reps); return reps ? { reps } : null }
    case 'cal': { const cal = count(f.cal); return cal ? { cal } : null }
    case 'dist': { const m = amount(f.m); return m ? { m } : null }
    case 'hold': { const sec = parseTime(f.time); return sec ? { sec } : null }
    case 'points': { const pts = amount(f.pts); return pts ? { pts } : null }
    default: return { done: true }
  }
}

/** A week of dates from Monday (or the profile's first weekday) around `iso`. */
export function weekOf(iso, weekStart = 1) {
  const d = new Date(iso + 'T12:00:00')
  const back = (d.getDay() - weekStart + 7) % 7
  d.setDate(d.getDate() - back)
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` })
}

/** `iso` moved by `n` days. */
export function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** An empty piece (the metcon, or gymnastics / skill work) for the editor. */
export const blankPiece = (format = 'fortime') => ({
  name: '', benchmark: false, format, score: defaultScoreFor(format), scoreNote: '', min: null, team: 1, note: '',
  levels: { rxplus: '', rx: '', int: '', sc: '' },
})

/** An empty day for the editor. */
export const blankDay = () => ({
  title: '', warmup: '', strength: { lifts: [], note: '', format: 'sets', rest: null, min: null, every: null },
  skill: blankPiece('emom'), wod: blankPiece('fortime'),
  accessory: '', recovery: { on: false, text: '' }, published: true,
})

/** A new lift's id: it keeps the lift's results with it when lifts are moved or removed. */
export const newLiftId = () => 'l' + Array.from({ length: 8 }, () => Math.floor(Math.random() * 16).toString(16)).join('')

/** A stored day filled out with every field the editor shows. */
export function editable(day) {
  const b = blankDay()
  if (!day) return b
  const piece = (bp, p) => ({ ...bp, ...(p || {}), levels: { ...bp.levels, ...(p?.levels || {}) } })
  return {
    ...b, ...day,
    strength: { ...b.strength, ...(day.strength || {}), lifts: (day.strength?.lifts || []).map(l => ({ ...l, id: l.id || newLiftId(), rows: (l.rows || []).map(r => ({ ...r })) })) },
    skill: piece(b.skill, day.skill), wod: piece(b.wod, day.wod),
    recovery: { on: !!day.recovery, text: day.recovery?.text || '' },
  }
}
