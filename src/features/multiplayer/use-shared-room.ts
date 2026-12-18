"use client";

import { useEffect, useReducer, useRef } from "react";
import type { SharedRoom } from "./model";
import type { WinMode } from "../game/engine";

type State = {
  room: SharedRoom | null;
  connecting: boolean;
  connectionError: string;
  error: string;
  busy: boolean;
};
export async function fetchRoom(
  url: string,
  options?: RequestInit,
): Promise<SharedRoom> {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error ?? "No se pudo conectar con la sala.");
  return data;
}

export function useSharedRoom(id: string) {
  const [state, update] = useReducer(
    (state: State, next: Partial<State>) => {
      if (next.room && state.room) {
        if (
          next.room.version < state.room.version ||
          (next.room.version === state.room.version &&
            next.room.joined === state.room.joined &&
            next.room.removed === state.room.removed &&
            next.room.isHost === state.room.isHost)
        )
          next = { ...next, room: state.room };
      }
      return { ...state, ...next };
    },
    {
      room: null,
      connecting: true,
      connectionError: "",
      error: "",
      busy: false,
    },
  );
  const inFlight = useRef(false);
  const mutation = useRef<AbortController | null>(null);
  const [attempt, retry] = useReducer((value: number) => value + 1, 0);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    const url = `/api/rooms/${id}`;
    async function poll() {
      if (disposed || document.hidden) return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const room = await fetchRoom(url, { signal: current.signal });
        if (!disposed && !current.signal.aborted)
          update({ room, connecting: false, connectionError: "" });
      } catch (error) {
        if (!disposed && !current.signal.aborted)
          update({
            connecting: false,
            connectionError:
              error instanceof Error
                ? error.message
                : "Se perdió la conexión. Intentando reconectar…",
          });
      } finally {
        if (!disposed && !current.signal.aborted && !document.hidden)
          timer = setTimeout(poll, 2000);
      }
    }
    function visibility() {
      clearTimeout(timer);
      controller?.abort();
      if (!document.hidden) void poll();
    }
    void poll();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
      mutation.current?.abort();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [id, attempt]);

  async function command(
    action:
      "join" | "draw" | "reset" | "mode" | "rename-player" | "remove-player",
    details: Record<string, unknown> = {},
  ) {
    if (inFlight.current || !state.room) return false;
    inFlight.current = true;
    const controller = new AbortController();
    mutation.current = controller;
    update({ busy: true, error: "" });
    try {
      const room = await fetchRoom(`/api/rooms/${id}`, {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          version: state.room.version,
          ...details,
        }),
      });
      update({ room, connectionError: "" });
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        update({
          error:
            error instanceof Error
              ? error.message
              : "No se pudo guardar el cambio.",
        });
        try {
          update({
            room: await fetchRoom(`/api/rooms/${id}`, {
              signal: controller.signal,
            }),
          });
        } catch {
          /* The polling loop reconnects. */
        }
      }
      return false;
    } finally {
      inFlight.current = false;
      if (!controller.signal.aborted) update({ busy: false });
    }
  }
  return {
    ...state,
    retry,
    join: (name: string) => command("join", { name }),
    renamePlayer: (playerId: string, name: string) =>
      command("rename-player", { playerId, name }),
    removePlayer: (playerId: string) => command("remove-player", { playerId }),
    draw: () => {
      void command("draw");
    },
    reset: () => {
      void command("reset");
    },
    selectMode: (mode: WinMode, checked: boolean) => {
      void command("mode", { mode, checked });
    },
  };
}
