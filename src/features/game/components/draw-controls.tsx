import { useEffect, useRef, useState } from "react";
import { Dices, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LETTERS } from "../engine";

function ballLabel(number: number) {
  return `${LETTERS[Math.floor((number - 1) / 15)]} ${number}`;
}

export function DrawControls({
  drawn,
  onDraw,
  onReset,
  canManage = true,
  busy = false,
}: {
  drawn: number[];
  onDraw: () => void;
  onReset: () => void;
  canManage?: boolean;
  busy?: boolean;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const last = drawn.at(-1);
  useEffect(() => {
    if (confirmReset) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirmReset]);
  return (
    <section
      aria-labelledby="draw-title"
      className="mb-6 rounded-2xl border bg-card p-5 sm:p-6"
    >
      <p className="eyebrow">
        {canManage ? "ADMINISTRADOR" : "JUGADOR"} · PARTIDA COMPLETA
      </p>
      <h2 id="draw-title" className="mt-2 text-xl font-bold">
        Sorteo de números
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-5">
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="flex min-h-24 min-w-28 flex-col items-center justify-center rounded-2xl bg-primary/10 p-4"
        >
          <span className="text-xs text-muted-foreground">Último número</span>
          <span className="mt-1 text-4xl font-extrabold text-primary">
            {last ? ballLabel(last) : "—"}
          </span>
        </div>
        <div>
          <p className="mb-3 text-sm text-muted-foreground">
            {drawn.length} de 75 números sorteados. Sin repeticiones.
          </p>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="h-11"
                disabled={busy || drawn.length === 75}
                onClick={onDraw}
              >
                <Dices aria-hidden="true" />
                {drawn.length === 75 ? "Sorteo terminado" : "Sacar número"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={busy || !drawn.length}
                onClick={() => setConfirmReset(true)}
              >
                <RotateCcw aria-hidden="true" />
                Nueva partida
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              El administrador controla el sorteo. Recibirás los números
              automáticamente.
            </p>
          )}
        </div>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Cada número sorteado se marca automáticamente en todos los cartones de
        esta sala.
      </p>
      {drawn.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold">
            Ver historial en orden de salida
          </summary>
          <ol
            className="mt-3 flex flex-wrap gap-2"
            aria-label="Números en orden de salida"
          >
            {drawn.map((number, index) => (
              <li
                key={number}
                className="rounded-lg border bg-background px-3 py-2 text-sm"
              >
                <span className="mr-1 text-xs text-muted-foreground">
                  {index + 1}.
                </span>
                {ballLabel(number)}
              </li>
            ))}
          </ol>
        </details>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="reset-draw-title"
        aria-describedby="reset-draw-help"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
        onCancel={(event) => {
          event.preventDefault();
          if (!busy) setConfirmReset(false);
        }}
      >
        <h2 id="reset-draw-title" className="text-lg font-bold">
          ¿Empezar una nueva partida?
        </h2>
        <p id="reset-draw-help" className="mt-3 text-sm text-muted-foreground">
          Se borrarán el sorteo y las marcas. Tus cartones se conservarán.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            autoFocus
            disabled={busy}
            onClick={() => setConfirmReset(false)}
          >
            No
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              onReset();
              setConfirmReset(false);
            }}
          >
            Sí
          </Button>
        </div>
      </dialog>
    </section>
  );
}
