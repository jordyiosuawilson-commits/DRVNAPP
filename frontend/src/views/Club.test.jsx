// @vitest-environment happy-dom
// DRIVEN club programming for coaches (views/ClubEdit.jsx) and the card on Home
// (components/ClubCard.jsx): the editor's save, copy and clear, and today's session at each club.
// The day itself, as members and coaches read and log it, is views/Today.test.jsx.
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
const { default: ClubEdit, dayOut } = await import('./ClubEdit.jsx')
const { default: ClubCard, clubCardText } = await import('../components/ClubCard.jsx')
const { forgetClubs } = await import('../lib/club-api.js')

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
  forgetClubs()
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
    // How strength is done goes only when it is not plain sets x reps, with what that way needs.
    expect(dayOut({ ...f, strength: { ...f.strength, format: 'sets', rest: 120, min: 15, every: 90 } }).strength).toEqual({ lifts: [{ ex: '0043', rows: [{ sets: 5, reps: 3, pct: 80 }] }], note: '', rest: 120 })
    expect(dayOut({ ...f, strength: { ...f.strength, format: 'emom', rest: 120, min: 10, every: 120 } }).strength).toMatchObject({ format: 'emom', min: 10, every: 120 })
    expect(dayOut({ ...f, strength: { ...f.strength, format: 'emom', rest: 120 } }).strength.rest).toBeUndefined()
    // Gymnastics only when written; a recovery day is only that, whatever else is in the form.
    expect(dayOut({ ...f, skill: { format: 'emom', score: 'none', scoreNote: 'x', levels: { rx: ' C2B ' } } }).skill).toEqual({ format: 'emom', score: 'none', scoreNote: '', levels: { rx: 'C2B' } })
    expect(dayOut({ ...f, skill: { format: 'emom', levels: { rx: '' } } })).not.toHaveProperty('skill')
    expect(dayOut({ ...f, recovery: { on: true, text: ' Zone 2 ' } })).toEqual({ title: 'T', published: false, recovery: { text: 'Zone 2' } })
  })

  it('writes a new day: a lift at a percentage, the WOD at two levels, saved for members', async () => {
    const host = await open(null)
    expect(host.querySelector('h1').textContent).toBe('Program the day')
    expect(button(host, 'Save the day').disabled).toBe(true)
    expect(button(host, 'Clear the day')).toBeUndefined()
    setValue(byLabel(host, 'Day focus'), 'Heavy Friday')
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
    expect(mocks.navs.at(-1)).toEqual(['/home?gym=g_pro&d=' + today, { replace: true }])
  })

  it('picks how members log the WOD and each lift, with a note on how to score', async () => {
    const host = await open(fran)
    expect(host.textContent).toContain('Members enter their time, or their reps if the cap stops them.')
    setValue(byLabel(host, 'How to score'), 'Your time, or reps at the cap')
    const membersLog = [...host.querySelectorAll('.clubed-lift .lrow')].find(r => r.textContent.startsWith('Members log'))
    expect(membersLog.textContent).toContain('Each set, no leaderboard')
    expect(host.textContent).toContain('Members log the weight of each set. Only they and their coaches see it.')
    click(membersLog)
    const sheet = renderSheet()
    expect([...sheet.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean)).toEqual(expect.arrayContaining(['Each set, no leaderboard', 'Weight lifted', 'Percent of 1RM', 'Total reps']))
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
    expect(byLabel(host, 'Day focus').value).toBe('Team day')
    expect(byLabel(host, 'Rx: the workout as written').value).toBe('Partner chipper')
    expect(useUI.getState().toastMsg).toContain('Copied from')
    click(button(host, 'Clear the day'))
    expect(mocks.confirms.at(-1).confirmText).toBe('Clear the day')
    await act(async () => { await mocks.confirms.at(-1).onConfirm() })
    expect(mocks.posts.at(-1)).toEqual(['/api/club/day', { gym: 'g_pro', d: today, day: null }])
  })

  it('writes gymnastics, the strength format and rest, and coach notes on the metcon', async () => {
    const host = await open(fran)
    const strength = host.querySelector('.clubed-strength')
    click([...strength.querySelectorAll('.lrow')].find(r => r.textContent.startsWith('How it is done')))
    let sheet = renderSheet()
    expect([...sheet.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean)).toEqual(expect.arrayContaining(['Sets × Reps', 'Build to heavy', 'EMOM']))
    click([...sheet.querySelectorAll('button')].find(b => b.textContent.trim() === 'Build to heavy'))
    setValue(byLabel(strength, 'Length (min)'), '15')
    setValue(byLabel(strength, 'Rest between sets (seconds)'), '120')
    const skill = host.querySelector('.clubed-skill')
    expect(byLabel(skill, 'Skill name')).toBeNull()
    click([...skill.querySelectorAll('.lrow')].find(r => r.textContent === 'Add gymnastics or skill work'))
    setValue(byLabel(skill, 'Skill name'), 'Strict pull-ups')
    setValue(byLabel(skill, 'Every (seconds)'), '120')
    setValue(byLabel(skill, 'Length (min)'), '10')
    setValue(byLabel(skill, 'Rx: the workout as written'), '5 strict pull-ups')
    setValue(byLabel(skill, 'Sc (optional): the scaled version'), '8 ring rows')
    setValue(byLabel(skill, 'Coach notes'), 'Dead hang every rep.')
    setValue(byLabel(host.querySelector('.clubed-wod'), 'Coach notes'), 'A sprint. Big sets on the thrusters.')
    await act(async () => { click(button(host, 'Save the day')) })
    await settle()
    const { day } = mocks.posts.at(-1)[1]
    expect(day.strength).toMatchObject({ format: 'build', min: 15, rest: 120, note: 'Rest 2 min' })
    expect(day.skill).toMatchObject({ name: 'Strict pull-ups', format: 'emom', every: 120, min: 10, score: 'completed', note: 'Dead hang every rep.', levels: { rx: '5 strict pull-ups', sc: '8 ring rows' } })
    expect(day.wod).toMatchObject({ name: 'Fran', note: 'A sprint. Big sets on the thrusters.' })
  })

  it('opens gymnastics already written and takes it away', async () => {
    const host = await open({ ...fran, skill: { name: 'HSPU', format: 'emom', every: 120, min: 12, score: 'none', levels: { rx: '5 strict HSPU' } } })
    const skill = host.querySelector('.clubed-skill')
    expect(byLabel(skill, 'Skill name').value).toBe('HSPU')
    click([...skill.querySelectorAll('.lrow')].find(r => r.textContent === 'Remove the gymnastics'))
    expect(byLabel(skill, 'Skill name')).toBeNull()
    await act(async () => { click(button(host, 'Save the day')) })
    await settle()
    expect(mocks.posts.at(-1)[1].day).not.toHaveProperty('skill')
  })

  it('makes a rest or recovery day, keeping the session out of it', async () => {
    const host = await open(fran)
    const rec = host.querySelector('.clubed-recovery')
    click(rec.querySelector('[role="switch"]'))
    expect(host.querySelector('.clubed-strength')).toBeNull()
    expect(host.querySelector('.clubed-wod')).toBeNull()
    expect(host.textContent).toContain('Leave it empty for a full rest day.')
    setValue(byLabel(rec, 'Recovery'), 'Zone 2 run 30-45 min')
    await act(async () => { click(button(host, 'Save the day')) })
    await settle()
    expect(mocks.posts.at(-1)[1].day).toEqual({ title: 'Heavy Friday', published: true, recovery: { text: 'Zone 2 run 30-45 min' } })
  })

  it('saves a plain rest day, and opens one with its switch on', async () => {
    let host = await open(null)
    click(host.querySelector('.clubed-recovery [role="switch"]'))
    expect(button(host, 'Save the day').disabled).toBe(false)
    await act(async () => { click(button(host, 'Save the day')) })
    await settle()
    expect(mocks.posts.at(-1)[1].day).toEqual({ title: '', published: true, recovery: { text: '' } })
    host = await open({ recovery: { text: 'Mobility' }, published: true })
    expect(host.querySelector('.clubed-recovery [role="switch"]').getAttribute('aria-checked')).toBe('true')
    expect(byLabel(host, 'Recovery').value).toBe('Mobility')
  })

  it('sets when block 1 started and shows the block and week of the day', async () => {
    let host = await open(fran)
    let row = host.querySelector('.clubed-block .lrow')
    expect(row.textContent).toContain('Training blocks')
    expect(row.textContent).toContain('Set when block 1 started')
    click(row)
    const start = addDays(today, -21)
    expect(mocks.datePicks.at(-1).label).toBe('When did block 1 start?')
    await act(async () => { await mocks.datePicks.at(-1).onPick(start) })
    await settle()
    expect(mocks.posts.at(-1)).toEqual(['/api/club/cycle', { gym: 'g_pro', start }])
    row = host.querySelector('.clubed-block .lrow')
    expect(row.textContent).toContain('Block 1 · Week 4 · Deload')
    // Another coach, another visit: the club tells the editor where its blocks start.
    forgetClubs()
    mocks.params = { d: today }
    program({ [today]: fran }, [club('coach', { cycle: { start: addDays(today, -28) } })])
    host = render(<ClubEdit />)
    await settle()
    expect(host.querySelector('.clubed-block .lrow').textContent).toContain('Block 2 · Week 1')
  })
})

describe('the card on Home', () => {
  it('reads today’s session, a coach’s empty day, and nothing for a member without one', () => {
    expect(clubCardText(club('member', { today: { d: today, ...fran } }))).toEqual({
      title: 'Heavy Friday', sub: 'For Time · 10 min cap · Warm-up · Strength · Metcon · Accessories', draft: false,
    })
    expect(clubCardText(club('member', { today: { d: today, wod: { name: 'Cindy', format: 'amrap', min: 20, levels: { rx: 'x' } } } })).title).toBe('Cindy')
    expect(clubCardText(club('member', { today: { d: today, warmup: 'Jog' } }))).toEqual({ title: 'Today’s session', sub: 'Warm-up', draft: false })
    expect(clubCardText(club('coach'))).toEqual({ title: 'Nothing programmed today', sub: 'Write today’s session for your club.', edit: true })
    expect(clubCardText(club('member'))).toBeNull()
    expect(clubCardText(club('member', { today: { d: today, skill: { levels: { rx: 'C2B' } }, wod: { format: 'amrap', min: 12, levels: { rx: 'x' } } } })).sub).toBe('AMRAP 12 min · Gymnastics · Metcon')
    expect(clubCardText(club('member', { today: { d: today, recovery: { text: 'Zone 2 run' } } }))).toEqual({ title: 'Recovery', sub: 'Zone 2 run', draft: false })
    expect(clubCardText(club('member', { today: { d: today, recovery: {} } })).title).toBe('Rest day')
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
    expect(mocks.navs.at(-1)[0]).toBe('/home?gym=g_pro')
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
