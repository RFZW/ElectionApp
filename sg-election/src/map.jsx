import { useEffect, useState, useRef } from "react"
import { useNavigate } from "react-router-dom"
import { MapContainer, TileLayer, GeoJSON } from "react-leaflet"
import Papa from "papaparse"

function Map() {
  const [user, setUser] = useState(null)
  const [selectedFeature, setSelectedFeature] = useState(null)
  const [selectedYear, setSelectedYear] = useState("2025")
  const [boundaries, setBoundaries] = useState(null)
  const [electionResults, setElectionResults] = useState([])
  const [resultsLoading, setResultsLoading] = useState(false)
  const [partyLookup, setPartyLookup] = useState({})
  const boundariesControllerRef = useRef(null)
  const geoJsonRef = useRef(null)
  const [viewByWinners, setViewByWinners] = useState(false)
  const [winnersLookup, setWinnersLookup] = useState({})

  // Only expose three parties in the legend and UI: PAP, WP, SDA
  const partyColorMap = {
    PAP: "text-blue-400",
    WP: "text-red-400",
    SDA: "text-yellow-400",
    DEFAULT: "text-gray-300"
  }

  // Direct party -> hex mapping used for GeoJSON fillColor (PAP: blue, WP: red, SDA: yellow)
  const partyHexMap = {
    PAP: "#2563eb",
    WP: "#ef4444",
    SDA: "#f59e0b",
    DEFAULT: "#d1d5db"
  }

  const navigate = useNavigate()
  const accManage = () => { navigate("/accManage"); };
  const geCreate = () => { navigate("/geCreate"); };
  const votePage = () => { navigate("/vote"); };
  const viewGE = () => { navigate("/viewGE"); };

  // Map year to datasetId (keys as strings)
  const datasetMap = {
    2006: "d_7fb48bf0b7b7c8deeccfb2b40d120e08",
    2011: "d_305b03ed3c477aba648eeddaea2d4279",
    2015: "d_1dea85025d48bc75ed566eb2696b7e0f",
    2020: "d_6077aa5ab73d447b32f451ea224221b6",
    2025: "d_7ddf956dfc1c59080bf95bba1c58a5d2"
  }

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

  const dashboard = () => navigate("/home")

  // Utility: normalize constituency names for consistent lookup
  const normalizeName = s =>
    String(s || "")
      .toLowerCase()
      .replace(/\b(grc|smc)\b/g, "") // remove GRC/SMC tokens
      .replace(/[^a-z0-9]/g, "") // remove punctuation and spaces
      .trim()

  // Map various party name formats to three supported abbreviations
  const mapPartyToAbbrev = raw => {
    const s = String(raw || "")
      .trim()
      .toUpperCase()
    if (!s) return "DEFAULT"
    if (s.includes("PAP") || (s.includes("PEOPLE") && s.includes("ACTION"))) return "PAP"
    if (s.includes("WORKER") || s.includes("W.P") || s === "WP") return "WP"
    if (s.includes("SDA") || s.includes("SINGAPORE DEMOCRATIC")) return "SDA"
    return "DEFAULT"
  }

  // Prefetch winners for a given year so "View by Winners" can render immediately
  const fetchWinnersForYear = async year => {
    try {
      const res = await fetch("http://localhost:3001/api/datasets/d_581a30bee57fa7d8383d6bc94739ad00/poll-download")
      const csvText = await res.text()
      const { data } = Papa.parse(csvText, { header: true, skipEmptyLines: true })

      // Group rows by normalized constituency
      const groups = {}
      data.forEach(row => {
        if (row.year !== String(year)) return
        const key = normalizeName(row.constituency)
        if (!groups[key]) groups[key] = []
        groups[key].push(row)
      })

      const winners = {}
      const partyCounts = {}
      Object.entries(groups).forEach(([key, group]) => {
        // Choose winner by highest numeric vote_percentage when available
        const sorted = [...group].sort((a, b) => {
          const pa = parseFloat(a.vote_percentage)
          const pb = parseFloat(b.vote_percentage)
          if (isNaN(pa) && isNaN(pb)) return 0
          if (isNaN(pa)) return 1
          if (isNaN(pb)) return -1
          return pb - pa
        })
        const winner = sorted[0] || group[0]
        const partyRaw = (winner && winner.party) || "DEFAULT"
        const partyAbbrev = mapPartyToAbbrev(partyRaw)
        winners[key] = partyAbbrev
        partyCounts[partyAbbrev] = (partyCounts[partyAbbrev] || 0) + 1
      })

      // Year-specific override for known anomalies
      if (String(year) === "2025") {
        const overrideKey = normalizeName("MARINE PARADE-BRADDELL HEIGHTS")
        winners[overrideKey] = "PAP"
        partyCounts["PAP"] = (partyCounts["PAP"] || 0) + 1
        console.debug(`[fetchWinnersForYear] applied override for ${overrideKey} -> PAP`)
      }

      console.debug(`[fetchWinnersForYear] year=${year} partyCounts=${JSON.stringify(partyCounts)}`)
      setWinnersLookup(winners)
    } catch (err) {
      console.error("Failed to fetch winners", err)
      setWinnersLookup({})
    }
  }

  // -------------------------
  // Fetch electoral boundaries (GeoJSON)
  // -------------------------
  const fetchBoundaries = async year => {
    try {
      // Abort any prior in-flight boundary request to avoid race conditions
      if (boundariesControllerRef.current) {
        boundariesControllerRef.current.abort()
      }
      const controller = new AbortController()
      boundariesControllerRef.current = controller

      // Clear current boundaries immediately so UI doesn't show stale data
      console.debug(`[fetchBoundaries] start for year=${year}`)
      setBoundaries(null)

      const datasetId = datasetMap[year]
      const res = await fetch(`http://localhost:3001/api/datasets/${datasetId}/poll-download`, { signal: controller.signal })
      const geojson = await res.json()

      // Only set boundaries if this request was not aborted
      if (!controller.signal.aborted) {
        console.debug(`[fetchBoundaries] success for year=${year} datasetId=${datasetId}`)
        setBoundaries(geojson)
      }
    } catch (err) {
      if (err.name === "AbortError") {
        console.debug(`[fetchBoundaries] aborted for year=${year}`)
        return // ignore aborts
      }
      console.error("Failed to load boundaries", err)
    } finally {
      boundariesControllerRef.current = null
    }
  }

  // -------------------------
  // Fetch election results CSV
  // -------------------------
  const fetchElectionResults = async (year, constituency) => {
    try {
      setResultsLoading(true)

      // 🔧 Hardcoded special case (normalized comparison to handle punctuation/spacing)
      if (String(year).trim() === "2025" && normalizeName(constituency) === normalizeName("MARINE PARADE-BRADDELL HEIGHTS")) {
        setElectionResults([
          {
            party: "PAP",
            fullName: "People's Action Party",
            voteCount: "-",
            votePercentage: "-",
            result: "WalkOver"
          }
        ])
        setResultsLoading(false)
        return
      }

      // Normal CSV fetch + processing
      const res = await fetch("http://localhost:3001/api/datasets/d_581a30bee57fa7d8383d6bc94739ad00/poll-download")
      const csvText = await res.text()
      const { data } = Papa.parse(csvText, { header: true, skipEmptyLines: true })

      const filtered = data.filter(row => row.year === String(year) && normalizeName(row.constituency) === normalizeName(constituency))

      const processed = filtered.map(row => {
        const isNA = val => val == null || String(val).trim().toLowerCase() === "na" || String(val).trim() === ""
        const voteCount = !isNA(row.vote_count) ? row.vote_count : "-"

        let votePercentage = "-"
        if (!isNA(row.vote_percentage)) {
          const pct = parseFloat(row.vote_percentage)
          votePercentage = isNaN(pct) ? "-" : (pct * 100).toFixed(2) + "%"
        }

        const result = voteCount === "-" || votePercentage === "-" ? "WalkOver" : "Lost"

        return {
          party: row.party,
          voteCount,
          votePercentage,
          result
        }
      })

      const sorted = [...processed].sort((a, b) => {
        if (a.votePercentage === "-" && b.votePercentage === "-") return 0
        if (a.votePercentage === "-") return 1
        if (b.votePercentage === "-") return -1
        return parseFloat(b.votePercentage) - parseFloat(a.votePercentage)
      })

      if (sorted.length > 0 && sorted[0].result !== "WalkOver") {
        sorted[0].result = "Win"
      }

      setElectionResults(sorted)
    } catch (err) {
      console.error("Failed to fetch election results", err)
    } finally {
      setResultsLoading(false)
    }
  }

  const fetchPartyLookup = async () => {
    try {
      const res = await fetch("http://localhost:3001/api/datasets/d_ef163fd9ebc3c2f21032c29da3bd3f77/poll-download")
      const csvText = await res.text()
      const { data } = Papa.parse(csvText, { header: true, skipEmptyLines: true })

      // Build map: abbreviation -> full name
      const lookup = {}
      data.forEach(row => {
        if (row.abbreviation && row.political_party) {
          lookup[row.abbreviation.trim()] = row.political_party.trim()
        }
      })
      setPartyLookup(lookup)
    } catch (err) {
      console.error("Failed to fetch party lookup", err)
    }
  }

  useEffect(() => {
    fetchBoundaries(selectedYear)
    fetchWinnersForYear(selectedYear)
    getData()
    fetchPartyLookup()

    return () => {
      // Abort any outstanding boundary fetch when selectedYear changes or component unmounts
      if (boundariesControllerRef.current) {
        boundariesControllerRef.current.abort()
        boundariesControllerRef.current = null
      }
    }
  }, [selectedYear])

  // Centralized style generator used both by the GeoJSON "style" prop and manual layer updates
  const getFeatureStyle = (feature, selected) => {
    const name = feature.properties?.ED_DESC || ""
    const key = normalizeName(name)
    const selectedKey = normalizeName(selected?.ED_DESC)
    const isSelected = selected && selectedKey === key

    if (viewByWinners) {
      const party = (winnersLookup[key] || "DEFAULT").toUpperCase()
      const fillColor = partyHexMap[party] || partyHexMap.DEFAULT
      return {
        color: isSelected ? "#111" : "#000",
        weight: isSelected ? 3 : 1,
        fillColor: fillColor,
        fillOpacity: isSelected ? 0.95 : 0.75
      }
    }

    // Default styling when not viewing by winners
    return {
      color: isSelected ? "#ffcc00" : "#00ffff",
      weight: isSelected ? 4 : 2,
      fillColor: isSelected ? "#ff8800" : "#0088ff",
      fillOpacity: isSelected ? 0.8 : 0.3
    }
  }

  // Update GeoJSON layer styles when selection or view mode changes
  useEffect(() => {
    if (!geoJsonRef?.current || !boundaries) return
    try {
      // geoJsonRef.current is a Leaflet layer group; iterate layers and update style
      geoJsonRef.current.eachLayer(layer => {
        if (!layer?.feature) return
        const feature = layer.feature
        const key = normalizeName(feature.properties.ED_DESC)
        const isSelected = selectedFeature && normalizeName(selectedFeature.ED_DESC) === key
        layer.setStyle(getFeatureStyle(feature, isSelected ? selectedFeature : null))
      })
    } catch (e) {
      console.debug("Failed to update layer styles:", e)
    }
  }, [selectedFeature, viewByWinners, winnersLookup, boundaries])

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
          <button onClick={viewGE} className="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg">
            View GE
          </button>
          <button onClick={dashboard} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg">
            Dashboard
          </button>
          <button onClick={logout} className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded-lg">
            Logout
          </button>
        </div>
      </header>

      <div className="flex w-full h-[600px]">
        {/* Details column on the right */}
        <div className="maxw-1/4 bg-gray-900 text-white p-4 overflow-y-auto">
          <h2 className="text-xl font-bold mb-2">Constituency Details</h2>

          {/* Year dropdown */}
          <label className="block mb-2">
            <span className="text-sm">Select Year:</span>
            <select
              value={selectedYear}
              onChange={e => {
                setSelectedYear(e.target.value)
                setSelectedFeature(null)
                setElectionResults([])
                // Clear boundaries immediately to avoid showing stale map while fetching new data
                setBoundaries(null)
              }}
              className="ml-2 p-1 bg-gray-700 rounded"
            >
              {Object.keys(datasetMap).map(year => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={() => {
              const next = !viewByWinners
              setViewByWinners(next)
              if (next) {
                // Ensure winners are loaded when enabling view-by-winners
                if (!winnersLookup || Object.keys(winnersLookup).length === 0) {
                  console.debug(`[viewByWinners] fetching winners for year=${selectedYear}`)
                  fetchWinnersForYear(selectedYear)
                } else {
                  console.debug(`[viewByWinners] using cached winners (count=${Object.keys(winnersLookup).length})`)
                }
              }
            }}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            {viewByWinners ? "Normal Map" : "View by Winners"}
          </button>

          {/* Info card */}
          {selectedFeature ? (
            <div className="space-y-2">
              <p>
                <span className="font-semibold">Constituency:</span> {selectedFeature.ED_DESC}
              </p>
              <p>
                <span className="font-semibold">Year:</span> {selectedYear}
              </p>

              {/* Election results */}
              {resultsLoading ? (
                <p className="text-gray-400">Loading results...</p>
              ) : electionResults.length > 0 ? (
                <div className="space-y-2 mt-4">
                  {electionResults.map((r, i) => {
                    const fullName = partyLookup[r.party] || "Unknown Party"
                    return (
                      <div key={i} className={`rounded-lg p-3 ${r.result === "Win" ? "bg-green-700 text-white" : r.result === "WalkOver" ? "bg-blue-600 text-white" : "bg-red-700 text-white"}`}>
                        <p className="font-semibold">
                          {fullName} ({r.party})
                        </p>
                        <p>Result: {r.result}</p>
                        <p>Vote Count: {r.voteCount}</p>
                        <p>Percentage: {r.votePercentage}</p>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="text-gray-400">No election results available</p>
              )}
            </div>
          ) : (
            <p className="text-gray-400">Click a region to see details here.</p>
          )}
        </div>
        {viewByWinners && (
          <div className="mt-6">
            <h3 className="text-lg font-semibold mb-2">Legend</h3>
            <ul className="space-y-1 text-sm">
              {Object.entries(partyColorMap).map(
                ([abbr, className]) =>
                  abbr !== "DEFAULT" && (
                    <li key={abbr} className="flex items-center">
                      <span className={`inline-block w-4 h-4 mr-2 ${className} bg-current rounded`} />
                      {abbr}
                    </li>
                  )
              )}
            </ul>
          </div>
        )}

        {/* Map on the left */}
        <div className="flex-1 relative">
          {!boundaries && (
            <div className="absolute inset-0 flex items-center justify-center bg-gray-900 bg-opacity-80 z-50">
              <div className="text-center">
                <svg className="animate-spin h-10 w-10 text-cyan-400 mx-auto mb-2" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                </svg>
                <p className="text-gray-300">Loading map data...</p>
              </div>
            </div>
          )}

          <MapContainer center={[1.3521, 103.8198]} zoom={11} style={{ height: "100%", width: "100%" }}>
            <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a>' url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" subdomains={["a", "b", "c"]} />
            {boundaries && (
              <GeoJSON
                ref={geoJsonRef}
                key={selectedYear}
                data={boundaries}
                style={feature => getFeatureStyle(feature, selectedFeature)}
                onEachFeature={(feature, layer) => {
                  const desc = feature.properties.ED_DESC

                  // 🟢 Tooltip on hover
                  layer.bindTooltip(desc, {
                    sticky: true,
                    direction: "top",
                    className: "leaflet-tooltip-custom"
                  })

                  layer.on({
                    click: () => {
                      setSelectedFeature(feature.properties)
                      try {
                        layer.setStyle(getFeatureStyle(feature, feature.properties))
                      } catch (e) {}
                      fetchElectionResults(selectedYear, desc.trim())
                    }
                  })
                }}
              />
            )}
          </MapContainer>
        </div>
      </div>
    </div>
  )
}

export default Map
