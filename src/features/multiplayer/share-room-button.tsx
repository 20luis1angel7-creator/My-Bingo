"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_WIN_MODES, type CardCollection } from "../game/engine";
import { rememberSharedRoom, type Room } from "../game/rooms";
import { fetchRoom } from "./use-shared-room";
import type { SharedRoom } from "./model";

export function ShareRoomButton({
  room,
  collection,
  onBusyChange,
}: {
  room: Room;
  collection: CardCollection;
  onBusyChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const published = useRef<SharedRoom | null>(null);
  async function share() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      if (!published.current)
        published.current = await fetchRoom("/api/rooms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: room.name,
            drawn: collection.drawn ?? [],
            winModes: collection.winModes ?? DEFAULT_WIN_MODES,
          }),
        });
      const shared = published.current;
      rememberSharedRoom(shared.id, shared.name, room.id);
      router.push(`/compartir/${shared.id}`);
    } catch {
      saving.current = false;
      setBusy(false);
      onBusyChange(false);
      setError("No se pudo preparar el enlace. Inténtalo de nuevo.");
    }
  }
  return (
    <div className="mb-6">
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={busy}
        onClick={share}
      >
        <Share2 aria-hidden="true" />
        {busy ? "Preparando enlace…" : "Compartir sala"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
