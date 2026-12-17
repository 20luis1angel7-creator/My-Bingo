import { validateCommand } from "@/features/multiplayer/model";
import {
  commandSharedRoom,
  getSharedRoom,
  RoomError,
  roomBody,
  roomFailure,
  roomIdentity,
  roomResponse,
} from "@/features/multiplayer/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ roomId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const { roomId } = await context.params;
    const identity = roomIdentity(request);
    return roomResponse(await getSharedRoom(roomId, identity.hash), identity);
  } catch (error) {
    return roomFailure(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    const { roomId } = await context.params;
    const command = validateCommand(await roomBody(request));
    if (!command) throw new RoomError("Acción no válida.", 400);
    const identity = roomIdentity(request);
    return roomResponse(
      await commandSharedRoom(roomId, identity.hash, command),
      identity,
    );
  } catch (error) {
    return roomFailure(error);
  }
}
