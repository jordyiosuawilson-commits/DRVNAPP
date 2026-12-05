// DRIVEN chat (lib/chat-api.js, api/trainers/chat.js): a coach and each client they train.
//
//   /chat        every conversation, as coach and as client, unread first in line
//   /chat/:id    one conversation
//
// An open conversation asks for new messages every few seconds while the page is visible, and
// marks them read. Messages live in this screen's memory only, never in the store. It looks and
// types like the Coach's chat (coach.css, components/ChatInput.jsx), with the tab bar out of the
// way (App.jsx noTabs).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { fmtDate, todayISO } from '../lib/format.js'
import {
  chatOn, getThreads, getChat, sendChat, markChatSeen, mergeMessages, withDayLines, dayLabel, timeOf,
  lastLine, chatError, whenOf, POLL_MS, TEXT_MAX,
} from '../lib/chat-api.js'
import { Avatar } from '../components/TrainerMember.jsx'
import ChatInput from '../components/ChatInput.jsx'
import EmptyState from '../components/EmptyState.jsx'
import Icon from '../components/Icon.jsx'
import '../coach.css'

/** Runs `fn` every `ms` while the page is visible, and once more when it comes back. */
function usePoll(fn, ms, on = true) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!on) return
    const tick = () => { if (document.visibilityState !== 'hidden') ref.current() }
    const id = setInterval(tick, ms)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [ms, on])
}

const roleLine = role => (role === 'coach' ? t('Your coach') : t('Client'))

function ThreadList({ me }) {
  const nav = useNavigate()
  const [data, setData] = useState(null)
  const [err, setErr] = useState(null)
  const load = useCallback(() => getThreads().then(r => { setData(r); setErr(null) }).catch(e => setErr(chatError(e))), [])
  useEffect(() => { load() }, [load])
  usePoll(load, POLL_MS * 3)
  const threads = data?.threads || []
  const today = todayISO()
  return <div className="dm-list">
    <div className="hdr"><div><h1>{t('Messages')}</h1>
      {threads.length > 0 && <div className="sub">{t('Only the two of you see a conversation.')}</div>}</div></div>
    {err && <p className="tr-empty" role="alert">{err}</p>}
    {data && !threads.length && <EmptyState icon="chat" title={t('No conversations yet')}
      text={t('Once you connect with a coach, or a client connects with you, you can write to each other here.')} />}
    {threads.length > 0 && <div className="dm-threads">
      {threads.map(x => <button key={x.with.id} className={'dm-thread' + (x.unread ? ' unread' : '')} onClick={() => nav('/chat/' + x.with.id)}>
        <Avatar id={x.with.id} name={x.with.name} size={44} />
        <span className="dm-thread-m">
          <span className="dm-thread-t"><b>{x.with.name}</b><span className="dm-thread-r">{roleLine(x.role)}</span></span>
          <span className="dm-thread-s">{lastLine(x, me)}</span>
        </span>
        <span className="dm-thread-e">
          {x.last && <span className="dm-thread-time">{whenOf(x.last.at, today)}</span>}
          {x.unread > 0 && <span className="chat-badge" aria-label={t('{0} unread', x.unread)}>{x.unread > 99 ? '99+' : x.unread}</span>}
        </span>
      </button>)}
    </div>}
  </div>
}

// A message, in the same bubbles as the Coach's chat (coach.css): yours on the right in the accent.
function Bubble({ m, mine, onOpenRef }) {
  return <div className={'msg ' + (mine ? 'user' : 'coach')}>
    <div className="bub">
      {m.ref?.kind === 'workout' && (onOpenRef
        ? <button type="button" className="dm-ref" onClick={onOpenRef}><Icon name="dumbbell" /><span>{m.ref.name || t('Workout')}</span><span className="dm-ref-d">{fmtDate(m.ref.d)}</span></button>
        : <span className="dm-ref"><Icon name="dumbbell" /><span>{m.ref.name || t('Workout')}</span><span className="dm-ref-d">{fmtDate(m.ref.d)}</span></span>)}
      {m.text}
    </div>
    <div className="msg-t">{timeOf(m.at)}</div>
  </div>
}

function Conversation({ id, me }) {
  const nav = useNavigate()
  const loc = useLocation()
  const [head, setHead] = useState(null)        // { with, role }
  const [msgs, setMsgs] = useState([])
  const [theirSeen, setTheirSeen] = useState(0)
  const [err, setErr] = useState(null)
  const [closed, setClosed] = useState(false)
  const [draft, setDraft] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [sending, setSending] = useState(false)
  const endRef = useRef(null)
  const lastAt = useRef(0)

  const fetchNew = useCallback(() => getChat(id, lastAt.current).then(r => {
    setHead({ with: r.with, role: r.role })
    setTheirSeen(r.theirSeen || 0)
    setErr(null)
    if (r.messages?.length) {
      lastAt.current = Math.max(lastAt.current, r.messages[r.messages.length - 1].at)
      setMsgs(have => mergeMessages(have, r.messages))
      if (r.messages.some(m => m.from !== me)) markChatSeen(id).catch(() => {})
    }
  }).catch(e => {
    if (e?.data?.code === 'not-found') setClosed(true)
    setErr(chatError(e))
  }), [id, me])

  useEffect(() => {
    lastAt.current = 0
    setMsgs([]); setHead(null); setClosed(false); setErr(null); setDraft('')
    fetchNew()
  }, [id, fetchNew])
  usePoll(fetchNew, POLL_MS, !closed)
  // Stay at the newest message as they arrive.
  useLayoutEffect(() => { endRef.current?.scrollIntoView?.({ block: 'end' }) }, [msgs.length])

  const send = () => {
    const text = draft.trim()
    if (!text || sending || closed) return
    setSending(true)
    sendChat(id, text).then(r => {
      setDraft(''); setExpanded(false); setErr(null)
      if (r?.message) { lastAt.current = Math.max(lastAt.current, r.message.at); setMsgs(have => mergeMessages(have, [r.message])) }
    }).catch(e => { if (e?.data?.code === 'not-found') setClosed(true); setErr(chatError(e)) })
      .finally(() => setSending(false))
  }
  // Back to where it was opened from (Home, the client's page, Trainer & gym), else the list.
  const backTo = typeof loc.state?.back === 'string' ? loc.state.back : '/chat'
  const back = () => nav(backTo)
  const other = head?.with
  const lastMine = [...msgs].reverse().find(m => m.from === me)
  const today = todayISO()
  // The coach can open the client's dashboard from here; a note on a workout opens it too.
  const openClient = head?.role === 'client' ? () => nav('/trainer/m/' + id) : null
  return <div className="narrow chat dm">
    <div className="chat-hdr">
      <button className="iconbtn" data-back={backTo} onClick={back} aria-label={t('Back')}><Icon name="chevronLeft" /></button>
      {other ? <Avatar id={other.id} name={other.name} size={38} /> : <div className="chat-av"><Icon name="chat" /></div>}
      <div className="grow">
        <h1>{other?.name || t('Messages')}</h1>
        <div className="chat-st">{head ? roleLine(head.role) : t('Loading…')}</div>
      </div>
      {openClient && <button className="iconbtn" onClick={openClient} aria-label={t('Open {0} in your dashboard', other?.name || '')}><Icon name="clipboard" /></button>}
    </div>
    <div className="msgs" aria-live="polite">
      {head && !msgs.length && !closed && <div className="chat-empty">{head.role === 'coach'
        ? t('Questions about your program, how a session went, something that hurts: your coach reads it here.')
        : t('Feedback, check-ins and questions, just between the two of you.')}</div>}
      {withDayLines(msgs).map(x => x.day
        ? <div key={'d' + x.day} className="dm-day"><span>{dayLabel(x.day, today)}</span></div>
        : <Bubble key={x.msg.id} m={x.msg} mine={x.msg.from === me} onOpenRef={openClient} />)}
      {lastMine && msgs[msgs.length - 1] === lastMine && theirSeen >= lastMine.at && <div className="dm-seen">{t('Seen')}</div>}
      <div ref={endRef} />
    </div>
    {err && <p className="dm-err" role="alert">{err}</p>}
    {!closed && <div className="composer">
      <div className={'composer-in' + (expanded ? ' tall' : '')}>
        <ChatInput value={draft} onChange={setDraft} onSend={send} placeholder={other ? t('Message {0}', other.name) : t('Message')}
          disabled={!head} maxLength={TEXT_MAX} expanded={expanded} setExpanded={setExpanded} />
        <button className="send" onClick={send} disabled={!draft.trim() || sending || !head} aria-label={t('Send')}><Icon name="arrowUp" /></button>
      </div>
    </div>}
  </div>
}

export default function Chat() {
  const { id } = useParams()
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  if (!config) return <p className="muted small tr-pad">{t('Loading…')}</p>
  if (!chatOn(config, user)) return <div><div className="hdr"><div><h1>{t('Messages')}</h1></div></div>
    <p className="tr-empty">{t('Messages need an account on a server with coaching switched on.')}</p></div>
  return id ? <Conversation id={id} me={user.id} /> : <ThreadList me={user.id} />
}
