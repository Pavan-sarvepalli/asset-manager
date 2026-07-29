import { useState, useEffect } from 'react'

function LicenseManageModal({ license, onClose }) {
  const [assignments, setAssignments] = useState([])
  const [assets, setAssets] = useState([])
  const [selectedAssetId, setSelectedAssetId] = useState('')
  const [error, setError] = useState('')

  const fetchAssignments = () => {
    fetch(`${import.meta.env.VITE_API_URL}/api/licenses/${license.id}/assignments`, { credentials: 'include' })
      .then((res) => res.json())
      .then(setAssignments)
  }

  useEffect(() => {
    fetchAssignments()
    fetch(`${import.meta.env.VITE_API_URL}/api/assets`, { credentials: 'include' })
      .then((res) => res.json())
      .then(setAssets)
  }, [])

  const handleAssign = async () => {
    if (!selectedAssetId) return
    setError('')

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/licenses/${license.id}/install`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ asset_id: parseInt(selectedAssetId) }),
    })

    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Failed to assign')
      return
    }

    setSelectedAssetId('')
    fetchAssignments()
  }

  const handleRemove = async (assignmentId) => {
    if (!window.confirm('Remove this license from the device?')) return
    await fetch(`${import.meta.env.VITE_API_URL}/api/licenses/assignments/${assignmentId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    fetchAssignments()
  }

  const assignedAssetIds = assignments.map((a) => a.asset_id)
  const availableAssets = assets.filter((a) => !assignedAssetIds.includes(a.id))

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-lg">
        <div className="flex justify-between items-start mb-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{license.software_name}</h2>
            <p className="text-slate-500 text-sm">{license.seats_used} / {license.total_seats} seats used</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">&times;</button>
        </div>

        <h3 className="text-sm font-semibold text-slate-700 mb-3">Assigned Devices</h3>
        <div className="space-y-2 mb-6">
          {assignments.length === 0 && <p className="text-slate-400 text-sm">Not installed on any device yet.</p>}
          {assignments.map((a) => (
            <div key={a.assignment_id} className="flex justify-between items-center border border-slate-200 rounded-lg px-4 py-2">
              <span className="text-slate-800 font-medium">{a.asset_name}</span>
              <button onClick={() => handleRemove(a.assignment_id)} className="text-red-500 hover:underline text-sm">
                Remove
              </button>
            </div>
          ))}
        </div>

        <h3 className="text-sm font-semibold text-slate-700 mb-3">Assign to a Device</h3>
        <div className="flex gap-2">
          <select
            value={selectedAssetId}
            onChange={(e) => setSelectedAssetId(e.target.value)}
            className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Select a device...</option>
            {availableAssets.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <button
            onClick={handleAssign}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition"
          >
            Assign
          </button>
        </div>
        {error && <p className="text-red-600 text-sm mt-2">{error}</p>}

        <p className="text-xs text-slate-400 mt-4">
          Tip: to transfer this license, remove it from the old device above, then assign it to the new one.
        </p>
      </div>
    </div>
  )
}

export default LicenseManageModal