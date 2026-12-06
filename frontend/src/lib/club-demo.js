// DRIVEN trial build (VITE_DEMO=1, GitHub Pages): a club that lives in this browser, so the
// Today view can be tried without a server. It answers what lib/club-api.js asks the server
// (api/club.js), in the same shapes: a DRIVEN Pro Club you coach, a sample program written the way
// a CrossFit coach writes it (Monday to Friday, a recovery Saturday, Sunday off, blocks of four
// weeks with the fourth a deload), and a few athletes' results on the leaderboards. What you log or
// write is kept in localStorage (driven_demo_club_v1).
import { addDays, weekOf } from './wod.js'

const KEY = 'driven_demo_club_v1'
const GYM = { id: 'g_demo', name: 'DRIVEN Pro Club' }
const ME = { id: 'u_me', name: 'You' }
const CREW = [{ id: 'u_mia', name: 'Mia' }, { id: 'u_tom', name: 'Tom' }, { id: 'u_ana', name: 'Ana' }, { id: 'u_jay', name: 'Jay' }]

/** The week's sessions, Monday to Friday. `d` is a deload week: lighter, and said so. */
const WEEK = [
  d => ({
    title: d ? 'Deload: lower + easy engine' : 'Heavy lower + engine',
    warmup: '2 rounds:\n200 m row\n10 air squats\n10 PVC pass-throughs\n5 inchworms\nThen 3 build-up sets of back squat',
    strength: { format: 'sets', rest: 120, note: d ? 'Deload. Crisp reps, nothing grindy.' : 'Same weight across all 5 sets. The last one should leave about 2 reps in the tank.',
      lifts: [{ id: 'lbsq', ex: '0043', name: 'Back Squat', rows: [{ sets: 5, reps: 3, pct: d ? 65 : 80 }] }] },
    skill: { name: 'Strict pull-ups', format: 'emom', every: 60, min: 10, score: 'reps',
      levels: { rx: '5 strict pull-ups\n10 s top hold on the last rep', int: '3 strict pull-ups\n2 slow negatives', sc: '8 ring rows\n3 s lower' },
      note: 'Quality over quantity: dead hang every rep, chin clearly over the bar.' },
    wod: { format: 'amrap', min: d ? 12 : 16, score: 'rounds',
      levels: { rx: '10 T2B\n15 WB 9/6 kg\n20 DU', int: '10 hanging knee raises\n15 WB 6/4 kg\n40 single unders', sc: '10 sit-ups\n10 WB 4/3 kg\n30 single unders' },
      note: 'Should feel spicy by round 3. Stay unbroken on the wall balls and break the T2B early, before you have to.' },
    accessory: '3 rounds, not for time:\n12 GHD sit-ups\n20 s Copenhagen plank / side\n\nCool-down: 2 min couch stretch / side',
  }),
  d => ({
    title: d ? 'Deload: gymnastics + flush' : 'Gymnastics + engine',
    warmup: '3 rounds:\n30 s bike\n10 scap pull-ups\n10 hollow rocks\n5 kip swings',
    skill: { name: 'HSPU', format: 'emom', every: 120, min: 12, score: 'none',
      levels: { rxplus: '3 deficit HSPU 10/5 cm\n5 kipping HSPU', rx: '3 strict HSPU\n5 kipping HSPU', int: '5 box pike HSPU', sc: '8 DB z-press 2 × 12.5/7.5 kg' },
      note: 'Find a kip you can repeat. Head to the mat softly, every rep.' },
    wod: { format: 'onoff', work: 180, rest: 60, rounds: d ? 3 : 5, score: 'cal', scoreNote: 'Total calories, all rounds',
      levels: { rx: 'Each 3:00 on:\n15 cal row\n10 BBJO\nMax cal bike in the time left', int: 'Each 3:00 on:\n12 cal row\n10 burpees\nMax cal bike in the time left', sc: 'Each 3:00 on:\n10 cal row\n8 burpees\nMax cal bike in the time left' },
      note: 'Hold the same pace every round. Your last round should match your first.' },
    accessory: '3 × 10 strict toes-to-bar\n3 × 30 s hollow hold\n\nCool-down: 5 min easy bike, nose breathing',
  }),
  d => ({
    title: d ? 'Deload: technique day' : 'Olympic lifting',
    warmup: 'Barbell complex × 3 with the empty bar:\n5 muscle cleans\n5 front squats\n5 push presses\n5 RDLs',
    strength: { format: 'build', min: 15, note: d ? 'Deload: build to a smooth single at about 80%. No misses.' : 'Build to a heavy single for the day. Then 3 × 2 power cleans at 75% of today’s single.',
      lifts: [{ id: 'lcj', ex: '5122', name: 'Clean & Jerk', score: 'load', rows: [{ sets: 1, reps: 1 }] },
        { id: 'lpc', ex: '1520', name: 'Power Clean', rows: [{ sets: 3, reps: 2, pct: d ? 60 : 75 }] }] },
    wod: { format: 'chipper', min: d ? 14 : 20, score: 'time',
      levels: { rx: '50 DU\n40 KBS 24/16 kg\n30 box jump overs 60/50 cm\n20 C2B\n10 power cleans 60/40 kg', int: '50 single unders\n40 KBS 16/12 kg\n30 step-overs 50 cm\n20 jumping C2B\n10 power cleans 40/30 kg', sc: '50 single unders\n30 KBS 12/8 kg\n20 step-ups 40 cm\n20 ring rows\n10 hang power cleans 30/20 kg' },
      note: 'Pace the first 3 movements and keep moving. The C2B are where you can make up time.' },
    accessory: '3 × 8 / side single-arm DB row\n3 × 12 banded face pulls\n\nCool-down: 2 min pigeon / side',
  }),
  d => ({
    title: 'Partner day',
    warmup: 'With your partner, 2 rounds:\n10 synchro air squats\n10 synchro push-ups\n200 m run together',
    strength: { format: 'emom', every: 90, min: 12, note: 'Every 1:30. Tight back, drive the bar through the ceiling.',
      lifts: [{ id: 'lpp', ex: '0426', name: 'Push Press', rows: [{ sets: 8, reps: 3, pct: d ? 55 : 70 }] }] },
    wod: { format: 'amrap', min: 20, team: 2, score: 'rounds', scoreNote: 'Team rounds + reps',
      levels: { rx: 'Split as you like:\n20 synchro burpees\n30 WB 9/6 kg\n40 cal row', int: 'Split as you like:\n16 synchro burpees\n30 WB 6/4 kg\n30 cal row', sc: 'Split as you like:\n12 burpees\n20 WB 4/3 kg\n24 cal row' },
      note: 'One works, one rests (except the burpees). Fast changes, short sets.' },
    accessory: 'Cool-down with your partner: 5 min easy row, then 2 min each hamstring stretch',
  }),
  d => ({
    title: d ? 'Deload: benchmark week off' : 'Benchmark Friday',
    warmup: '3 rounds:\n10 thrusters with the empty bar\n5 kip swings\n5 pull-ups\n10 s bottom squat hold',
    strength: { format: 'sets', rest: 90, note: 'Elbows high, chest up. Leave room for Fran.',
      lifts: [{ id: 'lfsq', ex: '0042', name: 'Front Squat', score: 'load', rows: [{ sets: 4, reps: 4, pct: d ? 60 : 72.5 }] }] },
    wod: { name: 'Fran', benchmark: true, format: 'fortime', min: 10, score: 'time',
      levels: { rxplus: '21-15-9\nThrusters 50/35 kg\nC2B pull-ups', rx: '21-15-9\nThrusters 43/30 kg\nPull-ups', int: '21-15-9\nThrusters 30/20 kg\nJumping pull-ups', sc: '15-12-9\nThrusters 20/15 kg\nRing rows' },
      note: 'A sprint. Big set of 21 thrusters if you can, then quick singles on the pull-ups rather than resting at the bar.' },
    accessory: '3 × 15 GHD hip extensions\n3 × 20 s L-sit on the parallettes\n\nCool-down: 5 min walk, then lie down and breathe',
  }),
]
const SATURDAY = { recovery: { text: 'Zone 2 run 30-45 min\nEasy conversational pace. Nose breathing if you can.' } }

// A small, steady random from a seed: the same day always gives the same results.
const rand = seed => { let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000 } }

const LVL = { u_mia: 'rx', u_tom: 'int', u_ana: 'sc', u_jay: 'rx', u_me: 'rx' }

/** A made-up result for a piece, the way it is scored. */
function fake(type, r, lift) {
  switch (type) {
    case 'time': return r() < 0.15 ? { capped: true, reps: 60 + Math.round(r() * 30) } : { sec: 240 + Math.round(r() * 420) }
    case 'rounds': return { rounds: 4 + Math.round(r() * 5), reps: Math.round(r() * 20) }
    case 'reps': return { reps: 30 + Math.round(r() * 30) }
    case 'cal': return { cal: 70 + Math.round(r() * 50) }
    case 'load': {
      const top = Math.round((60 + r() * 70) / 2.5) * 2.5
      const n = Math.min(5, (lift?.rows || []).reduce((a, x) => a + (x.sets || 1), 0) || 1)
      return n > 1 ? { kg: top, sets: Array.from({ length: n }, () => top) } : { kg: top }
    }
    default: return { done: true }
  }
}

function seedResults(store, d, day, today) {
  const res = store.res[d] ||= {}
  const put = (part, uid, s) => { (res[part] ||= {})[uid] = { ...s, at: Date.parse(d + 'T18:00:00') } }
  for (const who of [...CREW, ...(d < today ? [ME] : [])]) {
    const r = rand(who.id + d)
    // Today, a couple of people have trained already; on days gone by, most did.
    if (d === today ? !['u_mia', 'u_tom'].includes(who.id) : r() < (who.id === 'u_me' ? 0.12 : 0.2)) continue
    const level = LVL[who.id], pub = who.id !== 'u_jay'
    const feel = { rpe: 6 + Math.round(r() * 3) }
    if (day.recovery) { if (who.id === 'u_me') put('day', who.id, { type: 'none', result: { done: true }, public: false }); continue }
    for (const l of day.strength?.lifts || []) put(l.id, who.id, { type: l.score || 'load', result: fake(l.score || 'load', r, l), public: pub, ...feel })
    if (day.skill) put('skill', who.id, { level, type: day.skill.score, result: fake(day.skill.score, r), public: pub, ...feel })
    if (day.wod) put('wod', who.id, { level, type: day.wod.score, result: fake(day.wod.score, r), public: pub, ...feel,
      ...(day.wod.team ? { team: 'with ' + CREW[(CREW.findIndex(c => c.id === who.id) + 1) % CREW.length].name } : {}) })
    if (who.id === 'u_me') {
      // One day you only got the strength in.
      if (r() < 0.15) { delete res.wod?.u_me; delete res.skill?.u_me; continue }
      if (day.accessory) put('acc', who.id, { type: 'none', result: { done: true }, public: false })
      put('day', who.id, { type: 'none', result: { done: true }, public: false, ...feel })
    }
  }
}

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null } catch { return null } }
function keep(s) { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode */ } }

/** The club, written out up to three weeks ahead of `today`: the program from block 1 on, and results until today. */
function ensure(today) {
  let s = load()
  if (s?.v === 1 && s.to >= addDays(today, 14)) return s
  const monday = weekOf(today, 1)[0]
  s ||= { v: 1, cycle: { start: addDays(monday, -42) }, days: {}, res: {}, pub: true, to: null }
  const from = s.to ? addDays(s.to, 1) : s.cycle.start
  const to = addDays(monday, 27)
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (s.days[d] !== undefined) continue
    const wd = new Date(d + 'T12:00:00').getDay()
    const weeks = Math.floor((Date.parse(d) - Date.parse(s.cycle.start)) / (7 * 86400000))
    const deload = weeks % 4 === 3
    const day = wd >= 1 && wd <= 5 ? WEEK[wd - 1](deload) : wd === 6 ? SATURDAY : { recovery: {} }
    s.days[d] = { ...JSON.parse(JSON.stringify(day)), published: true }
    if (d <= today && !s.seeded?.[d]) { seedResults(s, d, s.days[d], today); (s.seeded ||= {})[d] = 1 }
  }
  s.to = to
  keep(s)
  return s
}

const who = uid => [ME, ...CREW].find(p => p.id === uid) || { id: uid, name: '' }
const fits = (sc, type) => !sc.type || sc.type === type
const reply = v => new Promise(r => setTimeout(() => r(JSON.parse(JSON.stringify(v))), 60))
const fail = code => Promise.reject(Object.assign(new Error(code), { data: { code } }))

export function demoClubs(today) {
  const s = ensure(today)
  const day = s.days[today]
  return reply({ clubs: [{ gym: GYM, role: 'coach', public: s.pub !== false, cycle: s.cycle, today: day ? { d: today, ...day } : null }], today })
}

export function demoDays(gym, from, to, today) {
  const s = ensure(today)
  return reply({ role: 'coach', today, days: Object.keys(s.days).filter(d => d >= from && d <= to && s.days[d]).sort().map(d => ({ d, ...s.days[d] })) })
}

export function demoSaveDay(gym, d, day) {
  const s = load() || ensure(d)
  if (day) s.days[d] = { ...day, published: day.published !== false }
  else s.days[d] = null
  keep(s)
  return reply({ ok: true, day: day ? { d, ...s.days[d] } : null })
}

export function demoSetCycle(gym, start) {
  const s = load()
  s.cycle = start ? { start } : null
  keep(s)
  return reply({ ok: true, cycle: s.cycle })
}

export function demoScores(gym, d, today) {
  const s = ensure(today)
  const day = s.days[d]
  if (!day) return fail('no-day')
  const res = s.res[d] || {}
  const seen = (all, type) => Object.entries(all || {}).filter(([, sc]) => fits(sc, type)).map(([uid, sc]) => ({ who: who(uid), mine: uid === ME.id, ...sc }))
  const lifts = {}
  for (const l of day.strength?.lifts || []) lifts[l.id] = seen(res[l.id], l.score || 'load')
  const own = k => (res[k]?.[ME.id] ? { mine: true, ...res[k][ME.id] } : null)
  // Fran before: the benchmark days gone by, yours.
  const history = day.wod?.benchmark ? Object.keys(s.days).filter(x => x < d && s.days[x]?.wod?.benchmark && s.days[x].wod.name === day.wod.name)
    .map(x => { const sc = s.res[x]?.wod?.[ME.id]; return sc && fits(sc, day.wod.score) ? { d: x, level: sc.level, result: sc.result } : null }).filter(Boolean) : []
  return reply({ d, wod: day.wod || null, scores: day.wod ? seen(res.wod, day.wod.score) : [], lifts, skill: day.skill ? seen(res.skill, day.skill.score) : [], done: { acc: own('acc'), day: own('day') }, history })
}

export function demoLog(body) {
  const s = load()
  const day = s?.days[body.d]
  if (!day) return fail('no-day')
  const part = body.part || 'wod'
  const lift = (day.strength?.lifts || []).find(l => l.id === part)
  const piece = { wod: day.wod, skill: day.skill }[part]
  const type = piece ? piece.score : lift ? lift.score || 'load' : 'none'
  const quiet = part === 'acc' || part === 'day'
  const score = { ...(piece ? { level: body.level || 'rx' } : {}), type, result: body.result || { done: true }, public: quiet ? false : body.public !== false,
    ...(body.rpe ? { rpe: body.rpe } : {}), ...(body.note ? { note: body.note } : {}), ...(body.team ? { team: body.team } : {}), at: Date.now() }
  ;((s.res[body.d] ||= {})[part] ||= {})[ME.id] = score
  if (!quiet) s.pub = score.public
  keep(s)
  return reply({ ok: true, score: { who: ME, mine: true, ...score } })
}

export function demoDelete(gym, d, part) {
  const s = load()
  delete s?.res?.[d]?.[part || 'wod']?.[ME.id]
  keep(s)
  return reply({ ok: true })
}
