import {
  DEFAULT_WIN_MODES,
  normalizeWinModes,
  WIN_MODE_OPTIONS,
  type WinMode,
} from "../game/engine";

export type SharedRoom = {
  id: string;
  name: string;
  version: number;
  round: number;
  drawn: number[];
  winModes: WinMode[];
  players: { id?: string; name: string; isHost: boolean }[];
  isHost: boolean;
  joined: boolean;
  removed: boolean;
};
export type SharedSeed = { name: string; drawn: number[]; winModes: WinMode[] };
export type SharedCommand =
  | { action: "join"; name: string }
  | { action: "draw"; version: number }
  | { action: "reset"; version: number }
  | { action: "rename-player"; version: number; playerId: string; name: string }
  | { action: "remove-player"; version: number; playerId: string }
  | { action: "mode"; version: number; mode: WinMode; checked: boolean };

export const SHARED_ID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function validateSeed(value: unknown): SharedSeed | null {
  if (!value || typeof value !== "object") return null;
  const seed = value as SharedSeed;
  if (
    typeof seed.name !== "string" ||
    !seed.name.trim() ||
    seed.name.trim().length > 60
  )
    return null;
  const drawn = seed.drawn ?? [];
  const modes = seed.winModes ?? DEFAULT_WIN_MODES;
  if (
    !Array.isArray(drawn) ||
    drawn.length > 75 ||
    new Set(drawn).size !== drawn.length ||
    drawn.some((n) => !Number.isInteger(n) || n < 1 || n > 75)
  )
    return null;
  if (
    !Array.isArray(modes) ||
    modes.some((mode) => !WIN_MODE_OPTIONS.some(([value]) => value === mode))
  )
    return null;
  return {
    name: seed.name.trim(),
    drawn: [...drawn],
    winModes: normalizeWinModes(modes),
  };
}

export function validateCommand(value: unknown): SharedCommand | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.action === "join") {
    if (input.name !== undefined && typeof input.name !== "string") return null;
    const name = typeof input.name === "string" ? input.name.trim() : "";
    return name.length <= 40 ? { action: "join", name } : null;
  }
  if (!Number.isSafeInteger(input.version) || (input.version as number) < 1)
    return null;
  if (input.action === "draw" || input.action === "reset")
    return { action: input.action, version: input.version as number };
  if (
    (input.action === "rename-player" || input.action === "remove-player") &&
    typeof input.playerId === "string" &&
    /^[a-f0-9]{64}$/.test(input.playerId)
  ) {
    if (input.action === "remove-player")
      return {
        action: input.action,
        version: input.version as number,
        playerId: input.playerId,
      };
    if (
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.trim().length > 40
    )
      return null;
    return {
      action: input.action,
      version: input.version as number,
      playerId: input.playerId,
      name: input.name.trim(),
    };
  }
  if (
    input.action === "mode" &&
    WIN_MODE_OPTIONS.some(([mode]) => mode === input.mode) &&
    typeof input.checked === "boolean"
  )
    return {
      action: "mode",
      version: input.version as number,
      mode: input.mode as WinMode,
      checked: input.checked,
    };
  return null;
}
