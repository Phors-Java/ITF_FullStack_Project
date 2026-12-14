import { useEffect, useState } from 'react'
import { api } from '../../shared/api/client'

export default function Reminders({ tab }) {
  const [due, setDue] = useState([])

  useEffect(() => {
    const limit = new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA')
    api('/data/events')
      .then(rows => setDue(rows.filter(e => e.status !== 'done' && e.due_date <= limit)))
      .catch(() => {})
  }, [tab])

  if (!due.length) return null
  return (
    <div className="alert alert-warning">
      <strong>Deadlines soon or overdue:</strong>
      {due.map(e => <div key={e.id}>{e.title} ({e.due_date})</div>)}
    </div>
  )
}