import { validateSeed } from "@/features/multiplayer/model";
import {
  createSharedRoom,
  RoomError,
  roomBody,
  roomFailure,
  roomIdentity,
  roomResponse,
} from "@/features/multiplayer/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    const seed = validateSeed(await roomBody(request));
    if (!seed)
      throw new RoomError("Revisa el nombre y los datos de la sala.", 400);
    const identity = roomIdentity(request);
    return roomResponse(
      await createSharedRoom(seed, identity.hash),
      identity,
      201,
    );
  } catch (error) {
    return roomFailure(error);
  }
}
