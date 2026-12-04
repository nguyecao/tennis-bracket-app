import ThemePicker from './ThemePicker'

// theme / onThemeChange come from the page (Host or Viewer), which owns the theme.
// Desktop: title | actions + theme (the group wraps below the title when space runs out).
// Phones: title + theme on top, actions below.
export default function Header({ theme, onThemeChange, hostTheme, children }) {
  return (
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
      {/* Buttons + theme move as one group, so they wrap below the title together */}
      <div className="controls">
        <div className="actions">{children}</div>
        <ThemePicker theme={theme} onChange={onThemeChange} hostTheme={hostTheme} />
      </div>
    </header>
  )
}
