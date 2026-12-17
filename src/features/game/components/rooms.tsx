"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, useState } from "react";
import { ArrowRight, LayoutGrid, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { restoreCollection } from "../engine";
import {
  MAIN_ROOM,
  readRooms,
  deleteRoom,
  roomStorageKey,
  type Room,
} from "../rooms";

type RoomSummary = Room & { count: number | null };
type State = { rooms: RoomSummary[] | null; error: string };

export function Rooms() {
  const [state, update] = useReducer(
    (state: State, next: Partial<State>) => ({ ...state, ...next }),
    { rooms: null, error: "" },
  );
  const [pendingRoom, setPendingRoom] = useState<Room | null>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (pendingRoom) confirmation.current?.showModal();
    else confirmation.current?.close();
  }, [pendingRoom]);

  function confirmDelete() {
    if (!pendingRoom) return;
    try {
      const rooms = deleteRoom(pendingRoom.id);
      update({
        rooms: rooms.map((room) => ({
          ...room,
          count: state.rooms?.find((old) => old.id === room.id)?.count ?? null,
        })),
        error: "",
      });
    } catch {
      update({ error: "No se pudo eliminar la sala. Inténtalo de nuevo." });
    }
    setPendingRoom(null);
  }
  useEffect(() => {
    try {
      const rooms = readRooms().map((room) => {
        const saved = localStorage.getItem(roomStorageKey(room.id));
        let count: number | null = null;
        if (saved) {
          try {
            count = restoreCollection(JSON.parse(saved))?.cards.length ?? null;
          } catch {
            /* Keep the room accessible for recovery. */
          }
        }
        return { ...room, count };
      });
      update({ rooms });
    } catch {
      update({
        error:
          "No pudimos recuperar las salas. Recarga la página para intentarlo de nuevo.",
      });
    }
  }, []);

  return (
    <div>
      <Link
        href="/salas/crear"
        className="mb-8 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"
      >
        <Plus aria-hidden="true" className="size-4" /> Crear sala
      </Link>
      {state.error && (
        <p
          role="alert"
          className="mb-5 rounded-xl bg-amber-100 p-4 text-sm text-amber-950 dark:bg-amber-950/60 dark:text-amber-200"
        >
          {state.error}
        </p>
      )}
      {!state.rooms && !state.error && <p role="status">Cargando tus salas…</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {state.rooms?.map((room) => (
          <article
            key={room.id}
            className="group rounded-2xl border bg-card p-6 shadow-sm transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            <div className="mb-5 flex items-center justify-between gap-3">
              <LayoutGrid
                aria-hidden="true"
                className="size-9 rounded-lg bg-primary/10 p-2 text-primary"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                aria-label={`Eliminar sala: ${room.name}`}
                title="Eliminar sala"
                onClick={() => setPendingRoom(room)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
            <Link
              href={
                room.sharedId
                  ? `/compartir/${room.sharedId}`
                  : room.id === MAIN_ROOM.id
                    ? "/jugar"
                    : `/jugar/${room.id}`
              }
              className="block rounded-lg focus-visible:outline-2 focus-visible:outline-primary"
            >
              <h2 className="break-words text-xl font-bold">{room.name}</h2>
              <p className="mt-2 text-xs font-semibold text-primary">
                {room.mode === "full" ? "Partida completa" : "Solo cartones"}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {room.count === null
                  ? "Lista para jugar"
                  : `${room.count} ${room.count === 1 ? "cartón guardado" : "cartones guardados"}`}
              </p>
              {room.id === MAIN_ROOM.id && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Aquí están los cartones que ya tenías.
                </p>
              )}
              <span className="mt-6 flex items-center gap-2 text-sm font-semibold text-primary">
                Entrar a la sala{" "}
                <ArrowRight aria-hidden="true" className="size-4" />
              </span>
            </Link>
          </article>
        ))}
      </div>
      {state.rooms?.length === 0 && (
        <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground">
          No tienes salas. Crea una para añadir tus cartones.
        </p>
      )}
      <dialog
        ref={confirmation}
        aria-labelledby="delete-room-title"
        aria-describedby="delete-room-description"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
        onCancel={(event) => {
          event.preventDefault();
          setPendingRoom(null);
        }}
      >
        <h2 id="delete-room-title" className="text-lg font-bold">
          ¿Quieres eliminar esta sala?
        </h2>
        <p
          id="delete-room-description"
          className="mt-3 break-words text-sm text-muted-foreground"
        >
          Se eliminará «{pendingRoom?.name}» junto con sus cartones y marcas.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            autoFocus
            onClick={() => setPendingRoom(null)}
          >
            No
          </Button>
          <Button type="button" variant="destructive" onClick={confirmDelete}>
            Sí
          </Button>
        </div>
      </dialog>
      <p className="mt-6 text-xs text-muted-foreground">
        Cada sala guarda sus propios cartones, marcas y opciones para ganar en
        este navegador.
      </p>
    </div>
  );
}
