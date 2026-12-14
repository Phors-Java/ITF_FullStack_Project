import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function ReportsPage() {
  const [range, setRange] = useState({ from: '', to: '' })
  const [data, setData] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    api('/reports?' + new URLSearchParams(range)).then(setData).catch(e => setError(e.message))
  }, [range])

  return (
    <div className="mt-4">
      {error && <div className="alert alert-danger">{error}</div>}
      <div className="d-flex gap-2 mb-3 d-print-none">
        {['from', 'to'].map(k => (
          <input key={k} type="date" className="form-control" aria-label={k} value={range[k]} onChange={e => setRange({ ...range, [k]: e.target.value })} />
        ))}
        <button className="btn btn-outline-secondary" onClick={() => window.print()}>Print</button>
      </div>
      <p className="small text-muted">Date filter applies to repairs and speed only.</p>
      {Object.entries(data).map(([title, rows]) => (
        <div key={title} className="mb-4">
          <h5>{title}</h5>
          {rows.length === 0 ? <p className="text-muted">No data</p> : (
            <table className="table table-sm table-bordered">
              <thead><tr>{Object.keys(rows[0]).map(k => <th key={k}>{k}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => <tr key={i}>{Object.values(r).map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  )
}