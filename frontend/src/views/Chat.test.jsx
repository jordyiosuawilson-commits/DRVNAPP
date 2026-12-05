// @vitest-environment happy-dom
// DRIVEN coach chat on screen (views/Chat.jsx, components/CoachChatCard.jsx): the list with what is
// unread, a conversation with day lines, a coach's note on a workout and "Seen", sending, a closed
// conversation, and the card on Home.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({ answers: {}, posts: [], navs: [], params: {}, user: null, config: null }))
vi.mock('../lib/api.js', () => ({
  api: (path, opts) => {
    const key = path.split('?')[0]
    if (opts?.method === 'POST') {
      const body = JSON.parse(opts.body)
      mocks.posts.push([key, body])
      const a = mocks.answers['POST ' + key]
      return a instanceof Error ? Promise.reject(a) : Promise.resolve(typeof a === 'function' ? a(body) : a || { ok: true })
    }
    const a = mocks.answers[key]
    if (a instanceof Error) return Promise.reject(a)
    return a ? Promise.resolve(typeof a === 'function' ? a(path) : a) : Promise.reject(Object.assign(new Error('nope'), { data: { code: 'not-found' } }))
  }
}))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ user: mocks.user, config: mocks.config, S: { lang: 'en' } })
  const useStore = selector => selector ? selector(snap()) : snap()
  useStore.getState = snap
  return { useStore }
})
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ key: 'default', pathname: '/chat' }), useNavigate: () => to => mocks.navs.push(to),
  useParams: () => mocks.params,
}))
vi.mock('../coach.css', () => ({}))

const { default: Chat } = await import('./Chat.jsx')
const { default: CoachChatCard, chatCardText } = await import('../components/CoachChatCard.jsx')

const roots = []
function render(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  act(() => root.render(el))
  return host
}
const settle = () => act(() => new Promise(r => setTimeout(r, 0)))
const click = el => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const type = (el, value) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
const now = Date.now()
const kai = { id: 'u_kai', name: 'Kai' }
const jordy = { id: 'u_jordy', name: 'Jordy' }

beforeEach(() => {
  document.body.innerHTML = ''
  mocks.posts.length = 0; mocks.navs.length = 0
  mocks.params = {}
  mocks.user = { id: 'u_jordy', name: 'Jordy' }
  mocks.config = { trainers: { on: true } }
  mocks.answers = {}
})
afterEach(() => { for (const r of roots.splice(0)) act(() => r.unmount()) })

describe('the list', () => {
  it('shows each conversation with its last line, role and unread count, and opens it', async () => {
    mocks.answers['/api/chat/threads'] = {
      unread: 2,
      threads: [
        { with: kai, role: 'client', unread: 2, last: { from: 'u_kai', text: 'Back is tight today', at: now } },
        { with: { id: 'u_tim', name: 'Tim' }, role: 'client', unread: 0, last: null },
      ],
    }
    const host = render(<Chat />)
    await settle()
    const rows = [...host.querySelectorAll('.dm-thread')]
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('Back is tight today')
    expect(rows[0].textContent).toContain('Client')
    expect(rows[0].querySelector('.chat-badge').textContent).toBe('2')
    expect(rows[1].textContent).toContain('No messages yet')
    click(rows[0])
    expect(mocks.navs).toEqual(['/chat/u_kai'])
  })
  it('says what to do when there is nobody to write to yet', async () => {
    mocks.answers['/api/chat/threads'] = { unread: 0, threads: [] }
    const host = render(<Chat />)
    await settle()
    expect(host.textContent).toContain('No conversations yet')
  })
  it('stays shut without coaching on the server', () => {
    mocks.config = {}
    const host = render(<Chat />)
    expect(host.textContent).toContain('coaching switched on')
  })
})

describe('a conversation', () => {
  const thread = extra => ({
    with: kai, role: 'client', theirSeen: now,
    messages: [
      { id: 'm1', from: 'u_kai', text: 'Back is tight today', at: now - 60000 },
      { id: 'm2', from: 'u_jordy', text: 'Keep the bar closer on the pull', at: now - 1000, ref: { kind: 'workout', id: 'w1', d: '2026-12-05', name: 'DRIVEN Strength' } },
      ...(extra || []),
    ],
  })

  it('shows both sides, the workout a note is about, and that it was seen, then marks it read', async () => {
    mocks.params = { id: 'u_kai' }
    mocks.answers['/api/chat'] = thread()
    const host = render(<Chat />)
    await settle()
    expect(host.querySelector('.chat-hdr h1').textContent).toBe('Kai')
    const bubbles = [...host.querySelectorAll('.msg')]
    expect(bubbles.map(b => b.className)).toEqual(['msg coach', 'msg user'])
    expect(host.querySelector('.dm-day').textContent).toBe('Today')
    expect(host.querySelector('.dm-ref').textContent).toContain('DRIVEN Strength')
    expect(host.querySelector('.dm-seen')).not.toBeNull()
    expect(mocks.posts).toContainEqual(['/api/chat/seen', { with: 'u_kai' }])
    // The coach can jump to the client's dashboard, from the header or the note.
    click(host.querySelector('.dm-ref'))
    expect(mocks.navs).toEqual(['/trainer/m/u_kai'])
  })

  it('sends what was typed and shows it at once', async () => {
    mocks.params = { id: 'u_kai' }
    mocks.answers['/api/chat'] = thread()
    mocks.answers['POST /api/chat/send'] = body => ({ message: { id: 'm3', from: 'u_jordy', text: body.text, at: now } })
    const host = render(<Chat />)
    await settle()
    const box = host.querySelector('.composer textarea')
    type(box, '  How is it now?  ')
    click(host.querySelector('.send'))
    await settle()
    expect(mocks.posts).toContainEqual(['/api/chat/send', { with: 'u_kai', text: 'How is it now?' }])
    expect([...host.querySelectorAll('.msg .bub')].pop().textContent).toBe('How is it now?')
    expect(box.value).toBe('')
  })

  it('a client sees their coach, with no dashboard link', async () => {
    mocks.user = { id: 'u_kai', name: 'Kai' }
    mocks.params = { id: 'u_jordy' }
    mocks.answers['/api/chat'] = { with: jordy, role: 'coach', theirSeen: 0, messages: [] }
    const host = render(<Chat />)
    await settle()
    expect(host.querySelector('.chat-st').textContent).toBe('Your coach')
    expect(host.querySelector('.chat-empty').textContent).toContain('your coach reads it here')
    expect(host.querySelector('[aria-label^="Open"]')).toBeNull()
  })

  it('closes when the connection has ended', async () => {
    mocks.params = { id: 'u_kai' }
    const host = render(<Chat />)
    await settle()
    expect(host.querySelector('.dm-err').textContent).toMatch(/not connected any more/)
    expect(host.querySelector('.composer')).toBeNull()
  })
})

describe('the card on Home', () => {
  it('words: a client and their coach, a coach with several clients, nobody', () => {
    const coach = { with: jordy, role: 'coach', unread: 0, last: null }
    expect(chatCardText([coach], 'u_kai')).toMatchObject({ title: 'Message Jordy', to: '/chat/u_jordy', unread: 0 })
    expect(chatCardText([{ ...coach, unread: 1, last: { from: 'u_jordy', text: 'Nice PR', at: now } }], 'u_kai'))
      .toMatchObject({ title: 'Jordy wrote', sub: 'Nice PR', unread: 1 })
    const clients = [
      { with: kai, role: 'client', unread: 2, last: { from: 'u_kai', text: 'Done', at: now } },
      { with: { id: 'u_tim', name: 'Tim' }, role: 'client', unread: 1, last: { from: 'u_tim', text: 'Sore', at: now - 1 } },
    ]
    expect(chatCardText(clients, 'u_jordy')).toMatchObject({ title: '3 new messages', to: '/chat', unread: 3 })
    expect(chatCardText([], 'u_jordy')).toBeNull()
  })
  it('shows only when there is someone to write to, and opens the conversation', async () => {
    mocks.answers['/api/chat/threads'] = { unread: 0, threads: [] }
    let host = render(<CoachChatCard />)
    await settle()
    expect(host.querySelector('.coach-chat')).toBeNull()
    mocks.user = { id: 'u_kai', name: 'Kai' }
    mocks.answers['/api/chat/threads'] = { unread: 1, threads: [{ with: jordy, role: 'coach', unread: 1, last: { from: 'u_jordy', text: 'How did it go?', at: now } }] }
    host = render(<CoachChatCard />)
    await settle()
    expect(host.querySelector('.coach-chat .chat-badge').textContent).toBe('1')
    click(host.querySelector('.tap-main'))
    expect(mocks.navs).toEqual(['/chat/u_jordy'])
  })
})
