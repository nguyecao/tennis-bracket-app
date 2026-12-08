// The TENNiiS.net logo: TENNiiS in the serif, the double i's in italics and the theme's
// accent color, ".NET" set between two rules below. as: the element to use (h1 in the header).
export default function Logo({ as: Tag = 'div', className = '' }) {
  return (
    <Tag className={`logo ${className}`.trim()} aria-label="TENNiiS.net">
      <span>
        BRAC<span className="logo-ii">Q</span>UET
      </span>
      <span className="logo-net" aria-hidden="true">
        .NET
      </span>
    </Tag>
  )
}
