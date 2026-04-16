import { useEffect, useState, useRef } from "react"
import { useNavigate } from "react-router-dom"

function Vote() {
  const [user, setUser] = useState(null)
  const [ballot, setBallot] = useState(null)
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)

  const navigate = useNavigate()
  const dashboard = () => navigate("/home")
  const electoralMap = () => navigate("/map")
  const viewGE = () => navigate("/viewGE")

  // -------------------------
  // Fetch user data
  // -------------------------
  const getData = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/me", { credentials: "include" })
      if (!res.ok) throw new Error("Not authenticated")
      const data = await res.json()
      setUser(data)
    } catch (err) {
      navigate("/")
    }
  }

  const logout = async () => {
    await fetch("http://localhost:3001/api/logout", {
      method: "POST",
      credentials: "include"
    })
    navigate("/")
  }
  // -------------------------
  // Code
  // -------------------------
  const loadVotingContext = async () => {
    setLoading(true)
    const res = await fetch("http://localhost:3001/api/vote/context", {
      credentials: "include"
    })
    const data = await res.json()
    setBallot(data)
    setLoading(false)
  }

  const submitVote = async gePartyId => {
    if (!ballot?.geConId) {
      alert("Invalid election context")
      return
    }

    try {
      const res = await fetch("http://localhost:3001/api/vote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({
          gePartyId,
          geConId: ballot.geConId
        })
      })

      const data = await res.json()

      if (!res.ok) {
        alert(data.error || "Vote failed")
        return
      }

      // 🔄 Refresh voting context
      await loadVotingContext()
    } catch (err) {
      console.error(err)
      alert("Network error")
    }
  }

  useEffect(() => {
    const init = async () => {
      await getData()
      await loadVotingContext()
    }
    init()
  }, [])

  const getElectionStatus = election => {
    const now = new Date()
    const start = new Date(election.poll_start)
    const end = new Date(election.poll_end)

    if (now < start) return { label: "Upcoming", color: "text-yellow-400" }
    if (now > end) return { label: "Closed", color: "text-gray-400" }
    return { label: "Open", color: "text-green-400" }
  }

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
          <button onClick={viewGE} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg">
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

      {loading && <p className="p-8">Loading...</p>}

      {ballot?.status === "no-election" && <p className="p-8 text-yellow-400">{ballot.message}</p>}

      {ballot?.status === "voted" && <p className="p-8 text-green-400">{ballot.message}</p>}

      {ballot?.status === "open" &&
        (() => {
          const status = getElectionStatus(ballot.election)

          return (
            <div className="p-8">
              {/* Election Box */}
              <div className="bg-gray-800 border border-gray-700 rounded-lg shadow p-6">
                {/* Header */}
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-xl font-bold">Election Event – {ballot.election.year}</h2>
                  <span className={`text-sm font-semibold ${status.color}`}>{status.label}</span>
                </div>

                {/* Dates */}
                <p className="text-sm text-gray-400 mb-4">
                  {new Date(ballot.election.poll_start).toLocaleDateString()} → {new Date(ballot.election.poll_end).toLocaleDateString()}
                </p>

                {/* Constituency */}
                <p className="text-sm mb-4">
                  Constituency: <span className="font-semibold">{ballot.constituency}</span>
                </p>

                {/* Toggle Parties */}
                <button onClick={() => setOpen(!open)} className="mb-4 text-sm text-blue-400 hover:underline">
                  {open ? "Hide Parties" : "Show Parties"}
                </button>

                {/* Parties */}
                {open && (
                  <div className="space-y-4">
                    {ballot.parties.map(p => (
                      <div key={p.gePartyId} className="bg-gray-900 border border-gray-700 rounded p-4">
                        <h3 className="text-lg font-semibold">
                          {p.name} ({p.initials})
                        </h3>

                        {/* Members */}
                        <ul className="ml-4 mt-2 text-sm text-gray-300">
                          {p.members.map(m => (
                            <li key={m.id}>{m.name}</li>
                          ))}
                        </ul>

                        {/* Vote Button */}
                        <button onClick={() => submitVote(p.gePartyId)} className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded">
                          Vote
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        })()}
    </div>
  )
}

export default Vote
