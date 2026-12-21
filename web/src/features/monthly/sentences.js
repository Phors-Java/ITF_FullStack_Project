// Khmer wording for the monthly report: month names, digits, and the sentences
// that are built from the daily log and from the other modules.
const DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩']
const MONTHS = ['មករា', 'កុម្ភៈ', 'មីនា', 'មេសា', 'ឧសភា', 'មិថុនា', 'កក្កដា', 'សីហា', 'កញ្ញា', 'តុលា', 'វិច្ឆិកា', 'ធ្នូ']

export const khmerDigits = value => String(value).replace(/\d/g, d => DIGITS[Number(d)])
export const khmerMonth = month => MONTHS[Number(month) - 1] || ''

// "2026-11" -> "ខែវិច្ឆិកា ឆ្នាំ២០២៦"
export const monthLabel = ym => {
  const [y, m] = String(ym).split('-')
  return `ខែ${khmerMonth(m)} ឆ្នាំ${khmerDigits(y)}`
}

// "2026-02-02" -> "ថ្ងៃទី២ ខែកុម្ភៈ ឆ្នាំ២០២៦"
export const longDate = iso => {
  const [y, m, d] = String(iso).slice(0, 10).split('-')
  return `ថ្ងៃទី${khmerDigits(Number(d))} ខែ${khmerMonth(m)} ឆ្នាំ${khmerDigits(y)}`
}

export const signDateToday = () => {
  const iso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
  return `រាជធានីភ្នំពេញ ${longDate(iso)}`
}

export const dayLine = (iso, description, withDate) => (withDate ? `នា${longDate(iso)} ${description}` : description)

export const UNITS = {
  it_office: { label: 'ការិយាល័យ', name: 'បច្ចេកទេសព័ត៌មានវិទ្យា', signer: 'ប្រធានការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា' },
  it_faculty: { label: 'មហាវិទ្យាល័យ', name: 'ព័ត៌មានវិទ្យា', signer: 'មហាវិទ្យាល័យព័ត៌មានវិទ្យា\nព្រឹទ្ធបុរសជំនួយ' },
}

const n = v => khmerDigits(Number(v || 0))
const money = v => khmerDigits(Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

// Turns the numbers returned by /monthly/suggestions into sentences. Zero counts are left out.
export function suggestionLines(s) {
  const out = []
  const r = s?.repairs
  if (r && r.completed > 0) {
    const parts = [['បុគ្គលិក', r.staff], ['សាស្ត្រាចារ្យ', r.lecturer], ['និស្សិត', r.student]].filter(([, v]) => v > 0).map(([k, v]) => `${k} ${n(v)}`)
    out.push(`បានជួសជុលឧបករណ៍រួចរាល់ចំនួន ${n(r.completed)} គ្រឿង${parts.length ? ` (${parts.join(' ')})` : ''}`)
  }
  if (r && r.returned > 0) out.push(`បានប្រគល់ឧបករណ៍ជួសជុលជូនម្ចាស់វិញចំនួន ${n(r.returned)} គ្រឿង`)
  if (s?.documents_in > 0) out.push(`បានទទួលឯកសារ ឬរបាយការណ៍ចូលចំនួន ${n(s.documents_in)} ច្បាប់`)
  const d = s?.documents_out
  if (d && d.sent > 0) out.push(`បានផ្ញើឯកសារ ឬរបាយការណ៍ចេញចំនួន ${n(d.sent)} ច្បាប់ (រួចរាល់ ${n(d.done)} ច្បាប់)`)
  const e = s?.expenses
  if (e && e.items > 0) out.push(`បានទិញសម្ភារៈចំនួន ${n(e.items)} មុខ ជាទឹកប្រាក់សរុប $${money(e.total)}`)
  if (s?.inspections > 0) out.push(`បានត្រួតពិនិត្យសម្ភារៈចំនួន ${n(s.inspections)} ដង`)
  if (s?.inventory_purchases > 0) out.push(`បានទិញចូលសម្ភារៈ IT ថ្មីចំនួន ${n(s.inventory_purchases)} មុខ`)
  return out
}