// DRIVEN Today (lib/today.js, lib/wod.js, lib/club-api.js, api/club.js): the club's day as one
// screen to scroll. The top of the day first (the day, its block and week, its focus), then a card
// per piece: warm-up, strength, gymnastics / skill, the metcon, accessories and cool-down. Each card
// carries its format, its clock, the movements at your scaling level, the coach's notes, the clock
// to start and your result, logged inside the card. A bar at the bottom counts what is logged and
// marks the session complete. A recovery day is one card.
//
//   /home?gym=&d=    a club athlete's Home (App.jsx HomeRoute); /club links land here too.
//
// Coming back from the clock (state.log, state.part) opens that piece's result with the time or
// rounds in it. A coach also gets the way to the editor, and sees every result.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, dateLocale } from '../lib/i18n.js'
import { fmtDate, fmtNum, todayISO, DAYN } from '../lib/format.js'
import { EXIDX } from '../lib/exercises.js'
import { best1RM } from '../lib/onerm.js'
import { exName } from '../lib/trainer-api.js'
import { scoreText, scoreTypeLabel, rankScores, isBest, rowLine, loadAt, liftSets, addDays } from '../lib/wod.js'
import {
  blockWeek, blockLine, cardsOf, pieceChip, strengthChip, pieceMeta, strengthMeta, levelsOf, dayLevels, levelText, linesOf, loggedOf, progressOf, LEVEL_NAME,
} from '../lib/today.js'
import { getDays, getScores, logScore, deleteScore, clubError } from '../lib/club-api.js'
import { startClubSession } from '../sheets.jsx'
import { ResultForm, MineRow, Leaderboard } from '../components/ClubResult.jsx'
import { Button, Segmented, openSelectSheet } from '../components/ui.jsx'
import EmptyState from '../components/EmptyState.jsx'
import Icon from '../components/Icon.jsx'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const LEVEL_KEY = 'driven_level'
const stepOf = unit => (unit === 'lb' ? 5 : 2.5)
const savedLevel = () => { try { return localStorage.getItem(LEVEL_KEY) || 'rx' } catch { return 'rx' } }
const keepLevel = l => { try { localStorage.setItem(LEVEL_KEY, l) } catch { /* private mode */ } }
const MAX_SETS = 30

/** The sets of a lift to log, each with its reps and the load it asks of you: [{ reps, kg }]. */
export function targetsOf(lift, oneRM, step) {
  const out = []
  for (const r of lift?.rows || []) for (let i = 0; i < (r.sets || 1) && out.length < MAX_SETS; i++) out.push({ reps: r.reps || 1, kg: loadAt(r.pct, oneRM, step) })
  return out
}

function Card({ k, label, chip, meta = [], logged, children }) {
  return <section className={'td-card td-' + k + (logged ? ' td-logged' : '')} aria-label={label}>
    <div className="td-card-h">
      <span className="td-label">{label}</span>
      {chip && <span className="td-chip">{chip}</span>}
      <span className="grow" />
      {logged && <span className="td-tick" aria-label={t('Logged')}><Icon name="check" /></span>}
    </div>
    {meta.length > 0 && <div className="td-meta">{meta.map(m => <span key={m}>{m}</span>)}</div>}
    {children}
  </section>
}

const Moves = ({ text }) => <div className="td-moves">{linesOf(text).map((l, i) => <p key={i}>{l}</p>)}</div>
const CoachNote = ({ text }) => (text ? <div className="td-note"><span className="td-note-h"><Icon name="chat" />{t('Coach')}</span><p>{text}</p></div> : null)

/** The others' results on a piece, folded away until asked for. */
function Board({ type, scores, coach, levels }) {
  const [open, setOpen] = useState(false)
  const others = (scores || []).filter(s => !s.mine).length
  if (!scores || (!scores.length && !coach)) return null
  return <div className="td-board">
    <button className="td-board-t" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <Icon name="trophy" /><span>{t('Leaderboard')}</span><span className="td-board-n">{scores.length}</span>
      <span className="grow" /><Icon name={open ? 'chevronUp' : 'chevronDown'} />
    </button>
    {open && <Leaderboard type={type} scores={scores} coach={coach} levels={levels} />}
    {!open && others > 0 && <p className="td-board-peek">{rankScores(scores, type).slice(0, 3).map(s => `${s.rank}. ${s.mine ? t('You') : s.who.name} ${scoreText(s.result, type)}`).join('   ')}</p>}
  </div>
}

/** The strength card: each lift at your own loads, logged set by set. */
function Strength({ ctx, day, form }) {
  const { S, d, today, data, coach, unit, nav, clubId } = ctx
  const s = day.strength
  const lifts = s.lifts || []
  const oneOf = l => (l.ex && EXIDX[l.ex] ? best1RM(S, l.ex)?.est || null : null)
  const startable = lifts.filter(l => l.ex && EXIDX[l.ex] && l.rows?.length)
  const start = () => startClubSession(startable.map(l => ({ id: l.ex, sets: liftSets(l, oneOf(l), stepOf(unit)) })), day.title || t('Strength'))
  const logged = loggedOf(day, data).strength
  return <Card k="strength" label={t('Strength')} chip={strengthChip(s)} meta={strengthMeta(s)} logged={logged}>
    {lifts.map(l => {
      const one = oneOf(l)
      const asks = l.rows?.some(r => r.pct)
      const type = l.score || 'load'
      const scores = data?.lifts?.[l.id] || null
      const mine = scores?.find(x => x.mine) || null
      const targets = type === 'load' ? targetsOf(l, one, stepOf(unit)) : null
      const open = form.open === l.id
      const log = () => form.toggle(l.id)
      return <div key={l.id} className="td-lift">
        <div className="td-lift-h"><b>{l.name || exName(l.ex)}</b>
          {asks && <span className="td-1rm">{one ? t('1RM {0} {1}', fmtNum(Math.round(one * 2) / 2), unit) : t('No 1RM yet')}</span>}</div>
        {(l.rows || []).map((r, j) => {
          const kg = r.pct && one ? loadAt(r.pct, one, stepOf(unit)) : null
          return <div key={j} className="td-row"><span>{rowLine(r)}</span>{kg ? <b>{fmtNum(kg)} {unit}</b> : null}</div>
        })}
        {asks && !one && <p className="td-hint">{t('Pick a weight that feels right. Log a heavy single or a few sets and the app works out your 1RM.')}</p>}
        {open ? <ResultForm className="td-log" type={type} targets={targets} mine={mine} oneRM={one} unit={unit} publicDefault={ctx.club.public !== false}
          pub={!!l.score} close={() => form.toggle(null)} done={ctx.reload}
          saveText={targets?.length > 1 ? t('Save sets') : undefined}
          save={body => logScore({ gym: clubId, d, today, part: l.id, ...body })} remove={() => deleteScore(clubId, d, l.id)} />
          : mine ? <MineRow s={mine} type={type} unit={unit} levels={false} onEdit={log} />
            : d <= today && <div className="td-acts"><Button variant="tinted" icon="plus" onClick={log}>{type === 'load' && targets?.length > 1 ? t('Log your sets') : type === 'reps' ? t('Log your reps') : t('Log your weight')}</Button></div>}
        {l.score && <Board type={type} scores={scores} coach={coach} levels={false} />}
      </div>
    })}
    <CoachNote text={s.note} />
    {(s.format === 'emom' || (startable.length > 0 && d === today)) && <div className="td-acts">
      {s.format === 'emom' && <Button variant="tinted" icon="stopwatch" onClick={() => nav(ctx.clockTo('strength'))}>{t('Start timer')}</Button>}
      {startable.length > 0 && d === today && <Button variant="plain" icon="play" onClick={start}>{t('Start as a workout')}</Button>}
    </div>}
  </Card>
}

/** Gymnastics / skill, or the metcon: the movements at your level, the clock, your result. */
function Piece({ ctx, part, piece, label, form }) {
  const { d, today, data, coach, lv, nav, clubId } = ctx
  const scores = part === 'wod' ? data?.scores : data?.skill
  const mine = scores?.find(s => s.mine) || null
  const { text, level, fallback } = levelText(piece, lv)
  const levels = levelsOf(piece)
  const history = part === 'wod' ? data?.history || [] : []
  const pr = mine && isBest(mine, history, piece.score)
  const best = history.length ? rankScores(history.map(h => ({ ...h, who: { name: h.d } })), piece.score)[0] : null
  const open = form.open === part
  return <Card k={part} label={label} chip={pieceChip(piece)} meta={pieceMeta(piece)} logged={!!mine}>
    {piece.name && <h3 className="td-name">{piece.name}{piece.benchmark && <span className="td-bm">{t('Benchmark')}</span>}</h3>}
    {fallback && <p className="td-fallback">{t('Written for {0} only', LEVEL_NAME[level])}</p>}
    <Moves text={text} />
    {piece.score !== 'none' && <p className="td-score"><Icon name="info" />{t('Score: {0}', piece.scoreNote || scoreTypeLabel(piece.score))}</p>}
    {best && <p className="td-hist"><Icon name="trophy" />{t('Your best before: {0} ({1}, {2})', scoreText(best.result, piece.score), LEVEL_NAME[best.level] || best.level, fmtDate(best.d))}</p>}
    <CoachNote text={piece.note} />
    {open ? <ResultForm className="td-log" type={piece.score} levels={levels} level0={mine?.level || level} team={piece.team > 1} cap={!!piece.min && ['fortime', 'chipper'].includes(piece.format)}
      how={piece.scoreNote} mine={mine} publicDefault={ctx.club.public !== false} prefill={form.prefill} close={() => form.toggle(null)} done={ctx.reload}
      save={body => logScore({ gym: clubId, d, today, ...(part === 'wod' ? {} : { part }), ...body })} remove={() => deleteScore(clubId, d, part === 'wod' ? null : part)} />
      : <>
        {mine && <MineRow s={mine} type={piece.score} pr={pr} onEdit={() => form.toggle(part)} />}
        <div className="td-acts">
          <Button variant="tinted" icon="stopwatch" onClick={() => nav(ctx.clockTo(part))}>{t('Start timer')}</Button>
          {!mine && d <= today && <Button variant="primary" icon="plus" onClick={() => form.toggle(part)}>{piece.score === 'none' ? t('Mark it done') : t('Log result')}</Button>}
        </div>
      </>}
    {piece.score !== 'none' && <Board type={piece.score} scores={scores} coach={coach} levels />}
  </Card>
}

/** Accessories and cool-down: the work, and marking it done. */
function Accessory({ ctx, day, form }) {
  const { d, today, data, clubId } = ctx
  const mine = data?.done?.acc || null
  const open = form.open === 'acc'
  return <Card k="acc" label={t('Accessories & cool-down')} logged={!!mine}>
    <Moves text={day.accessory} />
    {open ? <ResultForm className="td-log" type="none" pub={false} mine={mine} saveText={t('Mark done')} close={() => form.toggle(null)} done={ctx.reload}
      save={body => logScore({ gym: clubId, d, today, part: 'acc', ...body })} remove={() => deleteScore(clubId, d, 'acc')} />
      : mine ? <MineRow s={mine} type="none" levels={false} onEdit={() => form.toggle('acc')} />
        : d <= today && <div className="td-acts"><Button variant="tinted" icon="check" onClick={() => form.toggle('acc')}>{t('Mark done')}</Button></div>}
  </Card>
}

/** The bar at the bottom: what is logged of the day, and the session marked complete. */
function SessionBar({ ctx, day }) {
  const openSheet = useUI(s => s.openSheet)
  const { d, data, clubId, today } = ctx
  const p = progressOf(day, data)
  const mine = data?.done?.day || null
  const complete = () => openSheet(close => <ResultForm title={t('Session complete')} sub={t('How did the whole session feel?')} type="none" pub={false} mine={mine}
    saveText={mine ? t('Save') : t('Mark session complete')} close={close} done={ctx.reload}
    save={body => logScore({ gym: clubId, d, today, part: 'day', ...body })} remove={() => deleteScore(clubId, d, 'day')} />)
  return <div className={'td-bar' + (p.complete ? ' td-bar-done' : '')}>
    {p.total > 0 && <div className="td-prog" aria-label={t('{0} of {1} pieces logged', p.done, p.total)}>
      <div className="td-prog-t"><b>{p.done}/{p.total}</b> {t('logged')}</div>
      <div className="td-prog-bar"><i style={{ width: (p.total ? (p.done / p.total) * 100 : 0) + '%' }} /></div>
    </div>}
    <Button variant={p.complete ? 'tinted' : 'primary'} icon={p.complete ? 'check' : undefined} onClick={complete} className="td-bar-btn">
      {p.complete ? t('Session complete') : t('Mark session complete')}</Button>
  </div>
}

export default function Today({ clubs }) {
  const nav = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  const today = todayISO()
  const unit = S.unit || 'kg'
  const params = new URLSearchParams(loc.search)
  const club = clubs.find(c => c.gym.id === params.get('gym')) || clubs[0]
  const clubId = club.gym.id
  const d = ISO.test(params.get('d') || '') ? params.get('d') : today
  const coach = club.role === 'coach'
  const [day, setDay] = useState(undefined)
  const [err, setErr] = useState(null)
  const [data, setData] = useState(null)
  const [lv, setLvState] = useState(savedLevel)
  const setLv = l => { setLvState(l); keepLevel(l) }
  const [open, setOpen] = useState(null)
  const [prefill, setPrefill] = useState(null)
  const back = useRef(loc.state?.log ? { log: loc.state.log, part: loc.state.part || 'wod' } : null)

  useEffect(() => {
    let live = true
    setDay(undefined); setData(null); setOpen(null); setErr(null)
    getDays(clubId, d, d, today).then(r => { if (live) setDay(r.days.find(x => x.d === d) || null) }).catch(e => { if (live) { setErr(clubError(e)); setDay(null) } })
    return () => { live = false }
  }, [clubId, d])
  const loadScores = useCallback(() => {
    if (!day) { setData(null); return }
    getScores(clubId, d, today).then(setData).catch(() => setData({ scores: [], lifts: {}, skill: [], done: { acc: null, day: null }, history: [] }))
  }, [clubId, d, day])
  useEffect(() => { loadScores() }, [loadScores])
  // Back from the clock: that piece's result to log, once the day's results are in.
  useEffect(() => {
    if (!back.current || !data || !day) return
    const { log, part } = back.current
    back.current = null
    if (d <= today && (part === 'wod' ? day.wod : day.skill)) { setPrefill(log); setOpen(part) }
    nav('/home' + loc.search, { replace: true })
  }, [data, day])

  const levels = useMemo(() => dayLevels(day), [day])
  const shownLv = levels.includes(lv) || !levels.length ? lv : levels.includes('rx') ? 'rx' : levels[0]
  const bw = blockWeek(club.cycle?.start, d)
  const go = x => nav('/home?gym=' + encodeURIComponent(clubId) + '&d=' + x, { replace: true })
  const edit = () => nav('/club/edit/' + d + '?gym=' + encodeURIComponent(clubId))
  const pickClub = () => openSelectSheet({ title: t('Club'), value: clubId, options: clubs.map(c => ({ value: c.gym.id, label: c.gym.name })),
    onChange: v => nav('/home?gym=' + encodeURIComponent(v) + '&d=' + d, { replace: true }) })
  const ctx = {
    S, d, today, data, coach, unit, nav, club, clubId, lv: shownLv, reload: loadScores,
    clockTo: part => '/timer?gym=' + encodeURIComponent(clubId) + '&d=' + d + '&lv=' + shownLv + (part === 'wod' ? '' : '&part=' + part),
  }
  const form = { open, prefill, toggle: k => { setOpen(o => (o === k ? null : k)); setPrefill(null) } }
  const wd = new Date(d + 'T12:00:00')
  const dateLong = wd.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long' })
  const cards = cardsOf(day)

  return <div className="td">
    <header className="td-hdr">
      <div className="td-top">
        <span className="td-club">{club.gym.name}</span>
        <span className="grow" />
        <button className="iconbtn" onClick={() => nav('/me')} aria-label={t('My training')}><Icon name="person" /></button>
        {clubs.length > 1 && <button className="iconbtn" onClick={pickClub} aria-label={t('Switch club')}><Icon name="swap" /></button>}
        {coach && <button className="iconbtn" onClick={edit} aria-label={day ? t('Edit this day') : t('Program this day')}><Icon name={day ? 'pencil' : 'plus'} /></button>}
      </div>
      <div className="td-when">
        <button className="iconbtn td-step" onClick={() => go(addDays(d, -1))} aria-label={t('Previous day')}><Icon name="chevronLeft" /></button>
        <div className="td-date">
          <span className={'td-dayname' + (d === today ? ' now' : '')}>{t(DAYN[wd.getDay()])}{d === today ? ' · ' + t('Today') : ''}</span>
          <h1>{dateLong}</h1>
        </div>
        <button className="iconbtn td-step" onClick={() => go(addDays(d, 1))} aria-label={t('Next day')}><Icon name="chevronRight" /></button>
      </div>
      {bw && <div className={'td-block' + (bw.deload ? ' td-deload' : '')}>{blockLine(bw)}</div>}
      {day?.title && <p className="td-focus">{day.title}</p>}
      {coach && day?.published === false && <span className="club-draft">{t('Draft: members do not see it yet')}</span>}
      {d !== today && <button className="td-back" onClick={() => go(today)}>{t('Back to today')}</button>}
    </header>

    {err && <p className="tr-empty" role="alert">{err}</p>}
    {day === undefined && !err && <p className="muted small tr-pad">{t('Loading…')}</p>}
    {day === null && !err && <EmptyState icon="calendar" title={t('Nothing programmed')}
      text={coach ? t('Write the warm-up, strength, gymnastics, metcon and accessory work for this day.') : d > today ? t('Your coach has not put this day up yet.') : t('A rest day, or nothing posted for it.')}>
      {coach && <Button variant="primary" icon="plus" onClick={edit}>{t('Program this day')}</Button>}
    </EmptyState>}

    {day && levels.length > 1 && <div className="td-scale">
      <Segmented options={levels.map(l => ({ value: l, label: LEVEL_NAME[l] }))} value={shownLv} onChange={setLv} />
    </div>}

    {day && cards.map(c => {
      if (c.key === 'recovery') return <Card key="r" k="recovery" label={c.label} logged={!!data?.done?.day}>
        {day.recovery.text ? <Moves text={day.recovery.text} /> : <p className="td-rest">{t('No training today. Sleep, eat well, move easy.')}</p>}
      </Card>
      if (c.key === 'warmup') return <Card key="w" k="warmup" label={c.label}><Moves text={day.warmup} /></Card>
      if (c.key === 'strength') return <Strength key="s" ctx={ctx} day={day} form={form} />
      if (c.key === 'skill') return <Piece key="k" ctx={ctx} part="skill" piece={day.skill} label={c.label} form={form} />
      if (c.key === 'wod') return <Piece key="m" ctx={ctx} part="wod" piece={day.wod} label={c.label} form={form} />
      if (c.key === 'acc') return <Accessory key="a" ctx={ctx} day={day} form={form} />
      return null
    })}

    {day && d <= today && (!day.recovery || day.recovery.text) && <SessionBar ctx={ctx} day={day} />}
  </div>
}
