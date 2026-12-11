import { BRAND } from '../lib/brand'
import { RACQUET_BOX, racquetShapes } from '../lib/racquet'

const RACQUET = { __html: racquetShapes() } // currentColor: the theme's accent, set in App.css

// The Bracquet.net logo: BRACQUET in the serif with the Q drawn as a racquet in the theme's
// accent color, ".NET" set between two rules below. as: the element to use (h1 in the header).
export default function Logo({ as: Tag = 'div', className = '' }) {
  return (
    <Tag className={`logo ${className}`.trim()} aria-label={BRAND} role={Tag === 'div' ? 'img' : undefined}>
      {/* read out as the label above, not letter by letter */}
      <span className="logo-word" aria-hidden="true">
        BRAC
        <svg className="logo-q" viewBox={RACQUET_BOX} dangerouslySetInnerHTML={RACQUET} />
        UET
      </span>
      <span className="logo-net" aria-hidden="true">
        .NET
      </span>
    </Tag>
  )
}
