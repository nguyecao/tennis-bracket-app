import ThemePicker from './ThemePicker'
import Logo from './Logo'

// theme / onThemeChange come from the page (Host or Viewer), which owns the theme.
// The header holds just the logo (top left) and the theme menu (top right). The page's action
// buttons sit in a row of their own below the header's rule, above the tournament title.
export default function Header({ theme, onThemeChange, hostTheme, children }) {
  return (
    <>
      <header>
        <Logo as="h1" />
        <ThemePicker theme={theme} onChange={onThemeChange} hostTheme={hostTheme} />
      </header>
      <div className="actions">{children}</div>
    </>
  )
}
