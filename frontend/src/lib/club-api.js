// DRIVEN club programming (api/club.js): the gym's program and its leaderboard. Only signed-in
// profiles on a server with coaching on reach it; nothing is kept in the store, every screen asks.
import { api } from './api.js'
import { t } from './i18n.js'

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) })
const q = o => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&')

export const clubOn = (config, user) => !!config?.trainers?.on && !!user

export const getClubs = today => api('/api/club?' + q({ today }))
export const getDays = (gym, from, to, today) => api('/api/club/days?' + q({ gym, from, to, today }))
export const saveDay = (gym, d, day) => post('/api/club/day', { gym, d, day })
export const getScores = (gym, d, today) => api('/api/club/scores?' + q({ gym, d, today }))
export const logScore = body => post('/api/club/score', body)
/** Takes your result back: the WOD's, or with `part` a lift's id, that lift's. */
export const deleteScore = (gym, d, part) => post('/api/club/score/delete', { gym, d, ...(part ? { part } : {}) })

/** Why a club request failed, in the app's words. */
export function clubError(e) {
  const code = e?.data?.code
  if (code === 'not-found') return t('You are not in this club any more.')
  if (code === 'no-day') return t('Nothing is programmed for that day.')
  if (code === 'empty') return t('Fill in your result first.')
  if (code === 'no-wod') return t('The coach changed this day. Open it again to see what changed.')
  if (code === 'rate-limited') return t('Slow down a little. Try again in a minute.')
  if (code === 'trainers-off') return t('Coaching is off on this server.')
  return t('Could not reach the server. Check your connection.')
}
