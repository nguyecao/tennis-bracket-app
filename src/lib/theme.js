import { useEffect, useState } from 'react'
import { racquetIcon } from './racquet'

// Color themes. Colors live in App.css under [data-theme='...'].
// defaultName: what an unnamed tournament is called on this theme.
export const THEMES = [
  { id: 'default', name: 'Default', emoji: '🎾', defaultName: 'Tennis Tournament' }, // the Clubhouse look
  { id: 'dark', name: 'Dark', emoji: '🌙', defaultName: 'Tennis Tournament' }, // the Clubhouse look at night
  { id: 'forest', name: 'Forest', emoji: '🌲', defaultName: 'Tennis Tournament' }, // deep green, parchment and gold
  { id: 'timber', name: 'Timber', emoji: '🪵', defaultName: 'Tennis Tournament' }, // walnut brown and parchment
  { id: 'ocean', name: 'Ocean', emoji: '🌊', defaultName: 'Tennis Tournament' }, // navy, ivory and gold
  { id: 'wimbledon', name: 'Strawberry', emoji: '🍓', defaultName: 'Tennis Tournament' }, // strawberries & cream
  { id: 'australian-open', name: 'Kangaroo', emoji: '🦘', defaultName: 'Tennis Tournament' },
  { id: 'us-open', name: 'Liberty', emoji: '🗽', defaultName: 'Tennis Tournament' }, // New York
  { id: 'roland-garros', name: 'Vino', emoji: '🍷', defaultName: 'Tennis Tournament' }, // red wine: stands out on the brick background
]

const KEY = 'tennis-bracket-theme'
// 'classic' (the old default) and anything unknown open as the Default theme
export const findTheme = (id) => THEMES.find((t) => t.id === id) || THEMES[0]

function saved() {
  try {
    return findTheme(localStorage.getItem(KEY)).id
  } catch {
    return THEMES[0].id
  }
}

// The browser tab's icon (and a phone's home-screen icon): the logo's racquet in the theme's
// colors (--icon-tile and --logo-accent in App.css). An SVG straight away; then a PNG, which
// every browser shows (Safari doesn't show SVG icons) and phones use for the home screen.
let iconTurn = 0
function setIcons() {
  const css = getComputedStyle(document.documentElement)
  const svg = racquetIcon(css.getPropertyValue('--icon-tile').trim(), css.getPropertyValue('--logo-accent').trim())
  const svgUrl = `data:image/svg+xml,${encodeURIComponent(svg)}`
  const icon = document.querySelector("link[rel='icon']")
  icon?.setAttribute('href', svgUrl)
  const turn = ++iconTurn // a quick change of theme: only the latest one's PNG is used
  const img = new Image()
  img.onload = () => {
    if (turn !== iconTurn) return
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 180
    canvas.getContext('2d').drawImage(img, 0, 0, 180, 180)
    const png = canvas.toDataURL('image/png')
    icon?.setAttribute('href', png)
    document.querySelector("link[rel='apple-touch-icon']")?.setAttribute('href', png)
  }
  img.src = svgUrl
}

// Returns the full theme object ({ id, name, emoji }) and a setter that takes an id.
// persist: false (viewers) = follow the host's theme without changing your own saved choice.
export function useTheme({ persist = true } = {}) {
  const [id, setId] = useState(saved)
  const theme = findTheme(id)

  useEffect(() => {
    document.documentElement.dataset.theme = theme.id
    setIcons()
    // Tint the phone's browser bar to match the page background
    const bar = getComputedStyle(document.documentElement).getPropertyValue('--surround').trim()
    document.querySelector("meta[name='theme-color']")?.setAttribute('content', bar)
    if (!persist) return
    try {
      localStorage.setItem(KEY, theme.id)
    } catch {
      // storage blocked: theme still applies for this visit
    }
  }, [theme, persist])

  return [theme, setId]
}
