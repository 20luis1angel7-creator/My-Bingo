import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { selectWinMode } from "../game/engine";
import {
  SHARED_ID,
  type SharedCommand,
  type SharedRoom,
  type SharedSeed,
} from "./model";

type StoredRoom = Omit<
  SharedRoom,
  "isHost" | "joined" | "players" | "removed"
> & {
  host: string;
  players: { hash: string; name: string }[];
  removedPlayers?: string[];
};
const queues = new Map<string, Promise<void>>();
export class RoomError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
function directory() {
  return path.join(
    process.env.BINGO_DATA_DIR ?? path.join(process.cwd(), ".data"),
    "rooms",
  );
}

export function roomIdentity(request: Request) {
  const key = "bingo-player";
  const existing = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${key}=`))
    ?.slice(key.length + 1);
  const valid = existing && /^[a-f0-9]{64}$/.test(existing);
  const token = valid ? existing : randomBytes(32).toString("hex");
  return {
    hash: createHash("sha256").update(token).digest("hex"),
    cookie: valid
      ? undefined
      : `${key}=${token}; HttpOnly; SameSite=Lax; Path=/api/rooms; Max-Age=31536000${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`,
  };
}
export function roomResponse(
  data: unknown,
  identity: ReturnType<typeof roomIdentity>,
  status = 200,
) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(identity.cookie ? { "Set-Cookie": identity.cookie } : {}),
    },
  });
}
export async function roomBody(request: Request): Promise<unknown> {
  const origin = request.headers.get("origin");
  if (
    (origin && origin !== new URL(request.url).origin) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new RoomError("Solicitud no permitida.", 403);
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new RoomError("Formato no válido.", 415);
  const reader = request.body?.getReader();
  if (!reader) throw new RoomError("Datos no válidos.", 400);
  const decoder = new TextDecoder();
  let text = "",
    size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        throw new RoomError("Solicitud demasiado grande.", 413);
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new RoomError("Datos no válidos.", 400);
  }
}
export function roomFailure(error: unknown) {
  return Response.json(
    {
      error:
        error instanceof RoomError
          ? error.message
          : "No se pudo conectar con la sala. Inténtalo de nuevo.",
    },
    {
      status: error instanceof RoomError ? error.status : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

function playerId(roomId: string, hash: string) {
  return createHash("sha256").update(`${roomId}:${hash}`).digest("hex");
}
function snapshot(room: StoredRoom, hash: string): SharedRoom {
  return {
    id: room.id,
    name: room.name,
    version: room.version,
    round: room.round,
    drawn: room.drawn,
    winModes: room.winModes,
    players: room.players.map((player) => ({
      id: playerId(room.id, player.hash),
      name: player.name,
      isHost: player.hash === room.host,
    })),
    isHost: room.host === hash,
    joined: room.players.some((player) => player.hash === hash),
    removed: room.removedPlayers?.includes(hash) ?? false,
  };
}
async function persist(room: StoredRoom) {
  const dir = directory();
  await mkdir(dir, { recursive: true });
  const temp = path.join(dir, `.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, JSON.stringify(room), { flag: "wx", mode: 0o600 });
    await rename(temp, path.join(dir, `${room.id}.json`));
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}
async function read(id: string): Promise<StoredRoom> {
  if (!SHARED_ID.test(id)) throw new RoomError("La sala no existe.", 404);
  try {
    return JSON.parse(
      await readFile(path.join(directory(), `${id}.json`), "utf8"),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new RoomError("La sala no existe o ya no está disponible.", 404);
    throw error;
  }
}
export async function createSharedRoom(
  seed: SharedSeed,
  hash: string,
): Promise<SharedRoom> {
  const room: StoredRoom = {
    ...seed,
    id: randomUUID(),
    version: 1,
    round: 1,
    host: hash,
    players: [{ hash, name: "Administrador" }],
  };
  await persist(room);
  return snapshot(room, hash);
}
export async function getSharedRoom(id: string, hash: string) {
  return snapshot(await read(id), hash);
}

export async function commandSharedRoom(
  id: string,
  hash: string,
  command: SharedCommand,
): Promise<SharedRoom> {
  if (!SHARED_ID.test(id)) throw new RoomError("La sala no existe.", 404);
  const task = (queues.get(id) ?? Promise.resolve()).then(async () => {
    const room = await read(id);
    if (command.action === "join") {
      if (room.removedPlayers?.includes(hash))
        throw new RoomError("El administrador te retiró de esta sala.", 403);
      if (room.players.some((player) => player.hash === hash))
        return snapshot(room, hash);
      if (room.players.length >= 100)
        throw new RoomError("La sala alcanzó el límite de 100 jugadores.", 409);
      room.players.push({
        hash,
        name: command.name || `Jugador ${room.players.length}`,
      });
    } else {
      if (room.host !== hash)
        throw new RoomError(
          "Solo el administrador puede controlar esta partida.",
          403,
        );
      if (command.version !== room.version)
        throw new RoomError(
          "La sala cambió. Se actualizará antes de tu próximo intento.",
          409,
        );
      if (command.action === "draw") {
        const called = new Set(room.drawn);
        const remaining = Array.from({ length: 75 }, (_, i) => i + 1).filter(
          (number) => !called.has(number),
        );
        if (!remaining.length)
          throw new RoomError("Ya salieron los 75 números.", 409);
        room.drawn.push(remaining[randomInt(remaining.length)]);
      } else if (command.action === "reset") {
        room.drawn = [];
        room.round++;
      } else if (command.action === "mode")
        room.winModes = selectWinMode(
          room.winModes,
          command.mode,
          command.checked,
        );
      else {
        const target = room.players.find(
          (player) => playerId(room.id, player.hash) === command.playerId,
        );
        if (!target)
          throw new RoomError("Ese usuario ya no está en la sala.", 404);
        if (command.action === "rename-player") target.name = command.name;
        else {
          if (target.hash === room.host)
            throw new RoomError(
              "No puedes eliminar al administrador de la sala.",
              403,
            );
          room.players = room.players.filter((player) => player !== target);
          room.removedPlayers = [...(room.removedPlayers ?? []), target.hash];
        }
      }
    }
    room.version++;
    await persist(room);
    return snapshot(room, hash);
  });
  const completed = task.then(
    () => {},
    () => {},
  );
  queues.set(id, completed);
  try {
    return await task;
  } finally {
    if (queues.get(id) === completed) queues.delete(id);
  }
}
