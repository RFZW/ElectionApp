import express from "express"
import cookieParser from "cookie-parser"
import cors from "cors"
import jwt from "jsonwebtoken"
import bcrypt from "bcrypt"
import mysql from "mysql2/promise"
import dotenv from "dotenv"
import Papa from "papaparse"

const datasetCache = new Map()
// key → { data, timestamp }
const CACHE_TTL = 1000 * 60 * 60 // 1 hour

const normalizeConstituency = str =>
  str
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")

dotenv.config()
const app = express()
app.use(
  cors({
    origin: "http://localhost:5173", // exact frontend origin
    credentials: true
  })
)
app.use(express.json())
app.use(cookieParser())

export const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
})

export const requireAuth = (req, res, next) => {
  try {
    const token = req.cookies.jwtToken
    if (!token) return res.status(401).json({ message: "Not logged in" })

    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    req.user = decoded // attach username, role, etc.
    next()
  } catch (err) {
    console.error("Auth error:", err)
    return res.status(401).json({ message: "Invalid token" })
  }
}

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body

  try {
    const [rows] = await db.query(
      `
      SELECT username, password, role_name, area
      FROM userdata
      WHERE username = ?
      `,
      [username]
    )

    if (rows.length === 0) {
      return res.status(401).json({ message: "Invalid username or password" })
    }

    const user = rows[0]

    const isMatch = await bcrypt.compare(password, user.password)
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid username or password" })
    }

    // -------------------------
    // Create JWT (FIXED)
    // -------------------------
    const token = jwt.sign(
      {
        username: user.username,
        role: user.role_name, // ✅ REQUIRED
        area: user.area
      },
      process.env.JWT_SECRET,
      { expiresIn: "1d" } // ✅ GOOD PRACTICE
    )

    // -------------------------
    // Store JWT in cookie
    // -------------------------
    res.cookie("jwtToken", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: process.env.NODE_ENV === "production" ? "None" : "Lax",
      path: "/"
    })

    console.log("User logged in:", user.username)

    // -------------------------
    // Send user info (NO hasVoted)
    // -------------------------
    res.json({
      success: true,
      username: user.username,
      role: user.role_name,
      area: user.area
    })
  } catch (err) {
    console.error("LOGIN ERROR:", err)
    res.status(500).json({ message: "Server error" })
  }
})

app.get("/api/datasets/:datasetId/poll-download", async (req, res) => {
  const { datasetId } = req.params

  try {
    const cached = datasetCache.get(datasetId)

    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return res.send(cached.data)
    }

    const headers = {
      "User-Agent": "SG-Election-App/1.0",
      Accept: "application/json"
    }

    // 1️⃣ Get signed download URL
    const metaResponse = await fetch(`https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`, { headers })

    if (!metaResponse.ok) {
      throw new Error(`Meta fetch failed: ${metaResponse.status}`)
    }

    const metaJson = await metaResponse.json()
    const downloadUrl = metaJson?.data?.url

    if (!downloadUrl) {
      throw new Error("Dataset URL not found")
    }

    // 2️⃣ Fetch CSV
    const csvResponse = await fetch(downloadUrl, { headers })
    if (!csvResponse.ok) {
      throw new Error(`CSV fetch failed: ${csvResponse.status}`)
    }

    const csvText = await csvResponse.text()

    // 3️⃣ Cache result
    datasetCache.set(datasetId, {
      data: csvText,
      timestamp: Date.now()
    })

    res.setHeader("Content-Type", "text/csv")
    res.send(csvText)
  } catch (err) {
    console.error("Dataset fetch error:", err.message)
    res.status(500).json({ message: "Failed to fetch dataset" })
  }
})

app.get("/api/me", async (req, res) => {
  try {
    const token = req.cookies.jwtToken
    if (!token) return res.status(401).json({ message: "Not logged in" })

    const decoded = jwt.verify(token, process.env.JWT_SECRET)

    const [rows] = await db.query(
      `
      SELECT username, role_name, area
      FROM userdata
      WHERE username = ?
      `,
      [decoded.username]
    )

    if (rows.length === 0) {
      return res.status(404).json({ message: "User not found" })
    }

    const user = rows[0]

    res.json({
      username: user.username,
      role: user.role_name,
      area: user.area
    })
  } catch (err) {
    console.error(err)
    res.status(401).json({ message: "Invalid token" })
  }
})

app.post("/api/logout", (req, res) => {
  res.clearCookie("jwtToken", {
    httpOnly: true,
    sameSite: "Strict",
    secure: process.env.NODE_ENV === "production"
  })

  res.json({ success: true })
})

// --- Create User  ---
app.post("/api/userdata", async (req, res) => {
  const { username, password, role_name, area } = req.body

  if (!username || !password || !role_name || !area) {
    return res.status(400).json({ error: "Missing required fields" })
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10)

    await db.query(
      `
      INSERT INTO userdata (username, password, role_name, area)
      VALUES (?, ?, ?, ?)
      `,
      [username, hashedPassword, role_name, area]
    )

    res.json({ message: "User created successfully" })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Database error" })
  }
})

// --- Get All Users for AccManage (Admin Only) ---
app.get("/api/users", async (req, res) => {
  try {
    const token = req.cookies.jwtToken
    if (!token) return res.status(401).json({ message: "Unauthorized" })

    const decoded = jwt.verify(token, process.env.JWT_SECRET)

    if (decoded.role && decoded.role !== "admin") {
      return res.status(403).json({ message: "Forbidden" })
    }

    const [rows] = await db.query(
      `
      SELECT username, role_name, area, created
      FROM userdata
      ORDER BY username
      `
    )

    res.json(rows)
  } catch (err) {
    console.error("Failed to fetch users", err)
    res.status(500).json({ message: "Server error" })
  }
})

app.put("/api/userdata/:username", async (req, res) => {
  const { username } = req.params
  const { password, role_name, area } = req.body

  const updates = []
  const values = []

  if (password && password.trim() !== "") {
    const hashed = await bcrypt.hash(password, 10)
    updates.push("password = ?")
    values.push(hashed)
  }

  if (typeof role_name === "string") {
    updates.push("role_name = ?")
    values.push(role_name)
  }

  if (typeof area === "string") {
    updates.push("area = ?")
    values.push(area)
  }

  if (updates.length === 0) {
    return res.json({ message: "No changes" })
  }

  values.push(username)

  const sql = `
    UPDATE userdata
    SET ${updates.join(", ")}
    WHERE username = ?
  `

  try {
    await db.query(sql, values)
    res.json({ message: "User updated" })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Database update failed" })
  }
})

// --- Fetch Constit from Con_u  ---
app.get("/api/constituencies", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT Constituency FROM con_u ORDER BY Constituency ASC")

    res.json(rows.map(r => r.Constituency))
  } catch (err) {
    console.error("Failed to fetch constituencies", err)
    res.status(500).json({ error: "Failed to load constituencies" })
  }
})

// --- Update Con-U  ---
app.post("/api/constituencies/sync", async (req, res) => {
  try {
    const csvRes = await fetch("http://localhost:3001/api/datasets/d_581a30bee57fa7d8383d6bc94739ad00/poll-download")

    if (!csvRes.ok) throw new Error("Failed to fetch dataset")

    const csvText = await csvRes.text()
    const lines = csvText.trim().split("\n")

    const headers = lines[0].split(",")

    const constituencyIdx = headers.findIndex(h => h.toLowerCase().includes("constituency"))

    if (constituencyIdx === -1) {
      return res.status(400).json({ error: "Constituency column not found" })
    }

    const rows = lines.slice(1).map(line => line.split(","))

    const uniqueConstituencies = [
      ...new Set(
        rows
          .map(r => r[constituencyIdx])
          .filter(Boolean)
          .map(c => normalizeConstituency(c))
      )
    ]

    let inserted = 0

    for (const name of uniqueConstituencies) {
      const [result] = await db.query("INSERT IGNORE INTO con_u (Constituency) VALUES (?)", [name])
      if (result.affectedRows === 1) inserted++
    }

    res.json({
      message: "Constituencies synced",
      totalFound: uniqueConstituencies.length,
      inserted
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Failed to sync constituencies" })
  }
})

app.post("/api/constituencies", async (req, res) => {
  const { constituency } = req.body

  if (!constituency || typeof constituency !== "string") {
    return res.status(400).json({ error: "Invalid constituency" })
  }

  const normalized = normalizeConstituency(constituency)

  try {
    const [result] = await db.query("INSERT INTO con_u (Constituency) VALUES (?)", [normalized])

    res.json({
      message: "Constituency added",
      constituency: normalized,
      id: result.insertId
    })
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "Constituency already exists" })
    }

    console.error(err)
    res.status(500).json({ error: "Failed to add constituency" })
  }
})

app.delete("/api/constituencies", async (req, res) => {
  const { constituency } = req.body

  if (!constituency) {
    return res.status(400).json({ error: "constituency is required" })
  }

  try {
    const [result] = await db.query("DELETE FROM con_u WHERE Constituency = ?", [constituency.trim()])

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Constituency not found" })
    }

    res.json({ message: "Constituency deleted successfully" })
  } catch (err) {
    console.error("Failed to delete constituency:", err)
    res.status(500).json({ error: "Database error" })
  }
})

// --- Update Par_U ---
app.post("/api/sync/parties", async (req, res) => {
  try {
    const csvRes = await fetch("http://localhost:3001/api/datasets/d_ef163fd9ebc3c2f21032c29da3bd3f77/poll-download")

    if (!csvRes.ok) {
      return res.status(500).json({ error: "Failed to fetch dataset" })
    }

    const csvText = await csvRes.text()
    const lines = csvText.trim().split("\n")

    const headers = lines[0].split(",")
    const abbIdx = headers.indexOf("abbreviation")
    const partyIdx = headers.indexOf("political_party")

    if (abbIdx === -1 || partyIdx === -1) {
      return res.status(400).json({ error: "CSV format changed" })
    }

    const rows = lines.slice(1)

    let inserted = 0

    for (const line of rows) {
      const cols = line.split(",")

      const p_initials = cols[abbIdx]?.trim()
      const p_name = cols[partyIdx]?.trim()

      if (!p_initials || !p_name) continue

      // Insert safely (ignore duplicates)
      await db.query(
        `
        INSERT INTO par_u (p_name, p_initials)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE p_initials = VALUES(p_initials)
        `,
        [p_name, p_initials]
      )

      inserted++
    }

    res.json({
      message: "Party sync completed",
      processed: inserted
    })
  } catch (err) {
    console.error("Party sync failed:", err)
    res.status(500).json({ error: "Internal server error" })
  }
})

app.post("/api/parties", async (req, res) => {
  const { p_name, p_initials } = req.body

  if (!p_name || !p_initials) {
    return res.status(400).json({
      error: "p_name and p_initials are required"
    })
  }

  try {
    await db.query(
      `
      INSERT INTO par_u (p_name, p_initials)
      VALUES (?, ?)
      `,
      [p_name.trim(), p_initials.trim().toUpperCase()]
    )

    res.json({ message: "Party created successfully" })
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        error: "Party already exists"
      })
    }

    console.error("Failed to create party:", err)
    res.status(500).json({ error: "Database error" })
  }
})

app.delete("/api/parties", async (req, res) => {
  const { p_name } = req.body

  if (!p_name) {
    return res.status(400).json({ error: "p_name is required" })
  }

  try {
    const [result] = await db.query("DELETE FROM par_u WHERE p_name = ?", [p_name.trim()])

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Party not found" })
    }

    res.json({ message: "Party deleted successfully" })
  } catch (err) {
    console.error("Failed to delete party:", err)
    res.status(500).json({ error: "Database error" })
  }
})

app.get("/api/parties", async (req, res) => {
  const [rows] = await db.query("SELECT id, p_name, p_initials FROM par_u ORDER BY p_name")
  res.json(rows)
})

// ---Update pMem ---
app.post("/api/sync/party-members", async (req, res) => {
  try {
    // Dynamic import of PapaParse for ES module compatibility
    const Papa = (await import("papaparse")).default

    const csvRes = await fetch("http://localhost:3001/api/datasets/d_581a30bee57fa7d8383d6bc94739ad00/poll-download")

    if (!csvRes.ok) {
      return res.status(500).json({ error: "Failed to fetch dataset" })
    }

    const csvText = await csvRes.text()

    // Parse CSV properly
    const parsed = Papa.parse(csvText, {
      header: true,
      skipEmptyLines: true
    })

    const memberMap = new Map() // To track unique (name + party)

    for (const row of parsed.data) {
      let rawCandidates = row.candidates
      let par_int = row.party

      if (!rawCandidates || !par_int) continue

      // Split candidates by "|", remove quotes, trim whitespace
      const names = rawCandidates
        .split("|")
        .map(n => n.replace(/"/g, "").trim())
        .filter(Boolean)

      for (const pm_name of names) {
        const key = `${pm_name}||${par_int}`
        if (!memberMap.has(key)) {
          memberMap.set(key, { pm_name, par_int })
        }
      }
    }

    let inserted = 0

    for (const { pm_name, par_int } of memberMap.values()) {
      const [result] = await db.query(
        `
        INSERT INTO pmember (pm_name, par_int)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE
          par_int = VALUES(par_int)
        `,
        [pm_name, par_int]
      )

      if (result.affectedRows > 0) inserted++
    }

    res.json({
      message: "Party members synced successfully",
      totalUniquePairs: memberMap.size,
      processed: inserted
    })
  } catch (err) {
    console.error("Party member sync failed:", err)
    res.status(500).json({ error: "Internal server error" })
  }
})
app.post("/api/party-members", async (req, res) => {
  const { pm_name, par_int } = req.body

  if (!pm_name || !par_int) {
    return res.status(400).json({
      error: "pm_name and par_int are required"
    })
  }

  try {
    await db.query(
      `
      INSERT INTO pmember (pm_name, par_int)
      VALUES (?, ?)
      `,
      [pm_name.trim(), par_int.trim().toUpperCase()]
    )

    res.json({ message: "Party member added successfully" })
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        error: "Party member already exists"
      })
    }

    console.error("Failed to add party member:", err)
    res.status(500).json({ error: "Database error" })
  }
})

app.get("/api/party-members/:parInt", async (req, res) => {
  const { parInt } = req.params

  const [rows] = await db.query("SELECT id, pm_name FROM pmember WHERE par_int = ? ORDER BY pm_name", [parInt])

  res.json(rows)
})

app.post("/api/ge-dataset", async (req, res) => {
  const conn = await db.getConnection()

  try {
    const { year, poll_start, poll_end, constituencies } = req.body

    if (!year || !poll_start || !poll_end) {
      return res.status(400).json({ error: "Missing dataset fields" })
    }

    if (!Array.isArray(constituencies) || constituencies.length === 0) {
      return res.status(400).json({ error: "Dataset must contain constituencies" })
    }

    await conn.beginTransaction()

    /* ================== MAIN ================== */
    const [mainRes] = await conn.query(
      `INSERT INTO GE_main (year, poll_start, poll_end)
       VALUES (?, ?, ?)`,
      [year, poll_start, poll_end]
    )

    const mainId = mainRes.insertId

    /* ================== CONSTITUENCIES ================== */
    for (const c of constituencies) {
      const normalizedName = normalizeConstituency(c.name)
      const [[conRow]] = await conn.query(`SELECT id FROM con_u WHERE Constituency = ?`, [normalizedName])

      if (!conRow) {
        throw new Error(`Unknown constituency: ${normalizedName}`)
      }

      const [conRes] = await conn.query(
        `INSERT INTO GE_Con (mainid, constituencyid)
         VALUES (?, ?)`,
        [mainId, conRow.id]
      )

      const conId = conRes.insertId

      /* ================== PARTIES ================== */
      for (const p of c.parties) {
        const [partyRes] = await conn.query(
          `INSERT INTO GE_parties (conid, parid, votes)
           VALUES (?, ?, 0)`,
          [conId, p.id]
        )

        const gePartyId = partyRes.insertId

        /* ================== MEMBERS ================== */
        for (const memberId of p.members) {
          await conn.query(
            `INSERT INTO GE_members (parid, memid)
             VALUES (?, ?)`,
            [gePartyId, memberId]
          )
        }
      }
    }

    await conn.commit()
    res.json({ success: true, mainId })
  } catch (err) {
    await conn.rollback()
    console.error("GE DATASET ERROR:", err)
    res.status(500).json({ error: err.message })
  } finally {
    conn.release()
  }
})

app.post("/api/sync/party-members", async (req, res) => {
  try {
    const csvRes = await fetch("http://localhost:3001/api/datasets/d_581a30bee57fa7d8383d6bc94739ad00/poll-download")

    if (!csvRes.ok) {
      return res.status(500).json({ error: "Failed to fetch dataset" })
    }

    const csvText = await csvRes.text()

    // 🔥 Proper CSV parsing
    const parsed = Papa.parse(csvText, {
      header: true,
      skipEmptyLines: true
    })

    if (!parsed.data || parsed.data.length === 0) {
      return res.status(400).json({ error: "Empty dataset" })
    }

    const memberSet = new Set()

    for (const row of parsed.data) {
      let rawCandidates = row.candidates?.trim()
      let par_int = row.party?.trim()

      if (!rawCandidates || !par_int) continue

      // 🔹 Remove surrounding quotes
      rawCandidates = rawCandidates.replace(/"/g, "")

      // 🔹 Split by "|"
      const names = rawCandidates
        .split("|")
        .map(n => n.trim())
        .filter(Boolean)

      for (const name of names) {
        const cleanName = name.replace(/"/g, "").trim()

        // Unique pairing key
        const key = `${cleanName}||${par_int}`

        memberSet.add(key)
      }
    }

    let inserted = 0

    for (const entry of memberSet) {
      const [pm_name, par_int] = entry.split("||")

      const [result] = await db.query(
        `
        INSERT INTO pmember (pm_name, par_int)
        VALUES (?, ?)
        ON DUPLICATE KEY UPDATE
          pm_name = VALUES(pm_name)
        `,
        [pm_name, par_int]
      )

      if (result.affectedRows > 0) inserted++
    }

    res.json({
      message: "Party members synced",
      uniquePairs: memberSet.size,
      insertedOrUpdated: inserted
    })
  } catch (err) {
    console.error("Party member sync failed:", err)
    res.status(500).json({ error: "Internal server error" })
  }
})

app.get("/api/party-members", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT id, pm_name, par_int
      FROM pmember
      ORDER BY par_int, pm_name
    `)

    // Group members by party
    const grouped = {}

    rows.forEach(member => {
      if (!grouped[member.par_int]) {
        grouped[member.par_int] = []
      }

      grouped[member.par_int].push({
        id: member.id,
        name: member.pm_name
      })
    })

    res.json(grouped)
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: "Server error" })
  }
})

// Delete a party member by ID
app.delete("/api/party-member/:id", async (req, res) => {
  const { id } = req.params

  try {
    const [result] = await db.query("DELETE FROM pmember WHERE id = ?", [id])

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Party member not found" })
    }

    res.json({ message: "Party member deleted successfully" })
  } catch (err) {
    console.error("Failed to delete party member:", err)
    res.status(500).json({ error: "Internal server error" })
  }
})

//Get all Elections (for Admin View)
app.get("/api/elections", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        gm.id AS main_id,
        gm.year,
        gm.poll_start,
        gm.poll_end,

        gc.id AS ge_con_id,
        cu.id AS constituency_id,
        cu.Constituency,

        gp.id AS ge_party_id,
        gp.votes,
        pu.id AS party_id,
        pu.p_name,
        pu.p_initials,

        pm.id AS member_id,
        pm.pm_name

      FROM ge_main gm
      LEFT JOIN ge_con gc ON gc.mainid = gm.id
      LEFT JOIN con_u cu ON cu.id = gc.constituencyid

      LEFT JOIN ge_parties gp ON gp.conid = gc.id
      LEFT JOIN par_u pu ON pu.id = gp.parid

      LEFT JOIN ge_members gm2 ON gm2.parid = gp.id
      LEFT JOIN pmember pm ON pm.id = gm2.memid

      ORDER BY gm.year DESC, cu.Constituency, pu.p_name
    `)

    if (rows.length === 0) {
      return res.json([])
    }

    const electionMap = {}
    const conMap = {}
    const partyMap = {}

    rows.forEach(row => {
      // Election
      if (!electionMap[row.main_id]) {
        electionMap[row.main_id] = {
          id: row.main_id,
          year: row.year,
          poll_start: row.poll_start,
          poll_end: row.poll_end,
          constituencies: []
        }
      }

      const election = electionMap[row.main_id]

      // Constituency
      if (row.ge_con_id && !conMap[row.ge_con_id]) {
        conMap[row.ge_con_id] = {
          id: row.ge_con_id,
          constituencyId: row.constituency_id,
          name: row.Constituency,
          parties: []
        }
        election.constituencies.push(conMap[row.ge_con_id])
      }

      // Party
      if (row.ge_party_id && !partyMap[row.ge_party_id]) {
        partyMap[row.ge_party_id] = {
          id: row.ge_party_id,
          partyId: row.party_id,
          name: row.p_name,
          initials: row.p_initials,
          votes: row.votes,
          members: []
        }

        conMap[row.ge_con_id]?.parties.push(partyMap[row.ge_party_id])
      }

      // Member
      if (row.member_id) {
        partyMap[row.ge_party_id]?.members.push({
          id: row.member_id,
          name: row.pm_name
        })
      }
    })

    res.json(Object.values(electionMap))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Failed to fetch elections" })
  }
})

//Vote.jsx
//Check whether they voted already or not
app.get("/api/vote/context", requireAuth, async (req, res) => {
  try {
    const username = req.user.username

    // 1️⃣ Get user + constituency
    const [[user]] = await db.query(
      `
      SELECT u.username, u.area, cu.id AS constituency_id
      FROM userdata u
      JOIN con_u cu ON cu.Constituency = u.area
      WHERE u.username = ?
    `,
      [username]
    )

    if (!user) {
      return res.status(404).json({ message: "User not found" })
    }

    // 2️⃣ Get active election involving user's constituency
    const [rows] = await db.query(
      `
      SELECT
        gm.id AS main_id,
        gm.year,
        gm.poll_start,
        gm.poll_end,
        gc.id AS ge_con_id,
        gp.id AS ge_party_id,
        pu.id AS party_id,
        pu.p_name,
        pu.p_initials,
        pm.id AS member_id,
        pm.pm_name
      FROM ge_main gm
      JOIN ge_con gc ON gc.mainid = gm.id
      JOIN ge_parties gp ON gp.conid = gc.id
      JOIN par_u pu ON pu.id = gp.parid
      LEFT JOIN ge_members gm2 ON gm2.parid = gp.id
      LEFT JOIN pmember pm ON pm.id = gm2.memid
      WHERE gc.constituencyid = ?
      AND NOW() BETWEEN gm.poll_start AND gm.poll_end
    `,
      [user.constituency_id]
    )

    // 3️⃣ No active election
    if (rows.length === 0) {
      return res.json({
        status: "no-election",
        message: "No active election for your constituency"
      })
    }

    // 4️⃣ Check if user already voted
    const [[existingVote]] = await db.query(
      `
      SELECT id
      FROM ge_votes
      WHERE username = ? AND ge_con_id = ?
    `,
      [username, rows[0].ge_con_id]
    )

    if (existingVote) {
      return res.json({
        status: "voted",
        message: "You have already voted"
      })
    }

    // 5️⃣ Shape ballot data
    const parties = {}
    rows.forEach(r => {
      if (!parties[r.ge_party_id]) {
        parties[r.ge_party_id] = {
          gePartyId: r.ge_party_id,
          partyId: r.party_id,
          name: r.p_name,
          initials: r.p_initials,
          members: []
        }
      }

      if (r.member_id) {
        parties[r.ge_party_id].members.push({
          id: r.member_id,
          name: r.pm_name
        })
      }
    })

    res.json({
      status: "open",
      geConId: rows[0].ge_con_id,
      election: {
        id: rows[0].main_id,
        year: rows[0].year,
        poll_start: rows[0].poll_start,
        poll_end: rows[0].poll_end
      },
      constituency: user.area,
      parties: Object.values(parties)
    })
  } catch (err) {
    console.error("VOTE CONTEXT ERROR:", err)
    res.status(500).json({ error: "Failed to load voting context" })
  }
})

app.post("/api/vote", requireAuth, async (req, res) => {
  const { gePartyId, geConId } = req.body
  const username = req.user.username

  if (!gePartyId || !geConId) {
    return res.status(400).json({ error: "Missing vote data" })
  }

  const conn = await db.getConnection()

  try {
    await conn.beginTransaction()

    // 1️⃣ Insert vote record (now stores party choice)
    await conn.query(
      `
      INSERT INTO ge_votes (username, ge_con_id, ge_party_id)
      VALUES (?, ?, ?)
      `,
      [username, geConId, gePartyId]
    )

    // 2️⃣ Increment party votes
    await conn.query(
      `
      UPDATE ge_parties
      SET votes = votes + 1
      WHERE id = ?
      `,
      [gePartyId]
    )

    await conn.commit()

    res.json({ success: true })
  } catch (err) {
    await conn.rollback()

    if (err.code === "ER_DUP_ENTRY") {
      return res.status(400).json({ error: "You have already voted" })
    }

    console.error("VOTE ERROR:", err)
    res.status(500).json({ error: "Voting failed" })
  } finally {
    conn.release()
  }
})

//View GE for citizrns
app.get("/api/my-votes", requireAuth, async (req, res) => {
  try {
    const username = req.user.username

    const [rows] = await db.query(
      `
      SELECT
        gm.id AS geId,
        gm.year,
        gm.poll_start,
        gm.poll_end,
        cu.Constituency AS constituency,
        gv.voted_at,

        pu.p_name AS voted_party_name,
        pu.p_initials AS voted_party_initials,

        gp2.id AS result_party_id,
        pu2.p_name AS result_party_name,
        pu2.p_initials AS result_party_initials,
        gp2.votes AS result_votes

      FROM ge_votes gv
      JOIN ge_con gc ON gc.id = gv.ge_con_id
      JOIN con_u cu ON cu.id = gc.constituencyid
      JOIN ge_main gm ON gm.id = gc.mainid

      JOIN ge_parties gp ON gp.id = gv.ge_party_id
      JOIN par_u pu ON pu.id = gp.parid

      JOIN ge_parties gp2 ON gp2.conid = gc.id
      JOIN par_u pu2 ON pu2.id = gp2.parid

      WHERE gv.username = ?
      ORDER BY gv.voted_at DESC
    `,
      [username]
    )

    if (rows.length === 0) {
      return res.json([])
    }

    const electionMap = {}

    rows.forEach(r => {
      if (!electionMap[r.geId]) {
        electionMap[r.geId] = {
          geId: r.geId,
          year: r.year,
          poll_start: r.poll_start,
          poll_end: r.poll_end,
          constituency: r.constituency,
          votedAt: r.voted_at,
          votedParty: {
            name: r.voted_party_name,
            initials: r.voted_party_initials
          },
          results: []
        }
      }

      electionMap[r.geId].results.push({
        name: r.result_party_name,
        initials: r.result_party_initials,
        votes: r.result_votes
      })
    })

    res.json(Object.values(electionMap))
  } catch (err) {
    console.error("MY VOTES ERROR:", err)
    res.status(500).json({ error: "Failed to fetch vote history" })
  }
})

//Get Citizen for Specific Election
app.get("/api/election/:id/citizens", async (req, res) => {
  try {
    const token = req.cookies.jwtToken
    if (!token) return res.status(401).json({ message: "Unauthorized" })

    const electionId = req.params.id

    const [rows] = await db.query(
      `
      SELECT
        u.username,
        cu.Constituency AS constituency,
        u.created,
        gm.poll_start,

        -- if vote exists → they voted
        CASE 
          WHEN gv.id IS NOT NULL THEN 1
          ELSE 0
        END AS hasVoted

      FROM ge_main gm

      JOIN ge_con gc
        ON gm.id = gc.mainid

      JOIN con_u cu
        ON gc.constituencyid = cu.id

      JOIN userdata u
        ON u.area = cu.Constituency

      LEFT JOIN ge_votes gv
        ON gv.username = u.username
        AND gv.ge_con_id = gc.id

      WHERE gm.id = ?
        AND u.role_name = 'citizen'
        AND u.created < gm.poll_start

      ORDER BY cu.Constituency, u.username
      `,
      [electionId]
    )

    res.json(rows)
  } catch (err) {
    console.error("ELECTION CITIZENS ERROR:", err)
    res.status(500).json({ message: err.message })
  }
})

app.delete("/api/userdata/:username", async (req, res) => {
  try {
    const { username } = req.params

    const [result] = await db.query(
      "DELETE FROM userdata WHERE username = ?",
      [username]
    )

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "User not found" })
    }

    res.json({ message: "User deleted successfully" })
  } catch (err) {
    console.error("DELETE ERROR:", err)
    res.status(500).json({ error: err.message })
  }
})

app.get("/api/ge-dataset/:id", async (req, res) => {
  try {
    const geId = req.params.id

    const [[main]] = await db.query(
      `SELECT id, year, poll_start, poll_end 
       FROM GE_main 
       WHERE id = ?`,
      [geId]
    )

    if (!main) {
      return res.status(404).json({ error: "Dataset not found" })
    }

    const [constituencies] = await db.query(
      `
      SELECT 
        gc.id AS conId,
        cu.Constituency AS name
      FROM GE_Con gc
      JOIN con_u cu ON cu.id = gc.constituencyid
      WHERE gc.mainid = ?
      `,
      [geId]
    )

    for (const con of constituencies) {
      const [parties] = await db.query(
        `
        SELECT 
          gp.id AS gePartyId,
          pu.id AS partyId,
          pu.p_name AS name,
          pu.p_initials AS initials,
          gp.votes
        FROM GE_parties gp
        JOIN par_u pu ON pu.id = gp.parid
        WHERE gp.conid = ?
        `,
        [con.conId]
      )

      con.parties = []

      for (const p of parties) {
        const [members] = await db.query(
          `
          SELECT 
            m.id,
            m.mem_name AS name
          FROM GE_members gm
          JOIN mem_u m ON m.id = gm.memid
          WHERE gm.parid = ?
          `,
          [p.gePartyId]
        )

        con.parties.push({
          ...p,
          members: members.map(m => m.id)
        })
      }
    }

    res.json({
      ...main,
      constituencies
    })

  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Failed to fetch dataset" })
  }
})

app.put("/api/ge-dataset/:id", async (req, res) => {
  const conn = await db.getConnection()

  try {
    const geId = req.params.id
    const { year, poll_start, poll_end, constituencies } = req.body

    await conn.beginTransaction()

    /* Update main */
    await conn.query(
      `UPDATE GE_main 
       SET year=?, poll_start=?, poll_end=? 
       WHERE id=?`,
      [year, poll_start, poll_end, geId]
    )

    /* Delete old relations */
    await conn.query(
      `DELETE FROM GE_members 
       WHERE parid IN (
         SELECT id FROM GE_parties 
         WHERE conid IN (
           SELECT id FROM GE_Con WHERE mainid=?
         )
       )`,
      [geId]
    )

    await conn.query(
      `DELETE FROM GE_parties 
       WHERE conid IN (
         SELECT id FROM GE_Con WHERE mainid=?
       )`,
      [geId]
    )

    await conn.query(
      `DELETE FROM GE_Con WHERE mainid=?`,
      [geId]
    )

    /* Reinsert dataset */
    for (const c of constituencies) {

      const [[conRow]] = await conn.query(
        `SELECT id FROM con_u WHERE Constituency=?`,
        [normalizeConstituency(c.name)]
      )

      const [conRes] = await conn.query(
        `INSERT INTO GE_Con(mainid,constituencyid) VALUES (?,?)`,
        [geId, conRow.id]
      )

      const conId = conRes.insertId

      for (const p of c.parties) {

        const [partyRes] = await conn.query(
          `INSERT INTO GE_parties(conid,parid,votes) VALUES (?,?,0)`,
          [conId, p.id]
        )

        const gePartyId = partyRes.insertId

        for (const memberId of p.members) {
          await conn.query(
            `INSERT INTO GE_members(parid,memid) VALUES (?,?)`,
            [gePartyId, memberId]
          )
        }
      }
    }

    await conn.commit()
    res.json({ success: true })

  } catch (err) {
    await conn.rollback()
    console.error(err)
    res.status(500).json({ error: err.message })
  } finally {
    conn.release()
  }
})

// UPDATE ELECTION
app.put("/api/elections/:id", async (req, res) => {
  const { id } = req.params
  const { poll_start, poll_end } = req.body

  if (!poll_start || !poll_end) {
    return res.status(400).json({ error: "Missing poll dates" })
  }

  try {
    const [rows] = await db.query(
      "SELECT poll_start FROM ge_main WHERE id = ?",
      [id]
    )

    if (rows.length === 0) {
      return res.status(404).json({ error: "Election not found" })
    }

    const existingStart = new Date(rows[0].poll_start)
    const now = new Date()

    // 🚨 Prevent editing if already started
    if (now >= existingStart) {
      return res.status(400).json({
        error: "Cannot edit election that has already started"
      })
    }

    if (new Date(poll_start) >= new Date(poll_end)) {
      return res.status(400).json({
        error: "Poll end must be after poll start"
      })
    }

    await db.query(
      `UPDATE ge_main 
       SET poll_start = ?, poll_end = ?
       WHERE id = ?`,
      [poll_start, poll_end, id]
    )

    res.json({ message: "Election updated successfully" })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Server error" })
  }
})

app.delete("/api/elections/:id", async (req, res) => {
  const { id } = req.params

  try {
    const [rows] = await db.query(
      "SELECT poll_start FROM ge_main WHERE id = ?",
      [id]
    )

    if (rows.length === 0) {
      return res.status(404).json({ error: "Election not found" })
    }

    const existingStart = new Date(rows[0].poll_start)
    const now = new Date()

    // Optional safety rule:
    if (now >= existingStart) {
      return res.status(400).json({
        error: "Cannot delete election that has started"
      })
    }

    await db.query("DELETE FROM ge_main WHERE id = ?", [id])

    res.json({ message: "Election deleted successfully" })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: "Server error" })
  }
})

app.listen(3001, () => {
  console.log("Backend running on http://localhost:3001")
})
