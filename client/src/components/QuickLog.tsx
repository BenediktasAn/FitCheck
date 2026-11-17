import { useState } from "react";
import type { ActivityKind } from "@fitcheck/shared";
import { api, errorMessage } from "../lib/api";
import { useToast } from "../context/ToastContext";

const ITEMS: { kind: ActivityKind; label: string; message: string }[] = [
  { kind: "HYDRATION", label: "I drank water", message: "Nice, keep sipping!" },
  { kind: "STANDING", label: "I stood up", message: "Great, your back thanks you." },
  { kind: "BREAK", label: "I took a break", message: "Rested and ready." }
];

export function QuickLog({ onLogged, kinds }: { onLogged?: () => void; kinds?: ActivityKind[] }) {
  const toast = useToast();
  const [busy, setBusy] = useState<ActivityKind | null>(null);

  async function log(kind: ActivityKind, message: string) {
    setBusy(kind);
    try {
      const res = await api.logActivity(kind);
      toast("success", `+${res.activity.points} points`, message);
      onLogged?.();
    } catch (err) {
      toast("info", "Not logged", errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="quick-log">
      {ITEMS.filter((i) => !kinds || kinds.includes(i.kind)).map((item) => (
        <button key={item.kind} className="btn" disabled={busy !== null} onClick={() => log(item.kind, item.message)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}
