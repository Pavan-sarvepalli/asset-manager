import { useState, useEffect } from 'react'
import LicenseManageModal from './LicenseManageModal'

function LicensesPage() {
  const [licenses, setLicenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [managingLicense, setManagingLicense] = useState(null)
  const [form, setForm] = useState({
    software_name: '', license_key: '', total_seats: 1,
    vendor: '', purchase_date: '', expiry_date: '', cost: ''
  })

  const openEdit = (lic) => {
    setForm({
      software_name: lic.software_name || '',
      license_key: lic.license_key || '',
      total_seats: lic.total_seats ?? 1,
      vendor: lic.vendor || '',
      purchase_date: lic.purchase_date || '',
      expiry_date: lic.expiry_date || '',
      cost: lic.cost ?? ''
    })
    setEditingId(lic.id)
    setShowForm(true)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditingId(null)
    setForm({ software_name: '', license_key: '', total_seats: 1, vendor: '', purchase_date: '', expiry_date: '', cost: '' })
  }

  const fetchLicenses = () => {
    fetch(`${import.meta.env.VITE_API_URL}/api/licenses`, { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        setLicenses(data)
        setLoading(false)
      })
  }

  useEffect(() => {
    fetchLicenses()
  }, [])

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    const cleaned = {
      ...form,
      total_seats: form.total_seats === '' ? 1 : parseInt(form.total_seats),
      cost: form.cost === '' ? null : parseFloat(form.cost),
      purchase_date: form.purchase_date || null,
      expiry_date: form.expiry_date || null,
    }

    const url = editingId
      ? `${import.meta.env.VITE_API_URL}/api/licenses/${editingId}`
      : `${import.meta.env.VITE_API_URL}/api/licenses`
    const method = editingId ? 'PUT' : 'POST'

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(cleaned),
    })

    if (res.ok) {
      fetchLicenses()
      closeForm()
    }
  }

  if (loading) return <p className="text-slate-500 p-6">Loading licenses...</p>

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-slate-900">Software Licenses</h2>
        <button
          onClick={() => setShowForm(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2 rounded-lg transition"
        >
          + Add License
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Software</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Vendor</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Seats</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Expiry</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Cost</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase"></th>
            </tr>
          </thead>
          <tbody>
            {licenses.map((lic) => {
              const seatsFull = lic.seats_used >= lic.total_seats
              return (
                <tr key={lic.id} className="border-b border-slate-100 hover:bg-slate-50 transition">
                  <td className="px-5 py-3 font-medium text-slate-800">{lic.software_name}</td>
                  <td className="px-5 py-3 text-slate-600">{lic.vendor || '—'}</td>
                  <td className="px-5 py-3">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${seatsFull ? 'bg-orange-100 text-orange-700' : 'bg-green-100 text-green-700'}`}>
                      {lic.seats_used} / {lic.total_seats} used
                    </span>
                  </td>
                  <td className="px-5 py-3 text-slate-600">{lic.expiry_date || '—'}</td>
                  <td className="px-5 py-3 text-slate-600">{lic.cost ? `₹${lic.cost}` : '—'}</td>
                  <td className="px-5 py-3 text-right space-x-3">
                    <button onClick={() => setManagingLicense(lic)} className="text-slate-600 hover:underline text-sm font-medium">
                      Manage
                    </button>
                    <button onClick={() => openEdit(lic)} className="text-blue-600 hover:underline text-sm font-medium">
                      Edit
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {licenses.length === 0 && (
          <p className="text-center text-slate-400 py-10">No licenses added yet.</p>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-lg">
            <h2 className="text-xl font-bold text-slate-900 mb-6">{editingId ? 'Edit Software License' : 'Add Software License'}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <input name="software_name" placeholder="Software Name*" value={form.software_name} onChange={handleChange}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" required />
                <input name="license_key" placeholder="License Key" value={form.license_key} onChange={handleChange}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <input name="total_seats" type="number" placeholder="Total Seats" value={form.total_seats} onChange={handleChange}
                  className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <input name="vendor" placeholder="Vendor" value={form.vendor} onChange={handleChange}
                  className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <div>
                  <label className="text-xs text-slate-500">Purchase Date</label>
                  <input name="purchase_date" type="date" value={form.purchase_date} onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="text-xs text-slate-500">Expiry Date</label>
                  <input name="expiry_date" type="date" value={form.expiry_date} onChange={handleChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <input name="cost" type="number" placeholder="Cost" value={form.cost} onChange={handleChange}
                  className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={closeForm} className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 transition">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition">Save License</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {managingLicense && (
        <LicenseManageModal
          license={managingLicense}
          onClose={() => {
            setManagingLicense(null)
            fetchLicenses() // refresh seat counts
          }}
        />
      )}
    </div>
  )
}

export default LicensesPage