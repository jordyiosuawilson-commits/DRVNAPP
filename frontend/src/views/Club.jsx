// DRIVEN club programming (lib/wod.js, lib/club-api.js, api/club.js): the club's day.
//
//   /club?gym=&d=    the week, and the day: warm-up, strength at your own loads (and a button to
//                    start it as a workout, and a result and leaderboard for each lift the coach
//                    scores), the WOD at each scaling level with the clock (views/WodTimer.jsx),
//                    your result and the leaderboard, accessory work. A coach also gets "Program
//                    this day". Coming back from the clock (state.log) opens the result to log.
//
// How a result is given is the coach's choice (lib/wod.js SCORE_TYPES): the log sheet asks for
// exactly that. What a member sees of other people is only the results they made public; a coach
// sees them all.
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
  LEVELS, LEVEL_LABEL, formatLine, scoreText, scoreTypeLabel, rankScores, isBest, rowLine, loadAt, liftSets, resultFrom, weekOf, addDays, mmss,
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

function Strength({ club, day, S, d, today, data, reload, coach }) {
  const unit = S.unit || 'kg'
  const lifts = day.strength?.lifts || []
  const oneOf = l => (l.ex && EXIDX[l.ex] ? best1RM(S, l.ex)?.est || null : null)
  const startable = lifts.filter(l => l.ex && EXIDX[l.ex] && l.rows?.length)
  const start = () => startClubSession(startable.map(l => ({ id: l.ex, sets: liftSets(l, oneOf(l), stepOf(unit)) })), day.title || t('Strength'))
  return <Part icon="barbell" title={t('Strength')}>
    {lifts.map((l, i) => {
      const one = oneOf(l)
      const asks = l.rows?.some(r => r.pct) || l.score === 'pct'
      return <div key={l.id || i} className="club-lift">
        <div className="club-lift-n"><b>{l.name || exName(l.ex)}</b>
          {asks && <span className="club-1rm">{one ? t('Your 1RM: {0} {1}', fmtNum(Math.round(one * 2) / 2), unit) : t('No 1RM yet: pick a weight that feels right')}</span>}</div>
        {(l.rows || []).map((r, j) => <div key={j} className="club-row"><span>{rowLine(r)}</span>
          {r.pct && one ? <b>{fmtNum(loadAt(r.pct, one, stepOf(unit)))} {unit}</b> : null}</div>)}
        {l.score && <LiftResult club={club} lift={l} d={d} today={today} one={one} unit={unit} scores={data ? data.lifts?.[l.id] || [] : null} reload={reload} coach={coach} />}
      </div>
    })}
    {day.strength?.note && <p className="club-text dim">{day.strength.note}</p>}
    {startable.length > 0 && d === today && <div className="club-acts"><Button icon="play" onClick={start}>{t('Start the strength')}</Button></div>}
  </Part>
}

/** A lift the coach scores: your result and its own leaderboard (no levels). */
function LiftResult({ club, lift, d, today, one, unit, scores, reload, coach }) {
  const openSheet = useUI(s => s.openSheet)
  const mine = scores?.find(s => s.mine) || null
  const log = () => openSheet(close => <ResultSheet title={t('Your result')} sub={[lift.name || exName(lift.ex), scoreTypeLabel(lift.score)].join(' · ')}
    type={lift.score} mine={mine} oneRM={one} unit={unit} publicDefault={club.public !== false} close={close} done={reload}
    save={body => logScore({ gym: club.gym.id, d, today, part: lift.id, ...body })} remove={() => deleteScore(club.gym.id, d, lift.id)} />)
  return <div className="club-lift-score">
    {mine ? <MineRow s={mine} type={lift.score} onEdit={log} levels={false} />
      : d <= today && <div className="club-acts"><Button size="sm" variant="tinted" icon="plus" onClick={log}>{lift.score === 'reps' ? t('Log your reps') : t('Log your weight')}</Button></div>}
    {scores && (scores.length > 0 || coach) && <Leaderboard type={lift.score} scores={scores} coach={coach} levels={false} />}
  </div>
}

/** Your result in a box, with the way to change it. */
function MineRow({ s, type, pr, onEdit, levels = true }) {
  return <div className="club-mine">
    {levels && <span className={'club-lv lv-' + s.level}>{LEVEL_LABEL[s.level]}</span>}
    <b>{scoreText(s.result, type)}</b>
    {pr && <span className="club-pr">{t('PR')}</span>}
    <span className="grow" />
    <Button size="sm" variant="plain" onClick={onEdit}>{t('Edit')}</Button>
  </div>
}

const plainNum = n => String(Math.round(n * 10) / 10)

/**
 * Logging a result, asked for the way the coach chose (`type`): a time (and the reps when the cap
 * stopped you), rounds + reps, reps, rounds completed, a weight (for a percent, worked out against
 * your own 1RM), calories, metres, a longest time, points, or just done. `levels` for a WOD,
 * `team` when it is done in pairs or teams. `prefill` comes from the clock.
 */
function ResultSheet({ title, sub, how, type, levels, level0, team, cap, mine, oneRM, unit = 'kg', publicDefault, prefill, save, remove, close, done }) {
  const toast = useUI(s => s.toast)
  const [level, setLevel] = useState(level0 || 'rx')
  const r0 = mine?.result || {}
  const [f, setF] = useState({
    time: r0.sec ? mmss(r0.sec) : '', capped: !!r0.capped, reps: r0.reps ?? '', rounds: r0.rounds ?? '',
    kg: r0.kg ?? '', pct: r0.kg ? '' : r0.pct ?? '', cal: r0.cal ?? '', m: r0.m ?? '', pts: r0.pts ?? '',
    note: mine?.note || '', team: mine?.team || '', ...(prefill || {}),
  })
  const [pub, setPub] = useState(mine ? mine.public !== false : publicDefault !== false)
  const [busy, setBusy] = useState(false)
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const result = resultFrom(type, f, { oneRM })
  const onSave = () => {
    if (!result || busy) return
    setBusy(true)
    save({ ...(levels ? { level } : {}), result, note: f.note, ...(team ? { team: f.team } : {}), public: pub })
      .then(() => { close(); done(pub); toast(t('Result saved')) })
      .catch(e => toast(clubError(e))).finally(() => setBusy(false))
  }
  const onRemove = () => remove().then(() => { close(); done(); toast(t('Result removed')) }).catch(e => toast(clubError(e)))
  const field = (k, label, mode = 'numeric', aria = label) => <TextField inputMode={mode} value={f[k]} onChange={set(k)} placeholder={label} aria-label={aria} />
  const kgNow = Number(String(f.kg).replace(',', '.'))
  return <div className="club-log">
    <h3>{title}</h3>
    {sub && <div className="muted small">{sub}</div>}
    {how && <p className="club-how"><Icon name="info" />{how}</p>}
    {levels?.length > 1 && <Segmented className="club-levels" options={levels.map(l => ({ value: l, label: LEVEL_LABEL[l] }))} value={level} onChange={setLevel} />}
    {type === 'time' && <>
      {!f.capped && field('time', t('Time, like 4:50'), 'decimal', t('Your time'))}
      {cap && <Row title={t('The time cap stopped me')}><Switch checked={f.capped} onChange={set('capped')} /></Row>}
      {f.capped && field('reps', t('Reps done'))}
    </>}
    {type === 'rounds' && <div className="club-in2">{field('rounds', t('Rounds'))}{field('reps', t('Extra reps'))}</div>}
    {type === 'reps' && field('reps', t('Total reps'))}
    {type === 'completed' && field('rounds', t('Rounds or minutes completed'))}
    {type === 'load' && <>
      {field('kg', t('Weight ({0})', unit), 'decimal')}
      {oneRM > 0 && kgNow > 0 && <p className="club-hint">{t('{0}% of your 1RM', plainNum(kgNow / oneRM * 100))}</p>}
    </>}
    {type === 'pct' && (oneRM > 0
      ? <>{field('kg', t('Weight ({0})', unit), 'decimal')}
        <p className="club-hint">{result ? t('{0}% of your 1RM of {1} {2}', plainNum(result.pct), fmtNum(Math.round(oneRM * 2) / 2), unit) : t('Your 1RM: {0} {1}', fmtNum(Math.round(oneRM * 2) / 2), unit)}</p></>
      : <>{field('pct', t('Percent of your 1RM'), 'decimal')}<p className="club-hint">{t('No 1RM yet, so type the percent you worked at.')}</p></>)}
    {type === 'cal' && field('cal', t('Calories'))}
    {type === 'dist' && field('m', t('Metres'), 'decimal')}
    {type === 'hold' && field('time', t('Longest time, like 1:35'), 'decimal', t('Your longest time'))}
    {type === 'points' && field('pts', t('Points'), 'decimal')}
    {team && <TextField value={f.team} onChange={set('team')} maxLength={80} placeholder={t('Who you did it with')} aria-label={t('Who you did it with')} />}
    <TextField value={f.note} onChange={set('note')} maxLength={200} placeholder={t('Note (optional)')} aria-label={t('Note')} />
    <Row title={t('Show it on the leaderboard')} subtitle={pub ? t('Everyone in the club sees it.') : t('Only you and your coaches see it.')}>
      <Switch checked={pub} onChange={setPub} />
    </Row>
    <Button variant="primary" onClick={onSave} disabled={!result || busy}>{type === 'none' ? t('Mark it done') : t('Save result')}</Button>
    {mine && <Button variant="ghost" className="danger" onClick={onRemove}>{t('Remove my result')}</Button>}
  </div>
}

function Leaderboard({ type, scores, coach, levels = true }) {
  const ranked = useMemo(() => rankScores(scores || [], type), [scores, type])
  return <div className="club-lb">
    <div className="club-lb-h">{t('Leaderboard')}</div>
    {ranked.map(s => <div key={s.who.id} className={'club-lb-r' + (s.mine ? ' mine' : '')}>
      <span className="club-lb-k">{type === 'none' ? '' : s.rank}</span>
      <Avatar id={s.who.id} name={s.who.name} size={32} />
      <span className="club-lb-m"><b>{s.mine ? t('You') : s.who.name}</b>
        {s.team && <span>{s.team}</span>}
        {s.note && <span className="club-lb-note">{s.note}</span>}</span>
      <span className="club-lb-e">
        {s.public === false && <span className="club-lb-lock" title={t('Private')} aria-label={t('Private')}><Icon name="lock" /></span>}
        {levels && <span className={'club-lv lv-' + s.level}>{LEVEL_LABEL[s.level] || s.level}</span>}
        <b>{scoreText(s.result, type)}</b>
      </span>
    </div>)}
    {scores && !ranked.length && <p className="club-empty">{t('No results yet. Be the first.')}</p>}
    <p className="club-foot">{coach ? t('You see every result. Members see the public ones and their own.') : t('A result you keep private is seen only by you and your coaches.')}</p>
  </div>
}

function Wod({ club, day, d, today, data, reload, coach, prefill, onPrefilled }) {
  const openSheet = useUI(s => s.openSheet)
  const nav = useNavigate()
  const wod = day.wod
  const mine = data?.scores?.find(s => s.mine) || null
  const [lv, setLv] = useState(() => firstLevel(wod, mine?.level || 'rx'))
  useEffect(() => { if (mine?.level) setLv(firstLevel(wod, mine.level)) }, [mine?.level])
  const levels = levelsOf(wod)
  const history = data?.history || []
  const pr = mine && isBest(mine, history, wod.score)
  const best = history.length ? rankScores(history.map(h => ({ ...h, who: { name: h.d } })), wod.score)[0] : null
  const log = pre => openSheet(close => <ResultSheet title={t('Your result')} sub={[wod.name, formatLine(wod)].filter(Boolean).join(' · ')} how={wod.scoreNote}
    type={wod.score} levels={levels} level0={firstLevel(wod, mine?.level || lv)} team={wod.team > 1} cap={!!wod.min}
    mine={mine} publicDefault={club.public !== false} prefill={pre} close={close} done={reload}
    save={body => logScore({ gym: club.gym.id, d, today, ...body })} remove={() => deleteScore(club.gym.id, d)} />)
  // Back from the clock with a time or rounds: the result to log, once the day's results are in.
  useEffect(() => { if (prefill && data) { if (d <= today) log(prefill); onPrefilled() } }, [prefill, !!data])
  const clock = () => nav('/timer?gym=' + encodeURIComponent(club.gym.id) + '&d=' + d + '&lv=' + lv)
  return <Part icon="stopwatch" title={wod.name || t('WOD')} badge={wod.benchmark && <span className="club-bm">{t('Benchmark')}</span>}>
    <div className="club-format">{formatLine(wod)}</div>
    {levels.length > 1 && <Segmented className="club-levels" options={levels.map(l => ({ value: l, label: LEVEL_LABEL[l] }))} value={lv} onChange={setLv} />}
    <p className="club-text">{wod.levels?.[lv] || wod.levels?.rx || ''}</p>
    {wod.score !== 'none' && <p className="club-how"><Icon name="info" />{t('Score: {0}', wod.scoreNote || scoreTypeLabel(wod.score))}</p>}
    {best && <p className="club-hist"><Icon name="trophy" />{t('Your best before: {0} ({1}, {2})', scoreText(best.result, wod.score), LEVEL_LABEL[best.level] || best.level, fmtDate(best.d))}</p>}
    {mine && <MineRow s={mine} type={wod.score} pr={pr} onEdit={() => log()} />}
    <div className="club-acts">
      <Button variant="tinted" icon="stopwatch" onClick={clock}>{t('Start the clock')}</Button>
      {!mine && d <= today && <Button variant="primary" icon="plus" onClick={() => log()}>{t('Log your result')}</Button>}
    </div>
    {data && <Leaderboard type={wod.score} scores={data.scores} coach={coach} />}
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
  const scored = !!day?.wod || !!day?.strength?.lifts?.some(l => l.score)
  const loadScores = useCallback(() => {
    if (!scored) { setData(null); return }
    getScores(club.gym.id, d, today).then(setData).catch(() => setData({ scores: [], lifts: {}, history: [] }))
  }, [club.gym.id, d, scored, day?.wod?.score])
  const [prefill, setPrefill] = useState(() => loc.state?.log || null)
  useEffect(() => { loadScores() }, [loadScores])
  const reload = pub => { loadScores(); if (typeof pub === 'boolean') onPublic(club.gym.id, pub) }
  const go = x => nav('/club?gym=' + encodeURIComponent(club.gym.id) + '&d=' + x, { replace: true })
  const edit = () => nav('/club/edit/' + d + '?gym=' + encodeURIComponent(club.gym.id))
  const pickClub = () => openSelectSheet({ title: t('Club'), value: club.gym.id, options: clubs.map(c => ({ value: c.gym.id, label: c.gym.name })),
    onChange: v => nav('/club?gym=' + encodeURIComponent(v) + '&d=' + d, { replace: true }) })
  return <div className="club">
    <div className="hdr">
      <div><h1>{club.gym.name}</h1><div className="sub">{fmtDate(d, true)}{coach ? ' · ' + t('You program this club') : ''}</div></div>
      <div className="hdr-actions">
        <button className="iconbtn" onClick={() => nav('/timer', { state: { back: '/club' + loc.search } })} aria-label={t('WOD timer')}><Icon name="stopwatch" /></button>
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
      {(day.strength?.lifts?.length > 0 || day.strength?.note) && <Strength club={club} day={day} S={S} d={d} today={today} data={data} coach={coach} reload={reload} />}
      {day.wod && <Wod key={d} club={club} day={day} d={d} today={today} data={data} coach={coach} reload={reload}
        prefill={prefill} onPrefilled={() => { setPrefill(null); nav('/club' + loc.search, { replace: true }) }} />}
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
