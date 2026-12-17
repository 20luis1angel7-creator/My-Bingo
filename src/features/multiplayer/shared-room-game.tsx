"use client";

import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import { Copy, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BingoGame } from "../game/components/bingo-game";
import { rememberSharedRoom, roomStorageKey } from "../game/rooms";
import { useSharedRoom } from "./use-shared-room";

export function SharedRoomGame({ id }: { id: string }) {
  const shared = useSharedRoom(id);
  const [name, setName] = useState("");
  const [local, updateLocal] = useReducer(
    (
      state: { key: string; error: string; url: string },
      next: Partial<typeof state>,
    ) => ({ ...state, ...next }),
    { key: "", error: "", url: "" },
  );
  const [copyStatus, setCopyStatus] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const joined = shared.room?.joined;
  const roomName = shared.room?.name;
  useEffect(() => {
    updateLocal({ url: `${window.location.origin}/compartir/${id}` });
    if (!joined || !roomName) return;
    try {
      const room = rememberSharedRoom(id, roomName);
      updateLocal({ key: roomStorageKey(room.id), error: "" });
    } catch {
      updateLocal({
        error: "No se pudieron guardar tus cartones en este navegador.",
      });
    }
  }, [id, joined, roomName]);

  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(local.url);
      setCopyStatus("Enlace copiado.");
    } catch {
      input.current?.select();
      setCopyStatus("Selecciona y copia el enlace para compartirlo.");
    }
  }
  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await shared.join(name);
  }
  if (!shared.room)
    return (
      <div className="py-8">
        <p role="status">
          {shared.connecting
            ? "Conectando con la sala…"
            : shared.connectionError}
        </p>
        {!shared.connecting && (
          <Button className="mt-3" variant="outline" onClick={shared.retry}>
            Reintentar
          </Button>
        )}
      </div>
    );
  const room = shared.room;
  return (
    <>
      <h1 className="mt-5 break-words text-3xl font-extrabold">{room.name}</h1>
      <p className="mb-6 mt-3 text-sm text-muted-foreground">
        Sala compartida · {room.isHost ? "Eres el administrador" : "Jugador"} ·
        Partida {room.round}
      </p>
      {shared.connectionError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border p-3 text-sm text-destructive"
        >
          {shared.connectionError} Los números se actualizarán al reconectar.
        </p>
      )}
      {shared.error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {shared.error}
        </p>
      )}
      {!room.joined ? (
        <form
          onSubmit={join}
          className="max-w-md space-y-4 rounded-2xl border bg-card p-5"
        >
          <h2 className="text-lg font-bold">Únete a la partida</h2>
          <label className="block text-sm font-semibold">
            Tu nombre (opcional)
            <input
              value={name}
              maxLength={40}
              disabled={shared.busy}
              onChange={(event) => setName(event.target.value)}
              className="mt-2 block h-11 w-full rounded-lg border bg-background px-3"
              placeholder="¿Cómo te llamas?"
            />
          </label>
          <p className="text-sm text-muted-foreground">
            Jugarás con tus propios cartones y los mismos números que los demás
            participantes.
          </p>
          <Button type="submit" className="h-11" disabled={shared.busy}>
            {shared.busy ? "Entrando…" : "Entrar a la sala"}
          </Button>
        </form>
      ) : (
        <>
          <div className="mb-6 rounded-2xl border bg-card p-4">
            <label className="block text-sm font-semibold">
              Enlace para invitar jugadores
              <input
                ref={input}
                readOnly
                value={local.url}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-2 block h-11 w-full rounded-lg border bg-background px-3 text-sm font-normal"
              />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={copy}>
                <Copy aria-hidden="true" />
                Copiar enlace
              </Button>
              <span role="status" className="text-sm text-muted-foreground">
                {copyStatus}
              </span>
            </div>
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-semibold">
                <Users aria-hidden="true" className="mr-2 inline size-4" />
                {room.players.length} participantes registrados
              </summary>
              <ul className="mt-2 flex flex-wrap gap-2">
                {room.players.map((player, index) => (
                  <li key={index} className="rounded-lg bg-muted px-3 py-1">
                    {player.name}
                    {player.isHost ? " · Administrador" : ""}
                  </li>
                ))}
              </ul>
            </details>
          </div>
          {local.error && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {local.error}
            </p>
          )}
          {local.key && (
            <BingoGame
              key={local.key}
              storageKey={local.key}
              fullGame
              shared={{
                room,
                busy: shared.busy || !!shared.connectionError,
                onDraw: shared.draw,
                onReset: shared.reset,
                onMode: shared.selectMode,
              }}
            />
          )}
        </>
      )}
    </>
  );
}
