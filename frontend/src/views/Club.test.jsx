// @vitest-environment happy-dom
// DRIVEN club programming on screen (views/Club.jsx, views/ClubEdit.jsx, components/ClubCard.jsx):
// a member's day with their own loads, the WOD at each level, logging a result public or private,
// the leaderboard and a benchmark PR; a coach's draft and the way to the editor; the editor's
// save, copy and clear; and the card on Home.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { addDays } from '../lib/wod.js'
import { exName } from '../lib/trainer-api.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  answers: {}, gets: [], posts: [], navs: [], params: {}, search: '', state: null, user: null, config: null, S: { lang: 'en', unit: 'kg' },
  oneRM: {}, started: [], confirms: [], datePicks: [],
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
  const snap = () => ({ user: mocks.user, config: mocks.config, S: mocks.S })
  const useStore = selector => selector ? selector(snap()) : snap()
  useStore.getState = snap
  return { useStore }
})
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ key: 'default', pathname: '/club', search: mocks.search, state: mocks.state }),
  useNavigate: () => (to, o) => mocks.navs.push([to, o]),
  useParams: () => mocks.params,
}))
vi.mock('../lib/onerm.js', () => ({ best1RM: (S, id) => (mocks.oneRM[id] ? { est: mocks.oneRM[id] } : null) }))
vi.mock('../sheets.jsx', () => ({
  startClubSession: (lifts, name) => mocks.started.push([lifts, name]),
  exercisePicker: onPick => { onPick({ id: '0043' }); return { close() {} } },
  confirmSheet: o => mocks.confirms.push(o),
}))
vi.mock('../components/DateField.jsx', () => ({ datePickerSheet: o => mocks.datePicks.push(o) }))
vi.mock('../coach.css', () => ({}))

const { bindUI } = await import('../components/ui.jsx')
bindUI(useUI)
const { default: Club } = await import('./Club.jsx')
const { default: ClubEdit, dayOut } = await import('./ClubEdit.jsx')
const { default: ClubCard, clubCardText } = await import('../components/ClubCard.jsx')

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
})
const byLabel = (host, label) => host.querySelector(`[aria-label="${label}"]`)

const today = todayISO()
const club = (role = 'member', extra = {}) => ({ gym: { id: 'g_pro', name: 'DRIVEN Pro Club' }, role, public: true, today: null, ...extra })
const fran = {
  title: 'Heavy Friday',
  warmup: '3 rounds: 200 m row, 10 air squats',
  strength: { lifts: [{ ex: '0043', rows: [{ sets: 5, reps: 3, pct: 80 }, { sets: 1, reps: 1, pct: 90 }] }], note: 'Rest 2 min' },
  wod: { name: 'Fran', benchmark: true, format: 'fortime', score: 'time', min: 10, levels: { rx: '21-15-9 thrusters 43 kg, pull-ups', sc: '21-15-9 thrusters 20 kg, ring rows' } },
  accessory: '3 × 12 GHD sit-ups',
  published: true,
}
const kai = { id: 'u_kai', name: 'Kai' }
const mia = { id: 'u_mia', name: 'Mia' }
const tom = { id: 'u_tom', name: 'Tom' }

beforeEach(() => {
  document.body.innerHTML = ''
  for (const k of ['gets', 'posts', 'navs', 'started', 'confirms', 'datePicks']) mocks[k].length = 0
  mocks.params = {}
  mocks.search = ''
  mocks.state = null
  mocks.user = { id: 'u_kai', name: 'Kai' }
  mocks.config = { trainers: { on: true } }
  mocks.S = { lang: 'en', unit: 'kg' }
  mocks.oneRM = {}
  mocks.answers = {}
  useUI.setState({ sheets: [], toastMsg: '' })
})
afterEach(() => { for (const r of roots.splice(0)) act(() => r.unmount()) })

const program = (days, clubs = [club()]) => {
  mocks.answers['/api/club'] = { clubs, today }
  mocks.answers['/api/club/days'] = q => ({ days: Object.entries(days).filter(([d]) => d >= q.get('from') && d <= q.get('to')).map(([d, day]) => ({ d, ...day })) })
}

describe('a member’s day', () => {
  it('shows the parts, the strength at their own loads, and starts it as a workout', async () => {
    program({ [today]: fran })
    mocks.answers['/api/club/scores'] = { d: today, wod: fran.wod, scores: [], history: [] }
    mocks.oneRM['0043'] = 127
    const host = render(<Club />)
    await settle()
    expect(host.querySelector('h1').textContent).toBe('DRIVEN Pro Club')
    expect(host.querySelector('.club-title').textContent).toBe('Heavy Friday')
    expect(host.textContent).toContain('3 rounds: 200 m row')
    expect(host.textContent).toContain(exName('0043'))
    expect(host.textContent).toContain('Your 1RM: 127 kg')
    const rows = [...host.querySelectorAll('.club-row')].map(r => r.textContent)
    expect(rows).toEqual(['5 × 3 @ 80%102.5 kg', '1 × 1 @ 90%115 kg'])
    expect(host.textContent).toContain('Rest 2 min')
    expect(host.textContent).toContain('Accessory & skill')
    expect(host.querySelector('.club-day.on.today')).toBeTruthy()
    click(button(host, 'Start the strength'))
    expect(mocks.started).toEqual([[[{ id: '0043', sets: [...Array(5).fill({ w: 102.5, r: 3 }), { w: 115, r: 1 }] }], 'Heavy Friday']])
  })

  it('asks for a weight that feels right without a 1RM, and starts only today', async () => {
    const tomorrow = addDays(today, 1)
    program({ [today]: { strength: fran.strength }, [tomorrow]: { strength: fran.strength } })
    const host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('No 1RM yet: pick a weight that feels right')
    expect(host.querySelectorAll('.club-row b')).toHaveLength(0)
    mocks.search = '?gym=g_pro&d=' + tomorrow
    const later = render(<Club />)
    await settle()
    expect(later.textContent).toContain(exName('0043'))
    expect(button(later, 'Start the strength')).toBeUndefined()
  })

  it('shows the WOD at each level, the leaderboard in order with the member’s own row, and their best before', async () => {
    program({ [today]: fran })
    mocks.answers['/api/club/scores'] = {
      d: today, wod: fran.wod,
      scores: [
        { who: mia, mine: false, level: 'sc', result: { sec: 200 }, public: true },
        { who: kai, mine: true, level: 'rx', result: { sec: 300 }, public: false, note: 'Unbroken thrusters' },
        { who: tom, mine: false, level: 'rx', result: { capped: true, reps: 80 }, public: true },
      ],
      history: [{ d: '2026-09-04', level: 'rx', result: { sec: 342 } }],
    }
    const host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('Fran')
    expect(host.querySelector('.club-bm').textContent).toBe('Benchmark')
    expect(host.querySelector('.club-format').textContent).toBe('For Time · 10 min cap')
    const wodText = () => host.querySelector('.club-format ~ .club-text').textContent
    expect(wodText()).toContain('pull-ups')
    click(seg(host, 'Sc'))
    expect(wodText()).toContain('ring rows')
    const lb = [...host.querySelectorAll('.club-lb-r')].map(r => [r.querySelector('.club-lb-k').textContent, r.querySelector('.club-lb-m b').textContent, r.querySelector('.club-lb-e').textContent])
    expect(lb).toEqual([['1', 'You', 'Rx5:00'], ['2', 'Tom', 'RxCapped · 80 reps'], ['3', 'Mia', 'Sc3:20']])
    expect(host.querySelector('.club-lb-r.mine .club-lb-lock')).toBeTruthy()
    expect(host.textContent).toContain('Unbroken thrusters')
    expect(host.textContent).toContain('Your best before: 5:42 (Rx,')
    expect(host.querySelector('.club-mine .club-pr').textContent).toBe('PR')
    expect(host.textContent).toContain('A result you keep private is seen only by you and your coaches.')
    expect(button(host, 'Log your result')).toBeUndefined()
  })

  it('logs a result at a level, public by default, and keeps it private when asked', async () => {
    program({ [today]: fran })
    let scores = []
    mocks.answers['/api/club/scores'] = () => ({ d: today, wod: fran.wod, scores, history: [] })
    mocks.answers['POST /api/club/score'] = b => { scores = [{ who: kai, mine: true, level: b.level, result: b.result, public: b.public }]; return { ok: true } }
    const host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('No results yet. Be the first.')
    click(button(host, 'Log your result'))
    let sheet = renderSheet()
    expect(sheet.textContent).toContain('Fran · For Time · 10 min cap')
    click(seg(sheet, 'Sc'))
    expect(button(sheet, 'Save result').disabled).toBe(true)
    setValue(byLabel(sheet, 'Your time'), '4.50')
    expect(sheet.textContent).toContain('Everyone in the club sees it.')
    await act(async () => { click(button(sheet, 'Save result')) })
    await settle()
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score', { gym: 'g_pro', d: today, today, level: 'sc', result: { sec: 290 }, note: '', public: true }])
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(host.querySelector('.club-mine').textContent).toContain('4:50')

    click(button(host, 'Edit'))
    sheet = renderSheet()
    expect(byLabel(sheet, 'Your time').value).toBe('4:50')
    click([...sheet.querySelectorAll('[role="switch"]')].at(-1))
    expect(sheet.textContent).toContain('Only you and your coaches see it.')
    await act(async () => { click(button(sheet, 'Save result')) })
    await settle()
    expect(mocks.posts.at(-1)[1]).toMatchObject({ level: 'sc', result: { sec: 290 }, public: false })

    click(button(host, 'Edit'))
    sheet = renderSheet()
    await act(async () => { click(button(sheet, 'Remove my result')) })
    await settle()
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score/delete', { gym: 'g_pro', d: today }])
  })

  it('logs a capped time, an AMRAP and a team WOD the way each is scored', async () => {
    const amrap = { wod: { format: 'amrap', score: 'rounds', min: 20, team: 2, levels: { rx: 'Cindy, in pairs' } } }
    program({ [today]: amrap })
    mocks.answers['/api/club/scores'] = { d: today, wod: amrap.wod, scores: [], history: [] }
    const host = render(<Club />)
    await settle()
    expect(host.querySelector('.club-format').textContent).toBe('AMRAP 20 min · In pairs')
    expect(host.querySelector('.club-levels')).toBeNull()
    click(button(host, 'Log your result'))
    const sheet = renderSheet()
    setValue(byLabel(sheet, 'Rounds'), '14')
    setValue(byLabel(sheet, 'Extra reps'), '7')
    setValue(byLabel(sheet, 'Who you did it with'), 'Mia')
    await act(async () => { click(button(sheet, 'Save result')) })
    expect(mocks.posts.at(-1)[1]).toMatchObject({ level: 'rx', result: { rounds: 14, reps: 7 }, team: 'Mia' })
  })

  it('says why a day is empty, a future one included, and waits for the coach', async () => {
    program({})
    const host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('A rest day, or nothing posted for it.')
    expect(button(host, 'Program this day')).toBeUndefined()
    mocks.search = '?gym=g_pro&d=' + addDays(today, 2)
    const later = render(<Club />)
    await settle()
    expect(later.textContent).toContain('Your coach has not put this day up yet.')
  })

  it('moves between days and weeks in the address', async () => {
    program({ [today]: fran })
    mocks.answers['/api/club/scores'] = { d: today, wod: fran.wod, scores: [], history: [] }
    const host = render(<Club />)
    await settle()
    click(host.querySelector('[aria-label="Next week"]'))
    expect(mocks.navs.at(-1)).toEqual(['/club?gym=g_pro&d=' + addDays(today, 7), { replace: true }])
    expect(host.querySelectorAll('.club-day')).toHaveLength(7)
    expect(host.querySelector('.club-day.on i').className).toBe('set')
  })
})

describe('every way a coach can ask for a result', () => {
  const logWith = async (wod, fill, extra = {}) => {
    program({ [today]: { wod: { format: 'other', levels: { rx: 'Work' }, ...wod } } })
    mocks.answers['/api/club/scores'] = { d: today, wod, scores: [], lifts: {}, history: [] }
    const host = render(<Club />)
    await settle()
    click(button(host, extra.button || 'Log your result'))
    const sheet = renderSheet()
    for (const [label, value] of fill) setValue(byLabel(sheet, label), value)
    await act(async () => { click(button(sheet, extra.save || 'Save result')) })
    return { host, sheet, body: mocks.posts.at(-1)?.[1] }
  }

  it('shows how to score it, and asks for exactly that', async () => {
    const { host, body } = await logWith({ format: 'intervals', work: 60, rest: 60, rounds: 5, score: 'cal', scoreNote: 'Total calories, all 5 rounds' }, [['Calories', '88']])
    expect(host.querySelector('.club-how').textContent).toBe('Score: Total calories, all 5 rounds')
    expect(body.result).toEqual({ cal: 88 })
  })
  it('takes rounds completed, metres, a longest time and points', async () => {
    expect((await logWith({ format: 'emom', min: 20, score: 'completed' }, [['Rounds or minutes completed', '14']])).body.result).toEqual({ rounds: 14 })
    expect((await logWith({ score: 'dist' }, [['Metres', '2150']])).body.result).toEqual({ m: 2150 })
    expect((await logWith({ score: 'hold' }, [['Your longest time', '1:35']])).body.result).toEqual({ sec: 95 })
    expect((await logWith({ score: 'points' }, [['Points', '87.5']])).body.result).toEqual({ pts: 87.5 })
  })
  it('names the score type when the coach wrote no note, and a WOD that is not scored is marked done', async () => {
    const { host, body } = await logWith({ score: 'none' }, [], { save: 'Mark it done' })
    expect(host.querySelector('.club-how')).toBeNull()
    expect(body.result).toEqual({ done: true })
    const timed = await logWith({ score: 'reps' }, [['Total reps', '120']])
    expect(timed.host.querySelector('.club-how').textContent).toBe('Score: Total reps')
  })
  it('works a weight out as a percent of the athlete’s own 1RM', async () => {
    mocks.oneRM['0043'] = 128
    const day = { strength: { lifts: [{ id: 'lsq', ex: '0043', score: 'pct', rows: [{ sets: 1, reps: 1 }] }] } }
    program({ [today]: day })
    mocks.answers['/api/club/scores'] = { d: today, wod: null, scores: [], lifts: { lsq: [] }, history: [] }
    const host = render(<Club />)
    await settle()
    click(button(host, 'Log your weight'))
    const sheet = renderSheet()
    expect(sheet.querySelector('.club-levels')).toBeNull()
    setValue(byLabel(sheet, 'Weight (kg)'), '105')
    expect(sheet.querySelector('.club-hint').textContent).toBe('82% of your 1RM of 128 kg')
    await act(async () => { click(button(sheet, 'Save result')) })
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score', { gym: 'g_pro', d: today, today, part: 'lsq', result: { pct: 82, kg: 105 }, note: '', public: true }])
  })
})

describe('a scored lift', () => {
  const day = {
    strength: { lifts: [
      { id: 'lsq', ex: '0043', score: 'load', rows: [{ sets: 1, reps: 1 }] },
      { id: 'lpr', name: 'Strict press', rows: [{ sets: 5, reps: 5 }] },
    ] },
    wod: fran.wod,
  }
  it('has its own result and leaderboard, without levels, apart from the WOD', async () => {
    program({ [today]: day })
    mocks.answers['/api/club/scores'] = {
      d: today, wod: fran.wod, history: [],
      scores: [{ who: mia, mine: false, level: 'rx', result: { sec: 400 }, public: true }],
      lifts: { lsq: [{ who: kai, mine: true, result: { kg: 140 }, public: true }, { who: mia, mine: false, result: { kg: 150 }, public: true }] },
    }
    const host = render(<Club />)
    await settle()
    const lift = host.querySelector('.club-lift-score')
    expect(host.querySelectorAll('.club-lift-score')).toHaveLength(1)
    expect(lift.querySelector('.club-mine').textContent).toContain('140 kg')
    expect(lift.querySelector('.club-mine .club-lv')).toBeNull()
    expect([...lift.querySelectorAll('.club-lb-r')].map(r => r.textContent)).toEqual(['1MMia150 kg', '2KYou140 kg'])
    expect(button(host, 'Log your result')).toBeTruthy()
    click(lift.querySelector('.club-mine button'))
    const sheet = renderSheet()
    expect(byLabel(sheet, 'Weight (kg)').value).toBe('140')
    await act(async () => { click(button(sheet, 'Remove my result')) })
    expect(mocks.posts.at(-1)).toEqual(['/api/club/score/delete', { gym: 'g_pro', d: today, part: 'lsq' }])
  })
  it('loads results for a day with scored lifts and no WOD', async () => {
    program({ [today]: { strength: day.strength } })
    mocks.answers['/api/club/scores'] = { d: today, wod: null, scores: [], lifts: { lsq: [] }, history: [] }
    const host = render(<Club />)
    await settle()
    expect(mocks.gets.some(p => p.startsWith('/api/club/scores'))).toBe(true)
    expect(button(host, 'Log your weight')).toBeTruthy()
  })
})

describe('the clock', () => {
  it('opens from the WOD at the level being read', async () => {
    program({ [today]: fran })
    mocks.answers['/api/club/scores'] = { d: today, wod: fran.wod, scores: [], lifts: {}, history: [] }
    const host = render(<Club />)
    await settle()
    click(seg(host, 'Sc'))
    click(button(host, 'Start the clock'))
    expect(mocks.navs.at(-1)[0]).toBe('/timer?gym=g_pro&d=' + today + '&lv=sc')
  })
  it('hands its time back to log, once', async () => {
    program({ [today]: fran })
    mocks.answers['/api/club/scores'] = { d: today, wod: fran.wod, scores: [], lifts: {}, history: [] }
    mocks.search = '?gym=g_pro&d=' + today
    mocks.state = { log: { time: '7:42' } }
    render(<Club />)
    await settle()
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = renderSheet()
    expect(byLabel(sheet, 'Your time').value).toBe('7:42')
    expect(mocks.navs.at(-1)).toEqual(['/club?gym=g_pro&d=' + today, { replace: true }])
  })
})

describe('a coach', () => {
  it('sees a draft as one, every result, and the way to the editor', async () => {
    mocks.user = { id: 'u_jordy', name: 'Jordy' }
    program({ [today]: { ...fran, published: false } }, [club('coach')])
    mocks.answers['/api/club/scores'] = { d: today, wod: fran.wod, scores: [{ who: kai, mine: false, level: 'rx', result: { sec: 300 }, public: false }], history: [] }
    const host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('You program this club')
    expect(host.textContent).toContain('Draft: members do not see it yet')
    expect(host.querySelector('.club-day.on i').className).toBe('draft')
    expect(host.querySelector('.club-lb-lock')).toBeTruthy()
    expect(host.textContent).toContain('You see every result. Members see the public ones and their own.')
    click(button(host, 'Edit this day'))
    expect(mocks.navs.at(-1)).toEqual(['/club/edit/' + today + '?gym=g_pro', undefined])
  })

  it('is offered to program an empty day', async () => {
    program({}, [club('coach')])
    const host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('Write the warm-up, strength, WOD and accessory work for this day.')
    click(button(host, 'Program this day'))
    expect(mocks.navs.at(-1)[0]).toBe('/club/edit/' + today + '?gym=g_pro')
  })

  it('switches between clubs', async () => {
    program({}, [club('coach'), { ...club('member'), gym: { id: 'g_two', name: 'Second club' } }])
    mocks.search = '?gym=g_two'
    const host = render(<Club />)
    await settle()
    expect(host.querySelector('h1').textContent).toBe('Second club')
    expect(host.querySelector('[aria-label="Switch club"]')).toBeTruthy()
    expect(mocks.gets.some(p => p.startsWith('/api/club/days?gym=g_two'))).toBe(true)
  })
})

describe('without a club', () => {
  it('says how to join, and when coaching is off', async () => {
    mocks.answers['/api/club'] = { clubs: [], today }
    let host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('You are not in a club yet')
    expect(host.textContent).toContain('Ask your coach for the club code')
    mocks.config = { trainers: { on: false } }
    host = render(<Club />)
    await settle()
    expect(host.textContent).toContain('Club programming needs an account on a server with coaching switched on.')
  })
})

describe('the editor', () => {
  const open = async (day, d = today) => {
    mocks.user = { id: 'u_jordy', name: 'Jordy' }
    mocks.params = { d }
    mocks.search = '?gym=g_pro'
    program(day ? { [d]: day } : {}, [club('coach')])
    const host = render(<ClubEdit />)
    await settle()
    return host
  }

  it('leaves empty parts out and keeps numbers as numbers', () => {
    const f = {
      title: 'T', warmup: '', accessory: '', published: false,
      strength: { lifts: [{ ex: null, name: '', rows: [{ sets: 5, reps: 3 }] }, { ex: '0043', rows: [{ sets: 5, reps: 3, pct: 80 }, { sets: 0, reps: 3 }] }], note: '' },
      wod: { name: '', benchmark: false, format: 'amrap', score: 'rounds', min: 12, team: 1, levels: { rxplus: '  ', rx: ' Burpees ', int: '', sc: 'Step-ups' } },
    }
    expect(dayOut(f)).toEqual({
      title: 'T', warmup: '', accessory: '', published: false,
      strength: { lifts: [{ ex: '0043', rows: [{ sets: 5, reps: 3, pct: 80 }] }], note: '' },
      wod: { name: '', benchmark: false, format: 'amrap', score: 'rounds', min: 12, team: 1, levels: { rx: 'Burpees', sc: 'Step-ups' } },
    })
    expect(dayOut({ ...f, wod: { ...f.wod, levels: { rx: '' } } }).wod).toBeNull()
  })

  it('writes a new day: a lift at a percentage, the WOD at two levels, saved for members', async () => {
    const host = await open(null)
    expect(host.querySelector('h1').textContent).toBe('Program the day')
    expect(button(host, 'Save the day').disabled).toBe(true)
    expect(button(host, 'Clear the day')).toBeUndefined()
    setValue(byLabel(host, 'Title'), 'Heavy Friday')
    click([...host.querySelectorAll('.lrow')].find(r => r.textContent === 'Add a lift'))
    click(host.querySelector('.clubed-ex'))
    expect(host.querySelector('.clubed-ex').textContent).toContain(exName('0043'))
    setValue(byLabel(host, 'WOD name'), 'Fran')
    setValue(byLabel(host, 'Rx: the workout as written'), '21-15-9 thrusters, pull-ups')
    setValue(byLabel(host, 'Sc (optional): the scaled version'), '21-15-9 ring rows')
    setValue(byLabel(host, 'Time cap (min)'), '10')
    expect(host.textContent).toContain('Members see it from the day before.')
    await act(async () => { click(button(host, 'Save the day')) })
    await settle()
    const [path, body] = mocks.posts.at(-1)
    expect(path).toBe('/api/club/day')
    expect(body).toMatchObject({
      gym: 'g_pro', d: today,
      day: {
        title: 'Heavy Friday', published: true,
        strength: { lifts: [{ ex: '0043', name: '', rows: [{ sets: 5, reps: 3, pct: 75 }] }] },
        wod: { name: 'Fran', format: 'fortime', score: 'time', min: 10, team: 1, levels: { rx: '21-15-9 thrusters, pull-ups', sc: '21-15-9 ring rows' } },
      },
    })
    expect(mocks.navs.at(-1)).toEqual(['/club?gym=g_pro&d=' + today, { replace: true }])
  })

  it('picks how members log the WOD and each lift, with a note on how to score', async () => {
    const host = await open(fran)
    expect(host.textContent).toContain('Members enter their time, or their reps if the cap stops them.')
    setValue(byLabel(host, 'How to score'), 'Your time, or reps at the cap')
    const membersLog = [...host.querySelectorAll('.clubed-lift .lrow')].find(r => r.textContent.startsWith('Members log'))
    expect(membersLog.textContent).toContain('Nothing')
    click(membersLog)
    const sheet = renderSheet()
    expect([...sheet.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean)).toEqual(expect.arrayContaining(['Nothing', 'Weight lifted', 'Percent of 1RM', 'Total reps']))
    click([...sheet.querySelectorAll('button')].find(b => b.textContent.trim() === 'Percent of 1RM'))
    expect(host.textContent).toContain('It gets its own leaderboard.')
    await act(async () => { click(button(host, 'Save the day')) })
    await settle()
    const { day } = mocks.posts.at(-1)[1]
    expect(day.strength.lifts[0]).toMatchObject({ ex: '0043', score: 'pct', id: expect.stringMatching(/^l[0-9a-f]{8}$/) })
    expect(day.wod.scoreNote).toBe('Your time, or reps at the cap')
  })

  it('opens a day already written and saves it as a draft', async () => {
    const host = await open(fran)
    expect(byLabel(host, 'WOD name').value).toBe('Fran')
    expect(button(host, 'Clear the day')).toBeTruthy()
    const draftSwitch = [...host.querySelectorAll('.lrow')].find(r => r.textContent.startsWith('Members can see it')).querySelector('[role="switch"]')
    click(draftSwitch)
    expect(host.textContent).toContain('Only coaches see a draft.')
    await act(async () => { click(button(host, 'Save the day')) })
    await settle()
    expect(mocks.posts.at(-1)[1].day.published).toBe(false)
  })

  it('copies another day in and asks before clearing', async () => {
    const host = await open(fran)
    const other = addDays(today, -7)
    mocks.answers['/api/club/days'] = q => ({ days: q.get('from') === other ? [{ d: other, title: 'Team day', wod: { format: 'amrap', score: 'rounds', min: 30, team: 3, levels: { rx: 'Partner chipper' } }, published: true }] : [{ d: today, ...fran }] })
    click([...host.querySelectorAll('.lrow')].find(r => r.textContent.includes('Start from another day')))
    await act(async () => { mocks.datePicks.at(-1).onPick(other) })
    await settle()
    expect(byLabel(host, 'Title').value).toBe('Team day')
    expect(byLabel(host, 'Rx: the workout as written').value).toBe('Partner chipper')
    expect(useUI.getState().toastMsg).toContain('Copied from')
    click(button(host, 'Clear the day'))
    expect(mocks.confirms.at(-1).confirmText).toBe('Clear the day')
    await act(async () => { await mocks.confirms.at(-1).onConfirm() })
    expect(mocks.posts.at(-1)).toEqual(['/api/club/day', { gym: 'g_pro', d: today, day: null }])
  })
})

describe('the card on Home', () => {
  it('reads today’s session, a coach’s empty day, and nothing for a member without one', () => {
    expect(clubCardText(club('member', { today: { d: today, ...fran } }))).toEqual({
      title: 'Heavy Friday', sub: 'For Time · 10 min cap · Warm-up · Strength · WOD · Accessory', draft: false,
    })
    expect(clubCardText(club('member', { today: { d: today, wod: { name: 'Cindy', format: 'amrap', min: 20, levels: { rx: 'x' } } } })).title).toBe('Cindy')
    expect(clubCardText(club('member', { today: { d: today, warmup: 'Jog' } }))).toEqual({ title: 'Today’s session', sub: 'Warm-up', draft: false })
    expect(clubCardText(club('coach'))).toEqual({ title: 'Nothing programmed today', sub: 'Write today’s session for your club.', edit: true })
    expect(clubCardText(club('member'))).toBeNull()
  })

  it('shows a card per club and opens the day or the editor', async () => {
    mocks.answers['/api/club'] = { clubs: [club('member', { today: { d: today, ...fran, published: false } }), { ...club('coach'), gym: { id: 'g_two', name: 'Second club' } }], today }
    const host = render(<ClubCard />)
    await settle()
    const cards = host.querySelectorAll('.club-card')
    expect(cards).toHaveLength(2)
    expect(cards[0].textContent).toContain('DRIVEN Pro Club · draft')
    expect(cards[0].textContent).toContain('Heavy Friday')
    click(cards[0].querySelector('button, [role="button"], a') || cards[0].querySelector('.card-head'))
    expect(mocks.navs.at(-1)[0]).toBe('/club?gym=g_pro')
    click(cards[1].querySelector('button, [role="button"], a') || cards[1].querySelector('.card-head'))
    expect(mocks.navs.at(-1)[0]).toBe('/club/edit/' + today + '?gym=g_two')
  })

  it('stays away when coaching is off or the profile is in no club', async () => {
    mocks.answers['/api/club'] = { clubs: [], today }
    let host = render(<ClubCard />)
    await settle()
    expect(host.innerHTML).toBe('')
    mocks.config = { trainers: { on: false } }
    host = render(<ClubCard />)
    await settle()
    expect(host.innerHTML).toBe('')
    expect(mocks.gets.filter(p => p.startsWith('/api/club?'))).toHaveLength(1)
  })
})
