// DRIVEN (lib/brand.js coachCheckin): the daily check-in on Home, so a rest day gets one too and
// the coach sees how the athlete is doing every day, not only on training days. Before a workout
// the same questions come up on their own (sheets.jsx startFlow); answered once, they are not asked
// again that day. Switched off with Settings → Workout → Daily check-in.
import { t } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { featureOn } from '../lib/brand.js'
import { isOn } from '../lib/modules.js'
import { FORM_KEYS, checkinWanted, formOf } from '../lib/daily-form.js'
import { checkinOnlySheet } from '../sheets.jsx'
import { FORM_ROWS } from './DailyCheckin.jsx'
import CardHead from './CardHead.jsx'
import Icon from './Icon.jsx'

/** "Sleep 4 · Energy 3 · Something hurts": what was answered today, in a line. */
export function checkinLine(f) {
  if (!f) return ''
  const parts = FORM_KEYS.filter(k => f[k] != null).map(k => `${FORM_ROWS[k]().label} ${f[k]}`)
  if (f.pain) parts.push(t('Something hurts'))
  else if (f.note) parts.push(t('Note added'))
  return parts.join(' · ')
}

export default function CoachCheckinCard({ S }) {
  if (!featureOn('coachCheckin') || !isOn(S, 'health') || !checkinWanted(S) || S.active) return null
  const f = formOf(S, todayISO())
  const open = { onClick: checkinOnlySheet, haspopup: 'dialog' }
  return <div className={'card tap-host coach-checkin' + (f ? ' done' : '')}>
    {f
      ? <CardHead icon="check" tint="var(--green)" eyebrow={t('Daily check-in')} title={t('Checked in today')} sub={checkinLine(f)}
        open={open} action={<span className="small dim">{t('Change')}</span>} />
      : <CardHead icon="heart" tint="var(--acc)" eyebrow={t('Daily check-in')} title={t('How are you today?')}
        sub={t('Sleep, energy, soreness and stress in four taps. Your coach sees it.')}
        open={open} action={<Icon name="chevronRight" className="chev" />} />}
  </div>
}
