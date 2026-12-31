
import { Fragment, useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import * as i18n from '../../shared/i18n'
import { resizeImage } from '../../shared/image'
import Avatar from '../../shared/components/Avatar'

const km = i18n.km || {}
const GENDERS = ['male', 'female']

const FIELDS = [
  { key: 'name', label: 'Name', required: true, width: 26, aliases: ['name', 'fullname'] },
  { key: 'gender', label: 'Gender', required: true, width: 10, aliases: ['gender', 'sex'] },
  { key: 'position', label: 'Position', required: true, width: 22, aliases: ['position', 'role', 'jobtitle', 'title'] },
  { key: 'institution', label: 'Institution', width: 24, aliases: ['institution', 'organization', 'organisation', 'office'] },
  { key: 'date_of_birth', label: 'Date of birth', width: 16, aliases: ['dateofbirth', 'dob', 'birthdate', 'birthday'] },
  { key: 'phone', label: 'Phone', width: 16, aliases: ['phone', 'phonenumber', 'tel', 'telephone', 'mobile'] },
  { key: 'email', label: 'Email', width: 28, aliases: ['email', 'emailaddress'] },
  { key: 'telegram_chat_id', label: 'Telegram Chat ID', width: 24, aliases: ['telegramchatid', 'telegramid', 'chatid'] },
  { key: 'work_hours', label: 'Working hours', width: 18, aliases: ['workinghours', 'workhours', 'hours', 'schedule'] },
  { key: 'start_date', label: 'Start date', width: 16, aliases: ['startdate', 'joindate', 'datejoined', 'hiredate'] },
]

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const todayStr = () =>
  new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
  })

const norm = s =>
  String(s ?? '').toLowerCase().replace(/[\s_\-:.()/]/g, '')

const kmOf = key => km[key] || ''

function elapsed(from) {
  if (!from) return null

  const [fy, fm, fd] = String(from).slice(0, 10).split('-').map(Number)
  const [ty, tm, td] = todayStr().split('-').map(Number)

  let months = (ty - fy) * 12 + (tm - fm)

  if (td < fd) months -= 1

  return months < 0
    ? null
    : {
        years: Math.floor(months / 12),
        months: months % 12,
      }
}

const sinceText = s =>
  s
    ? `${s.years} ${tr('years')}${s.months ? ` ${s.months} ${tr('months')}` : ''}`
    : '-'

function saveFile(buffer, name) {
  const url = URL.createObjectURL(
    new Blob([buffer], { type: XLSX_TYPE })
  )

  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()

  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

async function excel() {
  const mod = await import('exceljs')
  return mod.default || mod
}

function cellText(v) {
  if (v == null) return ''

  if (v instanceof Date) {
    return v.toISOString().slice(0, 10)
  }

  if (typeof v === 'object') {
    if (v.richText) {
      return v.richText.map(t => t.text).join('')
    }

    if ('result' in v) return cellText(v.result)
    if ('text' in v) return cellText(v.text)

    return ''
  }

  return String(v).trim()
}

function genderOf(value) {
  const n = norm(value)

  if (!n) return ''

  if (['male', 'm', 'man', norm(kmOf('Male'))].includes(n)) {
    return 'male'
  }

  if (['female', 'f', 'woman', 'girl', norm(kmOf('Female'))].includes(n)) {
    return 'female'
  }

  return n
}

function isoDate(text) {
  const s = String(text || '').trim()

  if (!s) return ''

  const a = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  const b = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)

  let y, mo, d

  if (a) {
    y = a[1]
    mo = a[2]
    d = a[3]
  } else if (b) {
    d = b[1]
    mo = b[2]
    y = b[3]
  } else {
    return s
  }

  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const t = new Date(`${iso}T00:00:00Z`)

  return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso
    ? s
    : iso
}

const matches = (field, header) => {
  const n = norm(header)

  if (!n) return false

  return (
    field.aliases.includes(n) ||
    n === norm(field.label) ||
    (kmOf(field.label) !== '' && n === norm(kmOf(field.label)))
  )
}

async function readSheet(file) {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()

  try {
    await wb.xlsx.load(await file.arrayBuffer())
  } catch {
    throw new Error('Cannot read this Excel file. Use the template (.xlsx)')
  }

  const ws = wb.worksheets[0]

  if (!ws) throw new Error('The file has no sheet')

  const columns = {}
  const unknown = []

  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const header = cellText(cell.value)
    const field = FIELDS.find(f => matches(f, header))

    if (field && !columns[field.key]) {
      columns[field.key] = col
    } else if (header) {
      unknown.push(header)
    }
  })

  const missing = FIELDS
    .filter(f => f.required && !columns[f.key])
    .map(f => f.label)

  const rows = []

  ws.eachRow({ includeEmpty: false }, (row, number) => {
    if (number === 1) return

    const item = { row: number }
    let any = false

    for (const f of FIELDS) {
      let value = columns[f.key]
        ? row.getCell(columns[f.key]).value
        : null

      if (f.key === 'phone' && typeof value === 'number') {
        value = String(value)

        if (value.length >= 8 && value.length <= 9) {
          value = `0${value}`
        }
      }

      let text = cellText(value)

      if (f.key === 'gender') {
        text = genderOf(text)
      }

      if (f.key === 'date_of_birth' || f.key === 'start_date') {
        text = isoDate(text)
      }

      if (text) any = true

      item[f.key] = text
    }

    if (any) rows.push(item)
  })

  return { rows, missing, unknown }
}

const issues = r => [
  !r.name && 'Name',
  !GENDERS.includes(r.gender) && 'Gender',
  !r.position && 'Position',
].filter(Boolean)

async function downloadTemplate() {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Staff')

  ws.columns = FIELDS.map(f => ({
    header: f.label,
    key: f.key,
    width: f.width,
  }))

  ws.getRow(1).font = { bold: true }

  ws.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD9E2F3' },
  }

  ws.getColumn('phone').numFmt = '@'
  ws.getColumn('telegram_chat_id').numFmt = '@'
  ws.getColumn('date_of_birth').numFmt = 'yyyy-mm-dd'
  ws.getColumn('start_date').numFmt = 'yyyy-mm-dd'

  for (let r = 2; r <= 501; r++) {
    ws.getCell(`B${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"male,female"'],
    }
  }

  ws.views = [{ state: 'frozen', ySplit: 1 }]

  const notes = wb.addWorksheet('Notes')
  notes.getColumn(1).width = 110

  ;[
    'Fill in one person per row on the Staff sheet. Do not rename the header row.',
    'Required columns: Name, Gender (male or female), Position.',
    'Dates: YYYY-MM-DD (for example 1998-05-20) or DD/MM/YYYY.',
    'Keep the Phone column as Text so the leading 0 is not lost.',
    'Telegram Chat ID is optional. Each staff member must start the MSM bot first.',
    'Rows with an Email or a Name + Phone that already exists are skipped.',
    'Maximum 500 rows per import. Only .xlsx files.',
    'Example: Sok Dara | male | Technician | AGA Institute | 1998-05-20 | 012 345 678 | sok.dara@example.com | 123456789 | 08:00 - 17:00 | 2022-01-10',
  ].forEach(line => notes.addRow([line]))

  saveFile(
    await wb.xlsx.writeBuffer(),
    'technical_staff_template.xlsx'
  )
}

async function exportExcel(rows) {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Staff')

  ws.columns = FIELDS.map(f => ({
    header: f.label,
    key: f.key,
    width: f.width,
  }))

  ws.getRow(1).font = { bold: true }

  ws.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD9E2F3' },
  }

  ws.getColumn('phone').numFmt = '@'
  ws.getColumn('telegram_chat_id').numFmt = '@'

  rows.forEach(r => {
    ws.addRow(
      Object.fromEntries(
        FIELDS.map(f => [f.key, r[f.key] ?? ''])
      )
    )
  })

  ws.views = [{ state: 'frozen', ySplit: 1 }]

  saveFile(
    await wb.xlsx.writeBuffer(),
    `technical_staff_${todayStr()}.xlsx`
  )
}

function Modal({ title, onClose, children, large }) {
  return (
    <>
      <div className="modal-backdrop fade show" />

      <div
        className="modal fade show d-block"
        tabIndex="-1"
        role="dialog"
        onMouseDown={e =>
          e.target === e.currentTarget && onClose()
        }
      >
        <div
          className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${large ? 'modal-lg' : ''}`}
        >
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title">{title}</h5>

              <button
                type="button"
                className="btn-close"
                onClick={onClose}
                aria-label={tr('Close')}
              />
            </div>

            {children}
          </div>
        </div>
      </div>
    </>
  )
}

const blank = () => ({
  name: '',
  gender: '',
  position: '',
  institution: '',
  date_of_birth: '',
  phone: '',
  email: '',
  telegram_chat_id: '',
  work_hours: '',
  start_date: '',
})

function StaffForm({
  item,
  positions,
  institutions,
  onClose,
  onSaved,
}) {
  const [f, setF] = useState(
    item
      ? Object.fromEntries(
          Object.keys(blank()).map(k => [k, item[k] ?? ''])
        )
      : blank()
  )

  const [photo, setPhoto] = useState(item?.photo || '')
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const set = (k, v) =>
    setF(prev => ({ ...prev, [k]: v }))

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''

    if (!file) return

    try {
      setPhoto(await resizeImage(file, 512, true))
      setDirty(true)
    } catch (err) {
      setError(err.message)
    }
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')

    const clean = v =>
      typeof v === 'string' ? v.trim() : v

    const body = Object.fromEntries(
      Object.entries(f).map(([k, v]) => [
        k,
        clean(v) === '' ? null : clean(v),
      ])
    )

    if (!item || dirty) {
      body.photo = photo || null
    }

    try {
      await api(
        item ? `/staff/${item.id}` : '/staff',
        {
          method: item ? 'PUT' : 'POST',
          body: JSON.stringify(body),
        }
      )

      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const input = (k, label, type = 'text', extra = {}) => (
    <div className="col-md-6">
      <label className="form-label small mb-0">
        {tr(label)}
      </label>

      <input
        className="form-control"
        type={type}
        value={f[k]}
        onChange={e => set(k, e.target.value)}
        {...extra}
      />
    </div>
  )

  return (
    <Modal
      title={tr(item ? 'Edit staff' : 'Add staff')}
      onClose={onClose}
      large
    >
      <form onSubmit={submit}>
        <div className="modal-body">
          {error && (
            <div className="alert alert-danger">
              {error}
            </div>
          )}

          <div className="d-flex align-items-center gap-3 mb-3">
            <Avatar
              src={photo}
              name={f.name || '?'}
              size={88}
            />

            <div>
              <label className="btn btn-sm btn-outline-primary mb-1">
                <i className="bi bi-camera" /> {tr('Choose image')}

                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={pick}
                />
              </label>

              {photo && (
                <div>
                  <button
                    type="button"
                    className="btn btn-sm btn-link text-danger p-0"
                    onClick={() => {
                      setPhoto('')
                      setDirty(true)
                    }}
                  >
                    {tr('Remove image')}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="row g-2">
            {input('name', 'Name', 'text', {
              required: true,
              maxLength: 150,
            })}

            <div className="col-md-6">
              <label className="form-label small mb-0">
                {tr('Gender')}
              </label>

              <select
                className="form-select"
                required
                value={f.gender}
                onChange={e => set('gender', e.target.value)}
              >
                <option value="" disabled>-</option>

                {GENDERS.map(g => (
                  <option key={g} value={g}>
                    {tr(g)}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-6">
              <label className="form-label small mb-0">
                {tr('Position')}
              </label>

              <input
                className="form-control"
                list="staff-positions"
                required
                maxLength="100"
                value={f.position}
                onChange={e => set('position', e.target.value)}
              />

              <datalist id="staff-positions">
                {positions.map(p => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div className="col-md-6">
              <label className="form-label small mb-0">
                {tr('Institution')}
              </label>

              <input
                className="form-control"
                list="staff-institutions"
                maxLength="150"
                value={f.institution}
                onChange={e => set('institution', e.target.value)}
              />

              <datalist id="staff-institutions">
                {institutions.map(p => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            {input('date_of_birth', 'Date of birth', 'date', {
              max: todayStr(),
            })}

            {input('phone', 'Phone', 'tel', {
              maxLength: 20,
              placeholder: '012 345 678',
            })}

            {input('email', 'Email', 'email', {
              maxLength: 150,
            })}

            {input('telegram_chat_id', 'Telegram Chat ID', 'text', {
              maxLength: 100,
              placeholder: 'Example: 123456789',
            })}

            {input('work_hours', 'Working hours', 'text', {
              maxLength: 100,
              placeholder: '08:00 - 17:00',
            })}

            {input('start_date', 'Start date', 'date')}
          </div>

          <div className="form-text mt-2">
            {tr('Telegram Chat ID')} — Enter the personal Telegram Chat ID of this staff member.
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
          >
            {tr('Cancel')}
          </button>

          <button
            className="btn btn-primary"
            disabled={busy}
          >
            {tr('Save')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Details({
  item,
  canEdit,
  onClose,
  onEdit,
  onZoom,
}) {
  const age = elapsed(item.date_of_birth)

  const rows = [
    ['Gender', tr(item.gender)],
    ['Position', item.position],
    ['Institution', item.institution || '-'],

    [
      'Date of birth',
      item.date_of_birth
        ? `${item.date_of_birth}${age ? ` (${tr('Age')} ${age.years})` : ''}`
        : '-',
    ],

    [
      'Phone',
      item.phone
        ? <a href={`tel:${item.phone.replace(/\s+/g, '')}`}>{item.phone}</a>
        : '-',
    ],

    [
      'Email',
      item.email
        ? <a href={`mailto:${item.email}`}>{item.email}</a>
        : '-',
    ],

    ['Telegram Chat ID', item.telegram_chat_id || '-'],
    ['Working hours', item.work_hours || '-'],

    [
      'Start date',
      item.start_date
        ? `${item.start_date} (${sinceText(elapsed(item.start_date))})`
        : '-',
    ],
  ]

  return (
    <Modal
      title={tr('Staff details')}
      onClose={onClose}
      large
    >
      <div className="modal-body">
        <div className="row g-3">
          <div className="col-md-5 text-center">
            {item.photo ? (
              <img
                src={item.photo}
                alt={item.name}
                className="img-fluid rounded border"
                style={{
                  cursor: 'zoom-in',
                  maxHeight: 340,
                }}
                onClick={() => onZoom(item.photo)}
              />
            ) : (
              <Avatar name={item.name} size={160} />
            )}
          </div>

          <div className="col-md-7">
            <h5 className="mb-1">{item.name}</h5>

            <span className="badge text-bg-primary mb-3">
              {item.position}
            </span>

            <dl className="row small mb-0">
              {rows.map(([k, v]) => (
                <Fragment key={k}>
                  <dt className="col-5">{tr(k)}</dt>
                  <dd className="col-7">{v}</dd>
                </Fragment>
              ))}
            </dl>
          </div>
        </div>
      </div>

      <div className="modal-footer">
        {canEdit && (
          <button
            className="btn btn-outline-primary"
            onClick={onEdit}
          >
            <i className="bi bi-pencil-square" /> {tr('Edit')}
          </button>
        )}

        <button
          className="btn btn-secondary"
          onClick={onClose}
        >
          {tr('Close')}
        </button>
      </div>
    </Modal>
  )
}

function ImportDialog({ onClose, onDone }) {
  const [parsed, setParsed] = useState(null)
  const [result, setResult] = useState(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function pick(e) {
    const file = e.target.files[0]
    e.target.value = ''

    if (!file) return

    setError('')
    setParsed(null)
    setResult(null)

    if (!/\.xlsx$/i.test(file.name)) {
      return setError('Please choose an .xlsx file')
    }

    if (file.size > 5000000) {
      return setError('File must be under 5 MB')
    }

    setBusy(true)

    try {
      const data = await readSheet(file)

      if (data.rows.length > 500) {
        throw new Error('Maximum 500 rows per import')
      }

      setParsed(data)
      setFileName(file.name)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function run() {
    setBusy(true)
    setError('')

    try {
      setResult(
        await api('/staff/import', {
          method: 'POST',
          body: JSON.stringify({
            rows: parsed.rows,
          }),
        })
      )

      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const problems = parsed
    ? parsed.rows.filter(r => issues(r).length).length
    : 0

  const blocked =
    !parsed ||
    parsed.rows.length === 0 ||
    parsed.missing.length > 0

  return (
    <Modal
      title={tr('Import Excel')}
      onClose={onClose}
      large
    >
      <div className="modal-body">
        {error && (
          <div className="alert alert-danger">
            {error}
          </div>
        )}

        {!result && (
          <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
            <label className={`btn btn-primary mb-0 ${busy ? 'disabled' : ''}`}>
              <i className="bi bi-file-earmark-excel" /> {tr('Choose Excel file')}

              <input
                type="file"
                accept=".xlsx"
                hidden
                onChange={pick}
                disabled={busy}
              />
            </label>

            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={() =>
                downloadTemplate().catch(err =>
                  setError(err.message)
                )
              }
            >
              <i className="bi bi-download" /> {tr('Download template')}
            </button>

            {fileName && (
              <span className="text-muted small">
                {fileName}
              </span>
            )}

            {busy && (
              <span className="spinner-border spinner-border-sm" />
            )}
          </div>
        )}

        {parsed && !result && (
          <>
            {parsed.missing.length > 0 && (
              <div className="alert alert-danger py-2">
                Missing column: {parsed.missing.join(', ')}
              </div>
            )}

            {parsed.unknown.length > 0 && (
              <div className="alert alert-warning py-2 small">
                Ignored columns: {parsed.unknown.join(', ')}
              </div>
            )}

            <div className="mb-2">
              {tr('Rows found')}: <strong>{parsed.rows.length}</strong>

              {problems > 0 && (
                <span className="ms-3 text-warning">
                  {tr('Rows with problems')}: <strong>{problems}</strong>
                </span>
              )}
            </div>

            <div className="table-responsive">
              <table className="table table-sm align-middle">
                <thead>
                  <tr>
                    <th>{tr('Row')}</th>

                    {FIELDS.slice(0, 6).map(f => (
                      <th key={f.key}>{tr(f.label)}</th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {parsed.rows.slice(0, 10).map(r => (
                    <tr
                      key={r.row}
                      className={issues(r).length ? 'table-warning' : ''}
                    >
                      <td>{r.row}</td>

                      {FIELDS.slice(0, 6).map(f => (
                        <td key={f.key}>
                          {r[f.key] || '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {parsed.rows.length > 10 && (
              <div className="small text-muted">
                + {parsed.rows.length - 10} ...
              </div>
            )}
          </>
        )}

        {result && (
          <>
            <div className="alert alert-success">
              {tr('Imported')}: <strong>{result.created}</strong>

              {result.skipped.length > 0 && (
                <>
                  {' · '}
                  {tr('Skipped')}: <strong>{result.skipped.length}</strong>
                </>
              )}
            </div>

            {result.skipped.length > 0 && (
              <div className="table-responsive">
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th>{tr('Row')}</th>
                      <th>{tr('Name')}</th>
                      <th>{tr('Reason')}</th>
                    </tr>
                  </thead>

                  <tbody>
                    {result.skipped.map(s => (
                      <tr key={s.row}>
                        <td>{s.row}</td>
                        <td>{s.name || '-'}</td>
                        <td>{s.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      <div className="modal-footer">
        <button
          className="btn btn-secondary"
          onClick={onClose}
        >
          {tr('Close')}
        </button>

        {!result && (
          <button
            className="btn btn-primary"
            disabled={busy || blocked}
            onClick={run}
          >
            {tr('Import now')}
          </button>
        )}
      </div>
    </Modal>
  )
}

export default function StaffPage({ user }) {
  const can = p =>
    user.is_admin || user.permissions.includes(p)

  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [gender, setGender] = useState('')
  const [position, setPosition] = useState('')
  const [institution, setInstitution] = useState('')
  const [sort, setSort] = useState('name')

  const [view, setView] = useState(
    localStorage.getItem('staff_view') || 'cards'
  )

  const [modal, setModal] = useState(null)
  const [zoom, setZoom] = useState(null)

  const load = () =>
    api('/staff')
      .then(setItems)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))

  useEffect(() => {
    load()
  }, [])

  const changeView = v => {
    setView(v)
    localStorage.setItem('staff_view', v)
  }

  const saved = () => {
    setModal(null)
    load()
  }

  const positions = useMemo(
    () =>
      [...new Set(items.map(i => i.position).filter(Boolean))].sort(),
    [items]
  )

  const institutions = useMemo(
    () =>
      [...new Set(items.map(i => i.institution).filter(Boolean))].sort(),
    [items]
  )

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()

    const list = items.filter(s =>
      (!gender || s.gender === gender) &&
      (!position || s.position === position) &&
      (!institution || s.institution === institution) &&
      (
        !q ||
        [
          s.name,
          s.position,
          s.institution,
          s.phone,
          s.email,
          s.telegram_chat_id,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    )

    const order = {
      name: (a, b) => a.name.localeCompare(b.name),

      newest: (a, b) =>
        String(b.start_date || '').localeCompare(
          String(a.start_date || '')
        ),

      longest: (a, b) =>
        (a.start_date ? 0 : 1) - (b.start_date ? 0 : 1) ||
        String(a.start_date || '').localeCompare(
          String(b.start_date || '')
        ),
    }[sort]

    return [...list].sort(order)
  }, [items, search, gender, position, institution, sort])

  async function remove(item) {
    if (
      !window.confirm(
        `${tr('Delete this staff member?')} ${item.name}`
      )
    ) {
      return
    }

    try {
      await api(`/staff/${item.id}`, {
        method: 'DELETE',
      })

      setModal(null)
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  const stats = [
    ['Total staff', shown.length, 'people', 'g1'],
    ['Male', shown.filter(s => s.gender === 'male').length, 'gender-male', 'g4'],
    ['Female', shown.filter(s => s.gender === 'female').length, 'gender-female', 'g5'],
    ['Positions', new Set(shown.map(s => s.position)).size, 'award', 'g3'],
  ]

  const actions = s => (
    <div className="btn-group btn-group-sm">
      <button
        className="btn btn-outline-primary"
        title={tr('View')}
        onClick={() => setModal({ type: 'view', item: s })}
      >
        <i className="bi bi-eye" />
      </button>

      {can('staff.update') && (
        <button
          className="btn btn-outline-secondary"
          title={tr('Edit')}
          onClick={() => setModal({ type: 'form', item: s })}
        >
          <i className="bi bi-pencil-square" />
        </button>
      )}

      {user.is_admin && (
        <button
          className="btn btn-outline-danger"
          title={tr('Delete')}
          onClick={() => remove(s)}
        >
          <i className="bi bi-trash" />
        </button>
      )}
    </div>
  )

  return (
    <div>
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <h4 className="mb-0 me-auto">
          {tr('Technical Staff')}
        </h4>

        <div className="btn-group">
          <button
            className={`btn btn-outline-secondary ${view === 'cards' ? 'active' : ''}`}
            onClick={() => changeView('cards')}
            title={tr('Cards')}
          >
            <i className="bi bi-grid-3x3-gap" />
          </button>

          <button
            className={`btn btn-outline-secondary ${view === 'table' ? 'active' : ''}`}
            onClick={() => changeView('table')}
            title={tr('Table')}
          >
            <i className="bi bi-list-ul" />
          </button>
        </div>

        {can('staff.create') && (
          <button
            className="btn btn-outline-primary"
            onClick={() => setModal({ type: 'import' })}
          >
            <i className="bi bi-file-earmark-arrow-up" /> {tr('Import Excel')}
          </button>
        )}

        <button
          className="btn btn-outline-success"
          disabled={!shown.length}
          onClick={() =>
            exportExcel(shown).catch(e => setError(e.message))
          }
        >
          <i className="bi bi-file-earmark-excel" /> {tr('Export Excel')}
        </button>

        {can('staff.create') && (
          <button
            className="btn btn-primary"
            onClick={() => setModal({ type: 'form', item: null })}
          >
            <i className="bi bi-plus-lg" /> {tr('Add staff')}
          </button>
        )}
      </div>

      {error && (
        <div className="alert alert-danger">
          {error}
        </div>
      )}

      <div className="row g-3 mb-3">
        {stats.map(([label, value, icon, tone]) => (
          <div className="col-6 col-xl-3" key={label}>
            <div className={`gcard ${tone} p-3 h-100`}>
              <i className={`bi bi-${icon} gicon`} />

              <div className="fs-3 fw-semibold lh-1 mt-2">
                {value}
              </div>

              <div className="small opacity-75 mt-1">
                {tr(label)}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="row g-2 mb-3">
        <div className="col-lg-3">
          <div className="input-group">
            <span className="input-group-text">
              <i className="bi bi-search" />
            </span>

            <input
              className="form-control"
              placeholder={tr('Search')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="col-6 col-lg-2">
          <select
            className="form-select"
            value={gender}
            onChange={e => setGender(e.target.value)}
          >
            <option value="">{tr('All genders')}</option>

            {GENDERS.map(g => (
              <option key={g} value={g}>
                {tr(g)}
              </option>
            ))}
          </select>
        </div>

        <div className="col-6 col-lg-2">
          <select
            className="form-select"
            value={position}
            onChange={e => setPosition(e.target.value)}
          >
            <option value="">{tr('All positions')}</option>

            {positions.map(p => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>

        <div className="col-6 col-lg-3">
          <select
            className="form-select"
            value={institution}
            onChange={e => setInstitution(e.target.value)}
          >
            <option value="">{tr('All institutions')}</option>

            {institutions.map(p => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>

        <div className="col-6 col-lg-2">
          <select
            className="form-select"
            value={sort}
            onChange={e => setSort(e.target.value)}
            aria-label={tr('Sort by')}
          >
            <option value="name">
              {tr('Sort by')}: {tr('Name')}
            </option>

            <option value="newest">
              {tr('Newest hire')}
            </option>

            <option value="longest">
              {tr('Longest service')}
            </option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="text-center text-muted mt-5">
          <div className="spinner-border" />
        </div>
      ) : shown.length === 0 ? (
        <div className="text-center text-muted py-5">
          <i className="bi bi-people fs-1" />
          <div>{tr('No data')}</div>
        </div>
      ) : view === 'cards' ? (
        <div className="row g-3">
          {shown.map(s => (
            <div
              className="col-sm-6 col-lg-4 col-xxl-3"
              key={s.id}
            >
              <div className="card h-100 border-0 shadow-sm staff-card">
                <div className={`staff-banner g${(s.id % 6) + 1}`} />

                <div
                  className="text-center staff-photo"
                  style={{
                    cursor: s.photo ? 'zoom-in' : 'default',
                  }}
                  onClick={() => s.photo && setZoom(s.photo)}
                >
                  <Avatar
                    src={s.photo}
                    name={s.name}
                    size={96}
                  />
                </div>

                <div className="card-body text-center pt-2">
                  <h6
                    className="mb-1 text-truncate"
                    title={s.name}
                  >
                    {s.name}
                  </h6>

                  <span className="badge text-bg-primary">
                    {s.position}
                  </span>

                  <div className="small text-muted mt-1 text-truncate">
                    {s.institution || ''}
                  </div>

                  <hr className="my-2" />

                  <div className="small text-start">
                    <div className="text-truncate">
                      <i className={`bi bi-gender-${s.gender === 'female' ? 'female' : 'male'} me-2`} />
                      {tr(s.gender)}
                      {s.date_of_birth && elapsed(s.date_of_birth)
                        ? ` · ${tr('Age')} ${elapsed(s.date_of_birth).years}`
                        : ''}
                    </div>

                    <div className="text-truncate">
                      <i className="bi bi-telephone me-2" />
                      {s.phone || '-'}
                    </div>

                    <div className="text-truncate">
                      <i className="bi bi-envelope me-2" />
                      {s.email || '-'}
                    </div>

                    <div className="text-truncate">
                      <i className="bi bi-clock me-2" />
                      {s.work_hours || '-'}
                    </div>

                    <div className="text-truncate">
                      <i className="bi bi-calendar-check me-2" />
                      {s.start_date
                        ? sinceText(elapsed(s.start_date))
                        : '-'}
                    </div>
                  </div>
                </div>

                <div className="card-footer bg-transparent border-0 pt-0 pb-3 text-center">
                  {actions(s)}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle">
            <thead>
              <tr>
                <th></th>
                <th>{tr('Name')}</th>
                <th>{tr('Gender')}</th>
                <th>{tr('Position')}</th>
                <th>{tr('Institution')}</th>
                <th>{tr('Phone')}</th>
                <th>{tr('Email')}</th>
                <th>Telegram Chat ID</th>
                <th>{tr('Working hours')}</th>
                <th>{tr('Start date')}</th>
                <th></th>
              </tr>
            </thead>

            <tbody>
              {shown.map(s => (
                <tr key={s.id}>
                  <td style={{ width: 52 }}>
                    <Avatar
                      src={s.photo}
                      name={s.name}
                      size={40}
                    />
                  </td>

                  <td>{s.name}</td>
                  <td>{tr(s.gender)}</td>
                  <td>{s.position}</td>
                  <td>{s.institution || '-'}</td>
                  <td>{s.phone || '-'}</td>
                  <td>{s.email || '-'}</td>
                  <td>{s.telegram_chat_id || '-'}</td>
                  <td>{s.work_hours || '-'}</td>
                  <td>{s.start_date || '-'}</td>

                  <td className="text-nowrap">
                    {actions(s)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal?.type === 'form' && (
        <StaffForm
          item={modal.item}
          positions={positions}
          institutions={institutions}
          onClose={() => setModal(null)}
          onSaved={saved}
        />
      )}

      {modal?.type === 'view' && (
        <Details
          item={modal.item}
          canEdit={can('staff.update')}
          onClose={() => setModal(null)}
          onEdit={() =>
            setModal({
              type: 'form',
              item: modal.item,
            })
          }
          onZoom={setZoom}
        />
      )}

      {modal?.type === 'import' && (
        <ImportDialog
          onClose={() => setModal(null)}
          onDone={load}
        />
      )}

      {zoom && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
          style={{
            background: 'rgba(0,0,0,.85)',
            zIndex: 2000,
            cursor: 'zoom-out',
          }}
          onClick={() => setZoom(null)}
        >
          <img
            src={zoom}
            alt=""
            style={{
              maxWidth: '92vw',
              maxHeight: '92vh',
              borderRadius: 12,
            }}
          />
        </div>
      )}
    </div>
  )
}
