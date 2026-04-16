import { useEffect, useState, useRef } from "react"
import { useNavigate } from "react-router-dom"
import { MapContainer, TileLayer, GeoJSON } from "react-leaflet"
import Papa from "papaparse"

function AccManage() {
  const [user, setUser] = useState(null)
  const [userTable, setUserTable] = useState([])
  const [areaOptions, setAreaOptions] = useState([])
  const ROLE_OPTIONS = ["admin", "citizen"]
  const [originalUserTable, setOriginalUserTable] = useState([])
  const [searchText, setSearchText] = useState("")

  const [sortConfig, setSortConfig] = useState({
    key: "username",
    direction: "asc"
  })

  const [newUserRow, setNewUserRow] = useState({
    username: "",
    password: "",
    role_name: "",
    area: ""
  })

  const navigate = useNavigate()
  const dashboard = () => navigate("/home")
  const electoralMap = () => navigate("/map")
  const geCreate = () => navigate("/geCreate")
  const viewGE = () => navigate("/viewGE")

  // -------------------------
  // Fetch user data
  // -------------------------
  const getData = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/me", { credentials: "include" })
      if (!res.ok) throw new Error("Not authenticated")
      const data = await res.json()

      // Check if role is admin
      if (data.role !== "admin") {
        throw new Error("Not authenticated")
      }
      setUser(data)
    } catch (err) {
      navigate("/")
    }
  }

  // -------------------------
  // Logout
  // -------------------------
  const logout = async () => {
    await fetch("http://localhost:3001/api/logout", {
      method: "POST",
      credentials: "include"
    })
    console.log("Logged out")
    navigate("/")
  }

  // -------------------------
  // Set up user table
  // -------------------------
  const fetchUserTable = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/users", {
        credentials: "include"
      })
      if (!res.ok) throw new Error("Failed to fetch users")

      const data = await res.json()

      const withPassword = data.map(row => ({
        ...row,
        password: ""
      }))

      setUserTable(withPassword)
      setOriginalUserTable(JSON.parse(JSON.stringify(withPassword))) // deep copy
    } catch (err) {
      console.error("Failed to load user table", err)
    }
  }

  const updateUserCell = (index, field, value) => {
    setUserTable(prev => {
      const updated = [...prev]
      updated[index][field] = value
      return updated
    })
  }

  const updateNewUserCell = (field, value) => {
    setNewUserRow(prev => ({ ...prev, [field]: value }))
  }

  const fetchLatestConstituencies = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/constituencies", {
        credentials: "include"
      })

      if (!res.ok) throw new Error("Failed to fetch constituencies")

      const data = await res.json()

      setAreaOptions(data)
    } catch (err) {
      console.error("Failed to load constituencies", err)
    }
  }

  const isNewUserComplete = () => {
    const { username, password, role_name, area } = newUserRow
    return username.trim() !== "" && password.trim() !== "" && role_name.trim() !== "" && area.trim() !== ""
  }

  const handleNewRowKeyDown = async e => {
    if (e.key !== "Enter") return

    if (!isNewUserComplete()) {
      console.warn("⚠️ Cannot create user — missing fields")
      return
    }

    const { username, password, role_name, area } = newUserRow

    console.log("⏎ Creating user:", {
      username,
      role_name,
      area
    })

    try {
      const res = await fetch("http://localhost:3001/api/userdata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          username,
          password,
          role_name,
          area
        })
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "Failed to create user")
      }

      console.log("🎉 User created successfully")

      await fetchUserTable()

      // Reset top row
      setNewUserRow({
        username: "",
        password: "",
        role_name: "",
        area: ""
      })
    } catch (err) {
      console.error("❌ Failed to create user:", err.message)
    }
  }

  const getChangedUsers = () => {
    return userTable.filter((row, i) => {
      const original = originalUserTable[i]
      if (!original) return false

      return row.password.trim() !== "" || row.role_name !== original.role_name || row.area !== original.area
    })
  }

  const handleUpdateEntries = async () => {
    const changedUsers = getChangedUsers()

    if (changedUsers.length === 0) {
      alert("No changes detected")
      return
    }

    try {
      for (const user of changedUsers) {
        await fetch(`http://localhost:3001/api/userdata/${user.username}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            password: user.password,
            role_name: user.role_name,
            area: user.area
          })
        })
      }

      alert(`Updated ${changedUsers.length} user(s)`)
      await fetchUserTable()
    } catch (err) {
      alert("Update failed")
    }
  }

  // -------------------------
  // Sort Function for Table
  // -------------------------

  const handleSort = key => {
    setSortConfig(prev => {
      if (prev.key === key) {
        return {
          key,
          direction: prev.direction === "asc" ? "desc" : "asc"
        }
      }
      return { key, direction: "asc" }
    })
  }

  // -------------------------
  // Search Function for Table
  // -------------------------
  const filteredAndSortedUsers = [...userTable]
    .filter(row => {
      if (!searchText.trim()) return true

      const q = searchText.toLowerCase()
      return row.username.toLowerCase().includes(q) || row.area.toLowerCase().includes(q)
    })
    .sort((a, b) => {
      const { key, direction } = sortConfig
      if (!key) return 0

      let valA = a[key]
      let valB = b[key]

      if (typeof valA === "string") valA = valA.toLowerCase()
      if (typeof valB === "string") valB = valB.toLowerCase()

      if (valA < valB) return direction === "asc" ? -1 : 1
      if (valA > valB) return direction === "asc" ? 1 : -1
      return 0
    })

  const handleDeleteUser = async username => {
    if (!window.confirm(`Delete user "${username}"?`)) return

    try {
      const res = await fetch(`http://localhost:3001/api/userdata/${username}`, {
        method: "DELETE",
        credentials: "include"
      })

      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || "Failed to delete user")
      }

      await fetchUserTable()
    } catch (err) {
      alert(err.message)
    }
  }

  useEffect(() => {
    getData()
    fetchUserTable()
    fetchLatestConstituencies()
  }, [])

  useEffect(() => {
    console.log("🆕 New User Row Updated:", newUserRow)
  }, [newUserRow])

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {/* Header */}
      <header className="flex items-center justify-between px-8 py-4 bg-gray-800 shadow">
        <div>
          <h1 className="text-2xl font-bold">Polling Dashboard</h1>
          {user && (
            <p className="text-xs text-gray-400">
              Logged in as <span className="font-semibold">{user.role}</span>
            </p>
          )}
        </div>
        <div className="flex gap-4">
          {user?.role === "admin" && (
            <button onClick={geCreate} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
              Create GE
            </button>
          )}
          <button onClick={viewGE} className="px-4 py-2 bg-green-600 hover:bg-blue-700 rounded-lg">
            View GE
          </button>
          <button onClick={dashboard} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg">
            Dashboard
          </button>
          <button onClick={electoralMap} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg">
            Electoral Map
          </button>
          <button onClick={logout} className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg">
            Logout
          </button>
        </div>
      </header>

      <div className="mt-6 bg-gray-800 border border-gray-700 rounded p-4">
        <h3 className="text-lg font-semibold mb-3">User Accounts</h3>

        <div className="mb-3 flex items-center gap-3">
          <input type="text" placeholder="Search by username or constituency..." value={searchText} onChange={e => setSearchText(e.target.value)} className="w-full max-w-sm bg-gray-900 border border-gray-600 rounded px-3 py-2 text-white placeholder-gray-400" />

          <div className="ml-auto">
            <button onClick={handleUpdateEntries} className="px-6 py-3 bg-green-600 hover:bg-green-700 rounded-lg shadow-lg font-semibold">
              Update Entries
            </button>
          </div>
        </div>

        <div className="overflow-x-auto overflow-y-auto max-h-[60vh] border border-gray-700 rounded">
          <table className="min-w-full text-sm border border-gray-700">
            <thead className="bg-gray-700">
              <tr>
                <th className="p-2 border border-gray-600 cursor-pointer select-none" onClick={() => handleSort("username")}>
                  Username {sortConfig.key === "username" && (sortConfig.direction === "asc" ? "▲" : "▼")}
                </th>
                <th className="p-2 border border-gray-600">Password</th>
                <th className="p-2 border border-gray-600 cursor-pointer select-none" onClick={() => handleSort("role_name")}>
                  Role {sortConfig.key === "role_name" && (sortConfig.direction === "asc" ? "▲" : "▼")}
                </th>

                <th className="p-2 border border-gray-600 cursor-pointer select-none" onClick={() => handleSort("area")}>
                  Area {sortConfig.key === "area" && (sortConfig.direction === "asc" ? "▲" : "▼")}
                </th>
                <th className="p-2 border border-gray-600 text-center">Delete</th>
              </tr>
            </thead>

            <tbody>
              {/* 🆕 First empty editable row */}
              <tr className="bg-gray-900">
                <td className="p-2 border border-gray-600">
                  <input value={newUserRow.username} onChange={e => updateNewUserCell("username", e.target.value)} onKeyDown={handleNewRowKeyDown} className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-white" />
                </td>

                <td className="p-2 border border-gray-600">
                  <input type="password" value={newUserRow.password} onChange={e => updateNewUserCell("password", e.target.value)} onKeyDown={handleNewRowKeyDown} className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-white" />
                </td>

                <td className="p-2 border border-gray-600">
                  <select value={newUserRow.role_name} onChange={e => updateNewUserCell("role_name", e.target.value)} onKeyDown={handleNewRowKeyDown} className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-white">
                    <option value="">Select role</option>
                    {ROLE_OPTIONS.map(r => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </td>

                <td className="p-2 border border-gray-600">
                  <select name="area" value={newUserRow.area} onChange={e => updateNewUserCell("area", e.target.value)} onKeyDown={handleNewRowKeyDown} className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-white">
                    <option value="">Select constituency</option>
                    {areaOptions.map(area => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>

              {/* Existing users */}
              {filteredAndSortedUsers.map(row => {
                const originalIndex = userTable.findIndex(u => u.username === row.username)
                return (
                  <tr key={row.username} className="hover:bg-gray-700">
                    {/* Username — NOT editable */}
                    <td className="p-2 border border-gray-600 text-center">{row.username}</td>

                    {/* Password */}
                    <td className="p-2 border border-gray-600">
                      <input type="password" value={row.password} onChange={e => updateUserCell(originalIndex, "password", e.target.value)} placeholder="********" className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-white" />
                    </td>

                    {/* Role */}
                    <td className="p-2 border border-gray-600">
                      <select
                        value={row.role_name}
                        disabled={row.username === user?.username}
                        onChange={e => {
                          const originalIndex = userTable.findIndex(u => u.username === row.username)
                          updateUserCell(originalIndex, "role_name", e.target.value)
                        }}
                        className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-white"
                      >
                        {ROLE_OPTIONS.map(r => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Area */}
                    <td className="p-2 border border-gray-600">
                      <select value={row.area} onChange={e => updateUserCell(originalIndex, "area", e.target.value)} className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-white">
                        {areaOptions.map(area => (
                          <option key={area} value={area}>
                            {area}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="p-2 border border-gray-600 text-center">
                      <button onClick={() => handleDeleteUser(row.username)} disabled={row.username === user?.username} className="px-2 py-1 bg-red-600 hover:bg-red-700 rounded text-sm disabled:bg-gray-600">
                        X
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

export default AccManage
