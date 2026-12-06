// @vitest-environment happy-dom
// DRIVEN: the WOD timer on screen (views/WodTimer.jsx), on a fake clock: the get-ready, an AMRAP
// with its round counter, a For Time stopped with Done and handed to the result, Tabata's work and
// rest with their beeps, an EMOM stopped early, pause, and leaving a running clock.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { todayISO } from '../lib/format.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({ answers: {}, navs: [], search: '', state: null, S: {}, sounds: [], wake: [], confirms: [] }))
vi.mock('../lib/api.js', () => ({
  api: path => {
    const a = mocks.answers[path.split('?')[0]]
    return a ? Promise.resolve(typeof a === 'function' ? a(path) : a) : Promise.reject(Object.assign(new Error('nope'), { data: { code: 'not-found' } }))
  },
}))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ S: mocks.S, user: { id: 'u_kai' }, config: { trainers: { on: true } } })
  const useStore = selector => selector ? selector(snap()) : snap()
  useStore.getState = snap
  return { useStore }
})
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ key: 'default', pathname: '/timer', search: mocks.search, state: mocks.state }),
  useNavigate: () => (to, o) => mocks.navs.push([to, o]),
}))
vi.mock('../lib/sound.js', () => ({
  beep: (on, freq) => { if (on) mocks.sounds.push(freq === 880 ? 'tick' : freq === 1320 ? 'go' : freq === 660 ? 'rest' : 'beep') },
  chime: on => { if (on) mocks.sounds.push('done') },
  vibrate: () => {}, unlock: () => {}, prepareAudio: () => {},
}))
vi.mock('../lib/wakelock.js', () => ({ useWakeLock: on => { mocks.wake.push(!!on) } }))
vi.mock('../sheets.jsx', () => ({ confirmSheet: o => mocks.confirms.push(o) }))

const { default: WodTimer } = await import('./WodTimer.jsx')

const roots = []
function render(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  act(() => root.render(el))
  return host
}
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
const tick = ms => act(() => { vi.advanceTimersByTime(ms) })
// Second by second as a phone that is awake sees it: every look at the clock renders on its own.
const live = ms => { for (let i = 0; i < ms; i += 100) act(() => { vi.advanceTimersByTime(100) }) }
const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve() }) }
const big = host => host.querySelector('.wt-big').textContent
const label = host => host.querySelector('.wt-label').textContent
const today = todayISO()

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = ''
  localStorage.clear()
  mocks.answers = {}; mocks.navs.length = 0; mocks.sounds.length = 0; mocks.wake.length = 0; mocks.confirms.length = 0
  mocks.search = ''; mocks.state = null
  mocks.S = { lang: 'en', sound: true, keepAwake: true }
})
afterEach(() => { for (const r of roots.splice(0)) act(() => r.unmount()); vi.useRealTimers() })

describe('on its own', () => {
  it('runs an AMRAP after a 10 second get ready, counts rounds, and keeps the screen on', () => {
    localStorage.setItem('driven_wod_timer', JSON.stringify({ format: 'amrap', min: 1 }))
    const host = render(<WodTimer />)
    expect(host.querySelector('h1').textContent).toBe('WOD timer')
    expect(host.textContent).toContain('Runs 1:00, after a 10 second get ready.')
    click(button(host, 'Start the clock'))
    expect(label(host)).toBe('Get ready')
    expect(big(host)).toBe('10')
    tick(7100)
    expect(mocks.sounds).toEqual(['tick'])
    live(3000)
    expect(mocks.sounds).toEqual(['tick', 'tick', 'tick', 'go'])
    expect(label(host)).toBe('AMRAP')
    expect(big(host)).toBe('1:00')
    expect(host.querySelector('.wt-sub').textContent).toBe('of 1:00')
    expect(mocks.wake.at(-1)).toBe(true)
    tick(20000)
    click(host.querySelector('.wt-lap'))
    tick(25000)
    click(host.querySelector('.wt-lap'))
    expect(host.querySelector('.wt-lap b').textContent).toBe('2')
    expect(host.querySelector('.wt-split').textContent).toBe('Last round 0:25')
    click(host.querySelector('[aria-label="One round less"]'))
    click(host.querySelector('.wt-lap'))
    tick(15000)
    expect(host.querySelector('.wt-run').className).toContain('wt-done')
    expect(big(host)).toBe('2 rounds')
    expect(mocks.sounds.at(-1)).toBe('done')
    expect(mocks.wake.at(-1)).toBe(false)
    // On its own there is nothing to log; Again sets it up anew.
    expect(button(host, 'Log your result')).toBeUndefined()
    click(button(host, 'Again'))
    expect(button(host, 'Start the clock')).toBeTruthy()
  })

  it('pauses without losing time, and stays quiet with sounds off', () => {
    mocks.S.sound = false
    localStorage.setItem('driven_wod_timer', JSON.stringify({ format: 'other' }))
    const host = render(<WodTimer />)
    click(button(host, 'Start the clock'))
    tick(15000)
    expect(label(host)).toBe('Stopwatch')
    expect(big(host)).toBe('0:05')
    click(button(host, 'Pause'))
    expect(label(host)).toBe('Paused')
    tick(60000)
    expect(big(host)).toBe('0:05')
    click(button(host, 'Resume'))
    tick(3000)
    expect(big(host)).toBe('0:08')
    expect(mocks.sounds).toEqual([])
  })

  it('asks before leaving a running clock', () => {
    mocks.state = { back: '/tools' }
    const host = render(<WodTimer />)
    click(button(host, 'Start the clock'))
    click(host.querySelector('[aria-label="Close"]'))
    expect(mocks.confirms).toHaveLength(1)
    expect(mocks.navs).toEqual([])
    mocks.confirms[0].onConfirm()
    expect(mocks.navs).toEqual([['/tools', { replace: false }]])
  })
})

describe('from the club’s WOD', () => {
  const open = async wod => {
    mocks.search = `?gym=g_pro&d=${today}&lv=sc`
    mocks.answers['/api/club/days'] = { days: [{ d: today, wod }] }
    const host = render(<WodTimer />)
    await flush()
    return host
  }

  it('sets the clock the way the coach wrote it, shows the WOD at your level, and hands your time to the result', async () => {
    const host = await open({ name: 'Fran', format: 'fortime', score: 'time', min: 10, levels: { rx: '21-15-9 thrusters 43 kg', sc: '15-12-9 thrusters 20 kg' } })
    expect(host.querySelector('h1').textContent).toBe('Fran')
    expect(host.querySelector('.sub').textContent).toBe('For Time · 10 min cap')
    expect(host.querySelector('.wt-wod').textContent).toContain('15-12-9 thrusters 20 kg')
    click(button(host, 'Start the clock'))
    tick(10000 + 462400)
    expect(big(host)).toBe('7:42')
    expect(host.querySelector('.wt-sub').textContent).toBe('Time cap 10:00')
    click(button(host, 'Done'))
    expect(big(host)).toBe('7:42')
    expect(host.querySelector('.wt-sub').textContent).toBe('Your time')
    click(button(host, 'Log your result'))
    expect(mocks.navs.at(-1)).toEqual([`/home?gym=g_pro&d=${today}`, { replace: true, state: { log: { time: '7:42' }, part: 'wod' } }])
  })

  it('stops a For Time at its cap and hands that over', async () => {
    const host = await open({ name: 'Fran', format: 'fortime', score: 'time', min: 1, levels: { rx: 'x' } })
    click(button(host, 'Start the clock'))
    tick(70000)
    expect(host.querySelector('.wt-sub').textContent).toBe('Time cap')
    click(button(host, 'Log your result'))
    expect(mocks.navs.at(-1)[1].state).toEqual({ log: { capped: true }, part: 'wod' })
  })

  it('runs Tabata through work and rest, beeping at each change', async () => {
    const host = await open({ format: 'tabata', score: 'reps', levels: { rx: 'Air squats' } })
    click(button(host, 'Start the clock'))
    tick(10000)
    expect(label(host)).toBe('Round 1 of 8')
    expect(host.querySelector('.wt-sub').textContent).toBe('Next: rest 0:10')
    expect(host.querySelector('.wt-lap')).toBeNull()
    mocks.sounds.length = 0
    live(20000)
    expect(label(host)).toBe('Rest')
    expect(mocks.sounds).toEqual(['tick', 'tick', 'tick', 'rest'])
    expect(host.querySelector('.wt-run').className).toContain('wt-rest')
    live(10000)
    expect(label(host)).toBe('Round 2 of 8')
    expect(mocks.sounds.at(-1)).toBe('go')
    // 8 × 20 s of work and 7 × 10 s of rest, 3:50 in all: 30 s of it gone.
    tick(200000)
    expect(host.querySelector('.wt-sub').textContent).toBe('Rounds completed')
    expect(big(host)).toBe('8 of 8')
  })

  it('stops an EMOM early and hands over the rounds completed', async () => {
    const host = await open({ format: 'emom', score: 'completed', min: 20, levels: { rx: '5 burpees' } })
    click(button(host, 'Start the clock'))
    tick(10000 + 14 * 60000 + 25000)
    expect(label(host)).toBe('Round 15 of 20')
    click(button(host, 'Stop'))
    expect(big(host)).toBe('14 of 20')
    click(button(host, 'Log your result'))
    expect(mocks.navs.at(-1)[1].state).toEqual({ log: { rounds: '14' }, part: 'wod' })
  })

  it('offers no result for a day still ahead', async () => {
    mocks.search = `?gym=g_pro&d=2099-01-01`
    mocks.answers['/api/club/days'] = { days: [{ d: '2099-01-01', wod: { format: 'other', levels: { rx: 'x' } } }] }
    const host = render(<WodTimer />)
    await flush()
    click(button(host, 'Start the clock'))
    tick(15000)
    click(button(host, 'Done'))
    expect(button(host, 'Log your result')).toBeUndefined()
  })
})
