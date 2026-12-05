// DRIVEN: messages on Home (views/Chat.jsx). A client sees their coach and what is new; a coach sees
// how many of their clients wrote. Shown only once there is someone to write to, and asked again
// every minute while Home is open and the page visible.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t, tn } from '../lib/i18n.js'
import { chatOn, getThreads, lastLine, HOME_POLL_MS } from '../lib/chat-api.js'
import CardHead from './CardHead.jsx'
import Icon from './Icon.jsx'

/** The card's words for a set of threads, or null when there is nobody to write to. */
export function chatCardText(threads, me) {
  if (!threads?.length) return null
  const unread = threads.reduce((n, x) => n + (x.unread || 0), 0)
  const coach = threads.find(x => x.role === 'coach')
  const one = threads.length === 1 ? threads[0] : null
  const newest = threads.find(x => x.last) || null
  const title = unread
    ? (one ? t('{0} wrote', one.with.name) : tn('{0} new message', '{0} new messages', unread))
    : (one && coach ? t('Message {0}', coach.with.name) : t('Messages'))
  const sub = newest ? lastLine(newest, me) : (coach ? t('Questions, feedback, how a session went: your coach reads it here.') : t('Write to your clients'))
  return { title, sub, unread, to: one ? '/chat/' + one.with.id : '/chat' }
}

export default function CoachChatCard() {
  const nav = useNavigate()
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  const on = chatOn(config, user)
  const [threads, setThreads] = useState(null)
  const load = useCallback(() => getThreads().then(r => setThreads(r.threads || [])).catch(() => {}), [])
  useEffect(() => {
    if (!on) return
    load()
    const tick = () => { if (document.visibilityState !== 'hidden') load() }
    const id = setInterval(tick, HOME_POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [on, load])
  const c = on ? chatCardText(threads, user?.id) : null
  if (!c) return null
  return <div className={'card tap-host coach-chat' + (c.unread ? ' unread' : '')}>
    <CardHead icon="chat" tint={c.unread ? 'var(--acc)' : undefined} eyebrow={t('Coach chat')} title={c.title} sub={c.sub}
      open={{ onClick: () => nav(c.to, { state: { back: '/home' } }) }}
      action={c.unread
        ? <span className="chat-badge" aria-label={t('{0} unread', c.unread)}>{c.unread > 99 ? '99+' : c.unread}</span>
        : <Icon name="chevronRight" className="chev" />} />
  </div>
}
