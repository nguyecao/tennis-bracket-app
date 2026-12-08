import { BRAND } from '../lib/brand'

// The Bracquet.net logo: BRACQUET in the serif, the Q in italics and the theme's
// accent color, ".NET" set between two rules below. as: the element to use (h1 in the header).
export default function Logo({ as: Tag = 'div', className = '' }) {
  return (
    <Tag className={`logo ${className}`.trim()} aria-label={BRAND}>
      <span>
        BRAC<span className="logo-accent">Q</span>UET
      </span>
      <span className="logo-net" aria-hidden="true">
        .NET
      </span>
    </Tag>
  )
}
