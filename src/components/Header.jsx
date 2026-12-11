import Logo from './Logo'

// The header holds just the logo. The page's buttons (theme menu included) sit in a row of their
// own below the header's rule, above the tournament title; the page passes them as children.
export default function Header({ children }) {
  return (
    <>
      <header>
        <Logo as="h1" />
      </header>
      <div className="actions">{children}</div>
    </>
  )
}
