import Logo from './Logo'
import { BRAND } from '../lib/brand'

// The site footer: the logo and a line about the app, then columns of links, then the small
// print. A link with url: null isn't live yet and shows as plain text marked "Soon"; fill in
// a url to switch it on. (Social links are words, not brand logos, until there are real pages.)
const COLUMNS = [
  {
    title: 'The app',
    links: [
      { label: 'How it works', url: null },
      { label: 'Themes', url: null },
      { label: 'Printable draws', url: null },
    ],
  },
  {
    title: 'Follow',
    links: [
      { label: 'Instagram', url: null },
      { label: 'TikTok', url: null },
      { label: 'YouTube', url: null },
      { label: 'Facebook', url: null },
    ],
  },
  {
    title: 'Help',
    links: [
      { label: 'FAQ', url: null },
      { label: 'Contact us', url: null },
      { label: 'Report a problem', url: null },
    ],
  },
]

const LEGAL = [
  { label: 'Privacy', url: null },
  { label: 'Terms', url: null },
]

function FooterLink({ label, url }) {
  if (url)
    return (
      <a href={url} target={url.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer">
        {label}
      </a>
    )
  return (
    <span className="footer-soon">
      {label} <small>Soon</small>
    </span>
  )
}

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <div className="footer-brand">
          <Logo className="footer-logo" />
          <p>Live tennis brackets for every club, court and crew. Free to run, easy to follow.</p>
        </div>
        <nav className="footer-columns" aria-label="Footer">
          {COLUMNS.map((col) => (
            <div key={col.title} className="footer-col">
              <h2>{col.title}</h2>
              <ul>
                {col.links.map((l) => (
                  <li key={l.label}>
                    <FooterLink {...l} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} {BRAND}</span>
        <span className="footer-legal">
          {LEGAL.map((l) => (
            <FooterLink key={l.label} {...l} />
          ))}
        </span>
      </div>
    </footer>
  )
}
