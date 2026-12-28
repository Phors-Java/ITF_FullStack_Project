import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import { branding } from '../../shared/theme/branding'
import {
  downloadRepairReportDocx,
  downloadRepairReportExcel,
} from '../repairs/repairReportExport'
import './RepairReportPrint.css'

const STORAGE_KEY = 'msm_repair_report_template_v2'

const categories = [
  { id: 'equipment', label: 'Equipment', icon: 'bi-pc-display' },
  { id: 'inspections', label: 'Inspections', icon: 'bi-clipboard-check' },
  { id: 'labs', label: 'Labs', icon: 'bi-building' },
  { id: 'repairs', label: 'Repair Management', icon: 'bi-tools' },
  { id: 'speed', label: 'Internet Speed', icon: 'bi-speedometer2' },
  { id: 'events', label: 'Events', icon: 'bi-calendar-event' },
]

const today = () => {
  const date = new Date()
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

const defaultContent = {
  instituteName: branding?.name || 'វិទ្យាស្ថាន',
  officeName: 'ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា',
  schoolYear: '2025-2026',

  reportTitle: 'របាយការណ៍',
  reportSubtitle:
    'ស្តីពី ការថែទាំ និងជួសជុលកុំព្យូទ័រ ជូនបុគ្គលិក សាស្ត្រាចារ្យ និងនិស្សិត នៃការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា',

  reportDate: today(),
  lunarDate: '',
  reportPlace: 'រាជធានីភ្នំពេញ',

  section1Title: '១. សេចក្តីផ្តើម',
  introduction:
    'ការថែទាំ និងជួសជុលកុំព្យូទ័រ គឺជាការងារចាំបាច់ក្នុងការធានាឱ្យឧបករណ៍បច្ចេកវិទ្យាព័ត៌មានវិទ្យាដំណើរការបានល្អ និងមានប្រសិទ្ធភាព។ ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា បានអនុវត្តការងារថែទាំ និងជួសជុលជូនបុគ្គលិក សាស្ត្រាចារ្យ និងនិស្សិត ដើម្បីគាំទ្រដល់ការបំពេញការងារ និងការសិក្សា។',

  section2Title: '២. គោលបំណងនៃការថែទាំ និងជួសជុលកុំព្យូទ័រ',
  objectives:
    'គោលបំណងនៃការថែទាំ និងជួសជុលកុំព្យូទ័រ រួមមាន៖\n១. ធានាឱ្យឧបករណ៍កុំព្យូទ័រដំណើរការបានល្អ និងមានប្រសិទ្ធភាព។\n២. ដោះស្រាយបញ្ហាបច្ចេកទេសជូនបុគ្គលិក សាស្ត្រាចារ្យ និងនិស្សិត។\n៣. កាត់បន្ថយការរំខានដល់ការបំពេញការងារ និងការសិក្សា។\n៤. តាមដានប្រវត្តិការថែទាំ និងជួសជុល ដើម្បីបង្កើនគុណភាពសេវាកម្ម។',

  section3Title: '៣. សកម្មភាពជួសជុល',
  staffTitle: 'ក. ផ្នែកបុគ្គលិក',
  lecturerTitle: 'ខ. ផ្នែកសាស្ត្រាចារ្យ',
  studentTitle: 'គ. ផ្នែកនិស្សិត',

  section4Title: '៤. សេចក្តីសន្និដ្ឋាន',
  conclusion:
    'តាមរយៈសកម្មភាពថែទាំ និងជួសជុលកុំព្យូទ័រខាងលើ ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា បានខិតខំផ្តល់សេវាកម្មជូនបុគ្គលិក សាស្ត្រាចារ្យ និងនិស្សិត។ ការងារនេះបានចូលរួមចំណែកក្នុងការគាំទ្រដល់ការបំពេញការងារ និងការសិក្សា។ ការិយាល័យនឹងបន្តពង្រឹងគុណភាពសេវាកម្ម និងការឆ្លើយតបចំពោះសំណើជួសជុលឱ្យកាន់តែមានប្រសិទ្ធភាព។',
}

function readSavedContent() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved
      ? { ...defaultContent, ...JSON.parse(saved) }
      : { ...defaultContent }
  } catch {
    return { ...defaultContent }
  }
}

function formatDate(value) {
  if (!value) return '....................'

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value))

  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)

  return date.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
  })
}

function requesterLabel(type) {
  const labels = {
    staff: 'បុគ្គលិក',
    lecturer: 'សាស្ត្រាចារ្យ',
    student: 'និស្សិត',
  }

  return labels[type] || type || '-'
}

function statusLabel(status) {
  const labels = {
    pending: 'កំពុងរង់ចាំ',
    in_progress: 'កំពុងជួសជុល',
    completed: 'បានបញ្ចប់',
    returned: 'បានប្រគល់ជូនវិញ',
  }

  return labels[status] || status || '-'
}

function getTicketDate(ticket) {
  return ticket.received_at || ticket.created_at || ''
}

function getTicketService(ticket) {
  return (
    [ticket.item_name, ticket.issue].filter(Boolean).join(' - ') ||
    ticket.description ||
    '-'
  )
}

function getTicketDepartment(ticket) {
  return ticket.department || ticket.faculty || '-'
}

function getTicketGroups(groups = {}) {
  return {
    staff: Array.isArray(groups.staff) ? groups.staff : [],
    lecturer: Array.isArray(groups.lecturer) ? groups.lecturer : [],
    student: Array.isArray(groups.student) ? groups.student : [],
  }
}

function Field({ label, children, className = '', hint }) {
  return (
    <label className={`repair-report-field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  )
}

function EditorSection({ number, title, description, children }) {
  return (
    <section className="repair-report-editor-section">
      <div className="repair-report-editor-section-heading">
        <span className="repair-report-section-number">{number}</span>
        <div>
          <h3>{title}</h3>
          {description && <p>{description}</p>}
        </div>
      </div>
      <div className="repair-report-editor-section-content">
        {children}
      </div>
    </section>
  )
}

function ReportTable({ tickets = [] }) {
  return (
    <div className="repair-report-table-wrap">
      <table className="repair-report-table">
        <thead>
          <tr>
            <th style={{ width: '7%' }}>ល.រ</th>
            <th style={{ width: '19%' }}>ឈ្មោះ</th>
            <th style={{ width: '32%' }}>
              ប្រភេទសេវាថែទាំ និងជួសជុល
            </th>
            <th style={{ width: '22%' }}>ការិយាល័យ / អង្គភាព</th>
            <th style={{ width: '20%' }}>
              កាលបរិច្ឆេទទទួលបានសេវាកម្ម
            </th>
          </tr>
        </thead>

        <tbody>
          {tickets.length ? (
            tickets.map((ticket, index) => (
              <tr key={ticket.id || `${ticket.requester_name}-${index}`}>
                <td className="text-center">{index + 1}</td>
                <td>{ticket.requester_name || '-'}</td>
                <td>{getTicketService(ticket)}</td>
                <td>{getTicketDepartment(ticket)}</td>
                <td className="text-center">
                  {formatDate(getTicketDate(ticket))}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={5} className="text-center">
                មិនមានទិន្នន័យ
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function SummaryCards({ summary = {} }) {
  const items = [
    {
      label: 'សរុប',
      value: summary.total ?? 0,
      icon: 'bi-clipboard-data',
      tone: 'blue',
    },
    {
      label: 'បុគ្គលិក',
      value: summary.staff ?? 0,
      icon: 'bi-person-workspace',
      tone: 'violet',
    },
    {
      label: 'សាស្ត្រាចារ្យ',
      value: summary.lecturer ?? 0,
      icon: 'bi-person-video3',
      tone: 'cyan',
    },
    {
      label: 'និស្សិត',
      value: summary.student ?? 0,
      icon: 'bi-mortarboard',
      tone: 'indigo',
    },
    {
      label: 'កំពុងរង់ចាំ',
      value: summary.pending ?? 0,
      icon: 'bi-clock-history',
      tone: 'amber',
    },
    {
      label: 'កំពុងជួសជុល',
      value: summary.in_progress ?? 0,
      icon: 'bi-gear',
      tone: 'orange',
    },
    {
      label: 'បានបញ្ចប់',
      value: summary.completed ?? 0,
      icon: 'bi-check-circle',
      tone: 'green',
    },
    {
      label: 'បានប្រគល់ជូនវិញ',
      value: summary.returned ?? 0,
      icon: 'bi-arrow-return-left',
      tone: 'teal',
    },
  ]

  return (
    <div className="repair-report-summary-grid">
      {items.map((item) => (
        <div
          className={`repair-report-summary-card tone-${item.tone}`}
          key={item.label}
        >
          <div className="repair-report-summary-top">
            <span>{item.label}</span>
            <span className="repair-report-summary-icon">
              <i className={`bi ${item.icon}`} aria-hidden="true" />
            </span>
          </div>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  )
}

export default function ReportsPage() {
  const [category, setCategory] = useState('repairs')

  const [filters, setFilters] = useState({
    from: '',
    to: '',
    requester_type: '',
    status: '',
    q: '',
    floor: '',
  })

  const [reportContent, setReportContent] = useState(readSavedContent)
  const [logoDataUrl, setLogoDataUrl] = useState('')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)

  const logoInputRef = useRef(null)

  const activeCategory = categories.find((item) => item.id === category)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(reportContent))
    } catch (err) {
      console.warn('Could not save report template:', err)
    }
  }, [reportContent])

  const updateContent = (key, value) => {
    setReportContent((current) => ({
      ...current,
      [key]: value,
    }))
  }

  const updateFilter = (key, value) => {
    setFilters((current) => ({
      ...current,
      [key]: value,
    }))
  }

  const fetchReport = async () => {
    setLoading(true)
    setError('')

    try {
      const params = new URLSearchParams()

      if (category === 'repairs') {
        if (filters.from) params.set('from', filters.from)
        if (filters.to) params.set('to', filters.to)

        if (filters.requester_type) {
          params.set('requester_type', filters.requester_type)
        }

        const query = params.toString()
        const result = await api(
          `/repairs/report${query ? `?${query}` : ''}`
        )

        setData(result)
      } else {
        Object.entries(filters).forEach(([key, value]) => {
          if (
            value &&
            key !== 'status' &&
            key !== 'requester_type'
          ) {
            params.set(key, value)
          }
        })

        const query = params.toString()
        const result = await api(
          `/report/${category}${query ? `?${query}` : ''}`
        )

        setData(result)
      }
    } catch (err) {
      setError(
        err?.message ||
          'Unable to load report. Please check your connection and permissions.'
      )
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchReport()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    category,
    filters.from,
    filters.to,
    filters.requester_type,
    filters.floor,
  ])

  const originalGroups = useMemo(
    () => getTicketGroups(data?.groups),
    [data]
  )

  const filteredGroups = useMemo(() => {
    const result = {}

    Object.entries(originalGroups).forEach(([groupName, tickets]) => {
      result[groupName] = tickets.filter((ticket) => {
        const isReturned =
          ticket.status === 'returned' || Boolean(ticket.returned_at)

        const matchesStatus =
          !filters.status ||
          ticket.status === filters.status ||
          (filters.status === 'returned' && isReturned)

        const query = filters.q.trim().toLowerCase()

        const matchesSearch =
          !query ||
          [
            ticket.requester_name,
            ticket.item_name,
            ticket.issue,
            ticket.department,
            ticket.faculty,
            ticket.room,
          ]
            .filter(Boolean)
            .some((value) =>
              String(value).toLowerCase().includes(query)
            )

        return matchesStatus && matchesSearch
      })
    })

    return result
  }, [originalGroups, filters.status, filters.q])

  const filteredSummary = useMemo(() => {
    const all = [
      ...filteredGroups.staff,
      ...filteredGroups.lecturer,
      ...filteredGroups.student,
    ]

    return {
      total: all.length,
      staff: filteredGroups.staff.length,
      lecturer: filteredGroups.lecturer.length,
      student: filteredGroups.student.length,
      pending: all.filter((ticket) => ticket.status === 'pending').length,
      in_progress: all.filter(
        (ticket) => ticket.status === 'in_progress'
      ).length,
      completed: all.filter(
        (ticket) =>
          ticket.status === 'completed' && !ticket.returned_at
      ).length,
      returned: all.filter(
        (ticket) =>
          ticket.status === 'returned' || Boolean(ticket.returned_at)
      ).length,
    }
  }, [filteredGroups])

  const handleLogoUpload = (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      window.alert('Please upload a PNG, JPG, or WEBP image.')
      event.target.value = ''
      return
    }

    if (file.size > 2 * 1024 * 1024) {
      window.alert('Logo size must be 2 MB or less.')
      event.target.value = ''
      return
    }

    const reader = new FileReader()

    reader.onload = () => {
      setLogoDataUrl(String(reader.result || ''))
    }

    reader.onerror = () => {
      window.alert('Could not read this image.')
    }

    reader.readAsDataURL(file)
  }

  const removeLogo = () => {
    setLogoDataUrl('')
    if (logoInputRef.current) logoInputRef.current.value = ''
  }

  const exportWord = async () => {
    setExporting(true)

    try {
      await downloadRepairReportDocx({
        groups: filteredGroups,
        logoDataUrl,
        ...reportContent,
      })
    } catch (err) {
      console.error(err)
      window.alert(err?.message || 'Word export failed.')
    } finally {
      setExporting(false)
    }
  }

  const exportExcel = async () => {
    setExporting(true)

    try {
      await downloadRepairReportExcel({
        groups: filteredGroups,
        schoolYear: reportContent.schoolYear,
      })
    } catch (err) {
      console.error(err)
      window.alert(err?.message || 'Excel export failed.')
    } finally {
      setExporting(false)
    }
  }

  const exportCsv = () => {
    const all = [
      ...filteredGroups.staff,
      ...filteredGroups.lecturer,
      ...filteredGroups.student,
    ]

    const columns = [
      'No.',
      'Requester Type',
      'Requester Name',
      'Department',
      'Room',
      'Item',
      'Issue',
      'Status',
      'Received Date',
      'Completed Date',
    ]

    const rows = all.map((ticket, index) => [
      index + 1,
      requesterLabel(ticket.requester_type),
      ticket.requester_name || '',
      getTicketDepartment(ticket),
      ticket.room || '',
      ticket.item_name || '',
      ticket.issue || '',
      statusLabel(
        ticket.returned_at ? 'returned' : ticket.status
      ),
      formatDate(getTicketDate(ticket)),
      formatDate(ticket.completed_at),
    ])

    const csv = [columns, ...rows]
      .map((row) =>
        row
          .map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`)
          .join(',')
      )
      .join('\r\n')

    const blob = new Blob(['\uFEFF' + csv], {
      type: 'text/csv;charset=utf-8;',
    })

    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')

    anchor.href = url
    anchor.download = `Repair_Report_${reportContent.schoolYear}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
  }

  const printReport = () => window.print()

  const resetTemplate = () => {
    const confirmed = window.confirm(
      'Reset report text to the default template?'
    )

    if (!confirmed) return

    setReportContent({
      ...defaultContent,
      reportDate: today(),
    })

    setLogoDataUrl('')
    if (logoInputRef.current) logoInputRef.current.value = ''
  }

  const renderEditor = () => (
    <section className="repair-report-editor d-print-none">
      <div className="repair-report-editor-heading">
        <div className="repair-report-heading-copy">
          <span className="repair-report-eyebrow">REPORT CUSTOMIZATION</span>
          <h2>កែសម្រួលទម្រង់របាយការណ៍</h2>
          <p>
            កែប្រែខ្លឹមសារ និងមើលលទ្ធផលនៅក្នុង A4 Preview ភ្លាមៗ។
          </p>
        </div>

        <button
          type="button"
          className="repair-report-button secondary"
          onClick={resetTemplate}
        >
          <i className="bi bi-arrow-counterclockwise" />
          Reset Template
        </button>
      </div>

      <EditorSection
        number="01"
        title="ព័ត៌មានទូទៅ"
        description="ព័ត៌មានស្ថាប័ន និងព័ត៌មានក្បាលរបាយការណ៍"
      >
        <div className="repair-report-editor-grid">
          <Field label="ឈ្មោះវិទ្យាស្ថាន">
            <input
              value={reportContent.instituteName}
              onChange={(event) =>
                updateContent('instituteName', event.target.value)
              }
            />
          </Field>

          <Field label="ឈ្មោះការិយាល័យ">
            <input
              value={reportContent.officeName}
              onChange={(event) =>
                updateContent('officeName', event.target.value)
              }
            />
          </Field>

          <Field label="ឆ្នាំសិក្សា">
            <input
              value={reportContent.schoolYear}
              onChange={(event) =>
                updateContent('schoolYear', event.target.value)
              }
              placeholder="2025-2026"
            />
          </Field>

          <Field label="ទីកន្លែង">
            <input
              value={reportContent.reportPlace}
              onChange={(event) =>
                updateContent('reportPlace', event.target.value)
              }
            />
          </Field>

          <Field label="កាលបរិច្ឆេទសកលគតិ">
            <input
              type="date"
              value={reportContent.reportDate}
              onChange={(event) =>
                updateContent('reportDate', event.target.value)
              }
            />
          </Field>

          <Field
            label="កាលបរិច្ឆេទចន្ទគតិ"
            hint="បញ្ចូលថ្ងៃខែចន្ទគតិដោយដៃ។"
          >
            <input
              value={reportContent.lunarDate}
              onChange={(event) =>
                updateContent('lunarDate', event.target.value)
              }
              placeholder="ថ្ងៃ... ខែ... ឆ្នាំ..."
            />
          </Field>

          <Field
            label="Upload Logo"
            hint="PNG / JPG / WEBP · ទំហំអតិបរមា 2 MB"
          >
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoUpload}
            />

            {logoDataUrl && (
              <button
                type="button"
                className="repair-report-text-button"
                onClick={removeLogo}
              >
                Remove Logo
              </button>
            )}
          </Field>

          <Field label="ចំណងជើងរបាយការណ៍">
            <input
              value={reportContent.reportTitle}
              onChange={(event) =>
                updateContent('reportTitle', event.target.value)
              }
            />
          </Field>

          <Field
            label="ចំណងជើងពិពណ៌នារបាយការណ៍"
            className="field-full"
          >
            <textarea
              rows={3}
              value={reportContent.reportSubtitle}
              onChange={(event) =>
                updateContent('reportSubtitle', event.target.value)
              }
            />
          </Field>
        </div>
      </EditorSection>

      <EditorSection
        number="02"
        title="សេចក្តីផ្តើម"
        description="កំណត់ចំណងជើង និងខ្លឹមសារផ្នែកទី១"
      >
        <Field label="ចំណងជើងផ្នែកទី ១">
          <input
            value={reportContent.section1Title}
            onChange={(event) =>
              updateContent('section1Title', event.target.value)
            }
          />
        </Field>

        <Field label="ខ្លឹមសារសេចក្តីផ្តើម">
          <textarea
            rows={5}
            value={reportContent.introduction}
            onChange={(event) =>
              updateContent('introduction', event.target.value)
            }
          />
        </Field>
      </EditorSection>

      <EditorSection
        number="03"
        title="គោលបំណង"
        description="កំណត់ចំណងជើង និងគោលបំណងនៃការថែទាំ និងជួសជុល"
      >
        <Field label="ចំណងជើងផ្នែកទី ២">
          <input
            value={reportContent.section2Title}
            onChange={(event) =>
              updateContent('section2Title', event.target.value)
            }
          />
        </Field>

        <Field label="ខ្លឹមសារគោលបំណង">
          <textarea
            rows={7}
            value={reportContent.objectives}
            onChange={(event) =>
              updateContent('objectives', event.target.value)
            }
          />
        </Field>
      </EditorSection>

      <EditorSection
        number="04"
        title="សកម្មភាពជួសជុល"
        description="កំណត់ចំណងជើងផ្នែក និងក្រុមអ្នកទទួលសេវា"
      >
        <div className="repair-report-editor-grid">
          <Field label="ចំណងជើងផ្នែកទី ៣" className="field-full">
            <input
              value={reportContent.section3Title}
              onChange={(event) =>
                updateContent('section3Title', event.target.value)
              }
            />
          </Field>

          <Field label="ក. ផ្នែកបុគ្គលិក">
            <input
              value={reportContent.staffTitle}
              onChange={(event) =>
                updateContent('staffTitle', event.target.value)
              }
            />
          </Field>

          <Field label="ខ. ផ្នែកសាស្ត្រាចារ្យ">
            <input
              value={reportContent.lecturerTitle}
              onChange={(event) =>
                updateContent('lecturerTitle', event.target.value)
              }
            />
          </Field>

          <Field label="គ. ផ្នែកនិស្សិត">
            <input
              value={reportContent.studentTitle}
              onChange={(event) =>
                updateContent('studentTitle', event.target.value)
              }
            />
          </Field>
        </div>
      </EditorSection>

      <EditorSection
        number="05"
        title="សេចក្តីសន្និដ្ឋាន"
        description="កំណត់ចំណងជើង និងខ្លឹមសារបញ្ចប់របាយការណ៍"
      >
        <Field label="ចំណងជើងផ្នែកទី ៤">
          <input
            value={reportContent.section4Title}
            onChange={(event) =>
              updateContent('section4Title', event.target.value)
            }
          />
        </Field>

        <Field label="ខ្លឹមសារសេចក្តីសន្និដ្ឋាន">
          <textarea
            rows={5}
            value={reportContent.conclusion}
            onChange={(event) =>
              updateContent('conclusion', event.target.value)
            }
          />
        </Field>
      </EditorSection>
    </section>
  )

  const renderRepairPreview = () => (
    <article className="repair-report-document" id="repair-report-print">
      <header className="repair-report-header">
        {logoDataUrl ? (
          <img
            className="repair-report-logo"
            src={logoDataUrl}
            alt="Institute logo"
          />
        ) : (
          <div className="repair-report-logo-placeholder">LOGO</div>
        )}

        <div className="repair-report-national-heading">
          <p>ព្រះរាជាណាចក្រកម្ពុជា</p>
          <p>ជាតិ សាសនា ព្រះមហាក្សត្រ</p>
          <div className="repair-report-national-underline">― ❖ ―</div>
        </div>

        <div className="repair-report-institute-name">
          {reportContent.instituteName}
        </div>

        <div className="repair-report-office-name">
          {reportContent.officeName}
        </div>
      </header>

      <h1 className="repair-report-main-title">
        {reportContent.reportTitle}
      </h1>

      <h2 className="repair-report-subtitle">
        {reportContent.reportSubtitle}
      </h2>

      <p className="repair-report-school-year">
        ក្នុងឆ្នាំសិក្សា {reportContent.schoolYear}
      </p>

      <section className="repair-report-section">
        <h3>{reportContent.section1Title}</h3>
        <p className="repair-report-paragraph">
          {reportContent.introduction}
        </p>
      </section>

      <section className="repair-report-section">
        <h3>{reportContent.section2Title}</h3>
        <p className="repair-report-paragraph preserve-lines">
          {reportContent.objectives}
        </p>
      </section>

      <section className="repair-report-section">
        <h3>{reportContent.section3Title}</h3>

        <div className="repair-report-subsection">
          <h4>{reportContent.staffTitle}</h4>
          <ReportTable tickets={filteredGroups.staff} />
        </div>

        <div className="repair-report-subsection">
          <h4>{reportContent.lecturerTitle}</h4>
          <ReportTable tickets={filteredGroups.lecturer} />
        </div>

        <div className="repair-report-subsection">
          <h4>{reportContent.studentTitle}</h4>
          <ReportTable tickets={filteredGroups.student} />
        </div>
      </section>

      <section className="repair-report-section">
        <h3>{reportContent.section4Title}</h3>
        <p className="repair-report-paragraph">
          {reportContent.conclusion}
        </p>
      </section>

      <div className="repair-report-date">
        <div>
          ធ្វើនៅ {reportContent.reportPlace} ថ្ងៃទី{' '}
          {formatDate(reportContent.reportDate)}
        </div>

        {reportContent.lunarDate && (
          <div>ត្រូវនឹង {reportContent.lunarDate}</div>
        )}
      </div>

      <div className="repair-report-signatures">
        <div>
          <strong>បានពិនិត្យ និងឯកភាព</strong>
          <span>នាយកវិទ្យាស្ថាន</span>
          <div className="repair-report-signature-space" />
          <span>....................................</span>
        </div>

        <div>
          <strong>ប្រធានការិយាល័យ</strong>
          <span>{reportContent.officeName}</span>
          <div className="repair-report-signature-space" />
          <span>....................................</span>
        </div>
      </div>
    </article>
  )

  const renderGenericReport = () => {
    const rows = Array.isArray(data?.rows) ? data.rows : []
    const columns = Array.isArray(data?.columns) ? data.columns : []

    return (
      <section className="repair-report-generic">
        <div className="repair-report-generic-heading">
          <div>
            <span className="repair-report-eyebrow">SYSTEM REPORT</span>
            <h3>{activeCategory?.label || category} Report</h3>
          </div>
        </div>

        {data?.summary && (
          <pre className="repair-report-generic-summary">
            {JSON.stringify(data.summary, null, 2)}
          </pre>
        )}

        {rows.length > 0 ? (
          <div className="table-responsive">
            <table className="table table-bordered table-striped">
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column.key || column}>
                      {column.label || column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id || index}>
                    {columns.map((column) => {
                      const key = column.key || column
                      return <td key={key}>{row[key] ?? '-'}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="repair-report-empty">
            No report data available.
          </p>
        )}
      </section>
    )
  }

  return (
    <main className="reports-page">
      <header className="reports-page-heading d-print-none">
        <div className="reports-page-title-group">
          <div className="reports-page-title-icon">
            <i className="bi bi-bar-chart-line" aria-hidden="true" />
          </div>

          <div>
            <span className="repair-report-eyebrow">
              MANAGEMENT SYSTEM
            </span>
            <h1>{tr('Reports') || 'Reports'}</h1>
            <p>
              Generate, customize, preview, and export system reports.
            </p>
          </div>
        </div>

        <div className="reports-page-heading-meta">
          <span className="reports-page-live-dot" />
          Report Center
        </div>
      </header>

      <section className="repair-report-filter-panel d-print-none">
        <div className="repair-report-panel-heading">
          <div>
            <span className="repair-report-eyebrow">DATA & FILTERS</span>
            <h2>Report Filters</h2>
            <p>
              ជ្រើសរើសប្រភេទ និងលក្ខខណ្ឌទិន្នន័យដែលត្រូវបង្ហាញ។
            </p>
          </div>

          <span className="repair-report-filter-icon">
            <i className="bi bi-funnel" aria-hidden="true" />
          </span>
        </div>

        <div className="repair-report-filter-top">
          <Field label="Report Category">
            <select
              value={category}
              onChange={(event) => {
                setCategory(event.target.value)
                setData(null)
              }}
            >
              {categories.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>

          {category === 'repairs' && (
            <>
              <Field label="Requester Type">
                <select
                  value={filters.requester_type}
                  onChange={(event) =>
                    updateFilter('requester_type', event.target.value)
                  }
                >
                  <option value="">All Requesters</option>
                  <option value="staff">បុគ្គលិក</option>
                  <option value="lecturer">សាស្ត្រាចារ្យ</option>
                  <option value="student">និស្សិត</option>
                </select>
              </Field>

              <Field label="Status">
                <select
                  value={filters.status}
                  onChange={(event) =>
                    updateFilter('status', event.target.value)
                  }
                >
                  <option value="">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                  <option value="returned">Returned</option>
                </select>
              </Field>
            </>
          )}

          <Field label="From Date">
            <input
              type="date"
              value={filters.from}
              onChange={(event) =>
                updateFilter('from', event.target.value)
              }
            />
          </Field>

          <Field label="To Date">
            <input
              type="date"
              value={filters.to}
              onChange={(event) =>
                updateFilter('to', event.target.value)
              }
            />
          </Field>

          <Field label="Search Records">
            <input
              value={filters.q}
              onChange={(event) =>
                updateFilter('q', event.target.value)
              }
              placeholder="Search name, item, issue..."
            />
          </Field>

          <div className="repair-report-filter-submit">
            <button
              type="button"
              className="repair-report-button primary"
              onClick={fetchReport}
              disabled={loading}
            >
              <i className="bi bi-arrow-clockwise" />
              {loading ? 'Loading...' : 'Refresh Report'}
            </button>
          </div>
        </div>

        {category === 'repairs' && (
          <div className="repair-report-filter-note">
            <span className="repair-report-note-dot" />
            <span>ឆ្នាំសិក្សាក្នុងរបាយការណ៍៖</span>
            <strong>{reportContent.schoolYear}</strong>
            <span className="repair-report-note-muted">
              From / To កំណត់ទិន្នន័យដែលទាញពី Server។
            </span>
          </div>
        )}
      </section>

      {error && (
        <div className="repair-report-error d-print-none">
          <strong>
            <i className="bi bi-exclamation-triangle" /> Unable to load report
          </strong>
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="repair-report-loading d-print-none">
          <span className="repair-report-spinner" />
          Loading report data...
        </div>
      )}

      {category === 'repairs' ? (
        <>
          <section className="repair-report-export-bar d-print-none">
            <div className="repair-report-export-copy">
              <span className="repair-report-eyebrow">
                REPAIR MANAGEMENT
              </span>
              <h2>Repair Report</h2>
              <p>
                ទាញយករបាយការណ៍ ឬពិនិត្យទម្រង់ A4 មុនពេលបោះពុម្ព។
              </p>
            </div>

            <div className="repair-report-export-actions">
              <button
                type="button"
                className="repair-report-button secondary"
                onClick={exportCsv}
                disabled={loading || exporting}
              >
                <i className="bi bi-filetype-csv" />
                CSV
              </button>

              <button
                type="button"
                className="repair-report-button secondary"
                onClick={exportExcel}
                disabled={loading || exporting}
              >
                <i className="bi bi-file-earmark-excel" />
                Excel
              </button>

              <button
                type="button"
                className="repair-report-button secondary"
                onClick={exportWord}
                disabled={loading || exporting}
              >
                <i className="bi bi-file-earmark-word" />
                {exporting ? 'Exporting...' : 'Word'}
              </button>

              <button
                type="button"
                className="repair-report-button primary"
                onClick={printReport}
                disabled={loading}
              >
                <i className="bi bi-printer" />
                Print / Save PDF
              </button>
            </div>
          </section>

          <section className="repair-report-overview d-print-none">
            <div className="repair-report-overview-heading">
              <div>
                <span className="repair-report-eyebrow">OVERVIEW</span>
                <h2>Repair Statistics</h2>
              </div>

              <span className="repair-report-overview-period">
                School Year {reportContent.schoolYear}
              </span>
            </div>

            <SummaryCards summary={filteredSummary} />
          </section>

          {renderEditor()}

          <section className="repair-report-preview-heading d-print-none">
            <div>
              <span className="repair-report-eyebrow">
                DOCUMENT PREVIEW
              </span>
              <h2>Print Preview</h2>
              <p>
                ទម្រង់របាយការណ៍ A4 Portrait តាម Word Template
              </p>
            </div>

            <span className="repair-report-a4-label">
              A4 · PORTRAIT
            </span>
          </section>

          {renderRepairPreview()}
        </>
      ) : (
        <div className="d-print-none">{renderGenericReport()}</div>
      )}
    </main>
  )
}