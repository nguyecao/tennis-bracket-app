// The racquet that stands in for the Q in the logo (and makes the favicon): an oval head with
// strings, an open throat and the handle as the Q's tail, tilted like it's held. One color.
// Drawn in a 100 × 100 box with the letters' baseline near the bottom; the handle reaches below it.

const HEAD = { cx: 46, cy: 40, rx: 24, ry: 31 } // inside the frame, where the strings go
const STEP = 5.5

// The strings: straight lines cut to the oval (worked out here, so there's no clip path to name)
function strings() {
  const { cx, cy, rx, ry } = HEAD
  const n = (v) => Math.round(v * 100) / 100
  let d = ''
  for (let x = cx - rx + STEP; x < cx + rx; x += STEP) {
    const h = ry * Math.sqrt(1 - ((x - cx) / rx) ** 2)
    d += `M${n(x)} ${n(cy - h)}V${n(cy + h)}`
  }
  for (let y = cy - ry + STEP; y < cy + ry; y += STEP) {
    const w = rx * Math.sqrt(1 - ((y - cy) / ry) ** 2)
    d += `M${n(cx - w)} ${n(y)}H${n(cx + w)}`
  }
  return d
}
const STRINGS = strings()

// Just the racquet, frame and handle ends included (measured from the drawing): the logo sizes
// this box to the letters' cap height, so the racquet runs from their tops to their baseline
export const RACQUET_BOX = '6.1 2.9 79.6 108.1'

// The drawing as SVG markup, in color (any CSS color, or currentColor to follow the text)
export function racquetShapes(color = 'currentColor') {
  return (
    `<g transform="rotate(-30 46 50)" fill="none" stroke="${color}" stroke-linecap="round">` +
    `<path d="${STRINGS}" stroke-width="1.5" opacity="0.6" stroke-linecap="butt"/>` +
    '<ellipse cx="46" cy="40" rx="28.5" ry="35.5" stroke-width="9"/>' +
    '<path d="M29 69Q46 79 46 90M63 69Q46 79 46 90" stroke-width="5"/>' +
    '<path d="M46 88V114" stroke-width="10.5"/>' +
    '<path d="M40 114H52" stroke-width="5"/>' +
    '</g>'
  )
}

// The favicon / app icon: the racquet on a rounded tile
export function racquetIcon(tile, color) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<rect width="100" height="100" rx="22" fill="${tile}"/>` +
    `<g transform="translate(16.5 12) scale(0.66)">${racquetShapes(color)}</g></svg>`
  )
}
