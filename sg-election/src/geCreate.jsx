import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"

function GeCreate() {
  const [user, setUser] = useState(null)
  const [year, setYear] = useState("")
  const [pollStart, setPollStart] = useState("")
  const [pollEnd, setPollEnd] = useState("")
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState("")
  const [areaOptions, setAreaOptions] = useState([])
  const [selectedConstituency, setSelectedConstituency] = useState("")
  const [constituencies, setConstituencies] = useState([])
  const [parties, setParties] = useState([])
  const [selectedParty, setSelectedParty] = useState({})
  const [partyMembers, setPartyMembers] = useState({})
  const [openPartyMembers, setOpenPartyMembers] = useState({})
  const [collapsedConstituencies, setCollapsedConstituencies] = useState({})
  const [showPreview, setShowPreview] = useState(false)
  const [activeModal, setActiveModal] = useState(null)
  const [formData, setFormData] = useState({})
  const [modalMessage, setModalMessage] = useState("")
  const [allMembers, setAllMembers] = useState({})
  const [showConList, setShowConList] = useState(false)
  const [showPartyList, setShowPartyList] = useState(false)
  const [conSearch, setConSearch] = useState("")
  const [partySearch, setPartySearch] = useState("")
  const [showMemberList, setShowMemberList] = useState(false)
  const [openMemberParty, setOpenMemberParty] = useState(null)
  const [memberSearch, setMemberSearch] = useState("")

  const navigate = useNavigate()
  const dashboard = () => navigate("/home")
  const electoralMap = () => navigate("/map")
  const accManage = () => navigate("/accManage")
  const viewGE = () => navigate("/viewGE")

  // -------------------------
  // Fetch user data
  // -------------------------
  const getData = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/me", { credentials: "include" })
      if (!res.ok) throw new Error("Not authenticated")
      const data = await res.json()
      if (data.role !== "admin") throw new Error("Not authenticated")
      setUser(data)
    } catch {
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
    navigate("/")
  }

  // -------------------------
  // Set up
  // -------------------------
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
  //Post
  const fetchAllMembers = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/party-members", {
        credentials: "include"
      })

      if (!res.ok) throw new Error("Failed to fetch party members")

      const data = await res.json()
      setAllMembers(data)
    } catch (err) {
      console.error("Failed to load party members", err)
    }
  }

  const fetchParties = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/parties", {
        credentials: "include"
      })
      if (!res.ok) throw new Error("Failed to fetch parties")
      const data = await res.json()
      setParties(data)
    } catch (err) {
      console.error(err)
    }
  }

  const createDataset = async () => {
    if (!year || !pollStart || !pollEnd) {
      setMessage("All fields are required")
      return
    }
    if (constituencies.length === 0) {
      setMessage("Please add at least one constituency")
      return
    }
    if (constituencies.some(c => c.parties.length === 0)) {
      setMessage("Each constituency must have at least one party")
      return
    }

    setLoading(true)
    setMessage("")

    try {
      const res = await fetch("http://localhost:3001/api/ge-dataset", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year,
          poll_start: pollStart,
          poll_end: pollEnd,
          constituencies
        })
      })
      if (!res.ok) throw new Error("Failed to create dataset")

      setMessage("GE dataset created successfully")

      // ✅ CLOSE PREVIEW MODAL
      setShowPreview(false)

      setYear("")
      setPollStart("")
      setPollEnd("")
      setConstituencies([])
    } catch {
      setMessage("Error creating dataset")
    } finally {
      setLoading(false)
    }
  }

  const getNearestHour = () => {
    const now = new Date()
    now.setMinutes(0, 0, 0)

    // if current minutes > 0, round up
    if (new Date().getMinutes() > 0) {
      now.setHours(now.getHours() + 1)
    }

    return now
  }

  const formatForDateTimeLocal = date => {
    return date.toISOString().slice(0, 16)
  }

  const addConstituency = () => {
    if (!selectedConstituency) return
    if (constituencies.some(c => c.name === selectedConstituency)) return

    setConstituencies(prev => [...prev, { name: selectedConstituency, parties: [] }])

    setSelectedConstituency("")
  }

  const addPartyToConstituency = constituencyName => {
    const partyId = selectedParty[constituencyName]
    if (!partyId) return

    const party = parties.find(p => p.id === Number(partyId))
    if (!party) return

    setConstituencies(prev =>
      prev.map(c => {
        if (c.name !== constituencyName) return c

        if (c.parties.some(p => p.id === party.id)) return c

        return {
          ...c,
          parties: [
            ...c.parties,
            {
              id: party.id,
              p_name: party.p_name,
              p_initials: party.p_initials,
              members: []
            }
          ]
        }
      })
    )
  }

  const fetchPartyMembers = async parInt => {
    if (partyMembers[parInt]) return

    try {
      const res = await fetch(`http://localhost:3001/api/party-members/${parInt}`, { credentials: "include" })
      if (!res.ok) throw new Error("Failed to fetch party members")

      const data = await res.json()
      setPartyMembers(prev => ({ ...prev, [parInt]: data }))
    } catch (err) {
      console.error(err)
    }
  }

  const togglePartyMember = (constituencyName, partyId, memberId) => {
    setConstituencies(prev =>
      prev.map(c => {
        if (c.name !== constituencyName) return c

        return {
          ...c,
          parties: c.parties.map(p => {
            if (p.id !== partyId) return p

            const exists = p.members.includes(memberId)
            return {
              ...p,
              members: exists ? p.members.filter(id => id !== memberId) : [...p.members, memberId]
            }
          })
        }
      })
    )
  }

  const togglePartyMembersUI = async (constituencyName, party) => {
    const key = `${constituencyName}-${party.id}`

    setOpenPartyMembers(prev => {
      const willOpen = !prev[key]

      if (willOpen && !partyMembers[party.p_initials]) {
        fetchPartyMembers(party.p_initials)
      }

      return {
        ...prev,
        [key]: willOpen
      }
    })
  }

  const confirmPartyMembers = (constituencyName, partyId) => {
    setMessage("Party members added successfully")

    // Optional: auto close after confirm
    const key = `${constituencyName}-${partyId}`
    setOpenPartyMembers(prev => ({
      ...prev,
      [key]: false
    }))
  }

  const toggleConstituency = name => {
    setCollapsedConstituencies(prev => ({
      ...prev,
      [name]: !prev[name]
    }))
  }

  const removeConstituency = name => {
    setConstituencies(prev => prev.filter(c => c.name !== name))
  }

  const removeParty = (constituencyName, partyId) => {
    setConstituencies(prev =>
      prev.map(c =>
        c.name === constituencyName
          ? {
              ...c,
              parties: c.parties.filter(p => p.id !== partyId)
            }
          : c
      )
    )

    // cleanup party member UI + selections
    setOpenPartyMembers(prev => {
      const updated = { ...prev }
      Object.keys(updated).forEach(key => {
        if (key.startsWith(`${constituencyName}-`)) {
          delete updated[key]
        }
      })
      return updated
    })

    setSelectedPartyMembers(prev => {
      const updated = { ...prev }
      Object.keys(updated).forEach(key => {
        if (key.includes(`-${partyId}`)) {
          delete updated[key]
        }
      })
      return updated
    })
  }

  const validateDataset = () => {
    if (!year || !pollStart || !pollEnd) {
      return "Year, polling start and end are required"
    }

    if (constituencies.length === 0) {
      return "At least one constituency is required"
    }

    for (const c of constituencies) {
      if (!c.parties || c.parties.length === 0) {
        return `Constituency "${c.name}" must have at least one party`
      }

      for (const p of c.parties) {
        if (!p.members || p.members.length === 0) {
          return `Party "${p.p_initials}" in ${c.name} must have at least one member`
        }
      }
    }

    return null
  }

  const handleCreateDataset = () => {
    const error = validateDataset()
    if (error) {
      setMessage(error)
      return
    }

    setShowPreview(true)
  }

  const handleModalSubmit = async () => {
    try {
      let endpoint = ""

      if (activeModal === "constituency") endpoint = "/api/constituencies"
      if (activeModal === "party") endpoint = "/api/parties"
      if (activeModal === "member") endpoint = "/api/party-members"

      const res = await fetch(`http://localhost:3001${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData)
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error)

      setActiveModal(null)
      setFormData({})
      setModalMessage("")
      fetchLatestConstituencies()
      fetchParties()
      fetchAllMembers()
    } catch (err) {
      setModalMessage(err.message || "Failed to save")
    }
  }

  const handleDeleteParty = async p_name => {
    if (!confirm(`Delete party "${p_name}"?`)) return

    const res = await fetch("http://localhost:3001/api/parties", {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_name })
    })

    const data = await res.json()

    if (!res.ok) {
      alert(data.error)
      return
    }

    fetchParties()
  }

  const handleDeleteConstituency = async constituency => {
    if (!confirm(`Delete constituency "${constituency}"?`)) return

    const res = await fetch("http://localhost:3001/api/constituencies", {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ constituency })
    })

    const data = await res.json()

    if (!res.ok) {
      alert(data.error)
      return
    }

    fetchLatestConstituencies()
  }

  const handleDeleteMember = async id => {
    if (!confirm("Delete this member?")) return

    try {
      const res = await fetch(`http://localhost:3001/api/party-member/${id}`, {
        method: "DELETE",
        credentials: "include"
      })

      if (!res.ok) throw new Error("Failed to delete member")

      fetchAllMembers() // refresh list
    } catch (err) {
      alert("Failed to delete member")
    }
  }

  // -------------------------
  // Validation side effect
  // -------------------------
  useEffect(() => {
    if (constituencies.some(c => c.parties.length === 0)) {
      setMessage("Each constituency must have at least one party")
    } else {
      setMessage("")
    }
  }, [constituencies])

  useEffect(() => {
    getData()
    fetchLatestConstituencies()
    fetchParties()
    fetchAllMembers()

    const start = getNearestHour()
    const end = new Date(start)
    end.setDate(end.getDate() + 1)

    setYear(new Date().getFullYear())
    setPollStart(formatForDateTimeLocal(start))
    setPollEnd(formatForDateTimeLocal(end))
  }, [])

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
            <button onClick={viewGE} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
              View GE
            </button>
          )}
          {user?.role === "admin" && (
            <button onClick={accManage} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
              Account Management
            </button>
          )}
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

      {activeModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-gray-900 w-full max-w-md rounded-xl p-6 shadow-xl max-h-[80vh] overflow-y-auto">
            <h3 className="text-lg font-bold mb-4">
              {activeModal === "constituency" && "Manage Constituencies"}
              {activeModal === "party" && "Manage Parties"}
              {activeModal === "member" && "Manage Party Members"}
            </h3>

            {/* FORMS */}
            {activeModal === "constituency" && (
              <>
                <input type="text" placeholder="New constituency name" className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded" onChange={e => setFormData({ constituency: e.target.value })} />

                <button onClick={handleModalSubmit} className="mt-3 w-full px-4 py-2 bg-green-600 hover:bg-green-700 rounded">
                  Add Constituency
                </button>

                {/* Expand Toggle */}
                <button onClick={() => setShowConList(!showConList)} className="mt-6 w-full text-left px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded">
                  {showConList ? "Hide Constituencies ▲" : "Show Constituencies ▼"}
                </button>

                {showConList && (
                  <div className="mt-3">
                    {/* Search */}
                    <input type="text" placeholder="Search constituency..." value={conSearch} onChange={e => setConSearch(e.target.value)} className="w-full mb-3 px-3 py-2 bg-gray-800 border border-gray-700 rounded" />

                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {areaOptions
                        .filter(name => name.toLowerCase().includes(conSearch.toLowerCase()))
                        .map(name => (
                          <div key={name} className="flex justify-between items-center bg-gray-800 px-3 py-2 rounded">
                            <span>{name}</span>
                            <button onClick={() => handleDeleteConstituency(name)} className="text-red-400 hover:text-red-300 font-bold">
                              ✕
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {activeModal === "party" && (
              <>
                <div className="space-y-3">
                  <input placeholder="Party name" className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded" onChange={e => setFormData(p => ({ ...p, p_name: e.target.value }))} />
                  <input placeholder="Party initials (e.g. PAP)" className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded" onChange={e => setFormData(p => ({ ...p, p_initials: e.target.value }))} />
                </div>

                <button onClick={handleModalSubmit} className="mt-3 w-full px-4 py-2 bg-green-600 hover:bg-green-700 rounded">
                  Add Party
                </button>

                {/* Expand Toggle */}
                <button onClick={() => setShowPartyList(!showPartyList)} className="mt-6 w-full text-left px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded">
                  {showPartyList ? "Hide Parties ▲" : "Show Parties ▼"}
                </button>

                {showPartyList && (
                  <div className="mt-3">
                    {/* Search */}
                    <input type="text" placeholder="Search party..." value={partySearch} onChange={e => setPartySearch(e.target.value)} className="w-full mb-3 px-3 py-2 bg-gray-800 border border-gray-700 rounded" />

                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {parties
                        .filter(p => p.p_name.toLowerCase().includes(partySearch.toLowerCase()))
                        .map(p => (
                          <div key={p.id} className="flex justify-between items-center bg-gray-800 px-3 py-2 rounded">
                            <span>
                              {p.p_name} ({p.p_initials})
                            </span>
                            <button onClick={() => handleDeleteParty(p.p_name)} className="text-red-400 hover:text-red-300 font-bold">
                              ✕
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {activeModal === "member" && (
              <>
                {/* Add Member Form */}
                <div className="space-y-3">
                  <input placeholder="Member name" className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded" onChange={e => setFormData(p => ({ ...p, pm_name: e.target.value }))} />
                  <input placeholder="Party initials (e.g. WP)" className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded" onChange={e => setFormData(p => ({ ...p, par_int: e.target.value }))} />
                </div>

                <button onClick={handleModalSubmit} className="mt-3 w-full px-4 py-2 bg-green-600 hover:bg-green-700 rounded">
                  Add Member
                </button>

                {/* Toggle Button */}
                <button onClick={() => setShowMemberList(!showMemberList)} className="mt-6 w-full text-left px-3 py-2 bg-gray-700 hover:bg-gray-600 rounded">
                  {showMemberList ? "Hide Party Members ▲" : "Show Party Members ▼"}
                </button>

                {/* Search + Party Dropdown */}
                {showMemberList && (
                  <div className="mt-4 space-y-3">
                    {/* Search Input */}
                    <input type="text" placeholder="Search member name..." value={memberSearch} onChange={e => setMemberSearch(e.target.value)} className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded" />

                    {/* Party List */}
                    {Object.keys(allMembers).map(party => (
                      <div key={party} className="bg-gray-900 border border-gray-700 rounded">
                        {/* Party Header */}
                        <div onClick={() => setOpenMemberParty(openMemberParty === party ? null : party)} className="cursor-pointer px-4 py-2 font-bold flex justify-between items-center bg-gray-800 hover:bg-gray-700 rounded-t">
                          <span>{party}</span>
                          <span>{openMemberParty === party ? "−" : "+"}</span>
                        </div>

                        {/* Members */}
                        {openMemberParty === party && (
                          <div className="p-3 space-y-2 max-h-60 overflow-y-auto">
                            {allMembers[party]
                              .filter(m => m.name.toLowerCase().includes(memberSearch.toLowerCase()))
                              .map(m => (
                                <div key={m.id} className="flex justify-between items-center bg-gray-800 px-3 py-2 rounded">
                                  <span>{m.name}</span>
                                  <button onClick={() => handleDeleteMember(m.id)} className="text-red-400 hover:text-red-300 font-bold">
                                    ✕
                                  </button>
                                </div>
                              ))}

                            {/* No results message */}
                            {allMembers[party].filter(m => m.name.toLowerCase().includes(memberSearch.toLowerCase())).length === 0 && <p className="text-gray-400 text-sm">No matching members</p>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {modalMessage && <p className="text-sm text-red-400 mt-3">{modalMessage}</p>}

            {/* ACTIONS */}
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setActiveModal(null)
                  setFormData({})
                  setModalMessage("")
                }}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded"
              >
                Cancel
              </button>

              <button onClick={handleModalSubmit} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded">
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-xl mx-auto mt-10 bg-gray-800 p-6 rounded-xl shadow">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Create GE Dataset</h2>

          <div className="flex gap-2">
            <button onClick={() => setActiveModal("constituency")} className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 rounded text-sm">
              Manage Constituency
            </button>

            <button onClick={() => setActiveModal("party")} className="px-3 py-1 bg-purple-600 hover:bg-purple-700 rounded text-sm">
              Manage Party
            </button>

            <button onClick={() => setActiveModal("member")} className="px-3 py-1 bg-teal-600 hover:bg-teal-700 rounded text-sm">
              Manage Party Member
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {/* Year */}
          <div>
            <label className="block text-sm text-gray-300 mb-1">Election Year</label>
            <input type="number" min="1900" max="2100" value={year} onChange={e => setYear(e.target.value)} className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded" placeholder="e.g. 2025" />
          </div>

          {/* Poll start */}
          <div>
            <label className="block text-sm text-gray-300 mb-1">Polling Start</label>
            <input
              type="datetime-local"
              value={pollStart}
              onChange={e => {
                const newStart = new Date(e.target.value)
                setPollStart(e.target.value)

                const newEnd = new Date(newStart)
                newEnd.setDate(newEnd.getDate() + 1)
                setPollEnd(formatForDateTimeLocal(newEnd))
              }}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded"
            />
          </div>

          {/* Poll end */}
          <div>
            <label className="block text-sm text-gray-300 mb-1">Polling End</label>
            <input type="datetime-local" value={pollEnd} onChange={e => setPollEnd(e.target.value)} className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded" />
          </div>

          {/* Constituency selector */}
          <div>
            <label className="block text-sm text-gray-300 mb-1">Select Constituency</label>
            <div className="flex gap-2">
              <select value={selectedConstituency} onChange={e => setSelectedConstituency(e.target.value)} className="flex-1 px-3 py-2 bg-gray-900 border border-gray-700 rounded">
                <option value="">-- Select constituency --</option>
                {areaOptions.map(area => (
                  <option key={area} value={area}>
                    {area}
                  </option>
                ))}
              </select>

              <button onClick={addConstituency} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded">
                Add
              </button>
            </div>
          </div>

          {constituencies.length > 0 && (
            <div className="mt-6 space-y-6">
              {constituencies.map(c => {
                const isCollapsed = collapsedConstituencies[c.name]

                return (
                  <div key={c.name} className="bg-gray-900 p-4 rounded-lg border border-gray-700">
                    {/* ================= HEADER ================= */}
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-lg">{c.name}</h3>

                      <button onClick={() => toggleConstituency(c.name)} className="text-xl font-bold text-gray-300 hover:text-white" title="Collapse constituency">
                        {isCollapsed ? "+" : "−"}
                      </button>

                      <button onClick={() => removeConstituency(c.name)} className="text-red-400 hover:text-red-600 font-bold">
                        ×
                      </button>
                    </div>

                    {/* ============ COLLAPSIBLE CONTENT ============ */}
                    {!isCollapsed && (
                      <>
                        {/* ===== ADD PARTY CONTROLS ===== */}
                        <div className="flex gap-2 mb-4">
                          <select
                            className="flex-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded"
                            value={selectedParty[c.name] || ""}
                            onChange={e =>
                              setSelectedParty(prev => ({
                                ...prev,
                                [c.name]: e.target.value
                              }))
                            }
                          >
                            <option value="">-- Select Party --</option>
                            {parties.map(p => (
                              <option key={p.id} value={p.id}>
                                {p.p_name} ({p.p_initials})
                              </option>
                            ))}
                          </select>

                          <button onClick={() => addPartyToConstituency(c.name)} className="px-3 py-2 bg-green-600 hover:bg-green-700 rounded">
                            Add
                          </button>
                        </div>

                        {/* ===== PARTY LIST ===== */}
                        <div className="space-y-3">
                          {c.parties.map(p => {
                            const key = `${c.name}-${p.id}`
                            const isOpen = openPartyMembers[key]

                            return (
                              <div key={p.id} className="bg-gray-800 p-3 rounded">
                                {/* Party header */}
                                <div className="flex justify-between items-center mb-2">
                                  <span className="font-medium">
                                    {p.p_name} ({p.p_initials})
                                  </span>

                                  <div className="flex items-center gap-3">
                                    <button onClick={() => togglePartyMembersUI(c.name, p)} className="text-sm text-blue-400 hover:underline">
                                      {isOpen ? "Hide Members" : "Load Party Members"}
                                    </button>

                                    <button onClick={() => removeParty(c.name, p.id)} className="text-red-400 hover:text-red-300 font-bold" title="Remove party">
                                      ✕
                                    </button>
                                  </div>
                                </div>

                                {/* Members checklist */}
                                {isOpen && partyMembers[p.p_initials] && (
                                  <>
                                    <div className="grid grid-cols-2 gap-2 mb-3">
                                      {partyMembers[p.p_initials].map(m => (
                                        <label key={m.id} className="flex items-center gap-2 text-sm">
                                          <input type="checkbox" checked={p.members.includes(m.id)} onChange={() => togglePartyMember(c.name, p.id, m.id)} />
                                          {m.pm_name}
                                        </label>
                                      ))}
                                    </div>

                                    <button onClick={() => confirmPartyMembers(c.name, p.id)} className="px-3 py-1 bg-green-600 hover:bg-green-700 rounded text-sm">
                                      Add Members
                                    </button>
                                  </>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          <button onClick={handleCreateDataset} className="w-full mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg">
            Create Dataset
          </button>

          {message && <p className="text-sm text-green-400 mt-2">{message}</p>}

          {showPreview && (
            <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
              <div className="bg-gray-900 w-full max-w-2xl rounded-xl p-6 shadow-xl max-h-[80vh] overflow-y-auto">
                <h2 className="text-xl font-bold mb-4">Dataset Preview</h2>

                <div className="text-sm text-gray-300 mb-4">
                  <div>
                    📅 <b>Year:</b> {year}
                  </div>
                  <div>
                    🕒 <b>Polling:</b> {pollStart} → {pollEnd}
                  </div>
                </div>

                {constituencies.map(c => (
                  <div key={c.name} className="mb-4 border border-gray-700 rounded p-3">
                    <h3 className="font-semibold mb-2">{c.name}</h3>

                    {c.parties.map(p => (
                      <div key={p.id} className="ml-4 mb-2">
                        <div className="font-medium">
                          {p.p_name} ({p.p_initials})
                        </div>

                        <ul className="ml-4 list-disc text-sm text-gray-400">
                          {p.members.map(memberId => {
                            const member = partyMembers[p.p_initials]?.find(m => m.id === memberId)
                            return <li key={memberId}>{member?.pm_name || memberId}</li>
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                ))}

                <div className="flex justify-end gap-3 mt-6">
                  <button onClick={() => setShowPreview(false)} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded">
                    Cancel
                  </button>

                  <button onClick={createDataset} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded">
                    Publish Dataset
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default GeCreate
