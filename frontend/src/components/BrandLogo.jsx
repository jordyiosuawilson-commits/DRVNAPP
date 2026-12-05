// The DRIVEN logo: the wordmark (red, the dagger standing in for the V) and the mark alone (the
// dagger). Brand colours, not the accent: the accent is the user's, the logo is not. Never
// mirrored in RTL. Path data lives in brand-paths.js.
import { BRAND_RED, WORDMARK, DAGGER } from './brand-paths.js'

/** The mark alone (the dagger), `height` px high. `color` only for a one-colour use. */
export function BrandMark({ height = 24, color = BRAND_RED, className, style }) {
  return (
    <svg className={className} viewBox={`0 0 ${DAGGER.w} ${DAGGER.h}`} width={height * DAGGER.w / DAGGER.h} height={height}
      fill={color} aria-hidden="true" focusable="false" style={{ flex: 'none', ...style }}>
      <g transform={DAGGER.transform}><path d={DAGGER.d} /></g>
    </svg>
  )
}

/** The full DRIVEN wordmark at `size` px cap height (roughly the type size it replaces). */
export default function BrandLogo({ size = 34, as: Tag = 'span', className = '', style }) {
  const h = size * 1.15
  return (
    <Tag className={('brand-lockup ' + className).trim()} dir="ltr" style={{ fontSize: size, ...style }}>
      <svg role="img" aria-label="DRIVEN" viewBox={`0 0 ${WORDMARK.w} ${WORDMARK.h}`} height={h} width={h * WORDMARK.w / WORDMARK.h}
        fill={BRAND_RED} focusable="false" style={{ display: 'block' }}>
        <g transform={WORDMARK.transform}><path d={WORDMARK.d} /></g>
      </svg>
    </Tag>
  )
}
