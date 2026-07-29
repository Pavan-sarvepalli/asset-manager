import { useState, useEffect } from 'react'
import AddAssetModal from './AddAssetModal'
import AssetDetail from './AssetDetail'

const statusColors = {
  'Available': 'bg-green-100 text-green-700',
  'In Use': 'bg-blue-100 text-blue-700',
  'Under Repair': 'bg-orange-100 text-orange-700',
  'Retired': 'bg-gray-100 text-gray-600',
}

function AssetsTable({ initialFilter, onFilterUsed }) {
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState(initialFilter || null)

  useEffect(() => {
    if (initialFilter) {
      setStatusFilter(initialFilter)
      onFilterUsed()
    }
  }, [initialFilter])
  const [showModal, setShowModal] = useState(false)
  const [selectedAssetId, setSelectedAssetId] = useState(null)
const fetchAssets = () => {
    fetch(`${import.meta.env.VITE_API_URL}/api/assets`, { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        setAssets(data)
        setLoading(false)
      })
  }

  useEffect(() => {
    fetchAssets()
  }, [])

  const filtered = assets.filter((a) => {
    const matchesSearch =
      a.name?.toLowerCase().includes(search.toLowerCase()) ||
      a.current_user?.toLowerCase().includes(search.toLowerCase()) ||
      a.serial_number?.toLowerCase().includes(search.toLowerCase())
    const matchesStatus = !statusFilter || a.status === statusFilter
    return matchesSearch && matchesStatus
  })

  if (loading) return <p className="text-slate-500 p-6">Loading assets...</p>

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-slate-900">
  Assets {statusFilter && <span className="text-base font-normal text-slate-500">— {statusFilter} <button onClick={() => setStatusFilter(null)} className="text-blue-600 underline text-sm ml-1">clear</button></span>}
</h2>
        <button
          onClick={() => setShowModal(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2 rounded-lg transition">
          + Add Asset
        </button>
      </div>

      <input
        type="text"
        placeholder="Search by name, user, or serial number..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full mb-6 px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
      />

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Name</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Category</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Specs</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Current User</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Status</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((asset) => (
              <tr
  key={asset.id}
  onClick={() => setSelectedAssetId(asset.id)}
  className="border-b border-slate-100 hover:bg-slate-50 transition cursor-pointer"
>
                <td className="px-5 py-3 font-medium text-slate-800">{asset.name}</td>
                <td className="px-5 py-3 text-slate-600">{asset.category || '—'}</td>
                <td className="px-5 py-3 text-slate-600 text-sm">
                  {asset.os_type || '—'} · {asset.ram_gb ? `${asset.ram_gb}GB RAM` : '—'} · {asset.storage_gb ? `${asset.storage_gb}${asset.storage_unit || 'GB'} ${asset.storage_type || ''}` : '—'}{asset.storage2_gb ? ` + ${asset.storage2_gb}${asset.storage2_unit || 'GB'} ${asset.storage2_type || ''}` : ''}
                </td>
                <td className="px-5 py-3 text-slate-600">{asset.current_user || '—'}</td>
                <td className="px-5 py-3">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${statusColors[asset.status] || 'bg-gray-100 text-gray-600'}`}>
                    {asset.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <p className="text-center text-slate-400 py-10">No assets found.</p>
        )}
      </div>
      {showModal && (
        <AddAssetModal
          onClose={() => setShowModal(false)}
          onAssetAdded={fetchAssets}
        />
      )}

     {selectedAssetId && (
        <AssetDetail
          assetId={selectedAssetId}
          onClose={() => setSelectedAssetId(null)}
          onAssetChanged={fetchAssets}
        />
      )}
    </div>
  )
}

export default AssetsTable