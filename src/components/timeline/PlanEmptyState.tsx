import { MapPin } from "lucide-react";
import { EmptyState } from "../ui/EmptyState";

export function PlanEmptyState() {
  return (
    <EmptyState
      icon={<MapPin size={24} />}
      title="No stops planned yet"
      description="Once the group confirms a few preferences, Tether will start proposing stops here."
    />
  );
}
