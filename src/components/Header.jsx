import ThemePicker from './ThemePicker'

// theme / onThemeChange come from the page (Host or Viewer), which owns the theme.
// The header holds just the logo (top left) and the theme menu (top right). The page's action
// buttons sit in a row of their own below the header's rule, above the tournament title.
export default function Header({ theme, onThemeChange, hostTheme, children }) {
  return (
    <>
      <header>
        {/* The logo: TENNiiS, the double i's in italics and the theme's accent color, ".NET" below */}
        <h1 aria-label="TENNiiS.net">
          <span>
            TENN<span className="logo-ii">ii</span>S
          </span>
          <span className="logo-net" aria-hidden="true">
            .NET
          </span>
        </h1>
        <ThemePicker theme={theme} onChange={onThemeChange} hostTheme={hostTheme} />
      </header>
      <div className="actions">{children}</div>
    </>
  )
}
