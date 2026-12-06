// DRIVEN club programming: the coach writes a day (api/club.js POST /api/club/day), in the order
// athletes read it on Today (views/Today.jsx).
//
//   /club/edit/:d?gym=   the day's focus; a rest or recovery day; warm-up; strength (how it is
//                        done, sets x reps, building to heavy or on the minute, the rest and the
//                        window; catalogue lifts in rows of sets x reps @ % of each athlete's 1RM);
//                        gymnastics / skill and the metcon (format and clock, how it is scored, the
//                        text for Rx+, Rx, Int and Sc, pairs or teams, benchmark, coach notes);
//                        accessories and cool-down; and whether members see it yet. Copy another day
//                        in to start from it. When block 1 started, for the block and week on Today.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtDate, todayISO } from '../lib/format.js'
import { blockWeek, blockLine } from '../lib/today.js'
import { exName } from '../lib/trainer-api.js'
import { FORMATS, STRENGTH_FORMATS, SCORE_TYPES, LIFT_SCORES, LEVELS, LEVEL_LABEL, TEAM_MAX, formatLabel, strengthFormatLabel, scoreTypeLabel, scoreAsk, defaultScoreFor, editable, blankPiece, newLiftId } from '../lib/wod.js'
import { getClubs, getDays, saveDay, setCycle, clubError } from '../lib/club-api.js'
import { exercisePicker, confirmSheet } from '../sheets.jsx'
import { datePickerSheet } from '../components/DateField.jsx'
import { Section, Row, SelectRow, Switch, TextField, TextArea, NumberField, Button } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const LEVEL_HINT = {
  rxplus: () => t('Rx+ (optional): heavier or harder than Rx'),
  rx: () => t('Rx: the workout as written'),
  int: () => t('Int (optional): the intermediate version'),
  sc: () => t('Sc (optional): the scaled version'),
}
const MIN_LABEL = { fortime: () => t('Time cap (min)'), chipper: () => t('Time cap (min)'), amrap: () => t('Length (min)'), emom: () => t('Length (min)') }
const hasText = p => !!(p && (p.levels?.rx?.trim() || p.name?.trim()))

/** A piece (the metcon, gymnastics / skill) as it goes to the server, or null when it is empty. */
function pieceOut(p) {
  if (!p) return null
  const levels = Object.fromEntries(LEVELS.map(l => [l, p.levels?.[l]?.trim() || '']).filter(([, v]) => v))
  if (!levels.rx && !p.name?.trim()) return null
  return { ...p, levels, scoreNote: p.score === 'none' ? '' : p.scoreNote }
}

/** What goes to the server: empty parts left out, numbers as numbers. A recovery day is just that. */
export function dayOut(f) {
  if (f.recovery?.on) return { title: f.title, published: f.published, recovery: { text: f.recovery.text?.trim() || '' } }
  const lifts = f.strength.lifts.filter(l => l.ex || l.name?.trim()).map(({ score, ...l }) => ({
    ...l, ...(score && score !== 'none' ? { score } : {}), rows: l.rows.filter(r => r.sets > 0 && r.reps > 0),
  }))
  const s = f.strength, sf = s.format || 'sets'
  const strength = {
    lifts, note: s.note,
    ...(sf !== 'sets' ? { format: sf } : {}),
    ...(s.rest > 0 && sf !== 'emom' ? { rest: s.rest } : {}),
    ...(s.min > 0 && sf !== 'sets' ? { min: s.min } : {}),
    ...(sf === 'emom' && s.every > 0 ? { every: s.every } : {}),
  }
  const skill = pieceOut(f.skill)
  return {
    title: f.title, warmup: f.warmup, accessory: f.accessory, published: f.published,
    strength, ...(skill ? { skill } : {}), wod: pieceOut(f.wod),
  }
}

/** The metcon or gymnastics / skill work: its clock, how it is scored, each level, the coach's notes. */
function PieceEditor({ kind, p, update }) {
  const set = (k, v) => update(x => ({ ...x, [k]: v }))
  const wod = kind === 'wod'
  return <>
    <div className="clubed-pad"><TextField value={p.name} maxLength={80} onChange={e => set('name', e.target.value)}
      placeholder={wod ? t('Name (optional)') : t('Name (optional), like Strict pull-ups')} aria-label={wod ? t('WOD name') : t('Skill name')} /></div>
    {wod && <Row title={t('Benchmark')} subtitle={t('Athletes see their earlier results of the same name.')}><Switch checked={!!p.benchmark} onChange={v => set('benchmark', v)} /></Row>}
    <SelectRow title={t('Format')} value={p.format} options={FORMATS.map(x => ({ value: x, label: formatLabel(x) }))}
      onChange={v => update(x => ({ ...x, format: v, score: x.score === defaultScoreFor(x.format) ? defaultScoreFor(v) : x.score }))} />
    {MIN_LABEL[p.format] && <Row title={MIN_LABEL[p.format]()}><NumberField nullable value={p.min ?? null} onChange={v => set('min', v)} aria-label={MIN_LABEL[p.format]()} className="field clubed-num" /></Row>}
    {p.format === 'emom' && <Row title={t('Every (seconds)')} subtitle={t('120 for an E2MOM, 90 for every 1:30')}><NumberField nullable decimal={false} value={p.every ?? 60} onChange={v => set('every', v)} aria-label={t('Every (seconds)')} className="field clubed-num" /></Row>}
    {(p.format === 'tabata' || p.format === 'intervals' || p.format === 'onoff') && <>
      <Row title={t('Work (seconds)')}><NumberField nullable decimal={false} value={p.work ?? (p.format === 'tabata' ? 20 : null)} onChange={v => set('work', v)} aria-label={t('Work (seconds)')} className="field clubed-num" /></Row>
      <Row title={t('Rest (seconds)')}><NumberField nullable decimal={false} value={p.rest ?? (p.format === 'tabata' ? 10 : null)} onChange={v => set('rest', v)} aria-label={t('Rest (seconds)')} className="field clubed-num" /></Row>
      <Row title={t('Rounds')}><NumberField nullable decimal={false} value={p.rounds ?? (p.format === 'tabata' ? 8 : null)} onChange={v => set('rounds', v)} aria-label={t('Rounds')} className="field clubed-num" /></Row>
    </>}
    <SelectRow title={t('Done in')} value={p.team || 1} onChange={v => set('team', v)}
      options={Array.from({ length: TEAM_MAX }, (_, i) => ({ value: i + 1, label: i === 0 ? t('On your own') : i === 1 ? t('In pairs') : t('Teams of {0}', i + 1) }))} />
    <SelectRow title={t('Scored by')} value={p.score} sheetTitle={t('How members log their result')} options={SCORE_TYPES.map(x => ({ value: x, label: scoreTypeLabel(x) }))} onChange={v => set('score', v)} />
    <p className="clubed-ask">{scoreAsk(p.score)}</p>
    {p.score !== 'none' && <div className="clubed-pad"><TextField value={p.scoreNote || ''} maxLength={120} onChange={e => set('scoreNote', e.target.value)}
      placeholder={t('How to score (optional), like: total calories, all 5 rounds')} aria-label={t('How to score')} /></div>}
    {LEVELS.map(l => <div key={l} className="clubed-pad clubed-level">
      <label className="clubed-lvl"><span className={'club-lv lv-' + l}>{LEVEL_LABEL[l]}</span>{LEVEL_HINT[l]()}</label>
      <TextArea rows={l === 'rx' ? 4 : 3} value={p.levels[l]} maxLength={2000} onChange={e => update(x => ({ ...x, levels: { ...x.levels, [l]: e.target.value } }))} aria-label={LEVEL_HINT[l]()}
        placeholder={l === 'rx' ? (wod ? t('21-15-9: thrusters 43/30 kg, pull-ups') : t('5 strict pull-ups, 3 strict HSPU')) : ''} />
    </div>)}
    <div className="clubed-pad"><TextArea rows={2} value={p.note || ''} maxLength={1000} onChange={e => set('note', e.target.value)}
      placeholder={t('Coach notes (optional): the stimulus, pacing, what to watch for')} aria-label={t('Coach notes')} /></div>
  </>
}

function LiftEditor({ lift, onChange, onRemove }) {
  const setRow = (i, k, v) => onChange({ ...lift, rows: lift.rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)) })
  const pick = () => { let h = null; h = exercisePicker(e => { onChange({ ...lift, ex: e.id, name: '' }); h?.close?.() }, { title: t('Pick the lift') }) }
  return <div className="clubed-lift">
    <div className="clubed-lift-h">
      <button type="button" className="clubed-ex" onClick={pick}><Icon name="barbell" /><span>{lift.ex ? exName(lift.ex) : t('Pick the lift')}</span><Icon name="chevronRight" /></button>
      <button type="button" className="iconbtn" onClick={onRemove} aria-label={t('Remove this lift')}><Icon name="trash" /></button>
    </div>
    <div className="clubed-rows">
      <div className="clubed-row clubed-row-h" aria-hidden="true"><span>{t('Sets')}</span><span>{t('Reps')}</span><span>{t('% 1RM')}</span><span /></div>
      {lift.rows.map((r, i) => <div key={i} className="clubed-row">
        <NumberField className="field" decimal={false} value={r.sets} onChange={v => setRow(i, 'sets', v)} aria-label={t('Sets')} />
        <NumberField className="field" decimal={false} value={r.reps} onChange={v => setRow(i, 'reps', v)} aria-label={t('Reps')} />
        <NumberField className="field" nullable value={r.pct ?? null} onChange={v => setRow(i, 'pct', v)} aria-label={t('Percent of 1RM')} placeholder="–" />
        <button type="button" className="iconbtn" onClick={() => onChange({ ...lift, rows: lift.rows.filter((_, j) => j !== i) })} aria-label={t('Remove this row')}><Icon name="minus" /></button>
      </div>)}
      {lift.rows.length < 8 && <Button size="sm" variant="plain" icon="plus" onClick={() => onChange({ ...lift, rows: [...lift.rows, { ...(lift.rows[lift.rows.length - 1] || { sets: 3, reps: 5, pct: 75 }) }] })}>{t('Add a row')}</Button>}
    </div>
    <SelectRow title={t('Members log')} value={lift.score || 'none'} sheetTitle={t('What members log for this lift')}
      options={LIFT_SCORES.map(x => ({ value: x, label: x === 'none' ? t('Each set, no leaderboard') : scoreTypeLabel(x) }))} onChange={v => onChange({ ...lift, score: v })} />
    <p className="clubed-ask">{lift.score && lift.score !== 'none' ? scoreAsk(lift.score) + ' ' + t('It gets its own leaderboard.') : t('Members log the weight of each set. Only they and their coaches see it.')}</p>
  </div>
}

export default function ClubEdit() {
  const { d } = useParams()
  const loc = useLocation()
  const nav = useNavigate()
  const toast = useUI(s => s.toast)
  const gym = new URLSearchParams(loc.search).get('gym')
  const [f, setF] = useState(null)
  const [existed, setExisted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [cycle, setCyc] = useState(undefined)
  const [skillOpen, setSkillOpen] = useState(false)
  const today = todayISO()
  useEffect(() => {
    if (!gym || !ISO.test(d || '')) return
    getDays(gym, d, d, today).then(r => { const day = r.days[0] || null; setExisted(!!day); setF(editable(day)) }).catch(e => setErr(clubError(e)))
    getClubs(today).then(r => setCyc(r.clubs?.find(c => c.gym.id === gym)?.cycle || null)).catch(() => setCyc(null))
  }, [gym, d])
  const back = () => nav('/home?gym=' + encodeURIComponent(gym) + '&d=' + d, { replace: true })
  if (err) return <div className="clubed"><p className="tr-empty" role="alert">{err}</p><Button onClick={back}>{t('Back')}</Button></div>
  if (!f) return <p className="muted small tr-pad">{t('Loading…')}</p>
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const setS = (k, v) => setF(x => ({ ...x, strength: { ...x.strength, [k]: v } }))
  const setLifts = fn => setF(x => ({ ...x, strength: { ...x.strength, lifts: fn(x.strength.lifts) } }))
  const piece = k => fn => setF(x => ({ ...x, [k]: fn(x[k]) }))
  const out = dayOut(f)
  const empty = !out.recovery && !out.title?.trim() && !out.warmup?.trim() && !out.accessory?.trim() && !out.strength.lifts.length && !out.strength.note?.trim() && !out.wod && !out.skill
  const save = () => {
    if (busy || empty) return
    setBusy(true)
    saveDay(gym, d, out).then(() => { toast(f.published ? t('Saved. Your club can see it.') : t('Saved as a draft')); back() })
      .catch(e => toast(clubError(e))).finally(() => setBusy(false))
  }
  const clear = () => confirmSheet({
    title: t('Clear {0}?', fmtDate(d, true)), message: t('The day goes from the program. Results already logged stay with the people who logged them.'),
    confirmText: t('Clear the day'), danger: true,
    onConfirm: () => saveDay(gym, d, null).then(() => { toast(t('Cleared')); back() }).catch(e => toast(clubError(e))),
  })
  const copyFrom = () => datePickerSheet({
    value: d, label: t('Copy which day?'),
    onPick: x => getDays(gym, x, x, today).then(r => {
      if (!r.days[0]) { toast(t('Nothing programmed on {0}', fmtDate(x))); return }
      setF(cur => ({ ...editable(r.days[0]), published: cur.published }))
      toast(t('Copied from {0}. Save to keep it.', fmtDate(x)))
    }).catch(e => toast(clubError(e))),
  })
  const pickStart = () => datePickerSheet({
    value: cycle?.start || d, label: t('When did block 1 start?'),
    onPick: x => setCycle(gym, x).then(r => { setCyc(r.cycle || { start: x }); toast(t('Blocks count from {0}', fmtDate(x))) }).catch(e => toast(clubError(e))),
  })
  const bw = blockWeek(cycle?.start, d)
  const st = f.strength, sf = st.format || 'sets'
  const showSkill = skillOpen || hasText(f.skill)
  const rest = f.recovery.on
  return <div className="clubed">
    <div className="hdr">
      <div><h1>{t('Program the day')}</h1><div className="sub">{fmtDate(d, true, true)}</div></div>
      <div className="hdr-actions"><button className="iconbtn" data-back={'/home?gym=' + gym + '&d=' + d} onClick={back} aria-label={t('Back')}><Icon name="xmark" /></button></div>
    </div>

    <Section>
      <Row icon="copy" iconTint="var(--blue)" title={t('Start from another day')} accessory="chevron" onClick={copyFrom} />
    </Section>

    <Section title={t('Day focus (optional)')}>
      <div className="clubed-pad"><TextField value={f.title} maxLength={80} onChange={e => set('title', e.target.value)} placeholder={t('Like Heavy lower + engine, or Partner day')} aria-label={t('Day focus')} /></div>
    </Section>

    <Section className="clubed-block" footer={t('Blocks run four weeks and the fourth is a deload. Athletes see the block and week at the top of each day.')}>
      {cycle !== undefined && <Row icon="calendar" iconTint="var(--acc)" title={bw ? blockLine(bw) : t('Training blocks')}
        subtitle={cycle?.start ? t('Block 1 started {0}', fmtDate(cycle.start)) : t('Set when block 1 started')} accessory="chevron" onClick={pickStart} />}
    </Section>

    <Section className="clubed-recovery" footer={rest ? t('Leave it empty for a full rest day.') : null}>
      <Row title={t('Rest or recovery day')} subtitle={t('Athletes see one simple card instead of a session.')}>
        <Switch checked={rest} onChange={v => setF(x => ({ ...x, recovery: { ...x.recovery, on: v } }))} />
      </Row>
      {rest && <div className="clubed-pad"><TextArea rows={2} value={f.recovery.text} maxLength={2000} onChange={e => setF(x => ({ ...x, recovery: { ...x.recovery, text: e.target.value } }))}
        placeholder={t('Zone 2 run 30-45 min, mobility 15 min')} aria-label={t('Recovery')} /></div>}
    </Section>

    {!rest && <>
      <Section title={t('Warm-up')}>
        <div className="clubed-pad"><TextArea rows={3} value={f.warmup} maxLength={2000} onChange={e => set('warmup', e.target.value)} placeholder={t('3 rounds: 200 m row, 10 air squats, 10 PVC pass-throughs')} aria-label={t('Warm-up')} /></div>
      </Section>

      <Section className="clubed-strength" title={t('Strength')} footer={t('Each athlete sees the load from their own best estimated 1RM, rounded to 2.5 kg, and can start it as a workout.')}>
        {st.lifts.length > 0 && <>
        <SelectRow title={t('How it is done')} value={sf} options={STRENGTH_FORMATS.map(x => ({ value: x, label: strengthFormatLabel(x) }))} onChange={v => setS('format', v)} />
        {sf !== 'sets' && <Row title={t('Length (min)')}><NumberField nullable value={st.min ?? null} onChange={v => setS('min', v)} aria-label={t('Length (min)')} className="field clubed-num" /></Row>}
        {sf === 'emom' && <Row title={t('Every (seconds)')} subtitle={t('120 for an E2MOM, 90 for every 1:30')}><NumberField nullable decimal={false} value={st.every ?? 60} onChange={v => setS('every', v)} aria-label={t('Every (seconds)')} className="field clubed-num" /></Row>}
        {sf !== 'emom' && <Row title={t('Rest between sets (seconds)')}><NumberField nullable decimal={false} value={st.rest ?? null} onChange={v => setS('rest', v)} aria-label={t('Rest between sets (seconds)')} placeholder="–" className="field clubed-num" /></Row>}
        </>}
        {st.lifts.map((l, i) => <LiftEditor key={i} lift={l}
          onChange={v => setLifts(ls => ls.map((x, j) => (j === i ? v : x)))} onRemove={() => setLifts(ls => ls.filter((_, j) => j !== i))} />)}
        {st.lifts.length < 4 && <Row icon="plus" iconTint="var(--acc)" title={t('Add a lift')} onClick={() => setLifts(ls => [...ls, { id: newLiftId(), ex: null, name: '', score: 'none', rows: [{ sets: 5, reps: 3, pct: 75 }] }])} />}
        <div className="clubed-pad"><TextArea rows={2} value={st.note} maxLength={2000} onChange={e => setS('note', e.target.value)}
          placeholder={t('Coach notes (optional), like: same weight across, pause at the bottom')} aria-label={t('Strength notes')} /></div>
      </Section>

      <Section className="clubed-skill" title={t('Gymnastics / skill')}>
        {showSkill
          ? <><PieceEditor kind="skill" p={f.skill} update={piece('skill')} />
            <Row icon="trash" danger title={t('Remove the gymnastics')} onClick={() => { setF(x => ({ ...x, skill: blankPiece('emom') })); setSkillOpen(false) }} /></>
          : <Row icon="plus" iconTint="var(--blue)" title={t('Add gymnastics or skill work')} onClick={() => setSkillOpen(true)} />}
      </Section>

      <Section className="clubed-wod" title={t('Metcon')}>
        <PieceEditor kind="wod" p={f.wod} update={piece('wod')} />
      </Section>

      <Section title={t('Accessories & cool-down')}>
        <div className="clubed-pad"><TextArea rows={3} value={f.accessory} maxLength={2000} onChange={e => set('accessory', e.target.value)} placeholder={t('3 × 12 GHD sit-ups, 3 × 30 s hollow hold, couch stretch 2 min a side')} aria-label={t('Accessories & cool-down')} /></div>
      </Section>
    </>}

    <Section footer={f.published ? t('Members see it from the day before.') : t('Only coaches see a draft.')}>
      <Row title={t('Members can see it')}><Switch checked={f.published} onChange={v => set('published', v)} /></Row>
    </Section>

    <div className="clubed-acts">
      <Button variant="primary" onClick={save} disabled={busy || empty}>{t('Save the day')}</Button>
      {existed && <Button variant="ghost" className="danger" onClick={clear}>{t('Clear the day')}</Button>}
    </div>
  </div>
}
