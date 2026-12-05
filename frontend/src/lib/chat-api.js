// DRIVEN chat (api/trainers/chat.js): a coach and each client they train, one thread per pair.
// Only signed-in profiles on a server with TRAINERS on reach this. Nothing is kept in the store:
// a conversation lives in the screen's memory and comes from the server each time.
import { api } from './api.js'
import { t } from './i18n.js'
import { dateLocale } from './i18n-core.js'
import { fmtDate, isoOf } from './format.js'

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) })

export const chatOn = (config, user) => !!config?.trainers?.on && !!user

export const getThreads = () => api('/api/chat/threads')
export const getChat = (withId, after = 0) => api('/api/chat?with=' + encodeURIComponent(withId) + (after ? '&after=' + after : ''))
export const sendChat = (withId, text) => post('/api/chat/send', { with: withId, text })
export const markChatSeen = withId => post('/api/chat/seen', { with: withId })

/** The longest message, as the server cuts it (api/trainers/chat.js TEXT_MAX). */
export const TEXT_MAX = 2000

/** How often an open conversation asks for new messages, and the list on Home. */
export const POLL_MS = 5000
export const HOME_POLL_MS = 60000

/** New messages into the ones already shown: by id, oldest first, a message never twice. */
export function mergeMessages(have, incoming) {
  const byId = new Map((have || []).map(m => [m.id, m]))
  for (const m of incoming || []) if (m && m.id) byId.set(m.id, m)
  return [...byId.values()].sort((a, b) => a.at - b.at)
}

const isoOfMs = ms => isoOf(new Date(ms))

/** The conversation with a date line wherever the day changes: [{ day: 'YYYY-MM-DD' } | { msg }]. */
export function withDayLines(messages) {
  const out = []
  let last = null
  for (const m of messages || []) {
    const day = isoOfMs(m.at)
    if (day !== last) { out.push({ day }); last = day }
    out.push({ msg: m })
  }
  return out
}

/** "Today", "Yesterday" or the date, for a day line. */
export function dayLabel(iso, today) {
  if (iso === today) return t('Today')
  const y = new Date(today + 'T12:00:00'); y.setDate(y.getDate() - 1)
  if (iso === isoOfMs(y.getTime())) return t('Yesterday')
  return fmtDate(iso)
}

/** "14:05", in the app language's clock style. */
export const timeOf = ms => {
  try { return new Date(ms).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) } catch { return '' }
}

/** When a thread last moved, for the list: the time today, the date before. */
export const whenOf = (ms, today) => (isoOfMs(ms) === today ? timeOf(ms) : fmtDate(isoOfMs(ms)))

/** What a thread's last message says, for the list: "You: …" for your own. */
export function lastLine(thread, me) {
  const l = thread?.last
  if (!l) return thread?.role === 'coach' ? t('Say hi to your coach') : t('No messages yet')
  const text = l.ref?.kind === 'workout' && l.from !== me ? t('Note on {0}: {1}', l.ref.name || t('a workout'), l.text) : l.text
  return l.from === me ? t('You: {0}', text) : text
}

/** Why a chat request failed, in the app's words. */
export function chatError(e) {
  const code = e?.data?.code
  if (code === 'not-found') return t('You are not connected any more, so this conversation is closed.')
  if (code === 'rate-limited') return t('Slow down a little. Try again in a minute.')
  if (code === 'empty') return t('Write something first.')
  if (code === 'trainers-off') return t('Chat is off on this server.')
  return t('Could not reach the server. Check your connection.')
}
