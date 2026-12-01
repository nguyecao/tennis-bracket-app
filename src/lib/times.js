// Match times: when a match is scheduled, as "HH:MM" (24-hour) on the tournament's day.
// Saved in the tournament as times: { [matchId]: "HH:MM" }, so viewers see them too.

export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)

export const isTimes = (times) =>
  !!times &&
  typeof times === 'object' &&
  !Array.isArray(times) &&
  Object.keys(times).length <= 2000 &&
  Object.values(times).every(isTime)

// "14:30" -> "2:30 PM" (or "14:30", following the device's clock style)
export function formatTime(hhmm) {
  if (!isTime(hhmm)) return ''
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

