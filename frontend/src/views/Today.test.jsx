// @vitest-environment happy-dom
// DRIVEN Today on screen (views/Today.jsx, components/ClubResult.jsx): the top of the day with its
// block and week, the cards in order with their chips and clocks, strength at your own loads logged
// set by set, the scaling toggle, a result logged inside its card with an RPE, gymnastics and
// accessory work, the leaderboard folded away, the session marked complete, a recovery day, the
// clock there and back, and what a coach sees.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { addDays } from '../lib/wod.js'
import { exName } from '../lib/trainer-api.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  answers: {}, gets: [], posts: [], navs: [], search: '', state: null, S: { lang: 'en', unit: 'kg' }, oneRM: {}, started: [],
}))
vi.mock('../lib/api.js', () => ({
  api: (path, opts) => {
    const key = path.split('?')[0]
    if (opts?.method === 'POST') {
      const body = JSON.parse(opts.body)
      mocks.posts.push([key, body])
      const a = mocks.answers['POST ' + key]
      return a instanceof Error ? Promise.reject(a) : Promise.resolve(typeof a === 'function' ? a(body) : a || { ok: true })
    }
    mocks.gets.push(path)
    const a = mocks.answers[key]
    if (a instanceof Error) return Promise.reject(a)
    return a ? Promise.resolve(typeof a === 'function' ? a(new URLSearchParams(path.split('?')[1] || '')) : a) : Promise.reject(Object.assign(new Error('nope'), { data: { code: 'not-found' } }))
  },
}))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ user: { id: 'u_kai', name: 'Kai' }, config: { trainers: { on: true } }, S: mocks.S })
  const useStore = selector => selector ? selector(snap()) : snap()
  useStore.getState = snap
  return { useStore }
})
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ key: 'default', pathname: '/home', search: mocks.search, state: mocks.state }),
  useNavigate: () => (to, o) => mocks.navs.push([to, o]),
}))
vi.mock('../lib/onerm.js', () => ({ best1RM: (S, id) => (mocks.oneRM[id] ? { est: mocks.oneRM[id] } : null) }))
vi.mock('../sheets.jsx', () => ({ startClubSession: (lifts, name) => mocks.started.push([lifts, name]) }))

const { bindUI } = await import('../components/ui.jsx')
bindUI(useUI)
const { default: Today, targetsOf } = await import('./Today.jsx')

const roots = []
function render(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  act(() => root.render(el))
  return host
}
const renderSheet = () => { const sh = useUI.getState().sheets.at(-1); return render(sh.render(() => useUI.getState().closeSheet(sh.id))) }
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
const seg = (host, text) => [...host.querySelectorAll('.seg button')].find(b => b.textContent.trim() === text)
const setValue = (el, value) => act(() => {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
})
const byLabel = (host, label) => host.querySelector(`[aria-label="${label}"]`)
const card = (host, k) => host.querySelector('.td-' + k)
const save = async (host, text = 'Save result') => { await act(async () => { click(button(host, text)) }); await settle() }

const today = todayISO()
const club = (role = 'member', extra = {}) => ({ gym: { id: 'g_pro', name: 'DRIVEN Pro Club' }, role, public: true, cycle: null, today: null, ...extra })
const day = {
  title: 'Heavy lower + engine',
  warmup: '2 rounds:\n200 m row\n10 air squats',
  strength: { rest: 120, note: 'Same weight across.', lifts: [{ id: 'lbs', ex: '0043', rows: [{ sets: 5, reps: 3, pct: 80 }, { sets: 1, reps: 1, pct: 90 }] }] },
  skill: { name: 'Strict pull-ups', format: 'emom', every: 120, min: 10, score: 'reps', levels: { rx: '5 strict pull-ups', sc: '8 ring rows' }, note: 'Dead hang every rep.' },
  wod: { name: 'Fran', benchmark: true, format: 'fortime', score: 'time', min: 10, note: 'A sprint. Big sets on the thrusters.',
    levels: { rx: '21-15-9\nThrusters 43/30 kg\nPull-ups', int: '21-15-9\nThrusters 30/20 kg\nJumping pull-ups', sc: '15-12-9\nThrusters 20/15 kg\nRing rows' } },
  accessory: '3 × 12 GHD sit-ups\nCool-down: couch stretch',
  published: true,
}
const kai = { id: 'u_kai', name: 'Kai' }
const mia = { id: 'u_mia', name: 'Mia' }
const tom = { id: 'u_tom', name: 'Tom' }
const empty = { scores: [], lifts: {}, skill: [], done: { acc: null, day: null }, history: [] }

const program = (days, scores = empty) => {
  mocks.answers['/api/club/days'] = q => ({ days: Object.entries(days).filter(([d]) => d >= q.get('from') && d <= q.get('to')).map(([d, x]) => ({ d, ...x })) })
  mocks.answers['/api/club/scores'] = typeof scores === 'function' ? scores : { d: today, ...scores }
}
const open = async (clubs = [club()]) => { const host = render(<Today clubs={clubs} />); await settle(); await settle(); return host }

beforeEach(() => {
  document.body.innerHTML = ''
  for (const k of ['gets', 'posts', 'navs', 'started']) mocks[k].length = 0
  mocks.search = ''
  mocks.state = null
  mocks.S = { lang: 'en', unit: 'kg' }
  mocks.oneRM = {}
  mocks.answers = {}
  localStorage.clear()
  useUI.setState({ sheets: [], toastMsg: '' })
})
afterEach(() => { for (const r of roots.splice(0)) act(() => r.unmount()) })

describe('the top of the day', () => {
  it('shows the day, its block and week, its focus, and the cards in order', async () => {
    program({ [today]: day })
    const host = await open([club('member', { cycle: { start: addDays(today, -15) } })])
    expect(host.querySelector('.td-club').textContent).toBe('DRIVEN Pro Club')
    expect(host.querySelector('.td-dayname').textContent).toContain('Today')
    expect(host.querySelector('.td-block').textContent).toBe('Block 1 · Week 3')
    expect(host.querySelector('.td-focus').textContent).toBe('Heavy lower + engine')
    expect([...host.querySelectorAll('.td-label')].map(x => x.textContent)).toEqual(['Warm-up', 'Strength', 'Gymnastics / skill', 'Metcon', 'Accessories & cool-down'])
    expect([...card(host, 'warmup').querySelectorAll('.td-moves p')].map(p => p.textContent)).toEqual(['2 rounds:', '200 m row', '10 air squats'])
  })
  it('marks the deload week, and says nothing of blocks without a start', async () => {
    program({ [today]: day })
    let host = await open([club('member', { cycle: { start: addDays(today, -21) } })])
    expect(host.querySelector('.td-block.td-deload').textContent).toBe('Block 1 · Week 4 · Deload')
    host = await open()
    expect(host.querySelector('.td-block')).toBeNull()
  })
  it('steps through days in the address and comes back to today', async () => {
    program({ [today]: day })
    mocks.search = '?gym=g_pro&d=' + addDays(today, 1)
    const host = await open()
    expect(host.textContent).toContain('Your coach has not put this day up yet.')
    click(byLabel(host, 'Next day'))
    expect(mocks.navs.at(-1)).toEqual(['/home?gym=g_pro&d=' + addDays(today, 2), { replace: true }])
    click(button(host, 'Back to today'))
    expect(mocks.navs.at(-1)).toEqual(['/home?gym=g_pro&d=' + today, { replace: true }])
    click(byLabel(host, 'My training'))
    expect(mocks.navs.at(-1)[0]).toBe('/me')
  })
})

describe('strength', () => {
  it('shows each set at your own load, the rest, and starts it as a workout', async () => {
    mocks.oneRM['0043'] = 127
    program({ [today]: day })
    const host = await open()
    const s = card(host, 'strength')
    expect(s.querySelector('.td-chip').textContent).toBe('Sets × Reps')
    expect(s.querySelector('.td-meta').textContent).toBe('Rest 2:00')
    expect(s.textContent).toContain(exName('0043'))
    expect(s.querySelector('.td-1rm').textContent).toBe('1RM 127 kg')
    expect([...s.querySelectorAll('.td-row')].map(r => r.textContent)).toEqual(['5 × 3 @ 80%102.5 kg', '1 × 1 @ 90%115 kg'])
    expect(s.querySelector('.td-note').textContent).toContain('Same weight across.')
    click(button(s, 'Start as a workout'))
    expect(mocks.started).toEqual([[[{ id: '0043', sets: [...Array(5).fill({ w: 102.5, r: 3 }), { w: 115, r: 1 }] }], 'Heavy lower + engine']])
  })
  it('logs the load of every set, each filled in with what it asks of you', async () => {
    mocks.oneRM['0043'] = 127
    let lifts = {}
    program({ [today]: day }, () => ({ d: today, ...empty, lifts }))
    mocks.answers['POST /api/club/score'] = b => { lifts = { lbs: [{ who: kai, mine: true, type: 'load', result: b.result, rpe: b.rpe, note: b.note, public: false }] }; return { ok: true } }
    const host = await open()
    click(button(host, 'Log your sets'))
    const sets = [...card(host, 'strength').querySelectorAll('.club-set input')]
    expect(sets.map(i => i.value)).toEqual(['102.5', '102.5', '102.5', '102.5', '102.5', '115'])
    setValue(sets[5], '117.5')
    setValue(byLabel(host, 'RPE'), '9')
    expect(host.querySelector('.club-rpe-h b').textContent).toBe('9 · Very hard')
    // Nobody ranks a lift the coach did not score, so there is no leaderboard switch.
    expect(card(host, 'strength').textContent).not.toContain('Show it on the leaderboard')
    await save(card(host, 'strength'), 'Save sets')
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score', { gym: 'g_pro', d: today, today, part: 'lbs',
      result: { kg: 117.5, sets: [102.5, 102.5, 102.5, 102.5, 102.5, 117.5] }, note: '', rpe: 9, public: false }])
    expect(card(host, 'strength').querySelector('.club-mine-sets').textContent).toBe('102.5 · 102.5 · 102.5 · 102.5 · 102.5 · 117.5 kg')
    expect(card(host, 'strength').classList.contains('td-logged')).toBe(true)
  })
  it('asks for a weight that feels right without a 1RM, and logs nothing ahead', async () => {
    const tomorrow = addDays(today, 1)
    program({ [today]: { strength: day.strength }, [tomorrow]: { strength: day.strength } })
    let host = await open()
    expect(card(host, 'strength').querySelector('.td-1rm').textContent).toBe('No 1RM yet')
    expect(card(host, 'strength').querySelectorAll('.td-row b')).toHaveLength(0)
    expect(targetsOf(day.strength.lifts[0], null, 2.5)[0]).toEqual({ reps: 3, kg: null })
    mocks.search = '?gym=g_pro&d=' + tomorrow
    host = await open()
    expect(button(host, 'Log your sets')).toBeUndefined()
    expect(button(host, 'Start as a workout')).toBeUndefined()
    expect(host.querySelector('.td-bar')).toBeNull()
  })
  it('logs a percent lift against your own 1RM, on its own leaderboard', async () => {
    mocks.oneRM['0043'] = 128
    program({ [today]: { strength: { lifts: [{ id: 'lsq', ex: '0043', score: 'pct', rows: [{ sets: 1, reps: 1 }] }] } } },
      { ...empty, lifts: { lsq: [{ who: mia, mine: false, result: { pct: 90, kg: 115 }, public: true }] } })
    const host = await open()
    click(button(host, 'Log your weight'))
    setValue(byLabel(host, 'Weight (kg)'), '105')
    expect(card(host, 'strength').querySelector('.club-hint').textContent).toBe('82% of your 1RM of 128 kg')
    await save(card(host, 'strength'))
    expect(mocks.posts.at(-1)[1]).toMatchObject({ part: 'lsq', result: { pct: 82, kg: 105 }, public: true })
    expect(card(host, 'strength').querySelector('.td-board-t').textContent).toContain('Leaderboard')
  })
})

describe('the metcon and gymnastics', () => {
  it('shows the chip, the clock, the movements at your level and the coach’s notes', async () => {
    program({ [today]: day })
    const host = await open()
    const w = card(host, 'wod')
    expect(w.querySelector('.td-chip').textContent).toBe('For Time')
    expect(w.querySelector('.td-meta').textContent).toBe('Cap 10:00')
    expect(w.querySelector('.td-name').textContent).toBe('FranBenchmark')
    expect([...w.querySelectorAll('.td-moves p')].map(p => p.textContent)).toEqual(['21-15-9', 'Thrusters 43/30 kg', 'Pull-ups'])
    expect(w.querySelector('.td-note').textContent).toContain('A sprint.')
    expect(w.querySelector('.td-score').textContent).toBe('Score: Time (fastest wins)')
    const k = card(host, 'skill')
    expect(k.querySelector('.td-chip').textContent).toBe('E2MOM')
    expect(k.querySelector('.td-meta').textContent).toBe('10 min5 rounds')
    // One toggle for the day: every piece moves to it, and a piece without that level says so.
    expect([...host.querySelectorAll('.td-scale .seg button')].map(b => b.textContent)).toEqual(['RX', 'Int', 'Scaled'])
    click(seg(host.querySelector('.td-scale'), 'Int'))
    expect(w.querySelector('.td-moves').textContent).toContain('Jumping pull-ups')
    expect(k.querySelector('.td-fallback').textContent).toBe('Written for Scaled only')
    expect(localStorage.getItem('driven_level')).toBe('int')
    click(seg(host.querySelector('.td-scale'), 'Scaled'))
    expect(k.querySelector('.td-moves').textContent).toBe('8 ring rows')
  })
  it('logs a result inside the card, at a level, with how it felt', async () => {
    let scores = []
    program({ [today]: day }, () => ({ d: today, ...empty, scores }))
    mocks.answers['POST /api/club/score'] = b => { scores = [{ who: kai, mine: true, level: b.level, type: 'time', result: b.result, rpe: b.rpe, note: b.note, public: b.public }]; return { ok: true } }
    const host = await open()
    const w = card(host, 'wod')
    click(button(w, 'Log result'))
    expect(useUI.getState().sheets).toHaveLength(0)
    click(seg(w.querySelector('.td-log'), 'Scaled'))
    expect(button(w, 'Save result').disabled).toBe(true)
    setValue(byLabel(w, 'Your time'), '4.50')
    setValue(byLabel(w, 'RPE'), '8')
    setValue(byLabel(w, 'Note'), 'Spicy by round 2')
    expect(w.textContent).toContain('Everyone in the club sees it.')
    await save(w)
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score', { gym: 'g_pro', d: today, today, level: 'sc', result: { sec: 290 }, note: 'Spicy by round 2', rpe: 8, public: true }])
    const mine = w.querySelector('.club-mine')
    expect(mine.textContent).toContain('Scaled4:50RPE 8')
    expect(mine.textContent).toContain('“Spicy by round 2”')
    expect(w.classList.contains('td-logged')).toBe(true)
    click(button(mine, 'Edit'))
    expect(byLabel(w, 'Your time').value).toBe('4:50')
    await save(w, 'Remove my result')
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score/delete', { gym: 'g_pro', d: today }])
  })
  it('keeps the leaderboard folded under a peek, your best before and a PB', async () => {
    program({ [today]: day }, {
      ...empty,
      scores: [
        { who: mia, mine: false, level: 'sc', result: { sec: 200 }, public: true },
        { who: kai, mine: true, level: 'rx', result: { sec: 300 }, public: false },
        { who: tom, mine: false, level: 'rx', result: { capped: true, reps: 80 }, public: true },
      ],
      history: [{ d: '2026-09-04', level: 'rx', result: { sec: 342 } }],
    })
    const host = await open()
    const w = card(host, 'wod')
    expect(w.querySelector('.td-board-peek').textContent).toBe('1. You 5:00   2. Tom Capped · 80 reps   3. Mia 3:20')
    expect(w.querySelector('.club-lb')).toBeNull()
    click(w.querySelector('.td-board-t'))
    expect([...w.querySelectorAll('.club-lb-r')].map(r => r.querySelector('.club-lb-e').textContent)).toEqual(['RX5:00', 'RXCapped · 80 reps', 'Scaled3:20'])
    expect(w.querySelector('.club-lb-r.mine .club-lb-lock')).toBeTruthy()
    expect(w.textContent).toContain('Your best before: 5:42 (RX,')
    expect(w.querySelector('.club-mine .club-pr').textContent).toBe('PB')
    expect(button(w, 'Log result')).toBeUndefined()
  })
  it('logs gymnastics as its own part', async () => {
    program({ [today]: day })
    const host = await open()
    const k = card(host, 'skill')
    click(button(k, 'Log result'))
    setValue(byLabel(k, 'Total reps'), '50')
    await save(k)
    expect(mocks.posts.at(-1)[1]).toMatchObject({ part: 'skill', level: 'rx', result: { reps: 50 } })
  })
  it('asks for exactly what the coach chose: calories with a note, a team, or just done', async () => {
    program({ [today]: { wod: { format: 'onoff', work: 180, rest: 60, rounds: 4, team: 2, score: 'cal', scoreNote: 'Total calories', levels: { rx: 'Row' } } } })
    let host = await open()
    let w = card(host, 'wod')
    expect(w.querySelector('.td-chip').textContent).toBe('On/Off')
    expect(w.querySelector('.td-meta').textContent).toBe('3:00 on1:00 off× 4In pairs')
    expect(w.querySelector('.td-score').textContent).toBe('Score: Total calories')
    expect(host.querySelector('.td-scale')).toBeNull()
    click(button(w, 'Log result'))
    setValue(byLabel(w, 'Calories'), '88')
    setValue(byLabel(w, 'Who you did it with'), 'Mia')
    await save(w)
    expect(mocks.posts.at(-1)[1]).toMatchObject({ result: { cal: 88 }, team: 'Mia' })
    program({ [today]: { wod: { format: 'amrap', min: 12, score: 'none', levels: { rx: 'Flow' } } } })
    host = await open()
    w = card(host, 'wod')
    expect(w.querySelector('.td-score')).toBeNull()
    click(button(w, 'Mark it done'))
    await save(w, 'Mark it done')
    expect(mocks.posts.at(-1)[1]).toMatchObject({ result: { done: true } })
  })
})

describe('the clock', () => {
  it('opens at the level you read, for the metcon or gymnastics', async () => {
    program({ [today]: day })
    const host = await open()
    click(seg(host.querySelector('.td-scale'), 'Scaled'))
    click(button(card(host, 'wod'), 'Start timer'))
    expect(mocks.navs.at(-1)[0]).toBe('/timer?gym=g_pro&d=' + today + '&lv=sc')
    click(button(card(host, 'skill'), 'Start timer'))
    expect(mocks.navs.at(-1)[0]).toBe('/timer?gym=g_pro&d=' + today + '&lv=sc&part=skill')
  })
  it('hands its time back to the piece it ran, once', async () => {
    program({ [today]: day })
    mocks.search = '?gym=g_pro&d=' + today
    mocks.state = { log: { reps: '52' }, part: 'skill' }
    const host = await open()
    expect(byLabel(card(host, 'skill'), 'Total reps').value).toBe('52')
    expect(card(host, 'wod').querySelector('.td-log')).toBeNull()
    expect(mocks.navs.at(-1)).toEqual(['/home?gym=g_pro&d=' + today, { replace: true }])
  })
})

describe('the session', () => {
  it('counts the pieces logged, marks accessory work done and the session complete', async () => {
    let done = { acc: null, day: null }
    program({ [today]: day }, () => ({ d: today, ...empty, skill: [{ who: kai, mine: true, level: 'rx', result: { reps: 50 } }], done }))
    mocks.answers['POST /api/club/score'] = b => { done = { ...done, [b.part]: { mine: true, type: 'none', result: { done: true }, rpe: b.rpe } }; return { ok: true } }
    const host = await open()
    expect(host.querySelector('.td-prog-t').textContent).toBe('1/4 logged')
    const a = card(host, 'acc')
    click(button(a, 'Mark done'))
    expect(a.textContent).not.toContain('Show it on the leaderboard')
    await save(a, 'Mark done')
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score', { gym: 'g_pro', d: today, today, part: 'acc', result: { done: true }, note: '', public: false }])
    expect(host.querySelector('.td-prog-t').textContent).toBe('2/4 logged')
    click(button(host, 'Mark session complete'))
    const sheet = renderSheet()
    expect(sheet.textContent).toContain('How did the whole session feel?')
    setValue(byLabel(sheet, 'RPE'), '6')
    await save(sheet, 'Mark session complete')
    expect(mocks.posts.at(-1)[1]).toMatchObject({ part: 'day', rpe: 6, public: false })
    expect(button(host, 'Session complete')).toBeTruthy()
    expect(host.querySelector('.td-bar-done')).toBeTruthy()
  })
  it('shows a recovery day as one card, and a rest day with nothing to mark', async () => {
    program({ [today]: { recovery: { text: 'Zone 2 run 30-45 min' } }, [addDays(today, -1)]: { recovery: {} } })
    let host = await open()
    expect([...host.querySelectorAll('.td-label')].map(x => x.textContent)).toEqual(['Recovery'])
    expect(card(host, 'recovery').textContent).toContain('Zone 2 run 30-45 min')
    expect(host.querySelector('.td-prog')).toBeNull()
    expect(button(host, 'Mark session complete')).toBeTruthy()
    mocks.search = '?gym=g_pro&d=' + addDays(today, -1)
    host = await open()
    expect(host.querySelector('.td-label').textContent).toBe('Rest day')
    expect(host.querySelector('.td-bar')).toBeNull()
  })
})

describe('a coach', () => {
  it('sees a draft as one, and the way to the editor', async () => {
    program({ [today]: { ...day, published: false } })
    const host = await open([club('coach')])
    expect(host.textContent).toContain('Draft: members do not see it yet')
    click(byLabel(host, 'Edit this day'))
    expect(mocks.navs.at(-1)).toEqual(['/club/edit/' + today + '?gym=g_pro', undefined])
  })
  it('is offered to program an empty day', async () => {
    program({})
    const host = await open([club('coach')])
    expect(host.textContent).toContain('Write the warm-up, strength, gymnastics, metcon and accessory work for this day.')
    click(button(host, 'Program this day'))
    expect(mocks.navs.at(-1)[0]).toBe('/club/edit/' + today + '?gym=g_pro')
  })
  it('switches between clubs', async () => {
    program({})
    mocks.search = '?gym=g_two'
    const host = await open([club('coach'), { ...club('member'), gym: { id: 'g_two', name: 'Second club' } }])
    expect(host.querySelector('.td-club').textContent).toBe('Second club')
    expect(byLabel(host, 'Switch club')).toBeTruthy()
    expect(mocks.gets.some(p => p.startsWith('/api/club/days?gym=g_two'))).toBe(true)
  })
})
