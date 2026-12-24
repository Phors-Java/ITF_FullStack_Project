import { useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import { resizeImage } from '../../shared/image'
import { tr } from '../../shared/i18n'

const LABS = ['LAB1', 'LAB2']
const CHECKLIST_ITEMS = [
  { no: 1, key: 'pc_host', kh: 'កុំព្យូទ័រសាស្ត្រាចារ្យ', en: 'PC Host' },
  { no: 2, key: 'ncomputing', kh: 'ឧបករណ៍ NComputing', en: 'NComputing' },
  { no: 3, key: 'monitor', kh: 'អេក្រង់កុំព្យូទ័រ', en: 'Monitor' },
  { no: 4, key: 'mouse', kh: 'កណ្ដុរ', en: 'Mouse' },
  { no: 5, key: 'keyboard', kh: 'ក្ដារចុច', en: 'Keyboard' },
  { no: 6, key: 'projector', kh: 'ម៉ាស៊ីនបញ្ចាំងរូបភាព', en: 'Projector' },
  { no: 7, key: 'screen', kh: 'ផ្ទាំងសបញ្ចាំងរូបភាព', en: 'Projector Screen' },
  { no: 8, key: 'switch', kh: 'ឧបករណ៍ចែកបណ្ដាញ ២៤រន្ធ', en: 'Switch 24-Port' },
  { no: 9, key: 'lan', kh: 'ខ្សែអ៊ីនធឺណិត', en: 'LAN Cable' },
  { no: 10, key: 'wifi', kh: 'ប្រព័ន្ធអ៊ីនធឺណិតឥតខ្សែ', en: 'Wi-Fi' },
  { no: 11, key: 'power', kh: 'ខ្សែភ្លើង / អំពូល / ព្រី / កុងតាក់', en: 'Power / Light / Socket / Switch' },
  { no: 12, key: 'ac', kh: 'ម៉ាស៊ីនត្រជាក់', en: 'Air Conditioner' },
  { no: 13, key: 'fan', kh: 'កង្ហារ', en: 'Fan' },
  { no: 14, key: 'desk', kh: 'តុ', en: 'Desk' },
  { no: 15, key: 'chair', kh: 'កៅអី', en: 'Chair' },
]

const SHIFTS = [
  { key: 'morning', label: 'ព្រឹក' },
  { key: 'afternoon', label: 'រសៀល' },
  { key: 'evening', label: 'ល្ងាច' },
]

const KPI_GRADIENTS = {
  total: 'linear-gradient(135deg, #6b5ce7 0%, #3b82f6 100%)',
  working: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
  damaged: 'linear-gradient(135deg, #f97316 0%, #facc15 100%)',
  labs: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
}

const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Phnom_Penh' })
const t = (key, fallback) => {
  const out = tr(key)
  return out && out !== key ? out : fallback
}

const blankEquipmentForm = (defaultLab = 'LAB1') => ({
  lab: defaultLab,
  equipment: '',
  total: '',
  damaged: 0,
  note: '',
})

const blankChecklistChecks = () => {
  const map = {}
  CHECKLIST_ITEMS.forEach(item => {
    map[item.key] = { morning: 'ok', afternoon: 'ok', evening: 'ok', note: '' }
  })
  return map
}

const countChecklistIssues = checks =>
  CHECKLIST_ITEMS.reduce(
    (sum, item) => sum + (SHIFTS.some(shift => checks?.[item.key]?.[shift.key] === 'issue') ? 1 : 0),
    0
  )

function exportCsv(rows) {
  const headers = ['Lab', 'Equipment', 'Total', 'Damaged', 'Working', 'Note']
  const lines = [
    headers.join(','),
    ...rows.map(r => {
      const total = Number(r.total || 0)
      const damaged = Number(r.damaged || 0)
      const working = Math.max(0, total - damaged)
      return [r.lab, r.equipment, total, damaged, working, r.note || '']
        .map(v => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    }),
  ]
  const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `lab_equipment_${todayStr()}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function EditModal({ item, onClose, onSaved }) {
  const [f, setF] = useState({
    lab: item.lab || 'LAB1',
    equipment: item.equipment || '',
    total: item.total ?? 0,
    damaged: item.damaged ?? 0,
    note: item.note || '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(`/data/labs/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          lab: f.lab, item: f.equipment.trim(),
          qty_total: Number(f.total || 0),
          qty_broken: Number(f.damaged || 0),
          note: f.note.trim() || null,
        }),
      })
      onSaved()
    } catch (err) {
      setError(err.message || 'Update failed')
      setBusy(false)
    }
  }

  return (
    <>
      <div className="modal-backdrop fade show" />
      <div className="modal fade show d-block" tabIndex="-1" onMouseDown={e => e.target === e.currentTarget && onClose()}>
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content border-0 shadow-lg rounded-4 lab-glass-panel">
            <div className="modal-header border-bottom-0 pb-2">
              <h5 className="modal-title fw-bold">{t('Edit lab equipment', 'កែប្រែឧបករណ៍ Lab')}</h5>
              <button type="button" className="btn-close" onClick={onClose} />
            </div>
            <form onSubmit={submit}>
              <div className="modal-body pt-2">
                {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}
                <div className="row g-3">
                  <div className="col-6">
                    <label className="form-label small fw-medium mb-1">Lab</label>
                    <select className="form-select" value={f.lab} onChange={e => setF(p => ({ ...p, lab: e.target.value }))}>
                      {LABS.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                  <div className="col-6">
                    <label className="form-label small fw-medium mb-1">{t('Equipment', 'ឧបករណ៍')}</label>
                    <input className="form-control" required value={f.equipment} onChange={e => setF(p => ({ ...p, equipment: e.target.value }))} />
                  </div>
                  <div className="col-6">
                    <label className="form-label small fw-medium mb-1">{t('Total', 'សរុប')}</label>
                    <input type="number" min="0" required className="form-control" value={f.total} onChange={e => setF(p => ({ ...p, total: e.target.value }))} />
                  </div>
                  <div className="col-6">
                    <label className="form-label small fw-medium mb-1">{t('Damaged', 'ខូច')}</label>
                    <input type="number" min="0" required className="form-control" value={f.damaged} onChange={e => setF(p => ({ ...p, damaged: e.target.value }))} />
                  </div>
                  <div className="col-12">
                    <label className="form-label small fw-medium mb-1">{t('Note', 'កំណត់ចំណាំ')}</label>
                    <input className="form-control" value={f.note} onChange={e => setF(p => ({ ...p, note: e.target.value }))} />
                  </div>
                </div>
              </div>
              <div className="modal-footer border-top-0 pt-2">
                <button type="button" className="btn btn-outline-secondary rounded-pill px-3" onClick={onClose}>{t('Cancel', 'បោះបង់')}</button>
                <button className="btn btn-primary rounded-pill px-4" disabled={busy}>{t('Save', 'រក្សាទុក')}</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </>
  )
}

function ChecklistReportModal({ log, onClose }) {
  if (!log) return null
  const issueCount = CHECKLIST_ITEMS.reduce((acc, item) => {
    const row = log.checks?.[item.key] || {}
    const bad = SHIFTS.some(s => row[s.key] === 'issue')
    return acc + (bad ? 1 : 0)
  }, 0)

  return (
    <>
      <div className="modal-backdrop fade show" />
      <div className="modal fade show d-block" tabIndex="-1" onMouseDown={e => e.target === e.currentTarget && onClose()}>
        <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
          <div className="modal-content border-0 shadow-lg rounded-4">
            <div className="modal-header d-print-none">
              <h5 className="modal-title fw-bold">របាយការណ៍ត្រួតពិនិត្យប្រចាំថ្ងៃ — {log.lab} ({log.date})</h5>
              <div className="d-flex gap-2">
                <button type="button" className="btn btn-sm btn-primary rounded-pill px-3" onClick={() => window.print()}>
                  <i className="bi bi-printer me-1" /> Print / PDF
                </button>
                <button type="button" className="btn-close" onClick={onClose} />
              </div>
            </div>
            <div className="modal-body p-4 bg-white text-dark" id="lab-checklist-print-area">
              <div className="text-center mb-3">
                <div className="fw-bold">ព្រះរាជាណាចក្រកម្ពុជា</div>
                <div className="fw-bold small">ជាតិ សាសនា ព្រះមហាក្សត្រ</div>
                <h5 className="fw-bold mt-2 mb-1">ការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា</h5>
                <div className="fw-semibold">បញ្ជីជើងផ្ទាត់ការត្រួតពិនិត្យប្រចាំថ្ងៃបន្ទប់អនុវត្តកុំព្យូទ័រ ({log.lab})</div>
                <div className="small text-muted mt-1">
                  អ្នកផ្ទៀងផ្ទាត់: <strong>{log.inspector || '-'}</strong> · កាលបរិច្ឆេទ: <strong>{log.date}</strong> ·
                  សោភណ្ឌភាពបន្ទប់: <strong>{log.cleanliness === 'clean' ? 'ស្អាត (Clean)' : 'មិនស្អាត (Needs Cleaning)'}</strong> ·
                  មានបញ្ហា: <strong>{issueCount}</strong> មុខ
                </div>
              </div>

              <div className="small mb-2">
                សញ្ញាសម្គាល់៖ គូសធីក <strong>✓</strong> ប្រសិនដំណើរការល្អ/រៀបរយ ។ គូសខ្វែង <strong>✗</strong> ប្រសិនបើមានបញ្ហា ។
              </div>

              <div className="table-responsive">
                <table className="table table-bordered table-sm align-middle mb-3">
                  <thead className="table-light text-center">
                    <tr>
                      <th rowSpan="2" style={{ width: 55 }}>ល.រ</th>
                      <th rowSpan="2" className="text-start">ឈ្មោះឧបករណ៍ (Equipment Name)</th>
                      <th colSpan="3">វេន</th>
                      <th rowSpan="2" className="text-start">កំណត់ចំណាំ</th>
                    </tr>
                    <tr>
                      <th style={{ width: 65 }}>ព្រឹក</th>
                      <th style={{ width: 65 }}>រសៀល</th>
                      <th style={{ width: 65 }}>ល្ងាច</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CHECKLIST_ITEMS.map(item => {
                      const row = log.checks?.[item.key] || {}
                      return (
                        <tr key={item.key}>
                          <td className="text-center">{item.no}</td>
                          <td>{item.kh} ({item.en})</td>
                          {SHIFTS.map(s => {
                            const ok = row[s.key] !== 'issue'
                            return (
                              <td key={s.key} className={`text-center fw-bold ${ok ? 'text-success' : 'text-danger'}`}>
                                {ok ? '✓' : '✗'}
                              </td>
                            )
                          })}
                          <td className="small">{row.note || '-'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {log.evidence_image && (
                <div className="mb-3">
                  <div className="small fw-bold mb-1">ភស្តុតាងរូបភាព (Evidence):</div>
                  <img src={log.evidence_image} alt="Evidence" className="img-fluid rounded border" style={{ maxHeight: 260 }} />
                </div>
              )}

              {log.summary_note && (
                <div className="small mb-4">
                  <strong>កំណត់ចំណាំបន្ថែម៖</strong> {log.summary_note}
                </div>
              )}

              <div className="row text-center small mt-4 pt-2">
                <div className="col-6">
                  <div className="fw-bold">បានពិនិត្យ</div>
                  <div className="text-muted">ប្រធានការិយាល័យបច្ចេកទេសព័ត៌មានវិទ្យា</div>
                  <div style={{ height: 56 }} />
                  <div>........................................</div>
                </div>
                <div className="col-6">
                  <div className="fw-bold">អ្នកធ្វើរបាយការណ៍</div>
                  <div className="text-muted">{log.inspector || '................................'}</div>
                  <div style={{ height: 56 }} />
                  <div>........................................</div>
                </div>
              </div>
            </div>
            <div className="modal-footer d-print-none">
              <button type="button" className="btn btn-secondary rounded-pill px-4" onClick={onClose}>{t('Close', 'បិទ')}</button>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

export default function LabsPage({ user }) {
  const canManage = Boolean(user?.is_admin || user?.permissions?.includes('labs.manage') || user?.permissions?.includes('labs.update'))

  // 'ALL' | 'LAB1' | 'LAB2' | 'CHECKLIST'
  const [activeTab, setActiveTab] = useState(() => {
    const saved = localStorage.getItem('labs_active_tab')
    return ['ALL', 'LAB1', 'LAB2', 'CHECKLIST'].includes(saved) ? saved : 'ALL'
  })

  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [equipmentFilter, setEquipmentFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('all') // 'all' | 'working' | 'damaged'
  const [editing, setEditing] = useState(null)

  const [form, setForm] = useState(() => blankEquipmentForm(activeTab === 'LAB2' ? 'LAB2' : 'LAB1'))
  const [saving, setSaving] = useState(false)

  // Daily Checklist state (3 shifts + cleanliness + evidence + saved history)
  const [checklistLogs, setChecklistLogs] = useState([])
  const [checklistLoading, setChecklistLoading] = useState(true)
  const [chkSaving, setChkSaving] = useState(false)
  const [chkLab, setChkLab] = useState('LAB1')
  const [chkDate, setChkDate] = useState(todayStr())
  const [chkInspector, setChkInspector] = useState(user?.name || '')
  const [chkCleanliness, setChkCleanliness] = useState('clean')
  const [chkSummaryNote, setChkSummaryNote] = useState('')
  const [chkEvidence, setChkEvidence] = useState('')
  const [chkChecks, setChkChecks] = useState(() => blankChecklistChecks())
  const [chkSavedMsg, setChkSavedMsg] = useState('')
  const [reportLog, setReportLog] = useState(null)

  const loadChecklistReports = async () => {
    setChecklistLoading(true)
    try {
      const res = await api('/lab-checklists')
      const list = Array.isArray(res) ? res : res?.data || []
      setChecklistLogs(list.map(log => ({
        ...log,
        issue_count: log.issue_count ?? countChecklistIssues(log.checks),
      })))
    } catch (e) {
      setError(e.message || 'Failed to load checklist reports')
      setChecklistLogs([])
    } finally {
      setChecklistLoading(false)
    }
  }

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api('/data/labs')
      const list = Array.isArray(res) ? res : res?.data || []
      setRows(list.map(row => ({ ...row, equipment: row.equipment ?? row.item ?? '', total: row.total ?? row.qty_total ?? 0, damaged: row.damaged ?? row.qty_broken ?? 0 })))
    } catch (e) {
      setError(e.message || 'Failed to load labs')
      setRows([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    loadChecklistReports()
  }, [])

  function selectTab(next) {
    setActiveTab(next)
    localStorage.setItem('labs_active_tab', next)
    if (next === 'LAB1' || next === 'LAB2') {
      setForm(prev => ({ ...prev, lab: next }))
      setChkLab(next)
    }
  }

  async function addItem(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api('/data/labs', {
        method: 'POST',
        body: JSON.stringify({
          lab: form.lab, item: form.equipment.trim(),
          qty_total: Number(form.total || 0),
          qty_broken: Number(form.damaged || 0),
          note: form.note.trim() || null,
        }),
      })
      setForm(blankEquipmentForm(activeTab === 'LAB2' ? 'LAB2' : 'LAB1'))
      await load()
    } catch (err) {
      setError(err.message || 'Failed to add item')
    } finally {
      setSaving(false)
    }
  }

  async function removeItem(item) {
    if (!window.confirm(`${t('Delete', 'លុប')} ${item.lab} - ${item.equipment}?`)) return
    try {
      await api(`/data/labs/${item.id}`, { method: 'DELETE' })
      await load()
    } catch (err) {
      setError(err.message || 'Failed to delete item')
    }
  }

  const equipmentOptions = useMemo(() => {
    const fromRows = rows.map(r => r.equipment).filter(Boolean)
    const defaults = CHECKLIST_ITEMS.map(c => c.key)
    return [...new Set([...defaults, ...fromRows])].sort()
  }, [rows])

  const scopedRows = useMemo(() => {
    if (activeTab === 'LAB1' || activeTab === 'LAB2') {
      return rows.filter(r => String(r.lab || '').toUpperCase() === activeTab)
    }
    return rows
  }, [rows, activeTab])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return scopedRows.filter(r => {
      const total = Number(r.total || 0)
      const damaged = Number(r.damaged || 0)
      const working = Math.max(0, total - damaged)
      if (equipmentFilter && String(r.equipment || '').toLowerCase() !== equipmentFilter.toLowerCase()) return false
      if (statusFilter === 'damaged' && damaged <= 0) return false
      if (statusFilter === 'working' && working <= 0) return false
      if (q) {
        const hay = [r.lab, r.equipment, r.note].filter(Boolean).join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [scopedRows, search, equipmentFilter, statusFilter])

  const stats = useMemo(() => {
    const totalQty = scopedRows.reduce((acc, r) => acc + Number(r.total || 0), 0)
    const damagedQty = scopedRows.reduce((acc, r) => acc + Number(r.damaged || 0), 0)
    const workingQty = Math.max(0, totalQty - damagedQty)
    return { totalQty, damagedQty, workingQty }
  }, [scopedRows])

  const countByLab = code => rows.filter(r => String(r.lab || '').toUpperCase() === code).length

  const kpis = [
    { key: 'labs', label: t('Rooms', 'បន្ទប់ Lab'), value: activeTab === 'ALL' ? LABS.length : 1, icon: 'pc-display-horizontal', grad: KPI_GRADIENTS.labs, filterVal: 'all' },
    { key: 'total', label: t('Total equipment', 'សម្ភារៈសរុប'), value: stats.totalQty, icon: 'cpu', grad: KPI_GRADIENTS.total, filterVal: 'all' },
    { key: 'working', label: t('Working', 'ដំណើរការល្អ'), value: stats.workingQty, icon: 'check2-circle', grad: KPI_GRADIENTS.working, filterVal: 'working' },
    { key: 'damaged', label: t('Damaged', 'ខូច / មានបញ្ហា'), value: stats.damagedQty, icon: 'exclamation-triangle', grad: KPI_GRADIENTS.damaged, filterVal: 'damaged' },
  ]

  function toggleShift(key, shift) {
    setChkChecks(prev => {
      const cur = prev[key]?.[shift] || 'ok'
      return {
        ...prev,
        [key]: {
          ...prev[key],
          [shift]: cur === 'ok' ? 'issue' : 'ok',
        },
      }
    })
  }

  async function pickEvidence(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const resized = await resizeImage(file, 900)
      setChkEvidence(resized)
    } catch (err) {
      setError(err.message || 'Cannot load image')
    }
  }

  async function saveChecklist(e) {
    e.preventDefault()
    if (!canManage) {
      setError('អ្នកមិនមានសិទ្ធិរក្សាទុក Checklist ទេ។')
      return
    }

    setChkSaving(true)
    setError('')
    try {
      const res = await api('/lab-checklists', {
        method: 'POST',
        body: JSON.stringify({
          lab: chkLab,
          date: chkDate,
          inspector: chkInspector.trim(),
          cleanliness: chkCleanliness,
          summary_note: chkSummaryNote.trim() || null,
          evidence_image: chkEvidence || null,
          checks: chkChecks,
        }),
      })

      const saved = res?.data
      if (saved) {
        setChecklistLogs(prev => [
          { ...saved, issue_count: countChecklistIssues(saved.checks) },
          ...prev,
        ])
      } else {
        await loadChecklistReports()
      }

      setChkSavedMsg(`បានរក្សាទុករបាយការណ៍ Check List សម្រាប់ ${chkLab} (${chkDate})`)
      setChkEvidence('')
      setChkSummaryNote('')
      setChkChecks(blankChecklistChecks())
      window.setTimeout(() => setChkSavedMsg(''), 3500)
    } catch (err) {
      setError(err.message || 'Failed to save checklist')
    } finally {
      setChkSaving(false)
    }
  }

  async function deleteChecklist(id) {
    if (!canManage) {
      setError('អ្នកមិនមានសិទ្ធិលុប Checklist ទេ។')
      return
    }
    if (!window.confirm('លុបរបាយការណ៍ Check List នេះ?')) return
    setError('')
    try {
      await api(`/lab-checklists/${id}`, { method: 'DELETE' })
      setChecklistLogs(prev => prev.filter(x => String(x.id) !== String(id)))
      if (reportLog && String(reportLog.id) === String(id)) setReportLog(null)
    } catch (err) {
      setError(err.message || 'Failed to delete checklist')
    }
  }

  const issueTotalInForm = useMemo(
    () => CHECKLIST_ITEMS.reduce((sum, item) => sum + (SHIFTS.some(s => chkChecks[item.key]?.[s.key] === 'issue') ? 1 : 0), 0),
    [chkChecks]
  )

  return (
    <div style={{ paddingBottom: 88 }}>
      <style>{`
        .lab-glass-shell {
          position: relative;
          border-radius: 22px;
          padding: 18px;
          background: color-mix(in srgb, var(--bs-body-bg) 78%, transparent);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 14px 36px rgba(2, 6, 23, 0.24);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
        }
        .lab-kpi-card {
          position: relative;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.28);
          border-radius: 20px;
          color: #fff;
          min-height: 126px;
          cursor: pointer;
          box-shadow: 0 12px 28px rgba(15, 23, 42, 0.28);
          transition: transform 0.18s ease, box-shadow 0.18s ease;
        }
        .lab-kpi-card::before,
        .lab-kpi-card::after {
          content: "";
          position: absolute;
          border-radius: 50%;
          pointer-events: none;
        }
        .lab-kpi-card::before {
          width: 146px;
          height: 146px;
          right: -36px;
          top: -42px;
          background: radial-gradient(circle, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.06) 72%);
          border: 1px solid rgba(255, 255, 255, 0.22);
        }
        .lab-kpi-card::after {
          width: 102px;
          height: 102px;
          right: 26px;
          bottom: -48px;
          background: radial-gradient(circle, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.03) 75%);
          border: 1px solid rgba(255, 255, 255, 0.16);
        }
        .lab-kpi-sheen {
          position: absolute;
          inset: 0;
          background: linear-gradient(160deg, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.04) 48%, rgba(15, 23, 42, 0.14) 100%);
          pointer-events: none;
        }
        .lab-kpi-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 18px 34px rgba(15, 23, 42, 0.36);
        }
        .lab-kpi-active {
          outline: 3px solid rgba(255, 255, 255, 0.92);
          outline-offset: -3px;
        }
        .lab-glass-panel {
          border-radius: 18px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          background: color-mix(in srgb, var(--bs-body-bg) 84%, transparent);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
        }
        @media print {
          body * { visibility: hidden; }
          #lab-checklist-print-area, #lab-checklist-print-area * { visibility: visible; }
          #lab-checklist-print-area { position: fixed; inset: 0; width: 100%; }
        }
      `}</style>

      <div className="lab-glass-shell">
        {/* Header */}
        <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
          <div className="me-auto">
            <h4 className="fw-bold mb-0">{t('Lab Rooms', 'បន្ទប់ Lab & Check List')}</h4>
            <div className="small text-muted">គ្រប់គ្រងបន្ទប់អនុវត្ត LAB1, LAB2 និងត្រួតពិនិត្យប្រចាំថ្ងៃ (ព្រឹក / រសៀល / ល្ងាច)</div>
          </div>
          {statusFilter !== 'all' && (
            <button type="button" className="btn btn-sm btn-warning rounded-pill px-3" onClick={() => setStatusFilter('all')}>
              Filter: {statusFilter} ×
            </button>
          )}
        </div>

        {/* Tabs: List All | LAB1 | LAB2 | Daily Checklist */}
        <ul className="nav nav-pills gap-2 mb-3">
          {[
            { id: 'ALL', label: 'List All (សរុប)', count: rows.length, icon: 'collection' },
            { id: 'LAB1', label: 'LAB1', count: countByLab('LAB1'), icon: 'pc-display' },
            { id: 'LAB2', label: 'LAB2', count: countByLab('LAB2'), icon: 'pc-display' },
            { id: 'CHECKLIST', label: 'Daily Check List', count: checklistLogs.length, icon: 'clipboard-check' },
          ].map(tab => (
            <li className="nav-item" key={tab.id}>
              <button
                type="button"
                className={`nav-link rounded-3 ${activeTab === tab.id ? 'active' : 'border text-body'}`}
                style={activeTab === tab.id ? { background: 'var(--brand)' } : {}}
                onClick={() => selectTab(tab.id)}
              >
                <i className={`bi bi-${tab.icon} me-1`} />
                {tab.label}
                <span className={`badge rounded-pill ms-2 ${activeTab === tab.id ? 'bg-dark bg-opacity-25 text-white' : 'bg-body-tertiary text-body border'}`}>
                  {tab.count}
                </span>
              </button>
            </li>
          ))}
        </ul>

        {error && <div className="alert alert-danger rounded-3 py-2">{error}</div>}
        {chkSavedMsg && <div className="alert alert-success rounded-3 py-2">{chkSavedMsg}</div>}

        {/* KPI Cards */}
        <div className="row g-3 mb-3">
          {kpis.map(k => {
            const isFilterable = k.filterVal === 'working' || k.filterVal === 'damaged'
            const active = isFilterable && statusFilter === k.filterVal
            return (
              <div className="col-6 col-xl-3" key={k.key}>
                <div
                  className={`lab-kpi-card p-3 p-md-4 d-flex flex-column justify-content-between ${active ? 'lab-kpi-active' : ''}`}
                  style={{ background: k.grad }}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (activeTab === 'CHECKLIST') return
                    setStatusFilter(prev => (prev === k.filterVal ? 'all' : k.filterVal))
                  }}
                  onKeyDown={e => {
                    if (activeTab === 'CHECKLIST') return
                    if (e.key === 'Enter' || e.key === ' ') {
                      setStatusFilter(prev => (prev === k.filterVal ? 'all' : k.filterVal))
                    }
                  }}
                >
                  <span className="lab-kpi-sheen" />
                  <div className="position-relative" style={{ zIndex: 1 }}>
                    <i className={`bi bi-${k.icon} fs-3`} />
                  </div>
                  <div className="position-relative mt-3" style={{ zIndex: 1 }}>
                    <div className="fs-2 fw-bold lh-1">{k.value}</div>
                    <div className="small mt-1" style={{ opacity: 0.94 }}>
                      {k.label}
                      {isFilterable && activeTab !== 'CHECKLIST' && (
                        <span className="ms-2 badge rounded-pill bg-dark bg-opacity-25 text-white fw-normal">
                          {active ? 'ON' : 'Filter'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {activeTab !== 'CHECKLIST' ? (
          <>
            {/* Add Equipment Form */}
            {canManage && (
              <form onSubmit={addItem} className="card lab-glass-panel shadow-sm mb-3">
                <div className="card-body p-3">
                  <div className="row g-2 align-items-end">
                    <div className="col-6 col-md-2">
                      <label className="form-label small fw-medium mb-1">Lab</label>
                      <select className="form-select" value={form.lab} onChange={e => setForm(p => ({ ...p, lab: e.target.value }))}>
                        {LABS.map(l => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </div>
                    <div className="col-6 col-md-3">
                      <label className="form-label small fw-medium mb-1">{t('Equipment', 'ឧបករណ៍')}</label>
                      <input
                        className="form-control"
                        list="lab-eq-list"
                        placeholder="chair, student_pc..."
                        required
                        value={form.equipment}
                        onChange={e => setForm(p => ({ ...p, equipment: e.target.value }))}
                      />
                      <datalist id="lab-eq-list">
                        {CHECKLIST_ITEMS.map(c => <option key={c.key} value={c.key} />)}
                      </datalist>
                    </div>
                    <div className="col-6 col-md-2">
                      <label className="form-label small fw-medium mb-1">{t('Total', 'សរុប')}</label>
                      <input type="number" min="0" required className="form-control" value={form.total} onChange={e => setForm(p => ({ ...p, total: e.target.value }))} />
                    </div>
                    <div className="col-6 col-md-2">
                      <label className="form-label small fw-medium mb-1">{t('Damaged', 'ខូច')}</label>
                      <input type="number" min="0" required className="form-control" value={form.damaged} onChange={e => setForm(p => ({ ...p, damaged: e.target.value }))} />
                    </div>
                    <div className="col-12 col-md-3">
                      <label className="form-label small fw-medium mb-1">{t('Note', 'កំណត់ចំណាំ')}</label>
                      <input className="form-control" placeholder="ធម្មតា / Normal" value={form.note} onChange={e => setForm(p => ({ ...p, note: e.target.value }))} />
                    </div>
                    <div className="col-12 pt-1">
                      <button className="btn btn-primary rounded-3 px-4" disabled={saving}>
                        <i className="bi bi-plus-lg me-1" /> {t('Add', 'បន្ថែម')}
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            )}

            {/* Search & Dropdown Filters */}
            <div className="card lab-glass-panel shadow-sm mb-3">
              <div className="card-body py-2 px-3">
                <div className="row g-2 align-items-center">
                  <div className="col-12 col-lg-4">
                    <div className="input-group">
                      <span className="input-group-text bg-transparent border-end-0"><i className="bi bi-search text-muted" /></span>
                      <input className="form-control border-start-0" placeholder="ស្វែងរកតាមឈ្មោះ ឬកំណត់ចំណាំ" value={search} onChange={e => setSearch(e.target.value)} />
                    </div>
                  </div>
                  <div className="col-6 col-lg-3">
                    <select className="form-select" value={equipmentFilter} onChange={e => setEquipmentFilter(e.target.value)}>
                      <option value="">គ្រប់ប្រភេទឧបករណ៍</option>
                      {equipmentOptions.map(eq => <option key={eq} value={eq}>{eq}</option>)}
                    </select>
                  </div>
                  <div className="col-6 col-lg-2">
                    <select className="form-select" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                      <option value="all">គ្រប់ស្ថានភាព</option>
                      <option value="working">ដំណើរការល្អ</option>
                      <option value="damaged">ខូច / មានបញ្ហា</option>
                    </select>
                  </div>
                  <div className="col-12 col-lg-3 d-flex gap-2 justify-content-lg-end">
                    {(search || equipmentFilter || statusFilter !== 'all') && (
                      <button
                        type="button"
                        className="btn btn-outline-secondary rounded-3"
                        onClick={() => { setSearch(''); setEquipmentFilter(''); setStatusFilter('all') }}
                      >
                        <i className="bi bi-x-lg" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline-secondary rounded-3 px-3"
                      disabled={!shown.length}
                      onClick={() => exportCsv(shown)}
                    >
                      <i className="bi bi-filetype-csv me-1" /> CSV
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Equipment Table */}
            {loading ? (
              <div className="text-center text-muted py-5"><div className="spinner-border" /></div>
            ) : shown.length === 0 ? (
              <div className="card lab-glass-panel text-center text-muted py-5">
                <i className="bi bi-pc-display fs-1 opacity-50" />
                <div className="mt-2">មិនមានទិន្នន័យ</div>
              </div>
            ) : (
              <div className="card lab-glass-panel shadow-sm overflow-hidden">
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead>
                      <tr className="small text-muted">
                        <th>Lab</th>
                        <th>ឧបករណ៍</th>
                        <th>សរុប</th>
                        <th>ខូច</th>
                        <th>ដំណើរការល្អ</th>
                        <th>កំណត់ចំណាំ</th>
                        <th className="text-end"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map(r => {
                        const total = Number(r.total || 0)
                        const damaged = Number(r.damaged || 0)
                        const working = Math.max(0, total - damaged)
                        const labTone = String(r.lab).toUpperCase() === 'LAB1' ? 'primary' : 'info'
                        return (
                          <tr key={r.id || `${r.lab}-${r.equipment}`}>
                            <td>
                              <span className={`badge rounded-pill bg-${labTone}-subtle text-${labTone}-emphasis border border-${labTone}-subtle`}>
                                {r.lab}
                              </span>
                            </td>
                            <td className="fw-medium">{r.equipment}</td>
                            <td className="fw-semibold">{total}</td>
                            <td>
                              {damaged > 0 ? (
                                <span className="badge rounded-pill bg-danger-subtle text-danger-emphasis border border-danger-subtle">{damaged}</span>
                              ) : (
                                <span className="text-muted">0</span>
                              )}
                            </td>
                            <td>
                              <span className="badge rounded-pill bg-success-subtle text-success-emphasis border border-success-subtle">{working}</span>
                            </td>
                            <td className="text-muted">{r.note || '-'}</td>
                            <td className="text-nowrap text-end">
                              {canManage && (
                                <div className="d-inline-flex gap-1">
                                  <button type="button" className="btn btn-sm btn-outline-primary rounded-2" onClick={() => setEditing(r)}>កែប្រែ</button>
                                  <button type="button" className="btn btn-sm btn-outline-danger rounded-2" onClick={() => removeItem(r)}>លុប</button>
                                </div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Daily Checklist Form + Saved Reports */
          <div className="d-flex flex-column gap-3">
            {canManage ? (
            <form onSubmit={saveChecklist} className="card lab-glass-panel shadow-sm">
              <div className="card-body p-3 p-md-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                  <div>
                    <h5 className="fw-bold mb-0">បញ្ជីជើងផ្ទាត់ការត្រួតពិនិត្យប្រចាំថ្ងៃ (ព្រឹក / រសៀល / ល្ងាច)</h5>
                    <div className="small text-muted">ចុចលើប៊ូតុងវេន ដើម្បីប្តូរ ✓ (ដំណើរការល្អ) ↔ ✗ (មានបញ្ហា)</div>
                  </div>
                  <span className={`badge rounded-pill px-3 py-2 ${issueTotalInForm > 0 ? 'bg-danger-subtle text-danger-emphasis border border-danger-subtle' : 'bg-success-subtle text-success-emphasis border border-success-subtle'}`}>
                    មានបញ្ហា: {issueTotalInForm} មុខ
                  </span>
                </div>

                <div className="row g-2 mb-3">
                  <div className="col-6 col-md-2">
                    <label className="form-label small fw-medium mb-1">បន្ទប់ Lab</label>
                    <select className="form-select" value={chkLab} onChange={e => setChkLab(e.target.value)}>
                      {LABS.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                  <div className="col-6 col-md-3">
                    <label className="form-label small fw-medium mb-1">កាលបរិច្ឆេទ</label>
                    <input type="date" className="form-control" value={chkDate} onChange={e => setChkDate(e.target.value)} required />
                  </div>
                  <div className="col-6 col-md-3">
                    <label className="form-label small fw-medium mb-1">អ្នកផ្ទៀងផ្ទាត់</label>
                    <input className="form-control" placeholder="ឈ្មោះអ្នកត្រួតពិនិត្យ" value={chkInspector} onChange={e => setChkInspector(e.target.value)} required />
                  </div>
                  <div className="col-6 col-md-4">
                    <label className="form-label small fw-medium mb-1">សោភណ្ឌភាពបន្ទប់</label>
                    <select className="form-select" value={chkCleanliness} onChange={e => setChkCleanliness(e.target.value)}>
                      <option value="clean">ស្អាត / រៀបរយ (Clean)</option>
                      <option value="dirty">មិនស្អាត / ត្រូវសម្អាត (Needs Cleaning)</option>
                    </select>
                  </div>
                </div>

                <div className="table-responsive mb-3">
                  <table className="table table-hover align-middle mb-0">
                    <thead>
                      <tr className="small text-muted">
                        <th style={{ width: 52 }}>ល.រ</th>
                        <th>ឈ្មោះឧបករណ៍</th>
                        <th className="text-center">ព្រឹក</th>
                        <th className="text-center">រសៀល</th>
                        <th className="text-center">ល្ងាច</th>
                        <th>កំណត់ចំណាំ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {CHECKLIST_ITEMS.map(item => {
                        const row = chkChecks[item.key] || {}
                        return (
                          <tr key={item.key}>
                            <td className="text-muted">{item.no}</td>
                            <td>
                              <div className="fw-medium">{item.kh}</div>
                              <div className="small text-muted">{item.en}</div>
                            </td>
                            {SHIFTS.map(s => {
                              const ok = row[s.key] !== 'issue'
                              return (
                                <td key={s.key} className="text-center">
                                  <button
                                    type="button"
                                    className={`btn btn-sm rounded-pill px-3 ${ok ? 'btn-outline-success' : 'btn-danger'}`}
                                    onClick={() => toggleShift(item.key, s.key)}
                                  >
                                    {ok ? '✓' : '✗'}
                                  </button>
                                </td>
                              )
                            })}
                            <td>
                              <input
                                className="form-control form-control-sm"
                                placeholder="កត់សម្គាល់បើមានបញ្ហា..."
                                value={row.note || ''}
                                onChange={e => {
                                  const val = e.target.value
                                  setChkChecks(prev => ({
                                    ...prev,
                                    [item.key]: { ...prev[item.key], note: val },
                                  }))
                                }}
                              />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="row g-3 align-items-center mb-3">
                  <div className="col-md-6">
                    <label className="form-label small fw-medium mb-1">កំណត់ចំណាំសរុប / ការរាយការណ៍</label>
                    <input className="form-control" placeholder="សង្ខេបបញ្ហាដើម្បីផ្ញើទៅប្រធានការិយាល័យ..." value={chkSummaryNote} onChange={e => setChkSummaryNote(e.target.value)} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-medium mb-1">ភស្តុតាងរូបភាព (បើមានបញ្ហា)</label>
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <label className="btn btn-sm btn-outline-primary rounded-pill px-3 mb-0">
                        <i className="bi bi-camera me-1" /> ថត / ជ្រើសរូបភាព
                        <input type="file" accept="image/*" hidden onChange={pickEvidence} />
                      </label>
                      {chkEvidence && (
                        <>
                          <img src={chkEvidence} alt="Preview" className="rounded border" style={{ height: 44, width: 64, objectFit: 'cover' }} />
                          <button type="button" className="btn btn-sm btn-link text-danger p-0" onClick={() => setChkEvidence('')}>លុបរូប</button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="d-flex flex-wrap gap-2 justify-content-end">
                  <button
                    type="button"
                    className="btn btn-outline-secondary rounded-pill px-3"
                    onClick={() => setChkChecks(blankChecklistChecks())}
                  >
                    កំណត់ ✓ ឡើងវិញ
                  </button>
                  <button type="submit" className="btn btn-primary rounded-pill px-4" disabled={chkSaving}>
                    {chkSaving ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="bi bi-check2-square me-1" />}
                    {chkSaving ? 'កំពុងរក្សាទុក...' : 'រក្សាទុករបាយការណ៍ Check List'}
                  </button>
                </div>
              </div>
            </form>
            ) : (
              <div className="alert alert-info rounded-3 mb-0">
                អ្នកអាចមើលប្រវត្តិ Checklist បាន ប៉ុន្តែមិនមានសិទ្ធិបង្កើត ឬកែប្រែរបាយការណ៍ទេ។
              </div>
            )}

            {/* Saved Checklist Reports */}
            <div className="card lab-glass-panel shadow-sm">
              <div className="card-body p-3">
                <h6 className="fw-bold mb-3">ប្រវត្តិរបាយការណ៍ Check List ({checklistLogs.length})</h6>
                {checklistLoading ? (
                  <div className="text-muted small text-center py-3">
                    <span className="spinner-border spinner-border-sm me-2" /> កំពុងទាញយករបាយការណ៍...
                  </div>
                ) : checklistLogs.length === 0 ? (
                  <div className="text-muted small text-center py-3">មិនទាន់មានរបាយការណ៍ Check List ដែលបានរក្សាទុកទេ។</div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0">
                      <thead>
                        <tr className="small text-muted">
                          <th>កាលបរិច្ឆេទ</th>
                          <th>Lab</th>
                          <th>អ្នកផ្ទៀងផ្ទាត់</th>
                          <th>សោភណ្ឌភាព</th>
                          <th>មានបញ្ហា</th>
                          <th className="text-end">របាយការណ៍</th>
                        </tr>
                      </thead>
                      <tbody>
                        {checklistLogs.map(log => (
                          <tr key={log.id}>
                            <td className="text-nowrap">{log.date}</td>
                            <td><span className="badge rounded-pill bg-primary-subtle text-primary-emphasis border border-primary-subtle">{log.lab}</span></td>
                            <td>{log.inspector}</td>
                            <td>
                              <span className={`badge rounded-pill ${log.cleanliness === 'clean' ? 'bg-success-subtle text-success-emphasis border border-success-subtle' : 'bg-warning-subtle text-warning-emphasis border border-warning-subtle'}`}>
                                {log.cleanliness === 'clean' ? 'ស្អាត' : 'មិនស្អាត'}
                              </span>
                            </td>
                            <td>
                              <span className={`badge rounded-pill ${(log.issue_count ?? countChecklistIssues(log.checks)) > 0 ? 'bg-danger-subtle text-danger-emphasis border border-danger-subtle' : 'bg-secondary-subtle text-secondary-emphasis border border-secondary-subtle'}`}>
                                {log.issue_count ?? countChecklistIssues(log.checks)} មុខ
                              </span>
                            </td>
                            <td className="text-end text-nowrap">
                              <div className="d-inline-flex gap-1">
                                <button type="button" className="btn btn-sm btn-outline-primary rounded-2" onClick={() => setReportLog(log)}>
                                  <i className="bi bi-file-earmark-text me-1" /> មើល / Print
                                </button>
                                {canManage && (
                                  <button type="button" className="btn btn-sm btn-outline-danger rounded-2" onClick={() => deleteChecklist(log.id)}>
                                    <i className="bi bi-trash" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {editing && (
        <EditModal
          item={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load() }}
        />
      )}

      {reportLog && (
        <ChecklistReportModal
          log={reportLog}
          onClose={() => setReportLog(null)}
        />
      )}
    </div>
  )
}