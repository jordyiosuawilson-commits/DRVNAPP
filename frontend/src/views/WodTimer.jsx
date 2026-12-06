// DRIVEN: the WOD timer (lib/wod-timer.js). A clock for For Time, AMRAP, EMOM, Tabata, intervals or
// a plain stopwatch, the whole screen, with 3-2-1 beeps, a round counter and the screen kept on.
//
//   /timer?gym=&d=&lv=&part=   a piece of the club day (the WOD, or with part=skill gymnastics /
//                        skill, part=strength an EMOM of strength): its clock set the way the
//                        coach wrote it (and still changeable), its text at your level under the
//                        clock, and at the end "Log your result" back on the day (views/Today.jsx)
//                        with the time or the rounds filled in.
//   /timer               on its own (Today, Tools): the last clock you set.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t, tn } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { FORMATS, LEVEL_LABEL, formatLabel, formatLine, mmss, rowLine } from '../lib/wod.js'
import { clockOf, clockAt, clockLength, cuesBetween, resultOfClock, roundsDone, PREP_MS } from '../lib/wod-timer.js'
import { getDays, clubError } from '../lib/club-api.js'
import { beep, chime, vibrate, unlock, prepareAudio } from '../lib/sound.js'
import { useWakeLock } from '../lib/wakelock.js'
import { confirmSheet } from '../sheets.jsx'
import { Section, Row, SelectRow, NumberField, Button } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const KEY = 'driven_wod_timer'
const FIELDS = ['format', 'min', 'every', 'work', 'rest', 'rounds']
const pickClock = w => Object.fromEntries(FIELDS.map(k => [k, k === 'format' ? (FORMATS.includes(w?.format) ? w.format : 'other') : w?.[k] ?? null]))
const lastClock = () => { try { return pickClock(JSON.parse(localStorage.getItem(KEY)) || { format: 'fortime' }) } catch { return pickClock({ format: 'fortime' }) } }
const keepClock = c => { try { localStorage.setItem(KEY, JSON.stringify(c)) } catch { /* private mode */ } }
const clockName = f => (f === 'other' ? t('Stopwatch') : formatLabel(f))

/** The piece of a day the clock runs: the WOD, gymnastics / skill, or strength done on the minute. */
export function pieceOf(day, part) {
  if (!day) return null
  if (part === 'skill') return day.skill || null
  if (part === 'strength') {
    const s = day.strength
    if (!s) return null
    const text = (s.lifts || []).map(l => [l.name || '', ...(l.rows || []).map(rowLine)].filter(Boolean).join(': ')).join('\n')
    return { name: t('Strength'), format: s.format === 'emom' ? 'emom' : 'other', min: s.min ?? null, every: s.every ?? null, levels: { rx: text } }
  }
  return day.wod || null
}

function play(cue, on) {
  if (cue === 'tick') { beep(on, 880, 0.12); vibrate(20) }
  else if (cue === 'go') { beep(on, 1320, 0.32); vibrate([60, 40, 60]) }
  else if (cue === 'rest') { beep(on, 660, 0.25); vibrate(40) }
  else if (cue === 'done') { chime(on, 'chime'); vibrate([120, 60, 120, 60, 200]) }
}

/** The clock's settings, the way the editor writes them (views/ClubEdit.jsx). */
function Setup({ cfg, setCfg }) {
  const set = (k, v) => setCfg(c => ({ ...c, [k]: v }))
  const f = cfg.format
  const num = (k, label, def, decimal = false) => <Row title={label}>
    <NumberField nullable decimal={decimal} value={cfg[k] ?? def ?? null} onChange={v => set(k, v)} aria-label={label} className="field clubed-num" placeholder="–" />
  </Row>
  const c = clockOf(cfg)
  const len = clockLength(c)
  return <Section footer={len ? t('Runs {0}, after a 10 second get ready.', mmss(len)) : t('Counts up until you stop it, after a 10 second get ready.')}>
    <SelectRow title={t('Clock')} value={f} options={FORMATS.map(x => ({ value: x, label: clockName(x) }))} onChange={v => set('format', v)} />
    {f === 'fortime' && num('min', t('Time cap (min)'), null, true)}
    {(f === 'amrap' || f === 'emom') && num('min', t('Length (min)'), f === 'amrap' ? 12 : 10, true)}
    {f === 'emom' && num('every', t('Every (seconds)'), 60)}
    {(f === 'tabata' || f === 'intervals' || f === 'onoff') && <>
      {num('work', t('Work (seconds)'), f === 'tabata' ? 20 : 60)}
      {num('rest', t('Rest (seconds)'), f === 'tabata' ? 10 : 0)}
      {num('rounds', t('Rounds'), f === 'tabata' ? 8 : 5)}
    </>}
  </Section>
}

export default function WodTimer() {
  const nav = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  const params = new URLSearchParams(loc.search)
  const gym = params.get('gym'), d = ISO.test(params.get('d') || '') ? params.get('d') : null
  const fromClub = !!(gym && d)
  const part = ['skill', 'strength'].includes(params.get('part')) ? params.get('part') : 'wod'
  const today = todayISO()
  const [wod, setWod] = useState(null)
  const [err, setErr] = useState(null)
  const [cfg, setCfg] = useState(() => (fromClub ? null : lastClock()))
  const [lv, setLv] = useState(params.get('lv') || 'rx')
  // The run: when the work starts (ms; the get-ready is before it), when it was paused, the
  // rounds tapped and when, and how it ended ({ ms, stopped }) once it has.
  const [run, setRun] = useState(null)
  const [now, setNow] = useState(() => Date.now())
  const heard = useRef(-PREP_MS)
  const sound = S.sound !== false
  const backTo = fromClub ? '/home?gym=' + encodeURIComponent(gym) + '&d=' + d : loc.state?.back || '/home'

  useEffect(() => {
    if (!fromClub) return
    getDays(gym, d, d, today).then(r => { const w = pieceOf(r.days[0], part); setWod(w); setCfg(pickClock(w || { format: 'other' })) })
      .catch(e => { setErr(clubError(e)); setCfg(lastClock()) })
  }, [gym, d])
  useEffect(() => { prepareAudio(sound) }, [])

  const clock = useMemo(() => (cfg ? clockOf(cfg) : null), [cfg])
  const live = !!run && !run.end && run.pausedAt == null
  const ms = run ? (run.end ? run.end.ms : (run.pausedAt ?? now) - run.start) : null
  const at = run && clock ? clockAt(clock, ms) : null
  useWakeLock(live && S.keepAwake !== false)

  useEffect(() => {
    if (!live) return
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [live])
  // Each look at the clock: the sounds since the last one (only the latest after a long sleep),
  // and the end once the clock has run out.
  useEffect(() => {
    if (!live) return
    const m = now - run.start
    const cues = cuesBetween(clock, heard.current, m)
    if (cues.length) play(m - heard.current > 1500 ? cues[cues.length - 1] : cues[0], sound)
    heard.current = m
    if (clockAt(clock, m).phase === 'done') setRun(r => ({ ...r, end: { ms: clockLength(clock) * 1000, stopped: false } }))
  }, [now, live])

  const start = () => {
    unlock(sound)
    if (!fromClub) keepClock(cfg)
    const t0 = Date.now()
    heard.current = -PREP_MS
    setRun({ start: t0 + PREP_MS, pausedAt: null, rounds: 0, laps: [], end: null })
    setNow(t0)
  }
  const pause = () => setRun(r => ({ ...r, pausedAt: Date.now() }))
  const resume = () => { const t1 = Date.now(); setRun(r => ({ ...r, start: r.start + (t1 - r.pausedAt), pausedAt: null })); setNow(t1) }
  const stop = () => { play('done', sound); setRun(r => ({ ...r, end: { ms: Math.max(0, (r.pausedAt ?? Date.now()) - r.start), stopped: true } })) }
  const lap = () => setRun(r => ({ ...r, rounds: r.rounds + 1, laps: [...r.laps, ms] }))
  const unlap = () => setRun(r => ({ ...r, rounds: Math.max(0, r.rounds - 1), laps: r.laps.slice(0, -1) }))
  const leave = () => nav(backTo, { replace: fromClub })
  const close = () => (live || run?.pausedAt != null) && !run?.end
    ? confirmSheet({ title: t('Stop the clock?'), message: t('The time so far is not kept.'), confirmText: t('Stop'), danger: true, onConfirm: leave })
    : leave()
  const logIt = () => nav(backTo, { replace: true, state: { log: resultOfClock(clock, run.end.ms, { rounds: run.rounds, stopped: run.end.stopped }), part } })

  const levels = wod ? ['rxplus', 'rx', 'int', 'sc'].filter(l => wod.levels?.[l]) : []
  const text = wod ? wod.levels?.[lv] || wod.levels?.rx || '' : ''
  const head = <div className="hdr wt-hdr">
    <div><h1>{wod?.name || t('WOD timer')}</h1><div className="sub">{cfg ? (cfg.format === 'other' ? t('Stopwatch') : formatLine({ ...cfg, team: wod?.team })) : ''}</div></div>
    <div className="hdr-actions"><button className="iconbtn" data-back={backTo} onClick={close} aria-label={t('Close')}><Icon name="xmark" /></button></div>
  </div>

  if (!cfg) return <div className="wt">{head}<p className="muted small tr-pad">{t('Loading…')}</p></div>

  if (!run) return <div className="wt wt-setup">
    {head}
    {err && <p className="tr-empty" role="alert">{err}</p>}
    {text && <div className="wt-wod"><p className="club-text">{text}</p></div>}
    <Setup cfg={cfg} setCfg={setCfg} />
    <div className="wt-go"><Button variant="primary" icon="play" onClick={start}>{t('Start the clock')}</Button></div>
  </div>

  const ended = !!run.end
  const phase = ended ? 'done' : at.phase
  const counting = (clock.mode === 'up' || clock.mode === 'down') && phase === 'work'
  const label = phase === 'prep' ? t('Get ready')
    : phase === 'done' ? t('Done')
      : clock.mode === 'steps' ? (phase === 'rest' ? t('Rest') : t('Round {0} of {1}', at.round, at.rounds))
        : clockName(clock.format)
  const sub = phase === 'prep' || ended ? ''
    : clock.mode === 'up' ? (clock.cap ? t('Time cap {0}', mmss(clock.cap)) : '')
      : clock.mode === 'down' ? t('of {0}', mmss(clock.total))
        : at.next ? (at.next.k === 'rest' ? t('Next: rest {0}', mmss(at.next.len)) : t('Next: round {0}', at.next.round)) : t('Last round')
  const big = phase === 'prep' ? String(at.shown) : mmss(at.shown)
  const lastLap = run.laps.length ? run.laps[run.laps.length - 1] - (run.laps[run.laps.length - 2] || 0) : null

  let summary = null
  if (ended) {
    const e = run.end
    if (clock.mode === 'up') summary = clock.cap && e.ms >= clock.cap * 1000 ? [t('Time cap'), mmss(clock.cap)] : [t('Your time'), mmss(Math.max(1, Math.floor(e.ms / 1000)))]
    else if (clock.mode === 'down') summary = [t('Time!'), run.rounds ? tn('{0} round', '{0} rounds', run.rounds) : mmss(clock.total)]
    else { const done = e.stopped ? roundsDone(clock, e.ms) : clock.rounds; summary = [t('Rounds completed'), t('{0} of {1}', done, clock.rounds)] }
  }

  return <div className={'wt-run wt-' + phase + (run.pausedAt != null ? ' wt-paused' : '')}><div className="wt-body">
    {head}
    <div className="wt-clock" role="timer" aria-live="off">
      <div className="wt-label">{run.pausedAt != null ? t('Paused') : label}</div>
      {ended
        ? <><div className={'wt-big' + (/\s/.test(summary[1]) ? ' wt-words' : '')}>{summary[1]}</div><div className="wt-sub">{summary[0]}</div></>
        : <><div className="wt-big">{big}</div><div className="wt-sub">{sub}</div></>}
      {!ended && at.progress != null && <div className="wt-bar"><i style={{ width: Math.min(100, Math.max(0, at.progress * 100)) + '%' }} /></div>}
    </div>

    {counting && !ended && <div className="wt-rounds">
      <button type="button" className="wt-lap" onClick={lap}><b>{run.rounds}</b><span>{t('Tap at the end of each round')}</span></button>
      <div className="wt-lap-row">
        {run.rounds > 0 && <button type="button" className="iconbtn" onClick={unlap} aria-label={t('One round less')}><Icon name="minus" /></button>}
        {lastLap != null && <span className="wt-split">{t('Last round {0}', mmss(Math.round(lastLap / 1000)))}</span>}
      </div>
    </div>}

    {levels.length > 0 && <div className="wt-wod">
      {levels.length > 1 && <div className="wt-lv">{levels.map(l => <button key={l} type="button" className={'club-lv lv-' + l + (l === lv ? ' on' : '')} aria-pressed={l === lv} onClick={() => setLv(l)}>{LEVEL_LABEL[l]}</button>)}</div>}
      <p className="club-text">{text}</p>
    </div>}

    {!ended && <div className="wt-acts">
      {run.pausedAt == null
        ? <Button variant="tinted" icon="pause" onClick={pause}>{t('Pause')}</Button>
        : <Button variant="primary" icon="play" onClick={resume}>{t('Resume')}</Button>}
      {phase !== 'prep' && (clock.mode === 'up'
        ? <Button variant="primary" icon="check" onClick={stop}>{t('Done')}</Button>
        : <Button variant="tinted" icon="stop" onClick={stop}>{t('Stop')}</Button>)}
    </div>}
    {ended && <div className="wt-acts wt-acts-end">
      {fromClub && d <= today && wod && part !== 'strength' && <Button variant="primary" icon="plus" onClick={logIt}>{t('Log your result')}</Button>}
      <Button variant="tinted" icon="repeat" onClick={() => setRun(null)}>{t('Again')}</Button>
      <Button variant="ghost" onClick={leave}>{t('Close')}</Button>
    </div>}
  </div></div>
}
