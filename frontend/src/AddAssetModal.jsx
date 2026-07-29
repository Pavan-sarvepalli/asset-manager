import { useState } from 'react'

function AddAssetModal({ onClose, onAssetAdded, existingAsset }) {
  const [form, setForm] = useState({
    name: existingAsset?.name || '',
    category: existingAsset?.category || '',
    serial_number: existingAsset?.serial_number || '',
    status: existingAsset?.status || 'Available',
    os_type: existingAsset?.os_type || '',
    ram_gb: existingAsset?.ram_gb ?? '',
    storage_gb: existingAsset?.storage_gb ?? '',
    storage_type: existingAsset?.storage_type || '',
    storage_unit: existingAsset?.storage_unit || 'GB',
    storage2_gb: existingAsset?.storage2_gb ?? '',
    storage2_type: existingAsset?.storage2_type || '',
    storage2_unit: existingAsset?.storage2_unit || 'GB',
    location: existingAsset?.location || '',
    current_user: existingAsset?.current_user || '',
    vendor: existingAsset?.vendor || '',
    purchase_cost: existingAsset?.purchase_cost ?? '',
    invoice_number: existingAsset?.invoice_number || ''
  })
  const [error, setError] = useState('')
  const [customLocation, setCustomLocation] = useState(
    existingAsset?.location && !['USA', 'HDC'].includes(existingAsset.location) ? existingAsset.location : ''
  )

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    const cleaned = {
  ...form,
  ram_gb: form.ram_gb === '' ? null : parseInt(form.ram_gb),
  storage_gb: form.storage_gb === '' ? null : parseInt(form.storage_gb),
  storage2_gb: form.storage2_gb === '' ? null : parseInt(form.storage2_gb),
  purchase_cost: form.purchase_cost === '' ? null : parseFloat(form.purchase_cost),
  location: form.location === 'Other' ? customLocation : form.location,
}

    const url = existingAsset
      ? `${import.meta.env.VITE_API_URL}/api/assets/${existingAsset.id}`
      : `${import.meta.env.VITE_API_URL}/api/assets`
    const method = existingAsset ? 'PUT' : 'POST'
    const wasUnderRepairBefore = existingAsset?.status === 'Under Repair'
    const isNowUnderRepair = cleaned.status === 'Under Repair'

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(cleaned),
      })

      if (!res.ok) {
        const data = await res.json()
        setError(data.error || 'Failed to create asset')
        return
      }

      const savedAsset = await res.json() // the saved/created asset, has its real id

      // Auto-create a maintenance record if this asset is now "Under Repair"
      // and it wasn't already (covers both: new asset created as Under Repair, and edits into it)
      const shouldCreateLog = isNowUnderRepair && !wasUnderRepairBefore
      if (shouldCreateLog) {
        await fetch(`${import.meta.env.VITE_API_URL}/api/assets/${savedAsset.id}/maintenance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            issue_description: existingAsset ? 'Marked Under Repair via asset edit' : 'Created directly as Under Repair',
            status: 'Open'
          }),
        })
      }

      onAssetAdded()
      onClose()
    } catch (err) {
      setError('Could not connect to server')
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-bold text-slate-900 mb-6">{existingAsset ? 'Edit Asset' : 'Add New Asset'}</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <input name="name" placeholder="Asset Name*" value={form.name} onChange={handleChange}
              className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" required />

            <input name="category" placeholder="Category (Laptop, Monitor...)" value={form.category} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />

            <input name="serial_number" placeholder="Serial Number" value={form.serial_number} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />

            <select name="status" value={form.status} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option>Available</option>
              <option>In Use</option>
              <option>Under Repair</option>
              <option>Retired</option>
            </select>

            <input name="current_user" placeholder="Current User" value={form.current_user} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />

            <input name="os_type" placeholder="OS (Windows 11...)" value={form.os_type} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />

            <input name="ram_gb" type="number" placeholder="RAM (GB)" value={form.ram_gb} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />

            <div className="flex gap-1">
              <input name="storage_gb" type="number" placeholder="Storage 1" value={form.storage_gb} onChange={handleChange}
                className="w-2/3 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <select name="storage_unit" value={form.storage_unit} onChange={handleChange}
                className="w-1/3 px-2 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option>GB</option>
                <option>TB</option>
              </select>
            </div>

            <select name="storage_type" value={form.storage_type} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Storage 1 Type</option>
              <option>SSD</option>
              <option>HDD</option>
            </select>

            <div className="flex gap-1">
              <input name="storage2_gb" type="number" placeholder="Storage 2" value={form.storage2_gb} onChange={handleChange}
                className="w-2/3 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <select name="storage2_unit" value={form.storage2_unit} onChange={handleChange}
                className="w-1/3 px-2 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option>GB</option>
                <option>TB</option>
              </select>
            </div>

            <select name="storage2_type" value={form.storage2_type} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Storage 2 Type</option>
              <option>SSD</option>
              <option>HDD</option>
            </select>

            <select name="location" value={form.location} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">Location</option>
              <option value="USA">USA</option>
              <option value="HDC">HDC</option>
              <option value="Other">Other...</option>
            </select>

            {form.location === 'Other' && (
              <input
                placeholder="Enter custom location"
                value={customLocation}
                onChange={(e) => setCustomLocation(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            )}

            <input name="vendor" placeholder="Vendor (Dell, HP...)" value={form.vendor} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />

            <input name="purchase_cost" type="number" placeholder="Purchase Cost" value={form.purchase_cost} onChange={handleChange}
              className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />

            <input name="invoice_number" placeholder="Invoice Number" value={form.invoice_number} onChange={handleChange}
              className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>

          {error && <p className="text-red-600 text-sm">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 transition">
              Cancel
            </button>
            <button type="submit"
              className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition">
              Save Asset
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AddAssetModal