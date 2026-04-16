import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./tailwind.css"
import { BrowserRouter, Routes, Route } from "react-router-dom"
import Login from "./login.jsx"
import Home from "./home.jsx"
import Map from "./map.jsx"
import AccManage from "./accManage.jsx"
import GeCreate from "./geCreate.jsx"
import Vote from "./vote.jsx"
import ViewGE from "./viewGE.jsx"

function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/home" element={<Home />} />
        <Route path="/map" element={<Map />} />
        <Route path="/accManage" element={<AccManage />} />
        <Route path="/geCreate" element={<GeCreate />} />
        <Route path="/vote" element={<Vote />} />
        <Route path="/viewge" element={<ViewGE />} />
      </Routes>
    </BrowserRouter>
  )
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AppRouter />
  </StrictMode>
)
