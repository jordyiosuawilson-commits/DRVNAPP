// DRIVEN club results (views/Today.jsx): logging a result the way the coach asked for it, your own
// result with the way to change it, and a piece's leaderboard.
//
// How a result is given is the coach's choice (lib/wod.js SCORE_TYPES): the form asks for exactly
// that, and for strength the load of every set. Every result can carry how it felt: an RPE from 1
// to 10 and a note. What a member sees of other people is only the results they made public; a
// coach sees them all.
import { useMemo, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtNum } from '../lib/format.js'
import { LEVEL_LABEL, scoreText, rankScores, resultFrom, mmss } from '../lib/wod.js'
import { LEVEL_NAME } from '../lib/today.js'
import { clubError } from '../lib/club-api.js'
import { Avatar } from './TrainerMember.jsx'
import { Button, Segmented, Switch, TextField, Row } from './ui.jsx'
import Icon from './Icon.jsx'

const plainNum = n => String(Math.round(n * 10) / 10)

/** RPE in words: what the number means to someone mid-session. */
export const rpeWord = n => (n >= 10 ? t('Max effort') : n >= 9 ? t('Very hard') : n >= 7 ? t('Hard') : n >= 5 ? t('Moderate') : t('Easy'))

/** The RPE slider: nothing until it is touched. */
export function RpeField({ value, onChange }) {
  return <div className={'club-rpe' + (value ? '' : ' unset')}>
    <div className="club-rpe-h"><span>{t('RPE')}</span>
      <b>{value ? `${value} · ${rpeWord(value)}` : t('Slide to rate the effort')}</b></div>
    <input type="range" min="1" max="10" step="1" value={value || 7} aria-label={t('RPE')} aria-valuetext={value ? `${value} · ${rpeWord(value)}` : t('Not set')}
      onChange={e => onChange(Number(e.target.value))} onClick={e => { if (!value) onChange(Number(e.target.value)) }} />
  </div>
}

/**
 * Logging a result, asked for the way the coach chose (`type`): a time (and the reps when the cap
 * stopped you), rounds + reps, reps, rounds completed, a weight (of each set when `targets` lists
 * them, [{ reps, kg }]; for a percent, worked out against your own 1RM), calories, metres, a
 * longest time, points, or just done. `levels` for a WOD, `team` when it is done in pairs or
 * teams, `prefill` from the clock. `pub` false for what is never shown to others.
 */
export function ResultForm({ title, sub, how, type, levels, level0, team, cap, mine, oneRM, unit = 'kg', publicDefault, pub: showPublic = true,
  targets, prefill, save, remove, close, done, saveText, className = 'club-log' }) {
  const toast = useUI(s => s.toast)
  const [level, setLevel] = useState(level0 || 'rx')
  const r0 = mine?.result || {}
  const [f, setF] = useState({
    time: r0.sec ? mmss(r0.sec) : '', capped: !!r0.capped, reps: r0.reps ?? '', rounds: r0.rounds ?? '',
    kg: r0.kg ?? '', pct: r0.kg ? '' : r0.pct ?? '', cal: r0.cal ?? '', m: r0.m ?? '', pts: r0.pts ?? '',
    note: mine?.note || '', team: mine?.team || '', ...(prefill || {}),
  })
  const perSet = type === 'load' && targets?.length > 0
  const [sets, setSets] = useState(() => (perSet
    ? targets.map((x, i) => String(r0.sets?.[i] ?? (r0.sets ? '' : x.kg ?? '')))
    : []))
  const [rpe, setRpe] = useState(mine?.rpe || null)
  const [pub, setPub] = useState(mine ? mine.public !== false : publicDefault !== false)
  const [busy, setBusy] = useState(false)
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const result = resultFrom(type, perSet ? { ...f, sets } : f, { oneRM })
  const onSave = () => {
    if (!result || busy) return
    setBusy(true)
    save({ ...(levels ? { level } : {}), result, note: f.note, ...(team ? { team: f.team } : {}), ...(rpe ? { rpe } : {}), public: showPublic ? pub : false })
      .then(() => { close(); done(pub); toast(t('Result saved')) })
      .catch(e => toast(clubError(e))).finally(() => setBusy(false))
  }
  const onRemove = () => remove().then(() => { close(); done(); toast(t('Result removed')) }).catch(e => toast(clubError(e)))
  const field = (k, label, mode = 'numeric', aria = label) => <TextField inputMode={mode} value={f[k]} onChange={set(k)} placeholder={label} aria-label={aria} />
  const kgNow = Number(String(f.kg).replace(',', '.'))
  return <div className={className}>
    {title && <h3>{title}</h3>}
    {sub && <div className="muted small">{sub}</div>}
    {how && <p className="club-how"><Icon name="info" />{how}</p>}
    {levels?.length > 1 && <Segmented className="club-levels" options={levels.map(l => ({ value: l, label: LEVEL_NAME[l] || LEVEL_LABEL[l] }))} value={level} onChange={setLevel} />}
    {type === 'time' && <>
      {!f.capped && field('time', t('Time, like 4:50'), 'decimal', t('Your time'))}
      {cap && <Row title={t('The time cap stopped me')}><Switch checked={f.capped} onChange={set('capped')} /></Row>}
      {f.capped && field('reps', t('Reps done'))}
    </>}
    {type === 'rounds' && <div className="club-in2">{field('rounds', t('Rounds'))}{field('reps', t('Extra reps'))}</div>}
    {type === 'reps' && field('reps', t('Total reps'))}
    {type === 'completed' && field('rounds', t('Rounds or minutes completed'))}
    {type === 'load' && (perSet
      ? <div className="club-sets">
        {targets.map((x, i) => <label key={i} className="club-set">
          <span>{t('Set {0}', i + 1)}{x.reps ? <i>{' × ' + x.reps}</i> : null}</span>
          <TextField inputMode="decimal" value={sets[i]} placeholder={unit} aria-label={t('Set {0} ({1})', i + 1, unit)}
            onChange={e => { const v = e.target.value; setSets(s => s.map((y, j) => (j === i ? v : y))) }} />
        </label>)}
        <p className="club-hint">{result ? t('Top set {0} {1}', fmtNum(result.kg), unit) + (oneRM > 0 ? ' · ' + t('{0}% of your 1RM', plainNum(result.kg / oneRM * 100)) : '') : t('Type the weight of each set, 0 for a missed one.')}</p>
      </div>
      : <>
        {field('kg', t('Weight ({0})', unit), 'decimal')}
        {oneRM > 0 && kgNow > 0 && <p className="club-hint">{t('{0}% of your 1RM', plainNum(kgNow / oneRM * 100))}</p>}
      </>)}
    {type === 'pct' && (oneRM > 0
      ? <>{field('kg', t('Weight ({0})', unit), 'decimal')}
        <p className="club-hint">{result ? t('{0}% of your 1RM of {1} {2}', plainNum(result.pct), fmtNum(Math.round(oneRM * 2) / 2), unit) : t('Your 1RM: {0} {1}', fmtNum(Math.round(oneRM * 2) / 2), unit)}</p></>
      : <>{field('pct', t('Percent of your 1RM'), 'decimal')}<p className="club-hint">{t('No 1RM yet, so type the percent you worked at.')}</p></>)}
    {type === 'cal' && field('cal', t('Calories'))}
    {type === 'dist' && field('m', t('Metres'), 'decimal')}
    {type === 'hold' && field('time', t('Longest time, like 1:35'), 'decimal', t('Your longest time'))}
    {type === 'points' && field('pts', t('Points'), 'decimal')}
    {team && <TextField value={f.team} onChange={set('team')} maxLength={80} placeholder={t('Who you did it with')} aria-label={t('Who you did it with')} />}
    <RpeField value={rpe} onChange={setRpe} />
    <TextField value={f.note} onChange={set('note')} maxLength={200} placeholder={t('How did it feel? (optional)')} aria-label={t('Note')} />
    {showPublic && <Row title={t('Show it on the leaderboard')} subtitle={pub ? t('Everyone in the club sees it.') : t('Only you and your coaches see it.')}>
      <Switch checked={pub} onChange={setPub} />
    </Row>}
    <div className="club-log-acts">
      <Button variant="primary" onClick={onSave} disabled={!result || busy}>{saveText || (type === 'none' ? t('Mark it done') : t('Save result'))}</Button>
      {className !== 'club-log' && <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>}
      {mine && remove && <Button variant="ghost" className="danger" onClick={onRemove}>{t('Remove my result')}</Button>}
    </div>
  </div>
}

/** Your result in a box, with the way to change it. */
export function MineRow({ s, type, pr, onEdit, levels = true, unit = 'kg' }) {
  return <div className="club-mine">
    <div className="club-mine-r">
      {levels && s.level && <span className={'club-lv lv-' + s.level}>{LEVEL_NAME[s.level] || LEVEL_LABEL[s.level]}</span>}
      <b>{type === 'none' ? t('Done') : scoreText(s.result, type, unit)}</b>
      {pr && <span className="club-pr">{t('PB')}</span>}
      {s.rpe ? <span className="club-mine-rpe">{t('RPE {0}', s.rpe)}</span> : null}
      <span className="grow" />
      {onEdit && <Button size="sm" variant="plain" onClick={onEdit}>{t('Edit')}</Button>}
    </div>
    {s.result?.sets?.length > 1 && <div className="club-mine-sets">{s.result.sets.map(x => fmtNum(x)).join(' · ')} {unit}</div>}
    {s.note && <div className="club-mine-note">“{s.note}”</div>}
  </div>
}

export function Leaderboard({ type, scores, coach, levels = true, unit = 'kg' }) {
  const ranked = useMemo(() => rankScores(scores || [], type), [scores, type])
  return <div className="club-lb">
    {ranked.map(s => <div key={s.who.id} className={'club-lb-r' + (s.mine ? ' mine' : '')}>
      <span className="club-lb-k">{type === 'none' ? '' : s.rank}</span>
      <Avatar id={s.who.id} name={s.who.name} size={32} />
      <span className="club-lb-m"><b>{s.mine ? t('You') : s.who.name}</b>
        {s.team && <span>{s.team}</span>}
        {s.note && <span className="club-lb-note">{s.note}</span>}</span>
      <span className="club-lb-e">
        {s.public === false && <span className="club-lb-lock" title={t('Private')} aria-label={t('Private')}><Icon name="lock" /></span>}
        {levels && <span className={'club-lv lv-' + s.level}>{LEVEL_NAME[s.level] || s.level}</span>}
        <b>{scoreText(s.result, type, unit)}</b>
      </span>
    </div>)}
    {scores && !ranked.length && <p className="club-empty">{t('No results yet. Be the first.')}</p>}
    <p className="club-foot">{coach ? t('You see every result. Members see the public ones and their own.') : t('A result you keep private is seen only by you and your coaches.')}</p>
  </div>
}
