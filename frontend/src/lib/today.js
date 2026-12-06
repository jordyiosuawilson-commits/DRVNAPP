// DRIVEN Today view (views/Today.jsx): a programmed club day as the cards an athlete scrolls
// through, pure. Where the day sits in the training blocks, the cards in their order, the chip and
// the clock line of each, the text at the athlete's scaling level, and how much of it is logged.
//
//   Blocks      4 weeks each, counted from the day the coach says block 1 started; the 4th week
//               of every block is the deload.
//   Cards       warm-up, strength, gymnastics / skill, the WOD (metcon), accessories and
//               cool-down, in that order and only the ones the day has. A recovery day is one card.
//   Logged      a card counts when your result is in: strength when every lift has one,
//               gymnastics and the WOD when yours is in, accessory work when marked done. The
//               warm-up is not counted. The session is complete when you said so.
import { t } from './i18n.js'
import { LEVELS, formatLabel, strengthFormatLabel, mmss } from './wod.js'

export const BLOCK_WEEKS = 4
/** The scaling levels as the toggle reads them. */
export const LEVEL_NAME = { rxplus: 'RX+', rx: 'RX', int: 'Int', sc: 'Scaled' }

const dayNo = iso => Math.round(Date.parse(iso + 'T12:00:00Z') / 86400000)

/**
 * Where `d` is in the training blocks that began on `start`: { block, week, deload }, or null
 * without a start or before it. Weeks run from the start's weekday.
 */
export function blockWeek(start, d) {
  if (!start || !d || d < start) return null
  const weeks = Math.floor((dayNo(d) - dayNo(start)) / 7)
  const week = (weeks % BLOCK_WEEKS) + 1
  return { block: Math.floor(weeks / BLOCK_WEEKS) + 1, week, deload: week === BLOCK_WEEKS }
}

/** "Block 2 · Week 4 · Deload". */
export function blockLine(bw) {
  if (!bw) return ''
  return [t('Block {0}', bw.block), t('Week {0}', bw.week), bw.deload ? t('Deload') : null].filter(Boolean).join(' · ')
}

const secs = s => (s >= 60 ? mmss(s) : t('{0} s', s))
const minutes = m => (m >= 1 ? t('{0} min', String(Math.round(m * 100) / 100)) : t('{0} s', Math.round(m * 60)))

/** EMOM, E2MOM, E3MOM… or "Every 1:30" for an interval that is not whole minutes. */
function emomChip(every) {
  const e = Number(every) || 60
  if (e % 60 === 0) return e === 60 ? 'EMOM' : `E${e / 60}MOM`
  return t('Every {0}', mmss(e))
}

/** The format chip of a WOD or gymnastics piece: AMRAP, E2MOM, For Time, On/Off, Chipper… */
export function pieceChip(p) {
  if (!p) return ''
  if (p.format === 'emom') return emomChip(p.every)
  return formatLabel(p.format)
}

/** The format chip of the strength piece: Sets × Reps, Build to heavy, EMOM, E2MOM… */
export function strengthChip(s) {
  if (!s) return ''
  return s.format === 'emom' ? emomChip(s.every) : strengthFormatLabel(s.format)
}

/**
 * The clock of a piece, as short lines under its chip: the time cap, the length, work and rest,
 * the rounds, and pairs or teams. ["Cap 12:00"], ["16 min"], ["3:00 on", "1:00 off", "× 4"].
 */
export function pieceMeta(p) {
  if (!p) return []
  const out = []
  switch (p.format) {
    case 'fortime':
    case 'chipper': if (p.min) out.push(t('Cap {0}', mmss(p.min * 60))); break
    case 'amrap': if (p.min) out.push(minutes(p.min)); break
    case 'emom': {
      if (p.min) out.push(minutes(p.min))
      const every = Number(p.every) || 60
      if (p.min && every) out.push(t('{0} rounds', Math.max(1, Math.floor((p.min * 60) / every))))
      break
    }
    case 'tabata':
    case 'intervals':
    case 'onoff': {
      const tab = p.format === 'tabata'
      const work = p.work || (tab ? 20 : null), rest = p.rest ?? (tab ? 10 : null), rounds = p.rounds || (tab ? 8 : null)
      if (work) out.push(t('{0} on', secs(work)))
      if (rest != null && work) out.push(rest ? t('{0} off', secs(rest)) : t('No rest'))
      if (rounds) out.push(`× ${rounds}`)
      break
    }
    default: if (p.min) out.push(minutes(p.min))
  }
  if (p.team > 1) out.push(p.team === 2 ? t('In pairs') : t('Teams of {0}', p.team))
  return out
}

/** The strength piece's clock: its window, the rest between sets, the minute it runs on. */
export function strengthMeta(s) {
  if (!s) return []
  const out = []
  if (s.min) out.push(minutes(s.min))
  if (s.format === 'emom' && s.min) out.push(t('{0} rounds', Math.max(1, Math.floor((s.min * 60) / (Number(s.every) || 60)))))
  if (s.rest) out.push(t('Rest {0}', mmss(s.rest)))
  return out
}

/** The levels a piece is written at, hardest first; RX when it says nothing of levels. */
export const levelsOf = p => { const l = LEVELS.filter(x => p?.levels?.[x]); return l.length ? l : ['rx'] }

/** The levels any piece of the day is written at: what the scaling toggle offers. */
export function dayLevels(day) {
  const have = new Set([...(day?.skill ? levelsOf(day.skill) : []), ...(day?.wod ? levelsOf(day.wod) : [])])
  return LEVELS.filter(l => have.has(l))
}

/**
 * A piece's text at level `lv`: { text, level, fallback } where `level` is the one shown (RX, or
 * the nearest written, when the piece has nothing for `lv`) and `fallback` says it is another.
 */
export function levelText(p, lv) {
  const levels = levelsOf(p)
  if (levels.includes(lv)) return { text: p?.levels?.[lv] || '', level: lv, fallback: false }
  const i = LEVELS.indexOf(lv)
  // The nearest written level, easier first: Scaled asked of an RX-only piece is RX.
  const near = [...levels].sort((a, b) => Math.abs(LEVELS.indexOf(a) - i) - Math.abs(LEVELS.indexOf(b) - i) || LEVELS.indexOf(b) - LEVELS.indexOf(a))[0]
  return { text: p?.levels?.[near] || '', level: near, fallback: true }
}

/** The lines of a written piece, as typed: abbreviations, numbers and loads are left exactly as they are. */
export const linesOf = text => String(text || '').split('\n').map(l => l.trim()).filter(Boolean)

/**
 * The cards of a day, in order: [{ key, label }] with key warmup, strength, skill, wod, acc, or
 * recovery for a recovery or rest day.
 */
export function cardsOf(day) {
  if (!day) return []
  if (day.recovery) return [{ key: 'recovery', label: day.recovery.text ? t('Recovery') : t('Rest day') }]
  const out = []
  if (day.warmup) out.push({ key: 'warmup', label: t('Warm-up') })
  if (day.strength?.lifts?.length || day.strength?.note) out.push({ key: 'strength', label: t('Strength') })
  if (day.skill) out.push({ key: 'skill', label: t('Gymnastics / skill') })
  if (day.wod) out.push({ key: 'wod', label: t('Metcon') })
  if (day.accessory) out.push({ key: 'acc', label: t('Accessories & cool-down') })
  return out
}

const mineIn = list => !!list?.some?.(s => s.mine)

/**
 * Which cards you have logged, from the day's results (GET /api/club/scores):
 * { strength?, skill?, wod?, acc? } true or false, only for the cards there are to log.
 */
export function loggedOf(day, data) {
  const out = {}
  if (!day || day.recovery) return out
  const lifts = day.strength?.lifts || []
  if (lifts.length) out.strength = lifts.every(l => mineIn(data?.lifts?.[l.id]))
  if (day.skill) out.skill = mineIn(data?.skill)
  if (day.wod) out.wod = mineIn(data?.scores)
  if (day.accessory) out.acc = !!data?.done?.acc
  return out
}

/** { done, total, complete }: the cards logged of those there are, and the session marked complete. */
export function progressOf(day, data) {
  const l = Object.values(loggedOf(day, data))
  return { done: l.filter(Boolean).length, total: l.length, complete: !!data?.done?.day }
}

/**
 * About how long the session takes, in minutes, for the week ahead: the warm-up 12, strength its
 * window or 15, gymnastics its length or 10, the WOD its length or cap (or its intervals) and 15
 * without one, accessory work 10. null for a recovery day or an empty one.
 */
export function sessionMinutes(day) {
  if (!day || day.recovery) return null
  const clock = p => {
    if (!p) return 0
    if (['tabata', 'intervals', 'onoff'].includes(p.format) && p.work) {
      const rounds = p.rounds || (p.format === 'tabata' ? 8 : 1)
      return Math.ceil((p.work * rounds + (p.rest || 0) * (rounds - 1)) / 60)
    }
    return p.min || 0
  }
  let m = 0
  if (day.warmup) m += 12
  if (day.strength?.lifts?.length) m += day.strength.min || 15
  if (day.skill) m += clock(day.skill) || 10
  if (day.wod) m += clock(day.wod) || 15
  if (day.accessory) m += 10
  return m || null
}
