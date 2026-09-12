import { Navigate } from "react-router-dom";
import { DEMO_TRIP_ID } from "../data/mockTripData";

// Redirects into the seeded NYC Weekend trip (Section 10 "Optional /demo route").
export default function DemoPage() {
  return <Navigate to={`/trip/${DEMO_TRIP_ID}`} replace />;
}
