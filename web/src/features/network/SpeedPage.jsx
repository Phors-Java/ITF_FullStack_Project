
import { useEffect, useMemo, useState } from 'react'
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  WidthType,
} from 'docx'

import { api } from '../../shared/api/client'
import { tr } from '../../shared/i18n'
import './SpeedPage.css'
import WifiDailyCheckReport from './WifiDailyCheckReport'

const SHIFTS = [
  { key: 'morning', label: 'ព្រឹក', en: 'Morning' },
  { key: 'afternoon', label: 'រសៀល', en: 'Afternoon' },
  { key: 'evening', label: 'ល្ងាច', en: 'Evening' },
]

const todayStr = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
  }).format(new Date())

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

const emptyItemForm = () => ({
  name: '',
  description: '',
  sort_order: 0,
  input_type: 'status',
  unit: '',
})

function getArray(data) {
  if (Array.isArray(data)) return data
  return Array.isArray(data?.data) ? data.data : []
}

function formatDateTime(value) {
  return String(value || '').replace(' ', 'T').slice(0, 16)
}

function localDateTime(value) {
  const normalized = String(value || '').trim().replace('T', ' ')
  if (!normalized) return ''
  return normalized.length === 16 ? `${normalized}:00` : normalized
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function measurePing() {
  const samples = []

  for (let i = 0; i < 3; i += 1) {
    const started = performance.now()

    const response = await fetch(
      `https://speed.cloudflare.com/__down?bytes=0&test=${Date.now()}-${i}`,
      {
        cache: 'no-store',
        mode: 'cors',
      }
    )

    if (!response.ok) {
      throw new Error('Ping test endpoint is unavailable.')
    }

    await response.arrayBuffer()
    samples.push(performance.now() - started)
    await sleep(150)
  }

  samples.sort((a, b) => a - b)

  return Math.round(
    samples.reduce((sum, value) => sum + value, 0) / samples.length
  )
}

async function measureDownload() {
  const bytes = 8 * 1024 * 1024
  const started = performance.now()

  const response = await fetch(
    `https://speed.cloudflare.com/__down?bytes=${bytes}&test=${Date.now()}`,
    {
      cache: 'no-store',
      mode: 'cors',
    }
  )

  if (!response.ok) {
    throw new Error('Download test failed.')
  }

  const data = await response.arrayBuffer()
  const seconds = (performance.now() - started) / 1000

  if (!seconds || !data.byteLength) {
    throw new Error('Download test returned no data.')
  }

  return Number(((data.byteLength * 8) / seconds / 1000000).toFixed(2))
}

async function measureUpload() {
  const bytes = 2 * 1024 * 1024
  const payload = new Blob(
    [new Uint8Array(bytes)],
    { type: 'application/octet-stream' }
  )

  const started = performance.now()

  const response = await fetch(
    `https://speed.cloudflare.com/__up?test=${Date.now()}`,
    {
      method: 'POST',
      body: payload,
      cache: 'no-store',
      mode: 'cors',
    }
  )

  if (!response.ok) {
    throw new Error('Upload test failed.')
  }

  await response.arrayBuffer()

  const seconds = (performance.now() - started) / 1000

  if (!seconds) {
    throw new Error('Upload test returned an invalid result.')
  }

  return Number(((bytes * 8) / seconds / 1000000).toFixed(2))
}

function formatValue(row) {
  if (row.value !== null && row.value !== undefined && row.value !== '') {
    return `${row.value}${row.unit ? ` ${row.unit}` : ''}`
  }

  if (row.status === 'good') return 'Good'
  if (row.status === 'bad') return 'Not Good'

  return '-'
}

export default function SpeedPage({ user }) {
  const t = tr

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

  const [itemForm, setItemForm] = useState(emptyItemForm())
  const [editingItemId, setEditingItemId] = useState(null)

  const [historyFrom, setHistoryFrom] = useState('')
  const [historyTo, setHistoryTo] = useState('')
  const [historyShift, setHistoryShift] = useState('')
  const [historyStatus, setHistoryStatus] = useState('')
  const [historyRows, setHistoryRows] = useState([])

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  const [networkInfo, setNetworkInfo] = useState(null)
  const [networkRefreshing, setNetworkRefreshing] = useState(false)

  const [speedTesting, setSpeedTesting] = useState(false)
  const [speedTestStep, setSpeedTestStep] = useState('')
  const [speedTestResult, setSpeedTestResult] = useState(null)
  const [selectedReport, setSelectedReport] = useState(null)

  const activeFloors = useMemo(
    () => floors.filter(floor => Boolean(floor.is_active)),
    [floors]
  )

  const currentFloor = floors.find(
    floor => String(floor.id) === String(selectedFloor)
  )

  const historyGroups = useMemo(() => {
    const groups = new Map()

    historyRows.forEach(row => {
      const key = [
        row.floor_id ?? row.floor_name,
        row.check_date,
        row.shift,
      ].join('|')

      if (!groups.has(key)) {
        groups.set(key, {
          floor_id: row.floor_id,
          floor_name: row.floor_name,
          check_date: row.check_date,
          shift: row.shift,
          inspector_name: row.inspector_name,
          checks: [],
        })
      }

      const group = groups.get(key)
      group.checks.push({
        ...row,
        item_name: row.item_name,
        input_type: row.input_type || row.configured_input_type || 'status',
      })
    })

    return Array.from(groups.values())
  }, [historyRows])

  // Preserve the existing Cambodia-time shift visibility.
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

  const visibleSpeedRows = useMemo(
    () =>
      speedRows
        .filter(row => {
          if (!selectedFloor) return true
          return String(row.floor) === String(currentFloor?.name)
        })
        .sort(
          (a, b) => new Date(b.measured_at) - new Date(a.measured_at)
        ),
    [speedRows, selectedFloor, currentFloor]
  )

  const latestSpeedByFloor = useMemo(
    () =>
      activeFloors.map(floor => {
        const latest = speedRows
          .filter(row => row.floor === floor.name)
          .sort(
            (a, b) => new Date(b.measured_at) - new Date(a.measured_at)
          )[0]

        return { floor, latest }
      }),
    [activeFloors, speedRows]
  )

  const dailySummary = useMemo(() => {
    const all = shiftColumns.flatMap(
      shift => dailyByShift[shift.key] || []
    )

    return {
      good: all.filter(item => item.status === 'good').length,
      bad: all.filter(item => item.status === 'bad').length,
      unchecked: all.filter(item => {
        if (item.input_type === 'text' || item.configured_input_type === 'text') {
          return !item.value
        }

        if (item.input_type === 'number' || item.configured_input_type === 'number') {
          return item.value === null || item.value === undefined || item.value === ''
        }

        return !item.status
      }).length,
    }
  }, [dailyByShift, shiftColumns])

  function notifyError(message) {
    setError(message)
    setSuccess('')
  }

  function notifySuccess(message) {
    setSuccess(t(message))
    setError('')
  }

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

      if (selectedFloor) {
        await Promise.all([
          loadCheckItems(selectedFloor),
          loadDailyChecks(selectedFloor),
        ])
      }
    } catch (e) {
      notifyError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  useEffect(() => {
    if (!selectedFloor) {
      setCheckItems([])
      setDailyByShift({
        morning: [],
        afternoon: [],
        evening: [],
      })
      return
    }

    loadCheckItems(selectedFloor).catch(e => notifyError(e.message))
    loadDailyChecks(selectedFloor).catch(e => notifyError(e.message))
  }, [selectedFloor])

  useEffect(() => {
    if (selectedFloor) {
      loadDailyChecks(selectedFloor).catch(e => notifyError(e.message))
    }
  }, [date])

  function resetFloorForm() {
    setFloorForm({ name: '' })
    setEditingFloorId(null)
  }

  function editFloor(floor) {
    setEditingFloorId(floor.id)
    setFloorForm({ name: floor.name })
    setTab('floors')
  }

  async function saveFloor(e) {
    e.preventDefault()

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
    const isActive = Boolean(floor.is_active)
    const message = isActive
      ? 'Disable this floor?'
      : 'Enable this floor?'

    if (!window.confirm(t(message))) return

    try {
      await api(`/wifi/floors/${floor.id}/toggle`, {
        method: 'PATCH',
      })

      await loadFloors()

      notifySuccess(
        isActive
          ? 'Floor disabled successfully.'
          : 'Floor enabled successfully.'
      )
    } catch (e) {
      notifyError(e.message)
    }
  }

  function resetItemForm() {
    setItemForm({
      ...emptyItemForm(),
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
      input_type: item.input_type || 'status',
      unit: item.unit || '',
    })
    setTab('items')
  }

  async function saveItem(e) {
    e.preventDefault()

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
        input_type: itemForm.input_type,
        unit: itemForm.input_type === 'number' ? itemForm.unit : null,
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
      await loadDailyChecks()
      notifySuccess('Checklist item saved successfully.')
    } catch (e) {
      notifyError(e.message)
    }
  }

  async function toggleItem(item) {
    const isActive = Boolean(item.is_active)
    const message = isActive
      ? 'Disable this checklist item?'
      : 'Enable this checklist item?'

    if (!window.confirm(t(message))) return

    try {
      await api(`/wifi/check-items/${item.id}/toggle`, {
        method: 'PATCH',
      })

      await loadCheckItems()
      await loadDailyChecks()

      notifySuccess(
        isActive
          ? 'Checklist item disabled successfully.'
          : 'Checklist item enabled successfully.'
      )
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
    setSpeedTestResult(null)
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
    if (!window.confirm(t('Delete this speed record?'))) return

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

  async function refreshNetwork() {
    setNetworkRefreshing(true)
    setNetworkInfo(null)

    try {
      if (!navigator.onLine) {
        throw new Error('This device is offline.')
      }

      const connection =
        navigator.connection ||
        navigator.mozConnection ||
        navigator.webkitConnection

      const info = {
        online: navigator.onLine,
        effectiveType: connection?.effectiveType || 'Unavailable',
        downlink: connection?.downlink
          ? `${connection.downlink} Mbps`
          : 'Unavailable',
        rtt: connection?.rtt
          ? `${connection.rtt} ms`
          : 'Unavailable',
      }

      setNetworkInfo(info)
      notifySuccess('Network information refreshed.')
    } catch (e) {
      notifyError(e.message)
    } finally {
      setNetworkRefreshing(false)
    }
  }

  async function startSpeedTest() {
    if (speedTesting) return

    if (!navigator.onLine) {
      notifyError('This device is offline.')
      return
    }

    setSpeedTesting(true)
    setSpeedTestResult(null)
    setSpeedTestStep(t('Testing ping...'))
    setError('')
    setSuccess('')

    try {
      const ping = await measurePing()

      setSpeedTestStep(t('Testing download speed...'))
      const download = await measureDownload()

      setSpeedTestStep(t('Testing upload speed...'))
      const upload = await measureUpload()

      const result = {
        ping_ms: ping,
        download_mbps: download,
        upload_mbps: upload,
        measured_at: cambodiaDateTime(),
      }

      setSpeedTestResult(result)

      setSpeedForm(previous => ({
        ...previous,
        floor: previous.floor || currentFloor?.name || '',
        ping_ms: String(result.ping_ms),
        download_mbps: String(result.download_mbps),
        upload_mbps: String(result.upload_mbps),
        measured_at: result.measured_at,
      }))

      setSpeedTestStep('')
      notifySuccess('Speed test completed. Review the values before saving.')
    } catch (e) {
      setSpeedTestStep('')
      notifyError(
        `${e.message} Please check your Internet connection and try again.`
      )
    } finally {
      setSpeedTesting(false)
    }
  }

  function updateDailyValue(shiftKey, itemId, field, value) {
    setDailyByShift(previous => ({
      ...previous,
      [shiftKey]: (previous[shiftKey] || []).map(item =>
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

  try {
    const requests = shiftColumns
      .map(shift => {
        const checks = (dailyByShift[shift.key] || [])
          .filter(item => item.is_active)
          .filter(item => {
            const type =
              item.configured_input_type || item.input_type || 'status'

            if (type === 'number' || type === 'text') {
              return (
                item.value !== null &&
                item.value !== undefined &&
                String(item.value).trim() !== ''
              )
            }

            return Boolean(item.status)
          })
          .map(item => ({
            check_item_id: item.check_item_id,
            value: item.value ?? null,
            status: item.status || null,
            note: item.note || '',
          }))

        if (!checks.length) return null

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
      .filter(Boolean)

    if (!requests.length) {
      notifyError(t('Please complete at least one checklist item.'))
      return
    }

    await Promise.all(requests)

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

    try {
      const params = new URLSearchParams({
        floor_id: selectedFloor,
      })

      if (historyFrom) params.set('from', historyFrom)
      if (historyTo) params.set('to', historyTo)
      if (historyShift) params.set('shift', historyShift)
      if (historyStatus) params.set('status', historyStatus)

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

  async function exportHistoryWord() {
    if (!historyRows.length) {
      notifyError(t('No history found.'))
      return
    }

    try {
      const header = [
        'Date',
        'Floor',
        'Checklist Item',
        'Type',
        'Value',
        'Status',
        'Shift',
        'Note',
        'Inspector',
      ]

      const rows = historyRows.map(row => [
        row.check_date || '',
        row.floor_name || '',
        row.item_name || '',
        row.input_type || row.configured_input_type || 'status',
        formatValue(row),
        row.status || '-',
        row.shift || '',
        row.note || '',
        row.inspector_name || '',
      ])

      const tableRows = [header, ...rows].map((cells, index) =>
        new TableRow({
          children: cells.map(cell =>
            new TableCell({
              width: { size: 100 / header.length, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  text: String(cell ?? ''),
                  bold: index === 0,
                }),
              ],
            })
          ),
        })
      )

      const docxDocument = new Document({
        sections: [
          {
            children: [
              new Paragraph({
                text: 'Daily WiFi Checklist History',
                heading: HeadingLevel.HEADING_1,
              }),
              new Paragraph(
                `Floor: ${currentFloor?.name || selectedFloor}`
              ),
              new Paragraph(
                `Exported: ${new Date().toLocaleString('en-GB', {
                  timeZone: 'Asia/Phnom_Penh',
                })}`
              ),
              new Paragraph(''),
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: tableRows,
              }),
            ],
          },
        ],
      })

      const blob = await Packer.toBlob(docxDocument)
      const url = URL.createObjectURL(blob)
      const link = window.document.createElement('a')

      link.href = url
      link.download = `wifi-check-history-${todayStr()}.docx`
      window.document.body.appendChild(link)
      link.click()
      link.remove()

      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      notifySuccess('Word file exported successfully.')
    } catch (e) {
      notifyError(e.message)
    }
  }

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

        <button
          className="btn btn-outline-primary"
          onClick={refresh}
          disabled={loading}
        >
          {loading ? t('Loading...') : t('Refresh')}
        </button>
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
                  const floorId = e.target.value
                  const floor = floors.find(
                    item => String(item.id) === String(floorId)
                  )

                  setSelectedFloor(floorId)
                  setSpeedForm({
                    ...emptySpeedForm(),
                    floor: floor?.name || '',
                  })
                  setEditingSpeedId(null)
                  setItemForm(emptyItemForm())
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
            {[
              ['Active Floors', activeFloors.length],
              ['Speed Records', speedRows.length],
              ['Checklist Items', checkItems.filter(i => i.is_active).length],
            ].map(([label, value]) => (
              <div className="col-md-4" key={label}>
                <div className="card wifi-stat-card h-100">
                  <div className="card-body">
                    <div className="wifi-stat-label text-muted">
                      {t(label)}
                    </div>
                    <h3 className="wifi-stat-value">{value}</h3>
                  </div>
                </div>
              </div>
            ))}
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
              {/* NETWORK REFRESH */}
              <div className="border rounded p-3 mb-3">
                <div className="d-flex flex-wrap gap-2 align-items-center">
                  <button
                    type="button"
                    className="btn btn-outline-primary"
                    onClick={refreshNetwork}
                    disabled={networkRefreshing}
                  >
                    {networkRefreshing
                      ? t('Refreshing...')
                      : t('Refresh Network')}
                  </button>

                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={startSpeedTest}
                    disabled={speedTesting}
                  >
                    {speedTesting
                      ? t('Testing...')
                      : t('Start Speed Test')}
                  </button>
                </div>

                {networkInfo && (
                  <div className="row g-2 mt-2">
                    <div className="col-md-3">
                      <small className="text-muted">{t('Connection')}</small>
                      <div>{networkInfo.online ? 'Online' : 'Offline'}</div>
                    </div>
                    <div className="col-md-3">
                      <small className="text-muted">Network Type</small>
                      <div>{networkInfo.effectiveType}</div>
                    </div>
                    <div className="col-md-3">
                      <small className="text-muted">Browser Downlink</small>
                      <div>{networkInfo.downlink}</div>
                    </div>
                    <div className="col-md-3">
                      <small className="text-muted">Browser RTT</small>
                      <div>{networkInfo.rtt}</div>
                    </div>
                  </div>
                )}

                {speedTestStep && (
                  <div className="small text-primary mt-3">
                    {speedTestStep}
                  </div>
                )}

                {speedTestResult && (
                  <div className="alert alert-success mt-3 mb-0">
                    <strong>{t('Speed Test Result')}</strong>
                    <div className="row mt-2">
                      <div className="col-md-4">
                        Download: {speedTestResult.download_mbps} Mbps
                      </div>
                      <div className="col-md-4">
                        Upload: {speedTestResult.upload_mbps} Mbps
                      </div>
                      <div className="col-md-4">
                        Ping: {speedTestResult.ping_ms} ms
                      </div>
                    </div>
                    <small>
                      {t('Values have been filled into the form. Review before saving.')}
                    </small>
                  </div>
                )}

                <div className="small text-muted mt-2">
                  {t('Network refresh cannot automatically read WiFi name, router name or access point from the browser.')}
                </div>
              </div>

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
                  <label className="form-label">{t('Checklist Date')}</label>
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
                      <th key={shift.key} style={{ minWidth: 240 }}>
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
                        <div className="small text-muted">
                          {t(item.input_type || 'status')}
                          {item.unit ? ` (${item.unit})` : ''}
                        </div>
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

                        const type = item.input_type || 'status'

                        return (
                          <td key={shift.key}>
                            {type === 'status' && (
                              <select
                                className="form-select form-select-sm"
                                disabled={!item.is_active}
                                value={saved?.status || ''}
                                onChange={e =>
                                  updateDailyValue(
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
                            )}

                            {type === 'number' && (
                              <div className="input-group input-group-sm">
                                <input
                                  type="number"
                                  step="any"
                                  className="form-control"
                                  disabled={!item.is_active}
                                  placeholder={t('Enter value')}
                                  value={saved?.value ?? ''}
                                  onChange={e =>
                                    updateDailyValue(
                                      shift.key,
                                      item.id,
                                      'value',
                                      e.target.value
                                    )
                                  }
                                />
                                {item.unit && (
                                  <span className="input-group-text">
                                    {item.unit}
                                  </span>
                                )}
                              </div>
                            )}

                            {type === 'text' && (
                              <textarea
                                className="form-control form-control-sm"
                                rows="2"
                                disabled={!item.is_active}
                                placeholder={t('Enter value')}
                                value={saved?.value ?? ''}
                                onChange={e =>
                                  updateDailyValue(
                                    shift.key,
                                    item.id,
                                    'value',
                                    e.target.value
                                  )
                                }
                              />
                            )}

                            <input
                              className="form-control form-control-sm mt-2"
                              placeholder={t('Note / Issue')}
                              disabled={!item.is_active}
                              value={saved?.note || ''}
                              onChange={e =>
                                updateDailyValue(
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
                      <td colSpan="1" className="text-center text-muted py-3">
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
                  !checkItems.some(item => item.is_active) ||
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
                <div className="col-md-3">
                  <label className="form-label">{t('From Date')}</label>
                  <input
                    type="date"
                    className="form-control"
                    value={historyFrom}
                    onChange={e => setHistoryFrom(e.target.value)}
                  />
                </div>

                <div className="col-md-3">
                  <label className="form-label">{t('To Date')}</label>
                  <input
                    type="date"
                    className="form-control"
                    value={historyTo}
                    onChange={e => setHistoryTo(e.target.value)}
                  />
                </div>

                <div className="col-md-2">
                  <label className="form-label">{t('Shift')}</label>
                  <select
                    className="form-select"
                    value={historyShift}
                    onChange={e => setHistoryShift(e.target.value)}
                  >
                    <option value="">{t('All Shifts')}</option>
                    {SHIFTS.map(shift => (
                      <option key={shift.key} value={shift.key}>
                        {t(shift.en)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-md-2">
                  <label className="form-label">{t('Status')}</label>
                  <select
                    className="form-select"
                    value={historyStatus}
                    onChange={e => setHistoryStatus(e.target.value)}
                  >
                    <option value="">{t('All Status')}</option>
                    <option value="good">{t('Good')}</option>
                    <option value="bad">{t('Not Good')}</option>
                  </select>
                </div>

                <div className="col-md-2 d-flex flex-wrap gap-2">
                  <button
                    className="btn btn-primary"
                    onClick={loadHistory}
                    disabled={!selectedFloor}
                  >
                    {t('Search')}
                  </button>
                </div>

                <div className="col-12 d-flex flex-wrap gap-2">
                  <button
                    className="btn btn-outline-secondary"
                    onClick={printReport}
                  >
                    {t('Print')}
                  </button>

                  <button
                    className="btn btn-outline-primary"
                    onClick={exportHistoryWord}
                    disabled={!historyRows.length}
                  >
                    {t('Export Word')}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="card mb-3">
            <div className="card-header fw-semibold">
              {t('Daily Check Reports')}
            </div>

            <div className="table-responsive">
              <table className="table table-hover table-sm mb-0">
                <thead>
                  <tr>
                    <th>{t('Date')}</th>
                    <th>{t('Floor')}</th>
                    <th>{t('Shift')}</th>
                    <th>{t('Checklist Items')}</th>
                    <th>{t('Inspector')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>

                <tbody>
                  {historyGroups.map((group, index) => (
                    <tr key={`${group.floor_id}-${group.check_date}-${group.shift}-${index}`}>
                      <td>{group.check_date}</td>
                      <td>{group.floor_name || '-'}</td>
                      <td>
                        {t(SHIFTS.find(s => s.key === group.shift)?.en || group.shift)}
                      </td>
                      <td>{group.checks.length}</td>
                      <td>{group.inspector_name || '-'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => setSelectedReport(group)}
                        >
                          {t('View Report')}
                        </button>
                      </td>
                    </tr>
                  ))}

                  {!historyGroups.length && (
                    <tr>
                      <td colSpan="6" className="text-center text-muted py-3">
                        {t('No history found.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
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
                    <th>{t('Type')}</th>
                    <th>{t('Value')}</th>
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
                      <td>{row.input_type || row.configured_input_type || 'status'}</td>
                      <td>{formatValue(row)}</td>
                      <td>
                        {t(SHIFTS.find(s => s.key === row.shift)?.en || row.shift)}
                      </td>
                      <td>
                        {row.status === 'good' ? (
                          <span className="badge bg-success">{t('Good')}</span>
                        ) : row.status === 'bad' ? (
                          <span className="badge bg-danger">{t('Not Good')}</span>
                        ) : (
                          <span className="badge bg-secondary">-</span>
                        )}
                      </td>
                      <td>{row.note || '-'}</td>
                      <td>{row.inspector_name || '-'}</td>
                    </tr>
                  ))}

                  {!historyRows.length && (
                    <tr>
                      <td colSpan="9" className="text-center text-muted py-3">
                        {t('No history found.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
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
                    <label className="form-label">{t('Floor Name')}</label>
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
              {t('Floors')}
            </div>

            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead>
                  <tr>
                    <th>{t('Floor Name')}</th>
                    <th>{t('Status')}</th>
                    <th>{t('Action')}</th>
                  </tr>
                </thead>

                <tbody>
                  {floors.map(floor => (
                    <tr key={floor.id}>
                      <td>{floor.name}</td>
                      <td>
                        {floor.is_active ? (
                          <span className="badge bg-success">{t('Active')}</span>
                        ) : (
                          <span className="badge bg-secondary">{t('Disabled')}</span>
                        )}
                      </td>
                      <td className="text-nowrap">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary me-1"
                          onClick={() => editFloor(floor)}
                        >
                          {t('Edit')}
                        </button>
                        <button
                          type="button"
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
                      <td colSpan="3" className="text-center text-muted py-3">
                        {t('No floors found.')}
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
                  <div className="col-md-4">
                    <label className="form-label">{t('Item Name')}</label>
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

                  <div className="col-md-4">
                    <label className="form-label">{t('Description')}</label>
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
                    <label className="form-label">{t('Input Type')}</label>
                    <select
                      className="form-select"
                      value={itemForm.input_type}
                      onChange={e =>
                        setItemForm({
                          ...itemForm,
                          input_type: e.target.value,
                          unit: e.target.value === 'number' ? itemForm.unit : '',
                        })
                      }
                    >
                      <option value="status">{t('Status')}</option>
                      <option value="number">{t('Number')}</option>
                      <option value="text">{t('Text')}</option>
                    </select>
                  </div>

                  <div className="col-md-2">
                    <label className="form-label">{t('Order')}</label>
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

                  {itemForm.input_type === 'number' && (
                    <div className="col-md-4">
                      <label className="form-label">{t('Unit')}</label>
                      <input
                        className="form-control"
                        maxLength="30"
                        placeholder="Mbps, ms, %, °C..."
                        value={itemForm.unit}
                        onChange={e =>
                          setItemForm({
                            ...itemForm,
                            unit: e.target.value,
                          })
                        }
                      />
                    </div>
                  )}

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
                    <th>{t('Input Type')}</th>
                    <th>{t('Unit')}</th>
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
                      <td>{t(item.input_type || 'status')}</td>
                      <td>{item.unit || '-'}</td>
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
                          className={`btn btn-sm ${item.is_active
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
                      <td colSpan="7" className="text-center text-muted py-3">
                        {t('Please select a floor first.')}
                      </td>
                    </tr>
                  )}

                  {selectedFloor && !checkItems.length && (
                    <tr>
                      <td colSpan="7" className="text-center text-muted py-3">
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

      {selectedReport && (
        <WifiDailyCheckReport
          log={selectedReport}
          onClose={() => setSelectedReport(null)}
        />
      )}
    </div>
  )
}