// @vitest-environment happy-dom
// DRIVEN's daily check-in for the coach (lib/brand.js coachCheckin): "Something hurts" and a note
// under the four answers, saving it on a rest day, and the line the Home card shows afterwards.
// The suite runs with openGym's answers (test-setup.js), so the switch is flipped here and put back.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FEATURES } from '../lib/brand.js'
import DailyCheckin from './DailyCheckin.jsx'
import { checkinLine } from './CoachCheckinCard.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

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
const byText = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)

let was
beforeEach(() => { was = FEATURES.coachCheckin; document.body.innerHTML = '' })
afterEach(() => { FEATURES.coachCheckin = was; for (const r of roots.splice(0)) act(() => r.unmount()) })

describe('the check-in for the coach', () => {
  it('asks about pain only in DRIVEN', () => {
    FEATURES.coachCheckin = false
    expect(render(<DailyCheckin onDone={() => {}} onSkip={() => {}} />).querySelector('.dfc-pain')).toBeNull()
    FEATURES.coachCheckin = true
    expect(render(<DailyCheckin onDone={() => {}} onSkip={() => {}} />).querySelector('.dfc-pain')).not.toBeNull()
  })

  it('saves "something hurts" on its own, with no workout, and leaves going lighter out', () => {
    FEATURES.coachCheckin = true
    let got = null
    const host = render(<DailyCheckin saveOnly lighter={['load']} onDone={x => { got = x }} onSkip={() => {}} />)
    const save = byText(host, 'Save check-in')
    expect(save.disabled).toBe(true)
    click(host.querySelector('.dfc-pain-t'))
    expect(host.querySelector('.dfc-note').placeholder).toMatch(/Where, and how bad/)
    expect(save.disabled).toBe(false)
    click(save)
    expect(got).toMatchObject({ form: { pain: true }, lighter: null })
    expect(byText(host, 'Cancel')).toBeTruthy()
  })

  it('opens with what was answered earlier today', () => {
    FEATURES.coachCheckin = true
    const host = render(<DailyCheckin saveOnly initial={{ sleep: 4, pain: true, note: 'Left knee' }} onDone={() => {}} onSkip={() => {}} />)
    expect(host.querySelector('.dfc-note').value).toBe('Left knee')
    expect(host.querySelector('.dfc-pain-t').getAttribute('aria-pressed')).toBe('true')
  })

  it('sums today up in a line for the Home card', () => {
    expect(checkinLine({ sleep: 4, energy: 3, sore: null, stress: null, pain: true, note: 'x' })).toBe('Sleep 4 · Energy 3 · Something hurts')
    expect(checkinLine({ sleep: null, energy: null, sore: 2, stress: null, pain: false, note: 'Busy week' })).toBe('Soreness 2 · Note added')
    expect(checkinLine(null)).toBe('')
  })
})
