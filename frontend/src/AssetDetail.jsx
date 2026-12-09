import { useState, useEffect } from 'react'
import AddAssetModal from './AddAssetModal'

function AssetDetail({ assetId, onClose, onAssetChanged }) {
  const [asset, setAsset] = useState(null)
  const [history, setHistory] = useState([])
  const [historyError, setHistoryError] = useState(false)
  const [maintenance, setMaintenance] = useState([])
  const [tab, setTab] = useState('overview')
  const [showEdit, setShowEdit] = useState(false)

  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL}/api/assets/${assetId}`, { credentials: 'include' })
      .then((res) => res.json())
      .then(setAsset)

    const historyRequest = new AbortController()
    setHistory([])
    setHistoryError(false)
    fetch(`${import.meta.env.VITE_API_URL}/api/assets/${assetId}/history`, {
      credentials: 'include',
      signal: historyRequest.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load assignment history')
        return res.json()
      })
      .then(setHistory)
      .catch((error) => {
        if (error.name !== 'AbortError') setHistoryError(true)
      })

    fetch(`${import.meta.env.VITE_API_URL}/api/assets/${assetId}/maintenance`, { credentials: 'include' })
      .then((res) => res.json())
      .then(setMaintenance)

    return () => historyRequest.abort()
  }, [assetId])

  if (!asset) return null
  const handleDelete = async () => {
    if (!window.confirm(`Delete "${asset.name}"? This cannot be undone.`)) return

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/assets/${assetId}`, {
      method: 'DELETE',
      credentials: 'include',
    })

    if (res.ok) {
      onAssetChanged() // refresh the table
      onClose()        // close the popup
    } else {
      alert('Failed to delete asset')
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="px-8 py-6 border-b border-slate-200 flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{asset.name}</h2>
            <p className="text-slate-500 text-sm">{asset.category} · {asset.serial_number || 'No serial number'}</p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setShowEdit(true)}
              className="text-blue-600 hover:text-blue-700 text-sm font-medium"
            >
              Edit
            </button>
            <button
              onClick={handleDelete}
              className="text-red-500 hover:text-red-700 text-sm font-medium"
            >
              Delete
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-2xl leading-none">&times;</button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-8 pt-4 flex gap-6 border-b border-slate-200">
          {['overview', 'history', 'maintenance'].map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`pb-3 text-sm font-medium capitalize border-b-2 transition ${
                tab === t ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-8 overflow-y-auto flex-1">
          {tab === 'overview' && (
            <div className="grid grid-cols-2 gap-y-4 gap-x-6 text-sm">
              <div><span className="text-slate-400">Status</span><p className="font-medium text-slate-800">{asset.status}</p></div>
              <div><span className="text-slate-400">Current User</span><p className="font-medium text-slate-800">{asset.current_user || '—'}</p></div>
              <div><span className="text-slate-400">OS</span><p className="font-medium text-slate-800">{asset.os_type || '—'}</p></div>
              <div><span className="text-slate-400">RAM</span><p className="font-medium text-slate-800">{asset.ram_gb ? `${asset.ram_gb} GB` : '—'}</p></div>
              <div><span className="text-slate-400">Storage 1</span><p className="font-medium text-slate-800">{asset.storage_gb ? `${asset.storage_gb} ${asset.storage_unit || 'GB'} ${asset.storage_type || ''}` : '—'}</p></div>
              <div><span className="text-slate-400">Storage 2</span><p className="font-medium text-slate-800">{asset.storage2_gb ? `${asset.storage2_gb} ${asset.storage2_unit || 'GB'} ${asset.storage2_type || ''}` : '—'}</p></div>
              <div><span className="text-slate-400">Location</span><p className="font-medium text-slate-800">{asset.location || '—'}</p></div>
              <div><span className="text-slate-400">Vendor</span><p className="font-medium text-slate-800">{asset.vendor || '—'}</p></div>
              <div><span className="text-slate-400">Purchase Cost</span><p className="font-medium text-slate-800">{asset.purchase_cost ? `₹${asset.purchase_cost}` : '—'}</p></div>
              <div><span className="text-slate-400">Warranty Expiry</span><p className="font-medium text-slate-800">{asset.warranty_expiry || '—'}</p></div>
              <div><span className="text-slate-400">Invoice #</span><p className="font-medium text-slate-800">{asset.invoice_number || '—'}</p></div>
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-3">
              {historyError && <p role="alert" className="text-slate-600 text-sm">Assignment history is temporarily unavailable.</p>}
              {!historyError && history.length === 0 && <p className="text-slate-400 text-sm">No assignment history yet.</p>}
              {history.map((h) => (
                <div key={h.id} className="border border-slate-200 rounded-lg p-4">
                  <div className="flex justify-between">
                    <p className="font-medium text-slate-800">{h.user_name}</p>
                    <p className="text-xs text-slate-400">{h.returned_date ? 'Returned' : 'Current'}</p>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    From {new Date(h.assigned_date).toLocaleDateString()}
                    {h.returned_date ? ` to ${new Date(h.returned_date).toLocaleDateString()}` : ''}
                  </p>
                  {h.notes && <p className="text-sm text-slate-600 mt-2">{h.notes}</p>}
                </div>
              ))}
            </div>
          )}

          {tab === 'maintenance' && (
            <div className="space-y-3">
              {maintenance.length === 0 && <p className="text-slate-400 text-sm">No maintenance records yet.</p>}
              {maintenance.map((m) => (
                <div key={m.id} className="border border-slate-200 rounded-lg p-4">
                  <div className="flex justify-between">
                    <p className="font-medium text-slate-800">{m.issue_description}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${m.resolved ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'}`}>
                      {m.resolved ? 'Resolved' : 'Open'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{m.service_date} · {m.serviced_by || 'Unknown technician'}</p>
                  {m.cost && <p className="text-sm text-slate-600 mt-1">Cost: ₹{m.cost}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {showEdit && (
        <AddAssetModal
          existingAsset={asset}
          onClose={() => setShowEdit(false)}
          onAssetAdded={() => {
            onAssetChanged()
            setShowEdit(false)
            onClose()
          }}
        />
      )}
    </div>
  )
}

export default AssetDetail