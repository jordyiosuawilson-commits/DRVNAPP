// DRIVEN club programming (lib/wod.js, lib/club-api.js, api/club.js): the club's day.
//
//   /club?gym=&d=    the week, and the day: warm-up, strength at your own loads (and a button to
//                    start it as a workout), the WOD at each scaling level with your result and
//                    the leaderboard, accessory work. A coach also gets "Program this day".
//
// What a member sees of other people is only the results they made public; a coach sees them all.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtDate, fmtNum, todayISO, weekStartOf, DAYS } from '../lib/format.js'
import { EXIDX } from '../lib/exercises.js'
import { best1RM } from '../lib/onerm.js'
import { exName } from '../lib/trainer-api.js'
import {
  LEVELS, LEVEL_LABEL, formatLine, scoreText, rankScores, isBest, rowLine, loadAt, liftSets, resultFrom, weekOf, addDays, mmss,
} from '../lib/wod.js'
import { clubOn, getClubs, getDays, getScores, logScore, deleteScore, clubError } from '../lib/club-api.js'
import { startClubSession } from '../sheets.jsx'
import { Avatar } from '../components/TrainerMember.jsx'
import { Button, Segmented, Switch, TextField, Row, openSelectSheet } from '../components/ui.jsx'
import EmptyState from '../components/EmptyState.jsx'
import Icon from '../components/Icon.jsx'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const stepOf = unit => (unit === 'lb' ? 5 : 2.5)
const levelsOf = wod => { const l = LEVELS.filter(x => wod?.levels?.[x]); return l.length ? l : ['rx'] }
const firstLevel = (wod, want) => { const l = levelsOf(wod); return l.includes(want) ? want : l.includes('rx') ? 'rx' : l[0] }

function Part({ icon, title, badge, children }) {
  return <section className="club-part">
    <div className="club-part-h"><Icon name={icon} /><h3>{title}</h3>{badge}</div>
    {children}
  </section>
}

function Strength({ day, S, d, today }) {
  const unit = S.unit || 'kg'
  const lifts = day.strength?.lifts || []
  const oneOf = l => (l.ex && EXIDX[l.ex] ? best1RM(S, l.ex)?.est || null : null)
  const startable = lifts.filter(l => l.ex && EXIDX[l.ex] && l.rows?.length)
  const start = () => startClubSession(startable.map(l => ({ id: l.ex, sets: liftSets(l, oneOf(l), stepOf(unit)) })), day.title || t('Strength'))
  return <Part icon="barbell" title={t('Strength')}>
    {lifts.map((l, i) => {
      const one = oneOf(l)
      const asks = l.rows?.some(r => r.pct)
      return <div key={i} className="club-lift">
        <div className="club-lift-n"><b>{l.name || exName(l.ex)}</b>
          {asks && <span className="club-1rm">{one ? t('Your 1RM: {0} {1}', fmtNum(Math.round(one * 2) / 2), unit) : t('No 1RM yet: pick a weight that feels right')}</span>}</div>
        {(l.rows || []).map((r, j) => <div key={j} className="club-row"><span>{rowLine(r)}</span>
          {r.pct && one ? <b>{fmtNum(loadAt(r.pct, one, stepOf(unit)))} {unit}</b> : null}</div>)}
      </div>
    })}
    {day.strength?.note && <p className="club-text dim">{day.strength.note}</p>}
    {startable.length > 0 && d === today && <div className="club-acts"><Button icon="play" onClick={start}>{t('Start the strength')}</Button></div>}
  </Part>
}

function LogSheet({ club, d, today, wod, mine, close, done }) {
  const toast = useUI(s => s.toast)
  const levels = levelsOf(wod)
  const [level, setLevel] = useState(firstLevel(wod, mine?.level || 'rx'))
  const r0 = mine?.result || {}
  const [f, setF] = useState({
    time: r0.sec ? mmss(r0.sec) : '', capped: !!r0.capped, reps: r0.reps ?? '', rounds: r0.rounds ?? '', kg: r0.kg ?? '',
    note: mine?.note || '', team: mine?.team || '',
  })
  const [pub, setPub] = useState(mine ? mine.public !== false : club.public !== false)
  const [busy, setBusy] = useState(false)
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const result = resultFrom(wod.score, f)
  const save = () => {
    if (!result || busy) return
    setBusy(true)
    logScore({ gym: club.gym.id, d, today, level, result, note: f.note, team: f.team, public: pub })
      .then(() => { close(); done(pub); toast(t('Result saved')) })
      .catch(e => toast(clubError(e))).finally(() => setBusy(false))
  }
  const remove = () => deleteScore(club.gym.id, d).then(() => { close(); done(); toast(t('Result removed')) }).catch(e => toast(clubError(e)))
  const num = (k, label) => <TextField inputMode="numeric" value={f[k]} onChange={set(k)} placeholder={label} aria-label={label} />
  return <div className="club-log">
    <h3>{t('Your result')}</h3>
    <div className="muted small">{[wod.name, formatLine(wod)].filter(Boolean).join(' · ')}</div>
    {levels.length > 1 && <Segmented className="club-levels" options={levels.map(l => ({ value: l, label: LEVEL_LABEL[l] }))} value={level} onChange={setLevel} />}
    {wod.score === 'time' && <>
      {!f.capped && <TextField inputMode="decimal" value={f.time} onChange={set('time')} placeholder={t('Time, like 4:50')} aria-label={t('Your time')} />}
      <Row title={t('The time cap stopped me')}><Switch checked={f.capped} onChange={set('capped')} /></Row>
      {f.capped && num('reps', t('Reps done'))}
    </>}
    {wod.score === 'rounds' && <div className="club-in2">{num('rounds', t('Rounds'))}{num('reps', t('Extra reps'))}</div>}
    {wod.score === 'load' && <TextField inputMode="decimal" value={f.kg} onChange={set('kg')} placeholder={t('Load in kg')} aria-label={t('Load in kg')} />}
    {wod.score === 'reps' && num('reps', t('Total reps'))}
    {wod.team > 1 && <TextField value={f.team} onChange={set('team')} maxLength={80} placeholder={t('Who you did it with')} aria-label={t('Who you did it with')} />}
    <TextField value={f.note} onChange={set('note')} maxLength={200} placeholder={t('Note (optional)')} aria-label={t('Note')} />
    <Row title={t('Show it on the leaderboard')} subtitle={pub ? t('Everyone in the club sees it.') : t('Only you and your coaches see it.')}>
      <Switch checked={pub} onChange={setPub} />
    </Row>
    <Button variant="primary" onClick={save} disabled={!result || busy}>{t('Save result')}</Button>
    {mine && <Button variant="ghost" className="danger" onClick={remove}>{t('Remove my result')}</Button>}
  </div>
}

function Leaderboard({ wod, scores, coach }) {
  const ranked = useMemo(() => rankScores(scores || [], wod.score), [scores, wod.score])
  return <div className="club-lb">
    <div className="club-lb-h">{t('Leaderboard')}</div>
    {ranked.map(s => <div key={s.who.id} className={'club-lb-r' + (s.mine ? ' mine' : '')}>
      <span className="club-lb-k">{wod.score === 'none' ? '' : s.rank}</span>
      <Avatar id={s.who.id} name={s.who.name} size={32} />
      <span className="club-lb-m"><b>{s.mine ? t('You') : s.who.name}</b>
        {s.team && <span>{s.team}</span>}
        {s.note && <span className="club-lb-note">{s.note}</span>}</span>
      <span className="club-lb-e">
        {s.public === false && <span className="club-lb-lock" title={t('Private')} aria-label={t('Private')}><Icon name="lock" /></span>}
        <span className={'club-lv lv-' + s.level}>{LEVEL_LABEL[s.level] || s.level}</span>
        <b>{scoreText(s.result, wod.score)}</b>
      </span>
    </div>)}
    {scores && !ranked.length && <p className="club-empty">{t('No results yet. Be the first.')}</p>}
    <p className="club-foot">{coach ? t('You see every result. Members see the public ones and their own.') : t('A result you keep private is seen only by you and your coaches.')}</p>
  </div>
}

function Wod({ club, day, d, today, data, reload, coach }) {
  const openSheet = useUI(s => s.openSheet)
  const wod = day.wod
  const mine = data?.scores?.find(s => s.mine) || null
  const [lv, setLv] = useState(() => firstLevel(wod, mine?.level || 'rx'))
  useEffect(() => { if (mine?.level) setLv(firstLevel(wod, mine.level)) }, [mine?.level])
  const levels = levelsOf(wod)
  const history = data?.history || []
  const pr = mine && isBest(mine, history, wod.score)
  const best = history.length ? rankScores(history.map(h => ({ ...h, who: { name: h.d } })), wod.score)[0] : null
  const log = () => openSheet(close => <LogSheet club={club} d={d} today={today} wod={wod} mine={mine} close={close} done={reload} />)
  return <Part icon="stopwatch" title={wod.name || t('WOD')} badge={wod.benchmark && <span className="club-bm">{t('Benchmark')}</span>}>
    <div className="club-format">{formatLine(wod)}</div>
    {levels.length > 1 && <Segmented className="club-levels" options={levels.map(l => ({ value: l, label: LEVEL_LABEL[l] }))} value={lv} onChange={setLv} />}
    <p className="club-text">{wod.levels?.[lv] || wod.levels?.rx || ''}</p>
    {best && <p className="club-hist"><Icon name="trophy" />{t('Your best before: {0} ({1}, {2})', scoreText(best.result, wod.score), LEVEL_LABEL[best.level] || best.level, fmtDate(best.d))}</p>}
    {mine
      ? <div className="club-mine">
        <span className={'club-lv lv-' + mine.level}>{LEVEL_LABEL[mine.level]}</span>
        <b>{scoreText(mine.result, wod.score)}</b>
        {pr && <span className="club-pr">{t('PR')}</span>}
        <span className="grow" />
        <Button size="sm" variant="plain" onClick={log}>{t('Edit')}</Button>
      </div>
      : d <= today && <div className="club-acts"><Button variant="primary" icon="plus" onClick={log}>{t('Log your result')}</Button></div>}
    {data && <Leaderboard wod={wod} scores={data.scores} coach={coach} />}
  </Part>
}

function WeekStrip({ week, d, days, today, ws, onPick }) {
  return <div className="club-week">
    <button className="iconbtn" onClick={() => onPick(addDays(d, -7))} aria-label={t('Previous week')}><Icon name="chevronLeft" /></button>
    <div className="club-days">
      {week.map(x => <button key={x} className={'club-day' + (x === d ? ' on' : '') + (x === today ? ' today' : '')}
        aria-pressed={x === d} aria-label={fmtDate(x, true)} onClick={() => onPick(x)}>
        <span>{t(DAYS[new Date(x + 'T12:00:00').getDay()])}</span>
        <b>{Number(x.slice(8))}</b>
        <i className={days[x] ? (days[x].published === false ? 'draft' : 'set') : ''} />
      </button>)}
    </div>
    <button className="iconbtn" onClick={() => onPick(addDays(d, 7))} aria-label={t('Next week')}><Icon name="chevronRight" /></button>
  </div>
}

function ClubDay({ clubs, onPublic }) {
  const nav = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  const today = todayISO()
  const params = new URLSearchParams(loc.search)
  const club = clubs.find(c => c.gym.id === params.get('gym')) || clubs[0]
  const d = ISO.test(params.get('d') || '') ? params.get('d') : today
  const ws = weekStartOf(S)
  const week = weekOf(d, ws)
  const coach = club.role === 'coach'
  const [days, setDays] = useState({})
  const [loadedWeek, setLoadedWeek] = useState(null)
  const [err, setErr] = useState(null)
  const [data, setData] = useState(null)
  const weekKey = club.gym.id + week[0]
  const loadWeek = useCallback(() => getDays(club.gym.id, week[0], week[6], today)
    .then(r => { setDays(Object.fromEntries(r.days.map(x => [x.d, x]))); setLoadedWeek(weekKey); setErr(null) })
    .catch(e => setErr(clubError(e))), [weekKey])
  useEffect(() => { loadWeek() }, [loadWeek])
  const day = loadedWeek === weekKey ? days[d] || null : null
  const loadScores = useCallback(() => {
    if (!day?.wod) { setData(null); return }
    getScores(club.gym.id, d, today).then(setData).catch(() => setData({ scores: [], history: [] }))
  }, [club.gym.id, d, !!day?.wod])
  useEffect(() => { loadScores() }, [loadScores])
  const go = x => nav('/club?gym=' + encodeURIComponent(club.gym.id) + '&d=' + x, { replace: true })
  const edit = () => nav('/club/edit/' + d + '?gym=' + encodeURIComponent(club.gym.id))
  const pickClub = () => openSelectSheet({ title: t('Club'), value: club.gym.id, options: clubs.map(c => ({ value: c.gym.id, label: c.gym.name })),
    onChange: v => nav('/club?gym=' + encodeURIComponent(v) + '&d=' + d, { replace: true }) })
  return <div className="club">
    <div className="hdr">
      <div><h1>{club.gym.name}</h1><div className="sub">{fmtDate(d, true)}{coach ? ' · ' + t('You program this club') : ''}</div></div>
      <div className="hdr-actions">
        {clubs.length > 1 && <button className="iconbtn" onClick={pickClub} aria-label={t('Switch club')}><Icon name="swap" /></button>}
      </div>
    </div>
    <WeekStrip week={week} d={d} days={loadedWeek === weekKey ? days : {}} today={today} ws={ws} onPick={go} />
    {err && <p className="tr-empty" role="alert">{err}</p>}
    {coach && loadedWeek === weekKey && <div className="club-coach">
      {day && day.published === false && <span className="club-draft">{t('Draft: members do not see it yet')}</span>}
      <Button size="sm" variant={day ? 'tinted' : 'primary'} icon={day ? 'pencil' : 'plus'} onClick={edit}>{day ? t('Edit this day') : t('Program this day')}</Button>
    </div>}
    {loadedWeek === weekKey && !day && <EmptyState icon="calendar" title={t('Nothing programmed')}
      text={coach ? t('Write the warm-up, strength, WOD and accessory work for this day.') : d > today ? t('Your coach has not put this day up yet.') : t('A rest day, or nothing posted for it.')} />}
    {day && <>
      {day.title && <h2 className="club-title">{day.title}</h2>}
      {day.warmup && <Part icon="flame" title={t('Warm-up')}><p className="club-text">{day.warmup}</p></Part>}
      {(day.strength?.lifts?.length > 0 || day.strength?.note) && <Strength day={day} S={S} d={d} today={today} />}
      {day.wod && <Wod key={d} club={club} day={day} d={d} today={today} data={data} coach={coach}
        reload={pub => { loadScores(); if (typeof pub === 'boolean') onPublic(club.gym.id, pub) }} />}
      {day.accessory && <Part icon="list" title={t('Accessory & skill')}><p className="club-text">{day.accessory}</p></Part>}
    </>}
  </div>
}

export default function Club() {
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  const [clubs, setClubs] = useState(null)
  const [err, setErr] = useState(null)
  const on = clubOn(config, user)
  useEffect(() => { if (on) getClubs(todayISO()).then(r => setClubs(r.clubs || [])).catch(e => setErr(clubError(e))) }, [on])
  if (!config) return <p className="muted small tr-pad">{t('Loading…')}</p>
  if (!on) return <div><div className="hdr"><div><h1>{t('Club')}</h1></div></div>
    <p className="tr-empty">{t('Club programming needs an account on a server with coaching switched on.')}</p></div>
  if (err) return <div><div className="hdr"><div><h1>{t('Club')}</h1></div></div><p className="tr-empty" role="alert">{err}</p></div>
  if (!clubs) return <p className="muted small tr-pad">{t('Loading…')}</p>
  if (!clubs.length) return <div><div className="hdr"><div><h1>{t('Club')}</h1></div></div>
    <EmptyState icon="person" title={t('You are not in a club yet')}
      text={t('Ask your coach for the club code and enter it in Settings, Trainer & gym.')} /></div>
  return <ClubDay clubs={clubs} onPublic={(id, pub) => setClubs(cs => cs.map(c => (c.gym.id === id ? { ...c, public: pub } : c)))} />
}
