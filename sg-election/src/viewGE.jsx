import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"

function ViewGE() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [elections, setElections] = useState([])
  const [collapsed, setCollapsed] = useState({})
  const [myVotes, setMyVotes] = useState([])
  const [citizensByElection, setCitizensByElection] = useState({})
  const [sortConfig, setSortConfig] = useState({})
  const [editingElection, setEditingElection] = useState(null)
  const [newPollStart, setNewPollStart] = useState("")
  const [newPollEnd, setNewPollEnd] = useState("")

  const navigate = useNavigate()
  const dashboard = () => navigate("/home")
  const geCreate = () => navigate("/geCreate")
  const accManage = () => navigate("/accManage")
  const votePage = () => navigate("/vote")
  const electoralMap = () => navigate("/map")

  // -------------------------
  // Fetch user data
  // -------------------------
  const getData = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/me", {
        credentials: "include"
      })

      if (!res.ok) throw new Error("Not authenticated")

      const data = await res.json()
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
    navigate("/")
  }

  const getElections = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/elections")
      const data = await res.json()
      setElections(data)

      const initialCollapsed = {}
      data.forEach(e => {
        initialCollapsed[e.id] = true // collapsed by default
      })
      setCollapsed(initialCollapsed)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const getElectionStatus = (pollStart, pollEnd) => {
    const now = new Date()
    const start = new Date(pollStart)
    const end = new Date(pollEnd)

    if (now < start) return "upcoming"
    if (now > end) return "closed"
    return "open"
  }

  const formatDateTime = dt => new Date(dt).toLocaleString()
  //Citizem

  const fetchMyVotes = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/my-votes", {
        credentials: "include"
      })
      const data = await res.json()
      setMyVotes(data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const fetchElectionCitizens = async electionId => {
    try {
      const res = await fetch(`http://localhost:3001/api/election/${electionId}/citizens`, { credentials: "include" })

      const data = await res.json()

      setCitizensByElection(prev => ({
        ...prev,
        [electionId]: data
      }))
    } catch (err) {
      console.error("Failed to fetch election citizens", err)
    }
  }

  const toggleElection = id => {
    setCollapsed(prev => {
      const next = !prev[id]

      if (prev[id] === true && !citizensByElection[id]) {
        fetchElectionCitizens(id)
      }

      return {
        ...prev,
        [id]: next
      }
    })
  }

  const getSortedCitizens = electionId => {
    const citizens = citizensByElection[electionId] || []
    const config = sortConfig[electionId]

    if (!config?.key) return citizens

    return [...citizens].sort((a, b) => {
      let valueA = a[config.key]
      let valueB = b[config.key]

      if (typeof valueA === "string") valueA = valueA.toLowerCase()
      if (typeof valueB === "string") valueB = valueB.toLowerCase()

      if (valueA < valueB) return config.direction === "asc" ? -1 : 1
      if (valueA > valueB) return config.direction === "asc" ? 1 : -1

      return 0
    })
  }

  const handleSort = (electionId, key) => {
    setSortConfig(prev => {
      const current = prev[electionId]

      if (current?.key === key) {
        return {
          ...prev,
          [electionId]: {
            key,
            direction: current.direction === "asc" ? "desc" : "asc"
          }
        }
      }

      return {
        ...prev,
        [electionId]: {
          key,
          direction: "asc"
        }
      }
    })
  }

  const editElection = async election => {
    const newStart = prompt("Enter new poll start (YYYY-MM-DD HH:MM:SS)", election.poll_start)
    if (!newStart) return

    const newEnd = prompt("Enter new poll end (YYYY-MM-DD HH:MM:SS)", election.poll_end)
    if (!newEnd) return

    try {
      const res = await fetch(`http://localhost:3001/api/elections/${election.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          poll_start: newStart,
          poll_end: newEnd
        })
      })

      const data = await res.json()

      if (!res.ok) {
        alert(data.error)
        return
      }

      alert("Election updated")
      getElections()
    } catch (err) {
      console.error(err)
    }
  }

  const openEditModal = election => {
    setEditingElection(election)

    // Convert to datetime-local format
    const formatForInput = dt => {
      const date = new Date(dt)
      return date.toISOString().slice(0, 16)
    }

    setNewPollStart(formatForInput(election.poll_start))
    setNewPollEnd(formatForInput(election.poll_end))
  }

  const submitEdit = async () => {
    try {
      const res = await fetch(`http://localhost:3001/api/elections/${editingElection.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          poll_start: newPollStart,
          poll_end: newPollEnd
        })
      })

      const data = await res.json()

      if (!res.ok) {
        alert(data.error)
        return
      }

      alert("Election updated successfully")
      setEditingElection(null)
      getElections()
    } catch (err) {
      console.error(err)
    }
  }

  const deleteElection = async id => {
    if (!confirm("Are you sure you want to delete this election?")) return

    try {
      const res = await fetch(`http://localhost:3001/api/elections/${id}`, {
        method: "DELETE",
        credentials: "include"
      })

      const data = await res.json()

      if (!res.ok) {
        alert(data.error)
        return
      }

      alert("Election deleted")
      getElections()
    } catch (err) {
      console.error(err)
    }
  }

  useEffect(() => {
    const init = async () => {
      await getData()
    }
    init()
  }, [])

  useEffect(() => {
    if (!user) return

    if (user.role === "admin") {
      getElections()
    } else {
      fetchMyVotes()
    }
  }, [user])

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

          {user?.role === "admin" && (
            <button onClick={accManage} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
              Account Management
            </button>
          )}

          {user?.role === "citizen" && (
            <button onClick={votePage} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
              Voting Site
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

      {/* Content */}
      <div className="max-w-3xl mx-auto mt-10 bg-gray-800 p-6 rounded-xl shadow">
        <h2 className="text-xl font-bold mb-6 text-center">General Elections</h2>

        {/* ================= ADMIN VIEW ================= */}
        {user?.role === "admin" && (
          <div className="p-8">
            {loading && <p>Loading elections...</p>}

            {!loading && elections.length === 0 && <p className="text-gray-400">No elections found.</p>}

            {!loading &&
              elections.map(election => {
                const status = getElectionStatus(election.poll_start, election.poll_end)

                const isCollapsed = collapsed[election.id]

                return (
                  <div key={election.id} className="mb-12 border border-gray-700 rounded-xl overflow-hidden">
                    {/* HEADER */}
                    <div className="flex items-center justify-between bg-gray-800 px-6 py-4">
                      <div>
                        <h2 className="text-2xl font-bold">General Election {election.year}</h2>

                        <p className="text-sm text-gray-400">
                          🕒 {formatDateTime(election.poll_start)} → {formatDateTime(election.poll_end)}
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        {status === "upcoming" && <span className="px-3 py-1 text-sm rounded bg-yellow-600">Upcoming</span>}
                        {status === "open" && <span className="px-3 py-1 text-sm rounded bg-green-600">Open</span>}
                        {status === "closed" && <span className="px-3 py-1 text-sm rounded bg-red-600">Closed</span>}

                        <div className="flex items-center gap-3">
                          {getElectionStatus(election.poll_start, election.poll_end) === "upcoming" && (
                            <button onClick={() => openEditModal(election)} className="px-3 py-1 text-sm bg-yellow-600 hover:bg-yellow-700 rounded">
                              Edit
                            </button>
                          )}

                          <button onClick={() => deleteElection(election.id)} className="px-3 py-1 text-sm bg-red-600 hover:bg-red-700 rounded">
                            Delete
                          </button>

                          <button onClick={() => toggleElection(election.id)} className="text-xl font-bold text-gray-300 hover:text-white">
                            {isCollapsed ? "+" : "−"}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* BODY */}
                    {!isCollapsed && (
                      <div className="p-6 bg-gray-900">
                        {election.constituencies.map(con => {
                          const totalVotes = con.parties?.reduce((sum, p) => sum + p.votes, 0) || 0

                          const winningParty = con.parties && con.parties.length > 0 ? con.parties.reduce((prev, current) => (current.votes > prev.votes ? current : prev)) : null

                          const winPercentage = totalVotes > 0 && winningParty ? ((winningParty.votes / totalVotes) * 100).toFixed(2) : 0

                          return (
                            <div key={con.id} className="mb-8 bg-gray-800 p-6 rounded-xl">
                              <h3 className="text-xl font-semibold mb-4">{con.name}</h3>

                              {status === "closed" && totalVotes > 0 && winningParty && (
                                <div className="mb-4 p-4 bg-green-900 border border-green-600 rounded-lg">
                                  <p className="text-green-300 font-semibold">
                                    🏆 Winner: {winningParty.name} ({winningParty.initials})
                                  </p>
                                  <p className="text-green-400 text-sm">Winning Share: {winPercentage}%</p>
                                </div>
                              )}

                              {con.parties.map(party => (
                                <div key={party.id} className={`mb-4 p-4 rounded-lg ${status === "closed" && winningParty && party.id === winningParty.id ? "bg-green-700 border border-green-400" : "bg-gray-700"}`}>
                                  <div className="flex justify-between">
                                    <span className="font-bold">
                                      {party.name} ({party.initials})
                                    </span>
                                    <span className="text-green-400 font-semibold">{party.votes} votes</span>
                                  </div>

                                  <ul className="mt-2 text-sm text-gray-300">
                                    {party.members.map(member => (
                                      <li key={member.id}>• {member.name}</li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          )
                        })}
                        <div className="mt-10">
                          <h3 className="text-xl font-semibold mb-4">Eligible Citizens</h3>

                          {!citizensByElection[election.id] && <p className="text-gray-400">Loading citizens...</p>}

                          {citizensByElection[election.id]?.length === 0 && <p className="text-gray-400">No eligible citizens found.</p>}

                          {citizensByElection[election.id]?.length > 0 && (
                            <div className="overflow-x-auto">
                              <table className="min-w-full bg-gray-800 rounded-lg overflow-hidden">
                                <thead className="bg-gray-700">
                                  <tr>
                                    <th className="px-4 py-2 text-left cursor-pointer" onClick={() => handleSort(election.id, "username")}>
                                      Username {sortConfig[election.id]?.key === "username" && (sortConfig[election.id].direction === "asc" ? "▲" : "▼")}
                                    </th>

                                    <th className="px-4 py-2 text-left cursor-pointer" onClick={() => handleSort(election.id, "constituency")}>
                                      Constituency {sortConfig[election.id]?.key === "constituency" && (sortConfig[election.id].direction === "asc" ? "▲" : "▼")}
                                    </th>

                                    <th className="px-4 py-2 text-left cursor-pointer" onClick={() => handleSort(election.id, "hasVoted")}>
                                      Voted? {sortConfig[election.id]?.key === "hasVoted" && (sortConfig[election.id].direction === "asc" ? "▲" : "▼")}
                                    </th>
                                  </tr>
                                </thead>

                                <tbody>
                                  {getSortedCitizens(election.id).map(citizen => (
                                    <tr key={citizen.username} className="border-t border-gray-700">
                                      <td className="px-4 py-2">{citizen.username}</td>
                                      <td className="px-4 py-2">{citizen.constituency}</td>
                                      <td className="px-4 py-2">{citizen.hasVoted ? <span className="text-green-400 font-semibold">Yes</span> : <span className="text-red-400 font-semibold">No</span>}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
          </div>
        )}

        {/* ================= CITIZEN VIEW ================= */}
        {user?.role === "citizen" && (
          <div className="p-8">
            {loading && <p>Loading your votes...</p>}

            {!loading && myVotes.length === 0 && <p className="text-gray-400 text-center">You have not voted in any elections yet.</p>}

            {myVotes.map(vote => {
              const status = getElectionStatus(vote.poll_start, vote.poll_end)

              const totalVotes = vote.results?.reduce((sum, p) => sum + p.votes, 0) || 0

              const winningParty = vote.results && vote.results.length > 0 ? vote.results.reduce((prev, current) => (current.votes > prev.votes ? current : prev)) : null

              const winPercentage = totalVotes > 0 && winningParty ? ((winningParty.votes / totalVotes) * 100).toFixed(2) : 0
              console.log(vote.poll_start, vote.poll_end)
              console.log(status)
              return (
                <div key={vote.geId} className="mb-10 border border-gray-700 rounded-xl overflow-hidden">
                  <div className="bg-gray-800 px-6 py-4">
                    <h2 className="text-2xl font-bold">General Election {vote.year}</h2>

                    <p className="text-sm text-gray-400">Constituency: {vote.constituency}</p>

                    <p className="text-sm text-green-400">You voted on: {new Date(vote.votedAt).toLocaleString()}</p>

                    <p className="mt-2 font-semibold">
                      Your Vote: {vote.votedParty.name} ({vote.votedParty.initials})
                    </p>
                  </div>

                  <div className="p-6 bg-gray-900">
                    {status !== "closed" ? (
                      <div className="p-4 bg-yellow-900 border border-yellow-600 rounded-lg">
                        <p className="text-yellow-300 font-semibold">Results are not available yet.</p>
                        <p className="text-yellow-400 text-sm">Results will be published once the election is closed.</p>
                      </div>
                    ) : (
                      <>
                        <h3 className="font-semibold mb-4">Final Results</h3>

                        {winningParty && totalVotes > 0 && (
                          <div className="mb-4 p-4 bg-green-900 border border-green-600 rounded-lg">
                            <p className="text-green-300 font-semibold">
                              🏆 Winner: {winningParty.name} ({winningParty.initials})
                            </p>
                            <p className="text-green-400 text-sm">Winning Share: {winPercentage}%</p>
                          </div>
                        )}

                        {vote.results.map(party => (
                          <div key={party.initials} className={`mb-3 p-3 rounded flex justify-between ${party.initials === winningParty?.initials ? "bg-green-700 border border-green-400" : "bg-gray-800"}`}>
                            <span>
                              {party.name} ({party.initials})
                            </span>
                            <span className="text-green-400 font-semibold">{party.votes} votes</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {editingElection && (
  <div className="fixed top-24 right-10 z-50">
    <div className="bg-gray-800 p-6 rounded-xl shadow-2xl w-80 border border-gray-700">

      <h2 className="text-lg font-bold mb-4">
        Edit GE {editingElection.year}
      </h2>

      <div className="mb-4">
        <label className="text-sm text-gray-300">Poll Start</label>
        <input
          type="datetime-local"
          value={newPollStart}
          onChange={e => setNewPollStart(e.target.value)}
          className="w-full mt-2 p-2 rounded bg-gray-700 text-white"
        />
      </div>

      <div className="mb-6">
        <label className="text-sm text-gray-300">Poll End</label>
        <input
          type="datetime-local"
          value={newPollEnd}
          onChange={e => setNewPollEnd(e.target.value)}
          className="w-full mt-2 p-2 rounded bg-gray-700 text-white"
        />
      </div>

      <div className="flex justify-end gap-2">
        <button
          onClick={() => setEditingElection(null)}
          className="px-3 py-1 bg-gray-600 hover:bg-gray-700 rounded"
        >
          Close
        </button>

        <button
          onClick={submitEdit}
          className="px-3 py-1 bg-green-600 hover:bg-green-700 rounded"
        >
          Save
        </button>
      </div>

    </div>
  </div>
)}
      </div>
    </div>
  )
}

export default ViewGE
