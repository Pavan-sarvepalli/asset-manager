import { useState, useEffect } from 'react'

function UsersPage() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ username: '', password: '', role: 'staff' })
  const [error, setError] = useState('')

  const fetchUsers = () => {
    fetch(`${import.meta.env.VITE_API_URL}/api/users`, { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        setUsers(data)
        setLoading(false)
      })
  }

  useEffect(() => {
    fetchUsers()
  }, [])

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value })
  }
  const handleToggleRole = async (u) => {
    const newRole = u.role === 'admin' ? 'staff' : 'admin'
    if (!window.confirm(`Change ${u.username} to ${newRole}?`)) return

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/users/${u.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ role: newRole }),
    })

    if (res.ok) {
      fetchUsers()
    } else {
      const data = await res.json()
      alert(data.error || 'Failed to update user')
    }
  }

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Delete user "${u.username}"? This cannot be undone.`)) return

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/users/${u.id}`, {
      method: 'DELETE',
      credentials: 'include',
    })

    if (res.ok) {
      fetchUsers()
    } else {
      const data = await res.json()
      alert(data.error || 'Failed to delete user')
    }
  }
  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const res = await fetch(`${import.meta.env.VITE_API_URL}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(form),
    })

    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'Failed to create user')
      return
    }

    fetchUsers()
    setShowForm(false)
    setForm({ username: '', password: '', role: 'staff' })
  }

  if (loading) return <p className="text-slate-500 p-6">Loading users...</p>

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-slate-900">Users</h2>
        <button
          onClick={() => setShowForm(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 py-2 rounded-lg transition"
        >
          + Add User
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Username</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase">Role</th>
              <th className="px-5 py-3 text-xs font-semibold text-slate-500 uppercase"></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-slate-100 hover:bg-slate-50 transition">
                <td className="px-5 py-3 font-medium text-slate-800">{u.username}</td>
                <td className="px-5 py-3">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${u.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-600'}`}>
                    {u.role}
                  </span>
                </td>
                <td className="px-5 py-3 text-right space-x-3">
                  <button onClick={() => handleToggleRole(u)} className="text-blue-600 hover:underline text-sm font-medium">
                    Make {u.role === 'admin' ? 'Staff' : 'Admin'}
                  </button>
                  <button onClick={() => handleDeleteUser(u)} className="text-red-500 hover:underline text-sm font-medium">
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-sm">
            <h2 className="text-xl font-bold text-slate-900 mb-6">Add New User</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <input name="username" placeholder="Username" value={form.username} onChange={handleChange}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" required />
              <input name="password" type="password" placeholder="Password" value={form.password} onChange={handleChange}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" required />
              <select name="role" value={form.role} onChange={handleChange}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
              {error && <p className="text-red-600 text-sm">{error}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 transition">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition">Create User</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default UsersPage