import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import Papa from "papaparse"

function Home() {
  const [user, setUser] = useState(null)
  const [pollingRows, setPollingRows] = useState([])
  const [loadingPolls, setLoadingPolls] = useState(true)

  const [allRows, setAllRows] = useState([]) // raw processed data
  const [filteredRows, setFilteredRows] = useState([])

  const [years, setYears] = useState([])
  const [parties, setParties] = useState({}) // { year: [party1, party2] }

  const [selectedYear, setSelectedYear] = useState("")
  const [selectedParty, setSelectedParty] = useState("ALL")
  const [searchText, setSearchText] = useState("")

  const [detailsOpen, setDetailsOpen] = useState(false)
  const [rawData, setRawData] = useState([])
  const [partyMap, setPartyMap] = useState({})
  const [electorData, setElectorData] = useState({})
  const [pollingDates, setPollingDates] = useState({})
  const [turnoutInfo, setTurnoutInfo] = useState(null)
  const ALL_YEARS = "ALL"

  const [sortConfig, setSortConfig] = useState({ key: "constituency", direction: "asc" })

  const partyColorMap = {
    AI: "text-blue-400", // Angkatan Islam Singapura (Angkasa)
    BS: "text-red-400", // Barisan Sosialis
    CP: "text-green-400", // Citizens' Party
    DP: "text-purple-400", // Democratic Party
    DPP: "text-pink-400", // Democratic Progressive Party
    JPS: "text-yellow-400", // Justice Party Singapore
    KURA: "text-indigo-400", // Katong United Residents Association
    LP: "text-teal-400", // Labour Party
    LSP: "text-orange-400", // Liberal Socialist Party
    NSP: "text-cyan-400", // National Solidarity Party
    PAP: "text-lime-400", // People’s Action Party
    PAR: "text-emerald-400", // People’s Alliance for Reform
    PF: "text-fuchsia-400", // People’s Front
    PKMS: "text-rose-400", // Pertubuhan Kebangsaan Melayu Singapura
    PMIP: "text-sky-400", // Pan Malayan Islamic Party
    PP: "text-violet-400", // Progressive Party
    PPP: "text-amber-400", // People’s Power Party
    PRSSD: "text-stone-400", // Partai Rakyat, Singapore State Division
    PSP: "text-red-500", // Progress Singapore Party
    PV: "text-blue-500", // Peoples Voice
    RDU: "text-green-500", // Red Dot United
    RP: "text-purple-500", // Reform Party
    SA: "text-pink-500", // Singapore Alliance
    SC: "text-yellow-500", // Singapore Congress
    SDA: "text-indigo-500", // Singapore Democratic Alliance
    SDP: "text-teal-500", // Singapore Democratic Party
    SF: "text-orange-500", // Socialist Front
    SGF: "text-cyan-500", // Singaporeans First
    SJP: "text-lime-500", // Singapore Justice Party
    SLF: "text-emerald-500", // Singapore Labour Front
    SNF: "text-fuchsia-500", // Singapore National Front
    SPA: "text-rose-500", // Singapore People's Alliance
    SPP: "text-sky-500", // Singapore People's Party
    SUF: "text-violet-500", // Singapore United Front
    SUP: "text-amber-500", // Singapore United Party
    UF: "text-stone-500", // United Front
    UNF: "text-red-600", // United National Front
    UPF: "text-blue-600", // United People's Front
    UPP: "text-green-600", // United People's Party
    USD: "text-purple-600", // United Singapore Democrats
    WP: "text-pink-600", // Workers’ Party
    DEFAULT: "text-gray-300" // fallback for unknown abbreviations
  }

  const navigate = useNavigate()
  const accManage = () => { navigate("/accManage"); };
  const geCreate = () => { navigate("/geCreate"); };
  const votePage = () => { navigate("/vote"); };
  const viewGE = () => { navigate("/viewGE"); };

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

  const electoralMap = async () => {
    navigate("/map")
  }

  // -------------------------
  // Fetch polling data
  // -------------------------
  const fetchPollingData = async () => {
    try {
      setLoadingPolls(true)
      const res = await fetch("http://localhost:3001/api/datasets/d_581a30bee57fa7d8383d6bc94739ad00/poll-download")

      const csvText = await res.text()

      const { data } = Papa.parse(csvText, {
        header: true,
        skipEmptyLines: true
      })

      setRawData(data) // keep raw rows for details view

      const grouped = {}

      data.forEach(row => {
        const year = row.year
        const constituency = row.constituency
        const key = `${year}-${constituency}`

        if (!grouped[key]) {
          grouped[key] = {
            year,
            constituency,
            type: row.constituency_type && row.constituency_type.toLowerCase() !== "na" ? row.constituency_type : "-",
            candidates: []
          }
        }

        grouped[key].candidates.push({
          party: row.party,
          votePercentage: parseFloat(row.vote_percentage) * 100 // Convert to percentage
        })
      })

      const processed = Object.values(grouped).map(group => {
        const sorted = [...group.candidates].sort((a, b) => b.votePercentage - a.votePercentage)

        const winner = sorted[0]
        const runnerUp = sorted[1]

        const margin = runnerUp ? (winner.votePercentage - runnerUp.votePercentage).toFixed(2) : winner.votePercentage.toFixed(2)

        return {
          year: group.year,
          constituency: group.constituency,
          type: group.type,
          winner: winner.party,
          margin: `${margin}%`, // Append % sign to margin
          topParties: sorted.map(c => {
            const val = parseFloat(c.votePercentage)
            const percentage = isNaN(val) ? "100" : val.toFixed(2)
            return {
              party: c.party, // add this
              text: `${c.party} (${percentage}%)`,
              colorClass: partyMap[c.party]?.color || "text-gray-300"
            }
          })
        }
      })

      setAllRows(processed)

      // ---- Extract years ----
      const uniqueYears = [...new Set(processed.map(r => r.year))].sort((a, b) => b - a)
      setYears(uniqueYears)
      setSelectedYear(uniqueYears[0]) // default to latest year

      // ---- Build year -> parties map ----
      const partiesByYear = {}

      processed.forEach(row => {
        if (!partiesByYear[row.year]) {
          partiesByYear[row.year] = new Set()
        }

        row.topParties.forEach(p => {
          partiesByYear[row.year].add(p.party)
        })
      })

      // Convert Sets to sorted arrays
      const normalized = {}
      Object.keys(partiesByYear).forEach(year => {
        normalized[year] = [...partiesByYear[year]].sort()
      })

      setParties(normalized)

      setLoadingPolls(false)
    } catch (err) {
      console.error("Failed to load polling data", err)
      setLoadingPolls(false)
    }
  }

  const fetchPartyMapping = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/datasets/d_ef163fd9ebc3c2f21032c29da3bd3f77/poll-download")
      const csvText = await res.text()

      const { data } = Papa.parse(csvText, {
        header: true,
        skipEmptyLines: true
      })

      const map = {}
      data.forEach(row => {
        map[row.abbreviation] = {
          name: row.political_party,
          color: partyColorMap[row.abbreviation] || partyColorMap.DEFAULT
        }
      })
      setPartyMap(map)
    } catch (err) {
      console.error("Failed to load party mapping", err)
    }
  }

  const fetchElectorData = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/datasets/d_fdfb854fcb7428b29734d2e0c0674220/poll-download")
      const csvText = await res.text()

      const { data } = Papa.parse(csvText, {
        header: true,
        skipEmptyLines: true
      })

      const map = {}
      data.forEach(row => {
        const key = `${row.year}-${row.constituency}`
        map[key] = {
          registered: row.no_of_registered_electors,
          rejected: row.no_of_rejected_votes,
          spoilt: row.no_of_spoilt_ballot_papers
        }
      })

      setElectorData(map)
    } catch (err) {
      console.error("Failed to load elector data", err)
    }
  }

  const fetchPollingDates = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/datasets/d_00d89e5d100a612e36432d91493785bd/poll-download")
      const csvText = await res.text()

      const { data } = Papa.parse(csvText, {
        header: true,
        skipEmptyLines: true
      })

      const map = {}
      data.forEach(row => {
        const key = row.year
        map[key] = {
          nomination: row.nomination_day,
          polling: row.polling_day
        }
      })

      setPollingDates(map)
    } catch (err) {
      console.error("Failed to load polling dates", err)
    }
  }

  const sortedRows = [...filteredRows].sort((a, b) => {
    if (sortConfig.key === "constituency") {
      return sortConfig.direction === "asc" ? a.constituency.localeCompare(b.constituency) : b.constituency.localeCompare(a.constituency)
    }
    if (sortConfig.key === "winner") {
      return sortConfig.direction === "asc" ? a.winner.localeCompare(b.winner) : b.winner.localeCompare(a.winner)
    }
    if (sortConfig.key === "margin") {
      const marginA = parseFloat(a.margin) || 0
      const marginB = parseFloat(b.margin) || 0
      return sortConfig.direction === "asc" ? marginA - marginB : marginB - marginA
    }
    return 0
  })

  const downloadCSV = () => {
    let rowsToExport = []

    if (detailsOpen) {
      // ---- DETAILS TABLE EXPORT ----
      rowsToExport = rawData
        .filter(r => (selectedYear === ALL_YEARS ? true : r.year === selectedYear))
        .filter(r => (selectedParty === "ALL" ? true : r.party === selectedParty))
        .filter(r => (searchText.trim() === "" ? true : r.constituency.toLowerCase().includes(searchText.toLowerCase())))
        .map(r => ({
          Year: r.year,
          Constituency: r.constituency,
          Type: r.constituency_type && r.constituency_type.toLowerCase() !== "na" ? r.constituency_type : "-",
          Candidate: r.candidates,
          Party: r.party,
          Vote_Count: r.vote_count,
          Vote_Percentage: isNaN(parseFloat(r.vote_percentage)) ? "" : (parseFloat(r.vote_percentage) * 100).toFixed(2)
        }))
    } else {
      // ---- SUMMARY TABLE EXPORT ----
      rowsToExport = sortedRows.map(r => ({
        Year: r.year,
        Constituency: r.constituency,
        Type: r.type,
        Winner: r.winner,
        Margin: r.margin,
        Top_Parties: r.topParties.map(p => p.text).join(", ")
      }))
    }

    if (rowsToExport.length === 0) return

    const csv = Papa.unparse(rowsToExport)

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)

    const link = document.createElement("a")
    link.href = url
    link.download = `election_data_${detailsOpen ? "details" : "summary"}_${selectedYear || "ALL"}.csv`
    link.click()

    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    getData()
    fetchPollingData()
    fetchPartyMapping()
    fetchElectorData()
    fetchPollingDates()
  }, [])

  useEffect(() => {
    setSelectedParty("ALL")
  }, [selectedYear])

  useEffect(() => {
    let rows = [...allRows]

    // Filter by year
    if (selectedYear && selectedYear !== ALL_YEARS) {
      rows = rows.filter(r => r.year === selectedYear)
    }

    // Filter by party
    if (selectedParty !== "ALL") {
      rows = rows.filter(r => r.topParties.some(p => p.party === selectedParty))
    }

    // Filter by constituency search
    if (searchText.trim() !== "") {
      rows = rows.filter(r => r.constituency.toLowerCase().includes(searchText.toLowerCase()))
    }

    setFilteredRows(rows)
  }, [allRows, selectedYear, selectedParty, searchText])

  useEffect(() => {
    if (rawData.length === 0 || Object.keys(electorData).length === 0) return

    let totalVotes = 0
    let totalElectors = 0
    let inaccurate = false
    let countedConstituencies = 0

    const year = selectedYear === ALL_YEARS ? null : selectedYear

    // Group by constituency
    const groups = rawData
      .filter(r => (year ? r.year === year : true))
      .reduce((acc, row) => {
        const key = `${row.year}-${row.constituency}`
        if (!acc[key]) acc[key] = []
        acc[key].push(row)
        return acc
      }, {})

    Object.entries(groups).forEach(([key, rows]) => {
      const electorInfo = electorData[key]

      // Skip if no elector data
      if (!electorInfo || electorInfo.registered === "NA") {
        inaccurate = true
        return
      }

      // Sum valid votes
      const votes = rows.reduce((sum, r) => {
        const count = Number(r.vote_count)
        return Number.isFinite(count) ? sum + count : sum
      }, 0)

      // 🚫 Skip walkovers (no valid votes)
      if (votes === 0) {
        return
      }

      totalVotes += votes
      totalElectors += Number(electorInfo.registered)
      countedConstituencies++
    })

    const turnout = totalElectors > 0 ? ((totalVotes / totalElectors) * 100).toFixed(2) : "0.00"

    setTurnoutInfo({
      year,
      constituencyCount: countedConstituencies,
      turnout,
      inaccurate
    })
  }, [rawData, electorData, selectedYear])

  if (!user) return null

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {/* Header */}
      <header className="flex items-center justify-between px-8 py-4 bg-gray-800 shadow">
        <div>
          <h1 className="text-2xl font-bold">Polling Dashboard</h1>
          <p className="text-xs text-gray-400">
            Logged in as <span className="font-semibold">{user.role}</span>
          </p>
        </div>

        {/* Right side buttons */}
        <div className="flex gap-4">
          {user.role === "admin" && (
          <button onClick={accManage} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
            {" "}
            Account Management{" "}
          </button>
        )}
        {user.role === "admin" && (
          <button onClick={geCreate} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
            {" "}
            Create GE{" "}
          </button>
        )}
        {user.role === "citizen" && (
          <button onClick={votePage} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
            {" "}
            Voting Site{" "}
          </button>
        )}
        <button onClick={viewGE} className="px-4 py-2 bg-green-600 hover:bg-blue-700 rounded-lg">
            View GE
          </button>
          <button onClick={electoralMap} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg">
            Electoral Map
          </button>
          <button onClick={logout} className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg">
            Logout
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-4 px-8 pt-4 items-center w-full">
        {/* Year Filter */}
        <select value={selectedYear} onChange={e => setSelectedYear(e.target.value)} className="bg-gray-800 border border-gray-600 p-2 rounded flex-1">
          <option value={ALL_YEARS}>All Years</option>

          {years.map(y => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        {/* Party Filter */}
        <select value={selectedParty} onChange={e => setSelectedParty(e.target.value)} className="bg-gray-800 border border-gray-600 p-2 rounded flex-1">
          <option value="ALL">All Parties</option>

          {(selectedYear === ALL_YEARS ? [...new Set(Object.values(parties).flat())].sort() : parties[selectedYear] || []).map(p => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        {/* Search */}
        <input type="text" placeholder="Search Constituency..." value={searchText} onChange={e => setSearchText(e.target.value)} className="bg-gray-800 border border-gray-600 p-2 rounded flex-1" />
      </div>

      {/* Polling Table */}
      <main className="px-8 py-4">
        <h2 className="text-xl font-semibold mb-4">Election Results Overview</h2>

        {turnoutInfo && (
          <div className="mb-6 p-4 bg-gray-800 rounded border border-gray-700">
            <p className="text-lg font-semibold">Overall Turnout ({turnoutInfo.year || "All Years"})</p>

            <p className="text-sm text-gray-300">Constituencies counted: {turnoutInfo.constituencyCount}</p>

            {/* New: Nomination & Polling Day */}
            {pollingDates[turnoutInfo.year] && (
              <div className="text-sm text-gray-300">
                <p>Nomination Day: {pollingDates[turnoutInfo.year].nomination}</p>
                <p>Polling Day: {pollingDates[turnoutInfo.year].polling}</p>
              </div>
            )}

            <p className="text-xl font-bold mt-2">
              <span className="text-white">Overall Turnout:</span> <span className="text-green-400">{turnoutInfo.turnout}%</span>
              {turnoutInfo.inaccurate && <span className="text-yellow-400 text-sm ml-2">(Inaccurate due to missing data)</span>}
            </p>
          </div>
        )}

        {/* Move button here */}
        <div className="mt-2 mb-4 flex gap-3">
          <button onClick={() => setDetailsOpen(!detailsOpen)} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg">
            {detailsOpen ? "Back to Overview" : "More Details"}
          </button>

          <button onClick={downloadCSV} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
            Download CSV
          </button>
        </div>

        {/* Conditional Rendering */}
        {loadingPolls ? (
          <div className="mt-4 p-4 bg-gray-800 rounded border border-gray-700 text-center text-gray-300">
            <svg className="animate-spin h-5 w-5 inline-block mr-2" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
            </svg>
            Loading polls...
          </div>
        ) : detailsOpen ? (
          <div className="overflow-x-auto mt-4">
            <table className="min-w-full border border-gray-700 text-lg">
              <thead className="bg-gray-700">
                <tr>
                  <th className="p-2 border">Year</th>
                  <th className="p-2 border">Constituency</th>
                  <th className="p-2 border">Type</th>
                  <th className="p-2 border">Candidate</th>
                  <th className="p-2 border">Party (Abv)</th>
                  <th className="p-2 border">Vote Count</th>
                  <th className="p-2 border">Vote %</th>
                  <th className="p-2 border">Results</th>
                  <th className="p-2 border">Registered Electors</th>
                  <th className="p-2 border">Rejected Votes</th>
                  <th className="p-2 border">Spoilt Ballots</th>
                </tr>
              </thead>
              <tbody>
                {Object.values(
                  rawData
                    .filter(r => (selectedYear === ALL_YEARS ? true : r.year === selectedYear))
                    .filter(r => (selectedParty === "ALL" ? true : r.party === selectedParty))
                    .filter(r => (searchText.trim() === "" ? true : r.constituency.toLowerCase().includes(searchText.toLowerCase())))
                    .reduce((acc, row) => {
                      const key = `${row.year}-${row.constituency}`
                      if (!acc[key]) acc[key] = []
                      acc[key].push(row)
                      return acc
                    }, {})
                ).map(group => {
                  const key = `${group[0].year}-${group[0].constituency}`
                  const electorInfo = electorData[key]
                  const dateInfo = pollingDates[group[0].year]

                  const isWalkover = group.length === 1
                  const winner = !isWalkover ? group.reduce((max, r) => (parseFloat(r.vote_percentage) > parseFloat(max.vote_percentage) ? r : max), group[0]) : group[0]

                  return group.map((row, i) => (
                    <tr key={`${key}-${i}`} className="border-t hover:bg-gray-800">
                      {/* Merge Year, Constituency, Type */}
                      {i === 0 && (
                        <>
                          <td className="p-2 border" rowSpan={group.length}>
                            {row.year}
                          </td>
                          <td className="p-2 border" rowSpan={group.length}>
                            {row.constituency}
                          </td>
                          <td className="p-2 border" rowSpan={group.length}>
                            {row.constituency_type && row.constituency_type.toLowerCase() !== "na" ? row.constituency_type : "-"}
                          </td>
                        </>
                      )}

                      <td className="p-2 border">{row.candidates}</td>
                      <td className="p-2 border">
                        {partyMap[row.party] ? (
                          <span className={partyMap[row.party].color}>
                            {partyMap[row.party].name} ({row.party})
                          </span>
                        ) : (
                          <span className="text-gray-300">{row.party}</span>
                        )}
                      </td>
                      <td className="p-2 border">{row.vote_count && row.vote_count.toLowerCase() !== "na" ? row.vote_count : "-"}</td>
                      <td className="p-2 border">{isNaN(parseFloat(row.vote_percentage)) ? "-" : `${(parseFloat(row.vote_percentage) * 100).toFixed(2)}%`}</td>

                      {/* Results column */}
                      <td className="p-2 border font-bold">{isWalkover ? <span className="text-blue-400">Walkover</span> : row === winner ? <span className="text-green-400">Win</span> : <span className="text-red-400">Lost</span>}</td>

                      {/* Elector info merged cells */}
                      {i === 0 && electorInfo ? (
                        <>
                          <td className="p-2 border" rowSpan={group.length}>
                            {electorInfo.registered}
                          </td>
                          <td className="p-2 border" rowSpan={group.length}>
                            {" "}
                            {electorInfo.rejected && electorInfo.rejected.toLowerCase() !== "na" ? electorInfo.rejected : "-"}{" "}
                          </td>
                          <td className="p-2 border" rowSpan={group.length}>
                            {" "}
                            {electorInfo.spoilt && electorInfo.spoilt.toLowerCase() !== "na" ? electorInfo.spoilt : "-"}{" "}
                          </td>
                        </>
                      ) : null}
                    </tr>
                  ))
                })}
              </tbody>
            </table>
          </div>
        ) : (
          // Summary Table
          <div className="overflow-x-auto mt-4">
            <table className="min-w-full border border-gray-700 text-lg">
              <thead className="bg-gray-700">
                <tr>
                  <th className="p-2 border">Year</th>
                  <th
                    className="p-2 border cursor-pointer select-none"
                    onClick={() =>
                      setSortConfig({
                        key: "constituency",
                        direction: sortConfig.key === "constituency" && sortConfig.direction === "asc" ? "desc" : "asc"
                      })
                    }
                  >
                    Constituency {sortConfig.key === "constituency" ? (sortConfig.direction === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-2 border">Type</th>
                  <th
                    className="p-2 border cursor-pointer select-none"
                    onClick={() =>
                      setSortConfig({
                        key: "winner",
                        direction: sortConfig.key === "winner" && sortConfig.direction === "asc" ? "desc" : "asc"
                      })
                    }
                  >
                    Winner {sortConfig.key === "winner" ? (sortConfig.direction === "asc" ? "▲" : "▼") : ""}
                  </th>

                  <th
                    className="p-2 border cursor-pointer select-none"
                    onClick={() =>
                      setSortConfig({
                        key: "margin",
                        direction: sortConfig.key === "margin" && sortConfig.direction === "asc" ? "desc" : "asc"
                      })
                    }
                  >
                    Margin {sortConfig.key === "margin" ? (sortConfig.direction === "asc" ? "▲" : "▼") : ""}
                  </th>
                  <th className="p-2 border">Top Parties</th>
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row, i) => (
                  <tr key={i} className="border-t hover:bg-gray-800">
                    <td className="p-2 border">{row.year}</td>
                    <td className="p-2 border">{row.constituency}</td>
                    <td className="p-2 border">{row.type}</td>
                    <td className="p-2 border font-bold text-green-400">{row.winner}</td>
                    <td className="p-2 border">
                      {isNaN(parseFloat(row.margin)) ? (
                        <span className="font-bold">Uncontested</span>
                      ) : (
                        (() => {
                          const marginValue = parseFloat(row.margin)
                          if (marginValue >= 50) {
                            return <span className="text-green-400 font-bold">{row.margin}</span>
                          } else if (marginValue >= 25) {
                            return <span className="text-yellow-400 font-bold">{row.margin}</span>
                          } else if (marginValue >= 12.5) {
                            return <span className="text-red-400 font-bold">{row.margin}</span>
                          } else {
                            return <span className="text-red-700 font-bold">{row.margin}</span>
                          }
                        })()
                      )}
                    </td>
                    <td className="p-2 border">
                      {row.topParties.map((p, i) => {
                        const color = (partyMap && partyMap[p.party] && partyMap[p.party].color) || p.colorClass || "text-gray-300"
                        return (
                          <span key={i} className={color}>
                            {p.text}
                            {i < row.topParties.length - 1 ? ", " : ""}
                          </span>
                        )
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  )
}

export default Home
