// DRIVEN club programming on My training (/me): today's session at each club you are in, opening on
// Today (views/Today.jsx). A
// coach with nothing programmed for today gets the way to write it; a member with no session
// today sees nothing here.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { formatLine } from '../lib/wod.js'
import { clubOn, getClubs } from '../lib/club-api.js'
import CardHead from './CardHead.jsx'
import Icon from './Icon.jsx'

/** The card's words for a club, or null when it has nothing to say today. */
export function clubCardText(c) {
  const day = c?.today
  if (!day) return c?.role === 'coach' ? { title: t('Nothing programmed today'), sub: t('Write today’s session for your club.'), edit: true } : null
  if (day.recovery) return { title: day.title || (day.recovery.text ? t('Recovery') : t('Rest day')), sub: day.recovery.text || t('No training today. Sleep, eat well, move easy.'), draft: day.published === false }
  const parts = [day.warmup && t('Warm-up'), day.strength?.lifts?.length && t('Strength'), day.skill && t('Gymnastics'), day.wod && t('Metcon'), day.accessory && t('Accessories')].filter(Boolean)
  const title = day.title || day.wod?.name || t('Today’s session')
  const sub = [day.wod ? formatLine(day.wod) : null, parts.join(' · ')].filter(Boolean).join(' · ')
  return { title, sub, draft: day.published === false }
}

export default function ClubCard() {
  const nav = useNavigate()
  const user = useStore(s => s.user)
  const config = useStore(s => s.config)
  const on = clubOn(config, user)
  const [clubs, setClubs] = useState(null)
  useEffect(() => { if (on) getClubs(todayISO()).then(r => setClubs(r.clubs || [])).catch(() => {}) }, [on])
  if (!on || !clubs?.length) return null
  return <>{clubs.map(c => {
    const x = clubCardText(c)
    if (!x) return null
    const to = x.edit ? '/club/edit/' + todayISO() + '?gym=' + encodeURIComponent(c.gym.id) : '/home?gym=' + encodeURIComponent(c.gym.id)
    return <div key={c.gym.id} className="card tap-host club-card">
      <CardHead icon="stopwatch" tint="var(--acc)" eyebrow={x.draft ? t('{0} · draft', c.gym.name) : c.gym.name} title={x.title} sub={x.sub}
        open={{ onClick: () => nav(to) }} action={<Icon name="chevronRight" className="chev" />} />
    </div>
  })}</>
}
