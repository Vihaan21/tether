import { Avatar } from "../ui/Avatar";
import { DEMO_MEMBER_NAMES } from "../../data/mockTripData";
import { useMemberProfiles } from "../../hooks/useMemberProfiles";

function displayName(uid: string, profiles: Record<string, string>): string {
  return profiles[uid] ?? DEMO_MEMBER_NAMES[uid] ?? "Traveler";
}

export function MemberAvatars({
  memberIds,
  currentUid,
  onlineUids,
}: {
  memberIds: string[];
  currentUid?: string;
  // Phase 5 stretch #7 (SPEC.md Section 27.4) — "visual polish, not a
  // prerequisite for multiplayer functionality". Optional: omitting it
  // (or passing undefined) renders exactly as before presence existed.
  onlineUids?: Set<string>;
}) {
  const profiles = useMemberProfiles(memberIds);
  const viewingNames = memberIds
    .filter((uid) => uid !== currentUid && (onlineUids?.has(uid) ?? false))
    .map((uid) => displayName(uid, profiles));

  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-text-muted">Members</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {memberIds.map((uid) => {
          const name = displayName(uid, profiles);
          const isOnline = onlineUids?.has(uid) ?? false;
          return (
            <div key={uid} className="flex items-center gap-1.5 rounded-full bg-surface-elevated py-1 pl-1 pr-2.5">
              <span className="relative inline-flex shrink-0">
                <Avatar name={name} size={22} />
                {isOnline && (
                  <span
                    className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-surface-elevated bg-[var(--success)]"
                    aria-hidden="true"
                  />
                )}
              </span>
              <span className="text-xs text-text-secondary">
                {name}
                {uid === currentUid ? " (you)" : ""}
                {isOnline && uid !== currentUid && (
                  <span className="sr-only"> — currently viewing this trip</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {viewingNames.length > 0 && (
        <p className="mt-1.5 text-xs text-text-muted">
          {viewingNames.length === 1
            ? `${viewingNames[0]} is viewing this trip`
            : `${viewingNames.join(", ")} are viewing this trip`}
        </p>
      )}
    </div>
  );
}
