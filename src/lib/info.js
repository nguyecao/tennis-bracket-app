// Tournament info: free text the host writes (where, when, format, prizes, contact...).
export const MAX_INFO = 1000

export const isInfo = (s) => typeof s === 'string' && s.length <= MAX_INFO

// Split text into plain parts and web addresses, so addresses can be shown as links.
// Returns [{ text, href? }]. Trailing punctuation (e.g. "see site.com.") stays outside the link.
export function linkParts(text) {
  const parts = []
  const re = /\b(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)/gi
  let last = 0
  for (const m of text.matchAll(re)) {
    let url = m[0]
    const trail = /[.,;:!?)\]'"]+$/.exec(url)?.[0] || ''
    if (trail) url = url.slice(0, -trail.length)
    if (m.index > last) parts.push({ text: text.slice(last, m.index) })
    parts.push({ text: url, href: /^https?:/i.test(url) ? url : `https://${url}` })
    last = m.index + url.length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}
