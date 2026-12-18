"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";
import { RoomActions } from "./room-actions";
import { DEFAULT_WIN_MODES, type CardCollection } from "../game/engine";
import { rememberSharedRoom, type Room } from "../game/rooms";
import { fetchRoom } from "./use-shared-room";
import type { SharedRoom } from "./model";

export function LocalRoomActions({
  room,
  collection,
  onBusyChange,
}: {
  room: Room;
  collection: CardCollection;
  onBusyChange: (busy: boolean) => void;
}) {
  const router = useRouter();
  const published = useRef<SharedRoom | null>(null);
  async function prepareLink() {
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
    return `${window.location.origin}/compartir/${shared.id}`;
  }
  return (
    <RoomActions
      players={[{ name: "Tú", isHost: room.mode === "full" }]}
      getLink={room.mode === "full" ? prepareLink : undefined}
      onBusyChange={onBusyChange}
      onCopied={() => {
        if (published.current)
          router.push(`/compartir/${published.current.id}`);
      }}
    />
  );
}
