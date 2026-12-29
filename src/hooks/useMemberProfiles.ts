import { useEffect, useState } from "react";
import { onSnapshot } from "firebase/firestore";
import { userDoc } from "../lib/firestore";
import { DEMO_MEMBER_NAMES } from "../data/mockTripData";

export function useMemberProfiles(memberIds: string[]): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({});

  const key = memberIds.join(",");

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (ids.length === 0) {
      setNames({});
      return;
    }

    const next: Record<string, string> = {};
    for (const uid of ids) {
      if (DEMO_MEMBER_NAMES[uid]) next[uid] = DEMO_MEMBER_NAMES[uid];
    }
    setNames(next);

    const unsubs = ids.filter((uid) => !DEMO_MEMBER_NAMES[uid]).map((uid) =>
      onSnapshot(userDoc(uid), (snap) => {
        const name = snap.data()?.name;
        if (typeof name === "string" && name.trim()) {
          setNames((prev) => ({ ...prev, [uid]: name }));
        }
      }, () => undefined),
    );
    return () => unsubs.forEach((u) => u());
  }, [key]);

  return names;
}
