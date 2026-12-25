
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../shared/api/client'
import './SpeedPage.css'

const SHIFTS = [
  { key: 'morning', label: 'ព្រឹក', en: 'Morning' },
  { key: 'afternoon', label: 'រសៀល', en: 'Afternoon' },
  { key: 'evening', label: 'ល្ងាច', en: 'Evening' },
]

const translations = {
  en: {},
  km: {
    'WiFi Management': 'ការគ្រប់គ្រង WiFi',
    'Internet Speed Monitoring & Daily Checklist': 'តាមដានល្បឿនអ៊ីនធឺណិត និងតារាងត្រួតពិនិត្យប្រចាំថ្ងៃ',
    'Refresh': 'ផ្ទុកឡើងវិញ',
    'Loading...': 'កំពុងផ្ទុក...',
    'Select Floor': 'ជ្រើសរើសជាន់',
    'All Floors': 'គ្រប់ជាន់',
    'Showing all floors': 'បង្ហាញគ្រប់ជាន់',
    'Selected:': 'ជាន់ដែលបានជ្រើសរើស៖',
    'Dashboard': 'ផ្ទាំងគ្រប់គ្រង',
    'Internet Speed': 'ល្បឿនអ៊ីនធឺណិត',
    'Daily Checklist': 'តារាងត្រួតពិនិត្យប្រចាំថ្ងៃ',
    'History': 'ប្រវត្តិ',
    'Manage Floors': 'គ្រប់គ្រងជាន់',
    'Manage Checklist': 'គ្រប់គ្រងបញ្ជីត្រួតពិនិត្យ',
    'Active Floors': 'ជាន់ដែលកំពុងប្រើប្រាស់',
    'Speed Records': 'កំណត់ត្រាល្បឿន',
    'Checklist Items': 'មុខតំណែងត្រួតពិនិត្យ',
    'Latest Internet Speed by Floor': 'ល្បឿនអ៊ីនធឺណិតចុងក្រោយតាមជាន់',
    'Floor': 'ជាន់',
    'Download': 'ល្បឿនទាញយក',
    'Upload': 'ល្បឿនបញ្ជូនឡើង',
    'Ping': 'ពេលឆ្លើយតប',
    'IP Address': 'អាសយដ្ឋាន IP',
    'Router': 'Router',
    'Last Measured': 'វាស់វែងចុងក្រោយ',
    'No active floors found.': 'មិនមានជាន់កំពុងប្រើប្រាស់ទេ។',
    'No speed records found.': 'មិនមានកំណត់ត្រាល្បឿនទេ។',
    'Internet Speed Measurement': 'ការវាស់ល្បឿនអ៊ីនធឺណិត',
    'Edit Speed Record': 'កែប្រែកំណត់ត្រាល្បឿន',
    'Download Mbps': 'ល្បឿនទាញយក Mbps',
    'Upload Mbps': 'ល្បឿនបញ្ជូនឡើង Mbps',
    'Ping ms': 'ពេលឆ្លើយតប ms',
    'Subnet Mask': 'Subnet Mask',
    'Gateway': 'Gateway',
    'DNS Server': 'DNS Server',
    'Router / Access Point': 'Router / Access Point',
    'Measurement Date & Time': 'កាលបរិច្ឆេទ និងម៉ោងវាស់វែង',
    'Note': 'កំណត់ចំណាំ',
    'Note / Issue': 'កំណត់ចំណាំ / បញ្ហា',
    'Save Record': 'រក្សាទុកកំណត់ត្រា',
    'Update Record': 'កែប្រែកំណត់ត្រា',
    'Clear': 'សម្អាត',
    'Speed History': 'ប្រវត្តិល្បឿនអ៊ីនធឺណិត',
    'Edit': 'កែប្រែ',
    'Delete': 'លុប',
    'Action': 'សកម្មភាព',
    'Date': 'កាលបរិច្ឆេទ',
    'Checklist Date': 'កាលបរិច្ឆេទត្រួតពិនិត្យ',
    'Timezone: Cambodia (Asia/Phnom_Penh)': 'តំបន់ម៉ោង៖ កម្ពុជា (Asia/Phnom_Penh)',
    'Visible shifts:': 'វេនដែលបង្ហាញ៖',
    'Checklist columns will appear from 08:00 AM.': 'ជួរឈរត្រួតពិនិត្យនឹងបង្ហាញចាប់ពីម៉ោង ០៨:០០ ព្រឹក។',
    'Good': 'ល្អ',
    'Not Good': 'មិនល្អ',
    'Not Checked': 'មិនទាន់ត្រួតពិនិត្យ',
    'Daily WiFi Checklist': 'តារាងត្រួតពិនិត្យ WiFi ប្រចាំថ្ងៃ',
    'Checklist Item': 'មុខតំណែងត្រួតពិនិត្យ',
    'Disabled': 'បានបិទ',
    'Note / Issue': 'កំណត់ចំណាំ / បញ្ហា',
    'Please select a floor first.': 'សូមជ្រើសរើសជាន់ជាមុនសិន។',
    'No checklist items. Add items in Manage Checklist.': 'មិនមានមុខតំណែងត្រួតពិនិត្យទេ។ សូមបន្ថែមក្នុងគ្រប់គ្រងបញ្ជីត្រួតពិនិត្យ។',
    'Checklist columns are not available yet.': 'ជួរឈរត្រួតពិនិត្យមិនទាន់អាចប្រើបានទេ។',
    'Inspector:': 'អ្នកត្រួតពិនិត្យ៖',
    'Save Daily Checklist': 'រក្សាទុកការត្រួតពិនិត្យប្រចាំថ្ងៃ',
    'Daily Checklist History': 'ប្រវត្តិត្រួតពិនិត្យប្រចាំថ្ងៃ',
    'From Date': 'ចាប់ពីថ្ងៃ',
    'To Date': 'ដល់ថ្ងៃ',
    'Search History': 'ស្វែងរកប្រវត្តិ',
    'Print': 'បោះពុម្ព',
    'Checklist Records': 'កំណត់ត្រាត្រួតពិនិត្យ',
    'Shift': 'វេន',
    'Status': 'ស្ថានភាព',
    'Inspector': 'អ្នកត្រួតពិនិត្យ',
    'No history found.': 'មិនមានប្រវត្តិទេ។',
    'Word (.docx) export will be connected after adding the backend report endpoint.': 'មុខងារនាំចេញ Word (.docx) នឹងត្រូវភ្ជាប់នៅពេលបន្ថែម Backend Report Endpoint។',
    'Add New Floor': 'បន្ថែមជាន់ថ្មី',
    'Edit Floor': 'កែប្រែជាន់',
    'Floor Name': 'ឈ្មោះជាន់',
    'Example: Floor 1': 'ឧទាហរណ៍៖ ជាន់ទី ១',
    'Update Floor': 'កែប្រែជាន់',
    'Add Floor': 'បន្ថែមជាន់',
    'Floor List': 'បញ្ជីជាន់',
    'Active': 'កំពុងប្រើប្រាស់',
    'Enable': 'បើកប្រើ',
    'Disable': 'បិទប្រើ',
    'Add Checklist Item': 'បន្ថែមមុខតំណែងត្រួតពិនិត្យ',
    'Edit Checklist Item': 'កែប្រែមុខតំណែងត្រួតពិនិត្យ',
    'Item Name': 'ឈ្មោះមុខតំណែង',
    'Description': 'ការពិពណ៌នា',
    'Order': 'លំដាប់',
    'Update Item': 'កែប្រែមុខតំណែង',
    'Add Item': 'បន្ថែមមុខតំណែង',
    'Item': 'មុខតំណែង',
    'No checklist items found.': 'មិនមានមុខតំណែងត្រួតពិនិត្យទេ។',
    'Floor saved successfully.': 'រក្សាទុកជាន់បានជោគជ័យ។',
    'Checklist item saved successfully.': 'រក្សាទុកមុខតំណែងត្រួតពិនិត្យបានជោគជ័យ។',
    'Internet speed record saved successfully.': 'រក្សាទុកកំណត់ត្រាល្បឿនអ៊ីនធឺណិតបានជោគជ័យ។',
    'Daily checklist saved successfully.': 'រក្សាទុកការត្រួតពិនិត្យប្រចាំថ្ងៃបានជោគជ័យ។',
    'Speed record deleted.': 'លុបកំណត់ត្រាល្បឿនបានជោគជ័យ។',
    'Checklist is not available at this time.': 'មិនអាចប្រើប្រាស់តារាងត្រួតពិនិត្យនៅពេលនេះបានទេ។',
  },
}

const todayStr = () =>
  new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
  })

function cambodiaDateTime() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())

  const get = type => parts.find(p => p.type === type)?.value || ''

  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

const emptySpeedForm = () => ({
  floor: '',
  download_mbps: '',
  upload_mbps: '',
  ping_ms: '',
  subnet_mask: '',
  ip_address: '',
  gateway: '',
  dns_server: '',
  router_name: '',
  measured_at: cambodiaDateTime(),
  note: '',
})

function getArray(data) {
  if (Array.isArray(data)) return data
  return Array.isArray(data?.data) ? data.data : []
}

function formatDateTime(value) {
  return String(value || '').replace(' ', 'T').slice(0, 16)
}

function localDateTime(value) {
  return String(value || '').replace('T', ' ') + ':00'
}

export default function SpeedPage({ user }) {
  // WiFi-only language setting. English is the default.
  const [wifiLang, setWifiLang] = useState(
    () => localStorage.getItem('wifi_lang') || 'en'
  )

  const t = text => translations[wifiLang]?.[text] || text

  function changeWifiLanguage(language) {
    localStorage.setItem('wifi_lang', language)
    setWifiLang(language)
  }

  const [floors, setFloors] = useState([])
  const [selectedFloor, setSelectedFloor] = useState('')

  const [speedRows, setSpeedRows] = useState([])
  const [checkItems, setCheckItems] = useState([])
  const [dailyByShift, setDailyByShift] = useState({
    morning: [],
    afternoon: [],
    evening: [],
  })

  const [date, setDate] = useState(todayStr())
  const [tab, setTab] = useState('dashboard')

  const [speedForm, setSpeedForm] = useState(emptySpeedForm())
  const [editingSpeedId, setEditingSpeedId] = useState(null)

  const [floorForm, setFloorForm] = useState({ name: '' })
  const [editingFloorId, setEditingFloorId] = useState(null)

  const [itemForm, setItemForm] = useState({
    name: '',
    description: '',
    sort_order: 0,
  })
  const [editingItemId, setEditingItemId] = useState(null)

  const [historyFrom, setHistoryFrom] = useState('')
  const [historyTo, setHistoryTo] = useState('')
  const [historyRows, setHistoryRows] = useState([])

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  const activeFloors = useMemo(
    () => floors.filter(f => Boolean(f.is_active)),
    [floors]
  )

  const currentFloor = floors.find(
    f => String(f.id) === String(selectedFloor)
  )

  // Historical dates display all shifts.
  // Today's columns appear according to Cambodia local time.
  const shiftColumns = useMemo(() => {
    const today = todayStr()

    if (date && date < today) return SHIFTS
    if (date && date > today) return []

    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Phnom_Penh',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date())

    const hour = Number(parts.find(p => p.type === 'hour')?.value || 0)
    const minute = Number(parts.find(p => p.type === 'minute')?.value || 0)
    const currentMinutes = hour * 60 + minute

    if (currentMinutes < 480) return []
    if (currentMinutes < 810) return SHIFTS.slice(0, 1)
    if (currentMinutes < 960) return SHIFTS.slice(0, 2)

    return SHIFTS
  }, [date])

  async function loadFloors() {
    const data = await api('/wifi/floors')
    setFloors(getArray(data))
  }

  async function loadSpeedRows() {
    const data = await api('/data/speed')
    setSpeedRows(getArray(data))
  }

  async function loadCheckItems(floorId = selectedFloor) {
    if (!floorId) {
      setCheckItems([])
      return
    }

    const data = await api(`/wifi/check-items?floor_id=${floorId}`)
    setCheckItems(getArray(data))
  }

  async function loadDailyChecks(floorId = selectedFloor) {
    if (!floorId) {
      setDailyByShift({
        morning: [],
        afternoon: [],
        evening: [],
      })
      return
    }

    const results = await Promise.all(
      SHIFTS.map(async shift => {
        const data = await api(
          `/wifi/daily-checks?floor_id=${floorId}&check_date=${date}&shift=${shift.key}`
        )

        return [shift.key, getArray(data)]
      })
    )

    setDailyByShift(Object.fromEntries(results))
  }

  async function refresh() {
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      await Promise.all([
        loadFloors(),
        loadSpeedRows(),
      ])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  useEffect(() => {
    if (selectedFloor) {
      loadCheckItems(selectedFloor).catch(e => setError(e.message))
      loadDailyChecks(selectedFloor).catch(e => setError(e.message))
    } else {
      setCheckItems([])
      setDailyByShift({
        morning: [],
        afternoon: [],
        evening: [],
      })
    }
  }, [selectedFloor])

  useEffect(() => {
    if (selectedFloor) {
      loadDailyChecks(selectedFloor).catch(e => setError(e.message))
    }
  }, [date])

  const visibleSpeedRows = useMemo(
    () =>
      speedRows
        .filter(row => {
          if (!selectedFloor) return true
          return String(row.floor) === String(currentFloor?.name)
        })
        .sort(
          (a, b) =>
            new Date(b.measured_at) - new Date(a.measured_at)
        ),
    [speedRows, selectedFloor, currentFloor]
  )

  const latestSpeedByFloor = useMemo(() => {
    return activeFloors.map(floor => {
      const latest = speedRows
        .filter(row => row.floor === floor.name)
        .sort(
          (a, b) =>
            new Date(b.measured_at) - new Date(a.measured_at)
        )[0]

      return { floor, latest }
    })
  }, [activeFloors, speedRows])

  function notifyError(message) {
    setError(message)
    setSuccess('')
  }

  function notifySuccess(message) {
    setSuccess(t(message))
    setError('')
  }

  function resetFloorForm() {
    setFloorForm({ name: '' })
    setEditingFloorId(null)
  }

  function editFloor(floor) {
    setEditingFloorId(floor.id)
    setFloorForm({ name: floor.name })
  }

  async function saveFloor(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    try {
      await api(
        `/wifi/floors${editingFloorId ? `/${editingFloorId}` : ''}`,
        {
          method: editingFloorId ? 'PUT' : 'POST',
          body: JSON.stringify(floorForm),
        }
      )

      resetFloorForm()
      await loadFloors()
      notifySuccess('Floor saved successfully.')
    } catch (e) {
      notifyError(e.message)
    }
  }

  async function toggleFloor(floor) {
    const action = floor.is_active ? 'disable' : 'enable'

    if (!window.confirm(`${action} floor "${floor.name}"?`)) return

    try {
      await api(`/wifi/floors/${floor.id}/toggle`, {
        method: 'PATCH',
      })

      await loadFloors()
      notifySuccess(`Floor ${action}d successfully.`)
    } catch (e) {
      notifyError(e.message)
    }
  }

  function resetItemForm() {
    setItemForm({
      name: '',
      description: '',
      sort_order: checkItems.length + 1,
    })
    setEditingItemId(null)
  }

  function editItem(item) {
    setEditingItemId(item.id)
    setItemForm({
      name: item.name || '',
      description: item.description || '',
      sort_order: item.sort_order || 0,
    })
  }

  async function saveItem(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!selectedFloor) {
      notifyError(t('Please select a floor first.'))
      return
    }

    try {
      const body = {
        floor_id: Number(selectedFloor),
        name: itemForm.name,
        description: itemForm.description,
        sort_order: Number(itemForm.sort_order || 0),
      }

      await api(
        `/wifi/check-items${editingItemId ? `/${editingItemId}` : ''}`,
        {
          method: editingItemId ? 'PUT' : 'POST',
          body: JSON.stringify(body),
        }
      )

      resetItemForm()
      await loadCheckItems()
      notifySuccess('Checklist item saved successfully.')
    } catch (e) {
      notifyError(e.message)
    }
  }

  async function toggleItem(item) {
    const action = item.is_active ? 'disable' : 'enable'

    if (!window.confirm(`${action} checklist item "${item.name}"?`)) return

    try {
      await api(`/wifi/check-items/${item.id}/toggle`, {
        method: 'PATCH',
      })

      await loadCheckItems()
      notifySuccess(`Checklist item ${action}d successfully.`)
    } catch (e) {
      notifyError(e.message)
    }
  }

  function resetSpeedForm() {
    setSpeedForm({
      ...emptySpeedForm(),
      floor: currentFloor?.name || '',
    })

    setEditingSpeedId(null)
  }

  function editSpeed(row) {
    setEditingSpeedId(row.id)

    setSpeedForm({
      ...emptySpeedForm(),
      ...row,
      measured_at: formatDateTime(row.measured_at),
    })

    setTab('speed')
  }

  async function saveSpeed(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    try {
      const body = {
        ...speedForm,
        floor: speedForm.floor,
        download_mbps: Number(speedForm.download_mbps),
        upload_mbps: Number(speedForm.upload_mbps),
        ping_ms: Number(speedForm.ping_ms),
        measured_at: localDateTime(speedForm.measured_at),
      }

      await api(
        `/data/speed${editingSpeedId ? `/${editingSpeedId}` : ''}`,
        {
          method: editingSpeedId ? 'PUT' : 'POST',
          body: JSON.stringify(body),
        }
      )

      resetSpeedForm()
      await loadSpeedRows()
      notifySuccess('Internet speed record saved successfully.')
    } catch (e) {
      notifyError(e.message)
    }
  }

  async function deleteSpeed(row) {
    if (!window.confirm('Delete this speed record?')) return

    try {
      await api(`/data/speed/${row.id}`, {
        method: 'DELETE',
      })

      await loadSpeedRows()
      notifySuccess('Speed record deleted.')
    } catch (e) {
      notifyError(e.message)
    }
  }

  function updateDailyStatus(shiftKey, itemId, field, value) {
    setDailyByShift(previous => ({
      ...previous,
      [shiftKey]: previous[shiftKey].map(item =>
        String(item.check_item_id) === String(itemId)
          ? { ...item, [field]: value }
          : item
      ),
    }))
  }

  async function saveDailyChecks() {
    if (!selectedFloor) {
      notifyError(t('Please select a floor first.'))
      return
    }

    if (!shiftColumns.length) {
      notifyError(t('Checklist is not available at this time.'))
      return
    }

    setError('')
    setSuccess('')

    try {
      await Promise.all(
        shiftColumns.map(shift => {
          const checks = (dailyByShift[shift.key] || [])
            .filter(item => item.is_active)
            .map(item => ({
              check_item_id: item.check_item_id,
              status: item.status || null,
              note: item.note || '',
            }))

          return api('/wifi/daily-checks', {
            method: 'POST',
            body: JSON.stringify({
              floor_id: Number(selectedFloor),
              check_date: date,
              shift: shift.key,
              inspector_name: user?.name || '',
              checks,
            }),
          })
        })
      )

      await loadDailyChecks()
      notifySuccess('Daily checklist saved successfully.')
    } catch (e) {
      notifyError(e.message)
    }
  }

  async function loadHistory() {
    if (!selectedFloor) {
      notifyError(t('Please select a floor first.'))
      return
    }

    setError('')

    try {
      const params = new URLSearchParams({
        floor_id: selectedFloor,
      })

      if (historyFrom) params.set('from', historyFrom)
      if (historyTo) params.set('to', historyTo)

      const data = await api(
        `/wifi/daily-checks/history?${params.toString()}`
      )

      setHistoryRows(
        Array.isArray(data?.data) ? data.data : getArray(data)
      )
    } catch (e) {
      notifyError(e.message)
    }
  }

  function printReport() {
    window.print()
  }

  const dailySummary = useMemo(() => {
    const all = shiftColumns.flatMap(
      shift => dailyByShift[shift.key] || []
    )

    return {
      good: all.filter(item => item.status === 'good').length,
      bad: all.filter(item => item.status === 'bad').length,
      unchecked: all.filter(item => !item.status).length,
    }
  }, [dailyByShift, shiftColumns])

  return (
    <div className="container-fluid mt-4 wifi-management">

      {/* HEADER */}
      <div className="wifi-page-header d-flex flex-wrap justify-content-between align-items-center mb-3">
        <div>
          <h4 className="wifi-page-title mb-1">
            {t('WiFi Management')}
          </h4>

          <div className="wifi-page-subtitle text-muted small">
            {t('Internet Speed Monitoring & Daily Checklist')}
          </div>
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2 mt-3 mt-md-0">
          <div className="btn-group" role="group" aria-label="Language">
            <button
              type="button"
              className={`btn btn-sm ${wifiLang === 'en' ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => changeWifiLanguage('en')}
            >
              English
            </button>

            <button
              type="button"
              className={`btn btn-sm ${wifiLang === 'km' ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={() => changeWifiLanguage('km')}
            >
              ខ្មែរ
            </button>
          </div>

          <button
            className="btn btn-outline-primary"
            onClick={refresh}
            disabled={loading}
          >
            {loading ? t('Loading...') : t('Refresh')}
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger alert-dismissible">
          {error}
          <button
            type="button"
            className="btn-close"
            onClick={() => setError('')}
          />
        </div>
      )}

      {success && (
        <div className="alert alert-success alert-dismissible">
          {success}
          <button
            type="button"
            className="btn-close"
            onClick={() => setSuccess('')}
          />
        </div>
      )}

      {/* FLOOR SELECTOR */}
      <div className="card wifi-floor-panel mb-3">
        <div className="card-body">
          <div className="row align-items-end">
            <div className="col-md-5">
              <label className="form-label fw-semibold">
                {t('Select Floor')}
              </label>

              <select
                className="form-select"
                value={selectedFloor}
                onChange={e => {
                  const nextFloorId = e.target.value
                  const nextFloor = floors.find(
                    floor => String(floor.id) === String(nextFloorId)
                  )

                  setSelectedFloor(nextFloorId)

                  setSpeedForm({
                    ...emptySpeedForm(),
                    floor: nextFloor?.name || '',
                  })
                  setEditingSpeedId(null)

                  setItemForm({
                    name: '',
                    description: '',
                    sort_order: 1,
                  })
                  setEditingItemId(null)
                }}
              >
                <option value="">{t('All Floors')}</option>

                {floors.map(floor => (
                  <option key={floor.id} value={floor.id}>
                    {floor.name}
                    {!floor.is_active ? ` (${t('Disabled')})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-md-7 mt-3 mt-md-0">
              <div className="small text-muted">
                {currentFloor
                  ? `${t('Selected:')} ${currentFloor.name}`
                  : t('Showing all floors')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* NAVIGATION */}
      <div className="wifi-navigation d-flex flex-wrap gap-2 mb-3">
        {[
          ['dashboard', 'Dashboard'],
          ['speed', 'Internet Speed'],
          ['checklist', 'Daily Checklist'],
          ['history', 'History'],
          ['floors', 'Manage Floors'],
          ['items', 'Manage Checklist'],
        ].map(([key, label]) => (
          <button
            key={key}
            className={`btn ${tab === key ? 'btn-primary' : 'btn-outline-primary'}`}
            onClick={() => setTab(key)}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {/* DASHBOARD */}
      {tab === 'dashboard' && (
        <>
          <div className="row g-3 mb-3">
            <div className="col-md-4">
              <div className="card wifi-stat-card h-100">
                <div className="card-body">
                  <div className="wifi-stat-label text-muted">
                    {t('Active Floors')}
                  </div>
                  <h3 className="wifi-stat-value">
                    {activeFloors.length}
                  </h3>
                </div>
              </div>
            </div>

            <div className="col-md-4">
              <div className="card wifi-stat-card h-100">
                <div className="card-body">
                  <div className="wifi-stat-label text-muted">
                    {t('Speed Records')}
                  </div>
                  <h3 className="wifi-stat-value">
                    {speedRows.length}
                  </h3>
                </div>
              </div>
            </div>

            <div className="col-md-4">
              <div className="card wifi-stat-card h-100">
                <div className="card-body">
                  <div className="wifi-stat-label text-muted">
                    {t('Checklist Items')}
                  </div>
                  <h3 className="wifi-stat-value">
                    {checkItems.filter(i => i.is_active).length}
                  </h3>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header fw-semibold">
              {t('Latest Internet Speed by Floor')}
            </div>

            <div className="table-responsive">
              <table className="table table-hover table-sm mb-0">
                <thead>
                  <tr>
                    <th>{t('Floor')}</th>
                    <th>{t('Download')}</th>
                    <th>{t('Upload')}</th>
                    <th>{t('Ping')}</th>
                    <th>{t('IP Address')}</th>
                    <th>{t('Router')}</th>
                    <th>{t('Last Measured')}</th>
                  </tr>
                </thead>

                <tbody>
                  {latestSpeedByFloor.map(({ floor, latest }) => (
                    <tr key={floor.id}>
                      <td>{floor.name}</td>
                      <td>{latest ? `${latest.download_mbps} Mbps` : '-'}</td>
                      <td>{latest ? `${latest.upload_mbps} Mbps` : '-'}</td>
                      <td>{latest ? `${latest.ping_ms} ms` : '-'}</td>
                      <td>{latest?.ip_address || '-'}</td>
                      <td>{latest?.router_name || '-'}</td>
                      <td>{latest?.measured_at || '-'}</td>
                    </tr>
                  ))}

                  {!latestSpeedByFloor.length && (
                    <tr>
                      <td colSpan="7" className="text-center text-muted py-3">
                        {t('No active floors found.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* INTERNET SPEED */}
      {tab === 'speed' && (
        <>
          <div className="card mb-3">
            <div className="card-header fw-semibold">
              {t(editingSpeedId ? 'Edit Speed Record' : 'Internet Speed Measurement')}
            </div>

            <div className="card-body">
              <form onSubmit={saveSpeed}>
                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label">{t('Floor')}</label>

                    <select
                      className="form-select"
                      required
                      value={speedForm.floor}
                      onChange={e =>
                        setSpeedForm({
                          ...speedForm,
                          floor: e.target.value,
                        })
                      }
                    >
                      <option value="">{t('Select Floor')}</option>

                      {activeFloors.map(floor => (
                        <option key={floor.id} value={floor.name}>
                          {floor.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {[
                    ['download_mbps', 'Download Mbps', 'number'],
                    ['upload_mbps', 'Upload Mbps', 'number'],
                    ['ping_ms', 'Ping ms', 'number'],
                    ['subnet_mask', 'Subnet Mask', 'text'],
                    ['ip_address', 'IP Address', 'text'],
                    ['gateway', 'Gateway', 'text'],
                    ['dns_server', 'DNS Server', 'text'],
                    ['router_name', 'Router / Access Point', 'text'],
                    ['measured_at', 'Measurement Date & Time', 'datetime-local'],
                  ].map(([name, label, type]) => (
                    <div className="col-md-4" key={name}>
                      <label className="form-label">{t(label)}</label>

                      <input
                        className="form-control"
                        type={type}
                        step={type === 'number' ? '0.01' : undefined}
                        min={type === 'number' ? '0' : undefined}
                        required={[
                          'download_mbps',
                          'upload_mbps',
                          'ping_ms',
                          'measured_at',
                        ].includes(name)}
                        value={speedForm[name] ?? ''}
                        onChange={e =>
                          setSpeedForm({
                            ...speedForm,
                            [name]: e.target.value,
                          })
                        }
                      />
                    </div>
                  ))}

                  <div className="col-12">
                    <label className="form-label">{t('Note')}</label>
                    <textarea
                      className="form-control"
                      rows="2"
                      value={speedForm.note}
                      onChange={e =>
                        setSpeedForm({
                          ...speedForm,
                          note: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-12">
                    <button className="btn btn-primary me-2">
                      {t(editingSpeedId ? 'Update Record' : 'Save Record')}
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={resetSpeedForm}
                    >
                      {t('Clear')}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>

          <div className="card">
            <div className="card-header fw-semibold">
              {t('Speed History')}
            </div>

            <div className="table-responsive">
              <table className="table table-hover table-sm mb-0">
                <thead>
                  <tr>
                    <th>{t('Floor')}</th>
                    <th>{t('Download')}</th>
                    <th>{t('Upload')}</th>
                    <th>{t('Ping')}</th>
                    <th>{t('Subnet Mask')}</th>
                    <th>{t('IP Address')}</th>
                    <th>{t('Gateway')}</th>
                    <th>{t('DNS Server')}</th>
                    <th>{t('Router')}</th>
                    <th>{t('Date')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>

                <tbody>
                  {visibleSpeedRows.map(row => (
                    <tr key={row.id}>
                      <td>{row.floor}</td>
                      <td>{row.download_mbps} Mbps</td>
                      <td>{row.upload_mbps} Mbps</td>
                      <td>{row.ping_ms} ms</td>
                      <td>{row.subnet_mask || '-'}</td>
                      <td>{row.ip_address || '-'}</td>
                      <td>{row.gateway || '-'}</td>
                      <td>{row.dns_server || '-'}</td>
                      <td>{row.router_name || '-'}</td>
                      <td>{row.measured_at}</td>
                      <td className="text-nowrap">
                        <button
                          className="btn btn-sm btn-outline-primary me-1"
                          onClick={() => editSpeed(row)}
                        >
                          {t('Edit')}
                        </button>

                        <button
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => deleteSpeed(row)}
                        >
                          {t('Delete')}
                        </button>
                      </td>
                    </tr>
                  ))}

                  {!visibleSpeedRows.length && (
                    <tr>
                      <td colSpan="11" className="text-center text-muted py-3">
                        {t('No speed records found.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* DAILY CHECKLIST */}
      {tab === 'checklist' && (
        <>
          <div className="card mb-3">
            <div className="card-body">
              <div className="row g-3 align-items-end">
                <div className="col-md-4">
                  <label className="form-label">
                    {t('Checklist Date')}
                  </label>
                  <input
                    type="date"
                    className="form-control"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                  />
                </div>

                <div className="col-md-8">
                  <div className="small text-muted">
                    {t('Timezone: Cambodia (Asia/Phnom_Penh)')}
                  </div>

                  <div className="small text-muted">
                    {shiftColumns.length
                      ? `${t('Visible shifts:')} ${shiftColumns.map(s => t(s.en)).join(', ')}`
                      : t('Checklist columns will appear from 08:00 AM.')}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="row g-3 mb-3">
            <div className="col-md-4">
              <div className="card">
                <div className="card-body">
                  <div className="text-muted">{t('Good')}</div>
                  <h4 className="text-success">{dailySummary.good}</h4>
                </div>
              </div>
            </div>

            <div className="col-md-4">
              <div className="card">
                <div className="card-body">
                  <div className="text-muted">{t('Not Good')}</div>
                  <h4 className="text-danger">{dailySummary.bad}</h4>
                </div>
              </div>
            </div>

            <div className="col-md-4">
              <div className="card">
                <div className="card-body">
                  <div className="text-muted">{t('Not Checked')}</div>
                  <h4>{dailySummary.unchecked}</h4>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header fw-semibold">
              {t('Daily WiFi Checklist')} — {currentFloor?.name || t('Select Floor')}
            </div>

            <div className="table-responsive">
              <table className="table table-bordered table-sm align-middle mb-0">
                <thead>
                  <tr>
                    <th style={{ minWidth: 220 }}>
                      {t('Checklist Item')}
                    </th>

                    {shiftColumns.map(shift => (
                      <th key={shift.key} style={{ minWidth: 220 }}>
                        {t(shift.en)}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {checkItems.map(item => (
                    <tr key={item.id}>
                      <td>
                        <div className="fw-semibold">{item.name}</div>

                        {item.description && (
                          <div className="small text-muted">
                            {item.description}
                          </div>
                        )}

                        {!item.is_active && (
                          <span className="badge bg-secondary">
                            {t('Disabled')}
                          </span>
                        )}
                      </td>

                      {shiftColumns.map(shift => {
                        const saved = dailyByShift[shift.key]?.find(
                          row =>
                            String(row.check_item_id) === String(item.id)
                        )

                        return (
                          <td key={shift.key}>
                            <select
                              className="form-select form-select-sm mb-2"
                              disabled={!item.is_active}
                              value={saved?.status || ''}
                              onChange={e =>
                                updateDailyStatus(
                                  shift.key,
                                  item.id,
                                  'status',
                                  e.target.value || null
                                )
                              }
                            >
                              <option value="">{t('Not Checked')}</option>
                              <option value="good">✓ {t('Good')}</option>
                              <option value="bad">✕ {t('Not Good')}</option>
                            </select>

                            <input
                              className="form-control form-control-sm"
                              placeholder={t('Note / Issue')}
                              disabled={!item.is_active}
                              value={saved?.note || ''}
                              onChange={e =>
                                updateDailyStatus(
                                  shift.key,
                                  item.id,
                                  'note',
                                  e.target.value
                                )
                              }
                            />

                            {saved?.inspector_name && (
                              <div className="small text-muted mt-1">
                                {saved.inspector_name}
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}

                  {!selectedFloor && (
                    <tr>
                      <td
                        colSpan={shiftColumns.length + 1}
                        className="text-center text-muted py-3"
                      >
                        {t('Please select a floor first.')}
                      </td>
                    </tr>
                  )}

                  {selectedFloor && !checkItems.length && (
                    <tr>
                      <td
                        colSpan={shiftColumns.length + 1}
                        className="text-center text-muted py-3"
                      >
                        {t('No checklist items. Add items in Manage Checklist.')}
                      </td>
                    </tr>
                  )}

                  {selectedFloor && !shiftColumns.length && (
                    <tr>
                      <td
                        colSpan="1"
                        className="text-center text-muted py-3"
                      >
                        {t('Checklist columns are not available yet.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="card-footer d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span className="small text-muted">
                {t('Inspector:')} {user?.name || '-'}
              </span>

              <button
                className="btn btn-primary"
                onClick={saveDailyChecks}
                disabled={
                  !selectedFloor ||
                  !checkItems.some(i => i.is_active) ||
                  !shiftColumns.length
                }
              >
                {t('Save Daily Checklist')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* HISTORY */}
      {tab === 'history' && (
        <>
          <div className="card mb-3">
            <div className="card-header fw-semibold">
              {t('Daily Checklist History')}
            </div>

            <div className="card-body">
              <div className="row g-3 align-items-end">
                <div className="col-md-4">
                  <label className="form-label">{t('From Date')}</label>
                  <input
                    type="date"
                    className="form-control"
                    value={historyFrom}
                    onChange={e => setHistoryFrom(e.target.value)}
                  />
                </div>

                <div className="col-md-4">
                  <label className="form-label">{t('To Date')}</label>
                  <input
                    type="date"
                    className="form-control"
                    value={historyTo}
                    onChange={e => setHistoryTo(e.target.value)}
                  />
                </div>

                <div className="col-md-4">
                  <button
                    className="btn btn-primary me-2"
                    onClick={loadHistory}
                    disabled={!selectedFloor}
                  >
                    {t('Search History')}
                  </button>

                  <button
                    className="btn btn-outline-secondary"
                    onClick={printReport}
                  >
                    {t('Print')}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header fw-semibold">
              {t('Checklist Records')}
            </div>

            <div className="table-responsive">
              <table className="table table-hover table-sm mb-0">
                <thead>
                  <tr>
                    <th>{t('Date')}</th>
                    <th>{t('Floor')}</th>
                    <th>{t('Checklist Item')}</th>
                    <th>{t('Shift')}</th>
                    <th>{t('Status')}</th>
                    <th>{t('Note')}</th>
                    <th>{t('Inspector')}</th>
                  </tr>
                </thead>

                <tbody>
                  {historyRows.map(row => (
                    <tr key={row.id}>
                      <td>{row.check_date}</td>
                      <td>{row.floor_name}</td>
                      <td>{row.item_name}</td>
                      <td>
                        {t(SHIFTS.find(s => s.key === row.shift)?.en || row.shift)}
                      </td>
                      <td>
                        {row.status === 'good' ? (
                          <span className="badge bg-success">
                            {t('Good')}
                          </span>
                        ) : row.status === 'bad' ? (
                          <span className="badge bg-danger">
                            {t('Not Good')}
                          </span>
                        ) : (
                          <span className="badge bg-secondary">
                            {t('Not Checked')}
                          </span>
                        )}
                      </td>
                      <td>{row.note || '-'}</td>
                      <td>{row.inspector_name || '-'}</td>
                    </tr>
                  ))}

                  {!historyRows.length && (
                    <tr>
                      <td colSpan="7" className="text-center text-muted py-3">
                        {t('No history found.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="alert alert-info mt-3">
            {t('Word (.docx) export will be connected after adding the backend report endpoint.')}
          </div>
        </>
      )}

      {/* FLOOR MANAGEMENT */}
      {tab === 'floors' && (
        <>
          <div className="card mb-3">
            <div className="card-header fw-semibold">
              {t(editingFloorId ? 'Edit Floor' : 'Add New Floor')}
            </div>

            <div className="card-body">
              <form onSubmit={saveFloor}>
                <div className="row g-2 align-items-end">
                  <div className="col-md-6">
                    <label className="form-label">
                      {t('Floor Name')}
                    </label>
                    <input
                      className="form-control"
                      required
                      maxLength="100"
                      placeholder={t('Example: Floor 1')}
                      value={floorForm.name}
                      onChange={e =>
                        setFloorForm({ name: e.target.value })
                      }
                    />
                  </div>

                  <div className="col-md-6">
                    <button className="btn btn-primary me-2">
                      {t(editingFloorId ? 'Update Floor' : 'Add Floor')}
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={resetFloorForm}
                    >
                      {t('Clear')}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>

          <div className="card">
            <div className="card-header fw-semibold">
              {t('Floor List')}
            </div>

            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t('Floor Name')}</th>
                    <th>{t('Status')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>

                <tbody>
                  {floors.map((floor, index) => (
                    <tr key={floor.id}>
                      <td>{index + 1}</td>
                      <td>{floor.name}</td>
                      <td>
                        {floor.is_active ? (
                          <span className="badge bg-success">
                            {t('Active')}
                          </span>
                        ) : (
                          <span className="badge bg-secondary">
                            {t('Disabled')}
                          </span>
                        )}
                      </td>
                      <td className="text-nowrap">
                        <button
                          className="btn btn-sm btn-outline-primary me-1"
                          onClick={() => editFloor(floor)}
                        >
                          {t('Edit')}
                        </button>

                        <button
                          className={`btn btn-sm ${
                            floor.is_active
                              ? 'btn-outline-danger'
                              : 'btn-outline-success'
                          }`}
                          onClick={() => toggleFloor(floor)}
                        >
                          {t(floor.is_active ? 'Disable' : 'Enable')}
                        </button>
                      </td>
                    </tr>
                  ))}

                  {!floors.length && (
                    <tr>
                      <td colSpan="4" className="text-center text-muted py-3">
                        {t('No active floors found.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* CHECKLIST ITEM MANAGEMENT */}
      {tab === 'items' && (
        <>
          <div className="card mb-3">
            <div className="card-header fw-semibold">
              {t(editingItemId ? 'Edit Checklist Item' : 'Add Checklist Item')}
            </div>

            <div className="card-body">
              {!selectedFloor && (
                <div className="alert alert-warning">
                  {t('Please select a floor first.')}
                </div>
              )}

              <form onSubmit={saveItem}>
                <div className="row g-3">
                  <div className="col-md-5">
                    <label className="form-label">
                      {t('Item Name')}
                    </label>
                    <input
                      className="form-control"
                      required
                      maxLength="150"
                      value={itemForm.name}
                      onChange={e =>
                        setItemForm({
                          ...itemForm,
                          name: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-md-5">
                    <label className="form-label">
                      {t('Description')}
                    </label>
                    <input
                      className="form-control"
                      value={itemForm.description}
                      onChange={e =>
                        setItemForm({
                          ...itemForm,
                          description: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-md-2">
                    <label className="form-label">
                      {t('Order')}
                    </label>
                    <input
                      className="form-control"
                      type="number"
                      min="0"
                      value={itemForm.sort_order}
                      onChange={e =>
                        setItemForm({
                          ...itemForm,
                          sort_order: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="col-12">
                    <button
                      className="btn btn-primary me-2"
                      disabled={!selectedFloor}
                    >
                      {t(editingItemId ? 'Update Item' : 'Add Item')}
                    </button>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={resetItemForm}
                    >
                      {t('Clear')}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>

          <div className="card">
            <div className="card-header fw-semibold">
              {t('Checklist Items')} — {currentFloor?.name || t('Select Floor')}
            </div>

            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead>
                  <tr>
                    <th>{t('Order')}</th>
                    <th>{t('Item')}</th>
                    <th>{t('Description')}</th>
                    <th>{t('Status')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>

                <tbody>
                  {checkItems.map(item => (
                    <tr key={item.id}>
                      <td>{item.sort_order}</td>
                      <td>{item.name}</td>
                      <td>{item.description || '-'}</td>
                      <td>
                        {item.is_active ? (
                          <span className="badge bg-success">
                            {t('Active')}
                          </span>
                        ) : (
                          <span className="badge bg-secondary">
                            {t('Disabled')}
                          </span>
                        )}
                      </td>
                      <td className="text-nowrap">
                        <button
                          className="btn btn-sm btn-outline-primary me-1"
                          onClick={() => editItem(item)}
                        >
                          {t('Edit')}
                        </button>

                        <button
                          className={`btn btn-sm ${
                            item.is_active
                              ? 'btn-outline-danger'
                              : 'btn-outline-success'
                          }`}
                          onClick={() => toggleItem(item)}
                        >
                          {t(item.is_active ? 'Disable' : 'Enable')}
                        </button>
                      </td>
                    </tr>
                  ))}

                  {!selectedFloor && (
                    <tr>
                      <td colSpan="5" className="text-center text-muted py-3">
                        {t('Please select a floor first.')}
                      </td>
                    </tr>
                  )}

                  {selectedFloor && !checkItems.length && (
                    <tr>
                      <td colSpan="5" className="text-center text-muted py-3">
                        {t('No checklist items found.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

    </div>
  )
}
