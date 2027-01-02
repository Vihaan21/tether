import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Notices } from "./components/ui/Notices";
import { useAuth } from "./lib/auth";
import LandingPage from "./routes/LandingPage";

const HomePage = lazy(() => import("./routes/HomePage"));
const LoginPage = lazy(() => import("./routes/LoginPage"));
const TripPage = lazy(() => import("./routes/TripPage"));

function Root() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return user ? <HomePage user={user} /> : <LandingPage />;
}

export default function App() {
  return (
    <>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Root />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/demo" element={<Navigate to="/trip/demo" replace />} />
          <Route path="/trip/:tripId" element={<TripPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Notices />
    </>
  );
}
