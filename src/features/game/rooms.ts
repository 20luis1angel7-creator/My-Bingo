import { STORAGE_KEY } from "./engine";

export type RoomMode = "cards" | "full";
export type Room = {
  id: string;
  name: string;
  mode?: RoomMode;
  sharedId?: string;
};
export const ROOM_MODES = [
  {
    value: "cards",
    label: "Solo cartones",
    description:
      "Guarda tus cartones y marca los números de una partida externa.",
  },
  {
    value: "full",
    label: "Partida completa",
    description:
      "Administra el sorteo: genera números sin repetir y marca tus cartones automáticamente.",
  },
] as const;
export const ROOMS_KEY = "bingo-web-rooms-v1";
export const MAIN_ROOM: Room = { id: "principal", name: "Sala principal" };

export function roomStorageKey(id: string) {
  return id === MAIN_ROOM.id ? STORAGE_KEY : `${STORAGE_KEY}-room-${id}`;
}

export function restoreRooms(value: unknown): Room[] | null {
  if (!Array.isArray(value)) return null;
  const ids = new Set<string>();
  const rooms: Room[] = [];
  for (const room of value) {
    if (
      !room ||
      typeof room !== "object" ||
      typeof room.id !== "string" ||
      !/^[a-zA-Z0-9-]+$/.test(room.id) ||
      typeof room.name !== "string" ||
      !room.name.trim() ||
      room.name.length > 60 ||
      (room.mode !== undefined &&
        room.mode !== "cards" &&
        room.mode !== "full") ||
      (room.sharedId !== undefined &&
        (typeof room.sharedId !== "string" ||
          !/^[a-f0-9-]{36}$/.test(room.sharedId) ||
          room.mode !== "full"))
    )
      return null;
    if (ids.has(room.id)) return null;
    ids.add(room.id);
    rooms.push(
      room.id === MAIN_ROOM.id
        ? MAIN_ROOM
        : {
            id: room.id,
            name: room.name.trim(),
            ...(room.mode ? { mode: room.mode } : {}),
            ...(room.sharedId ? { sharedId: room.sharedId } : {}),
          },
    );
  }
  return rooms;
}

export function readRooms(): Room[] {
  const saved = localStorage.getItem(ROOMS_KEY);
  if (!saved) return [MAIN_ROOM];
  const rooms = restoreRooms(JSON.parse(saved));
  if (!rooms) throw new Error("Invalid rooms");
  return rooms;
}

export function createRoom(name: string, mode: RoomMode): Room {
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed.length > 60 ||
    !ROOM_MODES.some((entry) => entry.value === mode)
  )
    throw new Error("Invalid room");
  const rooms = readRooms();
  const room: Room = {
    id: `sala-${crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join("-")}`,
    name: trimmed,
    mode,
  };
  const key = roomStorageKey(room.id);
  if (
    rooms.some((entry) => entry.id === room.id) ||
    localStorage.getItem(key) !== null
  )
    throw new Error("Room already exists");
  localStorage.setItem(
    key,
    JSON.stringify({
      version: 3,
      cards: [],
      ...(mode === "full" ? { drawn: [] } : {}),
    }),
  );
  try {
    localStorage.setItem(ROOMS_KEY, JSON.stringify([...rooms, room]));
  } catch (error) {
    localStorage.removeItem(key);
    throw error;
  }
  return room;
}

export function deleteRoom(id: string): Room[] {
  const rooms = readRooms().filter((room) => room.id !== id);
  const key = roomStorageKey(id);
  const saved = localStorage.getItem(key);
  localStorage.removeItem(key);
  try {
    localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms));
  } catch (error) {
    if (saved !== null) localStorage.setItem(key, saved);
    throw error;
  }
  return rooms;
}

export function rememberSharedRoom(
  sharedId: string,
  name: string,
  localId?: string,
): Room {
  if (!/^[a-f0-9-]{36}$/.test(sharedId) || !name.trim() || name.length > 60)
    throw new Error("Invalid shared room");
  const rooms = readRooms();
  const existing = rooms.find((room) => room.sharedId === sharedId);
  if (existing) return existing;
  const original = localId
    ? rooms.find((room) => room.id === localId && room.mode === "full")
    : undefined;
  if (localId && !original) throw new Error("Local room not found");
  const room: Room = {
    ...(original ?? { id: `online-${sharedId}` }),
    name,
    mode: "full",
    sharedId,
  };
  localStorage.setItem(
    ROOMS_KEY,
    JSON.stringify(
      original
        ? rooms.map((entry) => (entry.id === original.id ? room : entry))
        : [...rooms, room],
    ),
  );
  return room;
}
