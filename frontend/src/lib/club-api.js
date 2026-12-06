// DRIVEN club programming (api/club.js): the gym's program and its leaderboard. Only signed-in
// profiles on a server with coaching on reach it; nothing is kept in the store, every screen asks.
// The trial build (VITE_DEMO=1) has no server: it gets a club kept in the browser (club-demo.js).
import { api } from './api.js'
import { t } from './i18n.js'
import { DEMO } from './demo.js'

const demo = () => import('./club-demo.js')

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) })
const q = o => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&')

export const clubOn = (config, user) => DEMO || (!!config?.trainers?.on && !!user)

// The clubs you are in, asked once for every screen that wants them within half a minute.
let clubsAsked = null
export const getClubs = (today, fresh = false) => {
  if (!fresh && clubsAsked && clubsAsked.today === today && Date.now() - clubsAsked.at < 30000) return clubsAsked.p
  const p = DEMO ? demo().then(m => m.demoClubs(today)) : api('/api/club?' + q({ today }))
  clubsAsked = { today, at: Date.now(), p: p.catch(e => { clubsAsked = null; throw e }) }
  try { p.then(r => localStorage.setItem(IN_CLUB, r.clubs?.length ? '1' : '0'), () => {}) } catch { /* private mode */ }
  return clubsAsked.p
}
/** Whether this profile was in a club last time it asked: Home opens on Today without waiting. */
export const IN_CLUB = 'driven_in_club'
export const wasInClub = () => { try { return DEMO || localStorage.getItem(IN_CLUB) === '1' } catch { return DEMO } }
export const forgetClubs = () => { clubsAsked = null }

export const getDays = (gym, from, to, today) => (DEMO ? demo().then(m => m.demoDays(gym, from, to, today)) : api('/api/club/days?' + q({ gym, from, to, today })))
export const saveDay = (gym, d, day) => { forgetClubs(); return DEMO ? demo().then(m => m.demoSaveDay(gym, d, day)) : post('/api/club/day', { gym, d, day }) }
/** When block 1 started (blocks of 4 weeks, the 4th a deload), or null to clear it. */
export const setCycle = (gym, start) => { forgetClubs(); return DEMO ? demo().then(m => m.demoSetCycle(gym, start)) : post('/api/club/cycle', { gym, start }) }
export const getScores = (gym, d, today) => (DEMO ? demo().then(m => m.demoScores(gym, d, today)) : api('/api/club/scores?' + q({ gym, d, today })))
/** Your result: the WOD's, or with `part` a lift's id, 'skill', 'acc' (accessory done) or 'day' (the session complete). */
export const logScore = body => (DEMO ? demo().then(m => m.demoLog(body)) : post('/api/club/score', body))
/** Takes your result back: the WOD's, or with `part` that part's. */
export const deleteScore = (gym, d, part) => (DEMO ? demo().then(m => m.demoDelete(gym, d, part)) : post('/api/club/score/delete', { gym, d, ...(part ? { part } : {}) }))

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
