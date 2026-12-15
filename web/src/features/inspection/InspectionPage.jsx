import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

const today = () => new Date().toLocaleDateString('en-CA')
const css = `@media print {
  @page { size: A4 portrait; margin: 10mm; }
  *:not(:has(#print-area)):not(#print-area):not(#print-area *) { display: none !important; }
  .container { max-width: 100% !important; margin: 0 !important; padding: 0 !important; }
  #print-area { font-size: 11px; padding: 0 !important; }
  #print-area h5 { font-size: 14px; }
  #print-area th, #print-area td { padding: 1px 4px !important; }
  #print-area .d-print-none { display: none !important; }
}`

export default function InspectionPage({ user }) {
  const [items, setItems] = useState([])
  const [history, setHistory] = useState([])
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const canEdit = user.roles?.some(r => ['admin', 'technician'].includes(r.name))

  const load = () => Promise.all([api('/data/equipment'), api('/inspections')])
    .then(([e, h]) => { setItems([...e].sort((a, b) => a.id - b.id)); setHistory(h) })
    .catch(e => setError(e.message))
  useEffect(() => { load() }, [])

  const working = i => i.qty_total - i.qty_repairable - i.qty_broken
  const floors = [...new Set(items.map(i => i.floor))]
  const sum = f => items.reduce((n, i) => n + f(i), 0)

  async function submit(e) {
    e.preventDefault()
    setError('')
    try {
      await api('/inspections', { method: 'POST', body: JSON.stringify(form) })
      setForm(null)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  const start = i => {
    setForm({ equipment_id: i.id, label: `${i.floor} - ${i.name} (${i.qty_total})`, inspected_at: today(), qty_repairable: i.qty_repairable, qty_unrepairable: i.qty_broken, note: '' })
    window.scrollTo(0, 0)
  }
  const field = (key, label, type) => (
    <div className="col-md-3">
      <label className="form-label small mb-0">{label}</label>
      <input className="form-control" type={type} min="0" required={key !== 'note'} value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} />
    </div>
  )

  let no = 0

  return (
    <div className="mt-4">
      <style>{css}</style>
      {error && <div className="alert alert-danger">{error}</div>}
      {form && (
        <form onSubmit={submit} className="row g-2 mb-3">
          <strong>{form.label}</strong>
          {field('inspected_at', 'ថ្ងៃពិនិត្យ', 'date')}
          {field('qty_repairable', 'ខូចអាចជួសជុល', 'number')}
          {field('qty_unrepairable', 'ខូចមិនអាចជួសជុល', 'number')}
          {field('note', 'ផ្សេងៗ', 'text')}
          <div>
            <button className="btn btn-primary me-2">រក្សាទុក</button>
            <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>បោះបង់</button>
          </div>
        </form>
      )}
      <button className="btn btn-outline-secondary mb-3" onClick={() => window.print()}>Print</button>

      <div id="print-area" data-bs-theme="light" className="bg-white text-dark p-3">
        <div className="d-flex justify-content-between">
          <img src="/AGA.png" alt="AGA" style={{ height: 120, width: 'auto', alignSelf: 'flex-start' }} />
          <div className="text-center fw-bold">
            ព្រះរាជាណាចក្រកម្ពុជា<br />KINGDOM OF CAMBODIA<br />ជាតិ សាសនា ព្រះមហាក្សត្រ<br />NATION RELIGION KING
          </div>
        </div>
        <h5 className="text-center mt-3">បញ្ជីសម្ភារៈ<br />ក្នុងអគារទាំងមូល សម្រាប់ផ្នែកបច្ចេកទេស</h5>
        <table className="table table-bordered table-sm border-dark align-middle">
          <thead className="text-center">
            <tr><th>ល.រ</th><th>ឈ្មោះសម្ភារៈ</th><th>ចំនួន</th><th>ជាន់ទី/បន្ទប់</th><th>ប្រើប្រាស់បាន</th><th>ខូចអាចជួសជុល</th><th>ខូចមិនអាចជួសជុល</th><th>ផ្សេងៗ</th>{canEdit && <th className="d-print-none"></th>}</tr>
          </thead>
          <tbody>
            {floors.map(floor => items.filter(i => i.floor === floor).map((i, index, group) => (
              <tr key={i.id}>
                <td>{++no}</td><td>{i.name}</td><td>{i.qty_total}</td>
                {index === 0 && <td rowSpan={group.length} className="text-center">{floor}</td>}
                <td>{working(i)}</td><td>{i.qty_repairable || ''}</td><td>{i.qty_broken || ''}</td><td></td>
                {canEdit && <td className="d-print-none"><button className="btn btn-sm btn-outline-primary" onClick={() => start(i)}>ពិនិត្យ</button></td>}
              </tr>
            )))}
            <tr className="fw-bold">
              <td colSpan="2">សរុប</td><td>{sum(i => i.qty_total)}</td><td></td><td>{sum(working)}</td><td>{sum(i => i.qty_repairable)}</td><td>{sum(i => i.qty_broken)}</td><td></td>
              {canEdit && <td className="d-print-none"></td>}
            </tr>
          </tbody>
        </table>
        <div className="text-end pe-4">
          រាជធានីភ្នំពេញ, ថ្ងៃទី....... ខែ............. ឆ្នាំ...........<br />
          <strong>អ្នកធ្វើរបាយការណ៍</strong>
          <div style={{ height: 80 }} />
          ...............................
        </div>
      </div>

      <h5 className="mt-4">ប្រវត្តិត្រួតពិនិត្យ</h5>
      <table className="table table-sm">
        <thead><tr><th>ថ្ងៃ</th><th>សម្ភារៈ</th><th>អ្នកពិនិត្យ</th><th>ប្រើបាន</th><th>អាចជួសជុល</th><th>មិនអាច</th><th>ផ្សេងៗ</th></tr></thead>
        <tbody>
          {history.map(h => (
            <tr key={h.id}><td>{h.inspected_at}</td><td>{h.floor} - {h.name}</td><td>{h.inspector}</td><td>{h.qty_working}</td><td>{h.qty_repairable}</td><td>{h.qty_unrepairable}</td><td>{h.note}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}