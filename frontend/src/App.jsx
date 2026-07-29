import { useState } from 'react'
import AssetsTable from './AssetsTable'
import LicensesPage from './LicensesPage'
import MaintenancePage from './MaintenancePage'
import DashboardPage from './DashboardPage'
import UsersPage from './UsersPage'
console.log('API URL is:', import.meta.env.VITE_API_URL)

function App() {
  const [user, setUser] = useState(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState('dashboard')
  const [statusFilter, setStatusFilter] = useState(null)

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')

    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'Login failed')
        return
      }

      setUser(data)
    } catch (err) {
      setError('Could not connect to server')
    }
  }

  // --- If logged in, show the main dashboard ---
  if (user) {
    return (
      <div className="min-h-screen bg-slate-100 flex">
        {/* Sidebar */}
        <aside className="w-60 bg-slate-900 text-slate-300 flex flex-col">
          <div className="px-6 py-5 text-white font-bold text-lg border-b border-slate-800">
            Asset Manager
          </div>
          <nav className="flex-1 px-3 py-4 space-y-1">
  <a
    onClick={() => setPage('dashboard')}
    className={`block px-3 py-2 rounded-lg font-medium cursor-pointer transition ${
      page === 'dashboard'
        ? 'bg-slate-800 text-white'
        : 'hover:bg-slate-800'
    }`}
  >
    Dashboard
  </a>

  <a
    onClick={() => setPage('assets')}
    className={`block px-3 py-2 rounded-lg font-medium cursor-pointer transition ${
      page === 'assets' ? 'bg-slate-800 text-white' : 'hover:bg-slate-800'
    }`}
  >
    Assets
  </a>

  <a
    onClick={() => setPage('licenses')}
    className={`block px-3 py-2 rounded-lg font-medium cursor-pointer transition ${
      page === 'licenses' ? 'bg-slate-800 text-white' : 'hover:bg-slate-800'
    }`}
  >
    Licenses
  </a>

  <a
    onClick={() => setPage('maintenance')}
    className={`block px-3 py-2 rounded-lg font-medium cursor-pointer transition ${page === 'maintenance' ? 'bg-slate-800 text-white' : 'hover:bg-slate-800'}`}
  >
    Maintenance
  </a>

  {user.role === 'admin' && (
    <a
      onClick={() => setPage('users')}
      className={`block px-3 py-2 rounded-lg font-medium cursor-pointer transition ${page === 'users' ? 'bg-slate-800 text-white' : 'hover:bg-slate-800'}`}
    >
      Users
    </a>
  )}
</nav>
          <div className="px-6 py-4 border-t border-slate-800 text-sm">
            Signed in as <span className="text-white font-medium">{user.username}</span>
            <div className="text-slate-500 text-xs">{user.role}</div>
          </div>
        </aside>

        {/* Main content */}
        <main className="flex-1">
          {page === 'dashboard' && (
  <DashboardPage
    onStatusClick={(status) => {
      setStatusFilter(status)
      setPage('assets')
    }}
  />
)}
{page === 'assets' && <AssetsTable initialFilter={statusFilter} onFilterUsed={() => setStatusFilter(null)} />}
          {page === 'licenses' && <LicensesPage />}
          {page === 'maintenance' && <MaintenancePage />}
          {page === 'users' && user.role === 'admin' && <UsersPage />}
        </main>
      </div>
    )
  }

  // --- Otherwise show the login page ---
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-xl p-10 w-full max-w-sm">
        <h1 className="text-2xl font-bold text-slate-900 mb-1">Asset Manager</h1>
        <p className="text-slate-500 mb-8">Sign in to your organization's dashboard</p>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="admin"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="••••••••"
            />
          </div>

          {error && <p className="text-red-600 text-sm">{error}</p>}

          <button
            type="submit"
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 rounded-lg transition"
          >
            Sign in
          </button>
        </form>
      </div>
    </div>
  )
}

export default App