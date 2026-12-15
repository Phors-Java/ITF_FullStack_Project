// Server times without a zone are UTC; show them in Cambodia time.
export const when = v => {
  if (!v) return ''
  const s = String(v)
  const d = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? new Date(s.replace(' ', 'T') + 'Z') : new Date(s)
  return d.toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh' })
}

export const daysUntil = (date, today) => Math.round((new Date(date) - new Date(today)) / 864e5)