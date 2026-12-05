// DRIVEN coach chat, the pure parts (lib/chat-api.js): merging what the server sends into what is
// shown, the day lines, the list's last line, and the error sentences.
import { describe, it, expect } from 'vitest'
import { chatOn, mergeMessages, withDayLines, dayLabel, lastLine, chatError, whenOf, TEXT_MAX } from './chat-api.js'

const at = (iso, hh = 12, mm = 0) => new Date(`${iso}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`).getTime()
const m = (id, iso, hh, from = 'u_kai', text = id) => ({ id, from, text, at: at(iso, hh) })

describe('chat on or off', () => {
  it('needs a signed-in account on a server with coaching on', () => {
    expect(chatOn({ trainers: { on: true } }, { id: 'u1' })).toBe(true)
    expect(chatOn({ trainers: { on: true } }, null)).toBe(false)
    expect(chatOn({}, { id: 'u1' })).toBe(false)
    expect(chatOn(null, { id: 'u1' })).toBe(false)
  })
  it('cuts messages where the server does', () => expect(TEXT_MAX).toBe(2000))
})

describe('merging messages', () => {
  it('keeps each message once, oldest first, whatever order they come in', () => {
    const a = m('a', '2026-12-04', 9), b = m('b', '2026-12-04', 10), c = m('c', '2026-12-05', 8)
    expect(mergeMessages([a, b], [c, b]).map(x => x.id)).toEqual(['a', 'b', 'c'])
    expect(mergeMessages([c], [a]).map(x => x.id)).toEqual(['a', 'c'])
    expect(mergeMessages(null, [a, { text: 'no id' }]).map(x => x.id)).toEqual(['a'])
  })
})

describe('day lines', () => {
  it('puts a line before the first message of each day', () => {
    const rows = withDayLines([m('a', '2026-12-04', 9), m('b', '2026-12-04', 18), m('c', '2026-12-05', 7)])
    expect(rows.map(r => r.day || r.msg.id)).toEqual(['2026-12-04', 'a', 'b', '2026-12-05', 'c'])
    expect(withDayLines([])).toEqual([])
  })
  it('says today and yesterday, and the date before that', () => {
    expect(dayLabel('2026-12-05', '2026-12-05')).toBe('Today')
    expect(dayLabel('2026-12-04', '2026-12-05')).toBe('Yesterday')
    expect(dayLabel('2026-03-01', '2026-03-02')).toBe('Yesterday')
    expect(dayLabel('2026-11-20', '2026-12-05')).not.toMatch(/Today|Yesterday/)
  })
  it('shows the time for a thread that moved today, the date otherwise', () => {
    expect(whenOf(at('2026-12-05', 14, 5), '2026-12-05')).toMatch(/14.05|2.05/)
    expect(whenOf(at('2026-12-01', 14, 5), '2026-12-05')).not.toMatch(/14.05/)
  })
})

describe('the last line in the list', () => {
  it('marks your own message, and names the workout a coach wrote about', () => {
    expect(lastLine({ role: 'client', last: { from: 'u_me', text: 'Nice work', at: 1 } }, 'u_me')).toBe('You: Nice work')
    expect(lastLine({ role: 'coach', last: { from: 'u_coach', text: 'Keep the bar close', at: 1, ref: { kind: 'workout', name: 'Heavy day' } } }, 'u_me'))
      .toBe('Note on Heavy day: Keep the bar close')
  })
  it('invites the first message when there is none', () => {
    expect(lastLine({ role: 'coach', last: null }, 'u_me')).toBe('Say hi to your coach')
    expect(lastLine({ role: 'client', last: null }, 'u_me')).toBe('No messages yet')
  })
})

describe('errors', () => {
  it('names a closed conversation, a burst of messages and an empty one', () => {
    expect(chatError({ data: { code: 'not-found' } })).toMatch(/not connected any more/)
    expect(chatError({ data: { code: 'rate-limited' } })).toMatch(/Slow down/)
    expect(chatError({ data: { code: 'empty' } })).toMatch(/Write something/)
    expect(chatError(new Error('offline'))).toMatch(/Could not reach the server/)
  })
})
