// DRIVEN club programming: the coach writes a day (api/club.js POST /api/club/day).
//
//   /club/edit/:d?gym=   title, warm-up, strength (catalogue lifts, rows of sets × reps @ % of
//                        each athlete's 1RM), the WOD (format and clock, how it is scored, the
//                        text for Rx+, Rx, Int and Sc, pairs or teams, benchmark), accessory work,
//                        and whether members see it yet. Copy another day in to start from it.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtDate, todayISO } from '../lib/format.js'
import { exName } from '../lib/trainer-api.js'
import { FORMATS, SCORE_TYPES, LIFT_SCORES, LEVELS, LEVEL_LABEL, TEAM_MAX, formatLabel, scoreTypeLabel, scoreAsk, defaultScoreFor, editable, newLiftId } from '../lib/wod.js'
import { getDays, saveDay, clubError } from '../lib/club-api.js'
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
const MIN_LABEL = { fortime: () => t('Time cap (min)'), amrap: () => t('Length (min)'), emom: () => t('Length (min)') }

/** What goes to the server: empty parts left out, numbers as numbers. */
export function dayOut(f) {
  const lifts = f.strength.lifts.filter(l => l.ex || l.name?.trim()).map(({ score, ...l }) => ({
    ...l, ...(score && score !== 'none' ? { score } : {}), rows: l.rows.filter(r => r.sets > 0 && r.reps > 0),
  }))
  const levels = Object.fromEntries(LEVELS.map(l => [l, f.wod.levels[l]?.trim() || '']).filter(([, v]) => v))
  const hasWod = !!(levels.rx || f.wod.name?.trim())
  return {
    title: f.title, warmup: f.warmup, accessory: f.accessory, published: f.published,
    strength: { lifts, note: f.strength.note },
    wod: hasWod ? { ...f.wod, levels, scoreNote: f.wod.score === 'none' ? '' : f.wod.scoreNote } : null,
  }
}

function LiftEditor({ lift, onChange, onRemove }) {
  const setRow = (i, k, v) => onChange({ ...lift, rows: lift.rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)) })
  const pick = () => { const h = exercisePicker(e => { onChange({ ...lift, ex: e.id, name: '' }); h?.close?.() }, { title: t('Pick the lift') }) }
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
      options={LIFT_SCORES.map(x => ({ value: x, label: x === 'none' ? t('Nothing') : scoreTypeLabel(x) }))} onChange={v => onChange({ ...lift, score: v })} />
    {lift.score && lift.score !== 'none' && <p className="clubed-ask">{scoreAsk(lift.score)} {t('It gets its own leaderboard.')}</p>}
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
  const today = todayISO()
  useEffect(() => {
    if (!gym || !ISO.test(d || '')) return
    getDays(gym, d, d, today).then(r => { const day = r.days[0] || null; setExisted(!!day); setF(editable(day)) }).catch(e => setErr(clubError(e)))
  }, [gym, d])
  const back = () => nav('/club?gym=' + encodeURIComponent(gym) + '&d=' + d, { replace: true })
  if (err) return <div className="clubed"><p className="tr-empty" role="alert">{err}</p><Button onClick={back}>{t('Back')}</Button></div>
  if (!f) return <p className="muted small tr-pad">{t('Loading…')}</p>
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const setWod = (k, v) => setF(x => ({ ...x, wod: { ...x.wod, [k]: v } }))
  const setLevel = (l, v) => setF(x => ({ ...x, wod: { ...x.wod, levels: { ...x.wod.levels, [l]: v } } }))
  const setLifts = fn => setF(x => ({ ...x, strength: { ...x.strength, lifts: fn(x.strength.lifts) } }))
  const out = dayOut(f)
  const empty = !out.title?.trim() && !out.warmup?.trim() && !out.accessory?.trim() && !out.strength.lifts.length && !out.strength.note?.trim() && !out.wod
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
  const w = f.wod
  return <div className="clubed">
    <div className="hdr">
      <div><h1>{t('Program the day')}</h1><div className="sub">{fmtDate(d, true, true)}</div></div>
      <div className="hdr-actions"><button className="iconbtn" data-back={'/club?gym=' + gym + '&d=' + d} onClick={back} aria-label={t('Back')}><Icon name="xmark" /></button></div>
    </div>

    <Section>
      <Row icon="copy" iconTint="var(--blue)" title={t('Start from another day')} accessory="chevron" onClick={copyFrom} />
    </Section>

    <Section title={t('Title (optional)')}>
      <div className="clubed-pad"><TextField value={f.title} maxLength={80} onChange={e => set('title', e.target.value)} placeholder={t('Like Heavy Friday or Team day')} aria-label={t('Title')} /></div>
    </Section>

    <Section title={t('Warm-up')}>
      <div className="clubed-pad"><TextArea rows={3} value={f.warmup} maxLength={2000} onChange={e => set('warmup', e.target.value)} placeholder={t('3 rounds: 200 m row, 10 air squats, 10 PVC pass-throughs')} aria-label={t('Warm-up')} /></div>
    </Section>

    <Section title={t('Strength')} footer={t('Each athlete sees the load from their own best estimated 1RM, rounded to 2.5 kg, and can start it as a workout.')}>
      {f.strength.lifts.map((l, i) => <LiftEditor key={i} lift={l}
        onChange={v => setLifts(ls => ls.map((x, j) => (j === i ? v : x)))} onRemove={() => setLifts(ls => ls.filter((_, j) => j !== i))} />)}
      {f.strength.lifts.length < 4 && <Row icon="plus" iconTint="var(--acc)" title={t('Add a lift')} onClick={() => setLifts(ls => [...ls, { id: newLiftId(), ex: null, name: '', score: 'none', rows: [{ sets: 5, reps: 3, pct: 75 }] }])} />}
      <div className="clubed-pad"><TextArea rows={2} value={f.strength.note} maxLength={2000} onChange={e => setF(x => ({ ...x, strength: { ...x.strength, note: e.target.value } }))}
        placeholder={t('Notes, like rest 2 min between sets (optional)')} aria-label={t('Strength notes')} /></div>
    </Section>

    <Section title={t('WOD')}>
      <div className="clubed-pad"><TextField value={w.name} maxLength={80} onChange={e => setWod('name', e.target.value)} placeholder={t('Name (optional)')} aria-label={t('WOD name')} /></div>
      <Row title={t('Benchmark')} subtitle={t('Athletes see their earlier results of the same name.')}><Switch checked={!!w.benchmark} onChange={v => setWod('benchmark', v)} /></Row>
      <SelectRow title={t('Format')} value={w.format} options={FORMATS.map(x => ({ value: x, label: formatLabel(x) }))}
        onChange={v => setF(x => ({ ...x, wod: { ...x.wod, format: v, score: x.wod.score === defaultScoreFor(x.wod.format) ? defaultScoreFor(v) : x.wod.score } }))} />
      {MIN_LABEL[w.format] && <Row title={MIN_LABEL[w.format]()}><NumberField nullable value={w.min ?? null} onChange={v => setWod('min', v)} aria-label={MIN_LABEL[w.format]()} className="field clubed-num" /></Row>}
      {w.format === 'emom' && <Row title={t('Every (seconds)')}><NumberField nullable decimal={false} value={w.every ?? 60} onChange={v => setWod('every', v)} aria-label={t('Every (seconds)')} className="field clubed-num" /></Row>}
      {(w.format === 'tabata' || w.format === 'intervals') && <>
        <Row title={t('Work (seconds)')}><NumberField nullable decimal={false} value={w.work ?? (w.format === 'tabata' ? 20 : null)} onChange={v => setWod('work', v)} aria-label={t('Work (seconds)')} className="field clubed-num" /></Row>
        <Row title={t('Rest (seconds)')}><NumberField nullable decimal={false} value={w.rest ?? (w.format === 'tabata' ? 10 : null)} onChange={v => setWod('rest', v)} aria-label={t('Rest (seconds)')} className="field clubed-num" /></Row>
        <Row title={t('Rounds')}><NumberField nullable decimal={false} value={w.rounds ?? (w.format === 'tabata' ? 8 : null)} onChange={v => setWod('rounds', v)} aria-label={t('Rounds')} className="field clubed-num" /></Row>
      </>}
      <SelectRow title={t('Done in')} value={w.team || 1} onChange={v => setWod('team', v)}
        options={Array.from({ length: TEAM_MAX }, (_, i) => ({ value: i + 1, label: i === 0 ? t('On your own') : i === 1 ? t('In pairs') : t('Teams of {0}', i + 1) }))} />
      <SelectRow title={t('Scored by')} value={w.score} sheetTitle={t('How members log their result')} options={SCORE_TYPES.map(x => ({ value: x, label: scoreTypeLabel(x) }))} onChange={v => setWod('score', v)} />
      <p className="clubed-ask">{scoreAsk(w.score)}</p>
      {w.score !== 'none' && <div className="clubed-pad"><TextField value={w.scoreNote || ''} maxLength={120} onChange={e => setWod('scoreNote', e.target.value)}
        placeholder={t('How to score (optional), like: total calories, all 5 rounds')} aria-label={t('How to score')} /></div>}
      {LEVELS.map(l => <div key={l} className="clubed-pad clubed-level">
        <label className="clubed-lvl"><span className={'club-lv lv-' + l}>{LEVEL_LABEL[l]}</span>{LEVEL_HINT[l]()}</label>
        <TextArea rows={l === 'rx' ? 4 : 3} value={w.levels[l]} maxLength={2000} onChange={e => setLevel(l, e.target.value)} aria-label={LEVEL_HINT[l]()}
          placeholder={l === 'rx' ? t('21-15-9: thrusters 43/30 kg, pull-ups') : ''} />
      </div>)}
    </Section>

    <Section title={t('Accessory & skill')}>
      <div className="clubed-pad"><TextArea rows={3} value={f.accessory} maxLength={2000} onChange={e => set('accessory', e.target.value)} placeholder={t('3 × 12 GHD sit-ups, 3 × 30 s hollow hold')} aria-label={t('Accessory & skill')} /></div>
    </Section>

    <Section footer={f.published ? t('Members see it from the day before.') : t('Only coaches see a draft.')}>
      <Row title={t('Members can see it')}><Switch checked={f.published} onChange={v => set('published', v)} /></Row>
    </Section>

    <div className="clubed-acts">
      <Button variant="primary" onClick={save} disabled={busy || empty}>{t('Save the day')}</Button>
      {existed && <Button variant="ghost" className="danger" onClick={clear}>{t('Clear the day')}</Button>}
    </div>
  </div>
}
