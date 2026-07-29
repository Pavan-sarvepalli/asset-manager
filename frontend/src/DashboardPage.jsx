import { useState, useEffect } from 'react'

const statusColors = {
  'Available': 'bg-green-100 text-green-700',
  'In Use': 'bg-blue-100 text-blue-700',
  'Under Repair': 'bg-orange-100 text-orange-700',
  'Retired': 'bg-gray-100 text-gray-600',
}

function DashboardPage({ onStatusClick }) {
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL}/api/dashboard-summary`, { credentials: 'include' })
      .then((res) => res.json())
      .then(setSummary)
  }, [])

  if (!summary) return <p className="text-slate-500 p-6">Loading dashboard...</p>

  return (
    <div className="p-8">
      <h2 className="text-2xl font-bold text-slate-900 mb-6">Dashboard</h2>

      {/* Top stat cards */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <p className="text-slate-400 text-sm">Total Assets</p>
          <p className="text-3xl font-bold text-slate-900 mt-1">{summary.total_assets}</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <p className="text-slate-400 text-sm">Software Licenses</p>
          <p className="text-3xl font-bold text-slate-900 mt-1">{summary.total_licenses}</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
          <p className="text-slate-400 text-sm">Open Repairs</p>
          <p className="text-3xl font-bold text-orange-600 mt-1">{summary.open_maintenance}</p>
        </div>
      </div>

      {/* Status breakdown */}
      <div className="flex gap-3">
          {Object.entries(summary.status_counts).map(([status, count]) => (
            <div
              key={status}
              onClick={() => onStatusClick(status)}
              className={`flex-1 rounded-lg px-4 py-3 cursor-pointer hover:opacity-80 transition ${statusColors[status]}`}
            >
              <p className="text-2xl font-bold">{count}</p>
              <p className="text-sm">{status}</p>
            </div>
          ))}
        </div>

      {/* Warranty alerts */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
        <h3 className="font-semibold text-slate-800 mb-4">Warranty Expiring in 30 Days</h3>
        {summary.warranty_expiring_soon.length === 0 ? (
          <p className="text-slate-400 text-sm">No warranties expiring soon.</p>
        ) : (
          <div className="space-y-2">
            {summary.warranty_expiring_soon.map((a) => (
              <div key={a.id} className="flex justify-between items-center border border-orange-200 bg-orange-50 rounded-lg px-4 py-2">
                <p className="font-medium text-slate-800">{a.name}</p>
                <p className="text-sm text-orange-700">Expires {a.warranty_expiry}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default DashboardPage