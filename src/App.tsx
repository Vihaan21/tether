import { Routes, Route } from "react-router-dom";
import LoginPage from "./routes/LoginPage";
import TripPage from "./routes/TripPage";
import DemoPage from "./routes/DemoPage";

// Route skeleton per docs/SPEC.md Section 10. Owned by the `frontend`
// subagent from here on; this file only wires up the primary routes.
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LoginPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/trip/:tripId" element={<TripPage />} />
      <Route path="/demo" element={<DemoPage />} />
    </Routes>
  );
}
