"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Pencil, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SharedRoom } from "./model";

export function RoomActions({
  players,
  getLink,
  onBusyChange,
  onCopied,
  managing = false,
  managementBusy = false,
  onRenamePlayer,
  onRemovePlayer,
}: {
  players: SharedRoom["players"];
  getLink?: () => string | Promise<string>;
  onBusyChange?: (busy: boolean) => void;
  onCopied?: () => void;
  managing?: boolean;
  managementBusy?: boolean;
  onRenamePlayer?: (id: string, name: string) => Promise<boolean>;
  onRemovePlayer?: (id: string) => Promise<boolean>;
}) {
  const [panel, setPanel] = useState<"users" | "link" | null>(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const copying = useRef(false);
  const [selected, setSelected] = useState<{
    id: string;
    action: "edit" | "remove";
    name: string;
  } | null>(null);
  const [userError, setUserError] = useState("");
  const [working, setWorking] = useState(false);
  const changing = useRef(false);
  const disabled = managementBusy || working;
  useEffect(() => {
    if (panel) {
      if (!dialog.current?.open) dialog.current?.showModal();
      if (panel === "link") input.current?.select();
    } else dialog.current?.close();
  }, [panel]);

  function close() {
    if (changing.current) return;
    if (panel === "link") onCopied?.();
    setPanel(null);
    setSelected(null);
    setUserError("");
  }

  async function changePlayer() {
    if (!selected || changing.current || !managing || managementBusy) return;
    changing.current = true;
    setWorking(true);
    setUserError("");
    try {
      const success =
        selected.action === "edit"
          ? await onRenamePlayer?.(selected.id, selected.name.trim())
          : await onRemovePlayer?.(selected.id);
      if (!success)
        setUserError(
          "No se pudo guardar el cambio. Revisa la lista e inténtalo de nuevo.",
        );
      else setSelected(null);
    } catch {
      setUserError("No se pudo guardar el cambio. Inténtalo de nuevo.");
    } finally {
      changing.current = false;
      setWorking(false);
    }
  }
  async function copy() {
    if (!getLink || copying.current) return;
    copying.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setStatus("");
    try {
      const url = await getLink();
      try {
        if (!navigator.clipboard) throw new Error();
        await navigator.clipboard.writeText(url);
        setStatus("Enlace copiado.");
        onCopied?.();
      } catch {
        setLink(url);
        setPanel("link");
      }
    } catch {
      setStatus("No se pudo preparar el enlace. Inténtalo de nuevo.");
    } finally {
      copying.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <div className="relative flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11"
        aria-label="Ver usuarios de la sala"
        title="Ver usuarios"
        onClick={() => setPanel("users")}
        disabled={busy}
      >
        <Users aria-hidden="true" className="size-5" />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11"
        aria-label={busy ? "Preparando enlace" : "Copiar enlace de la sala"}
        title={getLink ? "Copiar enlace" : "Disponible en partidas completas"}
        disabled={busy || !getLink}
        onClick={copy}
      >
        <Copy aria-hidden="true" className="size-5" />
      </Button>
      <span role="status" className="sr-only">
        {status}
      </span>
      {status && (
        <span
          className="absolute right-0 top-full mt-1 w-52 text-right text-xs text-muted-foreground"
          aria-hidden="true"
        >
          {status}
        </span>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="room-actions-title"
        className="m-auto max-h-[80dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="room-actions-title" className="text-lg font-bold">
            {panel === "link" ? "Enlace de la sala" : "Usuarios de la sala"}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9"
            aria-label="Cerrar ventana"
            onClick={close}
            disabled={working}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
        {panel === "users" ? (
          <>
            <p className="mb-4 text-sm text-muted-foreground">
              {players.length}{" "}
              {players.length === 1
                ? "participante registrado"
                : "participantes registrados"}
            </p>
            <ul className="space-y-2">
              {players.map((player, index) => (
                <li
                  key={player.id ?? index}
                  className="rounded-lg bg-muted px-3 py-2 text-sm"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 break-words">
                      {player.name}
                      {player.isHost ? " · Administrador" : ""}
                    </span>
                    {managing && player.id && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-primary"
                          disabled={disabled}
                          title="Modificar usuario"
                          aria-label={`Modificar usuario ${player.name}`}
                          onClick={() => {
                            setUserError("");
                            setSelected({
                              id: player.id!,
                              name: player.name,
                              action: "edit",
                            });
                          }}
                        >
                          <Pencil aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-destructive"
                          disabled={disabled || player.isHost}
                          title={
                            player.isHost
                              ? "El administrador no se puede eliminar"
                              : "Eliminar usuario de la sala"
                          }
                          aria-label={`Eliminar usuario ${player.name}`}
                          onClick={() => {
                            setUserError("");
                            setSelected({
                              id: player.id!,
                              name: player.name,
                              action: "remove",
                            });
                          }}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                  {selected && selected.id === player.id && (
                    <div className="mt-3 border-t pt-3">
                      {selected.action === "edit" ? (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            void changePlayer();
                          }}
                          className="space-y-3"
                        >
                          <label className="block font-medium">
                            Nombre del usuario
                            <input
                              autoFocus
                              value={selected.name}
                              onChange={(event) =>
                                setSelected({
                                  ...selected,
                                  name: event.target.value,
                                })
                              }
                              maxLength={40}
                              required
                              disabled={disabled}
                              className="mt-2 block h-10 w-full rounded-lg border bg-background px-3 font-normal"
                            />
                          </label>
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={disabled}
                              onClick={() => {
                                setSelected(null);
                                setUserError("");
                              }}
                            >
                              Cancelar
                            </Button>
                            <Button
                              type="submit"
                              disabled={disabled || !selected.name.trim()}
                            >
                              {working ? "Guardando…" : "Guardar"}
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <p className="break-words">
                            ¿Quieres eliminar a {player.name} de esta sala?
                          </p>
                          <div className="mt-3 flex justify-end gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={disabled}
                              onClick={() => {
                                setSelected(null);
                                setUserError("");
                              }}
                            >
                              No
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              disabled={disabled}
                              onClick={() => void changePlayer()}
                            >
                              {working ? "Eliminando…" : "Sí"}
                            </Button>
                          </div>
                        </>
                      )}
                      {userError && (
                        <p
                          role="alert"
                          className="mt-2 text-sm text-destructive"
                        >
                          {userError}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground">
              El navegador no permitió copiar automáticamente. Puedes copiar
              este enlace:
            </p>
            <label className="block text-sm font-semibold">
              Enlace para invitar jugadores
              <input
                ref={input}
                readOnly
                value={link}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-2 block h-11 w-full rounded-lg border bg-background px-3 text-sm font-normal"
              />
            </label>
          </>
        )}
      </dialog>
    </div>
  );
}
