"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createRoom, ROOM_MODES, type RoomMode } from "../rooms";

export function CreateRoom() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [mode, setMode] = useState<RoomMode>("cards");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !name.trim()) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const room = createRoom(name, mode);
      router.push(`/jugar/${room.id}`);
    } catch {
      saving.current = false;
      setBusy(false);
      setError("No se pudo guardar la sala. Inténtalo de nuevo.");
    }
  }

  return (
    <form
      onSubmit={submit}
      className="max-w-2xl space-y-6 rounded-2xl border bg-card p-5 sm:p-8"
    >
      <label className="block text-sm font-semibold">
        Nombre de la sala
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={60}
          disabled={busy}
          placeholder="Por ejemplo: Bingo del domingo"
          className="mt-2 block h-11 w-full rounded-lg border bg-background px-3 font-normal"
        />
      </label>
      <fieldset disabled={busy}>
        <legend className="mb-3 font-semibold">¿Cómo quieres jugar?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {ROOM_MODES.map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${mode === option.value ? "border-primary bg-primary/10" : "bg-background"}`}
            >
              <input
                type="radio"
                name="room-mode"
                value={option.value}
                checked={mode === option.value}
                onChange={() => setMode(option.value)}
                className="mt-1 size-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block font-bold">{option.label}</span>
                <span className="mt-2 block text-sm text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy || !name.trim()} className="h-11">
        <Plus aria-hidden="true" />
        {busy ? "Creando sala…" : "Crear sala"}
      </Button>
    </form>
  );
}
