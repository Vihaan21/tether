import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./lib/auth";
import LoginPage from "./routes/LoginPage";
import HomePage from "./routes/HomePage";
import TripPage from "./routes/TripPage";
import DemoPage from "./routes/DemoPage";
import { SkeletonList } from "./components/ui/Skeleton";

function Root() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="p-6">
        <SkeletonList rows={4} />
      </div>
    );
  }
  return user ? <HomePage /> : <LoginPage />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Root />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/trip/:tripId" element={<TripPage />} />
      <Route path="/demo" element={<DemoPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
