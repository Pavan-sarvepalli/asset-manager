import { useState, useEffect } from 'react'

function MaintenancePage() {
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [editingLog, setEditingLog] = useState(null)
  const [form, setForm] = useState({ issue_description: '', status: 'Open', cost: '', serviced_by: '', notes: '' })

  const fetchLogs = () => {
    fetch(`${import.meta.env.VITE_API_URL}/api/maintenance`, { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        setLogs(data)
        setLoading(false)
      })
  }

  useEffect(() => {
    fetchLogs()
  }, [])

  const openEdit = (log) => {
    setForm({
      issue_description: log.issue_description || '',
      status: log.status || 'Open',
      cost: log.cost ?? '',
      serviced_by: log.serviced_by || '',
      notes: log.notes || ''
    })
    setEditingLog(log)
  }

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleDelete = async (log) => {
    if (!window.confirm(`Delete this maintenance record ("${log.issue_description}")? This cannot be undone.`)) return

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/maintenance/${log.id}`, {
      method: 'DELETE',
      credentials: 'include',
    })

    if (res.ok) {
      fetchLogs()
    } else {
      alert('Failed to delete record')
    }
  }

  const handleSave = async (e) => {
    e.preventDefault()

    const cleaned = {
      ...form,
      cost: form.cost === '' ? null : parseFloat(form.cost),
    }

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/maintenance/${editingLog.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(cleaned),
    })

    if (res.ok) {
      fetchLogs()
      setEditingLog(null)
    }
  }

  if (loading) return <p className="text-slate-500 p-6">Loading maintenance records...</p>

  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold text-slate-900 mb-6">Maintenance Records</h2>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Asset</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Issue</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Serviced By</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Date</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Cost</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase"></th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-b border-slate-100 hover:bg-slate-50 transition">
                <td className="px-5 py-3 font-medium text-slate-800">{log.asset_name}</td>
                <td className="px-5 py-3 text-slate-600">{log.issue_description}</td>
                <td className="px-5 py-3 text-slate-600">{log.serviced_by || '—'}</td>
                <td className="px-5 py-3 text-slate-600">{log.service_date}</td>
                <td className="px-5 py-3 text-slate-600">{log.cost ? `₹${log.cost}` : '—'}</td>
                <td className="px-5 py-3">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                    log.status === 'Resolved' ? 'bg-green-100 text-green-700' :
                    log.status === 'In Progress' ? 'bg-blue-100 text-blue-700' :
                    'bg-orange-100 text-orange-700'
                  }`}>
                    {log.status}
                  </span>
                </td>
                <td className="px-5 py-3 text-right space-x-3">
                  <button onClick={() => openEdit(log)} className="text-blue-600 hover:underline text-sm font-medium">
                    Edit
                  </button>
                  <button onClick={() => handleDelete(log)} className="text-red-500 hover:underline text-sm font-medium">
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {logs.length === 0 && (
          <p className="text-center text-slate-400 py-10">No maintenance records yet.</p>
        )}
      </div>

      {editingLog && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-md">
            <h2 className="text-xl font-bold text-slate-900 mb-6">Edit Maintenance Record</h2>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="text-xs text-slate-500">Issue Description</label>
                <textarea
                  name="issue_description"
                  value={form.issue_description}
                  onChange={handleChange}
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Serviced By</label>
                <input
                  name="serviced_by"
                  value={form.serviced_by}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Cost</label>
                <input
                  name="cost"
                  type="number"
                  value={form.cost}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Notes</label>
                <textarea
                  name="notes"
                  value={form.notes}
                  onChange={handleChange}
                  rows={2}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Status</label>
                <select
                  name="status"
                  value={form.status}
                  onChange={handleChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setEditingLog(null)} className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 transition">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default MaintenancePage